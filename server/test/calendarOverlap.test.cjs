const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Database = require('better-sqlite3');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'calendar-overlap-'));
const database = path.join(directory, 'fixture.db');
const settings = {
  TZ: 'America/Denver',
  DATABASE_URL: 'file:' + database,
  GOOGLE_CALENDAR_IDS: ' fixture-calendar , alpha@example.test, beta@example.test, ,fixture-calendar ',
  GOOGLE_APPLICATION_CREDENTIALS: 'offline-fixture.json',
};
const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
Object.assign(process.env, settings);
const db = new Database(database);
const migrations = path.resolve(__dirname, '../prisma/migrations');
for (const name of fs.readdirSync(migrations, { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort()) {
  db.exec(fs.readFileSync(path.join(migrations, name, 'migration.sql'), 'utf8'));
}
db.close();

const { prisma } = require('../dist/db');
const { calendarRouter } = require('../dist/routes/calendar');

test.beforeEach(async () => prisma.calendarEvent.deleteMany());
test.after(async () => {
  await prisma.$disconnect();
  fs.rmSync(directory, { recursive: true });
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function seed(id, start, end, isAllDay = false, calendarId = 'fixture-calendar', title = id) {
  await prisma.calendarEvent.create({ data: {
    id, title, calendarId, start: new Date(start), end: new Date(end), isAllDay,
  } });
}

async function request(route, query = {}) {
  const handler = calendarRouter.stack.find(layer => layer.route?.path === route).route.stack[0].handle;
  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    },
  };
  await handler({ query }, response);
  return { status: response.statusCode, body: response.body };
}

test('today includes continued events and midnight instants but excludes ends at midnight', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2024-03-10T18:00:00Z') });
  await seed('midnight-end', '2024-03-10T06:00:00Z', '2024-03-10T07:00:00Z');
  await seed('overnight', '2024-03-10T06:30:00Z', '2024-03-10T09:30:00Z');
  await seed('multi-day', '2024-03-09T07:00:00Z', '2024-03-12T06:00:00Z', true);
  await seed('midnight-instant', '2024-03-10T07:00:00Z', '2024-03-10T07:00:00Z');
  await seed('next-day', '2024-03-11T06:00:00Z', '2024-03-11T07:00:00Z');

  const { status, body } = await request('/today');
  assert.equal(status, 200);
  assert.deepEqual(body.map(event => event.title), ['multi-day', 'overnight', 'midnight-instant']);
  assert.equal(body[0].time, 'All Day');
  assert.equal(body[1].time, 'Continued');
  assert.notEqual(body[2].time, 'Continued');
});

test('weekly pieces span the spring change and stop at the next local week', async () => {
  await seed('overnight', '2024-03-10T06:30:00Z', '2024-03-10T09:30:00Z');
  await seed('multi-day', '2024-03-09T07:00:00Z', '2024-03-12T06:00:00Z', true);
  await seed('ends-on-monday', '2024-03-11T05:00:00Z', '2024-03-11T06:00:00Z');
  await seed('late-sunday', '2024-03-11T05:30:00Z', '2024-03-11T05:45:00Z');
  await seed('next-week', '2024-03-11T06:00:00Z', '2024-03-11T07:00:00Z');

  const { status, body } = await request('/week', { start: '2024-03-04' });
  assert.equal(status, 200);
  assert.deepEqual(body.filter(event => event.title === 'overnight')
    .map(({ date, startMinute, endMinute, duration }) => [date, startMinute, endMinute, duration]),
  [['2024-03-09', 1410, 1440, 0.5], ['2024-03-10', 0, 210, 2.5]]);
  assert.deepEqual(body.filter(event => event.title === 'multi-day').map(event => event.date),
    ['2024-03-09', '2024-03-10']);
  assert.equal(body.find(event => event.title === 'late-sunday').date, '2024-03-10');
  assert.ok(!body.some(event => event.title === 'next-week'));

  const following = await request('/week', { start: '2024-03-11T06:00:00.000Z' });
  assert.equal(following.status, 200);
  assert.deepEqual(following.body.map(({ title, date }) => [title, date]),
    [['multi-day', '2024-03-11'], ['next-week', '2024-03-11']]);
});

test('the fall-back week includes late Sunday and handles repeated wall-clock time', async () => {
  await seed('repeated-hour', '2024-11-03T07:45:00Z', '2024-11-03T08:15:00Z');
  await seed('late-fall-sunday', '2024-11-04T06:30:00Z', '2024-11-04T06:45:00Z');
  await seed('next-week', '2024-11-04T07:00:00Z', '2024-11-04T07:30:00Z');

  const { status, body } = await request('/week', { start: '2024-10-28' });
  assert.equal(status, 200);
  assert.deepEqual(body.map(({ title, date, startMinute, endMinute, duration }) => [
    title, date, startMinute, endMinute, duration,
  ]), [
    ['repeated-hour', '2024-11-03', 105, 105, 0.5],
    ['late-fall-sunday', '2024-11-03', 1410, 1425, 0.25],
  ]);
});

test('invalid week starts receive a 400 response', async () => {
  for (const start of ['not-a-date', '2024-02-30', ['2024-03-04', '2024-03-11']]) {
    assert.deepEqual(await request('/week', { start }), { status: 400, body: { error: 'Invalid week start' } });
  }
});

test('both views hide disconnected calendars and keep configured events available offline', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2024-03-10T18:00:00Z') });
  const start = '2024-03-10T17:00:00Z';
  const end = '2024-03-10T18:00:00Z';
  await seed('same-id', start, end, false, 'fixture-calendar', 'Retained');
  await seed('same-id', start, end, false, 'retired', 'Hidden');
  const before = await prisma.calendarEvent.findMany({ orderBy: { publicId: 'asc' } });
  async function check(titles) {
    for (const route of ['/today', '/week']) {
      const { status, body } = await request(route);
      assert.equal(status, 200);
      assert.deepEqual(body.map(event => event.title), titles);
    }
  }
  try {
    await check(['Retained']);
    process.env.GOOGLE_CALENDAR_IDS = ' , , ';
    await check([]);
    process.env.GOOGLE_CALENDAR_IDS = ' retired ';
    process.env.GOOGLE_APPLICATION_CREDENTIALS = '  ';
    await check([]);
    process.env.GOOGLE_APPLICATION_CREDENTIALS = settings.GOOGLE_APPLICATION_CREDENTIALS;
    await check(['Hidden']);
    assert.deepEqual(await prisma.calendarEvent.findMany({ orderBy: { publicId: 'asc' } }), before);
  } finally {
    Object.assign(process.env, settings);
  }
});

test('shared provider IDs have separate public IDs stable across daily and weekly views', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2024-03-10T18:00:00Z') });
  const start = '2024-03-09T07:00:00Z';
  const end = '2024-03-11T06:00:00Z';
  const calendarIds = ['alpha@example.test', 'beta@example.test'];
  for (const calendarId of calendarIds) await seed('provider-id', start, end, true, calendarId, 'Fixture event');

  const today = await request('/today');
  assert.equal(today.status, 200);
  const ids = today.body.map(event => event.id);
  assert.equal(new Set(ids).size, 2);
  assert.ok(ids.every(id => /^[0-9a-f-]{36}$/.test(id)));
  assert.deepEqual((await request('/today')).body, today.body);

  const week = await request('/week', { start: '2024-03-04' });
  assert.equal(week.status, 200);
  for (const date of ['2024-03-09', '2024-03-10']) {
    assert.deepEqual(week.body.filter(event => event.date === date).map(event => event.id), ids);
  }
  for (const calendarId of calendarIds) {
    assert.ok(!JSON.stringify([today, week]).includes(calendarId));
  }
  assert.ok(!JSON.stringify([today, week]).includes('provider-id'));
});
