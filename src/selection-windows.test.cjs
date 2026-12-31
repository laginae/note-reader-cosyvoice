'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { JSDOM } = require('jsdom');
const { installSelectionWindows } = require('./selection-windows');

// Exercise the source methods without starting a plugin or loading a vault.
const load = Module._load;
let Plugin;
try {
  const obsidian = { Plugin: class {}, Modal: class {}, Notice: class {}, ItemView: class {}, PluginSettingTab: class {} };
  Module._load = function (name, ...args) {
    return name === 'obsidian' ? obsidian : load.call(this, name, ...args);
  };
  Plugin = require('./main.js').default;
} finally { Module._load = load; }

function fixture(t) {
  const plugin = Object.create(Plugin.prototype), events = {}, cleanup = [], leaves = [];
  const file = { path: 'example.pdf', extension: 'pdf', stat: { mtime: 1 } };
  function pane(word) {
    const { window } = new JSDOM('<article><div class="page" data-page-number="2"><span>' + word
      + '</span></div></article><main>Reader ' + word + '</main><aside>Outside</aside>', { pretendToBeVisual: true });
    const doc = window.document;
    const pdf = { file, containerEl: doc.querySelector('article'), getViewType: () => 'pdf' };
    const web = { mode: 'reader', readerView: doc.querySelector('main'), getViewType: () => 'webviewer' };
    const dispatch = name => doc.dispatchEvent(new window.Event(name));
    function select(selector, end) {
      const range = doc.createRange();
      range.selectNodeContents(doc.querySelector(selector));
      if (end) range.setEndAfter(doc.querySelector(end));
      doc.getSelection().removeAllRanges();
      doc.getSelection().addRange(range);
      dispatch('selectionchange');
    }
    return { doc, window, pdf, web, select, dispatch };
  }
  const main = pane('First'), pop = pane('Second');
  leaves.push({ view: main.pdf }, { view: main.web }, { view: pop.pdf }, { view: pop.web });
  const workspace = {
    activeLeaf: leaves[0], iterateAllLeaves: fn => leaves.forEach(fn),
    getLeavesOfType: type => leaves.filter(leaf => leaf.view.getViewType() === type),
    on: (event, fn) => { events[event] = fn; }, onLayoutReady: fn => { events.ready = fn; },
  };
  plugin.app = { workspace };
  plugin.register = fn => cleanup.push(fn);
  plugin.registerEvent = () => {};
  plugin.syncCurrentAudioState = () => { plugin.synced = (plugin.synced || 0) + 1; };
  installSelectionWindows(plugin, main.doc);
  const unload = () => cleanup.splice(0).forEach(fn => fn());
  t.after(() => { unload(); main.window.close(); pop.window.close(); });
  return { main, pop, plugin, workspace, events, unload, file };
}

test('PDF capture follows the selecting document, even before the active leaf switches', t => {
  const { main, pop, plugin, workspace, file } = fixture(t);
  main.select('span');
  assert.equal(plugin.lastPdfSelection.selectedText, 'First');
  pop.select('span');
  assert.equal(plugin.lastPdfSelection.selectedText, 'Second');
  workspace.activeLeaf = { view: { containerEl: main.doc.querySelector('aside') } };
  assert.equal(plugin.getPdfSelectionForFile(file).selectedText, 'Second');
  workspace.activeLeaf = { view: pop.pdf };
  assert.equal(plugin.getPdfSelectionForFile(file).selectedText, 'Second');
  main.select('aside');
  assert.equal(plugin.lastPdfSelection.selectedText, 'Second');
  assert.equal(plugin.capturePdfSelection(main.doc), null);
  workspace.activeLeaf = { view: main.pdf };
  assert.equal(plugin.getPdfSelectionForFile(file), null);
  main.select('span', 'aside');
  assert.equal(plugin.capturePdfSelection(main.doc), null);
});

test('reader ranges are document-local and unrelated selections do not replace them', t => {
  const { main, pop, plugin, workspace, events } = fixture(t);
  workspace.activeLeaf = { view: main.web };
  main.select('main');
  const original = plugin.webReaderRange;
  assert.equal(original.view, main.web);
  pop.select('main', 'aside');
  assert.equal(plugin.webReaderRange, original);
  pop.select('main');
  assert.equal(plugin.webReaderRange.view, pop.web);
  assert.equal(plugin.webReaderRange.range.toString(), 'Reader Second');
  assert.equal(workspace.activeLeaf.view, main.web);
  pop.doc.getSelection().removeAllRanges();
  pop.dispatch('selectionchange');
  assert.equal(plugin.webReaderRange.range.toString(), 'Reader Second');
  events['window-close'](null, pop.window);
  assert.equal(plugin.webReaderRange, null);
  plugin.captureWebReaderRange();
  assert.equal(plugin.webReaderRange.view, main.web);
});

test('visibility and selection listeners deduplicate, release on close and never return after unload', t => {
  const { main, pop, plugin, events, unload } = fixture(t);
  events.ready();
  events['window-open'](null, pop.window);
  events['layout-change']();
  pop.dispatch('visibilitychange');
  assert.equal(plugin.synced, 1);
  Object.defineProperty(main.doc, 'visibilityState', { value: 'hidden', configurable: true });
  main.dispatch('visibilitychange');
  assert.equal(plugin.synced, 1);
  pop.select('span');
  events['window-close'](null, pop.window);
  events['layout-change']();
  pop.dispatch('visibilitychange');
  pop.select('span');
  assert.equal(plugin.synced, 1);
  assert.equal(plugin.lastPdfSelection, null);
  assert.equal(plugin.lastPdfSelectionDocument, null);
  main.select('span');
  assert.equal(plugin.lastPdfSelection.selectedText, 'First');
  unload();
  events.ready();
  events['layout-change']();
  events['window-open'](null, main.window);
  main.select('span');
  assert.equal(plugin.lastPdfSelection, null);
});
