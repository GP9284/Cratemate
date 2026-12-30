import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newRecord } from '../app/js/records.js';
import { shareChoices, shareContent, shareText } from '../app/js/share-card.js';

const record = {
  ...newRecord(), title: 'Rumours', artist: 'Fleetwood Mac', year: 1977,
  rating: 4, value: 20, valueCurrency: 'GBP', notes: '  From Dad  ', discogsID: 249504,
};
const names = (each) => shareChoices(each).map(([name]) => name);

test('nothing personal goes on a card unless it is asked for', () => {
  const content = shareContent(record, new Set());
  assert.deepEqual(content, { title: 'Rumours', byline: 'Fleetwood Mac, 1977', rating: null, value: '', notes: '', link: '' });
  assert.equal(shareText(content), 'Rumours. Fleetwood Mac, 1977');
});

test('what is asked for goes on', () => {
  const content = shareContent(record, new Set(['rating', 'value', 'notes', 'link']));
  assert.equal(content.rating, 4);
  assert.match(content.value, /^Worth about .*20/);
  assert.equal(content.notes, 'From Dad');
  assert.equal(content.link, 'https://www.discogs.com/release/249504');
  assert.match(shareText(content), /4 stars\. Worth about .*From Dad$/);
  assert.ok(!shareText(content).includes('discogs'));
});

test('only what a record has can be chosen', () => {
  assert.deepEqual(names(record), ['rating', 'value', 'notes', 'link']);
  const bare = { ...newRecord(), title: 'Demo', artist: 'Band', notes: '   ' };
  assert.deepEqual(names(bare), []);
  const content = shareContent(bare, new Set(['rating', 'value', 'notes', 'link']));
  assert.deepEqual(content, { title: 'Demo', byline: 'Band', rating: null, value: '', notes: '', link: '' });
});
