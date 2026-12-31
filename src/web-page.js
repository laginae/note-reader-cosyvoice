'use strict';

const { MAX_HTML_TEXT_CHARS } = require('./html-text');
const { captureWebDocument } = require('./web-document');

const WEB_VIEW_TYPE = 'webviewer';
const WEB_TIMEOUT_MS = 15000;
const GUEST_SOURCE = typeof __NOTE_READER_WEB_GUEST__ === 'string' ? __NOTE_READER_WEB_GUEST__ : '';
const loadedGuests = new WeakSet();
const guestNames = new WeakMap();
const GUEST_MISSING = 'note-reader-guest-missing';

// Keep one bundled module per guest document. A webview can survive a reload,
// so the short request must also check the guest side before using the cache.
async function runGuest(webview, body, clearing = false) {
  if (!guestNames.has(webview)) guestNames.set(webview, 'cozy_' + require('crypto').randomBytes(16).toString('hex'));
  const name = JSON.stringify(guestNames.get(webview));
  const execute = async install => {
    // Keep the guest's purely document-local functions on this document,
    // never a writable, predictable global. Navigation gets a fresh document.
    const setup = install ? `if (!Object.hasOwn(document,${name})) {
      const guest=(function(){${GUEST_SOURCE}\nreturn NoteReaderWebDocument;})();
      Object.defineProperty(document,${name},{value:Object.freeze(guest)});
    }` : '';
    const code = `(function(){${setup}const m=Object.hasOwn(document,${name}) && document[${name}];
      if (!m || typeof m.highlightDocument !== 'function') return "${GUEST_MISSING}";
      ${body}})()`;
    let timer;
    try {
      return await Promise.race([
        webview.executeJavaScript(code),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('WEB_TIMEOUT')), WEB_TIMEOUT_MS); }),
      ]);
    } finally { clearTimeout(timer); }
  };
  const cached = loadedGuests.has(webview);
  let result = await execute(!cached && !clearing);
  if (result === GUEST_MISSING) {
    loadedGuests.delete(webview);
    if (clearing || !cached) return false;
    result = await execute(true);
  }
  if (!clearing) loadedGuests.add(webview);
  return result;
}

function isWebPageView(view) {
  return Boolean(view && typeof view.getViewType === 'function' && view.getViewType() === WEB_VIEW_TYPE);
}

function getWebPageUrl(view) {
  try {
    const value = view.webview && typeof view.webview.getURL === 'function'
      ? view.webview.getURL() : view.url;
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch (_) { return ''; }
}

function validateWebSnapshot(snapshot, expectedUrl) {
  if (!snapshot || snapshot.url !== expectedUrl || typeof snapshot.text !== 'string'
    || snapshot.text.length > MAX_HTML_TEXT_CHARS) throw new Error('WEB_CHANGED');
  const context = snapshot.selectionContext;
  if (context && (typeof context.text !== 'string' || context.text.length > MAX_HTML_TEXT_CHARS
    || !Number.isInteger(context.startOffset) || !Number.isInteger(context.endOffset)
    || context.startOffset < 0 || context.endOffset <= context.startOffset || context.endOffset > context.text.length
    || context.selectedText !== context.text.slice(context.startOffset, context.endOffset).trim())) {
    throw new Error('WEB_SELECTION');
  }
  return {
    url: expectedUrl, title: String(snapshot.title || 'Web page').slice(0, 200),
    text: snapshot.text, method: snapshot.method === 'article' ? 'article' : 'visible-body',
    selectionContext: context ? {
      text: context.text, startOffset: context.startOffset, endOffset: context.endOffset,
      selectedText: context.selectedText,
    } : null,
  };
}

async function captureWebPage(view, options = {}) {
  const url = getWebPageUrl(view);
  if (!url || ['blank', 'error'].includes(view.mode)) throw new Error('WEB_UNAVAILABLE');
  let snapshot;
  if (view.mode === 'reader') {
    const root = view.readerView;
    if (!root || !root.ownerDocument) throw new Error('WEB_UNAVAILABLE');
    snapshot = captureWebDocument(root.ownerDocument, { root, range: options.range, article: false, academic: options.academic });
    snapshot.url = url;
    snapshot.title = String(view.title || 'Web page').slice(0, 200);
  } else {
    const webview = view.webview;
    if (!GUEST_SOURCE || !webview || typeof webview.executeJavaScript !== 'function') throw new Error('WEB_UNAVAILABLE');
    try {
      // Only fixed bundled code runs in the guest. No page-provided code, URLs, credentials or host APIs are injected.
      snapshot = await runGuest(webview, `return m.captureWebDocument(document,{article:${options.article !== false},academic:${JSON.stringify(options.academic || {})}});`);
    } catch (error) {
      throw new Error(error && error.message === 'WEB_TIMEOUT' ? 'WEB_TIMEOUT' : 'WEB_EXTRACTION');
    }
  }
  if (getWebPageUrl(view) !== url) throw new Error('WEB_CHANGED');
  return validateWebSnapshot(snapshot, url);
}

async function updateWebHighlight(view, options) {
  if (!options.text && view.readerView?.ownerDocument) {
    require('./dom-highlights').clearDocumentHighlight(view.readerView.ownerDocument);
  }
  if(view.mode==='reader' && options.text) {
    const root=view.readerView;
    if(!root)return false;
    const {highlightDocument}=require('./dom-highlights');
    return highlightDocument(root.ownerDocument,{...options,url:undefined},root);
  }
  if(!GUEST_SOURCE||!view.webview?.executeJavaScript)return false;
  const body = options.text
    ? `const matched=m.highlightDocument(document,${JSON.stringify(options)}); return ${options.reportFollowState ? '{matched,paused:m.isDocumentFollowingPaused?.(document)===true}' : 'matched'};`
    : 'm.clearDocumentHighlight(document); return false;';
  try {
    if (options.url && getWebPageUrl(view) !== options.url) return false;
    const result = await runGuest(view.webview, body, !options.text);
    if (options.reportFollowState && result && typeof result === 'object') {
      if (result.paused === true) options.onFollowPaused?.();
      return result.matched === true;
    }
    return result === true;
  } catch (error) {
    if (error?.message === 'WEB_TIMEOUT') return false;
    throw error;
  }
}
module.exports = { WEB_VIEW_TYPE, captureWebPage, getWebPageUrl, isWebPageView, validateWebSnapshot, updateWebHighlight };
