// Keeps the library and a Discogs collection in step. It carries on while the library is used.
import { addToCollection, collectionFolders, collectionPage, folderChoice, leaveOut, leftOut, rememberSync } from './discogs.js';
import { isChanged, planFolders, planImport, syncRecord } from './discogs-map.js';
import { count } from './ui.js';

const watchers = new Set();
/** `gone` lists records no longer in the collection, and `leftOut` counts those deleted here. */
const IDLE = { isRunning: false, message: '', gone: [], leftOut: 0 };
let state = IDLE, stopper = null;

export const importState = () => state;

/** Calls `watcher(state)` as the import goes on. Returns a way to stop being told. */
export function watchImport(watcher) {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}

function tell(changes) {
  state = { ...state, ...changes };
  watchers.forEach((watcher) => watcher(state));
}
const say = (message, isRunning = true) => tell({ message, isRunning });

/** Once it's been decided what to do with them. */
export const settleGone = (ids) => tell({ gone: state.gone.filter((record) => !ids.includes(record.id)) });
export const resetImport = () => tell(IDLE);

export const stopImport = () => stopper?.abort();

/** Records waiting their turn to be added to the collection, and the one being added now. */
let queue = Promise.resolve(), inFlight = Promise.resolve();

/** Resolves once no sync is running. */
const idle = () => new Promise((done) => {
  if (!state.isRunning) {
    done();
    return;
  }
  const stopWatching = watchImport(({ isRunning }) => {
    if (isRunning) return;
    stopWatching();
    done();
  });
});

async function send(id, releaseID, library, options) {
  const before = await library.load(id);
  if (!before || before.discogsInstanceID) return null;
  const claimed = new Set((await library.all()).map((record) => record.discogsInstanceID).filter(Boolean));
  const { instanceID, isNew } = await addToCollection(releaseID, claimed, options);
  // As it is now, in case it's been edited or deleted meanwhile.
  const now = await library.load(id);
  if (!now) {
    // So that a sync doesn't bring back what's just been deleted.
    leaveOut(instanceID);
    return null;
  }
  const changes = { discogsID: releaseID, discogsInstanceID: instanceID, discogsPending: false };
  await library.save({ ...now, ...changes }, []);
  return { changes, isNew };
}

/**
 * Makes this release the record's copy in the collection on Discogs. `library` is as `startImport` takes it.
 * Returns the `changes` made to the record and whether it `isNew` there, or null if the record has gone or
 * has a copy already.
 */
export function sendToDiscogs(record, releaseID, library, options) {
  // One at a time, so two of the same can't take the same copy there. And not while a sync is reading the
  // collection, which would take the new copy to have been removed from it.
  const result = queue.then(async () => {
    await idle();
    const sending = send(record.id, releaseID, library, options);
    inFlight = sending.catch(() => {});
    return sending;
  });
  queue = result.catch(() => {});
  return result;
}

/** Puts records in crates named after their folders. Returns how many changed crate. */
async function sortIntoCrates({ username, library, items, skipped, options, signal }) {
  const folders = await collectionFolders(username, { ...options, signal });
  // Every collection has some, so none at all is a bad answer, and would look like every folder had gone.
  if (!folders.length) throw new Error('No folders');
  const plan = planFolders({ folders, items, records: await library.all(), crates: await library.crates(), username, skipped });
  signal.throwIfAborted();
  await library.saveCrates(plan.crates);
  let sorted = 0;
  for (const record of await library.all()) {
    if (plan.move(record) === record) continue;
    signal.throwIfAborted();
    const now = await library.load(record.id);
    const next = now && plan.move(now);
    if (!next || next === now) continue;
    await library.save(next, []);
    if (String(next.crateIDs) !== String(now.crateIDs ?? [])) sorted += 1;
  }
  return sorted;
}

/**
 * `library` has `all()`, `load(id)` and `save(record, pictures)`, `crates()` and `saveCrates(crates)`, and
 * `changed()` shows it again. Running it again brings in what's new or changed, and finishes anything cut short.
 */
export async function startImport({ username, library, changed, options }) {
  if (state.isRunning) return;
  stopper = new AbortController();
  const { signal } = stopper;
  let added = 0, updated = 0, pictured = 0;
  try {
    tell(IDLE);
    say('Reading your collection…');
    // One being added just now is noted before the library is compared with the collection.
    await inFlight;
    const items = [], totals = new Set();
    for (let page = 1, pages = 1; page <= pages; page++) {
      const found = await collectionPage(username, page, { ...options, signal });
      pages = found.pagination.pages;
      items.push(...found.releases);
      totals.add(found.pagination.items);
      say(`Reading your collection… ${items.length} of ${found.pagination.items}`);
    }

    // Anything missed, as happens if the collection changes part way, would look as though it had been removed.
    const isAll = totals.size === 1 && totals.has(new Set(items.map((item) => item.instance_id)).size);

    const plan = planImport(items, await library.all(), leftOut());
    const incoming = [...plan.added, ...plan.linked];
    for (const [i, record] of incoming.entries()) {
      signal.throwIfAborted();
      if (i >= plan.added.length && record.discogsCover) pictured += 1;
      await library.save(record, []);
      if (i < plan.added.length) added += 1;
      say(`Adding records… ${i + 1} of ${incoming.length}`);
    }
    for (const { record, details } of plan.changed) {
      signal.throwIfAborted();
      // As it is now, in case it's been edited since.
      const now = await library.load(record.id);
      signal.throwIfAborted();
      if (!now) continue;
      const next = syncRecord(now, details);
      if (JSON.stringify(next) !== JSON.stringify(now)) await library.save(next, []);
      if (isChanged(now, next)) updated += 1;
      if (next.discogsCover && !now.discogsCover) pictured += 1;
    }
    let sorted = 0, isUnsorted = false;
    const choice = folderChoice(username);
    if (choice.isOn) {
      say('Making crates from your folders…');
      try {
        sorted = await sortIntoCrates({ username, library, items, skipped: choice.skipped, options, signal });
      } catch (error) {
        if (signal.aborted) throw error;
        // The records are in, and the covers can still be fetched.
        isUnsorted = true;
      }
    }
    await changed();
    rememberSync(username);
    const gone = isAll ? plan.gone.map(({ id, title, artist }) => ({ id, title, artist })) : [];

    const message = summary(plan, { added, updated, pictured, sorted, isUnsorted, gone: gone.length, isAll });
    tell({ isRunning: false, message, gone, leftOut: plan.leftOut });
  } catch (error) {
    await changed();
    const reason = signal.aborted ? 'Stopped.'
      : error?.name === 'QuotaExceededError' ? 'There isn’t enough space on this device.' : error.message;
    say(`${reason} ${added ? `${count(added, 'record')} added so far. ` : ''}Sync again to carry on.`, false);
  }
}

function summary({ linked, notVinyl, leftOut: skipped }, { added, updated, pictured, sorted, isUnsorted, gone, isAll }) {
  return [
    !(added || updated || pictured || sorted || linked.length || gone) && 'Nothing new on Discogs.',
    added && `${count(added, 'record')} added.`,
    updated && `${count(updated, 'record')} updated.`,
    pictured && `${count(pictured, 'picture')} added.`,
    linked.length && `${linked.length} matched what you already had.`,
    sorted && `${count(sorted, 'record')} sorted into crates.`,
    isUnsorted && 'Your folders couldn’t be read, so crates are as they were. Sync again.',
    gone && `${gone} no longer in your collection there.`,
    skipped && `${count(skipped, 'record')} you deleted here left out.`,
    notVinyl && `${notVinyl} left out, not being vinyl.`,
    !isAll && 'Discogs didn’t send all of your collection, so removals weren’t checked. Sync again.',
  ].filter(Boolean).join(' ');
}
