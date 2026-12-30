// A look back at one year of plays. Worked out from the plays and records each time, and never saved.
// Ties go to whatever was played most recently, then by name, so they come out the same every time.
import { count } from './ui.js';
import { dayOf } from './plays.js';

/** The fewest plays for "only ever one side" to mean something. */
export const PLAYS_FOR_ONE_SIDED = 3;

const words = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const byName = (a, b) => words.compare(a.title, b.title) || words.compare(a.artist, b.artist);

/** Years and days are as they are where the user is. */
export const yearOf = (time) => new Date(time).getFullYear();

/** The years with plays, newest first. */
export const yearsOf = (plays) => [...new Set(plays.map((play) => yearOf(play.date)))].sort((a, b) => b - a);

/** The year to tell people about, which is only done in December. */
export const offeredYear = (now = Date.now()) => (new Date(now).getMonth() === 11 ? yearOf(now) : null);

/** Each record played, most played first. One that's since been deleted keeps the names its plays have. */
function playedRecords(plays, records) {
  const byID = new Map(records.map((record) => [record.id, record]));
  const found = new Map();
  for (const play of plays) {
    let entry = found.get(play.recordID);
    if (!entry) {
      const record = byID.get(play.recordID) ?? null;
      const { title, artist } = record ?? play;
      entry = { id: play.recordID, record, title, artist, count: 0, last: 0, sides: new Map() };
      found.set(play.recordID, entry);
    }
    entry.count += 1;
    entry.last = Math.max(entry.last, play.date);
    for (const side of play.sides) entry.sides.set(side, (entry.sides.get(side) ?? 0) + 1);
  }
  return [...found.values()].sort((a, b) => b.count - a.count || b.last - a.last || byName(a, b)
    || (a.record?.dateAdded ?? 0) - (b.record?.dateAdded ?? 0));
}

/** The artist or genre with the most plays, if it had more than one. */
function top(played, names) {
  const found = new Map();
  // Most played first, so each name is spelled as on its most played record.
  for (const entry of played) {
    const seen = new Set();
    for (const name of names(entry).map((each) => each.trim())) {
      const key = name.toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const total = found.get(key) ?? { name, count: 0, last: 0, records: [] };
      total.count += entry.count;
      total.last = Math.max(total.last, entry.last);
      total.records.push(entry);
      found.set(key, total);
    }
  }
  const [first] = [...found.values()].sort((a, b) => b.count - a.count || b.last - a.last || words.compare(a.name, b.name));
  return first?.count > 1 ? first : null;
}

function topSide(played) {
  // `played` is already in order, which settles ties between records.
  let best = null;
  for (const entry of played) {
    for (const [side, times] of [...entry.sides].sort(([a], [b]) => a.localeCompare(b))) {
      if (times > (best?.count ?? 1)) best = { played: entry, side, count: times };
    }
  }
  return best;
}

function busiestMonth(plays) {
  const months = new Map();
  for (const { date } of plays) {
    const month = new Date(date).getMonth();
    months.set(month, (months.get(month) ?? 0) + 1);
  }
  const [[month, times]] = [...months].sort(([a, x], [b, y]) => y - x || b - a);
  return months.size > 1 && times > 1 ? { month, plays: times } : null;
}

/** The most days in a row with a play. The later of two equal runs wins. */
function longestRun(plays) {
  let best = null, first = '', last = '', days = 0;
  for (const day of [...new Set(plays.map((play) => dayOf(play.date)))].sort()) {
    // Counted in calendar days, as some are longer than others.
    const [year, month, date] = (last || day).split('-').map(Number);
    if (last && dayOf(new Date(year, month - 1, date + 1)) === day) days += 1;
    else [first, days] = [day, 1];
    last = day;
    if (days >= (best?.days ?? 0)) best = { days, first, last };
  }
  return best?.days > 1 ? best : null;
}

/** The cards for a year. Ones with too little to say are left out, and a year without plays has none. */
export function yearReview(year, plays, records) {
  const start = new Date(year, 0, 1).getTime(), end = new Date(year + 1, 0, 1).getTime();
  const isInYear = (time) => time >= start && time < end;
  const mine = plays.filter((play) => isInYear(play.date));
  if (!mine.length) return [];
  const played = playedRecords(mine, records);

  const cards = [{
    type: 'totals', plays: mine.length, sides: mine.reduce((sum, play) => sum + play.sides.length, 0),
    records: played.length, top: played.slice(0, 4),
  }];
  const add = (type, details) => { if (details) cards.push({ type, ...details }); };
  // With every record played once, there's no favourite to name.
  add('topRecord', played[0].count > 1 && { played: played[0] });
  add('topArtist', top(played, (entry) => [entry.artist]));
  add('topGenre', top(played, (entry) => entry.record?.genres ?? []));
  add('topSide', topSide(played));
  const oneSided = played.filter((entry) => entry.count >= PLAYS_FOR_ONE_SIDED && entry.sides.size === 1);
  add('oneSided', oneSided.length && {
    count: oneSided.length, sides: oneSided.slice(0, 4).map((entry) => ({ played: entry, side: [...entry.sides.keys()][0], count: entry.count })),
  });
  add('busiestMonth', busiestMonth(mine));
  add('streak', longestRun(mine));

  const added = records.filter((record) => isInYear(record.dateAdded));
  if (added.length) {
    const ids = new Set(added.map((record) => record.id));
    add('added', { count: added.length, top: played.filter((entry) => ids.has(entry.id)).slice(0, 3) });
  }
  const ids = new Set(played.map((entry) => entry.id));
  // A record that arrived after the year ended couldn't have been played in it.
  const unplayed = records.filter((record) => record.dateAdded < end && !ids.has(record.id));
  if (unplayed.length) {
    // The ones that have been waiting longest.
    const oldest = unplayed.sort((a, b) => a.dateAdded - b.dateAdded || byName(a, b)).slice(0, 6);
    add('unplayed', { count: unplayed.length, records: oldest.map((record) => ({ id: record.id, record, title: record.title, artist: record.artist })) });
  }
  return cards;
}

const dayAndMonth = (day) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
};

/** What's on a card, top to bottom, for drawing it and for reading it aloud. */
export function cardBlocks(card, year, isSoFar) {
  const heading = (text) => ({ kind: 'heading', text }), line = (text) => ({ kind: 'line', text }), big = (text) => ({ kind: 'big', text });
  const number = (value, unit) => ({ kind: 'number', value, unit });
  const cover = (played) => ({ kind: 'cover', played });
  const name = ({ title, artist }) => ({ kind: 'name', title, artist });
  const grid = (records, columns) => ({ kind: 'grid', records, columns });
  const row = (played, detail) => ({ kind: 'row', played, detail });
  const plays = (times) => count(times, 'play');
  switch (card.type) {
    case 'totals': return [
      heading(isSoFar ? `Your ${year} so far` : `Your ${year} in records`),
      number(card.plays, card.plays === 1 ? 'play' : 'plays'), number(card.sides, card.sides === 1 ? 'side' : 'sides'),
      number(card.records, card.records === 1 ? 'record' : 'different records'), grid(card.top, 4),
    ];
    case 'topRecord': return [heading('Most played record'), cover(card.played), name(card.played), line(plays(card.played.count))];
    case 'topArtist': return [heading('Most played artist'), big(card.name), line(plays(card.count)), grid(card.records.slice(0, 4), 2)];
    case 'topGenre': return [heading('Most played genre'), big(card.name), line(plays(card.count)), grid(card.records.slice(0, 4), 2)];
    case 'topSide': return [heading('Most played side'), cover(card.played), big(`Side ${card.side}`), name(card.played), line(plays(card.count))];
    case 'oneSided': return [
      heading('Never flipped'),
      line(card.count === 1 ? 'One record only got one side played.' : `${card.count} records only got one side played.`),
      ...card.sides.map((each) => row(each.played, `Side ${each.side}, ${plays(each.count)}`)),
    ];
    case 'busiestMonth': return [
      heading('Busiest month'), big(new Date(year, card.month, 1).toLocaleDateString(undefined, { month: 'long' })), line(plays(card.plays)),
    ];
    case 'streak': return [heading('Longest run'), number(card.days, 'days in a row'), line(`${dayAndMonth(card.first)} to ${dayAndMonth(card.last)}`)];
    case 'added': return [
      heading('New this year'), number(card.count, card.count === 1 ? 'record added' : 'records added'),
      line(card.top.length ? 'Played most' : card.count === 1 ? 'It hasn’t been played yet.' : 'None of them have been played yet.'),
      ...card.top.map((played) => row(played, plays(played.count))),
    ];
    case 'unplayed': return [
      heading(isSoFar ? 'Waiting for a spin' : 'Missed out'), number(card.count, card.count === 1 ? 'record' : 'records'),
      line(isSoFar ? 'Not played yet this year. Dig one out.' : 'Not played all year. Dig one out.'), grid(card.records, 3),
    ];
    default: return [];
  }
}

/** A card as sentences, for those who can't see it. */
export function cardText(blocks) {
  const named = ({ title, artist }) => `${title} by ${artist}`;
  return blocks.map((block) => {
    if (block.kind === 'number') return `${block.value} ${block.unit}`;
    if (block.kind === 'name') return named(block);
    if (block.kind === 'row') return `${named(block.played)}, ${block.detail}`;
    if (block.kind === 'grid') return block.records.map(named).join(', ');
    return block.text ?? '';
  }).filter(Boolean).map((text) => text.replace(/\.$/, '')).join('. ');
}
