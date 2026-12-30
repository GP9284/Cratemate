import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lookUpTracks, lookUpTracksFor } from '../app/js/lookup.js';
import { applyDraft, cleanRecord, newRecord } from '../app/js/records.js';
import { bySide, cleanTracks, discsFor, lengthText, parseTracks, sideOf, tracksFrom, tracksText } from '../app/js/tracks.js';
import { pictureSearch } from '../app/js/vinyl.js';

const medium = (format, ...numbers) => ({ format, tracks: numbers.map((number) => ({ number, title: `Song ${number}`, length: 61_400 })) });
const sides = (tracks) => bySide(tracks).map((group) => [group.name, group.tracks.map((t) => t.number).join(' ')]);
const track = (number, title, length = null) => ({ number, title, length, disc: 1 });

test('songs go under the side their number gives', () => {
  const { tracks, discs } = tracksFrom({ media: [medium('12" Vinyl', 'A1', 'A2', 'B1'), medium('CD', '1')] });
  assert.equal(discs, 1);
  assert.deepEqual(sides(tracks), [['Side A', 'A1 A2'], ['Side B', 'B1']]);
  assert.deepEqual(tracks[0], { number: 'A1', title: 'Song A1', length: 61_400, disc: 1 });
  assert.equal(sideOf('AA'), 'AA');
  assert.equal(sideOf('7'), '');
});

test('a second record lettered from A again becomes C and D', () => {
  const { tracks, discs } = tracksFrom({ media: [medium('12" Vinyl', 'A1', 'B1'), medium('12" Vinyl', 'A1', 'B1')] });
  assert.equal(discs, 2);
  assert.deepEqual(sides(tracks).map(([name]) => name), ['Side A', 'Side B', 'Side C', 'Side D']);
  assert.equal(discsFor(tracks), 2);
});

test('without sides, songs go under their disc, or all together', () => {
  assert.deepEqual(sides(tracksFrom({ media: [medium('Vinyl', '1', '2')] }).tracks), [['', '1 2']]);
  assert.deepEqual(sides(tracksFrom({ media: [medium('Vinyl', '1'), medium('Vinyl', '1')] }).tracks), [['Disc 1', '1'], ['Disc 2', '1']]);
  assert.equal(discsFor([]), 1);
});

test('typed songs are read a line at a time', () => {
  const read = parseTracks('A1. Dreams\n a2 Songbird \n\nSide B\nThe Chain\nB2) Oh Daddy\nA Day in the Life\nMr. Brightside\n99 Luftballons\n7. Seven');
  assert.deepEqual(read.map((t) => `${t.number}|${t.title}`), [
    'A1|Dreams', 'A2|Songbird', 'B|The Chain', 'B2|Oh Daddy', 'B|A Day in the Life', 'B|Mr. Brightside', 'B|99 Luftballons', '7|Seven',
  ]);
});

test('saving a record only replaces a listing that was typed over', () => {
  const draft = (tracks) => ({ artist: 'A', title: 'T', year: '', label: '', catalogueNumber: '', format: '', barcode: '', vinyl: '', notes: '', tracks });
  const listed = [track('A1', 'Dreams', 257_000), track('B1', 'The Chain', 271_000)];
  const record = { ...newRecord(), tracks: listed, tracksGuessed: true };
  const same = applyDraft(record, draft(tracksText(listed)));
  assert.equal(same.tracks, listed);
  assert.ok(same.tracksGuessed);
  const changed = applyDraft(record, draft('A1. Dreams\nC1. Extra'));
  assert.deepEqual(changed.tracks, [listed[0], track('C1', 'Extra')]);
  assert.equal(changed.tracksGuessed, false);
  assert.equal(changed.discs, 2);
  assert.deepEqual(applyDraft(record, draft('')).tracks, []);
  // Never looked up stays that way, so it still will be.
  assert.equal(applyDraft(newRecord(), draft('')).tracks, null);
});

test('songs are kept in backups, and nonsense is dropped', () => {
  const record = { ...newRecord(), artist: 'A', title: 'T', tracks: [track('A1', 'Dreams', 1000)] };
  assert.deepEqual(cleanRecord(record).tracks, record.tracks);
  assert.equal(cleanRecord({ ...record, tracks: 'all of them' }).tracks, null);
  assert.deepEqual(cleanTracks([null, {}, { title: 'Only', number: 5, length: 'long', disc: -1, extra: 1 }]), [track('', 'Only')]);
  assert.equal(lengthText(257_533), '4:18');
  assert.equal(lengthText(null), '');
});

const answers = (bodies, asked = []) => async (address) => {
  asked.push(address);
  const body = bodies.shift();
  return body ? { ok: true, json: async () => body } : { ok: false, status: 404 };
};

test('a pressing’s songs are asked for by its ID', async () => {
  const asked = [];
  const found = await lookUpTracks('abc', { fetch: answers([{ media: [medium('12" Vinyl', 'A1')] }], asked) });
  assert.equal(found.tracks[0].title, 'Song A1');
  assert.match(asked[0], /release\/abc\?inc=recordings&fmt=json$/);
});

test('without a pressing, one of the same album is used', async () => {
  const release = (id, title, format) => ({ id, title, 'artist-credit': [{ name: 'Fleetwood Mac' }], media: [{ format }] });
  const asked = [];
  const fetch = answers([{ releases: [release('x', 'Tusk', '12" Vinyl'), release('y', 'Rumours', '12" Vinyl')] }, { media: [medium('12" Vinyl', 'A1')] }], asked);
  const found = await lookUpTracksFor({ title: 'rumours', artist: 'Fleetwood Mac' }, { fetch });
  assert.equal(found.tracks.length, 1);
  assert.match(asked[1], /release\/y\?/);
  assert.equal(await lookUpTracksFor({ title: 'Unknown', artist: 'Nobody' }, { fetch: answers([{ releases: [] }]) }), null);
});

test('pictures are searched for by the record and what its vinyl looks like', () => {
  const query = (record) => new URL(pictureSearch(record)).searchParams.get('q');
  assert.equal(query({ artist: 'Nirvana', title: 'Nevermind', vinyl: 'Blue splatter' }), 'Nirvana Nevermind Blue splatter vinyl');
  assert.equal(query({ artist: 'Prince', title: 'Purple Rain', vinyl: 'Purple vinyl' }), 'Prince Purple Rain Purple vinyl');
});
