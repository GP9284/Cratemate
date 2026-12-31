// Finds a record to add: by its barcode, by a photo, or by searching. Adding by hand is always there too.
import { digitsOf, isBarcode, isSameBarcode } from './barcode.js';
import { byline } from './cover.js';
import { openEditor } from './editor.js';
import { viewsForReading, readPhoto } from './images.js';
import { artworkFor } from './artwork.js';
import { barcodeReleases, discogsAccount, releaseForNew } from './discogs.js';
import { LookupError, detailsFrom, groupByAlbum, lookUp, lookUpWords } from './lookup.js';
import { readWords } from './read-words.js';
import { scanBarcode } from './scanner.js';
import { swipeBack } from './swipe.js';
import { h, openDialog } from './ui.js';
import { colorNote, matchRow, openVersions, remoteCover } from './versions.js';

/** Details to fill in when someone isn't sure which version they have. */
function unsureDetails(album, barcode = '') {
  const years = album.versions.map((version) => version.year).filter(Boolean);
  return { title: album.title, artist: album.artist, year: years.length ? Math.min(...years) : null, barcode, albumID: album.albumID };
}

/** A picture shown from Discogs, over the drawn record that stays if it can't be had. */
function linkedPicture(address) {
  const image = address && h('img', { src: address, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  if (image) image.addEventListener('error', () => image.remove());
  return h('div', { class: 'cover plain' }, image);
}

/** `records` is the library, for spotting ones already in it. `open` shows one of them. */
export function openFinder({ records, save, open }) {
  let searching = null, barcode = '', isOpening = false;
  const owned = (match) => records.find((r) => (r.musicBrainzID ? r.musicBrainzID === match.id : isSameBarcode(r.barcode, match.barcode)));
  const status = h('p', { class: 'status', role: 'status' });
  const results = h('div');
  const field = h('input', {
    id: 'find', type: 'search', enterkeyhint: 'search', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false',
  });
  const picker = h('input', { type: 'file', accept: 'image/*', class: 'file', onchange: (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (file) search((signal) => fromPhoto(file, signal));
  } });

  const edit = (options, versions) => openEditor(null, async (record, pictures) => {
    await save(record, pictures);
    versions?.close();
    dialog.close();
  }, options);

  function choose(album) {
    const versions = openVersions(album, {
      note: (version) => (owned(version) ? 'In your library' : ''),
      choose: (version) => edit({
        details: version ? detailsFrom(version, barcode) : unsureDetails(album, barcode),
        getCover: () => artworkFor({
          artist: album.artist, title: album.title, albumID: album.albumID, musicBrainzID: version?.id ?? null,
          catalogueNumber: version?.catalogueNumber, year: version?.year, barcode: barcode || version?.barcode,
        }),
        note: version && owned(version) ? 'You already have this record. Saving adds another copy.' : 'Check the details, then save.',
      }, versions),
    });
  }

  /** What colours the pressings found by a barcode are, where any say. */
  function colorsOf(album) {
    const colors = [...new Set(album.versions.map((version) => detailsFrom(version).vinyl).filter(Boolean))];
    return colors.length > 1 ? colors.join('; ') : colorNote(colors[0]);
  }

  function show(matches, nothing) {
    if (!matches.length) {
      status.textContent = nothing;
      return;
    }
    const albums = groupByAlbum(matches);
    status.textContent = albums.length === 1 ? 'Is this the one? Tap it to choose your version.' : `${albums.length} albums. Tap yours to choose the version.`;
    results.append(h('ul', { class: 'matches' }, albums.map((album) => matchRow(remoteCover(album.versions[0]), album.title, [
      h('b', {}, album.artist), album.versions.length > 1 ? 'Several versions' : [album.versions[0].format, album.versions[0].year].filter(Boolean).join(', '),
      barcode && colorsOf(album), album.versions.some(owned) && h('b', {}, 'In your library'),
    ], () => choose(album)))), h('p', { class: 'credit' }, 'Details from MusicBrainz. Covers from the Cover Art Archive.'));
  }

  const hasRelease = (release) => records.some((record) => record.discogsID === release.id);

  async function choosePressing(release) {
    // A second tap while the first is still being fetched.
    if (isOpening) return;
    isOpening = true;
    const { signal } = searching, said = status.textContent;
    status.textContent = 'Getting the details…';
    try {
      const details = await releaseForNew(release.id, { signal });
      if (signal.aborted) return;
      status.textContent = said;
      edit({
        // The code as it was read, so the record is found by it next time.
        details: { ...details, barcode: barcode || details.barcode },
        getCover: details.discogsCover ? undefined : () => artworkFor({ ...details, barcode }),
        note: hasRelease(release) ? 'You already have this record. Saving adds another copy.' : 'Check the details, then save.',
      });
    } catch {
      if (!signal.aborted) status.textContent = 'Discogs didn’t answer. Tap it again, or add the record by hand.';
    } finally {
      isOpening = false;
    }
  }

  function showPressings(releases, elsewhere) {
    status.textContent = releases.length === 1 ? 'Is this the one? Tap it to add it.' : `${releases.length} pressings have that barcode. Tap yours.`;
    results.append(h('ul', { class: 'matches' }, releases.map((release) => matchRow(linkedPicture(release.picture), release.title, [
      h('b', {}, release.artist), colorNote(release.vinyl), [release.year, release.country, release.format].filter(Boolean).join(', '),
      [release.label, release.catalogueNumber].filter(Boolean).join(', '), hasRelease(release) && h('b', {}, 'In your library'),
    ], () => choosePressing(release)))),
    h('button', { class: 'plain-button', onclick: elsewhere }, 'Not there? Search MusicBrainz'),
    h('p', { class: 'credit' }, 'Data provided by Discogs.'));
  }

  /** Runs one search at a time. A new one replaces the last. */
  async function search(job) {
    searching?.abort();
    const mine = searching = new AbortController();
    barcode = '';
    results.replaceChildren();
    try {
      await job(mine.signal);
    } catch (error) {
      if (mine.signal.aborted) return;
      status.textContent = error instanceof LookupError ? error.message : 'The search didn’t work. Try again, or add the record by hand.';
    }
  }

  async function fromText(text, signal, { isElsewhere = false } = {}) {
    if (isBarcode(text)) barcode = digitsOf(text);
    // This works without a connection.
    const copies = barcode ? records.filter((r) => isSameBarcode(r.barcode, barcode)) : [];
    results.replaceChildren(...copies.map((record) => h('div', { class: 'owned' },
      h('div', {}, 'Already in your library: ', h('b', {}, record.title), `, ${byline(record)}`),
      h('button', { class: 'outline pill', onclick: () => { dialog.close(); open(record); } }, 'Open it'))));
    status.textContent = 'Searching…';
    // Discogs knows more vinyl pressings, so it's asked first when it's connected.
    if (barcode && !isElsewhere && discogsAccount()) {
      let releases = [];
      try {
        releases = await barcodeReleases(barcode, { signal });
      } catch (error) {
        if (signal.aborted) throw error;
        // MusicBrainz is asked instead.
      }
      if (signal.aborted) return;
      if (releases.length) {
        showPressings(releases, () => search((again) => fromText(text, again, { isElsewhere: true })));
        return;
      }
    }
    const matches = await lookUp(text, { signal });
    if (signal.aborted) return;
    show(matches, barcode
      ? 'That barcode isn’t in the database. Try a photo or the artist and title, or add it by hand and the barcode is kept.'
      : 'Nothing found. Check the spelling, try the catalogue number, or add it by hand.');
  }

  async function fromPhoto(file, signal) {
    field.value = '';
    status.textContent = 'Reading the words on it… The first time takes a little longer.';
    let found;
    try {
      const photo = await readPhoto(file);
      // Lets the message appear before the hard work starts.
      await new Promise((done) => { setTimeout(done, 30); });
      found = await readWords(viewsForReading(photo));
    } catch {
      if (!signal.aborted) status.textContent = 'That photo couldn’t be read. Try another one, or search instead.';
      return;
    }
    if (signal.aborted) return;
    if (!found.words.length && !found.numbers.length) {
      status.textContent = 'No words could be read on that photo. Try the back of the sleeve, the spine or the label.';
      return;
    }
    // Left in the search field, so a misread word can be put right.
    field.value = [...found.numbers.slice(0, 1), ...found.words].join(' ');
    status.textContent = 'Searching for the words on it…';
    const matches = await lookUpWords(found, { signal });
    if (signal.aborted) return;
    show(matches, 'Nothing matched those words. Keep just the artist and title below and search again, or photograph the label.');
  }

  const dialog = openDialog('screen finder', 'Add a record', [
    h('header', { class: 'bar' }, h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Cancel'), h('h2', {}, 'Add a record')),
    h('div', { class: 'scroller' },
      h('div', { class: 'row' },
        h('button', { class: 'wide chosen-button', autofocus: true, onclick: async () => {
          const code = await scanBarcode();
          if (!code) return;
          field.value = code;
          search((signal) => fromText(code, signal));
        } }, 'Scan the barcode'),
        h('label', { class: 'wide chosen-button file-button' }, 'Search by photo', picker)),
      h('p', { class: 'credit' }, 'A photo is searched by the words on it. The back of the sleeve or the label works best.'),
      h('form', { class: 'field', onsubmit: (event) => {
        event.preventDefault();
        field.blur();
        const text = field.value;
        if (text.trim()) search((signal) => fromText(text, signal));
      } }, h('label', { for: 'find' }, 'Or search by artist and title, catalogue number or barcode'),
      h('div', { class: 'row' }, field, h('button', { class: 'wide outline', type: 'submit' }, 'Search'))),
      status, results,
      h('button', { class: 'plain-button', onclick: () => edit(barcode ? { details: { barcode } } : {}) }, 'Add it by hand')),
  ], { onClose: () => searching?.abort() });
  swipeBack(dialog, () => dialog.close());
}
