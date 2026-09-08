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
import type { CamelProjection } from './project.js';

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
  private hintEl: HTMLDivElement;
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
    scene.add(buildPyramid());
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
    const loop = (): void => {
      if (this.disposed) return;
      requestAnimationFrame(loop);
      this.orbit.update();
      this.interaction?.frame();
      this.renderer.render(this.scene, this.orbit.camera);
      this.frames += 1;
      const now = performance.now();
      if (now - this.fpsAt >= 500) {
        this.fps = Math.round((this.frames * 1000) / (now - this.fpsAt));
        this.frames = 0;
        this.fpsAt = now;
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
  /** Project authoritative state into every visual. The ONLY sync entry. */
  sync(s: GameState): void {
    const proj = projectCamels(s);
    const views = new Map();
    for (const [color, g] of this.camels) {
      views.set(color, {
        position: g.position,
        get rotationY() { return g.rotation.y; },
        set rotationY(v: number) { g.rotation.y = v; },
      });
    }
    applyProjection(views, proj);
    this.lastProjection = proj;
    this.lastState = s;
    this.dice.sync(s);
    this.tickets.sync(s);
    this.props.sync(s);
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

  counts(): { camels: number; spaces: number } {
    let spaces = 0;
    this.scene.traverse((o) => { if (o.userData.kind === 'space') spaces++; });
    return { camels: this.camels.size, spaces };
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
