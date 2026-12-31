'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { JSDOM } = require('jsdom');
const { workspaceFocus } = require('../src/workspace-focus');
const { MiniOutlineManager } = require('../src/mini-outline');

function mockHost(t, host) {
  const load = Module._load;
  t.mock.method(Module, '_load', function (name, ...args) {
    return name === 'obsidian' ? host : load.call(this, name, ...args);
  });
}

test('typed focus never substitutes a recent leaf for a sidebar, detached view or null', t => {
  class View {}
  mockHost(t, { View });
  const leaf = { view: new View() };
  leaf.view.leaf = leaf;
  let current = leaf.view;
  const workspace = {
    getActiveViewOfType(type) { assert.equal(type, View); return current; },
    get activeLeaf() { assert.fail('deprecated getter'); },
    getMostRecentLeaf() { assert.fail('recent is not active'); },
  };
  const manager = Object.create(MiniOutlineManager.prototype);
  manager.plugin = { app: { workspace } };
  manager.adapter = { activeView: () => leaf.view };
  assert.equal(workspaceFocus(workspace).leaf, leaf);
  assert.equal(manager.activePane(), current);
  current = Object.assign(new View(), { getViewType: () => 'search' });
  assert.equal(manager.activePane(), current);
  assert.equal(workspaceFocus(workspace).leaf, null);
  current.leaf = leaf; // A different view now owns the leaf.
  assert.equal(manager.activePane(), null);
  assert.equal(workspaceFocus(workspace).leaf, null);
  current = null;
  assert.equal(manager.activePane(), null);
  assert.equal(workspaceFocus(workspace).leaf, null);
});

test('legacy focus preserves leaf identity only when the typed API is unavailable', t => {
  mockHost(t, {});
  const leaf = { view: { file: { path: 'sample.md' } } };
  assert.equal(workspaceFocus({ activeLeaf: leaf }).leaf, leaf);
  assert.equal(workspaceFocus({ activeLeaf: leaf, getActiveViewOfType: assert.fail }).view, leaf.view);
  assert.equal(workspaceFocus(null).view, null);
  assert.equal(workspaceFocus({ getMostRecentLeaf: () => leaf }).leaf, null);
});

test('pane layers and logical spacing preserve physical placement and unrelated controls', t => {
  const dom = new JSDOM('<body dir="rtl"><button data-pet-drag="true"></button>' +
    '<div class="cozy-mini-toc" data-side="left"><div class="cozy-mini-row" style="--cozy-mini-depth:2"></div></div>' +
    '<div class="cozy-floating-controls"></div><div class="cozy-timeline-preview"></div>' +
    '<button class="cozy-floating-playback" data-cozy-cat="cat-full" data-cat-phase="resting">' +
    '<span class="cozy-cat-awake"></span><span class="cozy-cat-listen"></span>' +
    '<span class="cozy-cat-action"></span></button></body>');
  t.after(() => dom.window.close());
  const doc = dom.window.document, style = doc.createElement('style');
  style.textContent = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
  doc.head.append(style);
  const css = selector => dom.window.getComputedStyle(doc.querySelector(selector));
  assert.equal(css('.cozy-mini-toc').left, '10px');
  assert.equal(css('.cozy-mini-row').paddingInlineStart, '26px');
  assert.notEqual(css('[data-pet-drag]').cursor, 'grab');
  assert.equal(css('.cozy-cat-awake').display, 'inline');
  assert.equal(css('.cozy-cat-listen').display, 'none');
  assert.equal(css('.cozy-cat-action').opacity, '1');
  doc.querySelector('.cozy-floating-playback').dataset.catPhase = 'playing';
  assert.equal(css('.cozy-cat-awake').display, 'none');
  assert.notEqual(css('.cozy-cat-listen').display, 'none');
  const rules = Array.from(style.sheet.cssRules);
  const layer = selector => rules.find(rule => rule.selectorText === selector && rule.style.zIndex).style.zIndex;
  assert.match(layer('.cozy-mini-toc'), /--layer-cover/);
  assert.match(layer('.cozy-floating-controls'), /--layer-cover.*\+ 1/);
  assert.match(layer('.cozy-pet-finish'), /--layer-cover.*\+ 2/);
  assert.match(layer('.cozy-timeline-preview'), /--layer-popover/);
});

test('duplicate documents follow the exact active view, not another copy of the same file', t => {
  class View {}
  mockHost(t, { View });
  const { readingLeaf } = require('./reading-pane');
  const leaves = [1, 2].map(() => {
    const view = Object.assign(new View(), { file: { path: 'sample.pdf' } });
    view.leaf = { view };
    return view.leaf;
  });
  const workspace = {
    getActiveViewOfType: () => leaves[1].view,
    getMostRecentLeaf: () => leaves[0],
  };
  assert.equal(readingLeaf(workspace, 'pdf', 'sample.pdf', null, leaves), leaves[1]);
  assert.equal(readingLeaf(workspace, 'pdf', 'sample.pdf', leaves[0].view, leaves), leaves[0]);
});

test('OCR heading uses the native Setting API or a searchable heading on older hosts', t => {
  mockHost(t, {});
  const { addOcrSettings } = require('./ocr-entry');
  const plugin = { settings: { settingsLanguage: 'english' } };
  const rows = [];
  const container = { createEl(tag, attrs) { rows.push({ tag, ...attrs }); return this; } };
  class Setting {
    setName(title) { this.title = title; return this; }
    setDesc() { return this; }
    addText() { return this; }
    addToggle() { return this; }
    addDropdown() { return this; }
  }
  class NativeSetting extends Setting {
    setHeading() {
      this.settingEl = { classList: { add: cls => rows.push({ tag: 'native', cls, text: this.title }) } };
      return this;
    }
  }
  for (const [Ctor, tag] of [[NativeSetting, 'native'], [Setting, 'h3']]) {
    rows.length = 0;
    addOcrSettings(container, plugin, Ctor);
    assert.deepEqual(rows[0], { tag, cls: 'cozy-reader-settings-heading', text: 'Local OCR (optional)' });
  }
});
