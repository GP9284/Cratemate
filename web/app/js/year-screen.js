// The year in review, as full-screen cards to swipe through.
import { cssColor, inkOn } from './records.js';
import { loadThumb } from './store.js';
import { isSwipeBack } from './swipe.js';
import { h, icon, openDialog } from './ui.js';
import { CARD, cardColor, drawCard, loadFonts } from './year-card.js';
import { cardBlocks, cardText, yearOf, yearReview, yearsOf } from './year.js';

const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The covers on a card, loaded and ready to draw, by record ID. */
async function coversFor(blocks, known) {
  const shown = blocks.flatMap((block) => [block.played, ...(block.records ?? [])]).filter((played) => played?.record?.coverID);
  await Promise.all(shown.filter((played) => !known.has(played.id)).map(async (played) => {
    try {
      const buffer = await loadThumb(played.record.coverID);
      if (buffer) known.set(played.id, await createImageBitmap(new Blob([buffer], { type: 'image/jpeg' })));
    } catch {
      // Its name is drawn instead.
    }
  }));
  return known;
}

export function openYearReview({ plays, records }) {
  const years = yearsOf(plays);
  let year = years[0], page = 0, cards = [], made = [], drawing = 0;
  const covers = new Map(), addresses = [];

  const pager = h('div', { class: 'pager', tabindex: '0', onscroll: () => {
    const now = Math.round(pager.scrollLeft / pager.clientWidth);
    if (now !== page && now >= 0 && now < cards.length) {
      page = now;
      tell();
    }
  } });
  const where = h('span', { class: 'where', role: 'status' });
  const step = (by, label, name) => h('button', { class: 'step', 'aria-label': label, onclick: () => turn(page + by) }, icon(name));
  const previous = step(-1, 'Previous card', 'back'), next = step(1, 'Next card', 'forward');
  const share = h('button', { class: 'outline pill', onclick: send }, 'Share');
  const choice = years.length > 1 && h('select', { class: 'outline pill', 'aria-label': 'Year', onchange: () => {
    year = Number(choice.value);
    show();
  } }, years.map((each) => h('option', { value: each }, each)));

  const dialog = openDialog('screen year', 'Year in review', [
    h('header', { class: 'bar' }, h('h2', {}, 'Year in review'), choice),
    pager,
    // All within reach of a thumb.
    h('footer', { class: 'bar' },
      // Focus starts here, rather than putting a ring round the year.
      h('button', { class: 'outline pill', autofocus: true, onclick: () => dialog.close() }, 'Done'),
      h('div', { class: 'turner' }, previous, where, next),
      share),
  ], {
    onClose() {
      drawing += 1;
      addresses.forEach((address) => URL.revokeObjectURL(address));
      covers.forEach((picture) => picture.close?.());
    },
  });

  // Swiping right on the first card goes back, as it does on other screens.
  let start = null;
  pager.addEventListener('touchstart', (event) => {
    const [touch] = event.touches;
    start = event.touches.length === 1 && pager.scrollLeft <= 0 ? { x: touch.clientX, y: touch.clientY, time: event.timeStamp } : null;
  }, { passive: true });
  pager.addEventListener('touchend', (event) => {
    if (!start) return;
    const [touch] = event.changedTouches, across = touch.clientX - start.x;
    if (across > 2 * Math.abs(touch.clientY - start.y) && isSwipeBack(across, event.timeStamp - start.time, pager.clientWidth)) dialog.close();
    start = null;
  }, { passive: true });

  function turn(to) {
    if (to < 0 || to >= cards.length) return;
    pager.scrollTo({ left: to * pager.clientWidth, behavior: isCalm() ? 'auto' : 'smooth' });
    page = to;
    tell();
  }

  /** The bars take the card's colour. */
  function tell() {
    const color = cards.length ? cardColor(cards[page]) : 0x1f2a44;
    dialog.style.background = cssColor(color);
    dialog.style.color = inkOn(color);
    where.textContent = `${page + 1} of ${cards.length}`;
    previous.disabled = page === 0;
    next.disabled = page === cards.length - 1;
    share.disabled = !made[page];
  }

  async function show() {
    const current = ++drawing;
    cards = yearReview(year, plays, records);
    page = 0;
    made = [];
    addresses.splice(0).forEach((address) => URL.revokeObjectURL(address));
    const isSoFar = year === yearOf(Date.now());
    const footer = isSoFar ? `CrateMate, ${year} so far` : `CrateMate, ${year}`;
    const slides = cards.map(() => h('section', { class: 'slide' }));
    pager.replaceChildren(...slides);
    pager.scrollLeft = 0;
    tell();
    await loadFonts();
    // One at a time, in order, so the first is there at once.
    for (const [i, card] of cards.entries()) {
      const blocks = cardBlocks(card, year, isSoFar);
      const pictures = await coversFor(blocks, covers);
      if (current !== drawing) return;
      const canvas = drawCard({ blocks, color: cardColor(card), footer, pictures });
      // Made ahead of time, as iPhones only allow sharing straight after a tap.
      const blob = await new Promise((done) => { canvas.toBlob(done, 'image/jpeg', 0.92); });
      canvas.width = canvas.height = 0;
      if (current !== drawing) return;
      if (!blob) continue;
      const address = URL.createObjectURL(blob);
      addresses.push(address);
      made[i] = new File([blob], `CrateMate ${year} ${i + 1}.jpg`, { type: 'image/jpeg' });
      slides[i].append(h('img', { src: address, alt: cardText(blocks), width: CARD.width, height: CARD.height }));
      tell();
    }
  }

  async function send() {
    const file = made[page];
    if (!file) return;
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (error) {
        if (error.name !== 'AbortError') alert('The card couldn’t be shared. Try again.');
      }
      return;
    }
    const address = URL.createObjectURL(file);
    h('a', { href: address, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
  }

  show();
}
