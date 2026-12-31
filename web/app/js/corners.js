// The four corners of a sleeve on a photo, as fractions of the photo's width and height
// from its top left. Always clockwise from the top left.

export const WHOLE = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

/** A square in the middle, covering `fraction` of the photo's shorter side. */
export function middleSquare(fraction, width, height) {
  const side = fraction * Math.min(width, height);
  const x = (1 - side / width) / 2, y = (1 - side / height) / 2;
  return [{ x, y }, { x: 1 - x, y }, { x: 1 - x, y: 1 - y }, { x, y: 1 - y }];
}

/** Each corner drawn `by` of the way to the middle, so a cut there leaves none of what's round the outside. */
export function inset(corners, by) {
  const middle = { x: corners.reduce((sum, c) => sum + c.x, 0) / 4, y: corners.reduce((sum, c) => sum + c.y, 0) / 4 };
  return corners.map(({ x, y }) => ({ x: x + (middle.x - x) * by, y: y + (middle.y - y) * by }));
}

/**
 * The square around a circle. `x` and `r` are fractions of the width, and `y` of the height. An oval, with `r2`
 * across and `r` along `angle`, gets the slanted box that flattens to a square with the disc round in it, and
 * the same way up.
 */
export function around({ x, y, r, r2 = r, angle = 0 }, width, height) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  // How far a step across, and a step down, on the disc go on the photo, in fractions of its width.
  const across = r * cos * cos + r2 * sin * sin, down = r * sin * sin + r2 * cos * cos, slant = (r - r2) * sin * cos;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ({
    x: x + u * across + v * slant, y: y + (u * slant + v * down) * width / height,
  }));
}

/** Positive on the inside of a side that runs clockwise. */
const sideOf = (point, from, to) => (to.x - from.x) * (point.y - from.y) - (to.y - from.y) * (point.x - from.x);

export function area(corners) {
  return Math.abs(corners.reduce((sum, from, i) => {
    const to = corners[(i + 1) % 4];
    return sum + from.x * to.y - to.x * from.y;
  }, 0)) / 2;
}

/** No corner is pushed in, and no two sides cross. Anything else can't be flattened. */
export function isUsable(corners) {
  return corners.every((from, i) => sideOf(corners[(i + 2) % 4], from, corners[(i + 1) % 4]) > 0)
    && area(corners) > 0.01;
}

export function contains(corners, point) {
  return corners.every((from, i) => sideOf(point, from, corners[(i + 1) % 4]) >= 0);
}

/** The width and height in pixels, taking each as the average of its two sides. */
export function sizeOf(corners, width, height) {
  const length = (a, b) => Math.hypot(
    (corners[a].x - corners[b].x) * width, (corners[a].y - corners[b].y) * height,
  );
  return { width: (length(0, 1) + length(3, 2)) / 2, height: (length(0, 3) + length(1, 2)) / 2 };
}

/**
 * What's inside the corners, seen head on. A sleeve is square, however it looked in the photo, unless
 * `keepShape`, for a gatefold or an insert. `photo` and the result are { data, width, height } with RGBA data.
 */
export function flatten(photo, corners, maxPixels, { keepShape = false } = {}) {
  const { width, height } = photo;
  const size = sizeOf(corners, width, height);
  const fit = keepShape ? Math.min(1, maxPixels / Math.max(size.width, size.height)) : 1;
  const side = Math.max(1, Math.min(maxPixels, Math.round((size.width + size.height) / 2)));
  const across = keepShape ? Math.max(1, Math.round(size.width * fit)) : side;
  const down = keepShape ? Math.max(1, Math.round(size.height * fit)) : side;

  // Works backwards: where in the photo each pixel of the square comes from.
  const [p0, p1, p2, p3] = corners.map((c) => ({ x: c.x * width, y: c.y * height }));
  const ax = p1.x - p2.x, bx = p3.x - p2.x, sx = p0.x - p1.x + p2.x - p3.x;
  const ay = p1.y - p2.y, by = p3.y - p2.y, sy = p0.y - p1.y + p2.y - p3.y;
  const det = ax * by - bx * ay;
  const g = (sx * by - bx * sy) / det, h = (ax * sy - sx * ay) / det;
  const xu = p1.x - p0.x + g * p1.x, xv = p3.x - p0.x + h * p3.x;
  const yu = p1.y - p0.y + g * p1.y, yv = p3.y - p0.y + h * p3.y;

  const from = photo.data, data = new Uint8ClampedArray(across * down * 4);
  for (let row = 0, out = 0; row < down; row++) {
    const v = (row + 0.5) / down;
    for (let column = 0; column < across; column++, out += 4) {
      const u = (column + 0.5) / across, w = g * u + h * v + 1;
      // Pixels are measured from their middles.
      const x = Math.min(width - 1, Math.max(0, (xu * u + xv * v + p0.x) / w - 0.5));
      const y = Math.min(height - 1, Math.max(0, (yu * u + yv * v + p0.y) / w - 0.5));
      const left = Math.min(width - 2, x | 0), top = Math.min(height - 2, y | 0);
      const fx = x - left, fy = y - top;
      const i = (top * width + left) * 4, below = i + width * 4;
      for (let c = 0; c < 3; c++) {
        data[out + c] = (from[i + c] * (1 - fx) + from[i + 4 + c] * fx) * (1 - fy)
          + (from[below + c] * (1 - fx) + from[below + 4 + c] * fx) * fy;
      }
      data[out + 3] = 255;
    }
  }
  return { data, width: across, height: down };
}
