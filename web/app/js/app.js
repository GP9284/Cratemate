// The library screen, and what ties the others together.
import { BackupError, makeBackup, readBackup } from './backup.js';
import { coverFlowView } from './cover-flow.js';
import { crateView } from './crate.js';
import { importState, watchImport } from './discogs-import.js';
import { openDiscogs } from './discogs-screen.js';
import { discogsAccount, leaveOut } from './discogs.js';
import { openEditor } from './editor.js';
import { openFinder } from './finder.js';
import { detailsFrom, downloadCover } from './lookup.js';
import { openHistory } from './play-log.js';
import { playTotals } from './plays.js';
import { openRecord } from './record-view.js';
import { RATINGS, SORTS, minimumName, onlyShown, searchRecords, shownName, sortRecords } from './records.js';
import { addSamples } from './samples.js';
import { allPlays, allRecords, deletePlay, deleteRecords, loadPhoto, loadRecord, loadThumb, savePlay, saveRecord } from './store.js';
import { count, h, icon, openDialog } from './ui.js';
import { CURRENCIES, chooseCurrency, chosenCurrency, currencyName, totalText } from './value.js';
import { openVersions } from './versions.js';
import { wallView } from './wall.js';
import { openYearReview } from './year-screen.js';
import { offeredYear, yearsOf } from './year.js';

const main = document.querySelector('main');
// The colours are for the bar at the top of the phone, in light and dark.
const MODES = {
  crate: { name: 'Crate', view: crateView, colors: ['#d3e6e6', '#10363e'] },
  coverFlow: { name: 'Cover flow', view: coverFlowView, colors: ['#fbeaf1', '#1f1024'] },
  wall: { name: 'Wall', view: wallView, colors: ['#ffffff', '#17151b'] },
};
const remembered = (key, choices, usual) => {
  const value = localStorage.getItem(key);
  return Object.hasOwn(choices, value) ? value : usual;
};
let records = [], plays = [], view = null, frontID = null;
let sort = remembered('sort', SORTS, 'color'), mode = remembered('mode', MODES, 'crate');
let columns = Number(remembered('wallColumns', { 2: 1, 3: 1, 4: 1 }, '3'));
/** What's being searched for, or null when the search field is closed. */
let search = null;
/** Which records show, as `onlyShown` takes it. Never remembered, so none seem to be lost. */
let shown = 0;

const isOnHomeScreen = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

const roundButton = (label, name, onclick) => h('button', { class: 'round', 'aria-label': label, onclick }, icon(name));
const pill = (name, isChosen, onclick) => h('button', { class: 'choice', 'aria-pressed': String(isChosen), onclick }, name);

function show() {
  document.documentElement.dataset.mode = mode;
  document.querySelectorAll('meta[name=theme-color]').forEach((meta, i) => { meta.content = MODES[mode].colors[i]; });
  if (!records.length) search = null;
  if (shown === 'never' ? !plays.length : !records.some((record) => record.rating)) shown = 0;
  // Safari and the Home Screen don't share what they've saved.
  const hint = isApple && !isOnHomeScreen && search === null && h('p', { class: 'hint' },
    'Tap Share, then Add to Home Screen, before adding records. Ones you add here in Safari won’t appear in the Home Screen app.');
  // Under the title, where it has the whole width.
  const total = search === null && totalText(records, chosenCurrency());
  main.replaceChildren(...[
    search === null ? titleBar() : searchBar(),
    total && h('p', { class: 'total worth' }, total),
    search === null && yearOffer(),
    search === null && importLine(),
    records.length > 0 && h('div', { class: 'modes', role: 'group', 'aria-label': 'Library view' },
      Object.entries(MODES).map(([value, { name }]) => pill(name, value === mode, () => {
        mode = value;
        localStorage.setItem('mode', mode);
        show();
      }))),
    records.length > 0 && mode === 'wall' && wallControls(),
    hint,
    h('div', { class: 'results' }),
  ].filter(Boolean));
  main.querySelector('.sorts [aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  showRecords();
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

watchImport(({ isRunning, message }) => {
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
  async remove(gone) {
    await deleteRecords(gone);
    await reload();
  },
  async changed() {
    navigator.storage?.persist?.().catch(() => {});
    await refresh();
  },
};

const showDiscogs = () => openDiscogs({ library: discogsLibrary });

const titleBar = () => h('header', { class: 'top' },
  h('div', {}, h('h1', {}, 'Library'), records.length > 0 && h('p', {}, count(records.length, 'record'))),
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
      h('h2', {}, 'No records yet'), h('p', {}, 'Add the first one from your collection.'),
      h('button', { class: 'wide chosen-button', onclick: add }, 'Add a record'),
      h('button', { class: 'wide outline', onclick: showDiscogs }, 'Import from Discogs'),
      h('button', { class: 'plain-button', onclick: (event) => tryOut(event.currentTarget) }, 'Try it with well-known albums')));
    return;
  }
  const totals = playTotals(plays);
  const found = sortRecords(searchRecords(onlyShown(records, shown, totals), search ?? ''), sort, totals);
  // Says when records are being left out, with the way to get them back.
  const total = shown
    ? h('div', { class: 'total filtered' },
      h('p', { role: 'status' }, `${count(found.length, 'record')} ${shownName(shown)}`),
      h('button', { class: 'text-button', onclick: () => { shown = 0; show(); } }, 'Show all'))
    : search?.trim() && h('p', { class: 'total', role: 'status' }, count(found.length, 'record'));
  if (found.length) {
    view = MODES[mode].view({
      records: found, startID: frontID, sort, columns, open: pullOut, moved: (record) => { frontID = record.id; },
    });
    place.replaceChildren(...[total, view.element].filter(Boolean));
    view.start?.();
  } else if (!search?.trim()) {
    place.replaceChildren(total, h('div', { class: 'empty no-matches' },
      h('h2', {}, 'No records match'), h('p', {}, shown === 'never' ? 'You’ve played every one.' : 'Rate a record from its screen, or show them all.')));
  } else {
    place.replaceChildren(total, h('div', { class: 'empty no-matches' },
      h('h2', {}, 'No records match'), h('p', {}, 'Try an artist or a shorter word.'),
      h('button', { class: 'wide chosen-button', onclick: () => {
        search = '';
        show();
        main.querySelector('.search').focus();
      } }, 'Clear search')));
  }
}

async function reload() {
  [records, plays] = await Promise.all([allRecords(), allPlays()]);
  show();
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
  await saveRecord(record, pictures);
  // Asks the browser not to clear the library when the device runs low on space.
  navigator.storage?.persist?.().catch(() => {});
  frontID = record.id;
  // A new record may not match the search or have the rating, and would seem to be missing.
  if (!records.some((r) => r.id === record.id)) {
    search = null;
    shown = 0;
  }
  await reload();
}

const add = () => openFinder({ records, save, open: pullOut });
let isPulling = false;

async function pullOut(record, source) {
  // A second tap while it's still on its way out.
  if (isPulling) return;
  isPulling = true;
  const rating = record.rating ?? null, before = plays;
  try {
    await openRecord(record, source, {
      edit: (chosen, options) => openEditor(chosen, save, options), chooseVersion, remove, history,
      // Songs can arrive after the record has been changed or deleted, which this mustn't undo.
      async keep(chosen) {
        if (!records.includes(chosen)) return;
        // A cover may have arrived from Discogs since this screen opened.
        const saved = await loadRecord(chosen.id);
        if (!chosen.coverID && saved?.coverID) Object.assign(chosen, { coverID: saved.coverID, coverColor: saved.coverColor });
        await saveRecord(chosen);
      },
      // The library only needs drawing again if what's changed decides what's where.
      closed() {
        const isRatingUsed = sort === 'rating' || typeof shown === 'number' && shown > 0;
        const arePlaysUsed = sort === 'mostPlayed' || sort === 'recent' || shown === 'never';
        if (isStale) {
          isStale = false;
          reload().catch(() => {});
        } else if ((record.rating ?? null) !== rating && isRatingUsed || plays !== before && arePlaysUsed) show();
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
        getCover: version && !record.coverID ? () => downloadCover(version) : undefined,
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

  // Made ahead of time, as iPhones only allow sharing straight after a tap.
  let file = null;
  const backup = h('button', { class: 'wide chosen-button', disabled: true, onclick: saveFile }, 'Save a backup');
  async function prepare() {
    if (!own.length && !plays.length) return;
    status.textContent = 'Getting the backup ready…';
    try {
      // Plays of the albums added to try it out are left out with them.
      const tried = new Set(samples.map((record) => record.id));
      const blob = await makeBackup(own, async (id) => {
        const [photo, thumb] = await Promise.all([loadPhoto(id), loadThumb(id)]);
        return photo && thumb ? { photo, thumb } : null;
      }, plays.filter((play) => !tried.has(play.recordID)));
      const day = new Date().toLocaleDateString('sv');
      file = new File([blob], `CrateMate backup ${day}.json`, { type: 'application/json' });
      backup.disabled = false;
      status.textContent = '';
    } catch {
      status.textContent = 'The backup couldn’t be made. Try again.';
    }
  }
  async function saveFile() {
    if (isApple && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (error) {
        if (error.name !== 'AbortError') status.textContent = 'The backup couldn’t be saved. Try again.';
      }
      return;
    }
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  async function restore(event) {
    const [chosen] = event.target.files;
    event.target.value = '';
    if (!chosen || !confirm('Restore this backup? Records in it replace the same ones here. Your other records stay.')) return;
    status.textContent = 'Restoring…';
    try {
      const { restored, missing } = await readBackup(chosen, saveRecord, savePlay);
      status.textContent = `${count(restored, 'record')} restored.`
        + (missing ? ` ${count(missing, 'record')} couldn’t be read from the file.` : '');
    } catch (error) {
      status.textContent = error instanceof BackupError ? error.message : 'The backup couldn’t be restored. Some records may be missing.';
    }
    await reload();
  }

  const isRated = records.some((record) => record.rating);
  const choices = [
    [0, 'All records'], ...(isRated ? [...RATINGS].reverse().map((value) => [value, minimumName(value)]) : []),
    ...(plays.length ? [['never', 'Never played']] : []),
  ];
  const showing = h('select', { id: 'showing', onchange: () => {
    shown = showing.value === 'never' ? 'never' : Number(showing.value);
    frontID = null;
    show();
  } }, choices.map(([value, name]) => h('option', { value, selected: value === shown }, name)));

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
    h('div', { class: 'field' }, h('label', { for: 'currency' }, 'Currency'), currency,
      h('p', { class: 'note', id: 'currency-note' }, 'Used for values you add from now on. Ones already saved keep their own currency.')),
    records.length > 0 && h('div', { class: 'field' }, h('label', { for: 'sort' }, 'Sort by'), sorting),
    choices.length > 1 && h('div', { class: 'field' }, h('label', { for: 'showing' }, 'Show'), showing),
    h('p', {}, 'Your records are only kept on this device. Save a backup now and then, somewhere like iCloud Drive.'),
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
navigator.serviceWorker?.register('sw.js').catch(() => {});
