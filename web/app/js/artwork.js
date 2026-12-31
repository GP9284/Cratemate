// Finds pictures of the front of an album's sleeve, on Discogs and in the Cover Art Archive.
import { isBarcode, isSameBarcode } from './barcode.js';
import { DiscogsError, discogsAccount, findRelease, searchPictures } from './discogs.js';
import { coverAddresses, fullCovers, lookUp, lookUpAlbums, lookUpPressings, pictureAt } from './lookup.js';

const MOST_ALBUMS = 3, MOST_CHOICES = 24;
const pause = (time) => new Promise((done) => { setTimeout(done, time); });

/**
 * The best picture for a record, as a file. Tries the pressing it's known to be, then its barcode, then any
 * album of the same name. Null if there's none, and throws if it couldn't all be asked about.
 */
export async function findCover(record, options = {}) {
  const { wait = pause, signal } = options;
  const { musicBrainzID: id, albumID: groupID, barcode } = record;
  let missed = null;
  async function at(match) {
    try {
      return await pictureAt(fullCovers(match), options);
    } catch (error) {
      if (signal?.aborted) throw error;
      missed = error;
      return null;
    }
  }
  const asked = new Set([groupID]);
  let found = id || groupID ? await at({ id, groupID }) : null;
  if (!found && barcode && isBarcode(barcode)) {
    // MusicBrainz asks for no more than a request a second.
    await wait(1100);
    const [match] = await lookUp(barcode, options);
    if (match) {
      found = await at(match);
      asked.add(match.groupID);
    }
  }
  if (found) return found;
  await wait(1100);
  const albums = (await lookUpAlbums(record, options)).filter((album) => !asked.has(album));
  for (const album of albums.slice(0, MOST_ALBUMS)) {
    found = await at({ id: null, groupID: album });
    if (found) return found;
  }
  if (missed) throw missed;
  return null;
}

/**
 * Pictures to choose from, the likeliest first, as { thumb, addresses, about }: what to show, where to get it
 * in full, and which pressing it's from.
 */
export async function coverChoices(record, options = {}) {
  const { wait = pause } = options;
  const albums = record.albumID ? [record.albumID] : await lookUpAlbums(record, options);
  const choices = [];
  const add = (match, about) => choices.push({ thumb: coverAddresses(match, 250)[0], addresses: fullCovers(match), about });
  // How much a pressing is like the one in hand.
  const likeness = (each) => (each.id === record.musicBrainzID ? 16 : 0)
    + (record.barcode && isSameBarcode(each.barcode, record.barcode) ? 8 : 0)
    + (record.catalogueNumber && each.catalogueNumber.toLowerCase() === record.catalogueNumber.toLowerCase() ? 4 : 0)
    + (each.isVinyl ? 2 : 0) + (record.year && each.year === record.year ? 1 : 0);
  for (const album of albums.slice(0, MOST_ALBUMS)) {
    await wait(1100);
    const pressings = await lookUpPressings(album, options);
    if (!pressings.length) continue;
    add({ id: null, groupID: album }, 'The album’s usual picture');
    for (const each of pressings.sort((a, b) => likeness(b) - likeness(a))) {
      add({ id: each.id, groupID: null }, [each.year, each.place, each.format].filter(Boolean).join(', ') || 'Another pressing');
    }
    if (choices.length >= MOST_CHOICES) break;
  }
  return choices.slice(0, MOST_CHOICES);
}

/**
 * The best picture for a record: the address of Discogs' where that's to be had, or else a file from the
 * Cover Art Archive. Null if there's none.
 */
export async function artworkFor(record, options) {
  if (discogsAccount()) {
    try {
      const release = await findRelease(record, options);
      if (release?.picture) return release.picture;
    } catch (error) {
      if (!(error instanceof DiscogsError)) throw error;
    }
  }
  return findCover(record, options);
}

/**
 * Everything there is to choose from: the record's own Discogs picture, others Discogs has, then the
 * Cover Art Archive's. Discogs' are { address, thumb, about }.
 */
export async function artworkChoices(record, options) {
  const shop = new Map();
  if (record.discogsCover) shop.set(record.discogsCover, record.discogsInstanceID ? 'Your copy on Discogs' : 'From Discogs');
  try {
    for (const { address, about } of await searchPictures(record, options)) if (!shop.has(address)) shop.set(address, about);
  } catch (error) {
    if (!(error instanceof DiscogsError)) throw error;
  }
  const choices = [...shop].map(([address, about]) => ({ address, thumb: address, about }));
  try {
    return [...choices, ...await coverChoices(record, options)];
  } catch (error) {
    // Discogs' are still worth choosing from.
    if (choices.length) return choices;
    throw error;
  }
}
