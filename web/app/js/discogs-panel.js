// What Discogs says about a record, on its screen.
import { discogsAccount, marketPrice } from './discogs.js';
import { h } from './ui.js';
import { GRADES, chosenCurrency, formatAmount } from './value.js';

/** Such as "3 for sale, from £18.00." */
export function priceText({ isSuggested, count: forSale, value, currency }, condition) {
  if (isSuggested) return `Suggested price for a ${GRADES[condition]} copy: ${formatAmount(value, currency)}.`;
  if (!forSale || !Number.isFinite(value)) return 'None for sale at the moment.';
  return `${forSale} for sale, from ${formatAmount(value, currency)}.`;
}

/** Null for a record that didn't come from Discogs. Prices are looked up afresh each time, and never saved. */
export function discogsPanel(record) {
  if (!record.discogsID) return null;
  const price = h('p', { role: 'status' });
  if (discogsAccount()) {
    price.textContent = 'Getting the price…';
    marketPrice(record, chosenCurrency()).then(
      (found) => { price.textContent = priceText(found, record.vinylCondition); },
      () => { price.textContent = 'The price couldn’t be loaded.'; });
  }
  return h('div', { class: 'on-discogs' },
    h('h3', {}, 'On Discogs'), price,
    h('a', { class: 'outline pill', href: `https://www.discogs.com/release/${record.discogsID}`, target: '_blank', rel: 'noopener noreferrer' }, 'View on Discogs'),
    h('p', {}, 'Data provided by Discogs.'));
}
