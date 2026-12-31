import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBackup, readBackup } from '../app/js/backup.js';
import { cleanCrate, crateIDsWith, inOrder, isIn, movedUp, newCrate } from '../app/js/crate-list.js';
import { newRecord } from '../app/js/records.js';

const names = (crates) => inOrder(crates).map((crate) => crate.name);
const three = ['Favourites', 'Party', 'Sunday'].reduce((crates, name) => [...crates, newCrate(name, crates)], []);

test('new crates go at the end, with the space around their names taken off', () => {
  assert.deepEqual(names(three), ['Favourites', 'Party', 'Sunday']);
  assert.equal(newCrate('  Jazz ', three).name, 'Jazz');
  assert.equal(newCrate('Jazz', three).order, 3);
  assert.equal(newCrate('First', []).order, 0);
});

test('a crate moves up a place, and the first stays where it is', () => {
  assert.deepEqual(names(movedUp(three, three[2].id)), ['Favourites', 'Sunday', 'Party']);
  assert.deepEqual(names(movedUp(three, three[0].id)), ['Favourites', 'Party', 'Sunday']);
  assert.deepEqual(names(movedUp(three, 'gone')), ['Favourites', 'Party', 'Sunday']);
});

test('a record goes in and out of crates, and is never in one twice', () => {
  const record = { ...newRecord(), crateIDs: ['a'] };
  assert.deepEqual(crateIDsWith(record, 'b', true), ['a', 'b']);
  assert.deepEqual(crateIDsWith(record, 'a', true), ['a']);
  assert.deepEqual(crateIDsWith(record, 'a', false), []);
  assert.deepEqual(crateIDsWith({}, 'a', true), ['a']);
  assert.ok(isIn(record, 'a'));
  assert.ok(!isIn({}, 'a'));
});

test('a backup brings back the crates and what is in them', async () => {
  const record = { ...newRecord(), artist: 'A', title: 'T', crateIDs: [three[1].id] };
  const file = await makeBackup([record], async () => null, [], three);
  const records = [], crates = [];
  const { restored, missing } = await readBackup(file, async (r) => records.push(r), undefined, async (c) => crates.push(c));
  assert.deepEqual([restored, missing], [1, 0]);
  assert.deepEqual(records, [record]);
  assert.deepEqual(crates, three);
});

test('nonsense is not a crate', () => {
  for (const raw of [null, {}, { id: 'a' }, { id: 'a', name: '  ' }, { id: 4, name: 'x' }]) assert.equal(cleanCrate(raw), null);
  assert.deepEqual(cleanCrate({ id: 'a', name: ' Jazz ', order: 'x', extra: 1 }), { id: 'a', name: 'Jazz', order: 0 });
});

test('a crate from a file keeps the Discogs folder it follows', () => {
  const discogs = { user: 'tester', folder: 5, name: 'Jazz', made: true };
  assert.deepEqual(cleanCrate({ id: 'j', name: 'Jazz', order: 1, discogs }).discogs, discogs);
  assert.equal(cleanCrate({ id: 'j', name: 'Jazz', discogs: { user: 'tester', folder: '5', name: 'Jazz' } }).discogs, undefined);
});
