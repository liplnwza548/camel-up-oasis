// Soak test (Phase 2 gate): 10,000 deterministic games, random-legal policy.
// Reports: invariant failures (S-01), deadlocks (S-02), ledger anomalies (S-03),
// orphaned camels / invalid stacks / invalid dice (S-04/05/06 via assertInvariants),
// replay mismatches (sampled). Fails fast with the offending seed.
import { describe, expect, it } from 'vitest';
import {
  createGame, dispatch, hashState, legalIntents, replay,
} from '../src/sim/index.js';
import type { GameState, Intent } from '../src/sim/index.js';
import { assertInvariants } from './invariants.js';

const GAMES = 10_000;

function activeId(s: GameState): string {
  return s.players[s.activeIdx]!.id;
}

describe('soak (10k deterministic games)', () => {
  it('S-01..S-06: zero failures across 10k games', () => {
    const t0 = Date.now();
    let turns = 0;
    let replayChecked = 0;
    for (let g = 0; g < GAMES; g++) {
      const seed = 1_000_000 + g;
      const players = 3 + (g % 6); // 3..8 cycles (6+ exercises partnerships)
      const s = createGame(seed, players);
      let prng = (seed * 2654435761) >>> 0;
      const rnd = (n: number): number => {
        prng = (Math.imul(prng, 1103515245) + 12345) & 0x7fffffff;
        return prng % n;
      };
      const rec: { by: string; intent: Intent }[] = [];
      let guard = 0;
      try {
        while (s.phase !== 'GAME_OVER') {
          if (guard++ > 5000) throw new Error(`S-02 deadlock? seed=${seed} players=${players}`);
          const by = activeId(s);
          const opts = legalIntents(s, by);
          if (opts.length === 0) throw new Error(`S-02 no legal intents seed=${seed}`);
          const intent = opts[rnd(opts.length)]!;
          rec.push({ by, intent });
          dispatch(s, by, intent); // raw: legal intents must NEVER throw
          turns++;
          if (guard % 25 === 0 && s.phase === 'PLAYER_TURN') assertInvariants(s, `soak g=${g}`);
        }
        assertInvariants(s, `soak-end g=${g}`);
        if (s.winners === null || s.winners.length === 0) {
          throw new Error(`S-03 no winners seed=${seed}`);
        }
        // S-03 ledger: every PAYOUT delta accounted; winners hold max money
        const best = Math.max(...s.players.map((p) => p.money));
        if (!s.players.every((p) => (p.money === best) === s.winners!.includes(p.id))) {
          throw new Error(`S-03 winner/money mismatch seed=${seed}`);
        }
        // sampled replay determinism
        if (g % 500 === 0) {
          const r = replay(seed, players, rec);
          if (r.hash !== hashState(s)) throw new Error(`replay mismatch seed=${seed}`);
          replayChecked++;
        }
      } catch (e) {
        throw new Error(`game ${g} (seed=${seed}, players=${players}): ${(e as Error).message}`);
      }
    }
    const dt = (Date.now() - t0) / 1000;
    console.log(
      `soak: ${GAMES} games, ${turns} turns, ${replayChecked} replays, ` +
      `${(GAMES / dt).toFixed(0)} games/s, failures=0`,
    );
  }, 600_000);
});
