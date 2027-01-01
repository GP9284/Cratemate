import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CRATE_DEPTH, CRATE_PILE, DOWN, LEFT, cratePose, dragged, glideTime, landing, shelfPose, shelfReach } from '../app/js/flick.js';

test('dragging down moves on, and stops at both ends', () => {
  assert.equal(dragged(2, 80, 10, DOWN), 3);
  assert.equal(dragged(0, -500, 10, DOWN), 0);
  assert.equal(dragged(9, 500, 10, DOWN), 9);
});

test('dragging left moves on along the shelf', () => {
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

test('a sleeve tips forward as it’s flipped, and the ones behind lean back', () => {
  assert.ok(cratePose(0).lean > 0 && cratePose(3).lean > cratePose(0).lean);
  // It goes on tipping all the way from standing to lying.
  const leans = [0, -0.25, -0.5, -0.75, -1, -2].map((distance) => cratePose(distance).lean);
  leans.slice(1).forEach((lean, i) => assert.ok(lean < leans[i], leans.join(' ')));
  assert.ok(leans.at(-1) < -60 && leans.at(-1) > -90);
});

test('sleeves fade out at both ends of what’s drawn, so none pops up', () => {
  assert.equal(cratePose(0).opacity, 1);
  assert.equal(cratePose(-1).opacity, 1);
  assert.equal(cratePose(-CRATE_PILE).opacity, 0);
  assert.equal(cratePose(CRATE_DEPTH + 1).opacity, 0);
});

test('the sleeve you are at faces you, and the rest stand in a row either side', () => {
  const front = shelfPose(0);
  assert.equal(Math.abs(front.x) + Math.abs(front.angle) + front.shade, 0);
  assert.ok(front.z > 0);
  for (const distance of [1, 2.5, 6]) {
    const right = shelfPose(distance), left = shelfPose(-distance);
    assert.deepEqual([right.x, right.angle, right.shade, right.z], [-left.x, -left.angle, left.shade, 0]);
    assert.ok(Math.abs(right.angle) > 75);
    assert.ok(right.x > shelfPose(distance - 0.5).x);
  }
});

test('enough sleeves are drawn to fill the shelf, however wide', () => {
  for (const [width, side] of [[320, 90], [390, 218], [1080, 290], [1366, 200]]) {
    // The last one drawn stands beyond the edge.
    assert.ok(shelfPose(shelfReach(width, side) - 1).x * side > width / 2);
  }
  assert.equal(shelfReach(0, 0), 0);
});
