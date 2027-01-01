'use strict';

const { compact, currentSourceRanges, sourceLineStarts, markdownReadingHighlight } = require('./markdown-source');
const { extractHtmlTreeText } = require('./html-text');
const { following, pauseFollowing, watchFollowing } = require('./reading-follow');
const { manualScrollIntent } = require('./follow-input');
const { visibleReadingArea, scrollDecision, followElements } = require('./follow-viewport');
const { readingLeaf, ownsReadingPane } = require('./reading-pane');
const { WordPaint } = require('@laginae/note-reader-core/word-paint');
const { wantsWords, sectionOffset } = require('@laginae/note-reader-core/word-sync');
const { alignMarkdownSentence } = require('./markdown-cues');

function installNoteHighlights(plugin) {
  const { editorInfoField, MarkdownRenderChild, Notice } = require('obsidian');
  const { StateEffect, EditorSelection } = require('@codemirror/state');
  const { Decoration, EditorView, ViewPlugin } = require('@codemirror/view');
  const refresh = StateEffect.define(), editors = new Set(), previews = new Set();
  const wordPreviews = new Set();
  let disposed = false;
  let cachedSource, cachedSession, cachedKey, cachedData;
  const warnedSessions = new WeakSet();
  let followedPreviews = new WeakMap(), previewWatch, previewTimer;
  function sourceView() {
    const session = plugin.activeSession;
    if (session?.sourceKind === 'markdown') return readingLeaf(plugin.app.workspace, 'markdown', session.filePath)?.view;
  }
  function browseEditor(event) {
    if (event?.key === ' ' || (event && !manualScrollIntent(event, true))) return;
    const path = this.view.state.field(editorInfoField, false)?.file?.path;
    if (path && plugin.activeSession?.filePath === path && ownsReadingPane(sourceView(), this.view.scrollDOM)) {
      pauseFollowing(plugin, 'markdown');
    }
  }
  function watchPreview(view) {
    const session = plugin.activeSession;
    const scroller = view?.getMode?.() === 'preview' && view.contentEl?.querySelector?.('.markdown-preview-view');
    if (previewWatch?.scroller !== scroller || previewWatch?.session !== session) {
      previewWatch?.remove(); previewWatch = null;
      if (scroller) previewWatch = { session, scroller, remove: watchFollowing(plugin, scroller, 'markdown',
        () => view === sourceView() && view.getMode?.() === 'preview') };
    }
    return scroller;
  }
  function followPreview(view, scroller, data) {
    const first = data?.ranges[0];
    if (!first || !scroller) return;
    const nodes = [];
    for (const preview of previews) if (preview.marked.size && scroller.contains(preview.containerEl)) nodes.push(...preview.marked);
    const old = followedPreviews.get(scroller);
    if (old?.data === data && old.nodes.length === nodes.length && nodes.every((node, i) => old.nodes[i] === node)) return;
    const visible = visibleReadingArea(scroller);
    if (!visible || visible.bottom <= visible.top) return;
    if (nodes.length) followElements(scroller, nodes);
    else {
      // A virtualized reading pane may not have rendered the destination yet.
      if (!view.previewMode?.applyScroll || view.previewMode.renderer?.sections?.length === 0
        || view.editor?.getValue?.() !== data.source.text) return;
      const line = view.editor.offsetToPos(first.from).line;
      view.previewMode.applyScroll(line);
    }
    followedPreviews.set(scroller, { data, nodes });
  }
  function changed(data, path, text) {
    const session = plugin.activeSession;
    if (!data || !session || path !== data.source.filePath || typeof text !== 'string' || text === data.source.text
      || warnedSessions.has(session)) return;
    warnedSessions.add(session);
    new Notice(plugin.settings.settingsLanguage === 'chinese'
      ? '笔记内容已变化，原文高亮已暂停。重新开始朗读后恢复；当前音频仍使用修改前的文本。'
      : 'The note has changed. Source highlighting is paused until reading restarts; current audio uses the earlier text.', 7000);
  }
  const controller = {
    selectionOffsets(view, range) {
      const text = view.editor.getValue();
      const boundary = (node, offset) => {
        if (node.nodeType !== 3) return null;
        for (const preview of previews) {
          if (!preview.containerEl.contains(node) || preview.context.sourcePath !== view.file?.path) continue;
          const section = preview.context.getSectionInfo(preview.containerEl);
          if (section?.text !== text) continue;
          const lines = text.split('\n');
          const from = lines.slice(0, section.lineStart).reduce((sum, line) => sum + line.length + 1, 0);
          const raw = lines.slice(section.lineStart, section.lineEnd + 1).join('\n');
          const value = node.nodeValue || '', index = raw.indexOf(value);
          if (value && index >= 0 && raw.indexOf(value, index + 1) < 0) return from + index + offset;
        }
        return null;
      };
      return { start: boundary(range.startContainer, range.startOffset), end: boundary(range.endContainer, range.endOffset) };
    },
    update() {
      if (disposed) return;
      const view = sourceView();
      for (const editor of editors) editor.refresh(view);
      for (const preview of previews) preview.refresh();
      const scroller = watchPreview(view);
      if (scroller && following(plugin, 'markdown')) followPreview(view, scroller, current());
    },
    updateWord(h) {
      if (!h || !plugin.activeSession?.markdownSource || disposed) return;
      if (cachedData?.sentence !== h.sentence || cachedSession !== plugin.activeSession) {
        this.update(); return;
      }
      if (!cachedData?.aligned || !wantsWords(cachedData.mode)) return;
      const view = sourceView();
      for (const editor of editors) editor.refresh(view);
      for (const preview of wordPreviews) preview.updateWord(h.word);
    },
    resetFollowing() {
      for (const editor of editors) editor.followKey = null;
      followedPreviews = new WeakMap();
    },
    dispose() {
      disposed = true;
      clearTimeout(previewTimer);
      previewWatch?.remove(); previewWatch = null;
      for (const editor of editors) editor.view.dispatch({ effects: [refresh.of(null)] });
      for (const preview of previews) preview.clear();
      previews.clear(); editors.clear();
      cachedData = cachedSource = cachedSession = null;
    },
  };
  function current() {
    const session = plugin.activeSession, source = session?.markdownSource;
    const highlight = plugin.getCurrentReadingHighlight();
    if (disposed || !source || !highlight || plugin.settings.readingHighlight === 'off') {
      cachedData = cachedSource = cachedSession = null; return null;
    }
    const mode = plugin.settings.readingHighlight;
    if (cachedData?.aligned && cachedSession === session && cachedSource === source &&
        cachedData.mode === mode && cachedData.sentence === highlight.sentence && cachedData.index === highlight.index) {
      cachedData.word = wantsWords(mode) ? highlight.word : null;
      return cachedData;
    }
    const selected = markdownReadingHighlight(session, highlight, plugin.settings);
    const key = mode + JSON.stringify(selected);
    if (cachedData && cachedSource === source && cachedSession === session && cachedKey === key) {
      cachedData.sentence = highlight.sentence;
      cachedData.word = wantsWords(mode) ? highlight.word : null;
      return cachedData;
    }
    cachedSource = source; cachedSession = session; cachedKey = key;
    let aligned, alignedBlock, alignedStart, blockFrom;
    const chunk = source.ranges[highlight.index];
    if (selected.sentence && chunk && (source.mappingValid || source.partialMapping)) {
      const at = chunk.start + selected.speechRange.start;
      const block = source.blocks.find(b => (source.mappingValid || b.verified) && b.start <= at && b.end > at);
      if (block) {
        aligned = alignMarkdownSentence(session.chunks[highlight.index], highlight.sentence, block, block.start - chunk.start);
        if (aligned) {
          blockFrom = block.from;
          alignedBlock = aligned.previewWord ? aligned.text : block.speech;
          alignedStart = aligned.previewWord ? aligned.sentence.start : at - block.start;
        }
      }
    }
    return cachedData = { source, mode, aligned, alignedBlock, alignedStart, blockFrom, index:highlight.index, sentence:highlight.sentence,
      word: wantsWords(mode) ? highlight.word : null,
      ranges: aligned ? (aligned.ranges || [aligned.range]).map(r=>({...r,sentence:true})) : currentSourceRanges(source, selected) };
  }
  const extension = ViewPlugin.fromClass(class {
    constructor(view) {
      this.view = view; this.decorations = Decoration.none; this.key = ''; editors.add(this); this.rebuild();
    }
    update(update) {
      if (update.docChanged) { this.key = ''; this.followKey = null; }
      if (update.docChanged || update.transactions.some(transaction => transaction.effects.some(effect => effect.is(refresh)))) this.rebuild();
    }
    refresh(pane) {
      const data = current(), info = this.view.state.field(editorInfoField, false);
      if (this.document !== this.view.state.doc) {
        this.document = this.view.state.doc; this.text = this.document.toString();
      }
      const ranges = info?.file?.path === data?.source.filePath && this.text === data?.source.text ? data.ranges : [];
      changed(data, info?.file?.path, this.text);
      const followKey = JSON.stringify([ranges.length ? plugin.activeSession.id : null, ranges]);
      const key = followKey + ':' + (ranges.length && data.aligned && wantsWords(data.mode) ? data.mode + ':' + data.word?.start : '');
      const canFollow = ranges.length && following(plugin, 'markdown') && pane?.getMode?.() !== 'preview'
        && ownsReadingPane(pane, this.view.scrollDOM);
      if (!canFollow) this.followKey = null;
      if (this.key === key && (!canFollow || this.followKey === followKey)) return;
      const effects = this.key === key ? [] : [refresh.of(ranges)];
      this.key = key;
      const visible = canFollow && this.followKey !== followKey && visibleReadingArea(this.view.scrollDOM);
      if (visible && visible.bottom > visible.top) {
        this.followKey = followKey;
        const from = Math.min(...ranges.map(range => range.from)), to = Math.max(...ranges.map(range => range.to));
        const first = this.view.coordsAtPos?.(from), last = this.view.coordsAtPos?.(Math.max(from, to - 1));
        // CodeMirror returns null outside its rendered viewport. Its position-based
        // scroll effect can still bring a verified source offset into the viewport.
        const decision = !first || (!last && Math.abs(first.top - visible.top) > 2)
          ? { tall: true } : scrollDecision({ top: first.top, bottom: last?.bottom ?? first.bottom }, visible);
        if (decision) {
          const margin = Math.max(16, (visible?.top || 0) - (this.view.scrollDOM?.getBoundingClientRect().top || 0));
          effects.push(EditorView.scrollIntoView(decision.tall || !last ? from : EditorSelection.range(from, to),
            { y: 'start', yMargin: margin }));
        }
      }
      if (effects.length) this.view.dispatch({ effects });
    }
    rebuild() {
      const data = current(), info = this.view.state.field(editorInfoField, false);
      if (this.document !== this.view.state.doc) {
        this.document = this.view.state.doc; this.text = this.document.toString();
      }
      const matches = info?.file?.path === data?.source.filePath && this.text === data?.source.text;
      changed(data, info?.file?.path, this.text);
      const ranges = matches ? data.ranges : [];
      const marks = [], lines = new Set();
      const word = matches && wantsWords(data.mode) && data.aligned?.wordRange(data.word);
      if (word) marks.push(Decoration.mark({ class:'note-reader-current-word' }).range(word.from,word.to));
      if (word && data.mode === 'word') {
        this.decorations = Decoration.set(marks, true); return;
      }
      for (const range of ranges.filter(range => range.to > range.from)) {
        marks.push(Decoration.mark({ class: range.sentence ? 'note-reader-note-sentence' : 'note-reader-note-segment' }).range(range.from, range.to));
        if (range.sentence || range.partial) continue;
        // Line decorations remain visible around Live Preview replacement widgets.
        let line = this.view.state.doc.lineAt(range.from);
        while (line.from < range.to) {
          if (!lines.has(line.from)) {
            lines.add(line.from);
            marks.push(Decoration.line({ class: 'note-reader-note-line' }).range(line.from));
          }
          if (line.to >= range.to || line.to >= this.view.state.doc.length) break;
          line = this.view.state.doc.lineAt(line.to + 1);
        }
      }
      this.decorations = Decoration.set(marks, true);
    }
    destroy() { editors.delete(this); }
  }, {
    decorations: value => value.decorations,
    eventHandlers: { wheel: browseEditor, touchmove: browseEditor, pointerdown: browseEditor, keydown: browseEditor },
  });
  plugin.registerEditorExtension(extension);
  plugin.registerMarkdownPostProcessor((element, context) => {
    if (element.closest('.note-reader-document')) return;
    class PreviewHighlight extends MarkdownRenderChild {
      onload() {
        this.context = context;
        this.marked = new Set();
        previews.add(this);
        this.refresh();
        // Postprocessors can run before a section has been attached to the pane.
        const session = plugin.activeSession;
        if (!previewTimer && session && session.filePath === context.sourcePath && following(plugin, 'markdown')) {
          previewTimer = setTimeout(() => {
            previewTimer = null;
            if (session === plugin.activeSession) controller.update();
          }, 48);
        }
      }
      clear() {
        wordPreviews.delete(this);
        this.previewWord = null;
        this.paint?.clear();
        for (const node of this.marked) node.classList.remove('note-reader-note-segment', 'note-reader-note-sentence');
        this.marked.clear();
      }
      updateWord(word) {
        this.paint.update(this.previewWord ? this.previewWord(word) : word);
      }
      refresh() {
        const data = current(), section = context.getSectionInfo(element);
        const matches = data && context.sourcePath === data.source.filePath && section?.text === data.source.text;
        changed(data, context.sourcePath, section?.text);
        const starts = matches ? sourceLineStarts(data.source) : [];
        const from = starts[section?.lineStart], to = starts[(section?.lineEnd ?? -1) + 1] ?? section?.text.length;
        const nodes = new Set();
        if (matches && data.ranges.some(range => range.from < to && range.to > from)) {
          const items = [...(element.matches('li') ? [element] : []), ...element.querySelectorAll('li')];
          if (!items.length) nodes.add(element);
          else {
            const blocks = data.source.blocks.filter(block => block.kind === 'list' && block.from >= from && block.to <= to);
            // Preserve list order, including repeated items. A renderer mismatch
            // leaves that item unmarked instead of tinting the entire list.
            if (blocks.length === items.length) {
              if (this.listSource !== data.source || this.listFrom !== from || this.listTo !== to
                || items.some((item, i) => this.listItems?.[i] !== item || this.listRaw?.[i] !== item.textContent)) {
                this.listSource = data.source; this.listFrom = from; this.listTo = to; this.listItems = items;
                this.listRaw = items.map(item => item.textContent);
                this.listText = items.map(item => compact(extractHtmlTreeText(item, null, {
                  omitNode: node => node !== item && ['UL','OL'].includes(node.tagName),
                }).text));
              }
              blocks.forEach((block, i) => {
                if (this.listText[i] !== block.speech || !data.ranges.some(range => range.from < block.to && range.to > block.from)) return;
                const item = items[i], ownParagraph = item.querySelector(':scope > p');
                if (!item.querySelector('ul,ol')) nodes.add(item);
                else if (ownParagraph) nodes.add(ownParagraph);
              });
            }
          }
        }
        for (const node of this.marked) if (!nodes.has(node)) node.classList.remove('note-reader-note-segment');
        let precise = false;
        this.previewWord = null;
        if (nodes.size === 1 && data?.aligned) {
          const node = [...nodes][0];
          let knownStart;
          if (data.alignedBlock) {
            const haystack = compact(node.textContent);
            if (haystack === data.alignedBlock) knownStart = data.alignedStart;
            else {
              const base = haystack.indexOf(data.alignedBlock);
              if (base >= 0 && haystack.indexOf(data.alignedBlock, base + 1) < 0) knownStart = base + data.alignedStart;
              else if (base >= 0 && !node.closest('li')) {
                const pos = sectionOffset(section.text.slice(from,to),haystack,data.blockFrom-from,data.alignedBlock);
                if (pos !== undefined) knownStart = pos + data.alignedStart;
              }
            }
          }
          this.paint ||= new WordPaint();
          precise = this.paint.bind(node,data.aligned.text,data.aligned.sentence,data.mode,knownStart);
          if (precise) {
            if (wantsWords(data.mode)) {
              this.previewWord = data.aligned.previewWord;
              this.updateWord(data.word);
            } else {
              this.paint.update(null);
            }
          }
        } else this.paint?.clear();
        if (precise && wantsWords(data.mode)) wordPreviews.add(this);
        else wordPreviews.delete(this);
        for (const node of nodes) {
          node.classList.toggle('note-reader-note-segment', !precise);
        }
        this.marked = nodes;
      }
      onunload() { this.clear(); previews.delete(this); }
    }
    context.addChild(new PreviewHighlight(element));
  });
  // Register existing reading panes once; never rerender them on audio time updates.
  for (const leaf of plugin.app.workspace.getLeavesOfType('markdown')) if (leaf.view.getMode?.() === 'preview') leaf.view.previewMode?.rerender?.(true);
  return controller;
}

module.exports = { installNoteHighlights };
