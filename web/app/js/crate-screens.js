// Choosing what the library shows, and the screens for the user's crates.
//
// `shelves` is the library's: `all()` crates, `records()`, `totals()` of plays, `add(name, rule)`,
// `change(crate, changes)`, `moveUp(crate)`, `remove(crate)` and `put(record, crate, wanted)`.
import { byline, coverElement, loadCover, unloadCover } from './cover.js';
import { isIn, recordsIn } from './crate-list.js';
import { GENRES } from './genres.js';
import {
  NO_FILTER, RATINGS, artistNamed, cleanRule, decadeName, filterChoices, filterRecords, filterWords, formatKind, isBy, minimumName, searchRecords, sortRecords,
} from './records.js';
import { swipeBack } from './swipe.js';
import { count, h, icon, openDialog } from './ui.js';

const FAILED = 'That couldn’t be saved. Try again.';

/**
 * A row of buttons with one for each crate, made again only when the crates change,
 * so that focus stays on the one tapped. `isOn` says which are pressed.
 */
function crateButtons(label, shelves, make, isOn) {
  const row = h('div', { class: 'row', role: 'group', 'aria-label': label });
  let made = null;
  return {
    row,
    draw() {
      const crates = shelves.all(), names = JSON.stringify(crates.map((crate) => [crate.id, crate.name]));
      if (names !== made) {
        made = names;
        row.replaceChildren(...make(crates));
      }
      for (const button of row.querySelectorAll('[data-crate]')) {
        button.setAttribute('aria-pressed', String(isOn(button.dataset.crate || null)));
      }
    },
  };
}

/** Runs a change, and says if it couldn't be saved. */
async function attempt(change) {
  try {
    await change();
    return true;
  } catch {
    alert(FAILED);
    return false;
  }
}

const COMMON_FORMATS = ['LP', '12-inch', '10-inch', '7-inch'];
const COMMON_DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

/** A labelled list to pick one of `values` from, or none. */
function choice(id, label, any, values, now, changed, words = String) {
  const element = h('select', { id, onchange: () => changed(element.value) },
    h('option', { value: '' }, any), values.map((value) => h('option', { value }, words(value))));
  element.value = now || '';
  return h('div', { class: 'field' }, h('label', { for: id }, label), element);
}

/** Everything there is, with what there could be, once each. */
const together = (...lists) => [...new Map(lists.flat().filter((each) => each !== null).map((each) => [String(each).toLowerCase(), each])).values()];

/**
 * Asks what a crate is called and, if `canFill`, what fills it by itself. A new one named after an artist fills
 * with theirs. Made from a `record`'s screen, only that record's artist does, as the record goes in it.
 * Gives { name, rule }, or null if they think better of it. `rule` is null for a crate filled by hand.
 */
function askCrate(heading, { shelves, name = '', rule = null, action = 'Add', canFill = true, record = null }) {
  return new Promise((resolve) => {
    let result = null, now = { ...NO_FILTER, ...rule };
    const offered = filterChoices(shelves.records());
    // Left empty, the name says what's in it.
    const called = () => input.value.trim() || filterWords(now);
    const input = h('input', { id: 'crate-name', value: name, maxlength: 40, autocomplete: 'off', enterkeyhint: 'done' });
    const save = h('button', { class: 'wide chosen-button', type: 'submit' }, action);
    // A new crate named after an artist in the library is taken to be of theirs, until the artist is chosen here.
    let isArtistChosen = action !== 'Add' || rule !== null;
    input.addEventListener('input', () => {
      if (isArtistChosen) return;
      const artist = artistNamed(shelves.records(), input.value);
      now = { ...now, artist: artist && (!record || isBy(record, artist)) ? artist : null };
      if (!canFill) return;
      const list = byArtist.querySelector('select');
      // One who's only on records with others isn't in the list yet.
      if (now.artist && ![...list.options].some((option) => option.value === now.artist)) list.append(h('option', {}, now.artist));
      list.value = now.artist ?? '';
    });
    const matching = h('p', { class: 'note', role: 'status' });

    function refresh() {
      const made = cleanRule(now);
      save.disabled = !called();
      input.placeholder = filterWords(now);
      if (canFill) never.setAttribute('aria-pressed', String(now.isNeverPlayed));
      matching.textContent = made
        ? `${count(filterRecords(shelves.records(), made, shelves.totals()).length, 'record')} now. Ones you add later join by themselves.`
        : canFill ? 'Leave these as they are to choose the records yourself.' : '';
    }
    const set = (field) => (value) => {
      const isNumber = field === 'decade' || field === 'rating';
      now = { ...now, [field]: value === '' ? NO_FILTER[field] : isNumber ? Number(value) : value };
      refresh();
    };
    const never = canFill && h('button', { class: 'outline pill never', type: 'button', onclick: () => {
      now = { ...now, isNeverPlayed: !now.isNeverPlayed };
      refresh();
    } }, icon('check'), 'Never played');
    const byArtist = canFill && choice('crate-artist', 'Artist', 'Any artist', together(offered.artists, now.artist), now.artist, (value) => {
      isArtistChosen = true;
      set('artist')(value);
    });
    const filling = canFill && h('fieldset', { class: 'filling' }, h('legend', {}, 'Fill it by itself with'),
      h('div', { class: 'filters' }, byArtist,
        choice('crate-genre', 'Genre', 'Any genre', together(GENRES, offered.genres, now.genre), now.genre, set('genre')),
        choice('crate-decade', 'Decade', 'Any decade', together(COMMON_DECADES, offered.decades, now.decade).sort((a, b) => a - b),
          now.decade, set('decade'), decadeName),
        choice('crate-format', 'Format', 'Any format', together(offered.formats, COMMON_FORMATS.map(formatKind), now.format), now.format, set('format')),
        choice('crate-rating', 'Rating', 'Any rating', [...RATINGS].reverse(), now.rating, set('rating'), minimumName)),
      h('div', { class: 'row' }, never), matching);

    // At the top of the screen, clear of the keyboard.
    const dialog = openDialog('sheet naming', heading, h('form', {
      novalidate: true,
      oninput: refresh,
      onsubmit: (event) => {
        event.preventDefault();
        if (!called()) return;
        result = { name: called().slice(0, 40), rule: cleanRule(now) };
        dialog.close();
      },
    },
    h('div', { class: 'field' }, h('label', { for: 'crate-name' }, canFill ? 'Name' : heading), input),
    filling || matching,
    h('div', { class: 'row' }, h('button', { class: 'wide outline', type: 'button', onclick: () => dialog.close() }, 'Cancel'), save)),
    { onClose: () => resolve(result) });
    refresh();
    // Not when there are already choices to look over, which the keyboard would cover.
    if (!canFill || !name && !rule) {
      input.focus();
      input.select();
    }
  });
}

/** Asks about a new crate and makes it. Null if there's no new one. */
async function addCrate(shelves, options = {}) {
  const answer = await askCrate('New crate', { shelves, ...options });
  if (!answer) return null;
  let crate = null;
  await attempt(async () => { crate = await shelves.add(answer.name, answer.rule); });
  return crate;
}

/** Changes the name of a crate and, for one that fills itself, what fills it. */
export async function changeCrate(crate, shelves) {
  const isSmart = Boolean(crate.rule);
  const answer = await askCrate(isSmart ? 'Change crate' : 'Rename crate',
    { shelves, name: crate.name, rule: crate.rule, action: isSmart ? 'Save' : 'Rename', canFill: isSmart });
  if (!answer) return;
  await attempt(() => shelves.change(crate, isSmart ? { name: answer.name, rule: answer.rule } : { name: answer.name }));
}

/**
 * The sheet that chooses what the library shows. `apply(filter)` shows it behind the sheet and
 * returns how many records there are. `manage()` and `choose(crate)` open the crate screens.
 */
export function openShow({ shelves, filter, hasPlays, apply, manage, choose }) {
  let now = { ...filter };
  const offered = filterChoices(shelves.records());
  const done = h('button', { class: 'wide chosen-button', onclick: () => dialog.close() });
  const chip = (id, name) => h('button', { class: 'outline pill', 'data-crate': id, onclick: () => change({ crate: id || null }) }, name);
  const chips = crateButtons('Crate', shelves, (crates) => [
    chip('', 'All records'), ...crates.map((crate) => chip(crate.id, crate.name)),
    h('button', { class: 'outline pill', onclick: async () => {
      const crate = await addCrate(shelves);
      if (crate) change({ crate: crate.id });
    } }, icon('plus'), 'New crate'),
  ], (id) => now.crate === id);
  const keep = h('button', { class: 'wide outline', onclick: async () => {
    const { crate: _, ...rule } = now;
    const crate = await addCrate(shelves, { rule, name: filterWords(now).slice(0, 40) });
    if (!crate) return;
    // The crate holds these now, so the choices that made it are let go.
    for (const field of selects) field.querySelector('select').value = '';
    change({ ...NO_FILTER, crate: crate.id });
  } }, icon('plus'), 'Make a crate of these');
  const pick = h('button', { class: 'quiet', onclick: () => {
    dialog.close();
    choose(shelves.all().find((crate) => crate.id === now.crate));
  } }, 'Choose records');
  const edit = h('button', { class: 'quiet', onclick: () => { dialog.close(); manage(); } }, 'Edit crates');

  const select = (name, label, any, values, words = String) => {
    if (!values.length) return null;
    const element = h('select', { id: `show-${name}`, onchange: () => {
      const { value } = element, isNumber = name === 'decade' || name === 'rating';
      change({ [name]: value === '' ? NO_FILTER[name] : isNumber ? Number(value) : value });
    } }, h('option', { value: '' }, any), values.map((value) => h('option', { value }, words(value))));
    element.value = now[name] || '';
    return h('div', { class: 'field' }, h('label', { for: `show-${name}` }, label), element);
  };
  const selects = [
    select('artist', 'Artist', 'Any artist', offered.artists),
    select('genre', 'Genre', 'Any genre', offered.genres),
    select('decade', 'Decade', 'Any decade', offered.decades, decadeName),
    select('format', 'Format', 'Any format', offered.formats),
    select('rating', 'Rating', 'Any rating', offered.isRated ? [...RATINGS].reverse() : [], minimumName),
  ].filter(Boolean);
  const never = hasPlays && h('button', { class: 'outline pill never', onclick: () => change({ isNeverPlayed: !now.isNeverPlayed }) },
    icon('check'), 'Never played');
  const clear = h('button', { class: 'quiet', onclick: () => {
    for (const field of selects) field.querySelector('select').value = '';
    change({ ...NO_FILTER, crate: now.crate });
  } }, 'Clear filters');

  function change(changes) {
    now = { ...now, ...changes };
    const found = apply(now);
    done.textContent = found ? `Show ${count(found, 'record')}` : 'Done';
    if (never) never.setAttribute('aria-pressed', String(now.isNeverPlayed));
    const chosen = shelves.all().find((crate) => crate.id === now.crate);
    pick.hidden = !chosen || Boolean(chosen.rule);
    // Only of the whole library, as a crate that fills itself looks through all of it.
    keep.hidden = Boolean(now.crate) || !filterWords(now);
    edit.hidden = !shelves.all().length;
    clear.hidden = !filterWords(now);
    chips.draw();
  }

  const dialog = openDialog('sheet show', 'Show', [
    h('h2', {}, 'Show'), chips.row, h('div', { class: 'row' }, pick, edit),
    selects.length > 0 && h('div', { class: 'filters' }, selects),
    h('div', { class: 'row' }, never, clear),
    keep,
    // Within reach of a thumb.
    done,
  ].filter(Boolean));
  swipeBack(dialog, () => dialog.close());
  change({});
}

/** Create, rename, reorder and delete crates. */
export function openCrates({ shelves, changed }) {
  const list = h('ul', { class: 'crate-list' });

  function draw() {
    const crates = shelves.all(), records = shelves.records();
    list.replaceChildren(...crates.map((crate, i) => h('li', {},
      h('span', {}, h('strong', {}, crate.name), crate.rule && h('em', {}, `Fills itself: ${filterWords(crate.rule)}`),
        count(recordsIn(records, crate, shelves.totals()).length, 'record')),
      i > 0 && h('button', { class: 'round', 'aria-label': `Move ${crate.name} up`, onclick: async () => {
        await attempt(() => shelves.moveUp(crate));
        draw();
      } }, icon('up')),
      h('button', { class: 'quiet', 'aria-label': `${crate.rule ? 'Change' : 'Rename'} ${crate.name}`, onclick: async () => {
        await changeCrate(crate, shelves);
        draw();
      } }, crate.rule ? 'Change' : 'Rename'),
      h('button', { class: 'quiet danger', 'aria-label': `Delete ${crate.name}`, onclick: async () => {
        if (!confirm(`Delete “${crate.name}”? Its records stay in your library.`)) return;
        await attempt(() => shelves.remove(crate));
        draw();
      } }, 'Delete'))));
    if (!crates.length) {
      list.replaceChildren(h('li', {}, 'Use crates to group records, such as favourites or all your jazz. A crate can fill itself, and a record can be in several.'));
    }
  }

  const dialog = openDialog('screen crates', 'Crates', [
    h('header', { class: 'bar' }, h('button', { class: 'outline pill', onclick: () => dialog.close() }, icon('back'), 'Back to library')),
    h('div', { class: 'scroller' }, h('h2', {}, 'Crates'), list),
    h('footer', { class: 'bar' }, h('button', { class: 'wide chosen-button', onclick: async () => {
      if (await addCrate(shelves)) draw();
    } }, 'New crate')),
  ], { onClose: changed });
  swipeBack(dialog, () => dialog.close());
  draw();
}

/** Ticks which records are in a crate. Each change is saved straight away. */
export function openCrateRecords({ crate, shelves, changed }) {
  const records = sortRecords(shelves.records(), 'artist'), covers = new Map();
  const rows = records.map((record) => {
    const cover = coverElement(record);
    covers.set(cover, record);
    const row = h('button', { class: 'tick', 'aria-pressed': String(isIn(record, crate.id)), onclick: async () => {
      const wanted = !isIn(record, crate.id);
      if (await attempt(() => shelves.put(record, crate, wanted))) row.setAttribute('aria-pressed', String(wanted));
    } }, cover, h('span', {}, h('strong', {}, record.title), byline(record)), icon('check'));
    return h('li', {}, row);
  });
  const none = h('p', { role: 'status', hidden: true }, 'No records match.');
  const search = h('input', { class: 'search', type: 'search', 'aria-label': 'Search records', placeholder: 'Search records',
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'search',
    oninput: () => {
      const found = new Set(searchRecords(records, search.value));
      rows.forEach((row, i) => { row.hidden = !found.has(records[i]); });
      none.hidden = found.size > 0;
    },
    onkeydown: (event) => { if (event.key === 'Enter') search.blur(); },
  });
  const scroller = h('div', { class: 'scroller' }, h('h2', {}, crate.name), search, none, h('ul', { class: 'ticks' }, rows));
  // Only the covers near the screen are held.
  const watcher = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    (isIntersecting ? loadCover : unloadCover)(target, covers.get(target));
  }), { root: scroller, rootMargin: '400px' });

  const dialog = openDialog('screen choosing', `Records in ${crate.name}`, [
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

const listed = new Intl.ListFormat('en', { type: 'conjunction' });

/** On a record's screen: the crates it's in, with a tap to change that. Call `draw` when the record changes. */
export function cratePanel(record, shelves) {
  const chips = crateButtons('Crates', shelves, (crates) => [
    ...crates.filter((crate) => !crate.rule).map((crate) => h('button', { class: 'outline pill', 'data-crate': crate.id, onclick: async () => {
      await attempt(() => shelves.put(record, crate, !isIn(record, crate.id)));
      draw();
    } }, icon('check'), crate.name)),
    h('button', { class: 'outline pill', onclick: async () => {
      const crate = await addCrate(shelves, { canFill: false, record });
      if (crate && !crate.rule) await attempt(() => shelves.put(record, crate, true));
      draw();
    } }, icon('plus'), 'New crate'),
  ], (id) => isIn(record, id));
  const also = h('p');
  function draw() {
    chips.draw();
    const names = shelves.all().filter((crate) => crate.rule && recordsIn([record], crate, shelves.totals()).length).map((crate) => crate.name);
    also.hidden = !names.length;
    also.textContent = `Also in ${listed.format(names)}, which ${names.length === 1 ? 'fills itself' : 'fill themselves'}.`;
  }
  draw();
  return { element: h('div', { class: 'crates-panel' }, h('h3', {}, 'Crates'), chips.row, also), draw };
}
