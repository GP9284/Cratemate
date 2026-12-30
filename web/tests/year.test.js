import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newRecord } from '../app/js/records.js';
import { cardBlocks, cardText, offeredYear, yearReview, yearsOf } from '../app/js/year.js';

const date = (year, month, day, hour = 12) => new Date(year, month - 1, day, hour).getTime();
const record = (title, artist = 'Portishead', extra = {}) => ({ ...newRecord(), id: title, title, artist, dateAdded: date(2020, 1, 1), ...extra });
let ids = 0;
const play = ({ id, title, artist }, when, sides = ['A', 'B']) => ({ id: `p${ids++}`, recordID: id, date: when, sides, title, artist });
const listed = (entries) => entries.map((entry) => entry.title);

/** Each card as a few words, to compare. */
const summary = (cards) => cards.map((card) => ({
  totals: () => `totals ${card.plays} ${card.sides} ${card.records}`,
  topRecord: () => `record ${card.played.title} ${card.played.count}`,
  topArtist: () => `artist ${card.name} ${card.count}`,
  topGenre: () => `genre ${card.name} ${card.count}`,
  topSide: () => `side ${card.played.title} ${card.side} ${card.count}`,
  oneSided: () => `oneSided ${card.count} ${card.sides.map((each) => each.played.title + each.side)}`,
  busiestMonth: () => `month ${card.month + 1} ${card.plays}`,
  streak: () => `streak ${card.days} from ${card.first}`,
  added: () => `added ${card.count} ${listed(card.top)}`,
  unplayed: () => `unplayed ${card.count} ${listed(card.records)}`,
})[card.type]());

const dummy = record('Dummy', 'Portishead', { genres: ['Trip Hop'] });
const third = record('Third', 'Portishead', { genres: ['trip hop', 'Rock'] });
const blue = record('Blue Lines', 'Massive Attack', { dateAdded: date(2025, 2, 1) });
const full = [
  ...[1, 2, 3].map((day) => play(dummy, date(2025, 3, day), ['B'])), play(third, date(2025, 3, 10)), play(blue, date(2025, 6, 1)),
  // Another year's plays don't count.
  play(dummy, date(2024, 6, 1)),
];

test('a full year', () => {
  const cards = yearReview(2025, full, [dummy, third, blue, record('Mezzanine', 'Massive Attack')]);
  assert.deepEqual(summary(cards), [
    'totals 5 7 3', 'record Dummy 3', 'artist Portishead 4', 'genre Trip Hop 4', 'side Dummy B 3', 'oneSided 1 DummyB',
    'month 3 4', 'streak 3 from 2025-03-01', 'added 1 Blue Lines', 'unplayed 1 Mezzanine',
  ]);
});

test('a year with one play only has what makes sense, and one with none is empty', () => {
  assert.deepEqual(summary(yearReview(2025, [play(dummy, date(2025, 5, 5))], [dummy])), ['totals 1 2 1']);
  assert.deepEqual(yearReview(2025, [play(dummy, date(2024, 5, 5))], [dummy]), []);
});

test('ties go to the latest, then the name', () => {
  const a = record('A', 'One'), b = record('B', 'Two'), late = record('Late', 'Three');
  const plays = [b, a].flatMap((each) => [play(each, date(2025, 1, 1), ['A']), play(each, date(2025, 1, 5), ['A'])]);
  const cards = () => summary(yearReview(2025, plays, [a, b, late]));
  for (const expected of ['record A 2', 'artist One 2', 'side A A 2']) assert.ok(cards().includes(expected), expected);
  plays.push(play(late, date(2025, 1, 1), ['A']), play(late, date(2025, 2, 1), ['A']));
  for (const expected of ['record Late 2', 'artist Three 2']) assert.ok(cards().includes(expected), expected);
});

test('the year changes at midnight where the user is', () => {
  const late = play(dummy, new Date(2025, 11, 31, 23, 30).getTime());
  assert.deepEqual(yearsOf([late]), [2025]);
  assert.equal(yearReview(2025, [late], []).length, 1);
  assert.equal(yearReview(2026, [late], []).length, 0);
});

test('a run of days crosses months and clock changes', () => {
  const plays = [date(2025, 3, 29, 23), date(2025, 3, 30, 0), date(2025, 3, 31), date(2025, 4, 1, 0)].map((when) => play(dummy, when));
  assert.ok(summary(yearReview(2025, plays, [dummy])).includes('streak 4 from 2025-03-29'));
});

test('deleted records still count, and ones bought later are not missed', () => {
  const sold = record('Sold');
  const plays = [play(sold, date(2025, 1, 1)), play(sold, date(2025, 4, 1))];
  const cards = summary(yearReview(2025, plays, [record('Bought later', 'X', { dateAdded: date(2026, 1, 1) })]));
  assert.ok(cards.includes('record Sold 2'));
  assert.ok(!cards.some((card) => card.startsWith('unplayed') || card.startsWith('added')));
});

test('it is offered only in December', () => {
  assert.equal(offeredYear(date(2025, 11, 30, 23)), null);
  assert.equal(offeredYear(date(2025, 12, 1, 0)), 2025);
  assert.equal(offeredYear(date(2026, 1, 1, 0)), null);
});

test('every card can be drawn and read out, and none says what anything is worth', () => {
  const valued = { ...dummy, value: 123, valueCurrency: 'GBP' };
  const cards = yearReview(2025, full, [valued, third, blue, record('Mezzanine')]);
  const read = cards.map((card) => cardText(cardBlocks(card, 2025, false)));
  assert.equal(read.length, 10);
  assert.ok(read.every((words) => words.length > 10));
  assert.ok(!read.join(' ').includes('123'));
  assert.match(read[0], /^Your 2025 in records\. 5 plays\. 7 sides\. 3 different records\. Dummy by Portishead/);
  assert.match(cardText(cardBlocks(cards[0], 2025, true)), /^Your 2025 so far/);
});
