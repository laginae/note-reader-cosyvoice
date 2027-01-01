'use strict';

const PAGE_KEYS = {
  engine: ['speechEngine', 'systemVoiceWindows', 'systemVoiceMac', 'edgeTtsConsent', 'edgeTtsVoice',
    'azureSpeechConsent', 'azureSpeechVoice', 'openRouterConsent', 'openRouterModel', 'openRouterVoice',
    'mimoConsent', 'mimoVoice', 'mimoChunkLimit', 'mimoLocalAlignment', 'openRouterContext'],
  playback: ['miniOutlineMode', 'miniOutlineSide', 'miniOutlineHover', 'miniOutlineDepth', 'miniOutlineTransparent', 'miniOutlineDoubleClick', 'miniOutlineWidth', 'miniOutlineTitleLines', 'miniOutlineStartup', 'readingContextMenu', 'readingFloatingToolbar', 'readingFloatingAction', 'speed', 'playbackSpeed', 'playbackVolume', 'chunkLimits', 'onlineChunkLimits', 'onlinePrefetchChunks',
    'miniOutlinePlaybackDisplay', 'miniOutlineCollapsedStyle', 'floatingPauseButton', 'floatingButtonStyle', 'catSize','catMotion','catSleep','catDrag', 'floatingStopButton', 'floatingSeekButtons', 'floatingSpeedButtons', 'floatingRightClickVolume', 'floatingExtra1', 'floatingExtra2', 'floatingExtra3', 'practicePreset', 'continuousListening', 'bufferingHints', 'smartQuickStart', 'rapidQuickStart', 'highlightColor', 'highlightStrength', 'noteHighlightBorder', 'readerOpenMode', 'readingHighlight', 'readingFollow',
    'webReadingHighlight', 'webReadingFollow', 'pdfReadingFollow', 'copilotChatEnabled', 'copilotChatScope', 'copilotIncludeQuestions',
    'naturalPauses', 'resumeRewindSeconds', 'volumeLeveling'],
  academic: ['readingProfile', 'stripMarkdown', 'proseBrackets', 'academicMathMode', 'academicMathStyle', 'academicIntervalStyle', 'academicFunctionStyle', 'academicTableMode', 'academicTableRepeatHeaders', 'academicSkipNotice',
    'mathReadingLanguage', 'pdfBookmarksOverwrite', 'pdfFootnoteMode', 'pdfSkipHeaders', 'pdfIncludeGlossary', 'speechTermsEnabled', 'speechTerms', 'ocrEnabled', 'ocrModel'],
  storage: ['audioExportLocation', 'audioExportFolder', 'cleanupCache', 'persistentAudioCache', 'readingHistoryMode', 'rememberReadingPosition'],
  privacy: ['diagnosticLogging'],
};

function resetPageSettings(settings, defaults, page) {
  const keys = page === 'all' ? Object.values(PAGE_KEYS).flat() : PAGE_KEYS[page];
  if (!keys) throw new Error('Unknown settings page');
  const next = { ...settings };
  for (const key of keys) if (Object.hasOwn(defaults, key)) next[key] = defaults[key];
  // Preserve saved profiles and secret references, but require renewed permission.
  if (['engine', 'all'].includes(page) && Array.isArray(next.byokProfiles)) {
    next.byokProfiles = next.byokProfiles.map(profile => ({ ...profile, consent: '' }));
  }
  return next;
}

module.exports = { PAGE_KEYS, resetPageSettings };
