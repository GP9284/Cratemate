// The motion of flicking through the crate, kept apart from drawing it.

/** How far to drag for each record. */
const PIXELS_PER_RECORD = 80;

export const clamp = (index, count) => Math.max(0, Math.min(count - 1, index));

export function dragged(from, pixels, count) {
  return clamp(from + pixels / PIXELS_PER_RECORD, count);
}

/** Where to settle once the thumb lifts. `speed` is in pixels per millisecond, so a faster flick goes further. */
export function landing(from, pixels, speed, count) {
  return Math.round(dragged(from, pixels + speed * 250, count));
}

/** Longer flicks take a little longer, so the covers can be seen going past. In milliseconds. */
export function glideTime(distance) {
  return Math.min(380 + Math.abs(distance) * 30, 1000);
}
