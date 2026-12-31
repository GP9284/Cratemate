import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fill, lacksGenre } from '../app/js/backfill.js';
import { broadGenre, genresFrom } from '../app/js/genres.js';
import { lookUpGenres } from '../app/js/lookup.js';

const named = (all) => Object.entries(all).map(([name, count]) => ({ name, count }));

test('a finer genre belongs to a broad one, by its last word first', () => {
  const expected = {
    'blues rock': 'Rock', 'jazz rap': 'Hip Hop', 'trip hop': 'Electronic', 'east coast hip hop': 'Hip Hop', 'synth-pop': 'Pop',
    'post-punk': 'Rock', 'psychedelic soul': 'Funk / Soul', 'jazz fusion': 'Jazz', 'folk rock': 'Rock', 'folk pop': 'Pop',
    'singer-songwriter': 'Folk, World, & Country', 'contemporary r&b': 'Funk / Soul', 'new wave': 'Rock', 'bossa nova': 'Latin',
    'film score': 'Stage & Screen', 'Funk / Soul': 'Funk / Soul', 'dub techno': 'Electronic', dub: 'Reggae', 'brill building': null,
  };
  for (const [name, genre] of Object.entries(expected)) assert.equal(broadGenre(name), genre, name);
});

test('genres are the broad ones with a fair share of the say, and styles the finer names', () => {
  assert.deepEqual(genresFrom(named({ rock: 14, 'soft rock': 11, 'pop rock': 10, blues: 6, 'folk pop': 4 })),
    { genres: ['Rock'], styles: ['Soft Rock', 'Pop Rock', 'Folk Pop'] });
  assert.deepEqual(genresFrom(named({ electronic: 18, disco: 14, funk: 10, electro: 5, 'french house': 3, pop: 3 })).genres,
    ['Electronic', 'Funk / Soul']);
  assert.deepEqual(genresFrom(named({ soul: 20, 'contemporary r&b': 6 })), { genres: ['Funk / Soul'], styles: ['Soul', 'Contemporary R&B'] });
  // Voted down, or nothing that can be placed.
  assert.equal(genresFrom(named({ rock: 0, 'brill building': 4 })), null);
  assert.equal(genresFrom(), null);
});

const answer = (body, status = 200) => ({ ok: status === 200, status, json: async () => body });

test('an album’s genres are asked for, and its artist’s used where it has none', async () => {
  const asked = [];
  const fetch = async (address) => {
    asked.push(address);
    return answer({ genres: [], 'artist-credit': [{ name: 'Saltmarsh', artist: { genres: named({ 'folk rock': 2 }) } }] });
  };
  assert.deepEqual(await lookUpGenres({ albumID: 'abc', artist: 'Saltmarsh', title: 'Low Tide' }, { fetch }),
    { genres: ['Rock'], styles: ['Folk Rock'] });
  assert.equal(asked.length, 1);
  assert.match(asked[0], /release-group\/abc\?inc=genres\+artists/);
});

test('without the album, only one with the same title and artist will do', async () => {
  const groups = [
    { id: 'wrong', title: 'Low Tide Remixed', 'artist-credit': [{ name: 'Saltmarsh' }] },
    { id: 'right', title: 'Low Tide!', 'artist-credit': [{ name: 'Saltmarsh' }] },
  ];
  const fetch = async (address) => answer(address.includes('query=') ? { 'release-groups': groups } : { genres: named({ jazz: 1 }) });
  assert.deepEqual((await lookUpGenres({ artist: 'saltmarsh', title: 'Low Tide' }, { fetch })).genres, ['Jazz']);
  assert.equal(await lookUpGenres({ artist: 'Someone Else', title: 'Low Tide' }, { fetch }), null);
});

test('an album that isn’t there has no genres, rather than an error', async () => {
  assert.equal(await lookUpGenres({ albumID: 'gone' }, { fetch: async () => answer({}, 404) }), null);
});

test('only records with no genre are looked up, and one with none found is left a while', async () => {
  const records = [{ id: 'a', genres: ['Jazz'] }, { id: 'b', genres: [] }, { id: 'c', genres: [] }, { id: 'd' }];
  const tried = { d: 1000 }, saved = [], asked = [];
  const lookUp = async ({ id }) => {
    asked.push(id);
    return id === 'b' ? { genres: ['Rock'], styles: [] } : null;
  };
  const filled = await fill({ records, lacks: lacksGenre, tried, lookUp, save: async (record) => saved.push(record.id), wait: async () => {}, now: 2000 });
  assert.equal(filled, 1);
  assert.deepEqual(asked, ['b', 'c']);
  assert.deepEqual(saved, ['b']);
  assert.deepEqual(tried, { d: 1000, c: 2000 });
});

test('it stops after three records in a row that couldn’t be asked about, and asks again another time', async () => {
  const records = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, genres: [] })), tried = {};
  let asked = 0;
  const lookUp = async () => {
    asked += 1;
    throw new Error('offline');
  };
  assert.equal(await fill({ records, lacks: lacksGenre, tried, lookUp, save: async () => {}, wait: async () => {} }), 0);
  assert.equal(asked, 3);
  assert.deepEqual(tried, {});
});
