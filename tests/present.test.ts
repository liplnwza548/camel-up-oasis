// Presentation planner tests (Phase 6): pure, deterministic, no WebGL.
// Golden scenarios A–H use REAL sim events (dispatch/score fns on crafted
// boards) + REAL targets (projectCamels): known input -> known sim state ->
// expected presentation plan whose targets equal the sim projection.
import { describe, expect, it } from 'vitest';
import { planPresentation } from '../src/renderer/present.js';
import type { Targets } from '../src/renderer/present.js';
import { projectCamels } from '../src/renderer/project.js';
import { TweenEngine } from '../src/renderer/tween.js';
import { AudioEngine } from '../src/renderer/audio.js';
import {
  createGame, dispatch,
} from '../src/sim/index.js';
import { scoreLeg } from '../src/sim/scoring.js';
import type { CamelColor, GameEvent, GameState } from '../src/sim/index.js';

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

function targetsOf(s: GameState): Targets {
  const m = new Map(projectCamels(s).map((p) => [p.color, { world: p.world, rotY: p.rotY }]));
  return { get: (c: CamelColor) => m.get(c) };
}

function activeId(s: GameState): string {
  return s.players[s.activeIdx]!.id;
}

/** Forced single-die roll; returns the committed events. */
function rollForced(s: GameState, die: { kind: 'RACE'; color: 'RED' } | { kind: 'GREY' }): GameEvent[] {
  s.pyramid = [die as never];
  const before = s.log.length;
  dispatch(s, activeId(s), { type: 'ROLL' });
  return s.log.slice(before);
}

describe('planner basics', () => {
  it('empty events -> empty plan, no shot', () => {
    const s = createGame(1, 3);
    const plan = planPresentation([], targetsOf(s), { fast: false, reducedMotion: false });
    expect(plan.beats).toEqual([]);
    expect(plan.shot).toBe('none');
  });

  it('deterministic: same input -> identical plan', () => {
    const s = createGame(5, 3);
    s.stacks = fullStacks({ 4: ['RED'] });
    const ev = rollForced(s, { kind: 'RACE', color: 'RED' });
    const a = planPresentation(ev, targetsOf(s), { fast: false, reducedMotion: false });
    const b = planPresentation(ev, targetsOf(s), { fast: false, reducedMotion: false });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('fast shrinks estimate; reduced motion collapses shot + shake', () => {
    const s = createGame(5, 3);
    s.stacks = fullStacks({ 16: ['RED'] });
    s.pyramid = [{ kind: 'RACE', color: 'RED' }];
    const before = s.log.length;
    dispatch(s, activeId(s), { type: 'ROLL' });
    const ev = s.log.slice(before);
    expect(ev.some((e) => e.kind === 'RACE_FINISHED')).toBe(true);
    const n = planPresentation(ev, targetsOf(s), { fast: false, reducedMotion: false });
    const f = planPresentation(ev, targetsOf(s), { fast: true, reducedMotion: false });
    const r = planPresentation(ev, targetsOf(s), { fast: false, reducedMotion: true });
    expect(f.estMs).toBeLessThan(n.estMs);
    expect(r.shot).toBe('none');
    expect(r.beats.some((b) => b.kind === 'shake')).toBe(false);
    expect(n.shot).toBe('finish'); // camera priority: finish wins
  });

  it('targets always equal the sim projection (skip-safe by construction)', () => {
    const s = createGame(9, 4);
    s.stacks = fullStacks({ 8: ['BLACK', 'RED', 'GREEN'] });
    const ev = rollForced(s, { kind: 'GREY' });
    const t = targetsOf(s);
    const proj = projectCamels(s);
    for (const p of proj) {
      expect(t.get(p.color)).toEqual({ world: p.world, rotY: p.rotY });
    }
    const plan = planPresentation(ev, t, { fast: false, reducedMotion: false });
    expect(plan.beats.some((b) => b.kind === 'move')).toBe(true);
  });
});

describe('golden presentation scenarios A-H', () => {
  it('A. normal camel movement', () => {
    const s = createGame(11, 3);
    s.stacks = fullStacks({ 8: ['RED'] }); // pos 8: no parking collision -> rides alone
    const ev = rollForced(s, { kind: 'RACE', color: 'RED' });
    expect(ev[0]?.kind).toBe('PYRAMID_TICKET_TAKEN');
    expect(ev[1]).toMatchObject({ kind: 'DIE_RELEASED', die: 'RED' });
    const mv = ev.find((e) => e.kind === 'CAMEL_MOVED')!;
    expect(mv).toMatchObject({ mover: 'RED', dir: 1 });
    const plan = planPresentation(ev, targetsOf(s), { fast: false, reducedMotion: false });
    expect(plan.shot).toBe('dice');
    const moves = plan.beats.filter((b) => b.kind === 'move');
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ items: [{ color: 'RED' }] });
  });

  it('B. three-camel stack movement (unit travels together)', () => {
    const s = createGame(12, 3);
    s.stacks = fullStacks({ 4: ['BLUE', 'RED', 'GREEN'] });
    const ev = rollForced(s, { kind: 'RACE', color: 'RED' });
    const mv = ev.find((e) => e.kind === 'CAMEL_MOVED') as { carried: CamelColor[] } | undefined;
    // RED may not be the drawn mover under every seed path — force via pyramid:
    // pyramid is forced RED, so mover is RED carrying GREEN.
    expect(mv).toMatchObject({ mover: 'RED', carried: ['GREEN'] });
    const plan = planPresentation(ev, targetsOf(s), { fast: false, reducedMotion: false });
    const moves = plan.beats.filter((b) => b.kind === 'move');
    const colors = moves.flatMap((b) => (b as { items: { color: string }[] }).items.map((i) => i.color));
    expect(colors).toContain('RED');
    expect(colors).toContain('GREEN');
    expect(colors).not.toContain('BLUE'); // resident stays
  });

  it('C. crazy camel movement (counterclockwise)', () => {
    const s = createGame(13, 3);
    s.stacks = fullStacks({ 8: ['BLACK', 'RED'], 12: ['WHITE'] });
    const ev = rollForced(s, { kind: 'GREY' });
    expect(ev.find((e) => e.kind === 'DIE_RELEASED')).toMatchObject({ die: 'GREY', mover: 'BLACK' });
    const mv = ev.find((e) => e.kind === 'CAMEL_MOVED')!;
    expect(mv).toMatchObject({ mover: 'BLACK', dir: -1 });
  });

  it('D. crazy camel carrying a normal camel', () => {
    const s = createGame(13, 3);
    s.stacks = fullStacks({ 8: ['BLACK', 'RED'], 12: ['WHITE'] });
    const ev = rollForced(s, { kind: 'GREY' });
    const mv = ev.find((e) => e.kind === 'CAMEL_MOVED') as { carried: CamelColor[] } | undefined;
    expect(mv?.carried).toContain('RED');
    const plan = planPresentation(ev, targetsOf(s), { fast: false, reducedMotion: false });
    const colors = plan.beats.filter((b) => b.kind === 'move')
      .flatMap((b) => (b as { items: { color: string }[] }).items.map((i) => i.color));
    expect(colors).toEqual(expect.arrayContaining(['BLACK', 'RED']));
  });

  it('E. spectator +1 (cheer, land on top)', () => {
    let found: { ev: GameEvent[]; s: GameState } | null = null;
    for (let seed = 1; seed < 500 && !found; seed++) {
      const t = createGame(seed, 3);
      const owner = t.players[0]!;
      owner.tile.location = { kind: 'board', position: 6 };
      owner.tile.side = 'CHEER';
      t.stacks = fullStacks({ 5: ['RED'], 6: ['BLUE'] });
      t.pyramid = [{ kind: 'RACE', color: 'RED' }];
      const b = t.log.length;
      dispatch(t, activeId(t), { type: 'ROLL' });
      const ev = t.log.slice(b);
      const trig = ev.find((e) => e.kind === 'TILE_TRIGGERED');
      if (trig && (trig as { side: string }).side === 'CHEER') found = { ev, s: t };
    }
    expect(found).not.toBeNull();
    const plan = planPresentation(found!.ev, targetsOf(found!.s), { fast: false, reducedMotion: false });
    expect(plan.beats.filter((b) => b.kind === 'audio').map((b) => (b as { name: string }).name))
      .toContain('tileGood');
    // die move + tile shift = two move beats, chained in order
    expect(plan.beats.filter((b) => b.kind === 'move')).toHaveLength(2);
  });

  it('F. spectator -1 under an existing stack', () => {
    let found: { ev: GameEvent[]; s: GameState } | null = null;
    for (let seed = 1; seed < 500 && !found; seed++) {
      const t = createGame(seed, 3);
      const owner = t.players[0]!;
      owner.tile.location = { kind: 'board', position: 6 };
      owner.tile.side = 'BOO';
      // RED rides atop GREEN at 5; pips=1 lands RED on 6, boo shifts RED
      // back to 5 UNDERNEATH GREEN — the under-stack insertion.
      t.stacks = fullStacks({ 5: ['GREEN', 'RED'], 7: ['BLUE'] });
      const b = t.log.length;
      dispatch(t, activeId(t), { type: 'ROLL' });
      const ev = t.log.slice(b);
      const trig = ev.find((e) => e.kind === 'TILE_TRIGGERED');
      if (trig && (trig as { side: string }).side === 'BOO') found = { ev, s: t };
    }
    expect(found).not.toBeNull();
    const under = found!.ev.find(
      (e) => e.kind === 'STACK_LANDED' && (e as { mode: string }).mode === 'UNDER',
    );
    expect(under).toBeDefined();
    const plan = planPresentation(found!.ev, targetsOf(found!.s), { fast: false, reducedMotion: false });
    expect(plan.beats.filter((b) => b.kind === 'audio').map((b) => (b as { name: string }).name))
      .toContain('tileBad');
  });

  it('G. leg ending (5th roll -> scoring beats, no race)', () => {
    let tail: { ev: GameEvent[]; s: GameState } | null = null;
    for (let seed = 16; seed < 80 && !tail; seed++) {
      const t = createGame(seed, 3);
      let ok = true;
      for (let i = 0; i < 5; i++) {
        if (t.phase !== 'PLAYER_TURN') { ok = false; break; }
        dispatch(t, activeId(t), { type: 'ROLL' });
      }
      if (ok && t.phase === 'PLAYER_TURN' && t.leg === 2) {
        // last dispatch's events end with scoring + reset
        const kinds = t.log.map((e) => e.kind);
        const li = kinds.lastIndexOf('LEG_ENDED');
        tail = { ev: t.log.slice(li), s: t };
      }
    }
    expect(tail).not.toBeNull();
    const kinds = tail!.ev.map((e) => e.kind);
    expect(kinds).toContain('LEG_RESET');
    const plan = planPresentation(tail!.ev, targetsOf(tail!.s), { fast: false, reducedMotion: false });
    expect(plan.beats.some((b) => b.kind === 'audio')).toBe(true);
  });

  it('H. race finish (planning incl. finish shot + fanfare)', () => {    const s = createGame(17, 3);
    s.stacks = fullStacks({ 16: ['RED'] });
    s.legBetPiles.RED = [3, 2, 2];
    s.players[s.activeIdx]!.legBets = [{ camel: 'RED', value: 5 }];
    s.pyramid = [{ kind: 'RACE', color: 'RED' }];
    const before = s.log.length;
    dispatch(s, activeId(s), { type: 'ROLL' });
    const ev = s.log.slice(before);
    expect(s.phase).toBe('GAME_OVER');
    const kinds = ev.map((e) => e.kind);
    // tail-leg scoring precedes overall reveal precedes game over
    expect(kinds.indexOf('LEG_ENDED')).toBeLessThan(kinds.indexOf('RACE_FINISHED'));
    expect(kinds.indexOf('RACE_FINISHED')).toBeLessThan(kinds.indexOf('OVERALL_REVEALED'));
    expect(kinds.indexOf('OVERALL_REVEALED')).toBeLessThan(kinds.indexOf('GAME_OVER'));
    const plan = planPresentation(ev, targetsOf(s), { fast: false, reducedMotion: false });
    expect(plan.shot).toBe('finish');
    expect(plan.beats.filter((b) => b.kind === 'audio').length).toBeGreaterThanOrEqual(2);
  });

  it('I. final scoring (overall reveal -> fanfare, no camera hijack)', () => {
    const s = createGame(18, 3);
    s.stacks = fullStacks({ 16: ['RED'] });
    s.pyramid = [{ kind: 'RACE', color: 'RED' }];
    s.players[0]!.overall.push({ category: 'WINNER', camel: 'RED', seq: 0 });
    s.players[1]!.overall.push({ category: 'LOSER', camel: 'YELLOW', seq: 1 });
    const before = s.log.length;
    dispatch(s, activeId(s), { type: 'ROLL' });
    const ev = s.log.slice(before);
    expect(s.phase).toBe('GAME_OVER');
    const reveals = ev.filter((e) => e.kind === 'OVERALL_REVEALED');
    expect(reveals).toHaveLength(2);
    const plan = planPresentation(
      ev.filter((e) => e.kind === 'OVERALL_REVEALED' || e.kind === 'GAME_OVER'),
      targetsOf(s),
      { fast: false, reducedMotion: false },
    );
    // scoring ceremony: fanfare, no camera move (readability over cinema)
    expect(plan.shot).toBe('none');
    expect(plan.beats.filter((b) => b.kind === 'audio').length).toBeGreaterThanOrEqual(2);
  });
});

describe('Phase 7 planner beats', () => {
  it('DIE_RELEASED plans a tumble beat keyed to the die', () => {
    const s = createGame(21, 3);
    s.stacks = fullStacks({ 8: ['RED'] });
    s.pyramid = [{ kind: 'RACE', color: 'RED' }];
    const b = s.log.length;
    dispatch(s, activeId(s), { type: 'ROLL' });
    const plan = planPresentation(s.log.slice(b), targetsOf(s), { fast: false, reducedMotion: false });
    expect(plan.beats.filter((tb) => tb.kind === 'tumble')).toEqual([{ kind: 'tumble', key: 'RED' }]);
  });

  it('grey reveal tumbles the GREY key', () => {
    const s = createGame(22, 3);
    s.stacks = fullStacks({ 8: ['BLACK'], 12: ['WHITE'] });
    s.pyramid = [{ kind: 'GREY' }];
    const b = s.log.length;
    dispatch(s, activeId(s), { type: 'ROLL' });
    const plan = planPresentation(s.log.slice(b), targetsOf(s), { fast: false, reducedMotion: false });
    expect(plan.beats.filter((tb) => tb.kind === 'tumble')).toEqual([{ kind: 'tumble', key: 'GREY' }]);
  });

  it('boo-shift move beats carry under:true; cheer shifts under:false', () => {
    const redo = (side: 'CHEER' | 'BOO'): boolean[] => {
      for (let seed = 1; seed < 500; seed++) {
        const t = createGame(seed, 3);
        const owner = t.players[0]!;
        owner.tile.location = { kind: 'board', position: 6 };
        owner.tile.side = side;
        t.stacks = side === 'BOO'
          ? fullStacks({ 5: ['GREEN', 'RED'], 7: ['BLUE'] })
          : fullStacks({ 5: ['RED'], 6: ['BLUE'] });
        t.pyramid = [{ kind: 'RACE', color: 'RED' }];
        const lb = t.log.length;
        dispatch(t, activeId(t), { type: 'ROLL' });
        const ev = t.log.slice(lb);
        if (!ev.some((e) => e.kind === 'TILE_TRIGGERED')) continue;
        const plan = planPresentation(ev, targetsOf(t), { fast: false, reducedMotion: false });
        const moves = plan.beats.filter((mb) => mb.kind === 'move');
        // last move beat = the tile shift
        return [(moves[moves.length - 1] as { items: { under: boolean }[] }).items[0]!.under];
      }
      throw new Error('no trigger found');
    };
    expect(redo('BOO')).toEqual([true]);
    expect(redo('CHEER')).toEqual([false]);
  });

  it('PAYOUT>0 plans coin audio + owner pulse; losers get no pulse', () => {
    const s = createGame(23, 3);
    s.stacks = fullStacks({ 9: ['BLUE'], 4: ['RED'] });
    const [a, c] = s.players;
    a!.legBets = [{ camel: 'BLUE', value: 5 }]; // winner -> payout
    c!.legBets = [{ camel: 'RED', value: 2 }]; // 5th -> penalty
    const lb = s.log.length;
    scoreLeg(s, s.log);
    const plan = planPresentation(s.log.slice(lb), targetsOf(s), { fast: false, reducedMotion: false });
    const pulses = plan.beats.filter((pb) => pb.kind === 'pulseCoins');
    expect(pulses).toHaveLength(1);
    expect(pulses[0]).toEqual({ kind: 'pulseCoins', owner: a!.id });
  });

  it('finish plans a gold fx beat at the winner pose', () => {
    const s = createGame(24, 3);
    s.stacks = fullStacks({ 16: ['RED'] });
    s.pyramid = [{ kind: 'RACE', color: 'RED' }];
    const lb = s.log.length;
    dispatch(s, activeId(s), { type: 'ROLL' });
    const plan = planPresentation(s.log.slice(lb), targetsOf(s), { fast: false, reducedMotion: false });
    const fx = plan.beats.filter((fb) => fb.kind === 'fx');
    expect(fx.length).toBeGreaterThanOrEqual(1);
    expect(fx[fx.length - 1]).toMatchObject({ n: 6, color: '#f7dc6f' });
  });
});

describe('tween engine + audio smoke', () => {
  it('tweens interpolate, complete, finishAll snaps, cancel drops', () => {
    const tw = new TweenEngine();
    const seen: number[] = [];
    tw.add(100, (k) => seen.push(k));
    tw.update(30);
    tw.update(30);
    expect(tw.alive).toBe(1);
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen[0]!).toBeGreaterThan(0);
    tw.finishAll();
    expect(tw.alive).toBe(0);
    expect(seen[seen.length - 1]).toBe(1);
    let ran = 0;
    tw.add(100, () => { ran += 1; });
    tw.cancelAll();
    tw.update(200);
    expect(ran).toBe(0);
    expect(tw.alive).toBe(0);
  });

  it('audio engine constructs headless and plays all triggers safely', () => {
    const a = new AudioEngine();
    for (const name of ['shake', 'die', 'hop', 'step', 'land', 'tileGood', 'tileBad',
      'card', 'coin', 'score', 'fanfare', 'error', 'ui'] as const) {
      a.play(name); // must never throw, even without AudioContext
    }
    a.setMuted(true);
    expect(a.muted).toBe(true);
    a.play('coin');
    a.setMuted(false);
  });
});
