import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BackupError, makeBackup, readBackup } from '../app/js/backup.js';
import { newRecord } from '../app/js/records.js';

const photo = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256).buffer;
const thumb = Uint8Array.from([1, 2, 3]).buffer;
const records = [
  { ...newRecord(), artist: 'Björk', title: 'Line\nbreak “quotes”', year: 1993, coverID: 'c1', coverColor: 0x123456 },
  { ...newRecord(), artist: 'B', title: 'No cover' },
];

async function read(file) {
  const saved = [];
  const result = await readBackup(file, async (record, cover) => saved.push({ record, cover }));
  return { ...result, saved };
}

test('a backup brings back every record and photo', async () => {
  const { restored, missing, saved } = await read(await makeBackup(records, async () => ({ photo, thumb })));
  assert.equal(restored, 2);
  assert.equal(missing, 0);
  assert.deepEqual(saved.map((s) => s.record), records);
  assert.deepEqual(new Uint8Array(saved[0].cover.photo), new Uint8Array(photo));
  assert.deepEqual(new Uint8Array(saved[0].cover.thumb), new Uint8Array(thumb));
  assert.equal(saved[1].cover, null);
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
});

test('other files are turned away', async () => {
  for (const text of ['', 'hello', '{"app":"Other"}', '{"app":"CrateMate","version":2,"records":0}']) {
    await assert.rejects(read(new Blob([text])), BackupError);
  }
});
