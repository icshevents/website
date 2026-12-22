import type {MembershipSource} from './membership-source.ts';
import type { ReferralSnapshot } from './affiliates/core.ts';
import {membershipMobileKey} from './membership-eligibility.ts';
import {britishToIso,quoteMembership,MINOR_MEMBERSHIP_NOTICE,type Education,type MembershipQuote} from './membership.ts';
export type MembershipAnswers={source?:MembershipSource;mobileVerificationId?:string;kind:''|'new'|'renewal';firstName:string;lastName:string;dob:string;mobile:string;email:string;education:Education;studentDeclaration:boolean;institutionName?:string;terms:boolean;accuracy:boolean;whatsappInvitation?:boolean;referral?:ReferralSnapshot;communicationsNotice?:'2026-11-06-membership-service-v1'|'2026-11-06-all-tiers-v2'};
export type FieldErrors=Partial<Record<keyof MembershipAnswers,string>>;
export const INSTITUTION_NAME_MAX_LENGTH=160;
export const EMPTY_ANSWERS:MembershipAnswers={kind:'',firstName:'',lastName:'',dob:'',mobile:'',email:'',education:'no',studentDeclaration:false,institutionName:'',terms:false,accuracy:false,whatsappInvitation:false};
export function getQuote(values:MembershipAnswers,on:string):MembershipQuote|null {
 const dob=britishToIso(values.dob);if(!dob)return null;
 try{
  return quoteMembership(dob,values.education,on);
 }catch{return null}
}
export function registrationAgeError(quote:MembershipQuote|null):string|undefined {return quote?.category==='minor'?MINOR_MEMBERSHIP_NOTICE:undefined;}
export function validateStep(values:MembershipAnswers,step:number,on:string):FieldErrors {
 const errors:FieldErrors={};const quote=getQuote(values,on);
 if(step===1){
  if(!['new','renewal'].includes(values.kind))errors.kind='Choose New Member or Membership Renewal.';
  for(const key of ['firstName','lastName'] as const)if(!values[key].trim()||values[key].trim().length>80||/[<>\u0000-\u001f]/.test(values[key]))errors[key]=`Enter your ${key==='firstName'?'first':'last'} name.`;
  if(!britishToIso(values.dob))errors.dob='Enter a real date in DD/MM/YYYY format.';else if(!quote)errors.dob='Your date of birth must be from 1900 through today; future dates are not allowed.';else if(registrationAgeError(quote))errors.dob=registrationAgeError(quote);
  if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(values.email.trim())||values.email.length>254)errors.email='Enter a valid email address.';
  if(!membershipMobileKey(values.mobile))errors.mobile='Enter a valid mobile number, including its country code if outside the UK.';
 }
 if(step===2){
  if(!quote)errors.dob='Enter a valid date of birth in Personal details first.';
  else if(registrationAgeError(quote))errors.dob=registrationAgeError(quote);
  if(quote?.declarationRequired&&values.studentDeclaration!==true)errors.studentDeclaration='Confirm the full-time education declaration to continue with free membership.';
  const institutionName=values.institutionName?.trim()??'';
  if(values.education==='yes'&&(institutionName.length>INSTITUTION_NAME_MAX_LENGTH||/[<>\u0000-\u001f]/.test(institutionName))){
   errors.institutionName='Enter a valid university or institution name.';
  }
 }
 if(step===3&&values.terms!==true)errors.terms='Please confirm that you understand and agree to the membership terms.';
 if(step===4&&values.accuracy!==true)errors.accuracy='Confirm that your application information is true, accurate and complete.';
 return errors;
}
export function validateApplication(values:MembershipAnswers,on:string):FieldErrors {return Object.assign({},...[1,2,3,4].map(step=>validateStep(values,step,on)));}
export function updateAnswer<K extends keyof MembershipAnswers>(values:MembershipAnswers,key:K,value:MembershipAnswers[K],on:string):MembershipAnswers {
 const next={...values,[key]:value,...(key!=='accuracy'?{accuracy:false}:{})};
 if(['kind','email','mobile','firstName','lastName'].includes(key))delete next.mobileVerificationId;
 if(key==='firstName'||key==='lastName')next.studentDeclaration=false;
 if(key==='dob'||key==='education'){next.studentDeclaration=false;if(!getQuote(next,on))next.education='no';}
 if(next.education!=='yes')delete next.institutionName;
 if((getQuote(next,on)?.fee??0)===0)next.whatsappInvitation=false;
 return next;
}
export function errorStep(key:keyof MembershipAnswers):number {return key==='education'||key==='studentDeclaration'||key==='institutionName'?2:key==='terms'?3:key==='accuracy'?4:1;}
