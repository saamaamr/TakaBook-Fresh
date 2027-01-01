let db,doc,state,ym,filters,editor,pendingImport,toastTimer,view='Overview',range=6,page=0,ascending=false
let pushing=false,writing=false,refreshing=false,review=null,syncTimer,installPrompt,readyOffline=false
let status='Connecting',lastCheck=0,retryDelay=1000
const allFilters=()=>({q:'',type:'',acc:'',cat:'',when:'month'})
const sortRows=s=>s.rows.sort((a,b)=>(b.d+b.time).localeCompare(a.d+a.time))
const latest=()=>state.rows[0]?.d.slice(0,7)||today().slice(0,7)
const channel='BroadcastChannel' in window?new BroadcastChannel('takabook-books'):null
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e})
window.addEventListener('appinstalled',()=>{installPrompt=null;toast('TakaBook installed')})
function openCache(){
  return new Promise((resolve,reject)=>{
    const q=indexedDB.open('takabook-offline',1)
    q.onupgradeneeded=()=>q.result.createObjectStore('data')
    q.onerror=()=>reject(q.error)
    q.onsuccess=()=>resolve(q.result)
  })
}
function readCache(){
  return new Promise((resolve,reject)=>{
    const q=db.transaction('data').objectStore('data').get('current')
    q.onsuccess=()=>resolve(q.result)
    q.onerror=()=>reject(q.error)
  })
}
// Only replace a version this tab actually read. Keep pending work across restarts.
function writeCache(value,stamp=doc?.stamp){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('data','readwrite'),store=tx.objectStore('data'),q=store.get('current')
    let stale=false
    q.onsuccess=()=>{
      if(q.result?.stamp!==stamp){stale=true;tx.abort();return}
      if(value){
        value.stamp=crypto.randomUUID()
        store.put(value,'current')
      }else store.delete('current')
    }
    tx.oncomplete=()=>{channel?.postMessage('changed');resolve(value)}
    tx.onabort=()=>reject(stale?Error('Another tab just saved a change. Close this form and try again.'):tx.error)
  })
}
function statusTone(s){
  return s==='Synced'?'ok':s==='Syncing'||s==='Connecting'?'busy':'warn'
}
function statusContent(s){
  return icon({ok:'CircleCheck',busy:'RefreshCcw',warn:'CircleAlert'}[statusTone(s)],16)+esc(s)
}
function setStatus(s){
  status=s
  document.querySelectorAll('[data-status]').forEach(el=>{
    el.innerHTML=statusContent(s)
    el.dataset.status=statusTone(s)
  })
  const t=$('#lastCheck')
  if(t)t.textContent=checkTime()
}
function checkTime(){
  const time=lastCheck||doc.at
  return time?'Last checked '+new Date(time).toLocaleString():'Waiting for the first sync'
}
function connectionError(text,code){return Object.assign(Error(text),{code})}
async function requestBook(current,save=false){
  if(!navigator.onLine)throw connectionError('Offline',0)
  const opts={cache:'no-store',redirect:'manual',credentials:'same-origin',headers:{'X-TakaBook-Currency':'1'},signal:AbortSignal.timeout(15000)}
  if(current)opts.headers['X-Book']=current.owner
  if(save){
    opts.method='PUT'
    opts.headers['Content-Type']='application/json'
    opts.body=JSON.stringify({rev:current.rev,book:current.book})
  }
  const response=await fetch('/api/book?rev='+(current?.rev??-1),opts)
  if(response.type==='opaqueredirect'||[401,403].includes(response.status))throw connectionError('Sign in again',401)
  if(!response.ok)throw connectionError(response.status===413?'Storage limit':response.status===422?'Check backup':'Sync delayed',response.status)
  if(!response.headers.get('content-type')?.includes('application/json'))throw connectionError('Sign in again',401)
  const packet=await response.json()
  if(!packet.owner||!Number.isSafeInteger(packet.rev)||packet.rev<0)throw Error('Invalid response')
  if(packet.book)check(packet.book)
  return packet
}
function queueSync(ms=120){
  clearTimeout(syncTimer)
  syncTimer=setTimeout(syncNow,ms)
}
function adopt(value,redraw=false){
  const wasEmpty=state&&!state.rows.length
  doc=value
  state=check(value.book)
  sortRows(state)
  review=null
  if(wasEmpty&&state.rows.length)ym=latest()
  if(redraw&&ym)render()
}
async function refreshTab(){
  if(!doc||modal.open||writing||pushing||refreshing)return
  refreshing=true
  try{
    const v=await readCache()
    if(!v||doc.owner!==v.owner){location.reload();return}
    if(v.stamp!==doc.stamp){adopt(v,true);setStatus(v.base?'Pending':'Synced');queueSync()}
  }finally{refreshing=false}
}
if(channel)channel.onmessage=refreshTab
function mayRefresh(){return !modal.open&&!document.body.classList.contains('drawer')&&!document.activeElement?.matches('input,textarea,select')}
async function persist(fn,msg,{keepOpen=false}={}){
  if(!doc||writing||refreshing)return warn('Please try again in a moment.')
  if(review)return warn('Review the sync conflict before saving another change.')
  writing=true
  try{
    const book=structuredClone(state)
    fn(book);check(book);sortRows(book)
    const value={...doc,book,base:doc.base||state}
    adopt(await writeCache(value))
    if(!keepOpen)modal.close()
    toast(msg)
    setStatus(navigator.onLine?'Pending':'Offline · pending')
    queueSync(10)
    return true
  }catch(e){
    warn(e.name==='QuotaExceededError'?'Device storage is full. Back up before adding entries.':e.message)
    return false
  }finally{writing=false}
}
async function syncNow(){
  if(!doc||review||pushing||writing||refreshing)return
  if(!navigator.onLine){setStatus(doc.base?'Offline · pending':'Offline');return}
  pushing=true
  const start=doc
  if(start.base||status!=='Synced')setStatus('Syncing')
  try{
    const cached=await readCache()
    if(!cached||cached.owner!==start.owner){location.reload();return}
    if(cached.stamp!==start.stamp){
      if(mayRefresh()&&!writing){adopt(cached,true);queueSync()}
      else setStatus('Changes in another tab')
      return
    }
    let remote,uploaded=false
    if(start.base){
      try{remote=await requestBook(start,true);uploaded=true}
      catch(e){if(e.code!==409)throw e}
    }
    if(!remote)remote=await requestBook(start)
    if(remote.owner!==start.owner){setStatus('Account changed');return}
    if(doc!==start||writing){queueSync();return}
    lastCheck=Date.now();retryDelay=1000
    if(!uploaded&&remote.rev===start.rev){setStatus(start.base?'Pending':'Synced');return}
    if(!uploaded&&!mayRefresh()){setStatus('Update waiting');return}
    let next={owner:start.owner,rev:remote.rev,book:uploaded?start.book:remote.book,at:lastCheck}
    if(!next.book||remote.rev<start.rev)throw Error('Missing remote state')
    if(start.base&&!uploaded){
      const result=mergeBooks(start.base,start.book,remote.book)
      if(result.conflicts.length){
        review={...result,remote}
        setStatus('Review changes')
        reviewDialog()
        return
      }
      next.book=result.merged
      if(!same(result.merged,remote.book))next.base=remote.book
    }
    refreshing=true
    adopt(await writeCache(next),!uploaded)
    setStatus(doc.base?'Pending':'Synced')
    if(doc.base)queueSync(0)
  }catch(e){
    setStatus(e.code?e.message:doc.base?'Saved locally':'Sync delayed')
    if(doc.base&&navigator.onLine&&(!e.code||e.code>=500)){
      queueSync(retryDelay)
      retryDelay=Math.min(12000,retryDelay*2)
    }
  }finally{
    pushing=false;refreshing=false
    if(doc!==start&&doc?.base&&!review)queueSync(100)
  }
}
function bootError(msg,canExport=false){
  $('#app').innerHTML=`<div class="startup">${mark}<h1>TakaBook</h1><p>${esc(msg)}</p>${btn('reload','Try again','btn primary')}${canExport?btn('localCopy','Download the pending backup','btn light'):''}</div>`
}
async function init(){
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js')
    .then(()=>navigator.serviceWorker.ready).then(()=>{readyOffline=true}).catch(()=>{})
  let cached
  try{
    db=await openCache()
    cached=await readCache()
    if(cached)check(cached.book)
  }catch{return bootError('Cannot open your saved ledger. Allow site storage and reopen this page.')}
  let remote
  try{remote=await requestBook(cached)}
  catch(e){
    if(e.code===401)return bootError('Your session has expired. Reopen TakaBook to sign in.')
    return bootError('Connect to the internet to verify your account and open this ledger.')
  }
  if(cached&&remote&&cached.owner!==remote.owner&&cached.base)
    return bootError('There are pending changes for another account. Sign in with the original account to sync them.')
  try{
    if(remote&&(!cached||cached.owner!==remote.owner||(!cached.base&&remote.rev>cached.rev))){
      if(!remote.book)throw Error()
      adopt(await writeCache({...remote,at:Date.now()},cached?.stamp))
    }else adopt(cached)
  }catch{return bootError('Could not save the offline copy. Close other tabs and try again.')}
  ym=latest();filters=allFilters()
  lastCheck=remote?Date.now():0
  status=remote?doc.base?'Pending':'Synced':doc.base?'Offline · pending':'Offline'
  render()
  if(!needsStarter())launchShortcut()
  if(doc.base)queueSync()
  modal.addEventListener('close',()=>{if(!modal.open){refreshTab();queueSync(300)}})
  window.addEventListener('online',()=>queueSync(350))
  window.addEventListener('offline',()=>setStatus(doc.base?'Offline · pending':'Offline'))
  window.addEventListener('focus',()=>queueSync())
  document.addEventListener('visibilitychange',()=>{if(!document.hidden||doc.base)queueSync(20)})
  setInterval(()=>{if(!document.hidden)syncNow()},12000)
}
function launchShortcut(){
  const add=new URLSearchParams(location.search).get('add')
  if(['expense','income','transfer'].includes(add)){history.replaceState({},'','/');startEntry(null,'add',add)}
}
function reviewDialog(){
  if(!review)return devices()
  const format=x=>x==null?'Removed':x.d?`${dateLabel(x.d)} · ${desc(x)} · ${cash(x.cents)} · ${x.note||''}`:x.ym?`${x.ym} · ${x.cat||'Monthly limit'} · ${cash(x.cents)}`:x.name?`${x.name} · ${cash(x.opening)}`:typeof x==='string'?x:'Saved shortcuts'
  const details=review.currencyConflict?`This device uses ${activeCurrency()} and your online ledger uses ${currencyCode(review.remote.book)}. They cannot be combined. Back up your local copy before keeping the online ledger.`:
    review.whole?'Linked account edits cannot be combined safely. Choose which entire ledger to keep.':'Choose which version to keep for the differences below. Other changes will be combined.'
  popup('Review sync changes',`<p>${details} Save both copies first if you need them.</p>
    ${review.conflicts.slice(0,8).map(({label,m,t})=>`<div class="diff"><b>${esc(kind(label))}</b>${review.whole?'':`<p>This device · ${esc(format(m))}</p><p>Online · ${esc(format(t))}</p>`}</div>`).join('')}
    ${review.conflicts.length>8?`<p>And ${review.conflicts.length-8} more differences. This choice applies to all.</p>`:''}
    <div class="flex">${btn('snapshot','Back up device','link')}${btn('remoteCopy','Back up online','link')}</div>
    <div class="modalFoot">${btn('resolveRemote','Keep online',review.currencyConflict?'btn primary':'btn light')}${review.currencyConflict?'':btn('resolveLocal','Keep this device','btn primary')}</div>`)
}
async function resolveConflict(prefer){
  if(!review||writing||(review.currencyConflict&&prefer!=='theirs'))return
  writing=true
  try{
    const {remote}=review
    const {merged}=mergeBooks(doc.base,state,remote.book,prefer)
    const value={...remote,book:merged,at:Date.now()}
    if(!same(remote.book,merged))value.base=remote.book
    adopt(await writeCache(value),true)
    modal.close();setStatus(doc.base?'Pending':'Synced');queueSync()
  }catch(e){warn(e.message)}finally{writing=false}
}
async function phoneAction(op){
  if(doc.base||review||writing||pushing)return warn('Finish syncing this device before pairing.')
  if(op==='revoke'&&!confirm('Disconnect all paired Android phones? Local copies on those phones will remain.'))return
  const out=$('#phoneCode')
  if(!out)return
  out.textContent=op==='pair'?'Creating your code…':'Disconnecting phones…'
  try{
    const r=await fetch('/api/'+op,{method:'POST',credentials:'same-origin',redirect:'error',headers:{'Content-Type':'application/json','X-Book':doc.owner},body:'{}'})
    if(!r.ok)throw Error()
    const data=await r.json()
    if(op==='revoke'){out.textContent='All Android phones disconnected.';return}
    if(!/^[0-9A-F]{16}$/.test(data.code))throw Error()
    const code=document.createElement('strong')
    code.textContent=data.code.match(/.{4}/g).join(' ')
    out.replaceChildren(code,document.createElement('br'),'Use once within 10 minutes. Keep this code private.')
    setTimeout(()=>{if(out.contains(code))out.textContent='Code expired. Select Pair Android for another.'},600000)
  }catch{out.textContent='Unable to connect. Check your sign-in and try again.'}
}

function devices(){
  document.body.classList.remove('drawer')
  if(review)return reviewDialog()
  const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone
  popup('Sync & devices',`<div class="deviceIntro">${mark}<div><h3>TakaBook</h3><small id="lastCheck">${esc(checkTime())}</small></div>${statusPill(false)}</div>
  <p>Use the same account on your computers. TakaBook checks for changes every 12 seconds while open and after each save.</p>
  <p>${doc.base?'This device has changes waiting to sync. Reopen it online before clearing site data.':'Use a trusted browser. Remove the local copy before switching accounts.'}</p>
  <div class="flex">${btn('retry',icon('RefreshCcw',16)+'Sync now','btn light')}${btn('backup','Data & backup','link')}</div>
  <hr><h3>TakaBook Fresh for Android</h3>
  <p>Tap <strong>Sign in with Google</strong> in the app and choose the account you use here. Existing connections keep syncing.</p>
  <!-- ANDROID_START -->
  <a class="btn light apkDownload" href="/TakaBook-Fresh.apk" download>${icon('Download',17)} Download Fresh for Android</a>
  <small>Version __FRESH_VERSION__ · Android 8.0 or later</small>
  <p>On your phone, go to <strong>More → Check for updates</strong> to update your installed app.</p>
  <!-- ANDROID_END -->
  <p>Can’t use Google on your phone? Select <strong>Use a pairing code instead</strong> in the app, then create a code here.</p>
  <div class="flex">${btn('pair','Pair Android','btn light')}${btn('revoke','Disconnect phones','link')}</div>
  <p id="phoneCode" role="status"></p>
  <hr><h3>${installed?'Web app installed':'Install the web app'}</h3>
  <p>On Android, open this address in Chrome. In the ⋮ menu, choose Install and create shortcut or Add to Home screen, then Install. On iPhone, use Share in Safari and choose Add to Home Screen.</p>
  <div class="address">${esc(location.origin)}</div>
  <div class="flex">${!installed?btn('install',icon('Smartphone',17)+'Install web app','btn primary'):''}${btn('copyAddress',icon('Copy',15)+'Copy link','link')}</div>
  <small>${readyOffline?'App files ready for offline use.':'Keep this page open online until the offline files are ready.'}</small>
  <hr>${btn('forget','Sign out and remove offline copy','link')}`)
}
async function installApp(){
  if(!installPrompt)return warn('Use the browser menu to install. If you opened this inside another app, copy the link into Chrome.')
  const prompt=installPrompt
  installPrompt=null
  await prompt.prompt()
}
async function clearDevice(){
  if(doc.base||review||writing||pushing||refreshing)return warn('Finish syncing before removing the offline copy.')
  writing=true
  try{
    const r=await fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
    if(!r.ok)throw Error('Sign-out failed. Reconnect and try again.')
    await writeCache(null)
    doc=null
    location.replace('/')
  }catch(e){writing=false;warn(e.message)}
}
function statusPill(interactive=true){
  const content=`<span data-status="${statusTone(status)}" aria-live="polite">${statusContent(status)}</span>`
  return interactive?btn('devices',content,'status','title="Sync and install TakaBook"'):content
}
