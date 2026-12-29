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
