import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickOne, reelStrip } from '../app/js/spin.js';

const records = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }));
/** The same run of numbers each time. */
function seeded(seed = 1) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

test('picks nothing from nothing', () => {
  assert.equal(pickOne([], []), null);
});

test('picks the only record there is, however often', () => {
  const [only] = records(1), lately = [];
  for (let i = 0; i < 5; i++) assert.equal(pickOne([only], lately), only);
});

test('does not offer the same record again straight away', () => {
  for (const size of [2, 3, 10]) {
    const pool = records(size), lately = [], random = seeded(size);
    const picked = Array.from({ length: 60 }, () => pickOne(pool, lately, random).id);
    for (let i = 1; i < picked.length; i++) assert.notEqual(picked[i], picked[i - 1]);
    // Half of them are held back at a time.
    for (let i = Math.floor(size / 2); i < picked.length; i++) {
      assert.ok(!picked.slice(i - Math.floor(size / 2), i).includes(picked[i]));
    }
    assert.equal(new Set(picked).size, size);
  }
});

test('copes with a choice that shrinks', () => {
  const lately = [], pool = records(10);
  for (let i = 0; i < 5; i++) pickOne(pool, lately);
  const few = pool.slice(0, 2);
  for (let i = 0; i < 5; i++) assert.ok(few.includes(pickOne(few, lately)));
});

test('a reel stops on the winner and starts from what it was showing', () => {
  const pool = records(6), [from, to] = pool;
  const strip = reelStrip(pool, from, to, 12, seeded());
  assert.equal(strip.length, 16);
  // It runs downwards, from second from the bottom to second from the top.
  assert.equal(strip[1], to);
  assert.equal(strip.at(-2), from);
  for (let i = 1; i < strip.length - 2; i++) assert.notEqual(strip[i], strip[i - 1]);
});

test('a reel with nothing showing yet, or only one record, still fills', () => {
  const pool = records(3);
  assert.ok(reelStrip(pool, undefined, pool[0], 4, seeded()).every((record) => pool.includes(record)));
  assert.deepEqual(reelStrip([pool[0]], null, pool[0], 2), Array(6).fill(pool[0]));
});
