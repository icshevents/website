'use client';
import {useCallback,useEffect,useRef,useState} from 'react';

type Card={name:string;memberId:string|null;type:string|null;status:string;expiry:string|null;qr:string|null};
async function post(action:string,fields:Record<string,string>={}){
 const res=await fetch('/api/my-icsh',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields})});
 const data=await res.json().catch(()=>null);
 if(!res.ok||!data)throw Error(data?.error||'Please try again shortly.');
 return data;
}
export default function MemberApp(){
 const [member,setMember]=useState<Card|null>(null),[stage,setStage]=useState<'load'|'email'|'code'|'retry'>('load');
 const [email,setEmail]=useState(''),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 const active=useRef(false);
 const run=useCallback(async(action:string,fields:Record<string,string>={})=>{
  if(active.current)return;
  active.current=true;setBusy(true);setError('');
  try{
   const data=await post(action,fields);
   if(action==='start'){setCode('');setStage('code');return;}
   if(action==='logout'){setMember(null);setCode('');setEmail('');setStage('email');return;}
   let result=data;
   if(action==='verify'){setCode('');setEmail('');setStage('load');result=await post('card');}
   setMember(result.member);setStage('email');
  }catch(e){
   if(action==='card'||action==='logout'){setMember(null);setStage('retry');}
   if(action==='verify')setStage(last=>last==='load'?'retry':last);
   setError(e instanceof Error?e.message:'Please try again.');
  }finally{active.current=false;setBusy(false);}
 },[]);
 useEffect(()=>{
  void run('card');
  function restored(e:PageTransitionEvent){if(e.persisted)location.reload();}
  window.addEventListener('pageshow',restored);return()=>window.removeEventListener('pageshow',restored);
 },[run]);
 useEffect(()=>{
  if(!member)return;
  const check=()=>{if(!document.hidden&&member.qr){
   const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London'}).format(new Date());
   if(now!==day)void run('card');
  }};
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London'}).format(new Date());
  const id=setInterval(check,30000);
  document.addEventListener('visibilitychange',check);
  return()=>{clearInterval(id);document.removeEventListener('visibilitychange',check);};
 },[member,run]);
 const verify=stage==='code';
 return <div className="myicsh">
  <div className="mi-head"><h1>My ICSH</h1>{(member||stage==='retry')&&<button disabled={busy} onClick={()=>void run('logout')}>Sign out</button>}</div>
  {error&&<p role="alert">{error}</p>}
  {member?<><div className="mi-card">
   <div className="mi-head"><img src="/assets/icsh-logo.webp" width="60" height="60" alt="ICSH"/><strong>{member.status}</strong></div>
   <h2>{member.name}</h2><span>{member.type||'ICSH membership'}</span>
   <dl><div><dt>Membership ID</dt><dd>{member.memberId||'Not assigned'}</dd></div><div><dt>Expiry date</dt><dd>{member.expiry?new Date(member.expiry+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/London'}):'Unavailable'}</dd></div></dl>
  </div>
  {member.qr?<div className="mi-panel">
   <h2>Event check-in</h2>
   <button className="mi-qr" aria-label="Enlarge event QR code" onClick={()=>dialog.current?.showModal()}><img src={member.qr} alt="Event QR code"/></button>
   <p>Tap to enlarge. Show this private code at the door for confirmed bookings made with your membership email.</p>
   <p>Valid today only, UK time. Booked with a different email? Show your booking confirmation instead.</p>
   <dialog ref={dialog}><img src={member.qr} alt="Your event entry QR"/><button onClick={()=>dialog.current?.close()}>Close</button></dialog>
  </div>:<div className="mi-panel"><h2>Membership card unavailable</h2><p>Only active members can display a QR code. For an existing booking, show your confirmation to the organiser.</p></div>}
  <div className="mi-actions"><a href="/events">Upcoming events</a><a href="/membership?category=renewal#join">Renew membership</a><button disabled={busy} onClick={()=>void run('card')}>{busy?'Checking…':'Refresh card'}</button><a href="/contact">Contact ICSH</a></div>
  </>:stage==='load'?<p role="status">Checking your session…</p>:stage==='retry'?<button disabled={busy} onClick={()=>void run('card')}>Retry membership check</button>:
  <div className="mi-panel">
   <div className="mi-icon"><img src="/assets/icsh-logo.webp" width="76" height="76" alt=""/></div>
   <h2>{verify?'Check your email':'Member sign-in'}</h2>
   <p>{verify?'If '+email+' matches a unique ICSH record, we’ll email you a six-digit code. Check Spam or Junk too.':'Sign in with your registered email to see your membership card and event QR code.'}</p>
   <form onSubmit={e=>{e.preventDefault();void (verify?run('verify',{code}):run('start',{email}));}}>
    {verify?<label>Six-digit code<input key="code" type="text" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label>:
    <label>Membership email<input key="email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required maxLength={254} placeholder="you@example.org"/></label>}
    <button className="mi-submit" disabled={busy}>{busy?'Please wait…':verify?'Sign in':'Email me a code'}</button>
   </form>
   {verify?<><p>Use the latest code in this browser within 10 minutes. Never share it.</p><button disabled={busy} onClick={()=>void run('start',{email})}>Resend code</button> <button disabled={busy} onClick={()=>{setStage('email');setError('');setCode('');}}>Change email</button></>:<p>You’ll stay signed in for seven days. Sign out on shared devices.</p>}
   <hr/><a href="/membership#join">Join or renew</a> · <a href="/contact">Get help</a>
  </div>}
 </div>;
}
