'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { edgeProgram, externalProgram, speechEnvironment } = require('./local-process');
const { edgeTtsError } = require('./edge-errors');
const { assertSpeechPermission } = require('./speech-providers');

// Do not resolve "python" from PATH or use a guessed runtime next to a
// wrapper. Only accept a pip launcher pointing to its own interpreter.
async function edgeInterpreter(file, vault) {
  if (!vault) return null;
  try {
    const program=await externalProgram(await edgeProgram(file),vault);
    if (!program || (await fs.promises.stat(program)).size>512*1024) return null;
    const dir=path.dirname(program);
    const bytes=await fs.promises.readFile(program);
    const names=process.platform==='win32' ? ['python.exe'] : ['python','python3'];
    for (const name of names) {
      const runtime=path.join(dir,name);
      const header=Buffer.from('#!'+runtime+'\n');
      const quoted=Buffer.from('#!"'+runtime+'"\n');
      if (!(process.platform==='win32' ? bytes.includes(header) || bytes.includes(quoted)
        : bytes.subarray(0,header.length).equals(header))) continue;
      if (!await externalProgram(runtime,vault)) continue;
      // Preserve the virtual environment's path even for a Unix symlink.
      return runtime;
    }
  } catch { /* Standalone tools keep their normal CLI path. */ }
  return null;
}

// No text, credentials, paths or generated code in the argument list.
// Binary MP3 goes to stdout. Only structured metadata uses the error pipe.
const SCRIPT = `import asyncio,inspect,json,sys
import edge_tts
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
    const timer=setTimeout(()=>finish(failure('','timeout')),120000);
    function finish(error) {
      if (done) return;
      done=true;
      clearTimeout(timer);
      if (plugin.currentProcess===child) plugin.currentProcess=null;
      if (error) { child.kill();reject(error);return; }
      let events;
      try { events=JSON.parse(metadata.split('\nCOZY_WORDS:').at(-1).split('\n')[0]); } catch {}
      resolve({audioBytes:Buffer.concat(chunks,size),events});
    }
    child.on('error',()=>finish(failure('','command')));
    child.stdin.on('error',()=>finish(failure()));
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
      finish(code===0 && size ? null : failure(metadata));
    });
    try { check(); child.stdin.end(JSON.stringify(request)); } catch (error) { finish(error); }
  });
}
module.exports={edgeInterpreter,edgeWords};
