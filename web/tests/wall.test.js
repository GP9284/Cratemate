import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visibleRows, wallLayout } from '../app/js/wall-layout.js';

test('covers fill the rows in order', () => {
  const { rowOf, firstIn, hasLargeCover } = wallLayout(10, 4, true);
  assert.ok(!hasLargeCover);
  assert.deepEqual([0, 3, 4, 9].map(rowOf), [0, 0, 1, 2]);
  assert.deepEqual([0, 1, 9].map(firstIn), [0, 4, 9]);
});

test('three across starts with a large cover when the newest come first', () => {
  const { rowOf, firstIn, hasLargeCover } = wallLayout(12, 3, true);
  assert.ok(hasLargeCover);
  assert.deepEqual([0, 1, 2, 3, 5, 6].map(rowOf), [0, 0, 1, 2, 2, 3]);
  assert.deepEqual([0, 1, 2, 3].map(firstIn), [0, 0, 3, 6]);
  assert.ok(!wallLayout(2, 3, true).hasLargeCover);
  assert.ok(!wallLayout(12, 3, false).hasLargeCover);
});

test('only rows in full view count, give or take a sliver', () => {
  assert.deepEqual(visibleRows(0, 350, 100), [0, 2]);
  assert.deepEqual(visibleRows(105, 300, 100), [1, 3]);
  assert.deepEqual(visibleRows(150, 300, 100), [2, 3]);
  assert.deepEqual(visibleRows(0, 300, 0), [0, 0]);
});
