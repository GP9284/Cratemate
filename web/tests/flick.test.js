import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOWN, LEFT, dragged, glideTime, landing } from '../app/js/flick.js';

test('dragging down moves on, and stops at both ends', () => {
  assert.equal(dragged(2, 80, 10, DOWN), 3);
  assert.equal(dragged(0, -500, 10, DOWN), 0);
  assert.equal(dragged(9, 500, 10, DOWN), 9);
});

test('dragging left moves on in Cover flow', () => {
  assert.equal(dragged(2, -75, 10, LEFT), 3);
  assert.equal(landing(2, 75, 0, 10, LEFT), 1);
});

test('a faster flick goes further', () => {
  assert.equal(landing(0, 80, 0, 100, DOWN), 1);
  assert.ok(landing(0, 80, 3, 100, DOWN) > 5);
  assert.equal(landing(5, -40, -20, 100, DOWN), 0);
});

test('long glides take longer, up to a second', () => {
  assert.ok(glideTime(1) < glideTime(10));
  assert.equal(glideTime(500), 1000);
});
