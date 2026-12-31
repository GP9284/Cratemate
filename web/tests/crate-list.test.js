import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBackup, readBackup } from '../app/js/backup.js';
import { cleanCrate, crateBeside, crateIDsWith, inOrder, isIn, movedUp, newCrate, recordsIn } from '../app/js/crate-list.js';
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

const record = (id, more) => ({ ...newRecord(), id, artist: 'A', title: id, ...more });
const shelf = [
  record('old jazz', { genres: ['Jazz'], year: 1959, format: 'LP' }),
  record('new jazz', { genres: ['Jazz', 'Funk / Soul'], year: 2021, format: '2 × LP', rating: 5 }),
  record('rock', { genres: ['Rock'], year: 1977, format: 'LP', rating: 4, crateIDs: ['hand'] }),
];
const ids = (crate, records = shelf, totals) => recordsIn(records, crate, totals).map((each) => each.id);

test('a crate with a rule fills itself with whatever matches, including what is added later', () => {
  const jazz = newCrate('Jazz', [], { genre: 'Jazz', decade: null, format: null, rating: 0, isNeverPlayed: false });
  assert.deepEqual(ids(jazz), ['old jazz', 'new jazz']);
  assert.deepEqual(ids(jazz, [...shelf, record('added', { genres: ['Jazz'] })]), ['old jazz', 'new jazz', 'added']);
  assert.deepEqual(ids({ id: 'x', rule: { genre: 'jazz', format: 'LP', rating: 4 } }), ['new jazz']);
  assert.deepEqual(ids({ id: 'x', rule: { decade: 1970 } }), ['rock']);
  assert.deepEqual(ids({ id: 'x', rule: { isNeverPlayed: true } }, shelf, new Map([['rock', { count: 1 }]])), ['old jazz', 'new jazz']);
  // A crate filled by hand only has what was put in it.
  assert.deepEqual(ids({ id: 'hand' }), ['rock']);
});

test('a rule is kept in a backup, and only the parts that make sense', async () => {
  const crate = newCrate('Jazz', [], { artist: 'Miles Davis', genre: 'Jazz', decade: 1970, format: null, rating: 3, isNeverPlayed: true });
  const file = await makeBackup([], async () => null, [], [crate]);
  const crates = [];
  await readBackup(file, async () => {}, undefined, async (each) => crates.push(each));
  assert.deepEqual(crates, [crate]);
  assert.equal('rule' in cleanCrate({ id: 'a', name: 'A', rule: { genre: 7, decade: 'seventies', rating: 9 } }), false);
  assert.equal('rule' in newCrate('By hand', [], null), false);
});

test('swiping goes from all the records through the crates in their order, and stops at the ends', () => {
  const crates = [{ id: 'b', name: 'Party', order: 1 }, { id: 'a', name: 'Favourites', order: 0 }];
  assert.equal(crateBeside(crates, null, 1), 'a');
  assert.equal(crateBeside(crates, 'a', 1), 'b');
  assert.equal(crateBeside(crates, 'a', -1), null);
  assert.equal(crateBeside(crates, 'b', 1), undefined);
  assert.equal(crateBeside(crates, null, -1), undefined);
});

