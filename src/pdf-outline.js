'use strict';
const { extractPdfTextLayout } = require('./pdf-layout');
const { outlineTypography, detectPdfHeadings } = require('./pdf-outline-detection');
const HEADING_NUMBER = /^(\d+(?:\.\d+)*\.?|[IVXLC]+[.)]|第[一二三四五六七八九十\d]+[章节])\s+/;

function numberedBookmark(entry, page) {
  if (HEADING_NUMBER.test(entry.title)) return { ...entry };
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const title = normalize(entry.title);
  if (title.length < 3) return { ...entry };
  const matches = page.lines.filter(line => {
    const prefix = line.text.match(HEADING_NUMBER);
    if (!prefix || line.offset < 0) return false;
    const content = page.text.slice(line.offset + prefix[0].length, line.offset + prefix[0].length + entry.title.length * 2 + 80);
    return normalize(content).startsWith(title);
  });
  if (matches.length !== 1) return { ...entry };
  const prefix = matches[0].text.match(HEADING_NUMBER)[1];
  return { ...entry, title: `${prefix} ${entry.title}`, originalTitle: entry.title };
}

function indexedLines(layout) {
  let cursor = 0;
  return layout.lines.map(line => {
    const needle = line.text.replace(/-$/, '');
    const offset = layout.text.indexOf(needle, cursor);
    if (offset >= 0) cursor = offset + needle.length;
    return { ...line, offset };
  });
}

function inferOutline(pages) {
  return detectPdfHeadings(pages.map(page => page.bodySize ? page : ({
    ...outlineTypography({ text: page.text, lines: page.lines }, page.items, page.styles,
      { height: page.height, viewBox: page.view }), number: page.number,
  })));
}

async function scanPdfOutline(pdf, { isCurrent = () => true, progress = () => {} } = {}) {
  if (pdf.numPages > 2000) throw new Error('PDF exceeds the 2,000-page outline limit.');
  const pages = []; let chars = 0, lastYield = Date.now();
  for (let n = 1; n <= pdf.numPages; n++) {
    if (!isCurrent()) throw new Error('Cancelled');
    const page = await pdf.getPage(n);
    try {
      const content = await page.getTextContent(), viewport = page.getViewport({ scale: 1 });
      if (!isCurrent()) throw new Error('Cancelled');
      const layout = extractPdfTextLayout(content.items, { viewport });
      chars += layout.text.length;
      if (chars > 5000000) throw new Error('PDF exceeds the outline text limit.');
      const view = page.view || viewport.viewBox;
      const typography = outlineTypography({text:layout.text,lines:indexedLines(layout)},content.items,
        content.styles || {},{height:viewport.height,viewBox:view,rotation:viewport.rotation ?? page.rotate});
      pages.push({ ...typography, number:n, view, width:viewport.width });
      progress(n, pdf.numPages);
    } finally { page.cleanup?.(); }
    if (Date.now()-lastYield >= 24) {
      await new Promise(resolve=>setTimeout(resolve,0));
      lastYield = Date.now();
    }
  }
  const bookmarks = [];
  let visited = 0;
  async function visit(nodes, level = 1) {
    if (level > 20 || !Array.isArray(nodes)) return;
    for (const node of nodes) {
      if (++visited > 2000) throw new Error('PDF bookmark tree is too large.');
      if (!isCurrent()) throw new Error('Cancelled');
      if (!node || typeof node !== 'object') continue;
      try {
        const title = typeof node.title === 'string' ? node.title.trim().slice(0,500) : '';
        const dest = typeof node.dest === 'string' ? await pdf.getDestination(node.dest) : node.dest;
        const ref = Array.isArray(dest) ? dest[0] : null;
        const index = ref && typeof ref === 'object' ? await pdf.getPageIndex(ref) : ref;
        const page = Number.isInteger(index) && pages[index];
        if (title && page) {
          const kind = dest[1]?.name;
          const y = kind === 'XYZ' ? dest[3] : /^(FitH|FitBH)$/.test(kind) ? dest[2] : null;
          const x = kind === 'XYZ' ? dest[2] : null;
          const distance = l => Math.abs(l.y-y)+(Number.isFinite(x) ? Math.abs(l.xMin-x)*.2 : 0);
          let line;
          if (!page.rotated && Number.isFinite(y)) for (const candidate of page.lines) {
            if (candidate.offset >= 0 && (!line || distance(candidate)<distance(line))) line = candidate;
          }
          bookmarks.push({ title, level: Math.min(6,level), page: page.number,
            offset: line?.offset || 0, x: Number.isFinite(x) ? x : page.view?.[0] ?? 0,
            y: Number.isFinite(y) ? y : page.origin+page.height,
            inferred: false });
        }
      } catch { /* Ignore a broken destination, but keep valid descendants. */ }
      if (!isCurrent()) throw new Error('Cancelled');
      await visit(node.items, level + 1);
    }
  }
  let roots;
  try { roots = await pdf.getOutline?.(); } catch { /* Fall back to headings. */ }
  await visit(roots);
  if (!isCurrent()) throw new Error('Cancelled');
  return { pages, bookmarks, entries: bookmarks.length
    ? bookmarks.map(entry => numberedBookmark(entry, pages[entry.page - 1])) : inferOutline(pages) };
}

function sectionRange(entries, index, pages, remaining = false) {
  const start = entries[index];
  if (!start) throw new Error('Choose a section.');
  const end = remaining ? null : entries.filter(e => e.level <= start.level
    && (e.page > start.page || (e.page === start.page && e.offset > start.offset)))
    .sort((a,b)=>a.page-b.page || a.offset-b.offset)[0];
  return { startPage: start.page, startOffset: start.offset,
    endPage: end?.page || pages.length, endOffset: end ? end.offset : pages[pages.length-1].text.length };
}

module.exports = { indexedLines, inferOutline, scanPdfOutline, sectionRange, numberedBookmark };
