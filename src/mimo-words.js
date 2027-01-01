'use strict';

// These syllables anchor short spelled abbreviations in the Mandarin model.
// They are never sent to the voice service or displayed in the document.
const letters = '诶 比 西 迪 伊 艾弗 吉 艾尺 爱 杰 开 艾勒 艾姆 恩 欧 批 丘 阿尔 艾斯 提 优 维 达不溜 艾克斯 歪 贼'.split(' ');
const digits = '零一二三四五六七八九';
const han = /[\u3400-\u9fff]/u;

function numberSounds(value) {
  if (value.length === 1 || value.startsWith('0') || value.length === 4)
    return Array.from(value, d=>digits[d]).join('');
  const n=Number(value), hundreds=Math.floor(n/100), tens=Math.floor(n/10)%10, ones=n%10;
  let result=hundreds ? digits[hundreds]+'百' : '';
  if (tens) result+=(tens===1 && !hundreds ? '' : digits[tens])+'十';
  else if (hundreds && ones) result+='零';
  return result+(ones ? digits[ones] : '');
}

function alignmentWords(text) {
  if (typeof text!=='string' || text.length>1000 || /公式|\bformula\b/i.test(text)) return null;
  if (!han.test(text)) {
    if (/\b[A-Z]{2,}\b|[a-z]{1,2}\.[a-z]|[^a-zA-Z'’.,!?;:\s“”"()\-]/.test(text)) return null;
    const units=text.toLowerCase().replace(/’/g,"'").match(/[a-z]+(?:'[a-z]+)*/g);
    return units && {lang:1,units};
  }

  // Numbers in prose and short initials should not disqualify an entire
  // paragraph. Reject calculations, long codes and substantial mixed speech.
  if (/[^\u3400-\u9fffA-Za-z0-9，。！？；：、…“”‘’（）《》〈〉「」『』【】〔〕—,.!?;:'"()\[\]\s]/u.test(text)
      || /\d[.:,：]\d|[a-zA-Z]\d|\d[a-zA-Z]/.test(text)) return null;
  const units=[], groups=[];
  let foreign=0, chinese=0;
  for (const match of text.matchAll(/[\u3400-\u9fff]|[a-zA-Z]+|[0-9]+/gu)) {
    const token=match[0];
    let sounds=token;
    if (han.test(token)) chinese++;
    else {
      foreign+=token.length;
      if (foreign>16) return null;
      if (/^\d/.test(token)) {
        if (token.length>3 && !(token.length===4 && text[match.index+4]==='年')) return null;
        sounds=numberSounds(token);
      } else {
        if (!/^(?:[a-z]|[A-Z]{1,5})$/.test(token)) return null;
        sounds=Array.from(token.toUpperCase(),c=>letters[c.charCodeAt(0)-65]).join('');
      }
    }
    const start=units.length;
    units.push(...sounds);
    groups.push({text:token,start,end:units.length});
  }
  if (foreign && (chinese<6 || foreign*3>chinese)) return null;
  return {lang:2,units,groups:foreign ? groups : undefined};
}

// Reassemble the original tokens for the strict, ordered timestamp check.
// Retain the time span of a proxy, but never draw a guessed individual letter.
function wordEvents(events,groups) {
  if (!groups) return events;
  return groups.map(g=>({text:g.text,start:events[g.start].start,end:events[g.end-1].end}));
}

module.exports={alignmentWords,wordEvents};
