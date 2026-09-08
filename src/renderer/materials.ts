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

export const CAMEL_COLORS: Record<string, string> = {
  RED: '#c0392b', YELLOW: '#e6c619', GREEN: '#27ae60', BLUE: '#2471a3',
  PURPLE: '#7d3c98', BLACK: '#2b2b2b', WHITE: '#e8e4da',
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
export function dieFaceTexture(bg: string, pips: number): THREE.CanvasTexture {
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
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
