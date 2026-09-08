// EASY bot: legal random + light obvious-opportunity bias. Imperfect by design.
// Deterministic under (view, seed). Never touches live state (reads view only).
import { legalIntents, rankRacing } from '../sim/index.js';
import type { GameState, Intent } from '../sim/index.js';
import { createRng, nextInt } from '../sim/rng.js';
import type { BotPolicy, DecideCtx } from './policy.js';
import { intentKey } from './policy.js';

export const easyPolicy: BotPolicy = {
  id: 'easy',
  decide(view: GameState, ctx: DecideCtx): Intent {
    const t0 = Date.now();
    const intents = legalIntents(view, ctx.playerId);
    if (intents.length === 0) throw new Error('easy: no legal intents (sim bug)');
    const rng = createRng(ctx.seed);
    const ranking = rankRacing(view);
    const leader = ranking[0]!;
    // Obvious opportunity: top 5-ticket still on the current leader.
    const obvious = intents.find(
      (i) => i.type === 'TAKE_LEG_BET' && i.camel === leader
        && view.legBetPiles[leader][0] === 5,
    );
    let pick: Intent;
    const roll = nextInt(rng, 0, 99);
    if (obvious && roll < 50) {
      pick = obvious;
    } else {
      const maybeRoll = intents.find((i) => i.type === 'ROLL');
      if (maybeRoll && roll < 70) pick = maybeRoll;
      else pick = intents[nextInt(rng, 0, intents.length - 1)]!;
    }
    if (ctx.trace) {
      ctx.trace.policy = 'easy';
      ctx.trace.playerId = ctx.playerId;
      ctx.trace.stateHash = '';
      ctx.trace.legalCount = intents.length;
      ctx.trace.scores = [[intentKey(pick), 1]];
      ctx.trace.chosen = intentKey(pick);
      ctx.trace.ms = Date.now() - t0;
      ctx.trace.seed = ctx.seed;
    }
    return pick;
  },
};
