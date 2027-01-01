'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('events');
const {azureWords}=require('./azure-words');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {edgeWords,edgeInterpreter,findInterpreterCandidates}=require('./edge-words');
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

test('edgeInterpreter matches Windows parent/same-dir case-insensitive CRLF shebangs and Unix python3.x',async t=>{
  // Windows runners can expose TEMP via an 8.3 alias. Vary only case and line endings.
  const root=await fs.promises.mkdtemp(path.join(await fs.promises.realpath(os.tmpdir()),'cozy-edge-interp-'));
  const vault=path.join(root,'vault');
  await fs.promises.mkdir(vault);
  t.after(()=>fs.promises.rm(root,{recursive:true,force:true}));
  if (process.platform==='win32') {
    // Standard Windows Python / Conda layout: python.exe in parent of Scripts\ with lowercase CRLF shebang.
    const pyRoot=path.join(root,'Py312');
    const scripts=path.join(pyRoot,'Scripts');
    await fs.promises.mkdir(scripts,{recursive:true});
    const pyExe=path.join(pyRoot,'python.exe');
    const edgeExe=path.join(scripts,'edge-tts.exe');
    await fs.promises.writeFile(pyExe,'');
    await fs.promises.writeFile(edgeExe,Buffer.concat([Buffer.from([0x4d,0x5a,0xff,0x00]),Buffer.from(`#!${pyExe.toLowerCase()}\r\n`)]));
    assert.equal(await edgeInterpreter(edgeExe,vault),await fs.promises.realpath(pyExe));
    // Quoted path with spaces and CRLF.
    const spacedRoot=path.join(root,'Python 312');
    const spacedScripts=path.join(spacedRoot,'Scripts');
    await fs.promises.mkdir(spacedScripts,{recursive:true});
    const spacedPy=path.join(spacedRoot,'python.exe');
    const spacedEdge=path.join(spacedScripts,'edge-tts.exe');
    await fs.promises.writeFile(spacedPy,'');
    await fs.promises.writeFile(spacedEdge,Buffer.from(`#!"${spacedPy.toUpperCase()}"\r\n`));
    assert.equal(await edgeInterpreter(spacedEdge,vault),await fs.promises.realpath(spacedPy));
    // Untrusted external target outside dir/parent is rejected.
    const badEdge=path.join(scripts,'edge-tts.exe');
    await fs.promises.writeFile(badEdge,Buffer.from(`#!${spacedPy}\r\n`));
    assert.equal(await edgeInterpreter(badEdge,vault),null);
    // Inside vault is always rejected.
    const vaultScripts=path.join(vault,'Scripts');
    await fs.promises.mkdir(vaultScripts,{recursive:true});
    const vaultPy=path.join(vault,'python.exe');
    const vaultEdge=path.join(vaultScripts,'edge-tts.exe');
    await fs.promises.writeFile(vaultPy,'');
    await fs.promises.writeFile(vaultEdge,Buffer.from(`#!${vaultPy}\r\n`));
    assert.equal(await edgeInterpreter(vaultEdge,vault),null);
  }
  // Unix versioned python3.x support and strict rejection of env/args/other dirs.
  const unixDeps=shebang=>({
    platform:'linux',
    edgeProgram:async f=>f,
    externalProgram:async f=>f,
    stat:async()=>({size:128}),
    readFile:async()=>Buffer.from(shebang),
  });
  assert.equal(await edgeInterpreter('/opt/venv/bin/edge-tts','/vault',unixDeps('#!/opt/venv/bin/python3.12\n')),'/opt/venv/bin/python3.12');
  assert.equal(await edgeInterpreter('/opt/venv/bin/edge-tts','/vault',unixDeps('#!/opt/venv/bin/python3.11\r\n')),'/opt/venv/bin/python3.11');
  assert.equal(await edgeInterpreter('/opt/venv/bin/edge-tts','/vault',unixDeps('#!/opt/venv/bin/python3\n')),'/opt/venv/bin/python3');
  assert.equal(await edgeInterpreter('/opt/venv/bin/edge-tts','/vault',unixDeps('#!/usr/bin/env python3\n')),null);
  assert.equal(await edgeInterpreter('/opt/venv/bin/edge-tts','/vault',unixDeps('#!/opt/venv/bin/python3 -u\n')),null);
  assert.equal(await edgeInterpreter('/opt/venv/bin/edge-tts','/vault',unixDeps('#!/other/bin/python3.12\n')),null);
  assert.deepEqual(findInterpreterCandidates('C:\\Py\\Scripts\\edge-tts.exe',Buffer.from('#!c:\\py\\python.exe\r\n'),'win32'),['C:\\Py\\python.exe']);
});

test('a broken Edge pipe alone times out without retrying or resending',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const plugin={settings:{edgeTtsConsent:true},isActive:()=>true};
  const session={};
  let killed=0;
  const promise=edgeWords(plugin,session,'dummy',{text:'Sample.'},()=>Object.assign(new EventEmitter(),{
    stdout:new EventEmitter(),stderr:new EventEmitter(),kill(){killed++;},
    stdin:Object.assign(new EventEmitter(),{end(){throw Object.assign(new Error('Closed'),{code:'EPIPE'});}}),
  }));
  t.mock.timers.tick(2000);
  await assert.rejects(promise,error=>!error.edgeWordsFallback);
  assert.equal(killed,1);
  assert.equal(session.edgeWordsUnavailable,undefined);
  assert.equal(plugin.currentProcess,null);
});

test('edgeWords flags missing edge_tts under Python -I for graceful fallback without flagging network errors',async()=>{
  const run=(stderr,code,pipeFirst=false)=>{
    let child;
    const session={};
    const plugin={settings:{edgeTtsConsent:true},isActive:()=>true};
    const pending=edgeWords(plugin,session,'trusted-runtime',{text:'Sample'},()=>{
      child=new EventEmitter();
      child.stdin=Object.assign(new EventEmitter(),{end(){}});
      child.stdout=new EventEmitter();child.stderr=new EventEmitter();
      child.kill=()=>{};
      return child;
    });
    if (pipeFirst) child.stdin.emit('error',Object.assign(new Error('Closed'),{code:'EPIPE'}));
    child.stderr.emit('data',Buffer.from(stderr));
    child.emit('close',code);
    return {pending,session};
  };
  for (const pipeFirst of [false,true]) {
    const {pending,session}=run('COZY_EDGE_IMPORT_ERROR\n',78,pipeFirst);
    await assert.rejects(pending,err=>err.edgeWordsFallback===true);
    assert.equal(session.edgeWordsUnavailable,true);
  }
  const net=run('HTTP 403 Forbidden\n',1);
  await assert.rejects(net.pending,err=>!err.edgeWordsFallback && /403/.test(err.message));
  assert.equal(net.session.edgeWordsUnavailable,undefined);
  for (const [detail,code] of [['',78], ['COZY_EDGE_IMPORT_ERROR',1], ['ModuleNotFoundError: unrelated',1]]) {
    const {pending,session}=run(detail,code,true);
    await assert.rejects(pending,err=>!err.edgeWordsFallback);
    assert.equal(session.edgeWordsUnavailable,undefined);
  }
});
