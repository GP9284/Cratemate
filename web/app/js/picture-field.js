// Chooses, cuts out and shows one picture in the editor: the sleeve or the vinyl.
import { editCircle } from './circle-editor.js';
import { editCorners } from './corner-editor.js';
import { coverFrom, guessCorners, guessDisc, imageURL, makeCover, makeDisc, readPhoto, thumbURL } from './images.js';
import { h } from './ui.js';

const KINDS = {
  sleeve: {
    name: 'cover', take: 'Photograph sleeve', guess: (photo) => { const { corners, isGuess } = guessCorners(photo); return { shape: corners, isGuess }; },
    cut: makeCover, edit: editCorners, adjust: 'Adjust the corners', looking: 'Looking for the sleeve…', cutting: 'Straightening…',
    found: 'Straightened. If it isn’t right, adjust the corners.', hint: 'Drag the corners to the edges of the sleeve.',
    unclear: 'The edges weren’t clear. Drag the corners to the edges of the sleeve.',
  },
  disc: {
    name: 'vinyl picture', take: 'Photograph vinyl', guess: guessDisc,
    cut: makeDisc, edit: editCircle, adjust: 'Adjust the circle', looking: 'Looking for the vinyl…', cutting: 'Cutting it out…',
    found: 'Cut out. If it isn’t right, adjust the circle.', hint: 'Drag the circle over the vinyl, then set its size.',
    unclear: 'The edge wasn’t clear. Drag the circle over the vinyl, then set its size.',
  },
};
const UNUSABLE = 'That photo couldn’t be used. Try another one.';

/** `changed` hears when something here changes. */
export function pictureField(kind, currentID, changed) {
  const { name, take, guess, cut, edit, ...text } = KINDS[kind];
  /** undefined is unchanged, null is removed. */
  let picture, photo = null, shape = null, isBusy = false, preview = null;
  /** One that was downloaded. Losing it isn't losing the user's work. */
  let downloaded, isFetching = false;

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
    const fill = (url) => url && box.replaceChildren(h('img', { src: url, alt: name }));
    if (picture) fill(preview);
    else if (picture === undefined && currentID) {
      thumbURL(currentID).then((url) => { if (picture === undefined) fill(url); }).catch(() => {});
    }
  }

  function refresh() {
    box.classList.toggle('busy', isBusy || isFetching);
    adjust.hidden = !photo;
    remove.hidden = !(picture || (picture === undefined && currentID));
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
        guessed = guess(read);
        const made = guessed.isGuess ? null : await cut(read, guessed.shape);
        photo = read;
        shape = guessed.shape;
        if (made) picture = made;
      });
      status.textContent = guessed.isGuess ? '' : text.found;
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
    get isBusy() { return isBusy || isFetching; },
    get hasChanges() { return picture !== downloaded || isBusy; },
    /** Uses a picture from the internet. */
    async download(getBlob) {
      isFetching = true;
      status.textContent = `Getting the ${name}…`;
      refresh();
      let made = null;
      try {
        const blob = await getBlob();
        if (blob) made = await coverFrom(await readPhoto(blob));
      } catch {
        // It's only a picture, and can be photographed instead.
      }
      if (!isFetching) return;
      isFetching = false;
      if (made) picture = downloaded = made;
      status.textContent = made ? '' : 'No cover was found. You can photograph the sleeve.';
      refresh();
    },
    stop() { if (preview) URL.revokeObjectURL(preview); },
  };
}
