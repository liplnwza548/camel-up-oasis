// Party layer data (V4-M3): quick emotes and thrown props.
// Pure data + helpers so both the HUD and the renderer can share one vocabulary.
import type { PropKind } from './net/types.js';

export interface EmoteDef {
  id: string;
  glyph: string;
  label: string;
  tone: string;
}

/** Eight one-tap reactions. Deliberately all-positive-or-silly: no salt. */
export const EMOTES: readonly EmoteDef[] = [
  { id: 'lol', glyph: '😂', label: '555', tone: '#f6c453' },
  { id: 'wow', glyph: '😮', label: 'โอ้โห', tone: '#7fd1ff' },
  { id: 'fire', glyph: '🔥', label: 'ไฟไหม้', tone: '#ff8a4c' },
  { id: 'cry', glyph: '😭', label: 'จุก', tone: '#9fb7ff' },
  { id: 'go', glyph: '🐫', label: 'ลุยเลย', tone: '#e0b070' },
  { id: 'gg', glyph: '🤝', label: 'GG', tone: '#8ee6a3' },
  { id: 'clap', glyph: '👏', label: 'ปรบมือ', tone: '#ffd48a' },
  { id: 'think', glyph: '🤔', label: 'คิดอยู่', tone: '#c9b3ff' },
] as const;

export interface PropDef {
  kind: PropKind;
  glyph: string;
  label: string;
  tone: string;
}

export const PROPS: readonly PropDef[] = [
  { kind: 'tomato', glyph: '🍅', label: 'ปามะเขือเทศ', tone: '#e2564a' },
  { kind: 'coin', glyph: '🪙', label: 'โปรยเหรียญ', tone: '#f2c14e' },
  { kind: 'fire', glyph: '🧨', label: 'จุดประทัด', tone: '#ff7a4c' },
] as const;

export function emoteById(id: string): EmoteDef | null {
  return EMOTES.find((e) => e.id === id) ?? null;
}

export function propByKind(kind: PropKind): PropDef | null {
  return PROPS.find((p) => p.kind === kind) ?? null;
}

/** Soft cooldown so a bored thumb cannot fill the whole table screen. */
export const EMOTE_COOLDOWN_MS = 1500;
