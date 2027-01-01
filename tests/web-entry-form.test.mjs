import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {webcrypto} from 'node:crypto'

const source=['ledger','daily','app'].map(n=>readFileSync(new URL('../web/'+n+'.js',import.meta.url),'utf8'))
function fixture(){
  const expr={
    get value(){return this.text||''},
    set value(text){this.text=text;this.selectionStart=this.selectionEnd=text.length},
    setRangeText(key,start,end){
      this.value=this.value.slice(0,start)+key+this.value.slice(end)
      this.selectionStart=this.selectionEnd=start+key.length
    },
    blur(){}
  }
  expr.value=''
  const nodes={
    '#expr':expr,'#calculated':{},'#error':{},'#keypad':{hidden:true,scrollIntoView(){}},
    '#entry [data-do=calc]':{focus(){},setAttribute(k,v){this[k]=v}},
    '#splitToggle':{checked:false},'.splitFields':{},'#pinLabel':{},'#part':{},'#remaining':{},
    '#entryDate':{value:'2024-02-28'},'#entryTime':{value:'17:10'},'.entryDay time':{dataset:{}},
    '.entryWhen>label time':{},'.entryDay [data-step="-1"]':{},'.entryDay [data-step="1"]':{}
  }
  const editor={type:'expense',newAccounts:new Set(),id:'',source:''}
  const state={rows:[],plans:[],accounts:[{name:'Cash'}],pinned:[]}
  const context={editor,state,FormData:Map,symbols:{},crypto:webcrypto,location:{pathname:'/'},window:new EventTarget(),
    document:{querySelector:s=>nodes[s],addEventListener(){}},init(){},persist(fn){fn(state);return true},
    view:'Overview',budgetHint(){},ym:'2024-02'}
  const api=runInNewContext([...source,'({handle,entryAmount,enterKey,toggleKeypad,today,entryOptions,payeeField,saveEntry})'].join('\n;\n'),context)
  context.render=()=>{}
  return {nodes,expr,editor,state,...api}
}

test('calculator respects the caret, operator changes, decimal precision and Done',()=>{
  const {expr,nodes,enterKey,toggleKeypad}=fixture()
  expr.value='20'
  expr.selectionStart=0
  toggleKeypad()
  assert.equal(expr.inputMode,'none')
  for(const k of '+×2.257')enterKey(k)
  assert.equal(expr.value,'20×2.25')
  assert.match(nodes['#calculated'].textContent,/decimal places/)
  enterKey('⌫')
  enterKey('Done')
  assert.equal(expr.value,'44')
  assert.equal(nodes['#calculated'].textContent,'= ৳44 BDT')
  assert.equal(nodes['#keypad'].hidden,true)
  assert.equal(expr.inputMode,'decimal')
  enterKey('AC')
  for(const k of '.5÷0=')enterKey(k)
  assert.equal(expr.value,'0.5÷0')
  assert.equal(nodes['#calculated'].className,'out')
})

test('keypad groups calculations, inserts multiplication and applies percentages in context',()=>{
  const {nodes,expr,enterKey,entryAmount}=fixture()
  const keys=entryAmount('')
  for(const k of ['AC','(',')','⌫','%','^','=','Done'])assert.ok(keys.includes(`data-digit="${k}"`))
  for(const [input,formula,result] of [
    ['(120+80)×2','(120+80)×2','400'],
    ['2+3^2×4','2+3^2×4','38'],
    ['2^−2','2^−2','0.25'],
    ['2(3+1)','2×(3+1)','8'],
    ['(.5+1)2','(0.5+1)×2','3'],
    ['10%20','10%×20','2'],
    ['200+10%','200+10%','220'],
    ['200−10%','200−10%','180'],
    ['200×10%','200×10%','20']
  ]){
    enterKey('AC')
    for(const k of input)enterKey(k)
    assert.equal(expr.value,formula)
    assert.equal(nodes['#calculated'].textContent,'= ৳'+result+' BDT')
    enterKey('=')
    assert.equal(expr.value,result)
  }
})

test('keypad guards extra closing parentheses and duplicate percentages',()=>{
  const {expr,nodes,enterKey}=fixture()
  const display=nodes['#calculated']
  for(const k of '(4+6')enterKey(k)
  assert.match(display.textContent,/Close the parentheses/)
  enterKey(')')
  enterKey(')')
  assert.equal(expr.value,'(4+6)')
  assert.equal(display.className,'out')
  enterKey('%')
  enterKey('%')
  assert.equal(expr.value,'(4+6)%')
  assert.equal(display.className,'out')
})

test('date controls move one day through leap years without overwriting the time',async()=>{
  const {nodes,handle,today}=fixture()
  const pick=step=>handle('entryDay',{step:String(step)})
  const day=nodes['#entryDate']
  await pick(1)
  assert.equal(day.value,'2024-02-29')
  await pick(1)
  assert.equal(day.value,'2024-03-01')
  await pick(-1)
  assert.equal(day.value,'2024-02-29')
  day.value='1900-01-01'
  await pick(-1)
  assert.equal(day.value,'1900-01-01')
  assert.equal(nodes['.entryDay [data-step="-1"]'].disabled,true)
  await pick(0)
  assert.equal(day.value,today())
  assert.equal(nodes['.entryWhen>label time'].textContent,'17:10')
})

test('calculated split expense saves both parts with exclusions and next-month reminders',async()=>{
  const {state,nodes,enterKey,saveEntry,expr}=fixture()
  nodes['#splitToggle'].checked=true
  nodes['#part'].value='20.25'
  for(const k of '60+30')enterKey(k)
  assert.match(nodes['#remaining'].textContent,/৳69\.75/)
  assert.equal(nodes['#pinLabel'].hidden,true)
  nodes['#entry']=Object.entries({expr:expr.value,part:'20.25',split:'on',pin:'on',second:'Living',detail:'Soap',
    sub:'Lunch',cat:'Food',from:'Cash',payee:'  Market  ',monthly:'on',d:'2024-01-31',time:'17:10',note:''})
  await saveEntry(false)
  assert.equal(state.rows.length,2)
  assert.equal(state.rows[0].cents,6975)
  assert.equal(state.rows[1].cents,2025)
  assert.equal(state.pinned.length,0)
  assert.equal(state.plans.length,2)
  assert.ok(state.plans.every(p=>p.d==='2024-02-29'&&p.day===31))
  for(const item of [...state.rows,...state.plans]){
    assert.equal(item.payee,'Market')
    assert.equal(item.time,'17:10')
    assert.equal(item.excludeBalance,true)
    assert.equal(item.excludeBudget,true)
  }
})

test('payees stay within type, are escaped and reminder options respect edit mode',()=>{
  const {editor,state,payeeField,entryOptions}=fixture()
  state.rows.push({type:'expense',payee:'<Store>'},{type:'income',payee:'Client'})
  assert.match(payeeField(editor),/&lt;Store&gt;/)
  assert.doesNotMatch(payeeField(editor),/Client/)
  assert.match(payeeField({type:'income'}),/Received from/)
  assert.match(entryOptions(editor,['Food','Living']),/name="monthly"/)
  assert.doesNotMatch(entryOptions({type:'expense',id:'old'}),/name="monthly"/)
  assert.doesNotMatch(entryOptions({type:'income',plan:true}),/name="monthly"|name="budget"/)
  assert.doesNotMatch(entryOptions({type:'transfer'}),/name="budget"/)
})
