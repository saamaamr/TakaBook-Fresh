function needsStarter(){
  return freshEdition&&doc.rev===0&&!doc.base&&pristineBook(state)
}
function freshSetupScreen(){
  const option=(key,label,badge,examples)=>btn('setupFresh',`
    <span class="starterIcon">${badge}</span><span class="starterInfo"><strong>${label}</strong>
    <span>${esc(starterAccounts[key].join(', '))}</span><small>${examples}</small>
    <b class="starterCurrency">${key==='bd'?'৳ Bangladeshi taka (BDT)':'Choose your currency'}</b></span>
    ${icon('ChevronRight',19)}`,'starterChoice',`data-standard="${key}"`)
  return `<div class="starterPage"><section class="starterPanel" aria-labelledby="starterTitle">
    <div class="starterBrand">${mark}TakaBook Fresh</div>
    <h1 id="starterTitle">Choose your starter list</h1>
    <p>Pick the accounts and spending suggestions that fit your household. All balances start at zero.</p>
    ${option('bd','Bangladesh','<span class="bdFlag" aria-hidden="true"></span>','Kacha bazar · Rickshaw fare · Eid bonus')}
    ${option('international','International','<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M2.5 12h19"/></svg>','Weekly shopping · Subway fare · Mortgage payment')}
    <p class="starterHint">You can switch suggestions later in Settings. Your accounts and currency will stay the same.</p>
    <div class="starterLinks">${btn('devices',icon('Smartphone',16)+'Sync & install','link')}${btn('forget','Sign out','link')}</div>
  </section></div>`
}
function currencyOptions(query=''){
  const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  const q=norm(query.trim())
  const top=['USD','EUR','GBP','INR','CAD','AUD','AED','SAR','JPY','BDT']
  const codes=Object.keys(currencies)
  const matches=q?codes.filter(c=>norm(c+' '+currencies[c].name).includes(q))
    .sort((a,b)=>Number(b.toLowerCase().startsWith(q))-Number(a.toLowerCase().startsWith(q))):unique([...top.filter(c=>currencies[c]),...codes])
  return matches.map(code=>btn('chooseCurrency',
    `<strong>${code}</strong><span>${esc(currencies[code].name)}</span><small>${moneyInput(0,code,true)}</small>${icon('ChevronRight',15)}`,
    'currencyRow',`data-currency="${code}"`)).join('')||'<p role="status">No results. Try a name or a three-letter code.</p>'
}
function chooseCurrency(){
  popup('Choose your currency',`<div class="currencySetup">
    <p>Select a currency to finish setup. It applies to all accounts and reports and cannot be changed later.</p>
    <label class="currencySearch">${icon('Search',18)}<input id="currencySearch" type="search" aria-label="Search currencies by name or code" placeholder="Search by name or code" autocomplete="off" spellcheck="false"></label>
    <div id="currencyOptions" role="group" aria-label="Currencies">${currencyOptions()}</div>
    ${btn('close',icon('ArrowLeft',16)+'Back to starter lists','link')}</div>`)
  const input=$('#currencySearch'),list=$('#currencyOptions')
  input.oninput=()=>{list.innerHTML=currencyOptions(input.value);list.scrollTop=0}
  input.onkeydown=e=>{
    if(e.key!=='Enter'||e.isComposing)return
    const matches=list.querySelectorAll('button')
    if(matches.length===1)matches[0].click()
  }
}
function mobileBar(){
  const item=(name,ic,title)=>btn('nav',icon(ic,21)+title,view===name?'chosen':'',`data-view="${name}" ${view===name?'aria-current="page"':''}`)
  const more=!['Overview','Transactions','Budgets'].includes(view)
  return `<nav class="dock" aria-label="Quick navigation">${item('Overview','House','Home')}${item('Transactions','ReceiptText','History')}${btn('add',icon('Plus',26),'newMobile','aria-label="Add transaction"')}${item('Budgets','ChartPie','Budget')}${btn('drawer',icon('Ellipsis',21)+'More',more?'chosen':'')}</nav>`
}
function welcome(){
  return `<section class="card welcome"><div><span class="eyebrow">Your private ledger</span>
    <h2>Bring your history into TakaBook</h2><p>Import once on this device. Your other devices will pick up the same ledger when you sign in.</p>
    <div class="startBtns">${btn('beginBackup',icon('FileJson',17)+'TakaBook backup','btn primary')}${btn('beginCSV',icon('FileSpreadsheet',17)+'AndroMoney CSV','btn')}${btn('add','Start with an entry','link')}</div>
  </div><div class="installCard">${icon('Smartphone',25)}<b>On your phone</b><p>Install TakaBook and keep tracking when you lose your connection.</p>${link('devices','Sync & install')}</div></section>`
}
function spendingPlan(full=false){
  const budget=state.budgets.find(b=>b.ym===ym&&!b.cat)
  const reserved=planCosts(state,ym),current=today().slice(0,7)
  const left=(budget?.cents||0)-totals(periodRows(ym).filter(budgetExpense)).expense-reserved
  const days=new Date(+ym.slice(0,4),+ym.slice(5),0).getDate()-(ym===current?(+today().slice(-2)-1):0)
  const due=state.plans.filter(p=>p.d<=today()).length
  const title=budget?(left<0?`${cash(-left)} over budget`:ym<current?`${cash(left)} unspent`:`${cash(Math.floor(left/days))} per day`):'Set a monthly budget'
  const note=budget?`${cash(left)} after bills${ym>=current?' · '+days+' days left':''}`:'See how much you can spend each day'
  if(!budget&&!reserved&&!due&&!full)return ''
  return `<section class="card planstrip">
    ${btn(budget?'budgets':'setBudget',`<span class="glyph teal">${icon('Wallet')}</span><span><b class="${budget&&left<0?'out':''}">${title}</b><small>${note}</small></span>`,'stripItem')}
    ${btn('bills',`<span class="glyph orange">${icon('CalendarDays')}</span><span><b>${cash(reserved)} in unpaid bills</b><small>${due?due+' due now · ':''}Expenses due through ${monthName(ym,'short')}</small></span>${icon('ChevronRight',17)}`,'stripItem')}
  </section>`
}
function billsView(){
  const list=[...state.plans].sort((a,b)=>a.d.localeCompare(b.d))
  return `<section class="card"><div class="panelHd"><h2>Monthly reminders</h2>${btn('newPlan',icon('Plus',16)+'Schedule','btn primary')}</div>
    <p class="sectionBody muted">Schedule a bill, income or transfer. Confirm each occurrence to record it, or skip a month. Only confirmed entries affect your balances.</p>
    ${list.map(p=>`<div class="item bill">${glyph(p.cat,p.type,p.sub)}
    <button class="textLeft" data-do="newPlan" data-id="${esc(p.id)}"><b class="trim">${esc(desc(p))}</b>
    <small class="${p.d<=today()?'out':''}">${p.d<today()?'Overdue · ':p.d===today()?'Today · ':''}${dateLabel(p.d)} · ${esc(p.type==='transfer'?'Transfer':p.from||p.to)}</small>${entryContext(p)}</button>
    <b class="push ${p.type==='income'?'in':''}">${cash(p.cents)}</b>
    ${btn('pay',p.type==='expense'?'Pay':'Record','btn light',`data-id="${esc(p.id)}"`)}
    ${ib('newPlan','Pencil','Edit '+desc(p),`data-id="${esc(p.id)}"`)}</div>`).join('')||empty('No scheduled bills or income','newPlan','Schedule your first payment')}
  </section>${spendingPlan(true)}`
}
function confirmPlan(p){
  popup('Record '+p.type,`<form id="payment" data-id="${esc(p.id)}"><h3>${esc(desc(p))}</h3>
    <p>Scheduled for ${dateLabel(p.d)} · ${esc([p.from,p.to].filter(Boolean).join(' → '))}</p>
    ${entryContext(p)}
    <div class="fields"><label>Actual amount (${currencyMark()})<input name="amount" inputmode="decimal" value="${moneyInput(p.cents)}" required></label>
    <label>Transaction date<input type="date" name="date" value="${today()}" required></label></div>
    <p>Already entered this one? Skip it to move the reminder forward without recording another transaction.</p>
    ${footer('Record '+p.type,btn('skip','Skip this month','btn light',`data-id="${esc(p.id)}"`))}</form>`)
}
async function settle(id,paid,date,cents){
  if(paid&&(!dateOK(date)||!cents||cents<0))return warn('Enter a valid payment date and positive amount.')
  const ok=await persist(s=>{
    const p=s.plans.find(x=>x.id===id)
    if(paid)s.rows.unshift({...occurrence(p,date),cents})
    advancePlan(p)
  },paid?'Payment recorded':'Reminder moved forward')
  if(ok){if(paid)ym=date.slice(0,7);render()}
}
function loanSummary(bal,rows){
  const loans=state.accounts.filter(loanAccount)
  if(!loans.length)return ''
  return `<section class="card"><div class="panelHd"><h2>Loans & credit</h2>${ib('loanHelp','CircleHelp','How to record a loan')}</div>
    ${loans.map(a=>{
      const debt=Math.max(0,-bal.get(a.name))
      const transfers=rows.filter(x=>x.type==='transfer')
      const repaid=totals(transfers.filter(x=>x.to===a.name)).transfer
      const drawn=totals(transfers.filter(x=>x.from===a.name)).transfer
      return `<div class="item loan"><span class="glyph violet">${icon('HandCoins')}</span>
        <div><b>${esc(a.name)} · ${accountAmount(debt)} owed</b>
        <small>${accountAmount(drawn)} borrowed · ${accountAmount(repaid)} repaid in ${monthName(ym,'short',false)}</small>
        ${a.limit?maskBalances?'<small>Credit limit hidden</small>':`<small class="${a.limit<debt?'out':'in'}">${accountAmount(Math.abs(a.limit-debt))} ${a.limit<debt?'over limit':'credit left'} of ${accountAmount(a.limit)}</small>`:''}</div>
        <div class="push">${btn('loan','Borrow','link',`data-name="${esc(a.name)}"`)}${btn('loan','Repay','link',`data-name="${esc(a.name)}" data-repay="1"`)}</div></div>`
    }).join('')}</section>`
}
function beginLoan(d){
  const regular=state.accounts.find(a=>!loanAccount(a)&&a.name===state.primary)||state.accounts.find(a=>!loanAccount(a))
  if(!regular)return toast('First add a cash or bank account.')
  startEntry({type:'transfer',cat:'Transfer',cents:0,from:d.repay?regular.name:d.name,to:d.repay?d.name:regular.name,note:d.repay?'Loan repayment':'Loan received'},'copy')
}
function budgetHint(x){
  if(!budgetExpense(x))return ''
  const m=x.d.slice(0,7)
  const over=state.budgets.find(b=>b.ym===m&&(!b.cat||b.cat===x.cat)&&totals(periodRows(m).filter(r=>budgetExpense(r)&&(!b.cat||r.cat===b.cat))).expense>b.cents)
  return over?' · Over '+(over.cat||'monthly')+' budget':''
}
