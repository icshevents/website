import {createHmac} from 'node:crypto';
import {londonDate,parseDate} from '../membership.ts';
import {projectMembershipSearch} from '../member-search.ts';
import type {BiginContact,BiginContactSearch} from '../zoho/client.ts';
import {gateCode} from '../events-hub/pass.js';

export function loginHash(purpose:string,value:string){
 const key=process.env.SUPABASE_SECRET_KEY?.trim();
 if(!key||key.length<32)throw Error('Login unavailable');
 return createHmac('sha256',key).update(JSON.stringify(['my-icsh-v1',purpose,value])).digest('hex');
}
export function uniqueContact(email:string,result:BiginContactSearch){
 return !result.hasMore&&result.matches.length===1&&result.matches[0].email===email?result.matches[0].id:null;
}
export function memberCard(contact:BiginContact,session:{email_key:string;contact_id:string},search:BiginContactSearch,now=new Date()){
 const {email,id,membershipExpiry:expiry,membershipDate:start}=contact;
 if(session.contact_id!==id||session.email_key!==loginHash('email',email)||uniqueContact(email,search)!==id)return null;
 const today=londonDate(now);
 const result=projectMembershipSearch({method:'email',email},[{...contact,fullName:null}],false,today);
 const active=result.status==='found'&&result.membershipDate<=today;
 const status=active?'Active':result.status==='expired'?'Expired':contact.membershipStatus==='Inactive'||result.status==='expired_undated'?'Inactive':start&&parseDate(start)&&start>today?'Not yet active':'Contact ICSH';
 return {
  name:[contact.firstName,contact.lastName].filter(Boolean).join(' ')||'ICSH member',
  memberId:contact.memberId?.trim()||null,
  type:contact.membershipType||null,status,
  expiry:expiry&&parseDate(expiry)?expiry:null,
  // Use the existing gate format, valid only for this London calendar day.
  code:active?gateCode(email,'',today):null
 };
}
export function loginMail(code:string){
 const textbody='Your My ICSH sign-in code is '+code+'. It expires in 10 minutes. Enter it only on icsh.org.uk/my-icsh in the browser where you requested it. Never share this code. If you did not request it, ignore this email.';
 return {subject:'Your My ICSH sign-in code',textbody,htmlbody:'<p>'+textbody.replace(code,'<strong style="font-size:24px">'+code+'</strong>')+'</p>'};
}
