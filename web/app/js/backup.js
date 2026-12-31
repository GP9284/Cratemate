// A backup is a text file: a heading, then a line for each record with its photos inside, one for each play and crate,
// and one for the settings.
import { cleanCrate } from './crate-list.js';
import { cleanPlay } from './plays.js';
import { cleanRecord } from './records.js';

export class BackupError extends Error {}

export function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;

/** The names each picture has in a backup's lines. */
const PICTURES = [
  { key: 'coverID', photo: 'photo', thumb: 'thumb' }, { key: 'backID', photo: 'backPhoto', thumb: 'backThumb' },
  { key: 'vinylID', photo: 'vinylPhoto', thumb: 'vinylThumb' },
];

/** The line that adds the settings to a backup. Older versions of the app pass over it. */
export const settingsLine = (settings) => `${JSON.stringify({ settings })}\n`;

/** `loadPicture(id)` gives { photo, thumb }, or null. */
export async function makeBackup(records, loadPicture, plays = [], crates = []) {
  const parts = [`${JSON.stringify({ app: 'CrateMate', version: 1, records: records.length })}\n`];
  for (const record of records) {
    const line = { record };
    for (const { key, photo, thumb } of PICTURES) {
      const picture = record[key] ? await loadPicture(record[key]) : null;
      if (picture) Object.assign(line, { [photo]: toBase64(picture.photo), [thumb]: toBase64(picture.thumb) });
    }
    // A list, in the same order as their IDs.
    if (record.insideIDs?.length) {
      line.inside = [];
      for (const id of record.insideIDs) {
        const picture = await loadPicture(id);
        line.inside.push(picture ? { photo: toBase64(picture.photo), thumb: toBase64(picture.thumb) } : null);
      }
    }
    // The vinyl's other sides, by their letters.
    for (const [side, id] of Object.entries(record.sideIDs ?? {})) {
      const picture = await loadPicture(id);
      if (picture) (line.sides ??= {})[side] = { photo: toBase64(picture.photo), thumb: toBase64(picture.thumb) };
    }
    // Turned into a file piece by piece, so a big library isn't held as one long text.
    parts.push(new Blob([JSON.stringify(line), '\n']));
  }
  // Older versions of the app pass over these lines.
  for (const play of plays) parts.push(`${JSON.stringify({ play })}\n`);
  for (const crate of crates) parts.push(`${JSON.stringify({ crate })}\n`);
  return new Blob(parts, { type: 'application/json' });
}

/**
 * Calls `save(record, pictures)` for each record, `savePlay(play)` for each play, `saveCrate(crate)` for each crate
 * and `saveSettings(settings)` if it has them. Returns how many records there were, and how many were missing or damaged.
 */
export async function readBackup(file, save, savePlay, saveCrate, saveSettings) {
  let heading = null, restored = 0;
  for await (const line of lines(file)) {
    if (!heading) {
      heading = parse(line);
      if (heading?.app !== 'CrateMate') throw new BackupError('That isn’t a CrateMate backup.');
      if (heading.version !== 1) throw new BackupError('That backup is from a newer version of CrateMate.');
      continue;
    }
    const raw = parse(line), play = cleanPlay(raw?.play);
    if (raw?.settings) {
      await saveSettings?.(raw.settings);
      continue;
    }
    if (play) {
      await savePlay?.(play);
      continue;
    }
    const crate = cleanCrate(raw?.crate);
    if (crate) {
      await saveCrate?.(crate);
      continue;
    }
    const record = cleanRecord(raw?.record);
    if (!record) continue;
    const pictures = [];
    for (const { key, photo, thumb } of PICTURES) {
      try {
        if (!record[key] || !raw[photo] || !raw[thumb]) throw new Error('No picture');
        pictures.push({ id: record[key], photo: fromBase64(raw[photo]), thumb: fromBase64(raw[thumb]) });
      } catch {
        // It's missing or damaged. The details are still worth having.
        record[key] = null;
        if (key === 'coverID') record.coverColor = null;
      }
    }
    record.insideIDs = record.insideIDs.filter((id, i) => {
      try {
        const { photo, thumb } = raw.inside[i];
        pictures.push({ id, photo: fromBase64(photo), thumb: fromBase64(thumb) });
        return true;
      } catch {
        return false;
      }
    });
    record.sideIDs = Object.fromEntries(Object.entries(record.sideIDs).filter(([side, id]) => {
      try {
        const { photo, thumb } = raw.sides[side];
        pictures.push({ id, photo: fromBase64(photo), thumb: fromBase64(thumb) });
        return true;
      } catch {
        return false;
      }
    }));
    await save(record, pictures);
    restored += 1;
  }
  if (!heading) throw new BackupError('That file is empty.');
  return { restored, missing: Math.max(0, heading.records - restored) };
}

function parse(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

async function* lines(file) {
  const reader = file.stream().getReader(), decoder = new TextDecoder();
  let pieces = [];
  for (;;) {
    const { done, value } = await reader.read();
    const text = done ? decoder.decode() : decoder.decode(value, { stream: true });
    const split = text.split('\n');
    pieces.push(split[0]);
    for (const next of split.slice(1)) {
      const line = pieces.join('');
      if (line.trim()) yield line;
      pieces = [next];
    }
    if (done) break;
  }
  const last = pieces.join('');
  if (last.trim()) yield last;
}
