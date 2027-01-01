import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARM, armAngle, elapsedOf, holdWatch, playingSides, releaseWatch, sideTracks, songAt, startWatch, timeline, turnTime,
} from '../app/js/needle.js';

const tracks = [
  { number: 'A1', title: 'One', length: 1000 }, { number: 'A2', title: 'Two', length: 2000 }, { number: 'B1', title: 'Three', length: null },
];

test('each side has its songs, and a double album its later sides', () => {
  assert.deepEqual(sideTracks({ tracks }, 'A').map((track) => track.title), ['One', 'Two']);
  assert.deepEqual(playingSides({ tracks }), ['A', 'B']);
  assert.deepEqual(playingSides({ tracks: [{ number: 'C1' }, { number: 'AA' }, { number: '7' }] }), ['A', 'B', 'C']);
  assert.deepEqual(playingSides({ discs: 2, tracks: null }), ['A', 'B', 'C', 'D']);
});

test('the song playing is known only when every length is', () => {
  const times = timeline(sideTracks({ tracks }, 'A'));
  assert.deepEqual(times, [{ start: 0, end: 1000 }, { start: 1000, end: 3000 }]);
  assert.deepEqual([songAt(times, 0), songAt(times, 999), songAt(times, 1000), songAt(times, 3000)], [0, 0, 1, -1]);
  assert.equal(timeline(sideTracks({ tracks }, 'B')), null);
  assert.equal(timeline([]), null);
});

test('time stops while the needle is lifted, and carries on after', () => {
  const down = startWatch(10_000);
  assert.equal(elapsedOf(down, 15_000), 5000);
  const up = holdWatch(down, 15_000);
  assert.equal(elapsedOf(up, 60_000), 5000);
  // Lifting it twice changes nothing.
  assert.deepEqual(holdWatch(up, 70_000), up);
  assert.equal(elapsedOf(releaseWatch(up, 60_000), 62_000), 7000);
  assert.equal(elapsedOf(startWatch(10_000, 4000), 11_000), 5000);
});

test('the arm works inwards, and singles turn faster', () => {
  assert.deepEqual([armAngle(-1), armAngle(0), armAngle(1), armAngle(2)], [ARM.first, ARM.first, ARM.last, ARM.last]);
  assert.ok(armAngle(0.5) > ARM.first && armAngle(0.5) < ARM.last);
  assert.equal(turnTime('LP'), 1800);
  assert.equal(turnTime(null), 1800);
  assert.equal(Math.round(turnTime('7"')), 1333);
  assert.equal(Math.round(turnTime('2 × 7" Vinyl')), 1333);
  assert.equal(turnTime('17" display'), 1800);
});
