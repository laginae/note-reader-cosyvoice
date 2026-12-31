const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { installReadingRefresh } = require('./reading-refresh');

const settle = () => new Promise(resolve => setTimeout(resolve, 340));
function fixture(t) {
  const main = new JSDOM('', { pretendToBeVisual: true }), pop = new JSDOM('', { pretendToBeVisual: true });
  const handlers = {}, calls = [], docs = [main.window.document, pop.window.document];
  const workspace = { on: (event, fn) => { handlers[event] = fn; }, onLayoutReady: fn => fn(),
    iterateAllLeaves: fn => docs.forEach(doc => fn({ view: { containerEl: doc.body } })) };
  let dispose;
  const plugin = { app: { workspace }, settings: {}, registerEvent() {}, register(fn) { dispose = fn; },
    noteHighlights: { resetFollowing() { calls.push('measure'); }, update() { calls.push('draw'); } },
    pdfHighlights: { update() { calls.push('pdf'); } } };
  installReadingRefresh(plugin);
  t.after(() => { dispose(); main.window.close(); pop.window.close(); });
  return { plugin, calls, handlers, docs, pop, dispose };
}

test('activation bursts remeasure only the current source and do not clear a browse pause', async t => {
  const { plugin, handlers, calls } = fixture(t);
  plugin.activeSession = { sourceKind: 'markdown', followPaused: true };
  handlers['file-open'](); handlers['active-leaf-change'](); handlers['layout-change']();
  await settle();
  assert.deepEqual(calls, ['measure', 'draw', 'measure', 'draw']);
  assert.equal(plugin.activeSession.followPaused, true);
  handlers['active-leaf-change']();
  plugin.activeSession = { sourceKind: 'pdf' };
  await settle(); assert.equal(calls.length, 4);
});

test('WebViewer remeasures the HTML highlight controller without resuming follow', async t => {
  const { plugin, handlers, calls } = fixture(t);
  plugin.activeSession = { sourceKind: 'web', followPaused: true };
  plugin.htmlHighlights = { resetFollowing() { calls.push('measure'); }, update() { calls.push('web'); } };
  handlers['layout-change']();
  await settle();
  assert.deepEqual(calls, ['measure', 'web', 'measure', 'web']);
  assert.equal(plugin.activeSession.followPaused, true);
});

test('popout focus and visibility refresh a paused source; closed windows and unload cancel callbacks', async t => {
  const { plugin, handlers, calls, docs, pop, dispose } = fixture(t);
  plugin.activeSession = { sourceKind: 'pdf' };
  const focus = () => pop.window.dispatchEvent(new pop.window.Event('focus'));
  focus(); pop.window.document.dispatchEvent(new pop.window.Event('visibilitychange'));
  await settle(); assert.deepEqual(calls, ['pdf', 'pdf']);
  plugin.lastMarkdownView = { containerEl: pop.window.document.body };
  plugin.documentReturnLeaf = { view: plugin.lastMarkdownView };
  plugin.lastWebPageView = { containerEl: docs[0].body };
  docs.pop(); handlers['window-close']({}, pop.window);
  assert.equal(plugin.highlightDocuments.has(pop.window.document), false);
  assert.equal(plugin.lastMarkdownView, null);
  assert.equal(plugin.documentReturnLeaf, null);
  assert.ok(plugin.lastWebPageView);
  await settle(); calls.length = 0;
  focus(); await settle(); assert.equal(calls.length, 0);
  handlers['file-open'](); dispose(); await settle(); assert.equal(calls.length, 0);
});
