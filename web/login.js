'use strict'
// Set up the callback before Google scans the button. Neither mode sends
// Google a full-page OAuth redirect or accepts a return URL from a link.
const options=document.getElementById('g_id_onload')
const alternate=document.getElementById('switch')
const message=document.getElementById('loginStatus')
const destination='/'
const popup=new URLSearchParams(location.search).get('signin')==='popup'
if(popup)options.setAttribute('data-use_fedcm_for_button','false')
alternate.href=popup?destination:destination+'?signin=popup'
alternate.textContent=popup?'Use the standard Google button':'Try Google sign-in in a pop-up'
alternate.hidden=false

let waiting=false
window.openLedger=async({credential})=>{
  if(waiting||!credential)return
  waiting=true
  message.textContent='Opening your ledger…'
  try{
    const response=await fetch('/auth/google',{
      method:'POST',credentials:'same-origin',redirect:'error',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({credential})
    })
    if(!response.ok)throw Error()
    location.replace(destination)
  }catch{
    waiting=false
    message.textContent='Sign-in could not finish. Open this page in Chrome, allow cookies and reload to try again.'
  }
}
window.addEventListener('load',()=>{
  if(!window.google?.accounts?.id)message.textContent='Google sign-in could not load. Open this page in Chrome and reload.'
})
