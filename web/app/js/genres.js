// Genres. The broad ones are those Discogs uses, so records from anywhere can be narrowed the same way.
// Finer ones, such as "soft rock", are kept as styles.

/** The ones to pick from. */
export const GENRES = [
  'Rock', 'Pop', 'Electronic', 'Funk / Soul', 'Hip Hop', 'Jazz', 'Folk, World, & Country',
  'Classical', 'Reggae', 'Blues', 'Latin', 'Stage & Screen',
];

/** Names that don't end in the word that says what they are. */
const NAMED = {
  'hip hop': 'Hip Hop', 'trip hop': 'Electronic', 'drum and bass': 'Electronic', 'rhythm and blues': 'Funk / Soul',
  'rock and roll': 'Rock', 'new wave': 'Rock', 'no wave': 'Rock', 'bossa nova': 'Latin', 'show tunes': 'Stage & Screen',
};

const FAMILIES = Object.fromEntries(Object.entries({
  Rock: 'rock punk metal grunge britpop shoegaze emo hardcore psychedelia krautrock rockabilly grindcore metalcore',
  Pop: 'pop schlager chanson',
  Electronic: 'electronic electronica electro techno house ambient trance dubstep idm downtempo breakbeat synthwave edm dance garage jungle industrial',
  'Funk / Soul': 'soul funk disco r&b motown gospel boogie',
  'Hip Hop': 'rap trap grime',
  Jazz: 'jazz bop bebop swing',
  'Folk, World, & Country': 'folk country bluegrass americana celtic world songwriter fado flamenco afrobeat highlife',
  Classical: 'classical baroque opera romantic symphony choral orchestral minimalism',
  Reggae: 'reggae ska dub dancehall rocksteady',
  Blues: 'blues',
  Latin: 'latin salsa samba tango cumbia mambo bolero merengue bachata reggaeton mpb',
  'Stage & Screen': 'soundtrack score musical',
}).flatMap(([genre, all]) => all.split(' ').map((word) => [word, genre])));

/**
 * The broad genre a finer one belongs to, or null. The last word counts most,
 * so "blues rock" is rock and "jazz rap" is hip hop.
 */
export function broadGenre(name) {
  const plain = name.toLowerCase().replace(/-/g, ' ').trim();
  const whole = GENRES.find((genre) => genre.toLowerCase() === plain);
  if (whole) return whole;
  const named = Object.keys(NAMED).find((key) => plain === key || plain.endsWith(` ${key}`));
  if (named) return NAMED[named];
  const found = plain.split(/\s+/).reverse().find((word) => Object.hasOwn(FAMILIES, word));
  return found ? FAMILIES[found] : null;
}

const titled = (name) => name.replace(/(^|[\s-])(\p{L})/gu, (all, before, letter) => before + letter.toUpperCase())
  .replace(/r&b/i, 'R&B');

/** How much of the leading genre's share another needs to be listed too. */
const ENOUGH = 0.3;

/**
 * Genres and styles from finer names and how many people gave each, as MusicBrainz has them.
 * Null if none of them can be placed.
 */
export function genresFrom(named = []) {
  const ordered = named.filter(({ count }) => count > 0).sort((a, b) => b.count - a.count);
  const totals = new Map();
  for (const { name, count } of ordered) {
    const genre = broadGenre(name);
    if (genre) totals.set(genre, (totals.get(genre) ?? 0) + count);
  }
  if (!totals.size) return null;
  const ranked = [...totals].sort((a, b) => b[1] - a[1]);
  const genres = ranked.filter(([, total]) => total >= ranked[0][1] * ENOUGH).slice(0, 3).map(([genre]) => genre);
  const broad = new Set(GENRES.map((genre) => genre.toLowerCase()));
  const styles = ordered.filter(({ name }) => broadGenre(name) && !broad.has(name.toLowerCase()))
    .slice(0, 4).map(({ name }) => titled(name));
  return { genres, styles };
}
