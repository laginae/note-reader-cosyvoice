'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SleepTimer, chapterEnd } = require('../src/sleep-timer');

function fixture(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const audio = { volume: 0.6, duration: 10, currentTime: 0, playbackRate: 1 };
  const timeline = { chunks: ['A one.', 'B two.'], audioParts: {} };
  const frame = { id: 1, index: 0, part: 0, volume: 0.6, timeline, audio };
  const stop = t.mock.fn();
  const timer = new SleepTimer(() => frame, stop, () => {});
  t.after(() => timer.cancel());
  return { frame, audio, timeline, stop, timer };
}

test('wall clock presets, delayed callbacks, latest volume and cancellation', t => {
  const { frame, timer, stop, audio } = fixture(t);
  for (const minutes of [15, 30, 60]) {
    timer.start(minutes);
    assert.equal(timer.status(true), '定时 ' + minutes + ':00');
    t.mock.timers.tick(minutes * 60000 - 2500);
    assert.ok(Math.abs(audio.volume - 0.3) < 0.001);
    frame.volume = 0.7;
    timer.cancel();
    assert.equal(audio.volume, 0.7);
    frame.volume = audio.volume = 0.6;
    t.mock.timers.tick(5000);
    assert.equal(stop.mock.callCount(), 0);
  }
  timer.start(15);
  audio.paused = true;
  t.mock.timers.tick(900001);
  assert.equal(stop.mock.callCount(), 1);
  assert.equal(audio.volume, 0);
  assert.equal(timer.status(false), '');
});

test('expiry never restores faded audio, including reentrant cancellation by the player', t => {
  const { timer, audio, frame } = fixture(t);
  const writes = [];
  Object.defineProperty(audio, 'volume', {
    get: () => writes.at(-1), set: value => writes.push(value),
  });
  const stoppedAt = [];
  timer.stop = () => { timer.cancel(); stoppedAt.push(audio.volume); };
  timer.start(15);
  t.mock.timers.tick(897500);
  assert.equal(audio.volume, 0.3);
  frame.volume = 0.9;
  t.mock.timers.tick(2500);
  assert.deepEqual(writes, [0.3, 0]);
  assert.deepEqual(stoppedAt, [0]);
  assert.equal(frame.volume, 0.9);
  assert.equal(timer.check(true), false);
  assert.equal(timer.timeout, null);
  assert.equal(timer.faded, null);
});

test('a throwing stop and device-managed volume leave no pending fade or timeout', t => {
  const { timer, audio } = fixture(t);
  Object.defineProperty(audio, 'volume', { get: () => 1, set() { throw Error('read-only'); } });
  audio.pause = t.mock.fn();
  timer.stop = t.mock.fn(() => { throw Error('stop failed'); });
  timer.start(15);
  t.mock.timers.tick(899000);
  t.mock.timers.tick(1000);
  assert.equal(audio.muted, true);
  assert.equal(audio.pause.mock.callCount(), 1);
  assert.equal(timer.stop.mock.callCount(), 1);
  assert.equal(timer.job, null);
  assert.equal(timer.faded, null);
  assert.equal(timer.timeout, null);
});

test('a rejected stop cannot cancel a fresh timer or restore the expired element', async t => {
  const { timer, frame, audio } = fixture(t);
  let fail;
  timer.stop = () => new Promise((_, reject) => { fail = reject; });
  timer.start('chapter');
  assert.equal(timer.check(true), true);
  frame.id++;
  frame.audio = { volume: 0.4, pause: t.mock.fn() };
  timer.start(30);
  fail(Error('late failure'));
  await Promise.resolve();
  assert.equal(audio.volume, 0);
  assert.equal(frame.audio.volume, 0.4);
  assert.equal(frame.audio.pause.mock.callCount(), 0);
  assert.equal(timer.status(false), 'Sleep 30:00');
});

test('replacement and new session invalidate earlier jobs even during fade', t => {
  const { frame, timer, stop, audio } = fixture(t);
  timer.start(15);
  t.mock.timers.tick(899000);
  assert.ok(audio.volume < 0.6);
  timer.start(30);
  assert.equal(audio.volume, 0.6);
  t.mock.timers.tick(3000);
  frame.id++;
  timer.sync();
  t.mock.timers.tick(1800000);
  assert.equal(stop.mock.callCount(), 0);
  assert.equal(timer.status(true), '');
});

test('verified chapter in a multi-part chunk stops at a sentence cue, not the chunk end', t => {
  const { timer, audio, timeline, frame, stop } = fixture(t);
  timeline.chunks = ['A one. B two.'];
  timeline.audioParts[0] = ['A', 'one. B two.'];
  timeline.markdownSource = { partialMapping: true, ranges: [{ start: 0, end: 10 }],
    blocks: [{ kind: 'heading', start: 2 }, { kind: 'heading', start: 5, verified: true }] };
  timer.start('chapter');
  assert.equal(timer.check(true), false);
  frame.part = 1;
  audio.noteReaderSentenceCues = [{ start: 7, time: 6 }];
  audio.currentTime = 5;
  assert.equal(timer.check(), false);
  assert.ok(audio.volume > 0 && audio.volume < 0.6);
  audio.currentTime = 6;
  assert.equal(timer.check(), true);
  assert.equal(audio.volume, 0);
  assert.equal(stop.mock.callCount(), 1);
});

test('a join stops before the next part even if no timeupdate fires', t => {
  const { timer, timeline, stop } = fixture(t);
  timeline.audioParts[0] = ['A', 'one.'];
  timeline.markdownSource = { mappingValid: true, ranges: [{ start: 0, end: 5 }, { start: 5, end: 10 }],
    blocks: [{ kind: 'heading', start: 0 }, { kind: 'heading', start: 1 }] };
  timer.start('chapter');
  assert.equal(timer.beyond(0, 1), true);
  assert.equal(timer.beyond(1), true);
  assert.equal(timer.check(true), true);
  assert.equal(timer.check(true), false);
  assert.equal(stop.mock.callCount(), 1);
});

test('system speech uses boundary events and an unmapped document falls back to one segment', t => {
  const { frame, timer, timeline, stop } = fixture(t);
  frame.audio = null;
  timeline.segmentOnly = true;
  timer.start('chapter');
  assert.equal(timer.status(true), '读完本段停');
  assert.equal(timer.check(true), true);
  timeline.markdownSource = { mappingValid: true, ranges: [{ start: 0, end: 5 }],
    blocks: [{ kind: 'heading', start: 1 }] };
  timer.start('chapter');
  timeline.systemProgress = 2 / 6;
  assert.equal(timer.check(), true);
  assert.equal(stop.mock.callCount(), 2);
});

test('PDF same-page chapter offsets and progressive page arrival', t => {
  const { frame, timer, timeline, stop } = fixture(t);
  timeline.chunks = ['A one. B two.'];
  timeline.chunkPageNumbers = [1];
  timeline.pdfOutline = { pages: [{ number: 1, text: timeline.chunks[0] }],
    entries: [{ page: 1, offset: 0 }, { page: 1, offset: 7 }, { page: 2, offset: 0 }] };
  assert.deepEqual(chapterEnd(frame), { index: 0, offset: 5 });
  frame.audio.currentTime = 7;
  timer.start('chapter');
  assert.equal(timer.check(true), false);
  timeline.chunks.push('C three.');
  timeline.chunkPageNumbers.push(2);
  frame.index = 1;
  assert.equal(timer.check(), true);
  assert.equal(stop.mock.callCount(), 1);
});
