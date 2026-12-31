import {portalSession} from '@/lib/events-hub/session';
import {createEventService} from '@/lib/event-forms/service.js';
import {cruiseCsv,type CruiseRow} from '@/lib/cruise2027/form';
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
export async function GET(){
 if(!await portalSession('events'))return new Response('Sign in to the Events Hub to export responses.',{status:401,headers});
 try{
  const db=createEventService();
  const rows:CruiseRow[]=[];
  const size=500;
  for(let start=0;;start+=size){
   const r=await db.from('icsh_cruise_2027_interest').select('id,submitted_at,notice_version,answers').order('submitted_at',{ascending:false}).order('id').range(start,start+size-1);
   if(r.error)throw Error('Export unavailable.');
   rows.push(...r.data as CruiseRow[]);
   if(r.data.length<size)break;
  }
  return new Response(cruiseCsv(rows),{headers:{...headers,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="icsh-cruise-2027-interest.csv"'}});
 }catch{return new Response('Unable to export responses. Please try again.',{status:503,headers});}
}
