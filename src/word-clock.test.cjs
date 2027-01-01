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
