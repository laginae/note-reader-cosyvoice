const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { buildMarkdownSource } = require('./markdown-source');

function fixture(options = {}) {
  const dom = new JSDOM(`<div class="markdown-preview-view">${options.html || '<p>Second paragraph.</p>'}</div>`);
  const element = dom.window.document.querySelector('.markdown-preview-view').firstElementChild, infoField = {}, clean = options.clean || (text => text.trim());
  const text = options.text || 'First paragraph.\n\nSecond paragraph.';
  const chunks = options.chunks || ['First paragraph.', 'Second paragraph.'];
  const source = buildMarkdownSource(text, chunks, clean, { filePath: 'public.md' });
  const notices = [], scrolls = [];
  const plugin = { settings: { readingHighlight: 'sentence', readingFollow: false },
    activeSession: { id: 1, sourceKind: 'markdown', filePath: 'public.md', markdownSource: source, chunks },
    getCurrentReadingHighlight: () => ({ index: 1, sentence: null }),
    registerEditorExtension(extension) { this.extension = extension; },
    registerMarkdownPostProcessor(processor) { this.processor = processor; },
    app: { workspace: { getLeavesOfType: () => [] } },
  };
  const loaded = { exports: {} };
  const obsidian = { editorInfoField: infoField, Notice: class { constructor(message) { notices.push(message); } }, MarkdownRenderChild: class {
    constructor(node) { this.containerEl = node; } registerDomEvent(node, event, handler) { node.addEventListener(event, handler); }
  } };
  const state = { EditorSelection: { range: (from, to) => ({ from, to }) }, StateEffect: { define() {
    const type = { of: value => ({ value, is: other => other === type }) }; return type;
  } } };
  const view = { ViewPlugin: { fromClass: (Class, spec) => ({ Class, spec }) },
    Decoration: { none: [], set: ranges => ranges, mark: options => ({ range: (from, to) => ({ from, to, class: options.class }) }),
      line: options => ({ range: from => ({ from, class: options.class }) }) },
    EditorView: { scrollIntoView(position) { scrolls.push(position); return { is: () => false }; } },
  };
  new Function('require', 'module', 'exports', fs.readFileSync(`${__dirname}/note-highlights.js`, 'utf8'))(
    name => name === 'obsidian' ? obsidian : name === '@codemirror/state' ? state : name === '@codemirror/view' ? view : require(name), loaded, loaded.exports);
  const controller = loaded.exports.installNoteHighlights(plugin);
  let child, sectionText = text;
  const context = { sourcePath: 'public.md', getSectionInfo: () => ({ text: sectionText, lineStart: options.lineStart ?? 2, lineEnd: options.lineEnd ?? 2 }),
    addChild(value) { child = value; child.onload(); } };
  plugin.processor(element, context);
  const selection = { anchor: 3, head: 8 }, stateObject = { selection, doc: documentText(text),
    field: () => ({ file: { path: 'public.md' } }) };
  let editor;
  const editorView = { state: stateObject, dispatch(transaction) {
    assert.equal(transaction.selection, undefined); assert.equal(transaction.changes, undefined);
    editor?.update({ docChanged: false, transactions: [{ effects: transaction.effects }] });
  } };
  editor = new plugin.extension.Class(editorView);
  return { plugin, controller, element, child, editor, editorView, selection, notices, scrolls, source, context, dom,
    setSectionText: value => { sectionText = value; } };
}

function documentText(text) {
  return { length: text.length, toString: () => text, lineAt(position) {
    const from = text.lastIndexOf('\n', position - 1) + 1;
    const end = text.indexOf('\n', position);
    return { from, to: end < 0 ? text.length : end };
  } };
}

test('word and dual modes project the second occurrence through emphasis without changing selection or scrolling per word', () => {
  const f=fixture({text:'Go **go**. Go go.',chunks:['Go go. Go go.'],lineStart:0,lineEnd:0,
    html:'<p>Go <strong>go</strong>. Go go.</p>',clean:t=>t.replaceAll('*','')});
  const {plugin,controller,editor,editorView,selection}=f;
  const h={index:0,sentence:{start:7,end:13},word:{start:7,end:9}};
  plugin.getCurrentReadingHighlight=()=>h;
  plugin.settings.readingHighlight='dual';
  plugin.settings.readingFollow=true;
  editorView.scrollDOM={getBoundingClientRect:()=>({top:0,bottom:120})};
  editorView.coordsAtPos=()=>({top:210,bottom:235});
  controller.update();
  assert.equal(f.scrolls.length,1);
  const get=()=>editor.decorations.find(d=>d.class==='note-reader-current-word');
  assert.deepEqual([get().from,get().to],[11,13]);
  assert.ok(editor.decorations.some(d=>d.class==='note-reader-note-sentence'&&d.from===11));
  const key=editor.followKey;
  h.word={start:10,end:12}; controller.updateWord(h);
  assert.equal(editor.followKey,key);
  assert.equal(f.scrolls.length,1);
  assert.deepEqual([get().from,get().to],[14,16]);
  plugin.settings.readingHighlight='word';controller.update();
  assert.equal(editor.decorations.length,1);assert.ok(get());
  h.word=null;controller.update();
  assert.equal(get(),undefined);
  assert.equal(editor.decorations[0].class,'note-reader-note-sentence');
  assert.equal(editorView.state.selection,selection);
  controller.dispose();
});

test('preview paints only a verified range, including nested nodes, with per-pane cleanup', () => {
  const f=fixture({html:'<p>Second <b>paragraph</b>.</p>'});
  const win=f.dom.window;
  win.CSS.highlights=new Map(); win.Highlight=class extends Set {};
  const layer=name=>Array.from(win.CSS.highlights.get('cozycat-'+name)||[],String);
  f.plugin.settings.readingHighlight='dual';
  const h={index:1,sentence:{start:0,end:17},word:{start:0,end:6}};
  f.plugin.getCurrentReadingHighlight=()=>h;
  f.controller.update();
  assert.deepEqual(layer('word'),['Second']);
  assert.deepEqual(layer('sentence'),['Second paragraph.']);
  h.word={start:7,end:16};f.controller.updateWord(h);
  assert.deepEqual(layer('word'),['paragraph']);
  assert.equal(f.element.classList.contains('note-reader-note-segment'),false);
  f.setSectionText('Edited');f.controller.update();
  assert.equal(win.CSS.highlights.size,0);
  f.controller.dispose();
});

test('Mandarin citation labels and natural bracket pauses do not invalidate the rest of a Markdown block',t=>{
  const {sanitizeTextForSpeech}=require('@laginae/note-reader-core/text-cleaning');
  const clean=value=>sanitizeTextForSpeech(value,{academicCitations:true,proseBrackets:'natural',readingProfile:'everyday'});
  const raw='城市公园（东门）开放时间见指南[7]，PDF 版请在阅读区领取[2]。下周还有新的活动[3]。';
  const spoken=clean(raw), boundary=spoken.indexOf('下周');
  const f=fixture({text:raw,clean,chunks:[spoken],lineStart:0,lineEnd:0,html:'<p>'+raw+'</p>'});
  t.after(()=>{ f.controller.dispose(); f.dom.window.close(); });
  const win=f.dom.window;
  win.CSS.highlights=new Map();win.Highlight=class extends Set {};
  const h={index:0,sentence:{start:0,end:boundary}};
  f.plugin.getCurrentReadingHighlight=()=>h;
  f.plugin.settings.readingHighlight='dual';
  f.plugin.activeSession.audioParts={0:[spoken.slice(0,boundary),spoken.slice(boundary)]};
  f.controller.update();
  const check=(word,visible=true)=>{
    const start=spoken.indexOf(word,h.sentence.start);
    assert.ok(start>=0);
    h.word={start,end:start+word.length};
    f.controller.updateWord(h);
    const mark=f.editor.decorations.find(d=>d.class==='note-reader-current-word');
    assert.equal(!!mark,visible);
    if (visible) assert.equal(raw.slice(mark.from,mark.to),word);
    assert.deepEqual(Array.from(win.CSS.highlights.get('cozycat-word')||[],String),visible?[word]:[]);
  };
  check('东门');check('文献',false);check('阅读区');
  f.plugin.activeSession.currentPartIndex=1;
  h.sentence={start:boundary,end:spoken.length};check('活动');
  h.word=null;f.controller.updateWord(h);
  assert.ok(f.editor.decorations.some(r=>r.class==='note-reader-note-sentence'));
  assert.equal(f.element.textContent,raw);
});

test('projected Markdown offsets distinguish repeated sentences and reject unverifiable changes',()=>{
  const {alignMarkdownSentence}=require('./markdown-cues');
  const raw='参观指南[4]。参观指南[4]。', text='参观指南文献4。参观指南文献4。';
  const block={from:30,text:raw,speech:text};
  const start=text.lastIndexOf('参观');
  const aligned=alignMarkdownSentence(text,{start,end:text.length},block,0);
  assert.equal(aligned.wordRange({start,end:start+2}).from,30+raw.lastIndexOf('参观'));
  for(const bad of [raw.replace('[4]','[5]'),raw.replace('指南','介绍'),'%%注释%%'+raw,'<!-- hidden -->'+raw,'$x$'+raw]){
    assert.equal(alignMarkdownSentence(text,{start,end:text.length},{...block,text:bad},0),null);
  }
});

test('original editor and reading pane mark the correct block without changing selection or content', () => {
  const { element, editor, editorView, selection, controller } = fixture();
  controller.update();
  assert.equal(element.classList.contains('note-reader-note-segment'), true);
  assert.equal(editor.decorations.length, 2);
  assert.equal(editor.decorations[1].class, 'note-reader-note-line');
  assert.equal(editor.decorations[0].from, 'First paragraph.\n\n'.length);
  assert.equal(editorView.state.selection, selection);
  assert.equal(element.textContent, 'Second paragraph.');
});

test('editing, switching files, stopping and disabling highlights clear source marks', () => {
  const { plugin, controller, element, editor, editorView, setSectionText } = fixture();
  editorView.state.doc = { toString: () => 'Edited text.' }; setSectionText('Edited text.');
  editor.update({ docChanged: true, transactions: [] }); controller.update();
  assert.equal(editor.decorations.length, 0); assert.equal(element.classList.contains('note-reader-note-segment'), false);
  editorView.state.doc = documentText(plugin.activeSession.markdownSource.text);
  editorView.state.field = () => ({ file: { path: 'another.md' } }); controller.update();
  assert.equal(editor.decorations.length, 0);
  plugin.activeSession = null; controller.update();
  assert.equal(editor.decorations.length, 0);
});

test('sentence marks require verified cues and an exact unambiguous source match', () => {
  const { plugin, controller, editor, element } = fixture();
  plugin.getCurrentReadingHighlight = () => ({ index: 1, sentence: { start: 0, end: 17 } }); controller.update();
  assert.equal(editor.decorations[0].class, 'note-reader-note-sentence');
  assert.equal(element.classList.contains('note-reader-note-segment'), true);
  plugin.settings.readingHighlight = 'off'; controller.update();
  assert.equal(editor.decorations.length, 0); assert.equal(element.classList.contains('note-reader-note-segment'), false);
});

test('closing a render child or unloading removes all temporary marks', () => {
  const { controller, child, element, editor } = fixture(); controller.update();
  child.onunload(); assert.equal(element.classList.contains('note-reader-note-segment'), false);
  controller.dispose(); assert.equal(editor.decorations.length, 0);
  controller.update(); assert.equal(element.classList.contains('note-reader-note-segment'), false);
});

test('Markdown marks survive repeated playback updates and backward/forward segment changes', () => {
  const { plugin, controller, element, editor, editorView, selection } = fixture();
  let index = 1; plugin.getCurrentReadingHighlight = () => ({ index, sentence: null });
  for (const next of [1, 1, 0, 0, 1, 0, 1, 1]) {
    index = next; controller.update();
    assert.equal(element.classList.contains('note-reader-note-segment'), index === 1);
    assert.equal(editor.decorations[0].from, index === 1 ? 'First paragraph.\n\n'.length : 0);
    assert.equal(editorView.state.selection, selection);
  }
  element.classList.remove('note-reader-note-segment'); controller.update();
  assert.ok(element.classList.contains('note-reader-note-segment'));
  controller.dispose();
});

test('audio parts advance within one logical segment without whole-line tinting for a partial sentence', () => {
  const text = 'First public sentence. Second public sentence.';
  const f = fixture({ text, chunks: [text], html: `<p>${text}</p>`, lineStart: 0, lineEnd: 0 });
  f.plugin.activeSession.audioParts = { 0: ['First public sentence.', 'Second public sentence.'] };
  f.plugin.getCurrentReadingHighlight = () => ({ index: 0 });
  f.controller.update();
  assert.equal(f.editor.decorations.length, 1);
  assert.equal(f.editor.decorations[0].to, 'First public sentence.'.length);
  f.plugin.activeSession.currentPartIndex = 1; f.controller.update();
  assert.equal(f.editor.decorations[0].from, text.indexOf('Second'));
  assert.equal(f.editor.decorations[0].to, text.length);
  assert.equal(f.editorView.state.selection, f.selection);
  f.controller.dispose(); f.dom.window.close();
});

test('reading mode marks individual repeated list items, preserves checkbox state and clears old marks', () => {
  const text = '- [x] Public task.\n- Repeated item.\n- Repeated item.';
  const clean = t => t.replace(/^[-*+] (?:\[[ x]\] )?/gm, '').trim();
  const spoken = clean(text), chunks = ['Public task.', 'Repeated item.', 'Repeated item.'];
  const f = fixture({ text, chunks: [spoken], clean, lineStart: 0, lineEnd: 2,
    html: '<ul><li><input type="checkbox" checked>Public task.</li><li>Repeated item.</li><li>Repeated item.</li></ul>' });
  const before = f.element.textContent;
  f.plugin.activeSession.audioParts = { 0: chunks };
  f.plugin.getCurrentReadingHighlight = () => ({ index: 0 });
  for (let i = 0; i < 3; i++) {
    f.plugin.activeSession.currentPartIndex = i; f.controller.update();
    assert.equal(f.element.classList.contains('note-reader-note-segment'), false);
    const items = [...f.element.querySelectorAll('li')];
    assert.deepEqual(items.map(n => n.classList.contains('note-reader-note-segment')), items.map((_, j) => i === j));
  }
  assert.equal(f.element.textContent, before);
  assert.equal(f.element.querySelector('input').checked, true);
  f.element.querySelectorAll('li')[2].textContent = 'Changed rendered item.';
  f.controller.update();
  assert.equal(f.element.querySelectorAll('.note-reader-note-segment').length, 0);
  f.controller.dispose(); assert.equal(f.element.querySelectorAll('.note-reader-note-segment').length, 0);
  f.dom.window.close();
});

test('source edits notify once per session and repeated updates reuse editor document text', () => {
  const f = fixture();
  let reads = 0;
  const text = f.source.text;
  f.editorView.state.doc = { ...documentText(text), toString: () => { reads++; return text; } };
  for (let i = 0; i < 20; i++) f.controller.update();
  assert.equal(reads, 1); assert.equal(f.notices.length, 0);
  f.editorView.state.doc = documentText('Edited public note.'); f.setSectionText('Edited public note.');
  f.editor.update({ docChanged: true, transactions: [] });
  for (let i = 0; i < 20; i++) f.controller.update();
  assert.equal(f.notices.length, 1);
  assert.equal(f.editor.decorations.length, 0);
  f.controller.dispose(); f.dom.window.close();
});

test('editor following does not scroll a visible target or override manual scrolling', () => {
  const f = fixture();
  f.plugin.settings.readingFollow = true;
  f.editorView.scrollDOM = { getBoundingClientRect: () => ({ top: 0, bottom: 100 }) };
  f.editorView.coordsAtPos = () => ({ top: 20, bottom: 40 });
  f.controller.update(); assert.deepEqual(f.scrolls, []);
  f.plugin.getCurrentReadingHighlight = () => ({ index: 0 });
  f.editorView.coordsAtPos = () => ({ top: 200, bottom: 220 });
  f.controller.update(); assert.equal(f.scrolls.length, 1); assert.equal(f.scrolls[0].from, 0);
  f.plugin.extension.spec.eventHandlers.wheel.call(f.editor);
  assert.equal(f.plugin.activeSession.followPaused, true);
  f.plugin.getCurrentReadingHighlight = () => ({ index: 1 });
  f.controller.update(); assert.equal(f.scrolls.length, 1);
  const { followPaused, ...session } = f.plugin.activeSession;
  f.plugin.activeSession = { ...session, id: 2 };
  f.controller.update(); assert.equal(f.scrolls.length, 2);
  f.controller.dispose(); f.dom.window.close();
});

test('editor follows the end as well as the start, and aligns overlong ranges at their beginning', () => {
  const f = fixture(); f.plugin.settings.readingFollow = true;
  f.editorView.scrollDOM = { getBoundingClientRect: () => ({ top: 0, bottom: 200 }) };
  f.editorView.coordsAtPos = pos => pos < 25 ? { top: 140, bottom: 160 } : { top: 220, bottom: 240 };
  f.controller.update(); assert.equal(f.scrolls.length, 1);
  assert.deepEqual(f.scrolls[0], { from: 18, to: 35 });
  f.controller.update(); assert.equal(f.scrolls.length, 1);
  f.controller.resetFollowing();
  f.editorView.coordsAtPos = pos => pos < 25 ? { top: 140, bottom: 160 } : { top: 500, bottom: 520 };
  f.controller.update(); assert.equal(f.scrolls[1], 18);
  f.controller.resetFollowing();
  f.editorView.coordsAtPos = pos => pos < 25 ? { top: 140, bottom: 160 } : null;
  f.controller.update(); assert.equal(f.scrolls[2], 18);
  f.controller.dispose(); f.dom.window.close();
});

test('a hidden tab can follow an unrendered editor position once it is visible', t => {
  const f = fixture(); t.after(() => { f.controller.dispose(); f.dom.window.close(); });
  f.plugin.settings.readingFollow = true;
  let height = 0;
  f.editorView.scrollDOM = { getBoundingClientRect: () => ({ top: 0, bottom: height }) };
  f.editorView.coordsAtPos = () => null;
  f.controller.update();
  assert.deepEqual(f.scrolls, []);
  height = 480;
  f.controller.update(); f.controller.update();
  assert.deepEqual(f.scrolls, [18]);
  assert.equal(f.editorView.state.selection, f.selection);
  f.plugin.activeSession.followPaused = true;
  f.controller.resetFollowing(); f.controller.update();
  assert.deepEqual(f.scrolls, [18]);
});

test('recycling an editor before its file metadata arrives does not leave the old range cached', t => {
  const f = fixture(); t.after(() => { f.controller.dispose(); f.dom.window.close(); });
  f.controller.update();
  let path = 'other.md';
  f.editorView.state.field = () => ({ file: { path } });
  for (const text of ['Other text.', f.source.text]) {
    f.editorView.state.doc = documentText(text);
    f.editor.update({ docChanged: true, transactions: [] });
  }
  assert.equal(f.editor.decorations.length, 0);
  path = 'public.md';
  f.controller.update();
  assert.equal(f.editor.decorations[0]?.from, 18);
});

test('an unmounted reading-mode section is loaded by source line without looping or scrolling changed notes', t => {
  const f = fixture(); t.after(() => { f.controller.dispose(); f.dom.window.close(); });
  f.plugin.settings.readingFollow = true;
  const calls = [], root = f.element.parentElement;
  root.getBoundingClientRect = () => ({ top: 0, bottom: 300, width: 600, height: 300 });
  let text = f.source.text;
  const leaf = { view: { file: { path: 'public.md' }, getMode: () => 'preview', contentEl: root.parentNode,
    editor: { getValue: () => text, offsetToPos: from => ({ line: text.slice(0, from).split('\n').length - 1 }) },
    previewMode: { applyScroll: line => calls.push(line) } } };
  f.plugin.app.workspace = { activeLeaf: leaf, getLeavesOfType: () => [leaf] };
  f.child.onunload(); f.element.remove();
  f.controller.update(); f.controller.update();
  assert.deepEqual(calls, [2]);
  f.plugin.activeSession.followPaused = true;
  f.controller.resetFollowing(); f.controller.update();
  text = 'Changed'; f.plugin.activeSession.followPaused = false;
  f.controller.update(); assert.deepEqual(calls, [2]);
});

test('a split not selected for following is still marked, without scrolling or pausing the other pane', t => {
  const f = fixture(); t.after(() => { f.controller.dispose(); f.dom.window.close(); });
  f.plugin.settings.readingFollow = true;
  const workspace = f.plugin.app.workspace, doc = f.dom.window.document;
  const makeLeaf = () => ({ view: { file: { path: 'public.md' }, contentEl: doc.createElement('main') } });
  const a = makeLeaf(), b = makeLeaf();
  workspace.getLeavesOfType = () => [a,b]; workspace.activeLeaf = a;
  f.editorView.scrollDOM = b.view.contentEl.appendChild(doc.createElement('div'));
  f.editorView.scrollDOM.getBoundingClientRect = () => ({ top: 0, bottom: 100 });
  f.editorView.coordsAtPos = () => ({ top: 200, bottom: 220 });
  f.controller.update();
  assert.equal(f.editor.decorations.length, 2); assert.deepEqual(f.scrolls, []);
  f.plugin.extension.spec.eventHandlers.wheel.call(f.editor);
  assert.equal(f.plugin.activeSession.followPaused, undefined);
  workspace.activeLeaf = b; f.controller.update();
  assert.equal(f.scrolls.length, 1);
});

test('reading-mode browsing is heard even when the section was detached during postprocessing', t => {
  const f = fixture(); t.after(() => { f.controller.dispose(); f.dom.window.close(); });
  const root = f.element.parentElement, doc = root.ownerDocument, win = doc.defaultView;
  const view = { file: { path: 'public.md' }, contentEl: doc.body, getMode: () => 'preview' };
  const leaf = { view };
  f.plugin.app.workspace = { activeLeaf: leaf, getLeavesOfType: () => [leaf] };
  f.plugin.settings.readingFollow = true;
  f.child.onunload(); f.element.remove(); f.plugin.processor(f.element, f.context);
  root.appendChild(f.element); f.controller.update();
  root.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'PageDown', ctrlKey: true }));
  root.dispatchEvent(new win.WheelEvent('wheel', { ctrlKey: true }));
  assert.equal(f.plugin.activeSession.followPaused, undefined);
  root.dispatchEvent(new win.WheelEvent('wheel', { deltaY: 10 }));
  assert.equal(f.plugin.activeSession.followPaused, true);
  f.plugin.activeSession.followPaused = false; f.controller.dispose();
  root.dispatchEvent(new win.WheelEvent('wheel', { deltaY: 10 }));
  assert.equal(f.plugin.activeSession.followPaused, false);
});

test('reading view passes knownStart to highlight repeated sentences in a single paragraph', t => {
  const f = fixture({ text: 'Go **go**. Go go.', chunks: ['Go go. Go go.'], lineStart: 0, lineEnd: 0,
    html: '<p>Go <strong>go</strong>. Go go.</p>', clean: s => s.replaceAll('*', '') });
  t.after(() => { f.controller.dispose(); f.dom.window.close(); });
  const win = f.dom.window;
  win.CSS.highlights = new Map(); win.Highlight = class extends Set {};
  const firstRange = name => Array.from(win.CSS.highlights.get('cozycat-' + name) || [])[0];
  f.plugin.settings.readingHighlight = 'dual';
  // Second repeated sentence in the same paragraph.
  const h = { index: 0, sentence: { start: 7, end: 13 }, word: { start: 10, end: 12 } };
  f.plugin.getCurrentReadingHighlight = () => h;
  f.controller.update();
  assert.equal(firstRange('sentence')?.toString(), 'Go go.');
  assert.equal(firstRange('sentence')?.startContainer, f.element.lastChild);
  assert.equal(firstRange('word')?.toString(), 'go');
  assert.equal(firstRange('word')?.startContainer, f.element.lastChild);
  assert.equal(f.element.classList.contains('note-reader-note-segment'), false);
  // First occurrence still resolves to the emphasized first sentence.
  h.sentence = { start: 0, end: 6 }; h.word = { start: 3, end: 5 };
  f.controller.update();
  assert.equal(firstRange('word')?.startContainer.parentElement.tagName, 'STRONG');
  // Also works with presentationMap (repeated sentences with citations).
  const raw = '参观指南[4]。参观指南[4]。', spoken = '参观指南文献4。参观指南文献4。';
  const g = fixture({ text: raw, chunks: [spoken], lineStart: 0, lineEnd: 0, html: `<p>${raw}</p>`,
    clean: s => s.replaceAll('[4]', '文献4') });
  t.after(() => { g.controller.dispose(); g.dom.window.close(); });
  g.dom.window.CSS.highlights = new Map(); g.dom.window.Highlight = class extends Set {};
  const start = spoken.lastIndexOf('参观');
  g.plugin.settings.readingHighlight = 'dual';
  g.plugin.getCurrentReadingHighlight = () => ({ index: 0, sentence: { start, end: spoken.length }, word: { start: start + 2, end: start + 4 } });
  g.controller.update();
  const sRange = Array.from(g.dom.window.CSS.highlights.get('cozycat-sentence') || [])[0];
  const wRange = Array.from(g.dom.window.CSS.highlights.get('cozycat-word') || [])[0];
  assert.equal(sRange?.toString(), '参观指南[4]。');
  assert.equal(sRange?.startOffset, raw.lastIndexOf('参观'));
  assert.equal(wRange?.toString(), '指南');
  assert.equal(wRange?.startOffset, raw.lastIndexOf('指南'));
});

test('preview anchors partial repeats, repairs collapsed DOM ranges and avoids other containers', t => {
  const text = 'Go now. Go now.', part = 'Go now.';
  const f = fixture({text, chunks:[part], lineStart:0, lineEnd:0,html:'<p>'+text+'</p>'});
  t.after(()=>{ f.controller.dispose();f.dom.window.close(); });
  const w=f.dom.window;
  w.CSS.highlights=new Map(); w.Highlight=class extends Set {};
  const layer = name => [...(w.CSS.highlights.get('cozycat-'+name)||[])][0];
  const h={index:0,sentence:{start:0,end:7},word:{start:3,end:6}};
  f.plugin.settings.readingHighlight='dual';
  f.plugin.getCurrentReadingHighlight=()=>h;
  for (const offset of [0,8]) {
    f.plugin.activeSession.markdownSource=buildMarkdownSource(part,[part],s=>s,
      {sourceText:text,sourceOffset:offset,filePath:'public.md'});
    f.controller.update();
    assert.equal(layer('word').startOffset,offset+3);
    f.element.firstChild.data=text;
    f.controller.updateWord(h);
    assert.equal(String(layer('sentence')),part);
    assert.equal(String(layer('word')),'now');
  }
  const other = w.document.body.appendChild(w.document.createElement('aside'));
  other.appendChild(f.element.firstChild);
  f.element.textContent=text;
  f.controller.updateWord(h);
  assert.equal(w.CSS.highlights.size,0);
  f.controller.update();
  assert.equal(layer('word').startContainer,f.element.firstChild);
});

test('inline Markdown comments are not part of precise editor marks',t=>{
  const text='Go %% demo %% now.', spoken='Go now.';
  const f=fixture({text,chunks:[spoken],lineStart:0,lineEnd:0,html:'<p>Go now.</p>'});
  t.after(()=>{f.controller.dispose();f.dom.window.close();});
  f.plugin.settings.readingHighlight='dual';
  f.plugin.getCurrentReadingHighlight=()=>({index:0,sentence:{start:0,end:7},word:{start:3,end:6}});
  f.controller.update();
  const ranges=Array.from(f.editor.decorations);
  assert.ok(ranges.some(r=>r.class==='note-reader-current-word' && text.slice(r.from,r.to)==='now'));
  assert.ok(ranges.every(r=>!text.slice(r.from,r.to).includes('demo')));
});

test('sentence mode aligns blocks with numeric citations and prose pauses without painting word marks', t => {
  const { sanitizeTextForSpeech } = require('@laginae/note-reader-core/text-cleaning');
  const clean = value => sanitizeTextForSpeech(value, { academicCitations: true, proseBrackets: 'natural', readingProfile: 'everyday' });
  const raw = '城市公园（东门）开放时间见指南[7]，PDF 版请在阅读区领取[2]。下周还有新的活动[3]。';
  const spoken = clean(raw), boundary = spoken.indexOf('下周');
  const f = fixture({ text: raw, clean, chunks: [spoken], lineStart: 0, lineEnd: 0, html: `<p>${raw}</p>` });
  t.after(() => { f.controller.dispose(); f.dom.window.close(); });
  const win = f.dom.window;
  win.CSS.highlights = new Map(); win.Highlight = class extends Set {};
  f.plugin.settings.readingHighlight = 'sentence';
  const h = { index: 0, sentence: { start: 0, end: boundary }, word: { start: 0, end: 2 } };
  f.plugin.getCurrentReadingHighlight = () => h;
  f.controller.update();
  assert.equal(f.editor.decorations.length, 1);
  assert.equal(f.editor.decorations[0].class, 'note-reader-note-sentence');
  assert.equal(raw.slice(f.editor.decorations[0].from, f.editor.decorations[0].to), '城市公园（东门）开放时间见指南[7]，PDF 版请在阅读区领取[2]。');
  assert.equal(win.CSS.highlights.has('cozycat-word'), false);
  assert.deepEqual(Array.from(win.CSS.highlights.get('cozycat-sentence') || [], String), ['城市公园（东门）开放时间见指南[7]，PDF 版请在阅读区领取[2]。']);
  h.sentence = { start: boundary, end: spoken.length };
  h.word = { start: boundary, end: boundary + 2 };
  f.controller.update();
  assert.equal(f.editor.decorations.length, 1);
  assert.equal(f.editor.decorations[0].class, 'note-reader-note-sentence');
  assert.equal(raw.slice(f.editor.decorations[0].from, f.editor.decorations[0].to), '下周还有新的活动[3]。');
  assert.equal(win.CSS.highlights.has('cozycat-word'), false);
  assert.deepEqual(Array.from(win.CSS.highlights.get('cozycat-sentence') || [], String), ['下周还有新的活动[3]。']);
});

test('appearance sets RTL note border and styles.css scales word highlights with highlight strength', t => {
  const { applyAppearance, clearAppearance } = require('./reader-appearance');
  const dom = new JSDOM('<main/>');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const plugin = { settings: { highlightColor: '#123456', highlightStrength: 22, noteHighlightBorder: false },
    app: { workspace: { iterateAllLeaves: fn => fn({ view: { containerEl: doc.body } }) } } };
  applyAppearance(plugin);
  assert.equal(doc.documentElement.style.getPropertyValue('--note-reader-note-border-rtl'), 'none');
  plugin.settings.noteHighlightBorder = true;
  applyAppearance(plugin);
  assert.match(doc.documentElement.style.getPropertyValue('--note-reader-note-border-rtl'), /inset -2px 0/);
  clearAppearance(plugin);
  assert.equal(doc.documentElement.style.getPropertyValue('--note-reader-note-border-rtl'), '');
  const css = fs.readFileSync(`${__dirname}/../styles.css`, 'utf8');
  assert.match(css, /\.note-reader-current-word\s*\{[^}]*--note-reader-highlight-strength/);
  assert.match(css, /::highlight\(cozycat-word\)\s*\{[^}]*--note-reader-highlight-strength/);
  assert.match(css, /\.cozycat-pdf-ink\s*\{[^}]*--note-reader-highlight-strength/);
  assert.match(css, /\.cm-line\.note-reader-note-line:dir\(rtl\)[\s\S]*?--note-reader-note-border-rtl/);
});
