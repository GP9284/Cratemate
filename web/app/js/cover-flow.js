// Sleeves standing upright along a wooden shelf. Flipping through turns each one out to face you.
import { byline, colorOf, coverElement, loadCover } from './cover.js';
import { flickBrowser } from './flick-browser.js';
import { LEFT, shelfPose, shelfReach } from './flick.js';
import { pullFrom } from './pull-out.js';
import { cssColor } from './records.js';
import { h } from './ui.js';

/** The front of the shelf's bottom board, in pixels. */
const BOARD = 26;

const sleeveSide = ({ width, height }) => Math.max(0, Math.min(width * 0.56, (height - BOARD) * 0.78));

export function coverFlowView({ records, startID, open, moved }) {
  let index = 0, drawn = '';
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
  const shelf = h('div', { class: 'rack', 'aria-hidden': 'true' },
    h('div', { class: 'rack-back' }), h('div', { class: 'rack-board top' }), h('div', { class: 'rack-board' }));

  const browser = flickBrowser({
    records, startID, perRecord: LEFT, moved,
    open: (record, item) => open(record, pullFrom(item.firstChild)),
    visible(position, size) {
      const reach = shelfReach(size.width, sleeveSide(size)), middle = Math.round(position);
      return [middle - reach, middle + reach + 1];
    },
    make(i) {
      const cover = coverElement(records[i]);
      loadCover(cover, records[i]);
      return h('div', { class: 'item flow-cover' }, cover,
        h('div', { class: 'spine', style: { 'background-color': cssColor(colorOf(records[i])) } }));
    },
    arrange({ width, height }) {
      const side = sleeveSide({ width, height });
      const top = Math.max(0, (height - side - BOARD) / 2 + 8);
      // Only set when the space changes, not as the sleeves move.
      if (drawn !== `${width} ${height}`) {
        drawn = `${width} ${height}`;
        shelf.style.setProperty('--floor', `${top + side}px`);
        shelf.style.setProperty('--ceiling', `${Math.max(16, top - side * 0.17)}px`);
        shelf.style.setProperty('--depth', `${side * 0.09}px`);
      }
      return ({ style, firstChild: cover, lastChild: spine }, i, distance) => {
        const { x, z, angle, shade } = shelfPose(distance);
        cover.style.width = cover.style.height = `${side}px`;
        style.width = style.height = `${side}px`;
        style.left = `${(width - side) / 2}px`;
        style.top = `${top}px`;
        // Every sleeve is seen from the same point, in front of the middle one and low down, so they all stand level.
        style.transformOrigin = `50% ${side * 0.94}px`;
        style.transform = `perspective(${side * 5}px) translate3d(${x * side}px, 0, ${z * side}px) rotateY(${angle}deg)`;
        style.zIndex = Math.round(2000 - Math.abs(distance) * 10);
        style.setProperty('--shade', shade);
        // Its thickness, along whichever edge is the outer one.
        spine.style.width = `${side * 0.042}px`;
        spine.hidden = Math.abs(distance) < 0.02;
        spine.dataset.edge = distance < 0 ? 'left' : 'right';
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
  browser.stage.prepend(shelf);

  return {
    stop: browser.stop,
    element: h('div', { class: 'browser' }, browser.stage, h('div', { class: 'flow-front' },
      // The cover above already reads this out.
      h('div', { 'aria-hidden': 'true' }, title, artist), slider,
      h('button', { class: 'wide chosen-button', onclick: () => browser.openFront() }, 'Open record'))),
  };
}
