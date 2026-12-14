import Link from 'next/link';
import { redirect,notFound } from 'next/navigation';
import { z } from 'zod';
import { AdminAction } from '@/components/affiliates/AdminForms';
import { PageHero } from '@/components/Shared';
import { affiliateAccess, collectRows, dateRange, dateText, directoryQuery, filterValue, holidayNames, nextScheduledDay, nonWorkingDate, referralReport, titleText,
  type AffiliateDirectoryRow, type AffiliateReferralRow, type Batch, type PaymentItem, type Search, type Transfer } from '@/lib/affiliates/admin';
import { affiliateDb, affiliateSettings, unwrap, type AffiliateCode, type AffiliateState } from '@/lib/affiliates/server';
import { percentage,pounds,referralLink } from '@/lib/affiliates/core';
import { signOutAffiliate } from './access/actions';
import '@/app/affiliate-programme/affiliate.css';
import './hub.css';

const tabs = {dashboard:'Dashboard',applications:'Applications',affiliates:'Affiliates','referral-codes':'Referral Codes',commissions:'Commissions','monthly-payments':'Monthly Payments',reports:'Reports',settings:'Settings'};
type Tab = keyof typeof tabs;
const root='/admin/affiliates';
const perPage=25;
const reportTypes = [['affiliates','Affiliate registrations'],['codes','Referral codes'],['paid-referrals','Successful paid referrals'],['revenue','Membership revenue by affiliate'],['discounts','Discounts awarded'],['earned','Commission earned'],['liabilities','Outstanding commission liabilities'],['payments','Monthly transfer reconciliation'],['adjustments','Commission adjustments and reversals'],['performance','Overall programme performance']] as const;
const profileFields=['tab','page','sort','direction','q','member','app','code','commission','range','from','to','batch'];

function href(search:Search, updates:Record<string,string|undefined>={}) {
  const params = new URLSearchParams();
  for (const param of profileFields) {const v=filterValue(search,param);if(v)params.set(param,v);}
  for (const [key,value] of Object.entries(updates)) {if(value)params.set(key,value);else params.delete(key);}
  return `${root}${params.size?`?${params}`:''}`;
}
function exportHref(type:string,search:Search) {
  const query=new URLSearchParams(href(search).split('?')[1]);query.set('report',type);return `${root}/export?${query}`;
}
function Filters({search,tab,directory=false}:{search:Search;tab:Tab;directory?:boolean}) {
  const defaults=(key:string)=>filterValue(search,key)??'';
  return <form className="affiliate-filter" action={root}>
    <input type="hidden" name="tab" value={tab}/>{defaults('sort')&&<input type="hidden" name="sort" value={defaults('sort')}/>}{defaults('direction')&&<input type="hidden" name="direction" value={defaults('direction')}/>}
    {directory&&<><label>Search<input name="q" placeholder="Name, email, mobile or code" defaultValue={defaults('q')} maxLength={80}/></label>
      <label>Membership<select name="member" defaultValue={defaults('member')}><option value="">All</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
      <label>Application<select name="app" defaultValue={defaults('app')}><option value="">{tab==='applications'?'Awaiting review':'All'}</option>{['pending','more_information','approved','rejected'].map(v=><option key={v} value={v}>{titleText(v)}</option>)}</select></label>
      <label>Code<select name="code" defaultValue={defaults('code')}><option value="">All</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
      <label>Commission<select name="commission" defaultValue={defaults('commission')}><option value="">All</option><option value="outstanding">Outstanding</option><option value="paid">Paid</option></select></label></>}
    <label>Date range<select name="range" defaultValue={defaults('range')}><option value="">All time / custom</option><option value="current">This month</option><option value="previous">Previous month</option><option value="year">This year</option></select></label>
    <label>From<input type="date" name="from" defaultValue={defaults('from')}/></label><label>To<input type="date" name="to" defaultValue={defaults('to')}/></label>
    <button className="button outline">Apply filters</button><Link href={href({tab})}>Clear filters</Link>
  </form>;
}
function Table({headers,children,label}:{headers:React.ReactNode[];children:React.ReactNode;label:string}) {
  return <div className="affiliate-table-wrap" role="region" aria-label={label} tabIndex={0}><table className="affiliate-table"><thead><tr>{headers.map((head,i)=><th scope="col" key={i}>{head}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
function Empty({length,span}:{length:number;span:number}) {return length===0?<tr><td colSpan={span}>No matching records.</td></tr>:null;}
const sum=(rows:AffiliateReferralRow[],value:(row:AffiliateReferralRow)=>number)=>rows.reduce((total,row)=>total+value(row),0);
const netCommission=(row:AffiliateReferralRow)=>row.commission_status==='reversed' ? 0 : Math.max(0,(row.earned_pence??0)+row.adjustment_pence);
const outstanding=(row:AffiliateReferralRow)=>row.commission_status==='on_hold' ? 0 : netCommission(row)-row.paid_pence;
const pending=(row:AffiliateReferralRow)=>row.commission_status==='pending_verification' ? percentage(row.expected_pence,row.commission_rate) : 0;
const textStatus=(row:AffiliateDirectoryRow)=>row.archived_at?'Archived':titleText(row.status);
const codeStatus=(row:AffiliateDirectoryRow)=>row.code_active?'Active':row.code?'Inactive':'—';
function Metrics({items}:{items:[string,string|number][]}) {
  return <dl className="affiliate-metrics">{items.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
async function Dashboard({search,settings}:{search:Search;settings:AffiliateState}) {
  const db=affiliateDb(),range=dateRange(search);
  const [directory,referrals]=await Promise.all([
    collectRows<AffiliateDirectoryRow>((a,b)=>directoryQuery(search).range(a,b)),referralReport(search,undefined,'paid_at'),
  ]);
  const selected=referrals.filter(r=>r.qualified);
  const manualTransfers=await collectRows<Transfer>((a,b)=>{
    let query=db.from('icsh_affiliate_payments').select('*').eq('status','paid').order('actual_date').order('id');
    if(range.from)query=query.gte('actual_date',dateTextForQuery(range.from));if(range.to)query=query.lt('actual_date',dateTextForQuery(range.to));
    return query.range(a,b);
  });
  const paid=manualTransfers.reduce((total,r)=>total+r.amount_pence,0);
  const counts=new Map<string,number>(),months=new Map<string,number>();
  for(const row of selected)counts.set(row.affiliate_id,(counts.get(row.affiliate_id)??0)+1);
  for(const row of selected.filter(r=>r.paid_at)){
    const month=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit'}).format(new Date(row.paid_at!));
    months.set(month,(months.get(month)??0)+1);
  }
  const monthly=[...months].sort(([a],[b])=>a.localeCompare(b)).slice(-12),max=Math.max(1,...monthly.map(([,n])=>n));
  const ids=[...counts].sort(([,a],[,b])=>b-a).slice(0,10);
  const names=ids.length?unwrap(await db.from('icsh_affiliates').select('id,full_name').in('id',ids.map(([id])=>id)))??[]:[];
  return <><Filters search={search} tab="dashboard"/><Metrics items={[
      ['Affiliate applications',directory.length],['Pending applications',directory.filter(r=>['pending','more_information'].includes(r.status)).length],
      ['Approved affiliates',directory.filter(r=>r.status==='approved'&&!r.archived_at).length],['Active referral codes',directory.filter(r=>r.code_active).length],
      ['Inactive referral codes',directory.filter(r=>r.code&&!r.code_active).length],['Successful paid referrals',selected.length],
      ['Membership revenue',pounds(sum(selected,r=>r.received_pence-r.refunded_pence))],['Discounts awarded',pounds(sum(selected,r=>r.discount))],
      ['Commission earned',pounds(sum(selected,netCommission))],['Pending verification',pounds(sum(referrals,pending))],
      ['Unpaid commission',pounds(sum(referrals,outstanding))],['Commission paid',pounds(paid)],['Next scheduled payment',dateText(nextScheduledDay(settings.payment_day))],
    ]}/><div className="affiliate-grid"><section className="panel"><h3>Monthly referral performance</h3>{monthly.length===0?<p>No qualifying referrals yet.</p>:
      <ol className="affiliate-chart">{monthly.map(([month,n])=><li key={month}><span>{month}</span><meter min={0} max={max} value={n} aria-label={`${month}, ${n} qualifying referrals`}/><strong>{n}</strong></li>)}</ol>}</section>
      <section className="panel"><h3>Top affiliates</h3><Table label="Top affiliates" headers={['Affiliate','Paid referrals']}>{ids.map(([id,count])=><tr key={id}><td><Link href={href(search,{affiliate:id})}>{names.find(n=>n.id===id)?.full_name??'Affiliate'}</Link></td><td>{count}</td></tr>)}<Empty length={ids.length} span={2}/></Table></section></div></>;
}
const dateTextForQuery=(date:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(date));

async function Directory({search,tab}:{search:Search;tab:'applications'|'affiliates'}) {
  const raw=Number(filterValue(search,'page')||1),page=Number.isSafeInteger(raw)?Math.min(Math.max(raw,1),100000):1;
  const result=await directoryQuery(search,tab==='applications').range((page-1)*perPage,page*perPage-1);
  const rows=unwrap(result) as AffiliateDirectoryRow[], total=result.count??0;
  const heading=(label:string,column:string)=><Link href={href(search,{sort:column,page:undefined,direction:filterValue(search,'sort')===column&&filterValue(search,'direction')!=='desc'?'desc':'asc'})}>{label}</Link>;
  return <><Filters search={search} tab={tab} directory/><p><Link href={exportHref('affiliates',search)}>Download CSV</Link></p>
    <Table label="Affiliates" headers={[heading('Affiliate','full_name'),heading('Email address','email'),heading('Contact number','mobile'),heading('Referral code','code'),heading('Membership','membership_active'),heading('Application','status'),'Code status','Bank details','Date joined',heading('Paid referrals','referrals'),heading('Commission','earned'),heading('Paid','paid'),heading('Outstanding','outstanding'),'Actions']}>
      {rows.map(row=><tr key={row.id}><th scope="row"><Link href={href(search,{affiliate:row.id})}>{row.full_name}</Link></th><td>{row.email}</td><td>{row.mobile}</td><td>{row.code??'—'}</td><td>{row.membership_active?'Active':'Inactive'}</td><td>{textStatus(row)}</td><td>{codeStatus(row)}</td><td>{titleText(row.bank_status)}</td><td>{dateText(row.approved_at)}</td><td>{row.referrals}</td><td>{pounds(row.earned)}</td><td>{pounds(row.paid)}</td><td>{pounds(row.outstanding)}</td><td><Link href={href(search,{affiliate:row.id})}>{tab==='applications'?'Review':'View profile'}</Link></td></tr>)}
      <Empty length={rows.length} span={14}/>
    </Table><nav className="affiliate-actions" aria-label="Affiliate pages">{page>1&&<Link href={href(search,{page:String(page-1)})}>Previous</Link>}<span>{total===0?'0 results':`${(page-1)*perPage+1}–${Math.min(page*perPage,total)} of ${total}`}</span>{page*perPage<total&&<Link href={href(search,{page:String(page+1)})}>Next</Link>}</nav></>;
}

function CommissionTable({rows,finance=false}:{rows:AffiliateReferralRow[];finance?:boolean}) {
  return <Table label="Referral commissions" headers={['Member name','Membership','Joined','Original fee','Discount','Amount paid','Membership payment','Commission rate','Commission','Commission status','Payment date','Payment batch',...(finance?['Adjustment']:[])]}>
    {rows.map(row=><tr key={row.application_id}><td>{row.member_name}</td><td>{titleText(row.category)}</td><td>{dateText(row.joining_date)}</td><td>{pounds(row.original_fee)}</td><td>{pounds(row.discount)}</td><td>{pounds(row.received_pence-row.refunded_pence)}</td><td>{titleText(row.payment_status)}</td><td>{row.commission_rate/100}%</td><td>{row.earned_pence===null?'—':pounds(netCommission(row))}</td><td>{titleText(row.commission_status)}</td><td>{dateText(row.payment_date)}</td><td>{row.batch_period?.slice(0,7)??'—'}</td>
      {finance&&<td>{row.earned_pence!==null&&<details><summary>Adjust commission</summary><AdminAction action="adjust" id={row.application_id} label="Save adjustment" confirm="Confirm this commission adjustment?"><label>Adjustment in pence<input type="number" required name="amount" defaultValue={row.adjustment_pence}/></label><label>Reason<textarea required name="note" maxLength={1000}/></label></AdminAction></details>}</td>}</tr>)}
    <Empty length={rows.length} span={finance?13:12}/>
  </Table>;
}
function ShortAction({action,id,label,confirm}:{action:string;id:string;label:string;confirm?:string}) {return <AdminAction action={action} id={id} label={label} confirm={confirm}/>;}
async function Profile({id,search,administrator,finance,settings}:{id:string;search:Search;administrator:boolean;finance:boolean;settings:AffiliateState}) {
  if(!z.uuid().safeParse(id).success)notFound();
  const db=affiliateDb();
  const [row,referrals,logs,payments,codes]=await Promise.all([
    db.from('icsh_affiliate_directory').select('*').eq('id',id).maybeSingle(),referralReport({},id),
    db.from('icsh_affiliate_audit').select('id,action,summary,actor,created_at').eq('affiliate_id',id).order('created_at',{ascending:false}).limit(100),
    db.from('icsh_affiliate_payments').select('*,batch:icsh_affiliate_batches(period),items:icsh_affiliate_payment_items(application_id,amount_pence)').eq('affiliate_id',id).order('created_at',{ascending:false}),
    db.from('icsh_affiliate_codes').select('*').eq('affiliate_id',id).order('created_at',{ascending:false}),
  ]);
  const person=unwrap(row) as AffiliateDirectoryRow|null;if(!person)notFound();
  const history=unwrap(payments)??[],events=unwrap(logs)??[],codeHistory=unwrap(codes) as AffiliateCode[];
  const selected=referrals.filter(r=>r.qualified);
  const bank=person.bank_id;
  return <><p><Link href={href(search)}>← Back</Link></p><h2>{person.full_name}</h2><div className="affiliate-grid">
    <section className="panel"><h3>Affiliate information</h3><dl className="affiliate-details">{([
      ['Email',person.email],['Contact number',person.mobile],['Zoho Bigin ID',person.bigin_member_id],['Membership',person.membership_active?'Active':'Inactive'],
      ['Membership expiry',dateText(person.membership_expiry)],['Application status',textStatus(person)],['Applied',dateText(person.created_at)],['Approved',dateText(person.approved_at)],
      ['Terms accepted',person.terms_version],['Referral code',person.code??'—'],['Code status',codeStatus(person)],['Code expiry',dateText(person.expires_at)],['Bank details',titleText(person.bank_status)],
      ['Account ending',person.masked_account?`•••• ${person.masked_account}`:'—'],['Participation restriction',person.participation_hold?'Restricted':'—'],
    ]).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {person.code&&<p><label>Personal referral link<input className="affiliate-copy" readOnly value={`https://icsh.org.uk${referralLink(person.code)}`}/></label></p>}
    {finance&&bank&&<><AdminAction action="reveal_bank" id={bank} label="Reveal bank details" confirm="Access to full bank details will be logged. Continue?"/>
      <AdminAction action="verify_bank" id={id} label="Mark bank details verified" confirm="Confirm you independently verified the nominated bank account?"><input type="hidden" name="bankId" value={bank}/></AdminAction>
      <AdminAction action="require_bank_update" id={id} label="Require updated bank details"><input type="hidden" name="bankId" value={bank}/></AdminAction></>}
    </section><section className="panel"><h3>Commission summary</h3><Metrics items={[
      ['Qualifying referrals',selected.length],['Membership revenue',pounds(sum(selected,r=>r.received_pence-r.refunded_pence))],['Discounts provided',pounds(sum(selected,r=>r.discount))],
      ['Commission earned',pounds(person.earned)],['Pending verification',pounds(sum(referrals,pending))],['Available for next eligible payout',pounds(Math.max(0,sum(referrals,r=>r.eligible_at&&Date.parse(r.eligible_at)<=Date.now()?outstanding(r)-r.scheduled_pence:0)))],
      ['Commission paid',pounds(person.paid)],['Adjustments',pounds(sum(referrals.filter(r=>r.earned_pence!==null),r=>netCommission(r)-percentage(r.expected_pence,r.commission_rate)))],
      ['Next scheduled payment',dateText(nextScheduledDay(settings.payment_day))],
    ]}/></section></div>
    {administrator&&!person.archived_at&&<section className="panel"><h3>Manage affiliate</h3><div className="affiliate-admin-grid">
      {['pending','more_information'].includes(person.status)&&<>
        <AdminAction action="approve" id={id} label="Approve application" confirm="Approve this application and send the referral code and secure bank details link?"><label>Custom code (optional)<input name="code" maxLength={32}/></label><label>Internal note<input name="note" maxLength={2000}/></label></AdminAction>
        <AdminAction action="reject" id={id} label="Reject application" confirm="Reject this application?"><label>Internal reason<input name="note" maxLength={2000}/></label><label>Message to applicant<textarea name="message" maxLength={1000}/></label></AdminAction>
        <AdminAction action="more_information" id={id} label="Request more information"><label>Message to applicant<textarea required name="message" maxLength={1000}/></label></AdminAction>
      </>}
      {person.status==='approved'&&<><ShortAction action={person.code_active?'deactivate':'activate'} id={id} label={person.code_active?'Deactivate code':'Activate code'} confirm="Change the referral code status?"/>
        <ShortAction action="resend" id={id} label="Resend referral code"/><ShortAction action="request_bank" id={id} label="Send secure bank details request"/>
        <AdminAction action="regenerate" id={id} label="Regenerate code" confirm="Retire the existing code and issue a replacement?"><label>Custom replacement (optional)<input name="code" maxLength={32}/></label></AdminAction>
        <AdminAction action="expiry" id={id} label="Save expiry"><label>Expiry date (optional)<input name="expiry" type="date" defaultValue={person.expires_at?dateTextForQuery(person.expires_at):''}/></label></AdminAction></>}
      <ShortAction action="refresh_membership" id={id} label="Refresh Bigin membership status"/>
      <ShortAction action={person.participation_hold?'unrestrict':'restrict'} id={id} label={person.participation_hold?'Clear participation restriction':'Restrict participation'} confirm="Change permission to participate in the programme?"/>
      <ShortAction action="archive" id={id} label="Archive affiliate" confirm="Archive this affiliate and deactivate their referral code?"/>
      <AdminAction action="edit_contact" id={id} label="Save affiliate contact details"><label>Affiliate name<input name="name" required maxLength={160} defaultValue={person.full_name}/></label><label>Affiliate contact number<input name="mobile" required type="tel" maxLength={25} defaultValue={person.mobile}/></label></AdminAction>
      <AdminAction action="note" id={id} label="Add internal note"><label>Note<textarea required name="note" maxLength={2000}/></label></AdminAction>
    </div></section>}
    <h3>Recruited members</h3><CommissionTable rows={referrals.filter(row=>row.paid_at)} finance={finance}/>
    <h3>Payment history</h3><Table label="Payment history" headers={['Period','Batch reference','Referrals','Transferred','Transfer date','Bank reference','Status','Recorded by']}>
      {history.map(p=><tr key={p.id}><td>{p.batch?.period?.slice(0,7)??'—'}</td><td>{String(p.batch_id).slice(0,8)}</td><td>{p.items?.filter((item:PaymentItem)=>item.amount_pence>0).length??0}</td><td>{p.status==='paid'?pounds(p.amount_pence):'—'}</td><td>{dateText(p.actual_date)}</td><td>{p.transfer_reference??'—'}</td><td>{titleText(p.status)}</td><td>{p.recorded_by??'—'}</td></tr>)}<Empty length={history.length} span={8}/>
    </Table>
    <h3>Referral code history</h3><Table label="Referral code history" headers={['Code','Created','Expires','Retired','Successful referrals']}>
      {codeHistory.map(code=><tr key={code.id}><td>{code.code}</td><td>{dateText(code.created_at)}</td><td>{dateText(code.expires_at)}</td><td>{dateText(code.retired_at)}</td><td>{selected.filter(r=>r.code_id===code.id).length}</td></tr>)}<Empty length={codeHistory.length} span={5}/>
    </Table><h3>Activity and audit history</h3><Table label="Activity and audit history" headers={['Date','Action','Administrator','Notes']}>
      {events.map(event=><tr key={event.id}><td>{dateText(event.created_at)}</td><td>{titleText(event.action.replaceAll('.',' '))}</td><td>{event.actor??'System'}</td><td>{event.summary??'—'}</td></tr>)}<Empty length={events.length} span={4}/>
    </Table>
  </>;
}

async function Codes({search}:{search:Search}) {
  const db=affiliateDb();
  const q=filterValue(search,'q')?.trim().toUpperCase().replace(/[^A-Z0-9-]/g,'').slice(0,32);
  const [codes,refs]=await Promise.all([
    collectRows<AffiliateCode&{affiliate:{full_name:string}}>((a,b)=>{let query=db.from('icsh_affiliate_codes').select('*,affiliate:icsh_affiliates(full_name)').order('created_at',{ascending:false}).order('id');if(q)query=query.ilike('code',`%${q}%`);return query.range(a,b);}),referralReport(),
  ]);
  return <><form action={root} className="affiliate-filter"><input type="hidden" name="tab" value="referral-codes"/><label>Referral code<input name="q" defaultValue={q}/></label><button className="button outline">Search</button></form><p><Link href={exportHref('codes',search)}>Download CSV</Link></p>
    <Table label="Referral codes" headers={['Code','Affiliate','Status','Expiry','Successful referrals','Personal link']}>
      {codes.map(row=><tr key={row.id}><td>{row.code}</td><td><Link href={href(search,{affiliate:row.affiliate_id})}>{row.affiliate.full_name}</Link></td><td>{row.retired_at?'Retired':row.active&&(!row.expires_at||Date.parse(row.expires_at)>Date.now())?'Active':'Inactive'}</td><td>{dateText(row.expires_at)}</td><td>{refs.filter(r=>r.code_id===row.id&&r.qualified).length}</td><td>{!row.retired_at&&<input aria-label={`Personal link for ${row.code}`} className="affiliate-copy" readOnly value={`https://icsh.org.uk${referralLink(row.code)}`}/>}</td></tr>)}
      <Empty length={codes.length} span={6}/>
    </Table></>;
}

async function MonthlyPayments({search,finance,settings}:{search:Search;finance:boolean;settings:AffiliateState}) {
  const db=affiliateDb();
  const [batches,holidays]=await Promise.all([
    collectRows<Batch>((a,b)=>db.from('icsh_affiliate_batches').select('*').order('period',{ascending:false}).range(a,b)),holidayNames(),
  ]);
  const batch=batches.find(r=>r.id===filterValue(search,'batch'))??batches[0];
  const day=nextScheduledDay(settings.payment_day),flag=nonWorkingDate(day,holidays);
  type MonthlyTransfer = Transfer&{ affiliate:{full_name:string}; bank:{status:string;superseded_at:string|null}; items:(PaymentItem&{referral:{created_at:string;commission:{eligible_at:string}|null}})[] };
  const transfers=batch?await collectRows<MonthlyTransfer>((a,b)=>db.from('icsh_affiliate_payments')
    .select('*,affiliate:icsh_affiliates(full_name),bank:icsh_affiliate_bank_details!icsh_affiliate_payments_bank_id_affiliate_id_fkey(status,superseded_at),items:icsh_affiliate_payment_items(*,referral:icsh_affiliate_referrals(created_at,commission:icsh_affiliate_commissions(eligible_at)))')
    .eq('batch_id',batch.id).order('created_at',{ascending:false}).order('id').range(a,b)):[];
  return <><p>Next scheduled transfer date {dateText(day)}{flag?` · ${flag}`:''}. Finance records the actual bank transfer date after confirmation.</p>
    {finance&&<div className="panel"><AdminAction action="prepare" label="Prepare or refresh batch"><label>Payment month<input type="month" name="period" required defaultValue={new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit'}).format(new Date())}/></label></AdminAction></div>}
    {batches.length>0&&<nav className="affiliate-actions" aria-label="Payment batches">{batches.map(item=><Link key={item.id} aria-current={batch.id===item.id?'page':undefined} href={href(search,{batch:item.id})}>{item.period.slice(0,7).split('-').reverse().join('/')}</Link>)}</nav>}
    {batch?<><h3>Payment batch {batch.period.slice(0,7).split('-').reverse().join('/')}</h3><p>{titleText(batch.status)} · scheduled {dateText(batch.scheduled_date)} {nonWorkingDate(batch.scheduled_date,holidays)} · reference {batch.id.slice(0,8)}</p>
      <p><Link href={`${root}/export?report=payments&batch=${batch.id}`}>Download reconciliation CSV</Link></p>
      {finance&&batch.status==='draft'&&<ShortAction action="submit_batch" id={batch.id} label="Submit batch for approval" confirm="Submit these commissions for approval?"/>}
      {finance&&batch.status==='awaiting_approval'&&<ShortAction action="approve_batch" id={batch.id} label="Approve batch" confirm="Approve this batch of commissions for manual bank transfer?"/>}
      <Table label="Monthly payments" headers={['Affiliate','Referral code','Referrals','Previous balance','Current commission','Total payable','Bank status','Scheduled','Actual','Reference','Status',...(finance?['Actions']:[])]}>
        <TransferRows batch={batch} transfers={transfers} finance={finance} search={search}/><Empty length={transfers.length} span={finance?12:11}/>
      </Table></>:<p>No batches have been prepared.</p>}
  </>;
}
async function TransferRows({batch,transfers,finance,search}:{batch:Batch; transfers:(Transfer&{affiliate:{full_name:string};bank:{status:string;superseded_at:string|null};items:(PaymentItem&{referral:{created_at:string;commission:{eligible_at:string}|null}})[]})[];finance:boolean;search:Search}) {
  const ids=[...new Set(transfers.map(p=>p.affiliate_id))];
  const codeRows=ids.length?unwrap(await affiliateDb().from('icsh_affiliate_codes').select('affiliate_id,code').in('affiliate_id',ids).is('retired_at',null))??[]:[];
  return transfers.map(p=>{
    const previous=p.items.filter(i=>dateTextForQuery(i.referral.commission?.eligible_at??i.referral.created_at)<batch.period).reduce((total,i)=>total+i.amount_pence,0);
    return <tr key={p.id}><td><Link href={href(search,{affiliate:p.affiliate_id})}>{p.affiliate.full_name}</Link></td><td>{codeRows.find(c=>c.affiliate_id===p.affiliate_id)?.code??'—'}</td>
      <td>{p.items.filter(i=>i.amount_pence>0).length}</td><td>{pounds(previous)}</td><td>{pounds(p.amount_pence-previous)}</td><td>{pounds(p.amount_pence)}</td><td>{p.bank.superseded_at?'Update required':titleText(p.bank.status)}</td>
      <td>{dateText(batch.scheduled_date)}</td><td>{dateText(p.actual_date)}</td><td>{p.transfer_reference??'—'}</td><td>{titleText(p.status)}{p.failure_reason&&<small> · {p.failure_reason}</small>}</td>
      {finance&&<td>{['approved','processing','partially_completed','completed'].includes(batch.status)&&['scheduled','processing'].includes(p.status)&&<details><summary>Manage transfer</summary>
        {p.status==='scheduled'?<ShortAction action="start_transfer" id={p.id} label="Reserve transfer" confirm="Reserve this commission for the manual bank transfer?"/>:
        <><AdminAction action="reveal_bank" id={p.bank_id} label="Reveal verified bank details" confirm="Access to full bank details will be logged. Continue?"/><AdminAction action="confirm_transfer" id={p.id} label="Record completed transfer" confirm="Confirm payment was completed in the bank account?"><label>Actual transfer date<input name="actualDate" required type="date"/></label><label>Bank transfer reference<input name="reference" required maxLength={100}/></label></AdminAction></>}
        <AdminAction action="fail_transfer" id={p.id} label="Release unsuccessful transfer" confirm="Confirm the bank transfer did not take place and release these commissions for a future batch?"><label>Reason<input name="note" required maxLength={1000}/></label></AdminAction>
      </details>}</td>}</tr>;
  });
}
function Settings({settings,finance}:{settings:AffiliateState;finance:boolean}) {
  const toInput=(value:string|null)=>value?new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'Europe/London',hourCycle:'h23'}).format(new Date(value)).replace(' ','T'):'';
  if(!finance)return <Metrics items={[
    ['Programme',settings.enabled?'Enabled':'Disabled'],['Launch date',dateText(settings.starts_at)],['Referral discount',`${settings.discount_rate/100}%`],
    ['Affiliate commission',`${settings.commission_rate/100}%`],['Validation days',settings.validation_days],['Monthly payment day',settings.payment_day],['Cut-off day',settings.cutoff_day],['Minimum payout',pounds(settings.minimum_pence)],['Terms',settings.terms_version],
  ]}/>;
  return <div className="panel"><AdminAction action="settings" label="Save programme settings" confirm="Save these programme and finance settings? Saved referral rates will be kept.">
    <label className="affiliate-check"><input name="enabled" type="checkbox" defaultChecked={settings.enabled}/>Enable programme</label>
    <label className="affiliate-check"><input name="public_visible" type="checkbox" defaultChecked={settings.public_visible}/>Publish public programme page once launched</label>
    <label>Start date and time (UK)<input name="starts_at" required type="datetime-local" defaultValue={toInput(settings.starts_at)}/></label>
    <label>End date and time (UK, optional)<input name="ends_at" type="datetime-local" defaultValue={toInput(settings.ends_at)}/></label>
    <label>Discount in basis points (1,000 = 10%)<input name="discount_rate" required type="number" min={1} max={9999} defaultValue={settings.discount_rate}/></label>
    <label>Commission in basis points (1,000 = 10%)<input name="commission_rate" required type="number" min={0} max={10000} defaultValue={settings.commission_rate}/></label>
    <label className="affiliate-check"><input name="standard" type="checkbox" defaultChecked={settings.categories.includes('standard')}/>Standard memberships</label>
    <label className="affiliate-check"><input name="pensioner" type="checkbox" defaultChecked={settings.categories.includes('pensioner')}/>Pensioner memberships</label>
    <label className="affiliate-check"><input name="renewals_eligible" type="checkbox" defaultChecked={settings.renewals_eligible}/>Allow eligible renewals</label>
    <label>Validation period in days<input name="validation_days" type="number" required min={0} max={365} defaultValue={settings.validation_days}/></label>
    <label>Payment day of the month<input name="payment_day" type="number" required min={2} max={28} defaultValue={settings.payment_day}/></label>
    <label>Cut-off day of the month, 23:59 UK<input name="cutoff_day" type="number" required min={1} max={27} defaultValue={settings.cutoff_day}/></label>
    <label>Minimum payout in pence<input name="minimum_pence" type="number" required min={0} defaultValue={settings.minimum_pence}/></label>
    <label className="affiliate-check"><input name="notifications" type="checkbox" defaultChecked={settings.notifications}/>Send programme notifications</label>
    <label>Programme terms version<input name="terms_version" required maxLength={80} defaultValue={settings.terms_version}/></label>
    <label className="affiliate-check"><input name="terms_approved" type="checkbox" defaultChecked={settings.terms_approved}/>Record ICSH approval of terms, privacy information and commission arrangements</label>
  </AdminAction></div>;
}

export default async function AffiliateHub({searchParams}:{searchParams:Promise<Search>}) {
  const access=await affiliateAccess().catch(()=>null);
  if(!access)redirect(`${root}/access`);
  const search=await searchParams, requested=filterValue(search,'tab');
  const tab:Tab=requested&&Object.hasOwn(tabs,requested)?requested as Tab:'dashboard';
  const affiliate=filterValue(search,'affiliate');
  const finance=access.role==='finance'&&access.financeVerified,administrator=access.role==='administrator';
  const settings=await affiliateSettings();
  return <><PageHero label="ICSH · Organisers" title="Affiliate Hub" description="Manage applications, referral codes and commission payments."/>
    <section className="section white"><div className="wrap affiliate-hub">
      <div className="affiliate-actions"><Link href="/admin">Organiser workspace</Link><form action={signOutAffiliate}><button className="button outline">Sign out</button></form></div>
      <nav className="affiliate-nav" aria-label="Affiliate Hub">{Object.entries(tabs).map(([key,label])=><Link key={key} href={href({tab:key})} aria-current={key===tab?'page':undefined}>{label}</Link>)}</nav>
      {access.role==='finance'&&!finance&&<p className="notice"><Link href={`${root}/access`}>Verify your authenticator</Link> to manage payments and view full bank details.</p>}
      {affiliate?<Profile id={affiliate} search={search} administrator={administrator} finance={finance} settings={settings}/>:<><h2>{tabs[tab]}</h2>
        {tab==='dashboard'&&<Dashboard search={search} settings={settings}/>}
        {(tab==='applications'||tab==='affiliates')&&<Directory search={search} tab={tab}/>}
        {tab==='referral-codes'&&<Codes search={search}/>}
        {tab==='commissions'&&<><Filters search={search} tab="commissions"/><p><Link href={exportHref('earned',search)}>Download CSV</Link></p><CommissionTable rows={await referralReport(search)} finance={finance}/></>}
        {tab==='monthly-payments'&&<MonthlyPayments search={search} finance={finance} settings={settings}/>}
        {tab==='reports'&&<><Filters search={search} tab="reports"/><ul className="affiliate-report-list">{reportTypes.map(([key,label])=><li key={key}>{label}<Link href={exportHref(key,search)}>Download CSV<span className="sr-only"> for {label}</span></Link></li>)}</ul></>}
        {tab==='settings'&&<Settings settings={settings} finance={finance}/>}
      </>}
    </div></section></>;
}
