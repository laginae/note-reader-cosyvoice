'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { ORDER, translate, localizedSetting } = require('./i18n');
const { playbackStatusText } = require('./preparation-status');
const { waitLabel } = require('./reading-wait-ui');
const common = require('./locales/common.json');
const pt = require('./locales/pt.json');
const languages = [...ORDER, 'portuguese'];
const source = name => fs.readFileSync(require.resolve(name), 'utf8');
const main = source('./main');

test('settings dropdowns translate labels, not values, in all optional languages', () => {
  const labels = ['1 second', '2 seconds', 'Standard icon (default)', 'Orange cat · Static',
    'Orange cat · Animated', 'Orange cat · Full body', 'Gentle', 'Lively', 'Hidden',
    'Replay sentence or part', 'Locate reading', 'Skip practice gap', 'Exit shadowing',
    'Latest reply', 'Last two replies', 'Latest question and answer', 'Tiny: prioritize speed',
    'Small: prioritize Chinese/English prose quality', 'Sentence if available, otherwise segment',
    'Current word', 'Sentence + current word', 'Natural comparisons', 'Explicit endpoints', 'Only read lower to upper bound',
    'Keep of: f of x', 'Omit of: f x', 'Azure public cloud', 'Azure China operated by 21Vianet',
    'OpenAI Realtime (experimental)', 'OpenAI-compatible', 'Local server (OpenAI-compatible)',
    'International', 'Mainland China', 'English male', 'English female', 'Chinese male', 'Chinese female'];
  class Row {
    addDropdown(fn) { fn({ addOption: (id, text) => { this.option = [id, text]; } }); }
  }
  for (const language of languages) {
    const Local = localizedSetting(Row, language), row = new Local();
    for (const key of labels) {
      row.addDropdown(d => d.addOption('sample-value', key));
      assert.equal(row.option[0], 'sample-value');
      assert.notEqual(row.option[1], key, language + ': ' + key);
    }
  }
});

test('built-in voice and model menus retain IDs and localize descriptions', () => {
  const presets = main.slice(main.indexOf('const MICROSOFT_VOICE_PRESETS ='), main.indexOf('const SETTINGS_UI_TEXT ='));
  const menus = main.slice(main.indexOf('function getMicrosoftVoicePresets('), main.indexOf('function hasEdgeTtsConsent('));
  const get = new Function('translateInterface', 'normalizeSettingsLanguage', 'routerCatalog', 'ELEVENLABS_MODELS', 'ELEVENLABS_VOICES',
    presets + menus + '\nreturn [getMicrosoftVoicePresets, getOpenRouterTtsModels, getOpenRouterTtsPresets];')(
    translate, value => value, { PRESETS: [] }, [], []);
  for (const [index, menu] of get.entries()) {
    const column = index === 0 ? 1 : 2;
    const english = menu('english');
    assert.ok(english.length);
    for (const language of languages) {
      const localized = menu(language);
      assert.equal(localized.length, english.length);
      english.forEach((original, i) => {
        assert.deepEqual(localized[i].slice(0, column), original.slice(0, column));
        assert.notEqual(localized[i][column], original[column], language + ': ' + original[column]);
      });
    }
  }
});

test('academic explanations, reset notice and playback messages match source text', () => {
  const reset = 'The OpenRouter Strict endpoint filter privacy setting is preserved.';
  assert.ok(main.includes(reset));
  const keys = [reset];
  for (const prefix of ['Smart mode skips complex formulas but', 'PDF detection uses glyphs',
    'Natural wording keeps inclusion', 'Follow formula language:', 'Smart mode skips long numeric tables',
    'Turn off to hear headers once']) {
    const key = main.split("'").find(value => value.startsWith(prefix));
    assert.ok(key, prefix);
    keys.push(key);
  }
  for (const file of ['./preparation-status', './reading-wait-ui']) {
    for (const [, key] of source(file).matchAll(/'([^'\n]+)',\s*'[\u4e00-\u9fff（ ·]/g)) keys.push(key);
  }
  for (const language of languages) {
    for (const key of keys) assert.notEqual(translate(language, key), key, language + ': ' + key);
    assert.ok(translate(language, reset).includes(translate(language, 'Strict endpoint filter')));
    const pdf = playbackStatusText({ phase: 'extracting PDF', pdfPage: 3, pdfPages: 17 }, language);
    assert.match(pdf, /3\/17/);
    const wait = waitLabel({ stage: 'receiving', attempt: 2, seconds: 31 }, language);
    assert.match(wait, /2.*31/);
    assert.doesNotMatch(wait, /[{}]/);
  }
});

test('both UTF-8 catalogs preserve every placeholder in every column', () => {
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(common).sort());
  const tokens = value => (value.match(/\{\w+\}/g) || []).sort();
  for (const [key, values] of Object.entries(common)) {
    assert.equal(values.length, ORDER.length, key);
    for (const value of [...values, pt[key]]) {
      assert.ok(value.trim() && !value.includes('\uFFFD'), key);
      assert.deepEqual(tokens(value), tokens(key), key);
    }
  }
});

test('Reading text highlight copy mentions MiMo local alignment and untimed cache notice translates across locales', () => {
  const highlightDesc = 'Word modes: Windows voices, compatible Edge TTS, Azure and selected OpenRouter models. For MiMo, enable local alignment in engine settings. If timings or text do not match, keep sentence or passage marks. No additional synthesis.';
  const cacheNotice = 'Cached audio has no word timings. This clip was not sent again. Clear device audio cache only if you want to synthesize again; charges may apply.';
  assert.ok(main.includes(highlightDesc));
  assert.ok(main.includes(cacheNotice));
  for (const language of languages) {
    const localizedHighlight = translate(language, highlightDesc);
    assert.notEqual(localizedHighlight, highlightDesc, language);
    assert.match(localizedHighlight, /MiMo/, language);
    const localizedCache = translate(language, cacheNotice);
    assert.notEqual(localizedCache, cacheNotice, language);
  }
});

test('localizedSetting populates dataset.searchName for pre-translated settings in non-EN/ZH locales', () => {
  const pretranslated = [
    'Local MiMo word alignment (experimental)',
    'Installed system voice',
    'Local speech privacy',
    'Allow MiMo online processing',
    'Scanned PDF and image reading',
    'OCR helper executable',
    'OCR model',
    'Edge TTS voice',
  ];
  class Row {
    constructor() { this.settingEl = { dataset: {} }; }
    setName(value) { this.name = value; return this; }
  }
  for (const language of languages) {
    const Local = localizedSetting(Row, language);
    for (const english of pretranslated) {
      const translated = translate(language, english);
      assert.notEqual(translated, english, `${language}: ${english}`);
      // Reverse lookup populates dataset.searchName even when caller pre-translated without passing searchName.
      const autoRow = new Local();
      autoRow.setName(translated);
      assert.equal(autoRow.name, translated);
      assert.ok(autoRow.settingEl.dataset.searchName?.includes(english), `${language}: ${english}`);
      // Explicit searchName also works when passed alongside a pre-translated label.
      const explicitRow = new Local();
      explicitRow.setName(translated, english);
      assert.equal(explicitRow.settingEl.dataset.searchName, english);
    }
  }
  // Chinese also accepts explicit searchName without loading optional locale catalogs.
  const ZhRow = localizedSetting(Row, 'chinese'), zhRow = new ZhRow();
  zhRow.setName('MiMo 本地逐词对齐（实验性）', 'Local MiMo word alignment (experimental)');
  assert.equal(zhRow.settingEl.dataset.searchName, 'Local MiMo word alignment (experimental)');
});

test('English settings search matches pre-translated MiMo, System TTS and OCR settings in non-EN/ZH locales', t => {
  const { JSDOM } = require('jsdom');
  const Module = require('node:module');
  const { installSettingsSearch } = require('./settings-search');
  const originalLoad = Module._load;
  Module._load = function (name, ...args) {
    if (name === 'obsidian') return { Notice: class {} };
    return originalLoad.call(this, name, ...args);
  };
  let addOcrSettings;
  try {
    delete require.cache[require.resolve('./ocr-entry')];
    ({ addOcrSettings } = require('./ocr-entry'));
  } finally { Module._load = originalLoad; }

  for (const language of ['german', 'french', 'portuguese']) {
    const dom = new JSDOM('<nav><button>Engine</button></nav><main></main>');
    t.after(() => dom.window.close());
    const doc = dom.window.document, tab = doc.querySelector('nav button'), page = doc.querySelector('main');
    page.createEl = function (tag, opts = {}) {
      const el = doc.createElement(tag);
      if (opts.text) el.textContent = opts.text;
      if (opts.cls) el.className = opts.cls;
      this.append(el);
      el.createEl = page.createEl;
      return el;
    };
    class BaseSetting {
      constructor(parent) {
        this.settingEl = doc.createElement('div');
        this.settingEl.className = 'setting-item';
        this.nameEl = doc.createElement('div');
        this.nameEl.className = 'setting-item-name';
        this.descEl = doc.createElement('div');
        this.descEl.className = 'setting-item-description';
        this.settingEl.append(this.nameEl, this.descEl);
        parent.append(this.settingEl);
      }
      setName(v) { this.nameEl.textContent = v; return this; }
      setDesc(v) { this.descEl.textContent = v; return this; }
      addToggle(fn) { fn({ setValue() { return this; }, onChange() { return this; } }); return this; }
      addText(fn) { fn({ setValue() { return this; }, onChange() { return this; } }); return this; }
      addDropdown(fn) { fn({ addOption() { return this; }, setValue() { return this; }, onChange() { return this; } }); return this; }
    }
    const Local = localizedSetting(BaseSetting, language);
    new Local(page).setName(translate(language, 'Local MiMo word alignment (experimental)'));
    new Local(page).setName(translate(language, 'Installed system voice'));
    addOcrSettings(page, { settings: { settingsLanguage: language }, manifest: { version: '3.3.1' } }, Local);
    installSettingsSearch(tab.parentNode, language, () => [[tab, page]]);
    const input = doc.querySelector('[role=combobox]');
    const find = q => {
      input.value = q;
      input.dispatchEvent(new dom.window.Event('input'));
      return [...doc.querySelectorAll('[role=option]')];
    };
    assert.ok(find('Local MiMo word alignment').length >= 1, `${language}: MiMo alignment`);
    assert.ok(find('Installed system voice').length >= 1, `${language}: System TTS`);
    assert.ok(find('OCR helper executable').length >= 1, `${language}: OCR helper`);
    assert.ok(find('Scanned PDF and image reading').length >= 1, `${language}: OCR reading`);
  }
});
