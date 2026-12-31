'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const test = require('node:test');
const { createWaveHeader, parseWaveBuffer } = require('./audio-export');

// Load the source, not the packaged plugin. All speech and vault I/O is simulated.
const load = Module._load;
let Plugin;
try {
  const mock = { Plugin: class {}, Modal: class {}, Notice: class {}, ItemView: class {}, PluginSettingTab: class {} };
  Module._load = function (name, ...args) {
    return name === 'obsidian' ? mock : load.call(this, name, ...args);
  };
  Plugin = require('./main.js').default;
} finally { Module._load = load; }

function fixture(t) {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cozy-resume-'));
  const plugin = new Plugin();
  t.after(async () => {
    await plugin.discardPendingAudioSynthesis();
    fs.rmSync(cacheDir, { recursive: true, force: true });
  });
  const sample = 'Fictional test passage for export. '.repeat(14);
  const file = { path: 'Example.md', basename: 'Example', extension: 'md' };
  const sent = [], summaries = [], logs = [];
  const format = Buffer.from('01000100c05d000080bb000002001000', 'hex');
  const wave = index => Buffer.concat([createWaveHeader(format, 2), Buffer.from([index + 1, 0])]);
  Object.assign(plugin, {
    cacheDir, sequence: 0, sample, sent, summaries, logs, failAt: 1,
    settings: { speechEngine: 'mimo-tts', mimoConsent: true, mimoVoice: 'Example', cleanupCache: false },
    getSpeechConfiguration: () => plugin.settings.mimoConsent && ({
      speechEngine: plugin.settings.speechEngine, chunkLimits: [32, 50], engineLabel: 'Test TTS', prefetchChunks: 0,
    }),
    getCurrentReadableFile: () => file,
    findMarkdownViewForFile: () => ({ editor: { getValue: () => plugin.sample } }),
    getCurrentAudioExportContext: () => ({ documentKind: 'markdown', documentText: plugin.sample, file, fileName: file.basename }),
    getAudioExportTargetPlan: async () => ({ targetPath: 'Example.wav' }),
    requestAudioExportConfirmation: async summary => { summaries.push(summary); return true; },
    stopReading: async () => {}, activateControlView: async () => {}, renderReaderViews: () => {},
    updateStatus: () => {}, writeRuntimeLog: async (event, data) => { logs.push({ event, data }); },
    cancelSessionOperations: async session => { session.stopped = true; },
    prepareChunk: async (text, index, session) => {
      sent.push(index);
      const outputPath = path.join(cacheDir, `${session.id}-${index}.wav`);
      fs.writeFileSync(outputPath + '.txt', text);
      session.files.push(outputPath, outputPath + '.txt');
      if (index === plugin.failAt) throw new Error('Fictional test passage');
      fs.writeFileSync(outputPath, plugin.invalid === index ? Buffer.alloc(64) : wave(index));
      return { outputPath };
    },
    createVaultAudioAttachment: async (_, output) => {
      plugin.samples = Array.from(parseWaveBuffer(fs.readFileSync(output)).dataChunks[0]).filter((_, i) => !(i % 2));
      return { path: 'Example.wav' };
    },
  });
  return plugin;
}

test('resume confirms only remaining segments, preserves order through repeated failures and never logs text', async t => {
  const p = fixture(t);
  assert.equal(await p.exportCurrentNoteAudio(), null);
  const total = p.summaries[0].chunkCount;
  assert.ok(total > 3);
  assert.equal(p.hasPendingAudioMerge(), false);
  assert.deepEqual(fs.readdirSync(p.cacheDir), ['1-0.wav']);
  assert.doesNotMatch(JSON.stringify([p.pendingAudioSynthesis, p.logs]), /Fictional|passage/);
  p.failAt = 2;
  await p.exportCurrentNoteAudio();
  assert.deepEqual(p.sent, [0, 1, 1, 2]);
  assert.equal(p.summaries[1].chunkCount, total - 1);
  assert.ok(p.summaries[1].textLength < p.summaries[0].textLength);
  assert.match(p.summaries[1].engineLabel, /Resume/);
  p.failAt = -1;
  assert.equal((await p.exportCurrentNoteAudio()).path, 'Example.wav');
  assert.equal(p.summaries[2].chunkCount, total - 2);
  assert.deepEqual(p.samples, Array.from({ length: total }, (_, i) => i + 1));
  assert.deepEqual(fs.readdirSync(p.cacheDir), []);
});

for (const [reason, change] of Object.entries({
  cancel: p => { p.requestAudioExportConfirmation = async () => false; },
  expired: p => { p.pendingAudioSynthesis.expiresAt = Date.now() - 1; },
  source: p => { p.sample += 'Changed.'; },
  voice: p => { p.settings.mimoVoice = 'Other'; },
  engine: p => { p.settings.speechEngine = 'local-cosyvoice'; },
  replaced: p => { fs.writeFileSync(p.pendingAudioSynthesis.preparedPaths[0], Buffer.alloc(70)); },
  permission: p => { p.requestAudioExportConfirmation = async () => { p.settings.mimoConsent = false; return true; }; },
  edit: p => { p.requestAudioExportConfirmation = async () => { p.sample += 'Edit.'; return true; }; },
})) {
  test(`resume blocks new requests and discards temporary audio on ${reason}`, async t => {
    const p = fixture(t);
    await p.exportCurrentNoteAudio();
    assert.equal(p.pendingAudioSynthesis.preparedPaths.length, 1);
    change(p);
    assert.equal(await p.exportCurrentNoteAudio(), null);
    assert.deepEqual(p.sent, [0, 1]);
    assert.equal(p.pendingAudioSynthesis, null);
    assert.deepEqual(fs.readdirSync(p.cacheDir), []);
  });
}

test('after resumed synthesis, merge-only retry never synthesizes', async t => {
  const p = fixture(t);
  await p.exportCurrentNoteAudio();
  p.failAt = -1;
  p.invalid = 1;
  await p.exportCurrentNoteAudio();
  assert.equal(p.pendingAudioSynthesis, null);
  assert.ok(p.hasPendingAudioMerge());
  const count = p.sent.length;
  const files = p.pendingAudioMerge.preparedPaths;
  fs.copyFileSync(files[0], files[1]);
  assert.equal((await p.retryPendingAudioMerge()).path, 'Example.wav');
  assert.equal(p.sent.length, count);
  assert.equal(p.hasPendingAudioMerge(), false);
  assert.deepEqual(fs.readdirSync(p.cacheDir), []);
});

test('the expiry timer removes kept segments even without a second export', async t => {
  const p = fixture(t);
  const schedule = globalThis.setTimeout;
  let expiry;
  t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) => {
    if (delay === 30 * 60 * 1000) { expiry = callback; return 0; }
    return schedule(callback, delay, ...args);
  });
  const discard = p.discardPendingAudioSynthesis.bind(p);
  let cleanup;
  p.discardPendingAudioSynthesis = pending => (cleanup = discard(pending));
  await p.exportCurrentNoteAudio();
  assert.equal(fs.readdirSync(p.cacheDir).length, 1);
  expiry();
  await cleanup;
  assert.deepEqual(fs.readdirSync(p.cacheDir), []);
  assert.equal(p.pendingAudioSynthesis, null);
});

test('stop while merging a resumed export never saves or offers another retry', async t => {
  const p = fixture(t);
  await p.exportCurrentNoteAudio();
  p.failAt = -1;
  p.updateStatus = label => { if (label.includes('merging audio')) p.sequence++; };
  await p.exportCurrentNoteAudio();
  assert.equal(p.samples, undefined);
  assert.equal(p.pendingAudioSynthesis, null);
  assert.equal(p.hasPendingAudioMerge(), false);
  assert.deepEqual(fs.readdirSync(p.cacheDir), []);
});
