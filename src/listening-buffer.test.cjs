'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { listeningMode, splitContinuousParts, targetBufferSeconds, planListeningBuffer } = require('./listening-buffer');
const { getSpeechParts, planSpeechParts, adjacentSpeechPart } = require('./speech-parts');
const sentence = n => '示'.repeat(n - 1) + '。';
function session(mode = 'continuous') {
  return { chunks: Array.from({ length: 8 }, () => sentence(40)), currentPartIndex: 0,
    prefetchBaseIndex: 0, prefetchChunks: 1, bufferMode: mode, smartQuickStart: false,
    synthesisSettings: {}, speechPartLimit: 800 };
}
function plan(s, options = {}) {
  return planListeningBuffer({ session: s, adjacent: adjacentSpeechPart, parts: getSpeechParts, ...options });
}
test('migration preserves strict on-demand and balanced; continuous requires explicit opt-in', () => {
  assert.equal(listeningMode({}), 'balanced');
  assert.equal(listeningMode({ onlinePrefetchChunks: 1 }), 'balanced');
  assert.equal(listeningMode({ onlinePrefetchChunks: 0, continuousListening: true }), 'on-demand');
  assert.equal(listeningMode({ onlinePrefetchChunks: 1, continuousListening: true }), 'continuous');
});
test('sentence grouping preserves content, Unicode and long sentences; provider fitting remains authoritative', () => {
  const text = sentence(100) + sentence(100) + sentence(100);
  assert.deepEqual(splitContinuousParts(text).map(p => p.length), [200, 100]);
  assert.equal(splitContinuousParts(sentence(350)).length, 1);
  const s = session(); s.chunks = [text]; s.speechPartLimit = 150;
  const parts = planSpeechParts(s, 0, true);
  assert.equal(parts.join(''), text); assert.ok(parts.every(p => p.length <= 150));
  assert.equal(planSpeechParts(s, 0, false), parts);
});
test('balanced, on-demand and exports preserve original request boundaries and prefetch counts', () => {
  const s = session('balanced'); s.chunks = [sentence(500), sentence(500)];
  assert.equal(getSpeechParts(s, 0).length, 1); assert.equal(plan(s, { playbackRate: 2 }).length, 1);
  s.prefetchChunks = 0; assert.equal(plan(s).length, 0);
  s.prefetchChunks = 1; s.bufferMode = 'continuous'; s.kind = 'audio-export';
  s.audioParts = {}; assert.equal(getSpeechParts(s, 0).length, 1); assert.deepEqual(plan(s), []);
});
test('high playback speed and longer preparation times expand a bounded future horizon', () => {
  const s = session();
  assert.equal(plan(s, { playbackRate: 1 }).length, 1);
  assert.ok(plan(s, { playbackRate: 2 }).length > 1);
  assert.equal(plan(s, { playbackRate: 2, latencies: [30000] }).length, 3);
  assert.equal(targetBufferSeconds([1]), 12); assert.equal(targetBufferSeconds([120000]), 35);
});
test('known current duration and progress control replenishment without inspecting unrelated text', () => {
  const s = session();
  assert.equal(plan(s, { currentDuration: 50, currentTime: 0 }).length, 1);
  assert.equal(plan(s, { currentDuration: 50, currentTime: 49 }).length, 2);
  assert.deepEqual(plan(s, { currentDuration: 50, currentTime: 49 }), plan(s, { currentDuration: 50, currentTime: 49 }));
  s.chunks = [sentence(40)]; assert.deepEqual(plan(s), []);
});
test('prefetch stops before a second part that would exceed the cumulative budget', () => {
  const s = session(); s.chunks = [sentence(40), sentence(500), sentence(500), sentence(500)];
  const targets = plan(s, { currentTime: 9, latencies: [30000], playbackRate: 2 });
  assert.equal(targets.length, 1);
  assert.ok(targets.reduce((n, t) => n + s.audioSpeechParts[t.index][t.part].length, 0) <= 900);
});

test('the 900-character boundary is inclusive across multiple parts, not per request',()=>{
  const s=session();
  s.chunks=[sentence(30),sentence(450),sentence(450),sentence(20)];
  s.speechPartLimit=1800;
  s.partDurations={'0:0':1,'1:0':1,'2:0':1};
  assert.deepEqual(plan(s),[{index:1,part:0},{index:2,part:0}]);
});

test('a single long sentence can start prefetch, with successive parts in source order',()=>{
  const s=session(), text='文'.repeat(899)+'\u{20000}'+sentence(1049);
  s.chunks=[sentence(40),text]; s.speechPartLimit=2400;
  const targets=plan(s);
  assert.deepEqual(targets,[{index:1,part:0}]);
  const parts=planSpeechParts(s,1);
  assert.equal(parts.join(''),text);
  assert.ok(parts.every(p=>p.length<=900 && !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(p)));
  assert.deepEqual(s.audioSpeechParts[1],parts);
  s.prefetchBaseIndex=1;
  for (let i=0;i<parts.length;i++) {
    s.currentPartIndex=i;
    const future=plan(s,{currentDuration:1,playbackRate:2,latencies:[30000]});
    assert.deepEqual(future[0],i+1<parts.length ? {index:1,part:i+1} : undefined);
    assert.ok(future.reduce((n,t)=>n+s.audioSpeechParts[t.index][t.part].length,0)<=900);
  }
});

test('speech expansion is bounded without splitting a pronunciation or counting only its source',()=>{
  const s=session(), term='读'.repeat(110);
  s.synthesisSettings={speechTermsEnabled:true,speechTerms:'AB='+term,naturalPauses:true};
  s.speechPartLimit=2000; s.chunks=[sentence(30),'AB文'.repeat(10)];
  assert.deepEqual(plan(s,{playbackRate:2,currentTime:100}),[{index:1,part:0}]);
  const parts=planSpeechParts(s,1);
  assert.equal(parts.join(''),s.chunks[1]);
  assert.deepEqual(s.audioSpeechParts[1],[(term+'文').repeat(8),(term+'文').repeat(2)]);
  assert.ok(parts.every(p=>!p.endsWith('A') && !p.startsWith('B')));
});

test('the transition bridge only shortens a new oversized sentence and survives repeated polling',async()=>{
  const s=session(), first='示'.repeat(111)+'，';
  s.chunks=[sentence(40),first+sentence(1100)];
  s.speechPartLimit=2000; s.preparationCosts=[70,70];
  const initial=getSpeechParts(s,1);
  assert.equal(initial[0].length,900);
  const [cursor]=plan(s,{playbackRate:2,currentDuration:1});
  const parts=planSpeechParts(s,cursor.index);
  assert.equal(parts[0],first);
  assert.equal(parts.join(''),s.chunks[1]);
  const {PreparationPool}=require('./preparation-pool'), pool=new PreparationPool();
  let calls=0;
  const request=background=>pool.get(cursor.index+':'+cursor.part,async()=>{ calls++;return parts[0]; },{background});
  const pending=request(true);
  for (const rate of [1,2,1.75]) {
    assert.deepEqual(plan(s,{playbackRate:rate})[0],cursor);
    assert.equal(planSpeechParts(s,1,true),parts);
    assert.equal(request(false),pending);
  }
  assert.equal(await pending,first);
  assert.equal(await request(false),first);
  assert.equal(calls,1);
});

test('an existing oversized plan blocks lookahead without being re-cut or bypassed',()=>{
  const s=session('balanced');
  s.speechPartLimit=2000; s.chunks=[sentence(40),sentence(950),sentence(15)];
  const before=planSpeechParts(s,1);
  s.bufferMode='continuous'; s.preparationCosts=[70,70];
  assert.deepEqual(plan(s,{playbackRate:2}),[]);
  assert.equal(planSpeechParts(s,1,true),before);
  assert.deepEqual(before,[s.chunks[1]]);
  assert.equal(s.bridgeLimits,undefined);
});

test('strict on-demand and disabled prefetch inspect no future text',()=>{
  for (const s of [session('on-demand'),{...session('on-demand'),speechEngine:'mimo-tts'},{...session(),prefetchChunks:0}]) {
    s.speechPartLimit=2000; s.chunks=[sentence(40),sentence(1300)];
    assert.deepEqual(planListeningBuffer({session:s,adjacent:assert.fail,parts:assert.fail}),[]);
    assert.equal(s.audioParts,undefined);
  }
});

test('local preparation keeps its separate one-part allowance and still respects zero',()=>{
  const s={...session('on-demand'),speechEngine:'local-cosyvoice'};
  assert.deepEqual(plan(s),[{index:1,part:0}]);
  s.prefetchChunks=0;
  assert.deepEqual(plan(s),[]);
});

test('adaptive bridge shortens only a new transition and freezes it through later rate changes',()=>{
  const s=session();s.chunks=[sentence(44),sentence(44).repeat(9),sentence(44).repeat(18)];
  s.preparationCosts=[70,70];s.partDurations={'0:0':9};
  assert.equal(plan(s,{playbackRate:1.75})[0].index,1);
  const first=planSpeechParts(s,1);
  assert.deepEqual(first.map(t=>t.length),[132,132,132]);
  s.preparationCosts=[8,9];plan(s,{playbackRate:1});
  assert.equal(planSpeechParts(s,1),first);
  assert.equal(first.join(''),s.chunks[1]);
  assert.equal(getSpeechParts(s,2).length,4);
});
