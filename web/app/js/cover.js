// A record's cover, as shown in the library.
import { thumbURL } from './images.js';
import { cssColor, plainColor } from './records.js';
import { h } from './ui.js';

export const colorOf = (record) => record.coverColor ?? plainColor(record);
export const byline = (record) => (record.year ? `${record.artist}, ${record.year}` : record.artist);

/** The cover's colour shows until `loadCover` fills in the picture. */
export function coverElement(record) {
  const image = record.coverID && h('img', { alt: '', draggable: 'false', hidden: true });
  return h('div', { class: record.coverID ? 'cover' : 'cover plain', style: { 'background-color': cssColor(colorOf(record)) } }, image);
}

export function loadCover(element, record) {
  if (!record.coverID) return;
  const image = element.querySelector('img');
  image.dataset.wanted = '';
  thumbURL(record.coverID).then((url) => {
    if (!url || !('wanted' in image.dataset)) return;
    image.src = url;
    image.hidden = false;
  }).catch(() => {});
}

/** Lets go of the picture while it's far off the screen. */
export function unloadCover(element) {
  const image = element.querySelector('img');
  if (!image) return;
  delete image.dataset.wanted;
  image.hidden = true;
  image.removeAttribute('src');
}
