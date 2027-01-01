'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {MimoAlignWorker,alignmentInput,verifyHelper}=require('./mimo-align-worker');
const {alignClip,enabled,closeAlignment}=require('./mimo-alignment');
const {MIMO_DEFAULTS,normalizeMimoSettings}=require('./mimo-tts');
const {createWaveHeader}=require('./audio-export');
const {settingsFixture}=require('./test-helpers/settings-fixture.cjs');
const {resetPageSettings}=require('./settings-reset');
const {alignmentWords,wordEvents}=require('./mimo-words');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function clip(seconds=1) {
  const f=Buffer.alloc(16);
  [1,1,16000,0,32000,0,2,16].forEach((v,i)=>f.writeUInt16LE(v,i*2));
  return {audioBytes:Buffer.concat([createWaveHeader(f,32000*seconds),Buffer.alloc(32000*seconds)])};
}
function harness(extra={}) {
  const calls=[];
  function launch(file,args,options) {
    const child=new EventEmitter(),input=[];
    const stdin=new EventEmitter();
    stdin.write=value=>input.push(value);
    stdin.destroy=()=>{};
    Object.assign(child,{stdin,stdout:new EventEmitter(),kill(){child.killed=true;}});
    calls.push({child,file,args,options,input});
    return child;
  }
  const worker=new MimoAlignWorker('vault',{launch,verify:async()=>'trusted/CozyAlign.exe',...extra});
  function reply(id=1,times=[50,250,360,800],index=0) {
    const buffer=Buffer.alloc(8+4*times.length);
    [id,times.length/2,...times].forEach((n,i)=>buffer.writeUInt32LE(n,i*4));
    const child=calls[index].child;
    child.stdout.emit('data',buffer.subarray(0,3));
    child.stdout.emit('data',buffer.subarray(3));
  }
  return {worker,calls,reply};
}

test('alignment is opt-in, the switch does not grant consent, and engine reset disables it',async t=>{
  assert.equal(MIMO_DEFAULTS.mimoLocalAlignment,false);
  const s={mimoLocalAlignment:'true'};normalizeMimoSettings(s);assert.equal(s.mimoLocalAlignment,false);
  assert.equal(resetPageSettings({mimoLocalAlignment:true},MIMO_DEFAULTS,'engine').mimoLocalAlignment,false);
  if(process.platform!=='win32'||process.arch!=='x64') return;
  const f=settingsFixture('chinese','mimo-tts',{mimoConsent:false});
  t.after(()=>f.dom.window.close());
  const row=f.rows.find(r=>r.nameEl.textContent.includes('MiMo 本地逐词对齐'));
  assert.ok(row);await row.change(true);
  assert.equal(f.plugin.settings.mimoLocalAlignment,true);
  assert.equal(f.plugin.settings.mimoConsent,false);
});

test('alignment rejects unsupported input without starting a process',async()=>{
  const {worker,calls}=harness(), sample=clip();
  for(const s of ['Hello 中文','Price $2.50','Area x+y','A test 2','Formula. Wait.','公式。测试','YES OK','Too '.repeat(600),'']) {
    assert.equal(await worker.request(sample,s,s,()=>true),null);
  }
  assert.equal(alignmentInput('Go now.',Buffer.from('bad')),null);
  assert.equal(calls.length,0);
  assert.equal(alignmentInput('中文示例。',sample.audioBytes).lang,2);
  assert.equal(alignmentInput('Go now.',sample.audioBytes).lang,1);
  worker.dispose();
});

test('a Mandarin paragraph can contain short initials and citations without moving subsequent words',async t=>{
  const source='新书介绍见文献7，PDF 版另有插图，参观时请先看指南文献2。';
  const {worker,calls,reply}=harness(); t.after(()=>worker.dispose());
  const sample={...clip(6),fromDeviceCache:true}, raw=Buffer.from(sample.audioBytes);
  const run=worker.request(sample,source,source,()=>true);
  await tick();
  assert.equal(calls.length,1);
  const input=calls[0].input[1].toString();
  assert.equal(input,'新书介绍见文献七批迪艾弗版另有插图参观时请先看指南文献二');
  reply(1,Array.from(input,(_,i)=>[i*160,i*160+145]).flat());
  const result=await run;
  assert.ok(result.wordCues.length>6);
  const labels=result.wordCues.map(c=>source.slice(c.start,c.end));
  assert.doesNotMatch(labels.join(''),/[A-Z0-9]/);
  assert.match(labels.join(''),/版另有插图/);
  const later=result.wordCues.find(c=>c.start===source.indexOf('版'));
  assert.equal(later.time,input.indexOf('版')*.16);
  assert.equal(result.sentenceCues[0].end,source.length);
  assert.equal(await worker.request(sample,source,source,()=>true),result);
  assert.deepEqual(sample.audioBytes,raw);
  assert.equal(calls[0].input.length,3);
  assert.ok(Object.values(result).flat().every(c=>Object.values(c).every(Number.isFinite)));
});

test('local pronunciation bridges preserve their original token spans and reject uncertain content',()=>{
  for(const [token,expected] of [['WAV','达不溜诶维'],['21','二十一'],['105','一百零五'],['10','十'],['100','一百'],['2026年','二零二六年']]){
    const text='在这里可以看到关于'+token+'的介绍。';
    const {groups,units}=alignmentWords(text);
    assert.ok(units.join('').includes(expected),token);
    const events=wordEvents(units.map((text,i)=>({text,start:i,end:i+1})),groups);
    assert.equal(events.map(e=>e.text).join(''),text.slice(0,-1));
    assert.equal(events.at(-1).end,units.length);
  }
  for(const bad of ['简短中文 with English words','计算式中有 x=2，需要检查。','这是示例，公式。','数字为3.14的例子。','以下是编号123456的说明。','混排ABC和DEF。','不能把A1读成普通的缩写。'])
    assert.equal(alignmentWords(bad),null);
});

test('warm verification sends no audio until a real clip arrives; cancellation never launches a helper',async t=>{
  let release;
  const {worker,calls,reply}=harness({verify:()=>new Promise(r=>{release=r;})});
  t.after(()=>worker.dispose());
  worker.warm(()=>true);
  const result=worker.request(clip(),'Go now.','Go now.',()=>true);
  assert.equal(calls.length,0);release('verified');await tick();
  assert.equal(calls.length,1);assert.equal(calls[0].input.length,3);
  reply();assert.ok(await result);
  const stopped=harness({verify:()=>new Promise(r=>{release=r;})});
  stopped.worker.warm(()=>true);stopped.worker.dispose();release('verified');await tick();
  assert.equal(stopped.calls.length,0);
});

test('the worker has no credentials, file arguments or transcript in its result; fragmented responses and memory hits are safe',async t=>{
  const {worker,calls,reply}=harness();t.after(()=>worker.dispose());
  const sample=clip();
  const ask=()=>worker.request(sample,'Go now.','Go now.',()=>true);
  const a=ask(),b=ask();await tick();
  assert.equal(calls.length,1);
  const {options,input,args}=calls[0];
  assert.deepEqual(args,['--stdio-v1']);
  assert.equal(options.shell,false);assert.equal(options.windowsHide,true);
  assert.deepEqual(Object.keys(options.env).sort(),['PATH','SystemRoot','WINDIR']);
  assert.deepEqual(options.stdio,['pipe','pipe','ignore']);
  assert.equal(input.length,3);assert.equal(input[1].toString(),'go now');
  reply();
  const result=await a;
  assert.equal(result.wordCues[1].time,.36);
  assert.equal(await b,result);assert.equal(await ask(),result);
  assert.equal(input.length,3);assert.deepEqual(Object.keys(sample),['audioBytes']);
  assert.ok(Object.values(result).flat().every(c=>Object.values(c).every(Number.isFinite)));
});

test('foreground replaces queued speculative work and only one frame is in flight',async t=>{
  const {worker,calls,reply}=harness();t.after(()=>worker.dispose());
  const ask=fg=>worker.request(clip(),'Go now.','Go now.',()=>true,fg);
  const active=ask(true),queued=ask(false),selected=ask(true);
  assert.equal(await queued,null);await tick();
  assert.equal(calls[0].input.length,3);
  reply(1,[]);assert.equal(await active,null);
  assert.equal(calls[0].input.length,6);
  reply(3);assert.ok(await selected);
});

test('no delivery after cancellation, loss of eligibility or failed validation',async()=>{
  let current=true;
  const {worker,calls}=harness({verify:async()=>{current=false;return 'trusted';}});
  assert.equal(await worker.request(clip(),'Go now.','Go now.',()=>current),null);
  assert.equal(calls.length,0);worker.dispose();
  const fail=harness({verify:async()=>{throw Error('private data');}});
  assert.equal(await fail.worker.request(clip(),'Go now.','Go now.',()=>true),null);
  assert.equal(fail.calls.length,0);
  await assert.rejects(verifyHelper(process.cwd(),process.cwd()),/unsafe/);
});

test('timeouts, wrong ids, invalid frames, stale data and idle retirement do not lock the player',async()=>{
  for(const mode of ['timeout','wrong-id','corrupt','idle','stop','stale','exit']){
    const {worker,calls,reply}=harness({timeoutMs:mode==='timeout'?30:2000,idleMs:10});
    let current=true;
    const pending=worker.request(clip(),'Go now.','Go now.',()=>current);await tick();
    if(mode==='wrong-id')reply(9);
    if(mode==='corrupt')reply(1,[30,500,450,800]);
    if(mode==='idle')reply(1,[]);
    if(mode==='stop')worker.dispose();
    if(mode==='stale'){current=false;reply();}
    if(mode==='exit')calls[0].child.emit('close',1);
    assert.equal(await pending,null);
    if(mode==='idle'){await new Promise(r=>setTimeout(r,35));assert.equal(calls[0].child.killed,true);}
    worker.dispose();assert.equal(calls[0].child.killed,true);
  }
});

function player() {
  const settings={speechEngine:'mimo-tts',mimoConsent:true,mimoLocalAlignment:true,readingHighlight:'dual'};
  const s={speechEngine:settings.speechEngine,sourceKind:'pdf',id:7,currentChunkIndex:0,
    audioParts:[['First.','Go now.']],audioSpeechParts:[['First.','Go now.']],currentPartIndex:1,synthesisSettings:{...settings}};
  const audio={noteReaderSessionId:7,noteReaderSentenceCues:[],duration:1,currentTime:.45};
  const p={settings,isActive:session=>session===s,currentAudio:audio,renderDocumentViews(){this.painted=true;}};
  return {s,p,audio};
}

test('local timings use original part offsets and cannot change replay timing or cached clips',async t=>{
  const {s,p,audio}=player(),{worker,reply}=harness();s.mimoAligner=worker;
  t.after(()=>worker.dispose());
  const sample=clip(),run=alignClip(p,s,sample,0,1,audio,7);
  await tick();reply();await run;
  assert.equal(p.painted,true);assert.equal(audio.noteReaderWords[1].start,10);
  assert.equal(audio.localSentences[0].start,7);
  assert.deepEqual(audio.noteReaderSentenceCues,[]);
  assert.equal(sample.wordCues,undefined);
  closeAlignment(s,audio);assert.equal(audio.noteReaderWords,null);
});

test('only the active opted-in MiMo reading can use the helper; late results are discarded',async()=>{
  for(const mode of ['disabled','revoked','engine','export','preview','segment','unload','jump','changed']){
    const {s,p,audio}=player();
    if(mode==='disabled')p.settings.mimoLocalAlignment=false;
    if(mode==='revoked')p.settings.mimoConsent=false;
    if(mode==='engine')s.speechEngine='edge-tts';
    if(mode==='export')s.kind='audio-export';
    if(mode==='preview')s.settingsPreview={};
    if(mode==='segment')p.settings.readingHighlight='sentence';
    if(mode==='unload')p.systemSpeechUnloaded=true;
    const {worker,calls,reply}=harness();s.mimoAligner=worker;
    const run=alignClip(p,s,clip(),0,1,audio,7);
    await tick();
    if(mode==='jump'){s.requestedChunkIndex=2;reply();}
    else if(mode==='changed'){p.currentAudio={};reply();}
    else {assert.ok(!enabled(p,s));assert.equal(calls.length,0);}
    await run;assert.equal(p.painted,undefined);worker.dispose();
  }
});
