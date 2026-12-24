const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('Git ignores private exports and nested keys while keeping project files and examples', t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-ignore-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const git = (args, input) => execFileSync('git', args, {
    cwd, input, encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1' },
  });
  git(['init', '--quiet']);
  for (const file of ['.gitignore', 'server/.gitignore', 'client/.gitignore']) {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.copyFileSync(path.resolve(__dirname, '../..', file), path.join(cwd, file));
  }

  const privateFiles = [
    'server/.env', 'server/dev.db', 'server/dev.db-wal', 'kiosk.env', 'client/photos/test.jpg',
    'server/keys/cloud-123.json', 'server/cloud-123.json', 'misc/backup.JSON', 'server/src/choreRotation.json',
    'other/package.json', 'credentials/secret.txt', 'keys/key.pfx', 'signing.pem',
    'examples/spreadsheets/Meal-Planner (1).xlsx', 'Pocket-Money.xlsx', 'sheets/private.XLSX',
    'downloads/plan.ods', 'money.xlsm', 'balances.csv', 'calendar.ics', 'plan.tsv', 'planner.gsheet',
  ];
  const publicFiles = [
    'server/.env.template', 'package.json', 'package-lock.json', 'client/package.json', 'server/package.json',
    'client/tsconfig.json', 'client/tsconfig.app.json', 'client/tsconfig.node.json', 'server/tsconfig.json',
    'examples/chore-rotation.example.json', 'examples/spreadsheets/Meal-Planner.xlsx',
    'examples/spreadsheets/Pocket-Money.xlsx', 'examples/spreadsheets/WeeklyPocketMoney.gs',
  ];
  const ignored = git(['check-ignore', '--no-index', '--stdin', '-z'], [...privateFiles, ...publicFiles, ''].join('\0'));
  assert.deepEqual(ignored.split('\0').filter(Boolean), privateFiles);
});
