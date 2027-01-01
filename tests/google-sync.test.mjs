import assert from 'node:assert/strict'
import test from 'node:test'
import {mobileGoogle} from '../src/auth.js'
import {fixture,origin} from './fixture.mjs'

const json={'Content-Type':'application/json'}
const post=body=>({method:'POST',headers:json,body:JSON.stringify(body)})

// The signing key, account subjects and SQLite database are local to the tests.
// No calls are made to a Google service or to a deployed Worker.
async function session(t){
  const app=await fixture()
  const {call,env,db,publicKey,token}=app
  t.after(()=>db.close())
  async function credential(claims={}){
    const challenge=await call('/mobile/google-challenge',post({}))
    assert.equal(challenge.status,200)
    const {nonce}=await challenge.json()
    assert.match(nonce,/^[a-f0-9]{64}$/)
    return token({nonce,azp:env.GOOGLE_ANDROID_FRESH,...claims})
  }
  function exchange(credential){
    const request=new Request(origin+'/mobile/google',post({credential}))
    return mobileGoogle(request,env,false,publicKey)
  }
  return {...app,credential,exchange}
}

test('verified Fresh sign-in syncs an empty ledger, edits and revocation between devices',async t=>{
  const {call,login,credential,exchange}=await session(t)
  assert.equal((await call('/api/book')).status,401)
  assert.equal((await call('/mobile/book')).status,401)
  const {cookie}=await login()
  const initial=await (await call('/api/book',{headers:{cookie}})).json()
  assert.equal(initial.rev,0)
  assert.equal(initial.book.rows.length,0)
  const {owner,token}=await (await exchange(await credential())).json()
  assert.equal(owner,initial.owner)
  assert.ok(token)
  const common={...json,'X-Book':owner,'X-TakaBook-Currency':'1'}
  const web={...common,cookie,origin}
  const phone={...common,'X-Device':token}
  const get=async(path,headers)=>{
    const response=await call(path,{headers})
    assert.equal(response.status,200)
    return response.json()
  }
  const put=(path,headers,packet)=>call(path,{method:'PUT',headers,body:JSON.stringify(packet)})
  const entry={id:'demo-entry',d:'2024-02-03',time:'08:00',type:'expense',cat:'Food',sub:'Tea',
    from:'Cash',to:'',cents:125,note:'',source:''}
  initial.book.rows.push(entry)
  assert.equal((await put('/api/book',web,initial)).status,200)
  const synced=await get('/mobile/book',phone)
  assert.deepEqual(synced.book.rows,[entry])
  synced.book.rows[0].cents=175
  assert.equal((await put('/mobile/book',phone,synced)).status,200)
  assert.equal((await put('/api/book',web,initial)).status,409)
  const updated=await get('/api/book',web)
  assert.equal(updated.rev,2)
  assert.deepEqual(updated.book.rows,[{...entry,cents:175}])
  const revoke=await call('/mobile/revoke',{...post({}),headers:phone})
  assert.equal(revoke.status,200)
  assert.equal((await call('/mobile/book',{headers:phone})).status,401)
  assert.deepEqual(await get('/api/book',web),updated)
})

test('separate Fresh users start with independent ledgers',async t=>{
  const {call,login,credential,exchange}=await session(t)
  const {cookie}=await login()
  const user=await (await call('/api/book',{headers:{cookie}})).json()
  const next=await (await exchange(await credential({sub:'second-user',email:'second@example.test'}))).json()
  assert.ok(next.owner&&next.token)
  assert.notEqual(next.owner,user.owner)
  user.book.profile='Sample profile'
  const headers={...json,cookie,origin,'X-Book':user.owner}
  assert.equal((await call('/api/book',{method:'PUT',headers,body:JSON.stringify(user)})).status,200)
  const other=await (await call('/mobile/book',{headers:{'X-Device':next.token,'X-Book':next.owner}})).json()
  assert.equal(other.rev,0)
  assert.notEqual(other.book.profile,'Sample profile')
})
