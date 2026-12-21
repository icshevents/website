'use client';
import {useState} from 'react';

export default function ResumePayment({id}:{id:string}){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function resume(){
  setBusy(true);
  setError('');
  try{
   const response=await fetch('/api/membership/payments/'+id,{
    method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(35000)
   });
   const result=await response.json();
   if(!response.ok)throw new Error();
   if(result.returnUrl==='/membership/payment?application_id='+id){
    window.location.assign(result.returnUrl);
    return;
   }
   const url=new URL(result.url);
   if(url.origin!=='https://checkout.stripe.com')throw new Error();
   window.location.assign(url.href);
  }catch{
   setError('Refresh payment status before retrying. If checkout has expired, return to the membership form.');
   setBusy(false);
  }
 }
 return <><button type="button" className="button" disabled={busy} onClick={resume}>{busy?'Checking payment…':'Resume Payment'}</button>
 {error&&<p role="alert">{error}</p>}</>;
}
