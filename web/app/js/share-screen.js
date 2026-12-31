// Shows a record's card and what can go on it, before sending it.
import { colorOf } from './cover.js';
import { photoPages } from './records.js';
import { loadPhoto } from './store.js';
import { swipeBack } from './swipe.js';
import { h, icon, openDialog, sendPicture } from './ui.js';
import { drawShareCard, shareChoices, shareContent, shareText } from './share-card.js';
import { areValuesHidden } from './value.js';
import { loadFonts } from './year-card.js';

export function openShare(record) {
  const chosen = new Set(), pictures = new Map();
  // A picture that's only linked to can't be drawn onto the card.
  const pages = photoPages(record).filter((page) => !page.address);
  let shown = pages[0];
  let file = null, link = '', address = '', drawing = 0;

  const preview = h('img', { class: 'share-preview', alt: '', hidden: true });
  const problem = h('p', { class: 'problem', role: 'alert' });
  const send = h('button', { class: 'wide chosen-button', disabled: true, onclick: () => sendPicture(file, link) }, 'Share');

  const toggle = (label, isOn, flip) => h('button', { class: 'outline pill', 'aria-pressed': String(isOn), onclick: (event) => {
    flip(event.currentTarget);
    draw();
  } }, label);
  const which = pages.length > 1 && h('div', { class: 'row', role: 'group', 'aria-label': 'Picture' });
  if (which) {
    const buttons = pages.map((page, i) => toggle(page.side === 'front' ? 'Cover' : page.title.replace(/, (\d+) of \d+/, ' $1'), i === 0, () => {
      shown = page;
      buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(i === j)));
    }));
    which.append(...buttons);
  }
  const choices = shareChoices(record).filter(([name]) => name !== 'value' || !areValuesHidden());

  const dialog = openDialog('screen share', 'Share record', [
    h('header', { class: 'bar' }, h('button', { class: 'outline pill', onclick: () => dialog.close() }, icon('back'), 'Back to record')),
    h('div', { class: 'scroller' }, preview, problem, which,
      choices.length > 0 && h('div', { class: 'include' }, h('h3', {}, 'Include'),
        h('div', { class: 'row', role: 'group', 'aria-label': 'Include' }, choices.map(([name, label]) => toggle(label, false, (button) => {
          const isOn = !chosen.delete(name);
          if (isOn) chosen.add(name);
          button.setAttribute('aria-pressed', String(isOn));
        }))))),
    // Within reach of a thumb.
    h('footer', { class: 'bar' }, send),
  ], {
    onClose() {
      drawing += 1;
      URL.revokeObjectURL(address);
      pictures.forEach((picture) => picture.then((each) => each?.close?.()));
    },
  });
  swipeBack(dialog, () => dialog.close());

  /** The photo ready to draw, or null if there's none that can be read. */
  function picture(id) {
    if (!id) return null;
    if (!pictures.has(id)) {
      pictures.set(id, loadPhoto(id)
        .then((buffer) => (buffer ? createImageBitmap(new Blob([buffer], { type: 'image/jpeg' })) : null))
        .catch(() => null));
    }
    return pictures.get(id);
  }

  async function draw() {
    const current = ++drawing;
    // Nothing to send until the new card is made, so the old one can't go by mistake.
    file = null;
    send.disabled = true;
    problem.textContent = '';
    const content = shareContent(record, chosen);
    const loaded = await picture(shown?.id);
    await loadFonts();
    if (current !== drawing) return;
    const canvas = drawShareCard({ content, color: colorOf(record), picture: loaded, isDisc: shown?.side === 'vinyl' && Boolean(loaded) });
    // Made ahead of time, as iPhones only allow sharing straight after a tap.
    const blob = await new Promise((done) => { canvas.toBlob(done, 'image/jpeg', 0.92); });
    canvas.width = canvas.height = 0;
    if (current !== drawing) return;
    if (!blob) {
      problem.textContent = 'The card couldn’t be made. Close this and try again.';
      return;
    }
    URL.revokeObjectURL(address);
    address = URL.createObjectURL(blob);
    preview.src = address;
    preview.alt = shareText(content);
    preview.hidden = false;
    file = new File([blob], 'CrateMate.jpg', { type: 'image/jpeg' });
    link = content.link;
    send.disabled = false;
  }

  draw();
}
