// TableApp: owns the Three.js tabletop, projects sim state into it.
// BOUNDARY: sim -> projection -> meshes. No mesh is ever read for gameplay.
// Input: InteractionController (Phase 5) translates picks -> intents; the ONLY
// way out is deps.dispatch(intent) -> simulation.
import * as THREE from 'three';
import type { CamelColor, GameState } from '../sim/index.js';
import { projectCamels, applyProjection } from './project.js';
import { buildBoard } from './board.js';
import { buildCamelRegistry } from './camels.js';
import { buildDice } from './dice.js';
import { buildPyramid } from './pyramid.js';
import { buildTickets } from './tickets.js';
import { buildProps } from './props.js';
import { TableOrbit } from './camera.js';
import { buildScene } from './scene.js';
import { InteractionController } from './interact.js';
import type { InteractDeps } from './interact.js';
import { Presenter } from './presenter.js';
import type { SpeedMode } from './presenter.js';
import { TweenEngine } from './tween.js';
import { AudioEngine } from './audio.js';
import { DustPool } from './fx.js';
import type { Targets } from './present.js';
import type { CamelProjection, CamelView } from './project.js';

export interface SelectedInfo {
  kind: string;
  id: string | null;
  world: [number, number, number];
}

export interface RenderStats {
  fps: number;
  calls: number;
  tris: number;
  geoms: number;
  textures: number;
}

export class TableApp {
  private renderer: THREE.WebGLRenderer;
  private canvas: HTMLCanvasElement;
  private scene: THREE.Scene;
  private orbit: TableOrbit;
  private camels: Map<CamelColor, THREE.Group>;
  private dice: ReturnType<typeof buildDice>;
  private tickets: ReturnType<typeof buildTickets>;
  private props: ReturnType<typeof buildProps>;
  interaction: InteractionController | null = null;
  presenter: Presenter;
  audio: AudioEngine;
  /** App-level callback: presentation reached IDLE (re-render HUD controls). */
  onPresentDone: () => void = () => undefined;
  private hintEl: HTMLDivElement;
  private tweens = new TweenEngine();
  private dust: DustPool;
  private pyramid: THREE.Group;
  private camelViews = new Map<CamelColor, CamelView>();
  private lastT = 0;
  private lastProjection: CamelProjection[] = [];
  private lastState: GameState | null = null;
  private frames = 0;
  private fpsAt = performance.now();
  private fps = 0;
  private statsEl: HTMLDivElement;
  private disposed = false;
  private ro: ResizeObserver | null = null;

  constructor(private container: HTMLElement) {
    const canvas = document.createElement('canvas');
    canvas.id = 'gl-canvas';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const { renderer, scene } = buildScene(canvas);
    this.renderer = renderer;
    this.canvas = canvas;
    this.scene = scene;
    this.orbit = new TableOrbit(canvas);

    const board = buildBoard();
    scene.add(board.group);
    this.camels = buildCamelRegistry();
    for (const g of this.camels.values()) scene.add(g);
    for (const [color, g] of this.camels) {
      this.camelViews.set(color, {
        position: g.position,
        get rotationY() { return g.rotation.y; },
        set rotationY(v: number) { g.rotation.y = v; },
      });
    }
    this.pyramid = buildPyramid();
    scene.add(this.pyramid);
    this.dice = buildDice();
    scene.add(this.dice.group);
    this.tickets = buildTickets();
    scene.add(this.tickets.group);
    this.props = buildProps();
    scene.add(this.props.group);

    // perf overlay (dev baseline; always-on tiny readout, cheap)
    this.statsEl = document.createElement('div');
    this.statsEl.id = 'perf';
    container.appendChild(this.statsEl);
    // contextual hint line (driven by InteractionController, Phase 5)
    this.hintEl = document.createElement('div');
    this.hintEl.id = 'hint';
    this.hintEl.style.display = 'none';
    container.appendChild(this.hintEl);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    // Presentation stack (event-driven; sim stays authoritative).
    this.audio = new AudioEngine();
    this.dust = new DustPool(scene);
    try {
      this.presenter = new Presenter({
        scene,
        camera: this.orbit.camera,
        controls: this.orbit,
        camels: this.camels,
        pyramid: this.pyramid,
        findDice: (key) => this.findDice(key),
        findCoins: (owner) => this.findCoins(owner),
        dust: this.dust,
        audio: this.audio,
        tweens: this.tweens,
        snap: (t) => this.snapTargets(t),
        onDone: () => this.onPresentDone(),
        onStart: () => this.onPresentDone(),
        audit: (import.meta as unknown as { env: { DEV: boolean } }).env.DEV
          ? () => this.verifySync().mismatches
          : undefined,
      });
    } catch (e) {
      void e;
      // Presenter construction must never break the table; fallback below.
      this.presenter = null as unknown as Presenter;
    }
    // Speed + reduced-motion prefs (persisted; RM defaults to OS setting).
    try {
      const sp = localStorage.getItem('cu-speed');
      if (this.presenter) this.presenter.speed = sp === 'fast' ? 'fast' : 'normal';
      const rm = localStorage.getItem('cu-rm');
      if (this.presenter) {
        this.presenter.reducedMotion = rm === null
          ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
          : rm === '1';
      }
    } catch {
      /* private mode */
    }
    this.lastT = performance.now();
    const loop = (): void => {
      if (this.disposed) return;
      requestAnimationFrame(loop);
      const now = performance.now();
      const dt = now - this.lastT;
      this.lastT = now;
      this.orbit.update();
      this.interaction?.frame();
      this.presenter?.update(dt);
      this.dust.update(dt);
      this.renderer.render(this.scene, this.orbit.camera);
      this.frames += 1;
      const now2 = performance.now();
      if (now2 - this.fpsAt >= 500) {
        this.fps = Math.round((this.frames * 1000) / (now2 - this.fpsAt));
        this.frames = 0;
        this.fpsAt = now2;
        this.paintStats();
      }
    };
    loop();
  }

  /**
   * Attach the Phase-5 interaction layer. Called once by the app shell, which
   * supplies sim-bound callbacks (intents in, dispatch out). Replaces the
   * Phase-4 display-only hover/select.
   */
  attachInteraction(deps: Omit<InteractDeps, 'canvas' | 'camera' | 'scene'>): InteractionController {
    this.interaction = new InteractionController({
      ...deps,
      canvas: this.canvas,
      camera: this.orbit.camera,
      scene: this.scene,
      onHint: (text) => {
        if (text) {
          this.hintEl.textContent = text;
          this.hintEl.style.display = 'block';
        } else {
          this.hintEl.style.display = 'none';
        }
        deps.onHint(text);
      },
    });
    return this.interaction;
  }

  /** Keep interaction state fresh: stale previews die on turn change. */
  interactionTurn(key: string): void {
    this.interaction?.setTurnKey(key);
  }

  /**
   * Full snap to sim state (boot, rematch, test pipeline, skip target).
   * Gameplay path uses playEvents() so camels animate instead of teleporting.
   */
  sync(s: GameState): void {
    applyProjection(this.camelViews, projectCamels(s));
    this.lastProjection = projectCamels(s);
    this.lastState = s;
    this.dice.sync(s);
    this.tickets.sync(s);
    this.props.sync(s);
  }

  /**
   * Gameplay entry: snap ledgers (dice/tents/tickets/coins are result displays)
   * and hand camel motion + camera/FX/audio to the presenter. If the presenter
   * is unavailable, fall back to a full snap (never leave stale camels).
   */
  playEvents(events: import('../sim/index.js').GameEvent[], s: GameState): void {
    this.lastState = s;
    this.dice.sync(s);
    this.tickets.sync(s);
    this.props.sync(s);
    if (!this.presenter) {
      this.sync(s);
      return;
    }
    const targets = projectCamels(s);
    this.lastProjection = targets;
    const map = new Map(targets.map((p) => [p.color, { world: p.world, rotY: p.rotY }]));
    this.presenter.play(events, map);
  }

  /** Snap helper shared with the presenter (skip/COMPLETE paths). */
  snapTargets(t: Targets): void {
    const proj = this.lastProjection.map((p) => {
      const pose = t.get(p.color);
      return pose
        ? { color: p.color, logicPos: p.logicPos, level: p.level, world: pose.world, rotY: pose.rotY }
        : p;
    });
    applyProjection(this.camelViews, proj);
    if (this.lastState) this.lastProjection = projectCamels(this.lastState);
  }

  /**
   * Live sync audit: recompute the projection from the last synced sim state
   * and compare against ACTUAL mesh transforms (not stored copies).
   * Used by the browser sync test + DEV debug.
   */
  verifySync(tol = 1e-4): { ok: boolean; mismatches: string[] } {
    if (!this.lastState) return { ok: false, mismatches: ['no state synced yet'] };
    const fresh = projectCamels(this.lastState);
    const mismatches: string[] = [];
    for (const p of fresh) {
      const g = this.camels.get(p.color);
      if (!g) {
        mismatches.push(`${p.color}: no mesh`);
        continue;
      }
      const d = Math.hypot(g.position.x - p.world.x, g.position.y - p.world.y, g.position.z - p.world.z);
      let dy = Math.abs(g.rotation.y - p.rotY) % (Math.PI * 2);
      if (dy > Math.PI) dy = Math.PI * 2 - dy;
      if (d > tol || dy > 1e-6) {
        mismatches.push(`${p.color}: drift ${d.toFixed(5)}/${dy.toFixed(5)}`);
      }
    }
    return { ok: mismatches.length === 0, mismatches };
  }

  resize(): void {
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 480;
    this.renderer.setSize(w, h, false);
    this.orbit.setAspect(w, h);
  }

  stats(): RenderStats {
    const info = this.renderer.info;
    return {
      fps: this.fps,
      calls: info.render.calls,
      tris: info.render.triangles,
      geoms: info.memory.geometries,
      textures: info.memory.textures,
    };
  }

  private paintStats(): void {
    const st = this.stats();
    this.statsEl.textContent =
      `${st.fps} fps · ${st.calls} calls · ${(st.tris / 1000).toFixed(0)}k tris · ` +
      `${st.geoms} geo · ${st.textures} tex`;
  }

  /** Read-only report for tests/debug: logical + world pose per camel. */
  camelReport(): { color: CamelColor; logicPos: number; level: number; world: [number, number, number] }[] {
    return this.lastProjection.map((p) => ({
      color: p.color, logicPos: p.logicPos, level: p.level,
      world: [p.world.x, p.world.y, p.world.z],
    }));
  }

  /** Child-mesh counts per camel (accessibility audit: stripe patterns differ). */
  camelParts(): { color: CamelColor; parts: number }[] {
    return [...this.camels.entries()].map(([color, g]) => {
      let n = 0;
      g.traverse(() => { n += 1; });
      return { color, parts: n };
    });
  }

  counts(): { camels: number; spaces: number } {
    let spaces = 0;
    this.scene.traverse((o) => { if (o.userData.kind === 'space') spaces++; });
    return { camels: this.camels.size, spaces };
  }

  // ---- presentation controls (HUD buttons + tests) ----
  get presenting(): boolean {
    return this.presenter?.presenting ?? false;
  }

  get presentState(): string {
    return this.presenter?.state ?? 'NO_PRESENTER';
  }

  skipPresentation(): void {
    this.presenter?.finish();
  }

  get speed(): SpeedMode {
    return this.presenter?.speed ?? 'normal';
  }

  setSpeed(mode: SpeedMode): void {
    if (this.presenter) this.presenter.speed = mode;
    try {
      localStorage.setItem('cu-speed', mode);
    } catch {
      /* ignore */
    }
  }

  get reducedMotion(): boolean {
    return this.presenter?.reducedMotion ?? false;
  }

  setReducedMotion(v: boolean): void {
    if (this.presenter) this.presenter.reducedMotion = v;
    try {
      localStorage.setItem('cu-rm', v ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  get muted(): boolean {
    return this.audio?.muted ?? true;
  }

  setMuted(m: boolean): void {
    this.audio?.setMuted(m);
  }

  lastPlanBeats(): number {
    return this.presenter?.lastBeats.length ?? 0;
  }

  lastBeatKinds(): string[] {
    return this.presenter?.lastBeats.map((b) => b.kind) ?? [];
  }

  dustPeak(): number {
    return this.dust?.peak ?? 0;
  }

  /** Dice meshes for the result pulse (public revealed faces only). */
  private findDice(key: string): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    this.dice.group.traverse((o) => {
      const u = o.userData as Record<string, unknown>;
      if (u.kind === 'die' && u.revealed === true && u.die === key) out.push(o);
    });
    return out;
  }

  /** Top coin mesh of a player's stack (scoring-ceremony pulse target). */
  private findCoins(owner: string): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    this.props.group.traverse((o) => {
      const u = o.userData as Record<string, unknown>;
      if (u.kind === 'coins' && u.owner === owner) out.push(o);
    });
    return out;
  }

  selectedInfo(): SelectedInfo | null {
    return this.interaction?.describeSelection() ?? null;
  }

  cameraState(): { name: string; pos: [number, number, number]; target: [number, number, number] } {
    return this.orbit.getState();
  }

  dispose(): void {
    this.disposed = true;
    this.ro?.disconnect();
    this.orbit.dispose();
    this.renderer.dispose();
  }
}
