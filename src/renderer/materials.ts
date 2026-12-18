// Shared materials + original placeholder textures (canvas-generated, no assets).
// Nothing here is copied from any commercial product.
import * as THREE from 'three';

const cache = new Map<string, THREE.Material>();

export function mat(color: string): THREE.MeshStandardMaterial {
  let m = cache.get(color) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.0 });
    cache.set(color, m);
  }
  return m;
}

/** Toy finish (Phase 10 art pass): smooth painted wood/plastic — soft sheen. */
export function toyMat(color: string): THREE.MeshStandardMaterial {
  const key = `toy:${color}`;
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.46, metalness: 0.04 });
    cache.set(key, m);
  }
  return m;
}

/** Coin metal (shared): warm gold, low roughness — reads as metal, costs nothing. */
export function coinMat(): THREE.MeshStandardMaterial {
  let m = cache.get('__coin') as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: '#f4d03f', roughness: 0.32, metalness: 0.65 });
    cache.set('__coin', m);
  }
  return m;
}

export const CAMEL_COLORS: Record<string, string> = {
  RED: '#d34a3c', YELLOW: '#f0c62e', GREEN: '#2fae66', BLUE: '#2f7fb8',
  PURPLE: '#8e4bb0', BLACK: '#2b2b2b', WHITE: '#efeadf',
};

/** Checkered flag texture (original, canvas-drawn) for the finish arch. */
export function checkerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 16;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#f5f5f5';
      g.fillRect(x * 8, y * 8, 8, 8);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Die-face texture: colored bg + pips (original, canvas-drawn). */
const dieTexCache = new Map<string, THREE.CanvasTexture>();
export function dieFaceTexture(bg: string, pips: number): THREE.CanvasTexture {
  const key = `${bg}:${pips}`;
  let t = dieTexCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#fff';
  const pts: Record<number, [number, number][]> = {
    1: [[32, 32]],
    2: [[20, 20], [44, 44]],
    3: [[18, 18], [32, 32], [46, 46]],
  };
  for (const [x, y] of pts[pips] ?? pts[1]!) {
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    g.fill();
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  dieTexCache.set(key, t);
  return t;
}

/** Shared die-face materials (bounded set: 5 colors x pips + grey variants). */
const dieMatCache = new Map<string, THREE.MeshStandardMaterial>();
export function dieFaceMaterial(bg: string, pips: number): THREE.MeshStandardMaterial {
  const key = `${bg}:${pips}`;
  let m = dieMatCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: dieFaceTexture(bg, pips), roughness: 0.6 });
    dieMatCache.set(key, m);
  }
  return m;
}
