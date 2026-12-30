// Connecting a Discogs account, bringing its collection in, and taking it out again.
import { importState, startImport, stopImport, watchImport } from './discogs-import.js';
import { collectionCount, collectionValue, connect, discogsAccount, forgetDiscogs } from './discogs.js';
import { count, h, openDialog } from './ui.js';

const DEVELOPERS = 'https://www.discogs.com/settings/developers';
const outside = { target: '_blank', rel: 'noopener noreferrer' };

/**
 * `library` is as `startImport` takes it, with `records()` for what's there now and `remove(records)`.
 */
export function openDiscogs({ library }) {
  const body = h('div', { class: 'sheet-body' });
  let unwatch = () => {};
  const dialog = openDialog('sheet discogs', 'Discogs', [
    h('div', { class: 'sheet-head' }, h('h2', {}, 'Discogs'), h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Done')),
    body,
    // Discogs asks for these words wherever an app uses it.
    h('p', { class: 'note' }, h('a', { href: 'https://www.discogs.com', ...outside }, 'Data provided by Discogs.'),
      ' This application uses Discogs’ API but is not affiliated with, sponsored or endorsed by Discogs.',
      ' ‘Discogs’ is a trademark of Zink Media, LLC.'),
  ], { onClose: () => unwatch() });

  const imported = () => library.records().filter((record) => record.fromDiscogs);
  const fill = (...parts) => {
    unwatch();
    unwatch = () => {};
    body.replaceChildren(...parts.flat().filter(Boolean));
  };

  async function removeImported(status) {
    const gone = imported();
    if (!confirm(`Remove the ${count(gone.length, 'record')} imported from Discogs, with any pictures you added to them? `
      + 'Records you added yourself stay, and so does your play history.')) return false;
    stopImport();
    try {
      await library.remove(gone);
      return true;
    } catch {
      status.textContent = 'They couldn’t be removed. Try again.';
      return false;
    }
  }

  /** Hidden while there's nothing imported. `update()` brings it up to date. */
  function removeButton(status, then) {
    const button = h('button', { class: 'quiet danger', onclick: async () => {
      if (await removeImported(status)) then();
    } });
    button.update = (isCovered = false) => {
      button.textContent = `Remove the ${count(imported().length, 'record')} imported from Discogs`;
      button.hidden = isCovered || !imported().length;
    };
    button.update();
    return button;
  }

  function askForToken(message = '') {
    const status = h('p', { role: 'status' }, message);
    const input = h('input', {
      id: 'discogs-token', type: 'password', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false',
    });
    const button = h('button', { class: 'wide chosen-button', type: 'submit' }, 'Connect');
    fill(
      h('p', {}, 'Connect your Discogs account to bring your collection into CrateMate. Nothing on Discogs is changed.'),
      h('ol', { class: 'steps' },
        h('li', {}, 'Open ', h('a', { href: DEVELOPERS, ...outside }, 'your developer settings on Discogs'), ' and sign in.'),
        h('li', {}, 'Choose Generate new token.'),
        h('li', {}, 'Copy the token, and paste it here.')),
      h('form', { class: 'connect', novalidate: true, onsubmit: async (event) => {
        event.preventDefault();
        button.disabled = true;
        status.textContent = 'Connecting…';
        try {
          await connect(input.value);
          connected({ isNew: true });
        } catch (error) {
          status.textContent = error.message;
          button.disabled = false;
        }
      } }, h('div', { class: 'field' }, h('label', { for: 'discogs-token' }, 'Personal access token'), input), button),
      h('p', { class: 'note' }, 'A token lets an app into your Discogs account. CrateMate only reads from it, and keeps the token on this device. You can revoke it on the same Discogs page at any time.'),
      status,
      removeButton(status, () => askForToken('Removed.')),
    );
  }

  function connected({ isNew = false } = {}) {
    const { username } = discogsAccount();
    const status = h('p', { role: 'status' });
    const holds = h('p', {});
    const worth = h('p', {});
    const stop = h('button', { class: 'wide outline', onclick: stopImport }, 'Stop');
    const remove = removeButton(status, () => connected());
    let total = null, isChoosing = false;
    const tell = () => {
      if (total === null) return;
      holds.textContent = isNew && !imported().length
        ? `Import your collection? It has ${count(total, 'item')}. Only the vinyl comes in.`
        : `Your collection there has ${count(total, 'item')}.`;
    };
    const start = h('button', { class: 'wide chosen-button', onclick: () => startImport({ username, library, changed: library.changed }) });
    const leaving = h('div', { class: 'leaving-choice' });
    const disconnect = h('button', { class: 'wide outline', onclick: () => {
      if (!imported().length) return leave('Disconnected.');
      disconnect.hidden = true;
      // The choice below covers it.
      isChoosing = true;
      remove.update(isChoosing);
      leaving.replaceChildren(
        h('p', {}, `Keep the ${count(imported().length, 'record')} imported from Discogs?`),
        h('button', { class: 'wide outline', onclick: () => leave('Disconnected. Your records are still here.') }, 'Disconnect and keep them'),
        h('button', { class: 'wide outline danger', onclick: async () => {
          if (await removeImported(status)) leave('Disconnected, and the imported records removed.');
        } }, 'Disconnect and remove them'),
        h('button', { class: 'quiet', onclick: () => {
          disconnect.hidden = false;
          isChoosing = false;
          remove.update();
          leaving.replaceChildren();
        } }, 'Stay connected'));
    } }, 'Disconnect');

    function leave(message) {
      stopImport();
      forgetDiscogs();
      library.changed();
      askForToken(message);
    }

    function follow({ isRunning, message }) {
      start.hidden = isRunning;
      start.textContent = imported().length ? 'Import new records' : 'Import my collection';
      stop.hidden = !isRunning;
      status.textContent = message;
      remove.update(isChoosing);
      tell();
    }

    fill(
      h('p', {}, `Connected as ${username}.`),
      holds, start, stop, status, worth,
      disconnect, leaving, remove,
    );
    follow(importState());
    unwatch = watchImport(follow);

    collectionCount(username).then((found) => {
      total = found;
      tell();
    }, () => {});
    // Fetched each time, as Discogs doesn't allow old prices to be shown.
    collectionValue(username).then(({ minimum, median, maximum }) => {
      if (median) worth.textContent = `Discogs puts your collection’s median value at ${median}, between ${minimum} and ${maximum}.`;
    }, () => {});
  }

  if (discogsAccount()) connected();
  else askForToken();
}
