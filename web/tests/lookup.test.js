import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barcodeForms, isBarcode, isSameBarcode } from '../app/js/barcode.js';
import {
  LookupError, coverAddresses, detailsFrom, groupByAlbum, lookUp, lookUpVersions, lookUpWords, matchFrom, queryFor, queryForWords,
} from '../app/js/lookup.js';

// Shortened from a real answer.
const rumours = {
  id: 'r1', title: 'Rumours', disambiguation: 'textured cover', date: '1977-02-04', country: 'US', barcode: '',
  'artist-credit': [{ name: 'Fleetwood Mac' }], 'release-group': { id: 'g1', 'primary-type': 'Album' },
  'label-info': [{ 'catalog-number': 'BSK 3010', label: { name: 'Warner Bros. Records' } }], media: [{ format: '12" Vinyl' }],
};
const answer = (releases) => ({ ok: true, status: 200, json: async () => ({ releases }) });
const busy = { ok: false, status: 503 };
const wait = async () => {};

test('barcodes are told apart from other numbers by their last digit', () => {
  for (const code of ['0825646225354', '825646225354', '5024856620255', '0 825646 225354', '96385074']) assert.ok(isBarcode(code), code);
  for (const text of ['0825646225355', '2310 123', 'BSK 3010', '', '12345']) assert.ok(!isBarcode(text), text);
});

test('a leading zero makes no difference', () => {
  assert.ok(isSameBarcode('0825646225354', '825646225354'));
  assert.ok(!isSameBarcode('0825646225354', '5024856620255'));
  assert.ok(!isSameBarcode('', ''));
  assert.ok(!isSameBarcode(undefined, '000'));
  assert.deepEqual(barcodeForms('825646225354').sort(), ['0825646225354', '825646225354']);
  assert.deepEqual(barcodeForms('075992731324').sort(), ['0075992731324', '075992731324', '75992731324']);
});

test('barcodes and words are asked for differently', () => {
  assert.equal(queryFor('5024856620255'), 'barcode:(5024856620255)');
  const words = queryFor(' rumours  mac ');
  assert.ok(words.includes('catno:"rumours  mac"'));
  assert.ok(words.includes('(artist:"rumours" OR release:"rumours") AND (artist:"mac" OR release:"mac")'));
  assert.ok(words.includes('"12\\" Vinyl"'));
});

test('typed punctuation cannot change the question', () => {
  assert.ok(queryFor('a" OR b\\').includes('catno:"a\\" OR b\\\\"'));
  assert.ok(queryFor('!!!').includes('artist:"!!!"'));
});

test('a match has the details of the pressing', () => {
  const match = matchFrom(rumours);
  assert.equal(match.year, 1977);
  assert.equal(match.format, 'LP');
  assert.equal(match.label, 'Warner Bros. Records');
  assert.deepEqual(detailsFrom(match, '0825646225354'), {
    title: 'Rumours', artist: 'Fleetwood Mac', year: 1977, label: 'Warner Bros. Records', catalogueNumber: 'BSK 3010',
    format: 'LP', barcode: '0825646225354', vinyl: '', musicBrainzID: 'r1', albumID: 'g1', discs: 1,
  });
});

test('missing and unusual details are left out', () => {
  const bare = matchFrom({ id: 'r', title: 'T' });
  assert.deepEqual([bare.artist, bare.year, bare.label, bare.format, bare.place], ['', null, '', '', '']);
  const odd = matchFrom({
    ...rumours, country: 'XE', 'artist-credit': [{ name: 'A', joinphrase: ' & ' }, { name: 'B' }],
    'label-info': [{ 'catalog-number': '[none]', label: null }], media: [{ format: '7" Vinyl' }, { format: '7" Vinyl' }],
  });
  assert.deepEqual([odd.artist, odd.place, odd.label, odd.catalogueNumber, odd.format], ['A & B', 'Europe', '', '', '2 × 7-inch']);
});

test('vinyl comes before a CD with the same barcode', async () => {
  const cd = { ...rumours, id: 'cd', media: [{ format: 'CD' }] };
  const matches = await lookUp('5024856620255', { fetch: async () => answer([cd, rumours]), wait });
  assert.deepEqual(matches.map((m) => m.id), ['r1', 'cd']);
});

test('it tries again while the database is busy, then says so', async () => {
  let calls = 0;
  const matches = await lookUp('x', { fetch: async () => (++calls < 3 ? busy : answer([rumours])), wait });
  assert.equal(matches.length, 1);
  assert.equal(calls, 3);
  await assert.rejects(lookUp('x', { fetch: async () => busy, wait }), (e) => e instanceof LookupError && /busy/.test(e.message));
});

test('no connection is explained, and a cancelled search is not a problem', async () => {
  await assert.rejects(lookUp('x', { fetch: async () => { throw new TypeError(); }, wait }), LookupError);
  const cancel = new AbortController();
  cancel.abort();
  await assert.rejects(lookUp('x', { fetch: async () => { throw cancel.signal.reason; }, wait, signal: cancel.signal }), { name: 'AbortError' });
});

test('a pressing without a picture falls back to the album’s', () => {
  assert.deepEqual(coverAddresses({ id: 'r', groupID: 'g' }, 250), [
    'https://coverartarchive.org/release/r/front-250', 'https://coverartarchive.org/release-group/g/front-250',
  ]);
});

test('coloured vinyl is described, but not the sleeve or the label', () => {
  const vinyl = (disambiguation) => detailsFrom(matchFrom({ ...rumours, disambiguation })).vinyl;
  assert.equal(vinyl('red vinyl'), 'Red vinyl');
  assert.equal(vinyl('textured cover'), '');
  assert.equal(vinyl('gold label'), '');
});

test('versions are grouped into albums, in order', () => {
  const other = { ...rumours, id: 'r2' }, tusk = { ...rumours, id: 't', title: 'Tusk', 'release-group': { id: 'g2' } };
  const albums = groupByAlbum([rumours, tusk, other].map(matchFrom));
  assert.deepEqual(albums.map((a) => [a.title, a.versions.length]), [['Rumours', 2], ['Tusk', 1]]);
});

test('versions come oldest first, with undated ones last', async () => {
  const releases = [{ ...rumours, id: 'new', date: '2011' }, { ...rumours, id: 'none', date: '' }, rumours];
  const versions = await lookUpVersions('g1', { fetch: async () => answer(releases), wait });
  assert.deepEqual(versions.map((v) => v.id), ['r1', 'new', 'none']);
});

test('words from a photo find the record that shares the most of them', async () => {
  const found = { words: ['FLEETWOOD', 'MAC', 'RUMOURS', 'STEREO'], numbers: [] };
  assert.ok(queryForWords(found).includes('artist:"RUMOURS" OR release:"RUMOURS"'));
  const releases = [
    { ...rumours, id: 'stereo', title: 'Stereo', 'artist-credit': [{ name: 'Someone' }], 'release-group': { id: 'x' } },
    { ...rumours, id: 'tusk', title: 'Tusk' }, rumours,
  ];
  assert.deepEqual((await lookUpWords(found, { fetch: async () => answer(releases), wait })).map((m) => m.id), ['r1', 'tusk']);
});

test('an album named after its artist does not beat the one on the photo', async () => {
  const found = { words: ['FLEETWOOD', 'MAC', 'Rumours'], numbers: [] };
  const named = { ...rumours, id: 'named', title: 'Fleetwood Mac' };
  assert.equal((await lookUpWords(found, { fetch: async () => answer([named, rumours]), wait }))[0].id, 'r1');
});

test('a catalogue number on a photo beats the words', async () => {
  const found = { words: ['FLEETWOOD', 'MAC'], numbers: ['bsk-3010'] };
  const other = { ...rumours, id: 'other', 'label-info': [] };
  assert.equal((await lookUpWords(found, { fetch: async () => answer([other, rumours]), wait }))[0].id, 'r1');
});
