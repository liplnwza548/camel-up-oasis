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

/** Masked copy for clients/bots: hides others' hands + all overall colors pre-reveal. */
export function publicView(s: GameState, viewerId: string): GameState {
  const clone = JSON.parse(JSON.stringify(s)) as GameState;
  const revealed = s.phase === 'GAME_OVER';
  for (const p of clone.players) {
    if (p.id === viewerId && revealed) continue;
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
