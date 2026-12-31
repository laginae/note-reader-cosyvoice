'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { localizedCommands } = require('./command-language');
const { installSettingsSearch } = require('./settings-search');

test('command names refresh in place with a host prefix and without re-registering', () => {
  const commands = [];
  const plugin = { settings: { settingsLanguage: 'english' }, addCommand(options) {
    const command = { ...options, name: 'Example: ' + options.name };
    commands.push(command);
    return command;
  } };
  const add = localizedCommands(plugin);
  const callback = () => {}, hotkeys = [];
  add('停止朗读', { id: 'stop-reading', name: 'Stop reading', callback, hotkeys });
  for (const [language, name] of [['chinese', '停止朗读'], ['english', 'Stop reading']]) {
    plugin.settings.settingsLanguage = language;
    plugin.refreshCommandNames();
    assert.deepEqual(commands, [{ id: 'stop-reading', name: 'Example: ' + name, callback, hotkeys }]);
  }
});

test('search matches folded labels and accents but not field values or actions', t => {
  const dom = new JSDOM('<nav><button>Audio</button></nav><main hidden><details><summary>Options</summary>' +
    '<div class="setting-item"><span class="setting-item-name">Voíce</span>' +
    '<input value="example-only"><button>Run</button></div></details></main>');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const page = doc.querySelector('main'), tab = doc.querySelector('nav button');
  tab.onclick = () => { page.hidden = false; };
  page.querySelector('button').onclick = () => assert.fail('must not activate an action');
  installSettingsSearch(tab.parentNode, 'english', () => [[tab, page]]);
  const input = doc.querySelector('[role=combobox]');
  const find = text => {
    input.value = text;
    input.dispatchEvent(new dom.window.Event('input'));
    return doc.querySelector('[role=option]');
  };
  assert.equal(find('example-only'), null);
  assert.ok(find('voice'));
  find('音色').click();
  assert.ok(page.querySelector('details').open);
  assert.equal(doc.activeElement, page.querySelector('.setting-item'));
});

const { ORDER, LANGUAGES, translate } = require('./i18n');
const catalog = require('./locales/common.json');
const pt = require('./locales/pt.json');
const fs = require('node:fs');

test('English and Chinese do not initialize optional language resources', () => {
  const module = {exports:{}}, loaded = [];
  new Function('require','module',fs.readFileSync(require.resolve('./i18n'),'utf8'))(
    id => { loaded.push(id); return require(id); }, module);
  const t = module.exports.translate;
  assert.equal(t('english','Sleep timer','睡眠定时'), 'Sleep timer');
  assert.equal(t('chinese','Sleep timer','睡眠定时'), '睡眠定时');
  assert.deepEqual(loaded, []);
  assert.notEqual(t('german','Sleep timer'), 'Sleep timer');
  assert.deepEqual(loaded,['./locales/common.json']);
});

test('submodule commands registered before the main palette follow every language in place', () => {
  const commands = [];
  const plugin = {
    settings: { settingsLanguage: 'chinese' }, app: { workspace: { on() {} } },
    register() {}, registerEvent() {}, registerView() {}, addRibbonIcon() {},
    addCommand(command) {
      const registered = { ...command, name: 'Example: ' + command.name };
      commands.push(registered);
      return registered;
    },
  };
  // Load only the registration paths; no Obsidian runtime, vault or bundled test entry.
  function load(file) {
    const module = { exports: {} };
    const mock = id => {
      if (id === './command-language' || id === './i18n') return require(id);
      if (id === './playback-controls') return { PlaybackControls: class {} };
      return {};
    };
    new Function('require', 'module', fs.readFileSync(require.resolve(file), 'utf8'))(mock, module);
    return module.exports;
  }
  load('./ocr-entry').registerOcr(plugin);
  load('./pronunciation').registerPronunciation(plugin);
  load('./docked-outline').registerDockedOutline(plugin);
  load('./mini-outline').registerMiniOutline(plugin, {});
  load('./reading-menu').registerReadingMenu(plugin, () => {}, () => {});
  localizedCommands(plugin, translate)('停止朗读', { id: 'stop-reading', name: 'Stop voice reading', callback() {} });
  const expected = [
    ['ocr-read-current-file', 'Recognize PDF or image text (local OCR)', '识别 PDF 或图片文字（本机 OCR）'],
    ['set-selection-pronunciation', 'Set pronunciation for selection', '设置选中文字的读音'],
    ['open-outline-reader', 'Open outline and reader', '打开目录与朗读'],
    ['toggle-mini-outline', 'Toggle mini outline', '打开/关闭迷你目录'],
    ['read-toolbar-selection', 'Read selected text (floating toolbar)', '朗读选中文字（悬浮工具栏）'],
    ['stop-reading', 'Stop voice reading', '停止朗读'],
  ];
  const initial = commands.map(command => ({ ...command }));
  assert.deepEqual(commands.map(c => c.name), expected.map(([, , zh]) => 'Example: ' + zh));
  for (const language of [...ORDER, 'portuguese', 'english', 'chinese']) {
    plugin.settings.settingsLanguage = language;
    plugin.refreshCommandNames();
    assert.equal(commands.length, expected.length);
    expected.forEach(([id, en, zh], i) => {
      const label = translate(language, en, zh);
      if (language !== 'english') assert.notEqual(label, en, language + ': ' + id);
      assert.equal(typeof (commands[i].callback || commands[i].editorCallback), 'function');
      assert.deepEqual(commands[i], { ...initial[i], id, name: 'Example: ' + label });
    });
  }
});

test('privacy, authorization, billing and timer labels have all eight translations', () => {
  const sources = ['./main', './byok-settings', './engine-setup', './device-audio-cache', './ocr-entry']
    .map(file => fs.readFileSync(require.resolve(file), 'utf8')).join('\n');
  const keys = ['General privacy (all speech engines)', 'What may be stored locally',
    'Confirm BYOK privacy and billing risks', 'BYOK processing and billing risks',
    'Authorized for this configuration.', 'Confirm the local speech server',
    'Sleep timer', 'Sleep', '{count} minutes', 'Stop after segment', 'Stop after chapter',
    'Stop after segment (no chapter found)', 'Stop after current chapter', 'Cancel timer',
    'Available during reading', 'Change or cancel the timer', 'Choose when to stop reading'];
  for (const prefix of ['The plugin provides no developer', 'Reading may create', 'Required for Edge mode',
    'Required for Azure mode', 'Required for OpenRouter mode', 'Requests require provider.zdr',
    'Sends reading text to Xiaomi.', 'mimo-v2.5-tts with built-in', 'Reading text and credentials go',
    'Reading text, and the API key', 'Online processing may incur charges', 'Not authorized.',
    'I understand that readable text', '{characters} characters will be sent', 'MiMo TTS: enable online',
    'Edge TTS sends text', 'Azure Speech sends text', 'OpenRouter TTS sends text',
    'Uses your service account.', 'On demand synthesizes', 'Session-only history', 'Off by default. Keep up to 64 MiB',
    'Off by default. Install a trusted Cozy OCR', 'Off by default. When enabled, only bounded failure metadata']) {
    const key = Object.keys(catalog).find(k => k.startsWith(prefix));
    assert.ok(key && sources.includes(key.replaceAll("'", "\\'")), prefix);
    keys.push(key);
  }
  for (const language of [...ORDER, 'portuguese']) {
    for (const key of keys) {
      assert.ok(Object.hasOwn(catalog, key), key);
      if (key !== '{count} minutes' || language !== 'french') assert.notEqual(translate(language, key), key, language + ': ' + key);
    }
  }
});

test('export confirmation preserves costs, counts and scope without changing the selection state', () => {
  const source = fs.readFileSync(require.resolve('./main'), 'utf8');
  const functions = source.slice(source.indexOf('function getAudioExportScopeLabel('), source.indexOf('class AudioExportScopeModal'));
  const identity = value => value;
  const [scope, confirm] = new Function('translateInterface', 'translateFields', 'normalizeSettingsLanguage',
    'normalizeAudioExportScope', 'createAudioExportSummary',
    functions + '\nreturn [getAudioExportScopeUiText, getAudioExportUiText];')(
    translate, require('./i18n').translateFields, identity, identity, identity);
  const summary = { scope: 'selection', isOnline: true, textLength: 1234, chunkCount: 12 };
  const en = confirm('english', summary);
  assert.match(en.quotaWarning, /1,234 characters will be sent in 12 planned sequential segments/);
  assert.match(confirm('chinese', summary).acknowledge, /API 额度/);
  for (const language of [...ORDER, 'portuguese']) {
    const online = confirm(language, summary);
    const local = confirm(language, { ...summary, isOnline: false });
    assert.notEqual(online.acknowledge, en.acknowledge);
    assert.notEqual(online.quotaWarning, en.quotaWarning);
    assert.match(online.quotaWarning, /1,234/);
    assert.match(online.quotaWarning, /12/);
    assert.match(local.quotaWarning, /12/);
    assert.doesNotMatch(local.quotaWarning, /1,234|\{/);
    for (const hasSelection of [true, false]) {
      const ui = scope(language, { hasSelection });
      assert.equal(ui.selectionAvailable, hasSelection);
      assert.equal(ui.selection, online.scopeValue);
    }
  }
});

test('all desktop translations have the expected columns and placeholders', () => {
  assert.deepEqual(Object.keys(LANGUAGES), ['english', 'chinese', ...ORDER, 'portuguese']);
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(catalog).sort());
  const placeholders = s => (s.match(/\{\w+\}/g) || []).sort();
  for (const [key, row] of Object.entries(catalog)) {
    assert.equal(row.length, ORDER.length, key);
    for (const value of [...row, pt[key]]) {
      assert.ok(typeof value === 'string' && value.trim() && !value.includes('\uFFFD'), key);
      assert.deepEqual(placeholders(value), placeholders(key), key);
    }
  }
  for (const key of ['toString', '__proto__', 'constructor']) assert.equal(translate('portuguese', key), key);
});

test('command palette and common settings do not fall back to English', () => {
  const source = require('node:fs').readFileSync(require.resolve('./main'), 'utf8');
  const names = Array.from(source.matchAll(/addCommand\('[^']+',\s*\{\s*id:\s*'[^']+',\s*name:\s*'([^']+)'/g), m => m[1]);
  assert.ok(names.length >= 25);
  for (const language of [...ORDER, 'portuguese']) {
    const { previewError } = require('./engine-setup');
    for (const error of ['401', '429', 'configuration incomplete', 'permission', 'voice', 'system', 'unknown']) {
      const message = previewError(error + ' example-only', language);
      assert.notEqual(message, previewError(error, false));
      assert.ok(!message.includes('example-only'));
    }
    for (const name of [...names, 'Read selected text (floating toolbar)', 'Read aloud from here',
      'Reading context menu', 'Floating toolbar reading icon', 'Floating icon action',
      'Mini outline', 'Open mini outline on startup', 'Volume leveling', 'Scanned PDF and image reading',
      'Reading method', 'Test voice', 'Advanced options', 'Reading style',
      'Permission needed', 'Cancel', 'Confirm', 'Online playback buffering']) {
      assert.notEqual(translate(language, name), name, language + ': ' + name);
    }
  }
});
