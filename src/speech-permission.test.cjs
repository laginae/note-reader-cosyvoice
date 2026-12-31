'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { speechProvider, providers } = require('./speech-providers');
const { isInsideDirectory } = require('./local-process');
const { IndexedAudioStore, audioCacheKey } = require('./device-audio-cache');
const { PreparationPool } = require('./preparation-pool');
const lib = {exports:{}};
new Function('require','module','exports',fs.readFileSync(path.join(__dirname, '../dist/test-entry.cjs'),'utf8'))(
  id=>id==='obsidian'?new Proxy({},{get:()=>class{}}):require(id), lib,lib.exports);
const api = lib.exports.__test;
function fixture(speechEngine, options = {}) {
  const p = Object.create(lib.exports.default.prototype);
  p.sequence = 0;
  p.settings = {...api.createDefaultSettings(),speechEngine, [providers[speechEngine].consent]:true, ...options};
  p.activeSession = p.createSpeechSession(['Public example.'],'Sample',{speechEngine});
  p.readerState = api.createReaderState(); p.renderReaderViews = () => {};
  p.writeRuntimeLog=async()=>{};
  return p;
}
for (const engine of ['edge-tts','mimo-tts','azure-speech','openrouter-tts']) {
  test(engine + ': live revocation stops uncached, speculative and export requests',async()=>{
    const p=fixture(engine); let calls=0; p.synthesizeChunk=async()=>calls++;
    p.settings[providers[engine].consent]=false;
    for(const kind of ['text','pdf-progressive','audio-export']) {
      p.activeSession.kind=kind;
      await assert.rejects(p.prepareChunk('Example.',0,p.activeSession),/permission/);
    }
    assert.equal(calls,0);
  });
}
test('revocation during retry prevents the next dispatch even without reopening settings',async()=>{
  const p=fixture('mimo-tts',{mimoCredentialSource:'obsidian-secret'});
  p.readObsidianSecret=async()=> 'test-only';
  let calls=0;
  p.requestRemoteAudioOnce=async()=>{calls++;throw Object.assign(new Error('limit'),{statusCode:429})};
  p.waitForRemoteRetry=async()=>{p.settings.mimoConsent=false;};
  await assert.rejects(p.prepareChunk('Public example.',0,p.activeSession), /permission/);
  assert.equal(calls,1);
});
test('online reading sends a memory source, does not write text or audio to disk',async()=>{
  const p=fixture('mimo-tts',{mimoCredentialSource:'obsidian-secret'});
  p.readObsidianSecret=async()=> 'test-only';
  p.requestRemoteAudioOnce=async o=>{assert.match(o.body,/Public example/);assert.equal(o.outputPath,null);return require('./test-helpers/sample-wave.cjs')();};
  const audio=await p.prepareChunk('Public example.',0,p.activeSession);
  assert.equal(audio.byteLength,64);assert.deepEqual(p.activeSession.files,[]);
  const blob=await p.createPlayableAudioSource(audio);assert.equal(blob.mimeType,'audio/wav');blob.release();
});
test('cache reopens after temporary blockage and closes a late handle',async()=>{
  let calls=0, first,closed=false;
  const store=new IndexedAudioStore('sample',{open(){const r={result:{close(){closed=true}}};
    if(!calls++){first=r;queueMicrotask(()=>r.onblocked())}else queueMicrotask(()=>r.onsuccess());return r;}});
  await assert.rejects(store.open());
  const next=await store.open();first.onsuccess();
  assert.ok(closed);assert.equal(await store.open(),next);assert.equal(calls,2);
});
test('cache keys use only active configuration and local servers never qualify',async()=>{
  const s={speechEngine:'mimo-tts',mimoVoice:'Mia'};
  assert.equal(await audioCacheKey('Public.',s),await audioCacheKey('Public.',{...s,azureSpeechVoice:'Other',byokProfiles:[{}],mimoSecretName:'unused'}));
  const local=speechProvider('byok-tts',{byokProfile:{provider:'openai-local'}});
  assert.equal(local.online,false);assert.equal(local.concurrency,1);
});
test('limits recover on cooldown and evictions treat byteLength as stored size',async()=>{
  let now=0;const evicted=[];
  const p=new PreparationPool({maxBytes:10,timings:{now:()=>now,count(){},record(){}},onEvict:v=>evicted.push(v)});
  p.throttle(100);now=101;p.drain();assert.equal(p.limit,2);
  const a={byteLength:8};
  await p.get('a',()=>a);p.select('b');await p.get('b',()=>({byteLength:8}));
  assert.deepEqual(evicted,[a]);assert.equal(p.bytes,8);p.clear();
});
test('path forms compare consistently, Edge voice rejects options, XML excludes invalid controls',()=>{
  assert.equal(isInsideDirectory('\\\\?\\C:\\Vault\\example','C:\\Vault',path.win32),true);
  assert.equal(isInsideDirectory('C:\\Other\\example','C:\\Vault',path.win32),false);
  assert.equal(api.normalizeEdgeTtsVoice('--invalid'),api.normalizeEdgeTtsVoice(''));
  assert.doesNotMatch(api.buildAzureSpeechSsml('A\fB',{}),/\f/);
});
test('pause waits for an explicit resume without polling the view',async()=>{
  const p=fixture('edge-tts');p.pauseRequested=true;
  let renders=0;p.renderReaderViews=()=>renders++;
  const done=p.waitWhilePaused(p.activeSession);
  await new Promise(r=>setTimeout(r,250));assert.equal(renders,1);
  await p.pauseOrResume();await done;
});
