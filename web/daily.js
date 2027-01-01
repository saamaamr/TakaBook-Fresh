// The home calendar is independent of the selected reporting month.
// An empty selection follows the device's local day, including across midnight.
let selectedDay='',dayTimer
const dayLimits=['1900-01-01','9999-12-31']
function stepDay(date,delta){
  const d=new Date(date+'T00:00:00Z')
  d.setUTCDate(d.getUTCDate()+delta)
  return d.toISOString().slice(0,10)
}
function watchMidnight(){
  const midnight=new Date()
  midnight.setHours(24,0,0,0)
  clearTimeout(dayTimer)
  dayTimer=setTimeout(refreshDaily,Math.max(1,midnight-Date.now()+50))
}
function dailyContents(){
  const now=today(),date=selectedDay||now,current=date===now
  if(current)selectedDay=''
  const label=new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{
    weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'
  })
  const rows=periodRows(date).sort((a,b)=>(b.time||'').localeCompare(a.time||''))
  const arrow=(action,side,title,limit)=>`<button type="button" data-day-action="${action}" aria-label="${title} day" title="${title} day" ${date===limit?'disabled':''}>${icon('Chevron'+side,19)}</button>`
  watchMidnight()
  return `<div class="dailyHead" data-day-today="${now}">
    <h2 id="dailyTitle">${current?'Today’s entries':'Daily entries'}</h2>
    <div class="dailyNav" role="group" aria-label="Entry date">
      ${arrow('previous','Left','Previous',dayLimits[0])}
      <div class="dailyJump" title="Jump to date">
        ${icon('CalendarDays',17)}<time datetime="${date}">${label}</time>
        <input type="date" aria-label="Jump to date" data-day-action="jump" value="${date}" min="${dayLimits[0]}" max="${dayLimits[1]}">
      </div>
      ${arrow('next','Right','Next',dayLimits[1])}
    </div>
    <button type="button" class="link" data-day-action="${current?'history':'today'}">${current?'See all':'Today'}</button>
  </div>
  <div class="dailyNotice" role="status">${label} · ${rows.length} ${rows.length===1?'entry':'entries'}</div>
  ${rows.length?rowList(rows):`<p class="dailyEmpty">${current?'No entries today.':'No entries for this date.'}</p>`}`
}
function dailyEntries(){
  return `<section id="dailyEntries" class="card tx dailyEntries" aria-labelledby="dailyTitle">${dailyContents()}</section>`
}
function showDaily(date,action){
  const card=$('#dailyEntries')
  if(!card||!dateOK(date))return
  selectedDay=date
  card.innerHTML=dailyContents()
  if(action){
    const target=card.querySelector(`[data-day-action="${action}"]:enabled`)||card.querySelector('[data-day-action="jump"]')
    target.focus({preventScroll:true})
  }
}
function refreshDaily(){
  const head=$('#dailyEntries .dailyHead')
  if(!head)return
  if(head.dataset.dayToday!==today())showDaily(selectedDay||today(),document.activeElement?.dataset?.dayAction)
  else watchMidnight()
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDaily()})
window.addEventListener('pageshow',refreshDaily)
document.addEventListener('click',e=>{
  const control=e.target.closest('[data-day-action]')
  if(!control||control.disabled)return
  const action=control.dataset.dayAction
  if(action==='history')return go('Transactions',{when:'all'})
  if(action==='today')return showDaily(today(),'history')
  if(action==='jump'){
    // The visible date field remains usable in browsers without showPicker.
    try{control.showPicker?.()}catch{}
    return
  }
  showDaily(stepDay(selectedDay||today(),action==='previous'?-1:1),action)
})
document.addEventListener('change',e=>{
  if(e.target.dataset.dayAction!=='jump')return
  if(dateOK(e.target.value))showDaily(e.target.value,'jump')
  else e.target.value=selectedDay||today()
})
