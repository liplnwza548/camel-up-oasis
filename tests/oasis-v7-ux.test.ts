// Oasis v7 UX logic unit tests: boardInspector (inspectCamel, inspectSpace,
// computeTileThreatSpaces, getPlayerPublicAssets) + strict overall-bet privacy.
import { describe, expect, it } from 'vitest';
import {
  activePlayer,
  createGame,
  legalTileSpaces,
  locateCamel,
  playerView,
  rankRacing,
  tryDispatch,
} from '../src/sim/index.js';
import type { GameEvent, GameState, Intent, RacingColor } from '../src/sim/index.js';
import {
  computeTileThreatSpaces,
  getPlayerPublicAssets,
  inspectCamel,
  inspectSpace,
} from '../src/oasis/boardInspector.js';

function seatsFor(state: GameState, overrides?: Record<string, string>) {
  return state.players.map((p) => ({
    playerId: p.id,
    name: overrides?.[p.id] ?? p.name,
  }));
}

function dispatchOk(state: GameState, playerId: string, intent: Intent): GameEvent[] {
  const events = tryDispatch(state, playerId, intent);
  expect(events.some((e) => e.kind === 'ACTION_REJECTED')).toBe(false);
  return events;
}

describe('boardInspector: inspectCamel', () => {
  it('reports rank, stackOrder, layerIndex, ticket holders, and next ticket for racing camels', () => {
    const state = createGame(42, 3, ['อลิซ', 'บ็อบ', 'ชาร์ลี']);
    const seats = seatsFor(state, { P0: 'Alice Custom', P1: 'Bob Custom', P2: 'Charlie Custom' });

    // Have two players take leg bets on RED so we verify descending values + multiple holders
    const pFirst = activePlayer(state).id;
    dispatchOk(state, pFirst, { type: 'TAKE_LEG_BET', camel: 'RED' }); // 5
    const pSecond = activePlayer(state).id;
    dispatchOk(state, pSecond, { type: 'TAKE_LEG_BET', camel: 'RED' }); // 3
    const pThird = activePlayer(state).id;
    dispatchOk(state, pThird, { type: 'TAKE_LEG_BET', camel: 'BLUE' });
    // pFirst takes a second RED ticket (2)
    dispatchOk(state, pFirst, { type: 'TAKE_LEG_BET', camel: 'RED' }); // 2

    const info = inspectCamel(state, seats, 'RED');
    const loc = locateCamel(state, 'RED');
    const ranking = rankRacing(state);

    expect(info.color).toBe('RED');
    expect(info.isCrazy).toBe(false);
    expect(info.space).toBe(loc.pos);
    expect(info.layerIndex).toBe(loc.idx);
    expect(info.stackOrder).toEqual(state.stacks[String(loc.pos)]);
    expect(info.rank).toBe(ranking.indexOf('RED') + 1);
    expect(info.dieRolledThisLeg).toBe(false);
    expect(info.diePipsThisLeg).toBeNull();
    expect(info.nextLegTicketValue).toBe(2); // [5, 3, 2, 2] -> 2 remaining

    // Holders match seat display names and descending ticket values
    const holderFirst = info.legTicketHolders.find((h) => h.playerId === pFirst)!;
    const holderSecond = info.legTicketHolders.find((h) => h.playerId === pSecond)!;
    expect(holderFirst.values).toEqual([5, 2]);
    expect(holderFirst.name).toBe(seats.find((s) => s.playerId === pFirst)!.name);
    expect(holderSecond.values).toEqual([3]);
    expect(info.legTicketHolders).toHaveLength(2);

    // Defensive copy check on stackOrder
    info.stackOrder.push('BLACK');
    expect(state.stacks[String(loc.pos)]).not.toEqual(info.stackOrder);

    // Exhaust RED pile completely -> nextLegTicketValue becomes null
    dispatchOk(state, activePlayer(state).id, { type: 'TAKE_LEG_BET', camel: 'RED' });
    expect(inspectCamel(state, seats, 'RED').nextLegTicketValue).toBeNull();
  });

  it('tracks rolled racing die status and pips accurately after ROLL', () => {
    const state = createGame(7, 3);
    const seats = seatsFor(state);

    // Roll until at least one racing die is revealed
    let rolledColor: RacingColor | null = null;
    let rolledPips: 1 | 2 | 3 | null = null;
    for (let i = 0; i < 4; i++) {
      dispatchOk(state, activePlayer(state).id, { type: 'ROLL' });
      const raceRev = state.revealed.find((d) => d.kind === 'RACE');
      if (raceRev && raceRev.color) {
        rolledColor = raceRev.color;
        rolledPips = raceRev.pips;
        break;
      }
    }
    expect(rolledColor).not.toBeNull();

    const rolledInfo = inspectCamel(state, seats, rolledColor!);
    expect(rolledInfo.dieRolledThisLeg).toBe(true);
    expect(rolledInfo.diePipsThisLeg).toBe(rolledPips);

    // Pick an unrolled racing camel and confirm it is still unrolled
    const unrolledDie = state.pyramid.find((d) => d.kind === 'RACE');
    expect(unrolledDie).toBeDefined();
    if (unrolledDie && unrolledDie.kind === 'RACE') {
      const unrolledInfo = inspectCamel(state, seats, unrolledDie.color);
      expect(unrolledInfo.dieRolledThisLeg).toBe(false);
      expect(unrolledInfo.diePipsThisLeg).toBeNull();
    }
  });

  it('handles crazy camels before and after GREY die is rolled', () => {
    const state = createGame(19, 3);
    const seats = seatsFor(state);

    // Before GREY die rolled
    const blackBefore = inspectCamel(state, seats, 'BLACK');
    const whiteBefore = inspectCamel(state, seats, 'WHITE');
    expect(blackBefore.isCrazy).toBe(true);
    expect(blackBefore.rank).toBeNull();
    expect(blackBefore.legTicketHolders).toEqual([]);
    expect(blackBefore.nextLegTicketValue).toBeNull();
    expect(blackBefore.dieRolledThisLeg).toBe(false);
    expect(blackBefore.diePipsThisLeg).toBeNull();
    expect(whiteBefore.dieRolledThisLeg).toBe(false);
    expect(whiteBefore.diePipsThisLeg).toBeNull();

    // Reveal GREY die with greyColor = 'BLACK', pips = 3
    state.pyramid = state.pyramid.filter((d) => d.kind !== 'GREY');
    state.revealed.push({ kind: 'GREY', pips: 3, greyColor: 'BLACK' });

    const blackAfter = inspectCamel(state, seats, 'BLACK');
    const whiteAfter = inspectCamel(state, seats, 'WHITE');
    expect(blackAfter.dieRolledThisLeg).toBe(true);
    expect(blackAfter.diePipsThisLeg).toBe(3);
    // Grey die was rolled for both, but only BLACK got the greyColor pips
    expect(whiteAfter.dieRolledThisLeg).toBe(true);
    expect(whiteAfter.diePipsThisLeg).toBeNull();
  });

  it('handles camels on raw spaces beyond 16 or below 1', () => {
    const state = createGame(5, 3);
    const seats = seatsFor(state);
    state.stacks = {
      '18': ['RED', 'BLUE'],
      '10': ['GREEN'],
      '5': ['YELLOW', 'PURPLE'],
      '0': ['BLACK'],
      '14': ['WHITE'],
    };

    const blue = inspectCamel(state, seats, 'BLUE');
    expect(blue.space).toBe(18);
    expect(blue.stackOrder).toEqual(['RED', 'BLUE']);
    expect(blue.layerIndex).toBe(1);
    expect(blue.rank).toBe(1); // top of space 18

    const red = inspectCamel(state, seats, 'RED');
    expect(red.space).toBe(18);
    expect(red.layerIndex).toBe(0);
    expect(red.rank).toBe(2);

    const black = inspectCamel(state, seats, 'BLACK');
    expect(black.space).toBe(0);
    expect(black.rank).toBeNull();
  });
});

describe('boardInspector: inspectSpace', () => {
  it('returns occupied stack, placed tile with owner name, and empty space cleanly', () => {
    const state = createGame(11, 3, ['หนึ่ง', 'สอง', 'สาม']);
    const seats = seatsFor(state, { P0: 'One', P1: 'Two', P2: 'Three' });

    // Occupied space (where RED stands)
    const redPos = locateCamel(state, 'RED').pos;
    const occupied = inspectSpace(state, seats, redPos);
    expect(occupied.space).toBe(redPos);
    expect(occupied.stack).toEqual(state.stacks[String(redPos)]);
    expect(occupied.tile).toBeNull();
    // Mutating returned stack does not touch state
    occupied.stack.pop();
    expect(state.stacks[String(redPos)]!.length).toBeGreaterThan(occupied.stack.length);

    // Place a tile on a legal space via tryDispatch
    const actor = activePlayer(state);
    const legal = legalTileSpaces(state, actor);
    expect(legal.length).toBeGreaterThanOrEqual(2);
    const tileSpace = legal[0]!;
    const emptySpace = legal[legal.length - 1]!;

    dispatchOk(state, actor.id, { type: 'PLACE_TILE', position: tileSpace, side: 'BOO' });

    const tiled = inspectSpace(state, seats, tileSpace);
    expect(tiled.space).toBe(tileSpace);
    expect(tiled.stack).toEqual([]);
    expect(tiled.tile).toEqual({
      side: 'BOO',
      ownerId: actor.id,
      ownerName: seats.find((s) => s.playerId === actor.id)!.name,
    });

    // Empty untiled space
    const empty = inspectSpace(state, seats, emptySpace);
    expect(empty).toEqual({ space: emptySpace, stack: [], tile: null });
  });
});

describe('boardInspector: computeTileThreatSpaces', () => {
  it('counts unrolled racing camels 1..3 spaces ahead and ignores already-rolled camels', () => {
    const state = createGame(33, 3);
    state.stacks = {
      '4': ['RED', 'BLUE'], // both at 4 -> threaten 5, 6, 7
      '6': ['GREEN'],       // at 6 -> threatens 7, 8, 9 (if unrolled)
      '2': ['YELLOW'],      // at 2 -> threatens 3, 4, 5 (will mark rolled)
      '10': ['PURPLE'],     // at 10 -> threatens 11, 12, 13
      '15': ['BLACK'],      // crazy
      '16': ['WHITE'],      // crazy
    };
    // Remove YELLOW and GREY from pyramid (already rolled this leg)
    state.pyramid = [
      { kind: 'RACE', color: 'RED' },
      { kind: 'RACE', color: 'BLUE' },
      { kind: 'RACE', color: 'GREEN' },
      { kind: 'RACE', color: 'PURPLE' },
    ];

    const legal = [3, 5, 7, 8, 9, 12, 14];
    const threats = computeTileThreatSpaces(state, legal);

    // Space 3: only YELLOW could reach it, but YELLOW already rolled -> omitted (score 0)
    expect(threats.has(3)).toBe(false);
    // Space 5: RED (+1) + BLUE (+1) = 2 (YELLOW ignored)
    expect(threats.get(5)).toBe(2);
    // Space 7: RED (+1) + BLUE (+1) + GREEN (+1) = 3
    expect(threats.get(7)).toBe(3);
    // Space 8, 9: GREEN (+1)
    expect(threats.get(8)).toBe(1);
    expect(threats.get(9)).toBe(1);
    // Space 12: PURPLE (+1)
    expect(threats.get(12)).toBe(1);
    // Space 14: GREY already rolled, no racing camel in 11..13 -> omitted
    expect(threats.has(14)).toBe(false);
    // Non-legal space 6 must not appear even though RED/BLUE are 2 behind it
    expect(threats.has(6)).toBe(false);
  });

  it('handles crazy camel backward wrap (1 -> 16, 15, 14) when GREY die is in pyramid', () => {
    const state = createGame(44, 3);
    state.stacks = {
      '5': ['RED', 'BLUE', 'GREEN', 'YELLOW', 'PURPLE'],
      '1': ['BLACK'], // wraps backward to 16, 15, 14
      '2': ['WHITE'], // moves backward to 1, 16, 15
    };
    // Only GREY remains in pyramid
    state.pyramid = [{ kind: 'GREY' }];

    const legal = [1, 12, 13, 14, 15, 16];
    const threats = computeTileThreatSpaces(state, legal);

    expect(threats.get(16)).toBe(2); // BLACK (step 1) + WHITE (step 2)
    expect(threats.get(15)).toBe(2); // BLACK (step 2) + WHITE (step 3)
    expect(threats.get(14)).toBe(1); // BLACK (step 3)
    expect(threats.get(1)).toBe(1);  // WHITE (step 1)
    expect(threats.has(13)).toBe(false);
    expect(threats.has(12)).toBe(false);

    // Once GREY is rolled (removed from pyramid), no crazy threats remain
    state.pyramid = [];
    expect(computeTileThreatSpaces(state, legal).size).toBe(0);
  });
});

describe('boardInspector: getPlayerPublicAssets', () => {
  it('returns public assets accurately and strictly hides secret overall bet colors and categories', () => {
    const state = createGame(99, 3, ['P-A', 'P-B', 'P-C']);

    // Turn 1: Player A places a secret WINNER overall bet on PURPLE
    const pA = activePlayer(state).id;
    dispatchOk(state, pA, { type: 'PLACE_OVERALL', category: 'WINNER', camel: 'PURPLE' });

    // Turn 2: Player B places a CHEER tile on a legal space
    const pB = activePlayer(state);
    const tileSpace = legalTileSpaces(state, pB)[0]!;
    dispatchOk(state, pB.id, { type: 'PLACE_TILE', position: tileSpace, side: 'CHEER' });

    // Turn 3: Player C rolls (earns 1 pyramid ticket) and takes no overall bet
    const pC = activePlayer(state).id;
    dispatchOk(state, pC, { type: 'ROLL' });

    // Turn 4: Player A takes a leg bet on RED (different from secret overall PURPLE)
    dispatchOk(state, pA, { type: 'TAKE_LEG_BET', camel: 'RED' });

    // Turn 5: Player B places a secret LOSER overall bet on GREEN
    dispatchOk(state, pB.id, { type: 'PLACE_OVERALL', category: 'LOSER', camel: 'GREEN' });

    const assets = getPlayerPublicAssets(state);
    const assetA = assets.find((a) => a.playerId === pA)!;
    const assetB = assets.find((a) => a.playerId === pB.id)!;
    const assetC = assets.find((a) => a.playerId === pC)!;

    expect(assetA).toEqual({
      playerId: pA,
      legBets: [{ camel: 'RED', value: 5 }],
      tileOnBoardSpace: null,
      tileSide: null,
      pyramidTickets: 0,
      overallBetCount: 1,
    });
    expect(assetB).toEqual({
      playerId: pB.id,
      legBets: [],
      tileOnBoardSpace: tileSpace,
      tileSide: 'CHEER',
      pyramidTickets: 0,
      overallBetCount: 1,
    });
    expect(assetC).toEqual({
      playerId: pC,
      legBets: [],
      tileOnBoardSpace: null,
      tileSide: null,
      pyramidTickets: 1,
      overallBetCount: 0,
    });

    // STRICT PRIVACY ASSERTION on raw state serialization
    const serialized = JSON.stringify(assets);
    expect(serialized).toContain('"overallBetCount":1');
    expect(serialized).not.toContain('PURPLE');
    expect(serialized).not.toContain('GREEN');
    expect(serialized).not.toContain('WINNER');
    expect(serialized).not.toContain('LOSER');

    // Works identically on a masked playerView for another viewer (P-C)
    const maskedAssets = getPlayerPublicAssets(playerView(state, pC));
    expect(maskedAssets).toEqual(assets);
    const maskedSerialized = JSON.stringify(maskedAssets);
    expect(maskedSerialized).toContain('"overallBetCount":1');
    expect(maskedSerialized).not.toContain('PURPLE');
    expect(maskedSerialized).not.toContain('GREEN');
    expect(maskedSerialized).not.toContain('WINNER');
    expect(maskedSerialized).not.toContain('LOSER');

    // Returned legBets is cloned (mutation does not affect state)
    assetA.legBets.push({ camel: 'BLUE', value: 3 });
    expect(state.players.find((p) => p.id === pA)!.legBets).toHaveLength(1);
  });
});
