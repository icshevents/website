'use client';
import {captureMembershipSource,type MembershipSource} from '@/lib/membership-source';
import {formatUKLongDate} from '@/lib/uk-date-time';
import Link from 'next/link';
import {acknowledgeMembershipSubmission} from '@/lib/membership-communications';
import MemberSearch from './MemberSearch';
import MembershipPayment from './MembershipPayment';
import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {britishToIso,isoToBritish,londonDate,priceLabel,STUDENT_DECLARATION} from '@/lib/membership';
import {membershipEligibilityMessage,parseRenewalStatus,type MembershipEligibility} from '@/lib/membership-eligibility';
import {MEMBERSHIP_PRICING} from '@/lib/membership-pricing';
import {EMPTY_ANSWERS,INSTITUTION_NAME_MAX_LENGTH,getQuote,validateStep,validateApplication,updateAnswer,errorStep,registrationAgeError,type MembershipAnswers,type FieldErrors} from '@/lib/membership-validation';
function eligibilityResult(value:unknown):MembershipEligibility|null {
 if(!object(value)||typeof value.status!=='string')return null;
 if(value.status==='renewal_required')return {status:'renewal_required',...(value.active===true?{active:true}:{})};
 if(value.status==='allowed'){
  const renewal=parseRenewalStatus(value.renewal);
  if(value.renewal!==undefined&&!renewal)return null;
  return {status:'allowed',...(value.mobileChanged===true?{mobileChanged:true}:{}),...(value.nameChanged===true?{nameChanged:true}:{}),...(renewal?{renewal}:{})};
 }
 return ['identity_conflict','review_required','new_required'].includes(value.status)?{status:value.status} as MembershipEligibility:null;
}
const steps=['Personal details','Review & Declaration','Confirmation'];
const screenForError=(key:keyof MembershipAnswers)=>errorStep(key)>=3?2:1;
type SavedApplication={id:string;reference:string;createdAt:string;category:'standard'|'pensioner'|'student'|'minor';feePence:number;currency:'GBP';paymentStatus:'awaiting_payment'|'not_required';biginSyncStatus:string;mode:'test'|'live';activation?:{status:'active'|'review_required'|'pending';startDate:string|null;expiryDate:string|null}|null};
type SubmissionAttempt={requestKey:string;receiptToken:string};
const categoryLabels={standard:'Standard Membership',pensioner:'Pensioner Membership',student:'Student Membership',minor:'Free Membership (16 and below)'};
function object(value:unknown):value is Record<string,unknown>{return Boolean(value&&typeof value==='object'&&!Array.isArray(value));}
function savedApplication(value:unknown):SavedApplication|null {
 if(!object(value)||typeof value.id!=='string'||!/^[a-f0-9-]{36}$/i.test(value.id)||typeof value.reference!=='string'||!value.reference||value.reference.length>100||typeof value.createdAt!=='string'||!Number.isFinite(Date.parse(value.createdAt))||typeof value.category!=='string'||!Object.hasOwn(categoryLabels,value.category)||typeof value.feePence!=='number'||!Number.isSafeInteger(value.feePence)||value.feePence<0||value.feePence>100000||value.currency!=='GBP'||!['awaiting_payment','not_required'].includes(String(value.paymentStatus))||typeof value.biginSyncStatus!=='string'||!['test','live'].includes(String(value.mode)))return null;
 // Keep only receipt fields; contact IDs and private applicant data do not belong in this view.
 return {id:value.id,reference:value.reference,createdAt:value.createdAt,category:value.category as SavedApplication['category'],feePence:value.feePence,currency:'GBP',paymentStatus:value.paymentStatus as SavedApplication['paymentStatus'],biginSyncStatus:value.biginSyncStatus,mode:value.mode as SavedApplication['mode'],activation:object(value.activation)&&['active','review_required','pending'].includes(String(value.activation.status))?{status:value.activation.status as 'active'|'review_required'|'pending',startDate:typeof value.activation.startDate==='string'?value.activation.startDate:null,expiryDate:typeof value.activation.expiryDate==='string'?value.activation.expiryDate:null}:null};
}
const membershipDateLabel=(value:string|null)=>value?formatUKLongDate(value):'—';
function responseMessage(value:unknown){return object(value)&&object(value.error)&&typeof value.error.message==='string'&&value.error.message.length<=400?value.error.message:null;}
function responseFields(value:unknown):FieldErrors {
 if(!object(value)||!object(value.error)||!object(value.error.fields))return {};
 return Object.fromEntries(Object.entries(value.error.fields).filter(([key,message])=>Object.hasOwn(EMPTY_ANSWERS,key)&&typeof message==='string'&&message.length<=400)) as FieldErrors;
}
const terms=[
 ['Membership Period.','Paid membership starts after verified payment; free membership starts after confirmed activation. You may renew at any time. Renewing before expiry adds 12 months after your existing expiry date, so you keep all remaining days. Renewals after expiry run for 12 months from verified payment or free activation.'],
 ['Refund Policy.','Membership fees are non-refundable under any circumstances once payment has been received.'],
 ['Communication and Notifications.','By submitting, you agree to receive ICSH membership communications by email, SMS and WhatsApp, including membership confirmations and the members-only group invitation once your membership is active (after verified payment where a fee applies). Promotional marketing preferences are handled separately.'],
];
export default function MembershipForm({today:initialToday,renewal=false,newMember=false,paymentsEnabled=false,referralEnabled=false,referralRenewals=false,initialReferral=''}:{today:string;renewal?:boolean;newMember?:boolean;paymentsEnabled?:boolean;referralEnabled?:boolean;referralRenewals?:boolean;initialReferral?:string}) {
 const source=useRef<MembershipSource|null>(null);
 useEffect(()=>{source.current??=captureMembershipSource(window.location.href,document.referrer);},[]);
 const [today,setToday]=useState(initialToday);
 const [values,setValues]=useState<MembershipAnswers>({...EMPTY_ANSWERS,kind:renewal?'renewal':newMember?'new':''});
 const [step,setStep]=useState(1);const [errors,setErrors]=useState<FieldErrors>({});
 const [submitting,setSubmitting]=useState(false);const [paymentRedirectError,setPaymentRedirectError]=useState('');const [submissionError,setSubmissionError]=useState('');const [receipt,setReceipt]=useState<SavedApplication|null>(null);
 const [checkingDelivery,setCheckingDelivery]=useState(false);const [deliveryError,setDeliveryError]=useState('');const deliveryNotice=useRef<HTMLParagraphElement>(null);const [checkingMembership,setCheckingMembership]=useState(false);const [eligibility,setEligibility]=useState<MembershipEligibility|null>(null);const [membershipCheckError,setMembershipCheckError]=useState('');const membershipNotice=useRef<HTMLDivElement>(null);
 const [mobileProof,setMobileProof]=useState<{id:string;token:string}|null>(null);const [mobileBusy,setMobileBusy]=useState(false);const [mobilePhase,setMobilePhase]=useState<'confirm'|'code'>('confirm');const [mobileChallenge,setMobileChallenge]=useState('');const [mobileCode,setMobileCode]=useState('');const [mobileError,setMobileError]=useState('');const mobileDialog=useRef<HTMLDialogElement>(null);const mobileCodeInput=useRef<HTMLInputElement>(null);
 const [referral,setReferral]=useState(initialReferral);
 const [referralPrice,setReferralPrice]=useState<{key:string;code:string;originalFee:number;discount:number;total:number}|null>(null);
 const [referralNotice,setReferralNotice]=useState('');
 const [checkingReferral,setCheckingReferral]=useState(false);
 const busy=checkingReferral||submitting||checkingDelivery||checkingMembership||mobileBusy;
 const submissionLock=useRef(false);const attempt=useRef<SubmissionAttempt|null>(null);
 const heading=useRef<HTMLHeadingElement>(null);const errorSummary=useRef<HTMLDivElement>(null);const mounted=useRef(false);
 const [checkedPrice,setCheckedPrice]=useState<{key:string;feePence:number}|null>(null);
 const priceKey=JSON.stringify([values.email.trim().toLowerCase(),values.dob,values.education,today]);
 const referralKey=JSON.stringify([priceKey,values.kind,values.firstName,values.lastName,values.mobile,referral.trim().toUpperCase()]);
 const applied=referralPrice?.key===referralKey?referralPrice:null;
 const baseQuote=getQuote(values,today);
 const quote=baseQuote&&checkedPrice?.key===priceKey?{...baseQuote,fee:(applied?.total??checkedPrice.feePence)/100}:baseQuote;
 const renewalStatus=values.kind==='renewal'&&eligibility?.status==='allowed'?eligibility.renewal:undefined;
 useEffect(()=>{if(mounted.current)heading.current?.focus({preventScroll:false});mounted.current=true;},[step]);
 function change<K extends keyof MembershipAnswers>(key:K,value:MembershipAnswers[K]) {if(submissionLock.current)return;if(['kind','email','mobile','firstName','lastName','dob','education'].includes(key)){setReferralPrice(null);setReferralNotice('');}if(['kind','email','mobile','firstName','lastName'].includes(key))setMobileProof(null);if(['email','dob','education'].includes(key))setCheckedPrice(null);attempt.current=null;setReceipt(null);setEligibility(null);setMembershipCheckError('');setSubmissionError('');setDeliveryError('');const on=londonDate();setToday(on);const ageError=key==='dob'?registrationAgeError(getQuote({...values,[key]:value},on)):undefined;setValues(current=>{const next=updateAnswer(current,key,value,on);return key==='education'?{...next,studentDeclaration:value==='yes'}:next;});setErrors(current=>({...current,[key]:ageError,...(key==='dob'||key==='education'?{studentDeclaration:undefined,education:undefined,institutionName:undefined}:{}),...(key==='education'&&value==='yes'&&getQuote(values,on)?{dob:undefined}:{})}));}
 function blur(key:keyof MembershipAnswers,stage:number){setErrors(current=>({...current,[key]:validateStep(values,stage,londonDate())[key]}));}
 function showErrors(next:FieldErrors){setErrors(next);requestAnimationFrame(()=>errorSummary.current?.focus());}
 function goTo(next:number){if(submissionLock.current)return;setErrors({});setSubmissionError('');setDeliveryError('');setStep(next);}
 async function continueStep(){
  if(submissionLock.current)return;
  const on=londonDate();setToday(on);const next=step===1?{...validateStep(values,1,on),...validateStep(values,2,on)}:validateStep(values,step+1,on);
  if(Object.values(next).some(Boolean)){showErrors(next);return;}
  if(step===1){
   submissionLock.current=true;setCheckingMembership(true);setMembershipCheckError('');setEligibility(null);setErrors({});
   let checked:MembershipEligibility|null=null;
   try {
    const response=await fetch('/api/membership/eligibility',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:values.kind,firstName:values.firstName,lastName:values.lastName,email:values.email,mobile:values.mobile,quote:{dob:values.dob,education:values.education}}),signal:AbortSignal.timeout(30000)});
    const body:unknown=await response.json().catch(()=>null);
    checked=response.ok?eligibilityResult(body):null;
    if(!checked)throw new Error(object(body)&&typeof body.error==='string'&&body.error.length<=400?body.error:'We could not check your membership. Please try again later. You cannot continue until the check succeeds.');
    setEligibility(checked);
    if(checked.status==='allowed'){
     if(!object(body)||!object(body.quote)||body.quote.currency!=='GBP'||body.quote.category!==baseQuote?.category||
      !Number.isSafeInteger(body.quote.feePence)||![0,100,1500,2000].includes(Number(body.quote.feePence)))throw new Error('We could not confirm the membership fee. Please try again.');
     setCheckedPrice({key:priceKey,feePence:Number(body.quote.feePence)});
    }
   } catch(error){checked=null;setMembershipCheckError(error instanceof Error&&!['TimeoutError','AbortError','TypeError'].includes(error.name)?error.message:'We could not check your membership. Please try again later. You cannot continue until the check succeeds.');}
   finally{submissionLock.current=false;setCheckingMembership(false);}
   if(checked?.status!=='allowed'){requestAnimationFrame(()=>membershipNotice.current?.focus());return;}
   if((checked.mobileChanged||checked.nameChanged)&&(!mobileProof||mobileProof.id!==values.mobileVerificationId)){setMobilePhase('confirm');setMobileError('');setMobileCode('');setMobileChallenge('');mobileDialog.current?.showModal();return;}
  }
  goTo(step+1);
  if(step===1&&referralEnabled&&referral&&(values.kind==='new'||referralRenewals)&&baseQuote&&baseQuote.fee>0)void applyReferral();
 }
 function closeMobileDialog(){if(mobileBusy)return;mobileDialog.current?.close();requestAnimationFrame(()=>document.getElementById(eligibility?.status==='allowed'&&eligibility.nameChanged?'firstName':'mobile')?.focus());}
 async function requestMobileCode(){
  if(submissionLock.current)return;submissionLock.current=true;setMobileBusy(true);setMobileError('');
  try{
   const response=await fetch('/api/membership/mobile-verification',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'start',identity:{kind:values.kind,firstName:values.firstName,lastName:values.lastName,email:values.email,mobile:values.mobile}}),signal:AbortSignal.timeout(30000)});
   const body=await response.json();if(!response.ok||typeof body.challengeId!=='string')throw Error(body.error||'A code could not be sent. Please try again later.');
   setMobileChallenge(body.challengeId);setMobilePhase('code');setMobileCode('');requestAnimationFrame(()=>mobileCodeInput.current?.focus());
  }catch(error){setMobileError(error instanceof Error&&!['TypeError','TimeoutError','AbortError'].includes(error.name)?error.message:'A code could not be confirmed. Please wait before trying again.');}
  finally{submissionLock.current=false;setMobileBusy(false);}
 }
 async function verifyMobileCode(){
  if(submissionLock.current)return;if(!/^\d{6}$/.test(mobileCode)){setMobileError('Enter the six-digit code from your membership email.');return;}
  submissionLock.current=true;setMobileBusy(true);setMobileError('');
  try{
   const response=await fetch('/api/membership/mobile-verification',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'verify',challengeId:mobileChallenge,code:mobileCode}),signal:AbortSignal.timeout(20000)});
   const body=await response.json();if(!response.ok||body.verified!==true||typeof body.proofToken!=='string'||!/^[a-f0-9]{64}$/.test(body.proofToken))throw Error(body.error||'The code could not be verified.');
   setMobileProof({id:mobileChallenge,token:body.proofToken});setValues(current=>({...current,mobileVerificationId:mobileChallenge}));mobileDialog.current?.close();setStep(2);
  }catch(error){setMobileError(error instanceof Error&&!['TypeError','TimeoutError','AbortError'].includes(error.name)?error.message:'The code could not be verified. Please try again.');}
  finally{submissionLock.current=false;setMobileBusy(false);}
 }
 async function applyReferral(){
  if(submissionLock.current||!referral.trim())return;
  const code=referral.trim().toUpperCase();
  submissionLock.current=true;setCheckingReferral(true);setReferralPrice(null);setReferralNotice('');
  try{
   const response=await fetch('/api/affiliate',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(30000),body:JSON.stringify({action:'quote',code,identity:{kind:values.kind,email:values.email,firstName:values.firstName,lastName:values.lastName,mobile:values.mobile},dob:values.dob,education:values.education})});
   const body=await response.json();
   if(!response.ok||![body.originalFee,body.discount,body.total].every(Number.isInteger))throw new Error(body.error||'The referral code could not be checked.');
   attempt.current=null;setReferralPrice({key:referralKey,code,originalFee:body.originalFee,discount:body.discount,total:body.total});
   setReferralNotice(`Referral code applied. You save ${priceLabel(body.discount/100)} on your membership fee.`);
  }catch(error){setReferralNotice(error instanceof Error&&error.name==='Error'?error.message:'The referral code could not be checked. Please try again.');}
  finally{submissionLock.current=false;setCheckingReferral(false);}
 }
 async function complete(){
  if(submissionLock.current)return;
  if(referralEnabled&&referral.trim()&&(values.kind==='new'||referralRenewals)&&baseQuote?.fee&&!applied){
   setReferralNotice('Apply the referral code or clear the field before submitting.');
   document.getElementById('referral-code')?.focus();return;
  }
  const on=londonDate();setToday(on);
  // The final Submit action acknowledges the adjacent terms, privacy and accuracy notice.
  const submittedValues=acknowledgeMembershipSubmission({...values,source:source.current??(source.current=captureMembershipSource(window.location.href,document.referrer))},on);const next=validateApplication(submittedValues,on);
  const first=Object.entries(next).find(([,message])=>Boolean(message));
  if(first){setStep(screenForError(first[0] as keyof MembershipAnswers));showErrors(next);return;}
  submissionLock.current=true;setSubmitting(true);setSubmissionError('');setPaymentRedirectError('');setErrors({});
  let saveStarted=false;
  try {
   if(!attempt.current){const bytes=crypto.getRandomValues(new Uint8Array(32));attempt.current={requestKey:crypto.randomUUID(),receiptToken:Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('')};}
   const sessionResponse=await fetch('/api/membership/applications',{method:'GET',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(20000)});
   const session:unknown=await sessionResponse.json().catch(()=>null);
   if(!sessionResponse.ok||!object(session)||session.ok!==true||session.mode!=='live'||session.available!==true||typeof session.csrf!=='string'||!/^[a-f0-9]{64}$/i.test(session.csrf))throw new Error(responseMessage(session)||'Submissions are not available right now. Your answers are still here; please try again later.');
   saveStarted=true;
   const response=await fetch('/api/membership/applications',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({...attempt.current,answers:submittedValues,...(applied?{referral:{code:applied.code,total:applied.total}}:{}),...(mobileProof?{mobileProofToken:mobileProof.token}:{}),testData:false,website:''}),signal:AbortSignal.timeout(30000)});
   const body:unknown=await response.json().catch(()=>null);
   const confirmed=object(body)&&body.ok===true?savedApplication(body.application):null;
   if(!response.ok||!confirmed){
    const blocked=object(body)?eligibilityResult(body.eligibility):null;
    if(blocked){setEligibility(blocked);setStep(1);}
    const fields=responseFields(body);const firstField=Object.keys(fields)[0] as keyof MembershipAnswers|undefined;
    if(firstField){setErrors(fields);setStep(screenForError(firstField));if(firstField==='mobile'||(object(body)&&object(body.error)&&body.error.code==='MOBILE_VERIFICATION_REQUIRED')){setMobileProof(null);setValues(current=>{const next={...current};delete next.mobileVerificationId;return next;});}}
    throw new Error(responseMessage(body)||'We could not confirm that your application was saved. Your answers are still here. Retry without changing them to check the same application.');
   }
   setReceipt(confirmed);setStep(3);
   if(paymentsEnabled&&confirmed.feePence>0){
    try{
     const response=await fetch(`/api/membership/payments/${confirmed.id}`,{method:'POST',headers:{'Content-Type':'application/json','X-Membership-Receipt':attempt.current.receiptToken},body:'{}',signal:AbortSignal.timeout(35000)});const payment=await response.json();
     if(!response.ok)throw new Error(payment.error||'Payment could not be opened.');
     if(payment.returnUrl===`/membership/payment?application_id=${confirmed.id}`){window.location.assign(payment.returnUrl);return;}
     const url=new URL(payment.url);if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com')throw new Error('Payment could not be opened.');window.location.assign(url.href);
    }catch{setPaymentRedirectError('Your application is saved. Checkout could not be opened automatically. Use the payment button below to retry.');}
   }
  } catch(error){setSubmissionError(error instanceof Error&&error.name!=='TimeoutError'&&error.name!=='AbortError'&&error.name!=='TypeError'?error.message:saveStarted?'We could not confirm that your application was saved. Your answers are still here. Retry without changing them to check the same application.':'We could not submit your application. Your answers are still here. Please try again.');requestAnimationFrame(()=>errorSummary.current?.focus());}
  finally {submissionLock.current=false;setSubmitting(false);}
 }
 async function checkDelivery(){
  if(submissionLock.current||!receipt||!attempt.current)return;
  submissionLock.current=true;setCheckingDelivery(true);setDeliveryError('');
  try {
   const response=await fetch(`/api/membership/applications/${receipt.id}`,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{'X-Membership-Receipt':attempt.current.receiptToken},signal:AbortSignal.timeout(20000)});
   const body:unknown=await response.json().catch(()=>null);
   const confirmed=object(body)&&body.ok===true?savedApplication(body.application):null;
   if(!response.ok||!confirmed||confirmed.id!==receipt.id)throw new Error(responseMessage(body)||'Your saved application could not be checked. Your last confirmed application details are still shown.');
   setReceipt(confirmed);
  } catch(error){setDeliveryError(error instanceof Error&&error.name!=='TimeoutError'&&error.name!=='AbortError'&&error.name!=='TypeError'?error.message:'Your saved application could not be checked. Your last confirmed application details are still shown.');requestAnimationFrame(()=>deliveryNotice.current?.focus());}
  finally {submissionLock.current=false;setCheckingDelivery(false);}
 }
 function changeDob(event:ChangeEvent<HTMLInputElement>) {
  if(submissionLock.current)return;
  const input=event.currentTarget;
  const digits=input.value.replace(/\D/g,'');
  if(/[^\d/\s]/.test(input.value)||digits.length>8)return;
  const formatted=[digits.slice(0,2),digits.slice(2,4),digits.slice(4)].filter(Boolean).join('/');
  if(input.value!==formatted){
   const digitsBeforeCursor=input.value.slice(0,input.selectionStart??input.value.length).replace(/\D/g,'').length;
   let cursor=digitsBeforeCursor+Number(digitsBeforeCursor>2)+Number(digitsBeforeCursor>4);
   if(formatted[cursor]==='/'&&(event.nativeEvent as InputEvent).inputType==='deleteContentForward')cursor++;
   input.value=formatted;
   input.setSelectionRange(cursor,cursor);
  }
  if(formatted!==values.dob)change('dob',formatted);
 }
 function startAgain(){if(submissionLock.current)return;setReferral('');setReferralPrice(null);setReferralNotice('');setMobileProof(null);mobileDialog.current?.close();setCheckedPrice(null);attempt.current=null;setReceipt(null);setEligibility(null);setMembershipCheckError('');setSubmissionError('');setDeliveryError('');setValues({...EMPTY_ANSWERS});setErrors({});setStep(1);}
 const fieldError=(key:keyof MembershipAnswers)=>errors[key]?<span className="field-error" id={`${key}-error`}>{errors[key]}</span>:null;
 function textField(key:'firstName'|'lastName'|'email',label:string,type='text') {return <div className="form-field"><label htmlFor={key}>{label} <span aria-hidden="true">*</span></label><input id={key} type={type} autoComplete="off" required maxLength={key==='email'?254:80} value={values[key]} onChange={event=>change(key,event.target.value)} onBlur={()=>blur(key,1)} aria-invalid={Boolean(errors[key])} aria-describedby={[key==='email'&&values.kind!=='renewal'?'student-email-hint':'',errors[key]?`${key}-error`:''].filter(Boolean).join(' ')||undefined} placeholder={key==='email'?'you@example.com':undefined}/>{key==='email'&&values.kind!=='renewal'&&<span className="field-hint" id="student-email-hint">Full-time students should use their student email address to register.</span>}{fieldError(key)}</div>}
 const summary=<aside className="membership-live-summary" aria-label="Your ICSH membership"><span className="tag">12 months of belonging</span><h3>Your ICSH Membership</h3><div className="live-summary-price" aria-live="polite" aria-atomic="true">{quote?priceLabel(quote.fee):'—'}{quote&&<small>Annual membership fee · GBP</small>}</div><dl><div><dt>Membership Type</dt><dd>{quote?.label||'Calculated automatically'}</dd></div><div><dt>Membership Duration</dt><dd>{MEMBERSHIP_PRICING.durationMonths} Months</dd></div>{quote&&<div><dt>Your age</dt><dd>{quote.age}</dd></div>}</dl><p className="quiet-note">Paid membership starts after verified payment; free membership starts after ICSH confirmation.</p></aside>;
 return <div className="registration-area" aria-label="ICSH membership form">
  <dialog ref={mobileDialog} aria-labelledby="mobile-change-heading" aria-describedby="mobile-change-description" onCancel={event=>{if(mobileBusy)event.preventDefault();}} style={{margin:'auto',maxHeight:'calc(100dvh - 32px)',overflowY:'auto',maxWidth:480,width:'calc(100% - 32px)',padding:28,border:'1px solid #AD925A',borderRadius:8,color:'#263B32',background:'#F8F7F2'}}>
   <h3 id="mobile-change-heading" style={{fontSize:28,margin:'0 0 16px'}}>{mobilePhase==='confirm'?'Confirm your updated details':'Check your membership email'}</h3>
   <p id="mobile-change-description">{mobilePhase==='confirm'?<>We’ll send a code to <strong>{values.email}</strong> to confirm any changes to your name or mobile number.</>:<>Enter the six-digit code we sent to <strong>{values.email}</strong>. If you can’t find the email, check your <strong>Spam or Junk</strong> folder.</>}</p>
   <p style={{marginTop:12,marginBottom:16}}>Your details will be updated once your renewal is confirmed.</p>
   {mobilePhase==='code'&&<div className="form-field"><label htmlFor="mobile-email-code">Email verification code</label><input id="mobile-email-code" ref={mobileCodeInput} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mobileCode} disabled={mobileBusy} onChange={event=>setMobileCode(event.target.value.replace(/\D/g,''))} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();verifyMobileCode();}}} aria-describedby={mobileError?'mobile-verification-error':undefined}/></div>}
   {mobileError&&<p role="alert" id="mobile-verification-error" className="notice">{mobileError}</p>}
   <div style={{display:'flex',gap:12,flexWrap:'wrap',marginTop:20}}><button type="button" className="button" disabled={mobileBusy} onClick={mobilePhase==='confirm'?requestMobileCode:verifyMobileCode}>{mobileBusy?'Please wait…':mobilePhase==='confirm'?'Send me a code':'Verify and continue'}</button><button type="button" className="button outline" disabled={mobileBusy} onClick={closeMobileDialog}>Edit my details</button></div>
   {mobilePhase==='code'&&<button type="button" className="text-button" disabled={mobileBusy} onClick={requestMobileCode}>Send a new code</button>}
  </dialog>
  <ol className="membership-stepper" aria-label="Membership form progress">{steps.map((label,index)=><li key={label} className={step===index+1?'current':step>index+1?'done':''} aria-current={step===index+1?'step':undefined}><span aria-hidden="true">{step>index+1?'✓':index+1}</span><span>{label}</span></li>)}</ol>
  {(Object.values(errors).some(Boolean)||submissionError)&&<div className="validation-summary" role="alert" tabIndex={-1} ref={errorSummary}><strong>{submissionError?'Application save not confirmed':'Please check your answers'}</strong>{submissionError&&<p>{submissionError}</p>}{submissionError.includes('Resume Payment')&&<a className="button" href="/membership/payment">Resume Payment</a>}<ul>{Object.entries(errors).filter(([,message])=>message).map(([key,message])=><li key={key}><a href={`#${key}`} onClick={event=>{event.preventDefault();document.getElementById(key)?.focus()}}>{message}</a></li>)}</ul></div>}
  {submitting&&<p className="notice" role="status" aria-live="polite">Saving your application. Please keep this page open.</p>}
  {step===3&&receipt?<div className="membership-completion panel"><div className="result-icon complete" aria-hidden="true">✓</div><h3 ref={heading} tabIndex={-1}>Application received</h3><p>Keep this application reference: <strong>{receipt.reference}</strong>. ICSH organisers can use it to find your saved application.</p><div className="completion-membership"><div><span>Membership category</span><strong>{categoryLabels[receipt.category]}</strong></div><div><span>Annual fee</span><strong>{priceLabel(receipt.feePence/100)}</strong></div><div><span>Payment status</span><strong>{receipt.paymentStatus==='not_required'?(receipt.activation?.status==='active'?'No payment required · membership active':'No payment required · activation pending'):'Awaiting payment'}</strong></div></div>{paymentRedirectError&&<p role="alert" className="notice">{paymentRedirectError}</p>}{submitting&&receipt.feePence>0&&<p role="status">Opening secure Stripe checkout…</p>}{paymentsEnabled&&receipt.feePence>0&&attempt.current&&<MembershipPayment id={receipt.id} capability={attempt.current.receiptToken} disabled={busy}/>}<p className="completion-notice" role="status" aria-live="polite"><strong>{receipt.feePence===0?(receipt.activation?.status==='active'?'Your free membership is active.':'Activation pending.'):'Complete your membership.'}</strong> {receipt.feePence===0?(receipt.activation?.status==='active'?`Your 12-month membership runs from ${membershipDateLabel(receipt.activation.startDate)} to ${membershipDateLabel(receipt.activation.expiryDate)}.`:'We are confirming your membership details. Use Check saved application to refresh its status.'):'Your membership activates automatically once your payment is verified.'} Contact ICSH with your reference if you need an update.</p><button type="button" className="button outline" disabled={busy} onClick={checkDelivery}>{checkingDelivery?'Checking application…':'Check saved application'}</button>{deliveryError&&<p className="notice" role="alert" tabIndex={-1} ref={deliveryNotice}>{deliveryError}</p>}<p>You can review these answers while this page is open. To correct a saved application, contact ICSH with its reference.</p><div className="form-step-actions"><button type="button" className="button outline" disabled={busy} onClick={()=>goTo(1)}>Review these answers</button><button type="button" className="button" disabled={busy} onClick={startAgain}>Clear form and start again</button></div></div>:<div className="registration-grid">
   <div className="panel registration-panel membership-form-fields" role="group" aria-labelledby="membership-step-heading" aria-busy={busy} inert={busy} onKeyDown={event=>{if(event.key==='Enter'&&event.target instanceof HTMLInputElement&&!['checkbox','radio','date'].includes(event.target.type)){event.preventDefault();if(step===1)continueStep();else complete()}}}>
    <span className="form-step-label">Step {step} of 3</span><h3 id="membership-step-heading" ref={heading} tabIndex={-1}>{step===1?'Let’s get to know you.':'Review & Declaration'}</h3>
    {step===1&&<>
     <p className="form-intro">We check your details against existing membership records.</p>
     <fieldset className="registration-choice" id="kind" tabIndex={-1} aria-describedby={errors.kind?'kind-error':undefined}><legend>Membership Category <span aria-hidden="true">*</span></legend><label><input type="radio" name="kind" value="new" required checked={values.kind==='new'} onChange={()=>change('kind','new')}/> New Member</label><label><input type="radio" name="kind" value="renewal" required checked={values.kind==='renewal'} onChange={()=>change('kind','renewal')}/> Membership Renewal</label></fieldset>{fieldError('kind')}
     {values.kind==='new'&&<p className="form-context">New Member Information</p>}
     {values.kind==='renewal'&&<section className="renewal-guidance" aria-labelledby="renewal-member-search">
      <strong id="renewal-member-search">Member Search Tool</strong>
      <div style={{marginTop:16}}><MemberSearch showInstructions={false}/></div>
      <button className="text-button" type="button" onClick={()=>change('kind','new')}>Switch to New Member</button>
     </section>}
     <div className="form-row">{textField('firstName','First Name')}{textField('lastName','Last Name')}</div>
     <div className="form-field"><label htmlFor="dob">Date of Birth <span aria-hidden="true">*</span></label><div className="dob-control"><input id="dob" type="text" inputMode="numeric" autoComplete="off" required placeholder="DD/MM/YYYY" value={values.dob} onChange={changeDob} onBlur={()=>blur('dob',1)} aria-invalid={Boolean(errors.dob)} aria-describedby={`dob-hint${errors.dob?' dob-error':''}`}/><span className="calendar-picker-button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h3M14 14h3M7 18h3"/></svg><input className="dob-calendar-input" type="date" min="1900-01-01" max={today} value={britishToIso(values.dob)||''} onChange={event=>change('dob',isoToBritish(event.target.value))} aria-label="Choose date of birth from the calendar"/></span></div><span className="field-hint" id="dob-hint">Enter 8 digits, for example 07041985, or use the calendar.</span>{fieldError('dob')}</div>
     {quote&&<div className="student-declaration"><label><input id="studentDeclaration" type="checkbox" checked={values.education==='yes'&&values.studentDeclaration} onChange={event=>change('education',event.target.checked?'yes':'no')} aria-invalid={Boolean(errors.studentDeclaration)} aria-describedby={errors.studentDeclaration?'studentDeclaration-error':undefined}/><span>{STUDENT_DECLARATION}</span></label>{fieldError('studentDeclaration')}</div>}
     {quote&&values.education==='yes'&&values.studentDeclaration&&<div className="form-field">
      <label htmlFor="institutionName">University or institution name</label>
      <input id="institutionName" type="text" autoComplete="organization" maxLength={INSTITUTION_NAME_MAX_LENGTH}
       value={values.institutionName??''} onChange={event=>change('institutionName',event.target.value)}
       onBlur={()=>blur('institutionName',2)} aria-invalid={Boolean(errors.institutionName)}
       aria-describedby={errors.institutionName?'institutionName-error':undefined}/>
      {fieldError('institutionName')}
     </div>}
     {textField('email','Email','email')}
     <div className="form-field"><label htmlFor="mobile">Mobile Number <span aria-hidden="true">*</span></label><div className="phone-control"><label className="sr-only" htmlFor="mobile-country">Mobile country code</label><select id="mobile-country" autoComplete="off" defaultValue="GB"><option value="GB">UK +44</option></select><input id="mobile" type="tel" autoComplete="off" required maxLength={25} value={values.mobile} onChange={event=>change('mobile',event.target.value)} onBlur={()=>blur('mobile',1)} aria-invalid={Boolean(errors.mobile)} aria-describedby={`mobile-hint${errors.mobile?' mobile-error':''}`}/></div><span className="field-hint" id="mobile-hint">Enter a valid mobile or WhatsApp number.</span>{fieldError('mobile')}</div>
    </>}
    {step===2&&<>
     {renewalStatus&&<div className="membership-check-result">
      <strong>{renewalStatus.status==='active'?'Active ICSH member':'Inactive ICSH member, please renew.'}</strong>
      {renewalStatus.status==='active'&&<p>Your membership is active until {membershipDateLabel(renewalStatus.currentExpiry)}. If you renew now, the extra 12 months start on that date and your membership will expire on {membershipDateLabel(renewalStatus.renewedExpiry)}.</p>}
     </div>}
     <p>Check your details and annual fee before submitting.</p>{referralEnabled&&(values.kind==='new'||referralRenewals)&&Boolean(baseQuote?.fee)&&<div className="membership-fee-detail"><label htmlFor="referral-code">Referral / Affiliate Code</label><input id="referral-code" value={referral} maxLength={32} disabled={busy} onChange={event=>{setReferral(event.target.value);setReferralPrice(null);setReferralNotice('');attempt.current=null;}}/><button type="button" className="button outline" onClick={applyReferral} disabled={busy||!referral.trim()}>{checkingReferral?'Checking code…':'Apply Code'}</button>{referralNotice&&<p role="status">{referralNotice}</p>}{applied&&<dl><div><dt>Original membership fee</dt><dd>{priceLabel(applied.originalFee/100)}</dd></div><div><dt>Referral discount</dt><dd>{priceLabel(applied.discount/100)}</dd></div><div><dt>Revised total</dt><dd>{priceLabel(applied.total/100)}</dd></div></dl>}</div>}{mobileProof&&<p className="notice">Your updated details have been verified. We’ll save them to your membership record once your renewal is confirmed.</p>}<dl className="review-details"><div><dt>Name</dt><dd>{values.firstName} {values.lastName}</dd></div><div><dt>Date of birth</dt><dd>{values.dob}</dd></div><div><dt>Email</dt><dd>{values.email}</dd></div><div><dt>Mobile</dt><dd>{values.mobile}</dd></div>{values.education==='yes'&&values.institutionName?.trim()&&<div><dt>University or institution</dt><dd>{values.institutionName.trim()}</dd></div>}</dl><div className="membership-fee-detail"><span>Annual membership fee</span><strong>{quote?priceLabel(quote.fee):'—'}</strong><p>{paymentsEnabled?'If a fee is due, secure checkout opens after your application is saved.':'No payment is collected through this form.'}</p></div>
     <details className="membership-terms" id="membership-terms"><summary>Read the membership terms</summary>{terms.map(([title,body])=><div key={title}><h5>{title}</h5><p>{body}</p></div>)}</details>
    </>}

    {step===1&&(eligibility||membershipCheckError)&&<div className="membership-check-result" role="status" aria-live="polite" tabIndex={-1} ref={membershipNotice}>
     <strong>{membershipCheckError?'Membership check unavailable':eligibility?.status==='renewal_required'?(eligibility.active?'Active ICSH member':'Email already registered'):eligibility?.status==='allowed'?'Membership check complete':'Please check your membership details'}</strong>
     <p>{membershipCheckError||(eligibility&&membershipEligibilityMessage(eligibility))}</p>
     {eligibility?.status==='renewal_required'&&<button className="button outline" type="button" onClick={()=>change('kind','renewal')}>Switch to Membership Renewal</button>}
     {eligibility?.status==='new_required'&&<button className="button outline" type="button" onClick={()=>change('kind','new')}>Switch to New Member</button>}
     {(membershipCheckError||eligibility?.status==='identity_conflict'||eligibility?.status==='review_required')&&<Link href="/contact">Contact ICSH</Link>}
    </div>}
    {step===2&&<p className="form-privacy submission-declaration">By selecting Submit Application, you agree to the membership terms and to receive ICSH membership communications by email, SMS and WhatsApp, including membership confirmations and the members-only group invitation. You acknowledge our <Link href="/privacy#membership-form" target="_blank" rel="noopener noreferrer" aria-label="Privacy policy (opens in a new tab)">privacy policy</Link>, and confirm that your information is true, accurate and complete to the best of your knowledge. Promotional marketing preferences are handled separately.</p>}
    <div className="form-step-actions">{step>1&&<button type="button" className="button outline" disabled={busy} onClick={()=>goTo(step-1)}>← Back</button>}<button type="button" className="button" disabled={busy} onClick={step===2?complete:continueStep}>{checkingMembership?'Checking membership…':submitting?'Saving…':step===2?'Submit Application':'Continue'} <span aria-hidden="true">→</span></button></div>
    {step===1&&<p className="form-privacy">Your details are used to manage membership. <Link href="/privacy#membership-form" target="_blank" rel="noopener noreferrer">Privacy information (opens in a new tab)</Link>.</p>}
   </div>{summary}
  </div>}
 </div>
}
