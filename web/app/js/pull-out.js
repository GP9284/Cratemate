// Carries a cover from the library to the record screen and back, as if in your hands.

const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const finished = (animation) => animation.finished.catch(() => {});

/**
 * Where a record was pulled from. `lifts` is for the crate, where a sleeve has to come up out of the wood first.
 * All of it does nothing when the cover is no longer on the screen.
 */
export function pullFrom(cover, { lifts = false, crate = null } = {}) {
  const item = lifts ? cover.parentElement : null;
  /** Its shadow goes with it. */
  const held = item ?? cover;
  let lifted = null;
  const isThere = () => cover.isConnected && !isCalm();
  return {
    async lift() {
      if (!item || !isThere()) return;
      const up = `0 ${-0.3 * cover.offsetHeight}px`;
      lifted = item.animate(
        [{ translate: '0 0', rotate: '0deg' }, { translate: `0 ${0.02 * cover.offsetHeight}px`, rotate: '0deg', offset: 0.18 }, { translate: up, rotate: '-2.5deg' }],
        { duration: 380, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'forwards' },
      );
      await finished(lifted);
    },
    /** Grows the cover from where it was into its place on the record screen. */
    async take(big) {
      if (!isThere()) return;
      const from = keyframeBetween(cover, big);
      held.style.visibility = 'hidden';
      await finished(big.animate([
        { transform: from.transform, easing: 'cubic-bezier(0.25, 0.7, 0.3, 1)' },
        { transform: `translate(${from.x * 0.25}px, ${from.y * 0.25 - 14}px) scale(${1 + (from.scale - 1) * 0.25}) rotate(1.2deg)`, offset: 0.6, easing: 'ease-out' },
        { transform: 'none' },
      ], { duration: 460 }));
    },
    /** The other way. Afterwards, `release` drops it into the crate. */
    async putBack(big) {
      if (!isThere()) return;
      await finished(big.animate([{ transform: 'none' }, { transform: keyframeBetween(cover, big).transform }],
        { duration: 340, easing: 'cubic-bezier(0.4, 0, 0.3, 1)', fill: 'forwards' }));
    },
    release(isDropping) {
      held.style.visibility = '';
      const old = lifted;
      lifted = null;
      if (!old) return;
      if (isDropping && isThere()) {
        const { translate, rotate } = getComputedStyle(item);
        item.animate([
          { translate, rotate, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' }, { translate: '0 0', rotate: '0deg', offset: 0.6, easing: 'ease-out' },
          { translate: '0 -5px', rotate: '0.3deg', offset: 0.78, easing: 'ease-in' }, { translate: '0 0', rotate: '0deg' },
        ], { duration: 420 });
        // The crate takes the knock.
        crate?.animate([{ translate: '0 0' }, { translate: '0 3px' }, { translate: '0 0' }], { duration: 160, delay: 245 });
      }
      old.cancel();
    },
  };
}

function keyframeBetween(cover, big) {
  const from = cover.getBoundingClientRect(), to = big.getBoundingClientRect();
  // The middles are compared, as the cover may be tilted.
  const x = from.left + from.width / 2 - to.left - to.width / 2, y = from.top + from.height / 2 - to.top - to.height / 2;
  const scale = from.width / to.width;
  return { x, y, scale, transform: `translate(${x}px, ${y}px) scale(${scale})` };
}
