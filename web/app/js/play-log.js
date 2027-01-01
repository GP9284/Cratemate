// Noting what's been played: the buttons on a record's screen, one play's details, and the list of them.
import { coverElement, loadCover } from './cover.js';
import { dayOf, newPlay, onDay, playSummary, sideCounts, sidesName, sidesOf } from './plays.js';
import { h, openDialog } from './ui.js';

const NOT_SAVED = 'The play couldn’t be saved. Try again.';
const NOT_DELETED = 'The play couldn’t be deleted. Try again.';

/**
 * `history` is the library's: `of(record)`, `all()`, `record(id)`, `save(play)` and `remove(play)`. `changed` follows
 * each change. `playID` is the play noted here, and `adopt(id)` takes on one noted on the turntable.
 */
export function playPanel(record, history, changed = () => {}) {
  /** The play noted since the record was opened. It may since have been deleted from the list. */
  let loggedID = null, isSaving = false;
  const find = () => history.of(record).find((play) => play.id === loggedID);

  const main = h('button', { class: 'wide solid', onclick: log });
  const sides = h('button', { class: 'wide outline', onclick: () => {
    const play = find();
    openPlay({ record, play, history, done(saved) {
      // An earlier play added here leaves today's still to note.
      if (saved && !play && dayOf(saved.date) === dayOf(Date.now())) loggedID = saved.id;
      draw();
    } });
  } });
  const status = h('p', { role: 'status' });
  const undo = h('button', { class: 'text-button', 'aria-label': 'Undo play', onclick: async () => {
    try {
      await history.remove(find());
    } catch {
      alert(NOT_DELETED);
    }
    draw();
  } }, 'Undo');
  const logged = h('div', { class: 'logged' }, status, undo);
  const summary = h('p'), counts = h('p');
  const list = h('button', { class: 'outline pill', onclick: () => openHistory({ record, history, changed: draw }) }, 'Play history');

  async function log() {
    if (isSaving) return;
    isSaving = true;
    const play = newPlay(record, sidesOf(record));
    try {
      await history.save(play);
      loggedID = play.id;
    } catch {
      alert(NOT_SAVED);
    }
    isSaving = false;
    draw();
  }

  function draw() {
    changed();
    const plays = history.of(record), play = find();
    // Off once it's noted, so a second tap doesn't count twice.
    main.disabled = Boolean(play);
    main.textContent = play ? 'Played' : 'Played it';
    sides.textContent = play ? 'Change' : 'Choose sides';
    status.textContent = play ? `Noted: ${sidesName(play.sides)}` : '';
    logged.hidden = !play;
    summary.hidden = counts.hidden = list.hidden = !plays.length;
    if (!plays.length) return;
    summary.textContent = playSummary(plays);
    counts.textContent = sideCounts(plays, record).map(({ side, count }) => `Side ${side}: ${count}`).join(', ');
  }
  draw();
  return {
    element: h('div', { class: 'plays' }, h('div', { class: 'row' }, main, sides), logged, summary, counts, h('div', { class: 'row' }, list)),
    get playID() { return find()?.id ?? null; },
    adopt(id) {
      loggedID = id;
      draw();
    },
  };
}

/**
 * Notes a play with a choice of sides and date, or changes `play`. There's no `record` if it's been deleted.
 * `done(saved)` follows a change, with nothing when the play was deleted.
 */
function openPlay({ record, play, history, done }) {
  // Sides that were played stay, even if the number of discs has changed.
  const offered = [...new Set([...(record ? sidesOf(record) : []), ...(play?.sides ?? [])])].sort();
  const chosen = new Set(play?.sides ?? offered);
  const when = play?.date ?? Date.now();

  const sides = offered.map((side) => h('button', { class: 'choice side', 'aria-pressed': String(chosen.has(side)), onclick: (event) => {
    if (!chosen.delete(side)) chosen.add(side);
    event.currentTarget.setAttribute('aria-pressed', String(chosen.has(side)));
    refresh();
  } }, `Side ${side}`));
  const date = h('input', { type: 'date', id: 'play-date', max: dayOf(Date.now()), oninput: () => refresh() });
  date.value = dayOf(when);
  const problem = h('p', { class: 'problem', role: 'alert' });
  const save = h('button', { class: 'wide chosen-button', onclick: async () => {
    save.disabled = true;
    const changed = play ? { ...play, sides: [...chosen].sort(), date: onDay(date.value, when) }
      : newPlay(record, chosen, onDay(date.value, when));
    try {
      await history.save(changed);
    } catch {
      problem.textContent = NOT_SAVED;
      save.disabled = false;
      return;
    }
    dialog.close();
    done(changed);
  } }, 'Save');

  function refresh() {
    const isDated = date.value !== '' && date.value <= dayOf(Date.now());
    save.disabled = !chosen.size || !isDated;
    problem.textContent = !chosen.size ? 'Choose at least one side.' : !isDated ? 'Choose today or an earlier day.' : '';
  }

  const title = play ? 'Edit play' : 'Log a play';
  const dialog = openDialog('sheet', title, [
    h('div', { class: 'sheet-head' }, h('h2', {}, title), h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Cancel')),
    h('p', {}, record?.title ?? play.title),
    h('div', { class: 'sides', role: 'group', 'aria-label': 'Sides played' }, sides),
    h('div', { class: 'field' }, h('label', { for: 'play-date' }, 'Date'), date),
    problem, save,
    play && h('button', { class: 'quiet danger', onclick: async () => {
      if (!confirm('Delete this play?')) return;
      try {
        await history.remove(play);
      } catch {
        problem.textContent = NOT_DELETED;
        return;
      }
      dialog.close();
      done();
    } }, 'Delete play'),
  ].filter(Boolean));
  refresh();
}

/** Every play, newest first, of one `record` or of them all. */
export function openHistory({ record, history, changed }) {
  const list = h('div', { class: 'history' });

  function row(play) {
    const found = record ?? history.record(play.recordID);
    // The record's details may have been edited since.
    const { title, artist } = found ?? play;
    let cover = null;
    if (!record) {
      const shown = found ?? { coverID: null };
      cover = coverElement(shown);
      loadCover(cover, shown);
    }
    return h('button', { class: 'play-row', onclick: () => openPlay({ record: found, play, history, done() {
      draw();
      changed?.();
    } }) },
      cover,
      h('span', { class: 'play-what' }, !record && h('strong', {}, title), !record && h('span', {}, artist), h('span', {}, sidesName(play.sides))),
      h('span', {}, new Date(play.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })));
  }

  function draw() {
    const plays = [...(record ? history.of(record) : history.all())].sort((a, b) => b.date - a.date);
    const months = new Map();
    for (const play of plays) {
      const month = new Date(play.date).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      months.set(month, [...(months.get(month) ?? []), play]);
    }
    list.replaceChildren(...[...months].flatMap(([month, inIt]) => [h('h3', {}, month), ...inIt.map(row)]));
    if (!plays.length) list.append(h('p', {}, 'No plays yet. Open a record and tap “Played it” when you put it on.'));
  }

  const dialog = openDialog('sheet', 'Play history', [
    h('div', { class: 'sheet-head' }, h('h2', {}, 'Play history'), h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Done')),
    record && h('p', {}, record.title),
    list,
  ].filter(Boolean));
  draw();
}
