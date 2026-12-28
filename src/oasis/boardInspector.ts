// Pure read-only board inspection & public-asset projection helpers for Oasis UX.
// Imports strictly from the declared public sim surface (../sim/index.js).
import {
  CRAZY_COLORS,
  TRACK_LENGTH,
  isRacing,
  locateCamel,
  rankRacing,
  stackAt,
} from '../sim/index.js';
import type {
  CamelColor,
  GameState,
  RacingColor,
  Side,
} from '../sim/index.js';

export interface CamelInspection {
  color: CamelColor;
  isCrazy: boolean;
  space: number;
  stackOrder: CamelColor[]; // bottom -> top
  layerIndex: number;
  rank: number | null; // 1..5 for racing camels, null for crazy camels
  dieRolledThisLeg: boolean;
  diePipsThisLeg: 1 | 2 | 3 | null;
  legTicketHolders: Array<{ playerId: string; name: string; values: number[] }>;
  nextLegTicketValue: number | null;
}

export interface SpaceInspection {
  space: number;
  stack: CamelColor[]; // bottom -> top
  tile: { side: Side; ownerId: string; ownerName: string } | null;
}

export interface PlayerPublicAssets {
  playerId: string;
  legBets: Array<{ camel: RacingColor; value: number }>;
  tileOnBoardSpace: number | null;
  tileSide: Side | null;
  pyramidTickets: number;
  overallBetCount: number; // COUNT ONLY! NEVER include overall camel colors!
}

export function inspectCamel(
  state: GameState,
  seats: ReadonlyArray<{ playerId: string; name: string }>,
  color: CamelColor,
): CamelInspection {
  const { pos: space, idx: layerIndex } = locateCamel(state, color);
  const stackOrder = stackAt(state, space);
  const racing = isRacing(color);
  const isCrazy = !racing;

  const rank = racing ? rankRacing(state).indexOf(color) + 1 : null;

  let dieRolledThisLeg: boolean;
  let diePipsThisLeg: 1 | 2 | 3 | null;
  if (racing) {
    const rev = state.revealed.find((d) => d.kind === 'RACE' && d.color === color);
    dieRolledThisLeg = rev !== undefined;
    diePipsThisLeg = rev ? rev.pips : null;
  } else {
    const rev = state.revealed.find((d) => d.kind === 'GREY');
    dieRolledThisLeg = rev !== undefined;
    diePipsThisLeg = rev && rev.greyColor === color ? rev.pips : null;
  }

  const seatNames = new Map(seats.map((s) => [s.playerId, s.name]));
  const legTicketHolders: Array<{ playerId: string; name: string; values: number[] }> = [];
  if (racing) {
    for (const p of state.players) {
      const values = p.legBets
        .filter((b) => b.camel === color)
        .map((b) => b.value)
        .sort((a, b) => b - a);
      if (values.length > 0) {
        legTicketHolders.push({
          playerId: p.id,
          name: seatNames.get(p.id) ?? p.name,
          values,
        });
      }
    }
  }

  const nextLegTicketValue = racing ? (state.legBetPiles[color]?.[0] ?? null) : null;

  return {
    color,
    isCrazy,
    space,
    stackOrder,
    layerIndex,
    rank,
    dieRolledThisLeg,
    diePipsThisLeg,
    legTicketHolders,
    nextLegTicketValue,
  };
}

export function inspectSpace(
  state: GameState,
  seats: ReadonlyArray<{ playerId: string; name: string }>,
  space: number,
): SpaceInspection {
  const stack = stackAt(state, space);
  const owner = state.players.find(
    (p) => p.tile.location.kind === 'board' && p.tile.location.position === space,
  );
  const tile = owner
    ? {
        side: owner.tile.side,
        ownerId: owner.id,
        ownerName: seats.find((s) => s.playerId === owner.id)?.name ?? owner.name,
      }
    : null;

  return { space, stack, tile };
}

export function computeTileThreatSpaces(
  state: GameState,
  legalSpaces: readonly number[],
): Map<number, number> {
  const legalSet = new Set(legalSpaces);
  const threats = new Map<number, number>();
  if (legalSet.size === 0) return threats;

  const camelPos = new Map<CamelColor, number>();
  for (const [key, stack] of Object.entries(state.stacks)) {
    const pos = Number(key);
    for (const c of stack) {
      camelPos.set(c, pos);
    }
  }

  const bump = (space: number): void => {
    if (legalSet.has(space)) {
      threats.set(space, (threats.get(space) ?? 0) + 1);
    }
  };

  for (const die of state.pyramid) {
    if (die.kind === 'RACE') {
      const p = camelPos.get(die.color);
      if (p !== undefined && p >= 1 && p <= TRACK_LENGTH) {
        for (let step = 1; step <= 3; step++) {
          bump(p + step);
        }
      }
    }
  }

  const hasGrey = state.pyramid.some((d) => d.kind === 'GREY');
  if (hasGrey) {
    for (const crazy of CRAZY_COLORS) {
      const p = camelPos.get(crazy);
      if (p !== undefined && p >= 1 && p <= TRACK_LENGTH) {
        for (let step = 1; step <= 3; step++) {
          const dest = ((p - step - 1 + TRACK_LENGTH) % TRACK_LENGTH) + 1;
          bump(dest);
        }
      }
    }
  }

  return threats;
}

export function getPlayerPublicAssets(state: GameState): PlayerPublicAssets[] {
  return state.players.map((p) => {
    const tileOnBoardSpace = p.tile.location.kind === 'board' ? p.tile.location.position : null;
    const tileSide = p.tile.location.kind === 'board' ? p.tile.side : null;
    const maskedOverallCount = (p as { overallCount?: number }).overallCount;
    return {
      playerId: p.id,
      legBets: p.legBets.map((b) => ({ camel: b.camel, value: b.value })),
      tileOnBoardSpace,
      tileSide,
      pyramidTickets: p.tickets,
      // STRICT PRIVACY: count only — NEVER expose overall camel colors or categories.
      overallBetCount:
        typeof maskedOverallCount === 'number' ? maskedOverallCount : p.overall.length,
    };
  });
}
