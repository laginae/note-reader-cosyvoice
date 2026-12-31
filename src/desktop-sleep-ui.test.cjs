'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const { JSDOM } = require('jsdom');
const { desktopSleepTimer, sleepTimerCommand } = require('./desktop-playback');

function fixture(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const menus = [];
  class Menu {
    constructor() { this.items = []; }
    addItem(build) {
      const item = { setTitle(title) { this.title = title; return this; },
        setChecked(checked) { this.checked = checked; return this; }, onClick(run) { this.run = run; } };
      build(item);
      this.items.push(item);
    }
    showAtPosition(position) { this.position = position; menus.push(this); }
  }
  const load = Module._load;
  t.mock.method(Module, '_load', function (name, ...args) {
    if (name === 'obsidian') return { Plugin: class {}, Modal: class {}, ItemView: class {},
      PluginSettingTab: class {}, Menu, setIcon(el, icon) { el.dataset.icon = icon; } };
    return load.call(this, name, ...args);
  });
  const plugin = { settings: { settingsLanguage: 'english' }, renderReaderViews() {},
    getSegmentTiming: () => ({ current: 0, duration: 0 }) };
  plugin.sleepTimer = desktopSleepTimer(plugin);
  t.after(() => plugin.sleepTimer.cancel());
  return { plugin, menus };
}

test('palette command checks availability without opening a menu and needs no visible player', t => {
  const { plugin, menus } = fixture(t);
  const command = sleepTimerCommand(plugin);
  assert.equal(command.checkCallback(true), false);
  plugin.activeSession = { id: 2, chunks: ['A sample.'] };
  assert.equal(command.checkCallback(true), true);
  assert.equal(menus.length, 0);
  assert.equal(command.checkCallback(false), true);
  const { items, position } = menus[0];
  assert.ok(Number.isFinite(position.x) && Number.isFinite(position.y));
  assert.deepEqual(items.map(i => i.title), ['15 minutes', '30 minutes', '60 minutes', 'Stop after segment (no chapter found)']);
  items[1].run();
  assert.equal(plugin.sleepTimer.status(false), 'Sleep 30:00');
  plugin.activeSession.id++;
  plugin.sleepTimer.sync();
  items[0].run();
  assert.equal(plugin.sleepTimer.job, null);
  for (const kind of ['audio-export', 'voice-preview']) {
    plugin.activeSession.kind = kind;
    assert.equal(command.checkCallback(false), false);
  }
  assert.equal(menus.length, 1);
});

test('reader panel keeps the sleep button focused while the visible countdown ticks and cancels', t => {
  const { plugin, menus } = fixture(t);
  const dom = new JSDOM('<main></main>');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  Object.assign(dom.window.HTMLElement.prototype, {
    empty() { this.replaceChildren(); },
    addClass(name) { this.classList.add(name); },
    createDiv(options) { return this.createEl('div', options); },
    createSpan(options) { return this.createEl('span', options); },
    createEl(tag, options = {}) {
      const el = doc.createElement(tag);
      if (options.cls) el.className = options.cls;
      if (options.text) el.textContent = options.text;
      for (const [key, value] of Object.entries(options.attr || {})) el.setAttribute(key, value);
      this.appendChild(el);
      return el;
    },
  });
  // Exercise the source view without starting the plugin or loading a vault.
  const source = fs.readFileSync(require.resolve('./main'), 'utf8');
  const ReaderView = new Function('require', 'module', source + '\nreturn CosyVoiceReaderView;')(require, {});
  const view = new ReaderView({}, plugin);
  view.contentEl = doc.querySelector('main');
  plugin.settings.settingsLanguage = 'chinese';
  plugin.renderReaderViews = () => view.render();
  view.render();
  const button = view.contentEl.querySelector('button[data-icon="moon"]');
  const status = view.contentEl.querySelector('[role="timer"]');
  assert.equal(button.disabled, true);
  assert.equal(status.hidden, true);
  plugin.activeSession = { id: 1, chunks: ['A sample.'] };
  view.render();
  assert.equal(button.disabled, false);
  assert.equal(button.getAttribute('aria-haspopup'), 'menu');
  button.focus();
  button.click();
  menus[0].items[0].run();
  assert.equal(status.hidden, false);
  assert.equal(status.textContent, '定时 15:00');
  t.mock.timers.tick(1000);
  assert.equal(status.textContent, '定时 14:59');
  assert.equal(doc.activeElement, button);
  assert.equal(button.getAttribute('aria-label'), '睡眠定时 · 14:59');
  assert.equal(button.getAttribute('aria-pressed'), 'true');
  button.click();
  assert.equal(menus[1].items[0].checked, true);
  menus[1].items.at(-1).run();
  assert.equal(button.getAttribute('aria-pressed'), 'false');
  assert.equal(status.hidden, true);
  assert.equal(status.textContent, '');
});
