import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NO_FILTER, applyDraft, artistNamed, canSave, cleanRule, cleanRecord, filterChoices, filterRecords, filterWords, formatKind, inkOn, isYearValid, mainColor, minimumName, newRecord,
  parseGenres, photoPages, ratingName, searchRecords, sortRecords, vinylPhotos,
} from '../app/js/records.js';

const draft = (changes) => ({
  artist: 'Artist', title: 'Title', year: '', label: '', catalogueNumber: '', format: '', barcode: '', vinyl: '', notes: '', ...changes,
});
const record = (changes) => ({ ...newRecord(), artist: 'A', title: 'T', ...changes });
const titles = (records) => records.map((r) => r.title);

test('a record needs an artist and a title', () => {
  assert.ok(canSave(draft()));
  assert.ok(!canSave(draft({ artist: '  ' })));
  assert.ok(!canSave(draft({ title: '' })));
});

test('a year is optional, but has to be four digits', () => {
  for (const year of ['', ' ', '1979', ' 1979 ']) assert.ok(isYearValid(year), year);
  for (const year of ['79', '19790', '0979', 'abcd', '1e10', '-197']) assert.ok(!isYearValid(year), year);
});

test('saving trims the details and keeps the rest of the record', () => {
  const before = record({ coverID: 'cover', isSample: true });
  const after = applyDraft(before, draft({ title: ' New ', year: ' 1979 ' }));
  assert.equal(after.title, 'New');
  assert.equal(after.year, 1979);
  assert.equal(after.coverID, 'cover');
  assert.equal(after.id, before.id);
  assert.equal(after.isSample, false);
});

test('sorting by artist ignores "The", capitals and accents', () => {
  const sorted = sortRecords([
    record({ artist: 'Carol', title: '3' }), record({ artist: 'The Beats', title: '2' }), record({ artist: 'ábel', title: '1' }),
  ], 'artist');
  assert.deepEqual(titles(sorted), ['1', '2', '3']);
});

test('records without a year or cover go last, and ties go by title', () => {
  const records = [
    record({ title: 'None' }), record({ title: 'B', year: 1970, coverColor: 0x0000ff }),
    record({ title: 'A', year: 1970, coverColor: 0xff0000 }), record({ title: 'Grey', year: 1999, coverColor: 0x808080 }),
  ];
  assert.deepEqual(titles(sortRecords(records, 'year')), ['A', 'B', 'Grey', 'None']);
  assert.deepEqual(titles(sortRecords(records, 'color')), ['A', 'B', 'Grey', 'None']);
});

test('the newest record comes first', () => {
  const records = [record({ title: 'Old', dateAdded: 1 }), record({ title: 'New', dateAdded: 2 })];
  assert.deepEqual(titles(sortRecords(records, 'newest')), ['New', 'Old']);
});

test('the main colour is the most common one', () => {
  const pixel = (r, g, b, a = 255) => [r, g, b, a];
  assert.equal(mainColor([...pixel(255, 0, 0), ...pixel(253, 0, 0), ...pixel(0, 0, 255)]), 0xfe0000);
  assert.equal(mainColor(pixel(255, 0, 0, 0)), null);
});

test('text is black on pale colours and white on dark ones', () => {
  assert.equal(inkOn(0xffff00), '#000');
  assert.equal(inkOn(0x10363e), '#fff');
});

test('records from a file only keep what is expected', () => {
  const clean = cleanRecord({ id: '1', artist: 'A', title: 'T', year: 'soon', extra: 1, coverColor: 'red' });
  assert.equal(clean.year, null);
  assert.equal(clean.coverColor, null);
  assert.ok(!('extra' in clean));
  for (const bad of [null, 'text', {}, { id: '1', artist: 'A' }, { id: 1, artist: 'A', title: 'T' }]) {
    assert.equal(cleanRecord(bad), null);
  }
});

test('search looks everywhere, and ignores accents, capitals and punctuation', () => {
  const records = [
    record({ title: 'Debut', artist: 'Björk', label: 'One Little Indian' }),
    record({ title: 'Powerage', artist: 'AC/DC', catalogueNumber: 'K 50483' }),
    record({ title: 'Don\'t Stop', artist: 'Fleetwood Mac' }), record({ title: 'Myth Takes', artist: '!!!' }),
  ];
  const cases = {
    bjork: ['Debut'], 'BJÖRK': ['Debut'], 'one little': ['Debut'], 'debut bjork': ['Debut'], acdc: ['Powerage'],
    'ac/dc': ['Powerage'], 'ac dc': ['Powerage'], k50483: ['Powerage'], 'K 50483': ['Powerage'], dont: ['Don\'t Stop'],
    'don’t': ['Don\'t Stop'], '!!!': ['Myth Takes'], '  ': titles(records), 'debut powerage': [],
  };
  for (const [search, expected] of Object.entries(cases)) assert.deepEqual(titles(searchRecords(records, search)), expected, search);
});

test('sorting by rating puts the best first and unrated ones last', () => {
  const records = [
    record({ title: 'Unrated' }), record({ title: 'One', rating: 1 }),
    record({ title: 'Five', rating: 5 }), { ...record({ title: 'Old' }), rating: undefined },
    record({ title: 'Also five', rating: 5 }),
  ];
  assert.deepEqual(titles(sortRecords(records, 'rating')), ['Also five', 'Five', 'One', 'Old', 'Unrated']);
});

test('a minimum rating leaves out lower and unrated records', () => {
  const records = [1, 3, 4, 5, null, undefined].map((rating) => record({ title: String(rating), rating }));
  assert.deepEqual(titles(filterRecords(records, { rating: 4 })), ['4', '5']);
  assert.deepEqual(titles(filterRecords(records, { rating: 1 })), ['1', '3', '4', '5']);
  assert.equal(filterRecords(records, NO_FILTER), records);
});

const shelf = [
  record({ title: 'Blue', year: 1959, format: 'LP', genres: ['Jazz'], crateIDs: ['fav'] }),
  record({ title: 'Kind', year: 1970, format: '2 × LP', genres: ['jazz', 'Funk / Soul'] }),
  record({ title: 'Single', year: null, format: '7-inch', genres: ['Rock'], crateIDs: ['party', 'fav'] }),
  { ...record({ title: 'Old', year: 1979 }), crateIDs: undefined, genres: undefined },
];

test('records can be narrowed by crate, genre, decade and format, together', () => {
  const found = (filter) => titles(filterRecords(shelf, filter));
  assert.deepEqual(found({ crate: 'fav' }), ['Blue', 'Single']);
  assert.deepEqual(found({ genre: 'Jazz' }), ['Blue', 'Kind']);
  assert.deepEqual(found({ decade: 1970 }), ['Kind', 'Old']);
  assert.deepEqual(found({ format: 'LP' }), ['Blue', 'Kind']);
  assert.deepEqual(found({ crate: 'fav', genre: 'Jazz', decade: 1950 }), ['Blue']);
  assert.deepEqual(found({ crate: 'fav', decade: 1970 }), []);
});

test('only what the records have is offered to choose from', () => {
  const { artists, ...others } = filterChoices(shelf);
  assert.deepEqual(others, { genres: ['Funk / Soul', 'Jazz', 'Rock'], decades: [1950, 1970], formats: ['7-inch', 'LP'], isRated: false });
  assert.deepEqual(filterChoices([]), { artists: [], genres: [], decades: [], formats: [], isRated: false });
  assert.equal(formatKind('3 x 12-inch'), '12-inch');
  assert.equal(formatKind('12-inch'), '12-inch');
});

test('an artist’s records are theirs however they’re written, and ones made with others', () => {
  const records = ['The Beatles', 'Beatles', 'Beyoncé', 'Nick Cave & The Bad Seeds', 'Nick Cave and Warren Ellis', 'Nick Drake', 'AC/DC', 'Sandy Denny']
    .map((artist) => record({ title: artist, artist }));
  const by = (artist) => titles(filterRecords(records, { artist }));
  assert.deepEqual(by('beatles'), ['The Beatles', 'Beatles']);
  assert.deepEqual(by('Beyonce'), ['Beyoncé']);
  assert.deepEqual(by('Nick Cave'), ['Nick Cave & The Bad Seeds', 'Nick Cave and Warren Ellis']);
  assert.deepEqual(by('ACDC'), ['AC/DC']);
  // Not just part of a name, and "and" inside a word isn't a join.
  assert.deepEqual([by('Nick'), by('Denny'), by('S')], [[], [], []]);
  assert.deepEqual(filterChoices(records).artists,
    ['AC/DC', 'Beatles', 'Beyoncé', 'Nick Cave & The Bad Seeds', 'Nick Cave and Warren Ellis', 'Nick Drake', 'Sandy Denny']);
});

test('a name typed for a crate is matched to an artist', () => {
  const records = [record({ artist: 'The Cure' }), record({ artist: 'Brian Eno & David Byrne' })];
  assert.equal(artistNamed(records, 'cure '), 'The Cure');
  assert.equal(artistNamed(records, 'David Byrne'), 'David Byrne');
  assert.equal(artistNamed(records, 'Cur'), null);
  assert.equal(artistNamed(records, ''), null);
  assert.equal(cleanRule({ artist: ' The Cure ' }).artist, 'The Cure');
  assert.equal(filterWords({ artist: 'The Cure', decade: 1980 }), 'The Cure, 1980s');
});

test('the choices are put into words, without the crate', () => {
  assert.equal(filterWords({ crate: 'fav' }), '');
  assert.equal(filterWords({ genre: 'Jazz', decade: 1970, format: 'LP', rating: 4, isNeverPlayed: true }),
    'Jazz, 1970s, LP, rated 4 stars and up, never played');
});

test('genres are only split up when they are typed over', () => {
  const folk = record({ genres: ['Folk, World, & Country', 'Rock'] });
  assert.deepEqual(applyDraft(folk, draft({ genres: 'Folk, World, & Country, Rock' })).genres, folk.genres);
  assert.deepEqual(applyDraft(folk, draft({ genres: 'folk, world and country, Pop, pop ' })).genres, ['Folk, World, & Country', 'Pop']);
  assert.deepEqual(applyDraft(folk, draft({ genres: '' })).genres, []);
  assert.deepEqual(applyDraft(folk, draft()).genres, folk.genres);
  assert.deepEqual(parseGenres('Jazz,\nBlues'), ['Jazz', 'Blues']);
});

test('a record from a file keeps the crates it is in', () => {
  assert.deepEqual(cleanRecord(record({ crateIDs: ['a', 4, 'b'] })).crateIDs, ['a', 'b']);
  assert.deepEqual(cleanRecord(record({ crateIDs: 'a' })).crateIDs, []);
});

test('a rating survives editing and backups, and nonsense is dropped', () => {
  assert.equal(newRecord().rating, null);
  assert.equal(applyDraft(record({ rating: 4 }), draft()).rating, 4);
  assert.equal(cleanRecord(record({ rating: 4 })).rating, 4);
  for (const rating of [0, 6, 2.5, '3', null]) assert.equal(cleanRecord(record({ rating })).rating, null);
});

test('ratings are named', () => {
  assert.deepEqual([null, 1, 3].map(ratingName), ['Not rated', '1 star', '3 stars']);
  assert.deepEqual([5, 4, 1].map(minimumName), ['5 stars', '4 stars and up', '1 star and up']);
});

test('the photos are looked through front, back, inside, then the vinyl', () => {
  const all = record({ coverID: 'c', backID: 'b', insideIDs: ['i1', 'i2'], vinylID: 'v' });
  assert.deepEqual(photoPages(all).map((page) => [page.id, page.title]),
    [['c', 'Front'], ['b', 'Back'], ['i1', 'Inside, 1 of 2'], ['i2', 'Inside, 2 of 2'], ['v', 'Vinyl']]);
  assert.deepEqual(photoPages(record({ insideIDs: ['i'] })).map((page) => page.title), ['Inside']);
  assert.deepEqual(photoPages(record({})), []);
  // Records saved before there were back and inside photos have neither.
  assert.deepEqual(photoPages({ coverID: 'c' }).map((page) => page.id), ['c']);
});

test('a record from a file keeps its back and inside photos', () => {
  const kept = cleanRecord(record({ backID: 'b', insideIDs: ['i1', 7, '', 'i2'] }));
  assert.equal(kept.backID, 'b');
  assert.deepEqual(kept.insideIDs, ['i1', 'i2']);
  assert.deepEqual(cleanRecord(record({ insideIDs: 'i1' })).insideIDs, []);
  assert.notEqual(newRecord().insideIDs, newRecord().insideIDs);
});

test('each side of the vinyl can have its own photo', () => {
  const both = record({ coverID: 'c', vinylID: 'a', sideIDs: { C: 'c3', B: 'b2' } });
  assert.deepEqual(vinylPhotos(both), [{ side: 'A', id: 'a' }, { side: 'B', id: 'b2' }, { side: 'C', id: 'c3' }]);
  assert.deepEqual(photoPages(both).map((page) => page.title), ['Front', 'Side A', 'Side B', 'Side C']);
  assert.ok(photoPages(both).slice(1).every((page) => page.side === 'vinyl'));
  // One side's photo on its own is only called by its letter when it isn't side A.
  assert.deepEqual(photoPages(record({ vinylID: 'a' })).map((page) => page.title), ['Vinyl']);
  assert.deepEqual(photoPages(record({ sideIDs: { B: 'b2' } })).map((page) => page.title), ['Side B']);
  // Records saved before there were sides.
  assert.deepEqual(vinylPhotos({ vinylID: 'a' }), [{ side: 'A', id: 'a' }]);
  assert.deepEqual(vinylPhotos({}), []);
});

test('a record from a file only keeps sides a record can have', () => {
  const sideIDs = { A: 'x', B: 'b', T: 't', U: 'u', bb: 'no', C: 4, D: '' };
  assert.deepEqual(cleanRecord(record({ sideIDs })).sideIDs, { B: 'b', T: 't' });
  assert.deepEqual(cleanRecord(record({ sideIDs: null })).sideIDs, {});
});
