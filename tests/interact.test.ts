// Intent Translator tests (Phase 5): pure logic, no DOM/WebGL.
// Proves legality comes from sim intents only — never from meshes.
import { describe, expect, it } from 'vitest';
import {
  buildConfirmIntent, legalTileTargets, translatePick,
} from '../src/renderer/interact.js';
import type { Intent } from '../src/sim/index.js';

const CTX = { activeId: 'P0', ownTileOnBoard: false };
const ROLL: Intent = { type: 'ROLL' };

describe('translator (idle flow)', () => {
  it('pyramid -> ROLL when legal, hint when not', () => {
    expect(translatePick([ROLL], { kind: 'pyramid' }, null, CTX))
      .toEqual({ effect: 'dispatch', intent: ROLL });
    const out = translatePick([], { kind: 'pyramid' }, null, CTX);
    expect(out.effect).toBe('ignore');
  });

  it('leg pile -> exact TAKE_LEG_BET intent or pile-empty hint', () => {
    const bet: Intent = { type: 'TAKE_LEG_BET', camel: 'BLUE' };
    expect(translatePick([bet], { kind: 'legpile', camel: 'BLUE' }, null, CTX))
      .toEqual({ effect: 'dispatch', intent: bet });
    expect(translatePick([bet], { kind: 'legpile', camel: 'RED' }, null, CTX).effect).toBe('ignore');
  });

  it('overall deck arms category flow; placard dispatches partnership if legal', () => {
    const arm = translatePick([ROLL], { kind: 'overall', category: 'LOSER' }, null, CTX);
    expect(arm).toEqual({
      effect: 'arm', flow: { name: 'overall', category: 'LOSER' },
      hint: expect.stringContaining('ที่โหล่'),
    });
    const pe: Intent = { type: 'ENTER_PARTNERSHIP', targetPlayerId: 'P2' };
    expect(translatePick([pe], { kind: 'placard', playerId: 'P2' }, null, CTX))
      .toEqual({ effect: 'dispatch', intent: pe });
    expect(translatePick([ROLL], { kind: 'placard', playerId: 'P2' }, null, CTX).effect).toBe('select');
  });

  it('own tile arms tile flow; foreign tile is info-only', () => {
    const place: Intent = { type: 'PLACE_TILE', position: 8, side: 'CHEER' };
    const arm = translatePick([place], { kind: 'tile', owner: 'P0' }, null, CTX);
    expect(arm.effect).toBe('arm');
    expect(translatePick([place], { kind: 'tile', owner: 'P1' }, null, CTX).effect).toBe('select');
  });

  it('space/camel picks are informational only (never dispatch)', () => {
    expect(translatePick([ROLL], { kind: 'space', pos: 5 }, null, CTX).effect).toBe('select');
    expect(translatePick([ROLL], { kind: 'camel', camel: 'RED' }, null, CTX).effect).toBe('select');
  });
});

describe('translator (tile flow)', () => {
  const intents: Intent[] = [
    { type: 'PLACE_TILE', position: 8, side: 'CHEER' },
    { type: 'PLACE_TILE', position: 8, side: 'BOO' },
    { type: 'PLACE_TILE', position: 11, side: 'CHEER' },
  ];
  const flow = { name: 'tile' } as const;

  it('legalTileTargets derives from intents only', () => {
    expect(legalTileTargets(intents)).toEqual([8, 11]);
    expect(legalTileTargets([ROLL])).toEqual([]);
  });

  it('legal space -> preview; illegal space -> ignore (stays armed)', () => {
    const pv = translatePick(intents, { kind: 'space', pos: 8 }, flow, CTX);
    expect(pv).toEqual({
      effect: 'preview', flow, targetKey: 'space:8', hint: expect.any(String),
    });
    expect(translatePick(intents, { kind: 'space', pos: 9 }, flow, CTX).effect).toBe('ignore');
  });

  it('miss (other) cancels the flow', () => {
    expect(translatePick(intents, { kind: 'other' }, flow, CTX)).toEqual({ effect: 'cancel' });
  });

  it('buildConfirmIntent re-validates side + position against fresh intents', () => {
    expect(buildConfirmIntent(intents, flow, 'space:8', { side: 'BOO', category: 'WINNER' }))
      .toEqual({ type: 'PLACE_TILE', position: 8, side: 'BOO' });
    expect(buildConfirmIntent(intents, flow, 'space:9', { side: 'CHEER', category: 'WINNER' })).toBeNull();
    expect(buildConfirmIntent([ROLL], flow, 'space:8', { side: 'CHEER', category: 'WINNER' })).toBeNull();
  });
});

describe('translator (overall flow)', () => {
  const intents: Intent[] = [
    { type: 'PLACE_OVERALL', category: 'WINNER', camel: 'RED' },
    { type: 'PLACE_OVERALL', category: 'LOSER', camel: 'RED' },
  ];
  const flow = { name: 'overall', category: 'WINNER' } as const;

  it('racing camel -> preview; crazy camel refused', () => {
    const pv = translatePick(intents, { kind: 'camel', camel: 'RED' }, flow, CTX);
    expect(pv.effect).toBe('preview');
    expect(translatePick(intents, { kind: 'camel', camel: 'BLACK' }, flow, CTX).effect).toBe('ignore');
  });

  it('other deck switches category arm', () => {
    const out = translatePick(intents, { kind: 'overall', category: 'LOSER' }, flow, CTX);
    expect(out).toEqual({
      effect: 'arm', flow: { name: 'overall', category: 'LOSER' }, hint: expect.any(String),
    });
  });

  it('buildConfirmIntent needs exact hand+category match', () => {
    expect(buildConfirmIntent(intents, flow, 'camel:RED', { side: 'CHEER', category: 'WINNER' }))
      .toEqual({ type: 'PLACE_OVERALL', category: 'WINNER', camel: 'RED' });
    expect(buildConfirmIntent(intents, flow, 'camel:BLUE', { side: 'CHEER', category: 'WINNER' })).toBeNull();
  });
});
