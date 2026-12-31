import Link from 'next/link';
import {redirect} from 'next/navigation';
import {portalSession} from '@/lib/events-hub/session';
import {createEventService} from '@/lib/event-forms/service.js';
import {answerText,columns,type CruiseRow} from '@/lib/cruise2027/form';
import '@/components/events-hub/hub.css';

export const dynamic='force-dynamic';
const dates=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'});
export default async function CruiseResponses({searchParams}:{searchParams:Promise<{page?:string}>}){
 if(!await portalSession('events'))redirect('/admin/events');
 const query=await searchParams;
 const page=Math.max(0,Math.min(10000,Number.isSafeInteger(Number(query.page))?Number(query.page):0));
 const size=50;
 let rows:CruiseRow[]=[];let total=0;let error=false;
 try{
  const r=await createEventService().from('icsh_cruise_2027_interest').select('id,submitted_at,notice_version,answers',{count:'exact'}).order('submitted_at',{ascending:false}).order('id').range(page*size,(page+1)*size-1);
  if(r.error)error=true;else{rows=r.data as CruiseRow[];total=r.count??0;}
 }catch{error=true;}
 return <section className="section"><div className="wrap hub-shell">
  <Link href="/admin/events">← Events Hub</Link><h1>2027 cruise expressions of interest</h1>
  <p>Private planning responses only. These are not bookings and no payments are due.</p>
  <div className="hub-toolbar"><a className="button" href="/admin/events/cruise2027/export">Download CSV</a><Link className="button outline" href="/cruise2027" target="_blank">Open public form</Link><Link className="button outline" href={'/admin/events/cruise2027?page='+page}>Refresh responses</Link></div>
  {error?<p role="alert">Responses could not be loaded. Please try again.</p>:<><p>{total} {total===1?'response':'responses'}. Keep responses and exported files private.</p>
  {rows.length===0?<p>No responses on this page.</p>:rows.map(r=><article className="panel" key={r.id} style={{marginBottom:'12px',overflowWrap:'anywhere'}}>
   <details><summary><strong>{r.answers.name}</strong> · {r.answers.interest} · {r.answers.party} traveller(s) · {dates.format(new Date(r.submitted_at))}</summary>
   <dl>{columns.map(c=><div key={c.key} style={{marginTop:'10px'}}><dt><strong>{c.label}</strong></dt><dd style={{margin:0,whiteSpace:'pre-wrap'}}>{answerText(r.answers[c.key])||'—'}</dd></div>)}</dl></details>
  </article>)}
  <div className="hub-toolbar">{page>0&&<Link className="button outline" href={'?page='+(page-1)}>Previous page</Link>}{(page+1)*size<total&&<Link className="button outline" href={'?page='+(page+1)}>Next page</Link>}</div></>}
 </div></section>;
}
