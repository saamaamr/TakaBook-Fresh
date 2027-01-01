import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
import {assets} from '../dist/assets.js'
import {fixture,origin} from './fixture.mjs'
import {issueDevice} from '../src/auth.js'

// Render the shipped bundle with in-memory data only. Suppress startup so it
// cannot open IndexedDB or contact a ledger.
function dashboard(wide=false){
  const media=Object.assign(new EventTarget(),{matches:wide})
  const modal={showModal(){this.open=true}}
  const document=Object.assign(new EventTarget(),{querySelector:s=>s==='#modal'?modal:null})
  const app=assets['/app.js'][1].replace(/\binit\(\)\s*$/,'')
  const api=runInNewContext(app+`
    state=blankBook();ym='2026-12';filters=allFilters()
    state.accounts=[{name:'Cash',opening:10000},{name:'Bkash',opening:1000},{name:'Private bank',opening:320000,hiddenOnHome:true}]
    ;({state,overview,heading,homeAccounts,mask:()=>maskBalances=true,mobileBar,categoriesModal,transactions,reports,csvOut,
       entryCatalog,changeEntryItem,saveEntryItem,defaultCategory,glyph,
       blankBook,calculate,moneyInput,cash,needsStarter,freshSetupScreen,settings,setupFresh,check,mergeBooks,importTransactions,
       open:(owner,book=blankBook(),rev=0,base)=>{adopt({owner,book,rev,base});return state}})
  `,{document,window:Object.assign(new EventTarget(),{matchMedia:()=>media}),location:{pathname:'/'},setTimeout(){},clearTimeout(){}})
  return {...api,modal}
}
test('Fresh shows one list at a time and only initializes new ledgers',()=>{
  const ui=dashboard()
  const raw=file=>JSON.parse(readFileSync(new URL('../android/res/raw/'+file+'.json',import.meta.url)))
  const accounts=raw('starter_accounts')
  for(const key of ['bd','international']){
    const book=ui.open('u:cf:new')
    assert.equal(ui.needsStarter(),true)
    const page=ui.freshSetupScreen()
    assert.match(page,/Bangladesh/)
    assert.match(page,/International/)
    assert.ok(page.includes(accounts[key].join(', ')))
    assert.throws(()=>ui.setupFresh(book,'bad'))
    if(key==='bd')ui.setupFresh(book,key)
    else ui.setupFresh(book,key,'BDT')
    assert.equal(book.version,1)
    assert.equal(book.currency,undefined)
    assert.equal(ui.needsStarter(),false)
    assert.deepEqual(Array.from(book.accounts,a=>a.name),accounts[key])
    assert.ok(book.accounts.every(a=>a.opening===0))
    assert.equal(book.primary,'Cash')
    assert.equal(book.rows.length,0)
    assert.throws(()=>ui.setupFresh(book,'bd'))
    assert.throws(()=>ui.check({...book,entryStandard:'unknown'}))
    const catalog=raw(key==='bd'?'household':'international')
    for(const type of ['expense','income']){
      const actual=Object.fromEntries(ui.entryCatalog(book,type).map(x=>[x.cat,Array.from(x.descriptions)]))
      assert.deepEqual(actual,catalog[type])
    }
    ui.settings()
    assert.ok(ui.modal.innerHTML.includes('value="'+key+'" selected'))
  }
  const old=ui.open('u:cf:existing',ui.blankBook(),1)
  assert.equal(ui.needsStarter(),false)
  old.accounts[0].opening=52500
  ui.open('u:cf:existing',old)
  assert.equal(ui.needsStarter(),false)
  assert.throws(()=>ui.setupFresh(old,'bd'))
  ui.open('u:cf:existing',ui.blankBook(),0,old)
  assert.equal(ui.needsStarter(),false)
})
test('International setup requires an explicit currency and keeps exact minor units in entries and exports',()=>{
  const ui=dashboard(),base=ui.blankBook()
  const first=ui.open('u:cf:demo')
  assert.throws(()=>ui.setupFresh(first,'international'))
  assert.throws(()=>ui.setupFresh(first,'international','ZZZ'))
  assert.throws(()=>ui.setupFresh(first,'bd','USD'))
  assert.deepEqual(first,base)
  const ledgers=[]
  for(const [code,entry,minor,display] of [
    ['JPY','25/2',13,'13'],['USD','10+25%',1250,'12.50'],['KWD','1.234',1234,'1.234']
  ]){
    const book=ui.open('u:cf:demo')
    ui.setupFresh(book,'international',code)
    assert.equal(book.version,2)
    assert.equal(book.currency,code)
    assert.equal(ui.check(book),book)
    assert.equal(ui.calculate(entry),minor)
    assert.equal(ui.moneyInput(minor,code,true),display)
    assert.equal(ui.cash(minor).replace(/\u00a0/g,' '),code+' '+display)
    assert.ok(book.accounts.every(a=>a.opening===0))
    const csv=ui.csvOut([{type:'expense',cents:minor}])
    assert.ok(csv.includes('"Amount ('+code+')"'))
    assert.ok(csv.includes('"'+display+'"'))
    assert.throws(()=>ui.check({...book,version:1}))
    assert.throws(()=>ui.check({...book,currency:undefined}))
    assert.throws(()=>ui.check({...book,currency:'ZZZ'}))
    assert.throws(()=>ui.setupFresh(book,'bd'))
    ledgers.push(book)
  }
  const [yen,dollar,dinar]=ledgers
  assert.equal(ui.mergeBooks(base,dinar,base).merged,dinar)
  assert.equal(ui.mergeBooks(base,base,yen).merged,yen)
  const conflict=ui.mergeBooks(base,dollar,dinar)
  assert.equal(conflict.whole,true)
  assert.equal(conflict.currencyConflict,true)
})
test('Fresh protects both ledgers on competing setup choices and merges later preference edits',()=>{
  const ui=dashboard(),base=ui.blankBook()
  const bd=ui.open('u:cf:new'),intl=ui.blankBook()
  ui.setupFresh(bd,'bd');ui.setupFresh(intl,'international','BDT')
  assert.equal(ui.mergeBooks(base,bd,intl).whole,true)
  assert.equal(ui.mergeBooks(base,bd,intl,'theirs').merged,intl)
  assert.equal(ui.mergeBooks(base,bd,structuredClone(bd)).conflicts.length,0)
  const old=ui.blankBook()
  old.accounts[0].opening=5428
  assert.equal(ui.mergeBooks(base,intl,old).whole,true)
  const other=structuredClone(bd)
  other.accounts[0].opening=12345
  ui.saveEntryItem(other,{cat:'Market',sub:'Apples',type:'expense'})
  other.hiddenEntryItems=[{cat:'Housing',sub:'',type:'expense'}]
  const result=ui.mergeBooks(bd,{...bd,entryStandard:'international'},other)
  assert.equal(result.conflicts.length,0)
  assert.equal(result.merged.entryStandard,'international')
  assert.deepEqual(structuredClone(result.merged.accounts),other.accounts)
  const groups=ui.entryCatalog(result.merged,'expense')
  assert.ok(groups.some(g=>g.cat==='Market'&&g.descriptions.includes('Apples')))
  assert.ok(!groups.some(g=>g.cat==='Housing'))
})
test('initial CSV import respects Fresh starter accounts and imported opening balances',()=>{
  const ui=dashboard()
  for(const key of ['bd','international']){
    const book=ui.open('u:cf:new')
    ui.setupFresh(book,key,'BDT')
    const openings=new Map([['Bank',5000]])
    if(key==='bd')openings.set('Bkash',1500)
    ui.importTransactions(book,[],openings)
    ui.check(book)
    assert.equal(book.accounts.find(a=>a.name==='Bank').opening,5000)
    const mobile=book.accounts.filter(a=>a.name.toLowerCase()==='bkash')
    assert.equal(mobile.length,key==='bd'?1:0)
    if(key==='bd')assert.equal(mobile[0].opening,1500)
  }
})
test('Fresh starter choice round-trips between the web and mobile APIs',async t=>{
  const ui=dashboard(),{call,env,login,db}=await fixture()
  t.after(()=>db.close())
  const {cookie}=await login()
  const {owner,book,rev}=await (await call('/api/book',{headers:{cookie}})).json()
  ui.open(owner,book,rev)
  assert.equal(ui.needsStarter(),true)
  ui.setupFresh(book,'international','KWD')
  const shared={'X-Book':owner,'Content-Type':'application/json','X-TakaBook-Currency':'1'}
  const headers={cookie,origin,...shared}
  const put=(path,headers,rev,book)=>call(path,{method:'PUT',headers,body:JSON.stringify({rev,book})})
  assert.equal((await put('/api/book',headers,0,{...book,entryStandard:'unknown'})).status,422)
  assert.equal((await put('/api/book',headers,0,book)).status,200)
  assert.equal((await call('/api/book',{headers:{cookie}})).status,426)
  const {token}=await (await issueDevice(env,owner)).json()
  const device={'X-Device':token,...shared}
  const phone=await (await call('/mobile/book',{headers:device})).json()
  assert.equal(phone.book.entryStandard,'international')
  assert.equal(phone.book.currency,'KWD')
  assert.equal((await put('/mobile/book',device,phone.rev,{...phone.book,currency:'JPY'})).status,422)
  phone.book.entryStandard='bd'
  assert.equal((await put('/mobile/book',device,phone.rev,phone.book)).status,200)
  const result=await (await call('/api/book',{headers})).json()
  assert.equal(result.book.currency,'KWD')
  assert.equal(result.book.entryStandard,'bd')
  assert.deepEqual(result.book.accounts,JSON.parse(JSON.stringify(book.accounts)))
  ui.open(owner,result.book,result.rev)
  assert.equal(ui.needsStarter(),false)
})
test('web household suggestions match the Android list and never write entries on their own',()=>{
  const ui=dashboard()
  const source=JSON.parse(readFileSync(new URL('../android/res/raw/household.json',import.meta.url)))
  const book=ui.state,before=JSON.stringify(book)
  for(const type of ['income','expense']){
    const groups=ui.entryCatalog(book,type)
    for(const [cat,labels] of Object.entries(source[type])){
      const group=groups.find(x=>x.cat===cat)
      assert.ok(group,cat)
      assert.deepEqual(Array.from(group.descriptions),labels)
      assert.ok(group.descriptions.every(x=>x.trim()===x&&x.length>0&&x.length<=150))
      assert.match(ui.glyph(cat,type),/<svg/)
    }
  }
  assert.equal(ui.defaultCategory('expense'),'Food')
  assert.equal(ui.defaultCategory('income'),'Salary')
  assert.equal(JSON.stringify(book),before)
  const find=(cat,type='expense')=>ui.entryCatalog(book,type).find(x=>x.cat===cat)
  assert.ok(find('Groceries').descriptions.includes('Kacha bazar'))
  assert.ok(find('Bonus','income').descriptions.includes('Eid bonus'))
  assert.equal(find('Bonus'),undefined)
  book.rows.push({type:'expense',cat:'Bills',sub:'Electricity',cents:10000,d:'2026-01-05'})
  const original=JSON.stringify(book.rows)
  ui.saveEntryItem(book,{type:'expense',cat:'BILLS',sub:'ELECTRICITY'})
  const bills=find('BILLS').descriptions
  assert.equal(bills[0],'ELECTRICITY')
  assert.equal(bills.filter(x=>x.toLowerCase()==='electricity').length,1)
  ui.changeEntryItem(book,{type:'expense',cat:'BILLS',sub:'LPG cylinder'},'Cylinder refill')
  assert.ok(!find('BILLS').descriptions.includes('LPG cylinder'))
  assert.ok(find('BILLS').descriptions.includes('Cylinder refill'))
  ui.changeEntryItem(book,{type:'expense',cat:'BILLS',sub:''},null)
  assert.equal(find('BILLS')||find('Bills'),undefined)
  assert.equal(JSON.stringify(book.rows),original)
})
test('the web dashboard preserves account exclusions, masking and direct entry actions',()=>{
  const ui=dashboard(),home=ui.overview()
  assert.match(home,/Today’s entries/)
  assert.doesNotMatch(home,/Recent transactions/)
  for(const type of ['income','expense','transfer'])assert.match(home,new RegExp('data-type="'+type+'" aria-label="Add '+type+'"'))
  assert.match(home,/Previous month/)
  assert.match(home,/Next month/)
  assert.match(ui.mobileBar(),/Budget/)
  assert.match(ui.transactions(),/More filters, sorting and export/)
  assert.match(ui.homeAccounts(),/2 of 3 shown/)
  assert.match(ui.homeAccounts(),/৳110</)
  assert.doesNotMatch(ui.homeAccounts(),/Private bank/)
  ui.mask()
  assert.doesNotMatch(ui.homeAccounts(),/৳/)
  assert.match(ui.homeAccounts(),/Show account balances/)
})
test('full report switches scope for totals, sharing and category drilldowns, including an income-only month',()=>{
  const ui=dashboard()
  ui.state.rows=[
    {type:'income',cat:'Salary',d:'2026-12-09',cents:25000},
    {type:'transfer',cat:'Transfer',d:'2026-11-12',cents:15000},
    {type:'expense',cat:'Food & drink',d:'2026-11-10',cents:8000},
    {type:'expense',cat:'Prior year',d:'2025-01-01',cents:55000}
  ]
  ui.categoriesModal()
  assert.match(ui.modal.innerHTML,/data-period="2026-12"/)
  assert.match(ui.modal.innerHTML,/No expenses for this period/)
  assert.match(ui.modal.innerHTML,/Total expenses<\/b><b>৳0<\/b>/)
  assert.match(ui.modal.innerHTML,/৳250/)
  ui.categoriesModal(true)
  assert.match(ui.modal.innerHTML,/data-period="2026"/)
  assert.match(ui.modal.innerHTML,/Net cash flow<\/dt><dd[^>]*>৳170/)
  assert.match(ui.modal.innerHTML,/data-cat="Food &amp; drink" data-when="year"/)
  assert.match(ui.modal.innerHTML,/Total expenses<\/b><b>৳80<\/b>/)
  assert.doesNotMatch(ui.modal.innerHTML,/Prior year/)
})

test('report footers total the selected period and keep transfer and export columns separate',()=>{
  const ui=dashboard()
  const rows=[
    {type:'expense',cat:'Bills',d:'2026-12-23',cents:5001},
    {type:'income',cat:'Salary',d:'2026-12-09',cents:5000},
    {type:'transfer',cat:'Transfer',d:'2026-11-12',cents:15000},
    {type:'expense',cat:'Food',d:'2026-11-10',cents:8025}
  ]
  ui.state.rows=[...rows,{type:'expense',cat:'Prior year',d:'2025-12-05',cents:100000}]
  ui.categoriesModal()
  assert.match(ui.modal.innerHTML,/Total expenses<\/b><b>৳50\.01<\/b>/)
  ui.categoriesModal(true)
  assert.match(ui.modal.innerHTML,/Total expenses<\/b><b>৳130\.26<\/b>/)
  const annual=ui.reports()
  assert.ok(annual.indexOf('class="report reportTotal"')>annual.lastIndexOf('data-do="month"'))
  assert.match(annual,/<b>Total<\/b><b>৳50<\/b><b>৳130\.26<\/b><b>৳150<\/b><b class="out">−৳80\.26<\/b>/)
  const csv=ui.csvOut(rows,true).split('\r\n')
  assert.equal(csv.length,rows.length+2)
  assert.equal(csv.at(-1).split(',').length,csv[0].split(',').length)
  assert.match(csv.at(-1),/^"Total","","","","","130\.26","50\.00","150\.00",/)
  assert.equal(ui.csvOut(rows).split('\r\n').length,rows.length+1)
  ui.state.rows=[]
  assert.match(ui.reports(),/<b>Total<\/b><b>৳0<\/b><b>৳0<\/b><b>৳0<\/b><b class="in">৳0<\/b>/)
})

test('desktop uses the original three cards and full account controls with date browsing and the dynamic chart',()=>{
  const ui=dashboard(true),home=ui.overview()
  assert.match(ui.heading(),/Previous month/)
  assert.equal((home.match(/class="card kpi /g)||[]).length,3)
  assert.doesNotMatch(home,/flowCard|quickActions|Recent transactions/)
  assert.match(home,/Choose accounts on Home/)
  assert.match(home,/Rearrange accounts/)
  assert.match(home,/Through Dec 2026/)
  assert.match(home,/Today’s entries/)
  assert.match(home,/Jump to date/)
  assert.match(home,/Spending by category/)
  assert.doesNotMatch(ui.homeAccounts(),/Private bank/)
  ui.mask()
  assert.doesNotMatch(ui.homeAccounts(),/৳/)
  const phone=dashboard()
  assert.match(phone.overview(),/flowCard/)
  assert.doesNotMatch(phone.heading(),/Previous month/)
})
