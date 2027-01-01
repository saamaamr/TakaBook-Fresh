import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {fixture,origin,sample} from './fixture.mjs'
import {issueDevice} from '../src/auth.js'

const script=name=>readFileSync(new URL('../web/'+name+'.js',import.meta.url),'utf8')
const ledger=script('ledger')
const {check,mergeBooks}=runInNewContext(ledger+'\n;({check,mergeBooks})')
const category={type:'expense',cat:'Café',sub:''}
const coffee={...category,sub:'Frappé'}
const equivalent={...category,cat:' CAFE\u0301 ',sub:'frappe\u0301'}
const salary={type:'income',cat:'Consulting',sub:'মাসিক বেতন'}

test('legacy ledgers stay valid and saved items do not create transactions',()=>{
  const original=sample()
  assert.deepEqual(check(structuredClone(original)),original)
  for(const entryItems of [[],[category,coffee,salary,{...coffee,type:'income'},{...coffee,cat:'Food'}]]){
    const book=check({...structuredClone(original),entryItems})
    assert.deepEqual(book,{...original,entryItems})
  }
})

test('saved items reject malformed values and normalized duplicates',()=>{
  for(const entryItems of [null,{},[null],[{}],[{...coffee,type:'transfer'}],
    [{...coffee,cat:' '}],[{...coffee,cat:'x'.repeat(201)}],[{...coffee,cat:'Coffee\nshop'}],
    [{...coffee,sub:null}],[{...coffee,sub:'x'.repeat(151)}],[{...coffee,sub:'bad\0value'}],
    [category,category],[coffee,equivalent]]){
    assert.throws(()=>check({...sample(),entryItems}),/invalid or incomplete/)
  }
})

test('saved descriptions match the selected category, split category and entry type',()=>{
  const state={...sample(),entryItems:[category,coffee,salary,{...coffee,type:'income',sub:'Refund'}]}
  state.rows.push({...state.rows[2],...equivalent})
  const editor={type:'expense'}
  const fields={'#category':{value:equivalent.cat},'#second':{value:'Living'}}
  const {pastDescriptions,expenseCats}=runInNewContext([ledger,script('app'),'({pastDescriptions,expenseCats})'].join('\n;'),{
    state,editor,init(){},location:{pathname:'/'},window:new EventTarget(),
    document:Object.assign(new EventTarget(),{querySelector:id=>fields[id]??null})
  })
  const names=id=>Array.from(pastDescriptions(id),x=>x.value)
  assert.ok(expenseCats('expense').includes(category.cat))
  assert.ok(!expenseCats('expense').includes(equivalent.cat))
  assert.ok(!expenseCats('expense').includes(salary.cat))
  assert.ok(expenseCats('income').includes(salary.cat))
  assert.deepEqual(names('description'),[coffee.sub])
  assert.deepEqual(names('detail'),['Rent'])
  editor.type='income'
  assert.deepEqual(names('description'),['Refund'])
})

test('parallel phone and web additions merge once without displacing independent edits',()=>{
  const base=sample(),phone=structuredClone(base),web=structuredClone(base)
  phone.entryItems=[category,coffee]
  web.entryItems=[equivalent,salary]
  phone.rows[0].note='Phone edit'
  web.accounts[0].hiddenOnHome=true
  for(const [mine,theirs,shared] of [[web,phone,coffee],[phone,web,equivalent]]){
    const {merged,conflicts}=mergeBooks(base,mine,theirs)
    assert.equal(conflicts.length,0)
    assert.deepEqual(new Set(merged.entryItems),new Set([category,shared,salary]))
    assert.equal(merged.entryItems.length,3)
    assert.deepEqual(Array.from(merged.rows),phone.rows)
    assert.equal(merged.accounts[0].hiddenOnHome,true)
  }
  assert.deepEqual(Array.from(mergeBooks(base,base,phone).merged.entryItems),phone.entryItems)
  assert.deepEqual(Array.from(mergeBooks(base,phone,base).merged.entryItems),phone.entryItems)
})

test('Worker syncs saved items in both directions and rejects invalid updates without changing the ledger',async t=>{
  const {call,env,db,login}=await fixture()
  t.after(()=>db.close())
  const {cookie}=await login()
  const {owner}=await (await call('/api/book',{headers:{cookie}})).json()
  const {token}=await (await issueDevice(env,owner)).json()
  function client(path,auth){
    const headers={'content-type':'application/json','x-book':owner,...auth}
    return {
      async get(){
        const res=await call(path,{headers})
        assert.equal(res.status,200)
        return res.json()
      },
      async put(packet,status=200){
        const res=await call(path,{headers,method:'PUT',body:JSON.stringify(packet)})
        assert.equal(res.status,status)
      }
    }
  }
  const web=client('/api/book',{cookie,origin}),phone=client('/mobile/book',{'x-device':token})
  const packet=await web.get()
  const original=structuredClone(packet.book)
  packet.book.entryItems=[category,coffee]
  await web.put(packet)
  const next=await phone.get()
  assert.deepEqual(next.book,packet.book)
  next.book.entryItems.push(salary)
  await phone.put(next)
  const saved=await web.get()
  assert.deepEqual(saved.book,{...original,entryItems:[category,coffee,salary]})
  await phone.put({...saved,book:{...saved.book,entryItems:[coffee,equivalent]}},422)
  await web.put({...saved,book:{...saved.book,entryItems:{}}},422)
  assert.deepEqual(await phone.get(),saved)
})
