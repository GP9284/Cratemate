// Sleeves stacked front to back in a wooden crate, flicked through with a thumb.
import { coverElement, loadCover } from './cover.js';
import { flickBrowser } from './flick-browser.js';
import { DOWN } from './flick.js';
import { pullFrom } from './pull-out.js';
import { h, icon } from './ui.js';

/** How many sleeves show behind the front one. */
const DEPTH = 5;

export function crateView({ records, startID, open, moved }) {
  let index = 0;
  const previous = h('button', { class: 'round wood-button', 'aria-label': 'Previous record', onclick: () => browser.glide(index - 1) }, icon('up'));
  const next = h('button', { class: 'round wood-button', 'aria-label': 'Next record', onclick: () => browser.glide(index + 1) }, icon('down'));

  const front = h('div', { class: 'crate-front' }, h('div', { class: 'crate-buttons' }, previous,
    h('button', { class: 'wide wood-button', onclick: () => browser.openFront() }, 'Pull it out'), next));

  const browser = flickBrowser({
    records, startID, perRecord: DOWN, moved,
    open: (record, item) => open(record, pullFrom(item.firstChild, { lifts: true, crate: front })),
    visible: (position) => [Math.floor(position), Math.floor(position) + DEPTH + 2],
    make(i) {
      const cover = coverElement(records[i]);
      loadCover(cover, records[i]);
      return h('div', { class: 'item sleeve' }, cover);
    },
    arrange({ width, height: visibleHeight }, isCalm) {
      // The sleeves stand a little way down in the crate.
      const side = Math.max(0, Math.min(width * 0.8, visibleHeight * 0.74));
      const height = visibleHeight + side * 0.1;
      const step = Math.max(0, Math.min(52, (height - side - 12) / DEPTH));
      return ({ style, firstChild: cover }, i, distance) => {
        // 0 is the front, 1 is the one behind it, and below 0 is falling forward.
        const behind = Math.max(distance, 0), fallen = Math.max(-distance, 0);
        cover.style.width = cover.style.height = `${side}px`;
        style.left = `${(width - side) / 2}px`;
        style.transform = `translateY(${height - side + fallen * side * 1.1 - behind * step}px) perspective(1100px)`
          + ` rotateX(${isCalm ? 0 : -fallen * 55}deg) scale(${1 - behind * 0.045})`;
        // The furthest one fades in, so it doesn't pop up from nowhere.
        style.opacity = Math.min(1, Math.max(0, (DEPTH + 1 - distance) * 2));
        style.zIndex = records.length - i;
      };
    },
    changed(now) {
      index = now;
      previous.disabled = index === 0;
      next.disabled = index === records.length - 1;
    },
  });

  return { stop: browser.stop, element: h('div', { class: 'browser' }, browser.stage, front) };
}
