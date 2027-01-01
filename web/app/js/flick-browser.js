// Moves through records one at a time by flicking. Shared by the Crate and Shelf views, which draw it differently.
import { byline } from './cover.js';
import { DOWN, clamp, dragged, glideTime, landing } from './flick.js';
import { h } from './ui.js';

/**
 * `records` are already sorted, and not empty. `perRecord` is DOWN or LEFT, the way to drag to move on.
 * - `visible(position, size)`: the first record to draw, and the one after the last
 * - `make(index)`: an element with the class "item"
 * - `arrange(size, isCalm)`: gives a function that places an item: (element, index, distance from the front)
 * - `changed(index, position)`: something moved
 * - `open(record, item)`: the one in front was tapped
 */
export function flickBrowser({ records, startID, perRecord, open, moved, visible, make, arrange, changed }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const items = new Map();
  const along = (event) => (perRecord === DOWN ? event.clientY : event.clientX);
  const aside = (event) => (perRecord === DOWN ? event.clientX : event.clientY);
  let position = Math.max(0, records.findIndex((r) => r.id === startID));
  let index = -1, frame = 0, size = { width: 0, height: 0 }, drag = null;
  const stage = h('div', { class: 'stage', role: 'button', tabindex: 0 });

  function render() {
    const [from, to] = visible(position, size);
    const first = Math.max(0, from), last = Math.min(records.length, to);
    for (const [i, old] of items) {
      if (i >= first && i < last) continue;
      old.remove();
      items.delete(i);
    }
    const place = arrange(size, calm.matches);
    for (let i = first; i < last; i++) {
      if (!items.has(i)) {
        const item = make(i);
        item.dataset.index = i;
        items.set(i, item);
        stage.append(item);
      }
      place(items.get(i), i, i - position);
    }
    const front = clamp(Math.round(position), records.length);
    if (front !== index) {
      index = front;
      const record = records[index];
      stage.setAttribute('aria-label', `${record.title}, ${byline(record)}. ${index + 1} of ${records.length}. Opens the record.`);
      moved(record);
    }
    changed(index, position);
  }

  const openFront = () => open(records[index], items.get(index));

  function skim(to) {
    cancelAnimationFrame(frame);
    position = clamp(calm.matches ? Math.round(to) : to, records.length);
    render();
  }

  function glide(target) {
    cancelAnimationFrame(frame);
    const from = position, to = clamp(target, records.length);
    if (calm.matches || from === to) {
      skim(to);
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
    // The keyboard covers half of the records.
    document.activeElement?.blur();
    const start = along(event);
    drag = { start, aside: aside(event), from: position, isMoving: false, target: event.target, trail: [{ along: start, at: event.timeStamp }] };
    cancelAnimationFrame(frame);
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', (event) => {
    if (!drag || !event.isPrimary) return;
    const pixels = along(event) - drag.start;
    if (!drag.isMoving) {
      const across = Math.abs(aside(event) - drag.aside);
      // A drag the other way is neither a flick nor a tap. It's left for whatever else reads it.
      if (across > 7 && across > Math.abs(pixels)) {
        drag = null;
        glide(Math.round(position));
        return;
      }
      if (Math.abs(pixels) <= 7) return;
      drag.isMoving = true;
    }
    // So that nothing further out takes it for a swipe as well.
    event.stopPropagation();
    drag.trail = [...drag.trail.filter((p) => event.timeStamp - p.at < 80), { along: along(event), at: event.timeStamp }];
    skim(dragged(drag.from, pixels, records.length, perRecord));
  });
  const finish = (event) => {
    if (!drag || !event.isPrimary) return;
    const { start, from, isMoving, target, trail } = drag;
    drag = null;
    if (isMoving) {
      // Holding still before letting go isn't a flick.
      const [oldest] = trail.filter((p) => event.timeStamp - p.at < 80);
      const speed = oldest ? (along(event) - oldest.along) / Math.max(1, event.timeStamp - oldest.at) : 0;
      glide(landing(from, along(event) - start, speed, records.length, perRecord));
      return;
    }
    const tapped = target.closest('.item');
    if (event.type === 'pointercancel' || !tapped || !Number.isInteger(position)) glide(Math.round(position));
    else if (Number(tapped.dataset.index) === index) openFront();
    else glide(Number(tapped.dataset.index));
  };
  stage.addEventListener('pointerup', finish);
  stage.addEventListener('pointercancel', finish);
  // Taps are handled above. This is VoiceOver, which sends a click with no pointer.
  stage.addEventListener('click', (event) => { if (event.detail === 0) openFront(); });
  stage.addEventListener('keydown', (event) => {
    const moves = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 10, PageUp: -10 };
    if (event.key in moves) glide(index + moves[event.key]);
    else if (event.key === 'Enter' || event.key === ' ') openFront();
    else return;
    event.preventDefault();
  });

  const watcher = new ResizeObserver(([entry]) => {
    size = entry.contentRect;
    render();
  });
  watcher.observe(stage);
  return {
    stage, glide, skim, openFront,
    stop() {
      cancelAnimationFrame(frame);
      watcher.disconnect();
    },
  };
}
