'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { PlaybackControls } = require('../src/playback-controls');
const rect = (x,y,width,height) => ({left:x,top:y,right:x+width,bottom:y+height,width,height});
const tick = () => new Promise(resolve=>setTimeout(resolve,0));
function fixture() {
  const dom = new JSDOM('<main></main><aside></aside><div class="status-bar"></div>'), doc=dom.window.document;
  let state={active:false,canToggle:false}, calls=0, stops=0, errors=0, icons=0;
  dom.window.matchMedia=()=>({matches:true});
  const first={containerEl:doc.querySelector('main')}, second={containerEl:doc.querySelector('aside')};
  first.containerEl.getBoundingClientRect=()=>rect(0,0,500,700);
  second.containerEl.getBoundingClientRect=()=>rect(500,0,500,700);
  doc.querySelector('.status-bar').getBoundingClientRect=()=>rect(0,670,1000,30);
  const plugin={settings:{},app:{workspace:{activeLeaf:{view:first}}}};
  const adapter={playback:()=>state,activeView:()=>first,togglePlayback:()=>{calls++; state={...state,paused:!state.paused};},
    stopPlayback:()=>{stops++;state={...state,active:false,canStop:false};},playbackError:()=>{errors++;}};
  const controls=new PlaybackControls(plugin,adapter,()=>{icons++;}); controls.sync([first,second]);
  const active=(session=1,paused=false)=>{state={active:true,canToggle:true,canStop:true,session,paused,title:'Public reading sample'};controls.update();};
  return {doc,dom,plugin,adapter,controls,first,second,active,setState:value=>{state=value;controls.update();},
    counts:()=>({calls,stops,errors,icons}),cleanup:()=>{controls.destroy();dom.window.close();}};
}
test('pause controls never start speech when idle and update in place during synthesis or pause', async t=>{
  const f=fixture();t.after(f.cleanup); const button=f.controls.button(f.first.containerEl);
  assert.equal(button.disabled,true); assert.equal(button.getAttribute('aria-label'),'Start reading first');
  button.click();await tick();assert.equal(f.counts().calls,0);
  f.active();assert.equal(button.disabled,false);assert.equal(button.dataset.icon,'pause');
  button.click();await tick();assert.equal(button.dataset.icon,'play');assert.match(button.getAttribute('aria-label'),/Resume reading: Public/);
  button.click();await tick();assert.equal(button.dataset.icon,'pause');assert.equal(f.counts().calls,2);
  const paints=f.counts().icons;for(let i=0;i<50;i++)f.controls.update();assert.equal(f.counts().icons,paints);
  assert.equal(f.first.containerEl.firstElementChild,button);
  f.setState({active:false,canToggle:false});assert.equal(button.disabled,true);
});
test('only the floating button wears the cat; activity changes do not replace the button or its portrait', async t=>{
  const f=fixture();t.after(f.cleanup);
  f.plugin.settings.floatingPauseButton=true;
  f.plugin.settings.floatingButtonStyle='cat-static';
  const outline=f.controls.button(f.first.containerEl);
  f.active();
  const button=f.controls.floating.button;
  const portrait=button.querySelector('.cozy-cat-face');
  assert.equal(button.dataset.cozyCat,'cat-static');
  assert.equal(button.dataset.catPhase,'playing');
  assert.equal(portrait.getAttribute('aria-hidden'),'true');
  assert.equal(button.lastElementChild.dataset.icon,'pause');
  assert.equal(outline.dataset.cozyCat,undefined);
  assert.equal(f.doc.querySelectorAll('.cozy-cat-face').length,1);
  button.focus();
  button.click(); await tick();
  assert.equal(button.dataset.catPhase,'paused');
  assert.equal(button.lastElementChild.dataset.icon,'play');
  assert.match(button.getAttribute('aria-label'),/^Resume reading/);
  f.plugin.settings.floatingButtonStyle='cat-animated';
  for(let i=0;i<50;i++) f.controls.update();
  assert.equal(button.dataset.cozyCat,'cat-animated');
  assert.equal(f.doc.activeElement,button);
  assert.equal(button.firstElementChild,portrait);
  button.click();await tick();
  assert.equal(f.counts().calls,2);
  assert.equal(button.dataset.catPhase,'playing');
  f.setState({active:true,session:1,canToggle:true,preparing:true});
  assert.equal(button.dataset.catPhase,'loading');
  f.setState({active:true,session:1,canToggle:true,resting:true});
  assert.equal(button.dataset.catPhase,'resting');
  f.plugin.settings.floatingButtonStyle='unknown';
  f.controls.update();
  assert.equal(button.dataset.icon,'pause');
  assert.equal(button.dataset.cozyCat,undefined);
  assert.equal(button.querySelector('.cozy-cat-face'),null);
  f.plugin.settings.floatingButtonStyle='cat-animated';
  f.controls.update();
  f.setState({active:false});
  assert.equal(button.isConnected,false);
  assert.equal(f.controls.buttons.has(button),false);
});

test('full-body cat keeps both SVG layers opaque under icon dimming', t=>{
  const f=fixture();t.after(f.cleanup);
  const css=f.doc.createElement('style');
  css.textContent='.clickable-icon svg {opacity:.85}'+require('node:fs').readFileSync(require('node:path').join(__dirname,'../styles.css'),'utf8');
  f.doc.head.append(css);
  Object.assign(f.plugin.settings,{floatingPauseButton:true,floatingButtonStyle:'cat-full'});
  f.active(1,true);
  const button=f.controls.floating.button;
  assert.equal(f.controls.floating.root.classList.contains('has-full-pet'), true);
  for (const selector of ['.cozy-pet','.cozy-pet-portrait']) {
    const style=f.dom.window.getComputedStyle(button.querySelector(selector));
    assert.equal(style.opacity,'1',selector);
    assert.equal(style.filter,'none',selector);
  }
  f.plugin.settings.floatingButtonStyle='cat-static';
  f.controls.update();
  assert.equal(f.controls.floating.root.classList.contains('has-full-pet'), false);
  assert.match(f.dom.window.getComputedStyle(button.querySelector('.cozy-cat-face')).filter,/drop-shadow/);
});

test('full pet keeps the action stable, exits without listeners and clamps its options',async t=>{
  const f=fixture();t.after(f.cleanup);
  Object.assign(f.plugin.settings,{floatingPauseButton:true,floatingButtonStyle:'cat-full',catSize:999,catDrag:true});
  f.active();
  const floating=f.controls.floating,button=floating.button;
  assert.equal(button.style.getPropertyValue('--cozy-pet-size'),'64px');
  assert.ok(button.querySelector('.cozy-pet-book'));
  const fire=(name,x,y)=>button.dispatchEvent(new f.dom.window.MouseEvent(name,{button:0,detail:1,clientX:x,clientY:y}));
  fire('pointerdown',40,60);fire('pointermove',105,180);fire('pointerup',105,180);fire('click',105,180);
  assert.equal(f.counts().calls,0);
  assert.ok(floating.petPosition);
  button.click();await tick();assert.equal(f.counts().calls,1);
  assert.equal(button.dataset.catPhase,'paused');
  Object.assign(f.plugin.settings,{catSize:80,catMotion:'off',catDrag:false});
  f.controls.sync([f.first]);
  assert.equal(button.dataset.petMotion,'off');
  assert.equal(floating.petPosition,null);
  assert.equal(button.style.getPropertyValue('--cozy-pet-size'),'80px');
  f.plugin.settings.floatingButtonStyle='standard';f.controls.update();
  assert.equal(button.querySelector('svg.cozy-pet'),null);
  assert.equal(button.dataset.icon,'play');
});

test('floating control allocates no UI or observers unless opted in and a reading session exists', t=>{
  const f=fixture();t.after(f.cleanup);let observers=0;
  f.dom.window.ResizeObserver=class{constructor(){observers++;}observe(){}disconnect(){}};
  f.active();assert.equal(f.controls.floating,undefined);assert.equal(observers,0);
  f.plugin.settings.floatingPauseButton='true';f.controls.update();assert.equal(observers,0);
  f.plugin.settings.floatingPauseButton=true;f.controls.update();const floating=f.controls.floating;
  assert.ok(floating);assert.equal(observers,1);assert.equal(f.doc.querySelectorAll('.cozy-floating-playback').length,1);
  f.active(1,true);assert.equal(f.controls.floating,floating);assert.equal(floating.button.dataset.icon,'play');
  f.setState({active:false,canToggle:false});assert.equal(f.doc.querySelector('.cozy-floating-playback'),null);
  assert.equal(f.first.containerEl.classList.contains('cozy-playback-host'),false);
  assert.equal(f.counts().calls,0);
});
test('visible errors suppress service request details and absolute locations',()=>{
  const {readerMessage}=require('../src/reader-message');
  assert.equal(readerMessage('Audio is not ready.'),'Audio is not ready.');
  const safe=readerMessage('HTTP 403: https://invalid.example/test?sample=value');
  assert.match(safe,/403/);
  assert.doesNotMatch(safe,/sample|invalid/);
  assert.doesNotMatch(readerMessage('Cannot open /opt/samples/clip.wav'),/clip/);
});

test('extra controls are opt-in, unique and scoped to the active session', async t=>{
  const f=fixture();t.after(f.cleanup);
  const config=f.plugin.settings;
  config.floatingPauseButton=true;
  f.plugin.locateCurrentReading=()=>{f.locates=(f.locates||0)+1;};
  f.active(1);
  const floating=f.controls.floating;
  assert.equal(floating.extraSlots.length,0);
  Object.assign(config,{floatingExtra1:'locate',floatingExtra2:'locate',floatingExtra3:'constructor'});
  floating.layout();
  assert.equal(floating.extraSlots.length,1);
  const {button}=floating.extraSlots[0];
  assert.equal(button.dataset.icon,'locate');
  button.click();await tick();assert.equal(f.locates,1);
  button.dispatchEvent(new f.dom.window.MouseEvent('pointerdown',{button:0}));
  f.active(2);
  button.dispatchEvent(new f.dom.window.MouseEvent('click',{detail:1}));
  await tick();assert.equal(f.locates,1);
  config.floatingExtra1=config.floatingExtra2='';
  floating.layout();assert.equal(button.isConnected,false);
  assert.equal(f.counts().calls,0);
});

test('speed controls are opt-in, step playback by 0.25x and clamp without synthesis or pause', async t => {
  const f = fixture(); t.after(f.cleanup); const rates = [];
  f.plugin.settings.playbackSpeed = 1;
  f.adapter.setPlaybackRate = async rate => { rates.push(rate); f.plugin.settings.playbackSpeed = rate; };
  f.plugin.settings.floatingPauseButton = true; f.active(); const floating = f.controls.floating;
  assert.ok(floating.speedSlots.every(({ slot }) => slot.hidden));
  f.plugin.settings.floatingSpeedButtons = true; f.controls.sync([f.first, f.second]);
  const [slower, faster] = floating.speedSlots.map(item => item.button);
  assert.ok(floating.speedSlots.every(({ slot }) => !slot.hidden));
  assert.equal(slower.dataset.icon, 'minus'); assert.equal(faster.dataset.icon, 'plus');
  faster.click(); await tick(); assert.deepEqual(rates, [1.25]);
  assert.match(faster.getAttribute('aria-label'), /current 1.25x/);
  slower.click(); await tick(); assert.deepEqual(rates, [1.25, 1]);
  f.plugin.settings.playbackSpeed = 1.9; f.controls.update(); faster.click(); await tick();
  assert.equal(rates.at(-1), 2); assert.equal(faster.disabled, true);
  f.plugin.settings.playbackSpeed = 0.6; f.controls.update(); slower.click(); await tick();
  assert.equal(rates.at(-1), 0.5); assert.equal(slower.disabled, true);
  assert.deepEqual(f.counts().calls, 0); assert.equal(f.counts().stops, 0);
  f.setState({ active: true, canToggle: true, session: 1, canRate: false });
  assert.equal(faster.disabled, true); assert.equal(slower.disabled, true);
});
test('pending, stale-pointer and failed speed changes remain isolated to their reading session', async t => {
  const f = fixture(); t.after(f.cleanup); f.active(); let finish, calls = 0;
  f.adapter.setPlaybackRate = () => { calls++; return new Promise(resolve => { finish = resolve; }); };
  const button = f.controls.button(f.first.containerEl, 'faster');
  button.dispatchEvent(new f.dom.window.MouseEvent('pointerdown', { button: 0, bubbles: true })); f.active(2);
  button.dispatchEvent(new f.dom.window.MouseEvent('click', { detail: 1, bubbles: true })); await tick(); assert.equal(calls, 0);
  button.click(); button.click(); assert.equal(calls, 1); assert.equal(button.disabled, true);
  f.active(3); assert.equal(button.disabled, false); finish(); await tick();
  f.adapter.setPlaybackRate = () => { throw Error('Public failure'); };
  button.click(); await tick(); assert.equal(f.counts().errors, 1); assert.equal(button.disabled, false);
});
test('speed button layout reserves hover space and hides optional controls on cramped panes', t => {
  const f = fixture(); t.after(f.cleanup); f.plugin.settings.floatingPauseButton = true;
  f.plugin.settings.floatingSpeedButtons = true; f.active(); const floating = f.controls.floating;
  assert.equal(floating.speedFits, true); assert.equal(floating.root.style.getPropertyValue('--cozy-playback-right'), '68px');
  const before = floating.root.style.cssText;
  floating.hovered = true; floating.updateVisibility(); assert.equal(floating.root.style.cssText, before);
  f.first.containerEl.getBoundingClientRect = () => rect(0, 0, 140, 700); floating.layout();
  assert.equal(floating.speedFits, false); assert.ok(floating.speedSlots.every(({ slot }) => slot.hidden));
  assert.equal(floating.button.hidden, false);
});
function secondaryClick(f, button, pointerType = 'mouse') {
  const down = new f.dom.window.MouseEvent('pointerdown', { button: 2, bubbles: true });
  Object.defineProperty(down, 'pointerType', { value: pointerType }); button.dispatchEvent(down);
  const menu = new f.dom.window.MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true });
  Object.defineProperty(menu, 'pointerType', { value: pointerType }); button.dispatchEvent(menu); return menu;
}
test('secondary volume is opt-in, changes by ten percentage points and never changes speed', async t => {
  const f = fixture(); t.after(f.cleanup); f.active(); const volumes = [], rates = [];
  f.plugin.settings.playbackVolume = 0.5; f.plugin.settings.playbackSpeed = 1.25;
  f.adapter.setPlaybackVolume = async value => { volumes.push(value); f.plugin.settings.playbackVolume = value; };
  f.adapter.setPlaybackRate = async value => rates.push(value);
  const slower = f.controls.button(f.first.containerEl, 'slower'), faster = f.controls.button(f.first.containerEl, 'faster');
  assert.equal(secondaryClick(f, faster).defaultPrevented, false); await tick(); assert.deepEqual(volumes, []);
  f.plugin.settings.floatingRightClickVolume = true; f.controls.update();
  assert.equal(secondaryClick(f, faster).defaultPrevented, true); await tick(); assert.deepEqual(volumes, [0.6]);
  secondaryClick(f, slower); await tick(); assert.deepEqual(volumes, [0.6, 0.5]); assert.deepEqual(rates, []);
  assert.match(faster.getAttribute('aria-label'), /secondary: volume \+10% \(current 50%\)/);
  const bodyMenu = new f.dom.window.MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true });
  f.doc.body.dispatchEvent(bodyMenu); assert.equal(bodyMenu.defaultPrevented, false);
  assert.equal(f.counts().calls, 0); assert.equal(f.counts().stops, 0);
});
test('muted volume and volume boundaries work independently of disabled primary speed actions', async t => {
  const f = fixture(); t.after(f.cleanup); f.active(); const volumes = [], rates = [];
  f.plugin.settings.floatingRightClickVolume = true; f.plugin.settings.playbackSpeed = 2; f.plugin.settings.playbackVolume = 0;
  f.adapter.setPlaybackVolume = async value => { volumes.push(value); f.plugin.settings.playbackVolume = value; };
  f.adapter.setPlaybackRate = async value => rates.push(value);
  const faster = f.controls.button(f.first.containerEl, 'faster'), slower = f.controls.button(f.first.containerEl, 'slower');
  assert.equal(faster.disabled, false); faster.click(); await tick(); assert.deepEqual(rates, []);
  secondaryClick(f, faster); await tick(); assert.equal(volumes.at(-1), 0.1);
  secondaryClick(f, slower); await tick(); assert.equal(volumes.at(-1), 0);
  secondaryClick(f, slower); await tick(); assert.equal(volumes.length, 2);
  f.plugin.settings.playbackVolume = 0.95; f.controls.update(); secondaryClick(f, faster); await tick();
  assert.equal(volumes.at(-1), 1); assert.equal(f.plugin.settings.playbackSpeed, 2);
});
test('secondary gestures reject stale sessions, touch long presses, keyboard menus and detached controls', async t => {
  const f = fixture(); t.after(f.cleanup); f.active(); let calls = 0;
  f.plugin.settings.floatingRightClickVolume = true; f.adapter.setPlaybackVolume = async () => { calls++; };
  const button = f.controls.button(f.first.containerEl, 'slower');
  const down = new f.dom.window.MouseEvent('pointerdown', { button: 2, bubbles: true }); button.dispatchEvent(down); f.active(2);
  button.dispatchEvent(new f.dom.window.MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true }));
  await tick(); assert.equal(calls, 0);
  for (const type of ['touch', 'pen']) assert.equal(secondaryClick(f, button, type).defaultPrevented, false);
  const keyboard = new f.dom.window.MouseEvent('contextmenu', { button: 0, bubbles: true, cancelable: true }); button.dispatchEvent(keyboard);
  assert.equal(keyboard.defaultPrevented, false); await tick(); assert.equal(calls, 0);
  f.controls.forget(button); assert.equal(secondaryClick(f, button).defaultPrevented, false); await tick(); assert.equal(calls, 0);
});
test('pending or unavailable volume changes do not block Stop or target a replacement session', async t => {
  const f = fixture(); t.after(f.cleanup); f.active(); const finishes = [];
  f.plugin.settings.floatingRightClickVolume = true; f.plugin.settings.playbackVolume = 0.5;
  f.adapter.setPlaybackVolume = () => new Promise(resolve => finishes.push(resolve));
  const button = f.controls.button(f.first.containerEl, 'faster'); secondaryClick(f, button); secondaryClick(f, button);
  assert.equal(finishes.length, 1); const first = f.controls.volumePending;
  f.active(2); secondaryClick(f, button); const newer = f.controls.volumePending; assert.notEqual(first, newer);
  finishes[0](); await tick(); assert.equal(f.controls.volumePending, newer);
  finishes[1](); await tick(); assert.equal(f.controls.volumePending, null);
  f.setState({ active: true, canToggle: true, canStop: true, session: 2, canVolume: false });
  secondaryClick(f, button); await tick(); assert.equal(finishes.length, 2);
  f.setState({ active: true, canToggle: true, canStop: true, session: 2 }); secondaryClick(f, button);
  await f.controls.stop(); assert.equal(f.counts().stops, 1); finishes[2](); await tick();
});
test('only one floating button follows the active pane and disabling removes it immediately', t=>{
  const f=fixture();t.after(f.cleanup);f.plugin.settings.floatingPauseButton=true;f.active();const old=f.controls.floating.button;
  f.plugin.app.workspace.activeLeaf.view=f.second;f.controls.update();
  assert.equal(f.doc.querySelectorAll('.cozy-floating-playback').length,1);assert.equal(old.isConnected,false);
  assert.ok(f.second.containerEl.contains(f.controls.floating.button));
  f.plugin.settings.floatingPauseButton=false;f.controls.update();assert.equal(f.doc.querySelector('.cozy-floating-playback'),null);
  assert.equal(f.counts().calls,0);
});
test('pending resume blocks duplicate clicks across both controls without losing later sessions', async t=>{
  const f=fixture();t.after(f.cleanup);f.active();const finishes=[];
  f.adapter.togglePlayback=()=>new Promise(resolve=>{finishes.push(resolve);});
  const a=f.controls.button(f.first.containerEl),b=f.controls.button(f.second.containerEl);
  a.click();assert.equal(a.disabled,true);assert.equal(b.disabled,true);const pending=f.controls.pending;
  b.click();assert.equal(f.controls.pending,pending);
  f.active(2);assert.equal(a.disabled,false);b.click();const newer=f.controls.pending;assert.notEqual(newer,pending);
  finishes[0]();await tick();assert.equal(f.controls.pending,newer);assert.equal(b.disabled,true);
  finishes[1]();await tick();assert.equal(b.disabled,false);
});
test('stale pointer intentions and keyboard repeat never act on a replacement session', async t=>{
  const f=fixture();t.after(f.cleanup);f.active();const button=f.controls.button(f.first.containerEl);
  button.dispatchEvent(new f.dom.window.MouseEvent('pointerdown',{button:0,bubbles:true}));f.active(2);
  button.dispatchEvent(new f.dom.window.MouseEvent('click',{detail:1,bubbles:true}));await tick();assert.equal(f.counts().calls,0);
  const repeated=new f.dom.window.KeyboardEvent('keydown',{key:' ',repeat:true,bubbles:true,cancelable:true});
  button.dispatchEvent(repeated);assert.equal(repeated.defaultPrevented,true);
  button.click();await tick();assert.equal(f.counts().calls,1);
});
test('pause command remains inside the input gesture and failures leave controls usable', async t=>{
  const f=fixture();t.after(f.cleanup);f.active();const button=f.controls.button(f.first.containerEl);
  let synchronous=false;f.adapter.togglePlayback=()=>{synchronous=true;throw Error('Public fixture failure');};
  button.click();assert.equal(synchronous,true);await tick();assert.equal(f.counts().errors,1);assert.equal(button.disabled,false);
});
test('floating placement clears status and mobile bars, follows the visual viewport and respects safe insets', t=>{
  const f=fixture();t.after(f.cleanup);f.plugin.settings.floatingPauseButton=true;f.active();const floating=f.controls.floating;
  assert.equal(floating.root.style.getPropertyValue('--cozy-playback-bottom'),'42px');
  const bar=f.doc.createElement('div');bar.className='mobile-navbar';bar.getBoundingClientRect=()=>rect(0,610,500,60);f.doc.body.append(bar);
  floating.configure();assert.equal(floating.root.style.getPropertyValue('--cozy-playback-bottom'),'102px');
  bar.style.display='none';floating.layout();assert.equal(floating.root.style.getPropertyValue('--cozy-playback-bottom'),'42px');
  Object.defineProperty(f.dom.window,'visualViewport',{value:{height:420,width:400,offsetTop:20,offsetLeft:0},configurable:true});
  floating.button.style.scrollMarginBottom='34px';floating.button.style.scrollMarginRight='12px';floating.layout();
  assert.equal(floating.root.style.getPropertyValue('--cozy-playback-bottom'),'306px');
  assert.equal(floating.root.style.getPropertyValue('--cozy-playback-right'),'128px');
  assert.equal(floating.button.hidden,false);
  f.dom.window.visualViewport.height=40;floating.layout();assert.equal(floating.button.hidden,true);
  delete f.dom.window.visualViewport;
});
test('non-overlapping and invisible pane toolbars do not displace the floating button', t=>{
  const f=fixture();t.after(f.cleanup);f.plugin.settings.floatingPauseButton=true;f.active();const floating=f.controls.floating;
  const bar=f.doc.createElement('div');bar.className='note-reader-mobile-dock';bar.getBoundingClientRect=()=>rect(0,580,200,70);f.doc.body.append(bar);
  floating.configure();assert.equal(floating.root.style.getPropertyValue('--cozy-playback-bottom'),'42px');
  bar.getBoundingClientRect=()=>rect(0,580,500,70);bar.style.visibility='hidden';floating.configure();
  assert.equal(floating.root.style.getPropertyValue('--cozy-playback-bottom'),'42px');
});
test('a positioned document pane keeps its layout and is not forced to relative positioning', t=>{
  const f=fixture();t.after(f.cleanup);f.first.containerEl.style.position='absolute';
  f.plugin.settings.floatingPauseButton=true;f.active();
  assert.equal(f.first.containerEl.classList.contains('cozy-playback-host'),false);
  assert.equal(f.dom.window.getComputedStyle(f.first.containerEl).position,'absolute');
  assert.ok(f.first.containerEl.querySelector('.cozy-floating-playback'));
});
test('a crowded outline owns its corner until it closes, rather than being covered by the floating control', t=>{
  const f=fixture();t.after(f.cleanup);f.plugin.settings.floatingPauseButton=true;f.active();const floating=f.controls.floating;
  const outline=f.doc.createElement('section');outline.className='cozy-mini-panel';
  outline.getBoundingClientRect=()=>rect(250,100,240,560);f.first.containerEl.append(outline);
  floating.configure();assert.equal(floating.button.hidden,true);
  outline.hidden=true;floating.layout();assert.equal(floating.button.hidden,false);
});
test('destroy removes geometry listeners and ignores delayed actions', async t=>{
  const f=fixture();t.after(()=>f.dom.window.close());f.plugin.settings.floatingPauseButton=true;f.active();let finish;
  f.adapter.togglePlayback=()=>new Promise(resolve=>{finish=resolve;});const floating=f.controls.floating;
  floating.button.click();f.controls.destroy();finish();await tick();f.dom.window.dispatchEvent(new f.dom.window.Event('resize'));
  assert.equal(floating.timer,undefined);assert.equal(f.doc.querySelector('.cozy-floating-playback'),null);assert.equal(f.controls.buttons.size,0);
});

function pointer(f, target, type, pointerType='mouse') {
  const event=new f.dom.window.MouseEvent(type,{bubbles:type==='pointerdown',button:0});
  Object.defineProperty(event,'pointerType',{value:pointerType});target.dispatchEvent(event);
}

test('stop remains available during buffering and calls the existing stop action synchronously', async t=>{
  const f=fixture();t.after(f.cleanup);f.plugin.settings.floatingPauseButton=true;
  f.setState({active:true,canToggle:false,canStop:true,session:1});const floating=f.controls.floating;
  assert.equal(floating.button.disabled,true);assert.equal(floating.stopButton.disabled,false);
  assert.equal(floating.stopButton.dataset.icon,'square');assert.equal(floating.stopButton.getAttribute('aria-label'),'Stop reading');
  floating.stopButton.click();assert.equal(f.counts().stops,1);await tick();assert.equal(f.controls.floating,null);
  floating.stopButton.click();await tick();assert.equal(f.counts().stops,1);
});

test('stop can interrupt pending resume and blocks duplicate actions without blocking a replacement session', async t=>{
  const f=fixture();t.after(f.cleanup);f.active();const toggles=[],stops=[];
  f.adapter.togglePlayback=()=>new Promise(resolve=>toggles.push(resolve));
  f.adapter.stopPlayback=()=>new Promise(resolve=>stops.push(resolve));
  const pause=f.controls.button(f.first.containerEl),stop=f.controls.button(f.first.containerEl,'stop');
  pause.click();assert.equal(stop.disabled,false);stop.click();const previous=f.controls.stopping;
  assert.equal(stop.disabled,true);stop.click();assert.equal(stops.length,1);
  toggles[0]();await tick();assert.equal(pause.disabled,true);
  f.active(2,true);assert.equal(pause.disabled,false);assert.equal(stop.disabled,false);
  stop.click();const current=f.controls.stopping;assert.notEqual(previous,current);
  stops[0]();await tick();assert.equal(f.controls.stopping,current);assert.equal(stop.disabled,true);
  stops[1]();await tick();assert.equal(stop.disabled,false);
});

test('stop rejects stale pointer intent, excluded states and detached controls', async t=>{
  const f=fixture();t.after(f.cleanup);f.active();const stop=f.controls.button(f.first.containerEl,'stop');
  pointer(f,stop,'pointerdown');f.active(2);stop.dispatchEvent(new f.dom.window.MouseEvent('click',{detail:1}));
  await tick();assert.equal(f.counts().stops,0);
  f.setState({active:true,canStop:false,session:2});stop.click();await tick();assert.equal(f.counts().stops,0);
  f.active(3);f.controls.forget(stop);stop.click();await tick();assert.equal(f.counts().stops,0);
  const detached=f.controls.button(f.first.containerEl,'stop');detached.remove();detached.click();await tick();assert.equal(f.counts().stops,0);
});

test('stop failures restore controls and late errors never target a replacement session', async t=>{
  const f=fixture();t.after(f.cleanup);f.active();const stop=f.controls.button(f.first.containerEl,'stop');
  f.adapter.stopPlayback=()=>{throw Error('Public stop failure');};stop.click();await tick();
  assert.equal(f.counts().errors,1);assert.equal(stop.disabled,false);
  let reject;f.adapter.stopPlayback=()=>new Promise((_,failure)=>{reject=failure;});stop.click();f.active(2);
  reject(Error('Old public stop failure'));await tick();assert.equal(f.counts().errors,1);assert.equal(stop.disabled,false);
});

test('desktop stop reveal keeps the pause anchor stable and survives updates during the leave delay', async t=>{
  const f=fixture();t.after(f.cleanup);f.plugin.settings.floatingPauseButton=true;f.active();const floating=f.controls.floating;
  const anchor=floating.root.style.cssText;assert.equal(floating.root.classList.contains('is-expanded'),false);
  pointer(f,floating.root,'pointerenter');assert.equal(floating.root.classList.contains('is-expanded'),true);
  assert.equal(floating.root.style.cssText,anchor);
  pointer(f,floating.root,'pointerleave');f.controls.update();assert.equal(floating.root.classList.contains('is-expanded'),true);
  pointer(f,floating.root,'pointerenter');await new Promise(r=>setTimeout(r,280));
  assert.equal(floating.root.classList.contains('is-expanded'),true);
  pointer(f,floating.root,'pointerleave');f.controls.update();await new Promise(r=>setTimeout(r,280));
  assert.equal(floating.root.classList.contains('is-expanded'),false);assert.equal(floating.root.style.cssText,anchor);
});

test('mouse click focus does not pin Stop open, while keyboard focus exposes it for Tab navigation', async t=>{
  const f=fixture();t.after(f.cleanup);f.plugin.settings.floatingPauseButton=true;f.active();const floating=f.controls.floating;
  pointer(f,floating.root,'pointerenter');pointer(f,floating.button,'pointerdown');floating.button.focus();
  pointer(f,floating.root,'pointerleave');await new Promise(r=>setTimeout(r,280));
  assert.equal(floating.root.classList.contains('is-expanded'),false);
  floating.button.blur();floating.button.focus();assert.equal(floating.root.classList.contains('is-expanded'),true);
  floating.stopButton.focus();assert.equal(floating.root.classList.contains('is-expanded'),true);
  f.plugin.settings.floatingStopButton=false;f.controls.update();assert.equal(floating.stopSlot.hidden,true);
  assert.equal(f.doc.activeElement,floating.button);
});

test('touch Stop stays visible and actual mouse input restores hover behavior on a hybrid desktop', async t=>{
  const f=fixture();t.after(f.cleanup);f.dom.window.matchMedia=()=>({matches:false});
  f.plugin.settings.floatingPauseButton=true;f.active();const floating=f.controls.floating;
  assert.equal(floating.root.classList.contains('is-expanded'),true);assert.equal(floating.root.classList.contains('is-touch-controls'),true);
  pointer(f,floating.root,'pointerleave','touch');await new Promise(r=>setTimeout(r,280));
  assert.equal(floating.root.classList.contains('is-expanded'),true);
  pointer(f,floating.root,'pointerenter','mouse');pointer(f,floating.root,'pointerleave');await new Promise(r=>setTimeout(r,280));
  assert.equal(floating.root.classList.contains('is-expanded'),false);
  pointer(f,floating.button,'pointerdown','touch');assert.equal(floating.root.classList.contains('is-expanded'),true);
});

test('the optional Stop yields to nearby content without moving or hiding Pause', t=>{
  const f=fixture();t.after(f.cleanup);f.plugin.settings.floatingPauseButton=true;f.active();const floating=f.controls.floating;
  const anchor=floating.root.style.cssText, outline=f.doc.createElement('section');outline.className='cozy-mini-panel';
  outline.getBoundingClientRect=()=>rect(410,520,90,80);f.first.containerEl.append(outline);
  floating.configure();assert.equal(floating.stopSlot.hidden,true);assert.equal(floating.button.hidden,false);
  assert.equal(floating.root.style.cssText,anchor);outline.hidden=true;floating.layout();assert.equal(floating.stopSlot.hidden,false);
  f.plugin.settings.floatingStopButton=false;f.controls.update();assert.equal(floating.stopSlot.hidden,true);
  f.plugin.settings.floatingStopButton=true;f.controls.update();assert.equal(floating.stopSlot.hidden,false);
});

test('destroy cancels Stop reveal timers and forgotten stop listeners cannot affect new sessions', async t=>{
  const f=fixture();t.after(()=>f.dom.window.close());f.plugin.settings.floatingPauseButton=true;f.active();const floating=f.controls.floating;
  pointer(f,floating.root,'pointerenter');pointer(f,floating.root,'pointerleave');assert.ok(floating.hideTimer);
  f.controls.destroy();floating.stopButton.click();await new Promise(r=>setTimeout(r,280));
  assert.equal(f.counts().stops,0);assert.equal(f.controls.buttons.size,0);assert.equal(floating.root.isConnected,false);
});

test('seek controls reuse the existing seek action in five-second increments without toggling paused playback',async t=>{
  const f=fixture();t.after(f.cleanup);const seeks=[];f.adapter.seekPlaybackBy=seconds=>seeks.push(seconds);
  f.setState({active:true,canToggle:true,canSeek:true,session:1,paused:true});
  const back=f.controls.button(f.first.containerEl,'back'),forward=f.controls.button(f.first.containerEl,'forward');
  assert.equal(back.dataset.icon,'rotate-ccw');assert.equal(forward.dataset.icon,'rotate-cw');
  assert.equal(back.getAttribute('aria-label'),'Back 5 seconds');assert.equal(forward.getAttribute('aria-label'),'Forward 5 seconds');
  back.click();forward.click();await tick();assert.deepEqual(seeks,[-5,5]);assert.equal(f.controls.state().paused,true);assert.equal(f.counts().calls,0);
  f.setState({active:true,canToggle:true,canSeek:false,session:1});assert.equal(back.disabled,true);
  assert.match(back.getAttribute('aria-label'),/Seeking is unavailable/);back.click();assert.deepEqual(seeks,[-5,5]);
});

test('seek rejects stale pointers, detached controls, unavailable audio and pending pause or stop actions',async t=>{
  const f=fixture();t.after(f.cleanup);let seeks=0;f.adapter.seekPlaybackBy=()=>seeks++;
  const active=session=>f.setState({active:true,canToggle:true,canStop:true,canSeek:true,session});active(1);
  const back=f.controls.button(f.first.containerEl,'back');pointer(f,back,'pointerdown');active(2);
  back.dispatchEvent(new f.dom.window.MouseEvent('click',{detail:1}));await tick();assert.equal(seeks,0);
  f.controls.pending={session:2};f.controls.update();back.click();assert.equal(seeks,0);
  f.controls.pending=null;f.controls.stopping={session:2};f.controls.update();back.click();assert.equal(seeks,0);
  f.controls.stopping=null;f.controls.update();back.click();await tick();assert.equal(seeks,1);
  back.remove();back.click();await tick();assert.equal(seeks,1);
});

test('optional seek buttons reserve a stable anchor, reveal with Stop, and remain visible on touch',async t=>{
  const f=fixture();t.after(f.cleanup);f.plugin.settings.floatingPauseButton=true;f.active();const floating=f.controls.floating;
  assert.ok(floating.seekSlots.every(({slot})=>slot.hidden));
  f.plugin.settings.floatingSeekButtons=true;f.controls.sync([f.first,f.second]);
  assert.equal(floating.root.style.getPropertyValue('--cozy-playback-right'),'68px');
  assert.ok(floating.seekSlots.every(({slot})=>!slot.hidden));const anchor=floating.root.style.cssText;
  pointer(f,floating.root,'pointerenter');assert.equal(floating.root.classList.contains('is-expanded'),true);
  assert.equal(floating.root.style.cssText,anchor);
  pointer(f,floating.root,'pointerleave');await new Promise(r=>setTimeout(r,280));assert.equal(floating.root.classList.contains('is-expanded'),false);
  f.plugin.settings.floatingStopButton=false;pointer(f,floating.button,'pointerdown','touch');
  assert.equal(floating.stopSlot.hidden,true);assert.equal(floating.root.classList.contains('is-expanded'),true);
  assert.ok(floating.seekSlots.every(({slot})=>!slot.hidden));
});

test('seek controls yield to narrow panes and nearby outlines rather than covering content or clipping',()=>{
  const f=fixture();try{
    f.plugin.settings.floatingPauseButton=true;f.plugin.settings.floatingSeekButtons=true;f.active();const floating=f.controls.floating;
    f.first.containerEl.getBoundingClientRect=()=>rect(0,0,150,700);floating.layout();
    assert.equal(floating.seekFits,false);assert.ok(floating.seekSlots.every(({slot})=>slot.hidden));assert.equal(floating.button.hidden,false);
    f.first.containerEl.getBoundingClientRect=()=>rect(0,0,500,700);
    const outline=f.doc.createElement('section');outline.className='cozy-mini-panel';outline.getBoundingClientRect=()=>rect(330,610,50,50);f.first.containerEl.append(outline);
    floating.configure();assert.equal(floating.seekFits,false);assert.equal(floating.button.hidden,false);
    outline.hidden=true;floating.layout();assert.equal(floating.seekFits,true);
  }finally{f.cleanup();}
});

test('hybrid input recalculates seek space when touch targets become larger',t=>{
  const f=fixture();t.after(f.cleanup);
  const css=f.doc.createElement('style');css.textContent='.cozy-floating-playback{width:40px;height:40px}.is-touch-controls .cozy-floating-playback{width:44px;height:44px}';f.doc.head.append(css);
  f.first.containerEl.getBoundingClientRect=()=>rect(0,0,166,700);
  f.plugin.settings.floatingPauseButton=true;f.plugin.settings.floatingSeekButtons=true;f.active();const floating=f.controls.floating;
  assert.equal(floating.seekFits,true);
  pointer(f,floating.button,'pointerdown','touch');assert.equal(floating.seekFits,false);assert.equal(floating.button.hidden,false);
  pointer(f,floating.root,'pointerenter','mouse');assert.equal(floating.seekFits,true);
});
