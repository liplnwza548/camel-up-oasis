// Seeded RNG — the ONLY randomness source in src/sim.
// mulberry32 with explicit cursor persisted in state (see DETERMINISM_BOUNDARY.md).
import type { RngState } from './types.js';

export function createRng(seed: number): RngState {
  return { seed: seed >>> 0, cursor: 0 };
}

function nextU32(rng: RngState): number {
  // mulberry32 step keyed by cursor (serializable, replayable)
  let a = (rng.seed + rng.cursor) >>> 0;
  rng.cursor += 1;
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0);
}

/** Uniform int in [lo, hi] inclusive. */
export function nextInt(rng: RngState, lo: number, hi: number): number {
  const span = hi - lo + 1;
  return lo + (nextU32(rng) % span);
}

/** Uniform index in [0, n). */
export function drawIndex(rng: RngState, n: number): number {
  return nextU32(rng) % n;
}

/** In-place Fisher-Yates using sim RNG. */
export function shuffle<T>(rng: RngState, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = nextU32(rng) % (i + 1);
    const t = arr[i]!; arr[i] = arr[j]!; arr[j] = t;
  }
  return arr;
}

/** Non-mutating fork for bot rollouts: shares seed, copies cursor. */
export function fork(rng: RngState): RngState {
  return { seed: rng.seed, cursor: rng.cursor };
}
