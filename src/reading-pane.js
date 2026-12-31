'use strict';

const { workspaceFocus } = require('./workspace-focus');

// Mark every verified copy, but only navigate in one. The toolbar may be clicked
// before Obsidian has changed focus (especially in a popout).
function readingLeaf(workspace, type, path, initiator, leaves = workspace.getLeavesOfType?.(type) || []) {
  const matches = leaves.filter(leaf => leaf.view?.file?.path === path);
  if (matches.length < 2) return matches[0];
  const explicit = matches.find(leaf => leaf.view === initiator);
  if (explicit) return explicit;
  const doc = initiator?.containerEl?.ownerDocument || initiator?.contentEl?.ownerDocument;
  const local = doc && matches.filter(({ view }) => (view.containerEl || view.contentEl)?.ownerDocument === doc);
  const candidates = local?.length ? local : matches;
  const { view } = workspaceFocus(workspace);
  const active = candidates.find(leaf => leaf.view === view);
  if (active) return active;
  const recent = workspace.getMostRecentLeaf?.();
  return candidates.find(leaf => leaf.view === recent?.view)
    || candidates.find(({ view }) => (view.containerEl || view.contentEl)?.getClientRects?.().length)
    || candidates[0];
}

function ownsReadingPane(view, node) {
  const root = view?.contentEl || view?.containerEl;
  return !root || root === node || !!(node && root.contains?.(node));
}

module.exports = { readingLeaf, ownsReadingPane };
