import test from 'node:test';
import assert from 'node:assert/strict';
import {loginHash,memberCard,uniqueContact,loginMail} from '../lib/my-icsh/core.ts';
import {gateMatch} from '../lib/events-hub/pass.js';
process.env.SUPABASE_SECRET_KEY='fictional-'.repeat(6);
const email='member@example.org',id='1234',now=new Date('2027-06-01T13:00:00Z');
const contact={email,id,firstName:'Sample',lastName:'Member',memberId:'ICSH-123',membershipType:'Student',membershipDate:'2027-01-01',membershipExpiry:'2028-01-01',membershipStatus:'Active',paymentStatus:'Not required',mobile:'private'};
const session={contact_id:id,email_key:loginHash('email',email)};
const search={matches:[{id,email}],hasMore:false};
test('only a unique primary email on the same contact can open a card',()=>{
 for(const s of [{matches:[],hasMore:false},{...search,hasMore:true},{...search,matches:[...search.matches,{id:'34',email}]}]){
  assert.equal(uniqueContact(email,s),null);assert.equal(memberCard(contact,session,s,now),null);
 }
 assert.equal(memberCard({...contact,email:'other@example.org'},session,search,now),null);
 assert.equal(memberCard(contact,{...session,contact_id:'4'},search,now),null);
});
test('paid and exempt active cards scan for their own booking email on the UK day only',()=>{
 for(const paymentStatus of ['Completed','Not required']){
  const card=memberCard({...contact,paymentStatus},session,search,now);
  assert.equal(card.memberId,'ICSH-123');
  assert.deepEqual(Object.keys(card).sort(),['code','expiry','memberId','name','status','type']);
  assert(gateMatch(card.code,email,'EVT-1',now));
  assert(!gateMatch(card.code,'other@example.org','EVT-1',now));
  assert(!gateMatch(card.code,email,'EVT-1',new Date('2027-06-01T23:01:00Z')));
 }
});
test('inactive, unpaid, expired, missing or future terms cannot issue QR',()=>{
 for(const overrides of [{membershipStatus:'Inactive'},{paymentStatus:'Pending'},{membershipExpiry:'2027-06-01'},{membershipExpiry:null},{membershipDate:'2027-10-01'}]){
  assert.equal(memberCard({...contact,...overrides},session,search,now).code,null);
 }
});
test('codes are scoped to one browser challenge and the subject reveals no code',()=>{
 assert.notEqual(loginHash('one','012345'),loginHash('two','012345'));
 const mail=loginMail('012345');assert(!mail.subject.includes('012345'));assert(mail.textbody.includes('012345'));
});
