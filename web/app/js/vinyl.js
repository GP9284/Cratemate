// What a disc looks like when there's no picture of it, worked out from its description.

const COLORS = {
  black: '#17171a', white: '#efece4', clear: '#dfe8ea99', transparent: '#dfe8ea99', red: '#b8202c', blue: '#2357a8', green: '#24804a',
  yellow: '#e8c22c', orange: '#e2701f', purple: '#6a3596', violet: '#6a3596', pink: '#e4769f', gold: '#c39a3c', silver: '#b5b9be',
  grey: '#7c8085', gray: '#7c8085', brown: '#6b4226', cream: '#efe3c4', turquoise: '#2ba6a4', teal: '#1f7f82', burgundy: '#701c2f',
  maroon: '#701c2f', coral: '#ec7560', bone: '#e8dfca', lavender: '#b39ddb', magenta: '#c4267e', amber: '#d98b1e', olive: '#77762f',
};

function colorsNamed(description) {
  const words = (description ?? '').toLowerCase()
    // The label in the middle isn't the vinyl.
    .replace(/[\p{L}/ -]*\blabels?\b/gu, '').match(/\p{L}+/gu) ?? [];
  return [...new Set(words.map((word) => COLORS[word.replace(/ish$/, '')]).filter(Boolean))];
}

/** Up to three colours, in the order they're mentioned. Most vinyl is black. */
export function colorsIn(description) {
  const found = colorsNamed(description).slice(0, 3);
  return found.length ? found : [COLORS.black];
}

/** Whether a description says what the vinyl looks like, and not only such things as how heavy it is. */
export const saysColor = (description) => colorsNamed(description).length > 0
  || /splatter|marbled|swirl|smoke|picture disc|translucent|colou?red/i.test(description ?? '');

/** The CSS background for a drawn disc. */
export function discBackground(description) {
  const [base, ...others] = colorsIn(description);
  const spots = others.flatMap((color, n) => Array.from({ length: 34 }, (_, i) => {
    // Scattered flecks, but the same every time.
    const turn = (i * 2.4 + n * 1.3) % (Math.PI * 2), far = 19 + (i * 17 + n * 9) % 31;
    const wide = 0.7 + (i * 7 + n) % 5 * 0.7, tall = 0.7 + (i * 5 + n) % 4 * 0.9;
    return `radial-gradient(${wide}% ${tall}% at ${50 + Math.cos(turn) * far}% ${50 + Math.sin(turn) * far}%, ${color} 85%, transparent)`;
  }));
  return [
    // Light catching the grooves.
    'conic-gradient(from 20deg, #fff0 0 8%, #fff4 13%, #fff0 19% 57%, #fff3 63%, #fff0 69%)',
    'repeating-radial-gradient(circle, #0000 0 1.1%, #0003 1.3% 1.5%)', ...spots, `linear-gradient(${base}, ${base})`,
  ].join(', ');
}

/** A web search for pictures of this record, to see what its vinyl should look like. */
export function pictureSearch({ artist = '', title = '', vinyl = '' }) {
  const words = [artist, title, vinyl].map((word) => word.trim()).filter(Boolean).join(' ');
  // "Red vinyl" already says so.
  const query = /\bvinyl\b/i.test(words) ? words : `${words} vinyl`;
  return `https://www.google.com/search?${new URLSearchParams({ tbm: 'isch', q: query })}`;
}
