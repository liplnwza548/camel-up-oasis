// Edges: race end (T-END), illegal intents (T-ILL), determinism (T-DET).
import { describe, expect, it } from 'vitest';
import {
  createGame, dispatch, hashState, legalIntents, load, publicView,
  replay, save, stackAt, tryDispatch,
} from '../src/sim/index.js';
import type { CamelColor, GameState, Intent } from '../src/sim/index.js';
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

describe('race end (T-END)', () => {
  it('T-END-01: crossing finish clockwise ends race with full scoring', () => {
    const s = createGame(4, 3);
    s.stacks = fullStacks({ 16: ['RED'] });
    s.pyramid = [{ kind: 'RACE', color: 'RED' }];
    const p = s.players[s.activeIdx]!;
    // debit pile properly (white-box) so conservation holds
    s.legBetPiles.RED = [3, 2, 2];
    p.legBets = [{ camel: 'RED', value: 5 }];
    dispatch(s, p.id, { type: 'ROLL' });
    expect(s.phase).toBe('GAME_OVER');
    expect(s.ranking![0]).toBe('RED');
    expect(s.log.some((e) => e.kind === 'RACE_FINISHED')).toBe(true);
    expect(s.log.some((e) => e.kind === 'GAME_OVER')).toBe(true);
    expect(s.byBackwardCross).toBe(false);
    // tail leg scoring paid the RED bet before overall
    expect(p.money).toBeGreaterThan(3);
    assertInvariants(s, 'gameover');
  });

  it('T-END-02: backward crossing (<1) ends race; carried camels rank last', () => {
    const s = createGame(4, 3);
    // BLACK carries RED at space 1 -> any grey roll moves BLACK back
    s.stacks = fullStacks({ 1: ['BLACK', 'RED'] });
    // ensure WHITE carries nothing and no pairs: WHITE parked @15 alone
    s.pyramid = [{ kind: 'GREY' }];
    dispatch(s, activeId(s), { type: 'ROLL' });
    expect(s.log.find((e) => e.kind === 'DIE_RELEASED')).toMatchObject({ mover: 'BLACK' });
    expect(s.phase).toBe('GAME_OVER');
    expect(s.byBackwardCross).toBe(true);
    expect(s.ranking![s.ranking!.length - 1]).toBe('RED');
  });

  it('T-END-03: oasis shift across the line finishes the race', () => {
    let done = false;
    for (let seed = 1; seed < 1000 && !done; seed++) {
      const t = createGame(seed, 3);
      const owner = t.players[0]!;
      owner.tile.location = { kind: 'board', position: 16 };
      owner.tile.side = 'CHEER';
      t.stacks = fullStacks({ 15: ['RED'], 16: [] as CamelColor[] });
      // remove accidental residents at 16: fullStacks parked nothing at 16. RED must roll 1.
      t.pyramid = [{ kind: 'RACE', color: 'RED' }];
      dispatch(t, t.players[t.activeIdx]!.id, { type: 'ROLL' });
      const mv = t.log.filter((e) => e.kind === 'CAMEL_MOVED') as { to: number }[];
      if (mv[0] && mv[0].to === 16 && mv.length === 2) {
        expect(t.phase).toBe('GAME_OVER');
        expect(t.byBackwardCross).toBe(false);
        done = true;
      }
    }
    expect(done).toBe(true);
  });

  it('T-END-04: game always terminates under random play (no deadlock)', () => {
    let turns = 0;
    const s = createGame(99, 5);
    let prng = 12345;
    const rnd = (n: number): number => {
      prng = (Math.imul(prng, 1103515245) + 12345) & 0x7fffffff;
      return prng % n;
    };
    while (s.phase !== 'GAME_OVER' && turns < 5000) {
      const opts = legalIntents(s, activeId(s));
      expect(opts.length).toBeGreaterThan(0);
      dispatch(s, activeId(s), opts[rnd(opts.length)]!);
      turns++;
    }
    expect(s.phase).toBe('GAME_OVER');
    expect(s.winners!.length).toBeGreaterThanOrEqual(1);
  });
});

describe('illegal intents (T-ILL)', () => {
  it('T-ILL: each rejection leaves game state untouched (log gains ACTION_REJECTED only)', () => {
    const s = createGame(1, 3);
    const pid = activeId(s);
    const other = s.players.find((p) => p.id !== pid)!.id;
    // arrange illegal preconditions first...
    s.legBetPiles.RED = [];
    const p = s.players[s.activeIdx]!;
    p.hand = p.hand.filter((c) => c !== 'BLUE');
    p.tile.location = { kind: 'board', position: 8 };
    // ...then snapshot, then reject, then compare
    const logLen = s.log.length;
    const core = (): string => JSON.stringify({ ...s, log: [] });
    const snap = core();
    // out of turn
    expect(tryDispatch(s, other, { type: 'ROLL' })[0]).toMatchObject({ code: 'NOT_YOUR_TURN' });
    // empty pile
    expect(tryDispatch(s, pid, { type: 'TAKE_LEG_BET', camel: 'RED' })[0])
      .toMatchObject({ code: 'PILE_EMPTY' });
    // spent card
    expect(tryDispatch(s, pid, { type: 'PLACE_OVERALL', category: 'WINNER', camel: 'BLUE' })[0])
      .toMatchObject({ code: 'CARD_NOT_IN_HAND' });
    // crazy has no card by type system; runtime double-check via cast
    expect(tryDispatch(s, pid, {
      type: 'PLACE_OVERALL', category: 'WINNER', camel: 'BLACK' as never,
    })[0]).toMatchObject({ code: 'CARD_NOT_IN_HAND' });
    // partnership below 6 players
    expect(tryDispatch(s, pid, { type: 'ENTER_PARTNERSHIP', targetPlayerId: other })[0])
      .toMatchObject({ code: 'PARTNERSHIP_NA' });
    // tile noop
    expect(tryDispatch(s, pid, { type: 'MOVE_TILE', position: 8, side: 'CHEER' })[0])
      .toMatchObject({ code: 'TILE_NOOP' });
    expect(core()).toBe(snap);
    expect(s.log.length).toBeGreaterThan(logLen); // rejections are logged, state isn't
  });

  it('T-ILL-12: post-game dispatches rejected', () => {
    const s = createGame(4, 3);
    s.stacks = fullStacks({ 16: ['RED'] });
    s.pyramid = [{ kind: 'RACE', color: 'RED' }];
    dispatch(s, activeId(s), { type: 'ROLL' });
    expect(s.phase).toBe('GAME_OVER');
    expect(tryDispatch(s, s.players[0]!.id, { type: 'ROLL' })[0])
      .toMatchObject({ code: 'WRONG_PHASE' });
    expect(legalIntents(s, s.players[0]!.id)).toEqual([]);
  });
});

describe('determinism & serialization (T-DET)', () => {
  function playRandom(seed: number, players: number): { s: GameState; rec: { by: string; intent: Intent }[] } {
    const s = createGame(seed, players);
    const rec: { by: string; intent: Intent }[] = [];
    let prng = seed * 31 + 7;
    const rnd = (n: number): number => {
      prng = (Math.imul(prng, 1103515245) + 12345) & 0x7fffffff;
      return prng % n;
    };
    let guard = 0;
    while (s.phase !== 'GAME_OVER' && guard++ < 5000) {
      const by = activeId(s);
      const opts = legalIntents(s, by);
      const intent = opts[rnd(opts.length)]!;
      rec.push({ by, intent });
      dispatch(s, by, intent);
    }
    return { s, rec };
  }

  it('T-DET-01: same seed+policy -> identical save hash', () => {
    const a = playRandom(31337, 4);
    const b = playRandom(31337, 4);
    expect(a.s.phase).toBe('GAME_OVER');
    expect(hashState(a.s)).toBe(hashState(b.s));
  });

  it('T-DET-02: save/load round-trip byte-stable', () => {
    const { s } = playRandom(777, 5);
    expect(load(save(s))).toEqual(s);
    expect(save(load(save(s)))).toBe(save(s));
    // mid-game snapshot too
    const m = createGame(12, 3);
    dispatch(m, activeId(m), { type: 'ROLL' });
    expect(save(load(save(m)))).toBe(save(m));
  });

  it('T-DET-03: replay(seed, intents) == live save', () => {
    const { rec } = playRandom(555, 3);
    const live = playRandom(555, 3);
    const r = replay(555, 3, rec);
    expect(r.hash).toBe(hashState(live.s));
  });

  it('T-DET-04: publicView masks hands + overall colors pre-reveal', () => {
    const s = createGame(1, 3);
    const me = s.players[0]!.id;
    dispatch(s, activeId(s), { type: 'TAKE_LEG_BET', camel: 'RED' });
    const v = publicView(s, me);
    for (const p of v.players) {
      if (p.id !== me) expect(p.hand).toEqual([]);
    }
    // place an overall bet then check masking
    s.activeIdx = s.players.findIndex((p) => p.id === me);
    dispatch(s, me, { type: 'PLACE_OVERALL', category: 'WINNER', camel: 'BLUE' });
    const v2 = publicView(s, me);
    const mine = v2.players.find((p) => p.id === me)!;
    expect(mine.overall[0]).toMatchObject({ camel: 'BLUE' });
    expect(v2.log.some((e) => e.kind === 'OVERALL_PLACED')).toBe(true);
  });

  it('T-DET-05: stackAt sanity + fullStacks helper parks all camels', () => {
    const s = createGame(1, 3);
    s.stacks = fullStacks({ 9: ['RED', 'GREEN'] });
    expect(stackAt(s, 9)).toEqual(['RED', 'GREEN']);
    expect(stackAt(s, 99)).toEqual([]);
    assertInvariants(s, 'helper');
  });
});
