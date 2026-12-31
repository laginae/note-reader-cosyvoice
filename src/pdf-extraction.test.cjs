'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

test('extractor samples each text layer once and never removes matching prose or digits',async()=>{
  const item=(str,y,height=10)=>({str,width:200,height,transform:[height,0,0,height,40,y]});
  const reads=[], drawings=[];
  const pdf={numPages:7,getPage:async n=>({
    getViewport:()=>({width:600,height:800}),
    async getTextContent(){
      reads.push(n);
      return {items:[item(n===1?'Cover':n%2?'Odd title':'Even title',770,8),item('Odd title',600),
        item('Value 1234567 includes Even title.',580),item(n===6?'Table 2':'Closing text.',450),item(String(n),20,8)]};
    },
    async getOperatorList(){ drawings.push(n); return {fnArray:[],argsArray:[]}; }
  })};
  const obsidian=new Proxy({loadPdfJs:async()=>({OPS:{constructPath:91},getDocument:()=>({promise:Promise.resolve(pdf)})})},
    {get:(target,key)=>target[key] || class {}});
  const old=Module._load;
  let plugin;
  try {
    Module._load=function(name,...args){return name==='obsidian'?obsidian:old.call(this,name,...args);};
    plugin=Object.create(require('./main').default.prototype);
  } finally { Module._load=old; }
  plugin.settings={pdfSkipHeaders:true};
  plugin.app={vault:{readBinary:async()=>new ArrayBuffer(4)}};
  const pages=[];
  await plugin.extractPdfText({extension:'pdf',stat:{size:4}}, {},
    {reportProgress:false,isCurrent:()=>true,onPageText:text=>pages.push(text)});
  assert.deepEqual(reads,[1,2,3,4,5,6,7]);
  assert.deepEqual(drawings,[6]);
  assert.ok(pages.slice(1).every(text=>text.startsWith('Odd title\nValue 1234567 includes Even title.')));
});
