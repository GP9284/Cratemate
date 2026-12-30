// The rules for plays. Each sitting is its own entry, and totals are counted from them, so history is never lost.

export const MOST_DISCS = 10;
const LAST_SIDE = String.fromCharCode(64 + MOST_DISCS * 2);

export const cleanDiscs = (discs) => Math.min(MOST_DISCS, Math.max(1, Math.trunc(Number(discs)) || 1));

/** A and B for one disc, up to D for two, and so on. */
export const sidesOf = (record) => Array.from({ length: cleanDiscs(record.discs) * 2 }, (_, i) => String.fromCharCode(65 + i));

/** Such as "Side A" or "Sides A and B". */
export const sidesName = (sides) => `${sides.length === 1 ? 'Side' : 'Sides'} ${new Intl.ListFormat('en-GB').format(sides)}`;

/** The title and artist are copied, so the history still reads well if the record is deleted. */
export function newPlay(record, sides, date = Date.now()) {
  return { id: crypto.randomUUID(), recordID: record.id, date, sides: [...sides].sort(), title: record.title, artist: record.artist };
}

/** A play read from a file, keeping only what's expected. Null if it isn't one. */
export function cleanPlay(raw) {
  const isName = (text) => typeof text === 'string' && text !== '';
  if (typeof raw !== 'object' || raw === null || !isName(raw.id) || !isName(raw.recordID) || !Number.isFinite(raw.date)) return null;
  const sides = Array.isArray(raw.sides) ? [...new Set(raw.sides.filter((s) => /^[A-Z]$/.test(s) && s <= LAST_SIDE))].sort() : [];
  if (!sides.length) return null;
  const { id, recordID, date } = raw;
  return { id, recordID, date, sides, title: String(raw.title ?? ''), artist: String(raw.artist ?? '') };
}

/** How often and how recently each record has been played, by its ID. */
export function playTotals(plays) {
  const totals = new Map();
  for (const { recordID, date } of plays) {
    const total = totals.get(recordID) ?? { count: 0, last: date };
    totals.set(recordID, { count: total.count + 1, last: Math.max(total.last, date) });
  }
  return totals;
}

/** Every side the record has, and any others that were played, with how often. */
export function sideCounts(plays, record) {
  const counts = new Map(sidesOf(record).map((side) => [side, 0]));
  for (const side of plays.flatMap((play) => play.sides)) counts.set(side, (counts.get(side) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([side, count]) => ({ side, count }));
}

/** The day where the user is, as a date field writes it. */
export function dayOf(time) {
  const date = new Date(time), two = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** `time` moved to another day, never into the future. */
export function onDay(day, time, now = Date.now()) {
  if (day === dayOf(time)) return time;
  const [year, month, date] = day.split('-').map(Number), moved = new Date(time);
  moved.setFullYear(year, month - 1, date);
  return Math.min(moved.getTime(), now);
}

export function dayName(time, now = Date.now()) {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (dayOf(time) === dayOf(now)) return 'today';
  if (dayOf(time) === dayOf(yesterday)) return 'yesterday';
  return `on ${new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/** Such as "Played 3 times, last yesterday". */
export function playSummary(plays, now) {
  const last = Math.max(...plays.map((play) => play.date));
  return `Played ${plays.length === 1 ? 'once' : `${plays.length} times`}, last ${dayName(last, now)}`;
}
