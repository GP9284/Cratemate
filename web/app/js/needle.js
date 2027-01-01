// Where the needle has got to on a side, kept apart from drawing it.
import { sidesOf } from './plays.js';
import { sideOf } from './tracks.js';

/** How long a side is taken to be when its songs' lengths aren't known, in milliseconds. */
export const ABOUT_A_SIDE = 20 * 60_000;
/** The arm's angle in degrees: on its rest, over the first groove and over the last. */
export const ARM = { rest: 0, first: 19, last: 41 };

/** The record's sides, with any more that its track listing has. */
export const playingSides = (record) => [...new Set([...sidesOf(record),
  ...(record.tracks ?? []).map((track) => sideOf(track.number ?? '')).filter((side) => side.length === 1)])].sort();

export const sideTracks = (record, side) => (record.tracks ?? []).filter((track) => sideOf(track.number ?? '') === side);

/** When each song on a side starts and ends, in milliseconds. Null unless every length is known. */
export function timeline(tracks) {
  if (!tracks.length || tracks.some((track) => !track.length)) return null;
  let at = 0;
  return tracks.map((track) => ({ start: at, end: (at += track.length) }));
}

/** The song playing `elapsed` into a side, or -1 once they're all over. */
export const songAt = (times, elapsed) => times.findIndex(({ end }) => elapsed < end);

export const armAngle = (progress) => ARM.first + (ARM.last - ARM.first) * Math.min(1, Math.max(0, progress));

/** Milliseconds for one turn at each speed, in revolutions a minute, with 33⅓ as 33. */
const TURNS = { 33: 1800, 45: 60_000 / 45, 78: 60_000 / 78 };
export const SPEEDS = Object.keys(TURNS).map(Number);
/** As in "45 RPM" or "33 ⅓ RPM". */
const SPEED = /(?<!\d)(33|45|78)(?:\s*(?:⅓|1\/3|\.\d+))?\s*rpm/i;
/** Written 7-inch here, and 7" by Discogs. */
const SEVEN_INCH = /(?<!\d)7(?:\s*["”″]|[\s-]*in(?:ch)?\b)/i;

/** What the record likely plays at: the speed the format gives, or else 45 for a seven inch and 33⅓ for the rest. */
export const usualSpeed = (format) => Number(SPEED.exec(format ?? '')?.[1] ?? (SEVEN_INCH.test(format ?? '') ? 45 : 33));
export const turnTime = (speed) => TURNS[speed];

// A watch is when the needle went down, and when it was lifted if it's up.
export const startWatch = (now, from = 0) => ({ startedAt: now - from, heldAt: null });
export const elapsedOf = (watch, now) => Math.max(0, (watch.heldAt ?? now) - watch.startedAt);
export const holdWatch = (watch, now) => ({ ...watch, heldAt: watch.heldAt ?? now });
export const releaseWatch = (watch, now) => startWatch(now, elapsedOf(watch, now));
