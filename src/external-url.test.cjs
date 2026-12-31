const test = require('node:test');
const assert = require('node:assert/strict');
const { openExternalUrl } = require('./external-url');

test('external links keep isolation and only report missing, failed or throwing open calls', t => {
  const original = global.window, url = 'https://example.invalid/help';
  t.after(() => { if (original === undefined) delete global.window; else global.window = original; });
  delete global.window;
  assert.equal(openExternalUrl(url), false);
  global.window = {};
  assert.equal(openExternalUrl(url), false);
  for (const result of [null, undefined, {}, false]) {
    const calls = [];
    global.window.open = (...args) => { calls.push(args); return result; };
    assert.equal(openExternalUrl(url), result !== false);
    assert.deepEqual(calls, [[url, '_blank', 'noopener,noreferrer']]);
  }
  global.window.open = () => { throw Error('Refused'); };
  assert.equal(openExternalUrl(url), false);
});
