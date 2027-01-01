// A record pulled out of the library, on a background taken from its cover. Its vinyl slides out of the sleeve.
import { byline, colorOf } from './cover.js';
import { cratePanel } from './crate-screens.js';
import { discogsPanel } from './discogs-panel.js';
import { imageURL, thumbURL } from './images.js';
import { openNowPlaying } from './now-playing.js';
import { playPanel } from './play-log.js';
import { sidesOf } from './plays.js';
import { RATINGS, cssColor, inkOn, ratingName, isDiscogsPicture, vinylPhotos } from './records.js';
import { openViewer } from './photo-viewer.js';
import { openShare } from './share-screen.js';
import { sleeveSides } from './sleeve.js';
import { loadPhoto } from './store.js';
import { swipeBack } from './swipe.js';
import { trackList } from './track-list.js';
import { h, icon, openDialog } from './ui.js';
import { areValuesHidden, conditionText, formatAmount } from './value.js';
import { discBackground, pictureSearch } from './vinyl.js';

/** The user's own rating. Tapping a star rates the record, and tapping it again takes the rating away. */
function ratingStars(record, keep, changed) {
  const words = h('span', { role: 'status' });
  const stars = RATINGS.map((star) => h('button', { class: 'star', 'aria-label': ratingName(star), onclick: async () => {
    const before = record.rating ?? null;
    record.rating = before === star ? null : star;
    draw();
    try {
      await keep(record);
    } catch {
      record.rating = before;
      draw();
      alert('The rating couldn’t be saved. Try again.');
    }
  } }, icon('star')));
  function draw() {
    changed();
    stars.forEach((button, i) => {
      button.classList.toggle('filled', i < record.rating);
      button.setAttribute('aria-pressed', String(RATINGS[i] === record.rating));
    });
    words.textContent = ratingName(record.rating);
  }
  draw();
  return h('div', { class: 'stars', role: 'group', 'aria-label': 'My rating' }, stars, words);
}

/**
 * `source` is from `pullFrom`. `edit(record, options)`, `chooseVersion(record)`, `remove(record)`, `keep(record)`,
 * `history` and `shelves` are the library's, and `closed` tells it the screen has gone.
 */
export async function openRecord(record, source, { edit, chooseVersion, remove, keep, history, shelves, addToDiscogs, closed }) {
  await source?.lift();
  const color = colorOf(record), urls = [];
  let isClosed = false, isLeaving = false, isMoving = false;

  /** The small picture shows straight away, until the full one is ready. */
  function picture(id, alt) {
    const image = h('img', { alt, referrerpolicy: 'no-referrer' });
    if (isDiscogsPicture(id)) {
      image.src = id;
      return image;
    }
    let hasFull = false;
    thumbURL(id).then((url) => { if (url && !hasFull) image.src = url; }).catch(() => {});
    loadPhoto(id).then(async (buffer) => {
      if (!buffer || isClosed) return;
      const url = imageURL(buffer), full = new Image();
      urls.push(url);
      full.src = url;
      await full.decode();
      hasFull = true;
      image.src = url;
    }).catch(() => {});
    return image;
  }

  const looks = record.vinyl || 'Black vinyl';
  const photos = new Map(vinylPhotos(record).map((photo) => [photo.side, photo.id]));
  const discSides = [...new Set([...sidesOf(record), ...photos.keys()])].sort();
  const faces = new Map();
  let discSide = 'A';

  /** The photo of a side, or a drawing of it. Made once, then kept. */
  function discFace(side) {
    if (!faces.has(side)) {
      faces.set(side, h('div', { class: 'disc-face' }, photos.has(side)
        ? picture(photos.get(side), `Side ${side} of the vinyl of ${record.title}`)
        : h('div', { class: 'drawn-disc', role: 'img', 'aria-label': `${looks}, side ${side}`, style: { 'background-image': discBackground(record.vinyl) } },
          h('div', { class: 'disc-label', style: { background: cssColor(color), color: inkOn(color) } },
            h('span', {}, record.title), h('small', {}, `Side ${side}`)))));
    }
    return faces.get(side);
  }

  const disc = h('div', { class: 'disc' }, discFace(discSide));
  const sides = sleeveSides(record, {
    picture,
    open: (id) => openViewer(record, id),
    add: () => {
      const at = sides.side === 'front' ? undefined : 'sleeve';
      dialog.close();
      edit(record, { at });
    },
    // The vinyl only comes out of the front.
    turned: (side) => {
      album.classList.toggle('turned', side !== 'front');
      if (side !== 'front' && album.classList.contains('out')) setOut(false);
    },
  });
  const sleeve = sides.element;
  const album = h('div', { class: 'album', onclick: () => {
    if (sides.side === 'front') slide();
    else if (sides.photo) openViewer(record, sides.photo);
  } }, disc, sleeve);
  const vinylButton = h('button', { class: 'outline pill', 'aria-pressed': 'false', onclick: () => slide() }, 'Take out the vinyl');
  const addPicture = h('button', { class: 'outline pill', hidden: true, onclick: () => { dialog.close(); edit(record, { at: 'vinyl', side: discSide }); } });
  // Which side of the vinyl is up, to choose once it's out.
  const turnButtons = discSides.map((side) => h('button', { class: 'outline pill', onclick: () => turnDisc(side) }, `Side ${side}`));
  const turner = h('div', { class: 'row sleeve-sides', role: 'group', 'aria-label': 'Side of the vinyl', hidden: true }, turnButtons);

  function markDisc() {
    turnButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(discSides[i] === discSide)));
    addPicture.textContent = `Add a picture of side ${discSide}`;
    addPicture.hidden = !album.classList.contains('out') || photos.has(discSide);
  }

  async function turnDisc(next) {
    if (next === discSide || isLeaving) return;
    discSide = next;
    markDisc();
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    disc.firstChild.getAnimations().forEach((animation) => animation.cancel());
    if (!calm) {
      try {
        // Edge on, then the other side.
        await disc.firstChild.animate([{ transform: 'none' }, { transform: 'rotateY(90deg)' }], { duration: 160, easing: 'ease-in' }).finished;
      } catch {
        return;
      }
    }
    // Another side may have been asked for meanwhile.
    if (next !== discSide) return;
    disc.replaceChildren(discFace(next));
    disc.firstChild.animate(calm ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: 'rotateY(-90deg)' }, { transform: 'none' }],
      { duration: calm ? 250 : 160, easing: 'ease-out' });
  }

  function setOut(isOut) {
    album.classList.toggle('out', isOut);
    album.classList.toggle('in', !isOut);
    vinylButton.textContent = isOut ? 'Put the vinyl back' : 'Take out the vinyl';
    vinylButton.setAttribute('aria-pressed', String(isOut));
    turner.hidden = !isOut;
    markDisc();
  }

  async function slide() {
    if (isMoving || isLeaving) return;
    const isOut = !album.classList.contains('out');
    if (isOut && sides.side !== 'front') sides.show('front');
    isMoving = true;
    setOut(isOut);
    await Promise.all([disc, sleeve].flatMap((part) => part.getAnimations()).map((animation) => animation.finished.catch(() => {})));
    isMoving = false;
  }

  async function leave() {
    if (isLeaving) return;
    isLeaving = true;
    scroller.scrollTop = 0;
    // The front is what goes back into the library.
    if (sides.side !== 'front') sides.reset();
    dialog.classList.add('leaving');
    if (album.classList.contains('out')) {
      album.classList.remove('out');
      album.classList.add('in', 'quick');
      await Promise.all([disc, sleeve].flatMap((part) => part.getAnimations()).map((animation) => animation.finished.catch(() => {})));
    }
    await source?.putBack(album);
    isDropping = true;
    dialog.close();
  }

  const checked = record.valueDate
    && new Date(record.valueDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const worth = !areValuesHidden() && Number.isFinite(record.value)
    && [`About ${formatAmount(record.value, record.valueCurrency)}`, checked && `as of ${checked}`].filter(Boolean).join(', ');

  const details = [
    ['Median value', worth], ['Condition', conditionText(record)],
    ['Vinyl', record.vinyl], ['Format', record.format], ['Label', record.label], ['Catalogue number', record.catalogueNumber],
    ['Barcode', record.barcode], ['Pressed in', record.country],
    ['Genre', [...(record.genres ?? []), ...(record.styles ?? [])].join(', ')], ['Notes', record.notes],
  ].filter(([, value]) => value);
  const crateBox = cratePanel(record, shelves);
  const plays = playPanel(record, history, crateBox.draw);
  const playNow = h('button', { class: 'pill solid', onclick: () => openNowPlaying(record, {
    history, keep, picture, playID: plays.playID, closed: (id) => plays.adopt(id),
  }) }, icon('play'), 'Playing now');
  const scroller = h('div', { class: 'scroller' }, album, sides.buttons, turner,
    h('div', { class: 'row vinyl-buttons' }, playNow, vinylButton, addPicture,
      h('a', { class: 'outline pill', href: pictureSearch(record), target: '_blank', rel: 'noopener noreferrer' }, 'Search images'),
      h('button', { class: 'outline pill', onclick: () => openShare(record) }, 'Share')),
    h('h2', {}, record.title), h('p', { class: 'byline' }, byline(record)),
    ratingStars(record, keep, crateBox.draw),
    plays.element,
    crateBox.element,
    trackList(record, keep),
    details.length > 0 && h('dl', {}, details.map(([name, value]) => h('div', { class: ['Median value', 'Genre', 'Notes', 'Vinyl'].includes(name) && 'across' }, h('dt', {}, name), h('dd', {}, value)))),
    discogsPanel(record, { add: addToDiscogs }),
    h('div', { class: 'row' },
      record.albumID && h('button', { class: 'outline pill', onclick: () => chooseVersion(record, () => dialog.close()) }, 'Change version'),
      h('button', { class: 'outline pill', onclick: async () => {
        const kept = history.of(record).length ? ' Its plays stay in your history.' : '';
        if (!confirm(`Delete “${record.title}”? Its pictures are deleted too.${kept} This can’t be undone.`)) return;
        if (await remove(record)) dialog.close();
      } }, 'Delete record')));

  let isDropping = false;
  const dialog = openDialog('screen record', record.title, [
    h('header', { class: 'bar' },
      h('button', { class: 'outline pill', onclick: leave }, icon('back'), 'Back to library'),
      h('button', { class: 'outline pill', onclick: () => { dialog.close(); edit(record); } }, 'Edit')),
    scroller,
  ], {
    canClose: () => { leave(); return false; },
    onClose: () => {
      isClosed = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
      closed?.();
    },
  });
  swipeBack(dialog, leave);
  // Straight away, rather than when the close is announced, so the cover isn't missing for a moment.
  const close = dialog.close.bind(dialog);
  dialog.close = () => { source?.release(isDropping); close(); };
  dialog.style.setProperty('--record', cssColor(color));
  dialog.style.setProperty('--on-record', inkOn(color));
  dialog.style.color = inkOn(color);
  await source?.take(album);
  album.classList.add('peeking');
}
