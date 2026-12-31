// The library, kept in this browser's own database on this device.
import { crateIDsWith, outOfCrate } from './crate-list.js';
import { photoPages } from './records.js';

const NAME = 'cratemate';
let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 3);
    // Only what's new is made, so a library saved by an older version is left as it was.
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) {
        request.result.createObjectStore('records', { keyPath: 'id' });
        // Full photos and small ones are apart, so browsing never loads the big ones.
        request.result.createObjectStore('photos');
        request.result.createObjectStore('thumbs');
      }
      if (oldVersion < 2) request.result.createObjectStore('plays', { keyPath: 'id' });
      request.result.createObjectStore('crates', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      // iOS can close the database while the app is in the background.
      db.onclose = () => { opening = undefined; };
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
    request.onerror = () => { opening = undefined; reject(request.error); };
  });
  return opening;
}

/** Either everything in `work` is saved, or nothing is. */
async function change(work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['records', 'photos', 'thumbs', 'plays', 'crates'], 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('The change was stopped.'));
    work((name) => transaction.objectStore(name));
  });
}

async function get(store, method, ...values) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store)[method](...values);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const allRecords = () => get('records', 'getAll');
export const loadRecord = (id) => get('records', 'get', id);
export const loadPhoto = (id) => get('photos', 'get', id);
export const loadThumb = (id) => get('thumbs', 'get', id);
/** Keeps a small copy made again, unless its picture has gone meanwhile. */
export const saveThumb = (id, thumb) => change((store) => {
  const photo = store('photos').getKey(id);
  photo.onsuccess = () => {
    if (photo.result !== undefined) store('thumbs').put(thumb, id);
  };
});
export const allPlays = () => get('plays', 'getAll');
export const savePlay = (play) => change((store) => { store('plays').put(play); });
export const deletePlay = (id) => change((store) => { store('plays').delete(id); });
export const allCrates = () => get('crates', 'getAll');
export const saveCrates = (crates) => change((store) => { for (const crate of crates) store('crates').put(crate); });

/** Its records stay. */
export function deleteCrate(id) {
  return change((store) => {
    const old = store('crates').get(id);
    old.onsuccess = () => {
      store('crates').delete(id);
      const all = store('records').getAll();
      all.onsuccess = () => {
        for (const record of all.result) {
          if (record.crateIDs?.includes(id)) store('records').put(outOfCrate(record, old.result ?? { id }));
        }
      };
    };
  });
}

/** Changes nothing else about the record, whatever else has happened to it since it was read. */
export function setInCrate(recordID, crateID, wanted) {
  return change((store) => {
    const old = store('records').get(recordID);
    old.onsuccess = () => {
      if (old.result) store('records').put({ ...old.result, crateIDs: crateIDsWith(old.result, crateID, wanted) });
    };
  });
}

/** Fills in the genres of a record that has none, and changes nothing else about it. `isReplacing` is for the user's own pick. */
export function setGenres(recordID, { genres, styles }, { isReplacing = false } = {}) {
  return change((store) => {
    const old = store('records').get(recordID);
    old.onsuccess = () => {
      if (old.result && (isReplacing || !old.result.genres?.length)) {
        store('records').put({ ...old.result, genres, styles: old.result.styles?.length ? old.result.styles : styles });
      }
    };
  });
}

/** Gives a record the picture found for it, unless it has one by now or has had one taken off. Says whether it did. */
export async function setCover(recordID, { id, photo, thumb, color }) {
  let isSaved = false;
  await change((store) => {
    const old = store('records').get(recordID);
    old.onsuccess = () => {
      if (!old.result || old.result.coverID || old.result.discogsCover || old.result.isCoverRemoved) return;
      store('photos').put(photo, id);
      store('thumbs').put(thumb, id);
      store('records').put({ ...old.result, coverID: id, coverColor: color });
      isSaved = true;
    };
  });
  return isSaved;
}

/** Notes where a record's picture is on Discogs, or with '' that it has none there. */
export function setDiscogsCover(recordID, address) {
  return change((store) => {
    const old = store('records').get(recordID);
    old.onsuccess = () => {
      if (old.result) store('records').put({ ...old.result, discogsCover: address });
    };
  });
}

/** `pictures` are new ones, as { id, photo, thumb }. Any the record no longer uses are deleted. */
export function saveRecord(record, pictures = []) {
  return change((store) => {
    const old = store('records').get(record.id);
    old.onsuccess = () => {
      for (const id of picturesOf(old.result ?? {})) if (!picturesOf(record).includes(id)) forget(store, id);
      for (const { id, photo, thumb } of pictures) {
        store('photos').put(photo, id);
        store('thumbs').put(thumb, id);
      }
      store('records').put(record);
    };
  });
}

/** Their plays stay as history, unless `withPlays`. */
export function deleteRecords(records, { withPlays = false } = {}) {
  return change((store) => {
    for (const record of records) {
      store('records').delete(record.id);
      for (const id of picturesOf(record)) forget(store, id);
    }
    if (!withPlays) return;
    const gone = new Set(records.map((record) => record.id)), all = store('plays').getAll();
    all.onsuccess = () => {
      for (const play of all.result) if (gone.has(play.recordID)) store('plays').delete(play.id);
    };
  });
}

const picturesOf = (record) => photoPages(record).filter((page) => !page.address).map((page) => page.id);

function forget(store, id) {
  store('photos').delete(id);
  store('thumbs').delete(id);
}
