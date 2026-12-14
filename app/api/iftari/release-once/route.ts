import { createHash } from 'node:crypto';
import { iftariBooking } from '@/lib/iftari/server';
import { bookingSource, IftariStripeClient } from '@/lib/iftari/stripe';
import { websitePaymentConfiguration } from '@/lib/payments/core';
const hash = (s:string)=>createHash('sha256').update(s).digest('hex');
export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== 'production' || Date.now() > Date.parse('2026-12-14T19:00Z') ||
      hash(request.headers.get('x-release-token') || '') !== 'c92717c1991bdaa3aeaa139da845e0a5de708cf15fa58f637eed8a5360308107') return new Response(null,{status:404});
  const id = request.headers.get('x-booking-id') || '';
  if (hash(id) !== '7855b580fd180c7e515254d492c1dd233e40e2a9cdc1d5a8c822b153b942af09') return new Response(null,{status:403});
  const b = await iftariBooking(id), config = websitePaymentConfiguration();
  if (!b || !config || config.mode !== 'live' || b.mode !== config.mode || b.account_id !== config.account ||
      b.status !== 'pending' || b.paid_at || b.payment_intent_id || b.total !== 2400 || !b.session_id ||
      hash(b.session_id) !== '0f1c8cc5a72818cf44d3c4dd8ef93340e65b800a9dd60419546acfe176bf9c84') return new Response(null,{status:409});
  const stripe = new IftariStripeClient(config);
  await stripe.client.verifyAccount();
  const session = await stripe.client.retrieve(b.session_id);
  stripe.validate(session,bookingSource(b));
  if(session.id !== b.session_id || session.status !== 'open' || session.payment_status !== 'unpaid' || session.payment_intent)
    return new Response(null,{status:409});
  const result = await fetch('https://api.stripe.com/v1/checkout/sessions/'+b.session_id+'/expire',{
    method:'POST',headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'expire-'+id},body:'',cache:'no-store'
  });
  if(!result.ok) return Response.json({stripeStatus:result.status},{status:502});
  const closed = await result.json();
  stripe.validate(closed,bookingSource(b));
  return Response.json({expired:closed.id === b.session_id && closed.status === 'expired'});
}
