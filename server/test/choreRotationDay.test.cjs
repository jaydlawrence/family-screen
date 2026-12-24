const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Database = require('better-sqlite3');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'chore-rotation-day-'));
const database = path.join(directory, 'fixture.db');
const settings = {
  CHORE_ROTATION_JSON: JSON.stringify({
    'Fixture chore': {
      Sunday: 'Fixture Sunday', Monday: 'Fixture Monday', Tuesday: 'Fixture Monday',
      Wednesday: 'Fixture Monday', Thursday: 'Fixture Monday', Friday: 'Fixture Monday', Saturday: 'Fixture Monday',
    },
  }),
  DATABASE_URL: 'file:' + database,
  TRELLO_API_KEY: 'fixture-key',
  TRELLO_API_TOKEN: 'fixture-token',
  TRELLO_BOARD_CHORES_ID: 'fixture-board',
  TRELLO_CHORE_ROTATION_ENABLED: 'true',
};
const previousEnvironment = Object.fromEntries(
  [...Object.keys(settings), 'TZ'].map(key => [key, process.env[key]]),
);
Object.assign(process.env, settings);

const db = new Database(database);
db.exec('CREATE TABLE "SystemConfig" ("key" TEXT NOT NULL PRIMARY KEY, "value" TEXT NOT NULL)');
db.close();

const { prisma } = require('../dist/db');
const { rotateChoresIfNeeded } = require('../dist/services/choreService');

const localKey = 'lastChoreRotationLocalDate';
const legacyKey = 'lastChoreRotationDate';
const attemptKey = 'lastChoreRotationAttemptDate';
const planKey = 'choreRotationPlan';
test.beforeEach(async () => {
  process.env.CHORE_ROTATION_JSON = settings.CHORE_ROTATION_JSON;
  process.env.TRELLO_BOARD_CHORES_ID = settings.TRELLO_BOARD_CHORES_ID;
  await prisma.systemConfig.deleteMany();
});

test.after(async () => {
  await prisma.$disconnect();
  fs.rmSync(directory, { recursive: true });
  for (const [key, value] of Object.entries(previousEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function rotationDate() {
  const record = await prisma.systemConfig.findUnique({ where: { key: localKey } });
  return record?.value;
}

function mockRotation(t, now, { timeZone = 'America/Denver', onReadCards, onReadMissingCard, onWrite } = {}) {
  process.env.TZ = timeZone;
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) });

  const createdIn = [];
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    assert.equal(url.hostname, 'api.trello.com');
    if (url.pathname === '/1/boards/fixture-board/cards') {
      return onReadCards?.() ?? Response.json([]);
    }
    if (url.pathname === '/1/boards/fixture-board/lists') {
      return Response.json([
        { id: 'sunday-list', name: 'Fixture Sunday' },
        { id: 'monday-list', name: 'Fixture Monday' },
      ]);
    }
    if (!options?.method && url.pathname.startsWith('/1/cards/')) {
      assert.ok(onReadMissingCard, 'Unexpected direct card verification');
      return onReadMissingCard(url.pathname.split('/').at(-1));
    }
    const writeResponse = onWrite?.(url, options?.method);
    if (writeResponse) return writeResponse;
    assert.equal(url.pathname, '/1/cards');
    assert.equal(options?.method, 'POST');
    createdIn.push(url.searchParams.get('idList'));
    return Response.json({});
  });

  return { createdIn, fetchMock };
}

test('one rotation across the fall-back hour and UTC midnight, then a new local day', async t => {
  const { createdIn } = mockRotation(t, '2024-11-03T07:15:00Z');
  await rotateChoresIfNeeded();
  assert.equal(await rotationDate(), '2024-11-03');
  assert.deepEqual(createdIn, ['sunday-list']);

  t.mock.timers.setTime(Date.parse('2024-11-03T08:15:00Z'));
  await rotateChoresIfNeeded();
  t.mock.timers.setTime(Date.parse('2024-11-04T00:15:00Z'));
  await rotateChoresIfNeeded();
  assert.deepEqual(createdIn, ['sunday-list']);

  t.mock.timers.setTime(Date.parse('2024-11-04T07:00:00Z'));
  await rotateChoresIfNeeded();
  assert.equal(await rotationDate(), '2024-11-04');
  assert.deepEqual(createdIn, ['sunday-list', 'monday-list']);
});

test('a rotation crossing local midnight keeps the day and weekday from its start', async t => {
  const { createdIn } = mockRotation(t, '2024-11-04T06:59:00Z', {
    onReadCards: () => t.mock.timers.setTime(Date.parse('2024-11-04T07:01:00Z')),
  });
  await rotateChoresIfNeeded();
  assert.equal(await rotationDate(), '2024-11-03');
  assert.deepEqual(createdIn, ['sunday-list']);

  await rotateChoresIfNeeded();
  assert.equal(await rotationDate(), '2024-11-04');
  assert.deepEqual(createdIn, ['sunday-list', 'monday-list']);
});

test('an overlapping legacy UTC record skips only the first local day', async t => {
  const { createdIn, fetchMock } = mockRotation(t, '2024-11-04T00:15:00Z');
  await prisma.systemConfig.create({ data: { key: legacyKey, value: '2024-11-04' } });

  await rotateChoresIfNeeded();
  assert.equal(fetchMock.mock.callCount(), 0);
  assert.equal(await rotationDate(), '2024-11-03');

  t.mock.timers.setTime(Date.parse('2024-11-04T07:00:00Z'));
  await rotateChoresIfNeeded();
  assert.equal(await rotationDate(), '2024-11-04');
  assert.deepEqual(createdIn, ['monday-list']);
});

test('a UTC record from the prior calendar date can overlap a local day east of UTC', async t => {
  const { fetchMock } = mockRotation(t, '2024-11-03T15:15:00Z', { timeZone: 'Asia/Tokyo' });
  await prisma.systemConfig.create({ data: { key: legacyKey, value: '2024-11-03' } });

  await rotateChoresIfNeeded();
  assert.equal(fetchMock.mock.callCount(), 0);
  assert.equal(await rotationDate(), '2024-11-04');
});

test('a failed board read keeps the local day eligible for a retry', async t => {
  let failRead = true;
  const { createdIn } = mockRotation(t, '2024-11-04T07:00:00Z', {
    onReadCards: () => failRead ? new Response(null, { status: 503 }) : Response.json([]),
  });
  await prisma.systemConfig.create({ data: { key: legacyKey, value: '2024-11-01' } });

  assert.equal(await rotateChoresIfNeeded(), false);
  assert.equal(await rotationDate(), undefined);
  assert.deepEqual(createdIn, []);

  failRead = false;
  assert.equal(await rotateChoresIfNeeded(), true);
  assert.equal(await rotationDate(), '2024-11-04');
  assert.deepEqual(createdIn, ['monday-list']);
});

test('an unusable snapshot fails before claiming a write attempt', async t => {
  const { createdIn } = mockRotation(t, '2024-11-04T07:00:00Z', {
    onReadCards: () => Response.json({}),
  });
  assert.equal(await rotateChoresIfNeeded(), false);
  assert.equal(await rotationDate(), undefined);
  assert.equal(await prisma.systemConfig.findUnique({ where: { key: attemptKey } }), null);
  assert.deepEqual(createdIn, []);
});

for (const failedMethod of ['DELETE', 'PUT', 'POST']) {
  test(`a failed ${failedMethod} stops rotation and its same-day replay`, async t => {
    const writes = [];
    let failWrite = true;
    const { fetchMock } = mockRotation(t, '2024-11-03T07:15:00Z', {
      onReadCards: () => Response.json([
        { id: 'old', name: '[Rotating] Old chore', idList: 'sunday-list' },
        { id: 'regular', name: 'Regular chore', idList: 'sunday-list', dueComplete: true },
      ]),
      onWrite: (_, method) => {
        writes.push(method);
        // A network rejection during creation leaves the upstream outcome unknown.
        if (failWrite && method === failedMethod) {
          if (method === 'POST') throw new Error('Fixture network failure');
          return new Response(null, { status: 503 });
        }
        return new Response(null, { status: 204 });
      },
    });

    assert.equal(await rotateChoresIfNeeded(), false);
    const expectedWrites = ['DELETE', 'PUT', 'POST'];
    assert.deepEqual(writes, expectedWrites.slice(0, expectedWrites.indexOf(failedMethod) + 1));
    assert.equal(await rotationDate(), undefined);
    const attempt = await prisma.systemConfig.findUnique({ where: { key: attemptKey } });
    assert.equal(attempt?.value, '2024-11-03');

    const countBeforeRetry = fetchMock.mock.callCount();
    await prisma.$disconnect();
    assert.equal(await rotateChoresIfNeeded(), false);
    assert.equal(fetchMock.mock.callCount(), countBeforeRetry + 2);
    assert.deepEqual(writes, expectedWrites.slice(0, expectedWrites.indexOf(failedMethod) + 1));
    assert.equal(await rotationDate(), undefined);

    failWrite = false;
    writes.length = 0;
    t.mock.timers.setTime(Date.parse('2024-11-04T07:00:00Z'));
    assert.equal(await rotateChoresIfNeeded(), true);
    assert.deepEqual(writes, expectedWrites);
    assert.equal(await rotationDate(), '2024-11-04');
  });
}

test('a rate-limited create resumes from its saved step after reconnecting', async t => {
  const actions = [];
  const markers = [];
  let limited = true;
  mockRotation(t, '2024-11-04T07:00:00Z', {
    onReadCards: () => Response.json([
      { id: 'old', name: '[Rotating] Old chore', idList: 'monday-list' },
      { id: 'regular', name: 'Regular chore', idList: 'monday-list', dueComplete: true },
    ]),
    onWrite: (url, method) => {
      actions.push(method);
      if (method === 'POST') {
        markers.push(url.searchParams.get('desc'));
        if (limited) return new Response(null, { status: 429 });
      }
      return new Response(null, { status: 204 });
    },
  });
  assert.equal(await rotateChoresIfNeeded(), false);
  assert.equal(await rotationDate(), undefined);

  limited = false;
  await prisma.$disconnect();
  assert.equal(await rotateChoresIfNeeded(), true);
  assert.deepEqual(actions, ['DELETE', 'PUT', 'POST', 'POST']);
  assert.match(markers[0], /^Family screen rotation reference: /);
  assert.equal(markers[0], markers[1]);
  assert.equal(await rotationDate(), '2024-11-04');
  assert.equal(await prisma.systemConfig.findUnique({ where: { key: planKey } }), null);
});

test('a lost create response only resumes when its marker becomes visible', async t => {
  let created;
  let visible = false;
  let creates = 0;
  mockRotation(t, '2024-11-04T07:00:00Z', {
    onReadCards: () => Response.json(visible ? [created] : []),
    onWrite: (url, method) => {
      assert.equal(method, 'POST');
      creates++;
      created = {
        id: 'written', name: 'Renamed by a household member', idList: 'sunday-list',
        desc: 'Household note\n' + url.searchParams.get('desc'), dueComplete: true,
      };
      throw new Error('Fixture connection closed after the write');
    },
  });
  assert.equal(await rotateChoresIfNeeded(), false);
  await prisma.$disconnect();

  assert.equal(await rotateChoresIfNeeded(), false);
  assert.equal(await rotationDate(), undefined);
  visible = true;
  assert.equal(await rotateChoresIfNeeded(), true);
  assert.equal(creates, 1);
  assert.equal(created.dueComplete, true);
  assert.equal(await rotationDate(), '2024-11-04');
});

test('an uncertain reset preserves a chore checked again after the write', async t => {
  const card = { id: 'regular', name: 'Regular chore', idList: 'monday-list', dueComplete: true };
  let omitted = false;
  const writes = [];
  mockRotation(t, '2024-11-04T07:00:00Z', {
    onReadCards: () => Response.json(omitted ? [] : [card]),
    onReadMissingCard: () => Response.json(card),
    onWrite: (_, method) => {
      writes.push(method);
      if (method === 'PUT') {
        card.dueComplete = false;
        throw new Error('Fixture connection closed after reset');
      }
      return new Response(null, { status: 204 });
    },
  });
  assert.equal(await rotateChoresIfNeeded(), false);
  card.dueComplete = true;
  omitted = true;
  await prisma.$disconnect();

  assert.equal(await rotateChoresIfNeeded(), false);
  assert.deepEqual(writes, ['PUT']);
  assert.equal(card.dueComplete, true);
  assert.equal(await rotationDate(), undefined);

  card.dueComplete = false;
  assert.equal(await rotateChoresIfNeeded(), true);
  assert.deepEqual(writes, ['PUT', 'POST']);
});

test('a legacy same-day attempt without a plan stays on hold', async t => {
  const { fetchMock } = mockRotation(t, '2024-11-04T07:00:00Z');
  await prisma.systemConfig.create({ data: { key: attemptKey, value: '2024-11-04' } });
  assert.equal(await rotateChoresIfNeeded(), false);
  assert.equal(fetchMock.mock.callCount(), 0);
  assert.equal(await rotationDate(), undefined);
});

test('a lost delete response reconciles against the board without deleting a later edit', async t => {
  const regular = {
    id: 'regular', name: 'Regular chore', idList: 'monday-list',
    dueComplete: true, dateLastActivity: '2024-11-03T23:00:00Z',
  };
  let deleted = false;
  const writes = [];
  mockRotation(t, '2024-11-04T07:00:00Z', {
    onReadCards: () => Response.json(deleted ? [regular] : [
      { id: 'old', name: '[Rotating] Old chore', idList: 'monday-list' }, regular,
    ]),
    onReadMissingCard: id => {
      assert.equal(id, 'old');
      assert.ok(deleted);
      return new Response(null, { status: 404 });
    },
    onWrite: (_, method) => {
      writes.push(method);
      if (method === 'DELETE') {
        deleted = true;
        throw new Error('Fixture connection closed after deletion');
      }
      return new Response(null, { status: 204 });
    },
  });
  assert.equal(await rotateChoresIfNeeded(), false);
  regular.dateLastActivity = '2024-11-04T07:01:00Z';
  await prisma.$disconnect();
  assert.equal(await rotateChoresIfNeeded(), true);
  assert.deepEqual(writes, ['DELETE', 'POST']);
  assert.equal(regular.dueComplete, true);
});

test('a saved same-day plan cannot write to a different configured board', async t => {
  const { fetchMock } = mockRotation(t, '2024-11-04T07:00:00Z', {
    onWrite: () => new Response(null, { status: 429 }),
  });
  assert.equal(await rotateChoresIfNeeded(), false);
  const previousCalls = fetchMock.mock.callCount();

  process.env.TRELLO_BOARD_CHORES_ID = 'other-board';
  assert.equal(await rotateChoresIfNeeded(), false);
  assert.equal(fetchMock.mock.callCount(), previousCalls);
  assert.equal(await rotationDate(), undefined);
});

test('an omitted delete target must also be absent on a direct Trello read', async t => {
  const card = { id: 'old', name: '[Rotating] Old chore', idList: 'monday-list' };
  let omitted = false;
  let removed = false;
  const writes = [];
  mockRotation(t, '2024-11-04T07:00:00Z', {
    onReadCards: () => Response.json(omitted ? [] : [card]),
    onReadMissingCard: id => {
      assert.equal(id, card.id);
      return removed ? new Response(null, { status: 404 }) : Response.json(card);
    },
    onWrite: (_, method) => {
      writes.push(method);
      return new Response(null, { status: method === 'DELETE' ? 503 : 204 });
    },
  });
  assert.equal(await rotateChoresIfNeeded(), false);
  omitted = true;
  assert.equal(await rotateChoresIfNeeded(), false);
  assert.deepEqual(writes, ['DELETE']);

  removed = true;
  assert.equal(await rotateChoresIfNeeded(), true);
  assert.deepEqual(writes, ['DELETE', 'POST']);
});

test('a rate-limited reset without a revision is never resent after interruption', async t => {
  const card = { id: 'regular', name: 'Regular chore', idList: 'monday-list', dueComplete: true };
  const writes = [];
  mockRotation(t, '2024-11-04T07:00:00Z', {
    onReadCards: () => Response.json([card]),
    onWrite: (_, method) => {
      writes.push(method);
      return new Response(null, { status: 429 });
    },
  });
  assert.equal(await rotateChoresIfNeeded(), false);

  await prisma.$disconnect();
  assert.equal(await rotateChoresIfNeeded(), false);
  assert.deepEqual(writes, ['PUT']);
  assert.equal(card.dueComplete, true);
});

test('the saved plan and legacy hold are committed together before first write', async t => {
  const { createdIn } = mockRotation(t, '2024-11-04T07:00:00Z');
  const databaseConnection = new Database(database);
  databaseConnection.exec(`CREATE TRIGGER reject_hold BEFORE INSERT ON SystemConfig
    WHEN NEW.key = '${attemptKey}' BEGIN SELECT RAISE(ABORT, 'Fixture hold rejected'); END`);
  try {
    assert.equal(await rotateChoresIfNeeded(), false);
    assert.equal(await prisma.systemConfig.findUnique({ where: { key: planKey } }), null);
    assert.equal(await prisma.systemConfig.findUnique({ where: { key: attemptKey } }), null);
    assert.deepEqual(createdIn, []);
  } finally {
    databaseConnection.exec('DROP TRIGGER reject_hold');
    databaseConnection.close();
  }
});

test('a rate-limited delete can retry when the original card revision is still visible', async t => {
  const original = {
    id: 'old', name: '[Rotating] Old chore', idList: 'monday-list',
    dateLastActivity: '2024-11-03T23:00:00Z',
  };
  let limited = true;
  const writes = [];
  mockRotation(t, '2024-11-04T07:00:00Z', {
    onReadCards: () => Response.json([original]),
    onWrite: (_, method) => {
      writes.push(method);
      return new Response(null, { status: limited ? 429 : 204 });
    },
  });
  assert.equal(await rotateChoresIfNeeded(), false);
  limited = false;
  await prisma.$disconnect();
  assert.equal(await rotateChoresIfNeeded(), true);
  assert.deepEqual(writes, ['DELETE', 'DELETE', 'POST']);
});

test('an absent, invalid or unmatched schedule never resets or deletes cards', async t => {
  const { fetchMock } = mockRotation(t, '2024-11-04T07:00:00Z', {
    onReadCards: () => Response.json([{ id: 'existing', name: '🔄 Fixture chore', idList: 'sunday-list' }]),
  });
  for (const schedule of ['', '{', '{}', '{"Chore":{"Monday":"Fixture Monday"}}',
    settings.CHORE_ROTATION_JSON.replaceAll('Fixture Monday', 'Unknown')]) {
    process.env.CHORE_ROTATION_JSON = schedule;
    assert.equal(await rotateChoresIfNeeded(), false);
    assert.equal(await prisma.systemConfig.count(), 0);
  }
  assert.ok(fetchMock.mock.calls.every(call => !call.arguments[1]?.method));
});
