const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const loaded = { exports: {} };
new Function('require', 'module', 'exports', fs.readFileSync(`${__dirname}/native-toolbar.js`, 'utf8'))(
  name => name === 'obsidian' ? { setIcon(node, icon) { node.dataset.icon = icon; }, Notice: class {} } : require(name), loaded, loaded.exports);
const { NativeToolbarManager } = loaded.exports;
const pluginModule = { exports: {} };
let voiceItems;
class VoiceMenu {
  constructor() { voiceItems = []; }
  addItem(build) {
    const item = { setTitle(text){ this.text=text; return this; }, setChecked(value){ this.checked=value; return this; },
      setIcon(){ return this; }, onClick(callback){ this.click=callback; return this; } };
    build(item); voiceItems.push(item);
  }
  addSeparator() {}
  showAtPosition() {}
}
new Function('require', 'module', 'exports', fs.readFileSync(`${__dirname}/../dist/test-entry.cjs`, 'utf8'))(
  name => name === 'obsidian' ? {
    Menu: VoiceMenu,
    ...Object.fromEntries(['ItemView', 'MarkdownView', 'Modal', 'Plugin', 'PluginSettingTab', 'Notice', 'Setting'].map(key => [key, class {}])),
    setIcon() {}, normalizePath: value => value,
  } : require(name), pluginModule, pluginModule.exports);
const PluginClass = pluginModule.exports.default;

test('the toolbar suppresses repeated headings, not errors or distinct sources', () => {
  const { readingStatus } = loaded.exports;
  assert.equal(readingStatus('Playing', 'City walks', 'City walks'), 'Playing · City walks');
  assert.equal(readingStatus('Paused', 'Guide.md', ' Guide '), 'Paused · Guide.md');
  assert.equal(readingStatus('正在朗读', '旅行', '地图'), '正在朗读 · 旅行 · 地图');
  const f = fixture();
  try {
    f.plugin.readerState = { error:'Service is unavailable.' };
    f.toolbar.render();
    assert.ok(f.toolbar.status.classList.contains('is-error'));
    assert.equal(f.toolbar.status.textContent,'Service is unavailable.');
    assert.equal(f.toolbar.status.hidden,false);
  } finally { f.manager.destroy(); f.dom.window.close(); }
});

test('the startup notice is redundant only with a visible status, not when a player is hidden or detached', () => {
  const { visiblePlaybackStatus } = loaded.exports;
  const f = fixture(), status = f.toolbar.status;
  try {
    f.plugin.nativeToolbars = f.manager;
    Object.defineProperty(f.dom.window.document, 'hidden', {value:false, configurable:true});
    status.getClientRects = () => [{}];
    assert.equal(visiblePlaybackStatus(f.plugin),false);
    f.plugin.activeSession={chunks:['Sample.']}; f.toolbar.render();
    assert.equal(visiblePlaybackStatus(f.plugin),true);
    status.getClientRects = () => []; assert.equal(visiblePlaybackStatus(f.plugin),false);
    const sidebar = f.dom.window.document.createElement('div');
    f.dom.window.document.body.append(sidebar); sidebar.getClientRects = () => [{}];
    f.plugin.readerViews = [{panel:{status:sidebar}}];
    assert.equal(visiblePlaybackStatus(f.plugin),true);
    sidebar.remove(); assert.equal(visiblePlaybackStatus(f.plugin),false);
    status.getClientRects = () => [{}];
    Object.defineProperty(f.dom.window.document, 'hidden', {value:true});
    assert.equal(visiblePlaybackStatus(f.plugin),false);
  } finally { f.manager.destroy(); f.dom.window.close(); }
});

test('manual browsing and disabling follow produce distinct icons and only one click is needed to resume', () => {
  const f = fixture();
  try {
    f.view.getViewType = () => 'markdown';
    f.plugin.activeSession = { sourceKind:'markdown', chunks:['Sample.'], followPaused:true };
    f.plugin.settings.readingFollow = true;
    f.toolbar.render();
    const button = f.toolbar.follow;
    assert.equal(button.dataset.icon,'circle-pause');
    assert.equal(button.getAttribute('aria-pressed'),'false');
    button.click(); f.toolbar.render();
    assert.equal(f.plugin.activeSession.followPaused,false);
    assert.equal(button.dataset.icon,'move-vertical');
    assert.equal(button.getAttribute('aria-pressed'),'true');
    f.plugin.settings.readingFollow = false; f.toolbar.render();
    assert.equal(button.dataset.icon,'move-vertical');
    assert.equal(button.getAttribute('aria-pressed'),'false');
  } finally { f.manager.destroy(); f.dom.window.close(); }
});

for (const type of ['html-view', 'webviewer']) test(`${type} toolbar supports all scopes without Markdown lookup`, async () => {
  const dom = new JSDOM('<main><header></header><article>Public content.</article></main>');
  const doc = dom.window.document, calls = [], view = { getViewType: () => type, contentEl: doc.querySelector('article'),
    file: type === 'html-view' ? { path: 'public.html' } : undefined };
  const plugin = { settings: {}, readerState: {}, app: { workspace: { getLeavesOfType: name => name === type ? [{ view }] : [] } },
    getHtmlSelectionForFile: () => null, captureWebReaderRange: () => {},
    readCurrentWebPage: (...args) => calls.push(args), readCurrentHtml: (...args) => calls.push(args),
    captureMarkdownReadingSelection: () => assert.fail('No Markdown lookup') };
  const manager = new NativeToolbarManager(plugin); manager.toggle(view);
  const toolbar = manager.toolbars.get(view); assert.ok(toolbar); assert.equal(toolbar.outlineButton.hidden, type === 'webviewer');
  toolbar.captureSelection();
  for (const scope of ['entire', 'selection', 'from-selection']) await toolbar.read(scope);
  assert.deepEqual(calls.map(args => args[1]), ['entire', 'selection', 'from-selection']);
  assert.equal(calls[0][0], type === 'html-view' ? view.file : view);
  plugin.settings.settingsLanguage = 'chinese';
  for (const [scope, label] of [['entire', '朗读全文'], ['selection', '朗读选中文字'], ['from-selection', '从选中位置开始朗读']]) {
    toolbar.scope.value = scope; toolbar.scope.dispatchEvent(new dom.window.Event('change'));
    assert.equal(toolbar.readScope.getAttribute('aria-label'), label); assert.equal(toolbar.readScope.hasAttribute('title'), false);
  }
  plugin.settings.settingsLanguage = 'english'; toolbar.render();
  assert.equal(toolbar.readScope.getAttribute('aria-label'), 'Read from selection');
  manager.destroy(); assert.equal(doc.querySelector('article').textContent, 'Public content.'); dom.window.close();
});

function fixture() {
  const dom = new JSDOM('<main><header></header><article><h1>Original heading</h1><img src="sample.png"><p>Original text.</p></article></main>');
  const doc = dom.window.document, contentEl = doc.querySelector('article'), requests = [], locations = [];
  let text = '# Title\n\n## One\n\nFirst.\n\n### Child\n\nChild.\n\n## Two\n\nLast.';
  const headings = [['Title', 1, '# Title'], ['One', 2, '## One'], ['Child', 3, '### Child'], ['Two', 2, '## Two']].map(([heading, level, marker]) => {
    const from = text.indexOf(marker); return { heading, level, position: { start: { offset: from, line: text.slice(0, from).split('\n').length - 1 }, end: { offset: from + marker.length } } };
  });
  let mode = 'preview';
  const view = { file: { path: 'public.md', basename: 'public' }, contentEl, getMode: () => mode,
    previewMode: { applyScroll: line => locations.push(line) }, editor: { getValue: () => text },
    addAction(_icon, _label, callback) { const action = doc.createElement('button'); doc.querySelector('header').appendChild(action); action.onclick = callback; return action; } };
  const leaf = { view }; view.leaf = leaf;
  const plugin = { settings: { settingsLanguage: 'english', playbackSpeed: 1, playbackVolume: 1 }, readerState: {},
    app: { workspace: { activeLeaf: leaf, getLeavesOfType: () => [leaf] }, metadataCache: { getFileCache: () => ({ headings }) } },
    captureMarkdownReadingSelection: () => null, runUserAction: (_label, action) => action(),
    startReading: async (...args) => requests.push(args), readMarkdownView: async (...args) => requests.push(args),
    stopReading: () => assert.fail('Hiding tools must not stop playback'),
    getSegmentTiming: () => ({ current: 1 }),
  };
  const manager = new NativeToolbarManager(plugin); manager.sync(); manager.toggle(view);
  return { dom, view, plugin, manager, toolbar: manager.toolbars.get(view), requests, locations,
    change: value => { text = value; }, setMode: value => { mode = value; } };
}

test('shadowing stays in More, shows a count when armed, and is disabled for exports',()=>{
  const { plugin, toolbar, manager, dom } = fixture();
  try {
    let opened=0;
    plugin.openPractice=()=>{ opened++; };
    assert.equal(toolbar.practice.parentElement,toolbar.more);
    toolbar.practice.click(); assert.equal(opened,1);
    plugin.nextPractice={mode:'selection'};
    toolbar.render();assert.equal(toolbar.scope.value,'selection');
    plugin.nextPractice=null;
    toolbar.render();assert.equal(toolbar.scope.value,'entire');
    plugin.settings.settingsLanguage='chinese';
    plugin.practiceStatus=()=>'跟读 2/3';
    toolbar.render();
    assert.equal(toolbar.practice.getAttribute('aria-label'),'跟读模式');
    assert.match(toolbar.status.textContent,/2\/3/);
    plugin.activeSession={kind:'audio-export',chunks:[]};toolbar.render();
    assert.equal(toolbar.practice.disabled,true);
  } finally { manager.destroy(); dom.window.close(); }
});

test('voice picker works while paused, keeps prepared work unchanged and moves into More without losing focus', async () => {
  const { plugin, toolbar, manager, dom } = fixture();
  try {
    let writes=0;
    Object.assign(plugin,{openVoiceMenu:PluginClass.prototype.openVoiceMenu,toolbarVoiceName:PluginClass.prototype.toolbarVoiceName,
      saveSettings:async()=>{writes++;},renderReaderViews:()=>toolbar.render()});
    Object.assign(plugin.settings,{speechEngine:'mimo-tts',mimoVoice:'Mia',settingsLanguage:'chinese'});
    const snapshot={...plugin.settings};
    plugin.activeSession={kind:'text',chunks:['Sample.'],speechEngine:'mimo-tts',synthesisSettings:snapshot};
    plugin.readerState={isPaused:true,canPause:true};
    toolbar.render(); toolbar.fitWidth(850);
    assert.equal(toolbar.speed.nextElementSibling,toolbar.voice);
    assert.match(toolbar.voice.getAttribute('aria-label'),/选择音色.*Mia/);
    toolbar.voice.click(); assert.equal(voiceItems.filter(i=>i.checked).length,1);
    await voiceItems.find(i=>i.text.startsWith('Chloe')).click();
    assert.equal(plugin.settings.mimoVoice,'Chloe'); assert.equal(snapshot.mimoVoice,'Mia');
    assert.equal(plugin.activeSession.synthesisSettings.mimoVoice,'Chloe'); assert.equal(writes,1);
    assert.ok(plugin.readerState.isPaused);
    toolbar.voice.focus(); toolbar.fitWidth(350);
    assert.equal(toolbar.voice.parentElement,toolbar.more); assert.equal(dom.window.document.activeElement,toolbar.moreButton);
    toolbar.fitWidth(810); assert.equal(toolbar.speed.nextElementSibling,toolbar.voice);
    plugin.settings.speechEngine='byok-tts';
    await voiceItems.find(i=>i.text.startsWith('Milo')).click();
    assert.equal(writes,1);
    toolbar.voice.click(); assert.deepEqual(voiceItems.map(i=>i.text),['音色设置']);
    plugin.activeSession.kind='audio-export'; toolbar.render(); assert.equal(toolbar.voice.disabled,true);
  } finally { manager.destroy(); dom.window.close(); }
});

test('voice menu does not mutate the old model or retain a failed preference write', async () => {
  const { plugin, toolbar, manager, dom } = fixture();
  try {
    Object.assign(plugin,{openVoiceMenu:PluginClass.prototype.openVoiceMenu,saveSettings:async()=>{throw new Error('offline');}});
    Object.assign(plugin.settings,{speechEngine:'mimo-tts',mimoVoice:'Mia'});
    toolbar.voice.click();
    await assert.rejects(voiceItems.find(i=>i.text.startsWith('Milo')).click(),/offline/);
    assert.equal(plugin.settings.mimoVoice,'Mia');
    plugin.settings.speechEngine='system-tts';
    let resolve;
    plugin.loadSystemSpeechVoices=()=>new Promise(r=>{resolve=r;});
    const oldMenu=voiceItems, pending=plugin.openVoiceMenu(toolbar.voice);
    plugin.settings.speechEngine='byok-tts'; resolve([{id:'demo',name:'Example'}]); await pending;
    assert.equal(voiceItems,oldMenu);
  } finally { manager.destroy(); dom.window.close(); }
});

test('ElevenLabs toolbar estimates use the session model and normal synthesis speed', () => {
  const { plugin, toolbar, manager, dom } = fixture();
  plugin.settings.speed = 2;
  plugin.settings.openRouterModel = 'hexgrad/kokoro';
  plugin.activeSession = {
    id: 1, speechEngine: 'openrouter-tts', chunks: ['word '.repeat(100)],
    synthesisSettings: { openRouterModel: 'elevenlabs/eleven-v4', speed: 2 },
  };
  plugin.readerState.currentChunk = 1;
  toolbar.render();
  assert.equal(toolbar.time.textContent, 'Remaining ~0:39');
  plugin.settings.playbackSpeed = 2;
  toolbar.render();
  assert.equal(toolbar.time.textContent, 'Remaining ~0:20');
  manager.destroy(); dom.window.close();
});

function keyboardFixture() {
  const f = fixture(), calls = [];
  f.plugin.activeSession = { id: 1, chunks: ['One.', 'Two.'] };
  f.plugin.readerState = { canPause: true, canSeek: true, isPaused: false };
  f.plugin.pauseOrResume = async () => { calls.push('pause'); };
  f.plugin.seekCurrentAudioBySeconds = delta => { calls.push(delta); return true; };
  f.plugin.handleReaderKeydown = PluginClass.prototype.handleReaderKeydown;
  f.toolbar.render();
  return { ...f, calls, key(target, key, options = {}) {
    const event = new f.dom.window.KeyboardEvent('keydown', { key, code: key === ' ' ? 'Space' : key, bubbles: true, cancelable: true, ...options });
    target.dispatchEvent(event); return event;
  } };
}

test('primary playback honors every chosen idle scope and never starts a new scope while playing', () => {
  const f = fixture(); let pauses = 0;
  f.plugin.pauseOrResume = () => pauses++;
  for (const scope of ['selection', 'from-selection', 'entire']) {
    f.toolbar.scope.value = scope; f.toolbar.scope.dispatchEvent(new f.dom.window.Event('change'));
    assert.equal(f.toolbar.readScope.hidden, true);
    f.toolbar.play.click(); assert.equal(f.requests.at(-1)[1], scope);
  }
  f.plugin.activeSession = {chunks:['Public text.']}; f.plugin.readerState.canPause = true; f.toolbar.render();
  f.toolbar.play.click();
  assert.equal(pauses,1); assert.equal(f.requests.length,3);
  f.plugin.activeSession.kind = 'audio-export'; f.toolbar.render(); f.toolbar.play.click();
  assert.equal(pauses,1); assert.equal(f.requests.length,3);
  f.manager.destroy(); f.dom.window.close();
});

test('narrow pane moves the same seek buttons into More and restores them on widening', () => {
  const f = fixture(), t = f.toolbar;
  f.plugin.activeSession = { chunks: ['First.', 'Second.'] };
  f.plugin.readerState = { currentChunk: 2, canPreviousChunk: true };
  t.render();
  t.fitWidth(420); assert.ok(t.more.contains(t.back) && t.more.contains(t.forward));
  t.previous.focus(); t.fitWidth(330);
  assert.ok(t.more.contains(t.previous) && t.more.contains(t.next));
  assert.equal(f.dom.window.document.activeElement,t.moreButton);
  assert.equal(t.previous.nextElementSibling,t.seekGroup);
  assert.equal(t.seekGroup.nextElementSibling,t.next);
  t.fitWidth(268); assert.ok(t.more.contains(t.speed));
  t.fitWidth(910); assert.equal(t.more.contains(t.back),false); assert.ok(t.seekHome.contains(t.forward));
  assert.equal(t.previous.nextElementSibling,t.seekHome); assert.equal(t.seekHome.nextElementSibling,t.next);
  assert.equal(t.speed.nextElementSibling,t.voice);
  assert.equal(t.voice.nextElementSibling,t.locate);
  f.manager.destroy(); f.dom.window.close();
});

test('locate toolbar action is available for reading but not export and follows language', () => {
  const { plugin, toolbar, manager, dom } = fixture();
  let count = 0; plugin.locateCurrentReading = () => count++;
  assert.equal(toolbar.locate.disabled, true);
  assert.equal(toolbar.locate.dataset.icon, 'corner-up-left');
  assert.equal(toolbar.speed.nextElementSibling, toolbar.voice);
  assert.equal(toolbar.voice.nextElementSibling, toolbar.locate);
  assert.equal(toolbar.locate.nextElementSibling, toolbar.follow);
  assert.equal(toolbar.follow.nextElementSibling, toolbar.outlineButton);
  plugin.activeSession = { chunks: ['Public text.'] }; toolbar.render();
  toolbar.locate.click(); assert.equal(count, 1);
  plugin.settings.settingsLanguage = 'chinese'; toolbar.render();
  assert.equal(toolbar.locate.getAttribute('aria-label'), '定位正在朗读的位置');
  plugin.activeSession.kind = 'audio-export'; toolbar.render();
  assert.equal(toolbar.locate.disabled, true);
  manager.destroy(); dom.window.close();
});

test('progress hover label explains seek boundaries in both languages without duplicate native tooltip', () => {
  const { dom, toolbar, plugin, manager } = fixture();
  assert.match(toolbar.progress.getAttribute('aria-label'), /Across segments: unprepared audio uses estimated timing/);
  assert.match(toolbar.progress.getAttribute('aria-description'), /may require synthesis/);
  assert.equal(toolbar.progress.hasAttribute('title'), false);
  plugin.settings.settingsLanguage = 'chinese'; toolbar.render();
  assert.match(toolbar.progress.getAttribute('aria-label'), /按播放时间跳转；跨段时未合成部分按估算时间定位/);
  assert.match(toolbar.progress.getAttribute('aria-description'), /需要等待合成/);
  assert.equal(toolbar.progress.hasAttribute('title'), false);
  manager.destroy(); dom.window.close();
});

test('chat toolbar entry passes its source file and respects language, opt-out and active exports', async () => {
  const f = fixture(), calls = [];
  f.plugin.openCopilotChat = file => calls.push(file);
  assert.match(f.toolbar.chatButton.getAttribute('aria-label'), /right-click: latest reply/);
  f.toolbar.chatButton.click(); assert.deepEqual(calls, [f.view.file]);
  f.plugin.settings.settingsLanguage = 'chinese'; f.toolbar.render();
  assert.match(f.toolbar.chatButton.getAttribute('aria-label'), /右键朗读最近回答/);
  assert.equal(f.toolbar.chatButton.hasAttribute('title'), false);
  let quickReads = 0; f.plugin.readLatestCopilotReply = () => { quickReads++; };
  const rightClick = () => f.toolbar.chatButton.dispatchEvent(new f.dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  assert.equal(rightClick(), false); assert.equal(quickReads, 1); assert.equal(calls.length, 1);
  f.plugin.activeSession = { kind: 'audio-export' }; f.toolbar.render();
  rightClick(); assert.equal(quickReads, 1);
  assert.equal(f.toolbar.chatButton.disabled, true); f.toolbar.chatButton.click(); assert.equal(calls.length, 1);
  f.plugin.settings.copilotChatEnabled = false; f.toolbar.render(); assert.equal(f.toolbar.chatButton.hidden, true);
  f.manager.destroy(); f.dom.window.close();
});

test('toolbar focus enables shared pause and repeated five-second seeking; tooltips follow language and playback state', async () => {
  const f = keyboardFixture(), { toolbar, plugin, calls, key } = f;
  f.setMode('source');
  assert.equal(toolbar.root.tabIndex, 0);
  assert.equal(key(toolbar.root, ' ').defaultPrevented, false);
  toolbar.root.focus();
  assert.equal(key(toolbar.root, ' ').defaultPrevented, true);
  key(toolbar.root, ' ', { repeat: true });
  key(toolbar.root, 'ArrowLeft'); key(toolbar.root, 'ArrowRight'); key(toolbar.root, 'ArrowRight', { repeat: true });
  assert.deepEqual(calls, ['pause', -5, 5, 5]);
  await Promise.resolve();
  assert.equal(toolbar.play.getAttribute('aria-label'), 'Pause (Space)');
  assert.equal(toolbar.play.getAttribute('aria-keyshortcuts'), 'Space');
  assert.equal(toolbar.back.getAttribute('aria-label'), 'Back 5 seconds (Left Arrow)');
  assert.equal(toolbar.forward.getAttribute('aria-keyshortcuts'), 'ArrowRight');
  plugin.settings.settingsLanguage = 'chinese'; plugin.readerState.isPaused = true; toolbar.render();
  assert.equal(toolbar.play.getAttribute('aria-label'), '继续（空格）');
  assert.equal(toolbar.back.getAttribute('aria-label'), '后退 5 秒（左方向键）');
  assert.equal(toolbar.forward.getAttribute('aria-label'), '前进 5 秒（右方向键）');
  for (const button of [toolbar.play, toolbar.back, toolbar.forward]) assert.equal(button.hasAttribute('title'), false);
  toolbar.next.focus(); key(toolbar.next, 'ArrowLeft');
  assert.equal(calls.at(-1), -5);
  plugin.activeSession = null; plugin.readerState = {}; toolbar.render();
  assert.equal(toolbar.play.getAttribute('aria-keyshortcuts'), null);
  f.manager.destroy(); f.dom.window.close();
});

test('source mode leaves typing alone; readonly preview enables body shortcuts only for its own active pane', () => {
  const f = keyboardFixture(), { toolbar, view, plugin, dom, key, calls } = f;
  f.setMode('source');
  const paragraph = view.contentEl.querySelector('p'); paragraph.tabIndex = 0; paragraph.focus();
  key(paragraph, ' '); key(paragraph, 'ArrowRight');
  const editor = dom.window.document.createElement('div'); editor.className = 'cm-editor'; editor.setAttribute('contenteditable', 'true');
  const input = dom.window.document.createElement('span'); editor.appendChild(input); view.contentEl.appendChild(editor);
  key(input, ' '); key(input, 'ArrowLeft');
  assert.deepEqual(calls, []);
  f.setMode('preview');
  assert.equal(key(paragraph, 'ArrowRight').defaultPrevented, true);
  paragraph.blur(); key(dom.window.document.body, 'ArrowLeft');
  plugin.app.workspace.activeLeaf = { view: {} };
  assert.equal(key(dom.window.document.body, 'ArrowRight').defaultPrevented, false);
  key(input, ' '); key(input, 'ArrowLeft');
  const outside = dom.window.document.createElement('button'); dom.window.document.body.appendChild(outside); outside.focus(); key(outside, ' ');
  const copy = dom.window.document.createElement('button'); view.contentEl.appendChild(copy); copy.focus(); key(copy, ' '); key(copy, 'ArrowRight');
  assert.deepEqual(calls, [5, -5]);
  f.manager.destroy(); key(paragraph, 'ArrowRight'); key(toolbar.root, 'ArrowRight');
  assert.deepEqual(calls, [5, -5]); dom.window.close();
});

test('volume, selects, editable fields, composition, modifiers and exports retain their native keyboard behavior', () => {
  const f = keyboardFixture(), { toolbar, dom, key, calls, plugin } = f;
  for (const target of [toolbar.volume, toolbar.speed, toolbar.scope, toolbar.heading]) {
    target.focus(); assert.equal(key(target, 'ArrowRight').defaultPrevented, false); key(target, ' ');
  }
  const editable = dom.window.document.createElement('div'); editable.setAttribute('contenteditable', 'true'); editable.tabIndex = 0; toolbar.root.appendChild(editable);
  editable.focus(); key(editable, ' '); key(editable, 'ArrowLeft');
  toolbar.root.focus();
  for (const option of ['ctrlKey', 'altKey', 'metaKey', 'shiftKey', 'isComposing']) {
    key(toolbar.root, ' ', { [option]: true }); key(toolbar.root, 'ArrowRight', { [option]: true });
  }
  plugin.activeSession.kind = 'audio-export'; key(toolbar.root, ' '); key(toolbar.root, 'ArrowLeft');
  assert.deepEqual(calls, []); f.manager.destroy(); dom.window.close();
});

function pdfKeysFixture(t) {
  const leaves = [], plugin = Object.create(PluginClass.prototype);
  const workspace = { getLeavesOfType: type => type === 'pdf' ? leaves : [] };
  const manager = new NativeToolbarManager(plugin);
  const pane = (path, doc) => {
    if (!doc) {
      const dom = new JSDOM('<main></main>'); t.after(() => dom.window.close()); doc = dom.window.document;
    }
    const wrapper = doc.createElement('section');
    wrapper.innerHTML = '<header></header><article><div class="pdf-toolbar"><input type="search"></div><div class="pdf-viewer-container" tabindex="0"><div class="pdfViewer"><div class="page" data-page-number="1"><div class="textLayer"><span>Public example.</span></div><div class="annotationLayer"><input></div></div></div></div></article>';
    doc.querySelector('main').appendChild(wrapper);
    const view = { contentEl: wrapper.querySelector('article'), getViewType: () => 'pdf',
      file: { path, extension: 'pdf' }, addAction(_icon, _title, click) {
        const button = doc.createElement('button'); wrapper.querySelector('header').appendChild(button); button.onclick = click; return button;
      } };
    leaves.push({ view }); return view;
  };
  const view = pane('Examples/one.pdf'), doc = view.contentEl.ownerDocument;
  workspace.activeLeaf = leaves[0];
  Object.assign(plugin, { app: { workspace }, settings: {}, sequence: 1, getPdfSelectionForFile: () => null,
    activeSession: { id: 1, sourceKind: 'pdf', filePath: view.file.path, chunks: ['Example.'] },
    readerState: { canPause: true, canSeek: true, currentChunk: 1, totalChunks: 1, isPaused: false },
    currentAudio: { paused: false, currentTime: 17, duration: 45, pause() { this.paused = true; }, async play() { this.paused = false; } },
    runUserAction: (_label, run) => run(), saveSessionReadingPosition: async () => {},
    updateStatus: (_label, patch) => Object.assign(plugin.readerState, patch),
    setReaderState: patch => Object.assign(plugin.readerState, patch),
    getSegmentTiming: () => ({ current: plugin.currentAudio.currentTime, duration: 45, fraction: plugin.currentAudio.currentTime / 45 }),
  });
  manager.sync(); t.after(() => manager.destroy());
  const key = (el, key, init = {}) => {
    const event = new el.ownerDocument.defaultView.KeyboardEvent('keydown', { key, code: key === ' ' ? 'Space' : key,
      bubbles: true, cancelable: true, ...init }); el.dispatchEvent(event); return event.defaultPrevented;
  };
  return { plugin, workspace, manager, view, doc, pane, leaves, key };
}

test('PDF body Space pauses and resumes the same audio with the toolbar closed; holding Space does not turn a page', async t => {
  const { plugin, view, doc, key, manager } = pdfKeysFixture(t);
  manager.sync();
  const text = view.contentEl.querySelector('.textLayer span');
  let pageKeys = 0;
  view.contentEl.addEventListener('keydown', () => pageKeys++);
  assert.equal(manager.toolbars.size, 0);
  assert.equal(key(text, ' '), true); assert.equal(plugin.currentAudio.paused, true);
  assert.equal(key(text, ' ', { repeat: true }), true);
  assert.equal(plugin.currentAudio.paused, true); assert.equal(pageKeys, 0);
  assert.equal(key(doc.body, ' '), true); await Promise.resolve();
  assert.equal(plugin.currentAudio.paused, false); assert.equal(plugin.currentAudio.currentTime, 17);
  assert.equal(key(text, 'ArrowDown'), false);
  assert.equal(pageKeys, 1);
  plugin.activeSession = null; assert.equal(key(text, ' '), false); assert.equal(pageKeys, 2);
});

test('PDF body arrows seek five seconds without a toolbar or focus change, and do not resume paused audio', t => {
  const { plugin, view, manager, doc, key } = pdfKeysFixture(t);
  const body = view.contentEl.querySelector('.pdf-viewer-container'), audio = plugin.currentAudio;
  let viewerKeys = 0;
  view.contentEl.addEventListener('keydown', () => viewerKeys++);
  body.focus();
  assert.equal(manager.toolbars.size, 0);
  assert.equal(key(body, 'ArrowLeft'), true); assert.equal(audio.currentTime, 12); assert.equal(audio.paused, false);
  audio.paused = plugin.pauseRequested = plugin.readerState.isPaused = true;
  assert.equal(key(body, 'ArrowRight'), true); assert.equal(audio.currentTime, 17);
  assert.equal(key(body, 'ArrowRight', { repeat: true }), true); assert.equal(audio.currentTime, 22);
  assert.equal(doc.activeElement, body); assert.equal(audio.paused, true); assert.equal(viewerKeys, 0);
  body.blur();
  assert.equal(key(doc.body, 'ArrowLeft'), true); assert.equal(audio.currentTime, 17);
  plugin.activeSession = null;
  assert.equal(key(body, 'ArrowLeft'), false); assert.equal(key(body, 'ArrowRight'), false);
  assert.equal(viewerKeys, 2); assert.equal(audio.currentTime, 17);
});

test('PDF body arrows do not turn a page or queue an unready seek, but can adjust a pending cross-part seek', t => {
  const { plugin, view, key } = pdfKeysFixture(t);
  const page = view.contentEl.querySelector('.page'), audio = plugin.currentAudio, session = plugin.activeSession;
  plugin.readerState.canPause = plugin.readerState.canSeek = false;
  plugin.currentAudio = null;
  assert.equal(key(page, 'ArrowRight'), true); assert.equal(session.seekTarget, undefined);
  plugin.currentAudio = audio; audio.currentTime = 43; audio.paused = plugin.pauseRequested = true;
  plugin.readerState.canPause = plugin.readerState.canSeek = true;
  session.chunks.push('Second public segment.');
  assert.equal(key(page, 'ArrowRight'), true);
  assert.deepEqual(session.seekTarget, { index: 1, part: 0, time: 3, fromEnd: false });
  plugin.readerState.canSeek = false; plugin.currentAudio = null;
  assert.equal(key(page, 'ArrowRight', { repeat: true }), true);
  assert.equal(session.seekTarget.time, 8); assert.equal(plugin.pauseRequested, true);
});

test('PDF playback keys leave search, forms, overlays, modifiers, composition and other sessions alone', t => {
  const { plugin, view, doc, key } = pdfKeysFixture(t);
  const page = view.contentEl.querySelector('.page');
  const expectNative = (el, options) => {
    for (const name of [' ', 'ArrowLeft', 'ArrowRight']) assert.equal(key(el, name, options), false, name);
  };
  for (const input of view.contentEl.querySelectorAll('input')) {
    input.focus(); expectNative(input); expectNative(doc.body);
  }
  for (const html of ['<a href="#">link</a>', '<button>ok</button>', '<div contenteditable="plaintext-only"></div>',
    '<div role="textbox"></div>', '<div role="listbox"></div>', '<div class="annotationEditorLayer"></div>']) {
    page.insertAdjacentHTML('beforeend', html); expectNative(page.lastChild);
  }
  doc.activeElement.blur();
  const menu = doc.body.appendChild(doc.createElement('div')); menu.className = 'menu';
  menu.getClientRects = () => [{}];
  expectNative(doc.body); expectNative(page); menu.remove();
  for (const name of ['shiftKey', 'ctrlKey', 'altKey', 'metaKey', 'isComposing']) expectNative(page, { [name]: true });
  for (const patch of [{ kind: 'audio-export' }, { sourceKind: 'markdown' }, { stopped: true }]) {
    const session = plugin.activeSession; plugin.activeSession = { ...session, ...patch };
    expectNative(page); plugin.activeSession = session;
  }
  plugin.readerState.canPause = false; assert.equal(key(page, ' '), false); assert.equal(plugin.currentAudio.paused, false);
});

test('PDF shortcut is scoped to the active file, pane and window, and is released on close and unload', t => {
  const { plugin, workspace, manager, view, doc, pane, leaves, key } = pdfKeysFixture(t);
  const other = pane('Different/one.pdf', doc), popout = pane(view.file.path);
  const popDoc = popout.contentEl.ownerDocument;
  manager.sync(); manager.sync();
  assert.equal(key(other.contentEl, ' '), false); assert.equal(key(popDoc.body, ' '), false);
  assert.equal(key(other.contentEl, 'ArrowRight'), false); assert.equal(key(popDoc.body, 'ArrowLeft'), false);
  workspace.activeLeaf = leaves[1]; assert.equal(key(doc.body, ' '), false);
  assert.equal(key(doc.body, 'ArrowRight'), false); assert.equal(key(other.contentEl, 'ArrowLeft'), false);
  workspace.activeLeaf = { view: { getViewType: () => 'markdown', contentEl: view.contentEl } };
  assert.equal(key(doc.body, 'ArrowRight'), false);
  workspace.activeLeaf = leaves[2];
  assert.equal(key(doc.body, ' '), false); assert.equal(key(popDoc.body, ' '), true);
  assert.equal(key(doc.body, 'ArrowRight'), false); assert.equal(key(popDoc.body, 'ArrowRight'), true);
  assert.equal(plugin.currentAudio.currentTime, 22);
  assert.equal(plugin.currentAudio.paused, true);
  leaves.pop(); manager.sync(); assert.equal(key(popDoc.body, ' '), false);
  assert.equal(key(popDoc.body, 'ArrowRight'), false);
  workspace.activeLeaf = leaves[0]; assert.equal(key(doc.body, 'ArrowLeft'), true); assert.equal(plugin.currentAudio.currentTime, 17);
  manager.destroy(); assert.equal(key(doc.body, ' '), false); assert.equal(key(doc.body, 'ArrowLeft'), false);
});

test('switching to a Markdown preview with its own toolbar restores the document keys during PDF playback', () => {
  const { toolbar, plugin, view, dom, manager, key, calls } = keyboardFixture();
  try {
    plugin.activeSession.sourceKind = 'pdf'; plugin.activeSession.filePath = 'Examples/one.pdf';
    const paragraph = view.contentEl.querySelector('p'); paragraph.tabIndex = 0; paragraph.focus();
    for (const name of ['ArrowLeft', 'ArrowRight', ' ']) assert.equal(key(paragraph, name).defaultPrevented, false);
    paragraph.blur();
    assert.equal(key(dom.window.document.body, 'ArrowLeft').defaultPrevented, false);
    assert.deepEqual(calls, []);
    // Explicitly focused playback controls still operate the current session.
    toolbar.root.focus(); assert.equal(key(toolbar.root, 'ArrowRight').defaultPrevented, true);
    assert.deepEqual(calls, [5]);
  } finally { manager.destroy(); dom.window.close(); }
});

test('opening the player focuses it; arrows seek five seconds even on its timeline and keep paused audio paused', t => {
  const { plugin, view, manager, doc, key } = pdfKeysFixture(t);
  const audio = plugin.currentAudio;
  audio.paused = plugin.pauseRequested = plugin.readerState.isPaused = true;
  manager.actions.get(view).click();
  const bar = manager.toolbars.get(view);
  assert.equal(doc.activeElement, bar.root);
  assert.equal(key(doc.activeElement, 'ArrowRight'), true); assert.equal(audio.currentTime, 22);
  bar.progress.focus();
  assert.equal(key(bar.progress, 'ArrowLeft'), true); assert.equal(audio.currentTime, 17);
  assert.equal(key(bar.progress, 'ArrowLeft', { repeat: true }), true); assert.equal(audio.currentTime, 12);
  assert.equal(doc.activeElement, bar.progress); assert.equal(audio.paused, true);
  assert.equal(key(bar.progress, 'ArrowRight', { shiftKey: true }), false); assert.equal(audio.currentTime, 12);
  assert.equal(key(bar.progress, 'Home'), false);
  bar.progress.blur();
  bar.moreButton.dispatchEvent(new doc.defaultView.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
  assert.equal(doc.activeElement, bar.moreButton);
  assert.equal(key(doc.activeElement, 'ArrowRight'), true); assert.equal(audio.currentTime, 17);
  view.contentEl.querySelector('.pdf-viewer-container').focus();
  assert.equal(key(doc.activeElement, 'ArrowRight'), true); assert.equal(audio.currentTime, 22);
  bar.root.focus();
  plugin.readerState.canSeek = false; plugin.currentAudio = null;
  assert.equal(key(bar.root, 'ArrowLeft'), false);
});

test('playback button clicks focus the toolbar without losing the captured source selection', () => {
  const f = keyboardFixture(), { toolbar, view, dom, plugin, calls } = f;
  f.setMode('source');
  const range = dom.window.document.createRange(); range.selectNodeContents(view.contentEl.querySelector('p')); dom.window.getSelection().addRange(range);
  const selection = { selectedText: 'Original text.' }; plugin.captureMarkdownReadingSelection = () => selection;
  toolbar.forward.dispatchEvent(new dom.window.MouseEvent('pointerdown', { button: 0, bubbles: true, cancelable: true })); toolbar.forward.click();
  assert.equal(dom.window.document.activeElement, toolbar.root);
  assert.equal(toolbar.selection, selection);
  f.key(toolbar.root, 'ArrowRight'); assert.deepEqual(calls, [5, 5]);
  toolbar.read('from-selection'); assert.equal(f.requests[0][2], selection);
  f.manager.destroy(); dom.window.close();
});

test('native toolbar preserves the original note, images, selected DOM and closes without stopping audio', () => {
  const { dom, view, plugin, manager, toolbar } = fixture();
  const content = view.contentEl, paragraph = content.querySelector('p'), image = content.querySelector('img');
  const range = dom.window.document.createRange(); range.selectNodeContents(paragraph); dom.window.getSelection().addRange(range);
  const progress = toolbar.progress;
  for (let i = 0; i < 10; i++) { plugin.readerState.progress = i / 10; manager.render(); }
  assert.equal(toolbar.progress, progress); assert.equal(dom.window.getSelection().toString(), 'Original text.');
  manager.toggle(view);
  assert.equal(content.querySelector('img'), image); assert.equal(content.querySelector('p'), paragraph);
  assert.equal(content.parentElement.querySelector('.note-reader-native-toolbar'), null);
  manager.destroy();
});

test('browsing the outline never synthesizes; section playback includes children and excludes its next peer', async () => {
  const { dom, toolbar, requests, locations } = fixture();
  toolbar.heading.value = '1'; toolbar.heading.dispatchEvent(new dom.window.Event('change'));
  assert.equal(requests.length, 0); assert.equal(locations.length, 1);
  await toolbar.readHeading(false);
  assert.equal(requests[0][0], '## One\n\nFirst.\n\n### Child\n\nChild.\n\n');
  assert.equal(requests[0][2].sourceOffset, requests[0][2].sourceText.indexOf('## One'));
  await toolbar.readHeading(true); assert.match(requests[1][0], /Last\.$/);
});

test('editing after selecting a heading rejects stale section playback', async () => {
  const { toolbar, change, requests } = fixture(); toolbar.heading.value = '1'; change('Completely new text.');
  await toolbar.readHeading(false); assert.equal(requests.length, 0); assert.equal(toolbar.entries.length, 0);
});

test('progress drag waits for commit and keeps its value during playback updates', () => {
  const { dom, toolbar, plugin } = fixture(); let jumps = [];
  plugin.activeSession = { id: 1, chunks: ['One.', 'Two.', 'Three.'], currentChunkIndex: 0 };
  plugin.readerState = { currentChunk: 1, totalChunks: 3, canNextChunk: true, progress: 0 };
  plugin.jumpToAdjacentChunk = value => jumps.push(value);
  plugin.isActive = session => session === plugin.activeSession;
  plugin.seekToProgress = PluginClass.prototype.seekToProgress;
  toolbar.render();
  toolbar.progress.value = '800'; toolbar.progress.dispatchEvent(new dom.window.Event('input')); toolbar.render();
  assert.equal(toolbar.progress.value, '800'); assert.deepEqual(jumps, []);
  toolbar.progress.dispatchEvent(new dom.window.Event('pointerup'));
  toolbar.render(); assert.equal(toolbar.progress.value, '800');
  toolbar.progress.dispatchEvent(new dom.window.Event('change')); assert.deepEqual(jumps, [2]);
  toolbar.destroy(); dom.window.close();
});

test('toolbar progress seeks within the current segment instead of restarting it', () => {
  const { dom, toolbar, plugin, manager } = fixture(), times = [];
  plugin.activeSession = { chunks: Array(10).fill('Public text.') };
  plugin.readerState = { currentChunk: 3, totalChunks: 10, canSeek: true, progress: 0.21 };
  plugin.currentAudio = { duration: 100 };
  plugin.getSegmentTiming = () => ({ duration: 100, current: 10 });
  plugin.isActive = session => session === plugin.activeSession;
  plugin.seekToProgress = PluginClass.prototype.seekToProgress;
  plugin.seekCurrentSegmentToTime = value => { times.push(value); return true; };
  plugin.jumpToAdjacentChunk = () => assert.fail('Same segment must not jump');
  toolbar.render();
  toolbar.progress.dispatchEvent(new dom.window.Event('pointerdown'));
  toolbar.progress.value = '280';
  toolbar.progress.dispatchEvent(new dom.window.Event('input'));
  toolbar.progress.dispatchEvent(new dom.window.Event('pointerup'));
  plugin.readerState.progress = 0.22; toolbar.render();
  assert.equal(toolbar.progress.value, '280');
  toolbar.progress.dispatchEvent(new dom.window.Event('change'));
  assert.equal(times.length, 1); assert.ok(Math.abs(times[0] - 80) < 0.001);
  toolbar.progress.value = '250';
  toolbar.progress.dispatchEvent(new dom.window.Event('input'));
  toolbar.progress.dispatchEvent(new dom.window.Event('change'));
  assert.ok(Math.abs(times[1] - 50) < 0.001);
  manager.destroy(); dom.window.close();
});

test('toolbar discards an uncommitted progress selection when the reading session changes', () => {
  const { dom, toolbar, plugin, manager } = fixture(), seeks = [];
  plugin.activeSession = { chunks: ['One.', 'Two.'] };
  plugin.seekToProgress = value => seeks.push(value);
  toolbar.progress.dispatchEvent(new dom.window.Event('pointerdown'));
  toolbar.progress.value = '700'; toolbar.progress.dispatchEvent(new dom.window.Event('input'));
  plugin.activeSession = { chunks: ['Another document.'] };
  toolbar.progress.dispatchEvent(new dom.window.Event('change'));
  assert.deepEqual(seeks, []);
  toolbar.progress.dispatchEvent(new dom.window.Event('pointerdown'));
  toolbar.progress.value = '500'; toolbar.progress.dispatchEvent(new dom.window.Event('input'));
  toolbar.progress.dispatchEvent(new dom.window.Event('pointercancel'));
  assert.equal(toolbar.isScrubbing(), false);
  assert.deepEqual(seeks, []);
  manager.destroy(); dom.window.close();
});

test('PDF toolbar reuses playback and scope actions without changing PDF content or invoking Markdown', async () => {
  const dom = new JSDOM('<main><header></header><article><div class="pdf-container"><span>PDF words</span></div></article></main>');
  const doc=dom.window.document, file={path:'public.pdf',extension:'pdf',stat:{mtime:1}}, calls=[];
  const view={file,contentEl:doc.querySelector('article'),getViewType:()=> 'pdf',
    addAction(_icon,_label,callback){const el=doc.createElement('button');doc.querySelector('header').append(el);el.onclick=callback;return el;}};
  const context={filePath:file.path,fileMtime:1,pageNumber:2,selectedText:'PDF words',
    selectionLayout:[{pageNumber:2,viewport:{width:600,height:800},items:[
      {str:'PDF words',width:60,height:12,transform:[12,0,0,12,40,700]}]}]};
  const plugin={settings:{},readerState:{},app:{workspace:{getLeavesOfType:type=>type==='pdf'?[{view}]:[]}},
    runUserAction:(_label,action)=>action(),getPdfSelectionForFile:()=>context,
    readPdfRange:PluginClass.prototype.readPdfRange,withPdfSelectionMath:PluginClass.prototype.withPdfSelectionMath,
    captureMarkdownReadingSelection:()=>assert.fail('PDF must not use the editor'),
    readCurrentPdf:async(...args)=>calls.push(['pdf',...args]),startReading:async(...args)=>calls.push(['selection',...args]),
    openPdfOutline:f=>calls.push(['outline',f]),stopReading:()=>assert.fail('Hiding toolbar must not stop reading')};
  const manager=new NativeToolbarManager(plugin);manager.sync();manager.toggle(view);
  const toolbar=manager.toolbars.get(view), span=view.contentEl.querySelector('span');
  toolbar.captureSelection();await toolbar.read('entire');await toolbar.read('from-selection');await toolbar.read('selection');
  assert.equal(calls[0][1],file);assert.deepEqual(calls[0][2],{keepControls:true});assert.equal(calls[1][2].keepControls,true);
  assert.deepEqual(calls[1][2].selectionContext,{...context,strictMatch:true});assert.equal(calls[2][1],'PDF words');
  assert.equal(calls[2][3].pdfSelection,context); assert.equal(calls[2][3].skipReadingPosition,true);
  plugin.lastPdfSelection=context;
  span.dispatchEvent(new dom.window.MouseEvent('pointerdown',{button:0,bubbles:true}));
  assert.equal(toolbar.selection,null);assert.equal(plugin.lastPdfSelection,null);
  toolbar.outlineButton.click();assert.equal(calls[3][0],'outline');
  file.stat.mtime=2;await toolbar.read('from-selection');assert.equal(calls.length,4);
  toolbar.selection = null; plugin.getPdfSelectionForFile = () => null;
  await toolbar.read('glossary'); await toolbar.read('footnotes');
  assert.deepEqual(calls.slice(4).map(call=>call[2]),[{contentScope:'glossary',keepControls:true},{contentScope:'footnotes',keepControls:true}]);
  assert.deepEqual([...toolbar.scope.options].map(option=>option.value),['entire','selection','from-selection','glossary','footnotes']);
  plugin.settings.settingsLanguage='chinese';toolbar.scope.value='glossary';toolbar.render();
  assert.equal(toolbar.readScope.getAttribute('aria-label'),'仅朗读术语表（整篇 PDF）');
  toolbar.scope.value='footnotes';toolbar.render();
  assert.equal(toolbar.readScope.getAttribute('aria-label'),'仅朗读脚注（整篇 PDF）');
  manager.toggle(view);assert.equal(view.contentEl.querySelector('span'),span);manager.destroy();
});
