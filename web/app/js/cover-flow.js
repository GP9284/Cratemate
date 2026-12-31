// The current cover faces forward, with the others tilted away on both sides and reflected below.
import { byline, coverElement, loadCover } from './cover.js';
import { flickBrowser } from './flick-browser.js';
import { LEFT } from './flick.js';
import { pullFrom } from './pull-out.js';
import { h } from './ui.js';

/** How many covers show on each side. */
const ASIDE = 6;
/** How much of each cover is reflected. */
const REFLECTION = 0.55;

export function coverFlowView({ records, startID, open, moved }) {
  let index = 0;
  const title = h('div', { class: 'flow-title' }), artist = h('div', { class: 'flow-artist' });
  const slider = records.length > 1 && h('input', {
    type: 'range', min: 0, max: records.length - 1, step: 'any', 'aria-label': 'Skim through the library',
    oninput: () => browser.skim(Number(slider.value)),
    onchange: () => browser.glide(index),
    onkeydown: (event) => {
      const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
      if (!by) return;
      event.preventDefault();
      browser.glide(index + by);
    },
  });

  const browser = flickBrowser({
    records, startID, perRecord: LEFT, moved,
    open: (record, item) => open(record, pullFrom(item.firstChild)),
    visible: (position) => [Math.round(position) - ASIDE, Math.round(position) + ASIDE + 1],
    make(i) {
      const covers = [coverElement(records[i]), coverElement(records[i])];
      for (const cover of covers) loadCover(cover, records[i]);
      return h('div', { class: 'item flow-cover' }, covers[0], h('div', { class: 'reflection' }, covers[1]));
    },
    arrange({ width, height }, isCalm) {
      const side = Math.max(0, Math.min(width * 0.59, height / (1.15 + REFLECTION)));
      const top = (height - side * (1 + REFLECTION) - 2) / 2;
      return ({ style, firstChild: cover, lastChild: reflection }, i, distance) => {
        for (const { style: size } of [cover, reflection.firstChild]) size.width = size.height = `${side}px`;
        reflection.style.height = `${side * REFLECTION}px`;
        style.left = `${(width - side) / 2}px`;
        style.top = `${top}px`;
        // Every cover is seen from the same point, in front of the middle one.
        style.transformOrigin = `50% ${side * 0.58}px`;
        // The first cover on each side does all the turning. The rest line up behind it.
        const turn = Math.max(-1, Math.min(1, distance));
        style.transform = `perspective(${side * 3.7}px)`
          + ` translate3d(${(turn * 0.6 + (distance - turn) * 0.148) * side}px, 0, ${-Math.abs(turn) * 0.65 * side}px)`
          + ` rotateY(${isCalm ? 0 : -turn * 68}deg)`;
        style.zIndex = Math.round(1000 - Math.abs(distance) * 100);
      };
    },
    changed(front, position) {
      index = front;
      title.textContent = records[index].title;
      artist.textContent = byline(records[index]);
      if (!slider) return;
      slider.value = position;
      slider.setAttribute('aria-valuetext', `${records[index].title}, ${byline(records[index])}`);
    },
  });

  return {
    stop: browser.stop,
    element: h('div', { class: 'browser' }, browser.stage, h('div', { class: 'flow-front' },
      // The cover above already reads this out.
      h('div', { 'aria-hidden': 'true' }, title, artist), slider,
      h('button', { class: 'wide chosen-button', onclick: () => browser.openFront() }, 'Open record'))),
  };
}
