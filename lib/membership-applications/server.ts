import { quoteReferral } from '../affiliates/server';
import {activateFreeMembership,membershipActivation,publicActivation} from '../membership-activation/server';
import {ensureWebsiteMemberId} from '../member-ids/server';
import 'server-only';
import {validMobileProof} from '../membership-mobile/server';

import { createEventService } from '../event-forms/service.js';
import { organiserSession } from '../supabase/server';
import {checkMembershipEligibilityWithOwnerTest} from '../membership-test-eligibility';
import { searchBiginMembershipRecords, syncTestMembershipApplication } from '../zoho/server';
import { handleMembershipAdmin, handleMembershipApplications, handleMembershipReceipt, membershipFailure, type MembershipApiDependencies } from './api';
import { claimMembershipBiginSync, completeMembershipBiginSync, getMembershipApplication, listMembershipApplications, membershipExportPage, saveMembershipApplication } from './store';
import type { MembershipApplication, MembershipBiginSyncOutcome } from './model';
import {checkRetryMembershipEligibility,resumeUnpaidApplication,retryReceiptAllowed} from './retry-server';
import {membershipTestPricingEnabled,savedOwnerTestRate} from '../membership-test-pricing';
import {membershipTypeForApplication} from '../membership-type';

async function sync(application: MembershipApplication): Promise<MembershipBiginSyncOutcome> {
  if (!['new', 'renewal'].includes(application.answers.kind) || (!application.answers.referral&&![0, 1500, 2000].includes(application.feePence)&&!savedOwnerTestRate(application))) return { status: 'failed', errorCode: 'INVALID_APPLICATION' };
  try{membershipTypeForApplication(application);}catch{return {status:'failed',errorCode:'MEMBERSHIP_CATEGORY_INVALID'};}
  if (!application.biginRecordId) {
    const eligibility = await checkMembershipEligibilityWithOwnerTest({ kind: application.answers.kind as 'new' | 'renewal', firstName: application.answers.firstName, lastName: application.answers.lastName, email: application.answers.email, mobile: application.answers.mobile }, searchBiginMembershipRecords,process.env);
    if (eligibility.status !== 'allowed') return { status: 'review_required', errorCode: 'BIGIN_MATCH_REVIEW_REQUIRED' };
  }
  const result = await syncTestMembershipApplication({
    id: application.id, kind: application.answers.kind as 'new' | 'renewal', mode: application.mode, testData: application.testData,
    applicant: application.answers, annualFee: (application.answers.referral?.originalFee ?? application.feePence) / 100 as 0 | 1 | 15 | 20, category:application.category as 'standard'|'pensioner'|'student',
    biginContactId: application.biginRecordId,
    // The database cannot claim an unknown creation without a saved Contact ID.
    // A saved ID always causes readback only, never another Contact POST.
  });
  switch (result.status) {
    case 'writes_disabled': return { status: 'awaiting_authorisation', errorCode: 'BIGIN_AUTHORISATION_REQUIRED' };
    case 'review_required': return { status: 'review_required', errorCode: result.reason.toUpperCase() };
    case 'synced': try{await ensureWebsiteMemberId(application,result.contactId);}catch{console.error('ICSH_MEMBER_ID_PENDING');}return { status: 'synced', biginRecordId: result.contactId };
    case 'created_unverified': return { status: 'outcome_unknown', biginRecordId: result.contactId, errorCode: result.code };
    case 'failed': return { status: 'failed', errorCode: result.code };
    case 'outcome_unknown': return { status: 'outcome_unknown', errorCode: result.code };
  }
}

function dependencies(): MembershipApiDependencies {
  const db = createEventService();
  const secret = process.env.SUPABASE_SECRET_KEY ?? '';
  return {
    secret,
    checkIdentity: checkRetryMembershipEligibility,
    quoteReferral:(code,identity,category,originalFee)=>quoteReferral(code,identity,category,originalFee,false),
    verifyMobileChange:validMobileProof,
    resume: resumeUnpaidApplication,
    retryReceipt: retryReceiptAllowed,
    available: async () => {
      const check = await db.from('icsh_membership_applications').select('id', { head: true, count: 'exact' });
      return !check.error;
    },
    rateLimit: async (key, maximum) => {
      const result = await db.rpc('icsh_event_rate_limit', { p_key: key, p_max: maximum });
      if (result.error) throw new Error('Membership rate limit unavailable');
      return result.data === true;
    },
    save: input => saveMembershipApplication(input, db),
    get: async id => {const app=await getMembershipApplication(id,db);return app?.deletedAt?null:app;},
    list: () => listMembershipApplications(100, db),
    session: organiserSession,
    claim: (id, claimId) => claimMembershipBiginSync(id, claimId, db),
    complete: (id, claimId, outcome) => completeMembershipBiginSync(id, claimId, outcome, db),
    sync,
    writesEnabled: process.env.ZOHO_BIGIN_MEMBERSHIP_WRITES_ENABLED === 'true',
    whatsappInvitationsEnabled: process.env.ZOHO_BIGIN_WHATSAPP_INVITATIONS_ENABLED === 'true',
    whatsappOwnerTestOnly: process.env.ZOHO_BIGIN_WHATSAPP_RELEASE_MODE==='owner-test',
    testPricingEnabled: membershipTestPricingEnabled(process.env),
  };
}

export async function runMembershipApplications(request: Request) {
  try { return await freeMembershipResponse(await handleMembershipApplications(request, dependencies())); }
  catch (error) { return membershipFailure(error); }
}
export async function runMembershipReceipt(request: Request, id: string) {
  try { return await freeMembershipResponse(await handleMembershipReceipt(request, id, dependencies())); }
  catch (error) { return membershipFailure(error); }
}
export async function runMembershipAdmin(request: Request, id?: string) {
  try { return await handleMembershipAdmin(request, id, dependencies()); }
  catch (error) { return membershipFailure(error, 'delivery'); }
}

/** Called only after the page has verified the organiser session. */
export async function membershipApplicationsForOrganiser() {
  const rows:MembershipApplication[]=[],cutoff=new Date().toISOString();let cursor:{createdAt:string;id:string}|null=null;
  for(;;){const page=await membershipExportPage(cutoff,cursor,createEventService());rows.push(...page);if(page.length<100)return rows;const last=page[page.length-1];cursor={createdAt:last.createdAt,id:last.id};}
}


/** Only a saved, authorised submission/receipt can reveal its activation state. */
async function freeMembershipResponse(response:Response){
 if(!response.ok)return response;
 const body=await response.clone().json().catch(()=>null),app=body?.application;
 if(!app||app.feePence!==0||app.mode!=='live')return response;
 try{await activateFreeMembership(app.id);}catch{console.error('ICSH_FREE_MEMBERSHIP_ACTIVATION_PENDING');}
 const activation=await membershipActivation(app.id).catch(()=>null);
 return Response.json({...body,application:{...app,activation:publicActivation(activation)}},{status:response.status,headers:response.headers});
}
