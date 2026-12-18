// Wire protocol for the Oasis online party room (V4-M1).
// Pure data only: no DOM, no three, no sim mutation. Safe to unit-test.
import type { CamelColor, Intent } from '../../sim/index.js';

export const ROOM_CODE_LENGTH = 4;
/** No 0/O/1/I: room codes get read out loud in a LINE group chat. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type RoomPhase = 'lobby' | 'playing';
export type NetSeatKind = 'human' | 'bot';
export type NetBotLevel = 'easy' | 'normal' | 'hard';
export type PropKind = 'tomato' | 'coin' | 'fire';

export interface RoomSeat {
  seatIndex: number;
  guestId: string | null;
  name: string;
  avatarIdx: number;
  kind: NetSeatKind;
  botLevel: NetBotLevel;
  connected: boolean;
  botTakeover: boolean;
  isHost: boolean;
  /** Filled in when the match starts: maps the lobby seat to a sim player id. */
  playerId: string | null;
}

export interface RoomConfig {
  turnTimerSec: 0 | 15 | 20;
  maxPlayers: number;
}

export interface Commit {
  seq: number;
  actorId: string;
  intent: Intent;
  isAuto: boolean;
}

export type RoomMessage =
  | { type: 'JOIN_REQ'; guestId: string; reconnectToken: string; name: string; avatarIdx: number }
  | { type: 'JOIN_ACK'; guestId: string; seatIndex: number; roomCode: string }
  | { type: 'JOIN_REJECT'; guestId: string; code: 'ROOM_FULL' | 'BAD_TOKEN' | 'LOBBY_CLOSED' }
  | {
      type: 'ROOM_STATE'; roomCode: string; hostGuestId: string; phase: RoomPhase;
      seats: RoomSeat[]; config: RoomConfig;
    }
  | { type: 'START_MATCH'; seed: number; seats: RoomSeat[]; config: RoomConfig; turnTimerMs: number }
  | { type: 'INTENT_REQ'; guestId: string; intent: Intent }
  | {
      type: 'INTENT_COMMIT'; seq: number; actorId: string; intent: Intent;
      isAuto: boolean; turnTimerMs: number;
    }
  | {
      type: 'SYNC_SNAPSHOT'; guestId: string | null; seed: number; seats: RoomSeat[];
      config: RoomConfig; commits: Commit[]; turnTimerMs: number;
    }
  | { type: 'EMOTE'; seatIndex: number; emoteId: string; text: string }
  | { type: 'THROW_PROP'; fromSeat: number; targetCamel: CamelColor; propKind: PropKind }
  | { type: 'HEARTBEAT'; guestId: string }
  | { type: 'RESYNC_REQ'; guestId: string }
  | { type: 'LEAVE'; guestId: string };

export function normalizeRoomCode(raw: string): string | null {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of clean) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return clean;
}

export function makeRoomCode(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    const idx = Math.min(ROOM_CODE_ALPHABET.length - 1, Math.floor(random() * ROOM_CODE_ALPHABET.length));
    out += ROOM_CODE_ALPHABET[idx];
  }
  return out;
}

export function seatLabel(seat: RoomSeat): string {
  return seat.kind === 'bot' ? seat.name : seat.name;
}
