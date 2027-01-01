import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARM, armAngle, elapsedOf, holdWatch, playingSides, releaseWatch, sideTracks, songAt, startWatch, timeline, turnTime, usualSpeed,
} from '../app/js/needle.js';
import { cleanRecord, newRecord } from '../app/js/records.js';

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
});

test('the record turns at the speed its format gives, and a seven inch at 45 without one', () => {
  const rpm = (format) => Math.round((60_000 / turnTime(usualSpeed(format))) * 10) / 10;
  // As the app writes them, then as Discogs does.
  for (const format of ['7-inch', '2 × 7-inch', '7"', '2 × 7" Vinyl', '7 inch', '7in']) assert.equal(rpm(format), 45, format);
  for (const format of ['12", 45 RPM, Single', 'LP, 45rpm', '2 × LP, 45 RPM']) assert.equal(rpm(format), 45, format);
  for (const format of ['LP', '12-inch', '10-inch', '17" display', '17-inch', null]) assert.equal(rpm(format), 33.3, String(format));
  for (const format of ['7", 33 ⅓ RPM, EP', '7-inch, 33 1/3 RPM', 'LP, 33.3 RPM']) assert.equal(rpm(format), 33.3, format);
  assert.equal(rpm('10", 78 RPM'), 78);
});

test('a speed chosen for a record comes back from a backup', () => {
  const record = { ...newRecord(), id: 'a', artist: 'Someone', title: 'Something' };
  assert.equal(record.rpm, null);
  for (const speed of [33, 45, 78]) assert.equal(cleanRecord({ ...record, rpm: speed }).rpm, speed);
  for (const other of [16, '45', null, undefined]) assert.equal(cleanRecord({ ...record, rpm: other }).rpm, null);
});
