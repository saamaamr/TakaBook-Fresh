import {signInCredential} from './auth.js'

const limit=16000
const failure=status=>new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in again · TakaBook</title><style>body{color:#172d37;background:#f3f7f6;font:16px/1.6 system-ui,sans-serif;margin:0;padding:20px}main{max-width:28rem;margin:10vh auto;padding:24px;border-radius:20px;background:white}h1{font-size:23px;line-height:1.3}a{color:#006655;display:block;font-weight:600;padding:10px 0}</style>
<main><h1>Sign in to TakaBook again</h1><p>We couldn't verify this sign-in. Allow cookies, then try again from this browser.</p>
<a href="/">Try Google sign-in again</a></main></html>`,{
  status,headers:{'Cache-Control':'no-store','Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"}
})

async function readBody(req){
  if(!req.body||Number(req.headers.get('Content-Length'))>limit)return null
  const stream=req.body.getReader(),bytes=new Uint8Array(limit)
  let size=0
  while(true){
    const {value,done}=await stream.read()
    if(done)break
    if(size+value.length>limit){await stream.cancel();return null}
    bytes.set(value,size)
    size+=value.length
  }
  return new TextDecoder().decode(bytes.subarray(0,size))
}

// Google's redirect button submits the ID token as a POST, never as URL data.
// Check its double-submit cookie before shared JWT, nonce and owner validation.
export async function googleReturn(req,env,verifyKey){
  if(req.method!=='POST')return failure(405)
  const type=req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  if(!['application/x-www-form-urlencoded','application/json'].includes(type))return failure(415)
  const cookies=(req.headers.get('Cookie')||'').split(';').map(c=>c.trim()).filter(c=>c.startsWith('g_csrf_token='))
  if(cookies.length!==1)return failure(403)
  const csrf=cookies[0].slice('g_csrf_token='.length)
  if(!csrf||csrf.length>512)return failure(403)
  let fields
  try{
    const raw=await readBody(req)
    if(raw===null)return failure(413)
    if(type==='application/json')fields=JSON.parse(raw)
    else{
      const form=new URLSearchParams(raw)
      if(['credential','g_csrf_token','client_id'].some(k=>form.getAll(k).length>1))return failure(400)
      fields=Object.fromEntries(form)
    }
  }catch{return failure(400)}
  if(fields?.g_csrf_token!==csrf)return failure(403)
  if(fields.client_id!==undefined&&fields.client_id!==env.GOOGLE_CLIENT_ID)return failure(403)
  if(typeof fields.credential!=='string'||!fields.credential)return failure(400)
  const login=await signInCredential(req,env,fields.credential,verifyKey)
  if(!login.ok)return failure(login.status)
  const res=new Response(null,{status:303,headers:login.headers})
  res.headers.set('Location','/')
  res.headers.set('Referrer-Policy','no-referrer')
  res.headers.delete('Content-Type')
  return res
}
