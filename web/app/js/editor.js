// Adds a record, or edits one that's already in the library.
import { openArtwork } from './art-picker.js';
import { genreChips } from './genre-picker.js';
import { lookUpGenres, pictureAt } from './lookup.js';
import { pictureField, pictureList, vinylFields } from './picture-field.js';
import { MOST_DISCS, cleanDiscs, sidesOf } from './plays.js';
import { applyDraft, canSave, genresText, isYearValid, newRecord, parseGenres, vinylPhotos } from './records.js';
import { scanRecord } from './scan-flow.js';
import { swipeBack } from './swipe.js';
import { tracksText } from './tracks.js';
import { h, icon, openDialog } from './ui.js';
import { CURRENCIES, GRADES, areValuesHidden, chosenCurrency, discogsSearch, parseAmount } from './value.js';
import { pictureSearch } from './vinyl.js';

const FIELDS = [
  { name: 'artist', label: 'Artist', autocapitalize: 'words' },
  { name: 'title', label: 'Title', autocapitalize: 'words' },
  { name: 'year', label: 'Year', inputmode: 'numeric', maxlength: 4 },
  { name: 'genres', label: 'Genre', autocapitalize: 'words', placeholder: 'Such as Rock, Jazz' },
  { name: 'label', label: 'Label', autocapitalize: 'words' },
  { name: 'catalogueNumber', label: 'Catalogue number', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false' },
  { name: 'format', label: 'Format, such as LP or 7-inch' },
  { name: 'barcode', label: 'Barcode', inputmode: 'numeric' },
];
const VINYL = { name: 'vinyl', label: 'What the vinyl looks like, such as red with black splatter' };
const NOTES = { name: 'notes', label: 'Notes' };

/**
 * `save(record, pictures)` keeps it. Nothing reaches the library until then.
 * It can start with `details` that were looked up, a `getCover` that downloads its picture, and a `note`.
 * `at` starts further down, at 'sleeve' for its back and inside, or at 'vinyl'.
 */
export function openEditor(existing, save, { details = {}, getCover, note, at, side } = {}) {
  const original = { ...newRecord(), ...existing, ...details };
  // The songs belonged to the other pressing.
  if (existing && original.musicBrainzID !== existing.musicBrainzID) Object.assign(original, { tracks: null, tracksGuessed: false });
  let isSaving = false, dialog = null;

  const inputs = Object.fromEntries([...FIELDS, VINYL, NOTES].map(({ name, label, ...rest }) => {
    const input = h(name === 'notes' ? 'textarea' : 'input', { id: `field-${name}`, name, autocomplete: 'off', ...rest });
    input.value = name === 'genres' ? genresText(original.genres) : original[name] ?? '';
    return [name, input];
  }));
  const grade = (name) => {
    const select = h('select', { id: `field-${name}` }, h('option', { value: '' }, 'Not graded'),
      Object.entries(GRADES).map(([code, words]) => h('option', { value: code }, `${words} (${code})`)));
    select.value = original[name] ?? '';
    return select;
  };
  inputs.discs = h('select', { id: 'field-discs' },
    Array.from({ length: MOST_DISCS }, (_, i) => h('option', { value: i + 1 }, i + 1)));
  inputs.discs.value = cleanDiscs(original.discs);
  inputs.tracks = h('textarea', { id: 'field-tracks', autocomplete: 'off', 'aria-describedby': 'tracks-note' });
  inputs.tracks.value = tracksText(original.tracks);
  inputs.vinylCondition = grade('vinylCondition');
  inputs.sleeveCondition = grade('sleeveCondition');
  inputs.value = h('input', { id: 'field-value', inputmode: 'decimal', autocomplete: 'off', 'aria-describedby': 'value-problem' });
  inputs.value.value = original.value === null || original.value === undefined ? ''
    : Number.isInteger(original.value) ? original.value : original.value.toFixed(2);
  const currency = original.valueCurrency ?? chosenCurrency();
  inputs.valueCurrency = h('select', { 'aria-label': 'Currency of the value' },
    [...new Set([...CURRENCIES, currency])].map((code) => h('option', { value: code }, code)));
  inputs.valueCurrency.value = currency;
  const draft = () => Object.fromEntries(Object.entries(inputs).map(([name, input]) => [name, input.value]));
  let started = JSON.stringify(draft());

  const problem = h('p', { class: 'problem', role: 'alert' });
  const yearProblem = h('p', { class: 'problem', id: 'year-problem' });
  inputs.year.setAttribute('aria-describedby', 'year-problem');
  const valueProblem = h('p', { class: 'problem', id: 'value-problem' });
  // Opens beside the app, so what's typed here stays.
  const discogs = h('a', { class: 'outline pill', target: '_blank', rel: 'noopener noreferrer' }, 'Look it up on Discogs');
  const images = h('a', { class: 'outline pill', target: '_blank', rel: 'noopener noreferrer' }, 'Search images of it');
  const saveButton = h('button', { class: 'text-button', type: 'submit', form: 'record-form' }, 'Save');
  const cover = pictureField('sleeve', original.coverID, () => refresh(), {}, original.isCoverRemoved ? '' : original.discogsCover ?? '');
  const vinyl = vinylFields(Object.fromEntries(vinylPhotos(original).map((photo) => [photo.side, photo.id])), () => refresh());
  vinyl.show(sidesOf(original));
  if (side) vinyl.choose(side);
  const back = pictureField('back', original.backID, () => refresh());
  const inside = pictureList('inside', original.insideIDs ?? [], () => refresh());
  const pictures = [cover, back, inside, vinyl];
  const artwork = h('button', { class: 'outline pill', type: 'button', onclick: findArtwork }, 'Find artwork');
  const scan = h('button', { class: 'wide outline', type: 'button', onclick: scanAll }, icon('camera'), 'Scan the whole record');

  const hasGenre = (genre) => parseGenres(inputs.genres.value).some((each) => each.toLowerCase() === genre.toLowerCase());
  const chips = genreChips(hasGenre, (genre) => {
    const all = parseGenres(inputs.genres.value);
    inputs.genres.value = genresText(hasGenre(genre) ? all.filter((each) => each.toLowerCase() !== genre.toLowerCase()) : [...all, genre]);
    refresh();
  });
  const genreHint = h('p', { class: 'note', id: 'genres-note', role: 'status' });
  inputs.genres.setAttribute('aria-describedby', 'genres-note');
  /** What was looked up, and the artist and title it was looked up for. */
  let found = null, asked = '', isLooking = false;
  const looking = new AbortController();

  /** Fills the genre in from MusicBrainz, if there's none and there's enough to go on. */
  async function suggestGenres() {
    const artist = inputs.artist.value.trim(), title = inputs.title.value.trim(), key = JSON.stringify([artist, title]);
    if (!artist || !title || key === asked || inputs.genres.value.trim()) return;
    asked = key;
    isLooking = true;
    refresh();
    try {
      // The album is only known while the names are still the ones it came with.
      const albumID = artist === original.artist && title === original.title ? original.albumID : null;
      const result = await lookUpGenres({ albumID, artist, title }, { signal: looking.signal });
      if (result && !inputs.genres.value.trim()) {
        found = result;
        inputs.genres.value = genresText(result.genres);
        // Filled in for the user, so it isn't a change of theirs to ask about.
        started = JSON.stringify({ ...JSON.parse(started), genres: inputs.genres.value });
      }
    } catch {
      // The user can pick one instead.
    }
    isLooking = false;
    refresh();
  }
  for (const name of ['artist', 'title']) inputs[name].addEventListener('change', suggestGenres);

  function findArtwork() {
    const sought = applyDraft(original, draft());
    // The pressing and album are only known while the names are still the ones they came with.
    if (sought.artist !== original.artist || sought.title !== original.title) {
      Object.assign(sought, { albumID: null, musicBrainzID: null });
      if (!sought.discogsInstanceID) sought.discogsCover = null;
    }
    openArtwork(sought, { choose: (choice) => cover.download(() => choice.address ?? pictureAt(choice.addresses), { isChosen: true }) });
  }

  /** Front, back, inside and vinyl, one after another, each filling its own place here. */
  async function scanAll() {
    const sides = sidesOf({ discs: inputs.discs.value });
    const have = new Set([cover.has && 'front', back.has && 'back', inside.ids.length && 'inside', ...Object.keys(vinyl.ids)].filter(Boolean));
    for (const { key, picture, from } of await scanRecord({ sides, have })) {
      if (key === 'front') cover.set(picture, from);
      else if (key === 'back') back.set(picture, from);
      else if (key === 'inside') inside.add(picture, from);
      else vinyl.set(key, picture, from);
    }
  }
  const canLeave = () => !(pictures.some((p) => p.hasChanges) || JSON.stringify(draft()) !== started) || confirm('Discard your changes?');

  function refresh() {
    if (!dialog) return;
    // As many sides as there are discs for.
    vinyl.show(sidesOf({ discs: inputs.discs.value }));
    const hasAny = parseGenres(inputs.genres.value).length > 0;
    chips.draw();
    genreHint.textContent = hasAny ? '' : isLooking ? 'Looking up the genre…' : 'Choose at least one genre to save.';
    saveButton.disabled = isSaving || pictures.some((p) => p.isBusy) || !canSave(draft()) || !hasAny;
    yearProblem.textContent = isYearValid(inputs.year.value) ? '' : 'Enter the year as four digits, such as 1979.';
    valueProblem.textContent = Number.isNaN(parseAmount(inputs.value.value)) ? 'Enter the value as a number, such as 25 or 12.50.' : '';
    discogs.href = discogsSearch(draft());
    discogs.hidden = !['artist', 'title', 'barcode'].some((name) => inputs[name].value.trim());
    artwork.hidden = !['artist', 'title'].every((name) => inputs[name].value.trim());
    images.href = pictureSearch(draft());
    images.hidden = !['artist', 'title'].some((name) => inputs[name].value.trim());
  }

  async function submit(event) {
    event.preventDefault();
    refresh();
    if (saveButton.disabled) return;
    const record = applyDraft(original, draft());
    // The finer ones that came with the genres, unless the genres have been changed since.
    if (found && !original.styles?.length && inputs.genres.value === genresText(found.genres)) record.styles = found.styles;
    if (cover.picture !== undefined) Object.assign(record, { coverID: cover.picture?.id ?? null, coverColor: cover.picture?.color ?? null });
    if (cover.link) Object.assign(record, { discogsCover: cover.link, isCoverRemoved: false });
    else if (cover.isRemoved) record.isCoverRemoved = true;
    else if (record.coverID) record.isCoverRemoved = false;
    if (back.picture !== undefined) record.backID = back.picture?.id ?? null;
    record.insideIDs = inside.ids;
    const { A: sideA = null, ...laterSides } = vinyl.ids;
    Object.assign(record, { vinylID: sideA, sideIDs: laterSides });
    isSaving = true;
    problem.textContent = '';
    refresh();
    try {
      await save(record, [cover.picture, back.picture, ...inside.pictures, ...vinyl.pictures].filter(Boolean));
      dialog.close();
    } catch (error) {
      isSaving = false;
      refresh();
      problem.textContent = error?.name === 'QuotaExceededError'
        ? 'There isn’t enough space on this device to save the record.'
        : 'The record couldn’t be saved. Try again.';
      problem.scrollIntoView({ block: 'center' });
    }
  }

  const field = ({ name, label }) => h('div', { class: 'field' }, h('label', { for: `field-${name}` }, label), inputs[name],
    name === 'year' && yearProblem, name === 'genres' && [chips.element, genreHint]);
  const sleeveHeading = h('h3', {}, 'Back and inside'), vinylHeading = h('h3', {}, 'The vinyl');
  // Left off the screen when hidden. What's already there is saved again as it was.
  const isValueHidden = areValuesHidden();
  dialog = openDialog('screen editor', existing ? 'Edit record' : 'Add record', [
    h('header', { class: 'bar' },
      h('button', { class: 'text-button', type: 'button', onclick: () => { if (canLeave()) dialog.close(); } }, 'Cancel'),
      h('h2', {}, existing ? 'Edit record' : 'Add record'), saveButton),
    h('form', { id: 'record-form', class: 'scroller', novalidate: true, onsubmit: submit, oninput: refresh },
      note && h('p', { class: 'status' }, note), problem,
      h('div', { class: 'scan-start' }, scan, h('p', { class: 'note' }, 'Front, back, inside and vinyl, one after another.')),
      cover.element, h('div', { class: 'row' }, artwork),
      FIELDS.flatMap((each) => [field(each), each.name === 'format' && field({ name: 'discs', label: 'Number of discs' })]),
      sleeveHeading, back.element,
      h('p', { class: 'note' }, 'Inside can be a gatefold, liner notes, inner sleeves, inserts or the labels. Lay it on a plain surface and it’s cropped for you.'), inside.element,
      vinylHeading, vinyl.element, h('div', { class: 'row' }, images), field(VINYL),
      h('h3', {}, 'Tracks'),
      h('div', { class: 'field' }, h('label', { for: 'field-tracks' }, 'Songs, one to a line'), inputs.tracks,
        h('p', { class: 'note', id: 'tracks-note' }, 'Such as A1. Dreams, where the letter is the side.')),
      h('h3', {}, isValueHidden ? 'Condition' : 'Condition and value'),
      field({ name: 'vinylCondition', label: 'Vinyl condition' }), field({ name: 'sleeveCondition', label: 'Sleeve condition' }),
      !isValueHidden && [
        h('div', { class: 'field' }, h('label', { for: 'field-value' }, 'Median value'),
          h('div', { class: 'money' }, inputs.value, inputs.valueCurrency), valueProblem,
          h('p', { class: 'note' }, 'The median is under Statistics on the record’s Discogs page.')),
        h('div', { class: 'row' }, discogs),
      ],
      field(NOTES),
      h('p', {}, 'Only the artist, title and genre are needed. You can add the rest later.')),
  ], { canClose: canLeave, onClose() {
    looking.abort();
    pictures.forEach((p) => p.stop());
  } });
  swipeBack(dialog, () => {
    if (!canLeave()) return false;
    dialog.close();
  });
  refresh();
  suggestGenres();
  if (getCover) cover.download(getCover);
  ({ sleeve: sleeveHeading, vinyl: vinylHeading })[at]?.scrollIntoView();
}
