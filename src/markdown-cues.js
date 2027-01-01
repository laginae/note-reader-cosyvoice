'use strict';

const { alignSentence, compactSpan } = require('@laginae/note-reader-core/word-sync');
const mappedBlocks = new WeakMap();

// In ordinary Chinese prose "[7]" can become "文献 7", and parentheses
// can become pauses. Only accept an ordered match of the *whole* block.
// A mismatch never triggers a search elsewhere for the current word.
function presentationMap(block) {
  const { text, speech } = block;
  if (!text || !speech || text.length>65536 || /%%|<!--|\x60|\$|\||\[\[|\]\(/.test(text)) return null;
  const from=[], to=[], shown=[], generated=new Set();
  let visible='';
  const prefix = text.match(/^\s*(?:#{1,6}|[-+*]|\d+[.)])\s+/)?.[0].length || 0;
  for (let i=prefix; i<text.length; i++) {
    const c=text[i], j=from.length;
    if (/\s/.test(c) || (/[*_~=]/.test(c) && speech[j]!==c)) continue;
    if (c==='[' && speech.startsWith('文献',j)) {
      const ref=/^\[([1-9]\d{0,2})\]/.exec(text.slice(i,i+5));
      if (!ref || !speech.startsWith('文献'+ref[1],j)) return null;
      const end=i+ref[0].length;
      for (let k=0;k<2+ref[1].length;k++) {
        generated.add(from.length);
        from.push(i); to.push(end); shown.push(visible.length);
      }
      visible+=ref[0];
      i=end-1;
      continue;
    }
    if (c!==speech[j]) {
      if (/[“”‘’「」『』《》〈〉"]/.test(c)) { visible+=c; continue; }
      if (!/[()（）【】〔〕［］\[\]]/.test(c)) return null;
      if (speech[j]!=='，' && speech[j]!==',') { visible+=c; continue; }
    }
    from.push(i); to.push(i+1); shown.push(visible.length);
    visible+=c;
  }
  if (from.length!==speech.length) return null;
  return {from,to,shown,visible,generated};
}

function alignMarkdownSentence(text,sentence,block,relativeStart) {
  const literal=alignSentence(text,sentence,block,relativeStart);
  if (literal) return literal;
  const span=compactSpan(text,sentence);
  if (!span || span.start<relativeStart || span.end>relativeStart+block.speech.length) return null;
  if (!mappedBlocks.has(block)) mappedBlocks.set(block,presentationMap(block));
  const map=mappedBlocks.get(block);
  if (!map) return null;
  const first=span.start-relativeStart, last=span.end-relativeStart-1;
  if (last<first) return null;
  const range={from:block.from+map.from[first],to:block.from+map.to[last]};
  function locate(word,preview) {
    if (!word || word.start<sentence.start || word.end>sentence.end) return null;
    const part=compactSpan(text,word);
    if (!part || part.start>=part.end) return null;
    const a=part.start-relativeStart,b=part.end-relativeStart-1;
    for (let i=a;i<=b;i++) if (map.generated.has(i)) return null;
    return preview ? {start:map.shown[a],end:map.shown[b]+1}
      : {from:block.from+map.from[a],to:block.from+map.to[b]};
  }
  return { range, text:map.visible, sentence:{start:map.shown[first],end:map.shown[last]+map.to[last]-map.from[last]},
    wordRange:word=>locate(word,false), previewWord:word=>locate(word,true) };
}

module.exports={alignMarkdownSentence};
