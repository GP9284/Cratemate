// The rules for records: what one holds, what can be saved, and how they're sorted.
import { SPEEDS } from './needle.js';
import { cleanDiscs } from './plays.js';
import { cleanTracks, discsFor, parseTracks, tracksText } from './tracks.js';
import { GRADES, parseAmount } from './value.js';

const TEXT_FIELDS = ['artist', 'title', 'label', 'catalogueNumber', 'format', 'barcode', 'vinyl', 'notes'];
const CONDITIONS = ['vinylCondition', 'sleeveCondition'];
/** What a Discogs collection says about a record, and so what a sync can bring up to date. */
export const SYNCED = [
  'title', 'artist', 'year', 'label', 'catalogueNumber', 'format', 'discs', 'vinyl', 'genres', 'styles', 'rating',
  'vinylCondition', 'sleeveCondition', 'notes',
];
const isPlain = (value) => value === null || ['string', 'number'].includes(typeof value)
  || Array.isArray(value) && value.every((each) => typeof each === 'string');

/** An empty year is fine. Anything else must be a four-digit year. */
export function isYearValid(year) {
  return year.trim() === '' || /^[1-9]\d{3}$/.test(year.trim());
}

export function canSave(draft) {
  return draft.artist.trim() !== '' && draft.title.trim() !== '' && isYearValid(draft.year)
    && !Number.isNaN(parseAmount(draft.value ?? ''));
}

/** The record with the typed details in it. Typing into a sample makes it the user's own. */
export function applyDraft(record, draft) {
  const result = { ...record, isSample: false };
  for (const field of TEXT_FIELDS) result[field] = draft[field].trim();
  result.year = draft.year.trim() === '' ? null : Number(draft.year);
  result.discs = cleanDiscs(draft.discs ?? record.discs);
  // Only a listing that was typed over is replaced, so a looked-up one keeps its lengths.
  if (draft.tracks !== undefined && draft.tracks.trim() !== tracksText(record.tracks).trim()) {
    result.tracks = parseTracks(draft.tracks, record.tracks);
    result.tracksGuessed = false;
    result.discs = cleanDiscs(Math.max(result.discs, discsFor(result.tracks)));
  }
  for (const field of CONDITIONS) result[field] = draft[field] ?? '';
  // Only when typed over, so a genre is never split up just by saving.
  if (draft.genres !== undefined && draft.genres.trim() !== genresText(record.genres).trim()) result.genres = parseGenres(draft.genres);

  const value = parseAmount(draft.value ?? '');
  const currency = value === null ? null : draft.valueCurrency;
  // The date is for when the figure was looked up, so other changes leave it alone.
  const isNewValue = value !== (record.value ?? null) || currency !== (record.valueCurrency ?? null);
  Object.assign(result, { value, valueCurrency: currency });
  result.valueDate = !isNewValue ? record.valueDate ?? null : value === null ? null : Date.now();
  return result;
}

export const RATINGS = [1, 2, 3, 4, 5];
export const ratingName = (rating) => (rating ? `${rating} star${rating === 1 ? '' : 's'}` : 'Not rated');
export const minimumName = (rating) => (rating === 5 ? ratingName(5) : `${ratingName(rating)} and up`);

/** What narrows the library, apart from searching. Records with no rating are never as good as one star. */
export const NO_FILTER = Object.freeze({ crate: null, artist: null, genre: null, decade: null, format: null, rating: 0, isNeverPlayed: false });

/** The choices a crate can fill itself by, which are the filter's apart from the crate. Null if none is made. */
export function cleanRule(raw) {
  const rule = {
    artist: typeof raw?.artist === 'string' && raw.artist.trim() ? raw.artist.trim() : null,
    genre: typeof raw?.genre === 'string' && raw.genre ? raw.genre : null,
    decade: Number.isInteger(raw?.decade) ? raw.decade : null,
    format: typeof raw?.format === 'string' && raw.format ? raw.format : null,
    rating: RATINGS.includes(raw?.rating) ? raw.rating : 0,
    isNeverPlayed: raw?.isNeverPlayed === true,
  };
  return filterWords(rule) ? rule : null;
}

export const decadeOf = (year) => year - year % 10;
export const decadeName = (decade) => `${decade}s`;
/** A double album on "2 × LP" is still on LP. */
export const formatKind = (format = '') => format.replace(/^\d+\s*[x×]\s*/i, '').trim();
const isSameWord = (a, b) => a.toLowerCase() === b.toLowerCase();

/** A name compared as people write it: capitals, accents, punctuation and a leading "The" aside. */
const actKey = (name) => {
  const text = plainText(name).replace(/^the /, '');
  return withoutPunctuation(text).replace(/\s+/g, ' ').trim() || text.trim();
};
/** What joins several artists in one credit. */
const JOINS = /\s*(?:,|&|\/|\+|\s(?:and|with|feat\.?|featuring|ft\.?)\s)\s*/i;

/** Whether a record is by an artist, alone or with others, such as "Nick Cave" on "Nick Cave & The Bad Seeds". */
export function isBy(record, artist) {
  const wanted = actKey(artist);
  return wanted !== '' && [record.artist, ...record.artist.split(JOINS)].some((each) => actKey(each) === wanted);
}

/** The artist in the library that a name is, spelled as it is there, or null. */
export function artistNamed(records, name) {
  if (!records.some((record) => isBy(record, name))) return null;
  return filterChoices(records).artists.find((artist) => actKey(artist) === actKey(name)) ?? name.trim();
}

/** A record has to match every choice made. */
export function filterRecords(records, filter, totals = new Map()) {
  const { crate, artist, genre, decade, format, rating, isNeverPlayed } = { ...NO_FILTER, ...filter };
  if (!crate && !artist && !genre && decade === null && !format && !rating && !isNeverPlayed) return records;
  return records.filter((record) => (!crate || Boolean(record.crateIDs?.includes(crate)))
    && (!artist || isBy(record, artist))
    && (!genre || Boolean(record.genres?.some((each) => isSameWord(each, genre))))
    && (decade === null || record.year !== null && decadeOf(record.year) === decade)
    && (!format || isSameWord(formatKind(record.format), format))
    && (!rating || record.rating >= rating)
    && (!isNeverPlayed || !totals.has(record.id)));
}

/** What there is to choose from. */
export function filterChoices(records) {
  // One of each, however it's written, in order without "The".
  const artists = new Map(records.map((record) => record.artist.trim()).filter(Boolean).map((name) => [actKey(name), name]));
  return {
    artists: [...artists.values()].sort((a, b) => sortName(a).localeCompare(sortName(b))),
    genres: onceEach(records.flatMap((record) => record.genres ?? [])),
    decades: [...new Set(records.filter((record) => record.year).map((record) => decadeOf(record.year)))].sort((a, b) => a - b),
    formats: onceEach(records.map((record) => formatKind(record.format))),
    isRated: records.some((record) => record.rating),
  };
}

/** Leaves out blanks, and words that only differ by capitals. */
function onceEach(all) {
  const found = new Map();
  for (const word of all.map((each) => each.trim()).filter(Boolean)) {
    if (!found.has(word.toLowerCase())) found.set(word.toLowerCase(), word);
  }
  return [...found.values()].sort((a, b) => a.localeCompare(b));
}

/** The choices as words, such as "Jazz, 1970s". The crate is left out, as it's the screen's title. */
export function filterWords(filter) {
  const { artist, genre, decade, format, rating, isNeverPlayed } = { ...NO_FILTER, ...filter };
  return [artist, genre, decade !== null && decadeName(decade), format, rating && `rated ${minimumName(rating)}`, isNeverPlayed && 'never played']
    .filter(Boolean).join(', ');
}

export const genresText = (genres) => (genres ?? []).join(', ');

/** Typed genres, split at commas, apart from the one Discogs genre that has them. */
export function parseGenres(text) {
  const whole = 'Folk, World, & Country';
  const parts = text.replace(/folk,\s*world,?\s*(&|and)\s*country/gi, '\0').split(/[,\n]/);
  return onceEachInOrder(parts.map((part) => part.trim().replace('\0', whole)).filter(Boolean));
}

const onceEachInOrder = (words) => words.filter((word, i) => words.findIndex((other) => isSameWord(other, word)) === i);

export function newRecord() {
  return {
    id: crypto.randomUUID(), artist: '', title: '', year: null, label: '', catalogueNumber: '',
    format: '', discs: 1, tracks: null, tracksGuessed: false, barcode: '', vinyl: '', notes: '', dateAdded: Date.now(),
    vinylCondition: '', sleeveCondition: '', value: null, valueCurrency: null, valueDate: null, rating: null, rpm: null,
    musicBrainzID: null, albumID: null, coverID: null, coverColor: null, isCoverRemoved: false, discogsCover: null, backID: null, insideIDs: [], vinylID: null, sideIDs: {}, isSample: false,
    genres: [], styles: [], crateIDs: [], country: '', discogsID: null, discogsInstanceID: null, discogsFolder: null, fromDiscogs: false,
  };
}

/** The sides of the vinyl that can have a photo besides side A, which is `vinylID`. */
const LATER_SIDE = /^[B-T]$/;

/** The photos of the vinyl, in the order of its sides. */
export function vinylPhotos({ vinylID, sideIDs = {} }) {
  return [['A', vinylID], ...Object.entries(sideIDs).sort(([a], [b]) => a.localeCompare(b))]
    .filter(([, id]) => id).map(([side, id]) => ({ side, id }));
}

/** The photos of a record in the order they're looked through, each with its side and name. */
/** One that isn't in the collection on Discogs, as far as CrateMate knows. */
export const isOnlyHere = (record) => !record.discogsInstanceID && !record.isSample;
/** One added here that's still to be added there. */
export const isWaitingForDiscogs = (record) => record.discogsPending === true && isOnlyHere(record);

/** Whether an address is of a picture on Discogs' image server. */
export const isDiscogsPicture = (address) => typeof address === 'string' && address.startsWith('https://i.discogs.com/');

/**
 * The address of the Discogs picture a record shows, or ''. Discogs lets it be shown but not downloaded, so
 * it isn't kept here, and a picture that is kept here comes before it.
 */
export const shownDiscogsCover = (record) => (!record.coverID && !record.isCoverRemoved && record.discogsCover) || '';

export function photoPages(record) {
  const { coverID, backID, insideIDs = [] } = record, vinyl = vinylPhotos(record);
  // One photo of one side is just the vinyl.
  const isOnlyOne = vinyl.length === 1 && vinyl[0].side === 'A';
  return [
    coverID && { id: coverID, side: 'front', title: 'Front' },
    // One that's only linked to has its address in place of an ID.
    shownDiscogsCover(record) && { id: record.discogsCover, address: record.discogsCover, side: 'front', title: 'Front' },
    backID && { id: backID, side: 'back', title: 'Back' },
    ...insideIDs.map((id, i) => ({ id, side: 'inside', title: insideIDs.length > 1 ? `Inside, ${i + 1} of ${insideIDs.length}` : 'Inside' })),
    ...vinyl.map(({ side, id }) => ({ id, side: 'vinyl', title: isOnlyOne ? 'Vinyl' : `Side ${side}` })),
  ].filter(Boolean);
}

/** A record read from a file, keeping only what's expected. Null if it isn't a record. */
export function cleanRecord(raw) {
  if (typeof raw !== 'object' || raw === null || typeof raw.id !== 'string' || raw.id === '') return null;
  const record = { ...newRecord(), id: raw.id, isSample: raw.isSample === true };
  for (const field of TEXT_FIELDS) if (typeof raw[field] === 'string') record[field] = raw[field].trim();
  if (!record.artist || !record.title) return null;
  if (isYearValid(String(raw.year ?? ''))) record.year = raw.year ? Number(raw.year) : null;
  if (Number.isFinite(raw.dateAdded)) record.dateAdded = raw.dateAdded;
  for (const field of CONDITIONS) if (Object.hasOwn(GRADES, raw[field])) record[field] = raw[field];
  if (Number.isFinite(raw.value) && raw.value >= 0 && /^[A-Z]{3}$/.test(raw.valueCurrency)) {
    Object.assign(record, { value: raw.value, valueCurrency: raw.valueCurrency });
    if (Number.isFinite(raw.valueDate)) record.valueDate = raw.valueDate;
  }
  if (RATINGS.includes(raw.rating)) record.rating = raw.rating;
  if (SPEEDS.includes(raw.rpm)) record.rpm = raw.rpm;
  record.discs = cleanDiscs(raw.discs);
  record.tracks = cleanTracks(raw.tracks);
  record.tracksGuessed = raw.tracksGuessed === true;
  for (const id of ['musicBrainzID', 'albumID', 'coverID', 'backID', 'vinylID']) if (typeof raw[id] === 'string') record[id] = raw[id];
  if (Array.isArray(raw.insideIDs)) record.insideIDs = raw.insideIDs.filter((id) => typeof id === 'string' && id);
  record.sideIDs = Object.fromEntries(Object.entries(raw.sideIDs ?? {}).filter(([side, id]) => LATER_SIDE.test(side) && typeof id === 'string' && id));
  for (const list of ['genres', 'styles', 'crateIDs']) if (Array.isArray(raw[list])) record[list] = raw[list].filter((each) => typeof each === 'string');
  if (typeof raw.country === 'string') record.country = raw.country;
  for (const id of ['discogsID', 'discogsInstanceID', 'discogsFolder']) if (Number.isInteger(raw[id])) record[id] = raw[id];
  record.fromDiscogs = raw.fromDiscogs === true;
  if (raw.discogsPending === true) record.discogsPending = true;
  record.isCoverRemoved = raw.isCoverRemoved === true;
  if (raw.discogsCover === '' || isDiscogsPicture(raw.discogsCover)) record.discogsCover = raw.discogsCover;
  const saw = raw.discogsSaw;
  if (typeof saw === 'object' && saw !== null) {
    record.discogsSaw = Object.fromEntries(SYNCED.filter((field) => Object.hasOwn(saw, field) && isPlain(saw[field])).map((field) => [field, saw[field]]));
  }
  if (Number.isInteger(raw.coverColor)) record.coverColor = raw.coverColor & 0xffffff;
  return record;
}

export const SORTS = {
  color: 'Colour', newest: 'Newest', artist: 'Artist', title: 'Title', year: 'Year', rating: 'Rating',
  mostPlayed: 'Most played', recent: 'Recently played',
};

/** "The Beatles" is found under B. */
const sortName = (name) => name.replace(/^the /i, '');
const words = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const missing = (value) => (value === null ? Infinity : value);

export function sortRecords(records, sort, totals = new Map()) {
  // Records without a year, a cover, a rating or a play go last.
  const key = {
    color: (r) => missing(r.coverColor === null ? null : colorPosition(r.coverColor)),
    newest: (r) => -r.dateAdded,
    artist: (r) => sortName(r.artist),
    title: (r) => sortName(r.title),
    year: (r) => missing(r.year),
    // Best first.
    rating: (r) => (r.rating ? -r.rating : Infinity),
    mostPlayed: (r) => -(totals.get(r.id)?.count ?? 0),
    recent: (r) => -(totals.get(r.id)?.last ?? -Infinity),
  }[sort];
  const compare = (a, b) => (typeof a === 'string' ? words.compare(a, b) : a < b ? -1 : a > b ? 1 : 0);
  return records.map((record) => ({ record, key: key(record) }))
    .sort((a, b) => compare(a.key, b.key) || words.compare(a.record.title, b.record.title))
    .map(({ record }) => record);
}

const channels = (color) => [color >> 16 & 255, color >> 8 & 255, color & 255];
/** The sleeves in the icon, for records with no picture. The same record always gets the same one. */
const SLEEVES = [0xeb6d50, 0xf4b242, 0x469b96, 0xf7ecd3, 0x29445d];
export const plainColor = (record) => SLEEVES[[...record?.id ?? ''].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % SLEEVES.length];

export const cssColor = (color) => `rgb(${channels(color).join(' ')})`;

/** The most common colour in an image, for sorting and tinting. `data` is RGBA. */
export function mainColor(data) {
  // Similar colours are counted together, then the largest group is averaged.
  const groups = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] <= 200) continue;
    const key = Math.floor(data[i] / 43) * 36 + Math.floor(data[i + 1] / 43) * 6 + Math.floor(data[i + 2] / 43);
    const group = groups.get(key) ?? { key, count: 0, sum: [0, 0, 0] };
    group.count += 1;
    for (let c = 0; c < 3; c++) group.sum[c] += data[i + c];
    groups.set(key, group);
  }
  const main = [...groups.values()].sort((a, b) => b.count - a.count || b.key - a.key)[0];
  if (!main) return null;
  const [red, green, blue] = main.sum.map((sum) => Math.floor(sum / main.count));
  return red << 16 | green << 8 | blue;
}

/** Black or white, whichever is easier to read on this colour. */
export function inkOn(color) {
  const [red, green, blue] = channels(color).map((value) => {
    value /= 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? '#000' : '#fff';
}

/** Runs through the rainbow from red to pink, then greys from black to white. */
function colorPosition(color) {
  const [red, green, blue] = channels(color);
  const highest = Math.max(red, green, blue), range = highest - Math.min(red, green, blue);
  if (range < 40) return 1000 + highest;
  const sixth = highest === red ? (green - blue) / range
    : highest === green ? (blue - red) / range + 2 : (red - green) / range + 4;
  // Starting a little before pure red keeps all the reds together.
  return (sixth * 60 + 380) % 360;
}

/** Case, accents and the width of letters don't matter. */
const plainText = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const withoutPunctuation = (text) => text.replace(/[^\p{L}\p{N}\s]/gu, '');

/**
 * Finds records by artist, title, label, catalogue number, genre and what the vinyl looks like.
 * Each word can be anywhere, in any order, so "acdc" finds AC/DC and "debut bjork" finds Björk's Debut.
 */
export function searchRecords(records, search) {
  const wanted = plainText(search).split(/\s+/).filter(Boolean);
  if (!wanted.length) return records;
  return records.filter((record) => {
    const text = plainText([record.artist, record.title, record.label, record.catalogueNumber, record.vinyl ?? '',
      ...(record.genres ?? []), ...(record.styles ?? [])].join('\n'));
    const letters = withoutPunctuation(text);
    // Catalogue numbers are written with and without spaces.
    const number = withoutPunctuation(plainText(record.catalogueNumber)).replace(/\s/g, '');
    return wanted.every((word) => {
      if (text.includes(word)) return true;
      const bare = withoutPunctuation(word);
      return bare !== '' && (letters.includes(bare) || number.includes(bare));
    });
  });
}
