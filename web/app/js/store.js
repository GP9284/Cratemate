// The library, kept in this browser's own database on this device.

const NAME = 'cratemate';
let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('records', { keyPath: 'id' });
      // Full photos and small ones are apart, so browsing never loads the big ones.
      request.result.createObjectStore('photos');
      request.result.createObjectStore('thumbs');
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
    const transaction = db.transaction(['records', 'photos', 'thumbs'], 'readwrite');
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
export const loadPhoto = (id) => get('photos', 'get', id);
export const loadThumb = (id) => get('thumbs', 'get', id);

/** `cover` is { id, photo, thumb } when there's a new one. The cover it replaces is deleted. */
export function saveRecord(record, cover) {
  return change((store) => {
    const old = store('records').get(record.id);
    old.onsuccess = () => {
      if (old.result?.coverID && old.result.coverID !== record.coverID) {
        store('photos').delete(old.result.coverID);
        store('thumbs').delete(old.result.coverID);
      }
      if (cover) {
        store('photos').put(cover.photo, cover.id);
        store('thumbs').put(cover.thumb, cover.id);
      }
      store('records').put(record);
    };
  });
}

export function deleteRecords(records) {
  return change((store) => {
    for (const record of records) {
      store('records').delete(record.id);
      if (!record.coverID) continue;
      store('photos').delete(record.coverID);
      store('thumbs').delete(record.coverID);
    }
  });
}
