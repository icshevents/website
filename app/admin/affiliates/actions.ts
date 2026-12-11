'use server';

import { randomBytes } from 'node:crypto';
import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { affiliateAccess } from '@/lib/affiliates/admin';
import { affiliateById, affiliateDb, affiliateSettings, deliverAffiliateMail, findAffiliateMember, newAffiliateToken, openBankDetails, unwrap, AffiliateError } from '@/lib/affiliates/server';
import { membershipMobileKey } from '@/lib/membership-eligibility';
import { referralCode } from '@/lib/affiliates/core';

type Result = { ok?:boolean; message?:string; bank?:{holder:string;sortCode:string;account:string} };
const allowed = new Set(['approve','reject','more_information','activate','deactivate','regenerate','resend','expiry','archive','restrict','unrestrict','refresh_membership','request_bank','note','edit_contact','verify_bank','require_bank_update']);
const finance = new Set(['prepare','submit_batch','approve_batch','start_transfer','confirm_transfer','fail_transfer','adjust']);
const financial = new Set(['verify_bank','require_bank_update','reveal_bank','settings',...finance]);
const string = (data:FormData,key:string) => String(data.get(key) ?? '').trim();
const uuid = (value:string) => z.uuid().parse(value);
const optionalDate = (value:string) => value ? z.iso.date().parse(value) : null;
const number = (data:FormData,key:string,low:number,high:number) => z.coerce.number().int().min(low).max(high).parse(string(data,key));
function londonTimestamp(value:string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new AffiliateError('Enter a valid UK date and time.');
  const time=Date.parse(`${value}:00Z`);
  const format=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'Europe/London',hourCycle:'h23'});
  if (!Number.isFinite(time)) throw new AffiliateError('Enter a valid UK date and time.');
  for (const candidate of [time,time-3600000]) {
    if (format.format(new Date(candidate)).replace(' ','T')===value) return new Date(candidate).toISOString();
  }
  throw new AffiliateError('This time does not exist in the UK clock change. Choose another time.');
}
async function saveSettings(actor:string,data:FormData) {
  const before=await affiliateSettings();
  const starts_at=londonTimestamp(string(data,'starts_at'));
  const ends_at=string(data,'ends_at')?londonTimestamp(string(data,'ends_at')):null;
  const payment_day=number(data,'payment_day',2,28),cutoff_day=number(data,'cutoff_day',1,27);
  const terms_version=z.string().min(1).max(80).parse(string(data,'terms_version'));
  const terms_approved=data.has('terms_approved');
  const categories=['standard','pensioner'].filter(name=>data.has(name));
  if (starts_at<'2027-01-01T00:00:00.000Z'||ends_at&&ends_at<=starts_at||cutoff_day>=payment_day||!categories.length) throw new AffiliateError('Check the programme dates, eligible memberships and payment cut-off. The programme can open from 01/01/2027.');
  if (data.has('enabled')&&!terms_approved) throw new AffiliateError('Record approval of the programme terms before enabling applications and referral codes.');
  if (terms_version!==before.terms_version&&terms_approved) throw new AffiliateError('Save the new terms version with approval cleared, then review and approve that version.');
  const changes={enabled:data.has('enabled'),public_visible:data.has('public_visible'),starts_at,ends_at,
    discount_rate:number(data,'discount_rate',1,9999),commission_rate:number(data,'commission_rate',0,10000),validation_days:number(data,'validation_days',0,365),
    minimum_pence:number(data,'minimum_pence',0,1000000),categories,renewals_eligible:data.has('renewals_eligible'),payment_day,cutoff_day,
    notifications:data.has('notifications'),terms_version,terms_approved};
  unwrap(await affiliateDb().rpc('icsh_affiliate_save_settings',{p_actor:actor,p_settings:changes,p_version:before.updated_at}));
}

export async function affiliateAction(_old:Result,data:FormData):Promise<Result> {
  try {
    const access=await affiliateAccess();
    const action=string(data,'action');
    if (!access) throw new AffiliateError('Sign in to the Affiliate Hub.',403);
    if (financial.has(action) ? access.role!=='finance'||!access.financeVerified : access.role!=='administrator') throw new AffiliateError('Your Affiliate Hub role or authenticator verification does not permit this action.',403);
    const id=string(data,'id') ? uuid(string(data,'id')) : null;
    const db=affiliateDb(),actor=access.user.id;
    if (action==='settings') await saveSettings(actor,data);
    else if (action==='reveal_bank') {
      const row=unwrap(await db.from('icsh_affiliate_bank_details').select('id,affiliate_id,ciphertext').eq('id',id).is('superseded_at',null).maybeSingle());
      if (!row) throw new AffiliateError('Bank details have changed. Reload to view the current details.',409);
      unwrap(await db.from('icsh_affiliate_audit').insert({affiliate_id:row.affiliate_id,actor,action:'bank.revealed',entity_id:row.id}));
      return {ok:true,bank:openBankDetails(row.ciphertext,row.affiliate_id)};
    } else if (finance.has(action)) {
      const values:Record<string,unknown>={note:string(data,'note').slice(0,1000)};
      if (action==='prepare') values.period=z.iso.date().parse(`${string(data,'period')}-01`);
      if (action==='confirm_transfer') {values.actualDate=z.iso.date().parse(string(data,'actualDate'));values.reference=z.string().min(1).max(100).parse(string(data,'reference'));}
      if (action==='adjust') values.amount=number(data,'amount',-1000000,1000000);
      unwrap(await db.rpc('icsh_affiliate_finance',{p_actor:actor,p_id:id,p_action:action,p_data:values}));
    } else if (id && allowed.has(action)) {
      const row=await affiliateById(id);
      if (!row) throw new AffiliateError('Affiliate not found.',404);
      const values:Record<string,unknown>={note:string(data,'note').slice(0,2000),message:string(data,'message').slice(0,1000)};
      if (['approve','activate','refresh_membership'].includes(action)) {
        const membership=await findAffiliateMember(row.email,row.bigin_member_id);
        if (membership.status==='review') throw new AffiliateError('ICSH needs to resolve this Bigin membership match before proceeding.',409);
        values.active=membership.status==='active';values.expiry='expiry' in membership ? membership.expiry : null;
      }
      if (action==='approve'||action==='regenerate') values.code=referralCode.parse(string(data,'code')||`ICSH-REF-${randomBytes(5).toString('hex')}`);
      if (action==='approve'||action==='request_bank') Object.assign(values,newAffiliateToken('bank'));
      if (action==='expiry') values.expiresAt=optionalDate(string(data,'expiry')) ? londonTimestamp(`${string(data,'expiry')}T23:59`) : null;
      if (action==='verify_bank'||action==='require_bank_update') values.bankId=uuid(string(data,'bankId'));
      if (action==='edit_contact') {
        values.name=z.string().min(1).max(160).regex(/^[^\u0000-\u001f<>]+$/).parse(string(data,'name'));
        values.mobile=membershipMobileKey(string(data,'mobile'));
        if(!values.mobile)throw new AffiliateError('Enter a valid contact number.');
      }
      if (action==='note'&&!values.note) throw new AffiliateError('Enter a note.');
      unwrap(await db.rpc('icsh_affiliate_manage',{p_actor:actor,p_id:id,p_action:action,p_data:values}));
    } else throw new AffiliateError('This action is unavailable.');
    after(async()=>{try{await deliverAffiliateMail(10);}catch{console.error('ICSH_AFFILIATE_MAIL_PENDING');}});
    revalidatePath('/admin/affiliates');
    return {ok:true,message:'Saved.'};
  } catch(error) {
    return {message:error instanceof AffiliateError ? error.message : error instanceof z.ZodError ? 'Check the fields and try again.' : 'The request could not be confirmed. Refresh and check its status.'};
  }
}
