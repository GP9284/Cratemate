// Turns what Discogs says about a record into CrateMate's own words.
import { crateIDsWith, newCrate } from './crate-list.js';
import { cleanDiscs } from './plays.js';
import { actName, albumName } from './lookup.js';
import { RATINGS, SYNCED, newRecord, isDiscogsPicture } from './records.js';
import { discsFor } from './tracks.js';
import { GRADES } from './value.js';
import { saysColor } from './vinyl.js';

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
    // As the editor would leave them, so that saving a record doesn't look like changing its notes.
    notes: field(FIELDS.notes).replace(/\r\n?/g, '\n'),
    dateAdded: Number.isNaN(added) ? Date.now() : added,
    discogsID: about.id ?? item.id,
    discogsInstanceID: item.instance_id,
    discogsCover: coverAddress(item),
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

const isEmpty = (value) => value === null || value === undefined || value === '' || value.length === 0;
const isSame = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** What Discogs says now, kept so that a later sync can tell what's been changed here. */
const seen = (details, fields) => Object.fromEntries(fields.map((field) => [field, details[field]]));

/** A record already here, joined to its Discogs entry. Only its gaps are filled, and only those follow Discogs. */
function linked(record, details) {
  const result = { ...record, discogsID: details.discogsID, discogsInstanceID: details.discogsInstanceID, discogsCover: details.discogsCover };
  const gaps = SYNCED.filter((field) => isEmpty(record[field]));
  for (const field of gaps) result[field] = details[field];
  result.discogsSaw = seen(details, gaps);
  return result;
}

/**
 * The record with what's changed on Discogs. A field only changes if it still says what Discogs last said,
 * so nothing typed here is lost.
 */
export function syncRecord(record, details) {
  const result = { ...record, discogsID: details.discogsID, discogsInstanceID: details.discogsInstanceID, discogsCover: details.discogsCover };
  const before = record.discogsSaw;
  // For one imported before this was kept track of, only gaps are filled.
  const fields = before ? SYNCED.filter((field) => Object.hasOwn(before, field))
    : SYNCED.filter((field) => record.fromDiscogs || isEmpty(record[field]));
  for (const field of fields) {
    if (before ? isSame(record[field], before[field]) : isEmpty(record[field])) result[field] = details[field];
  }
  // A record never loses its name.
  for (const field of ['title', 'artist']) result[field] ||= record[field];
  result.discogsSaw = seen(details, fields);
  return result;
}

/** Whether there's anything different to see. */
export const isChanged = (before, after) => SYNCED.some((field) => !isSame(before[field], after[field]));

/** Where a collection entry's picture is, or ''. Discogs sends a blank one, from elsewhere, when it has none. */
export function coverAddress(item) {
  const address = item.basic_information?.cover_image;
  return isDiscogsPicture(address) && !address.includes('spacer.gif') ? address : '';
}

/**
 * What bringing in a collection would do to the library. Each copy owned is its own record, and nothing comes
 * in twice. `leftOut` holds the copies deleted here, which aren't brought back. `gone` are the records whose
 * copy is no longer in the collection, which is only true if `items` is all of it.
 */
export function planImport(items, records, leftOut = new Set()) {
  const present = new Set(items.map((item) => item.instance_id));
  const have = new Map(records.filter((record) => record.discogsInstanceID).map((record) => [record.discogsInstanceID, record]));
  const gone = records.filter((record) => record.discogsInstanceID && !present.has(record.discogsInstanceID));
  const unclaimed = records.filter((record) => !record.discogsInstanceID && !record.isSample);
  const plan = { added: [], linked: [], changed: [], already: 0, notVinyl: 0, leftOut: 0, gone };
  const done = new Set();
  for (const item of items) {
    if (done.has(item.instance_id)) continue;
    done.add(item.instance_id);
    if (!isVinyl(item)) {
      plan.notVinyl += 1;
      continue;
    }
    const details = recordFrom(item);
    if (have.has(item.instance_id)) {
      plan.already += 1;
      plan.changed.push({ record: have.get(item.instance_id), details });
      continue;
    }
    // Taken out of the collection and put back, a copy gets a new number.
    const returned = gone.findIndex((record) => record.discogsID === details.discogsID);
    if (returned >= 0) {
      plan.changed.push({ record: gone.splice(returned, 1)[0], details });
    } else if (leftOut.has(item.instance_id)) {
      plan.leftOut += 1;
    } else {
      const match = unclaimed.findIndex((record) => isSameRecord(record, details));
      if (match >= 0) {
        plan.linked.push(linked(unclaimed.splice(match, 1)[0], details));
      } else if (details.title && details.artist) {
        // The same name each time, so a record brought back again finds its plays.
        plan.added.push({
          ...newRecord(), ...details, id: `discogs-${item.instance_id}`, fromDiscogs: true, discogsSaw: seen(details, SYNCED),
        });
      }
    }
  }
  return plan;
}

/** Folder 0 is everything and folder 1 is "Uncategorized", so neither makes a crate. */
const isOwnFolder = (folder) => Number.isInteger(folder) && folder > 1;

/**
 * Crates that follow one account's Discogs folders. A record only moves when its folder there has changed, so
 * what's been rearranged here stays. `skipped` are the folders whose crates were deleted here. Returns the
 * `crates` to save, and `move(record)`, which gives the record as it should now be, or the same one.
 */
export function planFolders({ folders, items, records, crates, username, skipped = new Set() }) {
  const names = new Map(folders.map(({ id, name }) => [id, String(name ?? '').trim()]));
  const at = new Map(items.map((item) => [item.instance_id, item.folder_id]));
  const wantedFor = (record) => {
    const folder = at.get(record.discogsInstanceID);
    return isOwnFolder(folder) && !skipped.has(folder) && names.get(folder) ? folder : null;
  };

  const all = crates.map((crate) => ({ ...crate })), changed = new Set(), links = new Map();
  for (const crate of all) {
    const link = crate.discogs;
    if (link?.user !== username) continue;
    links.set(link.folder, crate);
    // Renamed on Discogs. A name given here is kept.
    const name = names.get(link.folder);
    if (name && name !== link.name) {
      if (crate.name === link.name) crate.name = name;
      crate.discogs = { ...link, name };
      changed.add(crate);
    }
  }
  for (const record of records) {
    const folder = at.has(record.discogsInstanceID) ? wantedFor(record) : null;
    if (folder === null || links.has(folder) || record.discogsFolder === folder) continue;
    const name = names.get(folder);
    // One already made here by that name is used.
    let crate = all.find((each) => !each.discogs && !each.rule && each.name.toLowerCase() === name.toLowerCase());
    const made = !crate;
    if (made) {
      crate = newCrate(name, all);
      all.push(crate);
    }
    crate.discogs = { user: username, folder, name, made };
    links.set(folder, crate);
    changed.add(crate);
  }

  function move(record) {
    // Not said which folder it's in, so it stays where it is.
    if (!Number.isInteger(at.get(record.discogsInstanceID))) return record;
    const folder = wantedFor(record), before = record.discogsFolder ?? null;
    if (folder === before) return record;
    const left = links.get(before), joined = links.get(folder);
    let crateIDs = record.crateIDs ?? [];
    if (left) crateIDs = crateIDsWith({ crateIDs }, left.id, false);
    if (joined) crateIDs = crateIDsWith({ crateIDs }, joined.id, true);
    return { ...record, crateIDs, discogsFolder: joined ? folder : null };
  }

  return { crates: [...changed], move };
}

/**
 * Which search result is most likely this record, as { id, about }. Null if none will do. A barcode is
 * trusted, but found by name the title must match. The catalogue number, then the year, settle which.
 */
export function bestRelease(results, record, { isByBarcode = false } = {}) {
  const title = (text) => plain(albumName(text));
  const fits = results.filter((result) => {
    // Written "Artist - Title", with a star or a number after some names.
    const [artist, ...rest] = String(result.title ?? '').split(' - ');
    const found = plain(actName(artist)), wanted = plain(actName(record.artist));
    return isByBarcode || title(rest.join(' - ')) === title(record.title) && (found.startsWith(wanted) || wanted.startsWith(found));
  });
  const score = (result) => (record.catalogueNumber && plain(result.catno ?? '') === plain(record.catalogueNumber) ? 2 : 0)
    + (record.year && Number(result.year) === record.year ? 1 : 0);
  const [best] = fits.map((result, i) => ({ result, i })).sort((a, b) => score(b.result) - score(a.result) || a.i - b.i);
  if (!best) return null;
  return { id: best.result.id, about: aboutRelease(best.result), picture: coverAddress({ basic_information: best.result }) };
}

/** Which pressing a search result is, such as "Warner Bros., BSK 3010, 1977, US". */
export function aboutRelease({ label, catno, year, country }) {
  // Discogs writes "none" where there's no catalogue number.
  return [plainName(label?.[0]), catno?.toLowerCase() !== 'none' && catno, year, country].filter(Boolean).join(', ');
}

/** A search result, as a pressing to choose from. */
export function pressingFrom(result) {
  // Written "Artist - Title", with a star or a number after some names.
  const [artist, ...title] = String(result.title ?? '').split(' - ');
  const words = (result.format ?? []).filter((word) => word !== 'Vinyl');
  // The colour is written beside the format, sometimes with other things, and may be among its words too.
  const beside = vinylOf(result.formats).map((format) => format.text?.trim()).filter(Boolean);
  const vinyl = (beside.length ? beside : words.filter(saysColor)).join(', ');
  const said = vinyl.split(', ');
  return {
    id: result.id,
    artist: actName(artist),
    title: title.join(' - ') || artist,
    year: Number(result.year) || null,
    country: result.country ?? '',
    label: plainName(result.label?.[0]),
    catalogueNumber: result.catno?.toLowerCase() === 'none' ? '' : result.catno ?? '',
    format: words.filter((word) => !said.includes(word)).join(', '),
    vinyl,
    picture: coverAddress({ basic_information: result }),
  };
}

/** A release's own page, as what to fill in for a new record of it. */
export function detailsForNew(release) {
  const { title, artist, year, label, catalogueNumber, format, discs, vinyl, genres, styles } = recordFrom({ id: release.id, basic_information: release });
  const { tracks, barcode, country } = detailsFromRelease(release);
  const front = release.images?.find((image) => image.type === 'primary') ?? release.images?.[0];
  return {
    title, artist, year, label, catalogueNumber, format, discs, vinyl, genres, styles, barcode, country,
    tracks: tracks.length ? tracks : null, discogsID: release.id, discogsCover: coverAddress({ basic_information: { cover_image: front?.uri } }),
  };
}
