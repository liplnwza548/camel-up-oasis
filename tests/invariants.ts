// Shared invariant checker for tests + soak (GAME_STATE_MODEL.md §6, adapted to Bible).
import { rankRacing } from '../src/sim/index.js';
import type { CamelColor, GameState } from '../src/sim/index.js';

const ALL_CAMELS: CamelColor[] = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'BLACK', 'WHITE'];

export interface InvariantOpts {
  /** White-box rigs that force a partial pyramid skip dice conservation only. */
  riggedDice?: boolean;
}

export function assertInvariants(s: GameState, ctx: string, opts: InvariantOpts = {}): void {
  const fail = (msg: string): never => {
    throw new Error(`INVARIANT [${ctx}]: ${msg}`);
  };

  // 1. Camel uniqueness: each of the 7 camels exactly once.
  const seen = new Map<CamelColor, number>();
  for (const key of Object.keys(s.stacks)) {
    for (const c of s.stacks[key]!) seen.set(c, (seen.get(c) ?? 0) + 1);
  }
  for (const c of ALL_CAMELS) {
    if (seen.get(c) !== 1) fail(`camel ${c} appears ${seen.get(c) ?? 0}x`);
  }

  // 2. Money: integers >= 0.
  for (const p of s.players) {
    if (!Number.isInteger(p.money) || p.money < 0) fail(`${p.id} money=${p.money}`);
  }

  // 3+4. Dice + pile conservation hold only mid-leg (.tail scoring at GAME_OVER
  // discards dealt cards with no refill, so these checks are PLAYER_TURN-only).
  if (s.phase === 'PLAYER_TURN' && !opts.riggedDice) {
    if (s.pyramid.length + s.revealed.length !== 6) {
      fail(`dice ${s.pyramid.length}+${s.revealed.length} != 6`);
    }
    if (s.revealed.length !== 5 - s.pyramidTicketsLeft) {
      fail(`revealed ${s.revealed.length} != rolls ${5 - s.pyramidTicketsLeft}`);
    }
    const race = s.revealed.filter((d) => d.kind === 'RACE').length;
    if (race > 5) fail('more than 5 racing dice revealed');
  }

  // 4. Leg-bet conservation: piles + held == 4 per color (mid-leg only, see above).
  if (s.phase === 'PLAYER_TURN') {
  for (const c of ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE'] as const) {
    const held = s.players.reduce((n, p) => n + p.legBets.filter((b) => b.camel === c).length, 0);
    if (s.legBetPiles[c].length + held !== 4) fail(`pile ${c}: ${s.legBetPiles[c].length}+${held} != 4`);
    const pile = s.legBetPiles[c];
    for (let i = 1; i < pile.length; i++) {
      if (pile[i - 1]! < pile[i]!) fail(`pile ${c} order broken`);
    }
  }
  }

  // 5. Finish-card conservation: hand + overall == 5 per player.
  for (const p of s.players) {
    if (p.hand.length + p.overall.length !== 5) {
      fail(`${p.id} cards ${p.hand.length}+${p.overall.length} != 5`);
    }
  }

  // 6. Tiles: one location each; board tiles on 2..16, unique, non-adjacent, camel-free.
  const tiled = new Map<number, string>();
  for (const p of s.players) {
    const t = p.tile;
    if (t.location.kind === 'board') {
      const pos = t.location.position;
      if (pos < 2 || pos > 16) fail(`${p.id} tile at ${pos}`);
      if (tiled.has(pos)) fail(`two tiles at ${pos}`);
      tiled.set(pos, p.id);
      if ((s.stacks[String(pos)] ?? []).length > 0) fail(`tile ${p.id} under camels at ${pos}`);
    }
  }
  for (const [pos] of tiled) {
    if (tiled.has(pos - 1) || tiled.has(pos + 1)) fail(`adjacent tiles near ${pos}`);
  }

  // 7. Partnership symmetry.
  for (const p of s.players) {
    if (p.partnerId) {
      const q = s.players.find((x) => x.id === p.partnerId);
      if (!q || q.partnerId !== p.id) fail(`partnership asymmetry ${p.id}`);
    }
  }

  // 8. Rank total order over 5 racing camels.
  const r = rankRacing(s);
  if (new Set(r).size !== 5) fail('ranking broken');

  // 9. Turn coherence.
  if (s.phase === 'PLAYER_TURN' && (s.activeIdx < 0 || s.activeIdx >= s.playerCount)) {
    fail(`activeIdx ${s.activeIdx}`);
  }
}
