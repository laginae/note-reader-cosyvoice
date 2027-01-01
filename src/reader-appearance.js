'use strict';

const APPEARANCE_DEFAULTS = { highlightColor: '#e5b83d', highlightStrength: 22, readerOpenMode: 'sidebar', noteHighlightBorder: false };
function normalizeAppearance(settings) {
  settings.highlightColor = /^#[0-9a-f]{6}$/i.test(settings.highlightColor || '') ? settings.highlightColor : APPEARANCE_DEFAULTS.highlightColor;
  const strength = Number(settings.highlightStrength);
  settings.highlightStrength = Number.isFinite(strength) ? Math.max(5, Math.min(60, Math.round(strength))) : APPEARANCE_DEFAULTS.highlightStrength;
  if (!['sidebar', 'toolbar', 'both'].includes(settings.readerOpenMode)) settings.readerOpenMode = 'sidebar';
  settings.noteHighlightBorder = settings.noteHighlightBorder === true;
  return settings;
}
function applyAppearance(plugin) {
  normalizeAppearance(plugin.settings);
  plugin.highlightDocuments ||= new Set();
  const docs = new Set();
  if (typeof document !== 'undefined') docs.add(document);
  plugin.app?.workspace?.iterateAllLeaves?.(leaf => { if (leaf.view?.containerEl?.ownerDocument) docs.add(leaf.view.containerEl.ownerDocument); });
  for (const doc of plugin.highlightDocuments) if (!docs.has(doc) || doc.defaultView?.closed) releaseAppearance(plugin, doc);
  for (const doc of docs) {
    if (!doc.documentElement || doc.defaultView?.closed) continue;
    plugin.highlightDocuments.add(doc);
    doc.documentElement.style.setProperty('--note-reader-highlight-color', plugin.settings.highlightColor);
    doc.documentElement.style.setProperty('--note-reader-highlight-strength', `${plugin.settings.highlightStrength}%`);
    doc.documentElement.style.setProperty('--note-reader-note-highlight-strength', `${Math.max(3, Math.round(plugin.settings.highlightStrength * 0.45))}%`);
    doc.documentElement.style.setProperty('--note-reader-note-border', plugin.settings.noteHighlightBorder
      ? 'inset 2px 0 var(--note-reader-highlight-color)' : 'none');
    doc.documentElement.style.setProperty('--note-reader-note-border-rtl', plugin.settings.noteHighlightBorder
      ? 'inset -2px 0 var(--note-reader-highlight-color)' : 'none');
  }
}
function releaseAppearance(plugin, doc) {
  plugin.highlightDocuments?.delete(doc);
  const style = doc.documentElement?.style;
  for (const prop of ['highlight-color', 'highlight-strength', 'note-highlight-strength', 'note-border', 'note-border-rtl']) {
    style?.removeProperty('--note-reader-' + prop);
  }
}
function clearAppearance(plugin) {
  for (const doc of plugin.highlightDocuments || []) releaseAppearance(plugin, doc);
}
module.exports = { APPEARANCE_DEFAULTS, normalizeAppearance, applyAppearance, clearAppearance, releaseAppearance };
