'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { extractPdfTextLayout } = require('@laginae/note-reader-core');
const { separateAbstract, paperChanges, mergePaperChanges } = require('./pdf-paper');
const { pdfMathChanges, applyPdfMathChanges } = require('./pdf-math');
const ops = {save:1,transform:2,constructPath:3,restore:4,paintFormXObjectBegin:5,showText:6,paintFormXObjectEnd:7,moveTo:8,lineTo:9};
const item = (str,x,y,width=40,fontName='body')=>({str,transform:[10,0,0,10,x,y],width,height:10,fontName});
const layoutOf = items=>extractPdfTextLayout(items,{viewport:{width:500,height:700}});
const layoutFor = items=>{
  const lines=items.map(i=>({text:i.str,xMin:i.transform[4],xMax:i.transform[4]+i.width,y:i.transform[5]}));
  return {lines,text:lines.map(l=>l.text).join('\n'),twoColumn:true,pageWidth:500};
};
const speech = (layout,items,settings={})=>applyPdfMathChanges(layout.text,pdfMathChanges(layout,items,settings,{math:'CMMI10'}));
test('a numbered multi-part display survives reordered column fragments as one omission',()=>{
  const items=[item('First explanation.',20,600,440),item('x = y',190,575,40,'math'),item('∑',205,560,8,'math'),
    item('h = 0',207,551,25,'math'),item('(7a)',442,575,18),item('z = u',258,560,32,'math'),item('(7b)',442,560,18),
    item('Final explanation.',20,520,440)];
  const layout=layoutFor(items);
  assert.equal(speech(layout,items).replace(/\s+/g,' '),'First explanation. Formula. Final explanation.');
  assert.equal(speech(layout,items,{academicSkipNotice:false}).replace(/\s+/g,' '),'First explanation. Final explanation.');
  assert.match(speech(layout,items,{academicMathMode:'all'}),/x equals y/);
});
test('logical conjunctions do not expose the middle of a long display or eat nearby prose',()=>{
  const items=[item('Rain or shine in January.',20,600,440),item('m = x > y',90,570,80,'math'),item('or',181,570,12),
    item('f(t) > z',202,570,80,'math'),item('or',290,570,12),item('g(t) < r',310,570,80,'math'),item('(5)',451,570,15),
    item('See Eqs. (7a)–(7b) for details (optional).',20,530,440)];
  const s=speech(layoutOf(items),items);
  assert.match(s,/Rain or shine in January\.\s+Formula\.\s+See equations 7 a to 7 b for details \(optional\)\./);
  assert.doesNotMatch(s,/open parenthesis|greater than|\(5\)/);
  assert.match(speech(layoutOf(items),items,{academicMathStyle:'verbose'}),/Eqs\. \(7a\)/);
});
test('a short display keeps the relation but not its detached tag; a parenthesized operand remains audible',()=>{
  const items=[item('Short example.',20,600,440),item('u = v',130,570,40,'math'),item('(4d)',430,570,22),item('Another sentence.',20,530,440)];
  const result=speech(layoutOf(items),items);
  assert.match(result,/u equals v/); assert.doesNotMatch(result,/4d|Formula/);
  const near=[items[0],item('u =',130,570,18,'math'),item('(4)',149,570,18,'math'),items[3]];
  assert.match(speech(layoutOf(near),near),/4/);
});
test('a parallel keyword rail stays together without modifying ordinary columns',()=>{
  const items=[item('Article info',25,600,80),item('A B S T R A C T',190,600,100),
    item('Keywords:',25,580),item('A short account',190,580,265),item('Markets',25,565),item('of a town.',190,565,250)];
  const layout=layoutOf(items), original=layout.text;
  const split=separateAbstract(layout,items);
  assert.match(split.text,/Keywords:\nMarkets\nA B S T R A C T\nA short account\nof a town/);
  assert.equal(layout.text,original);
  const other=layoutOf(items.slice(2)); assert.equal(separateAbstract(other,items.slice(2)),other);
});
function operators(entries) {
  return {fnArray:entries.map(e=>e[0]),argsArray:entries.map(e=>e[1])};
}
test('vector labels require an exact form match and a separate caption',()=>{
  const items=[item('Preceding paragraph.',30,650,420),item('North',60,570),item('South',220,540),item('West',100,520),
    item('Figure 8: A map.',30,498,410),item('Continued prose.',30,450,450)];
  const list=operators([[5],...[1,2,3,4].map(()=>[3]),...items.slice(1,4).map(i=>[6,[[{unicode:i.str}]]]),[7]]);
  const layout=layoutOf(items),paper=paperChanges(layout,items,list,ops,{});
  assert.equal(paper.size,3);
  const edits=mergePaperChanges(layout,paper,[],layout.text);
  assert.equal(applyPdfMathChanges(layout.text,edits).replace(/\s+/g,' '),'Preceding paragraph. Figure 8: A map. Continued prose.');
  assert.equal(paperChanges(layoutOf(items.slice(0,4)),items.slice(0,4),list,ops,{}).size,0);
  list.argsArray[5][0][0].unicode='Different';
  assert.equal(paperChanges(layout,items,list,ops,{}).size,0);
});
function grid(merged=false) {
  const items=[item('Table 4',20,660),item('Products',20,610),item('Stock',160,610),item('Town',300,610),
    item('Pencil',20,580),item('12',160,580),item('Harbor',300,merged?563:580),
    item('Paper',20,550),item('19',160,550),...merged?[]:[item('Hill',300,550)],item('More prose.',20,490,430)];
  const entries=[];
  for (const y of merged?[630,600,565,530]:[630,600,530]) for (const x of [15,155,295]) {
    if (y===565&&x===295) continue;
    entries.push([1],[2,[1,0,0,1,x,y]],[3,[20,[new Float32Array([0,0,0,1,140,0])]]],[4]);
  }
  const layout=layoutOf(items);
  function format(settings,range=layout.text) {
    const paper=paperChanges(layout,items,operators(entries),ops,settings);
    return applyPdfMathChanges(range,mergePaperChanges(layout,paper,[],range));
  }
  return {format,layout,entries};
}
test('drawn column boundaries restore rows, preserve captions, and honor repeated headers and skip',()=>{
  const {format,layout,entries}=grid();
  assert.match(format({academicTableRepeatHeaders:false}),/Table columns: Products; Stock; Town\.\s*Row 1\. Pencil; 12; Harbor\.\s*Row 2\. Paper; 19; Hill\./);
  assert.match(format({academicTableRepeatHeaders:true}),/Row 2\. Products: Paper; Stock: 19; Town: Hill/);
  assert.equal(format({academicTableMode:'skip'}).replace(/\s+/g,' '),'Table 4 More prose.');
  const range=layout.text.slice(layout.text.indexOf('Paper'));
  assert.equal(format({},range),range);
  entries.splice(-4);
  assert.equal(format({}),layout.text);
});
test('a two-page table never pulls cells from the other page into a partial selection',()=>{
  const first=grid(),second=grid();
  const settings={academicTableRepeatHeaders:false};
  const before=first.layout.text.slice(first.layout.text.indexOf('Paper'));
  const after=second.layout.text.slice(0,second.layout.text.indexOf('Pencil')).trimEnd();
  assert.equal(first.format(settings,before),before);
  assert.equal(second.format(settings,after),after);
  const full=first.format(settings)+'\n'+second.format(settings);
  assert.equal((full.match(/Table columns:/g)||[]).length,2);
  assert.equal((full.match(/Row 2\./g)||[]).length,2);
});
test('a missing interior ruling extends the centered cell across rows',()=>{
  const {format}=grid(true);
  const s=format({academicTableRepeatHeaders:false});
  assert.match(s,/Pencil; 12; Harbor/);
  assert.match(s,/Paper; 19; Harbor/);
});
