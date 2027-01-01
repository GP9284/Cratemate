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

/** Milliseconds for one turn. Seven inch singles go round at 45, and the rest at 33⅓. */
export const turnTime = (format) => (/(^|\D)7\s*["”″]/.test(format ?? '') ? 60_000 / 45 : 1800);

// A watch is when the needle went down, and when it was lifted if it's up.
export const startWatch = (now, from = 0) => ({ startedAt: now - from, heldAt: null });
export const elapsedOf = (watch, now) => Math.max(0, (watch.heldAt ?? now) - watch.startedAt);
export const holdWatch = (watch, now) => ({ ...watch, heldAt: watch.heldAt ?? now });
export const releaseWatch = (watch, now) => startWatch(now, elapsedOf(watch, now));
