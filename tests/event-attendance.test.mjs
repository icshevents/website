import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gateCode,gateMatch,passMail} from '../lib/events-hub/pass.js';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {GET} from '../app/api/event-pass/route.ts';
process.env.SUPABASE_SECRET_KEY='fixture-key';
const email='example@example.org';
test('booking pass round trip, wrong event reference, edited QR and different email',async()=>{
 const code=gateCode(email,'EVT-1');
 assert(!code.includes(email));
 assert(gateMatch(code,email.toUpperCase(),'EVT-1'));
 assert(!gateMatch(code,email,'EVT-2'));
 assert(!gateMatch(code+'X',email,'EVT-1'));
 assert(!gateMatch(code,'other@example.org','EVT-1'));
 const res=await GET(new Request('https://example.org/api/event-pass?code='+code));
 assert.equal(res.status,200);
 assert.match(await res.text(),/<svg/);
 assert.equal((await GET(new Request('https://example.org/api/event-pass?code=invalid'))).status,400);
 const {modules:m}=QRCode.create(code),n=(m.size+8)*6;
 const rgba=new Uint8ClampedArray(n*n*4).fill(255);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const r=Math.floor(y/6)-4,c=Math.floor(x/6)-4;
  if(r>=0&&c>=0&&r<m.size&&c<m.size&&m.get(r,c))rgba.fill(0,4*(y*n+x),4*(y*n+x)+3);
 }
 assert.equal(jsQR(rgba,n,n).data,code);
 const content=passMail({textbody:'demo',htmlbody:'<td>demo</td>'},code);
 assert(content.textbody.includes(code)&&content.htmlbody.includes(code));
});
test('member lookup respects UK date, email and tamper checks',()=>{
 const code=gateCode(email,'','2027-06-30');
 const now=new Date('2027-06-30T22:59Z');
 assert(gateMatch(code,email,'EVT-2',now));
 assert(!gateMatch(code,email,'EVT-2',new Date('2027-06-30T23:00Z')));
 assert(!gateMatch(code.replace('2027','2028'),email,'EVT-2',now));
 assert(!gateMatch(code,'other@example.org','EVT-2',now));
 assert(!gateMatch('DEMO ONLY - ICSH-000001',email,'EVT-2',now));
});
