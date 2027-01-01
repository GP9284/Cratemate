// The library screen, and what ties the others together.
import { artworkFor } from './artwork.js';
import { fill, isDue, lacksCover, lacksGenre } from './backfill.js';
import { BackupError, makeBackup, readBackup, settingsLine } from './backup.js';
import { crateBeside, crateIDsWith, inOrder, isIn, movedUp, newCrate, outOfCrate, recordsIn } from './crate-list.js';
import { changeCrate, openCrateRecords, openCrates, openShow } from './crate-screens.js';
import { crateView } from './crate.js';
import { openOnlyHere, openPressings } from './discogs-add-screen.js';
import { importState, sendToDiscogs, watchImport } from './discogs-import.js';
import { openDiscogs } from './discogs-screen.js';
import { collectionPictures, discogsAccount, isAddingNew, leaveOut, skipFolder } from './discogs.js';
import { openEditor } from './editor.js';
import { openFinder } from './finder.js';
import { openNeedGenre } from './genre-picker.js';
import { coverFrom, readPhoto, thumbFor } from './images.js';
import { detailsFrom, lookUpGenres } from './lookup.js';
import { openHistory } from './play-log.js';
import { playTotals } from './plays.js';
import { openRecord } from './record-view.js';
import {
  NO_FILTER, SORTS, filterChoices, filterRecords, filterWords, isOnlyHere, isWaitingForDiscogs, searchRecords, sortRecords,
} from './records.js';
import { addSamples } from './samples.js';
import { applySettings, readSettings } from './settings.js';
import { shelfView } from './shelf-view.js';
import { openSlots } from './slot-screen.js';
import {
  allCrates, allPlays, allRecords, deleteCrate, deletePlay, deleteRecords, loadPhoto, loadRecord, saveCrates, savePlay, saveRecord, setCover, setDiscogsCover, setGenres, setInCrate,
} from './store.js';
import { swipeAcross } from './swipe.js';
import { count, h, icon, openDialog } from './ui.js';
import { CURRENCIES, areValuesHidden, chooseCurrency, chosenCurrency, currencyName, hideValues, totalText } from './value.js';
import { openVersions } from './versions.js';
import { wallView } from './wall.js';
import { openWhatsNew } from './whats-new.js';
import { openYearReview } from './year-screen.js';
import { offeredYear, yearsOf } from './year.js';

const main = document.querySelector('main');
const MODES = {
  crate: { name: 'Crate', view: crateView },
  // Saved under its first name, so that those who chose it, and their backups, still get it.
  coverFlow: { name: 'Shelf', view: shelfView },
  wall: { name: 'Wall', view: wallView },
};
const remembered = (key, choices, usual) => {
  const value = localStorage.getItem(key);
  return Object.hasOwn(choices, value) ? value : usual;
};
let records = [], plays = [], crates = [], view = null, frontID = null;
let sort, mode, columns;
/** How the library was last looked at, which restoring a backup can change. */
function readChoices() {
  sort = remembered('sort', SORTS, 'color');
  mode = remembered('mode', MODES, 'crate');
  columns = Number(remembered('wallColumns', { 2: 1, 3: 1, 4: 1 }, '3'));
}
readChoices();
/** What's being searched for, or null when the search field is closed. */
let search = null;
/** Which records show, as `filterRecords` takes it. Never remembered, so none seem to be lost. */
let filter = NO_FILTER;
/** How many records that and the search leave. */
let found = 0;
/** Goes up whenever a record is put in or taken out of a crate. */
let crateChanges = 0;

const isOnHomeScreen = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

const roundButton = (label, name, onclick, kind) => h('button', { class: kind ? `round ${kind}` : 'round', 'aria-label': label, onclick }, icon(name));
/** Which record was in front of each crate that's been swiped away from. */
const places = new Map();
const pill = (name, isChosen, onclick) => h('button', { class: 'choice', 'aria-pressed': String(isChosen), onclick }, name);

function show() {
  document.documentElement.dataset.mode = mode;
  if (!records.length) search = null;
  filter = stillThere(filter);
  const crate = crates.find((each) => each.id === filter.crate);
  const here = crate ? recordsIn(records, crate, playTotals(plays)) : records;
  // Safari and the Home Screen don't share what they've saved.
  const hint = isApple && !isOnHomeScreen && search === null && h('p', { class: 'hint' },
    'Tap Share, then Add to Home Screen, before adding records. Ones you add here in Safari won’t appear in the Home Screen app.');
  // Under the title, where it has the whole width.
  const total = search === null && !areValuesHidden() && totalText(here, chosenCurrency());
  const tabs = records.length > 0 && h('div', { class: 'modes', role: 'group', 'aria-label': 'Library view' },
    Object.entries(MODES).map(([value, { name }]) => pill(name, value === mode, () => {
      mode = value;
      localStorage.setItem('mode', mode);
      show();
    })));
  main.replaceChildren(...[
    h('div', { class: 'masthead' }, search === null ? titleBar(crate, here) : searchBar(), total && h('p', { class: 'total worth' }, total), tabs),
    search === null && yearOffer(),
    search === null && importLine(),
    search === null && needGenreLine(),
    search === null && discogsLine(),
    records.length > 0 && mode === 'wall' && wallControls(),
    hint,
    h('div', { class: 'results' }),
  ].filter(Boolean));
  main.querySelector('.sorts [aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  showRecords();
}

/** Lets go of any choice that no record or crate answers to any more. */
function stillThere(chosen) {
  const offered = filterChoices(records), next = { ...chosen };
  if (!crates.some((crate) => crate.id === next.crate)) next.crate = null;
  if (!offered.artists.includes(next.artist)) next.artist = null;
  if (!offered.genres.includes(next.genre)) next.genre = null;
  if (!offered.decades.includes(next.decade)) next.decade = null;
  if (!offered.formats.includes(next.format)) next.format = null;
  if (!offered.isRated) next.rating = 0;
  if (!plays.length) next.isNeverPlayed = false;
  return next;
}

/** A December reminder that the year in review is there. Dismissing it lasts until next year. */
function yearOffer() {
  const year = offeredYear();
  if (!year || localStorage.getItem('yearDismissed') === String(year) || !yearsOf(plays).includes(year)) return null;
  const offer = h('div', { class: 'year-offer' },
    h('button', { onclick: () => openYearReview({ plays, records }) }, `Your ${year} in records is ready`, icon('forward')),
    h('button', { 'aria-label': 'Dismiss', onclick: () => {
      localStorage.setItem('yearDismissed', year);
      offer.remove();
    } }, icon('close')));
  return offer;
}

/** How the import is getting on, which also leads back to it. */
function importLine() {
  const { isRunning, message } = importState();
  return h('button', { class: 'total importing', hidden: !isRunning, onclick: showDiscogs }, message);
}

/** When each record last had nothing found for it, so it isn't asked about every time the app opens. */
function triedFor(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? {};
  } catch {
    return {};
  }
}
const tried = triedFor('genresTried'), coversTried = triedFor('coversTried');
let isFilling = false, isAskedAgain = false, isLookupDown = false;

/** Whether a record's genre is still being looked up, or about to be. */
const isAwaited = (record) => navigator.onLine && !isLookupDown && isDue(lacksGenre, record, tried);

/** Records that couldn't be given a genre by looking them up, for the user to choose one. */
function needGenreLine() {
  const waiting = records.filter((record) => !record.genres?.length && !isAwaited(record));
  if (!waiting.length) return null;
  const words = waiting.length === 1 ? '1 record needs a genre' : `${waiting.length} records need a genre`;
  return h('button', { class: 'total needs-genre', onclick: () => openNeedGenre({
    records: waiting, changed: show,
    async save(record, genre) {
      await setGenres(record.id, { genres: [genre], styles: [] }, { isReplacing: true });
      record.genres = [genre];
    },
  }) }, words);
}

/** Looks up genres for records without one, such as those added before genres were asked for. */
async function fillMissingGenres() {
  const due = records.filter(isAwaited);
  if (!due.length) return;
  try {
    await fill({
      records: due, lacks: lacksGenre, tried, lookUp: lookUpGenres,
      async save(record, found) {
        await setGenres(record.id, found);
        // The one showing is changed too, so that saving it later doesn't undo this.
        const showing = records.find((each) => each.id === record.id);
        if (showing && !showing.genres?.length) Object.assign(showing, { genres: found.genres, styles: found.styles });
      },
    });
    localStorage.setItem('genresTried', JSON.stringify(tried));
  } finally {
    // Some couldn't be asked about, so the user is offered them instead until the app is next opened.
    isLookupDown = due.some((record) => records.find((each) => each.id === record.id && isDue(lacksGenre, each, tried)));
  }
  // Draws the library again, to show what's now in its crates and what still needs a genre.
  await refresh();
}

/** Records being added to the collection on Discogs, so they aren't listed as waiting meanwhile. */
const sending = new Set();
/** Those that have been sent by themselves since the app was opened. */
const sentUnasked = new Set();

/** A line over the foot of the screen, for something that's happened by itself. */
const notice = h('p', { class: 'toast', role: 'status' });
document.body.append(notice);
let noticeTimer = null;
function announce(message) {
  notice.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 6000);
}

/** Changes a record as it's held here too, so that saving it later doesn't undo what's been noted. */
function changeHeld(record, changes) {
  Object.assign(record, changes);
  const held = records.find((each) => each.id === record.id);
  if (held) Object.assign(held, changes);
}

async function addToDiscogs(record, releaseID) {
  sending.add(record.id);
  try {
    const added = await sendToDiscogs(record, releaseID, discogsLibrary);
    if (!added) return;
    changeHeld(record, added.changes);
    announce(added.isNew ? `Added “${record.title}” to your Discogs collection.` : `“${record.title}” was already in your Discogs collection.`);
  } finally {
    sending.delete(record.id);
    // Drawing under an open screen would lose its place.
    if (document.querySelector('dialog.screen')) isStale = true;
    else show();
  }
}

/** Records added here whose pressing is known go to Discogs by themselves. */
async function sendWaiting() {
  if (!discogsAccount() || !isAddingNew() || !navigator.onLine) return;
  const due = records.filter((record) => isWaitingForDiscogs(record) && record.discogsID && !sentUnasked.has(record.id));
  // All noted before the first is sent, so none is listed as waiting.
  for (const record of due) {
    sentUnasked.add(record.id);
    sending.add(record.id);
  }
  for (const record of due) {
    await addToDiscogs(record, record.discogsID).catch(() => announce(`“${record.title}” couldn’t be added to Discogs yet.`));
  }
}

/** Stops asking about one that was waiting. */
async function skipDiscogs(record) {
  const saved = await loadRecord(record.id);
  if (saved) await saveRecord({ ...saved, discogsPending: false });
  changeHeld(record, { discogsPending: false });
}

/** Adds one from its own screen, first asking which pressing it is where that isn't known. */
const offerToDiscogs = (record) => (record.discogsID ? addToDiscogs(record, record.discogsID) : new Promise((done) => {
  openPressings(record, { add: addToDiscogs, skip: skipDiscogs, closed: done });
}));

/** Offers to add these, going straight to the question where there's only one to ask about. */
function offerOnlyHere(list, closed) {
  const options = { add: addToDiscogs, skip: skipDiscogs, closed: () => { show(); closed?.(); } };
  if (list.length === 1 && !list[0].discogsID) openPressings(list[0], options);
  else openOnlyHere(list, options);
}

/** Records added here that haven't got to Discogs, for the user to say which pressing, or to try again. */
function discogsLine() {
  if (!discogsAccount() || !isAddingNew()) return null;
  const waiting = records.filter((record) => isWaitingForDiscogs(record) && !sending.has(record.id));
  if (!waiting.length) return null;
  const words = waiting.length === 1 ? `Add “${waiting[0].title}” to Discogs` : `${waiting.length} records to add to Discogs`;
  return h('button', { class: 'total to-discogs', onclick: () => offerOnlyHere(waiting) }, words);
}

/** A record from the collection on Discogs whose picture there hasn't been asked about yet. */
const awaitsDiscogs = (record) => Boolean(discogsAccount() && record.discogsInstanceID) && (record.discogsCover ?? null) === null;
let hasAskedDiscogs = false;

/** Records brought in before Discogs' pictures were shown don't say where theirs is, so it's asked. */
async function linkDiscogsPictures() {
  const due = records.filter(awaitsDiscogs);
  // Once each time the app is opened, so being offline or turned away isn't tried over and over.
  if (hasAskedDiscogs || !due.length || !navigator.onLine || importState().isRunning) return;
  hasAskedDiscogs = true;
  const found = await collectionPictures(discogsAccount().username);
  for (const record of due) {
    const address = found.get(record.discogsInstanceID) ?? '';
    await setDiscogsCover(record.id, address);
    record.discogsCover = address;
  }
  await refresh();
}

/** Finds pictures of the sleeve for records that have none. */
async function fillMissingCovers() {
  const due = records.filter((record) => isDue(lacksCover, record, coversTried) && !awaitsDiscogs(record));
  // An import gets its own covers, and asking alongside it would have both turned away.
  if (!due.length || !navigator.onLine || importState().isRunning) return;
  let unshown = 0;
  try {
    await fill({
      records: due, lacks: lacksCover, tried: coversTried,
      // Discogs' pictures are linked to, and others are kept.
      async lookUp(record) {
        const found = await artworkFor(record);
        if (!found) return null;
        return typeof found === 'string' ? { address: found } : { cover: await coverFrom(await readPhoto(found)) };
      },
      async save(record, { address, cover }) {
        if (address) await setDiscogsCover(record.id, address);
        else if (!await setCover(record.id, cover)) return;
        const showing = records.find((each) => each.id === record.id);
        if (showing) Object.assign(showing, address ? { discogsCover: address } : { coverID: cover.id, coverColor: cover.color });
        // A few at a time, so the library isn't forever being drawn again.
        if ((unshown += 1) === 6) {
          unshown = 0;
          await refresh();
        }
      },
    });
  } finally {
    localStorage.setItem('coversTried', JSON.stringify(coversTried));
    if (unshown) await refresh();
  }
}

async function fillGaps() {
  if (isFilling) {
    isAskedAgain = true;
    return;
  }
  isFilling = true;
  try {
    do {
      isAskedAgain = false;
      await fillMissingGenres();
      await linkDiscogsPictures().catch(() => {});
      await fillMissingCovers();
    } while (isAskedAgain);
  } finally {
    isFilling = false;
  }
}

let wasImporting = false;
watchImport(({ isRunning, message }) => {
  // Records Discogs had no picture for are looked for elsewhere once they're all in.
  if (wasImporting && !isRunning) fillGaps().catch(() => {});
  wasImporting = isRunning;
  const line = main.querySelector('.importing');
  if (line) Object.assign(line, { hidden: !isRunning, textContent: message });
});

/** Set when the library has changed behind a screen that's still open. */
let isStale = false;

/** For changes made in the background. Redrawing under an open record would lose its place. */
async function refresh() {
  if (document.querySelector('dialog.screen')) isStale = true;
  else await reload().catch(() => {});
}

const discogsLibrary = {
  records: () => records,
  all: allRecords,
  load: loadRecord,
  save: (record, pictures) => saveRecord(record, pictures),
  crates: allCrates,
  saveCrates,
  async removeCrates(gone) {
    for (const crate of gone) await deleteCrate(crate.id);
    await reload();
  },
  async remove(gone) {
    await deleteRecords(gone);
    await reload();
  },
  async changed() {
    navigator.storage?.persist?.().catch(() => {});
    await refresh();
  },
};

const showDiscogs = () => openDiscogs({ library: discogsLibrary, addOnlyHere: offerOnlyHere });

/** The title chooses what to look at: a crate, or records of one kind. */
const titleBar = (crate, here) => h('header', { class: 'top' },
  h('div', { class: 'heading' },
    h('h1', {}, records.length
      // A long name gets smaller, and a second line.
      ? h('button', { class: crate?.name.length > 10 ? 'shelf long' : 'shelf', 'aria-haspopup': 'dialog', onclick: showChoices },
        h('span', {}, crate?.name ?? 'Library'), icon('down'))
      : 'Library'),
    records.length > 0 && h('p', {}, count(here.length, 'record'), crateDots())),
  records.length > 1 && roundButton('What to play?', 'slots', playSomething, 'play'),
  records.length > 0 && roundButton('Search', 'search', () => {
    search = '';
    show();
    main.querySelector('.search').focus();
  }),
  roundButton('Settings', 'more', openMenu), roundButton('Add a record', 'plus', add));

function searchBar() {
  const input = h('input', {
    class: 'search', type: 'search', 'aria-label': 'Search your library', placeholder: 'Search your library', enterkeyhint: 'search',
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false',
    oninput: () => { search = input.value; showRecords(); },
    // Puts the keyboard away.
    onkeydown: (event) => { if (event.key === 'Enter') input.blur(); },
  });
  input.value = search;
  return h('header', { class: 'top' }, input,
    h('button', { class: 'text-button', onclick: () => { search = null; show(); } }, 'Cancel'));
}

const wallControls = () => h('div', { class: 'wall-controls' },
  h('div', { class: 'sorts', role: 'group', 'aria-label': 'Sort by' },
    Object.entries(SORTS).map(([value, name]) => pill(name, value === sort, () => sortBy(value)))),
  roundButton(`${columns} covers across. Change`, 'grid', () => {
    columns = columns >= 4 ? 2 : columns + 1;
    localStorage.setItem('wallColumns', columns);
    show();
  }));

function sortBy(choice) {
  // Choosing a new order starts from the beginning.
  if (choice !== sort) frontID = null;
  sort = choice;
  localStorage.setItem('sort', sort);
  show();
}

/** Only what's below the controls, so the search field isn't disturbed while typing in it. */
function showRecords() {
  view?.stop();
  view = null;
  const place = main.querySelector('.results');
  if (!records.length) {
    place.replaceChildren(h('div', { class: 'empty' },
      h('img', { class: 'badge', src: 'icons/icon-512.png', alt: '' }),
      h('h2', {}, 'No records yet'), h('p', {}, 'Add the first one from your collection.'),
      h('button', { class: 'wide chosen-button', onclick: add }, 'Add a record'),
      h('button', { class: 'wide outline', onclick: showDiscogs }, 'Import from Discogs'),
      h('button', { class: 'plain-button', onclick: (event) => tryOut(event.currentTarget) }, 'Try it with well-known albums')));
    return;
  }
  const totals = playTotals(plays);
  const chosen = crates.find((each) => each.id === filter.crate);
  const shown = sortRecords(searchRecords(chosenRecords(), search ?? ''), sort, totals);
  found = shown.length;
  const words = filterWords(filter);
  const showAll = () => choose({ ...NO_FILTER, crate: filter.crate });
  // Says when records are being left out, with the way to get them back.
  const total = words
    ? h('div', { class: 'total filtered' },
      h('p', { role: 'status' }, `${count(found, 'record')}: ${words}`),
      // With nothing to show, the button is in the middle of the screen instead.
      found > 0 && h('button', { class: 'text-button', onclick: showAll }, 'Show all'))
    : search?.trim() && h('p', { class: 'total', role: 'status' }, count(found, 'record'));
  const nothing = (...parts) => place.replaceChildren(...[total, h('div', { class: 'empty no-matches' }, parts)].filter(Boolean));
  if (found) {
    view = MODES[mode].view({
      records: shown, startID: frontID, sort, columns, open: pullOut, moved: (record) => { frontID = record.id; },
    });
    place.replaceChildren(...[total, view.element].filter(Boolean));
    view.start?.();
  } else if (search?.trim()) {
    nothing(h('h2', {}, 'No records match'), h('p', {}, 'Try an artist or a shorter word.'),
      h('button', { class: 'wide chosen-button', onclick: () => {
        search = '';
        show();
        main.querySelector('.search').focus();
      } }, 'Clear search'));
  } else if (chosen?.rule && !words) {
    nothing(h('h2', {}, 'Nothing fits this crate yet'), h('p', {}, `Records that match ${filterWords(chosen.rule)} are added by themselves.`),
      h('button', { class: 'wide chosen-button', onclick: async () => {
        await changeCrate(chosen, shelves);
        show();
      } }, 'Change what goes in'));
  } else if (chosen && !words) {
    const crate = chosen;
    nothing(h('h2', {}, 'This crate is empty'), h('p', {}, 'Tick the records that belong in it, or add them from their own screens.'),
      h('button', { class: 'wide chosen-button', onclick: () => chooseRecords(crate) }, 'Choose records'));
  } else {
    nothing(h('h2', {}, 'No records match'), h('p', {}, 'Choose fewer things to narrow them by.'),
      h('button', { class: 'wide chosen-button', onclick: showAll }, 'Show all'));
  }
}

/** The records in the crate that's showing, as narrowed by what's been chosen. */
function chosenRecords() {
  const totals = playTotals(plays), crate = crates.find((each) => each.id === filter.crate);
  return filterRecords(crate ? recordsIn(records, crate, totals) : records, { ...filter, crate: null }, totals);
}

/** Picks a record from those, for when it's hard to. */
const playSomething = () => openSlots({
  pool: chosenRecords,
  words() {
    const number = chosenRecords().length, words = filterWords(filter);
    const crate = crates.find((each) => each.id === filter.crate);
    if (crate) return `From ${crate.name}, ${count(number, 'record')}${words ? `: ${words}` : ''}`;
    return words ? `From ${count(number, 'record')}: ${words}` : `From all ${count(number, 'record')}`;
  },
  change: (changed) => openShow({
    shelves, filter, hasPlays: plays.length > 0,
    apply(next) {
      const number = choose(next);
      changed();
      return number;
    },
    manage: () => openCrates({ shelves, changed: () => { show(); changed(); } }),
    choose: (crate) => openCrateRecords({ crate, shelves, changed: () => { show(); changed(); } }),
  }),
  open(record, source) {
    const now = records.find((each) => each.id === record.id);
    if (now) pullOut(now, source);
    return Boolean(now);
  },
});

/** Shows what's been chosen, from the start. Returns how many records that is. */
function choose(next) {
  if (JSON.stringify(next) !== JSON.stringify(filter)) frontID = null;
  filter = next;
  show();
  return found;
}

// Swiping sideways goes through all the records and then each crate.
swipeAcross(main, {
  // Not under the covers on the shelf, where a sideways drag is for moving through them.
  from: '.masthead, .results:not(:has(.rack-title))',
  panel: () => main.querySelector('.results'),
  isOn: () => search === null && crates.length > 0 && records.length > 0,
  has: (by) => crateBeside(crates, filter.crate, by) !== undefined,
  go(by) {
    const crate = crateBeside(crates, filter.crate, by);
    places.set(filter.crate, frontID);
    filter = { ...filter, crate };
    // Each is found as it was left.
    frontID = places.get(crate) ?? null;
    show();
  },
});

/** Where the showing crate comes among them, as dots. A count, if there are too many for that. */
function crateDots() {
  if (!crates.length) return null;
  const ids = [null, ...crates.map((crate) => crate.id)], at = ids.indexOf(filter.crate);
  return h('span', { class: 'crate-dots', 'aria-hidden': 'true' },
    ids.length > 10 ? `${at + 1} of ${ids.length}` : ids.map((_, i) => h('i', { class: i === at && 'on' })));
}

const showChoices = () => openShow({
  shelves, filter, hasPlays: plays.length > 0, apply: choose, manage: () => openCrates({ shelves, changed: show }), choose: chooseRecords,
});
const chooseRecords = (crate) => openCrateRecords({ crate, shelves, changed: show });

/** The user's crates, and what can be done with them. */
const shelves = {
  all: () => crates,
  records: () => records,
  totals: () => playTotals(plays),
  async add(name, rule) {
    const crate = newCrate(name, crates, rule);
    await saveCrates([crate]);
    crates = inOrder([...crates, crate]);
    return crate;
  },
  async change(crate, changes) {
    const changed = { ...crate, ...changes };
    // One left with no rule is filled by hand from now on.
    if (!changed.rule) delete changed.rule;
    await saveCrates([changed]);
    crates = crates.map((each) => (each.id === crate.id ? changed : each));
  },
  async moveUp(crate) {
    const moved = movedUp(crates, crate.id);
    await saveCrates(moved);
    crates = moved;
  },
  async remove(crate) {
    await deleteCrate(crate.id);
    // So that a sync doesn't make it again.
    if (crate.discogs) skipFolder(crate.discogs.user, crate.discogs.folder);
    crates = crates.filter((each) => each.id !== crate.id);
    for (const record of records) if (isIn(record, crate.id)) Object.assign(record, outOfCrate(record, crate));
  },
  async put(record, crate, wanted) {
    await setInCrate(record.id, crate.id, wanted);
    // The same record is changed here, so that saving it later doesn't undo this.
    record.crateIDs = crateIDsWith(record, crate.id, wanted);
    crateChanges += 1;
  },
};

async function reload() {
  [records, plays, crates] = await Promise.all([allRecords(), allPlays(), allCrates()]);
  crates = inOrder(crates);
  // Before drawing, so what's on its way to Discogs isn't also listed as waiting.
  sendWaiting();
  show();
  // Not waited for, as it takes a second or so for each.
  fillGaps().catch(() => {});
}

/** The list is made anew at each change, so a screen can tell that there's been one. */
const history = {
  all: () => plays,
  of: (record) => plays.filter((play) => play.recordID === record.id),
  record: (id) => records.find((record) => record.id === id),
  async save(play) {
    await savePlay(play);
    plays = [...plays.filter((other) => other.id !== play.id), play];
  },
  async remove(play) {
    await deletePlay(play.id);
    plays = plays.filter((other) => other.id !== play.id);
  },
};

async function save(record, pictures) {
  const before = records.find((each) => each.id === record.id);
  const isRenamed = before && (before.artist !== record.artist || before.title !== record.title);
  // A Discogs picture that was matched by name may not be the right one for a new name.
  if (isRenamed && !record.discogsInstanceID && record.discogsCover === before.discogsCover) record.discogsCover = null;
  // A new one is to go to Discogs too. It's noted on the record, so it still goes if there's no connection now.
  if (!before && discogsAccount() && isAddingNew() && isOnlyHere(record)) record.discogsPending = true;
  await saveRecord(record, pictures);
  // With new names there may be something to find where there wasn't.
  if (isRenamed) {
    delete tried[record.id];
    delete coversTried[record.id];
  }
  // Asks the browser not to clear the library when the device runs low on space.
  navigator.storage?.persist?.().catch(() => {});
  frontID = record.id;
  // A new record may not match the search or what's chosen, and would seem to be missing.
  if (!records.some((r) => r.id === record.id)) {
    search = null;
    // Stays in the crate or choice that was showing if the new one belongs there.
    const totals = playTotals(plays), crate = crates.find((each) => each.id === filter.crate);
    const there = crate ? recordsIn([record], crate, totals) : [record];
    if (!filterRecords(there, { ...filter, crate: null }, totals).length) filter = NO_FILTER;
  }
  await reload();
}

const add = () => openFinder({ records, save, open: pullOut });
let isPulling = false;

async function pullOut(record, source) {
  // A second tap while it's still on its way out.
  if (isPulling) return;
  isPulling = true;
  const rating = record.rating ?? null, before = plays, cratesBefore = crateChanges;
  try {
    await openRecord(record, source, {
      edit: (chosen, options) => openEditor(chosen, save, options), chooseVersion, remove, history, shelves, addToDiscogs: offerToDiscogs,
      // Songs can arrive after the record has been changed or deleted, which this mustn't undo.
      async keep(chosen) {
        if (!records.includes(chosen)) return;
        // A cover may have arrived from Discogs since this screen opened.
        const saved = await loadRecord(chosen.id);
        if (!chosen.coverID && saved?.coverID) Object.assign(chosen, { coverID: saved.coverID, coverColor: saved.coverColor });
        if (!chosen.discogsCover && saved?.discogsCover) chosen.discogsCover = saved.discogsCover;
        await saveRecord(chosen);
      },
      // The library only needs drawing again if what's changed decides what's where.
      closed() {
        const rule = crates.find((each) => each.id === filter.crate)?.rule;
        const isRatingUsed = sort === 'rating' || filter.rating > 0 || rule?.rating > 0;
        const arePlaysUsed = sort === 'mostPlayed' || sort === 'recent' || filter.isNeverPlayed || rule?.isNeverPlayed;
        if (isStale) {
          isStale = false;
          reload().catch(() => {});
        } else if ((record.rating ?? null) !== rating && isRatingUsed || plays !== before && arePlaysUsed
          || crateChanges !== cratesBefore && filter.crate) show();
      },
    });
  } finally {
    isPulling = false;
  }
}

function chooseVersion(record, closeRecord) {
  const album = { albumID: record.albumID, title: record.title, artist: record.artist, versions: [] };
  const versions = openVersions(album, {
    note: (version) => (version.id === record.musicBrainzID ? 'The one you have now' : ''),
    choose(version) {
      // Another pressing isn't the one Discogs listed.
      const details = version ? { ...detailsFrom(version), discogsID: null, country: version.place } : { musicBrainzID: null };
      // What's already there is kept when the new version has nothing to say about it.
      for (const [name, value] of Object.entries(details)) if (value === '' && record[name]) delete details[name];
      openEditor(record, async (changed, pictures) => {
        await save(changed, pictures);
        versions.close();
        closeRecord();
      }, {
        details, note: 'Check the details, then save.',
        // The one there may be the user's own photo.
        getCover: version && !record.coverID && !record.discogsCover ? () => artworkFor({ ...record, musicBrainzID: version.id, albumID: version.groupID }) : undefined,
      });
    },
  });
}

async function remove(record) {
  try {
    await deleteRecords([record]);
    // So that the next sync doesn't bring it straight back.
    if (record.discogsInstanceID) leaveOut(record.discogsInstanceID);
    await reload();
    return true;
  } catch {
    alert('The record couldn’t be deleted. Try again.');
    return false;
  }
}

async function tryOut(button) {
  button.disabled = true;
  button.textContent = 'Getting the covers…';
  let missing = 0;
  try {
    missing = await addSamples(saveRecord, (done, total) => { button.textContent = `Getting the covers… ${done} of ${total}`; });
  } catch {
    alert('The albums couldn’t all be added.');
  }
  await reload();
  if (missing) alert(`${count(missing, 'cover')} couldn’t be downloaded. Remove the well-known albums from the ⋯ menu and try again later.`);
}

function openMenu() {
  const status = h('p', { role: 'status' });
  const samples = records.filter((record) => record.isSample);
  const own = records.filter((record) => !record.isSample);
  const sorting = h('select', { id: 'sort', onchange: () => sortBy(sorting.value) }, Object.entries(SORTS).map(([value, name]) => h('option', { value, selected: value === sort }, name)));
  const currency = h('select', { id: 'currency', 'aria-describedby': 'currency-note', onchange: () => {
    chooseCurrency(currency.value);
    // The total lists this currency first.
    show();
  } },
    CURRENCIES.map((code) => h('option', { value: code, selected: code === chosenCurrency() }, currencyName(code))));
  const hide = h('button', { class: 'outline pill toggle', 'aria-pressed': String(areValuesHidden()), 'aria-describedby': 'hide-note', onclick: () => {
    hideValues(!areValuesHidden());
    hide.setAttribute('aria-pressed', String(areValuesHidden()));
    show();
  } }, icon('check'), 'Hide values');

  // Made ahead of time, as iPhones only allow sharing straight after a tap.
  let file = null;
  const backup = h('button', { class: 'wide chosen-button', disabled: true, onclick: saveFile }, 'Save a backup');
  async function prepare() {
    if (!own.length && !plays.length && !crates.length) return;
    status.textContent = 'Getting the backup ready…';
    try {
      // Plays of the albums added to try it out are left out with them.
      const tried = new Set(samples.map((record) => record.id));
      const blob = await makeBackup(own, async (id) => {
        const [photo, thumb] = await Promise.all([loadPhoto(id), thumbFor(id)]);
        return photo && thumb ? { photo, thumb } : null;
      }, plays.filter((play) => !tried.has(play.recordID)), crates);
      const day = new Date().toLocaleDateString('sv');
      file = new File([blob], `CrateMate backup ${day}.json`, { type: 'application/json' });
      backup.disabled = false;
      status.textContent = '';
    } catch {
      status.textContent = 'The backup couldn’t be made. Try again.';
    }
  }
  async function saveFile() {
    // The settings go in now, as they can be changed while this is open.
    const whole = new File([file, settingsLine(readSettings())], file.name, { type: file.type });
    if (isApple && navigator.canShare?.({ files: [whole] })) {
      try {
        await navigator.share({ files: [whole] });
      } catch (error) {
        if (error.name !== 'AbortError') status.textContent = 'The backup couldn’t be saved. Try again.';
      }
      return;
    }
    const url = URL.createObjectURL(whole);
    h('a', { href: url, download: whole.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  async function restore(event) {
    const [chosen] = event.target.files;
    event.target.value = '';
    if (!chosen || !confirm('Restore this backup? Its records and settings replace the same ones here. Your other records stay.')) return;
    status.textContent = 'Restoring…';
    try {
      let hasSettings = false;
      const { restored, missing } = await readBackup(chosen, saveRecord, savePlay, (crate) => saveCrates([crate]), (settings) => {
        applySettings(settings);
        hasSettings = true;
      });
      status.textContent = `${count(restored, 'record')} restored${hasSettings ? ', with your settings' : ''}.`
        + (missing ? ` ${count(missing, 'record')} couldn’t be read from the file.` : '');
    } catch (error) {
      status.textContent = error instanceof BackupError ? error.message : 'The backup couldn’t be restored. Some records may be missing.';
    }
    readChoices();
    currency.value = chosenCurrency();
    hide.setAttribute('aria-pressed', String(areValuesHidden()));
    sorting.value = sort;
    await reload();
  }

  const dialog = openDialog('sheet', 'Settings', [
    // At the top, so closing it never needs a scroll.
    h('div', { class: 'sheet-head' }, h('h2', {}, 'Settings'), h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Done')),
    // Settings closes, as the backup it has ready wouldn't have any changes made to the plays.
    records.length + plays.length > 0 && h('button', { class: 'wide outline', onclick: () => {
      dialog.close();
      openHistory({ history, changed: show });
    } }, 'Play history'),
    plays.length > 0 && h('button', { class: 'wide outline', onclick: () => {
      dialog.close();
      openYearReview({ plays, records });
    } }, 'Year in review'),
    h('button', { class: 'wide outline', onclick: () => {
      dialog.close();
      showDiscogs();
    } }, discogsAccount() ? `Discogs: ${discogsAccount().username}` : 'Connect Discogs'),
    h('button', { class: 'wide outline', onclick: () => {
      dialog.close();
      openWhatsNew();
    } }, 'What’s new'),
    h('div', { class: 'field' }, h('label', { for: 'currency' }, 'Currency'), currency,
      h('p', { class: 'note', id: 'currency-note' }, 'Used for values you add from now on. Ones already saved keep their own currency.')),
    h('div', { class: 'field' }, h('div', { class: 'row' }, hide),
      h('p', { class: 'note', id: 'hide-note' }, 'Leaves out what records are worth, here and on the cards you share. Nothing is deleted.')),
    records.length > 0 && h('div', { class: 'field' }, h('label', { for: 'sort' }, 'Sort by'), sorting),
    h('p', {}, 'Your records and settings are kept on this device. Save a backup now and then, somewhere like iCloud Drive. It leaves out your Discogs token.'),
    backup,
    h('label', { class: 'wide outline file-button' }, 'Restore a backup',
      h('input', { type: 'file', accept: '.json,application/json', class: 'file', onchange: restore })),
    samples.length === 0 && records.length > 0 && h('button', { class: 'quiet', onclick: async (event) => {
      await tryOut(event.currentTarget);
      dialog.close();
    } }, 'Add some well-known albums to try'),
    samples.length > 0 && h('button', { class: 'quiet danger', onclick: async (event) => {
      event.currentTarget.disabled = true;
      try {
        await deleteRecords(samples, { withPlays: true });
        await reload();
        dialog.close();
      } catch {
        status.textContent = 'They couldn’t be removed. Try again.';
      }
    } }, `Remove the ${count(samples.length, 'record')} added to try it out`),
    status,
  ].filter(Boolean));
  prepare();
}

// Taking a photo can close the app on a busy phone, so it opens where it was left as quickly as it can.
reload().catch(() => {
  main.replaceChildren(h('div', { class: 'empty' }, h('h2', {}, 'Your library couldn’t be opened'),
    h('p', {}, 'If you’re browsing privately, try a normal tab. Otherwise, close CrateMate and open it again.')));
});
// What couldn't be sent without a connection is tried again once there is one.
addEventListener('online', () => {
  sentUnasked.clear();
  sendWaiting();
});
navigator.serviceWorker?.register('sw.js').catch(() => {});
