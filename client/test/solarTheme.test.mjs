import assert from 'node:assert/strict';
import test from 'node:test';
import { isSolarNight, readSolarTimes } from '../src/context/solarTheme.ts';

const local = (hour, minute = 0, day = 12, second = 0) =>
  new Date(2026, 11, day, hour, minute, second);
const epoch = (date) => date.getTime() / 1000;

test('starts dark mode one hour after sunset and ends it at sunrise', () => {
  const times = { sunrise: epoch(local(8, 41)), sunset: epoch(local(16, 16)) };
  assert.equal(isSolarNight(local(8, 40, 12, 59), times), true);
  assert.equal(isSolarNight(local(8, 41), times), false);
  assert.equal(isSolarNight(local(17, 15, 12, 59), times), false);
  assert.equal(isSolarNight(local(17, 16), times), true);
});

test('a late sunset can start dark mode after midnight', () => {
  const times = { sunrise: epoch(local(5)), sunset: epoch(local(23, 27)) };
  assert.equal(isSolarNight(local(0, 26, 13), times), false);
  assert.equal(isSolarNight(local(0, 27, 13), times), true);
  assert.equal(isSolarNight(local(5, 0, 13), times), false);
});

test('sunrise still ends dark mode on a day with a just-after-midnight sunset', () => {
  const times = { sunrise: epoch(local(5, 10, 12)), sunset: epoch(local(0, 20, 13)) };
  assert.deepEqual(readSolarTimes(times), times);
  assert.equal(isSolarNight(local(1, 19, 13, 59), times), false);
  assert.equal(isSolarNight(local(1, 20, 13), times), true);
  assert.equal(isSolarNight(local(5, 10, 13), times), false);
  assert.equal(isSolarNight(local(12, 0, 13), times), false);
});

test('uses local hours for cached times and falls back without valid data', () => {
  const times = { sunrise: epoch(local(8, 41)), sunset: epoch(local(16, 16)) };
  assert.equal(isSolarNight(local(17, 16, 14), times), true);
  assert.equal(isSolarNight(local(8, 41, 14), times), false);
  assert.equal(readSolarTimes({ sunrise: 'bad', sunset: NaN }), undefined);
  assert.equal(readSolarTimes({ sunrise: 43200, sunset: 30000 }), undefined);
  assert.equal(isSolarNight(local(6, 59)), true);
  assert.equal(isSolarNight(local(7)), false);
  assert.equal(isSolarNight(local(18, 59)), false);
  assert.equal(isSolarNight(local(19)), true);
});
