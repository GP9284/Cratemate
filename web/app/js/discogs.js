// Talks to Discogs with the user's own access token. It only ever reads.
import { bestRelease, detailsFromRelease, gradeFrom } from './discogs-map.js';

const API = 'https://api.discogs.com';
const KEY = 'discogs', LEFT_OUT = 'discogsLeftOut', SYNCED_AT = 'discogsSynced', FOLDERS = 'discogsFolders';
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
    identity = await get('/oauth/identity', { token, tries: 1, ...options });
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

async function get(path, { token = discogsAccount()?.token, tries = 4, signal, fetch = globalThis.fetch, wait = pause } = {}) {
  if (!token) throw new DiscogsError('Connect your Discogs account first.');
  for (let attempt = 1; ; attempt++) {
    await turn(wait);
    signal?.throwIfAborted();
    let status = 0;
    try {
      const response = await fetch(API + path, {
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
export const collectionCount = async (username, options) => (await get(`${userPath(username)}/folders/0`, { tries: 1, ...options })).count;

/** The collection's folders, as { id, name }. */
export const collectionFolders = async (username, options) => (await get(`${userPath(username)}/folders`, options)).folders ?? [];

/** A hundred of the collection, oldest first. Folder 0 holds everything. */
export const collectionPage = (username, page, options) =>
  get(`${userPath(username)}/folders/0/releases?${new URLSearchParams({ page, per_page: 100, sort: 'added', sort_order: 'asc' })}`, options);

/** { minimum, median, maximum }, each written out with its currency. */
export const collectionValue = (username, options) => get(`${userPath(username)}/value`, { tries: 1, ...options });

export const releaseDetails = async (id, options) => detailsFromRelease(await get(`/releases/${id}`, { tries: 1, ...options }));

/** The release on Discogs that's most likely this record, for one that didn't come from there. Null if none is found. */
export async function findRelease(record, options) {
  const { barcode, catalogueNumber, artist, title } = record;
  const names = { artist, release_title: title };
  // The surest first.
  const searches = [barcode && { barcode }, catalogueNumber && { ...names, catno: catalogueNumber }, names].filter(Boolean);
  for (const search of searches) {
    const query = new URLSearchParams({ type: 'release', format: 'Vinyl', per_page: 25, ...search });
    const { results } = await get(`/database/search?${query}`, { tries: 1, ...options });
    const found = bestRelease(results, record, { isByBarcode: Boolean(search.barcode) });
    if (found) return found;
  }
  return null;
}

/**
 * What a pressing goes for. A suggested price for its condition where Discogs will give one,
 * which it only does to people set up to sell, and otherwise the cheapest one for sale.
 */
export async function marketPrice({ discogsID, vinylCondition }, currency, options) {
  if (vinylCondition && !hasNoSuggestions) {
    try {
      const prices = await get(`/marketplace/price_suggestions/${discogsID}`, { tries: 1, ...options });
      const found = Object.entries(prices).find(([name]) => gradeFrom(name) === vinylCondition)?.[1];
      if (found) return { isSuggested: true, value: found.value, currency: found.currency };
    } catch (error) {
      if (!(error instanceof DiscogsError)) throw error;
      hasNoSuggestions = error.status === 404;
    }
  }
  const asked = MARKET_CURRENCIES.includes(currency) ? `?curr_abbr=${currency}` : '';
  const stats = await get(`/marketplace/stats/${discogsID}${asked}`, { tries: 1, ...options });
  return {
    isSuggested: false, count: stats.num_for_sale ?? 0, value: stats.lowest_price?.value, currency: stats.lowest_price?.currency,
  };
}
