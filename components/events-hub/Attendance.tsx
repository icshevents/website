'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
type Row={id:string;name:string;reference:string;places:number;arrived:number;last:string|null;matched:boolean};
type Props={event:string;api:(path:string,body?:unknown)=>Promise<{rows:Row[]}>};
function clock(date:string){return new Date(date).toLocaleTimeString('en-GB',{timeZone:'Europe/London'});}
function Scanner({read,fail}:{read:(code:string)=>void;fail:()=>void}){
 const ref=useRef<HTMLVideoElement>(null);
 useEffect(()=>{
  let stopped=false,stream:MediaStream|undefined,timer:number;
  const stop=()=>{stopped=true;clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());};
  async function start(){
   const {default:decode}=await import('jsqr');
   if(stopped)return;
   stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   if(stopped||!ref.current){stop();return;}
   const video=ref.current;video.srcObject=stream;await video.play();
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})!;
   function frame(){
    if(stopped)return;
    try{
     if(video.videoWidth&&video.readyState>=2){
      canvas.width=Math.min(800,video.videoWidth);canvas.height=Math.round(canvas.width*video.videoHeight/video.videoWidth);
      ctx.drawImage(video,0,0,canvas.width,canvas.height);
      const code=decode(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
      if(code){stop();read(code.data);return;}
     }
     timer=window.setTimeout(frame,200);
    }catch{stop();fail();}
   }
   frame();
  }
  void start().catch(()=>{if(!stopped){stop();fail();}});
  return stop;
 },[read,fail]);
 return <video muted playsInline ref={ref} style={{width:'100%',maxHeight:350,background:'#142e27'}}/>;
}
export default function Attendance({event,api}:Props){
 const [rows,setRows]=useState<Row[]>([]),[query,setQuery]=useState(''),[filter,setFilter]=useState('all');
 const [camera,setCamera]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [selected,select]=useState<Row|null>(null),[count,setCount]=useState(1),[busy,setBusy]=useState(false);
 const [updated,setUpdated]=useState(''),[matches,setMatches]=useState<string[]|null>(null);
 const sequence=useRef(0),pending=useRef(false);
 const load=useCallback(async(scan?:string,admit?:{id:string;expected:number;count:number})=>{
  if(pending.current)return;
  const turn=++sequence.current;
  if(scan||admit){pending.current=true;setBusy(true);select(null);setMessage('');setMatches(null);}
  try{
   const result=scan||admit?await api('attendance',{event,scan,admit}):await api('attendance?event='+event);
   if(turn!==sequence.current)return;
   setRows(result.rows);setUpdated(clock(new Date().toISOString()));setError('');
   if(scan){
    const found=result.rows.filter(r=>r.matched);
    setMatches(found.map(r=>r.id));setFilter('all');setQuery('');
    setMessage(!found.length?'No eligible match. Check the event, pass expiry, payment and refund status.':
     found.every(r=>r.arrived>=r.places)?'Already checked in. No further places available.':'Booking found. Check the name and confirm who is arriving.');
    if(found.length===1&&found[0].arrived<found[0].places){select(found[0]);setCount(1);}
   }
   if(admit){setMessage('Checked in '+admit.count+' for '+result.rows.find(r=>r.id===admit.id)?.name+'.');setQuery('');}
  }catch(e){
   if(turn===sequence.current){setError((e instanceof Error?e.message:'Refresh failed.')+' Check the latest totals before retrying.');select(null);}
  }finally{if(scan||admit){pending.current=false;setBusy(false);}}
 },[event,api]);
 useEffect(()=>{
  const refresh=()=>{if(!document.hidden)void load();};
  refresh();const t=setInterval(refresh,10000);document.addEventListener('visibilitychange',refresh);
  return ()=>{clearInterval(t);document.removeEventListener('visibilitychange',refresh);sequence.current++;};
 },[load]);
 const read=useCallback((code:string)=>{setCamera(false);if(/^(B1|M1\.\d{4}-\d\d-\d\d)\.[\w-]{43}$/.test(code))void load(code);
 else setMessage('Unrecognised QR. Use the private ICSH event pass or search manually.');},[load]);
 const fail=useCallback(()=>{setCamera(false);setMessage('Camera unavailable. Allow camera access or search by name or reference.');},[]);
 const booked=rows.reduce((s,r)=>s+r.places,0),arrived=rows.reduce((s,r)=>s+r.arrived,0);
 const visible=rows.filter(r=>(!matches||matches.includes(r.id))&&
  (filter==='all'||(filter==='waiting'?r.arrived<r.places:r.arrived>0))&&
  (r.name+' '+r.reference).toLowerCase().includes(query.toLowerCase().trim()));
 const current=rows.find(r=>r.id===selected?.id);
 return <section className="gate">
  <h3>Live attendance</h3>
  <div className="gate-counts">{[['Bookings',rows.length],['Guests',booked],['Checked in',arrived],['Still due',booked-arrived]].map(([label,n])=><div key={label}><strong>{updated?n:'–'}</strong>{label}</div>)}</div>
  <p>{updated?'Updated '+updated+' UK time · Refreshes every 10 seconds':'Loading attendance…'} <button className="button outline" disabled={busy} onClick={()=>void load()}>Refresh</button></p>
  <p>Confirmed tickets only. Review partial refunds and payment issues in Form Entries. Cancelled and deleted bookings are excluded.</p>
  {error&&<p role="alert">{error}</p>}
  <button className="button" disabled={busy} onClick={()=>{setCamera(!camera);select(null);setMatches(null);setMessage('');}}>{camera?'Stop camera':'Scan QR code'}</button>
  {camera&&<Scanner read={read} fail={fail}/>}
  <p role="status">{busy?'Checking…':message}</p>
  {selected&&<div className="panel">
   <h4>{selected.name} · {selected.reference}</h4>
   {!current||current.arrived!==selected.arrived||current.places!==selected.places?<p role="alert">The booking changed. Select it again.</p>:<>
   <p>{selected.arrived} of {selected.places} checked in. Count only people here now.</p>
   <label>Arriving now<input type="number" min={1} max={selected.places-selected.arrived} value={count||''} onChange={e=>setCount(Number(e.target.value))}/></label>
   <button className="button" disabled={busy||!!error||!Number.isInteger(count)||count<1||count>selected.places-selected.arrived} onClick={()=>void load(undefined,{id:selected.id,expected:selected.arrived,count})}>Confirm check-in</button></>}
   <button className="button outline" onClick={()=>select(null)}>Cancel</button>
  </div>}
  {matches&&<button className="button outline" onClick={()=>{setMatches(null);select(null);setMessage('');}}>Show all bookings</button>}
  <div className="hub-two"><label>Search by name or reference<input value={query} onChange={e=>{setQuery(e.target.value);setMatches(null);select(null);setMessage('');}}/></label>
  <label>Show<select value={filter} onChange={e=>{setFilter(e.target.value);select(null);}}><option value="all">All bookings</option><option value="waiting">Still expecting guests</option><option value="here">Arrivals</option></select></label></div>
  {!visible.length&&updated&&<p>No matching confirmed tickets.</p>}
  {visible.map(r=><div className="gate-row" key={r.id}><div><strong>{r.name}</strong><br/>{r.reference}</div>
   <div>{r.arrived} of {r.places} checked in{r.last&&<><br/>Last arrival {clock(r.last)}</>}</div>
   {r.arrived<r.places?<button className="button outline" disabled={busy||!!error||camera} onClick={()=>{select(r);setCount(1);setMessage('');document.querySelector('.gate')?.scrollIntoView();}}>Check in</button>:<strong>Complete</strong>}</div>)}
 </section>;
}
