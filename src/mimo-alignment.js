'use strict';

const { wantsWords, speechOffsets } = require('@laginae/note-reader-core/word-sync');
const { wordClock } = require('./word-clock');
const { MimoAlignWorker } = require('./mimo-align-worker');
const { alignmentWords } = require('./mimo-words');
const { applyTerms } = require('./speech-options');

function enabled(plugin,session) {
  return session?.speechEngine==='mimo-tts' && !session.stopped && !session.accessRevoked &&
    !session.settingsPreview && !['audio-export','voice-preview'].includes(session.kind) &&
    session.synthesisSettings?.mimoConsent===true && plugin.settings.mimoConsent===true &&
    plugin.settings.mimoLocalAlignment===true && wantsWords(plugin.settings.readingHighlight) &&
    (session.markdownSource || session.sourceKind==='pdf' || plugin.documentViews?.size>0) &&
    !plugin.systemSpeechUnloaded && plugin.isActive(session);
}

function warmAlignment(plugin,session,index,part) {
  const current=()=>enabled(plugin,session);
  if (!current() || plugin.pauseRequested || session.mimoAligner) return;
  const spoken=session.audioSpeechParts?.[index]?.[part] ?? session.audioParts?.[index]?.[part];
  const plan=alignmentWords(spoken);
  if (!plan || plan.units.length<2 || plan.units.length>512) return;
  session.mimoAligner=new MimoAlignWorker(plugin.vaultBasePath);
  session.mimoAligner.warm(current);
}

function closeAlignment(session,audio) {
  if (!session) return;
  session.mimoAligner?.dispose();
  session.mimoAligner=null;
  if (audio?.noteReaderSessionId===session.id) {
    audio.localStarted=false;
    if (audio.localSentences) {
      audio.wordClock?.stop();
      audio.localSentences=audio.noteReaderWords=audio.wordClock=null;
    }
  }
}

// Alignment is display-only: never mutate the practice/seek timeline or the
// persistent cache. A late result must not highlight a different audio part.
async function alignClip(plugin, session, clip, index, part, audio, offset, unavailable) {
  const current=()=>enabled(plugin,session) && !Number.isInteger(session.requestedChunkIndex) &&
    (!audio || (plugin.currentAudio===audio && !audio.noteReaderFinished && !audio.ended &&
      session.currentChunkIndex===index && (session.currentPartIndex||0)===part));
  if (!current() || !clip?.audioBytes || clip.wordCues?.length || !audio && !session.mimoAligner) return;
  if (audio && (!Number.isInteger(offset) || offset<0 || audio.localStarted)) return;
  const source=session.audioParts?.[index]?.[part];
  const spoken=session.audioSpeechParts?.[index]?.[part] ?? source;
  if (!source || source.length>1000 || !spoken || spoken.length>1000 ||
      (source!==spoken && (applyTerms(source,session.synthesisSettings)!==source || !speechOffsets(source,spoken)))) return;
  if (audio) audio.localStarted=true;
  const worker=session.mimoAligner ||= new MimoAlignWorker(plugin.vaultBasePath);
  const marks=await worker.request(clip,source,spoken,current,!!audio);
  if (!audio || session.mimoAligner!==worker || !current()) return;
  if (!marks) {
    if (worker.failed && !session.alignNotice) {
      session.alignNotice=true;
      unavailable?.();
    }
    return;
  }
  if (Number.isFinite(audio.duration) && audio.duration>0 &&
      Math.abs(audio.duration-marks.sentenceCues.at(-1).until)>.2) return;
  const shift=cue=>({...cue,start:cue.start+offset,end:cue.end+offset});
  audio.localSentences=marks.sentenceCues.map(shift);
  audio.noteReaderWords=marks.wordCues.map(shift);
  audio.wordClock=wordClock(plugin,audio,session);
  plugin.renderDocumentViews();
}

module.exports={alignClip,closeAlignment,enabled,warmAlignment};
