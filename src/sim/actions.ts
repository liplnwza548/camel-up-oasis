// Intent validation + dispatch (docs/INPUT_MODEL.md, B-020..B-090).
// The ONLY mutator of game state. Every success path appends events.
import {
  PARTNERSHIP_MIN_PLAYERS, PYRAMID_TICKETS_PER_LEG, TILE_TRIGGER_PRIZE, TRACK_LENGTH,
} from './config.js';
import { forwardDir, landUnit, moveCamelUnit, resolveGreyMover, stackAt } from './movement.js';
import { drawIndex, nextInt } from './rng.js';
import { doLegReset, finishRace, scoreLeg } from './scoring.js';
import type {
  CamelColor, GameEvent, GameState, Intent, PlayerState, RacingColor,
} from './types.js';
import { isRacing, RACING_COLORS, SimError } from './types.js';

export { createGame } from './setup.js';

function active(s: GameState): PlayerState {
  return s.players[s.activeIdx]!;
}

function mustTurn(s: GameState, playerId: string): PlayerState {
  if (s.phase !== 'PLAYER_TURN') throw new SimError('WRONG_PHASE');
  const p = active(s);
  if (p.id !== playerId) throw new SimError('NOT_YOUR_TURN');
  return p;
}

/** Legal tile spaces for `byPlayer` (B-022 / D4). */
export function legalTileSpaces(s: GameState, byPlayer: PlayerState): number[] {
  const occupied = new Set<number>();
  for (const key of Object.keys(s.stacks)) {
    const pos = Number(key);
    if (pos >= 1 && pos <= TRACK_LENGTH && s.stacks[key]!.length > 0) occupied.add(pos);
  }
  const tiled = new Set<number>();
  for (const p of s.players) {
    if (p.tile.location.kind === 'board') tiled.add(p.tile.location.position);
  }
  const out: number[] = [];
  for (let pos = 2; pos <= TRACK_LENGTH; pos++) {
    if (occupied.has(pos) || tiled.has(pos)) continue;
    if (tiled.has(pos - 1) || tiled.has(pos + 1)) continue;
    out.push(pos);
  }
  return out;
}

function tileByActivePlayerAt(s: GameState, pos: number): PlayerState | null {
  for (const p of s.players) {
    if (p.tile.location.kind === 'board' && p.tile.location.position === pos) return p;
  }
  return null;
}

export function legalIntents(s: GameState, playerId: string): Intent[] {
  if (s.phase !== 'PLAYER_TURN') return [];
  if (active(s).id !== playerId) return [];
  const p = active(s);
  const out: Intent[] = [];
  if (s.pyramidTicketsLeft > 0 && s.pyramid.length > 0) out.push({ type: 'ROLL' });
  const spaces = legalTileSpaces(s, p);
  if (p.tile.location.kind === 'hand') {
    for (const pos of spaces) {
      out.push({ type: 'PLACE_TILE', position: pos, side: 'CHEER' });
      out.push({ type: 'PLACE_TILE', position: pos, side: 'BOO' });
    }
  } else {
    const cur = p.tile.location.position;
    for (const pos of spaces.filter((x) => x !== cur)) {
      out.push({ type: 'MOVE_TILE', position: pos, side: 'CHEER' });
      out.push({ type: 'MOVE_TILE', position: pos, side: 'BOO' });
    }
  }
  for (const c of RACING_COLORS) {
    if (s.legBetPiles[c].length > 0) out.push({ type: 'TAKE_LEG_BET', camel: c });
  }
  for (const c of p.hand) {
    out.push({ type: 'PLACE_OVERALL', category: 'WINNER', camel: c });
    out.push({ type: 'PLACE_OVERALL', category: 'LOSER', camel: c });
  }
  if (s.playerCount >= PARTNERSHIP_MIN_PLAYERS && p.partnerAvailable) {
    for (const q of s.players) {
      if (q.id !== p.id && q.partnerAvailable) out.push({ type: 'ENTER_PARTNERSHIP', targetPlayerId: q.id });
    }
  }
  return out;
}

function advanceTurn(s: GameState, events: GameEvent[]): void {
  s.activeIdx = (s.activeIdx + 1) % s.playerCount;
  events.push({ kind: 'TURN_STARTED', playerId: s.players[s.activeIdx]!.id, leg: s.leg });
}

function checkRaceEnd(s: GameState): 'forward' | 'backward' | null {
  let fwd = false;
  let bwd = false;
  for (const key of Object.keys(s.stacks)) {
    const pos = Number(key);
    if (s.stacks[key]!.length === 0) continue;
    if (pos > TRACK_LENGTH) fwd = true;
    if (pos < 1) bwd = true;
  }
  if (fwd) return 'forward';
  if (bwd) return 'backward';
  return null;
}

/** Spectator trigger after a die-movement landing (B-050). Returns nothing; mutates. */
export function applyTileTrigger(
  s: GameState, arrived: CamelColor[], dest: number, events: GameEvent[],
): void {
  const owner = tileByActivePlayerAt(s, dest);
  if (!owner) return;
  const tileId = `tile-${owner.id}`;
  const side = owner.tile.side;
  owner.money += TILE_TRIGGER_PRIZE;
  events.push({ kind: 'PAYOUT', playerId: owner.id, delta: TILE_TRIGGER_PRIZE, lines: [`tile ${side} +${TILE_TRIGGER_PRIZE}`] });
  // The arrived unit sits on top (die landings are always TOP mode): lift it back
  // off and shift ±1 by orientation (D5: cheer = forward, boo = backward).
  const st = stackAt(s, dest);
  const unit = st.slice(st.length - arrived.length);
  s.stacks[String(dest)] = st.slice(0, st.length - unit.length);
  if (s.stacks[String(dest)]!.length === 0) delete s.stacks[String(dest)];
  const lead = unit[0]!;
  const fwd = forwardDir(lead);
  const delta: 1 | -1 = side === 'CHEER' ? fwd : fwd === 1 ? -1 : 1;
  const to = dest + delta;
  events.push({ kind: 'TILE_TRIGGERED', tile: tileId, owner: owner.id, side, delta, shifted: [...unit] });
  landUnit(s, unit, to, side === 'CHEER' ? 'TOP' : 'UNDER', events);
  events.push({
    kind: 'CAMEL_MOVED', mover: lead, dir: delta, from: dest, to,
    carried: unit.filter((c) => c !== lead),
  });
}

function doRoll(s: GameState, p: PlayerState, events: GameEvent[]): void {
  if (s.pyramidTicketsLeft <= 0) throw new SimError('NO_TICKETS');
  if (s.pyramid.length === 0) throw new SimError('PYRAMID_EMPTY');
  p.tickets += 1;
  s.pyramidTicketsLeft -= 1;
  events.push({ kind: 'PYRAMID_TICKET_TAKEN', playerId: p.id, remaining: s.pyramidTicketsLeft });

  const idx = drawIndex(s.rng, s.pyramid.length);
  const die = s.pyramid.splice(idx, 1)[0]!;
  const pips = nextInt(s.rng, 1, 3) as 1 | 2 | 3;
  s.lastRollerIdx = s.activeIdx;

  let lead: CamelColor;
  if (die.kind === 'RACE') {
    lead = die.color;
    s.revealed.push({ kind: 'RACE', color: die.color, pips });
    events.push({ kind: 'DIE_RELEASED', die: die.color, pips });
    const dest = moveCamelUnit(s, lead, 1, pips, events);
    applyTileTrigger(s, unitRiders(s, lead, dest), dest, events);
  } else {
    const greyColor = (nextInt(s.rng, 0, 1) === 0 ? 'WHITE' : 'BLACK') as 'WHITE' | 'BLACK';
    const mover = resolveGreyMover(s, greyColor);
    lead = mover;
    s.revealed.push({ kind: 'GREY', pips, greyColor });
    events.push({ kind: 'DIE_RELEASED', die: 'GREY', pips, greyColor, mover });
    const dest = moveCamelUnit(s, mover, -1, pips, events);
    applyTileTrigger(s, unitRiders(s, mover, dest), dest, events);
  }

  const end = checkRaceEnd(s);
  if (end) {
    finishRace(s, events, end === 'backward');
    return;
  }
  if (s.pyramidTicketsLeft === 0) {
    scoreLeg(s, events);
    doLegReset(s, events);
    return;
  }
  advanceTurn(s, events);
}

/** Riders above `lead` at `dest` right after landing (for tile-shift slicing). */
function unitRiders(s: GameState, lead: CamelColor, dest: number): CamelColor[] {
  const st = stackAt(s, dest);
  const i = st.indexOf(lead);
  if (i < 0) return [lead];
  return st.slice(i);
}

function checkTileTarget(s: GameState, p: PlayerState, position: number): void {
  if (!Number.isInteger(position) || position < 2 || position > TRACK_LENGTH) {
    throw new SimError('ILLEGAL_TILE_SPACE');
  }
  if (!legalTileSpaces(s, p).includes(position)) throw new SimError('ILLEGAL_TILE_SPACE');
}

function doPlaceTile(s: GameState, p: PlayerState, intent: Extract<Intent, { type: 'PLACE_TILE' }>, events: GameEvent[]): void {
  if (p.tile.location.kind !== 'hand') throw new SimError('TILE_NOT_IN_HAND');
  checkTileTarget(s, p, intent.position);
  p.tile.location = { kind: 'board', position: intent.position };
  p.tile.side = intent.side;
  events.push({ kind: 'TILE_PLACED', tile: `tile-${p.id}`, pos: intent.position, side: intent.side });
  advanceTurn(s, events);
}

function doMoveTile(s: GameState, p: PlayerState, intent: Extract<Intent, { type: 'MOVE_TILE' }>, events: GameEvent[]): void {
  if (p.tile.location.kind !== 'board') throw new SimError('TILE_NOT_ON_BOARD');
  const from = p.tile.location.position;
  if (intent.position === from) throw new SimError('TILE_NOOP');
  checkTileTarget(s, p, intent.position);
  p.tile.location = { kind: 'board', position: intent.position };
  p.tile.side = intent.side;
  events.push({ kind: 'TILE_MOVED', tile: `tile-${p.id}`, from, to: intent.position, side: intent.side });
  advanceTurn(s, events);
}

function doTakeLegBet(s: GameState, p: PlayerState, camel: RacingColor, events: GameEvent[]): void {
  const pile = s.legBetPiles[camel];
  if (!pile || pile.length === 0) throw new SimError('PILE_EMPTY');
  const value = pile.shift()!;
  p.legBets.push({ camel, value });
  events.push({ kind: 'LEG_BET_TAKEN', playerId: p.id, camel, value });
  advanceTurn(s, events);
}

function doPlaceOverall(
  s: GameState, p: PlayerState,
  intent: Extract<Intent, { type: 'PLACE_OVERALL' }>, events: GameEvent[],
): void {
  if (!isRacing(intent.camel)) throw new SimError('CARD_NOT_IN_HAND');
  const i = p.hand.indexOf(intent.camel);
  if (i < 0) throw new SimError('CARD_NOT_IN_HAND');
  p.hand.splice(i, 1);
  const seq = s.overallSeq++;
  p.overall.push({ category: intent.category, camel: intent.camel, seq });
  events.push({ kind: 'OVERALL_PLACED', playerId: p.id, category: intent.category, seq });
  advanceTurn(s, events);
}

function doEnterPartnership(
  s: GameState, p: PlayerState,
  intent: Extract<Intent, { type: 'ENTER_PARTNERSHIP' }>, events: GameEvent[],
): void {
  if (s.playerCount < PARTNERSHIP_MIN_PLAYERS) throw new SimError('PARTNERSHIP_NA');
  if (!p.partnerAvailable || p.partnerId) throw new SimError('PARTNER_UNAVAILABLE');
  const q = s.players.find((x) => x.id === intent.targetPlayerId);
  if (!q || q.id === p.id || !q.partnerAvailable || q.partnerId) {
    throw new SimError('PARTNER_UNAVAILABLE');
  }
  p.partnerAvailable = false;
  q.partnerAvailable = false;
  p.partnerId = q.id;
  q.partnerId = p.id;
  events.push({ kind: 'PARTNERSHIP_FORMED', a: p.id, b: q.id });
  advanceTurn(s, events);
}

/**
 * Dispatch one intent. Returns the events committed in this turn.
 * Throws SimError (state untouched) on illegal intents — callers convert to
 * ACTION_REJECTED events at the session layer.
 */
export function dispatch(s: GameState, playerId: string, intent: Intent): GameEvent[] {
  const p = mustTurn(s, playerId);
  const events: GameEvent[] = [];
  switch (intent.type) {
    case 'ROLL': doRoll(s, p, events); break;
    case 'PLACE_TILE': doPlaceTile(s, p, intent, events); break;
    case 'MOVE_TILE': doMoveTile(s, p, intent, events); break;
    case 'TAKE_LEG_BET': doTakeLegBet(s, p, intent.camel, events); break;
    case 'PLACE_OVERALL': doPlaceOverall(s, p, intent, events); break;
    case 'ENTER_PARTNERSHIP': doEnterPartnership(s, p, intent, events); break;
    default: throw new SimError('UNKNOWN_INTENT');
  }
  s.log.push(...events);
  return events;
}

/** Session helper: dispatch, converting rejections to ACTION_REJECTED events. */
export function tryDispatch(s: GameState, playerId: string, intent: Intent): GameEvent[] {
  try {
    return dispatch(s, playerId, intent);
  } catch (e) {
    const code = e instanceof SimError ? e.code : 'UNKNOWN_INTENT';
    const ev: GameEvent = { kind: 'ACTION_REJECTED', playerId, code };
    s.log.push(ev);
    return [ev];
  }
}

export { PYRAMID_TICKETS_PER_LEG };
