'use strict';
const { timeline, targetAt, progressAt, formatDuration, estimateTextSeconds } = require('./playback-estimate');

function bufferedEnd(session, index, part, ready) {
  if (!session?.chunks?.length || !ready || !Number.isInteger(index)) return 0;
  let end = 0;
  // Stop at the first hole. A request in flight is not playable audio.
  for (let i = index; i < session.chunks.length; i++) {
    const parts = session.audioParts?.[i];
    if (!parts?.length) break;
    const durations = parts.map((text, p) => session.partDurations?.[i + ':' + p]
      || Math.max(.1, estimateTextSeconds(text, session.synthesisSpeeds?.[i] || session.synthesisSpeed)));
    let covered = 0;
    for (let p = 0; p < parts.length; p++) {
      if ((i !== index || p >= part) && !ready(i, p)) {
        return p ? progressAt(session, i, covered / durations.reduce((a,b) => a+b, 0)) : end;
      }
      covered += durations[p];
    }
    end = progressAt(session, i, 1);
  }
  return end;
}

function paintBuffer(track, end) {
  const played = (Number(track.value || 0) / 10).toFixed(2) + '%';
  if (played !== track.cozyPlayed) {
    track.cozyPlayed = played;
    track.style?.setProperty?.('--cozy-played', played);
  }
  const width = Math.max(0, Math.min(100, end * 100)).toFixed(2) + '%';
  if (track.cozyBuffered === width) return;
  track.cozyBuffered = width;
  track.style?.setProperty?.('--cozy-buffered', width);
}

function chapterAt(session, index, fraction) {
  const source = session.markdownSource, range = source?.ranges?.[index];
  if (range && (source.mappingValid || source.partialMapping)) {
    const offset = range.start + (range.end - range.start) * fraction;
    const headings = source.previewHeadings ||= source.blocks.filter(b => b.kind === 'heading' && (source.mappingValid || b.verified));
    const heading = headings.findLast(h => h.start <= offset);
    if (heading) return heading.text.replace(/^\s*#+\s*/, '').trim();
  }
  const page = session.chunkPageNumbers?.[index];
  if (page && session.pdfOutline?.entries) {
    const { entries, pages } = session.pdfOutline;
    const text = pages?.find(p => (p.number || p.pageNumber) === page)?.text;
    const sample = session.chunks[index].trim().slice(0,80);
    const at = text?.indexOf(sample) ?? -1;
    const known = sample.length >= 12 && at >= 0 && text.indexOf(sample,at+1) < 0;
    if (known || !entries.some(e => e.page === page)) {
      return entries.findLast(e=> e.page < page || (e.page === page && e.offset <= at))?.title || '';
    }
  }
  return '';
}

function previewText(session, prefix, ratio, rate, zh) {
  const target = targetAt(prefix, ratio);
  if (!target) return null;
  const {index} = target;
  const fraction = session.segmentOnly ? 0 : target.fraction;
  const time = session.segmentOnly ? prefix[index] : target.time;
  const page = session.chunkPageNumbers?.[index];
  const section = chapterAt(session, index, fraction);
  const label = [formatDuration(time / (rate || 1)), session.segmentOnly ? (zh ? '段首' : 'Segment start') : '',
    page ? (zh ? '第 ' + page + ' 页' : 'Page ' + page) : '',
    section || (zh ? '第 ' + (index+1) + ' 段' : 'Segment ' + (index+1))].filter(Boolean).join(' · ');
  const text = Array.from((session.chunks[index] || '').replace(/\s+/g, ' ').trim());
  let at = Math.max(0, Math.min(text.length - 56, Math.floor(text.length * fraction) - 10));
  const word = c => /[a-z0-9]/i.test(c || '');
  const earliest = Math.max(0,at-12);
  while (at > earliest && word(text[at]) && word(text[at-1])) at--;
  let end = Math.min(text.length, at+56);
  while (end > at+40 && word(text[end]) && word(text[end-1])) end--;
  const excerpt = (at ? '…' : '') + text.slice(at,end).join('').trim() + (end < text.length ? '…' : '');
  return { label, excerpt };
}

function bindScrub(slider, { session, rate, chinese, commit, release, preview }) {
  let editing = false, owner, prefix, value, cancelled = false, tip, tipOwner;
  const hide = () => {
    if (tip) {
      const doc = tip.ownerDocument;
      doc.defaultView?.removeEventListener('blur', hide);
      doc.removeEventListener('visibilitychange', hide);
      doc.removeEventListener('scroll', hide, true);
      tip.remove();
    }
    tip = tipOwner = null;
  };
  function show(position) {
    const source = session(), doc = slider.ownerDocument;
    if (!source || slider.disabled || !doc?.body || (editing && source !== owner)) { hide(); return; }
    const content = previewText(source, prefix || timeline(source), position, rate(), chinese());
    if (!content) return;
    if (!tip) {
      tip = doc.createElement('div'); tip.className = 'cozy-timeline-preview';
      tip.setAttribute('aria-hidden','true');
      tip.append(doc.createElement('strong'),doc.createElement('span'));
      // The sidebar/toolbar are CSS containers and would offset or clip a fixed popup.
      doc.body.append(tip);
      doc.defaultView?.addEventListener('blur', hide);
      doc.addEventListener('visibilitychange', hide);
      doc.addEventListener('scroll', hide, true);
    }
    tipOwner = source;
    tip.firstChild.textContent = content.label; tip.lastChild.textContent = content.excerpt;
    const rect = slider.getBoundingClientRect(), win = doc.defaultView;
    const x = rect.left + position * rect.width;
    const left = Math.max(6, Math.min(x - tip.offsetWidth / 2, win.innerWidth - tip.offsetWidth - 6));
    const top = rect.top - tip.offsetHeight - 10;
    tip.style.left = left + 'px';
    tip.style.top = Math.max(4, Math.min(top > 4 ? top : rect.bottom + 10, win.innerHeight - tip.offsetHeight - 4)) + 'px';
  }
  const begin = () => {
    if (slider.disabled) return;
    editing = true; owner = session(); value = null; cancelled = false;
    prefix = timeline(owner)?.slice();
  };
  const reset = () => { editing = false; owner = prefix = value = null; hide(); };
  slider.addEventListener('pointerdown', event => {
    if (event.button != null && event.button !== 0) return;
    begin();
  });
  slider.addEventListener('pointermove', event => {
    if (editing || event.pointerType === 'touch') return;
    const box = slider.getBoundingClientRect();
    if (box.width > 0) show(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)));
  });
  slider.addEventListener('pointerleave', () => { if (!editing) hide(); });
  slider.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
  slider.addEventListener('input', () => {
    if (slider.disabled || cancelled) return;
    if (!editing) begin();
    value = Number(slider.value) / 1000; preview?.(value); show(value);
  });
  slider.addEventListener('pointerup', () => { if (value === null) { reset(); release(); } });
  slider.addEventListener('keydown', () => { cancelled = false; });
  slider.addEventListener('change', () => {
    const previous = editing ? owner : session(), target = value ?? Number(slider.value) / 1000, snapshot = prefix;
    reset();
    if (!cancelled && !slider.disabled && previous && previous === session()) commit(target, snapshot);
    release();
  });
  for (const event of ['blur', 'pointercancel']) slider.addEventListener(event, () => {
    hide();
    if (editing) { cancelled = true; reset(); release(); }
  });
  const dragging = () => {
    if (editing && (owner !== session() || slider.disabled)) { reset(); cancelled = true; }
    if (tip && (slider.disabled || tipOwner !== session() || !slider.isConnected || !slider.getClientRects().length)) hide();
    return editing;
  };
  dragging.dispose = reset;
  return dragging;
}

module.exports = { bufferedEnd, paintBuffer, previewText, bindScrub };
