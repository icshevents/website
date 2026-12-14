import test from 'node:test';
import assert from 'node:assert/strict';
import {captureMembershipSource,membershipSourceLabel,membershipSourceSchema,renewalTrackingUrl} from '../lib/membership-source.ts';
import {sameRetryAnswers} from '../lib/membership-applications/retry.ts';
import {membershipExportRow} from '../lib/membership-applications/export.ts';

test('all five reminder links retain the renewal route and distinguish stage in both live and test emails',()=>{
 for(const stage of ['before30','before15','before7','expired','after7'])for(const testMail of [false,true]){
  const url=new URL(renewalTrackingUrl(stage,testMail));
  assert.equal(url.pathname,'/membership');assert.equal(url.searchParams.get('category'),'renewal');assert.equal(url.hash,'#join');
  const source=captureMembershipSource(url.href);
  assert.deepEqual(source,{method:'tagged_link',source:'renewal_reminder',medium:'email',campaign:testMail?'renewal_test':'membership_renewal',content:stage});
 }
});
test('UTMs identify WhatsApp and campaign messages without storing recipient data or other query parameters',()=>{
 const source=captureMembershipSource('https://icsh.org.uk/membership?utm_source=whatsapp&utm_medium=messaging&utm_campaign=january&utm_content=group1&email=private@example.com&token=secret','https://mail.example.com/private?email=secret');
 assert.equal(source.source,'whatsapp');assert.equal(source.content,'group1');assert.doesNotMatch(JSON.stringify(source),/private|token|secret|example.com/);
 assert.equal(captureMembershipSource('https://icsh.org.uk/membership?utm_source=private%40example.com').method,'untracked');
 assert.equal(membershipSourceSchema.safeParse({...source,email:'private@example.com'}).success,false);
});
test('referrers retain only the site and missing evidence remains unknown',()=>{
 assert.deepEqual(captureMembershipSource('https://icsh.org.uk/membership','https://www.google.com/search?q=private'),{method:'referrer',source:'www_google_com'});
 assert.deepEqual(captureMembershipSource('https://icsh.org.uk/membership','https://icsh.org.uk/events?token=secret'),{method:'referrer',source:'website'});
 assert.equal(captureMembershipSource('https://icsh.org.uk/membership').method,'untracked');assert.equal(membershipSourceLabel(),'Unknown (not recorded)');
});
test('unpaid application retries keep the original source rather than reject a fresh visit or replace attribution',()=>{
 const old={firstName:'Alex',source:{method:'tagged_link',source:'whatsapp'}};
 assert.equal(sameRetryAnswers(old,{firstName:'Alex',source:{method:'untracked',source:'direct_or_unknown'}}),true);
 assert.equal(sameRetryAnswers(old,{firstName:'Different',source:old.source}),false);
});
test('the export includes the source and evidence alongside the existing payment and activation status',()=>{
 const row=membershipExportRow({application:{reference:'MEM-1',createdAt:'2026-12-14T00:00:00Z',answers:{kind:'renewal',source:{method:'tagged_link',source:'renewal_reminder',medium:'email',campaign:'membership_renewal',content:'before15'}},category:'standard',feePence:2000,paymentStatus:'awaiting_payment',mode:'live'},payment:{status:'paid'},activation:{status:'active',start_date:'2026-12-14',expiry_date:'2027-12-14'}});
 assert.match(row,/Payment confirmed/);assert.match(row,/renewal_reminder \/ email · membership_renewal · before15/);assert.match(row,/"tagged_link","email","membership_renewal","before15"/);
});
