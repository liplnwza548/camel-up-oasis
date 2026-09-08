// Pure readers: rankings, standings, public views. UI/bots/clients use these.
import { rankRacing } from './movement.js';
import type { GameState, Intent, PlayerState, RacingColor } from './types.js';
import { legalIntents } from './actions.js';

export { rankRacing };

export function activePlayer(s: GameState): PlayerState {
  return s.players[s.activeIdx]!;
}

export interface StandingRow {
  camel: RacingColor;
  pos: number;
  height: number;
}

export function standings(s: GameState): StandingRow[] {
  const rows: StandingRow[] = [];
  for (const key of Object.keys(s.stacks)) {
    const pos = Number(key);
    const st = s.stacks[key]!;
    st.forEach((c, idx) => {
      if (c !== 'BLACK' && c !== 'WHITE') rows.push({ camel: c, pos, height: idx });
    });
  }
  rows.sort((a, b) => (b.pos - a.pos) || (b.height - a.height));
  return rows;
}

export function intentsFor(s: GameState, playerId: string): Intent[] {
  return legalIntents(s, playerId);
}

/**
 * CANONICAL player-facing projection (Phase 9 visibility boundary).
 *
 * What viewerId may see (Bible visibility):
 * - PUBLIC: board stacks, pyramid + tents, leg piles, tickets counts, money
 *   totals, spectator tiles (side+pos), leg bets (face-up), partnership pairs,
 *   event log (overall colors appear ONLY in OVERALL_REVEALED at game end).
 * - OWN PRIVATE: finish-card hand + own overall colors.
 * - MASKED: others' hands (replaced by handCount, always hidden — even at game
 *   end, per rules) + others' overall colors pre-reveal (replaced by
 *   overallCount; placed decks flip face-up during final scoring).
 *
 * What is NEVER in here (not in GameState at all): AI planning state, renderer
 * meshes/tweens, presentation state, test hooks. Masking is structural (fields
 * emptied on a deep clone), never CSS hiding.
 */
export function playerView(s: GameState, viewerId: string): GameState {
  const clone = JSON.parse(JSON.stringify(s)) as GameState;
  const revealed = s.phase === 'GAME_OVER';
  for (const p of clone.players) {
    if (p.id === viewerId) continue; // viewer always sees own hand + own bets
    (p as { handCount?: number }).handCount = p.hand.length;
    p.hand = [];
    if (!revealed) {
      const n = p.overall.length;
      p.overall = [];
      (p as { overallCount?: number }).overallCount = n;
    }
  }
  return clone;
}

/**
 * AI contract alias: bots observe EXACTLY the canonical player view.
 * (Kept as a named alias so the AI boundary reads identically in ai/ code.)
 */
export function publicView(s: GameState, viewerId: string): GameState {
  return playerView(s, viewerId);
}
