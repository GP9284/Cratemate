// Talks to Discogs with the user's own access token. The one thing it writes is a record added to their
// collection: nothing that's there is changed or removed.
import { barcodeForms } from './barcode.js';
import { aboutRelease, bestRelease, coverAddress, detailsForNew, detailsFromRelease, gradeFrom, pressingFrom } from './discogs-map.js';
import { actName, albumName } from './lookup.js';

const API = 'https://api.discogs.com';
const KEY = 'discogs', LEFT_OUT = 'discogsLeftOut', SYNCED_AT = 'discogsSynced', FOLDERS = 'discogsFolders', ADD_NEW = 'discogsAddNew';
/** The currencies its marketplace can quote in. */
const MARKET_CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD', 'AUD', 'JPY', 'CHF', 'MXN', 'BRL', 'NZD', 'SEK', 'ZAR'];
const UNREACHABLE = 'Discogs didn’t answer. Check your connection. If you’ve revoked the token, disconnect and connect again.';

export class DiscogsError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** { token, username } once connected, and null until then. */
export function discogsAccount() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved?.token && saved?.username ? saved : null;
  } catch {
    return null;
  }
}

export const forgetDiscogs = () => localStorage.removeItem(KEY);

function saved(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

/** The collection entries deleted in CrateMate, which a sync leaves out. */
export const leftOut = () => new Set(saved(LEFT_OUT) ?? []);
export const leaveOut = (instanceID) => localStorage.setItem(LEFT_OUT, JSON.stringify([...leftOut().add(instanceID)]));
export const bringBack = () => localStorage.removeItem(LEFT_OUT);

/** Whether an account's folders make crates, and the folders whose crates were deleted here. */
export function folderChoice(username) {
  const found = saved(FOLDERS);
  return found?.username === username ? { isOn: found.isOn === true, skipped: new Set(found.skipped) } : { isOn: false, skipped: new Set() };
}
const rememberFolders = (username, isOn, skipped) => localStorage.setItem(FOLDERS, JSON.stringify({ username, isOn, skipped: [...skipped] }));
/** Turning it on again brings back the crates deleted here. */
export const chooseFolders = (username, isOn) => rememberFolders(username, isOn, isOn ? [] : folderChoice(username).skipped);
export function skipFolder(username, folder) {
  const { isOn, skipped } = folderChoice(username);
  rememberFolders(username, isOn, skipped.add(folder));
}

/** Whether records added here go to the collection too. They do unless it's been turned off. */
export const isAddingNew = () => localStorage.getItem(ADD_NEW) !== 'off';
export const chooseAddingNew = (isOn) => localStorage.setItem(ADD_NEW, isOn ? 'on' : 'off');

/** When this account's collection was last brought up to date, or null. */
export function lastSync(username) {
  const found = saved(SYNCED_AT);
  return found?.username === username ? found.at : null;
}
export const rememberSync = (username) => localStorage.setItem(SYNCED_AT, JSON.stringify({ username, at: Date.now() }));

/** Checks the token, and keeps it on this device. */
export async function connect(typed, options) {
  const token = typed.trim();
  if (!/^[\x21-\x7e]{20,}$/.test(token)) throw new DiscogsError('That doesn’t look like a token. Copy the whole of it from Discogs.');
  let identity;
  try {
    identity = await request('/oauth/identity', { token, tries: 1, ...options });
  } catch {
    // A web page can't tell a wrong token from no connection, as Discogs' refusal can't be read by it.
    throw new DiscogsError('Discogs didn’t accept that token, or couldn’t be reached. Check it was copied in full.');
  }
  localStorage.setItem(KEY, JSON.stringify({ token, username: identity.username }));
  hasNoSuggestions = false;
  return identity.username;
}

const pause = (time) => new Promise((done) => { setTimeout(done, time); });
const recent = [];
/** Set once it's clear this account isn't given suggested prices, so they aren't asked for again. */
let hasNoSuggestions = false;

/** Discogs allows 60 requests a minute, and the browser's own check before each one counts too. */
async function turn(wait) {
  if (recent.length >= 25) {
    const left = recent.shift() + 60_000 - Date.now();
    if (left > 0) await wait(left);
  }
  recent.push(Date.now());
}

async function request(path, { method = 'GET', token = discogsAccount()?.token, tries = 4, signal, fetch = globalThis.fetch, wait = pause } = {}) {
  if (!token) throw new DiscogsError('Connect your Discogs account first.');
  for (let attempt = 1; ; attempt++) {
    await turn(wait);
    signal?.throwIfAborted();
    let status = 0;
    try {
      const response = await fetch(API + path, {
        method,
        headers: { Authorization: `Discogs token=${token}` },
        signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(signal ? [signal] : [])]),
      });
      if (response.ok) return await response.json();
      status = response.status;
    } catch (error) {
      if (signal?.aborted) throw error;
      // Being told to slow down looks the same to a web page as having no connection.
    }
    if (status && status !== 429 && status < 500) throw new DiscogsError('Discogs turned the request down.', status);
    if (attempt >= tries) throw new DiscogsError(UNREACHABLE, status);
    await wait(attempt * 15_000);
  }
}

const userPath = (username) => `/users/${encodeURIComponent(username)}/collection`;

/** How many things are in the collection, vinyl or not. */
export const collectionCount = async (username, options) => (await request(`${userPath(username)}/folders/0`, { tries: 1, ...options })).count;

/** The collection's folders, as { id, name }. */
export const collectionFolders = async (username, options) => (await request(`${userPath(username)}/folders`, options)).folders ?? [];

/** A hundred of the collection, oldest first. Folder 0 holds everything. */
export const collectionPage = (username, page, options) =>
  request(`${userPath(username)}/folders/0/releases?${new URLSearchParams({ page, per_page: 100, sort: 'added', sort_order: 'asc' })}`, options);

/** { minimum, median, maximum }, each written out with its currency. */
export const collectionValue = (username, options) => request(`${userPath(username)}/value`, { tries: 1, ...options });

export const releaseDetails = async (id, options) => detailsFromRelease(await request(`/releases/${id}`, { tries: 1, ...options }));

/**
 * Puts a release in the collection, unless there's a copy there already that no record here has, which is
 * taken to be this one. `claimed` are the copies records here have. Returns the copy's number, and whether
 * it was added just now.
 */
export async function addToCollection(releaseID, claimed = new Set(), options) {
  const account = discogsAccount();
  if (!account) throw new DiscogsError('Connect your Discogs account first.');
  let there = [];
  try {
    there = (await request(`${userPath(account.username)}/releases/${releaseID}`, { tries: 1, ...options })).releases ?? [];
  } catch (error) {
    // What it may say of a release that isn't there.
    if (error.status !== 404) throw error;
  }
  const unclaimed = there.find((copy) => !claimed.has(copy.instance_id));
  if (unclaimed) return { instanceID: unclaimed.instance_id, isNew: false };
  // Sent once: with no answer there's no telling whether it arrived, and the check above finds it next time if it did.
  const added = await request(`${userPath(account.username)}/folders/1/releases/${releaseID}`, { ...options, method: 'POST', tries: 1 });
  return { instanceID: added.instance_id, isNew: true };
}

/** What to search for to find a record, the surest first. */
function searchesFor({ barcode, catalogueNumber, artist, title }) {
  const names = { artist: actName(artist), release_title: albumName(title) };
  return [barcode && { barcode }, catalogueNumber && { ...names, catno: catalogueNumber }, names].filter(Boolean);
}

async function search(by, options) {
  const query = new URLSearchParams({ type: 'release', format: 'Vinyl', per_page: 25, ...by });
  return (await request(`/database/search?${query}`, { tries: 1, ...options })).results;
}

/** The release on Discogs that's most likely this record, for one that didn't come from there. Null if none is found. */
export async function findRelease(record, options) {
  for (const by of searchesFor(record)) {
    const found = bestRelease(await search(by, options), record, { isByBarcode: Boolean(by.barcode) });
    if (found) return found;
  }
  return null;
}

/** Up to 10 vinyl pressings that could be this record, the likeliest first, as `pressingFrom` gives them. */
export async function releaseChoices(record, options) {
  const found = new Map();
  for (const by of searchesFor(record)) {
    for (const result of await search(by, options)) if (!found.has(result.id)) found.set(result.id, pressingFrom(result));
    if (found.size >= 10) break;
  }
  return [...found.values()].slice(0, 10);
}

/** The vinyl pressings Discogs has under a barcode, as `pressingFrom` gives them. None unless it's connected. */
export async function barcodeReleases(barcode, options) {
  if (!discogsAccount()) return [];
  // The same code is written as 12 digits or as 13 with a zero in front, and pressings are entered either way.
  const found = new Map();
  for (const form of barcodeForms(barcode).filter((each) => each.length === 8 || each.length >= 12)) {
    for (const result of await search({ barcode: form }, options)) found.set(result.id, pressingFrom(result));
  }
  return [...found.values()];
}

/** Everything to fill in for a new record of a release. */
export const releaseForNew = async (id, options) => detailsForNew(await request(`/releases/${id}`, { tries: 1, ...options }));

/** Up to 12 pictures of the pressings Discogs has under a record's barcode or name, as { address, about }. */
export async function searchPictures(record, options) {
  if (!discogsAccount()) return [];
  const found = new Map();
  for (const by of searchesFor(record)) {
    for (const result of await search(by, options)) {
      const address = coverAddress({ basic_information: result });
      if (address && !found.has(address)) found.set(address, { address, about: aboutRelease(result) || 'Another pressing' });
    }
    if (found.size >= 12) break;
  }
  return [...found.values()].slice(0, 12);
}

/** Where each copy in a collection has its picture, by the copy's number. '' for one without. */
export async function collectionPictures(username, options) {
  const found = new Map();
  for (let page = 1, pages = 1; page <= pages; page++) {
    const result = await collectionPage(username, page, options);
    pages = result.pagination.pages;
    for (const item of result.releases) found.set(item.instance_id, coverAddress(item));
  }
  return found;
}

/**
 * What a pressing goes for. A suggested price for its condition where Discogs will give one,
 * which it only does to people set up to sell, and otherwise the cheapest one for sale.
 */
export async function marketPrice({ discogsID, vinylCondition }, currency, options) {
  if (vinylCondition && !hasNoSuggestions) {
    try {
      const prices = await request(`/marketplace/price_suggestions/${discogsID}`, { tries: 1, ...options });
      const found = Object.entries(prices).find(([name]) => gradeFrom(name) === vinylCondition)?.[1];
      if (found) return { isSuggested: true, value: found.value, currency: found.currency };
    } catch (error) {
      if (!(error instanceof DiscogsError)) throw error;
      hasNoSuggestions = error.status === 404;
    }
  }
  const asked = MARKET_CURRENCIES.includes(currency) ? `?curr_abbr=${currency}` : '';
  const stats = await request(`/marketplace/stats/${discogsID}${asked}`, { tries: 1, ...options });
  return {
    isSuggested: false, count: stats.num_for_sale ?? 0, value: stats.lowest_price?.value, currency: stats.lowest_price?.currency,
  };
}
