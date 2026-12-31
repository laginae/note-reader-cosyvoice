'use strict';

// A popout may be reported before its first leaf is attached, or close while
// its old leaves are still in the layout. Do not revive a closed document.
function watchWorkspaceDocuments(plugin, discover, attach) {
  const workspace = plugin.app.workspace, listeners = new Map(), closed = new WeakSet();
  let disposed = false;
  function remove(doc) {
    listeners.get(doc)?.();
    listeners.delete(doc);
  }
  function sync(opened) {
    if (disposed) return;
    const docs = discover(opened);
    for (const doc of listeners.keys()) {
      if (!docs.has(doc) || doc.defaultView?.closed) remove(doc);
    }
    for (const doc of docs) {
      if (!doc?.addEventListener || doc.defaultView?.closed || closed.has(doc) || listeners.has(doc)) continue;
      listeners.set(doc, attach(doc));
    }
  }
  plugin.register(() => {
    disposed = true;
    for (const doc of listeners.keys()) remove(doc);
  });
  plugin.registerEvent(workspace.on('layout-change', () => sync()));
  plugin.registerEvent(workspace.on('window-open', (_container, win) => sync(win?.document)));
  plugin.registerEvent(workspace.on('window-close', (_container, win) => {
    const doc = win?.document;
    if (doc) { closed.add(doc); remove(doc); }
  }));
  workspace.onLayoutReady?.(() => sync());
  sync();
}

function installSelectionWindows(plugin, main = typeof document !== 'undefined' ? document : null) {
  const workspace = plugin.app.workspace;
  watchWorkspaceDocuments(plugin, opened => {
    const docs = new Set([main, opened]);
    const include = leaf => {
      const view = leaf?.view;
      docs.add((view?.containerEl || view?.contentEl || view?.readerView)?.ownerDocument);
    };
    if (workspace.iterateAllLeaves) workspace.iterateAllLeaves(include);
    else {
      for (const leaf of workspace.getLeavesOfType?.('pdf') || []) include(leaf);
      for (const leaf of plugin.getWebPageLeaves?.() || []) include(leaf);
    }
    return docs;
  }, doc => {
    const visible = () => {
      if (doc.visibilityState === 'visible') plugin.syncCurrentAudioState();
    };
    const capture = () => {
      const current = documentSelection(doc);
      if (!current) return;
      plugin.capturePdfSelection(doc, current);
      plugin.captureWebReaderRange(doc, current);
    };
    doc.addEventListener('visibilitychange', visible);
    doc.addEventListener('selectionchange', capture);
    return () => {
      doc.removeEventListener('visibilitychange', visible);
      doc.removeEventListener('selectionchange', capture);
      if (plugin.lastPdfSelectionDocument === doc) {
        plugin.lastPdfSelection = null;
        plugin.lastPdfSelectionDocument = null;
      }
      if (plugin.webReaderRange?.root?.ownerDocument === doc) plugin.webReaderRange = null;
    };
  });
}

function documentSelection(doc) {
  try {
    const selection = doc?.getSelection?.();
    if (selection?.rangeCount && !selection.isCollapsed) return { selection, range: selection.getRangeAt(0) };
  } catch { /* The popout may already be closing. */ }
  return null;
}

module.exports = { watchWorkspaceDocuments, installSelectionWindows, documentSelection };
