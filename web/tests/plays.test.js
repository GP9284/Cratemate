import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBackup, readBackup } from '../app/js/backup.js';
import {
  cleanPlay, dayName, dayOf, newPlay, onDay, playSummary, playTotals, sideCounts, sidesName, sidesOf,
} from '../app/js/plays.js';
import { NO_FILTER, applyDraft, filterRecords, newRecord, sortRecords } from '../app/js/records.js';

const record = (changes) => ({ ...newRecord(), artist: 'A', title: 'T', ...changes });
const titles = (records) => records.map((r) => r.title);
const at = (...parts) => new Date(...parts).getTime();

test('each disc has two sides, lettered in order', () => {
  assert.deepEqual(sidesOf(record()), ['A', 'B']);
  assert.deepEqual(sidesOf(record({ discs: 2 })), ['A', 'B', 'C', 'D']);
  assert.deepEqual(sidesOf({}), ['A', 'B']);
  assert.equal(sidesOf(record({ discs: 99 })).length, 20);
  assert.equal(sidesName(['B']), 'Side B');
  assert.equal(sidesName(['A', 'B', 'C']), 'Sides A, B and C');
});

test('a play keeps the record it was, and the sides in order', () => {
  const played = newPlay(record({ id: 'r1', title: 'Debut' }), new Set(['B', 'A']), 5);
  assert.deepEqual({ ...played, id: 'x' }, { id: 'x', recordID: 'r1', date: 5, sides: ['A', 'B'], title: 'Debut', artist: 'A' });
});

test('several sides at once are one play of the record and one of each side', () => {
  const r = record({ id: 'r' });
  const plays = [newPlay(r, ['A', 'B'], 10), newPlay(r, ['A'], 30), newPlay(r, ['C'], 20), newPlay(record({ id: 'other' }), ['A'], 40)];
  assert.deepEqual(playTotals(plays).get('r'), { count: 3, last: 30 });
  assert.deepEqual(sideCounts(plays.slice(0, 3), r), [{ side: 'A', count: 2 }, { side: 'B', count: 1 }, { side: 'C', count: 1 }]);
});

test('records sort by how often and how lately they were played, and the unplayed go last', () => {
  const records = ['Never', 'Often', 'Lately'].map((title) => record({ id: title, title }));
  const totals = playTotals([['Often', 1], ['Often', 2], ['Lately', 9]].map(([id, date]) => newPlay(record({ id }), ['A'], date)));
  assert.deepEqual(titles(sortRecords(records, 'mostPlayed', totals)), ['Often', 'Lately', 'Never']);
  assert.deepEqual(titles(sortRecords(records, 'recent', totals)), ['Lately', 'Often', 'Never']);
  assert.deepEqual(titles(filterRecords(records, { ...NO_FILTER, isNeverPlayed: true }, totals)), ['Never']);
});

test('days follow the clock where the user is', () => {
  const late = at(2026, 11, 31, 23, 50), early = at(2027, 0, 1, 0, 10);
  assert.equal(dayOf(late), '2026-12-31');
  assert.equal(dayOf(early), '2027-01-01');
  assert.equal(dayName(late, early), 'yesterday');
  assert.equal(dayName(early, early), 'today');
  assert.match(dayName(at(2026, 5, 1), early), /^on .*2026/);
  assert.equal(playSummary([{ date: late }], early), 'Played once, last yesterday');
  assert.equal(playSummary([{ date: late }, { date: early }], early), 'Played 2 times, last today');
});

test('changing the day keeps the time, and never goes into the future', () => {
  const now = at(2027, 0, 10, 12);
  const was = at(2027, 0, 5, 20, 30);
  assert.equal(onDay('2027-01-05', was, now), was);
  assert.equal(onDay('2026-12-31', was, now), at(2026, 11, 31, 20, 30));
  assert.equal(onDay('2027-01-10', was, now), now);
});

test('the number of discs is set on the record', () => {
  const draft = { artist: 'A', title: 'T', year: '', label: '', catalogueNumber: '', format: '', barcode: '', vinyl: '', notes: '' };
  assert.equal(newRecord().discs, 1);
  assert.equal(applyDraft(record(), { ...draft, discs: '3' }).discs, 3);
  assert.equal(applyDraft(record({ discs: 2 }), draft).discs, 2);
});

test('a backup carries plays, even of records since deleted', async () => {
  const kept = record({ id: 'r1' });
  const plays = [newPlay(kept, ['A'], 1), newPlay(record({ id: 'gone', title: 'Sold' }), ['A', 'B'], 2)];
  const file = await makeBackup([kept], async () => null, plays);
  const records = [], restored = [];
  const result = await readBackup(file, async (r) => records.push(r), async (p) => restored.push(p));
  assert.deepEqual(result, { restored: 1, missing: 0 });
  assert.equal(records[0].id, 'r1');
  assert.deepEqual(restored, plays);
});

test('nonsense plays are dropped', () => {
  const good = { id: 'p', recordID: 'r', date: 1, sides: ['B', 'A', 'A', 'Z', 3], title: 'T', artist: 'A', extra: true };
  assert.deepEqual(cleanPlay(good), { id: 'p', recordID: 'r', date: 1, sides: ['A', 'B'], title: 'T', artist: 'A' });
  for (const bad of [null, undefined, 'p', { ...good, id: '' }, { ...good, date: 'now' }, { ...good, sides: [] }, { ...good, recordID: 4 }]) {
    assert.equal(cleanPlay(bad), null);
  }
});
