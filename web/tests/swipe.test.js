import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSwipeBack } from '../app/js/swipe.js';

test('a long drag or a quick flick goes back, and a small slow one does not', () => {
  assert.ok(isSwipeBack(150, 900, 390));
  assert.ok(isSwipeBack(60, 80, 390));
  assert.ok(!isSwipeBack(60, 600, 390));
  assert.ok(!isSwipeBack(30, 20, 390));
  assert.ok(!isSwipeBack(-200, 50, 390));
});
