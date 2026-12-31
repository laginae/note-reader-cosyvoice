'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { suggestPlaybackGain, withPlaybackLevels, applyPlaybackVolume } = require('../src/playback-level');
const { normalizeComfort, addComfortSettings } = require('../src/listening-comfort');
const { SleepTimer } = require('../src/sleep-timer');

function wave(level, stereo = false, silence = 0) {
  const channels = stereo ? 2 : 1;
  const data = Buffer.alloc(44 + (1600 + silence) * channels * 2);
  data.write('RIFF');
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(channels, 22);
  data.writeUInt32LE(8000, 24);
  data.writeUInt32LE(16000 * channels, 28);
  data.writeUInt16LE(2 * channels, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(data.length - 44, 40);
  for (let i = 0; i < 1600; i++) data.writeInt16LE(i % 2 ? level : -level, 44 + ((i + 1) * channels - 1) * 2);
  return data;
}

function replaceGlobal(t, key, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, key);
  globalThis[key] = value;
  t.after(() => {
    if (original) Object.defineProperty(globalThis, key, original);
    else delete globalThis[key];
  });
}

function loadPlugin(t) {
  const load = Module._load;
  t.mock.method(Module, '_load', function (name, ...args) {
    if (name === 'obsidian') return { Plugin: class {}, Modal: class {}, ItemView: class {}, PluginSettingTab: class {}, Notice: class {} };
    return load.call(this, name, ...args);
  });
  return require('../src/main');
}

test('leveling is opt-in and the settings switch only saves a boolean', async () => {
  for (const value of [undefined, false, 1, 'true', true]) {
    const settings = { volumeLeveling: value };
    normalizeComfort(settings);
    assert.equal(settings.volumeLeveling, value === true);
  }
  let toggle, saves = 0;
  const plugin = { settings: { settingsLanguage: 'chinese' }, saveSettings: async () => { saves++; } };
  class Row {
    setName(name) { this.name = name; return this; }
    setDesc() { return this; }
    addDropdown() {}
    addToggle(build) {
      if (this.name === '音量均衡') build({ setValue(v) { assert.equal(v, false); return this; }, onChange(fn) { toggle = fn; } });
    }
  }
  addComfortSettings(null, plugin, Row);
  await toggle(true);
  assert.deepEqual(plugin.settings, { settingsLanguage: 'chinese', volumeLeveling: true });
  assert.equal(saves, 1);
});

test('PCM leveling gates silence, checks both channels, preserves source and never boosts', async () => {
  const data = wave(8192, true, 6400);
  const source = Buffer.concat([Buffer.alloc(7), data, Buffer.alloc(9)]);
  const copy = Buffer.from(source);
  assert.equal(await suggestPlaybackGain(source.subarray(7, -9)), 0.5);
  assert.deepEqual(source, copy);
  assert.equal(await suggestPlaybackGain(wave(8192).buffer), 0.5);
  assert.equal(await suggestPlaybackGain(wave(0)), 1);
  assert.equal(await suggestPlaybackGain(wave(200)), 1);
  assert.equal(await suggestPlaybackGain(wave(32767)), 0.4);
  assert.equal(await suggestPlaybackGain(data.subarray(0, 100)), 1);
  assert.equal(await suggestPlaybackGain(new ArrayBuffer(0)), 1);
});

test('browser decoder gets only a bounded private copy; unsupported audio falls back', async t => {
  let taken;
  replaceGlobal(t, 'OfflineAudioContext', class {
    async decodeAudioData(bytes) {
      taken = bytes.byteLength;
      new Uint8Array(bytes).fill(0);
      return { length: 1600, sampleRate: 16000, numberOfChannels: 1,
        getChannelData: () => new Float32Array(1600).fill(0.25) };
    }
  });
  const original = Buffer.alloc(140000, 23);
  assert.equal(await suggestPlaybackGain(original), 0.5);
  assert.equal(taken, 96 * 1024);
  assert.ok(original.every(v => v === 23));
  globalThis.OfflineAudioContext = class { async decodeAudioData() { throw new Error('Unsupported'); } };
  assert.equal(await suggestPlaybackGain(original), 1);
  globalThis.OfflineAudioContext = undefined;
  assert.equal(await suggestPlaybackGain(original), 1);
  assert.doesNotThrow(() => applyPlaybackVolume(Object.freeze({ volume: 1 }), 0.8, null, 0.5));
});

test('single active decode, timeout and late completion cannot change playback', async t => {
  let finish, calls = 0;
  replaceGlobal(t, 'OfflineAudioContext', class {
    decodeAudioData() { calls++; return new Promise(resolve => { finish = resolve; }); }
  });
  const bytes = new Uint8Array(512);
  const task = suggestPlaybackGain(bytes);
  assert.equal(await suggestPlaybackGain(bytes), 1);
  assert.equal(calls, 1);
  assert.equal(await task, 1);
  finish(null);
  await new Promise(resolve => setImmediate(resolve));
});

test('a hung decoder permits recovery, backs off when repeated and ignores late settlement', async t => {
  const bytes = new Uint8Array(512);
  const pending = [];
  let now = 1000;
  t.mock.method(Date, 'now', () => now);
  replaceGlobal(t, 'OfflineAudioContext', class {
    decodeAudioData() { return new Promise((resolve, reject) => pending.push({ resolve, reject })); }
  });
  assert.equal(await suggestPlaybackGain(bytes), 1);
  assert.equal(await suggestPlaybackGain(bytes), 1);
  for (let i = 0; i < 20; i++) assert.equal(await suggestPlaybackGain(bytes), 1);
  assert.equal(pending.length, 2);
  now += 1001;
  const recovery = suggestPlaybackGain(bytes);
  assert.equal(pending.length, 3);
  pending[1].reject(new Error('late rejection'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(await suggestPlaybackGain(bytes), 1);
  assert.equal(pending.length, 3);
  pending[2].resolve({ length: 320, sampleRate: 8000, numberOfChannels: 1,
    getChannelData: () => new Float32Array(320).fill(0.25) });
  assert.equal(await recovery, 0.5);
});

test('system-managed volume explains fade limitations, keeps preferences and still stops', async t => {
  replaceGlobal(t, 'Audio', undefined);
  for (const throws of [true, false]) {
    globalThis.Audio = class {
      get volume() { return 1; }
      set volume(value) { if (throws) throw new Error('read-only'); }
    };
    const settings = { settingsLanguage: throws ? 'chinese' : 'english', volume: 0.7, volumeLeveling: true };
    const original = { ...settings };
    let description, disabled, selected;
    class Row {
      setName(name) { this.level = ['音量均衡', 'Volume leveling'].includes(name); return this; }
      setDesc(value) { if (this.level) description = value; return this; }
      addDropdown() {}
      addToggle(build) {
        if (this.level) build({ setValue(v) { selected = v; return this; }, setDisabled(v) { disabled = v; } });
      }
    }
    addComfortSettings(null, { settings, saveSettings: () => assert.fail('preferences changed') }, Row);
    assert.equal(selected, true);
    assert.equal(disabled, true);
    assert.match(description, throws ? /定时渐弱/ : /timer fade-out/);
    assert.equal(await suggestPlaybackGain(wave(8192)), 1);
    const audio = new Audio();
    let stopped = 0;
    const timer = withPlaybackLevels(new SleepTimer(() => ({ id: 1, audio, volume: settings.volume }), () => stopped++, () => {}));
    timer.job = { id: 1, deadline: Date.now() + 2500 };
    timer.check();
    assert.equal(audio.volume, 1);
    timer.job.deadline = 0;
    assert.equal(timer.check(), true);
    assert.equal(stopped, 1);
    assert.deepEqual(settings, original);
  }
});

test('sleep fade, slider, mute and restore use a single gain per element', t => {
  t.mock.method(Date, 'now', () => 1000);
  const audio = { playbackRate: 1.75 };
  const frame = { audio, id: 3, volume: 0.8 };
  const timer = withPlaybackLevels(new SleepTimer(() => frame, () => {}, () => {}));
  applyPlaybackVolume(audio, frame.volume, timer, 0.5);
  assert.equal(audio.volume, 0.4);
  timer.job = { id: 3, deadline: 3500 };
  timer.check();
  assert.equal(audio.volume, 0.2);
  assert.equal(frame.volume, 0.8);
  frame.volume = 0;
  applyPlaybackVolume(audio, 0, timer);
  assert.equal(audio.volume, 0);
  frame.volume = 0.6;
  applyPlaybackVolume(audio, 0.6, timer);
  assert.equal(audio.volume, 0.15);
  timer.cancel();
  assert.equal(audio.volume, 0.3);
  assert.equal(audio.playbackRate, 1.75);
  frame.audio = {};
  applyPlaybackVolume(frame.audio, 0.6, timer);
  assert.equal(frame.audio.volume, 0.6);
  assert.equal(timer.current().volume, 0.6);
});

test('desktop player preserves speed and gain across practice passes, bypasses previews and defaults off', async t => {
  const { Practice } = require('@laginae/note-reader-core/practice');
  const plugin = loadPlugin(t);
  const p = new plugin.default();
  const session = { id: 1, engineLabel: 'Example', chunks: ['Example.'], totalChunks: 1, audioParts: [['Example.']] };
  const settings = { ...plugin.__test.createDefaultSettings(), playbackVolume: 0.8, playbackSpeed: 1.5 };
  assert.equal(settings.volumeLeveling, false);
  Object.assign(p, { settings, activeSession: session, sequence: 1, updateStatus() {}, setReaderState() {}, renderReaderViews() {},
    getSegmentTiming: () => ({ fraction: 0 }), writeRuntimeLog: async () => {},
    waitForSessionOperation: (_, promise) => promise, waitWhilePaused: async () => {},
    prepareChunk: () => assert.fail('Playback must not resynthesize') });
  const levels = [];
  const players = new Set();
  replaceGlobal(t, 'Audio', class {
    play() {
      players.add(this);
      levels.push([this.volume, this.playbackRate]);
      p.setPlaybackVolume(0.6);
      levels.push([this.volume, this.playbackRate]);
      this.onended();
    }
    pause() {}
  });
  const prepared = { audioBytes: wave(8192), extension: 'wav' };
  for (const [enabled, preview] of [[false, false], [true, false], [true, true]]) {
    settings.playbackVolume = 0.8;
    settings.volumeLeveling = enabled;
    session.settingsPreview = preview;
    session.practice = enabled && !preview ? new Practice({ mode: '2', gap: 0 }) : null;
    await p.playPreparedAudio(prepared, session, 0, 1);
    assert.equal(settings.playbackVolume, 0.6);
  }
  assert.equal(players.size, 3);
  assert.deepEqual(levels, [[0.8, 1.5], [0.6, 1.5], [0.4, 1.5], [0.3, 1.5],
    [0.3, 1.5], [0.3, 1.5], [0.8, 1.5], [0.6, 1.5]]);
  assert.deepEqual(prepared.audioBytes, wave(8192));
});
