import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const scripts=['ledger','app'].map(name=>readFileSync(new URL('../web/'+name+'.js',import.meta.url),'utf8'))

test('only a negative current net cash flow gets the deficit card, regardless of trend',()=>{
  const state={rows:[
    {d:'2026-09-01',type:'expense',cents:5000},
    {d:'2026-10-01',type:'income',cents:10000},
    {d:'2026-10-01',type:'expense',cents:12000}
  ]}
  const kpis=runInNewContext([...scripts,'kpis'].join('\n'),{
    state,ym:'2026-10',symbols:{},init(){},location:{pathname:'/'},window:new EventTarget(),
    document:Object.assign(new EventTarget(),{querySelector:()=>null})
  })
  for(const [priorType,expense,amount,trend,deficit] of [
    ['expense',12000,'−৳20','positive',true],
    ['income',9000,'৳10','negative',false],
    ['expense',10000,'৳0','positive',false],
    ['income',10001,'−৳0.01','negative',true]
  ]){
    state.rows[0].type=priorType
    state.rows[2].cents=expense
    const cards=kpis().match(/<button\b.*?<\/button>/gs)
    assert.equal(cards.length,3)
    const [net,income,expenses]=cards
    assert.ok(net.includes('>'+amount+'</strong>'))
    assert.ok(net.includes('class="chip '+trend+'"'))
    assert.equal(/\bdeficit\b/.test(net.split('>')[0]),deficit,amount)
    assert.doesNotMatch(income+expenses,/\bdeficit\b/)
  }
})
