// Oasis v7 overall-bet reveal choreography planner tests (B-080 / D8).
import { describe, expect, it } from 'vitest';
import {
  activePlayer,
  createGame,
  RACING_COLORS,
  rankRacing,
  tryDispatch,
} from '../src/sim/index.js';
import type {
  BetCategory,
  CamelColor,
  GameEvent,
  GameState,
  RacingColor,
} from '../src/sim/index.js';
import { buildOverallRevealPlan } from '../src/oasis/overallReveal.js';

function makeStacks(positions: Partial<Record<number, CamelColor[]>>): Record<string, CamelColor[]> {
  const out: Record<string, CamelColor[]> = {};
  for (const [k, v] of Object.entries(positions)) {
    if (v) out[k] = [...v];
  }
  return out;
}

describe('Oasis v7 buildOverallRevealPlan', () => {
  it('evaluates mixed WINNER then LOSER bets sorted by seq with exact payouts and totalDeltaByPlayer', () => {
    const state = createGame(42, 4);
    // Ranking: RED (1st), GREEN (2nd), YELLOW (3rd), BLUE (4th), PURPLE (5th / last)
    state.ranking = ['RED', 'GREEN', 'YELLOW', 'BLUE', 'PURPLE'];
    state.stacks = makeStacks({
      17: ['RED'],
      14: ['GREEN'],
      11: ['YELLOW'],
      8: ['BLUE'],
      5: ['PURPLE'],
      10: ['BLACK'],
      12: ['WHITE'],
    });

    const [p1, p2, p3, p4] = state.players;
    // Deliberately insert out of seq order across players & categories.
    p1!.overall = [
      { category: 'LOSER', camel: 'PURPLE', seq: 2 }, // 1st correct LOSER -> +8
      { category: 'WINNER', camel: 'RED', seq: 6 },   // 3rd correct WINNER -> +3
    ];
    p2!.overall = [
      { category: 'WINNER', camel: 'RED', seq: 1 },   // 1st correct WINNER -> +8
      { category: 'LOSER', camel: 'BLUE', seq: 5 },   // wrong LOSER -> -1
    ];
    p3!.overall = [
      { category: 'WINNER', camel: 'GREEN', seq: 3 }, // wrong WINNER -> -1
      { category: 'LOSER', camel: 'PURPLE', seq: 7 }, // 2nd correct LOSER -> +5
    ];
    p4!.overall = [
      { category: 'WINNER', camel: 'RED', seq: 4 },   // 2nd correct WINNER -> +5
    ];

    const seats = [
      { playerId: p1!.id, name: 'อาร์ม' },
      { playerId: p2!.id, name: 'บีม' },
      // p3 omitted from seats -> falls back to player.name
      // p4 has empty name in both seat and player -> falls back to playerId
      { playerId: p4!.id, name: '' },
    ];
    p4!.name = '';

    const plan = buildOverallRevealPlan(state, seats);

    expect(plan.winnerCamel).toBe('RED');
    expect(plan.loserCamel).toBe('PURPLE');

    expect(plan.steps).toEqual([
      // WINNER sorted by seq: 1 (p2), 3 (p3), 4 (p4), 6 (p1)
      {
        category: 'WINNER',
        orderIndex: 0,
        playerId: p2!.id,
        playerName: 'บีม',
        camel: 'RED',
        isCorrect: true,
        payout: 8,
      },
      {
        category: 'WINNER',
        orderIndex: 1,
        playerId: p3!.id,
        playerName: p3!.name,
        camel: 'GREEN',
        isCorrect: false,
        payout: -1,
      },
      {
        category: 'WINNER',
        orderIndex: 2,
        playerId: p4!.id,
        playerName: p4!.id,
        camel: 'RED',
        isCorrect: true,
        payout: 5,
      },
      {
        category: 'WINNER',
        orderIndex: 3,
        playerId: p1!.id,
        playerName: 'อาร์ม',
        camel: 'RED',
        isCorrect: true,
        payout: 3,
      },
      // LOSER sorted by seq: 2 (p1), 5 (p2), 7 (p3)
      {
        category: 'LOSER',
        orderIndex: 0,
        playerId: p1!.id,
        playerName: 'อาร์ม',
        camel: 'PURPLE',
        isCorrect: true,
        payout: 8,
      },
      {
        category: 'LOSER',
        orderIndex: 1,
        playerId: p2!.id,
        playerName: 'บีม',
        camel: 'BLUE',
        isCorrect: false,
        payout: -1,
      },
      {
        category: 'LOSER',
        orderIndex: 2,
        playerId: p3!.id,
        playerName: p3!.name,
        camel: 'PURPLE',
        isCorrect: true,
        payout: 5,
      },
    ]);

    expect(plan.totalDeltaByPlayer).toEqual({
      [p1!.id]: 3 + 8,
      [p2!.id]: 8 - 1,
      [p3!.id]: -1 + 5,
      [p4!.id]: 5,
    });
  });

  it('returns empty steps and empty totalDeltaByPlayer when zero overall bets are placed', () => {
    const state = createGame(7, 3);
    // ranking is null mid-game -> falls back to rankRacing(state)
    expect(state.ranking).toBeNull();
    const expectedRanking = rankRacing(state);

    const seats = state.players.map((p, i) => ({ playerId: p.id, name: `Seat ${i + 1}` }));
    const plan = buildOverallRevealPlan(state, seats);

    expect(plan.winnerCamel).toBe(expectedRanking[0]);
    expect(plan.loserCamel).toBe(expectedRanking[expectedRanking.length - 1]);
    expect(plan.steps).toEqual([]);
    expect(plan.totalDeltaByPlayer).toEqual({});
  });

  it('applies the exact overall prize ladder [8, 5, 3, 2, 1, 1] for 6 correct bets in one category', () => {
    const state = createGame(99, 6);
    state.ranking = ['BLUE', 'RED', 'YELLOW', 'GREEN', 'PURPLE'];

    // All 6 players bet correctly on BLUE for WINNER with reversed seq order
    state.players.forEach((p, idx) => {
      p.overall = [{ category: 'WINNER', camel: 'BLUE', seq: 60 - idx * 10 }];
    });

    const seats = state.players.map((p) => ({ playerId: p.id, name: `P-${p.id}` }));
    const plan = buildOverallRevealPlan(state, seats);

    expect(plan.steps).toHaveLength(6);
    expect(plan.steps.map((s) => s.orderIndex)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(plan.steps.map((s) => s.payout)).toEqual([8, 5, 3, 2, 1, 1]);
    expect(plan.steps.every((s) => s.isCorrect && s.category === 'WINNER')).toBe(true);
    // Earliest seq (player index 5, seq=10) gets +8, latest (player index 0, seq=60) gets +1
    expect(plan.steps.map((s) => s.playerId)).toEqual(
      [...state.players].reverse().map((p) => p.id),
    );
    expect(plan.totalDeltaByPlayer[state.players[5]!.id]).toBe(8);
    expect(plan.totalDeltaByPlayer[state.players[4]!.id]).toBe(5);
    expect(plan.totalDeltaByPlayer[state.players[3]!.id]).toBe(3);
    expect(plan.totalDeltaByPlayer[state.players[2]!.id]).toBe(2);
    expect(plan.totalDeltaByPlayer[state.players[1]!.id]).toBe(1);
    expect(plan.totalDeltaByPlayer[state.players[0]!.id]).toBe(1);
  });

  it('matches every PAYOUT line emitted in state.log after RACE_FINISHED in real simulated games', () => {
    const scenarios = [
      { seed: 101, playerCount: 4 },
      { seed: 202, playerCount: 5 },
      { seed: 303, playerCount: 6 },
    ];

    for (const { seed, playerCount } of scenarios) {
      const state: GameState = createGame(seed, playerCount);

      // Phase 1: Have every player place multiple WINNER and LOSER overall bets
      // across varied camels (some will match winner/loser, some will be wrong).
      let betRounds = 0;
      const totalPlannedBets = playerCount * 2;
      while (state.phase === 'PLAYER_TURN' && betRounds < totalPlannedBets) {
        const actor = activePlayer(state);
        const category: BetCategory = betRounds % 2 === 0 ? 'WINNER' : 'LOSER';
        const camel: RacingColor = actor.hand[betRounds % actor.hand.length]!;
        const events = tryDispatch(state, actor.id, { type: 'PLACE_OVERALL', category, camel });
        expect(events.some((e) => e.kind === 'ACTION_REJECTED')).toBe(false);
        betRounds += 1;
      }

      // Also place a few more bets targeting current leader/trailer mid-race
      let turns = 0;
      let midRaceBets = 0;
      while (state.phase === 'PLAYER_TURN' && turns < 500) {
        const actor = activePlayer(state);
        if (turns % 7 === 0 && midRaceBets < playerCount && actor.hand.length > 0) {
          const currentRank = rankRacing(state);
          const category: BetCategory = midRaceBets % 2 === 0 ? 'WINNER' : 'LOSER';
          const preferred = category === 'WINNER'
            ? currentRank[0]!
            : currentRank[currentRank.length - 1]!;
          const camel = actor.hand.includes(preferred) ? preferred : actor.hand[0]!;
          const events = tryDispatch(state, actor.id, { type: 'PLACE_OVERALL', category, camel });
          expect(events.some((e) => e.kind === 'ACTION_REJECTED')).toBe(false);
          midRaceBets += 1;
        } else {
          const events = tryDispatch(state, actor.id, { type: 'ROLL' });
          expect(events.some((e) => e.kind === 'ACTION_REJECTED')).toBe(false);
        }
        turns += 1;
      }

      expect(state.phase).toBe('GAME_OVER');
      expect(state.ranking).not.toBeNull();

      const seats = state.players.map((p, idx) => ({
        playerId: p.id,
        name: `Player-${idx + 1}`,
      }));
      const plan = buildOverallRevealPlan(state, seats);

      // Extract post-RACE_FINISHED events from state.log
      const raceFinishedIdx = state.log.findIndex((e) => e.kind === 'RACE_FINISHED');
      expect(raceFinishedIdx).toBeGreaterThanOrEqual(0);
      const postFinish = state.log.slice(raceFinishedIdx + 1);

      // Verify OVERALL_REVEALED card sequence matches plan.steps 1-to-1
      const revealedEvents = postFinish.filter(
        (e): e is Extract<GameEvent, { kind: 'OVERALL_REVEALED' }> => e.kind === 'OVERALL_REVEALED',
      );
      expect(revealedEvents.map((e) => e.category)).toEqual(['WINNER', 'LOSER']);
      const expectedRevealedCards = revealedEvents.flatMap((e) =>
        e.cards.map((c, orderIndex) => ({
          category: e.category,
          orderIndex,
          playerId: c.playerId,
          camel: c.camel,
        })),
      );
      expect(
        plan.steps.map((s) => ({
          category: s.category,
          orderIndex: s.orderIndex,
          playerId: s.playerId,
          camel: s.camel,
        })),
      ).toEqual(expectedRevealedCards);

      // Parse every PAYOUT event line emitted after RACE_FINISHED
      const payoutEvents = postFinish.filter(
        (e): e is Extract<GameEvent, { kind: 'PAYOUT' }> => e.kind === 'PAYOUT',
      );

      interface ParsedPayoutLine {
        category: BetCategory;
        camel: RacingColor;
        isCorrect: boolean;
        payout: number;
      }

      const lineRegex = /^overall-(WINNER|LOSER) ([A-Z]+) (?:correct #\d+ \+(\d+)|wrong -(\d+))$/;
      const simLinesByPlayerAndCategory = new Map<string, ParsedPayoutLine[]>();
      const simDeltaByPlayer: Record<string, number> = {};

      for (const ev of payoutEvents) {
        simDeltaByPlayer[ev.playerId] = (simDeltaByPlayer[ev.playerId] ?? 0) + ev.delta;
        let lineSum = 0;
        for (const line of ev.lines) {
          const match = lineRegex.exec(line);
          expect(match, `Unexpected overall payout line: ${line}`).not.toBeNull();
          const category = match![1] as BetCategory;
          const camel = match![2] as RacingColor;
          expect(RACING_COLORS).toContain(camel);
          const isCorrect = match![3] !== undefined;
          const payout = isCorrect ? Number(match![3]) : -Number(match![4]);
          lineSum += payout;

          const key = `${ev.playerId}:${category}`;
          const list = simLinesByPlayerAndCategory.get(key) ?? [];
          list.push({ category, camel, isCorrect, payout });
          simLinesByPlayerAndCategory.set(key, list);
        }
        expect(lineSum).toBe(ev.delta);
      }

      // Group plan.steps by (playerId, category) in reveal order and assert exact match
      const planLinesByPlayerAndCategory = new Map<string, ParsedPayoutLine[]>();
      for (const step of plan.steps) {
        const key = `${step.playerId}:${step.category}`;
        const list = planLinesByPlayerAndCategory.get(key) ?? [];
        list.push({
          category: step.category,
          camel: step.camel,
          isCorrect: step.isCorrect,
          payout: step.payout,
        });
        planLinesByPlayerAndCategory.set(key, list);
      }

      expect([...planLinesByPlayerAndCategory.keys()].sort()).toEqual(
        [...simLinesByPlayerAndCategory.keys()].sort(),
      );
      for (const [key, planEntries] of planLinesByPlayerAndCategory.entries()) {
        expect(planEntries, `Mismatch for ${key} (seed=${seed})`).toEqual(
          simLinesByPlayerAndCategory.get(key),
        );
      }

      expect(plan.totalDeltaByPlayer).toEqual(simDeltaByPlayer);
    }
  });
});
