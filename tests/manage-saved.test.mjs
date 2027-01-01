import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {fixture,origin,sample} from './fixture.mjs'
import {issueDevice} from '../src/auth.js'

const source=readFileSync(new URL('../web/ledger.js',import.meta.url),'utf8')
const {entryCatalog,changeEntryItem,saveEntryItem,check,mergeBooks}=runInNewContext(
  source+'\n;({entryCatalog,changeEntryItem,saveEntryItem,check,mergeBooks})',{structuredClone})
const item=(cat,sub='',type='expense')=>({type,cat,sub})
const names=(book,type='expense')=>Array.from(entryCatalog(book,type),x=>x.cat)
function descriptions(book,cat,type='expense'){
  const group=entryCatalog(book,type).find(x=>x.cat===cat)
  assert.ok(group,'Missing '+type+' category '+cat)
  return Array.from(group.descriptions).sort()
}

test('opening the saved-item catalog leaves a legacy book untouched',()=>{
  const book=sample(),before=structuredClone(book)
  assert.ok(names(book).includes('Food'))
  assert.ok(descriptions(book,'Food').includes('Coffee'))
  assert.deepEqual(book,before)
})

test('malformed or duplicate hidden items cannot enter a ledger through backup restore',()=>{
  for(const hiddenEntryItems of [null,{},[null],[item('')],[item('Food','Tea','transfer')],
    [item('Food','Coffee'),item('food','coffee')]]){
    assert.throws(()=>check({...sample(),hiddenEntryItems}))
  }
})

test('a category rename carries saved, historical and planned descriptions without changing records',()=>{
  const book=sample()
  book.plans[0].cat='Food'
  book.plans[0].sub='Lunch'
  book.budgets[0].cat='Food'
  book.pinned.push({cat:'Food',sub:'Coffee',from:'Cash',cents:12000})
  book.entryItems=[item('Food'),item('Food','Tea'),item('Food','Tea','income')]
  const before=structuredClone(book)
  changeEntryItem(book,item('Food'),'Meals')
  assert.ok(!names(book).includes('Food'))
  assert.deepEqual(descriptions(book,'Meals'),['Coffee','Dinner','Groceries','Lunch','Tea'])
  assert.deepEqual(descriptions(book,'Food','income'),['Tea'])
  changeEntryItem(book,item('Meals','Tea'),'চা')
  changeEntryItem(book,item('Meals','Coffee'),null)
  assert.deepEqual(descriptions(book,'Meals'),['Dinner','Groceries','Lunch','চা'])
  changeEntryItem(book,item('Meals'),null)
  assert.ok(!names(book).includes('Meals'))
  assert.ok(!names(book).includes('Food'))
  assert.deepEqual(descriptions(book,'Food','income'),['Tea'])
  for(const field of ['rows','plans','budgets','accounts','pinned','deleted'])assert.deepEqual(book[field],before[field])
  check(book)
})

test('deleting a last saved description retains its category and leaves matching names elsewhere alone',()=>{
  const book=sample()
  book.entryItems=[item('Garden','Seed'),item('Hobby','Seed'),item('Garden','Seed','income')]
  changeEntryItem(book,item('Garden','Seed'),null)
  assert.deepEqual(descriptions(book,'Garden'),[])
  assert.deepEqual(descriptions(book,'Hobby'),['Seed'])
  assert.deepEqual(descriptions(book,'Garden','income'),['Seed'])
  saveEntryItem(book,item('Garden','Seed'))
  assert.deepEqual(descriptions(check(book),'Garden'),['Seed'])
})

test('removed suggestions stay out of history-derived choices until added again explicitly',()=>{
  const book=sample()
  changeEntryItem(book,item('Food','Coffee'),null)
  assert.ok(!descriptions(book,'Food').includes('Coffee'))
  changeEntryItem(book,item('Food'),null)
  assert.ok(!names(book).includes('Food'))
  saveEntryItem(book,item('Food'))
  assert.deepEqual(descriptions(book,'Food'),[])
  saveEntryItem(book,item('Food','Coffee'))
  assert.deepEqual(descriptions(check(book),'Food'),['Coffee'])
})

test('case-only edits replace the display name and blank or normalized duplicate names are rejected',()=>{
  const book=sample()
  book.entryItems=[item('Café'),item('Café','Tea'),item('Café','Latte')]
  changeEntryItem(book,item('Café'),'CAFÉ')
  changeEntryItem(book,item('CAFÉ','Tea'),'TEA')
  assert.deepEqual(descriptions(book,'CAFÉ'),['Latte','TEA'])
  assert.ok(!names(book).includes('Café'))
  const before=JSON.stringify(book)
  for(const [target,next] of [[item('Food'),'cafe\u0301'],[item('CAFÉ','Latte'),'tea'],
    [item('CAFÉ'),'   '],[item('CAFÉ','TEA'),' ']]){
    assert.throws(()=>changeEntryItem(book,target,next))
    assert.equal(JSON.stringify(book),before)
  }
})

test('an unrelated offline addition never resurrects deleted suggestions in either sync direction',()=>{
  const base=sample()
  base.entryItems=[item('Garden'),item('Garden','Seeds'),item('Food','Coffee')]
  const web=structuredClone(base),phone=structuredClone(base)
  changeEntryItem(web,item('Garden'),null)
  changeEntryItem(web,item('Food','Coffee'),null)
  saveEntryItem(phone,item('Hobby','Paint'))
  phone.rows[0].note='Independent update'
  for(const [a,b] of [[phone,web],[web,phone]]){
    const {merged,conflicts}=mergeBooks(base,a,b)
    assert.equal(conflicts.length,0)
    assert.ok(!names(merged).includes('Garden'))
    assert.ok(!descriptions(merged,'Food').includes('Coffee'))
    assert.deepEqual(descriptions(merged,'Hobby'),['Paint'])
    assert.equal(merged.rows[0].note,phone.rows[0].note)
    check(merged)
  }
})

test('the Worker carries a web rename to Android and an Android deletion back to the web',async t=>{
  const {db,call,env,login}=await fixture()
  t.after(()=>db.close())
  const {cookie}=await login()
  const {owner}=await (await call('/api/book',{headers:{cookie}})).json()
  const {token}=await (await issueDevice(env,owner)).json()
  const client=(path,auth)=>async packet=>{
    const res=await call(path,{
      headers:{'content-type':'application/json','x-book':owner,...auth},
      method:packet?'PUT':'GET',body:packet?JSON.stringify(packet):undefined
    })
    assert.equal(res.status,200)
    return res.json()
  }
  const web=client('/api/book',{cookie,origin}),phone=client('/mobile/book',{'x-device':token})
  const initial=await web()
  initial.book=sample()
  const rows=structuredClone(initial.book.rows)
  changeEntryItem(initial.book,item('Food','Dinner'),'Supper')
  await web(initial)
  const device=await phone()
  assert.ok(descriptions(device.book,'Food').includes('Supper'))
  assert.ok(!descriptions(device.book,'Food').includes('Dinner'))
  changeEntryItem(device.book,item('Food'),null)
  await phone(device)
  const current=await web()
  assert.ok(!names(current.book).includes('Food'))
  assert.deepEqual(current.book.rows,rows)
})
