function annualNote(k,t){
 const covered=sequence(12,ym.slice(0,4)+'-12').map(m=>periodRows(m)).filter(rows=>rows.length)
 if(!covered.length)return 'No entries for this year'
 if(k==='net')return covered.filter(r=>totals(r).net>0).length+' of '+covered.length+' months in surplus'
 return cash(Math.round(t[k]/covered.length))+' per active month'
}
// Categories and accounts require a selection. A description also accepts free text.
function searchField(id,title,options,value=''){
  const free=id==='description'||id==='detail'
  const name=free?(id==='description'?'sub':'detail'):(id==='category'?'cat':id)
  const noun=id==='from'||id==='to'?'accounts':'categories'
  const inputId=free?id:id+'Search'
  const add=(free&&editor.type!=='transfer')||id==='category'||id==='second'
    ?btn('addEntryItem',icon('Plus',14)+'<span>Add</span>','itemAdd',`data-field="${id}" aria-label="Add ${title.toLowerCase()}" title="Add ${title.toLowerCase()}"`):''
  return `<div class="searchPicker${id==='detail'?' wide':''}">
    <div class="pickerTitle"><label for="${inputId}">${title}</label>${add}</div>
    <div class="pickerInput">${icon('Search',16)}
      <input id="${inputId}" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}List" autocomplete="off" spellcheck="false" placeholder="${free?'Search or type':'Search '+noun}" enterkeyhint="done"
        ${free?`name="${name}" maxlength="150" value="${esc(value)}"`:''}>
      ${icon('ChevronDown',16)}
    </div>
    ${free?'':`<select hidden id="${id}" name="${name}">${options}</select>`}
    <div class="pickerMenu" hidden>
      <div id="${id}List" role="listbox" aria-label="${title}"></div>
      <div class="noOptions" role="status" hidden>${free?'Type a new description for this category.':'No matching '+noun}</div>
    </div>
  </div>`
}
function pickerCategory(id){
  if(editor.type==='transfer')return 'Transfer'
  return id==='detail'||id==='second'?$('#second').value:$('#category').value||$('#customField input').value.trim()
}
function pastDescriptions(id){
  if(editor.type==='transfer')return unique(state.rows.filter(x=>x.type==='transfer').map(x=>x.sub)).map(value=>({value,key:searchKey(value)}))
  const cat=searchKey(pickerCategory(id))
  const group=entryCatalog(state,editor.type).find(x=>searchKey(x.cat)===cat)
  return (group?.descriptions||[]).map(value=>({value,key:searchKey(value)}))
}
const searchKey=itemKey
function addEntryItem(id){
  const description=id==='description'||id==='detail',second=id==='detail'||id==='second'
  const field=$('#'+id),parent=pickerCategory(id),type=editor.type
  if(description&&!parent)return warn('Choose a category first.')
  const title=description?'description':'category',limit=description?150:50
  const dialog=document.createElement('dialog')
  dialog.className='saveItem'
  dialog.setAttribute('aria-labelledby','saveItemTitle')
  dialog.innerHTML=`<form><div class="modalHd"><h2 id="saveItemTitle">Add ${title}</h2>
    <button type="button" class="iconBtn" aria-label="Cancel">${icon('X')}</button></div>
    <div class="modalBody"><p>Save to ${description?'<b>'+esc(parent)+'</b> in ':''}${type==='income'?'Income':'Expenses'} for future entries. No transaction will be added.</p>
    <label>${description?'Description':'Category name'}<input maxlength="${limit}" required autocomplete="off" autofocus placeholder="${description?'e.g. Groceries':'e.g. Home supplies'}"></label>
    <div class="itemError" role="alert" hidden></div>
    ${footer('Save '+title)}</div></form>`
  document.body.append(dialog)
  const name=dialog.querySelector('input'),submit=dialog.querySelector('[type=submit]'),error=dialog.querySelector('.itemError')
  if(description)name.value=field.value
  else if(!field.value)name.value=parent
  dialog.querySelector('.iconBtn').onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  dialog.oncancel=e=>{if(submit.disabled)e.preventDefault()}
  dialog.onsubmit=async e=>{
    e.preventDefault();e.stopPropagation()
    const fail=msg=>{error.textContent=msg;error.hidden=false;name.focus()}
    const value=name.value.trim().normalize('NFC')
    if(!value||value.length>limit)return fail('Enter a '+title+' of up to '+limit+' characters.')
    if(second&&!description&&searchKey(value)===searchKey(pickerCategory('category')))return fail('Choose a different second category.')
    const existing=description?pastDescriptions(id).map(x=>x.value):expenseCats(type)
    const match=existing.find(s=>searchKey(s)===searchKey(value))
    const cat=description?parent:match||value,sub=description?match||value:''
    const item={type,cat,sub},key=entryItemKey(item)
    const saved=state.entryItems?.some(x=>entryItemKey(x)===key)&&!isHiddenItem(entryIndex(state.hiddenEntryItems),item)
    if(!saved){
      submit.disabled=true;dialog.querySelector('.iconBtn').disabled=true
      const ok=await persist(book=>saveEntryItem(book,item),description?'Description saved':'Category saved',{keepOpen:true})
      submit.disabled=false;dialog.querySelector('.iconBtn').disabled=false
      if(!ok)return fail($('#error').textContent||'Please try again.')
    }
    if(description)field.value=sub
    else{
      for(const select of modal.querySelectorAll('#category,#second')){
        if(!Array.from(select.options).some(o=>o.value===cat)){
          select.add(new Option(cat,cat),select.querySelector('option[value=""]'))
        }
      }
      field.value=cat;field.refreshLabel()
      field.dispatchEvent(new Event('change',{bubbles:true}))
    }
    $('#error').hidden=true
    dialog.close()
  }
  dialog.showModal();name.focus();name.select()
}
function setupPicker(picker){
  const select=picker.querySelector('select'),input=picker.querySelector('input')
  const menu=picker.querySelector('.pickerMenu'),list=picker.querySelector('[role=listbox]')
  const empty=picker.querySelector('.noOptions')
  const account=select?.name==='from'||select?.name==='to'
  let active=-1,original='',descriptions=[]
  function display(){
    if(select)input.value=select.selectedOptions[0]?.textContent||''
  }
  function close(){
    menu.hidden=true
    input.setAttribute('aria-expanded','false')
    input.removeAttribute('aria-activedescendant')
    display()
  }
  function highlight(i){
    list.children[active]?.classList.remove('highlighted')
    const item=list.children[i]
    active=item?i:-1
    if(!item){input.removeAttribute('aria-activedescendant');return}
    item.classList.add('highlighted')
    input.setAttribute('aria-activedescendant',item.id)
    if(item.offsetTop<list.scrollTop)list.scrollTop=item.offsetTop
    else if(item.offsetTop+item.offsetHeight>list.scrollTop+list.clientHeight)
      list.scrollTop=item.offsetTop+item.offsetHeight-list.clientHeight
  }
  function suggest(showAll=false){
    const typed=input.value.trim(),query=showAll?'':searchKey(typed)
    const matches=descriptions.filter(o=>o.key.includes(query))
    const exact=matches.findIndex(o=>o.key===query)
    const current=matches.findIndex(o=>o.value===original)
    const extra=query&&exact<0
    list.innerHTML=matches.map((o,i)=>`<div role="option" id="${input.id}Choice${i}" aria-selected="${i===current}">
      <span>${esc(o.value)}</span>${i===current?icon('Check',16):''}</div>`).join('')
    if(extra)list.insertAdjacentHTML('beforeend',`<div role="option" class="useDescription" id="${input.id}New" aria-selected="false">
      ${icon('Plus',16)}<span>Use “${esc(typed)}”</span></div>`)
    empty.hidden=!!list.children.length
    list.scrollTop=0
    highlight(query?(exact<0?0:exact):current)
  }
  function filter(){
    if(!select)return suggest()
    const query=searchKey(input.value)
    const matches=Array.from(select.options).filter(o=>o.value&&searchKey(o.value).includes(query))
    const exact=matches.some(o=>searchKey(o.value)===query)
    const choices=matches.slice()
    if(select.id==='category'&&!exact)choices.push(select.options[select.options.length-1])
    empty.hidden=matches.length>0
    list.innerHTML=choices.map(o=>{
      const label=o.value||(query&&input.value.trim().length<=50?`Create “${input.value.trim()}”`:'New category')
      return `<div role="option" id="${select.id}Choice${o.index}" data-index="${o.index}" aria-selected="${o.selected}" class="${o.value?'':'createCat'}">
        ${o.value?'':icon('Plus',16)}<span>${esc(label)}</span>${o.selected?icon('Check',16):''}</div>`
    }).join('')
    if(account&&query&&!exact&&input.value.trim().length<=70){
      list.insertAdjacentHTML('beforeend',`<div role="option" class="createAccount" id="${select.id}Create" aria-selected="false">
        ${icon('Plus',16)}<span>Create “${esc(input.value.trim())}”</span></div>`)
    }
    list.scrollTop=0
    const match=exact?choices.findIndex(o=>searchKey(o.value)===query):choices.length?0:-1
    highlight(query?match:choices.findIndex(o=>o.selected))
  }
  function open(){
    if(!menu.hidden)return
    if(select)input.value=''
    else{
      original=input.value
      descriptions=pastDescriptions(input.id)
    }
    menu.hidden=false
    input.setAttribute('aria-expanded','true')
    const rect=input.getBoundingClientRect(),box=modal.getBoundingClientRect()
    const above=rect.top-box.top,below=box.bottom-rect.bottom
    menu.classList.toggle('above',above>below&&below<(select?215:165))
    if(select)filter()
    else suggest(true)
    menu.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  function choose(item){
    if(!item)return
    if(!select){
      if(!item.classList.contains('useDescription'))input.value=item.querySelector('span').textContent
      input.blur()
      return
    }
    const query=input.value.trim(),before=select.value
    if(item.classList.contains('createAccount')){
      // New accounts are drafts until the transaction or reminder is saved.
      editor.newAccounts.add(query)
      for(const field of modal.querySelectorAll('#from, #to'))field.add(new Option(query,query))
      select.value=query
    }else select.selectedIndex=Number(item.dataset.index)
    if(account)showNewAccounts()
    if(!select.value&&query&&query.length<=50)$('#customField input').value=query
    close()
    input.blur()
    if(before!==select.value)select.dispatchEvent(new Event('change',{bubbles:true}))
    else if(!select.value)$('#customField input').focus()
  }
  input.addEventListener('focus',open)
  input.addEventListener('click',open)
  input.addEventListener('input',filter)
  input.addEventListener('blur',close)
  // Keep focus in the combobox while clicking or scrolling its list.
  menu.addEventListener('mousedown',e=>e.preventDefault())
  menu.addEventListener('click',e=>choose(e.target.closest('[role=option]')))
  input.addEventListener('keydown',e=>{
    if(e.isComposing)return
    if(e.key==='Escape'){
      if(!select)input.value=original
      e.preventDefault();e.stopPropagation();input.blur()
    }else if(e.key==='Enter'){
      e.preventDefault()
      if(!select&&active===-1)input.blur()
      else choose(list.children[active])
    }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault()
      const length=list.children.length
      if(length)highlight(active<0?(e.key==='ArrowDown'?0:length-1):(active+(e.key==='ArrowDown'?1:-1)+length)%length)
    }
  })
  if(select)select.refreshLabel=display
  display()
}

function splitControls(e,categories){
 if(e.id)return ''
 return `<label class="check"><input type="checkbox" id="splitToggle" name="split" ${e.split?'checked':''}>Split expense</label>
 <div class="fields wide splitFields" hidden>${searchField('second','Second category',opts(categories.filter(c=>c!==e.cat),e.second||(e.cat==='Living'?'Food':'Living')))}
 <label>Second amount (${currencyMark()})<input name="part" id="part" value="${esc(e.part||'')}" inputmode="decimal" placeholder="${moneyInput(0,activeCurrency(),true)}" maxlength="100"></label>
 ${searchField('detail','Second description',null,e.detail||'')}<small id="remaining" class="wide"></small></div>`
}
function splitUpdate(){
 if(!$('#splitToggle'))return
 const split=$('#splitToggle').checked
 $('.splitFields').hidden=!split;$('#pinLabel').hidden=split
 if(!split)return
 const a=calculate($('#expr').value),b=calculate($('#part').value)
 $('#remaining').textContent=(a>b&&b>0)?cash(a-b)+' stays in the first category. Saves two separate entries.':'Enter the full receipt above and the portion for the second category here.'
}
const $=q=>document.querySelector(q)
const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const icon=(name,size=19)=>`<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85" aria-hidden="true">${symbols[name]||symbols.Tag}</svg>`
const btn=(a,text,cls='btn',extra='')=>`<button type="button" data-do="${a}" class="${cls}" ${extra}>${text}</button>`
const ib=(a,n,title,extra='',size=18)=>btn(a,icon(n,size),'iconBtn',`aria-label="${esc(title)}" title="${esc(title)}" ${extra}`)
const label=(n,s)=>`<label>${n}${s}</label>`
const link=(act,txt)=>btn(act,txt+icon('ArrowRight',16),'link')
const valOpt=(v,t,sel)=>`<option value="${esc(v)}"${sel===v?' selected':''}>${esc(t)}</option>`
const opts=(list,sel)=>list.map(t=>valOpt(t,t,sel)).join('')
const amount=(n,code=activeCurrency())=>{
 const [whole,fraction]=moneyInput(Math.abs(n),code,true).split('.')
 return Number(whole).toLocaleString('en-US')+(Number(fraction)?'.'+fraction:'')
}
const cash=(n,code=activeCurrency())=>(n<0?'−':'')+(code==='BDT'?'৳':code+' ')+amount(n,code)
const percent=(n,total)=>total?(n*100/total).toFixed(1).replace(/\.0$/,'')+'%':'0%'
const monthName=(m,style='long',yr=true)=>new Date(m+'-01T12:00:00').toLocaleString('en-US',{month:style,...(yr?{year:'numeric'}:{})})
const dateLabel=d=>new Date(d+'T12:00:00').toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric'})
const periodRows=(m)=>state.rows.filter(x=>x.d.startsWith(m))
const modal=$('#modal')
function toast(msg){
  const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>t.hidden=true,3400)
}
const nav=[['Overview','LayoutDashboard'],['Transactions','ArrowLeftRight'],['Budgets','ChartPie'],['Bills','CalendarDays'],['Accounts','Wallet'],['Reports','ChartColumn']]
const categories={Food:['Utensils','orange'],Medical:['HeartPulse','rose'],Living:['House','violet'],'House Rent':['House','violet'],'Childcare':['Baby','pink'],'Baby Items':['Baby','pink'],'Clothing/Beauty':['Shirt','violet'],Transportation:['Bus','blue'],'Car/Motor/Cycle':['Car','blue'],'Cleaning Items':['Sparkles','teal'],Entertainment:['Tickets','orange'],Transfer:['ArrowRightLeft','blue'],Fee:['ReceiptText','slate'],Accessories:['ShoppingBag','pink'],Education:['GraduationCap','blue'],Social:['UsersRound','pink']}
Object.assign(categories,{
 Groceries:['Apple','teal'],Bills:['ReceiptText','orange'],'Mobile & data':['Smartphone','blue'],
 'Home repairs':['House','slate'],'Personal care':['Sparkles','pink'],'Family support':['HandCoins','teal'],
 Festivals:['Gift','violet'],Charity:['HandCoins','pink'],'Documents & taxes':['ReceiptText','slate'],
 Insurance:['ShieldCheck','teal'],Travel:['Tickets','blue']
})
function glyph(cat,type='expense',sub=''){
  const [sym,col]=type==='income'?['ArrowDownLeft','teal']:Object.hasOwn(categories,cat)?categories[cat]:['Tag','slate']
  const food=sub.startsWith('Milk')?'Milk':sub==='Ingredients'?'CookingPot':sub==='Snack'?'Cookie':sub==='Refreshment'?'Coffee':sym
  return `<span class="glyph ${col}">${icon(food,18)}</span>`
}
function quickItems(){
  const counts=new Map(),hidden=entryIndex(state.hiddenEntryItems)
  for(const x of state.rows)if(x.type==='expense'&&x.cents>0&&x.sub){
    if(hidden.size&&isHiddenItem(hidden,x))continue
    const k=JSON.stringify([x.cat,x.sub])
    if(!counts.has(k))counts.set(k,{x,n:0})
    counts.get(k).n++
  }
  const list=[...state.pinned]
  for(const {x} of [...counts.values()].sort((a,b)=>b.n-a.n)){
    if(list.length>=3)break
    if(!list.some(t=>x.cat===t.cat&&x.sub===t.sub))list.push(x)
  }
  return list
}
function quickRows(){return quickItems().map((x,i)=>btn('quick',`${glyph(x.cat,'expense',x.sub)}<span class="trim">${esc((x.sub||x.cat).replace(/\p{Extended_Pictographic}/gu,'').trim())}</span>${icon('Plus',15)}`,'shortcut',`data-i="${i}" title="Add ${esc(x.sub||x.cat)}"`)).join('')}
function side(){
  return `<div class="shade" data-do="drawer"></div><aside><div class="brand">${mark}TakaBook</div>
  <div class="navarea"><div class="caption">Workspace</div>
  ${nav.map(([name,s])=>btn('nav',icon(s,20)+name,'navItem '+(name===view?'active':''),`data-view="${name}" ${name===view?'aria-current="page"':''}`)).join('')}
  ${btn('savedItems',icon('Tag',20)+'Categories','navItem','title="Categories &amp; descriptions"')}
  <div class="shortcuts"><div class="caption flex">Quick add ${ib('shortcuts','Pencil','Edit quick entries','',14)}</div>${quickRows()}</div></div>
  <div class="sideFoot">${btn('devices',icon('Smartphone')+'Sync & install','navItem')}${btn('backup',icon('HardDriveDownload')+'Data & backup','navItem')}${btn('settings',icon('Settings')+'Settings','navItem')}
  ${btn('settings',`<span class="avatar">${esc(state.profile[0].toUpperCase())}</span><span class="identity"><strong class="trim">${esc(state.profile)}</strong><small>Fresh account</small></span>${icon('ChevronsUpDown',17)}`,'user')}</div></aside>`
}
// Change only the overview when moving between the compact and desktop layouts.
// The active month, entry date and any open editor are kept outside the dashboard.
const desktopHome=window.matchMedia?.('(min-width: 821px)')
desktopHome?.addEventListener('change',()=>{
 if(view==='Overview'&&state&&$('#page'))render()
})
function periodControls(home=false){
 const annual=view==='Reports',unit=annual?'year':'month'
 const label=annual?ym.slice(0,4):monthName(ym)
 return `<div class="period">${ib('prev','ChevronLeft','Previous '+unit)}${btn('period',icon('CalendarDays',16)+label+(home?icon('ChevronDown',13):''),'periodText',`aria-label="Choose period, ${label}"`)}${ib('next','ChevronRight','Next '+unit)}</div>`
}
const heading=()=>`<header class="${view==='Overview'?'homeHead':''}"><div class="flex headName">${ib('drawer','Menu','Navigation')}<h1><span class="phoneBrand">${mark}TakaBook</span><span class="pageName">${view}</span></h1>${view==='Accounts'?balanceEye():''}${statusPill()}</div>
<div class="actions">${view==='Overview'&&!desktopHome?.matches?'':periodControls()}
${view==='Overview'||view==='Reports'?btn('shareReport',icon('ArrowUpFromLine',17)+'<span>Share<span class="reportWord"> report</span></span>','btn reportShare','aria-label="Share report" title="Share report"'):''}
${btn('add',icon('Plus',19)+'<span>Add transaction</span>','btn primary add')}</div></header>`
function render(){
 $('#tip').hidden=true;document.body.classList.remove('drawer')
 if(needsStarter()){$('#app').innerHTML=freshSetupScreen();return}
 $('#app').innerHTML=side()+`<main><div class="frame">${heading()}<section id="page" data-view="${view}"></section></div></main>`+mobileBar()
 $('#page').innerHTML=({Overview:overview,Bills:billsView,Transactions:transactions,Budgets:budgets,Accounts:accountsView,Reports:reports})[view]()
}
function go(v,query={}){view=v;filters={...allFilters(),...query};page=0;ascending=false;render();window.scrollTo(0,0)}
function changePeriod(v){if(!dateOK(v+'-01'))return;ym=v;page=0;filters.when='month';render()}
function sequence(n,end=ym){return Array.from({length:n},(_,i)=>monthStep(end,i+1-n))}
function comparison(a,b,k,label){
 const diff=a-b,good=k==='expense'?diff<0:diff>0
 if(!b)return '<span class="muted">No prior '+label+' comparison</span>'
 const color=diff?(good?'positive':'negative'):''
 return `<span class="chip ${color}">${icon(diff>0?'TrendingUp':diff<0?'TrendingDown':'Minus',14)}${percent(Math.abs(diff),Math.abs(b))}</span><span>vs last ${label}</span>`
}
function spark(key,annual){
 const vals=annual?Array.from({length:12},(_,i)=>totals(periodRows(ym.slice(0,5)+pad(i+1)))[key]):sequence(8).map(m=>totals(periodRows(m))[key])
 const pts=vals.map((v,i)=>[i*99/(vals.length-1),39-32*v/Math.max(...vals,1)])
 let line='M'+pts[0].join(' ')
 for(let i=1;i<pts.length;i++){
   const [x,y]=pts[i-1],[u,v]=pts[i],mid=(x+u)/2
   line+=` C${mid},${y} ${mid},${v} ${u},${v}`
 }
 return `<svg class="spark" viewBox="-1 0 103 49" aria-hidden="true"><defs><linearGradient id="${key}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path d="${line} L99,49 L0,49Z" fill="url(#${key})"/><path d="${line}" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round"/></svg>`
}
function kpis(annual=false){
 const t=totals(periodRows(annual?ym.slice(0,4):ym)),p=totals(periodRows(annual?String(+ym.slice(0,4)-1):monthStep(ym,-1)))
 return `<div class="kpis">${[['net','Net cash flow','Wallet'],['income','Income','ArrowDownLeft'],['expense','Expenses','ArrowUpRight']].map(([k,text,s])=>
 `<button class="card kpi ${k}${k==='net'&&t.net<0?' deficit':''}" data-do="jump" data-type="${k==='net'?'':k}" data-when="${annual?'year':'month'}"><span class="klabel"><span>${icon(s,19)}</span>${text}</span>
 <strong class="${cash(t[k]).length>10?'smallMoney':''}">${cash(t[k])}</strong>
 <span class="compare">${annual?annualNote(k,t):comparison(t[k],p[k],k,'month')}</span>${k!=='net'?spark(k,annual):`<svg class="waves" viewBox="0 0 260 170" preserveAspectRatio="none" aria-hidden="true">${Array.from({length:28},(_,i)=>`<path d="M ${5+i*4} 184 C 75 ${83+i*3},171 ${179-i*4},282 ${-24+i*5}" fill="none" stroke="currentColor" stroke-width=".95"/>`).join('')}</svg>`}</button>`).join('')}</div>`
}
function chart(months,year=false){
 const places=currencyDigits(activeCurrency()),scale=10**places
 const vals=months.map(m=>totals(periodRows(m))),top=Math.max(4,scale,...vals.flatMap(t=>[t.expense,t.income]))
 const base=10**Math.floor(Math.log10(top/4))
 const step=Math.ceil(([1,1.5,2,2.5,3,4,5,6,8,10].find(x=>x*base>=top/4)||10)*base)
 const axis=v=>v>=scale*1e6?(v/(scale*1e6))+'M':v>=scale*1e3?(v/(scale*1e3))+'k':moneyInput(v)
 return `<section class="card chart"><div class="panelHd"><h2>Cash flow</h2>${year?'':`<div class="smallSelect"><select aria-label="Cash flow range" id="range">${[3,6,12].map(n=>valOpt(n,n+' months',range)).join('')}</select>${icon('ChevronDown',15)}</div>`}</div>
 <div class="legend"><span><i></i>Income</span><span><i></i>Expenses</span></div>
 <div class="plot"><div class="grid">${[4,3,2,1,0].map(n=>`<div><span>${axis(n*step)}</span></div>`).join('')}</div><div class="bars ${months.length>7?'dense':''}">
 ${vals.map((t,i)=>`<button data-do="month" data-tip="bar" data-ym="${months[i]}" aria-label="${monthName(months[i])}, income ${cash(t.income)}, expenses ${cash(t.expense)}"><i style="height:${t.income*25/step}%"></i><i style="height:${t.expense*25/step}%"></i><small>${monthName(months[i],'short',false)}</small></button>`).join('')}
 </div></div></section>`
}
function empty(txt,a,t){return `<div class="empty">${icon('ReceiptText',32)}<strong>${txt}</strong>${btn(a,t,'link')}</div>`}
const desc=x=>x.type==='transfer'?`${x.from} → ${x.to}`:x.sub||x.cat
const kind=x=>x[0].toUpperCase()+x.slice(1)
function entryContext(x){
 const info=[x.type==='transfer'&&x.sub,x.payee,x.excludeBalance&&'Outside balance',x.excludeBudget&&'Outside budget'].filter(Boolean).join(' · ')
 return info?`<small class="trim" title="${esc(info)}">${esc(info)}</small>`:''
}
function rowList(rows,full=false){
 if(!rows.length)return empty(full?'No matching transactions':'No transactions this month',full?'clear':'add',full?'Clear filters':'Add transaction')
 return `<div class="table"><div class="tr labels"><span>Description</span><span>Category</span><span>Account</span><span>Date</span><span>Amount</span><span></span></div>
 ${rows.map(x=>`<div class="tr ${x.type}"><button class="descr" data-do="edit" data-id="${esc(x.id)}">${glyph(x.cat,x.type,x.sub)}<span class="titleTrim"><b class="trim">${esc(desc(x))}</b>${entryContext(x)}${full&&x.note?`<small class="trim">${esc(x.note)}</small>`:''}<small class="mobileOnly trim">${full?dateLabel(x.d):esc(x.d.slice(5))} · ${esc(x.from||x.to)} · ${esc(x.cat)}</small></span></button><div><span class="badge trim">${esc(x.type==='income'?'Income':x.cat)}</span></div><span class="trim">${esc(x.from||x.to)}</span><span>${dateLabel(x.d)}</span><b class="money">${x.type==='income'?'+':x.type==='expense'?'−':''}${cash(x.cents)}</b>${ib('edit','Ellipsis','Options for '+desc(x),`data-id="${esc(x.id)}"`)}</div>`).join('')}</div>`
}
// Keep screen privacy outside the ledger, backups and sync queue.
const balanceMaskKey='takabook:mask-balances:'+location.pathname
let maskBalances=false
try{maskBalances=localStorage.getItem(balanceMaskKey)==='1'}catch{}
const accountAmount=value=>maskBalances?'••••••':cash(value)
function balanceEye(){
 const label=maskBalances?'Show account balances':'Hide account balances'
 return btn('maskBalances',icon(maskBalances?'EyeOff':'Eye',22),'balanceEye',`aria-label="${label}" title="${label}"`)
}
function displayMask(hidden,focus=false){
 maskBalances=hidden
 if(!state||!$('#page'))return
 if(view==='Overview'&&$('.homeAccounts'))$('.homeAccounts').outerHTML=homeAccounts()
 if(view==='Accounts'){
   $('#page').innerHTML=accountsView()
   const eye=$('header .balanceEye')
   if(eye)eye.outerHTML=balanceEye()
 }
 if(modal.open)$('#visibilityList')?.dispatchEvent(new Event('refreshmask'))
 if(focus)$('.balanceEye')?.focus({preventScroll:true})
}
function toggleBalanceMask(){
 displayMask(!maskBalances,true)
 try{localStorage.setItem(balanceMaskKey,maskBalances?'1':'0')}catch{}
}
window.addEventListener('storage',e=>{
 if(e.key===balanceMaskKey)displayMask(e.newValue==='1')
})

function accountIcon(account){
 const {name}=account
 return loanAccount(account)?'HandCoins':/sav/i.test(name)?'PiggyBank':/bkash|nagad|rocket|mobile|upay/i.test(name)?'Smartphone':/bank/i.test(name)?'Landmark':'Wallet'
}
function accountCount(count){
 return !count?'All accounts hidden':count===state.accounts.length?count+(count===1?' account':' accounts'):count+' of '+state.accounts.length+' shown'
}
function manageHome(){
 const count=state.accounts.filter(a=>!a.hiddenOnHome).length
 popup('Manage accounts',`<p>${accountCount(count)}. Only accounts shown on Home count toward the total balance.</p>
 <div class="manageHome">
 ${btn('homeVisibility',icon('SlidersHorizontal',17)+'Choose accounts','btn light')}
 ${count>1?btn('rearrange',icon('ArrowRightLeft',17)+'Rearrange','btn light'):''}
 ${btn('editAccounts',icon('Pencil',17)+'Edit accounts','btn light')}</div>`)
}
function accountHeader(amounts,total){
 if(desktopHome?.matches)return `
 <div class="panelHd"><h2 id="accountsTitle">Accounts</h2>
 <div class="accountActions">${amounts.size>1?btn('rearrange','Rearrange','link','aria-label="Rearrange accounts"'):''}
 ${btn('nav','Manage','link','data-view="Accounts" aria-label="Manage accounts"')}</div></div>
 <div class="balanceTotal ${maskBalances?'masked':total<0?'negative':''}"><span>Total balance <small>Through ${monthName(ym,'short')}</small></span><strong>${accountAmount(total)}</strong>${balanceEye()}</div>
 <div class="homeVisibility"><span>${amounts.size?amounts.size+' of '+state.accounts.length+' shown':'All accounts hidden'}</span>
 ${btn('homeVisibility',icon('SlidersHorizontal',16)+'Choose accounts','link','aria-label="Choose accounts on Home"')}</div>`
 return `
 <div class="balancesHead">
 <div><h2 id="accountsTitle" title="Through ${monthName(ym)}">Total balance · ${accountCount(amounts.size)}</h2>
 <strong class="${maskBalances?'masked':total<0?'out':''}">${accountAmount(total)}</strong></div>
 ${balanceEye()}${btn('manageHome',icon('SlidersHorizontal',16)+'Manage','link','aria-label="Manage accounts"')}</div>
 ${!amounts.size?btn('homeVisibility','Choose accounts to show','link restoreAccounts'):''}`
}
function homeAccounts(){
 const amounts=homeBalances(state,ym),total=totalBalance(amounts)
 return `<section class="card homeAccounts" aria-labelledby="accountsTitle">
 ${accountHeader(amounts,total)}
 <div class="balanceGrid${amounts.size>4?' many':''}" ${amounts.size?'':'hidden'}>${state.accounts.filter(a=>!a.hiddenOnHome).map(account=>{
   const name=esc(account.name),value=amounts.get(account.name),symbol=accountIcon(account)
   const tone={HandCoins:'rose',Smartphone:'pink',PiggyBank:'orange',Landmark:'blue'}[symbol]||'teal'
   return `<button type="button" class="balanceCell" data-do="accountHistory" data-acc="${name}" aria-label="${name}, ${maskBalances?'balance hidden':cash(value)}. View transactions for ${monthName(ym)}">
      <span class="glyph ${tone}">${icon(symbol,18)}</span><span class="balanceInfo"><span>${name}</span>
      <b class="${maskBalances?'masked':value<0?'out':value===0?'muted':'in'}">${accountAmount(value)}</b></span></button>`
 }).join('')}</div></section>`
}

function homeVisibility(){
 const amounts=balances(state,ym),accounts=state.accounts
 popup('Accounts on Home',`<p>Only checked accounts appear on Home and count toward its total.</p>
 <div class="visiblePreview"><span>Home total</span><strong id="visibleSum" aria-live="polite"></strong></div>
 <div class="visibilityTools"><span id="visibleCount"></span><button type="button" class="link" id="showAll">Show all</button></div>
 <div id="visibilityList">${accounts.map(({name,hiddenOnHome})=>{
   return `<label><input type="checkbox" ${hiddenOnHome?'':'checked'} aria-label="${esc(name)}">
    <span>${esc(name)}</span><b></b></label>`
 }).join('')}</div>
 <div class="modalFoot">${btn('close','Cancel','btn light')}<button type="button" id="saveVisibility" class="btn primary" disabled>Save</button></div>`)
 const list=$('#visibilityList'),boxes=Array.from(list.querySelectorAll('input'))
 const save=$('#saveVisibility'),showAll=$('#showAll'),sum=$('#visibleSum')
 function preview(){
   let total=0,count=0,changed=false
   boxes.forEach((box,i)=>{
     const value=amounts.get(accounts[i].name),amount=box.parentElement.querySelector('b')
     amount.textContent=accountAmount(value)
     amount.className=!maskBalances&&value<0?'out':''
     if(box.checked){count++;total+=value}
     if(box.checked===!!accounts[i].hiddenOnHome)changed=true
   })
   $('#visibleCount').textContent=`${count} of ${accounts.length} shown`
   sum.textContent=accountAmount(total)
   sum.className=maskBalances?'masked':total<0?'out':'in'
   save.disabled=!changed
   showAll.disabled=count===accounts.length
 }
 list.addEventListener('change',preview)
 list.addEventListener('refreshmask',preview)
 showAll.addEventListener('click',()=>{for(const box of boxes)box.checked=true;preview()})
 save.addEventListener('click',async()=>{
   const names=new Set(accounts.filter((a,i)=>boxes[i].checked).map(a=>a.name))
   save.disabled=true
   if(await persist(book=>setHomeAccounts(book,names),'Home accounts saved'))render()
   else preview()
 })
 preview()
}

function rearrangeAccounts(){
 const initial=state.accounts.filter(a=>!a.hiddenOnHome).map(a=>a.name),order=initial.slice()
 popup('Rearrange accounts',`<p>Drag the handles or use the up and down buttons.</p>
 <ol id="accountOrder" aria-label="Account order">${initial.map((name,i)=>`<li class="orderItem" data-key="${i}">
   <span class="orderGrip" aria-hidden="true">${icon('Menu',19)}</span>
   <span class="orderName">${esc(name)}</span>
   <button type="button" class="iconBtn" data-step="-1" aria-label="Move ${esc(name)} up">${icon('ChevronUp',21)}</button>
   <button type="button" class="iconBtn" data-step="1" aria-label="Move ${esc(name)} down">${icon('ChevronDown',21)}</button>
 </li>`).join('')}</ol>
 <span id="orderStatus" aria-live="polite"></span>
 <div class="modalFoot">${btn('close','Cancel','btn light')}<button id="saveOrder" type="button" class="btn primary" disabled>Save order</button></div>`)
 const list=$('#accountOrder'),save=$('#saveOrder'),rows=Array.from(list.children)
 const update=()=>{
   for(const row of rows){
     row.querySelector('[data-step="-1"]').disabled=row===list.firstElementChild
     row.querySelector('[data-step="1"]').disabled=row===list.lastElementChild
   }
   save.disabled=order.every((name,i)=>initial[i]===name)
 }
 function move(row,dest,step){
   const name=initial[+row.dataset.key],from=order.indexOf(name)
   if(from===dest||dest<0||dest>=order.length)return
   order.splice(from,1);order.splice(dest,0,name)
   const target=list.children[dest]
   if(from<dest)target.after(row);else target.before(row)
   update()
   if(step){
     const next=row.querySelector(`[data-step="${step}"]`)
     ;(next.disabled?row.querySelector('button:not(:disabled)'):next).focus({preventScroll:true})
   }
   row.scrollIntoView({block:'nearest'})
   $('#orderStatus').textContent=`${name}, position ${dest+1} of ${order.length}`
 }
 list.addEventListener('click',e=>{
   const control=e.target.closest('[data-step]')
   if(!control||control.disabled)return
   const row=control.closest('li'),step=Number(control.dataset.step)
   move(row,order.indexOf(initial[+row.dataset.key])+step,step)
 })
 let drag=null
 list.addEventListener('pointerdown',e=>{
   const grip=e.target.closest('.orderGrip')
   if(!grip||drag||!e.isPrimary||e.button!==0)return
   e.preventDefault()
   list.setPointerCapture(e.pointerId)
   const row=grip.closest('li')
   drag={id:e.pointerId,row,target:row}
   row.classList.add('dragging')
 })
 list.addEventListener('pointermove',e=>{
   if(drag?.id!==e.pointerId)return
   const rect=list.getBoundingClientRect()
   if(e.clientY<rect.top+26)list.scrollTop-=14
   if(e.clientY>rect.bottom-26)list.scrollTop+=14
   const y=Math.min(rect.bottom-2,Math.max(rect.top+2,e.clientY))
   const target=document.elementFromPoint(rect.left+rect.width/2,y)?.closest('.orderItem')
   if(!target||target===drag.target)return
   drag.target.classList.remove('dropAbove','dropBelow')
   drag.target=target
   if(target!==drag.row)target.classList.add(target.getBoundingClientRect().top<drag.row.getBoundingClientRect().top?'dropAbove':'dropBelow')
 })
 function finish(e){
   if(drag?.id!==e.pointerId)return
   const {row,target}=drag
   drag=null
   row.classList.remove('dragging')
   target.classList.remove('dropAbove','dropBelow')
   if(e.type==='pointerup')move(row,order.indexOf(initial[+target.dataset.key]))
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])list.addEventListener(event,finish)
 save.addEventListener('click',async()=>{
   const next=order.slice()
   save.disabled=true
   if(await persist(book=>reorderHome(book,next),'Account order saved'))render()
   else update()
 })
 update()
}

function overviewTop(){
 if(desktopHome?.matches)return kpis()+homeAccounts()
 const action=(type,glyph)=>btn('add',icon(glyph,17)+kind(type),'btn'+(type==='expense'?' primary':''),`data-type="${type}" aria-label="Add ${type}"`)
 return `<div class="homeTop">
 <div class="flowPanel">
  <section class="flowCard"><div class="flowHead"><h2>Net cash flow</h2>${periodControls(true)}</div>${kpis()}</section>
  <div class="quickActions">${action('expense','Minus')}${action('income','Plus')}${action('transfer','ArrowLeftRight')}</div>
 </div>${homeAccounts()}</div>`
}
function overview(){
 const rows=periodRows(ym)
 return (!state.rows.length?welcome():'')+overviewTop()+`
 ${spendingPlan()}<div class="charts">${chart(sequence(range))}${donut(rows)}</div>
 ${dailyEntries()}<div class="quickMobile">${quickRows()}</div>`
}
function filterRows(){
 const f=filters,q=f.q.toLowerCase().trim()
 const list=state.rows.filter(x=>(f.when==='all'||x.d.startsWith(f.when==='year'?ym.slice(0,4):ym))&&(!f.type||x.type===f.type)&&(!f.cat||x.cat===f.cat)&&(!f.acc||x.from===f.acc||x.to===f.acc)&&(!q||[x.note,x.payee||'',x.sub,x.cat,x.type,x.from,x.to,x.d,x.source,moneyInput(x.cents),amount(x.cents)].some(t=>t.toLowerCase().includes(q))))
 return ascending?list.reverse():list
}
function transactionArea(){
 const a=filterRows(),s=totals(a),pages=Math.max(1,Math.ceil(a.length/30))
 page=Math.min(page,pages-1)
 return `<div class="subtotals"><b role="status">${a.length.toLocaleString('en-US')} ${a.length===1?'entry':'entries'}</b><span>Income <b>${cash(s.income)}</b></span><span>Expenses <b>${cash(s.expense)}</b></span><span>Net <b>${cash(s.net)}</b></span><span>Transfers <b>${cash(s.transfer)}</b></span></div>${rowList(a.slice(page*30,page*30+30),true)}
 ${pages>1?`<div class="pages">${ib('backpage','ChevronLeft','Previous page',!page?'disabled':'')} Page ${page+1} of ${pages} ${ib('nextpage','ChevronRight','Next page',page===pages-1?'disabled':'')}</div>`:''}`
}
function transactions(){
 const filter=(k,a,all)=>`<select data-filter="${k}" aria-label="${all}">${valOpt('',all,filters[k])}${opts(a,filters[k])}</select>`
 const periodLabel=ym===today().slice(0,7)?'This month':monthName(ym,'short')
 const advanced=filters.cat||filters.acc||ascending
 return `<section class="card tx history">
 <div class="filterbar">
 <div class="historyMonth">${ib('prev','ChevronLeft','Previous month')}${btn('period',icon('CalendarDays',17)+monthName(ym)+icon('ChevronDown',15),'periodText')}${ib('next','ChevronRight','Next month')}</div>
 <div class="search">${icon('Search',18)}<input type="search" id="search" placeholder="Search transactions" aria-label="Search transactions" value="${esc(filters.q)}"></div>
 <label class="historyTools" title="More filters, sorting and export"><input type="checkbox" aria-label="More filters, sorting and export" aria-controls="historyOptions" ${advanced?'checked':''}>${icon('SlidersHorizontal',18)}</label>
 <label class="historyChoice">${icon('CalendarDays',16)}<select data-filter="when" aria-label="Date range">${[['month',periodLabel],['year',ym.slice(0,4)],['all','All dates']].map(([v,t])=>valOpt(v,t,filters.when)).join('')}</select></label>
 <label class="historyChoice">${icon('ListFilter',16)}<select data-filter="type" aria-label="Transaction type">${['','expense','income','transfer'].map(v=>valOpt(v,v?kind(v):'All types',filters.type)).join('')}</select></label>
 <div id="historyOptions">${filter('cat',unique(state.rows.map(x=>x.cat)).sort(),'All categories')}${filter('acc',state.accounts.map(a=>a.name),'All accounts')}
 ${ib('order',ascending?'ArrowUp':'ArrowDown',ascending?'Oldest first. Show newest first':'Newest first. Show oldest first')}${ib('clear','RotateCcw','Clear all filters')}${ib('exportList','FileDown','Export filtered CSV')}</div>
 </div><div id="results">${transactionArea()}</div></section>`
}
function budgets(){
  const limits=state.budgets.filter(b=>b.ym===ym).sort((a,b)=>a.cat.localeCompare(b.cat))
  const rows=periodRows(ym).filter(budgetExpense)
  const unplanned=[...grouped(rows)].filter(([cat])=>!limits.some(b=>b.cat===cat))
  return spendingPlan(true)+`<section class="card"><div class="panelHd"><h2>Monthly limits</h2>${btn('setBudget',icon('Plus',16)+'Set budget','btn light')}</div>
  <div class="sectionBody"><p class="muted">Counted toward the budget <strong>${cash(totals(rows).expense)}</strong>. Category limits are part of the overall budget.</p>
  ${limits.map(b=>{
    const sum=totals(rows.filter(x=>!b.cat||x.cat===b.cat)).expense,rem=b.cents-sum
    return `<div class="budget"><div class="flex"><h3>${esc(b.cat||'All expenses')}</h3>${ib('setBudget','Pencil','Edit budget',`data-cat="${esc(b.cat)}"`)}</div><div class="meter"><i class="${rem<0?'over':''}" style="width:${Math.min(100,100*sum/b.cents)}%"></i></div><div class="flex"><span>${cash(sum)} of ${cash(b.cents)}</span><strong class="${rem<0?'out':'in'}">${cash(Math.abs(rem))} ${rem<0?'over':'left'}</strong></div></div>`
  }).join('')||empty('No limits set for '+monthName(ym),'setBudget','Set a monthly budget')}
  ${state.budgets.some(b=>b.ym===monthStep(ym,-1)&&!limits.some(a=>b.cat===a.cat))?btn('copyBudgets','Copy missing limits from last month','btn light'):''}</div></section>
  ${unplanned.length?`<section class="card"><div class="panelHd"><h2>Categories without limits</h2></div>${unplanned.map(([c,n])=>`<div class="item">${glyph(c)}<b class="trim">${esc(c)}</b><span class="push">${cash(n)}</span>${btn('setBudget','Set limit','link',`data-cat="${esc(c)}"`)}</div>`).join('')}</section>`:''}`
}
function accountsView(){
 const bal=balances(state,ym),prefix=periodRows(ym).filter(x=>!x.excludeBalance),minus=[...bal.values()].filter(v=>v<0).reduce((a,b)=>a+b,0),total=totalBalance(bal)
 return loanSummary(bal,prefix)+`<section class="card"><div class="panelHd"><h2>Account balances</h2>${btn('newAccount',icon('Plus',16)+'New account','btn light')}</div>
 <div class="subtotals"><span>Positive <b>${accountAmount(total-minus)}</b></span><span>Negative <b>${accountAmount(minus)}</b></span><span>Combined <b>${accountAmount(total)}</b></span></div>
 <p class="sectionBody muted">Balances include opening amounts and eligible entries through ${monthName(ym)}. Check any unexpected negative balances against your records.</p>
 ${state.accounts.map(({name},i)=>{
   const m=prefix.reduce((s,x)=>s+(x.to===name?x.cents:x.from===name?-x.cents:0),0)
   return `<div class="item"><span class="glyph teal">${icon(accountIcon(state.accounts[i]))}</span>
   <button class="textLeft" data-do="account" data-acc="${esc(name)}"><b class="trim">${esc(name)}</b><small>${monthName(ym,'short',false)} change ${accountAmount(m)}</small>${state.accounts[i].hiddenOnHome?'<small>Hidden from Home</small>':''}</button>
   <b class="push ${!maskBalances&&bal.get(name)<0?'out':''}">${accountAmount(bal.get(name))}</b>${ib('newAccount','Pencil','Edit account',`data-i="${i}"`)}</div>`}).join('')}</section>`
}
function reports(){
 const year=ym.slice(0,4),months=sequence(12,year+'-12'),records=periodRows(year)
 const total=totals(records)
 return kpis(true)+`<div class="charts">${chart(months,true)}${donut(periodRows(year),true)}</div>
 <section class="card"><div class="panelHd"><div><h2>${year} by month</h2><small>${records.length?dateLabel(records.at(-1).d)+' – '+dateLabel(records[0].d)+' · '+records.length.toLocaleString()+' entries':'No entries'}</small></div>${btn('yearCSV',icon('Download',16)+'CSV','btn light')}</div>
 <div class="yearAmounts" role="region" aria-label="Monthly amounts" tabindex="0">
 <div class="report labels"><span>Month</span><span>Income</span><span>Expenses</span><span>Transfers</span><span>Net</span></div>
 ${months.map(m=>{const rows=periodRows(m),t=totals(rows);return `<button class="report" data-do="month" data-ym="${m}"><b>${monthName(m,'short',false)}</b><span>${rows.length?cash(t.income):'—'}</span><span>${rows.length?cash(t.expense):'—'}</span><span>${rows.length?cash(t.transfer):'—'}</span><b class="${t.net<0?'out':'in'}">${rows.length?cash(t.net):'—'}</b></button>`}).join('')}
 <div class="report reportTotal"><b>Total</b><b>${cash(total.income)}</b><b>${cash(total.expense)}</b><b>${cash(total.transfer)}</b><b class="${total.net<0?'out':'in'}">${cash(total.net)}</b></div></div></section>`
}
function popup(title,content){
 modal.innerHTML=`<div class="modalHd"><h2 id="dialogTitle">${esc(title)}</h2>${ib('close','X','Close')}</div><div class="modalBody">${content}<div id="error" role="alert" hidden></div></div>`
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
function warn(msg){if(modal.open){const e=$('#error');e.textContent=msg;e.hidden=false;e.scrollIntoView({block:'nearest'})}else toast(msg)}
function footer(text,extra=''){return `<div class="modalFoot">${extra}<button type="submit" class="btn primary">${text}</button></div>`}
function periodPicker(){
 const y=+ym.slice(0,4)
 popup('Choose a period',`<div class="flex">${ib('earlier','ChevronLeft','Previous year')}<h3 id="chosen">${y}</h3>${ib('later','ChevronRight','Next year')}</div><div class="monthGrid">${Array.from({length:12},(_,i)=>btn('pick',monthName('2026-'+pad(i+1),'short',false),'btn '+(+ym.slice(5)===i+1?'light':''),`data-m="${pad(i+1)}"`)).join('')}</div>
 <div class="flex">${btn('current','This month','link')}${btn('latest','Latest entry','link')}${view==='Reports'?btn('chooseYear','Select year','btn primary'):''}</div>`)
}
function expenseCats(type,selected=''){
  const names=entryCatalog(state,type).map(x=>x.cat)
  // Editing an older record must show its original label, including a retired one.
  if(selected)return [selected,...names.filter(x=>itemKey(x)!==itemKey(selected))].sort()
  return names.sort()
}
function defaultCategory(type){
  if(type==='transfer')return 'Transfer'
  const names=expenseCats(type),preferred=type==='income'?'salary':'food'
  return names.find(name=>itemKey(name)===preferred)||names[0]||''
}
function startEntry(x=null,mode='add',type='expense'){
 const plan=mode==='plan',editing=mode==='edit'||plan&&!!x,date=today(),time=new Date().toTimeString().slice(0,5)
 editor={plan,newAccounts:new Set(),id:editing?x.id:'',d:editing?x.d:date,time:editing?x.time:time,type:x?.type||type,cat:x?.cat||defaultCategory(x?.type||type),sub:x?.sub||'',from:x?.from||state.primary,to:x?.to||state.primary,expr:x?.cents?moneyInput(x.cents):'',note:mode==='quick'?'':x?.note||'',source:editing?x.source:'',pin:false,
   payee:x?.payee||'',excludeBalance:!!x?.excludeBalance,excludeBudget:!!x?.excludeBudget,monthly:false}
 if(editor.type==='transfer'&&editor.from===editor.to)editor.to=state.accounts.find(a=>a.name!==editor.from)?.name||''
 entryForm()
}
function showNewAccounts(){
 const names=Array.from(modal.querySelectorAll('#from, #to'),el=>el.value)
 const added=unique(names.filter(name=>editor.newAccounts.has(name)))
 const note=$('#accountNotice')
 note.hidden=added.length===0
 note.textContent=added.length?`Saving will create ${added.join(' and ')} with an opening balance of ${cash(0)}. You can edit it under Accounts.`:''
}
function addSelectedAccounts(book,entry){
 for(const name of [entry.from,entry.to]){
   if(name&&editor.newAccounts.has(name)&&!book.accounts.some(a=>a.name===name))
     book.accounts.push({name,opening:0})
 }
}
function entryAmount(expr){
 const key=(k,name,cls='',html=k)=>btn('digit',html,cls,`data-digit="${k}" aria-label="${name}"`)
 const row=(numbers,op,name)=>[...numbers].map(k=>key(k,k)).join('')+key(op,name,'operation')
 return `<div class="entryAmount">
   <div class="amountInput"><span class="${activeCurrency()==='BDT'?'':'isoAmount'}">${currencyMark()}</span>
    <input name="expr" id="expr" inputmode="decimal" placeholder="${moneyInput(0,activeCurrency(),true)}" aria-label="Amount in ${activeCurrency()}" aria-describedby="calculated" autocomplete="off" maxlength="100" value="${esc(expr)}" required>
    ${ib('calc','Calculator','Toggle calculator','aria-controls="keypad" aria-expanded="false"',21)}
   </div>
   <div id="calculated" role="status"></div>
   <div id="keypad" role="group" aria-label="Amount calculator" hidden>
    ${key('AC','All clear','clear')}${key('(','Open parenthesis','operation')}${key(')','Close parenthesis','operation')}${key('⌫','Backspace','',icon('Delete',20))}
    ${row('789','÷','Divide')}${row('456','×','Multiply')}${row('123','−','Subtract')}
    ${key('0','0')}${key('.','Decimal point')}${key('%','Percent','operation')}${key('+','Add','operation')}
    ${key('^','Power','operation')}${key('=','Equals','equals')}${key('Done','Done','done')}
   </div>
 </div>`
}
function toggleKeypad(){
 const keypad=$('#keypad'),toggle=$('#entry [data-do=calc]'),f=$('#expr')
 keypad.hidden=!keypad.hidden
 toggle.setAttribute('aria-expanded',String(!keypad.hidden))
 f.inputMode=keypad.hidden?'decimal':'none'
 if(keypad.hidden)toggle.focus({preventScroll:true})
 else{
   f.blur()
   keypad.scrollIntoView({block:'nearest'})
 }
}
function outstandingParens(expr){
 return (expr.match(/\(/g)||[]).length-(expr.match(/\)/g)||[]).length
}
function enterKey(k){
 const f=$('#expr')
 let start=f.selectionStart,end=f.selectionEnd
 const error=msg=>{$('#calculated').textContent=msg;$('#calculated').className='out'}
 if(k==='AC')f.value=''
 else if(k==='='||k==='Done'){
   if(f.value||k==='='){
     const cents=calculate(f.value)
     if(cents===null)return error('Finish the calculation first.')
     f.value=moneyInput(cents)
   }
   if(k==='Done'&&!$('#keypad').hidden)toggleKeypad()
 }else if(k==='⌫')f.setRangeText('',start===end?Math.max(0,start-1):start,end,'end')
 else{
   const op=/[+×÷−x*/^-]$/
   // An operator extends the initial selected amount, a digit replaces it.
   if(!start&&end===f.value.length&&(op.test(k)||k==='%'))start=end
   const before=digits(f.value.slice(0,start)).trimEnd(),after=f.value.slice(end).trimStart()
   if(op.test(k)){
     if(/\^[−-]$/.test(before)&&k!=='−')start=before.length-2
     else if(op.test(before)&&!(k==='−'&&before.endsWith('^')))start=before.length-1
     if((!start||f.value.slice(0,start).trimEnd().endsWith('('))&&k!=='−')return
   }else if(k==='('){
     if(/[\d)%]$/.test(before))k='×('
   }else if(k===')'){
     if(outstandingParens(before)<1||!/[\d)%]$/.test(before))return error('Check the parentheses.')
   }else if(k==='%'){
     if(!/[\d)]$/.test(before)||after.startsWith('%'))return error('Use one % after a number or group.')
   }else{
     if(k==='.'&&!/\d$/.test(before))k='0.'
     if(/[)%]$/.test(before))k='×'+k
   }
   const next=f.value.slice(0,start)+k+f.value.slice(end)
   if(next.length>100)return error('Use up to 100 characters.')
   const places=Math.max(2,currencyDigits(activeCurrency()))
   if(/\.\d*\./.test(digits(next))||[...digits(next).matchAll(/\.(\d+)/g)].some(m=>m[1].length>places))return error('Use up to '+places+' decimal places per amount.')
   f.setRangeText(k,start,end,'end')
 }
 $('#error').hidden=true
 result()
}
function entryWhen(e){
 const title=e.plan?'Next due date':'Transaction date'
 return `<div class="entryWhen" role="group" aria-label="${title} and time">
   <div class="entryDay">
    ${ib('entryDay','ChevronLeft','Previous day','data-step="-1"')}
    <label>${icon('CalendarDays',16)}<time aria-live="polite"></time>
     <input id="entryDate" type="date" name="d" aria-label="${title}" value="${esc(e.d)}" min="${dayLimits[0]}" max="${dayLimits[1]}" required>
    </label>
    ${ib('entryDay','ChevronRight','Next day','data-step="1"')}
   </div>
   <label>${icon('Clock3',16)}<time></time>
    <input id="entryTime" type="time" name="time" aria-label="Time" value="${esc(e.time)}" required>
   </label>
   ${btn('entryDay','Today','link','data-step="0"')}
 </div>`
}
function updateWhen(){
 const d=$('#entryDate').value,t=$('#entryTime').value
 const date=dateOK(d)?new Date(d+'T12:00:00Z'):null
 const format=options=>date.toLocaleDateString('en-GB',{...options,timeZone:'UTC'})
 const day=$('.entryDay time')
 day.textContent=date?format({day:'numeric',month:'short',year:'numeric'}):'Set date'
 day.dataset.weekday=date?format({weekday:'short'}):''
 $('.entryWhen>label time').textContent=t||'Set time'
 $('.entryDay [data-step="-1"]').disabled=d===dayLimits[0]
 $('.entryDay [data-step="1"]').disabled=d===dayLimits[1]
 const hint=$('.reminderHint')
 if(hint&&date&&d<'9999-12-01'){
   const due=dueIn(monthStep(d.slice(0,7),1),+d.slice(-2))
   hint.textContent=($('#splitToggle')?.checked?'Two reminders':'Next reminder')+' on '+dateLabel(due)+'. Confirm in Bills before recording.'
 }
}
function payeeField(e){
 const names=unique(state.rows.filter(x=>x.type===e.type&&x.payee).map(x=>x.payee)).sort()
 return `<label class="party">${e.type==='expense'?'Payee':'Received from'}
   <span>${icon(e.type==='expense'?'Store':'CircleUserRound',16)}
    <input name="payee" value="${esc(e.payee)}" list="payees" autocomplete="off" maxlength="100" placeholder="Optional">
   </span>
   <datalist id="payees">${opts(names)}</datalist>
 </label>`
}
function entryOptions(e,categories){
 const exp=e.type==='expense'
 return `<div class="fields entryOptions">
   ${exp&&!e.plan?splitControls(e,categories)+`<label class="check" id="pinLabel"><input type="checkbox" name="pin" ${e.pin?'checked':''}>Pin to quick add</label>`:''}
   ${e.plan?'<small class="wide">Confirm each monthly payment to add it to your ledger.</small>':e.id?
     btn('repeat',icon('Repeat2',16)+'Repeat monthly','link wide'):
     `<label class="check wide"><input type="checkbox" name="monthly" ${e.monthly?'checked':''}>Remind me monthly</label>
      <small class="wide reminderHint">This entry is saved now. Starting next month, confirm each reminder before it’s recorded.</small>`}
 </div>
 <div class="entryFlags" role="group" aria-label="Include in">
   <span>Include in</span>
   <label class="check"><input type="checkbox" name="balance" ${e.excludeBalance?'':'checked'}>Account balances</label>
   ${exp?`<label class="check"><input type="checkbox" name="budget" ${e.excludeBudget?'':'checked'}>Budget</label>`:''}
 </div>`
}
function entryForm(){
 const e=editor,names=unique([...state.accounts.map(a=>a.name),...e.newAccounts]),tr=e.type==='transfer',exp=e.type==='expense'
 const tab=(k,t,symbol)=>btn('type',icon(symbol,16)+t,e.type===k?'selected':'',`data-type="${k}" aria-pressed="${e.type===k}"`)
 const acc=(k,title)=>searchField(k,title,opts(names,e[k]))
 const categories=expenseCats(e.type,e.cat)
 popup(e.plan?(e.id?'Edit monthly reminder':'New monthly reminder'):e.id?'Edit transaction':'Add transaction',`<form id="entry">
 <div class="tabs" role="group" aria-label="Entry type">${tab('expense','Expense','Minus')}${tab('income','Income','Plus')}${tab('transfer','Transfer','ArrowLeftRight')}</div>
 ${entryAmount(e.expr)}${e.plan?'<b class="entryDue">Next due date</b>':''}${entryWhen(e)}
 <div class="fields">
 ${tr?acc('from','From account')+acc('to','To account'):
 searchField('category','Category',opts(categories,e.cat)+'<option value="">+ New category</option>')+acc(exp?'from':'to','Account')}
 <small id="accountNotice" class="wide in" role="status" hidden></small>
 <label id="customField" class="wide" ${tr||e.cat?'hidden':''}>New category<input name="custom" maxlength="50" placeholder="Category name"></label>
 ${searchField('description','Description',null,e.sub)}${tr?'':payeeField(e)}
 <label class="wide">Note <input name="note" placeholder="Optional" maxlength="1000" value="${esc(e.note)}"></label>
 ${tr?'<small class="wide">Transfers move money between accounts without changing income or expenses.</small>':''}
 </div>
 ${entryOptions(e,categories)}
 ${e.plan?footer('Save reminder',e.id?ib('deletePlan','Trash2','Stop repeating'):''):footer(e.id?'Save changes':'Save '+e.type,e.id?ib('delete','Trash2','Delete transaction')+ib('copy','Copy','Duplicate transaction'):btn('again','Save & add another','btn light'))}</form>`)
 modal.querySelectorAll('.searchPicker').forEach(setupPicker)
 for(const control of modal.querySelectorAll('.entryWhen input')){
   control.oninput=control.onchange=updateWhen
   control.onclick=()=>{try{control.showPicker?.()}catch{}}
 }
 updateWhen()
 showNewAccounts()
 $('#entry').onkeydown=event=>{
   if(event.isComposing)return
   if(event.key==='Escape'&&!$('#keypad').hidden){event.preventDefault();toggleKeypad()}
   if(event.target.id==='expr'&&(event.key==='='||event.key==='Enter'&&!$('#keypad').hidden)){
     event.preventDefault();enterKey(event.key==='='?'=':'Done')
   }
 }
 $('#expr').focus();$('#expr').select();result()
}
function result(){
 splitUpdate()
 const x=$('#expr').value.trim(),s=calculate(x),display=$('#calculated')
 const depth=outstandingParens(x)
 let hint=''
 if(!x)hint='Enter an amount or try (120 + 80) × 2'
 else if(/\^[−-]?$/.test(x))hint='Enter an integer exponent from −100 to 100'
 else if(/[+×÷−x*/(-]$/.test(x))hint='Enter the next amount'
 else if(depth>0&&calculate(x+')'.repeat(depth))!==null)hint='Close the parentheses to finish'
 display.className=hint?'':s===null?'out':'in'
 display.textContent=hint||(s===null?'Check the calculation':`= ${cash(s)}${activeCurrency()==='BDT'?' BDT':''}`)
}
function readEditor(){
 const fd=new FormData($('#entry')),e=editor
 for(const k of ['from','to','sub','d','note','time','expr'])if(fd.has(k))e[k]=fd.get(k).trim()
 e.cat=(fd.get('cat')||fd.get('custom')||'').trim()
 e.payee=(fd.get('payee')||'').trim()
 e.excludeBalance=!fd.has('balance')
 e.excludeBudget=e.type==='expense'&&!fd.has('budget')
 e.monthly=!e.plan&&!e.id&&fd.has('monthly')
 e.split=fd.has('split')
 if(e.split)for(const key of ['second','detail','part'])e[key]=fd.get(key)||''
 e.pin=!e.split&&fd.has('pin')
}
async function saveEntry(again){
 readEditor()
 const e=editor,cents=calculate(e.expr),tr=e.type==='transfer',exp=e.type==='expense'
 if(cents===null||cents<=0)return warn('Enter a positive amount in '+activeCurrency()+'. Use the calculator for arithmetic.')
 if(!dateOK(e.d))return warn('Choose a valid date.')
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time))return warn('Choose a valid time.')
 if(e.monthly&&e.d>='9999-12-01')return warn('The next reminder is outside the supported dates.')
 if(!tr&&!e.cat)return warn('Choose a category or enter a new one.')
 if(tr&&(!e.from||!e.to||e.from===e.to))return warn('Choose two different accounts.')
 const x={id:e.id||'local-'+crypto.randomUUID(),d:e.d,time:e.time,type:e.type,cat:tr?'Transfer':e.cat,from:e.type==='income'?'':e.from,to:exp?'':e.to,cents,sub:e.sub,note:e.note,source:e.source,...entryOptionFields(e)}
 if(!validEntryOptions(x))return warn('Enter a single name of up to 100 characters.')
 if(e.plan){
   const plan={...x,day:e.first===x.d?e.anchor:+x.d.slice(-2)}
   if(await persist(s=>{
     addSelectedAccounts(s,plan)
     const idx=s.plans.findIndex(p=>p.id===plan.id)
     if(idx<0)s.plans.push(plan)
     else{
       if(s.plans[idx].d===plan.d)plan.day=s.plans[idx].day
       s.plans[idx]=plan
     }
   },'Monthly reminder saved'))go('Bills')
   return
 }
 let second=null

 if(exp&&$('#splitToggle')?.checked){
    const fd=new FormData($('#entry')),part=calculate(fd.get('part')),cat=fd.get('second')
    if(part===null||part<=0||part>=cents)return warn('Enter a second amount greater than zero and less than the total.')
    if(!cat||cat===x.cat)return warn('Choose a different second category.')
    second={...x,id:'local-'+crypto.randomUUID(),cat,sub:fd.get('detail').trim(),cents:part}
    x.cents-=part
 }
 const reminders=e.monthly&&!e.id?(second?[x,second]:[x]).map(nextMonthlyPlan):[]
 const ok=await persist(s=>{
   addSelectedAccounts(s,x)
   s.plans.push(...reminders)
   if(second)s.rows.unshift(second)
   if(e.id)s.rows[s.rows.findIndex(t=>t.id===x.id)]=x
   else s.rows.unshift(x)
   if(exp&&e.pin&&!second){const {from,cat,sub,cents}=x;s.pinned=[{from,cat,sub,cents,...entryOptionFields(x)},...s.pinned.filter(t=>t.cat!==cat||t.sub!==sub)].slice(0,3)}
 },(second?'Two expenses saved':kind(x.type)+' saved')+' · '+cash(cents)+(reminders.length?' · Next due '+dateLabel(reminders[0].d):''))
 if(!ok)return
 const hint=budgetHint(x)||(second&&budgetHint(second));if(hint)toast('Saved '+cash(cents)+hint)
 ym=e.d.slice(0,7);if(view==='Transactions'&&!e.id){filters=allFilters();page=0}
 render()
 if(again){
   editor={...e,newAccounts:new Set(),id:'',source:'',expr:'',note:'',sub:'',pin:false,payee:'',monthly:false,excludeBalance:false,excludeBudget:false,split:false,second:'',part:'',detail:'',drafts:{}};entryForm()
   $('#calculated').textContent='Saved '+cash(cents)+'. Enter the next amount.'
 }
}
function settings(){
 popup('Settings',`<form id="settings"><div class="fields"><label class="wide">Your name<input name="name" value="${esc(state.profile)}" maxlength="45" required></label><label class="wide">Default account<select name="primary">${opts(state.accounts.map(a=>a.name),state.primary)}</select></label>
 ${freshEdition?`<label class="wide">Entry suggestions<select name="entryStandard">${valOpt('bd','Bangladesh',state.entryStandard||'bd')}${valOpt('international','International',state.entryStandard)}</select><small>Your accounts, saved items and transactions stay the same.</small></label>`:''}</div>
 <p>Ledger currency · ${esc(currencies[activeCurrency()].name)} (${activeCurrency()}). Use <kbd>N</kbd> to add a transaction or <kbd>/</kbd> to search.</p>
 ${btn('savedItems',icon('Tag',17)+'Categories &amp; descriptions'+icon('ChevronRight',16),'btn manageItems')}
 <p class="muted">Your entries sync across devices when you’re online. Keep regular backups and check sync status before removing site data.</p>
 ${footer('Save settings',btn('backup','Data & backup','btn light'))}</form>`)
}
function manageQuick(){
 popup('Quick add',`<p>These shortcuts start a new expense with the amount selected. Pin an expense when you save it to keep it here.</p>
 ${quickItems().map((t,i)=>`<div class="item">${glyph(t.cat,'expense',t.sub)}<span class="titleTrim"><b class="trim">${esc(t.sub||t.cat)}</b><small>${esc(t.from)} · ${cash(t.cents)}</small></span>${i<state.pinned.length?btn('unpin','Unpin','link push',`data-i="${i}"`):btn('pin','Pin','link push',`data-i="${i}"`)}</div>`).join('')}
 <p class="muted">Unpinned slots show your most frequent expenses. A new pin replaces the oldest pin when all three slots are full.</p>${btn('add','Add transaction','btn primary')}`)
}
function budgetForm(cat){
 const b=state.budgets.find(v=>v.ym===ym&&v.cat===cat)
 const allowed=expenseCats('expense').filter(c=>!state.budgets.some(v=>v.ym===ym&&v.cat===c))
 const total=state.budgets.some(v=>v.ym===ym&&!v.cat)
 if(!b&&total&&!allowed.length)return toast('Every category already has a limit.')
 const choices=b?[b.cat]:[...(total?[]:['']),...allowed]
 popup((b?'Edit budget':'Set budget')+' · '+monthName(ym,'short'),`<form id="limit"><div class="fields"><label class="wide">Category<select name="cat">${choices.map(c=>valOpt(c,c||'All expenses',cat)).join('')}</select></label>
 <label class="wide">Monthly limit (${currencyMark()})<input inputmode="decimal" name="amount" value="${b?moneyInput(b.cents):''}" placeholder="Amount in ${activeCurrency()}" required></label></div>
 <p class="muted">Transfers do not count toward a limit. Limits apply to this month only.</p>${footer('Save budget',b?ib('deleteBudget','Trash2','Remove budget'):'')}</form>`)
}
function accountForm(i){
 const a=state.accounts[i]
 popup(a?'Edit account':'New account',`<form id="account" data-i="${i??''}"><div class="fields"><label class="wide">Account name<input name="name" maxlength="70" value="${esc(a?.name||'')}" required></label><label class="wide">Opening balance (${currencyMark()})<input name="amount" value="${a?moneyInput(a.opening):0}" required></label>
 <label class="check wide"><input type="checkbox" name="showOnHome" ${a?.hiddenOnHome?'':'checked'}>Show on Home and include in total</label>
 <label class="check wide"><input type="checkbox" id="isLoan" name="loan" ${a&&loanAccount(a)?'checked':''}>Loan or credit account</label>
 <label class="wide" id="credit" ${a&&loanAccount(a)?'':'hidden'}>Credit limit (${currencyMark()})<input name="credit" inputmode="decimal" placeholder="Optional" value="${a?.limit?moneyInput(a.limit):''}"></label></div>
 <p class="muted">Use the amount before the first transaction. Enter a negative amount for debt. Edits apply to the entire account history.</p>${footer('Save account')}</form>`)
}
function categoriesModal(year=view==='Reports'){
 const period=year?ym.slice(0,4):ym,rows=periodRows(period),t=totals(rows)
 const slices=expenseSlices(grouped(rows.filter(x=>x.type==='expense')),t.expense)
 const summary=[['Income',t.income,'in'],['Expenses',t.expense,'out'],['Transfers',t.transfer,'']]
 popup('Report · '+(year?period:monthName(ym)),`<div class="periodReport">
 <dl><div class="reportNet"><dt>Net cash flow</dt><dd class="${t.net<0?'out':'in'}">${cash(t.net)}</dd></div>
 ${summary.map(([name,value,tone])=>`<div><dt>${name}</dt><dd class="${tone}">${cash(value)}</dd></div>`).join('')}</dl>
 <div class="periodButtons">
 ${btn('shareReport',icon('ArrowUpFromLine',16)+'Share report','btn primary',`data-period="${period}"`)}
 ${btn('switchReport',icon('CalendarDays',16)+(year?'Month report':'Full year'),'btn light',`data-when="${year?'month':'year'}"`)}
 </div><h3>Expenses by category</h3>
 ${reportPie(slices,t.expense)}
 ${slices.map(({name,n,share,color})=>`<button class="item" data-do="category" data-cat="${esc(name)}" data-when="${year?'year':'month'}">
 <i class="reportDot" style="background:${color}"></i>
 <span class="reportName">${esc(name)}</span><span class="push"><b>${cash(n)}</b><small>${esc(share)}</small></span>${icon('ChevronRight',16)}
 <span class="reportTrack"><i style="width:${n*100/t.expense}%;background:${color}"></i></span>
 </button>`).join('')||'<p class="muted">No expenses for this period.</p>'}
 <div class="categoryTotal"><b>Total expenses</b><b>${cash(t.expense)}</b></div></div>`)
}
function download(content,name,mime){
 const a=document.createElement('a')
 const obj=URL.createObjectURL(new Blob([content],{type:mime}));a.href=obj;a.download=name
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(obj),30000)
}
function exportRows(rows,file,report=false){if(!rows.length)return toast('No entries to export');download(csvOut(rows,report),`TakaBook-${file}.csv`,'text/csv;charset=utf-8')}
function backup(){
 pendingImport=null
 const action=(a,ic,text,help)=>btn(a,`<span class="glyph teal">${icon(ic)}</span><span class="textLeft"><b>${text}</b><small>${help}</small></span>${icon('ChevronRight',17)}`,'item')
 popup('Data & backup',`<p>${state.rows.length.toLocaleString()} transactions in ${state.accounts.length} accounts. Changes sync to your private account. Restoring a backup replaces your ledger across devices.</p>
 ${action('snapshot','FileJson','Download full backup','All entries, opening balances, budgets and preferences')}
 ${action('restore','Upload','Restore backup','Replace the current data from a TakaBook JSON backup')}
 ${action('download','FileSpreadsheet','Export all transactions','CSV for Excel or another spreadsheet')}
 ${action('upload','FileDown','Import AndroMoney CSV','Add new '+activeCurrency()+' entries. Skip known IDs and preserve edits.')}
 <input hidden type="file" id="incoming"><p class="muted">Keep downloaded files private. Backups are unencrypted. Use the same sign-in to access your ledger on a new device.</p>`)
}
async function importPreview(file,restore){
 if(!file)return
 try{
   if(file.size>15000000)throw Error('Choose a file smaller than 15 MB.')
   const text=await file.text()
   if(!modal.open||!$('#incoming'))return
   if(restore){
     const data=check(JSON.parse(text))
     if(currencyCode(data)!==activeCurrency())throw Error('This backup uses '+currencyCode(data)+'. Choose a backup in '+activeCurrency()+' for this ledger.')
     pendingImport={data}
     popup('Restore this backup?',`<p>Replace ${state.rows.length} entries and all current settings with ${data.rows.length} entries and ${data.budgets.length} budget limits from this backup. This replaces the synced ledger on every device.</p><div class="modalFoot">${btn('snapshot','Back up first','btn light')}${btn('applyImport','Replace my data','btn danger')}</div>`)
   }else{
     const {rows,openings,skipped}=parseAndro(text),known=new Set([...state.rows.map(t=>t.id),...state.deleted])
     const added=rows.filter(t=>!known.has(t.id))
     pendingImport={added,openings}
     popup('AndroMoney import',`<p>${added.length} new transactions. ${rows.length-added.length+skipped} duplicate or previously removed entries skipped.</p>
     <p class="muted">Matching uses AndroMoney IDs. An initial import includes opening balances. Later imports keep existing openings. Check for transactions you already entered manually.</p><div class="modalFoot">${btn('close','Cancel','btn light')}${added.length?btn('applyImport','Import '+added.length,'btn primary'):''}</div>`)
   }
 }catch(e){warn(e instanceof SyntaxError?'Select a valid TakaBook JSON backup.':e.message)}
}
function confirmation(text,act,title){
 popup(title,`<p>${esc(text)}</p><div class="modalFoot">${btn('close','Cancel','btn light')}${btn(act,'Delete','btn danger')}</div>`)
}
async function handle(a,d){
 switch(a){
  case 'setupFresh':case 'chooseCurrency':
    if(!needsStarter())break
    if(a==='setupFresh'&&d.standard==='international'){chooseCurrency();break}
    if(await persist(s=>setupFresh(s,a==='chooseCurrency'?'international':'bd',d.currency),'Starter list saved')){
      render()
      launchShortcut()
    }
    break
  case 'reload':location.reload();break
   case 'devices':devices();break
   case 'pair':await phoneAction('pair');break
   case 'revoke':await phoneAction('revoke');break
   case 'retry':if(status==='Sign in again'||status==='Account changed')location.reload();else{modal.close();syncNow()}break
   case 'install':await installApp();break
   case 'copyAddress':try{await navigator.clipboard.writeText(location.origin);toast('Address copied')}catch{warn('Select the address above and copy it.')};break
   case 'forget':popup('Remove the offline copy?',`<p>This signs you out on this device. The online ledger will stay in your account.</p><div class="modalFoot">${btn('close','Cancel','btn light')}${btn('signout','Remove & sign out','btn danger')}</div>`);break
   case 'signout':await clearDevice();break
   case 'resolveRemote':case 'resolveLocal':await resolveConflict(a==='resolveLocal'?'mine':'theirs');break
   case 'remoteCopy':download(JSON.stringify(review.remote.book),'TakaBook-online-'+today()+'.json','application/json');break
   case 'beginCSV':case 'beginBackup':backup();handle(a==='beginCSV'?'upload':'restore',{});break
   case 'bills':go('Bills');break
   case 'budgets':go('Budgets');break
   case 'loanHelp':popup('Loans & credit',`<p>Use a negative opening balance for existing debt. Borrowing moves money from a loan account to a bank or cash account. Repay principal by transferring it back. Record interest and fees as expenses.</p><p>Mark an account as a loan or credit account in its settings. Check inferred loan labels against your statements.</p>`);break
   case 'loan':beginLoan(d);break
   case 'newPlan':startEntry(state.plans.find(p=>p.id===d.id)||null,'plan');break
   case 'repeat':{
     const row=state.rows.find(r=>r.id===editor.id)
     startEntry({...row,id:'',source:'',d:dueIn(monthStep(row.d.slice(0,7),1),+row.d.slice(-2))},'plan')
     editor.anchor=+row.d.slice(-2);editor.first=editor.d
     break
   }
   case 'pay':confirmPlan(state.plans.find(p=>p.id===d.id));break
   case 'skip':await settle(d.id,false);break
   case 'deletePlan':confirmation('Past payments will stay in the ledger.','stopPlan','Stop this reminder?');break
   case 'stopPlan':if(await persist(s=>{s.plans=s.plans.filter(x=>x.id!==editor.id)},'Reminder removed'))render();break

  case 'drawer':document.body.classList.toggle('drawer');break
  case 'nav':go(d.view);break
  case 'close':modal.close();break
  case 'add':startEntry(null,'add',d.type);break
  case 'shareReport':openShareReport(d.period||(view==='Reports'?ym.slice(0,4):ym));break
  case 'switchReport':categoriesModal(d.when==='year');break
  case 'addEntryItem':addEntryItem(d.field);break
  case 'savedItems':document.body.classList.remove('drawer');manageEntryItems();break
  case 'quick':document.body.classList.remove('drawer');startEntry(quickItems()[+d.i],'quick');break
  case 'settings':document.body.classList.remove('drawer');settings();break
  case 'shortcuts':document.body.classList.remove('drawer');manageQuick();break
  case 'pin':case 'unpin':{
    const item=quickItems()[+d.i],{cat,sub,cents,from}=item
    if(await persist(s=>{if(a==='pin')s.pinned.push({cat,sub,cents,from,...entryOptionFields({...item,type:'expense'})});else s.pinned.splice(+d.i,1)},'Quick add updated')){render();manageQuick()}break
  }
  case 'period':periodPicker();break
  case 'prev':case 'next':changePeriod(monthStep(ym,(a==='prev'?-1:1)*(view==='Reports'?12:1)));break
  case 'earlier':case 'later':$('#chosen').textContent=Math.max(1900,Math.min(9999,+$('#chosen').textContent+(a==='earlier'?-1:1)));break
  case 'pick':case 'chooseYear':changePeriod($('#chosen').textContent+'-'+(d.m||ym.slice(5)));modal.close();break
  case 'latest':case 'current':changePeriod(a==='latest'?latest():today().slice(0,7));modal.close();break
  case 'month':ym=d.ym;go('Overview');break
  case 'all':go('Transactions');break
  case 'jump':go('Transactions',{type:d.type,when:d.when});break
  case 'categories':categoriesModal();break
  case 'category':modal.close();go('Transactions',{cat:d.cat,type:'expense',when:d.when});break
  case 'clear':go('Transactions',{when:'all'});break
  case 'order':ascending=!ascending;page=0;render();break
  case 'backpage':case 'nextpage':page+=a==='nextpage'?1:-1;render();window.scrollTo(0,0);break
  case 'edit':startEntry(state.rows.find(x=>x.id===d.id),'edit');break
  case 'copy':startEntry(state.rows.find(x=>x.id===editor.id),'copy',editor.type);break
  case 'again':saveEntry(true);break
  case 'type':{
    if(editor.type===d.type)return
    readEditor();const e=editor
    e.drafts??={}
    e.drafts[e.type]={cat:e.cat,payee:e.payee,excludeBudget:e.excludeBudget,pin:e.pin,from:e.from,to:e.to,
      split:e.split,second:e.second,part:e.part,detail:e.detail}
    e.type=d.type
    Object.assign(e,e.drafts[e.type]||{cat:defaultCategory(e.type),payee:'',excludeBudget:false,pin:false})
    if(d.type==='transfer'&&e.from===e.to)e.to=state.accounts.find(x=>x.name!==e.from)?.name||''
    entryForm();break
  }
  case 'delete':{
   const x=state.rows.find(x=>x.id===editor.id)
   confirmation(`${desc(x)} · ${cash(x.cents)} · ${dateLabel(x.d)}. This will update your account balances.`,'confirmDelete','Delete transaction?');break
  }
  case 'confirmDelete':if(await persist(s=>{s.rows=s.rows.filter(x=>x.id!==editor.id);if(editor.id.startsWith('am-'))s.deleted.push(editor.id)},'Transaction deleted'))render();break
  case 'calc':toggleKeypad();break
  case 'digit':enterKey(d.digit);break
  case 'entryDay':{
    const field=$('#entryDate')
    const date=+d.step?stepDay(dateOK(field.value)?field.value:today(),+d.step):today()
    if(dateOK(date))field.value=date
    updateWhen();break
  }
  case 'setBudget':budgetForm(d.cat);break
  case 'copyBudgets':if(await persist(s=>{s.budgets.push(...state.budgets.filter(b=>b.ym===monthStep(ym,-1)&&!s.budgets.some(q=>q.ym===ym&&b.cat===q.cat)).map(b=>({...b,ym})))},'Limits copied'))render();break
  case 'deleteBudget':{
    const cat=$('#limit select').value
    if(await persist(s=>{s.budgets=s.budgets.filter(b=>b.ym!==ym||b.cat!==cat)},'Budget removed'))render();break
  }
  case 'maskBalances':toggleBalanceMask();break
  case 'manageHome':manageHome();break
  case 'editAccounts':modal.close();go('Accounts');break
  case 'homeVisibility':homeVisibility();break
  case 'rearrange':rearrangeAccounts();break
  case 'accountHistory':go('Transactions',{acc:d.acc,when:'month'});break
  case 'account':go('Transactions',{acc:d.acc,when:'all'});break
  case 'newAccount':accountForm(d.i);break
  case 'backup':document.body.classList.remove('drawer');backup();break
  case 'upload':case 'restore':{
    const f=$('#incoming');f.accept=a==='upload'?'.csv':'.json';f.value='';f.onchange=()=>importPreview(f.files[0],a==='restore');f.click();break
  }
  case 'applyImport':{
    const {data,added,openings}=pendingImport
    if(await persist(s=>{
      if(data){
        const previous=s.entryStandard
        for(const key of Object.keys(s))delete s[key]
        Object.assign(s,data)
        if(freshEdition&&previous&&!data.entryStandard)s.entryStandard=previous
      }else importTransactions(s,added,openings)
    },data?'Backup restored':'Import complete')){pendingImport=null;ym=latest();go('Overview')}break
  }
  case 'snapshot':download(JSON.stringify(state),'TakaBook-backup-'+today()+'.json','application/json');break
  case 'download':exportRows(state.rows,'all');break
  case 'exportList':exportRows(filterRows(),'filtered');break
  case 'yearCSV':exportRows(periodRows(ym.slice(0,4)),ym.slice(0,4),true);break
 }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-do]')
  if(b&&!b.disabled)handle(b.dataset.do,b.dataset)
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){document.body.classList.remove('drawer');$('#tip').hidden=true}
 if(!state||needsStarter()||modal.open||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select,textarea'))return
 if(e.key.toLowerCase()==='n'){e.preventDefault();startEntry()}
 if(e.key==='/'){e.preventDefault();go('Transactions',{when:'all'});$('#search').focus()}
})
document.addEventListener('input',e=>{
 if(e.target.id==='part')splitUpdate()
 if(e.target.id==='expr'){result();$('#error').hidden=true}
 if(e.target.id==='search'){filters.q=e.target.value;page=0;$('#results').innerHTML=transactionArea()}
})
document.addEventListener('change',e=>{
 const el=e.target
 if(el.id==='isLoan')$('#credit').hidden=!el.checked
  if(el.id==='range'){range=+el.value;render()}
 if(el.id==='splitToggle'){splitUpdate();updateWhen()}
 if(el.id==='category'){
  if($('#second'))$('#second').innerHTML=opts(expenseCats('expense').filter(c=>c!==el.value),$('#second').value)
  $('#second')?.refreshLabel()
  $('#customField').hidden=!!el.value
  if(!el.value)$('#customField input').focus()
 }
 if(el.dataset.filter){filters[el.dataset.filter]=el.value;page=0;$('#results').innerHTML=transactionArea()}
})
document.addEventListener('submit',async e=>{
 e.preventDefault()
 const fd=new FormData(e.target),name=fd.get('name')?.trim(),cents=calculate(fd.get('amount')),i=e.target.dataset.i
 switch(e.target.id){
  case 'payment':return settle(e.target.dataset.id,true,fd.get('date'),cents)
  case 'entry':return saveEntry(false)
  case 'settings':
    if(!name)return warn('Enter a name.')
    if(await persist(s=>{
      s.profile=name;s.primary=fd.get('primary')
      if(freshEdition)s.entryStandard=fd.get('entryStandard')
    },'Settings saved'))render();break
  case 'limit':{
    if(!cents||cents<0)return warn('Enter a positive monthly limit.')
    const cat=fd.get('cat')
    if(await persist(s=>{s.budgets=s.budgets.filter(b=>b.cat!==cat||b.ym!==ym);s.budgets.push({ym,cat,cents})},'Budget saved'))render();break
  }
  case 'account':{
    if(!name||state.accounts.some((x,j)=>String(j)!==i&&x.name.toLowerCase()===name.toLowerCase()))return warn('Enter a unique account name.')
    if(cents===null)return warn('Enter the opening balance in '+activeCurrency()+'.')
    if(await persist(s=>{
      const obj={name,opening:cents,loan:fd.has('loan')}
      if(obj.loan&&fd.get('credit').trim()){
        obj.limit=calculate(fd.get('credit'))
        if(!obj.limit||obj.limit<0)throw Error('Enter a positive credit limit.')
      }
      showOnHome(obj,fd.has('showOnHome'))
      if(i==='')s.accounts.push(obj)
      else{
        const old=s.accounts[i].name;s.accounts[i]=obj
        for(const x of [...s.rows,...s.pinned,...s.plans]){if(x.from===old)x.from=name;if(x.to===old)x.to=name}
        if(s.primary===old)s.primary=name
      }
    },'Account saved'))render();break
  }
 }
})
function tooltip(e){
 const b=e.target.closest('[data-tip]')
 if(!b)return
 const m=b.dataset.ym,t=totals(periodRows(m)),tip=$('#tip'),rect=b.getBoundingClientRect()
 tip.innerHTML=`<b>${monthName(m)}</b><div>Income &nbsp; ${cash(t.income)}</div><div>Expenses &nbsp; ${cash(t.expense)}</div>`
 tip.hidden=false;tip.style.top=Math.max(4,rect.top-65)+'px';tip.style.left=Math.min(innerWidth-tip.offsetWidth-8,Math.max(5,rect.x+rect.width/2-tip.offsetWidth/2))+'px'
}
for(const ev of ['pointerover','focusin'])document.addEventListener(ev,tooltip)
for(const ev of ['pointerout','focusout','scroll'])document.addEventListener(ev,()=>$('#tip').hidden=true)
init()
