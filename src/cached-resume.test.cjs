'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { DeviceAudioCache } = require('./device-audio-cache');
const { planSpeechParts } = require('./speech-parts');
const { cachedAudioCheckpoint, normalizeReadingPosition, splitResumedChunks } = require('./reading-position');
const bundled = fs.readFileSync(path.join(__dirname, '../dist/test-entry.cjs'), 'utf8');

const chapter = 'The first sentence is long enough to stand on its own. The second sentence marks the part that was playing before the break. The final sentence keeps the reading going.';
const before = 'A short introduction.';
const file = { path: 'Public/resume.md', basename: 'Public example', extension: 'md', stat: { mtime: 1 } };

async function fixture(t, { duration = 30 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cozy-resume-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const starts = [], notices = [], rows = new Map(), synth = [];
  class Audio {
    constructor() { this.duration = duration; this.currentTime = 0; this.paused = true; }
    pause() { this.paused = true; }
    load() { this.onloadedmetadata?.(); }
    async play() {
      this.paused = false;
      starts.push({ time: this.currentTime, part: this.noteReaderPartIndex, audioId: this.noteReaderAudioId });
      this.onplaying?.();
      queueMicrotask(() => this.onended?.());
    }
  }
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'Audio', bundled)(name => name === 'obsidian'
    ? { Plugin: class {}, ItemView: class {}, Modal: class {}, PluginSettingTab: class {}, Notice: class { constructor(text) { notices.push(text); } } }
    : require(name), module, module.exports, Audio);
  const p = Object.create(module.exports.default.prototype);
  p.sequence = 0;
  p.settings = { ...module.exports.__test.createDefaultSettings(), speechEngine: 'mimo-tts', mimoConsent: true,
    cleanupCache: false, persistentAudioCache: true, smartQuickStart: true, readingHistoryMode: 'persistent' };
  p.readerState = module.exports.__test.createReaderState();
  p.cacheDir = p.vaultBasePath = dir;
  p.app = { vault: { adapter: { getResourcePath: value => 'app://test/' + value } } };
  p.deviceAudioCache = new DeviceAudioCache({ get: async key => rows.get(key), put: async (key, row) => rows.set(key, row),
    clear: async () => rows.clear() }, () => p.settings.persistentAudioCache);
  p.renderReaderViews = () => {};
  p.activateControlView = async () => {};
  p.saveSettings = async () => {};
  p.saveData = async () => {};
  p.getCurrentReadableFile = () => file;
  p.getActiveMarkdownView = () => ({ file, editor: { getValue: () => `${before}\n\n${chapter}` } });
  const config = { engineLabel: 'Test engine', speechEngine: 'mimo-tts', prefetchChunks: 0, chunkLimits: [45, 380] };
  p.getSpeechConfiguration = () => config;
  p.createPlayableAudioSource = async prepared => ({ url: prepared.url, release: () => {} });
  p.synthesizeChunk = async (text, index, session, part) => {
    synth.push({ text, index, part });
    const outputPath = path.join(dir, `audio-${synth.length}.wav`);
    session.files.push(outputPath);
    await fs.promises.writeFile(outputPath, require('./test-helpers/sample-wave.cjs')());
    return { outputPath, url: 'app://test/audio-' + synth.length, sentenceCues: [] };
  };
  const old = p.activeSession = p.createSpeechSession([before, chapter], 'Public example', config, { file, sourceKind: 'markdown' });
  const parts = planSpeechParts(old, 1, true);
  assert.equal(parts.length, 3);
  const original = await p.prepareChunk(parts[1], 1, old, 1);
  for (let i = 0; i < 100 && !rows.size; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(rows.size, 1);
  old.currentChunkIndex = 1; old.currentPartIndex = 1;
  p.currentAudio = { currentTime: 4, duration: 30, noteReaderSessionId: old.id, noteReaderChunkIndex: 1,
    noteReaderPartIndex: 1, noteReaderAudioId: original.audioId };
  await p.saveSessionReadingPosition(old);
  const position = p.getSavedReadingPosition(file);
  assert.equal(position.cachedAudio.audioId, original.audioId);
  assert.equal(position.partIndex, 1); assert.equal(position.audioTime, 4);
  p.activeSession = p.currentAudio = null; synth.length = 0;
  return { p, rows, starts, original, synth, position, notices };
}

test('a later chapter segment resumes the original cached subpart at its old time, without resynthesizing it', async t => {
  const { p, starts, original, synth, notices } = await fixture(t);
  await p.resumeCurrentFile();
  assert.deepEqual(starts[0], { time: 4, part: 1, audioId: original.audioId });
  assert.deepEqual(starts.slice(1).map(audio => [audio.time, audio.part]), [[0, 2]]);
  assert.deepEqual(synth.map(request => request.part), [2]);
  assert.ok(!notices.some(text => /failed/i.test(text)));
});

for (const reason of ['replacement', 'clear', 'different voice', 'invalid duration']) {
  test(`starts at the saved segment beginning when exact cache resume is unsafe: ${reason}`, async t => {
    const { p, rows, starts, synth } = await fixture(t, reason === 'invalid duration' ? { duration: 2 } : {});
    if (reason === 'replacement') for (const [key, value] of rows) rows.set(key, { ...value, audioId: '1'.repeat(32) });
    else if (reason === 'clear') await p.deviceAudioCache.clear();
    else if (reason === 'different voice') p.settings.mimoVoice = 'Public test alternative';
    await p.resumeCurrentFile();
    assert.equal(starts[0]?.part, 0);
    assert.equal(starts[0]?.time, 0);
    assert.equal(starts.some(audio => audio.time > 0), false);
    assert.equal(synth[0]?.part, 0);
  });
}

test('checkpoint stores only bounded metadata and does not reshape a changed prefix', () => {
  const checkpoint = cachedAudioCheckpoint(chapter, '1'.repeat(32), 0, false);
  const legacy = { filePath: file.path, anchor: chapter, kind: 'markdown', audioTime: 4 };
  assert.equal(normalizeReadingPosition(legacy).cachedAudio, undefined);
  assert.deepEqual(Object.keys(checkpoint).sort(), ['audioId', 'digest', 'length', 'offset', 'opening']);
  assert.equal(normalizeReadingPosition({ ...legacy, cachedAudio: { ...checkpoint, length: 1e7 } }).cachedAudio, undefined);
  assert.equal(normalizeReadingPosition({ ...legacy, cachedAudio: { ...checkpoint, offset: -1 } }).cachedAudio, undefined);
  assert.equal(splitResumedChunks(chapter, [45, 380], checkpoint)[0], chapter);
  assert.notEqual(splitResumedChunks(chapter.replace('final', 'third'), [45, 380], checkpoint)[0].length, chapter.length);
});

test('Replay current sentence is available only for current audio with a reliable cue', async t => {
  const { p } = await fixture(t);
  const session = p.activeSession = p.createSpeechSession([chapter], 'Public example', p.getSpeechConfiguration());
  session.currentChunkIndex = 0; session.currentPartIndex = 0;
  p.readerState.phase = 'paused'; p.readerState.canSeek = true;
  p.currentAudio = { currentTime: 5, duration: 10, noteReaderSessionId: session.id, noteReaderChunkIndex: 0,
    noteReaderPartIndex: 0, noteReaderSentenceCues: [{ time: 2, until: 8 }] };
  assert.equal(p.getCurrentSentenceStart(), 2);
  assert.equal(p.seekCurrentAudioToTime(p.getCurrentSentenceStart()), true);
  assert.equal(p.currentAudio.currentTime, 2); assert.equal(p.readerState.phase, 'paused');
  session.seekTarget = { index: 0, part: 1, time: 0 };
  assert.equal(p.getCurrentSentenceStart(), null);
  session.seekTarget = null; p.currentAudio.noteReaderSentenceCues = [];
  assert.equal(p.getCurrentSentenceStart(), null);
});

test('untimed paid cache hits never re-bill in word mode and show one localized notice per session', async t => {
  const { p, rows, notices } = await fixture(t);
  rows.clear();
  const validMp3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(413)]);
  let synthCalls = 0;
  p.synthesizeChunk = async () => {
    synthCalls++;
    return { audioBytes: validMp3, extension: 'mp3', byteLength: validMp3.length, sentenceCues: [] };
  };

  // Seed untimed Azure Speech cache entries in sentence mode.
  Object.assign(p.settings, { speechEngine: 'azure-speech', azureSpeechConsent: true, readingHighlight: 'sentence', settingsLanguage: 'english' });
  const seed = p.activeSession = p.createSpeechSession(['Alpha one.', 'Beta two.'], 'Public example', { engineLabel: 'Azure', speechEngine: 'azure-speech' });
  await p.prepareChunk('Alpha one.', 0, seed, 0);
  await p.prepareChunk('Beta two.', 1, seed, 0);
  for (let i = 0; i < 100 && rows.size < 2; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(synthCalls, 2);

  // Switch to dual word mode: must reuse cached audio without re-billing and notify once per session.
  p.settings.readingHighlight = 'dual';
  const beforeNotices = notices.length;
  const wordSession = p.activeSession = p.createSpeechSession(['Alpha one.', 'Beta two.'], 'Public example', { engineLabel: 'Azure', speechEngine: 'azure-speech' });
  const first = await p.prepareChunk('Alpha one.', 0, wordSession, 0);
  const second = await p.prepareChunk('Beta two.', 1, wordSession, 0);
  assert.equal(synthCalls, 2, 'Paid engine must never silently re-bill on untimed cache hit');
  assert.equal(first.fromDeviceCache, true);
  assert.equal(second.fromDeviceCache, true);
  assert.equal(notices.length, beforeNotices + 1);
  assert.match(notices.at(-1), /Clear device audio cache/i);

  // MiMo uses local alignment instead of API word timings, so it must not show the clear-cache notice.
  p.settings.speechEngine = 'mimo-tts';
  p.synthesizeChunk = async () => ({ audioBytes: require('./test-helpers/sample-wave.cjs')(), extension: 'wav', byteLength: 64, sentenceCues: [] });
  const mimoSeed = p.activeSession = p.createSpeechSession(['Gamma three.'], 'Public example', { engineLabel: 'MiMo', speechEngine: 'mimo-tts' });
  p.settings.readingHighlight = 'sentence';
  await p.prepareChunk('Gamma three.', 0, mimoSeed, 0);
  for (let i = 0; i < 100 && rows.size < 3; i++) await new Promise(resolve => setTimeout(resolve, 5));
  p.settings.readingHighlight = 'dual';
  const mimoRead = p.activeSession = p.createSpeechSession(['Gamma three.'], 'Public example', { engineLabel: 'MiMo', speechEngine: 'mimo-tts' });
  await p.prepareChunk('Gamma three.', 0, mimoRead, 0);
  assert.equal(notices.length, beforeNotices + 1);
});

test('Edge never resends cached text for word timing, even with a compatible interpreter', async t => {
  const { p, rows, notices } = await fixture(t);
  rows.clear();
  const validMp3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(413)]);
  const fakeDir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'cozy-edge-launcher-'));
  t.after(() => fs.rmSync(fakeDir, { recursive: true, force: true }));
  const pyName = process.platform === 'win32' ? 'python.exe' : 'python3';
  const pyPath = path.join(fakeDir, pyName);
  const launcherPath = path.join(fakeDir, process.platform === 'win32' ? 'edge-tts.exe' : 'edge-tts');
  fs.writeFileSync(pyPath, 'stub', { mode: 0o755 });
  fs.writeFileSync(launcherPath, `#!${pyPath}\n`, { mode: 0o755 });

  let synthCalls = 0;
  const wordCues = [{ start: 0, end: 5, time: 0.1, until: 0.5 }];
  const sentenceCues = [{ start: 0, end: 6, time: 0.1, until: 0.5 }];
  p.synthesizeChunk = async () => {
    synthCalls++;
    const timed = p.settings.readingHighlight === 'word';
    return { audioBytes: validMp3, extension: 'mp3', byteLength: validMp3.length,
      sentenceCues: timed ? sentenceCues : [], wordCues: timed ? wordCues : [] };
  };

  Object.assign(p.settings, { speechEngine: 'edge-tts', edgeTtsConsent: true, edgeTtsExecutable: launcherPath, readingHighlight: 'sentence' });
  const seed = p.activeSession = p.createSpeechSession(['Hello.'], 'Public example', { engineLabel: 'Edge TTS', speechEngine: 'edge-tts' });
  await p.prepareChunk('Hello.', 0, seed, 0);
  for (let i = 0; i < 100 && !rows.size; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(synthCalls, 1);

  // Under practice.cacheOnly, even Edge TTS must not bypass the cached audio.
  p.settings.readingHighlight = 'word';
  const cacheOnlySession = p.activeSession = p.createSpeechSession(['Hello.'], 'Public example', { engineLabel: 'Edge TTS', speechEngine: 'edge-tts' });
  cacheOnlySession.practice = { cacheOnly: true };
  const kept = await p.prepareChunk('Hello.', 0, cacheOnlySession, 0);
  assert.equal(synthCalls, 1);
  assert.equal(kept.fromDeviceCache, true);

  // Ordinary playback and prefetch must not silently send a new request either.
  const timedSession = p.activeSession = p.createSpeechSession(['Hello.'], 'Public example', { engineLabel: 'Edge TTS', speechEngine: 'edge-tts' });
  const before = notices.length;
  for (const mode of ['word','dual']) {
    p.settings.readingHighlight = mode;
    const cached = await p.prepareChunk('Hello.',0,timedSession,0);
    assert.equal(cached.fromDeviceCache,true);
    assert.equal(cached.wordCues.length,0);
  }
  assert.equal(synthCalls,1);
  assert.equal(notices.length,before+1);
  // Explicitly clearing the cache permits a fresh synthesis on the next read.
  rows.clear();
  p.settings.readingHighlight = 'word';
  const upgraded = await p.prepareChunk('Hello.', 0, timedSession, 0);
  await upgraded.cacheWrite;
  assert.equal(synthCalls, 2);
  assert.deepEqual(upgraded.wordCues, wordCues);

  // Subsequent word-mode read gets a timed cache hit without re-synthesizing.
  const replaySession = p.activeSession = p.createSpeechSession(['Hello.'], 'Public example', { engineLabel: 'Edge TTS', speechEngine: 'edge-tts' });
  const hit = await p.prepareChunk('Hello.', 0, replaySession, 0);
  assert.equal(synthCalls, 2);
  assert.equal(hit.fromDeviceCache, true);
  assert.deepEqual(hit.wordCues, wordCues);
});
