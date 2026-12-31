import { createEventService } from '@/lib/event-forms/service.js';
import { limitPortal } from '@/lib/events-hub/session';
import { boundedBody } from '@/lib/payments/server';
import { cruiseResponse, noticeVersion } from '@/lib/cruise2027/form';

const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
const reply=(status:number,error?:string)=>Response.json(error?{ok:false,error}:{ok:true},{status,headers});

export async function POST(request:Request){
  if(request.headers.get('origin')!==new URL(request.url).origin)return reply(403,'Please reload the form and try again.');
  if(!request.headers.get('content-type')?.startsWith('application/json'))return reply(415,'Invalid request.');
  const raw:unknown=await boundedBody(request,16000).then(JSON.parse).catch(()=>null);
  const parsed=cruiseResponse.safeParse(raw);
  if(!parsed.success)return reply(400,'Please check all required fields and your choices.');
  try{
    await limitPortal(request.headers,'cruise-2027-interest',20);
    const {id,website:_,...answers}=parsed.data;
    const saved=await createEventService().from('icsh_cruise_2027_interest')
      .upsert({id,answers,notice_version:noticeVersion},{onConflict:'id',ignoreDuplicates:true});
    return saved.error?reply(503,'We could not save your response. Please try again.'):reply(200);
  }catch{return reply(503,'We could not save your response. Please wait a few minutes and try again.');}
}
