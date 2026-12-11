'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { affiliateAccess } from '@/lib/affiliates/admin';

export async function signIn(_previous:{message?:string},data:FormData) {
  const client=await createSupabaseServerClient(true);
  if (!client) return {message:'Affiliate Hub sign-in is temporarily unavailable.'};
  const email=String(data.get('email')??'').trim(),password=String(data.get('password')??'');
  if (email.length>254||!email.includes('@')||!password||password.length>256) return {message:'Check your email address and password.'};
  const {error}=await client.auth.signInWithPassword({email,password});
  if (error) return {message:'Sign-in was unsuccessful. Check your details and try again.'};
  const access=await affiliateAccess(true).catch(()=>null);
  if (!access) {await client.auth.signOut({scope:'local'});return {message:'This account does not have access to the Affiliate Hub.'};}
  redirect('/admin/affiliates');
}
export async function signOutAffiliate() {
  const client=await createSupabaseServerClient(true);
  await client?.auth.signOut({scope:'local'});
  redirect('/admin/affiliates/access');
}

type MfaState={factor?:string;secret?:string;message?:string};
export async function enableAuthenticator(_previous:MfaState,data:FormData):Promise<MfaState> {
  const access=await affiliateAccess(true).catch(()=>null);
  if (access?.role!=='finance') return {message:'Finance access is required.'};
  const mfa=access.client.auth.mfa;
  const factors=await mfa.listFactors();
  const factor=factors.data?.totp.find(item=>item.status==='verified');
  if (data.get('setup')==='yes'&&!factor) {
    const enrol=await mfa.enroll({factorType:'totp',friendlyName:'ICSH Affiliate Hub'});
    if (enrol.error||!enrol.data) return {message:'Setup could not be completed. If you already started, confirm your existing setup or contact ICSH.'};
    return {factor:enrol.data.id,secret:enrol.data.totp.secret};
  }
  const code=String(data.get('code')??'');
  const factorId=factor?.id??String(data.get('factor')??'');
  if (!/^\d{6}$/.test(code)||!/^[a-f0-9-]{36}$/i.test(factorId)) return {..._previous,message:'Enter the six-digit code from your authenticator.'};
  const result=await mfa.challengeAndVerify({factorId,code});
  if (result.error) return {..._previous,message:'The code could not be confirmed. Try the next code from your authenticator.'};
  redirect('/admin/affiliates?tab=monthly-payments');
}
