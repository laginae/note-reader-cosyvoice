'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { wordClock, currentWord } = require('./word-clock');

test('boundaries use media time on speed changes, seek, shadowing and late callbacks without periodic redraw', t => {
  let pending, delay;
  t.mock.method(global, 'setTimeout', (fn,ms) => { pending=fn; delay=ms; return 1; });
  t.mock.method(global, 'clearTimeout', () => { pending=null; });
  const session = {markdownSource:{},practice:{binding:{holding:false}}};
  const audio = { currentTime:0, playbackRate:2,
    noteReaderWords:[{start:0,end:2,time:.5,until:1.5},{start:3,end:5,time:1.5,until:3}] };
  const seen=[];
  const plugin = { activeSession:session, currentAudio:audio, settings:{readingHighlight:'sentence'},
    noteHighlights:{updateWord:h=>seen.push(h.word.start)},
    getCurrentReadingHighlight:()=>({word:currentWord(audio,{start:0,end:6},session.practice)}) };
  const clock=wordClock(plugin,audio,session);
  clock.schedule();assert.equal(pending,null);
  plugin.settings.readingHighlight='dual';clock.schedule();assert.equal(delay,250);
  audio.currentTime=.5;pending();assert.equal(delay,500);
  audio.playbackRate=1;clock.schedule();assert.equal(delay,1000);
  audio.currentTime=1.55;pending();assert.deepEqual(seen,[0,3]);
  audio.currentTime=0;clock.schedule();assert.equal(delay,500);
  session.practice.binding.holding=true;clock.schedule();assert.equal(pending,null);
  session.practice.binding.holding=false;clock.schedule();
  const late=pending;
  plugin.currentAudio=null;audio.currentTime=.5;late();
  assert.deepEqual(seen,[0,3]);
  clock.stop();assert.equal(pending,null);
});

test('stalled currentTime retries with bounded delay and recovers when media time advances', t => {
  let pending, delay, schedules = 0;
  t.mock.method(global, 'setTimeout', (fn, ms) => { pending = fn; delay = ms; schedules++; return schedules; });
  t.mock.method(global, 'clearTimeout', () => { pending = null; });
  const fire = () => { const fn = pending; pending = null; fn(); };
  const session = { markdownSource: {} };
  const audio = { currentTime: 0, playbackRate: 1,
    noteReaderWords: [{ start: 0, end: 2, time: .5, until: 1.5 }, { start: 3, end: 5, time: 1.5, until: 3 }] };
  const seen = [];
  const plugin = { activeSession: session, currentAudio: audio, settings: { readingHighlight: 'dual' },
    noteHighlights: { updateWord: h => seen.push(h.word?.start ?? null) },
    getCurrentReadingHighlight: () => ({ word: currentWord(audio, { start: 0, end: 6 }) }) };
  const clock = wordClock(plugin, audio, session);
  clock.schedule();
  assert.equal(delay, 500);
  // Media time has not advanced yet when timer fires: retry at 25ms instead of dropping.
  fire();
  assert.ok(pending);
  assert.equal(delay, 25);
  assert.deepEqual(seen, []);
  // Media time advances on retry: updates word and resumes normal boundary scheduling.
  audio.currentTime = .5;
  fire();
  assert.deepEqual(seen, [0]);
  assert.ok(pending);
  assert.equal(delay, 1000);
  // Permanently stalled media time stops after bounded retries (yields to ontimeupdate).
  for (let i = 0; i < 6; i++) {
    assert.ok(pending);
    fire();
    assert.ok(pending);
    assert.equal(delay, 25);
  }
  fire();
  assert.equal(pending, null);
  // External schedule (e.g. ontimeupdate) restarts cleanly and pauses stop retries.
  audio.currentTime = 1.5;
  clock.schedule();
  assert.equal(delay, 1500);
  audio.paused = true;
  fire();
  assert.equal(pending, null);
});

test('unexpected DOM exception in highlight update does not break word-clock scheduling', t => {
  let pending, delay;
  t.mock.method(global, 'setTimeout', (fn, ms) => { pending = fn; delay = ms; return 1; });
  t.mock.method(global, 'clearTimeout', () => { pending = null; });
  const fire = () => { const fn = pending; pending = null; fn(); };
  const session = { markdownSource: {} };
  const audio = { currentTime: 0, playbackRate: 1,
    noteReaderWords: [{ start: 0, end: 2, time: .5, until: 1.5 }, { start: 3, end: 5, time: 1.5, until: 3 }] };
  const viewSeen = [];
  const plugin = {
    activeSession: session, currentAudio: audio, settings: { readingHighlight: 'dual' },
    noteHighlights: { updateWord() { throw new Error('IndexSizeError'); } },
    documentViews: new Set([{ updateWord: h => viewSeen.push(h.word?.start) }]),
    getCurrentReadingHighlight: () => ({ word: currentWord(audio, { start: 0, end: 6 }) }),
  };
  const clock = wordClock(plugin, audio, session);
  clock.schedule();
  audio.currentTime = .5;
  assert.doesNotThrow(() => fire());
  assert.deepEqual(viewSeen, [0]);
  assert.ok(pending);
  assert.equal(delay, 1000);
});
