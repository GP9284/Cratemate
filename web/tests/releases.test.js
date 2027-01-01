import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RELEASES } from '../app/js/releases.js';

test('what’s new is listed newest first, with a real date and something to say for each release', () => {
  const dates = RELEASES.map((release) => release.date);
  assert.deepEqual(dates, [...new Set(dates)].sort().reverse());
  for (const { date, changes } of RELEASES) {
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(date).toISOString().slice(0, 10), date);
    assert.ok(changes.length && changes.every((change) => change.trim()));
  }
});
