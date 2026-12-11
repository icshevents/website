import { redirect } from 'next/navigation';
import { AffiliateLogin,FinanceAuthenticator } from '@/components/affiliates/AdminForms';
import { affiliateAccess } from '@/lib/affiliates/admin';
import '@/app/affiliate-programme/affiliate.css';

export default async function AccessPage() {
  const access=await affiliateAccess().catch(()=>null);
  if (access&&(access.role!=='finance'||access.financeVerified)) redirect('/admin/affiliates');
  const enrolled=access ? Boolean((await access.client.auth.mfa.listFactors()).data?.totp.some(f=>f.status==='verified')) : false;
  return <section className="section white"><div className="wrap reading"><h1>{access?'Verify finance access':'Affiliate Hub sign-in'}</h1>
    {access?<FinanceAuthenticator enrolled={enrolled}/>:<AffiliateLogin/>}
  </div></section>;
}
