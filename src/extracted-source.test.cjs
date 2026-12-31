'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const { PDFDocument } = require('pdf-lib');

test('PDF reading, export and rendered HTML keep visible markers; Markdown still filters them', async () => {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await PDFDocument.create();
  const input = [['First 100%% done.', 'Keep this line.'], ['Middle page.'],
    ['Literal <!-- opener.', 'Keep the end.'], ['Last page.']];
  for (const lines of input) {
    const page = doc.addPage([630,790]);
    lines.forEach((str,i)=>page.drawText(str,{x:48,y:650-i*24,size:12}));
  }
  const bytes = await doc.save();
  const mock = new Proxy({ loadPdfJs: async () => ({
    OPS:lib.OPS, getDocument:({data})=>lib.getDocument({data,verbosity:0,useSystemFonts:true})
  }) }, { get:(o,id)=>o[id] || class {} });
  const artifact = require.resolve('../main.js'), loaded = new Module(artifact, module);
  loaded.require = id => id === 'obsidian' ? mock : require(id);
  loaded._compile(fs.readFileSync(artifact,'utf8'),artifact);
  const plugin = new loaded.exports.default();
  plugin.settings = {stripMarkdown:true,readingProfile:'everyday'};
  plugin.app = {vault:{readBinary:async()=>bytes.slice()}};
  const text = await plugin.extractPdfText({extension:'pdf',stat:{size:bytes.length}}, {kind:'pdf-progressive'},
    {isCurrent:()=>true,reportProgress:false});
  const lines = input.flat();
  for (const value of [plugin.preparePdfPageSpeechText(text), plugin.prepareHtmlSpeechText(text)]) {
    for (const line of lines) assert.ok(value.includes(line),line);
  }
  assert.equal(plugin.sanitizeAudioExportText('Visible. %% omit %% End.'), 'Visible. End.');
});
