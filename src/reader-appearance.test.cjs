const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { normalizeAppearance, applyAppearance, clearAppearance } = require('./reader-appearance');
test('appearance rejects injected colors and clamps opacity and entry mode', () => {
  const settings = normalizeAppearance({ highlightColor: 'red;display:none', highlightStrength: 999, readerOpenMode: 'invalid' });
  assert.equal(settings.highlightColor, '#e5b83d'); assert.equal(settings.highlightStrength, 60); assert.equal(settings.readerOpenMode, 'sidebar');
});
test('appearance applies to leaf documents and is removed on unload', () => {
  const document = new JSDOM('<main/>').window.document;
  const plugin = { settings: { highlightColor: '#123456', highlightStrength: 30 }, app: { workspace: { iterateAllLeaves: fn => fn({ view: { containerEl: document.body } }) } } };
  applyAppearance(plugin); assert.equal(document.documentElement.style.getPropertyValue('--note-reader-highlight-strength'), '30%');
  assert.equal(document.documentElement.style.getPropertyValue('--note-reader-note-highlight-strength'), '14%');
  assert.equal(document.documentElement.style.getPropertyValue('--note-reader-note-border'), 'none');
  plugin.settings.noteHighlightBorder = true; applyAppearance(plugin);
  assert.match(document.documentElement.style.getPropertyValue('--note-reader-note-border'), /inset 2px/);
  clearAppearance(plugin); assert.equal(document.documentElement.style.getPropertyValue('--note-reader-highlight-color'), '');
  assert.equal(document.documentElement.style.getPropertyValue('--note-reader-note-border'), '');
});
test('closing a popout drops its document and styles without disabling the main window', t => {
  const docs = [new JSDOM('').window.document, new JSDOM('').window.document];
  t.after(() => docs.forEach(doc => doc.defaultView.close()));
  let live = docs;
  const plugin = { settings: {}, app: { workspace: { iterateAllLeaves: fn => live.forEach(doc => fn({ view: { containerEl: doc.body } })) } } };
  applyAppearance(plugin);
  live = [docs[0]]; applyAppearance(plugin);
  assert.deepEqual([...plugin.highlightDocuments], live);
  assert.equal(docs[1].documentElement.style.getPropertyValue('--note-reader-highlight-color'), '');
  assert.equal(docs[0].documentElement.style.getPropertyValue('--note-reader-highlight-color'), '#e5b83d');
  clearAppearance(plugin);
});
