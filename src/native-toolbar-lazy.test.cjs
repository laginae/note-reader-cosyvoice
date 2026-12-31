'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { readFileSync } = require('node:fs');

function fixture(t, type = 'markdown', managed = true) {
  const dom = new JSDOM('<main><article></article></main>');
  const doc = dom.window.document;
  const calls = { text: 0, cache: 0, html: 0, toggles: [], reads: [] };
  const text = '# Island\n\nA walk.\n\n# Hill\n\nThe view.';
  const view = { file: { path: type === 'markdown' ? 'example.md' : 'example.html' },
    getViewType: () => type, contentEl: doc.querySelector('article'),
    editor: { getValue() { calls.text++; return text; } } };
  const plugin = {
    settings: {}, readerState: {},
    app: { workspace: { getLeavesOfType: name => name === type ? [{ view }] : [] },
      metadataCache: { getFileCache() {
        calls.cache++;
        return { headings: ['Island', 'Hill'].map(heading => {
          const offset = text.indexOf('# ' + heading);
          return { heading, level: 1, position: { start: { offset }, end: { offset: offset + heading.length + 2 } } };
        }) };
      } } },
    runUserAction: (_, fn) => fn(), startReading: value => calls.reads.push(value),
  };
  if (managed) plugin.miniOutline = { toggle: target => calls.toggles.push(target) };
  const loaded = { exports: {} };
  new Function('require', 'module', readFileSync(require.resolve('./native-toolbar'), 'utf8'))(name => {
    if (name === 'obsidian') return { setIcon() {}, Notice: class {} };
    if (name === './html-text') return { getHtmlReaderDocument() { calls.html++; return doc; } };
    return require(name);
  }, loaded);
  const manager = new loaded.exports.NativeToolbarManager(plugin);
  t.after(() => { manager.destroy(); dom.window.close(); });
  manager.sync();
  manager.toggle(view);
  return { view, plugin, manager, calls, toolbar: manager.toolbars.get(view) };
}

for (const type of ['markdown', 'html-view']) {
  test(type + ': a managed toolbar never parses the hidden outline on mount, edits, metadata changes or file switches', t => {
    const { manager, toolbar, view, calls } = fixture(t, type);
    for (let i = 0; i < 10; i++) {
      manager.invalidate(view.editor);
      manager.changed(view.file);
      manager.sync();
    }
    toolbar.selection = { text: 'Old example' };
    view.file = { path: 'new-' + view.file.path };
    manager.sync();
    assert.equal(toolbar.selection, null);
    assert.equal(toolbar.outlinePath, view.file.path);
    assert.equal(toolbar.heading.options.length, 0);
    assert.equal(toolbar.outline.hidden, true);
    toolbar.outlineButton.click();
    assert.deepEqual(calls.toggles, [view]);
    assert.equal(calls.text + calls.cache + calls.html, 0);
  });
}

test('managed playback status uses the verified heading of the playing part without reading the editor', t => {
  const { toolbar, plugin, view, calls } = fixture(t);
  plugin.activeSession = {
    sourceLabel: 'Trip', currentChunkIndex: 0, currentPartIndex: 0,
    chunks: ['Island Hill'], audioParts: { 0: ['Island', 'Hill'] },
    markdownSource: { filePath: view.file.path, partialMapping: true, ranges: [{ start: 0, end: 10 }],
      blocks: [{ kind: 'heading', text: '# Island', start: 0, verified: true },
        { kind: 'heading', text: '# Hill', start: 6, verified: true },
        { kind: 'heading', text: '# Unknown', start: 6, verified: false }] },
  };
  toolbar.render();
  assert.match(toolbar.status.textContent, /Island/);
  plugin.activeSession.currentPartIndex = 1;
  toolbar.render();
  assert.match(toolbar.status.textContent, /Hill/);
  assert.doesNotMatch(toolbar.status.textContent, /Island|Unknown/);
  assert.equal(calls.text + calls.cache, 0);
});

test('without a mini outline manager, legacy section selection and reading remain available', async t => {
  const { toolbar, calls } = fixture(t, 'markdown', false);
  assert.equal(toolbar.heading.options.length, 3);
  toolbar.outlineButton.click();
  assert.equal(toolbar.outline.hidden, false);
  toolbar.heading.value = '0';
  await toolbar.readHeading(false);
  assert.deepEqual(calls.reads, ['# Island\n\nA walk.\n\n']);
});
