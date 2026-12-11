'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';

async function submit(body: Record<string,unknown>) {
  const response = await fetch('/api/affiliate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'We could not save your request. Please try again.');
  return result;
}
const errorText = (error: unknown) => error instanceof Error && error.name === 'Error' ? error.message : 'The request could not be confirmed. Please try again.';
export function AffiliateApplication({terms}: {terms:string}) {
  const [email,setEmail] = useState('');
  const [challenge,setChallenge] = useState('');
  const [status,setStatus] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const isComplete = Boolean(status && status !== 'verification_sent');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);setError('');
    try {
      const result = challenge ? await submit({action:'verify_application',email,name:fields.get('name'),mobile:fields.get('mobile'),
        over18:fields.has('age'),accepted:fields.has('terms'),terms,tokenId:challenge,code:fields.get('code')}) : await submit({action:'verify_email',email});
      if (result.tokenId) setChallenge(result.tokenId);
      if (['invalid','unavailable'].includes(result.status)) throw new Error('Request a new verification code and try again.');
      setStatus(result.status);
    } catch(error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }
  const statuses:Record<string,string>={pending:'Your application is awaiting approval.',approved:'Your application has already been approved.',
    rejected:'Your application was declined. Contact ICSH if you have a question.',more_information:'ICSH has requested more information about your application. Please check your email.',
    missing:'We couldn’t find an ICSH membership with this email address.',inactive:'Your ICSH membership is inactive.',
    review:'ICSH needs to check the membership linked to this email address.',contact_team:'ICSH needs to check your existing affiliate application.'};
  return <div className="panel" id="apply"><h2>Register as an affiliate</h2>
    {isComplete ? <div role="status"><p>{statuses[status] ?? 'Contact ICSH about your application.'}</p>
      {status==='missing'&&<Link href="/membership?category=new#join">Join ICSH</Link>}{status==='inactive'&&<Link href="/membership?category=renewal#join">Renew your membership</Link>}
      <p><button className="button outline" type="button" onClick={()=>{setChallenge('');setStatus('');setEmail('');}}>Use a different email</button></p>
    </div> : <form onSubmit={save} className="affiliate-form">
      <label>Registered ICSH email address<input required type="email" autoComplete="email" value={email} maxLength={254} onChange={event=>setEmail(event.target.value)} readOnly={Boolean(challenge)} /></label>
      {challenge&&<><p role="status">Check your inbox, spam or junk folder for the verification code. You can enter your details below while you wait.</p>
        <label>Email verification code<input required name="code" autoComplete="one-time-code" maxLength={12} minLength={12} /></label>
        <label>Full name<input required name="name" autoComplete="name" maxLength={160}/></label>
        <label>Mobile or contact number<input required type="tel" name="mobile" autoComplete="tel" maxLength={25}/></label>
        <label className="affiliate-check"><input required type="checkbox" name="age"/>I am aged 18 or over.</label>
        <label className="affiliate-check"><input required type="checkbox" name="terms"/><span>I agree to the <a href="#programme-terms">programme terms</a>, including disclosing that I may earn commission when I share my code. I have read the <Link href="/privacy">privacy notice</Link>.</span></label>
      </>}
      <div className="affiliate-actions"><button className="button" disabled={busy}>{busy?'Please wait…':challenge?'Submit application':'Send verification code'}</button>
        {challenge&&<button className="button outline" type="button" disabled={busy} onClick={()=>{setChallenge('');setError('');}}>Request another code</button>}</div>
    </form>}{error&&<p className="notice" role="alert">{error}</p>}
  </div>;
}

export function AffiliateBankDetails() {
  const [link,setLink]=useState('');
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [submitted,setSubmitted]=useState(false);
  useEffect(()=>{
    const fragment=window.location.hash.slice(1);
    if (fragment) {setLink(fragment);window.history.replaceState(null,'',window.location.pathname);}
    setReady(true);
  },[]);
  async function save(event: FormEvent<HTMLFormElement>, replacement: boolean) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    const [tokenId,token]=link.split('.');
    setBusy(true);setNotice('');setError('');
    try {
      const result=await submit(replacement ? {action:'bank_replacement',email:fields.get('email')} : {action:'submit_bank',email:fields.get('email'),
        tokenId,token,holder:fields.get('holder'),sortCode:fields.get('sortCode'),account:fields.get('account'),correct:fields.has('correct'),authorised:fields.has('authorised')});
      if (result.status==='submitted') {setSubmitted(true);setLink('');setNotice('Your bank details have been submitted for verification.');}
      else setNotice('If this email belongs to an approved affiliate, we’ll send a new secure link.');
    } catch(error) {setError(errorText(error));}
    finally {setBusy(false);}
  }
  if (!ready) return <p role="status">Checking your link…</p>;
  return <>{link&&!submitted&&<form className="panel affiliate-form" onSubmit={event=>save(event,false)}>
    <h2>Nominated UK bank account</h2>
    <label>Registered ICSH email address<input required name="email" type="email" autoComplete="email"/></label>
    <label>Name on the bank account<input required name="holder" maxLength={120} autoComplete="off"/></label>
    <label>Sort code<input required name="sortCode" inputMode="numeric" pattern="\d{2}-?\d{2}-?\d{2}" maxLength={8} autoComplete="off"/></label>
    <label>Account number<input required name="account" inputMode="numeric" pattern="\d{8}" maxLength={8} autoComplete="off"/></label>
    <label className="affiliate-check"><input required name="correct" type="checkbox"/>I confirm that the details are correct.</label>
    <label className="affiliate-check"><input required name="authorised" type="checkbox"/>I authorise ICSH to pay commissions into this account.</label>
    <button className="button" disabled={busy}>{busy?'Please wait…':'Submit bank details'}</button>
  </form>}
  {notice&&<p className="notice" role="status">{notice}</p>}{error&&<p className="notice" role="alert">{error}</p>}
  {!submitted&&<form className="panel affiliate-form" onSubmit={event=>save(event,true)}><h2>Request a new secure link</h2><p>Use the email on your ICSH membership record.</p>
    <label>Registered ICSH email address<input required name="email" type="email" autoComplete="email"/></label><button className="button outline" disabled={busy}>{busy?'Please wait…':'Send new link'}</button>
  </form>}</>;
}
