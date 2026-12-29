// A backup is a text file: a heading, then a line for each record with its photo inside.
import { cleanRecord } from './records.js';

export class BackupError extends Error {}

export function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;

/** `loadCover` gives { photo, thumb } for a record that has a cover. */
export async function makeBackup(records, loadCover) {
  const parts = [`${JSON.stringify({ app: 'CrateMate', version: 1, records: records.length })}\n`];
  for (const record of records) {
    const cover = record.coverID ? await loadCover(record.coverID) : null;
    const line = { record };
    if (cover) Object.assign(line, { photo: toBase64(cover.photo), thumb: toBase64(cover.thumb) });
    // Turned into a file piece by piece, so a big library isn't held as one long text.
    parts.push(new Blob([JSON.stringify(line), '\n']));
  }
  return new Blob(parts, { type: 'application/json' });
}

/** Calls `save(record, cover)` for each record. Returns how many there were, and how many were missing or damaged. */
export async function readBackup(file, save) {
  let heading = null, restored = 0;
  for await (const line of lines(file)) {
    if (!heading) {
      heading = parse(line);
      if (heading?.app !== 'CrateMate') throw new BackupError('That isn’t a CrateMate backup.');
      if (heading.version !== 1) throw new BackupError('That backup is from a newer version of CrateMate.');
      continue;
    }
    const raw = parse(line), record = cleanRecord(raw?.record);
    if (!record) continue;
    let cover = null;
    try {
      if (record.coverID && raw.photo && raw.thumb) {
        cover = { id: record.coverID, photo: fromBase64(raw.photo), thumb: fromBase64(raw.thumb) };
      }
    } catch {
      // The photo is damaged. The details are still worth having.
    }
    if (!cover) Object.assign(record, { coverID: null, coverColor: null });
    await save(record, cover);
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
