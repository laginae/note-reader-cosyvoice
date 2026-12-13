'use strict';

const { bindTimelineKeys } = require('./playback-keyboard');
const { bindScrub, bufferedEnd, paintBuffer } = require('./timeline-ui');

function bindOverallSeek(slider, plugin, onRelease, preview) {
  bindTimelineKeys(slider, plugin);
  return bindScrub(slider, {
    session: () => plugin.activeSession,
    rate: () => plugin.settings.playbackSpeed,
    chinese: () => plugin.settings.settingsLanguage === 'chinese',
    commit: (target, snapshot) => plugin.seekToProgress(target, snapshot),
    release: onRelease, preview,
  });
}

function paintPrepared(track, plugin) {
  const s = plugin.activeSession;
  const end = s?.preparationPool && !Number.isInteger(s.requestedChunkIndex)
    ? bufferedEnd(s, s.currentChunkIndex, s.currentPartIndex || 0,
      (i,p) => s.preparationPool.state(i + ':' + p) === 'ready') : 0;
  paintBuffer(track, end);
}
module.exports = { bindOverallSeek, paintPrepared };
