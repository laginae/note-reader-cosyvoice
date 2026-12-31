'use strict';

const { watchWorkspaceDocuments } = require('./selection-windows');

function pdfSentenceStart(page, offset, mapped) {
  const lines=mapped?.lines || [];
  let index=lines.findIndex(line=>offset>=line.normalizedStart && offset<line.normalizedEnd);
  if (index<0 || mapped.text!==page || typeof Intl.Segmenter!=='function') return offset;
  let floor=lines[index].normalizedStart;
  for(let count=0;index>0 && count<6;count++,index--) {
    const current=lines[index], previous=lines[index-1];
    const overlap=Math.min(current.xMax,previous.xMax)-Math.max(current.xMin,previous.xMin);
    const gap=previous.y-current.y;
    if(overlap<=0 || gap<0 || gap>Math.max(current.height||12,previous.height||12)*2
      || offset-previous.normalizedStart>1200) break;
    floor=previous.normalizedStart;
  }
  const segmenter=new Intl.Segmenter(undefined,{granularity:'sentence'});
  for(const part of segmenter.segment(page.slice(floor))) {
    const start=floor+part.index;
    if(start<=offset && offset<start+part.segment.length) return start+(part.segment.match(/^\s*/)?.[0].length||0);
  }
  return offset;
}

function pointContext(event, view) {
  const doc = event.target?.ownerDocument, root = view.containerEl || view.contentEl;
  const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
  const span = target?.closest('.textLayer span'), page = span?.closest('[data-page-number]');
  if (!page || !root?.contains(page) || span.querySelector('span')) return null;
  const bounds = page.getBoundingClientRect(), rect = span.getBoundingClientRect();
  const x = event.clientX, y = event.clientY;
  if (!(bounds.width > 0 && bounds.height > 0) || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
  let caret = doc.caretRangeFromPoint?.(x,y);
  if (!caret && doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(x,y);
    if (pos) { caret=doc.createRange(); caret.setStart(pos.offsetNode,pos.offset); caret.collapse(true); }
  }
  if (!caret || caret.startContainer.nodeType !== 3 || !span.contains(caret.startContainer)) {
    // PDF text-layer overlays can make caretRangeFromPoint hit the canvas.
    // Fall back to exact character rectangles within the clicked span only.
    caret=null;
    const walker=doc.createTreeWalker(span,4);let node,budget=2048;
    while(!caret && (node=walker.nextNode()) && budget>0) {
      for(let offset=0;offset<node.textContent.length && budget-->0;offset++) {
        if(!node.textContent[offset].trim())continue;
        const char=doc.createRange();char.setStart(node,offset);char.setEnd(node,offset+1);
        if([...char.getClientRects()].some(r=>x>=r.left && x<=r.right && y>=r.top && y<=r.bottom)){caret=char;break;}
      }
    }
    if(!caret)return null;
  }
  const text = caret.startContainer.textContent, index = Math.min(caret.startOffset,text.length-1);
  // A span's box can cover whitespace; require a visible character under the pointer.
  let at = -1;
  for (const offset of [index,index-1]) {
    if (offset < 0 || !text[offset]?.trim()) continue;
    const char = doc.createRange(); char.setStart(caret.startContainer,offset);char.setEnd(caret.startContainer,offset+1);
    if ([...char.getClientRects()].some(r=>x>=r.left && x<=r.right && y>=r.top && y<=r.bottom)) { at=offset;break; }
  }
  if (at < 0) return null;
  // Keep the complete word as a stable text anchor; sentence alignment happens
  // against the extracted page, not DOM span order (which can interleave columns).
  while (at > 0 && /[\p{L}\p{N}]/u.test(text[at-1])) at--;
  const selectedText=text.slice(at).trim();
  const pageNumber=Number(page.dataset.pageNumber);
  if (!selectedText || !Number.isInteger(pageNumber) || pageNumber<1) return null;
  return { filePath:view.file.path, fileMtime:view.file.stat?.mtime || 0, pageNumber, selectedText,
    selectionPosition:{xRatio:(x-bounds.left)/bounds.width,yRatio:(y-bounds.top)/bounds.height},
    sentenceStart:true, strictMatch:true };
}

// A later extension may wrap this function. In that case leave its chain intact
// but release the reference to our callbacks and plugin on unload.
function hookMouseMenu(proto, extend) {
  if (!proto) return;
  const key = 'showAtMouseEvent';
  const descriptor = Object.getOwnPropertyDescriptor(proto, key);
  if (descriptor && !descriptor.writable) return;
  const original = proto[key];
  if (typeof original !== 'function') return;
  function show(...args) {
    try { extend?.(this, args[0]); }
    catch { /* An incompatible menu must still open normally. */ }
    return Reflect.apply(original, this, args);
  }
  if (!Reflect.defineProperty(proto, key, descriptor ? { ...descriptor, value: show }
    : { configurable: true, writable: true, value: show })) return;
  return () => {
    extend = null;
    if (Object.getOwnPropertyDescriptor(proto, key)?.value !== show) return;
    if (descriptor) Reflect.defineProperty(proto, key, descriptor);
    else Reflect.deleteProperty(proto, key);
  };
}

function registerPdfReadingMenu(plugin, Menu, captureSelection, read, notify) {
  const proto = Menu?.prototype;
  if (!proto || typeof proto.showAtMouseEvent !== 'function' || Object.isFrozen(proto)) return;
  const snapshots=new WeakMap(), documents=new Set(), added=new WeakSet();
  let active=true, unhook, deadline;
  const release = () => {
    clearTimeout(deadline);
    unhook?.();
    unhook = undefined;
  };
  const leaves = () => plugin.app.workspace.getLeavesOfType('pdf') || [];
  const rootOf = view => view?.containerEl || view?.contentEl;
  const capture=event=>{
    if (!active || plugin.settings.readingContextMenu===false) return;
    const target=event.target?.nodeType===1?event.target:event.target?.parentElement;
    if (!target?.closest?.('.page[data-page-number]')) return;
    const doc = event.currentTarget;
    const leaf = leaves().find(({ view }) => {
      const root = rootOf(view);
      return root?.ownerDocument === doc && root.contains(target);
    });
    if (!leaf?.view.file) return;
    const view = leaf.view, root = rootOf(view);
    let selection,context;
    try {
      const selected = doc.getSelection();
      if (!selected?.rangeCount || (root.contains(selected.anchorNode) && root.contains(selected.focusNode))) {
        selection = captureSelection(selected, [leaf], view.file);
      }
      context = selection || pointContext(event, view);
    }
    catch (_) {return;}
    if (!context) return;
    // Obsidian has no PDF equivalent of editor-menu. Limit the compatibility
    // hook to a verified context event, never the whole plugin lifetime.
    if (!unhook) unhook = hookMouseMenu(proto, extend);
    if (!unhook) return;
    clearTimeout(deadline);
    deadline = setTimeout(release, 1000);
    deadline.unref?.();
    snapshots.set(event,{view,doc,file:view.file,path:view.file.path,mtime:view.file.stat?.mtime||0,
      context:{...context,strictMatch:true},selection:Boolean(selection?.selectionLayout?.length)});
  };
  const valid = snapshot => active && documents.has(snapshot.doc) && !snapshot.doc.defaultView?.closed
    && rootOf(snapshot.view)?.ownerDocument === snapshot.doc && rootOf(snapshot.view).isConnected !== false
    && snapshot.view.file === snapshot.file
    && snapshot.file.path === snapshot.path && (snapshot.file.stat?.mtime || 0) === snapshot.mtime
    && leaves().some(leaf => leaf.view === snapshot.view);
  function extend(menu, event) {
    const snapshot=active && snapshots.get(event);
    if (snapshot) release();
    if (snapshot && !added.has(menu) && plugin.settings.readingContextMenu!==false && valid(snapshot)) {
      added.add(menu);snapshots.delete(event);
      const zh=plugin.settings.settingsLanguage==='chinese';
      for (const selection of snapshot.selection?[false,true]:[false]) {
        menu.addItem(item=>{item.setSection?.('selection');return item
          .setTitle(selection?(zh?'朗读选中内容':'Read selected text'):(zh?'从此处开始朗读':'Read aloud from here'))
          .setIcon(selection?'text-select':'list-start').onClick(()=>{
            if (!active || plugin.settings.readingContextMenu===false) return;
            if (!valid(snapshot)) {
              notify(zh?'原文已变化或关闭，请重新打开右键菜单。':'The PDF changed or closed. Open the context menu again.');return;
            }
            return read({...snapshot,selection});
          });});
      }
      if (snapshot.selection) require('./pronunciation').menuTerm(menu, plugin, snapshot.context.selectedText,
        () => valid(snapshot), message => { if (active) notify(message); });
    }
  }
  plugin.register(()=>{
    active=false;
    release();
  });
  watchWorkspaceDocuments(plugin, () => new Set(leaves().map(leaf => rootOf(leaf.view)?.ownerDocument)), doc => {
    documents.add(doc);
    doc.addEventListener('contextmenu', capture, true);
    return () => {
      documents.delete(doc);
      doc.removeEventListener('contextmenu', capture, true);
    };
  });
}

module.exports={registerPdfReadingMenu,pointContext,pdfSentenceStart};
