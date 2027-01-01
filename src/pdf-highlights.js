'use strict';

const { extractPdfTextLayout } = require('./pdf-layout');
const { compact, markdownReadingHighlight: readingTarget } = require('./markdown-source');
const { inside } = require('./pdf-ancillary');
const { following, watchFollowing } = require('./reading-follow');
const { visibleReadingArea, scrollDecision } = require('./follow-viewport');
const { applyPdfMathChanges } = require('./pdf-math');
const { normalizePdfSpeechText } = require('./pdf-selection');
const { readingLeaf } = require('./reading-pane');
const { wantsWords } = require('@laginae/note-reader-core/word-sync');
const { pdfRun, pdfRects, PdfInk, fitPdfWidth } = require('@laginae/note-reader-core/pdf-words');

// PDF coordinates refer to the baseline. Use the viewport matrix when present
// (crop origin and page rotation), then scale to the current CSS page size.
function projectLine(line, viewport, bounds, height) {
  if (!(viewport.width > 0 && viewport.height > 0 && height > 0)) return null;
  const [a, b, c, d, e, f] = viewport.transform || [1, 0, 0, -1, 0, viewport.height];
  const sx = bounds.width / viewport.width, sy = bounds.height / viewport.height;
  const xs = [], ys = [];
  for (const x of [line.xMin, line.xMax]) for (const y of [line.y - height * 0.2, line.y + height * 0.8]) {
    xs.push((a * x + c * y + e) * sx);
    ys.push((b * x + d * y + f) * sy);
  }
  const left = Math.max(0, Math.min(...xs)), top = Math.max(0, Math.min(...ys));
  const right = Math.min(bounds.width, Math.max(...xs)), bottom = Math.min(bounds.height, Math.max(...ys));
  if (![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top) return null;
  return { left, top, right, bottom, vertical: Math.abs(b) > Math.abs(a), reverse: (Math.abs(b) > Math.abs(a) ? b : a) < 0 };
}

function projectPageLines(page, bounds, source, positioned, clean, footnote, medianHeight) {
  const layout = extractPdfTextLayout(source.items, { viewport: source.viewport, singleColumn: source.singleColumn });
  const rows = layout.lines.map(line => ({ line, spans: [],
    box: projectLine(line, source.viewport, bounds, line.height || medianHeight) }));
  // Never join neighboring columns by screen Y. A span must belong to a
  // single closest baseline, and the entire row must agree before filtering.
  for (const { span, rect } of positioned) {
    const x = rect.left - bounds.left + rect.width / 2, y = rect.top - bounds.top + rect.height / 2;
    let best = null, distance = Infinity;
    for (const row of rows) {
      const r = row.box;
      if (!r) continue;
      const along = r.vertical ? y : x;
      if (along < (r.vertical ? r.top : r.left) - 2 || along > (r.vertical ? r.bottom : r.right) + 2) continue;
      const delta = r.vertical ? Math.abs(x - (r.left + r.right) / 2) : Math.abs(y - (r.top + r.bottom) / 2);
      if (delta > (r.vertical ? r.right - r.left : r.bottom - r.top) * 0.95) continue;
      if (delta === distance) best = null;
      if (delta < distance) { best = row; distance = delta; }
    }
    if (best) best.spans.push({ span, at: best.box.vertical ? y : x });
  }
  const omitted = source.mathChanges?.flatMap(change => change.omitted || []) || [];
  const lineNodes = rows.map(({ line, box, spans }) => {
    line.unverified = true;
    if (!box) return [];
    if (!positioned.length) {
      line.unverified = false;
      line.projection = { page, box };
      return [];
    }
    spans.sort((a, b) => box.reverse ? b.at - a.at : a.at - b.at);
    const nodes = spans.map(entry => entry.span);
    const value = compact(line.text);
    if (compact(nodes.map(node => node.textContent).join('')) !== value) return [];
    line.unverified = false;
    // Omitted formula fragments may straddle a new span boundary. Do not
    // expand an adjacent spoken run onto those fragments.
    if (omitted.some(token => Math.abs(token.y - line.y) <= medianHeight / 2
      && token.x >= line.xMin - 2 && token.x <= line.xMax + 2)) return [];
    return nodes;
  });
  return finishPageLines(layout, lineNodes, clean, source, footnote, true);
}

function pdfPageLines(page, clean, source = null, footnote = false) {
  const bounds = page.getBoundingClientRect();
  if (!(bounds.width > 0 && bounds.height > 0)) return null;
  let spans = [...page.querySelectorAll('.textLayer span')].filter(span => !span.querySelector('span') && span.textContent.trim());
  const selected = new Map();
  if (source?.selectedOnly) {
    const subset = [];
    for (const item of source.items) {
      const span = spans[item.spanIndex];
      if (!span || span.textContent.slice(item.selectionStart, item.selectionEnd) !== item.str) return null;
      selected.set(span, item); subset.push(span);
    }
    spans = subset;
  }
  const positioned = spans.map((span, sourceIndex) => ({ span, sourceIndex, rect: span.getBoundingClientRect() }))
    .filter(item => item.rect.width > 0 && item.rect.height > 0);
  if (!positioned.length && (!source?.viewport || source.selectedOnly || !source.items?.length)) return null;
  let items = positioned.map(({ span, rect }) => ({ str: span.textContent, width: rect.width, height: rect.height,
    transform: [rect.height, 0, 0, rect.height, rect.left - bounds.left, bounds.top - rect.top] }));
  const original = source?.items?.filter(item => item.str?.trim());
  // Zero-width combining marks still belong to the source text, even though
  // they cannot produce a rectangle. Verify before filtering by visible area.
  const exact = original?.length === spans.length && original.every((item, index) => item.str === (selected.get(spans[index])?.str ?? spans[index].textContent));
  const project = !source?.selectedOnly && source?.viewport && original?.length && (!exact || !positioned.length);
  if (exact || project) items = original;
  const heights = items.map(item => Math.max(1, Math.abs(item.height || 0), Math.abs(item.transform?.[1] || 0), Math.abs(item.transform?.[3] || 0))).sort((a, b) => a - b);
  const middle = Math.floor(heights.length / 2);
  const medianHeight = heights.length % 2 ? heights[middle] : (heights[middle - 1] + heights[middle]) / 2;
  if (project) {
    if (!positioned.length && spans.length && !exact) return null;
    return projectPageLines(page, bounds, source, positioned, clean, footnote, medianHeight);
  }
  const layout = extractPdfTextLayout(items, { singleColumn:exact && source.singleColumn, viewport: exact ? source.viewport : { width: bounds.width, height: bounds.height } });
  // Match the layout's baseline tolerance; paired columns can shift its mean baseline.
  const tolerance = Math.max(2, medianHeight * 0.5);
  const lineNodes = layout.lines.map(() => []);
  const extents = new Map();
  const omitted = source?.mathChanges?.flatMap(change => change.omitted) || [];
  positioned.forEach(({ span, rect, sourceIndex }, i) => {
    const item = items[exact ? sourceIndex : i], x = exact ? item.transform[4] : rect.left - bounds.left;
    const y = exact ? item.transform[5] : bounds.top - rect.top;
    if (exact && omitted.some(token => token.str === item.str && token.x === x && token.y === y)) return;
    const width = exact ? Math.abs(item.width) : rect.width;
    if (exact && !source.selectedOnly && source.viewport?.width>0 &&
        !source.viewport.transform?.[1] && !item.transform[1] && item.transform[0]>0 && item.dir!=='rtl') {
      const pdfWidth = source.viewport.viewBox
        ? source.viewport.viewBox[2]-source.viewport.viewBox[0] : source.viewport.width;
      if (pdfWidth>0) extents.set(span,{width:width*bounds.width/pdfWidth});
    }
    let nearest = -1, distance = Infinity;
    layout.lines.forEach((line, index) => {
      const delta = Math.abs(y - line.y);
      if (delta <= tolerance && delta < distance && x >= line.xMin - 2 && x + width <= line.xMax + 2) {
        nearest = index; distance = delta;
      }
    });
    if (nearest >= 0) lineNodes[nearest].push(span);
  });
  return finishPageLines(layout, lineNodes, clean, source, footnote, exact, selected, extents);
}

function pdfSourceLines(source, clean, footnote = false) {
  if (!source?.items?.length || !source.viewport) return null;
  const layout = extractPdfTextLayout(source.items, { viewport: source.viewport, singleColumn:source.singleColumn });
  return finishPageLines(layout, layout.lines.map(() => []), clean, source, footnote, true);
}

function finishPageLines(layout, lineNodes, clean, source, footnote, exact, selected = new Map(), extents = new Map()) {
  const sanitize = clean;
  clean = text => sanitize(normalizePdfSpeechText(text));
  const ancillaryFilter = source?.omittedRegions?.length || source?.contentScope === 'glossary';
  if (exact && (ancillaryFilter || (source.footnoteMode && source.footnoteMode !== 'inline' && source.footnoteRegions?.length))) {
    const indices = layout.lines.map((line, index) => ({ line, index })).filter(({ line }) => {
      if (source.omittedRegions?.some(region => inside(line, region))) return false;
      if (source.contentScope === 'glossary') return source.glossaryRegions?.some(region => inside(line, region));
      if (!source.footnoteMode || source.footnoteMode === 'inline') return true;
      const isNote = source.footnoteRegions?.some(region => line.y >= region.yMin && line.y <= region.yMax
        && line.xMin >= region.xMin && line.xMax <= region.xMax);
      return Boolean(isNote) === footnote;
    });
    layout.lines = indices.map(({ line }) => line);
    const keptNodes = indices.map(({ index }) => lineNodes[index]);
    lineNodes.splice(0, lineNodes.length, ...keptNodes);
    layout.text = layout.lines.map(line => line.text).join('\n').replace(/([A-Za-z])-\n(?=[a-z])/g, '$1').trim();
  } else if (!exact && (source?.mathChanges?.length || ancillaryFilter || (source?.footnoteRegions?.length && source.footnoteMode !== 'inline'))) return null;
  if (source?.mathChanges?.length) {
    const projected = source.mathChanges.filter(change => change.paper);
    const originalNodes = lineNodes.slice();
    layout.lines = layout.lines.map((line,index,lines) => {
      const row = projected.find(c=>c.y===line.y && c.xMin===line.xMin && c.source===line.text);
      if (!row) return { ...line, text: applyPdfMathChanges(line.text, source.mathChanges) };
      if (row.rect) {
        const [left,bottom,right,top] = row.rect;
        lineNodes[index] = lines.flatMap((l,i) => l.y>bottom && l.y<top && l.xMin>=left-2 && l.xMax<=right+2 ? originalNodes[i] : []);
      }
      return { ...line, text:row.text };
    });
    layout.text = layout.lines.map(line => line.text).join('\n').replace(/([A-Za-z])-\n(?=[a-z])/g, '$1').trim();
  }
  const text = compact(clean(layout.text));
  let offset = 0;
  const lines = layout.lines.map((line, index) => {
    const nextText = layout.lines[index + 1]?.text || '';
    const joined = /[A-Za-z]-$/.test(line.text) && /^[a-z]/.test(nextText)
      ? line.text.slice(0, -1) : line.text;
    const value = compact(clean(joined));
    // Only resume after a context-sensitive transformation at a unique exact line.
    let start = value && text.startsWith(value, offset) ? offset : -1;
    if (start < 0 && value) {
      const found = text.indexOf(value);
      if (found >= offset && text.indexOf(value, found + 1) < 0) start = found;
    }
    const end = start < 0 ? -1 : start + value.length;
    if (end >= 0) offset = end;
    const nodes = lineNodes[index];
    let cursor = 0;
    const runs = nodes.map(node => {
      const selection = selected.get(node);
      const raw = selection?.str ?? node.textContent;
      const literal = compact(raw), speech = compact(clean(raw));
      // A line-end hyphen can disappear when the next PDF line joins the word.
      const token = speech.endsWith('-') && !joined.endsWith('-') ? speech.slice(0, -1) : speech;
      const found = token ? value.indexOf(token, cursor) : -1;
      if (found < 0) return null;
      cursor = found + token.length;
      return { node, start: start + found, end: start + cursor, selection, extent:extents.get(node),
        literal: token === literal || token + '-' === literal };
    });
    return { start, end, text: value, nodes, selected, projection: line.projection, unverified: line.unverified,
      runs: runs.every(Boolean) ? runs : null };
  }).filter(line => line.start >= 0);
  if (!text || !lines.length) return null;
  return { text, lines };
}

function pdfChunkRange(pages, chunk, range) {
  const needle = compact(chunk), text = pages.map(page => page.text).join('');
  if (!needle) return null;
  const start = text.indexOf(needle);
  if (start < 0 || text.indexOf(needle, start + 1) >= 0) return null;
  // Validate the full chunk, not just its active sentence. A missing header
  // elsewhere on the page must not invalidate verified body lines.
  let offset = 0;
  for (const page of pages) {
    if (page.lines.some(line => line.unverified && offset + line.start < start + needle.length && offset + line.end > start)) return null;
    offset += page.text.length;
  }
  const valid = range && Number.isInteger(range.start) && Number.isInteger(range.end)
    && range.start >= 0 && range.end > range.start && range.end <= needle.length;
  return { start: start + (valid ? range.start : 0), end: start + (valid ? range.end : needle.length) };
}

function matchPdfChunk(pages, chunk, range, selections = null, matchedLines = null) {
  const match = pdfChunkRange(pages, chunk, range);
  if (!match) return [];
  const { start, end } = match, result = [];
  let offset = 0;
  for (const page of pages) {
    for (const line of page.lines) if (offset + line.start < end && offset + line.end > start) {
      matchedLines?.push(line);
      if (!line.runs) {
        result.push(...line.nodes);
        for (const node of line.nodes) {
          const item = line.selected?.get(node);
          if (item && selections) selections.set(node, { start: item.selectionStart, end: item.selectionEnd });
        }
        continue;
      }
      for (const run of line.runs) {
        const from = Math.max(start, offset + run.start), to = Math.min(end, offset + run.end);
        if (from >= to) continue;
        result.push(run.node);
        if (run.literal && selections) {
          const chars = [];
          for (let i = run.selection?.selectionStart ?? 0; i < (run.selection?.selectionEnd ?? run.node.textContent.length); i++) if (!/\s/.test(run.node.textContent[i])) chars.push(i);
          selections.set(run.node, { start: chars[from - offset - run.start], end: chars[to - offset - run.start - 1] + 1,
            ...(run.extent ? {extent:run.extent} : {}) });
        } else if (run.selection && selections) {
          selections.set(run.node, { start: run.selection.selectionStart, end: run.selection.selectionEnd });
        }
      }
    }
    offset += page.text.length;
  }
  return [...new Set(result)];
}

function pdfReadingPage(session, highlight, settings, clean) {
  const number = session.chunkPageNumbers?.[highlight.index];
  if (!Number.isInteger(number)) return number;
  session.pdfHighlightPages?.protect?.(number);
  const footnote = Boolean(session.chunkFootnotes?.[highlight.index]);
  const first = pdfSourceLines(session.pdfHighlightPages?.get(number), clean, footnote);
  const next = pdfSourceLines(session.pdfHighlightPages?.get(number + 1), clean, footnote);
  if (!first || !next) return number;
  const target = readingTarget(session, highlight, settings);
  const range = pdfChunkRange([first, next], session.chunks[highlight.index], target.speechRange);
  return range && range.start >= first.text.length ? number + 1 : number;
}

function mergeHighlightRects(rects) {
  const rows = [];
  for (const rect of [...rects].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    const center = rect[1] + rect[3] / 2;
    const row = rows.find(row => Math.abs(center - row.center) <= Math.min(rect[3], row.height) * 0.4);
    if (row) row.rects.push(rect);
    else rows.push({ center, height: rect[3], rects: [rect] });
  }
  return rows.flatMap(row => {
    const merged = [];
    for (const rect of row.rects.sort((a, b) => a[0] - b[0])) {
      const last = merged[merged.length - 1];
      // Fill word spaces, but leave column gutters and large table gaps clear.
      if (last && rect[0] - last[0] - last[2] <= row.height * 0.9) {
        const right = Math.max(last[0] + last[2], rect[0] + rect[2]);
        const bottom = Math.max(last[1] + last[3], rect[1] + rect[3]);
        last[1] = Math.min(last[1], rect[1]);
        last[2] = right - last[0]; last[3] = bottom - last[1];
      } else merged.push([...rect]);
    }
    return merged;
  });
}

function highlightRects(node, selections) {
  const selection = selections?.get(node), text = node.firstChild;
  let rects = [node.getBoundingClientRect()];
  if (selection && text?.nodeType === 3 && node.childNodes.length === 1) {
    const range = node.ownerDocument.createRange();
    range.setStart(text, selection.start); range.setEnd(text, selection.end);
    if (typeof range.getClientRects === 'function') rects = [...range.getClientRects()].map(r=>fitPdfWidth(r,node,selection.extent,range));
  }
  return rects.filter(rect => rect.width > 0 && rect.height > 0);
}

function rectBounds(rects) {
  return { top: Math.min(...rects.map(rect => rect.top)), bottom: Math.max(...rects.map(rect => rect.bottom)),
    left: Math.min(...rects.map(rect => rect.left)), right: Math.max(...rects.map(rect => rect.right)) };
}

function followRangeBounds(cache, visible, viewport) {
  const selected = new Set(cache.nodes), ordered = [];
  // Keep verified source reading order. Sorting by screen Y would put the next column first.
  for (const line of cache.matchedLines) {
    if (line.projection) {
      const { page, box } = line.projection, bounds = page.getBoundingClientRect();
      ordered.push({ page, left: bounds.left + box.left, right: bounds.left + box.right,
        top: bounds.top + box.top, bottom: bounds.top + box.bottom });
      continue;
    }
    const nodes = line.nodes.filter(node => selected.has(node) && node.isConnected);
    const rects = nodes.flatMap(node => highlightRects(node, cache.selections));
    if (rects.length) ordered.push({ page: nodes[0].closest('[data-page-number]'), ...rectBounds(rects) });
  }
  if (!ordered.length) return null;
  const all = rectBounds(ordered);
  if (all.bottom - all.top <= visible.bottom - visible.top && all.right - all.left <= viewport.width) return all;
  let previous = ordered[0], bounds = rectBounds([previous]);
  for (const line of ordered.slice(1)) {
    const tolerance = Math.max(2, Math.min(line.bottom - line.top, previous.bottom - previous.top) / 2);
    const separateColumn = (line.left > bounds.right + tolerance || line.right < bounds.left - tolerance)
      && line.top < previous.bottom + tolerance;
    if (line.page !== previous.page || line.top < previous.top - tolerance || separateColumn) break;
    bounds = rectBounds([bounds, line]); previous = line;
  }
  return bounds;
}

// Reuse the verified sentence and its source order, even across page breaks.
function wordRuns(cache, chunk) {
  const match = pdfChunkRange(cache.pages, chunk);
  if (!match) return [];
  let offset = -match.start;
  const result = [], matched = new Set(cache.matchedLines);
  for (const page of cache.pages) {
    for (const line of page.lines) {
      if (!matched.has(line) || !line.runs || line.unverified) continue;
      for (const run of line.runs) {
        if (!run.literal) continue;
        const mapped = pdfRun(run.node, run.node.closest('[data-page-number]'), offset+run.start,
          line.text.slice(run.start-line.start,run.end-line.start),run.selection,line,run.extent);
        if (mapped) result.push(mapped);
      }
    }
    offset += page.text.length;
  }
  return result;
}

class PdfReadingHighlights {
  constructor(plugin) { this.plugin = plugin; this.marked = new Set(); this.cached = new Map(); this.overlays = new Map(); this.followViews = new Map(); }
  clearFollowing() {
    clearTimeout(this.pending); this.pending = this.pendingSession = null;
    for (const item of this.followViews.values()) item.cleanup();
    this.followViews.clear();
  }
  schedule(session) {
    if (this.pendingSession === session || this.plugin.activeSession !== session) return;
    clearTimeout(this.pending);
    this.pendingSession = session;
    this.pending = setTimeout(() => {
      this.pending = this.pendingSession = null;
      if (this.plugin.activeSession === session && !session.stopped) this.update();
    }, 40);
  }
  watchView(view, root, session) {
    let state = this.followViews.get(view);
    if (state?.root !== root || state.session !== session || state.file !== view.file) {
      state?.cleanup();
      const file = view.file;
      const unwatch = watchFollowing(this.plugin, root, 'pdf', () => view.file === file
        && readingLeaf(this.plugin.app.workspace, 'pdf', session.filePath)?.view === view);
      // PDF.js can mount or replace a whole layer while playback is paused.
      // Ignore our own additions, and only repair overlays removed by the viewer.
      const Observer = root.ownerDocument.defaultView?.MutationObserver;
      const observer = Observer && new Observer(records => {
        if (this.followViews.get(view) !== state) return;
        const number = session.chunkPageNumbers?.[session.currentChunkIndex];
        const relevant = node => {
          if (node.nodeType !== 1 || node.classList.contains('note-reader-pdf-overlay')) return false;
          const page = node.closest('[data-page-number]');
          if (page && Number.isInteger(number) && ![number, number + 1].includes(Number(page.dataset.pageNumber))) return false;
          return node.matches('.textLayer,[data-page-number]') || node.querySelector('.textLayer,[data-page-number]');
        };
        for (const record of records) {
          if (record.target.closest?.('.textLayer,.note-reader-pdf-overlay')) continue;
          const overlay = this.overlays.get(record.target)?.element;
          if ((overlay && !overlay.isConnected) || [...record.addedNodes, ...record.removedNodes].some(relevant)) {
            this.schedule(session); break;
          }
        }
      });
      observer?.observe(root, { childList: true, subtree: true });
      state = { root, session, file, cleanup() { unwatch(); observer?.disconnect(); } };
      this.followViews.set(view, state);
    }
    return state;
  }
  resetFollowing() {
    for (const state of this.followViews.values()) state.done = state.page = null;
  }
  follow(state, highlight, target, cache) {
    const { root, session } = state;
    if (!following(this.plugin, 'pdf')) return;
    const scroller = root.querySelector('.pdf-viewer-container') || root.querySelector('.pdf-container') || root;
    const viewport = scroller.getBoundingClientRect();
    if (!(viewport.width > 0 && viewport.height > 0)) return;
    const visible = visibleReadingArea(scroller, root.ownerDocument.querySelectorAll('.status-bar'));
    if (!visible || visible.bottom <= visible.top) return;
    const key = `${session.id}:${highlight.index}:${session.currentPartIndex || 0}:${this.plugin.followRevision || 0}`
      + `:${target.speechRange?.start}:${target.speechRange?.end}:${visible.top}:${visible.bottom}:${viewport.left}:${viewport.right}`;
    if (state.done === key && state.cache === cache && state.scroller === scroller) return;
    const projectedPage = cache.matchedLines[0]?.projection?.page;
    if (projectedPage && state.page !== key) {
      const rect = projectedPage.getBoundingClientRect();
      if (rect.bottom <= visible.top || rect.top >= visible.bottom) {
        projectedPage.scrollIntoView?.({ block: 'start', inline: 'nearest', behavior: 'auto' });
        state.page = key;
      }
    }
    const bounds = followRangeBounds(cache, visible, viewport);
    if (bounds) {
      const vertical = scrollDecision(bounds, visible);
      if (vertical) scroller.scrollTop += vertical.delta;
      const sideways = scrollDecision({ top: bounds.left, bottom: bounds.right },
        { top: viewport.left, bottom: viewport.right });
      if (sideways) scroller.scrollLeft += sideways.delta;
      state.done = key; state.cache = cache; state.scroller = scroller; return;
    }
    // Only bring an unloaded page into view after an exact unique source match.
    const number = session.chunkPageNumbers?.[highlight.index];
    const pages = cache.pages;
    const range = pdfChunkRange(pages, session.chunks[highlight.index], target.speechRange);
    if (!range || state.page === key) return;
    const destination = number + (range.start >= pages[0].text.length ? 1 : 0);
    if (!cache.sources[destination - number]) return;
    const page = root.querySelector(`[data-page-number="${destination}"]`);
    if (!page) return;
    const pageBounds = page.getBoundingClientRect();
    if (pageBounds.bottom <= visible.top || pageBounds.top >= visible.bottom) page.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'auto' });
    state.page = key;
  }
  discardCache(view) {
    this.cached.get(view)?.ink?.clear();
    for (const observer of this.cached.get(view)?.observers || []) observer.disconnect();
    this.cached.delete(view);
  }
  clearCache() { for (const view of this.cached.keys()) this.discardCache(view); }
  clear() {
    for (const cache of this.cached.values()) cache.ink?.clear();
    for (const node of this.marked) node.classList.remove('note-reader-pdf-current');
    this.marked.clear();
    for (const { element } of this.overlays.values()) element.remove();
    this.overlays.clear();
  }
  renderOverlays(nodes, groups = new Map(), selections = new Map(), projections = []) {
    const pages = new Map();
    for (const { page, box } of projections) {
      if (!pages.has(page)) pages.set(page, { bounds: page.getBoundingClientRect(), groups: new Map() });
      pages.get(page).groups.set(box, [[box.left, box.top, box.right - box.left, box.bottom - box.top]]);
    }
    for (const node of nodes) {
      const page = node.closest('[data-page-number]');
      if (!page) continue;
      if (!pages.has(page)) pages.set(page, { bounds: page.getBoundingClientRect(), groups: new Map() });
      const data = pages.get(page), bounds = data.bounds;
      if (!(bounds.width > 0 && bounds.height > 0)) continue;
      const rects = highlightRects(node, selections);
      const group = groups.get(node) || page;
      if (!data.groups.has(group)) data.groups.set(group, []);
      for (const rect of rects) if (rect.width > 0 && rect.height > 0)
        data.groups.get(group).push([rect.left - bounds.left, rect.top - bounds.top, rect.width, rect.height]);
    }
    for (const [page, overlay] of this.overlays) if (!pages.has(page)) {
      overlay.element.remove(); this.overlays.delete(page);
    }
    for (const [page, data] of pages) {
      const bounds = data.bounds;
      // Keep separate layout lines separate, even when column gutters are narrow.
      const rects = [...data.groups.values()].flatMap(mergeHighlightRects).map(([x, y, w, h]) =>
        [x / bounds.width * 100, y / bounds.height * 100, w / bounds.width * 100, h / bounds.height * 100]);
      const signature = JSON.stringify(rects);
      let overlay = this.overlays.get(page);
      if (!overlay || !overlay.element.isConnected) {
        const element = page.ownerDocument.createElement('div');
        element.className = 'note-reader-pdf-overlay';
        element.setAttribute('aria-hidden', 'true');
        // Obsidian dims the entire text layer. Keep marks outside it.
        page.appendChild(element);
        overlay = { element, signature: null }; this.overlays.set(page, overlay);
      }
      if (overlay.signature === signature && overlay.element.children.length === rects.length) continue;
      overlay.element.replaceChildren(...rects.map(([left, top, width, height]) => {
        const mark = page.ownerDocument.createElement('div');
        mark.className = 'note-reader-pdf-rectangle';
        Object.assign(mark.style, { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` });
        return mark;
      }));
      overlay.signature = signature;
      overlay.count = rects.length;
    }
  }
  updateWord(highlight) {
    const plugin=this.plugin, session=plugin.activeSession;
    if (session?.sourceKind!=='pdf' || session.stopped || !highlight) return;
    for (const [view,cache] of this.cached) {
      if (cache.observers.some(o=>o.takeRecords().length)) cache.dirty=true;
      if (cache.dirty || cache.nodes.some(n=>!n.isConnected) ||
          cache.session!==session || cache.index!==highlight.index || view.file?.path!==session.filePath ||
          (session.fileMtime && view.file.stat?.mtime!==session.fileMtime) ||
          cache.sentence!==highlight.sentence || cache.mode!==plugin.settings.readingHighlight) {
        cache.dirty = cache.dirty || cache.session!==session || cache.nodes.some(n=>!n.isConnected);
        this.update(); return;
      }
      this.paintWord(cache, highlight);
    }
  }
  paintWord(cache, highlight) {
    const {mode,session,ink}=cache;
    if (!ink) {
      for (const page of [cache.page,cache.following]) this.overlays.get(page)?.element.classList.remove('cozycat-pdf-muted');
      return;
    }
    const word = wantsWords(mode) && highlight.word;
    const key = word ? word.start+':'+word.end : '';
    if (key===cache.wordKey && ink.marks.every(el=>el.isConnected)) return;
    cache.wordKey=key;
    let visible=false;
    try {
      const rects=word ? pdfRects(cache.wordRuns,session.chunks[highlight.index],word) : [];
      visible=ink.draw(rects);
      // A sentence can start at the bottom of the left column and continue
      // at the top of the next one. Only reconsider scrolling on a new line.
      const first=rects[0], state=cache.followState;
      if (visible && first && first.row!==cache.wordRow && state?.scroller && following(this.plugin,'pdf')) {
        const scroller=state.scroller, viewport=scroller.getBoundingClientRect();
        const area=visibleReadingArea(scroller,state.root.ownerDocument.querySelectorAll('.status-bar'));
        const rect=first.rect;
        if (area && area.bottom>area.top && (rect.top<area.top || rect.top+rect.height>area.bottom)) {
          const action=scrollDecision({top:rect.top,bottom:rect.top+rect.height},area);
          if (action) scroller.scrollTop+=action.delta;
        }
        if (viewport.width>0 && (rect.left<viewport.left || rect.left+rect.width>viewport.right)) {
          const action=scrollDecision({top:rect.left,bottom:rect.left+rect.width},{top:viewport.left,bottom:viewport.right});
          if (action) scroller.scrollLeft+=action.delta;
        }
        cache.wordRow=first.row;
      }
    } catch { ink.clear(); visible=false; }
    for (const page of [cache.page,cache.following]) {
      this.overlays.get(page)?.element.classList.toggle('cozycat-pdf-muted',visible && mode==='word');
    }
  }
  update() {
    const plugin = this.plugin, session = plugin.activeSession, highlight = plugin.getCurrentReadingHighlight();
    if (session?.sourceKind !== 'pdf' || session.stopped || !highlight || plugin.settings.readingHighlight === 'off') {
      this.clear(); this.clearCache(); this.clearFollowing(); return;
    }
    const pageNumber = session.chunkPageNumbers?.[highlight.index];
    if (!Number.isInteger(pageNumber)) { this.clear(); this.clearCache(); this.clearFollowing(); return; }
    session.pdfHighlightPages?.protect?.(pageNumber);
    const target = readingTarget(session, highlight, plugin.settings);
    const settings = session.synthesisSettings || plugin.settings;
    const clean = text => plugin.preparePdfPageSpeechText?.(text, settings) ?? plugin.sanitizeAudioExportText(text, settings);
    const next = new Set(), live = new Set(), groups = new Map(), selections = new Map(), projections = [];
    let geometryChanged = false;
    const workspace = plugin.app.workspace, leaves = workspace.getLeavesOfType('pdf');
    const chosen = readingLeaf(workspace, 'pdf', session.filePath, null, leaves);
    for (const leaf of leaves) {
      const view = leaf.view;
      if (view.file?.path !== session.filePath || (session.fileMtime && view.file?.stat?.mtime !== session.fileMtime)) continue;
      const root = view.contentEl || view.containerEl;
      if (!root) continue;
      live.add(view);
      const state = this.watchView(view, root, session);
      if (leaf !== chosen) state.cache = state.scroller = state.done = state.page = null;
      const page = root?.querySelector(`[data-page-number="${pageNumber}"]`);
      const following = root?.querySelector(`[data-page-number="${pageNumber + 1}"]`);
      if (!page && !following) {
        if (this.cached.has(view)) geometryChanged = true;
        this.discardCache(view);
        state.cache = state.scroller = state.done = state.page = null;
        continue;
      }
      const pageBounds = page?.getBoundingClientRect(), nextBounds = following?.getBoundingClientRect();
      const footnote = Boolean(session.chunkFootnotes?.[highlight.index]);
      const sources = [session.pdfHighlightPages?.get(pageNumber), session.pdfHighlightPages?.get(pageNumber + 1)];
      const signature = `${session.id}:${pageNumber}:${footnote}:${pageBounds?.width}:${pageBounds?.height}:${nextBounds?.width}:${nextBounds?.height}`;
      const first = page?.querySelector('.textLayer span'), last = page?.querySelector('.textLayer')?.lastElementChild;
      const nextFirst = following?.querySelector('.textLayer span');
      const layers = [page?.querySelector('.textLayer'), following?.querySelector('.textLayer')].filter(Boolean);
      let cache = this.cached.get(view);
      if (!cache || cache.signature !== signature || cache.settings !== settings || cache.sources.some((source, i) => source !== sources[i])
        || cache.page !== page || cache.following !== following || cache.first !== first || cache.last !== last || cache.nextFirst !== nextFirst
        || cache.dirty || cache.layers.length !== layers.length || cache.layers.some((layer, i) => layer !== layers[i])
        || cache.observers.some(observer => observer.takeRecords().length > 0)
        || cache.nodes.some(node => !node.isConnected)
        || (!cache.nodes.length && !cache.projections.length && Date.now() - cache.created > 1000)) {
        this.discardCache(view);
        const pages = [page, following].map((element, i) => {
          const rendered = element ? pdfPageLines(element, clean, sources[i], footnote) : null;
          const original = pdfSourceLines(sources[i], clean, footnote);
          // Anchor in parsed source even if the next page has not mounted yet.
          return original ? { text: original.text, lines: rendered?.text === original.text ? rendered.lines : [] }
            : rendered || { text: '', lines: [] };
        });
        cache = { signature, settings, sources, page, following, first, last, nextFirst, layers, pages,
          groups: new Map(), observers: [], dirty: false, created: Date.now(), nodes: [], targetKey: null };
        for (const layout of pages) for (const line of layout.lines) for (const node of line.nodes) cache.groups.set(node, line);
        geometryChanged = true;
        // Text-layer updates can replace middle spans without changing either endpoint.
        for (const layer of layers) {
          const Observer = layer.ownerDocument.defaultView?.MutationObserver;
          if (!Observer) continue;
          const observer = new Observer(() => {
            cache.dirty = true;
            if (this.cached.get(view) === cache) this.schedule(session);
          });
          observer.observe(layer, { subtree: true, childList: true, characterData: true,
            attributes: true, attributeFilter: ['style'] });
          cache.observers.push(observer);
        }
        this.cached.set(view, cache);
      }
      const mode=plugin.settings.readingHighlight;
      const targetKey = `${highlight.index}:${target.speechRange?.start}:${target.speechRange?.end}:${mode}:${Boolean(highlight.sentence)}`;
      cache.sentence=highlight.sentence;
      cache.followState=leaf===chosen ? state : null;
      if (cache.targetKey !== targetKey) {
        cache.selections = new Map();
        cache.matchedLines = [];
        cache.nodes = matchPdfChunk(cache.pages, session.chunks[highlight.index], target.speechRange, cache.selections, cache.matchedLines);
        cache.projections = cache.matchedLines.map(line => line.projection).filter(Boolean);
        cache.ink?.clear();
        cache.session=session; cache.index=highlight.index; cache.mode=mode;
        cache.wordRow=cache.wordKey=null;
        cache.wordRuns=wantsWords(mode) && highlight.sentence ? wordRuns(cache,session.chunks[highlight.index]) : [];
        if (wantsWords(mode)) cache.ink ||= new PdfInk('word');
        cache.targetKey = targetKey;
        geometryChanged = true;
      }
      projections.push(...cache.projections);
      for (const node of cache.nodes) if (node.isConnected) {
        next.add(node); groups.set(node, cache.groups.get(node));
        if (cache.selections.has(node)) selections.set(node, cache.selections.get(node));
      }
      if (leaf === chosen) this.follow(state, highlight, target, cache);
    }
    for (const view of this.cached.keys()) if (!live.has(view)) { this.discardCache(view); geometryChanged = true; }
    for (const [view, state] of this.followViews) if (!live.has(view)) { state.cleanup(); this.followViews.delete(view); }
    for (const node of this.marked) if (!next.has(node)) node.classList.remove('note-reader-pdf-current');
    for (const node of next) node.classList.add('note-reader-pdf-current');
    const changed = next.size !== this.marked.size || [...next].some(node => !this.marked.has(node));
    this.marked = next;
    const repair=[...this.overlays.values()].some(overlay => !overlay.element.isConnected
      || overlay.element.children.length !== overlay.count);
    if (geometryChanged || changed || repair) this.renderOverlays(next, groups, selections, projections);
    if (repair) for (const cache of this.cached.values()) cache.wordKey=null;
    for (const cache of this.cached.values()) this.paintWord(cache,highlight);
  }
  destroy() { this.clear(); this.clearCache(); this.clearFollowing(); }
}

module.exports = { PdfReadingHighlights, pdfPageLines, pdfSourceLines, pdfReadingPage, matchPdfChunk, mergeHighlightRects };
