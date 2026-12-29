// A record pulled out of the crate, on a background taken from its cover.
import { byline, colorOf } from './cover.js';
import { imageURL, thumbURL } from './images.js';
import { cssColor, inkOn } from './records.js';
import { loadPhoto } from './store.js';
import { h, icon, openDialog } from './ui.js';

export function openRecord(record, { edit, remove }) {
  const color = colorOf(record);
  const cover = h('div', { class: record.coverID ? 'big-cover' : 'big-cover plain' });
  let full = null, isClosed = false;
  if (record.coverID) {
    const image = h('img', { alt: `Cover of ${record.title}` });
    cover.append(image);
    // The small one shows straight away, until the full photo is ready.
    thumbURL(record.coverID).then((url) => { if (url && !full) image.src = url; }).catch(() => {});
    loadPhoto(record.coverID).then((buffer) => {
      if (!buffer || isClosed) return;
      full = imageURL(buffer);
      image.src = full;
    }).catch(() => {});
  }
  const details = [
    ['Label', record.label], ['Catalogue number', record.catalogueNumber], ['Format', record.format], ['Barcode', record.barcode], ['Notes', record.notes],
  ].filter(([, value]) => value);

  const dialog = openDialog('screen record', record.title, [
    h('header', { class: 'bar' },
      h('button', { class: 'outline pill', onclick: () => dialog.close() }, icon('back'), 'Back to library'),
      h('button', { class: 'outline pill', onclick: () => { dialog.close(); edit(record); } }, 'Edit')),
    h('div', { class: 'scroller' }, cover,
      h('h2', {}, record.title), h('p', { class: 'byline' }, byline(record)),
      details.length > 0 && h('dl', {}, details.map(([name, value]) => h('div', { class: name === 'Notes' && 'notes' }, h('dt', {}, name), h('dd', {}, value)))),
      h('button', { class: 'outline pill delete', onclick: async () => {
        if (!confirm(`Delete “${record.title}”? Its cover is deleted too. This can’t be undone.`)) return;
        if (await remove(record)) dialog.close();
      } }, 'Delete record')),
  ], {
    onClose: () => {
      isClosed = true;
      if (full) URL.revokeObjectURL(full);
    },
  });
  dialog.style.background = cssColor(color);
  dialog.style.color = inkOn(color);
}
