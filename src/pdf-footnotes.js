'use strict';

const { extractPdfTextLayout } = require('./pdf-layout');
const { pdfPageBounds, pdfDrawingEvidence, splitPdfLines } = require('./pdf-paper');
const MODES = ['body', 'after', 'inline', 'footnotes'];
function normalizeFootnoteMode(value) { return MODES.includes(value) ? value : 'body'; }
function textOf(lines) {
  return lines.map(line => line.text).join('\n').replace(/([A-Za-z])-\n(?=[a-z])/g, '$1').trim();
}

const noteStart = /^\d{1,3}\s+\S/;
const correspondence = /^[*\u2217\u2020\u2021\s]*(?:corresponding author|correspondence|e[-\s]?mail address)\b/i;
function needsFootnoteRules(layout, viewport, pageNumber) {
  const box = pdfPageBounds(viewport);
  return !!box && layout.lines.some(line => line.y >= box.y + box.height*.035 && line.y <= box.y + box.height*.28
    && (noteStart.test(line.text) || (pageNumber === 1 && correspondence.test(line.text))));
}

function partitionFootnotes(items, viewport, rules = [], options = {}) {
  const layout = options.layout || extractPdfTextLayout(items, { viewport });
  const box = pdfPageBounds(viewport);
  const unchanged = { layout, body: layout, notes: { ...layout, text: '', lines: [] }, regions: [] };
  if (!box || !needsFootnoteRules(layout,viewport,options.pageNumber)) return unchanged;
  const {x, y, width, height} = box;
  const lower = y + height * .035, upperNote = y + height * .28;
  const positioned = (items || []).filter(item => item.str?.trim() && item.transform?.length >= 6)
    .map(item => ({ x: item.transform[4], y: item.transform[5], height: Math.abs(item.height || item.transform[3]), weight: item.str.trim().length }));
  const upper = positioned.filter(item => item.y > y + height * .22 && item.y < y + height * .92);
  const counts = new Map();
  for (const item of upper) { const size = Math.round(item.height * 10) / 10; counts.set(size, (counts.get(size) || 0) + item.weight); }
  const bodySize = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!bodySize) return unchanged;
  const regions = [];
  // First-page correspondence blocks can span both columns and use a star instead of a number.
  if (options.pageNumber === 1) {
    const ordered = [...layout.lines].sort((a, b) => b.y - a.y);
    for (const line of ordered) {
      if (line.y > upperNote || line.y < lower
        || !correspondence.test(line.text)) continue;
      const below = ordered.filter(candidate => candidate.y <= line.y && candidate.y > lower);
      const spans = positioned.filter(item => item.y <= line.y + bodySize * .5 && item.y > lower && item.weight > 2);
      const small = spans.length && spans.every(item => item.height <= bodySize * .96);
      const metadata = below.some(candidate => candidate !== line
        && /e[-\s]?mail address|doi\.org|received\b|accepted\b|available\s*online|copyright|\u00a9/i.test(candidate.text));
      const rule = rules.some(rule => rule.y > line.y && rule.y - line.y < bodySize * 3
        && rule.x >= line.xMin - bodySize * 2 && rule.x <= line.xMin + bodySize && rule.width > 20 && rule.width < width * .45);
      const above = ordered.filter(candidate => candidate.y > line.y + bodySize * .5);
      const gap = above.length ? Math.min(...above.map(candidate => candidate.y)) - line.y : 0;
      if (!small || !metadata || (!rule && gap < bodySize * 2)) continue;
      regions.push({ xMin: Math.min(...below.map(l => l.xMin)) - 2, xMax: Math.max(...below.map(l => l.xMax)) + 2,
        yMin: Math.min(...below.map(l => l.y)) - bodySize * .6, yMax: line.y + bodySize * .6 });
      break;
    }
  }
  for (const left of layout.twoColumn ? [true, false] : [true]) {
    const column = layout.lines.filter(line => !layout.twoColumn || (line.xMin < x + width / 2) === left).sort((a, b) => b.y - a.y);
    for (let i = 0; i < column.length; i++) {
      const line = column[i];
      if (regions.some(region => line.y >= region.yMin && line.y <= region.yMax && line.xMin >= region.xMin && line.xMax <= region.xMax)) continue;
      if (line.y > upperNote || line.y < lower || !noteStart.test(line.text) || !/\p{L}/u.test(line.text)) continue;
      const nearby = positioned.filter(item => Math.abs(item.y - line.y) <= bodySize * .6 && item.x >= line.xMin - 2 && item.x <= line.xMax + 2);
      const letters = nearby.filter(item => item.weight > 2);
      if (!letters.length) continue;
      const size = letters.reduce((sum, item) => sum + item.height * item.weight, 0) / letters.reduce((sum, item) => sum + item.weight, 0);
      const rule = rules.some(rule => rule.y > line.y && rule.y - line.y < bodySize * 3
        && rule.x >= line.xMin - bodySize && rule.x <= line.xMin + bodySize && rule.width > 20 && rule.width < width * .45);
      const gap = i > 0 ? column[i - 1].y - line.y : 0;
      // Require independent layout evidence; small table text alone is insufficient.
      if (size > bodySize * .94 || (!rule && (size > bodySize * .91 || gap < bodySize * 1.7))) continue;
      const below = column.slice(i).filter(candidate => candidate.y > lower);
      const consistent = below.every(candidate => {
        const spans = positioned.filter(item => Math.abs(item.y - candidate.y) <= bodySize * .5 && item.x >= candidate.xMin - 2 && item.x <= candidate.xMax + 2 && item.weight > 2);
        return !spans.length || spans.every(item => item.height <= bodySize * .96);
      });
      if (!consistent) continue;
      regions.push({ xMin: Math.min(...below.map(l => l.xMin)) - 2, xMax: Math.max(...below.map(l => l.xMax)) + 2,
        yMin: Math.min(...below.map(l => l.y)) - bodySize * .6, yMax: line.y + bodySize * .6 });
      break;
    }
  }
  const isNote = line => regions.some(region => line.xMin >= region.xMin && line.xMax <= region.xMax && line.y >= region.yMin && line.y <= region.yMax);
  const notes = layout.lines.filter(isNote), body = layout.lines.filter(line => !isNote(line));
  return { layout, body: { ...layout, lines: body, text: textOf(body) }, notes: { ...layout, lines: notes, text: textOf(notes) }, regions };
}
function splitFootnotesInRange(text, partition, start, omitted) {
  return splitPdfLines(text,partition.notes.lines,partition.layout,start,omitted);
}

async function footnoteRules(page, OPS, onOperators) {
  if (!page.getOperatorList || !OPS) return [];
  try {
    const list = await page.getOperatorList();
    const evidence = pdfDrawingEvidence(list,OPS);
    onOperators?.(list,evidence);
    return evidence.rules.filter(rule=>rule.width>20).map(({x,y,width})=>({x,y,width}));
  } catch (_) { return []; }
}

function addFootnoteSettings(container, plugin, Setting) {
  const zh = plugin.settings.settingsLanguage === 'chinese';
  new Setting(container).setName(zh ? 'PDF 脚注朗读' : 'PDF footnote reading')
    .setDesc(zh ? '默认只读正文。结合页底编号、字号和间距识别脚注及首页作者、出版信息，不确定的文字保留。仅朗读选中文字时仍读完整所选内容。' : 'Body only by default. Detects bottom-page notes and first-page correspondence/publication blocks using size and spacing; uncertain text is retained. Selection-only reading preserves the selected text.')
    .addDropdown(dropdown => {
      const labels = zh ? ['只读正文', '正文结束后读脚注', '保留原顺序（含脚注）', '只读脚注'] : ['Body only', 'Footnotes after body', 'Original order, including footnotes', 'Footnotes only'];
      MODES.forEach((mode, i) => dropdown.addOption(mode, labels[i]));
      dropdown.setValue(normalizeFootnoteMode(plugin.settings.pdfFootnoteMode)).onChange(async value => {
        plugin.settings.pdfFootnoteMode = normalizeFootnoteMode(value); await plugin.saveSettings();
      });
    });
}
module.exports = { partitionFootnotes, footnoteRules, needsFootnoteRules, normalizeFootnoteMode, addFootnoteSettings, splitFootnotesInRange };
