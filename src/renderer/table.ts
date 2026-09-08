// TableApp: owns the Three.js tabletop, projects sim state into it.
// BOUNDARY: sim -> projection -> meshes. No mesh is ever read for gameplay.
// Input: pointer hover/select only (highlight + debug); intents stay in DOM HUD.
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
  private scene: THREE.Scene;
  private orbit: TableOrbit;
  private camels: Map<CamelColor, THREE.Group>;
  private dice: ReturnType<typeof buildDice>;
  private tickets: ReturnType<typeof buildTickets>;
  private props: ReturnType<typeof buildProps>;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private selected: THREE.Object3D | null = null;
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

    canvas.addEventListener('pointermove', (e) => this.onHover(e));
    canvas.addEventListener('click', (e) => this.onSelect(e));

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    const loop = (): void => {
      if (this.disposed) return;
      requestAnimationFrame(loop);
      this.orbit.update();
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
    if (!this.selected) return null;
    const u = this.selected.userData;
    const p = new THREE.Vector3();
    this.selected.getWorldPosition(p);
    return {
      kind: String(u.kind ?? u.rootKind ?? 'unknown'),
      id: (u.camel ?? u.owner ?? u.die ?? u.holder ?? null) as string | null,
      world: [p.x, p.y, p.z],
    };
  }

  cameraState(): { name: string; pos: [number, number, number]; target: [number, number, number] } {
    return this.orbit.getState();
  }

  private pick(e: PointerEvent): THREE.Object3D | null {
    const rect = (e.target as HTMLCanvasElement).getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.orbit.camera);
    const hits = this.raycaster.intersectObjects(this.scene.children, true);
    for (const h of hits) {
      // Walk up to the entity root (flagged at build time) for stable selection.
      let o: THREE.Object3D | null = h.object;
      while (o && !o.userData.entity) o = o.parent;
      if (o) return o;
    }
    return null;
  }

  // Highlight via group scale: materials are SHARED across meshes, so emissive
  // tinting would leak onto unrelated objects. Scale is per-object and safe.
  private setHighlight(o: THREE.Object3D | null, on: boolean): void {
    o?.scale.setScalar(on ? 1.12 : 1);
  }

  private hovered: THREE.Object3D | null = null;

  private onHover(e: PointerEvent): void {
    const hit = this.pick(e);
    if (hit !== this.hovered) {
      if (this.hovered && this.hovered !== this.selected) this.setHighlight(this.hovered, false);
      this.hovered = hit;
      if (hit && hit !== this.selected) this.setHighlight(hit, true);
      (e.target as HTMLCanvasElement).style.cursor = hit ? 'pointer' : 'default';
    }
  }

  private onSelect(e: PointerEvent): void {
    const hit = this.pick(e);
    if (this.selected) this.setHighlight(this.selected, false);
    this.selected = hit;
    if (hit) this.setHighlight(hit, true);
    // NOTE: selection is display-only. No intents originate here in Phase 4.
  }

  dispose(): void {
    this.disposed = true;
    this.ro?.disconnect();
    this.orbit.dispose();
    this.renderer.dispose();
  }
}
