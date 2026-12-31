// Finds a square sleeve in a photo by looking for four long, straight edges.
import { area, contains, isUsable, sizeOf } from './corners.js';

const ANGLES = 180;
/** How many edges to consider in each direction. */
const LINES = 24;

/**
 * The corners of the sleeve, or null if its edges can't be made out.
 * `photo` is { data, width, height } with RGBA data, and works best at about 320 pixels.
 */
export function findSleeve(photo, { anyShape = false } = {}) {
  // A sleeve is near enough square. A gatefold, an insert or a page of liner notes can be up to three times as long.
  const narrowest = anyShape ? 0.3 : 0.65;
  const { width, height } = photo;
  const edges = findEdges(photo);
  const { across, down } = findLines(edges, width, height);
  const candidates = [];
  for (const [top, bottom] of pairs(across)) {
    for (const [left, right] of pairs(down)) {
      const points = [[top, left], [top, right], [bottom, right], [bottom, left]].map(([a, b]) => meet(a, b));
      if (points.some((p) => !p)) continue;
      const corners = inOrder(points, width, height);
      if (!isSleeveShaped(corners, width, height, narrowest)) continue;
      const support = [];
      // Most fail on the first side, which saves looking at the rest.
      for (let i = 0; i < 4 && (support.at(-1) ?? 1) > 0.45; i++) {
        support.push(supportFor(corners[i], corners[(i + 1) % 4], edges, width, height));
      }
      const weakest = Math.min(...support), average = support.reduce((a, b) => a + b) / 4;
      if (weakest <= 0.45 || average <= 0.62) continue;
      // A sleeve's edges stop at its corners. Floorboards and table edges carry on.
      const beyond = corners.reduce((sum, c, i) => sum + supportBeyond(c, corners[(i + 1) % 4], edges, width, height), 0) / 4;
      // And they reach all the way into them, which they don't when a floorboard is taken for a side.
      const ends = corners.reduce((sum, c, i) => sum + supportAtEnds(c, corners[(i + 1) % 4], edges, width, height), 0) / 4;
      candidates.push({ corners, score: (average + weakest) * 0.3 + ends * 0.4 - beyond * 0.5, area: area(corners) });
    }
  }
  if (!candidates.length) return null;
  // Artwork on the sleeve makes smaller rectangles, so the biggest of the clear ones wins.
  const best = Math.max(...candidates.map((c) => c.score));
  const chosen = candidates.filter((c) => c.score > best - 0.08)
    .reduce((a, b) => (b.area + b.score * 0.4 > a.area + a.score * 0.4 ? b : a));
  const refined = refine(chosen.corners, edges, width, height);
  const result = isSleeveShaped(refined, width, height, narrowest) ? refined : chosen.corners;
  return !anyShape || standsAlone(result, edges, photo) ? result : null;
}

/**
 * Whether a shape is something lying on a surface, rather than a box or a picture printed on a page that fills
 * the photo: every side divides two colours, and there's little going on around it.
 */
function standsAlone(corners, { strength }, { data, width, height }) {
  const middle = { x: corners.reduce((sum, c) => sum + c.x, 0) / 4, y: corners.reduce((sum, c) => sum + c.y, 0) / 4 };
  const grown = corners.map((c) => ({ x: c.x + (c.x - middle.x) * 0.06, y: c.y + (c.y - middle.y) * 0.06 }));
  let around = 0, edged = 0;
  for (let y = 3; y < height - 3; y++) {
    for (let x = 3; x < width - 3; x++) {
      if (contains(grown, { x: (x + 0.5) / width, y: (y + 0.5) / height })) continue;
      around += 1;
      if (strength[y * width + x] > 0.3) edged += 1;
    }
  }
  // Print around it is the rest of a page. A table or a floor has few lines.
  if (edged > around * 0.07) return false;

  const colorAt = (x, y) => (x >= 0 && y >= 0 && x <= width - 1 && y <= height - 1
    ? data.subarray((Math.round(y) * width + Math.round(x)) * 4).subarray(0, 3) : null);
  return corners.every((from, i) => {
    const to = corners[(i + 1) % 4];
    const dx = (to.x - from.x) * width, dy = (to.y - from.y) * height, length = Math.hypot(dx, dy);
    // Corners go clockwise, so this points inwards.
    const nx = -dy / length, ny = dx / length, differences = [];
    for (let t = 0.05; t <= 0.95; t += 0.02) {
      const x = from.x * width - 0.5 + dx * t, y = from.y * height - 0.5 + dy * t;
      const within = colorAt(x + nx * 4, y + ny * 4), without = colorAt(x - nx * 4, y - ny * 4);
      if (within && without) differences.push(Math.max(...[0, 1, 2].map((c) => Math.abs(within[c] - without[c]))));
    }
    // A side right at the edge of the photo can't be told either way.
    if (!differences.length) return true;
    return differences.sort((a, b) => a - b)[differences.length >> 1] > 8;
  });
}

/** Thin edges: `strength` is 0 where there's none, and `angle` is the way it faces, from 0 to 180. */
function findEdges({ data, width, height }) {
  const count = width * height;
  const strength = new Float32Array(count), angle = new Float32Array(count);
  const gx = new Float32Array(count), gy = new Float32Array(count);
  for (let c = 0; c < 3; c++) {
    const smooth = blur(data, c, width, height);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const nw = smooth[i - width - 1], ne = smooth[i - width + 1];
        const sw = smooth[i + width - 1], se = smooth[i + width + 1];
        const dx = ne + 2 * smooth[i + 1] + se - nw - 2 * smooth[i - 1] - sw;
        const dy = sw + 2 * smooth[i + width] + se - nw - 2 * smooth[i - width] - ne;
        const size = Math.hypot(dx, dy);
        // Two colours can be equally bright, so the clearest channel counts.
        if (size > strength[i]) {
          strength[i] = size;
          gx[i] = dx;
          gy[i] = dy;
        }
      }
    }
  }
  const sorted = Float32Array.from(strength).sort();
  // Relative to the photo, so a dark sleeve on a dark floor still has edges.
  const faint = Math.max(6, sorted[Math.floor(count * 0.7)] * 0.8);
  const clear = Math.max(faint * 1.5, sorted[Math.floor(count * 0.93)]);
  const thin = new Float32Array(count);
  for (let y = 3; y < height - 3; y++) {
    for (let x = 3; x < width - 3; x++) {
      const i = y * width + x, size = strength[i];
      if (size < faint) continue;
      const horizontal = Math.abs(gx[i]) > 2.414 * Math.abs(gy[i]);
      const vertical = Math.abs(gy[i]) > 2.414 * Math.abs(gx[i]);
      const step = horizontal ? 1 : vertical ? width : gx[i] * gy[i] > 0 ? width + 1 : width - 1;
      if (size < strength[i - step] || size <= strength[i + step]) continue;
      thin[i] = Math.min(1, size / clear);
      angle[i] = (Math.atan2(gy[i], gx[i]) * 180 / Math.PI + 360) % 180;
    }
  }
  return { strength: thin, angle };
}

function blur(data, channel, width, height) {
  const across = new Float32Array(width * height), result = new Float32Array(width * height);
  const clamp = (value, max) => (value < 0 ? 0 : value > max ? max : value);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (column) => data[(y * width + clamp(column, width - 1)) * 4 + channel];
      across[y * width + x] = (at(x - 2) + 4 * at(x - 1) + 6 * at(x) + 4 * at(x + 1) + at(x + 2)) / 16;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (row) => across[clamp(row, height - 1) * width + x];
      result[y * width + x] = (at(y - 2) + 4 * at(y - 1) + 6 * at(y) + 4 * at(y + 1) + at(y + 2)) / 16;
    }
  }
  return result;
}

const cos = Array.from({ length: ANGLES }, (_, a) => Math.cos(a * Math.PI / 180));
const sin = Array.from({ length: ANGLES }, (_, a) => Math.sin(a * Math.PI / 180));

/** Every edge pixel votes for the lines it could be on, and the lines with the most votes win. */
function findLines({ strength, angle }, width, height) {
  const reach = Math.ceil(Math.hypot(width, height)), across = 2 * reach + 1;
  const votes = new Float32Array(ANGLES * across);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!strength[i]) continue;
      const facing = Math.round(angle[i]);
      for (let turn = -4; turn <= 4; turn++) {
        const a = (facing + turn + ANGLES) % ANGLES;
        votes[a * across + Math.round(x * cos[a] + y * sin[a]) + reach] += strength[i];
      }
    }
  }
  const pick = (angles) => {
    const lines = [], left = Float32Array.from(votes);
    while (lines.length < LINES) {
      let best = 0, bestAngle = 0, bestRho = 0;
      for (const a of angles) {
        for (let r = 0; r < across; r++) {
          if (left[a * across + r] > best) [best, bestAngle, bestRho] = [left[a * across + r], a, r];
        }
      }
      if (best < Math.min(width, height) * 0.1) break;
      lines.push({ a: bestAngle, rho: bestRho - reach });
      // Clears lines that are nearly the same one.
      for (let turn = -4; turn <= 4; turn++) {
        // Going past 180 degrees flips which side the distance is measured from.
        const a = bestAngle + turn, isFlipped = a < 0 || a >= ANGLES;
        const middle = isFlipped ? 2 * reach - bestRho : bestRho;
        const row = (a + ANGLES) % ANGLES * across;
        for (let r = Math.max(0, middle - 5); r <= Math.min(across - 1, middle + 5); r++) left[row + r] = 0;
      }
    }
    return lines;
  };
  const all = Array.from({ length: ANGLES }, (_, a) => a);
  return {
    across: pick(all.filter((a) => a > 45 && a < 135)),
    down: pick(all.filter((a) => a <= 45 || a >= 135)),
  };
}

function* pairs(items) {
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) yield [items[i], items[j]];
}

function meet(one, other) {
  const det = cos[one.a] * sin[other.a] - sin[one.a] * cos[other.a];
  if (Math.abs(det) < 0.3) return null;
  return {
    x: (one.rho * sin[other.a] - other.rho * sin[one.a]) / det,
    y: (other.rho * cos[one.a] - one.rho * cos[other.a]) / det,
  };
}

/** Pixels in any order, to fractions clockwise from the top left. */
function inOrder(points, width, height) {
  const middle = { x: points.reduce((s, p) => s + p.x, 0) / 4, y: points.reduce((s, p) => s + p.y, 0) / 4 };
  const turn = (p) => Math.atan2(p.y - middle.y, p.x - middle.x);
  const sorted = [...points].sort((a, b) => turn(a) - turn(b));
  const first = sorted.reduce((best, p, i) => (p.x + p.y < sorted[best].x + sorted[best].y ? i : best), 0);
  return sorted.map((_, i) => sorted[(i + first) % 4])
    .map((p) => ({ x: (p.x + 0.5) / width, y: (p.y + 0.5) / height }));
}

function isSleeveShaped(corners, width, height, narrowest) {
  if (corners.some((c) => c.x < -0.01 || c.x > 1.01 || c.y < -0.01 || c.y > 1.01)) return false;
  const size = sizeOf(corners, width, height);
  return Math.min(size.width, size.height) > narrowest * Math.max(size.width, size.height)
    && isUsable(corners) && area(corners) > 0.15 && contains(corners, { x: 0.5, y: 0.5 });
}

/** Calls back with every edge pixel close to a side and facing the same way as it. Returns how many steps were inside the photo. */
function alongSide(from, to, { strength, angle }, width, height, reach, found, start = 0.05, end = 0.95) {
  const x0 = from.x * width - 0.5, y0 = from.y * height - 0.5;
  const dx = to.x * width - 0.5 - x0, dy = to.y * height - 0.5 - y0;
  const length = Math.hypot(dx, dy), nx = -dy / length, ny = dx / length;
  const facing = (Math.atan2(ny, nx) * 180 / Math.PI + 360) % 180;
  const steps = Math.max(1, Math.round(length * (end - start)));
  let inside = 0;
  for (let step = 0; step <= steps; step++) {
    const t = start + (end - start) * step / steps;
    const px = x0 + dx * t, py = y0 + dy * t;
    // The outermost pixels are never edges.
    if (px >= 3 && py >= 3 && px < width - 3 && py < height - 3) inside += 1;
    for (const off of reach) {
      const x = Math.round(px + nx * off), y = Math.round(py + ny * off);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = y * width + x;
      const turn = Math.abs(angle[i] - facing);
      if (strength[i] && Math.min(turn, 180 - turn) < 16) {
        found(x, y);
        break;
      }
    }
  }
  return inside;
}

/** How much of a side has an edge under it, from 0 to 1. */
function supportFor(from, to, edges, width, height) {
  let hits = 0;
  const steps = alongSide(from, to, edges, width, height, [0, 1, -1, 2, -2], () => { hits += 1; });
  return steps ? hits / steps : 0;
}

function supportAtEnds(from, to, edges, width, height) {
  const [first, last] = supportIn([[0.02, 0.1], [0.9, 0.98]], from, to, edges, width, height);
  return (first + last) / 2;
}

/** The same, for the line carrying on past both ends of the side. Other things can touch it at one end. */
function supportBeyond(from, to, edges, width, height) {
  return Math.min(...supportIn([[-0.25, -0.05], [1.05, 1.25]], from, to, edges, width, height));
}

function supportIn(stretches, from, to, edges, width, height) {
  return stretches.map(([start, end]) => {
    let hits = 0;
    const steps = alongSide(from, to, edges, width, height, [0, 1, -1], () => { hits += 1; }, start, end);
    return steps ? Math.min(1, hits / steps) : 0;
  });
}

/** Fits each side to the edge pixels beside it, as the lines found are only roughly placed. */
function refine(corners, edges, width, height) {
  const sides = corners.map((from, i) => {
    const xs = [], ys = [];
    alongSide(from, corners[(i + 1) % 4], edges, width, height, [0, 1, -1, 2, -2, 3, -3], (x, y) => {
      xs.push(x);
      ys.push(y);
    });
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let xx = 0, xy = 0, yy = 0;
    xs.forEach((x, n) => {
      xx += (x - mx) ** 2;
      xy += (x - mx) * (ys[n] - my);
      yy += (ys[n] - my) ** 2;
    });
    const turn = Math.atan2(2 * xy, xx - yy) / 2;
    return { x: mx, y: my, dx: Math.cos(turn), dy: Math.sin(turn) };
  });
  return corners.map((corner, i) => {
    const one = sides[(i + 3) % 4], other = sides[i];
    const det = one.dx * other.dy - one.dy * other.dx;
    const t = ((other.x - one.x) * other.dy - (other.y - one.y) * other.dx) / det;
    const x = (one.x + one.dx * t + 0.5) / width, y = (one.y + one.dy * t + 0.5) / height;
    const isClose = Math.hypot(x - corner.x, y - corner.y) < 0.04;
    const clamp = (value) => Math.min(1, Math.max(0, value));
    return isClose ? { x: clamp(x), y: clamp(y) } : { x: clamp(corner.x), y: clamp(corner.y) };
  });
}
