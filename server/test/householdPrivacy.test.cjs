const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Database = require('better-sqlite3');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'private-kiosk-'));
const database = path.join(directory, 'fixture.db');
Object.assign(process.env, {
  DATABASE_URL: 'file:' + database,
  TRELLO_BOARD_TODO_ID: 'active',
  TRELLO_BOARD_SHOPPING_LIST_ID: 'shopping',
  TRELLO_BOARD_CHORES_ID: '',
  TRELLO_BOARD_HOMESCHOOL_ID: '',
  TRELLO_API_KEY: 'fixture-key',
  TRELLO_API_TOKEN: 'fixture-token',
});
const db = new Database(database);
const migrations = path.resolve(__dirname, '../prisma/migrations');
for (const entry of fs.readdirSync(migrations, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
  if (entry.isDirectory()) db.exec(fs.readFileSync(path.join(migrations, entry.name, 'migration.sql'), 'utf8'));
}
db.close();
const { prisma } = require('../dist/db');
const { systemRouter } = require('../dist/routes/system');
const { kanbanRouter } = require('../dist/routes/kanban');

test.after(async () => {
  await prisma.$disconnect();
  fs.rmSync(directory, { recursive: true });
});

async function request(router, method, route, params = {}, body = {}) {
  const handler = router.stack.find(layer => layer.route?.path === route && layer.route.methods[method]);
  const response = {
    status: 200,
    sendStatus(code) { this.status = code; },
    json(data) { this.data = data; },
  };
  await handler.route.stack[0].handle({ params, body }, response);
  return response;
}

test('the header returns only its configured label or the neutral default', async () => {
  for (const [setting, displayName] of [[' Sky Family ', 'Sky Family'], ['  ', 'Our Family']]) {
    process.env.FAMILY_DISPLAY_NAME = setting;
    const result = await request(systemRouter, 'get', '/display-name');
    assert.deepEqual(result.data, { displayName });
  }
});

test('retired boards and cross-board moves preserve the cache and make no provider requests', async t => {
  let owner = 'retired';
  const provider = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method) return Response.json({});
    return Response.json({ id: new URL(url).pathname.split('/').at(-1), idBoard: owner, closed: false });
  });
  for (const boardId of ['active', 'retired', 'shopping']) {
    await prisma.listColumn.create({ data: {
      boardId, id: boardId + '-list', title: 'List', order: 0,
      tasks: { create: [{ id: boardId + '-task', content: 'Example', order: 0 }] },
    } });
  }
  for (const [method, route, params, body] of [
    ['get', '/:boardId', { boardId: 'retired' }],
    ['get', '/urgent/:boardId', { boardId: 'retired' }],
    ['post', '/column', {}, { boardId: 'retired', title: 'Example' }],
    ['post', '/card', {}, { columnId: 'retired-list', content: 'Example' }],
    ['put', '/card/:id/complete', { id: 'retired-task' }, { completed: true }],
    ['delete', '/card/:id', { id: 'retired-task' }],
    ['delete', '/column/:id', { id: 'retired-list' }],
    ['put', '/move', {}, { taskId: 'active-task', destinationColumnId: 'shopping-list', newOrder: 0 }],
  ]) {
    assert.equal((await request(kanbanRouter, method, route, params, body)).status, 404);
  }
  assert.equal(provider.mock.callCount(), 0);
  assert.equal(await prisma.task.count(), 3);
  const active = await request(kanbanRouter, 'get', '/:boardId', { boardId: 'active' });
  assert.equal(active.data[0].tasks[0].id, 'active-task');
  for (const [route, id] of [['/card/:id', 'active-task'], ['/column/:id', 'active-list']]) {
    assert.equal((await request(kanbanRouter, 'delete', route, { id })).status, 404);
  }
  assert.equal(provider.mock.callCount(), 2);
  assert.ok(provider.mock.calls.every(call => !call.arguments[1].method));
  assert.equal(await prisma.task.count(), 3);
  owner = 'active';
  const updated = await request(kanbanRouter, 'put', '/card/:id/complete', { id: 'active-task' }, { completed: true });
  assert.equal(updated.data.completed, true);
  assert.equal(provider.mock.callCount(), 4);
  assert.equal(provider.mock.calls.at(-1).arguments[1].method, 'PUT');
});
