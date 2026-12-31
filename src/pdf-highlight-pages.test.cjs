'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PdfHighlightPageStore } = require('./pdf-highlight-pages');

const page = n => ({ items:[{str:'Sample ' + n, transform:[12,0,0,12,40,700]}], mathChanges:[] });

test('a two-page window survives forward extraction, cold reads and a backward seek', () => {
  const pages = new PdfHighlightPageStore(2);
  pages.protect(4);
  const first = page(4), next = page(5);
  pages.set(4,first).set(5,next);
  for (let n=6; n<=120; n++) {
    pages.set(n,page(n));
    assert.equal(pages.size,2);
  }
  const bytes = pages.packed.get(7);
  assert.ok(bytes);
  assert.deepEqual(pages.get(7),page(7));
  assert.strictEqual(pages.packed.get(7),bytes);
  assert.strictEqual(pages.get(4),first);
  assert.strictEqual(pages.get(5),next);
  pages.protect(85);
  const current = pages.get(85), following = pages.get(86);
  assert.deepEqual(current,page(85));
  assert.deepEqual(following,page(86));
  pages.set(121,page(121));
  assert.strictEqual(pages.get(85),current);
  assert.strictEqual(pages.get(86),following);
  pages.protect(4);
  assert.deepEqual(pages.get(4),first);
  assert.deepEqual(pages.get(5),next);
  assert.equal(pages.size,2);
});

test('the unprotected slots stay LRU and replacing, deleting and clearing release snapshot bytes', () => {
  const pages = new PdfHighlightPageStore(4);
  pages.protect(1);
  for (let n=1; n<=4; n++) pages.set(n,page(n));
  pages.get(3);
  pages.set(5,page(5));
  assert.ok(pages.packed.has(4));
  assert.ok(pages.packedBytes > 0);
  assert.equal(pages.delete(4),true);
  assert.equal(pages.delete(4),false);
  assert.equal(pages.packedBytes,0);
  pages.set(6,page(6));
  pages.set(3,page(30));
  assert.deepEqual(pages.get(3),page(30));
  assert.equal(pages.packedBytes,[...pages.packed.values()].reduce((n,v)=>n+v.byteLength,0));
  pages.clear();
  assert.equal(pages.size,0);
  assert.equal(pages.packedBytes,0);
  for (let n=1; n<=5; n++) pages.set(n,page(n));
  assert.ok(pages.packed.has(1));
});

test('compressed memory stays bounded without evicting either protected page', () => {
  const pages = new PdfHighlightPageStore(2,256);
  pages.protect(1);
  const first = page(1), next = page(2);
  pages.set(1,first).set(2,next);
  for (let n=3; n<=200; n++) {
    pages.set(n,page(n));
    assert.ok(pages.packedBytes <= 256);
  }
  assert.equal(pages.has(3),false);
  assert.equal(pages.get(3),undefined);
  assert.deepEqual(pages.get(200),page(200));
  assert.strictEqual(pages.get(1),first);
  assert.strictEqual(pages.get(2),next);
});

test('progressive extraction writes completed pages once without reading cold snapshots back', async () => {
  const Module = require('node:module');
  const pdf = { numPages:24, getPage:async n=>({
    getViewport:()=>({width:600,height:800}),
    getTextContent:async()=>({items:page(n).items.map(item=>({...item,width:100,height:12}))}),
  }) };
  const obsidian = new Proxy({loadPdfJs:async()=>({getDocument:()=>({promise:Promise.resolve(pdf)})})},
    {get:(target,key)=>target[key] || class {}});
  const load = Module._load;
  let plugin;
  try {
    Module._load = function(name,...args) { return name === 'obsidian' ? obsidian : load.call(this,name,...args); };
    plugin = Object.create(require('./main').default.prototype);
  } finally { Module._load = load; }
  plugin.settings = {pdfSkipHeaders:false};
  plugin.app = {vault:{readBinary:async()=>new ArrayBuffer(4)}};
  const writes = [];
  const pages = new class extends PdfHighlightPageStore {
    get() { assert.fail('extractor read back a highlight page'); }
    set(n,value) {
      assert.ok(Array.isArray(value.mathChanges));
      writes.push(n);
      return super.set(n,value);
    }
  }(2);
  const session = {kind:'pdf-progressive',pdfHighlightPages:pages,chunkPageNumbers:[3,8],currentChunkIndex:0};
  await plugin.extractPdfText({extension:'pdf',stat:{size:4}},session,{
    reportProgress:false,isCurrent:()=>true,startPageNumber:3,
    onPageText(_, {pageNumber}) {
      if (pageNumber === 7) {
        assert.deepEqual([...pages.active.keys()],[3,4]);
        session.currentChunkIndex = 1;
      }
    },
  });
  assert.deepEqual(writes,Array.from({length:22},(_,i)=>i+3));
  assert.deepEqual([...pages.active.keys()],[8,9]);
  assert.deepEqual(PdfHighlightPageStore.prototype.get.call(pages,20).mathChanges,[]);
});
