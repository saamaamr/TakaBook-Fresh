// Match the Android chart and keep each smaller category distinct past the legend limit.
const spendingPalette=['#078673','#eda549','#8375da','#50a8cf','#de6578','#8bb642','#4271c7']
function spendingColor(i){
  if(spendingPalette[i])return spendingPalette[i]
  // The Android palette continues in HSV. Use hex so the same color works in PDF and HTML.
  const hue=((18+(i-spendingPalette.length)*137.508)%360)/60
  return '#'+[5,3,1].map(offset=>{
    const k=(offset+hue)%6
    return Math.round(255*.74*(1-.65*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,'0')
  }).join('')
}
// Use the same vector slices and legend order on screen and on paper.
function expenseSlices(groups,total){
  if(!total)return []
  const point=n=>{
    const angle=n/total*2*Math.PI
    return `${64+63*Math.sin(angle)} ${64-63*Math.cos(angle)}`
  }
  let offset=0
  return groups.filter(([,n])=>n>0).map(([name,n],i)=>{
    const start=point(offset)
    offset+=n
    const end=point(offset),share=n*1000<total?'<0.1%':(n*100/total).toFixed(1)+'%'
    // A single arc cannot describe a full circle when its endpoints coincide.
    const path=n===total?'M64 1 A63 63 0 0 1 64 127 A63 63 0 0 1 64 1 Z'
      :`M64 64 L${start} A63 63 0 ${n>total/2?1:0} 1 ${end} Z`
    return {name,n,share,path,color:spendingColor(i)}
  })
}
function reportPie(slices,total){
  if(!slices.length)return ''
  return `<svg class="reportPie" viewBox="0 0 128 128" role="img" aria-label="Expenses by category, ${cash(total)}">
    ${slices.map(({name,n,share,path,color})=>`<path d="${path}" fill="${color}"><title>${esc(name)} · ${cash(n)} · ${esc(share)}</title></path>`).join('')}
  </svg>`
}
function donut(data,annual=false){
  const expenses=data.filter(x=>x.type==='expense'&&x.cents>0)
  const total=totals(expenses).expense
  const head=`<div class="panelHd"><h2>Spending by category</h2>${link('categories',annual?'All categories':'Report')}</div>`
  if(!total)return `<section class="card donut spending">${head}${empty('No expenses for this period','add','Add transaction')}</section>`

  const all=grouped(expenses),limit=7,shown=all.slice(0,limit)
  const share=n=>n*2000<total?'&lt;0.1%':percent(n,total)
  let start=0
  const arcs=all.map(([name,n],i)=>{
    // Each category owns its full interval. Center the separator, shrinking it for tiny slices.
    const span=n/total*100,gap=all.length===1?0:Math.min(.625,span/4)
    const offset=start+gap/2
    start+=span
    return `<circle cx="64" cy="64" r="54" pathLength="100" stroke="${spendingColor(i)}" stroke-dasharray="${span-gap} ${100-span+gap}" stroke-dashoffset="${-offset}"><title>${esc(name)} · ${cash(n)} · ${share(n)}</title></circle>`
  }).join('')
  const keys=shown.map(([name,n],i)=>{
    const key=esc(name),label=`${key}, ${cash(n)}, ${share(n)}`
    return btn('category',`<i style="background:${spendingColor(i)}"></i><span>${key}</span><small>${share(n)}</small><b>${cash(n)}</b>`,
      'spendKey',`aria-label="${label}" title="${label}" data-cat="${key}" data-when="${annual?'year':'month'}"`)
  }).join('')
  const scope=all.length>limit?`<small class="spendCount">Top ${limit} of ${all.length} categories</small>`:''
  const value=cash(total),size=all.length<=2?92:all.length===3?104:all.length===4?115:122
  const widest=Math.max(...shown.map(([,n])=>cash(n).length))
  return `<section class="card donut spending">${head}
    <div class="spendLayout" style="--diameter:${size}px;--sum-ch:${value.length};--amount-ch:${widest}">
      <button type="button" class="spendRing${value.length>13?' longSum':''}" data-do="categories" aria-label="Spent ${value}. See all categories">
        <svg viewBox="0 0 128 128" aria-hidden="true"><g fill="none" stroke-width="13" transform="rotate(-90 64 64)">${arcs}</g></svg>
        <span><small>Spent</small><strong>${value}</strong></span>
      </button>
      <div class="spendList">${scope}${keys}</div>
    </div>
  </section>`
}
