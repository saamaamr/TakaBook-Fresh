import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const scripts=['ledger','spending','app'].map(name=>readFileSync(new URL('../web/'+name+'.js',import.meta.url),'utf8'))
const {donut,expenseSlices,reportPie}=runInNewContext([...scripts,';({donut,expenseSlices,reportPie})'].join('\n'),{
  symbols:{Tag:''},init(){},location:{pathname:'/'},window:new EventTarget(),
  document:Object.assign(new EventTarget(),{querySelector:()=>null})
})
const expense=(cat,cents)=>({cat,cents,type:'expense'})

test('the report pie includes all expenses with matched labels, including a single full slice and tiny shares',()=>{
  assert.equal(reportPie(expenseSlices([],0),0),'')
  const one=reportPie(expenseSlices([['Food & drink',100],['Zero',0]],100),100)
  assert.match(one,/Food &amp; drink · ৳1 · 100\.0%/)
  assert.doesNotMatch(one,/Zero/)
  assert.equal((one.match(/A63 63/g)||[]).length,2)
  const groups=Array.from({length:10},(_,i)=>['Group '+i,i?1:9900])
  const slices=expenseSlices(groups,9909),html=reportPie(slices,9909)
  assert.equal((html.match(/<path /g)||[]).length,10)
  assert.equal(new Set(slices.map(x=>x.color)).size,10)
  assert.match(html,/Group 9 · ৳0\.01 · &lt;0\.1%/)
  assert.doesNotMatch(html,/NaN|undefined/)
})

test('the ring uses every expense group and the legend ranks the top seven after aggregation',()=>{
  const entries=[expense('H',200),expense('C',700),expense('A',100),expense('D',600),
    expense('B',800),expense('G',300),expense('I',100),expense('F',400),expense('E',500),
    expense('A',800),{cat:'Salary',cents:9000,type:'income'},{cat:'Bank',cents:7000,type:'transfer'}]
  const html=donut(entries)
  assert.match(html,/Top 7 of 9 categories/)
  assert.match(html,/<strong>৳45<\/strong>/)
  assert.match(html,/<title>A · ৳9 · 20%<\/title>/)
  assert.match(html,/<title>I · ৳1 · 2.2%<\/title>/)
  assert.doesNotMatch(html,/undefined|NaN|Salary|Bank|All other/)
  assert.deepEqual([...html.matchAll(/data-cat="(.)" data-when="month"/g)].map(x=>x[1]),[...'ABCDEFG'])
  const arcs=[...html.matchAll(/<circle [^>]*stroke="([^"]+)" stroke-dasharray="([^ ]+) [^"]+" stroke-dashoffset="([^"]+)"/g)]
  assert.equal(arcs.length,9)
  assert.equal(new Set(arcs.map(x=>x[1])).size,9)
  let offset=0
  for(const [index,[,,arc,start]] of arcs.entries()){
    const span=(9-index)/45*100
    assert.ok(Math.abs(-start-offset-(span-arc)/2)<1e-8)
    assert.ok(arc>0&&arc<=span)
    offset+=span
  }
})

test('a single category is a full circle, no spending shows an add action',()=>{
  const html=donut([expense('All other',100),expense('Other',0)])
  assert.match(html,/stroke-dasharray="100 0"/)
  assert.match(html,/data-do="category"[^>]+data-cat="All other"/)
  assert.doesNotMatch(html,/Top 7|Other/)
  for(const rows of [[],[expense('Zero',0)],[{type:'transfer',cents:9000}]]){
    const none=donut(rows)
    assert.match(none,/No expenses for this period/)
    assert.match(none,/data-do="add"/)
    assert.doesNotMatch(none,/<circle|NaN/)
  }
})

test('annual report links retain their scope and escape labels, even with tiny and large amounts',()=>{
  const name='খাবার & "coffee" <test>'
  const html=donut([expense(name,1),expense('Housing',99999999999998)],true)
  assert.match(html,/data-do="categories"/)
  assert.match(html,/খাবার &amp; &quot;coffee&quot; &lt;test&gt; · ৳0.01 · &lt;0.1%/)
  assert.doesNotMatch(html,/<test>|data-when="month"|NaN/)
  assert.equal((html.match(/data-when="year"/g)||[]).length,2)
  assert.match(html,/<strong>৳999,999,999,999.99<\/strong>/)
  assert.ok([...html.matchAll(/stroke-dasharray="([^ ]+)/g)].every(m=>Number(m[1])>0))
})
