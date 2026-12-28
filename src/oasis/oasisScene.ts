import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CamelColor, GameEvent, GameState, Side } from '../sim/index.js';
import { OasisAudio } from './audio.js';
import { CameraRig, type CameraPreset, type CameraRigState } from './cameraRig.js';
import type { CutInData } from './hud.js';
import type { PropKind } from './net/types.js';
import { OasisEnvironment } from './oasisEnvironment.js';
import {
  CAMEL_HEX_COLORS as CH,
  makeContactShadowTexture,
  makeDesertSandTexture,
  makeDieFaceTexture,
  makePyramidStoneTexture,
  makeSaddleTexture,
  makeSandstoneTileTexture,
  makeSpectatorTileTexture,
  makeTentStripeTexture,
  makeWoodGrainTexture,
} from './textures.js';

export type SceneHoverTarget =
  | { kind: 'pyramid' }
  | { kind: 'camel'; color: CamelColor }
  | { kind: 'space'; space: number }
  | { kind: 'tile'; space: number; tileId: string };

export interface OasisSceneOptions {
  glbBase64?: Partial<Record<'camel' | 'pyramid' | 'palm' | 'tent' | 'spectator' | 'grandstand', string>>;
  audio?: OasisAudio;
  onPyramidTap?: () => void;
  onSpaceTap?: (space: number) => void;
  onSpaceInspect?: (space: number) => void;
  onCamelTap?: (color: CamelColor) => void;
  onHoverChange?: (hover: SceneHoverTarget | null) => void;
  onCameraChange?: (state: CameraRigState) => void;
  onDieReveal?: (color: CamelColor, pips: 1 | 2 | 3, isCrazy: boolean) => void;
  onCutIn?: (data: CutInData) => Promise<void> | void;
  onCamelMoved?: (ev: Extract<GameEvent, { kind: 'CAMEL_MOVED' }>) => void;
  onTileTriggered?: (side: Side, ownerId: string) => void;
}

type CamelMoveEvent = Extract<GameEvent, { kind: 'CAMEL_MOVED' }>;
type StackLandedEvent = Extract<GameEvent, { kind: 'STACK_LANDED' }>;

type Fx = { m: T.Mesh; v?: T.Vector3; t: number; mx: number; sp?: number };
type CamelMoveRig = {
  color: CamelColor;
  mesh: T.Group;
  startX: number;
  startY: number;
  startZ: number;
  startRotY: number;
  prevY: number;
  prevRotY: number;
};
type CamelDestShift = { mesh: T.Group; startY: number; targetY: number };
type HighlightRig = {
  group: T.Group;
  disc: T.Mesh;
  outerRing: T.Mesh;
  innerRing: T.Mesh;
  beacon: T.Mesh;
  chevron: T.Mesh;
  phase: number;
  threat: number;
};
type PalmFrondRig = {
  obj: T.Object3D;
  baseX: number;
  baseZ: number;
  phase: number;
};

const { PI, sin, cos, hypot, min, max, random, abs } = Math;
const {
  BoxGeometry: B,
  CylinderGeometry: C,
  PlaneGeometry: P,
  RingGeometry: R,
  ConeGeometry: K,
  SphereGeometry: S,
  Vector3: V3,
} = T;
const { clamp, lerp } = T.MathUtils;

const TR = 6.6;
/** v6.2 / v7.1: curved dice tray in front of the pyramid has five bays (1 -> 5). */
export const DICE_TRAY_SLOTS = 5;
const TRAY_ARC_CENTER_Z = 1.95;
const TRAY_ARC_RADIUS = 2.42;
const TRAY_DECK_Y = 0.50;
const FX_DIE_SIZE = 0.64;
const TRAY_DIE_SIZE = 0.46;
const TRAY_SLOTS: ReadonlyArray<{ x: number; z: number; theta: number }> = Array.from(
  { length: DICE_TRAY_SLOTS },
  (_, i) => {
    const theta = -0.60 + i * 0.30;
    return { x: sin(theta) * TRAY_ARC_RADIUS, z: TRAY_ARC_CENTER_Z + cos(theta) * TRAY_ARC_RADIUS, theta };
  },
);
const CAMEL_SCALE = 1.24;
const SY = 0.60 * CAMEL_SCALE; // Matches Blender camel.glb STACK_STEP_Y = 0.60
const BY = 0.34;
const COLS: readonly CamelColor[] = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'BLACK', 'WHITE'];

// Space 1 starts at lower-left/bottom-front and wraps clockwise around the circular oasis ring
const sA = (s: number): number => PI * 0.62 + ((((s - 1) % 16) + 16) % 16) * (PI / 8);
const sP = (s: number, r = TR): T.Vector3 => new V3(cos(sA(s)) * r, BY, sin(sA(s)) * r);
const crz = (c: CamelColor): boolean => c === 'BLACK' || c === 'WHITE';
const FINISH_ANGLE = sA(1) - PI / 16;

/** Raw track mapping: spaces 1..16 sit on the ring; finish overshoots (>16 or <1) get separate lanes. */
function rawSpaceAngle(raw: number): number {
  if (raw >= 1 && raw <= 16) return sA(raw);
  if (raw > 16) return FINISH_ANGLE + (raw - 17) * 0.10;
  return sA(1) - 0.10 - (1 - raw) * 0.10;
}

function rawSpaceRadius(raw: number): number {
  if (raw >= 1 && raw <= 16) return TR;
  if (raw > 16) return TR + 0.92 + (raw - 17) * 0.68;
  return TR + 0.92 + (1 - raw) * 0.68;
}

function rawSpacePos(raw: number): T.Vector3 {
  const a = rawSpaceAngle(raw);
  const r = rawSpaceRadius(raw);
  return new V3(cos(a) * r, BY, sin(a) * r);
}

function facingFor(color: CamelColor, raw: number): number {
  return -rawSpaceAngle(raw) + (crz(color) ? PI : 0);
}

export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) ** 3;
}

export function easeInOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - ((-2 * x + 2) ** 2) / 2;
}

export function easeOutBounce(t: number): number {
  const x = clamp(t, 0, 1);
  const n1 = 7.5625;
  const d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) {
    const u = x - 1.5 / d1;
    return n1 * u * u + 0.75;
  }
  if (x < 2.5 / d1) {
    const u = x - 2.25 / d1;
    return n1 * u * u + 0.9375;
  }
  const u = x - 2.625 / d1;
  return n1 * u * u + 0.984375;
}

/** Ordered spaces visited one hop at a time; finish overshoots stay distinct and crazy wrap goes via 16. */
export function computeHopSpaces(from: number, to: number, dir: 1 | -1): number[] {
  const rawFrom = Number.isFinite(from) ? Math.trunc(from) : 1;
  const rawTo = Number.isFinite(to) ? Math.trunc(to) : rawFrom;
  const spaces: number[] = [];
  if (rawTo === rawFrom) return spaces;
  if (dir === 1) {
    if (rawTo <= rawFrom) return spaces;
    const start = Math.max(1, rawFrom + 1);
    for (let s = start; s <= rawTo; s += 1) spaces.push(s);
    return spaces;
  }
  // Backward movement that wraps past space 1 (e.g. crazy camel 1 -> 15):
  // walk around the start gate through 16 instead of cutting through the pyramid.
  if (rawFrom >= 1 && rawFrom <= 16 && rawTo >= 1 && rawTo <= 16 && rawTo > rawFrom) {
    for (let s = rawFrom - 1; s >= 1; s -= 1) spaces.push(s);
    for (let s = 16; s >= rawTo; s -= 1) spaces.push(s);
    return spaces;
  }
  const start = Math.min(16, rawFrom - 1);
  const end = Math.max(1, rawTo);
  for (let s = start; s >= end; s -= 1) spaces.push(s);
  return spaces;
}

function clampSpace(space: number): number {
  return Math.min(16, Math.max(1, Math.round(space)));
}

function lerpAngle(from: number, to: number, t: number): number {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * t;
}

const TENT_SLOTS: ReadonlyArray<{ deg: number; r: number; pal: [string, string] }> = [
  { deg: -140, r: 9.0, pal: ['#C84B31', '#F7E7C6'] },
  { deg: -116, r: 9.3, pal: ['#D99B2B', '#F7E7C6'] },
  { deg: -44, r: 9.1, pal: ['#2A8C82', '#F7E7C6'] },
  { deg: -22, r: 9.3, pal: ['#7D3C7B', '#F7E7C6'] },
  { deg: 142, r: 9.0, pal: ['#C84B31', '#F7E7C6'] },
  { deg: 162, r: 9.3, pal: ['#D99B2B', '#F7E7C6'] },
  { deg: 12, r: 9.1, pal: ['#2A8C82', '#F7E7C6'] },
  { deg: 34, r: 9.3, pal: ['#D99B2B', '#F7E7C6'] },
];

const PALM_SLOTS: ReadonlyArray<[number, number, number]> = [
  [-154, 8.7, 1.0], [-128, 9.5, 0.92], [-72, 8.8, 1.05], [-55, 9.6, 0.88],
  [-32, 9.2, 1.0], [4, 9.4, 0.95], [52, 8.9, 1.08], [66, 9.5, 0.9],
  [126, 9.0, 1.0], [176, 8.7, 0.94], [-105, 3.25, 0.72], [25, 3.25, 0.7],
  [140, 3.2, 0.68], [-25, 3.3, 0.66],
];

function makeFinishStripTexture(): T.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const ctx = cv.getContext('2d');
  if (ctx) {
    // Rich gold outer trim bands
    ctx.fillStyle = '#E6B43C';
    ctx.fillRect(0, 0, 256, 64);
    // Crisp 2-row black & ivory checkered strip
    const cols = 8;
    const rows = 2;
    const cw = 256 / cols;
    const rh = 44 / rows;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#181410' : '#FFFDF5';
        ctx.fillRect(c * cw, 10 + r * rh, cw + 0.5, rh + 0.5);
      }
    }
    // Thin dark inner pinstripe separating gold border from checks
    ctx.fillStyle = '#6A4712';
    ctx.fillRect(0, 9, 256, 2);
    ctx.fillRect(0, 53, 256, 2);
  }
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeFinishBannerTexture(): T.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 192;
  const ctx = cv.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#D9A22E';
    ctx.fillRect(0, 0, 128, 192);
    const pad = 10;
    const cols = 4;
    const rows = 6;
    const cw = (128 - pad * 2) / cols;
    const rh = (192 - pad * 2) / rows;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#181410' : '#FFFDF5';
        ctx.fillRect(pad + c * cw, pad + r * rh, cw + 0.5, rh + 0.5);
      }
    }
    ctx.strokeStyle = '#6B4610';
    ctx.lineWidth = 3;
    ctx.strokeRect(pad, pad, 128 - pad * 2, 192 - pad * 2);
  }
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function sameHoverTarget(a: SceneHoverTarget | null, b: SceneHoverTarget | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'pyramid':
      return true;
    case 'camel':
      return b.kind === 'camel' && a.color === b.color;
    case 'space':
      return b.kind === 'space' && a.space === b.space;
    case 'tile':
      return b.kind === 'tile' && a.space === b.space && a.tileId === b.tileId;
  }
}

export class OasisScene {
  private readonly el: HTMLElement;
  private readonly op: OasisSceneOptions;
  private readonly ren = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  private readonly sc = new T.Scene();
  private readonly cam = new T.PerspectiveCamera(40, 1, 0.5, 160);
  private readonly ray = new T.Raycaster();
  private readonly clk = new T.Clock();
  private readonly rig = new CameraRig();
  private readonly hemi: T.HemisphereLight;
  private readonly sun: T.DirectionalLight;
  private readonly env: OasisEnvironment;
  private readonly dp: Array<{ dispose: () => void }> = [];
  private readonly tilDyn: Array<{ dispose: () => void }> = [];
  private readonly dieDyn: Array<{ dispose: () => void }> = [];
  private readonly pyrG = new T.Group();
  private readonly dieG = new T.Group();
  private readonly tilG = new T.Group();
  private readonly fxG = new T.Group();
  private readonly propsG = new T.Group();
  // Shared FX geometries keep renderer geometry memory flat while bursts/dice/tile
  // rings animate; materials are per-instance and disposed individually.
  private readonly fxDieGeo = new T.BoxGeometry(FX_DIE_SIZE, FX_DIE_SIZE, FX_DIE_SIZE);
  private readonly fxTrayDieGeo = new T.BoxGeometry(TRAY_DIE_SIZE, TRAY_DIE_SIZE, TRAY_DIE_SIZE);
  private readonly fxDustGeo = new T.SphereGeometry(0.15, 8, 6);
  private readonly fxCoinGeo = new T.CylinderGeometry(0.17, 0.17, 0.05, 12);
  private readonly fxDieRingGeo = new T.RingGeometry(0.5, 0.7, 40);
  private readonly fxTileRingGeo = new T.RingGeometry(0.62, 0.94, 40);
  private readonly fxTrayRingGeo = new T.RingGeometry(0.41, 0.56, 36);
  private readonly fxHoverRingGeo = new T.RingGeometry(0.72, 0.92, 36);
  private trayGlow!: T.Mesh;
  private trayGlowMat!: T.MeshBasicMaterial;
  private hoverRing!: T.Mesh;
  private hoverRingMat!: T.MeshBasicMaterial;
  private hoverRingBaseScale = 1;
  private currentHover: SceneHoverTarget | null = null;
  private lastHoverMs = 0;
  private highlightActive = false;
  private preRevealedCount = 0;
  private readonly floatPool = new Map<string, { sprite: T.Sprite; mat: T.SpriteMaterial; tex: T.CanvasTexture }>();
  private readonly activeFloats: Array<{ key: string; t: number; dur: number; baseX: number; baseY: number; baseZ: number }> = [];
  private readonly rngs = new Map<number, HighlightRig>();
  private readonly cmls = new Map<CamelColor, T.Group>();
  private readonly movingCamels = new Set<CamelColor>();
  private readonly plms: T.Object3D[] = [];
  private readonly palmFronds: PalmFrondRig[] = [];
  private readonly fxs: Fx[] = [];
  private readonly pts = new Map<number, [number, number]>();
  private readonly keys = new Set<string>();
  private readonly preStacks = new Map<number, CamelColor[]>();
  private readonly tilePositions = new Map<string, { pos: number; side: Side }>();
  private readonly ro: ResizeObserver;
  private pRng!: T.Mesh;
  private crown!: T.Group;
  private crownBaseY = 2.0;
  private dust!: T.Points;
  private pOn = false;
  private throws = 0;
  private raf = 0;
  private dead = false;
  private fxEpoch = 0;
  private warmFx: T.Group | null = null;
  private warmFxMat: T.MeshBasicMaterial | null = null;
  private readyPromise: Promise<void>;
  private dragMode: 'orbit' | 'pan' = 'orbit';
  private dragging = false;
  private moved = false;
  private wasMultiTouch = false;
  private lastX = 0;
  private lastY = 0;
  private prevPinch = 0;
  private prevMidX = 0;
  private prevMidY = 0;
  private lastTapTime = 0;
  private lastTapX = 0;
  private lastTapY = 0;

  constructor(container: HTMLElement, options: OasisSceneOptions = {}) {
    this.el = container;
    this.op = options;
    const gl = this.ren.getContext();
    const dbgExt = gl ? gl.getExtension('WEBGL_debug_renderer_info') : null;
    const glRenderer = dbgExt && gl ? String(gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) ?? '') : '';
    const isSoftware = /swiftshader|llvmpipe|software|mesa/i.test(glRenderer);

    this.ren.setPixelRatio(isSoftware ? 1 : min(window.devicePixelRatio || 1, 2));
    this.ren.shadowMap.enabled = true;
    this.ren.shadowMap.type = isSoftware ? T.BasicShadowMap : T.PCFSoftShadowMap;
    this.ren.toneMapping = T.ACESFilmicToneMapping;
    this.ren.toneMappingExposure = 1.08;
    this.ren.domElement.className = 'oasis-canvas-layer';
    container.appendChild(this.ren.domElement);

    this.sc.background = new T.Color('#E8C38C');
    this.sc.fog = new T.FogExp2('#E8C38C', 0.0102);
    this.hemi = new T.HemisphereLight('#FFF6E6', '#B87846', isSoftware ? 1.08 : 0.94);
    this.sc.add(this.hemi);

    this.sun = new T.DirectionalLight('#FFEBD0', isSoftware ? 2.45 : 2.38);
    this.sun.position.set(14, 23, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(isSoftware ? 512 : 2048, isSoftware ? 512 : 2048);
    Object.assign(this.sun.shadow.camera, { near: 2, far: 60, left: -15, right: 15, top: 15, bottom: -15 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sc.add(this.sun);

    // v8.0 Back-left turquoise oasis rim light for crisp 3D silhouette separation
    const rimLight = new T.DirectionalLight('#74E2DD', isSoftware ? 0.52 : 0.62);
    rimLight.position.set(-16, 11, -14);
    this.sc.add(rimLight);

    const oasisGlow = new T.PointLight('#5CD6CE', 1.4, 18, 1.5);
    oasisGlow.position.set(0, 1.2, 0);
    this.sc.add(oasisGlow);

    this.buildBase();
    this.env = new OasisEnvironment(this.ren, this.sc, this.sun, this.hemi);
    this.env.build({ enableIbl: !isSoftware });
    this.sc.add(this.propsG, this.tilG, this.fxG);
    // Upload shared FX geometries on the very first frame so later bursts/dice
    // re-use already-counted GPU geometries (flat geometry memory while animating).
    this.warmFx = new T.Group();
    this.warmFxMat = this.tr(new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    for (const geo of [
      this.fxDieGeo,
      this.fxTrayDieGeo,
      this.fxDustGeo,
      this.fxCoinGeo,
      this.fxDieRingGeo,
      this.fxTileRingGeo,
      this.fxTrayRingGeo,
      this.fxHoverRingGeo,
    ]) {
      const warm = new T.Mesh(geo, this.warmFxMat);
      warm.position.set(0, 0.02, 0);
      warm.scale.setScalar(0.001);
      warm.frustumCulled = false;
      this.warmFx.add(warm);
    }
    this.sc.add(this.warmFx);
    this.readyPromise = options.glbBase64 ? this.loadGlbs(options.glbBase64) : Promise.resolve();
    this.bindInput();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.loop();
  }

  public whenReady(): Promise<void> {
    return this.readyPromise;
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.rig.applyPreset(preset);
    this.op.onCameraChange?.(this.rig.snapshot());
  }

  public resetCamera(): void {
    this.rig.reset();
    this.op.onCameraChange?.(this.rig.snapshot());
  }

  public zoomCamera(factor: number): void {
    this.rig.zoomByFactor(factor);
    this.op.onCameraChange?.(this.rig.snapshot());
  }

  public playOpeningSweep(): void {
    this.rig.zoomByFactor(1.14);
    window.setTimeout(() => {
      if (!this.dead) {
        this.rig.reset();
        this.op.onCameraChange?.(this.rig.snapshot());
      }
    }, 80);
  }

  public setAutoFollow(enabled: boolean): void {
    this.rig.setAutoFollow(enabled);
    this.op.onCameraChange?.(this.rig.snapshot());
  }

  public focusOnCamel(color: CamelColor): void {
    const m = this.cmls.get(color);
    if (!m || !m.visible) return;
    this.rig.focusOn(m.position.x, m.position.z, 17);
    this.op.onCameraChange?.(this.rig.snapshot());
  }

  public focusOnSpace(space: number): void {
    const p = sP(clampSpace(space));
    this.rig.focusOn(p.x, p.z, 18);
    this.op.onCameraChange?.(this.rig.snapshot());
  }

  public getCameraState(): CameraRigState {
    return this.rig.snapshot();
  }

  public setTensionProgress(progress01: number): void {
    this.env.setTensionProgress(progress01);
  }

  public triggerCrowdCheer(intensity = 1): void {
    this.env.triggerCrowdCheer(intensity);
  }

  private tr<X extends { dispose: () => void }>(x: X): X {
    this.dp.push(x);
    return x;
  }

  private clearDyn(dyn: Array<{ dispose: () => void }>, group: T.Group): void {
    for (const d of dyn) d.dispose();
    dyn.length = 0;
    group.clear();
  }

  private disposeMesh(m: T.Mesh): void {
    m.geometry.dispose();
    const mat = m.material;
    const list = Array.isArray(mat) ? mat : [mat];
    for (const one of list) {
      const map = (one as T.MeshStandardMaterial).map;
      if (map) map.dispose();
      one.dispose();
    }
  }

  /** Dispose only per-instance FX material/map; shared geometries stay cached. */
  private disposeFxMaterial(m: T.Mesh): void {
    const mat = m.material;
    const list = Array.isArray(mat) ? mat : [mat];
    for (const one of list) {
      const map = (one as T.MeshStandardMaterial).map;
      if (map) map.dispose();
      one.dispose();
    }
  }

  private m(color: string, roughness = 0.82, map?: T.Texture, ex?: T.MeshStandardMaterialParameters): T.MeshStandardMaterial {
    return this.tr(new T.MeshStandardMaterial({ color, roughness, ...(map ? { map } : {}), ...ex }));
  }

  private mk(g: T.BufferGeometry, mt: T.Material, x = 0, y = 0, z = 0, p: T.Object3D = this.sc, c = true): T.Mesh {
    const o = new T.Mesh(this.tr(g), mt);
    o.position.set(x, y, z);
    o.castShadow = c;
    o.receiveShadow = true;
    p.add(o);
    return o;
  }

  private buildBase(): void {
    const bm = (color: string, opacity = 0.85) =>
      this.tr(new T.MeshBasicMaterial({ color, transparent: true, opacity, side: T.DoubleSide }));

    // Sculpted Golden Desert Dunes + Turquoise Oasis Moat + Winding Desert River
    const sTex = this.tr(makeDesertSandTexture());
    sTex.repeat.set(6, 6);
    const dg = new P(92, 92, 64, 64);
    dg.rotateX(-PI / 2);
    const pa = dg.attributes.position as T.BufferAttribute;
    for (let i = 0; i < pa.count; i += 1) {
      const x = pa.getX(i), z = pa.getZ(i), r = hypot(x, z);
      const duneMask = r > 8.8 ? min(1, (r - 8.8) / 10.5) : 0;
      const horizonBoost = z < -10 ? min(1.8, (-10 - z) / 14) : 0;
      const crest = sin(x * 0.19 + z * 0.13) * 1.65 + cos(z * 0.21 - x * 0.12) * 1.25 + sin((x - z) * 0.09) * 0.9;
      let y = 0.05 + duneMask * (crest + 0.95 + horizonBoost);
      const inMoat = r > 3.7 && r < 5.75;
      const dNorth = z < -5.0 ? abs(x - sin(z * 0.24) * 1.25) : 99;
      const dSouth = (z > 4.6 && x > 3.0) ? abs(x - 4.8 - (z - 4.8) * 0.54) : 99;
      const dChan = min(dNorth, dSouth);
      if (inMoat) {
        y = -0.44;
      } else if (dChan < 3.4) {
        const t = clamp((dChan - 1.25) / 2.15, 0, 1);
        const sm = t * t * (3 - 2 * t);
        y = lerp(-0.42, y, sm);
      }
      pa.setY(i, y);
    }
    dg.computeVertexNormals();
    const sM = this.m('#FFFFFF', 0.92, sTex);
    sM.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vOasisWorldPos;',
        )
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvOasisWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vOasisWorldPos;',
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec2 uv1 = vMapUv;
            float c37 = 0.7986355;
            float s37 = 0.6018150;
            vec2 uv2 = mat2(c37, -s37, s37, c37) * (vMapUv * 0.43 + vec2(0.17, 0.31));
            vec4 tex1 = texture2D(map, uv1);
            vec4 tex2 = texture2D(map, uv2);
            float blendW = 0.5 + 0.5 * sin(vOasisWorldPos.x * 0.14 + vOasisWorldPos.z * 0.11);
            vec4 sampledDiffuseColor = mix(tex1, tex2, 0.32 + 0.24 * blendW);
            float duneMacro = sin(vOasisWorldPos.x * 0.085 - vOasisWorldPos.z * 0.07) * 0.055;
            sampledDiffuseColor.rgb *= (1.0 + duneMacro);
            float rad = length(vOasisWorldPos.xz);
            float moatWet = smoothstep(3.35, 3.85, rad) * (1.0 - smoothstep(5.55, 6.25, rad));
            float wetMix = clamp(moatWet * 0.55, 0.0, 0.55);
            sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, sampledDiffuseColor.rgb * vec3(0.76, 0.66, 0.56), wetMix);
            diffuseColor *= sampledDiffuseColor;
          #endif`,
        );
    };
    this.mk(dg, sM, 0, 0, 0, this.sc, false);
    this.mk(new C(3.92, 4.28, 0.38, 44), sM, 0, -0.02, 0, this.sc, false);

    // Sculpted sandstone desert boulders & oasis grass tufts for natural world depth
    const rockM = this.m('#C99F6D', 0.92, undefined, { flatShading: true });
    const bushM = this.m('#5C8D3E', 0.85);
    const rockSpots: ReadonlyArray<[number, number, number]> = [
      [-4.2, -11.5, 0.55], [3.6, -13.2, 0.68], [-8.8, -6.5, 0.48], [9.6, -4.2, 0.52],
      [-9.4, 5.4, 0.6], [8.6, 7.8, 0.5], [-3.2, 11.4, 0.46], [2.4, -18.5, 0.72],
    ];
    for (const [rx, rz, rs] of rockSpots) {
      const rock = this.mk(new T.DodecahedronGeometry(rs, 0), rockM, rx, 0.18 * rs, rz, this.sc, true);
      rock.scale.set(1.3, 0.65, 1.1);
      rock.rotation.y = rx * 1.7;
      const tuft = this.mk(new K(rs * 0.45, rs * 0.65, 5), bushM, rx + rs * 0.75, 0.22 * rs, rz + rs * 0.35, this.sc, false);
      tuft.rotation.z = 0.22;
    }

    // Carved 16-Space Sandstone Circular Track + Space 16 Finish Flag
    const slM = this.m('#D8B484', 0.84);
    for (const r of [5.68, 7.58]) {
      this.mk(new T.TorusGeometry(r, 0.14, 8, 64), this.m('#8C5A32', 0.78), 0, 0.24).rotation.x = PI / 2;
    }
    for (let sp = 1; sp <= 16; sp += 1) {
      const a = sA(sp);
      const sh = new T.Shape();
      sh.absarc(0, 0, 7.48, a - PI / 16 + 0.022, a + PI / 16 - 0.022, false);
      sh.absarc(0, 0, 5.76, a + PI / 16 - 0.022, a - PI / 16 + 0.022, true);
      const sg = new T.ExtrudeGeometry(sh, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2, curveSegments: 6 });
      sg.rotateX(PI / 2);
      this.mk(sg, slM, 0, 0.32).userData = { kind: 'space', space: sp };

      const p = sP(sp);
      const top = this.mk(
        new P(1.62, 1.62),
        this.m('#FFFFFF', 0.85, this.tr(makeSandstoneTileTexture(sp, sp === 16))),
        p.x, BY + 0.025, p.z, this.sc, false,
      );
      const flipReadable = sin(a) > 0.15 ? PI : 0;
      top.rotation.set(-PI / 2, 0, -a - PI / 2 + flipReadable);
      top.userData = { kind: 'space', space: sp };

      const hlGroup = new T.Group();
      hlGroup.position.set(p.x, BY + 0.068, p.z);
      hlGroup.visible = false;

      const disc = this.mk(
        new T.CircleGeometry(0.84, 28),
        this.tr(new T.MeshBasicMaterial({ color: '#2EF2B8', transparent: true, opacity: 0.22, side: T.DoubleSide, depthWrite: false })),
        0, 0, 0, hlGroup, false,
      );
      disc.rotation.x = -PI / 2;
      disc.receiveShadow = false;
      disc.userData = { kind: 'space', space: sp };

      const outerRing = this.mk(
        new R(0.68, 0.98, 32),
        this.tr(new T.MeshBasicMaterial({ color: '#2EF2B8', transparent: true, opacity: 0.66, side: T.DoubleSide, depthWrite: false })),
        0, 0.014, 0, hlGroup, false,
      );
      outerRing.rotation.x = -PI / 2;
      outerRing.receiveShadow = false;
      outerRing.userData = { kind: 'space', space: sp };

      const innerRing = this.mk(
        new R(0.28, 0.44, 24),
        this.tr(new T.MeshBasicMaterial({ color: '#FFE055', transparent: true, opacity: 0.56, side: T.DoubleSide, depthWrite: false })),
        0, 0.02, 0, hlGroup, false,
      );
      innerRing.rotation.x = -PI / 2;
      innerRing.receiveShadow = false;
      innerRing.userData = { kind: 'space', space: sp };

      const beacon = this.mk(
        new C(0.54, 0.72, 1.32, 20, 1, true),
        this.tr(new T.MeshBasicMaterial({
          color: '#2EF2B8', transparent: true, opacity: 0.07,
          side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending,
        })),
        0, 0.66, 0, hlGroup, false,
      );
      beacon.receiveShadow = false;
      beacon.userData = { kind: 'space', space: sp };

      const chevron = this.mk(
        new K(0.32, 0.52, 4),
        this.m('#FFE055', 0.25, undefined, { metalness: 0.35, emissive: '#FFE055', emissiveIntensity: 0.95 }),
        0, 1.36, 0, hlGroup, false,
      );
      chevron.rotation.x = PI;
      chevron.receiveShadow = false;
      chevron.userData = { kind: 'space', space: sp };

      this.sc.add(hlGroup);
      this.rngs.set(sp, { group: hlGroup, disc, outerRing, innerRing, beacon, chevron, phase: sp * 0.42, threat: 0 });
    }

    // Start/Finish Gate between Space 16 and Space 1 (checkered track strip + sleek unobstructed twin banner posts)
    const finishAngle = sA(1) - PI / 16;
    const finishStripTex = this.tr(makeFinishStripTexture());
    const finishStrip = this.mk(
      new P(1.74, 0.44),
      this.m('#FFFFFF', 0.58, finishStripTex, { polygonOffset: true, polygonOffsetFactor: -1 }),
      cos(finishAngle) * 6.62, BY + 0.044, sin(finishAngle) * 6.62, this.sc, false,
    );
    finishStrip.rotation.set(-PI / 2, 0, -finishAngle);

    const postWoodM = this.m('#5C381E', 0.62);
    const postGoldM = this.m('#F2C14E', 0.24, undefined, { metalness: 0.78, emissive: '#5A3A00', emissiveIntensity: 0.18 });
    const bannerMat = this.m('#FFFFFF', 0.48, this.tr(makeFinishBannerTexture()), { side: T.DoubleSide });
    const postAngle = finishAngle - 0.03;
    for (const [postR, outwardSign] of [[5.24, -1], [8.16, 1]] as const) {
      const postG = new T.Group();
      postG.position.set(cos(postAngle) * postR, 0.22, sin(postAngle) * postR);
      // Orient local +X radially outward along postAngle
      postG.rotation.y = -postAngle;
      this.mk(new C(0.13, 0.17, 0.22, 10), postGoldM, 0, 0.11, 0, postG, true);
      this.mk(new C(0.052, 0.068, 1.72, 10), postWoodM, 0, 0.96, 0, postG, true);
      this.mk(new C(0.09, 0.09, 0.08, 10), postGoldM, 0, 1.62, 0, postG, false);
      this.mk(new S(0.11, 10, 8), postGoldM, 0, 1.90, 0, postG, false);
      // Golden banner crossbar extending strictly away from the track so Space 16 & camels stay unobstructed
      this.mk(new C(0.024, 0.024, 0.56, 8), postGoldM, outwardSign * 0.28, 1.64, 0, postG, false).rotation.z = PI / 2;
      this.mk(new S(0.048, 8, 6), postGoldM, outwardSign * 0.57, 1.64, 0, postG, false);
      const banner = this.mk(new P(0.48, 0.72), bannerMat, outwardSign * 0.30, 1.26, 0, postG, true);
      banner.rotation.y = outwardSign * 0.16;
      this.sc.add(postG);
    }

    // Subtle Clockwise Directional Chevrons along the inner sandstone curb
    const chevShape = new T.Shape();
    chevShape.moveTo(0.24, 0);
    chevShape.lineTo(-0.08, 0.22);
    chevShape.lineTo(-0.18, 0.15);
    chevShape.lineTo(0.04, 0);
    chevShape.lineTo(-0.18, -0.15);
    chevShape.lineTo(-0.08, -0.22);
    chevShape.closePath();
    const chevGeo = this.tr(new T.ExtrudeGeometry(chevShape, { depth: 0.025, bevelEnabled: false }));
    chevGeo.rotateX(-PI / 2);
    const chevMat = this.m('#E8B948', 0.36, undefined, { metalness: 0.55, emissive: '#6B4808', emissiveIntensity: 0.28 });
    const startChevMat = this.m('#FFE066', 0.26, undefined, { metalness: 0.65, emissive: '#A87400', emissiveIntensity: 0.45 });
    const chevAngles: ReadonlyArray<[number, boolean]> = [
      [finishAngle + 0.12, true],
      [sA(2) + PI / 16, false],
      [sA(4) + PI / 16, false],
      [sA(6) + PI / 16, false],
      [sA(8) + PI / 16, false],
      [sA(10) + PI / 16, false],
      [sA(12) + PI / 16, false],
      [sA(14) + PI / 16, false],
    ];
    for (const [ca, isStart] of chevAngles) {
      const m = new T.Mesh(chevGeo, isStart ? startChevMat : chevMat);
      m.position.set(cos(ca) * 5.68, 0.392, sin(ca) * 5.68);
      m.rotation.y = -ca - PI / 2;
      m.scale.setScalar(isStart ? 1.18 : 0.92);
      m.castShadow = false;
      m.receiveShadow = true;
      this.sc.add(m);
    }

    // 3 Tiny Wooden Arched Bridges
    const wdM = this.m('#FFFFFF', 0.8, this.tr(makeWoodGrainTexture('#8A5A34')));
    for (const deg of [42, 165, 290]) {
      const a = (deg * PI) / 180;
      const g = new T.Group();
      g.position.set(cos(a) * 4.82, 0.02, sin(a) * 4.82);
      g.rotation.y = -a + PI / 2;
      for (let i = -3; i <= 3; i += 1) {
        this.mk(new B(1.08, 0.08, 0.3), wdM, 0, 0.3 * (1 - (i / 3) ** 2), i * 0.3, g).rotation.x = i * 0.09;
      }
      for (const sx of [-0.48, 0.48]) {
        this.mk(new B(0.05, 0.05, 1.92), wdM, sx, 0.56, 0, g);
        for (const sz of [-0.85, 0.85]) this.mk(new C(0.035, 0.04, 0.48, 6), wdM, sx, 0.34, sz, g);
      }
      this.sc.add(g);
    }

    // Central Pyramid + Carved Stone Dice Pedestal + Clay Pottery Urns + Prompt Ring
    // Keep dieG directly under the scene (not pyrG) so revealed dice never inherit the
    // pyramid's shake/bob and stay planted on the pedestal.
    // v6.2 / v7.1: curved five-bay dice tray sized for 0.46 revealed dice.
    // dieG stays at world origin so each revealed die sits in its own bay (1 -> 5).
    this.dieG.position.set(0, 0, 0);
    this.pyrG.position.set(0, 0.16, 0);
    const urnM = this.m('#B85D3B', 0.72);
    const plinthGeo = this.tr(new B(0.70, 0.26, 0.82));
    const plinthInsetGeo = this.tr(new B(0.60, 0.05, 0.72));
    const bowlGeo = this.tr(new C(0.355, 0.32, 0.07, 24));
    const rimGeo = this.tr(new T.TorusGeometry(0.365, 0.046, 8, 24));
    const inlayGeo = this.tr(new T.TorusGeometry(0.28, 0.018, 6, 22));
    const plinthM = this.m('#C99A64', 0.86);
    const plinthTopM = this.m('#E2BC88', 0.8);
    const bowlM = this.m('#4E321B', 0.92);
    const rimM = this.m('#F0C25A', 0.3, undefined, { metalness: 0.65, emissive: '#5A3800', emissiveIntensity: 0.18 });
    const inlayM = this.m('#FFE08A', 0.24, undefined, { metalness: 0.7, emissive: '#6B4700', emissiveIntensity: 0.25 });
    TRAY_SLOTS.forEach((slot) => {
      const g = new T.Group();
      g.position.set(slot.x, 0, slot.z);
      g.rotation.y = slot.theta;
      this.mk(plinthGeo, plinthM, 0, 0.30, 0, g, true);
      this.mk(plinthInsetGeo, plinthTopM, 0, 0.445, 0, g, false);
      this.mk(bowlGeo, bowlM, 0, 0.475, 0, g, false);
      const rim = this.mk(rimGeo, rimM, 0, 0.505, 0, g, false);
      rim.rotation.x = PI / 2;
      const inlay = this.mk(inlayGeo, inlayM, 0, 0.512, 0, g, false);
      inlay.rotation.x = PI / 2;
      this.sc.add(g);
    });
    // Golden reminder ring pulses around the last empty bay once 4 of 5 dice are out.
    this.trayGlowMat = this.tr(new T.MeshBasicMaterial({ color: '#FFD84A', transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }));
    this.trayGlow = new T.Mesh(this.fxTrayRingGeo, this.trayGlowMat);
    const lastBay = TRAY_SLOTS[DICE_TRAY_SLOTS - 1]!;
    this.trayGlow.position.set(lastBay.x, TRAY_DECK_Y + 0.11, lastBay.z);
    this.trayGlow.rotation.x = -PI / 2;
    this.trayGlow.visible = false;
    this.sc.add(this.trayGlow);
    for (const [ux, uz, us] of [[1.75, 1.55, 0.22], [2.05, 1.32, 0.17], [-1.85, 1.48, 0.20]]) {
      const urn = this.mk(new S(us, 10, 8), urnM, ux, 0.16 + us * 0.9, uz, this.sc, true);
      urn.scale.set(0.85, 1.25, 0.85);
    }
    this.sc.add(this.dieG, this.pyrG);
    this.pRng = this.mk(new R(2.45, 2.88, 48), bm('#FFD65C', 0.78), 0, 0.22, 0, this.sc, false);
    this.pRng.rotation.x = -PI / 2;
    this.pRng.visible = false;

    this.hoverRingMat = this.tr(new T.MeshBasicMaterial({
      color: '#FFE680',
      transparent: true,
      opacity: 0.78,
      side: T.DoubleSide,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }));
    this.hoverRing = new T.Mesh(this.fxHoverRingGeo, this.hoverRingMat);
    this.hoverRing.rotation.x = -PI / 2;
    this.hoverRing.visible = false;
    this.hoverRing.renderOrder = 12;
    this.sc.add(this.hoverRing);

    // Fallback camels (upgraded immediately by camel.glb)
    for (const c of COLS) {
      const g = new T.Group();
      const bM = this.m('#FFFFFF', 0.46, this.tr(makeWoodGrainTexture(CH[c], crz(c))), { metalness: 0.06 });
      this.mk(new B(0.42, 0.36, 0.82), bM, 0, 0.44, 0, g);
      this.mk(new S(0.24, 10, 8), bM, 0, 0.66, -0.02, g);
      this.mk(new B(0.46, 0.22, 0.42), this.m('#FFFFFF', 0.72, this.tr(makeSaddleTexture(c))), 0, 0.58, -0.02, g);
      g.traverse((o) => { o.userData = { kind: 'camel', color: c }; });
      g.visible = false;
      this.cmls.set(c, g);
      this.sc.add(g);
    }

    // 3D Floating Golden Leader Crown (marks #1 leading racing camel)
    this.crown = new T.Group();
    const crMat = this.m('#FFD24D', 0.22, undefined, { metalness: 0.78, emissive: '#6B4300', emissiveIntensity: 0.25 });
    const crBase = this.mk(new C(0.24, 0.20, 0.14, 12), crMat, 0, 0, 0, this.crown, false);
    crBase.castShadow = false;
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * PI * 2;
      const spike = this.mk(new K(0.065, 0.18, 5), crMat, cos(a) * 0.17, 0.14, sin(a) * 0.17, this.crown, false);
      spike.castShadow = false;
    }
    this.crown.visible = false;
    this.sc.add(this.crown);

    // Floating warm sunlit desert dust motes
    const arr = new Float32Array(270);
    for (let i = 0; i < 90; i += 1) {
      arr[i * 3] = (random() - 0.5) * 24;
      arr[i * 3 + 1] = 0.6 + random() * 6.5;
      arr[i * 3 + 2] = (random() - 0.5) * 24;
    }
    const pg = this.tr(new T.BufferGeometry());
    pg.setAttribute('position', new T.BufferAttribute(arr, 3));
    this.dust = new T.Points(pg, this.tr(new T.PointsMaterial({ color: '#FFF0C8', size: 0.13, transparent: true, opacity: 0.52, depthWrite: false })));
    this.sc.add(this.dust);
  }

  private async loadGlbs(glbs: Partial<Record<'camel' | 'pyramid' | 'palm' | 'tent' | 'spectator' | 'grandstand', string>>): Promise<void> {
    const loader = new GLTFLoader();
    const parseB64 = (b64: string): Promise<T.Group> =>
      new Promise((resolve, reject) => {
        const raw = b64.includes(',') ? b64.split(',')[1] : b64;
        const bin = atob(raw);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        loader.parse(bytes.buffer, '', (gltf) => resolve(gltf.scene), reject);
      });

    // 1. Stepped Egyptian Pyramid GLB
    if (glbs.pyramid) {
      try {
        const pyr = await parseB64(glbs.pyramid);
        if (!this.dead) {
          const stoneMat = this.m('#FFFFFF', 0.84, this.tr(makePyramidStoneTexture()));
          const darkMat = this.m('#24170E', 0.96);
          const goldMat = this.m('#F0C44C', 0.28, undefined, { metalness: 0.72 });
          pyr.scale.setScalar(1.08);
          pyr.traverse((o) => {
            if (o instanceof T.Mesh) {
              o.castShadow = true;
              o.receiveShadow = true;
              const matName = (o.material as T.Material | undefined)?.name ?? '';
              if (matName.includes('Dark')) o.material = darkMat;
              else if (matName.includes('Gold')) o.material = goldMat;
              else o.material = stoneMat;
            }
            o.userData = { kind: 'pyramid' };
          });
          this.pyrG.clear();
          this.pyrG.add(pyr);
          this.sc.add(this.dieG);
        }
      } catch { /* keep fallback */ }
    }

    const sharedContactTex = this.tr(makeContactShadowTexture());
    const sharedCamelShadowMat = this.tr(new T.MeshBasicMaterial({ map: sharedContactTex, transparent: true, opacity: 0.72, depthWrite: false }));
    const sharedTentShadowMat = this.tr(new T.MeshBasicMaterial({ map: sharedContactTex, transparent: true, opacity: 0.56, depthWrite: false }));
    const sharedPalmShadowMat = this.tr(new T.MeshBasicMaterial({ map: sharedContactTex, transparent: true, opacity: 0.48, depthWrite: false }));
    const sharedCamelShadowGeo = this.tr(new T.CircleGeometry(0.46, 18));
    const sharedTentShadowGeo = this.tr(new T.CircleGeometry(1.38, 18));
    const sharedPalmShadowGeo = this.tr(new T.CircleGeometry(0.92, 16));

    // 2. Sculpted Painted Wooden Camel GLB (dual wood body + patterned saddlecloth!)
    if (glbs.camel) {
      try {
        const template = await parseB64(glbs.camel);
        if (!this.dead) {
          for (const c of COLS) {
            const prev = this.cmls.get(c);
            if (!prev) continue;
            const clone = template.clone(true);
            clone.scale.setScalar(CAMEL_SCALE);
            const woodMat = this.m('#FFFFFF', 0.44, this.tr(makeWoodGrainTexture(CH[c], crz(c))), { metalness: 0.05 });
            const saddleMat = this.m('#FFFFFF', 0.68, this.tr(makeSaddleTexture(c)), { metalness: 0.08 });
            clone.traverse((o) => {
              if (o instanceof T.Mesh) {
                o.castShadow = true;
                o.receiveShadow = true;
                const isSaddle = o.name.toLowerCase().includes('saddle') || ((o.material as T.Material | undefined)?.name ?? '').includes('Saddle');
                o.material = isSaddle ? saddleMat : woodMat;
              }
              o.userData = { kind: 'camel', color: c };
            });
            // v8.0 Grounded contact shadow disc (toggled visible only on bottom stack layer)
            const cShadow = new T.Mesh(sharedCamelShadowGeo, sharedCamelShadowMat);
            cShadow.name = 'CamelContactShadow';
            cShadow.rotation.x = -PI / 2;
            cShadow.position.set(0, 0.022, 0);
            clone.add(cShadow);
            clone.position.copy(prev.position);
            clone.rotation.copy(prev.rotation);
            clone.visible = prev.visible;
            this.sc.remove(prev);
            this.sc.add(clone);
            this.cmls.set(c, clone);
          }
        }
      } catch { /* keep fallback */ }
    }

    // 3. Merchant Bazaar Awning Tents GLB (8 striped colorful stalls)
    if (glbs.tent) {
      try {
        const tentTpl = await parseB64(glbs.tent);
        if (!this.dead) {
          const woodMat = this.m('#6B4122', 0.8);
          const propMat = this.m('#B85D3B', 0.68);
          TENT_SLOTS.forEach(({ deg, r, pal }) => {
            const a = (deg * PI) / 180;
            const t = tentTpl.clone(true);
            const canopyMat = this.m('#FFFFFF', 0.78, this.tr(makeTentStripeTexture(pal[0], pal[1])));
            t.position.set(cos(a) * r, 0.14, sin(a) * r);
            t.rotation.y = -a - PI / 2;
            t.scale.setScalar(1.08);
            t.traverse((o) => {
              if (o instanceof T.Mesh) {
                o.castShadow = true;
                o.receiveShadow = true;
                if (o.name.includes('Canopy')) o.material = canopyMat;
                else if (o.name.includes('Props')) o.material = propMat;
                else o.material = woodMat;
              }
            });
            this.propsG.add(t);
            const tSh = new T.Mesh(sharedTentShadowGeo, sharedTentShadowMat);
            tSh.rotation.x = -PI / 2;
            tSh.position.set(cos(a) * r, 0.08, sin(a) * r);
            this.propsG.add(tSh);
          });
        }
      } catch { /* ignore */ }
    }

    // 4. Swaying Desert Palm Trees GLB (14 palms around outer dunes & oasis banks)
    if (glbs.palm) {
      try {
        const palmTpl = await parseB64(glbs.palm);
        if (!this.dead) {
          const trunkMat = this.m('#7A5230', 0.88);
          const frondMat = this.m('#3E8235', 0.65);
          PALM_SLOTS.forEach(([deg, r, sc], idx) => {
            const a = (deg * PI) / 180;
            const p = palmTpl.clone(true);
            p.position.set(cos(a) * r, 0.12, sin(a) * r);
            p.rotation.y = idx * 1.1;
            p.scale.setScalar(sc);
            let frondIdx = 0;
            p.traverse((o) => {
              if (o instanceof T.Mesh) {
                o.castShadow = true;
                o.receiveShadow = true;
                const isFrond = o.name.includes('Frond');
                o.material = isFrond ? frondMat : trunkMat;
                if (isFrond) {
                  this.palmFronds.push({
                    obj: o,
                    baseX: o.rotation.x,
                    baseZ: o.rotation.z,
                    phase: idx * 0.9 + frondIdx * 0.55,
                  });
                  frondIdx += 1;
                }
              }
            });
            this.propsG.add(p);
            const pSh = new T.Mesh(sharedPalmShadowGeo, sharedPalmShadowMat);
            pSh.scale.setScalar(sc);
            pSh.rotation.x = -PI / 2;
            pSh.position.set(cos(a) * r, 0.08, sin(a) * r);
            this.propsG.add(pSh);
            this.plms.push(p);
          });
        }
      } catch { /* ignore */ }
    }

    // 5. v8.0 Sculpted Chibi Spectators & 3-Tier Wooden Grandstands GLB
    if (glbs.spectator || glbs.grandstand) {
      try {
        const [spectator, grandstand] = await Promise.all([
          glbs.spectator ? parseB64(glbs.spectator) : Promise.resolve(undefined),
          glbs.grandstand ? parseB64(glbs.grandstand) : Promise.resolve(undefined),
        ]);
        if (!this.dead) {
          this.env.attachGlbAssets({ spectator, grandstand });
        }
      } catch { /* keep procedural fallback */ }
    }
  }

  public syncState(state: GameState): void {
    this.preStacks.clear();
    for (const c of this.cmls.values()) c.visible = false;
    for (const [k, stack] of Object.entries(state.stacks)) {
      const rawSp = Number(k);
      if (!Number.isFinite(rawSp) || !stack.length) continue;
      const rawKey = Math.trunc(rawSp);
      this.preStacks.set(rawKey, [...stack]);
      const base = rawSpacePos(rawKey);
      stack.forEach((col, i) => {
        const m = this.cmls.get(col);
        if (!m) return;
        m.position.set(base.x, BY + i * SY, base.z);
        // Tangential facing along clockwise track; finish lanes continue past the gate.
        m.rotation.set(0, facingFor(col, rawKey), 0);
        m.scale.setScalar(CAMEL_SCALE);
        const sh = m.getObjectByName('CamelContactShadow');
        if (sh) sh.visible = i === 0;
        m.visible = true;
      });
    }

    this.clearDyn(this.tilDyn, this.tilG);
    this.tilePositions.clear();
    for (const p of state.players) {
      if (p.tile.location.kind === 'board') {
        const pos = sP(p.tile.location.position, TR + 0.05);
        const geo = new B(1.12, 0.11, 1.12);
        const tex = makeSpectatorTileTexture(p.tile.side, p.name || p.id);
        const mat = new T.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.55, map: tex });
        this.tilDyn.push(geo, tex, mat);
        const tile = new T.Mesh(geo, mat);
        tile.position.set(pos.x, BY + 0.06, pos.z);
        tile.rotation.y = -sA(p.tile.location.position);
        tile.castShadow = true;
        tile.receiveShadow = true;
        tile.userData = {
          kind: 'tile',
          tileId: `tile-${p.id}`,
          pos: p.tile.location.position,
          space: p.tile.location.position,
        };
        this.tilePositions.set(`tile-${p.id}`, { pos: p.tile.location.position, side: p.tile.side });
        this.tilG.add(tile);
      }
    }

    // Position floating golden crown over the #1 leading racing camel
    let leaderPos = -999;
    let leaderCol: CamelColor | null = null;
    let leaderLayer = 0;
    for (const [k, stack] of Object.entries(state.stacks)) {
      const rawSp = Number(k);
      if (!Number.isFinite(rawSp) || !stack.length) continue;
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        const col = stack[i];
        if (!crz(col)) {
          if (rawSp > leaderPos) {
            leaderPos = rawSp;
            leaderCol = col;
            leaderLayer = i;
          }
          break;
        }
      }
    }
    if (leaderCol) {
      const lp = rawSpacePos(Math.trunc(leaderPos));
      this.crownBaseY = BY + leaderLayer * SY + 1.32;
      this.crown.position.set(lp.x, this.crownBaseY, lp.z);
      this.crown.visible = true;
    } else {
      this.crown.visible = false;
    }

    this.clearDyn(this.dieDyn, this.dieG);
    state.revealed.forEach((d, i) => {
      const colKey: CamelColor = d.kind === 'GREY' ? (d.greyColor ?? 'BLACK') : (d.color ?? 'RED');
      const tex = makeDieFaceTexture(CH[colKey], d.pips);
      const mat = new T.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.44, map: tex });
      this.dieDyn.push(tex, mat);
      const die = new T.Mesh(this.fxTrayDieGeo, mat);
      const slot = TRAY_SLOTS[Math.min(DICE_TRAY_SLOTS - 1, i)]!;
      die.position.set(slot.x, TRAY_DECK_Y + 0.24, slot.z);
      die.rotation.y = slot.theta + i * 0.25;
      die.castShadow = true;
      die.receiveShadow = true;
      this.dieG.add(die);
    });
    this.preRevealedCount = state.revealed.length;
    this.trayGlow.visible = state.revealed.length === DICE_TRAY_SLOTS - 1;
  }

  public setHighlightedSpaces(spaces: number[], side: Side | null, threatScores?: Map<number, number>): void {
    const s = new Set(spaces);
    this.highlightActive = s.size > 0;
    const primary = side === 'CHEER' ? '#2EF2B8' : side === 'BOO' ? '#FF4D5E' : '#FFE055';
    const accent = side === 'CHEER' ? '#FFE055' : side === 'BOO' ? '#FFE055' : '#FFF6C8';
    for (const [sp, rig] of this.rngs) {
      rig.group.visible = s.has(sp);
      rig.threat = threatScores?.get(sp) ?? 0;
      const hot = rig.threat > 0;
      (rig.disc.material as T.MeshBasicMaterial).color.set(hot ? '#FFCA45' : primary);
      (rig.outerRing.material as T.MeshBasicMaterial).color.set(primary);
      (rig.innerRing.material as T.MeshBasicMaterial).color.set(hot ? '#FFD84A' : accent);
      (rig.beacon.material as T.MeshBasicMaterial).color.set(hot ? '#FFD24D' : primary);
      const chevMat = rig.chevron.material as T.MeshStandardMaterial;
      chevMat.color.set(hot ? '#FFF08A' : accent);
      chevMat.emissive.set(hot ? '#FFA826' : primary);
    }
  }

  public setPyramidPrompt(active: boolean): void {
    this.pOn = active;
    this.pRng.visible = active;
  }

  /**
   * Cosmetic prop toss (V4-M3). Deliberately outside the sim: it never touches
   * game state, never consumes RNG from the sim cursor, and always self-disposes.
   */
  public throwProp(target: CamelColor, kind: PropKind): void {
    const cam = this.cmls.get(target);
    const dest = cam
      ? new V3(cam.position.x, cam.position.y + 0.9, cam.position.z)
      : new V3(0, 1.6, 0);
    const start = new V3(0, 3.4, 7.2);
    const color = kind === 'tomato' ? '#D8402F' : kind === 'coin' ? '#F2C14E' : '#FF7A4C';
    const geo = kind === 'coin' ? this.fxCoinGeo : this.fxDustGeo;
    const mat = new T.MeshStandardMaterial({
      color, roughness: kind === 'coin' ? 0.28 : 0.62, metalness: kind === 'coin' ? 0.75 : 0.05,
    });
    const ms = new T.Mesh(geo, mat);
    ms.position.copy(start);
    if (kind === 'tomato') ms.scale.setScalar(1.25);
    this.fxG.add(ms);
    this.throws += 1;
    void this.anim(430, (t) => {
      ms.position.set(
        lerp(start.x, dest.x, t),
        lerp(start.y, dest.y, t) + sin(t * PI) * 2.1,
        lerp(start.z, dest.z, t),
      );
      ms.rotation.set(t * 9, t * 4, t * 6);
    }).then(() => {
      this.fxG.remove(ms);
      this.disposeFxMaterial(ms);
      this.burst(dest, color, kind === 'coin' ? 8 : 6, kind === 'coin');
      this.op.audio?.playStackLand();
    });
  }

  private burst(o: T.Vector3, color: string, n: number, coin = false): void {
    const geo = coin ? this.fxCoinGeo : this.fxDustGeo;
    const baseMat = new T.MeshStandardMaterial({ color, roughness: coin ? 0.24 : 0.85, metalness: coin ? 0.82 : 0.05 });
    for (let i = 0; i < n; i += 1) {
      const ms = new T.Mesh(geo, baseMat.clone());
      ms.position.copy(o);
      this.fxG.add(ms);
      const a = random() * PI * 2;
      const v = (coin ? 2.2 : 1.4) + random() * 1.4;
      this.fxs.push({ m: ms, v: new V3(cos(a) * v, (coin ? 5.0 : 2.2) + random() * 2, sin(a) * v), t: 0, mx: coin ? 0.95 : 0.55, sp: (random() - 0.5) * 12 });
    }
    baseMat.dispose();
  }

  private anim(ms: number, fn: (t: number) => void): Promise<void> {
    return new Promise((ok) => {
      const t0 = performance.now();
      const go = (): void => {
        if (this.dead) { ok(); return; }
        const t = min(1, (performance.now() - t0) / max(16, ms));
        fn(t);
        if (t < 1) requestAnimationFrame(go);
        else ok();
      };
      requestAnimationFrame(go);
    });
  }

  private async runTileTriggeredFx(spPos: T.Vector3, isCheer: boolean, sp: number, epoch: number): Promise<void> {
    const ringMat = new T.MeshBasicMaterial({
      color: isCheer ? '#2EF2B8' : '#FF5648',
      transparent: true,
      opacity: 0.9,
      side: T.DoubleSide,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    const ring = new T.Mesh(this.fxTileRingGeo, ringMat);
    ring.position.set(spPos.x, spPos.y + 0.10, spPos.z);
    ring.rotation.x = -PI / 2;
    this.fxG.add(ring);

    const totalHold = Math.max(700, Math.round(1100 / sp));
    const fadeOut = Math.min(180, Math.round(totalHold * 0.22));
    const pulseDur = Math.max(240, totalHold - fadeOut);
    this.rig.nudgeToward(spPos.x, spPos.z, 0.35);
    try {
      await this.anim(pulseDur, (t) => {
        const pulse = 0.88 + easeOutCubic(min(1, t * 3)) * 0.34 + sin(t * PI * 6) * 0.05 * (1 - t);
        ring.scale.set(pulse, pulse, 1);
        const wave = 0.5 + 0.5 * sin(t * PI * 7);
        ringMat.opacity = 0.50 + wave * 0.40;
      });
      if (this.dead || this.fxEpoch !== epoch) return;
      this.rig.releaseTemporaryNudge();
      await this.anim(fadeOut, (t) => {
        const e = easeInOutQuad(t);
        ring.scale.set(1.22 - e * 0.42, 1.22 - e * 0.42, 1);
        ringMat.opacity = (1 - e) * 0.75;
      });
    } finally {
      if (this.fxEpoch === epoch) {
        this.rig.releaseTemporaryNudge();
      }
      this.fxG.remove(ring);
      ringMat.dispose();
    }
  }

  /** v6.2: world-space floating +1/+2/+3 numbers above the moving camel (pooled sprites, no per-hit allocations). */
  private floatNumber(label: string, tone: 'pos' | 'neg' | 'crazy', x: number, y: number, z: number): void {
    const key = `${tone}:${label}`;
    let obj = this.floatPool.get(key);
    if (!obj) {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 128;
      const ctx = cv.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, 256, 128);
        ctx.font = '900 86px "Noto Sans Thai", "Arial Black", Impact, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(30, 14, 4, 0.55)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        ctx.strokeStyle = '#3A1C06';
        ctx.lineWidth = 18;
        ctx.strokeText(label, 128, 66);
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        const grad = ctx.createLinearGradient(0, 20, 0, 108);
        if (tone === 'neg') {
          grad.addColorStop(0, '#FFD0B8'); grad.addColorStop(0.5, '#FF7B5C'); grad.addColorStop(1, '#C92A22');
        } else if (tone === 'crazy') {
          grad.addColorStop(0, '#F3D4FF'); grad.addColorStop(0.5, '#BD7BFF'); grad.addColorStop(1, '#6C2AB8');
        } else {
          grad.addColorStop(0, '#FFFBD6'); grad.addColorStop(0.5, '#FFD84A'); grad.addColorStop(1, '#F09A1A');
        }
        ctx.fillStyle = grad;
        ctx.fillText(label, 128, 66);
      }
      const tex = new T.CanvasTexture(cv);
      tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = 4;
      const mat = new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
      const sprite = new T.Sprite(mat);
      sprite.renderOrder = 30;
      sprite.visible = false;
      this.sc.add(sprite);
      obj = { sprite, mat, tex };
      this.floatPool.set(key, obj);
    }
    for (let i = this.activeFloats.length - 1; i >= 0; i -= 1) {
      if (this.activeFloats[i]!.key === key) this.activeFloats.splice(i, 1);
    }
    obj.sprite.visible = true;
    obj.mat.opacity = 1;
    obj.sprite.position.set(x, y, z);
    obj.sprite.scale.set(1.5, 0.75, 1);
    this.activeFloats.push({ key, t: 0, dur: 0.95, baseX: x, baseY: y, baseZ: z });
  }

  private hideAllFloats(): void {
    this.activeFloats.length = 0;
    for (const obj of this.floatPool.values()) obj.sprite.visible = false;
  }

  private findLandingForMove(
    events: GameEvent[],
    index: number,
    ev: CamelMoveEvent,
    paired: Map<number, StackLandedEvent>,
  ): StackLandedEvent | null {
    const direct = paired.get(index);
    if (direct) return direct;
    // Lookahead fallback for logs where STACK_LANDED trails its CAMEL_MOVED.
    for (let j = index + 1; j < events.length; j += 1) {
      const next = events[j];
      if (!next) continue;
      if (next.kind === 'CAMEL_MOVED') break;
      if (next.kind === 'STACK_LANDED' && next.space === ev.to) return next;
    }
    return null;
  }

  public async playEvents(events: GameEvent[], finalState: GameState, speedMultiplier = 1): Promise<void> {
    const sp = max(0.25, speedMultiplier);
    const epoch = this.fxEpoch;
    const pairedLandings = new Map<number, StackLandedEvent>();
    let lastLanding: StackLandedEvent | null = null;
    for (let i = 0; i < events.length; i += 1) {
      const item = events[i];
      if (!item) continue;
      if (item.kind === 'STACK_LANDED') lastLanding = item;
      else if (item.kind === 'CAMEL_MOVED') {
        if (lastLanding) pairedLandings.set(i, lastLanding);
        lastLanding = null;
      }
    }
    const effects: Promise<void>[] = [];
    let slotCursor = this.preRevealedCount;

    try {
      for (let eventIndex = 0; eventIndex < events.length; eventIndex += 1) {
        const ev = events[eventIndex]!;
        if (this.dead) break;
        if (ev.kind === 'STACK_LANDED') {
          // Pairings are resolved per CAMEL_MOVED (including UNDER landings).
          continue;
        } else if (ev.kind === 'DIE_RELEASED') {
          this.op.audio?.playPyramidShake();
          this.op.audio?.playDieRattle();
          const colKey: CamelColor = ev.die === 'GREY' ? (ev.greyColor ?? 'BLACK') : ev.die;
          const isGrey = ev.die === 'GREY';

          // Phase 1: pyramid tilt-lift & shake with golden sand puffs around the base.
          let puffs = 0;
          await this.anim(320 / sp, (t) => {
            const tiltEnv = sin(t * PI);
            this.pyrG.rotation.x = -0.14 * tiltEnv;
            this.pyrG.rotation.z = sin(t * PI * 12) * 0.085 * (1 - t * 0.35);
            this.pyrG.position.y = 0.16 + tiltEnv * 0.11 + abs(sin(t * PI * 8)) * 0.055 * (1 - t);
            const bucket = Math.floor(t * 6);
            if (bucket > puffs) {
              puffs = bucket;
              const a = random() * PI * 2;
              this.burst(new V3(cos(a) * 1.45, BY + 0.12, sin(a) * 1.45), '#E9C583', 4);
            }
          });
          this.pyrG.rotation.set(0, 0, 0);
          this.pyrG.position.y = 0.16;

          // Phase 2: die launches out of the pyramid and bounces into its curved tray bay.
          const dieMat = new T.MeshStandardMaterial({
            map: makeDieFaceTexture(CH[colKey], ev.pips), roughness: 0.34, metalness: 0.08, transparent: true, opacity: 1,
          });
          const die = new T.Mesh(this.fxDieGeo, dieMat);
          const slotIdx = Math.min(DICE_TRAY_SLOTS - 1, slotCursor);
          const slot = TRAY_SLOTS[slotIdx]!;
          const finalRotY = slot.theta + slotIdx * 0.25;
          const startPos = new V3(0, 1.15, 0.42);
          const peakPos = new V3(slot.x * 0.45, 2.70, 1.55);
          const landPos = new V3(slot.x, TRAY_DECK_Y + 0.24, slot.z);
          die.position.copy(startPos);
          die.rotation.set(0.25, 0.4, 0.1);
          this.fxG.add(die);

          let ring: T.Mesh | null = null;
          let ringMat: T.MeshBasicMaterial | null = null;
          try {
            let bounced = false;
            await this.anim(360 / sp, (t) => {
              if (t < 0.45) {
                const u = clamp(t / 0.45, 0, 1);
                const e = easeOutCubic(u);
                die.position.set(lerp(startPos.x, peakPos.x, e), lerp(startPos.y, peakPos.y, e), lerp(startPos.z, peakPos.z, e));
                die.rotation.set(lerp(0.25, 0.9, e), lerp(0.4, 1.3, e), lerp(0.1, 0.5, e));
              } else {
                const u = clamp((t - 0.45) / 0.55, 0, 1);
                const eb = easeOutBounce(u);
                die.position.set(lerp(peakPos.x, landPos.x, u), lerp(peakPos.y, landPos.y, eb), lerp(peakPos.z, landPos.z, u));
                die.rotation.set(0.9 + 4.2 * u * u, 1.3 + 3.1 * u * u, 0.5 + 2.0 * u * u);
                if (!bounced && u >= 0.36) {
                  bounced = true;
                  this.op.audio?.playDieBounce();
                }
              }
            });
            if (!bounced) this.op.audio?.playDieBounce();
            this.op.audio?.playDieLand();
            die.position.copy(landPos);
            die.rotation.set(0, finalRotY, 0);
            die.scale.setScalar(1);

            // Phase 3: upright reveal hold at 1.0, then smoothly settle to 0.46/0.64 onto tray bay.
            ringMat = new T.MeshBasicMaterial({
              color: '#FFE06A', transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending,
            });
            ring = new T.Mesh(this.fxDieRingGeo, ringMat);
            ring.position.set(slot.x, TRAY_DECK_Y + 0.11, slot.z);
            ring.rotation.x = -PI / 2;
            this.fxG.add(ring);
            this.op.audio?.playDiePop();
            this.op.onDieReveal?.(colKey, ev.pips, isGrey);
            slotCursor += 1;
            this.trayGlow.visible = slotCursor === DICE_TRAY_SLOTS - 1;
            if (isGrey) {
              const cut = this.op.onCutIn?.({
                kind: 'crazy',
                title: 'อูฐบ้าป่วนสนาม!',
                subtitle: `ลูกเต๋าสีเทาพลิกเกม! อูฐถอยหลัง ${ev.pips} ช่อง`,
                accent: '#8B4BC0',
              });
              if (cut && typeof cut.catch === 'function') void cut.catch(() => {});
              this.op.audio?.playCrazyTwist();
            }
            const ringRef = ring;
            const ringMatRef = ringMat;
            await this.anim(340 / sp, (t) => {
              die.scale.setScalar(1 + sin(t * PI) * 0.10);
              die.position.y = landPos.y + sin(t * PI) * 0.06;
              const rs = 0.8 + easeOutCubic(t) * 0.75;
              ringRef.scale.set(rs, rs, 1);
              ringMatRef.opacity = 0.35 + sin(t * PI) * 0.55;
            });
            const settleScale = TRAY_DIE_SIZE / FX_DIE_SIZE;
            die.position.copy(landPos);
            die.scale.setScalar(1);
            await this.anim(160 / sp, (t) => {
              const e = easeInOutQuad(t);
              die.scale.setScalar(lerp(1, settleScale, e));
              die.position.copy(landPos);
              const rs = 1.55 + e * 0.25;
              ringRef.scale.set(rs, rs, 1);
              ringMatRef.opacity = (1 - e) * 0.7;
            });
            // Place persistent tray die BEFORE removing temporary FX die for zero vanish/pop.
            if (!this.dead && this.fxEpoch === epoch) {
              const trayTex = makeDieFaceTexture(CH[colKey], ev.pips);
              const trayMat = new T.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.44, map: trayTex });
              this.dieDyn.push(trayTex, trayMat);
              const trayDie = new T.Mesh(this.fxTrayDieGeo, trayMat);
              trayDie.position.copy(landPos);
              trayDie.rotation.y = finalRotY;
              trayDie.castShadow = true;
              trayDie.receiveShadow = true;
              this.dieG.add(trayDie);
            }
          } finally {
            this.fxG.remove(die);
            this.disposeFxMaterial(die);
            if (ring) this.fxG.remove(ring);
            if (ringMat) ringMat.dispose();
          }
        } else if (ev.kind === 'CAMEL_MOVED') {
          const srcStack = this.preStacks.get(ev.from) ?? [];
          const liftIdx = srcStack.indexOf(ev.mover);
          let unit: CamelColor[] = liftIdx >= 0 ? srcStack.slice(liftIdx) : [ev.mover, ...ev.carried];
          let sourceRest: CamelColor[] = liftIdx >= 0 ? srcStack.slice(0, liftIdx) : [];
          if (!unit.includes(ev.mover) || ev.carried.some((c) => !unit.includes(c))) {
            unit = [ev.mover, ...ev.carried];
            sourceRest = srcStack.filter((c) => !unit.includes(c));
          }
          const preDestAll = this.preStacks.get(ev.to) ?? [];
          const preDest = preDestAll.filter((c) => !unit.includes(c));
          const landing = this.findLandingForMove(events, eventIndex, ev, pairedLandings);
          const landHere = landing && landing.space === ev.to && unit.every((c) => landing.stack.includes(c))
            ? landing
            : null;
          const destFinal: CamelColor[] = landHere ? [...landHere.stack] : [...preDest, ...unit];

          const movingEntries: CamelMoveRig[] = [];
          for (const color of unit) {
            const mesh = this.cmls.get(color);
            if (!mesh) continue;
            movingEntries.push({
              color,
              mesh,
              startX: mesh.position.x,
              startY: mesh.position.y,
              startZ: mesh.position.z,
              startRotY: mesh.rotation.y,
              prevY: mesh.position.y,
              prevRotY: mesh.rotation.y,
            });
          }
          const destShifts: CamelDestShift[] = [];
          for (const color of preDest) {
            const mesh = this.cmls.get(color);
            if (!mesh) continue;
            const finalLayer = Math.max(0, destFinal.indexOf(color));
            destShifts.push({ mesh, startY: mesh.position.y, targetY: BY + finalLayer * SY });
          }

          const rawSteps = computeHopSpaces(ev.from, ev.to, ev.dir);
          let steps = rawSteps.slice();
          if (ev.to < 1 && !steps.includes(ev.to)) steps = [...steps, ev.to];
          if (steps.length === 0 && ev.to !== ev.from) steps = [ev.to];
          const hops = steps.length > 0 ? steps : [ev.to];
          const unitStartLayer = Math.max(0, liftIdx);
          const unitStartBaseY = BY + unitStartLayer * SY;
          const unitDestLayer = Math.max(0, destFinal.indexOf(unit[0] ?? ev.mover));
          const destBaseY = BY + unitDestLayer * SY;
          let originX = movingEntries[0]?.startX ?? rawSpacePos(ev.from).x;
          let originZ = movingEntries[0]?.startZ ?? rawSpacePos(ev.from).z;
          let prevHopEndBase = unitStartBaseY;

          for (const color of unit) this.movingCamels.add(color);
          try {
            for (let hopIdx = 0; hopIdx < hops.length; hopIdx += 1) {
              const nextSp = hops[hopIdx]!;
              const isFinal = hopIdx === hops.length - 1;
              const targetPos = rawSpacePos(nextSp);
              const hopStartBase = prevHopEndBase;
              const hopEndBase = isFinal
                ? destBaseY
                : lerp(unitStartBaseY, destBaseY, (hopIdx + 1) / hops.length);
              const localStack = isFinal ? [] : (this.preStacks.get(nextSp) ?? []).filter((c) => !unit.includes(c));
              const arcLift = 1.45 + localStack.length * SY * 0.9;

              // Gently follow moving camels when auto-follow is enabled.
              this.rig.nudgeToward(targetPos.x, targetPos.z, 0.28);

              // Photo-finish slow-mo when crossing past space 16 on the final hop.
              const isPhotoFinish = ev.to > 16 && isFinal;
              const hopDur = isPhotoFinish ? (260 / sp) / 0.55 : (260 / sp);
              if (isPhotoFinish) {
                this.env.triggerCrowdCheer(1.0);
              }

              await this.anim(hopDur, (t) => {
                const ease = easeInOutQuad(t);
                const arc = sin(t * PI) * arcLift;
                const x = lerp(originX, targetPos.x, ease);
                const z = lerp(originZ, targetPos.z, ease);
                const baseY = lerp(hopStartBase, hopEndBase, ease);
                const lean = sin(t * PI) * 0.16 * (ev.dir === 1 ? 1 : -1);
                const waddle = sin(t * PI * 2) * 0.055;
                const squash = t > 0.8 ? 1 - sin(((t - 0.8) / 0.2) * PI) * 0.16 : 1;
                movingEntries.forEach((entry, j) => {
                  entry.mesh.position.set(x, baseY + j * SY + arc, z);
                  entry.mesh.rotation.set(lean, lerpAngle(entry.prevRotY, facingFor(entry.color, nextSp), ease), waddle);
                  entry.mesh.scale.set(CAMEL_SCALE / Math.sqrt(squash), CAMEL_SCALE * squash, CAMEL_SCALE / Math.sqrt(squash));
                });
                if (isFinal) {
                  for (const shift of destShifts) {
                    shift.mesh.position.y = lerp(shift.startY, shift.targetY, ease);
                  }
                }
              });
              movingEntries.forEach((entry, j) => {
                const landingY = isFinal ? BY + Math.max(0, destFinal.indexOf(entry.color)) * SY : hopEndBase + j * SY;
                const faceTo = facingFor(entry.color, isFinal ? ev.to : nextSp);
                entry.mesh.position.set(targetPos.x, landingY, targetPos.z);
                entry.mesh.rotation.set(0, faceTo, 0);
                entry.mesh.scale.setScalar(CAMEL_SCALE);
                entry.prevY = landingY;
                entry.prevRotY = faceTo;
              });
              if (isFinal) {
                for (const shift of destShifts) {
                  shift.mesh.position.y = shift.targetY;
                  shift.mesh.rotation.set(0, shift.mesh.rotation.y, 0);
                }
                if (unit.length >= 3) {
                  this.rig.addShake(0.22, 0.18);
                }
                this.burst(new V3(targetPos.x, BY + 0.14, targetPos.z), '#E8C58E', 14);
                this.op.audio?.playStackLand(destFinal.length);
              } else {
                this.burst(new V3(targetPos.x, BY + 0.14, targetPos.z), '#E8C58E', 7);
                this.op.audio?.playCamelStep(hopIdx);
              }
              originX = targetPos.x;
              originZ = targetPos.z;
              prevHopEndBase = hopEndBase;
            }
          } finally {
            for (const color of unit) this.movingCamels.delete(color);
          }

          if (sourceRest.length > 0) this.preStacks.set(ev.from, [...sourceRest]);
          else this.preStacks.delete(ev.from);
          if (destFinal.length > 0) this.preStacks.set(ev.to, [...destFinal]);
          else this.preStacks.delete(ev.to);
          // v6.2 (image 9): floating 3D number above the camel's head instead of a popup capsule.
          const movedSpaces = hops.length * ev.dir;
          if (movedSpaces !== 0) {
            const destPos = rawSpacePos(Math.trunc(ev.to));
            const headY = BY + Math.max(0, destFinal.length - 1) * SY + 1.75;
            const tone: 'pos' | 'neg' | 'crazy' = movedSpaces > 0 ? 'pos' : (crz(ev.mover) ? 'crazy' : 'neg');
            const label = `${movedSpaces > 0 ? '+' : ''}${movedSpaces}`;
            this.floatNumber(label, tone, destPos.x, headY, destPos.z);
          }
          this.op.onCamelMoved?.(ev);
        } else if (ev.kind === 'TILE_TRIGGERED') {
          const tileInfo = this.tilePositions.get(ev.tile);
          let triggerSpace = tileInfo?.pos;
          if (triggerSpace === undefined) {
            const lead = ev.shifted[0];
            if (lead) {
              for (const [space, stack] of this.preStacks) {
                if (stack.includes(lead)) { triggerSpace = space; break; }
              }
            }
          }
          const spPos = sP(clampSpace(triggerSpace ?? 1));
          const isCheer = ev.side === 'CHEER';
          const cut = this.op.onCutIn?.(isCheer
            ? { kind: 'cheer', title: 'เชียร์สุดกำลัง!', subtitle: 'อูฐทะยานต่อ +1 ช่อง', accent: '#1E9E6A' }
            : { kind: 'boo', title: 'โห่ดังลั่น!', subtitle: 'อูฐถอยหลัง -1 ช่อง', accent: '#D64B3C' });
          if (cut && typeof cut.catch === 'function') void cut.catch(() => {});
          this.op.onTileTriggered?.(ev.side, ev.owner);
          if (isCheer) {
            this.op.audio?.playTileCheer();
            const c = new V3(spPos.x, spPos.y + 0.85, spPos.z);
            this.burst(c, '#2FE7A8', 18);
            this.burst(c, '#FFE15A', 10);
          } else {
            this.op.audio?.playTileBoo();
            const c = new V3(spPos.x, spPos.y + 0.85, spPos.z);
            this.burst(c, '#E85342', 16);
            this.burst(new V3(c.x, c.y + 0.2, c.z), '#5A4B45', 10);
          }
          // Cut-in, camera nudge, glow ring and the following camel jump all share
          // the same window instead of blocking the queue with a separate 1.1s hold.
          effects.push(this.runTileTriggeredFx(spPos, isCheer, sp, epoch));
        } else if (ev.kind === 'TILE_PLACED' || ev.kind === 'TILE_MOVED') {
          const targetPos = ev.kind === 'TILE_PLACED' ? ev.pos : ev.to;
          const side = ev.side;
          if (ev.kind === 'TILE_MOVED') {
            for (const child of this.tilG.children) {
              const data = child.userData as { tileId?: string };
              if (data.tileId === ev.tile) child.visible = false;
            }
          }
          const ownerId = ev.tile.startsWith('tile-') ? ev.tile.slice(5) : ev.tile;
          const owner = finalState.players.find((p) => p.id === ownerId);
          const ownerName = owner?.name || ownerId || 'ผู้เล่น';
          const basePos = sP(clampSpace(targetPos), TR + 0.05);
          const targetY = BY + 0.06;
          const geo = new B(1.12, 0.11, 1.12);
          const tex = makeSpectatorTileTexture(side, ownerName);
          const mat = new T.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.55, map: tex });
          const tileMesh = new T.Mesh(geo, mat);
          tileMesh.castShadow = true;
          tileMesh.receiveShadow = true;
          const baseRotY = -sA(clampSpace(targetPos));
          tileMesh.position.set(basePos.x, targetY + 3.4, basePos.z);
          tileMesh.rotation.set(0.25, baseRotY + 0.5, -0.18);
          this.fxG.add(tileMesh);
          await this.anim(260 / sp, (t) => {
            const e = easeOutBounce(t);
            tileMesh.position.set(basePos.x, lerp(targetY + 3.4, targetY, e), basePos.z);
            tileMesh.rotation.set(0.25 * (1 - e), baseRotY + 0.5 * (1 - e), -0.18 * (1 - e));
          });
          tileMesh.position.set(basePos.x, targetY, basePos.z);
          tileMesh.rotation.set(0, baseRotY, 0);
          this.burst(new V3(basePos.x, targetY + 0.1, basePos.z), '#E8C58E', 8);
          this.op.audio?.playTilePlace(side);
          this.tilePositions.set(ev.tile, { pos: targetPos, side });
          this.fxG.remove(tileMesh);
          this.disposeMesh(tileMesh);
        } else if (ev.kind === 'PAYOUT' && ev.delta > 0) {
          this.op.audio?.playCoinBurst(ev.delta);
          this.burst(new V3(0, 2.35, 0.4), '#FFD152', min(18, max(8, ev.delta * 2)), true);
          this.burst(new V3(0, 1.85, 1.35), '#FFE88A', min(10, max(4, Math.ceil(ev.delta))), true);
          await this.anim(240 / sp, () => {});
        } else if (ev.kind === 'LEG_ENDED') {
          // The leg summary modal already carries the leg-end art; no duplicate cut-in.
          this.op.audio?.playLegFanfare();
          this.env.triggerCrowdCheer(1.0);
        } else if (ev.kind === 'RACE_FINISHED') {
          this.op.audio?.playVictoryFanfare();
          this.env.triggerCrowdCheer(1.0);
          const bursts: ReadonlyArray<[number, string]> = [
            [16, '#FFD152'], [1, '#FF6B57'], [9, '#45D6A2'], [8, '#59A8FF'], [5, '#BE7BFF'],
          ];
          for (const [space, color] of bursts) {
            const p = sP(space);
            this.burst(new V3(p.x, 1.75, p.z), color, 14);
          }
          this.burst(new V3(0, 2.55, 3.2), '#FFF0A6', 16);
          await this.anim(420 / sp, () => {});
        }
      }
      if (effects.length > 0) await Promise.all(effects.map((p) => p.catch(() => {})));
    } finally {
      if (this.fxEpoch === epoch) {
        this.rig.releaseTemporaryNudge();
      }
    }
    if (!this.dead) this.syncState(finalState);
  }

  private resize(): void {
    const w = max(1, this.el.clientWidth);
    const h = max(1, this.el.clientHeight);
    this.ren.setSize(w, h, false);
    const vp = this.rig.configureViewport(w, h);
    this.cam.aspect = w / h;
    this.cam.fov = vp.fov;
    this.cam.setViewOffset(w, h, 0, Math.round(vp.viewOffsetY), w, h);
    this.cam.updateProjectionMatrix();
  }

  private isVisibleInScene(obj: T.Object3D): boolean {
    let cur: T.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  private clearHover(): void {
    this.hoverRing.visible = false;
    if (!this.dragging) {
      this.ren.domElement.style.cursor = 'grab';
    }
    if (this.currentHover !== null) {
      this.currentHover = null;
      this.op.onHoverChange?.(null);
    }
  }

  private pickInteractiveTarget(clientX: number, clientY: number): SceneHoverTarget | null {
    const r = this.ren.domElement.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    this.ray.setFromCamera(
      new T.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1),
      this.cam,
    );
    for (const h of this.ray.intersectObjects(this.sc.children, true)) {
      if (!this.isVisibleInScene(h.object)) continue;
      const u = h.object.userData as {
        kind?: string;
        space?: number;
        pos?: number;
        tileId?: string;
        color?: CamelColor;
      };
      if (u.kind === 'pyramid') return { kind: 'pyramid' };
      if (u.kind === 'camel' && u.color) return { kind: 'camel', color: u.color };
      if (u.kind === 'tile' && typeof (u.space ?? u.pos) === 'number' && u.tileId) {
        return { kind: 'tile', space: (u.space ?? u.pos) as number, tileId: u.tileId };
      }
      if (u.kind === 'space' && typeof u.space === 'number') {
        return { kind: 'space', space: u.space };
      }
    }
    return null;
  }

  private updateHoverFromClientPoint(clientX: number, clientY: number): void {
    const target = this.pickInteractiveTarget(clientX, clientY);
    if (!target) {
      this.clearHover();
      return;
    }
    if (target.kind === 'pyramid') {
      this.hoverRing.position.set(0, 0.25, 0);
      this.hoverRingBaseScale = 2.85;
      this.hoverRingMat.color.set('#FFD84A');
      this.hoverRing.visible = true;
    } else if (target.kind === 'camel') {
      const mesh = this.cmls.get(target.color);
      if (mesh && mesh.visible) {
        this.hoverRing.position.set(mesh.position.x, BY + 0.08, mesh.position.z);
        this.hoverRingBaseScale = 1.04;
        this.hoverRingMat.color.set(target.color === 'BLACK' ? '#FFE47A' : CH[target.color]);
        this.hoverRing.visible = true;
      } else {
        this.hoverRing.visible = false;
      }
    } else if (target.kind === 'tile') {
      const pos = sP(clampSpace(target.space), TR + 0.05);
      this.hoverRing.position.set(pos.x, BY + 0.13, pos.z);
      this.hoverRingBaseScale = 1.08;
      this.hoverRingMat.color.set('#FFE680');
      this.hoverRing.visible = true;
    } else {
      const pos = sP(clampSpace(target.space));
      this.hoverRing.position.set(pos.x, BY + 0.08, pos.z);
      this.hoverRingBaseScale = 1.06;
      this.hoverRingMat.color.set('#FFF0A0');
      this.hoverRing.visible = true;
    }
    this.hoverRing.scale.set(this.hoverRingBaseScale, this.hoverRingBaseScale, 1);
    this.ren.domElement.style.cursor = 'pointer';
    if (!sameHoverTarget(this.currentHover, target)) {
      this.currentHover = target;
      this.op.onHoverChange?.(target);
    }
  }

  private bindInput(): void {
    const d = this.ren.domElement;
    d.style.touchAction = 'none';
    d.style.cursor = 'grab';
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o);
      this.dp.push({ dispose: () => t.removeEventListener(k, f as EventListener, o) });
    };
    const isTextInputFocused = (): boolean => {
      const ae = document.activeElement as HTMLElement | null;
      if (!ae) return false;
      const tag = ae.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ae.isContentEditable;
    };
    const HELD_KEYS = new Set([
      'KeyW', 'KeyS', 'KeyA', 'KeyD',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'KeyQ', 'KeyE',
    ]);

    on(d, 'contextmenu', (e) => {
      e.preventDefault();
    });

    on(d, 'pointerdown', (e) => {
      this.pts.set(e.pointerId, [e.clientX, e.clientY]);
      this.rig.setUserControlling(true);
      if (this.pts.size === 1) {
        this.dragging = true;
        this.moved = false;
        this.wasMultiTouch = false;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.dragMode = (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) ? 'pan' : 'orbit';
        if (e.button === 1) e.preventDefault();
      } else if (this.pts.size >= 2) {
        this.wasMultiTouch = true;
        this.moved = true;
        this.clearHover();
        const [a, b] = [...this.pts.values()];
        if (a && b) {
          this.prevPinch = hypot(a[0] - b[0], a[1] - b[1]);
          this.prevMidX = (a[0] + b[0]) * 0.5;
          this.prevMidY = (a[1] + b[1]) * 0.5;
        }
      }
    });

    on(window, 'pointermove', (e) => {
      if (!this.pts.has(e.pointerId)) {
        if (!this.dragging && this.pts.size === 0 && e.pointerType !== 'touch') {
          if (e.target !== d) {
            this.clearHover();
            return;
          }
          const now = performance.now();
          if (now - this.lastHoverMs >= 32) {
            this.lastHoverMs = now;
            this.updateHoverFromClientPoint(e.clientX, e.clientY);
          }
        }
        return;
      }
      this.pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.pts.size >= 2) {
        this.wasMultiTouch = true;
        this.moved = true;
        const [a, b] = [...this.pts.values()];
        if (a && b) {
          const dist = hypot(a[0] - b[0], a[1] - b[1]);
          const midX = (a[0] + b[0]) * 0.5;
          const midY = (a[1] + b[1]) * 0.5;
          if (this.prevPinch > 0 && dist > 1) {
            this.rig.zoomByFactor(this.prevPinch / max(1, dist));
          }
          const midDx = midX - this.prevMidX;
          const midDy = midY - this.prevMidY;
          if (midDx !== 0 || midDy !== 0) {
            this.rig.panByScreenDelta(midDx, midDy, max(1, this.el.clientHeight));
          }
          this.prevPinch = dist;
          this.prevMidX = midX;
          this.prevMidY = midY;
        }
        return;
      }
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      if (!this.moved) {
        // Only treat it as a real drag after >8px from the pointerdown point;
        // smaller finger jitter stays a tap so pyramid taps never fire mid-drag.
        if (hypot(dx, dy) > 8) {
          this.moved = true;
          this.clearHover();
          d.style.cursor = 'grabbing';
        } else {
          return;
        }
      }
      if (this.dragMode === 'pan') {
        this.rig.panByScreenDelta(dx, dy, max(1, this.el.clientHeight));
      } else {
        this.rig.orbitBy(dx, dy);
      }
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });

    const up = (e: PointerEvent) => {
      if (!this.pts.has(e.pointerId)) return;
      const isTap =
        e.type === 'pointerup' &&
        this.dragging &&
        !this.moved &&
        !this.wasMultiTouch &&
        this.pts.size === 1 &&
        (e.button === 0 || e.pointerType === 'touch');
      this.pts.delete(e.pointerId);
      if (this.pts.size === 1) {
        const remaining = [...this.pts.values()][0];
        if (remaining) {
          this.lastX = remaining[0];
          this.lastY = remaining[1];
        }
      } else if (this.pts.size === 0) {
        this.dragging = false;
        this.wasMultiTouch = false;
        this.rig.setUserControlling(false);
        d.style.cursor = this.currentHover ? 'pointer' : 'grab';
      }
      if (!isTap) return;

      const now = performance.now();
      const isDouble = (now - this.lastTapTime) < 300 && hypot(e.clientX - this.lastTapX, e.clientY - this.lastTapY) < 22;
      if (isDouble) {
        this.lastTapTime = 0;
      } else {
        this.lastTapTime = now;
        this.lastTapX = e.clientX;
        this.lastTapY = e.clientY;
      }

      const target = this.pickInteractiveTarget(e.clientX, e.clientY);
      if (!target) return;
      if (target.kind === 'pyramid') {
        this.op.onPyramidTap?.();
      } else if (target.kind === 'camel') {
        if (isDouble) {
          this.focusOnCamel(target.color);
          return;
        }
        this.op.onCamelTap?.(target.color);
      } else if (target.kind === 'tile') {
        if (isDouble) {
          this.focusOnSpace(target.space);
          return;
        }
        this.op.onSpaceTap?.(target.space);
        if (!this.highlightActive) {
          this.op.onSpaceInspect?.(target.space);
        }
      } else if (target.kind === 'space') {
        if (isDouble) {
          this.focusOnSpace(target.space);
          return;
        }
        this.op.onSpaceTap?.(target.space);
        if (!this.highlightActive) {
          this.op.onSpaceInspect?.(target.space);
        }
      }
    };
    on(window, 'pointerup', up);
    on(window, 'pointercancel', up);
    on(d, 'pointerleave', () => {
      this.clearHover();
    });
    on(d, 'wheel', (e) => {
      e.preventDefault();
      this.rig.zoomByWheel(e.deltaY);
    }, { passive: false });

    on(window, 'keydown', (e) => {
      if (isTextInputFocused() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (HELD_KEYS.has(e.code)) {
        this.keys.add(e.code);
        if (e.code.startsWith('Arrow')) e.preventDefault();
        return;
      }
      if (e.repeat) return;
      if (e.code === 'KeyR') this.resetCamera();
      else if (e.code === 'Digit1') this.setCameraPreset('overview');
      else if (e.code === 'Digit2') this.setCameraPreset('topdown');
      else if (e.code === 'Digit3') this.setCameraPreset('cinematic');
    });
    on(window, 'keyup', (e) => {
      this.keys.delete(e.code);
    });
    on(window, 'blur', () => {
      this.keys.clear();
    });
  }

  private loop = (): void => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = min(0.05, this.clk.getDelta());
    const t = this.clk.elapsedTime;

    if (this.keys.size > 0) {
      const panSpeed = 12 * dt;
      const rotSpeed = 1.65 * dt;
      let right = 0;
      let forward = 0;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
      if (right !== 0 || forward !== 0) {
        const len = hypot(right, forward);
        this.rig.panRelative((right / len) * panSpeed, (forward / len) * panSpeed);
      }
      if (this.keys.has('KeyQ')) this.rig.orbitBy(-rotSpeed / 0.0065, 0);
      if (this.keys.has('KeyE')) this.rig.orbitBy(rotSpeed / 0.0065, 0);
    }

    const pose = this.rig.step(dt);
    this.cam.position.set(pose.camX, pose.camY, pose.camZ);
    this.cam.lookAt(pose.lookX, pose.lookY, pose.lookZ);

    this.env.update(t, dt);

    if (this.palmFronds.length > 0) {
      for (const frond of this.palmFronds) {
        frond.obj.rotation.z = frond.baseZ + sin(t * 1.55 + frond.phase) * 0.048;
        frond.obj.rotation.x = frond.baseX + cos(t * 1.15 + frond.phase * 0.8) * 0.024;
      }
    } else {
      this.plms.forEach((p, i) => { p.rotation.z = sin(t * 1.3 + i) * 0.045; });
    }

    COLS.forEach((col, idx) => {
      const m = this.cmls.get(col);
      if (!m || !m.visible || this.movingCamels.has(col)) return;
      const breath = 1 + sin(t * 2.2 + idx * 1.1) * 0.018;
      m.scale.set(CAMEL_SCALE, CAMEL_SCALE * breath, CAMEL_SCALE);
      if (crz(col)) {
        const tiltEnv = max(0, sin(t * 1.35 + idx * 2.1) - 0.55) / 0.45;
        m.rotation.z = sin(t * 6.5 + idx) * 0.085 * tiltEnv;
      } else {
        m.rotation.z = 0;
      }
    });

    if (this.crown.visible) {
      this.crown.position.y = this.crownBaseY + sin(t * 3.2) * 0.14;
      this.crown.rotation.y = t * 1.4;
    }
    if (this.pOn) {
      const s = 1 + sin(t * 4.5) * 0.055;
      this.pRng.scale.set(s, s, 1);
      (this.pRng.material as T.MeshBasicMaterial).opacity = 0.55 + sin(t * 4.5) * 0.3;
    }
    if (this.hoverRing.visible) {
      const hp = 0.5 + 0.5 * sin(t * 6.0);
      const hs = this.hoverRingBaseScale * (1 + hp * 0.07);
      this.hoverRing.scale.set(hs, hs, 1);
      this.hoverRingMat.opacity = 0.56 + hp * 0.30;
    }
    for (const rig of this.rngs.values()) {
      if (!rig.group.visible) continue;
      const pulse = sin(t * 5.2 + rig.phase);
      const hot = rig.threat > 0;
      const threatBoost = hot ? min(1, rig.threat) : 0;
      const sc = 1 + pulse * (hot ? 0.095 : 0.075);
      rig.outerRing.scale.set(sc, sc, 1);
      (rig.disc.material as T.MeshBasicMaterial).opacity = (hot ? 0.24 + threatBoost * 0.10 : 0.19) + pulse * 0.08;
      (rig.outerRing.material as T.MeshBasicMaterial).opacity = (hot ? 0.70 : 0.60) + pulse * 0.13;
      if (hot) {
        const innerPulse = 0.5 + 0.5 * sin(t * 7.2 + rig.phase);
        const innerSc = 1 + (0.08 + threatBoost * 0.14) * innerPulse;
        rig.innerRing.scale.set(innerSc, innerSc, 1);
        (rig.innerRing.material as T.MeshBasicMaterial).opacity = 0.62 + threatBoost * 0.24 + innerPulse * 0.14;
      } else {
        rig.innerRing.scale.set(1, 1, 1);
        (rig.innerRing.material as T.MeshBasicMaterial).opacity = 0.52 - pulse * 0.10;
      }
      (rig.beacon.material as T.MeshBasicMaterial).opacity = (hot ? 0.085 + threatBoost * 0.04 : 0.055) + pulse * 0.03;
      // v6.2 / v7.2: static downward-pointing 3D arrow (▼) bouncing over each legal tile space.
      const bounce = abs(sin(t * (hot ? 6.2 : 4.8) + rig.phase));
      rig.chevron.position.y = 1.10 + bounce * (hot ? 0.54 : 0.44);
      rig.chevron.rotation.set(PI, 0, 0);
      rig.chevron.scale.setScalar((hot ? 1.10 : 1) + bounce * 0.08);
      (rig.chevron.material as T.MeshStandardMaterial).emissiveIntensity = (hot ? 1.25 : 0.95) + bounce * 0.55;
      rig.chevron.visible = true;
    }
    if (this.trayGlow.visible) {
      const tp = 0.5 + 0.5 * sin(t * 5.4);
      const ts = 1.04 + tp * 0.24;
      this.trayGlow.scale.set(ts, ts, 1);
      this.trayGlowMat.opacity = 0.55 + tp * 0.42;
    }
    const dp = this.dust.geometry.attributes.position as T.BufferAttribute;
    for (let i = 0; i < dp.count; i += 1) {
      const x = dp.getX(i) + dt * 0.26;
      dp.setX(i, x > 12 ? -12 : x);
    }
    dp.needsUpdate = true;

    for (let i = this.fxs.length - 1; i >= 0; i -= 1) {
      const f = this.fxs[i];
      f.t += dt;
      if (f.v) {
        f.v.y -= 9.8 * dt;
        f.m.position.addScaledVector(f.v, dt);
        f.m.rotation.y += (f.sp ?? 0) * dt;
        f.m.scale.setScalar(max(0.01, 1 - f.t / f.mx));
      } else {
        (f.m.material as T.MeshBasicMaterial).opacity = max(0, 0.78 * (1 - f.t / f.mx));
      }
      if (f.t >= f.mx) {
        this.fxG.remove(f.m);
        this.disposeFxMaterial(f.m);
        this.fxs.splice(i, 1);
      }
    }
    for (let i = this.activeFloats.length - 1; i >= 0; i -= 1) {
      const f = this.activeFloats[i]!;
      f.t += dt;
      const u = min(1, f.t / f.dur);
      const e = easeOutCubic(u);
      const obj = this.floatPool.get(f.key);
      if (obj) {
        obj.sprite.position.set(f.baseX + sin(u * PI) * 0.16, f.baseY + e * 1.35, f.baseZ);
        const pop = 0.62 + 0.38 * easeOutCubic(min(1, u * 5));
        obj.sprite.scale.set(1.5 * pop, 0.75 * pop, 1);
        obj.mat.opacity = u < 0.62 ? 1 : max(0, 1 - (u - 0.62) / 0.38);
      }
      if (u >= 1) {
        if (obj) obj.sprite.visible = false;
        this.activeFloats.splice(i, 1);
      }
    }
    this.ren.render(this.sc, this.cam);
    if (this.warmFx) {
      this.sc.remove(this.warmFx);
      this.warmFx = null;
      this.warmFxMat?.dispose();
      this.warmFxMat = null;
    }
  };

  public reset(): void {
    this.fxEpoch += 1;
    this.clearDyn(this.tilDyn, this.tilG);
    this.clearDyn(this.dieDyn, this.dieG);
    for (const f of this.fxs) this.disposeFxMaterial(f.m);
    this.fxs.length = 0;
    this.fxG.clear();
    this.preStacks.clear();
    this.tilePositions.clear();
    this.movingCamels.clear();
    this.preRevealedCount = 0;
    this.trayGlow.visible = false;
    this.hideAllFloats();
    this.clearHover();
    this.pyrG.rotation.set(0, 0, 0);
    this.pyrG.position.y = 0.16;
    this.rig.releaseTemporaryNudge();
    this.rig.setUserControlling(false);
    this.env.setTensionProgress(0);
    this.dragging = false;
    this.moved = false;
    this.wasMultiTouch = false;
    this.pts.clear();
    this.keys.clear();
    this.setHighlightedSpaces([], null);
    this.setPyramidPrompt(false);
  }

  public debugInfo(): Record<string, number | boolean> {
    const cam = this.rig.snapshot();
    return {
      ready: Boolean(this.pRng),
      objects: this.sc.children.length,
      geometries: this.ren.info.memory.geometries,
      textures: this.ren.info.memory.textures,
      calls: this.ren.info.render.calls,
      tiles: this.tilG.children.length,
      dice: this.dieG.children.length,
      fx: this.fxs.length,
      throwCount: this.throws,
      camYaw: cam.yaw,
      camPitch: cam.pitch,
      camDist: cam.distance,
      camFocusX: cam.focusX,
      camFocusZ: cam.focusZ,
      camAutoFollow: cam.autoFollow,
    };
  }

  public dispose(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.env.dispose();
    this.clearDyn(this.tilDyn, this.tilG);
    this.clearDyn(this.dieDyn, this.dieG);
    for (const d of this.dp) d.dispose();
    this.fxDieGeo.dispose();
    this.fxTrayDieGeo.dispose();
    this.fxDustGeo.dispose();
    this.fxCoinGeo.dispose();
    this.fxDieRingGeo.dispose();
    this.fxTileRingGeo.dispose();
    this.fxTrayRingGeo.dispose();
    this.fxHoverRingGeo.dispose();
    for (const obj of this.floatPool.values()) {
      this.sc.remove(obj.sprite);
      obj.mat.dispose();
      obj.tex.dispose();
    }
    this.floatPool.clear();
    this.ren.dispose();
    this.ren.domElement.remove();
  }
}
