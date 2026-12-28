import * as THREE from 'three';
import { makeContactShadowTexture, makeOasisWaterTexture, makeWaterNormalTexture } from './textures.js';

interface Disposable {
  dispose: () => void;
}

interface SpectatorEntry {
  x: number;
  baseY: number;
  z: number;
  rotY: number;
  scale: number;
  phase: number;
  cheerPhase: number;
  cheerAmp: number;
}

interface PennantEntry {
  x: number;
  y: number;
  z: number;
  rotY: number;
  tiltZ: number;
  scale: number;
  phase: number;
}

const { PI, sin, cos, atan2, hypot, abs, min, max } = Math;
const { clamp, lerp } = THREE.MathUtils;

const DEG = PI / 180;
const FINISH_ANGLE = PI * 0.62 - PI / 16; // Matches oasisScene.ts sA(1) - PI/16 (~100.35 deg)

// Matches oasisScene.ts TENT_SLOTS exact angular & radial placement
const BAZAAR_TENTS: ReadonlyArray<{ deg: number; r: number }> = [
  { deg: -140, r: 9.0 },
  { deg: -116, r: 9.3 },
  { deg: -44, r: 9.1 },
  { deg: -22, r: 9.3 },
  { deg: 12, r: 9.1 },
  { deg: 34, r: 9.3 },
  { deg: 142, r: 9.0 },
  { deg: 162, r: 9.3 },
];

// Matches oasisScene.ts wooden bridges at 42, 165, 290 deg
const BRIDGE_DEGS: ReadonlyArray<number> = [42, 165, 290];

// Matches oasisScene.ts river channel paths
const NORTH_RIVER_PTS: ReadonlyArray<[number, number]> = [
  [0, -5.2],
  [-0.9, -9.5],
  [1.2, -14.5],
  [-1.1, -21.0],
  [0.7, -28.0],
  [-0.4, -38.0],
];

const SOUTH_RIVER_PTS: ReadonlyArray<[number, number]> = [
  [3.8, 3.8],
  [6.4, 6.8],
  [8.8, 11.8],
  [12.8, 22.0],
];

const PENNANT_PALETTE = ['#F4BE37', '#D84A32', '#2AB4AD', '#8E3B96', '#FBF0D2', '#2B9866'] as const;
const ROBE_PALETTE = [
  '#C93B2B', '#E8A825', '#258F7E', '#2A63A6',
  '#7D3B96', '#D66B27', '#2D8A4E', '#B8395C', '#EFE2C6',
] as const;
const HEAD_PALETTE = ['#F6E6C6', '#E8C496', '#FFF3D9', '#D6A46E', '#F0C76B', '#C95A3A'] as const;
const SKIN_PALETTE = ['#E8B994', '#D8A078', '#C68860', '#F0C8A4', '#B77852'] as const;
const GRANDSTAND_SLOTS: ReadonlyArray<{ deg: number; r: number }> = [
  { deg: -66, r: 10.6 },
  { deg: 92, r: 10.6 },
  { deg: 120, r: 10.7 },
  { deg: 190, r: 10.6 },
];

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Matches oasisScene.ts sculpted dune heightfield so perimeter props sit firmly on sand. */
function sampleSandGroundY(x: number, z: number): number {
  const r = hypot(x, z);
  const duneMask = r > 8.8 ? min(1, (r - 8.8) / 10.5) : 0;
  const horizonBoost = z < -10 ? min(1.8, (-10 - z) / 14) : 0;
  const crest =
    sin(x * 0.19 + z * 0.13) * 1.65 +
    cos(z * 0.21 - x * 0.12) * 1.25 +
    sin((x - z) * 0.09) * 0.9;
  let y = 0.05 + duneMask * (crest + 0.95 + horizonBoost);
  const inMoat = r > 3.7 && r < 5.75;
  const dNorth = z < -5.0 ? abs(x - sin(z * 0.24) * 1.25) : 99;
  const dSouth = z > 4.6 && x > 3.0 ? abs(x - 4.8 - (z - 4.8) * 0.54) : 99;
  const dChan = min(dNorth, dSouth);
  if (inMoat) {
    y = -0.44;
  } else if (dChan < 3.4) {
    const t = clamp((dChan - 1.25) / 2.15, 0, 1);
    const sm = t * t * (3 - 2 * t);
    y = lerp(-0.42, y, sm);
  }
  return y;
}

function isNearRiverChannel(x: number, z: number): boolean {
  const dNorth = z < -5.0 ? abs(x - sin(z * 0.24) * 1.25) : 99;
  const dSouth = z > 4.2 && x > 2.8 ? abs(x - 4.8 - (z - 4.8) * 0.54) : 99;
  return min(dNorth, dSouth) < 2.25;
}

function makeSkyGradientTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    // Top of sphere (zenith) -> sunlit peach-cream -> desert horizon -> sand floor
    grad.addColorStop(0.0, '#74B4D8');
    grad.addColorStop(0.22, '#9AC8DD');
    grad.addColorStop(0.39, '#DFCFAF');
    grad.addColorStop(0.47, '#F5D7A4');
    grad.addColorStop(0.53, '#E9C082');
    grad.addColorStop(0.64, '#DFB477');
    grad.addColorStop(1.0, '#C99558');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeSunHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 250, 232, 0.95)');
    grad.addColorStop(0.18, 'rgba(255, 236, 184, 0.72)');
    grad.addColorStop(0.46, 'rgba(255, 206, 134, 0.28)');
    grad.addColorStop(0.78, 'rgba(255, 186, 112, 0.08)');
    grad.addColorStop(1.0, 'rgba(255, 180, 102, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-resolution annular oasis moat ribbon with smooth shoreline foam vertex-color fade.
 * Normals face straight +Y for crisp normalMap specular glints.
 */
function buildMoatRibbonGeometry(innerR: number, outerR: number, radialSegments = 96): THREE.BufferGeometry {
  // Cross-section fractions from inner bank to outer bank with RGBA foam/depth profile
  const profile: ReadonlyArray<{ frac: number; r: number; g: number; b: number; a: number }> = [
    { frac: 0.0, r: 0.98, g: 1.0, b: 0.99, a: 0.0 },
    { frac: 0.11, r: 0.96, g: 1.0, b: 0.99, a: 0.88 },
    { frac: 0.26, r: 0.64, g: 0.96, b: 0.95, a: 0.96 },
    { frac: 0.5, r: 0.42, g: 0.89, b: 0.9, a: 0.98 },
    { frac: 0.74, r: 0.64, g: 0.96, b: 0.95, a: 0.96 },
    { frac: 0.89, r: 0.96, g: 1.0, b: 0.99, a: 0.88 },
    { frac: 1.0, r: 0.98, g: 1.0, b: 0.99, a: 0.0 },
  ];

  const cols = profile.length;
  const rows = radialSegments + 1;
  const positions = new Float32Array(rows * cols * 3);
  const normals = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const colors = new Float32Array(rows * cols * 4);
  const indices: number[] = [];

  for (let i = 0; i <= radialSegments; i += 1) {
    const uFrac = i / radialSegments;
    const theta = uFrac * PI * 2;
    const ct = cos(theta);
    const st = sin(theta);

    for (let j = 0; j < cols; j += 1) {
      const p = profile[j]!;
      const rad = lerp(innerR, outerR, p.frac);
      const idx = i * cols + j;

      positions[idx * 3] = ct * rad;
      positions[idx * 3 + 1] = 0;
      positions[idx * 3 + 2] = st * rad;

      normals[idx * 3] = 0;
      normals[idx * 3 + 1] = 1;
      normals[idx * 3 + 2] = 0;

      // Repeat seamlessly 6 times around the circular moat
      uvs[idx * 2] = uFrac * 6.0;
      uvs[idx * 2 + 1] = p.frac * 1.4;

      colors[idx * 4] = p.r;
      colors[idx * 4 + 1] = p.g;
      colors[idx * 4 + 2] = p.b;
      colors[idx * 4 + 3] = p.a;
    }
  }

  // CCW winding when viewed from +Y (T x Rad = +Y)
  for (let i = 0; i < radialSegments; i += 1) {
    for (let j = 0; j < cols - 1; j += 1) {
      const v00 = i * cols + j;
      const v10 = (i + 1) * cols + j;
      const v01 = i * cols + (j + 1);
      const v11 = (i + 1) * cols + (j + 1);
      indices.push(v00, v10, v01, v10, v11, v01);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  geo.setIndex(indices);
  return geo;
}

/**
 * High-resolution flat curved river ribbon along a CatmullRomCurve3 (96 segments)
 * with smooth shoreline foam and soft outer alpha fade into desert banks.
 */
function buildRiverRibbonGeometry(
  points: ReadonlyArray<[number, number]>,
  halfWidth: number,
  segments = 96,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.5,
  );
  const totalLen = curve.getLength();

  const profile: ReadonlyArray<{ across: number; r: number; g: number; b: number; a: number }> = [
    { across: -1.0, r: 0.98, g: 1.0, b: 0.99, a: 0.0 },
    { across: -0.78, r: 0.95, g: 1.0, b: 0.99, a: 0.86 },
    { across: -0.5, r: 0.62, g: 0.95, b: 0.95, a: 0.96 },
    { across: 0.0, r: 0.42, g: 0.88, b: 0.9, a: 0.98 },
    { across: 0.5, r: 0.62, g: 0.95, b: 0.95, a: 0.96 },
    { across: 0.78, r: 0.95, g: 1.0, b: 0.99, a: 0.86 },
    { across: 1.0, r: 0.98, g: 1.0, b: 0.99, a: 0.0 },
  ];

  const cols = profile.length;
  const rows = segments + 1;
  const positions = new Float32Array(rows * cols * 3);
  const normals = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const colors = new Float32Array(rows * cols * 4);
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();

  for (let i = 0; i <= segments; i += 1) {
    const s = i / segments;
    curve.getPointAt(s, pt);
    curve.getTangentAt(s, tan);
    const len2d = hypot(tan.x, tan.z) || 1;
    const tx = tan.x / len2d;
    const tz = tan.z / len2d;
    // Right perpendicular vector so R x T = +Y
    const rx = -tz;
    const rz = tx;

    // Gentle organic width modulation + far-horizon end fade
    const widthScale = 1.0 + sin(s * PI * 3.0) * 0.08;
    const endFade = s > 0.9 ? clamp((1.0 - s) / 0.1, 0, 1) : 1.0;

    for (let j = 0; j < cols; j += 1) {
      const p = profile[j]!;
      const offset = p.across * halfWidth * widthScale;
      const idx = i * cols + j;

      positions[idx * 3] = pt.x + rx * offset;
      positions[idx * 3 + 1] = 0;
      positions[idx * 3 + 2] = pt.z + rz * offset;

      normals[idx * 3] = 0;
      normals[idx * 3 + 1] = 1;
      normals[idx * 3 + 2] = 0;

      uvs[idx * 2] = (s * totalLen) / 5.5;
      uvs[idx * 2 + 1] = (p.across * 0.5 + 0.5) * 1.15;

      colors[idx * 4] = p.r;
      colors[idx * 4 + 1] = p.g;
      colors[idx * 4 + 2] = p.b;
      colors[idx * 4 + 3] = p.a * endFade;
    }
  }

  // CCW winding from +Y: R x T = +Y -> (v00, v01, v10), (v01, v11, v10)
  for (let i = 0; i < segments; i += 1) {
    for (let j = 0; j < cols - 1; j += 1) {
      const v00 = i * cols + j;
      const v10 = (i + 1) * cols + j;
      const v01 = i * cols + (j + 1);
      const v11 = (i + 1) * cols + (j + 1);
      indices.push(v00, v01, v10, v01, v11, v10);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  geo.setIndex(indices);
  return geo;
}

function buildPennantFlagGeometry(): THREE.BufferGeometry {
  // Inverted triangle hanging from y=0 down to y=-0.28
  const geo = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    -0.11, 0.0, 0.0,
    0.11, 0.0, 0.0,
    0.0, -0.28, 0.0,
  ]);
  const normals = new Float32Array([
    0, 0, 1,
    0, 0, 1,
    0, 0, 1,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex([0, 2, 1]);
  return geo;
}

export class OasisEnvironment {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly sun: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;

  private readonly root = new THREE.Group();
  private readonly disposables: Disposable[] = [];

  private envRT: THREE.WebGLRenderTarget | null = null;
  private ownsSceneEnv = false;
  private built = false;
  private disposed = false;

  // Animated water references
  private waterMap: THREE.CanvasTexture | null = null;
  private waterNormal: THREE.CanvasTexture | null = null;
  private waterMat: THREE.MeshStandardMaterial | null = null;

  // Golden hour lighting & glow references
  private skyMat: THREE.MeshBasicMaterial | null = null;
  private sunHaloMat: THREE.MeshBasicMaterial | null = null;
  private lanternGlobeMat: THREE.MeshStandardMaterial | null = null;
  private lanternAuraMat: THREE.MeshBasicMaterial | null = null;
  private tensionProgress = 0;

  // Base & golden hour color endpoints
  private readonly sunDayColor = new THREE.Color('#FFF0D4');
  private readonly sunGoldenColor = new THREE.Color('#FFB96E');
  private readonly hemiDayColor = new THREE.Color('#FFF5E0');
  private readonly hemiGoldenColor = new THREE.Color('#FFD9A0');
  private readonly hemiGroundDayColor = new THREE.Color('#C98E55');
  private readonly hemiGroundGoldenColor = new THREE.Color('#B56B3D');
  private readonly fogDayColor = new THREE.Color('#E8C38C');
  private readonly fogGoldenColor = new THREE.Color('#DE9E64');
  private readonly skyDayTint = new THREE.Color('#FFFFFF');
  private readonly skyGoldenTint = new THREE.Color('#FFDBB2');
  private readonly haloDayColor = new THREE.Color('#FFF3D1');
  private readonly haloGoldenColor = new THREE.Color('#FFAD5C');

  // Instanced spectator crowd (GLB 5-part or procedural 2-part fallback)
  private crowdBodies: THREE.InstancedMesh | null = null;
  private crowdHeads: THREE.InstancedMesh | null = null;
  private crowdEyes: THREE.InstancedMesh | null = null;
  private crowdTurbans: THREE.InstancedMesh | null = null;
  private crowdArms: THREE.InstancedMesh | null = null;
  private crowdIsGlb = false;
  private readonly crowdGroup = new THREE.Group();
  private readonly grandstandGroup = new THREE.Group();
  private readonly spectators: SpectatorEntry[] = [];
  private cheerRemaining = 0;
  private cheerDuration = 2.5;
  private cheerIntensity = 1.0;

  // Instanced festive pennants (1 draw call total for all flags)
  private pennantFlags: THREE.InstancedMesh | null = null;
  private readonly pennants: PennantEntry[] = [];

  // Reusable transform scratch objects (zero per-frame allocations)
  private readonly dummy = new THREE.Object3D();
  private readonly pennantDummy = (() => {
    const o = new THREE.Object3D();
    o.rotation.order = 'YXZ';
    return o;
  })();

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    sun: THREE.DirectionalLight,
    hemi: THREE.HemisphereLight,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.sun = sun;
    this.hemi = hemi;
    this.root.name = 'oasis-environment';
    this.root.add(this.grandstandGroup, this.crowdGroup);
  }

  private track<T extends Disposable>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private animTickAcc = 0;

  public build(options: { enableIbl?: boolean } = {}): void {
    if (this.disposed) return;
    if (this.built) {
      this.cleanupVisuals();
    }
    this.built = true;
    this.scene.add(this.root);

    if (options.enableIbl !== false) {
      this.buildEnvironmentMap();
    }
    this.buildSkyAndHorizon();
    this.buildUpgradedWater();
    this.buildBazaarPennants();
    this.buildOasisLanterns();
    this.buildSpectatorCrowd();
    this.setTensionProgress(this.tensionProgress);
  }

  private buildEnvironmentMap(): void {
    const tempDisposables: Disposable[] = [];
    const envScene = new THREE.Scene();

    const envSkyTex = makeSkyGradientTexture();
    tempDisposables.push(envSkyTex);

    const envDomeGeo = new THREE.SphereGeometry(20, 24, 16);
    const envDomeMat = new THREE.MeshBasicMaterial({ map: envSkyTex, side: THREE.BackSide });
    tempDisposables.push(envDomeGeo, envDomeMat);
    envScene.add(new THREE.Mesh(envDomeGeo, envDomeMat));

    // Bright golden sun disc aligned with scene directional sun
    const sunDir = this.sun.position.lengthSq() > 0.001
      ? this.sun.position.clone().normalize()
      : new THREE.Vector3(14, 23, 12).normalize();

    const sunDiscGeo = new THREE.SphereGeometry(2.4, 16, 12);
    const sunDiscMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 3.4, 2.1) });
    tempDisposables.push(sunDiscGeo, sunDiscMat);
    const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
    sunDisc.position.copy(sunDir).multiplyScalar(14.5);
    envScene.add(sunDisc);

    const sunGlowGeo = new THREE.SphereGeometry(4.4, 16, 12);
    const sunGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 1.45, 0.9),
      transparent: true,
      opacity: 0.45,
    });
    tempDisposables.push(sunGlowGeo, sunGlowMat);
    const sunGlow = new THREE.Mesh(sunGlowGeo, sunGlowMat);
    sunGlow.position.copy(sunDir).multiplyScalar(15.2);
    envScene.add(sunGlow);

    // Turquoise oasis floor bounce + warm desert sand bounce
    const oasisBounceGeo = new THREE.CircleGeometry(6.8, 24);
    const oasisBounceMat = new THREE.MeshBasicMaterial({ color: '#38D9D0', side: THREE.DoubleSide });
    tempDisposables.push(oasisBounceGeo, oasisBounceMat);
    const oasisBounce = new THREE.Mesh(oasisBounceGeo, oasisBounceMat);
    oasisBounce.rotation.x = -PI / 2;
    oasisBounce.position.y = -6.2;
    envScene.add(oasisBounce);

    const sandBounceGeo = new THREE.RingGeometry(6.8, 19.2, 24);
    const sandBounceMat = new THREE.MeshBasicMaterial({ color: '#E8BC76', side: THREE.DoubleSide });
    tempDisposables.push(sandBounceGeo, sandBounceMat);
    const sandBounce = new THREE.Mesh(sandBounceGeo, sandBounceMat);
    sandBounce.rotation.x = -PI / 2;
    sandBounce.position.y = -6.25;
    envScene.add(sandBounce);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    try {
      this.envRT = pmrem.fromScene(envScene, 0.03);
      this.scene.environment = this.envRT.texture;
      this.ownsSceneEnv = true;
    } finally {
      pmrem.dispose();
      for (const item of tempDisposables) item.dispose();
    }
  }

  private buildSkyAndHorizon(): void {
    // 1. Large procedural gradient sky dome (radius 85, BackSide, fog: false)
    const skyTex = this.track(makeSkyGradientTexture());
    const skyGeo = this.track(new THREE.SphereGeometry(85, 36, 24));
    this.skyMat = this.track(
      new THREE.MeshBasicMaterial({
        map: skyTex,
        color: '#FFFFFF',
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    const skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    skyDome.renderOrder = -20;
    skyDome.frustumCulled = false;
    this.root.add(skyDome);

    // 2. Subtle glowing sun halo billboard aligned with directional sun
    const sunDir = this.sun.position.lengthSq() > 0.001
      ? this.sun.position.clone().normalize()
      : new THREE.Vector3(14, 23, 12).normalize();
    const haloTex = this.track(makeSunHaloTexture());
    const haloGeo = this.track(new THREE.PlaneGeometry(28, 28));
    this.sunHaloMat = this.track(
      new THREE.MeshBasicMaterial({
        map: haloTex,
        color: '#FFF3D1',
        transparent: true,
        opacity: 0.72,
        fog: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const sunHalo = new THREE.Mesh(haloGeo, this.sunHaloMat);
    sunHalo.position.copy(sunDir).multiplyScalar(79);
    sunHalo.lookAt(0, 0, 0);
    sunHalo.renderOrder = -19;
    this.root.add(sunHalo);

    // 3. Ring of 6 distant low-poly horizon pyramids & desert mesas (radius 42..56)
    const pyramidMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#DCAC70',
        roughness: 0.96,
        metalness: 0.0,
        flatShading: true,
      }),
    );
    const mesaMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#D29B61',
        roughness: 0.97,
        metalness: 0.0,
        flatShading: true,
      }),
    );

    const landmarks: ReadonlyArray<{
      kind: 'pyramid' | 'mesa';
      deg: number;
      r: number;
      radius: number;
      height: number;
      rotY: number;
    }> = [
      { kind: 'pyramid', deg: -116, r: 48, radius: 9.2, height: 12.2, rotY: 0.42 },
      { kind: 'pyramid', deg: -98, r: 54, radius: 5.8, height: 7.4, rotY: 0.88 },
      { kind: 'mesa', deg: -34, r: 46, radius: 8.6, height: 5.4, rotY: 0.2 },
      { kind: 'pyramid', deg: 38, r: 51, radius: 7.8, height: 10.2, rotY: 0.55 },
      { kind: 'mesa', deg: 128, r: 44, radius: 9.4, height: 5.0, rotY: 1.1 },
      { kind: 'pyramid', deg: 196, r: 55, radius: 8.4, height: 9.6, rotY: 0.3 },
    ];

    for (const lm of landmarks) {
      const a = lm.deg * DEG;
      const x = cos(a) * lm.r;
      const z = sin(a) * lm.r;
      const geo = lm.kind === 'pyramid'
        ? this.track(new THREE.ConeGeometry(lm.radius, lm.height, 4))
        : this.track(new THREE.CylinderGeometry(lm.radius * 0.52, lm.radius, lm.height, 6));
      const mesh = new THREE.Mesh(geo, lm.kind === 'pyramid' ? pyramidMat : mesaMat);
      // Base sinks safely below outer dune skirt so silhouettes never float
      mesh.position.set(x, lm.height * 0.5 - 1.6, z);
      mesh.rotation.y = lm.rotY;
      if (lm.kind === 'mesa') {
        mesh.scale.set(1.32, 1.0, 0.88);
      }
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.root.add(mesh);
    }
  }

  private buildUpgradedWater(): void {
    this.waterMap = this.track(makeOasisWaterTexture());
    this.waterMap.repeat.set(3, 3);

    this.waterNormal = this.track(makeWaterNormalTexture());
    this.waterNormal.repeat.set(5, 5);

    this.waterMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#6CF0E8',
        map: this.waterMap,
        normalMap: this.waterNormal,
        normalScale: new THREE.Vector2(0.46, 0.46),
        roughness: 0.16,
        metalness: 0.22,
        envMapIntensity: 1.35,
        vertexColors: true,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      }),
    );

    // High-resolution circular oasis moat ribbon
    const moatGeo = this.track(buildMoatRibbonGeometry(3.72, 5.82, 96));
    const moatMesh = new THREE.Mesh(moatGeo, this.waterMat);
    moatMesh.position.y = -0.11;
    moatMesh.receiveShadow = true;
    moatMesh.renderOrder = 2;
    this.root.add(moatMesh);

    // Smooth 96-segment curved river ribbons (north & south-east)
    const northRiverGeo = this.track(buildRiverRibbonGeometry(NORTH_RIVER_PTS, 1.36, 96));
    const northRiver = new THREE.Mesh(northRiverGeo, this.waterMat);
    northRiver.position.y = -0.114;
    northRiver.receiveShadow = true;
    northRiver.renderOrder = 1;
    this.root.add(northRiver);

    const southRiverGeo = this.track(buildRiverRibbonGeometry(SOUTH_RIVER_PTS, 1.32, 96));
    const southRiver = new THREE.Mesh(southRiverGeo, this.waterMat);
    southRiver.position.y = -0.114;
    southRiver.receiveShadow = true;
    southRiver.renderOrder = 1;
    this.root.add(southRiver);
  }

  private buildBazaarPennants(): void {
    // Festive arching pennant strings connecting nearby bazaar tents
    const spans: ReadonlyArray<{ aIdx: number; bIdx: number; sag: number; count: number }> = [
      { aIdx: 0, bIdx: 1, sag: 0.42, count: 9 },   // -140 -> -116
      { aIdx: 2, bIdx: 3, sag: 0.42, count: 9 },   // -44 -> -22
      { aIdx: 3, bIdx: 4, sag: 0.56, count: 12 },  // -22 -> 12
      { aIdx: 4, bIdx: 5, sag: 0.42, count: 9 },   // 12 -> 34
      { aIdx: 6, bIdx: 7, sag: 0.42, count: 9 },   // 142 -> 162
      { aIdx: 7, bIdx: 0, sag: 0.58, count: 12 },  // 162 -> -140 (220)
    ];

    const ropeMat = this.track(new THREE.MeshStandardMaterial({ color: '#8A6228', roughness: 0.72 }));
    this.pennants.length = 0;

    const pt = new THREE.Vector3();
    const tan = new THREE.Vector3();

    for (const span of spans) {
      const ta = BAZAAR_TENTS[span.aIdx]!;
      const tb = BAZAAR_TENTS[span.bIdx]!;
      const angA = ta.deg * DEG;
      const angB = tb.deg * DEG;

      // Anchor slightly inward toward tent awning roof eaves
      const rA = ta.r - 0.12;
      const rB = tb.r - 0.12;
      const p0 = new THREE.Vector3(cos(angA) * rA, sampleSandGroundY(cos(angA) * rA, sin(angA) * rA) + 2.38, sin(angA) * rA);
      const p2 = new THREE.Vector3(cos(angB) * rB, sampleSandGroundY(cos(angB) * rB, sin(angB) * rB) + 2.38, sin(angB) * rB);

      // Midpoint pushed slightly outward onto the perimeter arc with natural catenary sag
      const midAngle = atan2(sin(angA) + sin(angB), cos(angA) + cos(angB));
      const midR = (rA + rB) * 0.5 + 0.14;
      const p1 = new THREE.Vector3(
        cos(midAngle) * midR,
        (p0.y + p2.y) * 0.5 - span.sag,
        sin(midAngle) * midR,
      );

      const curve = new THREE.CatmullRomCurve3([p0, p1, p2]);
      const ropeGeo = this.track(new THREE.TubeGeometry(curve, 16, 0.014, 4, false));
      const ropeMesh = new THREE.Mesh(ropeGeo, ropeMat);
      ropeMesh.castShadow = false;
      ropeMesh.receiveShadow = false;
      this.root.add(ropeMesh);

      for (let i = 1; i <= span.count; i += 1) {
        const u = i / (span.count + 1);
        curve.getPointAt(u, pt);
        curve.getTangentAt(u, tan);
        const rotY = atan2(-tan.z, tan.x);
        this.pennants.push({
          x: pt.x,
          y: pt.y,
          z: pt.z,
          rotY,
          tiltZ: 0.08,
          scale: 0.92 + (i % 3) * 0.08,
          phase: span.aIdx * 1.3 + i * 0.65,
        });
      }
    }

    const flagGeo = this.track(buildPennantFlagGeometry());
    const flagMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        roughness: 0.65,
        metalness: 0.05,
        side: THREE.DoubleSide,
      }),
    );

    const flags = new THREE.InstancedMesh(flagGeo, flagMat, this.pennants.length);
    flags.castShadow = false;
    flags.receiveShadow = false;
    const color = new THREE.Color();

    for (let i = 0; i < this.pennants.length; i += 1) {
      const f = this.pennants[i]!;
      this.pennantDummy.position.set(f.x, f.y, f.z);
      this.pennantDummy.rotation.set(f.tiltZ, f.rotY, 0);
      this.pennantDummy.scale.setScalar(f.scale);
      this.pennantDummy.updateMatrix();
      flags.setMatrixAt(i, this.pennantDummy.matrix);
      color.set(PENNANT_PALETTE[i % PENNANT_PALETTE.length]!);
      flags.setColorAt(i, color);
    }
    flags.instanceMatrix.needsUpdate = true;
    if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
    this.pennantFlags = flags;
    this.root.add(flags);
  }

  private buildOasisLanterns(): void {
    const postMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#463120',
        roughness: 0.45,
        metalness: 0.62,
      }),
    );
    const capMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#D8A33E',
        roughness: 0.3,
        metalness: 0.78,
      }),
    );
    this.lanternGlobeMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#FFE4A6',
        emissive: '#FF9E32',
        emissiveIntensity: 1.75,
        roughness: 0.22,
        metalness: 0.05,
      }),
    );
    this.lanternAuraMat = this.track(
      new THREE.MeshBasicMaterial({
        color: '#FFB85C',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    const postGeo = this.track(new THREE.CylinderGeometry(0.032, 0.046, 1.0, 7));
    const armGeo = this.track(new THREE.CylinderGeometry(0.018, 0.02, 0.28, 6));
    const capGeo = this.track(new THREE.ConeGeometry(0.11, 0.12, 6));
    const globeGeo = this.track(new THREE.OctahedronGeometry(0.105, 1));
    const auraGeo = this.track(new THREE.SphereGeometry(0.24, 10, 8));

    const spots: Array<{ x: number; z: number; faceAngle: number; height: number }> = [];

    // 6 lanterns flanking the inner island approaches of the 3 wooden bridges
    for (const deg of BRIDGE_DEGS) {
      for (const offset of [-10, 10]) {
        const a = (deg + offset) * DEG;
        const r = 3.66;
        spots.push({ x: cos(a) * r, z: sin(a) * r, faceAngle: -a, height: 1.05 });
      }
    }

    // 2 taller festive plaza lanterns flanking the Start/Finish gate outside the track
    const finishDeg = FINISH_ANGLE / DEG;
    for (const offset of [-8.5, 8.5]) {
      const a = (finishDeg + offset) * DEG;
      const r = 8.42;
      spots.push({ x: cos(a) * r, z: sin(a) * r, faceAngle: -a + PI, height: 1.65 });
    }

    for (const sp of spots) {
      const baseY = sampleSandGroundY(sp.x, sp.z);
      const g = new THREE.Group();
      g.position.set(sp.x, baseY, sp.z);
      g.rotation.y = sp.faceAngle;

      const post = new THREE.Mesh(postGeo, postMat);
      post.scale.y = sp.height;
      post.position.y = sp.height * 0.5;
      post.castShadow = false;
      post.receiveShadow = true;
      g.add(post);

      const arm = new THREE.Mesh(armGeo, postMat);
      arm.rotation.z = PI / 2;
      arm.position.set(0.13, sp.height - 0.04, 0);
      g.add(arm);

      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(0.24, sp.height - 0.09, 0);
      g.add(cap);

      const globe = new THREE.Mesh(globeGeo, this.lanternGlobeMat);
      globe.scale.set(0.95, 1.22, 0.95);
      globe.position.set(0.24, sp.height - 0.22, 0);
      g.add(globe);

      const aura = new THREE.Mesh(auraGeo, this.lanternAuraMat);
      aura.position.set(0.24, sp.height - 0.22, 0);
      g.add(aura);

      this.root.add(g);
    }
  }

  private populateSpectatorEntries(includeGrandstands: boolean): void {
    const rand = createPrng(20261228);
    this.spectators.length = 0;

    // 36 colorful spectators clustered around the 8 bazaar tents (4-5 per tent), facing track
    const perTentCounts = [5, 4, 5, 4, 5, 4, 5, 4]; // sum = 36
    for (let tIdx = 0; tIdx < BAZAAR_TENTS.length; tIdx += 1) {
      const tent = BAZAAR_TENTS[tIdx]!;
      const count = perTentCounts[tIdx] ?? 4;
      for (let i = 0; i < count; i += 1) {
        const spreadFrac = count > 1 ? i / (count - 1) - 0.5 : 0;
        let degOffset = spreadFrac * 15.5 + (rand() - 0.5) * 2.2;
        let rad = 8.08 + rand() * 0.52;
        let a = (tent.deg + degOffset) * DEG;
        let x = cos(a) * rad;
        let z = sin(a) * rad;

        if (isNearRiverChannel(x, z)) {
          degOffset = -Math.sign(degOffset || 1) * 9.0;
          rad = 8.15;
          a = (tent.deg + degOffset) * DEG;
          x = cos(a) * rad;
          z = sin(a) * rad;
        }

        const baseY = sampleSandGroundY(x, z);
        const rotY = atan2(-x, -z) + (rand() - 0.5) * 0.35;
        this.spectators.push({
          x,
          baseY,
          z,
          rotY,
          scale: 0.92 + rand() * 0.22,
          phase: rand() * PI * 2,
          cheerPhase: rand() * PI * 2,
          cheerAmp: 0.22 + rand() * 0.14,
        });
      }
    }

    if (includeGrandstands) {
      // 48 spectators seated/standing across 4 wooden grandstands (3 tiers x 4 per tier)
      const tiers: ReadonlyArray<[number, number]> = [
        [0.24, 0.52],
        [0.56, 0.0],
        [0.88, -0.52],
      ];
      const gScale = 1.05;
      for (const slot of GRANDSTAND_SLOTS) {
        const a = slot.deg * DEG;
        const gx = cos(a) * slot.r;
        const gz = sin(a) * slot.r;
        const gy = sampleSandGroundY(gx, gz);
        const rotY = atan2(-gx, -gz);
        const cr = cos(rotY);
        const sr = sin(rotY);
        for (const [ly, lz] of tiers) {
          for (let seat = 0; seat < 4; seat += 1) {
            const lx = -1.32 + seat * 0.88 + (rand() - 0.5) * 0.12;
            const wx = gx + (lx * cr + lz * sr) * gScale;
            const wz = gz + (-lx * sr + lz * cr) * gScale;
            const wy = gy + ly * gScale;
            this.spectators.push({
              x: wx,
              baseY: wy,
              z: wz,
              rotY: rotY + (rand() - 0.5) * 0.22,
              scale: 0.88 + rand() * 0.18,
              phase: rand() * PI * 2,
              cheerPhase: rand() * PI * 2,
              cheerAmp: 0.18 + rand() * 0.12,
            });
          }
        }
      }
    }
  }

  private buildSpectatorCrowd(): void {
    this.populateSpectatorEntries(false);
    const rand = createPrng(9001337);
    const total = this.spectators.length;

    // Fallback procedural crowd until spectator.glb attaches
    const bodyGeo = this.track(new THREE.CylinderGeometry(0.105, 0.205, 0.56, 7));
    bodyGeo.translate(0, 0.28, 0);
    const bodyMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        roughness: 0.82,
        metalness: 0.04,
        flatShading: true,
      }),
    );
    const headGeo = this.track(new THREE.DodecahedronGeometry(0.135, 1));
    const headMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        roughness: 0.72,
        metalness: 0.05,
      }),
    );

    const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, total);
    const heads = new THREE.InstancedMesh(headGeo, headMat, total);
    bodies.castShadow = true;
    bodies.receiveShadow = true;
    heads.castShadow = false;
    heads.receiveShadow = true;

    const col = new THREE.Color();
    for (let i = 0; i < total; i += 1) {
      col.set(ROBE_PALETTE[Math.floor(rand() * ROBE_PALETTE.length)]!);
      bodies.setColorAt(i, col);
      col.set(HEAD_PALETTE[Math.floor(rand() * HEAD_PALETTE.length)]!);
      heads.setColorAt(i, col);
    }
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (heads.instanceColor) heads.instanceColor.needsUpdate = true;

    this.crowdBodies = bodies;
    this.crowdHeads = heads;
    this.crowdEyes = null;
    this.crowdTurbans = null;
    this.crowdArms = null;
    this.crowdIsGlb = false;
    this.crowdGroup.clear();
    this.crowdGroup.add(bodies, heads);
    this.updateSpectatorMatrices(0);
  }

  /** v8.0: Upgrade crowd & perimeter with sculpted Blender spectator.glb + grandstand.glb */
  public attachGlbAssets(assets: { spectator?: THREE.Group; grandstand?: THREE.Group }): void {
    if (this.disposed || !this.built) return;

    const hasGrandstands = Boolean(assets.grandstand);
    if (assets.grandstand) {
      this.grandstandGroup.clear();
      const shadowTex = this.track(makeContactShadowTexture());
      const shadowMat = this.track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: 0.64,
          depthWrite: false,
        }),
      );
      const shadowGeo = this.track(new THREE.PlaneGeometry(4.8, 2.5));
      shadowGeo.rotateX(-PI / 2);

      const gScale = 1.05;
      for (const slot of GRANDSTAND_SLOTS) {
        const a = slot.deg * DEG;
        const gx = cos(a) * slot.r;
        const gz = sin(a) * slot.r;
        const gy = sampleSandGroundY(gx, gz);
        const rotY = atan2(-gx, -gz);

        const stand = assets.grandstand.clone(true);
        stand.position.set(gx, gy, gz);
        stand.rotation.y = rotY;
        stand.scale.setScalar(gScale);
        stand.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        this.grandstandGroup.add(stand);

        const sh = new THREE.Mesh(shadowGeo, shadowMat);
        sh.position.set(gx, gy + 0.03, gz);
        sh.rotation.y = rotY;
        this.grandstandGroup.add(sh);
      }
    }

    if (assets.spectator) {
      let robeGeo: THREE.BufferGeometry | null = null;
      let headGeo: THREE.BufferGeometry | null = null;
      let eyesGeo: THREE.BufferGeometry | null = null;
      let turbanGeo: THREE.BufferGeometry | null = null;
      let armsGeo: THREE.BufferGeometry | null = null;

      assets.spectator.updateMatrixWorld(true);
      assets.spectator.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const n = o.name.toLowerCase();
        const g = o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        if (n.includes('robe')) robeGeo = this.track(g);
        else if (n.includes('head')) headGeo = this.track(g);
        else if (n.includes('eye')) eyesGeo = this.track(g);
        else if (n.includes('turban')) turbanGeo = this.track(g);
        else if (n.includes('arm')) armsGeo = this.track(g);
        else g.dispose();
      });

      if (robeGeo && headGeo && eyesGeo && turbanGeo && armsGeo) {
        this.populateSpectatorEntries(hasGrandstands);
        const total = this.spectators.length;
        const rand = createPrng(20268001);

        const robeMat = this.track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.78, metalness: 0.04 }));
        const headMat = this.track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.66, metalness: 0.02 }));
        const eyesMat = this.track(new THREE.MeshStandardMaterial({ color: '#1F120A', roughness: 0.35, metalness: 0.05 }));
        const turbMat = this.track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.72, metalness: 0.04 }));
        const armsMat = this.track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.76, metalness: 0.04 }));

        const robes = new THREE.InstancedMesh(robeGeo, robeMat, total);
        const heads = new THREE.InstancedMesh(headGeo, headMat, total);
        const eyes = new THREE.InstancedMesh(eyesGeo, eyesMat, total);
        const turbans = new THREE.InstancedMesh(turbanGeo, turbMat, total);
        const arms = new THREE.InstancedMesh(armsGeo, armsMat, total);

        robes.castShadow = true;
        robes.receiveShadow = true;
        heads.castShadow = true;
        heads.receiveShadow = true;
        eyes.castShadow = false;
        eyes.receiveShadow = false;
        turbans.castShadow = true;
        turbans.receiveShadow = true;
        arms.castShadow = false;
        arms.receiveShadow = true;

        const col = new THREE.Color();
        for (let i = 0; i < total; i += 1) {
          const robeHex = ROBE_PALETTE[Math.floor(rand() * ROBE_PALETTE.length)]!;
          col.set(robeHex);
          robes.setColorAt(i, col);
          arms.setColorAt(i, col);
          col.set(SKIN_PALETTE[Math.floor(rand() * SKIN_PALETTE.length)]!);
          heads.setColorAt(i, col);
          col.set(HEAD_PALETTE[Math.floor(rand() * HEAD_PALETTE.length)]!);
          turbans.setColorAt(i, col);
        }
        if (robes.instanceColor) robes.instanceColor.needsUpdate = true;
        if (arms.instanceColor) arms.instanceColor.needsUpdate = true;
        if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
        if (turbans.instanceColor) turbans.instanceColor.needsUpdate = true;

        this.crowdGroup.clear();
        this.crowdGroup.add(robes, heads, eyes, turbans, arms);
        this.crowdBodies = robes;
        this.crowdHeads = heads;
        this.crowdEyes = eyes;
        this.crowdTurbans = turbans;
        this.crowdArms = arms;
        this.crowdIsGlb = true;
        this.updateSpectatorMatrices(0);
      }
    }
  }

  private updateSpectatorMatrices(t: number): void {
    if (!this.crowdBodies || !this.crowdHeads) return;
    const cheerNorm = this.cheerRemaining > 0
      ? clamp(this.cheerRemaining / this.cheerDuration, 0, 1)
      : 0;
    const cheerEnv = cheerNorm * cheerNorm * (3 - 2 * cheerNorm) * this.cheerIntensity;

    for (let i = 0; i < this.spectators.length; i += 1) {
      const sp = this.spectators[i]!;
      const idleBob = sin(t * 2.1 + sp.phase) * 0.024;
      const cheerHop = cheerEnv > 0.001
        ? abs(sin(t * 9.5 + sp.cheerPhase)) * sp.cheerAmp * cheerEnv
        : 0;
      const swayZ = sin(t * 1.6 + sp.phase) * 0.048 + (cheerEnv > 0.001 ? sin(t * 11.0 + sp.cheerPhase) * 0.14 * cheerEnv : 0);
      const yOffset = max(0, idleBob + cheerHop);
      const stretchY = sp.scale * (1 + cheerHop * 0.28);
      const squashXZ = sp.scale * (1 - cheerHop * 0.10);

      this.dummy.position.set(sp.x, sp.baseY + yOffset, sp.z);
      this.dummy.rotation.set(0, sp.rotY, swayZ);
      this.dummy.scale.set(squashXZ, stretchY, squashXZ);
      this.dummy.updateMatrix();
      this.crowdBodies.setMatrixAt(i, this.dummy.matrix);

      if (this.crowdIsGlb) {
        this.crowdHeads.setMatrixAt(i, this.dummy.matrix);
        this.crowdEyes?.setMatrixAt(i, this.dummy.matrix);
        this.crowdTurbans?.setMatrixAt(i, this.dummy.matrix);

        // Animated cheering arm-wave (extra vertical lift & rhythmic roll)
        const armLift = (cheerEnv > 0.001 ? abs(sin(t * 12.5 + sp.cheerPhase)) * 0.08 * cheerEnv : sin(t * 2.6 + sp.phase) * 0.014);
        const armRoll = swayZ + (cheerEnv > 0.001 ? sin(t * 13.0 + sp.cheerPhase) * 0.16 * cheerEnv : sin(t * 2.2 + sp.phase) * 0.04);
        this.dummy.position.set(sp.x, sp.baseY + yOffset + armLift, sp.z);
        this.dummy.rotation.set(0, sp.rotY, armRoll);
        this.dummy.scale.set(squashXZ, stretchY, squashXZ);
        this.dummy.updateMatrix();
        this.crowdArms?.setMatrixAt(i, this.dummy.matrix);
      } else {
        const headH = 0.655 * stretchY;
        this.dummy.position.set(
          sp.x - sin(swayZ) * 0.06,
          sp.baseY + yOffset + headH,
          sp.z,
        );
        this.dummy.rotation.set(0, sp.rotY, swayZ * 0.7);
        this.dummy.scale.setScalar(sp.scale);
        this.dummy.updateMatrix();
        this.crowdHeads.setMatrixAt(i, this.dummy.matrix);
      }
    }

    this.crowdBodies.instanceMatrix.needsUpdate = true;
    this.crowdHeads.instanceMatrix.needsUpdate = true;
    if (this.crowdEyes) this.crowdEyes.instanceMatrix.needsUpdate = true;
    if (this.crowdTurbans) this.crowdTurbans.instanceMatrix.needsUpdate = true;
    if (this.crowdArms) this.crowdArms.instanceMatrix.needsUpdate = true;
  }

  public setTensionProgress(progress01: number): void {
    const p = clamp(Number.isFinite(progress01) ? progress01 : 0, 0, 1);
    this.tensionProgress = p;

    this.sun.color.lerpColors(this.sunDayColor, this.sunGoldenColor, p);
    this.sun.intensity = lerp(2.38, 2.68, p);

    this.hemi.color.lerpColors(this.hemiDayColor, this.hemiGoldenColor, p);
    this.hemi.groundColor.lerpColors(this.hemiGroundDayColor, this.hemiGroundGoldenColor, p);

    if (this.scene.fog && 'color' in this.scene.fog) {
      this.scene.fog.color.lerpColors(this.fogDayColor, this.fogGoldenColor, p);
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerpColors(this.fogDayColor, this.fogGoldenColor, p);
    }
    if (this.skyMat) {
      this.skyMat.color.lerpColors(this.skyDayTint, this.skyGoldenTint, p);
    }
    if (this.sunHaloMat) {
      this.sunHaloMat.color.lerpColors(this.haloDayColor, this.haloGoldenColor, p);
      this.sunHaloMat.opacity = lerp(0.72, 0.92, p);
    }
    if (this.lanternGlobeMat) {
      this.lanternGlobeMat.emissiveIntensity = lerp(1.75, 2.65, p);
    }
    if (this.lanternAuraMat) {
      this.lanternAuraMat.opacity = lerp(0.20, 0.34, p);
    }
  }

  public triggerCrowdCheer(intensity = 1.0): void {
    if (this.disposed) return;
    const clamped = clamp(Number.isFinite(intensity) ? intensity : 1.0, 0.35, 2.0);
    this.cheerDuration = 2.5;
    this.cheerRemaining = this.cheerDuration;
    this.cheerIntensity = max(this.cheerIntensity * 0.5, clamped);
  }

  public update(t: number, dt: number): void {
    if (this.disposed || !this.built) return;
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);

    // 1. Animate oasis water diffuse + normal UVs smoothly
    if (this.waterMap) {
      this.waterMap.offset.set((t * 0.022) % 1, (t * 0.008) % 1);
    }
    if (this.waterNormal) {
      this.waterNormal.offset.set(((-t * 0.034) % 1 + 1) % 1, (t * 0.026) % 1);
    }
    if (this.waterMat) {
      const shimmer = 0.44 + sin(t * 1.15) * 0.06;
      this.waterMat.normalScale.set(shimmer, shimmer);
    }

    // 2. Soft warm lantern flicker
    if (this.lanternGlobeMat && this.lanternAuraMat) {
      const baseEmissive = lerp(1.75, 2.65, this.tensionProgress);
      const baseAura = lerp(0.20, 0.34, this.tensionProgress);
      const pulse = sin(t * 3.8) * 0.12 + sin(t * 7.1) * 0.05;
      this.lanternGlobeMat.emissiveIntensity = baseEmissive + pulse;
      this.lanternAuraMat.opacity = max(0.08, baseAura + pulse * 0.08);
    }

    // 3 & 4. Gentle desert breeze pennants + spectator crowd (30Hz idle, full FPS while cheering)
    if (this.cheerRemaining > 0) {
      this.cheerRemaining = max(0, this.cheerRemaining - safeDt);
      if (this.cheerRemaining === 0) {
        this.cheerIntensity = 0;
      }
    }
    this.animTickAcc += safeDt;
    if (this.cheerRemaining > 0 || this.animTickAcc >= 0.033) {
      this.animTickAcc = 0;
      if (this.pennantFlags && this.pennants.length > 0) {
        for (let i = 0; i < this.pennants.length; i += 1) {
          const f = this.pennants[i]!;
          const flutter = f.tiltZ + sin(t * 3.1 + f.phase) * 0.16 + sin(t * 5.4 + f.phase * 1.7) * 0.05;
          this.pennantDummy.position.set(f.x, f.y, f.z);
          this.pennantDummy.rotation.set(flutter, f.rotY, 0);
          this.pennantDummy.scale.setScalar(f.scale);
          this.pennantDummy.updateMatrix();
          this.pennantFlags.setMatrixAt(i, this.pennantDummy.matrix);
        }
        this.pennantFlags.instanceMatrix.needsUpdate = true;
      }
      this.updateSpectatorMatrices(t);
    }
  }

  private cleanupVisuals(): void {
    if (this.ownsSceneEnv && this.envRT && this.scene.environment === this.envRT.texture) {
      this.scene.environment = null;
    }
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    this.ownsSceneEnv = false;

    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;

    this.root.clear();
    this.scene.remove(this.root);

    this.waterMap = null;
    this.waterNormal = null;
    this.waterMat = null;
    this.skyMat = null;
    this.sunHaloMat = null;
    this.lanternGlobeMat = null;
    this.lanternAuraMat = null;
    this.crowdGroup.clear();
    this.grandstandGroup.clear();
    this.crowdBodies = null;
    this.crowdHeads = null;
    this.crowdEyes = null;
    this.crowdTurbans = null;
    this.crowdArms = null;
    this.crowdIsGlb = false;
    this.pennantFlags = null;
    this.spectators.length = 0;
    this.pennants.length = 0;
    this.built = false;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cleanupVisuals();
  }
}
