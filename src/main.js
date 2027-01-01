const { ItemView, MarkdownView, Menu, Modal, Notice, Plugin, PluginSettingTab, SecretComponent, Setting: ObsidianSetting, getLanguage, loadPdfJs, moment, setIcon } = require('obsidian');
const { LANGUAGES, translate: translateInterface, translateFields, localizedSetting } = require('./i18n');
const { PlaybackTimings, PreparationPool } = require('./preparation-pool');
const { audioCacheKey, validAudioId, deviceCacheFor, addDeviceCacheSettings, startDeviceCacheMaintenance, MAX_ITEM_BYTES } = require('./device-audio-cache');
const { PAGES, createSettingsPages, createSettingsHeader } = require('./settings-pages');
const { resetPageSettings } = require('./settings-reset');
const { ELEVENLABS_MODELS, ELEVENLABS_VOICES, isElevenLabsModel } = require('./openrouter-elevenlabs');
const { getOpenRouterPricing } = require('./openrouter-pricing');
const { openExternalUrl } = require('./external-url');
const { disclosure, renderEngineChoice, renderPreview, addTechnicalHelp } = require('./engine-setup');
const { registerReadingMenu, addReadingMenuSettings } = require('./reading-menu');
const { registerPdfReadingMenu, pdfSentenceStart } = require('./pdf-reading-menu');
const { OCR_DEFAULTS, registerOcr, addOcrSettings, openOcr } = require('./ocr-entry');
const { normalizedTerms, applyTerms, fitSpeechParts, contextOptions, adjacentContext } = require('./speech-options');
const { addSpeechContextSetting, addSpeechTermsSettings } = require('./speech-options-settings');
const { SettingsConfirmModal } = require('./settings-confirm');
const crypto = require('crypto');
const fs = require('fs');
const transport = require('./speech-transport');
const { createRemoteHttpError, createRemoteRetryExhaustedError, getRemoteHttpErrorDetail,
  isRetryableRemoteError, parseRetryAfterMs } = transport;
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { resolvePowerShellExecutable, speechEnvironment, validWrapper, edgeProgram, externalProgram, isInsideDirectory } = require('./local-process');
const { speechProvider, assertSpeechPermission, dispatchSpeech } = require('./speech-providers');
const { readSpeechInput, storeSegment, restoreSegment } = require('./segment-audio');
const { pathToFileURL } = require('url');
const { extractPdfTextLayout, extractTextFromPdfItems } = require('./pdf-layout');
const { partitionFootnotes, footnoteRules, normalizeFootnoteMode, addFootnoteSettings, splitFootnotesInRange } = require('./pdf-footnotes');
const { recurringEdges, ancillaryLayout, inside: insidePdfRegion, textOf: pdfLinesText, addAncillarySettings } = require('./pdf-ancillary');
const { ACADEMIC_DEFAULTS, academicOptions, storedReadingPreferences, academicLatex, mathSpeech, citations } = require('./academic-speech');
const { loadInitialPreferences, savePreferences } = require('./preferences-storage');
const speechText = require('@laginae/note-reader-core/text-cleaning');
const { numericTableRegions } = require('./pdf-academic');
const { pdfMathChanges, applyPdfMathChanges, pdfFontNames } = require('./pdf-math');
const { pdfSelectionSourceMap } = require('./pdf-selection-source');
const { capturePdfSelectionLayout, preparePdfSelection, normalizePdfSpeechText, needsPdfMathEvidence, enrichPdfSelection, selectedPageMathChanges } = require('./pdf-selection');
const { MAX_HTML_BYTES, captureHtmlSelection, extractHtmlText, getHtmlReaderDocument, htmlSpeechOptions, isHtmlFile } = require('./html-text');
const { WEB_VIEW_TYPE, captureWebPage, getWebPageUrl, isWebPageView } = require('./web-page');
const { createViewObservation } = require('./view-observation');
const { estimatePlayback, invalidateEstimate, formatDuration, timeline, progressAt, targetAt } = require('./playback-estimate');
const { createSystemSpeechWorker, getSystemVoiceKey, listSystemVoices, normalizeSystemVoice, synthesizeSystemSpeech, systemSpeechError } = require('./system-tts');
const { edgeTtsError } = require('./edge-errors');
const { AccessibleReaderView, DOCUMENT_VIEW_TYPE } = require('./accessible-reader');
const { normalizeReadingHighlight, buildSentenceCues, pacedSentenceCues, sentenceAtTime, speechPartOffset } = require('./reading-highlights');
const { buildWordCues, wantsWords } = require('@laginae/note-reader-core/word-sync');
const { currentWord, wordClock } = require('./word-clock');
const { routerGranularity, readTimedEnvelope, timedSpeech } = require('@laginae/note-reader-core/speech-timing');

function requestWordTiming(session, live) {
  return wantsWords(live.readingHighlight) && !session.settingsPreview &&
    !['audio-export','voice-preview'].includes(session.kind);
}
const { buildMarkdownSource, compact } = require('./markdown-source');
const { installNoteHighlights } = require('./note-highlights');
const { NativeToolbarManager, visiblePlaybackStatus } = require('./native-toolbar');
const { QUICK_SPEEDS, createSpeedMenu } = require('./playback-speeds');
const { DesktopMediaControls, desktopSleepTimer, sleepTimerCommand } = require('./desktop-playback');
const { suggestPlaybackGain, applyPlaybackVolume, withPlaybackLevels } = require('./playback-level');
const { PdfReadingHighlights } = require('./pdf-highlights');
const { HtmlReadingHighlights } = require('./html-highlights');
const { COPILOT_DEFAULTS, normalizeCopilotSettings } = require('./copilot-chat');
const { CopilotChatModal, addCopilotChatSettings, readLatestCopilotReply } = require('./copilot-chat-ui');
const { createPdfSpeechChunker, splitPdfSpeechChunks } = require('./pdf-chunker');
const { pdfReadAheadFull, waitForPdfProgress } = require('./pdf-read-ahead');
const { APPEARANCE_DEFAULTS, normalizeAppearance, applyAppearance, clearAppearance } = require('./reader-appearance');
const { installReadingRefresh } = require('./reading-refresh');
const { SidebarOutline } = require('./sidebar-outline');
const { MINI_DEFAULTS, normalizeMiniSettings, addMiniOutlineSettings } = require('./mini-outline');
const { installMiniOutline } = require('./mini-outline-adapter');
const { registerDockedOutline } = require('./docked-outline');
const { PdfOutlineModal, addPdfOutlineSettings } = require('./pdf-outline-ui');
const { readerRange } = require('./reader-selection');
const { getSpeechParts, planSpeechParts, adjacentSpeechPart, getSpeechPartTiming } = require('./speech-parts');
const { bindPracticeAudio } = require('@laginae/note-reader-core/practice');
const { beginPractice, practiceLabel, setUnit, missingSelection, showPractice, practiceClock, renderPracticeStrip } = require('./practice-ui');
const { preparationStatusText, playbackStatusText } = require('./preparation-status');
const { ReadingWait, MANUAL_RETRY, supportedEngine: supportsReadingWait } = require('./reading-wait');
const { renderReadingWait } = require('./reading-wait-ui');
const { bindOverallSeek, paintPrepared } = require('./overall-seek');
const { bindTimelineKeys, getKeyboardSeekDeltaSeconds, isSpaceKeyEvent, KEYBOARD_SEEK_SECONDS, plainPlaybackKey } = require('./playback-keyboard');
const { listeningMode, planListeningBuffer } = require('./listening-buffer');
const { recordPreparation } = require('./adaptive-audio');
const { markPaused, cancelRewind, resumeWithContext, normalizeComfort, addComfortSettings, buildRhythm, waitForGap } = require('./listening-comfort');
const { BufferingHint, renderBufferingHint } = require('./buffering-hint');
const { kindFor, followState, resetFollowPause, toggleFollowing, updateFollowButton } = require('./reading-follow');
const { locateReading } = require('./locate-reading');
const { MIMO_ENDPOINT, MIMO_DEFAULTS, MIMO_VOICES, MIMO_MAX_CHUNK_CHARS, normalizeMimoSettings, buildMimoRequestBody, decodeMimoAudio } = require('./mimo-tts');
const { BYOK_DEFAULTS, normalizeByokSettings, getByokProfile, isLocalByokProfile, needsByokCredential,
  getByokConfigurationError, assertByokAuthorized, buildByokRequest, safeByokRequestError } = require('./byok-tts');
const { displayByokSettings } = require('./byok-settings');
const {
  MAX_EXPORTED_AUDIO_BYTES,
  bufferToArrayBuffer,
  buildExportAudioFileName,
  mergeAudioFiles,
} = require('./audio-export');
const {
  createReadingAnchor,
  normalizeReadingPositions,
  removeReadingPosition,
  sliceTextFromReadingPosition,
  sliceOriginalTextFromReadingPosition,
  slicePdfReadingPosition,
  cachedAudioCheckpoint,
  sameCheckpointChunk,
  splitResumedChunks,
  upsertReadingPosition,
  historyMode,
  settingsForStorage,
} = require('./reading-position');
const {
  createIncrementalSpeechChunker,
  parseChunkLimits,
  splitTextForSpeechChunks,
} = require('./semantic-chunker');
const {
  createTaskState,
  transitionTaskState,
} = require('./task-state');

const PLUGIN_ID = 'note-reader-cosyvoice';
const VIEW_TYPE = 'note-reader-cosyvoice-control';
const GITHUB_ISSUES_URL = 'https://github.com/laginae/note-reader-cosyvoice/issues';
const AZURE_TTS_PRIVACY_URL = 'https://learn.microsoft.com/azure/ai-foundry/responsible-ai/speech-service/text-to-speech/data-privacy-security';
const DEFAULT_CHUNK_LIMITS = [40, 80, 120, 160, 280, 320];
const DEFAULT_ONLINE_CHUNK_LIMITS = [200, 400, 800];
const MAX_ONLINE_PREFETCH_CHUNKS = 1;
const DEFAULT_MATH_READING_LANGUAGE = 'english';
const DEFAULT_EDGE_TTS_VOICE = 'en-GB-SoniaNeural';
const DEFAULT_EDGE_TTS_EXECUTABLE = 'edge-tts';
const DEFAULT_AZURE_SPEECH_VOICE = 'en-GB-SoniaNeural';
const routerCatalog = require('@laginae/note-reader-core/speech-catalog');
const { model:DEFAULT_OPENROUTER_TTS_MODEL, voice:DEFAULT_OPENROUTER_TTS_VOICE } = routerCatalog.ROUTER_DEFAULT;
const AZURE_SPEECH_OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3';
const OPENROUTER_TTS_ENDPOINT = 'https://openrouter.ai/api/v1/audio/speech';
const RECOMMENDED_SCRIPT_PATH = '%LOCALAPPDATA%\\note-reader-cosyvoice\\cosyvoice-wrapper.ps1';
const MATH_READING_LANGUAGES = ['english', 'chinese', 'skip'];
const SETTINGS_LANGUAGES = Object.keys(LANGUAGES);
const AUDIO_EXPORT_LOCATIONS = ['obsidian-attachment', 'note-folder', 'custom-folder'];
const AUDIO_EXPORT_SCOPES = ['entire', 'selection', 'from-selection'];
const CREDENTIAL_SOURCES = ['obsidian-secret', 'key-file'];
const SPEECH_ENGINES = ['local-cosyvoice', 'system-tts', 'edge-tts', 'azure-speech', 'openrouter-tts', 'mimo-tts', 'byok-tts', 'unconfigured'];
const AZURE_SPEECH_CLOUDS = ['public', 'china'];
const RUNTIME_LOG_MAX_BYTES = 1024 * 1024;
const PDF_MAX_BYTES = 200 * 1024 * 1024;
const PDF_MAX_PAGES = 2000;
const PDF_MAX_TEXT_CHARS = 5_000_000;
const OWNED_CACHE_FILE_PATTERN = /^\d{10,}-(?:[a-f0-9]{16}-)?\d+-(?:\d+(?:-\d+)?|export)\.(?:txt|wav|mp3)$/i;
const MICROSOFT_VOICE_PRESETS = [
  ['zh-CN-XiaoxiaoNeural', 'Mandarin Chinese - Xiaoxiao (female, warm)', '中文普通话 - 小晓（女声，温暖）'],
  ['zh-CN-XiaoyiNeural', 'Mandarin Chinese - Xiaoyi (female, lively)', '中文普通话 - 小艺（女声，活泼）'],
  ['zh-CN-YunxiNeural', 'Mandarin Chinese - Yunxi (male, lively)', '中文普通话 - 云希（男声，活泼）'],
  ['zh-CN-YunyangNeural', 'Mandarin Chinese - Yunyang (male, professional)', '中文普通话 - 云扬（男声，专业）'],
  ['zh-HK-HiuMaanNeural', 'Cantonese Chinese - HiuMaan (female)', '中文粤语 - 晓曼（女声）'],
  ['zh-TW-HsiaoChenNeural', 'Taiwan Chinese - HsiaoChen (female)', '中文台湾 - 晓臻（女声）'],
  ['en-US-JennyNeural', 'English (US) - Jenny (female)', '美式英语 - Jenny（女声）'],
  ['en-US-GuyNeural', 'English (US) - Guy (male)', '美式英语 - Guy（男声）'],
  ['en-US-AriaNeural', 'English (US) - Aria (female)', '美式英语 - Aria（女声）'],
  ['en-GB-SoniaNeural', 'English (UK) - Sonia (female)', '英式英语 - Sonia（女声）'],
  ['en-GB-RyanNeural', 'English (UK) - Ryan (male)', '英式英语 - Ryan（男声）'],
];
const OPENROUTER_TTS_MODELS = [
  ...ELEVENLABS_MODELS,
  ...routerCatalog.PRESETS.map(p=>[p.id,p.voices[0],p.name+' (preview)',p.name+'（试用）',
    'Catalog preset. Test with public sample text first.','目录预设，建议先用公开样例试听。']),
  [
    'microsoft/mai-voice-2.1-flash',
    'en-GB-Emily:MAI-Voice-2.1-Flash',
    'Microsoft MAI-Voice-2.1 Flash - low latency, UK English female default',
    'Microsoft MAI-Voice-2.1 Flash - 低延迟、默认英式英语女声',
    'A low-latency Microsoft model with 23 languages and 97 OpenRouter-listed voices. Defaults to UK English female Emily. Curated presets cover Mandarin, UK English and US English, with male and female choices. Currently $15 per million characters; every request still requires ZDR.',
    '微软低延迟语音模型，支持 23 种语言，OpenRouter 列出 97 个音色。默认使用英式英语女声 Emily；精选音色覆盖中文、英式和美式英语的男女声。当前每百万字符 $15；每次请求仍强制 ZDR。',
  ],
  [
    'microsoft/mai-voice-2-flash',
    'en-US-Harper:MAI-Voice-2',
    'Microsoft MAI-Voice-2 Flash - low latency, US English female default',
    'Microsoft MAI-Voice-2 Flash - 低延迟、默认美式英语女声',
    'A low-latency Microsoft model for responsive playback. Defaults to US English female Harper using the ID listed by OpenRouter for this model. Other Microsoft-published voices are compatibility presets whose availability may vary. For UK English presets, select MAI-Voice-2.1 Flash.',
    '微软低延迟语音模型，适合快速开始播放。默认使用 OpenRouter 为此模型列出的美式英语女声 Harper；其他微软官方音色为兼容预设，可用性可能变化。需要英式英语预设时，可选择 MAI-Voice-2.1 Flash。',
  ],
  [
    'microsoft/mai-voice-2',
    'en-US-Harper:MAI-Voice-2',
    'Microsoft MAI-Voice-2 - expressive, US English female default',
    'Microsoft MAI-Voice-2 - 表现力强、默认美式英语女声',
    'An expressive Microsoft model for natural long-form narration. Defaults to US English female Harper. The plugin also offers other Microsoft-published English and Mandarin ShortNames as compatibility presets even when OpenRouter metadata omits them. For UK English presets, select MAI-Voice-2.1 Flash.',
    '微软表现力语音模型，适合自然长文叙述。默认使用美式英语女声 Harper；插件还提供 OpenRouter 元数据未列出、但由微软官方发布的其他英文和普通话 ShortName 作为兼容预设。需要英式英语预设时，可选择 MAI-Voice-2.1 Flash。',
  ],
  [
    'google/gemini-3.1-flash-tts-preview',
    'Sulafat',
    'Google Gemini 3.1 Flash TTS Preview - 30 multilingual voices',
    'Google Gemini 3.1 Flash TTS 预览版 - 30 个多语言音色',
    'OpenRouter lists 30 multilingual voices. Defaults to Sulafat, described as warm by Google AI and listed as female by Google Cloud. Delivery and accent can vary by language and provider.',
    'OpenRouter 列出 30 个多语言音色。默认使用 Sulafat；Google AI 将其描述为温暖型，Google Cloud 音色表将其列为女声。实际语气和口音可能因语言及供应商而异。',
  ],
  [
    'fish-audio/s2.1-pro',
    '7fe3682ee0e44dc88d1b12000cc15268',
    'Fish Audio S2.1 Pro - expressive multilingual narration, 6 voice presets',
    'Fish Audio S2.1 Pro - 多语言表现力朗读，提供 6 种音色预设',
    'Expressive multilingual narration with Fish Audio public voice IDs. Defaults to a UK English female voice. OpenRouter currently bills this model per UTF-8 byte, not per character.',
    '多语言表现力朗读，使用 Fish Audio 公开音色 ID。默认选择英式英语女声。OpenRouter 当前按 UTF-8 字节而非字符计费。',
  ],
  [
    'hexgrad/kokoro-82m',
    'bf_emma',
    'Kokoro 82M - low-cost multilingual TTS, 12 curated voices',
    'Kokoro 82M - 低成本多语言语音，提供 12 种精选音色',
    'A lightweight, low-cost model with preset voices for Chinese, US English, and UK English. OpenRouter lists provider-dependent rates; the lowest currently shown is about $0.62 per million characters, but the ZDR-eligible route may cost more.',
    '轻量低成本模型，预设覆盖中文、美式英语和英式英语。OpenRouter 按供应商显示不同费率；当前页面最低约为每百万字符 $0.62，但符合 ZDR 的实际路由可能更贵。',
  ],
];
// Fish and Kokoro appeared in the speech + ZDR model API check on 2026-09-23;
// this is point-in-time endpoint availability, not a permanent provider-wide guarantee.
// Fish voice IDs point to public Fish Audio voices powered by S2.1 Pro.
// MAI compatibility IDs follow Microsoft's official MAI voice catalog on 2026-08-27.
const OPENROUTER_TTS_PRESETS = [
  ...routerCatalog.PRESETS.flatMap(p=>p.voices.map(id=>[p.id,id,id,id])),
  ...ELEVENLABS_MODELS.flatMap(([model]) => ELEVENLABS_VOICES.map(voice => [model, ...voice])),
  // IDs verified in OpenRouter's speech + ZDR catalog on 2026-10-02.
  ['microsoft/mai-voice-2.1-flash', 'en-GB-Harry:MAI-Voice-2.1-Flash', 'Harry (UK English male)', 'Harry（英式英语男声）'],
  ['microsoft/mai-voice-2.1-flash', 'en-GB-Emily:MAI-Voice-2.1-Flash', 'Emily (UK English female, default)', 'Emily（英式英语女声，默认）'],
  ['microsoft/mai-voice-2.1-flash', 'en-US-Ethan:MAI-Voice-2.1-Flash', 'Ethan (US English male)', 'Ethan（美式英语男声）'],
  ['microsoft/mai-voice-2.1-flash', 'en-US-Grant:MAI-Voice-2.1-Flash', 'Grant (US English male)', 'Grant（美式英语男声）'],
  ['microsoft/mai-voice-2.1-flash', 'en-US-Harper:MAI-Voice-2.1-Flash', 'Harper (US English female)', 'Harper（美式英语女声）'],
  ['microsoft/mai-voice-2.1-flash', 'en-US-Olivia:MAI-Voice-2.1-Flash', 'Olivia (US English female)', 'Olivia（美式英语女声）'],
  ['microsoft/mai-voice-2.1-flash', 'zh-CN-Bo:MAI-Voice-2.1-Flash', 'Bo (Mandarin male)', 'Bo（中文普通话男声）'],
  ['microsoft/mai-voice-2.1-flash', 'zh-CN-Wei:MAI-Voice-2.1-Flash', 'Wei (Mandarin male)', 'Wei（中文普通话男声）'],
  ['microsoft/mai-voice-2.1-flash', 'zh-CN-Lan:MAI-Voice-2.1-Flash', 'Lan (Mandarin female)', 'Lan（中文普通话女声）'],
  ['microsoft/mai-voice-2.1-flash', 'zh-CN-Mei:MAI-Voice-2.1-Flash', 'Mei (Mandarin female)', 'Mei（中文普通话女声）'],
  ['microsoft/mai-voice-2-flash', 'en-US-Ethan:MAI-Voice-2-Flash', 'Ethan (US English male; not listed in OpenRouter metadata)', 'Ethan（美式英语男声；OpenRouter 元数据未列出）'],
  ['microsoft/mai-voice-2-flash', 'en-US-Olivia:MAI-Voice-2-Flash', 'Olivia (US English female; Microsoft compatibility preset)', 'Olivia（美式英语女声；微软兼容预设）'],
  ['microsoft/mai-voice-2-flash', 'zh-CN-Bo:MAI-Voice-2-Flash', 'Bo (Mandarin male; not listed in OpenRouter metadata)', 'Bo（中文普通话男声；OpenRouter 元数据未列出）'],
  ['microsoft/mai-voice-2-flash', 'zh-CN-Wei:MAI-Voice-2-Flash', 'Wei (Mandarin male; not listed in OpenRouter metadata)', 'Wei（中文普通话男声；OpenRouter 元数据未列出）'],
  ['microsoft/mai-voice-2-flash', 'zh-CN-Lan:MAI-Voice-2-Flash', 'Lan (Mandarin female; not listed in OpenRouter metadata)', 'Lan（中文普通话女声；OpenRouter 元数据未列出）'],
  ['microsoft/mai-voice-2-flash', 'zh-CN-Mei:MAI-Voice-2-Flash', 'Mei (Mandarin female; not listed in OpenRouter metadata)', 'Mei（中文普通话女声；OpenRouter 元数据未列出）'],
  ['microsoft/mai-voice-2-flash', 'en-US-Harper:MAI-Voice-2', 'Harper (US English female; OpenRouter-listed ID)', 'Harper（美式英语女声；OpenRouter 已列出）'],
  ['microsoft/mai-voice-2-flash', 'es-MX-Valeria:MAI-Voice-2', 'Valeria (Mexican Spanish)', 'Valeria（墨西哥西班牙语）'],
  ['microsoft/mai-voice-2-flash', 'fr-FR-Soleil:MAI-Voice-2', 'Soleil (French)', 'Soleil（法语）'],
  ['microsoft/mai-voice-2-flash', 'de-DE-Klaus:MAI-Voice-2', 'Klaus (German)', 'Klaus（德语）'],
  ['microsoft/mai-voice-2', 'en-US-Ethan:MAI-Voice-2', 'Ethan (US English male; not listed in OpenRouter metadata)', 'Ethan（美式英语男声；OpenRouter 元数据未列出）'],
  ['microsoft/mai-voice-2', 'en-US-Grant:MAI-Voice-2', 'Grant (US English male; Microsoft compatibility preset)', 'Grant（美式英语男声；微软兼容预设）'],
  ['microsoft/mai-voice-2', 'en-US-Jasper:MAI-Voice-2', 'Jasper (US English male; Microsoft compatibility preset)', 'Jasper（美式英语男声；微软兼容预设）'],
  ['microsoft/mai-voice-2', 'zh-CN-Bo:MAI-Voice-2', 'Bo (Mandarin male; not listed in OpenRouter metadata)', 'Bo（中文普通话男声；OpenRouter 元数据未列出）'],
  ['microsoft/mai-voice-2', 'zh-CN-Lan:MAI-Voice-2', 'Lan (Mandarin female; not listed in OpenRouter metadata)', 'Lan（中文普通话女声；OpenRouter 元数据未列出）'],
  ['microsoft/mai-voice-2', 'zh-CN-Mei:MAI-Voice-2', 'Mei (Mandarin female; not listed in OpenRouter metadata)', 'Mei（中文普通话女声；OpenRouter 元数据未列出）'],
  ['microsoft/mai-voice-2', 'en-US-Harper:MAI-Voice-2', 'Harper (US English)', 'Harper（美式英语）'],
  ['microsoft/mai-voice-2', 'es-MX-Valeria:MAI-Voice-2', 'Valeria (Mexican Spanish)', 'Valeria（墨西哥西班牙语）'],
  ['microsoft/mai-voice-2', 'fr-FR-Soleil:MAI-Voice-2', 'Soleil (French)', 'Soleil（法语）'],
  ['microsoft/mai-voice-2', 'de-DE-Klaus:MAI-Voice-2', 'Klaus (German)', 'Klaus（德语）'],
  ['google/gemini-3.1-flash-tts-preview', 'Charon', 'Charon (multilingual, informative)', 'Charon（多语言，信息型）'],
  ['google/gemini-3.1-flash-tts-preview', 'Rasalgethi', 'Rasalgethi (multilingual, informative)', 'Rasalgethi（多语言，信息型）'],
  ['google/gemini-3.1-flash-tts-preview', 'Sadaltager', 'Sadaltager (multilingual, knowledgeable)', 'Sadaltager（多语言，博学）'],
  ['google/gemini-3.1-flash-tts-preview', 'Schedar', 'Schedar (multilingual, even)', 'Schedar（多语言，平稳）'],
  ['google/gemini-3.1-flash-tts-preview', 'Iapetus', 'Iapetus (multilingual, clear)', 'Iapetus（多语言，清晰）'],
  ['google/gemini-3.1-flash-tts-preview', 'Erinome', 'Erinome (multilingual, clear)', 'Erinome（多语言，清晰）'],
  ['google/gemini-3.1-flash-tts-preview', 'Kore', 'Kore (multilingual, firm)', 'Kore（多语言，坚定）'],
  ['google/gemini-3.1-flash-tts-preview', 'Orus', 'Orus (multilingual, firm)', 'Orus（多语言，坚定）'],
  ['google/gemini-3.1-flash-tts-preview', 'Gacrux', 'Gacrux (multilingual, mature)', 'Gacrux（多语言，成熟）'],
  ['google/gemini-3.1-flash-tts-preview', 'Sulafat', 'Sulafat (multilingual, warm)', 'Sulafat（多语言，温暖）'],
  ['google/gemini-3.1-flash-tts-preview', 'Vindemiatrix', 'Vindemiatrix (multilingual, gentle)', 'Vindemiatrix（多语言，温和）'],
  ['google/gemini-3.1-flash-tts-preview', 'Aoede', 'Aoede (multilingual, breezy)', 'Aoede（多语言，轻快）'],
  ['fish-audio/s2.1-pro', '36ef842120654ee6b38ef43c8f08535a', 'Mandarin male - deep, formal narration', '中文男声 - 浑厚、正式旁白'],
  ['fish-audio/s2.1-pro', '89ca9f5f239946d6b20cdc49bdd40ff7', 'Mandarin female - calm storytelling', '中文女声 - 平静叙述'],
  ['fish-audio/s2.1-pro', '653bbd5adbe34b3d8c867a5311f461c4', 'US English male - calm, measured narrator', '美式英语男声 - 沉稳、语速平缓'],
  ['fish-audio/s2.1-pro', '552756381a5044ba916aeb596ed443bb', 'US English female - clear, measured narrator', '美式英语女声 - 清晰、语速平缓'],
  ['fish-audio/s2.1-pro', 'b7f1aae6de274690b20cfe990b953b67', 'UK English male - measured narrator', '英式英语男声 - 沉稳旁白'],
  ['fish-audio/s2.1-pro', '7fe3682ee0e44dc88d1b12000cc15268', 'UK English female - calm, informative narrator (default)', '英式英语女声 - 平静、信息型旁白（默认）'],
  ['hexgrad/kokoro-82m', 'zf_xiaoxiao', 'Xiaoxiao (Chinese female)', '小晓（中文女声）'],
  ['hexgrad/kokoro-82m', 'zf_xiaoyi', 'Xiaoyi (Chinese female)', '小艺（中文女声）'],
  ['hexgrad/kokoro-82m', 'zm_yunjian', 'Yunjian (Chinese male)', '云健（中文男声）'],
  ['hexgrad/kokoro-82m', 'zm_yunyang', 'Yunyang (Chinese male)', '云扬（中文男声）'],
  ['hexgrad/kokoro-82m', 'af_heart', 'Heart (US English female)', 'Heart（美式英语女声）'],
  ['hexgrad/kokoro-82m', 'af_bella', 'Bella (US English female)', 'Bella（美式英语女声）'],
  ['hexgrad/kokoro-82m', 'am_michael', 'Michael (US English male)', 'Michael（美式英语男声）'],
  ['hexgrad/kokoro-82m', 'am_fenrir', 'Fenrir (US English male)', 'Fenrir（美式英语男声）'],
  ['hexgrad/kokoro-82m', 'bf_emma', 'Emma (UK English female)', 'Emma（英式英语女声）'],
  ['hexgrad/kokoro-82m', 'bf_isabella', 'Isabella (UK English female)', 'Isabella（英式英语女声）'],
  ['hexgrad/kokoro-82m', 'bm_george', 'George (UK English male)', 'George（英式英语男声）'],
  ['hexgrad/kokoro-82m', 'bm_fable', 'Fable (UK English male)', 'Fable（英式英语男声）'],
];
const SETTINGS_UI_TEXT = {
  english: {
    settingsLanguageName: 'Settings language',
    settingsLanguageDesc: 'Choose the language for settings and reader controls.',
    settingsLanguageEnglish: 'English',
    settingsLanguageChinese: '中文',
    speechEngineName: 'Speech engine',
    speechEngineDesc: 'Choose local CosyVoice, installed system speech (Windows/macOS), or opt-in Edge, Azure, OpenRouter, MiMo or a custom speech API (BYOK).',
    speechEngineLocal: 'Local CosyVoice',
    speechEngineSystem: 'System local speech (Windows/macOS)',
    speechEngineEdge: 'Microsoft Edge online voice',
    speechEngineAzure: 'Microsoft Azure Speech',
    speechEngineOpenRouter: 'OpenRouter TTS',
    localScriptName: 'CosyVoice script',
    localScriptDesc: 'Absolute path to a trusted local .ps1 wrapper. Windows execution policy applies.',
    edgeConsentName: 'Allow Edge online processing',
    edgeConsentDesc: 'Required for Edge mode. Each text chunk is sent to Microsoft Edge TTS. The edge-tts interface used here does not provide an explicit ZDR guarantee for this plugin; keep this off for private or sensitive notes.',
    edgeExecutableName: 'Edge TTS executable',
    edgeExecutableDesc: 'Use an absolute edge-tts.exe path to avoid PATH ambiguity. The default value resolves edge-tts from the Obsidian process PATH.',
    edgeCommonVoicesName: 'Common Edge TTS voices',
    edgeCommonVoicesDesc: 'Common Chinese, US English, and UK English online voices. Selecting one fills the Voice ID below.',
    customVoiceOption: 'Custom voice ID',
    edgeVoiceName: 'Edge TTS voice',
    edgeVoiceDesc: 'Voice ID used by Edge mode. Keep a preset above or enter any ID returned by edge-tts --list-voices.',
    azureConsentName: 'Allow Azure online processing',
    azureConsentDesc: 'Required for Azure mode. Each text chunk is sent by HTTPS to the selected Azure Speech cloud and region. Keep this off for private notes unless that processing is acceptable.',
    azurePrivacyName: 'Azure real-time privacy',
    azurePrivacyDesc: 'This plugin uses Azure\'s real-time prebuilt-voice API. Microsoft states that input text and output audio are not retained or stored, so no separate privacy switch is required in Azure. Text is still processed in the selected Azure region. This does not cover batch synthesis, custom voice, or avatar services.',
    azurePrivacyButton: 'Microsoft privacy statement',
    azurePrivacyTooltip: 'Open Microsoft\'s text-to-speech privacy statement',
    credentialSourceName: 'API key storage',
    credentialSourceDesc: 'Use Obsidian SecretStorage on Obsidian 1.11.4 or later, or keep a one-line key file outside the vault as a compatibility fallback.',
    credentialSourceSecret: 'Obsidian SecretStorage (recommended)',
    credentialSourceFile: 'External one-line key file',
    secretStorageUnavailableName: 'Obsidian SecretStorage unavailable',
    secretStorageUnavailableDesc: 'Update Obsidian to 1.11.4 or later, or select the external key-file option.',
    azureCloudName: 'Azure cloud',
    azureCloudDesc: 'Select the cloud that owns the Speech resource and subscription key.',
    azurePublicCloud: 'Azure public cloud',
    azureChinaCloud: 'Azure China operated by 21Vianet',
    azureRegionName: 'Azure Speech region',
    azureRegionDesc: 'Region identifier from the Azure resource, for example eastasia, southeastasia, chinaeast2, or chinanorth3.',
    azureKeyFileName: 'Azure Speech key file',
    azureKeyFileDesc: 'Compatibility fallback: absolute path to a one-line Speech resource key file outside the Obsidian vault. The key itself is not saved in data.json.',
    azureSecretName: 'Azure Speech secret',
    azureSecretDesc: 'Select or create an Obsidian secret containing the Speech resource key. Only the secret name is saved in data.json.',
    azureCommonVoicesName: 'Common Azure Speech voices',
    azureCommonVoicesDesc: 'Common Chinese, US English, and UK English Azure voices. Selecting one fills the Voice ID below.',
    azureVoiceName: 'Azure Speech voice',
    azureVoiceDesc: 'Prebuilt Azure Speech voice ID, for example zh-CN-XiaoxiaoNeural or en-US-JennyNeural.',
    openRouterConsentName: 'Allow OpenRouter online processing',
    openRouterConsentDesc: 'Required for OpenRouter mode. This permits sending text to OpenRouter and an eligible upstream TTS provider, but never relaxes ZDR routing.',
    openRouterKeyFileName: 'OpenRouter API key file',
    openRouterKeyFileDesc: 'Compatibility fallback: absolute path to a one-line OpenRouter API key file outside the Obsidian vault. The key itself is not saved in data.json.',
    openRouterSecretName: 'OpenRouter API secret',
    openRouterSecretDesc: 'Select or create an Obsidian secret containing the OpenRouter API key. Only the secret name is saved in data.json.',
    openRouterModelsName: 'OpenRouter speech models',
    openRouterModelsDesc: 'Includes legacy presets. Refresh the catalog to check voice availability and retention.',
    customModelOption: 'Custom model ID',
    openRouterModelName: 'OpenRouter TTS model',
    openRouterModelDesc: 'Speech-output model ID. A custom model works only when OpenRouter has an eligible ZDR endpoint for it.',
    openRouterModelInfoName: 'Selected model characteristics',
    customModelInfo: 'Custom model: check its language, voice, and speech-output support in OpenRouter. The request fails if no ZDR endpoint is eligible.',
    openRouterVoicesName: 'Common voices for this model',
    openRouterVoicesDesc: 'Presets for the selected model. Voice availability depends on its OpenRouter endpoint.',
    openRouterMaiVoicesDesc: 'Presets for the selected MAI model, including Microsoft-published compatibility voices that OpenRouter metadata may omit. Availability depends on the endpoint.',
    openRouterElevenLabsVoicesDesc: 'Common ElevenLabs voices supported by this OpenRouter model, such as George and Sarah. Use the voice catalog for other accepted IDs.',
    openRouterVoiceName: 'OpenRouter TTS voice',
    openRouterVoiceDesc: 'Voice ID supported by the selected model. Voice catalogs differ between models.',
    openRouterVoiceHelpName: 'Find a custom voice ID',
    openRouterVoiceHelpDesc: 'Find an ID in the voice catalog, then select Custom voice and enter it in OpenRouter TTS voice. Confirm that the selected OpenRouter model accepts it; provider catalogs may include voices unavailable through OpenRouter.',
    openRouterMaiVoiceHelpDesc: 'Select Custom voice and enter the full MAI voice ID, including its model suffix. Confirm that it is accepted by the selected OpenRouter model; some Microsoft catalog voices may not be available through that endpoint.',
    openRouterElevenLabsVoiceHelpDesc: 'Select Custom voice and enter an ID accepted by this OpenRouter model, such as george or sarah. The ElevenLabs voice library and account-specific voices are not automatically available through OpenRouter.',
    openRouterModelPageButton: 'Model page',
    openRouterVoiceCatalogButton: 'Voice catalog',
    openRouterVoiceHelpTooltip: 'Open the official reference for the currently selected model',
    openRouterPrivacyName: 'OpenRouter privacy routing',
    openRouterPrivacyDesc: 'Requests require provider.zdr and deny data collection. This is not a guarantee of zero retention: account policy can allow safety retention. Disable logging and data sharing.',
    speedName: 'Synthesis speed',
    speedDesc: 'Synthesis speed for new segments only; playing and already prepared audio remain unchanged. MiMo treats speed as an instruction, not an exact rate.',
    chunkLimitsName: 'Local chunk limits',
    chunkLimitsDesc: 'Sequential character caps for local CosyVoice and system speech, not word counts or alternative presets. For 200,400,800: segment 1 uses up to 200 characters, segment 2 up to 400, and all later segments up to 800. Boundaries may produce shorter segments. Quick start can split one visible segment into smaller audio requests.',
    onlineChunkLimitsName: 'Online chunk limits',
    onlineChunkLimitsDesc: '200,400,800 means up to 200 characters in segment 1, 400 in segment 2, and 800 in each later segment. These are sequential limits, not three presets. Smaller segments may synthesize sooner but require more requests. Applies next session; provider limits still apply.',
    onlinePrefetchName: 'Online playback buffering',
    onlinePrefetchDesc: 'On demand synthesizes only when needed. Balanced (default) uses normal segments and prepares the next audio part. Continuous listening divides longer segments into smaller sentence groups and prepares more audio to reduce pauses. It may increase requests and charges for text you skip. Applies next session; export is unchanged.',
    onlinePrefetchNone: 'On demand - no prefetch',
    onlinePrefetchOne: 'Balanced - one future audio part',
    audioExportLocationName: 'Audio export save location',
    audioExportLocationDesc: 'Choose where exported audio is saved. Confirmation shows the scope and planned vault path. Web pages have no source folder; Same folder as the note saves web audio at the vault root.',
    audioExportLocationAttachment: 'Obsidian attachment folder (default)',
    audioExportLocationNote: 'Same folder as the note',
    audioExportLocationCustom: 'Custom folder in this vault',
    audioExportFolderName: 'Custom audio folder',
    audioExportFolderDesc: 'Enter a vault-relative folder such as Audio exports. Absolute paths and parent-directory segments are rejected.',
    audioExportFolderPlaceholder: 'Audio exports',
    stripMarkdownName: 'Strip Markdown',
    stripMarkdownDesc: 'Remove frontmatter, links, headings, embeds, and common formatting before synthesis.',
    mathLanguageName: 'Math reading language',
    mathLanguageDesc: 'Choose how short LaTeX formulas are verbalized. Long formulas are skipped in all modes.',
    mathEnglish: 'English',
    mathChinese: 'Chinese',
    mathSkip: 'Skip math',
    rememberPositionName: 'Remember reading position',
    rememberPositionDesc: 'Off by default. Saves bounded resume metadata for local notes, PDFs and HTML only, never their complete body. Web page addresses, content and positions are not saved in history.',
    clearPositionsName: 'Clear saved reading positions',
    clearPositionsDesc: 'Remove all saved resume anchors without changing speech settings or API credentials.',
    clearPositionsButton: 'Clear positions',
    positionsClearedNotice: 'CozyCat Read Aloud: saved reading positions cleared.',
    cleanupName: 'Clean temporary audio',
    cleanupDesc: 'Delete temporary text and audio after reading, and clear stale files when the plugin starts. Temporary data is stored outside the Obsidian vault.',
    diagnosticName: 'Diagnostic logging',
    diagnosticDesc: 'Off by default. When enabled, only bounded failure metadata is stored in the system temporary directory; note names and child-process output are excluded.',
    clearTemporaryName: 'Clear temporary data',
    clearTemporaryDesc: 'Stop reading and remove plugin-owned temporary text, audio, legacy cache files, and diagnostic logs now.',
    clearNowButton: 'Clear now',
    restoreDefaultsName: 'Restore default settings',
    restoreDefaultsDesc: 'Reset every setting on this page to its default value and save immediately.',
    restoreDefaultsButton: 'Restore defaults',
    settingsRestoredNotice: 'CozyCat Read Aloud: settings restored to defaults.',
    temporaryDataClearedNotice: 'CozyCat Read Aloud: temporary text, audio, and diagnostic logs cleared.',
    feedbackName: 'Feedback and bug reports',
    feedbackDesc: 'Open GitHub Issues to report a problem, request a feature, or follow existing reports. Do not include API keys or private note text.',
    feedbackButton: 'Open GitHub Issues',
    feedbackTooltip: 'Open the feedback page in your browser',
  },
  chinese: {
    settingsLanguageName: '设置界面语言',
    settingsLanguageDesc: '选择插件设置和朗读控制面板使用的语言。',
    settingsLanguageEnglish: 'English',
    settingsLanguageChinese: '中文',
    speechEngineName: '语音引擎',
    speechEngineDesc: '选择本地 CosyVoice、已安装的系统语音（Windows/macOS），或主动授权 Edge、Azure、OpenRouter、MiMo、自定义语音 API（BYOK）。',
    speechEngineLocal: '本地 CosyVoice',
    speechEngineSystem: '系统本地语音（Windows/macOS）',
    speechEngineEdge: 'Microsoft Edge 在线语音',
    speechEngineAzure: 'Microsoft Azure Speech',
    speechEngineOpenRouter: 'OpenRouter TTS',
    localScriptName: 'CosyVoice 脚本',
    localScriptDesc: '填写可信的本机 .ps1 包装脚本绝对路径。遵循 Windows 脚本执行策略。',
    edgeConsentName: '允许 Edge 在线处理',
    edgeConsentDesc: 'Edge 模式必须开启。每个文本分段都会发送给 Microsoft Edge TTS。本插件使用的 edge-tts 调用接口未对本插件请求提供明确的 ZDR 保证；私密或敏感笔记建议保持关闭。',
    edgeExecutableName: 'Edge TTS 可执行文件',
    edgeExecutableDesc: '建议填写 edge-tts.exe 的绝对路径，避免 PATH 指向不明确。默认值从 Obsidian 进程的 PATH 中查找 edge-tts。',
    edgeCommonVoicesName: '常用 Edge TTS 音色',
    edgeCommonVoicesDesc: '常用中文、美式英语和英式英语在线音色。选择后会自动填写下方的音色 ID。',
    customVoiceOption: '自定义音色 ID',
    edgeVoiceName: 'Edge TTS 音色',
    edgeVoiceDesc: 'Edge 模式使用的音色 ID。可使用上方预设，或填写 edge-tts --list-voices 返回的任意 ID。',
    azureConsentName: '允许 Azure 在线处理',
    azureConsentDesc: 'Azure 模式必须开启。每个文本分段会通过 HTTPS 发送到所选 Azure Speech 云环境和区域。除非可以接受该处理，否则私密笔记应保持关闭。',
    azurePrivacyName: 'Azure 实时接口隐私说明',
    azurePrivacyDesc: '本插件使用 Azure 实时预构建音色接口。Microsoft 表示输入文本和输出音频不会被保留或存储，无需在 Azure 门户额外开启独立隐私开关；文本仍会发送到所选 Azure 区域处理。此说明不适用于批量合成、定制音色或虚拟人服务。',
    azurePrivacyButton: '查看 Microsoft 隐私说明',
    azurePrivacyTooltip: '在浏览器中打开 Microsoft 官方隐私说明',
    credentialSourceName: 'API 密钥存储方式',
    credentialSourceDesc: 'Obsidian 1.11.4 及以上版本建议使用 SecretStorage；也可以继续使用 Obsidian 库外的单行密钥文件作为兼容回退。',
    credentialSourceSecret: 'Obsidian SecretStorage（推荐）',
    credentialSourceFile: '库外单行密钥文件',
    secretStorageUnavailableName: 'Obsidian SecretStorage 不可用',
    secretStorageUnavailableDesc: '请把 Obsidian 更新到 1.11.4 或更高版本，或改选库外密钥文件。',
    azureCloudName: 'Azure 云环境',
    azureCloudDesc: '选择 Speech 资源和订阅密钥所属的云环境。',
    azurePublicCloud: 'Azure 公有云',
    azureChinaCloud: '由世纪互联运营的 Azure 中国区',
    azureRegionName: 'Azure Speech 区域',
    azureRegionDesc: 'Azure 资源中的区域标识，例如 eastasia、southeastasia、chinaeast2 或 chinanorth3。',
    azureKeyFileName: 'Azure Speech 密钥文件',
    azureKeyFileDesc: '兼容回退方式：填写 Obsidian 库外单行 Speech 资源密钥文件的绝对路径。密钥本身不会保存到 data.json。',
    azureSecretName: 'Azure Speech 秘密',
    azureSecretDesc: '选择或创建一个保存 Speech 资源密钥的 Obsidian 秘密。data.json 只保存秘密名称，不保存密钥值。',
    azureCommonVoicesName: '常用 Azure Speech 音色',
    azureCommonVoicesDesc: '常用中文、美式英语和英式英语 Azure 音色。选择后会自动填写下方的音色 ID。',
    azureVoiceName: 'Azure Speech 音色',
    azureVoiceDesc: 'Azure Speech 预构建音色 ID，例如 zh-CN-XiaoxiaoNeural 或 en-US-JennyNeural。',
    openRouterConsentName: '允许 OpenRouter 在线处理',
    openRouterConsentDesc: 'OpenRouter 模式必须开启。它只表示允许把文本发送给 OpenRouter 及符合条件的上游 TTS 服务商，不会放宽 ZDR 路由。',
    openRouterKeyFileName: 'OpenRouter API 密钥文件',
    openRouterKeyFileDesc: '兼容回退方式：填写 Obsidian 库外单行 OpenRouter API 密钥文件的绝对路径。密钥本身不会保存到 data.json。',
    openRouterSecretName: 'OpenRouter API 秘密',
    openRouterSecretDesc: '选择或创建一个保存 OpenRouter API 密钥的 Obsidian 秘密。data.json 只保存秘密名称，不保存密钥值。',
    openRouterModelsName: 'OpenRouter 语音模型',
    openRouterModelsDesc: '包含旧版预设。可手动刷新模型与音色，核对当前端点留存策略。',
    customModelOption: '自定义模型 ID',
    openRouterModelName: 'OpenRouter TTS 模型',
    openRouterModelDesc: '支持语音输出的模型 ID。自定义模型只有在 OpenRouter 存在符合条件的 ZDR 端点时才能使用。',
    openRouterModelInfoName: '所选模型特点',
    customModelInfo: '自定义模型：请在 OpenRouter 核对其语言、音色和语音输出能力；如果没有符合条件的 ZDR 端点，请求会失败。',
    openRouterVoicesName: '该模型的常用音色',
    openRouterVoicesDesc: '所选模型的常用音色预设，实际可用性取决于对应的 OpenRouter 端点。',
    openRouterMaiVoicesDesc: '所选 MAI 模型的音色预设，包含微软官方发布、但 OpenRouter 元数据可能未列出的兼容音色。实际可用性取决于对应端点。',
    openRouterElevenLabsVoicesDesc: '当前 OpenRouter 模型支持的常用 ElevenLabs 音色，例如 George、Sarah。其他可用 ID 可在音色目录中查询。',
    openRouterVoiceName: 'OpenRouter TTS 音色',
    openRouterVoiceDesc: '所选模型支持的音色 ID。不同模型的音色目录并不相同。',
    openRouterVoiceHelpName: '查询自定义音色 ID',
    openRouterVoiceHelpDesc: '在音色目录查询 ID，选择“自定义音色”后填入“OpenRouter TTS 音色”。请确认所选 OpenRouter 模型接受该 ID；服务商目录中的部分音色可能尚未开放给 OpenRouter。',
    openRouterMaiVoiceHelpDesc: '选择“自定义音色”后填入完整的 MAI 音色 ID，包括模型后缀。请确认该 ID 可用于所选 OpenRouter 模型；微软目录中的部分音色可能尚未由对应端点开放。',
    openRouterElevenLabsVoiceHelpDesc: '选择“自定义音色”后填入当前 OpenRouter 模型接受的 ID，例如 george、sarah。ElevenLabs 音色库及个人账户音色并不自动适用于 OpenRouter。',
    openRouterModelPageButton: '模型页面',
    openRouterVoiceCatalogButton: '音色目录',
    openRouterVoiceHelpTooltip: '打开当前所选模型的官方查询资料',
    openRouterPrivacyName: 'OpenRouter 隐私路由',
    openRouterPrivacyDesc: '请求始终要求 provider.zdr 并拒绝数据收集。账户设置仍可能允许安全留存，不等于绝对零留存。请关闭输入输出日志和数据共享。',
    speedName: '合成语速',
    speedDesc: '仅对新合成的分段生效，正在播放及已预合成的音频不变。MiMo 将速度作为指令理解，并非精确倍速。',
    chunkLimitsName: '本地分段长度',
    chunkLimitsDesc: '本地 CosyVoice 和系统语音依次使用的字符上限，不是词数或三个可选档位。例如 200,400,800：第 1 段最多 200 字符，第 2 段最多 400，之后每段最多 800。会优先寻找换行和标点切分，实际可能更短。快速起读可将一个界面分段拆成多份小音频。',
    onlineChunkLimitsName: '在线分段长度',
    onlineChunkLimitsDesc: '200,400,800 表示第 1 段最多 200 字符，第 2 段最多 400，之后每段最多 800，不是三个可选档位。段落较短时可能更快合成，但请求也会增多。下次朗读生效，仍受接口上限约束。',
    onlinePrefetchName: '在线播放缓冲',
    onlinePrefetchDesc: '按需：轮到时才合成。均衡（默认）：按常规分段合成，提前准备下一份音频。连续收听：把较长段落拆成较小的句子组，提前准备更多音频，减少段间等待；可能增加请求和未收听内容的合成费用。下次朗读生效，导出不变。',
    onlinePrefetchNone: '按需 · 不预取',
    onlinePrefetchOne: '均衡 · 提前一份音频',
    audioExportLocationName: '音频导出保存位置',
    audioExportLocationDesc: '选择导出音频的保存位置。确认窗口会显示所选范围和预计库内路径。网页没有原文件目录，选择“与原笔记相同的目录”时会保存到库根目录。',
    audioExportLocationAttachment: 'Obsidian 附件目录（默认）',
    audioExportLocationNote: '与原笔记相同的目录',
    audioExportLocationCustom: '本库内的自定义目录',
    audioExportFolderName: '自定义音频目录',
    audioExportFolderDesc: '填写库内相对目录，例如“导出音频”。不允许绝对路径或返回上级目录的路径。',
    audioExportFolderPlaceholder: '导出音频',
    stripMarkdownName: '移除 Markdown 格式',
    stripMarkdownDesc: '合成前移除 frontmatter、链接、标题、嵌入内容和常见格式标记。',
    mathLanguageName: '数学公式朗读语言',
    mathLanguageDesc: '选择短 LaTeX 公式的朗读方式。所有模式都会跳过过长公式。',
    mathEnglish: '英语',
    mathChinese: '中文',
    mathSkip: '跳过公式',
    rememberPositionName: '记住朗读位置',
    rememberPositionDesc: '默认关闭。只为本地笔记、PDF 和 HTML 保存有限的续读信息，不保存完整正文。网页地址、正文和朗读位置不保存到历史中。',
    clearPositionsName: '清除已保存的朗读位置',
    clearPositionsDesc: '删除全部继续朗读锚点，不改变语音设置或 API 凭据。',
    clearPositionsButton: '清除位置',
    positionsClearedNotice: 'CozyCat Read Aloud：已清除保存的朗读位置。',
    cleanupName: '清理临时音频',
    cleanupDesc: '朗读后删除临时文本和音频，并在插件启动时清理过期文件。临时数据保存在 Obsidian 库外。',
    diagnosticName: '诊断日志',
    diagnosticDesc: '默认关闭。开启后只在系统临时目录保存有大小限制的失败元数据，不包含笔记名称或子进程输出。',
    clearTemporaryName: '清除临时数据',
    clearTemporaryDesc: '立即停止朗读，并删除本插件产生的临时文本、音频、旧缓存文件和诊断日志。',
    clearNowButton: '立即清除',
    restoreDefaultsName: '恢复默认设置',
    restoreDefaultsDesc: '把本页面的所有设置恢复为默认值并立即保存。',
    restoreDefaultsButton: '恢复默认值',
    settingsRestoredNotice: 'CozyCat Read Aloud：设置已恢复为默认值。',
    temporaryDataClearedNotice: 'CozyCat Read Aloud：临时文本、音频和诊断日志已清除。',
    feedbackName: '反馈与问题报告',
    feedbackDesc: '打开 GitHub Issues 报告问题、提出功能建议或查看现有反馈。请勿提交 API 密钥或私密笔记正文。',
    feedbackButton: '打开 GitHub Issues',
    feedbackTooltip: '在浏览器中打开反馈页面',
  },
};

const DEFAULT_SETTINGS = {
  openRouterContext: false,
  speechTermsEnabled: false,
  speechTerms: '',
  settingsLanguage: 'english',
  scriptPath: resolveDefaultScriptPath(),
  get speechEngine() { return systemSpeechAvailable() ? 'system-tts' : 'unconfigured'; },
  systemVoiceWindows: '',
  systemVoiceMac: '',
  audioExportLocation: 'obsidian-attachment',
  audioExportFolder: '',
  edgeTtsConsent: false,
  edgeTtsExecutable: DEFAULT_EDGE_TTS_EXECUTABLE,
  edgeTtsVoice: DEFAULT_EDGE_TTS_VOICE,
  azureSpeechCloud: 'public',
  azureSpeechConsent: false,
  azureSpeechCredentialSource: 'obsidian-secret',
  azureSpeechKeyPath: '',
  azureSpeechRegion: '',
  azureSpeechSecretName: '',
  azureSpeechVoice: DEFAULT_AZURE_SPEECH_VOICE,
  openRouterConsent: false,
  openRouterCredentialSource: 'obsidian-secret',
  openRouterKeyPath: '',
  openRouterModel: DEFAULT_OPENROUTER_TTS_MODEL,
  openRouterSecretName: '',
  openRouterVoice: DEFAULT_OPENROUTER_TTS_VOICE,
  speed: 1,
  stripMarkdown: true,
  cleanupCache: true,
  diagnosticLogging: false,
  mathReadingLanguage: DEFAULT_MATH_READING_LANGUAGE,
  chunkLimits: DEFAULT_CHUNK_LIMITS.join(','),
  onlineChunkLimits: DEFAULT_ONLINE_CHUNK_LIMITS.join(','),
  onlinePrefetchChunks: 1,
  continuousListening: false,
  rememberReadingPosition: false,
  readingPositions: {},
};

function normalizeLineBreaks(text) {
  return String(text || '').replace(/\r\n?/g, '\n');
}

function isPdfFile(file) {
  return Boolean(file && String(file.extension || '').toLowerCase() === 'pdf');
}

function getPdfFileIdentity(file) {
  return String(file && (file.path || file.name) || '');
}

function getFileMtime(file) {
  return Math.max(0, Math.floor(Number(file && file.stat && file.stat.mtime) || 0));
}

function getPdfPageInfoFromNode(node, root) {
  let element = node && node.nodeType === 1 ? node : node && node.parentElement;

  while (element) {
    const getAttribute = typeof element.getAttribute === 'function'
      ? (name) => element.getAttribute(name)
      : () => null;
    const pageNumberValue = getAttribute('data-page-number');
    const pageNumber = Number(pageNumberValue);
    if (pageNumberValue !== null && Number.isInteger(pageNumber) && pageNumber >= 1) {
      return { element, pageNumber };
    }

    const pageIndexValue = getAttribute('data-page-index');
    const pageIndex = Number(pageIndexValue);
    if (pageIndexValue !== null && Number.isInteger(pageIndex) && pageIndex >= 0) {
      return { element, pageNumber: pageIndex + 1 };
    }

    const identity = `${getAttribute('id') || ''} ${getAttribute('aria-label') || ''}`;
    const identityMatch = /(?:pageContainer|page[-_]|\bpage\s+)(\d+)\b/i.exec(identity);
    if (identityMatch) {
      return { element, pageNumber: Number(identityMatch[1]) };
    }

    if (element === root) {
      break;
    }
    element = element.parentElement;
  }

  return null;
}

function getPdfPageNumberFromNode(node, root) {
  const pageInfo = getPdfPageInfoFromNode(node, root);
  return pageInfo ? pageInfo.pageNumber : null;
}

function getFirstRangeRect(range) {
  if (!range) {
    return null;
  }
  try {
    if (typeof range.getClientRects === 'function') {
      const rects = range.getClientRects();
      if (rects && rects.length) {
        return rects[0];
      }
    }
    if (typeof range.getBoundingClientRect === 'function') {
      return range.getBoundingClientRect();
    }
  } catch (error) {
    return null;
  }
  return null;
}

function getPdfSelectionPosition(range, pageElement) {
  if (!range || !pageElement || typeof pageElement.getBoundingClientRect !== 'function') {
    return null;
  }
  let pageRect;
  try {
    pageRect = pageElement.getBoundingClientRect();
  } catch (error) {
    return null;
  }
  const pageLeft = Number(pageRect && pageRect.left);
  const pageTop = Number(pageRect && pageRect.top);
  const pageWidth = Number(pageRect && pageRect.width);
  const pageHeight = Number(pageRect && pageRect.height);
  if (![pageLeft, pageTop, pageWidth, pageHeight].every(Number.isFinite) || pageWidth <= 0 || pageHeight <= 0) {
    return null;
  }

  let selectionRect = null;
  if (typeof range.cloneRange === 'function') {
    try {
      const startRange = range.cloneRange();
      if (startRange && typeof startRange.collapse === 'function') {
        startRange.collapse(true);
        selectionRect = getFirstRangeRect(startRange);
      }
    } catch (error) {
      selectionRect = null;
    }
  }
  const isRectInsidePage = (rect) => {
    const left = Number(rect && rect.left);
    const top = Number(rect && rect.top);
    const width = Math.max(0, Number(rect && rect.width) || 0);
    const height = Math.max(0, Number(rect && rect.height) || 0);
    return Number.isFinite(left)
      && Number.isFinite(top)
      && (width > 0 || height > 0)
      && left >= pageLeft - 2
      && left <= pageLeft + pageWidth + 2
      && top >= pageTop - 2
      && top <= pageTop + pageHeight + 2;
  };
  if (!isRectInsidePage(selectionRect)) {
    selectionRect = getFirstRangeRect(range);
  }
  if (!isRectInsidePage(selectionRect)) {
    return null;
  }

  const selectionLeft = Number(selectionRect.left);
  const selectionTop = Number(selectionRect.top);
  const selectionHeight = Math.max(0, Number(selectionRect.height) || 0);
  const clampRatio = (value) => Math.max(0, Math.min(1, value));
  return {
    xRatio: clampRatio((selectionLeft - pageLeft) / pageWidth),
    yRatio: clampRatio((selectionTop + selectionHeight / 2 - pageTop) / pageHeight),
  };
}

function getPdfSelectionContext(selection, leaves, fallbackFile = null, capturedAt = Date.now()) {
  if (!selection || typeof selection.toString !== 'function' || typeof selection.getRangeAt !== 'function') {
    return null;
  }

  const selectedText = selection.toString().trim();
  if (!selectedText || Number(selection.rangeCount) < 1) {
    return null;
  }

  let range;
  try {
    range = selection.getRangeAt(0);
  } catch (error) {
    return null;
  }
  const startNode = range && range.startContainer;
  if (!startNode) {
    return null;
  }

  for (const leaf of Array.isArray(leaves) ? leaves : []) {
    const view = leaf && leaf.view;
    const root = view && (view.containerEl || view.contentEl);
    if (!root || typeof root.contains !== 'function' || !root.contains(startNode)) {
      continue;
    }

    const file = isPdfFile(view.file) ? view.file : fallbackFile;
    if (!isPdfFile(file)) {
      continue;
    }
    const pageInfo = getPdfPageInfoFromNode(startNode, root);
    if (!pageInfo) {
      continue;
    }
    const selectionPosition = getPdfSelectionPosition(range, pageInfo.element);
    const selectionLayout = capturePdfSelectionLayout(range, root, selectedText);

    return {
      capturedAt: Number(capturedAt) || Date.now(),
      filePath: getPdfFileIdentity(file),
      fileMtime: getFileMtime(file),
      pageNumber: pageInfo.pageNumber,
      selectedText,
      ...(selectionLayout ? { selectionLayout } : {}),
      ...(selectionPosition ? { selectionPosition } : {}),
    };
  }

  return null;
}

function normalizePdfSelectionText(text) {
  return normalizeLineBreaks(text)
    .normalize('NFKC')
    .replace(/\u00ad/g, '')
    .replace(/([A-Za-z])-\s+(?=[a-z])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function createNormalizedPdfLayoutMap(layout) {
  const sourceLines = layout && Array.isArray(layout.lines) ? layout.lines : [];
  const lines = [];
  let text = '';

  for (const sourceLine of sourceLines) {
    const lineText = normalizePdfSelectionText(sourceLine && sourceLine.text);
    if (!lineText) {
      continue;
    }
    let start = 0;
    if (text) {
      if (/[A-Za-z]-$/.test(text) && /^[a-z]/.test(lineText)) {
        text = text.slice(0, -1);
        start = text.length;
      } else {
        text += ' ';
        start = text.length;
      }
    }
    text += lineText;
    lines.push({
      ...sourceLine,
      normalizedEnd: text.length,
      normalizedStart: start,
    });
  }

  return { lines, text };
}

function getPdfSpatialLineAnchor(pageText, layout, selectionPosition) {
  const xRatio = Number(selectionPosition && selectionPosition.xRatio);
  const yRatio = Number(selectionPosition && selectionPosition.yRatio);
  const pageWidth = Number(layout && layout.pageWidth);
  const pageHeight = Number(layout && layout.pageHeight);
  if (
    ![xRatio, yRatio, pageWidth, pageHeight].every(Number.isFinite)
    || xRatio < 0
    || xRatio > 1
    || yRatio < 0
    || yRatio > 1
    || pageWidth <= 0
    || pageHeight <= 0
  ) {
    return null;
  }

  const mapped = createNormalizedPdfLayoutMap(layout);
  if (!mapped.lines.length || mapped.text !== pageText) {
    return null;
  }
  const targetX = xRatio * pageWidth;
  const targetY = (1 - yRatio) * pageHeight;
  let best = null;

  for (const line of mapped.lines) {
    const xMin = Number(line.xMin);
    const xMax = Number(line.xMax);
    const y = Number(line.y);
    if (![xMin, xMax, y].every(Number.isFinite)) {
      continue;
    }
    const horizontalDistance = targetX < xMin
      ? xMin - targetX
      : targetX > xMax
        ? targetX - xMax
        : 0;
    const verticalDistance = Math.abs(targetY - y);
    const score = verticalDistance + horizontalDistance * 0.4;
    if (!best || score < best.score) {
      best = { horizontalDistance, line, score, verticalDistance };
    }
  }

  if (
    !best
    || best.verticalDistance > Math.max(24, pageHeight * 0.04)
    || best.horizontalDistance > Math.max(30, pageWidth * 0.12)
  ) {
    return null;
  }
  return best.line.normalizedStart;
}

function findPdfSelectionMatchIndices(pageLower, candidateLower) {
  const indexes = [];
  let searchFrom = 0;
  while (candidateLower && searchFrom <= pageLower.length) {
    const index = pageLower.indexOf(candidateLower, searchFrom);
    if (index < 0) {
      break;
    }
    indexes.push(index);
    searchFrom = index + 1;
  }
  return indexes;
}

function slicePdfTextFromSelection(pageText, selectedText, options = {}) {
  const page = normalizePdfSelectionText(pageText);
  const selected = normalizePdfSelectionText(selectedText);
  const source = options.preserveSource ? pdfSelectionSourceMap(pageText) : null;
  const result = (matched, offset = 0) => {
    if (matched && options.sentenceStart) offset=pdfSentenceStart(page,offset,createNormalizedPdfLayoutMap(options.layout));
    return { matched, text: source?.text === page ? pageText.slice(source.offsets[offset] ?? pageText.length) : page.slice(offset) };
  };
  if (!page || !selected) {
    return result(false);
  }

  const spatialAnchor = getPdfSpatialLineAnchor(
    page,
    options.layout,
    options.selectionPosition
  );
  const minimumCandidateLength = spatialAnchor === null ? 8 : 2;
  const candidateLengths = [selected.length, 400, 240, 160, 100, 60, 30, 16, 8, 4, 2]
    .map((length) => Math.min(selected.length, length))
    .filter((length, index, values) => (
      length >= minimumCandidateLength && values.indexOf(length) === index
    ));
  const pageLower = page.toLocaleLowerCase();

  for (const length of candidateLengths) {
    const candidate = selected.slice(0, length);
    if (spatialAnchor === null) {
      let matchIndex = page.indexOf(candidate);
      if (matchIndex < 0) {
        matchIndex = pageLower.indexOf(candidate.toLocaleLowerCase());
      }
      if (matchIndex >= 0) {
        return result(true, matchIndex);
      }
      continue;
    }

    const matchIndices = findPdfSelectionMatchIndices(
      pageLower,
      candidate.toLocaleLowerCase()
    );
    if (!matchIndices.length) {
      continue;
    }
    const closestIndex = matchIndices.reduce((closest, current) => (
      Math.abs(current - spatialAnchor) < Math.abs(closest - spatialAnchor)
        ? current
        : closest
    ));
    if (Math.abs(closestIndex - spatialAnchor) <= Math.max(240, selected.length)) {
      return result(true, closestIndex);
    }
  }

  if (spatialAnchor !== null && !options.strictMatch) {
    return result(true, spatialAnchor);
  }
  return result(false);
}

function joinPdfPageText(pageTexts) {
  return (Array.isArray(pageTexts) ? pageTexts : [])
    .map((text) => normalizeLineBreaks(text).trim())
    .filter(Boolean)
    .join('\n\n');
}

function getPdfExtractionErrorMessage(error) {
  const message = messageFromError(error);
  if (/password/i.test(`${error && error.name ? error.name : ''} ${message}`)) {
    return 'This PDF is password-protected. Unlock it before reading.';
  }
  if (/invalidpdf|invalid pdf|malformed pdf/i.test(`${error && error.name ? error.name : ''} ${message}`)) {
    return 'This PDF is invalid or damaged and its text could not be extracted.';
  }
  return message;
}

function verbalizeNumericCitationsForSpeech(text) {
  return citations(text);
}

function sanitizeTextForSpeech(text, options = {}) {
  return speechText.sanitizeAcademicTextForSpeech(text,
    options.proseBrackets || options.readingProfile ? options : { ...options, proseBrackets: 'keep' });
}

function sanitizeLatexForSpeech(text, options = {}) {
  return speechText.sanitizeLatexForSpeech(text, academicOptions(options));
}

function stripLatexDelimiters(content) {
  let value = String(content || '').trim();

  value = value.replace(/^\$\$([\s\S]*?)\$\$$/, '$1');
  value = value.replace(/^\\\[([\s\S]*?)\\\]$/, '$1');
  value = value.replace(/^\\\(([\s\S]*?)\\\)$/, '$1');
  value = value.replace(/^\$([^$]*)\$$/, '$1');

  return value.trim();
}

function verbalizeShortLatex(content, mathReadingLanguage = DEFAULT_MATH_READING_LANGUAGE) {
  return mathSpeech(stripLatexDelimiters(content), { mathReadingLanguage });
}


function resolveDefaultScriptPath() {
  return '';
}

function normalizeVolume(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value)) : 1;
}

function normalizePlaybackRate(value) {
  const speed = Number(value);
  return Number.isFinite(speed) ? Math.min(3, Math.max(0.5, speed)) : 1;
}

function normalizeSpeed(value) {
  const speed = Number(value);

  if (!Number.isFinite(speed)) {
    return 1;
  }

  return Math.min(2, Math.max(0.5, speed));
}

function normalizeMathReadingLanguage(value) {
  const language = String(value || DEFAULT_MATH_READING_LANGUAGE).toLowerCase();
  return MATH_READING_LANGUAGES.includes(language) ? language : DEFAULT_MATH_READING_LANGUAGE;
}

function normalizeSettingsLanguage(value) {
  const language = String(value || DEFAULT_SETTINGS.settingsLanguage).toLowerCase();
  return SETTINGS_LANGUAGES.includes(language) ? language : DEFAULT_SETTINGS.settingsLanguage;
}

function firstSettingsLanguage() {
  let locale;
  try { locale = getLanguage?.(); } catch (_) { /* Older hosts may not expose this API. */ }
  const tag = String(locale || moment?.locale?.() || '').toLowerCase().split(/[-_]/)[0];
  const names = { zh:'chinese', de:'german', fr:'french', ru:'russian', ko:'korean',
    ja:'japanese', es:'spanish', it:'italian', pt:'portuguese' };
  return Object.prototype.hasOwnProperty.call(names, tag) ? names[tag] : 'english';
}

function systemSpeechAvailable() {
  return ['win32', 'darwin'].includes(os.platform());
}

function normalizeCredentialSource(value) {
  const source = String(value || 'obsidian-secret').trim().toLowerCase();
  return CREDENTIAL_SOURCES.includes(source) ? source : 'obsidian-secret';
}

function getSettingsUiText(language) {
  const normalized = normalizeSettingsLanguage(language);
  return SETTINGS_UI_TEXT[normalized] || Object.fromEntries(Object.entries(SETTINGS_UI_TEXT.english)
    .map(([key, value]) => [key, translateInterface(normalized, value)]));
}

function openGitHubIssues() {
  return openExternalUrl(GITHUB_ISSUES_URL);
}

function openAzureTtsPrivacyDocs() {
  return openExternalUrl(AZURE_TTS_PRIVACY_URL);
}

function getOpenRouterVoiceHelpLinks(modelId, language = 'english') {
  const model = normalizeOpenRouterModel(modelId);
  const modelPage = `https://openrouter.ai/${model.split('/').map(encodeURIComponent).join('/')}`;
  let voiceCatalog = 'https://openrouter.ai/api/v1/models?output_modalities=speech';
  if (model.startsWith('microsoft/mai-voice-')) {
    const locale = normalizeSettingsLanguage(language) === 'chinese' ? 'zh-cn' : 'en-us';
    voiceCatalog = `https://learn.microsoft.com/${locale}/azure/ai-services/speech-service/mai-voices`;
  } else if (model.startsWith('google/gemini-')) {
    voiceCatalog = 'https://ai.google.dev/gemini-api/docs/speech-generation#voice-options';
  } else if (model.startsWith('fish-audio/')) {
    voiceCatalog = 'https://fish.audio/discovery/';
  } else if (model === 'hexgrad/kokoro-82m') {
    voiceCatalog = modelPage;
  }
  return { modelPage, voiceCatalog };
}

function normalizeSpeechEngine(value) {
  const engine = String(value || DEFAULT_SETTINGS.speechEngine).toLowerCase();
  return SPEECH_ENGINES.includes(engine) ? engine : DEFAULT_SETTINGS.speechEngine;
}

function isOnlineSpeechEngine(value, settings) {
  return speechProvider(normalizeSpeechEngine(value), settings).online;
}

function normalizeOnlinePrefetchChunks(value) {
  const count = Math.floor(Number(value));
  return Number.isFinite(count)
    ? Math.min(MAX_ONLINE_PREFETCH_CHUNKS, Math.max(0, count))
    : DEFAULT_SETTINGS.onlinePrefetchChunks;
}

function getChunkLimitsForSpeechEngine(settings, speechEngine = normalizeSpeechEngine(settings && settings.speechEngine)) {
  if (isOnlineSpeechEngine(speechEngine)) {
    const limits = parseChunkLimits(settings && settings.onlineChunkLimits, DEFAULT_ONLINE_CHUNK_LIMITS);
    if (speechEngine === 'byok-tts') return limits.map(limit => Math.min(limit, getByokProfile(settings)?.chunkLimit || 800));
    const mimoLimit = Math.max(50, Math.min(2000, Math.floor(Number(settings && settings.mimoChunkLimit) || MIMO_MAX_CHUNK_CHARS)));
    return speechEngine === 'mimo-tts' ? limits.map(limit => Math.min(limit, mimoLimit)) : limits;
  }
  return parseChunkLimits(settings && settings.chunkLimits, DEFAULT_CHUNK_LIMITS);
}

function getSynthesisPrefetchCount(settings, speechEngine = normalizeSpeechEngine(settings && settings.speechEngine)) {
  return isOnlineSpeechEngine(speechEngine, settings)
    ? normalizeOnlinePrefetchChunks(settings && settings.onlinePrefetchChunks)
    : 1;
}

function normalizeEdgeTtsVoice(value) {
  const voice = String(value || '').trim();
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(voice) ? voice : DEFAULT_EDGE_TTS_VOICE;
}

function normalizeEdgeTtsExecutable(value) {
  const executable = String(value || '').trim();
  return executable || DEFAULT_EDGE_TTS_EXECUTABLE;
}

function normalizeAzureSpeechCloud(value) {
  const cloud = String(value || '').trim().toLowerCase();
  return AZURE_SPEECH_CLOUDS.includes(cloud) ? cloud : 'public';
}

function normalizeAzureSpeechRegion(value) {
  const region = String(value || '').trim().toLowerCase();
  return /^[a-z0-9]{2,32}$/.test(region) ? region : '';
}

function normalizeAzureSpeechVoice(value) {
  const voice = String(value || '').trim();
  return /^[a-z]{2,3}-[a-z]{2}-[a-z0-9][a-z0-9._:-]{1,190}$/i.test(voice)
    ? voice
    : DEFAULT_AZURE_SPEECH_VOICE;
}

function normalizeOpenRouterModel(value) {
  const model = String(value || '').trim();
  return /^[a-z0-9][a-z0-9._-]{0,79}\/[a-z0-9][a-z0-9._-]{1,149}(?::[a-z0-9._-]+)?$/i.test(model)
    ? model
    : DEFAULT_OPENROUTER_TTS_MODEL;
}

function normalizeOpenRouterVoice(value, model = DEFAULT_OPENROUTER_TTS_MODEL) {
  const voice = String(value || '').trim();
  return /^[a-z0-9][a-z0-9._:-]{0,199}$/i.test(voice) ? voice : getDefaultOpenRouterVoiceForModel(model);
}

function hasObsidianSecretStorage(app) {
  return Boolean(app && app.secretStorage && typeof app.secretStorage.getSecret === 'function');
}

function hasObsidianSecretStorageUi(app) {
  return hasObsidianSecretStorage(app) && typeof SecretComponent === 'function';
}

function getCredentialValueError(value, serviceLabel) {
  const secret = String(value || '').replace(/^\uFEFF/, '').trim();
  if (!secret) {
    return `${serviceLabel} secret is empty or unavailable.`;
  }
  if (/[\r\n]/.test(secret)) {
    return `${serviceLabel} secret must contain exactly one non-empty line.`;
  }
  return '';
}

function readObsidianSecretValue(secretNameValue, app, serviceLabel) {
  const secretName = String(secretNameValue || '').trim();
  if (!secretName) {
    throw new Error(`Select or create an Obsidian SecretStorage entry for ${serviceLabel}.`);
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(secretName)) {
    throw new Error(`${serviceLabel} secret name must use lowercase letters, numbers, and dashes.`);
  }
  if (!hasObsidianSecretStorage(app)) {
    throw new Error('Obsidian SecretStorage requires Obsidian 1.11.4 or later. Select the external key-file option on older versions.');
  }

  let value;
  try {
    value = app.secretStorage.getSecret(secretName);
  } catch (error) {
    throw new Error(`Could not read the ${serviceLabel} secret from Obsidian SecretStorage.`);
  }
  const valueError = getCredentialValueError(value, serviceLabel);
  if (valueError) {
    throw new Error(valueError);
  }
  return String(value).trim();
}

function getObsidianSecretConfigurationError(secretNameValue, app, serviceLabel) {
  try {
    readObsidianSecretValue(secretNameValue, app, serviceLabel);
    return '';
  } catch (error) {
    return error && error.message ? String(error.message) : `Could not read the ${serviceLabel} secret from Obsidian SecretStorage.`;
  }
}

function getSecretFileConfigurationError(keyPathValue, vaultBasePath, serviceLabel) {
  const keyPath = String(keyPathValue || '').trim();
  if (!keyPath || !path.isAbsolute(keyPath)) {
    return `Set an absolute ${serviceLabel} key file path in the plugin settings.`;
  }
  if (vaultBasePath && isInsideDirectory(keyPath, vaultBasePath)) {
    return `The ${serviceLabel} key file must be stored outside the Obsidian vault.`;
  }
  if (!fs.existsSync(keyPath)) {
    return `${serviceLabel} key file not found: ${keyPath}`;
  }

  return '';
}

function getRemoteCredentialConfigurationError({ credentialSource, secretName, keyPath }, vaultBasePath, app, serviceLabel) {
  if (normalizeCredentialSource(credentialSource) === 'obsidian-secret') {
    return getObsidianSecretConfigurationError(secretName, app, serviceLabel);
  }
  return getSecretFileConfigurationError(keyPath, vaultBasePath, serviceLabel);
}

function buildAzureSpeechEndpoint(settings = {}) {
  const cloud = String(settings.azureSpeechCloud || 'public').trim().toLowerCase();
  const region = normalizeAzureSpeechRegion(settings.azureSpeechRegion);
  if (!AZURE_SPEECH_CLOUDS.includes(cloud)) {
    throw new Error('Invalid Azure Speech cloud.');
  }
  if (!region) {
    throw new Error('Invalid Azure Speech region.');
  }
  const domain = cloud === 'china'
    ? 'tts.speech.azure.cn'
    : 'tts.speech.microsoft.com';
  return `https://${region}.${domain}/cognitiveservices/v1`;
}

const { escapeXml } = require('@laginae/note-reader-core/speech-safety');

function buildAzureSpeechSsml(text, settings = {}) {
  const voice = normalizeAzureSpeechVoice(settings.azureSpeechVoice);
  const locale = voice.split('-').slice(0, 2).join('-');
  const rate = formatEdgeTtsRate(settings.speed);
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${escapeXml(locale)}"><voice name="${escapeXml(voice)}"><prosody rate="${rate}">${escapeXml(text)}</prosody></voice></speak>`;
}

function getAzureSpeechConfigurationError(settings = {}, vaultBasePath = '', app = null) {
  const cloud = String(settings.azureSpeechCloud || 'public').trim().toLowerCase();
  if (!AZURE_SPEECH_CLOUDS.includes(cloud)) {
    return 'Select a valid Azure Speech cloud in the plugin settings.';
  }
  const region = String(settings.azureSpeechRegion || '').trim().toLowerCase();
  if (!region || normalizeAzureSpeechRegion(region) !== region) {
    return 'Set a valid Azure Speech region in the plugin settings.';
  }
  if (normalizeAzureSpeechVoice(settings.azureSpeechVoice) !== String(settings.azureSpeechVoice || '').trim()) {
    return 'Set a valid Azure Speech voice ID in the plugin settings.';
  }

  return getRemoteCredentialConfigurationError({
    credentialSource: settings.azureSpeechCredentialSource,
    secretName: settings.azureSpeechSecretName,
    keyPath: settings.azureSpeechKeyPath,
  }, vaultBasePath, app, 'Azure Speech');
}

function getOpenRouterConfigurationError(settings = {}, vaultBasePath = '', app = null) {
  if (normalizeOpenRouterModel(settings.openRouterModel) !== String(settings.openRouterModel || '').trim()) {
    return 'Set a valid OpenRouter TTS model ID in the plugin settings.';
  }
  if (normalizeOpenRouterVoice(settings.openRouterVoice, settings.openRouterModel) !== String(settings.openRouterVoice || '').trim()) {
    return 'Set a valid OpenRouter TTS voice ID in the plugin settings.';
  }

  return getRemoteCredentialConfigurationError({
    credentialSource: settings.openRouterCredentialSource,
    secretName: settings.openRouterSecretName,
    keyPath: settings.openRouterKeyPath,
  }, vaultBasePath, app, 'OpenRouter API');
}

function usesNormalSynthesisSpeed(settings = {}) {
  const engine = normalizeSpeechEngine(settings.speechEngine);
  return ['system-tts', 'byok-tts'].includes(engine)
    || (engine === 'openrouter-tts' && isElevenLabsModel(settings.openRouterModel));
}

function effectiveSynthesisSpeed(settings = {}) {
  return usesNormalSynthesisSpeed(settings) ? 1 : normalizeSpeed(settings.speed);
}

function buildOpenRouterTtsRequestBody(text, settings = {}, context = {}) {
  const model = normalizeOpenRouterModel(settings.openRouterModel);
  return JSON.stringify({
    model,
    input: String(text || ''),
    voice: normalizeOpenRouterVoice(settings.openRouterVoice, model),
    response_format: 'mp3',
    speed: isElevenLabsModel(settings.openRouterModel) ? 1 : normalizeSpeed(settings.speed),
    provider: {
      ...routerCatalog.routerPolicy(model,settings.strictSpeechRoutes),
      ...contextOptions(settings, context),
    },
  });
}

function getMicrosoftVoicePresets(language) {
  const lang = normalizeSettingsLanguage(language);
  return MICROSOFT_VOICE_PRESETS.map(([id, en, zh]) => [id, translateInterface(lang, en, zh)]);
}

function getEdgeTtsVoicePresets(language) {
  return getMicrosoftVoicePresets(language);
}

function getAzureSpeechVoicePresets(language) {
  return getMicrosoftVoicePresets(language);
}

function getOpenRouterTtsModels(language) {
  const normalizedLanguage = normalizeSettingsLanguage(language);
  const infoIndex = normalizedLanguage === 'chinese' ? 5 : 4;
  return OPENROUTER_TTS_MODELS.map((model) => [model[0], model[1], translateInterface(normalizedLanguage, model[2], model[3]), model[infoIndex]]);
}

function getDefaultOpenRouterVoiceForModel(modelId) {
  const selected = OPENROUTER_TTS_MODELS.find(([model]) => model === String(modelId || '').trim());
  return selected ? selected[1] : DEFAULT_OPENROUTER_TTS_VOICE;
}

function getOpenRouterTtsPresets(language) {
  const lang = normalizeSettingsLanguage(language);
  return OPENROUTER_TTS_PRESETS.map(([model, id, en, zh]) => [model, id, translateInterface(lang, en, zh)]);
}

function getOpenRouterTtsVoicePresets(modelId, language) {
  const selectedModel = String(modelId || '').trim();
  return getOpenRouterTtsPresets(language).filter(([model]) => model === selectedModel);
}

function hasEdgeTtsConsent(settings = {}) {
  return normalizeSpeechEngine(settings.speechEngine) !== 'edge-tts' || settings.edgeTtsConsent === true;
}

function hasAzureSpeechConsent(settings = {}) {
  return normalizeSpeechEngine(settings.speechEngine) !== 'azure-speech' || settings.azureSpeechConsent === true;
}

function hasOpenRouterConsent(settings = {}) {
  return normalizeSpeechEngine(settings.speechEngine) !== 'openrouter-tts' || settings.openRouterConsent === true;
}

function getPluginTempCacheDir(vaultBasePath, tempBasePath = os.tmpdir()) {
  const resolvedVaultPath = path.resolve(String(vaultBasePath || ''));
  const vaultKey = crypto.createHash('sha256').update(resolvedVaultPath).digest('hex').slice(0, 16);
  return path.join(tempBasePath, PLUGIN_ID, vaultKey);
}

function temporaryPrefix(session) {
  return `${Date.now()}-${crypto.randomBytes(8).toString('hex')}-${session.id}`;
}

async function ensureCacheDirectory(directory) {
  try {
    await fs.promises.mkdir(directory, { mode: 0o700 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const stat = await fs.promises.lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Unsafe audio cache directory.');
    if (os.platform() !== 'win32' && (stat.uid !== os.userInfo().uid || (stat.mode & 0o022))) {
      throw new Error('Audio cache must be owned by the current user and not writable by others.');
    }
  }
}

function isOwnedCacheFileName(fileName) {
  const name = String(fileName || '');
  return OWNED_CACHE_FILE_PATTERN.test(name) || name === 'diagnostic.log';
}

function createSafeRuntimeLogEvent(stage, settings = {}, timestamp = new Date().toISOString()) {
  if (stage !== 'failed') {
    return null;
  }

  return {
    time: timestamp,
    stage: 'failed',
    engine: getSpeechEngineLabel(settings),
  };
}

function formatEdgeTtsRate(speed) {
  const rate = Math.round((normalizeSpeed(speed) - 1) * 100);
  return `${rate >= 0 ? '+' : ''}${rate}%`;
}

function buildEdgeTtsArgs(inputPath, outputPath, settings = {}) {
  return [
    '--voice',
    normalizeEdgeTtsVoice(settings.edgeTtsVoice),
    `--rate=${formatEdgeTtsRate(settings.speed)}`,
    '--file',
    inputPath,
    '--write-media',
    outputPath,
  ];
}

function getSpeechEngineLabel(settings = {}) {
  const speechEngine = normalizeSpeechEngine(settings.speechEngine);
  if (speechEngine === 'system-tts') return settings.settingsLanguage === 'chinese' ? '系统本地语音' : 'System local speech';
  if (speechEngine === 'mimo-tts') return 'Xiaomi MiMo TTS';
  if (speechEngine === 'byok-tts') return 'BYOK TTS';
  if (speechEngine === 'edge-tts') {
    return 'Edge TTS';
  }
  if (speechEngine === 'azure-speech') {
    return 'Azure Speech';
  }
  if (speechEngine === 'openrouter-tts') {
    return 'OpenRouter TTS';
  }
  return 'CosyVoice';
}

function getSpeedPresets() {
  return QUICK_SPEEDS.slice();
}

function formatSpeedLabel(speed) {
  return `${normalizePlaybackRate(speed).toString()}x`;
}

const normalizePreferences = require('./settings-schema').createSettingsSchema({
  selectKnownSettings, firstSettingsLanguage, normalizeVolume, normalizeReadingHighlight,
  normalizePlaybackRate, normalizeSpeed, normalizeAudioExportFolder, normalizeAudioExportLocation, normalizeSpeechEngine,
  normalizeSystemVoice, normalizeEdgeTtsExecutable, normalizeEdgeTtsVoice, normalizeAzureSpeechCloud, normalizeAzureSpeechRegion,
  normalizeAzureSpeechVoice, normalizeCredentialSource, normalizeOpenRouterModel, normalizeOpenRouterVoice,
  normalizeSettingsLanguage, normalizeMathReadingLanguage, parseChunkLimits, DEFAULT_ONLINE_CHUNK_LIMITS,
  normalizeOnlinePrefetchChunks, normalizeReadingPositions, historyMode, normalizeCopilotSettings,
});

function selectKnownSettings(defaults, candidate) {
  const source = candidate && typeof candidate === 'object' ? candidate : {};
  return Object.fromEntries(Object.entries(defaults).map(([key, defaultValue]) => [
    key,
    Object.prototype.hasOwnProperty.call(source, key) ? source[key] : defaultValue,
  ]));
}

function createDefaultSettings() {
  return {
    ...MINI_DEFAULTS,
    readingContextMenu: true,
    readingFloatingToolbar: false,
    floatingPauseButton: false,
    floatingButtonStyle: 'standard',
    ...require('./cat-button').petSettings(),
    proseBrackets:'natural', strictSpeechRoutes:false,
    floatingStopButton: true,
    floatingSeekButtons: false,
    floatingSpeedButtons: false,
    floatingRightClickVolume: false,
    floatingExtra1:'', floatingExtra2:'', floatingExtra3:'', practicePreset:'',
    readingFloatingAction: 'selection',
    ...ACADEMIC_DEFAULTS,
    readingProfile: 'everyday',
    ...COPILOT_DEFAULTS,
    ...OCR_DEFAULTS,
    ...MIMO_DEFAULTS,
    ...BYOK_DEFAULTS,
    byokProfiles: [],
    ...APPEARANCE_DEFAULTS,
    readingHighlight: 'sentence',
    webReadingHighlight: true,
    webReadingFollow: false,
    readingFollow: false,
    pdfReadingFollow: false,
    pdfBookmarksOverwrite: false,
    pdfFootnoteMode: 'body',
    pdfSkipHeaders: true,
    pdfIncludeGlossary: false,
    playbackVolume: 1,
    playbackSpeed: 1,
    audioExportFolder: normalizeAudioExportFolder(DEFAULT_SETTINGS.audioExportFolder),
    audioExportLocation: normalizeAudioExportLocation(DEFAULT_SETTINGS.audioExportLocation),
    azureSpeechCloud: normalizeAzureSpeechCloud(DEFAULT_SETTINGS.azureSpeechCloud),
    azureSpeechConsent: DEFAULT_SETTINGS.azureSpeechConsent,
    azureSpeechCredentialSource: normalizeCredentialSource(DEFAULT_SETTINGS.azureSpeechCredentialSource),
    azureSpeechKeyPath: DEFAULT_SETTINGS.azureSpeechKeyPath,
    azureSpeechRegion: DEFAULT_SETTINGS.azureSpeechRegion,
    azureSpeechSecretName: DEFAULT_SETTINGS.azureSpeechSecretName,
    azureSpeechVoice: normalizeAzureSpeechVoice(DEFAULT_SETTINGS.azureSpeechVoice),
    cleanupCache: DEFAULT_SETTINGS.cleanupCache,
    persistentAudioCache: false,
    chunkLimits: parseChunkLimits(DEFAULT_SETTINGS.chunkLimits).join(','),
    onlineChunkLimits: parseChunkLimits(
      DEFAULT_SETTINGS.onlineChunkLimits,
      DEFAULT_ONLINE_CHUNK_LIMITS
    ).join(','),
    onlinePrefetchChunks: normalizeOnlinePrefetchChunks(DEFAULT_SETTINGS.onlinePrefetchChunks),
    continuousListening: DEFAULT_SETTINGS.continuousListening === true,
    bufferingHints: true,
    readingPositions: normalizeReadingPositions(DEFAULT_SETTINGS.readingPositions),
    readingHistoryMode: 'session',
    smartQuickStart: true,
    rapidQuickStart: false,
    resumeRewindSeconds: 0,
    naturalPauses: false,
    volumeLeveling: false,
    rememberReadingPosition: DEFAULT_SETTINGS.rememberReadingPosition,
    diagnosticLogging: DEFAULT_SETTINGS.diagnosticLogging,
    edgeTtsConsent: DEFAULT_SETTINGS.edgeTtsConsent,
    edgeTtsExecutable: normalizeEdgeTtsExecutable(DEFAULT_SETTINGS.edgeTtsExecutable),
    edgeTtsVoice: normalizeEdgeTtsVoice(DEFAULT_SETTINGS.edgeTtsVoice),
    mathReadingLanguage: normalizeMathReadingLanguage(DEFAULT_SETTINGS.mathReadingLanguage),
    openRouterConsent: DEFAULT_SETTINGS.openRouterConsent,
    openRouterContext: false,
    speechTermsEnabled: false,
    speechTerms: '',
    openRouterCredentialSource: normalizeCredentialSource(DEFAULT_SETTINGS.openRouterCredentialSource),
    openRouterKeyPath: DEFAULT_SETTINGS.openRouterKeyPath,
    openRouterModel: normalizeOpenRouterModel(DEFAULT_SETTINGS.openRouterModel),
    openRouterSecretName: DEFAULT_SETTINGS.openRouterSecretName,
    openRouterVoice: normalizeOpenRouterVoice(DEFAULT_SETTINGS.openRouterVoice),
    settingsLanguage: normalizeSettingsLanguage(DEFAULT_SETTINGS.settingsLanguage),
    scriptPath: resolveDefaultScriptPath(),
    speechEngine: normalizeSpeechEngine(DEFAULT_SETTINGS.speechEngine),
    systemVoiceWindows: normalizeSystemVoice(DEFAULT_SETTINGS.systemVoiceWindows),
    systemVoiceMac: normalizeSystemVoice(DEFAULT_SETTINGS.systemVoiceMac),
    speed: normalizeSpeed(DEFAULT_SETTINGS.speed),
    stripMarkdown: DEFAULT_SETTINGS.stripMarkdown,
  };
}

function createReaderState(overrides = {}) {
  return normalizeReaderState({
    canPause: false,
    canNextChunk: false,
    canPreviousChunk: false,
    canSeek: false,
    canStop: false,
    currentChunk: 0,
    currentText: '',
    error: '',
    isPaused: false,
    label: 'CozyCat Read Aloud idle',
    phase: 'idle',
    progress: 0,
    source: '',
    status: 'idle',
    totalChunks: 0,
    ...overrides,
  });
}

function normalizeReaderState(state) {
  const totalChunks = Math.max(0, Math.floor(Number(state.totalChunks) || 0));
  const currentChunk = Math.max(0, Math.min(totalChunks || Number.MAX_SAFE_INTEGER, Math.floor(Number(state.currentChunk) || 0)));

  return {
    canPause: Boolean(state.canPause),
    canNextChunk: Boolean(state.canNextChunk),
    canPreviousChunk: Boolean(state.canPreviousChunk),
    canSeek: Boolean(state.canSeek),
    canStop: Boolean(state.canStop),
    currentChunk,
    currentText: String(state.currentText || ''),
    error: String(state.error || ''),
    isPaused: Boolean(state.isPaused),
    ...(state.phase === 'extracting PDF' && state.pdfPage > 0 && state.pdfPages > 0
      ? { pdfPage: Number(state.pdfPage), pdfPages: Number(state.pdfPages) } : {}),
    label: String(state.label || 'CozyCat Read Aloud idle'),
    phase: String(state.phase || 'idle'),
    preparationStatus: String(state.preparationStatus || ''),
    progress: clampProgress(state.progress),
    source: String(state.source || ''),
    status: String(state.status || 'idle'),
    totalChunks,
  };
}

function calculateCurrentChunkSeekTime({ progress, currentChunk, totalChunks, duration }) {
  const total = Math.max(0, Math.floor(Number(totalChunks) || 0));
  const chunk = Math.max(0, Math.floor(Number(currentChunk) || 0));
  const seconds = Number(duration);

  if (!total || !chunk || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }

  const chunkStart = (chunk - 1) / total;
  const chunkEnd = chunk / total;
  const clampedProgress = Math.min(chunkEnd, Math.max(chunkStart, clampProgress(progress)));
  const localProgress = (clampedProgress - chunkStart) / (chunkEnd - chunkStart);

  return Math.round(seconds * localProgress * 1000) / 1000;
}

function getTextFromPositionToEnd(lines, position) {
  const sourceLines = Array.isArray(lines) ? lines.map((line) => String(line || '')) : [];
  const line = Math.max(0, Math.min(sourceLines.length - 1, Math.floor(Number(position && position.line) || 0)));
  const ch = Math.max(0, Math.floor(Number(position && position.ch) || 0));

  if (!sourceLines.length) {
    return '';
  }

  const firstLine = sourceLines[line] || '';
  return [firstLine.slice(ch), ...sourceLines.slice(line + 1)].join('\n').trim();
}

function clampProgress(value) {
  const progress = Number(value);

  if (!Number.isFinite(progress)) {
    return 0;
  }

  return Math.min(1, Math.max(0, progress));
}

function formatProgressLabel(state) {
  const currentChunk = Math.max(0, Math.floor(Number(state.currentChunk) || 0));
  const totalChunks = Math.max(0, Math.floor(Number(state.totalChunks) || 0));
  return `${currentChunk} / ${totalChunks}`;
}

function isInteractiveKeyboardTarget(target) {
  if (!target || !target.tagName) {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  if (typeof target.closest === 'function' && target.closest('.cm-editor, .markdown-source-view, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="listbox"], [role="menu"], [role="slider"], [role="spinbutton"]')) {
    return true;
  }

  const tagName = String(target.tagName).toLowerCase();
  if (tagName === 'textarea' || tagName === 'select') {
    return true;
  }

  if (tagName !== 'input') {
    return false;
  }

  const type = String(
    target.type ||
      (target.attributes && target.attributes.type) ||
      'text'
  ).toLowerCase();
  return !['button', 'reset', 'submit'].includes(type);
}

function getChunkNavigationState(currentChunk, totalChunks) {
  const total = Math.max(0, Math.floor(Number(totalChunks) || 0));
  const current = Math.max(0, Math.min(total || Number.MAX_SAFE_INTEGER, Math.floor(Number(currentChunk) || 0)));

  return {
    canNextChunk: Boolean(current && current < total),
    canPreviousChunk: current > 1,
  };
}

function previewText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 320);
}


function focusElementWithoutScroll(element) {
  if (!element || typeof element.focus !== 'function') {
    return;
  }

  try {
    element.focus({ preventScroll: true });
  } catch (error) {
    element.focus();
  }
}

function toVaultRelativePath(basePath, filePath) {
  const relative = path.relative(path.resolve(basePath), path.resolve(filePath));

  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return null;
  }

  return relative.split(path.sep).join('/');
}

function getAudioUrlForFile(adapter, basePath, filePath) {
  const vaultPath = toVaultRelativePath(basePath, filePath);

  if (vaultPath && adapter && typeof adapter.getResourcePath === 'function') {
    return adapter.getResourcePath(vaultPath);
  }

  return pathToFileURL(filePath).href;
}

function getAudioMimeType(filePath) {
  return path.extname(String(filePath || '')).toLowerCase() === '.wav'
    ? 'audio/wav'
    : 'audio/mpeg';
}

function createBlobAudioSource(audioBytes, filePath, runtime = globalThis) {
  if (!audioBytes || typeof audioBytes.length !== 'number' || audioBytes.length === 0) {
    return null;
  }

  const BlobConstructor = runtime && runtime.Blob;
  const urlApi = runtime && runtime.URL;
  if (typeof BlobConstructor !== 'function'
    || !urlApi
    || typeof urlApi.createObjectURL !== 'function'
    || typeof urlApi.revokeObjectURL !== 'function') {
    return null;
  }

  try {
    const mimeType = getAudioMimeType(filePath);
    const objectUrl = urlApi.createObjectURL(new BlobConstructor([audioBytes], { type: mimeType }));
    if (!objectUrl) {
      return null;
    }

    let released = false;
    return {
      mimeType,
      url: String(objectUrl),
      release() {
        if (released) {
          return;
        }
        released = true;
        try {
          urlApi.revokeObjectURL(objectUrl);
        } catch (error) {
          console.warn(`[${PLUGIN_ID}] Could not release temporary audio URL`, error);
        }
      },
    };
  } catch (error) {
    return null;
  }
}

function describeMediaError(mediaError) {
  const code = Number(mediaError && mediaError.code) || 0;
  const descriptions = {
    1: 'playback was aborted',
    2: 'the audio source could not be loaded',
    3: 'the audio could not be decoded',
    4: 'the audio source or format is unsupported',
  };
  return code ? ` (media error ${code}: ${descriptions[code] || 'unknown media failure'})` : '';
}

function wrapperError(language) {
  return language === 'chinese'
    ? '无法运行本地 CosyVoice。请检查可信 .ps1 脚本的绝对路径、运行环境和系统执行策略。'
    : 'Local CosyVoice failed. Check the trusted .ps1 path, runtime and system execution policy.';
}

function isMarkdownFile(file) {
  return Boolean(file && String(file.extension || '').toLowerCase() === 'md');
}

function getAudioExportExtension(speechEngine, settings = {}) {
  return speechProvider(normalizeSpeechEngine(speechEngine), settings).extension || 'mp3';
}

function normalizeAudioExportScope(value) {
  const normalized = String(value || '').trim();
  return AUDIO_EXPORT_SCOPES.includes(normalized) ? normalized : 'entire';
}

function normalizeAudioExportLocation(value) {
  const normalized = String(value || '').trim();
  return AUDIO_EXPORT_LOCATIONS.includes(normalized)
    ? normalized
    : 'obsidian-attachment';
}

function normalizeVaultRelativeAudioPath(value) {
  const source = String(value || '');
  if (source.includes('\0')) {
    return '';
  }
  const normalized = source
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/\/$/, '');
  const segments = normalized.split('/');
  if (
    !normalized
    || normalized.startsWith('/')
    || /^[A-Za-z]:/.test(normalized)
    || segments.some((segment) => segment.trim() === '.' || segment.trim() === '..')
  ) {
    return '';
  }
  return normalized;
}

function normalizeAudioExportFolder(value) {
  return normalizeVaultRelativeAudioPath(value);
}

function getAvailableVaultAudioPath(vault, requestedPath) {
  const normalizedPath = normalizeVaultRelativeAudioPath(requestedPath);
  if (!normalizedPath) {
    throw new Error('The audio export path must stay inside the current Obsidian vault.');
  }
  if (!vault || typeof vault.getAbstractFileByPath !== 'function') {
    return normalizedPath;
  }

  const extension = path.posix.extname(normalizedPath);
  const stem = extension ? normalizedPath.slice(0, -extension.length) : normalizedPath;
  for (let suffix = 0; suffix < 10000; suffix += 1) {
    const candidate = `${stem}${suffix ? ` ${suffix}` : ''}${extension}`;
    if (!vault.getAbstractFileByPath(candidate)) {
      return candidate;
    }
  }
  throw new Error('Could not choose a non-conflicting name for the exported audio.');
}

function selectMarkdownAudioExportText(documentText, selectionText, selectionStart, scopeValue, stripSyntax = false) {
  const scope = normalizeAudioExportScope(scopeValue);
  const original = normalizeLineBreaks(documentText);
  const masked = require('./markdown-syntax').maskMarkdownNonSpeech(original, { preserveCode: !stripSyntax });
  if (scope === 'selection') {
    if (Number.isInteger(selectionStart?.line) && Number.isInteger(selectionStart?.ch)) {
      const lines = original.split('\n');
      const offset = lines.slice(0, selectionStart.line).reduce((n, line) => n + line.length + 1, 0) + selectionStart.ch;
      const selected = normalizeLineBreaks(selectionText);
      if (original.slice(offset, offset + selected.length) === selected) return masked.slice(offset, offset + selected.length).trim();
    }
    return masked === original ? String(selectionText || '').trim()
      : require('./markdown-syntax').maskMarkdownRange(normalizeLineBreaks(selectionText), original, undefined, { preserveCode: !stripSyntax }).trim();
  }
  if (scope === 'from-selection') {
    return getTextFromPositionToEnd(
      masked.split('\n'),
      selectionStart
    ).trim();
  }
  return (!stripSyntax && masked === original ? String(documentText || '') : masked).trim();
}

function createAudioExportSummary(options = {}) {
  return {
    chunkCount: Math.max(0, Math.floor(Number(options.chunkCount) || 0)),
    documentKind: ['pdf', 'html', 'web'].includes(options.documentKind) ? options.documentKind : 'markdown',
    engineLabel: String(options.engineLabel || 'Speech engine'),
    fileName: String(options.fileName || options.noteName || 'document'),
    insertAfterExport: options.insertAfterExport === true,
    isOnline: options.speechEngine === 'byok-tts' && options.localServer === true ? false : isOnlineSpeechEngine(options.speechEngine),
    ...(options.localServer === true ? { localServer:true } : {}),
    noteName: String(options.fileName || options.noteName || 'document'),
    scope: normalizeAudioExportScope(options.scope),
    speechEngine: normalizeSpeechEngine(options.speechEngine),
    targetPath: String(options.targetPath || '').trim(),
    textLength: Math.max(0, Math.floor(Number(options.textLength) || 0)),
  };
}

function getAudioExportScopeLabel(languageValue, scopeValue) {
  const useChinese = normalizeSettingsLanguage(languageValue) === 'chinese';
  const scope = normalizeAudioExportScope(scopeValue);
  const labels = useChinese
    ? {
      entire: '全部内容',
      selection: '仅选中内容',
      'from-selection': '从选中位置到末尾',
    }
    : {
      entire: 'Entire document',
      selection: 'Selected text only',
      'from-selection': 'From selection to end',
    };
  return translateInterface(languageValue, labels[scope]);
}

function getAudioExportScopeUiText(languageValue, context = {}) {
  const useChinese = normalizeSettingsLanguage(languageValue) === 'chinese';
  const isPdf = context.documentKind === 'pdf';
  const isHtml = context.documentKind === 'html';
  const isWeb = context.documentKind === 'web';
  const hasSelection = context.hasSelection === true;
  if (useChinese) {
    return {
      cancel: '取消',
      continue: '继续',
      description: isPdf
        ? '选择要从当前文本型 PDF 导出的内容范围。下一步会先在本地解析并计算准确分段，再要求确认。'
        : isWeb ? '选择当前网页的导出范围；只处理已加载的正文。下一步会显示准确字符数、分段数和保存位置并要求确认。'
        : isHtml ? '选择要从当前 HTML 文件导出的正文范围。下一步会在本地提取文字、计算准确分段并要求确认。'
          : '选择要从当前 Markdown 笔记导出的内容范围。下一步会计算准确分段并要求确认。',
      entire: '全部内容',
      fileLabel: isPdf ? 'PDF' : isHtml ? 'HTML' : isWeb ? '网页' : '笔记',
      fromSelection: '从选中位置到末尾',
      noSelection: '当前文件没有可用选区。请先选中文字，再使用后两种范围。',
      scopeLabel: '导出范围',
      selection: '仅选中内容',
      selectionAvailable: hasSelection,
      title: '选择音频导出范围',
    };
  }
  return translateFields(languageValue, {
    cancel: 'Cancel',
    continue: 'Continue',
    description: isPdf
      ? 'Choose what to export from the current text-based PDF. The plugin will parse locally, calculate exact segments, and then ask for confirmation.'
      : isWeb ? 'Choose what to export from the loaded web page. Review the readable character count, segments and save path before synthesis.'
      : isHtml ? 'Choose what to export from the current HTML file. Readable text is extracted locally before the estimate and confirmation.'
        : 'Choose what to export from the current Markdown note. The plugin will calculate exact segments and then ask for confirmation.',
    entire: 'Entire document',
    fileLabel: isPdf ? 'PDF' : isHtml ? 'HTML' : isWeb ? 'Web page' : 'Note',
    fromSelection: 'From selection to end',
    noSelection: 'There is no usable selection in the current file. Select text first to use the other two scopes.',
    scopeLabel: 'Export scope',
    selection: 'Selected text only',
    selectionAvailable: hasSelection,
    title: 'Choose audio export scope',
  });
}

function getAudioExportUiText(languageValue, summaryValue) {
  const summary = createAudioExportSummary(summaryValue);
  const useChinese = normalizeSettingsLanguage(languageValue) === 'chinese';
  const numberFormatter = new Intl.NumberFormat(useChinese ? 'zh-CN' : 'en-US');
  if (useChinese) {
    return {
      acknowledge: summary.isOnline
        ? '我了解：上述范围内的可朗读文本将分段发送给所选在线语音服务，并可能消耗 API 额度或产生费用。'
        : '我了解：插件将为上述范围执行本地语音合成，过程可能需要较长时间。',
      cancel: '取消',
      characterLabel: '可朗读字符数',
      confirm: summary.insertAfterExport ? '导出并插入' : '导出音频',
      description: summary.insertAfterExport
        ? '全部分段成功后，音频会保存到下方位置并插入原笔记。'
        : '全部分段成功后，音频会保存到下方位置。',
      engineLabel: '语音引擎',
      fileLabel: summary.documentKind === 'pdf' ? 'PDF' : summary.documentKind === 'html' ? 'HTML' : summary.documentKind === 'web' ? '网页' : '笔记',
      locationLabel: '预计保存位置',
      quotaWarning: summary.isOnline
        ? `将发送 ${numberFormatter.format(summary.textLength)} 个字符，计划按 ${numberFormatter.format(summary.chunkCount)} 个分段顺序合成；临时失败可能触发有限重试，因此实际网络尝试次数可能更高。不会为播放连续性额外预合成。实际额度或费用由服务商和模型决定。`
        : `将执行 ${numberFormatter.format(summary.chunkCount)} 个本地合成分段；不会调用在线 API。`,
      requestLabel: summary.isOnline ? '预计在线请求' : '合成分段',
      scopeLabel: '导出范围',
      scopeValue: getAudioExportScopeLabel('chinese', summary.scope),
      title: '确认导出音频？',
    };
  }
  return translateFields(languageValue, {
    acknowledge: summary.isOnline
      ? 'I understand that readable text in the selected scope will be sent in chunks to the selected online speech service and may use API quota or incur charges.'
      : 'I understand that the selected scope will be synthesized locally and may take a long time.',
    cancel: 'Cancel',
    characterLabel: 'Readable characters',
    confirm: summary.insertAfterExport ? 'Export and insert' : 'Export audio',
    description: summary.insertAfterExport
      ? 'After every segment succeeds, the audio will be saved at the location below and embedded in the original note.'
      : 'After every segment succeeds, the audio will be saved at the location below.',
    engineLabel: 'Speech engine',
    fileLabel: summary.documentKind === 'pdf' ? 'PDF' : summary.documentKind === 'html' ? 'HTML' : summary.documentKind === 'web' ? 'Web page' : 'Note',
    locationLabel: 'Planned save location',
    quotaWarning: summary.isOnline
      ? '{characters} characters will be sent in {segments} planned sequential segments. Temporary failures may trigger bounded retries, so the network attempt count can be higher. No playback-continuity chunks are prefetched. Actual quota or cost depends on the provider and model.'
      : '{segments} local synthesis segments will run. No online API is used.',
    requestLabel: summary.isOnline ? 'Estimated online requests' : 'Synthesis segments',
    scopeLabel: 'Export scope',
    scopeValue: getAudioExportScopeLabel('english', summary.scope),
    title: 'Confirm audio export?',
  }, { characters: numberFormatter.format(summary.textLength), segments: numberFormatter.format(summary.chunkCount) });
}

class AudioExportScopeModal extends Modal {
  constructor(app, language, context) {
    super(app);
    this.language = language;
    this.context = context || {};
    this.settled = false;
    this.resultPromise = new Promise((resolve) => {
      this.resolveResult = resolve;
    });
  }

  finish(result) {
    if (this.settled) {
      return;
    }
    this.settled = true;
    this.resolveResult(result ? normalizeAudioExportScope(result) : null);
    this.close();
  }

  openAndWait() {
    this.open();
    return this.resultPromise;
  }

  onOpen() {
    const ui = getAudioExportScopeUiText(this.language, this.context);
    this.titleEl.setText(ui.title);
    this.contentEl.empty();
    this.contentEl.addClass('note-reader-cosyvoice-export-modal');
    this.contentEl.createEl('p', { text: ui.description });

    const fileSummary = this.contentEl.createEl('dl', { cls: 'note-reader-cosyvoice-export-summary' });
    fileSummary.createEl('dt', { text: ui.fileLabel });
    fileSummary.createEl('dd', { text: String(this.context.fileName || 'document') });

    const scopeRow = this.contentEl.createEl('label', { cls: 'note-reader-cosyvoice-export-scope' });
    scopeRow.createSpan({ text: ui.scopeLabel });
    const select = scopeRow.createEl('select', { attr: { 'aria-label': ui.scopeLabel } });
    const addOption = (value, label, disabled = false) => {
      const option = select.createEl('option', { attr: { value }, text: label });
      option.disabled = disabled;
    };
    addOption('entire', ui.entire);
    addOption('selection', ui.selection, !ui.selectionAvailable);
    addOption('from-selection', ui.fromSelection, !ui.selectionAvailable);
    select.value = 'entire';

    if (!ui.selectionAvailable) {
      this.contentEl.createDiv({ cls: 'note-reader-cosyvoice-export-hint', text: ui.noSelection });
    }

    const actions = this.contentEl.createDiv({ cls: 'note-reader-cosyvoice-export-actions' });
    const cancelButton = actions.createEl('button', { text: ui.cancel });
    const continueButton = actions.createEl('button', { cls: 'mod-cta', text: ui.continue });
    cancelButton.addEventListener('click', () => this.finish(null));
    continueButton.addEventListener('click', () => this.finish(select.value));
  }

  onClose() {
    this.contentEl.empty();
    if (!this.settled) {
      this.settled = true;
      this.resolveResult(null);
    }
  }
}

class AudioExportConfirmModal extends Modal {
  constructor(app, language, summary) {
    super(app);
    this.language = language;
    this.summary = createAudioExportSummary(summary);
    this.settled = false;
    this.resultPromise = new Promise((resolve) => {
      this.resolveResult = resolve;
    });
  }

  finish(result) {
    if (this.settled) {
      return;
    }
    this.settled = true;
    this.resolveResult(Boolean(result));
    this.close();
  }

  openAndWait() {
    this.open();
    return this.resultPromise;
  }

  onOpen() {
    const ui = getAudioExportUiText(this.language, this.summary);
    this.titleEl.setText(ui.title);
    this.contentEl.empty();
    this.contentEl.addClass('note-reader-cosyvoice-export-modal');
    this.contentEl.createEl('p', { text: ui.description });

    const summaryEl = this.contentEl.createEl('dl', { cls: 'note-reader-cosyvoice-export-summary' });
    const addSummaryRow = (label, value) => {
      summaryEl.createEl('dt', { text: label });
      summaryEl.createEl('dd', { text: String(value) });
    };
    addSummaryRow(ui.fileLabel, this.summary.fileName);
    addSummaryRow(ui.scopeLabel, ui.scopeValue);
    addSummaryRow(ui.engineLabel, this.summary.engineLabel);
    addSummaryRow(ui.locationLabel, this.summary.targetPath);
    addSummaryRow(ui.characterLabel, new Intl.NumberFormat().format(this.summary.textLength));
    addSummaryRow(ui.requestLabel, new Intl.NumberFormat().format(this.summary.chunkCount));
    this.contentEl.createDiv({
      cls: 'note-reader-cosyvoice-export-warning',
      text: ui.quotaWarning,
    });

    const acknowledgement = this.contentEl.createEl('label', {
      cls: 'note-reader-cosyvoice-export-acknowledgement',
    });
    const checkbox = acknowledgement.createEl('input', {
      attr: { type: 'checkbox' },
    });
    acknowledgement.createSpan({ text: ui.acknowledge });

    const actions = this.contentEl.createDiv({ cls: 'note-reader-cosyvoice-export-actions' });
    const cancelButton = actions.createEl('button', { text: ui.cancel });
    const confirmButton = actions.createEl('button', {
      cls: 'mod-cta',
      text: ui.confirm,
    });
    confirmButton.disabled = true;
    checkbox.addEventListener('change', () => {
      confirmButton.disabled = !checkbox.checked;
    });
    cancelButton.addEventListener('click', () => this.finish(false));
    confirmButton.addEventListener('click', () => {
      if (checkbox.checked) {
        this.finish(true);
      }
    });
  }

  onClose() {
    this.contentEl.empty();
    if (!this.settled) {
      this.settled = true;
      this.resolveResult(false);
    }
  }
}

class CosyVoiceReaderPlugin extends Plugin {
  async onload() {
    const startupStarted = performance.now();
    this.systemSpeechUnloaded = false;
    this.systemSpeechWorker = createSystemSpeechWorker();
    this.systemVoicesReady = false;
    this.systemVoices = [];
    this.sequence = 0;
    this.activeSession = null;
    this.currentAudio = null;
    this.mediaControls = new DesktopMediaControls(this);
    this.sleepTimer = withPlaybackLevels(desktopSleepTimer(this));
    this.currentProcess = null;
    this.currentRequests = new Set();
    this.lastMarkdownView = null;
    this.lastReadableFile = null;
    this.lastReadableSource = 'file';
    this.lastWebPageView = null;
    this.webPageObservers = new Map();
    this.webPageStates = new WeakMap();
    this.webReaderRange = null;
    this.webActionSequence = 0;
    this.lastPdfSelection = null;
    this.lastHtmlSelection = null;
    this.htmlSelectionObservers = new Map();
    this.htmlSelectionTimers = new Set();
    this.register(() => this.clearHtmlSelectionObservers());
    this.register(() => this.clearWebPageObservers());
    this.pendingAudioMerge = null;
    this.pauseRequested = false;
    this.readerState = createReaderState();
    this.readerViews = new Set();
    this.documentViews = new Set();
    this.documentModel = null;
    this.documentSequence = 0;
    this.vaultBasePath = null;
    this.cacheDir = null;
    this.legacyCacheDir = null;
    this.legacyLogPath = null;
    this.logPath = null;
    this.statusBar = this.addStatusBarItem();

    this.onPreferenceConflict = message => new Notice(message, 9000);
    await this.loadSettings();
    registerOcr(this);
    require('./pronunciation').registerPronunciation(this, Modal, Notice);
    startDeviceCacheMaintenance(this);
    registerReadingMenu(this, snapshot => this.runUserAction('Read context', () => this.startReading(
      snapshot.text, snapshot.file.basename || snapshot.file.name, {
        file: snapshot.file, sourceKind: 'markdown', sourceText: snapshot.sourceText,
        sourceOffset: snapshot.start, skipReadingPosition: snapshot.selection, selectionOnly:snapshot.selection,
      })), message => new Notice(message));
    registerPdfReadingMenu(this, Menu, getPdfSelectionContext, snapshot =>
      this.runUserAction('Read PDF context', () => this.readPdfMenuSnapshot(snapshot)), message => new Notice(message));
    await this.ensureCacheDir();

    this.registerView(VIEW_TYPE, (leaf) => new CosyVoiceReaderView(leaf, this));
    this.registerView(DOCUMENT_VIEW_TYPE, leaf => new AccessibleReaderView(leaf, this));
    registerDockedOutline(this);
    this.nativeToolbars = new NativeToolbarManager(this);
    installMiniOutline(this);
    this.pdfHighlights = new PdfReadingHighlights(this);
    this.htmlHighlights = new HtmlReadingHighlights(this);
    this.register(() => this.htmlHighlights?.destroy());
    this.register(() => { this.nativeToolbars?.destroy(); this.pdfHighlights?.destroy(); });
    this.registerEvent(this.app.workspace.on('layout-change', () => { this.nativeToolbars.sync(); this.viewObservation?.sync(); }));
    this.registerEvent(this.app.workspace.on('file-open', () => {
      this.nativeToolbars.sync();
      for (const panel of this.readerViews) panel.render(true);
      this.viewObservation?.sync();
      this.runUserAction('Save reading position', () => this.saveSessionReadingPosition(this.activeSession));
    }));
    this.registerEvent(this.app.workspace.on('editor-change', (editor, view) => {
      this.nativeToolbars.invalidate(editor);
      for (const panel of this.readerViews) panel.scheduleOutlineRefresh(view?.file);
    }));
    if (this.app.metadataCache?.on) this.registerEvent(this.app.metadataCache.on('changed', file => {
      this.nativeToolbars.changed(file);
      for (const panel of this.readerViews) panel.scheduleOutlineRefresh(file);
    }));
    if (this.app.vault?.on) this.registerEvent(this.app.vault.on('modify', file => {
      for (const panel of this.readerViews) panel.scheduleOutlineRefresh(file);
    }));
    this.app.workspace.onLayoutReady?.(() => { if (!this.systemSpeechUnloaded) this.nativeToolbars.sync(); });
    if (typeof this.registerEditorExtension === 'function' && typeof this.registerMarkdownPostProcessor === 'function') {
      this.noteHighlights = installNoteHighlights(this);
      this.register(() => this.noteHighlights?.dispose());
    }
    installReadingRefresh(this);
    this.lastMarkdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
    const initiallyActiveFile = typeof this.app.workspace.getActiveFile === 'function'
      ? this.app.workspace.getActiveFile()
      : null;
    if (isMarkdownFile(initiallyActiveFile) || isPdfFile(initiallyActiveFile) || isHtmlFile(initiallyActiveFile)) {
      this.lastReadableFile = initiallyActiveFile;
    }
    this.getCurrentWebPageView();
    this.registerEvent(
      this.app.workspace.on('active-leaf-change', () => {
        const activeView = require('./workspace-focus').workspaceFocus(this.app.workspace).view;
        if (activeView?.getViewType?.() === DOCUMENT_VIEW_TYPE) {
          this.lastDocumentView = activeView; this.lastReadableSource = 'document';
        }
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (view && view.editor) {
          this.lastMarkdownView = view;
        }
        const file = typeof this.app.workspace.getActiveFile === 'function'
          ? this.app.workspace.getActiveFile()
          : null;
        if (activeView?.getViewType?.() !== DOCUMENT_VIEW_TYPE && (isMarkdownFile(file) || isPdfFile(file) || isHtmlFile(file))) {
          this.lastReadableFile = file;
          this.lastReadableSource = 'file';
        }
        this.getCurrentWebPageView();
        this.viewObservation?.sync();
        this.renderReaderViews();
      })
    );
    require('./selection-windows').installSelectionWindows(this);
    if (typeof window !== 'undefined' && typeof this.registerInterval === 'function') {
      this.viewObservation = createViewObservation({
        hasViews: () => this.getHtmlReaderLeaves().length > 0 || this.getWebPageLeaves().length > 0,
        observe: () => { this.observeHtmlSelections(); this.observeWebPages(); this.dockedOutline?.observeHtml(); },
        setTimer: callback => window.setInterval(callback, 750),
        clearTimer: timer => window.clearInterval(timer),
      });
      this.register(() => this.viewObservation.dispose());
      this.viewObservation.sync();
    }

    this.addRibbonIcon('volume-2', 'Open voice reader controls', () => {
      void this.runUserAction('Open voice reader', () => this.openPreferredReader());
    });
    this.register(() => clearAppearance(this));
    this.register(() => { this.pdfOutlineModal?.close(); this.pdfOutlineCache?.clear(); this.pdfPagePreviewModal?.close(); });
    this.register(() => this.copilotChatModal?.close());
    const addCommand = require('./command-language').localizedCommands(this, translateInterface);
    addCommand('朗读已保存的 Copilot 聊天', {
      id: 'read-copilot-chat', name: 'Read saved Copilot chat',
      callback: () => this.openCopilotChat(),
    });
    addCommand('复制播放等待时间统计', {
      id: 'copy-playback-timings', name: 'Copy playback waiting-time summary',
      callback: () => void this.runUserAction('Copy playback timings', async () => {
        await navigator.clipboard.writeText(JSON.stringify(this.playbackTimings?.snapshot() || {}, null, 2));
        new Notice(translateInterface(this.settings.settingsLanguage, 'Local timing summary copied (no text or keys).', '已复制本地等待统计（不含正文或密钥）。'));
      }),
    });

    addCommand('重试当前朗读段', {
      id: 'retry-waiting-audio-part', name: 'Retry current audio part',
      checkCallback: checking => {
        const ticket = this.activeSession?.readingWait?.view()?.ticket;
        if (!ticket) return false;
        if (!checking) this.confirmReadingRetry(ticket);
        return true;
      },
    });
    addCommand('跟读模式', { id:'shadowing', name:'Shadowing',
      callback: () => this.openPractice() });
    addCommand('重听本句或当前小段', {
      id: 'replay-current-sentence', name: 'Replay sentence or current audio part',
      checkCallback: checking => {
        if (!this.replayTarget()) return false;
        return checking || this.replayReading();
      },
    });
    addCommand('重听上一句', {
      id: 'replay-previous-sentence', name: 'Replay previous sentence',
      checkCallback: checking => {
        if (!this.replayTarget(true)) return false;
        return checking || this.replayReading(true);
      },
    });
    addCommand('预览 PDF 本页朗读文本', {
      id: 'preview-pdf-page-speech', name: 'Preview the current PDF page for reading',
      checkCallback: checking => {
        const view = require('./workspace-focus').workspaceFocus(this.app.workspace).view;
        if (!isPdfFile(view?.file) || !require('./pdf-page-preview').pdfPagePreviewRequest(view)) return false;
        if (!checking) this.openPdfPagePreview(view);
        return true;
      },
    });
    addCommand('预览 PDF 选区朗读文本', {
      id:'preview-pdf-selection-speech',
      name:'Preview selected PDF text',
      checkCallback:checking=>{
        const view = require('./workspace-focus').workspaceFocus(this.app.workspace).view;
        if (!isPdfFile(view?.file)) return false;
        if (!checking) this.openPdfPagePreview(view,true);
        return true;
      },
    });
    addCommand('PDF 大纲与书签', {
      id: 'pdf-outline-bookmarks', name: 'PDF outline and bookmarks',
      checkCallback: checking => {
        const file = this.getCurrentReadableFile();
        if (!isPdfFile(file)) return false;
        if (!checking) this.openPdfOutline(file);
        return true;
      },
    });

    addCommand('打开朗读控制面板', {
      id: 'open-control-panel',
      name: 'Open voice reader controls',
      callback: () => {
        void this.activateControlView();
      },
    });

    addCommand('朗读当前笔记、PDF、HTML 或网页', {
      id: 'read-current-note',
      name: 'Read current note, PDF, HTML or web page aloud',
      callback: () => {
        void this.runUserAction('Read file', () => this.readCurrentNote());
      },
    });

    addCommand('切换专注朗读或讲述人正文', {
      id: 'open-reading-text',
      name: 'Toggle focus reading / Narrator document',
      callback: () => void this.runUserAction('Reading view', () => this.toggleDocumentView()),
    });
    addCommand('切换当前笔记、PDF、HTML 或网页的朗读工具栏', {
      id: 'toggle-reading-toolbar', name: 'Toggle reading toolbar in current note, PDF, HTML or web page',
      callback: () => void this.runUserAction('Reading toolbar', () => this.toggleReadingToolbar()),
    });

    addCommand('导出当前笔记、PDF、HTML 或网页的音频', {
      id: 'export-current-note-audio',
      name: 'Export audio from current note, PDF, HTML or web page',
      checkCallback: (checking) => {
        if (!this.canExportCurrentFile()) {
          return false;
        }
        if (!checking) {
          void this.runUserAction('Export audio', () => this.exportCurrentFileAudio({ insertAfterExport: false }));
        }
        return true;
      },
    });

    addCommand('导出音频并插入当前笔记', {
      id: 'export-current-note-audio-and-insert',
      name: 'Export audio from the current note and insert it',
      checkCallback: (checking) => {
        if (!this.canInsertAudioExportIntoCurrentNote()) {
          return false;
        }
        if (!checking) {
          void this.runUserAction('Export and insert audio', () => this.exportCurrentFileAudio({ insertAfterExport: true }));
        }
        return true;
      },
    });

    addCommand('仅重试待完成的导出音频合并', {
      id: 'retry-audio-export-merge',
      name: 'Retry pending audio export merge only',
      checkCallback: (checking) => {
        if (!this.hasPendingAudioMerge()) {
          return false;
        }
        if (!checking) {
          void this.runUserAction('Retry merge only', () => this.retryPendingAudioMerge());
        }
        return true;
      },
    });

    addCommand('续读当前笔记、PDF 或 HTML', {
      id: 'resume-current-file',
      name: 'Resume reading current note, PDF or HTML',
      checkCallback: (checking) => {
        if (!this.canResumeCurrentFile()) {
          return false;
        }
        if (!checking) {
          void this.runUserAction('Resume reading', () => this.resumeCurrentFile());
        }
        return true;
      },
    });

    addCommand('朗读当前 PDF', {
      id: 'read-current-pdf',
      name: 'Read current PDF aloud',
      checkCallback: (checking) => {
        const file = typeof this.app.workspace.getActiveFile === 'function'
          ? this.app.workspace.getActiveFile()
          : null;
        if (!isPdfFile(file)) {
          return false;
        }
        if (!checking) {
          void this.readCurrentPdf(file);
        }
        return true;
      },
    });

    addCommand('从选区开始朗读当前 PDF', {
      id: 'read-current-pdf-from-selection',
      name: 'Read current PDF from selection aloud',
      checkCallback: (checking) => {
        const file = typeof this.app.workspace.getActiveFile === 'function'
          ? this.app.workspace.getActiveFile()
          : null;
        if (!isPdfFile(file)) {
          return false;
        }
        if (!checking) {
          void this.readCurrentPdfFromSelection(file);
        }
        return true;
      },
    });

    addCommand('朗读选中文字', {
      id: 'read-selection',
      name: 'Read selection aloud',
      icon: 'volume-2',
      callback: () => {
        void this.runUserAction('Read selection', () => this.readSelection());
      },
    });

    addCommand('从选区开始朗读', {
      id: 'read-from-selection',
      name: 'Read from selection aloud',
      icon: 'list-start',
      callback: () => {
        void this.runUserAction('Read from selection', () => this.readFromSelection());
      },
    });

    addCommand('睡眠定时', sleepTimerCommand(this));
    addCommand('暂停或继续朗读', {
      id: 'pause-or-resume',
      name: 'Pause or resume voice reading',
      callback: () => {
        void this.pauseOrResume();
      },
    });

    addCommand('后退 5 秒', {
      id: 'seek-backward-5-seconds',
      name: 'Seek backward 5 seconds',
      checkCallback: (checking) => {
        if (!this.readerState.canSeek) {
          return false;
        }
        if (!checking) {
          this.seekCurrentAudioBySeconds(-KEYBOARD_SEEK_SECONDS);
        }
        return true;
      },
    });

    addCommand('前进 5 秒', {
      id: 'seek-forward-5-seconds',
      name: 'Seek forward 5 seconds',
      checkCallback: (checking) => {
        if (!this.readerState.canSeek) {
          return false;
        }
        if (!checking) {
          this.seekCurrentAudioBySeconds(KEYBOARD_SEEK_SECONDS);
        }
        return true;
      },
    });

    addCommand('上一朗读段', {
      id: 'previous-reading-chunk',
      name: 'Move to previous reading chunk',
      checkCallback: (checking) => {
        if (!this.readerState.canPreviousChunk) {
          return false;
        }
        if (!checking) {
          this.jumpToAdjacentChunk(-1);
        }
        return true;
      },
    });

    addCommand('下一朗读段', {
      id: 'next-reading-chunk',
      name: 'Move to next reading chunk',
      checkCallback: (checking) => {
        if (!this.readerState.canNextChunk) {
          return false;
        }
        if (!checking) {
          this.jumpToAdjacentChunk(1);
        }
        return true;
      },
    });

    addCommand('停止朗读', {
      id: 'stop-reading',
      name: 'Stop voice reading',
      callback: () => {
        void this.stopReading();
      },
    });

    this.readerSettingsTab = new CosyVoiceReaderSettingTab(this.app, this);
    this.addSettingTab(this.readerSettingsTab);
    this.register(() => {
      void this.stopReading({ silent: true });
    });

    this.updateStatus('CozyCat Read Aloud idle');
    this.startupTiming = { activationMs: performance.now() - startupStarted };
    if (this.firstInstallation && systemSpeechAvailable()) this.app.workspace.onLayoutReady?.(() => {
      if (!this.systemSpeechUnloaded && this.settings.speechEngine === 'system-tts') void this.loadSystemSpeechVoices().catch(() => {});
    });
  }

  async onunload() {
    this.activeSession?.mimoAligner?.dispose();
    this.sleepTimer?.cancel();
    this.mediaControls?.dispose();
    this.hidePlaybackRateNotice();
    this.ocrModal?.close();
    this.bufferingHint?.stop();
    this.systemSpeechUnloaded = true;
    const speechWorkerClosed = this.systemSpeechWorker?.dispose();
    this.htmlHighlights?.destroy();
    this.nativeToolbars?.destroy(); this.pdfHighlights?.destroy();
    this.noteHighlights?.dispose();
    this.documentSequence = (this.documentSequence || 0) + 1;
    await Promise.resolve(this.documentExtraction?.pdfLoadingTask?.destroy?.()).catch(() => {});
    this.documentExtraction = null;
    this.documentModel = null;
    this.documentViews?.clear();
    this.systemVoiceController?.abort();
    await speechWorkerClosed;
    this.webActionSequence = (this.webActionSequence || 0) + 1;
    this.clearWebPageObservers();
    this.lastWebPageView = null;
    this.webReaderRange = null;
    this.clearHtmlSelectionObservers();
    for (const timer of this.htmlSelectionTimers || []) clearTimeout(timer);
    if (this.htmlSelectionTimers) this.htmlSelectionTimers.clear();
    this.lastHtmlSelection = null;
    await this.stopReading({ silent: true });
    if (this.settings && this.settings.cleanupCache) {
      await this.discardPendingAudioMerge({ silent: true });
    }
  }

  async loadSettings() {
    const defaults = createDefaultSettings();
    const savedSettings = await loadInitialPreferences(this);
    const source = savedSettings && typeof savedSettings === 'object' ? savedSettings : {};
    this.firstInstallation = Object.keys(source).length === 0;
    const removedObsoleteSettings = Object.keys(source).some(
      (key) => !Object.prototype.hasOwnProperty.call(defaults, key)
    );
    const missingKnownSettings = Object.keys(defaults).some(
      (key) => key !== 'readingProfile' && !['mimoLocalAlignment','volumeLeveling','floatingButtonStyle','proseBrackets','strictSpeechRoutes','catSize','catMotion','catSleep','catDrag'].includes(key) && !Object.prototype.hasOwnProperty.call(source, key)
    );
    this.settings = normalizePreferences(source, defaults, true);
    if (!this.firstInstallation && (removedObsoleteSettings || missingKnownSettings
      || (this.settings.readingHistoryMode !== 'persistent' && Object.keys(source.readingPositions || {}).length))) {
      await savePreferences(this, settingsForStorage(this.settings));
    }
  }

  syncMimoAlignment() {
    const active = this.activeSession;
    if (!active) return;
    const mimo = require('./mimo-alignment');
    if (!mimo.enabled(this, active)) {
      if (active.mimoAligner || this.currentAudio?.localSentences || this.currentAudio?.localStarted) {
        mimo.closeAlignment(active, this.currentAudio);
        this.renderDocumentViews();
      }
      return;
    }
    this.currentAudio?.noteReaderAlign?.();
  }

  async saveSettings() {
    const active = this.activeSession;
    if ((active?.mimoAligner || this.currentAudio?.localSentences || this.currentAudio?.localStarted)
      && !require('./mimo-alignment').enabled(this, active)) {
      require('./mimo-alignment').closeAlignment(active, this.currentAudio);
      this.renderDocumentViews();
    }
    if (active?.speechEngine && !active.stopped && !active.accessRevoked && active.synthesisSettings) {
      try { assertSpeechPermission(active, this.settings); }
      catch {
        active.accessRevoked = true;
        await this.stopReading({ silent: true, deferCleanup: true });
      }
    }
    this.settings = normalizePreferences(this.settings, createDefaultSettings());
    if (this.activeSession === active) this.syncMimoAlignment();
    const clip = this.currentAudio;
    if (active && clip?.untimedCache && clip.noteReaderSessionId === active.id &&
        this.isActive(active) && requestWordTiming(active,this.settings) && !active.untimedCacheNoticeShown) {
      const index = clip.noteReaderChunkIndex, part = clip.noteReaderPartIndex ?? 0;
      const source = active.audioParts?.[index]?.[part];
      if (source) this.notifyUntimedCacheHit(active, active.synthesisSettings || this.settings,
        source, active.audioSpeechParts?.[index]?.[part] ?? source);
    }
    applyAppearance(this);
    this.miniOutline?.sync();
    await savePreferences(this, settingsForStorage(this.settings));
    this.readerSettingsTab?.refreshOverview?.();
  }

  async resetSettingsToDefaults(page = 'all') {
    const cached = this.settings.persistentAudioCache;
    this.settings = resetPageSettings(this.settings, createDefaultSettings(), page);
    if (['engine', 'all'].includes(page) && this.activeSession?.speechEngine === 'byok-tts') await this.stopReading({ silent: true });
    if (this.currentAudio) {
      applyPlaybackVolume(this.currentAudio, this.settings.playbackVolume, this.sleepTimer,
        this.settings.volumeLeveling ? undefined : 1);
      this.currentAudio.playbackRate = this.settings.playbackSpeed;
      this.currentAudio.defaultPlaybackRate = this.settings.playbackSpeed;
    }
    await this.saveSettings();
    if (cached && !this.settings.persistentAudioCache) await deviceCacheFor(this).clear();
    this.renderReaderViews();
  }

  toolbarVoiceName() {
    const s = this.settings;
    if (s.speechEngine === 'system-tts') return this.systemVoices?.find(v=>v.id===s[getSystemVoiceKey()])?.name;
    if (s.speechEngine === 'mimo-tts') return s.mimoVoice;
    if (s.speechEngine === 'openrouter-tts') return s.openRouterVoice;
    if (s.speechEngine === 'edge-tts') return s.edgeTtsVoice;
    if (s.speechEngine === 'azure-speech') return s.azureSpeechVoice;
  }

  openPractice() {
    if (this.activeSession && !this.activeSession.practice) return;
    showPractice(this, () => this.activeSession?.practice, () => this.renderReaderViews(), Modal, ObsidianSetting);
  }

  practiceStep(delta) {
    const s=this.activeSession, p=s?.practice;
    if (!p?.sentences || !this.currentAudio || s.seekTarget || Number.isInteger(s.requestedChunkIndex)) return null;
    const cue=p.binding?.adjacent(delta);
    if (cue) return {time:cue.time};
    const other=adjacentSpeechPart(s,s.currentChunkIndex,s.currentPartIndex || 0,delta);
    if (!other) return null;
    const key=other.index+':'+other.part;
    if ((p.cacheOnly || delta<0) && s.preparationPool?.state(key)!=='ready') return null;
    return {...other,time:delta<0 ? s.lastSentenceTimes?.get(key) || 0 : 0};
  }

  practiceAction(id,owner) {
    const s=this.activeSession;
    if (!owner || owner!==s?.practice || owner.mode==='off') return;
    if (id==='toggle') return this.pauseOrResume();
    if (id==='exit') { owner.configure({mode:'off'}); this.renderReaderViews(); return; }
    if (id==='skip') return owner.skipGap();
    const target=this.practiceStep(id==='prev'?-1:1);
    if (!target) return;
    if (target.index===undefined) return this.seekCurrentAudioToTime(target.time);
    s.requestedChunkIndex=target.index;
    s.requestedPartIndex=target.part;
    s.seekTarget=null;
    s.pendingJump=target;
    this.notifySessionNavigation(s);
    this.currentAudio?.noteReaderCancel?.();
  }

  practiceStatus() {
    return practiceLabel(this.activeSession ? this.activeSession.practice : this.nextPractice, this.settings.settingsLanguage === 'chinese');
  }

  async openVoiceMenu(anchor) {
    const lang = this.settings.settingsLanguage, t = (en,zh) => translateInterface(lang,en,zh);
    const engine = this.settings.speechEngine, model = this.settings.openRouterModel;
    const current = () => anchor.isConnected && this.settings.speechEngine === engine
      && (engine !== 'openrouter-tts' || this.settings.openRouterModel === model)
      && !this.activeSession?.settingsPreview && !['voice-preview','audio-export'].includes(this.activeSession?.kind);
    if (!current()) return;
    let choices = [], key;
    if (engine === 'system-tts') {
      key = getSystemVoiceKey();
      try {
        const voices = await this.loadSystemSpeechVoices(!!this.systemVoicesError);
        choices = [['', t('System default','系统默认')], ...voices.map(v=>[v.id,v.name])];
      } catch { /* The engine settings offer a refresh and platform-specific help. */ }
    } else if (engine === 'mimo-tts') {
      key = 'mimoVoice';
      choices = MIMO_VOICES.map(([id,en,zh])=>[id,id+' · '+t(en,zh)]);
    } else if (engine === 'openrouter-tts') {
      key = 'openRouterVoice';
      choices = getOpenRouterTtsVoicePresets(model,lang).map(([,id,label])=>[id,label]);
    } else if (engine === 'edge-tts' || engine === 'azure-speech') {
      key = engine === 'edge-tts' ? 'edgeTtsVoice' : 'azureSpeechVoice';
      choices = getMicrosoftVoicePresets(lang);
    }
    if (!current()) return;
    const menu = new Menu();
    for (const [id,label] of choices) {
      menu.addItem(item=>item.setTitle(label).setChecked(this.settings[key] === id)
        .onClick(()=>this.runUserAction('Choose voice', async () => {
          if (!current() || this.settings[key] === id) return;
          const previous = this.settings[key], session = this.activeSession;
          this.settings[key] = id;
          try { await this.saveSettings(); }
          catch (error) {
            if (this.settings[key] === id) this.settings[key] = previous;
            throw error;
          }
          if (this.settings[key] !== id || this.settings.speechEngine !== engine) return;
          if (session && session === this.activeSession && session.speechEngine === engine && session.synthesisSettings
            && (engine !== 'openrouter-tts' || session.synthesisSettings.openRouterModel === model)) {
            // In-flight work keeps its own snapshot; queued parts use the new voice without resending text.
            session.synthesisSettings = { ...session.synthesisSettings, [key]:id };
            if (engine === 'system-tts') session.systemVoice = id;
            new Notice(t('New synthesis will use this voice. Buffered audio is unchanged.',
              '新合成的音频将使用所选音色，已缓冲的音频保持不变。'), 4000);
          } else if (this.activeSession) new Notice(t('Voice saved for the next reading.', '新音色将在下次朗读时使用。'),4000);
          this.renderReaderViews();
        })));
    }
    if (choices.length) menu.addSeparator();
    // BYOK consent is per profile, including the voice. Never change it from this menu.
    menu.addItem(item=>item.setTitle(t('Voice settings','音色设置')).setIcon('settings').onClick(()=>{
      if (!current() || !this.readerSettingsTab || !this.app.setting?.openTabById) return;
      this.readerSettingsTab.settingsPage = 'engine';
      this.app.setting.open();
      this.app.setting.openTabById(this.manifest.id);
      this.readerSettingsTab.display();
    }));
    const rect = anchor.getBoundingClientRect();
    menu.showAtPosition({ x:rect.left, y:rect.bottom });
  }

  async setSpeechSpeed(speed) {
    if (!this.settings) {
      this.settings = createDefaultSettings();
    }

    this.settings.speed = normalizeSpeed(speed);
    await this.saveSettings();
    this.renderReaderViews();
    return this.settings.speed;
  }

  async setPlaybackSpeed(value, options = {}) {
    if (!this.settings) this.settings = createDefaultSettings();
    this.settings.playbackSpeed = normalizePlaybackRate(value);
    if (this.currentAudio) {
      this.currentAudio.preservesPitch = true;
      this.currentAudio.defaultPlaybackRate = this.settings.playbackSpeed;
      this.currentAudio.playbackRate = this.settings.playbackSpeed;
    }
    this.activeSession?.prepareAvailableChunks?.();
    this.renderReaderViews();
    if (options.announce) this.showPlaybackRateNotice(this.settings.playbackSpeed);
    await this.saveSettings();
  }

  showPlaybackRateNotice(value) {
    const speed = normalizePlaybackRate(value);
    const message = this.settings?.settingsLanguage === 'chinese' ? `播放倍速：${speed}x` : `Playback speed: ${speed}x`;
    this.showPlaybackControlNotice(message);
  }

  showPlaybackVolumeNotice(value) {
    const volume = Math.round(normalizeVolume(value) * 100);
    this.showPlaybackControlNotice(this.settings?.settingsLanguage === 'chinese' ? `音量：${volume}%` : `Volume: ${volume}%`);
  }

  showPlaybackControlNotice(message) {
    if (this.playbackRateNotice) this.playbackRateNotice.setMessage(message);
    else this.playbackRateNotice = new Notice(message, 0);
    clearTimeout(this.playbackRateNoticeTimer);
    this.playbackRateNoticeTimer = setTimeout(() => this.hidePlaybackRateNotice(), 1400);
  }

  hidePlaybackRateNotice() {
    clearTimeout(this.playbackRateNoticeTimer); this.playbackRateNoticeTimer = null;
    this.playbackRateNotice?.hide(); this.playbackRateNotice = null;
  }

  setPlaybackVolume(value) {
    if (!this.settings) this.settings = createDefaultSettings();
    this.settings.playbackVolume = normalizeVolume(value);
    if (this.currentAudio) applyPlaybackVolume(this.currentAudio, this.settings.playbackVolume, this.sleepTimer);
    return this.settings.playbackVolume;
  }

  async ensureCacheDir() {
    const adapter = this.app.vault.adapter;

    if (!adapter || typeof adapter.getBasePath !== 'function') {
      throw new Error('CozyCat Read Aloud requires the desktop FileSystemAdapter.');
    }

    this.vaultBasePath = adapter.getBasePath();
    this.legacyCacheDir = path.join(this.vaultBasePath, '.obsidian', 'plugins', PLUGIN_ID, 'cache');
    this.legacyLogPath = path.join(this.vaultBasePath, '.obsidian', 'plugins', PLUGIN_ID, 'last-error.log');
    this.cacheDir = getPluginTempCacheDir(this.vaultBasePath);
    this.logPath = path.join(this.cacheDir, 'diagnostic.log');
    // Never create or clean files through a redirected cache root or vault subdirectory.
    await ensureCacheDirectory(path.dirname(this.cacheDir));
    await ensureCacheDirectory(this.cacheDir);

    if (this.settings.cleanupCache) {
      // Playback awaits this job before creating files; registration need not wait for disk cleanup.
      this.startupCleanup = this.cleanupStaleTemporaryData().catch(() => {
        console.warn('[note-reader-cosyvoice] Temporary audio cleanup could not complete.');
      });
    }
  }

  async cleanupOwnedFilesInDirectory(directoryPath) {
    if (!directoryPath) {
      return;
    }

    let entries;
    try {
      if (!(await fs.promises.lstat(directoryPath)).isDirectory()) return;
      entries = await fs.promises.readdir(directoryPath, { withFileTypes: true });
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        return;
      }
      throw error;
    }

    for (const entry of entries) {
      if (!entry.isFile() || !isOwnedCacheFileName(entry.name)) {
        continue;
      }

      try {
        await fs.promises.unlink(path.join(directoryPath, entry.name));
      } catch (error) {
        if (!error || error.code !== 'ENOENT') {
          console.warn(`[${PLUGIN_ID}] Could not remove stale temporary file`, entry.name, error);
        }
      }
    }
  }

  async removeLegacyRuntimeLog() {
    if (!this.legacyLogPath) {
      return;
    }

    try {
      await fs.promises.unlink(this.legacyLogPath);
    } catch (error) {
      if (!error || error.code !== 'ENOENT') {
        console.warn(`[${PLUGIN_ID}] Could not remove legacy runtime log`, error);
      }
    }
  }

  async cleanupStaleTemporaryData() {
    await this.cleanupOwnedFilesInDirectory(this.cacheDir);
    if (this.legacyCacheDir) {
      const parent = await fs.promises.lstat(path.dirname(this.legacyCacheDir)).catch(() => null);
      if (!parent?.isDirectory()) return;
      await this.removeLegacyRuntimeLog();
      const legacy = await fs.promises.lstat(this.legacyCacheDir).catch(() => null);
      if (!legacy?.isDirectory()) return;
      await this.cleanupOwnedFilesInDirectory(this.legacyCacheDir);
      try {
        await fs.promises.rmdir(this.legacyCacheDir);
      } catch (error) {
        if (!error || !['ENOENT', 'ENOTEMPTY'].includes(error.code)) {
          console.warn(`[${PLUGIN_ID}] Could not remove empty legacy cache directory`, error);
        }
      }
    }
  }

  async clearTemporaryData() {
    await this.stopReading({ silent: true });
    await this.discardPendingAudioSynthesis();
    this.pdfOutlineModal?.close();
    this.pdfOutlineCache?.clear();
    this.pendingAudioMerge = null;
    await this.cleanupStaleTemporaryData();
    new Notice(getSettingsUiText(this.settings.settingsLanguage).temporaryDataClearedNotice);
  }

  async activateControlView() {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];

    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(false);
      if (!leaf) {
        new Notice('CozyCat Read Aloud: unable to open reader controls.');
        return null;
      }
      await leaf.setViewState({
        type: VIEW_TYPE,
        active: true,
      });
    }

    this.app.workspace.revealLeaf(leaf);
    return leaf;
  }

  registerReaderView(view) {
    this.readerViews.add(view);
    view.render();
  }

  unregisterReaderView(view) {
    this.readerViews.delete(view);
  }

  renderStatusBar(model) {
    if (this.statusBar && this.readerState) {
      if (model && this.statusBar.ownerDocument) {
        if (!this.waitStatusEl) { this.statusBar.setText(''); this.lastStatusBarLabel = null; }
        this.waitStatusEl = renderReadingWait(this,this.statusBar,this.waitStatusEl,model,setIcon,true);
        return;
      }
      if (this.waitStatusEl) { this.waitStatusEl.remove(); this.waitStatusEl=null; }
      const label = playbackStatusText(this.readerState, this.settings?.settingsLanguage, this.activeSession?.kind === 'audio-export');
      if (label !== this.lastStatusBarLabel) { this.statusBar.setText(label); this.lastStatusBarLabel = label; }
    }
  }

  refreshWaitControls() {
    const model = this.activeSession?.readingWait?.view() || null;
    this.renderStatusBar(model);
    for (const v of this.readerViews || []) v.updateReadingWait?.(model);
    for (const v of this.nativeToolbars?.toolbars?.values() || []) v.updateReadingWait?.(model);
    this.miniOutline?.updateReadingWait(model);
  }

  confirmReadingRetry(ticket) {
    const wait = this.activeSession?.readingWait;
    if (!ticket) return false;
    if (wait?.view()?.ticket !== ticket) { this.refreshWaitControls(); return false; }
    const t = (en,zh)=>translateInterface(this.settings.settingsLanguage,en,zh);
    new SettingsConfirmModal(this,t('Retry current audio part?','重试当前朗读段？'),
      t('This closes the current connection, discards any data already received, and requests only this audio part again. A retry may not be faster. A paid service may charge for both requests.',
        '将关闭当前连接，放弃已收到的数据，只重新请求当前这份音频。重试不一定更快；若使用收费接口，两次请求都可能计费。'),()=>{
        if (!wait.retry(ticket)) new Notice(t('This request is no longer waiting; nothing was resent.','当前请求已结束或发生变化，没有重新发送。'));
      },'Retry current audio part').open();
    return true;
  }

  renderReaderViews(playbackOnly = false) {
    this.renderStatusBar(this.activeSession?.readingWait?.view());
    this.dockedOutline?.update();
    this.miniOutline?.update();
    this.nativeToolbars?.render();
    for (const view of this.readerViews) {
      view.render(!playbackOnly);
    }
    this.renderDocumentViews();
  }

  registerDocumentView(view) {
    this.documentViews ||= new Set();
    this.documentViews.add(view);
    this.renderDocumentViews();
  }

  unregisterDocumentView(view) {
    this.documentViews?.delete(view);
    if (this.lastDocumentView === view) { this.lastDocumentView = null; this.lastReadableSource = 'file'; }
    if (!this.documentViews?.size) {
      this.documentSequence = (this.documentSequence || 0) + 1;
      void Promise.resolve(this.documentExtraction?.pdfLoadingTask?.destroy?.()).catch(() => {});
      this.documentModel = null;
    }
  }

  renderDocumentViews() {
    this.currentAudio?.wordClock?.schedule();
    applyAppearance(this);
    this.noteHighlights?.update();
    this.pdfHighlights?.update();
    this.htmlHighlights?.update();
    if (!this.documentViews?.size) return;
    const session = this.activeSession;
    if (session && session.kind !== 'audio-export' && Array.isArray(session.chunks)) {
      if (this.documentModel?.speechSessionId !== session.id) this.documentModel = {
        label: session.sourceLabel, chunks: session.chunks, speechSessionId: session.id,
        markdownSource: session.markdownSource,
      };
      this.documentModel.partial = !session.productionComplete;
    }
    for (const view of this.documentViews) view.render();
  }

  async openPreferredReader() {
    const mode = this.settings.readerOpenMode;
    const view = this.getReadingToolbarView();
    if (mode !== 'sidebar' && view) {
      if (mode === 'toolbar') await this.app.workspace.revealLeaf(view.leaf);
      if (!this.nativeToolbars.toolbars.has(view)) this.nativeToolbars.toggle(view, mode === 'toolbar');
      else if (mode === 'toolbar') this.nativeToolbars.toolbars.get(view).focusForPlayback();
      if (mode === 'toolbar') return;
    }
    await this.activateControlView();
  }

  getCurrentReadingHighlight() {
    const session = this.activeSession, audio = this.currentAudio;
    if (!session || session.kind === 'audio-export' || session.seekTarget
      || Number.isInteger(session.requestedChunkIndex) || !['playing', 'paused'].includes(this.readerState.phase)) return null;
    const index = session.currentChunkIndex;
    if (!Number.isInteger(index)) return null;
    const active = audio?.noteReaderSessionId === session.id && audio.noteReaderChunkIndex === index
      && (audio.noteReaderPartIndex ?? 0) === (session.currentPartIndex ?? 0);
    const binding = session.practice?.binding;
    const marks = active && audio.localSentences && this.settings.mimoLocalAlignment && wantsWords(this.settings.readingHighlight)
      ? audio.localSentences : audio?.noteReaderSentenceCues;
    let held = binding?.heldCue || null;
    if (!held && binding?.holding && marks?.length) {
      if (marks.length === 1) held = marks[0];
      else if (marks === audio.localSentences) {
        const time = audio.currentTime;
        if (Number.isFinite(time)) {
          for (let i = marks.length - 1; i >= 0; i--) {
            if (time >= marks[i].time) { held = marks[i]; break; }
          }
        }
        held ||= marks[marks.length - 1];
      }
    }
    const sentence = active ? held || sentenceAtTime(marks, audio.currentTime) : null;
    const word = wantsWords(this.settings.readingHighlight) && currentWord(audio, sentence, session.practice);
    return word ? { index, sentence, word } : { index, sentence };
  }

  getCurrentSentenceStart() {
    const audio = this.currentAudio, session = this.activeSession;
    if (audio?.localSentences) return null;
    if (!audio || audio.ended || audio.noteReaderFinished || !this.readerState?.canSeek || !this.isActive(session)
      || audio.noteReaderPartIndex !== (session.currentPartIndex || 0)) return null;
    const time = this.getCurrentReadingHighlight()?.sentence?.time;
    return Number.isFinite(audio.duration) && Number.isFinite(time) && time >= 0 && time < audio.duration ? time : null;
  }

  replayTarget(previous = false) {
    const s = this.activeSession, a = this.currentAudio;
    if (!a || !this.isActive(s) || s.kind === 'audio-export' || !this.readerState.canSeek || a.ended
      || a.noteReaderFinished || a.noteReaderSessionId !== s.id || a.noteReaderChunkIndex !== s.currentChunkIndex
      || a.noteReaderPartIndex !== s.currentPartIndex || s.seekTarget || Number.isInteger(s.requestedChunkIndex)) return null;
    const time = this.getCurrentSentenceStart();
    if (!previous) return { time: time ?? 0, sentence: time !== null };
    if (time === null) return null;
    const cues = a.noteReaderSentenceCues, at = cues.findIndex(cue => cue.time === time);
    if (at > 0) return { time:cues[at-1].time, sentence:true };
    const before = adjacentSpeechPart(s, s.currentChunkIndex, s.currentPartIndex, -1);
    if (!before) return null;
    const key = before.index + ':' + before.part;
    const last = s.lastSentenceTimes?.get(key);
    return Number.isFinite(last) && s.preparationPool?.state(key) === 'ready' ? { ...before, time:last, sentence:true } : null;
  }

  replayReading(previous = false) {
    const target = this.replayTarget(previous);
    if (!target) return false;
    if (target.index === undefined) return this.seekCurrentAudioToTime(target.time);
    const session = this.activeSession;
    session.seekTarget = target;
    session.requestedChunkIndex = target.index; session.requestedPartIndex = target.part;
    this.notifySessionNavigation(session);
    this.currentAudio?.noteReaderCancel?.();
    return true;
  }

  async activateDocumentView(options = {}) {
    if (this.activeSession?.kind === 'audio-export') {
      new Notice(this.settings.settingsLanguage === 'chinese' ? '请等待音频导出完成后载入正文。' : 'Wait for audio export to finish before loading reading text.');
      return null;
    }
    const context = this.activeSession && this.activeSession.kind !== 'audio-export' ? null
      : this.getCurrentAudioExportContext({ notify: false, captureSelection: false });
    let leaf = this.app.workspace.getLeavesOfType(DOCUMENT_VIEW_TYPE)[0];
    if (!leaf) {
      const previous = this.app.workspace.getMostRecentLeaf?.() || require('./workspace-focus').workspaceFocus(this.app.workspace).leaf;
      this.documentReturnLeaf = previous?.view?.getViewType?.() === VIEW_TYPE ? this.lastMarkdownView?.leaf : previous;
      leaf = this.app.workspace.getLeaf('tab');
      await leaf.setViewState({ type: DOCUMENT_VIEW_TYPE, active: true });
    }
    this.documentTogglePending = false;
    this.app.workspace.revealLeaf(leaf);
    if (this.activeSession && this.activeSession.kind !== 'audio-export') {
      this.renderDocumentViews(); return leaf;
    }
    if (!options.reload && this.documentModel?.chunks.length && !this.documentModel.partial) { this.renderDocumentViews(); return leaf; }
    const sequence = this.documentSequence = (this.documentSequence || 0) + 1;
    await Promise.resolve(this.documentExtraction?.pdfLoadingTask?.destroy?.()).catch(() => {});
    if (sequence !== this.documentSequence || !this.app.workspace.getLeavesOfType(DOCUMENT_VIEW_TYPE).includes(leaf)) return null;
    const current = () => this.documentSequence === sequence && !this.systemSpeechUnloaded && !this.activeSession;
    const model = { label: context?.fileName || '', chunks: [], loading: true };
    this.documentModel = model; this.renderDocumentViews();
    const extraction = { pdfLoadingTask: null, speechStarted: true };
    this.documentExtraction = extraction;
    try {
      if (!context) throw new Error(this.settings.settingsLanguage === 'chinese'
        ? '请先打开笔记、文本型 PDF、HTML 或网页。' : 'Open a note, text-based PDF, HTML file or web page first.');
      let text;
      if (context.documentKind === 'pdf') {
        text = this.preparePdfPageSpeechText(await this.extractPdfText(context.file, extraction, {
          reportProgress: false, isCurrent: current,
        }));
      } else if (context.documentKind === 'html') {
        text = this.prepareHtmlSpeechText(await this.getHtmlFileText(context.file));
      } else if (context.documentKind === 'web') {
        const web = await this.getWebPageContext(context.webView, { article: true });
        text = this.prepareHtmlSpeechText(web.documentText); model.label = web.fileName;
      } else {
        text = this.sanitizeAudioExportText(require('./markdown-syntax').maskMarkdownNonSpeech(context.documentText, { preserveCode:!this.settings.stripMarkdown }));
        model.markdownSource = buildMarkdownSource(context.documentText, [], value => this.sanitizeAudioExportText(value), {
          filePath: context.file?.path,
        });
      }
      if (!current()) return leaf;
      if (!text?.trim()) throw new Error(this.settings.settingsLanguage === 'chinese' ? '没有可读取的正文。' : 'No readable text found.');
      const split = context.documentKind === 'pdf' ? splitPdfSpeechChunks : splitTextForSpeechChunks;
      model.chunks = split(text, getChunkLimitsForSpeechEngine(this.settings, this.settings.speechEngine));
      if (model.markdownSource) model.markdownSource = buildMarkdownSource(context.documentText, model.chunks,
        value => this.sanitizeAudioExportText(value), { filePath: context.file?.path });
    } catch (error) {
      if (current()) model.error = messageFromError(error);
    } finally {
      if (this.documentExtraction === extraction) this.documentExtraction = null;
      if (current()) { model.loading = false; this.renderDocumentViews(); }
    }
    return leaf;
  }

  async toggleDocumentView() {
    if (this.documentTogglePending) return;
    this.documentTogglePending = true;
    try {
      const leaves = this.app.workspace.getLeavesOfType(DOCUMENT_VIEW_TYPE);
      if (!leaves.length) return await this.activateDocumentView();
      const returnLeaf = this.documentReturnLeaf;
      this.documentSequence = (this.documentSequence || 0) + 1;
      for (const leaf of leaves) leaf.detach();
      this.documentReturnLeaf = null;
      let attached = false;
      this.app.workspace.iterateAllLeaves?.(leaf => { if (leaf === returnLeaf) attached = true; });
      if (attached) await this.app.workspace.revealLeaf(returnLeaf);
      this.renderReaderViews();
      return null;
    } finally { this.documentTogglePending = false; }
  }

  getReadingToolbarView() {
    const web = this.getCurrentWebPageView();
    if (web) return web;
    const file = this.getCurrentReadableFile();
    if (isHtmlFile(file)) {
      const views = this.getHtmlReaderLeaves().map(leaf => leaf.view).filter(view => view.file?.path === file.path);
      const { view } = require('./workspace-focus').workspaceFocus(this.app.workspace);
      return views.includes(view) ? view : views[0] || null;
    }
    if (isPdfFile(file)) {
      const views = this.app.workspace.getLeavesOfType('pdf').map(leaf => leaf.view).filter(view => view?.file?.path === file.path);
      const { view } = require('./workspace-focus').workspaceFocus(this.app.workspace);
      return views.includes(view) ? view : views[0] || null;
    }
    const view = this.getActiveMarkdownView({ notify: false });
    return view?.file?.path === file?.path && file?.extension === 'md' ? view : null;
  }

  toggleReadingToolbar() {
    const view = this.getReadingToolbarView();
    if (view) this.nativeToolbars?.toggle(view, true);
    else new Notice(this.settings.settingsLanguage === 'chinese' ? '请先打开笔记、PDF、HTML 或网页。' : 'Open a note, PDF, HTML file or web page first.');
  }

  getCurrentDocumentView() {
    const active = require('./workspace-focus').workspaceFocus(this.app.workspace).view;
    if (active?.getViewType?.() === DOCUMENT_VIEW_TYPE) return active;
    return this.lastReadableSource === 'document' && this.documentViews?.has(this.lastDocumentView) ? this.lastDocumentView : null;
  }

  async readDocumentSelection(view, scope) {
    if (this.activeSession?.kind === 'audio-export') {
      new Notice(this.settings.settingsLanguage === 'chinese' ? '请等待音频导出完成。' : 'Wait for audio export to finish.'); return;
    }
    const context = view?.getSelectionContext();
    if (!context || !context.selectedText.trim()) {
      new Notice(this.settings.settingsLanguage === 'chinese' ? '请先在专注朗读正文中选中文字。' : 'Select text in Focus reading first.'); return;
    }
    if (scope === 'from-selection' && view.model?.partial) {
      new Notice(this.settings.settingsLanguage === 'chinese' ? '后续页面仍在解析，请等待正文完整后再从选中位置朗读。' : 'Wait for the remaining pages before reading from selection.'); return;
    }
    const text = scope === 'selection' ? context.selectedText : context.text.slice(context.startOffset);
    const focusDisplay = view.model?.markdownSource ? { source: view.model.markdownSource, text: context.text, offset: context.startOffset } : null;
    await this.startReading(text, view.model?.label || 'Focus reading', {
      plainText: true, focusSelection: true, focusDisplay, selectionOnly: scope === 'selection',
    });
  }

  captureMarkdownReadingSelection(view) {
    if (!view?.editor || !view.file) return null;
    if (view.getMode?.() === 'preview') {
      const range = readerRange(view.contentEl);
      if (!range) return null;
      const offsets = this.noteHighlights?.selectionOffsets(view, range);
      return { sourceText: view.editor.getValue(), filePath: view.file.path, selectedText: range.toString(), start: offsets?.start ?? null, end: offsets?.end ?? null };
    }
    const selectedText = view.editor.getSelection();
    if (!selectedText?.trim()) return null;
    return { sourceText: view.editor.getValue(), filePath: view.file.path, selectedText,
      start: view.editor.posToOffset(view.editor.getCursor('from')), end: view.editor.posToOffset(view.editor.getCursor('to')) };
  }

  async readMarkdownView(view, scope = 'entire', cachedSelection = null) {
    if (!view?.editor || !isMarkdownFile(view.file)) return;
    const sourceText = view.editor.getValue(), file = view.file;
    let from = 0, to = sourceText.length;
    if (scope !== 'entire') {
      const selection = this.captureMarkdownReadingSelection(view) || cachedSelection;
      if (!selection || selection.filePath !== file.path || selection.sourceText !== sourceText) {
        new Notice(this.settings.settingsLanguage === 'chinese' ? '请在当前笔记中重新选择文字。' : 'Select text in the current note first.'); return;
      }
      if (scope === 'selection' && (!Number.isInteger(selection.start) || !Number.isInteger(selection.end))) {
        await this.startReading(selection.selectedText, file.basename || file.name, { plainText: true, selectionOnly:true }); return;
      }
      if (!Number.isInteger(selection.start)) {
        new Notice(this.settings.settingsLanguage === 'chinese' ? '无法精确定位该选区，请切换到实时预览后重新选择起点。' : 'Unable to locate this selection precisely. Select the starting point in Live Preview.'); return;
      }
      from = selection.start; if (scope === 'selection') to = selection.end;
    }
    await this.startReading(sourceText.slice(from, to), file.basename || file.name, {
      file, sourceKind: 'markdown', sourceText, sourceOffset: from, skipReadingPosition: scope === 'selection', selectionOnly:scope === 'selection',
    });
  }

  async readDocumentFrom(index) {
    const model = this.documentModel;
    if (!model || model.loading || !Number.isInteger(index) || !model.chunks[index]) return;
    if (this.activeSession?.id === model.speechSessionId) {
      const current = this.activeSession.currentChunkIndex || 0;
      if (index === current) this.seekCurrentSegmentToTime(0);
      else this.jumpToAdjacentChunk(index - current);
      return;
    }
    await this.startReading(model.chunks.slice(index).join('\n\n'), model.label, {
      plainText: true, readingChunks: model.chunks.slice(index),
      file: model.markdownSource?.filePath ? this.app.vault?.getAbstractFileByPath(model.markdownSource.filePath) : null,
      sourceKind: model.markdownSource ? 'markdown' : '',
      markdownSource: model.markdownSource ? { ...model.markdownSource, ranges: model.markdownSource.ranges.slice(index) } : null,
    });
  }

  setReaderState(patch) {
    this.readerState = createReaderState({
      ...this.readerState,
      ...patch,
    });
    this.sleepTimer?.sync();
    this.mediaControls?.update();
    this.renderReaderViews(true);
  }

  async runUserAction(label, action) {
    try {
      return await action();
    } catch (error) {
      const message = messageFromError(error);
      if (!this.activeSession) {
        this.updateStatus(`CozyCat Read Aloud ${label} error`, {
          canPause: false,
          canNextChunk: false,
          canPreviousChunk: false,
          canSeek: false,
          canStop: false,
          error: message,
          isPaused: false,
          phase: 'error',
          status: 'error',
        });
      }
      if (typeof this.writeRuntimeLog === 'function') {
        await this.writeRuntimeLog('failed', { message: `${label}: ${message}` });
      }
      new Notice(`CozyCat Read Aloud ${label} failed: ${message}`, 10000);
      return null;
    }
  }

  capturePdfSelection(doc, captured) {
    const workspace = this.app?.workspace, active = require('./workspace-focus').workspaceFocus(workspace).view;
    const activeDoc = (active?.containerEl || active?.contentEl)?.ownerDocument;
    // A control panel may live in a different window. A focused PDF, however,
    // must never inherit a selection from another copy of the same file.
    if (!doc && isPdfFile(active?.file) && activeDoc) {
      doc = activeDoc;
      if (this.lastPdfSelectionDocument && this.lastPdfSelectionDocument !== doc) {
        this.lastPdfSelection = this.lastPdfSelectionDocument = null;
      }
    }
    doc ||= (this.lastPdfSelection && this.lastPdfSelectionDocument) || activeDoc
      || (typeof document !== 'undefined' ? document : null);
    const current = captured || require('./selection-windows').documentSelection(doc);
    if (!current) return null;
    const { selection, range } = current;
    const leaf = workspace?.getLeavesOfType?.('pdf')?.find(({ view }) => {
      const root = view?.containerEl || view?.contentEl;
      return root?.ownerDocument === doc && root.contains(range.startContainer) && root.contains(range.endContainer);
    });
    if (!leaf) {
      if (this.lastPdfSelectionDocument === doc) this.lastPdfSelection = this.lastPdfSelectionDocument = null;
      return null;
    }
    const fallback = leaf.view === active ? workspace.getActiveFile?.() : null;
    const context = getPdfSelectionContext(selection, [leaf], fallback);
    if (context) {
      this.lastPdfSelection = context;
      this.lastPdfSelectionDocument = doc;
    }
    return context;
  }

  getPdfSelectionForFile(file) {
    const liveSelection = this.capturePdfSelection();
    const context = liveSelection || this.lastPdfSelection;
    return context && context.filePath === getPdfFileIdentity(file) && context.fileMtime === getFileMtime(file) ? context : null;
  }

  async withPdfSelectionMath(file, context) {
    if (!context?.selectionLayout?.some(needsPdfMathEvidence) || typeof loadPdfJs !== 'function') return context;
    const leaf = this.app?.workspace?.getLeavesOfType?.('pdf')?.find(l => l.view?.file === file);
    const viewer = leaf && require('./mini-outline-position').pdfViewer(leaf.view);
    if (!viewer?.getPageView) return context;
    try {
      const lib = await loadPdfJs();
      return await enrichPdfSelection(context, n => viewer.getPageView(n-1)?.pdfPage, lib.OPS);
    } catch { return context; }
  }

  readPdfMenuSnapshot({file,context,selection}) {
    return this.readPdfRange(file,context,selection ? 'selection' : 'from-selection',{keepLayout:true});
  }

  async readPdfRange(file, context, scope, controls = {}) {
    const valid = () => isPdfFile(file) && context?.selectedText?.trim()
      && context.filePath === getPdfFileIdentity(file) && context.fileMtime === getFileMtime(file);
    const reselect = () => new Notice(translateInterface(this.settings.settingsLanguage,
      'Select text in the current PDF again.', '请在当前 PDF 中重新选择文字。'));
    if (!valid()) { reselect(); return; }
    if (scope === 'from-selection') return this.readCurrentPdf(file, { selectionContext: { ...context, strictMatch: true },
      ...(controls.keepLayout ? { keepControls:true } : {}) });
    if (scope !== 'selection') return;
    if (!context.selectionLayout?.length) {
      new Notice(translateInterface(this.settings.settingsLanguage,
        'PDF selection layout is unavailable. Wait for the page to render, then select the text again.',
        '无法可靠读取 PDF 选区版面。请等待页面显示完整后重新选择文字。'), 8000);
      return;
    }
    const sequence = this.sequence, request = this.pdfRangeRequest = (this.pdfRangeRequest || 0) + 1;
    if (!controls.keepLayout && (controls === true || controls.showControls)) await this.activateControlView();
    context = await this.withPdfSelectionMath(file, context);
    if (sequence !== this.sequence || request !== this.pdfRangeRequest) return;
    if (!valid()) { reselect(); return; }
    return this.startReading(preparePdfSelection(context, this.settings), `${file.basename || file.name} (PDF selection)`, {
      plainText: true, pdfText: true, skipReadingPosition: true, file, sourceKind: 'pdf', pdfSelection: context, selectionOnly:true,
    });
  }

  getHtmlReaderLeaves() {
    const workspace = this.app && this.app.workspace;
    return workspace && typeof workspace.getLeavesOfType === 'function'
      ? workspace.getLeavesOfType('html-view') || [] : [];
  }

  getWebPageLeaves() {
    const workspace = this.app && this.app.workspace;
    return workspace && typeof workspace.getLeavesOfType === 'function'
      ? workspace.getLeavesOfType(WEB_VIEW_TYPE) || [] : [];
  }

  getCurrentWebPageView() {
    const workspace = this.app && this.app.workspace;
    const active = require('./workspace-focus').workspaceFocus(workspace).view;
    if (isWebPageView(active)) {
      this.lastWebPageView = active;
      this.lastReadableSource = 'web';
      return active;
    }
    const isPanel = active && typeof active.getViewType === 'function' && active.getViewType() === VIEW_TYPE;
    if (!isPanel) {
      const file = workspace && typeof workspace.getActiveFile === 'function' && workspace.getActiveFile();
      if (file) { this.lastReadableSource = 'file'; return null; }
      if (active) return null;
    }
    return this.lastReadableSource === 'web' && this.getWebPageLeaves().some(leaf => leaf.view === this.lastWebPageView)
      ? this.lastWebPageView : null;
  }

  getWebPageState(view) {
    if (!this.webPageStates) this.webPageStates = new WeakMap();
    if (!this.webPageStates.has(view)) this.webPageStates.set(view, { revision: 0 });
    return this.webPageStates.get(view);
  }

  observeWebPages() {
    if (!this.webPageObservers) this.webPageObservers = new Map();
    const current = new Set();
    for (const { view } of this.getWebPageLeaves()) {
      const element = view && view.webview;
      if (!element || typeof element.addEventListener !== 'function') continue;
      current.add(element);
      if (this.webPageObservers.has(element)) continue;
      const invalidate = (event) => {
        if (event && event.isMainFrame === false) return;
        this.getWebPageState(view).revision += 1;
        if (this.webReaderRange && this.webReaderRange.view === view) this.webReaderRange = null;
      };
      const events = ['did-start-navigation', 'did-navigate-in-page', 'dom-ready', 'destroyed'];
      for (const event of events) element.addEventListener(event, invalidate);
      this.webPageObservers.set(element, () => {
        for (const event of events) element.removeEventListener(event, invalidate);
        invalidate();
      });
    }
    for (const [element, dispose] of this.webPageObservers) {
      if (!current.has(element)) { dispose(); this.webPageObservers.delete(element); }
    }
  }

  clearWebPageObservers() {
    for (const dispose of (this.webPageObservers || new Map()).values()) dispose();
    if (this.webPageObservers) this.webPageObservers.clear();
  }

  captureWebReaderRange(doc, captured) {
    const current = doc ? null : this.getCurrentWebPageView();
    doc ||= current?.readerView?.ownerDocument;
    const range = (captured || require('./selection-windows').documentSelection(doc))?.range;
    if (!range) return;
    const owns = view => view?.mode === 'reader' && view.readerView?.ownerDocument === doc
      && view.readerView.contains(range.startContainer) && view.readerView.contains(range.endContainer);
    const view = current || this.getWebPageLeaves().find(leaf => owns(leaf.view))?.view;
    if (!owns(view)) return;
    const root = view.readerView;
    // Retain only an in-memory range, not page text, when focus moves to the control panel.
    this.webReaderRange = { view, root, range: range.cloneRange(), url: getWebPageUrl(view),
      revision: this.getWebPageState(view).revision };
  }

  isWebPageContextCurrent(context) {
    return this.getCurrentWebPageView() === context.webView
      && this.getWebPageLeaves().some(leaf => leaf.view === context.webView)
      && context.webElement === context.webView.webview
      && context.webMode === context.webView.mode
      && getWebPageUrl(context.webView) === context.webUrl
      && this.getWebPageState(context.webView).revision === context.webRevision;
  }

  async getWebPageContext(view, options = {}) {
    this.observeWebPages();
    const context = {
      documentKind: 'web', webView: view, webUrl: getWebPageUrl(view),
      webElement: view.webview, webMode: view.mode, webRevision: this.getWebPageState(view).revision,
      file: { basename: 'web-page' }, fileName: 'Web page', hasSelection: false,
    };
    const cached = this.webReaderRange;
    const range = cached && cached.view === view && cached.root === view.readerView
      && cached.url === context.webUrl && cached.revision === context.webRevision ? cached.range : null;
    let snapshot;
    try { snapshot = await captureWebPage(view, { ...options, range, academic: htmlSpeechOptions(this.settings) }); }
    catch (error) {
      const zh = this.settings.settingsLanguage === 'chinese';
      const timeout = error && error.message === 'WEB_TIMEOUT';
      throw new Error(zh
        ? timeout ? '网页文字提取超时，请等待页面加载完成后重试。' : '无法提取当前网页文字。请在 Obsidian Web viewer 中打开 HTTP/HTTPS 网页，等待加载完成后重试；也可切换阅读视图。'
        : timeout ? 'Web page extraction timed out. Wait for loading to finish and try again.'
          : 'Cannot extract this page. Open a loaded HTTP/HTTPS page in Obsidian Web viewer and try again, or switch to Reader view.');
    }
    if (!this.isWebPageContextCurrent(context)) throw new Error(this.settings.settingsLanguage === 'chinese'
      ? '网页已切换或关闭，请重新选择页面。' : 'The web page changed or closed. Select the page again.');
    return { ...context, fileName: snapshot.title, documentText: snapshot.text,
      hasSelection: Boolean(snapshot.selectionContext), selectionContext: snapshot.selectionContext };
  }

  async readCurrentWebPage(view, scope = 'entire') {
    const action = this.webActionSequence = (this.webActionSequence || 0) + 1;
    new Notice(this.settings.settingsLanguage === 'chinese' ? '正在提取当前网页文字…' : 'Extracting the current web page…', 3000);
    const context = await this.getWebPageContext(view, { article: scope === 'entire' });
    if (action !== this.webActionSequence) return;
    if (scope !== 'entire' && !context.hasSelection) {
      new Notice(this.settings.settingsLanguage === 'chinese'
        ? '请先在当前网页或阅读视图中选中文字。' : 'Select text in the current web page or Reader view first.', 8000);
      return;
    }
    const text = scope === 'entire' ? context.documentText : scope === 'selection'
      ? context.selectionContext.selectedText : context.selectionContext.text.slice(context.selectionContext.startOffset);
    await this.activateControlView();
    if (action !== this.webActionSequence || !this.isWebPageContextCurrent(context)) return;
    await this.startReading(text, `${context.fileName} (Web: ${getAudioExportScopeLabel(this.settings.settingsLanguage, scope)})`, {
      plainText: true, sourceKind: 'web', webContext: context, selectionOnly:scope === 'selection',
    });
  }

  observeHtmlSelections() {
    if (!this.htmlSelectionObservers) this.htmlSelectionObservers = new Map();
    if (!this.htmlSelectionTimers) this.htmlSelectionTimers = new Set();
    const currentDocuments = new Set();
    for (const leaf of this.getHtmlReaderLeaves()) {
      const view = leaf && leaf.view;
      const doc = getHtmlReaderDocument(view);
      if (!isHtmlFile(view && view.file) || !doc || typeof doc.addEventListener !== 'function') continue;
      currentDocuments.add(doc);
      if (this.htmlSelectionObservers.has(doc)) continue;
      const filePath = getPdfFileIdentity(view.file);
      let timer = null;
      const capture = () => {
        if (timer) { clearTimeout(timer); this.htmlSelectionTimers.delete(timer); }
        timer = setTimeout(() => {
          this.htmlSelectionTimers.delete(timer);
          timer = null;
          if (getHtmlReaderDocument(view) !== doc || getPdfFileIdentity(view.file) !== filePath) return;
          const context = captureHtmlSelection(doc, filePath, getFileMtime(view.file));
          if (context) this.lastHtmlSelection = context;
        }, 100);
        this.htmlSelectionTimers.add(timer);
      };
      const events = ['selectionchange', 'mouseup', 'keyup'];
      for (const event of events) doc.addEventListener(event, capture);
      this.htmlSelectionObservers.set(doc, () => {
        for (const event of events) doc.removeEventListener(event, capture);
        if (timer) { clearTimeout(timer); this.htmlSelectionTimers.delete(timer); }
      });
    }
    for (const [doc, dispose] of this.htmlSelectionObservers) {
      if (!currentDocuments.has(doc)) { dispose(); this.htmlSelectionObservers.delete(doc); }
    }
  }

  clearHtmlSelectionObservers() {
    for (const dispose of (this.htmlSelectionObservers || new Map()).values()) dispose();
    if (this.htmlSelectionObservers) this.htmlSelectionObservers.clear();
  }

  getHtmlSelectionForFile(file) {
    const filePath = getPdfFileIdentity(file);
    for (const leaf of this.getHtmlReaderLeaves()) {
      const view = leaf && leaf.view;
      if (getPdfFileIdentity(view && view.file) !== filePath) continue;
      const context = captureHtmlSelection(getHtmlReaderDocument(view), filePath, getFileMtime(file));
      if (context) {
        this.lastHtmlSelection = context;
        return context;
      }
    }
    const context = this.lastHtmlSelection;
    return context && context.filePath === filePath && context.fileMtime === getFileMtime(file) ? context : null;
  }

  async getHtmlFileText(file) {
    if (file.stat && file.stat.size > MAX_HTML_BYTES) throw new Error('HTML file exceeds the 50 MiB size limit.');
    return extractHtmlText(await this.app.vault.cachedRead(file), htmlSpeechOptions(this.settings));
  }

  prepareHtmlSpeechText(text, settings = this.settings) {
    return settings.stripMarkdown === false ? normalizeLineBreaks(text).trim()
      : speechText.sanitizeExtractedTextForSpeech(text, settings);
  }

  async readCurrentHtml(file, scope = 'entire', options = {}) {
    let text;
    if (scope === 'entire') {
      text = await this.getHtmlFileText(file);
    } else {
      const context = this.getHtmlSelectionForFile(file);
      if (!context) {
        new Notice(normalizeSettingsLanguage(this.settings.settingsLanguage) === 'chinese'
          ? '请先在 HTML Reader 中选中文字，再使用选区朗读。'
          : 'Select text in HTML Reader before using a selection reading action.', 8000);
        return;
      }
      text = scope === 'selection' ? context.selectedText : context.text.slice(context.startOffset);
    }
    if (options.resumePosition) {
      let resumed = sliceOriginalTextFromReadingPosition(this.prepareHtmlSpeechText(text), options.resumePosition);
      if (!resumed.matched && this.settings.proseBrackets!=='keep') {
        // Older checkpoints kept prose punctuation. Locate before formatting, never reuse stale audio.
        resumed = sliceOriginalTextFromReadingPosition(this.prepareHtmlSpeechText(text,{...this.settings,proseBrackets:'keep'}),options.resumePosition);
        if (resumed.matched) options={...options,resumePosition:null};
      }
      if (!resumed.matched) {
        new Notice('Saved position changed. Read from the beginning or select a new starting point.', 8000);
        return;
      }
      text = resumed.text;
    }
    await this.activateControlView();
    await this.startReading(text, `${file.basename || file.name || 'HTML'} (HTML: ${getAudioExportScopeLabel(this.settings.settingsLanguage, scope)})`, {
      file, plainText: true, sourceKind: 'html', skipReadingPosition: scope === 'selection', resumePosition: options.resumePosition, selectionOnly:scope === 'selection',
    });
  }

  getCurrentReadableFile() {
    if (this.getCurrentWebPageView()) return null;
    const workspace = this.app && this.app.workspace;
    const activeFile = workspace && typeof workspace.getActiveFile === 'function'
      ? workspace.getActiveFile()
      : null;
    if (activeFile) {
      if (isMarkdownFile(activeFile) || isPdfFile(activeFile) || isHtmlFile(activeFile)) {
        this.lastReadableFile = activeFile;
        this.lastReadableSource = 'file';
      }
      return activeFile;
    }
    return this.lastReadableSource === 'web' ? null : this.lastReadableFile || null;
  }

  findMarkdownViewForFile(file) {
    if (!isMarkdownFile(file)) {
      return null;
    }
    const targetPath = getPdfFileIdentity(file);
    const workspace = this.app && this.app.workspace;
    const candidates = [];
    if (workspace && typeof workspace.getActiveViewOfType === 'function') {
      candidates.push(workspace.getActiveViewOfType(MarkdownView));
    }
    candidates.push(this.lastMarkdownView);
    if (workspace && typeof workspace.getLeavesOfType === 'function') {
      const leaves = workspace.getLeavesOfType('markdown');
      for (const leaf of Array.isArray(leaves) ? leaves : []) {
        candidates.push(leaf && leaf.view);
      }
    }
    const view = candidates.find((candidate) => candidate
      && candidate.editor
      && getPdfFileIdentity(candidate.file) === targetPath);
    if (view) {
      this.lastMarkdownView = view;
    }
    return view || null;
  }

  getCurrentMarkdownContext(options = {}) {
    const notify = options.notify === true;
    const file = this.getCurrentReadableFile();
    const view = this.findMarkdownViewForFile(file);
    if (!file || !view) {
      if (notify) {
        new Notice('CozyCat Read Aloud: open a Markdown note before using this action.', 8000);
      }
      return null;
    }
    return { file, view };
  }

  getActiveMarkdownView(options = {}) {
    const context = this.getCurrentMarkdownContext({ notify: options.notify === true });
    return context ? context.view : null;
  }

  getCurrentAudioExportContext(options = {}) {
    const notify = options.notify !== false;
    const webView = this.getCurrentWebPageView();
    if (webView) return { documentKind: 'web', webView, file: { basename: 'web-page' },
      fileName: 'Web page', hasSelection: false };
    const file = this.getCurrentReadableFile();
    if (isMarkdownFile(file)) {
      const view = this.findMarkdownViewForFile(file);
      if (!view || !view.editor) {
        if (notify) {
          new Notice('CozyCat Read Aloud: open the Markdown note before exporting audio.', 8000);
        }
        return null;
      }
      if (options.availabilityOnly) return { documentKind: 'markdown', file };
      const documentText = String(view.editor.getValue() || '');
      const selectionText = typeof view.editor.getSelection === 'function'
        ? String(view.editor.getSelection() || '')
        : '';
      const selectionStart = typeof view.editor.getCursor === 'function'
        ? view.editor.getCursor('from')
        : null;
      return {
        documentKind: 'markdown',
        documentText,
        file,
        fileMtime: getFileMtime(file),
        fileName: file.basename || file.name || 'note',
        hasSelection: Boolean(selectionText.trim()),
        selectionStart,
        selectionText,
        view,
      };
    }
    if (isPdfFile(file)) {
      const selectionContext = options.captureSelection === false ? null : this.getPdfSelectionForFile(file);
      return {
        documentKind: 'pdf',
        file,
        fileMtime: getFileMtime(file),
        fileName: file.basename || file.name || 'PDF',
        hasSelection: Boolean(selectionContext && selectionContext.selectedText),
        selectionContext,
      };
    }
    if (isHtmlFile(file)) {
      const selectionContext = options.captureSelection === false ? null : this.getHtmlSelectionForFile(file);
      return {
        documentKind: 'html', file, fileMtime: getFileMtime(file),
        fileName: file.basename || file.name || 'HTML',
        hasSelection: Boolean(selectionContext && selectionContext.selectedText), selectionContext,
      };
    }
    if (notify) {
      new Notice('CozyCat Read Aloud: open a Markdown note, text-based PDF or HTML file before exporting audio.', 8000);
    }
    return null;
  }

  canExportCurrentFile() {
    return Boolean(this.getCurrentAudioExportContext({ notify: false, captureSelection: false, availabilityOnly: true }));
  }

  canInsertAudioExportIntoCurrentNote() {
    const context = this.getCurrentAudioExportContext({ notify: false, captureSelection: false, availabilityOnly: true });
    return Boolean(context && context.documentKind === 'markdown');
  }

  canExportCurrentNote() {
    return this.canInsertAudioExportIntoCurrentNote();
  }

  getCurrentNoteExportContext() {
    return this.getCurrentMarkdownContext({ notify: true });
  }

  requestAudioExportScope(context) {
    const modal = new AudioExportScopeModal(
      this.app,
      this.settings && this.settings.settingsLanguage,
      context
    );
    return modal.openAndWait();
  }

  requestAudioExportConfirmation(summary) {
    const modal = new AudioExportConfirmModal(
      this.app,
      this.settings && this.settings.settingsLanguage,
      summary
    );
    return modal.openAndWait();
  }

  async getAudioExportTargetPlan(noteFile, extension, scope = 'entire') {
    const normalizedExtension = String(extension || '').trim().toLowerCase().replace(/^\./, '');
    if (!['mp3', 'wav'].includes(normalizedExtension)) {
      throw new Error('The selected speech engine returned an unsupported export format.');
    }
    const fileName = buildExportAudioFileName(
      noteFile && (noteFile.basename || noteFile.name) || 'note',
      normalizedExtension,
      normalizeAudioExportScope(scope)
    );
    const location = normalizeAudioExportLocation(
      this.settings && this.settings.audioExportLocation
    );
    let requestedPath = '';

    if (
      location === 'obsidian-attachment'
      && this.app.fileManager
      && typeof this.app.fileManager.getAvailablePathForAttachment === 'function'
    ) {
      requestedPath = await this.app.fileManager.getAvailablePathForAttachment(
        fileName,
        noteFile && noteFile.path
      );
    } else {
      let folder = '';
      if (location === 'custom-folder') {
        folder = normalizeAudioExportFolder(this.settings && this.settings.audioExportFolder);
        if (!folder) {
          throw new Error('Choose a valid custom audio folder in the plugin settings before exporting.');
        }
      } else {
        const noteFolder = path.posix.dirname(String(noteFile && noteFile.path || ''));
        folder = noteFolder && noteFolder !== '.' ? noteFolder : '';
      }
      requestedPath = folder ? `${folder}/${fileName}` : fileName;
    }

    return {
      location,
      targetPath: getAvailableVaultAudioPath(this.app.vault, requestedPath),
    };
  }

  async ensureAudioExportFolder(folderPath) {
    const normalizedFolder = normalizeAudioExportFolder(folderPath);
    if (!normalizedFolder) {
      return;
    }
    const vault = this.app && this.app.vault;
    if (
      !vault
      || typeof vault.getAbstractFileByPath !== 'function'
      || typeof vault.createFolder !== 'function'
    ) {
      throw new Error('This Obsidian version cannot create the custom audio export folder.');
    }

    let currentPath = '';
    for (const segment of normalizedFolder.split('/')) {
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      const existing = vault.getAbstractFileByPath(currentPath);
      if (existing) {
        if (!Array.isArray(existing.children)) {
          throw new Error(`Cannot create the audio export folder because ${currentPath} is a file.`);
        }
        continue;
      }
      try {
        await vault.createFolder(currentPath);
      } catch (error) {
        const concurrentlyCreated = vault.getAbstractFileByPath(currentPath);
        if (!concurrentlyCreated || !Array.isArray(concurrentlyCreated.children)) {
          throw error;
        }
      }
    }
  }

  async createVaultAudioAttachment(noteFile, temporaryAudioPath, extension, targetPlan = null, session = null) {
    if (!this.app.vault || typeof this.app.vault.createBinary !== 'function') {
      throw new Error('This Obsidian version cannot create binary attachments.');
    }

    const normalizedExtension = String(extension || '').trim().toLowerCase().replace(/^\./, '');
    const plan = targetPlan && targetPlan.targetPath
      ? {
        location: normalizeAudioExportLocation(targetPlan.location),
        targetPath: targetPlan.targetPath,
      }
      : await this.getAudioExportTargetPlan(noteFile, normalizedExtension);
    let targetPath = normalizeVaultRelativeAudioPath(plan.targetPath);
    if (!targetPath || path.posix.extname(targetPath).toLowerCase() !== `.${normalizedExtension}`) {
      throw new Error('Obsidian returned an invalid attachment path for the exported audio.');
    }
    if (
      typeof this.app.vault.getAbstractFileByPath === 'function'
      && this.app.vault.getAbstractFileByPath(targetPath)
    ) {
      targetPath = getAvailableVaultAudioPath(this.app.vault, targetPath);
    }
    if (plan.location === 'custom-folder') {
      const targetFolder = path.posix.dirname(targetPath);
      await this.ensureAudioExportFolder(targetFolder === '.' ? '' : targetFolder);
    }

    if (session && !this.isActive(session)) throw new Error('Audio export stopped.');
    const audioBytes = await fs.promises.readFile(temporaryAudioPath);
    if (session && !this.isActive(session)) throw new Error('Audio export stopped.');
    if (!audioBytes.length || audioBytes.length > MAX_EXPORTED_AUDIO_BYTES) {
      throw new Error(`The exported audio is empty or exceeds the ${Math.floor(MAX_EXPORTED_AUDIO_BYTES / (1024 * 1024))} MB safety limit.`);
    }
    // fs.readFile normally owns a full ArrayBuffer. Never include a pooled
    // buffer's bytes outside the requested slice.
    const owned = audioBytes.byteOffset === 0 && audioBytes.byteLength === audioBytes.buffer.byteLength;
    return this.app.vault.createBinary(targetPath, owned ? audioBytes.buffer : bufferToArrayBuffer(audioBytes));
  }

  async insertAudioAttachmentIntoNote(noteFile, audioFile) {
    const generatedLink = this.app.fileManager
      && typeof this.app.fileManager.generateMarkdownLink === 'function'
      ? this.app.fileManager.generateMarkdownLink(audioFile, noteFile.path)
      : `[[${audioFile.path}]]`;
    const embed = generatedLink.startsWith('!') ? generatedLink : `!${generatedLink}`;
    const workspace = this.app && this.app.workspace;
    const activeView = workspace && typeof workspace.getActiveViewOfType === 'function'
      ? workspace.getActiveViewOfType(MarkdownView)
      : null;

    if (activeView && activeView.editor
      && getPdfFileIdentity(activeView.file) === getPdfFileIdentity(noteFile)) {
      activeView.editor.replaceRange(`\n${embed}\n`, activeView.editor.getCursor());
      return 'cursor';
    }

    if (this.app.vault && typeof this.app.vault.process === 'function') {
      await this.app.vault.process(noteFile, (content) => {
        const trimmed = String(content || '').replace(/\s*$/, '');
        return `${trimmed}${trimmed ? '\n\n' : ''}${embed}\n`;
      });
      return 'end';
    }

    throw new Error('The audio was exported, but the original note is no longer open and cannot be updated safely.');
  }

  audioExportEngineDigest(configuration) {
    const fields = Object.keys(this.settings).sort().filter(key =>
      /^(speechEngine$|systemVoice|edgeTts|azureSpeech|openRouter|mimo|strictSpeechRoutes$|speed$|speechTerms|naturalPauses$|scriptPath$|stripMarkdown$|mathReadingLanguage$)/.test(key));
    return crypto.createHash('sha256').update(JSON.stringify([
      configuration.speechEngine, configuration.chunkLimits, configuration.systemVoice, configuration.byokProfile,
      fields.map(key => [key, this.settings[key]]),
    ])).digest('hex');
  }

  audioExportSegmentStamp(filePath) {
    if (!this.cacheDir || !filePath || path.dirname(path.resolve(filePath)) !== path.resolve(this.cacheDir)) return null;
    try {
      const stat = fs.lstatSync(filePath);
      return stat.isFile() && stat.size > 0 ? [stat.ino, stat.size, stat.mtimeMs].join(':') : null;
    } catch { return null; }
  }

  async discardPendingAudioSynthesis(pending = this.pendingAudioSynthesis) {
    if (!pending || pending !== this.pendingAudioSynthesis) return;
    this.pendingAudioSynthesis = null;
    clearTimeout(this.audioSynthesisExpiry);
    for (const filePath of pending.preparedPaths) await this.removeTempFile(filePath);
  }

  preservePendingAudioSynthesis(signature, preparedPaths, session) {
    const stamps = preparedPaths.map(filePath => this.audioExportSegmentStamp(filePath));
    if (!stamps.length || stamps.some(stamp => !stamp)) return false;
    // No source, request settings or credentials are kept in the resume record.
    const ttl = 30 * 60 * 1000;
    const pending = { signature, preparedPaths: preparedPaths.slice(), stamps, expiresAt: Date.now() + ttl };
    this.pendingAudioSynthesis = pending;
    session.preservedAudioPaths = pending.preparedPaths;
    this.audioSynthesisExpiry = setTimeout(() => { void this.discardPendingAudioSynthesis(pending); }, ttl);
    this.audioSynthesisExpiry.unref?.();
    if (!this.audioSynthesisCleanupRegistered && typeof this.register === 'function') {
      this.register(() => { void this.discardPendingAudioSynthesis(); });
      this.audioSynthesisCleanupRegistered = true;
    }
    return true;
  }

  getPendingAudioMerge() {
    const pending = this.pendingAudioMerge;
    const preparedPaths = pending && Array.isArray(pending.preparedPaths)
      ? pending.preparedPaths
      : [];
    const isValid = Boolean(
      pending
      && preparedPaths.length
      && preparedPaths.every((filePath) => (
        this.cacheDir
        && isInsideDirectory(filePath, this.cacheDir)
        && fs.existsSync(filePath)
      ))
    );
    if (!isValid) {
      this.pendingAudioMerge = null;
      return null;
    }
    return pending;
  }

  hasPendingAudioMerge() {
    return Boolean(this.getPendingAudioMerge());
  }

  preservePendingAudioMerge(job, session) {
    const preparedPaths = Array.isArray(job && job.preparedPaths)
      ? job.preparedPaths.filter((filePath) => (
        this.cacheDir
        && isInsideDirectory(filePath, this.cacheDir)
        && fs.existsSync(filePath)
      ))
      : [];
    if (!preparedPaths.length || preparedPaths.length !== job.preparedPaths.length) {
      return false;
    }
    this.pendingAudioMerge = {
      ...job,
      preparedPaths: preparedPaths.slice(),
    };
    if (session) {
      session.preservedAudioPaths = preparedPaths.slice();
    }
    this.renderReaderViews();
    return true;
  }

  async discardPendingAudioMerge(options = {}) {
    await this.discardPendingAudioSynthesis();
    const pending = this.pendingAudioMerge;
    this.pendingAudioMerge = null;
    const paths = pending
      ? [
        ...(Array.isArray(pending.preparedPaths) ? pending.preparedPaths : []),
        pending.temporaryOutputPath,
      ].filter(Boolean)
      : [];
    for (const filePath of paths) {
      await this.removeTempFile(filePath);
    }
    this.renderReaderViews();
    if (!options.silent && pending) {
      new Notice('CozyCat Read Aloud: kept export segments were removed.');
    }
  }

  createAudioMergeRetryError(error, segmentCount, stage = 'merge') {
    const action = stage === 'merge' ? 'Audio merging' : 'Audio export finalization';
    const retryError = new Error(
      `${action} failed: ${messageFromError(error)} ` +
      `${segmentCount} synthesized segments were kept locally. Use "Retry merge only"; ` +
      'it reuses those files and does not call the TTS API again.'
    );
    retryError.code = 'AUDIO_MERGE_RETRY_AVAILABLE';
    retryError.cause = error;
    return retryError;
  }

  async finalizeMergedAudioExport(job, merged, session) {
    const audioFile = await this.createVaultAudioAttachment(
      job.context.file,
      job.temporaryOutputPath,
      job.extension,
      job.exportPlan,
      session
    );
    if (!this.isActive(session)) {
      new Notice(`CozyCat Read Aloud: the completed audio was saved to ${audioFile.path} after export was stopped.`, 10000);
      return audioFile;
    }

    let insertionLocation = '';
    let insertionError = null;
    if (job.insertAfterExport) {
      try {
        insertionLocation = await this.insertAudioAttachmentIntoNote(job.context.file, audioFile);
      } catch (error) {
        insertionError = error;
      }
    }

    if (this.isActive(session)) this.updateStatus(`${job.configuration.engineLabel} audio export complete`, {
      canPause: false,
      canNextChunk: false,
      canPreviousChunk: false,
      canSeek: false,
      canStop: false,
      currentChunk: job.preparedPaths.length,
      currentText: audioFile.path,
      error: insertionError ? messageFromError(insertionError) : '',
      isPaused: false,
      phase: 'complete',
      progress: 1,
      status: 'complete',
      totalChunks: job.preparedPaths.length,
    });
    await this.writeRuntimeLog('audio-export-complete', {
      bytes: merged.bytes,
      chunks: job.preparedPaths.length,
      documentKind: job.context.documentKind,
      inserted: Boolean(insertionLocation),
      scope: job.scope,
    });
    if (this.isActive(session)) this.activeSession = null;

    const insertedMessage = insertionLocation === 'cursor'
      ? ' and inserted at the current cursor'
      : insertionLocation === 'end'
        ? ' and appended to the original note'
        : '';
    if (insertionError) {
      new Notice(
        `CozyCat Read Aloud: audio was exported to ${audioFile.path}, but it could not be inserted: ${messageFromError(insertionError)}`,
        12000
      );
    } else {
      new Notice(`CozyCat Read Aloud: exported ${audioFile.path}${insertedMessage}.`, 10000);
    }
    return audioFile;
  }

  async retryPendingAudioMerge() {
    if (this.audioExportActionRunning) return null;
    this.audioExportActionRunning = true;
    try { return await this.retryPendingAudioMergeOnce(); }
    finally { this.audioExportActionRunning = false; }
  }

  async retryPendingAudioMergeOnce() {
    const job = this.getPendingAudioMerge();
    if (!job) {
      new Notice('CozyCat Read Aloud: no synthesized export segments are available for merge retry.', 6000);
      this.renderReaderViews();
      return null;
    }

    const actionToken = this.webActionSequence;
    await this.activateControlView();
    if (actionToken !== this.webActionSequence) return null;
    await this.stopReading({ silent: true, preservePendingActions: true });
    if (actionToken !== this.webActionSequence || this.getPendingAudioMerge() !== job) return null;
    this.pendingAudioMerge = null;
    this.pauseRequested = false;
    const segmentCount = job.preparedPaths.length;
    const session = this.createSpeechSession(
      Array.from({ length: segmentCount }, () => 'kept audio segment'),
      job.sourceLabel,
      job.configuration,
      {
        file: job.context.file,
        kind: 'audio-export',
        sourceKind: job.context.documentKind,
      }
    );
    session.files.push(...job.preparedPaths, job.temporaryOutputPath);
    this.activeSession = session;
    this.updateStatus(`${job.configuration.engineLabel} retrying merge`, {
      canPause: false,
      canNextChunk: false,
      canPreviousChunk: false,
      canSeek: false,
      canStop: true,
      currentChunk: segmentCount,
      currentText: `Combining ${segmentCount} kept synthesized segments without new TTS requests...`,
      error: '',
      isPaused: false,
      phase: 'synthesizing',
      progress: 0.99,
      source: job.sourceLabel,
      status: 'running',
      totalChunks: segmentCount,
    });
    new Notice(
      `CozyCat Read Aloud: retrying the merge from ${segmentCount} kept segments. No TTS API request will be made.`,
      8000
    );

    try {
      const merged = await mergeAudioFiles(
        job.preparedPaths,
        job.temporaryOutputPath,
        job.extension,
        { cancelled: () => !this.isActive(session) }
      );
      if (!this.isActive(session)) {
        throw new Error('Audio export stopped.');
      }
      const audioFile = await this.finalizeMergedAudioExport(job, merged, session);
      this.pendingAudioMerge = null;
      this.renderReaderViews();
      return audioFile;
    } catch (error) {
      if (this.isActive(session)) {
        this.preservePendingAudioMerge(job, session);
        const retryError = error && error.code === 'AUDIO_MERGE_RETRY_AVAILABLE'
          ? error
          : this.createAudioMergeRetryError(error, segmentCount, 'merge');
        const message = messageFromError(retryError);
        this.updateStatus(`${job.configuration.engineLabel} merge retry error`, {
          canPause: false,
          canNextChunk: false,
          canPreviousChunk: false,
          canSeek: false,
          canStop: false,
          error: message,
          isPaused: false,
          phase: 'error',
          status: 'error',
        });
        await this.writeRuntimeLog('failed', { message });
        if (!this.isActive(session)) return null;
        new Notice(`CozyCat Read Aloud merge retry failed: ${message}`, 12000);
        await this.cancelSessionOperations(session);
        if (this.activeSession === session && this.sequence === session.id) {
          this.activeSession = null;
          this.renderReaderViews();
        }
      }
      return null;
    } finally {
      await this.cleanupSessionFiles(session, { preservePaths: session.preservedAudioPaths });
    }
  }

  sanitizeAudioExportText(value, settings = this.settings) {
    return settings.stripMarkdown
      ? sanitizeTextForSpeech(value, academicOptions(settings))
      : normalizeLineBreaks(value).trim();
  }

  isAudioExportContextCurrent(context) {
    if (context.documentKind === 'web') return this.isWebPageContextCurrent(context);
    const currentFile = this.getCurrentReadableFile();
    if (!currentFile || getPdfFileIdentity(currentFile) !== getPdfFileIdentity(context.file)) {
      return false;
    }
    if (context.documentKind === 'markdown') {
      const view = this.findMarkdownViewForFile(currentFile);
      return Boolean(view && view.editor && String(view.editor.getValue() || '') === context.documentText);
    }
    return getFileMtime(currentFile) === context.fileMtime;
  }

  async extractPdfAudioExportText(context, scope, configuration) {
    await this.activateControlView();
    await this.stopReading({ silent: true, preservePendingActions: true });
    this.pauseRequested = false;

    const sourceLabel = `${context.fileName} (PDF export preparation)`;
    const session = this.createSpeechSession([], sourceLabel, configuration, {
      file: context.file,
      kind: 'audio-export',
      sourceKind: 'pdf',
    });
    this.activeSession = session;
    this.updateStatus('PDF export preparation', {
      canPause: false,
      canNextChunk: false,
      canPreviousChunk: false,
      canSeek: false,
      canStop: true,
      currentChunk: 0,
      currentText: scope === 'from-selection'
        ? `Extracting PDF from page ${context.selectionContext.pageNumber}...`
        : 'Extracting complete PDF text...',
      error: '',
      isPaused: false,
      phase: 'extracting PDF',
      pdfPage: 0,
      pdfPages: 0,
      progress: 0,
      source: sourceLabel,
      status: 'running',
      totalChunks: 0,
    });

    try {
      const selectionContext = scope === 'from-selection' ? context.selectionContext : null;
      const extractedText = await this.extractPdfText(context.file, session, {
        reportProgress: true,
        selectedText: selectionContext ? selectionContext.selectedText : '',
        selectionPosition: selectionContext ? selectionContext.selectionPosition : null,
        startPageNumber: selectionContext ? selectionContext.pageNumber : 1,
      });
      if (!this.isActive(session)) {
        return null;
      }
      if (selectionContext && session.pdfSelectionMatched === false) {
        throw new Error('The selected PDF position could not be matched reliably. Select a slightly longer phrase and try again.');
      }
      const text = this.preparePdfPageSpeechText(extractedText);
      if (!text) {
        throw new Error('No extractable text was found. This PDF may be scanned or image-only; run OCR first and try again.');
      }
      this.updateStatus('PDF export preparation complete', {
        canPause: false,
        canNextChunk: false,
        canPreviousChunk: false,
        canSeek: false,
        canStop: false,
        currentText: previewText(text),
        isPaused: false,
        phase: 'complete',
        progress: 1,
        status: 'complete',
      });
      session.stopped = true;
      this.activeSession = null;
      return text;
    } catch (error) {
      if (this.isActive(session)) {
        const message = getPdfExtractionErrorMessage(error);
        this.updateStatus('PDF export preparation error', {
          canPause: false,
          canNextChunk: false,
          canPreviousChunk: false,
          canSeek: false,
          canStop: false,
          error: message,
          isPaused: false,
          phase: 'error',
          status: 'error',
        });
        await this.writeRuntimeLog('failed', { message });
        if (!this.isActive(session)) return null;
        new Notice(`CozyCat Read Aloud PDF export failed: ${message}`, 10000);
        await this.cancelSessionOperations(session);
        if (this.activeSession === session && this.sequence === session.id) this.activeSession = null;
      }
      return null;
    } finally {
      if (this.settings.cleanupCache) {
        await this.cleanupSessionFiles(session);
      }
    }
  }

  async exportCurrentFileAudio(options = {}) {
    if (this.audioExportActionRunning) {
      new Notice(this.settings.settingsLanguage === 'chinese'
        ? '已有音频导出正在准备或进行，请先完成或取消。' : 'An audio export is already being prepared or running. Finish or cancel it first.', 6000);
      return null;
    }
    this.audioExportActionRunning = true;
    const actionToken = this.webActionSequence = (this.webActionSequence || 0) + 1;
    const pending = this.pendingAudioSynthesis;
    try { return await this.exportCurrentFileAudioOnce({ ...options, actionToken, pending }); }
    finally {
      // A cancelled or invalid resume must not leave a billable task waiting.
      if (pending) await this.discardPendingAudioSynthesis(pending);
      this.audioExportActionRunning = false;
    }
  }

  async exportCurrentFileAudioOnce(options = {}) {
    if (this.hasPendingAudioMerge()) {
      new Notice(
        'CozyCat Read Aloud: a previous export is waiting for "Retry merge only". Retry it first, or use Clear temporary data in settings to discard the kept segments.',
        12000
      );
      return null;
    }
    let context = this.getCurrentAudioExportContext({ notify: true });
    if (!context) {
      return null;
    }
    if (context.documentKind === 'web') context = await this.getWebPageContext(context.webView);
    if (options.actionToken !== this.webActionSequence) return null;
    if (options.expectedDocumentKind && context.documentKind !== options.expectedDocumentKind) {
      new Notice('CozyCat Read Aloud: open a Markdown note before using this action.', 8000);
      return null;
    }

    const insertAfterExport = options.insertAfterExport === true;
    if (insertAfterExport && context.documentKind !== 'markdown') {
      new Notice('CozyCat Read Aloud: PDF or HTML audio can be saved as an attachment. Inserting audio is available for Markdown notes only.', 8000);
      return null;
    }

    const scope = Object.prototype.hasOwnProperty.call(options, 'scope')
      ? normalizeAudioExportScope(options.scope)
      : await this.requestAudioExportScope(context);
    if (!scope) {
      return null;
    }
    if (options.actionToken !== this.webActionSequence) return null;
    if (scope !== 'entire' && !context.hasSelection) {
      new Notice('CozyCat Read Aloud: select text before using the selected-text export scopes.', 8000);
      return null;
    }

    const configuration = this.getSpeechConfiguration();
    if (!configuration) {
      return null;
    }
    const engineDigest = this.audioExportEngineDigest(configuration);
    const extension = getAudioExportExtension(configuration.speechEngine, configuration);
    const exportPlan = await this.getAudioExportTargetPlan(context.file, extension, scope);
    if (options.actionToken !== this.webActionSequence) return null;
    let text = '';
    if (context.documentKind === 'markdown') {
      text = this.sanitizeAudioExportText(selectMarkdownAudioExportText(
        context.documentText,
        context.selectionText,
        context.selectionStart,
        scope,
        this.settings.stripMarkdown
      ));
    } else if (context.documentKind === 'web') {
      text = this.prepareHtmlSpeechText(scope === 'entire' ? context.documentText
        : scope === 'selection' ? context.selectionContext.selectedText
          : context.selectionContext.text.slice(context.selectionContext.startOffset));
    } else if (context.documentKind === 'html') {
      const htmlText = scope === 'entire' ? await this.getHtmlFileText(context.file)
        : scope === 'selection' ? context.selectionContext.selectedText
          : context.selectionContext.text.slice(context.selectionContext.startOffset);
      text = this.prepareHtmlSpeechText(htmlText);
    } else if (scope === 'selection') {
      const selection = await this.withPdfSelectionMath(context.file, context.selectionContext);
      text = this.preparePdfPageSpeechText(preparePdfSelection(selection, this.settings));
    } else {
      text = await this.extractPdfAudioExportText(context, scope, configuration);
      if (!text) {
        return null;
      }
    }

    const termSnapshot = { speechTerms: this.settings.speechTerms, speechTermsEnabled: this.settings.speechTermsEnabled };
    const split = context.documentKind === 'pdf' ? splitPdfSpeechChunks : splitTextForSpeechChunks;
    const exportParts = split(text, configuration.chunkLimits)
      .flatMap(value => fitSpeechParts(value, termSnapshot, Math.max(...configuration.chunkLimits)));
    const chunks = exportParts.map(part => part.source);
    if (!text || !chunks.length) {
      new Notice('CozyCat Read Aloud: nothing readable in the selected export scope.', 6000);
      return null;
    }
    if (options.actionToken !== this.webActionSequence) return null;
    const { pending } = options;
    const sourceIdentity = getPdfFileIdentity(context.file);
    const signature = crypto.createHash('sha256').update(JSON.stringify([
      context.documentKind, sourceIdentity, context.webUrl,
      context.documentText ?? context.fileMtime, scope, scope !== 'entire' ? context.selectionStart : null,
      scope !== 'entire' ? context.selectionText ?? context.selectionContext?.selectedText : null,
      engineDigest, extension, exportParts.map(part => [part.source, part.text]),
    ])).digest('hex');
    const kept = pending ? pending.preparedPaths.length : 0;
    const zh = this.settings.settingsLanguage === 'chinese';
    const canContinue = () => {
      const live = this.getSpeechConfiguration();
      if (!live || this.audioExportEngineDigest(live) !== engineDigest || getPdfFileIdentity(context.file) !== sourceIdentity
        || (pending && (this.pendingAudioSynthesis !== pending || Date.now() >= pending.expiresAt
          || signature !== pending.signature || kept >= chunks.length
          || pending.preparedPaths.some((file, i) => this.audioExportSegmentStamp(file) !== pending.stamps[i])))) {
        new Notice(zh ? '原文、引擎或授权已更改，或临时片段已失效。未发送新请求，请重新导出。'
          : 'Source, engine or permission changed, or kept audio expired. No new requests sent. Start a new export.', 10000);
        return false;
      }
      return true;
    };
    if (pending && !canContinue()) return null;
    const resumeLabel = !kept ? '' : zh
      ? `（继续导出：复用前 ${kept} 段，仅合成剩余 ${chunks.length - kept} 段；取消将删除保留片段）`
      : ` (Resume: reuse ${kept} segments, synthesize only ${chunks.length - kept} remaining. Cancel deletes kept audio.)`;
    const summary = createAudioExportSummary({
      chunkCount: chunks.length - kept,
      documentKind: context.documentKind,
      engineLabel: configuration.engineLabel + resumeLabel,
      fileName: context.fileName,
      insertAfterExport,
      scope,
      speechEngine: configuration.speechEngine,
      localServer: isLocalByokProfile(configuration.byokProfile),
      targetPath: exportPlan.targetPath,
      textLength: exportParts.slice(kept).reduce((total, part) => total + part.text.length, 0),
    });
    if (!await this.requestAudioExportConfirmation(summary)) {
      return null;
    }
    if (termSnapshot.speechTerms !== this.settings.speechTerms || termSnapshot.speechTermsEnabled !== this.settings.speechTermsEnabled) {
      new Notice('Term rules changed. Start export again to review the new estimate. / 术语规则已更改，请重新确认导出。');
      return null;
    }
    if (options.actionToken !== this.webActionSequence) return null;
    if (!this.isAudioExportContextCurrent(context)) {
      new Notice('CozyCat Read Aloud: the active file changed while export was being prepared. Start again to review a new estimate.', 8000);
      return null;
    }

    if (!canContinue()) return null;
    if (pending && context.documentKind === 'web') {
      const current = await this.getWebPageContext(context.webView);
      if (current.documentText !== context.documentText || options.actionToken !== this.webActionSequence) {
        new Notice(zh ? '网页正文已更改，请重新导出。' : 'Web page text changed. Start a new export.');
        return null;
      }
    }
    await this.activateControlView();
    if (options.actionToken !== this.webActionSequence || !this.isAudioExportContextCurrent(context)) return null;
    await this.stopReading({ silent: true, preservePendingActions: true });
    if (options.actionToken !== this.webActionSequence || !this.isAudioExportContextCurrent(context) || !canContinue()) return null;
    this.pauseRequested = false;
    const sourceLabel = `${context.fileName} (${getAudioExportScopeLabel('english', scope)} audio export)`;
    const session = this.createSpeechSession(chunks, sourceLabel, configuration, {
      file: context.file,
      kind: 'audio-export',
      sourceKind: context.documentKind,
    });
    session.audioParts = Object.fromEntries(exportParts.map((part, index) => [index, [part.source]]));
    session.audioSpeechParts = Object.fromEntries(exportParts.map((part, index) => [index, [part.text]]));
    const preparedPaths = pending ? pending.preparedPaths.slice() : [];
    if (pending) {
      clearTimeout(this.audioSynthesisExpiry);
      this.pendingAudioSynthesis = null;
      session.files.push(...preparedPaths);
    }
    this.activeSession = session;
    this.updateStatus(`${configuration.engineLabel} export ${kept}/${chunks.length}`, {
      canPause: false,
      canNextChunk: false,
      canPreviousChunk: false,
      canSeek: false,
      canStop: true,
      currentChunk: kept,
      currentText: previewText(chunks[kept]),
      error: '',
      isPaused: false,
      phase: 'queued',
      progress: kept / chunks.length,
      source: sourceLabel,
      status: 'running',
      totalChunks: chunks.length,
    });
    const temporaryOutputPath = path.join(
      this.cacheDir,
      `${temporaryPrefix(session)}-export.${extension}`
    );
    session.files.push(temporaryOutputPath);
    let exportStage = 'synthesis';
    let synthesisComplete = false;
    const createMergeJob = () => ({
      configuration: {
        engineLabel: configuration.engineLabel,
        prefetchChunks: 0,
        speechEngine: configuration.speechEngine,
      },
      context: {
        documentKind: context.documentKind,
        file: context.file,
        fileName: context.fileName,
      },
      exportPlan: { ...exportPlan },
      extension,
      insertAfterExport,
      preparedPaths: preparedPaths.slice(),
      scope,
      sourceLabel,
      temporaryOutputPath,
    });

    try {
      await this.writeRuntimeLog('audio-export-start', {
        chunks: chunks.length,
        reused: kept,
        documentKind: context.documentKind,
        insertAfterExport,
        scope,
        textLength: text.length,
      });
      new Notice(`${configuration.engineLabel}: synthesizing ${chunks.length - kept} audio segments.`, 6000);
      for (let index = kept; index < chunks.length; index += 1) {
        if (!this.isActive(session)) {
          throw new Error('Audio export stopped.');
        }
        assertSpeechPermission(session, this.settings);
        session.currentChunkIndex = index;
        const prepared = await this.prepareChunk(chunks[index], index, session);
        if (!prepared?.outputPath) throw new Error('Missing synthesized audio segment.');
        preparedPaths.push(prepared.outputPath);
      }
      synthesisComplete = preparedPaths.length === chunks.length;
      if (!this.isActive(session)) {
        throw new Error('Audio export stopped.');
      }

      exportStage = 'merge';
      this.updateStatus(`${configuration.engineLabel} merging audio`, {
        canPause: false,
        canNextChunk: false,
        canPreviousChunk: false,
        canSeek: false,
        canStop: true,
        currentChunk: chunks.length,
        currentText: `Combining ${chunks.length} synthesized segments...`,
        isPaused: false,
        phase: 'synthesizing',
        progress: 0.99,
        status: 'running',
        totalChunks: chunks.length,
      });
      const merged = await mergeAudioFiles(preparedPaths, temporaryOutputPath, extension, {
        cancelled: () => !this.isActive(session),
      });
      if (!this.isActive(session)) {
        throw new Error('Audio export stopped.');
      }
      exportStage = 'finalization';
      return await this.finalizeMergedAudioExport(createMergeJob(), merged, session);
    } catch (error) {
      if (this.isActive(session)) {
        let reportedError = error;
        if (synthesisComplete && preparedPaths.length === chunks.length) {
          const mergeJob = createMergeJob();
          if (this.preservePendingAudioMerge(mergeJob, session)) {
            reportedError = this.createAudioMergeRetryError(
              error,
              preparedPaths.length,
              exportStage === 'merge' ? 'merge' : 'finalization'
            );
          }
        } else if (exportStage === 'synthesis' && preparedPaths.length && !session.accessRevoked
          && this.audioExportEngineDigest(configuration) === engineDigest
          && this.preservePendingAudioSynthesis(signature, preparedPaths, session)) {
          reportedError = new Error(zh
            ? `合成中断，前 ${preparedPaths.length}/${chunks.length} 段临时保留 30 分钟。再次导出相同原文和范围并确认后，仅合成剩余片段。失败请求可能已计费，取消将清除片段。`
            : `Synthesis interrupted. Kept ${preparedPaths.length}/${chunks.length} segments for 30 minutes. Export the same source and scope again to confirm synthesis of only the remainder. Failed requests may have been billed. Cancel discards kept audio.`);
        }
        const message = messageFromError(reportedError);
        this.updateStatus(`${configuration.engineLabel} audio export error`, {
          canPause: false,
          canNextChunk: false,
          canPreviousChunk: false,
          canSeek: false,
          canStop: false,
          currentText: '',
          error: message,
          isPaused: false,
          phase: 'error',
          status: 'error',
        });
        await this.writeRuntimeLog('failed', { stage: exportStage, completed: preparedPaths.length });
        if (!this.isActive(session)) return null;
        new Notice(`CozyCat Read Aloud audio export failed: ${message}`, 10000);
        await this.cancelSessionOperations(session);
        if (this.activeSession === session && this.sequence === session.id) {
          this.activeSession = null;
          this.renderReaderViews();
        }
      }
      return null;
    } finally {
      if (this.sequence !== session.id && this.pendingAudioSynthesis?.preparedPaths === session.preservedAudioPaths) {
        await this.discardPendingAudioSynthesis();
      }
      await this.cleanupSessionFiles(session, { preservePaths: session.preservedAudioPaths });
    }
  }

  async exportCurrentNoteAudio(options = {}) {
    return this.exportCurrentFileAudio({
      ...options,
      expectedDocumentKind: 'markdown',
      scope: Object.prototype.hasOwnProperty.call(options, 'scope') ? options.scope : 'entire',
    });
  }

  async readCurrentNote() {
    const imageFile = this.app.workspace.getActiveFile?.();
    if (/^(png|jpe?g|webp)$/i.test(imageFile?.extension || '')) { openOcr(this, imageFile); return; }
    const webView = this.getCurrentWebPageView();
    if (webView) { await this.readCurrentWebPage(webView); return; }
    const activeFile = this.getCurrentReadableFile();
    if (isHtmlFile(activeFile)) {
      await this.readCurrentHtml(activeFile);
      return;
    }
    if (isPdfFile(activeFile)) {
      await this.readCurrentPdf(activeFile);
      return;
    }

    if (!isMarkdownFile(activeFile)) {
      new Notice('CozyCat Read Aloud: open a Markdown note, PDF or HTML file before reading.', 8000);
      return;
    }

    const view = this.getActiveMarkdownView();
    if (!view) {
      return;
    }

    await this.activateControlView();
    await this.startReading(
      view.editor.getValue(),
      view.file?.basename || 'note',
      { file: view.file, sourceKind: 'markdown' }
    );
  }

  getSavedReadingPosition(file) {
    const filePath = getPdfFileIdentity(file);
    if (!filePath || !this.settings || historyMode(this.settings) === 'off') {
      return null;
    }
    return normalizeReadingPositions(this.settings.readingPositions)[filePath] || null;
  }

  canResumeCurrentFile() {
    const file = this.getCurrentReadableFile();
    return Boolean(this.getSavedReadingPosition(file));
  }

  async resumeCurrentFile() {
    if (!this.settings || historyMode(this.settings) === 'off') {
      new Notice('CozyCat Read Aloud: enable Remember reading position in the plugin settings first.', 8000);
      return;
    }
    const file = this.getCurrentReadableFile();
    const position = this.getSavedReadingPosition(file);
    if (!file || !position) {
      new Notice('CozyCat Read Aloud: no saved reading position for the current file.', 6000);
      return;
    }

    if (this.activeSession?.filePath === position.filePath && this.activeSession.kind !== 'audio-export'
      && !this.activeSession.skipReadingPosition && this.currentAudio) {
      if (this.pauseRequested || this.currentAudio.paused) await this.pauseOrResume();
      return;
    }

    if (isHtmlFile(file)) {
      await this.readCurrentHtml(file, 'entire', { resumePosition: position });
      return;
    }
    if (isPdfFile(file)) {
      if (position.fileMtime && getFileMtime(file) !== position.fileMtime) {
        new Notice('PDF changed. Select a new starting point before reading.', 8000);
        return;
      }
      await this.readCurrentPdf(file, { resumePosition: position });
      return;
    }

    const view = this.getActiveMarkdownView();
    if (!view || getPdfFileIdentity(view.file) !== position.filePath) {
      new Notice('CozyCat Read Aloud: open the saved note before resuming.', 6000);
      return;
    }
    const rawText = view.editor.getValue();
    const clean = value => this.settings.stripMarkdown
      ? sanitizeTextForSpeech(value, academicOptions(this.settings)) : normalizeLineBreaks(value).trim();
    const maskedText = require('./markdown-syntax').maskMarkdownNonSpeech(rawText, { preserveCode: !this.settings.stripMarkdown });
    const fullText = clean(maskedText);
    let resumeSlice = sliceOriginalTextFromReadingPosition(fullText, position);
    if (!resumeSlice.matched && this.settings.stripMarkdown && this.settings.proseBrackets!=='keep') {
      const spokenAnchor=require('@laginae/note-reader-core/prose').proseSpeech(position.anchor || '',this.settings);
      if (spokenAnchor && spokenAnchor!==position.anchor)
        resumeSlice=sliceOriginalTextFromReadingPosition(fullText,{anchor:spokenAnchor});
    }
    if (!resumeSlice.matched) {
      new Notice(this.settings.settingsLanguage === 'chinese'
        ? '原朗读位置已变化，无法可靠定位。请从头朗读或重新选择起点。'
        : 'The saved position changed. Read from the beginning or select a new starting point.', 8000);
      return;
    }
    if (!resumeSlice.text) {
      new Notice('CozyCat Read Aloud: the saved position is no longer readable.', 6000);
      return;
    }
    const configuration = this.getSpeechConfiguration();
    if (!configuration) return;
    const readingChunks = splitResumedChunks(resumeSlice.text, configuration.chunkLimits,
      this.settings.persistentAudioCache ? position.cachedAudio : null);
    const markdownSource = buildMarkdownSource(rawText,
      [fullText.slice(0, resumeSlice.offset), ...readingChunks], clean,
      { filePath: file.path, maskedText, preparedText: fullText });
    if (markdownSource) markdownSource.ranges.shift();
    await this.activateControlView();
    await this.startReading(resumeSlice.text, `${file.basename || file.name || 'note'} (resumed)`, {
      file,
      sourceKind: 'markdown',
      readingChunks,
      markdownSource,
      resumePosition: position,
    });
  }

  async clearReadingPositions() {
    this.settings.readingPositions = {};
    await this.saveSettings();
    this.renderReaderViews();
    new Notice(getSettingsUiText(this.settings.settingsLanguage).positionsClearedNotice);
  }

  async saveSessionReadingPosition(session) {
    if (
      !session
      || !this.settings
      || historyMode(this.settings) === 'off'
      || !session.filePath
      || session.skipReadingPosition
      || session.kind === 'audio-export'
      || !['markdown', 'pdf', 'html'].includes(session.sourceKind)
      || !session.chunks.length
      || !Number.isInteger(session.currentChunkIndex)
    ) {
      return false;
    }
    let chunkIndex = Math.max(0, Math.min(session.chunks.length - 1, session.currentChunkIndex));
    if (session.lastCompletedChunkIndex === chunkIndex && chunkIndex + 1 < session.chunks.length) {
      chunkIndex += 1;
    }
    const chunk = session.chunks[chunkIndex];
    const anchor = createReadingAnchor(chunk);
    if (!anchor) {
      return false;
    }
    const audio = this.activeSession === session && chunkIndex === session.currentChunkIndex && !session.seekTarget ? this.currentAudio : null;
    const partIndex = session.currentPartIndex || 0;
    const audioTime = audio?.currentTime || 0;
    const cachedAudio = this.settings.persistentAudioCache && validAudioId(audio?.noteReaderAudioId)
      && Number.isFinite(audio.duration) && audioTime > 0 && audioTime < audio.duration && !audio.ended && audio.noteReaderSessionId === session.id
      && audio.noteReaderChunkIndex === chunkIndex && audio.noteReaderPartIndex === partIndex
      && !Number.isInteger(session.requestedChunkIndex) && !session.chunkFootnotes?.[chunkIndex]
      && (!session.pdfContentScope || session.pdfContentScope === 'body')
      ? cachedAudioCheckpoint(chunk, audio.noteReaderAudioId, speechPartOffset(chunk, getSpeechParts(session, chunkIndex), partIndex),
        session.openingChunks?.has(chunkIndex), session.bridgeLimits?.[chunkIndex]) : null;
    this.settings.readingPositions = upsertReadingPosition(this.settings.readingPositions, {
      anchor, audioTime, partIndex, cachedAudio,
      chunkIndex,
      fileMtime: session.fileMtime,
      filePath: session.filePath,
      kind: session.sourceKind,
      pageNumber: session.sourceKind === 'pdf'
        ? ((Array.isArray(session.chunkPageNumbers) && session.chunkPageNumbers[chunkIndex]) || 1)
        : null,
      updatedAt: Date.now(),
    });
    await this.persistReadingPosition();
    this.renderReaderViews();
    return true;
  }

  async persistReadingPosition() {
    if (historyMode(this.settings) !== 'persistent') return;
    await savePreferences(this, settingsForStorage(this.settings));
  }

  async clearSessionReadingPosition(session) {
    if (!session || !session.filePath || !this.settings || historyMode(this.settings) === 'off') {
      return false;
    }
    const current = normalizeReadingPositions(this.settings.readingPositions);
    if (!current[session.filePath]) {
      return false;
    }
    this.settings.readingPositions = removeReadingPosition(current, session.filePath);
    await this.persistReadingPosition();
    this.renderReaderViews();
    return true;
  }

  async readCurrentPdfFromSelection(pdfFile = null) {
    const file = pdfFile || (
      typeof this.app.workspace.getActiveFile === 'function'
        ? this.app.workspace.getActiveFile()
        : null
    );
    if (!isPdfFile(file)) {
      new Notice('CozyCat Read Aloud: no active PDF file.');
      return;
    }

    return this.readPdfRange(file, this.getPdfSelectionForFile(file), 'from-selection');
  }

  getSpeechConfiguration() {
    const speechEngine = normalizeSpeechEngine(this.settings.speechEngine);
    const engineLabel = getSpeechEngineLabel(this.settings);
    const scriptPath = String(this.settings.scriptPath || '').trim();
    if (speechEngine === 'unconfigured') {
      new Notice(translateInterface(this.settings.settingsLanguage,
        'Choose and configure a speech engine in CozyCat Read Aloud settings before reading.',
        '请先在 CozyCat Read Aloud 设置中选择并配置语音引擎。'), 8000);
      return null;
    }
    if (speechEngine === 'byok-tts') {
      const profile = getByokProfile(this.settings);
      const error = getByokConfigurationError(profile)
        || (needsByokCredential(profile) && getRemoteCredentialConfigurationError(profile, this.vaultBasePath, this.app, 'BYOK API'));
      if (error) { new Notice(error, 10000); return null; }
    }
    if (speechEngine === 'system-tts' && !systemSpeechAvailable()) {
      new Notice(this.settings.settingsLanguage === 'chinese'
        ? '系统本地语音目前仅支持 Windows 和 macOS。' : systemSpeechError('unavailable').message, 8000);
      return null;
    }
    if (speechEngine === 'mimo-tts') {
      if (this.settings.mimoConsent !== true) {
        new Notice(translateInterface(this.settings.settingsLanguage, 'MiMo TTS: enable online processing consent in settings before reading. Text is sent to Xiaomi; ZDR is not confirmed.',
          'MiMo TTS：请先在设置中允许在线处理。文本会发送给小米，尚未确认零数据保留（ZDR）。'), 10000);
        return null;
      }
      const error = getRemoteCredentialConfigurationError({
        credentialSource: this.settings.mimoCredentialSource,
        secretName: this.settings.mimoSecretName,
        keyPath: this.settings.mimoKeyPath,
      }, this.vaultBasePath, this.app, 'MiMo API');
      if (error) {
        new Notice(`MiMo TTS: ${error}`, 10000);
        return null;
      }
    }
    if (speechEngine === 'edge-tts' && !hasEdgeTtsConsent(this.settings)) {
      new Notice(translateInterface(this.settings.settingsLanguage, 'Edge TTS sends text to Microsoft. Enable online processing consent in the plugin settings before reading.',
        'Edge TTS 会将文本发送给微软。朗读前请在插件设置中允许在线处理。'), 10000);
      return null;
    }
    if (speechEngine === 'azure-speech' && !hasAzureSpeechConsent(this.settings)) {
      new Notice(translateInterface(this.settings.settingsLanguage, 'Azure Speech sends text to your Microsoft Azure Speech resource. Enable Azure online processing consent before reading.',
        'Azure Speech 会将文本发送到你的 Microsoft Azure Speech 资源。朗读前请先允许 Azure 在线处理。'), 10000);
      return null;
    }
    if (speechEngine === 'azure-speech') {
      const configurationError = getAzureSpeechConfigurationError(this.settings, this.vaultBasePath, this.app);
      if (configurationError) {
        new Notice(`Azure Speech: ${configurationError}`, 10000);
        return null;
      }
    }
    if (speechEngine === 'openrouter-tts' && !hasOpenRouterConsent(this.settings)) {
      new Notice(translateInterface(this.settings.settingsLanguage, 'OpenRouter TTS sends text to OpenRouter and an eligible upstream provider. Enable OpenRouter online processing consent before reading.',
        'OpenRouter TTS 会将文本发送给 OpenRouter 及符合条件的上游服务商。朗读前请先允许 OpenRouter 在线处理。'), 10000);
      return null;
    }
    if (speechEngine === 'openrouter-tts') {
      const configurationError = getOpenRouterConfigurationError(this.settings, this.vaultBasePath, this.app);
      if (configurationError) {
        new Notice(`OpenRouter TTS: ${configurationError}`, 10000);
        return null;
      }
    }
    if (speechEngine === 'local-cosyvoice' && (!validWrapper(scriptPath) || !fs.existsSync(scriptPath))) {
      new Notice(wrapperError(this.settings.settingsLanguage), 8000);
      return null;
    }

    return {
      chunkLimits: getChunkLimitsForSpeechEngine(this.settings, speechEngine),
      byokProfile: speechEngine === 'byok-tts' ? { ...getByokProfile(this.settings) } : null,
      engineLabel,
      prefetchChunks: getSynthesisPrefetchCount(this.settings, speechEngine),
      speechEngine,
      systemVoice: normalizeSystemVoice(this.settings[getSystemVoiceKey()]),
    };
  }

  createSpeechSession(chunks, sourceLabel, configuration, options = {}) {
    if (configuration.byokProfile) assertByokAuthorized(configuration.byokProfile, this.settings);
    const initialChunks = Array.isArray(chunks) ? chunks.slice() : [];
    const id = ++this.sequence;
    return {
      chunkWaiters: new Set(),
      operationWaiters: new Set(),
      chunkPageNumbers: initialChunks.map(() => null),
      chunks: initialChunks,
      currentChunkIndex: null,
      engineLabel: configuration.engineLabel,
      fileMtime: getFileMtime(options.file),
      filePath: getPdfFileIdentity(options.file),
      files: [],
      id,
      kind: options.kind || 'text',
      lastCompletedChunkIndex: null,
      pdfLoadingTask: null,
      pdfSelectionMatched: null,
      prefetchChunks: configuration.prefetchChunks,
      prepareAvailableChunks: null,
      bufferMode: isOnlineSpeechEngine(configuration.speechEngine, this.settings) && configuration.prefetchChunks > 0
        ? listeningMode(this.settings) : 'on-demand',
      producerError: null,
      productionComplete: options.productionComplete !== false,
      requestedChunkIndex: null,
      sourceLabel,
      sourceKind: options.sourceKind || '',
      markdownSource: options.markdownSource || null,
      speechEngine: configuration.speechEngine,
      synthesisSpeed: effectiveSynthesisSpeed({ ...this.settings, speechEngine: configuration.speechEngine }),
      smartQuickStart: this.settings.smartQuickStart !== false,
      rapidQuickStart: this.settings.rapidQuickStart === true,
      synthesisSettings: { ...this.settings, byokProfiles: configuration.byokProfile
        ? [{ ...configuration.byokProfile }] : (this.settings.byokProfiles || []).map(profile => ({ ...profile })), readingPositions: {} },
      systemVoice: configuration.systemVoice || '',
      speechPartLimit: Math.max(...(configuration.chunkLimits || [800])),
      systemSpeechControllers: new Set(),
      realtimeControllers: new Set(),
      speechStarted: false,
      stopped: false,
      taskState: createTaskState(id, options.kind === 'pdf-progressive' ? 'extracting' : 'queued'),
      totalChunks: initialChunks.length,
    };
  }

  transitionSessionPhase(session, phase) {
    if (!session || !session.taskState || !phase) {
      return;
    }
    const taskPhase = phase === 'extracting PDF' ? 'extracting' : phase;
    try {
      session.taskState = transitionTaskState(session.taskState, taskPhase, session.id);
    } catch (error) {
      console.warn(`[${PLUGIN_ID}] Reading task state transition was rejected`, error);
    }
  }

  notifySessionChunkWaiters(session) {
    session?.wakePdfProducer?.();
    if (!session || !(session.chunkWaiters instanceof Set)) {
      return;
    }
    const waiters = Array.from(session.chunkWaiters);
    session.chunkWaiters.clear();
    for (const wake of waiters) {
      wake();
    }
  }

  notifySessionNavigation(session) {
    session?.wakePlayback?.();
    if (Number.isInteger(session?.requestedChunkIndex)) {
      session.practice?.interrupt();
      session.gapUntil = 0;
      session.cancelGap?.();
      session.readingWait?.end(session.readingWait.target,false);
      session.readingWait?.wake();
      this.playbackTimings?.begin('jumpToPlaying');
      session.preparationPool?.select(`${session.requestedChunkIndex}:${session.requestedPartIndex || 0}`);
      session.preparationPool?.pause(this.pauseRequested);
    }
    this.notifySessionChunkWaiters(session);
    for (const wake of Array.from(session?.operationWaiters || [])) wake();
  }

  async waitForSessionOperation(session, operation, target = null) {
    // Navigation interrupts the wait, not the cached synthesis request.
    session.operationWaiters ||= new Set();
    const navigationPending = () => Number.isInteger(session.requestedChunkIndex)
      && (!target || session.requestedChunkIndex !== target.index || (session.requestedPartIndex || 0) !== target.part);
    let wake;
    const interrupted = new Promise((resolve) => {
      wake = () => resolve(null);
      session.operationWaiters.add(wake);
    });
    try {
      if (!this.isActive(session) || navigationPending()) wake();
      return await Promise.race([interrupted, operation]);
    } catch (error) {
      if (!this.isActive(session) || navigationPending()) return null;
      throw error;
    } finally {
      session.operationWaiters.delete(wake);
    }
  }

  appendSessionChunks(session, chunks, options = {}) {
    if (!this.isActive(session) || !Array.isArray(chunks)) {
      return 0;
    }
    const readableChunks = chunks
      .map((chunk) => {
        const detailed = chunk && typeof chunk === 'object' && Object.prototype.hasOwnProperty.call(chunk, 'text');
        const text = String(detailed ? chunk.text : chunk || '').trim();
        const pageNumber = detailed && chunk.metadata
          ? Math.max(1, Math.floor(Number(chunk.metadata.pageNumber) || 1))
          : (options.pageNumber ? Math.max(1, Math.floor(Number(options.pageNumber) || 1)) : null);
        return text ? { pageNumber, text, footnote: Boolean(chunk.metadata?.footnote) } : null;
      })
      .filter(Boolean);
    if (!readableChunks.length) {
      return 0;
    }

    session.chunks.push(...readableChunks.map((chunk) => chunk.text));
    session.chunkPageNumbers.push(...readableChunks.map((chunk) => chunk.pageNumber));
    session.chunkFootnotes ||= session.chunks.slice(0, -readableChunks.length).map(() => false);
    session.chunkFootnotes.push(...readableChunks.map((chunk) => chunk.footnote));
    session.totalChunks = session.chunks.length;
    const currentChunk = this.readerState.currentChunk;
    this.setReaderState({
      ...getChunkNavigationState(currentChunk, session.totalChunks),
      totalChunks: session.totalChunks,
      ...(currentChunk > 0 && session.kind !== 'audio-export' ? {
        progress: progressAt(session, currentChunk - 1, this.getSegmentTiming().fraction, session.totalChunks),
      } : {}),
    });
    this.notifySessionChunkWaiters(session);
    if (typeof session.prepareAvailableChunks === 'function') {
      session.prepareAvailableChunks();
    }
    return readableChunks.length;
  }

  completeSessionChunks(session) {
    session.productionComplete = true;
    session.totalChunks = session.chunks.length;
    this.notifySessionChunkWaiters(session);
  }

  failSessionChunks(session, error) {
    session.producerError = error instanceof Error ? error : new Error(messageFromError(error));
    session.productionComplete = true;
    this.notifySessionChunkWaiters(session);
  }

  async waitForSessionChunk(session, index) {
    while (
      this.isActive(session)
      && index >= session.chunks.length
      && !session.productionComplete
      && !session.producerError
      && !Number.isInteger(session.requestedChunkIndex)
    ) {
      await new Promise((resolve) => {
        const wake = () => {
          session.chunkWaiters.delete(wake);
          resolve();
        };
        session.chunkWaiters.add(wake);
      });
    }

    if (session.producerError) {
      throw session.producerError;
    }
    return index < session.chunks.length ? session.chunks[index] : null;
  }

  openPdfOutline(file) {
    if (isPdfFile(file)) {
      if (this.pdfOutlineModal?.file === file && !this.pdfOutlineModal.closed) return;
      this.pdfOutlineModal?.close();
      this.pdfOutlineModal = new PdfOutlineModal(this, file);
      this.pdfOutlineModal.open();
    }
  }

  openPdfPagePreview(view, selected=false) {
    const { pdfPagePreviewRequest, PdfPagePreviewModal } = require('./pdf-page-preview');
    const request = pdfPagePreviewRequest(view);
    if (!request) {
      new Notice(translateInterface(this.settings.settingsLanguage, 'The PDF page is not ready.', 'PDF 页面尚未就绪。'));
      return;
    }
    if (selected) {
      const selection=this.getPdfSelectionForFile(request.file);
      if (!selection?.selectionLayout?.length || selection.filePath!==request.path || selection.fileMtime!==getFileMtime(request.file)) {
        new Notice(translateInterface(this.settings.settingsLanguage,'Select the text in this PDF again.','请在本 PDF 中重新选中文字。')); return;
      }
      request.selection=selection;
      request.pageNumber=selection.pageNumber;
    }
    this.pdfPagePreviewModal?.close();
    this.pdfPagePreviewModal = new PdfPagePreviewModal(this, request);
    this.pdfPagePreviewModal.open();
  }

  async readCurrentPdf(pdfFile = null, options = {}) {
    const preparationStarted = (this.playbackTimings ||= new PlaybackTimings()).now();
    const file = pdfFile || (
      typeof this.app.workspace.getActiveFile === 'function'
        ? this.app.workspace.getActiveFile()
        : null
    );
    if (!isPdfFile(file)) {
      new Notice('CozyCat Read Aloud: no active PDF file.');
      return;
    }
    const outlineRange = options.outlineRange || null;
    if (outlineRange && file.stat.mtime !== outlineRange.fileMtime) throw new Error('PDF changed. Reopen the outline.');

    const selectionContext = options && options.selectionContext
      && getPdfFileIdentity(file) === options.selectionContext.filePath
      ? options.selectionContext
      : null;
    const resumePosition = !selectionContext && !outlineRange && options.resumePosition
      && getPdfFileIdentity(file) === options.resumePosition.filePath
      ? options.resumePosition
      : null;
    const startContext = selectionContext || (resumePosition ? {
      filePath: resumePosition.filePath,
      pageNumber: resumePosition.pageNumber,
      selectedText: resumePosition.anchor,
    } : null);

    const configuration = this.getSpeechConfiguration();
    if (!configuration) {
      return;
    }

    const startIntent = this.readingStartSequence = (this.readingStartSequence || 0) + 1;
    if (!options.keepControls) await this.activateControlView();
    if (startIntent !== this.readingStartSequence) return;
    await this.stopReading({ silent: true, deferCleanup: true, preserveReadingStart: true });
    if (startIntent !== this.readingStartSequence) return;
    this.pauseRequested = false;

    const sourceLabel = file.basename || file.name || 'PDF';
    const readingSourceLabel = resumePosition
      ? `${sourceLabel} (resumed PDF)`
      : selectionContext
        ? `${sourceLabel} (PDF from selection)`
        : `${sourceLabel} (PDF)`;
    const session = this.createSpeechSession([], readingSourceLabel, configuration, {
      file,
      kind: 'pdf-progressive',
      productionComplete: false,
      sourceKind: 'pdf',
    });
    session.pdfOutlineRange = outlineRange;
    session.pdfOutline = this.pdfOutlineCache?.get(file)?.model;
    session.preparationStarted = preparationStarted;
    session.resumingPosition = Boolean(resumePosition);
    session.resumePosition = this.settings.persistentAudioCache && resumePosition?.cachedAudio ? resumePosition : null;
    session.pdfContentScope = ['glossary', 'footnotes'].includes(options.contentScope) ? options.contentScope : 'body';
    this.activeSession = session;
    this.updateStatus('PDF text extraction', {
      canPause: false,
      canNextChunk: false,
      canPreviousChunk: false,
      canSeek: false,
      canStop: true,
      currentChunk: 0,
      currentText: startContext
        ? `Loading PDF text from page ${startContext.pageNumber}...`
        : 'Loading PDF text...',
      error: '',
      isPaused: false,
      phase: 'extracting PDF',
      pdfPage: 0,
      pdfPages: 0,
      progress: 0,
      source: sourceLabel,
      status: 'running',
      totalChunks: 0,
    });

    session.producerPromise = this.producePdfSpeechChunks(
      file,
      session,
      startContext,
      configuration.chunkLimits
    ).then(() => {
      this.completeSessionChunks(session);
    }).catch((error) => {
      this.failSessionChunks(session, error);
    });

    const prefetchNotice = session.bufferMode === 'continuous'
      ? 'Continuous listening may prepare up to 3 future audio parts / 900 speech characters.' : configuration.prefetchChunks > 0
      ? 'Up to one next chunk may be prepared early.'
      : 'Audio is synthesized only as needed.';
    if (!visiblePlaybackStatus(this)) {
      new Notice(`${configuration.engineLabel}: progressively reading ${readingSourceLabel}. ${prefetchNotice}`, 6000);
    }
    const playback = this.runSpeechSession(session);
    options.onStarted?.();
    await playback;
  }

  preparePdfPageSpeechText(pageText, settings = this.settings) {
    return settings.stripMarkdown ? speechText.sanitizeExtractedTextForSpeech(pageText, settings) : normalizeLineBreaks(pageText).trim();
  }

  async producePdfSpeechChunks(file, session, selectionContext, chunkLimits) {
    let chunker;
    const isCurrent = () => this.isActive(session) && !session.pdfPlaybackEnded && !session.producerError;
    const checkpoint = session.resumePosition?.cachedAudio;
    const savedAnchor = session.resumingPosition ? selectionContext?.selectedText : '';
    let inFootnotes = false;
    let readableTextLength = 0;
    let selectionFallbackNotified = false;

    await this.extractPdfText(file, session, {
      collectText: false,
      limitReadAhead: true,
      isCurrent,
      onPageText: async (pageText, pageInfo) => {
        if (!isCurrent()) {
          return;
        }
        const settings = session.synthesisSettings || this.settings;
        let text = this.preparePdfPageSpeechText(pageText, settings);
        if (!chunker && savedAnchor) {
          const match = pageInfo.pageNumber === selectionContext.pageNumber && slicePdfReadingPosition(text, { anchor: savedAnchor });
          if (!match?.matched) throw new Error(translateInterface(settings.settingsLanguage,
            'Saved PDF position could not be matched. Select a new starting point.', '无法可靠定位上次的 PDF 朗读位置，请重新选择起点。'));
          text = match.text;
          session.pdfResumeAnchorMatched = true;
        }
        if (!chunker) {
          inFootnotes = Boolean(pageInfo.footnote);
          chunker = createPdfSpeechChunker(chunkLimits, checkpoint && session.pdfResumeAnchorMatched && !inFootnotes
            ? { length: checkpoint.length, matches: text => sameCheckpointChunk(text, checkpoint) } : null);
        } else if (Boolean(pageInfo.footnote) !== inFootnotes) {
          this.appendSessionChunks(session, chunker.finish());
          chunker = createPdfSpeechChunker(chunkLimits);
          inFootnotes = Boolean(pageInfo.footnote);
        }
        readableTextLength += text.length;
        this.appendSessionChunks(session, chunker.push(text, { pageNumber: pageInfo.pageNumber, footnote: inFootnotes }));

        if (
          selectionContext
          && pageInfo.pageNumber === selectionContext.pageNumber
          && session.pdfSelectionMatched === false
          && !selectionFallbackNotified
        ) {
          selectionFallbackNotified = true;
          new Notice(
            `CozyCat Read Aloud PDF: the selected text could not be matched exactly. Reading from the start of page ${selectionContext.pageNumber}.`,
            10000
          );
        }
      },
      reportProgress: true,
      outlineRange: session.pdfOutlineRange,
      contentScope: session.pdfContentScope,
      selectedText: !savedAnchor && selectionContext ? selectionContext.selectedText : '',
      selectionPosition: selectionContext ? selectionContext.selectionPosition : null,
      startPageNumber: session.pdfOutlineRange?.startPage || (selectionContext ? selectionContext.pageNumber : 1),
      sentenceStart: selectionContext?.sentenceStart === true,
      strictMatch: selectionContext?.strictMatch === true,
    });

    if (!isCurrent()) {
      return;
    }
    if (chunker) this.appendSessionChunks(session, chunker.finish());
    if (!readableTextLength || !session.chunks.length) {
      if (session.pdfContentScope === 'glossary' || session.pdfContentScope === 'footnotes') {
        const zh = this.settings.settingsLanguage === 'chinese';
        throw new Error(session.pdfContentScope === 'glossary'
          ? (zh ? '未可靠识别到术语表。可选中相应文字，使用“仅选中文字”。' : 'No glossary was reliably identified. Select its text and use Selection only.')
          : (zh ? '未可靠识别到脚注。可选中相应文字，使用“仅选中文字”。' : 'No footnotes were reliably identified. Select their text and use Selection only.'));
      }
      throw new Error('No extractable text was found. This PDF may be scanned or image-only; run OCR first and try again.');
    }
  }

  async extractPdfText(file, session, options = {}) {
    const settings = session.synthesisSettings || this.settings;
    const isCurrent = typeof options.isCurrent === 'function' ? options.isCurrent : () => this.isActive(session);
    if (!isPdfFile(file)) {
      throw new Error('The active file is not a PDF.');
    }
    if (Number(file.stat && file.stat.size) > PDF_MAX_BYTES) {
      throw new Error('This PDF is larger than 200 MB. Split or compress it before reading.');
    }
    if (typeof loadPdfJs !== 'function') {
      throw new Error('PDF text extraction is unavailable in this Obsidian version. Update Obsidian and try again.');
    }
    if (!this.app.vault || typeof this.app.vault.readBinary !== 'function') {
      throw new Error('Obsidian could not read the active PDF.');
    }

    const [pdfjsLib, binary] = await Promise.all([
      loadPdfJs(),
      this.app.vault.readBinary(file),
    ]);
    if (!isCurrent()) {
      return '';
    }
    if (!pdfjsLib || typeof pdfjsLib.getDocument !== 'function') {
      throw new Error('Obsidian PDF.js did not load correctly.');
    }

    const data = binary instanceof Uint8Array
      ? new Uint8Array(binary.buffer, binary.byteOffset, binary.byteLength)
      : new Uint8Array(binary);
    const loadingTask = pdfjsLib.getDocument(require('./pdf-document-options').pdfDocumentOptions(data));
    session.pdfLoadingTask = loadingTask;
    let pdfDocument = null;

    try {
      pdfDocument = await loadingTask.promise;
      if (!isCurrent()) {
        return '';
      }

      const totalPages = Math.max(0, Math.floor(Number(pdfDocument.numPages) || 0));
      if (!totalPages) {
        throw new Error('This PDF contains no readable pages.');
      }
      if (totalPages > PDF_MAX_PAGES) {
        throw new Error(`This PDF has more than ${PDF_MAX_PAGES} pages. Split it before reading.`);
      }

      const onlyPage = options.onlyPageNumber;
      if (onlyPage != null && (!Number.isSafeInteger(onlyPage) || onlyPage < 1 || onlyPage > totalPages)) {
        throw new Error('The requested PDF page is unavailable.');
      }
      const requestedStartPage = onlyPage ?? (Math.floor(Number(options.startPageNumber) || 1));
      const startPageNumber = Math.max(1, Math.min(totalPages, requestedStartPage));
      const selectedText = String(options.selectedText || '').trim();

      const collectText = options.collectText !== false;
      const onPageText = typeof options.onPageText === 'function' ? options.onPageText : null;
      const reportProgress = options.reportProgress !== false;
      const progressive = session.kind === 'pdf-progressive';
      if (!onPageText) {
        session.totalChunks = totalPages;
      }
      const pageTexts = [];
      const delayedNotes = [];
      const contentScope = options.contentScope || 'body';
      const footnoteMode = contentScope === 'glossary' ? 'inline' : contentScope === 'footnotes' ? 'footnotes' : normalizeFootnoteMode(options.footnoteMode ?? settings?.pdfFootnoteMode);
      const skipHeaders = settings?.pdfSkipHeaders === true;
      const { needsFootnoteRules } = require('./pdf-footnotes');
      const { hasGlossaryHeading, tableRegions } = require('./pdf-ancillary');
      const { pdfPageBounds, needsGraphics, paperChanges, mergePaperChanges } = require('./pdf-paper');
      const samples = new Map();
      const endPageNumber = onlyPage ?? Math.min(totalPages, options.outlineRange?.endPage || totalPages);
      let repeatedHeaders = new Set();
      if (skipHeaders) {
        // Include two odd/even pairs even when the first sheet is a cover.
        const first = Math.max(1,Math.min(startPageNumber,totalPages-4));
        for (let n = first; n <= Math.min(first+4,totalPages); n++) {
          if (!isCurrent()) return '';
          let sample;
          try {
            sample = await pdfDocument.getPage(n);
            const { items } = await sample.getTextContent();
            const viewport = sample.getViewport?.({ scale: 1 });
            samples.set(n,{ pageNumber:n, items, viewport, layout:extractPdfTextLayout(items,{viewport}) });
          } catch (error) {
            if (n >= startPageNumber && n <= endPageNumber) throw error;
          } finally { sample?.cleanup?.(); }
        }
        if (!isCurrent()) return '';
        repeatedHeaders = recurringEdges([...samples.values()]);
        for (const n of samples.keys()) if (n < startPageNumber || n > endPageNumber) samples.delete(n);
      }
      let textLength = 0;
      const pdfEncodingContext = new Set();

      for (let pageNumber = startPageNumber; pageNumber <= endPageNumber; pageNumber += 1) {
        while (options.limitReadAhead && isCurrent()
          && pdfReadAheadFull(session, pageNumber, startPageNumber, endPageNumber, this.pauseRequested)) {
          await waitForPdfProgress(session);
        }
        if (!isCurrent()) {
          return '';
        }

        if (progressive) {
          session.pdfPageProgress = { pdfPage: pageNumber, pdfPages: totalPages };
          if (reportProgress && this.readerState.phase === 'extracting PDF' && !this.pauseRequested) {
            this.setReaderState({ ...session.pdfPageProgress,
              ...(!Number.isInteger(session.currentChunkIndex) ? { currentText: `Extracting page ${pageNumber} of ${totalPages}...` } : {}) });
          }
        } else if (reportProgress && !session.speechStarted) {
          this.updateStatus(`PDF page ${pageNumber}/${totalPages}`, {
            canPause: false,
            canNextChunk: false,
            canPreviousChunk: false,
            canSeek: false,
            canStop: true,
            currentChunk: onPageText ? 0 : pageNumber - 1,
            currentText: `Extracting page ${pageNumber} of ${totalPages}...`,
            phase: 'extracting PDF',
            progress: (pageNumber - 1) / totalPages,
            status: 'running',
            totalChunks: onPageText ? session.totalChunks : totalPages,
          });
        }

        let page = null;
        try {
          page = await pdfDocument.getPage(pageNumber);
          if (!isCurrent()) {
            return '';
          }
          const sample = samples.get(pageNumber);
          samples.delete(pageNumber);
          const textContent = sample || await page.getTextContent();
          if (!isCurrent()) {
            return '';
          }
          const viewport = sample?.viewport || page.getViewport?.({ scale: 1 });
          const box = pdfPageBounds(viewport);
          const pageLayout = sample?.layout || extractPdfTextLayout(textContent.items, { viewport });
          const needPaper = contentScope === 'body' && footnoteMode !== 'footnotes' && needsGraphics(pageLayout);
          const needBars = settings?.academicMathMode !== 'skip' && settings?.mathReadingLanguage !== 'skip'
            && textContent.items.some(item=>/[\u{1d400}-\u{1d7ff}]/u.test(item.str));
          const needRules = (footnoteMode !== 'inline' && needsFootnoteRules(pageLayout,viewport,pageNumber))
            || ((contentScope === 'glossary' || settings?.pdfIncludeGlossary !== true) && hasGlossaryHeading(pageLayout));
          let bars, paper;
          const rules = box && (needRules || needBars || needPaper) ? await footnoteRules(page, pdfjsLib.OPS, (list,evidence) => {
            if (needBars) bars = require('./pdf-math-bars').pdfBarOffsets(textContent.items, list, pdfjsLib.OPS, evidence);
            if (needPaper) paper = paperChanges(pageLayout, textContent.items, list, pdfjsLib.OPS, settings, evidence);
          }) : [];
          if (!isCurrent()) return '';
          const partition = footnoteMode === 'inline' ? null : partitionFootnotes(textContent.items, viewport, rules,
            { pageNumber, layout: pageLayout });
          const ancillary = ancillaryLayout(textContent.items, viewport, rules, skipHeaders ? repeatedHeaders : new Set(), pageLayout);
          const hasTable = paper && [...paper.values()].some(mark => mark.kind === 'table');
          const omittedRegions = [...(skipHeaders ? ancillary.headers : []),
            ...(contentScope !== 'glossary' && settings?.pdfIncludeGlossary !== true ? ancillary.glossary : []),
            ...(box && contentScope === 'body' && footnoteMode !== 'footnotes' && !hasTable
              ? tableRegions(ancillary.layout,box,settings,numericTableRegions) : [])];
          if (!isCurrent()) return '';
          const mathChanges = pdfMathChanges(pageLayout, textContent.items, settings, pdfFontNames(page, textContent.items), pdfEncodingContext, bars);
          let highlightPage;
          if (progressive) {
            session.pdfHighlightPages ||= new (require('./pdf-highlight-pages').PdfHighlightPageStore)(12);
            highlightPage = {
              viewport: viewport ? { width: viewport.width, height: viewport.height,
                transform: viewport.transform ? Array.from(viewport.transform) : undefined } : null,
              items: textContent.items.filter(item => item.str?.trim()).map(item => ({
                str: item.str, width: item.width, height: item.height, transform: Array.from(item.transform || []),
              })),
              footnoteRegions: partition?.regions || [],
              footnoteMode,
              omittedRegions,
              glossaryRegions: ancillary.glossary,
              contentScope,
            };
          }
          let pageText = pageLayout.text;
          let rangeStart = 0;
          if (options.outlineRange) {
            const range = options.outlineRange;
            if (file.stat.mtime !== range.fileMtime) throw new Error('PDF changed. Reopen the outline.');
            rangeStart = pageNumber === range.startPage ? range.startOffset : 0;
            pageText = pageText.slice(rangeStart,
              pageNumber === range.endPage ? range.endOffset : undefined);
          }
          if (selectedText && pageNumber === startPageNumber) {
            const selectionSlice = slicePdfTextFromSelection(pageText, selectedText, {
              layout: pageLayout,
              selectionPosition: options.selectionPosition,
              sentenceStart: options.sentenceStart,
              strictMatch: options.strictMatch,
              preserveSource: true,
            });
            rangeStart += pageText.length - selectionSlice.text.length;
            pageText = selectionSlice.text;
            session.pdfSelectionMatched = selectionSlice.matched;
            if (options.strictMatch && !selectionSlice.matched) throw new Error(settings.settingsLanguage === 'chinese'
              ? '无法可靠定位 PDF 起读位置，请重新选择文字后重试。'
              : 'Unable to locate the PDF starting point reliably. Select the text again.');
          }
          let noteText = '';
          if (partition?.regions.length || omittedRegions.length || contentScope === 'glossary') {
            const inRegions = regions => pageLayout.lines.filter(line=>regions.some(region=>insidePdfRegion(line,region)));
            const selected = contentScope === 'glossary' ? inRegions(ancillary.glossary) : partition?.notes.lines || [];
            const separated = splitFootnotesInRange(pageText, {layout:pageLayout,notes:{lines:selected}},
              rangeStart, new Set(inRegions(omittedRegions)));
            if (contentScope !== 'glossary') noteText = separated.notes;
            pageText = contentScope === 'glossary' ? separated.notes : separated.body;
          }
          if (footnoteMode === 'footnotes') pageText = noteText;
          const spokenChanges = mergePaperChanges(pageLayout, paper, mathChanges, pageText);
          if (highlightPage) {
            session.pdfHighlightPages.protect?.(session.chunkPageNumbers?.[session.currentChunkIndex ?? 0] ?? startPageNumber);
            highlightPage.mathChanges = spokenChanges;
            session.pdfHighlightPages.set(pageNumber, highlightPage);
          }
          if (options.onReview) {
            const header = line => skipHeaders && ancillary.headers.some(region=>insidePdfRegion(line,region));
            const tables = omittedRegions.filter(region=>!ancillary.headers.includes(region) && !ancillary.glossary.includes(region));
            options.onReview(spokenChanges.filter(c=>pageText.includes(c.source)), ancillary.layout.lines.filter(header),
              ancillary.layout.lines.filter(line=>tables.some(region=>insidePdfRegion(line,region))));
          }
          pageText = normalizePdfSpeechText(applyPdfMathChanges(pageText, spokenChanges));
          noteText = normalizePdfSpeechText(applyPdfMathChanges(noteText, mathChanges));
          if (footnoteMode === 'after' && noteText) delayedNotes.push({ text: noteText, pageNumber });
          if (collectText) {
            pageTexts.push(pageText);
          }
          textLength += pageText.length + (footnoteMode === 'after' ? noteText.length : 0);
          if (textLength > PDF_MAX_TEXT_CHARS) {
            throw new Error('This PDF contains more than 5,000,000 extractable characters. Split it before reading.');
          }
          if (onPageText) {
            await onPageText(pageText, { pageNumber, totalPages, footnote: footnoteMode === 'footnotes' });
          }
        } finally {
          if (page && typeof page.cleanup === 'function') {
            page.cleanup();
          }
        }

        if (!progressive && reportProgress && !session.speechStarted && isCurrent()) {
          this.updateStatus(`PDF page ${pageNumber}/${totalPages}`, {
            currentChunk: onPageText ? 0 : pageNumber,
            progress: pageNumber / totalPages,
          });
        }
      }

      for (const note of delayedNotes) {
        if (!isCurrent()) return '';
        if (collectText) pageTexts.push(note.text);
        if (onPageText) await onPageText(note.text, { pageNumber: note.pageNumber, totalPages, footnote: true });
      }
      return collectText ? joinPdfPageText(pageTexts) : '';
    } finally {
      if (session.pdfLoadingTask === loadingTask) {
        session.pdfLoadingTask = null;
        try {
          if (pdfDocument && typeof pdfDocument.destroy === 'function') await pdfDocument.destroy();
          else await loadingTask.destroy?.();
        } catch (error) {
          console.warn(`[${PLUGIN_ID}] Could not release PDF resources`, error);
        }
      }
    }
  }

  async readSelection() {
    const documentView = this.getCurrentDocumentView();
    if (documentView) { await this.readDocumentSelection(documentView, 'selection'); return; }
    const webView = this.getCurrentWebPageView();
    if (webView) { await this.readCurrentWebPage(webView, 'selection'); return; }
    const activeFile = this.getCurrentReadableFile();
    if (isHtmlFile(activeFile)) {
      await this.readCurrentHtml(activeFile, 'selection');
      return;
    }
    if (isPdfFile(activeFile)) {
      return this.readPdfRange(activeFile, this.getPdfSelectionForFile(activeFile), 'selection', { showControls:true });
    }

    const view = this.getActiveMarkdownView();
    if (!view) {
      return;
    }

    await this.readMarkdownView(view, 'selection');
  }

  async readFromSelection() {
    const documentView = this.getCurrentDocumentView();
    if (documentView) { await this.readDocumentSelection(documentView, 'from-selection'); return; }
    const webView = this.getCurrentWebPageView();
    if (webView) { await this.readCurrentWebPage(webView, 'from-selection'); return; }
    const activeFile = this.getCurrentReadableFile();
    if (isHtmlFile(activeFile)) {
      await this.readCurrentHtml(activeFile, 'from-selection');
      return;
    }
    if (isPdfFile(activeFile)) {
      await this.readCurrentPdfFromSelection(activeFile);
      return;
    }

    const view = this.getActiveMarkdownView();
    if (!view) {
      return;
    }

    await this.readMarkdownView(view, 'from-selection');
  }

  readLatestCopilotReply() { return readLatestCopilotReply(this); }

  openCopilotChat(file = require('./workspace-focus').workspaceFocus(this.app.workspace).view?.file) {
    if (this.settings.copilotChatEnabled === false) {
      new Notice(this.settings.settingsLanguage === 'chinese' ? '请先在设置中开启 Copilot 聊天朗读。' : 'Enable Copilot chat reading in settings first.');
      return;
    }
    if (this.copilotChatModal) return;
    this.copilotChatModal = new CopilotChatModal(this, file);
    this.copilotChatModal.open();
  }

  isSettingsPreviewBusy() {
    return Boolean(this.activeSession);
  }

  async runSettingsPreview(sample, token) {
    if (this.activeSession || token.cancelled) return 'cancelled';
    if (!this.getSpeechConfiguration()) return 'Configuration incomplete';
    const result = await this.startReading(sample, 'Voice test', {
      plainText: true, skipReadingPosition: true, settingsPreview: token,
    });
    return result || 'Configuration incomplete';
  }

  stopSettingsPreview(token) {
    if (this.activeSession?.settingsPreview === token) void this.stopReading({ silent: true });
  }

  async startReading(rawText, sourceLabel, options = {}) {
    const preparationStarted = (this.playbackTimings ||= new PlaybackTimings()).now();
    const startIntent = this.readingStartSequence = (this.readingStartSequence || 0) + 1;
    const speechRaw = options.sourceKind === 'markdown' && !options.resumePosition && !options.plainText
      ? require('./markdown-syntax').maskMarkdownRange(rawText, options.sourceText, options.sourceOffset, { preserveCode: !this.settings.stripMarkdown })
      : rawText;
    const text = options.resumePosition || options.focusSelection || options.readingChunks ? rawText
      : options.sourceKind === 'pdf' ? this.preparePdfPageSpeechText(speechRaw)
      : options.plainText || ['html', 'web', 'ocr'].includes(options.sourceKind) ? this.prepareHtmlSpeechText(speechRaw)
      : this.sanitizeAudioExportText(speechRaw);

    if (!text) {
      new Notice('CozyCat Read Aloud: nothing readable in this note.');
      return;
    }

    const configuration = this.getSpeechConfiguration();
    if (!configuration) {
      return;
    }

    await this.stopReading({ silent: true, deferCleanup: true, preserveReadingStart: true });
    if (startIntent !== this.readingStartSequence) return;
    if (options.settingsPreview && (options.settingsPreview.cancelled || this.activeSession)) return 'cancelled';
    this.pauseRequested = false;

    const split = options.pdfText ? splitPdfSpeechChunks : splitTextForSpeechChunks;
    const resumePosition = this.settings.persistentAudioCache && options.resumePosition?.cachedAudio ? options.resumePosition : null;
    let chunks = options.readingChunks || (resumePosition && !options.pdfText
      ? splitResumedChunks(text, configuration.chunkLimits, resumePosition.cachedAudio) : split(text, configuration.chunkLimits));
    const selectedPages = options.pdfSelection?.selectionLayout;
    let selectionPageNumbers;
    if (selectedPages?.length) {
      chunks = []; selectionPageNumbers = [];
      for (const [index, page] of selectedPages.entries()) {
        const pageText = this.preparePdfPageSpeechText(preparePdfSelection({ selectionLayout: [page] }, this.settings));
        const parts = splitPdfSpeechChunks(pageText, configuration.chunkLimits);
        chunks.push(...parts);
        selectionPageNumbers.push(...parts.map(() => page.pageNumber || options.pdfSelection.pageNumber + index));
      }
    }
    let markdownSource = options.markdownSource || (options.sourceKind === 'markdown' && !options.plainText
      ? buildMarkdownSource(rawText, chunks, value => this.settings.stripMarkdown
        ? sanitizeTextForSpeech(value, academicOptions(this.settings))
        : normalizeLineBreaks(value).trim(), { sourceText: options.sourceText, sourceOffset: options.sourceOffset, filePath: options.file?.path,
          preserveSyntax: !this.settings.stripMarkdown,
          maskedText: !options.resumePosition ? speechRaw : undefined,
          preparedText: text }) : null);
    if (options.focusDisplay) {
      const display = options.focusDisplay;
      let start = compact(display.text.slice(0, display.offset)).length;
      markdownSource = { ...display.source, mappingValid: false, displayMappingValid: true, speech: compact(display.text),
        ranges: chunks.map(chunk => { const from = start; start += compact(chunk).length; return { start: from, end: start }; }) };
    }
    const session = this.createSpeechSession(chunks, sourceLabel, configuration, {
      file: options.file,
      sourceKind: options.sourceKind || '',
      markdownSource,
    });
    session.preparationStarted = preparationStarted;
    session.resumePosition = resumePosition;
    if (this.settings.naturalPauses && markdownSource?.mappingValid && !options.settingsPreview) {
      session.rhythm = buildRhythm(chunks, markdownSource.blocks, markdownSource.ranges[0]?.start);
    }

    session.webContext = options.webContext;
    if (selectedPages?.length) {
      session.chunkPageNumbers = selectionPageNumbers;
      if (options.file) session.pdfOutline = this.pdfOutlineCache?.get(options.file)?.model;
      session.pdfHighlightPages = new Map(selectedPages.map((page, index) => {
        const layout = extractPdfTextLayout(page.items, { viewport: page.viewport, singleColumn:page.singleColumn });
        return [page.pageNumber || options.pdfSelection.pageNumber + index, {
          ...page, selectedOnly: true,
          mathChanges: selectedPageMathChanges(page, layout, this.settings),
        }];
      }));
    }
    session.selectionOnly = options.selectionOnly === true;
    session.skipReadingPosition = options.skipReadingPosition === true || session.selectionOnly;
    if (options.settingsPreview) {
      if (options.settingsPreview.cancelled) return 'cancelled';
      session.settingsPreview = options.settingsPreview;
      session.previewResult = 'cancelled';
      session.smartQuickStart = false;
      session.prefetchChunks = 0;
      session.synthesisSettings.speechTermsEnabled = false;
      session.synthesisSettings.openRouterContext = false;
    }

    this.activeSession = session;
    this.updateStatus(`${configuration.engineLabel} 0/${chunks.length}`, {
      canPause: false,
      canNextChunk: false,
      canPreviousChunk: false,
      canSeek: false,
      canStop: true,
      currentChunk: 0,
      currentText: previewText(chunks[0]),
      error: '',
      isPaused: false,
      phase: 'queued',
      progress: 0,
      source: sourceLabel,
      status: 'running',
      totalChunks: chunks.length,
    });
    await this.writeRuntimeLog('start', {
      chunks: chunks.length,
      prefetchChunks: configuration.prefetchChunks,
      source: sourceLabel,
      textLength: text.length,
    });
    if (!options.settingsPreview && !visiblePlaybackStatus(this)) {
      new Notice(translateInterface(this.settings.settingsLanguage,
        `${configuration.engineLabel}: reading ${sourceLabel}. First synthesis may take a while.`,
        `${configuration.engineLabel}：正在朗读 ${sourceLabel}，首次合成可能需要一点时间。`), 6000);
    }

    this.playbackTimings.record('textPreparation', this.playbackTimings.now() - preparationStarted);
    const playback = this.runSpeechSession(session);
    options.onStarted?.();
    await playback;
    return session.previewResult;
  }

  async runSpeechSession(session) {
    if (!session.settingsPreview && !['audio-export','voice-preview'].includes(session.kind)) {
      session.practice = beginPractice(this, session.selectionOnly, Notice);
      if (session.practice.sentences) session.resumePosition = null;
    }
    const timings = this.playbackTimings ||= new PlaybackTimings();
    const wait = supportsReadingWait(session.speechEngine) && !session.settingsPreview && !['audio-export','voice-preview'].includes(session.kind)
      ? session.readingWait = new ReadingWait(this,session,timings) : null;
    timings.begin('sessionToPlaying', session.preparationStarted);
    session.preparationLatencies = [];
    session.preparationCosts = [];
    const pool = session.preparationPool = new PreparationPool({
      concurrency: speechProvider(session.speechEngine, session.synthesisSettings).concurrency,
      maxEntries: 256, timings,
      onEvict: prepared => {
        if (!this.settings.cleanupCache || !prepared?.outputPath) return;
        const path = prepared.outputPath;
        this.trackSessionCleanup(Promise.resolve(prepared.cacheWrite).then(() => this.removeTempFile(path)));
      },
    });
    const getPreparedChunk = (index, part = 0, foreground = false, restored = null) => {
      planSpeechParts(session, index, foreground && !session.seekTarget);
      const key = `${index}:${part}`;
      if (foreground && session.speechEngine==='mimo-tts' && this.settings.mimoLocalAlignment && !session.mimoAligner) {
        require('./mimo-alignment').warmAlignment(this,session,index,part);
      }
      if (foreground) pool.select(key);
      if (session.practice?.cacheOnly && pool.state(key) !== 'ready') {
        throw new Error(missingSelection(this.settings.settingsLanguage === 'chinese'));
      }
      return pool.get(key, async () => {
        const started = timings.now();
        const prepared = restored || await this.queuePrepareChunk(getSpeechParts(session, index)[part], index, session, part);
        if (!restored && !prepared?.fromDeviceCache) {
          const elapsed = timings.now() - started;
          session.preparationLatencies.push(elapsed);
          if (session.preparationLatencies.length > 16) session.preparationLatencies.shift();
          recordPreparation(session.preparationCosts, elapsed, session.audioSpeechParts?.[index]?.[part]?.length);
        }
        if (!foreground && session.mimoAligner && this.currentAudio?.noteReaderSessionId===session.id && !this.pauseRequested) {
          void require('./mimo-alignment').alignClip(this,session,prepared,index,part).catch(()=>{});
        }
        return prepared;
      }, {
        background: !foreground,
        allowWhilePaused: foreground && !!session.seekTarget,
        valid: () => this.isActive(session) && (foreground || (!this.pauseRequested
          && !Number.isInteger(session.requestedChunkIndex) && !session.seekTarget)),
      });
    };
    session.prepareAvailableChunks = () => {
      if (!this.isActive(session) || session.resumePosition || session.practice?.cacheOnly
        || session.practice?.mode === 'loop' || Number.isInteger(session.requestedChunkIndex)
        || session.seekTarget || this.pauseRequested || !Number.isInteger(session.prefetchBaseIndex)) {
        return;
      }
      const audio = this.currentAudio;
      const current = audio?.noteReaderSessionId === session.id && audio.noteReaderChunkIndex === session.prefetchBaseIndex
        && audio.noteReaderPartIndex === (session.currentPartIndex || 0);
      const targets = planListeningBuffer({ session, adjacent: adjacentSpeechPart, parts: getSpeechParts,
        playbackRate: normalizePlaybackRate(this.settings.playbackSpeed),
        synthesisSpeed: effectiveSynthesisSpeed(session.synthesisSettings || this.settings),
        currentTime: current ? audio.currentTime : 0, currentDuration: current ? audio.duration : undefined,
        latencies: session.preparationLatencies }).filter(cursor => !this.sleepTimer?.beyond(cursor.index, cursor.part));
      pool.retainBackground(targets.map(cursor => `${cursor.index}:${cursor.part}`));
      for (const cursor of targets) {
        if (!pool.state(`${cursor.index}:${cursor.part}`)) getPreparedChunk(cursor.index, cursor.part).catch(() => {});
      }
    };

    try {
      let index = 0;
      let part = 0;
      while (this.isActive(session)) {
        if (Number.isInteger(session.requestedChunkIndex) && session.chunks.length) {
          index = Math.max(0, Math.min(session.chunks.length - 1, session.requestedChunkIndex));
          part = session.requestedPartIndex || 0;
          session.requestedChunkIndex = null;
          session.requestedPartIndex = null;
        }
        session.prefetchBaseIndex = index;
        session.wakePdfProducer?.();

        if (
          session.kind === 'pdf-progressive'
          && index >= session.chunks.length
          && !session.productionComplete
        ) {
          this.updateStatus('PDF parsing next pages', {
            canPause: true,
            canNextChunk: false,
            canSeek: false,
            canStop: true,
            isPaused: this.pauseRequested,
            phase: this.pauseRequested ? 'paused' : 'extracting PDF',
            ...session.pdfPageProgress,
            progress: Math.min(0.99, this.readerState.progress),
            status: this.pauseRequested ? 'paused' : 'running',
          });
        }

        const sourceWaitStarted = timings.now();
        const chunkText = await this.waitForSessionChunk(session, index);
        timings.record('sourceWait', timings.now() - sourceWaitStarted);
        if (!this.isActive(session)) {
          break;
        }
        if (Number.isInteger(session.requestedChunkIndex)) {
          continue;
        }
        if (chunkText === null) {
          break;
        }

        let restored = null;
        if (session.resumePosition) {
          const position = session.resumePosition;
          if (index === 0 && part === 0) {
            restored = await this.waitForSessionOperation(session, this.prepareCachedResume(session, position));
          }
          session.resumePosition = null;
          if (!this.isActive(session)) break;
          if (Number.isInteger(session.requestedChunkIndex)) continue;
          if (restored) {
            part = position.partIndex;
            if (position.cachedAudio.bridge) session.bridgeLimits = { 0: position.cachedAudio.bridge };
            planSpeechParts(session, index, false, position.cachedAudio.opening);
            session.seekTarget = { index, part, time: position.audioTime, exactResume: true };
          }
        }

        session.currentChunkIndex = index;
        session.currentPartIndex = part;
        if (this.sleepTimer?.check()) return;
        if (session.lastCompletedChunkIndex === index) session.lastCompletedChunkIndex = null;
        const key = `${index}:${part}`;
        const previousState = pool.state(key);
        const reused = Boolean(previousState);
        const waitStarted = timings.now();
        const targetWait = previousState !== 'ready' ? wait?.begin(key) : null;
        const preparation = getPreparedChunk(index, part, true, restored);
        if (!session.seekTarget) session.prepareAvailableChunks();
        this.updateStatus(`${session.engineLabel} preparing ${index + 1}/${session.totalChunks}`, {
          preparationStatus: pool.cooldownUntil > timings.now() ? 'rate-limited'
            : previousState === 'ready' ? 'loading' : reused ? 'waiting' : 'synthesizing',
          phase: this.pauseRequested ? 'paused' : 'synthesizing',
          isPaused: Boolean(this.pauseRequested),
          status: this.pauseRequested ? 'paused' : 'running',
          currentChunk: index + 1,
          totalChunks: session.totalChunks,
          ...getChunkNavigationState(index + 1, session.totalChunks),
          canPause: true, canStop: true, canSeek: false,
          progress: progressAt(session, index, session.pendingJump?.fraction ?? this.getSegmentTiming(session, index, part, 0).fraction, session.totalChunks),
        });
        this.bufferingHint ||= new BufferingHint(this);
        this.bufferingHint.start(session);
        let prepared;
        try { prepared = await this.waitForSessionOperation(session, preparation); }
        catch (error) {
          if (error?.[MANUAL_RETRY] && this.isActive(session)) continue;
          throw error;
        }
        finally { wait?.end(targetWait,!!prepared); }
        if (!this.isActive(session)) {
          break;
        }

        if (Number.isInteger(session.requestedChunkIndex)) {
          continue;
        }

        timings.record('foregroundWait', timings.now() - waitStarted);
        const gap = waitForGap(session, session.gapUntil);
        session.gapUntil = 0;
        if (gap) {
          await gap;
          if (!this.isActive(session) || Number.isInteger(session.requestedChunkIndex)) continue;
        }
        session.requestedChunkIndex = null;
        if (session.pendingJump?.index === index && session.pendingJump.part === part) {
          session.seekTarget = session.pendingJump;
          session.pendingJump = null;
        }
        setUnit(session.practice, getSpeechParts(session,index)[part],session.practiceSlices?.[index]?.[part]);
        await this.playPreparedAudio(prepared, session, index, session.totalChunks, part);
        this.bufferingHint.stop(session);
        if (this.isActive(session) && !Number.isInteger(session.requestedChunkIndex) && this.sleepTimer?.check(true)) return;

        if (Number.isInteger(session.requestedChunkIndex)) {
          continue;
        } else if (part + 1 < getSpeechParts(session, index).length) {
          part += 1;
        } else {
          session.lastCompletedChunkIndex = index;
          index += 1;
          part = 0;
          if (index === session.chunks.length && session.practice?.mode === 'selection' && this.isActive(session)) {
            const ready = () => session.chunks.every((_, i) => session.plannedAudioParts.has(i)
              && session.audioParts[i].every((__, p) => pool.state(i+':'+p) === 'ready'));
            timings.suspend();
            const again = await session.practice.repeatSelection(ready,
              () => new Notice(missingSelection(this.settings.settingsLanguage === 'chinese')),
              () => this.setReaderState({ canPause:true }));
            if (again) { index = 0; session.lastCompletedChunkIndex = null; session.gapUntil = 0; }
          }
        }
      }

      if (this.isActive(session)) {
        session.previewResult = 'complete';
        session.practice?.configure({ mode:'off' });
        this.updateStatus(`${session.engineLabel} complete`, {
          canPause: false,
          canNextChunk: false,
          canPreviousChunk: false,
          canSeek: false,
          canStop: false,
          isPaused: false,
          phase: 'complete',
          progress: 1,
          status: 'complete',
        });
        await this.clearSessionReadingPosition(session).catch(() => {
          console.warn('[note-reader-cosyvoice] Could not clear the saved reading position.');
        });
        if (this.isActive(session)) this.activeSession = null;
      }
    } catch (error) {
      if (this.isActive(session)) {
        const message = session.kind === 'pdf-progressive'
          ? messageFromError(getPdfExtractionErrorMessage(error))
          : messageFromError(error);
        session.previewResult = message;
        this.updateStatus(`${session.engineLabel} error`, {
          canPause: false,
          canNextChunk: false,
          canPreviousChunk: false,
          canSeek: false,
          canStop: false,
          error: message,
          isPaused: false,
          phase: 'error',
          status: 'error',
        });
        await this.writeRuntimeLog('failed', {
          message,
        });
        if (!this.isActive(session)) return;
        const noticePrefix = session.kind === 'pdf-progressive' ? 'CozyCat Read Aloud PDF' : session.engineLabel;
        new Notice(`${noticePrefix} failed: ${message}`, 10000);
        await this.saveSessionReadingPosition(session).catch(() => {
          console.warn('[note-reader-cosyvoice] Reading position could not be saved.');
        });
        if (!this.isActive(session)) return;
        await this.cancelSessionOperations(session);
        if (this.activeSession === session && this.sequence === session.id) this.activeSession = null;
      }
    } finally {
      wait?.dispose();
      session.mimoAligner?.dispose();
      session.practice?.interrupt();
      session.prepareAvailableChunks = null;
      this.bufferingHint?.stop(session);
      pool.clear();
      session.prefetchBaseIndex = null;
      if (session.producerPromise) {
        session.pdfPlaybackEnded = true;
        session.wakePdfProducer?.();
        await session.producerPromise.catch(() => {});
      }
      if (this.settings.cleanupCache) {
        await this.cleanupSessionFiles(session);
      }
    }
  }

  notifyUntimedCacheHit(session, synthesis, chunkText, speechText) {
    if (!requestWordTiming(session, this.settings) || session.untimedCacheNoticeShown) return;
    if (speechText !== chunkText && !(synthesis.naturalPauses && applyTerms(chunkText, synthesis) === chunkText)) return;
    const supportsWordTiming = ['azure-speech','edge-tts'].includes(session.speechEngine)
      || (session.speechEngine === 'openrouter-tts' && Boolean(routerGranularity(normalizeOpenRouterModel(synthesis.openRouterModel), speechText)));
    if (!supportsWordTiming) return;
    session.untimedCacheNoticeShown = true;
    new Notice(translateInterface(this.settings.settingsLanguage,
      'Cached audio has no word timings. This clip was not sent again. Clear device audio cache only if you want to synthesize again; charges may apply.',
      '缓存音频缺少逐词时间标记，本段没有重新发送。仅在需要重新合成时清除本机音频缓存，重新朗读可能产生费用。'), 8000);
  }

  async prepareChunk(chunkText, index, session, part = 0) {
    const cleanupStarted = this.playbackTimings?.now();
    await this.startupCleanup;
    if (Number.isFinite(cleanupStarted)) this.playbackTimings.record('startupCleanupWait', this.playbackTimings.now() - cleanupStarted);
    assertSpeechPermission(session, this.settings);
    if (!this.settings.persistentAudioCache || session.kind === 'audio-export'
      || !isOnlineSpeechEngine(session.speechEngine, session.synthesisSettings || this.settings)) return this.synthesizeChunk(chunkText, index, session, part);
    this.assertAudioCachePermission(session);
    const cache = deviceCacheFor(this), token = cache.token();
    const synthesis = session.synthesisSettings || this.settings;
    const key = await this.deviceAudioKey(session, index, part, chunkText);
    const cached = await cache.get(key);
    this.assertAudioCachePermission(session);
    if (!this.isActive(session)) throw new Error('Reading stopped.');
    if (cached) {
      const restored = await this.materializeCachedAudio(cached, session);
      if (restored) {
        const speechText = session.audioSpeechParts?.[index]?.[part] ?? applyTerms(chunkText, synthesis);
        // Timing metadata is optional. A cache hit never authorizes a new transmission.
        if (!restored.wordCues?.length || !restored.sentenceCues?.length) {
          this.notifyUntimedCacheHit(session, synthesis, chunkText, speechText);
        }
        return restored;
      }
      await cache.discard?.(key);
      this.assertAudioCachePermission(session);
    }
    this.playbackTimings?.count('deviceCacheMiss');
    const prepared = await this.synthesizeChunk(chunkText, index, session, part, synthesis);
    if (!key) return prepared;
    prepared.audioId = require('crypto').randomBytes(16).toString('hex');
    // Cache persistence is not on the first-audio critical path.
    prepared.cacheWrite = storeSegment(prepared, cache, key, token, getAudioExportExtension(session.speechEngine, synthesis), () => {
      this.assertAudioCachePermission(session);
      return this.isActive(session) && token === cache.token();
    }).catch(() => {});
    return prepared;
  }

  assertAudioCachePermission(session) {
    if (!isOnlineSpeechEngine(session.speechEngine, session.synthesisSettings || this.settings)) throw new Error('Cache permission is required.');
    assertSpeechPermission(session, this.settings);
  }

  async deviceAudioKey(plan, index, part, chunkText) {
    const snapshot = plan.synthesisSettings || this.settings;
    const settings = snapshot.openRouterContext && !this.settings.openRouterContext
      ? { ...snapshot, openRouterContext:false } : snapshot;
    const speechText = plan.audioSpeechParts?.[index]?.[part] ?? applyTerms(chunkText, settings);
    const context = adjacentContext(getSpeechParts(plan, index), part, plan.chunks?.[index - 1] || '', plan.chunks?.[index + 1] || '');
    try { return await audioCacheKey(speechText, settings, context, chunkText); } catch { return null; }
  }

  async materializeCachedAudio(cached, session) {
    if (!this.isActive(session)) throw new Error('Reading stopped.');
    this.assertAudioCachePermission(session);
    const prepared = restoreSegment(cached, getAudioExportExtension(session.speechEngine, session.synthesisSettings));
    if (prepared) this.playbackTimings?.count('deviceCacheHit');
    return prepared;
  }

  async prepareCachedResume(session, position) {
    const checkpoint = position.cachedAudio, part = position.partIndex, chunk = session.chunks[0];
    if (!this.settings.persistentAudioCache || !isOnlineSpeechEngine(session.speechEngine, session.synthesisSettings || this.settings)
      || !Number.isFinite(position.audioTime) || position.audioTime <= 0 || !Number.isSafeInteger(part) || part < 0
      || (session.kind === 'pdf-progressive' && !session.pdfResumeAnchorMatched)
      || !sameCheckpointChunk(chunk, checkpoint)) return null;
    // Probe only local storage and leave the ordinary first segment untouched on a miss.
    try {
      this.assertAudioCachePermission(session);
      const plan = { chunks: session.chunks, synthesisSettings: session.synthesisSettings, kind: session.kind,
        bufferMode: session.bufferMode, rapidQuickStart: session.rapidQuickStart, speechPartLimit: session.speechPartLimit,
        bridgeLimits: checkpoint.bridge ? { 0:checkpoint.bridge } : undefined, rhythm:session.rhythm };
      const parts = planSpeechParts(plan, 0, false, checkpoint.opening);
      if (!parts[part] || speechPartOffset(chunk, parts, part) !== checkpoint.offset) return null;
      const cache = deviceCacheFor(this), token = cache.token();
      const cached = await cache.get(await this.deviceAudioKey(plan, 0, part, parts[part]));
      if (cached?.audioId !== checkpoint.audioId || !this.isActive(session) || Number.isInteger(session.requestedChunkIndex)
        || token !== cache.token() || !this.settings.persistentAudioCache) return null;
      this.assertAudioCachePermission(session);
      const prepared = await this.materializeCachedAudio(cached, session, 0, part);
      if (prepared && (!prepared.wordCues?.length || !prepared.sentenceCues?.length)) {
        const synthesis = session.synthesisSettings || this.settings;
        const speechText = session.audioSpeechParts?.[0]?.[part] ?? applyTerms(parts[part], synthesis);
        this.notifyUntimedCacheHit(session, synthesis, parts[part], speechText);
      }
      return token === cache.token() && this.settings.persistentAudioCache ? prepared : null;
    } catch { return null; }
  }

  async synthesizeChunk(chunkText, index, session, part = 0, synthesis = session.synthesisSettings || this.settings) {
    if (!this.isActive(session)) {
      throw new Error('Reading stopped.');
    }

    session.speechStarted = true;
    session.synthesisSpeeds = session.synthesisSpeeds || {};
    const speechEngine = normalizeSpeechEngine(session.speechEngine || this.settings.speechEngine);
    const speed = effectiveSynthesisSpeed({ ...(session.synthesisSettings || this.settings), speechEngine });
    if (session.synthesisSpeeds[index] !== speed) { session.synthesisSpeeds[index] = speed; invalidateEstimate(session, index); }
    const engineLabel = session.engineLabel || getSpeechEngineLabel(this.settings);
    const outputExtension = getAudioExportExtension(speechEngine, session.synthesisSettings || this.settings);
    const speechText = session.audioSpeechParts?.[index]?.[part] ?? applyTerms(chunkText, session.synthesisSettings || this.settings);
    const edgeRuntime = speechEngine === 'edge-tts' && !session.edgeWordsUnavailable && requestWordTiming(session,this.settings)
      ? await require('./edge-words').edgeInterpreter(normalizeEdgeTtsExecutable(synthesis.edgeTtsExecutable),this.vaultBasePath) : null;
    let useMemory = Boolean(edgeRuntime || speechProvider(speechEngine, synthesis).memory);
    const basename = `${temporaryPrefix(session)}-${index}-${part}`;
    let inputPath = useMemory ? { text: speechText } : path.join(this.cacheDir, `${basename}.txt`);
    let outputPath = useMemory && session.kind !== 'audio-export' ? null : path.join(this.cacheDir, `${basename}.${outputExtension}`);
    const context = adjacentContext(getSpeechParts(session, index), part, session.chunks?.[index - 1] || '', session.chunks?.[index + 1] || '');
    if (!useMemory) {
      await fs.promises.writeFile(inputPath, speechText, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      session.files.push(inputPath);
    }
    if (outputPath) session.files.push(outputPath);
    if (!this.isActive(session)) {
      if (!useMemory) await this.removeTempFile(inputPath);
      throw new Error('Reading stopped.');
    }

    const isAudioExport = session.kind === 'audio-export';
    const isBackgroundPrefetch = Boolean(
      !isAudioExport && Number.isInteger(session.currentChunkIndex)
      && (index !== session.currentChunkIndex || part !== (session.currentPartIndex || 0))
    );
    if (!isBackgroundPrefetch && this.isActive(session) && !Number.isInteger(session.requestedChunkIndex)) {
      this.updateStatus(`${engineLabel} synth ${index + 1}/${session.totalChunks || 0}`, {
        canPause: !isAudioExport,
        ...(isAudioExport
          ? { canNextChunk: false, canPreviousChunk: false }
          : getChunkNavigationState(index + 1, session.totalChunks)),
        canSeek: false,
        canStop: true,
        currentChunk: index + 1,
        currentText: previewText(session.chunks?.[index] || chunkText),
        isPaused: false,
        phase: 'synthesizing',
        progress: progressAt(session, index, session.pendingJump?.fraction ?? this.getSegmentTiming(session, index, part, 0).fraction, session.totalChunks),
        status: 'running',
        totalChunks: session.totalChunks || 0,
      });
    }
    let alignment;
    try {
      if (edgeRuntime) {
        try {
          alignment = await require('./edge-words').edgeWords(this,session,edgeRuntime,{
            voice:normalizeEdgeTtsVoice(synthesis.edgeTtsVoice),rate:formatEdgeTtsRate(synthesis.speed),text:speechText,
          });
        } catch (error) {
          if (!error?.edgeWordsFallback) throw error;
          session.edgeWordsUnavailable = true;
          assertSpeechPermission(session, this.settings);
          if (!this.isActive(session)) throw new Error('Reading stopped.');
          useMemory = false;
          inputPath = path.join(this.cacheDir, `${basename}.txt`);
          outputPath = path.join(this.cacheDir, `${basename}.${outputExtension}`);
          await fs.promises.writeFile(inputPath, speechText, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
          session.files.push(inputPath, outputPath);
          if (!this.isActive(session)) throw new Error('Reading stopped.');
          alignment = await this.runSpeechEngine(inputPath, outputPath, session, speechEngine, context, index + ':' + part, synthesis);
        }
      } else {
        alignment = await this.runSpeechEngine(inputPath, outputPath, session, speechEngine, context, index + ':' + part, synthesis);
      }
    } catch (error) {
      if (speechEngine === 'system-tts' && this.settings.cleanupCache) await this.removeTempFile(outputPath);
      throw error;
    } finally {
      if (!useMemory) await this.removeTempFile(inputPath);
    }

    if (!outputPath) {
      assertSpeechPermission(session, this.settings);
      if (!this.isActive(session)) throw new Error('Reading stopped.');
      const audioBytes = alignment?.audioBytes ?? alignment;
      if (!audioBytes?.byteLength || audioBytes.byteLength <= 44) throw new Error('Invalid speech audio.');
      let timing;
      if (alignment?.audioBytes && alignment.events?.length > 0 && outputExtension==='mp3') {
        if (speechText === chunkText || (synthesis.naturalPauses && applyTerms(chunkText,synthesis)===chunkText)) {
          try {
            const duration = require('./audio-export').mp3Seconds(audioBytes);
            timing=timedSpeech(chunkText,speechText,alignment.events,duration);
          } catch { /* Non-standard MP3 framing degrades to audio-only playback. */ }
        }
      }
      return {audioBytes,extension:outputExtension,byteLength:audioBytes.byteLength,sentenceCues:[],...timing};
    }
    const outputStat = await fs.promises.lstat(outputPath);
    if (!outputStat.isFile() || outputStat.size <= 44) {
      throw new Error(`${engineLabel} generated an invalid audio file: ${outputStat.size} bytes.`);
    }

    if (!this.isActive(session)) {
      if (this.settings.cleanupCache) {
        await this.removeTempFile(outputPath);
      }
      throw new Error('Reading stopped.');
    }

    const url = getAudioUrlForFile(this.app.vault.adapter, this.vaultBasePath, outputPath);
    await this.writeRuntimeLog('prepared', {
      index,
      outputBytes: outputStat.size,
      urlScheme: String(url).split(':')[0],
    });

    let sentenceCues = [];
    if (alignment && speechText === chunkText) {
      sentenceCues = buildSentenceCues(chunkText, alignment.boundaries, alignment.duration);
    } else if (alignment && session.synthesisSettings?.naturalPauses && applyTerms(chunkText,session.synthesisSettings) === chunkText) {
      sentenceCues = pacedSentenceCues(chunkText, speechText, alignment.boundaries, alignment.duration);
    }
    const wordCues = sentenceCues.length && !isAudioExport
      ? buildWordCues(chunkText, speechText, alignment.boundaries, alignment.duration) : [];
    if (alignment?.audioBytes && !isAudioExport && this.settings.cleanupCache) {
      await this.removeTempFile(outputPath);
      return { audioBytes: alignment.audioBytes, extension: outputExtension, byteLength: outputStat.size, sentenceCues, wordCues };
    }
    return { outputPath, url, sentenceCues, wordCues, byteLength: outputStat.size };
  }

  queuePrepareChunk(chunkText, index, session, part = 0) {
    const promise = this.prepareChunk(chunkText, index, session, part);
    promise.catch(() => {});
    return promise;
  }

  runSpeechEngine(inputPath, outputPath, session, speechEngine = normalizeSpeechEngine(this.settings.speechEngine), context = {}, partKey, synthesis = session.synthesisSettings || this.settings) {
    return dispatchSpeech(this, speechEngine, inputPath, outputPath, session, context, partKey, synthesis);
  }

  async loadSystemSpeechVoices(refresh = false) {
    if (this.systemSpeechUnloaded) throw systemSpeechError('stopped');
    if (this.systemVoicePromise) return this.systemVoicePromise;
    if (this.systemVoicesReady && !refresh) {
      if (this.systemVoicesError) throw this.systemVoicesError;
      return this.systemVoices;
    }
    const controller = new AbortController();
    this.systemVoiceController = controller;
    this.systemVoicePromise = listSystemVoices({ signal: controller.signal }).then(voices => {
      if (!voices.length) throw systemSpeechError('voices');
      this.systemVoices = voices;
      this.systemVoicesError = null;
      return voices;
    }).catch(error => {
      this.systemVoices = [];
      this.systemVoicesError = error;
      throw error;
    }).finally(() => {
      this.systemVoicesReady = true;
      this.systemVoicePromise = null;
      this.systemVoiceController = null;
    });
    return this.systemVoicePromise;
  }

  async runSystemTts(inputPath, outputPath, session, voice = session.systemVoice) {
    if (this.systemSpeechUnloaded || !this.isActive(session)) throw systemSpeechError('stopped');
    const controller = new AbortController();
    session.systemSpeechControllers.add(controller);
    try {
      const voices = await this.loadSystemSpeechVoices();
      if (this.systemSpeechUnloaded || !this.isActive(session) || controller.signal.aborted) throw systemSpeechError('stopped');
      return await synthesizeSystemSpeech({ inputPath, outputPath, voice, voices, signal: controller.signal, worker: this.systemSpeechWorker,
        reuseBytes: session.kind !== 'audio-export' && this.settings.cleanupCache && typeof URL.createObjectURL === 'function' });
    } catch (error) {
      if (this.settings.settingsLanguage === 'chinese') {
        const messages = {
          SYSTEM_TTS_UNAVAILABLE: '系统本地语音仅支持 Windows 和 macOS。',
          SYSTEM_TTS_VOICES: '没有找到可调用的已安装音色，请按设置页提示安装音色并刷新。',
          SYSTEM_TTS_VOICE: '所选系统音色不可用，请刷新并重新选择；不会回退到在线服务。',
          SYSTEM_TTS_COMMAND: '系统语音调用失败，请检查已安装音色和系统语音服务。',
          SYSTEM_TTS_TIMEOUT: '系统语音合成超时，请尝试其他已安装音色或更短的分段。',
          SYSTEM_TTS_STOPPED: '系统语音已停止。',
          SYSTEM_TTS_AUDIO: '系统语音生成的 WAV 音频无效或不完整。',
        };
        if (messages[error.code]) error.message = messages[error.code];
      }
      throw error;
    } finally {
      session.systemSpeechControllers.delete(controller);
    }
  }

  async runCosyVoice(inputPath, outputPath, session) {
    const settings = session.synthesisSettings || this.settings;
    let scriptPath = String(settings.scriptPath || '').trim();
    const failure = () => new Error(wrapperError(this.settings.settingsLanguage));
    if (!validWrapper(scriptPath)) throw failure();
    if (this.vaultBasePath) scriptPath = await externalProgram(scriptPath, this.vaultBasePath);
    if (!validWrapper(scriptPath) || !this.isActive(session)) throw failure();
    const args = [
      '-NoProfile',
      '-NonInteractive',
      '-File',
      scriptPath,
      '-InputPath',
      inputPath,
      '-OutputPath',
      outputPath,
      '-Speed',
      String(normalizeSpeed(settings.speed)),
    ];

    return new Promise((resolve, reject) => {
      const child = spawn(resolvePowerShellExecutable(), args, {
        cwd: path.dirname(scriptPath),
        shell: false, windowsHide: true, stdio: 'ignore', env: speechEnvironment(true),
      });
      let settled = false;

      this.currentProcess = child;

      const timeout = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        child.kill();
        reject(new Error('CosyVoice synthesis timed out after 10 minutes.'));
      }, 10 * 60 * 1000);

      child.on('error', () => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeout);
        if (this.currentProcess === child) {
          this.currentProcess = null;
        }
        reject(failure());
      });

      child.on('close', (code) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeout);
        if (this.currentProcess === child) {
          this.currentProcess = null;
        }

        if (!this.isActive(session)) {
          reject(new Error('Reading stopped.'));
          return;
        }

        if (code === 0 && fs.existsSync(outputPath)) {
          resolve();
          return;
        }

        reject(failure());
      });
    });
  }

  async runEdgeTts(inputPath, outputPath, session, settings = session.synthesisSettings || this.settings) {
    const args = buildEdgeTtsArgs(inputPath, outputPath, settings);
    let executable = await edgeProgram(normalizeEdgeTtsExecutable(settings.edgeTtsExecutable));
    if (this.vaultBasePath) executable = await externalProgram(executable, this.vaultBasePath);
    assertSpeechPermission(session, this.settings, 'edge-tts');
    if (!this.isActive(session)) throw new Error('Reading stopped.');
    if (!executable) throw new Error(edgeTtsError('', this.settings.settingsLanguage, 'command'));

    return new Promise((resolve, reject) => {
      const child = spawn(executable, args, {
        shell: false, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: speechEnvironment(),
      });
      let stderr = '';
      let settled = false;

      this.currentProcess = child;

      const timeout = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        child.kill();
        reject(new Error(edgeTtsError('', this.settings.settingsLanguage, 'timeout')));
      }, 10 * 60 * 1000);

      child.stderr.on('data', (data) => {
        stderr = (stderr + data.toString()).slice(-16384);
      });

      child.on('error', (error) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeout);
        if (this.currentProcess === child) {
          this.currentProcess = null;
        }
        reject(new Error(edgeTtsError('', this.settings.settingsLanguage, 'command')));
      });

      child.on('close', (code) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeout);
        if (this.currentProcess === child) {
          this.currentProcess = null;
        }

        if (!this.isActive(session)) {
          reject(new Error('Reading stopped.'));
          return;
        }

        if (code === 0 && fs.existsSync(outputPath)) {
          resolve();
          return;
        }

        reject(new Error(edgeTtsError(stderr, this.settings.settingsLanguage)));
      });
    });
  }

  async readSecretFileOutsideVault(configuredPathValue, serviceLabel) {
    const configuredPath = String(configuredPathValue || '').trim();
    const keyPath = await fs.promises.realpath(configuredPath);
    const vaultPath = await fs.promises.realpath(this.vaultBasePath).catch(() => path.resolve(this.vaultBasePath));
    if (isInsideDirectory(keyPath, vaultPath)) {
      throw new Error(`${serviceLabel} key file must be stored outside the Obsidian vault.`);
    }

    const stat = await fs.promises.stat(keyPath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > 8192) {
      throw new Error(`${serviceLabel} key file must be a non-empty text file smaller than 8 KB.`);
    }

    const key = (await fs.promises.readFile(keyPath, 'utf8')).replace(/^\uFEFF/, '').trim();
    if (!key || /[\r\n]/.test(key)) {
      throw new Error(`${serviceLabel} key file must contain exactly one non-empty line.`);
    }
    return key;
  }

  readObsidianSecret(secretNameValue, serviceLabel) {
    return readObsidianSecretValue(secretNameValue, this.app, serviceLabel);
  }

  async readOpenRouterKey(settings = this.settings) {
    if (normalizeCredentialSource(settings.openRouterCredentialSource) === 'obsidian-secret') {
      return this.readObsidianSecret(settings.openRouterSecretName, 'OpenRouter API');
    }
    return this.readSecretFileOutsideVault(settings.openRouterKeyPath, 'OpenRouter API');
  }

  async readAzureSpeechKey(settings = this.settings) {
    if (normalizeCredentialSource(settings.azureSpeechCredentialSource) === 'obsidian-secret') {
      return this.readObsidianSecret(settings.azureSpeechSecretName, 'Azure Speech');
    }
    return this.readSecretFileOutsideVault(settings.azureSpeechKeyPath, 'Azure Speech');
  }

  waitForRemoteRetry(session, delayMs) {
    return transport.waitForRemoteRetry.call(this, session, delayMs);
  }

  requestRemoteAudio(options) {
    return transport.requestRemoteAudio.call(this, options);
  }

  requestRemoteAudioOnce(options) {
    return transport.requestRemoteAudioOnce.call(this, options);
  }

  async runAzureSpeech(inputPath, outputPath, session, partKey, settings = session.synthesisSettings || this.settings) {
    const [text, subscriptionKey] = await Promise.all([
      readSpeechInput(inputPath),
      this.readAzureSpeechKey(settings),
    ]);
    if (!this.isActive(session)) {
      throw new Error('Reading stopped.');
    }

    const body = buildAzureSpeechSsml(text, settings);
    return this.requestRemoteAudio({
      verify: () => assertSpeechPermission(session, this.settings, 'azure-speech'),
      azureWords: !outputPath && requestWordTiming(session,this.settings),
      retryTemporaryFailures: true, rejectedOnly: true,
      endpoint: new URL(buildAzureSpeechEndpoint(settings)),
      partKey,
      headers: {
        Accept: 'audio/mpeg',
        'Content-Length': Buffer.byteLength(body, 'utf8'),
        'Content-Type': 'application/ssml+xml',
        'Ocp-Apim-Subscription-Key': subscriptionKey,
        'User-Agent': 'note-reader-cosyvoice/3.3.3',
        'X-Microsoft-OutputFormat': AZURE_SPEECH_OUTPUT_FORMAT,
      },
      body,
      outputPath,
      session,
      serviceLabel: 'Azure Speech',
      expectedContentType: 'audio/mpeg',
      failureHint: 'Check the selected API credential, cloud, region, voice, resource status, and quota.',
    });
  }

  async runByokTts(inputPath, outputPath, session) {
    const profile = getByokProfile(session.synthesisSettings || this.settings);
    assertByokAuthorized(profile, this.settings);
    const apiKey = !needsByokCredential(profile) ? ''
      : profile.credentialSource === 'obsidian-secret'
        ? await this.readObsidianSecret(profile.secretName, 'BYOK API')
        : await this.readSecretFileOutsideVault(profile.keyPath, 'BYOK API');
    const text = await readSpeechInput(inputPath);
    assertByokAuthorized(profile, this.settings);
    if (!this.isActive(session)) throw new Error('Reading stopped.');
    if (profile.provider === 'openai-realtime') {
      const controller = new AbortController();
      session.realtimeControllers ||= new Set();
      session.realtimeControllers.add(controller);
      try {
        const { synthesizeRealtimeWav } = require('./openai-realtime-desktop');
        const assertAuthorized = () => {
          assertByokAuthorized(profile, this.settings);
          if (!this.isActive(session)) throw new Error('Reading stopped.');
        };
        const audio = await synthesizeRealtimeWav({ profile, text, apiKey, signal: controller.signal, assertAuthorized });
        assertAuthorized();
        if (!outputPath) return audio;
        await fs.promises.writeFile(outputPath, audio, { mode: 0o600 });
        assertAuthorized();
      } finally { session.realtimeControllers.delete(controller); controller.abort(); }
      return;
    }
    const request = buildByokRequest(profile, text, apiKey);
    try {
      return await this.requestRemoteAudio({ ...request, outputPath, session,
        verify: () => assertByokAuthorized(profile, this.settings),
        publicHost: profile.provider === 'openai-compatible',
        decodeAudio: bytes => {
          assertByokAuthorized(profile, this.settings);
          return request.decodeAudio(bytes);
        },
      });
    } catch (error) {
      // Do not surface server bodies, custom endpoint paths or echoed credentials.
      throw safeByokRequestError(error, profile);
    }
  }

  async runMimoTts(inputPath, outputPath, session, partKey, settings = session.synthesisSettings || this.settings) {
    if (settings.mimoConsent !== true) throw new Error('MiMo online processing consent is required.');
    const apiKey = normalizeCredentialSource(settings.mimoCredentialSource) === 'obsidian-secret'
      ? await this.readObsidianSecret(settings.mimoSecretName, 'MiMo API')
      : await this.readSecretFileOutsideVault(settings.mimoKeyPath, 'MiMo API');
    const text = await readSpeechInput(inputPath);
    if (!this.isActive(session)) throw new Error('Reading stopped.');
    const body = buildMimoRequestBody(text, settings);
    return this.requestRemoteAudio({
      verify: () => assertSpeechPermission(session, this.settings, 'mimo-tts'),
      endpoint: new URL(MIMO_ENDPOINT),
      partKey,
      headers: { 'api-key': apiKey, Accept: 'application/json', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      body, outputPath, session,
      serviceLabel: 'MiMo TTS',
      expectedContentType: 'application/json',
      decodeAudio: decodeMimoAudio,
      failureHint: 'Check the MiMo API key, TTS access, account balance, and rate limits. Promotional free access may change.',
      retryTemporaryFailures: true,
    });
  }

  async runOpenRouterTts(inputPath, outputPath, session, context = {}, partKey, settings = session.synthesisSettings || this.settings) {
    const verify = () => assertSpeechPermission(session, this.settings, 'openrouter-tts');
    verify();
    if (settings.strictSpeechRoutes && !routerCatalog.currentCatalog()) {
      await require('./catalog-client').renewStrictCatalog();
      verify();
      if (!this.isActive(session)) throw new Error('Reading stopped.');
    }
    const [text, apiKey] = await Promise.all([
      readSpeechInput(inputPath),
      this.readOpenRouterKey(settings),
    ]);
    if (!this.isActive(session)) {
      throw new Error('Reading stopped.');
    }

    const useContext = settings.openRouterContext === true && this.settings.openRouterContext === true;
    const plain = buildOpenRouterTtsRequestBody(text, settings, useContext ? context : {});
    const granularity = !outputPath && requestWordTiming(session,this.settings)
      ? routerGranularity(normalizeOpenRouterModel(settings.openRouterModel),text) : null;
    const body = granularity ? JSON.stringify({...JSON.parse(plain),timestamp_granularities:[granularity]}) : plain;
    const contentType = granularity ? 'application/json' : 'audio/mpeg';
    return this.requestRemoteAudio({
      verify: () => {
        verify();
        if (settings.strictSpeechRoutes) routerCatalog.routerPolicy(settings.openRouterModel, true);
        if (useContext && !this.settings.openRouterContext) throw new Error('Speech context permission changed.');
      },
      endpoint: new URL(OPENROUTER_TTS_ENDPOINT),
      partKey,
      headers: {
        Accept: contentType,
        Authorization: `Bearer ${apiKey}`,
        'Content-Length': Buffer.byteLength(body, 'utf8'),
        'Content-Type': 'application/json',
        'User-Agent': 'note-reader-cosyvoice/3.3.3',
      },
      body,
      outputPath,
      session,
      serviceLabel: 'OpenRouter TTS',
      expectedContentType: contentType,
      allowPlainMp3: !!granularity,
      decodeAudio: granularity ? bytes => readTimedEnvelope(bytes,granularity,b64=>Buffer.from(b64,'base64')) : undefined,
      rejectedOnly: !!granularity,
      failureHint: 'Check the selected API credential, model, voice, account balance, and ZDR route availability. Privacy requirements are not relaxed on failure.',
      retryTemporaryFailures: true,
    });
  }

  async createPlayableAudioSource(prepared, level = false) {
    const audioBytes = prepared.audioBytes ?? await fs.promises.readFile(prepared.outputPath);
    const gain = level ? await suggestPlaybackGain(audioBytes) : 1;
    const blobSource = createBlobAudioSource(audioBytes, prepared.outputPath || ('segment.' + prepared.extension));
    if (blobSource) {
      if (gain < 1) blobSource.gain = gain;
      return blobSource;
    }
    if (!prepared.outputPath) throw new Error('Unable to play in-memory audio in this window.');

    return {
      gain,
      mimeType: getAudioMimeType(prepared.outputPath),
      url: prepared.url,
      release() {},
    };
  }

  releaseAudioSource(audio) {
    if (!audio || typeof audio.noteReaderReleaseSource !== 'function') {
      return;
    }
    const release = audio.noteReaderReleaseSource;
    audio.noteReaderReleaseSource = null;
    release();
  }

  getSegmentTiming(session = this.activeSession, index = Math.max(0, (this.readerState.currentChunk || 1) - 1),
    part = session?.currentPartIndex || 0, time = this.currentAudio?.currentTime || 0) {
    const timing = session?.chunks?.[index] !== undefined
      ? getSpeechPartTiming(session, index, part, time, effectiveSynthesisSpeed({ ...(session.synthesisSettings || this.settings), speechEngine: session.speechEngine }))
      : { duration: Number(this.currentAudio?.duration) || 0, current: time, offset: 0 };
    const pending = session?.pendingJump || session?.seekTarget;
    if (arguments.length === 0 && pending?.index === index && Number.isFinite(pending.fraction)) {
      timing.current = timing.duration * pending.fraction;
    }
    return { ...timing, fraction: timing.duration > 0 ? Math.min(1, timing.current / timing.duration) : 0 };
  }

  async playPreparedAudio(prepared, session, index, total, part = 0) {
    if (!this.isActive(session)) {
      return;
    }

    if (!session.seekTarget) {
      await this.waitWhilePaused(session);
      if (Number.isInteger(session.requestedChunkIndex)) return;
    }
    if (!this.isActive(session) || (Number.isInteger(session.requestedChunkIndex)
      && (session.requestedChunkIndex !== index || (session.requestedPartIndex || 0) !== part))) {
      return;
    }

    this.updateStatus(`${session.engineLabel} loading audio`, { preparationStatus: 'loading' });
    const loadingStarted = this.playbackTimings?.now();
    const level = this.settings.volumeLeveling === true && !session.settingsPreview
      && session.kind !== 'voice-preview' && session.kind !== 'audio-export';
    const loadingSource = this.createPlayableAudioSource(prepared, level);
    const source = await this.waitForSessionOperation(session, loadingSource, { index, part });
    if (!source) {
      // Navigation must not wait for an obsolete file load, but its URL still needs cleanup.
      loadingSource.then(value => value.release(), () => {}).catch(() => {});
      return;
    }
    if (!this.isActive(session) || (Number.isInteger(session.requestedChunkIndex)
      && (session.requestedChunkIndex !== index || (session.requestedPartIndex || 0) !== part))) {
      source.release();
      return;
    }

    await new Promise((resolve, reject) => {
      let audio;
      let settled = false;
      let seekMetadataTimer = null, practiceAudio;
      const getPlaybackTotal = () => Math.max(
        1,
        Math.floor(Number(session.totalChunks) || 0),
        Math.floor(Number(total) || 0)
      );
      const finish = (callback, value) => {
        if (settled) {
          return;
        }
        settled = true;
        if (seekMetadataTimer) clearTimeout(seekMetadataTimer);
        practiceAudio?.dispose();
        if (audio) {
          audio.wordClock?.stop();
          audio.wordClock = null;
          audio.localSentences = null;
          audio.noteReaderWords = null;
          audio.noteReaderAlign = null;
          audio.onratechange = audio.onseeked = null;
          audio.noteReaderFinished = true;
          audio.noteReaderCancel = null;
          audio.onended = audio.onerror = audio.onplaying = audio.ontimeupdate = audio.onpause = null;
          audio.onwaiting = audio.onstalled = null;
          audio.onloadedmetadata = audio.ondurationchange = null;
          audio.pause();
        }
        if (this.currentAudio === audio) {
          this.currentAudio = null;
        }
        this.releaseAudioSource(audio);
        callback(value);
      };

      try {
        audio = new Audio();
        audio.loop = false;
        audio.noteReaderFinished = false;
        audio.noteReaderCancel = () => finish(resolve);
        applyPlaybackVolume(audio, normalizeVolume(this.settings.playbackVolume), this.sleepTimer, source.gain);
        audio.preservesPitch = true;
        audio.defaultPlaybackRate = normalizePlaybackRate(this.settings.playbackSpeed);
        audio.playbackRate = normalizePlaybackRate(this.settings.playbackSpeed);
        audio.noteReaderReleaseSource = source.release;
        audio.noteReaderSessionId = session.id;
        audio.noteReaderChunkIndex = index;
        audio.noteReaderPartIndex = part;
        audio.noteReaderAudioId = prepared.audioId;
        audio.untimedCache = !!prepared.fromDeviceCache && (!prepared.wordCues?.length || !prepared.sentenceCues?.length);
        const partOffset = session.chunks?.[index] === undefined ? null
          : speechPartOffset(session.chunks[index], getSpeechParts(session, index), part);
        audio.noteReaderSentenceCues = partOffset === null ? [] : (prepared.sentenceCues || []).map(cue => ({
          ...cue, start: cue.start + partOffset, end: cue.end + partOffset,
        }));
        if (partOffset !== null && prepared.wordCues?.length) {
          audio.noteReaderWords = prepared.wordCues.map(cue => ({
            ...cue, start: cue.start + partOffset, end: cue.end + partOffset,
          }));
          audio.wordClock = wordClock(this, audio, session);
        }
        const alignActiveAudio = () => {
          if (settled || !this.isActive(session) || this.currentAudio !== audio || audio.noteReaderFinished || audio.ended || session.seekTarget) return;
          if (session.speechEngine === 'mimo-tts' && this.settings.mimoLocalAlignment && wantsWords(this.settings.readingHighlight) && !audio.localStarted) {
            void require('./mimo-alignment').alignClip(this, session, prepared, index, part, audio, partOffset,
              () => new Notice(translateInterface(this.settings.settingsLanguage,
                'Local alignment unavailable. Check the helper installation. Passage highlighting remains active.',
                '本机对齐助手不可用，已保留分段高亮。请检查助手安装。'))).catch(() => {});
          }
        };
        audio.noteReaderAlign = alignActiveAudio;
        audio.preload = 'auto';
        let measuredPlaying = false;
        const measurePlaying = () => {
          if (measuredPlaying || settled || !this.isActive(session) || Number.isInteger(session.requestedChunkIndex)) return;
          measuredPlaying = true;
          this.bufferingHint?.playing();
          this.playbackTimings?.playing(loadingStarted);
          session.waitHintError = false;
        };
        const recordDuration = () => {
          if (this.isActive(session) && Number.isFinite(audio.duration) && audio.duration > 0) {
            session.audioDurations = session.audioDurations || {};
            session.partDurations ||= {};
            if (session.partDurations[`${index}:${part}`] === audio.duration && session.audioDurations[index] > 0) return;
            session.partDurations[`${index}:${part}`] = audio.duration;
            session.audioDurations[index] = getSpeechParts(session, index).length > 1
              ? this.getSegmentTiming(session, index, part, audio.currentTime).duration : audio.duration;
            invalidateEstimate(session, index);
          }
        };
        const applyPlaybackSpeed = () => {
          if (settled || !this.isActive(session)) return;
          audio.defaultPlaybackRate = normalizePlaybackRate(this.settings.playbackSpeed);
          audio.playbackRate = audio.defaultPlaybackRate;
          audio.preservesPitch = true;
        };
        const restartFromSegmentStart = () => {
          session.seekTarget = null;
          session.requestedChunkIndex = index;
          session.requestedPartIndex = 0;
          finish(resolve);
        };
        const startPlayback = async () => {
          if (this.sleepTimer?.check()) return;
          const action = this.playbackControlRevision;
          try {
            await audio.play();
          } catch (error) {
            // Pausing before playback actually starts aborts the old play promise,
            // even if a newer resume is already in flight.
            if (settled || !this.isActive(session) || this.currentAudio !== audio) return;
            if (error?.name === 'AbortError' && (this.pauseRequested || practiceAudio?.holding || action !== this.playbackControlRevision)) return;
            finish(reject, error);
          }
        };
        audio.onloadedmetadata = () => {
          if (seekMetadataTimer) clearTimeout(seekMetadataTimer);
          applyPlaybackSpeed();
          recordDuration();
          if (settled || !this.isActive(session) || !session.seekTarget) return;
          const target = session.seekTarget;
          if (target.index !== index || (target.part || 0) !== part) {
            session.requestedChunkIndex = target.index;
            session.requestedPartIndex = target.part || 0;
            finish(resolve);
            return;
          }
          const duration = audio.duration;
          if (target.exactResume && (!Number.isFinite(duration) || !(target.time > 0 && target.time < duration))) {
            restartFromSegmentStart();
            return;
          }
          if (!Number.isFinite(duration) || duration <= 0) {
            finish(reject, new Error('Cannot seek across segments: audio duration is unavailable.'));
            return;
          }
          if (Number.isFinite(target.partFraction)) {
            target.time = Math.min(duration - .001, target.partFraction * duration) + (target.time || 0);
            delete target.partFraction;
          }
          if (target.fromEnd) {
            target.time += duration;
            target.fromEnd = false;
          }
          const previous = adjacentSpeechPart(session, index, part, -1);
          const next = adjacentSpeechPart(session, index, part, 1);
          if (target.time < 0 && previous) {
            Object.assign(target, previous);
            target.fromEnd = true;
          } else if (target.time >= duration && next) {
            target.time -= duration;
            Object.assign(target, next);
          } else {
            try { audio.currentTime = Math.max(0, Math.min(duration, target.time)); }
            catch (error) { if (target.exactResume) restartFromSegmentStart(); else finish(reject, error); return; }
            practiceAudio?.change();
            session.seekTarget = null;
            if (!this.pauseRequested) session.prepareAvailableChunks?.();
            this.updateStatus(this.pauseRequested ? 'CozyCat Read Aloud paused' : 'CozyCat Read Aloud playing', {
              canSeek: true, isPaused: Boolean(this.pauseRequested),
              phase: this.pauseRequested ? 'paused' : 'playing',
              status: this.pauseRequested ? 'paused' : 'running',
              progress: progressAt(session, index, this.getSegmentTiming(session, index, part, audio.currentTime).fraction, getPlaybackTotal()),
            });
            if (!this.pauseRequested) void startPlayback();
            else alignActiveAudio();
            return;
          }
          session.requestedChunkIndex = target.index;
          session.requestedPartIndex = target.part || 0;
          finish(resolve);
        };
        audio.onplaying = () => {
          if (settled || !this.isActive(session) || this.currentAudio !== audio || this.pauseRequested) {
            audio.pause();
            return;
          }
          applyPlaybackSpeed(); measurePlaying();
          practiceAudio?.tick();
          this.updateStatus('CozyCat Read Aloud playing', { preparationStatus: '', isPaused: false, phase: 'playing', status: 'running' });
          alignActiveAudio();
        };
        audio.onwaiting = audio.onstalled = () => {
          if (settled || !this.isActive(session) || this.currentAudio !== audio || this.pauseRequested) return;
          this.updateStatus(translateInterface(this.settings.settingsLanguage,
            'Waiting for audio playback', '正在等待音频播放'), { preparationStatus: 'loading' });
        };
        audio.onpause = () => {
          if (settled || !audio.paused || !this.isActive(session) || this.currentAudio !== audio || audio.ended || practiceAudio?.holding
            || Number.isInteger(session.requestedChunkIndex)) return;
          this.pauseRequested = true;
          markPaused(audio);
          session.preparationPool?.pause(true);
          this.playbackTimings?.suspend();
          this.updateStatus('CozyCat Read Aloud paused', { isPaused: true, canPause: true,
            phase: 'paused', status: 'paused' });
        };
        audio.ondurationchange = recordDuration;
        this.currentAudio = audio;
        const playbackTotal = getPlaybackTotal();
        this.updateStatus(this.pauseRequested ? 'CozyCat Read Aloud paused'
          : `${session.engineLabel || getSpeechEngineLabel(this.settings)} play ${index + 1}/${playbackTotal}`, {
          canPause: true,
          canNextChunk: index + 1 < playbackTotal,
          canPreviousChunk: index > 0,
          canSeek: true,
          canStop: true,
          currentChunk: index + 1,
          currentText: previewText(Array.isArray(session.chunks) ? session.chunks[index] : ''),
          isPaused: Boolean(this.pauseRequested),
          phase: this.pauseRequested ? 'paused' : 'playing',
          preparationStatus: '',
          progress: progressAt(session, index, session.seekTarget?.fraction ?? this.getSegmentTiming(session, index, part, 0).fraction, playbackTotal),
          status: this.pauseRequested ? 'paused' : 'running',
          totalChunks: playbackTotal,
        });
        void this.writeRuntimeLog('play', {
          index,
          urlScheme: String(source.url).split(':')[0],
        });

        let lastProgressUpdate = 0;
        audio.ontimeupdate = () => {
          if (settled || !this.isActive(session)) return;
          if (this.sleepTimer?.check()) return;
          practiceAudio?.tick();
          recordDuration();
          const now = Date.now();
          if (now - lastProgressUpdate < 250) {
            return;
          }
          lastProgressUpdate = now;
          if (session.bufferMode === 'continuous') session.prepareAvailableChunks?.();
          const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
          const chunkProgress = duration ? this.getSegmentTiming(session, index, part, audio.currentTime).fraction : 0;
          const currentTotal = getPlaybackTotal();
          this.setReaderState({
            progress: progressAt(session, index, chunkProgress, currentTotal),
            totalChunks: currentTotal,
          });
        };

        const complete = () => {
          if (settled) return;
          if (Number.isInteger(session.requestedChunkIndex)) { finish(resolve); return; }
          if (measuredPlaying && !Number.isInteger(session.requestedChunkIndex)) {
            this.playbackTimings?.ended();
            const gap = session.partGaps?.[index]?.[part];
            if (gap) session.gapUntil = Date.now() + gap;
            const cue = audio.noteReaderSentenceCues?.at(-1);
            if (cue && cue.time >= 0 && cue.time < audio.duration) {
              const times = session.lastSentenceTimes ||= new Map();
              times.set(index + ':' + part, cue.time);
              if (times.size > 16) times.delete(times.keys().next().value);
            }
          }
          const currentTotal = getPlaybackTotal();
          this.setReaderState({
            canPause: false,
            ...getChunkNavigationState(index + 1, currentTotal),
            canSeek: false,
            isPaused: false,
            progress: progressAt(session, index, this.getSegmentTiming(session, index, part, audio.duration || 0).fraction, currentTotal),
            totalChunks: currentTotal,
          });
          finish(resolve);
        };

        if (session.practice) {
          practiceAudio = bindPracticeAudio(session.practice, audio, {
            cues: audio.noteReaderSentenceCues,
            current: () => !settled && this.isActive(session) && this.currentAudio === audio && !Number.isInteger(session.requestedChunkIndex),
            play: () => { if (!this.pauseRequested) void startPlayback(); },
            complete, fail: error => finish(reject,error), update: () => this.renderReaderViews(true),
          });
        }
        audio.onratechange = () => {
          practiceAudio?.tick();
          if (!settled && audio.wordClock && wantsWords(this.settings.readingHighlight) && this.currentAudio === audio)
            this.renderDocumentViews();
        };
        audio.onseeked = () => {
          practiceAudio?.tick();
          if (!settled && this.currentAudio === audio
            && (this.settings.readingHighlight === 'sentence' || wantsWords(this.settings.readingHighlight)))
            this.renderDocumentViews();
        };
        audio.onended = () => {
          if (settled) return;
          if (Number.isInteger(session.requestedChunkIndex) || !this.isActive(session)) { finish(resolve); return; }
          if (!practiceAudio?.ended()) complete();
        };
        audio.onerror = () => {
          finish(reject, new Error(`Unable to play the current audio part${describeMediaError(audio.error)}`));
        };

        if (session.seekTarget) {
          seekMetadataTimer = setTimeout(() => {
            if (this.isActive(session) && session.seekTarget?.exactResume) { restartFromSegmentStart(); return; }
            finish(reject, new Error('Timed out loading audio duration for cross-segment seeking.'));
          }, 15000);
        }
        audio.src = source.url;
        // Loading a new source can reset playbackRate to defaultPlaybackRate.
        applyPlaybackSpeed();
        if (session.seekTarget) {
          audio.load();
        } else if (!this.pauseRequested) {
          void startPlayback();
        }
      } catch (error) {
        if (audio) {
          finish(reject, error);
        } else {
          source.release();
          reject(error);
        }
      }
    });
  }

  async waitWhilePaused(session) {
    if (this.isActive(session) && this.pauseRequested && !Number.isInteger(session.requestedChunkIndex)) {
      this.updateStatus('CozyCat Read Aloud paused', {
        canPause: true,
        ...getChunkNavigationState(this.readerState.currentChunk, this.readerState.totalChunks),
        canSeek: Boolean(this.currentAudio),
        canStop: true,
        isPaused: true,
        phase: 'paused',
        status: 'paused',
      });
      // Let a synchronous navigation in the same turn win before registering.
      await Promise.resolve();
      while (this.isActive(session) && this.pauseRequested && !Number.isInteger(session.requestedChunkIndex)) {
        await new Promise(resolve => { session.wakePlayback = resolve; });
        session.wakePlayback = null;
      }
    }
  }

  handleReaderKeydown(event, options = {}) {
    if (
      !plainPlaybackKey(event) || this.activeSession?.kind === 'audio-export' ||
      (event.target !== options.seekSlider && isInteractiveKeyboardTarget(event.target))
    ) {
      return false;
    }

    const seekDeltaSeconds = getKeyboardSeekDeltaSeconds(event);
    if (seekDeltaSeconds) {
      if (!this.seekCurrentAudioBySeconds(seekDeltaSeconds)) {
        return false;
      }

      event.preventDefault();
      event.stopPropagation();
      if (options.focusPanel) {
        focusElementWithoutScroll(options.focusPanel);
      }
      return true;
    }

    const state = this.readerState || createReaderState();
    if (
      options.allowPause === false ||
      event.repeat ||
      !state.canPause ||
      event.target?.closest?.('button, [role="button"], summary, a[href]') ||
      !isSpaceKeyEvent(event)
    ) {
      return false;
    }

    event.preventDefault();
    event.stopPropagation();
    void Promise.resolve(this.pauseOrResume()).finally(() => {
      if (options.focusPanel) {
        focusElementWithoutScroll(options.focusPanel);
      }
    });
    return true;
  }

  seekToProgress(progress, snapshot) {
    const session = this.activeSession;
    if (session && session.kind === 'audio-export') return false;
    const total = session && Array.isArray(session.chunks) ? session.chunks.length : 0;
    if (this.isActive(session) && total > 0) {
      const target = targetAt(snapshot || timeline(session), progress);
      if (!target || target.index >= total) return false;
      const current = Math.max(0, (this.readerState.currentChunk || 1) - 1);
      if (target.index !== current || !this.currentAudio || session.seekTarget || Number.isInteger(session.requestedChunkIndex)) {
        return this.jumpToAdjacentChunk(target.index - current, target.fraction);
      }
      return this.seekCurrentSegmentToTime(target.fraction * this.getSegmentTiming().duration);
    }
    const audio = this.currentAudio;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) {
      return false;
    }

    const seekTime = calculateCurrentChunkSeekTime({
      progress,
      currentChunk: this.readerState.currentChunk,
      totalChunks: this.readerState.totalChunks,
      duration: this.getSegmentTiming().duration,
    });

    if (seekTime === null) {
      return false;
    }

    return this.seekCurrentSegmentToTime(seekTime);
  }

  async locateCurrentReading(initiator) {
    if (this.locatingReading) return;
    this.locatingReading = true;
    const session = this.activeSession;
    try {
      const result = await locateReading(this, initiator);
      if ((result === 'located' || result === 'segment') && this.activeSession === session
        && followState(this, session?.sourceKind).paused) {
        resetFollowPause(this, session.sourceKind);
        this.renderReaderViews();
      }
      const messages = {
        unavailable: ['No locatable reading position is available.', '当前没有可定位的朗读位置。'],
        changed: ['The source has changed or the web page is no longer open. Restart reading to locate it safely.', '原文已变化或网页已关闭，请重新开始朗读后再定位。'],
        unmatched: ['The document is open, but the current passage could not be located reliably.', '已尝试打开原文，但无法可靠定位当前段落。'],
        page: ['Located the PDF page; the paragraph is not yet available.', '已定位到 PDF 对应页，暂未定位到具体段落。'],
        segment: ['Located the current segment; the exact spoken passage could not be matched.', '已定位到当前合成段，暂未精确匹配正在朗读的句子。'],
      };
      if (messages[result]) new Notice(translateInterface(this.settings.settingsLanguage, ...messages[result]));
    } finally { this.locatingReading = false; }
  }

  seekCurrentAudioBySeconds(deltaSeconds) {
    const audio = this.currentAudio;
    const delta = Number(deltaSeconds);
    const session = this.activeSession;
    if (!Number.isFinite(delta) || session?.kind === 'audio-export') {
      return false;
    }
    if (this.isActive(session) && session.seekTarget) {
      if (session.seekTarget.exactResume) return false;
      session.seekTarget.time += delta;
      return true;
    }
    if (!audio) return false;

    const currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const time = currentTime + delta;
    const duration = audio.duration;
    if (this.isActive(session) && Array.isArray(session.chunks)
      && Number.isFinite(duration) && duration > 0 && (time < 0 || time >= duration)) {
      const index = Math.max(0, (this.readerState.currentChunk || 1) - 1);
      const adjacent = adjacentSpeechPart(session, index, session.currentPartIndex || 0, time < 0 ? -1 : 1);
      if (adjacent) {
        session.seekTarget = time < 0
          ? { ...adjacent, time, fromEnd: true }
          : { ...adjacent, time: time - duration, fromEnd: false };
        session.requestedChunkIndex = session.seekTarget.index;
        session.requestedPartIndex = session.seekTarget.part;
        this.notifySessionNavigation(session);
        this.pauseRequested = Boolean(this.pauseRequested || (audio.paused && !session.practice?.binding?.holding));
        audio.pause();
        if (typeof audio.onended === 'function') audio.onended();
        this.updateStatus(this.settings.settingsLanguage === 'chinese' ? '正在跨段定位' : 'Seeking across segments', {
          canSeek: true, canPause: true, canStop: true,
          isPaused: this.pauseRequested, phase: 'queued', status: this.pauseRequested ? 'paused' : 'running',
        });
        return true;
      }
    }
    return this.seekCurrentAudioToTime(currentTime + delta);
  }

  seekCurrentAudioToTime(seekTime) {
    const audio = this.currentAudio;
    const requestedTime = Number(seekTime);
    if (!audio || !Number.isFinite(requestedTime)) {
      return false;
    }

    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    cancelRewind(audio);
    try {
      audio.currentTime = duration
        ? Math.min(duration, Math.max(0, requestedTime))
        : Math.max(0, requestedTime);
      this.activeSession?.practice?.binding?.seek();
    } catch (error) {
      return false;
    }

    if (!duration) {
      return true;
    }

    const chunkIndex = Math.max(0, (this.readerState.currentChunk || 1) - 1);
    const chunkProgress = duration ? this.getSegmentTiming().fraction : 0;
    this.setReaderState({
      progress: progressAt(this.activeSession, chunkIndex, chunkProgress, this.readerState.totalChunks),
    });
    return true;
  }

  seekCurrentSegmentToTime(time) {
    const session = this.activeSession;
    const audio = this.currentAudio;
    if (!audio || !Number.isFinite(time) || session?.seekTarget) return false;
    const index = Math.max(0, (this.readerState.currentChunk || 1) - 1);
    if (!this.isActive(session) || getSpeechParts(session, index).length <= 1) return this.seekCurrentAudioToTime(time);
    const timing = this.getSegmentTiming();
    let localTime = Math.max(0, Math.min(timing.duration, time));
    let part = 0;
    while (part + 1 < timing.durations.length && localTime >= timing.durations[part]) {
      localTime -= timing.durations[part++];
    }
    if (part === (session.currentPartIndex || 0)) return this.seekCurrentAudioToTime(localTime);
    session.seekTarget = { index, part, time: localTime, fromEnd: false };
    session.requestedChunkIndex = index;
    session.requestedPartIndex = part;
    this.notifySessionNavigation(session);
    this.pauseRequested = Boolean(this.pauseRequested || (audio.paused && !session.practice?.binding?.holding));
    audio.pause();
    audio.onended?.();
    this.setReaderState({ canSeek: false, canPause: true, isPaused: this.pauseRequested });
    return true;
  }

  jumpToAdjacentChunk(deltaChunks, fraction) {
    const session = this.activeSession;
    const total = Math.max(0, Math.floor(Number(this.readerState.totalChunks) || 0));
    const currentChunk = Math.max(0, Math.floor(Number(this.readerState.currentChunk) || 0));
    const delta = Math.trunc(Number(deltaChunks) || 0);

    const scrub = Number.isFinite(fraction);
    if (!this.isActive(session) || session.kind === 'audio-export' || !total || !currentChunk || (!delta && !scrub)) {
      return false;
    }

    const currentIndex = Math.max(0, Math.min(total - 1, currentChunk - 1));
    const targetIndex = Math.max(0, Math.min(total - 1, currentIndex + delta));
    if (targetIndex === currentIndex && !scrub) {
      return false;
    }

    const paused = !!(this.pauseRequested || this.readerState.isPaused);
    this.pauseRequested = paused;
    let part = 0, partFraction = 0;
    if (scrub) {
      planSpeechParts(session, targetIndex, true);
      const timing = this.getSegmentTiming(session, targetIndex, 0, 0);
      let time = fraction * timing.duration;
      while (part + 1 < timing.durations.length && time >= timing.durations[part]) time -= timing.durations[part++];
      partFraction = Math.max(0, Math.min(1, time / timing.durations[part]));
    }
    session.requestedChunkIndex = targetIndex;
    session.requestedPartIndex = part;
    session.seekTarget = null;
    // Ordinary paused navigation must not start a new paid synthesis. A ready
    // part may load silently; an uncached target waits for explicit resume.
    session.pendingJump = scrub || paused
      ? { index: targetIndex, part, time: 0, fraction: fraction || 0, partFraction } : null;
    this.notifySessionNavigation(session);

    const audio = this.currentAudio;
    if (audio && typeof audio.pause === 'function') {
      audio.pause();
    }
    if (audio && typeof audio.onended === 'function') {
      audio.onended();
    }

    this.updateStatus(`${getSpeechEngineLabel(this.settings)} jump ${targetIndex + 1}/${total}`, {
      canPause: true,
      ...getChunkNavigationState(targetIndex + 1, total),
      canSeek: false,
      canStop: true,
      currentChunk: targetIndex + 1,
      currentText: previewText(session.chunks?.[targetIndex] || ''),
      isPaused: paused,
      phase: paused ? 'paused' : 'queued',
      preparationStatus: '',
      progress: progressAt(session, targetIndex, fraction || 0, total),
      status: paused ? 'paused' : 'running',
      totalChunks: total,
    });

    return true;
  }

  syncCurrentAudioState() {
    const audio = this.currentAudio;
    if (!audio || audio.noteReaderFinished || !this.isActive(this.activeSession)) return;
    if (audio.ended) audio.onended?.();
    else if (audio.paused) audio.onpause?.();
  }

  async pauseOrResume() {
    if (this.pauseRequested && this.sleepTimer?.check()) return;
    const session = this.activeSession;
    session?.wakePdfProducer?.();
    const action = this.playbackControlRevision = (this.playbackControlRevision || 0) + 1;
    const audio = this.activeSession?.seekTarget ? null : this.currentAudio;

    if (this.activeSession && this.activeSession.kind === 'audio-export') {
      new Notice('CozyCat Read Aloud: audio export can be stopped but not paused.', 6000);
      return;
    }

    if (session?.practice?.waiting) {
      this.pauseRequested = !this.pauseRequested;
      session.practice.pause(this.pauseRequested);
      if (this.pauseRequested) this.playbackTimings?.suspend();
      session.preparationPool?.pause(this.pauseRequested);
      this.updateStatus(this.pauseRequested ? 'CozyCat Read Aloud paused' : 'CozyCat Read Aloud playing', {
        canPause:true, isPaused:this.pauseRequested, phase:this.pauseRequested ? 'paused' : 'playing',
        status:this.pauseRequested ? 'paused' : 'running',
      });
      return;
    }

    if (!audio) {
      if (!this.activeSession) {
        new Notice('CozyCat Read Aloud: nothing is playing.');
        return;
      }

      this.pauseRequested = !this.pauseRequested;
      this.activeSession?.preparationPool?.pause(this.pauseRequested);
      if (!this.pauseRequested) session.wakePlayback?.();
      this.activeSession?.readingWait?.pause(this.pauseRequested);
      this.playbackTimings?.suspend();
      const parsingPdf = session.kind === 'pdf-progressive' && !session.productionComplete
        && (session.prefetchBaseIndex ?? 0) >= session.chunks.length;
      this.updateStatus(this.pauseRequested ? 'CozyCat Read Aloud paused' : 'CozyCat Read Aloud waiting', {
        canPause: true,
        ...getChunkNavigationState(this.readerState.currentChunk, this.readerState.totalChunks),
        canSeek: false,
        canStop: true,
        isPaused: this.pauseRequested,
        phase: this.pauseRequested ? 'paused' : parsingPdf ? 'extracting PDF' : 'synthesizing',
        ...(parsingPdf && session.pdfPageProgress),
        status: this.pauseRequested ? 'paused' : 'running',
      });
      return;
    }

    // play() on an ended HTMLMediaElement restarts it from the beginning.
    // Let the existing queue finish this element instead of replaying it.
    if (audio.noteReaderFinished || audio.ended) {
      if (audio.ended && !audio.noteReaderFinished) audio.onended?.();
      return;
    }
    if (audio.paused || this.pauseRequested) {
      this.pauseRequested = false;
      if (!session?.practice?.sentences) resumeWithContext(audio, this.settings.resumeRewindSeconds);
      this.activeSession?.preparationPool?.pause(false);
      this.activeSession?.readingWait?.pause(false);
      try {
        await audio.play();
      } catch (error) {
        if (this.currentAudio !== audio || !this.isActive(session) || audio.noteReaderFinished
          || action !== this.playbackControlRevision || (error?.name === 'AbortError' && this.pauseRequested)) return;
        throw error;
      }
      if (this.currentAudio !== audio || !this.isActive(session) || audio.noteReaderFinished) {
        audio.pause();
        return;
      }
      if (action !== this.playbackControlRevision || this.pauseRequested) {
        if (this.pauseRequested) audio.pause();
        return;
      }
      this.updateStatus('CozyCat Read Aloud playing', {
        canPause: true,
        ...getChunkNavigationState(this.readerState.currentChunk, this.readerState.totalChunks),
        canSeek: true,
        canStop: true,
        isPaused: false,
        phase: 'playing',
        status: 'running',
      });
    } else {
      this.pauseRequested = true;
      markPaused(audio);
      this.activeSession?.preparationPool?.pause(true);
      this.activeSession?.readingWait?.pause(true);
      this.playbackTimings?.suspend();
      audio.pause();
      void this.runUserAction('Save reading position', () => this.saveSessionReadingPosition(this.activeSession));
      this.updateStatus('CozyCat Read Aloud paused', {
        canPause: true,
        ...getChunkNavigationState(this.readerState.currentChunk, this.readerState.totalChunks),
        canSeek: true,
        canStop: true,
        isPaused: true,
        phase: 'paused',
        status: 'paused',
      });
    }
  }

  async cancelSessionOperations(session, options = {}) {
    if (session) {
      session.mimoAligner?.dispose();
      session.practice?.interrupt();
      session.cancelGap?.();
      session.stopped = true;
      session.wakePlayback?.();
      session.readingWait?.dispose();
      session.preparationPool?.clear();
      if (this.activeSession === session) this.playbackTimings?.suspend();
      for (const controller of session.systemSpeechControllers || []) controller.abort();
      for (const controller of session.realtimeControllers || []) controller.abort();
      this.notifySessionChunkWaiters(session);
      for (const wake of Array.from(session.operationWaiters || [])) wake();
    }

    const pdfTask = session?.pdfLoadingTask;
    if (session) session.pdfLoadingTask = null;

    if (this.activeSession === session && this.currentProcess) {
      this.currentProcess.kill();
      this.currentProcess = null;
    }

    if (this.activeSession === session && this.currentRequests instanceof Set) {
      for (const request of Array.from(this.currentRequests)) {
        request.destroy();
      }
      this.currentRequests.clear();
    }

    if (this.activeSession === session && this.currentAudio) {
      const audio = this.currentAudio;
      audio.noteReaderCancel?.();
      audio.pause();
      this.releaseAudioSource(audio);
      audio.removeAttribute('src');
      audio.load();
      if (this.currentAudio === audio) this.currentAudio = null;
    }
    if (typeof pdfTask?.destroy === 'function') {
      const release = Promise.resolve().then(() => pdfTask.destroy()).catch(() => {
        console.warn(`[${PLUGIN_ID}] Could not cancel PDF loading`);
      });
      if (options.deferCleanup) this.trackSessionCleanup(release); else await release;
    }
  }

  trackSessionCleanup(operation) {
    const jobs = this.sessionCleanupJobs ||= new Set();
    const job = Promise.resolve(operation).catch(() => {
      console.warn('[note-reader-cosyvoice] Stopped-session cleanup could not complete.');
    }).finally(() => jobs.delete(job));
    jobs.add(job); return job;
  }

  async stopReading(options = {}) {
    this.sleepTimer?.cancel();
    this.mediaControls?.dispose();
    if (!options.preservePendingActions) this.webActionSequence = (this.webActionSequence || 0) + 1;
    if (!options.preserveReadingStart) this.readingStartSequence = (this.readingStartSequence || 0) + 1;
    const previous = this.activeSession;
    // Capture the current audio position before cancellation, but do not make a new reading wait on disk writes.
    const saved = Promise.resolve(this.saveSessionReadingPosition(previous)).catch(() => {
      console.warn('[note-reader-cosyvoice] Reading position could not be saved.');
    });
    this.transitionSessionPhase(previous, 'stopping');
    const stoppedAt = ++this.sequence;
    this.pauseRequested = false;
    await this.cancelSessionOperations(previous, options);
    this.transitionSessionPhase(previous, 'idle');

    if (this.sequence === stoppedAt && this.activeSession === previous) {
      this.activeSession = null;
      this.updateStatus('CozyCat Read Aloud idle', createReaderState());
    }

    const cleanup = saved.then(() => previous && this.settings?.cleanupCache ? this.cleanupSessionFiles(previous) : undefined);
    if (options.deferCleanup) this.trackSessionCleanup(cleanup);
    else { await cleanup; await Promise.all(this.sessionCleanupJobs || []); }

    if (!options.silent) {
      new Notice('CozyCat Read Aloud: stopped.');
    }
  }

  async cleanupSessionFiles(session, options = {}) {
    if (!session || !Array.isArray(session.files)) {
      return;
    }

    const preservedPaths = new Set(
      (Array.isArray(options.preservePaths) ? options.preservePaths : [])
        .filter(Boolean)
        .map((filePath) => path.resolve(filePath))
    );
    for (const filePath of session.files) {
      if (preservedPaths.has(path.resolve(filePath))) {
        continue;
      }
      await this.removeTempFile(filePath);
    }
  }

  async removeTempFile(filePath) {
    if (!this.cacheDir || path.dirname(path.resolve(filePath)) !== path.resolve(this.cacheDir)) {
      return;
    }

    try {
      await fs.promises.unlink(filePath);
    } catch (error) {
      if (error && error.code !== 'ENOENT') {
        console.warn(`[${PLUGIN_ID}] Could not remove temp file`, filePath, error);
      }
    }
  }

  isActive(session) {
    return Boolean(session && this.activeSession === session && !session.stopped && session.id === this.sequence);
  }

  updateStatus(text, patch = {}) {
    if (patch && patch.phase && this.activeSession) {
      this.transitionSessionPhase(this.activeSession, patch.phase);
    }
    this.setReaderState({
      label: text,
      ...patch,
    });
  }

  async writeRuntimeLog(stage, _details = {}) {
    if (!this.logPath || !this.settings || !this.settings.diagnosticLogging) {
      return;
    }

    const event = createSafeRuntimeLogEvent(stage, this.settings);
    if (!event) {
      return;
    }

    const line = `${JSON.stringify(event)}\n`;

    try {
      const stat = await fs.promises.lstat(this.logPath).catch((error) => {
        if (error && error.code === 'ENOENT') {
          return null;
        }
        throw error;
      });
      if (stat && (!stat.isFile() || stat.nlink !== 1)) return;
      if (stat && stat.size + Buffer.byteLength(line, 'utf8') > RUNTIME_LOG_MAX_BYTES) {
        await fs.promises.unlink(this.logPath);
      }
      await fs.promises.appendFile(this.logPath, line, { encoding: 'utf8', mode: 0o600 });
    } catch (error) {
      console.warn(`[${PLUGIN_ID}] Could not write runtime log`, error);
    }
  }
};

class CosyVoiceReaderView extends ItemView {
  translate(text) {
    if (this.plugin.settings?.settingsLanguage !== 'chinese') return translateInterface(this.plugin.settings?.settingsLanguage, text);
    return {
      'Voice Reader': '语音朗读', 'Voice reader controls': '朗读控制面板',
      'Previous chunk': '上一段', 'Next chunk': '下一段', 'Reading progress': '朗读进度',
      'Read selection': '朗读选中文字', 'Read from selection': '从选中位置朗读',
      'Read file': '朗读全文', 'Export audio': '导出音频',
      'Reading text': '朗读视图',
      'Reading view': '朗读视图',
      'Reading toolbar': '朗读工具栏',
      'Focus reading': '专注朗读',
      'Open reading view': '进入朗读视图',
      'Exit reading view': '退出朗读视图',
      'Export & insert audio': '导出并插入音频', 'Retry merge only': '仅重试拼接',
      'Resume file': '从上次位置续读', 'Resume': '继续', 'Pause': '暂停', 'Stop': '停止',
      'Resume reading (or press Space)': '继续朗读（也可按空格键）',
      'Pause reading (or press Space)': '暂停朗读（也可按空格键）',
      'Export all, selected, or remaining audio from the current note, PDF, HTML or web page': '导出当前笔记、PDF、HTML 或网页的全部、选中部分或选中位置以后的音频',
      'Export audio and insert it into the current Markdown note': '导出音频并插入当前 Markdown 笔记',
      'Audio can be inserted into Markdown notes, not PDF, HTML or web pages': '音频只能插入 Markdown 笔记，不能插入 PDF、HTML 或网页',
      'Reuse the kept synthesized segments without making any TTS API requests': '复用保留的分段音频，不再调用语音 API',
      'Phase': '阶段', 'Source': '来源', 'Text': '文本',
      'Overall progress': '全文进度', 'Current segment': '当前段',
      'Current segment progress': '当前段播放进度', 'Waiting for audio': '等待音频',
    }[text] || text;
  }

  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.handlePanelKeydown = this.handlePanelKeydown.bind(this);
  }

  getViewType() {
    return VIEW_TYPE;
  }

  getDisplayText() {
    return this.translate('Voice Reader');
  }

  getIcon() {
    return 'volume-2';
  }

  async onOpen() {
    this.plugin.registerReaderView(this);
  }

  async onClose() {
    clearTimeout(this.outlineTimer);
    this.panel?.scrubbing?.dispose();
    this.sidebarOutline?.destroy();
    this.sidebarOutline = null; this.panel = null;
    this.plugin.unregisterReaderView(this);
  }

  scheduleOutlineRefresh(file) {
    if (!this.sidebarOutline || (file && file !== this.sidebarOutline.file)) return;
    clearTimeout(this.outlineTimer);
    this.outlineTimer = setTimeout(() => this.sidebarOutline?.refresh(), 150);
  }

  render(checkDocument = false) {
    if (this.sidebarOutline?.pointerBusy) return;
    if (this.plugin.bufferingHint?.visibleSession === this.plugin.activeSession
      && this.bufferingHintEl?.contains(this.bufferingHintEl.ownerDocument.activeElement)) return;
    const outlineFocus = this.sidebarOutline?.root.contains(this.sidebarOutline.root.ownerDocument.activeElement)
      ? this.sidebarOutline.root.ownerDocument.activeElement : null;
    const outlineScroll = this.sidebarOutline?.list.scrollTop;
    const outlinePath = this.sidebarOutline?.path;
    const outlineCurrent = this.sidebarOutline?.current;
    const root = this.contentEl || this.containerEl.children[1] || this.containerEl;
    const state = this.plugin.readerState || createReaderState();
    const language = this.plugin.settings?.settingsLanguage;
    const layout = [language, this.plugin.settings?.copilotChatEnabled !== false, Boolean(this.plugin.pendingAudioMerge)].join('|');
    if (this.panel?.root === root && this.panel.layout === layout) {
      this.updatePanel(state, checkDocument);
      return;
    }
    this.panel?.scrubbing?.dispose();
    const r = this.panel = { root, layout };
    this.chunkSeekEditing = this.volumeInteracting = false;

    this.sidebarOutline?.root.remove();
    this.bufferingHintEl?.remove();
    root.empty();
    root.addClass('note-reader-cosyvoice-view');
    root.classList.toggle('note-reader-outline-focused', Boolean(this.outlineFocused));
    root.setAttribute('tabindex', '0');
    root.setAttribute('aria-label', this.translate('Voice reader controls'));
    root.addEventListener('keydown', this.handlePanelKeydown);

    const header = root.createDiv({ cls: 'note-reader-cosyvoice-panel-header' });
    r.header = header;
    const progressHeading = header.createDiv({ cls: 'note-reader-progress-heading' });
    r.title = progressHeading.createEl('h3', { text: this.translate('Voice Reader') });
    r.status = progressHeading.createDiv({ cls: 'note-reader-cosyvoice-state' });
    const followActions = progressHeading.createDiv({ cls: 'note-reader-follow-actions' });
    r.follow = this.createIconButton(followActions, 'move-vertical', 'Auto-follow',
      () => toggleFollowing(this.plugin, kindFor(this.plugin)), false, { triggerOnPointerDown: true });
    r.locate = this.createIconButton(followActions, 'corner-up-left', this.plugin.settings.settingsLanguage === 'chinese'
      ? '定位正在朗读的位置' : 'Locate current reading', () => this.plugin.locateCurrentReading(this),
      !this.plugin.activeSession || this.plugin.activeSession.kind === 'audio-export', { triggerOnPointerDown: true });
    r.sleep = this.createIconButton(followActions, 'moon', language === 'chinese' ? '睡眠定时' : 'Sleep timer',
      () => this.plugin.sleepTimer?.open(r.sleep, language === 'chinese'), true);
    r.stop = this.createIconButton(followActions, 'square', 'Stop',
      () => this.runPluginAction('Stop', () => this.plugin.stopReading()), !state.canStop, { triggerOnPointerDown: true });
    const progressWrap = r.overall = root.createDiv({ cls: 'note-reader-cosyvoice-progress-wrap' });
    const meta = progressWrap.createDiv({ cls: 'note-reader-cosyvoice-meta' });
    r.segmentCount = meta.createSpan();
    r.percent = meta.createSpan();
    r.sleepStatus = meta.createSpan({ cls: 'cozy-sleep-status', attr: { role: 'timer', 'aria-live': 'off' } });
    r.remaining = meta.createSpan({ cls: 'note-reader-remaining' });
    r.partial = progressWrap.createDiv({ cls: 'note-reader-cosyvoice-meta',
      text: language === 'chinese' ? '仅计已解析页面，随解析更新' : 'Parsed pages only; updates as parsing continues' });
    const canNavigateProgress = state.canSeek || state.canNextChunk || state.canPreviousChunk;
    const progressTrack = r.track = progressWrap.createDiv({
      cls: `note-reader-cosyvoice-progress-track${canNavigateProgress ? ' is-seekable' : ''}`,
    });
    r.fill = progressTrack.createDiv({ cls: 'note-reader-cosyvoice-progress-fill' });
    const progressInput = r.progress = progressTrack.createEl('input', {
      cls: 'note-reader-cosyvoice-progress-input',
      attr: {
        'aria-label': `${this.translate('Reading progress')} - ${this.plugin.settings?.settingsLanguage === 'chinese'
          ? '按播放时间跳转，未合成部分按估算时间定位。'
          : 'Seek by playback time; unprepared audio uses estimated timing.'}`,
        max: '1000',
        min: '0',
        step: '1',
        'aria-description': this.plugin.settings?.settingsLanguage === 'chinese'
          ? '松开后跳转；未合成的音频需要等待。'
          : 'Release to seek; unprepared audio requires synthesis.',
        type: 'range',
        value: String(Math.round(state.progress * 1000)),
      },
    });
    r.scrubbing = bindOverallSeek(progressInput, this.plugin, () => this.render(), value => {
      r.fill.style.width = Math.round(value * 100) + '%';
    });
    const seekControls = r.transport = root.createDiv({ cls: 'note-reader-transport' });
    const zhControls = this.plugin.settings?.settingsLanguage === 'chinese';
    r.previous = this.createIconButton(seekControls, 'skip-back', 'Previous chunk', () => {
      this.plugin.jumpToAdjacentChunk(-1);
    }, !state.canPreviousChunk, { triggerOnPointerDown: true });
    r.back = this.createIconButton(seekControls, 'rotate-ccw', zhControls ? '后退 5 秒' : 'Back 5s', () => {
      this.plugin.seekCurrentAudioBySeconds(-KEYBOARD_SEEK_SECONDS);
    }, !state.canSeek && !this.plugin.activeSession?.seekTarget, { triggerOnPointerDown: true });
    r.pause = this.createIconButton(seekControls, 'pause', 'Pause',
      () => this.runPluginAction('Pause', () => this.plugin.pauseOrResume()), !state.canPause, { triggerOnPointerDown: true });
    r.pause.addClass('note-reader-transport-primary');
    r.forward = this.createIconButton(seekControls, 'rotate-cw', zhControls ? '前进 5 秒' : 'Forward 5s', () => {
      this.plugin.seekCurrentAudioBySeconds(KEYBOARD_SEEK_SECONDS);
    }, !state.canSeek && !this.plugin.activeSession?.seekTarget, { triggerOnPointerDown: true });
    for (const button of [r.back, r.forward]) button.addClass('note-reader-transport-seek');
    r.next = this.createIconButton(seekControls, 'skip-forward', 'Next chunk', () => {
      this.plugin.jumpToAdjacentChunk(1);
    }, !state.canNextChunk, { triggerOnPointerDown: true });
    this.createChunkSeekPanel(root, state);

    const playbackOptions = root.createDiv({ cls: 'note-reader-cosyvoice-playback-options' });
    this.createSpeedPanel(playbackOptions);
    this.createVolumePanel(playbackOptions);

    r.actions = root.createEl('details', { cls: 'note-reader-primary-actions' });
    r.actions.createEl('summary', { text: zhControls ? '朗读其他内容' : 'Read something else' });
    const actions = r.actions.createDiv({ cls: 'note-reader-cosyvoice-actions' });
    const canExportFile = typeof this.plugin.canExportCurrentFile !== 'function'
      || this.plugin.canExportCurrentFile();
    const canInsertExport = typeof this.plugin.canInsertAudioExportIntoCurrentNote !== 'function'
      || this.plugin.canInsertAudioExportIntoCurrentNote();
    this.createActionButton(actions, 'play', 'Read selection', () => {
      this.runPluginAction('Read selection', () => this.plugin.readSelection());
    }, false, { triggerOnPointerDown: true });
    this.createActionButton(actions, 'list-start', 'Read from selection', () => {
      this.runPluginAction('Read from selection', () => this.plugin.readFromSelection());
    }, false, { triggerOnPointerDown: true });
    this.createActionButton(actions, 'file-text', 'Read file', () => {
      this.runPluginAction('Read file', () => this.plugin.readCurrentNote());
    }, false, { triggerOnPointerDown: true });
    this.sidebarOutline ||= new SidebarOutline(this.plugin, root.ownerDocument, focused => {
      this.outlineFocused = focused; root.classList.toggle('note-reader-outline-focused', focused);
    });
    root.appendChild(this.sidebarOutline.root);
    const extra = root.createEl('details', { cls: 'note-reader-sidebar-extra' });
    extra.open = Boolean(this.extraOpen);
    extra.createEl('summary', { text: zhControls ? '更多操作' : 'More actions' });
    extra.addEventListener('toggle', () => { this.extraOpen = extra.open; });
    const secondaryActions = extra.createDiv({ cls: 'note-reader-cosyvoice-actions' });
    r.practice = this.createActionButton(secondaryActions, 'repeat', zhControls ? '跟读模式' : 'Shadowing',
      () => this.plugin.openPractice());
    r.replay = this.createActionButton(secondaryActions, 'repeat-1', zhControls ? '重听本句' : 'Replay current sentence',
      () => this.plugin.replayReading());
    r.previousSentence = this.createActionButton(secondaryActions, 'step-back', zhControls ? '重听上一句' : 'Replay previous sentence',
      () => this.plugin.replayReading(true));
    this.createActionButton(secondaryActions, 'audio-lines', 'Reading toolbar', () => {
      this.runPluginAction('Reading toolbar', () => this.plugin.toggleReadingToolbar());
    }, false, { triggerOnPointerDown: true });
    const readingViewButton = r.readingView = this.createActionButton(secondaryActions, 'book-open', 'Focus reading', () => {
      this.runPluginAction('Focus reading', () => this.plugin.toggleDocumentView());
    }, false, { triggerOnPointerDown: true });
    readingViewButton.setAttribute('aria-pressed', String(Boolean(this.plugin.documentViews?.size)));
    readingViewButton.setAttribute('aria-description', this.translate(this.plugin.documentViews?.size ? 'Exit reading view' : 'Open reading view'));
    r.export = this.createActionButton(secondaryActions, 'download', 'Export audio', () => {
      this.runPluginAction('Export audio', () => this.plugin.exportCurrentFileAudio({ insertAfterExport: false }));
    }, !canExportFile, {
      title: 'Export all, selected, or remaining audio from the current note, PDF, HTML or web page',
      triggerOnPointerDown: true,
    });
    r.insert = this.createActionButton(secondaryActions, 'paperclip', 'Export & insert audio', () => {
      this.runPluginAction('Export and insert audio', () => this.plugin.exportCurrentFileAudio({ insertAfterExport: true }));
    }, !canInsertExport, {
      title: canInsertExport
        ? 'Export audio and insert it into the current Markdown note'
        : 'Audio can be inserted into Markdown notes, not PDF, HTML or web pages',
      triggerOnPointerDown: true,
    });
    if (this.plugin.settings.copilotChatEnabled !== false) r.chat = this.createActionButton(secondaryActions, 'messages-square', zhControls ? '聊天朗读' : 'Read Copilot chat', () => {
      this.runPluginAction('Read Copilot chat', () => this.plugin.openCopilotChat());
    }, this.plugin.activeSession?.kind === 'audio-export', { triggerOnPointerDown: true });
    const hasPendingAudioMerge = typeof this.plugin.hasPendingAudioMerge === 'function'
      && this.plugin.hasPendingAudioMerge();
    if (hasPendingAudioMerge) {
      r.retry = this.createActionButton(actions, 'refresh-cw', 'Retry merge only', () => {
        this.runPluginAction('Retry merge only', () => this.plugin.retryPendingAudioMerge());
      }, Boolean(this.plugin.activeSession), {
        title: 'Reuse the kept synthesized segments without making any TTS API requests',
        triggerOnPointerDown: true,
      });
    }
    const canResumeFile = typeof this.plugin.canResumeCurrentFile === 'function'
      && this.plugin.canResumeCurrentFile();
    r.resume = this.createActionButton(actions, 'history', 'Resume file', () => {
      this.runPluginAction('Resume file', () => this.plugin.resumeCurrentFile());
    }, !canResumeFile, { triggerOnPointerDown: true });

    const details = extra.createDiv({ cls: 'note-reader-cosyvoice-details' });
    details.createDiv({ cls: 'note-reader-cosyvoice-detail-label', text: this.translate('Phase') });
    r.phase = details.createDiv({ cls: 'note-reader-cosyvoice-detail-value' });
    details.createDiv({ cls: 'note-reader-cosyvoice-detail-label', text: this.translate('Source') });
    r.source = details.createDiv({ cls: 'note-reader-cosyvoice-detail-value' });
    r.totalTitle = details.createDiv({ cls: 'note-reader-cosyvoice-detail-label',
      text: zhControls ? '预计总时长' : 'Estimated total' });
    r.total = details.createDiv({ cls: 'note-reader-cosyvoice-detail-value' });
    r.error = root.createDiv({ cls: 'note-reader-cosyvoice-error' });

    const preview = root.createDiv({ cls: 'note-reader-cosyvoice-preview' });
    preview.createDiv({ cls: 'note-reader-cosyvoice-detail-label', text: this.translate('Text') });
    r.preview = preview.createDiv({
      cls: 'note-reader-cosyvoice-preview-text',
      text: state.currentText || '-',
    });
    this.updatePanel(state, true);
    if (outlineScroll !== undefined && outlinePath === this.sidebarOutline.path
      && (outlineCurrent === this.sidebarOutline.current || !this.sidebarOutline.state?.follow || this.sidebarOutline.state?.manual))
      this.sidebarOutline.list.scrollTop = outlineScroll;
    if (outlineFocus?.isConnected) outlineFocus.focus({ preventScroll: true });
  }

  updateReadingWait(model) {
    this.waitEl = renderReadingWait(this.plugin,this.panel?.header,this.waitEl,model,setIcon);
    if (this.bufferingHintEl) this.bufferingHintEl.hidden = !!model;
  }

  updatePanel(state, checkDocument) {
    const r = this.panel, plugin = this.plugin, session = plugin.activeSession, settings = plugin.settings;
    const lang = settings.settingsLanguage, zh = lang === 'chinese', exporting = session?.kind === 'audio-export';
    const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
    const practice = plugin.practiceStatus?.();
    renderPracticeStrip(r.header,plugin,session?.practice,setIcon);
    r.practice.disabled = !!session && !session.practice;
    r.practice.setAttribute('aria-pressed', String(!!practice));
    const label = [practice, playbackStatusText(state, lang, exporting)].filter(Boolean).join(' · ');
    text(r.status, label); r.status.className = 'note-reader-cosyvoice-state is-' + state.status;
    text(r.phase, preparationStatusText(state, lang) || label); text(r.source, state.source || '-');
    text(r.error, state.error || ''); r.error.hidden = !state.error; text(r.preview, state.currentText || '-');
    this.bufferingHintEl = renderBufferingHint(plugin, r.header, this.bufferingHintEl, setIcon);
    this.updateReadingWait(session?.readingWait?.view());
    const active = !!session || !!state.canPause || !!state.canStop;
    r.title.hidden = active;
    r.status.hidden = !active && state.phase === 'idle';
    r.overall.hidden = !active;
    r.transport.hidden = r.segmentPanel.hidden = !active || exporting;
    r.stop.hidden = !active;
    plugin.sleepTimer?.paint(r.sleep, zh);
    const sleepStatus = plugin.sleepTimer?.status(zh) || '';
    text(r.sleepStatus, sleepStatus);
    r.sleepStatus.hidden = !sleepStatus;
    if (r.active !== active) {
      r.active = active;
      r.actions.open = !active;
      r.actions.classList.toggle('is-idle', !active);
    }
    updateFollowButton(r.follow, plugin, kindFor(plugin), setIcon); r.locate.disabled = !session || exporting;
    r.previous.disabled = !state.canPreviousChunk || exporting; r.next.disabled = !state.canNextChunk || exporting;
    const canSeek = !exporting && (state.canSeek || state.canNextChunk || state.canPreviousChunk);
    r.progress.disabled = !canSeek; r.track.classList.toggle('is-seekable', !!canSeek);
    paintPrepared(r.track,plugin);
    if (!r.scrubbing()) {
      r.progress.value = String(Math.round(state.progress * 1000));
      r.fill.style.width = Math.round(state.progress * 100) + '%';
    }
    text(r.segmentCount, this.translate('Overall progress') + ' ' + formatProgressLabel(state));
    text(r.percent, Math.round(state.progress * 100) + '%');
    const timing = plugin.getSegmentTiming(), speed = normalizePlaybackRate(settings.playbackSpeed);
    const estimate = estimatePlayback(session, Math.max(0, (state.currentChunk || 1) - 1), timing.current,
      effectiveSynthesisSpeed({ ...(session?.synthesisSettings || settings), speechEngine: session?.speechEngine || settings.speechEngine }), speed);
    r.totalTitle.hidden = r.total.hidden = r.remaining.hidden = !estimate; r.partial.hidden = !estimate?.partial;
    if (estimate) {
      text(r.total, formatDuration(estimate.total));
      text(r.remaining, practiceClock(session?.practice,zh,(zh ? '剩余约 ' : 'Remaining ~') + formatDuration(estimate.remaining)));
      r.remaining.title = (zh ? '预计总时长 ' : 'Estimated total ') + formatDuration(estimate.total)
        + (zh ? '，不含等待和暂停时间。' : '; excludes waits and pauses.');
    }
    r.chunk.disabled = !(state.canSeek && timing.duration > 0 && !session?.seekTarget);
    if (this.chunkSeekAudio !== plugin.currentAudio || r.chunk.disabled) this.chunkSeekEditing = false;
    if (!this.chunkSeekEditing) {
      r.chunk.value = String(timing.duration > 0 ? Math.round(timing.current / timing.duration * 1000) : 0);
      text(r.chunkTime, r.chunk.disabled ? this.translate('Waiting for audio') : formatDuration(timing.current) + ' / ' + formatDuration(timing.duration));
    }
    r.back.disabled = r.forward.disabled = exporting || (!state.canSeek && !session?.seekTarget);
    r.stop.disabled = !state.canStop; r.pause.disabled = !state.canPause;
    const replay = plugin.replayTarget?.();
    r.replay.hidden = !replay;
    r.previousSentence.hidden = !plugin.replayTarget?.(true);
    if (replay) {
      const name = replay.sentence ? (zh ? '重听本句' : 'Replay current sentence') : (zh ? '重听当前小段' : 'Replay current audio part');
      text(r.replay.children[1], name);
      r.replay.setAttribute('aria-label', name); r.replay.setAttribute('aria-description', name);
    }
    if (r.paused !== !!state.isPaused) {
      r.paused = !!state.isPaused;
      const hint = this.translate(r.paused ? 'Resume reading (or press Space)' : 'Pause reading (or press Space)');
      setIcon(r.pause, r.paused ? 'play' : 'pause');
      r.pause.setAttribute('aria-label', hint); r.pause.setAttribute('aria-description', hint);
    }
    if (r.chat) r.chat.disabled = exporting;
    if (r.retry) r.retry.disabled = !!session;
    const sentenceStart = plugin.getCurrentReadingHighlight?.()?.sentence?.start;
    if (checkDocument || r.lastSession !== session) {
      r.export.disabled = plugin.canExportCurrentFile?.() === false;
      r.insert.disabled = plugin.canInsertAudioExportIntoCurrentNote?.() === false;
      r.resume.disabled = !plugin.canResumeCurrentFile?.();
      r.readingView.setAttribute('aria-pressed', String(!!plugin.documentViews?.size));
      r.readingView.setAttribute('aria-description', this.translate(plugin.documentViews?.size ? 'Exit reading view' : 'Open reading view'));
      this.sidebarOutline.refreshIfChanged();
    } else if (r.lastChunk !== state.currentChunk || r.lastPart !== session?.currentPartIndex || r.lastSentence !== sentenceStart) this.sidebarOutline.updateCurrent();
    r.lastSentence = sentenceStart;
    r.lastChunk = state.currentChunk; r.lastPart = session?.currentPartIndex;
    r.lastSession = session;
    if (r.speed !== speed) {
      r.speed = speed; r.showRate(speed);
      for (const [value, button] of r.presets) {
        button.classList.toggle('is-active', value === speed); button.setAttribute('aria-pressed', String(value === speed));
      }
    }
    if (!this.volumeInteracting) {
      const volume = Math.round(normalizeVolume(settings.playbackVolume) * 100);
      r.volume.value = String(volume); text(r.volumeLabel, volume + '%');
      this.paintVolumeIcon(volume);
    }
  }

  createChunkSeekPanel(parent, state) {
    const r = this.panel;
    const timing = this.plugin.getSegmentTiming();
    const duration = timing.duration;
    const enabled = Boolean(state.canSeek && duration > 0 && !this.plugin.activeSession?.seekTarget);
    const panel = r.segmentPanel = parent.createDiv({ cls: 'note-reader-cosyvoice-chunk-seek' });
    panel.createSpan({ text: this.translate('Current segment') });
    const current = timing.current;
    const slider = r.chunk = panel.createEl('input', { attr: {
      type: 'range', min: '0', max: '1000', step: '1',
      value: String(duration > 0 ? Math.round(current / duration * 1000) : 0),
      'aria-label': this.translate('Current segment progress'),
    } });
    slider.disabled = !enabled;
    const timeLabel = r.chunkTime = panel.createSpan({ text: enabled
      ? `${formatDuration(current)} / ${formatDuration(duration)}` : this.translate('Waiting for audio') });
    bindTimelineKeys(slider, this.plugin);
    const begin = () => {
      if (slider.disabled) return;
      this.chunkSeekEditing = true;
      this.chunkSeekAudio = this.plugin.currentAudio;
    };
    const finish = () => { this.chunkSeekEditing = false; };
    slider.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || slider.disabled) return;
      begin();
      try { slider.setPointerCapture(event.pointerId); } catch (_) { finish(); }
    });
    slider.addEventListener('keydown', event => { if (!event.defaultPrevented) begin(); });
    slider.addEventListener('blur', () => { finish(); this.render(); });
    slider.addEventListener('pointercancel', () => { finish(); this.render(); });
    slider.addEventListener('lostpointercapture', finish);
    slider.addEventListener('pointerup', finish);
    slider.addEventListener('input', () => {
      const d = this.plugin.getSegmentTiming().duration;
      timeLabel.textContent = `${formatDuration(Number(slider.value) / 1000 * d)} / ${formatDuration(d)}`;
    });
    slider.addEventListener('change', () => {
      if (!slider.disabled && this.chunkSeekAudio === this.plugin.currentAudio && this.plugin.readerState.canSeek
        && !this.plugin.activeSession?.seekTarget) {
        this.plugin.seekCurrentSegmentToTime(Number(slider.value) / 1000 * this.plugin.getSegmentTiming().duration);
      }
      finish();
      this.render();
    });
  }

  paintVolumeIcon(percent) {
    const icon = percent === 0 ? 'volume-x' : percent < 50 ? 'volume-1' : 'volume-2';
    if (this.panel.volumeIconName !== icon) {
      this.panel.volumeIconName = icon;
      setIcon(this.panel.volumeIcon, icon);
    }
  }

  createVolumePanel(parent) {
    const zh = this.plugin.settings?.settingsLanguage === 'chinese';
    const panel = parent.createDiv({ cls: 'cozy-volume-line' });
    this.panel.volumeIcon = panel.createSpan({ attr: { 'aria-hidden': 'true' } });
    const volume = normalizeVolume(this.plugin.settings?.playbackVolume);
    const slider = this.panel.volume = panel.createEl('input', { attr: {
      type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(volume * 100)),
      'aria-label': zh ? '\u64ad\u653e\u97f3\u91cf' : 'Playback volume',
    } });
    const label = this.panel.volumeLabel = panel.createSpan({ text: `${Math.round(volume * 100)}%` });
    slider.addEventListener('pointerdown', (event) => {
      if (Number.isFinite(event.button) && event.button !== 0) return;
      this.volumeInteracting = true;
      try { slider.setPointerCapture(event.pointerId); } catch (_) { this.volumeInteracting = false; }
    });
    const release = () => { this.volumeInteracting = false; };
    slider.addEventListener('lostpointercapture', release);
    slider.addEventListener('pointerup', release);
    slider.addEventListener('pointercancel', release);
    slider.addEventListener('blur', release);
    slider.addEventListener('keydown', () => { this.volumeInteracting = true; });
    slider.addEventListener('keyup', release);
    slider.addEventListener('input', () => {
      const next = this.plugin.setPlaybackVolume(Number(slider.value) / 100);
      label.textContent = `${Math.round(next * 100)}%`;
      this.paintVolumeIcon(Math.round(next * 100));
    });
    slider.addEventListener('change', () => {
      this.runPluginAction('Save playback volume', () => this.plugin.saveSettings());
    });
  }

  createSpeedPanel(parent) {
    const currentSpeed = normalizePlaybackRate(this.plugin.settings && this.plugin.settings.playbackSpeed);
    this.panel.presets = [];
    const options = parent.createDiv({ cls: 'cozy-rate-options' });
    options.setAttribute('role', 'group');
    options.setAttribute('aria-label', this.plugin.settings.settingsLanguage === 'chinese' ? '播放倍速' : 'Playback speed');
    for (const speed of getSpeedPresets()) {
      const isActive = Math.abs(currentSpeed - speed) < 0.001;
      const speedTitle = this.plugin.settings?.settingsLanguage === 'chinese'
        ? `播放倍速设为 ${formatSpeedLabel(speed)}` : `Set playback speed to ${formatSpeedLabel(speed)}`;
      const button = options.createEl('button', {
        cls: `note-reader-cosyvoice-speed-option${isActive ? ' is-active' : ''}`,
        text: formatSpeedLabel(speed),
        attr: {
          'aria-label': speedTitle,
          'aria-pressed': String(isActive),
        },
      });
      this.panel.presets.push([speed, button]);
      this.wireButtonAction(button, () => {
        this.runPluginAction('Set playback speed', () => this.plugin.setPlaybackSpeed(speed));
      }, { triggerOnPointerDown: true });
    }
    this.panel.showRate = createSpeedMenu(options, this.plugin.settings.settingsLanguage === 'chinese' ? '更多倍速' : 'More speeds',
      setIcon, speed => this.runPluginAction('Set playback speed', () => this.plugin.setPlaybackSpeed(speed)));
  }

  handlePanelKeydown(event) {
    this.plugin.handleReaderKeydown(event, { allowPause: true, focusPanel: event.currentTarget });
  }

  focusPanel(panel) {
    focusElementWithoutScroll(panel);
  }

  runPluginAction(label, action) {
    if (this.plugin && typeof this.plugin.runUserAction === 'function') {
      void this.plugin.runUserAction(label, action);
      return;
    }
    try {
      const result = action();
      if (result && typeof result.catch === 'function') {
        void result.catch((error) => console.error(`[${PLUGIN_ID}] ${label} failed`, error));
      }
    } catch (error) {
      console.error(`[${PLUGIN_ID}] ${label} failed`, error);
    }
  }

  createIconButton(parent, icon, label, onClick, disabled = false, options = {}) {
    label = this.translate(label);
    const button = parent.createEl('button', {
      cls: 'note-reader-cosyvoice-icon-button',
      attr: {
        'aria-label': label,
      },
    });
    button.disabled = disabled;

    if (typeof setIcon === 'function') {
      setIcon(button, icon);
    }

    this.wireButtonAction(button, onClick, options);
    return button;
  }

  createActionButton(parent, icon, label, onClick, disabled = false, options = {}) {
    label = this.translate(label);
    const button = parent.createEl('button', {
      cls: 'note-reader-cosyvoice-action',
      attr: {
        'aria-label': [this.translate('Pause'), this.translate('Resume')].includes(label) ? this.translate(options.title || label) : label,
        'aria-description': this.translate(options.title || label),
      },
    });
    button.disabled = disabled;

    const iconEl = button.createSpan({ cls: 'note-reader-cosyvoice-action-icon' });
    if (typeof setIcon === 'function') {
      setIcon(iconEl, icon);
    }

    button.createSpan({ cls: 'note-reader-cosyvoice-action-label', text: label });
    this.wireButtonAction(button, onClick, options);
    return button;
  }

  wireButtonAction(button, onClick, options = {}) {
    let pointerHandled = false;
    if (options.triggerOnPointerDown) {
      button.addEventListener('pointerdown', (event) => {
        if (button.disabled || event.defaultPrevented || (Number.isFinite(event.button) && event.button !== 0)) {
          return;
        }

        pointerHandled = true;
        event.preventDefault();
        event.stopPropagation();
        focusElementWithoutScroll(this.panel?.root || button);
        onClick(event);
      });
    }

    button.addEventListener('click', (event) => {
      if (button.disabled) return;
      if (pointerHandled) {
        pointerHandled = false;
        event.preventDefault();
        return;
      }

      onClick(event);
    });
  }
}

class CosyVoiceReaderSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  hide() {
    this.displaySequence = (this.displaySequence || 0) + 1;
    this.refreshOverview = null;
  }

  describeEngine() {
    const p = this.plugin, s = p.settings, engine = s.speechEngine, lang = s.settingsLanguage;
    const t = (en, zh) => translateInterface(lang, en, zh);
    const custom = t('Custom voice', '自定义音色');
    const pending = t('Setup needed', '待配置');
    const consent = t('Permission needed', '待授权');
    if (engine === 'unconfigured') return { issue: pending };
    if (engine === 'system-tts') {
      const selected = s[getSystemVoiceKey()];
      const installed = p.systemVoices?.find(v => v.id === selected);
      const voice = selected ? installed?.name : t('System default', '系统默认');
      const issue = !systemSpeechAvailable() ? t('Unsupported system', '当前系统不支持')
        : p.systemVoicesError ? t('Refresh voices', '请刷新音色')
          : !p.systemVoicesReady ? t('Checking voices', '检测音色中')
            : (!p.systemVoices?.length || (selected && !installed)) ? t('Voice unavailable', '音色不可用') : '';
      return { voice, issue, readyLabel: t('Installed', '已安装') };
    }
    if (engine === 'local-cosyvoice') return { voice: t('Script default', '脚本默认'),
      issue: s.scriptPath && fs.existsSync(s.scriptPath) ? '' : t('Check script', '请检查脚本') };
    // Check references only; never read credentials or display arbitrary profile data here.
    const credential = (source, name, file) => source === 'key-file'
      ? (file ? '' : t('Key path needed', '待填写密钥路径'))
      : (name && hasObsidianSecretStorageUi(this.app) ? '' : t('Select API secret', '待选择密钥'));
    if (engine === 'byok-tts') {
      const profile = getByokProfile(s);
      const issue = getByokConfigurationError(profile, false) ? pending
        : (needsByokCredential(profile) && credential(profile.credentialSource, profile.secretName, profile.keyPath))
          || (getByokConfigurationError(profile) ? consent : '');
      return { voice: profile?.voice ? custom : '', issue };
    }
    const prefix = { 'edge-tts': 'edgeTts', 'azure-speech':'azureSpeech', 'openrouter-tts':'openRouter', 'mimo-tts':'mimo' }[engine];
    const value = s[prefix + 'Voice'];
    let voice;
    if (engine === 'mimo-tts') voice = MIMO_VOICES.find(([id]) => id === value)?.[0];
    else if (engine === 'openrouter-tts') voice = getOpenRouterTtsVoicePresets(s.openRouterModel, lang).find(([, id]) => id === value)?.[2];
    else voice = getMicrosoftVoicePresets(lang).find(([id]) => id === value)?.[1];
    const issue = !s[prefix + 'Consent'] ? consent : !value || (engine === 'azure-speech' && !normalizeAzureSpeechRegion(s.azureSpeechRegion)) ? pending
      : engine === 'edge-tts' ? '' : credential(s[prefix + 'CredentialSource'], s[prefix + 'SecretName'], s[prefix + 'KeyPath']);
    return { voice: voice?.split(/[（(]/)[0].trim() || custom, issue };
  }

  displaySystemSpeechSettings(containerEl, language) {
    const Setting = localizedSetting(ObsidianSetting, language);
    const label = (en, cn) => translateInterface(language, en, cn);
    const plugin = this.plugin;
    const supported = systemSpeechAvailable();
    const sequence = this.displaySequence;
    const redraw = () => {
      if (sequence === this.displaySequence && !plugin.systemSpeechUnloaded
        && plugin.settings.speechEngine === 'system-tts') this.display();
    };
    new Setting(this.systemHelp || containerEl).setName(label('Local speech privacy', '系统本地语音与隐私'), 'Local speech privacy')
      .setDesc(label(
        'Uses installed Windows SAPI or macOS say voices. No API key, local model, automatic download or cloud fallback. Offline voices keep reading text on this computer, like local CosyVoice. Downloads need internet; exported audio and vault sync have separate privacy implications.',
        '调用已安装的 Windows SAPI 或 macOS say 音色，无需 API 密钥或本地模型，不自动下载，也不回退到云端。离线音色与本地 CosyVoice 一样让朗读正文留在本机。下载需要联网；导出音频和库同步的隐私需另外考虑。'));
    const voices = plugin.systemVoices || [];
    const key = getSystemVoiceKey();
    const selected = normalizeSystemVoice(plugin.settings[key]);
    const status = !supported ? label('Windows and macOS only.', '仅支持 Windows 和 macOS。')
      : plugin.systemVoicesError ? label('No usable voice list. Check installed voices, then refresh.', '无法获取可用音色列表，请检查已安装音色后刷新。')
      : plugin.systemVoicesReady ? label('{count} installed voices accessible to this plugin.', '检测到 {count} 种插件可调用的已安装音色。').replace('{count}', String(voices.length))
      : label('Detecting installed voices...', '正在检测已安装音色……');
    new Setting(containerEl).setClass('note-reader-cosyvoice-system-voice')
      .setName(label('Installed system voice', '已安装的系统音色'), 'Installed system voice').setDesc(status)
      .addDropdown(dropdown => {
        dropdown.addOption('', label('System default (already installed)', '系统默认（已安装音色）'));
        for (const voice of voices) {
          const gender = voice.gender === 'Male' ? label('male', '男声') : voice.gender === 'Female' ? label('female', '女声') : '';
          dropdown.addOption(voice.id, [voice.name, voice.language, gender].filter(Boolean).join(' / '));
        }
        if (selected && !voices.some(voice => voice.id === selected)) {
          dropdown.addOption(selected, label('Unavailable: {voice}', '不可用：{voice}').replace('{voice}', () => selected));
        }
        dropdown.setValue(selected).setDisabled(!supported).onChange(async value => {
          plugin.settings[key] = normalizeSystemVoice(value);
          await plugin.saveSettings();
        });
      })
      .addButton(button => button.setButtonText(label('Refresh', '刷新')).setDisabled(!supported)
        .onClick(async () => {
          button.setDisabled(true);
          try { await plugin.loadSystemSpeechVoices(true); }
          catch { new Notice(label('Could not load installed voices. See the system voice help below.', '无法加载已安装音色，请查看下方系统音色帮助。'), 8000); }
          finally { redraw(); }
        }));
    containerEl = this.systemHelp || containerEl;
    new Setting(containerEl).setName(label('Playback speed', '播放倍速'), 'Playback speed')
      .setDesc(label('System speech is synthesized at its normal pace. Use the reader panel playback rate and volume controls; exported WAV audio remains at normal pace.',
        '系统语音按正常语速合成。使用朗读面板调节播放倍速和音量；导出的 WAV 音频保持正常语速。'));
    new Setting(containerEl).setName(label('Windows Narrator natural voices: no direct synthesis', 'Windows 讲述人自然音色：不能直接合成'), 'Windows Narrator natural voices: no direct synthesis')
      .setDesc(label(
        'This plugin cannot currently call Windows Narrator Natural / Natural HD voices for direct audio synthesis, even after download. Microsoft does not currently provide a supported public interface for this plugin to use those Narrator voices; Windows system speech uses SAPI, not Narrator. Downloading again or refreshing cannot unlock them. Alternatively, open Reading text and explicitly start Narrator to use its selected natural voice; plugin pause, seek, sentence sync and export do not control Narrator. This limitation does not apply to macOS voices or Microsoft online speech services.',
        '当前插件不能调用 Windows 讲述人的 Natural / Natural HD 自然音色进行直接音频合成，即使已下载安装也不例外。微软目前尚未提供可供本插件受支持地调用这些讲述人音色的公开接口；Windows 系统语音使用 SAPI，并非讲述人。重复下载或刷新不能解锁。替代方式：打开“朗读正文”并主动启动讲述人，使用讲述人设置中的自然音色；插件的暂停、跳转、句子同步和导出不能控制讲述人。此限制不针对 macOS 音色或微软在线语音服务。'));
    new Setting(containerEl).setName(label('Windows: voice downloads and compatibility', 'Windows：音色下载与兼容性'), 'Windows: voice downloads and compatibility')
      .setDesc(label(
        'For ordinary system voices usable by this plugin: Settings -> Time & language -> Speech -> Manage voices -> Add voices; then Refresh above. Narrator-only downloads are separate: recent Windows 11 uses Settings -> Accessibility -> Narrator (or Win+Ctrl+N) -> Narrator\'s voice -> Add voices -> Add. Older layouts may say Add natural voices / Add legacy voices. Downloading Narrator Natural / Natural HD voices does not enable direct synthesis by this plugin; use Reading text with Narrator instead. Do not change the registry to expose them.',
        '安装本插件可用的普通系统音色：设置 → 时间和语言 → 语音 → 管理语音 → 添加语音，安装后点击上方刷新。仅供讲述人使用的音色另行下载：新版 Windows 11 为设置 → 辅助功能 → 讲述人（或按 Win+Ctrl+N）→ 讲述人的声音 → 添加语音 → 添加。旧版界面可能显示“添加自然语音”或“添加旧版语音”。下载讲述人的 Natural / Natural HD 自然音色不会使本插件获得直接合成能力，可改用“朗读正文”配合讲述人；不建议修改注册表强行开放。'))
      .addButton(button => button.setButtonText(label('Microsoft help', '微软官方步骤')).onClick(() => {
        const url = 'https://support.microsoft.com/en-us/accessibility/windows/narrator/appendix-a-supported-languages-and-voices';
        if (!openExternalUrl(url)) new Notice(url, 8000);
      }));
    new Setting(containerEl).setName(label('macOS: more / enhanced voices', 'macOS：更多音色 / 增强音色'), 'macOS: more / enhanced voices')
      .setDesc(label(
        'System Settings -> Accessibility -> Read & Speak (Spoken Content on older versions) -> System voice -> manage voices / download. Choose the language and an offered enhanced voice, finish downloading, then refresh above. Names vary by macOS version; Siri-only voices may not appear in say. Downloading is optional.',
        '系统设置 → 辅助功能 → 朗读与说话（旧版为朗读内容）→ 系统声音 → 管理声音 / 下载。选择语言及可用的增强音色，完成下载后点击上方刷新。不同 macOS 版本名称可能不同；仅供 Siri 使用的音色可能不会出现在 say 列表中。下载并非必需。'))
      .addButton(button => button.setButtonText(label('Apple help', '苹果官方步骤')).onClick(() => {
        const url = 'https://support.apple.com/guide/mac-help/change-the-voice-your-mac-uses-to-speak-text-mchlp2290/mac';
        if (!openExternalUrl(url)) new Notice(url, 8000);
      }));
    if (supported && (!plugin.systemVoicesReady || plugin.systemVoicePromise)) {
      void plugin.loadSystemSpeechVoices().catch(() => {}).finally(redraw);
    }
  }

  display() {
    this.displaySequence = (this.displaySequence || 0) + 1;
    let { containerEl } = this;
    containerEl.empty();

    const settingsLanguage = normalizeSettingsLanguage(this.plugin.settings.settingsLanguage);
    const Setting = localizedSetting(ObsidianSetting, settingsLanguage);
    const ui = getSettingsUiText(settingsLanguage);
    const selectedSpeechEngine = normalizeSpeechEngine(this.plugin.settings.speechEngine);
    const microsoftVoicePresets = getMicrosoftVoicePresets(settingsLanguage);
    const commonVoiceIds = new Set(microsoftVoicePresets.map(([id]) => id));

    createSettingsHeader(containerEl, settingsLanguage, async value => {
      this.plugin.settings.settingsLanguage = normalizeSettingsLanguage(value);
      await this.plugin.saveSettings();
      this.plugin.refreshCommandNames?.();
      this.previewMessage = '';
      this.plugin.renderReaderViews();
      this.display();
      this.containerEl.querySelector('.note-reader-settings-language')?.focus();
    });

    const pages = createSettingsPages(containerEl, settingsLanguage, this.settingsPage, page => { this.settingsPage = page; }, setIcon);
    new Setting(pages.privacy)
      .setName(translateInterface(settingsLanguage, 'General privacy (all speech engines)', '通用隐私说明（适用于所有语音模式）'), 'General privacy (all speech engines)')
      .setDesc(translateInterface(settingsLanguage,
        'The plugin provides no developer-operated relay for reading text or API keys and has no built-in usage telemetry. Online reading sends text to your selected speech service or configured endpoint. Local wrappers and third-party programs control their own network behavior.',
        '插件不提供用于中转朗读正文或 API 密钥的开发者服务器，也不内置使用情况遥测。在线朗读文本发送给你选择或配置的语音服务；本地包装脚本、第三方程序的网络行为由它们自身决定。'));
    new Setting(pages.privacy)
      .setName(translateInterface(settingsLanguage, 'What may be stored locally', '哪些数据可能保存在本地'), 'What may be stored locally')
      .setDesc(translateInterface(settingsLanguage,
        'Reading may create temporary text and audio, removed according to cleanup settings. Configuration, exported audio, optional reading history and diagnostic logs may remain locally. Provider training and retention policies are separate; see the notice for each speech mode. Revoking permission cannot recall data already sent.',
        '朗读可能生成临时文本和音频，按清理设置删除。配置、导出音频、可选续读记录及诊断日志可能保存在本地。服务商的训练和留存政策需另行核实，请查看各语音模式的说明；撤销授权不能收回已经发送的数据。'));
    if (!['english','chinese'].includes(settingsLanguage)) new Setting(pages.privacy)
      .setDesc(translateInterface(settingsLanguage, 'Some advanced help remains in English. Interface language does not change the speech voice.'));
    containerEl = pages.engine;
    renderEngineChoice(containerEl, this, Setting, false, {
      system: ui.speechEngineSystem, local: ui.speechEngineLocal, edge: ui.speechEngineEdge,
      systemAvailable: systemSpeechAvailable(),
      localServer: selectedSpeechEngine === 'byok-tts' && isLocalByokProfile(getByokProfile(this.plugin.settings)),
      setIcon, describe: () => this.describeEngine(),
      byok: settingsLanguage === 'chinese' ? '其他接口（BYOK）' : 'Other APIs (BYOK)',
    });
    const advancedTitle = translateInterface(settingsLanguage, 'Advanced options', '高级选项');
    const engineAdvanced = disclosure(containerEl, advancedTitle, this.engineAdvancedOpen === true);
    engineAdvanced.addEventListener('toggle', () => { this.engineAdvancedOpen = engineAdvanced.open; });
    this.systemHelp = engineAdvanced;

    if (selectedSpeechEngine === 'system-tts') this.displaySystemSpeechSettings(containerEl, settingsLanguage);
    if (selectedSpeechEngine === 'byok-tts') displayByokSettings(this, containerEl, {
      Setting,
      canUseSecrets: hasObsidianSecretStorageUi(this.app),
      credentialError: profile => getRemoteCredentialConfigurationError(profile, this.plugin.vaultBasePath, this.app, 'BYOK API'),
      openPrivacy: () => {
        const button = this.containerEl.ownerDocument.getElementById(pages.privacy.getAttribute('aria-labelledby'));
        button?.click();
        button?.focus();
        button?.scrollIntoView?.({ block: 'nearest' });
      },
    });

    if (selectedSpeechEngine === 'mimo-tts') {
      const label = (en, cn) => translateInterface(settingsLanguage, en, cn);
      new Setting(containerEl)
        .setName(label('Allow MiMo online processing', '允许 MiMo 在线处理'), 'Allow MiMo online processing')
        .setDesc(label(
          'Sends reading text to Xiaomi. Xiaomi states that supplied text is not used for training without prior consent. Zero data retention is NOT confirmed. This switch permits synthesis only, not model training.',
          '朗读文本会发送给小米。小米声明未经事先同意不会将提供的文本用于训练，但未确认零数据保留（ZDR）。此开关仅授权在线合成，不授权模型训练。'))
        .addToggle(toggle => toggle.setValue(this.plugin.settings.mimoConsent === true).onChange(async value => {
          this.plugin.settings.mimoConsent = value;
          await this.plugin.saveSettings();
        }));
      new Setting(containerEl)
        .setName(label('MiMo model and pricing', 'MiMo 模型与价格'), 'MiMo model and pricing')
        .setDesc(label('mimo-v2.5-tts with built-in voices. Listed as temporarily free on 2026-09-27; limits and pricing may change. Speed is a natural-language instruction, not an exact synthesis rate.',
          '使用 mimo-v2.5-tts 官方预置音色。2026-09-27 官方列为限时免费，额度及价格可能变化。合成语速通过自然语言指令控制，不保证精确倍率。'))
        .addButton(button => button.setButtonText(label('Pricing', '官方价格')).onClick(() => {
          const url = 'https://mimo.mi.com/docs/zh-CN/price/pay-as-you-go';
          if (!openExternalUrl(url)) new Notice(url, 8000);
        }))
        .addButton(button => button.setButtonText(label('Privacy', '隐私政策')).onClick(() => {
          const url = 'https://privacy.mi.com/XiaomiMiMoPlatform/zh_CN/';
          if (!openExternalUrl(url)) new Notice(url, 8000);
        }));
      if (os.platform()==='win32' && os.arch?.()==='x64') {
        new Setting(containerEl).setName(label('Local MiMo word alignment (experimental)', 'MiMo 本地逐词对齐（实验性）'), 'Local MiMo word alignment (experimental)')
          .setDesc(label('Requires CozyAlign and a word highlight mode. Aligns supported Chinese or English clips locally after playback starts. MiMo synthesis remains online. No extra speech requests.',
            '需安装 CozyAlign，并选择逐词或双层高亮。播放开始后在本机对齐中文或英文片段，不额外合成。MiMo 语音合成本身仍需联网。'))
          .addToggle(toggle=>toggle.setValue(this.plugin.settings.mimoLocalAlignment===true).onChange(async value=>{
            this.plugin.settings.mimoLocalAlignment=value;
            await this.plugin.saveSettings();
            this.plugin.syncMimoAlignment?.();
            this.plugin.renderDocumentViews();
          }));
      }
      new Setting(engineAdvanced).setName(label('MiMo completeness protection', 'MiMo 完整性保护'), 'MiMo completeness protection')
        .setDesc(label('Abnormal completion stops reading without automatic resynthesis. Normal completion does not prove every word was spoken.',
          '异常结束会停止朗读，不自动重新合成。正常结束标记仍不能证明每个字都已读出。'));
      new Setting(engineAdvanced).setName(label('MiMo chunk character cap', 'MiMo 每段字符上限'), 'MiMo chunk character cap')
        .setDesc(label('Client precaution, not an API limit. Default 200; adjustable 50-2000. Effective size is the smaller of this cap and online chunk limits. Smaller chunks increase request count.',
          '客户端保守值，不是接口上限。默认 200，可调 50–2000；与在线分段设置取较小值。较小的分段会增加请求次数。'))
        .addText(text => text.setValue(String(this.plugin.settings.mimoChunkLimit || 200)).onChange(async value => {
          if (!/^\d+$/.test(value) || Number(value) < 50 || Number(value) > 2000) return;
          this.plugin.settings.mimoChunkLimit = Number(value);
          await this.plugin.saveSettings();
        }));
      const credentialSource = normalizeCredentialSource(this.plugin.settings.mimoCredentialSource);
      new Setting(engineAdvanced).setName(ui.credentialSourceName).setDesc(ui.credentialSourceDesc)
        .addDropdown(dropdown => dropdown.addOption('obsidian-secret', ui.credentialSourceSecret)
          .addOption('key-file', ui.credentialSourceFile).setValue(credentialSource).onChange(async value => {
            this.plugin.settings.mimoCredentialSource = normalizeCredentialSource(value);
            await this.plugin.saveSettings();
            this.display();
          }));
      if (credentialSource === 'obsidian-secret') {
        if (hasObsidianSecretStorageUi(this.app)) {
          new Setting(containerEl).setName(label('MiMo API secret', 'MiMo API 秘密'), 'MiMo API secret')
            .setDesc(label('Use a regular MiMo API key, not a Token Plan key. Only the secret name is saved in data.json.',
              '使用普通 MiMo API Key，不是 Token Plan 密钥。data.json 只保存秘密名称，不保存密钥。'))
            .addComponent(element => new SecretComponent(this.app, element)
              .setValue(this.plugin.settings.mimoSecretName || '').onChange(async value => {
                this.plugin.settings.mimoSecretName = String(value || '').trim();
                await this.plugin.saveSettings();
              }));
        } else {
          new Setting(containerEl).setName(ui.secretStorageUnavailableName).setDesc(ui.secretStorageUnavailableDesc);
        }
      } else {
        new Setting(containerEl).setName(label('MiMo API key file', 'MiMo API 密钥文件'), 'MiMo API key file')
          .setDesc(label('Absolute path to a one-line MiMo API key file outside the vault. Do not paste the key here.',
            '填写库外单行 MiMo API 密钥文件的绝对路径，不要在这里粘贴密钥。'))
          .addText(text => text.setValue(this.plugin.settings.mimoKeyPath || '').onChange(async value => {
            this.plugin.settings.mimoKeyPath = value.trim();
            await this.plugin.saveSettings();
          }));
      }
      new Setting(containerEl).setName(label('MiMo voice', 'MiMo 音色'), 'MiMo voice')
        .setDesc(label('Eight official voices. English accents are not specified by Xiaomi. Default: Bing Tang (Chinese female).',
          '8 种官方音色。官方未明确区分英语音色的英式或美式口音。默认冰糖（中文女声）。'))
        .addDropdown(dropdown => {
          for (const [id, en, cn] of MIMO_VOICES) dropdown.addOption(id, `${id} - ${label(en, cn)}`);
          dropdown.setValue(this.plugin.settings.mimoVoice || MIMO_DEFAULTS.mimoVoice).onChange(async value => {
            this.plugin.settings.mimoVoice = value;
            await this.plugin.saveSettings();
          });
        });
    }

    if (selectedSpeechEngine === 'local-cosyvoice') {
      new Setting(containerEl)
        .setName(ui.localScriptName)
        .setDesc(ui.localScriptDesc)
        .addText((text) => {
          text
            .setPlaceholder(RECOMMENDED_SCRIPT_PATH)
            .setValue(this.plugin.settings.scriptPath)
            .onChange(async (value) => {
              this.plugin.settings.scriptPath = value.trim();
              await this.plugin.saveSettings();
            });
          text.inputEl.addClass('note-reader-cosyvoice-script-input');
        });
    }

    if (selectedSpeechEngine === 'edge-tts') {
      new Setting(containerEl)
        .setName(ui.edgeConsentName)
        .setDesc(ui.edgeConsentDesc)
        .addToggle((toggle) => {
          toggle.setValue(this.plugin.settings.edgeTtsConsent === true).onChange(async (value) => {
            this.plugin.settings.edgeTtsConsent = value;
            await this.plugin.saveSettings();
          });
        });

      new Setting(containerEl)
        .setName(ui.edgeExecutableName)
        .setDesc(ui.edgeExecutableDesc)
        .addText((text) => {
          text
            .setPlaceholder(DEFAULT_EDGE_TTS_EXECUTABLE)
            .setValue(normalizeEdgeTtsExecutable(this.plugin.settings.edgeTtsExecutable))
            .onChange(async (value) => {
              this.plugin.settings.edgeTtsExecutable = normalizeEdgeTtsExecutable(value);
              await this.plugin.saveSettings();
            });
          text.inputEl.addClass('note-reader-cosyvoice-script-input');
        });

      const currentEdgeVoice = normalizeEdgeTtsVoice(this.plugin.settings.edgeTtsVoice);
      new Setting(containerEl)
        .setName(ui.edgeCommonVoicesName)
        .setDesc(ui.edgeCommonVoicesDesc)
        .addDropdown((dropdown) => {
          for (const [voiceId, label] of microsoftVoicePresets) {
            dropdown.addOption(voiceId, label);
          }
          dropdown
            .addOption('__custom__', ui.customVoiceOption)
            .setValue(commonVoiceIds.has(currentEdgeVoice) ? currentEdgeVoice : '__custom__')
            .onChange(async (value) => {
              if (value === '__custom__') { engineAdvanced.open = true; engineAdvanced.querySelector('input')?.focus(); return; }
              this.plugin.settings.edgeTtsVoice = value;
              await this.plugin.saveSettings();
              this.display();
            });
        });

      new Setting(engineAdvanced)
        .setName(ui.edgeVoiceName)
        .setDesc(ui.edgeVoiceDesc)
        .addText((text) => {
          text
            .setPlaceholder(DEFAULT_EDGE_TTS_VOICE)
            .setValue(normalizeEdgeTtsVoice(this.plugin.settings.edgeTtsVoice))
            .onChange(async (value) => {
              this.plugin.settings.edgeTtsVoice = normalizeEdgeTtsVoice(value);
              await this.plugin.saveSettings();
            });
        });
    }

    if (selectedSpeechEngine === 'azure-speech') {
      new Setting(containerEl)
        .setName(ui.azureConsentName)
        .setDesc(ui.azureConsentDesc)
        .addToggle((toggle) => {
          toggle.setValue(this.plugin.settings.azureSpeechConsent === true).onChange(async (value) => {
            this.plugin.settings.azureSpeechConsent = value;
            await this.plugin.saveSettings();
          });
        });

      new Setting(pages.privacy)
        .setName(ui.azurePrivacyName)
        .setDesc(ui.azurePrivacyDesc)
        .addButton((button) => {
          button
            .setButtonText(ui.azurePrivacyButton)
            .setTooltip(ui.azurePrivacyTooltip)
            .onClick(() => {
              if (!openAzureTtsPrivacyDocs()) {
                new Notice(AZURE_TTS_PRIVACY_URL, 8000);
              }
            });
        });

      new Setting(containerEl)
        .setName(ui.azureCloudName)
        .setDesc(ui.azureCloudDesc)
        .addDropdown((dropdown) => {
          dropdown
            .addOption('public', ui.azurePublicCloud)
            .addOption('china', ui.azureChinaCloud)
            .setValue(normalizeAzureSpeechCloud(this.plugin.settings.azureSpeechCloud))
            .onChange(async (value) => {
              this.plugin.settings.azureSpeechCloud = normalizeAzureSpeechCloud(value);
              await this.plugin.saveSettings();
            });
        });

      new Setting(containerEl)
        .setName(ui.azureRegionName)
        .setDesc(ui.azureRegionDesc)
        .addText((text) => {
          text
            .setPlaceholder('eastasia')
            .setValue(this.plugin.settings.azureSpeechRegion || '')
            .onChange(async (value) => {
              this.plugin.settings.azureSpeechRegion = normalizeAzureSpeechRegion(value);
              await this.plugin.saveSettings();
            });
        });

      const azureCredentialSource = normalizeCredentialSource(this.plugin.settings.azureSpeechCredentialSource);
      new Setting(engineAdvanced)
        .setName(ui.credentialSourceName)
        .setDesc(ui.credentialSourceDesc)
        .addDropdown((dropdown) => {
          dropdown
            .addOption('obsidian-secret', ui.credentialSourceSecret)
            .addOption('key-file', ui.credentialSourceFile)
            .setValue(azureCredentialSource)
            .onChange(async (value) => {
              this.plugin.settings.azureSpeechCredentialSource = normalizeCredentialSource(value);
              await this.plugin.saveSettings();
              this.display();
            });
        });

      if (azureCredentialSource === 'obsidian-secret') {
        if (hasObsidianSecretStorageUi(this.app)) {
          new Setting(containerEl)
            .setName(ui.azureSecretName)
            .setDesc(ui.azureSecretDesc)
            .addComponent((element) => new SecretComponent(this.app, element)
              .setValue(this.plugin.settings.azureSpeechSecretName || '')
              .onChange(async (value) => {
                this.plugin.settings.azureSpeechSecretName = String(value || '').trim();
                await this.plugin.saveSettings();
              }));
        } else {
          new Setting(containerEl)
            .setName(ui.secretStorageUnavailableName)
            .setDesc(ui.secretStorageUnavailableDesc);
        }
      } else {
        new Setting(containerEl)
          .setName(ui.azureKeyFileName)
          .setDesc(ui.azureKeyFileDesc)
          .addText((text) => {
            text
              .setPlaceholder('%LOCALAPPDATA%\\note-reader-cosyvoice\\azure-speech-key.txt')
              .setValue(this.plugin.settings.azureSpeechKeyPath || '')
              .onChange(async (value) => {
                this.plugin.settings.azureSpeechKeyPath = value.trim();
                await this.plugin.saveSettings();
              });
            text.inputEl.addClass('note-reader-cosyvoice-script-input');
          });
      }

      const currentAzureVoice = normalizeAzureSpeechVoice(this.plugin.settings.azureSpeechVoice);
      new Setting(containerEl)
        .setName(ui.azureCommonVoicesName)
        .setDesc(ui.azureCommonVoicesDesc)
        .addDropdown((dropdown) => {
          for (const [voiceId, label] of microsoftVoicePresets) {
            dropdown.addOption(voiceId, label);
          }
          dropdown
            .addOption('__custom__', ui.customVoiceOption)
            .setValue(commonVoiceIds.has(currentAzureVoice) ? currentAzureVoice : '__custom__')
            .onChange(async (value) => {
              if (value === '__custom__') { engineAdvanced.open = true; engineAdvanced.querySelector('input')?.focus(); return; }
              this.plugin.settings.azureSpeechVoice = value;
              await this.plugin.saveSettings();
              this.display();
            });
        });

      new Setting(engineAdvanced)
        .setName(ui.azureVoiceName)
        .setDesc(ui.azureVoiceDesc)
        .addText((text) => {
          text
            .setPlaceholder(DEFAULT_AZURE_SPEECH_VOICE)
            .setValue(currentAzureVoice)
            .onChange(async (value) => {
              this.plugin.settings.azureSpeechVoice = normalizeAzureSpeechVoice(value);
              await this.plugin.saveSettings();
            });
        });
    }

    if (selectedSpeechEngine === 'openrouter-tts') {
      new Setting(containerEl)
        .setName(ui.openRouterConsentName)
        .setDesc(ui.openRouterConsentDesc)
        .addToggle((toggle) => {
          toggle.setValue(this.plugin.settings.openRouterConsent === true).onChange(async (value) => {
            this.plugin.settings.openRouterConsent = value;
            await this.plugin.saveSettings();
          });
        });

      const openRouterCredentialSource = normalizeCredentialSource(this.plugin.settings.openRouterCredentialSource);
      new Setting(engineAdvanced)
        .setName(ui.credentialSourceName)
        .setDesc(ui.credentialSourceDesc)
        .addDropdown((dropdown) => {
          dropdown
            .addOption('obsidian-secret', ui.credentialSourceSecret)
            .addOption('key-file', ui.credentialSourceFile)
            .setValue(openRouterCredentialSource)
            .onChange(async (value) => {
              this.plugin.settings.openRouterCredentialSource = normalizeCredentialSource(value);
              await this.plugin.saveSettings();
              this.display();
            });
        });

      if (openRouterCredentialSource === 'obsidian-secret') {
        if (hasObsidianSecretStorageUi(this.app)) {
          new Setting(containerEl)
            .setName(ui.openRouterSecretName)
            .setDesc(ui.openRouterSecretDesc)
            .addComponent((element) => new SecretComponent(this.app, element)
              .setValue(this.plugin.settings.openRouterSecretName || '')
              .onChange(async (value) => {
                this.plugin.settings.openRouterSecretName = String(value || '').trim();
                await this.plugin.saveSettings();
              }));
        } else {
          new Setting(containerEl)
            .setName(ui.secretStorageUnavailableName)
            .setDesc(ui.secretStorageUnavailableDesc);
        }
      } else {
        new Setting(containerEl)
          .setName(ui.openRouterKeyFileName)
          .setDesc(ui.openRouterKeyFileDesc)
          .addText((text) => {
            text
              .setPlaceholder('%LOCALAPPDATA%\\note-reader-cosyvoice\\openrouter-api-key.txt')
              .setValue(this.plugin.settings.openRouterKeyPath || '')
              .onChange(async (value) => {
                this.plugin.settings.openRouterKeyPath = value.trim();
                await this.plugin.saveSettings();
              });
            text.inputEl.addClass('note-reader-cosyvoice-script-input');
          });
      }

      const currentOpenRouterModel = normalizeOpenRouterModel(this.plugin.settings.openRouterModel);
      const currentOpenRouterVoice = normalizeOpenRouterVoice(this.plugin.settings.openRouterVoice, currentOpenRouterModel);
      require('./catalog-settings').addCatalogSettings(containerEl,this.plugin,Setting,()=>this.display());
      const openRouterModels = getOpenRouterTtsModels(settingsLanguage);
      for(const {id,name,voices} of require('./catalog-client').catalogChoices()) {
        if(!openRouterModels.some(row=>row[0]===id))openRouterModels.push([id,voices[0],name,'']);
      }
      const selectedOpenRouterModel = openRouterModels.find(([model]) => model === currentOpenRouterModel);
      let openRouterPriceSetting, modelInput, voiceInput;
      new Setting(containerEl)
        .setName(ui.openRouterModelsName)
        .setDesc(ui.openRouterModelsDesc)
        .addDropdown((dropdown) => {
          for (const [model, , label] of openRouterModels) {
            dropdown.addOption(model, label);
          }
          dropdown
            .addOption('__custom__', ui.customModelOption)
            .setValue(selectedOpenRouterModel ? currentOpenRouterModel : '__custom__')
            .onChange(async (value) => {
              if (value === '__custom__') { engineAdvanced.open = true; modelInput?.focus(); return; }
              this.plugin.settings.openRouterModel = value;
              this.plugin.settings.openRouterVoice = openRouterModels.find(row=>row[0]===value)?.[1] || getDefaultOpenRouterVoiceForModel(value);
              await this.plugin.saveSettings();
              this.display();
            });
        });

      new Setting(engineAdvanced)
        .setName(ui.openRouterModelName)
        .setDesc(ui.openRouterModelDesc)
        .addText((text) => {
          modelInput = text.inputEl;
          text
            .setPlaceholder(DEFAULT_OPENROUTER_TTS_MODEL)
            .setValue(currentOpenRouterModel)
            .onChange(async (value) => {
              this.plugin.settings.openRouterModel = normalizeOpenRouterModel(value);
              openRouterPriceSetting?.setDesc(getOpenRouterPricing(this.plugin.settings.openRouterModel, settingsLanguage).description);
              await this.plugin.saveSettings();
            });
          text.inputEl.addClass('note-reader-cosyvoice-script-input');
        });

      new Setting(engineAdvanced)
        .setName(ui.openRouterModelInfoName)
        .setDesc(selectedOpenRouterModel ? selectedOpenRouterModel[3] : ui.customModelInfo);

      const price = getOpenRouterPricing(currentOpenRouterModel, settingsLanguage);
      openRouterPriceSetting = new Setting(containerEl)
        .setName(price.name)
        .setDesc(price.description)
        .addButton(button => button.setButtonText(price.button).onClick(() => {
          const url = getOpenRouterPricing(this.plugin.settings.openRouterModel, settingsLanguage).url;
          if (!openExternalUrl(url)) new Notice(url, 8000);
        }));

      const openRouterVoicePresets = getOpenRouterTtsVoicePresets(currentOpenRouterModel, settingsLanguage);
      for (const id of routerCatalog.currentCatalog()?.get(currentOpenRouterModel)?.voices || [])
        if(!openRouterVoicePresets.some(row=>row[1]===id))openRouterVoicePresets.push([currentOpenRouterModel,id,id]);
      const voiceHelpFamily = currentOpenRouterModel.startsWith('microsoft/mai-voice-')
        ? 'Mai' : isElevenLabsModel(currentOpenRouterModel) ? 'ElevenLabs' : '';
      addSpeechContextSetting(engineAdvanced, this.plugin, Setting);
      const openRouterVoiceIds = new Set(openRouterVoicePresets.map(([, voice]) => voice));
      new Setting(containerEl)
        .setName(ui.openRouterVoicesName)
        .setDesc(ui[`openRouter${voiceHelpFamily}VoicesDesc`])
        .addDropdown((dropdown) => {
          for (const [, voice, label] of openRouterVoicePresets) {
            dropdown.addOption(voice, label);
          }
          dropdown
            .addOption('__custom__', ui.customVoiceOption)
            .setValue(openRouterVoiceIds.has(currentOpenRouterVoice) ? currentOpenRouterVoice : '__custom__')
            .onChange(async (value) => {
              if (value === '__custom__') { engineAdvanced.open = true; voiceInput?.focus(); return; }
              this.plugin.settings.openRouterVoice = value;
              await this.plugin.saveSettings();
              this.display();
            });
        });

      new Setting(engineAdvanced)
        .setName(ui.openRouterVoiceName)
        .setDesc(ui.openRouterVoiceDesc)
        .addText((text) => {
          voiceInput = text.inputEl;
          text
            .setPlaceholder(getDefaultOpenRouterVoiceForModel(currentOpenRouterModel))
            .setValue(currentOpenRouterVoice)
            .onChange(async (value) => {
              this.plugin.settings.openRouterVoice = normalizeOpenRouterVoice(value, currentOpenRouterModel);
              await this.plugin.saveSettings();
            });
        });

      new Setting(engineAdvanced)
        .setName(ui.openRouterVoiceHelpName)
        .setDesc(ui[`openRouter${voiceHelpFamily}VoiceHelpDesc`])
        .addButton((button) => {
          button.setButtonText(ui.openRouterModelPageButton)
            .setTooltip(ui.openRouterVoiceHelpTooltip)
            .onClick(() => {
              const url = getOpenRouterVoiceHelpLinks(this.plugin.settings.openRouterModel, settingsLanguage).modelPage;
              if (!openExternalUrl(url)) new Notice(url, 8000);
            });
        })
        .addButton((button) => {
          button.setButtonText(ui.openRouterVoiceCatalogButton)
            .setTooltip(ui.openRouterVoiceHelpTooltip)
            .onClick(() => {
              const url = getOpenRouterVoiceHelpLinks(this.plugin.settings.openRouterModel, settingsLanguage).voiceCatalog;
              if (!openExternalUrl(url)) new Notice(url, 8000);
            });
        });

      new Setting(pages.privacy)
        .setName(ui.openRouterPrivacyName)
        .setDesc(ui.openRouterPrivacyDesc);
    }

    const consentNames = new Set([ui.mimoConsentName, ui.edgeConsentName, ui.azureConsentName, ui.openRouterConsentName,
      settingsLanguage === 'chinese' ? '允许 MiMo 在线处理' : 'Allow MiMo online processing'].filter(Boolean).map(name => translateInterface(settingsLanguage, name)));
    for (const row of Array.from(pages.engine.children)) {
      if (consentNames.has(row.querySelector('.setting-item-name')?.textContent) || row.classList.contains('note-reader-byok-consent')) pages.engine.append(row);
    }
    if (selectedSpeechEngine !== 'unconfigured') renderPreview(pages.engine, this, setIcon);
    pages.engine.append(engineAdvanced);
    if (engineAdvanced.children.length === 1) engineAdvanced.hidden = true;
    containerEl = pages.playback;
    addReadingMenuSettings(containerEl, this.plugin, Setting);
    addMiniOutlineSettings(this.plugin, containerEl, Setting);
    const sectionHeading = title => require('./settings-heading').settingsHeading(containerEl, Setting, title);
    sectionHeading(translateInterface(settingsLanguage, 'Playback', '播放'));
    addComfortSettings(containerEl, this.plugin, Setting);
    const quickStart = new Setting(containerEl)
      .setName(translateInterface(settingsLanguage, 'Smart quick start', '智能快速起读'), 'Smart quick start')
      .setDesc(translateInterface(settingsLanguage,
        'Rapid can start sooner when the first sentence is short. Applies to the next reading, not exports.',
        '首句较短时，极速模式可更早开始播放。下次朗读生效，不影响导出。'))
      .addDropdown(dropdown => dropdown
        .addOption('off', translateInterface(settingsLanguage, 'Off', '关闭'))
        .addOption('standard', translateInterface(settingsLanguage, 'Standard quick start', '标准起读'))
        .addOption('rapid', translateInterface(settingsLanguage, 'Rapid quick start', '极速起读'))
        .setValue(this.plugin.settings.smartQuickStart === false ? 'off' : this.plugin.settings.rapidQuickStart === true ? 'rapid' : 'standard')
        .onChange(async value => {
        this.plugin.settings.smartQuickStart = value !== 'off';
        this.plugin.settings.rapidQuickStart = value === 'rapid';
        await this.plugin.saveSettings();
      }));
    addTechnicalHelp(quickStart, settingsLanguage, translateInterface(settingsLanguage,
      'Standard groups whole sentences until it reaches 20 characters, then 40. Rapid can use a complete first sentence of 5–19 characters, then the 40-character threshold. Spaces do not count. No extra prefetch; latency varies by provider.',
      '标准模式按整句累加至 20 字，再从余文累加至 40 字。极速模式允许首个 5–19 字的完整短句先播放，随后仍用 40 字门槛；不符合时沿用标准规则。不计空白，不增加预合成数量，实际提速取决于服务商。'));
    if (!usesNormalSynthesisSpeed(this.plugin.settings)) new Setting(containerEl)
      .setName(ui.speedName)
      .setDesc(ui.speedDesc)
      .addSlider((slider) => {
        slider
          .setLimits(0.5, 2, 0.05)
          .setValue(this.plugin.settings.speed)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.speed = normalizeSpeed(value);
            await this.plugin.saveSettings();
          });
      });

    const playbackAdvanced = disclosure(containerEl, advancedTitle);
    new Setting(playbackAdvanced)
      .setName(ui.chunkLimitsName)
      .setDesc(ui.chunkLimitsDesc)
      .addText((text) => {
        text.setValue(this.plugin.settings.chunkLimits).onChange(async (value) => {
          this.plugin.settings.chunkLimits = parseChunkLimits(value).join(',');
          await this.plugin.saveSettings();
        });
      });

    new Setting(playbackAdvanced)
      .setName(ui.onlineChunkLimitsName)
      .setDesc(ui.onlineChunkLimitsDesc)
      .addText((text) => {
        text.setValue(this.plugin.settings.onlineChunkLimits).onChange(async (value) => {
          this.plugin.settings.onlineChunkLimits = parseChunkLimits(
            value,
            DEFAULT_ONLINE_CHUNK_LIMITS
          ).join(',');
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(ui.onlinePrefetchName)
      .setDesc(ui.onlinePrefetchDesc)
      .addDropdown((dropdown) => {
        dropdown
          .addOption('0', ui.onlinePrefetchNone)
          .addOption('1', ui.onlinePrefetchOne)
          .addOption('continuous', translateInterface(settingsLanguage, 'Continuous listening - adaptive buffer', '连续收听 · 自适应缓冲'))
          .setValue(listeningMode(this.plugin.settings) === 'continuous' ? 'continuous'
            : String(normalizeOnlinePrefetchChunks(this.plugin.settings.onlinePrefetchChunks)))
          .onChange(async (value) => {
            this.plugin.settings.continuousListening = value === 'continuous';
            this.plugin.settings.onlinePrefetchChunks = value === 'continuous' ? 1 : normalizeOnlinePrefetchChunks(value);
            await this.plugin.saveSettings();
          });
      });

    const bufferDetails = disclosure(containerEl, translateInterface(settingsLanguage, 'How buffering works', '分段与缓冲说明'));
    new Setting(playbackAdvanced)
      .setName(translateInterface(settingsLanguage, 'Suggest continuous listening after long pauses', '段间等待较长时建议连续收听'), 'Suggest continuous listening after long pauses')
      .setDesc(translateInterface(settingsLanguage, 'A dismissible suggestion, at most once per app launch. Never switches modes automatically.', '显示可关闭的建议，每次启动最多一次，不会自动切换模式。'))
      .addToggle(toggle => toggle.setValue(this.plugin.settings.bufferingHints !== false).onChange(async value => {
        this.plugin.settings.bufferingHints = value;
        if (!value) this.plugin.bufferingHint?.dismiss();
        await this.plugin.saveSettings();
      }));
    bufferDetails.createEl('p', { text: translateInterface(settingsLanguage,
      'Balanced is not one request per sentence. It normally synthesizes a whole segment; quick start and provider limits can split it into several audio parts. Playback plays these parts in order, without waiting to merge the entire document.',
      '均衡不是逐句合成：通常一段合成一次，快速起读或接口长度限制可能将其拆成几份音频。播放时依次衔接，不必等全文合成后再拼接。') });
    bufferDetails.createEl('p', { text: translateInterface(settingsLanguage,
      'Continuous listening normally groups sentences around 220 characters. At 1.5x or faster it may shorten an unsent transition when preparation is slow, which can add requests. Segment numbers stay unchanged. The 12-35-second buffer target is capped at three future audio parts / 900 speech characters.',
      '连续收听通常按整句组合约 220 字符。1.5 倍速及以上如预计来不及合成，会缩短尚未发送的过渡音频，可能增加请求次数。界面段号不变，目标缓冲 12–35 秒，最多提前三份音频、900 个朗读字符。') });
    bufferDetails.createEl('p', { text: translateInterface(settingsLanguage,
      'Splitting prefers sentence boundaries, but long sentences can still be split at hard limits. At most two HTTP synthesis operations run concurrently; Edge remains serial. Already-sent text may be billed when skipped. Buffering does not guarantee uninterrupted playback or faster startup and jumps.',
      '切分尽量保留完整句子，但遇到硬性长度限制仍可能拆开长句。HTTP 合成最多两个操作并发，Edge 仍串行。已发送但跳过的文字仍可能计费；不保证完全无停顿，也不保证首播或每次跳转更快。') });

    containerEl = pages.storage;
    new Setting(containerEl)
      .setName(ui.audioExportLocationName)
      .setDesc(ui.audioExportLocationDesc)
      .addDropdown((dropdown) => {
        dropdown
          .addOption('obsidian-attachment', ui.audioExportLocationAttachment)
          .addOption('note-folder', ui.audioExportLocationNote)
          .addOption('custom-folder', ui.audioExportLocationCustom)
          .setValue(normalizeAudioExportLocation(this.plugin.settings.audioExportLocation))
          .onChange(async (value) => {
            this.plugin.settings.audioExportLocation = normalizeAudioExportLocation(value);
            await this.plugin.saveSettings();
            this.display();
          });
      });

    if (normalizeAudioExportLocation(this.plugin.settings.audioExportLocation) === 'custom-folder') {
      new Setting(containerEl)
        .setName(ui.audioExportFolderName)
        .setDesc(ui.audioExportFolderDesc)
        .addText((text) => {
          text
            .setPlaceholder(ui.audioExportFolderPlaceholder)
            .setValue(this.plugin.settings.audioExportFolder)
            .onChange(async (value) => {
              this.plugin.settings.audioExportFolder = normalizeAudioExportFolder(value);
              await this.plugin.saveSettings();
            });
        });
    }

    containerEl = pages.playback;
    sectionHeading(translateInterface(settingsLanguage, 'Appearance', '外观'));
    const zhReading = this.plugin.settings.settingsLanguage === 'chinese';
    new Setting(containerEl)
      .setName(zhReading ? '朗读图标打开方式' : 'Ribbon icon opens')
      .setDesc(zhReading ? '工具栏支持当前笔记、PDF、HTML 或网页。没有可用的工具栏时打开侧边栏。' : 'Show the toolbar for the active note, PDF, HTML file or web page. Use the sidebar when a toolbar is unavailable.')
      .addDropdown(dropdown => dropdown.addOption('sidebar', zhReading ? '侧边栏' : 'Sidebar')
        .addOption('toolbar', zhReading ? '朗读工具栏' : 'Reading toolbar').addOption('both', zhReading ? '两者同时' : 'Both')
        .setValue(this.plugin.settings.readerOpenMode).onChange(async value => { this.plugin.settings.readerOpenMode = value; await this.plugin.saveSettings(); }));
    new Setting(containerEl).setName(zhReading ? '高亮颜色' : 'Highlight color')
      .addColorPicker(picker => picker.setValue(this.plugin.settings.highlightColor).onChange(async value => {
        this.plugin.settings.highlightColor = value; await this.plugin.saveSettings(); this.plugin.renderDocumentViews();
      }));
    new Setting(containerEl).setName(zhReading ? '高亮强度' : 'Highlight strength')
      .addSlider(slider => slider.setLimits(5, 60, 1).setValue(this.plugin.settings.highlightStrength).setDynamicTooltip().onChange(async value => {
        this.plugin.settings.highlightStrength = value; await this.plugin.saveSettings(); this.plugin.renderDocumentViews();
      }))
      .addButton(button => button.setButtonText(zhReading ? '恢复默认高亮' : 'Reset highlighting').onClick(async () => {
        this.plugin.settings.highlightColor = APPEARANCE_DEFAULTS.highlightColor;
        this.plugin.settings.highlightStrength = APPEARANCE_DEFAULTS.highlightStrength;
        this.plugin.settings.noteHighlightBorder = APPEARANCE_DEFAULTS.noteHighlightBorder;
        this.plugin.settings.readingHighlight = 'sentence';
        await this.plugin.saveSettings(); this.plugin.renderDocumentViews(); this.display();
      }));
    const tracking = disclosure(containerEl, translateInterface(settingsLanguage, 'Highlighting and auto-follow', '高亮与自动跟随'));
    new Setting(tracking).setName(zhReading ? '笔记高亮左侧标线' : 'Note highlight side marker')
      .setDesc(zhReading ? '默认关闭。需要更明显的位置提示时，为笔记高亮增加左侧细线。'
        : 'Off by default. Add a thin side marker for a more visible reading position in notes.')
      .addToggle(toggle => toggle.setValue(this.plugin.settings.noteHighlightBorder === true).onChange(async value => {
        this.plugin.settings.noteHighlightBorder = value; await this.plugin.saveSettings(); this.plugin.renderDocumentViews();
      }));
    new Setting(tracking)
      .setName(zhReading ? '正文朗读标记' : 'Reading text highlight')
      .setDesc(zhReading ? '逐词模式支持 Windows 系统语音、兼容的 Edge TTS、Azure 和部分 OpenRouter 模型。MiMo 可在引擎设置中开启本地对齐。无法准确定位时按句段标记，不额外合成。'
        : 'Word modes: Windows voices, compatible Edge TTS, Azure and selected OpenRouter models. For MiMo, enable local alignment in engine settings. If timings or text do not match, keep sentence or passage marks. No additional synthesis.')
      .addDropdown(dropdown => dropdown.addOption('off', zhReading ? '关闭' : 'Off')
        .addOption('segment', zhReading ? '当前段' : 'Current segment')
        .addOption('sentence', zhReading ? '当前句子（如支持，否则当前段）' : 'Sentence if available, otherwise segment')
        .addOption('word', zhReading ? '当前词语' : 'Current word')
        .addOption('dual', zhReading ? '句子＋当前词语' : 'Sentence + current word')
        .setValue(normalizeReadingHighlight(this.plugin.settings.readingHighlight)).onChange(async value => {
          this.plugin.settings.readingHighlight = value;
          await this.plugin.saveSettings(); this.plugin.syncMimoAlignment?.(); this.plugin.renderDocumentViews();
        }));
    new Setting(tracking)
      .setName(zhReading ? 'HTML / 网页段落高亮' : 'HTML / web paragraph highlight')
      .setDesc(zhReading ? '仅标记可准确匹配的当前朗读段落，沿用高亮颜色和强度。不改动原文、不增加 API 请求；重复文字、动态页面或不支持的嵌入内容可能无法标记。正文朗读标记关闭时也不高亮。'
        : 'Mark uniquely matched current segments using the highlight color and strength. No text changes or extra API requests. Repeated text, dynamic pages and unsupported embedded content may remain unmarked. Requires reading text highlight to be enabled.')
      .addToggle(toggle => toggle.setValue(this.plugin.settings.webReadingHighlight !== false).onChange(async value => {
        this.plugin.settings.webReadingHighlight = value;
        await this.plugin.saveSettings(); this.plugin.renderDocumentViews();
      }));
    new Setting(tracking)
      .setName(zhReading ? 'HTML / 网页跟随滚动' : 'Follow HTML / web reading')
      .setDesc(zhReading ? '默认关闭。开启后在切换段落且标记不在可见区域时滚动，不移动键盘焦点。'
        : 'Off by default. On segment changes, scroll an off-screen highlight into view without moving keyboard focus.')
      .addToggle(toggle => toggle.setValue(this.plugin.settings.webReadingFollow === true).onChange(async value => {
        this.plugin.settings.webReadingFollow = value;
        resetFollowPause(this.plugin, kindFor(this.plugin) === 'web' ? 'web' : 'html');
        await this.plugin.saveSettings(); this.plugin.renderReaderViews();
      }));
    new Setting(tracking)
      .setName(zhReading ? 'PDF 跟随滚动' : 'Follow PDF reading')
      .setDesc(zhReading ? '默认关闭。可靠匹配当前音频后才滚动，不改变缩放。手动浏览暂停跟随，可用播放控制中的自动跟随按钮恢复；需开启正文高亮。'
        : 'Off by default. Scroll only after a reliable match, without changing zoom. Manual browsing pauses following; use Auto-follow in playback controls to resume. Requires text highlighting.')
      .addToggle(toggle => toggle.setValue(this.plugin.settings.pdfReadingFollow === true).onChange(async value => {
        this.plugin.settings.pdfReadingFollow = value;
        resetFollowPause(this.plugin, 'pdf');
        this.plugin.pdfHighlights?.update();
        await this.plugin.saveSettings(); this.plugin.renderReaderViews();
      }));
    new Setting(tracking)
      .setName(zhReading ? '正文跟随滚动' : 'Follow reading text')
      .setDesc(zhReading ? '默认关闭。开启后仅在标记移出可见区域时滚动；手动滚动会暂停跟随，不抢占键盘焦点。'
        : 'Off by default. Scrolls only when the highlight leaves the viewport. Manual scrolling suspends following without moving keyboard focus.')
      .addToggle(toggle => toggle.setValue(this.plugin.settings.readingFollow === true).onChange(async value => {
        this.plugin.settings.readingFollow = value;
        resetFollowPause(this.plugin, 'markdown');
        await this.plugin.saveSettings();
        this.plugin.renderReaderViews();
      }));
    new Setting(containerEl)
      .setName(zhReading ? '专注朗读与系统讲述人' : 'Focus reading and system Narrator')
      .setDesc(zhReading ? '打开本地解析的正文，不调用语音 API。Windows 用户可在正文视图中主动启动讲述人，使用其设置中的自然音色；插件不能直接合成该音色，也不能用播放器按钮控制讲述人。'
        : 'Open locally parsed text without TTS API requests. On Windows, explicitly start Narrator from that view to use its selected natural voice. Plugin playback controls and audio export do not control Narrator.')
      .addButton(button => button.setButtonText(zhReading ? '切换专注朗读' : 'Toggle focus reading').onClick(() => {
        void this.plugin.runUserAction('Reading view', () => this.plugin.toggleDocumentView());
      }));

    sectionHeading('Copilot');
    addCopilotChatSettings(containerEl, this.plugin, Setting);
    containerEl = pages.academic;
    const customProfile = require('./reading-profile-setting').addReadingProfileSetting(containerEl, this.plugin, Setting, () => this.display());
    const refreshPreview = require('./academic-preview').addAcademicPreview(containerEl, this.plugin.settings.settingsLanguage,
      sample => this.plugin.settings.stripMarkdown ? sanitizeTextForSpeech(sample, academicOptions(this.plugin.settings)) : sample);
    const saveAcademic = () => { refreshPreview(); return this.plugin.saveSettings(); };
    const zhProse=this.plugin.settings.settingsLanguage==='chinese';
    new Setting(containerEl).setName(zhProse?'正文括号读法':'Parentheses in prose')
      .setDesc(zhProse?'默认保留内容并自然停顿。跳过内容可能丢失重要条件。公式另按公式设置处理。下次朗读生效。'
        :'Natural pauses keep the words. Omitting asides may remove important conditions. Math has separate rules. Applies next reading.')
      .addDropdown(d=>d.addOption('natural',zhProse?'自然停顿（默认）':'Natural pauses')
        .addOption('omit',zhProse?'跳过括号及内容':'Omit asides')
        .addOption('keep',zhProse?'保留原始标点':'Keep punctuation')
        .setValue(this.plugin.settings.proseBrackets || 'natural').onChange(async value=>{
          this.plugin.settings.proseBrackets=require('@laginae/note-reader-core/prose').proseMode(value);
          await saveAcademic();
        }));
    addSpeechTermsSettings(containerEl, this.plugin, Setting);
    new Setting(containerEl)
      .setName(ui.stripMarkdownName)
      .setDesc(ui.stripMarkdownDesc)
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.stripMarkdown).onChange(async (value) => {
          this.plugin.settings.stripMarkdown = value;
          await saveAcademic();
        });
      });

    if (customProfile) {
    const mathMode = new Setting(containerEl).setName(zhReading ? '公式朗读策略' : 'Formula reading')
      .setDesc(zhReading ? '智能模式跳过复杂公式，尽量保留短变量和简单关系。请开启“移除 Markdown 格式”。' : 'Smart mode skips complex formulas but keeps short variables and simple relations. Enable Strip Markdown.')
      .addDropdown(dropdown => dropdown.addOption('smart', zhReading ? '智能：跳过复杂公式' : 'Smart: skip complex formulas')
        .addOption('all', zhReading ? '朗读支持的公式' : 'Read supported formulas').addOption('skip', zhReading ? '跳过所有公式' : 'Skip all formulas')
        .setValue(academicOptions(this.plugin.settings).academicMathMode).onChange(async value => { this.plugin.settings.academicMathMode=value; await saveAcademic(); }));
    addTechnicalHelp(mathMode, settingsLanguage, translateInterface(settingsLanguage,
      'PDF detection uses glyphs, fonts and layout; uncertain content is retained. Supported Markdown and HTML formulas are converted locally. Unsupported notation is never guessed.',
      'PDF 结合字形、字体和排版识别，不确定的内容保留。Markdown 和 HTML 中支持的短公式在本地转换。完整模式也不会猜读无法可靠解析的公式。'));
    const wording = disclosure(containerEl, translateInterface(settingsLanguage, 'Formula wording', '公式用词'));
    new Setting(wording).setName(zhReading ? '公式读法' : 'Formula style')
      .setDesc(zhReading ? '简洁模式使用 sub、bar 等符号名；bar 表示上划线，不一定表示平均值。' : 'Short symbols use sub and bar; bar names the symbol, not necessarily a mean.')
      .addDropdown(dropdown => dropdown.addOption('concise',zhReading ? '简洁（sub、bar）' : 'Concise (sub, bar)')
        .addOption('verbose',zhReading ? '明确（下标、subscript）' : 'Explicit (subscript)')
        .setValue(academicOptions(this.plugin.settings).academicMathStyle).onChange(async value => { this.plugin.settings.academicMathStyle=value; await saveAcademic(); }));
    new Setting(wording).setName(zhReading ? '区间读法（简洁模式）' : 'Interval speech (concise style)')
      .setDesc(zhReading ? '自然读法用比较词保留端点条件；只读起止值会省略端点是否包含的信息。' : 'Natural wording keeps inclusion using comparisons. Bounds only omits inclusion.')
      .addDropdown(dropdown => dropdown.addOption('natural', zhReading ? '自然读法（保留端点条件）' : 'Natural comparisons')
        .addOption('precise', zhReading ? '明确端点条件' : 'Explicit endpoints')
        .addOption('range', zhReading ? '只读起点到终点' : 'Only read lower to upper bound')
        .setValue(academicOptions(this.plugin.settings).academicIntervalStyle).onChange(async value => { this.plugin.settings.academicIntervalStyle=value; await saveAcademic(); }));
    new Setting(wording).setName(zhReading ? '简单函数读法' : 'Simple function speech')
      .setDesc(zhReading ? '随公式朗读语言：中文读“f x”，英文读“f of x”。不改变正文或完整读法。' : 'Follow formula language: Chinese uses "f x", English uses "f of x". Prose and explicit wording are unchanged.')
      .addDropdown(dropdown => dropdown.addOption('auto', zhReading ? '随公式朗读语言' : 'Follow formula language')
        .addOption('of', zhReading ? '保留 of：f of x' : 'Keep of: f of x')
        .addOption('compact', zhReading ? '省略 of：f x' : 'Omit of: f x')
        .setValue(academicOptions(this.plugin.settings).academicFunctionStyle).onChange(async value => {
          this.plugin.settings.academicFunctionStyle = academicOptions({ academicFunctionStyle: value }).academicFunctionStyle;
          await saveAcademic();
        }));
    }
    new Setting(containerEl)
      .setName(ui.mathLanguageName)
      .setDesc(zhReading ? '公式转换目前支持中文和英文，与界面语言及语音音色分别设置。' : 'Formula conversion supports Chinese and English, independently of interface language and speech voice.')
      .addDropdown((dropdown) => {
        dropdown
          .addOption('english', ui.mathEnglish)
          .addOption('chinese', ui.mathChinese)
          .addOption('skip', ui.mathSkip)
          .setValue(normalizeMathReadingLanguage(this.plugin.settings.mathReadingLanguage))
          .onChange(async (value) => {
            this.plugin.settings.mathReadingLanguage = normalizeMathReadingLanguage(value);
            await saveAcademic();
          });
      });

    if (customProfile) {
    new Setting(containerEl).setName(zhReading ? '表格朗读策略' : 'Table reading')
      .setDesc(zhReading ? '智能模式跳过长数字表，保留标题、小表及文字表。PDF 有明确表题和单元格边界时按行朗读；不确定时保留原文。选中的 HTML 表格仍完整提取。' : 'Smart mode skips long numeric tables, retaining captions, small tables and text tables. PDF tables with clear captions and cell boundaries are read by row. Uncertain text and selected HTML tables are preserved.')
      .addDropdown(dropdown => dropdown.addOption('smart',zhReading ? '智能：跳过长数字表格' : 'Smart: skip long numeric tables')
        .addOption('all',zhReading ? '完整朗读表格' : 'Read all tables').addOption('skip',zhReading ? '跳过所有已识别表格' : 'Skip all recognized tables')
        .setValue(academicOptions(this.plugin.settings).academicTableMode).onChange(async value => { this.plugin.settings.academicTableMode=value; await saveAcademic(); }));
    new Setting(containerEl).setName(zhReading ? '每行重复表头' : 'Repeat table headers for each row')
      .setDesc(zhReading ? '关闭后仅在开头读一次表头，再读行号与数据。保留空单元格位置，不猜测 PDF 的列名。' : 'Turn off to hear headers once, followed by row numbers and values. Empty cells keep their position. PDF headers are not guessed.')
      .addToggle(toggle => toggle.setValue(academicOptions(this.plugin.settings).academicTableRepeatHeaders).onChange(async value => {
        this.plugin.settings.academicTableRepeatHeaders = value;
        await saveAcademic();
      }));
    }
    new Setting(containerEl).setName(zhReading ? '简短提示略过内容' : 'Announce skipped content')
      .setDesc(zhReading ? '略过公式时简短提示“公式。”，英文为“Formula.”；停顿由音色按标点处理。PDF 提示随邻近正文使用中文或英文。关闭后直接继续正文。表格数据提示不变；PDF 保留表格标题，不额外插入提示。' : 'Say "Formula." when a formula is skipped; the voice determines the pause from punctuation. PDF notices follow nearby Chinese or English prose. Disable for uninterrupted prose. Table notices are unchanged; PDF tables keep captions without an extra notice.')
      .addToggle(toggle => toggle.setValue(this.plugin.settings.academicSkipNotice !== false).onChange(async value => { this.plugin.settings.academicSkipNotice=value; await saveAcademic(); }));
    sectionHeading(translateInterface(settingsLanguage, 'PDF content', 'PDF 内容'));
    addFootnoteSettings(containerEl, this.plugin, Setting);
    addAncillarySettings(containerEl, this.plugin, Setting);
    addPdfOutlineSettings(containerEl, this.plugin, Setting);
    addOcrSettings(containerEl, this.plugin, Setting);

    containerEl = pages.storage;
    sectionHeading(translateInterface(settingsLanguage, 'Storage and maintenance', '存储与维护'));
    addDeviceCacheSettings(containerEl, this.plugin, Setting, Notice);
    new Setting(containerEl)
      .setName(ui.rememberPositionName)
      .setDesc(translateInterface(settingsLanguage,
        'Session-only history stays in memory and is cleared on reload or exit. Persistent history stores local file paths, short text anchors and positions, not audio. Regenerated audio resumes at the segment start. Web pages are excluded.',
        '默认仅本次运行：记录只放内存，重载或退出后清空。跨重启保留会保存本地文件路径、短文本定位片段及位置，不保留音频；重新合成时从段首续读。网页不记录历史。'))
      .addDropdown((dropdown) => {
        dropdown.addOption('off', translateInterface(settingsLanguage, 'Off', '关闭'))
          .addOption('session', translateInterface(settingsLanguage, 'This session only', '仅本次运行'))
          .addOption('persistent', translateInterface(settingsLanguage, 'Keep across restarts', '跨重启保留'))
          .setValue(historyMode(this.plugin.settings)).onChange(async (value) => {
          this.plugin.settings.readingHistoryMode = value;
          this.plugin.settings.rememberReadingPosition = value === 'persistent';
          await this.plugin.saveSettings();
          this.plugin.renderReaderViews();
        });
      });

    new Setting(containerEl)
      .setName(ui.clearPositionsName)
      .setDesc(ui.clearPositionsDesc)
      .addButton((button) => {
        button
          .setButtonText(ui.clearPositionsButton)
          .setWarning()
          .onClick(async () => {
            await this.plugin.clearReadingPositions();
            this.display();
          });
      });

    new Setting(containerEl)
      .setName(ui.cleanupName)
      .setDesc(ui.cleanupDesc)
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.cleanupCache).onChange(async (value) => {
          this.plugin.settings.cleanupCache = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(pages.privacy)
      .setName(ui.diagnosticName)
      .setDesc(ui.diagnosticDesc)
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.diagnosticLogging === true).onChange(async (value) => {
          this.plugin.settings.diagnosticLogging = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(ui.clearTemporaryName)
      .setDesc(ui.clearTemporaryDesc)
      .addButton((button) => {
        button
          .setButtonText(ui.clearNowButton)
          .setWarning()
          .onClick(async () => {
            await this.plugin.clearTemporaryData();
          });
      });

    containerEl = pages.privacy;
    new Setting(containerEl)
      .setName(ui.feedbackName)
      .setDesc(ui.feedbackDesc)
      .addButton((button) => {
        button
          .setButtonText(ui.feedbackButton)
          .setTooltip(ui.feedbackTooltip)
          .onClick(() => {
            if (!openGitHubIssues()) {
              new Notice(GITHUB_ISSUES_URL, 8000);
            }
          });
      });

    const resetDescription = translateInterface(settingsLanguage,
      'Credentials, service configuration, interface language and reading records are preserved; no files are deleted. Synthesis changes apply to the next reading session. Resetting history mode to session-only removes its disk copy but keeps records in memory until exit.',
      '保留密钥引用、服务配置、界面语言和朗读记录，不删除文件。合成相关修改在下次朗读生效。历史模式恢复为仅本次运行时移除磁盘副本，内存记录保留至退出。');
    for (const [id, en, zh] of PAGES) {
      const title = translateInterface(settingsLanguage, 'Restore this page defaults', '恢复本页默认设置');
      const pageResetDescription = id === 'privacy'
        ? translateInterface(settingsLanguage, 'Turn off diagnostic logging. Other pages are unchanged.', '关闭诊断日志，不影响其他页面设置。')
        : translateInterface(settingsLanguage, 'Reset this category only. Credentials and records are preserved.', '仅恢复当前分类；保留密钥引用和朗读记录。');
      const routeNote = id === 'engine' ? ' ' + translateInterface(settingsLanguage,
        'The OpenRouter Strict endpoint filter privacy setting is preserved.', '保留 OpenRouter 的“严格筛选端点”隐私设置。') : '';
      const confirmation = id === 'privacy' ? pageResetDescription : resetDescription + routeNote;
      new Setting(pages[id]).setName(title, 'Restore this page defaults').setDesc(pageResetDescription + routeNote)
        .addButton(button => button.setButtonText(title).onClick(() => {
          new SettingsConfirmModal(this.plugin, `${title}: ${translateInterface(settingsLanguage, en, zh)}`, confirmation, async () => {
            await this.plugin.resetSettingsToDefaults(id); this.display(); new Notice(ui.settingsRestoredNotice);
          }).open();
        }));
    }
    new Setting(containerEl)
      .setName(translateInterface(settingsLanguage, 'Restore all default settings', '恢复全部默认设置'), 'Restore all default settings')
      .setDesc(resetDescription)
      .addButton((button) => {
        button.setButtonText(ui.restoreDefaultsButton).setWarning().onClick(() => {
          new SettingsConfirmModal(this.plugin, translateInterface(settingsLanguage, 'Restore all default settings', '恢复全部默认设置'), resetDescription, async () => {
            await this.plugin.resetSettingsToDefaults();
            new Notice(ui.settingsRestoredNotice); this.display();
          }).open();
        });
      });
  }
}

module.exports = { default: CosyVoiceReaderPlugin };
COZY_TEST: {
  module.exports.__test = {
    AccessibleReaderView,
    DOCUMENT_VIEW_TYPE,
    CosyVoiceReaderSettingTab,
    AZURE_TTS_PRIVACY_URL,
    DEFAULT_ONLINE_CHUNK_LIMITS,
    GITHUB_ISSUES_URL,
    VIEW_TYPE,
    buildAzureSpeechEndpoint,
    buildAzureSpeechSsml,
    buildEdgeTtsArgs,
    buildOpenRouterTtsRequestBody,
    effectiveSynthesisSpeed,
    usesNormalSynthesisSpeed,
    calculateCurrentChunkSeekTime,
    createAudioExportSummary,
    createBlobAudioSource,
    createDefaultSettings,
    createIncrementalSpeechChunker,
    createReadingAnchor,
    createReaderState,
    createRemoteHttpError,
    createRemoteRetryExhaustedError,
    createSafeRuntimeLogEvent,
    createTaskState,
    describeMediaError,
    extractPdfTextLayout,
    extractTextFromPdfItems,
    formatProgressLabel,
    formatSpeedLabel,
    getAzureSpeechConfigurationError,
    getAzureSpeechVoicePresets,
    getDefaultOpenRouterVoiceForModel,
    getEdgeTtsVoicePresets,
    getObsidianSecretConfigurationError,
    getOpenRouterConfigurationError,
    getOpenRouterTtsModels,
    getOpenRouterTtsPresets,
    getOpenRouterTtsVoicePresets,
    getOpenRouterVoiceHelpLinks,
    getChunkLimitsForSpeechEngine,
    getPdfPageNumberFromNode,
    getPdfSelectionContext,
    getPdfSelectionPosition,
    getPluginTempCacheDir,
    getSettingsUiText,
    getTextFromPositionToEnd,
    getAudioUrlForFile,
    getAudioExportExtension,
    getAudioExportScopeLabel,
    getAudioExportScopeUiText,
    getAudioExportUiText,
    getAvailableVaultAudioPath,
    getRemoteHttpErrorDetail,
    getSpeedPresets,
    getSynthesisPrefetchCount,
    hasAzureSpeechConsent,
    hasEdgeTtsConsent,
    hasObsidianSecretStorage,
    hasOpenRouterConsent,
    isRetryableRemoteError,
    isMarkdownFile,
    isPdfFile,
    isOwnedCacheFileName,
    isOnlineSpeechEngine,
    joinPdfPageText,
    normalizeAzureSpeechCloud,
    normalizeAzureSpeechRegion,
    normalizeAzureSpeechVoice,
    normalizeAudioExportFolder,
    normalizeAudioExportLocation,
    normalizeAudioExportScope,
    normalizeCredentialSource,
    normalizeEdgeTtsExecutable,
    normalizeEdgeTtsVoice,
    normalizeMathReadingLanguage,
    normalizeOpenRouterModel,
    normalizeOpenRouterVoice,
    normalizeOnlinePrefetchChunks,
    normalizePdfSelectionText,
    normalizeReadingPositions,
    normalizeSettingsLanguage,
    normalizeSpeechEngine,
    openAzureTtsPrivacyDocs,
    openGitHubIssues,
    parseRetryAfterMs,
    resolveDefaultScriptPath,
    resolvePowerShellExecutable,
    readObsidianSecretValue,
    sanitizeTextForSpeech,
    sanitizeLatexForSpeech,
    slicePdfTextFromSelection,
    sliceTextFromReadingPosition,
    selectKnownSettings,
    selectMarkdownAudioExportText,
    splitTextForSpeechChunks,
    transitionTaskState,
    upsertReadingPosition,
    toVaultRelativePath,
    verbalizeShortLatex,
  };
}

function messageFromError(error) {
  if (!error) {
    return 'unknown error';
  }

  return require('./reader-message').readerMessage(error);
}
