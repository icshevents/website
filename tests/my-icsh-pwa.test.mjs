import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('standalone launch and official icon dimensions',()=>{
 const manifest=JSON.parse(readFileSync('public/my-icsh/manifest.webmanifest','utf8'));
 assert.equal(manifest.display,'standalone');
 assert.equal(manifest.scope,'/my-icsh');
 assert.equal(manifest.start_url,manifest.scope);
 for(const {src,sizes} of [...manifest.icons,{src:'/my-icsh/180.png',sizes:'180x180'}]){
  const png=readFileSync('public'+src);
  assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),sizes);
 }
});
test('offline worker only stores public assets and skips member data',async()=>{
 const origin='https://icsh.org.uk', handlers={}, files=new Set();
 const cache={addAll:paths=>paths.forEach(p=>files.add(p)),match:p=>files.has(p)?p:null};
 runInNewContext(readFileSync('public/my-icsh-sw.js','utf8'),{
  URL, self:{location:{origin},addEventListener:(k,h)=>handlers[k]=h,skipWaiting(){}},
  caches:{open:async()=>cache},fetch:async()=>{throw Error('offline')}
 });
 let result;
 handlers.install({waitUntil:p=>result=p});
 await result;
 assert.deepEqual([...files].sort(),['180.png','192.png','512.png','maskable.png','offline.html'].map(f=>'/my-icsh/'+f));
 function request(path,mode='navigate',method='GET'){
  let response;
  handlers.fetch({request:{url:origin+path,method,mode},respondWith:p=>response=p});
  return response;
 }
 assert.equal(await request('/my-icsh'),'/my-icsh/offline.html');
 assert.equal(request('/api/my-icsh/card'),undefined);
 assert.equal(request('/my-icsh','cors'),undefined);
 assert.equal(request('/my-icsh','navigate','POST'),undefined);
 assert.equal(request('/events'),undefined);
});
