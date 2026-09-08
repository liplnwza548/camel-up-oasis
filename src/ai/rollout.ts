// Bounded dice-only simulation on MASKED CLONES for EV estimation.
// Reads public board geometry only (overall bets/hands never affect ranks).
// Consumes ONLY the passed independent rng. Live state/RNG untouched by
// construction: every sim deep-clones first and mutates the clone.
import { applyTileTrigger } from '../sim/actions.js';
import { moveCamelUnit, rankRacing, resolveGreyMover, stackAt } from '../sim/movement.js';
import type { GameState, RacingColor } from '../sim/index.js';
import { RACING_COLORS } from '../sim/index.js';
import { drawIndex, nextInt } from '../sim/rng.js';
import type { RngState } from '../sim/index.js';

export interface LegOdds {
  p1: Record<RacingColor, number>;
  p2: Record<RacingColor, number>;
  simsDone: number;
}

const zero = (): Record<RacingColor, number> => ({ RED: 0, YELLOW: 0, GREEN: 0, BLUE: 0, PURPLE: 0 });

function clone(s: GameState): GameState {
  return JSON.parse(JSON.stringify(s)) as GameState;
}

function crossed(s: GameState): boolean {
  for (const key of Object.keys(s.stacks)) {
    const pos = Number(key);
    if (s.stacks[key]!.length === 0) continue;
    if (pos > 16 || pos < 1) return true;
  }
  return false;
}

/** Release one random remaining die on the clone and resolve its movement. */
function rollOnce(c: GameState, rng: RngState): void {
  if (c.pyramid.length === 0) return;
  const die = c.pyramid.splice(drawIndex(rng, c.pyramid.length), 1)[0]!;
  const pips = nextInt(rng, 1, 3) as 1 | 2 | 3;
  if (die.kind === 'RACE') {
    const dest = moveCamelUnit(c, die.color, 1, pips, []);
    tileFire(c, die.color, dest);
  } else {
    const greyColor = (nextInt(rng, 0, 1) === 0 ? 'WHITE' : 'BLACK') as 'WHITE' | 'BLACK';
    const mover = resolveGreyMover(c, greyColor);
    const dest = moveCamelUnit(c, mover, -1, pips, []);
    tileFire(c, mover, dest);
  }
}

function tileFire(c: GameState, lead: string, dest: number): void {
  const hasTile = c.players.some(
    (p) => p.tile.location.kind === 'board' && p.tile.location.position === dest,
  );
  if (!hasTile) return;
  const st = stackAt(c, dest);
  const i = st.indexOf(lead as never);
  applyTileTrigger(c, (i < 0 ? [lead] : st.slice(i)) as never, dest, []);
}

/**
 * P(1st)/P(2nd) at leg end from the masked view. Dice-only: future tile
 * placements and bets don't change ranks (documented bounded rationality).
 */
export function estimateLeg(
  masked: GameState, sims: number, rng: RngState, deadlineMs: number, t0: number,
): LegOdds {
  const p1 = zero();
  const p2 = zero();
  const wins1 = zero();
  const wins2 = zero();
  let done = 0;
  const rolls = Math.min(masked.pyramidTicketsLeft, masked.pyramid.length);
  for (let s = 0; s < sims; s++) {
    if (Date.now() - t0 > deadlineMs) break;
    const c = clone(masked);
    for (let r = 0; r < rolls && !crossed(c); r++) rollOnce(c, rng);
    const rank = rankRacing(c);
    wins1[rank[0]!] += 1;
    wins2[rank[1]!] += 1;
    done += 1;
  }
  const n = Math.max(done, 1);
  for (const col of RACING_COLORS) {
    p1[col] = wins1[col] / n;
    p2[col] = wins2[col] / n;
  }
  return { p1, p2, simsDone: done };
}

/** Full-race winner distribution (Hard overall bets). Capped legs, deadline. */
export function estimateRace(
  masked: GameState, sims: number, rng: RngState, deadlineMs: number, t0: number,
): { wins: Record<RacingColor, number>; simsDone: number } {
  const wins = zero();
  let done = 0;
  for (let s = 0; s < sims; s++) {
    if (Date.now() - t0 > deadlineMs) break;
    const c = clone(masked);
    let legs = 0;
    while (!crossed(c) && legs++ < 12) {
      c.pyramid = [
        ...RACING_COLORS.map((color) => ({ kind: 'RACE' as const, color })),
        { kind: 'GREY' as const },
      ];
      for (let r = 0; r < 5 && !crossed(c) && c.pyramid.length > 0; r++) rollOnce(c, rng);
      for (const p of c.players) {
        p.tile.location = { kind: 'hand' };
      }
    }
    wins[rankRacing(c)[0]!] += 1;
    done += 1;
  }
  return { wins, simsDone: done };
}
