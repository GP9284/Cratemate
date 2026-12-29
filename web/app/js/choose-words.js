// Picks what to search for from the words read on a photo.

/** On most sleeves, and in few titles. */
const COMMON = new Set(`the and of a an in on by for with from to is it this that side stereo mono records record recordings ltd inc made all rights
reserved produced producer production written music publishing lp rpm copyright unauthorised unauthorized copying public performance broadcasting
manufactured distributed trademark company vinyl album recorded engineer engineered arranged photography design printed no vol www com`.split(/\s+/));
const NUMBER = /\b[A-Z]{1,6}[ .-]?\d{2,6}(?:[ .-]\d{1,4})?\b/g;
const MOST = 8;

/** `words` are { text, confidence, height, line }, in reading order. */
export function chooseWords(words) {
  const sure = words.filter((word) => word.confidence >= 60);
  const numbers = [...new Set([...new Set(sure.map((word) => word.line))].flatMap((line) => line.match(NUMBER) ?? []))].slice(0, 3);
  const inNumbers = new Set(numbers.flatMap((number) => number.split(/[ .-]/)));
  const seen = new Set();
  const useful = sure.map((word) => ({ ...word, text: word.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') }))
    .filter(({ text }) => {
      const key = text.toLowerCase();
      if (!/\p{L}{2}|^\d{2,}$/u.test(text) || COMMON.has(key) || inNumbers.has(text) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  // The artist and title are nearly always the biggest words.
  const big = new Set([...useful].sort((a, b) => b.height - a.height).slice(0, MOST));
  return { words: useful.filter((word) => big.has(word)).map((word) => word.text), numbers };
}
