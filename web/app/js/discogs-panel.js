// What Discogs says about a record, on its screen.
import { discogsAccount, findRelease, marketPrice } from './discogs.js';
import { isOnlyHere } from './records.js';
import { h } from './ui.js';
import { GRADES, areValuesHidden, chosenCurrency, discogsSearch, formatAmount } from './value.js';

/** Says what kind of figure it is. Prices are fetched as the record is opened, so each was checked just now. */
export function priceText({ isSuggested, count: forSale, value, currency }, condition) {
  if (isSuggested) return `Discogs suggests about ${formatAmount(value, currency)} for a ${GRADES[condition]} copy. An estimate, checked just now.`;
  if (!forSale || !Number.isFinite(value)) return 'None for sale when checked just now.';
  return `${forSale} for sale, from ${formatAmount(value, currency)}. Asking prices, checked just now.`;
}

/** What's been matched while the app is open, so each record is only searched for once. */
const matches = new Map();

async function releaseFor(record) {
  if (record.discogsID) return { id: record.discogsID };
  const { id, barcode, catalogueNumber, artist, title, year } = record;
  const key = JSON.stringify([id, barcode, catalogueNumber, artist, title, year]);
  if (!matches.has(key)) {
    matches.set(key, findRelease(record).catch((error) => {
      matches.delete(key);
      throw error;
    }));
  }
  return matches.get(key);
}

const releasePage = (id) => `https://www.discogs.com/release/${id}`;

/**
 * Prices are looked up afresh each time, and never saved. A record that didn't come from Discogs is matched
 * to a release there, and says which, as it may be another pressing.
 */
export function discogsPanel(record, { add } = {}) {
  const price = h('p', { role: 'status' }), match = h('p');
  const link = h('a', {
    class: 'outline pill', href: record.discogsID ? releasePage(record.discogsID) : discogsSearch(record), target: '_blank', rel: 'noopener noreferrer',
  }, 'View on Discogs');
  const isConnected = Boolean(discogsAccount()), isHidden = areValuesHidden();

  const copy = h('p', { role: 'status' });
  const addButton = h('button', { class: 'outline pill', onclick: async () => {
    addButton.disabled = true;
    copy.textContent = record.discogsID ? 'Adding…' : '';
    let problem = '';
    try {
      await add(record);
    } catch (error) {
      problem = `It wasn’t added. ${error.message}`;
    }
    addButton.disabled = false;
    noteCopy(problem);
    // Priced again, as the pressing is now known.
    if (record.discogsInstanceID) show().catch(() => {});
  } }, 'Add to my Discogs collection');
  /** Says whether it's in the collection there, and offers to add it if not. */
  function noteCopy(problem = '') {
    addButton.hidden = !(isConnected && add && isOnlyHere(record));
    copy.textContent = isConnected && record.discogsInstanceID ? 'It’s in your collection there.' : problem;
  }
  noteCopy();

  async function show() {
    const release = await releaseFor(record);
    if (!release) {
      price.textContent = 'No match found on Discogs.';
      return;
    }
    link.href = releasePage(release.id);
    match.textContent = release.about ? `Matched to ${release.about}. Check it’s your pressing.` : '';
    if (isHidden) return;
    const goesFor = await marketPrice({ discogsID: release.id, vinylCondition: record.vinylCondition }, chosenCurrency());
    price.textContent = priceText(goesFor, record.vinylCondition);
  }

  if (isConnected) {
    price.textContent = isHidden ? '' : 'Getting the price…';
    // Still matched when prices are hidden, so the link goes to the right page.
    show().catch(() => { price.textContent = isHidden ? '' : 'The price couldn’t be loaded.'; });
  } else if (!isHidden) {
    price.textContent = 'Connect Discogs under ⋯ to see what it goes for.';
  }
  return h('div', { class: 'on-discogs' }, h('h3', {}, 'On Discogs'), price, match, copy, addButton, link,
    isConnected && h('p', {}, 'Data provided by Discogs.'));
}
