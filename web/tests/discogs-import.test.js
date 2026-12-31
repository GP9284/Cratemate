import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outOfCrate } from '../app/js/crate-list.js';
import { coverFinder, importState, settleGone, startImport, stopImport } from '../app/js/discogs-import.js';
import { planFolders } from '../app/js/discogs-map.js';
import {
  bringBack, chooseFolders, connect, discogsAccount, findRelease, folderChoice, lastSync, leaveOut, marketPrice, skipFolder,
} from '../app/js/discogs.js';
import { newRecord } from '../app/js/records.js';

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

const FOLDERS = [{ id: 0, name: 'All' }, { id: 1, name: 'Uncategorized' }, { id: 5, name: 'Jazz' }, { id: 6, name: 'Party' }];
const filed = (id, folder) => ({ ...entry(id), folder_id: folder });
const copy = (id, more = {}) => ({ ...newRecord(), id: `r${id}`, discogsInstanceID: id, ...more });
const plan = ({ items, records, crates = [], folders = FOLDERS, ...more }) => planFolders({ folders, items, records, crates, username: 'tester', ...more });

test('a crate that fills itself is not taken over by a folder of the same name', () => {
  const jazz = { id: 'auto', name: 'Jazz', order: 0, rule: { genre: 'Jazz' } };
  const { crates } = plan({ items: [filed(1, 5)], records: [copy(1)], crates: [jazz] });
  assert.deepEqual(crates.map((crate) => [crate.name, crate.discogs.made]), [['Jazz', true]]);
  assert.notEqual(crates[0].id, 'auto');
});

test('each folder becomes a crate, using one already made by that name', () => {
  const mine = { id: 'mine', name: 'jazz', order: 0 };
  const records = [copy(1), copy(2), copy(3, { crateIDs: ['mine'] }), copy(4)];
  const { crates, move } = plan({ items: [filed(1, 5), filed(2, 6), filed(3, 1), filed(4, 5)], records, crates: [mine] });
  assert.deepEqual(crates.map((crate) => [crate.name, crate.discogs.folder, crate.discogs.made]), [['jazz', 5, false], ['Party', 6, true]]);
  assert.equal(mine.discogs, undefined);
  const [jazz, party] = crates;
  assert.deepEqual(records.map((record) => move(record).crateIDs), [[jazz.id], [party.id], ['mine'], [jazz.id]]);
  // Nothing to do for one in no folder of its own.
  assert.equal(move(records[2]), records[2]);
});

test('a record only moves when its folder changes there, so what was rearranged here stays', () => {
  const jazz = { id: 'j', name: 'Jazz', order: 0, discogs: { user: 'tester', folder: 5, name: 'Jazz', made: true } };
  // Taken out of its crate here, and put in another.
  const record = copy(1, { discogsFolder: 5, crateIDs: ['other'] });
  const same = plan({ items: [filed(1, 5)], records: [record], crates: [jazz] });
  assert.equal(same.move(record), record);
  assert.deepEqual(same.crates, []);
  const moved = plan({ items: [filed(1, 6)], records: [record], crates: [jazz] });
  assert.deepEqual(moved.move(record).crateIDs, ['other', moved.crates[0].id]);
  assert.equal(moved.move(record).discogsFolder, 6);
  // Not said which folder, so left alone.
  const unsaid = copy(1, { discogsFolder: 5, crateIDs: ['j'] });
  assert.equal(plan({ items: [entry(1)], records: [unsaid], crates: [jazz] }).move(unsaid), unsaid);
  // Out of every folder there.
  const out = plan({ items: [filed(1, 1)], records: [copy(1, { discogsFolder: 5, crateIDs: ['j', 'other'] })], crates: [jazz] });
  const after = out.move(copy(1, { discogsFolder: 5, crateIDs: ['j', 'other'] }));
  assert.deepEqual([after.crateIDs, after.discogsFolder], [['other'], null]);
});

test('a folder renamed there renames its crate, unless it was renamed here', () => {
  const crate = (name) => ({ id: 'j', name, order: 0, discogs: { user: 'tester', folder: 5, name: 'Jazz', made: true } });
  const folders = [{ id: 5, name: 'Modern jazz' }];
  assert.equal(plan({ folders, items: [], records: [], crates: [crate('Jazz')] }).crates[0].name, 'Modern jazz');
  const [kept] = plan({ folders, items: [], records: [], crates: [crate('My jazz')] }).crates;
  assert.deepEqual([kept.name, kept.discogs.name], ['My jazz', 'Modern jazz']);
  // Another account's folders are numbered on their own.
  const theirs = { ...crate('Jazz'), discogs: { user: 'someone', folder: 5, name: 'Jazz', made: true } };
  assert.equal(plan({ items: [filed(1, 5)], records: [copy(1)], crates: [theirs] }).crates[0].id === 'j', false);
});

test('a crate deleted here isn’t made again, and its records can follow it back', () => {
  const jazz = { id: 'j', name: 'Jazz', order: 0, discogs: { user: 'tester', folder: 5, name: 'Jazz', made: true } };
  const gone = outOfCrate(copy(1, { discogsFolder: 5, crateIDs: ['j', 'x'] }), jazz);
  assert.deepEqual([gone.crateIDs, gone.discogsFolder], [['x'], null]);
  const skipped = plan({ items: [filed(1, 5)], records: [gone], skipped: new Set([5]) });
  assert.deepEqual(skipped.crates, []);
  assert.equal(skipped.move(gone), gone);
  assert.equal(plan({ items: [filed(1, 5)], records: [gone] }).crates[0].name, 'Jazz');
});

test('a sync makes crates from folders only when asked to', async () => {
  const library = fakeLibrary(), crates = new Map();
  library.crates = async () => [...crates.values()];
  library.saveCrates = async (list) => list.forEach((crate) => crates.set(crate.id, crate));
  let isDown = false;
  const fetch = async (address) => {
    if (new URL(address).pathname.endsWith('/folders')) return isDown ? answer({}, 404) : answer({ folders: FOLDERS });
    return answer({ pagination: { pages: 1, items: 2 }, releases: [filed(1, 5), filed(2, 1)] });
  };
  const sync = () => startImport({ username: 'tester', library, changed: () => {}, options: { fetch, wait }, getCover: cover });
  await sync();
  assert.equal(crates.size, 0);
  chooseFolders('tester', true);
  assert.equal(folderChoice('someone').isOn, false);
  isDown = true;
  await sync();
  assert.equal(importState().message, 'Nothing new on Discogs. Your folders couldn’t be read, so crates are as they were. Sync again.');
  isDown = false;
  await sync();
  assert.equal(importState().message, '1 record sorted into crates.');
  const [jazz] = crates.values();
  assert.deepEqual([...library.records.values()].map((record) => record.crateIDs), [[jazz.id], []]);
  await sync();
  assert.equal(importState().message, 'Nothing new on Discogs.');
  // Deleted here.
  crates.delete(jazz.id);
  skipFolder('tester', 5);
  for (const record of library.records.values()) library.records.set(record.id, outOfCrate(record, jazz));
  await sync();
  assert.equal(crates.size, 0);
  chooseFolders('tester', false);
  chooseFolders('tester', true);
  await sync();
  assert.equal(crates.size, 1);
  chooseFolders('tester', false);
});
