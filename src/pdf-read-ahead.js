'use strict';

// Keep short ranges complete for navigation. For long ranges count the current
// page in the hot highlight window, and check dense documents at page boundaries.
const WINDOW_PAGES = 12;
const PAUSED_PAGES = 5;
const WINDOW_CHUNKS = 32;

function pdfReadAheadFull(session, page, start, end, paused) {
  if (end - start + 1 <= 2 * WINDOW_PAGES) return false;
  // The playback loop advances this cursor *before* waiting for a chunk.
  // No consumer, or no playable chunk yet (including sparse pages): keep going.
  const cursor = session.requestedChunkIndex ?? session.prefetchBaseIndex;
  if (!Number.isInteger(cursor) || cursor < 0 || cursor >= session.chunks.length) return false;
  const origin = session.chunkPageNumbers[cursor];
  return session.chunks.length - cursor >= WINDOW_CHUNKS
    || page - origin >= (paused ? PAUSED_PAGES : WINDOW_PAGES);
}

function waitForPdfProgress(session) {
  return new Promise(resolve => {
    const wake = () => {
      clearTimeout(timer);
      session.wakePdfProducer = null;
      resolve();
    };
    // Recheck missed state changes without granting a page on each timeout.
    const timer = setTimeout(wake, 1000);
    timer.unref?.();
    session.wakePdfProducer = wake;
  });
}

module.exports = { pdfReadAheadFull, waitForPdfProgress };
