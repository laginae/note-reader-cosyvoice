'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { recordPreparation, transitionLimit, splitBridge } = require('../src/adaptive-audio');
const { markPaused, cancelRewind, resumeWithContext, buildRhythm, paceParts, waitForGap } = require('../src/listening-comfort');
const { timeline, invalidateEstimate } = require('../src/playback-estimate');
const { bufferedEnd, previewText, bindScrub } = require('../src/timeline-ui');
const { mergeTerm, selectedTerm, registerPronunciation } = require('../src/pronunciation');
const { applyTerms } = require('../src/speech-options');

test('bridge responds only to short cover, slower synthesis and fast playback; no hard sentence cuts',()=>{
  const costs=[];
  recordPreparation(costs,4700,44);assert.equal(transitionLimit(costs,1.75,10),0);
  recordPreparation(costs,4800,44);
  assert.equal(transitionLimit(costs,1,10),0);assert.equal(transitionLimit(costs,1.75,20),0);
  const limit=transitionLimit(costs,1.75,10);
  assert.equal(limit,132);
  const sentence='词'.repeat(43)+'。';
  const parts=splitBridge(sentence.repeat(6),limit);
  assert.equal(parts[0].length,132);assert.equal(parts.join(''),sentence.repeat(6));
  assert.equal(splitBridge('word '.repeat(64),limit).length,1);
  for(let i=0;i<15;i++)recordPreparation(costs,600,100);
  assert.equal(costs.length,12);assert.equal(transitionLimit(costs,1.75,12),0);
});

test('delayed resume rewinds once, never after a manual seek, short pause, or audio change',()=>{
  const audio={currentTime:7};
  markPaused(audio,100);resumeWithContext(audio,2,30099);assert.equal(audio.currentTime,7);
  markPaused(audio,100);markPaused(audio,110);resumeWithContext(audio,2,30100);assert.equal(audio.currentTime,5);
  resumeWithContext(audio,2,70100);assert.equal(audio.currentTime,5);
  markPaused(audio,0);audio.currentTime=3;resumeWithContext(audio,2,60000);assert.equal(audio.currentTime,3);
  markPaused(audio,0);cancelRewind(audio);resumeWithContext(audio,2,60000);assert.equal(audio.currentTime,3);
  markPaused(audio,0);resumeWithContext({currentTime:3},2,60000);assert.equal(audio.currentTime,3);
  markPaused(audio,0);resumeWithContext(audio,0,60000);assert.equal(audio.currentTime,3);
  audio.currentTime=.4;markPaused(audio,0);resumeWithContext(audio,1,60000);assert.equal(audio.currentTime,0);
});

test('natural phrasing uses verified structural boundaries without changing source or inventing PDF pauses', async ()=>{
  const raw='Chapter\nA paragraph\nFirst\nSecond\nFormula.\nLast.';
  const blocks=raw.split('\n').map((text,i)=>({text,speech:text.replace(/\s/g,''),kind:['heading','paragraph','list','list','formula','paragraph'][i]}));
  const [markers]=buildRhythm([raw],blocks);
  const parts=paceParts([{source:raw,text:raw}],markers,200);
  assert.equal(parts.length,1);assert.equal(parts[0].source,raw);
  assert.equal(parts[0].text,'Chapter.\n\nA paragraph.\nFirst;\nSecond;\nFormula.\n\nLast.');
  assert.equal(paceParts([{source:raw,text:raw}],markers,raw.length)[0].text,raw);
  assert.equal(buildRhythm(['Different'],blocks),null);
  const wrapped='A soft\nline break';
  assert.equal(paceParts([{source:wrapped,text:wrapped}],null,100)[0].text,wrapped);
  assert.equal(paceParts([{source:'公式。',text:'公式。'}],null,100)[0].gap,230);
  const owner={}; assert.equal(waitForGap(owner,Date.now()-1),null);
  const gap=waitForGap(owner,Date.now()+300);owner.cancelGap();await gap;
  assert.equal(owner.cancelGap,null);
});

test('preview uses heading, page and elapsed time; drag holds the original timeline and never synthesizes',()=>{
  const dom=new JSDOM('<section><input type="range" max="1000"></section>');
  const slider=dom.window.document.querySelector('input');
  const s={chunks:['First.','Second.','Third public example.'],audioDurations:{0:10,1:20,2:70},chunkPageNumbers:[1,2,8],
    pdfOutline:{pages:[{number:8,text:'Section 3. Third public example.'}],entries:[{page:8,offset:0,title:'Section 3'}]}};
  const actions=[];
  const content=previewText(s,timeline(s),.5,2,true);
  assert.match(content.label,/0:25.*8.*Section 3/);assert.equal(content.excerpt,'Third public example.');
  const repeated={...s,pdfOutline:{...s.pdfOutline,pages:[{number:8,text:'Third public example. Third public example.'}]}};
  assert.match(previewText(repeated,timeline(s),.5,2,true).label,/第 8 页 · 第 3 段/);
  const emit=name=>slider.dispatchEvent(new dom.window.Event(name));
  bindScrub(slider,{session:()=>s,rate:()=>2,chinese:()=>true,commit:(value,prefix)=>actions.push([value,prefix.at(-1)]),release(){}});
  emit('pointerdown');slider.value='500';emit('input');
  assert.deepEqual(actions,[]);
  assert.match(dom.window.document.querySelector('.cozy-timeline-preview').textContent,/Third/);
  s.audioDurations[0]=150;invalidateEstimate(s,0);timeline(s);
  emit('change');assert.deepEqual(actions,[[.5,100]]);
  assert.equal(dom.window.document.querySelector('.cozy-timeline-preview'),null);
  dom.window.close();
});

test('buffer display stops at a missing or in-flight part, not a later ready segment',()=>{
  const s={chunks:['ab','c','d'],audioParts:[['a','b'],['c'],['d']],partDurations:{'0:0':2,'0:1':8},audioDurations:{0:10,1:20,2:70}};
  assert.equal(bufferedEnd(s,0,0,(i,p)=>i===0&&p===0),.02);
  assert.equal(bufferedEnd(s,0,0,i=>i!==1),.1);
  assert.equal(bufferedEnd(s,0,1,()=>true),1);
  assert.equal(bufferedEnd(s,0,0,()=>false),0);
});

test('quick dictionary updates are bounded, exact, and work next to Chinese characters',()=>{
  for(const value of ['https://example.org','bad\ninput','x=y','z'.repeat(81)])assert.equal(selectedTerm(value),'');
  const other='CPU = processor';
  assert.equal(mergeTerm(other,'AI','wrong\nrule'),null);
  const rules=mergeTerm(mergeTerm(other,'AI','old'),'AI','人工智能');
  assert.equal(rules,other+'\nAI = 人工智能');
  assert.equal(applyTerms('听AI工具和AIM。',{speechTermsEnabled:true,speechTerms:rules}),'听人工智能工具和AIM。');
});

test('pronunciation modal never saves on cancel, protects newer edits and does not send text for playback',async()=>{
  const dom=new JSDOM('<main/>'),root=dom.window.document.querySelector('main');
  dom.window.HTMLElement.prototype.createEl=function(tag,opts={}){const n=dom.window.document.createElement(tag);n.textContent=opts.text||'';this.append(n);return n;};
  root.createDiv=()=>root.createEl('div');root.empty=()=>root.replaceChildren();
  const plugin={app:{workspace:{}},settings:{speechTerms:'',settingsLanguage:'chinese'},addCommand(){},async saveSettings(){this.saved=true;}};
  registerPronunciation(plugin,class {open(){this.contentEl=root;this.onOpen()}close(){this.onClose()}},class {});
  plugin.editPronunciation('Demo');root.querySelector('button').click();
  assert.equal(plugin.saved,undefined);
  plugin.editPronunciation('Demo');root.querySelector('input').value='demo';plugin.settings.speechTerms='Demo = other';
  root.querySelectorAll('button')[1].click();assert.equal(plugin.saved,undefined);
  assert.equal(plugin.settings.speechTerms,'Demo = other');
  root.querySelector('button').click();plugin.editPronunciation('Demo');
  assert.equal(root.querySelector('input').value,'other');
  root.querySelector('input').value='demo';root.querySelectorAll('button')[1].click();
  await Promise.resolve();assert.equal(plugin.settings.speechTerms,'Demo = demo');assert.equal(plugin.settings.speechTermsEnabled,true);
  dom.window.close();
});
