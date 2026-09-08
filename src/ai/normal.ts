// NORMAL bot: heuristic + expected value with bounded leg rollouts.
// HARD preset: more sims, zero jitter, full-race rollout for overall bets.
// Reads the MASKED view only; search spends the independent ctx rng on CLONES.
// Deterministic under (view, seed) at fixed opts.
import {
  hashState, legalIntents, publicView, rankRacing,
} from '../sim/index.js';
import type { GameState, Intent, RacingColor } from '../sim/index.js';
import { createRng, nextInt } from '../sim/rng.js';
import type { BotPolicy, DecideCtx } from './policy.js';
import { intentKey } from './policy.js';
import { estimateLeg, estimateRace } from './rollout.js';
import type { LegOdds } from './rollout.js';

export interface NormalOpts {
  sims: number;
  jitter: number;
  /** Full-race sims for overall bets (0 = heuristic fallback). */
  raceSims: number;
}

export const NORMAL_OPTS: NormalOpts = { sims: 24, jitter: 0.05, raceSims: 0 };
export const HARD_OPTS: NormalOpts = { sims: 80, jitter: 0, raceSims: 24 };

export function makePolicy(id: 'normal' | 'hard', opts: NormalOpts): BotPolicy {
  return {
    id,
    decide(view: GameState, ctx: DecideCtx): Intent {
      const t0 = Date.now();
      const budget = Math.max(ctx.deadlineMs, 0);
      const intents = legalIntents(view, ctx.playerId);
      if (intents.length === 0) throw new Error(`${id}: no legal intents (sim bug)`);
      const fallback = intents[0]!;
      // Zero-budget path: deterministic legal fallback (timeout safety).
      if (budget <= 0) {
        fillTrace(ctx, id, view, intents, [[intentKey(fallback), 0]], fallback, t0);
        return fallback;
      }
      const rng = createRng(ctx.seed);
      const me = view.players.find((p) => p.id === ctx.playerId)!;
      const ranking = rankRacing(view);
      const leader = ranking[0]!;
      const trailer = ranking[ranking.length - 1]!;
      const leadPos = posOf(view, leader);
      const trailPos = posOf(view, trailer);
      // One bounded leg rollout per decision (shared across all bet intents).
      const masked = publicView(view, ctx.playerId);
      const odds: LegOdds = estimateLeg(masked, opts.sims, rng, budget, t0);
      // Optional full-race distribution for overall bets (Hard).
      let raceWins: Record<RacingColor, number> | null = null;
      let raceN = 0;
      const scored: [string, number][] = [];
      let best: Intent = fallback;
      let bestScore = -Infinity;
      const consider = (intent: Intent, score: number): void => {
        const key = intentKey(intent);
        scored.push([key, score]);
        const j = opts.jitter > 0 ? (nextInt(rng, 0, 1000) / 1000 - 0.5) * 2 * opts.jitter : 0;
        if (score + j > bestScore) {
          bestScore = score + j;
          best = intent;
        }
      };
      for (const intent of intents) {
        if (Date.now() - t0 > budget) break; // timeout: keep best-so-far (always legal)
        switch (intent.type) {
          case 'ROLL': {
            let s = 1.0 + 0.1; // ticket + tempo/info
            if (view.pyramidTicketsLeft <= 2) s += 0.25; // deny-the-last-ticket pressure
            consider(intent, s);
            break;
          }
          case 'TAKE_LEG_BET': {
            const v = view.legBetPiles[intent.camel][0] ?? 0;
            const ev = odds.p1[intent.camel] * v + odds.p2[intent.camel] * 1
              + (1 - odds.p1[intent.camel] - odds.p2[intent.camel]) * -1;
            consider(intent, ev);
            break;
          }
          case 'PLACE_TILE':
          case 'MOVE_TILE': {
            let s = 0.4;
            // BOO catches a leader about to run onto it; CHEER boosts a backed camel.
            const myBacked = new Set(me.legBets.map((b) => b.camel));
            if (intent.side === 'BOO' && leadPos < intent.position && intent.position <= leadPos + 3) {
              s += 0.9;
            }
            if (intent.side === 'CHEER') {
              for (const b of myBacked) {
                const bp = posOf(view, b);
                if (bp < intent.position && intent.position <= bp + 3) {
                  s += 0.7;
                  break;
                }
              }
            }
            consider(intent, s);
            break;
          }
          case 'PLACE_OVERALL': {
            const ownCount = me.overall.length;
            if (opts.raceSims > 0) {
              if (!raceWins) {
                const r = estimateRace(masked, opts.raceSims, rng, budget, t0);
                raceWins = r.wins;
                raceN = Math.max(r.simsDone, 1);
              }
              const p = (raceWins[intent.camel] ?? 0) / raceN;
              // ladder-aware-ish: first-correct pays 8, wrong costs 1
              consider(intent, p * 5 - (1 - p) * 1 - ownCount * 0.3);
            } else if (intent.category === 'WINNER') {
              const s = intent.camel === leader
                ? 1.2 + leadPos / 16 - ownCount * 0.3
                : -0.5 - ownCount * 0.3;
              consider(intent, s);
            } else {
              const s = intent.camel === trailer
                ? 1.2 + (16 - trailPos) / 16 - ownCount * 0.3
                : -0.5 - ownCount * 0.3;
              consider(intent, s);
            }
            break;
          }
          case 'ENTER_PARTNERSHIP': {
            const target = view.players.find((p) => p.id === intent.targetPlayerId);
            let s = 0.6; // copy upside, leg-long
            if (target && target.tickets + target.legBets.length >= 2) s += 0.2;
            consider(intent, s);
            break;
          }
        }
      }
      fillTrace(ctx, id, view, intents, scored, best, t0);
      return best;
    },
  };
}

function posOf(view: GameState, camel: RacingColor): number {
  for (const key of Object.keys(view.stacks)) {
    if (view.stacks[key]!.includes(camel)) return Number(key);
  }
  return 1;
}

function fillTrace(
  ctx: DecideCtx, id: string, view: GameState, intents: Intent[],
  scored: [string, number][], best: Intent, t0: number,
): void {
  if (!ctx.trace) return;
  ctx.trace.policy = id;
  ctx.trace.playerId = ctx.playerId;
  ctx.trace.stateHash = hashState(view);
  ctx.trace.legalCount = intents.length;
  ctx.trace.scores = scored;
  ctx.trace.chosen = intentKey(best);
  ctx.trace.ms = Date.now() - t0;
  ctx.trace.seed = ctx.seed;
}

export const normalPolicy: BotPolicy = makePolicy('normal', NORMAL_OPTS);
export const hardPolicy: BotPolicy = makePolicy('hard', HARD_OPTS);
