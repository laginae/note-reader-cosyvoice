'use strict';

// Opt-in Windows verification. No MiMo requests, stored audio, or vault access.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { listSystemVoices, createSystemSpeechWorker, synthesizeSystemSpeech } = require('../src/system-tts');
const { parseWaveBuffer, createWaveHeader } = require('../src/audio-export');
const { MimoAlignWorker, verifyHelper, helperRoot } = require('../src/mimo-align-worker');

async function check(aligner, label, audioBytes, text) {
  const wave = parseWaveBuffer(audioBytes);
  const clip = {audioBytes};
  const marks = await aligner.request(clip,text,text,()=>true);
  assert.ok(marks?.wordCues.length && marks.sentenceCues.length, label + ' missing alignment');
  const end = marks.wordCues.at(-1);
  assert.equal(text.slice(end.end).replace(/[\s.。]/g,''),'');
  assert.ok(end.until > end.time && end.until <= wave.dataBytes / wave.byteRate);
  if (label === 'long') assert.ok(end.time > 45);
  assert.equal(await aligner.request(clip,text,text,()=>true),marks);
  console.log(label, wave.sampleRate, 'Hz', (wave.dataBytes / wave.byteRate).toFixed(2), 's',
    marks.wordCues.length, 'words', marks.sentenceCues.length, 'sentences');
}

async function run() {
  const root = process.argv[2] ? path.resolve(process.argv[2]) : helperRoot();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'cozyalign-check-'));
  const inputPath = path.join(dir,'sample.txt'), outputPath = path.join(dir,'sample.wav');
  const aligner = new MimoAlignWorker(dir,{root});
  const worker = createSystemSpeechWorker();
  try {
    await verifyHelper(root,dir);
    const voices = await listSystemVoices();
    for (const [lang,text] of [
      ['zh','今天的天气很好。我们一起去公园散步。'],
      ['en','The sun is shining today. We are going to the park.'],
    ]) {
      const voice = voices.find(v=>v.language.startsWith(lang+'-'));
      assert.ok(voice,'Install a local '+lang+' voice for this check');
      fs.writeFileSync(inputPath,text,{encoding:'utf8',flag:'wx'});
      const {audioBytes,duration} = await synthesizeSystemSpeech({worker,voices,voice:voice.id,inputPath,outputPath,reuseBytes:true});
      fs.unlinkSync(inputPath);
      fs.unlinkSync(outputPath);
      await check(aligner,lang,audioBytes,text);
      if (lang === 'en') {
        // Repeat a public PCM clip beyond the former 32-bit offset limit at 48 kHz.
        const {formatChunk,dataChunks,sampleRate,blockAlign} = parseWaveBuffer(audioBytes);
        assert.equal(sampleRate,16000);
        assert.equal(blockAlign,2);
        const copies = Math.ceil(52/duration), pcm = Buffer.concat(dataChunks);
        const upsampled = Buffer.alloc(pcm.length*3);
        for (let i=0;i<pcm.length;i+=2) upsampled.fill(pcm.subarray(i,i+2),i*3,i*3+6);
        formatChunk.writeUInt32LE(48000,4);
        formatChunk.writeUInt32LE(96000,8);
        const header = createWaveHeader(formatChunk,upsampled.length*copies);
        await check(aligner,'long',Buffer.concat([header,...Array(copies).fill(upsampled)]),Array(copies).fill(text).join(' '));
      }
    }
  } finally {
    aligner.dispose();
    await worker?.dispose();
    for (const file of [inputPath,outputPath]) if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
}

run().catch(error=>{ console.error(error.message); process.exitCode=1; });
