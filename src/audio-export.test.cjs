'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  bufferToArrayBuffer,
  buildExportAudioFileName,
  extractMp3Frames,
  mergeMp3Files,
  mergeWaveFiles,
  parseWaveBuffer,
} = require('./audio-export');

function createPcmWave(samples, options = {}) {
  const channels = options.channels || 1;
  const sampleRate = options.sampleRate || 24000;
  const bitsPerSample = 16;
  const blockAlign = channels * (bitsPerSample / 8);
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((sample, index) => data.writeInt16LE(sample, index * 2));
  const output = Buffer.alloc(44 + data.length);
  output.write('RIFF', 0, 'ascii');
  output.writeUInt32LE(output.length - 8, 4);
  output.write('WAVE', 8, 'ascii');
  output.write('fmt ', 12, 'ascii');
  output.writeUInt32LE(16, 16);
  output.writeUInt16LE(1, 20);
  output.writeUInt16LE(channels, 22);
  output.writeUInt32LE(sampleRate, 24);
  output.writeUInt32LE(sampleRate * blockAlign, 28);
  output.writeUInt16LE(blockAlign, 32);
  output.writeUInt16LE(bitsPerSample, 34);
  output.write('data', 36, 'ascii');
  output.writeUInt32LE(data.length, 40);
  data.copy(output, 44);
  return output;
}

test('WAV joins shorten only long silent boundaries without touching speech or internal pauses', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'note-reader-trim-test-'));
  try {
    const silence = Array(1000).fill(0);
    const speech = [2, 10, -20, 100, -2];
    const a = path.join(directory, 'a.wav');
    const b = path.join(directory, 'b.wav');
    const out = path.join(directory, 'out.wav');
    const first = [...silence, ...speech, ...silence, ...speech, ...silence];
    const second = [...silence, ...speech, ...silence];
    fs.writeFileSync(a, createPcmWave(first, { sampleRate: 1000 }));
    fs.writeFileSync(b, createPcmWave(second, { sampleRate: 1000 }));
    const result = await mergeWaveFiles([a, b], out);
    const expected = [...first.slice(0, -850), ...second.slice(850)];
    assert.deepEqual(Buffer.concat(parseWaveBuffer(fs.readFileSync(out)).dataChunks),
      createPcmWave(expected).subarray(44));
    assert.equal(result.bytes, fs.statSync(out).size);
    await mergeWaveFiles([a], out);
    assert.deepEqual(Buffer.concat(parseWaveBuffer(fs.readFileSync(out)).dataChunks),
      createPcmWave(first).subarray(44));
    fs.writeFileSync(a, createPcmWave(silence, { sampleRate: 1000 }));
    fs.writeFileSync(b, createPcmWave(silence, { sampleRate: 1000 }));
    await mergeWaveFiles([a, b], out);
    assert.equal(parseWaveBuffer(fs.readFileSync(out)).dataBytes, 4000);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('WAV boundary detection preserves short pauses and speech in either stereo channel', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'note-reader-stereo-test-'));
  try {
    const a = path.join(directory, 'a.wav');
    const out = path.join(directory, 'out.wav');
    const samples = [...Array(400).fill(0), ...Array.from({ length: 2000 }, (_, i) => i % 2 ? 2 : 0), ...Array(400).fill(0)];
    fs.writeFileSync(a, createPcmWave(samples, { channels: 2, sampleRate: 1000 }));
    await mergeWaveFiles([a, a], out);
    assert.deepEqual(Buffer.concat(parseWaveBuffer(fs.readFileSync(out)).dataChunks),
      createPcmWave([...samples, ...samples], { channels: 2 }).subarray(44));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

function createMp3Frame(fill = 0x11) {
  const frameLength = Math.floor((144 * 128000) / 44100);
  const frame = Buffer.alloc(frameLength, fill);
  frame[0] = 0xff;
  frame[1] = 0xfb;
  frame[2] = 0x90;
  frame[3] = 0xc0;
  return frame;
}

function createId3Tag(payloadLength = 4) {
  const tag = Buffer.alloc(10 + payloadLength);
  tag.write('ID3', 0, 'ascii');
  tag[3] = 4;
  tag[9] = payloadLength;
  return tag;
}

test('buildExportAudioFileName creates a filesystem-safe narration name', () => {
  assert.equal(buildExportAudioFileName('Paper: results?', 'mp3'), 'Paper- results- - narration.mp3');
  assert.equal(buildExportAudioFileName('  ', 'invalid'), 'note - narration.wav');
  assert.equal(
    buildExportAudioFileName('Paper', 'mp3', 'selection'),
    'Paper - selection narration.mp3'
  );
  assert.equal(
    buildExportAudioFileName('Paper', 'wav', 'from-selection'),
    'Paper - continued narration.wav'
  );
});

test('bufferToArrayBuffer preserves only the selected buffer bytes', () => {
  const source = Buffer.from([1, 2, 3, 4]);
  const sliced = source.subarray(1, 3);
  assert.deepEqual(Array.from(new Uint8Array(bufferToArrayBuffer(sliced))), [2, 3]);
});

test('mergeWaveFiles concatenates PCM data and preserves the format', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'note-reader-wav-test-'));
  const firstPath = path.join(directory, 'first.wav');
  const secondPath = path.join(directory, 'second.wav');
  const outputPath = path.join(directory, 'combined.wav');
  try {
    fs.writeFileSync(firstPath, createPcmWave([100, 200]));
    fs.writeFileSync(secondPath, createPcmWave([-300, 400, 500]));
    const result = await mergeWaveFiles([firstPath, secondPath], outputPath);
    const parsed = parseWaveBuffer(fs.readFileSync(outputPath));
    assert.equal(result.extension, 'wav');
    assert.equal(result.segments, 2);
    assert.equal(parsed.sampleRate, 24000);
    assert.equal(parsed.dataBytes, 10);
    assert.deepEqual(
      Array.from(Buffer.concat(parsed.dataChunks).values()),
      Array.from(Buffer.concat([
        createPcmWave([100, 200]).subarray(44),
        createPcmWave([-300, 400, 500]).subarray(44),
      ]).values())
    );
  } finally {
    fs.rmSync(directory, { force: true, recursive: true });
  }
});

test('mergeWaveFiles rejects incompatible segment formats', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'note-reader-wav-mismatch-'));
  const firstPath = path.join(directory, 'first.wav');
  const secondPath = path.join(directory, 'second.wav');
  try {
    fs.writeFileSync(firstPath, createPcmWave([1], { sampleRate: 24000 }));
    fs.writeFileSync(secondPath, createPcmWave([2], { sampleRate: 22050 }));
    await assert.rejects(
      () => mergeWaveFiles([firstPath, secondPath], path.join(directory, 'combined.wav')),
      /different audio formats/
    );
  } finally {
    fs.rmSync(directory, { force: true, recursive: true });
  }
});

test('mergeMp3Files strips tags and joins valid Layer III frames', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'note-reader-mp3-test-'));
  const firstPath = path.join(directory, 'first.mp3');
  const secondPath = path.join(directory, 'second.mp3');
  const outputPath = path.join(directory, 'combined.mp3');
  const id3v1 = Buffer.alloc(128);
  id3v1.write('TAG', 0, 'ascii');
  try {
    fs.writeFileSync(firstPath, Buffer.concat([createId3Tag(), createMp3Frame(0x11), createMp3Frame(0x22), id3v1]));
    fs.writeFileSync(secondPath, Buffer.concat([createMp3Frame(0x33), createMp3Frame(0x44)]));
    const result = await mergeMp3Files([firstPath, secondPath], outputPath);
    const output = fs.readFileSync(outputPath);
    const parsed = extractMp3Frames(output);
    assert.equal(result.extension, 'mp3');
    assert.equal(result.segments, 2);
    assert.equal(result.frames, 4);
    assert.equal(parsed.frames.length, 4);
    assert.notEqual(output.toString('ascii', 0, 3), 'ID3');
    assert.notEqual(output.toString('ascii', output.length - 128, output.length - 125), 'TAG');
  } finally {
    fs.rmSync(directory, { force: true, recursive: true });
  }
});

test('MP3 tails accept bounded tags and padding, never a partial frame or an invalid APE size', () => {
  const frame = createMp3Frame();
  const ape = Buffer.alloc(32);
  ape.write('APETAGEX');
  ape.writeUInt32LE(2000, 8);
  ape.writeUInt32LE(32, 12);
  const tag = Buffer.alloc(128);
  tag.write('TAG');
  for (const tail of [[createId3Tag(), ape, tag], [tag, Buffer.alloc(4)], [Buffer.alloc(2), tag]]) {
    assert.deepEqual(extractMp3Frames(Buffer.concat([frame, ...tail])).frames, [frame]);
  }
  ape.writeUInt32LE(99, 12);
  for (const tail of [ape, createId3Tag().subarray(0, 11), frame.subarray(0, 2), Buffer.from([0, 1])]) {
    assert.throws(() => extractMp3Frames(Buffer.concat([frame, tail])), /MP3/);
  }
});

test('merge reads WAV once, batches MP3 frames, honors size limits and unlinks cancelled output', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cozy-merge-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const originalRead = fs.promises.readFile, originalOpen = fs.promises.open;
  let reads = 0, writes = 0;
  t.mock.method(fs.promises, 'readFile', (...args) => { reads++; return originalRead(...args); });
  t.mock.method(fs.promises, 'open', async (...args) => {
    const handle = await originalOpen(...args);
    const write = handle.write.bind(handle);
    handle.write = (...values) => { writes++; return write(...values); };
    return handle;
  });
  for (const merge of [mergeWaveFiles, mergeMp3Files]) {
    const input = path.join(dir, 'input'), output = path.join(dir, 'output');
    const mp3 = merge === mergeMp3Files;
    const data = mp3 ? Buffer.concat(Array(200).fill(createMp3Frame())) : createPcmWave([22, 33]);
    fs.writeFileSync(input, data);
    reads = writes = 0;
    const result = await merge([input, input], output);
    assert.equal(reads, 2);
    assert.equal(writes, mp3 ? 2 : 3);
    if (mp3) assert.deepEqual(fs.readFileSync(output), Buffer.concat([data, data]));
    await assert.rejects(merge([input, input], output, { maxBytes: result.bytes - 1 }), /safety limit/);
    assert.equal(fs.existsSync(output), false);
    reads = writes = 0;
    await assert.rejects(merge([input, input], output, { cancelled: () => writes > 0 }), /cancelled/);
    assert.equal(reads, 1);
    assert.equal(fs.existsSync(output), false);
  }
});
