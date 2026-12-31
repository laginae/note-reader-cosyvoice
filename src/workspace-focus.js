'use strict';

// Recent leaves can belong to another tab or window. A null active view is
// authoritative; only use the legacy property if the typed API is absent.
function workspaceFocus(workspace) {
  if (typeof workspace?.getActiveViewOfType === 'function') {
    const { View } = require('obsidian');
    if (typeof View === 'function') {
      const view = workspace.getActiveViewOfType(View);
      const leaf = view?.leaf;
      if (leaf && leaf.view !== view) return { view: null, leaf: null };
      return { view: view ?? null, leaf: leaf ?? null };
    }
  }
  const leaf = workspace?.activeLeaf;
  return { view: leaf?.view ?? null, leaf: leaf ?? null };
}

module.exports = { workspaceFocus };
