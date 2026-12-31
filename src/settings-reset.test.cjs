const test = require('node:test');
const assert = require('node:assert/strict');
const { PAGE_KEYS, resetPageSettings } = require('./settings-reset');
const { settingsFixture } = require('./test-helpers/settings-fixture.cjs');

test('playback settings place shortcuts first and keep secondary outline preferences collapsed', () => {
  const { dom, doc, rows } = settingsFixture();
  const page=doc.querySelector('[data-settings-page="playback"]'), advanced=page.querySelector('.cozy-mini-settings-advanced');
  assert.deepEqual([...page.querySelectorAll('.cozy-reader-settings-heading')].slice(0,2).map(el=>el.textContent),['Reading shortcuts','Mini outline']);
  assert.equal(advanced.open,false);
  for (const name of ['Collapsed appearance','Playback button visibility','Outline side','Default expanded levels','Transparent background','Double-click heading to read','Open outline icon on hover']) {
    assert.ok(advanced.contains(rows.find(row=>row.nameEl.textContent===name).settingEl),name);
  }
  const lines=rows.find(row=>row.nameEl.textContent==='Heading display lines');
  assert.equal(advanced.contains(lines.settingEl),false); assert.equal(lines.controlEl.querySelector('select').value,'2');
  dom.window.close();
});

test('quick start defaults to standard, saves all three modes and resets rapid mode', async () => {
  const { dom, plugin, rows } = settingsFixture();
  const row = rows.find(row => row.nameEl.textContent === 'Smart quick start');
  assert.equal(row.controlEl.querySelector('select').value, 'standard');
  assert.equal(plugin.settings.rapidQuickStart, false);
  await row.change('rapid');
  assert.equal(plugin.settings.smartQuickStart, true);
  assert.equal(plugin.settings.rapidQuickStart, true);
  const reset = resetPageSettings(plugin.settings, { smartQuickStart: true, rapidQuickStart: false }, 'playback');
  assert.equal(reset.rapidQuickStart, false);
  await row.change('off');
  assert.equal(plugin.settings.smartQuickStart, false);
  assert.equal(plugin.settings.rapidQuickStart, false);
  await row.change('standard');
  assert.equal(plugin.settings.smartQuickStart, true);
  assert.equal(plugin.settings.rapidQuickStart, false);
  assert.equal(plugin.saves, 3);
  dom.window.close();
});

test('page reset has explicit ownership including hidden engines and preserves sensitive configuration', () => {
  const { dom, plugin } = settingsFixture();
  const defaults = plugin.settings;
  const protectedKeys = ['strictSpeechRoutes','settingsLanguage','readingPositions','scriptPath','edgeTtsExecutable','copilotChatFolder','ocrExecutable',
    'azureSpeechCloud','azureSpeechRegion','azureSpeechCredentialSource','azureSpeechKeyPath','azureSpeechSecretName',
    'openRouterCredentialSource','openRouterKeyPath','openRouterSecretName','mimoCredentialSource','mimoKeyPath','mimoSecretName',
    'byokProfiles','byokActiveProfileId'];
  assert.deepEqual(Object.keys(defaults).filter(k => !Object.values(PAGE_KEYS).flat().includes(k)).sort(), protectedKeys.sort());
  for (const page of Object.keys(PAGE_KEYS)) {
    const source = Object.fromEntries(Object.keys(defaults).map(key => [key, `changed:${key}`]));
    const next = resetPageSettings(source, defaults, page);
    for (const key of Object.keys(defaults)) assert.deepEqual(next[key], PAGE_KEYS[page].includes(key) ? defaults[key] : source[key], `${page}/${key}`);
    assert.equal(source.speechEngine, 'changed:speechEngine');
  }
  const source = { ...defaults, mimoSecretName: 'test-secret-reference', readingPositions: { sample: {} }, settingsLanguage: 'chinese' };
  const next = resetPageSettings(source, defaults, 'all');
  assert.equal(next.mimoSecretName, source.mimoSecretName);
  assert.equal(next.readingPositions, source.readingPositions);
  assert.equal(next.settingsLanguage, 'chinese');
  assert.throws(() => resetPageSettings(source, defaults, 'invalid'));
  dom.window.close();
});

test('engine and full reset preserve the strict route privacy preference', () => {
  for (const strictSpeechRoutes of [true, false]) {
    for (const page of ['engine', 'all']) {
      const next = resetPageSettings({ strictSpeechRoutes }, { strictSpeechRoutes: !strictSpeechRoutes }, page);
      assert.equal(next.strictSpeechRoutes, strictSpeechRoutes);
    }
  }
});

test('engine reset confirmation names the preserved strict endpoint filter', () => {
  for (const [language, title, note] of [
    ['english', 'Restore this page defaults', /Strict endpoint filter privacy setting is preserved/],
    ['chinese', '恢复本页默认设置', /保留 OpenRouter 的“严格筛选端点”隐私设置/],
  ]) {
    const { dom, rows, modals } = settingsFixture(language, 'mimo-tts', { strictSpeechRoutes: true });
    const reset = rows.find(row => row.nameEl.textContent === title && row.settingEl.closest('[data-settings-page="engine"]'));
    assert.match(reset.descEl.textContent, note);
    reset.click();
    assert.match(modals.at(-1).contentEl.textContent, note);
    dom.window.close();
  }
});

test('page reset requires confirmation and cancel leaves settings untouched', async () => {
  const { dom, plugin, rows, modals } = settingsFixture();
  const called = [];
  plugin.resetSettingsToDefaults = async page => called.push(page);
  plugin.runUserAction = async (_label, action) => action();
  const reset = rows.find(row => row.nameEl.textContent === 'Restore this page defaults');
  const before = JSON.stringify(plugin.settings);
  reset.click(); assert.deepEqual(called, []);
  assert.match(modals.at(-1).contentEl.textContent, /Speech engine/);
  modals.at(-1).contentEl.querySelector('button').click();
  assert.equal(modals.at(-1).closed, true); assert.equal(JSON.stringify(plugin.settings), before);
  reset.click(); await rows.at(-1).click();
  assert.deepEqual(called, ['engine']); assert.equal(modals.at(-1).closed, true);
  dom.window.close();
});

test('note side marker is optional, saved by its control and included in playback reset', async () => {
  const { dom, plugin, rows } = settingsFixture();
  const row = rows.find(row => row.nameEl.textContent === 'Note highlight side marker');
  assert.ok(row); assert.equal(plugin.settings.noteHighlightBorder, false);
  plugin.renderDocumentViews = () => {};
  await row.change(true);
  assert.equal(plugin.settings.noteHighlightBorder, true);
  assert.equal(resetPageSettings(plugin.settings, { noteHighlightBorder: false }, 'playback').noteHighlightBorder, false);
  dom.window.close();
});
