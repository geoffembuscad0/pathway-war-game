/**
 * Seeded, pure random number generation (mulberry32).
 *
 * The engine never calls Math.random(). Instead, the current seed lives in
 * GameState.rngSeed, and every roll returns the next seed along with its value.
 * Same starting seed + same actions = same game, which makes bugs reproducible
 * and CPU behaviour testable.
 */

export interface RngResult<T> {
  value: T;
  /** Store this back into GameState.rngSeed before the next roll. */
  seed: number;
}

/** Returns a float in [0, 1). */
export function nextFloat(seed: number): RngResult<number> {
  const nextSeed = (seed + 0x6d2b79f5) | 0;
  let t = nextSeed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, seed: nextSeed };
}

/** Returns an integer from 1 to 100 inclusive. A shot hits when roll <= hit chance. */
export function rollPercent(seed: number): RngResult<number> {
  const { value, seed: nextSeed } = nextFloat(seed);
  return { value: Math.floor(value * 100) + 1, seed: nextSeed };
}