'use strict';

const { randomBytes } = require('crypto');
const { MANUAL_RETRY } = require('./reading-wait');
const MAX = 20 * 1024 * 1024;
const id = () => randomBytes(16).toString('hex');
const failure = () => new Error('Azure Speech: word sync failed. Try sentence mode. / Azure 逐词同步失败，可尝试句子模式。');

function headers(text) {
  const fields = new Map();
  for (const line of text.split('\r\n')) {
    const i = line.indexOf(':');
    if (i>0) fields.set(line.slice(0,i).trim().toLowerCase(),line.slice(i+1).trim());
  }
  return fields;
}

// Use a separate authenticated connection per clip. The key is never a URL
// parameter. Never send SSML twice after a socket interruption.
function azureWords(plugin, options, Socket = require('ws')) {
  const {endpoint, session, verify, waitAttempt, body} = options;
  if (!/^https:\/\/[a-z0-9]{2,32}\.tts\.speech\.(?:microsoft\.com|azure\.cn)\/cognitiveservices\/v1$/.test(endpoint.href)) throw failure();
  const wait = session.readingWait;
  const url = 'wss://'+endpoint.hostname+'/tts/cognitiveservices/websocket/v1';
  const requestId = id();
  const frame = (name, type, message) => [
    'Path: '+name,'X-RequestId: '+requestId,'X-Timestamp: '+new Date().toISOString(),
    'Content-Type: '+type,'',message,
  ].join('\r\n');
  return new Promise((resolve,reject) => {
    const chunks=[];
    let socket, timer, done=false, sent=false, size=0, metadata=0, events=[];
    const handle = {destroy:()=>finish(new Error('Reading stopped.'))};
    function finish(error) {
      if (done) return;
      done=true;
      clearTimeout(timer);
      if (waitAttempt) waitAttempt.cancel=null;
      plugin.currentRequests.delete(handle);
      socket?.terminate();
      if (error) reject(error);
      else resolve({ audioBytes:Buffer.concat(chunks,size), events });
    }
    function current() {
      verify();
      if (!plugin.isActive(session)) throw failure();
    }
    const abort = () => finish(failure());
    current();
    try {
      socket=new Socket(url,{
        headers:{'Ocp-Apim-Subscription-Key':options.headers['Ocp-Apim-Subscription-Key'],'X-ConnectionId':id()},
        agent:false,followRedirects:false,rejectUnauthorized:true,perMessageDeflate:false,
        maxPayload:MAX,handshakeTimeout:15000,
      });
    } catch { reject(failure()); return; }
    plugin.currentRequests.add(handle);
    timer=setTimeout(abort,120000);
    if (waitAttempt) waitAttempt.cancel=()=>{
      if (done) return false;
      const error=new Error('Azure speech interrupted for manual retry.');
      error[MANUAL_RETRY]=true; finish(error); return true;
    };
    socket.on('unexpected-response',(_req,res)=>{
      res.destroy();
      const error=failure();
      if (!sent && Number.isInteger(res.statusCode)) {
        const {createRemoteHttpError}=require('./speech-transport');
        finish(createRemoteHttpError('Azure Speech',res.statusCode,options.failureHint,res.headers?.['retry-after']));
        return;
      }
      finish(error);
    });
    socket.on('error',abort);
    socket.on('close',abort);
    socket.on('open',()=>{
      if (done) return;
      try {
        current();
        socket.send(frame('speech.config','application/json',JSON.stringify({context:{system:{name:'CozyCat',version:'3.3.3'}}})));
        socket.send(frame('synthesis.context','application/json',JSON.stringify({synthesis:{audio:{
          outputFormat:options.headers['X-Microsoft-OutputFormat'],
          metadataOptions:{wordBoundaryEnabled:true,sentenceBoundaryEnabled:false,punctuationBoundaryEnabled:false},
        }}})));
        current();
        sent=true;
        socket.send(frame('ssml','application/ssml+xml',body));
      } catch { abort(); }
    });
    socket.on('message',(data,binary)=>{
      if (done) return;
      try {
        current();
        const bytes=Buffer.from(data);
        const length=binary ? bytes.readUInt16BE(0) : bytes.indexOf('\r\n\r\n');
        const start=binary?2:0;
        if (!sent || length<=0 || length>8192 || start+length>bytes.length) throw failure();
        const fields=headers(bytes.toString('utf8',start,start+length));
        const ref=fields.get('x-requestid');
        if (ref && ref.toLowerCase()!==requestId) return;
        const path=fields.get('path')?.toLowerCase();
        if (binary && path==='audio') {
          const audio=bytes.subarray(2+length);
          if (!audio.length) return;
          size+=audio.length;
          if (size>MAX || chunks.length>16384) throw failure();
          chunks.push(audio);
          wait?.mark(waitAttempt,'receiving'); wait?.noteData(waitAttempt,audio.length);
        } else if (!binary && path==='audio.metadata' && events) {
          metadata+=bytes.length;
          if (metadata>1024*1024) { events=null; return; }
          try {
            for (const item of JSON.parse(bytes.toString('utf8',length+4)).Metadata) {
              if (item.Type!=='WordBoundary') continue;
              const {Offset,Duration,text}=item.Data;
              if (events.length>=4096 || !Number.isFinite(Offset) || !Number.isFinite(Duration)) throw failure();
              events.push({text:text.Text,start:Offset/1e7,end:(Offset+Duration)/1e7});
            }
          } catch { events=null; }
        } else if (!binary && path==='turn.end') {
          wait?.mark(waitAttempt,'finishing');
          finish(size ? null : failure());
        } else if (path==='error' || path==='turn.error') abort();
      } catch { abort(); }
    });
  });
}

module.exports={azureWords};
