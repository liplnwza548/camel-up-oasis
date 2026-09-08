// Visibility boundary unit tests (Phase 9 A–C, G–I unit parts).
// Canonical rule: playerView(viewer) exposes own secrets + public state only.
// Others' hands/overall-colors must not exist in the projection (structural,
// never CSS hiding). DOM/browser halves live in tests/browser/phase9.spec.ts.
import { describe, expect, it } from 'vitest';
import {
  createGame, dispatch, legalIntents, playerView, publicView,
} from '../src/sim/index.js';
import type { GameState } from '../src/sim/index.js';
import { tryDispatch } from '../src/sim/index.js';
import { createSession, rematch } from '../src/ui/session.js';

function rigged(): GameState {
  const s = createGame(21, 3);
  const [a, b] = s.players;
  // P0 bets + holds; P1 holds hidden cards + secret overall bets
  a!.legBets = [{ camel: 'BLUE', value: 5 }];
  a!.tickets = 2;
  b!.overall.push({ category: 'WINNER', camel: 'RED', seq: 0 });
  b!.hand = b!.hand.filter((c) => c !== 'RED');
  b!.overall.push({ category: 'LOSER', camel: 'GREEN', seq: 1 });
  b!.hand = b!.hand.filter((c) => c !== 'GREEN');
  return s;
}

describe('visibility model (unit)', () => {
  it('A/B. others\' hands and overall colors are structurally absent', () => {
    const s = rigged();
    const me = s.players[0]!.id;
    const other = s.players[1]!.id;
    const v = playerView(s, me);
    const vo = v.players.find((p) => p.id === other)!;
    expect(vo.hand).toEqual([]);
    expect(vo.overall).toEqual([]);
    expect((vo as { handCount?: number }).handCount).toBe(3);
    expect((vo as { overallCount?: number }).overallCount).toBe(2);
    // and mirrored for the other viewer
    const w = playerView(s, other);
    expect(w.players.find((p) => p.id === me)!.hand).toEqual([]);
    // own secrets intact for both viewers
    expect(v.players.find((p) => p.id === me)!.legBets).toHaveLength(1);
    expect(w.players.find((p) => p.id === other)!.overall).toHaveLength(2);
  });

  it('C. hidden identity swaps do not alter another player\'s view', () => {
    const s = rigged();
    const me = s.players[0]!.id;
    const other = s.players[1]!;
    const before = JSON.stringify(playerView(s, me));
    // swap hidden identities, same counts (hand 3, overall 2)
    other.hand = ['RED', 'GREEN', 'BLUE'];
    other.overall[0]!.camel = 'PURPLE';
    other.overall[1]!.camel = 'YELLOW';
    expect(JSON.stringify(playerView(s, me))).toBe(before);
  });

  it('public fields pass through untouched (board, money, piles, tiles, log)', () => {
    const s = rigged();
    const me = s.players[0]!.id;
    const v = playerView(s, me);
    expect(v.stacks).toEqual(s.stacks);
    expect(v.legBetPiles).toEqual(s.legBetPiles);
    expect(v.revealed).toEqual(s.revealed);
    expect(v.log).toEqual(s.log);
    expect(v.players.map((p) => p.money)).toEqual(s.players.map((p) => p.money));
    expect(v.players.map((p) => p.legBets)).toEqual(s.players.map((p) => p.legBets));
  });

  it('GAME_OVER reveals placed decks (unplayed hands stay hidden, per rules)', () => {
    const s = rigged();
    s.phase = 'GAME_OVER';
    const v = playerView(s, s.players[0]!.id);
    expect(v.players[1]!.overall.length).toBe(2); // placed decks flip face-up
    expect(v.players[1]!.hand).toEqual([]); // unplayed cards never shown
    expect((v.players[1] as { handCount?: number }).handCount).toBe(3);
  });

  it('publicView is the identical canonical projection (AI contract)', () => {
    const s = rigged();
    const me = s.players[2]!.id;
    expect(publicView(s, me)).toEqual(playerView(s, me));
  });

  it('G(unit). previous player\'s intents are rejected after turn advance', () => {
    const s = createGame(7, 3);
    const first = s.players[s.activeIdx]!.id;
    dispatch(s, first, { type: 'ROLL' });
    if (s.phase !== 'PLAYER_TURN') return; // race ended on roll 1 (rare) — covered elsewhere
    const now = s.players[s.activeIdx]!.id;
    expect(now).not.toBe(first);
    const logLen = s.log.length;
    const core = (): string => JSON.stringify({ ...s, log: s.log.slice(0, logLen) });
    const before = core();
    const ev = tryDispatch(s, first, { type: 'ROLL' });
    expect(ev[0]).toMatchObject({ kind: 'ACTION_REJECTED', code: 'NOT_YOUR_TURN' });
    expect(core()).toBe(before); // stale owner changes nothing but the audit log
  });

  it('H/I(unit). rematch deals fresh secrets (no carryover)', () => {
    const s0 = createSession(3, ['A', 'B', 'C'], 99);
    // plant secrets, then rematch with a new seed
    const st = s0.state;
    st.players[0]!.overall.push({ category: 'WINNER', camel: 'RED', seq: 0 });
    st.players[0]!.hand = st.players[0]!.hand.filter((c) => c !== 'RED');
    const s1 = rematch(s0, 100);
    for (const p of s1.state.players) {
      expect(p.hand).toHaveLength(5);
      expect(p.overall).toEqual([]);
      expect(p.legBets).toEqual([]);
    }
    expect(s1.handoffFor).not.toBeNull();
  });
});
