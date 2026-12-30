import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coverFinder, importState, settleGone, startImport, stopImport } from '../app/js/discogs-import.js';
import { connect, discogsAccount, findRelease, lastSync, leaveOut, bringBack, marketPrice } from '../app/js/discogs.js';

const saved = new Map();
globalThis.localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: (k) => saved.delete(k) };
const TOKEN = 'abcdefghijabcdefghij';
const answer = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
const wait = async () => {};

test('a token is checked before it is kept', async () => {
  await assert.rejects(connect('short', {}), /doesn’t look like a token/);
  await assert.rejects(connect(TOKEN, { fetch: async () => { throw new TypeError(); }, wait }), /didn’t accept that token/);
  assert.equal(discogsAccount(), null);
  let header;
  const fetch = async (address, { headers }) => { header = headers.Authorization; return answer({ username: 'tester' }); };
  assert.equal(await connect(` ${TOKEN} `, { fetch, wait }), 'tester');
  assert.equal(header, `Discogs token=${TOKEN}`);
  assert.deepEqual(discogsAccount(), { token: TOKEN, username: 'tester' });
});

test('a price is suggested for the condition, or else what is for sale', async () => {
  const shop = (suggestions) => async (address) => (address.includes('price_suggestions') ? suggestions
    : answer({ num_for_sale: 2, lowest_price: { value: 9, currency: 'GBP' } }));
  const options = { fetch: shop(answer({ 'Very Good Plus (VG+)': { value: 12, currency: 'GBP' } })), wait };
  assert.deepEqual(await marketPrice({ discogsID: 1, vinylCondition: 'VG+' }, 'GBP', options), { isSuggested: true, value: 12, currency: 'GBP' });
  const refused = { fetch: shop(answer({}, 404)), wait };
  assert.deepEqual(await marketPrice({ discogsID: 1, vinylCondition: 'VG+' }, 'GBP', refused), { isSuggested: false, count: 2, value: 9, currency: 'GBP' });
});

const entry = (id) => ({
  instance_id: id, basic_information: { id, title: `Album ${id}`, artists: [{ name: 'Band' }], formats: [{ name: 'Vinyl', qty: '1' }], cover_image: `https://i.discogs.com/${id}.jpg` },
});
function fakeLibrary() {
  const records = new Map();
  return {
    records,
    all: async () => [...records.values()],
    load: async (id) => records.get(id),
    save: async (record) => { records.set(record.id, record); },
  };
}
const cover = async () => ({ id: 'c', color: 1, photo: new ArrayBuffer(0), thumb: new ArrayBuffer(0) });

test('every page is imported, then the covers, and running again adds nothing', async () => {
  const library = fakeLibrary(), pages = [[entry(1), entry(2)], [entry(3)]];
  const fetch = async (address) => answer({ pagination: { pages: 2, items: 3 }, releases: pages[Number(new URL(address).searchParams.get('page')) - 1] });
  const run = () => startImport({ username: 'tester', library, changed: () => {}, options: { fetch, wait }, getCover: cover });
  await run();
  assert.equal(importState().message, '3 records added.');
  assert.deepEqual([...library.records.values()].map((r) => r.coverID), ['c', 'c', 'c']);
  await run();
  assert.equal(importState().message, 'Nothing new on Discogs.');
});

test('a stopped import says so, and the next one finishes it', async () => {
  const library = fakeLibrary();
  const fetch = async () => answer({ pagination: { pages: 1, items: 2 }, releases: [entry(1), entry(2)] });
  const run = (getCover) => startImport({ username: 'tester', library, changed: () => {}, options: { fetch, wait }, getCover });
  await run(async () => { stopImport(); return null; });
  assert.equal(importState().message, 'Stopped. 2 records added so far. Sync again to carry on.');
  assert.equal(importState().isRunning, false);
  await run(cover);
  assert.deepEqual([...library.records.values()].map((r) => r.coverID), ['c', 'c']);
});

test('after three pictures fail, Discogs is not asked for more', async () => {
  const asked = [];
  const fetch = async (address) => {
    asked.push(new URL(address).hostname);
    if (address.includes('i.discogs.com')) throw new TypeError();
    return answer({ releases: [] });
  };
  const find = coverFinder({ fetch, wait, picture: async () => ({}) });
  for (let i = 0; i < 5; i++) assert.equal(await find({ artist: 'A', title: 'B', catalogueNumber: '' }, 'https://i.discogs.com/x.jpg', new AbortController().signal), null);
  assert.equal(asked.filter((host) => host === 'i.discogs.com').length, 3);
  assert.equal(asked.filter((host) => host === 'musicbrainz.org').length, 5);
});

test('Discogs is searched by barcode, then catalogue number, then name, until something fits', async () => {
  const asked = [];
  const fetch = async (address) => {
    const query = new URL(address).searchParams;
    asked.push(['barcode', 'catno', 'release_title'].find((name) => query.has(name)));
    return answer({ results: query.has('barcode') || query.has('catno') ? [] : [{ id: 7, title: 'Band - Album' }] });
  };
  const record = { artist: 'Band', title: 'Album', barcode: '123', catalogueNumber: 'X 1', year: null };
  assert.equal((await findRelease(record, { fetch, wait })).id, 7);
  assert.deepEqual(asked, ['barcode', 'catno', 'release_title']);
});

/** A collection that can be changed between syncs. */
function collection(items) {
  const shop = { items, total: null, isDown: false };
  shop.fetch = async () => {
    if (shop.isDown) return answer({}, 500);
    return answer({ pagination: { pages: 1, items: shop.total ?? shop.items.length }, releases: shop.items });
  };
  shop.sync = (library) => startImport({ username: 'tester', library, changed: () => {}, options: { fetch: shop.fetch, wait }, getCover: cover });
  return shop;
}
const renamed = (id, title) => ({ ...entry(id), basic_information: { ...entry(id).basic_information, title } });

test('a sync adds what is new, updates what changed and keeps what was edited here', async () => {
  const library = fakeLibrary(), shop = collection([entry(1), entry(2)]);
  await shop.sync(library);
  assert.ok(lastSync('tester'));
  assert.equal(lastSync('someone else'), null);
  const [first, second] = [...library.records.values()];
  library.records.set(second.id, { ...second, title: 'My name for it', notes: 'Mine' });
  shop.items = [renamed(1, 'New name'), renamed(2, 'Their name'), entry(3)];
  await shop.sync(library);
  assert.equal(importState().message, '1 record added. 1 record updated.');
  assert.equal(library.records.get(first.id).title, 'New name');
  assert.deepEqual([library.records.get(second.id).title, library.records.get(second.id).notes], ['My name for it', 'Mine']);
  assert.equal(library.records.get(first.id).coverID, 'c');
});

test('what has left the collection is listed, not deleted', async () => {
  const library = fakeLibrary(), shop = collection([entry(1), entry(2)]);
  await shop.sync(library);
  shop.items = [entry(1)];
  await shop.sync(library);
  assert.equal(library.records.size, 2);
  assert.deepEqual(importState().gone, [{ id: 'discogs-2', title: 'Album 2', artist: 'Band' }]);
  assert.equal(importState().message, '1 no longer in your collection there.');
  settleGone(['discogs-2']);
  assert.deepEqual(importState().gone, []);
});

test('a sync that fails or only half arrives removes nothing', async () => {
  const library = fakeLibrary(), shop = collection([entry(1), entry(2)]);
  await shop.sync(library);
  shop.items = [entry(1)];
  shop.total = 2;
  await shop.sync(library);
  assert.deepEqual(importState().gone, []);
  assert.match(importState().message, /removals weren’t checked/);
  shop.isDown = true;
  await shop.sync(library);
  assert.deepEqual(importState().gone, []);
  assert.equal(library.records.size, 2);
});

test('what was deleted here stays deleted until asked back', async () => {
  const library = fakeLibrary(), shop = collection([entry(1), entry(2)]);
  await shop.sync(library);
  library.records.delete('discogs-2');
  leaveOut(2);
  await shop.sync(library);
  assert.deepEqual([library.records.size, importState().leftOut], [1, 1]);
  bringBack();
  await shop.sync(library);
  assert.deepEqual([library.records.size, importState().leftOut], [2, 0]);
});
