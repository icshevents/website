import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import {after} from 'next/server';
import QRCode from 'qrcode';
import {z} from 'zod';
import {membershipActivationClient as bigin} from '@/lib/zoho/server';
import {createEventService} from '@/lib/event-forms/service.js';
import {boundedBody} from '@/lib/payments/server';
import {emailConfiguration,sendTransactionalContent} from '@/lib/form-emails/core';
import {loginHash,loginMail,uniqueContact,memberCard} from '@/lib/my-icsh/core';

export const maxDuration=45;
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('start'),email:z.string().trim().toLowerCase().max(254).pipe(z.email())}).strict(),
 z.object({action:z.literal('verify'),code:z.string().regex(/^\d{6}$/)}).strict(),
 z.object({action:z.literal('card')}).strict(),
 z.object({action:z.literal('logout')}).strict()
]);
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'}});
const limited=()=>reply({error:'Too many attempts. Wait ten minutes before trying again.'},429);
const secure=process.env.NODE_ENV==='production';
const sessionName=(secure?'__Host-':'')+'icsh-member';
const pendingName=sessionName+'-pending';
const options={path:'/',httpOnly:true,secure,sameSite:'lax' as const};
const token=()=>randomBytes(32).toString('hex');
export async function POST(req:Request){
 try{
  if(req.headers.get('origin')!==new URL(req.url).origin||req.headers.get('sec-fetch-site')==='cross-site')return reply({error:'Open My ICSH on the ICSH website.'},403);
  if(!req.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Invalid request.'},415);
  const input=schema.safeParse(await boundedBody(req,1024).then(JSON.parse).catch(()=>null));
  if(!input.success)return reply({error:'Check your email address or six-digit code.'},400);
  const jar=await cookies(),session=jar.get(sessionName)?.value;
  const action=input.data.action;
  if(action==='card'&&!session)return reply({member:null});
  const db=createEventService(),table='icsh_member_logins';
  const drop=async()=>{
   if(session){
    const r=await db.from(table).delete().eq('session_key',loginHash('session',session));
    if(r.error)throw Error();
   }
   jar.set(sessionName,'',{...options,maxAge:0});
  };
  if(action==='logout'){
   await drop();jar.set(pendingName,'',{...options,maxAge:0});return reply({member:null});
  }
  const ip=(req.headers.get('x-vercel-forwarded-for')||req.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim();
  async function allow(key:string,max:number){
   const r=await db.rpc('icsh_event_rate_limit',{p_key:'my-icsh:'+loginHash('limit',key),p_max:max});
   if(r.error)throw Error();return r.data===true;
  }
  if(!await allow(action+':'+ip,action==='start'?20:action==='verify'?50:500))return limited();
  if(input.data.action==='start'){
   const email=input.data.email;
   if(!emailConfiguration(process.env))throw Error();
   if(!await allow('send:all',300)||!await allow('send:'+email,3))return limited();
   const nonce=token(),challenge=loginHash('challenge',nonce);
   // Do not reveal whether an address is registered through response timing or content.
   after(async()=>{
    try{
     await db.from(table).delete().lt('expires_at',new Date().toISOString());
     const id=uniqueContact(email,await bigin.searchBiginContactsByEmail(email));
     if(!id)return;
     const code=String(randomInt(1000000)).padStart(6,'0');
     const saved=await db.from(table).insert({challenge,contact_id:id,email_key:loginHash('email',email),code_key:loginHash(challenge,code)});
     if(saved.error)throw Error();
     const sent=await sendTransactionalContent(randomUUID(),email,loginMail(code),process.env,fetch,'ICSH Team');
     if(sent.status!=='accepted')throw Error();
    }catch{console.error('MY_ICSH_LOGIN_DELIVERY_UNAVAILABLE');}
   });
   jar.set(pendingName,nonce,{...options,maxAge:600});
   return reply({sent:true});
  }
  if(input.data.action==='verify'){
   const nonce=jar.get(pendingName)?.value;
   if(!nonce)return reply({error:'Request a new code in this browser.'},400);
   const challenge=loginHash('challenge',nonce),secret=token();
   const r=await db.rpc('icsh_member_redeem',{p_challenge:challenge,p_code:loginHash(challenge,input.data.code),p_session:loginHash('session',secret)});
   if(r.error)throw Error();
   if(r.data!==true)return reply({error:'Incorrect or expired code. Use the latest code or request another.'},400);
   await drop();
   jar.set(sessionName,secret,{...options,maxAge:30*24*60*60});
   jar.set(pendingName,'',{...options,maxAge:0});
   return reply({verified:true});
  }
  const saved=await db.from(table).select('contact_id,email_key').eq('session_key',loginHash('session',session!)).gt('expires_at',new Date().toISOString()).maybeSingle();
  if(saved.error)throw Error();
  if(!saved.data){await drop();return reply({member:null});}
  const contact=await bigin.getBiginContact(saved.data.contact_id);
  const card=memberCard(contact,saved.data,await bigin.searchBiginContactsByEmail(contact.email));
  if(!card){await drop();return reply({member:null,error:'Your membership record has changed. Please sign in again or contact ICSH.'},401);}
  const {code,...info}=card;
  // Match the signed-in primary email exactly, including literal underscores.
  const tickets=await db.from('icsh_gate_bookings').select('event_id,email,kind,booking_id,places')
   .ilike('email',contact.email.replace(/[\\%_]/g,'\\$&')).then(async ({data,error})=>{
    if(error||!data)return null;
    const rows=data.filter(row=>row.email?.trim().toLowerCase()===contact.email);
    const dates=new Map<string,string>();
    // Only fetch timestamps for this member's confirmed bookings.
    await Promise.all(['event','iftari'].map(async kind=>{
     const ids=rows.filter(row=>row.kind===kind).map(row=>row.booking_id);
     if(!ids.length)return;
     try{
      if(kind==='iftari'){
       const {data}=await db.from('icsh_iftari_bookings').select('id,created_at').in('id',ids);
       data?.forEach(row=>dates.set(kind+row.id,row.created_at));
      }else{
       const {data}=await db.from('icsh_submissions').select('id,submitted_at').in('id',ids);
       data?.forEach(row=>dates.set(kind+row.id,row.submitted_at));
      }
     }catch{/* Keep confirmed tickets visible if a date lookup fails. */}
    }));
    return rows.map(row=>({event:row.event_id,places:row.places,bookedAt:dates.get(row.kind+row.booking_id)??null}));
   },
   ()=>null);
  return reply({member:{...info,tickets,qr:code?await QRCode.toDataURL(code,{width:360,margin:4}):null}});
 }catch{return reply({error:'My ICSH is temporarily unavailable. Please try again shortly.'},503);}
}
