const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Database = require('better-sqlite3');

const migration = name => fs.readFileSync(path.join(__dirname, '../prisma/migrations', name, 'migration.sql'), 'utf8');
const identity = migration('20261206090000_calendar_event_identity');

const insertEvent = `INSERT INTO CalendarEvent
  (id, calendarId, title, description, start, end, isAllDay, location, color, updatedAt)
  VALUES (?, ?, 'Fixture', 'Notes', '2024-01-01T00:00:00.000+00:00', '2024-01-02T00:00:00.000+00:00',
    true, NULL, 'blue', '2024-01-02T13:00:00.000+00:00')`;
const events = db => db.prepare('SELECT * FROM CalendarEvent ORDER BY id, calendarId').all();

async function withLegacyDatabase(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'calendar-identity-migration-'));
  const db = new Database(path.join(directory, 'original.db'));
  try {
    db.exec(migration('20260516194034_init_v2'));
    db.exec(migration('20261205120000_database_parity'));
    db.prepare(insertEvent).run('fixture-id', '\uFEFFfixture@example.test\u00A0\t');
    db.prepare(insertEvent).run('other-id', 'other@example.test');
    db.exec("INSERT INTO SystemConfig (key, value) VALUES ('fixture', 'unchanged')");
    await run(db, directory);
  } finally {
    db.close();
    fs.rmSync(directory, { recursive: true });
  }
}

test('identity migration preserves existing rows, accepts shared IDs and leaves a usable backup', async () => {
  await withLegacyDatabase(async (db, directory) => {
    const original = events(db);
    const backup = path.join(directory, 'pre-identity.db');
    await db.backup(backup);
    db.exec(identity);
    const migrated = events(db);
    assert.deepEqual(migrated.map(({ publicId, ...event }) => event),
      original.map(event => ({ ...event, calendarId: event.calendarId.trim() })));
    assert.ok(migrated.every(({ publicId }) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(publicId)));
    assert.deepEqual(db.prepare('SELECT * FROM SystemConfig').all(), [{ key: 'fixture', value: 'unchanged' }]);
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    const insertMigrated = db.prepare(`INSERT INTO CalendarEvent (publicId, id, calendarId, title, start, end, updatedAt)
      VALUES (?, ?, ?, 'Fixture', '2024-01-01T00:00:00Z', '2024-01-02T00:00:00Z', '2024-01-02T13:00:00Z')`);
    const publicId = 'b11941be-3555-4afd-8e7f-406deac17e27';
    insertMigrated.run(publicId, 'fixture-id', 'other@example.test');
    assert.equal(events(db).length, 3);
    assert.throws(() => insertMigrated.run('616154a5-45a6-483f-8d3f-84909663790c',
      'fixture-id', 'other@example.test'), { code: 'SQLITE_CONSTRAINT_PRIMARYKEY' });
    assert.throws(() => insertMigrated.run(publicId, 'new-id', 'other@example.test'),
      { code: 'SQLITE_CONSTRAINT_UNIQUE' });

    const restored = new Database(backup);
    try {
      assert.equal(restored.pragma('integrity_check', { simple: true }), 'ok');
      assert.deepEqual(events(restored), original);
      assert.throws(() => restored.prepare(insertEvent).run('fixture-id', 'other@example.test'),
        { code: 'SQLITE_CONSTRAINT_PRIMARYKEY' });
    } finally {
      restored.close();
    }
  });
});

test('closing after an interrupted rebuild leaves the original schema and cache intact', async () => {
  await withLegacyDatabase(async (db, directory) => {
    const original = events(db);
    const rehearsal = path.join(directory, 'rehearsal.db');
    await db.backup(rehearsal);
    const connection = new Database(rehearsal);
    assert.throws(() => connection.exec(identity.replace('ALTER TABLE "new_CalendarEvent"',
      'ALTER TABLE "missing_fixture_table"')), /no such table/);
    assert.equal(connection.inTransaction, true);
    connection.close();
    const reopened = new Database(rehearsal);
    try {
      assert.deepEqual(events(reopened), original);
      assert.equal(reopened.pragma('integrity_check', { simple: true }), 'ok');
      reopened.exec(identity);
      assert.equal(events(reopened).length, original.length);
    } finally {
      reopened.close();
    }
  });
});
