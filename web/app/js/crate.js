// Sleeves stacked front to back in a wooden crate, flicked through with a thumb.
import { byline, colorOf, coverElement, loadCover } from './cover.js';
import { flickBrowser } from './flick-browser.js';
import { DOWN } from './flick.js';
import { cssColor, inkOn } from './records.js';
import { h, icon } from './ui.js';

/** How many sleeves show behind the front one. */
const DEPTH = 5;

export function crateView({ records, startID, open, moved }) {
  let index = 0;
  const title = h('div', { class: 'label-title' }), artist = h('div', { class: 'label-artist' });
  const previous = h('button', { class: 'round wood-button', 'aria-label': 'Previous record', onclick: () => browser.glide(index - 1) }, icon('up'));
  const next = h('button', { class: 'round wood-button', 'aria-label': 'Next record', onclick: () => browser.glide(index + 1) }, icon('down'));

  const browser = flickBrowser({
    records, startID, perRecord: DOWN, open, moved,
    visible: (position) => [Math.floor(position), Math.floor(position) + DEPTH + 2],
    make(i) {
      const record = records[i], color = colorOf(record), cover = coverElement(record);
      loadCover(cover, record);
      return h('div', { class: 'item sleeve' }, cover,
        h('div', { class: 'sleeve-title', style: { background: cssColor(color), color: inkOn(color) } }, record.title));
    },
    arrange({ width, height: visibleHeight }, isCalm) {
      // The crate hides the bottom edge of the sleeves.
      const height = visibleHeight + 22;
      const side = Math.max(0, Math.min(width * 0.744, height * 0.6));
      const step = Math.max(0, Math.min(46, (height - side - 12) / DEPTH));
      return ({ style, firstChild: cover, lastChild: name }, i, distance) => {
        // 0 is the front, 1 is the one behind it, and below 0 is falling forward.
        const behind = Math.max(distance, 0), fallen = Math.max(-distance, 0);
        cover.style.width = cover.style.height = `${side}px`;
        style.left = `${(width - side) / 2}px`;
        style.transform = `translateY(${height - side + fallen * side * 1.1 - behind * step}px) perspective(1100px)`
          + ` rotateX(${isCalm ? 0 : -fallen * 55}deg) scale(${1 - behind * 0.045})`;
        // The furthest one fades in, so it doesn't pop up from nowhere.
        style.opacity = Math.min(1, Math.max(0, (DEPTH + 1 - distance) * 2));
        style.zIndex = records.length - i;
        // Real covers don't always have their title at the top.
        name.style.height = `${step * 1.4}px`;
        name.style.lineHeight = `${step}px`;
        name.style.fontSize = `${Math.min(24, step * 0.6)}px`;
        name.style.opacity = Math.min(1, Math.max(0, (behind - 0.6) * 5));
      };
    },
    changed(front) {
      index = front;
      title.textContent = records[index].title;
      artist.textContent = byline(records[index]);
      previous.disabled = index === 0;
      next.disabled = index === records.length - 1;
    },
  });

  return {
    stop: browser.stop,
    element: h('div', { class: 'browser' }, browser.stage, h('div', { class: 'crate-front' },
      // The sleeve above already reads this out.
      h('div', { class: 'label', 'aria-hidden': 'true' }, title, artist),
      h('div', { class: 'crate-buttons' }, previous,
        h('button', { class: 'wide wood-button', onclick: () => open(records[index]) }, 'Pull it out'), next))),
  };
}
