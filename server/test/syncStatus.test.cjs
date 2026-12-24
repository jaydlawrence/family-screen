const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Database = require('better-sqlite3');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-status-'));
const file = path.join(directory, 'fixture.db');
const migrations = path.resolve(__dirname, '../prisma/migrations');
const database = new Database(file);
for (const entry of fs.readdirSync(migrations).filter(name => /^\d/.test(name)).sort()) {
  database.exec(fs.readFileSync(path.join(migrations, entry, 'migration.sql'), 'utf8'));
}
database.close();

process.env.DATABASE_URL = 'file:' + file;
const { prisma } = require('../dist/db');
const { trackSync } = require('../dist/services/syncStatus');
test.after(async () => {
  await prisma.$disconnect();
  fs.rmSync(directory, { recursive: true });
});

const options = {
  provider: 'calendar',
  feedIds: ['fixture-calendar'],
  configured: true,
  staleAfterMs: 60_000,
};
const start = Date.parse('2025-04-03T12:00:00Z');

test('tracks a shared run, keeps successful and failed timestamps, and ages out cached data', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: start });
  let cached = true;
  let fail = false;
  let calls = 0;
  const create = () => trackSync({
    ...options,
    hasCache: async (_ids, scope) => scope === 'within' && cached,
    run: async () => {
      calls++;
      if (fail) throw new Error('synthetic provider credentials');
    },
  });
  const first = create();
  assert.deepEqual(await first.status(), {
    state: 'waiting', stale: true, lastSuccessAt: null, lastFailureAt: null,
  });
  const active = first.sync();
  assert.equal(first.sync(), active);
  await active;
  assert.equal(calls, 1);
  const success = new Date(start).toISOString();
  assert.deepEqual(await first.status(), {
    state: 'ready', stale: false, lastSuccessAt: success, lastFailureAt: null,
  });

  // A new tracker still sees the persisted status.
  const second = create();
  t.mock.timers.setTime(start + 20_000);
  fail = true;
  await assert.rejects(second.sync());
  const failure = new Date(start + 20_000).toISOString();
  assert.deepEqual(await second.status(), {
    state: 'failed', stale: true, lastSuccessAt: success, lastFailureAt: failure,
  });

  t.mock.timers.setTime(start + 21_000);
  fail = false;
  cached = false;
  await second.sync();
  const retry = new Date(start + 21_000).toISOString();
  assert.deepEqual(await second.status(), {
    state: 'empty', stale: false, lastSuccessAt: retry, lastFailureAt: failure,
  });

  cached = true;
  t.mock.timers.setTime(start + 81_000);
  assert.deepEqual(await second.status(), {
    state: 'waiting', stale: true, lastSuccessAt: retry, lastFailureAt: failure,
  });
  const differentFeed = trackSync({
    ...options, feedIds: ['different-feed'], hasCache: async () => false, run: async () => {},
  });
  assert.deepEqual(await differentFeed.status(), {
    state: 'waiting', stale: false, lastSuccessAt: null, lastFailureAt: null,
  });
});

test('unconfigured providers skip provider requests and do not report a refresh', async () => {
  const service = trackSync({
    ...options,
    configured: false,
    hasCache: async () => false,
    run: async () => assert.fail('unconfigured provider should not run'),
  });
  await service.sync();
  assert.deepEqual(await service.status(), {
    state: 'unconfigured', stale: false, lastSuccessAt: null, lastFailureAt: null,
  });
});


test('retained rows are marked stale when their feeds are no longer configured', async () => {
  const hasCache = async (_ids, scope) => scope === 'outside';
  const service = trackSync({ ...options, feedIds: ['new-feed'], hasCache, run: async () => {} });
  await service.sync();
  assert.equal((await service.status()).state, 'empty');
  assert.equal((await service.status()).stale, true);

  const disabled = trackSync({ ...options, configured: false, hasCache, run: async () => {} });
  assert.equal((await disabled.status()).state, 'unconfigured');
  assert.equal((await disabled.status()).stale, true);
});
