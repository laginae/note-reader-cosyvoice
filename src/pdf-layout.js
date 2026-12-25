'use strict';

const core = require('@laginae/note-reader-core/pdf-layout');

function extractPdfTextLayout(items, options) {
  if (options?.singleColumn && items?.length > 1) {
    const { width, height } = options.viewport;
    const lines = core.groupItemsIntoLines(items, width, {splitColumns:false});
    if (lines.length) return { lines, twoColumn:false, pageWidth:width, pageHeight:height,
      text:lines.map(l=>l.text).join('\n').replace(/([A-Za-z])-\n(?=[a-z])/g,'$1').trim() };
  }
  const layout = core.extractPdfTextLayout(items, options);
  const visible = (items || []).filter(item => item?.str?.trim());
  // The core's multi-item grouping omits geometry for a one-span selection.
  if (!layout.lines.length && visible.length === 1) {
    const item = visible[0], x = item.x ?? item.transform?.[4], y = item.y ?? item.transform?.[5];
    if (Number.isFinite(x) && Number.isFinite(y) && item.width > 0 && item.height > 0) {
      layout.lines = [{ text: layout.text, xMin: x, xMax: x + item.width, y, height: item.height }];
    }
  }
  return require('./pdf-paper').separateAbstract(layout,items);
}

module.exports = { ...core, extractPdfTextLayout };
