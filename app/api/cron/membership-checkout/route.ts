import {createEventService} from '@/lib/event-forms/service.js';
import {getMembershipApplication} from '@/lib/membership-applications/store';
import {paymentConfiguration,StripeMembershipClient} from '@/lib/membership-payments/core';

export const maxDuration=60;
export async function POST(request:Request){
 const config=paymentConfiguration(process.env,false);
 if(config?.mode!=='live')return new Response(null,{status:503});
 const body=await request.json().catch(()=>null);
 if(typeof body?.token!=='string'||! /^[a-f0-9-]{36}$/.test(body.token))return new Response(null,{status:400});
 const db=createEventService();
 const job=await db.rpc('icsh_take_checkout_expiry',{p_token:body.token});
 if(job.error)throw new Error('Checkout expiry unavailable');
 const task=job.data?.[0];
 if(!task)return new Response(null,{status:403});
 const app=await getMembershipApplication(task.application_id,db);
 if(app&&!app.deletedAt&&app.mode==='live'){
  const client=new StripeMembershipClient(config);
  const current=await client.retrieve(task.checkout);
  if(current.id!==task.checkout)throw new Error('Unexpected session');
  const session=await client.expireIfDue(current,app);
  if(session.status==='expired'&&session.payment_status==='unpaid'){
   const result=await db.rpc('icsh_release_membership_checkout',{p_id:app.id,p_session:task.checkout});
   if(result.error)throw new Error('Checkout release failed');
  }
 }
 return new Response(null,{status:204});
}
