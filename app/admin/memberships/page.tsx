import MembershipSourceLinks from '@/components/MembershipSourceLinks';
import {membershipSourceLabel} from '@/lib/membership-source';
import {memberIdsForOrganiser} from '@/lib/member-ids/server';
import RetryMembershipActivation from './RetryMembershipActivation';
import {membershipActivationsForOrganiser,type MembershipActivation} from '@/lib/membership-activation/server';
import MembershipEntries from './MembershipEntries';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageHero } from '@/components/Shared';
import { organiserSession } from '@/lib/supabase/server';
import { membershipApplicationsForOrganiser } from '@/lib/membership-applications/server';
import type { MembershipApplication, MembershipBiginSyncStatus } from '@/lib/membership-applications/model';
import SyncApplication from './SyncApplication';
import {membershipPaymentsForOrganiser} from '@/lib/membership-payments/server';
import type {PaymentRow} from '@/lib/membership-payments/core';
import styles from './memberships.module.css';

export const dynamic = 'force-dynamic';
const statuses: Record<MembershipBiginSyncStatus, string> = {
  awaiting_authorisation: 'Saved on website · Bigin authorisation pending',
  ready: 'Ready for organiser review', syncing: 'Bigin check in progress',
  synced: 'Contact verified in Bigin', review_required: 'Manual review required',
  outcome_unknown: 'Bigin result needs verification', failed: 'Bigin check unsuccessful · application saved',
};

export default async function MembershipApplications() {
  const session = await organiserSession();
  if (session.status === 'signed-out') redirect('/admin/sign-in');
  if (session.status !== 'organiser') return <><PageHero label="ICSH · Organisers" title="Membership applications" description="Your organiser access could not be confirmed."/><section className="section white"><div className="wrap"><Link href="/admin/membership" className="button outline">Return to organiser workspace</Link></div></section></>;
  let applications: MembershipApplication[] = [];
  let unavailable = false;
  try { applications = await membershipApplicationsForOrganiser(); } catch { unavailable = true; }
  let payments=new Map<string,PaymentRow>();
  let paymentsUnavailable=false;
  try{for(let i=0;i<applications.length;i+=100){for(const [id,value] of await membershipPaymentsForOrganiser(applications.slice(i,i+100).map(a=>a.id)))payments.set(id,value);}}catch{paymentsUnavailable=true;}
  let activations=new Map<string,MembershipActivation>();let activationUnavailable=false;
  try{for(let i=0;i<applications.length;i+=100){for(const [id,value] of await membershipActivationsForOrganiser(applications.slice(i,i+100).map(a=>a.id)))activations.set(id,value);}}catch{activationUnavailable=true;}
  let memberIds=new Map<string,string>();try{for(let i=0;i<applications.length;i+=100){for(const [id,value] of await memberIdsForOrganiser(applications.slice(i,i+100).flatMap(a=>a.biginRecordId?[a.biginRecordId]:[])))memberIds.set(id,value);}}catch{/* Keep organiser records available during an ID service interruption. */}
  const sourceTotals=new Map<string,{source:string;newApplications:number;renewals:number;completed:number}>();
  for(const a of applications){
    if(a.mode!=='live'||a.testData)continue;
    const source=membershipSourceLabel(a.answers.source);
    const row=sourceTotals.get(source)||{source,newApplications:0,renewals:0,completed:0};
    if(a.answers.kind==='renewal')row.renewals++;else row.newApplications++;
    if(activations.get(a.id)?.status==='active'&&(a.paymentStatus==='not_required'||payments.get(a.id)?.status==='paid'))row.completed++;
    sourceTotals.set(source,row);
  }
  const writesEnabled = process.env.ZOHO_BIGIN_MEMBERSHIP_WRITES_ENABLED === 'true';
  return <>
    <PageHero label="ICSH · Organisers" title="Membership applications" description="Review saved applications and their separate Bigin delivery status."/>
    <section className="section white"><div className={`wrap ${styles.workspace}`}>
      <div className="organiser-toolbar"><Link className="text-link" href="/admin/membership">← Admin Hub</Link><div className={styles.toolbarLinks}><Link className="button outline" href="/membership">Open membership form</Link></div></div>
      <MembershipSourceLinks/>
      <details className={`notice ${styles.guidance}`}><summary>How applications, payment and activation work</summary><strong>New applications send to Bigin automatically.</strong><p>Saving an application does not activate membership or take payment. Verified paid memberships automatically activate the matching Bigin contact for 12 months from the UK payment date. Identity or current-term conflicts require review. Eligible free student memberships activate automatically after the saved details are verified. New applications automatically send name, email, mobile and an Inactive membership status to Bigin. Full answers and declarations remain in this private application record.</p>{!writesEnabled ? <p><strong>Bigin contact creation is awaiting authorisation.</strong> Applications are saved here and have not been sent to Bigin. <Link href="/admin/connections">Open Zoho connection settings</Link>.</p> : <p>A new application initially creates an opted-out Contact with Membership Status: Inactive. After verified payment, the matching Contact is updated to Active and Completed with start and expiry dates. Communication consent is unchanged.</p>}</details>
      {unavailable ? <div className="notice" role="alert">The membership application store is unavailable. Please retry shortly.</div> : applications.length === 0 ? <div className="panel"><h2>No saved membership applications yet</h2><p>Applications completed in the earlier on-screen form were not sent or saved. New submissions appear here after the website confirms they have been saved.</p></div> : <>
        <p>Showing {applications.length} saved application{applications.length === 1 ? '' : 's'}.</p>
        <details className="panel"><summary>Membership results by source</summary><p>Based on the saved applications shown below (latest 100 maximum), excluding historical tests. Completed means active with verified payment, or confirmed free activation. Source labels show how the form was opened; they do not measure email delivery, opens or click-through rates. Untagged and historical sources remain unknown.</p>{paymentsUnavailable||activationUnavailable?<p role="status">Completion totals are unavailable while payment or activation records cannot be checked.</p>:<table><thead><tr><th>Source</th><th>New applications</th><th>Renewal applications</th><th>Completed memberships</th></tr></thead><tbody>{[...sourceTotals.values()].map(row=><tr key={row.source}><td>{row.source}</td><td>{row.newApplications}</td><td>{row.renewals}</td><td>{row.completed}</td></tr>)}</tbody></table>}</details>
        <MembershipEntries entries={applications.map(application => {
          const payment=payments.get(application.id),activation=activations.get(application.id);
          const active=activation?.status==='active';
          const paymentTest=application.feePence===100;
          const paymentLabels:Record<string,string>={pending:'Awaiting Stripe payment',paid:'Stripe payment confirmed · activation pending',failed:'Stripe payment failed',expired:'Stripe checkout expired',refunded:'Stripe payment refunded · review required',partially_refunded:'Partial Stripe refund · review required',disputed:'Stripe payment disputed · review required'};
          const knownContact = Boolean(application.biginRecordId);
          const interrupted = application.biginSyncStatus === 'syncing' && Boolean(application.syncLeaseUntil && Date.parse(application.syncLeaseUntil) <= Date.now());
          const blocked = !writesEnabled || ['synced', 'review_required'].includes(application.biginSyncStatus) || (application.biginSyncStatus === 'syncing' && !interrupted) || (application.biginSyncStatus === 'outcome_unknown' && !knownContact);
          const amount = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(application.feePence / 100);
          const paymentLabel=application.paymentStatus==='not_required'
            ?'No payment required'
            :payment?(payment.status==='paid'&&active?'Stripe payment confirmed':paymentLabels[payment.status]||'Payment needs review')
            :paymentsUnavailable?'Payment status unavailable · check Stripe':'Awaiting payment';
          const membershipLabel=active?`${activation.start_date} to ${activation.expiry_date}`:activationUnavailable?'Activation status unavailable · check Bigin':activation?.status==='review_required'?'Activation needs organiser review':payment?.status==='paid'?'Payment verified · automatic activation pending':'Not activated · no start or expiry assigned';
          const received=new Date(application.createdAt);
          const categories:Record<string,string>={standard:'Standard',pensioner:'Senior Member Rate',student:'Student'};
          return {values:{Source:membershipSourceLabel(application.answers.source),'Source evidence':application.answers.source?.method||'not_recorded',Reference:application.reference,'First name':application.answers.firstName,'Last name':application.answers.lastName,Email:application.answers.email,Mobile:application.answers.mobile,'Date of birth':application.answers.dob,'Application type':application.answers.kind,Category:categories[application.category]||application.category,'Fee (GBP)':(application.feePence/100).toFixed(2),'Payment status':paymentLabel,'Verified payment (UK)':payment?.paid_at?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(payment.paid_at)):'','Membership start':active?activation.start_date:'','Membership expiry':active?activation.expiry_date:'',Mode:application.mode,'Membership status':membershipLabel,'Bigin delivery status':statuses[application.biginSyncStatus],'Bigin contact ID':application.biginRecordId||'','Member ID':application.biginRecordId?memberIds.get(application.biginRecordId)||'':'','Received (UK)':new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(received),...Object.fromEntries(Object.entries(application.answers).filter(([k])=>!['firstName','lastName','email','mobile','dob','kind'].includes(k)))},id:application.id,reference:application.reference,searchText:JSON.stringify([application.reference,application.answers,application.category,paymentLabel,membershipLabel,statuses[application.biginSyncStatus],application.biginRecordId?memberIds.get(application.biginRecordId):'']),
            member:<><strong className={styles.cellMain}>{application.answers.firstName} {application.answers.lastName}</strong><span className={styles.cellSecondary}>{application.reference}</span><span className={styles.cellSecondary}>{application.biginRecordId?memberIds.get(application.biginRecordId)||'Member ID pending':'Contact pending'}{application.mode==='test'?' · Historical test':''}</span></>,
            contact:<><span className={styles.cellMain}>{application.answers.email}</span><span className={styles.cellSecondary}>{application.answers.mobile}</span></>,
            application:<><span className={styles.cellMain}>{application.answers.kind==='renewal'?'Renewal':'New application'}</span><span className={styles.cellSecondary}>{paymentTest?'Historical payment test':categories[application.category]||application.category}</span><strong className={styles.cellSecondary}>{amount}</strong></>,
            source:<span>{membershipSourceLabel(application.answers.source)}</span>,
            payment:<span>{paymentLabel}</span>,
            membership:<><span className={styles.cellMain}>{active?'Active membership':activation?.status==='review_required'?'Review required':'Activation pending'}</span><span className={styles.cellSecondary}>{membershipLabel}</span><span className={styles.cellSecondary}>{interrupted?'Bigin check interrupted':statuses[application.biginSyncStatus]}</span></>,
            received:<><span>{new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'Europe/London'}).format(received)}</span><span className={styles.cellSecondary}>{new Intl.DateTimeFormat('en-GB',{timeStyle:'short',timeZone:'Europe/London'}).format(received)}</span></>,
            content:<article className={`panel ${styles.application}`} key={application.id}>
            <div className={styles.heading}><div><span className="eyebrow">{application.reference}</span><h2>{application.answers.firstName} {application.answers.lastName}</h2></div><span className="tag">{application.mode === 'test' ? 'HISTORICAL TEST · ' : 'LIVE · '}{application.answers.kind === 'renewal' ? 'Renewal' : 'New application'}</span></div>
            <p><strong>{interrupted ? 'Bigin check was interrupted · review its result' : statuses[application.biginSyncStatus]}</strong></p>
            <dl className={styles.facts}>
              <div><dt>Source</dt><dd>{membershipSourceLabel(application.answers.source)}</dd></div>
              <div><dt>Received</dt><dd>{new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' }).format(new Date(application.createdAt))} UK time</dd></div>
              <div><dt>Email</dt><dd>{application.answers.email}</dd></div>
              <div><dt>Mobile</dt><dd>{application.answers.mobile}</dd></div>
              <div><dt>Member ID</dt><dd>{application.biginRecordId?memberIds.get(application.biginRecordId)||'Pending assignment':'Awaiting contact confirmation'}</dd></div>
              <div><dt>Category and fee</dt><dd>{paymentTest?'Historical payment test':application.category} · {amount}</dd></div>
              <div><dt>Payment</dt><dd>{paymentLabel}</dd></div>
              {payment?.paid_at?<div><dt>Verified payment time</dt><dd>{new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(payment.paid_at))} UK time</dd></div>:null}
              <div><dt>Membership dates</dt><dd>{membershipLabel}</dd></div>
              {application.biginRecordId ? <div><dt>Bigin Contact ID</dt><dd>{application.biginRecordId}</dd></div> : null}
            </dl>
            <details><summary>Review application answers</summary><dl className={styles.facts}><div><dt>Date of birth</dt><dd>{application.answers.dob}</dd></div><div><dt>Full-time education</dt><dd>{application.answers.education === 'yes' ? 'Yes' : 'No'}</dd></div><div><dt>Student declaration</dt><dd>{application.answers.studentDeclaration ? 'Confirmed' : 'Not confirmed / not required'}</dd></div>
            {application.answers.institutionName&&<div><dt>University or institution</dt><dd>{application.answers.institutionName}</dd></div>}<div><dt>Membership terms</dt><dd>{application.answers.terms ? 'Confirmed' : 'Not confirmed'}</dd></div><div><dt>Information accuracy</dt><dd>{application.answers.accuracy ? 'Confirmed' : 'Not confirmed'}</dd></div></dl></details>
            {application.lastErrorCode ? <p className="quiet-note">Review code: {application.lastErrorCode}</p> : null}
            {activation?.error_code&&<p className="quiet-note">Activation review code: {activation.error_code}</p>}
            {payment?.status==='paid'&&!active&&activation?.status!=='review_required'&&<RetryMembershipActivation id={application.id}/>}
            <SyncApplication id={application.id} disabled={blocked} verifyOnly={knownContact} interrupted={interrupted}/>
          </article>};
        })}/>
      </>}
    </div></section>
  </>;
}

