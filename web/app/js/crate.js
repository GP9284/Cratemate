// Sleeves stacked front to back in a wooden crate, flicked through with a thumb.
import { clamp, dragged, glideTime, landing } from './flick.js';
import { thumbURL } from './images.js';
import { cssColor, inkOn } from './records.js';
import { h, icon } from './ui.js';

/** How many sleeves show behind the front one. */
const DEPTH = 5;
const PLAIN = 0x8a8f94;

export const colorOf = (record) => record.coverColor ?? PLAIN;
export const byline = (record) => (record.year ? `${record.artist}, ${record.year}` : record.artist);

/** `records` are already sorted, and not empty. `moved` hears which record is in front. */
export function crateView({ records, startID, open, moved }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const sleeves = new Map();
  let position = Math.max(0, records.findIndex((r) => r.id === startID));
  let index = -1, frame = 0, size = { width: 0, height: 0 }, drag = null;

  const stage = h('div', { class: 'stage', role: 'button', tabindex: 0 });
  const title = h('div', { class: 'label-title' }), artist = h('div', { class: 'label-artist' });
  const previous = h('button', { class: 'round wood-button', 'aria-label': 'Previous record', onclick: () => glide(index - 1) }, icon('up'));
  const next = h('button', { class: 'round wood-button', 'aria-label': 'Next record', onclick: () => glide(index + 1) }, icon('down'));
  const element = h('div', { class: 'crate' }, stage, h('div', { class: 'crate-front' },
    // The sleeve above already reads this out.
    h('div', { class: 'label', 'aria-hidden': 'true' }, title, artist),
    h('div', { class: 'crate-buttons' }, previous,
      h('button', { class: 'wide wood-button', onclick: () => open(records[index]) }, 'Pull it out'), next)));

  function sleeve(i) {
    const record = records[i], color = colorOf(record);
    const image = h('img', { alt: '', draggable: 'false', hidden: true });
    const made = h('div', { class: 'sleeve', style: { background: cssColor(color), color: inkOn(color) } },
      image, h('div', { class: 'sleeve-title', style: { background: cssColor(color) } }, record.title));
    if (record.coverID) {
      thumbURL(record.coverID).then((url) => {
        if (!url) return;
        image.src = url;
        image.hidden = false;
      }).catch(() => {});
    } else {
      made.classList.add('plain');
    }
    made.dataset.index = i;
    return made;
  }

  function render() {
    const { width, height: visibleHeight } = size;
    // The crate hides the bottom edge of the sleeves.
    const height = visibleHeight + 22;
    const side = Math.max(0, Math.min(width * 0.744, height * 0.6));
    const step = Math.max(0, Math.min(46, (height - side - 12) / DEPTH));
    const first = Math.floor(position), last = Math.min(records.length, first + DEPTH + 2);
    for (const [i, old] of sleeves) {
      if (i >= first && i < last) continue;
      old.remove();
      sleeves.delete(i);
    }
    for (let i = first; i < last; i++) {
      if (!sleeves.has(i)) {
        sleeves.set(i, sleeve(i));
        stage.append(sleeves.get(i));
      }
      // 0 is the front, 1 is the one behind it, and below 0 is falling forward.
      const distance = i - position, behind = Math.max(distance, 0), fallen = Math.max(-distance, 0);
      const { style, lastChild: name } = sleeves.get(i);
      style.width = style.height = `${side}px`;
      style.left = `${(width - side) / 2}px`;
      style.transform = `translateY(${height - side + fallen * side * 1.1 - behind * step}px) perspective(1100px)`
        + ` rotateX(${calm.matches ? 0 : -fallen * 55}deg) scale(${1 - behind * 0.045})`;
      // The furthest one fades in, so it doesn't pop up from nowhere.
      style.opacity = Math.min(1, Math.max(0, (DEPTH + 1 - distance) * 2));
      style.zIndex = records.length - i;
      // Real covers don't always have their title at the top.
      name.style.height = `${step * 1.4}px`;
      name.style.lineHeight = `${step}px`;
      name.style.fontSize = `${Math.min(24, step * 0.6)}px`;
      name.style.opacity = Math.min(1, Math.max(0, (behind - 0.6) * 5));
    }
    const front = clamp(Math.round(position), records.length);
    if (front !== index) {
      index = front;
      const record = records[index];
      title.textContent = record.title;
      artist.textContent = byline(record);
      stage.setAttribute('aria-label', `${record.title}, ${byline(record)}. ${index + 1} of ${records.length}. Opens the record.`);
      previous.disabled = index === 0;
      next.disabled = index === records.length - 1;
      moved(record);
    }
  }

  function glide(target) {
    cancelAnimationFrame(frame);
    const from = position, to = clamp(target, records.length);
    if (calm.matches || from === to) {
      position = to;
      render();
      return;
    }
    const time = glideTime(to - from), start = performance.now();
    const move = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / time));
      position = t === 1 ? to : from + (to - from) * (1 - (1 - t) ** 4);
      render();
      if (t < 1) frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
  }

  stage.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = { y: event.clientY, from: position, isMoving: false, target: event.target, trail: [{ y: event.clientY, at: event.timeStamp }] };
    cancelAnimationFrame(frame);
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', (event) => {
    if (!drag || !event.isPrimary) return;
    const pixels = event.clientY - drag.y;
    if (Math.abs(pixels) > 7) drag.isMoving = true;
    if (!drag.isMoving) return;
    drag.trail = [...drag.trail.filter((p) => event.timeStamp - p.at < 80), { y: event.clientY, at: event.timeStamp }];
    const to = dragged(drag.from, pixels, records.length);
    position = calm.matches ? Math.round(to) : to;
    render();
  });
  const finish = (event) => {
    if (!drag || !event.isPrimary) return;
    const { y, from, isMoving, target, trail } = drag;
    drag = null;
    if (isMoving) {
      // Holding still before letting go isn't a flick.
      const [oldest] = trail.filter((p) => event.timeStamp - p.at < 80);
      const speed = oldest ? (event.clientY - oldest.y) / Math.max(1, event.timeStamp - oldest.at) : 0;
      glide(landing(from, event.clientY - y, speed, records.length));
      return;
    }
    const tapped = target.closest('.sleeve');
    if (event.type === 'pointercancel' || !tapped || !Number.isInteger(position)) glide(Math.round(position));
    else if (Number(tapped.dataset.index) === index) open(records[index]);
    else glide(Number(tapped.dataset.index));
  };
  stage.addEventListener('pointerup', finish);
  stage.addEventListener('pointercancel', finish);
  // Taps are handled above. This is VoiceOver, which sends a click with no pointer.
  stage.addEventListener('click', (event) => { if (event.detail === 0) open(records[index]); });
  stage.addEventListener('keydown', (event) => {
    const moves = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 };
    if (event.key in moves) glide(index + moves[event.key]);
    else if (event.key === 'Enter' || event.key === ' ') open(records[index]);
    else return;
    event.preventDefault();
  });

  const watcher = new ResizeObserver(([entry]) => {
    size = entry.contentRect;
    render();
  });
  watcher.observe(stage);
  return {
    element,
    stop() {
      cancelAnimationFrame(frame);
      watcher.disconnect();
    },
  };
}
