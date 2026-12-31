const test = require('node:test');
const assert = require('node:assert/strict');
const { savePreferences } = require('../src/preferences-storage');

test('slow checkpoint cannot re-enable a subsequently revoked setting', async () => {
  let complete;
  const writes = [];
  const p = { async saveData(data) {
    if (data.mimoConsent) await new Promise(resolve => { complete = resolve; });
    writes.push(data.mimoConsent);
  } };
  const checkpoint = savePreferences(p, { mimoConsent: true });
  const revoked = savePreferences(p, { mimoConsent: false });
  await Promise.resolve();
  assert.deepEqual(writes, []);
  complete();
  await Promise.all([checkpoint, revoked]);
  assert.deepEqual(writes, [true, false]);
});

test('one failed write does not prevent a later save, but a settings conflict still blocks writes', async () => {
  let count = 0;
  const p = { async saveData() { if (++count === 1) throw Error('Transient'); } };
  const first = savePreferences(p, {});
  const next = savePreferences(p, {});
  await assert.rejects(first, /Transient/);
  await next;
  p.settingsReadBlocked = true;
  await assert.rejects(savePreferences(p, {}));
  assert.equal(count, 2);
});
