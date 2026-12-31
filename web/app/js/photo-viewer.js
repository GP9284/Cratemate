// A record's photos full screen: swipe between them, and pinch or tap twice to read the small print.
import { imageURL } from './images.js';
import { photoPages } from './records.js';
import { loadPhoto } from './store.js';
import { swipeBackFirst } from './swipe.js';
import { h, icon, openDialog } from './ui.js';

const MOST = 6;

/** Lets a picture that fits its box be made bigger and moved around. */
function zoomable(box, image) {
  let scale = 1, pinch = null, lastTap = { time: 0 };

  /** Keeps what's at `x`, `y` on the screen where it is. */
  function zoom(to, x, y) {
    const next = Math.min(MOST, Math.max(1, to));
    const before = image.getBoundingClientRect();
    const across = (x - before.left) / before.width, down = (y - before.top) / before.height;
    if (next === 1) {
      image.style.width = image.style.height = '';
    } else {
      const fit = Math.min(box.clientWidth / image.naturalWidth, box.clientHeight / image.naturalHeight);
      image.style.width = `${image.naturalWidth * fit * next}px`;
      image.style.height = `${image.naturalHeight * fit * next}px`;
    }
    scale = next;
    box.classList.toggle('zoomed', scale > 1);
    const after = image.getBoundingClientRect();
    box.scrollLeft += after.left + across * after.width - x;
    box.scrollTop += after.top + down * after.height - y;
  }

  box.addEventListener('click', (event) => {
    const isSecond = event.timeStamp - lastTap.time < 350 && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 40;
    lastTap = { time: isSecond ? 0 : event.timeStamp, x: event.clientX, y: event.clientY };
    if (isSecond && image.naturalWidth) zoom(scale > 1 ? 1 : 3, event.clientX, event.clientY);
  });
  const spread = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  box.addEventListener('touchstart', (event) => {
    if (event.touches.length === 2) pinch = { apart: spread(event.touches), scale };
  }, { passive: true });
  box.addEventListener('touchmove', (event) => {
    if (!pinch || event.touches.length !== 2 || !image.naturalWidth) return;
    event.preventDefault();
    const [a, b] = event.touches;
    zoom(pinch.scale * spread(event.touches) / pinch.apart, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
  }, { passive: false });
  box.addEventListener('touchend', (event) => { if (event.touches.length < 2) pinch = null; });
  // Or Safari zooms the whole page.
  box.addEventListener('gesturestart', (event) => event.preventDefault());
  return () => { if (scale > 1) zoom(1, 0, 0); };
}

export function openViewer(record, startID) {
  const pages = photoPages(record), urls = [], loaded = new Set();
  if (!pages.length) return;
  let at = Math.max(0, pages.findIndex((page) => page.id === startID)), isClosed = false;

  const boxes = pages.map((page) => h('section', { class: `zoom ${page.side}` },
    h('img', { alt: `${page.title} of ${record.title}`, draggable: 'false', referrerpolicy: 'no-referrer' })));
  const resets = boxes.map((box) => zoomable(box, box.firstChild));
  const pager = h('div', { class: 'pager', tabindex: '0', onscroll: () => {
    const now = Math.round(pager.scrollLeft / pager.clientWidth);
    if (now !== at && now >= 0 && now < pages.length) {
      resets[at]();
      at = now;
      tell();
    }
  } }, boxes);
  const title = h('h2', { role: 'status' });
  const step = (by, label, name) => h('button', { class: 'step', 'aria-label': label, onclick: () => {
    pager.scrollTo({ left: (at + by) * pager.clientWidth });
  } }, icon(name));
  const previous = step(-1, 'Previous photo', 'back'), next = step(1, 'Next photo', 'forward');

  const dialog = openDialog('screen viewer', `Photos of ${record.title}`, [
    h('header', { class: 'bar' }, title),
    pager,
    // Within reach of a thumb.
    h('footer', { class: 'bar' },
      h('button', { class: 'outline pill', autofocus: true, onclick: () => dialog.close() }, 'Done'),
      pages.length > 1 && h('div', { class: 'turner' }, previous, next)),
  ], {
    onClose() {
      isClosed = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    },
  });

  // Not while looking around a zoomed photo.
  swipeBackFirst(pager, () => { if (!boxes[0].classList.contains('zoomed')) dialog.close(); });

  /** Only the photos near the one showing are read. */
  function tell() {
    title.textContent = pages[at].title;
    previous.disabled = at === 0;
    next.disabled = at === pages.length - 1;
    for (const i of [at, at - 1, at + 1]) {
      if (!pages[i] || loaded.has(i)) continue;
      loaded.add(i);
      if (pages[i].address) {
        boxes[i].firstChild.src = pages[i].address;
        continue;
      }
      loadPhoto(pages[i].id).then((buffer) => {
        if (!buffer || isClosed) return;
        const url = imageURL(buffer);
        urls.push(url);
        boxes[i].firstChild.src = url;
      }).catch(() => loaded.delete(i));
    }
  }

  pager.scrollLeft = at * pager.clientWidth;
  tell();
}
