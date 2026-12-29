// Adds a record, or edits one that's already in the library.
import { editCorners } from './corner-editor.js';
import { coverFrom, guessCorners, imageURL, makeCover, readPhoto, thumbURL } from './images.js';
import { applyDraft, canSave, isYearValid, newRecord } from './records.js';
import { h, openDialog } from './ui.js';

const FIELDS = [
  { name: 'artist', label: 'Artist', autocapitalize: 'words' },
  { name: 'title', label: 'Title', autocapitalize: 'words' },
  { name: 'year', label: 'Year', inputmode: 'numeric', maxlength: 4 },
  { name: 'label', label: 'Label', autocapitalize: 'words' },
  { name: 'catalogueNumber', label: 'Catalogue number', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false' },
  { name: 'format', label: 'Format, such as LP or 7-inch' },
  { name: 'barcode', label: 'Barcode', inputmode: 'numeric' },
];

/**
 * `save(record, cover)` keeps it. Nothing reaches the library until then.
 * A new record can start with `details` that were looked up, a `getCover` that downloads its picture, and a `note`.
 */
export function openEditor(existing, save, { details = {}, getCover, note } = {}) {
  const original = existing ?? { ...newRecord(), ...details };
  /** undefined is unchanged, null is removed. */
  let cover, photo = null, corners = null, isBusy = false, preview = null;
  /** A cover that was looked up. Losing it isn't losing the user's work. */
  let foundCover, isFetching = false;

  const inputs = Object.fromEntries([...FIELDS, { name: 'notes' }].map(({ name, label, ...rest }) => {
    const input = h(name === 'notes' ? 'textarea' : 'input', { id: `field-${name}`, name, autocomplete: 'off', ...rest });
    input.value = original[name] ?? '';
    return [name, input];
  }));
  const draft = () => Object.fromEntries(Object.entries(inputs).map(([name, input]) => [name, input.value]));
  const started = JSON.stringify(draft());
  const hasChanges = () => cover !== foundCover || isBusy || JSON.stringify(draft()) !== started;
  const canLeave = () => !hasChanges() || confirm('Discard your changes?');

  const picture = h('div', { class: 'cover-preview' });
  const status = h('p', { class: 'status', role: 'status' });
  const problem = h('p', { class: 'problem', role: 'alert' });
  const yearProblem = h('p', { class: 'problem', id: 'year-problem' });
  inputs.year.setAttribute('aria-describedby', 'year-problem');
  const picker = (camera) => h('input', {
    type: 'file', accept: 'image/*', capture: camera && 'environment', class: 'file',
    onchange: (event) => {
      const [file] = event.target.files;
      // Lets the same photo be picked again.
      event.target.value = '';
      if (file) usePhoto(file);
    },
  });
  const adjust = h('button', { class: 'quiet', type: 'button', onclick: () => adjustCorners('Drag the corners to the edges of the sleeve.') }, 'Adjust the corners');
  const remove = h('button', { class: 'quiet danger', type: 'button', onclick: () => {
    cover = original.coverID ? null : undefined;
    photo = null;
    status.textContent = '';
    refresh();
  } }, 'Remove cover');
  const saveButton = h('button', { class: 'text-button', type: 'submit', form: 'record-form' }, 'Save');

  function showPicture() {
    if (preview) URL.revokeObjectURL(preview);
    preview = cover ? imageURL(cover.thumb) : null;
    picture.replaceChildren();
    const show = (url) => url && picture.replaceChildren(h('img', { src: url, alt: 'Cover' }));
    if (cover) show(preview);
    else if (cover === undefined && original.coverID) {
      thumbURL(original.coverID).then((url) => { if (cover === undefined) show(url); }).catch(() => {});
    }
  }

  function refresh() {
    picture.classList.toggle('busy', isBusy || isFetching);
    saveButton.disabled = isBusy || isFetching || !canSave(draft());
    adjust.hidden = !photo;
    remove.hidden = !(cover || (cover === undefined && original.coverID));
    for (const button of [adjust, remove]) button.disabled = isBusy;
    for (const file of dialog.querySelectorAll('.file')) file.disabled = isBusy;
    yearProblem.textContent = isYearValid(inputs.year.value) ? '' : 'Enter the year as four digits, such as 1979.';
    if (!isBusy) showPicture();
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

  async function fetchCover() {
    isFetching = true;
    status.textContent = 'Getting the cover…';
    refresh();
    let made = null;
    try {
      const blob = await getCover();
      if (blob) made = await coverFrom(await readPhoto(blob));
    } catch {
      // It's only a picture, and can be photographed instead.
    }
    if (!isFetching) return;
    isFetching = false;
    if (made) cover = foundCover = made;
    status.textContent = made ? '' : 'No cover was found. You can photograph the sleeve.';
    refresh();
  }

  async function usePhoto(file) {
    // The user's own photo wins over one that's still downloading.
    isFetching = false;
    let guess;
    try {
      await work('Looking for the sleeve…', async () => {
        const read = await readPhoto(file);
        guess = guessCorners(read);
        const made = guess.isGuess ? null : await makeCover(read, guess.corners);
        photo = read;
        corners = guess.corners;
        if (made) cover = made;
      });
      status.textContent = guess.isGuess ? '' : 'Straightened. If it isn’t right, adjust the corners.';
    } catch {
      status.textContent = '';
      problem.textContent = 'That photo couldn’t be used. Try another one.';
      return;
    }
    if (guess.isGuess) await adjustCorners('The edges weren’t clear. Drag the corners to the edges of the sleeve.');
  }

  async function adjustCorners(hint) {
    const chosen = await editCorners(photo, corners, hint);
    if (!chosen) {
      // The guess was never used, so there's nothing to adjust yet.
      if (!cover) photo = null;
      refresh();
      return;
    }
    corners = chosen;
    try {
      await work('Straightening…', async () => { cover = await makeCover(photo, corners); });
      status.textContent = '';
    } catch {
      status.textContent = '';
      problem.textContent = 'That photo couldn’t be used. Try another one.';
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (isBusy || isFetching || !canSave(draft())) return;
    const record = applyDraft(original, draft());
    if (cover !== undefined) Object.assign(record, { coverID: cover?.id ?? null, coverColor: cover?.color ?? null });
    isBusy = true;
    refresh();
    try {
      await save(record, cover ?? null);
      dialog.close();
    } catch (error) {
      isBusy = false;
      refresh();
      problem.textContent = error?.name === 'QuotaExceededError'
        ? 'There isn’t enough space on this device to save the record.'
        : 'The record couldn’t be saved. Try again.';
      problem.scrollIntoView({ block: 'center' });
    }
  }

  const field = ({ name, label }) => h('div', { class: 'field' }, h('label', { for: `field-${name}` }, label), inputs[name],
    name === 'year' && yearProblem);
  const dialog = openDialog('screen editor', existing ? 'Edit record' : 'Add record', [
    h('header', { class: 'bar' },
      h('button', { class: 'text-button', type: 'button', onclick: () => { if (canLeave()) dialog.close(); } }, 'Cancel'),
      h('h2', {}, existing ? 'Edit record' : 'Add record'), saveButton),
    h('form', { id: 'record-form', class: 'scroller', novalidate: true, onsubmit: submit, oninput: refresh },
      note && h('p', { class: 'status' }, note), picture, status, problem,
      h('div', { class: 'row' },
        h('label', { class: 'wide chosen-button file-button' }, 'Photograph sleeve', picker(true)),
        h('label', { class: 'wide outline file-button' }, 'Choose photo', picker(false))),
      h('div', { class: 'row' }, adjust, remove),
      FIELDS.map(field), field({ name: 'notes', label: 'Notes' }),
      h('p', {}, 'Only the artist and title are needed. You can add the rest later.')),
  ], { canClose: canLeave, onClose: () => { if (preview) URL.revokeObjectURL(preview); } });
  refresh();
  if (getCover) fetchCover();
}
