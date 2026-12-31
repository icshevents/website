'use client';
import {useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import * as q from '@/lib/cruise2027/form';
import styles from './cruise.module.css';

function Select({name,label,options,required=false}:{name:string;label:string;options:readonly string[];required?:boolean}){
 return <label className={styles.field}>{label}{!required&&<small>Optional</small>}<select name={name} defaultValue="" required={required}><option value="">{required?'Please select':'Select if you wish'}</option>{options.map(option=><option key={option}>{option}</option>)}</select></label>;
}
function Checks({name,label,options,exclusive}:{name:string;label:string;options:readonly string[];exclusive?:string}){
 const [values,setValues]=useState<string[]>([]);
 return <fieldset className={styles.checks}><legend>{label}</legend><p className={styles.hint}>Optional · select all that apply</p><div className={styles.checkGrid}>{options.map(option=><label key={option} className={styles.choice}><input name={name} type="checkbox" value={option} checked={values.includes(option)} onChange={e=>setValues(old=>e.target.checked?(option===exclusive?[option]:[...old.filter(x=>x!==exclusive),option]):old.filter(x=>x!==option))}/>{option}</label>)}</div></fieldset>;
}
export default function CruiseForm(){
 const id=useRef<string|null>(null);
 const busyRef=useRef(false);
 const [busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState(''),[sensitive,setSensitive]=useState(false);
 const statusRef=useRef<HTMLParagraphElement>(null);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busyRef.current)return;
  const f=new FormData(event.currentTarget);
  const value=(k:string)=>String(f.get(k)??'');
  const optional=(k:string)=>value(k)||undefined;
  id.current??=crypto.randomUUID();
  const data={id:id.current,name:value('name'),email:value('email'),mobile:value('mobile'),membership:optional('membership'),previousICSH:value('previousICSH'),previousCruise:value('previousCruise'),interest:value('interest'),party:Number(value('party')),passport:value('passport'),airport:value('airport'),mobility:sensitive?f.getAll('mobility'):[],dietary:sensitive?f.getAll('dietary'):[],sensitiveConsent:sensitive,dates:optional('dates'),budget:optional('budget'),cabin:optional('cabin'),occupancy:optional('occupancy'),excursions:optional('excursions'),factors:f.getAll('factors'),comments:value('comments'),updates:value('updates')==='Yes',acknowledged:f.get('acknowledged')==='on',website:value('website')};
  const validation=q.cruiseResponse.safeParse(data);
  if(!validation.success){setError(validation.error.issues[0]?.message||'Please check your answers.');statusRef.current?.focus();return;}
  busyRef.current=true;setBusy(true);setError('');
  try{
   const res=await fetch('/api/cruise2027',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(validation.data)});
   const body=await res.json();
   if(!res.ok || body.ok!==true)throw Error(body.error||'We could not save your response.');
   setSent(true);
  }catch(e){setError(e instanceof Error?e.message:'We could not save your response. Please try again.');statusRef.current?.focus();}
  finally{busyRef.current=false;setBusy(false);}
 }
 if(sent)return <div className={'panel '+styles.confirmation} role="status"><h2>Thank you for registering your interest.</h2><p>Your feedback will help us plan the proposed trip with our tour operator. There is no obligation to book. If you requested cruise updates, ICSH can keep you informed as arrangements develop.</p><Link className="button" href="/events">Explore ICSH events</Link></div>;
 return <form className={styles.form} onSubmit={submit}>
  <section className={styles.card}><h2>1. Your contact details</h2><p>One response per travelling party, please. An adult should complete the form.</p>
   <label className={styles.field}>Full name<input name="name" autoComplete="name" required minLength={2} maxLength={120}/></label>
   <label className={styles.field}>Email address<input name="email" type="email" autoComplete="email" required maxLength={254}/></label>
   <label className={styles.field}>Mobile number<input name="mobile" type="tel" autoComplete="tel" required minLength={7} maxLength={25}/></label>
   <Select name="membership" label="Are you currently an ICSH member?" options={q.membership}/>
  </section>
  <section className={styles.card}><h2>2. Your cruise interest</h2>
   <Select name="previousICSH" label="Have you previously been on an ICSH cruise?" options={q.previousICSH} required/>
   <Select name="previousCruise" label="Have you been on any cruise before?" options={q.previousICSH} required/>
   <Select name="interest" label="How interested are you in joining us?" options={q.interest} required/>
   <label className={styles.field}>How many people are likely to travel in your party, including yourself?<input name="party" type="number" required min={1} max={30} step={1} inputMode="numeric" defaultValue={1}/></label>
  </section>
  <section className={styles.card}><h2>3. Travel and accessibility</h2>
   <Select name="passport" label="Do you hold a UK passport valid for the next 12 months?" options={q.passport} required/>
   <p className={styles.hint}>This is for planning only; please do not provide your passport number. Travel eligibility will be checked once arrangements are confirmed.</p>
   <Select name="airport" label="Would you be able to make your own way to London Heathrow Airport to meet the group for our flights?" options={q.airport} required/>
   <label className={styles.choice}><input type="checkbox" checked={sensitive} onChange={e=>setSensitive(e.target.checked)}/>I explicitly consent to ICSH using the optional accessibility and dietary preferences I choose to provide for cruise planning.</label>
   <p className={styles.hint}>You may skip these questions or discuss your requirements privately with us instead. Do not include medical details or another person’s sensitive information.</p>
   {sensitive&&<><Checks name="mobility" label="Do you have any mobility or accessibility requirements?" options={q.mobility} exclusive="No assistance needed"/><Checks name="dietary" label="Do you have any specific dietary requirements?" options={q.dietary} exclusive="None"/></>}
  </section>
  <section className={styles.card}><h2>4. Travel preferences</h2><p>Help us understand what would work best for you. These preferences are not confirmed options or quotes.</p>
   <Select name="dates" label="When would you prefer to travel in 2027?" options={q.dates}/>
   <Select name="budget" label="Approximate budget per person, including flights and cruise" options={q.budget}/>
   <Select name="cabin" label="Preferred cabin type" options={q.cabin}/>
   <Select name="occupancy" label="Cabin occupancy requirements" options={q.occupancy}/>
   <Select name="excursions" label="Would you be interested in organised group excursions?" options={q.excursions}/>
  </section>
  <section className={styles.card}><h2>5. Feedback and concerns</h2>
   <Checks name="factors" label="What factors would influence your decision to join the cruise?" options={q.factors}/>
   <label className={styles.field}>Do you have any concerns, suggestions or questions for ICSH?<small>Optional · please avoid sensitive personal details</small><textarea name="comments" rows={5} maxLength={2000}/></label>
   <Select name="updates" label="Would you like ICSH to keep you informed about this cruise as arrangements develop?" options={['Yes','No']} required/>
   <label className={styles.choice}><input type="checkbox" name="acknowledged" required/><span>I understand that this is an expression of interest only, not a booking or payment commitment, and have read the <Link href="/privacy#cruise2027" target="_blank" rel="noopener">privacy information</Link>.</span></label>
   <div className={styles.trap} aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
   <p ref={statusRef} tabIndex={-1} role="alert" className={styles.error}>{error}</p>
   <button type="submit" className="button" disabled={busy}>{busy?'Submitting…':'Register your interest'}</button>
  </section>
 </form>;
}
