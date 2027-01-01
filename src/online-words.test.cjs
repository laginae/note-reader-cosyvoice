'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('events');
const {azureWords}=require('./azure-words');
const {edgeWords}=require('./edge-words');
const {MANUAL_RETRY}=require('./reading-wait');
const {settingsFixture}=require('./test-helpers/settings-fixture.cjs');

function azure(domain='microsoft.com') {
  const plugin={currentRequests:new Set(),isActive:()=>true};
  const options={session:{},endpoint:new URL('https://westus.tts.speech.'+domain+'/cognitiveservices/v1'),
    verify(){if(options.revoked)throw Error('revoked');},body:'<speak>Go.</speak>',
    headers:{'Ocp-Apim-Subscription-Key':'sample-only','X-Microsoft-OutputFormat':'mp3'},waitAttempt:{}};
  let socket;
  class Socket extends EventEmitter {
    constructor(url,config) { super();Object.assign(this,{url,config,frames:[]});socket=this; }
    terminate(){ this.closed=true; }
    send(text){this.frames.push(text);}
    text(path,body=''){this.emit('message',Buffer.from('Path:'+path+'\r\n\r\n'+body),false);}
    audio(){
      const info=Buffer.from('Path:audio\r\n');
      this.emit('message',Buffer.concat([Buffer.from([0,info.length]),info,Buffer.from('sample')]),true);
    }
  }
  const pending=azureWords(plugin,options,Socket);
  return {plugin,socket,options,pending};
}
test('Azure key stays in headers on fixed hosts; one SSML and numeric time conversion',async()=>{
  for (const domain of ['microsoft.com','azure.cn']) {
    const {socket:s,pending,plugin,options}=azure(domain);
    s.emit('open');
    assert.equal(s.url,'wss://westus.tts.speech.'+domain+'/tts/cognitiveservices/websocket/v1');
    assert.equal(s.config.headers['Ocp-Apim-Subscription-Key'],'sample-only');
    assert.equal(s.config.followRedirects,false);
    assert.equal(s.config.rejectUnauthorized,true);
    assert.equal(s.frames.filter(v=>v.includes(options.body)).length,1);
    assert.doesNotMatch(s.frames.join(''),/sample-only/);
    assert.match(s.frames[1],/"wordBoundaryEnabled":true/);
    s.audio();
    s.text('audio.metadata',JSON.stringify({Metadata:[{Type:'WordBoundary',Data:{Offset:2000000,Duration:3000000,text:{Text:'Go'}}}]}));
    s.text('turn.end');
    const result=await pending;
    assert.deepEqual(result.events,[{text:'Go',start:.2,end:.5}]);
    assert.equal(result.audioBytes.toString(),'sample');
    assert.ok(s.closed);assert.equal(plugin.currentRequests.size,0);
  }
});
test('Azure ignores malformed metadata without discarding existing audio or issuing a new synthesis',async()=>{
  const {socket:s,pending}=azure();
  s.emit('open');s.audio();s.text('audio.metadata','not valid');s.text('turn.end');
  const result=await pending; assert.equal(result.events,null);assert.equal(result.audioBytes.length,6);
});
test('Azure does not send on revocation, follow redirects, leak provider details or replay interrupted requests',async()=>{
  for (const type of ['revoked','manual','stop','broken','throttle','disconnect']) {
    const {socket:s,pending,plugin,options}=azure();
    if (type==='revoked') options.revoked=true;
    if (type==='throttle') s.emit('unexpected-response',{}, {statusCode:429,destroy(){}});
    else s.emit('open');
    if (type==='revoked') assert.deepEqual(s.frames,[]);
    if (type==='stop') [...plugin.currentRequests][0].destroy();
    if (type==='manual') assert.equal(options.waitAttempt.cancel(),true);
    if (type==='broken') s.emit('error',Error('secret echo'));
    if (type==='disconnect') {s.audio();s.emit('close');}
    await assert.rejects(pending,e=> !/secret|sample-only|Go\./.test(e.message)
      && (type!=='manual'||e[MANUAL_RETRY]) && (type!=='throttle'||e.statusCode===429));
    assert.ok(s.closed);assert.equal(plugin.currentRequests.size,0);
  }
  assert.throws(()=>azure('example.org'),/Azure/);
});
test('Edge uses isolated stdin and metadata pipes without a text argument or subtitle sidecar',async()=>{
  let child,body;
  const plugin={settings:{edgeTtsConsent:true},isActive:()=>true};
  const pending=edgeWords(plugin,{},'trusted-runtime',{text:'Public example'},(file,args,opts)=>{
    assert.deepEqual(args.slice(0,3),['-I','-B','-c']);
    assert.doesNotMatch(args.join(' '),/Public example/);
    assert.equal(opts.shell,false);
    child=new EventEmitter();
    child.stdin=Object.assign(new EventEmitter(),{end:value=>body=JSON.parse(value)});
    child.stdout=new EventEmitter();child.stderr=new EventEmitter();
    return child;
  });
  assert.equal(body.text,'Public example');
  child.stdout.emit('data',Buffer.from('audio'));
  child.stderr.emit('data',Buffer.from('\nCOZY_WORDS:[{"start":0,"end":1,"text":"Public"}]\n'));
  child.emit('close',0);
  const result=await pending;
  assert.equal(result.events[0].end,1);
  assert.equal(result.audioBytes.toString(),'audio');
  assert.equal(plugin.currentProcess,null);
});
test('shipping OpenRouter path preserves ZDR; unsupported models and exports stay audio-only',async t=>{
  const f=settingsFixture('english','openrouter-tts',{openRouterModel:'hexgrad/kokoro-82m',openRouterConsent:true});
  t.after(()=>f.dom.window.close());
  const plugin=Object.create(f.pluginClass.prototype);
  Object.assign(plugin,{settings:{...f.plugin.settings,readingHighlight:'dual'},readOpenRouterKey:async()=>'sample-only',
    isActive:()=>true,updateStatus(){},writeRuntimeLog:async()=>{},getSegmentTiming:()=>({fraction:0})});
  const session={id:1,files:[],speechEngine:'openrouter-tts',chunks:['Go.'],sourceKind:'markdown',
    currentChunkIndex:0,synthesisSettings:plugin.settings,speechPartLimit:800};
  let count=0;
  plugin.requestRemoteAudio=async req=>{
    count++;
    const body=JSON.parse(req.body);
    assert.equal(body.provider.zdr,true);assert.equal(body.provider.data_collection,'deny');
    assert.deepEqual(body.timestamp_granularities,['word']);
    const mp3=Buffer.alloc(417);mp3.set([255,251,144,192]);
    return req.decodeAudio(Buffer.from(JSON.stringify({audio:mp3.toString('base64'),media_type:'audio/mpeg',
      words:[{text:'Go.',start:.001,end:.021}]})));
  };
  const prepared=await plugin.prepareChunk('Go.',0,session);
  assert.equal(count,1);assert.equal(prepared.wordCues[0].start,0);assert.equal(prepared.sentenceCues.length,1);
  assert.deepEqual(session.files,[]);
  plugin.requestRemoteAudio=async req=>{
    assert.equal(JSON.parse(req.body).timestamp_granularities,undefined);assert.equal(req.expectedContentType,'audio/mpeg');
  };
  await plugin.runOpenRouterTts({text:'Go.'},'audio.mp3',session);
  plugin.settings.openRouterModel='microsoft/mai-voice-2.1';
  await plugin.runOpenRouterTts({text:'Go.'},null,session);
});
