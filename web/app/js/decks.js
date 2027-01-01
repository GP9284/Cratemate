// The turntables to choose from, the last five each drawn after a real one, seen from above. No logos.
// All share one layout, so the needle lands in the same place: the platter's middle is at 43, 43, the arm turns
// about 89, 14 and points straight down at rest, with the stylus near 89, 69.

const platter = (r) => `<circle class="platter" cx="43" cy="43" r="${r}"/>`;
const ring = (name, r) => `<circle class="${name}" cx="43" cy="43" r="${r}"/>`;
const armBase = (r, name = 'metal') => `<circle class="${name}" cx="89" cy="14" r="${r}"/>`;
const rest = (x, y) => `<rect class="rest" x="${x}" y="${y}" width="5" height="3" rx="1"/>`;

/** The layout DJ decks share: start and stop by the corner, speeds beside it, and the pitch slider down the right. */
const DIRECT_DRIVE = platter(40.8) + ring('strobe', 40) + ring('strobe fine', 38.8)
  + armBase(7) + '<circle class="ring" cx="89" cy="14" r="4.6"/>' + rest(90.6, 44)
  + '<rect class="slot" x="96" y="38" width="1.4" height="38" rx="0.7"/><rect class="knob" x="94" y="55" width="5.4" height="4.4" rx="0.8"/>'
  + '<rect class="button" x="2" y="73.5" width="10.5" height="10" rx="1.2"/>'
  + '<rect class="button" x="14.5" y="79.5" width="4.6" height="3.6" rx="0.6"/><rect class="button" x="20.5" y="79.5" width="4.6" height="3.6" rx="0.6"/>'
  + '<circle class="metal" cx="6" cy="67" r="3.2"/><circle class="light" cx="6" cy="67" r="1.4"/>'
  + '<circle class="metal" cx="75" cy="80" r="2.4"/>';

/** Arms, pointing straight down. Each shadow is the same shape. */
const STRAIGHT = '<path class="tube" d="M89 9V62"/><rect class="weight" x="86" y="3" width="6" height="7" rx="1.5"/>'
  + '<path class="head" d="M87 61h4l.6 8.5h-5.2z"/>';
const S_SHAPED = '<path class="tube" d="M89 8V24C89 35 93.2 37 93.2 45S89 55 89 62"/><rect class="weight" x="85" y="1" width="8" height="9" rx="2"/>'
  + '<path class="head" d="M87.3 60h3.4l1.1 9.5h-5.6z"/><rect class="cart" x="87.4" y="65.5" width="3.2" height="5" rx="0.5"/>';
const TAPERED = '<path class="taper" d="M87.4 8h3.2L89.8 62h-1.6z"/><rect class="weight" x="85.8" y="2" width="6.4" height="8" rx="1.2"/>'
  + '<path class="head" d="M87.4 60.5h3.2l.8 9h-4.8z"/><rect class="cart" x="87.6" y="65.5" width="2.8" height="4.6" rx="0.5"/>';

export const DECKS = {
  crate: {
    name: 'Crate wood',
    base: platter(40.5) + ring('dots', 39.4) + armBase(6) + rest(86.5, 49)
      + '<circle class="metal" cx="84" cy="76" r="3.5"/><circle class="metal" cx="93" cy="76" r="3.5"/>',
    arm: STRAIGHT,
  },
  technics: { name: 'Technics SL-1200', base: DIRECT_DRIVE, arm: S_SHAPED },
  rega: {
    name: 'Rega Planar 3',
    // A glass platter with a felt mat, and nothing else on top but the arm.
    base: platter(40.8) + ring('mat', 38.9) + armBase(6.8, 'base') + armBase(3.8) + rest(86.5, 45),
    arm: TAPERED,
  },
  project: {
    name: 'Pro-Ject Debut Carbon EVO',
    // The small weight on a thread holds the arm out, against the pull towards the middle.
    base: platter(40.5) + ring('edge', 39.4) + armBase(6) + rest(86.5, 47)
      + '<path class="thread" d="M89 14L96.5 20V24"/><circle class="metal" cx="96.5" cy="26" r="2"/>',
    arm: `${STRAIGHT}<rect class="cart" x="87.4" y="65.5" width="3.2" height="5" rx="0.5"/>`,
  },
  audiotechnica: { name: 'Audio-Technica AT-LP120X', base: DIRECT_DRIVE, arm: S_SHAPED },
  fluance: {
    name: 'Fluance RT85',
    // A thick frosted acrylic platter, and a speed knob by the front corner.
    base: platter(41.4) + ring('edge', 39.6) + armBase(6.5) + rest(90.6, 44)
      + '<path class="lever" d="M94.5 24l3.5 9"/><circle class="metal" cx="9" cy="76" r="4.5"/><path class="tick" d="M9 76v-3.8"/>',
    arm: S_SHAPED,
  },
};

export const chosenDeck = (storage = localStorage) => (Object.hasOwn(DECKS, storage.getItem('deck')) ? storage.getItem('deck') : 'crate');
export const chooseDeck = (id, storage = localStorage) => storage.setItem('deck', id);

/** The two drawings for a deck: what lies under the record, and the arm that goes over it. */
export function deckDrawing(id) {
  const { base, arm } = DECKS[id];
  return {
    base: `<svg viewBox="0 0 100 86">${base}</svg>`,
    arm: `<svg viewBox="0 0 100 86"><g class="shadow"><g class="arm">${arm}</g></g>`
      + `<g class="lift"><g class="arm">${arm}<circle class="pivot" cx="89" cy="14" r="3"/></g></g></svg>`,
  };
}
