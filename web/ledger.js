const pad=n=>String(n).padStart(2,'0')
const today=()=>{const d=new Date();return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')}
function monthStep(ym,delta){
  let n=Number(ym.slice(0,4))*12+Number(ym.slice(5,7))-1+delta
  return `${Math.floor(n/12)}-${pad((n%12)+1)}`
}
const dateOK=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&d>='1900-01-01'&&d<='9999-12-31'&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d
const digits=s=>s.replace(/[০-৯]/g,c=>String('০১২৩৪৫৬৭৮৯'.indexOf(c)))
// A ledger has one currency. All amount fields are integers in its minor unit.
// Version 1 always uses BDT. Version 2 is reserved for other currencies.
const currencies=Object.create(null)
currencies.BDT={name:'Bangladeshi Taka',digits:2}
function loadCurrencies(catalog){Object.assign(currencies,catalog)}
function currencyCode(book){return book?.currency||'BDT'}
function currencyDigits(code){return currencies[code].digits}
function activeCurrency(){return currencyCode(typeof state==='undefined'?null:state)}
function currencyMark(code=activeCurrency()){return code==='BDT'?'৳':code}
function moneyInput(n,code=activeCurrency(),fixed=false){
  const places=currencyDigits(code)
  const str=String(Math.abs(n)).padStart(places+1,'0')
  const fraction=places?str.slice(-places):''
  const tail=fixed?fraction:fraction.replace(/0+$/,'')
  return (n<0?'-':'')+str.slice(0,str.length-places)+(tail?'.'+tail:'')
}
// Keep rational values through the entire expression. Round once to the minor unit.
// This grammar is mirrored in Android Ledger.AmountExpression.
function calculate(expr,code=activeCurrency()){
  const places=currencyDigits(code)
  const str=digits(String(expr)).trim().replace(/[×x]/g,'*').replaceAll('÷','/').replaceAll('−','-')
  if(!str||str.length>100)return null
  const tokens=str.match(/[\d.]+|\S/g)
  let i=0
  function take(key){
    if(tokens[i]!==key)return false
    i++
    return true
  }
  function requireValid(ok){if(!ok)throw new RangeError('Invalid amount')}
  const abs=n=>n<0n?-n:n
  function ratio(n,d,percent=false){
    requireValid(d!==0n)
    if(d<0n){n=-n;d=-d}
    let a=abs(n),b=d
    while(b){const rem=a%b;a=b;b=rem}
    n/=a;d/=a
    requireValid(abs(n).toString(2).length<=4096&&d.toString(2).length<=4096)
    return {n,d,percent}
  }
  function primary(){
    let a
    if(take('(')){
      a=sum()
      requireValid(take(')'))
    }else{
      const t=tokens[i++]
      requireValid(/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(t))
      const [units,frac='']=t.split('.')
      requireValid(frac.length<=Math.max(2,places))
      a=ratio(BigInt((units||'0')+frac),10n**BigInt(frac.length))
    }
    return take('%')?ratio(a.n,a.d*100n,true):a
  }
  function power(allowSign){
    const negative=allowSign&&take('-')
    let a=primary()
    if(take('^')){
      const k=power(true)
      requireValid(k.d===1n&&abs(k.n)<=100n&&(a.n!==0n||k.n>0n))
      const e=abs(k.n)
      requireValid(Math.max(abs(a.n).toString(2).length-1,a.d.toString(2).length-1)*Number(e)<=4096)
      const n=a.n**e,d=a.d**e
      a=k.n<0n?ratio(d,n):ratio(n,d)
    }
    if(negative)a.n=-a.n
    return a
  }
  function product(allowSign){
    let a=power(allowSign)
    while(i<tokens.length){
      const implicit=tokens[i]==='('||([')','%'].includes(tokens[i-1])&&/^[\d.]/.test(tokens[i]))
      const divide=take('/')
      if(!divide&&!take('*')&&!implicit)break
      const b=power(false)
      a=divide?ratio(a.n*b.d,a.d*b.n):ratio(a.n*b.n,a.d*b.d)
    }
    return a
  }
  function sum(){
    let a=product(true)
    while(tokens[i]==='+'||tokens[i]==='-'){
      const sign=tokens[i++]==='+'?1n:-1n
      const b=product(false)
      // A standalone percentage after + or - applies to the running subtotal.
      a=ratio(a.n*b.d+sign*b.n*(b.percent?a.n:a.d),a.d*b.d)
    }
    return a
  }
  try{
    const {n,d}=sum()
    if(i!==tokens.length)return null
    const cents=(abs(n)*10n**BigInt(places)+d/2n)/d
    return cents>99999999999999n?null:Number(n<0n?-cents:cents)
  }catch(err){
    if(err instanceof RangeError)return null
    throw err
  }
}
function csvData(txt){
  const out=[];let row=[],field='',quoted=false
  txt=txt.replace(/^\uFEFF/,'')+'\n'
  for(let i=0;i<txt.length;i++){
    const c=txt[i]
    if(c==='"'&&quoted&&txt[i+1]==='"'){field+='"';i++}
    else if(c==='"'&&(quoted||!field))quoted=!quoted
    else if(!quoted&&(c===','||c==='\n'||c==='\r')){
      row.push(field);field=''
      if(c!==','){if(row.some(x=>x.trim()))out.push(row);row=[]}
    }else field+=c
  }
  if(quoted)throw Error('Unclosed CSV quotation mark.')
  return out
}
function parseAndro(text,code=activeCurrency()){
  const lines=csvData(text),h=lines.findIndex(row=>row.includes('Expense(Transfer Out)')&&row.includes('Income(Transfer In)'))
  if(h<0)throw Error('Choose an AndroMoney CSV with account columns.')
  const header=lines[h],rows=[],openings=new Map(),seen=new Set()
  let skipped=0
  for(let r=h+1;r<lines.length;r++){
    const data=lines[r],g=k=>(data[header.indexOf(k)]||'').trim()
    const cents=calculate(g('Amount'),code),from=g('Expense(Transfer Out)'),to=g('Income(Transfer In)'),cat=g('Category'),sub=g('Sub-Category')
    const extra=(g('Amount').split('.')[1]||'').slice(currencyDigits(code))
    if(g('Currency')!==code||cents===null||!/^-?\d+(\.\d{1,3})?$/.test(g('Amount'))||/[1-9]/.test(extra))throw Error(`Check the ${code} amount and currency at record ${r+1}.`)
    if(cat==='SYSTEM'&&sub==='INIT_AMOUNT'){if(to||from)openings.set(to||from,to?cents:-cents);continue}
    const type=from&&to?'transfer':from?'expense':'income'
    const d=g('Date').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')
    const time=g('Time').padStart(4,'0').replace(/^(\d\d)(\d\d)$/,'$1:$2')
    const id='am-'+(g('uid')||g('Id'))
    if(!dateOK(d)||(!to&&!from)||from===to||!cat||id==='am-'||cents<0||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error(`Check transaction ${r+1}. The import was not applied.`)
    if(seen.has(id)){skipped++;continue}
    seen.add(id)
    rows.push({id,d,time,type,cat:type==='income'?(sub||'Income'):type==='transfer'?'Transfer':cat,sub:type==='expense'?sub:'',from,to,cents,note:g('Note'),source:g('Id')})
  }
  if(!rows.length)throw Error('No transactions found.')
  return {rows,openings,skipped}
}
const unique=a=>[...new Set(a.filter(Boolean))]
const namesOf=rows=>unique(rows.flatMap(x=>[x.from,x.to]))
function fresh(parsed){
  const {rows,openings}=parsed
  return {version:1,rows,accounts:unique(['Cash','Bank','Bkash',...namesOf(rows),...openings.keys()]).map(name=>({name,opening:openings.get(name)||0})),budgets:[],deleted:[],profile:'Fresh',plans:[],primary:'Cash',pinned:[]}
}
const keyOK=s=>typeof s==='string'&&s.length>0&&s.length<=200
const itemKey=s=>s.trim().normalize('NFC').toLowerCase()
function entryItemKey({type,cat,sub}){return JSON.stringify([type,itemKey(cat),itemKey(sub)])}
const entryIndex=items=>new Map((items||[]).map(x=>[entryItemKey(x),x]))
const isHiddenItem=(hidden,x)=>hidden.has(entryItemKey(x))||
  !!x.sub&&hidden.has(entryItemKey({...x,sub:''}))

const entryDefaults={bd:{},international:{}},starterAccounts={}
const freshEdition=true
function loadEntryDefaults(bd,international,accounts){
  Object.assign(starterAccounts,accounts)
  for(const [key,catalog] of Object.entries({bd,international})){
    for(const type of ['expense','income']){
      entryDefaults[key][type]=Object.entries(catalog[type]).flatMap(([cat,labels])=>labels.map(sub=>({cat,sub})))
    }
  }
}

// Saved names take precedence over suggestions learned from the ledger. Ignore
// retired names without rewriting rows, reports, reminders or spending limits.
function entryCatalog(book,type){
  const groups=new Map(),hidden=entryIndex(book.hiddenEntryItems)
  function add({cat,sub=''}){
    cat=cat.trim().normalize('NFC')
    sub=sub.trim().normalize('NFC')
    const key=itemKey(cat)
    if(!key||hidden.has(entryItemKey({type,cat,sub:''})))return
    if(!groups.has(key))groups.set(key,{cat,descriptions:new Map()})
    const names=groups.get(key).descriptions,id=itemKey(sub)
    if(id&&!names.has(id)&&!hidden.has(entryItemKey({type,cat,sub})))names.set(id,sub)
  }
  for(const list of [book.entryItems||[],book.rows,book.plans||[]]){
    for(const row of list)if(row.type===type)add(row)
  }
  const defaults=entryDefaults[freshEdition&&book.entryStandard==='international'?'international':'bd'][type]
  for(const item of defaults||[])add(item)
  if(!freshEdition||!defaults){
    const legacy=type==='income'?['Salary','Bonus','Others']:['Food','Living','Transportation','Medical','Clothing/Beauty','Others']
    for(const cat of legacy)add({cat})
  }
  return Array.from(groups.values(),({cat,descriptions})=>({cat,descriptions:[...descriptions.values()]}))
}
function saveEntryItem(book,item){
  const saved=entryIndex(book.entryItems),hidden=entryIndex(book.hiddenEntryItems)
  hidden.delete(entryItemKey({...item,sub:''}))
  hidden.delete(entryItemKey(item))
  saved.set(entryItemKey(item),item)
  book.entryItems=[...saved.values()]
  if(book.hiddenEntryItems)book.hiddenEntryItems=[...hidden.values()]
}
function changeEntryItem(book,{type,cat,sub},replacement){
  if(type!=='expense'&&type!=='income')throw Error('Choose Expense or Income.')
  const groups=entryCatalog(book,type),group=groups.find(x=>x.cat===cat)
  if(!group||sub&&!group.descriptions.includes(sub))throw Error('This item has changed. Reopen the list and try again.')
  const name=replacement===null?null:replacement.trim().normalize('NFC')
  const limit=sub?150:50,kind=sub?'description':'category'
  if(name!==null){
    if(name===(sub||cat))return
    if(!name||name.length>limit||/[\r\n\0]/.test(name))throw Error('Enter a '+kind+' of up to '+limit+' characters.')
    const values=sub?group.descriptions:groups.map(x=>x.cat)
    if(values.some(s=>s!==(sub||cat)&&itemKey(s)===itemKey(name)))throw Error('That '+kind+' already exists.')
  }
  const saved=entryIndex(book.entryItems),hidden=entryIndex(book.hiddenEntryItems)
  function retire(cat,sub){
    const x={type,cat,sub},key=entryItemKey(x)
    saved.delete(key);hidden.set(key,x)
  }
  function keep(cat,sub){
    const x={type,cat,sub},key=entryItemKey(x)
    hidden.delete(key);saved.set(key,x)
  }
  if(sub){
    retire(cat,sub)
    keep(cat,'') // A category can be implied by its only description.
    if(name!==null)keep(cat,name)
  }else{
    for(const child of ['',...group.descriptions]){
      retire(cat,child)
      if(name!==null)keep(name,child)
    }
  }
  book.entryItems=[...saved.values()]
  book.hiddenEntryItems=[...hidden.values()]
}
const amountOK=n=>Number.isSafeInteger(n)&&Math.abs(n)<=99999999999999
// Older entries omit all three fields and count towards both totals.
function validEntryOptions(x){
  return (x.payee===undefined||typeof x.payee==='string'&&x.payee.length<=100&&!/[\r\n\0]/.test(x.payee)&&x.type!=='transfer')&&
    (x.excludeBalance===undefined||typeof x.excludeBalance==='boolean')&&
    (x.excludeBudget===undefined||typeof x.excludeBudget==='boolean'&&(!x.type||x.type==='expense'))
}
function entryOptionFields(x){
  const fields={}
  if(x.type!=='transfer'&&x.payee?.trim())fields.payee=x.payee.trim()
  if(x.excludeBalance)fields.excludeBalance=true
  if(x.type==='expense'&&x.excludeBudget)fields.excludeBudget=true
  return fields
}
const budgetExpense=x=>x.type==='expense'&&!x.excludeBudget
function check(data){
  const fail=()=>{throw Error('This backup is invalid or incomplete. Your existing data is unchanged.')}
  if(!data||!['rows','accounts','budgets','deleted','pinned'].every(k=>Array.isArray(data[k]))||!keyOK(data.profile))fail()
  if(data.version===1){
    if(data.currency!==undefined)fail()
  }else if(data.version!==2||typeof data.currency!=='string'||data.currency==='BDT'||!Object.hasOwn(currencies,data.currency))fail()
  if(data.entryStandard!==undefined&&!['bd','international'].includes(data.entryStandard))fail()
  if(data.plans===undefined)data.plans=[]
  if(!Array.isArray(data.plans))fail()
  for(const field of ['entryItems','hiddenEntryItems']){
    if(data[field]===undefined)continue
    if(!Array.isArray(data[field]))fail()
    const seen=new Set()
    for(const x of data[field]){
      if(!x||!['expense','income'].includes(x.type)||!keyOK(x.cat)||!x.cat.trim()||
        typeof x.sub!=='string'||x.sub.length>150||/[\r\n\0]/.test(x.cat+x.sub))fail()
      const key=entryItemKey(x)
      if(seen.has(key))fail()
      seen.add(key)
    }
  }
  let acc=new Set()
  for(const a of data.accounts){if(!a||!keyOK(a.name)||!amountOK(a.opening)||acc.has(a.name))fail();if(a.hiddenOnHome!==undefined&&typeof a.hiddenOnHome!=='boolean')fail();if(a.loan!==undefined&&typeof a.loan!=='boolean')fail();if(a.limit!=null&&(!amountOK(a.limit)||a.limit<=0))fail();acc.add(a.name)}
  if(!acc.has(data.primary))fail()
  let ids=new Set(),limits=new Set(),total=0
  for(const x of data.rows){
    if(!x||!validEntryOptions(x)||!keyOK(x.id)||ids.has(x.id)||!dateOK(x.d)||!keyOK(x.cat)||!amountOK(x.cents)||x.cents<0||
      ![x.from,x.to,x.sub,x.note,x.source,x.time,x.d].every(a=>typeof a==='string')||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time)||x.from===x.to||(x.from&&!acc.has(x.from))||(x.to&&!acc.has(x.to))||
      x.type!==(x.from&&x.to?'transfer':x.from?'expense':'income'))fail()
    ids.add(x.id);total+=x.cents
  }
  if(!Number.isSafeInteger(total+data.accounts.reduce((a,b)=>a+Math.abs(b.opening),0)))fail()
  for(const b of data.budgets){
    if(!b||typeof b.cat!=='string'||!dateOK(b.ym+'-01')||!amountOK(b.cents)||b.cents<=0||limits.has(b.ym+b.cat))fail()
    limits.add(b.ym+b.cat)
  }
  if(data.plans.length){
    if(data.plans.some(p=>!p||!Number.isInteger(p.day)||p.day<1||p.day>31||p.cents<=0||p.id.length>150))fail()
    check({...data,plans:[],rows:data.plans})
  }
  if(!data.deleted.every(keyOK)||!data.pinned.every(p=>p&&validEntryOptions(p)&&keyOK(p.cat)&&typeof p.sub==='string'&&acc.has(p.from)&&amountOK(p.cents)&&p.cents>0))fail()
  return data
}
function totals(rows){
  let income=0,expense=0,transfer=0
  for(const x of rows){if(x.type==='income')income+=x.cents;else if(x.type==='expense')expense+=x.cents;else transfer+=x.cents}
  return {income,expense,transfer,net:income-expense}
}
function grouped(rows,key='cat'){
  const m=new Map()
  rows.forEach(x=>{const k=x[key]||x.cat;m.set(k,(m.get(k)||0)+x.cents)})
  return Array.from(m.entries()).sort((a,b)=>b[1]-a[1])
}
function showOnHome(account,visible){
  if(visible)delete account.hiddenOnHome
  else account.hiddenOnHome=true
}
function homeBalances(book,month){
  // Both legs of transfers still affect the underlying ledger.
  const result=balances(book,month)
  for(const account of book.accounts)if(account.hiddenOnHome)result.delete(account.name)
  return result
}
function setHomeAccounts(book,visible){
  for(const account of book.accounts)showOnHome(account,visible.has(account.name))
}
function reorderHome(book,names){
  let i=0
  const order=book.accounts.map(a=>a.hiddenOnHome?a.name:names[i++])
  if(i!==names.length)throw Error('The account list changed. Reopen Rearrange to try again.')
  reorderAccounts(book,order)
}

function totalBalance(amounts){
  return Array.from(amounts.values()).reduce((sum,value)=>sum+value,0)
}
function reorderAccounts(book,names){
  const accounts=new Map(book.accounts.map(a=>[a.name,a]))
  if(names.length!==accounts.size||new Set(names).size!==accounts.size||names.some(name=>!accounts.has(name)))
    throw Error('The account list changed. Close this window and try again.')
  book.accounts=names.map(name=>accounts.get(name))
}

function balances(db,until){
  const m=new Map(db.accounts.map(a=>[a.name,a.opening]))
  for(const x of db.rows)if(!x.excludeBalance&&x.d.slice(0,7)<=until){
    if(x.from)m.set(x.from,m.get(x.from)-x.cents)
    if(x.to)m.set(x.to,m.get(x.to)+x.cents)
  }
  return m
}
function csvOut(rows,report=false,code=activeCurrency()){
  const quote=n=>'"'+String(typeof n==='string'&&/^[\s]*[=+\-@]/.test(n)?"'"+n:n).replaceAll('"','""')+'"'
  const amounts=(report?['Expense','Income','Transfer']:['Amount']).map(label=>label+' ('+code+')')
  const data=[['Date','Time','Type','Category','Description',...amounts,'From','To','Note','AndroMoney ID','Payee or payer','In account balance','In budget'],...rows.map(x=>{
    const value=moneyInput(x.cents,code,true)
    const cells=report?['expense','income','transfer'].map(type=>x.type===type?value:''):[value]
    return [x.d,x.time,x.type,x.cat,x.sub,...cells,x.from,x.to,x.note,x.source,x.payee||'',x.excludeBalance?'No':'Yes',x.type==='expense'?(x.excludeBudget?'No':'Yes'):'']
  })]
  if(report){
    const t=totals(rows)
    const footer=Array(data[0].length).fill('')
    footer[0]='Total'
    for(const [i,n] of [t.expense,t.income,t.transfer].entries())footer[5+i]=moneyInput(n,code,true)
    data.push(footer)
  }
  return '\uFEFF'+data.map(row=>row.map(quote).join(',')).join('\r\n')
}
function blankBook(){return fresh({rows:[],openings:new Map()})}
function pristineBook(book){
  const empty=blankBook()
  return Object.keys(book).length===Object.keys(empty).length&&Object.keys(empty).every(k=>same(book[k],empty[k]))
}
function setupFresh(book,key,code=key==='bd'?'BDT':undefined){
  if(!freshEdition||!pristineBook(book)||!Object.hasOwn(starterAccounts,key))throw Error('Choose a list for a new Fresh ledger.')
  if(typeof code!=='string'||!Object.hasOwn(currencies,code)||(key==='bd'&&code!=='BDT'))throw Error('Choose your ledger currency.')
  if(code!=='BDT'){book.version=2;book.currency=code}
  book.entryStandard=key
  book.accounts=starterAccounts[key].map(name=>({name,opening:0}))
  book.primary='Cash'
}
function importTransactions(book,added,openings){
  const names=unique([...namesOf(added),...openings.keys()])
  // An untouched starter list can take the CSV's opening balances. Use the
  // file's exact spelling for linked rows, including older 'Bkash' exports.
  const initial=!book.rows.length&&!book.deleted.length
  const starters=freshEdition&&Object.values(starterAccounts).find(set=>same(book.accounts,set.map(name=>({name,opening:0}))))
  if(initial&&starters&&!book.pinned.length&&!book.plans.length){
    const byName=new Map(names.map(n=>[itemKey(n),n]))
    const matching=name=>byName.get(itemKey(name))||name
    book.accounts=starters.map(matching).map(name=>({name,opening:openings.get(name)||0}))
    book.primary=matching(book.primary)
  }else if(initial&&same(book.accounts,blankBook().accounts)){
    book.accounts=fresh({rows:added,openings}).accounts
  }
  for(const name of names)if(!book.accounts.some(a=>a.name===name))book.accounts.push({name,opening:openings.get(name)||0})
  book.rows.unshift(...added)
}
function dueIn(ym,day){
  return ym+'-'+pad(Math.min(day,new Date(+ym.slice(0,4),+ym.slice(5),0).getDate()))
}
function advancePlan(plan){
  plan.d=dueIn(monthStep(plan.d.slice(0,7),1),plan.day)
}
function nextMonthlyPlan(row){
  const plan={...row,id:'plan-'+crypto.randomUUID(),day:+row.d.slice(-2),source:''}
  advancePlan(plan)
  if(!dateOK(plan.d))throw Error('The next reminder is outside the supported dates.')
  return plan
}
function occurrence(plan,date){
  const {day,...rest}=plan
  return {...rest,id:'paid-'+plan.id+'-'+plan.d,d:date}
}
function planCosts(book,month){
  return book.plans.filter(x=>budgetExpense(x)&&x.d.slice(0,7)<=month)
    .reduce((sum,x)=>sum+x.cents*(1+(+month.slice(0,4)- +x.d.slice(0,4))*12 + +month.slice(5)- +x.d.slice(5,7)),0)
}
function loanAccount(a){return a.loan??/\b(loan|debt|credit card)\b/i.test(a.name)}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
// Merge against the last common revision, including deletes. Conflicts stay local until reviewed.
function mergeBooks(base,mine,theirs,prefer=''){
  const conflicts=[]
  // Never add values denominated in different currencies. A pristine copy
  // represents an unconfigured device, so it can adopt the other choice.
  if(currencyCode(mine)!==currencyCode(theirs)){
    if(pristineBook(base)&&pristineBook(mine))return {conflicts,merged:theirs}
    if(pristineBook(base)&&pristineBook(theirs))return {conflicts,merged:mine}
    return {conflicts:[{label:'ledger currency'}],whole:true,currencyConflict:true,merged:prefer==='theirs'?theirs:mine}
  }
  // A new offline ledger can meet another starter set or an existing online ledger.
  if(mine.entryStandard!==theirs.entryStandard&&pristineBook(base)&&!pristineBook(mine)&&!pristineBook(theirs)&&
    [mine,theirs].some(b=>b.entryStandard&&!same(b.accounts,base.accounts))){
    return {conflicts:[{label:'starter accounts'}],whole:true,merged:prefer==='theirs'?theirs:mine}
  }
  function choose(b,m,t,label){
    if(same(m,t)||same(b,t))return m
    if(same(b,m))return t
    conflicts.push({label,m,t})
    return prefer==='theirs'?t:m
  }
  // Merge account order separately from account values so concurrent edits preserve both.
    function changedOrder(base,side){
      const expected=new Set([...base.keys()].filter(name=>side.has(name)))
      for(const name of side.keys())expected.add(name)
      return !same([...side.keys()],[...expected])
    }
    function localOrder(b,m,t){
      if(!changedOrder(b,m))return false
      if(!changedOrder(b,t))return true
      const mine=[...m.keys()].filter(name=>t.has(name)),theirs=[...t.keys()].filter(name=>m.has(name))
      if(same(mine,theirs))return false
      conflicts.push({label:'account order',m:mine.join(' → '),t:theirs.join(' → ')})
      return prefer!=='theirs'
    }
  function mergeAccount(base,mine,theirs){
    if(!base||!mine||!theirs)return choose(base,mine,theirs,'accounts')
    // A visibility change shouldn't displace a concurrent balance or credit edit.
    const visible=!!mine.hiddenOnHome===!!base.hiddenOnHome?!theirs.hiddenOnHome:!mine.hiddenOnHome
    const normalized=[base,mine,theirs].map(account=>{
      const copy={...account}
      showOnHome(copy,visible)
      return copy
    })
    return choose(...normalized,'accounts')
  }

  function collection(field,key){
    const [b,m,t]=[base,mine,theirs].map(s=>new Map(s[field].map(x=>[key(x),x])))
    const out=[]
    const localFirst=field==='accounts'&&localOrder(b,m,t)
    const keys=localFirst?[...m.keys(),...t.keys()]:[...t.keys(),...m.keys()]
    for(const k of new Set(keys)){
      const item=field==='accounts'?mergeAccount(b.get(k),m.get(k),t.get(k)):choose(b.get(k),m.get(k),t.get(k),field)
      if(item!==undefined)out.push(item)
    }
    return out
  }
  const merged={version:mine.version}
  if(mine.currency)merged.currency=mine.currency
  for(const k of ['primary','profile','pinned'])merged[k]=choose(base[k],mine[k],theirs[k],k)
  const standard=choose(base.entryStandard,mine.entryStandard,theirs.entryStandard,'entry suggestions')
  if(standard!==undefined)merged.entryStandard=standard
  merged.accounts=collection('accounts',x=>x.name)
  merged.rows=collection('rows',x=>x.id)
  merged.budgets=collection('budgets',x=>x.ym+x.cat)
  merged.plans=collection('plans',x=>x.id)
  // Compare membership with the common revision so a stale peer cannot undo
  // a deletion. A rename removes the old key and adds the new one.
  for(const field of ['hiddenEntryItems','entryItems']){
    if(!theirs[field]&&!mine[field])continue
    const [b,m,t]=[base,mine,theirs].map(book=>entryIndex(book[field]))
    const hidden=entryIndex(merged.hiddenEntryItems)
    merged[field]=[]
    for(const key of new Set([...t.keys(),...m.keys()])){
      if(b.has(key)&&(!t.has(key)||!m.has(key)))continue
      const item=m.has(key)&&same(t.get(key),b.get(key))?m.get(key):t.get(key)||m.get(key)
      if(field!=='entryItems'||!isHiddenItem(hidden,item))merged[field].push(item)
    }
  }
  merged.deleted=collection('deleted',x=>x).filter(id=>!merged.rows.some(x=>x.id===id))
  try{
    check(merged)
    const names=merged.accounts.map(a=>a.name.toLowerCase())
    if(new Set(names).size!==names.length)throw Error('Account names overlap')
  }catch{
    return {conflicts:[{label:'linked accounts'}],whole:true,merged:prefer==='theirs'?theirs:mine}
  }
  return {conflicts,merged}
}
