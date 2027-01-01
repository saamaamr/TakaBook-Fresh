import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const calculate=runInNewContext(readFileSync('web/ledger.js','utf8')+'\n;calculate')
test('BODMAS groups, exponent associativity and equal-precedence operations match Android',()=>{
  const examples={
    '2+3^2×4':3800,'2^3^2':51200,'-2^2':-400,'(-2)^2':400,'2^-2':25,
    '(120+80)×2':40000,'120+80×2':28000,'18÷3×2':1200,'18÷(3×2)':300,'20-5+2':1700,
    '2(3+1)':800,'3(1+1)(2+3)':3000,'(7+3)^2÷(2×5)':1000,'(6×(8−3)÷5)^2':3600,
    '5^0':100,'0^3':0,'(4.5÷1.5)^3':2700,'২+৩^২×৪':3800,
    '1/3*3':100,'1÷(3−1)÷100':1,'-1/8':-13,'1/8':13,'999999999999.99':99999999999999
  }
  for(const [expr,cents] of Object.entries(examples))assert.equal(calculate(expr),cents,expr)
})
test('additive percentages use the running amount, other percentages are fractions',()=>{
  const examples={'200+10%':22000,'200−10%':18000,'200×10%':2000,'200÷10%':200000,
    '100+10%+10%':12100,'200+(5+5)%':22000,'(২০০+১০০)×১২.৫%':3750,
    '10%':10,'7.5%×200':1500,'(120+80)×10%':2000,'(200−10%)×2':36000,
    '100+50×10%':10500,'200−20%+5':16500,'50%×50%':25,'1+1/3+1/3+1/3':200}
  for(const [expr,cents] of Object.entries(examples))assert.equal(calculate(expr),cents,expr)
})
test('incomplete, unsupported and excessive expressions never yield savable amounts',()=>{
  for(const expr of ['','1/0','2/(3-3)','()','2(3','2+3)','5%%','%5','1 2','2^0.5','2^101','2^(-101)',
    '0^0','0^-2','2^^3','2^','1+','10.001','(5%+)','1.2.3','5e4','2..','2a3',
    '1'.repeat(101),'10^12','((2^100)^100)^100','1/(1-100%)']){
    assert.equal(calculate(expr),null,expr)
  }
})
