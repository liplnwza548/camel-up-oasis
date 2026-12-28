// Pure overall-bet reveal choreography planner (B-080 / D8).
// Mirrors `scoreOverall` / `finishRace` in `src/sim/scoring.ts` without mutating state.
import {
  overallPrize,
  rankRacing,
  WRONG_BET_PENALTY,
} from '../sim/index.js';
import type {
  BetCategory,
  GameState,
  RacingColor,
} from '../sim/index.js';

export interface RevealCardStep {
  category: BetCategory; // 'WINNER' | 'LOSER'
  orderIndex: number; // 0-based within category, sorted by seq ascending
  playerId: string;
  playerName: string;
  camel: RacingColor;
  isCorrect: boolean;
  payout: number; // +8, +5, +3, +2, +1 (5th+ correct), or -1 (wrong)
}

export interface OverallRevealPlan {
  winnerCamel: RacingColor;
  loserCamel: RacingColor;
  steps: RevealCardStep[];
  totalDeltaByPlayer: Record<string, number>;
}

const REVEAL_CATEGORY_ORDER: readonly BetCategory[] = ['WINNER', 'LOSER'];

export function buildOverallRevealPlan(
  state: GameState,
  seats: ReadonlyArray<{ playerId: string; name: string }>,
): OverallRevealPlan {
  const ranking = state.ranking && state.ranking.length > 0
    ? state.ranking
    : rankRacing(state);
  const winnerCamel = ranking[0]!;
  const loserCamel = ranking[ranking.length - 1]!;

  const seatNames = new Map<string, string>();
  for (const seat of seats) {
    if (seat.name) seatNames.set(seat.playerId, seat.name);
  }
  const playerNames = new Map<string, string>();
  for (const player of state.players) {
    if (player.name) playerNames.set(player.id, player.name);
  }
  const resolvePlayerName = (playerId: string): string =>
    seatNames.get(playerId) ?? playerNames.get(playerId) ?? playerId;

  const steps: RevealCardStep[] = [];
  const totalDeltaByPlayer: Record<string, number> = {};

  for (const category of REVEAL_CATEGORY_ORDER) {
    const target = category === 'WINNER' ? winnerCamel : loserCamel;
    const cards = state.players
      .flatMap((player) =>
        player.overall
          .filter((bet) => bet.category === category)
          .map((bet) => ({ playerId: player.id, camel: bet.camel, seq: bet.seq })),
      )
      .sort((a, b) => a.seq - b.seq);

    let correctRank = 0;
    for (let orderIndex = 0; orderIndex < cards.length; orderIndex += 1) {
      const card = cards[orderIndex]!;
      const isCorrect = card.camel === target;
      let payout: number;
      if (isCorrect) {
        correctRank += 1;
        payout = overallPrize(correctRank);
      } else {
        payout = -WRONG_BET_PENALTY;
      }

      steps.push({
        category,
        orderIndex,
        playerId: card.playerId,
        playerName: resolvePlayerName(card.playerId),
        camel: card.camel,
        isCorrect,
        payout,
      });

      totalDeltaByPlayer[card.playerId] = (totalDeltaByPlayer[card.playerId] ?? 0) + payout;
    }
  }

  return {
    winnerCamel,
    loserCamel,
    steps,
    totalDeltaByPlayer,
  };
}
