// The motion of flicking through records, kept apart from drawing it.

/** How far to drag for each record. Dragging left moves on, so that one is negative. */
export const DOWN = 80, LEFT = -75;

export const clamp = (index, count) => Math.max(0, Math.min(count - 1, index));

export function dragged(from, pixels, count, perRecord) {
  return clamp(from + pixels / perRecord, count);
}

/** Where to settle once the thumb lifts. `speed` is in pixels per millisecond, so a faster flick goes further. */
export function landing(from, pixels, speed, count, perRecord) {
  return Math.round(dragged(from, pixels + speed * 250, count, perRecord));
}

/** Longer flicks take a little longer, so the covers can be seen going past. In milliseconds. */
export function glideTime(distance) {
  return Math.min(380 + Math.abs(distance) * 30, 1000);
}

/** How many sleeves show behind the front one in the crate, and how many of those flipped past. */
export const CRATE_DEPTH = 6, CRATE_PILE = 3;
/** How far forward a flipped sleeve lies, in degrees. */
const LYING = 68;

/**
 * How a sleeve stands in the crate, hinged on its bottom edge. `distance` is 0 for the one in front, 1 for the
 * one behind it, and below 0 for one that's been flipped forward. `lean` is in degrees, and above 0 is away
 * from you. `rise` and `drop` move the hinge up and down, in steps and sleeve heights.
 */
export function cratePose(distance) {
  if (distance >= 0) {
    return {
      lean: 2 + Math.min(distance, 4) * 2, rise: distance, drop: 0, scale: 1 - distance * 0.035,
      shade: Math.min(0.5, distance * 0.09), opacity: clamp01((CRATE_DEPTH + 1 - distance) * 2),
    };
  }
  const past = -distance, turning = Math.min(past, 1), further = Math.max(past - 1, 0);
  return {
    // Slow to start and quicker as it falls, as a sleeve does once it's past upright.
    lean: 2 - (LYING + 2) * turning ** 1.3 - further * 4, rise: 0, drop: further * 0.035, scale: 1,
    shade: Math.min(0.45, turning * 0.18 + further * 0.12), opacity: clamp01(CRATE_PILE - past),
  };
}

const clamp01 = (value) => Math.max(0, Math.min(1, value));

