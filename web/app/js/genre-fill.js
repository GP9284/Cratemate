// Looks up genres for the records that have none, one at a time, as the free database asks.

const AGAIN_AFTER = 30 * 24 * 60 * 60 * 1000;
const pause = (time) => new Promise((done) => { setTimeout(done, time); });

/** Whether a record has no genre and it's worth asking about. */
export const isDue = (record, tried, now = Date.now()) => !record.genres?.length
  && !(record.id in tried && now - tried[record.id] < AGAIN_AFTER);

/**
 * `lookUp(record)` gives { genres, styles } or null, and throws if the database can't be reached.
 * `save(record, found)` keeps them. `tried` is when each record last had nothing found for it, and is added to.
 * Returns how many records were given genres.
 */
export async function fillGenres({ records, lookUp, save, tried, wait = pause, now = Date.now() }) {
  let filled = 0, failures = 0;
  for (const record of records) {
    if (!isDue(record, tried, now)) continue;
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
