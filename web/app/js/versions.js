// Chooses which version of an album someone has.
import { LookupError, coverAddresses, lookUpVersions } from './lookup.js';
import { swipeBack } from './swipe.js';
import { h, openDialog } from './ui.js';
import { discBackground, saysColor } from './vinyl.js';

/** A cover from the internet, trying each address in turn. */
export function remoteCover(match) {
  const image = h('img', { alt: '', loading: 'lazy' });
  const addresses = coverAddresses(match, 250);
  const next = () => {
    const address = addresses.shift();
    if (address) image.src = address;
    else image.remove();
  };
  image.addEventListener('error', next);
  next();
  return h('div', { class: 'cover plain' }, image);
}

/** A line for a search result saying what colour the vinyl is, with a dot of it, or that it isn't said. */
export function colorNote(vinyl) {
  if (!saysColor(vinyl)) return vinyl ? `${vinyl} (colour not listed)` : 'Vinyl colour not listed';
  return h('span', { class: 'vinyl-color' },
    h('span', { class: 'disc-dot', 'aria-hidden': 'true', style: { 'background-image': discBackground(vinyl) } }),
    h('span', {}, /vinyl|disc/i.test(vinyl) ? vinyl : `Vinyl: ${vinyl}`));
}

/** A row to tap, with lines of details. */
export const matchRow = (cover, title, lines, onclick) => h('li', {}, h('button', { class: 'match', onclick }, cover,
  h('div', {}, h('strong', {}, title), lines.filter(Boolean).map((line) => h('div', {}, line)))));

const joined = (...parts) => parts.filter(Boolean).join(', ');

/**
 * `album` is { albumID, title, artist, versions }, where `versions` are ones that already match, and go first.
 * `note(version)` can add a line. `choose` gets a version, or null for "not sure".
 */
export function openVersions(album, { note = () => '', choose }) {
  const stopping = new AbortController();
  const status = h('p', { class: 'status', role: 'status' }, 'Finding every version…');
  const list = h('ul', { class: 'matches' });
  const row = (version) => matchRow(remoteCover(version), joined(version.year, version.place) || 'Date unknown', [
    version.format, joined(version.label, version.catalogueNumber), version.detail && h('b', {}, version.detail),
    version.barcode && `Barcode ${version.barcode}`, h('b', {}, note(version)),
  ], () => choose(version));

  const known = new Set(album.versions.map((version) => version.id));
  function show(others) {
    list.replaceChildren(
      ...(album.versions.length && others.length ? [h('li', { class: 'group' }, 'Closest to what you looked for')] : []), ...album.versions.map(row),
      ...(album.versions.length && others.length ? [h('li', { class: 'group' }, 'Every other version')] : []), ...others.map(row),
    );
  }
  async function load() {
    try {
      const all = await lookUpVersions(album.albumID, { signal: stopping.signal });
      const others = all.filter((version) => !known.has(version.id));
      show(others);
      const total = known.size + others.length;
      status.textContent = total ? `${total} ${total === 1 ? 'version' : 'versions'} on vinyl. The catalogue number is usually on the spine and the label.` : 'No vinyl versions were found.';
    } catch (error) {
      if (stopping.signal.aborted) return;
      status.textContent = error instanceof LookupError ? 'The other versions couldn’t be loaded. Try again in a minute.' : 'Something went wrong. Try again.';
    }
  }

  const dialog = openDialog('screen finder', 'Which version do you have?', [
    h('header', { class: 'bar' }, h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Back'), h('h2', {}, 'Which version?')),
    h('div', { class: 'scroller' }, h('p', { class: 'album-name' }, h('strong', {}, album.title), h('br'), album.artist),
      h('button', { class: 'wide outline', onclick: () => choose(null) }, 'I’m not sure'), status, list),
  ], { onClose: () => stopping.abort() });
  swipeBack(dialog, () => dialog.close());
  show([]);
  if (album.albumID) load();
  else status.textContent = '';
  return dialog;
}
