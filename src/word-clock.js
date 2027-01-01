'use strict';
const { wordIndex, wantsWords } = require('@laginae/note-reader-core/word-sync');

function currentWord(audio, sentence, practice) {
  const cues = audio?.noteReaderWords;
  if (!sentence || !cues?.length || audio.seeking || audio.ended || audio.noteReaderFinished ||
      practice?.binding?.holding || practice?.waiting) return null;
  const cue = cues[wordIndex(cues,audio.currentTime)];
  return cue && cue.start >= sentence.start && cue.end <= sentence.end && audio.currentTime < cue.until ? cue : null;
}

// Wake at the next recorded boundary, then re-read media time. No animation
// loop, progress-bar render, or adjustment of timestamps on a speed change.
function wordClock(plugin, audio, session) {
  let timer;
  const stop = () => { clearTimeout(timer); timer = null; };
  const enabled = () => wantsWords(plugin.settings.readingHighlight) && audio === plugin.currentAudio &&
    session === plugin.activeSession && !session.stopped && !session.seekTarget && !Number.isInteger(session.requestedChunkIndex) &&
    !audio.noteReaderFinished && !audio.paused && !audio.ended &&
    !audio.seeking && !session.practice?.binding?.holding && !plugin.pauseRequested &&
    (session.markdownSource || session.sourceKind==='pdf' || plugin.documentViews?.size);
  function schedule() {
    stop();
    if (!enabled()) return;
    const cues = audio.noteReaderWords, now = audio.currentTime;
    const index = wordIndex(cues, now);
    const target = cues[index]?.until > now ? cues[index].until : cues[index+1]?.time;
    if (!Number.isFinite(target)) return;
    const delay = Math.ceil((target-now) * 1000 / (audio.playbackRate || 1));
    timer = setTimeout(() => {
      timer = null;
      if (!enabled() || audio.currentTime === now) return;
      const h = plugin.getCurrentReadingHighlight();
      if (!h) return;
      if (session.sourceKind==='pdf') plugin.pdfHighlights?.updateWord?.(h);
      else plugin.noteHighlights?.updateWord?.(h);
      for (const view of plugin.documentViews || []) view.updateWord?.(h);
      schedule();
    }, Math.max(16, delay));
  }
  return { schedule, stop };
}
module.exports = { currentWord, wordClock };
