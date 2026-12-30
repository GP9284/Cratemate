// Turns what Discogs says about a record into CrateMate's own words.
import { cleanDiscs } from './plays.js';
import { RATINGS, newRecord } from './records.js';
import { discsFor } from './tracks.js';
import { GRADES } from './value.js';

/** Discogs tells namesakes apart with a number, as in "Nirvana (2)". */
const plainName = (name) => String(name ?? '').replace(/\s\(\d+\)$/, '').trim();

/** As printed on the sleeve, with the words Discogs puts between several artists. */
export function artistName(artists = []) {
  return artists.map(({ name, anv, join }, i) => {
    const between = i === artists.length - 1 ? '' : !join || join === ',' ? ', ' : ` ${join} `;
    return plainName(anv || name) + between;
  }).join('');
}

/** Such as "Near Mint (NM or M-)". Anything that isn't a grade, such as "Generic", is left blank. */
export function gradeFrom(text) {
  const code = /\((M|NM|VG\+|VG|G\+|G|F|P)(?=[\s)])/.exec(text ?? '')?.[1];
  return code && Object.hasOwn(GRADES, code) ? code : '';
}

const vinylOf = (formats = []) => formats.filter((format) => format.name === 'Vinyl');
export const isVinyl = (item) => vinylOf(item.basic_information?.formats).length > 0;

function formatOf(formats) {
  const [first] = formats;
  if (!first) return '';
  const size = ['LP', '12"', '10"', '7"'].find((each) => first.descriptions?.includes(each)) ?? 'Vinyl';
  const count = formats.reduce((sum, format) => sum + (Number(format.qty) || 1), 0);
  const name = size.endsWith('"') ? `${size.slice(0, -1)}-inch` : size;
  return count > 1 ? `${count} × ${name}` : name;
}

/** Discogs's own fields for a collection: the two grades and the notes. */
const FIELDS = { vinylCondition: 1, sleeveCondition: 2, notes: 3 };

/** A collection entry, as the details of a record. */
export function recordFrom(item) {
  const about = item.basic_information ?? {};
  const vinyl = vinylOf(about.formats);
  const label = about.labels?.[0] ?? {};
  const field = (id) => item.notes?.find((note) => note.field_id === id)?.value?.trim() ?? '';
  const added = Date.parse(item.date_added);
  return {
    title: String(about.title ?? '').trim(),
    artist: artistName(about.artists),
    year: about.year >= 1000 ? about.year : null,
    label: plainName(label.name),
    catalogueNumber: label.catno && label.catno.toLowerCase() !== 'none' ? label.catno : '',
    format: formatOf(vinyl),
    discs: cleanDiscs(vinyl.reduce((sum, format) => sum + (Number(format.qty) || 1), 0)),
    // Such as the colour, which is written beside the format.
    vinyl: vinyl.map((format) => format.text?.trim()).filter(Boolean).join(', '),
    genres: [...(about.genres ?? [])],
    styles: [...(about.styles ?? [])],
    rating: RATINGS.includes(item.rating) ? item.rating : null,
    vinylCondition: gradeFrom(field(FIELDS.vinylCondition)),
    sleeveCondition: gradeFrom(field(FIELDS.sleeveCondition)),
    notes: field(FIELDS.notes),
    dateAdded: Number.isNaN(added) ? Date.now() : added,
    discogsID: about.id ?? item.id,
    discogsInstanceID: item.instance_id,
  };
}

/** "4:18" or "1:02:03", in milliseconds. */
function lengthOf(duration) {
  if (!/^(\d+:)?\d{1,3}:\d{2}$/.test(duration ?? '')) return null;
  return duration.split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0) * 1000;
}

/** What only the release's own page says: the songs, the barcode and where it was pressed. */
export function detailsFromRelease(release) {
  const tracks = (release.tracklist ?? [])
    // A medley's songs are listed inside it.
    .flatMap((entry) => (entry.type_ === 'index' && entry.sub_tracks?.length ? entry.sub_tracks : [entry]))
    // Headings and the like aren't songs.
    .filter((track) => (track.type_ ?? 'track') === 'track' && track.title)
    .map(({ position, title, duration }) => ({ number: String(position ?? ''), title, length: lengthOf(duration), disc: 1 }));
  const barcode = release.identifiers?.find((each) => each.type === 'Barcode')?.value ?? '';
  return {
    tracks: tracks.map((track) => ({ ...track, disc: discsFor([track]) })),
    barcode: barcode.replace(/[\s-]/g, ''),
    country: release.country ?? '',
  };
}

const plain = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/^the /, '').replace(/[^\p{L}\p{N}]+/gu, '')
  || text.toLowerCase();

/** Such as a record already added by hand, which shouldn't appear twice. */
const isSameRecord = (a, b) => plain(a.title) === plain(b.title) && plain(a.artist) === plain(b.artist)
  && (!a.catalogueNumber || !b.catalogueNumber || plain(a.catalogueNumber) === plain(b.catalogueNumber));

/** What Discogs can fill in on a record that's already here, without changing what's been typed. */
const FILLED = ['year', 'label', 'catalogueNumber', 'format', 'vinyl', 'notes', 'vinylCondition', 'sleeveCondition', 'rating', 'genres', 'styles'];
const isEmpty = (value) => value === null || value === undefined || value === '' || value.length === 0;

function linked(record, details) {
  const result = { ...record, discogsID: details.discogsID, discogsInstanceID: details.discogsInstanceID };
  for (const field of FILLED) if (isEmpty(result[field])) result[field] = details[field];
  return result;
}

/** Where a collection entry's picture is. Discogs sends a blank one when it has none. */
export function coverAddress(item) {
  const address = item.basic_information?.cover_image ?? '';
  return /^https:\/\/(?!.*spacer\.gif)/.test(address) ? address : '';
}

/**
 * What importing a collection would do to the library: which records are new, which are ones already here,
 * and how many are left alone. Each copy owned is its own record, and nothing comes in twice.
 */
export function planImport(items, records) {
  const have = new Set(records.map((record) => record.discogsInstanceID).filter(Boolean));
  const unclaimed = records.filter((record) => !record.discogsInstanceID && !record.isSample);
  const plan = { added: [], linked: [], already: 0, notVinyl: 0 };
  for (const item of items) {
    if (!isVinyl(item)) {
      plan.notVinyl += 1;
    } else if (have.has(item.instance_id)) {
      plan.already += 1;
    } else {
      have.add(item.instance_id);
      const details = recordFrom(item);
      const match = unclaimed.findIndex((record) => isSameRecord(record, details));
      if (match >= 0) {
        plan.linked.push(linked(unclaimed.splice(match, 1)[0], details));
      } else if (details.title && details.artist) {
        // The same name each time, so a record brought back again finds its plays.
        plan.added.push({ ...newRecord(), ...details, id: `discogs-${item.instance_id}`, fromDiscogs: true });
      }
    }
  }
  return plan;
}

/**
 * Which search result is most likely this record, as { id, about }. Null if none will do. A barcode is
 * trusted, but found by name the title must match. The catalogue number, then the year, settle which.
 */
export function bestRelease(results, record, { isByBarcode = false } = {}) {
  const fits = results.filter((result) => {
    // Written "Artist - Title", with a star or a number after some names.
    const [artist, ...rest] = String(result.title ?? '').split(' - ');
    const found = plain(plainName(artist.replace(/\*/g, ''))), wanted = plain(record.artist);
    return isByBarcode || plain(rest.join(' - ')) === plain(record.title) && (found.startsWith(wanted) || wanted.startsWith(found));
  });
  const score = (result) => (record.catalogueNumber && plain(result.catno ?? '') === plain(record.catalogueNumber) ? 2 : 0)
    + (record.year && Number(result.year) === record.year ? 1 : 0);
  const [best] = fits.map((result, i) => ({ result, i })).sort((a, b) => score(b.result) - score(a.result) || a.i - b.i);
  if (!best) return null;
  const { id, label, catno, year, country } = best.result;
  // Discogs writes "none" where there's no catalogue number.
  return { id, about: [plainName(label?.[0]), catno?.toLowerCase() !== 'none' && catno, year, country].filter(Boolean).join(', ') };
}
