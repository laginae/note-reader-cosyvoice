'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { MiniOutlineManager } = require('../src/mini-outline');

function fixture(t) {
  const dom = new JSDOM('<main></main>');
  const doc = dom.window.document;
  const views = Array.from({ length: 12 }, (_, i) => {
    const containerEl = doc.createElement('article');
    doc.body.append(containerEl);
    return { containerEl, file: { path: 'example-' + i + '.md' } };
  });
  const leaf = { view: views[0] };
  const settings = { miniOutlineMode: 'off', miniOutlineStartup: false };
  const plugin = { settings, app: { workspace: { activeLeaf: leaf } } };
  const calls = [], state = { active: false, canToggle: true, session: {} };
  const adapter = {
    views: () => views, activeView: () => leaf.view, valid: () => true,
    busy: () => false, positions: () => ({}), playback: () => state,
    togglePlayback: () => { state.paused = !state.paused; },
    load: async view => {
      calls.push(view.file.path);
      return { kind: 'markdown', entries: [{ title: 'Example', level: 1 }] };
    },
    loadCollapsed: () => { calls.push('collapsed'); },
  };
  const manager = new MiniOutlineManager(plugin, adapter, { setIcon() {} });
  t.after(() => { manager.destroy(); dom.window.close(); });
  return { manager, doc, views, leaf, settings, calls, state, adapter };
}

test('off: idle sync, editor changes and playback ticks install no outline DOM or pane listeners', t => {
  const { manager, doc, views, calls } = fixture(t);
  const listeners = [doc, doc.defaultView, ...views.map(view => view.containerEl)]
    .map(target => t.mock.method(target, 'addEventListener'));
  for (const view of views) {
    manager.sync();
    manager.invalidate(view.file);
    manager.update();
  }
  assert.equal(manager.panels.size, 0);
  assert.equal(manager.states.size, 0);
  assert.equal(manager.playback.buttons.size, 0);
  assert.deepEqual(manager.playback.views, views);
  assert.deepEqual(calls, []);
  assert.deepEqual(listeners.flatMap(fn => fn.mock.calls.map(c => c.arguments[0])), []);
  assert.equal(doc.querySelector('.cozy-mini-toc'), null);
});

test('off: command and explicit toolbar target create only the requested panel and close releases it', async t => {
  const { manager, doc, views, calls } = fixture(t);
  const remove = t.mock.method(doc, 'removeEventListener');
  await manager.toggle();
  const panel = manager.panels.get(views[0]);
  assert.ok(panel.opened && panel.launcher.hidden);
  manager.sync();
  assert.equal(manager.panels.size, 1);
  await manager.toggle(views[2]);
  assert.ok(panel.destroyed);
  assert.ok(manager.panels.get(views[2]).opened);
  assert.deepEqual(calls, ['example-0.md', 'example-2.md']);
  await manager.toggle(views[2]);
  assert.equal(manager.panels.size, 0);
  assert.equal(manager.playback.buttons.size, 0);
  assert.equal(doc.querySelector('.cozy-mini-toc'), null);
  for (const name of ['pointerdown', 'pointerover', 'keydown']) {
    assert.equal(remove.mock.calls.filter(c => c.arguments[0] === name).length, 2);
  }
  manager.sync();
  assert.equal(manager.panels.size, 0);
});

test('off: pinned command follows file replacement and active leaves but not unsupported panes', async t => {
  const { manager, views, leaf, calls } = fixture(t);
  await manager.toggle();
  const first = manager.currentPanel;
  first.pin.click();
  await Promise.resolve();
  assert.equal(first.state.pinned, true);
  views[0].file = { path: 'second-example.md' };
  manager.sync();
  await Promise.resolve();
  assert.ok(first.opened && first.state.pinned);
  assert.equal(first.file, views[0].file);
  leaf.view = {};
  views[0].containerEl.remove();
  manager.sync();
  assert.equal(manager.panels.size, 0);
  leaf.view = views[1];
  manager.sync();
  await Promise.resolve();
  assert.ok(manager.currentPanel.opened && manager.currentPanel.state.pinned);
  assert.equal(manager.currentPanel.file, views[1].file);
  assert.deepEqual(calls, ['example-0.md', 'second-example.md', 'example-1.md']);
  manager.currentPanel.close();
  leaf.view = views[3];
  manager.sync();
  assert.equal(manager.panels.size, 0);
});

test('off: an explicit toggle while the pin follows the active leaf does not immediately close the target', async t => {
  const { manager, views, leaf, calls } = fixture(t);
  await manager.toggle();
  manager.currentPanel.pin.click();
  await Promise.resolve();
  leaf.view = views[4];
  await manager.toggle();
  assert.equal(manager.currentPanel.opened, true);
  assert.equal(manager.currentPanel.state.pinned, true);
  assert.deepEqual(calls, ['example-0.md', 'example-4.md']);
  await manager.toggle();
  assert.equal(manager.panels.has(views[4]), false);
});

test('off: floating playback follows active panes without opening the outline', async t => {
  const { manager, leaf, views, settings, state, calls } = fixture(t);
  settings.floatingPauseButton = true;
  manager.sync();
  state.active = true;
  manager.update();
  assert.equal(manager.playback.floating.view, leaf.view);
  manager.playback.floating.button.click();
  await Promise.resolve();
  assert.equal(state.paused, true);
  leaf.view = views[4];
  manager.update();
  assert.equal(manager.playback.floating.view, leaf.view);
  assert.equal(manager.panels.size, 0);
  assert.deepEqual(calls, []);
  state.active = false;
  manager.update();
  assert.equal(manager.playback.floating, null);
});

test('turning off releases idle launchers, preserves an open outline, and cancels a late load on close', async t => {
  const { manager, views, settings, adapter } = fixture(t);
  settings.miniOutlineMode = 'always';
  manager.sync();
  assert.equal(manager.panels.size, views.length);
  let complete;
  adapter.load = () => new Promise(resolve => { complete = resolve; });
  const loading = manager.toggle();
  const panel = manager.currentPanel;
  settings.miniOutlineMode = 'off';
  manager.sync();
  assert.equal(manager.panels.size, 1);
  assert.equal(panel.opened, true);
  panel.close();
  complete({ entries: [{ title: 'Late example', level: 1 }] });
  await loading;
  assert.equal(manager.panels.size, 0);
  assert.equal(panel.rows.size, 0);
  assert.equal(panel.root.isConnected, false);
  settings.miniOutlineMode = 'always';
  manager.sync();
  assert.equal(manager.panels.get(views[1]).launcher.hidden, false);
});
