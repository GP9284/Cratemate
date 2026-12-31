import assert from 'node:assert/strict';
import { test } from 'node:test';
import { artworkFor } from '../app/js/artwork.js';
import { outOfCrate } from '../app/js/crate-list.js';
import { importState, settleGone, startImport, stopImport } from '../app/js/discogs-import.js';
import { planFolders } from '../app/js/discogs-map.js';
import {
  barcodeReleases, bringBack, chooseFolders, collectionPictures, connect, discogsAccount, findRelease, folderChoice, lastSync, leaveOut, marketPrice, releaseForNew,
  searchPictures, skipFolder,
} from '../app/js/discogs.js';
import { cleanRecord, newRecord, photoPages, shownDiscogsCover } from '../app/js/records.js';

const saved = new Map();
globalThis.localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: (k) => saved.delete(k) };
const { priceText } = await import('../app/js/discogs-panel.js');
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
const picture = (id) => `https://i.discogs.com/${id}.jpg`;

test('every page is imported with its pictures, and running again adds nothing', async () => {
  const library = fakeLibrary(), pages = [[entry(1), entry(2)], [entry(3)]];
  const fetch = async (address) => answer({ pagination: { pages: 2, items: 3 }, releases: pages[Number(new URL(address).searchParams.get('page')) - 1] });
  const run = () => startImport({ username: 'tester', library, changed: () => {}, options: { fetch, wait } });
  await run();
  assert.equal(importState().message, '3 records added.');
  assert.deepEqual([...library.records.values()].map((r) => r.discogsCover), [1, 2, 3].map(picture));
  await run();
  assert.equal(importState().message, 'Nothing new on Discogs.');
});

test('a stopped import says so, and the next one finishes it', async () => {
  const library = fakeLibrary(), { save } = library;
  const fetch = async () => answer({ pagination: { pages: 1, items: 3 }, releases: [entry(1), entry(2), entry(3)] });
  const run = () => startImport({ username: 'tester', library, changed: () => {}, options: { fetch, wait } });
  library.save = async (record) => {
    await save(record);
    if (library.records.size === 2) stopImport();
  };
  await run();
  assert.equal(importState().message, 'Stopped. 2 records added so far. Sync again to carry on.');
  assert.equal(importState().isRunning, false);
  library.save = save;
  await run();
  assert.equal(library.records.size, 3);
});

test('a sync links the pictures of records that came in before they were shown', async () => {
  const library = fakeLibrary(), items = [entry(1), entry(2)];
  items[1].basic_information.cover_image = 'https://st.discogs.com/abc/images/spacer.gif';
  const fetch = async () => answer({ pagination: { pages: 1, items: 2 }, releases: items });
  const run = () => startImport({ username: 'tester', library, changed: () => {}, options: { fetch, wait } });
  await run();
  for (const [id, record] of library.records) {
    const { discogsCover, ...old } = record;
    library.records.set(id, old);
  }
  await run();
  assert.equal(importState().message, '1 picture added.');
  assert.deepEqual([...library.records.values()].map((r) => r.discogsCover), [picture(1), '']);
  assert.deepEqual([...await collectionPictures('tester', { fetch, wait })], [[1, picture(1)], [2, '']]);
});

test('with Discogs connected its picture is linked to, and without it the archive is asked', async () => {
  const fetch = async (address) => {
    if (address.includes('api.discogs.com')) {
      return answer({ results: [{ id: 7, title: 'Band - Album', cover_image: picture(7) }, { id: 8, title: 'Band - Album', cover_image: picture(7) }] });
    }
    return { ok: true, status: 200, blob: async () => 'from the archive' };
  };
  const record = { ...newRecord(), artist: 'Band (3)', title: 'Album (Remastered)', musicBrainzID: 'a' };
  const account = localStorage.getItem('discogs');
  localStorage.removeItem('discogs');
  assert.equal(await artworkFor(record, { fetch, wait }), 'from the archive');
  assert.deepEqual(await searchPictures(record, { fetch, wait }), []);
  localStorage.setItem('discogs', JSON.stringify({ token: TOKEN, username: 'tester' }));
  assert.equal(await artworkFor(record, { fetch, wait }), picture(7));
  assert.deepEqual(await searchPictures(record, { fetch, wait }), [{ address: picture(7), about: 'Another pressing' }]);
  localStorage.setItem('discogs', account);
});

test('only a Discogs address is kept or shown, and a picture kept here comes first', () => {
  const record = { ...newRecord(), id: 'a', artist: 'Band', title: 'Album', discogsCover: picture(1) };
  assert.equal(shownDiscogsCover(record), picture(1));
  assert.deepEqual(photoPages(record), [{ id: picture(1), address: picture(1), side: 'front', title: 'Front' }]);
  assert.equal(shownDiscogsCover({ ...record, coverID: 'mine' }), '');
  assert.equal(shownDiscogsCover({ ...record, isCoverRemoved: true }), '');
  assert.equal(cleanRecord(record).discogsCover, picture(1));
  assert.equal(cleanRecord({ ...record, discogsCover: 'https://example.com/a.jpg' }).discogsCover, null);
  assert.equal(cleanRecord({ ...record, discogsCover: '' }).discogsCover, '');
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
  shop.sync = (library) => startImport({ username: 'tester', library, changed: () => {}, options: { fetch: shop.fetch, wait } });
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
  assert.equal(library.records.get(first.id).discogsCover, picture(1));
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
  const sync = () => startImport({ username: 'tester', library, changed: () => {}, options: { fetch, wait } });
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

test('a barcode is looked up with and without its zero, once Discogs is connected', async () => {
  const asked = [];
  const result = { id: 7, title: 'Band (2)* - Album - Live', year: '1977', country: 'UK', label: ['Label (3)'], catno: 'none', format: ['Vinyl', 'LP'], cover_image: picture(7) };
  const fetch = async (address) => {
    const code = new URL(address).searchParams.get('barcode');
    asked.push(code);
    return answer({ results: code.length === 13 ? [result] : [result, { id: 8, title: 'Band - Album' }] });
  };
  const account = localStorage.getItem('discogs');
  localStorage.removeItem('discogs');
  assert.deepEqual(await barcodeReleases('042282238126', { fetch, wait }), []);
  assert.deepEqual(asked, []);
  localStorage.setItem('discogs', JSON.stringify({ token: TOKEN, username: 'tester' }));
  assert.deepEqual(await barcodeReleases('042282238126', { fetch, wait }), [{
    id: 7, artist: 'Band', title: 'Album - Live', year: 1977, country: 'UK', label: 'Label', catalogueNumber: '', format: 'LP', vinyl: '', picture: picture(7),
  }, { id: 8, artist: 'Band', title: 'Album', year: null, country: '', label: '', catalogueNumber: '', format: '', vinyl: '', picture: '' }]);
  assert.deepEqual(asked, ['042282238126', '0042282238126']);
  localStorage.setItem('discogs', account ?? 'null');
});

test('a release fills in a new record, with its songs and picture', async () => {
  const release = {
    id: 7, title: 'Album', year: 1977, country: 'UK', genres: ['Rock'], artists: [{ name: 'Band (2)' }], formats: [{ name: 'Vinyl', qty: '1', descriptions: ['LP'] }],
    tracklist: [{ position: 'A1', title: 'Song', duration: '3:00', type_: 'track' }], identifiers: [{ type: 'Barcode', value: '0 42282 23812 6' }],
    images: [{ type: 'secondary', uri: picture(1) }, { type: 'primary', uri: picture(2) }],
  };
  const details = await releaseForNew(7, { fetch: async () => answer(release), wait });
  assert.deepEqual([details.artist, details.title, details.format, details.genres, details.discogsID, details.discogsCover, details.barcode, details.country],
    ['Band', 'Album', 'LP', ['Rock'], 7, picture(2), '042282238126', 'UK']);
  assert.equal(details.tracks[0].title, 'Song');
  assert.equal(details.discogsInstanceID, undefined);
});

test('a price says it is an estimate or an asking price, and when it was checked', () => {
  assert.match(priceText({ isSuggested: true, value: 12, currency: 'GBP' }, 'NM'), /about .*12.*Near Mint copy\. An estimate, checked just now\.$/);
  assert.match(priceText({ isSuggested: false, count: 3, value: 9, currency: 'GBP' }), /^3 for sale, from .*9.*Asking prices, checked just now\.$/);
  assert.equal(priceText({ isSuggested: false, count: 0 }), 'None for sale when checked just now.');
});

