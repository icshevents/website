import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHero } from '@/components/Shared';
import { AffiliateApplication } from '@/components/affiliates/PublicForms';
import { publicProgramme } from '@/lib/affiliates/server';
import { percentage,pounds } from '@/lib/affiliates/core';
import './affiliate.css';

export const metadata = {title:'ICSH Membership Referral & Affiliate Programme'};
export const dynamic = 'force-dynamic';
const ordinal=(day:number)=>day+([11,12,13].includes(day)?'th':({1:'st',2:'nd',3:'rd'} as Record<number,string>)[day%10]??'th');
export default async function AffiliateProgramme() {
  const programme=await publicProgramme();
  if (!programme) notFound();
  const discountRate=programme.discount_rate/100,commissionRate=programme.commission_rate/100;
  const eligible=programme.categories.map(category=>category==='standard'?'Standard':'Pensioner').join(' and ');
  return <><PageHero label="ICSH Membership Referral & Affiliate Programme" title="Share the Community. Grow Together. Earn Rewards." description="Help grow the ICSH community and earn rewards by introducing new members."/>
    <section className="section white"><div className="wrap affiliate-grid"><div>
      <h2>ICSH Membership Referral &amp; Affiliate Programme</h2>
      <p>As an active ICSH member, you can apply to become an ICSH affiliate. Once approved, you will receive your own personal referral code.</p>
      <p>Every eligible new member who joins ICSH using your code will receive {discountRate}% off their membership fee, and you will earn {commissionRate}% commission on their qualifying membership payment after the discount.</p>
      <p>Your commissions will be transferred directly to your nominated bank account on the {ordinal(programme.payment_day)} of every month.</p>
      <a className="button" href="#apply">Register as an Affiliate</a>
      <h2>How it works</h2><ol><li>Apply using your registered ICSH email. You must be an active member aged 18 or over.</li><li>Once approved, submit your bank details using the secure link. ICSH will tell you when your code is active.</li><li>Share your code and let people know you may earn a commission. Verified paid referrals qualify after the membership is activated.</li></ol>
      <h2>Eligible memberships</h2><p>{eligible} memberships qualify. Free Student and Minor memberships, donations and event bookings are excluded.</p>
      <div className="affiliate-public-example"><table><caption>Illustrative membership discount and commission</caption><thead><tr><th>Membership</th><th>Fee</th><th>New member pays</th><th>You earn</th></tr></thead><tbody>
      {[['standard','Standard',2000],['pensioner','Pensioner',1500]].filter(([key])=>programme.categories.includes(String(key))).map(([key,label,fee])=>{
        const total=Number(fee)-percentage(Number(fee),programme.discount_rate);
        return <tr key={key}><th scope="row">{label}</th><td>{pounds(Number(fee))}</td><td>{pounds(total)}</td><td>{pounds(percentage(total,programme.commission_rate))}</td></tr>;
      })}</tbody></table></div>
    </div><AffiliateApplication terms={programme.terms_version}/></div></section>
    <section className="section"><div className="wrap reading"><h2>Frequently asked questions</h2>
      <details><summary>When will I be paid?</summary><p>Commission is reviewed for {programme.validation_days} days from successful payment. Qualifying commission available by the end of the {ordinal(programme.cutoff_day)} day of the month (UK time) can be included in that month’s payment run once your bank details are verified. Later balances carry forward. Weekends and UK bank holidays can affect the actual transfer date.</p></details>
      <details><summary>Can an existing member use my code?</summary><p>{programme.renewals_eligible?'The form will show whether a renewal is eligible.':'Codes are for new eligible memberships. Renewals do not qualify.'} Self-referrals and combining a referral code with another membership promotion are prohibited.</p></details>
      <details><summary>What happens if a payment is refunded?</summary><p>A refund reduces or reverses the related commission. Commission is put on hold if a payment is disputed.</p></details>
      <h2 id="programme-terms">Programme terms</h2><p>Version {programme.terms_version}</p><ul><li>Affiliates must be active ICSH members aged 18 or over, receive ICSH approval, and disclose that they may receive commission whenever they promote their code.</li><li>Use one personal referral code per registration. ICSH can suspend a code when membership ends, if it is misused or if eligibility changes. Qualified earnings remain on record.</li><li>Commission applies to the eligible membership fee paid after the discount and is calculated to the nearest penny. Each referral needs verified payment and activation. Refunds, chargebacks and duplicate or ineligible applications can reduce or reverse commission.</li><li>ICSH pays approved balances by bank transfer once verified bank details are available. If commission has already been paid and is later reversed, the adjustment is applied to future commission.</li><li>ICSH may review eligibility and change rates for future referrals. Saved qualifying referral amounts and confirmed transfers are retained for financial reconciliation.</li></ul>
      <h2>Privacy</h2><p>ICSH uses your application and membership details to check eligibility, track referrals and administer payments. After approval, ICSH collects bank details for commission transfers. Access to full banking details is restricted to authorised finance users. Read the <Link href="/privacy">ICSH privacy notice</Link>.</p>
      <p>For help with the programme, email <a href="mailto:events@icsh.org.uk">events@icsh.org.uk</a>.</p>
    </div></section></>;
}
