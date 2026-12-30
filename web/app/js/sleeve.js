// The sleeve on the record screen: its front, back and inside, turned over with the buttons under it.
import { photoPages } from './records.js';
import { h, icon } from './ui.js';

const SIDES = { front: 'Front', back: 'Back', inside: 'Inside' };
const ORDER = Object.keys(SIDES);
const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * `picture(id, alt)` shows a photo, `open(id)` shows it full screen, `add()` goes to where one is added,
 * and `turned(side)` hears which side is up.
 */
export function sleeveSides(record, { picture, open, add, turned }) {
  let side = 'front';
  const face = h('div', { class: 'face' });
  const element = h('div', { class: 'big-cover' }, face);
  const spoken = h('p', { class: 'unseen', role: 'status' });
  const chips = ORDER.map((each) => h('button', { class: 'outline pill', onclick: () => show(each) }, SIDES[each]));
  const buttons = h('div', { class: 'row sleeve-sides', role: 'group', 'aria-label': 'Side of the sleeve' }, chips, spoken);
  const pagesOf = (each) => photoPages(record).filter((page) => page.side === each);
  // The sleeve itself is tapped to take the vinyl out.
  const tap = (does) => (event) => {
    event.stopPropagation();
    does();
  };

  const mark = () => chips.forEach((chip, i) => chip.setAttribute('aria-pressed', String(ORDER[i] === side)));

  function draw() {
    const pages = pagesOf(side), [first] = pages;
    face.className = `face ${side}${first ? '' : side === 'front' ? ' plain' : ' missing'}`;
    const image = first && picture(first.id, side === 'front' ? `Cover of ${record.title}` : `${SIDES[side]} of the sleeve of ${record.title}`);
    // So that the button can sit on a picture that isn't square.
    face.style.removeProperty('--ratio');
    image?.addEventListener('load', () => {
      if (face.contains(image)) face.style.setProperty('--ratio', image.naturalWidth / image.naturalHeight);
    });
    face.replaceChildren(...[
      image,
      first && h('button', { class: 'enlarge', 'aria-label': `${SIDES[side]} full screen`, onclick: tap(() => open(first.id)) },
        icon('enlarge'), pages.length > 1 && h('span', {}, pages.length)),
      !first && side !== 'front' && h('p', {}, `No photo of the ${side} yet`),
      !first && h('button', { class: 'outline pill', onclick: tap(add) }, `Add the ${side}`),
    ].filter(Boolean));
    mark();
  }

  async function show(next) {
    if (next === side) return;
    const turn = ORDER.indexOf(next) > ORDER.indexOf(side) ? -90 : 90;
    side = next;
    mark();
    spoken.textContent = `${SIDES[side]} of the sleeve`;
    turned(side);
    face.getAnimations().forEach((animation) => animation.cancel());
    if (isCalm()) {
      draw();
      face.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
      return;
    }
    const edgeOn = (by) => ({ transform: `perspective(900px) rotateY(${by}deg)` });
    try {
      // Turns until it's edge on, changes, then turns the rest of the way.
      await face.animate([{ transform: 'none' }, edgeOn(turn)], { duration: 150, easing: 'ease-in' }).finished;
    } catch {
      // Another side was asked for part way.
      return;
    }
    draw();
    face.animate([edgeOn(-turn), { transform: 'none' }], { duration: 150, easing: 'ease-out' });
  }

  draw();
  return {
    element,
    buttons,
    get side() { return side; },
    /** The photo a tap on the sleeve should open, away from the front. */
    get photo() { return pagesOf(side)[0]?.id; },
    show,
    /** Straight back to the front, with no turning. */
    reset() {
      side = 'front';
      face.getAnimations().forEach((animation) => animation.cancel());
      draw();
      turned(side);
    },
  };
}
