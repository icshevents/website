import { after } from 'next/server';
import { z } from 'zod';
import { AffiliateError, deliverAffiliateMail, publicAffiliateAction, publicAffiliateInput, quoteReferral, rateLimitAffiliate } from '@/lib/affiliates/server';
import { referralMessage } from '@/lib/affiliates/core';
import { parseMembershipIdentity } from '@/lib/membership-eligibility';
import { getQuote, EMPTY_ANSWERS } from '@/lib/membership-validation';
import { londonDate } from '@/lib/membership';

const headers = {'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
const quoteInput = z.object({ action:z.literal('quote'), code:z.string().max(32), identity:z.unknown(), dob:z.string().max(10), education:z.enum(['','yes','no']) });
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin || !request.headers.get('content-type')?.startsWith('application/json')) {
    return Response.json({error:'Open the form on the ICSH website.'},{status:403,headers});
  }
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new AffiliateError('Review the form and try again.');
    let size=0;
    const parts: Uint8Array[]=[];
    try {
      for (;;) {
        const part=await reader.read();
        if (part.done) break;
        size+=part.value.byteLength;
        if (size>4096) { await reader.cancel(); throw new AffiliateError('This submission is too large.',413); }
        parts.push(part.value);
      }
    } finally { reader.releaseLock(); }
    const raw: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'));
    const quote = quoteInput.safeParse(raw);
    if (quote.success) {
      await rateLimitAffiliate(request,'quote');
      let identity;
      try { identity=parseMembershipIdentity(quote.data.identity); } catch { throw new AffiliateError(referralMessage); }
      const membership = getQuote({...EMPTY_ANSWERS,dob:quote.data.dob,education:quote.data.education},londonDate());
      const result = membership && await quoteReferral(quote.data.code,identity,membership.category,membership.fee*100);
      if (!result) throw new AffiliateError(referralMessage,409);
      return Response.json({originalFee:result.originalFee,discount:result.discount,total:result.originalFee-result.discount},{headers});
    }
    const parsed=publicAffiliateInput.safeParse(raw);
    if (!parsed.success) throw new AffiliateError('Check the required fields and try again.');
    await rateLimitAffiliate(request,parsed.data.action,parsed.data.email);
    const result=await publicAffiliateAction(parsed.data);
    after(async()=>{try{await deliverAffiliateMail(8);}catch{console.error('ICSH_AFFILIATE_MAIL_PENDING');}});
    return Response.json(result,{headers});
  } catch(error) {
    return Response.json({error:error instanceof AffiliateError ? error.message : error instanceof SyntaxError ? 'Review the form and try again.' : 'The Affiliate Programme is temporarily unavailable.'},
      {status:error instanceof AffiliateError ? error.status : error instanceof SyntaxError ? 400 : 503,headers});
  }
}
