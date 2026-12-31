// "What to play?": a slot machine that picks a record for when you can't.
import { byline, coverElement, loadCover } from './cover.js';
import { pullFrom } from './pull-out.js';
import { shownDiscogsCover } from './records.js';
import { pickOne, reelStrip } from './spin.js';
import { swipeBack } from './swipe.js';
import { h, icon, openDialog } from './ui.js';

const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** How many covers go past on each reel, and how long it takes, so that they stop one after another. */
const TURNS = [12, 18, 25], TIMES = [1500, 2100, 2800];
/** How much of the covers above and below the middle one can be seen, as in the style sheet. */
const PEEK = 0.3;

/** Kept while the app is open, so it doesn't offer the same again. */
const lately = [];

function tile(record) {
  const cover = coverElement(record);
  // Without pictures, one drawn sleeve looks much like another.
  if (!record.coverID && !shownDiscogsCover(record)) cover.append(h('span', { class: 'reel-name' }, record.title));
  loadCover(cover, record);
  return cover;
}

/**
 * `pool()` is the records to choose from and `words()` says which those are. `change(changed)` lets that be
 * changed, calling `changed` as it is. `open(record, source)` shows one, and returns false if it's gone.
 */
export function openSlots({ pool, words, change, open }) {
  let winner = null, isSpinning = false, isClosed = false;

  const reels = TURNS.map(() => h('div', { class: 'reel' }, h('div', { class: 'strip' })));
  const view = h('div', { class: 'reels', 'aria-hidden': 'true', onclick: () => show() }, reels);
  const lever = h('button', { class: 'lever', 'aria-hidden': 'true', tabindex: '-1' },
    h('span', { class: 'rod' }), h('span', { class: 'knob' }));
  const cabinet = h('div', { class: 'cabinet' },
    h('div', { class: 'marquee' }, h('h2', {}, 'What to play?'),
      h('div', { class: 'lamps', 'aria-hidden': 'true' }, Array.from({ length: 9 }, () => h('i')))),
    view);
  const machine = h('div', { class: 'machine' }, cabinet, lever);

  const result = h('p', { class: 'winner', role: 'status' });
  const from = h('button', { class: 'text-button from', 'aria-haspopup': 'dialog', onclick: () => change(chosen) });
  const spinButton = h('button', { class: 'wide pull-button', onclick: spin }, 'Spin');
  const openButton = h('button', { class: 'wide chosen-button', hidden: true, onclick: () => show() }, 'Open it');

  function draw() {
    const records = pool();
    from.replaceChildren(words(), icon('down'));
    spinButton.disabled = isSpinning || !records.length;
    spinButton.textContent = isSpinning ? 'Spinning…' : winner ? 'Spin again' : 'Spin';
    // It steps back once there's something to open.
    spinButton.classList.toggle('again', Boolean(winner) && !isSpinning);
    openButton.hidden = !winner || isSpinning;
    if (!records.length) result.textContent = 'Nothing to choose from. Pick something else below.';
    else if (!winner && !isSpinning) result.textContent = 'Stuck? Pull the lever.';
  }

  function forget() {
    winner = null;
    cabinet.classList.remove('won');
  }

  /** What's to choose from has changed, and may no longer include the last pick. */
  function chosen() {
    if (winner && !pool().some((record) => record.id === winner.id)) forget();
    draw();
  }

  /** Puts records on a reel, standing with the second of them under the line. */
  function load(reel, records) {
    const strip = reel.firstChild;
    strip.replaceChildren(...records.map((record) => Object.assign(tile(record), { record })));
    strip.style.setProperty('--at', 1);
  }

  async function spin() {
    const records = pool();
    if (isSpinning || !records.length) return;
    winner = pickOne(records, lately);
    isSpinning = true;
    result.textContent = '';
    cabinet.classList.remove('won');
    cabinet.classList.add('spinning');
    draw();

    // Each starts from what it's showing.
    const strips = reels.map((reel, i) => reelStrip(records, reel.firstChild.children[1]?.record, winner, TURNS[i]));
    reels.forEach((reel, i) => load(reel, strips[i]));
    if (!isCalm()) {
      await Promise.all(reels.map((reel, i) => {
        const size = reel.clientWidth, at = (index) => `0 ${(PEEK - index) * size}px`;
        return reel.firstChild.animate([
          { translate: at(strips[i].length - 2), easing: 'cubic-bezier(0.3, 0.3, 0.3, 1)' },
          // A little too far, and back, as a reel does when it catches.
          { translate: at(0.88), offset: 0.88, easing: 'ease-in-out' },
          { translate: at(1) },
        ], { duration: TIMES[i] }).finished.catch(() => {});
      }));
    }
    if (isClosed) return;
    isSpinning = false;
    cabinet.classList.remove('spinning');
    cabinet.classList.add('won');
    result.replaceChildren(h('strong', {}, winner.title), h('span', {}, byline(winner)));
    draw();
  }

  function show() {
    if (isSpinning || !winner) return;
    // The record grows out of the middle reel.
    if (open(winner, pullFrom(reels[1].firstChild.children[1]))) return;
    forget();
    draw();
  }

  let pulledFrom = null;
  const pull = (distance) => lever.style.setProperty('--pull', `${distance}px`);
  lever.addEventListener('pointerdown', (event) => {
    pulledFrom = event.clientY;
    lever.classList.add('held');
    lever.setPointerCapture(event.pointerId);
  });
  lever.addEventListener('pointermove', (event) => {
    if (pulledFrom !== null) pull(Math.max(0, Math.min(80, event.clientY - pulledFrom)));
  });
  const letGo = (event) => {
    if (pulledFrom === null) return;
    const moved = event.clientY - pulledFrom;
    pulledFrom = null;
    lever.classList.remove('held');
    // A tap pulls it too.
    if (event.type === 'pointerup' && (moved > 25 || Math.abs(moved) < 8)) {
      pull(80);
      setTimeout(() => pull(0), 250);
      spin();
    } else {
      pull(0);
    }
  };
  lever.addEventListener('pointerup', letGo);
  lever.addEventListener('pointercancel', letGo);

  const dialog = openDialog('screen slots', 'What to play?', [
    h('header', { class: 'bar' }, h('button', { class: 'outline pill', onclick: () => dialog.close() }, icon('back'), 'Back to library')),
    h('div', { class: 'scroller' }, machine, result, from),
    // Within reach of a thumb.
    h('footer', { class: 'bar' }, spinButton, openButton),
  ], { onClose: () => { isClosed = true; } });
  swipeBack(dialog, () => dialog.close());

  // Something to look at before the first pull.
  const records = pool(), used = [];
  if (records.length) for (const reel of reels) load(reel, reelStrip(records, null, pickOne(records, used), 0));
  draw();
}
