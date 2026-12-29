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

export function deleteRecords(records) {
  return change((store) => {
    for (const record of records) {
      store('records').delete(record.id);
      for (const id of picturesOf(record)) forget(store, id);
    }
  });
}

const picturesOf = ({ coverID, vinylID }) => [coverID, vinylID].filter(Boolean);

function forget(store, id) {
  store('photos').delete(id);
  store('thumbs').delete(id);
}
