import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { activeProgramme, percentage, referralCode, referralLink, validReferralAmount } from '../lib/affiliates/core.ts';
import { applicationAmount, StripeMembershipClient, verifyStripeEvent } from '../lib/membership-payments/core.ts';
import { sendTransactionalContent } from '../lib/form-emails/core.ts';

const applicationId='11111111-1111-4111-8111-111111111111';
const affiliateId='22222222-2222-4222-8222-222222222222';
const codeId='33333333-3333-4333-8333-333333333333';
const quote={affiliateId,codeId,originalFee:2000,discount:200,discountRate:1000,commissionRate:1000,validationDays:14};
const app={id:applicationId,reference:'TEST-MEM-DEMO',mode:'test',category:'standard',feePence:1800,currency:'GBP',answers:{email:'affiliate-fixture@example.invalid',referral:quote}};
const config={mode:'test',account:'acct_AffiliateTest',origin:'https://example.invalid',key:'rk_test_fixture',webhookSecret:'whsec_fixture'};
const created=Date.parse('2027-01-02T10:00:00Z')/1000;
const expectedMetadata={purpose:'icsh_website_membership_v1',application_id:applicationId,account_id:config.account,referral_id:applicationId,affiliate_id:affiliateId,referral_code_id:codeId};
const charge={id:'ch_AffiliateTest',payment_intent:'pi_AffiliateTest',paid:true,captured:true,status:'succeeded',amount:1800,currency:'gbp',livemode:false,created,amount_refunded:0,disputed:false};
const session={id:'cs_test_affiliatefixture',livemode:false,mode:'payment',currency:'gbp',amount_total:1800,client_reference_id:applicationId,
  metadata:expectedMetadata,status:'complete',payment_status:'paid',payment_intent:{id:'pi_AffiliateTest',livemode:false,status:'succeeded',amount:1800,
    amount_received:1800,currency:'gbp',latest_charge:charge}};

test('referral codes and programme dates honour UK launch, end and disabled settings',()=>{
  assert.equal(referralCode.parse(' icsh-ref-abc123 '),'ICSH-REF-ABC123');
  assert.equal(referralCode.safeParse('name@example.com').success,false);
  assert.equal(referralLink('ICSH-REF-ABC123'),'/membership?category=new&ref=ICSH-REF-ABC123#join');
  const settings={enabled:true,starts_at:'2027-01-01T00:00:00Z',ends_at:'2027-07-01T00:00:00+01:00'};
  for(const [time,isActive] of [['2026-12-31T23:59:59Z',false],['2027-01-01T00:00:00Z',true],['2027-06-30T22:59:59Z',true],['2027-06-30T23:00:00Z',false]]) {
    assert.equal(activeProgramme(settings,Date.parse(time)),isActive);
  }
  assert.equal(activeProgramme({...settings,enabled:false},Date.parse('2027-02-01')),false);
});
test('the saved commission basis is the amount paid after the discount',()=>{
  assert.equal(applicationAmount(app,config),1800);
  assert.equal(percentage(app.feePence,1000),180);
  assert.equal(applicationAmount({...app,category:'pensioner',feePence:1350,answers:{...app.answers,referral:{...quote,originalFee:1500,discount:150}}},config),1350);
  assert.equal(percentage(1350,1000),135);
  assert.equal(percentage(1355,1000),136);
  assert.equal(validReferralAmount({...quote,discount:199},2000,1801),false);
  assert.throws(()=>applicationAmount({...app,feePence:1799},config));
  assert.throws(()=>applicationAmount({...app,category:'student'},config));
  assert.throws(()=>applicationAmount({...app,category:'minor'},config));
  assert.throws(()=>applicationAmount({...app,answers:{email:app.answers.email}},config));
  assert.equal(applicationAmount({...app,feePence:2000,answers:{email:app.answers.email}},config),2000);
});
test('Stripe checkout receives validated amount and internal referral references',async()=>{
  const calls=[];
  const client=new StripeMembershipClient(config,async(url,options)=>{
    calls.push([url,options]);
    return Response.json(url.endsWith('/account') ? {id:config.account,charges_enabled:true} : session);
  });
  await client.create(app,0);
  const [url,options]=calls[1];
  assert.ok(url.endsWith('/checkout/sessions'));
  assert.equal(options.body.get('line_items[0][price_data][unit_amount]'),'1800');
  assert.equal(options.body.get('metadata[affiliate_id]'),affiliateId);
  assert.equal(options.body.get('payment_intent_data[metadata][referral_id]'),applicationId);
  assert.equal(options.body.get('payment_intent_data[metadata][commission_rate_bps]'),'1000');
  assert.equal(options.body.get('metadata[discount_pence]'),'200');
  assert.equal(options.body.get('metadata[final_fee_pence]'),'1800');
  assert.equal(options.body.has('allow_promotion_codes'),false);
  assert.equal(options.body.has('metadata[bank_account]'),false);
});
test('verified Stripe outcome rejects altered checkout, mode and attribution',()=>{
  const client=new StripeMembershipClient(config);
  assert.equal(client.verifiedOutcome(session,app).status,'paid');
  assert.equal(client.verifiedOutcome({...session,status:'expired',payment_status:'unpaid'},app).status,'expired');
  assert.equal(client.verifiedOutcome({...session,payment_status:'unpaid'},app).status,'pending');
  assert.equal(client.verifiedOutcome({...session,payment_intent:{...session.payment_intent,latest_charge:{...charge,amount_refunded:101}}},app).status,'partially_refunded');
  assert.equal(client.verifiedOutcome({...session,payment_intent:{...session.payment_intent,latest_charge:{...charge,amount_refunded:1800}}},app).status,'refunded');
  assert.equal(client.verifiedOutcome({...session,payment_intent:{...session.payment_intent,latest_charge:{...charge,disputed:true}}},app).status,'disputed');
  assert.throws(()=>client.verifiedOutcome({...session,amount_total:2000},app));
  assert.throws(()=>client.verifiedOutcome({...session,livemode:true},app));
  assert.throws(()=>client.verifiedOutcome({...session,metadata:{...expectedMetadata,affiliate_id:codeId}},app));
  const event=JSON.stringify({id:'evt_Affiliate',type:'checkout.session.completed',object:'event',livemode:false,data:{object:session}});
  const signature=createHmac('sha256',config.webhookSecret).update(created+'.'+event).digest('hex');
  assert.equal(verifyStripeEvent(event,`t=${created},v1=${signature}`,config,created*1000).id,'evt_Affiliate');
  assert.throws(()=>verifyStripeEvent(event+' ',`t=${created},v1=${signature}`,config,created*1000));
});
test('affiliate notifications reuse the approved sender and ICSH Team display name',async()=>{
  const env={ZOHO_TRANSACTIONAL_EMAIL_ENABLED:'true',ZOHO_TRANSACTIONAL_API_ORIGIN:'https://cpaas.zoho.eu',ZOHO_TRANSACTIONAL_FROM:'events@icsh.org.uk',ZOHO_TRANSACTIONAL_SEND_KEY:'fake'};
  const result=await sendTransactionalContent(applicationId,'affiliate@example.invalid',{subject:'Fixture',textbody:'Test',htmlbody:'<p>Test</p>'},env,async(_,options)=>{
    const body=JSON.parse(options.body);
    assert.deepEqual(body.from,{address:'events@icsh.org.uk',name:'ICSH Team'});
    assert.equal(body.track_clicks,false);
    assert.equal(body.track_opens,false);
    return Response.json({message:'OK',request_id:'fixture-mail-1',data:[{code:'EM_104'}]});
  },'ICSH Team');
  assert.equal(result.status,'accepted');
});
