'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { PdfHighlightPageStore } = require('./pdf-highlight-pages');
const { waitForPdfProgress } = require('./pdf-read-ahead');

let loadingTask, reader;
const obsidian = new Proxy({ loadPdfJs: async () => ({ getDocument: () => loadingTask }) },
  { get: (target, name) => target[name] || class {} });
const load = Module._load;
try {
  Module._load = function(name, ...args) {
    return name === 'obsidian' ? obsidian : load.call(this, name, ...args);
  };
  reader = require('./main');
} finally { Module._load = load; }

const tick = () => new Promise(resolve => setImmediate(resolve));
const file = { path:'Example.pdf', extension:'pdf', stat:{ size:4, mtime:1 } };
const line = n => 'Example page ' + n + ' has a short fictional sentence for testing.';

function fixture(numPages, text = line) {
  const reads = [], cleaned = [];
  let released = 0;
  const destroy = async () => { released++; };
  const pdf = { numPages, destroy, async getPage(n) {
    reads.push(n);
    const str = text(n);
    return {
      getTextContent: async () => ({ items: str ? [{ str, width:340, height:12, transform:[12,0,0,12,40,600] }] : [] }),
      getViewport: () => ({ width:600, height:800 }),
      cleanup: () => cleaned.push(n),
    };
  } };
  loadingTask = { promise:Promise.resolve(pdf), destroy };
  const plugin = Object.create(reader.default.prototype);
  plugin.settings = { ...reader.__test.createDefaultSettings(), cleanupCache:false, pdfSkipHeaders:false };
  plugin.sequence = 0;
  plugin.app = { vault:{ readBinary:async () => new ArrayBuffer(4) } };
  plugin.readerState = reader.__test.createReaderState();
  plugin.renderReaderViews = () => {};
  plugin.saveSessionReadingPosition = plugin.clearSessionReadingPosition = plugin.writeRuntimeLog = async () => {};
  plugin.getSpeechConfiguration = () => ({
    speechEngine:'local-cosyvoice', engineLabel:'Test', chunkLimits:[80], prefetchChunks:0,
  });
  plugin.queuePrepareChunk = async () => ({});
  plugin.playPreparedAudio = async () => {};
  return { plugin, reads, cleaned, released:() => released };
}

test('paused extraction holds no page, follows jumps and resume, and stops without waiting for a timeout', async t => {
  t.mock.timers.enable({ apis:['setTimeout'] });
  const { plugin, reads, cleaned, released } = fixture(1000);
  const pages = new PdfHighlightPageStore(2, 256);
  const pending = Promise.withResolvers();
  plugin.queuePrepareChunk = () => pending.promise;
  const run = plugin.readCurrentPdf(file, { keepControls:true, onStarted() {
    plugin.activeSession.pdfHighlightPages = pages;
    plugin.pauseRequested = true;
  } });
  await tick();
  const session = plugin.activeSession;
  assert.equal(reads.length, 5);
  assert.deepEqual(cleaned, reads);
  assert.equal(typeof session.wakePdfProducer, 'function');
  assert.ok(pages.active.has(1) && pages.active.has(2));
  assert.ok(pages.packedBytes <= 256);
  for (let i = 0; i < 3; i++) {
    t.mock.timers.tick(1000);
    await tick();
    assert.equal(reads.length, 5);
  }
  assert.ok(plugin.jumpToAdjacentChunk(2));
  await tick();
  assert.equal(reads.length, 7);
  assert.ok(plugin.jumpToAdjacentChunk(-2));
  await tick();
  assert.equal(reads.length, 7);
  await plugin.pauseOrResume();
  await tick();
  assert.equal(reads.length, 12);
  assert.deepEqual(cleaned, reads);
  await plugin.stopReading({ silent:true });
  pending.resolve({});
  await run;
  assert.equal(reads.length, 12);
  assert.equal(session.wakePdfProducer, null);
  assert.equal(session.chunkWaiters.size, 0);
  assert.equal(released(), 1);
});

test('playback drains long blank spans and the final buffered text from a saved start', async () => {
  const text = n => n < 20 || n > 55 ? line(n) : '';
  const { plugin, reads, cleaned, released } = fixture(80, text);
  const played = [];
  plugin.playPreparedAudio = async (_, session, index) => played.push(session.chunks[index]);
  await plugin.readCurrentPdf(file, { keepControls:true,
    resumePosition:{ filePath:file.path, pageNumber:15, anchor:line(15) } });
  assert.equal(plugin.readerState.phase, 'complete', plugin.readerState.error);
  assert.deepEqual(reads, Array.from({ length:66 }, (_, i) => i+15));
  assert.deepEqual(cleaned, reads);
  assert.equal(played.join(' '), reads.map(text).filter(Boolean).join(' '));
  assert.equal(released(), 1);
});

test('blank pages before a dense first chunk do not stall, and a synthesis error releases the page-boundary wait', async () => {
  const { plugin, reads, released } = fixture(100, n => n < 28 ? '' : (line(n) + ' ').repeat(50));
  const pending = Promise.withResolvers();
  plugin.queuePrepareChunk = () => pending.promise;
  const run = plugin.readCurrentPdf(file, { keepControls:true });
  await tick();
  const session = plugin.activeSession;
  assert.ok(session.chunks.length >= 32);
  assert.equal(reads.length, 28);
  assert.equal(typeof session.wakePdfProducer, 'function');
  pending.reject(new Error('Example synthesis failure'));
  await run;
  assert.equal(plugin.readerState.phase, 'error');
  assert.equal(session.wakePdfProducer, null);
  assert.equal(reads.length, 28);
  assert.equal(released(), 1);
});

test('a sleep deadline ends the producer before playback joins it, even before stop cleanup', async () => {
  const { plugin, reads, released } = fixture(100);
  const playing = Promise.withResolvers();
  plugin.playPreparedAudio = () => playing.promise;
  const run = plugin.readCurrentPdf(file, { keepControls:true });
  await tick();
  const session = plugin.activeSession;
  assert.equal(typeof session.wakePdfProducer, 'function');
  plugin.sleepTimer = { check: ended => ended === true };
  playing.resolve();
  await run;
  assert.equal(session.wakePdfProducer, null);
  assert.equal(session.pdfLoadingTask, null);
  assert.equal(reads.length, 12);
  assert.equal(released(), 1);
});

test('full-text and single-page extraction do not wait on a playback cursor', async () => {
  const { plugin, reads } = fixture(70);
  const session = { kind:'pdf-progressive', chunks:['Example'], chunkPageNumbers:[1], prefetchBaseIndex:0 };
  const options = { reportProgress:false, isCurrent:() => true };
  const all = await plugin.extractPdfText(file, session, options);
  assert.ok(all.endsWith(line(70)));
  assert.equal(reads.length, 70);
  assert.equal(await plugin.extractPdfText(file, session, { ...options, onlyPageNumber:61 }), line(61));
  assert.equal(reads.length, 71);
});

test('standalone production without a player and short playback ranges can finish in full', async () => {
  const { plugin, reads } = fixture(60);
  const session = plugin.activeSession = { id:0, kind:'pdf-progressive', chunks:[], chunkPageNumbers:[] };
  await plugin.producePdfSpeechChunks(file, session, null, [80]);
  assert.equal(reads.length, 60);
  assert.equal(session.chunkPageNumbers.at(-1), 60);
  const short = fixture(24);
  const pending = Promise.withResolvers();
  short.plugin.queuePrepareChunk = () => pending.promise;
  const run = short.plugin.readCurrentPdf(file, { keepControls:true });
  await tick();
  assert.equal(short.plugin.activeSession.productionComplete, true);
  assert.equal(short.reads.length, 24);
  await short.plugin.stopReading({ silent:true });
  pending.resolve({});
  await run;
});

test('the fallback timer is unreferenced and cleared on both wake and expiry', async t => {
  const session = {};
  const timers = new Set();
  t.mock.method(globalThis, 'setTimeout', fn => {
    const timer = { fn, unref() { this.unreferenced = true; } };
    timers.add(timer);
    return timer;
  });
  t.mock.method(globalThis, 'clearTimeout', timer => timers.delete(timer));
  for (const expire of [false, true]) {
    const waiting = waitForPdfProgress(session);
    const [timer] = timers;
    assert.ok(timer.unreferenced);
    if (expire) timer.fn(); else session.wakePdfProducer();
    await waiting;
    assert.equal(timers.size, 0);
    assert.equal(session.wakePdfProducer, null);
  }
});
