'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { JSDOM } = require('jsdom');
const { parseChatTranscript, selectChatText } = require('./copilot-chat');

const load = Module._load;
let main;
try {
  const mock = { Plugin: class {}, Modal: class {}, Notice: class {}, ItemView: class {}, PluginSettingTab: class {} };
  Module._load = function (name, ...args) { return name === 'obsidian' ? mock : load.call(this, name, ...args); };
  main = require('./main.js');
} finally { Module._load = load; }

function fixture(stripMarkdown) {
  return Object.assign(new main.default(), {
    settings: { stripMarkdown, academicTableMode: 'skip', academicMathMode: 'skip', academicSkipNotice: false },
    getSpeechConfiguration: () => ({ chunkLimits: [500], engineLabel: 'Mock', speechEngine: 'system-tts' }),
    stopReading: async () => {}, updateStatus() {}, writeRuntimeLog: async () => {},
    createSpeechSession: chunks => ({ chunks }),
    runSpeechSession: async function (session) { this.spoken = session.chunks.join(' '); },
  });
}

const visible = 'Formula $x+2$ [12] (example) %% literal %% <!-- visible --> end.';

for (const strip of [true, false]) {
  test('Copilot selection, export formatter and speech queue agree, strip=' + strip, async () => {
    const p = fixture(strip);
    const raw = '**user**: %% PRIVATE\n[Timestamp: first]\n**ai**: PRIVATE %% **Public** $x+2$ [12].\n[Timestamp: last]';
    const { text } = selectChatText(parseChatTranscript(raw));
    const exported = main.__test.selectMarkdownAudioExportText(raw, raw.split('\n')[2].slice(8), { line: 2, ch: 8 }, 'selection', strip);
    const preview = p.sanitizeAudioExportText(text);
    assert.equal(p.sanitizeAudioExportText(exported), preview);
    assert.doesNotMatch(preview, /PRIVATE/);
    assert.equal(preview.includes('**Public**'), !strip);
    await p.startReading(text, 'Example', { sourceKind: 'copilot', skipReadingPosition: true });
    assert.equal(p.spoken, preview);
  });

  test('HTML, web and OCR preserve visible comment markers, strip=' + strip, async () => {
    const p = fixture(strip);
    const expected = p.prepareHtmlSpeechText('  ' + visible + '\r\n');
    assert.match(expected, /%% literal %% <!-- visible --> end/);
    assert.equal(expected.includes('$x+2$'), !strip);
    if (!strip) assert.equal(expected, visible);
    for (const sourceKind of ['html', 'web', 'ocr']) {
      await p.startReading(visible, 'Example', { sourceKind, plainText: true, pdfText: sourceKind === 'ocr' });
      assert.equal(p.spoken, expected, sourceKind);
    }
  });
}

test('disabled cleanup preserves HTML and web table cells without exposing hidden DOM content', async t => {
  const p = fixture(false);
  const html = '<main><table><tr><td>Public $x+2$ [12]</td><td hidden>PRIVATE</td></tr></table>'
    + '<script>PRIVATE</script><!-- PRIVATE --><p aria-hidden="true">PRIVATE</p></main>';
  const dom = new JSDOM(html);
  t.after(() => dom.window.close());
  p.app = { vault: { cachedRead: async () => html } };
  p.observeWebPages = () => {};
  p.getWebPageState = () => ({ revision: 1 });
  p.isWebPageContextCurrent = () => true;
  const web = await p.getWebPageContext({ mode: 'reader', url: 'https://example.test/', readerView: dom.window.document.querySelector('main') });
  for (const text of [await p.getHtmlFileText({ extension: 'html' }), web.documentText]) {
    assert.ok(text.includes('Public $x+2$ [12]'));
    assert.doesNotMatch(text, /PRIVATE/);
  }
});

test('Focus selection and from-selection reuse displayed text, even after changing cleanup settings', async () => {
  const p = fixture(true);
  p.prepareHtmlSpeechText = () => assert.fail('Focus text must not be processed twice');
  const view = { model: {}, getSelectionContext: () => ({
    text: 'Before. ' + visible + ' After.', startOffset: 8, selectedText: visible,
  }) };
  await p.readDocumentSelection(view, 'selection');
  assert.equal(p.spoken, visible);
  await p.readDocumentSelection(view, 'from-selection');
  assert.equal(p.spoken, visible + ' After.');
});
