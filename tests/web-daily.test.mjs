import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const scripts=['ledger','daily','app'].map(name=>readFileSync(new URL('../web/'+name+'.js',import.meta.url),'utf8'))
const expense=(d,sub,time='11:15')=>({id:sub,d,time,type:'expense',from:'Cash',cat:'Food',sub,cents:1200})
function home(rows=[]){
  let time=new Date(2026,11,31,23,59,59).getTime(),timer,focus,destination
  class Clock extends Date{
    constructor(...args){super(...(args.length?args:[time]))}
    static now(){return time}
  }
  const listeners={}
  const card={
    querySelector(selector){return {focus(){focus=selector}}}
  }
  const document={
    addEventListener(event,callback){(listeners[event]??=[]).push(callback)},
    querySelector(selector){
      if(selector==='#dailyEntries')return card
      if(selector==='#dailyEntries .dailyHead')return {dataset:{dayToday:card.innerHTML.match(/data-day-today="([^"]+)"/)[1]}}
      return null
    }
  }
  const context={
    Date:Clock,state:{rows},ym:'2025-01',symbols:{},init(){},location:{pathname:'/'},window:new EventTarget(),
    document,setTimeout(fn,delay){timer={fn,delay}},clearTimeout(){}
  }
  const ui=runInNewContext([...scripts,'({dailyEntries,stepDay})'].join('\n;\n'),context)
  context.go=(view,filters)=>{destination=[view,filters.when]}
  card.innerHTML=ui.dailyEntries()
  function event(type,action,value){
    const target={dataset:{dayAction:action},value,closest:selector=>selector==='[data-day-action]'?target:null}
    for(const listener of listeners[type])listener({target})
  }
  return {
    get html(){return card.innerHTML},get focus(){return focus},get ym(){return context.ym},
    click:action=>event('click',action),jump:date=>event('change','jump',date),
    get destination(){return destination},
    render:()=>{card.innerHTML=ui.dailyEntries()},step:ui.stepDay,
    midnight(){time+=timer.delay;timer.fn()},
    resumeTomorrow(){time+=86400000;event('visibilitychange')}
  }
}

test('home shows every entry on the local day with edit controls, newest first and independent of month',()=>{
  const rows=Array.from({length:8},(_,i)=>expense('2026-12-31','Meal '+i,'11:0'+i))
  rows.push(expense('2026-12-30','Yesterday'),expense('2027-01-01','Tomorrow'))
  const ui=home(rows)
  assert.match(ui.html,/Today’s entries/)
  assert.match(ui.html,/See all/)
  assert.match(ui.html,/aria-label="Jump to date"/)
  assert.equal((ui.html.match(/class="descr" data-do="edit"/g)||[]).length,8)
  assert.ok(ui.html.indexOf('Meal 7')<ui.html.indexOf('Meal 0'))
  assert.doesNotMatch(ui.html,/Yesterday|Tomorrow/)
  ui.click('previous')
  assert.match(ui.html,/Daily entries/)
  assert.match(ui.html,/Yesterday/)
  assert.doesNotMatch(ui.html,/Meal|Tomorrow/)
  assert.match(ui.focus,/previous/)
  ui.click('next')
  assert.match(ui.html,/Today’s entries/)
  ui.click('next')
  assert.match(ui.html,/Tomorrow/)
  ui.click('next')
  assert.match(ui.html,/No entries for this date\./)
  ui.click('today')
  assert.match(ui.html,/Meal 0/)
  ui.click('history')
  assert.deepEqual(ui.destination,['Transactions','all'])
  assert.equal(ui.ym,'2025-01')
  assert.equal(rows[0].sub,'Meal 0')
})

test('calendar jumps persist through refreshes and handle leap days, invalid input and ledger date limits',()=>{
  const rows=[expense('2024-02-29','<Lunch>')]
  const ui=home(rows)
  assert.match(ui.html,/No entries today\./)
  ui.jump('2024-02-29')
  assert.match(ui.html,/&lt;Lunch&gt;/)
  rows.push(expense('2024-02-29','Synced entry'))
  ui.render()
  assert.match(ui.html,/Synced entry/)
  ui.jump('2026-02-29')
  assert.match(ui.html,/Synced entry/)
  ui.click('next')
  assert.match(ui.html,/2024-03-01/)
  ui.jump('1900-01-01')
  assert.match(ui.html,/data-day-action="previous"[^>]*disabled/)
  ui.jump('9999-12-31')
  assert.match(ui.html,/data-day-action="next"[^>]*disabled/)
  assert.equal(ui.step('2026-03-08',1),'2026-03-09')
  assert.equal(ui.step('2026-11-01',-1),'2026-10-31')
  assert.equal(ui.ym,'2025-01')
})

test('today follows midnight or a resumed tab and keeps a manually chosen day in place',()=>{
  const ui=home()
  ui.midnight()
  assert.match(ui.html,/2027-01-01/)
  ui.resumeTomorrow()
  assert.match(ui.html,/2027-01-02/)
  ui.jump('2025-12-25')
  ui.midnight()
  assert.match(ui.html,/2025-12-25/)
  ui.click('today')
  assert.match(ui.html,/2027-01-03/)
})
