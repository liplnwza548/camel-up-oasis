// Camel/stack/track operations (B-030, B-040, B-050-shift mechanics).
// Mutates state.stacks only; emits movement events. No money, no phases here.
import type { CamelColor, CrazyColor, GameEvent, GameState } from './types.js';
import { isRacing, RACING_COLORS } from './types.js';

export function stackAt(s: GameState, pos: number): CamelColor[] {
  const st = s.stacks[String(pos)];
  return st ? [...st] : [];
}

function setStack(s: GameState, pos: number, stack: CamelColor[]): void {
  if (stack.length === 0) delete s.stacks[String(pos)];
  else s.stacks[String(pos)] = stack;
}

export function locateCamel(s: GameState, color: CamelColor): { pos: number; idx: number } {
  for (const key of Object.keys(s.stacks)) {
    const st = s.stacks[key]!;
    const idx = st.indexOf(color);
    if (idx >= 0) return { pos: Number(key), idx };
  }
  throw new Error(`orphaned camel: ${color}`);
}

/** Lift camel + everything above it. Returns unit bottom..top and origin. */
export function liftUnit(s: GameState, mover: CamelColor): { unit: CamelColor[]; from: number } {
  const { pos, idx } = locateCamel(s, mover);
  const st = [...s.stacks[String(pos)]!];
  const unit = st.slice(idx);
  setStack(s, pos, st.slice(0, idx));
  return { unit, from: pos };
}

export type LandMode = 'TOP' | 'UNDER';

export function landUnit(
  s: GameState, unit: CamelColor[], dest: number, mode: LandMode, events: GameEvent[],
): void {
  const existing = stackAt(s, dest);
  const next = mode === 'TOP' ? [...existing, ...unit] : [...unit, ...existing];
  setStack(s, dest, next);
  events.push({ kind: 'STACK_LANDED', space: dest, stack: [...next], mode });
}

/** Move a unit `steps` in `dir`. Returns destination. */
export function moveCamelUnit(
  s: GameState, mover: CamelColor, dir: 1 | -1, steps: number, events: GameEvent[],
): number {
  const { unit, from } = liftUnit(s, mover);
  const dest = from + dir * steps;
  landUnit(s, unit, dest, 'TOP', events);
  events.push({
    kind: 'CAMEL_MOVED', mover, dir, from, to: dest,
    carried: unit.filter((c) => c !== mover),
  });
  return dest;
}

/**
 * Grey-die mover (B-040 / D1): (b) top of direct crazy-on-crazy pair (no racing
 * between) → (a) only crazy with racing riders → color rule.
 */
export function resolveGreyMover(
  s: GameState, greyColor: 'WHITE' | 'BLACK',
): CrazyColor {
  // (b) collect tops of direct crazy-on-crazy adjacencies with no racing between
  const pairTops: CrazyColor[] = [];
  for (const key of Object.keys(s.stacks)) {
    const st = s.stacks[key]!;
    for (let i = 1; i < st.length; i++) {
      const below = st[i - 1]!;
      const above = st[i]!;
      if (!isRacing(below) && !isRacing(above)) {
        // 'no racing between them' holds by direct adjacency
        pairTops.push(above as CrazyColor);
      }
    }
  }
  if (pairTops.length === 1) return pairTops[0]!;
  if (pairTops.length > 1) {
    // Absurdly rare (two disjoint crazy pairs); deterministic fallback: lowest space.
    // Logged via DIE_RELEASED.mover; documented ENG fallback.
    let best = pairTops[0]!;
    let bestPos = Infinity;
    for (const key of Object.keys(s.stacks)) {
      const st = s.stacks[key]!;
      for (let i = 1; i < st.length; i++) {
        const below = st[i - 1]!;
        const above = st[i]!;
        if (!isRacing(below) && !isRacing(above) && Number(key) < bestPos) {
          bestPos = Number(key);
          best = above as CrazyColor;
        }
      }
    }
    return best;
  }
  // (a) crazies with ≥1 racing camel above them in their stack
  const carriers: CrazyColor[] = [];
  for (const crazy of ['BLACK', 'WHITE'] as const) {
    const { pos, idx } = locateCamel(s, crazy);
    const st = s.stacks[String(pos)]!;
    if (st.slice(idx + 1).some((c) => isRacing(c))) carriers.push(crazy);
  }
  if (carriers.length === 1) return carriers[0]!;
  return greyColor;
}

/** Rank racing camels: position desc, stack height desc (B-030). */
export function rankRacing(s: GameState): import('./types.js').RacingColor[] {
  const entries: { color: import('./types.js').RacingColor; pos: number; idx: number }[] = [];
  for (const color of RACING_COLORS) {
    const { pos, idx } = locateCamel(s, color);
    entries.push({ color, pos, idx });
  }
  entries.sort((a, b) => (b.pos - a.pos) || (b.idx - a.idx));
  return entries.map((e) => e.color);
}

/** Forward direction for a unit led by `mover` (B-050 mirror). */
export function forwardDir(mover: CamelColor): 1 | -1 {
  return isRacing(mover) ? 1 : -1;
}
