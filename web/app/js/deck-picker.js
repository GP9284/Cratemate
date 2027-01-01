// Drawing a turntable, and choosing which one.
import { DECKS, deckDrawing } from './decks.js';
import { h, openDialog } from './ui.js';

/** Draws deck `id` round the record that's already in `plinth`, which carries on turning. */
export function dress(plinth, id) {
  const { base, arm } = deckDrawing(id), drawings = h('div');
  drawings.innerHTML = base + arm;
  plinth.querySelectorAll(':scope > svg').forEach((old) => old.remove());
  plinth.className = `np-plinth deck-${id}`;
  plinth.prepend(drawings.firstChild);
  plinth.append(drawings.firstChild);
}

/** A sheet showing each one with a record on it. `vinyl` is the record's background, and `choose(id)` takes the pick. */
export function openDecks({ current, vinyl, choose }) {
  const dialog = openDialog('sheet', 'Turntable', [
    h('div', { class: 'sheet-head' }, h('h2', {}, 'Turntable'), h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Done')),
    h('div', { class: 'deck-choices' }, Object.entries(DECKS).map(([id, { name }]) => {
      const plinth = h('div', {}, h('div', { class: 'np-record' }, h('div', { class: 'np-disc', style: { 'background-image': vinyl } }, h('i'))));
      dress(plinth, id);
      return h('button', { class: 'deck-choice', 'aria-pressed': String(id === current), onclick: () => {
        choose(id);
        dialog.close();
      } }, h('div', { 'aria-hidden': 'true' }, plinth), h('span', {}, name));
    })),
  ]);
}
