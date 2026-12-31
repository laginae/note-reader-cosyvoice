'use strict';

function openExternalUrl(url) {
  try {
    // With noopener, a successful open can return null instead of a window handle.
    return typeof window !== 'undefined' && typeof window.open === 'function'
      && window.open(url, '_blank', 'noopener,noreferrer') !== false;
  } catch {
    return false;
  }
}

module.exports = { openExternalUrl };
