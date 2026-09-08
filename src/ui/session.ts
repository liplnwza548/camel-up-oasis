// Pass-and-play session controller (DOM-free, unit-testable).
// Pipeline enforced: INPUT -> INTENT -> tryDispatch (validation+sim) -> projection.
// UI renders from Session only; never duplicates rules (legalIntents comes from sim).
import {
  activePlayer, createGame, tryDispatch,
} from '../sim/index.js';
import type { GameEvent, GameState, Intent } from '../sim/index.js';
import type { SeatKind } from '../ai/policy.js';

export interface Seat {
  playerId: string;
  name: string;
  kind: SeatKind;
}

export interface Session {
  state: GameState;
  /** Non-null = show handoff screen for this player before revealing the turn. */
  handoffFor: string | null;
  /** Last rejection code (null after a successful intent). */
  rejected: string | null;
  /** Events committed by the most recent intent. */
  lastEvents: GameEvent[];
  /** Seat controllers (human/bot) by player id. */
  seats: Seat[];
  /** Monotonic bot-decision counter (deterministic decide seeds). */
  botClock: number;
}

export function randomSeed(): number {
  return (Math.random() * 0x7fffffff) | 0;
}

export function createSession(
  playerCount: number, names: string[], seed: number, kinds: SeatKind[] = [],
): Session {
  const state = createGame(seed, playerCount, names);
  // Names are the stable user identity across the setup shuffle: kinds ride
  // with names (duplicate names share the first kind — documented edge).
  const kindByName = new Map(names.map((n, i) => [n, kinds[i] ?? 'human' as SeatKind]));
  const seats: Seat[] = state.players.map((p) => ({
    playerId: p.id,
    name: p.name,
    kind: kindByName.get(p.name) ?? 'human',
  }));
  return {
    state,
    handoffFor: activePlayer(state).id,
    rejected: null,
    lastEvents: [],
    seats,
    botClock: 0,
  };
}

export function seatKind(s: Session, playerId: string): SeatKind {
  return s.seats.find((x) => x.playerId === playerId)?.kind ?? 'human';
}

/** Independent decide seed: match seed mixed with the monotonic bot clock. */
export function nextBotSeed(s: Session): number {
  s.botClock += 1;
  return ((s.state.seed ^ Math.imul(s.botClock, 2654435761)) >>> 0);
}

export function confirmHandoff(s: Session): void {
  s.handoffFor = null;
}

export function passDevice(s: Session): void {
  if (s.state.phase === 'PLAYER_TURN') s.handoffFor = activePlayer(s.state).id;
}

export interface ApplyResult { events: GameEvent[]; ok: boolean; code?: string }

/** Submit an intent for the active player. Returns ok=false + code on rejection. */
export function applyIntent(s: Session, intent: Intent): ApplyResult {
  const by = s.state.phase === 'PLAYER_TURN' ? activePlayer(s.state).id : '';
  // Core-state proof EXCLUDES the audit log: rejections append ACTION_REJECTED
  // by design (INPUT_MODEL), but game position/money/etc. must be untouched.
  const logLen = s.state.log.length;
  const core = (): string => JSON.stringify({ ...s.state, log: s.state.log.slice(0, logLen) });
  const before = core();
  const events = tryDispatch(s.state, by, intent);
  const rej = events[0] && events[0].kind === 'ACTION_REJECTED'
    ? (events[0] as { code: string }).code
    : null;
  s.rejected = rej;
  s.lastEvents = events;
  if (rej) {
    if (core() !== before) throw new Error('sim mutated core state on reject');
    return { events, ok: false, code: rej };
  }
  // Pass-and-play privacy: the new active player must confirm handoff before
  // their hand/actions render. Committed events are public, so the roller still
  // sees the result on the handoff screen (session.lastEvents).
  if (s.state.phase === 'PLAYER_TURN') s.handoffFor = activePlayer(s.state).id;
  return { events, ok: true };
}

/** Rematch: same names+kinds, fresh seed (kinds ride with names). */
export function rematch(s: Session, seed: number): Session {
  const pairs = s.seats.map((x) => [x.name, x.kind] as const);
  return createSession(
    s.state.playerCount,
    pairs.map(([n]) => n),
    seed,
    pairs.map(([, k]) => k),
  );
}
