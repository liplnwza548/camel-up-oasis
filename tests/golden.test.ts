// Golden-path test (T-GOLD-01): fixed 3P game, first-legal-intent policy.
// Fixture: tests/golden/golden-3p.json. Regenerate with GEN_GOLDEN=1 (review diff!).
import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createGame, dispatch, hashState, legalIntents,
} from '../src/sim/index.js';
import type { GameState } from '../src/sim/index.js';
import { assertInvariants } from './invariants.js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'golden');
const PATH = join(DIR, 'golden-3p.json');
const SEED = 7;
const PLAYERS = 3;

function activeId(s: GameState): string {
  return s.players[s.activeIdx]!.id;
}

function play(): GameState {
  const s = createGame(SEED, PLAYERS);
  let guard = 0;
  while (s.phase !== 'GAME_OVER' && guard++ < 5000) {
    const by = activeId(s);
    const opts = legalIntents(s, by);
    dispatch(s, by, opts[0]!); // deterministic policy: first legal intent
    if (s.phase === 'PLAYER_TURN') assertInvariants(s, 'golden');
  }
  assertInvariants(s, 'golden-end');
  return s;
}

describe('golden path (T-GOLD-01)', () => {
  it('3P seed-7 first-legal game is stable', () => {
    const s = play();
    expect(s.phase).toBe('GAME_OVER');
    const record = {
      seed: SEED,
      players: PLAYERS,
      policy: 'first-legal-intent',
      hash: hashState(s),
      winners: s.winners,
      finalMoney: s.finalMoney,
      legs: s.leg,
      logLength: s.log.length,
      ranking: s.ranking,
    };
    if (process.env.GEN_GOLDEN === '1') {
      writeFileSync(PATH, JSON.stringify(record, null, 2) + '\n');
      console.log('golden fixture written:', PATH);
      return;
    }
    const expected = JSON.parse(readFileSync(PATH, 'utf8'));
    expect(record).toEqual(expected);
  });
});
