// Pure-simulation types. Plain JSON only — no classes, no Maps, no Dates.
// See docs/GAME_STATE_MODEL.md (structure) + docs/RULES_BIBLE.md (rules).

export type RacingColor = 'RED' | 'YELLOW' | 'GREEN' | 'BLUE' | 'PURPLE';
export type CrazyColor = 'BLACK' | 'WHITE';
export type CamelColor = RacingColor | CrazyColor;
export type Side = 'CHEER' | 'BOO';
export type Phase = 'PLAYER_TURN' | 'GAME_OVER';
export type BetCategory = 'WINNER' | 'LOSER';

export const RACING_COLORS: readonly RacingColor[] = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE'];
export const CRAZY_COLORS: readonly CrazyColor[] = ['BLACK', 'WHITE'];

export function isRacing(c: CamelColor): c is RacingColor {
  return c !== 'BLACK' && c !== 'WHITE';
}

export interface RngState { seed: number; cursor: number }

export type DieInPyramid =
  | { kind: 'RACE'; color: RacingColor }
  | { kind: 'GREY' };

export interface RevealedDie {
  kind: 'RACE' | 'GREY';
  color?: RacingColor;
  pips: 1 | 2 | 3;
  greyColor?: 'WHITE' | 'BLACK';
}

export interface LegBetCard { camel: RacingColor; value: number }
export interface OverallBet { category: BetCategory; camel: RacingColor; seq: number }

export type TileLocation = { kind: 'hand' } | { kind: 'board'; position: number };

export interface PlayerState {
  id: string;
  name: string;
  money: number;
  tile: { location: TileLocation; side: Side };
  hand: RacingColor[];
  legBets: LegBetCard[];
  tickets: number;
  overall: OverallBet[];
  partnerId: string | null;
  partnerAvailable: boolean;
}

export interface GameState {
  version: 1;
  seed: number;
  rng: RngState;
  phase: Phase;
  playerCount: number;
  players: PlayerState[];
  activeIdx: number;
  starterIdx: number;
  lastRollerIdx: number;
  /** position -> stack bottom..top. Keys may be <=0 or >16. */
  stacks: Record<string, CamelColor[]>;
  pyramid: DieInPyramid[];
  revealed: RevealedDie[];
  legBetPiles: Record<RacingColor, number[]>;
  pyramidTicketsLeft: number;
  leg: number;
  overallSeq: number;
  raceOver: boolean;
  ranking: RacingColor[] | null;
  byBackwardCross: boolean;
  winners: string[] | null;
  finalMoney: Record<string, number> | null;
  log: GameEvent[];
}

// ---------- Intents (docs/INPUT_MODEL.md) ----------

export type Intent =
  | { type: 'ROLL' }
  | { type: 'PLACE_TILE'; position: number; side: Side }
  | { type: 'MOVE_TILE'; position: number; side: Side }
  | { type: 'TAKE_LEG_BET'; camel: RacingColor }
  | { type: 'PLACE_OVERALL'; category: BetCategory; camel: RacingColor }
  | { type: 'ENTER_PARTNERSHIP'; targetPlayerId: string };

// ---------- Events (docs/EVENT_MODEL.md) ----------

export type GameEvent =
  | { kind: 'GAME_STARTED'; seed: number; order: string[]; starter: string }
  | { kind: 'TURN_STARTED'; playerId: string; leg: number }
  | {
      kind: 'DIE_RELEASED'; die: RacingColor | 'GREY';
      pips: 1 | 2 | 3; greyColor?: 'WHITE' | 'BLACK'; mover?: CamelColor;
    }
  | { kind: 'PYRAMID_TICKET_TAKEN'; playerId: string; remaining: number }
  | {
      kind: 'CAMEL_MOVED'; mover: CamelColor; dir: 1 | -1;
      from: number; to: number; carried: CamelColor[];
    }
  | { kind: 'STACK_LANDED'; space: number; stack: CamelColor[]; mode: 'TOP' | 'UNDER' }
  | { kind: 'TILE_PLACED'; tile: string; pos: number; side: Side }
  | { kind: 'TILE_MOVED'; tile: string; from: number; to: number; side: Side }
  | {
      kind: 'TILE_TRIGGERED'; tile: string; owner: string; side: Side;
      delta: 1 | -1; shifted: CamelColor[];
    }
  | { kind: 'LEG_BET_TAKEN'; playerId: string; camel: RacingColor; value: number }
  | { kind: 'OVERALL_PLACED'; playerId: string; category: BetCategory; seq: number }
  | { kind: 'PARTNERSHIP_FORMED'; a: string; b: string }
  | { kind: 'LEG_ENDED'; leg: number; ranking: RacingColor[] }
  | { kind: 'PAYOUT'; playerId: string; delta: number; lines: string[] }
  | { kind: 'PARTNER_COPY'; playerId: string; from: string; amount: number; desc: string }
  | { kind: 'LEG_RESET'; leg: number; starter: string }
  | { kind: 'RACE_FINISHED'; ranking: RacingColor[]; byBackwardCross: boolean }
  | {
      kind: 'OVERALL_REVEALED'; category: BetCategory;
      cards: { playerId: string; camel: RacingColor; seq: number }[];
    }
  | { kind: 'GAME_OVER'; winners: string[]; money: Record<string, number> }
  | { kind: 'ACTION_REJECTED'; playerId: string; code: string };

/** Rejection codes (B-090). */
export type RejectCode =
  | 'WRONG_PHASE' | 'NOT_YOUR_TURN' | 'NO_TICKETS' | 'PYRAMID_EMPTY'
  | 'PILE_EMPTY' | 'CARD_NOT_IN_HAND' | 'NO_LEGAL_TILE_SPACE' | 'ILLEGAL_TILE_SPACE'
  | 'TILE_NOT_IN_HAND' | 'TILE_NOT_ON_BOARD' | 'TILE_NOOP'
  | 'PARTNERSHIP_NA' | 'PARTNER_UNAVAILABLE' | 'UNKNOWN_INTENT';

export class SimError extends Error {
  code: RejectCode;
  constructor(code: RejectCode) {
    super(`Sim rejected intent: ${code}`);
    this.code = code;
  }
}
