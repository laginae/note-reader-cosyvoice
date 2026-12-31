'use strict';

const { floatingStyle, floatingIconTarget, petSettings, bindPetDrag } = require('./cat-button');
const { workspaceFocus } = require('./workspace-focus');
const OBSTACLES = '.status-bar,.mobile-navbar,.mobile-toolbar,.mobile-bottom-bar,.note-reader-mobile-dock,.note-reader-native-toolbar,.pdf-toolbar,.view-header,.cozy-mini-panel';

const EXTRAS = {
  replay:['repeat-1','Replay sentence or part','重听本句或小段'],
  locate:['locate','Locate reading','定位朗读位置'],
  prev:['skip-back','Previous segment','上一段'],
  next:['skip-forward','Next segment','下一段'],
  practice:['repeat','Shadowing','跟读模式'],
  skip:['fast-forward','Skip practice gap','跳过跟读间隔'],
  exit:['circle-x','Exit shadowing','退出跟读'],
};
function selectedExtras(settings) {
  return [...new Set([1,2,3].map(i=>settings['floatingExtra'+i]).filter(id=>Object.hasOwn(EXTRAS,id)))];
}
function extraAction(p,id,execute=false) {
  const mobile = typeof p.moveChunk==='function';
  const practice=mobile ? p.practice : p.activeSession?.practice;
  let available=false, run;
  if (id==='practice') {
    available=!!practice; run=()=>p.openPractice();
  } else if (id==='replay') {
    available=mobile ? p.canReplay?.() : p.replayTarget?.();
    run=()=>mobile ? p.replayPart() : p.replayReading();
  } else if (id==='prev' || id==='next') {
    const delta=id==='prev'?-1:1;
    available=mobile ? p.queue?.items?.[p.queue.currentIndex+delta] :
      (delta<0 ? p.readerState?.canPreviousChunk : p.readerState?.canNextChunk);
    run=()=>mobile ? p.moveChunk(delta) : p.jumpToAdjacentChunk(delta);
  } else if (id==='locate') {
    available=mobile ? p.followSession?.() : p.locateCurrentReading;
    run=()=>p.locateCurrentReading();
  } else if (id==='skip' || id==='exit') {
    available=id==='exit' ? practice && practice.mode!=='off' : practice?.waiting && !p.pauseRequested;
    run=()=>p.practiceAction(id,practice);
  }
  if (available && execute) return run();
  return !!available;
}

class PlaybackControls {
  constructor(plugin, adapter, setIcon) {
    this.plugin = plugin; this.adapter = adapter; this.setIcon = setIcon; this.buttons = new Set(); this.views = [];
  }
  state() { return this.adapter.playback?.() || { active: false, canToggle: false }; }
  button(parent, action = 'toggle', floating = false) {
    const button = parent.ownerDocument.createElement('button');
    const seek = action === 'back' || action === 'forward';
    const rate = action === 'slower' || action === 'faster';
    button.type = 'button'; button.className = `clickable-icon ${rate ? 'cozy-rate-control' : seek ? 'cozy-seek-control' : action === 'stop' ? 'cozy-stop-control' : 'cozy-pause-control'}`;
    if (floating) button.classList.add('cozy-floating-playback');
    button.dataset.playbackAction = action; parent.append(button);
    let pointerSession, secondaryIntent;
    button.addEventListener('pointerdown', event => {
      if (['mouse', 'touch', 'pen'].includes(event.pointerType)) button.classList.toggle('is-touch-control', event.pointerType !== 'mouse');
      if (event.button === 0) { pointerSession = this.state().session; secondaryIntent = undefined; }
      else if (event.button === 2 && !['touch', 'pen'].includes(event.pointerType)) {
        const state = this.state(); secondaryIntent = { session: state.session, active: state.active };
      }
    });
    button.addEventListener('pointercancel', () => { pointerSession = secondaryIntent = undefined; });
    button.addEventListener('keydown', event => {
      if (![' ', 'Enter'].includes(event.key)) return;
      event.stopPropagation(); if (event.repeat) event.preventDefault();
    });
    button.addEventListener('click', event => {
      if (event.button && event.button !== 0) return;
      event.stopPropagation();
      const expected = event.detail ? pointerSession : undefined; pointerSession = undefined;
      if (this.destroyed || !this.buttons.has(button) || !button.isConnected) return;
      if (Object.hasOwn(EXTRAS,action)) {
        const state=this.state();
        if (state.active && !this.stopping && (expected===undefined || state.session===expected)
          && selectedExtras(this.plugin.settings).includes(action)) {
          Promise.resolve().then(()=> {
            if (!this.destroyed && this.state().session===state.session && this.state().active)
              return extraAction(this.plugin,action,true);
          }).catch(error=>this.adapter.playbackError?.(error));
        }
      }
      else if (rate) void this.changeRate(action === 'slower' ? -0.25 : 0.25, expected);
      else if (seek) void this.seek(action === 'back' ? -5 : 5, expected);
      else if (action === 'stop') void this.stop(expected); else void this.toggle(expected);
    });
    if (rate) button.addEventListener('contextmenu', event => {
      const intent = secondaryIntent; secondaryIntent = undefined;
      if (event.button !== 2 || !intent?.active || ['touch', 'pen'].includes(event.pointerType)
        || this.plugin.settings.floatingRightClickVolume !== true || this.destroyed
        || !this.buttons.has(button) || !button.isConnected) return;
      event.preventDefault(); event.stopPropagation();
      void this.changeVolume(action === 'slower' ? -0.1 : 0.1, intent.session);
    });
    this.buttons.add(button); this.paint(button, this.state()); return button;
  }
  forget(button) { this.buttons.delete(button); }
  paint(button, state) {
    const zh = this.plugin.settings.settingsLanguage === 'chinese';
    const action = button.dataset.playbackAction, stop = action === 'stop', seek = action === 'back' || action === 'forward';
    if (Object.hasOwn(EXTRAS,action)) {
      const [icon,en,cn]=EXTRAS[action];
      if (button.dataset.icon!==icon) { this.setIcon(button,icon); button.dataset.icon=icon; }
      button.setAttribute('aria-label',zh?cn:en);
      button.disabled=!state.active || !!this.stopping || !extraAction(this.plugin,action);
      return;
    }
    const rate = action === 'slower' || action === 'faster', speed = this.rateState(state), volume = this.volumeState(state);
    const rateLimited = rate && (action === 'slower' ? speed.value <= speed.min : speed.value >= speed.max);
    const limitLabel = !rateLimited ? '' : zh ? `，已达${action === 'slower' ? '最低' : '最高'}倍速` : `, ${action === 'slower' ? 'minimum' : 'maximum'} speed reached`;
    const icon = rate ? (action === 'slower' ? 'minus' : 'plus') : seek ? (action === 'back' ? 'rotate-ccw' : 'rotate-cw') : stop ? 'square' : state.active && !state.paused ? 'pause' : 'play';
    const target = button.classList.contains('cozy-floating-playback')
      ? floatingIconTarget(button, this.plugin.settings.floatingButtonStyle,
        state.paused ? 'paused' : state.preparing ? 'loading' : state.resting ? 'resting' : 'playing',this.plugin.settings)
      : button;
    if (target.dataset.icon !== icon) { this.setIcon(target, icon); target.dataset.icon = icon; }
    const label = !state.active ? (zh ? '请先开始朗读' : 'Start reading first')
      : rate ? (zh ? `${action === 'slower' ? '减慢' : '加快'} 0.25x（当前 ${speed.value}x）` : `${action === 'slower' ? 'Slower' : 'Faster'} by 0.25x (current ${speed.value}x)`) + limitLabel
      : seek ? (!state.canSeek ? (zh ? '当前朗读不支持按秒跳转' : 'Seeking is unavailable for this reading')
        : action === 'back' ? (zh ? '后退 5 秒' : 'Back 5 seconds') : (zh ? '前进 5 秒' : 'Forward 5 seconds'))
      : stop ? (zh ? '停止朗读' : 'Stop reading')
        : state.paused ? (zh ? '继续朗读' : 'Resume reading') : (zh ? '暂停朗读' : 'Pause reading');
    const dual = rate && state.active && this.plugin.settings.floatingRightClickVolume === true;
    const description = !dual ? label : zh ? `主键：${label}；右键：${volume.available ? `音量${action === 'slower' ? '减' : '加'} 10%（当前 ${Math.round(volume.value * 100)}%）` : '当前引擎不支持音量调整'}`
      : `Primary: ${label}; secondary: ${volume.available ? `volume ${action === 'slower' ? '-' : '+'}10% (current ${Math.round(volume.value * 100)}%)` : 'volume adjustment unavailable'}`;
    const title = state.active && state.title ? `${description}${zh ? '：' : ': '}${String(state.title).slice(0, 160)}` : description;
    if (button.getAttribute('aria-label') !== title) button.setAttribute('aria-label', title);
    const disabled = !state.active || Boolean(this.stopping) || (rate
      ? (!speed.available || Boolean(this.ratePending) || rateLimited)
        && !(dual && volume.available && !this.volumePending)
      : seek
      ? !state.canSeek || Boolean(this.pending) || typeof this.adapter.seekPlaybackBy !== 'function'
      : stop
      ? state.canStop === false || typeof this.adapter.stopPlayback !== 'function'
      : !state.canToggle || Boolean(this.pending));
    if (button.disabled !== disabled) button.disabled = disabled;
    if (button.classList.contains('is-playback-active') !== !!state.active) button.classList.toggle('is-playback-active', !!state.active);
  }
  async toggle(expectedSession) {
    const state = this.state();
    if (this.destroyed || this.pending || this.stopping || !state.active || !state.canToggle
      || (expectedSession !== undefined && expectedSession !== state.session)) return;
    const pending = this.pending = { session: state.session }; this.update();
    try {
      // Keep resume inside the user's click stack for mobile audio gesture requirements.
      await this.adapter.togglePlayback();
    } catch (error) { if (!this.destroyed && this.state().session === state.session) this.adapter.playbackError?.(error); }
    finally { if (this.pending === pending) this.pending = null; if (!this.destroyed) this.update(); }
  }
  async stop(expectedSession) {
    const state = this.state();
    if (this.destroyed || this.stopping || !state.active || state.canStop === false || typeof this.adapter.stopPlayback !== 'function'
      || (expectedSession !== undefined && expectedSession !== state.session)) return;
    // Stop must remain available while a pause/resume operation or synthesis is pending.
    const stopping = this.stopping = { session: state.session }; this.update();
    try { await this.adapter.stopPlayback(); }
    catch (error) { if (!this.destroyed && this.state().session === state.session) this.adapter.playbackError?.(error); }
    finally { if (this.stopping === stopping) this.stopping = null; if (!this.destroyed) this.update(); }
  }
  async seek(seconds, expectedSession) {
    const state = this.state();
    if (this.destroyed || this.pending || this.stopping || !state.active || !state.canSeek || ![-5, 5].includes(seconds)
      || typeof this.adapter.seekPlaybackBy !== 'function' || (expectedSession !== undefined && expectedSession !== state.session)) return;
    try { await this.adapter.seekPlaybackBy(seconds); }
    catch (error) { if (!this.destroyed && this.state().session === state.session) this.adapter.playbackError?.(error); }
    finally { if (!this.destroyed) this.update(); }
  }
  rateState(state = this.state()) {
    return { value: Number(this.plugin.settings.playbackSpeed) || 1, min: state.minRate || 0.5, max: state.maxRate || 2,
      available: state.canRate !== false && typeof this.adapter.setPlaybackRate === 'function' };
  }
  async changeRate(delta, expectedSession) {
    const state = this.state(), speed = this.rateState(state);
    if (this.destroyed || this.ratePending || this.stopping || !state.active || !speed.available || ![-0.25, 0.25].includes(delta)
      || (expectedSession !== undefined && expectedSession !== state.session)) return;
    const next = Math.max(speed.min, Math.min(speed.max, Math.round((speed.value + delta) * 100) / 100));
    if (next === speed.value) return;
    const pending = this.ratePending = { session: state.session }; this.update();
    try { await this.adapter.setPlaybackRate(next); }
    catch (error) { if (!this.destroyed && this.state().session === state.session) this.adapter.playbackError?.(error); }
    finally { if (this.ratePending === pending) this.ratePending = null; if (!this.destroyed) this.update(); }
  }
  volumeState(state = this.state()) {
    const value = Number(this.plugin.settings.playbackVolume);
    return { value: Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1,
      available: state.canVolume !== false && typeof this.adapter.setPlaybackVolume === 'function' };
  }
  async changeVolume(delta, expectedSession) {
    const state = this.state(), volume = this.volumeState(state);
    if (this.destroyed || this.volumePending || this.stopping || !state.active || !volume.available || ![-0.1, 0.1].includes(delta)
      || this.plugin.settings.floatingRightClickVolume !== true || (expectedSession !== undefined && expectedSession !== state.session)) return;
    const next = Math.max(0, Math.min(1, Math.round((volume.value + delta) * 1000) / 1000));
    if (next === volume.value) return;
    const pending = this.volumePending = { session: state.session }; this.update();
    try { await this.adapter.setPlaybackVolume(next); }
    catch (error) { if (!this.destroyed && this.state().session === state.session) this.adapter.playbackError?.(error); }
    finally { if (this.volumePending === pending) this.volumePending = null; if (!this.destroyed) this.update(); }
  }
  sync(views) { this.views = views; this.update(); this.floating?.configure(); }
  update() {
    if (this.destroyed) return;
    const state = this.state();
    if (this.pending && this.pending.session !== state.session) this.pending = null;
    if (this.stopping && this.stopping.session !== state.session) this.stopping = null;
    if (this.ratePending && this.ratePending.session !== state.session) this.ratePending = null;
    if (this.volumePending && this.volumePending.session !== state.session) this.volumePending = null;
    for (const button of this.buttons) this.paint(button, state);
    let view;
    if (this.plugin.settings.floatingPauseButton === true && state.active) {
      const active = workspaceFocus(this.plugin.app.workspace).view;
      const candidate = active && this.views.includes(active) ? active : this.adapter.activeView?.();
      if (this.views.includes(candidate) && candidate.containerEl.isConnected && candidate.containerEl.ownerDocument.defaultView) view = candidate;
    }
    if (view !== this.floating?.view || (view && this.floating.doc !== view.containerEl.ownerDocument)) {
      if (!view && state.completed) require('./cat-button').finishPet(this.floating?.button);
      this.floating?.destroy(); this.floating = null;
    }
    if (view && !this.floating) this.floating = new FloatingPauseButton(this, view);
    if (this.floating) {
      const isPet = this.plugin.settings.floatingButtonStyle === 'cat-full';
      if (this.floating.root.classList.contains('has-full-pet') !== isPet) this.floating.layout();
      this.floating.updateVisibility();
    }
  }
  destroy() { this.destroyed = true; this.floating?.destroy(); this.floating = null; this.buttons.clear(); this.views = []; }
}

class FloatingPauseButton {
  constructor(controls, view) {
    this.controls = controls; this.view = view; this.host = view.containerEl; this.doc = this.host.ownerDocument; this.win = this.doc.defaultView;
    const position = this.win.getComputedStyle(this.host).position;
    this.ownedClass = (!position || position === 'static') && !this.host.classList.contains('cozy-playback-host');
    if (this.ownedClass) this.host.classList.add('cozy-playback-host');
    this.root = this.doc.createElement('div'); this.root.className = 'cozy-floating-controls'; this.host.append(this.root);
    this.button = controls.button(this.root, 'toggle', true);
    bindPetDrag(this.button,pos=>{this.petPosition=pos;this.layout();});
    this.stopSlot = this.doc.createElement('div'); this.stopSlot.className = 'cozy-floating-stop-slot'; this.root.append(this.stopSlot);
    this.stopButton = controls.button(this.stopSlot, 'stop'); this.stopButton.classList.add('cozy-floating-stop');
    this.seekSlots = ['back', 'forward'].map(action => {
      const slot = this.doc.createElement('div'); slot.className = `cozy-floating-seek-slot cozy-floating-${action}-slot`; this.root.append(slot);
      return { slot, button: controls.button(slot, action) };
    });
    this.speedSlots = ['slower', 'faster'].map(action => {
      const slot = this.doc.createElement('div'); slot.className = `cozy-floating-speed-slot cozy-floating-${action}-slot`; this.root.append(slot);
      return { slot, button: controls.button(slot, action) };
    });
    this.touch = this.doc.body.classList.contains('is-mobile') || !this.win.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    this.enter = event => { this.input(event); this.hovered = !this.touch; this.updateVisibility(); };
    this.leave = () => { this.hovered = false; this.updateVisibility(true); };
    this.pointer = event => { this.pointerFocus = true; this.keyboardFocus = false; this.input(event); this.updateVisibility(); };
    this.focus = () => { if (!this.pointerFocus) this.keyboardFocus = true; this.updateVisibility(); };
    this.blur = event => {
      if (this.root.contains(event.relatedTarget)) return;
      this.pointerFocus = false; this.keyboardFocus = false; this.updateVisibility(true);
    };
    this.key = () => { this.pointerFocus = false; this.keyboardFocus = true; this.updateVisibility(); };
    this.root.addEventListener('pointerenter', this.enter); this.root.addEventListener('pointerleave', this.leave);
    this.root.addEventListener('pointerdown', this.pointer); this.root.addEventListener('focusin', this.focus);
    this.root.addEventListener('focusout', this.blur); this.root.addEventListener('keydown', this.key);
    this.resize = () => this.schedule();
    this.win.addEventListener('resize', this.resize);
    this.win.visualViewport?.addEventListener('resize', this.resize);
    this.win.visualViewport?.addEventListener('scroll', this.resize);
    if (this.win.ResizeObserver) this.observer = new this.win.ResizeObserver(this.resize);
    if (this.win.MutationObserver) this.attributes = new this.win.MutationObserver(this.resize);
    this.configure();
  }
  input(event) {
    const wasTouch = this.touch;
    if (['mouse', 'touch', 'pen'].includes(event.pointerType)) this.touch = this.doc.body.classList.contains('is-mobile') || event.pointerType !== 'mouse';
    this.root.classList.toggle('is-touch-controls', this.touch);
    if (wasTouch !== this.touch) this.layout();
  }
  updateVisibility(delay = false) {
    if (this.destroyed) return;
    this.root.classList.toggle('is-touch-controls', this.touch);
    const stopEnabled = this.controls.plugin.settings.floatingStopButton !== false && this.stopFits !== false;
    const seekEnabled = this.controls.plugin.settings.floatingSeekButtons === true && this.seekFits === true;
    const speedEnabled = this.controls.plugin.settings.floatingSpeedButtons === true && this.speedFits === true;
    this.stopSlot.hidden = !stopEnabled;
    for (const [slots, enabled] of [[this.seekSlots, seekEnabled], [this.speedSlots, speedEnabled]]) {
      for (const { slot, button } of slots) {
        slot.hidden = !enabled;
        if (!enabled && this.doc.activeElement === button) this.button.focus({ preventScroll: true });
      }
    }
    if (!stopEnabled && this.doc.activeElement === this.stopButton) this.button.focus({ preventScroll: true });
    for (const {slot,button} of this.extraSlots || []) {
      slot.hidden=!this.extraFits;
      if (slot.hidden && this.doc.activeElement===button) this.button.focus({preventScroll:true});
    }
    const enabled = stopEnabled || seekEnabled || speedEnabled || this.extraFits;
    const show = enabled && (this.touch || this.hovered || this.keyboardFocus);
    if (show || !enabled) { clearTimeout(this.hideTimer); this.hideTimer = null; }
    if (show || !enabled) this.root.classList.toggle('is-expanded', !!show);
    else if (delay && !this.hideTimer) this.hideTimer = setTimeout(() => {
      this.hideTimer = null; this.root.classList.remove('is-expanded');
    }, 250);
    else if (!delay && !this.hideTimer) this.root.classList.remove('is-expanded');
  }
  configure() {
    if (this.destroyed) return;
    const obstacles = [...this.doc.querySelectorAll(OBSTACLES)];
    if (!this.obstacles || obstacles.length !== this.obstacles.length || obstacles.some((el, i) => el !== this.obstacles[i])) {
      this.obstacles = obstacles; this.observer?.disconnect(); this.attributes?.disconnect();
      this.observer?.observe(this.host); this.observer?.observe(this.button);
      for (const el of obstacles) {
        this.observer?.observe(el);
        this.attributes?.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
      }
    }
    this.layout();
  }
  schedule() {
    if (this.destroyed || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.layout(); }, 40);
  }
  layout() {
    if (this.destroyed || !this.doc.defaultView || this.win.closed) return;
    const settings=this.controls.plugin.settings;
    const isPet=settings.floatingButtonStyle==='cat-full';
    this.root.classList.toggle('has-full-pet', isPet);
    if(isPet)this.root.style.setProperty('--cozy-pet-size',petSettings(settings).catSize+'px');
    else this.root.style.removeProperty('--cozy-pet-size');
    if(!isPet || !settings.catDrag)this.petPosition=null;
    const host = this.host.getBoundingClientRect(), viewport = this.win.visualViewport;
    const top = Math.max(host.top, viewport?.offsetTop || 0);
    const end = Math.min(host.bottom, (viewport?.offsetTop || 0) + (viewport?.height || this.win.innerHeight));
    const right = Math.min(host.right, (viewport?.offsetLeft || 0) + (viewport?.width || this.win.innerWidth));
    const style = this.win.getComputedStyle(this.button);
    const height = parseFloat(style.height) || 44, width = parseFloat(style.width) || 44;
    const safeBottom = parseFloat(style.scrollMarginBottom) || 0;
    const safeRight = parseFloat(style.scrollMarginRight) || 0;
    const left = Math.max(host.left, viewport?.offsetLeft || 0);
    const extras=selectedExtras(this.controls.plugin.settings);
    if (this.extraKey!==extras.join()) {
      for (const {button,slot} of this.extraSlots || []) { this.controls.forget(button); slot.remove(); }
      this.extraKey=extras.join();
      this.extraSlots=extras.map((action,i)=>{
        const slot=this.doc.createElement('div');
        slot.className='cozy-floating-speed-slot cozy-extra-slot';
        slot.style.setProperty('left',['0','calc(-100% - 8px)','calc(100% + 8px)'][i]);
        this.root.append(slot);
        return {slot,button:this.controls.button(slot,action)};
      });
    }
    const seekRoom = (extras.length>1 || this.controls.plugin.settings.floatingSeekButtons === true || this.controls.plugin.settings.floatingSpeedButtons === true)
      && right - left - safeRight >= 3 * width + 40;
    // Reserve both side buttons before hover so the pause target never moves under the pointer.
    const reserve = seekRoom ? width + 8 : 0;
    const maxX = right - 16 - safeRight - width - reserve, maxBottom=end-12-safeBottom;
    const x = Math.min(maxX,Math.max(left+reserve+10,this.petPosition?.x ?? maxX));
    let bottom = Math.min(maxBottom,Math.max(top+height+14,this.petPosition?.bottom ?? maxBottom));
    const bars = (this.obstacles || []).map(el => {
      if (el.classList.contains('cozy-mini-panel')) return null;
      const rect = el.getBoundingClientRect(), css = this.win.getComputedStyle(el);
      return rect.width && rect.height && css.display !== 'none' && css.visibility !== 'hidden' ? rect : null;
    }).filter(Boolean).sort((a, b) => b.bottom - a.bottom);
    if (this.petPosition) {
      for(const bar of bars)if(bar.bottom<top+height+110 && bar.top<=top+height && bar.left<x+width && bar.right>x)
        bottom=Math.min(maxBottom,Math.max(bottom,bar.bottom+height+12));
    }
    for (const rect of bars) {
      if (rect.left < x + width + reserve && rect.right > x - reserve && rect.top < bottom + 12 && rect.bottom > bottom - height - 12) bottom = rect.top - 12;
    }
    const outline = this.host.querySelector('.cozy-mini-panel:not([hidden])');
    const panel = outline?.getBoundingClientRect();
    if(this.petPosition && panel?.width && panel.left<x+width+8 && panel.right>x-8 && panel.top<bottom+8 && panel.bottom>bottom-height-8){
      this.petPosition=null;return this.layout();
    }
    const overlapsOutline = panel?.width && panel?.height && panel.left < x + width + 8 && panel.right > x - 8
      && panel.top < bottom + 8 && panel.bottom > bottom - height - 8;
    // On a very short viewport the outline's own pause control is available; do not cover its headings.
    this.root.hidden = this.button.hidden = !host.width || !host.height || !!overlapsOutline || x < Math.max(host.left, viewport?.offsetLeft || 0) + 8 || bottom - height < top + 12;
    this.root.style.setProperty('--cozy-playback-right', `${Math.max(16, host.right - x - width)}px`);
    this.root.style.setProperty('--cozy-playback-bottom', `${Math.max(12, host.bottom - bottom)}px`);
    const stopTop = bottom - 2 * height - 8, stopBottom = bottom - height;
    const blocked = rect => rect.left < x + width + 4 && rect.right > x - 4 && rect.top < stopBottom && rect.bottom > stopTop - 4;
    this.stopFits = stopTop >= top + 12 && !bars.some(blocked) && !(panel?.width && panel?.height && blocked(panel));
    const blocksSeek = rect => rect.left < x + width + reserve + 4 && rect.right > x - reserve - 4
      && rect.top < bottom + 4 && rect.bottom > bottom - height - 4;
    this.seekFits = seekRoom && !bars.some(blocksSeek) && !(panel?.width && panel?.height && blocksSeek(panel));
    const blocksSpeed = rect => rect.left < x + width + reserve + 4 && rect.right > x - reserve - 4
      && rect.top < stopBottom && rect.bottom > stopTop - 4;
    this.speedFits = seekRoom && stopTop >= top + 12 && !bars.some(blocksSpeed) && !(panel?.width && panel?.height && blocksSpeed(panel));
    const rowAbove=this.speedFits && this.controls.plugin.settings.floatingSpeedButtons ||
      this.stopFits && this.controls.plugin.settings.floatingStopButton!==false;
    const extraBottom = rowAbove ? stopTop : stopBottom, extraTop=extraBottom-height-8;
    const overlaps=rect=>rect.left<x+width+reserve+4 && rect.right>x-reserve-4
      && rect.top<extraBottom && rect.bottom>extraTop-4;
    this.extraFits=!!extras.length && (extras.length===1 || seekRoom) && extraTop>=top+12
      && !bars.some(overlaps) && !(panel?.width && panel?.height && overlaps(panel));
    for (const {slot} of this.extraSlots) slot.style.setProperty('bottom',rowAbove?'calc(200% + 8px)':'100%');
    this.updateVisibility();
  }
  destroy() {
    this.destroyed = true; clearTimeout(this.timer); clearTimeout(this.hideTimer); this.observer?.disconnect(); this.attributes?.disconnect();
    this.win.removeEventListener('resize', this.resize);
    this.win.visualViewport?.removeEventListener('resize', this.resize);
    this.win.visualViewport?.removeEventListener('scroll', this.resize);
    this.root.removeEventListener('pointerenter', this.enter); this.root.removeEventListener('pointerleave', this.leave);
    this.root.removeEventListener('pointerdown', this.pointer); this.root.removeEventListener('focusin', this.focus);
    this.root.removeEventListener('focusout', this.blur); this.root.removeEventListener('keydown', this.key);
    this.controls.forget(this.button); this.controls.forget(this.stopButton);
    [...this.seekSlots, ...this.speedSlots, ...(this.extraSlots||[])].forEach(({ button }) => this.controls.forget(button)); this.root.remove();
    if (this.ownedClass) this.host.classList.remove('cozy-playback-host');
  }
}

function addFloatingPauseSetting(container, plugin, Setting) {
  const zh = plugin.settings.settingsLanguage === 'chinese';
  new Setting(container).setName(zh ? '悬浮播放控制' : 'Floating playback controls')
    .setDesc(zh ? '默认关闭。朗读或暂停时，在当前文档右下角显示暂停／继续按钮，可附加停止、前后跳转和倍速按钮；停止或结束后隐藏。只控制已有朗读，不会开始新的朗读。'
      : 'Off by default. Show pause/resume with optional Stop, seek and speed buttons at the current document\'s lower-right during active or paused reading. Hidden after stop or completion; never starts new speech.')
    .addToggle(toggle => toggle.setValue(plugin.settings.floatingPauseButton === true).onChange(async value => {
      plugin.settings.floatingPauseButton = value; more.hidden = !value;
      if (!value) more.open = false;
      plugin.miniOutline?.sync(); await plugin.saveSettings();
    }));
  const more = container.createEl('details', { cls: 'cozy-floating-settings' });
  more.hidden = plugin.settings.floatingPauseButton !== true;
  more.createEl('summary', { text: zh ? '更多悬浮按钮选项' : 'More floating control options' });
  const styleRow = new Setting(more).setName(zh ? '悬浮播放按钮样式' : 'Floating playback button style');
  const sample = styleRow.controlEl.createEl('span', { cls:'cozy-cat-sample' });
  sample.setAttribute('aria-hidden','true');
  const style = floatingStyle(plugin.settings.floatingButtonStyle);
  floatingIconTarget(sample,style,'playing');
  styleRow.addDropdown(drop => drop
    .addOption('standard', zh ? '标准图标（默认）' : 'Standard icon (default)')
    .addOption('cat-static', zh ? '小橘猫 · 静态' : 'Orange cat · Static')
    .addOption('cat-animated', zh ? '小橘猫 · 动态' : 'Orange cat · Animated')
    .addOption('cat-full',zh?'全身小橘猫':'Orange cat · Full body')
    .setValue(style).onChange(async value => {
      const next = floatingStyle(value);
      plugin.settings.floatingButtonStyle = next;
      syncPet();
      plugin.miniOutline?.sync();
      await plugin.saveSettings();
    }));
  const petRows=[];
  const syncPet = ()=>{
    for (const row of petRows) row.settingEl.hidden=plugin.settings.floatingButtonStyle!=='cat-full';
    floatingIconTarget(sample,plugin.settings.floatingButtonStyle,'playing',plugin.settings);
  };
  const updatePet = async (key,value)=>{
    plugin.settings[key]=value;syncPet();plugin.miniOutline?.sync();await plugin.saveSettings();
  };
  const prefs=petSettings(plugin.settings);
  petRows.push(new Setting(more).setName(zh?'小猫大小':'Cat size')
    .addDropdown(d=>d.addOption('48','48 px').addOption('64','64 px').addOption('80','80 px')
      .setValue(String(prefs.catSize)).onChange(v=>updatePet('catSize',Number(v)))));
  petRows.push(new Setting(more).setName(zh?'小猫动画':'Cat motion')
    .addDropdown(d=>d.addOption('off',zh?'关闭':'Off').addOption('gentle',zh?'轻柔':'Gentle').addOption('lively',zh?'活泼':'Lively')
      .setValue(prefs.catMotion).onChange(v=>updatePet('catMotion',v))));
  petRows.push(new Setting(more).setName(zh?'允许拖动小猫':'Drag cat in this view')
    .addToggle(t=>t.setValue(prefs.catDrag).onChange(v=>updatePet('catDrag',v))));
  petRows.push(new Setting(more).setName(zh?'暂停 30 秒后休息':'Rest after 30 seconds paused')
    .addToggle(t=>t.setValue(prefs.catSleep).onChange(v=>updatePet('catSleep',v))));
  syncPet();
  new Setting(more).setName(zh ? '显示停止朗读按钮' : 'Show stop reading button')
    .setDesc(zh ? '在暂停／继续按钮上方提供停止朗读操作。鼠标悬停或键盘聚焦时显示，触屏端常显。'
      : 'Show Stop reading above pause/resume on hover or keyboard focus. Always visible on touch screens.')
    .addToggle(toggle => toggle.setValue(plugin.settings.floatingStopButton !== false).onChange(async value => {
      plugin.settings.floatingStopButton = value; plugin.miniOutline?.sync(); await plugin.saveSettings();
    }));
  new Setting(more).setName(zh ? '显示前后 5 秒按钮' : 'Show 5-second seek buttons')
    .setDesc(zh ? '默认关闭。在暂停／继续按钮左右显示后退、前进 5 秒。鼠标悬停或键盘聚焦时显示，触屏端常显；不支持按秒跳转时禁用。空间不足时隐藏。'
      : 'Off by default. Show Back/Forward 5 seconds beside pause/resume on hover or keyboard focus; always visible on touch. Disabled when seeking is unavailable and hidden when space is insufficient.')
    .addToggle(toggle => toggle.setValue(plugin.settings.floatingSeekButtons === true).onChange(async value => {
      plugin.settings.floatingSeekButtons = value; plugin.miniOutline?.sync(); await plugin.saveSettings();
    }));
  new Setting(more).setName(zh ? '显示 ±0.25x 倍速按钮' : 'Show 0.25x speed step buttons')
    .setDesc(zh ? '默认关闭。在上方左右显示减慢／加快 0.25x，调整播放倍速而不重新合成。悬停或键盘聚焦时显示，触屏端常显；空间不足时隐藏。不支持实时倍速的引擎会禁用。'
      : 'Off by default. Show slower/faster 0.25x buttons above the side controls. Adjust playback without re-synthesis. Visible on hover/focus, always visible on touch, and hidden if space is insufficient. Disabled for engines without live rate control.')
    .addToggle(toggle => toggle.setValue(plugin.settings.floatingSpeedButtons === true).onChange(async value => {
      plugin.settings.floatingSpeedButtons = value; volumeRow.settingEl.hidden = !value;
      plugin.miniOutline?.sync(); await plugin.saveSettings();
    }));
  const volumeRow = new Setting(more).setName(zh ? '右键调整音量（±10%）' : 'Right-click volume steps (10%)')
    .setDesc(zh ? '默认关闭。启用后，倍速加减按钮的主键仍调整 0.25x，鼠标右键改为调整 10% 音量。悬停显示当前倍速和音量；不接管正文菜单，触屏仍使用原有音量滑条。'
      : 'Off by default. Primary clicks still change speed by 0.25x; secondary mouse clicks change volume by 10%. Tooltips show both values. Document menus are unaffected; touch users retain the volume slider.')
    .addToggle(toggle => toggle.setValue(plugin.settings.floatingRightClickVolume === true).onChange(async value => {
      plugin.settings.floatingRightClickVolume = value; plugin.miniOutline?.sync(); await plugin.saveSettings();
    }));
  volumeRow.settingEl.hidden = plugin.settings.floatingSpeedButtons !== true;
  for (let i=1;i<=3;i++) {
    const key='floatingExtra'+i;
    new Setting(more).setName((zh?'附加按钮 ':'Extra button ')+i)
      .addDropdown(drop=>{
        drop.addOption('',zh?'不显示':'Hidden');
        for (const [action,[,en,cn]] of Object.entries(EXTRAS)) drop.addOption(action,zh?cn:en);
        drop.setValue(plugin.settings[key] || '').onChange(async value=>{
          plugin.settings[key]=value;
          plugin.miniOutline?.sync();
          await plugin.saveSettings();
        });
      });
  }
}

module.exports = { PlaybackControls, FloatingPauseButton, addFloatingPauseSetting };
