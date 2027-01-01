// Generate a self-contained, offline demo from the test bundle. This file is
// never included in the Worker or app. Only fictional amounts are used here.
import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
execFileSync(process.execPath,['scripts/build.mjs','--test'],{stdio:'inherit'})
const {assets}=await import('../dist/assets.js')
mkdirSync('demo',{recursive:true})
function write(name,data){writeFileSync('demo/'+name,data)}
for(const file of ['geist-latin.woff2','icon-192.png','icon-180.png','pdf-lib.min.js']){
  const [,data,binary]=assets['/'+file]
  write(file,binary?Buffer.from(data,'base64'):data)
}
write('app.css',assets['/app.css'][1].replaceAll('url(/','url('))
write('index.html',assets['/'][1].replace(/<link rel="manifest"[^>]+>/,'')
  .replaceAll('="/','="').replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'; object-src 'none'">`))
function demo(){
  const screen=location.hash.slice(1)
  const setup=['setup','currency'].includes(screen)
  const book=blankBook()
  if(!setup){
    setupFresh(book,'international','USD')
    book.profile='Demo'
    book.accounts=book.accounts.filter(a=>a.name!=='Credit Card')
    for(const [i,balance] of [150,1200,500,75].entries())book.accounts[i].opening=balance*100
    function add(month,day,cat,sub,dollars,from='Bank',to=''){
      const d='2026-'+pad(month)+'-'+pad(day)
      const type=!from?'income':to?'transfer':'expense'
      book.rows.push({id:'demo-'+book.rows.length,d,time:pad(8+book.rows.length%12)+':30',
        type,cat,sub,cents:Math.round(dollars*100),from,to,note:'',source:''})
    }
    for(const [m,salary,spend] of [[1,3000,1950],[2,3400,2350],[3,3100,1840],[4,3800,2650],[5,3450,2410],[6,3700,0]]){
      add(m,1,'Salary','Monthly salary',salary,'','Bank')
      add(m,3,'Housing','Rent',1200)
      add(m,5,'Transfer','Monthly savings',600,'Bank','Savings')
      if(spend)add(m,15,'Groceries','Weekly shopping',spend-1200)
    }
    add(6,4,'Utilities','Electricity',145)
    add(6,5,'Groceries','Weekly shopping',164)
    add(6,6,'Transportation','Transit pass',115)
    add(6,9,'Food','Lunch',27,'Cash')
    add(6,10,'Transfer','Cash withdrawal',250,'Bank','Cash')
    add(6,11,'Groceries','Weekly shopping',172)
    add(6,12,'Freelance','Design work',420,'','Bank')
    add(6,13,'Food','Dinner',64,'Digital Wallet')
    add(6,15,'Entertainment','Cinema',38,'Cash')
    add(6,16,'Transportation','Train ticket',79)
    add(6,18,'Food','Coffee',5,'Digital Wallet')
    add(6,18,'Groceries','Fresh fruit',24,'Cash')
    add(6,18,'Food','Lunch',12,'Cash')
  }
  adopt({owner:'u:cf:example',book,rev:setup?0:1})
  ym='2026-06'
  selectedDay='2026-06-18'
  filters=allFilters()
  status='Demo'
  // A reload resets the sample. No account, IndexedDB or network is required.
  writeCache=async value=>({...value,base:undefined})
  setStatus=()=>{}
  queueSync=()=>{}
  devices=()=>toast('Offline demo. Changes reset on reload.')
  backup=devices
  clearDevice=devices
  render()
  if(screen==='currency')chooseCurrency()
  if(screen==='reports')go('Reports')
  if(screen==='entry')startEntry(state.rows[0],'edit','expense')
}
const app=assets['/app.js'][1]
if(!/\binit\(\)\s*$/.test(app))throw Error('Update the demo startup hook')
write('app.js',app.replace(/\binit\(\)\s*$/,'')+'\n;('+demo.toString()+')()\n')
console.log('Open demo/index.html in a browser. Use #setup, #currency, #entry or #reports for additional views.')
