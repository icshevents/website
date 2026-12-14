import { currentProgramme } from '@/lib/affiliates/server';
import { referralCode } from '@/lib/affiliates/core';
import {Arrow} from '@/components/Shared';
import Link from 'next/link';
import MembershipForm from '@/components/MembershipForm';
import {MEMBERSHIP_RATES,londonDate,priceLabel} from '@/lib/membership';
import {MEMBERSHIP_PRICING} from '@/lib/membership-pricing';
import {membershipIndexingEnabled} from '@/lib/content';
import {paymentConfiguration} from '@/lib/membership-payments/server';
export const dynamic='force-dynamic';
export const metadata = {
 title: 'Membership',
 description: `Join or renew ICSH membership. Standard membership is £${MEMBERSHIP_PRICING.standardFee} for ${MEMBERSHIP_PRICING.durationMonths} months. Senior and free membership options are available.`,
 alternates: {canonical:'/membership'},
 robots: {index:membershipIndexingEnabled, follow:membershipIndexingEnabled},
};
export default async function Membership({searchParams}:{searchParams:Promise<{category?:string;ref?:string}>}) {
 const {category,ref}=await searchParams;
 const programme=await currentProgramme();
 const initialReferral=referralCode.safeParse(ref);
 return <>
  <section className="section white membership-options" id="options"><div className="wrap"><div className="section-head"><div><h1 style={{fontSize:'clamp(34px,3.4vw,48px)',margin:0}}>A full year.<br/>More ways to belong.</h1></div><p>Membership normally lasts {MEMBERSHIP_PRICING.durationMonths} months.</p></div><div className="pricing-grid">{MEMBERSHIP_RATES.map(rate=><article className={`pricing-card ${rate.id}`} key={rate.id}><span className="pricing-badge">{rate.badge}</span><h2>{rate.name}</h2><p className="pricing-eligibility">{rate.eligibility}</p><div className="pricing-amount">{priceLabel(rate.fee,false)}<small>{rate.fee===0?'for 12 months':'/ year'}</small></div><ul>{rate.benefits.map(benefit=><li key={benefit}><span aria-hidden="true">✓</span>{benefit}</li>)}</ul><Link className="button" href="#join">Join Now <Arrow/></Link></article>)}</div><p className="quiet-note">Children aged 16 and below can be included as dependants. Full-time students of any age can apply for their own free membership. Some events have separate fees and eligibility rules.</p></div></section>
  <section className="section" id="join"><div className="wrap"><div className="member-status-note" style={{marginTop:0,marginBottom:34}}><strong>Already a member?</strong><p><Link href="/my-icsh">Sign in to My ICSH for your membership card and event QR code</Link></p><p><Link href="/membership/search" target="_blank" rel="noopener noreferrer">Check your membership dates <span className="sr-only">(opens in a new tab)</span></Link> using your registered email address.</p></div><div className="section-head"><h2>Become a Member</h2>{programme?.public_visible&&<Link href="/affiliate-programme">Membership Referral &amp; Affiliate Programme</Link>}</div><MembershipForm today={londonDate()} renewal={category==='renewal'} newMember={category==='new'} paymentsEnabled={Boolean(paymentConfiguration())} referralEnabled={Boolean(programme)} referralRenewals={programme?.renewals_eligible} initialReferral={programme&&initialReferral.success?initialReferral.data:undefined}/></div></section>
  <section className="section white" id="how-it-works"><div className="wrap reading"><h2>Membership questions</h2>{[
   ['Can family members share a mobile or WhatsApp number?','Yes. Each member needs a separate email address, but family members may share the same mobile or WhatsApp number. Your email identifies your membership.'],
   ['What if I am already a member?','Choose Membership Renewal and use your existing details. Renewal opens in the final 30 days of your current term. An active membership still blocks a new-member application. Contact ICSH if your details need correcting.'],
   ['When does membership begin?','Paid membership activates after verified payment and lasts 12 months from the UK payment date. Free membership begins after confirmation from ICSH.'],
   ['Can I renew before my membership expires?','Yes, during the final 30 days. Once renewal is confirmed, 12 months are added after your existing expiry date, so you keep all remaining days.'],
   ['What if I paid in December 2025?','Membership paid in December 2025 expires on 31 December 2026, regardless of the December payment date, to honour the full 2026 membership promised. Memberships paid from January 2026 onwards follow the rolling 12-month validity.'],
   ['Can I edit my answers?','Use Back or Edit before submitting. To correct a saved application, contact ICSH with its reference.'],
   ['How is my information used?','Your details are checked against membership records and saved privately to manage your application. See our privacy information for details.'],
   ['Will membership renew automatically?','No. Each payment is for a single 12-month term.'],
  ].map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div></section>
  <section className="section white"><div className="wrap" style={{display:'flex',justifyContent:'flex-end'}}><Link className="button outline" href="/admin">Organiser workspace sign in <Arrow/></Link></div></section>
 </>
}
