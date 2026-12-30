// The user's own crates: named groups of records. Each record keeps the IDs of the crates it's in.

/** A crate read from a file. Null if it isn't one. */
export function cleanCrate(raw) {
  if (typeof raw?.id !== 'string' || !raw.id || typeof raw.name !== 'string' || !raw.name.trim()) return null;
  return { id: raw.id, name: raw.name.trim(), order: Number.isFinite(raw.order) ? raw.order : 0 };
}

export const inOrder = (crates) => [...crates].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

/** It goes at the end of the list. */
export const newCrate = (name, crates) => ({
  id: crypto.randomUUID(), name: name.trim(), order: Math.max(-1, ...crates.map((crate) => crate.order)) + 1,
});

/** Every crate, numbered again, with one of them a place higher. */
export function movedUp(crates, id) {
  const ordered = inOrder(crates), at = ordered.findIndex((crate) => crate.id === id);
  if (at > 0) [ordered[at - 1], ordered[at]] = [ordered[at], ordered[at - 1]];
  return ordered.map((crate, order) => ({ ...crate, order }));
}

export const isIn = (record, crateID) => Boolean(record.crateIDs?.includes(crateID));

/** The crates a record is in once it's put in or taken out of one. */
export function crateIDsWith(record, crateID, wanted) {
  const others = (record.crateIDs ?? []).filter((id) => id !== crateID);
  return wanted ? [...others, crateID] : others;
}
