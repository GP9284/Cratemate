// Barcode numbers. The same record can be read as 12 digits (UPC) or as 13 with a leading zero (EAN).

export const digitsOf = (text) => text.replace(/[\s-]/g, '');

/** A whole UPC or EAN number, with a last digit that adds up. */
export function isBarcode(text) {
  const digits = digitsOf(text);
  if (!/^(\d{8}|\d{12,13})$/.test(digits)) return false;
  const sum = [...digits].reverse().reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0;
}

export function isSameBarcode(one, other) {
  const plain = (text) => digitsOf(text ?? '').replace(/^0+/, '');
  return plain(one) !== '' && plain(one) === plain(other);
}

/** The ways the number could have been written down. */
export function barcodeForms(barcode) {
  const digits = digitsOf(barcode), bare = digits.replace(/^0+/, '');
  const forms = [digits, bare];
  for (const length of [12, 13]) if (bare.length <= length && digits.length >= 12) forms.push(bare.padStart(length, '0'));
  return [...new Set(forms)];
}
