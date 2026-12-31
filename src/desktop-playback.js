'use strict';

const { ReaderMediaSession, seekStep } = require('./media-session');
const { SleepTimer } = require('./sleep-timer');

function reading(p) {
  const s = p.activeSession;
  if (!s || s.stopped || s.settingsPreview || ['audio-export', 'voice-preview'].includes(s.kind)
    || ['complete', 'error', 'idle'].includes(p.readerState?.status) || p.systemSpeechUnloaded) return null;
  return s;
}

class DesktopMediaControls extends ReaderMediaSession {
  constructor(p, media, Metadata) {
    super(() => reading(p)?.id, {
      play: () => { if (p.pauseRequested) return p.pauseOrResume(); },
      pause: () => {
        if (!p.pauseRequested && !p.currentAudio?.paused) return p.pauseOrResume();
      },
      stop: () => p.stopReading(),
      previoustrack: () => p.jumpToAdjacentChunk(-1),
      nexttrack: () => p.jumpToAdjacentChunk(1),
      seekbackward: data => p.seekCurrentAudioBySeconds(-seekStep(data)),
      seekforward: data => p.seekCurrentAudioBySeconds(seekStep(data)),
      seekto: data => { if (Number.isFinite(data?.seekTime)) return p.seekCurrentAudioToTime(data.seekTime); },
    }, media, Metadata);
    this.plugin = p;
  }

  update() {
    const p = this.plugin;
    super.update(p.currentAudio, p.pauseRequested);
  }
}

function desktopSleepTimer(p) {
  return new SleepTimer(() => {
    const s = reading(p);
    return s && { id: s.id, timeline: s, index: s.currentChunkIndex ?? 0, part: s.currentPartIndex || 0,
      audio: p.currentAudio, volume: p.settings.playbackVolume ?? 1 };
  }, () => p.stopReading({ silent: true }), () => p.renderReaderViews(true),
  en => require('./i18n').translate(p.settings.settingsLanguage, en));
}

function sleepTimerCommand(p) {
  return {
    id: 'sleep-timer', name: 'Sleep timer', icon: 'moon',
    checkCallback(checking) {
      if (!p.sleepTimer?.current()) return false;
      if (!checking) p.sleepTimer.open(null, p.settings.settingsLanguage === 'chinese');
      return true;
    },
  };
}

module.exports = { DesktopMediaControls, desktopSleepTimer, sleepTimerCommand };
