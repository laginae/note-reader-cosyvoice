'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { EventEmitter, getEventListeners } = require('node:events');
const { PassThrough } = require('node:stream');
const { setImmediate: tick } = require('node:timers/promises');
const { createSystemSpeechWorker, listSystemVoices, synthesizeSystemSpeech } = require('./system-tts');
const { buildSentenceCues } = require('./reading-highlights');

const sample = { voice: "Sample '; exit #", inputPath: "C:\\Test\\公开 'sample'.txt", outputPath: 'C:\\Test\\sample.wav' };
const stopped = { code: 'SYSTEM_TTS_STOPPED' };
const timeout = { code: 'SYSTEM_TTS_TIMEOUT' };
const command = { code: 'SYSTEM_TTS_COMMAND' };

function fakeWorker(t, options = {}) {
  const children = [];
  const worker = createSystemSpeechWorker({ platform: 'win32', systemRoot: 'C:\\Windows', ...options,
    spawnImpl(exe, args, spawnOptions) {
      const child = Object.assign(new EventEmitter(), {
        exe, args, spawnOptions, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
        requests: [], kills: 0, unrefs: 0, closed: false,
        unref() { this.unrefs++; },
        kill() {
          this.kills++;
          this.killed = !this.rejectKill;
          if (this.killed && !this.delayClose) queueMicrotask(() => this.close());
          return this.killed;
        },
        close(code = 0) { this.closed = true; this.emit('close', code); },
        reply(extra = {}) {
          const id = this.requests.at(-1).id;
          const frame = Buffer.from(JSON.stringify({ id, complete: true, sourceLength: 7, words: [], ...extra }) + '\r\n');
          this.stdout.write(frame.subarray(0, 3));
          this.stdout.write(frame.subarray(3));
        },
      });
      child.stdin.on('data', frame => child.requests.push(JSON.parse(frame)));
      child.stdin.on('end', () => { if (!child.delayClose) child.close(); });
      children.push(child);
      options.onSpawn?.(child);
      return child;
    },
  });
  t.after(() => worker.dispose());
  return { worker, children };
}

test('lazy fixed script: serial UTF-8 requests carry only local paths and voice, never utterances', async t => {
  const { worker, children } = fakeWorker(t);
  assert.equal(children.length, 0);
  const signal = new AbortController().signal;
  const one = worker.run({ ...sample, signal, text: 'not-an-utterance-on-stdio' });
  const two = worker.run({ ...sample, voice: '' });
  const [child] = children;
  assert.equal(child.exe, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(child.spawnOptions.shell, false);
  assert.equal(child.spawnOptions.windowsHide, true);
  assert.deepEqual(child.spawnOptions.stdio, ['pipe', 'pipe', 'ignore']);
  assert.equal(Object.keys(child.spawnOptions.env).some(key => key.startsWith('NOTE_READER_')), false);
  const script = Buffer.from(child.args.at(-1), 'base64').toString('utf16le');
  for (const value of [...Object.values(sample), 'not-an-utterance-on-stdio']) assert.ok(!script.includes(value));
  assert.doesNotMatch(script, /Invoke-Expression|e\.Text|Write-Host/i);
  assert.ok(script.indexOf('Add-Type') < script.indexOf('while ('));
  assert.ok(script.indexOf('New-Object System.Speech.Synthesis.SpeechSynthesizer') < script.indexOf('while ('));
  assert.match(script, /else \{ \$defaultVoice \}/);
  assert.deepEqual(child.requests, [{ id: 1, ...sample }]);
  child.reply();
  assert.equal(JSON.parse(await one).id, 1);
  assert.equal(getEventListeners(signal, 'abort').length, 0);
  assert.deepEqual(child.requests[1], { ...sample, voice: '', id: 2 });
  child.reply();
  assert.equal(JSON.parse(await two).id, 2);
  assert.equal(children.length, 1);
  await worker.dispose();
  assert.ok(child.closed);
  assert.equal(child.kills, 0);
});

test('bounded queue, pre-abort and queued cancellation never interrupt the active utterance', async t => {
  const { worker, children } = fakeWorker(t);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(worker.run({ ...sample, signal: controller.signal }), stopped);
  await assert.rejects(worker.run({ ...sample, inputPath: '//server/example.txt' }), command);
  await assert.rejects(worker.run({ ...sample, outputPath: 'C:\\Test\\out.wav:other' }), command);
  await assert.rejects(worker.run({ ...sample, inputPath: '\\\\.\\C:\\Test\\sample.txt' }), command);
  await assert.rejects(worker.run({ ...sample, outputPath: 'C:\\Test\\NUL.wav' }), command);
  await assert.rejects(worker.run({ ...sample, inputPath: 'c:/test/SAMPLE.wav' }), command);
  await assert.rejects(worker.run({ ...sample, voice: 'bad\0voice' }), command);
  assert.equal(children.length, 0);
  const active = worker.run(sample);
  const waiting = Array.from({ length: 7 }, () => new AbortController());
  const queued = waiting.map(c => assert.rejects(worker.run({ ...sample, signal: c.signal }), stopped));
  await assert.rejects(worker.run(sample), command);
  for (const c of waiting) c.abort();
  await Promise.all(queued);
  await assert.rejects(worker.run({ ...sample, timeoutMs: 10 }), timeout);
  assert.equal(children[0].requests.length, 1);
  assert.equal(children[0].kills, 0);
  children[0].reply();
  await active;
});

test('active abort waits for owned handles, then restarts cleanly for the queued request', async t => {
  const { worker, children } = fakeWorker(t);
  const controller = new AbortController();
  const first = worker.run({ ...sample, signal: controller.signal });
  const second = worker.run(sample);
  const child = children[0];
  child.delayClose = true;
  controller.abort();
  await tick();
  assert.equal(child.kills, 1);
  assert.equal(children.length, 1);
  child.close();
  await assert.rejects(first, stopped);
  assert.equal(children.length, 2);
  assert.equal(children[1].requests.length, 1);
  children[1].reply();
  await second;
});

test('active deadline and unload cancel without fallback; dispose is permanent and idempotent', async t => {
  const { worker, children } = fakeWorker(t);
  await assert.rejects(worker.run({ ...sample, timeoutMs: 10 }), timeout);
  assert.equal(children.length, 1);
  assert.equal(children[0].kills, 1);
  const active = assert.rejects(worker.run(sample), stopped);
  const waiting = assert.rejects(worker.run(sample), stopped);
  await Promise.all([worker.dispose(), worker.dispose(), active, waiting]);
  await assert.rejects(worker.run(sample), stopped);
  assert.equal(children.length, 2);
  assert.equal(children[1].kills, 1);
  assert.ok(children.every(child => child.closed));
});

const nextSample = { inputPath: 'C:\\Test\\next.txt', outputPath: 'C:\\Test\\next.wav' };

test('abort during spawn and expired jobs cannot write a frame or start a retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const controller = new AbortController();
  const { worker, children } = fakeWorker(t, { onSpawn: () => controller.abort() });
  const cancelled = assert.rejects(worker.run({ ...sample, signal: controller.signal }), stopped);
  assert.equal(children[0].requests.length, 0);
  await cancelled;
  assert.equal(children[0].kills, 1);
  await assert.rejects(worker.run({ ...sample, timeoutMs: 0 }), timeout);
  assert.equal(children.length, 1);
  const pending = assert.rejects(worker.run({ ...sample, timeoutMs: 50 }), timeout);
  children[1].delayClose = true;
  children[1].stdout.emit('error', new Error('fictional pipe error'));
  // The close callback may run before an overdue JS timer is dispatched.
  t.mock.timers.setTime(51);
  children[1].close();
  await pending;
  assert.equal(children.length, 2);
});

test('missing close isolates the timed-out process, not the queue; late close releases only its files', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { worker, children } = fakeWorker(t);
  const controller = new AbortController();
  const first = assert.rejects(worker.run({ ...sample, timeoutMs: 20, signal: controller.signal }), timeout);
  const queued = worker.run(nextSample);
  const [old] = children;
  old.delayClose = true;
  t.mock.timers.tick(20);
  await tick();
  t.mock.timers.tick(999);
  assert.equal(children.length, 1);
  t.mock.timers.tick(1);
  await first;
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  assert.equal(old.kills, 1);
  assert.equal(old.unrefs, 1);
  assert.ok(old.stdin.destroyed && old.stdout.destroyed);
  assert.equal(old.stdout.listenerCount('data'), 0);
  assert.equal(children.length, 2);
  const fallback = children[1];
  assert.equal(fallback.spawnOptions.stdio[0], 'ignore');
  assert.equal(fallback.spawnOptions.env.NOTE_READER_SYSTEM_OUTPUT, nextSample.outputPath);
  fallback.stdout.write('next');
  fallback.close();
  assert.equal(await queued, 'next');
  t.mock.timers.tick(31000);
  for (const collision of [
    { outputPath: 'c:/TEST/dir/../SAMPLE.WAV' }, { inputPath: sample.outputPath }, { outputPath: sample.inputPath },
  ]) await assert.rejects(worker.run({ ...nextSample, ...collision }), command);
  assert.equal(children.length, 2);
  const third = worker.run(nextSample);
  assert.equal(children[2].spawnOptions.stdio[0], 'ignore');
  old.stdout.emit('error', new Error('late pipe error'));
  old.close(1);
  assert.equal(old.listenerCount('close'), 0);
  children[2].close();
  await third;
  const recovered = worker.run(sample);
  assert.equal(children[3].requests.length, 1);
  children[3].reply();
  await recovered;
});

test('unconfirmed broken worker cannot replay, and a stuck one-shot is bounded until late close', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { worker, children } = fakeWorker(t);
  const broken = assert.rejects(worker.run(sample), command);
  const [old] = children;
  old.kill = () => { throw new Error('fictional failure'); };
  old.reply({ id: 999 });
  t.mock.timers.tick(1000);
  await broken;
  assert.equal(children.length, 1);
  const controller = new AbortController();
  const oneShot = assert.rejects(worker.run({ ...nextSample, signal: controller.signal }), stopped);
  const stalled = children[1];
  stalled.delayClose = true;
  controller.abort();
  t.mock.timers.tick(1000);
  await oneShot;
  assert.ok(stalled.stdout.destroyed && stalled.stderr.destroyed);
  assert.equal(stalled.unrefs, 1);
  assert.equal(stalled.stdout.listenerCount('data'), 0);
  const other = { inputPath: 'D:\\input.txt', outputPath: 'D:\\out.wav' };
  await assert.rejects(worker.run(other), command);
  assert.equal(children.length, 2);
  old.close();
  await assert.rejects(worker.run(nextSample), command);
  const last = assert.rejects(worker.run(other), stopped);
  await Promise.all([worker.dispose(), worker.dispose(), last]);
  assert.equal(children.length, 3);
  assert.equal(children[2].kills, 1);
  assert.equal(stalled.listenerCount('close'), 0);
  stalled.close();
  await assert.rejects(worker.run(sample), stopped);
});

test('idle retirement without close does not quarantine an unsent job or replay a cancelled one', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { worker, children } = fakeWorker(t, { idleMs: 5 });
  const first = worker.run(sample);
  children[0].delayClose = true;
  children[0].reply();
  await first;
  t.mock.timers.tick(5);
  const controller = new AbortController();
  const cancelled = assert.rejects(worker.run({ ...nextSample, signal: controller.signal }), stopped);
  const queued = worker.run(nextSample);
  controller.abort();
  t.mock.timers.tick(300);
  t.mock.timers.tick(1000);
  await cancelled;
  assert.equal(children.length, 2);
  assert.equal(children[1].spawnOptions.stdio[0], 'ignore');
  children[1].close();
  await queued;
  children[0].close();
});

test('dispose stays final even when close never arrives or arrives after cleanup', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { worker, children } = fakeWorker(t);
  const first = assert.rejects(worker.run(sample), stopped);
  const other = assert.rejects(worker.run(nextSample), stopped);
  const [child] = children;
  child.delayClose = true;
  const done = Promise.all([worker.dispose(), worker.dispose(), first, other]);
  t.mock.timers.tick(1000);
  await done;
  assert.equal(child.unrefs, 1);
  assert.equal(child.listenerCount('close'), 0);
  await worker.dispose();
  assert.equal(child.kills, 1);
  child.emit('error', new Error('after disposal'));
  child.close();
  await assert.rejects(worker.run(nextSample), stopped);
  assert.equal(children.length, 1);
});

test('missing worker pipe waits for termination; unload retries only the failed kill', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { worker, children } = fakeWorker(t, { onSpawn(child) {
    child.stdout = null;
    child.rejectKill = true;
  } });
  const failed = assert.rejects(worker.run(sample), command);
  await tick();
  assert.equal(children.length, 1);
  assert.equal(children[0].kills, 1);
  assert.equal(children[0].requests.length, 0);
  t.mock.timers.tick(1000);
  await failed;
  assert.equal(children.length, 1);
  children[0].rejectKill = false;
  await Promise.all([worker.dispose(), worker.dispose()]);
  assert.equal(children[0].kills, 2);
  assert.equal(children[0].unrefs, 1);
  assert.equal(children[0].listenerCount('close'), 0);
});

test('recycle immediately at the request limit without killing active work', async t => {
  const { worker, children } = fakeWorker(t, { maxRequests: 1 });
  const first = worker.run(sample);
  children[0].reply();
  await first;
  await tick();
  assert.ok(children[0].closed);
  const second = worker.run(sample);
  await tick();
  assert.equal(children.length, 2);
  children[1].reply();
  await second;
  await tick();
  assert.ok(children[1].closed);
  assert.ok(children.every(child => child.kills === 0));
});

test('idle worker closes both pipes without waiting for another job', async t => {
  const { worker, children } = fakeWorker(t, { idleMs: 15 });
  const first = worker.run(sample);
  children[0].reply();
  await first;
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(children[0].closed);
  assert.equal(children[0].stdout.listenerCount('data'), 0);
});

test('bad frames, oversized replies, EOF and pipe errors trigger only one local retry after close', async t => {
  for (const fail of [
    c => c.reply({ id: 50 }), c => c.reply({ words: new Array(1025).fill({}) }),
    c => c.reply({ words: [{ Start: 'example', Length: 1, Time: 0 }] }),
    c => c.stdout.write('fictional invalid output\n'), c => c.stdout.write(Buffer.alloc(128 * 1024 + 1)),
    c => c.stdin.emit('error', new Error('fictional path')), c => c.close(1),
  ]) {
    const { worker, children } = fakeWorker(t);
    const work = worker.run(sample);
    fail(children[0]);
    await tick();
    assert.ok(children[0].closed);
    assert.equal(children.length, 2);
    assert.equal(children[1].exe, children[0].exe);
    assert.equal(children[1].spawnOptions.env.NOTE_READER_SYSTEM_VOICE, sample.voice);
    assert.equal(children[1].spawnOptions.env.NOTE_READER_SYSTEM_INPUT, sample.inputPath);
    children[1].stderr.write('fictional path');
    children[1].close(1);
    await assert.rejects(work, e => e.code === command.code && !e.message.includes('fictional'));
    assert.equal(children.length, 2);
  }
});

test('a failing spawn backs off, and unload cancels a pending one-shot fallback', async t => {
  const { worker, children } = fakeWorker(t);
  const work = worker.run(sample);
  children[0].emit('error', new Error('fictional startup failure'));
  await tick();
  children[1].stdout.write('ok');
  children[1].close();
  assert.equal(await work, 'ok');
  const retry = assert.rejects(worker.run(sample), stopped);
  assert.equal(children[2].spawnOptions.stdio[0], 'ignore');
  await worker.dispose();
  await retry;
  assert.equal(children[2].kills, 1);
  assert.equal(children.length, 3);
});

test('macOS does not create a Windows worker', () => {
  assert.equal(createSystemSpeechWorker({ platform: 'darwin', spawnImpl: () => assert.fail() }), null);
});

// Opt in with: node src/system-tts-worker.test.cjs --live-sapi
test('local SAPI: repeated public samples share one process and preserve sentence timing', {
  skip: os.platform() !== 'win32' || !process.argv.includes('--live-sapi'),
}, async t => {
  const voices = await listSystemVoices();
  const english = voices.find(v => v.language.startsWith('en-'));
  const chinese = voices.find(v => v.language.startsWith('zh-'));
  if (!english && !chinese) return t.skip('No matching installed voice');
  let launches = 0, closes = 0;
  const worker = createSystemSpeechWorker({ spawnImpl(...args) {
    launches++;
    const child = spawn(...args);
    child.once('close', () => closes++);
    return child;
  } });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'note-reader-sapi-test-'));
  const timings = [];
  let fallbackAttempts = 0;
  const fallback = createSystemSpeechWorker({ spawnImpl(exe, args, options) {
    fallbackAttempts++;
    if (options.stdio[0] === 'pipe') throw new Error('Simulated pipe startup failure');
    return spawn(exe, args, options);
  } });
  try {
    const first = english || chinese;
    const inputPath = path.join(dir, "sample '公开'.txt");
    const sampleText = selected => selected === english ? 'A first public sample. A second public sample.' : '这是第一句公开样例。这是第二句公开样例。';
    for (const selected of [first, first, chinese || first, first]) {
      const text = sampleText(selected);
      const outputPath = path.join(dir, 'sample-' + timings.length + '.wav');
      fs.writeFileSync(inputPath, text, { encoding: 'utf8', mode: 0o600 });
      const start = performance.now();
      const result = await synthesizeSystemSpeech({ worker, voices, voice: selected.id, inputPath, outputPath });
      timings.push(Math.round(performance.now() - start));
      assert.equal(buildSentenceCues(text, result.boundaries, result.duration).length, 2);
    }
    assert.equal(launches, 1);
    await worker.dispose();
    const start = performance.now();
    const result = await synthesizeSystemSpeech({ worker: fallback, voices, voice: first.id, inputPath,
      outputPath: path.join(dir, 'fallback.wav') });
    const fallbackMs = Math.round(performance.now() - start);
    assert.equal(fallbackAttempts, 2);
    assert.equal(buildSentenceCues(sampleText(first), result.boundaries, result.duration).length, 2);
    t.diagnostic(JSON.stringify({ launches, timingsMs: timings, fallbackMs }));
  } finally {
    await Promise.all([worker.dispose(), fallback.dispose()]);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(closes, launches);
});
