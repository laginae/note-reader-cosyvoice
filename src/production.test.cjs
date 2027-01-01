'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');

function loadProduction() {
  const artifact = require.resolve('../main');
  const shipped = new Module(artifact, module);
  class Stub {}
  const obsidian = new Proxy({}, { get: () => Stub });
  shipped.require = id => {
    if (id === 'obsidian') return obsidian;
    if (id === 'https') return { request() { throw new Error('Unexpected online synthesis.'); } };
    return require(id);
  };
  shipped._compile(fs.readFileSync(artifact, 'utf8'), artifact);
  assert.deepEqual(Object.keys(shipped.exports), ['default']);
  return new shipped.exports.default();
}

async function fixture(t) {
  const plugin = loadProduction();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cozy-production-'));
  const dispose = [];
  const saved = { speechEngine:'system-tts', settingsLanguage:'chinese', miniOutlineTransparent:true,
    miniOutlineMode:'off', playbackSpeed:2.75, floatingButtonStyle:'standard', persistentAudioCache:false };
  Object.assign(plugin,{
    manifest: require('../manifest.json'),
    app: { vault:{ adapter:{ getBasePath:()=>root, getResourcePath:()=> 'sample' } },
      workspace:{ getActiveViewOfType:()=>null, getLeavesOfType:()=>[], on:()=>({}) }},
    addStatusBarItem:()=>({setText(){}}),
    addCommand(){}, addRibbonIcon(){}, addSettingTab(){}, registerView(){},
    register(fn){dispose.push(fn);}, registerEvent(){}, registerDomEvent(){},
    loadData:async()=>({...saved}),saveData:async()=>{},
  });
  t.after(async()=>{
    try {
      await plugin.onunload();
      for (const fn of dispose.reverse()) await fn();
    } finally {
      fs.rmSync(root,{recursive:true,force:true});
      if (plugin.cacheDir && path.basename(plugin.cacheDir).match(/^[0-9a-f]{16}$/)
          && path.basename(path.dirname(plugin.cacheDir)) === 'note-reader-cosyvoice') {
        fs.rmSync(plugin.cacheDir,{recursive:true,force:true});
      }
    }
  });
  await plugin.onload();
  await plugin.startupCleanup;
  return plugin;
}

test('shipping bundle loads, migrates UI preferences and unloads without synthesis', async t=>{
  const p=await fixture(t);
  assert.equal(p.settings.miniOutlineTransparent,true);
  assert.equal(p.settings.playbackSpeed,2.75);
  assert.equal(p.settings.volumeLeveling,false);
  assert.equal(p.settings.settingsLanguage,'chinese');
  assert.equal(p.activeSession,null);
  assert.equal(p.currentRequests.size,0);
});

test('shipping bundle: local speech to Blob, no redundant files or network', {
  skip:process.platform!=='win32'||!process.argv.includes('--live-sapi')
},async t=>{
  const p=await fixture(t);
  const text=['A short public sample.','A bright morning in the park.','One more sentence for testing.'];
  p.settings.readingHighlight = 'dual';
  const session = p.activeSession = p.createSpeechSession(text,'Public sample',p.getSpeechConfiguration());
  const elapsed=[];
  for (let index=0; index<text.length; index++) {
    const start=performance.now();
    const audio=await p.prepareChunk(text[index],index,session);
    assert.deepEqual(audio.wordCues.map(w => text[index].slice(w.start,w.end)),text[index].slice(0,-1).split(' '));
    assert.ok(audio.wordCues.every(w => w.until > w.time && Object.values(w).every(Number.isFinite)));
    assert.ok(audio.audioBytes.byteLength>44);
    const blob=await p.createPlayableAudioSource(audio,true);
    assert.equal(blob.mimeType,'audio/wav');
    assert.match(blob.url,/^blob:/);
    blob.release();
    assert.ok(session.files.every(file=>!fs.existsSync(file)));
    elapsed.push(Math.round(performance.now()-start));
  }
  assert.equal(p.currentRequests.size,0);
  t.diagnostic('Public segments including voice lookup and Blob creation (ms): '+elapsed.join(', '));
});
