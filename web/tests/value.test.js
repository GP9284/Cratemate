import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyDraft, canSave, cleanRecord, newRecord } from '../app/js/records.js';
import { conditionText, discogsSearch, parseAmount, usualCurrency } from '../app/js/value.js';

const draft = (changes) => ({
  artist: 'Artist', title: 'Title', year: '', label: '', catalogueNumber: '', format: '', barcode: '', vinyl: '', notes: '',
  vinylCondition: '', sleeveCondition: '', value: '', valueCurrency: 'GBP', ...changes,
});

test('amounts are read however they are typed', () => {
  const cases = { 25: 25, ' £12.50 ': 12.5, '12,50': 12.5, '1,250': 1250, '1,250.75': 1250.75, '1.250,75': 1250.75, '$ 8': 8, 0: 0 };
  for (const [text, amount] of Object.entries(cases)) assert.equal(parseAmount(text), amount, text);
  assert.equal(parseAmount('  '), null);
  for (const text of ['abc', '-5', '12.345', '1e3', '1,2,3', '99999999']) assert.ok(Number.isNaN(parseAmount(text)), text);
});

test('a record cannot be saved with a value that is not a number', () => {
  assert.ok(canSave(draft({ value: '' })));
  assert.ok(canSave(draft({ value: '30' })));
  assert.ok(!canSave(draft({ value: 'about 30' })));
});

test('a value is saved with its currency and the day it was entered', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const first = applyDraft(newRecord(), draft({ value: '30', vinylCondition: 'NM', sleeveCondition: 'VG+' }));
  assert.deepEqual([first.value, first.valueCurrency, first.valueDate], [30, 'GBP', 1000]);
  assert.equal(conditionText(first), 'Vinyl NM, sleeve VG+');

  // Editing something else leaves the date alone.
  t.mock.timers.setTime(2000);
  const renamed = applyDraft(first, draft({ title: 'New', value: '30' }));
  assert.equal(renamed.valueDate, 1000);
  assert.equal(applyDraft(first, draft({ value: '31' })).valueDate, 2000);
  assert.equal(applyDraft(first, draft({ value: '30', valueCurrency: 'USD' })).valueDate, 2000);

  const cleared = applyDraft(first, draft({ value: '' }));
  assert.deepEqual([cleared.value, cleared.valueCurrency, cleared.valueDate], [null, null, null]);
});

test('a backup keeps a value and condition, and drops ones that make no sense', () => {
  const record = { ...newRecord(), artist: 'A', title: 'T', vinylCondition: 'M', value: 12.5, valueCurrency: 'EUR', valueDate: 5 };
  assert.deepEqual(cleanRecord(JSON.parse(JSON.stringify(record))), record);
  const bad = cleanRecord({ ...record, vinylCondition: 'Lovely', sleeveCondition: 'toString', value: -1 });
  assert.deepEqual([bad.vinylCondition, bad.sleeveCondition, bad.value, bad.valueCurrency], ['', '', null, null]);
  assert.equal(cleanRecord({ ...record, valueCurrency: 'pounds' }).value, null);
});

test('condition reads well with only one grade', () => {
  assert.equal(conditionText({ sleeveCondition: 'G+' }), 'Sleeve G+');
  assert.equal(conditionText({}), '');
});

test('the first currency comes from where the device is set to', () => {
  assert.deepEqual(['en-GB', 'en-US', 'fr-FR', 'ja', 'not a place'].map(usualCurrency), ['GBP', 'USD', 'EUR', 'JPY', 'GBP']);
});

test('Discogs is searched by barcode, or by name without one', () => {
  assert.match(discogsSearch({ barcode: '724385522918', artist: 'Radiohead' }), /\?q=724385522918&type=release$/);
  const byName = new URL(discogsSearch({ artist: 'Miles Davis', title: 'Kind of Blue', catalogueNumber: 'CL 1355' }));
  assert.equal(byName.searchParams.get('q'), 'Miles Davis Kind of Blue CL 1355');
});
