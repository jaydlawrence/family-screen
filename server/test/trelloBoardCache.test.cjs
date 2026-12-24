const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Database = require('better-sqlite3');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'trello-board-cache-'));
const database = path.join(directory, 'fixture.db');
const settings = {
  DATABASE_URL: 'file:' + database,
  TRELLO_API_KEY: 'fixture-key',
  TRELLO_API_TOKEN: 'fixture-token',
  TRELLO_BOARD_SHOPPING_LIST_ID: 'a',
  TRELLO_BOARD_TODO_ID: 'b',
  TRELLO_BOARD_HOMESCHOOL_ID: 'c',
  TRELLO_BOARD_CHORES_ID: '',
  TRELLO_CHORE_ROTATION_ENABLED: 'false',
};
const previousEnvironment = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
Object.assign(process.env, settings);

const db = new Database(database);
const migrations = path.resolve(__dirname, '../prisma/migrations');
for (const entry of fs.readdirSync(migrations, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
  db.exec(fs.readFileSync(path.join(migrations, entry.name, 'migration.sql'), 'utf8'));
}
db.close();

const { prisma } = require('../dist/db');
const { syncTrello } = require('../dist/services/trelloSync');

test.beforeEach(async () => {
  await prisma.listColumn.deleteMany();
  for (const id of ['a', 'b', 'c', 'other']) {
    await prisma.listColumn.create({ data: {
      id: id + '-list', boardId: id, order: 1, title: 'Cached ' + id, color: 'mint',
      tasks: { create: [
        { id: id + '-card', content: 'Cached card ' + id, order: 1, completed: true },
        { id: id + '-stale', content: 'Stale card ' + id, order: 2 },
      ] },
    } });
  }
});
test.after(async () => {
  await prisma.$disconnect();
  fs.rmSync(directory, { recursive: true });
  for (const [key, value] of Object.entries(previousEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const list = id => ({ id: id + '-list', name: 'Remote ' + id, pos: 1, closed: false });
const card = id => ({
  id: id + '-card', name: 'Remote card ' + id, pos: 1, closed: false,
  idList: id + '-list', dueComplete: false, idMembers: ['member'],
});
const boardCache = boardId => prisma.listColumn.findMany({
  where: { boardId }, orderBy: { id: 'asc' }, include: { tasks: { orderBy: { id: 'asc' } } },
});

function mockBoards(t, overrides = {}) {
  return t.mock.method(globalThis, 'fetch', async (url, options) => {
    const request = new URL(url);
    assert.equal(request.hostname, 'api.trello.com');
    assert.equal(options?.method, undefined);
    const [, version, resource, board, type] = request.pathname.split('/');
    assert.equal(version, '1');
    if (resource === 'lists') {
      const detail = overrides.direct?.[board];
      assert.ok(detail, 'Unexpected direct list lookup');
      return detail();
    }
    assert.equal(resource, 'boards');
    assert.ok(['a', 'b', 'c'].includes(board));
    assert.equal(request.searchParams.get('filter'), type === 'lists' ? 'all' : 'visible');
    if (type === 'cards') assert.equal(request.searchParams.get('limit'), '1000');
    const override = overrides[board]?.[type];
    return override ? override() : Response.json(type === 'lists' ? [list(board)] : [card(board)]);
  });
}

const failedReadCases = [
  ['rejected lists', { lists: () => new Response(null, { status: 503 }) }],
  ['rejected cards', { cards: () => new Response(null, { status: 404 }) }],
  ['failed request', { cards: () => { throw new Error('Fixture connection closed'); } }],
  ['malformed JSON', { cards: () => new Response('[') }],
  ['unexpected collection', { lists: () => Response.json({ lists: [] }) }],
  ['card with a missing list', { cards: () => Response.json([{ ...card('a'), idList: 'missing' }]) }],
  ['duplicate card identifiers', { cards: () => Response.json([card('a'), card('a')]) }],
  ['partial response', { cards: () => Response.json([], { status: 206 }) }],
  ['next page signaled', { cards: () => Response.json([], { headers: { link: '<https://api.trello.com/next>; rel="next"' } }) }],
  ['response at the collection cap', { cards: () => Response.json(
    Array.from({ length: 1000 }, (_, id) => ({ ...card('a'), id: 'fixture-card-' + id })),
  ) }],
];

for (const [label, response] of failedReadCases) {
  test('preserves the affected board after ' + label + ' while healthy boards refresh', async t => {
    const cachedA = await boardCache('a');
    const unmanaged = await boardCache('other');
    mockBoards(t, { a: response });
    await assert.rejects(syncTrello, /incomplete/);
    assert.deepEqual(await boardCache('a'), cachedA);
    assert.deepEqual(await boardCache('other'), unmanaged);

    const [updated] = await boardCache('b');
    assert.equal(updated.title, 'Remote b');
    assert.equal(updated.color, 'mint');
    assert.deepEqual(updated.tasks.map(task => task.id), ['b-card']);
    assert.equal(updated.tasks[0].completed, false);
    assert.equal(updated.tasks[0].assignee, 'member');
  });
}

test('complete empty and archived boards remove stale rows only from those boards', async t => {
  mockBoards(t, {
    a: { lists: () => Response.json([]), cards: () => Response.json([]) },
    b: { lists: () => Response.json([{ ...list('b'), closed: true }]), cards: () => Response.json([]) },
    direct: { 'a-list': () => Response.json({ id: 'a-list', idBoard: 'a', closed: true }) },
  });
  await syncTrello();
  assert.deepEqual(await boardCache('a'), []);
  assert.deepEqual(await boardCache('b'), []);
  assert.equal((await boardCache('c'))[0].tasks.length, 1);
  assert.equal((await boardCache('other'))[0].tasks.length, 2);
});

test('a moved list and card survive cleanup when both boards can refresh', async t => {
  mockBoards(t, {
    a: { lists: () => Response.json([]), cards: () => Response.json([]) },
    b: {
      lists: () => Response.json([list('b'), list('a')]),
      cards: () => Response.json([card('b'), { ...card('a'), idList: 'b-list' }]),
    },
  });
  await syncTrello();
  assert.deepEqual(await boardCache('a'), []);
  const [movedList, destination] = await boardCache('b');
  assert.equal(movedList.id, 'a-list');
  assert.equal(movedList.color, 'mint');
  assert.deepEqual(movedList.tasks, []);
  assert.deepEqual(destination.tasks.map(task => task.id), ['a-card', 'b-card']);
});

test('a move involving an unavailable owner waits until both boards refresh', async t => {
  let sourceAvailable = false;
  mockBoards(t, {
    a: {
      lists: () => sourceAvailable ? Response.json([]) : new Response(null, { status: 503 }),
      cards: () => Response.json([]),
    },
    b: {
      lists: () => Response.json([list('b'), list('a')]),
      cards: () => Response.json([card('b'), card('a')]),
    },
  });
  const priorA = await boardCache('a');
  const priorB = await boardCache('b');
  await assert.rejects(syncTrello, /incomplete/);
  assert.deepEqual(await boardCache('a'), priorA);
  assert.deepEqual(await boardCache('b'), priorB);
  assert.equal((await boardCache('c'))[0].title, 'Remote c');

  sourceAvailable = true;
  await syncTrello();
  assert.deepEqual(await boardCache('a'), []);
  const [moved] = await boardCache('b');
  assert.equal(moved.id, 'a-list');
  assert.equal(moved.color, 'mint');
  assert.equal(moved.tasks[0].id, 'a-card');
});

test('conflicting snapshots leave both affected boards intact', async t => {
  mockBoards(t, {
    b: { lists: () => Response.json([list('a')]), cards: () => Response.json([card('a')]) },
  });
  const priorA = await boardCache('a');
  const priorB = await boardCache('b');
  await assert.rejects(syncTrello, /incomplete/);
  assert.deepEqual(await boardCache('a'), priorA);
  assert.deepEqual(await boardCache('b'), priorB);
  assert.equal((await boardCache('c'))[0].title, 'Remote c');
});

test('a cache write failure rolls back snapshot updates and cleanup', async t => {
  mockBoards(t);
  const prior = await Promise.all(['a', 'b', 'c'].map(boardCache));
  const connection = new Database(database);
  connection.exec(`CREATE TRIGGER reject_cache_update BEFORE UPDATE ON Task
    WHEN NEW.id = 'b-card' BEGIN SELECT RAISE(ABORT, 'Fixture cache write failed'); END`);
  try {
    await assert.rejects(syncTrello);
    assert.deepEqual(await Promise.all(['a', 'b', 'c'].map(boardCache)), prior);
  } finally {
    connection.exec('DROP TRIGGER reject_cache_update');
    connection.close();
  }
  await syncTrello();
  assert.equal((await boardCache('b'))[0].title, 'Remote b');
});

test('large complete snapshots and stale caches stay within SQLite parameter limits', async t => {
  await prisma.task.createMany({ data: Array.from({ length: 1001 }, (_, id) => ({
    id: 'old-card-' + id, columnId: 'a-list', content: 'Old fixture card', order: id,
  })) });
  mockBoards(t, { a: { cards: () => Response.json(
    Array.from({ length: 999 }, (_, id) => ({ ...card('a'), id: 'fixture-card-' + id })),
  ) } });
  await syncTrello();
  const [cached] = await boardCache('a');
  assert.equal(cached.tasks.length, 999);
  assert.ok(cached.tasks.every(task => task.id.startsWith('fixture-card-')));
});

for (const destinationAvailable of [false, true]) {
  test('a list missed during a move keeps its color and cards until the destination refreshes (' + (
    destinationAvailable ? 'both snapshots responded' : 'destination read failed'
  ) + ')', async t => {
    let consistent = false;
    mockBoards(t, {
      a: {
        lists: () => {
          if (!consistent && !destinationAvailable) return new Response(null, { status: 503 });
          return Response.json(consistent ? [list('a'), list('b')] : [list('a')]);
        },
        cards: () => Response.json(consistent ? [card('a'), card('b')] : [card('a')]),
      },
      b: { lists: () => Response.json([]), cards: () => Response.json([]) },
      direct: { 'b-list': () => Response.json({ id: 'b-list', idBoard: 'a', closed: false }) },
    });
    const [priorA, priorB] = await Promise.all([boardCache('a'), boardCache('b')]);
    await assert.rejects(syncTrello, /incomplete/);
    assert.deepEqual(await boardCache('a'), priorA);
    assert.deepEqual(await boardCache('b'), priorB);
    assert.equal((await boardCache('c'))[0].title, 'Remote c');

    consistent = true;
    await syncTrello();
    const moved = (await boardCache('a')).find(item => item.id === 'b-list');
    assert.equal(moved.color, 'mint');
    assert.deepEqual(moved.tasks.map(item => item.id), ['b-card']);
    assert.deepEqual(await boardCache('b'), []);
  });
}

test('a confirmed move off the kiosk preserves the list and tasks under their new owner', async t => {
  const [prior] = await boardCache('a');
  mockBoards(t, {
    a: { lists: () => Response.json([]), cards: () => Response.json([]) },
    direct: { 'a-list': () => Response.json({ id: 'a-list', idBoard: 'outside', closed: false }) },
  });
  await syncTrello();
  assert.deepEqual(await boardCache('a'), []);
  assert.deepEqual(await boardCache('outside'), [{ ...prior, boardId: 'outside' }]);
  await syncTrello();
  assert.deepEqual(await boardCache('outside'), [{ ...prior, boardId: 'outside' }]);
});

test('an inaccessible omitted list does not block other lists on its board', async t => {
  const [prior] = await boardCache('a');
  let title = 'Current list';
  mockBoards(t, {
    a: {
      lists: () => Response.json([{ ...list('a'), id: 'current-list', name: title }]),
      cards: () => Response.json([{ ...card('a'), id: 'current-card', idList: 'current-list' }]),
    },
    direct: { 'a-list': () => new Response(null, { status: 404 }) },
  });
  await assert.rejects(syncTrello, /incomplete/);
  const [retained, current] = await boardCache('a');
  assert.deepEqual(retained, prior);
  assert.deepEqual(current.tasks.map(task => task.id), ['current-card']);
  assert.equal((await boardCache('b'))[0].title, 'Remote b');

  title = 'Updated again';
  await assert.rejects(syncTrello, /incomplete/);
  const [stillRetained, updated] = await boardCache('a');
  assert.deepEqual(stillRetained, prior);
  assert.equal(updated.title, title);
});

test('a completed local edit, add or delete during fetch survives the older snapshot', async t => {
  mockBoards(t, {
    b: { lists: async () => {
      await prisma.task.update({ where: { id: 'a-card' }, data: { content: 'Newly edited' } });
      await prisma.task.create({ data: { id: 'a-new', content: 'Newly created', order: 5, columnId: 'a-list' } });
      await prisma.task.delete({ where: { id: 'a-stale' } });
      return Response.json([list('b')]);
    } },
  });
  await assert.rejects(syncTrello, /incomplete/);
  const [cached] = await boardCache('a');
  assert.deepEqual(cached.tasks.map(task => task.content), ['Newly edited', 'Newly created']);
  assert.equal((await boardCache('b'))[0].title, 'Remote b');
});
