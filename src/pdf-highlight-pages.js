'use strict';

const { deflateRawSync, inflateRawSync } = require('node:zlib');
const DEFAULT_PACKED_BYTES = 64 * 1024 * 1024;

// Only current/nearby pages retain PDF.js item graphs. Cold pages are plain
// session snapshots, not PDF handles or a persistent cache of document text.
class PdfHighlightPageStore {
  constructor(limit = 12, maxPackedBytes = DEFAULT_PACKED_BYTES) {
    this.limit = Number.isSafeInteger(limit) && limit >= 2 ? limit : 12;
    this.maxPackedBytes = Number.isSafeInteger(maxPackedBytes) && maxPackedBytes >= 0 ? maxPackedBytes : DEFAULT_PACKED_BYTES;
    this.packedBytes = 0;
    this.active = new Map();
    this.packed = new Map();
  }
  get size() { return this.active.size; }
  has(number) { return this.active.has(number) || this.packed.has(number); }
  protect(number) {
    this.playing = Number.isSafeInteger(number) && number > 0 ? number : undefined;
  }
  oldestUnprotected(map) {
    for (const number of map.keys()) {
      if (number !== this.playing && number !== this.playing + 1) return number;
    }
  }
  get(number) {
    if (this.active.has(number)) {
      const page = this.active.get(number);
      this.active.delete(number);
      this.active.set(number, page);
      return page;
    }
    const bytes = this.packed.get(number);
    if (!bytes) return undefined;
    const page = JSON.parse(inflateRawSync(bytes).toString('utf8'));
    // A one-off read with both slots reserved must not repack the same page.
    if (this.active.size < this.limit || this.oldestUnprotected(this.active) !== undefined) this.set(number, page);
    return page;
  }
  set(number, page) {
    this.delete(number);
    this.active.set(number, page);
    if (this.active.size > this.limit) {
      const oldest = this.oldestUnprotected(this.active);
      this.pack(oldest, this.active.get(oldest));
      this.active.delete(oldest);
    }
    return this;
  }
  pack(number, page) {
    if (!this.maxPackedBytes) return;
    const json = JSON.stringify(page, (_, v) => ArrayBuffer.isView(v) ? Array.from(v) : v);
    const bytes = deflateRawSync(json, { level: 1 });
    if (bytes.byteLength > this.maxPackedBytes) return;
    while (this.packedBytes + bytes.byteLength > this.maxPackedBytes) {
      const oldest = this.oldestUnprotected(this.packed);
      if (oldest === undefined) return;
      this.delete(oldest);
    }
    // Do not retain a whole zlib output slab for each small snapshot.
    this.packed.set(number, Uint8Array.from(bytes));
    this.packedBytes += bytes.byteLength;
  }
  delete(number) {
    if (this.active.delete(number)) return true;
    const bytes = this.packed.get(number);
    if (!bytes) return false;
    this.packedBytes -= bytes.byteLength;
    return this.packed.delete(number);
  }
  clear() {
    this.active.clear();
    this.packed.clear();
    this.packedBytes = 0;
    this.playing = undefined;
  }
}

module.exports = { PdfHighlightPageStore };
