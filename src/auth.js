import { createRemoteJWKSet, jwtVerify } from 'jose'
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const hex = bytes => Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
const token = () => hex(crypto.getRandomValues(new Uint8Array(32)))
const hash = async value => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))))
const sessionName='__Host-takabook'
const nonceName='__Host-tb-login'
export const isLedgerId=value=>/^u:cf:[a-f0-9]{64}$/.test(value)
// Only the short-lived login nonce crosses Google's POST redirect.
const cookie=(name,value,age)=>name+'='+value+'; Path=/; HttpOnly; Secure; SameSite='+(name===nonceName?'None':'Lax')+'; Max-Age='+age
const cookieValue=(req,name)=>(req.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1)
const result=(body,code=200)=>Response.json(body,{status:code,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
const deny=()=>result({error:'Sign-in failed. Reload and try again.'},401)
const query=(env,sql,...args)=>env.DB.prepare(sql).bind(...args).first()
const originOK=req=>req.method==='POST'&&req.headers.get('Origin')===new URL(req.url).origin&&req.headers.get('Content-Type')==='application/json'
export function loginPage(env,html){
  const nonce=token()
  if(!/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID))return result({error:'Google sign-in is being configured.'},503)
  return new Response(html.replace('CLIENT_ID_HERE',env.GOOGLE_CLIENT_ID).replace('NONCE_HERE',nonce),{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Set-Cookie':cookie(nonceName,nonce,600),
    'Cross-Origin-Opener-Policy':'same-origin-allow-popups','Referrer-Policy':'strict-origin-when-cross-origin',
    'Content-Security-Policy':"default-src 'self'; frame-src https://accounts.google.com/gsi/; script-src 'self' https://accounts.google.com/gsi/client; connect-src 'self' https://accounts.google.com/gsi/; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: https://*.googleusercontent.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
  }})
}
export async function identify(req,env){
  const sid=cookieValue(req,sessionName)
  if(!/^[a-f0-9]{64}$/.test(sid))return null
  const session=await query(env,'SELECT owner FROM sessions WHERE hash=? AND expires>?',await hash(sid),Date.now())
  return isLedgerId(session?.owner)?session.owner:null
}
export async function signout(req,env){
  if(!originOK(req))return deny()
  const sid=cookieValue(req,sessionName)
  if(sid)await query(env,'DELETE FROM sessions WHERE hash=? RETURNING expires',await hash(sid))
  const r=result({ok:true})
  r.headers.append('Set-Cookie',cookie(sessionName,'',0))
  return r
}
async function verifiedGoogle(credential,env,verifyKey,androidPresenter){
  if(!env.GOOGLE_CLIENT_ID||typeof credential!=='string'||credential.length>16000)return null
  let info
  try{
    const verified=await jwtVerify(credential,verifyKey,{issuer:['https://accounts.google.com','accounts.google.com'],audience:env.GOOGLE_CLIENT_ID,algorithms:['RS256'],requiredClaims:['exp','iat','sub','nonce'],maxTokenAge:'10 minutes',clockTolerance:5})
    info=verified.payload
  }catch{return null}
  // Android may present a token for the web client using its own OAuth client ID.
  if(info.aud!==env.GOOGLE_CLIENT_ID||info.email_verified!==true||typeof info.email!=='string'||!info.email||
    typeof info.sub!=='string'||!info.sub||typeof info.nonce!=='string'||!/^[a-f0-9]{64}$/.test(info.nonce))return null
  if(info.azp!==undefined&&info.azp!==env.GOOGLE_CLIENT_ID&&
     (!androidPresenter||info.azp!==androidPresenter))return null
  return {subject:await hash('google:'+info.sub),nonce:info.nonce}
}
async function resolveOwner(env,{subject}){
  const owner='u:cf:'+subject
  // A verified Google subject is stable even if the email address changes.
  await query(env,'INSERT OR IGNORE INTO google_users(subject,owner) VALUES(?,?) RETURNING owner',subject,owner)
  const user=await query(env,'SELECT owner FROM google_users WHERE subject=?',subject)
  return user?.owner===owner?owner:null
}
export async function signIn(req,env,verifyKey=keys){
  if(!originOK(req)||Number(req.headers.get('Content-Length'))>16000)return deny()
  let body
  try{body=await req.json()}catch{return deny()}
  return signInCredential(req,env,body?.credential,verifyKey)
}
// The caller has checked either the JSON request origin or the Google redirect CSRF token.
export async function signInCredential(req,env,credential,verifyKey=keys){
  const nonce=cookieValue(req,nonceName)
  if(!/^[a-f0-9]{64}$/.test(nonce))return deny()
  const identity=await verifiedGoogle(credential,env,verifyKey)
  if(!identity||identity.nonce!==nonce)return deny()
  const owner=await resolveOwner(env,identity)
  if(!owner)return deny()
  const sid=token(),age=30*86400
  const now=Date.now()
  await query(env,'DELETE FROM sessions WHERE expires<=? RETURNING expires',now)
  await query(env,'INSERT INTO sessions(hash,owner,expires) VALUES (?,?,?) RETURNING expires',await hash(sid),owner,now+age*1000)
  const res=result({ok:true})
  res.headers.append('Set-Cookie',cookie(sessionName,sid,age))
  res.headers.append('Set-Cookie',cookie(nonceName,'',0))
  return res
}
export async function issueDevice(env,owner){
  if(!isLedgerId(owner))return deny()
  const value=token()
  await query(env,'INSERT INTO devices(hash,owner,expires) VALUES (?,?,?) RETURNING expires',await hash(value),owner,Date.now()+31536000000)
  return result({owner,token:value})
}

// A nonce lives in a separate namespace from pairing codes. A single
// DELETE RETURNING must win before this sign-in can mint a device credential.
export async function mobileGoogle(req,env,challenge,verifyKey=keys){
  if(req.method!=='POST')return result({},405)
  if(req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')return result({},415)
  const limit=challenge?240:16384
  if(Number(req.headers.get('Content-Length'))>limit)return result({},413)
  let body
  try{
    const raw=await req.text()
    if(raw.length>limit)return result({},413)
    body=JSON.parse(raw)
  }catch{return result({},400)}
  if(!body||typeof body!=='object'||Array.isArray(body))return result({},400)
  const prefix='g:u:'
  if(challenge){
    const nonce=token(),digest=await hash(nonce),now=Date.now()
    await query(env,"DELETE FROM pairing WHERE owner IN (SELECT owner FROM pairing WHERE owner GLOB 'g:*' AND expires<=? LIMIT 16) RETURNING expires",now)
    await query(env,'INSERT INTO pairing(owner,hash,expires) VALUES (?,?,?) RETURNING expires',prefix+digest,digest,now+300000)
    return result({nonce})
  }
  if(!env.GOOGLE_ANDROID_FRESH)return result({error:'Android sign-in is being configured.'},503)
  const identity=await verifiedGoogle(body.credential,env,verifyKey,env.GOOGLE_ANDROID_FRESH)
  if(!identity)return deny()
  const digest=await hash(identity.nonce)
  const used=await query(env,'DELETE FROM pairing WHERE owner=? AND hash=? AND expires>? RETURNING expires',prefix+digest,digest,Date.now())
  if(!used)return deny()
  const owner=await resolveOwner(env,identity)
  return owner?issueDevice(env,owner):deny()
}
