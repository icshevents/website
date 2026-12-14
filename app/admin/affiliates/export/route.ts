import { affiliateAccess, collectRows, dateRange, dateText, directoryQuery, referralReport, type AffiliateDirectoryRow } from '@/lib/affiliates/admin';
import { affiliateDb,unwrap,type AffiliateCode } from '@/lib/affiliates/server';
import { csvCell } from '@/lib/events-hub/core';
import { z } from 'zod';

const privateHeaders={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
const money=(pence:number)=>(pence/100).toFixed(2);
export const dynamic='force-dynamic';
export async function GET(request:Request) {
  const access=await affiliateAccess().catch(()=>null);
  if(!access)return Response.json({error:'Affiliate Hub access required.'},{status:403,headers:privateHeaders});
  const url=new URL(request.url),search=Object.fromEntries(url.searchParams),type=search.report;
  const range=dateRange(search),db=affiliateDb();
  let columns:string[];
  let rows:unknown[][];
  try {
    if(type==='affiliates'||type==='liabilities') {
      const affiliates=await collectRows<AffiliateDirectoryRow>((a,b)=>directoryQuery(search,search.tab==='applications').range(a,b));
      columns=type==='affiliates'?['Affiliate','Email','Contact number','Referral code','Membership','Application','Code status','Bank status','Approved date','Qualifying referrals','Earned GBP','Paid GBP','Outstanding GBP']:
        ['Affiliate','Referral code','Approved date','Outstanding GBP','Bank status'];
      rows=type==='affiliates'?affiliates.map(r=>[r.full_name,r.email,r.mobile,r.code,r.membership_active?'Active':'Inactive',r.archived_at?'Archived':r.status,r.code_active?'Active':'Inactive',r.bank_status,dateText(r.approved_at),r.referrals,money(r.earned),money(r.paid),money(r.outstanding)]):
        affiliates.filter(r=>r.outstanding!==0).map(r=>[r.full_name,r.code,dateText(r.approved_at),money(r.outstanding),r.bank_status]);
    } else if(type==='codes') {
      const rowsRaw=await collectRows<AffiliateCode&{affiliate:{full_name:string}}>((a,b)=>{
        let query=db.from('icsh_affiliate_codes').select('*,affiliate:icsh_affiliates(full_name)').order('created_at').order('id');
        const q=search.q?.toUpperCase().replace(/[^A-Z0-9-]/g,'').slice(0,32);
        if(q)query=query.ilike('code',`%${q}%`);
        if(range.from)query=query.gte('created_at',range.from);if(range.to)query=query.lt('created_at',range.to);
        return query.range(a,b);
      });
      columns=['Referral code','Affiliate','Status','Created','Expires','Retired'];
      rows=rowsRaw.map(r=>[r.code,r.affiliate.full_name,r.retired_at?'Retired':r.active&&(!r.expires_at||Date.parse(r.expires_at)>Date.now())?'Active':'Inactive',dateText(r.created_at),dateText(r.expires_at),dateText(r.retired_at)]);
    } else if(type==='payments') {
      const batchId=z.uuid().safeParse(search.batch);
      if(search.batch&&!batchId.success)return Response.json({error:'Select a valid monthly batch.'},{status:400,headers:privateHeaders});
      type Entry={batch_id:string;actual_date:string|null;status:string;amount_pence:number;transfer_reference:string|null;recorded_by:string|null;affiliate:{full_name:string};batch:{period:string;scheduled_date:string}};
      const values=await collectRows<Entry>((a,b)=>{
        let query=db.from('icsh_affiliate_payments').select('batch_id,actual_date,status,amount_pence,transfer_reference,recorded_by,affiliate:icsh_affiliates(full_name),batch:icsh_affiliate_batches!inner(period,scheduled_date)').order('actual_date').order('id');
        if(batchId.success)query=query.eq('batch_id',batchId.data);
        if(range.from)query=query.gte('batch.scheduled_date',dateOnly(range.from));if(range.to)query=query.lt('batch.scheduled_date',dateOnly(range.to));
        return query.range(a,b);
      });
      columns=['Batch ID','Period','Affiliate','Scheduled date','Actual transfer date','Bank transfer reference','Amount GBP','Currency','Status','Recorded by'];
      rows=values.map(r=>[r.batch_id,r.batch.period.slice(0,7),r.affiliate.full_name,dateText(r.batch.scheduled_date),dateText(r.actual_date),r.transfer_reference,money(r.amount_pence),'GBP',r.status,r.recorded_by]);
    } else if(['paid-referrals','revenue','discounts','earned','adjustments','performance'].includes(type)) {
      const [report,names]=await Promise.all([referralReport(search,undefined,type==='adjustments'?'commission_updated_at':type==='earned'?'activated_at':'paid_at'),
        collectRows<{id:string;full_name:string}>((a,b)=>db.from('icsh_affiliates').select('id,full_name').order('id').range(a,b)),
      ]);
      const name=new Map(names.map(r=>[r.id,r.full_name]));
      const qualifying=report.filter(r=>r.qualified);
      if(type==='revenue'||type==='performance') {
        const totals=new Map<string,{name:string;month:string;count:number;revenue:number;discount:number;commission:number}>();
        for(const referral of qualifying) {
          const month=referral.paid_at?dateOnly(referral.paid_at).slice(0,7):'';
          const key=type==='revenue'?referral.affiliate_id:month;
          const line=totals.get(key)??{name:name.get(referral.affiliate_id)??'',month,count:0,revenue:0,discount:0,commission:0};
          line.count++;line.revenue+=referral.received_pence-referral.refunded_pence;line.discount+=referral.discount;line.commission+=Math.max(0,(referral.earned_pence??0)+referral.adjustment_pence);totals.set(key,line);
        }
        columns=[type==='revenue'?'Affiliate':'Month','Qualifying referrals','Net membership revenue GBP','Discount GBP','Earned commission GBP'];
        rows=[...totals.values()].map(line=>[type==='revenue'?line.name:line.month,line.count,money(line.revenue),money(line.discount),money(line.commission)]);
      } else {
        const selection=type==='adjustments'?report.filter(r=>r.adjustment_pence||r.refunded_pence||r.commission_status==='on_hold'):
          type==='earned'?report.filter(r=>r.earned_pence!==null||r.commission_status==='pending_verification'):qualifying;
        columns=['Application ID','Affiliate','Membership','Joined','Original fee GBP','Discount GBP','Payment GBP','Refund GBP','Payment status','Commission GBP','Adjustment GBP','Commission status','Paid commission GBP','Paid date','Batch period'];
        rows=selection.map(r=>[r.application_id,name.get(r.affiliate_id),r.category,dateText(r.joining_date),money(r.original_fee),money(r.discount),money(r.received_pence),money(r.refunded_pence),r.payment_status,r.earned_pence===null?'':money(r.earned_pence),money(r.adjustment_pence),r.commission_status,money(r.paid_pence),dateText(r.payment_date),r.batch_period]);
      }
    } else return Response.json({error:'Choose an Affiliate Hub report.'},{status:400,headers:privateHeaders});
    unwrap(await db.from('icsh_affiliate_audit').insert({actor:access.user.id,action:'report.exported',summary:type}));
    const body=[columns,...rows].map(line=>line.map(value=>typeof value==='string'&&/^-\d+\.\d{2}$/.test(value)?`"${value}"`:csvCell(value)).join(',')).join('\r\n')+'\r\n';
    return new Response(body,{headers:{...privateHeaders,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="ICSH-affiliate-${type}.csv"`}});
  } catch { return Response.json({error:'This report could not be prepared. Please try again.'},{status:503,headers:privateHeaders}); }
}
const dateOnly=(date:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(date));
