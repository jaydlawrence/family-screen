const assert = require('node:assert/strict');
const test = require('node:test');
const { shareActiveSync } = require('../dist/services/shareActiveSync');

test('overlapping callers await the same run and a later call starts a new run', async () => {
  let attempts = 0;
  const { promise: gate, resolve: finish } = Promise.withResolvers();
  const sync = shareActiveSync(async () => {
    attempts++;
    await gate;
  });

  const scheduled = sync();
  await Promise.resolve();
  const manual = sync();

  assert.equal(manual, scheduled);
  assert.equal(attempts, 1);
  finish();
  await Promise.all([scheduled, manual]);
  assert.equal(attempts, 1);

  await sync();
  assert.equal(attempts, 2);
});

test('a rejection reaches every caller and releases the run for retry', async () => {
  let attempts = 0;
  const providerError = new Error('Fixture provider failed');
  const sync = shareActiveSync(async () => {
    attempts++;
    if (attempts === 1) throw providerError;
  });

  const scheduled = sync();
  const manual = sync();
  assert.deepEqual(await Promise.allSettled([scheduled, manual]), [
    { status: 'rejected', reason: providerError },
    { status: 'rejected', reason: providerError },
  ]);

  await sync();
  assert.equal(attempts, 2);
});
