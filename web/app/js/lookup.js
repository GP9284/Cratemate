// Looks records up in MusicBrainz, and their covers in the Cover Art Archive. Both are free and need no account.
import { barcodeForms, digitsOf, isBarcode, isSameBarcode } from './barcode.js';

const RELEASES = 'https://musicbrainz.org/ws/2/release/', COVERS = 'https://coverartarchive.org';
const MOST = 25;
const VINYL = `format:(${['Vinyl', '12\\" Vinyl', '7\\" Vinyl', '10\\" Vinyl'].map((format) => `"${format}"`).join(' OR ')})`;

export class LookupError extends Error {}

const quote = (text) => `"${text.replace(/[\\"]/g, '\\$&')}"`;

/** What to ask MusicBrainz for. A search is only for vinyl, but a barcode is certain enough without. */
export function queryFor(text) {
  if (isBarcode(text)) return `barcode:(${barcodeForms(text).join(' OR ')})`;
  // Each word can be from the artist or the title. The whole of it can be a catalogue number.
  const words = text.trim().split(/\s+/).map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || word)
    .map((word) => `(artist:${quote(word)} OR release:${quote(word)})`);
  return `(catno:${quote(text.trim())} OR (${words.join(' AND ')})) AND ${VINYL}`;
}

/** Up to 25 matches. Throws a LookupError with a message to show. */
export async function lookUp(text, { signal, fetch = globalThis.fetch, wait = pause } = {}) {
  const address = `${RELEASES}?${new URLSearchParams({ query: queryFor(text), fmt: 'json', limit: MOST })}`;
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(address, { signal: AbortSignal.any([AbortSignal.timeout(10_000), ...(signal ? [signal] : [])]) });
      if (response.ok) return ordered((await response.json()).releases.map(matchFrom), text);
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new LookupError('The record database couldn’t be reached. Check your connection, or add the record by hand.');
    }
    // It often turns requests away for a moment when it's busy.
    if (response.status !== 503 || attempt === 4) {
      throw new LookupError('The record database is busy. Try again in a minute, or add the record by hand.');
    }
    await wait(1100 + attempt * 500);
    signal?.throwIfAborted();
  }
}

const pause = (time) => new Promise((done) => { setTimeout(done, time); });

function ordered(matches, text) {
  // A CD and an LP can share a barcode.
  const rank = (match) => (match.isVinyl ? 0 : 2) + (isSameBarcode(match.barcode, digitsOf(text)) ? 0 : 1);
  return matches.map((match, i) => ({ match, i })).sort((a, b) => rank(a.match) - rank(b.match) || a.i - b.i).map(({ match }) => match);
}

const places = new Intl.DisplayNames(undefined, { type: 'region', fallback: 'none' });

function placeName(code) {
  if (code === 'XE') return 'Europe';
  if (code === 'XW') return 'Worldwide';
  try {
    return places.of(code) ?? '';
  } catch {
    return '';
  }
}

/** One pressing, in the app's own words. */
export function matchFrom(release) {
  const known = (text) => (text && text !== '[none]' && text !== '[no label]' ? text : '');
  const info = release['label-info'] ?? [];
  const media = release.media ?? [];
  return {
    id: release.id,
    groupID: release['release-group']?.id ?? null,
    title: release.title,
    artist: (release['artist-credit'] ?? []).map((credit) => credit.name + (credit.joinphrase ?? '')).join(''),
    year: /^\d{4}/.test(release.date ?? '') ? Number(release.date.slice(0, 4)) : null,
    place: release.country ? placeName(release.country) : '',
    label: known(info.find((i) => known(i.label?.name))?.label.name),
    catalogueNumber: known(info.find((i) => known(i['catalog-number']))?.['catalog-number']),
    barcode: release.barcode ?? '',
    format: formatName(media, release['release-group']?.['primary-type']),
    isVinyl: media.some((medium) => /vinyl/i.test(medium.format ?? '')),
    detail: release.disambiguation ?? '',
  };
}

function formatName(media, type) {
  const [size] = media.map((medium) => medium.format ?? '').filter(Boolean);
  if (!size) return '';
  const inches = /^(7|10|12)" Vinyl/.exec(size)?.[1];
  const name = inches === '12' && type === 'Album' ? 'LP' : inches ? `${inches}-inch` : size;
  const isAllSame = media.every((medium) => medium.format === size);
  return media.length > 1 && isAllSame ? `${media.length} × ${name}` : name;
}

/** What to fill in for a new record. */
export function detailsFrom({ id, title, artist, year, label, catalogueNumber, format, barcode }, scanned) {
  return { title, artist, year, label, catalogueNumber, format, barcode: barcode || scanned, musicBrainzID: id };
}

/** Best first. When a pressing has no picture, the album's usual cover is nearly always the same. */
export function coverAddresses({ id, groupID }, size) {
  return [`${COVERS}/release/${id}/front-${size}`, ...(groupID ? [`${COVERS}/release-group/${groupID}/front-${size}`] : [])];
}

/** The cover as a file, or null if there isn't one. */
export async function downloadCover(match) {
  for (const address of coverAddresses(match, 1200)) {
    try {
      const response = await fetch(address, { signal: AbortSignal.timeout(12_000) });
      if (response.ok) return await response.blob();
    } catch {
      // Tries the next one.
    }
  }
  return null;
}
