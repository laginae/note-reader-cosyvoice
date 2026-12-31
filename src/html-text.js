'use strict';

const { parseBoundedHtml } = require('./html-parser.mjs');
const { academicOptions, skipTable, omission } = require('./academic-speech');
const { formatTableForSpeech } = require('../core');

const MAX_HTML_BYTES = 50 * 1024 * 1024;
const MAX_HTML_TEXT_CHARS = 5_000_000;
const MAX_HTML_NODES = 200_000;
const OMIT_TAGS = new Set([
  'head', 'script', 'style', 'template', 'noscript', 'svg', 'canvas',
  'iframe', 'object', 'embed', 'audio', 'video', 'nav', 'footer',
  'form', 'input', 'button', 'select', 'textarea',
]);
const BLOCK_TAGS = new Set([
  'address', 'article', 'aside', 'blockquote', 'caption', 'dd', 'details',
  'div', 'dl', 'dt', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'header', 'hr', 'li', 'main', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'tr', 'ul',
]);

function isHtmlFile(file) {
  return Boolean(file && ['html', 'htm'].includes(String(file.extension || '').toLowerCase()));
}

function htmlSpeechOptions(settings) {
  return settings?.stripMarkdown === false ? {} : academicOptions(settings);
}

function normalizeHtmlWhitespace(text) {
  return String(text || '').replace(/\r\n?/g, '\n')
    .replace(/[\t\f\v \u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function nodeInfo(node) {
  if (node.nodeType === 3 || node.type === 'text') {
    return { text: node.nodeType === 3 ? node.nodeValue : node.data, children: [] };
  }
  const tag = String(node.localName || node.name || '').toLowerCase();
  const attr = (name) => typeof node.getAttribute === 'function'
    ? node.getAttribute(name) : (node.attribs && node.attribs[name]);
  const style = String(attr('style') || '');
  const hidden = attr('hidden') != null || attr('aria-hidden') === 'true'
    || /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:!important)?\s*(?:;|$)/i.test(style);
  return { tag, omit: hidden || OMIT_TAGS.has(tag), children: Array.from(node.childNodes || node.children || []) };
}

// Locate only payloads in the core formatter's output. Row labels, repeated
// headers, empty-cell announcements and punctuation have no DOM range.
function tableCellOffsets(speech, rows, hasHeader, repeat) {
  const offsets = [];
  const headers = hasHeader ? rows[0] : [];
  let at = 0;
  for (const [i, row] of rows.entries()) {
    const header = hasHeader && i === 0;
    const number = i + (hasHeader ? 0 : 1);
    const prefix = header ? ['Table columns: ', '表格列: '] : [`Row ${number}. `, `第 ${number} 行. `];
    const label = prefix.find(value => speech.startsWith(value, at));
    if (!label) {
      if (row.every(cell => !cell.text.trim())) continue;
      return [];
    }
    at += label.length;
    let first = true;
    for (let j = 0; j < Math.max(row.length, headers.length); j++) {
      const cell = row[j], value = cell?.text.trim();
      if (!value && repeat) continue;
      if (!first) {
        if (!speech.startsWith('; ', at)) return [];
        at += 2;
      }
      first = false;
      if (!value) {
        const empty = (header ? [`Column ${j + 1}`, `第 ${j + 1} 列`] : ['empty', '空'])
          .find(token => speech.startsWith(token, at));
        if (!empty) return [];
        at += empty.length;
        continue;
      }
      const title = headers[j]?.text.trim();
      if (!header && title && speech.startsWith(title + ': ' + value, at)) at += title.length + 2;
      if (!speech.startsWith(value, at)) return [];
      offsets.push({ at, cell });
      at += value.length;
    }
    if (!/[.。]/.test(speech[at] || '')) return [];
    at += 1;
    if (speech[at] === '\n') at++;
  }
  return at === speech.length ? offsets : [];
}

function appendCell(cell, append) {
  const start = cell.text.length - cell.text.trimStart().length, end = cell.text.trimEnd().length;
  for (const { at, text, node } of cell.parts) {
    const value = text.slice(Math.max(0, start - at), Math.max(0, end - at));
    if (value) append(value, node);
  }
}

function tableSpeechSummary(table, options) {
  const rows = [], stack = [{ node: table }], caption = { text: '', parts: [] };
  let visited = 0, simple = true;
  while (stack.length) {
    if (++visited > MAX_HTML_NODES) throw new Error('HTML contains too many elements.');
    const { node, row, cell, isCaption } = stack.pop(), info = nodeInfo(node);
    if (info.omit || options.omitNode?.(node)) continue;
    if (info.text !== undefined) {
      const target = isCaption ? caption : cell;
      if (target) {
        if (options.onText) target.parts.push({ at: target.text.length, text: info.text, node });
        target.text += info.text;
      }
      continue;
    }
    if (info.tag === 'table' && node !== table) return null;
    const nextRow = info.tag === 'tr' ? [] : row;
    if (info.tag === 'tr') rows.push(nextRow);
    if (['td','th'].includes(info.tag)) for (const name of ['colspan','rowspan']) {
      const span = node.getAttribute?.(name) ?? node.attribs?.[name];
      if (span != null && String(span) !== '1') simple = false;
    }
    const nextCell = ['td','th'].includes(info.tag) && nextRow ? { text: '', parts: [], header: info.tag === 'th' } : cell;
    if (nextCell !== cell) nextRow.push(nextCell);
    for (const child of [...info.children].reverse()) stack.push({ node: child, row: nextRow, cell: nextCell, isCaption: isCaption || info.tag === 'caption' });
  }
  const data = rows.map(row => row.map(cell => cell.text.trim()));
  if (!data.length) return null;
  const skip = skipTable(data[0], data.slice(1), options);
  if (!skip && (!simple || typeof options.academicTableRepeatHeaders !== 'boolean')) return null;
  const hasHeader = rows[0].length && rows[0].every(cell => cell.header);
  const speech = skip ? omission('table', options, data.flat().join(' '))
    : formatTableForSpeech(hasHeader ? data[0] : [], hasHeader ? data.slice(1) : data, options);
  const offsets = options.onText && !skip ? tableCellOffsets(speech, rows, hasHeader, options.academicTableRepeatHeaders) : [];
  return { caption, speech, offsets };
}

function appendTable({ caption, speech, offsets }, append, mapped) {
  append('\n');
  if (caption.text.trim()) {
    if (mapped) appendCell(caption, append);
    else append(caption.text.trim());
    if (speech) append('\n');
  }
  let cursor = 0;
  for (const { at, cell } of offsets) {
    if (cursor < at) append(speech.slice(cursor, at));
    appendCell(cell, append);
    cursor = at + cell.text.trim().length;
  }
  append(speech.slice(cursor) + '\n');
}

function extractHtmlTreeText(root, range = null, options = {}) {
  const pieces = [];
  let length = 0;
  let count = 0;
  let start = null;
  let end = null;
  const append = (text, node = null) => {
    const value = String(text || '');
    length += value.length;
    if (length > MAX_HTML_TEXT_CHARS) throw new Error('HTML readable text exceeds the size limit.');
    pieces.push(value);
    options.onText?.(value, node);
  };
  const mark = (node, offset) => {
    if (!range) return;
    if (range.startContainer === node && range.startOffset === offset) start = length;
    if (range.endContainer === node && range.endOffset === offset) end = length;
  };
  const stack = [{ node: root }];
  while (stack.length) {
    const action = stack.pop();
    if (action.boundary !== undefined) { mark(action.node, action.boundary); continue; }
    if (action.close) {
      if (BLOCK_TAGS.has(action.tag)) append('\n');
      if (action.tag === 'td' || action.tag === 'th') append('; ');
      continue;
    }
    if (++count > MAX_HTML_NODES) throw new Error('HTML contains too many elements.');
    const node = action.node;
    const info = nodeInfo(node);
    if (info.omit || (options.omitNode && options.omitNode(node))) continue;
    if (!range && info.tag === 'table' && options.stripMarkdown !== false && options.academicTableMode) {
      const summary = tableSpeechSummary(node, options);
      if (summary !== null) { appendTable(summary, append, options.onText); continue; }
    }
    if (info.text !== undefined) {
      const text = String(info.text || '');
      if (range && range.startContainer === node) start = length + Math.min(text.length, range.startOffset);
      if (range && range.endContainer === node) end = length + Math.min(text.length, range.endOffset);
      append(text, node);
      continue;
    }
    if (BLOCK_TAGS.has(info.tag) || info.tag === 'br') append('\n');
    stack.push({ node, tag: info.tag, close: true });
    stack.push({ node, boundary: info.children.length });
    for (let index = info.children.length - 1; index >= 0; index -= 1) {
      stack.push({ node: info.children[index] });
      stack.push({ node, boundary: index });
    }
  }
  const raw = pieces.join('');
  const text = normalizeHtmlWhitespace(raw);
  if (start === null || end === null || end <= start) return { text, selection: null };
  let startOffset = normalizeHtmlWhitespace(raw.slice(0, start)).length;
  const endOffset = normalizeHtmlWhitespace(raw.slice(0, end)).length;
  while (/\s/.test(text[startOffset] || '') && startOffset < endOffset) startOffset += 1;
  const selectedText = text.slice(startOffset, endOffset).trim();
  return { text, selection: selectedText ? { startOffset, endOffset, selectedText } : null };
}

function extractHtmlText(source, options = {}) {
  const value = String(source || '');
  if (Buffer.byteLength(value, 'utf8') > MAX_HTML_BYTES) throw new Error('HTML file exceeds the 50 MiB size limit.');
  return extractHtmlTreeText(parseBoundedHtml(value, MAX_HTML_NODES), null, options).text;
}

function getHtmlReaderDocument(view) {
  try {
    const frame = view && view.mainView && view.mainView.iframe
      || (view && view.contentEl && typeof view.contentEl.querySelector === 'function'
        ? view.contentEl.querySelector('#ohpIframe') : null);
    return frame && (frame.contentDocument || (frame.contentWindow && frame.contentWindow.document)) || null;
  } catch (_) {
    return null;
  }
}

function captureHtmlSelection(doc, filePath, fileMtime) {
  try {
    const selection = doc && typeof doc.getSelection === 'function' && doc.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount || !doc.body) return null;
    const range = selection.getRangeAt(0);
    if (!doc.body.contains(range.startContainer) || !doc.body.contains(range.endContainer)) return null;
    const result = extractHtmlTreeText(doc.body, range);
    if (!result.selection) return null;
    return { ...result.selection, text: result.text, filePath, fileMtime };
  } catch (_) {
    return null;
  }
}

module.exports = {
  MAX_HTML_BYTES, captureHtmlSelection, extractHtmlText, extractHtmlTreeText,
  getHtmlReaderDocument, htmlSpeechOptions, isHtmlFile, normalizeHtmlWhitespace,
};

/*!
 * Bundled HTML parser notices
 * htmlparser2: Copyright 2010, 2011, Chris Winberry <chris@winberry.net>.
 * All rights reserved.
 * dom-serializer: Copyright (c) 2014 The cheeriojs contributors.
 * (The MIT License)
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 *
 * domhandler, domelementtype, domutils, entities (BSD-2-Clause):
 * Copyright (c) Felix Böhm. All rights reserved.
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 * Redistributions of source code must retain the above copyright notice,
 * this list of conditions and the following disclaimer.
 * Redistributions in binary form must reproduce the above copyright notice,
 * this list of conditions and the following disclaimer in the documentation
 * and/or other materials provided with the distribution.
 * THIS IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY
 * EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */
