import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {assets} from '../dist/assets.js'

function setup(){
  const bundle=assets['/app.js'][1].replace(/\binit\(\)\s*$/,'')
  return runInNewContext(bundle+`
    adopt({rev:0,owner:'u:cf:example',book:blankBook()})
    ;({currencyOptions,parseAndro,check,mergeBooks,cash,amount,calculate,moneyInput,currencies,
       entryAmount,choose(code){setupFresh(state,'international',code);return state}})
  `,{document:Object.assign(new EventTarget(),{querySelector(){}}),window:new EventTarget(),location:{pathname:'/'}})
}

test('search accepts currency names, accents and codes and never renders entered HTML',()=>{
  const {currencyOptions,currencies}=setup()
  assert.equal(Object.keys(currencies).length,155)
  assert.equal((currencyOptions().match(/data-currency="/g)||[]).length,155)
  assert.match(currencyOptions('kWd'),/data-currency="KWD"/)
  assert.match(currencyOptions('euro'),/data-currency="EUR"/)
  assert.match(currencyOptions('krona'),/data-currency="ISK"/)
  assert.doesNotMatch(currencyOptions('<img>'),/<img>/)
  assert.match(currencyOptions('ZZZ'),/No results/)
})

test('all supported currencies format the smallest unit and round-trip through the entry calculator',()=>{
  const ui=setup()
  for(const [code,{digits}] of Object.entries(ui.currencies)){
    assert.ok([0,2,3].includes(digits))
    for(const n of [1,2300,99999999999999,-314159]){
      const input=ui.moneyInput(n,code,true)
      assert.equal(ui.calculate(input,code),n,code)
      assert.equal(ui.amount(n,code).replaceAll(',',''),ui.moneyInput(Math.abs(n),code,n%10**digits!==0),code)
    }
  }
  const book=ui.choose('KWD')
  const merged=ui.mergeBooks(book,{...book,entryStandard:'bd'},{...book,profile:'Example'})
  assert.equal(merged.conflicts.length,0)
  assert.equal(merged.merged.currency,'KWD')
  assert.equal(merged.merged.version,2)
  assert.equal(merged.merged.profile,'Example')
  assert.equal(merged.merged.entryStandard,'bd')
  assert.match(ui.entryAmount(''),/Amount in KWD/)
  assert.match(ui.entryAmount(''),/placeholder="0.000"/)
})

test('CSV imports reject currency mismatches and unrepresentable amounts',()=>{
  const csv=(amount,code)=>'Id,Date,Time,Expense(Transfer Out),Income(Transfer In),Category,Sub-Category,Amount,Currency\n1,20260601,0900,Cash,,Food,Rice,'+amount+','+code
  const ui=setup()
  ui.choose('KWD')
  assert.equal(ui.parseAndro(csv('1.234','KWD')).rows[0].cents,1234)
  assert.throws(()=>ui.parseAndro(csv('1','BDT')),/KWD/)
  assert.throws(()=>ui.parseAndro(csv('1.2345','KWD')),/KWD/)
  assert.throws(()=>ui.parseAndro(csv('12.75','JPY'),'JPY'),/JPY/)
  assert.equal(ui.parseAndro(csv('120.00','JPY'),'JPY').rows[0].cents,120)
})
