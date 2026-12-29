// Finds a record to add, by its barcode or by searching. Adding by hand is always there too.
import { digitsOf, isBarcode, isSameBarcode } from './barcode.js';
import { byline } from './cover.js';
import { openEditor } from './editor.js';
import { LookupError, coverAddresses, detailsFrom, downloadCover, lookUp } from './lookup.js';
import { scanBarcode } from './scanner.js';
import { h, openDialog } from './ui.js';

/** `records` is the library, for spotting ones already in it. `open` shows one of them. */
export function openFinder({ records, save, open }) {
  let searching = null, barcode = '';
  const owned = (match) => records.find((r) => (r.musicBrainzID ? r.musicBrainzID === match.id : isSameBarcode(r.barcode, match.barcode)));
  const status = h('p', { class: 'status', role: 'status' });
  const results = h('div');
  const field = h('input', {
    id: 'find', type: 'search', enterkeyhint: 'search', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false',
  });

  const edit = (options) => openEditor(null, async (record, cover) => {
    await save(record, cover);
    dialog.close();
  }, options);

  function choose(match) {
    const mine = owned(match);
    edit({
      details: detailsFrom(match, barcode), getCover: () => downloadCover(match),
      note: mine ? 'You already have this record. Saving adds another copy.' : 'Check the details, then save.',
    });
  }

  function resultRow(match) {
    const image = h('img', { alt: '', loading: 'lazy' });
    const addresses = coverAddresses(match, 250);
    const next = () => {
      const address = addresses.shift();
      if (address) image.src = address;
      else image.replaceWith();
    };
    image.addEventListener('error', next);
    next();
    const lines = [
      [match.format, match.year, match.place], [match.label, match.catalogueNumber], [match.detail],
    ].map((parts) => parts.filter(Boolean).join(', ')).filter(Boolean);
    return h('li', {}, h('button', { class: 'match', onclick: () => choose(match) },
      h('div', { class: 'cover plain' }, image),
      h('div', {}, h('strong', {}, match.title), h('b', {}, match.artist), lines.map((line) => h('div', {}, line)),
        owned(match) && h('b', {}, 'In your library'))));
  }

  async function find(text) {
    searching?.abort();
    if (!text.trim()) return;
    const mine = searching = new AbortController();
    barcode = isBarcode(text) ? digitsOf(text) : '';
    // This works without a connection.
    const copies = barcode ? records.filter((r) => isSameBarcode(r.barcode, barcode)) : [];
    results.replaceChildren(...copies.map((record) => h('div', { class: 'owned' },
      h('div', {}, 'Already in your library: ', h('b', {}, record.title), `, ${byline(record)}`),
      h('button', { class: 'outline pill', onclick: () => { dialog.close(); open(record); } }, 'Open it'))));
    status.textContent = 'Searching…';
    try {
      const matches = await lookUp(text, { signal: mine.signal });
      if (mine.signal.aborted) return;
      if (matches.length) {
        status.textContent = matches.length === 1 ? '1 match. Tap it to add it.' : `${matches.length} matches. Tap the one you have.`;
        results.append(h('ul', { class: 'matches' }, matches.map(resultRow)),
          h('p', { class: 'credit' }, 'Details from MusicBrainz. Covers from the Cover Art Archive.'));
      } else {
        status.textContent = barcode
          ? 'That barcode isn’t in the database. Try the artist and title, or add it by hand and the barcode is kept.'
          : 'Nothing found. Check the spelling, try the catalogue number, or add it by hand.';
      }
    } catch (error) {
      if (mine.signal.aborted) return;
      status.textContent = error instanceof LookupError ? error.message : 'The search didn’t work. Try again, or add the record by hand.';
    }
  }

  const dialog = openDialog('screen finder', 'Add a record', [
    h('header', { class: 'bar' }, h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Cancel'), h('h2', {}, 'Add a record')),
    h('div', { class: 'scroller' },
      h('button', { class: 'wide chosen-button', autofocus: true, onclick: async () => {
        const code = await scanBarcode();
        if (!code) return;
        field.value = code;
        find(code);
      } }, 'Scan the barcode'),
      h('form', { class: 'field', onsubmit: (event) => {
        event.preventDefault();
        field.blur();
        find(field.value);
      } }, h('label', { for: 'find' }, 'Or search by artist and title, catalogue number or barcode'),
      h('div', { class: 'row' }, field, h('button', { class: 'wide outline', type: 'submit' }, 'Search'))),
      status, results,
      h('button', { class: 'plain-button', onclick: () => edit(barcode ? { details: { barcode } } : {}) }, 'Add it by hand')),
  ], { onClose: () => searching?.abort() });
}
