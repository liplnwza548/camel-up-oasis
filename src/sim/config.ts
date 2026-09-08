// Tunables + Bible constants. Rulebook-fixed values stay literal;
// anything the book leaves open lives here with an ENG tag.
import type { RacingColor } from './types.js';

export const TRACK_LENGTH = 16;
export const START_MONEY = 3;
export const MONEY_FLOOR = 0;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const PARTNERSHIP_MIN_PLAYERS = 6;

/** Fixed draw order for setup dice (D-determinism; colors symmetric). */
export const RACING_ORDER: RacingColor[] = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE'];
export const CRAZY_SETUP_ORDER = ['BLACK', 'WHITE'] as const;

/** Leg-bet piles top-first (B-001 / D6). */
export const LEG_PILE_FULL: readonly number[] = [5, 3, 2, 2];
export const PYRAMID_TICKETS_PER_LEG = 5;

/** Overall ladder by correct-order rank (B-080 / D8). Index 0 = 1st correct. */
export function overallPrize(correctRank1Based: number): number {
  if (correctRank1Based === 1) return 8;
  if (correctRank1Based === 2) return 5;
  if (correctRank1Based === 3) return 3;
  if (correctRank1Based === 4) return 2;
  return 1;
}
export const WRONG_BET_PENALTY = 1;
export const SECOND_PLACE_LEG_PRIZE = 1;
export const PYRAMID_TICKET_PRIZE = 1;
export const TILE_TRIGGER_PRIZE = 1;
