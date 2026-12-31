// Brings the library up to date with a Discogs collection, then fetches the covers. It carries on while the library is used.
import { collectionFolders, collectionPage, folderChoice, leftOut, rememberSync } from './discogs.js';
import { coverAddress, isChanged, planFolders, planImport, syncRecord } from './discogs-map.js';
import { coverFrom, readPhoto } from './images.js';
import { downloadCover, lookUp } from './lookup.js';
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
export async function startImport({ username, library, changed, options, getCover = coverFinder() }) {
  if (state.isRunning) return;
  stopper = new AbortController();
  const { signal } = stopper;
  let added = 0, updated = 0;
  try {
    tell(IDLE);
    say('Reading your collection…');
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

    const addresses = new Map(items.map((item) => [item.instance_id, coverAddress(item)]));
    const bare = (await library.all()).filter((record) => addresses.has(record.discogsInstanceID) && !record.coverID);
    let missing = 0;
    for (const [i, record] of bare.entries()) {
      signal.throwIfAborted();
      say(`Getting covers… ${i + 1} of ${bare.length}`);
      const cover = await getCover(record, addresses.get(record.discogsInstanceID), signal).catch(() => null);
      signal.throwIfAborted();
      // It may have been deleted, or given a picture, while this one was on its way.
      const now = cover && await library.load(record.id);
      signal.throwIfAborted();
      if (now && !now.coverID) await library.save({ ...now, coverID: cover.id, coverColor: cover.color }, [cover]);
      if (!cover) missing += 1;
      if (i % 12 === 11) await changed();
    }
    await changed();
    const message = summary(plan, { added, updated, sorted, isUnsorted, missing, gone: gone.length, isAll });
    tell({ isRunning: false, message, gone, leftOut: plan.leftOut });
  } catch (error) {
    await changed();
    const reason = signal.aborted ? 'Stopped.'
      : error?.name === 'QuotaExceededError' ? 'There isn’t enough space on this device.' : error.message;
    say(`${reason} ${added ? `${count(added, 'record')} added so far. ` : ''}Sync again to carry on.`, false);
  }
}

function summary({ linked, notVinyl, leftOut: skipped }, { added, updated, sorted, isUnsorted, missing, gone, isAll }) {
  return [
    !(added || updated || sorted || linked.length || gone) && 'Nothing new on Discogs.',
    added && `${count(added, 'record')} added.`,
    updated && `${count(updated, 'record')} updated.`,
    linked.length && `${linked.length} matched what you already had.`,
    sorted && `${count(sorted, 'record')} sorted into crates.`,
    isUnsorted && 'Your folders couldn’t be read, so crates are as they were. Sync again.',
    gone && `${gone} no longer in your collection there.`,
    skipped && `${count(skipped, 'record')} you deleted here left out.`,
    notVinyl && `${notVinyl} left out, not being vinyl.`,
    missing && `${count(missing, 'cover')} couldn’t be found.`,
    !isAll && 'Discogs didn’t send all of your collection, so removals weren’t checked. Sync again.',
  ].filter(Boolean).join(' ');
}

const pause = (time) => new Promise((done) => { setTimeout(done, time); });
const isSameName = (a, b) => a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const pictureFrom = async (blob) => coverFrom(await readPhoto(blob));

/** Discogs' picture, or if that can't be had, the Cover Art Archive's for an album of the same name. */
export function coverFinder({ fetch = globalThis.fetch, picture = pictureFrom, wait = pause } = {}) {
  let failures = 0;
  return async (record, address, signal) => {
    // After a few failures in a row, it's not worth asking for the rest.
    if (address && failures < 3) {
      try {
        const response = await fetch(address, { signal: AbortSignal.any([AbortSignal.timeout(15_000), signal]) });
        if (!response.ok) throw new Error('No picture');
        const cover = await picture(await response.blob());
        failures = 0;
        return cover;
      } catch {
        signal.throwIfAborted();
        failures += 1;
      }
    }
    // MusicBrainz asks for no more than a request a second.
    await wait(1100);
    const matches = (await lookUp(`${record.artist} ${record.title}`, { signal, fetch }))
      .filter((match) => isSameName(match.title, record.title) && isSameName(match.artist, record.artist));
    const match = matches.find((each) => record.catalogueNumber && isSameName(each.catalogueNumber, record.catalogueNumber)) ?? matches[0];
    const blob = match && await downloadCover(match);
    return blob ? picture(blob) : null;
  };
}
