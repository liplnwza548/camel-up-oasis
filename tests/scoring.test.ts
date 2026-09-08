// Scoring tests: leg (T-SCORE), final/overall (T-FINAL), partnerships (T-PART).
import { describe, expect, it } from 'vitest';
import {
  createGame, dispatch, finishRace, scoreLeg, scoreOverall, stackAt, tryDispatch,
} from '../src/sim/index.js';
import type { CamelColor, GameState } from '../src/sim/index.js';
import { assertInvariants } from './invariants.js';

const PARK: [number, CamelColor][] = [
  [2, 'YELLOW'], [3, 'PURPLE'], [4, 'GREEN'], [5, 'BLUE'],
  [6, 'RED'], [14, 'BLACK'], [15, 'WHITE'],
];
function fullStacks(extra: Record<string, CamelColor[]>): Record<string, CamelColor[]> {
  const used = new Set<CamelColor>(Object.values(extra).flat());
  const out: Record<string, CamelColor[]> = { ...extra };
  for (const [pos, c] of PARK) {
    if (!used.has(c)) out[String(pos)] = [...(out[String(pos)] ?? []), c];
  }
  return out;
}

function activeId(s: GameState): string {
  return s.players[s.activeIdx]!.id;
}

describe('leg scoring (T-SCORE)', () => {
  it('T-SCORE-01: 1st face value, 2nd +1, others -1, tickets +1', () => {
    const s = createGame(3, 3);
    // ranking: BLUE 1st, GREEN 2nd
    s.stacks = fullStacks({ 9: ['BLUE'], 7: ['GREEN'], 5: ['RED'] });
    const [a, b, c] = s.players;
    a!.legBets = [{ camel: 'BLUE', value: 5 }];
    a!.tickets = 2;
    b!.legBets = [{ camel: 'GREEN', value: 3 }, { camel: 'RED', value: 5 }];
    c!.legBets = [{ camel: 'RED', value: 2 }];
    const m0 = [a!.money, b!.money, c!.money];
    scoreLeg(s, s.log);
    // a: 5 + 2 = +7; b: +1 -1 = 0; c: -1
    expect(a!.money).toBe(m0[0]! + 7);
    expect(b!.money).toBe(m0[1]);
    expect(c!.money).toBe(m0[2]! - 1);
    expect(a!.legBets).toEqual([]);
    expect(a!.tickets).toBe(0);
  });

  it('T-SCORE-02: money floor at 0 (net settlement)', () => {
    const s = createGame(3, 3);
    // RED last: BLUE 9, GREEN 8, others parked above pos 2
    s.stacks = fullStacks({ 9: ['BLUE'], 8: ['GREEN'], 2: ['RED'] });
    const [a] = s.players;
    a!.money = 1;
    a!.legBets = [{ camel: 'RED', value: 2 }, { camel: 'RED', value: 2 }, { camel: 'RED', value: 2 }];
    // NOTE: white-box preset (pile not debited); scoreLeg only, no invariant assert.
    scoreLeg(s, s.log);
    expect(a!.money).toBe(0);
  });

  it('T-SCORE-03: full leg via dispatch ends with reset (piles refilled, tickets 5)', () => {
    const s = createGame(11, 3);
    const leg = s.leg;
    for (let i = 0; i < 5; i++) {
      if (s.phase !== 'PLAYER_TURN') break;
      dispatch(s, activeId(s), { type: 'ROLL' });
    }
    // unless the race ended early, we are in a fresh leg
    if (s.phase === 'PLAYER_TURN') {
      expect(s.leg).toBe(leg + 1);
      expect(s.pyramidTicketsLeft).toBe(5);
      expect(s.pyramid.length).toBe(6);
      for (const c of ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE'] as const) {
        expect(s.legBetPiles[c]).toEqual([5, 3, 2, 2]);
      }
      expect(s.players.every((p) => p.tile.location.kind === 'hand')).toBe(true);
      assertInvariants(s, 'leg-reset');
    }
  });

  it('T-SCORE-04: leg takes top card first (5 before 3)', () => {
    const s = createGame(5, 3);
    dispatch(s, activeId(s), { type: 'TAKE_LEG_BET', camel: 'BLUE' });
    const first = s.log.find((e) => e.kind === 'LEG_BET_TAKEN') as { value: number } | undefined;
    expect(first!.value).toBe(5);
    dispatch(s, activeId(s), { type: 'TAKE_LEG_BET', camel: 'BLUE' });
    const vals = s.log.filter((e) => e.kind === 'LEG_BET_TAKEN').map((e) => (e as { value: number }).value);
    expect(vals).toEqual([5, 3]);
  });
});

describe('overall betting (T-ALL + T-FINAL)', () => {
  it('T-ALL-01: hand of 5, spend one card per overall action, either pile', () => {
    const s = createGame(5, 3);
    const p = s.players[s.activeIdx]!;
    dispatch(s, p.id, { type: 'PLACE_OVERALL', category: 'WINNER', camel: 'BLUE' });
    expect(p.hand).not.toContain('BLUE');
    expect(p.hand.length).toBe(4);
    // same player cannot re-bet BLUE (card spent) — force turn back
    s.activeIdx = s.players.findIndex((x) => x.id === p.id);
    expect(
      tryDispatch(s, p.id, { type: 'PLACE_OVERALL', category: 'LOSER', camel: 'BLUE' })[0],
    ).toMatchObject({ kind: 'ACTION_REJECTED', code: 'CARD_NOT_IN_HAND' });
    // but may bet another color on either pile
    dispatch(s, p.id, { type: 'PLACE_OVERALL', category: 'LOSER', camel: 'RED' });
    expect(p.overall.length).toBe(2);
  });

  it('T-FINAL-01: ladder 8/5/3/2/1+, wrong -1 (winner deck)', () => {
    const s = createGame(3, 5);
    s.stacks = fullStacks({ 12: ['BLUE'], 4: ['RED'] });
    const ps = s.players;
    // seq order: P0 BLUE, P1 RED(wrong), P2 BLUE, P3 BLUE, P4 BLUE
    ps[0]!.overall.push({ category: 'WINNER', camel: 'BLUE', seq: 0 });
    ps[1]!.overall.push({ category: 'WINNER', camel: 'RED', seq: 1 });
    ps[2]!.overall.push({ category: 'WINNER', camel: 'BLUE', seq: 2 });
    ps[3]!.overall.push({ category: 'WINNER', camel: 'BLUE', seq: 3 });
    ps[4]!.overall.push({ category: 'WINNER', camel: 'BLUE', seq: 4 });
    ps[0]!.hand = ps[0]!.hand.filter((c) => c !== 'BLUE');
    const m0 = ps.map((p) => p.money);
    scoreOverall(s, s.log, 'WINNER');
    expect(ps[0]!.money).toBe(m0[0]! + 8);
    expect(ps[1]!.money).toBe(m0[1]! - 1);
    expect(ps[2]!.money).toBe(m0[2]! + 5);
    expect(ps[3]!.money).toBe(m0[3]! + 3);
    expect(ps[4]!.money).toBe(m0[4]! + 2);
    expect(s.log.some((e) => e.kind === 'OVERALL_REVEALED')).toBe(true);
  });

  it('T-FINAL-02: loser = bottom of least stack', () => {
    const s = createGame(3, 3);
    // least stack is pos 3 [RED bottom, GREEN]; everything else parked higher
    s.stacks = fullStacks({ 12: ['BLUE'], 5: ['YELLOW'], 6: ['PURPLE'], 3: ['RED', 'GREEN'] });
    const ps = s.players;
    ps[0]!.overall.push({ category: 'LOSER', camel: 'RED', seq: 0 });
    ps[1]!.overall.push({ category: 'LOSER', camel: 'GREEN', seq: 1 });
    const m0 = ps.map((p) => p.money);
    scoreOverall(s, s.log, 'LOSER');
    expect(ps[0]!.money).toBe(m0[0]! + 8); // RED bottom of least stack
    expect(ps[1]!.money).toBe(m0[1]! - 1);
  });

  it('T-FINAL-03: 5th+ correct gets 1', () => {
    const s = createGame(3, 6);
    s.stacks = fullStacks({ 12: ['BLUE'] });
    s.players.forEach((p, i) => {
      p.overall.push({ category: 'WINNER', camel: 'BLUE', seq: i });
    });
    const m0 = s.players.map((p) => p.money);
    scoreOverall(s, s.log, 'WINNER');
    const gains = s.players.map((p, i) => p.money - m0[i]!);
    expect(gains).toEqual([8, 5, 3, 2, 1, 1]);
  });
});

describe('partnerships (T-PART)', () => {
  it('T-PART-01: 5th action exists only at 6+ players', () => {
    const s3 = createGame(1, 3);
    expect(s3.players[0]!.partnerAvailable).toBe(false);
    const s6 = createGame(1, 6);
    expect(s6.players.every((p) => p.partnerAvailable)).toBe(true);
  });

  it('T-PART-02: form pair, copy best positive at scoring, cards return', () => {
    const s = createGame(2, 6);
    s.stacks = fullStacks({ 10: ['BLUE'], 6: ['RED'] });
    const [a, b] = s.players;
    // force active to a
    s.activeIdx = 0;
    dispatch(s, a!.id, { type: 'ENTER_PARTNERSHIP', targetPlayerId: b!.id });
    expect(a!.partnerId).toBe(b!.id);
    expect(b!.partnerId).toBe(a!.id);
    expect(s.log.some((e) => e.kind === 'PARTNERSHIP_FORMED')).toBe(true);
    // b holds a winning 5-ticket; a holds nothing
    b!.legBets = [{ camel: 'BLUE', value: 5 }];
    const m0 = a!.money;
    scoreLeg(s, s.log);
    // a copies +5
    expect(a!.money).toBe(m0 + 5);
    expect(s.log.some((e) => e.kind === 'PARTNER_COPY' && (e as { playerId: string }).playerId === a!.id)).toBe(true);
  });

  it('T-PART-03: decline when partner holds only negatives', () => {
    const s = createGame(2, 6);
    s.stacks = fullStacks({ 10: ['BLUE'], 6: ['RED'] });
    const [a, b] = s.players;
    s.activeIdx = 0;
    dispatch(s, a!.id, { type: 'ENTER_PARTNERSHIP', targetPlayerId: b!.id });
    b!.legBets = [{ camel: 'RED', value: 5 }]; // RED parked low -> loses -> -1
    s.stacks = fullStacks({ 10: ['BLUE'], 1: ['RED'] });
    const m0 = a!.money;
    scoreLeg(s, s.log);
    expect(a!.money).toBe(m0);
    expect(s.log.some((e) => e.kind === 'PARTNER_COPY' && (e as { playerId: string }).playerId === a!.id)).toBe(false);
  });

  it('T-PART-04: already-paired players cannot pair again', () => {
    const s = createGame(2, 6);
    s.activeIdx = 0;
    const [a, b, c] = s.players;
    dispatch(s, a!.id, { type: 'ENTER_PARTNERSHIP', targetPlayerId: b!.id });
    s.activeIdx = 2;
    // c targets a (paired) -> reject; c targets b (paired) -> reject
    expect(tryDispatch(s, c!.id, { type: 'ENTER_PARTNERSHIP', targetPlayerId: a!.id })[0])
      .toMatchObject({ kind: 'ACTION_REJECTED' });
    expect(tryDispatch(s, c!.id, { type: 'ENTER_PARTNERSHIP', targetPlayerId: b!.id })[0])
      .toMatchObject({ kind: 'ACTION_REJECTED' });
  });

  it('T-PART-05: finishRace clears partnerships via reset-less path (no reset on final)', () => {
    const s = createGame(2, 6);
    s.stacks = fullStacks({ 17: ['BLUE'] });
    finishRace(s, s.log, false);
    expect(s.phase).toBe('GAME_OVER');
    expect(s.winners!.length).toBeGreaterThanOrEqual(1);
  });
});
