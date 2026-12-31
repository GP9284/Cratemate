import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coverChoices, findCover } from '../app/js/artwork.js';
import { isDue, lacksCover } from '../app/js/backfill.js';
import { albumName, isSameAlbum, lookUpAlbums, pictureAt } from '../app/js/lookup.js';
import { cleanRecord, newRecord } from '../app/js/records.js';

const album = (id, title, artist, more = {}) => ({ id, title, 'artist-credit': [{ name: artist }], 'primary-type': 'Album', ...more });
const record = (details) => ({ ...newRecord(), artist: 'Fleetwood Mac', title: 'Rumours', ...details });
const wait = async () => {};

/** Answers for the database and the pictures. `art` holds the parts of the addresses that have one. */
function internet({ albums = [], releases = [], art = [], down = false } = {}) {
  const asked = [];
  const fetch = async (address) => {
    asked.push(decodeURIComponent(address));
    if (down) throw new TypeError('offline');
    if (address.startsWith('https://coverartarchive.org/')) {
      const has = art.some((part) => address.includes(part));
      return { ok: has, status: has ? 200 : 404, blob: async () => address };
    }
    return { ok: true, status: 200, json: async () => (address.includes('release-group/?') ? { 'release-groups': albums } : { releases }) };
  };
  return { fetch, wait, asked };
}

test('words about the edition are left out of a title', () => {
  assert.equal(albumName('Rumours (Remastered)'), 'Rumours');
  assert.equal(albumName('Rumours [Deluxe Edition] (2011 Remaster)'), 'Rumours');
  assert.equal(albumName('Abbey Road - Remastered 2009'), 'Abbey Road');
  assert.equal(albumName('(What’s the Story) Morning Glory?'), '(What’s the Story) Morning Glory?');
  assert.equal(albumName('Weezer (Blue)'), 'Weezer (Blue)');
  assert.equal(albumName('(Remastered)'), '(Remastered)');
});

test('an album is the same however its names are written', () => {
  const same = (artist, title, found) => isSameAlbum({ artist, title }, found);
  assert.ok(same('Beatles, The', 'Abbey Road', album('a', 'Abbey Road', 'The Beatles')));
  assert.ok(same('Beatles', 'Abbey Road (Remastered)', album('a', 'Abbey Road', 'The Beatles')));
  assert.ok(same('Nirvana (2)', 'Nevermind', album('a', 'Nevermind', 'Nirvana')));
  assert.ok(same('Simon and Garfunkel', 'Bookends', album('a', 'Bookends', 'Simon & Garfunkel')));
  assert.ok(same('Björk', 'Post', album('a', 'Post', 'Bjork')));
  assert.ok(same('Ed Sheeran', '÷', album('a', '÷', 'Ed Sheeran')));
  assert.ok(!same('Ed Sheeran', '÷', album('a', '×', 'Ed Sheeran')));
  assert.ok(!same('Fleetwood Mac', 'Rumours', album('a', 'Rumours Live', 'Fleetwood Mac')));
  assert.ok(!same('Fleetwood', 'Rumours', album('a', 'Rumours', 'Fleetwood Mac')));
});

test('studio albums come before live ones and collections of the same name', async () => {
  const net = internet({ albums: [
    album('live', 'Rumours', 'Fleetwood Mac', { 'secondary-types': ['Live'] }),
    album('single', 'Rumours', 'Fleetwood Mac', { 'primary-type': 'Single' }),
    album('studio', 'Rumours', 'Fleetwood Mac'),
    album('other', 'Rumours', 'Someone Else'),
  ] });
  assert.deepEqual(await lookUpAlbums(record(), net), ['studio', 'single', 'live']);
  assert.deepEqual(await lookUpAlbums(record({ format: '7-inch' }), net), ['single', 'studio', 'live']);
});

test('a cover is found by the album’s name when the pressing has none', async () => {
  const net = internet({ albums: [album('studio', 'Rumours', 'Fleetwood Mac')], art: ['release-group/studio/'] });
  const found = await findCover(record({ musicBrainzID: 'pressing', title: 'Rumours (Remastered)' }), net);
  assert.equal(found, 'https://coverartarchive.org/release-group/studio/front-1200');
  assert.ok(net.asked[0].includes('/release/pressing/front-1200'));
});

test('a smaller picture is taken where there’s no large one', async () => {
  const net = internet({ art: ['front-500'] });
  assert.equal(await findCover(record({ musicBrainzID: 'pressing' }), net), 'https://coverartarchive.org/release/pressing/front-500');
});

test('no cover is different from not being able to ask', async () => {
  assert.equal(await findCover(record(), internet()), null);
  await assert.rejects(findCover(record(), internet({ down: true })));
  await assert.rejects(pictureAt(['https://coverartarchive.org/release/a/front-500'], internet({ down: true })));
});

test('the choices start with the usual cover, then the pressings most like the one in hand', async () => {
  const release = (id, more) => ({ id, title: 'Rumours', 'cover-art-archive': { front: true }, media: [{ format: 'CD' }], ...more });
  const net = internet({
    albums: [album('studio', 'Rumours', 'Fleetwood Mac')],
    releases: [
      release('cd'), release('bare', { 'cover-art-archive': { front: false } }),
      release('vinyl', { media: [{ format: '12" Vinyl' }], date: '1977-02-04', country: 'GB' }),
      release('mine', { 'label-info': [{ 'catalog-number': 'K 56344' }] }),
    ],
  });
  const choices = await coverChoices(record({ catalogueNumber: 'k 56344' }), net);
  assert.deepEqual(choices.map((each) => each.thumb.split('/').at(-2)), ['studio', 'mine', 'vinyl', 'cd']);
  assert.equal(choices[2].about, '1977, United Kingdom, 12-inch');
});

test('a record whose picture was taken off is left without', () => {
  assert.ok(isDue(lacksCover, newRecord(), {}));
  assert.ok(!isDue(lacksCover, { ...newRecord(), coverID: 'a' }, {}));
  assert.ok(!isDue(lacksCover, { ...newRecord(), isCoverRemoved: true }, {}));
  assert.equal(cleanRecord({ ...record(), isCoverRemoved: true }).isCoverRemoved, true);
  assert.equal(cleanRecord(record()).isCoverRemoved, false);
});
