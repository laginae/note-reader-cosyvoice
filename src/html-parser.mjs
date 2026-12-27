// Named imports let the bundle omit feed processing, queries and serialization.
import { DomHandler, Parser } from 'htmlparser2';

// Bound the source DOM while it is being built, including hidden and skipped subtrees.
class ReaderHtmlHandler extends DomHandler {
  nodes = 1; // document root
  addNode(node) {
    if (++this.nodes > this.maxNodes) throw new Error('HTML contains too many elements.');
    if (this.tagStack.length > 512) throw new Error('HTML nesting exceeds the depth limit.');
    super.addNode(node);
  }
}

export function parseBoundedHtml(source, maxNodes) {
  const handler = new ReaderHtmlHandler();
  handler.maxNodes = maxNodes;
  new Parser(handler, { decodeEntities: true }).end(source);
  return handler.root;
}
