// Track listings: what's on each side, from MusicBrainz or typed in.

/** "A1", "B" and "AA2" say which side they're on. "7" doesn't. */
export const sideOf = (number) => /^([A-Z]{1,2})\d*$/i.exec(number)?.[1].toUpperCase() ?? '';

/** The songs on a MusicBrainz release, and how many records it has. Any CD that comes with them is left out. */
export function tracksFrom(release) {
  const media = release.media ?? [];
  const vinyl = media.filter((medium) => /vinyl/i.test(medium.format ?? ''));
  const used = vinyl.length ? vinyl : media;
  const sides = used.map((medium) => new Set((medium.tracks ?? []).map((track) => sideOf(track.number ?? '')).filter(Boolean)));
  // Some releases letter each record from A again, so the second one's A is really C.
  const isRepeated = sides.some((here, i) => sides.slice(0, i).some((before) => [...here].some((side) => before.has(side))));
  const tracks = used.flatMap((medium, i) => (medium.tracks ?? []).map((track) => {
    let number = String(track.number ?? '');
    if (isRepeated) number = number.replace(/^[AB](?=\d*$)/i, (side) => String.fromCharCode(side.toUpperCase().charCodeAt(0) + 2 * i));
    return { number, title: String(track.title ?? ''), length: Number.isFinite(track.length) ? track.length : null, disc: i + 1 };
  })).filter((track) => track.title);
  return { tracks, discs: vinyl.length };
}

/** The songs under each side, or under each disc when the sides aren't known. */
export function bySide(tracks) {
  const isSided = tracks.every((track) => sideOf(track.number));
  const isSeveral = new Set(tracks.map((track) => track.disc)).size > 1;
  const groups = new Map();
  for (const track of tracks) {
    const name = isSided ? `Side ${sideOf(track.number)}` : isSeveral ? `Disc ${track.disc}` : '';
    groups.set(name, [...(groups.get(name) ?? []), track]);
  }
  return [...groups].map(([name, inIt]) => ({ name, tracks: inIt }));
}

/** How many records there must be for the sides listed, as C and D are on the second. */
export const discsFor = (tracks) => Math.max(1, ...tracks.map(({ number }) => {
  const side = sideOf(number);
  return side.length === 1 ? Math.ceil((side.charCodeAt(0) - 64) / 2) : 1;
}));

export function lengthText(milliseconds) {
  if (!milliseconds) return '';
  const seconds = Math.round(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** As typed in the edit form, a song to a line. */
export const tracksText = (tracks) => (tracks ?? []).map(({ number, title }) => (number ? `${number}. ${title}` : title)).join('\n');

/**
 * Reads lines such as "A1. Dreams" or "A1 Dreams", and "Side B" for the lines under it.
 * A line that was there `before` keeps its length.
 */
export function parseTracks(text, before) {
  const known = new Map((before ?? []).map((track) => [`${track.number}\n${track.title}`, track]));
  let side = '';
  return text.split('\n').map((line) => line.trim()).filter(Boolean).flatMap((line) => {
    const heading = /^side\s+([a-t])$/i.exec(line);
    if (heading) {
      side = heading[1].toUpperCase();
      return [];
    }
    // On its own, a letter or number needs a full stop or bracket, so "A Day in the Life" is left whole.
    const numbered = /^([a-t]{1,2}\d{1,2})[.):]?\s+(.+)$/i.exec(line) ?? /^([a-h]|aa|bb|\d{1,2})[.):]\s+(.+)$/i.exec(line);
    const number = numbered ? numbered[1].toUpperCase() : side;
    const title = numbered ? numbered[2].trim() : line;
    return [known.get(`${number}\n${title}`) ?? { number, title, length: null, disc: 1 }];
  });
}

/** A list read from a file, keeping only what's expected. Null if there isn't one. */
export function cleanTracks(raw) {
  if (!Array.isArray(raw)) return null;
  return raw.filter((track) => typeof track?.title === 'string' && track.title).map(({ number, title, length, disc }) => ({
    number: typeof number === 'string' ? number : '', title,
    length: Number.isFinite(length) ? length : null, disc: Number.isInteger(disc) && disc > 0 ? disc : 1,
  }));
}
