import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BackupError, makeBackup, readBackup } from '../app/js/backup.js';
import { newRecord } from '../app/js/records.js';

const photo = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256).buffer;
const thumb = Uint8Array.from([1, 2, 3]).buffer;
const records = [
  { ...newRecord(), artist: 'Björk', title: 'Line\nbreak “quotes”', year: 1993, coverID: 'c1', coverColor: 0x123456, vinyl: 'Red', vinylID: 'v1' },
  { ...newRecord(), artist: 'B', title: 'No cover' },
];

async function read(file) {
  const saved = [];
  const result = await readBackup(file, async (record, pictures) => saved.push({ record, pictures }));
  return { ...result, saved };
}

test('a backup brings back every record and photo', async () => {
  const { restored, missing, saved } = await read(await makeBackup(records, async () => ({ photo, thumb })));
  assert.equal(restored, 2);
  assert.equal(missing, 0);
  assert.deepEqual(saved.map((s) => s.record), records);
  assert.deepEqual(saved[0].pictures.map((p) => p.id), ['c1', 'v1']);
  assert.deepEqual(new Uint8Array(saved[0].pictures[1].photo), new Uint8Array(photo));
  assert.deepEqual(new Uint8Array(saved[0].pictures[0].thumb), new Uint8Array(thumb));
  assert.deepEqual(saved[1].pictures, []);
});

test('a backup that was cut short says what is missing', async () => {
  const whole = await makeBackup(records, async () => ({ photo, thumb }));
  const { restored, missing } = await read(whole.slice(0, whole.size - 20));
  assert.equal(restored, 1);
  assert.equal(missing, 1);
});

test('a damaged photo still brings back the details', async () => {
  const text = (await (await makeBackup(records, async () => ({ photo, thumb }))).text()).replace('"photo":"', '"photo":"*');
  const { saved } = await read(new Blob([text]));
  assert.equal(saved[0].record.artist, 'Björk');
  assert.equal(saved[0].record.coverID, null);
  assert.equal(saved[0].record.vinylID, 'v1');
});

test('the back and each inside photo come back, in order', async () => {
  const gatefold = { ...records[1], backID: 'b1', insideIDs: ['i1', 'i2'] };
  const pictureOf = async (id) => ({ photo: new TextEncoder().encode(`photo of ${id}`).buffer, thumb });
  const { saved } = await read(await makeBackup([gatefold], pictureOf));
  assert.deepEqual(saved[0].record, gatefold);
  assert.deepEqual(saved[0].pictures.map((p) => [p.id, new TextDecoder().decode(p.photo)]),
    [['b1', 'photo of b1'], ['i1', 'photo of i1'], ['i2', 'photo of i2']]);
});

test('an inside photo that is missing or damaged is let go, and the others are kept', async () => {
  const gatefold = { ...records[1], insideIDs: ['i1', 'i2', 'i3'] };
  const file = await makeBackup([gatefold], async (id) => (id === 'i2' ? null : { photo, thumb }));
  const { saved } = await read(file);
  assert.deepEqual(saved[0].record.insideIDs, ['i1', 'i3']);
  assert.deepEqual(saved[0].pictures.map((p) => p.id), ['i1', 'i3']);
});

test('other files are turned away', async () => {
  for (const text of ['', 'hello', '{"app":"Other"}', '{"app":"CrateMate","version":2,"records":0}']) {
    await assert.rejects(read(new Blob([text])), BackupError);
  }
});

test('photos of each side of the vinyl come back, and a damaged one is left out', async () => {
  const record = { ...newRecord(), id: 'r', artist: 'A', title: 'T', vinylID: 'a', sideIDs: { B: 'b', C: 'gone' } };
  const pictures = { a: [1], b: [2] };
  const load = async (id) => pictures[id] && { photo: new Uint8Array(pictures[id]).buffer, thumb: new Uint8Array([9]).buffer };
  const file = await makeBackup([record], load);
  const saved = [];
  await readBackup(file, async (restored, photos) => saved.push({ restored, photos }));
  assert.deepEqual(saved[0].restored.sideIDs, { B: 'b' });
  assert.equal(saved[0].restored.vinylID, 'a');
  assert.deepEqual(saved[0].photos.map((photo) => [photo.id, [...new Uint8Array(photo.photo)]]), [['a', [1]], ['b', [2]]]);
});
