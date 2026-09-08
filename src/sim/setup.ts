// Setup: deterministic board construction (B-010 / D3 / ENG-1).
import {
  LEG_PILE_FULL, MAX_PLAYERS, MIN_PLAYERS, PYRAMID_TICKETS_PER_LEG,
  RACING_ORDER, CRAZY_SETUP_ORDER, START_MONEY,
} from './config.js';
import { createRng, drawIndex, nextInt, shuffle } from './rng.js';
import type { CamelColor, GameEvent, GameState, RacingColor } from './types.js';
import { RACING_COLORS } from './types.js';

export function defaultName(i: number): string {
  return `ผู้เล่น ${i + 1}`;
}

export function createGame(seed: number, playerCount: number, names?: string[]): GameState {
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new RangeError(`playerCount must be ${MIN_PLAYERS}..${MAX_PLAYERS}`);
  }
  const rng = createRng(seed);
  const events: GameEvent[] = [];

  const players = Array.from({ length: playerCount }, (_, i) => ({
    id: `P${i}`,
    name: names?.[i] ?? defaultName(i),
    money: START_MONEY,
    tile: { location: { kind: 'hand' } as const, side: 'CHEER' as const },
    hand: [...RACING_COLORS] as RacingColor[],
    legBets: [],
    tickets: 0,
    overall: [],
    partnerId: null as string | null,
    partnerAvailable: playerCount >= 6,
  }));

  // Seats + starter (ENG-1: RNG replaces table "youngest").
  const order = shuffle(rng, players.map((p) => p.id));
  orderedPlayers(players, order);
  const starterIdx = drawIndex(rng, playerCount);

  // Racing camels: roll 5 dice together, place on 1/2/3, shuffle same-space stacks.
  const stacks: Record<string, CamelColor[]> = {};
  const faces = new Map<RacingColor, number>();
  for (const color of RACING_ORDER) faces.set(color, nextInt(rng, 1, 3));
  for (let space = 1; space <= 3; space++) {
    const group = RACING_ORDER.filter((c) => faces.get(c) === space);
    if (group.length > 0) stacks[String(space)] = shuffle(rng, [...group]);
  }

  // Crazy camels: grey roll each → 1/2/3 maps to 16/15/14 (D3).
  const mapRoll = (pips: number): number => (pips === 1 ? 16 : pips === 2 ? 15 : 14);
  for (const crazy of CRAZY_SETUP_ORDER) {
    const pips = nextInt(rng, 1, 3);
    const dest = mapRoll(pips);
    const st = stacks[String(dest)] ?? [];
    stacks[String(dest)] = [...st, crazy];
  }

  const s: GameState = {
    version: 1,
    seed,
    rng,
    phase: 'PLAYER_TURN',
    playerCount,
    players,
    activeIdx: starterIdx,
    starterIdx,
    lastRollerIdx: starterIdx,
    stacks,
    pyramid: [
      ...RACING_COLORS.map((color) => ({ kind: 'RACE' as const, color })),
      { kind: 'GREY' as const },
    ],
    revealed: [],
    legBetPiles: Object.fromEntries(
      RACING_COLORS.map((c) => [c, [...LEG_PILE_FULL]]),
    ) as Record<RacingColor, number[]>,
    pyramidTicketsLeft: PYRAMID_TICKETS_PER_LEG,
    leg: 1,
    overallSeq: 0,
    raceOver: false,
    ranking: null,
    byBackwardCross: false,
    winners: null,
    finalMoney: null,
    log: events,
  };

  events.push({ kind: 'GAME_STARTED', seed, order: players.map((p) => p.id), starter: players[starterIdx]!.id });
  events.push({ kind: 'TURN_STARTED', playerId: players[starterIdx]!.id, leg: 1 });
  return s;
}

/** Reorder players array to shuffled seat order (ids stay stable). */
function orderedPlayers(
  players: GameState['players'], order: string[],
): void {
  const byId = new Map(players.map((p) => [p.id, p]));
  players.length = 0;
  for (const id of order) players.push(byId.get(id)!);
}
