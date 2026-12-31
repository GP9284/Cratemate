// Chooses the picture for a record's sleeve from the ones there are.
import { artworkChoices } from './artwork.js';
import { LookupError } from './lookup.js';
import { swipeBack } from './swipe.js';
import { h, openDialog } from './ui.js';

/** `choose` gets one of `artworkChoices`. */
export function openArtwork(record, { choose }) {
  const stopping = new AbortController();
  const status = h('p', { class: 'status', role: 'status' }, 'Looking for artwork…');
  const grid = h('ul', { class: 'artwork' });
  const dialog = openDialog('screen choosing', 'Artwork', [
    h('header', { class: 'bar' },
      h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Cancel'), h('h2', {}, 'Artwork'), h('span')),
    h('div', { class: 'scroller' }, h('p', {}, `${record.title}, by ${record.artist}`), status, grid),
  ], { onClose: () => stopping.abort() });
  swipeBack(dialog, () => dialog.close());

  const tile = (choice) => {
    const image = h('img', { src: choice.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    const item = h('li', {}, h('button', { onclick: () => {
      dialog.close();
      choose(choice);
    } }, image, h('span', {}, choice.about)));
    image.addEventListener('error', () => item.remove());
    return item;
  };

  artworkChoices(record, { signal: stopping.signal }).then((choices) => {
    grid.replaceChildren(...choices.map(tile), ...(choices.some((each) => each.address) ? [h('li', { class: 'credit' }, 'Data provided by Discogs.')] : []));
    status.textContent = choices.length ? 'Tap the one that matches your sleeve.'
      : 'No artwork was found. Check the artist and title, or photograph the sleeve.';
  }).catch((error) => {
    if (stopping.signal.aborted) return;
    status.textContent = error instanceof LookupError ? 'The record database couldn’t be reached. Check your connection and try again.'
      : 'The artwork couldn’t be looked up. Try again.';
  });
}
