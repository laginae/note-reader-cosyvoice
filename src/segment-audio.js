'use strict';
const fs = require('fs');
const { extractMp3Frames, parseWaveBuffer, bufferToArrayBuffer } = require('./audio-export');
const { MAX_ITEM_BYTES } = require('./device-audio-cache');

function readSpeechInput(input) {
  return typeof input?.text === 'string' ? input.text : fs.promises.readFile(input, 'utf8');
}

function validatedAudio(buffer, extension) {
  if (!buffer?.byteLength || buffer.byteLength > MAX_ITEM_BYTES) return false;
  try {
    if (extension === 'wav') parseWaveBuffer(buffer);
    else extractMp3Frames(buffer);
    return true;
  } catch { return false; }
}

// Capture bytes before an evicted segment can be removed. Never re-open the
// same file for a cache write after the session has released ownership.
async function storeSegment(prepared, cache, key, token, extension, current) {
  if (!current() || !key || prepared.byteLength > MAX_ITEM_BYTES) return;
  const bytes = prepared.audioBytes ?? await fs.promises.readFile(prepared.outputPath);
  if (!current() || !validatedAudio(bytes, extension)) return;
  await cache.put(key, { arrayBuffer: bufferToArrayBuffer(bytes), mimeType: extension === 'wav' ? 'audio/wav' : 'audio/mpeg',
    sentenceCues: prepared.sentenceCues, wordCues:prepared.wordCues, audioId: prepared.audioId }, token);
}

function restoreSegment(cached, extension) {
  const bytes = Buffer.from(cached.arrayBuffer);
  if (!validatedAudio(bytes, extension)) return null;
  const { numericCues } = require('@laginae/note-reader-core/speech-timing');
  return { audioBytes: bytes, byteLength: bytes.length, extension, sentenceCues: numericCues(cached.sentenceCues),
    wordCues: numericCues(cached.wordCues),
    audioId: cached.audioId, fromDeviceCache:true };
}
module.exports = { readSpeechInput, storeSegment, restoreSegment };
