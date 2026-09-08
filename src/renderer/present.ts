// Presentation PLANNER — pure function, no three.js, no RNG, no clock.
// GameEvent[] + target transforms -> ordered beats. Deterministic: same input
// always yields the same plan. Compact reusable patterns (not 12 cinematics).
// Executor semantics (see presenter.ts): audio/fx/pulse fire-and-forget in
// order; `move` blocks; `cam` flies out once (first qualifying) and restores
// at the end; `shake` blocks. Reduced motion collapses to ~instant, no shake,
// no camera moves.
import type { CamelColor, GameEvent } from '../sim/index.js';
import type { AudioName } from './audio.js';
import type { Vec3 } from './layout.js';

export type ShotKind = 'dice' | 'action' | 'finish' | 'none';

export interface MoveItem {
  color: CamelColor;
  spaces: number;
  dest: Vec3;
  rotY: number;
  /** True when the matching STACK_LANDED inserts UNDER (boo shift). */
  under: boolean;
}

export type Beat =
  | { kind: 'audio'; name: AudioName }
  | { kind: 'cam'; shot: Exclude<ShotKind, 'none'>; holdMs: number }
  | { kind: 'move'; items: MoveItem[]; arc: number; shift: boolean }
  | { kind: 'pulse'; target: 'pyramid' | { tent: string }; scale: number }
  | { kind: 'tumble'; key: string }
  | { kind: 'pulseCoins'; owner: string }
  | { kind: 'fx'; at: Vec3; n: number; color?: string }
  | { kind: 'shake'; amp: number };

export interface Plan {
  beats: Beat[];
  shot: ShotKind;
  /** NORMAL-mode wall estimate (ms, before speed scaling). */
  estMs: number;
}

export interface PlanOpts {
  fast: boolean;
  reducedMotion: boolean;
}

export const SPEED_FACTOR = 0.45;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const moveDur = (spaces: number, shift: boolean): number =>
  shift ? 300 : clamp(220 * Math.max(spaces, 1), 400, 1100);

export interface Targets {
  get(color: CamelColor): { world: Vec3; rotY: number } | undefined;
}

/**
 * Plan a presentation for committed events. `targets` = end poses from the
 * CURRENT sim state (projectCamels). Starts are captured live by the executor.
 */
export function planPresentation(
  events: GameEvent[], targets: Targets, opts: PlanOpts,
): Plan {
  const beats: Beat[] = [];
  let shot: ShotKind = 'none';
  let estMs = 0;
  const claim = (s: ShotKind): void => {
    if (shot === 'none') shot = s;
  };  const dur = (ms: number): number => {
    if (opts.reducedMotion) return 5;
    return opts.fast ? Math.round(ms * SPEED_FACTOR) : ms;
  };

  // Each CAMEL_MOVED (die move or tile shift) becomes one move beat, chained
  // in event order; riders travel with the mover as a single unit.
  // `under` pairing: the sim logs STACK_LANDED immediately BEFORE its
  // CAMEL_MOVED, so scan BACKWARD for the matching landing (a boo shift that
  // inserts UNDERNEATH renders rise-from-below; TOP renders a normal hop).
  const modeBefore = (fromIdx: number): 'TOP' | 'UNDER' | null => {
    for (let j = fromIdx - 1; j >= 0; j--) {
      const n = events[j]!;
      if (n.kind === 'STACK_LANDED') return n.mode;
      if (n.kind === 'CAMEL_MOVED') break;
    }
    return null;
  };
  for (let ei = 0; ei < events.length; ei++) {
    const e = events[ei]!;
    switch (e.kind) {
      case 'DIE_RELEASED': {
        const key = e.die === 'GREY' ? 'GREY' : e.die;
        beats.push({ kind: 'audio', name: 'shake' });
        beats.push({ kind: 'audio', name: 'die' });
        beats.push({ kind: 'pulse', target: 'pyramid', scale: 1.15 });
        beats.push({ kind: 'tumble', key });
        claim('dice');
        estMs += 350;
        break;
      }
      case 'CAMEL_MOVED': {
        const t = targets.get(e.mover)!;
        const spaces = Math.abs(e.to - e.from);
        const under = modeBefore(ei) === 'UNDER';
        beats.push({
          kind: 'move',
          items: [{ color: e.mover, spaces, dest: { ...t.world }, rotY: t.rotY, under }],
          arc: 0.55,
          shift: false,
        });
        // riders travel with the mover (single unit) — executor moves them too
        for (const c of e.carried) {
          const ct = targets.get(c)!;
          (beats[beats.length - 1] as { items: MoveItem[] }).items.push({
            color: c, spaces, dest: { ...ct.world }, rotY: ct.rotY, under,
          });
        }
        beats.push({ kind: 'audio', name: 'hop' });
        beats.push({ kind: 'fx', at: { ...t.world }, n: 3 });
        claim('action');
        estMs += moveDur(spaces, false);
        break;
      }
      case 'STACK_LANDED':
        beats.push({ kind: 'audio', name: 'land' });
        break;
      case 'TILE_TRIGGERED':
        beats.push({ kind: 'audio', name: e.side === 'CHEER' ? 'tileGood' : 'tileBad' });
        break;
      case 'TILE_PLACED':
      case 'TILE_MOVED':
      case 'LEG_BET_TAKEN':
      case 'PARTNERSHIP_FORMED':
        beats.push({ kind: 'audio', name: 'card' });
        break;
      case 'OVERALL_PLACED':
        beats.push({ kind: 'audio', name: 'card' });
        break;
      case 'PAYOUT':
        if (e.delta > 0) {
          beats.push({ kind: 'audio', name: 'coin' });
          beats.push({ kind: 'pulseCoins', owner: e.playerId });
        }
        break;
      case 'PARTNER_COPY':
        beats.push({ kind: 'audio', name: 'coin' });
        beats.push({ kind: 'pulseCoins', owner: e.playerId });
        break;
      case 'LEG_ENDED':
        beats.push({ kind: 'audio', name: 'score' });
        break;
      case 'RACE_FINISHED': {
        shot = 'finish'; // top camera priority: overrides dice/action
        beats.push({ kind: 'audio', name: 'fanfare' });
        const champ = targets.get(e.ranking[0]!);
        if (champ) beats.push({ kind: 'fx', at: { ...champ.world }, n: 6, color: '#f7dc6f' });
        if (!opts.reducedMotion) beats.push({ kind: 'shake', amp: 0.12 });
        estMs += 1400;
        break;
      }
      case 'OVERALL_REVEALED':
      case 'GAME_OVER':
        beats.push({ kind: 'audio', name: 'fanfare' });
        break;
      default:
        break;
    }
  }
  if (shot !== 'none' && !opts.reducedMotion) {
    beats.unshift({ kind: 'cam', shot: shot as Exclude<ShotKind, 'none'>, holdMs: 0 });
    estMs += opts.fast ? 250 : 500;
  }
  return { beats, shot: opts.reducedMotion ? 'none' : shot, estMs: dur(estMs) };
}
