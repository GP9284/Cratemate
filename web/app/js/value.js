// What a record is worth, and the shape it's in.

/** The grades that record shops and Discogs use, best first. */
export const GRADES = {
  M: 'Mint', NM: 'Near Mint', 'VG+': 'Very Good Plus', VG: 'Very Good', 'G+': 'Good Plus', G: 'Good', F: 'Fair', P: 'Poor',
};

export const CURRENCIES = [
  'GBP', 'USD', 'EUR', 'AUD', 'CAD', 'NZD', 'JPY', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'ZAR', 'BRL', 'MXN', 'INR',
];

const PLACES = {
  GB: 'GBP', US: 'USD', AU: 'AUD', CA: 'CAD', NZ: 'NZD', JP: 'JPY', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK',
  PL: 'PLN', ZA: 'ZAR', BR: 'BRL', MX: 'MXN', IN: 'INR',
  ...Object.fromEntries('AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ').map((place) => [place, 'EUR'])),
};

/** A first guess from the device's language and region, until one is chosen. */
export function usualCurrency(locale) {
  try {
    return PLACES[new Intl.Locale(locale).maximize().region] ?? 'GBP';
  } catch {
    return 'GBP';
  }
}

export function chosenCurrency() {
  const saved = localStorage.getItem('currency');
  return CURRENCIES.includes(saved) ? saved : usualCurrency(navigator.language);
}

export const chooseCurrency = (code) => localStorage.setItem('currency', code);

/** For when others can see the screen. Values are only left out of sight, and nothing is deleted. */
export const areValuesHidden = () => localStorage.getItem('hideValues') === 'yes';
export const hideValues = (isHidden) => (isHidden ? localStorage.setItem('hideValues', 'yes') : localStorage.removeItem('hideValues'));

/** Such as "GBP, British Pound". */
export const currencyName = (code) => `${code}, ${new Intl.DisplayNames(undefined, { type: 'currency' }).of(code)}`;

/** A typed amount as a number. Null when nothing is typed, and NaN when it isn't an amount. */
export function parseAmount(text) {
  let amount = text.trim().replace(/^[£$€¥]/, '').replace(/\s/g, '');
  if (amount === '') return null;
  // "12,50" is twelve and a half, and "1,250" is over a thousand.
  if (/^\d+,\d{1,2}$/.test(amount)) amount = amount.replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(amount)) amount = amount.replaceAll(',', '');
  else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(amount)) amount = amount.replaceAll('.', '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) return NaN;
  const number = Number(amount);
  return number <= 10_000_000 ? number : NaN;
}

export const formatAmount = (value, currency, options) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency, ...options }).format(value);

/** Such as "Worth about £320, 3 not valued". Empty until a record has a value. */
export function totalText(records, first) {
  const sums = new Map();
  let unvalued = 0;
  for (const { value, valueCurrency } of records) {
    // Added in pennies, so they don't drift.
    if (Number.isFinite(value)) sums.set(valueCurrency, (sums.get(valueCurrency) ?? 0) + Math.round(value * 100));
    else unvalued += 1;
  }
  if (!sums.size) return '';
  // Each currency is added up apart, with the chosen one first.
  const total = [...sums].sort(([a], [b]) => (b === first) - (a === first) || a.localeCompare(b))
    .map(([currency, pennies]) => formatAmount(pennies / 100, currency, { trailingZeroDisplay: 'stripIfInteger' }))
    .join(' + ');
  return `Worth about ${total}${unvalued ? `, ${unvalued} not valued` : ''}`;
}

/** Such as "Vinyl NM, sleeve VG+". Empty when neither is graded. */
export function conditionText({ vinylCondition, sleeveCondition }) {
  const text = [vinylCondition && `vinyl ${vinylCondition}`, sleeveCondition && `sleeve ${sleeveCondition}`].filter(Boolean).join(', ');
  return text && text[0].toUpperCase() + text.slice(1);
}

/** A search on Discogs, where the middle price a pressing has sold for is listed under Statistics. */
export function discogsSearch({ barcode = '', artist = '', title = '', catalogueNumber = '' }) {
  const query = barcode.trim() || [artist, title, catalogueNumber].map((part) => part.trim()).filter(Boolean).join(' ');
  return `https://www.discogs.com/search/?${new URLSearchParams({ q: query, type: 'release' })}`;
}
