'use client';
import {useEffect,useRef,useState} from 'react';

type InstallEvent = Event & {prompt:()=>Promise<unknown>};

export function useInstall(){
 const prompt=useRef<InstallEvent|null>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const [visible,setVisible]=useState(false);
 const [device,setDevice]=useState('desktop');
 useEffect(()=>{
  const mode=window.matchMedia('(display-mode: standalone)');
  const update=()=>setVisible(!mode.matches && !(navigator as Navigator & {standalone?:boolean}).standalone);
  const available=(event:Event)=>{
   event.preventDefault();
   prompt.current=event as InstallEvent;
   update();
  };
  const installed=()=>{prompt.current=null;setVisible(false)};
  const apple=/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  setDevice(apple?'apple':/Android/.test(navigator.userAgent)?'android':'desktop');
  update();
  mode.addEventListener('change',update);
  window.addEventListener('beforeinstallprompt',available);
  window.addEventListener('appinstalled',installed);
  if('serviceWorker' in navigator){
   navigator.serviceWorker.register('/my-icsh-sw.js',{scope:'/my-icsh',updateViaCache:'none'})
    .catch(error=>console.warn('My ICSH offline page unavailable',error));
  }
  return ()=>{
   mode.removeEventListener('change',update);
   window.removeEventListener('beforeinstallprompt',available);
   window.removeEventListener('appinstalled',installed);
  };
 },[]);
 async function install(){
  const event=prompt.current;
  prompt.current=null;
  if(event){
   try{await event.prompt();return}catch{/* Show manual steps when prompting fails. */}
  }
  dialog.current?.showModal();
 }
 if(!visible)return null;
 return <>
  <button type="button" className="mi-install" onClick={install}>Install app</button>
  <dialog ref={dialog} aria-labelledby="mi-title" className="mi-help">
   <img src="/my-icsh/180.png" alt="" width="72" height="72"/>
   <h2 id="mi-title">Install My ICSH</h2>
   {device==='apple'?<p>Open this page in Safari. Tap <b>Share</b> (you may need to tap the menu first), then <b>Add to Home Screen</b>. Turn on <b>Open as Web App</b> if shown and tap <b>Add</b>.</p>
    :device==='android'?<p>Open this page in Chrome. Tap <b>⋮</b>, then <b>Add to Home screen</b> and choose <b>Install</b> if prompted.</p>
    :<p>In Chrome or Edge, look for the install icon in the address bar or the install option in the browser menu. For your phone, open <b>icsh.org.uk/my-icsh</b> in Safari on iPhone or Chrome on Android.</p>}
   <p>Open My ICSH from your home screen. You may need to sign in again. Your QR code needs an internet connection.</p>
   <button type="button" className="mi-install" onClick={()=>dialog.current?.close()}>Close</button>
  </dialog>
 </>;
}
