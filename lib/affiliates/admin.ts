import 'server-only';
import { createSupabaseServerClient } from '../supabase/server';
import { affiliateDb, unwrap } from './server';

export type AffiliateRole = 'administrator'|'finance'|'viewer';
export async function affiliateAccess(writable = false) {
  const client = await createSupabaseServerClient(writable);
  if (!client) return null;
  const {data,error}=await client.auth.getUser();
  if (error || !data.user) return null;
  const permission=unwrap(await affiliateDb().from('icsh_affiliate_users').select('role').eq('user_id',data.user.id).maybeSingle());
  if (!permission) return null;
  const assurance=permission.role==='finance' ? await client.auth.mfa.getAuthenticatorAssuranceLevel() : null;
  return { client,user:data.user,role:permission.role as AffiliateRole, financeVerified:assurance?.data?.currentLevel==='aal2' };
}

export type AffiliateDirectoryRow = {
  id:string; full_name:string; email:string; mobile:string; status:string; bigin_member_id:string; membership_active:boolean;
  membership_expiry:string|null; code:string|null; code_id:string|null; code_active:boolean|null; expires_at:string|null;
  bank_status:string; bank_id:string|null; masked_account:string|null; created_at:string; approved_at:string|null; archived_at:string|null;
  participation_hold:boolean; terms_version:string; reason:string|null; referrals:number; earned:number; paid:number; outstanding:number;
};
export type AffiliateReferralRow = {
  application_id:string; affiliate_id:string; code_id:string; category:string; original_fee:number; discount:number;
  expected_pence:number; commission_rate:number; created_at:string; member_name:string; joining_date:string|null; activated_at:string|null;
  payment_status:string|null; paid_at:string|null; received_pence:number; refunded_pence:number; earned_pence:number|null; adjustment_pence:number;
  eligible_at:string|null; paid_pence:number; scheduled_pence:number; payment_date:string|null; batch_period:string|null;
  qualified:boolean; commission_status:string;
};
export type Batch = { id:string; period:string; scheduled_date:string; cutoff_at:string; status:string; prepared_by:string|null; approved_by:string|null };
export type Transfer = { id:string; batch_id:string; affiliate_id:string; bank_id:string; amount_pence:number; status:string; actual_date:string|null; transfer_reference:string|null; recorded_by:string|null; failure_reason:string|null };
export type PaymentItem = { payment_id:string; application_id:string; affiliate_id:string; amount_pence:number };
export type Search = Record<string,string|string[]|undefined>;
export function filterValue(search: Search,key: string) {
  return typeof search[key]==='string' ? search[key] : undefined;
}
export const dateText = (value?:string|null) => value ? /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('/') :
  new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',dateStyle:'short'}).format(new Date(value)) : '—';
export const titleText = (value?:string|null) => value ? value.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()) : '—';
export async function collectRows<T>(load: (first:number,last:number)=>PromiseLike<{data:unknown;error:{code?:string;message?:string}|null}>) {
  const output:T[]=[];
  for (let first=0;;first+=500) {
    const rows=unwrap(await load(first,first+499)) as T[];
    output.push(...rows);
    if (rows.length<500) return output;
  }
}
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
const ukDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'});
function localDayBoundary(date:string) {
  const at=new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(at.getTime())||at.toISOString().slice(0,10)!==date) return '';
  const offset=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'numeric',hourCycle:'h23'}).format(at);
  return new Date(at.getTime()-Number(offset)*3_600_000).toISOString();
}
export function dateRange(search: Search, now = new Date()) {
  const local=ukDate.format(now);
  const year=Number(local.slice(0,4)),month=Number(local.slice(5,7));
  const first=(y:number,m:number)=>new Date(Date.UTC(y,m-1,1)).toISOString().slice(0,10);
  const preset=filterValue(search,'range');
  if (preset==='current') return {from:localDayBoundary(first(year,month)),to:localDayBoundary(first(year,month+1))};
  if (preset==='previous') return {from:localDayBoundary(first(year,month-1)),to:localDayBoundary(first(year,month))};
  if (preset==='year') return {from:localDayBoundary(first(year,1)),to:localDayBoundary(first(year+1,1))};
  const from=filterValue(search,'from')??'',to=filterValue(search,'to')??'';
  const last=datePattern.test(to)&&localDayBoundary(to) ? new Date(Date.parse(`${to}T00:00:00Z`)+86400000).toISOString().slice(0,10) : '';
  return {from:datePattern.test(from)?localDayBoundary(from):'',to:last?localDayBoundary(last):''};
}
export function nextScheduledDay(paymentDay:number,now=new Date()) {
  const date=ukDate.format(now), currentDay=Number(date.slice(8,10));
  if (currentDay<=paymentDay) return `${date.slice(0,7)}-${String(paymentDay).padStart(2,'0')}`;
  return new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),paymentDay)).toISOString().slice(0,10);
}
export function directoryQuery(search:Search,applications=false) {
  const db=affiliateDb();
  const fields=['full_name','email','mobile','code','status','membership_active','referrals','earned','paid','outstanding','created_at'];
  const q=filterValue(search,'q')?.trim().slice(0,80).replace(/[^\p{L}\p{N} @.+_-]/gu,'');
  const order=filterValue(search,'sort')??(applications?'created_at':'full_name');
  const chosen=fields.includes(order)?order:'full_name';
  const range=dateRange(search);
  let builder=db.from('icsh_affiliate_directory').select('*',{count:'exact'}).order(chosen,{ascending:filterValue(search,'direction')!=='desc'}).order('id');
  if (q) {
    const pattern=q.replaceAll('_','\\_');
    builder=builder.or(['full_name','email','mobile','code'].map(column=>`${column}.ilike.%${pattern}%`).join(','));
  }
  const app=filterValue(search,'app'),member=filterValue(search,'member'), code=filterValue(search,'code'),commission=filterValue(search,'commission');
  if (app&&['pending','more_information','approved','rejected'].includes(app)) builder=builder.eq('status',app);
  else if (applications) builder=builder.in('status',['pending','more_information']);
  if (member==='active'||member==='inactive') builder=builder.eq('membership_active',member==='active');
  if (code==='active') builder=builder.eq('code_active',true);
  if (code==='inactive') builder=builder.or('code_active.is.null,code_active.eq.false');
  if (commission==='outstanding') builder=builder.gt('outstanding',0);
  if (commission==='paid') builder=builder.gt('paid',0);
  if (range.from) builder=builder.gte('created_at',range.from);
  if (range.to) builder=builder.lt('created_at',range.to);
  return builder;
}
export async function referralReport(search:Search={},affiliate?:string, dateColumn='created_at') {
  const range=dateRange(search);
  return collectRows<AffiliateReferralRow>((first,last)=>{
    let query=affiliateDb().from('icsh_affiliate_referral_report').select('*').order(dateColumn,{ascending:false}).order('application_id');
    if (affiliate) query=query.eq('affiliate_id',affiliate);
    if (range.from) query=query.gte(dateColumn,range.from);
    if (range.to) query=query.lt(dateColumn,range.to);
    return query.range(first,last);
  });
}
export async function holidayNames() {
  try {
    const result=await fetch('https://www.gov.uk/bank-holidays.json',{next:{revalidate:86400},signal:AbortSignal.timeout(2000)});
    if (!result.ok) return null;
    const body=await result.json();
    return new Map<string,string>((body['england-and-wales'].events as {date:string;title:string}[]).map(event=>[event.date,event.title]));
  } catch { return null; }
}
export function nonWorkingDate(date:string, holidays:Map<string,string>|null) {
  return holidays?.get(date) ?? ([0,6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()) ? 'Weekend' : holidays ? '' : 'Bank holiday calendar unavailable');
}
