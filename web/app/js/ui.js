// Small helpers for building the screens.

/** Makes an element. Text is always added as text, so nothing typed in can become part of the page. */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'style') for (const [key, v] of Object.entries(value)) element.style.setProperty(key, v);
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

export const ICONS = {
  slots: 'M3 6h13v13H3zM7.4 10v5M11.6 10v5M16 15h4V9M20 5.8a1.4 1.4 0 1 0 .01 0',
  camera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z', plus: 'M12 5v14M5 12h14', more: 'M5 12h.01M12 12h.01M19 12h.01', up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7', back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7', enlarge: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5', forward: 'M9 5l7 7-7 7',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.8-5.3-2.9-5.3 2.9 1.1-5.8-4.3-4.1 5.9-.8z',
  play: 'M8 5l11 7-11 7z', search: 'M10.5 4.5a6 6 0 1 0 0 12a6 6 0 1 0 0-12M15 15l5 5', grid: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/**
 * Shows a screen over the current one. `canClose` can refuse Escape or the back button's request to leave.
 * `close` on the dialog always closes it.
 */
export function openDialog(className, label, content, { canClose = () => true, onClose = () => {} } = {}) {
  const dialog = h('dialog', { class: className, 'aria-label': label }, content);
  dialog.addEventListener('cancel', (event) => {
    // Choosing no file also sends "cancel", from the file button inside.
    if (event.target !== dialog) return;
    event.preventDefault();
    if (canClose()) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    onClose();
  });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

/** Opens the share sheet for a picture, with `words` where they can go too. Saves it where there's no share sheet. */
export async function sendPicture(file, words = '') {
  if (navigator.canShare?.({ files: [file] })) {
    const data = { files: [file] };
    if (words && navigator.canShare({ ...data, text: words })) data.text = words;
    try {
      await navigator.share(data);
    } catch (error) {
      if (error.name !== 'AbortError') alert('The card couldn’t be shared. Try again.');
    }
    return;
  }
  const address = URL.createObjectURL(file);
  h('a', { href: address, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}
