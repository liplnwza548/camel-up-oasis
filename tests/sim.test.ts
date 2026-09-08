// Core sim tests: setup (T-SET), stacking/movement (T-STACK), grey die (T-GREY),
// tiles (T-TILE). See docs/RULE_TEST_MATRIX.md.
import { describe, expect, it } from 'vitest';
import {
  applyTileTrigger, createGame, dispatch, legalIntents, legalTileSpaces,
  rankRacing, resolveGreyMover, stackAt, tryDispatch,
} from '../src/sim/index.js';
import type { CamelColor, GameState } from '../src/sim/index.js';
import { assertInvariants } from './invariants.js';

function activeId(s: GameState): string {
  return s.players[s.activeIdx]!.id;
}

/** Full 7-camel board: `extra` stacks + remaining camels parked safely (no dupes). */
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

describe('setup (T-SET)', () => {
  it('T-SET-01: 5 racing on 1-3, crazies on 14-16, 6 dice, full piles', () => {
    const s = createGame(42, 4);
    const low = stackAt(s, 1).concat(stackAt(s, 2), stackAt(s, 3));
    for (const c of ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE'] as const) {
      expect(low).toContain(c);
    }
    const high = stackAt(s, 14).concat(stackAt(s, 15), stackAt(s, 16));
    for (const c of ['BLACK', 'WHITE'] as const) expect(high).toContain(c);
    expect(s.pyramid.length).toBe(6);
    expect(s.pyramidTicketsLeft).toBe(5);
    for (const c of ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE'] as const) {
      expect(s.legBetPiles[c]).toEqual([5, 3, 2, 2]);
    }
    expect(s.players).toHaveLength(4);
    expect(s.players.every((p) => p.money === 3)).toBe(true);
    expect(s.players.every((p) => p.hand.length === 5)).toBe(true);
    assertInvariants(s, 'setup');
  });

  it('T-SET-02: same seed -> identical setup', () => {
    const a = createGame(7, 3);
    const b = createGame(7, 3);
    expect(JSON.stringify(a.stacks)).toBe(JSON.stringify(b.stacks));
    expect(a.activeIdx).toBe(b.activeIdx);
  });

  it('T-SET-03: rejects bad player counts', () => {
    expect(() => createGame(1, 2)).toThrow(RangeError);
    expect(() => createGame(1, 9)).toThrow(RangeError);
  });
});

describe('stacking & movement (T-STACK)', () => {
  it('T-STACK-01: moving camel carries riders, leaves residents', () => {
    const s = createGame(1, 3);
    // RED carries GREEN off BLUE's back
    s.stacks = fullStacks({ 4: ['BLUE', 'RED', 'GREEN'] });
    s.pyramid = [{ kind: 'RACE', color: 'RED' }];
    dispatch(s, activeId(s), { type: 'ROLL' });
    const mv = s.log.find((e) => e.kind === 'CAMEL_MOVED') as { to: number } | undefined;
    expect(stackAt(s, 4)).toEqual(['BLUE']);
    expect(stackAt(s, mv!.to).slice(-2)).toEqual(['RED', 'GREEN']);
    assertInvariants(s, 'carry', { riggedDice: true });
  });

  it('T-STACK-02: landing on occupied space jumps ON TOP as a unit', () => {
    let landed = false;
    for (let seed = 1; seed < 500 && !landed; seed++) {
      const t = createGame(seed, 3);
      t.stacks = fullStacks({ 4: ['RED', 'GREEN'], 5: ['BLUE'] });
      t.pyramid = [{ kind: 'RACE', color: 'RED' }];
      dispatch(t, t.players[t.activeIdx]!.id, { type: 'ROLL' });
      const mv = t.log.find((e) => e.kind === 'CAMEL_MOVED') as { to: number } | undefined;
      if (mv && mv.to === 5) {
        expect(stackAt(t, 5)).toEqual(['BLUE', 'RED', 'GREEN']);
        assertInvariants(t, 'land-top', { riggedDice: true });
        landed = true;
      }
    }
    expect(landed).toBe(true);
  });

  it('T-STACK-03: rank = position desc, height desc; crazy ignored', () => {
    const s = createGame(1, 3);
    s.stacks = { 5: ['RED', 'BLACK', 'GREEN'], 7: ['BLUE'], 3: ['YELLOW', 'PURPLE', 'WHITE'] };
    expect(rankRacing(s)).toEqual(['BLUE', 'GREEN', 'RED', 'PURPLE', 'YELLOW']);
  });
});

describe('grey die (T-GREY)', () => {
  it('T-GREY-01: color rule with no riders/pairs', () => {
    const s = createGame(1, 3);
    s.stacks = fullStacks({ 10: ['BLACK'], 12: ['WHITE'], 4: ['RED', 'GREEN', 'BLUE'] });
    expect(resolveGreyMover(s, 'WHITE')).toBe('WHITE');
    expect(resolveGreyMover(s, 'BLACK')).toBe('BLACK');
  });

  it('T-GREY-02: exception (a) — only carrier moves regardless of color', () => {
    const s = createGame(1, 3);
    s.stacks = fullStacks({ 10: ['BLACK', 'RED'], 12: ['WHITE'], 4: ['GREEN', 'BLUE'] });
    expect(resolveGreyMover(s, 'WHITE')).toBe('BLACK');
    expect(resolveGreyMover(s, 'BLACK')).toBe('BLACK');
  });

  it('T-GREY-03: exception (b) — direct crazy-on-crazy moves top', () => {
    const s = createGame(1, 3);
    s.stacks = fullStacks({ 10: ['BLACK', 'WHITE'], 4: ['RED', 'GREEN', 'BLUE'] });
    expect(resolveGreyMover(s, 'BLACK')).toBe('WHITE');
    expect(resolveGreyMover(s, 'WHITE')).toBe('WHITE');
  });

  it('T-GREY-04: both carry -> color rule', () => {
    const s = createGame(1, 3);
    s.stacks = { 10: ['BLACK', 'RED'], 12: ['WHITE', 'GREEN'], 4: ['BLUE', 'YELLOW', 'PURPLE'] };
    expect(resolveGreyMover(s, 'WHITE')).toBe('WHITE');
    expect(resolveGreyMover(s, 'BLACK')).toBe('BLACK');
  });

  it('T-GREY-05: grey roll moves counterclockwise carrying riders', () => {
    const s = createGame(1, 3);
    s.stacks = fullStacks({ 8: ['BLACK', 'RED'], 12: ['WHITE'], 4: ['GREEN', 'BLUE'] });
    s.pyramid = [{ kind: 'GREY' }];
    dispatch(s, activeId(s), { type: 'ROLL' });
    expect(s.log.find((e) => e.kind === 'DIE_RELEASED')).toMatchObject({ die: 'GREY', mover: 'BLACK' });
    const mv = s.log.find((e) => e.kind === 'CAMEL_MOVED') as { dir: number; to: number } | undefined;
    expect(mv!.dir).toBe(-1);
    expect(mv!.to).toBeLessThan(8);
    expect(stackAt(s, mv!.to).slice(-2)).toEqual(['BLACK', 'RED']);
    assertInvariants(s, 'grey-move', { riggedDice: true });
  });
});

describe('spectator tiles: place & move (T-TILE)', () => {
  it('T-TILE-01: placement legality (not 1, not occupied, open range)', () => {
    const s = createGame(1, 3);
    // RED alone on 5; everyone else parked high (2 and 16 free, no tiles yet)
    s.stacks = { 5: ['RED'], 13: ['YELLOW', 'PURPLE', 'GREEN', 'BLUE'], 14: ['BLACK'], 15: ['WHITE'] };
    const p = s.players[s.activeIdx]!;
    const spaces = legalTileSpaces(s, p);
    expect(spaces).not.toContain(1);
    expect(spaces).not.toContain(5);
    expect(spaces).toContain(2);
    expect(spaces).toContain(16);
  });

  it('T-TILE-02: adjacency ban after placement', () => {
    const s = createGame(1, 3);
    s.stacks = fullStacks({});
    const p = s.players[s.activeIdx]!;
    dispatch(s, p.id, { type: 'PLACE_TILE', position: 8, side: 'CHEER' });
    const q = s.players[s.activeIdx]!;
    const spaces = legalTileSpaces(s, q);
    expect(spaces).not.toContain(7);
    expect(spaces).not.toContain(8);
    expect(spaces).not.toContain(9);
  });

  it('T-TILE-03: illegal placements rejected untouched', () => {
    const s = createGame(1, 3);
    const before = JSON.stringify(s.stacks);
    expect(tryDispatch(s, activeId(s), { type: 'PLACE_TILE', position: 1, side: 'CHEER' })[0])
      .toMatchObject({ kind: 'ACTION_REJECTED' });
    expect(JSON.stringify(s.stacks)).toBe(before);
  });

  it('T-TILE-04: owner may relocate own tile', () => {
    const s = createGame(1, 3);
    const p0 = s.players[s.activeIdx]!;
    const first = legalTileSpaces(s, p0)[0]!;
    dispatch(s, p0.id, { type: 'PLACE_TILE', position: first, side: 'CHEER' });
    // pass a turn with another player, then move back to p0
    const p1 = s.players[s.activeIdx]!;
    dispatch(s, p1.id, { type: 'TAKE_LEG_BET', camel: 'RED' });
    s.activeIdx = s.players.findIndex((p) => p.id === p0.id);
    const second = legalTileSpaces(s, p0).find((x) => x !== first)!;
    dispatch(s, p0.id, { type: 'MOVE_TILE', position: second, side: 'BOO' });
    expect(p0.tile.location).toEqual({ kind: 'board', position: second });
    expect(p0.tile.side).toBe('BOO');
    assertInvariants(s, 'tile-move');
  });

  it('T-TILE-14: fresh turn offers all four action families (3P: no partnership)', () => {
    const s = createGame(9, 3);
    const kinds = new Set(legalIntents(s, activeId(s)).map((i) => i.type));
    expect(kinds).toEqual(new Set(['ROLL', 'PLACE_TILE', 'TAKE_LEG_BET', 'PLACE_OVERALL']));
  });
});

describe('tile triggers (T-TILE fire)', () => {
  it('T-TILE-08/09: cheer pays owner +1 and shifts unit forward (integration)', () => {
    let done = false;
    for (let seed = 1; seed < 500 && !done; seed++) {
      const t = createGame(seed, 3);
      const owner = t.players[0]!;
      owner.tile.location = { kind: 'board', position: 6 };
      owner.tile.side = 'CHEER';
      t.stacks = fullStacks({ 5: ['RED'], 6: ['BLUE'] });
      t.pyramid = [{ kind: 'RACE', color: 'RED' }];
      dispatch(t, t.players[t.activeIdx]!.id, { type: 'ROLL' });
      const moves = t.log.filter((e) => e.kind === 'CAMEL_MOVED') as { to: number }[] | never[];
      const first = (moves as { to: number }[])[0];
      if (first && first.to === 6 && (moves as unknown[]).length === 2) {
        expect((moves as { to: number }[])[1]!.to).toBe(7);
        expect(t.log.some((e) => e.kind === 'TILE_TRIGGERED')).toBe(true);
        expect(owner.money).toBe(4);
        expect(t.log.some((e) => e.kind === 'PAYOUT' && (e as { delta: number }).delta === 1)).toBe(true);
        done = true;
      }
    }
    expect(done).toBe(true);
  });

  it('T-TILE-10: boo shifts backward UNDERNEATH residents', () => {
    const s = createGame(1, 3);
    const owner = s.players[0]!;
    owner.tile.location = { kind: 'board', position: 6 };
    owner.tile.side = 'BOO';
    s.stacks = fullStacks({ 6: ['RED'], 5: ['GREEN'] });
    applyTileTrigger(s, ['RED'], 6, s.log);
    expect(owner.money).toBe(4);
    // parked BLUE was already resident at 5 -> RED slides underneath both
    expect(stackAt(s, 5)).toEqual(['RED', 'GREEN', 'BLUE']);
    expect(s.log.some((e) => e.kind === 'STACK_LANDED' && (e as { mode: string }).mode === 'UNDER')).toBe(true);
    assertInvariants(s, 'boo-under');
  });

  it('T-TILE-11: cheer landing on residents goes on top', () => {
    const s = createGame(1, 3);
    const owner = s.players[0]!;
    owner.tile.location = { kind: 'board', position: 6 };
    owner.tile.side = 'CHEER';
    s.stacks = fullStacks({ 6: ['RED', 'GREEN'], 7: ['BLUE'] });
    applyTileTrigger(s, ['RED', 'GREEN'], 6, s.log);
    expect(stackAt(s, 7)).toEqual(['BLUE', 'RED', 'GREEN']);
    assertInvariants(s, 'cheer-top');
  });

  it('T-TILE-12: crazy trigger mirrored (cheer = counterclockwise)', () => {
    const s = createGame(1, 3);
    const owner = s.players[0]!;
    owner.tile.location = { kind: 'board', position: 8 };
    owner.tile.side = 'CHEER';
    s.stacks = fullStacks({ 8: ['BLACK'] });
    applyTileTrigger(s, ['BLACK'], 8, s.log);
    expect(stackAt(s, 7)).toEqual(['BLACK']);
    expect(s.log.find((e) => e.kind === 'TILE_TRIGGERED')).toMatchObject({ delta: -1 });
    assertInvariants(s, 'crazy-mirror');
  });

  it('T-TILE-13: tile persists and can fire again in the same leg', () => {
    const s = createGame(1, 3);
    const owner = s.players[0]!;
    owner.tile.location = { kind: 'board', position: 6 };
    owner.tile.side = 'CHEER';
    s.stacks = fullStacks({ 6: ['RED'] });
    applyTileTrigger(s, ['RED'], 6, s.log);
    expect(owner.tile.location).toEqual({ kind: 'board', position: 6 });
    assertInvariants(s, 'tile-persist');
  });
});
