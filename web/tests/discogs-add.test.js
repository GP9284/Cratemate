import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { addToCollection, chooseAddingNew, isAddingNew, leftOut, releaseChoices } from '../app/js/discogs.js';
import { sendToDiscogs } from '../app/js/discogs-import.js';
import { cleanRecord, isOnlyHere, isWaitingForDiscogs, newRecord } from '../app/js/records.js';

const saved = new Map();
globalThis.localStorage = {
  getItem: (key) => saved.get(key) ?? null,
  setItem: (key, value) => saved.set(key, String(value)),
  removeItem: (key) => saved.delete(key),
};
beforeEach(() => {
  saved.clear();
  saved.set('discogs', JSON.stringify({ token: 'x'.repeat(40), username: 'some one' }));
});

/** A collection that can be added to, and the requests made of it. */
function discogs(copies = [], { failAdding = false, during = () => {} } = {}) {
  const asked = [];
  let number = 100;
  const reply = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
  return {
    asked, copies,
    options: {
      wait: async () => {},
      async fetch(address, { method, headers }) {
        const path = address.replace('https://api.discogs.com', '');
        asked.push(`${method} ${path}`);
        assert.equal(headers.Authorization, `Discogs token=${'x'.repeat(40)}`);
        const release = Number(path.split('/').at(-1));
        if (method === 'GET') return reply({ releases: copies.filter((copy) => copy.release === release) });
        await during();
        if (failAdding) return reply({}, 500);
        number += 1;
        copies.push({ release, instance_id: number });
        return reply({ instance_id: number }, 201);
      },
    },
  };
}

/** The part of the library that adding needs. */
function library(...records) {
  const held = new Map(records.map((record) => [record.id, record]));
  return {
    held,
    load: async (id) => (held.has(id) ? { ...held.get(id) } : undefined),
    all: async () => [...held.values()],
    save: async (record) => { held.set(record.id, record); },
  };
}
const record = (id, more) => ({ ...newRecord(), id, artist: 'A', title: 'T', discogsPending: true, ...more });

test('a record is added to the collection', async () => {
  const there = discogs();
  assert.deepEqual(await addToCollection(7, new Set(), there.options), { instanceID: 101, isNew: true });
  assert.deepEqual(there.asked, ['GET /users/some%20one/collection/releases/7', 'POST /users/some%20one/collection/folders/1/releases/7']);
});

test('a copy that is there already is taken rather than added again, unless a record has it', async () => {
  const there = discogs([{ release: 7, instance_id: 5 }]);
  assert.deepEqual(await addToCollection(7, new Set(), there.options), { instanceID: 5, isNew: false });
  assert.equal(there.asked.length, 1);
  assert.deepEqual(await addToCollection(7, new Set([5]), there.options), { instanceID: 101, isNew: true });
});

test('an addition with no answer is not sent twice', async () => {
  const there = discogs([], { failAdding: true });
  await assert.rejects(addToCollection(7, new Set(), there.options));
  assert.equal(there.asked.filter((each) => each.startsWith('POST')).length, 1);
});

test('which copy it is gets noted on the record', async () => {
  const there = discogs(), mine = record('a', { notes: 'kept' }), shelf = library(mine);
  const added = await sendToDiscogs(mine, 7, shelf, there.options);
  assert.deepEqual(added, { changes: { discogsID: 7, discogsInstanceID: 101, discogsPending: false }, isNew: true });
  const now = shelf.held.get('a');
  assert.deepEqual([now.discogsInstanceID, now.discogsID, now.notes, isWaitingForDiscogs(now), isOnlyHere(now)], [101, 7, 'kept', false, false]);
  // Asked again, nothing more happens.
  assert.equal(await sendToDiscogs(mine, 7, shelf, there.options), null);
  assert.equal(there.copies.length, 1);
});

test('two copies of one record, sent together, get a copy each', async () => {
  const there = discogs(), first = record('a'), second = record('b'), shelf = library(first, second);
  await Promise.all([sendToDiscogs(first, 7, shelf, there.options), sendToDiscogs(second, 7, shelf, there.options)]);
  assert.deepEqual([shelf.held.get('a').discogsInstanceID, shelf.held.get('b').discogsInstanceID], [101, 102]);
});

test('a failure leaves the record waiting, and the next one still goes', async () => {
  const first = record('a'), second = record('b'), shelf = library(first, second);
  const failing = sendToDiscogs(first, 7, shelf, discogs([], { failAdding: true }).options);
  const next = sendToDiscogs(second, 8, shelf, discogs().options);
  await assert.rejects(failing);
  await next;
  assert.equal(isWaitingForDiscogs(shelf.held.get('a')), true);
  assert.equal(shelf.held.get('b').discogsID, 8);
});

test('one deleted while being added is not brought back, here or by a sync', async () => {
  const mine = record('a'), shelf = library(mine);
  const there = discogs([], { during: () => shelf.held.delete('a') });
  assert.equal(await sendToDiscogs(mine, 7, shelf, there.options), null);
  assert.equal(shelf.held.size, 0);
  assert.deepEqual([...leftOut()], [101]);
});

test('adding is on unless turned off', () => {
  assert.equal(isAddingNew(), true);
  chooseAddingNew(false);
  assert.equal(isAddingNew(), false);
});

test('samples are never added, and a backup keeps what is waiting', () => {
  assert.equal(isWaitingForDiscogs(record('a', { isSample: true })), false);
  assert.equal(cleanRecord(record('a')).discogsPending, true);
  assert.equal('discogsPending' in cleanRecord({ ...newRecord(), id: 'b', artist: 'A', title: 'T' }), false);
});

test('the pressings to choose from are the vinyl ones found by barcode, then by name, ten at most', async () => {
  const searched = [];
  const result = (id) => ({ id, title: 'A - T', year: '1977', format: ['Vinyl', 'LP'] });
  const found = await releaseChoices({ artist: 'A', title: 'T', barcode: '123456789012' }, {
    wait: async () => {},
    async fetch(address) {
      const query = new URL(address).searchParams;
      assert.equal(query.get('format'), 'Vinyl');
      searched.push(query.get('barcode') ? 'barcode' : 'name');
      const results = query.get('barcode') ? [result(1), result(2)] : Array.from({ length: 12 }, (_, i) => result(i + 2));
      return { ok: true, status: 200, json: async () => ({ results }) };
    },
  });
  assert.deepEqual(searched, ['barcode', 'name']);
  assert.deepEqual(found.map((each) => each.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});
