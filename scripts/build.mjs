import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'

// --test generates a web-only bundle. It never reads or stages any APK.
const options=process.argv.slice(2)
if(options.length>1||(options.length===1&&options[0]!=='--test'))throw Error('Usage: node scripts/build.mjs [--test]')
const testing=options[0]==='--test'
const file='TakaBook-Fresh.apk'
const packageName='app.takabook.fresh'
const releases={fresh:null}
let apk
if(!testing){
  const {versionCode,versionName}=JSON.parse(fs.readFileSync('android/fresh-version.json','utf8'))
  if(!Number.isSafeInteger(versionCode)||versionCode<1||typeof versionName!=='string'||!/^\d+\.\d+\.\d+$/.test(versionName))
    throw Error('Invalid Android release version')
  const localAapt='android/build/toolbox/android/build-tools/35.0.0/aapt2'
  const aapt2=process.env.AAPT2||(fs.existsSync(localAapt)?localAapt:'aapt2')
  apk=fs.readFileSync(file)
  const sha256=createHash('sha256').update(apk).digest('hex')
  if(fs.readFileSync(file+'.sha256','utf8').trim()!==sha256+'  '+file)throw Error('Checksum mismatch for '+file)
  const badging=execFileSync(aapt2,['dump','badging',file],{encoding:'utf8',stdio:['ignore','pipe','inherit']})
  if(!badging.startsWith("package: name='"+packageName+"' versionCode='"+versionCode+"' versionName='"+versionName+"'")){
    throw Error('Rebuild TakaBook Fresh before publishing. Wrong package or version in '+file)
  }
  releases.fresh={packageName,versionCode,versionName,sha256,size:apk.length}
}
function releaseLinks(html){
  if(testing)return html.replace(/<!-- ANDROID_START -->[\s\S]*?<!-- ANDROID_END -->/g,'')
  return html.replaceAll('__FRESH_VERSION__',releases.fresh.versionName)
}
const read=path=>fs.readFileSync('web/'+path,'utf8')
// The browser and Worker validate the same codes that ship in Fresh for Android.
const currencies=JSON.parse(fs.readFileSync('android/res/raw/currencies.json','utf8'))
const legacy=read('ledger.js')+'\n;loadCurrencies('+JSON.stringify(currencies)+');'
// Ship the same offline suggestions as Fresh on Android. Keep them out of saved ledgers.
const household=JSON.parse(fs.readFileSync('android/res/raw/household.json','utf8'))
const international=JSON.parse(fs.readFileSync('android/res/raw/international.json','utf8'))
const starters=JSON.parse(fs.readFileSync('android/res/raw/starter_accounts.json','utf8'))
const assets={}
const add=(path,mime,data,binary=false)=>{assets['/'+path]=[mime,data,binary]}
add('','text/html; charset=utf-8',read('index.html'))
add('app.webmanifest','application/manifest+json',read('app.webmanifest'))
add('app.css','text/css; charset=utf-8',['app','mobile','dashboard','history','spending','daily','entry'].map(file=>read(file+'.css')).join('\n'))
add('app.js','application/javascript; charset=utf-8',[
  "'use strict'","const symbols="+read('icons.json')+",mark="+JSON.stringify(read('mark.svg')),
  legacy,'loadEntryDefaults('+[household,international,starters].map(x=>JSON.stringify(x)).join(',')+')',
  releaseLinks(read('sync.js')),read('features.js'),read('share.js'),read('saved.js'),
  read('spending.js'),read('daily.js'),read('app.js')
].join('\n;\n'))
const pdfFiles=['pdf-lib/LICENSE.md','@pdf-lib/standard-fonts/LICENSE.md','@pdf-lib/upng/LICENSE','pako/LICENSE','pdf-lib/node_modules/tslib/LICENSE.txt']
const notices=pdfFiles.map(file=>fs.readFileSync('node_modules/'+file,'utf8')).join('\n')
add('pdf-lib.min.js','application/javascript; charset=utf-8','/* '+notices+' */\n'+fs.readFileSync('node_modules/pdf-lib/dist/pdf-lib.min.js','utf8'))
add('LICENSES.txt','text/plain; charset=utf-8',read('LICENSES.txt')+'\n'+notices)
for(const path of ['icon-180.png','icon-192.png','icon-512.png','maskable.png','geist-latin.woff2'])
  add(path,path.endsWith('.png')?'image/png':'font/woff2',fs.readFileSync('web/'+path).toString('base64'),true)
const hash=createHash('sha256').update(JSON.stringify(assets)+read('sw.js')).digest('hex').slice(0,16)
add('sw.js','application/javascript',read('sw.js').replace('SHELL_VERSION',hash))
add('privacy','text/html; charset=utf-8',read('privacy.html'))
add('login.js','application/javascript; charset=utf-8',read('login.js'))
fs.mkdirSync('dist/downloads',{recursive:true})
if(!testing){
  const config=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8'))
  if(config.assets?.run_worker_first!==true||config.assets.directory!=='./dist/downloads'||config.assets.binding!=='DOWNLOADS')
    throw Error('Require Worker routing for Android downloads')
  if(fs.readdirSync('dist/downloads').some(entry=>entry!==file))throw Error('Unexpected download file')
  fs.writeFileSync('dist/downloads/'+file,apk,{mode:0o600})
}
const landing=releaseLinks(read('login.html'))
fs.writeFileSync('dist/assets.js','export const landing='+JSON.stringify(landing)+';\nexport const assets='+JSON.stringify(assets)+';\nexport const releases='+JSON.stringify(releases)+';\n')
fs.writeFileSync('dist/ledger.js',legacy+'\nexport {check,blankBook,totals,currencyCode};\n')
console.log('Built TakaBook Fresh',hash,testing?'(web tests only)':'')
