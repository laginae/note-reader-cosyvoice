'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DesktopMediaControls, desktopSleepTimer } = require('./desktop-playback');

class Metadata {
  constructor(value) { Object.assign(this, value); }
}

function setup() {
  const calls = [], handlers = {};
  const media = {
    setActionHandler(name, fn) { handlers[name] = fn; },
    setPositionState(value) { this.position = value; },
  };
  const plugin = {
    activeSession: { id: 1, chunks: ['Imaginary island.'], sourceLabel: 'fiction.md', kind: 'text' },
    settings: { playbackVolume: 0.5 },
    currentAudio: { duration: 10, currentTime: 11, playbackRate: 2 },
    pauseOrResume() { this.pauseRequested = !this.pauseRequested; calls.push(this.pauseRequested ? 'pause' : 'resume'); },
    stopReading: () => calls.push('stop'),
    jumpToAdjacentChunk: n => calls.push('chunk ' + n),
    seekCurrentAudioBySeconds: n => calls.push(n),
    seekCurrentAudioToTime: n => calls.push('seek ' + n),
  };
  return { calls, handlers, media, plugin, controls: new DesktopMediaControls(plugin, media, Metadata) };
}

test('generic metadata, explicit pause/play, transport, seeking and release', () => {
  const { calls, handlers, media, plugin, controls } = setup();
  controls.update();
  assert.deepEqual({ ...media.metadata }, { title: 'CozyCat Read Aloud', artist: '', album: '' });
  assert.deepEqual(media.position, { duration: 10, position: 10, playbackRate: 2 });
  handlers.play(); handlers.pause(); handlers.pause(); controls.update();
  assert.equal(media.playbackState, 'paused');
  handlers.play(); handlers.previoustrack(); handlers.nexttrack();
  handlers.seekbackward(); handlers.seekforward({ seekOffset: 100 });
  handlers.seekto({ seekTime: NaN }); handlers.seekto({ seekTime: 2 }); handlers.stop();
  assert.deepEqual(calls, ['pause', 'resume', 'chunk -1', 'chunk 1', -5, 60, 'seek 2', 'stop']);
  const oldPause = handlers.pause;
  plugin.activeSession = null;
  controls.update();
  assert.equal(media.metadata, null);
  assert.equal(media.position, undefined);
  assert.equal(media.playbackState, 'none');
  assert.ok(Object.values(handlers).every(fn => fn === null));
  oldPause();
  assert.equal(calls.length, 8);
});

test('no initial claim without audio, during previews or export, or with a competing player', () => {
  const { controls, plugin, media, handlers } = setup();
  const session = plugin.activeSession, audio = plugin.currentAudio;
  plugin.currentAudio = null;
  controls.update();
  plugin.currentAudio = audio;
  for (const patch of [{ kind: 'audio-export' }, { kind: 'voice-preview' }, { settingsPreview: {} }, { stopped: true }]) {
    plugin.activeSession = { ...session, ...patch };
    controls.update();
    assert.equal(desktopSleepTimer(plugin).current(), null);
  }
  plugin.activeSession = session;
  media.metadata = { title: 'Different player' };
  controls.update();
  assert.equal(media.metadata.title, 'Different player');
  assert.deepEqual(handlers, {});
});

test('ownership loss revokes stale callbacks without clearing or reclaiming foreign state', () => {
  const { calls, handlers, media, controls } = setup();
  controls.update();
  const old = handlers.stop;
  media.metadata = { title: 'Other' };
  media.playbackState = 'paused';
  media.position = { position: 3 };
  handlers.pause = () => calls.push('other');
  old(); controls.update(); controls.dispose(); old(); handlers.pause();
  assert.deepEqual(calls, ['other']);
  assert.equal(media.metadata.title, 'Other');
  assert.equal(media.playbackState, 'paused');
  assert.deepEqual(media.position, { position: 3 });
  media.metadata = null;
  media.playbackState = 'none';
  controls.update();
  assert.equal(media.metadata, null);
});

test('new session rejects old actions, unsupported actions do not disrupt supported ones', () => {
  const { calls, handlers, plugin, media, controls } = setup();
  media.setActionHandler = (name, fn) => {
    if (name === 'seekto') throw Error('unsupported');
    handlers[name] = fn;
  };
  controls.update();
  const old = handlers.pause;
  plugin.activeSession.id++;
  old(); controls.update(); old(); handlers.pause();
  assert.deepEqual(calls, ['pause']);
  plugin.readerState = { status: 'error' };
  controls.update();
  assert.equal(media.metadata, null);
});

test('unsupported Media Session or metadata APIs fail closed', () => {
  const { plugin, media, handlers } = setup();
  for (const controls of [new DesktopMediaControls(plugin, null, Metadata),
    new DesktopMediaControls(plugin, media, null),
    new DesktopMediaControls(plugin, media, class { constructor() { throw Error('unsupported'); } })]) {
    controls.update(); controls.dispose();
  }
  assert.deepEqual(handlers, {});
});
