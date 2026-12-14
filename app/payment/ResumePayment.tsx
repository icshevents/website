'use client';
import {useState} from 'react';

export default function ResumePayment({id}:{id:string}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function resume(){
  setBusy(true);
  setError('');
  try{
   const response=await fetch('/api/payments/event/'+id,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||'Please refresh your payment status.');
   if(data.returnUrl){location.reload();return;}
   const url=new URL(data.url);
   if(url.origin!=='https://checkout.stripe.com')throw new Error('Payment link unavailable.');
   location.assign(url.href);
  }catch(e){
   setError(e instanceof Error?e.message:'Unable to resume payment.');
   setBusy(false);
  }
 }
 return <div><button className="button" type="button" disabled={busy} onClick={resume}>{busy?'Checking payment…':'Resume Payment'}</button>{error&&<p role="alert">{error}</p>}</div>;
}
