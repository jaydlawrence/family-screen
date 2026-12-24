const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Database = require('better-sqlite3');
const { google } = require('googleapis');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'google-calendar-cache-'));
const database = path.join(directory, 'fixture.db');
const settings = {
  TZ: 'UTC',
  DATABASE_URL: 'file:' + database,
  GOOGLE_APPLICATION_CREDENTIALS: 'synthetic-google-key.json',
  GOOGLE_CALENDAR_IDS: ' alpha , ,beta,alpha, ',
};
const previousEnvironment = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
Object.assign(process.env, settings);
const db = new Database(database);
const migrations = path.resolve(__dirname, '../prisma/migrations');
for (const name of fs.readdirSync(migrations, { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort()) {
  db.exec(fs.readFileSync(path.join(migrations, name, 'migration.sql'), 'utf8'));
}
db.close();

const { prisma } = require('../dist/db');
const service = require.resolve('../dist/services/googleCalendarSync');
const { syncGoogleCalendar, googleCalendarStatus } = require(service);

const fixedNow = Date.parse('2024-01-02T12:00:00Z');
const from = '2024-01-01T00:00:00.000Z';
const until = '2024-02-01T12:00:00.000Z';
test.beforeEach(async () => prisma.calendarEvent.deleteMany());
test.after(async () => {
  await prisma.$disconnect();
  fs.rmSync(directory, { recursive: true });
  for (const [key, value] of Object.entries(previousEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const calendarCache = calendarId => prisma.calendarEvent.findMany({
  where: { calendarId }, orderBy: { id: 'asc' },
});
const dateTime = (id, start = '2024-01-03T12:00:00Z', end = '2024-01-03T13:00:00Z') => ({
  id, summary: 'Refreshed ' + id, start: { dateTime: start }, end: { dateTime: end },
});
function seed(id, calendarId, start = '2024-01-03T12:00:00Z', end = '2024-01-03T13:00:00Z', isAllDay = false) {
  return prisma.calendarEvent.create({
    data: { id, calendarId, title: 'Cached ' + id, start: new Date(start), end: new Date(end), isAllDay },
  });
}
function page(items, metadata = {}) {
  return { status: 200, data: {
    kind: 'calendar#events', accessRole: 'reader', timeZone: 'UTC', items,
    nextSyncToken: metadata.nextPageToken ? undefined : 'fixture-terminal',
    ...metadata,
  } };
}

function mockCalendars(t, lookup) {
  t.mock.timers.enable({ apis: ['Date'], now: fixedNow });
  t.mock.method(google.auth, 'GoogleAuth', class {});
  const list = t.mock.fn(async query => {
    assert.equal(query.timeMin, from);
    assert.equal(query.timeMax, until);
    assert.equal(query.singleEvents, true);
    assert.equal(query.fields, 'kind,accessRole,timeZone,nextPageToken,nextSyncToken,items(id,status,summary,start,end,colorId)');
    assert.equal(query.orderBy, undefined);
    return lookup(query);
  });
  t.mock.method(google, 'calendar', () => ({ events: { list } }));
  return list;
}

test('all pages are collected before cleanup, including an empty intermediate page', async t => {
  await seed('page-one', 'alpha');
  await seed('page-three', 'alpha');
  await seed('removed-alpha', 'alpha');
  await seed('crosses-midnight', 'alpha', '2023-12-31T23:00:00Z', '2024-01-01T01:00:00Z');
  await seed('ends-at-boundary', 'alpha', '2023-12-31T23:00:00Z', from);
  await seed('starts-at-boundary', 'alpha', until, '2024-02-01T13:00:00Z');
  await seed('unconfigured', 'other');

  const list = mockCalendars(t, ({ calendarId, pageToken }) => {
    if (calendarId === 'beta') return page([]);
    if (!pageToken) return page([dateTime('page-one', '2024-01-01T12:00:00Z', '2024-01-01T13:00:00Z')], { nextPageToken: 'p2' });
    if (pageToken === 'p2') return page(undefined, { nextPageToken: 'p3' });
    assert.equal(pageToken, 'p3');
    return page([{ ...dateTime('page-three'), summary: undefined }]);
  });
  await syncGoogleCalendar();
  assert.deepEqual(list.mock.calls.map(call => [
    call.arguments[0].calendarId, call.arguments[0].pageToken,
  ]), [['alpha', undefined], ['alpha', 'p2'], ['alpha', 'p3'], ['beta', undefined]]);
  const events = await calendarCache('alpha');
  assert.deepEqual(events.map(event => event.id), ['ends-at-boundary', 'page-one', 'page-three', 'starts-at-boundary']);
  assert.equal(events.find(event => event.id === 'page-three').title, 'Untitled event');
  assert.equal((await calendarCache('other')).length, 1);
});

test('only a successful refresh clears legacy details and hidden calendars do not flag the display', async t => {
  const original = await seed('existing', 'alpha');
  await seed('retired', 'other');
  await prisma.calendarEvent.updateMany({ data: { description: 'Old notes', location: 'Old address' } });
  let complete = false;
  mockCalendars(t, ({ calendarId }) => {
    if (calendarId === 'beta') return page([]);
    if (!complete) throw new Error('Offline');
    return page(['existing', 'new'].map(id => ({
      ...dateTime(id), description: 'Private notes', location: 'Private address',
    })));
  });
  await assert.rejects(syncGoogleCalendar, /incomplete/);
  assert.equal((await googleCalendarStatus()).stale, true);
  assert.equal((await calendarCache('alpha'))[0].description, 'Old notes');
  complete = true;
  await syncGoogleCalendar();
  const active = await calendarCache('alpha');
  assert.equal(active.length, 2);
  assert.equal(active[0].publicId, original.publicId);
  assert.ok(active.every(event => event.description === null && event.location === null));
  assert.equal((await calendarCache('other'))[0].location, 'Old address');
  assert.equal((await googleCalendarStatus()).stale, false);
});

test('failure on a later page preserves that whole calendar and a retry completes', async t => {
  const prior = [await seed('a-existing', 'alpha'), await seed('a-stale', 'alpha')];
  await seed('b-existing', 'beta');
  await seed('b-stale', 'beta');
  await seed('outside', 'other');

  let recover = false;
  mockCalendars(t, ({ calendarId, pageToken }) => {
    if (calendarId === 'beta') return page([dateTime('b-existing')]);
    if (!pageToken) return page([dateTime('a-existing'), dateTime('a-new')], { nextPageToken: 'next' });
    if (!recover) throw new Error('Fixture provider request failed');
    return page([dateTime('a-later')]);
  });

  await assert.rejects(syncGoogleCalendar, /incomplete/);
  assert.deepEqual(await calendarCache('alpha'), prior);
  const updated = await calendarCache('beta');
  assert.deepEqual(updated.map(event => event.id), ['b-existing']);
  assert.equal(updated[0].title, 'Refreshed b-existing');
  assert.equal((await calendarCache('other')).length, 1);

  recover = true;
  await syncGoogleCalendar();
  assert.deepEqual((await calendarCache('alpha')).map(event => event.id), ['a-existing', 'a-later', 'a-new']);
});

const badPages = [
  ['a malformed event collection', () => page(null)],
  ['a terminal page without a token', () => page([], { nextSyncToken: undefined })],
  ['an empty continuation token', () => page([], { nextPageToken: '' })],
  ['a malformed terminal token', () => page(undefined, { nextSyncToken: {} })],
  ['contradictory pagination tokens', () => page([], { nextPageToken: 'more', nextSyncToken: 'done' })],
  ['a timestamp with a non-existent day', () => page([
    dateTime('invalid-day', '2024-02-30T12:00:00Z', '2024-03-02T13:00:00Z'),
  ])],
  ['an invalid event interval', () => page([{ id: 'broken', start: { dateTime: '2024-01-03T12:00:00Z' } }])],
  ['a repeated page token', () => page([], { nextPageToken: 'repeat' })],
  ['a free/busy view', () => page([], { accessRole: 'freeBusyReader' })],
];
for (const [label, response] of badPages) {
  test('keeps the cache on ' + label, async t => {
    const original = await seed('original', 'alpha');
    mockCalendars(t, ({ calendarId, pageToken }) => {
      if (calendarId === 'beta') return page([]);
      if (!pageToken) return page([dateTime('partial-update')], { nextPageToken: 'later' });
      return response();
    });
    await assert.rejects(syncGoogleCalendar, /incomplete/);
    assert.deepEqual(await calendarCache('alpha'), [original]);
  });
}

test('cancellation and snapshot cleanup preserve matching IDs in other calendars', async t => {
  await seed('cancelled', 'alpha', '2024-03-01T12:00:00Z', '2024-03-01T13:00:00Z');
  await seed('disappeared', 'alpha');
  const foreign = [await seed('cancelled', 'other'), await seed('disappeared', 'other')];
  mockCalendars(t, ({ calendarId }) => calendarId === 'alpha'
    ? page([{ id: 'cancelled', status: 'cancelled' }])
    : page([dateTime('cancelled'), dateTime('disappeared')]));
  await syncGoogleCalendar();
  assert.deepEqual(await calendarCache('alpha'), []);
  assert.deepEqual((await calendarCache('beta')).map(event => event.id), ['cancelled', 'disappeared']);
  assert.deepEqual(await calendarCache('other'), foreign);
});

test('two complete calendars refresh their own rows with a shared event ID', async t => {
  const original = await seed('shared', 'alpha');
  await seed('stale', 'beta');
  mockCalendars(t, ({ calendarId }) => page([{ ...dateTime('shared'), summary: calendarId + ' event' }]));
  await syncGoogleCalendar();
  assert.deepEqual((await calendarCache('alpha')).map(event => [event.id, event.title]),
    [['shared', 'alpha event']]);
  assert.deepEqual((await calendarCache('beta')).map(event => [event.id, event.title]),
    [['shared', 'beta event']]);
  assert.equal((await calendarCache('alpha'))[0].publicId, original.publicId);
  assert.notEqual((await calendarCache('beta'))[0].publicId, original.publicId);
});

test('a healthy calendar refreshes a shared ID while an unavailable calendar keeps its row', async t => {
  const original = await seed('shared', 'beta');
  await seed('alpha-cache', 'alpha');
  mockCalendars(t, ({ calendarId }) => {
    if (calendarId === 'beta') throw new Error('Fixture calendar unavailable');
    return page([dateTime('shared')]);
  });
  await assert.rejects(syncGoogleCalendar, /incomplete/);
  assert.deepEqual(await calendarCache('beta'), [original]);
  assert.deepEqual((await calendarCache('alpha')).map(event => [event.id, event.title]),
    [['shared', 'Refreshed shared']]);
});

test('all-day cleanup preserves date boundaries from the Google calendar time zone', async t => {
  const before = await seed('early', 'alpha', '2023-12-30T00:00:00Z', '2023-12-31T00:00:00Z', true);
  const after = await seed('end-day', 'alpha', '2024-02-01T00:00:00Z', '2024-02-02T00:00:00Z', true);
  await seed('covered', 'alpha', '2024-01-01T00:00:00Z', '2024-01-02T00:00:00Z', true);
  mockCalendars(t, () => page([], { timeZone: 'America/Los_Angeles' }));
  await syncGoogleCalendar();
  assert.deepEqual(await calendarCache('alpha'), [before, after]);
});

test('an empty calendar configuration leaves existing data untouched', async t => {
  const original = await seed('original', 'alpha');
  const list = mockCalendars(t, () => page([]));
  process.env.GOOGLE_CALENDAR_IDS = ' , , ';
  delete require.cache[service];
  try {
    const disabled = require(service);
    await disabled.syncGoogleCalendar();
    assert.equal((await disabled.googleCalendarStatus()).stale, false);
    assert.equal(list.mock.callCount(), 0);
    assert.deepEqual(await calendarCache('alpha'), [original]);
  } finally {
    delete require.cache[service];
    process.env.GOOGLE_CALENDAR_IDS = settings.GOOGLE_CALENDAR_IDS;
  }
});

test('failed cache writes roll back every change for the affected calendar', async t => {
  const original = await seed('a-original', 'alpha');
  const stale = await seed('a-stale', 'alpha');
  mockCalendars(t, ({ calendarId }) => calendarId === 'alpha'
    ? page([dateTime('a-original'), dateTime('a-rejected')])
    : page([dateTime('b-refreshed')]));

  const connection = new Database(database);
  connection.exec(`CREATE TRIGGER reject_calendar_insert BEFORE INSERT ON CalendarEvent
    WHEN NEW.id = 'a-rejected' BEGIN SELECT RAISE(ABORT, 'Fixture write failed'); END`);
  try {
    await assert.rejects(syncGoogleCalendar, /incomplete/);
    assert.deepEqual(await calendarCache('alpha'), [original, stale]);
    assert.deepEqual((await calendarCache('beta')).map(event => event.id), ['b-refreshed']);
  } finally {
    connection.exec('DROP TRIGGER reject_calendar_insert');
    connection.close();
  }
});

test('cleanup of a large complete result stays within SQLite parameter limits', async t => {
  const connection = new Database(database);
  try {
    const insert = connection.prepare(`INSERT INTO CalendarEvent (publicId, id, calendarId, title, start, end, updatedAt)
      VALUES (lower(hex(randomblob(16))), ?, 'alpha', 'Stale fixture', '2024-01-03T12:00:00.000+00:00',
        '2024-01-03T13:00:00.000+00:00', '2024-01-03T00:00:00.000+00:00')`);
    connection.transaction(() => {
      for (let id = 0; id < 1001; id++) insert.run('expired-' + id);
    })();
  } finally {
    connection.close();
  }
  mockCalendars(t, () => page([]));
  await syncGoogleCalendar();
  assert.deepEqual(await calendarCache('alpha'), []);
});
