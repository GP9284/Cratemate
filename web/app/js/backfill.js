// Looks up what records are missing, one at a time, as the free databases ask.

const AGAIN_AFTER = 30 * 24 * 60 * 60 * 1000;
const pause = (time) => new Promise((done) => { setTimeout(done, time); });

export const lacksGenre = (record) => !record.genres?.length;
/** One whose picture was taken off is left without. */
export const lacksCover = (record) => !record.coverID && !record.discogsCover && !record.isCoverRemoved;

/** Whether a record lacks something and it's worth asking about. */
export const isDue = (lacks, record, tried, now = Date.now()) => lacks(record)
  && !(record.id in tried && now - tried[record.id] < AGAIN_AFTER);

/**
 * `lookUp(record)` gives what was found or null, and throws if the database can't be reached.
 * `save(record, found)` keeps it. `tried` is when each record last had nothing found for it, and is added to.
 * Returns how many records were given something.
 */
export async function fill({ records, lacks, lookUp, save, tried, wait = pause, now = Date.now() }) {
  let filled = 0, failures = 0;
  for (const record of records) {
    if (!isDue(lacks, record, tried, now)) continue;
    try {
      const found = await lookUp(record);
      if (found) {
        await save(record, found);
        filled += 1;
      } else {
        tried[record.id] = now;
      }
      failures = 0;
    } catch {
      failures += 1;
      // Offline or turned away, so the rest are left for another time.
      if (failures === 3) break;
    }
    await wait(1100);
  }
  return filled;
}
