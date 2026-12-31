// Finds a vinyl disc in a photo by looking for the circle with the clearest edge. One photographed at a tilt
// is an oval, so those are looked for too.

const around = (count) => Array.from({ length: count }, (_, i) => [Math.cos(i * 2 * Math.PI / count), Math.sin(i * 2 * Math.PI / count)]);
const SPOKES = around(64), FEW = around(32);
/** The most an oval can be narrower than it's long, as when held about 45 degrees from level. */
const NARROWEST = 0.7;

/**
 * `photo` is { data, width, height } with RGBA data, about 160 pixels across. Gives null, or { x, y, r } as
 * fractions of the width, height and width. An oval also has `r2`, its narrower radius, and `angle`, the way
 * `r` points in radians.
 */
export function findDisc({ data, width, height }) {
  const count = width * height, gx = new Float32Array(count), gy = new Float32Array(count), strength = new Float32Array(count);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      for (let c = 0; c < 3; c++) {
        const at = (n) => data[n * 4 + c];
        const dx = at(i - width + 1) + 2 * at(i + 1) + at(i + width + 1) - at(i - width - 1) - 2 * at(i - 1) - at(i + width - 1);
        const dy = at(i + width - 1) + 2 * at(i + width) + at(i + width + 1) - at(i - width - 1) - 2 * at(i - width) - at(i - width + 1);
        const size = Math.hypot(dx, dy);
        if (size > strength[i]) [strength[i], gx[i], gy[i]] = [size, dx, dy];
      }
    }
  }
  const clear = Math.max(60, Float32Array.from(strength).sort()[Math.floor(count * 0.93)]);

  /**
   * Where to look for an outline's edge, from its middle: along each spoke, the steps to the pixels there and
   * the way straight out. `r` is its radius along `angle`, and `r2` across that.
   */
  function outline({ r, r2 = r, angle = 0 }, spokes = SPOKES, reach = 1) {
    const cos = Math.cos(angle), sin = Math.sin(angle), points = 2 * reach + 1;
    const places = new Float64Array(spokes.length * points * 2), outward = new Float64Array(spokes.length * 2);
    spokes.forEach(([u, v], i) => {
      const px = r * u * cos - r2 * v * sin, py = r * u * sin + r2 * v * cos;
      let dx = u / r * cos - v / r2 * sin, dy = u / r * sin + v / r2 * cos;
      const length = Math.sqrt(dx * dx + dy * dy);
      dx /= length;
      dy /= length;
      outward.set([dx, dy], i * 2);
      for (let off = -reach; off <= reach; off++) places.set([px + dx * off, py + dy * off], (i * points + off + reach) * 2);
    });
    return { places, outward, points, count: spokes.length };
  }

  /** How much of that outline, with its middle here, has an edge under it that faces out. From 0 to 1. */
  function fit({ places, outward, points, count }, cx, cy) {
    let total = 0;
    for (let spoke = 0, at = 0; spoke < count; spoke++) {
      const dx = outward[spoke * 2], dy = outward[spoke * 2 + 1];
      let best = 0;
      for (let point = 0; point < points; point++, at += 2) {
        const x = Math.round(cx + places[at]), y = Math.round(cy + places[at + 1]);
        if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
        const i = y * width + x, strong = Math.abs(gx[i] * dx + gy[i] * dy);
        if (strong > best) best = strong;
      }
      total += best < clear ? best / clear : 1;
    }
    return total / count;
  }

  const score = (shape, reach) => fit(outline(shape, SPOKES, reach), shape.cx, shape.cy);

  const short = Math.min(width, height);
  /** Calls `look` with each place the middle of a disc might be. */
  const middles = (step, look) => {
    for (let cy = height * 0.25; cy <= height * 0.75; cy += step) {
      for (let cx = width * 0.25; cx <= width * 0.75; cx += step) look(cx, cy);
    }
  };
  /** The paper label is a clear outline too, so the biggest of the clear ones wins. */
  function biggest(found) {
    if (!found.length) return null;
    const top = Math.max(...found.map((f) => f.value)), size = (f) => Math.sqrt(f.r * (f.r2 ?? f.r)) + f.value * 12;
    return found.filter((f) => f.value > top * 0.8).reduce((a, b) => (size(b) > size(a) ? b : a));
  }

  function findCircle() {
    const found = [];
    for (let r = short * 0.24; r <= short * 0.52; r += 2) {
      const ring = outline({ r });
      middles(2, (cx, cy) => {
        const value = fit(ring, cx, cy);
        if (value > 0.5) found.push({ cx, cy, r, value });
      });
    }
    let best = biggest(found);
    for (const step of best ? [1, 0.5] : []) {
      const { cx, cy, r } = best;
      for (const a of [-step, 0, step]) for (const b of [-step, 0, step]) for (const c of [-step, 0, step]) {
        const next = { cx: cx + a, cy: cy + b, r: r + c };
        const value = score(next);
        if (value > best.value) best = { ...next, value };
      }
    }
    return best;
  }

  /** Nudges an oval while that puts more of an edge under it. */
  function settle(oval) {
    let best = oval;
    // The last nudges allow no slack, as many shapes fit equally well with a pixel either way.
    for (const [step, reach] of [[2, 1], [1, 1], [1, 0], [0.5, 0]]) {
      let value = score(best, reach);
      const nudges = [['cx', step], ['cy', step], ['r', step], ['r2', step], ['angle', step * 0.06]]
        .flatMap(([key, by]) => [[key, by], [key, -by]]);
      for (let improved = true; improved;) {
        improved = false;
        for (const [key, by] of nudges) {
          const next = { ...best, [key]: best[key] + by };
          if (Math.min(next.r, next.r2) < Math.max(next.r, next.r2) * NARROWEST) continue;
          const better = score(next, reach);
          if (better > value) {
            [best, value, improved] = [next, better, true];
          }
        }
      }
    }
    return { ...best, value: score(best) };
  }

  function findOval() {
    const found = [];
    // A rough look first, keeping the few best of each size to be settled.
    for (let r = short * 0.26; r <= short * 0.54; r += 3) {
      const rough = [];
      for (const narrow of [0.92, 0.8]) {
        for (let turn = 0; turn < 4; turn++) {
          const shape = { r, r2: r * narrow, angle: turn * Math.PI / 4 };
          const ring = outline(shape, FEW);
          middles(3, (cx, cy) => {
            const value = fit(ring, cx, cy);
            if (value > 0.35) rough.push({ cx, cy, ...shape, value });
          });
        }
      }
      rough.sort((a, b) => b.value - a.value);
      found.push(...rough.slice(0, 4).map(settle));
    }
    const isOval = (f) => Math.min(f.r, f.r2) < Math.max(f.r, f.r2) * 0.95;
    return biggest(found.filter((f) => f.value > 0.62 && isOval(f)));
  }

  const circle = findCircle(), oval = findOval();
  // A circle is taken unless the oval is plainly better: a much better fit, or nearly as good and far bigger,
  // as the edge of a tilted disc is beside its label.
  const isOval = oval && (!circle || oval.value > circle.value + 0.05
    || Math.sqrt(oval.r * oval.r2) > circle.r * 1.25 && oval.value > circle.value * 0.85);
  const best = isOval ? oval : circle;
  if (!best) return null;
  const at = { x: (best.cx + 0.5) / width, y: (best.cy + 0.5) / height };
  if (!isOval) return { ...at, r: best.r / width };
  const isSwapped = best.r2 > best.r;
  return {
    ...at,
    r: Math.max(best.r, best.r2) / width,
    r2: Math.min(best.r, best.r2) / width,
    angle: (((best.angle + (isSwapped ? Math.PI / 2 : 0)) % Math.PI) + Math.PI) % Math.PI,
  };
}
