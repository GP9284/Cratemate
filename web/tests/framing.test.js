import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GUIDE, firstMissing, framing, isNearCircle, isNearSquare, scanSteps } from '../app/js/framing.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 0.001, `${a} is not ${b}`);

test('what is kept is what was under the guide, with a little around it', () => {
  // A tall camera picture, filling a shorter view: the top and bottom are out of sight.
  const { crop, square, circle } = framing({ width: 1080, height: 1920 }, { width: 390, height: 500 });
  const side = 390 * GUIDE / (390 / 1080);
  close(crop.width, side * 1.16);
  close(crop.height, side * 1.16);
  close(crop.x, (1080 - crop.width) / 2);
  close(crop.y, (1920 - crop.height) / 2);
  close((square[1].x - square[0].x) * crop.width, side);
  close((square[2].y - square[1].y) * crop.height, side);
  close(circle.r * crop.width, side / 2);
});

test('it never reaches past the camera’s picture, and the guide stays in the middle', () => {
  const { crop, square } = framing({ width: 640, height: 480 }, { width: 600, height: 450 });
  assert.ok(crop.x >= 0 && crop.y >= 0 && crop.x + crop.width <= 640 && crop.y + crop.height <= 480);
  close(square[0].x + square[1].x, 1);
  close(square[0].y + square[3].y, 1);
  close((square[1].x - square[0].x) * crop.width, (square[3].y - square[0].y) * crop.height);
});

test('edges found well away from the guide are not believed', () => {
  const { square, circle } = framing({ width: 1000, height: 1000 }, { width: 400, height: 400 });
  const shifted = (by) => square.map(({ x, y }) => ({ x: x + by, y }));
  assert.equal(isNearSquare(shifted(0.05), square), true);
  assert.equal(isNearSquare(shifted(0.2), square), false);
  assert.equal(isNearCircle({ ...circle, r: circle.r * 1.1 }, circle), true);
  // Such as the label in the middle of a record.
  assert.equal(isNearCircle({ ...circle, r: circle.r / 3 }, circle), false);
});

test('the parts come in order, with each side of the vinyl, and start at the first one missing', () => {
  const steps = scanSteps(['A', 'B', 'C', 'D']);
  assert.deepEqual(steps.map((step) => step.name), ['Front', 'Back', 'Inside', 'Side A', 'Side B', 'Side C', 'Side D']);
  assert.equal(firstMissing(steps, new Set()), 0);
  assert.equal(firstMissing(steps, new Set(['front', 'back', 'inside'])), 3);
  assert.equal(firstMissing(steps, new Set(['front', 'back', 'inside', 'A', 'B', 'C', 'D'])), 0);
});
