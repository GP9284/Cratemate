// Choosing what the library shows, and the screens for the user's crates.
//
// `shelves` is the library's: `all()` crates, `records()`, `add(name)`, `rename(crate, name)`,
// `moveUp(crate)`, `remove(crate)` and `put(record, crate, wanted)`.
import { byline, coverElement, loadCover, unloadCover } from './cover.js';
import { isIn } from './crate-list.js';
import { NO_FILTER, decadeName, filterChoices, filterWords, minimumName, RATINGS, searchRecords, sortRecords } from './records.js';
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

/** A name from the user, or null if they think better of it. */
export function askName(heading, { name = '', action = 'Add' } = {}) {
  return new Promise((resolve) => {
    let result = null;
    const input = h('input', { id: 'crate-name', value: name, maxlength: 40, autocomplete: 'off', enterkeyhint: 'done' });
    const save = h('button', { class: 'wide chosen-button', type: 'submit', disabled: !name.trim() }, action);
    // At the top of the screen, clear of the keyboard.
    const dialog = openDialog('sheet naming', heading, h('form', {
      novalidate: true,
      oninput: () => { save.disabled = !input.value.trim(); },
      onsubmit: (event) => {
        event.preventDefault();
        if (!input.value.trim()) return;
        result = input.value.trim();
        dialog.close();
      },
    },
    h('div', { class: 'field' }, h('label', { for: 'crate-name' }, heading), input),
    h('div', { class: 'row' }, h('button', { class: 'wide outline', type: 'button', onclick: () => dialog.close() }, 'Cancel'), save)),
    { onClose: () => resolve(result) });
    input.focus();
    input.select();
  });
}

/** Asks for a name and makes the crate. Null if there's no new one. */
async function addCrate(shelves) {
  const name = await askName('New crate');
  if (!name) return null;
  let crate = null;
  await attempt(async () => { crate = await shelves.add(name); });
  return crate;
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
    pick.hidden = !now.crate;
    edit.hidden = !shelves.all().length;
    clear.hidden = !filterWords(now);
    chips.draw();
  }

  const dialog = openDialog('sheet show', 'Show', [
    h('h2', {}, 'Show'), chips.row, h('div', { class: 'row' }, pick, edit),
    selects.length > 0 && h('div', { class: 'filters' }, selects),
    h('div', { class: 'row' }, never, clear),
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
      h('span', {}, h('strong', {}, crate.name), count(records.filter((record) => isIn(record, crate.id)).length, 'record')),
      i > 0 && h('button', { class: 'round', 'aria-label': `Move ${crate.name} up`, onclick: async () => {
        await attempt(() => shelves.moveUp(crate));
        draw();
      } }, icon('up')),
      h('button', { class: 'quiet', 'aria-label': `Rename ${crate.name}`, onclick: async () => {
        const name = await askName('Rename crate', { name: crate.name, action: 'Rename' });
        if (name) await attempt(() => shelves.rename(crate, name));
        draw();
      } }, 'Rename'),
      h('button', { class: 'quiet danger', 'aria-label': `Delete ${crate.name}`, onclick: async () => {
        if (!confirm(`Delete “${crate.name}”? Its records stay in your library.`)) return;
        await attempt(() => shelves.remove(crate));
        draw();
      } }, 'Delete'))));
    if (!crates.length) {
      list.replaceChildren(h('li', {}, 'Use crates to group records, such as favourites or a set for a party. A record can be in several.'));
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

/** On a record's screen: the crates it's in, with a tap to change that. */
export function cratePanel(record, shelves) {
  const chips = crateButtons('Crates', shelves, (crates) => [
    ...crates.map((crate) => h('button', { class: 'outline pill', 'data-crate': crate.id, onclick: async () => {
      await attempt(() => shelves.put(record, crate, !isIn(record, crate.id)));
      chips.draw();
    } }, icon('check'), crate.name)),
    h('button', { class: 'outline pill', onclick: async () => {
      const crate = await addCrate(shelves);
      if (crate) await attempt(() => shelves.put(record, crate, true));
      chips.draw();
    } }, icon('plus'), 'New crate'),
  ], (id) => isIn(record, id));
  chips.draw();
  return h('div', { class: 'crates-panel' }, h('h3', {}, 'Crates'), chips.row);
}
