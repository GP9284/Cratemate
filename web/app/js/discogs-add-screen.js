// Putting records that are only in CrateMate into the collection on Discogs.
import { releaseChoices } from './discogs.js';
import { isWaitingForDiscogs } from './records.js';
import { swipeBack } from './swipe.js';
import { count, h, openDialog } from './ui.js';
import { discogsSearch } from './value.js';
import { colorNote, matchRow } from './versions.js';

const picture = (address) => h('div', { class: 'cover plain' }, address && h('img', { alt: '', src: address, loading: 'lazy', referrerpolicy: 'no-referrer' }));
const joined = (...parts) => parts.filter(Boolean).join(', ');

/**
 * Asks which pressing a record is, then adds that one with `add(record, releaseID)`. `skip(record)` stops
 * asking about one that was waiting to be added.
 */
export function openPressings(record, { add, skip, closed }) {
  const stopping = new AbortController();
  const status = h('p', { class: 'status', role: 'status' }, 'Looking on Discogs…');
  const list = h('ul', { class: 'matches' });
  let isAdding = false;

  async function choose(pressing) {
    if (isAdding) return;
    isAdding = true;
    status.textContent = 'Adding it…';
    status.scrollIntoView({ block: 'nearest' });
    try {
      await add(record, pressing.id);
      dialog.close();
    } catch (error) {
      status.textContent = `It wasn’t added. ${error.message}`;
      isAdding = false;
    }
  }

  const dialog = openDialog('screen finder pressings', 'Which pressing is it?', [
    h('header', { class: 'bar' }, h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Back'), h('h2', {}, 'Which pressing?')),
    h('div', { class: 'scroller' },
      h('p', { class: 'album-name' }, h('strong', {}, record.title), h('br'), record.artist),
      isWaitingForDiscogs(record) && skip && h('button', { class: 'wide outline', onclick: async () => {
        try {
          await skip(record);
          dialog.close();
        } catch {
          status.textContent = 'That couldn’t be saved. Try again.';
        }
      } }, 'Don’t add this one'),
      status, list,
      h('p', { class: 'note' }, h('a', { href: discogsSearch(record), target: '_blank', rel: 'noopener noreferrer' }, 'Data provided by Discogs.'))),
  ], {
    onClose: () => {
      stopping.abort();
      closed?.();
    },
  });
  swipeBack(dialog, () => dialog.close());

  releaseChoices(record, { signal: stopping.signal }).then((found) => {
    status.textContent = found.length
      ? 'Tap yours to add it to your collection. The catalogue number is usually on the spine and the label.'
      : 'Discogs has nothing like it. Add it on discogs.com, then tap Sync now.';
    list.replaceChildren(...found.map((pressing) => matchRow(picture(pressing.picture),
      joined(pressing.year, pressing.country) || pressing.title,
      [pressing.title !== record.title && `${pressing.artist}, ${pressing.title}`, colorNote(pressing.vinyl), pressing.format,
        joined(pressing.label, pressing.catalogueNumber)],
      () => choose(pressing))));
  }, (error) => {
    if (!stopping.signal.aborted) status.textContent = error.message;
  });
}

/** A list of records that aren't there, each to add. One whose pressing isn't known is asked about first. */
export function openOnlyHere(records, { add, skip, closed }) {
  const status = h('p', { role: 'status' });
  const row = (record) => {
    const button = h('button', { class: 'outline pill', 'aria-label': `Add ${record.title}`, onclick: async () => {
      if (!record.discogsID) {
        openPressings(record, { add: async (...chosen) => {
          await add(...chosen);
          done('Added');
        }, skip: async (chosen) => {
          await skip(chosen);
          done('Not added');
        } });
        return;
      }
      button.disabled = true;
      button.textContent = 'Adding…';
      status.textContent = '';
      try {
        await add(record, record.discogsID);
        done('Added');
      } catch (error) {
        status.textContent = `“${record.title}” wasn’t added. ${error.message}`;
        button.disabled = false;
        button.textContent = 'Add';
      }
    } }, record.discogsID ? 'Add' : 'Choose');
    const done = (words) => {
      button.disabled = true;
      button.textContent = words;
    };
    return h('li', {}, h('span', {}, h('b', {}, record.title), record.artist), button);
  };

  const dialog = openDialog('sheet only-here', 'Add to Discogs', [
    h('div', { class: 'sheet-head' }, h('h2', {}, 'Add to Discogs'), h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Done')),
    h('div', { class: 'sheet-body' },
      h('p', {}, `${count(records.length, 'record')} to add to your collection there.`),
      status,
      h('div', { class: 'gone' }, h('ul', {}, records.map(row)))),
  ], { onClose: () => closed?.() });
}
