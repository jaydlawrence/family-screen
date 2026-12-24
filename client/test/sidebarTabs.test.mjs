import assert from 'node:assert/strict';
import test from 'node:test';
import { hiddenTabsKey, optionalTabs, readHiddenTabs } from '../src/sidebarTabs.ts';

test('only optional sidebar IDs can be hidden, even with stale or damaged settings', () => {
  let value = null;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem(key) { assert.equal(key, hiddenTabsKey); return value; } },
  });
  try {
    for (value of [null, 'broken', '{}', '"money"']) {
      assert.deepEqual(readHiddenTabs(), []);
    }
    value = JSON.stringify(['home', 'system', 'unknown', 'money', 'money', 42]);
    assert.deepEqual(readHiddenTabs(), ['money']);
    const pending = new Map([['meals', true], ['photos', false]]);
    value = JSON.stringify(['money', 'photos']);
    assert.deepEqual(readHiddenTabs(pending), ['meals', 'money']);
    value = JSON.stringify(['calendar', 'money', 'photos']);
    assert.deepEqual(readHiddenTabs(pending), ['calendar', 'meals', 'money']);
    const ids = optionalTabs.map(tab => tab.id);
    value = JSON.stringify(ids);
    assert.deepEqual(readHiddenTabs(), ids);
  } finally {
    delete globalThis.localStorage;
  }
});
