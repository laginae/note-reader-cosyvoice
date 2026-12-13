const { test } = require('node:test');
const assert = require('node:assert/strict');
const { estimateTextSeconds, estimatePlayback, invalidateEstimate, formatDuration } = require('./playback-estimate');
test('overall seeking uses elapsed duration and keeps drag targets stable as a PDF grows', () => {
  const { timeline, progressAt, targetAt } = require('./playback-estimate');
  const s = { chunks: ['One.', 'Two.', 'Three.'], audioDurations: {0:10,1:20,2:70} };
  const drag = timeline(s).slice();
  assert.equal(progressAt(s,0,1), .1);
  assert.equal(progressAt(s,1,.5), .2);
  assert.deepEqual(targetAt(drag,.5), {index:2, fraction:20/70, time:50});
  assert.equal(targetAt(drag,.1).index, 1);
  assert.equal(targetAt(drag,1).fraction, 1);
  assert.equal(targetAt(drag,NaN), null);
  s.chunks.push('Last.');s.audioDurations[3]=120;
  assert.equal(targetAt(timeline(s),.5).index,3);
  assert.equal(targetAt(drag,.5).index,2);
});
test('estimates handle Chinese, English, mixed text and synthesis speed', () => {
  assert.equal(estimateTextSeconds('中文测试'), 1);
  assert.equal(estimateTextSeconds('one two three four five'), 2);
  assert.equal(estimateTextSeconds('中文测试 one two three four five', 2), 1.5);
  assert.equal(estimateTextSeconds(''), 0);
});
test('measured audio overrides estimates without applying synthesis speed twice', () => {
  const session = { chunks: ['中文测试', '中文测试'], audioDurations: { 0: 10 } };
  assert.deepEqual(estimatePlayback(session, 0, 3, 2), { total: 10.5, remaining: 7.5, partial: false });
  assert.equal(estimatePlayback(session, 1, 100, 2).remaining, 0);
  session.synthesisSpeeds = { 1: 1 };
  assert.equal(estimatePlayback(session, 1, 0, 2).remaining, 1);
  assert.equal(estimatePlayback(session, 0, 0, 2).remaining, 11);
  assert.equal(estimatePlayback(session, 0, 3, 2, 2).remaining, 4);
  assert.equal(estimatePlayback(session, 0, 3, 2, 2).total, 5.5);
});
test('PDF estimates grow as pages arrive and exports do not show playback estimates', () => {
  const session = { chunks: ['test'], kind: 'pdf-progressive' };
  assert.equal(estimatePlayback(session, 0, 0).partial, true);
  session.chunks.push('test');
  assert.equal(estimatePlayback(session, 0, 0).total, 0.8);
  session.productionComplete = true;
  assert.equal(estimatePlayback(session, 0, 0).partial, false);
  assert.equal(estimatePlayback({ chunks: ['test'], kind: 'audio-export' }, 0, 0), null);
  assert.equal(estimatePlayback(null, 0, 0), null);
  assert.equal(formatDuration(3661), '1:01:01');
  assert.equal(formatDuration(0), '0:00');
});

test('ticks do not reread unchanged text; measured segments and progressive appends update the total', () => {
  const words = Array(200).fill('one two three four five'); let reads = 0;
  const chunks = new Proxy(words, { get(list, key) { if (/^\d+$/.test(String(key))) reads++; return list[key]; } });
  const session = {chunks,audioDurations:{},synthesisSpeeds:{}};
  assert.equal(estimatePlayback(session,0,0).total,400); assert.equal(reads,200);
  for (let i=0;i<40;i++) estimatePlayback(session,3,i/4);
  assert.equal(reads,200);
  session.audioDurations[3]=5; invalidateEstimate(session,3);
  assert.equal(estimatePlayback(session,3,0).total,403); assert.equal(reads,200);
  words.push('word'); assert.equal(estimatePlayback(session,3,0).total,403.4); assert.equal(reads,201);
});
