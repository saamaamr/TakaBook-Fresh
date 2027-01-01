import {identify,signIn,signout,loginPage,issueDevice,mobileGoogle,isLedgerId} from './auth.js'
import {check,blankBook,currencyCode} from '../dist/ledger.js'
import {googleReturn} from './web-return.js'
import {assets,landing,releases} from '../dist/assets.js'
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
const enc=new TextEncoder()
const hex=a=>Array.from(a,v=>v.toString(16).padStart(2,'0')).join('')
const random=n=>crypto.getRandomValues(new Uint8Array(n))
const digest=async s=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))))
const deny=()=>json({error:'Sign in or pair again.'},401)
async function deviceOwner(request,env){
  const token=request.headers.get('X-Device')
  if(!/^[a-f0-9]{64}$/.test(token))return null
  const session=await env.DB.prepare('SELECT owner FROM devices WHERE hash=? AND expires>?')
    .bind(await digest(token),Date.now()).first()
  return isLedgerId(session?.owner)?session.owner:null
}
// Fetch only a fixed, authorized file. Never pass a cookie, device credential,
// user-controlled path, redirect or query string to the static asset binding.
async function apk(env,url,method){
  if(!releases.fresh)return json({},404)
  const file='TakaBook-Fresh.apk'
  const response=await env.DOWNLOADS.fetch(new Request(url.origin+'/'+file,{method,redirect:'manual'}))
  if(response.status!==200)return json({},404)
  const headers=new Headers({'Content-Type':'application/vnd.android.package-archive',
    'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store',
    'Content-Disposition':'attachment; filename="'+file+'"'})
  if(response.headers.has('Content-Length'))headers.set('Content-Length',response.headers.get('Content-Length'))
  return new Response(response.body,{headers})
}
async function stream(data,kind){
  return new Response(new Response(data).body.pipeThrough(kind)).arrayBuffer()
}
export async function crypt(env,owner,rev,data,pack){
  if(!/^[a-f0-9]{64}$/i.test(env.LEDGER_KEY))throw Error('Ledger key is unavailable')
  const key=await crypto.subtle.importKey('raw',Uint8Array.from(env.LEDGER_KEY.match(/../g),v=>parseInt(v,16)),'AES-GCM',false,['encrypt','decrypt'])
  const iv=pack?random(12):data.slice(0,12)
  const cfg={name:'AES-GCM',iv,additionalData:enc.encode(JSON.stringify([owner,rev]))}
  if(pack){
    const bytes=await stream(JSON.stringify(data),new CompressionStream('gzip'))
    const body=await crypto.subtle.encrypt(cfg,key,bytes)
    const result=new Uint8Array(12+body.byteLength)
    result.set(iv);result.set(new Uint8Array(body),12)
    return result.buffer
  }
  const plain=await crypto.subtle.decrypt(cfg,key,data.slice(12))
  return JSON.parse(new TextDecoder().decode(await stream(plain,new DecompressionStream('gzip'))))
}
async function api(request,env,url){
  const query=(sql,...args)=>env.DB.prepare(sql).bind(...args).first()
  const h=n=>request.headers.get(n),method=request.method,now=Date.now()
  const [,scope,op,...rest]=url.pathname.split('/')
  if(rest.length||!['book','pair','revoke'].includes(op))return json({},404)
  if(method!=='GET'&&h('content-type')?.split(';')[0]!=='application/json')return json({},415)
  let owner
  if(scope==='api'){
    owner=await identify(request,env)
    if(!owner)return deny()
    if(method!=='GET'&&(h('origin')!==url.origin||h('x-book')!==owner))return json({},403)
  }else if(scope==='mobile'){
    if(op==='pair'&&method==='POST'){
      if(Number(h('content-length'))>240)return deny()
      const raw=await request.text()
      if(raw.length>240)return deny()
      let input
      try{input=JSON.parse(raw)}catch{return deny()}
      if(!/^[A-F0-9]{16}$/.test(input?.code))return deny()
      const match=await query("DELETE FROM pairing WHERE hash=? AND expires>? AND owner GLOB 'u:cf:*' RETURNING owner",await digest(input.code),now)
      if(!match)return deny()
      return issueDevice(env,match.owner)
    }
    owner=await deviceOwner(request,env)
    if(!owner)return deny()
    if(op==='revoke'&&method==='POST'){
      await query('DELETE FROM devices WHERE hash=? RETURNING owner',await digest(h('x-device')))
      return json({ok:true})
    }
    if(op!=='book')return json({},403)
  }else return json({},404)
  const id=owner
  if(op==='revoke'&&method==='POST'){
    await query('DELETE FROM pairing WHERE owner=? RETURNING owner',owner)
    await query('DELETE FROM devices WHERE owner=? RETURNING owner',owner)
    return json({ok:true})
  }
  if(op==='pair'&&method==='POST'){
    const code=hex(random(8)).toUpperCase()
    const expires=now+600000
    await query('INSERT OR REPLACE INTO pairing(owner,hash,expires) VALUES (?,?,?) RETURNING expires',owner,await digest(code),expires)
    return json({code,expires})
  }
  if(op!=='book')return json({},405)
  const currencyAware=h('x-takabook-currency')==='1'
  const updateRequired=()=>json({error:'Update TakaBook Fresh to use this currency.'},426)
  if(method==='GET'){
    const version=await query('SELECT rev FROM books WHERE owner=?',owner)
    if(!version)return json({owner:id,rev:0,book:blankBook()})
    if(h('x-book')===id&&Number(url.searchParams.get('rev'))===version.rev)return json({owner:id,rev:version.rev})
    const row=await query('SELECT rev,packed FROM books WHERE owner=?',owner)
    const book=await crypt(env,owner,row.rev,new Uint8Array(row.packed),false)
    if(book.version===2&&!currencyAware)return updateRequired()
    return json({owner:id,rev:row.rev,book})
  }
  if(method!=='PUT'||h('x-book')!==id)return json({},403)
  if(Number(h('content-length'))>8000000)return json({},413)
  const raw=await request.arrayBuffer()
  if(raw.byteLength>8000000)return json({},413)
  let rev,book
  try{
    const body=JSON.parse(new TextDecoder().decode(raw))
    rev=body.rev
    if(!Number.isSafeInteger(rev)||rev<0)throw Error()
    book=check(body.book)
  }catch{return json({},422)}
  if(book.version===2&&!currencyAware)return updateRequired()
  // Currency is fixed at setup. Protect even a stale client's full-book PUT.
  // The conditional UPDATE below still enforces the revision if a peer saves.
  if(rev>0){
    const current=await query('SELECT packed FROM books WHERE owner=? AND rev=?',owner,rev)
    if(!current)return json({error:'Refresh required.'},409)
    const prior=await crypt(env,owner,rev,new Uint8Array(current.packed),false)
    if(prior.version===2&&!currencyAware)return updateRequired()
    if(currencyCode(book)!==currencyCode(prior))return json({error:'Ledger currency cannot change.'},422)
  }
  const next=rev+1
  const bytes=await crypt(env,owner,next,book,true)
  if(bytes.byteLength>1800000)return json({},413)
  const result=rev===0
    ?await query('INSERT INTO books(owner,rev,packed) VALUES (?,?,?) ON CONFLICT(owner) DO NOTHING RETURNING rev',owner,next,bytes)
    :await query('UPDATE books SET packed=?,rev=rev+1 WHERE owner=? AND rev=? RETURNING rev',bytes,owner,rev)
  return result?json({owner:id,rev:next}):json({error:'Refresh required.'},409)
}

const policy="default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
export default {
 async fetch(request,env){
  const url=new URL(request.url), path=url.pathname
  try{
    if(path==='/auth/google-return')return await googleReturn(request,env)
    if(path==='/auth/google')return await signIn(request,env)
    if(path==='/auth/logout')return await signout(request,env)
    if(path==='/mobile/google-challenge')return await mobileGoogle(request,env,true)
    if(path==='/mobile/google')return await mobileGoogle(request,env,false)
    if(path==='/mobile/release/fresh'||path==='/mobile/update/fresh'){
      if(request.method!=='GET')return json({},405)
      if(!releases.fresh)return json({},404)
      return path==='/mobile/release/fresh'?json(releases.fresh):await apk(env,url,request.method)
    }
    if(/^\/(api|mobile)\//.test(path))return await api(request,env,url)
    if(!['GET','HEAD'].includes(request.method))return json({},405)
    if(path==='/'&&!await identify(request,env))return loginPage(env,landing)
    if(path==='/TakaBook-Fresh.apk')return await apk(env,url,request.method)
    if(!Object.hasOwn(assets,path))return json({},404)
    const [type,content,binary]=assets[path]
    return new Response(request.method==='HEAD'?null:binary?Uint8Array.from(atob(content),c=>c.charCodeAt(0)):content,{
      headers:{'Content-Type':type,'Cache-Control':path==='/'?'private, no-store':'private, no-cache',
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':policy}
    })
  }catch{return json({error:'TakaBook could not complete this request. Please retry.'},503)}
 }
}
