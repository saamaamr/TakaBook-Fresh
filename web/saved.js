// This manager works on suggestions. Transactions and reminders retain their original labels.
function manageEntryItems(){
  popup('Categories & descriptions',`<div class="savedManager">
    <div class="tabs" role="group" aria-label="Transaction type">
      <button type="button" data-kind="expense">Expense</button>
      <button type="button" data-kind="income">Income</button>
    </div>
    <p>Choose a category to see its descriptions. Changes apply to future suggestions. Past transactions and reports stay unchanged.</p>
    <div class="savedTools">
      <div class="search">${icon('Search',17)}<input type="search" autocomplete="off" aria-label="Search categories and descriptions" placeholder="Search categories or descriptions"></div>
      <button type="button" class="btn light" aria-label="Add category" title="Add category">${icon('Plus',16)} Add</button>
    </div>
    <div class="savedList"></div>
    <small class="savedNotice" role="status"></small>
  </div>`)
  const shell=$('.savedManager'),list=shell.querySelector('.savedList'),query=shell.querySelector('input')
  const notice=shell.querySelector('.savedNotice')
  const expanded=new Set()
  let type='expense',catalog=[]
  function action(verb,name,idx,child=-1){
    const title=esc(verb+' '+(child<0?'category ':'description ')+name)
    return `<button type="button" class="iconBtn" data-op="${verb}" data-group="${idx}" data-child="${child}" title="${title}" aria-label="${title}">${icon(verb==='Edit'?'Pencil':'Trash2',17)}</button>`
  }
  function actions(name,i,j){return action('Edit',name,i,j)+action('Delete',name,i,j)}
  const count=n=>n+' description'+(n===1?'':'s')
  function draw(){
    const q=itemKey(query.value)
    list.innerHTML=catalog.map(({cat,descriptions},i)=>{
      const matches=itemKey(cat).includes(q)
      const children=descriptions.map((name,j)=>({name,j})).filter(x=>matches||itemKey(x.name).includes(q))
      if(!matches&&!children.length)return ''
      const open=expanded.has(i)
      return `<div class="savedGroup">
        <div class="savedRow">
          <button type="button" class="savedName" data-op="Toggle" data-group="${i}" aria-expanded="${open}" aria-controls="group${i}">
            ${glyph(cat,type)}<span><b>${esc(cat)}</b><small>${count(descriptions.length)}</small></span>${icon(open?'ChevronUp':'ChevronDown',17)}
          </button>
          ${actions(cat,i)}
        </div>
        <div id="group${i}" class="savedChildren" ${open?'':'hidden'}>
          ${open?children.map(({name,j})=>`<div class="savedRow"><span>${esc(name)}</span>${actions(name,i,j)}</div>`).join(''):''}
          <button type="button" class="link" data-group="${i}" data-op="Add">${icon('Plus',14)} Add description</button>
        </div>
      </div>`
    }).join('')||`<div class="savedEmpty">${q?'No matches. Try a different name.':'No categories yet. Use Add to create one.'}</div>`
  }
  function refresh(){
    catalog=entryCatalog(state,type).sort((a,b)=>a.cat.localeCompare(b.cat))
    for(const g of catalog)g.descriptions.sort((a,b)=>a.localeCompare(b))
    expanded.clear()
    query.value='';notice.textContent='';list.scrollTop=0
    for(const tab of shell.querySelectorAll('[data-kind]')){
      const selected=tab.dataset.kind===type
      tab.classList.toggle('selected',selected);tab.setAttribute('aria-pressed',String(selected))
    }
    draw()
  }
  function filter(){
    const q=itemKey(query.value)
    expanded.clear()
    if(q)catalog.forEach((group,i)=>{
      if(group.descriptions.some(s=>itemKey(s).includes(q)))expanded.add(i)
    })
    notice.textContent='';list.scrollTop=0;draw()
  }
  query.oninput=filter
  for(const tab of shell.querySelectorAll('[data-kind]')){
    tab.onclick=()=>{type=tab.dataset.kind;refresh()}
  }
  shell.querySelector('.savedTools button').onclick=()=>modify('Add')
  list.onclick=e=>{
    const control=e.target.closest('[data-op]')
    if(!control)return
    const {op,group,child}=control.dataset,i=Number(group)
    if(op==='Toggle'){
      if(expanded.has(i))expanded.delete(i)
      else expanded.add(i)
      draw()
      list.querySelector('[data-op="Toggle"][data-group="'+i+'"]').focus({preventScroll:true})
    }else modify(op,catalog[i],Number(child))
  }
  function modify(op,group,child=-1){
    const adding=op==='Add',deleting=op==='Delete',isSub=adding?!!group:child>=0
    const noun=isSub?'description':'category',limit=isSub?150:50
    const cat=group?.cat||'',sub=isSub&&!adding?group.descriptions[child]:''
    const value=adding?'':sub||cat,scope=type==='income'?'Income':'Expense'
    const title=op+' '+noun+(deleting?'?':'')
    const prompt=document.createElement('dialog')
    prompt.className='saveItem'
    prompt.setAttribute('aria-labelledby','managePrompt')
    const impact=isSub?'':group?.descriptions.length||0
    const detail=deleting
      ?`Remove <b>${esc(value)}</b>${isSub?' from '+esc(cat)+' in '+scope:((impact?' and '+count(impact):'')+' from '+scope.toLowerCase()+' suggestions')}? Past transactions and reports will stay unchanged.`
      :isSub?`Save under <b>${esc(cat)}</b> in ${scope}.`:impact?`The new name will apply to ${count(impact)} in ${scope}. Past transactions will stay unchanged.`:`Save to ${scope.toLowerCase()} suggestions.`
    prompt.innerHTML=`<form><div class="modalHd"><h2 id="managePrompt">${title}</h2></div>
      <div class="modalBody"><p>${detail}</p>
      ${deleting?'':`<label>${isSub?'Description':'Category name'}<input type="text" maxlength="${limit}" autocomplete="off" required autofocus></label>`}
      <div class="itemError" role="alert" hidden></div>
      <div class="modalFoot"><button type="button" class="btn light" ${deleting?'autofocus':''}>Cancel</button>
        <button type="submit" class="btn ${deleting?'danger':'primary'}">${deleting?'Delete '+noun:'Save '+noun}</button></div></div></form>`
    document.body.append(prompt)
    const input=prompt.querySelector('input'),cancel=prompt.querySelector('button'),error=prompt.querySelector('.itemError')
    const submit=prompt.querySelector('[type=submit]')
    cancel.onclick=()=>prompt.close()
    prompt.oncancel=e=>{if(submit.disabled)e.preventDefault()}
    prompt.onclose=()=>prompt.remove()
    const fail=msg=>{error.textContent=msg;error.hidden=false;input?.focus()}
    prompt.onsubmit=async e=>{
      e.preventDefault();e.stopPropagation()
      if(submit.disabled)return
      const name=deleting?null:input.value.trim().normalize('NFC')
      if(!deleting){
        if(!name||name.length>limit)return fail('Enter a '+noun+' of up to '+limit+' characters.')
        if(name===value){prompt.close();return}
        const names=isSub?group.descriptions:catalog.map(g=>g.cat)
        if(names.some(s=>s!==value&&itemKey(name)===itemKey(s)))return fail('That '+noun+' already exists.')
      }
      submit.disabled=cancel.disabled=true
      const note=(isSub?'Description':'Category')+(deleting?' deleted':adding?' added':' updated')
      const ok=await persist(book=>{
        if(adding)saveEntryItem(book,{type,cat:isSub?cat:name,sub:isSub?name:''})
        else changeEntryItem(book,{type,cat,sub},name)
      },note,{keepOpen:true})
      submit.disabled=cancel.disabled=false
      if(!ok){const text=$('#error').textContent;$('#error').hidden=true;return fail(text||'Please try again.')}
      prompt.close()
      const scroll=list.scrollTop
      refresh()
      const i=catalog.findIndex(g=>g.cat===(isSub?cat:name))
      if(i!==-1&&(isSub||impact)){expanded.add(i);draw()}
      list.scrollTop=scroll
      if(i!==-1){
        const idx=isSub&&!deleting?catalog[i].descriptions.indexOf(name):-1
        const focus=list.querySelector(idx>=0?'[data-op="Edit"][data-group="'+i+'"][data-child="'+idx+'"]':'[data-op="Toggle"][data-group="'+i+'"]')
        focus?.focus({preventScroll:true});focus?.scrollIntoView({block:'nearest'})
      }else query.focus({preventScroll:true})
      notice.textContent=note
      render()
    }
    if(input)input.value=value
    prompt.showModal();input?.select()
  }
  refresh()
}
