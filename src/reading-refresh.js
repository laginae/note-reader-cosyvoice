'use strict';

const { applyAppearance, releaseAppearance } = require('./reader-appearance');

// A leaf can be activated before its editor has a viewport, and Obsidian may
// restore the tab's own scroll position after that. Recheck once after layout.
function installReadingRefresh(plugin) {
  const workspace = plugin.app.workspace, windows = new Map();
  let first, settled, disposed = false;
  function refresh(session) {
    if (disposed || plugin.systemSpeechUnloaded || plugin.activeSession !== session || session.stopped) return;
    const controller = { markdown: plugin.noteHighlights, pdf: plugin.pdfHighlights,
      html: plugin.htmlHighlights, web: plugin.htmlHighlights }[session.sourceKind];
    if (controller) {
      // Forget only the last viewport measurement, never the user's browse pause.
      controller.resetFollowing?.();
      controller.update();
    }
    for (const view of plugin.documentViews || []) view.render?.();
  }
  function schedule() {
    clearTimeout(first); clearTimeout(settled);
    const session = plugin.activeSession;
    if (!session || session.stopped || session.kind === 'audio-export' || disposed) return;
    first = setTimeout(() => refresh(session), 32);
    settled = setTimeout(() => refresh(session), 260);
  }
  function syncWindows() {
    if (disposed || plugin.systemSpeechUnloaded) return;
    applyAppearance(plugin);
    for (const [doc, off] of windows) if (!plugin.highlightDocuments.has(doc)) {
      off(); windows.delete(doc);
    }
    for (const doc of plugin.highlightDocuments) {
      const win = doc.defaultView;
      if (!win || windows.has(doc)) continue;
      const visible = () => { if (!doc.hidden) schedule(); };
      doc.addEventListener('visibilitychange', visible);
      win.addEventListener('focus', visible);
      win.addEventListener('resize', visible);
      windows.set(doc, () => {
        doc.removeEventListener('visibilitychange', visible);
        win.removeEventListener('focus', visible);
        win.removeEventListener('resize', visible);
      });
    }
    schedule();
  }
  for (const event of ['file-open', 'active-leaf-change']) plugin.registerEvent(workspace.on(event, schedule));
  for (const event of ['layout-change', 'window-open']) plugin.registerEvent(workspace.on(event, syncWindows));
  plugin.registerEvent(workspace.on('window-close', (_container, win) => {
    const doc = win?.document;
    if (doc) {
      windows.get(doc)?.(); windows.delete(doc);
      releaseAppearance(plugin, doc);
      const belongsToWindow = view => (view?.containerEl || view?.contentEl)?.ownerDocument === doc;
      if (belongsToWindow(plugin.lastMarkdownView)) plugin.lastMarkdownView = null;
      if (belongsToWindow(plugin.lastWebPageView)) plugin.lastWebPageView = null;
      if (belongsToWindow(plugin.webReaderRange?.view)) plugin.webReaderRange = null;
      if (belongsToWindow(plugin.documentReturnLeaf?.view)) plugin.documentReturnLeaf = null;
    }
    schedule();
  }));
  workspace.onLayoutReady?.(syncWindows);
  plugin.register(() => {
    disposed = true;
    clearTimeout(first); clearTimeout(settled);
    for (const off of windows.values()) off();
    windows.clear();
  });
}

module.exports = { installReadingRefresh };
