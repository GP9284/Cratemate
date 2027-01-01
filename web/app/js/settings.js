// The choices kept in the browser rather than its database, which a backup takes along.

/** The Discogs token isn't one of them, as anyone with the file could use it. Nor is when this device last synced. */
const CHOICES = ['mode', 'sort', 'wallColumns', 'currency', 'hideValues', 'discogsFolders', 'discogsLeftOut', 'discogsAddNew', 'deck'];

const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
const numbers = (list) => (Array.isArray(list) ? list.filter(Number.isInteger) : []);

/** As they're stored, leaving out those never chosen. */
export const readSettings = (storage = localStorage) =>
  Object.fromEntries(CHOICES.map((key) => [key, storage.getItem(key)]).filter(([, value]) => value !== null));

/** Takes on the choices from a backup. What isn't in it stays as it is here. */
export function applySettings(settings, storage = localStorage) {
  for (const key of CHOICES) {
    const value = settings?.[key];
    if (typeof value !== 'string') continue;
    if (key === 'discogsLeftOut') {
      // What's been deleted here since is still left out.
      storage.setItem(key, JSON.stringify([...new Set([...numbers(parsed(storage.getItem(key))), ...numbers(parsed(value))])]));
    } else if (key === 'discogsFolders') {
      const found = parsed(value);
      if (typeof found?.username !== 'string') continue;
      storage.setItem(key, JSON.stringify({ username: found.username, isOn: found.isOn === true, skipped: numbers(found.skipped) }));
    } else {
      // Whatever reads these falls back to the usual if it doesn't know the value.
      storage.setItem(key, value);
    }
  }
}
