const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

let narratorStarts = 0, openedModal, markdownHandler;
const moduleObject = { exports: {} };
const obsidian = {
  ItemView: class { constructor(leaf) { this.contentEl = leaf.root; this.icon = 'document'; } },
  Modal: class { constructor() {} open() { openedModal = this; } },
  Setting: class {}, Notice: class {}, setIcon: (node, name) => { node.dataset.icon = name; },
  Component: class { load() {} unload() { this.unloaded = true; } },
  MarkdownRenderer: { render: async (...args) => markdownHandler(...args) },
};
new Function('require', 'module', 'exports', fs.readFileSync(path.join(__dirname, 'accessible-reader.js'), 'utf8'))(
  name => name === 'obsidian' ? obsidian : name === 'os' ? { platform: () => 'win32' }
    : name === './system-tts' ? { startSystemNarrator: async () => { narratorStarts++; } } : require(name),
  moduleObject, moduleObject.exports);
const { AccessibleReaderView } = moduleObject.exports;

function fixture(chunks = ['First sentence. Second sentence.'], build = true) {
  const dom = new JSDOM('<main></main>');
  const plugin = {
    settings: { settingsLanguage: 'english', readingHighlight: 'sentence', readingFollow: false },
    documentModel: { label: 'Public sample', chunks, speechSessionId: 1 },
    activeSession: { id: 1 }, highlight: { index: 0, sentence: null },
    getCurrentReadingHighlight() { return this.highlight; },
    registerDocumentView(view) { view.render(); }, unregisterDocumentView() {},
    saveSettings: async () => {}, runUserAction: async (_label, action) => action(),
    activateControlView: async () => {}, activateDocumentView: async () => {}, toggleDocumentView: async () => {}, readDocumentFrom: async () => {}, app: {},
  };
  const view = new AccessibleReaderView({ root: dom.window.document.querySelector('main') }, plugin);
  if (build) { view.build(); view.render(); }
  return { dom, plugin, view };
}

test('full text is real accessible DOM, including offscreen paragraphs; raw HTML never executes', () => {
  const text = '<script>window.stolen=true</script><img src="https://example.invalid/private"> Plain text.';
  const { dom, view } = fixture([text, ...Array.from({ length: 29 }, (_, i) => `Public paragraph ${i + 2}.`)]);
  assert.equal(view.body.getAttribute('role'), 'document');
  assert.equal(view.body.querySelectorAll('p').length, 30);
  assert.equal(view.nodes[0].paragraph.textContent, text);
  assert.equal(view.body.querySelector('script,img,iframe'), null);
  assert.match(view.body.textContent, /Public paragraph 30/);
  assert.equal(dom.window.stolen, undefined);
});

test('moving a reader rebinds selection once, drops old ranges and releases both documents on close', async t => {
  const { dom, view, plugin } = fixture(['Sample text.'], false);
  const pop = new JSDOM('<main></main>');
  t.after(() => { dom.window.close(); pop.window.close(); });
  const mainDoc = dom.window.document, popDoc = pop.window.document;
  let layout;
  plugin.app.workspace = {
    on(name, fn) { assert.equal(name, 'layout-change'); layout = fn; return fn; },
    offref(ref) { assert.equal(ref, layout); layout = null; },
  };
  await view.onOpen();
  const change = doc => doc.dispatchEvent(new doc.defaultView.Event('selectionchange'));
  const select = doc => {
    const range = doc.createRange();
    range.selectNodeContents(view.nodes[0].paragraph);
    doc.getSelection().addRange(range);
    change(doc);
  };
  let calls = 0;
  const capture = view.captureSelection.bind(view);
  view.captureSelection = () => { calls++; capture(); };
  select(mainDoc);
  assert.equal(view.selectionRange.toString(), 'Sample text.');
  popDoc.body.append(view.contentEl);
  layout(); layout(); view.render();
  assert.equal(view.selectionRange, null);
  change(mainDoc); assert.equal(calls, 1);
  select(popDoc); assert.equal(calls, 2);
  assert.equal(view.selectionRange.toString(), 'Sample text.');
  mainDoc.body.append(view.contentEl);
  view.render(); change(popDoc); change(mainDoc);
  assert.equal(calls, 3);
  popDoc.body.append(view.contentEl); // Close before the next layout notification.
  await view.onClose();
  assert.equal(layout, null);
  change(mainDoc); change(popDoc);
  assert.equal(calls, 3);
  assert.equal(view.selectionDocument, null);
});

test('focus reading replays a repeated sentence without disturbing DOM, selection or other panes', async () => {
  const {view,dom,plugin}=fixture(['Go. Go.']);
  const win=dom.window;
  win.CSS.highlights = new Map(); win.Highlight = class extends Set {};
  const el=view.nodes[0].paragraph;
  plugin.settings.readingHighlight='dual';
  plugin.highlight={index:0,sentence:{start:4,end:7},word:{start:4,end:6}};
  view.render();
  const word=()=>[...(win.CSS.highlights.get('cozycat-word') || [])][0];
  assert.equal(word().toString(),'Go');
  assert.equal(word().startContainer.parentElement,view.nodes[0].spans[1].span);
  assert.equal(win.CSS.highlights.get('cozycat-sentence').size,1);
  view.updateWord({...plugin.highlight,word:null});
  assert.equal(word(),undefined);
  view.updateWord(plugin.highlight);
  assert.equal(word().toString(),'Go');
  assert.equal(view.nodes[0].paragraph,el);
  await view.onClose();assert.equal(win.CSS.highlights.size,0);
});

test('progress, pause and sentence highlighting preserve paragraph identity, selection and focus', () => {
  const { dom, view, plugin } = fixture();
  const paragraph = view.nodes[0].paragraph;
  paragraph.focus();
  const selection = dom.window.getSelection(), range = dom.window.document.createRange();
  range.selectNodeContents(view.nodes[0].spans[0].span); selection.addRange(range);
  const selected = selection.toString();
  plugin.highlight.sentence = { start: 16, end: 32 };
  view.render(); view.render();
  assert.equal(view.nodes[0].paragraph, paragraph);
  assert.equal(dom.window.document.activeElement, paragraph);
  assert.equal(selection.toString(), selected);
  assert.match(view.body.querySelector('.is-current-sentence').textContent, /Second sentence/);
  assert.equal(view.body.querySelector('.is-current-segment'), null);
  plugin.highlight.sentence = null; view.render();
  assert.equal(view.body.querySelector('.is-current-sentence'), null);
  assert.equal(view.body.querySelector('.is-current-segment'), paragraph);
  plugin.settings.readingHighlight = 'off'; view.render();
  assert.equal(view.body.querySelector('.is-current-segment,.is-current-sentence'), null);
});

test('progressive PDF appends without replacing prior paragraphs; language changes do not rebuild text', () => {
  const { view, plugin } = fixture(['Paragraph one.']);
  const first = view.nodes[0].paragraph;
  plugin.documentModel.chunks.push('Paragraph two.'); view.render();
  assert.equal(view.nodes[0].paragraph, first); assert.equal(view.nodes.length, 2);
  plugin.settings.settingsLanguage = 'chinese'; view.render();
  assert.equal(view.readButton.getAttribute('aria-label'), '从选中位置朗读');
  assert.equal(view.readButton.hasAttribute('title'), false);
  assert.equal(view.highlightSelect.options[2].textContent, '句子（如支持）');
  assert.equal(view.nodes[0].paragraph, first);
});

test('follow is off by default, does not steal focus, and suspends on manual scrolling', () => {
  const { dom, view, plugin } = fixture(['Paragraph one.', 'Paragraph two.']);
  let scrolls = 0;
  const first = view.nodes[0].paragraph, second = view.nodes[1].paragraph;
  second.scrollIntoView = () => { scrolls++; };
  second.getBoundingClientRect = () => ({ top: 900, bottom: 920 });
  view.scroller.getBoundingClientRect = () => ({ top: 0, bottom: 400 });
  first.focus(); plugin.highlight = { index: 1, sentence: null }; view.render();
  assert.equal(scrolls, 0);
  plugin.settings.readingFollow = true; view.lastHighlight = ''; view.render();
  assert.equal(scrolls, 1); assert.equal(dom.window.document.activeElement, first);
  view.scroller.dispatchEvent(new dom.window.Event('wheel')); view.lastHighlight = ''; view.render();
  assert.equal(scrolls, 1); assert.equal(view.followInput.checked, false);
});

test('Narrator requires explicit confirmation, complete text and stopped plugin playback', async () => {
  const { view, plugin } = fixture(); narratorStarts = 0; openedModal = null;
  await view.startNarrator(); assert.equal(openedModal, null);
  plugin.activeSession = null;
  plugin.documentModel.partial = true; view.render();
  await view.startNarrator(); assert.equal(openedModal, null);
  plugin.documentModel.partial = false; view.render();
  await view.startNarrator(); assert.ok(openedModal); assert.equal(narratorStarts, 0);
  await openedModal.start(); assert.equal(narratorStarts, 1);
  assert.equal(view.body.ownerDocument.activeElement, view.nodes[0].paragraph);
});

test('large document rendering yields in batches and stops when the view closes', async () => {
  const { view, plugin } = fixture(Array.from({ length: 450 }, (_, i) => `Public sentence ${i}.`));
  assert.equal(view.nodes.length, 200); assert.equal(view.narratorButton.disabled, true);
  const deadline = Date.now() + 2000;
  while (view.nodes.length < 450 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(view.nodes.length, 450);
  plugin.activeSession = null; view.render(); assert.equal(view.narratorButton.disabled, false);
  await view.onClose(); assert.equal(view.nodes.length, 0); assert.equal(view.contentEl.textContent, '');
});

test('native Markdown preserves headings, lists and tables; audio updates keep selectable DOM', async () => {
  const { view, plugin, dom } = fixture(['Title First sentence. Second sentence. One Two']);
  const source = { displayText: '# Title\n\nFirst sentence. **Second sentence.**\n\n- One\n- Two',
    speech: 'TitleFirstsentence.Secondsentence.OneTwo', filePath: 'public.md', mappingValid: true,
    ranges: [{ start: 0, end: 44 }] };
  markdownHandler = async (_app, markdown, target, filePath) => {
    assert.equal(markdown, source.displayText); assert.equal(filePath, 'public.md');
    target.innerHTML = '<h1>Title</h1><p>First sentence. <strong>Second sentence.</strong></p><ul><li>One</li><li>Two</li></ul><table><tr><td>1</td><td>2</td></tr></table>';
  };
  plugin.documentModel.markdownSource = source;
  // New model starts one native render; modifying the same model must also be loadable.
  plugin.documentModel = { ...plugin.documentModel }; view.render();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(view.body.querySelector('h1,strong,ul,table'));
  const paragraph = view.body.querySelector('p'), selection = dom.window.getSelection(), range = dom.window.document.createRange();
  paragraph.focus(); range.selectNodeContents(paragraph); selection.addRange(range); const selected = selection.toString();
  plugin.documentModel = { ...plugin.documentModel, speechSessionId: 2 }; plugin.activeSession.id = 2;
  view.render(); view.render();
  assert.equal(view.body.querySelector('p'), paragraph); assert.equal(selection.toString(), selected);
  assert.equal(dom.window.document.activeElement, paragraph);
  assert.equal(view.getDisplayText(), 'Focus reading');
});

test('focus reading uses the timed sentence inside rendered Markdown and falls back without ranges', async t => {
  const text = 'First. Second.';
  const { view, plugin, dom } = fixture([text], false);
  t.after(() => dom.window.close());
  dom.window.CSS.highlights = new Map();
  dom.window.Highlight = class extends Set {};
  markdownHandler = async (_app, _markdown, target) => { target.innerHTML = '<p>First. <strong>Second.</strong></p>'; };
  plugin.documentModel.markdownSource = require('./markdown-source').buildMarkdownSource(text,[text],s=>s);
  plugin.highlight = { index: 0, sentence: { start: 7, end: 14 } };
  view.build(); view.render();
  await new Promise(resolve => setImmediate(resolve));
  const layers = dom.window.CSS.highlights;
  assert.equal([...layers.get('cozycat-sentence')][0].toString(), 'Second.');
  assert.equal(view.body.querySelector('.is-current-segment'), null);
  dom.window.Highlight = undefined;
  view.render();
  assert.equal(layers.size, 0);
  assert.ok(view.body.querySelector('.is-current-segment'));
});

test('a delayed old Markdown render writes only into its detached container', async () => {
  const { view, plugin } = fixture(['First.']); let finish;
  markdownHandler = async (_app, _markdown, target) => {
    await new Promise(resolve => { finish = resolve; }); target.innerHTML = '<p>Old text.</p>';
  };
  plugin.documentModel = { chunks: ['Old text.'], markdownSource: { displayText: 'Old text.', speech: 'Oldtext.', ranges: [], filePath: '', mappingValid: false } };
  view.render();
  plugin.documentModel = { chunks: ['New text.'] }; view.render();
  finish(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(view.body.textContent, 'New text.');
});

test('reading view has a localized exit action', async () => {
  const { view, plugin } = fixture(); let toggles = 0;
  plugin.toggleDocumentView = async () => { toggles++; };
  view.exitButton.click(); assert.equal(toggles, 1);
  plugin.settings.settingsLanguage = 'chinese'; view.render();
  assert.equal(view.exitButton.getAttribute('aria-label'), '退出专注朗读');
});

test('focused reader selection survives toolbar focus and is invalidated when its document changes', () => {
  const { dom, view, plugin } = fixture(['Repeat. Earlier.', 'Repeat. Later.']);
  const doc = dom.window.document, text = view.nodes[1].spans[0].span.firstChild;
  const range = doc.createRange(); range.setStart(text, 0); range.setEnd(text, 7);
  doc.getSelection().addRange(range); view.captureSelection();
  doc.getSelection().removeAllRanges(); view.readButton.focus();
  assert.equal(view.getSelectionContext().selectedText, 'Repeat.');
  assert.match(view.getSelectionContext().text.slice(view.getSelectionContext().startOffset), /^Repeat\. Later\./);
  plugin.documentModel = { chunks: ['Different document.'] }; view.render();
  assert.equal(view.getSelectionContext(), null);
});

test('moving focus reading to a popout window clears old WordPaint highlights and repaints in the new window', async t => {
  const { dom, view, plugin } = fixture(['Sample text.'], false);
  const pop = new JSDOM('<main></main>');
  t.after(() => { dom.window.close(); pop.window.close(); });
  for (const win of [dom.window, pop.window]) {
    win.CSS.highlights = new Map();
    win.Highlight = class extends Set {};
  }
  const layer = (win, name) => Array.from(win.CSS.highlights.get('cozycat-' + name) || [], String);
  let layout;
  plugin.app.workspace = {
    on(name, fn) { assert.equal(name, 'layout-change'); layout = fn; return fn; },
    offref(ref) { if (ref === layout) layout = null; },
  };
  plugin.settings.readingHighlight = 'dual';
  plugin.highlight = { index: 0, sentence: { start: 0, end: 12 }, word: { start: 0, end: 6 } };
  await view.onOpen();
  assert.deepEqual(layer(dom.window, 'word'), ['Sample']);
  assert.deepEqual(layer(dom.window, 'sentence'), ['Sample text.']);
  assert.equal(pop.window.CSS.highlights.size, 0);
  // Move into popout window; layout-change triggers syncSelectionDocument() which clears & repaints.
  pop.window.document.body.append(view.contentEl);
  layout();
  assert.equal(dom.window.CSS.highlights.size, 0);
  assert.deepEqual(layer(pop.window, 'word'), ['Sample']);
  assert.deepEqual(layer(pop.window, 'sentence'), ['Sample text.']);
  view.updateWord({ ...plugin.highlight, word: { start: 7, end: 11 } });
  assert.equal(dom.window.CSS.highlights.size, 0);
  assert.deepEqual(layer(pop.window, 'word'), ['text']);
  await view.onClose();
  assert.equal(pop.window.CSS.highlights.size, 0);
});

test('reading-refresh re-renders documentViews on layout changes without clearing manual scroll', async t => {
  const { installReadingRefresh } = require('./reading-refresh');
  const dom = new JSDOM('', { pretendToBeVisual: true });
  const handlers = {};
  let dispose, renders = 0;
  const view = { manualScroll: true, render() { renders++; } };
  const plugin = {
    app: { workspace: {
      on(event, fn) { handlers[event] = fn; },
      onLayoutReady: fn => fn(),
      iterateAllLeaves: fn => fn({ view: { containerEl: dom.window.document.body } }),
    } },
    settings: {},
    activeSession: { id: 1, sourceKind: 'document' },
    documentViews: new Set([view]),
    registerEvent() {},
    register(fn) { dispose = fn; },
  };
  t.after(() => { dispose(); dom.window.close(); });
  installReadingRefresh(plugin);
  handlers['layout-change']();
  await new Promise(resolve => setTimeout(resolve, 340));
  assert.equal(renders, 2);
  assert.equal(view.manualScroll, true);
});
