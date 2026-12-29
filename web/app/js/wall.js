// Every cover, edge to edge.
import { byline, coverElement, loadCover, unloadCover } from './cover.js';
import { pullFrom } from './pull-out.js';
import { h } from './ui.js';
import { visibleRows, wallLayout } from './wall-layout.js';

/** `columns` is how many covers fit across a phone. Wider screens fit twice as many. */
export function wallView({ records, startID, sort, columns, open, moved }) {
  const wide = matchMedia('(min-width: 700px)');
  let place = Math.max(0, records.findIndex((r) => r.id === startID));
  let across, layout, hasStarted = false;
  const tiles = records.map((record) => h('button', {
    class: 'tile', 'aria-label': `${record.title}, ${byline(record)}`,
    onclick: (event) => {
      keep(tiles.indexOf(event.currentTarget));
      open(record, pullFrom(event.currentTarget.firstChild));
    },
  }, coverElement(record)));
  const grid = h('div', { class: 'tiles' }, tiles);
  const element = h('div', { class: 'wall' }, grid);
  const side = () => element.clientWidth / across;

  function keep(index) {
    place = index;
    moved(records[place]);
  }

  /** Also puts the place back in sight, as every cover moves. */
  function arrange() {
    across = wide.matches ? columns * 2 : columns;
    layout = wallLayout(records.length, across, sort === 'newest');
    grid.style.setProperty('--columns', across);
    grid.classList.toggle('large', layout.hasLargeCover);
    element.scrollTop = layout.rowOf(place) * side();
  }

  element.addEventListener('scroll', () => {
    if (!hasStarted) return;
    // The place only moves when its record has gone out of sight.
    const [first, last] = visibleRows(element.scrollTop, element.clientHeight, side());
    const row = layout.rowOf(place);
    if (row < first || row > last) keep(layout.firstIn(first));
  }, { passive: true });
  element.addEventListener('pointerdown', () => {
    if (document.activeElement?.matches('.search')) document.activeElement.blur();
  });
  wide.addEventListener('change', arrange);

  // Pictures are only held for covers on or near the screen.
  const watcher = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) loadCover(target, records[tiles.indexOf(target)]);
      else unloadCover(target);
    }
  }, { root: element, rootMargin: '600px 0px' });

  return {
    element,
    /** Once it's on the screen, and can be measured. */
    start() {
      arrange();
      keep(place);
      hasStarted = true;
      for (const tile of tiles) watcher.observe(tile);
    },
    stop() {
      watcher.disconnect();
      wide.removeEventListener('change', arrange);
    },
  };
}
