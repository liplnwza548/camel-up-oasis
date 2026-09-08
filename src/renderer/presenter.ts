// Presenter: event-driven animation state machine.
// IDLE -> PRESENTATION -> SEQUENCE -> COMPLETE -> (callback) IDLE.
// finish() from any state: resolve instantly to target visual state.
// LAWS: sim already committed; END poses come from projectCamels(S1) only;
// skip/fast/RM never touch RNG, scores, or the event log. No gameplay rule here.
import * as THREE from 'three';
import type { CamelColor, GameEvent } from '../sim/index.js';
import { planPresentation, SPEED_FACTOR } from './present.js';
import type { Beat, MoveItem, Plan, ShotKind, Targets } from './present.js';
import { TweenEngine, easeInOut, easeOut } from './tween.js';
import type { AudioEngine } from './audio.js';
import type { AudioName } from './audio.js';
import { DustPool } from './fx.js';
import { finishAnchor, PYRAMID_ANCHOR } from './layout.js';
import type { Vec3 } from './layout.js';

export type PresState = 'IDLE' | 'PRESENTATION' | 'SEQUENCE' | 'COMPLETE';
export type SpeedMode = 'normal' | 'fast';

export interface PresenterRefs {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: { enabled: boolean; update: () => void; target: THREE.Vector3 };
  camels: ReadonlyMap<CamelColor, THREE.Group>;
  pyramid: THREE.Object3D;
  findDice: (key: string) => THREE.Object3D[];
  dust: DustPool;
  audio: AudioEngine;
  tweens: TweenEngine;
  /** Snap all camel meshes to projection targets (shared with table sync). */
  snap: (targets: Targets) => void;
  onDone: () => void;
  /** Fired when a visible sequence starts (HUD shows skip/speed state). */
  onStart: () => void;
  /** DEV-only end-state audit (meshes vs projection). */
  audit?: () => string[];
}

export interface PlayOpts {
  fast: boolean;
  reducedMotion: boolean;
}

const shotPose = (shot: Exclude<ShotKind, 'none'>, moves: MoveItem[]): { pos: Vec3; tgt: Vec3 } => {
  if (shot === 'dice') {
    return {
      pos: { x: PYRAMID_ANCHOR.x, y: 4.4, z: PYRAMID_ANCHOR.z + 5.4 },
      tgt: { x: PYRAMID_ANCHOR.x, y: 0.6, z: PYRAMID_ANCHOR.z },
    };
  }
  if (shot === 'finish') {
    const f = finishAnchor();
    return { pos: { x: f.x, y: 5.2, z: f.z + 7.2 }, tgt: { x: f.x, y: 0.6, z: f.z } };
  }
  const d = moves[0]?.dest ?? PYRAMID_ANCHOR;
  return { pos: { x: d.x + 2.6, y: 4.6, z: d.z + 5.6 }, tgt: { x: d.x, y: 0.5, z: d.z } };
};

export class Presenter {
  state: PresState = 'IDLE';
  speed: SpeedMode = 'normal';
  reducedMotion = false;
  /** Beats of the last plan (test/debug audit: game vs UI event separation). */
  lastBeats: Beat[] = [];
  lastEvents = 0;
  private plan: Plan | null = null;
  private targets: Targets | null = null;
  private queue: Beat[] = [];
  private savedCam: { pos: THREE.Vector3; tgt: THREE.Vector3 } | null = null;
  private blocked = 0; // tweens the SEQUENCE step is waiting on
  private step: (() => void) | null = null;

  constructor(private refs: PresenterRefs) {}

  get presenting(): boolean {
    return this.state !== 'IDLE';
  }

  /** Play committed events against CURRENT sim-state targets. Never queues. */
  play(events: GameEvent[], targets: Targets): void {
    if (this.state !== 'IDLE') this.finishInternal();
    this.targets = targets;
    this.lastEvents = events.length;
    const plan = planPresentation(events, targets, { fast: this.speed === 'fast', reducedMotion: this.reducedMotion });
    this.plan = plan;
    this.lastBeats = plan.beats;
    this.queue = [...plan.beats];
    if (plan.beats.length === 0 && plan.shot === 'none') {
      this.state = 'IDLE';
      this.refs.onDone();
      return;
    }
    this.state = 'PRESENTATION';
    this.savedCam = {
      pos: this.refs.camera.position.clone(),
      tgt: this.refs.controls.target.clone(),
    };
    this.refs.controls.enabled = false;
    this.refs.onStart();
    const flyMs = this.reducedMotion ? 5 : this.speed === 'fast' ? 250 : 450;
    if (plan.shot !== 'none') {
      const pose = shotPose(plan.shot, this.moveItems());
      this.flyTo(pose.pos, pose.tgt, flyMs, () => {
        this.state = 'SEQUENCE';
        this.next();
      });
    } else {
      this.state = 'SEQUENCE';
      this.next();
    }
  }

  /** Skip: resolve remaining presentation instantly to target visual state. */
  finish(): void {
    if (this.state === 'IDLE') return;
    this.finishInternal();
  }

  update(dtMs: number): void {
    this.refs.tweens.update(dtMs);
    if (this.state === 'SEQUENCE' && this.blocked === 0 && this.step) {
      const fn = this.step;
      this.step = null;
      fn();
    }
  }

  private moveItems(): MoveItem[] {
    const out: MoveItem[] = [];
    for (const b of this.plan?.beats ?? []) {
      if (b.kind === 'move') out.push(...b.items);
    }
    return out;
  }

  private next(): void {
    if (this.state !== 'SEQUENCE') return;
    const beat = this.queue.shift();
    if (!beat) {
      this.complete();
      return;
    }
    this.runBeat(beat);
  }

  private runBeat(beat: Beat): void {
    const { tweens, audio, dust } = this.refs;
    switch (beat.kind) {
      case 'audio':
        audio.play(beat.name as AudioName);
        this.defer();
        break;
      case 'cam':
        // handled as fly-out at PRESENTATION; mid-plan cam beats are no-ops
        this.defer();
        break;
      case 'pulse': {
        const objs = beat.target === 'pyramid'
          ? [this.refs.pyramid]
          : this.refs.findDice((beat.target as { tent: string }).tent);
        for (const o of objs) {
          const s0 = o.scale.x;
          const peak = s0 * beat.scale;
          tweens.add(180, (k) => {
            const s = k < 0.5 ? s0 + (peak - s0) * (k * 2) : peak - (peak - s0) * ((k - 0.5) * 2);
            o.scale.setScalar(s);
          }, easeOut, () => o.scale.setScalar(s0));
        }
        this.defer();
        break;
      }
      case 'fx':
        dust.spawn(beat.at.x, beat.at.y + 0.2, beat.at.z, beat.n ?? 3);
        this.defer();
        break;
      case 'move': {
        const dur = this.moveDur(beat);
        for (const item of beat.items) {
          const g = this.refs.camels.get(item.color);
          if (!g) continue;
          const sx = g.position.x;
          const sy = g.position.y;
          const sz = g.position.z;
          const sr = g.rotation.y;
          let dr = item.rotY - sr;
          while (dr > Math.PI) dr -= Math.PI * 2;
          while (dr < -Math.PI) dr += Math.PI * 2;
          const arc = beat.arc;
          this.blocked += 1;
          tweens.add(dur, (k) => {
            g.position.x = sx + (item.dest.x - sx) * k;
            g.position.z = sz + (item.dest.z - sz) * k;
            g.position.y = sy + (item.dest.y - sy) * k + Math.sin(k * Math.PI) * arc;
            g.rotation.y = sr + dr * k;
          }, easeInOut, () => {
            this.blocked -= 1;
          });
        }
        // block SEQUENCE until this move's tweens drain (polled in update)
        this.waitDrain();
        break;
      }
      case 'shake': {
        // Planner omits shake in reduced motion; guard anyway (visual only).
        if (this.reducedMotion) {
          this.defer();
          break;
        }
        const cam = this.refs.camera;
        const bx = cam.position.x;
        const by = cam.position.y;
        const bz = cam.position.z;
        const amp = beat.amp;
        this.blocked += 1;
        // deterministic sine wobble (visual only — never gameplay RNG)
        tweens.add(600, (k) => {
          const e = (1 - k) * amp;
          cam.position.x = bx + Math.sin(k * 28) * e;
          cam.position.y = by + Math.sin(k * 34 + 1) * e * 0.6;
          cam.position.z = bz + Math.sin(k * 22 + 2) * e;
        }, easeOut, () => {
          cam.position.set(bx, by, bz);
          this.blocked -= 1;
        });
        this.waitDrain();
        break;
      }
    }
  }

  private moveDur(beat: { items: MoveItem[] }): number {
    const spaces = Math.max(...beat.items.map((i) => i.spaces), 1);
    let ms = Math.min(1100, Math.max(400, 220 * spaces));
    if (this.speed === 'fast') ms = Math.round(ms * SPEED_FACTOR);
    if (this.reducedMotion) ms = 5;
    return ms;
  }

  /** Continue SEQUENCE on the next update tick (lets fire-and-forget beats land). */
  private defer(): void {
    this.step = () => this.next();
  }

  /** Block SEQUENCE until all live tweens (moves, shake, pulses) drain. */
  private waitDrain(): void {
    const poll = (): void => {
      if (this.state !== 'SEQUENCE') return;
      if (this.refs.tweens.alive > 0 || this.blocked > 0) {
        this.step = poll;
      } else {
        this.next();
      }
    };
    this.step = poll;
  }

  private flyTo(pos: Vec3, tgt: Vec3, durMs: number, done: () => void): void {
    const cam = this.refs.camera;
    const cx = cam.position.x;
    const cy = cam.position.y;
    const cz = cam.position.z;
    const tx = this.refs.controls.target.x;
    const ty = this.refs.controls.target.y;
    const tz = this.refs.controls.target.z;
    this.blocked += 1;
    this.refs.tweens.add(durMs, (k) => {
      cam.position.set(cx + (pos.x - cx) * k, cy + (pos.y - cy) * k, cz + (pos.z - cz) * k);
      this.refs.controls.target.set(tx + (tgt.x - tx) * k, ty + (tgt.y - ty) * k, tz + (tgt.z - tz) * k);
    }, easeInOut, () => {
      this.blocked -= 1;
      done();
    });
  }

  private complete(): void {
    this.state = 'COMPLETE';
    if (this.targets) this.refs.snap(this.targets);
    this.refs.dust.clear();
    if (this.savedCam) {
      const { pos, tgt } = this.savedCam;
      const backMs = this.reducedMotion ? 5 : this.speed === 'fast' ? 250 : 550;
      this.flyTo({ x: pos.x, y: pos.y, z: pos.z }, { x: tgt.x, y: tgt.y, z: tgt.z }, backMs, () => {
        this.toIdle();
      });
    } else {
      this.toIdle();
    }
  }

  private toIdle(): void {
    this.state = 'IDLE';
    this.refs.controls.enabled = true;
    const audit = this.refs.audit?.() ?? [];
    if (audit.length > 0) {
      // eslint-disable-next-line no-console
      console.error(`presentation end-state drift: ${audit.join('; ')}`);
    }
    this.refs.onDone();
  }

  private finishInternal(): void {
    this.refs.tweens.finishAll();
    this.blocked = 0;
    this.queue = [];
    this.step = null;
    if (this.targets) this.refs.snap(this.targets);
    this.refs.dust.clear();
    if (this.savedCam) {
      this.refs.camera.position.copy(this.savedCam.pos);
      this.refs.controls.target.copy(this.savedCam.tgt);
    }
    this.savedCam = null;
    this.state = 'IDLE';
    this.refs.controls.enabled = true;
    this.refs.onDone();
  }
}
