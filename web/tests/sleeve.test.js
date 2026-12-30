import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WHOLE, contains, flatten, isUsable, middleSquare } from '../app/js/corners.js';
import { findSleeve } from '../app/js/find-sleeve.js';

const width = 320, height = 240;

/** Draws shapes on a floor, with the grain a camera adds. Later shapes go on top. */
function photo(floor, shapes, grain = 6) {
  let seed = 1;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const point = { x: (x + 0.5) / width, y: (y + 0.5) / height };
      const color = shapes.findLast((shape) => contains(shape.corners, point))?.color ?? floor;
      const [r, g, b] = typeof color === 'function' ? color(x, y) : color;
      data.set([r + random() * grain, g + random() * grain, b + random() * grain, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

const quad = (...points) => points.map(([x, y]) => ({ x, y }));
const straight = quad([0.2, 0.1], [0.8, 0.1], [0.8, 0.9], [0.2, 0.9]);
const tilted = quad([0.25, 0.08], [0.82, 0.16], [0.76, 0.93], [0.17, 0.85]);
const leaning = quad([0.27, 0.14], [0.73, 0.14], [0.82, 0.92], [0.18, 0.92]);
const inside = (corners, by) => corners.map((c) => ({ x: c.x + (0.5 - c.x) * by, y: c.y + (0.5 - c.y) * by }));

function assertFinds(corners, image) {
  const found = findSleeve(image);
  assert.ok(found, 'nothing found');
  found.forEach((c, i) => {
    const off = Math.hypot(c.x - corners[i].x, c.y - corners[i].y);
    assert.ok(off < 0.012, `corner ${i} is off by ${off.toFixed(3)}: ${JSON.stringify(found)}`);
  });
}

for (const [name, corners] of Object.entries({ straight, tilted, leaning })) {
  test(`finds a ${name} sleeve`, () => {
    assertFinds(corners, photo([190, 170, 140], [{ corners, color: [40, 60, 120] }]));
  });
  test(`finds a ${name} sleeve with a picture in a frame on it`, () => {
    assertFinds(corners, photo([190, 170, 140], [
      { corners, color: [150, 40, 50] }, { corners: inside(corners, 0.25), color: [250, 240, 90] },
      { corners: inside(corners, 0.55), color: [20, 20, 30] },
    ]));
  });
}

test('finds a dark sleeve on a dark floor, and a pale one on a pale floor', () => {
  assertFinds(tilted, photo([38, 36, 40], [{ corners: tilted, color: [20, 20, 22] }], 4));
  assertFinds(tilted, photo([235, 232, 228], [{ corners: tilted, color: [250, 250, 250] }], 4));
});

test('finds a sleeve on floorboards', () => {
  const boards = (x) => (x % 45 < 2 ? [90, 60, 35] : [160 + Math.floor(x / 45) * 23 % 31, 125, 80]);
  for (const corners of [straight, tilted, leaning]) {
    assertFinds(corners, photo(boards, [{ corners, color: [30, 90, 90] }]));
    assertFinds(corners, photo(boards, [
      { corners, color: [225, 220, 205] }, { corners: inside(corners, 0.3), color: [40, 60, 120] },
    ]));
  }
});

test('finds nothing in an empty photo', () => {
  assert.equal(findSleeve(photo([120, 120, 120], [], 30)), null);
});

test('flattening puts each corner of the sleeve in a corner of the square', () => {
  const colors = [[250, 0, 0], [0, 250, 0], [0, 0, 250], [250, 250, 0]];
  const [a, b, c, d] = leaning, middle = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const centre = { x: 0.5, y: 0.5 };
  const quarters = [
    [a, middle(a, b), centre, middle(a, d)], [middle(a, b), b, middle(b, c), centre],
    [centre, middle(b, c), c, middle(c, d)], [middle(a, d), centre, middle(c, d), d],
  ];
  const flat = flatten(photo([128, 128, 128], quarters.map((corners, i) => ({ corners, color: colors[i] })), 0), leaning, 100);
  assert.equal(flat.width, 100);
  assert.equal(flat.height, 100);
  const at = (x, y) => [...flat.data.slice((y * 100 + x) * 4, (y * 100 + x) * 4 + 3)];
  [[3, 3], [96, 3], [96, 96], [3, 96]].forEach(([x, y], i) => assert.deepEqual(at(x, y), colors[i]));
});

test('the whole of a square photo comes out unchanged', () => {
  const data = Uint8ClampedArray.from({ length: 10 * 10 * 4 }, (_, i) => (i % 4 === 3 ? 255 : i % 251));
  assert.deepEqual(flatten({ data, width: 10, height: 10 }, WHOLE, 10).data, data);
});

test('a gatefold keeps its shape rather than being squared', () => {
  const data = Uint8ClampedArray.from({ length: 20 * 10 * 4 }, (_, i) => (i % 4 === 3 ? 255 : i % 251));
  const wide = { data, width: 20, height: 10 };
  const whole = flatten(wide, WHOLE, 100, { keepShape: true });
  assert.deepEqual([whole.width, whole.height], [20, 10]);
  assert.deepEqual(whole.data, data);
  const smaller = flatten(wide, WHOLE, 10, { keepShape: true });
  assert.deepEqual([smaller.width, smaller.height], [10, 5]);
  assert.equal(smaller.data.length, 10 * 5 * 4);
});

test('crossed or squashed corners are refused', () => {
  assert.ok(isUsable(middleSquare(0.8, 4, 3)));
  assert.ok(!isUsable(quad([0.8, 0.1], [0.2, 0.1], [0.8, 0.9], [0.2, 0.9])));
  assert.ok(!isUsable(quad([0.1, 0.1], [0.9, 0.1], [0.3, 0.3], [0.1, 0.9])));
});
