'use client';
import {createElement,useRef,useState} from 'react';
import icons from './icons.json';
import type {Card} from './MemberApp';

export type CalendarEvent={id:string;slug:string;title:string;date:string;end:string;venue:string;address?:string;image:string};
export type Ticket={event:string;places:number;bookedAt:string|null};
type SymbolName=keyof typeof icons;
function Icon({name}:{name:SymbolName}){
 return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
  {icons[name].map(([tag,props],key)=>createElement(String(tag),{...Object(props),key}))}
 </svg>;
}
const tabs=['Home','Membership','Events','Benefits','More'] as const;
const symbols:SymbolName[]=['House','IdCard','CalendarDays','Gift','Menu'];
const renew='/membership?category=renewal#join';
const date=(iso:string,opts:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',...opts}).format(new Date(iso));
const time=(iso:string)=>date(iso,{hour:'2-digit',minute:'2-digit'});
function EventTile({event:e}:{event:CalendarEvent}){
 const art=/iftari/i.test(e.title)?'/my-icsh/iftari.svg':/winter lunch/i.test(e.title)?'/my-icsh/winter.svg':e.image;
 return <a className="md-event" href={'/events/'+e.slug}>
  <div className="md-art">{art&&<img src={art} alt=""/>}<span><b>{date(e.date,{day:'numeric'})}</b>{date(e.date,{month:'short'})}</span></div>
  <div className="md-description"><h3>{e.title}</h3>
   <div><Icon name="Clock"/>{date(e.date,{weekday:'long'})}, {time(e.date)} – {time(e.end)}</div>
   <div><Icon name="MapPin"/>{e.venue}</div>
  </div></a>;
}
export default function Dashboard({member:m,events,busy,refresh,logout,install}:{install?:React.ReactNode;member:Card;events:CalendarEvent[]|null;busy:boolean;refresh:()=>void;logout:()=>void}){
 const [page,setPage]=useState<string>('Home');
 const dialog=useRef<HTMLDialogElement>(null);
 const names=m.name.trim().split(/\s+/);
 const initials=[names[0],...(names.length>1?names.slice(-1):[])].map(n=>n[0]).join('').toUpperCase();
 function go(p:string){setPage(p);window.scrollTo(0,0);}
 const tickets=m.tickets?.filter(t=>events?.some(e=>e.id===t.event));
 const home=page==='Home';
 const showCode=()=>dialog.current?.showModal();
 return <div className="md-app">
  <div className="md-top"><div className="md-row md-wrap">
   <button className="md-brand" onClick={()=>go('Home')}><img alt="" width="62" height="62" src="/assets/icsh-logo.webp"/><span>My ICSH<small>Society of Harrow – Est. 1976</small></span></button>
   <div className="md-row"><button aria-label="Notifications" onClick={()=>go('Notifications')}><Icon name="Bell"/></button><button className="md-avatar" aria-label="My profile" onClick={()=>go('More')}>{initials}</button></div>
  </div></div>
  <div className="md-wrap md-body">
   {(home||page==="More")&&<div className="mi-place">{install}</div>}
   <h1>{home?'Welcome back, '+names[0]:page}</h1>
   {(home||page==='Membership')&&<>
    <div className="md-card">
     <div className="md-row"><div className="md-label"><img src="/assets/icsh-logo.webp" width="54" height="54" alt=""/>ICSH MEMBERSHIP</div><span className="md-status">{m.status}</span></div>
     <div className="md-row"><div className="md-owner"><h2>{m.name}</h2>{m.type?m.type.replace(/ membership$/i,'')+' member':'ICSH member'}
      <div className="md-data"><div><small>Member ID</small>{m.memberId||'Not assigned'}</div><div><small>Expires</small>{m.expiry?date(m.expiry,{day:'numeric',month:'short',year:'numeric'}):'Unavailable'}</div></div></div>
      {m.qr&&<button className="md-qr" aria-label="Enlarge event QR code" onClick={showCode}><img src={m.qr} alt="Event QR code"/></button>}
     </div>
    </div>
    {!m.qr&&<p>Only active members can show a QR. For existing bookings, show your booking confirmation.</p>}
    {!home&&<div className="md-panel"><h2>Event check-in</h2><p>Use your code for confirmed bookings made with your membership email. It refreshes daily at midnight UK time.</p>
     {m.qr&&<button onClick={showCode}><Icon name="QrCode"/>Show QR code</button>}
     <button disabled={busy} onClick={refresh}><Icon name="RefreshCw"/>Refresh card</button><a href={renew}>Renew membership</a></div>}
   </>}
   {home&&<div className="md-actions">
    <a href={renew}><span><Icon name="RefreshCw"/></span>Renew</a>
    <button onClick={()=>go('My tickets')}><span><Icon name="Ticket"/></span>My tickets</button>
    <a href="/contact"><span><Icon name="MessageCircle"/></span>Contact ICSH</a>
    <a href="/donate"><span><Icon name="Heart"/></span>Donate</a>
   </div>}
   {(home||page==='Events')&&<>
    <div className="md-row md-heading"><h2>Upcoming events</h2>{home?<button onClick={()=>go('Events')}>View all</button>:<button onClick={()=>go('My tickets')}>My tickets</button>}</div>
    <div className="md-list">{events?.slice(0,home?2:undefined).map(e=><EventTile event={e} key={e.id}/>)}</div>
    {!events?.length&&<p>{events?'No upcoming events are listed.':'The event list is temporarily unavailable.'}</p>}
    {(!home||!events?.length)&&<a className="md-link" href="/events">Explore events and services</a>}
   </>}
   {page==='My tickets'&&<div className="md-tickets">
    {!events||!m.tickets?<p>Tickets are temporarily unavailable. Please use your booking confirmation.</p>:!tickets?.length?<p>No confirmed upcoming tickets were found for this membership email.</p>:events.map(e=>
     tickets.filter(t=>t.event===e.id).map((ticket,index)=><article className="md-panel md-ticket" key={e.id+':'+index}>
      <h2>{e.title}</h2>
      <dl>
       <div><dt><Icon name="CalendarDays"/>Date</dt><dd>{date(e.date,{dateStyle:'full'})}</dd></div>
       <div><dt><Icon name="Clock"/>Time</dt><dd>{time(e.date)} – {time(e.end)}</dd></div>
       <div><dt><Icon name="UserRound"/>Guests</dt><dd>{ticket.places}</dd></div>
       <div><dt><Icon name="MapPin"/>Address</dt><dd>{e.venue}{e.address&&e.address!==e.venue&&<><br/>{e.address}</>}</dd></div>
      </dl>
      <div className="md-booked">Booked on {ticket.bookedAt?date(ticket.bookedAt,{dateStyle:'long'}):'– see booking confirmation'}</div>
     </article>))}
    <div className="md-panel">
     {!!tickets?.length&&m.qr&&<button onClick={showCode}><Icon name="QrCode"/>Show entry QR</button>}
     <p>Booked with another email? Use the confirmation for that booking.</p><button onClick={()=>go('Events')}>Browse events</button>
    </div>
   </div>}
   {page==='Benefits'&&<div className="md-panel"><h2>Member prices</h2><p>Use your registered email when booking eligible events to access member rates.</p><button onClick={()=>go('Events')}>Browse events</button><a href="/affiliate-programme">Member referral programme</a></div>}
   {page==='Notifications'&&<div className="md-panel"><p>{m.status==='Active'?'Your membership is active.':'Check your membership status before booking.'}</p><button onClick={()=>go('Membership')}>View membership</button>{!!tickets?.length&&<button onClick={()=>go('My tickets')}>Upcoming bookings ({tickets.length})</button>}</div>}
   {page==='More'&&<div className="md-panel"><h2>{m.name}</h2><button onClick={()=>go('Membership')}><Icon name="UserRound"/>My membership</button><button onClick={()=>go('My tickets')}><Icon name="Ticket"/>My tickets</button><a href="/contact">Contact ICSH</a><a href="/donate">Donate</a><a href="/">ICSH website</a><button disabled={busy} onClick={logout}>Sign out</button></div>}
   {m.qr&&<dialog ref={dialog} aria-label="Event check-in"><h2>Event check-in</h2><img src={m.qr} alt="Your event entry QR"/><p>Show this private code at the door for confirmed bookings using your membership email. Valid today only, UK time.</p><button onClick={()=>dialog.current?.close()}>Close</button></dialog>}
  </div>
  <div className="md-foot"><nav className="md-wrap" aria-label="My ICSH">{tabs.map((tab,i)=><button key={tab} aria-current={tab===page||(tab==='Events'&&page==='My tickets')?'page':undefined} onClick={()=>go(tab)}><Icon name={symbols[i]}/>{tab}</button>)}</nav></div>
 </div>;
}
