// Session tests (Phase 3): handoff flow, pipeline integrity, full game via session,
// invalid intents rejected with hash proof (required invalid-action test, headless).
import { describe, expect, it } from 'vitest';
import { legalIntents } from '../src/sim/index.js';
import {
  applyIntent, confirmHandoff, createSession, passDevice, rematch,
} from '../src/ui/session.js';
import { assertInvariants } from './invariants.js';

describe('session (Phase 3)', () => {
  it('starts with handoff for the starter; confirm reveals turn', () => {
    const s = createSession(3, ['A', 'B', 'C'], 42);
    expect(s.handoffFor).not.toBeNull();
    confirmHandoff(s);
    expect(s.handoffFor).toBeNull();
  });

  it('applyIntent success clears rejection; illegal keeps core + sets code', () => {
    const s = createSession(3, ['A', 'B', 'C'], 42);
    confirmHandoff(s);
    const ok = applyIntent(s, { type: 'ROLL' });
    expect(ok.ok).toBe(true);
    expect(s.rejected).toBeNull();
    const logLen = s.state.log.length;
    const core = (): string => JSON.stringify({ ...s.state, log: s.state.log.slice(0, logLen) });
    const before = core();
    // arrange: active player tries tile on space 1 (always illegal)
    const bad = applyIntent(s, { type: 'PLACE_TILE', position: 1, side: 'CHEER' });
    expect(bad.ok).toBe(false);
    expect(typeof bad.code).toBe('string');
    expect(s.rejected).toBe(bad.code);
    expect(core()).toBe(before); // core untouched; only ACTION_REJECTED appended
    expect(s.state.log.length).toBeGreaterThan(logLen);
  });

  it('passDevice re-arms handoff for the active player', () => {
    const s = createSession(3, ['A', 'B', 'C'], 42);
    confirmHandoff(s);
    applyIntent(s, { type: 'ROLL' });
    passDevice(s);
    expect(s.handoffFor).not.toBeNull();
    expect(s.state.phase === 'GAME_OVER' || typeof s.handoffFor === 'string').toBe(true);
  });

  it('full game through session reaches GAME_OVER (first-legal policy)', () => {
    const s = createSession(4, ['A', 'B', 'C', 'D'], 2024);
    let guard = 0;
    while (s.state.phase !== 'GAME_OVER' && guard++ < 5000) {
      confirmHandoff(s);
      const me = s.state.players[s.state.activeIdx]!.id;
      const opts = legalIntents(s.state, me);
      const r = applyIntent(s, opts[0]!);
      expect(r.ok).toBe(true);
      if (s.state.phase === 'PLAYER_TURN') assertInvariants(s.state, 'session-game');
    }
    expect(s.state.phase).toBe('GAME_OVER');
    expect(s.state.winners!.length).toBeGreaterThanOrEqual(1);
  });

  it('rematch keeps names with a fresh seed', () => {
    const s = createSession(3, ['A', 'B', 'C'], 42);
    confirmHandoff(s);
    applyIntent(s, { type: 'ROLL' });
    const r = rematch(s, 777);
    // seats reshuffle: same name SET, possibly different order
    expect([...r.state.players.map((p) => p.name)].sort()).toEqual(['A', 'B', 'C']);
    expect(r.state.seed).toBe(777);
    expect(r.state.phase).toBe('PLAYER_TURN');
    expect(r.handoffFor).not.toBeNull();
  });

  it('private masking holds through session play (others never see colors)', () => {
    const s = createSession(3, ['A', 'B', 'C'], 42);
    let guard = 0;
    while (s.state.phase !== 'GAME_OVER' && guard++ < 5000) {
      confirmHandoff(s);
      const me = s.state.players[s.state.activeIdx]!.id;
      const opts = legalIntents(s.state, me);
      applyIntent(s, opts[0]!);
    }
    // post-reveal overall colors exist in log only at OVERALL_REVEALED (end of game)
    const reveals = s.state.log.filter((e) => e.kind === 'OVERALL_REVEALED');
    expect(reveals.length).toBe(2);
    const placed = s.state.log.filter((e) => e.kind === 'OVERALL_PLACED');
    for (const p of placed) {
      expect('camel' in (p as object)).toBe(false);
    }
  });
});
