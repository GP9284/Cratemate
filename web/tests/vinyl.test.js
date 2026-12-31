import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseWords } from '../app/js/choose-words.js';
import { around } from '../app/js/corners.js';
import { findDisc } from '../app/js/find-disc.js';
import { pressingFrom } from '../app/js/discogs-map.js';
import { colorsIn, discBackground, saysColor } from '../app/js/vinyl.js';

function photo(width, height, color) {
  let seed = 5;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    data.set([...color(x, y).map((c) => c + random() * 8), 255], (y * width + x) * 4);
  }
  return { data, width, height };
}

for (const [name, disc, floor] of [
  ['black', [25, 25, 28], () => [190, 170, 140]], ['red', [180, 30, 40], () => [200, 200, 205]],
  ['black on floorboards', [25, 25, 28], (x) => (x % 24 < 2 ? [90, 60, 35] : [170, 125, 80])],
]) {
  test(`finds a ${name} disc, and not just its label`, () => {
    const [cx, cy, r] = [66, 84, 46];
    const found = findDisc(photo(120, 160, (x, y) => {
      const far = Math.hypot(x - cx, y - cy);
      return far < 2 || far > r ? floor(x, y) : far < 16 ? [235, 225, 60] : disc.map((c) => c + (Math.floor(far) % 3) * 3);
    }));
    assert.ok(found);
    assert.ok(Math.hypot(found.x * 120 - cx, found.y * 160 - cy) < 2.5 && Math.abs(found.r * 120 - r) < 2.5, JSON.stringify(found));
  });
}

for (const [name, narrow, turn, floor] of [
  ['a little', 0.9, 0, () => [190, 170, 140]], ['side to side', 0.8, 90, () => [200, 200, 205]],
  ['at a slant', 0.8, 30, () => [190, 170, 140]], ['on floorboards', 0.82, 135, (x) => (x % 24 < 2 ? [90, 60, 35] : [170, 125, 80])],
]) {
  test(`finds a disc photographed at a tilt, ${name}, as an oval`, () => {
    const [cx, cy, r] = [61, 82, 46], r2 = r * narrow, angle = turn * Math.PI / 180;
    const found = findDisc(photo(120, 160, (x, y) => {
      const along = (x - cx) * Math.cos(angle) + (y - cy) * Math.sin(angle);
      const over = (y - cy) * Math.cos(angle) - (x - cx) * Math.sin(angle);
      const far = Math.hypot(along / r, over / r2);
      return far > 1 || far < 2 / r ? floor(x, y) : far < 16 / r ? [235, 225, 60] : [25, 25, 28];
    }));
    assert.ok(found?.r2, JSON.stringify(found));
    const off = Math.abs(found.angle * 180 / Math.PI - turn) % 180;
    assert.ok(Math.hypot(found.x * 120 - cx, found.y * 160 - cy) < 2.5 && Math.abs(found.r * 120 - r) < 2.5
      && Math.abs(found.r2 * 120 - r2) < 2.5 && Math.min(off, 180 - off) < 8, JSON.stringify(found));
  });
}

test('the box around an oval flattens it to a round disc, the same way up', () => {
  const near = (corners) => corners.map(({ x, y }) => [Math.round(x * 400), Math.round(y * 200)]);
  // Wider than tall, then taller than wide.
  assert.deepEqual(near(around({ x: 0.5, y: 0.5, r: 0.25, r2: 0.2, angle: 0 }, 400, 200)),
    [[100, 20], [300, 20], [300, 180], [100, 180]]);
  assert.deepEqual(near(around({ x: 0.5, y: 0.5, r: 0.25, r2: 0.2, angle: Math.PI / 2 }, 400, 200)),
    [[120, 0], [280, 0], [280, 200], [120, 200]]);
  // At a slant, the top stays at the top.
  const [a, b, , d] = around({ x: 0.5, y: 0.5, r: 0.25, r2: 0.2, angle: Math.PI / 4 }, 400, 200);
  assert.ok(a.y < d.y && a.x < b.x);
});

test('finds no disc in an empty photo', () => {
  assert.equal(findDisc(photo(120, 160, () => [120, 120, 120])), null);
});

test('the square around a circle is square in pixels', () => {
  const [a, , c] = around({ x: 0.5, y: 0.5, r: 0.25 }, 400, 200);
  assert.deepEqual([(c.x - a.x) * 400, (c.y - a.y) * 200], [200, 200]);
});

test('a description gives the colours of the vinyl', () => {
  const black = colorsIn('')[0], [red] = colorsIn('Red vinyl');
  assert.notEqual(red, black);
  assert.deepEqual(colorsIn('Black with red splatter'), [black, red]);
  assert.deepEqual(colorsIn('gold label'), [black]);
  assert.deepEqual(colorsIn(undefined), [black]);
  assert.ok(discBackground('red/white splatter').length > discBackground('red').length);
});

const word = (text, height = 10, line = text, confidence = 90) => ({ text, height, line, confidence });

test('the biggest words are searched for, in reading order', () => {
  const small = Array.from({ length: 12 }, (_, i) => word(`tiny${'abcdefghijkl'[i]}`, 4));
  const { words } = chooseWords([word('PINK', 40), ...small, word('FLOYD', 38), word('Stereo', 50), word('MOON', 30, 'MOON', 20)]);
  assert.equal(words.length, 8);
  assert.equal(words[0], 'PINK');
  assert.ok(words.includes('FLOYD') && !words.includes('Stereo') && !words.includes('MOON'));
});

test('catalogue numbers are spotted, with or without a space', () => {
  const { numbers, words } = chooseWords([
    word('SHVL', 8, 'SHVL 804'), word('804', 8, 'SHVL 804'), word('FACT10', 8), word('1973', 8), word('Harvest'),
  ]);
  assert.deepEqual(numbers, ['SHVL 804', 'FACT10']);
  assert.ok(!words.includes('SHVL') && words.includes('Harvest'));
});

test('a description says what the vinyl looks like, or only other things about it', () => {
  for (const text of ['Purple', 'Clear With Black Splatter', 'Coloured', 'Picture Disc', 'Smoke']) assert.equal(saysColor(text), true, text);
  for (const text of ['180 Gram', 'Gatefold', 'White Label', '', undefined]) assert.equal(saysColor(text), false, String(text));
});

test('a search result gives the colour written beside its format, once', () => {
  const found = (more) => {
    const { vinyl, format } = pressingFrom({ id: 1, title: 'A - T', ...more });
    return [vinyl, format];
  };
  const formats = (...texts) => texts.map((text) => ({ name: 'Vinyl', qty: '1', text }));
  assert.deepEqual(found({ format: ['Vinyl', 'LP', 'Purple'], formats: formats('Purple') }), ['Purple', 'LP']);
  assert.deepEqual(found({ format: ['Vinyl', 'LP'], formats: [...formats('Red', ' Blue '), { name: 'CD', text: 'Silver' }] }), ['Red, Blue', 'LP']);
  assert.deepEqual(found({ format: ['Vinyl', 'LP', 'Red Translucent'] }), ['Red Translucent', 'LP']);
  assert.deepEqual(found({ format: ['Vinyl', 'LP', 'Album'], formats: formats(undefined) }), ['', 'LP, Album']);
});
