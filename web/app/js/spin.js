// The rules of "What to play?": which record comes up, and what goes past on the reels.

/**
 * A record at random, leaving out those that have come up lately so it doesn't repeat itself. `lately` holds
 * their IDs, oldest first, and is added to.
 */
export function pickOne(pool, lately, random = Math.random) {
  if (!pool.length) return null;
  // No more than half are held back, so there's still some surprise with only a few.
  lately.splice(0, Math.max(0, lately.length - Math.floor(pool.length / 2)));
  const rest = pool.filter((record) => !lately.includes(record.id));
  const picked = rest[Math.floor(random() * rest.length)];
  lately.push(picked.id);
  return picked;
}

/**
 * What a reel holds, from the top. It runs downwards, so it starts showing `from`, second from the bottom,
 * and stops on `to`, second from the top, after `turns` others have gone past.
 */
export function reelStrip(pool, from, to, turns, random = Math.random) {
  // Neighbours differ where there's more than one, or the reel would seem to stick.
  const beside = (other) => {
    const rest = pool.filter((record) => record.id !== other?.id);
    const choices = rest.length ? rest : pool;
    return choices[Math.floor(random() * choices.length)];
  };
  const strip = [beside(to), to];
  for (let i = 0; i < turns; i++) strip.push(beside(strip.at(-1)));
  const start = from ?? beside(strip.at(-1));
  strip.push(start, beside(start));
  return strip;
}
