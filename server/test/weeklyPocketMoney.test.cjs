const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../../examples/spreadsheets/WeeklyPocketMoney.gs'), 'utf8');

function fixture() {
  const names = ['Alex', 'Sam', '', '', '', 'Casey'];
  const amounts = [4, 0, '', '', '', 2.5];
  const rows = [];
  const ledger = {
    getLastRow: () => rows.length + 1,
    getRange(key, column, count, width) {
      if (key === 'I1') return { getValue: () => 'Week starting' };
      if (key === 'B1:G1') return { getValues: () => [names] };
      assert.deepEqual([key, column, count, width], [2, 9, rows.length, 1]);
      return { getValues: () => rows.map(row => [row[8]]) };
    },
    appendRow(row) {
      assert.equal(locked, true);
      rows.push([...row]);
    },
  };
  const summary = {
    getRange(key) {
      if (key === 'A3') return { getValue: () => 'Weekly amount' };
      assert.equal(key, 'B1:G3');
      return { getValues: () => [names, [], amounts] };
    },
  };
  const sheets = { Summary: summary, Transactions: ledger };
  const book = {
    getSheetByName: name => sheets[name],
    getSpreadsheetTimeZone: () => 'Pacific/Auckland',
  };
  let locked = false;
  const lock = {
    waitLock() { assert.equal(locked, false); locked = true; },
    releaseLock() { assert.equal(locked, true); locked = false; },
  };
  const app = {
    getActiveSpreadsheet: () => book,
    flush() { assert.equal(locked, true); },
  };
  const run = date => vm.runInNewContext(script + '\naddWeeklyPocketMoney()', {
    SpreadsheetApp: app,
    LockService: { getDocumentLock: () => lock },
    Utilities: { formatDate(_, zone, format) {
      assert.equal(zone, 'Pacific/Auckland');
      assert.equal(format, 'yyyy-MM-dd');
      return date;
    } },
  });
  return { rows, sheets, names, amounts, run, app, locked: () => locked };
}

test('one allowance per local Monday through Sunday, including across New Year', () => {
  const { rows, run } = fixture();
  run('2026-12-31');
  assert.deepEqual(rows[0], ['2026-12-31', 4, '', '', '', '', 2.5, 'Weekly pocket money', 'Week of 2026-12-28']);
  rows.push(['2027-01-01', -2]);
  run('2027-01-03');
  assert.equal(rows.length, 2);
  run('2027-01-04');
  assert.equal(rows[2][8], 'Week of 2027-01-04');
});

test('retry after uncertain flush preserves the existing credit and releases the lock', () => {
  const f = fixture();
  f.app.flush = () => { throw new Error('interrupted'); };
  assert.throws(() => f.run('2026-01-01'), /interrupted/);
  assert.equal(f.locked(), false);
  f.run('2026-01-01');
  assert.equal(f.rows.length, 1);
});

test('inactive columns, invalid amounts, ambiguous names and wrong sheets cannot create partial credits', () => {
  const f = fixture();
  f.amounts.fill('');
  f.run('2026-01-01');
  f.amounts[0] = 2;
  for (const invalid of [-3, '5', 1.001]) {
    f.amounts[5] = invalid;
    assert.throws(() => f.run('2026-01-01'), /positive number/);
  }
  f.amounts[5] = 2;
  for (const invalid of ['', 'Alex']) {
    f.names[5] = invalid;
    assert.throws(() => f.run('2026-01-01'), /names/);
  }
  delete f.sheets.Transactions;
  assert.throws(() => f.run('2026-01-01'), /template/);
  assert.equal(f.rows.length, 0);
  assert.equal(f.locked(), false);
});
