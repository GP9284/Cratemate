import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DECKS, chooseDeck, chosenDeck, deckDrawing } from '../app/js/decks.js';

const storage = () => {
  const kept = new Map();
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
};

test('each maker has a deck, and each deck a drawing and an arm', () => {
  const names = Object.values(DECKS).map((deck) => deck.name).join('|');
  for (const maker of ['Technics', 'Rega', 'Pro-Ject', 'Audio-Technica', 'Fluance']) assert.match(names, new RegExp(maker));
  for (const id of Object.keys(DECKS)) {
    const { base, arm } = deckDrawing(id);
    assert.match(base, /class="platter"/);
    // The arm, and its shadow.
    assert.equal(arm.match(/class="arm"/g).length, 2);
    assert.doesNotMatch(base + arm, /undefined/);
  }
});

test('the chosen deck is remembered, and anything unknown is the wooden one', () => {
  const phone = storage();
  assert.equal(chosenDeck(phone), 'crate');
  chooseDeck('rega', phone);
  assert.equal(chosenDeck(phone), 'rega');
  for (const unknown of ['gramophone', 'constructor']) {
    chooseDeck(unknown, phone);
    assert.equal(chosenDeck(phone), 'crate');
  }
});
