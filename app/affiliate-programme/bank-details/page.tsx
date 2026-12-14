import Link from 'next/link';
import { AffiliateBankDetails } from '@/components/affiliates/PublicForms';
import '../affiliate.css';

export const metadata = {title:'Affiliate bank details',robots:{index:false,follow:false},referrer:'no-referrer' as const};
export default function BankDetailsPage() {
  return <section className="section white"><div className="wrap reading"><h1>Affiliate bank details</h1>
    <p>Use this form to nominate the account for your ICSH commission payments. Read the <Link href="/privacy">ICSH privacy notice</Link>.</p><AffiliateBankDetails/>
  </div></section>;
}
