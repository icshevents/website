import {emailOptInRecord} from '@/public/event-forms-assets/email-opt-in.js';
import { createEventService } from '@/lib/event-forms/service.js';
import { limitPortal } from '@/lib/events-hub/session';
import { boundedBody } from '@/lib/payments/server';
import { cruiseResponse, formPayload, noticeVersion } from '@/lib/cruise2027/form';

const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
export async function POST(request:Request){
  const type=request.headers.get('content-type')?.split(';')[0].trim();
  const native=type==='application/x-www-form-urlencoded';
  const reply=(status:number,error?:string)=>{
    if(!native)return Response.json(error?{ok:false,error}:{ok:true},{status,headers});
    if(status===200)return new Response(null,{status:303,headers:{...headers,Location:'/cruise2027/thank-you'}});
    // Only fixed server-authored messages; never include submitted values in an HTML error or URL.
    return new Response('<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ICSH cruise form</title><main style="max-width:36rem;margin:3rem auto;padding:1rem;font:18px system-ui;color:#23483a"><h1>We could not save your response</h1><p>'+error+'</p><p>Use your browser’s Back button to check your answers and retry. <a href="/cruise2027">Return to the cruise form</a>.</p></main></html>',{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
  };
  if(request.headers.get('origin')!==new URL(request.url).origin)return reply(403,'Please reload the form and try again.');
  if(type!=='application/json'&&!native)return reply(415,'Invalid request.');
  const raw:unknown=await boundedBody(request,24000).then(text=>native?formPayload(new URLSearchParams(text)):JSON.parse(text)).catch(()=>null);
  const parsed=cruiseResponse.safeParse(raw);
  if(!parsed.success)return reply(400,'Please check all required fields, choices and consent for any optional accessibility or dietary details.');
  try{
    await limitPortal(request.headers,'cruise-2027-interest',20);
    const {id,website:_,emailOptIn,...response}=parsed.data;
    const answers={...response,...emailOptInRecord(emailOptIn)};
    const db=createEventService();
    const saved=await db.from('icsh_cruise_2027_interest')
      .upsert({id,answers,notice_version:noticeVersion},{onConflict:'id',ignoreDuplicates:true});
    if(saved.error)return reply(503,'We could not save your response. Please try again.');
    const verified=await db.from('icsh_cruise_2027_interest').select('answers').eq('id',id).single();
    if(verified.error||!verified.data)return reply(503,'We could not verify your response. Please try again.');
    if(Object.entries(answers).some(([key,value])=>JSON.stringify(verified.data.answers[key])!==JSON.stringify(value)))return reply(409,'A response was already saved. Please contact ICSH if you need to change it.');
    return reply(200);
  }catch{return reply(503,'We could not save your response. Please wait a few minutes and try again.');}
}
