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
