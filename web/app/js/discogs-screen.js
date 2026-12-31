// Connecting a Discogs account, bringing its collection in and keeping it up to date, and taking it out again.
import { importState, resetImport, settleGone, startImport, stopImport, watchImport } from './discogs-import.js';
import { isIn } from './crate-list.js';
import {
  bringBack, chooseAddingNew, chooseFolders, collectionCount, collectionFolders, collectionValue, connect, discogsAccount, folderChoice, forgetDiscogs,
  isAddingNew, lastSync,
} from './discogs.js';
import { isOnlyHere } from './records.js';
import { count, h, icon, openDialog } from './ui.js';
import { areValuesHidden } from './value.js';

const DEVELOPERS = 'https://www.discogs.com/settings/developers';
const outside = { target: '_blank', rel: 'noopener noreferrer' };

/**
 * `library` is as `startImport` takes it, with `records()` for what's there now and `remove(records)`.
 * `addOnlyHere(records, closed)` offers to add records to the collection.
 */
export function openDiscogs({ library, addOnlyHere }) {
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
    const made = (await library.crates()).filter((crate) => crate.discogs?.made);
    if (!confirm(`Remove the ${count(gone.length, 'record')} imported from Discogs, with any pictures you added to them? `
      + `Records you added yourself stay, and so does your play history.${made.length ? ' Crates made from your folders go too, unless other records are in them.' : ''}`)) return false;
    stopImport();
    try {
      await library.remove(gone);
      const left = await library.all();
      await library.removeCrates(made.filter((crate) => !left.some((record) => isIn(record, crate.id))));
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
      h('p', {}, 'Connect your Discogs account to bring your collection into CrateMate, and to add new records to it. Nothing that’s on Discogs already is changed or removed.'),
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
      h('p', { class: 'note' }, 'A token lets an app into your Discogs account. CrateMate uses it to read your collection and add to it, and keeps the token on this device. You can revoke it on the same Discogs page at any time.'),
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
    const sync = () => startImport({ username, library, changed: library.changed });
    const folderCount = h('small', {});
    const folders = h('button', {
      class: 'tick', hidden: !folderChoice(username).isOn, 'aria-pressed': String(folderChoice(username).isOn),
      onclick: () => {
        const isOn = !folderChoice(username).isOn;
        chooseFolders(username, isOn);
        folders.setAttribute('aria-pressed', String(isOn));
      },
    }, h('span', {}, h('strong', {}, 'Make crates from my folders'), folderCount), icon('check'));
    const addsNew = h('button', {
      class: 'tick', 'aria-pressed': String(isAddingNew()),
      onclick: () => {
        const isOn = !isAddingNew();
        chooseAddingNew(isOn);
        addsNew.setAttribute('aria-pressed', String(isOn));
        library.changed();
      },
    }, h('span', {}, h('strong', {}, 'Add new records there too'), h('small', {}, 'Records you add in CrateMate go into your collection.')), icon('check'));
    const onlyHere = h('button', { class: 'wide outline', hidden: true, onclick: () => {
      addOnlyHere(library.records().filter(isOnlyHere), () => follow(importState()));
    } });
    const start = h('button', { class: 'wide chosen-button', onclick: sync });
    const when = h('p', { class: 'note' });
    const gone = h('div', { class: 'gone' });
    const back = h('button', { class: 'wide outline', hidden: true, onclick: () => {
      bringBack();
      sync();
    } }, 'Bring back the ones deleted here');

    async function loaded(ids) {
      return (await Promise.all(ids.map((id) => library.load(id)))).filter(Boolean);
    }

    /** Kept as records of their own, so that they aren't asked about again. */
    async function keep(ids) {
      try {
        for (const { discogsSaw, ...record } of await loaded(ids)) {
          // Taken out over there, so it isn't to be sent back.
          await library.save({ ...record, discogsInstanceID: null, discogsFolder: null, fromDiscogs: false, discogsPending: false }, []);
        }
        await library.changed();
        settleGone(ids);
      } catch {
        status.textContent = 'That couldn’t be saved. Try again.';
      }
    }

    async function drop(ids, name) {
      const what = ids.length === 1 ? `“${name}”? Its pictures are` : `these ${ids.length} records? Their pictures are`;
      if (!confirm(`Delete ${what} deleted too. Your play history stays. This can’t be undone.`)) return;
      try {
        await library.remove(await loaded(ids));
        settleGone(ids);
      } catch {
        status.textContent = 'They couldn’t be deleted. Try again.';
      }
    }

    let listed = null;
    /** Records that have left the collection. What happens to them is up to the user. */
    function listGone(records) {
      if (records === listed) return;
      listed = records;
      const ids = records.map((record) => record.id);
      gone.replaceChildren(...(records.length ? [
        h('h3', {}, 'No longer in your Discogs collection'),
        h('p', {}, 'They’re still here. Keep them or delete them.'),
        h('ul', {}, records.map(({ id, title, artist }) => h('li', {},
          h('span', {}, h('b', {}, title), artist),
          h('button', { class: 'outline pill', 'aria-label': `Keep ${title}`, onclick: () => keep([id]) }, 'Keep'),
          h('button', { class: 'outline pill danger', 'aria-label': `Delete ${title}`, onclick: () => drop([id], title) }, 'Delete')))),
        records.length > 1 ? h('div', { class: 'row' },
          h('button', { class: 'wide outline', onclick: () => keep(ids) }, 'Keep all'),
          h('button', { class: 'wide outline danger', onclick: () => drop(ids) }, 'Delete all')) : '',
      ] : []));
    }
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
      resetImport();
      forgetDiscogs();
      library.changed();
      askForToken(message);
    }

    function follow({ isRunning, message, gone: missing, leftOut }) {
      const at = lastSync(username);
      start.hidden = isRunning;
      start.textContent = at || library.records().some((record) => record.discogsInstanceID) ? 'Sync now' : 'Import my collection';
      when.textContent = at ? `Last synced ${new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.` : '';
      back.hidden = isRunning || !leftOut;
      listGone(isRunning ? [] : missing);
      stop.hidden = !isRunning;
      status.textContent = message;
      remove.update(isChoosing);
      tell();
      // Only once a sync has matched up what's in both.
      const here = at && !isRunning ? library.records().filter(isOnlyHere).length : 0;
      onlyHere.hidden = !here;
      onlyHere.textContent = here === 1 ? '1 record is only in CrateMate' : `${here} records are only in CrateMate`;
    }

    fill(
      h('p', {}, `Connected as ${username}.`),
      holds, folders, addsNew, start, when, stop, status, back, gone, onlyHere, worth,
      disconnect, leaving, remove,
    );
    follow(importState());
    unwatch = watchImport(follow);

    collectionCount(username).then((found) => {
      total = found;
      tell();
    }, () => {});
    // Offered only if there are folders to make crates from. Folder 0 is everything, and 1 is "Uncategorized".
    collectionFolders(username, { tries: 1 }).then((found) => {
      const own = found.filter((folder) => folder.id > 1).length;
      if (!own) return;
      folderCount.textContent = `You have ${count(own, 'folder')} there. Crates are filled when you sync.`;
      folders.hidden = false;
    }, () => {});
    // Fetched each time, as Discogs doesn't allow old prices to be shown.
    if (!areValuesHidden()) {
      collectionValue(username).then(({ minimum, median, maximum }) => {
        if (median) worth.textContent = `Discogs estimates your collection’s median value today at ${median}, between ${minimum} and ${maximum}.`;
      }, () => {});
    }
  }

  if (discogsAccount()) connected();
  else askForToken();
}
