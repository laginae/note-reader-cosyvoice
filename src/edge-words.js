'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { edgeProgram, externalProgram, speechEnvironment } = require('./local-process');
const { edgeTtsError } = require('./edge-errors');
const { assertSpeechPermission } = require('./speech-providers');

function findInterpreterCandidates(program, bytes, platform = process.platform) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const dir = paths.dirname(program);
  if (platform === 'win32') {
    const parent = paths.dirname(dir);
    const dirs = parent && parent !== dir ? [dir, parent] : [dir];
    const text = bytes.toString('utf8').toLowerCase();
    return dirs.map(d => paths.join(d, 'python.exe')).filter(runtime => {
      const lower = runtime.toLowerCase();
      return text.includes(`#!${lower}\n`) || text.includes(`#!${lower}\r\n`)
        || text.includes(`#!"${lower}"\n`) || text.includes(`#!"${lower}"\r\n`);
    });
  }
  const nl = bytes.indexOf(0x0a);
  if (nl <= 2 || nl > 4096 || bytes[0] !== 0x23 || bytes[1] !== 0x21) return [];
  const shebang = bytes.subarray(2, bytes[nl - 1] === 0x0d ? nl - 1 : nl).toString('utf8');
  if (paths.dirname(shebang) !== dir) return [];
  const name = paths.basename(shebang);
  return /^python(?:3(?:\.\d+)?)?$/.test(name) ? [paths.join(dir, name)] : [];
}

// Do not resolve "python" from PATH or use a guessed runtime next to a
// wrapper. Only accept a pip launcher pointing to its own interpreter.
async function edgeInterpreter(file, vault, deps = {}) {
  if (!vault) return null;
  const platform = deps.platform || process.platform;
  const resolveProgram = deps.edgeProgram || (name => edgeProgram(name, platform));
  const checkExternal = deps.externalProgram || externalProgram;
  const statFile = deps.stat || fs.promises.stat;
  const readFile = deps.readFile || fs.promises.readFile;
  try {
    const program = await checkExternal(await resolveProgram(file), vault);
    if (!program || (await statFile(program)).size > 512 * 1024) return null;
    const bytes = await readFile(program);
    for (const runtime of findInterpreterCandidates(program, bytes, platform)) {
      if (!await checkExternal(runtime, vault)) continue;
      // Preserve the virtual environment's path even for a Unix symlink.
      return runtime;
    }
  } catch { /* Standalone tools keep their normal CLI path. */ }
  return null;
}

// No text, credentials, paths or generated code in the argument list.
// Binary MP3 goes to stdout. Only structured metadata uses the error pipe.
const SCRIPT = `import asyncio,inspect,json,sys
try:
    import edge_tts
except ImportError:
    sys.stderr.write("COZY_EDGE_IMPORT_ERROR\\n")
    sys.exit(78)
async def run():
    request = json.load(sys.stdin.buffer)
    options = dict(voice=request["voice"],rate=request["rate"])
    if "boundary" in inspect.signature(edge_tts.Communicate).parameters:
        options["boundary"] = "WordBoundary"
    events = []
    async for chunk in edge_tts.Communicate(request["text"], **options).stream():
        if chunk["type"] == "audio":
            sys.stdout.buffer.write(chunk["data"])
        elif chunk["type"] == "WordBoundary" and len(events) < 4096:
            events.append(dict(text=chunk["text"],start=chunk["offset"]/1e7,end=(chunk["offset"]+chunk["duration"])/1e7))
    sys.stderr.write("\\nCOZY_WORDS:"+json.dumps(events,ensure_ascii=True)+"\\n")
asyncio.run(run())`;

function edgeWords(plugin, session, runtime, request, launch=spawn) {
  return new Promise((resolve,reject)=>{
    const check=()=>{
      assertSpeechPermission(session,plugin.settings,'edge-tts');
      if (!plugin.isActive(session)) throw new Error('Reading stopped.');
    };
    check();
    const failure=(detail='',kind)=>new Error(edgeTtsError(detail,plugin.settings.settingsLanguage,kind));
    let child;
    try {
      child=launch(runtime,['-I','-B','-c',SCRIPT],{
        shell:false,windowsHide:true,env:speechEnvironment(),stdio:['pipe','pipe','pipe'],cwd:path.dirname(runtime),
      });
    } catch { reject(failure('','command'));return; }
    plugin.currentProcess=child;
    const chunks=[];
    let size=0,metadata='',done=false;
    let pipeTimer;
    const timer=setTimeout(()=>finish(failure('','timeout')),120000);
    function finish(error) {
      if (done) return;
      done=true;
      clearTimeout(timer);
      clearTimeout(pipeTimer);
      if (plugin.currentProcess===child) plugin.currentProcess=null;
      if (error) { child.kill?.();reject(error);return; }
      let events;
      try { events=JSON.parse(metadata.split('\nCOZY_WORDS:').at(-1).split('\n')[0]); } catch {}
      resolve({audioBytes:Buffer.concat(chunks,size),events});
    }
    child.on('error',()=>finish(failure('','command')));
    // Python may exit before consuming stdin. Wait for its import result,
    // but never retry on a broken pipe or an ambiguous network error alone.
    function inputFailed(error) {
      if (done) return;
      if (error?.code !== 'EPIPE') { finish(failure()); return; }
      pipeTimer ??= setTimeout(()=>finish(failure()),2000);
    }
    child.stdin.on('error',inputFailed);
    child.stderr.on('error',()=>finish(failure()));
    child.stdout.on('error',()=>finish(failure()));
    child.stderr.on('data',b=>{ if (!done) metadata=(metadata+b.toString()).slice(-512*1024); });
    child.stdout.on('data',b=>{
      if (done) return;
      size+=b.length;
      if (size>20*1024*1024 || chunks.length>=16384) finish(failure());
      else chunks.push(b);
    });
    child.on('close',code=>{
      if (done) return;
      try { check(); } catch (error) { finish(error);return; }
      if (code===0 && size) { finish(null); return; }
      const error=failure(metadata);
      if (!size && code===78 && metadata.trimEnd().split(/\r?\n/).at(-1)==='COZY_EDGE_IMPORT_ERROR') {
        if (session && typeof session==='object') session.edgeWordsUnavailable=true;
        error.edgeWordsFallback=true;
      }
      finish(error);
    });
    try { check(); child.stdin.end(JSON.stringify(request)); }
    catch (error) { if (error?.code === 'EPIPE') inputFailed(error); else finish(error); }
  });
}
module.exports={edgeInterpreter,edgeWords,findInterpreterCandidates};
