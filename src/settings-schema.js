'use strict';

const { floatingStyle, petSettings } = require('./cat-button');
const { normalizeMiniSettings } = require('./mini-outline');
const { storedReadingPreferences } = require('./academic-speech');
const { proseMode } = require('@laginae/note-reader-core/prose');
const { normalizeComfort } = require('./listening-comfort');
const { normalizeAppearance } = require('./reader-appearance');
const { normalizeByokSettings } = require('./byok-tts');
const { normalizeMimoSettings } = require('./mimo-tts');
const { normalizedTerms } = require('./speech-options');

const enabled = v => v === true;
const trim = v => String(v || '').trim();
function createSettingsSchema(n) {
  const fields = {
    floatingButtonStyle: floatingStyle, proseBrackets: proseMode,
    strictSpeechRoutes: enabled, ocrEnabled: enabled, persistentAudioCache: enabled,
    ocrModel: value => value === 'tiny' ? 'tiny' : 'small',
    ocrExecutable: value => typeof value === 'string' ? value.trim().slice(0,4096) : '',
    openRouterContext: enabled, speechTermsEnabled: enabled, speechTerms: normalizedTerms,
    playbackVolume: n.normalizeVolume, readingHighlight: n.normalizeReadingHighlight,
    readingFollow: enabled, playbackSpeed: n.normalizePlaybackRate, speed: n.normalizeSpeed,
    audioExportFolder: n.normalizeAudioExportFolder, audioExportLocation: n.normalizeAudioExportLocation,
    speechEngine: n.normalizeSpeechEngine, systemVoiceWindows: n.normalizeSystemVoice, systemVoiceMac: n.normalizeSystemVoice,
    edgeTtsConsent: enabled, edgeTtsExecutable: n.normalizeEdgeTtsExecutable, edgeTtsVoice: n.normalizeEdgeTtsVoice,
    azureSpeechCloud: n.normalizeAzureSpeechCloud, azureSpeechRegion: n.normalizeAzureSpeechRegion, azureSpeechVoice: n.normalizeAzureSpeechVoice,
    azureSpeechConsent: enabled, azureSpeechCredentialSource: n.normalizeCredentialSource, azureSpeechSecretName: trim, azureSpeechKeyPath: trim,
    openRouterConsent: enabled, openRouterCredentialSource: n.normalizeCredentialSource, openRouterSecretName: trim, openRouterKeyPath: trim,
    openRouterModel: n.normalizeOpenRouterModel, settingsLanguage: n.normalizeSettingsLanguage, diagnosticLogging: enabled,
    mathReadingLanguage: n.normalizeMathReadingLanguage,
    chunkLimits: value => n.parseChunkLimits(value).join(','),
    onlineChunkLimits: value => n.parseChunkLimits(value, n.DEFAULT_ONLINE_CHUNK_LIMITS).join(','),
    onlinePrefetchChunks: n.normalizeOnlinePrefetchChunks,
    readingPositions: n.normalizeReadingPositions, rememberReadingPosition: enabled,
    smartQuickStart: value => value !== false, rapidQuickStart: enabled,
  };

  return function normalize(source, defaults, loading = false) {
    const s = n.selectKnownSettings(defaults, source);
    if (loading) {
      Object.assign(s, storedReadingPreferences(source));
      if (!Object.keys(source).length) {
        s.settingsLanguage = n.firstSettingsLanguage();
      } else if (!Object.hasOwn(source, 'speechEngine') && trim(source.scriptPath)) {
        // Old wrapper-only configurations predate explicit engine selection.
        s.speechEngine = 'local-cosyvoice';
      }
      if (!Object.hasOwn(source, 'openRouterVoice')) s.openRouterVoice = '';
      for (const prefix of ['azureSpeech','openRouter']) {
        if (!Object.hasOwn(source, prefix + 'CredentialSource') && trim(source[prefix + 'KeyPath'])) s[prefix + 'CredentialSource'] = 'key-file';
      }
      s.readingHistoryMode = ['off','session','persistent'].includes(source.readingHistoryMode)
        ? source.readingHistoryMode : source.rememberReadingPosition === true ? 'persistent' : 'session';
      if (s.readingHistoryMode !== 'persistent') s.readingPositions = {};
    } else s.readingHistoryMode = n.historyMode(s);
    for (const [key, parse] of Object.entries(fields)) s[key] = parse(s[key]);
    s.scriptPath = String(s.scriptPath || defaults.scriptPath);
    s.openRouterVoice = n.normalizeOpenRouterVoice(s.openRouterVoice, s.openRouterModel);
    Object.assign(s, normalizeMiniSettings(s), petSettings(s));
    normalizeComfort(s);
    normalizeAppearance(s);
    n.normalizeCopilotSettings(s);
    normalizeMimoSettings(s);
    normalizeByokSettings(s);
    return s;
  };
}

module.exports = { createSettingsSchema };
