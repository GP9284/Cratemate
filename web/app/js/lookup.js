// Looks records up in MusicBrainz, and their covers in the Cover Art Archive. Both are free and need no account.
import { barcodeForms, digitsOf, isBarcode, isSameBarcode } from './barcode.js';
import { genresFrom } from './genres.js';
import { tracksFrom } from './tracks.js';

const RELEASES = 'https://musicbrainz.org/ws/2/release/', ALBUMS = 'https://musicbrainz.org/ws/2/release-group/';
const COVERS = 'https://coverartarchive.org';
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

/** What to ask for when all there is are the words on a photo. Most will be right, but not all. */
export function queryForWords({ words, numbers }) {
  const either = [
    ...numbers.map((number) => `catno:${quote(number)}^4`),
    ...words.flatMap((word) => [`artist:${quote(word)}`, `release:${quote(word)}`]),
  ];
  return `(${either.join(' OR ')}) AND ${VINYL}`;
}

/** Up to 25 matches for typed words or a barcode. These all throw a LookupError with a message to show. */
export async function lookUp(text, options) {
  return ordered(await ask(queryFor(text), MOST, options), text);
}

/** Records that share the most words with a photo, best first. */
export async function lookUpWords(found, options) {
  return bestMatches(await ask(queryForWords(found), 100, options), found);
}

/** Every vinyl version of an album, oldest first. */
export async function lookUpVersions(albumID, options) {
  const versions = await ask(`rgid:${albumID} AND ${VINYL}`, 100, options);
  return versions.sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity) || a.place.localeCompare(b.place));
}

/** The songs on one pressing, as `tracksFrom` gives them. */
export async function lookUpTracks(releaseID, options) {
  return tracksFrom(await request(`${RELEASES}${encodeURIComponent(releaseID)}?inc=recordings&fmt=json`, options));
}

/** For a record that doesn't say which pressing it is: the songs on one of the album's. Null if none is found. */
export async function lookUpTracksFor({ albumID, title, artist }, options) {
  const matches = albumID ? await lookUpVersions(albumID, options)
    : (await lookUp(`${artist} ${title}`, options)).filter((match) => isSameName(match.title, title) && isSameName(match.artist, artist));
  const match = matches.find((each) => each.isVinyl);
  return match ? lookUpTracks(match.id, options) : null;
}

/**
 * The genres of an album, as `genresFrom` gives them, or its artist's where nobody has given the album any.
 * Null if there are none to be had.
 */
export async function lookUpGenres({ albumID, artist, title }, options) {
  const id = albumID ?? await findAlbum(artist, title, options);
  if (!id) return null;
  let album;
  try {
    album = await request(`${ALBUMS}${encodeURIComponent(id)}?inc=genres+artists&fmt=json`, options);
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
  return genresFrom(album.genres) ?? genresFrom(album['artist-credit']?.[0]?.artist?.genres);
}

/** The album with exactly this title by this artist, or null. */
async function findAlbum(artist, title, options) {
  const query = `artist:${quote(artist)} AND releasegroup:${quote(title)}`;
  const found = await request(`${ALBUMS}?${new URLSearchParams({ query, fmt: 'json', limit: 5 })}`, options);
  return found['release-groups']?.find((each) => isSameName(each.title, title) && isSameName(creditName(each), artist))?.id ?? null;
}

async function ask(query, limit, options) {
  const address = `${RELEASES}?${new URLSearchParams({ query, fmt: 'json', limit })}`;
  return (await request(address, options)).releases.map(matchFrom);
}

async function request(address, { signal, fetch = globalThis.fetch, wait = pause } = {}) {
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(address, { signal: AbortSignal.any([AbortSignal.timeout(10_000), ...(signal ? [signal] : [])]) });
      if (response.ok) return await response.json();
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new LookupError('The record database couldn’t be reached. Check your connection, or add the record by hand.');
    }
    // It often turns requests away for a moment when it's busy.
    if (response.status !== 503 || attempt === 5) {
      const busy = new LookupError('The record database is busy. Try again in a minute, or add the record by hand.');
      throw Object.assign(busy, { status: response.status });
    }
    await wait(1100 + attempt * 500);
    signal?.throwIfAborted();
  }
}

const plainWords = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** Capitals, accents and punctuation don't matter. */
const isSameName = (a, b) => plainWords(a).join('') === plainWords(b).join('');
const creditName = (release) => (release['artist-credit'] ?? []).map((credit) => credit.name + (credit.joinphrase ?? '')).join('');

function bestMatches(matches, { words, numbers }) {
  const seen = new Set(words.flatMap(plainWords));
  const bare = (text) => plainWords(text).join('');
  const wanted = new Set(numbers.map(bare));
  const share = (text) => {
    const all = [...new Set(plainWords(text))];
    return all.length ? all.filter((word) => seen.has(word)).length / all.length : 0;
  };
  return matches.map((match, i) => {
    const hasNumber = match.catalogueNumber !== '' && wanted.has(bare(match.catalogueNumber));
    const title = share(match.title), artist = share(match.artist);
    // An album named after its artist would otherwise beat the one whose title is there as well.
    const explained = new Set([...plainWords(match.title), ...plainWords(match.artist)].filter((word) => seen.has(word))).size;
    return { match, i, score: (hasNumber ? 2 : 0) + title + artist + explained / 2, isLikely: hasNumber || artist > 0.6 || (title === 1 && plainWords(match.title).length > 1) };
  }).filter(({ isLikely }) => isLikely).sort((a, b) => b.score - a.score || a.i - b.i).map(({ match }) => match);
}

/** One entry for each album, in order, with the versions that matched. */
export function groupByAlbum(matches) {
  const albums = new Map();
  for (const match of matches) {
    const key = match.groupID ?? match.id;
    if (!albums.has(key)) albums.set(key, { albumID: match.groupID, title: match.title, artist: match.artist, versions: [] });
    albums.get(key).versions.push(match);
  }
  return [...albums.values()];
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

/** Editions add words to a title, and the sleeve is nearly always the same. */
const EDITION = /\s*(?:[([][^()[\]]*\b(?:remaster(?:ed)?|deluxe|edition|anniversary|reissue|expanded|version|mono|stereo|lp|vinyl|bonus)\b[^()[\]]*[)\]]|\s-\s+(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?)\s*$/i;

export function albumName(title) {
  let name = String(title);
  while (EDITION.test(name) && name.replace(EDITION, '')) name = name.replace(EDITION, '');
  return name;
}

/** Without the marks Discogs adds to tell acts of the same name apart. */
export const actName = (artist) => String(artist).replace(/\*|\s\(\d+\)/g, '').trim();

/** For comparing names that are written differently in different places: "&" and "and", with and without "The". */
function loosely(text) {
  const words = plainWords(text.replace(/&/g, ' and '));
  const telling = words.filter((word) => word !== 'the' && word !== 'and');
  // Names made of symbols, such as "÷", have no words to compare.
  return (telling.length ? telling : words).join('') || text.trim().toLowerCase();
}

/** Whether a MusicBrainz album is the one a record names. */
export function isSameAlbum({ artist, title }, found) {
  if (loosely(albumName(title)) !== loosely(albumName(found.title))) return false;
  const names = [creditName(found), ...(found['artist-credit'] ?? []).flatMap((credit) => [credit.name, credit.artist?.name])];
  return names.some((name) => name && loosely(name) === loosely(actName(artist)));
}

/** Albums of this name by this act, in any format, as their IDs, the likeliest first. */
export async function lookUpAlbums({ artist, title, format = '' }, options) {
  // Only the first name is asked for, as the words between several are written many ways.
  const [first] = actName(artist).split(/\s*(?:,|&|\/|\sand\s|\swith\s|\sfeat\.?\s)\s*/i);
  const query = `releasegroup:${quote(albumName(title))} AND artist:${quote(first || actName(artist))}`;
  const found = await request(`${ALBUMS}?${new URLSearchParams({ query, fmt: 'json', limit: 25 })}`, options);
  const wanted = /7|single/i.test(format) ? 'Single' : 'Album';
  // Live albums and collections often share the name, so they come after.
  const rank = (each) => (each['secondary-types']?.length ? 2 : 0) + (each['primary-type'] === wanted ? 0 : 1);
  return (found['release-groups'] ?? []).filter((each) => isSameAlbum({ artist, title }, each))
    .sort((a, b) => rank(a) - rank(b)).map((each) => each.id);
}

/** The pressings of an album that have a picture of the front of the sleeve, in any format. */
export async function lookUpPressings(albumID, options) {
  const query = new URLSearchParams({ 'release-group': albumID, inc: 'media+labels', fmt: 'json', limit: 100 });
  const found = await request(`${RELEASES}?${query}`, options);
  return found.releases.filter((release) => release['cover-art-archive']?.front)
    .map((release) => matchFrom({ ...release, 'release-group': { id: albumID } }));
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
    artist: creditName(release),
    year: /^\d{4}/.test(release.date ?? '') ? Number(release.date.slice(0, 4)) : null,
    place: release.country ? placeName(release.country) : '',
    label: known(info.find((i) => known(i.label?.name))?.label.name),
    catalogueNumber: known(info.find((i) => known(i['catalog-number']))?.['catalog-number']),
    barcode: release.barcode ?? '',
    format: formatName(media, release['release-group']?.['primary-type']),
    discs: media.filter((medium) => /vinyl/i.test(medium.format ?? '')).length,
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
export function detailsFrom({ id, groupID, title, artist, year, label, catalogueNumber, format, discs, barcode, detail }, scanned = '') {
  // Other notes are about the sleeve or the pressing.
  const vinyl = /\bvinyl\b|splatter|marbled|picture disc|translucent/i.test(detail) ? detail[0].toUpperCase() + detail.slice(1) : '';
  return {
    title, artist, year, label, catalogueNumber, format, barcode: barcode || scanned, vinyl, musicBrainzID: id, albumID: groupID,
    // Left alone when nothing says how many there are.
    ...(discs && { discs }),
  };
}

/** Best first. When a pressing has no picture, the album's usual cover is nearly always the same. */
export function coverAddresses({ id, groupID }, size) {
  return [...(id ? [`${COVERS}/release/${id}/front-${size}`] : []), ...(groupID ? [`${COVERS}/release-group/${groupID}/front-${size}`] : [])];
}

/** The same in full, and then smaller, as some older pictures were never made at the larger size. */
export const fullCovers = (match) => coverAddresses(match, 1200).flatMap((address) => [address, address.replace(/1200$/, '500')]);

/** The first picture there is at these addresses, as a file. Null if there's none, and throws if it couldn't be asked. */
export async function pictureAt(addresses, { signal, fetch = globalThis.fetch } = {}) {
  let failure = null;
  for (const address of addresses) {
    try {
      const response = await fetch(address, { signal: AbortSignal.any([AbortSignal.timeout(15_000), ...(signal ? [signal] : [])]) });
      if (response.ok) return await response.blob();
      if (response.status !== 404) failure = new Error('The picture couldn’t be fetched.');
    } catch (error) {
      if (signal?.aborted) throw error;
      failure = error;
    }
  }
  if (failure) throw failure;
  return null;
}

/** The cover as a file, or null if there isn't one to be had. */
export const downloadCover = (match) => pictureAt(fullCovers(match)).catch(() => null);
