export function sample(){
  const m=new Date().toISOString().slice(0,7)
  const rows=[
    ['Salary','Monthly pay','', 'Bank',41000],['Transfer','','Bank','Cash',18000],
    ['Living','Rent','Bank','',12500],['Food','Groceries','Cash','',2400],
    ['Transportation','Train','Cash','',325],['Food','Coffee','Cash','',120],
    ['Medical','Pharmacy','Cash','',690],['Food','Dinner','Cash','',845]
  ].map(([cat,sub,from,to,n],i)=>({id:'sample-'+i,d:m+'-0'+(i+1),time:'10:00',type:to?from?'transfer':'income':'expense',cat,sub,from,to,cents:n*100,note:'',source:''}))
  return {version:1,profile:'Demo',primary:'Cash',rows,accounts:['Cash','Bank','Card'].map(name=>({name,opening:0,loan:name==='Card'})),pinned:[],deleted:[],budgets:[{cat:'',ym:m,cents:3000000}],plans:[{...rows[2],id:'next-rent',day:3,d:m+'-03'}]}
}
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import worker from '../src/worker.js'
import {randomBytes} from 'node:crypto'
import {signIn} from '../src/auth.js'
import {generateKeyPair,SignJWT} from 'jose'
export const origin='https://sample.test'
const {privateKey,publicKey}=await generateKeyPair('RS256')
export async function fixture(){
  const db=new DatabaseSync(':memory:')
  for(const f of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'))
  const env={
    GOOGLE_CLIENT_ID:'123-test.apps.googleusercontent.com',
    GOOGLE_ANDROID_FRESH:'123-fresh.apps.googleusercontent.com',
    LEDGER_KEY:randomBytes(32).toString('hex'),
    DB:{prepare:sql=>({bind:(...args)=>({first:async()=>db.prepare(sql).get(...args.map(a=>a instanceof ArrayBuffer?new Uint8Array(a):a))})})}
  }
  const call=(path,opts={})=>worker.fetch(new Request(origin+path,opts),env)
  const token=(claims={})=>new SignJWT({
    iss:'https://accounts.google.com',aud:env.GOOGLE_CLIENT_ID,sub:'newuser',
    email:'fresh@example.test',email_verified:true,...claims
  }).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('10m').sign(privateKey)
  const login=async (override={})=>{
    const landing=await call('/')
    const cookie=landing.headers.get('set-cookie').split(';')[0]
    const nonce=cookie.split('=')[1]
    const credential=await token({nonce,...override})
    const req=new Request(origin+'/auth/google',{method:'POST',headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify({credential})})
    const res=await signIn(req,env,publicKey)
    return {res,cookie:res.headers.get('set-cookie')?.split(';')[0]}
  }
  return {db,env,call,login,publicKey,token}
}
