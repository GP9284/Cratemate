import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBackup, readBackup, settingsLine } from '../app/js/backup.js';
import { newRecord } from '../app/js/records.js';
import { applySettings, readSettings } from '../app/js/settings.js';

function storage(start = {}) {
  const kept = new Map(Object.entries(start));
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)), kept };
}

const here = {
  mode: 'wall', sort: 'artist', wallColumns: '4', currency: 'USD', hideValues: 'yes',
  discogsFolders: '{"username":"sam","isOn":true,"skipped":[3]}', discogsLeftOut: '[11,12]',
};

test('a backup carries the settings, but never the Discogs token', async () => {
  const phone = storage({ ...here, discogs: '{"token":"secretsecretsecretsecret","username":"sam"}', discogsSynced: '{}', genresTried: '{}' });
  const records = [{ ...newRecord(), artist: 'A', title: 'T' }];
  const file = new Blob([await makeBackup(records, async () => null), settingsLine(readSettings(phone))]);
  assert.equal((await file.text()).includes('secret'), false);

  const newPhone = storage();
  const result = await readBackup(file, async () => {}, undefined, undefined, (settings) => applySettings(settings, newPhone));
  assert.deepEqual(Object.fromEntries(newPhone.kept), here);
  // The settings aren't counted as a record.
  assert.deepEqual([result.restored, result.missing], [1, 0]);
});

test('what a backup doesn’t say is left as it is, and deletions here are kept', () => {
  const phone = storage({ sort: 'year', hideValues: 'yes', discogsLeftOut: '[5]' });
  applySettings({ mode: 'coverFlow', discogsLeftOut: '[11,5]' }, phone);
  assert.deepEqual(Object.fromEntries(phone.kept), { sort: 'year', hideValues: 'yes', discogsLeftOut: '[5,11]', mode: 'coverFlow' });
});

test('only known settings that make sense are taken from a file', () => {
  const phone = storage();
  applySettings({ discogs: '{"token":"x"}', mode: 7, discogsFolders: '{"skipped":1}', discogsLeftOut: 'nonsense' }, phone);
  applySettings(null, phone);
  assert.deepEqual(Object.fromEntries(phone.kept), { discogsLeftOut: '[]' });
});
