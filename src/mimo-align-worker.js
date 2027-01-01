'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { createHash } = require('crypto');
const { spawn } = require('child_process');
const { localPath, isInsideDirectory } = require('./local-process');
const { parseWaveBuffer } = require('./audio-export');
const { timedSpeech } = require('@laginae/note-reader-core/speech-timing');
const { alignmentWords, wordEvents } = require('./mimo-words');

// Pinned local build. No executable path, arguments or downloads from vault settings.
const PIN = 'cb0f484a9454b9a21af1d0cc76c1ef987e7b6bfe7ae117b91bfd2223735408b1';
const hash = data => createHash('sha256').update(data).digest('hex');
function helperRoot() {
  const base = require('process').env.LOCALAPPDATA;
  if (os.platform() !== 'win32' || os.arch() !== 'x64' || !localPath(base)) return null;
  return path.join(base,'CozyCat','MiMoAlign',PIN.slice(0,16));
}

async function verifyManifestEntries(dir, files, signal) {
  const wanted = new Set(['package.json', ...Object.keys(files)]);
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && ['en', 'zh'].includes(entry.name)) {
      const subDir = path.join(dir, entry.name);
      if (path.relative(subDir, await fs.promises.realpath(subDir))) throw Error('unsafe');
      for (const sub of await fs.promises.readdir(subDir, { withFileTypes: true })) {
        if (!sub.isFile() || !wanted.has(`${entry.name}/${sub.name}`)) throw Error('unexpected');
      }
      continue;
    }
    if (!entry.isFile() || !wanted.has(entry.name)) throw Error('unexpected');
  }
  for (const [name, digest] of Object.entries(files)) {
    const full = path.join(dir, name);
    if (signal?.aborted || path.relative(full, await fs.promises.realpath(full))) throw Error('unsafe');
    const info = await fs.promises.lstat(full);
    if (!info.isFile() || info.size > 64 * 1024 * 1024) throw Error('unsafe');
    const check = createHash('sha256');
    for await (const bytes of fs.createReadStream(full, { signal, highWaterMark: 1024 * 1024 })) check.update(bytes);
    if (check.digest('hex') !== digest) throw Error('integrity');
  }
}

async function verifyHelper(root,vault,signal) {
  if (!root || !vault || !localPath(root)) throw Error('unavailable');
  const dir = await fs.promises.realpath(root);
  const base = await fs.promises.realpath(vault);
  if (path.relative(dir,root) || !localPath(dir) || isInsideDirectory(dir,base)) throw Error('unsafe');
  const file = path.join(dir,'package.json');
  const stat = await fs.promises.lstat(file);
  if (!stat.isFile() || stat.size>8192) throw Error('manifest');
  const manifest = await fs.promises.readFile(file,{signal});
  if (hash(manifest)!==PIN) throw Error('manifest');
  await verifyManifestEntries(dir, JSON.parse(manifest).files, signal);
  return path.join(dir,'CozyAlign.exe');
}

function alignmentInput(text,bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length>9*1024*1024) return null;
  const plan=alignmentWords(text);
  if (!plan) return null;
  const {units}=plan, zh=plan.lang===2;
  if (!units || units.length<2 || units.length>512 || units.some(t=>t.length>40)) return null;
  let wav;
  try { wav=parseWaveBuffer(bytes); } catch { return null; }
  const {sampleRate,channels,bitsPerSample,dataBytes,blockAlign,byteRate,dataChunks}=wav;
  const duration=dataBytes/byteRate;
  if (sampleRate<8000 || sampleRate>48000 || channels>2 || bitsPerSample!==16 ||
      blockAlign!==channels*2 || byteRate!==sampleRate*blockAlign || dataBytes>8388608 ||
      dataChunks.length>128 || duration<.25 || duration>90 ||
      units.length/duration>(zh?12:8) || units.length/duration<(zh?1.2:.6)) return null;
  return {...plan,wav,duration};
}

function sendFrame(stream,id,input) {
  const {units,lang,wav}=input;
  const text=Buffer.from(units.join(lang===1?' ':''));
  const header=Buffer.alloc(28);
  [0x31414343,id,lang,wav.sampleRate,wav.channels,text.length,wav.dataBytes]
    .forEach((value,i)=>header.writeUInt32LE(value,i*4));
  stream.write(header);
  stream.write(text);
  for (const block of wav.dataChunks) stream.write(block);
}

function readTiming(reply,input,source,spoken) {
  const events=input.units.map((text,i)=>({
    text, start:reply.readUInt32LE(8+i*8)/1000, end:reply.readUInt32LE(12+i*8)/1000,
  }));
  if (events.some((e,i)=>e.end<=e.start || e.end>input.duration+.001 ||
      (i>0 && e.start<events[i-1].end))) return null;
  const marks=timedSpeech(source,spoken,wordEvents(events,input.groups),input.duration);
  if (marks && input.groups) {
    // Approximate pronunciations only bridge the gap. Keep sentence
    // highlighting while a number or abbreviation is being spoken.
    marks.wordCues=marks.wordCues.filter(c=>!/[\da-z]/i.test(source.slice(c.start,c.end)));
    if (!marks.wordCues.length) return null;
  }
  return marks;
}

// Each process has at most one input in flight. Later foreground navigation
// replaces queued work, never spawns additional workers or resends audio.
class MimoAlignWorker {
  constructor(vault,{root=helperRoot(),verify=verifyHelper,launch=spawn,idleMs=45000,timeoutMs=15000,
      verifyTimeoutMs=timeoutMs*4,coldTimeoutMs=timeoutMs*3}={}) {
    this.vault=vault; this.root=root; this.verify=verify; this.launch=launch;
    this.idleMs=idleMs; this.timeoutMs=timeoutMs;
    this.verifyTimeoutMs=verifyTimeoutMs; this.coldTimeoutMs=coldTimeoutMs;
    this.sequence=0; this.loadedLang=0;
    this.results=new WeakMap();
  }
  // Verify and start the process while the first clip is being prepared.
  // No transcript or audio is sent until a real alignment job is ready.
  warm(current) {
    if (this.closed || this.failed || this.child || this.active || this.pending || !current()) return;
    this.pending={warm:true,current,resolve(){}};
    void this.pump();
  }
  request(clip,source,spoken,current,foreground=true) {
    if (this.closed || this.failed || !current()) return Promise.resolve(null);
    if (this.results.has(clip)) return Promise.resolve(this.results.get(clip));
    const duplicate=[this.active,this.pending].find(job=>job?.clip===clip);
    if (duplicate) {
      if (foreground) { duplicate.foreground=true; duplicate.current=current; }
      return duplicate.promise;
    }
    if (this.pending && !foreground) return Promise.resolve(null);
    const input=alignmentInput(spoken,clip.audioBytes);
    if (!input) { this.results.set(clip,null); return Promise.resolve(null); }
    let resolve;
    const promise=new Promise(done=>{resolve=done;});
    const job={id:++this.sequence,clip,source,spoken,input,current,foreground,resolve,promise};
    this.pending?.resolve(null);
    this.pending=job;
    this.pump();
    return promise;
  }
  async pump() {
    if (this.active || !this.pending || this.closed || this.failed) return;
    clearTimeout(this.idle);
    const job=this.active=this.pending;
    this.pending=null;
    let abort;
    try {
      if (!job.current()) { this.finish(null,false); return; }
      if (!this.child) {
        abort=this.abort=new AbortController();
        this.timer=setTimeout(()=>this.recover(job),this.verifyTimeoutMs);
        const executable=await this.verify(this.root,this.vault,abort.signal);
        // A late verifier must not disarm the next clip's deadline.
        if (this.closed || this.failed || this.active!==job || abort.signal.aborted) return;
        clearTimeout(this.timer); this.timer=null;
        if (!job.current()) { this.finish(null,false); return; }
        const env=require('process').env;
        const child=this.child=this.launch(executable,['--stdio-v1'],{
          cwd:path.dirname(executable),shell:false,windowsHide:true,stdio:['pipe','pipe','ignore'],
          env:{SystemRoot:env.SystemRoot,WINDIR:env.WINDIR,PATH:path.join(env.SystemRoot || 'C:\\Windows','System32')},
        });
        this.loadedLang=0;
        const lost=()=>{if(child===this.child)this.fail();};
        child.on('error',lost); child.on('close',lost);
        child.stdin.on('error',lost); child.stdout.on('error',lost);
        child.stdout.on('data',part=>{ if (child===this.child) this.receive(part); });
      }
      if (job.warm || !job.current()) { this.finish(null,false); return; }
      const limit=this.loadedLang===job.input.lang ? this.timeoutMs : this.coldTimeoutMs;
      this.timer=setTimeout(()=>this.recover(job),limit);
      this.reply=Buffer.alloc(0);
      sendFrame(this.child.stdin,job.id,job.input);
    } catch {
      if (this.active===job && !this.closed && !abort?.signal.aborted) this.fail();
    }
  }
  receive(bytes) {
    const job=this.active;
    if (!job || !this.reply || this.reply.length+bytes.length>8+job.input.units.length*8) { this.fail(); return; }
    this.reply=Buffer.concat([this.reply,bytes]);
    if (this.reply.length<8) return;
    const count=this.reply.readUInt32LE(4);
    if (this.reply.readUInt32LE(0)!==job.id || count && count!==job.input.units.length ||
        this.reply.length>8+count*8) { this.fail(); return; }
    if (this.reply.length<8+count*8) return;
    this.loadedLang=job.input.lang;
    try {
      if (!job.current()) { this.finish(null,false); return; }
      this.finish(count ? readTiming(this.reply,job.input,job.source,job.spoken) : null,true);
    } catch { this.fail(); }
  }
  finish(result,cache) {
    const job=this.active;
    this.active=null; this.reply=null; clearTimeout(this.timer); this.timer=null;
    if (cache) this.results.set(job.clip,result);
    job.resolve(result);
    if (this.pending) void this.pump();
    else {
      this.idle=setTimeout(()=>this.retire(),this.idleMs);
      this.idle.unref?.();
    }
  }
  recover(job) {
    if (!job || job!==this.active) return;
    this.active=null; this.reply=null; clearTimeout(this.timer); this.timer=null;
    this.retire();
    job?.resolve(null);
    if (this.pending && !this.closed && !this.failed) void this.pump();
  }
  retire() {
    this.abort?.abort(); this.abort=null;
    this.loadedLang=0;
    const child=this.child; this.child=null;
    if (child) {
      child.stdin?.destroy?.();
      child.stdout?.destroy?.();
      child.kill();
      child.unref?.();
    }
  }
  fail() { this.failed=true;this.dispose(); }
  dispose() {
    this.closed=true;
    clearTimeout(this.timer);clearTimeout(this.idle);
    this.timer=this.idle=null;
    this.active?.resolve(null); this.pending?.resolve(null);
    this.active=this.pending=this.reply=null;
    this.results=new WeakMap();
    this.retire();
  }
}

module.exports={MimoAlignWorker,helperRoot,verifyHelper,verifyManifestEntries,alignmentInput};
