'use strict';

const { ReaderMediaSession: Session, seekStep } = require('@laginae/note-reader-core/media-session');

class ReaderMediaSession extends Session {
  constructor(owner, handlers, media, Metadata) {
    try {
      if (media === undefined) media = globalThis.navigator?.mediaSession;
      if (Metadata === undefined) Metadata = globalThis.MediaMetadata;
    } catch { media = null; }
    super(owner, handlers, media, Metadata);
  }
}

module.exports = { ReaderMediaSession, seekStep };
