import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {fixture,origin,sample} from './fixture.mjs'
import {issueDevice} from '../src/auth.js'

const ledger=readFileSync('web/ledger.js','utf8')
const {check,balances,homeBalances,totals,budgetExpense,entryOptionFields,nextMonthlyPlan,occurrence,advancePlan,planCosts,csvOut}=runInNewContext(
  ledger+'\n;({check,balances,homeBalances,totals,budgetExpense,entryOptionFields,nextMonthlyPlan,occurrence,advancePlan,planCosts,csvOut})',{crypto})

test('default entries, independent inclusion switches and transfer legs',()=>{
  const b=sample(),month=b.rows[0].d.slice(0,7),before=structuredClone(b)
  check(b)
  assert.deepEqual(b,before)
  const base=balances(b,month),all=totals(b.rows)
  b.rows[1].excludeBalance=true
  b.rows[2].excludeBalance=true
  b.rows[3].excludeBudget=true
  assert.equal(balances(b,month).get('Bank'),base.get('Bank')+b.rows[1].cents+b.rows[2].cents)
  assert.equal(homeBalances(b,month).get('Cash'),base.get('Cash')-b.rows[1].cents)
  assert.equal(totals(b.rows.filter(budgetExpense)).expense,all.expense-b.rows[3].cents)
  assert.deepEqual(totals(b.rows),all)
  assert.deepEqual({...entryOptionFields({type:'transfer',payee:'Old shop',excludeBudget:true,excludeBalance:true})},{excludeBalance:true})
  assert.deepEqual({...entryOptionFields({type:'income',payee:'  Store  ',excludeBudget:true})},{payee:'Store'})
  check(b)
})

test('monthly reminders inherit entry options, preserve original day and wait for confirmation',()=>{
  const b=sample(),row={...b.rows[3],d:'2028-01-31',time:'20:41',payee:'দোকান',excludeBalance:true,excludeBudget:true}
  b.rows=[row]
  const p=nextMonthlyPlan(row)
  b.plans=[p]
  check(b)
  assert.equal(p.d,'2028-02-29')
  assert.equal(p.day,31)
  assert.equal(planCosts(b,'2028-03'),0)
  assert.equal(b.rows.length,1)
  const copy=occurrence(p,p.d)
  assert.notEqual(copy.id,row.id)
  for(const k of ['time','payee','excludeBalance','excludeBudget','cents'])assert.equal(copy[k],row[k])
  assert.equal('day' in copy,false)
  advancePlan(p)
  assert.equal(p.d,'2028-03-31')
  assert.equal(nextMonthlyPlan({...row,d:'2027-01-31'}).d,'2027-02-28')
  assert.equal(nextMonthlyPlan({...row,d:'2027-12-31'}).d,'2028-01-31')
  assert.throws(()=>nextMonthlyPlan({...row,d:'9999-12-31'}))
  assert.match(csvOut([row]),/দোকান","No","No"/)
})
test('invalid optional metadata is rejected on rows, presets and monthly plans',()=>{
  for(const field of ['rows','pinned','plans']){
    for(const invalid of [{payee:42},{payee:'x'.repeat(101)},{payee:'a\nb'},{excludeBalance:1},{excludeBudget:'true'}]){
      const b=sample()
      b[field]=[{...b.rows[2],day:2,...invalid}]
      assert.throws(()=>check(b))
    }
  }
})

test('web and mobile sync preserve entry fields and reminders in both directions',async t=>{
  const {db,call,login,env}=await fixture()
  t.after(()=>db.close())
  const {cookie}=await login()
  const {owner}=await (await call('/api/book',{headers:{cookie}})).json()
  const {token}=await (await issueDevice(env,owner)).json()
  const client=(path,auth)=>async packet=>{
    const response=await call(path,{headers:{...auth,'content-type':'application/json','x-book':owner},
      method:packet?'PUT':'GET',body:packet?JSON.stringify(packet):undefined})
    assert.equal(response.status,200)
    return response.json()
  }
  const web=client('/api/book',{cookie,origin}),phone=client('/mobile/book',{'x-device':token})
  const initial=await web()
  initial.book=sample()
  const row=initial.book.rows.find(x=>x.type==='expense')
  Object.assign(row,{time:'23:42',payee:'Farm shop',excludeBalance:true,excludeBudget:true})
  initial.book.plans.push(nextMonthlyPlan(row))
  await web(initial)
  const synced=await phone(),other=synced.book.rows.find(x=>x.id===row.id)
  assert.deepEqual(other,row)
  assert.equal(synced.book.plans.at(-1).payee,'Farm shop')
  other.payee='Market'
  delete other.excludeBalance
  await phone(synced)
  const updated=await web()
  assert.deepEqual(updated.book.rows.find(x=>x.id===row.id),other)
  assert.equal(updated.book.plans.at(-1).excludeBalance,true)
})
