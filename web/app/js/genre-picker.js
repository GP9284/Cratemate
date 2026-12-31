// Picking genres: the buttons in the editor, and the screen for records that still need one.
import { byline, coverElement, loadCover, unloadCover } from './cover.js';
import { GENRES } from './genres.js';
import { sortRecords } from './records.js';
import { swipeBack } from './swipe.js';
import { h, icon, openDialog } from './ui.js';

/** A button for each genre. `has(genre)` says which are pressed. Call `draw` when that changes. */
export function genreChips(has, pick) {
  const buttons = GENRES.map((genre) => h('button', { class: 'outline pill', type: 'button', onclick: () => pick(genre) }, genre));
  return {
    element: h('div', { class: 'genre-chips', role: 'group', 'aria-label': 'Genres to pick' }, buttons),
    draw() {
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(has(GENRES[i]))));
    },
  };
}

/** `records` have no genre. `save(record, genre)` gives one its genre, and `changed` follows closing. */
export function openNeedGenre({ records, save, changed }) {
  const covers = new Map();
  const rows = sortRecords(records, 'artist').map((record) => {
    const cover = coverElement(record);
    covers.set(cover, record);
    const select = h('select', { 'aria-label': `Genre of ${record.title} by ${record.artist}`, onchange: async () => {
      if (!select.value) return;
      try {
        await save(record, select.value);
      } catch {
        select.value = '';
        alert('That couldn’t be saved. Try again.');
      }
    } }, h('option', { value: '' }, 'Choose a genre'), GENRES.map((genre) => h('option', { value: genre }, genre)));
    return h('li', {}, cover, h('span', {}, h('strong', {}, record.title), byline(record), select));
  });
  const scroller = h('div', { class: 'scroller' }, h('h2', {}, 'Genres'),
    h('p', {}, 'No genre was found for these. Choose one for each, so crates can fill themselves.'),
    h('ul', { class: 'ticks needing' }, rows));
  // Only the covers near the screen are held.
  const watcher = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    (isIntersecting ? loadCover : unloadCover)(target, covers.get(target));
  }), { root: scroller, rootMargin: '400px' });

  const dialog = openDialog('screen choosing', 'Records that need a genre', [
    h('header', { class: 'bar' }, h('button', { class: 'outline pill', onclick: () => dialog.close() }, icon('back'), 'Back to library')),
    scroller,
    h('footer', { class: 'bar' }, h('button', { class: 'wide chosen-button', onclick: () => dialog.close() }, 'Done')),
  ], {
    onClose() {
      watcher.disconnect();
      changed();
    },
  });
  swipeBack(dialog, () => dialog.close());
  covers.forEach((record, cover) => watcher.observe(cover));
}
