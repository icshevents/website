import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createEventService } from '../event-forms/service.js';
import { emailConfiguration, sendTransactionalContent } from '../form-emails/core';
import { checkMembershipEligibility, membershipMobileKey, type MembershipIdentity } from '../membership-eligibility';
import { londonDate, parseDate } from '../membership';
import { searchBiginMembershipRecords } from '../zoho/server';
import { activeProgramme, percentage, pounds, referralCode, referralLink, type ReferralSnapshot } from './core';

export const affiliateDb = createEventService;
export const programmePath = '/affiliate-programme';
const origin = 'https://icsh.org.uk';
const sender = 'events@icsh.org.uk';
const emailSchema = z.string().trim().toLowerCase().email().max(254);
const textField = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\u0000-\u001f<>]+$/u);
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export type AffiliateState = {
  id: boolean; enabled: boolean; public_visible: boolean; starts_at: string; ends_at: string | null;
  discount_rate: number; commission_rate: number; categories: string[]; renewals_eligible: boolean;
  validation_days: number; minimum_pence: number; payment_day: number; cutoff_day: number;
  updated_at: string; terms_version: string; terms_approved: boolean; notifications: boolean;
};
export type AffiliateRecord = {
  id: string; bigin_member_id: string; email: string; full_name: string; mobile: string;
  status: string; membership_active: boolean; membership_expiry: string | null; terms_version: string;
  created_at: string; approved_at: string | null; archived_at: string | null; participation_hold: boolean;
};
export type AffiliateCode = { id: string; affiliate_id: string; code: string; active: boolean; created_at: string; expires_at: string | null; retired_at: string | null };
export type AffiliateBank = { id: string; affiliate_id: string; masked_account: string; status: string; superseded_at: string | null };

export function unwrap<T>(result: { data: T; error: { code?: string; message?: string } | null }): T {
  if (result.error) throw new AffiliateError(result.error.code === '23505' ? 'This entry or reference is already in use.' :
    result.error.code === '22023' && result.error.message ? result.error.message : 'The Affiliate Hub could not complete this request. Please try again.',
    ['22023','23505'].includes(result.error.code ?? '') ? 409 : 503);
  return result.data;
}
export class AffiliateError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
export async function affiliateSettings(): Promise<AffiliateState> {
  const settings=unwrap(await affiliateDb().from('icsh_affiliate_settings').select('*').eq('id',true).single()) as AffiliateState|null;
  if(!settings)throw new AffiliateError('Affiliate Programme settings are unavailable.',503);
  return settings;
}
export async function currentProgramme() {
  try {
    const settings = await affiliateSettings();
    return settings.terms_approved && activeProgramme(settings) ? settings : null;
  } catch { return null; }
}
export async function publicProgramme() {
  const settings=await currentProgramme();
  return settings?.public_visible ? settings : null;
}
export async function affiliateById(id: string): Promise<AffiliateRecord | null> {
  return unwrap(await affiliateDb().from('icsh_affiliates').select('*').eq('id',id).maybeSingle());
}
export async function findAffiliateMember(email: string, expectedId?: string) {
  const result = await searchBiginMembershipRecords({ method:'email',email });
  const records = [...new Map(result.records.filter(row => row.email?.trim().toLowerCase() === email).map(row => [row.id,row])).values()];
  if (result.hasMore || records.length > 1 || (expectedId && records[0]?.id !== expectedId)) return { status:'review' as const };
  const record = records[0];
  if (!record) return { status:'missing' as const };
  const start = record.membershipDate?.trim(), expiry = record.membershipExpiry?.trim(), today = londonDate();
  const active = Boolean(record.membershipStatus?.trim().toLowerCase() === 'active' && start && expiry &&
    parseDate(start) && parseDate(expiry) && start <= today && today < expiry);
  return { status:active ? 'active' as const : 'inactive' as const, id:record.id, expiry:expiry && parseDate(expiry) ? expiry : null };
}

export async function quoteReferral(code: string, identity: MembershipIdentity, category: string, originalFee: number, checkApplicant = true): Promise<ReferralSnapshot | null> {
  const parsed = referralCode.safeParse(code);
  if (!parsed.success || !['standard','pensioner'].includes(category) || originalFee !== (category === 'standard' ? 2000 : 1500)) return null;
  const db = affiliateDb();
  const [settings, codeResult] = await Promise.all([
    affiliateSettings(),db.from('icsh_affiliate_codes').select('*').eq('code',parsed.data).maybeSingle(),
  ]);
  const current: AffiliateCode | null = unwrap(codeResult);
  if (!current?.active || current.retired_at || (current.expires_at && Date.parse(current.expires_at) <= Date.now()) ||
      !settings.terms_approved || !activeProgramme(settings) || !settings.categories.includes(category) ||
      (identity.kind !== 'new' && !settings.renewals_eligible)) return null;
  const affiliate = await affiliateById(current.affiliate_id);
  if (!affiliate || affiliate.status !== 'approved' || affiliate.archived_at || affiliate.participation_hold || identity.email.toLowerCase().trim() === affiliate.email) return null;
  const [member, eligible] = await Promise.all([
    findAffiliateMember(affiliate.email,affiliate.bigin_member_id),
    checkApplicant ? checkMembershipEligibility(identity,searchBiginMembershipRecords) : Promise.resolve({status:'allowed'}),
  ]);
  if (member.status !== 'active' || eligible.status !== 'allowed') return null;
  const discount = percentage(originalFee,settings.discount_rate);
  if (discount < 1 || discount >= originalFee) return null;
  return { affiliateId:affiliate.id,codeId:current.id,originalFee,discount,discountRate:settings.discount_rate,
    commissionRate:settings.commission_rate,validationDays:settings.validation_days };
}

function secretBytes(name: 'ICSH_AFFILIATE_TOKEN_KEY' | 'ICSH_AFFILIATE_BANK_KEY') {
  const raw = process.env[name] ?? '';
  if (!/^[0-9a-f]{64}$/i.test(raw)) throw new AffiliateError('The secure Affiliate Programme connection is unavailable.',503);
  return Buffer.from(raw,'hex');
}
function tokenValue(id: string, purpose: 'application' | 'bank') {
  const secret = createHmac('sha256',secretBytes('ICSH_AFFILIATE_TOKEN_KEY')).update(`${purpose}:${id}`).digest('hex');
  return purpose === 'application' ? secret.slice(0,12).toUpperCase() : secret;
}
export function newAffiliateToken(purpose: 'application' | 'bank') {
  const id = randomUUID();
  return { tokenId:id, tokenHash:hash(tokenValue(id,purpose)) };
}
export async function issueAffiliateToken(email: string, affiliateId?: string) {
  const token = newAffiliateToken(affiliateId ? 'bank' : 'application');
  unwrap(await affiliateDb().rpc('icsh_affiliate_issue_token',{ p_id:token.tokenId,p_hash:token.tokenHash,p_email:email,p_affiliate:affiliateId ?? null }));
  return token.tokenId;
}
function seal(bank: { holder:string; sortCode:string; account:string }, identity: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',secretBytes('ICSH_AFFILIATE_BANK_KEY'),iv);
  cipher.setAAD(Buffer.from(identity));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(bank),'utf8'),cipher.final()]);
  return ['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.');
}
export function openBankDetails(ciphertext: string, identity: string) {
  const [version,iv,tag,payload] = ciphertext.split('.');
  if (version !== 'v1' || !iv || !tag || !payload) throw new AffiliateError('These bank details could not be read.',503);
  const decrypt = createDecipheriv('aes-256-gcm',secretBytes('ICSH_AFFILIATE_BANK_KEY'),Buffer.from(iv,'base64url'));
  decrypt.setAAD(Buffer.from(identity));
  decrypt.setAuthTag(Buffer.from(tag,'base64url'));
  return bankFields.parse(JSON.parse(Buffer.concat([decrypt.update(Buffer.from(payload,'base64url')),decrypt.final()]).toString('utf8')));
}

export async function rateLimitAffiliate(request: Request, action: string, email?: string) {
  const db = affiliateDb();
  const address = (request.headers.get('x-vercel-forwarded-for') ?? request.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();
  const limit = async (value: string, maximum: number) => {
    const key = createHmac('sha256',process.env.SUPABASE_SECRET_KEY ?? '').update(`affiliate:${action}:${value}`).digest('hex');
    if (!unwrap(await db.rpc('icsh_event_rate_limit',{p_key:`affiliate:${key}`,p_max:maximum}))) throw new AffiliateError('Too many attempts. Please wait ten minutes and try again.',429);
  };
  await limit(address,action === 'quote' ? 35 : 15);
  if (email) await limit(`email:${email}`,action === 'verify_application' ? 8 : 4);
}
const bankFields = z.object({ holder:textField(120),sortCode:z.string().trim().regex(/^(?:\d{6}|\d{2}-\d{2}-\d{2})$/).transform(value=>value.replaceAll('-','')),account:z.string().trim().regex(/^\d{8}$/) });
export const publicAffiliateInput = z.discriminatedUnion('action',[
  z.object({action:z.literal('verify_email'),email:emailSchema}),
  z.object({action:z.literal('verify_application'),email:emailSchema,name:textField(160),mobile:textField(25),over18:z.literal(true),accepted:z.literal(true),
    terms:textField(80),tokenId:z.uuid(),code:z.string().trim().toUpperCase().regex(/^[A-F0-9]{12}$/)}),
  z.object({action:z.literal('bank_replacement'),email:emailSchema}),
  bankFields.extend({action:z.literal('submit_bank'),email:emailSchema,tokenId:z.uuid(),token:z.string().regex(/^[a-f0-9]{64}$/),correct:z.literal(true),authorised:z.literal(true)}),
]);
export async function publicAffiliateAction(input: z.infer<typeof publicAffiliateInput>) {
  const db = affiliateDb();
  if (input.action === 'bank_replacement') {
    const affiliate: AffiliateRecord | null = unwrap(await db.from('icsh_affiliates').select('*').eq('email',input.email).eq('status','approved').is('archived_at',null).maybeSingle());
    if (affiliate) await issueAffiliateToken(affiliate.email,affiliate.id);
    return { status:'requested' };
  }
  if (input.action === 'submit_bank') {
    const tokenHash=hash(input.token);
    const link = unwrap(await db.from('icsh_affiliate_tokens').select('affiliate_id').eq('id', input.tokenId).eq('token_hash',tokenHash).eq('purpose','bank').eq('email',input.email)
      .is('used_at',null).is('revoked_at',null).gt('expires_at',new Date().toISOString()).maybeSingle());
    if (!link?.affiliate_id) throw new AffiliateError('This link is invalid or has expired. Request a new link below.',409);
    const data = {holder:input.holder,sortCode:input.sortCode,account:input.account};
    const saved = unwrap(await db.rpc('icsh_affiliate_submit_bank',{p_id:input.tokenId,p_hash:tokenHash,p_email:input.email,p_ciphertext:seal(data,link.affiliate_id),p_mask:input.account.slice(-4)}));
    if (!saved) throw new AffiliateError('This link is invalid or has expired. Request a new link below.',409);
    return {status:'submitted'};
  }
  const settings = await publicProgramme();
  if (!settings) throw new AffiliateError('Applications are currently closed.',409);
  if (input.action === 'verify_email') {
    // Use the same response for every address, to keep membership and application status private.
    await findAffiliateMember(input.email);
    return {status:'verification_sent', tokenId:await issueAffiliateToken(input.email)};
  }
  const tokenHash = hash(input.code);
  const valid = unwrap(await db.from('icsh_affiliate_tokens').select('id').eq('id',input.tokenId).eq('email',input.email).eq('token_hash',tokenHash)
    .eq('purpose','application').is('used_at',null).is('revoked_at',null).gt('expires_at',new Date().toISOString()).maybeSingle());
  if (!valid) throw new AffiliateError('Check the email verification code, or request a fresh code.',409);
  if (input.terms !== settings.terms_version) throw new AffiliateError('The programme terms have changed. Reload this page to review them.',409);
  const member = await findAffiliateMember(input.email);
  if (member.status !== 'active') return {status:member.status};
  const mobile = membershipMobileKey(input.mobile);
  if (!mobile) throw new AffiliateError('Enter a valid contact number.');
  return {status:unwrap(await db.rpc('icsh_affiliate_application',{p_token:input.tokenId,p_hash:tokenHash,p_member:member.id,p_email:input.email,
    p_name:input.name,p_mobile:mobile,p_expiry:member.expiry,p_terms:settings.terms_version}))};
}

const html = (value: string) => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function mailContent(kind: string, context: Record<string,string|number>) {
  const code=String(context.code ?? '');
  const terms=`Programme information and terms: ${origin}${programmePath}`;
  const privacy=`Privacy notice: ${origin}/privacy`;
  const bankLink=`Use this secure link within 48 hours to nominate your bank account: ${origin}${programmePath}/bank-details#${context.tokenId}.${context.tokenValue}`;
  const descriptions: Record<string,[string,...string[]]> = {
    verify_email:['Verify your ICSH affiliate email',`Your verification code is ${context.tokenValue ?? ''}. It expires after 20 minutes. Enter it in the form to continue.`],
    application:['ICSH affiliate application received','We’ve received your application and will review it.',terms,privacy],
    new_application:['New ICSH affiliate application','An application is ready to review in the Affiliate Hub.',`${origin}/admin/affiliates?tab=applications`],
    approved:['Your ICSH affiliate code',`Your personal code is ${code}. Wait for our activation email before sharing it.`,`Personal referral link: ${origin}${referralLink(code)}`,...(context.tokenValue?[bankLink,privacy]:[]),terms],
    bank_request:['Set up your ICSH commission payments',bankLink,privacy],
    bank_received:['ICSH bank details received','We’ve received your details and will verify them before your commission can be paid.'],
    activated:['Your ICSH referral code is active',`Your code is ${code}. Share ${origin}${referralLink(code)} and disclose that you may earn a commission.`,terms],
    suspended:['Your ICSH referral code is inactive','Your code is currently inactive. Previously earned commissions remain on your record.'],
    reject:['ICSH affiliate application decision',String(context.message || 'We’re unable to approve your application. Reply to this email if you have questions.')],
    more_information:['More information is needed for your ICSH affiliate application',String(context.message || 'Please reply to this email so we can complete our review.')],
    referral:['You earned an ICSH referral commission',`A qualifying new membership has been paid and activated. Your commission is ${pounds(Number(context.amount))}, subject to the programme terms.`,terms],
    payment:['ICSH commission payment confirmed',`ICSH recorded your bank transfer of ${pounds(Number(context.amount))} on ${String(context.date).split('-').reverse().join('/')}.`],
    bank_reminder:['ICSH commission payment details needed','Your bank details still need to be submitted or verified. Request a secure link if you need to supply details.',`${origin}${programmePath}/bank-details`],
    batch:['ICSH affiliate payment batch ready to review',`Please review the payment batch for ${String(context.period).slice(0,7).split('-').reverse().join('/')}.`,`${origin}/admin/affiliates?tab=monthly-payments`],
  };
  const selected = descriptions[kind];
  if (!selected) throw new AffiliateError('Unsupported affiliate notification.',503);
  const [subject,...paragraphs]=selected;
  const lines=['Hello,',...paragraphs,'ICSH Team'];
  const htmlbody=lines.map(line=>{
    const address=line.match(/https:\/\/icsh\.org\.uk(?:[/#?][^\s<>]*)?$/)?.[0];
    return address?`<p>${html(line.slice(0,-address.length))}<a href="${html(address)}">${html(address.includes('/bank-details#')?'Submit bank details securely':address)}</a></p>`:`<p>${html(line)}</p>`;
  }).join('');
  return {subject,textbody:lines.join('\n\n'),htmlbody};
}

export async function deliverAffiliateMail(maximum = 20) {
  const env = {...process.env,ZOHO_TRANSACTIONAL_FROM:sender};
  if (!emailConfiguration(env)) return 0;
  const db = affiliateDb();
  const settings = await affiliateSettings();
  const jobs = unwrap(await db.rpc('icsh_affiliate_claim_mail',{p_limit:maximum})) as Array<{id:string;kind:string;context:Record<string,string|number>;recipient:string}>;
  await Promise.all(jobs.map(async job => {
    let status = 'review_required';
    let providerId: string | undefined;
    try {
      const context = {...job.context};
      const purpose = job.kind === 'verify_email' ? 'application' : job.kind === 'bank_request' || job.kind === 'approved' && context.tokenId ? 'bank' : null;
      if (purpose) {
        const id = String(context.tokenId ?? '');
        const link = unwrap(await db.from('icsh_affiliate_tokens').select('id').eq('id',id).is('revoked_at',null).is('used_at',null)
          .gt('expires_at',new Date().toISOString()).maybeSingle());
        if (link) context.tokenValue=tokenValue(id,purpose);
      }
      const verification=job.kind==='verify_email'||job.kind==='bank_request';
      if (verification && !context.tokenValue || !verification && !settings.notifications) status='cancelled';
      else {
        const result=await sendTransactionalContent(job.id,job.recipient,mailContent(job.kind,context),env,fetch,'ICSH Team');
        status=result.status;
        providerId=result.providerId;
      }
    } finally {
      unwrap(await db.from('icsh_affiliate_mail').update({status,provider_id:providerId ?? null,due_at:new Date(Date.now()+5*60_000).toISOString()}).eq('id',job.id).eq('status','sending'));
    }
  }));
  return jobs.length;
}

export async function processAffiliateOperations() {
  const db=affiliateDb();
  const settings=await affiliateSettings();
  let refreshed=0, pending=0;
  if (activeProgramme(settings)) {
    const stale=unwrap(await db.from('icsh_affiliates').select('id,email,bigin_member_id').eq('status','approved').is('archived_at',null)
      .order('membership_checked_at',{ascending:true,nullsFirst:true}).limit(20))??[];
    for (const group of [stale.slice(0,5),stale.slice(5,10),stale.slice(10,15),stale.slice(15,20)]) {
      await Promise.all(group.map(async affiliate=>{
        try {
          const member=await findAffiliateMember(affiliate.email,affiliate.bigin_member_id);
          if(member.status==='review') {pending++;return;}
          unwrap(await db.rpc('icsh_affiliate_refresh',{p_id:affiliate.id,p_active:member.status==='active',p_expiry:'expiry' in member?member.expiry:null}));
          refreshed++;
        } catch { pending++; }
      }));
    }
  }
  unwrap(await db.rpc('icsh_affiliate_reminders'));
  return {refreshed,pending,emails:await deliverAffiliateMail()};
}
