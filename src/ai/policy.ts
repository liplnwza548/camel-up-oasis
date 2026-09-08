// AI policy contract. Bots are Intent producers: they read a MASKED public
// view, spend an INDEPENDENT rng, and return one legal Intent. They never touch
// live state, live RNG, renderer, or hidden information.
import type { GameState, Intent } from '../sim/index.js';

export type SeatKind = 'human' | 'easy' | 'normal' | 'hard';

export interface DecideCtx {
  playerId: string;
  /** Independent decision seed (derived from match seed + bot clock). */
  seed: number;
  /** Soft compute budget in ms; 0 => deterministic fallback path. */
  deadlineMs: number;
  /** Filled by the policy when tracing (dev only, no secrets). */
  trace?: Trace;
}

export interface Trace {
  policy: string;
  playerId: string;
  stateHash: string;
  legalCount: number;
  scores: [string, number][];
  chosen: string;
  ms: number;
  seed: number;
}

export interface BotPolicy {
  id: Exclude<SeatKind, 'human'>;
  decide(view: GameState, ctx: DecideCtx): Intent;
}

/** Stable human-readable key for logs/traces/tests. */
export function intentKey(i: Intent): string {
  switch (i.type) {
    case 'ROLL': return 'ROLL';
    case 'PLACE_TILE': return `PLACE_TILE@${i.position}:${i.side}`;
    case 'MOVE_TILE': return `MOVE_TILE@${i.position}:${i.side}`;
    case 'TAKE_LEG_BET': return `LEG_BET:${i.camel}`;
    case 'PLACE_OVERALL': return `OVERALL:${i.category}:${i.camel}`;
    case 'ENTER_PARTNERSHIP': return `PARTNER:${i.targetPlayerId}`;
  }
}
