// Sleeves standing in a wooden crate, seen from a little above and flipped through with a thumb.
import { byline, coverElement, loadCover } from './cover.js';
import { flickBrowser } from './flick-browser.js';
import { CRATE_DEPTH, CRATE_PILE, DOWN, cratePose } from './flick.js';
import { pullFrom } from './pull-out.js';
import { h, icon } from './ui.js';

/**
 * The inside of the box the sleeves stand in: its back, and sides that fall away towards the front.
 * `width` and `height` are the space it's drawn in, `side` a sleeve's, and `hinge` where the front one rests.
 */
function boxDrawing(width, height, side, hinge) {
  const middle = width / 2;
  // Where the inside of a side starts at the back, and at the front, where it has spread a little.
  const back = Math.max(0, middle - side / 2 - 6), front = Math.max(0, middle - side / 2 - 50);
  const backTop = hinge - side * 0.64, frontTop = height - side * 0.2;
  const edge = Math.max(0, front - 24);
  const wall = `<path class="inner" d="M${front} ${frontTop}L${back} ${backTop}V${height}H${front}Z"/>`
    + `<path class="edge" d="M${edge} ${frontTop}H${front}V${height}H${edge}Z"/>`
    + `<path class="rim" d="M${edge} ${frontTop}H${front}L${back} ${backTop}"/>`;
  return `<svg viewBox="0 0 ${width} ${height}">`
    + `<path class="back" d="M${back} ${backTop}H${width - back}V${height}H${back}Z"/><path class="rim" d="M${back} ${backTop}H${width - back}"/>`
    + `${wall}<g transform="matrix(-1 0 0 1 ${width} 0)">${wall}</g></svg>`;
}

export function crateView({ records, startID, open, moved }) {
  let index = 0, drawn = '';
  const box = h('div', { class: 'crate-box', 'aria-hidden': 'true' });
  // The buttons move on without saying what came up, so it's said for VoiceOver.
  const spoken = h('p', { class: 'unseen', role: 'status' });
  const step = (by) => () => {
    const record = records[index + by];
    spoken.textContent = `${record.title}, ${byline(record)}`;
    browser.glide(index + by);
  };
  const previous = h('button', { class: 'round wood-button', 'aria-label': 'Previous record', onclick: step(-1) }, icon('up'));
  const next = h('button', { class: 'round wood-button', 'aria-label': 'Next record', onclick: step(1) }, icon('down'));

  const front = h('div', { class: 'crate-front' }, h('div', { class: 'crate-buttons' }, previous,
    h('button', { class: 'wide wood-button', onclick: () => browser.openFront() }, 'Pull it out'), next), spoken);

  const browser = flickBrowser({
    records, startID, perRecord: DOWN, moved,
    open: (record, item) => open(record, pullFrom(item.firstChild, { lifts: true, crate: front })),
    visible: (position) => [Math.floor(position) - CRATE_PILE, Math.floor(position) + CRATE_DEPTH + 2],
    make(i) {
      const cover = coverElement(records[i]);
      loadCover(cover, records[i]);
      return h('div', { class: 'item sleeve' }, cover);
    },
    arrange({ width, height: visibleHeight }) {
      // The sleeves stand a little way down in the crate, with room above for the ones behind.
      const side = Math.max(0, Math.min(width * 0.78, visibleHeight * 0.72));
      const hinge = visibleHeight + side * 0.06;
      const step = Math.max(0, Math.min(44, (hinge - side - 14) / CRATE_DEPTH));
      // Only redrawn when the space changes, not as the sleeves move.
      if (drawn !== `${width} ${visibleHeight}`) {
        drawn = `${width} ${visibleHeight}`;
        box.innerHTML = boxDrawing(width, visibleHeight, side, hinge);
      }
      return ({ style, firstChild: cover }, i, distance) => {
        const { lean, rise, drop, scale, shade, opacity } = cratePose(distance);
        cover.style.width = cover.style.height = `${side}px`;
        style.left = `${(width - side) / 2}px`;
        // Further back, the tops stay a step apart however small they get.
        const bottom = hinge - side * (1 - scale) - rise * step + drop * side;
        // Read from the right: hinged on its bottom edge, set down, and seen from the top of the space, so one
        // tipping forward comes towards you and down. The distance to the eye goes with the size of a sleeve.
        style.transform = `perspective(${side * 5.5}px) translateY(${bottom}px) rotateX(${lean}deg) scale(${scale}) translateY(${-side}px)`;
        style.setProperty('--shade', shade);
        style.opacity = opacity;
        style.zIndex = records.length - i;
      };
    },
    changed(now) {
      index = now;
      previous.disabled = index === 0;
      next.disabled = index === records.length - 1;
    },
  });

  browser.stage.prepend(box);
  return { stop: browser.stop, element: h('div', { class: 'browser' }, browser.stage, front) };
}
