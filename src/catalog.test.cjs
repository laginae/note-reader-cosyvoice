'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {refreshPublic,catalogChoices}=require('../src/catalog-client');
const {routerPolicy}=require('@laginae/note-reader-core/speech-catalog');
test('catalog is user-triggered, uses public GETs only, fails closed and never changes the saved model',async t=>{
  const id='public/example', requests=[];
  assert.ok(catalogChoices().some(p=>p.id==='qwen/qwen3-tts-1.7b' && p.voices[0]==='serena'));
  assert.throws(()=>routerPolicy(id,true));
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    requests.push(url);
    assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
    assert.equal(options.headers,undefined);assert.equal(options.body,undefined);
    return Response.json({data:url.endsWith('/zdr') ? [
      {model_id:id,tag:'public/us',safety_retention:false,status:0},
      {model_id:id,tag:'other',safety_retention:true,status:0},
    ]:[{id,supported_voices:['demo','invalid/voice']}]});
  });
  await refreshPublic();
  assert.equal(requests.length,2);
  assert.deepEqual(routerPolicy(id,true),{only:['public/us'],zdr:true,data_collection:'deny'});
  assert.deepEqual(catalogChoices().find(m=>m.id===id).voices,['demo']);
  assert.throws(()=>routerPolicy('unlisted/item',true));
});
