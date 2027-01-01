import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as library from 'pdf-lib'
import {assets} from '../dist/assets.js'

const js=['ledger','share','spending','app'].map(name=>readFileSync(new URL('../web/'+name+'.js',import.meta.url),'utf8')).join('\n;\n')
const currencies=JSON.parse(readFileSync(new URL('../android/res/raw/currencies.json',import.meta.url)))
const row=(d,type,cents,cat)=>({d,type,cents,cat,time:'09:00',sub:'Private label',
  from:type==='income'?'':'Private bank',to:type==='expense'?'':'Private destination',note:'Private note',payee:'Private counterparty'})
function client(rows,currency){
  const panel={showModal(){this.open=true}}
  const document=Object.assign(new EventTarget(),{querySelector:s=>s==='#modal'?panel:null})
  return runInNewContext(assets['/pdf-lib.min.js'][1]+'\n;'+js+'\n;loadCurrencies(catalog);({reportSnapshot,reportPDF,canShareReport,kpis,PDFLib,csvOut,reports,categoriesModal,modal,state})',{
    document,window:new EventTarget(),navigator:{},init(){},location:{pathname:'/'},setTimeout,clearTimeout,
    catalog:currencies,state:{rows,profile:'Private name',...(currency?{version:2,currency}:{version:1})},ym:'2026-12',symbols:{}
  })
}
const rows=[row('2026-12-08','income',200000,'Salary'),row('2026-12-14','expense',225000,'Food'),
  row('2026-12-18','transfer',100000,'Move'),row('2026-10-01','expense',2500,'Food'),
  row('2025-12-02','expense',10000,'Other year')]

test('report tables, chart legends and annual CSV keep separate amounts and exclude transfers from net',()=>{
  const {reports,categoriesModal,modal,csvOut}=client(rows)
  const year=reports()
  assert.match(year,/<span>Transfers<\/span><span>Net<\/span>/)
  assert.match(year,/৳2,000<\/span><span>৳2,250<\/span><span>৳1,000<\/span><b class="out">−৳250/)
  for(const annual of [false,true]){
    categoriesModal(annual)
    assert.equal(modal.innerHTML.match(/class="reportDot"/g).length,1)
    assert.match(modal.innerHTML,/class="reportPie"/)
    assert.match(modal.innerHTML,/<dt>Transfers<\/dt><dd class="">৳1,000/)
    assert.doesNotMatch(modal.innerHTML,/Private|Salary|Move/)
  }
  const csv=csvOut(rows,true).split('\r\n')
  assert.match(csv[0],/"Expense \(BDT\)","Income \(BDT\)","Transfer \(BDT\)"/)
  assert.match(csv[1],/,"","2000.00","",/)
  assert.match(csv[2],/,"2250.00","","",/)
  assert.match(csv[3],/,"","","1000.00",/)
  assert.match(csvOut(rows).split('\r\n')[0],/"Amount \(BDT\)"/)
})

test('the quick summary and PDF model contain only the selected period and aggregate values',()=>{
  const {reportSnapshot,kpis,canShareReport}=client(rows)
  const month=reportSnapshot('2026-12'),year=reportSnapshot('2026')
  assert.equal(month.text,'TakaBook · December 2026\nIncome  ৳2,000\nExpenses  ৳2,250\nNet cash flow  −৳250\nTransfers  ৳1,000')
  assert.equal(month.months.length,0)
  assert.equal(year.months.length,12)
  assert.equal(year.months[9].net,-2500)
  assert.equal(year.months[11].net,month.totals.net)
  assert.equal(year.totals.net,-27500)
  assert.equal(year.categories[0][1],227500)
  assert.doesNotMatch(JSON.stringify([month,year]),/Private|Salary|Other year|Move/)
  assert.doesNotMatch(year.text,/Food/)
  assert.match(kpis(true),/kpi net deficit/)
  assert.equal(canShareReport({text:year.text}),false)
  assert.equal(reportSnapshot('2026-02').totals.net,0)
})

test('Fresh text and PDFs retain the selected currency and its precision across asynchronous rendering',async()=>{
  const data=[row('2026-12-01','income',12345,'Wages'),row('2026-12-02','expense',23812,'Meals'),
    row('2026-12-03','transfer',98543,'Transfer')]
  for(const [code,income,expense,net,transfer] of [
    ['JPY','12,345','23,812','11,467','98,543'],
    ['EUR','123.45','238.12','114.67','985.43'],
    ['KWD','12.345','23.812','11.467','98.543']
  ]){
    const {reportSnapshot,reportPDF,PDFLib,state}=client(data,code)
    const reports=[reportSnapshot('2026-12'),reportSnapshot('2026',true)]
    // A later ledger change must not affect a report prepared from the previous ledger.
    delete state.currency
    state.version=1
    for(const report of reports){
      assert.equal(report.currency,code)
      assert.equal(report.text.replace(/\u00a0/g,' '),[
        report.title,'Income  '+code+' '+income,'Expenses  '+code+' '+expense,
        'Net cash flow  −'+code+' '+net,'Transfers  '+code+' '+transfer
      ].join('\n'))
      const file=await library.PDFDocument.load(new Uint8Array(await reportPDF(report,PDFLib)))
      const text=printedText(file)
      assert.doesNotMatch(text,/BDT|৳/)
      assert.equal(text.split('Amounts in '+code).length-1,file.getPageCount())
      assert.ok(text.includes(code+' -'+net))
      assert.ok(text.includes('Total expenses\n'+expense))
      if(report.detailed)assert.ok(text.endsWith(['Total',expense,income,transfer].join('\n')))
    }
  }
})

test('PDFs are A4, handle multiple pages and empty periods, and use a cached local library',async()=>{
  assert.match(assets['/sw.js'][1],/pdf-lib\.min\.js/)
  assert.equal(assets['/pdf-lib.min.js'][0].split(';')[0],'application/javascript')
  const {reportSnapshot,reportPDF,PDFLib}=client(Array.from({length:65},(_,i)=>row('2026-02-01','expense',100,'Group '+i)))
  for(const [period,count] of [['2026',3],['2026-03',1]]){
    const snapshot=reportSnapshot(period)
    const file=await library.PDFDocument.load(new Uint8Array(await reportPDF(snapshot,PDFLib)))
    assert.equal(file.getTitle(),snapshot.title)
    assert.ok(file.getPageCount()>=count)
    assert.doesNotMatch(printedText(file),/Private|Detailed report/)
    for(const page of file.getPages())assert.deepEqual(page.getSize(),{width:595,height:842})
  }
})

test('detailed monthly and annual breakdowns reconcile in cents and keep text summaries unchanged',()=>{
  const data=[
    row('2024-02-29','expense',132,'Food'),row('2024-02-29','income',96,'Sales'),
    row('2024-02-03','transfer',901,'Transfer'),row('2024-02-29','income',22,'Sales'),
    row('2024-03-01','income',10,'Interest'),row('2023-02-28','expense',100,'Other year')
  ]
  const original=structuredClone(data)
  const {reportSnapshot}=client(data)
  const month=reportSnapshot('2024-02',true),year=reportSnapshot('2024',true)
  for(const report of [month,year]){
    const summary=reportSnapshot(report.period)
    assert.equal(report.detailed,true)
    assert.equal(report.text,summary.text)
    assert.deepEqual(report.totals,summary.totals)
    assert.doesNotMatch(JSON.stringify(report),/Private bank|Private note|Private name|Other year/)
    assert.doesNotMatch(report.text,/Sales|Interest|Food|Private/)
  }
  assert.deepEqual(structuredClone(month.days).map(({income,expense,transfer,net})=>[income,expense,transfer,net]),
    [[0,0,901,0],[118,132,0,-14]])
  assert.match(month.days[1].label,/29/)
  assert.deepEqual(structuredClone(month.incomeCategories),[['Sales',118]])
  assert.deepEqual(structuredClone(year.incomeCategories),[['Sales',118],['Interest',10]])
  assert.deepEqual(structuredClone(year.categories),[['Food',132]])
  assert.equal(year.months.length,12)
  assert.equal(year.months[1].transfer,901)
  assert.equal(year.months[1].net,-14)
  assert.equal(year.months[2].net,10)
  assert.equal(year.totals.net,-4)
  assert.deepEqual(data,original)
})

test('only the detailed format lists entries in date order, with transfer accounts withheld',()=>{
  const data=[
    {...row('2026-12-31','expense',350,'Meals'),sub:'Lunch',source:'Private source',time:'12:00'},
    {...row('2026-12-01','transfer',1000,'Private account'),sub:'Private bank to savings',to:'Private savings',time:'14:00'},
    {...row('2026-01-01','income',2000,'Sales'),sub:'January sale'},
    {...row('2026-12-01','income',610,'Sales'),sub:'December sale',time:'08:00'},
    row('2027-01-01','expense',1300,'Other year')
  ]
  const {reportSnapshot}=client(data)
  const entries=[
    {d:'2026-12-01',type:'income',cents:610,cat:'Sales',sub:'December sale'},
    {d:'2026-12-01',type:'transfer',cents:1000,cat:'Transfer',sub:''},
    {d:'2026-12-31',type:'expense',cents:350,cat:'Meals',sub:'Lunch'}
  ]
  for(const period of ['2026-12','2026']){
    const summary=reportSnapshot(period),detail=reportSnapshot(period,true)
    assert.doesNotMatch(JSON.stringify(summary),/Private|Lunch|December sale|January sale|Other year/)
    assert.doesNotMatch(JSON.stringify(detail),/Private|Other year/)
    assert.doesNotMatch(detail.text,/Lunch|December sale|January sale/)
    const expected=period==='2026'?[{d:'2026-01-01',type:'income',cents:2000,cat:'Sales',sub:'January sale'},...entries]:entries
    assert.deepEqual(structuredClone(detail.entries),expected)
  }
})

// Read the standard-font text drawn by pdf-lib for these ASCII fixtures.
function printedText(file,fromPage=0){
  const words=[]
  for(const page of file.getPages().slice(fromPage)){
    const streams=page.node.Contents()
    for(let i=0;i<streams.size();i++){
      const content=Buffer.from(library.decodePDFRawStream(streams.lookup(i)).decode()).toString('latin1')
      for(const [,hex] of content.matchAll(/<([a-f0-9]+)> Tj/gi))words.push(Buffer.from(hex,'hex').toString('latin1'))
    }
  }
  return words.join('\n')
}

test('an annual summary with twelve short categories and totals still fits on one page',async()=>{
  const data=Array.from({length:12},(_,i)=>row('2026-'+String(i+1).padStart(2,'0')+'-01','expense',100,'Category '+(i+1)))
  const {reportSnapshot,reportPDF,PDFLib}=client(data)
  const file=await library.PDFDocument.load(new Uint8Array(await reportPDF(reportSnapshot('2026'),PDFLib)))
  assert.equal(file.getPageCount(),1)
  assert.match(printedText(file),/Total expenses\n12$/)
})

test('detailed PDFs paginate, handle empty periods and keep private fields off the printed pages',async()=>{
  const data=Array.from({length:115},(_,i)=>({
    ...row('2026-01-'+String(i%31+1).padStart(2,'0'),'expense',100,'Meals'),
    sub:'Item '+String(i).padStart(3,'0'),source:'Private source'
  }))
  data.push({...row('2026-01-02','income',1234,'Wages'),sub:'Employer'})
  data.push({...row('2026-01-03','transfer',1200,'Transfer'),sub:'Private bank to destination'})
  data.push(row('2025-01-03','expense',500,'Other year'))
  const {reportSnapshot,reportPDF,PDFLib}=client(data)
  for(const period of ['2026-01','2026','2026-02','2027']){
    const report=reportSnapshot(period,true)
    const file=await library.PDFDocument.load(new Uint8Array(await reportPDF(report,PDFLib)))
    const text=printedText(file)
    assert.match(file.getTitle(),/Detailed/)
    assert.doesNotMatch(text,/Private|Other year/)
    for(const page of file.getPages())assert.deepEqual(page.getSize(),{width:595,height:842})
    if(period==='2026-01'||period==='2026'){
      assert.ok(file.getPageCount()>=4)
      assert.match(text,period==='2026-01'?/31 Jan/:/December/)
      assert.match(text,/BDT -102\.66/)
      assert.match(text,/Wages/)
      assert.match(text,/Employer/)
      assert.match(text,/Total\n12\.34\n115\n12\n-102\.66/)
      assert.match(text,/Total income\n12\.34/)
      assert.match(text,/Total expenses\n115/)
      assert.match(text,/Total\n115\n12\.34\n12$/)
      assert.match(printedText(file,-1),/Item \d{3}\nTotal\n/)
      assert.deepEqual((text.match(/Item \d{3}/g)||[]).sort(),data.slice(0,115).map(x=>x.sub))
    }else{
      assert.ok(file.getPageCount()>=1)
      assert.doesNotMatch(text,/Wages|Meals|Employer|Item \d/)
      assert.equal(report.totals.net,0)
      assert.equal(report.entries.length,0)
      assert.match(text,/No transactions recorded\nTotal\n0\n0\n0$/)
    }
  }
})

test('expense pies reconcile by period and transactions print in separate amount columns',async()=>{
  const data=[
    row('2026-12-01','expense',1200,'Meals'),row('2026-12-01','income',3000,'Wages'),
    row('2026-12-01','transfer',5400,'Move'),row('2026-11-03','expense',400,'Music')
  ]
  const {reportSnapshot,reportPDF,PDFLib}=client(data)
  for(const period of ['2026-12','2026'])for(const detailed of [false,true]){
    const file=await library.PDFDocument.load(new Uint8Array(await reportPDF(reportSnapshot(period,detailed),PDFLib)))
    const text=printedText(file)
    if(period==='2026'){
      assert.match(text,/Month\nIncome\nExpenses\nTransfers\nNet cash flow/)
      assert.match(text,/75\.0%/)
      assert.match(text,/25\.0%/)
    }else assert.match(text,/100\.0%/)
    const expenseTotal=period==='2026'?'16':'12'
    if(!detailed){
      assert.ok(text.endsWith('Total expenses\n'+expenseTotal))
      continue
    }
    assert.match(text,/Date\nCategory\nDescription\nExpense\nIncome\nTransfer/)
    const amounts=[],totals=[]
    let inTransactions=false,inTotal=false
    for(const page of file.getPages()){
      const content=Buffer.from(library.decodePDFRawStream(page.node.Contents().lookup(0)).decode()).toString('latin1')
      for(const [,x,hex] of content.matchAll(/1 0 0 1 ([\d.]+) [\d.]+ Tm\n<([a-f0-9]+)> Tj/gi)){
        const value=Buffer.from(hex,'hex').toString('latin1')
        if(value==='Transactions')inTransactions=true
        if(!inTransactions)continue
        if(value==='Total'){inTotal=true;continue}
        if(inTotal)totals.push([value,Math.round(Number(x))])
        else if(['12','30','54'].includes(value))amounts.push([value,Math.round(Number(x))])
      }
    }
    assert.deepEqual(amounts.map(([value])=>value),['12','30','54'])
    const [expense,income,transfer]=amounts.map(([,x])=>x)
    assert.ok(expense>330&&expense<402&&income>407&&income<479&&transfer>483&&transfer<555)
    assert.deepEqual(totals,[[expenseTotal,expense],['30',income],['54',transfer]])
    assert.ok(text.endsWith(['Total',expenseTotal,'30','54'].join('\n')))
  }
})
