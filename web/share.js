// The summary stays aggregate-only. Both formats use the same period and totals.
function reportSnapshot(period,detailed=false,rows=periodRows(period),currency=currencyCode(state)){
  const annual=period.length===4
  const label=annual?period:monthName(period)
  const t=totals(rows)
  const months=annual?sequence(12,period+'-12').map(m=>({
    label:monthName(m,'long',false),...totals(rows.filter(x=>x.d.startsWith(m)))
  })):[]
  const categories=grouped(rows.filter(x=>x.type==='expense'))
  const title='TakaBook · '+label
  const lines=[['Income',t.income],['Expenses',t.expense],['Net cash flow',t.net],['Transfers',t.transfer]]
  const text=[title,...lines.map(([name,cents])=>name+'  '+cash(cents,currency))].join('\n')
  const report={period,title,label,currency,lines,text,totals:t,months,categories}
  if(!detailed)return report
  const activeDays=new Map()
  if(!annual)for(const x of rows){
    if(!activeDays.has(x.d))activeDays.set(x.d,[])
    activeDays.get(x.d).push(x)
  }
  const days=[...activeDays.keys()].sort().map(d=>({
    label:Number(d.slice(8))+' '+monthName(period,'short',false),...totals(activeDays.get(d))
  }))
  const incomeCategories=grouped(rows.filter(x=>x.type==='income'))
  // A transfer's normal display label contains both account names. Export only
  // an explicit allowlist of fields and replace that label at the boundary.
  const entries=rows.slice().sort((a,b)=>a.d.localeCompare(b.d)||(a.time||'').localeCompare(b.time||''))
    .map(({d,type,cat,sub,cents})=>type==='transfer'
      ?{d,type,cat:'Transfer',sub:'',cents}
      :{d,type,cat,sub:sub||'',cents})
  return {...report,detailed:true,days,incomeCategories,entries}
}

let pdfLoading
function reportLibrary(){
  if(window.PDFLib)return Promise.resolve(window.PDFLib)
  if(!pdfLoading)pdfLoading=new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='/pdf-lib.min.js'
    script.onload=()=>resolve(window.PDFLib)
    script.onerror=()=>{pdfLoading=null;script.remove();reject(Error('PDF unavailable'))}
    document.head.append(script)
  })
  return pdfLoading
}
function canShareReport(data){
  if(!navigator.share)return false
  try{return navigator.canShare?navigator.canShare(data):!data.files}catch{return false}
}
async function openShareReport(period){
  const rows=periodRows(period)
  const report=reportSnapshot(period,false,rows)
  const {title,text,lines,months,currency}=report
  const shareText=canShareReport({title,text})
  popup('Share report',`<section class="sharePreview">
    <h3>${esc(title)}</h3>
    <dl>${lines.map(([name,cents],i)=>`<div><dt>${name}</dt><dd class="${i===2?(cents<0?'out':'in'):''}">${cash(cents,currency)}</dd></div>`).join('')}</dl>
    <div class="tabs pdfFormat" role="group" aria-label="PDF format">
      <span aria-hidden="true">PDF format</span>
      <button type="button" aria-pressed="true" class="selected">Summary</button>
      <button type="button" aria-pressed="false">Detailed</button>
    </div>
    <p class="pdfInfo" aria-live="polite"></p>
    <div class="reportButtons">
      <button type="button" class="btn primary" id="reportPDF" disabled>Preparing PDF…</button>
      <button type="button" class="btn light" id="reportText">${icon(shareText?'ArrowUpFromLine':'Copy',17)}${shareText?'Share text':'Copy text'}</button>
    </div>
    <div class="reportAlt"></div>
    <small class="textHint">Text always includes just the totals above.</small>
    <small role="status" class="reportStatus"></small>
  </section>`)
  const panel=$('.sharePreview'),pdf=$('#reportPDF'),summary=$('#reportText'),alt=$('.reportAlt'),status=$('.reportStatus')
  const active=()=>modal.open&&panel.isConnected
  modal.addEventListener('close',()=>panel.remove(),{once:true})
  function addAlternative(label,action){
    const button=document.createElement('button')
    button.className='link';button.type='button';button.textContent=label;button.onclick=action
    alt.append(button)
  }
  async function share(data){
    status.textContent=''
    try{await navigator.share(data)}
    catch(e){
      if(e.name!=='AbortError'&&active())status.textContent=data.files?'Sharing is unavailable. Download the PDF instead.':'Sharing is unavailable. Copy the text instead.'
    }
  }
  async function copy(){
    try{await navigator.clipboard.writeText(text);status.textContent='Summary copied.'}
    catch{
      if(!active())return
      status.textContent='Select and copy the summary below.'
      const box=panel.querySelector('textarea')||document.createElement('textarea')
      box.readOnly=true;box.rows=6;box.value=text;box.setAttribute('aria-label','Text summary')
      panel.append(box);box.focus();box.select()
    }
  }
  summary.onclick=shareText?()=>share({title,text}):copy
  const choices=panel.querySelectorAll('.pdfFormat button')
  const prepared=new Map()
  let request=0
  // Keep the selected file ready before the tap. A slower, earlier render must
  // never replace the file or download link for the current selection.
  async function prepare(detailed){
    const ticket=++request
    const current=()=>active()&&request===ticket
    choices.forEach((button,i)=>{
      button.classList.toggle('selected',Boolean(i)===detailed)
      button.setAttribute('aria-pressed',String(Boolean(i)===detailed))
    })
    panel.querySelector('.pdfInfo').textContent=detailed
      ?`Includes ${months.length?'monthly':'daily'} totals, categories and ${rows.length.toLocaleString('en-US')} transaction${rows.length===1?'':'s'} with dates, types, descriptions and amounts. Account names and notes stay private.`
      :`Summary PDF includes totals and spending by category${months.length?', plus monthly cash flow':''}. Individual entries stay private.`
    pdf.disabled=true;pdf.onclick=null;pdf.textContent='Preparing PDF…'
    status.textContent='';alt.replaceChildren()
    if(shareText)addAlternative('Copy text',copy)
    try{
      const lib=await reportLibrary()
      if(!current())return
      if(!prepared.has(detailed))prepared.set(detailed,reportPDF(detailed?reportSnapshot(period,true,rows,currency):report,lib))
      const bytes=await prepared.get(detailed)
      if(!current())return
      const name='TakaBook-'+period+(detailed?'-detailed':'')+'.pdf',type='application/pdf'
      const save=()=>download(bytes,name,type)
      const file=typeof File==='function'?new File([bytes],name,{type}):null
      const payload={title,files:[file]}
      const supported=file&&canShareReport(payload)
      pdf.innerHTML=icon(supported?'ArrowUpFromLine':'FileDown',17)+(supported?'Share PDF':'Download PDF')
      pdf.disabled=false
      pdf.onclick=supported?()=>share(payload):save
      if(supported)addAlternative('Download PDF',save)
    }catch{
      prepared.delete(detailed)
      if(!current())return
      status.textContent='Could not prepare the PDF. Check your connection and try again.'
      pdf.textContent='Retry PDF';pdf.disabled=false;pdf.onclick=()=>prepare(detailed)
    }
  }
  choices.forEach((button,i)=>button.onclick=()=>prepare(Boolean(i)))
  await prepare(false)
}

async function reportPDF(report,library){
  const {PDFDocument,StandardFonts,rgb}=library
  const doc=await PDFDocument.create()
  doc.setTitle(report.title+(report.detailed?' · Detailed':''));doc.setAuthor('TakaBook');doc.setProducer('TakaBook')
  const regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold)
  const color=n=>rgb((n>>16)/255,(n>>8&255)/255,(n&255)/255)
  const ink=color(0x172634),muted=color(0x526679),teal=color(0x087c67),red=color(0xb32e40)
  const white=color(0xffffff),tint=color(0xf3f7f9),rule=color(0xe1e9ed)
  const W=595,H=842,L=36,R=W-L
  const money=n=>(n<0?'-':'')+amount(n,report.currency)
  let page,y
  function box(x,top,width,height,fill){
    page.drawRectangle({x,y:H-top-height,width,height,color:fill})
  }
  function print(value,x,baseline,size=11,fill=ink,font=regular,right=false,max=R-L){
    const width=font.widthOfTextAtSize(value,size)
    if(width>max)size*=max/width
    page.drawText(value,{x:right?x-Math.min(width,max):x,y:H-baseline,size,font,color:fill})
  }
  const totalHeight=26
  function totalRow(label,inset){
    if(inset)box(L,y,R-L,totalHeight,tint)
    box(L,y,R-L,1,teal)
    const baseline=y+17
    print(label,L+inset,baseline,11,ink,bold)
    y+=totalHeight
    return baseline
  }
  function start(){
    page=doc.addPage([W,H])
    box(L,31,23,23,teal);box(L+5,38,13,10,white);box(L+12,41,7,4,teal)
    print('TakaBook',67,48,16,ink,bold)
    if(report.detailed)print('Detailed report',158,48,10,teal,bold)
    print(report.label,R,48,16,ink,bold,true)
    box(L,68,R-L,.8,rule);box(L,793,R-L,.8,rule)
    print('Amounts in '+report.currency+'   ·   Transfers are excluded from net cash flow.',L,814,9,muted)
    print('Page '+doc.getPageCount(),R,814,9,muted,bold,true)
    y=88
  }
  start()
  const t=report.totals
  box(L,y,R-L,66,t.net<0?red:teal)
  print('Net cash flow',L+16,y+38,14,white,bold)
  print(report.currency+' '+money(t.net),R-16,y+42,25,white,bold,true,342)
  ;[['Income',t.income],['Expenses',t.expense],['Transfers',t.transfer]].forEach(([name,n],i)=>{
    const x=L+i*178
    print(name,x,y+92,10,muted)
    print(money(n),x,y+113,15,ink,bold,false,165)
  })
  box(L,y+130,R-L,.8,rule);y+=150
  const annual=report.months.length>0
  // Keep a typical twelve-category yearly summary, including both totals, on one page.
  const compact=annual&&!report.detailed
  if(annual||report.detailed){
    const periods=annual?report.months:report.days
    const columns=[['Income','income',231],['Expenses','expense',335],['Transfers','transfer',439],['Net cash flow','net',R-10]]
    function cashHeader(){
      print(annual?'Monthly cash flow':'Daily cash flow',L,y+12,15,ink,bold)
      y+=26;box(L,y,R-L,24,tint)
      print(annual?'Month':'Day',L+10,y+16,10,muted,bold)
      for(const [label,,right] of columns)print(label,right,y+16,10,muted,bold,true)
      y+=24
    }
    cashHeader()
    if(!periods.length){print('No activity recorded',L+10,y+16,11,muted);y+=24}
    const rowHeight=compact?16:24
    for(const [i,m] of periods.entries()){
      if(y+rowHeight+(i===periods.length-1?totalHeight:0)>778){start();cashHeader()}
      const baseline=y+rowHeight/2+4
      print(m.label,L+10,baseline)
      for(const [,key,right] of columns){
        const net=key==='net',n=m[key]
        print(money(n),right,baseline,11,net?(n<0?red:n?teal:muted):ink,net?bold:regular,true,96)
      }
      y+=rowHeight;box(L,y,R-L,.6,rule)
    }
    const baseline=totalRow('Total',10)
    for(const [,key,right] of columns){
      const tone=key==='net'?(t.net<0?red:teal):ink
      print(money(t[key]),right,baseline,11,tone,bold,true,96)
    }
    y+=compact?14:22
  }
  function categoryHeader(title,pie=false){
    print(title,L,y+12,15,ink,bold)
    if(pie)print('Share',R-124,y+12,10,muted,bold,true)
    print('Amount',R,y+12,10,muted,bold,true)
    y+=25;box(L,y,R-L,.8,rule)
  }
  // Draw Latin text as selectable text. For other scripts use the browser's
  // text shaper and cache repeated labels within this PDF only.
  const cells=new Map()
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter():null
  async function labelCell(raw,width,size=10){
    const value=raw.replace(/[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/gu,' ').trim()||'-'
    const key=width+'|'+size+'|'+value
    if(cells.has(key))return cells.get(key)
    const latin=/^[\x20-\x7e]+$/.test(value)
    const font=size+'px Geist, Arial, "Noto Sans Bengali", sans-serif'
    const ctx=latin?null:document.createElement('canvas').getContext('2d')
    if(ctx)ctx.font=font
    const measure=s=>latin?regular.widthOfTextAtSize(s,size):ctx.measureText(s).width
    const lines=[]
    let line=''
    for(const token of value.split(/(\s+)/u)){
      if(!token)continue
      if(measure(line+token)<=width-2){line+=token;continue}
      if(line.trim())lines.push(line.trim())
      line=''
      if(measure(token)<=width-2){line=token.trimStart();continue}
      const chars=segmenter?Array.from(segmenter.segment(token),s=>s.segment):Array.from(token)
      for(const c of chars){
        if(line&&measure(line+c)>width-2){lines.push(line);line=''}
        line+=c
      }
    }
    if(line.trim())lines.push(line.trim())
    const step=size+4
    const slices=[]
    for(let i=0;i<lines.length;i+=32){
      const part=lines.slice(i,i+32)
      const height=part.length*step
      let draw
      if(latin){
        draw=(x,top)=>part.forEach((text,j)=>print(text,x,top+size+1+j*step,size,ink,regular,false,width))
      }else{
        const scale=3,canvas=ctx.canvas
        canvas.width=width*scale;canvas.height=(height+2)*scale
        ctx.scale(scale,scale);ctx.font=font;ctx.fillStyle='#172634'
        part.forEach((text,j)=>ctx.fillText(text,1,j*step+size+1,width-2))
        const image=await doc.embedPng(canvas.toDataURL('image/png'))
        draw=(x,top)=>page.drawImage(image,{x,y:H-top-height-2,width,height:height+2})
      }
      slices.push({height,draw})
    }
    cells.set(key,slices)
    return slices
  }
  async function drawCategories(title,groups,total,slices=null){
    let first=true,pieBottom=0
    const rowsHeight=slices?.length*(compact?17:23)
    const size=slices?.length?Math.min(128,Math.max(84,rowsHeight-8)):0
    if(!groups.length){
      if(y+61+totalHeight>778)start()
      categoryHeader(title)
      print(title.startsWith('Income')?'No income recorded':'No expenses recorded',L,y+24,11,muted)
      y+=36
    }
    for(const [i,[name,n]] of groups.entries()){
      const slice=slices?.[i]
      const [label]=await labelCell(name,slice?188:340,11)
      const height=label.height+(slice?(compact?2:8):17)
      const pieHeight=i===0&&size?size+8:0
      const offset=pieHeight?Math.max(0,(pieHeight-rowsHeight)/2):0
      const reserve=i===groups.length-1?totalHeight:0
      if(y+Math.max(offset+height+reserve,pieHeight+totalHeight)+(first?25:0)>778){start();first=true;pieBottom=0}
      if(first){categoryHeader(title,!!slice);first=false}
      if(i===0&&size){
        for(const wedge of slices){
          page.drawSvgPath(wedge.path,{x:L+(132-size)/2,y:H-y-4,scale:size/128,color:color(parseInt(wedge.color.slice(1),16))})
        }
        pieBottom=y+size+8
        y+=offset
      }
      const inset=slice?(compact?2:4):5
      const marker=pieBottom?L+145:L
      label.draw(slice?marker+15:L,y+inset)
      print(money(n),R,y+inset+12,11,ink,bold,true,slice?112:165)
      if(slice){
        box(marker,y+inset+4,8,8,color(parseInt(slice.color.slice(1),16)))
        print(slice.share,R-124,y+inset+12,10,muted,regular,true)
        box(marker,y+height,R-marker,.55,rule)
      }else if(total>0&&n>0){
        box(L,y+height-7,340,3,rule)
        box(L,y+height-7,340*n/total,3,teal)
      }
      y+=height
    }
    y=Math.max(y,pieBottom)
    const baseline=totalRow(title.startsWith('Income')?'Total income':'Total expenses',0)
    print(money(total),R,baseline,11,ink,bold,true,165)
    y+=20
  }
  if(report.detailed)await drawCategories('Income by category',report.incomeCategories,t.income)
  const expenses=report.categories.filter(([,n])=>n>0)
  await drawCategories('Expenses by category',expenses,t.expense,expenseSlices(expenses,t.expense))
  if(report.detailed){
    const entries=report.entries,categoryX=L+50,descriptionX=L+141
    const amountColumns={
      expense:['Expense',R-158,red],
      income:['Income',R-81,teal],
      transfer:['Transfer',R-5,ink]
    }
    function transactionHeader(){
      print('Transactions',L,y+12,15,ink,bold)
      print(entries.length.toLocaleString('en-US')+(entries.length===1?' entry':' entries'),R,y+12,10,muted,bold,true)
      y+=26;box(L,y,R-L,24,tint)
      for(const [title,x] of [['Date',L+7],['Category',categoryX],['Description',descriptionX]]){
        print(title,x,y+16,10,muted,bold)
      }
      for(const [title,right] of Object.values(amountColumns))print(title,right,y+16,10,muted,bold,true)
      y+=24
    }
    if(!entries.length){
      if(y+78+totalHeight>778)start()
      transactionHeader()
      print('No transactions recorded',L+8,y+18,11,muted)
      y+=28
    }
    const monthNames=Array.from({length:12},(_,i)=>monthName(report.period.slice(0,4)+'-'+pad(i+1),'short',false))
    let first=true
    for(const [index,entry] of entries.entries()){
      // Give a large annual export a chance to paint progress and handle input.
      if(index&&index%100===0)await new Promise(resolve=>setTimeout(resolve,0))
      const {d,cat,type,sub,cents}=entry
      const category=await labelCell(cat,83)
      const description=await labelCell(sub||(type==='transfer'?'Account transfer':cat),147)
      const parts=Math.max(category.length,description.length)
      for(let part=0;part<parts;part++){
        const height=Math.max(category[part]?.height||0,description[part]?.height||0)+10
        // Keep the totals with the last entry, even when its description wraps.
        const last=index===entries.length-1&&part===parts-1
        if(y+height+(first?50:0)+(last?totalHeight:0)>778){start();first=true}
        if(first){transactionHeader();first=false}
        if(part===0){
          print(Number(d.slice(8))+' '+monthNames[Number(d.slice(5,7))-1],L+7,y+16,10,muted)
          const [,right,tone]=amountColumns[type]
          print(money(cents),right,y+16,10,tone,bold,true,69)
        }else print('Continued',L+7,y+16,8,muted)
        category[part]?.draw(categoryX,y+5)
        description[part]?.draw(descriptionX,y+5)
        y+=height;box(L,y,R-L,.55,rule)
      }
    }
    const baseline=totalRow('Total',7)
    for(const [type,[,right,tone]] of Object.entries(amountColumns)){
      print(money(t[type]),right,baseline,10,tone,bold,true,69)
    }
  }
  return doc.save()
}
