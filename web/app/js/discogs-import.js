// Brings a Discogs collection into the library, then fetches the covers. It carries on while the library is used.
import { collectionPage } from './discogs.js';
import { coverAddress, planImport } from './discogs-map.js';
import { coverFrom, readPhoto } from './images.js';
import { downloadCover, lookUp } from './lookup.js';
import { count } from './ui.js';

const watchers = new Set();
let state = { isRunning: false, message: '' }, stopper = null;

export const importState = () => state;

/** Calls `watcher(state)` as the import goes on. Returns a way to stop being told. */
export function watchImport(watcher) {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}

function say(message, isRunning = true) {
  state = { isRunning, message };
  watchers.forEach((watcher) => watcher(state));
}

export const stopImport = () => stopper?.abort();

/**
 * `library` has `all()`, `load(id)` and `save(record, pictures)`, and `changed()` shows it again.
 * Running it again only adds what's new, and finishes anything that was cut short.
 */
export async function startImport({ username, library, changed, options, getCover = coverFinder() }) {
  if (state.isRunning) return;
  stopper = new AbortController();
  const { signal } = stopper;
  let added = 0;
  try {
    say('Reading your collection…');
    const items = [];
    for (let page = 1, pages = 1; page <= pages; page++) {
      const found = await collectionPage(username, page, { ...options, signal });
      pages = found.pagination.pages;
      items.push(...found.releases);
      say(`Reading your collection… ${items.length} of ${found.pagination.items}`);
    }

    const plan = planImport(items, await library.all());
    const incoming = [...plan.added, ...plan.linked];
    for (const [i, record] of incoming.entries()) {
      signal.throwIfAborted();
      await library.save(record, []);
      if (i < plan.added.length) added += 1;
      say(`Adding records… ${i + 1} of ${incoming.length}`);
    }
    await changed();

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
    say(summary(plan, added, missing), false);
  } catch (error) {
    await changed();
    const reason = signal.aborted ? 'Stopped.'
      : error?.name === 'QuotaExceededError' ? 'There isn’t enough space on this device.' : error.message;
    say(`${reason} ${added ? `${count(added, 'record')} added so far. ` : ''}Import again to carry on.`, false);
  }
}

function summary({ linked, already, notVinyl }, added, missing) {
  return [
    `${count(added, 'record')} added.`,
    linked.length && `${linked.length} matched what you already had.`,
    already && `${already} had been imported before.`,
    notVinyl && `${notVinyl} left out, not being vinyl.`,
    missing && `${count(missing, 'cover')} couldn’t be found.`,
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
