// The library screen, and what ties the others together.
import { BackupError, makeBackup, readBackup } from './backup.js';
import { crateView } from './crate.js';
import { openEditor } from './editor.js';
import { openRecord } from './record-view.js';
import { SORTS, sortRecords } from './records.js';
import { addSamples } from './samples.js';
import { allRecords, deleteRecords, loadPhoto, loadThumb, saveRecord } from './store.js';
import { count, h, icon, openDialog } from './ui.js';

const main = document.querySelector('main');
let records = [], view = null, frontID = null;
let sort = localStorage.getItem('sort');
if (!Object.hasOwn(SORTS, sort)) sort = 'color';

const isOnHomeScreen = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

function show() {
  view?.stop();
  view = null;
  const header = h('header', { class: 'top' },
    h('div', {}, h('h1', {}, 'Library'), records.length > 0 && h('p', {}, count(records.length, 'record'))),
    h('button', { class: 'round', 'aria-label': 'Sorting and backup', onclick: openMenu }, icon('more')),
    h('button', { class: 'round', 'aria-label': 'Add a record', onclick: add }, icon('plus')));
  // Safari and the Home Screen don't share what they've saved.
  const hint = isApple && !isOnHomeScreen && h('p', { class: 'hint' },
    'Tap Share, then Add to Home Screen, before adding records. Ones you add here in Safari won’t appear in the Home Screen app.');
  if (records.length) {
    view = crateView({
      records: sortRecords(records, sort), startID: frontID, open: pullOut, moved: (record) => { frontID = record.id; },
    });
    main.replaceChildren(header, ...(hint ? [hint] : []), view.element);
  } else {
    main.replaceChildren(header, ...(hint ? [hint] : []), h('div', { class: 'empty' },
      h('h2', {}, 'No records yet'), h('p', {}, 'Add the first one from your collection.'),
      h('button', { class: 'wide wood-button', onclick: add }, 'Add a record'),
      h('button', { class: 'plain-button', onclick: (event) => tryOut(event.currentTarget) }, 'Try it with made-up records')));
  }
}

async function reload() {
  records = await allRecords();
  show();
}

async function save(record, cover) {
  await saveRecord(record, cover);
  // Asks the browser not to clear the library when the device runs low on space.
  navigator.storage?.persist?.().catch(() => {});
  frontID = record.id;
  await reload();
}

const add = () => openEditor(null, save);
const pullOut = (record) => openRecord(record, { edit: (chosen) => openEditor(chosen, save), remove });

async function remove(record) {
  try {
    await deleteRecords([record]);
    await reload();
    return true;
  } catch {
    alert('The record couldn’t be deleted. Try again.');
    return false;
  }
}

async function tryOut(button) {
  button.disabled = true;
  button.textContent = 'Making records…';
  try {
    await addSamples(saveRecord);
  } catch {
    alert('The made-up records couldn’t all be added.');
  }
  await reload();
}

function openMenu() {
  const status = h('p', { role: 'status' });
  const samples = records.filter((record) => record.isSample);
  const own = records.filter((record) => !record.isSample);
  const sorting = h('select', { id: 'sort', onchange: () => {
    sort = sorting.value;
    localStorage.setItem('sort', sort);
    // Choosing a new order starts from the beginning.
    frontID = null;
    show();
  } }, Object.entries(SORTS).map(([value, name]) => h('option', { value, selected: value === sort }, name)));

  // Made ahead of time, as iPhones only allow sharing straight after a tap.
  let file = null;
  const backup = h('button', { class: 'wide wood-button', disabled: true, onclick: saveFile }, 'Save a backup');
  async function prepare() {
    if (!own.length) return;
    status.textContent = 'Getting the backup ready…';
    try {
      const blob = await makeBackup(own, async (id) => {
        const [photo, thumb] = await Promise.all([loadPhoto(id), loadThumb(id)]);
        return photo && thumb ? { photo, thumb } : null;
      });
      const day = new Date().toLocaleDateString('sv');
      file = new File([blob], `CrateMate backup ${day}.json`, { type: 'application/json' });
      backup.disabled = false;
      status.textContent = '';
    } catch {
      status.textContent = 'The backup couldn’t be made. Try again.';
    }
  }
  async function saveFile() {
    if (isApple && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (error) {
        if (error.name !== 'AbortError') status.textContent = 'The backup couldn’t be saved. Try again.';
      }
      return;
    }
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  async function restore(event) {
    const [chosen] = event.target.files;
    event.target.value = '';
    if (!chosen || !confirm('Restore this backup? Records in it replace the same ones here. Your other records stay.')) return;
    status.textContent = 'Restoring…';
    try {
      const { restored, missing } = await readBackup(chosen, saveRecord);
      status.textContent = `${count(restored, 'record')} restored.`
        + (missing ? ` ${count(missing, 'record')} couldn’t be read from the file.` : '');
    } catch (error) {
      status.textContent = error instanceof BackupError ? error.message : 'The backup couldn’t be restored. Some records may be missing.';
    }
    await reload();
  }

  const dialog = openDialog('sheet', 'Sorting and backup', [
    records.length > 0 && h('div', { class: 'field' }, h('label', { for: 'sort' }, 'Sort by'), sorting),
    h('p', {}, 'Your records are only kept on this device. Save a backup now and then, somewhere like iCloud Drive.'),
    backup,
    h('label', { class: 'wide outline file-button' }, 'Restore a backup',
      h('input', { type: 'file', accept: '.json,application/json', class: 'file', onchange: restore })),
    samples.length > 0 && h('button', { class: 'quiet danger', onclick: async (event) => {
      event.currentTarget.disabled = true;
      try {
        await deleteRecords(samples);
        await reload();
        dialog.close();
      } catch {
        status.textContent = 'The made-up records couldn’t be removed. Try again.';
      }
    } }, `Remove ${count(samples.length, 'made-up record')}`),
    status,
    h('button', { class: 'plain-button', onclick: () => dialog.close() }, 'Done'),
  ].filter(Boolean));
  prepare();
}

// Taking a photo can close the app on a busy phone, so it opens where it was left as quickly as it can.
reload().catch(() => {
  main.replaceChildren(h('div', { class: 'empty' }, h('h2', {}, 'Your library couldn’t be opened'),
    h('p', {}, 'If you’re browsing privately, try a normal tab. Otherwise, close CrateMate and open it again.')));
});
navigator.serviceWorker?.register('sw.js').catch(() => {});
