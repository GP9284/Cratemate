// Chooses, cuts out and shows the editor's pictures: the sleeve, what's inside it, and the vinyl.
import { editCircle } from './circle-editor.js';
import { editCorners } from './corner-editor.js';
import { WHOLE } from './corners.js';
import { coverFrom, guessCorners, guessDisc, guessSheet, imageURL, makeCover, makeDisc, makeWhole, readPhoto, thumbURL } from './images.js';
import { h, icon } from './ui.js';

const sleeve = {
  name: 'cover', take: 'Photograph sleeve', guess: async (photo) => { const { corners, isGuess } = await guessCorners(photo); return { shape: corners, isGuess }; },
  cut: makeCover, edit: editCorners, adjust: 'Adjust the corners', looking: 'Looking for the sleeve…', cutting: 'Straightening…',
  found: 'Straightened. If it isn’t right, adjust the corners.', hint: 'Drag the corners to the edges of the sleeve.',
  unclear: 'The edges weren’t clear. Drag the corners to the edges of the sleeve.',
};
export const KINDS = {
  sleeve,
  back: { ...sleeve, name: 'back photo', take: 'Photograph the back' },
  // Any shape, and all of the photo is kept where no edges can be made out.
  inside: {
    ...sleeve, name: 'inside photo', take: 'Photograph the inside', guess: guessSheet, cut: makeWhole,
    adjust: 'Crop or straighten', looking: 'Looking for the edges…', found: 'Cropped to its edges. If it isn’t right, adjust the crop.',
    kept: 'Added. Crop it if you need to.', hint: 'Drag the corners to what you want to keep.',
  },
  disc: {
    name: 'vinyl picture', take: 'Photograph vinyl', guess: guessDisc,
    cut: makeDisc, edit: editCircle, adjust: 'Adjust the circle', looking: 'Looking for the vinyl…', cutting: 'Cutting it out…',
    found: 'Cut out. If it isn’t right, adjust the circle.',
    hint: 'Drag the circle over the vinyl and set its size. If the record looks oval, drag the dots to its edge.',
    unclear: 'The edge wasn’t clear. Drag the circle over the vinyl and set its size, and drag the dots if it looks oval.',
  },
};
const UNUSABLE = 'That photo couldn’t be used. Try another one.';

/** `changed` hears when something here changes. `words` can name it more closely than its kind does. */
export function pictureField(kind, currentID, changed, words = {}, address = '') {
  const { name, take, guess, cut, edit, ...text } = { ...KINDS[kind], ...words };
  /** undefined is unchanged, null is removed. */
  let picture, photo = null, shape = null, isBusy = false, preview = null;
  /** One that was downloaded. Losing it isn't losing the user's work. */
  let downloaded, isFetching = false;
  /** Taken off on purpose, so another isn't to be found for it. */
  let isRemoved = false;
  /** A picture shown from where it is, not being one that can be kept here. */
  let link = address, isLinkChosen = false;
  // It's what's left where there's no picture of the user's own.
  const showsLink = () => Boolean(link) && !isRemoved && !picture && !(currentID && picture === undefined);

  const box = h('div', { class: `cover-preview for-${kind}` });
  const status = h('p', { class: 'status', role: 'status' }), problem = h('p', { class: 'problem', role: 'alert' });
  const picker = (camera) => h('input', {
    type: 'file', accept: 'image/*', capture: camera && 'environment', class: 'file',
    onchange: (event) => {
      const [file] = event.target.files;
      // Lets the same photo be picked again.
      event.target.value = '';
      if (file) use(file);
    },
  });
  const adjust = h('button', { class: 'quiet', type: 'button', onclick: () => adjustShape(text.hint) }, text.adjust);
  const remove = h('button', { class: 'quiet danger', type: 'button', onclick: () => {
    picture = currentID ? null : undefined;
    isRemoved = true;
    photo = null;
    status.textContent = '';
    refresh();
  } }, `Remove ${name}`);
  const files = [picker(true), picker(false)];
  const element = h('div', { class: 'picture-field' }, box, status, problem,
    h('div', { class: 'row' },
      h('label', { class: 'wide chosen-button file-button' }, take, files[0]),
      h('label', { class: 'wide outline file-button' }, 'Choose photo', files[1])),
    h('div', { class: 'row' }, adjust, remove));

  function show() {
    if (preview) URL.revokeObjectURL(preview);
    preview = picture ? imageURL(picture.thumb) : null;
    box.replaceChildren();
    const fill = (url) => url && box.replaceChildren(h('img', { src: url, alt: name, referrerpolicy: 'no-referrer' }));
    if (picture) fill(preview);
    else if (showsLink()) fill(link);
    else if (picture === undefined && currentID) {
      thumbURL(currentID).then((url) => { if (picture === undefined) fill(url); }).catch(() => {});
    }
  }

  function refresh() {
    box.classList.toggle('busy', isBusy || isFetching);
    adjust.hidden = !photo;
    remove.hidden = !(picture || (picture === undefined && currentID) || showsLink());
    for (const control of [adjust, remove, ...files]) control.disabled = isBusy;
    if (!isBusy) show();
    changed();
  }

  async function work(message, job) {
    isBusy = true;
    problem.textContent = '';
    status.textContent = message;
    refresh();
    // Lets the message appear before the hard work starts.
    await new Promise((done) => { setTimeout(done, 30); });
    try {
      await job();
    } finally {
      isBusy = false;
      refresh();
    }
  }

  function failed() {
    status.textContent = '';
    problem.textContent = UNUSABLE;
  }

  async function use(file) {
    // The user's own photo wins over one that's still downloading.
    isFetching = false;
    let guessed;
    try {
      await work(text.looking, async () => {
        const read = await readPhoto(file);
        guessed = await guess(read);
        const made = guessed.isGuess ? null : await cut(read, guessed.shape);
        photo = read;
        shape = guessed.shape;
        if (made) picture = made;
        isRemoved = false;
      });
      status.textContent = guessed.isGuess ? '' : (guessed.shape === WHOLE && text.kept) || text.found;
    } catch {
      failed();
      return;
    }
    if (guessed.isGuess) await adjustShape(text.unclear);
  }

  async function adjustShape(hint) {
    const chosen = await edit(photo, shape, hint);
    if (!chosen) {
      // The guess was never used, so there's nothing to adjust yet.
      if (!picture || picture === downloaded) photo = null;
      refresh();
      return;
    }
    shape = chosen;
    try {
      await work(text.cutting, async () => { picture = await cut(photo, shape); });
      status.textContent = '';
    } catch {
      failed();
    }
  }

  refresh();
  return {
    element,
    get picture() { return picture; },
    get isRemoved() { return isRemoved; },
    /** The address of the linked picture, if that's what's showing. */
    get link() { return showsLink() ? link : ''; },
    get isBusy() { return isBusy || isFetching; },
    get hasChanges() { return picture !== downloaded || isLinkChosen || isBusy; },
    /** Whether there's a picture, saved already or not. */
    get has() { return Boolean(picture || (picture === undefined && currentID)); },
    /** Uses a picture made elsewhere. `from` is { photo, shape }, so it can still be adjusted. */
    set(made, from) {
      isFetching = false;
      isRemoved = false;
      picture = made;
      ({ photo, shape } = from);
      problem.textContent = '';
      status.textContent = '';
      refresh();
    },
    /**
     * Uses a picture from the internet, which `get` gives as a file, or as an address for one that can only be
     * linked to. One the user picked out themselves counts as a change of theirs.
     */
    async download(get, { isChosen = false } = {}) {
      isFetching = true;
      status.textContent = `Getting the ${name}…`;
      refresh();
      let made = null, address = '';
      try {
        const found = await get();
        if (typeof found === 'string') address = found;
        else if (found) made = await coverFrom(await readPhoto(found));
      } catch {
        // It's only a picture, and can be photographed instead.
      }
      if (!isFetching) return;
      isFetching = false;
      if (made || address) {
        // Picking a linked one drops the one kept here.
        picture = made ?? (currentID ? null : undefined);
        if (made && !isChosen) downloaded = made;
        if (address) {
          link = address;
          isLinkChosen = isChosen;
        }
        isRemoved = false;
        // There's nothing of the old photo to adjust.
        photo = null;
      }
      status.textContent = made || address ? '' : 'No cover was found. You can photograph the sleeve.';
      refresh();
    },
    stop() { if (preview) URL.revokeObjectURL(preview); },
  };
}

/** As many pictures of a kind as are wanted, in order. There's always a space to add another. */
export function pictureList(kind, currentIDs, changed) {
  const element = h('div', { class: 'picture-list' });
  let items = [];
  const idOf = ({ field, id }) => (field.picture === undefined ? id : field.picture?.id ?? null);
  const ids = () => items.map(idOf).filter(Boolean);

  function add(id) {
    const item = { id };
    item.earlier = h('button', { class: 'quiet', type: 'button', onclick: () => {
      const i = items.indexOf(item);
      items.splice(i - 1, 2, item, items[i - 1]);
      element.insertBefore(item.box, items[i].box);
      label();
      changed();
    } }, 'Move earlier');
    item.field = pictureField(kind, id, () => {
      // It reports in while it's still being made.
      if (!item.box) return;
      tidy();
      changed();
    });
    item.box = h('div', { class: 'picture-item' }, item.field.element, item.earlier);
    items.push(item);
    element.append(item.box);
  }

  function label() {
    items.forEach((item, i) => { item.earlier.hidden = i === 0 || !idOf(item); });
  }

  /** Emptied ones go, and a full last one gets a space after it. */
  function tidy() {
    for (const item of items.slice(0, -1)) {
      if (item.field.isBusy || idOf(item)) continue;
      item.box.remove();
      item.field.stop();
      items = items.filter((other) => other !== item);
    }
    const last = items.at(-1);
    if (!last.field.isBusy && idOf(last)) add(null);
    label();
  }

  for (const id of currentIDs) add(id);
  add(null);
  label();
  return {
    element,
    get ids() { return ids(); },
    get pictures() { return items.map((item) => item.field.picture).filter(Boolean); },
    get isBusy() { return items.some((item) => item.field.isBusy); },
    get hasChanges() { return this.isBusy || JSON.stringify(ids()) !== JSON.stringify(currentIDs); },
    /** Puts a picture made elsewhere after the others. */
    add(made, from) { items.at(-1).field.set(made, from); },
    stop() { items.forEach((item) => item.field.stop()); },
  };
}

/**
 * A picture for each side of the vinyl, one showing at a time, chosen with the buttons above it.
 * `current` holds the ID of each side that has one, such as { A: 'x', B: 'y' }.
 */
export function vinylFields(current, changed) {
  const buttons = h('div', { class: 'row side-buttons', role: 'group', 'aria-label': 'Side of the vinyl' });
  const element = h('div', { class: 'vinyl-fields' }, buttons);
  const items = new Map();
  let offered = [], chosen = 'A';
  const idOf = (side) => {
    const picture = items.get(side)?.field.picture;
    return picture === undefined ? current[side] ?? null : picture?.id ?? null;
  };
  const ids = () => Object.fromEntries([...items.keys()].sort().map((side) => [side, idOf(side)]).filter(([, id]) => id));

  function mark() {
    for (const [side, item] of items) {
      item.box.hidden = side !== chosen;
      item.button.setAttribute('aria-pressed', String(side === chosen));
      item.button.dataset.has = String(Boolean(idOf(side)));
    }
  }

  function add(side) {
    const item = {
      button: h('button', { class: 'outline pill', type: 'button', onclick: () => {
        chosen = side;
        mark();
      } }, icon('check'), `Side ${side}`),
    };
    item.field = pictureField('disc', current[side] ?? null, () => {
      // It reports in while it's still being made.
      if (!item.box) return;
      mark();
      changed();
    }, { take: `Photograph side\u00a0${side}`, name: `picture of side ${side}` });
    item.box = h('div', {}, item.field.element);
    items.set(side, item);
    element.append(item.box);
  }

  return {
    element,
    /** Offers these sides, and any others that have a picture. */
    show(sides) {
      const wanted = [...new Set([...sides, ...Object.keys(ids()), ...Object.keys(current)])].sort();
      if (wanted.join() === offered.join()) return;
      offered = wanted;
      for (const side of offered) if (!items.has(side)) add(side);
      if (!offered.includes(chosen)) [chosen] = offered;
      buttons.replaceChildren(...offered.map((side) => items.get(side).button));
      mark();
    },
    choose(side) {
      if (!offered.includes(side)) return;
      chosen = side;
      mark();
    },
    /** Puts a picture made elsewhere on a side. */
    set(side, made, from) { items.get(side)?.field.set(made, from); },
    get ids() { return ids(); },
    get pictures() { return [...items.values()].map((item) => item.field.picture).filter(Boolean); },
    get isBusy() { return [...items.values()].some((item) => item.field.isBusy); },
    get hasChanges() {
      const sorted = Object.fromEntries(Object.keys(current).sort().map((side) => [side, current[side]]));
      return this.isBusy || JSON.stringify(ids()) !== JSON.stringify(sorted);
    },
    stop() { for (const item of items.values()) item.field.stop(); },
  };
}
