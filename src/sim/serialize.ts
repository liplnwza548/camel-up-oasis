// Save/load (canonical JSON), state hashing (desync guard), replay.
import { dispatch } from './actions.js';
import { createGame } from './setup.js';
import type { GameState, Intent } from './types.js';

export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map((x) => stableStringify(x)).join(',')}]`;
  const keys = Object.keys(v as Record<string, unknown>).sort();
  const body = keys.map((k) => `${JSON.stringify(k)}:${stableStringify((v as Record<string, unknown>)[k])}`).join(',');
  return `{${body}}`;
}

export function save(s: GameState): string {
  return stableStringify(s);
}

export function load(json: string): GameState {
  const s = JSON.parse(json) as GameState;
  if (!s || s.version !== 1 || !Array.isArray(s.players) || typeof s.log === 'undefined') {
    throw new Error('bad save: version mismatch or corrupt');
  }
  return s;
}

/** FNV-1a 32-bit hash of canonical save (multiplayer desync guard). */
export function hashState(s: GameState): string {
  const str = save(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface ReplayResult { state: GameState; hash: string }

/** Re-run (seed, intents) from scratch; must equal a live save (T-DET-03). */
export function replay(seed: number, playerCount: number, intents: { by: string; intent: Intent }[]): ReplayResult {
  const s = createGame(seed, playerCount);
  for (const { by, intent } of intents) {
    if (s.phase === 'GAME_OVER') break;
    dispatch(s, by, intent);
  }
  return { state: s, hash: hashState(s) };
}
