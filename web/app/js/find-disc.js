// Finds a vinyl disc in a photo by looking for the circle with the clearest edge.

const SPOKES = Array.from({ length: 64 }, (_, i) => [Math.cos(i * Math.PI / 32), Math.sin(i * Math.PI / 32)]);

/** `photo` is { data, width, height } with RGBA data, about 160 pixels across. Gives { x, y, r } as fractions, or null. */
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

  /** How much of the circle has an edge under it that faces the middle, from 0 to 1. */
  function score(cx, cy, r) {
    let total = 0;
    for (const [dx, dy] of SPOKES) {
      let best = 0;
      for (let off = -1; off <= 1; off++) {
        const x = Math.round(cx + dx * (r + off)), y = Math.round(cy + dy * (r + off));
        if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
        const i = y * width + x;
        best = Math.max(best, Math.abs(gx[i] * dx + gy[i] * dy));
      }
      total += Math.min(1, best / clear);
    }
    return total / SPOKES.length;
  }

  const short = Math.min(width, height), found = [];
  for (let r = short * 0.24; r <= short * 0.52; r += 2) {
    for (let cy = height * 0.25; cy <= height * 0.75; cy += 2) {
      for (let cx = width * 0.25; cx <= width * 0.75; cx += 2) {
        const value = score(cx, cy, r);
        if (value > 0.5) found.push({ cx, cy, r, value });
      }
    }
  }
  if (!found.length) return null;
  // The paper label is a clear circle too, so the biggest of the clear ones wins.
  const top = Math.max(...found.map((f) => f.value));
  let best = found.filter((f) => f.value > top * 0.8).reduce((a, b) => (b.r + b.value * 12 > a.r + a.value * 12 ? b : a));
  for (const step of [1, 0.5]) {
    const { cx, cy, r } = best;
    for (const a of [-step, 0, step]) for (const b of [-step, 0, step]) for (const c of [-step, 0, step]) {
      const value = score(cx + a, cy + b, r + c);
      if (value > best.value) best = { cx: cx + a, cy: cy + b, r: r + c, value };
    }
  }
  return { x: (best.cx + 0.5) / width, y: (best.cy + 0.5) / height, r: best.r / width };
}
