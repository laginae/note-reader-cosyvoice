const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const notices = [];
const loaded = { exports: {} };
new Function('require', 'module', 'exports', fs.readFileSync(path.join(__dirname, '../dist/test-entry.cjs'), 'utf8'))(
  name => name === 'obsidian' ? {
    Plugin: class {}, ItemView: class {}, Modal: class {}, PluginSettingTab: class {},
    Notice: class { constructor(text) { notices.push(text); } },
  } : require(name), loaded, loaded.exports
);
const PluginClass = loaded.exports.default;
const tick = () => new Promise(resolve => setImmediate(resolve));

test('later unprepared target uses a short first request without waiting for stale work', async () => {
  const long = '字'.repeat(19) + '。' + '文'.repeat(39) + '。' + '余'.repeat(19) + '。';
  const { plugin, session, requests } = fixture(['First.', long]);
  const run = plugin.runSpeechSession(session); await tick();
  session.requestedChunkIndex = 1; plugin.notifySessionNavigation(session); await tick();
  assert.equal(session.audioParts[1].length, 3);
  assert.equal(plugin.readerState.preparationStatus, 'synthesizing');
  assert.ok(requests.has('1:0')); assert.equal(requests.size, 2);
  requests.get('1:0').resolve({}); await run;
  requests.get('0:0').resolve({});
});

function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

function fixture(chunks = ['First.', 'Second.', 'Third.', 'Fourth.'], options = {}) {
  const plugin = Object.create(PluginClass.prototype);
  plugin.sequence = 0;
  plugin.settings = { ...loaded.exports.__test.createDefaultSettings(), cleanupCache: false,
    speechEngine: 'openrouter-tts', continuousListening: options.continuous === true };
  plugin.readerState = loaded.exports.__test.createReaderState();
  plugin.currentAudio = null;
  plugin.currentProcess = null;
  plugin.currentRequests = new Set();
  plugin.pauseRequested = false;
  const events = [], requests = new Map();
  plugin.setReaderState = patch => Object.assign(plugin.readerState, patch);
  plugin.updateStatus = (label, patch) => Object.assign(plugin.readerState, { label }, patch);
  plugin.writeRuntimeLog = async () => {};
  plugin.saveSessionReadingPosition = async () => {};
  plugin.clearSessionReadingPosition = async () => {};
  plugin.queuePrepareChunk = (text, index, session, part) => {
    const key = `${index}:${part}`;
    assert.ok(!requests.has(key), `Synthesis must not be repeated: ${key}`);
    const request = deferred();
    requests.set(key, request);
    events.push(`prepare:${key}`);
    if (index === session.currentChunkIndex && part === session.currentPartIndex) {
      plugin.updateStatus('Preparing', { currentChunk: index + 1, totalChunks: session.totalChunks });
    }
    return request.promise;
  };
  plugin.playPreparedAudio = async (_prepared, session, index, _total, part) => {
    events.push(`play:${index}:${part}`);
    session.stopped = true;
  };
  const session = plugin.createSpeechSession(chunks, 'Public test', {
    engineLabel: 'OpenRouter TTS', speechEngine: 'openrouter-tts', prefetchChunks: options.prefetch || 0,
  }, options);
  plugin.activeSession = session;
  return { plugin, session, events, requests };
}

for (const completion of ['success','failure']) test(`late ${completion} position writes cannot cancel a new reading session`, async () => {
  const {plugin, session, requests} = fixture(['Public old sentence.']);
  const saving = deferred(), release = deferred();
  const save = async old => {
    assert.equal(old,session);
    saving.resolve();await release.promise;
  };
  plugin.playPreparedAudio = async () => {};
  if (completion === 'success') plugin.clearSessionReadingPosition = save;
  else plugin.saveSessionReadingPosition = save;
  const run = plugin.runSpeechSession(session);await tick();
  const first=requests.get('0:0');
  if (completion === 'success') first.resolve({});
  else first.reject(new Error('Public test synthesis failure'));
  await saving.promise;
  await plugin.stopReading({ silent:true,deferCleanup:true });
  const current=plugin.createSpeechSession(['Public new sentence.'],'New',{
    speechEngine:'openrouter-tts',engineLabel:'Public test',prefetchChunks:0,
  });
  plugin.activeSession=current;
  const audio=plugin.currentAudio={pause:()=>assert.fail('New audio paused by old session'),removeAttribute(){},load(){}};
  const request={destroy:()=>assert.fail('New request cancelled by old session')};
  plugin.currentRequests.add(request);
  release.resolve();await run;
  // Even a late explicit cancellation must only release resources owned by the old session.
  await plugin.cancelSessionOperations(session);
  assert.equal(plugin.activeSession,current);assert.equal(plugin.currentAudio,audio);
  assert.equal(plugin.currentRequests.has(request),true);
});

test('Next starts the target before the old synthesis finishes; stale errors do not stop playback', async () => {
  const { plugin, session, events, requests } = fixture();
  const before = notices.length;
  const run = plugin.runSpeechSession(session);
  await tick();
  assert.equal(plugin.jumpToAdjacentChunk(1), true);
  await tick();
  assert.deepEqual(events, ['prepare:0:0', 'prepare:1:0']);
  requests.get('0:0').reject(new Error('Obsolete synthesis failed'));
  await tick();
  assert.equal(notices.length, before);
  requests.get('1:0').resolve({ outputPath: 'test.mp3' });
  await run;
  assert.deepEqual(events, ['prepare:0:0', 'prepare:1:0', 'play:1:0']);
  assert.equal(session.operationWaiters.size, 0);
});

test('prefetch starts alongside foreground but never runs beyond one future part', async () => {
  const { plugin, session, requests } = fixture(undefined, { prefetch: 1 });
  const run = plugin.runSpeechSession(session); await tick();
  assert.deepEqual([...requests.keys()], ['0:0', '1:0']);
  assert.equal(session.preparationPool.active.size, 2);
  requests.get('0:0').resolve({}); await run;
  assert.equal(requests.has('2:0'), false);
  requests.get('1:0').resolve({});
});
test('continuous buffering is bounded and pausing cancels queued expansion without re-synthesis', async () => {
  const { plugin, session, requests } = fixture(['One.', 'Two.', 'Three.', 'Four.', 'Five.'], { prefetch: 1, continuous: true });
  const run = plugin.runSpeechSession(session); await tick();
  assert.equal(session.bufferMode, 'continuous'); assert.equal(requests.size, 2);
  assert.equal(session.preparationPool.entries.size, 4);
  plugin.pauseRequested = true; session.preparationPool.pause(true);
  requests.get('1:0').resolve({}); await tick(); session.prepareAvailableChunks();
  assert.equal(requests.size, 2); assert.equal(session.preparationPool.entries.size, 2);
  plugin.pauseRequested = false; session.preparationPool.pause(false); session.prepareAvailableChunks(); await tick();
  assert.equal(requests.size, 3); assert.ok(requests.has('2:0'));
  requests.get('0:0').resolve({}); await run;
  for (const request of requests.values()) request.resolve({});
});
test('continuous mode is not applied to strict on-demand sessions or exports', () => {
  const { session, plugin } = fixture(undefined, { continuous: true });
  assert.equal(session.bufferMode, 'on-demand');
  const exported = plugin.createSpeechSession(['Example.'], 'Export', { speechEngine: 'openrouter-tts', prefetchChunks: 0 }, { kind: 'audio-export' });
  assert.equal(exported.bufferMode, 'on-demand');
});

test('local and Edge subprocess engines do not run speculative processes concurrently', async () => {
  for (const engine of ['local-cosyvoice', 'system-tts', 'edge-tts']) {
    const {plugin,session,requests}=fixture(['One.','Two.'],{prefetch:1});
    session.speechEngine=engine;
    const run=plugin.runSpeechSession(session); await tick();
    assert.equal(requests.size,1); assert.equal(session.preparationPool.limit,1);
    requests.get('0:0').resolve({}); await run;
    for(const [key,request] of requests) if(key!=='0:0') request.resolve({});
  }
});

test('playback event records latency without replacing playback-speed handling', async () => {
  const {PlaybackTimings}=require('./preparation-pool');
  const {plugin,session}=fixture(['One.']);
  plugin.playbackTimings=new PlaybackTimings(); plugin.playbackTimings.begin('sessionToPlaying');
  plugin.settings.playbackSpeed=1.25;
  plugin.createPlayableAudioSource=async () => ({url:'test-audio', release(){}});
  const OriginalAudio=global.Audio; let audio;
  global.Audio=class {
    constructor(){audio=this;this.duration=1;this.currentTime=0;}
    play(){this.onplaying?.();return Promise.resolve();} pause(){} load(){} removeAttribute(){}
  };
  try {
    const play=PluginClass.prototype.playPreparedAudio.call(plugin,{},session,0,1);
    await tick(); assert.equal(audio.playbackRate,1.25);
    assert.equal(plugin.playbackTimings.snapshot().timings.sessionToPlaying.count,1);
    audio.onended(); await play;
  } finally {global.Audio=OriginalAudio;}
});

test('resume at the natural end boundary advances instead of restarting the ended audio', async () => {
  const {plugin}=fixture(['One.','Two.']); let plays=0, ended=0;
  plugin.currentAudio={paused:true,ended:true,play:async () => {plays++;},onended:() => {ended++;},pause(){}};
  await plugin.pauseOrResume();
  assert.equal(plays,0); assert.equal(ended,1);
});

test('an old resume promise cannot overwrite the paused state or revive replaced audio', async () => {
  const {plugin}=fixture(); const delayed=deferred(); let paused=0;
  const old={paused:true,play:() => delayed.promise,pause:() => {paused++;}};
  plugin.currentAudio=old;
  const resume=plugin.pauseOrResume();
  old.paused=false;
  plugin.runUserAction=async (_name,action) => action();
  await plugin.pauseOrResume();
  delayed.resolve(); await resume;
  assert.equal(plugin.readerState.isPaused,true); assert.ok(paused>=1);
  const next=deferred(); old.paused=true; old.play=() => next.promise;
  const second=plugin.pauseOrResume(); plugin.currentAudio={paused:false};
  plugin.updateStatus('New target',{phase:'synthesizing'});
  next.resolve(); await second;
  assert.equal(plugin.readerState.phase,'synthesizing');
});

test('completed and cancelled players detach handlers and settle pending playback', async () => {
  const {plugin,session}=fixture(['One.']);
  plugin.createPlayableAudioSource=async () => ({url:'test-audio',release(){}});
  const OriginalAudio=global.Audio; const audios=[];
  global.Audio=class {
    constructor(){audios.push(this);this.duration=1;this.currentTime=0;this.paused=false;}
    play(){return Promise.resolve();} pause(){this.paused=true;} load(){} removeAttribute(){}
  };
  try {
    const first=PluginClass.prototype.playPreparedAudio.call(plugin,{},session,0,1); await tick();
    const old=audios[0]; old.onended(); await first;
    assert.equal(old.noteReaderFinished,true); assert.equal(old.onplaying,null);
    assert.equal(old.ontimeupdate,null); assert.equal(old.paused,true);
    const second=PluginClass.prototype.playPreparedAudio.call(plugin,{},session,0,1); await tick();
    await plugin.cancelSessionOperations(session); await second;
    assert.equal(audios[1].noteReaderFinished,true); assert.equal(plugin.currentAudio,null);
  } finally {global.Audio=OriginalAudio;}
});

test('a late playing event respects a pause made during audio startup', async () => {
  const {plugin,session}=fixture(['One.']);
  plugin.createPlayableAudioSource=async () => ({url:'test-audio',release(){}});
  const OriginalAudio=global.Audio; let audio;
  global.Audio=class {
    constructor(){audio=this;this.duration=1;this.currentTime=0;this.paused=false;}
    play(){return Promise.resolve();} pause(){this.paused=true;} load(){} removeAttribute(){}
  };
  try {
    const play=PluginClass.prototype.playPreparedAudio.call(plugin,{},session,0,1);await tick();
    plugin.pauseRequested=true; audio.onplaying(); assert.equal(audio.paused,true);
    audio.noteReaderCancel(); await play;
  } finally {global.Audio=OriginalAudio;}
});

test('pause while seek is starting does not turn an aborted play into a failed reading',async t=>{
  for(const mode of ['pause','rapid resume','unrelated error']) await t.test(mode,async()=>{
    const {plugin,session}=fixture(['Public sample.']);
    session.seekTarget={index:0,part:0,time:3};
    plugin.createPlayableAudioSource=async()=>({url:'public-test',release(){}});
    const original=global.Audio,first=deferred();
    let audio,plays=0;
    global.Audio=class {
      constructor(){audio=this;this.duration=10;this.paused=true;}
      play(){this.paused=false;return ++plays===1 ? first.promise : Promise.resolve();}
      pause(){this.paused=true;} load(){this.onloadedmetadata?.();} removeAttribute(){}
    };
    try {
      const play=PluginClass.prototype.playPreparedAudio.call(plugin,{},session,0,1);
      await tick();
      assert.equal(audio.currentTime,3);
      const failure=Object.assign(new Error('Interrupted'),{name:'AbortError'});
      if(mode==='unrelated error'){
        first.reject(failure);await assert.rejects(play,/Interrupted/);return;
      }
      await plugin.pauseOrResume();
      if(mode==='rapid resume')await plugin.pauseOrResume();
      first.reject(failure);
      await tick();
      assert.equal(plugin.currentAudio,audio);
      assert.equal(audio.paused,mode==='pause');
      if(mode==='pause')await plugin.pauseOrResume();
      assert.equal(plays,2);
      assert.equal(audio.currentTime,3);
      audio.onended();await play;
    }finally{global.Audio=original;}
  });
});

test('pause during source loading survives completion and resumes the same audio once', async () => {
  const {plugin,session}=fixture(['Public sample.']);
  const source=deferred(); plugin.createPlayableAudioSource=()=>source.promise;
  const OriginalAudio=global.Audio; let audio, plays=0;
  global.Audio=class {
    constructor(){audio=this;this.duration=3;this.currentTime=0;this.paused=true;}
    play(){plays++;this.paused=false;this.onplaying?.();return Promise.resolve();}
    pause(){this.paused=true;this.onpause?.();} load(){} removeAttribute(){}
  };
  try {
    const play=PluginClass.prototype.playPreparedAudio.call(plugin,{},session,0,1);
    await tick(); await plugin.pauseOrResume();
    source.resolve({url:'public-test',release(){}}); await tick();
    assert.equal(plays,0); assert.equal(audio.paused,true);
    assert.equal(plugin.readerState.isPaused,true); assert.equal(plugin.readerState.phase,'paused');
    await plugin.pauseOrResume(); assert.equal(plays,1);
    audio.currentTime=1; audio.paused=true; plugin.syncCurrentAudioState();
    assert.equal(plugin.pauseRequested,true); assert.equal(plugin.readerState.isPaused,true);
    await plugin.pauseOrResume(); assert.equal(audio.currentTime,1); assert.equal(plays,2);
    audio.onpause(); assert.equal(plugin.pauseRequested,false,'late pause event cannot undo resume');
    audio.onwaiting(); assert.equal(plugin.readerState.preparationStatus,'loading');
    audio.onplaying(); assert.equal(plugin.readerState.preparationStatus,'');
    assert.equal(plugin.readerState.label,'CozyCat Read Aloud playing');
    audio.onended(); await play; assert.equal(audio.onpause,null);
  } finally {global.Audio=OriginalAudio;}
});

test('rapid jumps remain bounded and discard intermediate queued targets', async () => {
  const { plugin, session, requests, events } = fixture(['One.', 'Two.', 'Three.', 'Four.', 'Five.']);
  const run = plugin.runSpeechSession(session); await tick();
  plugin.jumpToAdjacentChunk(1); await tick();
  plugin.jumpToAdjacentChunk(1); await tick();
  assert.equal(requests.size, 2);
  plugin.jumpToAdjacentChunk(1); await tick();
  requests.get('0:0').resolve({}); await tick();
  assert.equal(requests.has('2:0'), false);
  assert.equal(requests.has('3:0'), true);
  requests.get('3:0').resolve({}); await run;
  requests.get('1:0').resolve({});
  assert.equal(events.filter(event => event.startsWith('play:')).join(','), 'play:3:0');
});

test('failed speculative audio is retried only when it becomes the foreground target', async () => {
  const { plugin, session } = fixture(['One.', 'Two.'], {prefetch:1});
  let attempts = 0; const first = deferred(); const played = [];
  plugin.queuePrepareChunk = async (_text, index) => {
    if (index === 0) return first.promise;
    if (++attempts === 1) throw Error('speculative failure');
    return {};
  };
  plugin.playPreparedAudio = async (_value, active, index) => {played.push(index); if(index===1) active.stopped=true;};
  const run = plugin.runSpeechSession(session); await tick();
  assert.equal(attempts,1); first.resolve({}); await run;
  assert.equal(attempts,2); assert.deepEqual(played,[0,1]);
});

test('rapid successive Next clicks select the latest target, never replaying stale results', async () => {
  const { plugin, session, events, requests } = fixture();
  const run = plugin.runSpeechSession(session);
  await tick();
  plugin.jumpToAdjacentChunk(1);
  plugin.jumpToAdjacentChunk(1);
  await tick();
  assert.equal(requests.has('1:0'), false);
  assert.equal(requests.has('2:0'), true);
  plugin.jumpToAdjacentChunk(1);
  await tick();
  requests.get('2:0').resolve({});
  requests.get('0:0').resolve({});
  await tick();
  assert.equal(events.some(event => event.startsWith('play:')), false);
  requests.get('3:0').resolve({});
  await run;
  assert.equal(events.at(-1), 'play:3:0');
  assert.equal(session.operationWaiters.size, 0);
});

test('returning to a skipped segment reuses its in-flight synthesis instead of another API request', async () => {
  const { plugin, session, events, requests } = fixture();
  const run = plugin.runSpeechSession(session);
  await tick();
  plugin.jumpToAdjacentChunk(1);
  await tick();
  plugin.jumpToAdjacentChunk(-1);
  await tick();
  assert.deepEqual(events, ['prepare:0:0', 'prepare:1:0']);
  assert.equal(plugin.readerState.preparationStatus, 'waiting');
  requests.get('0:0').resolve({});
  await run;
  requests.get('1:0').resolve({});
  assert.equal(events.at(-1), 'play:0:0');
});

test('Next reuses the prefetched target immediately and does not increase the prefetch setting', async () => {
  const { plugin, session, events, requests } = fixture(['First.', 'Second.'], { prefetch: 1 });
  const playback = deferred();
  plugin.playPreparedAudio = async (_prepared, active, index) => {
    events.push(`play:${index}:0`);
    if (index === 0) {
      plugin.currentAudio = { pause() {}, onended() { plugin.currentAudio = null; playback.resolve(); } };
      await playback.promise;
    } else active.stopped = true;
  };
  const run = plugin.runSpeechSession(session);
  await tick();
  requests.get('0:0').resolve({});
  await tick();
  requests.get('1:0').resolve({});
  await tick();
  plugin.jumpToAdjacentChunk(1);
  await run;
  assert.deepEqual(events, ['prepare:0:0', 'prepare:1:0', 'play:0:0', 'play:1:0']);
  assert.equal(session.prefetchChunks, 1);
});

test('Next skips pending internal startup audio but keeps logical segment numbering', async () => {
  const opening = 'A'.repeat(20) + '. ' + 'B'.repeat(40) + '. ' + 'C'.repeat(60) + '.';
  const { plugin, session, events, requests } = fixture([opening, 'Next logical segment.']);
  const run = plugin.runSpeechSession(session);
  await tick();
  plugin.jumpToAdjacentChunk(1);
  await tick();
  requests.get('1:0').resolve({});
  await run;
  requests.get('0:0').resolve({});
  assert.deepEqual(events, ['prepare:0:0', 'prepare:1:0', 'play:1:0']);
  assert.equal(session.totalChunks, 2);
});

test('a paused five-second seek prepares its uncached target without resuming prefetch or speech',async()=>{
  const {plugin,session,requests}=fixture(['First.','A second public passage.','Third.']);
  const playback=deferred();
  plugin.playPreparedAudio=async(_prepared,active,index)=>{
    if(index===0){plugin.currentAudio={currentTime:1,duration:2,paused:true,pause(){},onended(){plugin.currentAudio=null;playback.resolve();}};await playback.promise;}
    else{assert.equal(plugin.pauseRequested,true);assert.equal(active.preparationPool.paused,true);active.stopped=true;}
  };
  const run=plugin.runSpeechSession(session);await tick();requests.get('0:0').resolve({});await tick();
  plugin.pauseRequested=true;session.preparationPool.pause(true);
  assert.equal(plugin.seekCurrentAudioBySeconds(5),true);await tick();
  assert.ok(requests.has('1:0'));assert.equal(requests.has('2:0'),false);
  requests.get('1:0').resolve({});await run;assert.equal(plugin.pauseRequested,true);
});

test('paused timeline and next/previous never request skipped targets before explicit resume', async()=>{
  const {plugin:p,session:s,requests}=fixture(['One.', 'Two.', 'Three.']);
  const played=[];
  p.playPreparedAudio=async(_prepared,session,index)=>{
    played.push(index);
    if(index===0){
      const first=deferred();
      session.seekTarget=null;
      p.currentAudio={paused:true,currentTime:4,duration:10,pause(){},onended(){p.currentAudio=null;first.resolve()}};
      await first.promise;
    }else session.stopped=true;
  };
  s.audioDurations={0:10,1:20,2:70};
  const run=p.runSpeechSession(s);await tick();requests.get('0:0').resolve({});await tick();
  p.pauseRequested=true;s.preparationPool.pause(true);p.readerState.isPaused=true;
  p.jumpToAdjacentChunk(1);await tick();p.jumpToAdjacentChunk(-1);await tick();
  p.seekToProgress(.5);await tick();
  assert.equal(p.pauseRequested,true);assert.equal(p.readerState.currentChunk,3);
  assert.ok(Math.abs(p.readerState.progress-.5)<.0001);
  assert.equal(requests.size,1);assert.equal(s.preparationPool.paused,true);
  await p.pauseOrResume();await tick();
  assert.deepEqual([...requests.keys()],['0:0','2:0']);
  requests.get('2:0').resolve({});await run;
  assert.deepEqual(played,[0,0,2]);
  assert.ok(Math.abs(s.seekTarget.partFraction - 20/70)<.001);
});

test('navigation interrupts a prepared part waiting for resume, including a new seek inside that part',async()=>{
  const {plugin:p,session:s}=fixture();
  p.pauseRequested=true;
  p.createPlayableAudioSource=()=>assert.fail('Do not open audio from the old target');
  const pending=PluginClass.prototype.playPreparedAudio.call(p,{},s,0,4,0);
  s.requestedChunkIndex=0;
  const guard=setTimeout(()=>{s.stopped=true},1500);
  try {
    await pending;
    assert.ok(!s.stopped);
    assert.equal(p.pauseRequested,true);
  } finally { clearTimeout(guard); }
});

test('replay uses exact sentence times, then audio-part start without a seek into uncached audio',()=>{
  const {plugin:p,session:s,requests}=fixture();
  s.currentPartIndex=0;s.currentChunkIndex=1;
  Object.assign(p.readerState,{currentChunk:2,totalChunks:4,phase:'paused',canSeek:true,isPaused:true});
  const a=p.currentAudio={paused:true,duration:12,currentTime:8,noteReaderSessionId:s.id,noteReaderChunkIndex:1,noteReaderPartIndex:0,
    noteReaderSentenceCues:[{time:1,until:7},{time:7,until:12}]};
  assert.ok(p.replayReading());assert.equal(a.currentTime,7);
  assert.ok(p.replayReading(true));assert.equal(a.currentTime,1);
  assert.equal(p.replayReading(true),false);
  a.noteReaderSentenceCues=[]; assert.equal(p.replayTarget().sentence,false);
  assert.ok(p.replayReading());assert.equal(a.currentTime,0);assert.ok(a.paused);
  assert.equal(requests.size,0);
});

function shadowingFixture(t, chunks, mode, gap=0) {
  const { plugin:p, session:s } = fixture(chunks, { continuous:true, prefetch:1 });
  p.nextPractice = {mode,gap};
  s.selectionOnly = mode === 'selection';
  const requests = [], plays = [], original = global.Audio;
  delete p.playPreparedAudio;
  p.renderReaderViews = () => {};
  p.createPlayableAudioSource = async value => ({url:value.url,release(){}});
  p.queuePrepareChunk = async text => { requests.push(text); return {url:'audio-'+requests.length}; };
  global.Audio = class {
    constructor(){ this.currentTime=0; this.duration=4; }
    play(){ this.ended=this.paused=false; plays.push(this.src);this.onplaying?.();return Promise.resolve(); }
    pause(){ this.paused=true;this.onpause?.(); }
    load(){} removeAttribute(){}
  };
  t.after(()=>{ global.Audio=original; s.practice?.binding?.dispose(); });
  const end = async () => {
    const a=p.currentAudio;
    assert.ok(a);
    a.ended=true; a.currentTime=a.duration; a.onended(); await tick();
  };
  return { p, s, requests, plays, end };
}

test('MiMo starts before alignment, attaches mid-clip, and repeats without waiting for or buying another clip',async t=>{
  const {p,s,requests,plays,end}=shadowingFixture(t,['Go now.'],'2');
  Object.assign(p.settings,{speechEngine:'mimo-tts',mimoConsent:true,mimoLocalAlignment:true,readingHighlight:'dual'});
  s.speechEngine='mimo-tts';s.synthesisSettings={...p.settings};s.sourceKind='pdf';
  const result=deferred();let count=0;
  s.mimoAligner={request(){ count++;return result.promise; },dispose(){}};
  p.queuePrepareChunk=async text=>{requests.push(text);return {url:'public',audioBytes:Buffer.alloc(50)};};
  p.renderDocumentViews=()=>{};
  const run=p.runSpeechSession(s);await tick();
  assert.equal(plays.length,1);assert.equal(count,1);
  assert.equal(p.currentAudio.localSentences,undefined);
  p.currentAudio.currentTime=2;
  result.resolve({sentenceCues:[{start:0,end:7,time:.1,until:4}],
    wordCues:[{start:0,end:2,time:.1,until:1},{start:3,end:6,time:1.5,until:3}]});
  await tick();
  assert.equal(p.getCurrentReadingHighlight().word.start,3);
  assert.equal(p.getCurrentSentenceStart(),null);
  await end();assert.equal(plays.length,2);
  assert.equal(count,1);assert.equal(requests.length,1);
  await end();await run;
});

test('shadowing splits before synthesis, reuses audio for all passes, then resets',async t=>{
  const {p,s,requests,plays,end}=shadowingFixture(t,['Try again. Well done!'],'3');
  const run=p.runSpeechSession(s); await tick();
  for (let i=0;i<6;i++) {
    assert.equal(s.practice.pass,1+i%3);
    await end();
  }
  await run;
  assert.deepEqual(requests,['Try again.', 'Well done!']);
  assert.deepEqual(plays,['audio-1','audio-1','audio-1','audio-2','audio-2','audio-2']);
  assert.equal(p.readerState.phase,'complete');
  assert.equal(p.practiceStatus(),'');
});

test('practice stepping, gap skip and exit preserve prepared audio', async t=>{
  const {p,s,requests,end}=shadowingFixture(t,['Read the value of x. Then listen.'],'3',2);
  const run=p.runSpeechSession(s);await tick();
  const owner=s.practice;
  assert.equal(p.practiceStep(-1),null);
  await end(); p.practiceAction('skip',owner);await tick();
  assert.equal(owner.pass,2);
  p.practiceAction('next',owner);await tick();
  p.currentAudio.onloadedmetadata();await tick();
  assert.equal(s.currentPartIndex,1);
  p.practiceAction('prev',owner);await tick();
  p.currentAudio.onloadedmetadata();await tick();
  assert.equal(s.currentPartIndex,0);
  p.practiceAction('exit',owner);await end();await end();await run;
  assert.equal(requests.length,2);
});

test('a selection loop reuses the original plan across segments and can be disabled',async t=>{
  const {p,s,requests,plays,end}=shadowingFixture(t,['First example.','Next example.'],'selection');
  const run=p.runSpeechSession(s); await tick();
  await end(); await end();
  assert.equal(s.practice.selectionPass,2);
  s.practice.configure({mode:'off'});
  await end(); await end(); await run;
  assert.equal(requests.length,2);
  assert.deepEqual(plays,['audio-1','audio-2','audio-1','audio-2']);
});

test('a missing part ends selection replay without a replacement request',async t=>{
  const {p,s,requests,end}=shadowingFixture(t,['Public sample.'],'selection');
  const run=p.runSpeechSession(s); await tick();
  s.preparationPool.clear();
  await end();await run;
  assert.equal(requests.length,1);
  assert.match(notices.at(-1),/without resynthesizing|未重新合成/);
});

test('pause freezes the practice gap and stop cannot revive the old player',async t=>{
  const {p,s,requests,plays,end}=shadowingFixture(t,['First example. Second example.'],'loop','match');
  const run=p.runSpeechSession(s); await tick(); await end();
  assert.equal(s.practice.waiting,true);
  await p.pauseOrResume();
  assert.equal(s.practice.delay.paused,true);
  await p.pauseOrResume();
  assert.equal(s.practice.delay.paused,false);
  await p.cancelSessionOperations(s);
  await run;
  assert.equal(s.practice.waiting,false);
  assert.equal(plays.length,1);
  assert.equal(requests.length,1);
});

test('switching on mid-play never replaces a buffered multi-sentence part',async t=>{
  const {p,s,requests,plays,end}=shadowingFixture(t,['One. Two.'],'off');
  const run=p.runSpeechSession(s);await tick();
  s.practice.configure({mode:'loop',gap:0});
  await end();
  assert.deepEqual(plays,['audio-1','audio-1']);
  s.practice.configure({mode:'off'});
  await end();await run;
  assert.deepEqual(requests,['One. Two.']);
});

test('Stop releases a pending synthesis wait even when the service does not respond', async () => {
  const { plugin, session, requests } = fixture();
  const run = plugin.runSpeechSession(session);
  await tick();
  await plugin.stopReading({ silent: true });
  await run;
  assert.equal(session.operationWaiters.size, 0);
  assert.equal(session.chunkWaiters.size, 0);
  requests.get('0:0').reject(new Error('Stopped request'));
});

test('Previous can leave the progressive PDF parsing wait without waiting for a new page', async () => {
  const { plugin, session, events } = fixture(['First.', 'Second.'], {
    kind: 'pdf-progressive', productionComplete: false,
  });
  let plays = 0;
  plugin.queuePrepareChunk = async () => ({});
  plugin.playPreparedAudio = async (_prepared, active, index) => {
    events.push(`play:${index}`);
    plugin.readerState.currentChunk = index + 1;
    plugin.readerState.totalChunks = 2;
    if (++plays === 3) active.stopped = true;
  };
  const run = plugin.runSpeechSession(session);
  await tick();
  assert.equal(session.chunkWaiters.size, 1);
  assert.equal(plugin.jumpToAdjacentChunk(-1), true);
  await run;
  assert.deepEqual(events, ['play:0', 'play:1', 'play:0']);
  assert.equal(session.chunkWaiters.size, 0);
});

test('navigation during audio-file loading releases the old source without playing it', async () => {
  const { plugin, session } = fixture();
  plugin.readerState.currentChunk = 1;
  plugin.readerState.totalChunks = 4;
  const loading = deferred();
  let released = false;
  plugin.createPlayableAudioSource = () => loading.promise;
  const play = PluginClass.prototype.playPreparedAudio.call(plugin, {}, session, 0, 4);
  await tick();
  assert.equal(plugin.readerState.preparationStatus, 'loading');
  plugin.jumpToAdjacentChunk(1);
  await play;
  assert.equal(released, false);
  loading.resolve({ release() { released = true; } });
  await tick();
  assert.equal(released, true);
  assert.equal(plugin.currentAudio, null);
});

test('a failure of the current target still reports an error, unlike skipped-request failures', async () => {
  const { plugin, session, requests } = fixture();
  const before = notices.length;
  const run = plugin.runSpeechSession(session);
  await tick();
  plugin.jumpToAdjacentChunk(1);
  await tick();
  requests.get('1:0').reject(new Error('Target synthesis failed'));
  await run;
  requests.get('0:0').resolve({});
  assert.equal(plugin.readerState.phase, 'error');
  assert.match(plugin.readerState.error, /Target synthesis failed/);
  assert.equal(notices.length, before + 1);
  assert.equal(session.operationWaiters.size, 0);
});

test('100 seeded desktop sequences protect pause, cancellation and stale audio event ownership', async () => {
  const OriginalAudio=global.Audio;
  const audios=[];
  global.Audio=class {
    constructor(){audios.push(this);this.duration=5;this.currentTime=0;this.paused=true;}
    play(){this.paused=false;this.onplaying?.();return Promise.resolve();}
    pause(){this.paused=true;this.onpause?.();}load(){}removeAttribute(){}
  };
  let seed=41;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  try{
    for(let run=0;run<100;run++){
      const {plugin:p,session:s}=fixture(['Public first.','Public second.']);
      p.runUserAction=async(_name,action)=>action();
      p.settings.playbackSpeed=[1,1.75,2][run%3];
      p.createPlayableAudioSource=async()=>({url:'public-test',release(){}});
      for(let step=0;step<3;step++){
        const running=PluginClass.prototype.playPreparedAudio.call(p,{},s,0,2);await tick();
        const old=audios.at(-1),ended=old.onended;
        if(random()<.7){await p.pauseOrResume();assert.equal(p.pauseRequested,true);old.onplaying();assert.equal(old.paused,true);await p.pauseOrResume();}
        assert.equal(old.playbackRate,p.settings.playbackSpeed);
        if(random()<.5)old.noteReaderCancel();else old.onended();
        await running;
        const active=p.currentAudio;ended?.();assert.equal(p.currentAudio,active);assert.equal(old.noteReaderFinished,true);
      }
      await p.cancelSessionOperations(s);assert.equal(p.currentAudio,null);
    }
  }finally{global.Audio=OriginalAudio;}
});

test('malformed MP3 trailing bytes degrade to audio-only playback instead of aborting word mode', async () => {
  const { plugin: p, session: s } = fixture(['Hello world.']);
  Object.assign(p.settings, { speechEngine: 'azure-speech', azureSpeechConsent: true, readingHighlight: 'dual' });
  s.speechEngine = 'azure-speech';
  s.synthesisSettings = { ...p.settings };
  const badMp3 = Buffer.alloc(64, 0x5a);
  for (const events of [[], [{ text: 'Hello', start: 0, end: 0.4 }, { text: 'world', start: 0.4, end: 0.8 }]]) {
    p.runSpeechEngine = async () => ({ audioBytes: badMp3, events });
    const prepared = await PluginClass.prototype.synthesizeChunk.call(p, 'Hello world.', 0, s, 0);
    assert.equal(prepared.audioBytes, badMp3);
    assert.equal(prepared.extension, 'mp3');
    assert.deepEqual(prepared.sentenceCues, []);
    assert.equal(prepared.wordCues, undefined);
  }
});

test('toggling MiMo alignment or word highlight mode during playback triggers and re-triggers alignment', async t => {
  const { p, s, end } = shadowingFixture(t, ['Go now.'], 'off');
  Object.assign(p.settings, { speechEngine: 'mimo-tts', mimoConsent: true, mimoLocalAlignment: false, readingHighlight: 'dual' });
  s.speechEngine = 'mimo-tts'; s.synthesisSettings = { ...p.settings }; s.sourceKind = 'pdf';
  p.saveData = async () => {};
  let alignCalls = 0, disposed = 0;
  const makeMarks = () => ({
    sentenceCues: [{ start: 0, end: 7, time: 0.1, until: 4 }],
    wordCues: [{ start: 0, end: 2, time: 0.1, until: 1 }, { start: 3, end: 6, time: 1.5, until: 3 }],
  });
  const fakeAligner = () => ({
    request() { alignCalls++; return Promise.resolve(makeMarks()); },
    dispose() { disposed++; },
  });
  p.queuePrepareChunk = async () => ({ url: 'public', audioBytes: Buffer.alloc(50) });
  p.renderDocumentViews = () => {};
  const run = p.runSpeechSession(s); await tick();
  assert.equal(alignCalls, 0);
  assert.equal(p.currentAudio.localStarted, undefined);

  // Toggle mimoLocalAlignment ON mid-clip.
  s.mimoAligner = fakeAligner();
  p.settings.mimoLocalAlignment = true;
  await p.saveSettings(); await tick();
  assert.equal(alignCalls, 1);
  assert.equal(p.currentAudio.localSentences?.length, 1);

  // Switch readingHighlight away from word mode -> closes alignment and resets localStarted.
  p.settings.readingHighlight = 'sentence';
  await p.saveSettings(); await tick();
  assert.equal(disposed, 1);
  assert.equal(p.currentAudio.localSentences, null);
  assert.equal(p.currentAudio.localStarted, false);

  // Switch readingHighlight back to 'word' -> re-triggers alignment on the same clip.
  s.mimoAligner = fakeAligner();
  p.settings.readingHighlight = 'word';
  await p.saveSettings(); await tick();
  assert.equal(alignCalls, 2);
  assert.equal(p.currentAudio.localSentences?.length, 1);

  await end(); await run;
});

test('multi-sentence MiMo shadowing holds the last spoken sentence during the shadowing gap', async t => {
  const { p, s, end } = shadowingFixture(t, ['First sentence. Second sentence.'], 'off', 1);
  Object.assign(p.settings, { speechEngine: 'mimo-tts', mimoConsent: true, mimoLocalAlignment: true, readingHighlight: 'dual' });
  s.speechEngine = 'mimo-tts'; s.synthesisSettings = { ...p.settings }; s.sourceKind = 'pdf';
  s.mimoAligner = {
    request: async () => ({
      sentenceCues: [
        { start: 0, end: 15, time: 0.1, until: 2 },
        { start: 16, end: 32, time: 2, until: 4 },
      ],
      wordCues: [
        { start: 0, end: 5, time: 0.1, until: 1 },
        { start: 16, end: 22, time: 2, until: 3 },
      ],
    }),
    dispose() {},
  };
  p.queuePrepareChunk = async () => ({ url: 'public', audioBytes: Buffer.alloc(50) });
  p.renderDocumentViews = () => {};
  const run = p.runSpeechSession(s); await tick();
  assert.equal(p.currentAudio.localSentences?.length, 2);

  // Enable shadowing mid-clip and enter the gap at the end of the multi-sentence part.
  s.practice.configure({ mode: 'loop', gap: 1 });
  await end();
  assert.equal(s.practice.binding.holding, true);
  const highlight = p.getCurrentReadingHighlight();
  assert.equal(highlight.sentence?.start, 16);
  assert.equal(highlight.sentence?.end, 32);

  s.practice.configure({ mode: 'off' });
  await p.cancelSessionOperations(s);
  await run;
});

test('audio.onseeked refreshes document views in sentence mode while paused', async t => {
  const { plugin: p, session: s } = fixture(['First sentence. Second sentence.']);
  s.currentChunkIndex = 0; s.currentPartIndex = 0;
  p.settings.readingHighlight = 'sentence';
  p.createPlayableAudioSource = async () => ({ url: 'public-test', release() {} });
  let docRenders = 0;
  p.renderDocumentViews = () => { docRenders++; };
  const OriginalAudio = global.Audio;
  let audio;
  global.Audio = class {
    constructor() { audio = this; this.duration = 10; this.currentTime = 0; this.paused = true; }
    play() { this.paused = false; this.onplaying?.(); return Promise.resolve(); }
    pause() { this.paused = true; }
    load() {} removeAttribute() {}
  };
  t.after(() => { global.Audio = OriginalAudio; });
  const play = PluginClass.prototype.playPreparedAudio.call(p, {
    sentenceCues: [{ start: 0, end: 15, time: 0, until: 5 }, { start: 16, end: 32, time: 5, until: 10 }],
  }, s, 0, 1);
  await tick();
  audio.pause(); p.pauseRequested = true; p.readerState.phase = 'paused';
  const before = docRenders;
  audio.currentTime = 6;
  audio.onseeked();
  assert.equal(docRenders, before + 1);
  assert.equal(p.getCurrentReadingHighlight().sentence?.start, 16);
  audio.noteReaderCancel();
  await play;
});

test('Edge TTS Python -I missing edge_tts falls back cleanly to standard CLI without aborting', async t => {
  const os = require('node:os');
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');
  const temp = fs.realpathSync.native(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(temp, 'cozy-edge-fallback-'));
  const vaultDir = fs.mkdtempSync(path.join(temp, 'cozy-edge-vault-'));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(vaultDir, { recursive: true, force: true });
  });
  const pyName = process.platform === 'win32' ? 'python.exe' : 'python3';
  const pyPath = path.join(dir, pyName);
  const launcherPath = path.join(dir, process.platform === 'win32' ? 'edge-tts.exe' : 'edge-tts');
  fs.writeFileSync(pyPath, 'stub', { mode: 0o755 });
  fs.writeFileSync(launcherPath, `#!${pyPath}\n`, { mode: 0o755 });

  let pythonSpawns = 0;
  const fakeChildProcess = {
    ...require('node:child_process'),
    spawn(_cmd, args) {
      pythonSpawns++;
      assert.ok(args.includes('-I'));
      const child = new EventEmitter();
      Object.assign(child, { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill() {} });
      setImmediate(() => {
        child.stderr.write('COZY_EDGE_IMPORT_ERROR\n');
        child.emit('close', 78);
      });
      return child;
    },
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', fs.readFileSync(path.join(__dirname, '../dist/test-entry.cjs'), 'utf8'))(
    name => name === 'obsidian' ? { Plugin: class {}, ItemView: class {}, Modal: class {}, PluginSettingTab: class {}, Notice: class {} }
      : name === 'child_process' ? fakeChildProcess
      : require(name),
    mod, mod.exports
  );
  const p = Object.create(mod.exports.default.prototype);
  p.sequence = 0;
  p.settings = { ...mod.exports.__test.createDefaultSettings(), speechEngine: 'edge-tts', edgeTtsConsent: true,
    edgeTtsExecutable: launcherPath, readingHighlight: 'dual', cleanupCache: true };
  p.readerState = mod.exports.__test.createReaderState();
  p.cacheDir = dir;
  p.vaultBasePath = vaultDir;
  p.app = { vault: { adapter: { getResourcePath: v => 'app://test/' + v } } };
  p.writeRuntimeLog = async () => {};
  p.updateStatus = () => {};
  const cliCalls = [];
  p.runSpeechEngine = async (inputPath, outputPath) => {
    cliCalls.push({ inputText: await fs.promises.readFile(inputPath, 'utf8'), outputPath });
    await fs.promises.writeFile(outputPath, Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(413)]));
  };
  const s = p.activeSession = p.createSpeechSession(['First sentence.', 'Second sentence.'], 'Public test',
    { engineLabel: 'Edge TTS', speechEngine: 'edge-tts' });
  const first = await p.synthesizeChunk('First sentence.', 0, s, 0);
  assert.equal(pythonSpawns, 1);
  assert.equal(s.edgeWordsUnavailable, true);
  assert.equal(cliCalls.length, 1);
  assert.equal(cliCalls[0].inputText, 'First sentence.');
  assert.ok(first.byteLength > 44);
  // Second chunk skips Python -I completely once edgeWordsUnavailable is set.
  const second = await p.synthesizeChunk('Second sentence.', 1, s, 0);
  assert.equal(pythonSpawns, 1);
  assert.equal(cliCalls.length, 2);
  assert.ok(second.byteLength > 44);
});
