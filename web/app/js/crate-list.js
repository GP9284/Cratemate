// The user's own crates: named groups of records. A crate either has records put in it by hand, and each
// of those keeps the IDs of the crates it's in, or it has a `rule` and fills itself with the records that match.
import { cleanRule, filterRecords } from './records.js';

/** A crate read from a file. Null if it isn't one. */
export function cleanCrate(raw) {
  if (typeof raw?.id !== 'string' || !raw.id || typeof raw.name !== 'string' || !raw.name.trim()) return null;
  const crate = { id: raw.id, name: raw.name.trim(), order: Number.isFinite(raw.order) ? raw.order : 0 };
  // The Discogs folder it follows, whose it is, what it was last called there, and whether a sync made the crate.
  const link = raw.discogs;
  if (typeof link?.user === 'string' && Number.isInteger(link.folder) && typeof link.name === 'string') {
    crate.discogs = { user: link.user, folder: link.folder, name: link.name, made: link.made === true };
  }
  const rule = cleanRule(raw.rule);
  if (rule) crate.rule = rule;
  return crate;
}

export const inOrder = (crates) => [...crates].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

/**
 * The crate a step along from `id`, `by` 1 or -1: all the records (null) come first, then each crate in order.
 * Undefined past either end.
 */
export function crateBeside(crates, id, by) {
  const ids = [null, ...inOrder(crates).map((crate) => crate.id)];
  return ids[ids.indexOf(id ?? null) + by];
}

/** It goes at the end of the list. */
export const newCrate = (name, crates, rule = null) => ({
  id: crypto.randomUUID(), name: name.trim(), order: Math.max(-1, ...crates.map((crate) => crate.order)) + 1,
  ...(rule && { rule }),
});

/** Every crate, numbered again, with one of them a place higher. */
export function movedUp(crates, id) {
  const ordered = inOrder(crates), at = ordered.findIndex((crate) => crate.id === id);
  if (at > 0) [ordered[at - 1], ordered[at]] = [ordered[at], ordered[at - 1]];
  return ordered.map((crate, order) => ({ ...crate, order }));
}

export const isIn = (record, crateID) => Boolean(record.crateIDs?.includes(crateID));

/** The records in a crate. `totals` says which have been played, for a rule that asks. */
export const recordsIn = (records, crate, totals) => (crate.rule
  ? filterRecords(records, crate.rule, totals) : records.filter((record) => isIn(record, crate.id)));

/** A record as it is once a crate is deleted. One that followed a Discogs folder into it can follow it back. */
export function outOfCrate(record, crate) {
  const result = { ...record, crateIDs: crateIDsWith(record, crate.id, false) };
  if (crate.discogs && record.discogsFolder === crate.discogs.folder) result.discogsFolder = null;
  return result;
}

/** The crates a record is in once it's put in or taken out of one. */
export function crateIDsWith(record, crateID, wanted) {
  const others = (record.crateIDs ?? []).filter((id) => id !== crateID);
  return wanted ? [...others, crateID] : others;
}
