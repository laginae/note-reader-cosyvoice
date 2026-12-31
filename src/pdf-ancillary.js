'use strict';

const { extractPdfTextLayout } = require('./pdf-layout');
const inside = (line, region) => line.y >= region.yMin && line.y <= region.yMax && line.xMin >= region.xMin && line.xMax <= region.xMax;
const textOf = lines => lines.map(line => line.text).join('\n').replace(/([A-Za-z])-\n(?=[a-z])/g, '$1').trim();
const { pdfPageBounds } = require('./pdf-paper');
function edgeCandidates(layout, items, viewport) {
  const box = pdfPageBounds(viewport);
  if (!layout?.lines?.length || !box) return [];
  const { x:x0, y:y0, width, height } = box;
  const positioned = (items || []).map((item) => ({
    x: Number(item.x ?? item.transform?.[4]), y: Number(item.y ?? item.transform?.[5]),
    size: Math.max(Math.abs(Number(item.height) || 0), Math.abs(Number(item.transform?.[3]) || 0)),
  })).filter((item) => Number.isFinite(item.x) && Number.isFinite(item.y) && item.size > 0);
  const sizes = positioned.filter((item) => item.y > y0 + height * .1 && item.y < y0 + height * .9)
    .map((item) => item.size).sort((a, b) => a - b);
  const bodySize = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 0;
  const result = [];
  layout.lines.forEach((line, index) => {
    const y = (line.y - y0) / height;
    const band = y > .93 && y <= 1 ? 'top' : y >= 0 && y < .045 ? 'bottom' : '';
    const text = String(line.text || '').replace(/\s+/g, ' ').trim();
    if (!band || !text || text.length > 180) return;
    const ownSizes = positioned.filter((item) => Math.abs(item.y - line.y) <= 2 && item.x >= line.xMin - 1 && item.x <= line.xMax + 1).map((item) => item.size);
    if (bodySize && ownSizes.some((size) => size > bodySize * 1.1)) return;
    const pageNumber = /^(?:\d{1,4}|page\s+\d{1,4}(?:\s+(?:of|\/)\s*\d{1,4})?|第\s*\d{1,4}\s*页)$/i.test(text);
    // Do not infer a numbered heading or equation/table row as a running header.
    if (!pageNumber && /^(?:(?:\d+(?:\.\d+)*\.?|[IVX]+\.)\s+|chapter\b|section\b|appendix\b|第.+[章节])/i.test(text)) return;
    if (!pageNumber && !/[A-Za-z\u00c0-\uffff]/.test(text)) return;
    const key = `${band}:${Math.round((line.xMin - x0) / width * 10)}:${text.toLowerCase().replace(/\d+/g, '#')}`;
    result.push({ index, key, pageNumber });
  });
  return result;
}

function recurringEdges(pages) {
  const counts = new Map();
  for (const [index,page] of pages.entries()) {
    const layout = page.layout || extractPdfTextLayout(page.items,{viewport:page.viewport});
    for (const candidate of edgeCandidates(layout,page.items,page.viewport)) {
      if (!counts.has(candidate.key)) counts.set(candidate.key, new Set());
      counts.get(candidate.key).add(page.pageNumber ?? index);
    }
  }
  return new Set([...counts].filter(([, numbers]) => numbers.size >= 2).map(([key]) => key));
}


const heading = /^(?:(?:\d+(?:\.\d+)*|[A-Z])\.?\s+)?(?:list of (?:abbreviations|symbols)|abbreviations|nomenclature|glossary|symbols and abbreviations|术语表|缩略语表|缩写表|符号表)\s*[:：]?$/i;
function hasGlossaryHeading(layout) {
  return layout.lines.some(line=>heading.test(line.text.trim()));
}
function ancillaryLayout(items, viewport, rules = [], repeated = new Set(), layout = extractPdfTextLayout(items, { viewport })) {
  const headers = [], glossary = [];
  const box = pdfPageBounds(viewport);
  if (!box) return { layout, headers, glossary };
  const {x,width} = box, middle = x+width/2;
  const candidates = edgeCandidates(layout,items,viewport).filter(c=>c.pageNumber || repeated.has(c.key));
  if (candidates.length < layout.lines.length) for (const {index} of candidates) {
    const line = layout.lines[index];
    headers.push({ xMin: line.xMin - 2, xMax: line.xMax + 2, yMin: line.y - 2, yMax: line.y + 2 });
  }
  const row = /^(?:[A-Z0-9][A-Z0-9/()+\-]{0,19}[:：]?\s+\S|[^\s:：]{1,20}[:：]\s*\S)/;
  for (const title of layout.lines.filter(line => heading.test(line.text.trim()))) {
    const columnLeft = layout.twoColumn && title.xMax < middle;
    const columnRight = layout.twoColumn && title.xMin > middle;
    const xMin = columnRight ? middle : x;
    const xMax = columnLeft ? middle : x+width;
    const candidates = layout.lines.filter(line => line.y < title.y && line.xMin >= xMin && line.xMax <= xMax)
      .sort((a, b) => b.y - a.y);
    const selected = [title];
    let previous = title, rows = 0;
    const sizes = items.filter(item => item.transform && Math.abs(item.transform[5] - title.y) < 5).map(item => Math.abs(item.height || item.transform[3]));
    const size = Math.max(5, ...sizes);
    const bottomRule = rules.filter(rule => rule.y < title.y && rule.width > (xMax - xMin) * .55
      && rule.x <= title.xMin && rule.x + rule.width >= title.xMax).sort((a,b) => b.y - a.y)[0];
    for (const line of candidates) {
      if (bottomRule && line.y < bottomRule.y) break;
      if (previous.y - line.y > size * 2.7 || (!row.test(line.text) && (!bottomRule || rows === 0))) break;
      if (row.test(line.text)) rows++;
      selected.push(line); previous = line;
    }
    if (rows < 2) continue;
    glossary.push({ xMin: Math.min(...selected.map(line => line.xMin)) - 2, xMax: Math.max(...selected.map(line => line.xMax)) + 2,
      yMin: Math.min(...selected.map(line => line.y)) - 2, yMax: title.y + 2 });
  }
  return { layout, headers, glossary };
}
function addAncillarySettings(container, plugin, Setting) {
  const zh = plugin.settings.settingsLanguage === 'chinese';
  new Setting(container).setName(zh ? '跳过 PDF 页眉页脚' : 'Skip PDF headers and footers')
    .setDesc(zh ? '默认开启。抽查少量页面，排除边缘重复的作者、期刊信息和页码，不改动 PDF。' : 'On by default. Samples a few pages to omit recurring author/journal information at page edges and page numbers without changing the PDF.')
    .addToggle(toggle => toggle.setValue(plugin.settings.pdfSkipHeaders !== false).onChange(async value => {
      plugin.settings.pdfSkipHeaders = value; await plugin.saveSettings();
    }));
  new Setting(container).setName(zh ? '正文朗读时包含 PDF 术语表' : 'Include PDF glossary in body reading')
    .setDesc(zh ? '默认关闭。仅排除有明确标题和表格排列的术语表；不确定的文字保留。可在 PDF 工具栏中单独朗读整篇 PDF 的术语表或脚注；仅选中文字时不自动过滤。' : 'Off by default. Omits confidently identified glossary tables; uncertain text is retained. The PDF toolbar can read the whole PDF\'s glossary or footnotes separately. Selection-only reading is not filtered.')
    .addToggle(toggle => toggle.setValue(plugin.settings.pdfIncludeGlossary === true).onChange(async value => {
      plugin.settings.pdfIncludeGlossary = value; await plugin.saveSettings();
    }));
}
function tableRegions(layout,box,settings,numericTableRegions) {
  if (!box.x) return numericTableRegions(layout,box,settings);
  const lines = layout.lines.map(l=>({...l,xMin:l.xMin-box.x,xMax:l.xMax-box.x}));
  return numericTableRegions({...layout,lines},box,settings).map(r=>({...r,xMin:r.xMin+box.x,xMax:r.xMax+box.x}));
}
module.exports = { recurringEdges, hasGlossaryHeading, ancillaryLayout, inside, textOf, addAncillarySettings, tableRegions };
