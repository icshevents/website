import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { defaultSettings, settingsSchema, quoteBooking, bookingInputSchema, quoteInputSchema, donationPence, verifyMember, verifyMemberTickets, eventWhen } from '../lib/iftari/core.ts';
import { IftariStripeClient, bookingSource, iftariPurpose } from '../lib/iftari/stripe.ts';
import { confirmationContent } from '../lib/form-emails/core.ts';
const config={key:'rk_test_fixture',webhookSecret:'whsec_fixture',account:'acct_fixture',mode:'test',origin:'https://website-fixture-icsh.vercel.app'};
test('Iftari settings accept Events Hub schedules without dropping pricing or form limits',()=>{
 const hubSettings={...defaultSettings,status:'published',prices:{member:2400,nonmember:2800,child:1200,under5:0},capacity:60,
  startsAt:'2027-02-20T16:45:00+00:00',endsAt:'2027-02-20T19:30:00Z',bookingOpens:null,bookingCloses:null,hubIndependent:true};
 const settings=settingsSchema.parse(hubSettings);
 assert.deepEqual(settings,hubSettings);
 assert.equal(quoteBooking(settings,{quantities:{member:1,nonmember:0,child:1,under5:0},donation:'0'}).total,3600);
 assert.deepEqual(settingsSchema.parse(defaultSettings),defaultSettings);
 assert.equal(settingsSchema.safeParse({...hubSettings,startsAt:'not-a-date'}).success,false);
 assert.equal(settingsSchema.safeParse({...hubSettings,hubIndependent:'true'}).success,false);
 assert.equal(settingsSchema.safeParse({...hubSettings,unrecognisedSetting:true}).success,false);
});
const input=()=>({id:randomUUID(),capability:'a'.repeat(64),firstName:'Test',lastName:'Booker',email:'booker@example.invalid',mobile:'07700900123',quantities:{member:2,nonmember:1,child:2,under5:0},attendees:['member','member','nonmember','child','child'].map((ticket,i)=>({ticket,firstName:'Test',lastName:'Guest '+i})),donation:'10',expectedVersion:1,expectedTotal:11500,website:''});
const member=(changes={})=>({id:'10001',fullName:'Test Member',email:'member@example.invalid',membershipStatus:'Active',paymentStatus:'Not required',membershipDate:'2026-01-01',membershipExpiry:'2027-01-01',...changes});
const lookup=(records,hasMore=false)=>async()=>({records,hasMore});
const row=()=>{const i=input(),quote=quoteBooking(defaultSettings,i);return {id:i.id,event_slug:'ramadan-iftari-2027',reference:'ICSH-IFT27-FIXTURE',contact:i,quote,event_snapshot:defaultSettings,quantities:i.quantities,total:quote.total,mode:'test',account_id:config.account,status:'pending',capability_hash:'b'.repeat(64),checkout_expires:1800000000,created_at:'2026-11-12T10:00:00Z'};};
function session(b,changes={}){return {id:'cs_test_fixtureSession123',livemode:false,mode:'payment',currency:'gbp',amount_total:b.total,client_reference_id:b.id,metadata:{purpose:iftariPurpose,booking_id:b.id,account_id:config.account},payment_status:'unpaid',status:'open',url:'https://checkout.stripe.com/c/pay/cs_test_fixture',...changes};}
test('mixed booking example totals £115, with separate tickets and donation',()=>{const q=quoteBooking(defaultSettings,input());assert.equal(q.total,11500);assert.equal(q.tickets,10500);assert.equal(q.donation,1000);assert.equal(q.guests,5);assert.deepEqual(q.lines.map(l=>l.amount),[5100,2800,2600,1000]);});
test('donations default to zero and custom amounts are integer pence',()=>{const q=quoteBooking(defaultSettings,{...input(),donation:'0'});assert.equal(q.total,10500);assert.equal(q.donation,0);assert.equal(donationPence('0.01'),1);assert.equal(donationPence('12.34'),1234);for(const s of ['-1','1.001','1e2','NaN','Infinity','10001',' 5',''])assert.throws(()=>donationPence(s));});
test('server rejects submitted prices, totals, invalid quantities, missing guests and malformed UK mobiles',()=>{assert.equal(quoteInputSchema.safeParse({...input().quantities,prices:{member:1}}).success,false);for(const quantities of [{member:-1,nonmember:0,child:0,under5:0},{member:0.5,nonmember:1,child:0,under5:0}])assert.equal(quoteInputSchema.safeParse({quantities,donation:'0'}).success,false);assert.throws(()=>quoteBooking(defaultSettings,{quantities:{member:0,nonmember:0,child:0,under5:0},donation:'0'}));assert.throws(()=>quoteBooking(defaultSettings,{...input(),quantities:{member:13,nonmember:0,child:0,under5:0}}));for(const mobile of ['02079460000','+12025550123','abc'])assert.equal(bookingInputSchema.safeParse({...input(),mobile}).success,false);assert.equal(bookingInputSchema.safeParse({...input(),total:1}).success,false);});
test('under-5 selection remains blocked until configured, including explicit approved free policy',()=>{const i={quantities:{member:0,nonmember:1,child:0,under5:1},donation:'0'};assert.throws(()=>quoteBooking({...defaultSettings,prices:{...defaultSettings.prices,under5:null}},i),/awaiting confirmation/);assert.equal(quoteBooking({...defaultSettings,prices:{...defaultSettings.prices,under5:0}},i).total,2800);assert.equal(quoteBooking({...defaultSettings,prices:{...defaultSettings.prices,under5:500}},i).total,3300);});
test('membership requires an exact active email and current dates, and accepts an active free student',async()=>{const on='2026-11-12',r=member();assert.equal(await verifyMember('MEMBER@example.invalid',lookup([r]),on),'active');for(const [changes,status]of[[{membershipStatus:'Inactive'},'inactive'],[{membershipExpiry:on},'expired'],[{membershipDate:'2026-11-13'},'inactive'],[{membershipExpiry:null},'review'],[{membershipDate:'2026-02-30'},'review']])assert.equal(await verifyMember(r.email,lookup([member(changes)]),on),status);assert.equal(await verifyMember(r.email,lookup([member({email:'other@example.invalid'})]),on),'not_found');assert.equal(await verifyMember(r.email,lookup([r,member({id:'2'})]),on),'review');assert.equal(await verifyMember(r.email,lookup([r],true),on),'review');assert.equal(await verifyMember(r.email,async()=>{throw new Error('secret');},on),'unavailable');});
test('only the lead booker is checked once for multiple member tickets; non-members need no lookup',async()=>{
 const i=bookingInputSchema.parse(input());let calls=[];
 await verifyMemberTickets(i,async query=>{calls.push(query);return {records:[member({email:i.email})],hasMore:false};});
 assert.deepEqual(calls,[{method:'email',email:i.email}]);
 await assert.rejects(verifyMemberTickets(i,lookup([])),/Lead booker/);
 await assert.rejects(verifyMemberTickets(i,lookup([member({email:'guest@example.invalid'})])),/Lead booker/);
 await assert.rejects(verifyMemberTickets(i,lookup([member({email:i.email,membershipStatus:'Inactive'})])),/Lead booker/);
 calls=[];await verifyMemberTickets({...i,quantities:{member:0,nonmember:1,child:0,under5:0}},async()=>{calls.push('unexpected');throw new Error();});assert.equal(calls.length,0);
 assert.equal(bookingInputSchema.safeParse({...i,memberEmails:['guest@example.invalid']}).success,false);
 assert.equal(bookingInputSchema.safeParse({...i,verified:true}).success,false);
});
test('event date and arrival wording uses UK long date and 24-hour time',()=>{
 assert.equal(eventWhen(defaultSettings),'Saturday, 20 February 2027 · Please arrive by 16:45 (UK time)');
 assert.equal(eventWhen({date:null,time:null}),'Date to be confirmed · Time to be confirmed');
});
test('Stripe uses existing ICSH account, separate authoritative line items, fixed expiry and stable idempotency',async()=>{const b=row(),requests=[];const client=new IftariStripeClient(config,async(url,options)=>{requests.push({url,options});return Response.json(url.endsWith('/account')?{id:config.account,charges_enabled:true}:session(b));});await client.createBooking(b);const p=requests[1].options.body;assert.equal(p.get('line_items[0][quantity]'),'2');assert.equal(p.get('line_items[0][price_data][unit_amount]'),'2550');assert.equal(p.get('line_items[3][price_data][product_data][name]'),'Optional ICSH Donation');assert.equal(p.get('line_items[3][price_data][unit_amount]'),'1000');assert.equal(p.get('expires_at'),String(b.checkout_expires));assert.equal(p.get('metadata[purpose]'),iftariPurpose);assert.match(p.get('success_url'),/\/ramadan-iftari-2027\/confirmation\?id=/);assert.equal(p.get('payment_method_types'),null);assert.match(requests[1].options.headers['Idempotency-Key'],new RegExp(b.id));});
test('Stripe rejects a wrong account, amount, purpose, booking or mode',()=>{const b=row(),client=new IftariStripeClient(config);for(const change of [{amount_total:1},{livemode:true},{client_reference_id:randomUUID()},{metadata:{purpose:'icsh_website_payment_v1',booking_id:b.id,account_id:config.account}},{metadata:{purpose:iftariPurpose,booking_id:b.id,account_id:'acct_wrong'}}])assert.throws(()=>client.validate(session(b,change),bookingSource(b)));});
test('completed but unpaid checkout cannot confirm; a paid checkout requires verified payment and charge evidence',()=>{const b=row(),client=new IftariStripeClient(config),s=bookingSource(b);assert.equal(client.outcome(session(b,{status:'complete'}),s).status,'pending');assert.throws(()=>client.outcome(session(b,{status:'complete',payment_status:'paid'}),s));const charge={id:'ch_fixture',payment_intent:'pi_fixture',paid:true,captured:true,status:'succeeded',amount:b.total,currency:'gbp',livemode:false,created:1794480000,amount_refunded:0};const pi={id:'pi_fixture',status:'succeeded',livemode:false,amount:b.total,amount_received:b.total,currency:'gbp',latest_charge:charge};const paid=session(b,{status:'complete',payment_status:'paid',payment_intent:pi});assert.equal(client.outcome(paid,s).status,'paid');assert.equal(client.outcome({...paid,payment_intent:{...pi,latest_charge:{...charge,amount_refunded:100}}},s).status,'partially_refunded');assert.throws(()=>client.outcome({...paid,payment_intent:{...pi,amount_received:1}},s));});
test('paid confirmation email includes venue, TBC dates, quantities, donation and paid total with escaped HTML',()=>{const b=row();const content=confirmationContent({id:randomUUID(),kind:'event',recipient:'fictional@icsh.org.uk',reference:b.reference,event_title:b.event_snapshot.title,iftari:{venue:'Clay Oven <Wembley>',when:'Date to be confirmed · Time to be confirmed',lines:b.quote.lines,donation:b.quote.donation,total:b.total,guests:5}});assert.match(content.subject,/booking is confirmed/);for(const text of ['£115.00','£10.00','2 × Adult ICSH Members','Date to be confirmed','Clay Oven'])assert.ok(content.textbody.includes(text));assert.match(content.htmlbody,/&lt;Wembley&gt;/);assert.doesNotMatch(content.textbody,/does not confirm payment/);});

test('additional notes are optional, trimmed, bounded and retained in validated booking input',()=>{
 assert.equal(bookingInputSchema.parse(input()).notes,'');
 assert.equal(bookingInputSchema.parse({...input(),notes:'  Nut allergy; vegetarian meal please.  '}).notes,'Nut allergy; vegetarian meal please.');
 assert.equal(bookingInputSchema.safeParse({...input(),notes:'x'.repeat(2001)}).success,false);
});

test('approved under-5 places are free and still count towards guest totals',()=>{
 const q=quoteBooking(defaultSettings,{quantities:{member:0,nonmember:1,child:0,under5:2},donation:'0'});
 assert.equal(q.total,2800);assert.equal(q.guests,3);
 assert.deepEqual(q.lines.find(l=>l.key==='under5'),{key:'under5',label:'Children under 5',quantity:2,unitAmount:0,amount:0});
});

test('ICSH10 mixed Iftari booking discounts all paid tickets and preserves the full donation through Checkout and email',async t=>{
 const cutoff='2026-12-08T23:59:00Z';
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-08T23:58:59.999Z')});
 const {verifiedIftariPromotion}=await import('../lib/event-discounts/server.ts');
 const {sendConfirmation}=await import('../lib/form-emails/core.ts');
 const booking=row();
 booking.event_snapshot={...defaultSettings,prices:{member:2400,nonmember:2800,child:1200,under5:0}};
 booking.quantities={member:1,nonmember:1,child:1,under5:1};
 booking.contact.email='audit-fixture@icsh.org.uk';
 const base=quoteBooking(booking.event_snapshot,{quantities:booking.quantities,donation:'10'});
 assert.equal(base.total,7400);
 const scopeId=randomUUID();
 const discount={id:randomUUID(),scope_kind:'iftari',scope_id:scopeId,code:'ICSH10',name:'Promotional Discount',
  active:true,audience:'active',basis:'percentage',value:10,categories:'all',application:'per_booking',
  redemption_basis:'booking',maximum:100,per_customer_maximum:null,starts_at:'2026-11-24T00:00:00Z',expires_at:cutoff,version:2};
 const db={from(table){const q={select(){return q;},eq(){return q;},in(){return {data:[],error:null};},maybeSingle(){return {data:table==='icsh_event_discounts'?discount:null,error:null};}};return q;},async rpc(){return {data:0,error:null};}};
 const args={db,scopeId,code:'icsh10',email:booking.contact.email,quote:base,secret:'fixture'};
 const active=lookup([member({email:args.email})]);
 await verifyMemberTickets({email:args.email,quantities:booking.quantities},active);
 const p=await verifiedIftariPromotion({...args,lookup:active});
 assert.deepEqual([p.grossPence,p.discountPence,p.netPence,p.units],[7400,640,6760,1]);
 booking.quote={...base,total:p.netPence,promotion:{...p,payablePence:p.netPence}};
 booking.total=p.netPence;
 const client=new IftariStripeClient(config,async(url,options)=>{
  if(url.endsWith('/account'))return Response.json({id:config.account,charges_enabled:true});
  assert.equal(options.body.get('line_items[0][price_data][unit_amount]'),'5760');
  assert.equal(options.body.get('line_items[1][price_data][unit_amount]'),'1000');
  assert.equal(options.body.get('metadata[discount_code]'),'ICSH10');
  return Response.json(session(booking,{amount_total:6760}));
 });
 await client.createBooking(booking);

 const inbox=[];
 const mail=await sendConfirmation({id:randomUUID(),kind:'event',recipient:args.email,reference:booking.reference,event_title:booking.event_snapshot.title,test:true,
  iftari:{venue:booking.event_snapshot.venue,when:eventWhen(booking.event_snapshot),lines:booking.quote.lines,donation:1000,total:booking.total,guests:4,discountPence:p.discountPence,discountCode:p.code,discountName:p.name}},
  {ZOHO_TRANSACTIONAL_EMAIL_ENABLED:'true',ZOHO_TRANSACTIONAL_API_ORIGIN:'https://cpaas.zoho.eu',ZOHO_TRANSACTIONAL_SEND_KEY:'fake',ZOHO_TRANSACTIONAL_FROM:'fixture@example.invalid'},
  async(url,options)=>{inbox.push(JSON.parse(options.body));return Response.json({message:'OK',data:[{code:'EM_104'}],request_id:'fixture-1'});});
 assert.equal(mail.status,'accepted');
 assert.deepEqual(inbox.map(email=>email.to[0].email_address.address),[args.email]);
 for(const expected of ['£74.00','-£6.40','£10.00','Total paid: £67.60'])assert.ok(inbox[0].textbody.includes(expected));

 const regular=quoteBooking(booking.event_snapshot,{quantities:{member:0,nonmember:1,child:1,under5:0},donation:'0'});
 assert.equal(regular.total,4000);
 for(const records of [[member({email:args.email,membershipExpiry:'2026-12-07'})],[]]){
  await assert.rejects(verifiedIftariPromotion({...args,quote:regular,lookup:lookup(records)}),/active ICSH members only/);
  await assert.rejects(verifyMemberTickets({email:args.email,quantities:booking.quantities},lookup(records)),/Lead booker/);
 }
 await assert.rejects(verifyMemberTickets({quantities:booking.quantities},active),/Enter your membership email/);
 for(const offset of [0,1]){
  t.mock.timers.setTime(Date.parse(cutoff)+offset);
  await assert.rejects(verifiedIftariPromotion({...args,lookup:active}),/expired/);
 }
});

import {resumeProofs,iftariCookie} from '../lib/iftari/resume.ts';
import {paymentReturnCookie} from '../lib/membership-payments/core.ts';
test('Iftari resume requires signed proof bound to this booking and browser',()=>{
  const id=randomUUID(), capability='a'.repeat(64), secret='fixture-secret';
  const token=paymentReturnCookie(id,capability,secret);
  const header=iftariCookie+'-'+id+'='+token;
  assert.deepEqual(resumeProofs('other=abc; '+header,secret),[{id,capability}]);
  assert.deepEqual(resumeProofs(null,secret),[]);
  assert.deepEqual(resumeProofs(header,'different-secret'),[]);
  assert.deepEqual(resumeProofs(header.replace(id,randomUUID()),secret),[]);
  assert.deepEqual(resumeProofs(header.replace(capability,'b'.repeat(64)),secret),[]);
  assert.deepEqual(resumeProofs(header.replace(token,paymentReturnCookie(id,capability,secret,Date.now()-90000000)),secret),[]);
});
