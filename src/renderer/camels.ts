// Camel toys: original procedural "wooden/plastic toy" camels (Phase 10 art pass).
// Stable entity per camel ID (userData.camel). Pose ONLY from projection.
// Geometry budget: ONE merged body geometry shared by all camels + per-camel
// stripe bands (identity count = stripes, a11y) + merged eyes (+ crazy blanket).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CamelColor } from '../sim/index.js';
import { isRacing } from '../sim/index.js';
import { CAMEL_COLORS, mat, toyMat } from './materials.js';

function capsule(
  r: number, len: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.CapsuleGeometry(r, len, 6, 14);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function ball(
  r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number,
): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 16, 12);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

function ear(x: number, y: number, z: number, tilt: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(0.034, 0.08, 10);
  g.rotateZ(tilt);
  g.translate(x, y, z);
  return g;
}

// Shared merged body: capsule torso along Z, hump, neck, head, snout, ears,
// 4 legs, tail. Bounds ≈ the old wooden meeple (x ±0.24, y 0..1.0, z ±0.45).
let _bodyGeo: THREE.BufferGeometry | null = null;
function bodyGeo(): THREE.BufferGeometry {
  if (_bodyGeo) return _bodyGeo;
  // Torso: soft-edged toy block (keeps the original footprint so stack picking
  // rays through a camel's anchor still hit the top camel first).
  const torso = new RoundedBoxGeometry(0.42, 0.34, 0.78, 3, 0.09);
  torso.translate(0, 0.42, 0);
  const parts: THREE.BufferGeometry[] = [
    torso,
    ball(0.155, 1, 0.85, 1.2, 0, 0.58, -0.06), // hump
    capsule(0.075, 0.2, 0, 0.68, 0.4, 0.65), // neck (up-forward)
    ball(0.11, 1, 0.95, 1.1, 0, 0.84, 0.5), // head
    capsule(0.065, 0.06, 0, 0.8, 0.6, Math.PI / 2), // snout
    ear(-0.062, 0.9, 0.46, 0.28),
    ear(0.062, 0.9, 0.46, -0.28),
    capsule(0.065, 0.14, -0.115, 0.145, 0.24), // legs
    capsule(0.065, 0.14, 0.115, 0.145, 0.24),
    capsule(0.065, 0.14, -0.115, 0.145, -0.24),
    capsule(0.065, 0.14, 0.115, 0.145, -0.24),
    capsule(0.032, 0.14, 0, 0.44, -0.38, -0.8), // tail
  ];
  _bodyGeo = mergeParts(parts);
  return _bodyGeo;
}

/** Merge mixed indexed/non-indexed primitives (RoundedBoxGeometry is non-indexed). */
function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const merged = mergeGeometries(flat, false);
  for (const p of parts) p.dispose();
  for (const p of flat) if (!parts.includes(p)) p.dispose();
  if (!merged) throw new Error('camel geometry merge failed');
  return merged;
}

// Shared merged eyes (two tiny dark beads).
let _eyesGeo: THREE.BufferGeometry | null = null;
function eyesGeo(): THREE.BufferGeometry {
  if (_eyesGeo) return _eyesGeo;
  const parts = [
    ball(0.022, 1, 1, 1, -0.08, 0.872, 0.572),
    ball(0.022, 1, 1, 1, 0.08, 0.872, 0.572),
  ];
  _eyesGeo = mergeParts(parts);
  return _eyesGeo;
}

let _stripeGeo: THREE.TorusGeometry | null = null;
const stripeGeo = (): THREE.TorusGeometry => (_stripeGeo ??= new THREE.TorusGeometry(0.196, 0.022, 8, 20));

let _blanketGeo: THREE.BoxGeometry | null = null;
const blanketGeo = (): THREE.BoxGeometry => (_blanketGeo ??= new THREE.BoxGeometry(0.42, 0.18, 0.28));

/** Build one toy camel. `stripes` = identity band count (a11y pattern). */
export function makeCamel(color: CamelColor, stripes = 1): THREE.Group {
  const g = new THREE.Group();
  const bodyColor = CAMEL_COLORS[color]!;

  const body = new THREE.Mesh(bodyGeo(), toyMat(bodyColor));
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const eyes = new THREE.Mesh(eyesGeo(), mat('#1b1410'));
  g.add(eyes);

  // Identity bands (count differs per racing camel so hue is never the only cue;
  // crazy camels additionally wear a blanket; DOM names every color in text).
  const stripeColors = ['#ffffff', '#111111'];
  const stripeColor = stripeColors[color.length % 2]!;
  for (let i = 0; i < stripes; i++) {
    const zz = stripes === 1 ? 0 : -0.15 + (i * 0.3) / (stripes - 1);
    const band = new THREE.Mesh(stripeGeo(), mat(stripeColor));
    band.position.set(0, 0.43, zz);
    band.castShadow = true;
    g.add(band);
  }
  if (!isRacing(color)) {
    const blanket = new THREE.Mesh(
      blanketGeo(),
      toyMat(color === 'BLACK' ? '#e8e4da' : '#2b2b2b'),
    );
    blanket.position.set(0, 0.52, -0.04);
    blanket.castShadow = true;
    g.add(blanket);
  }
  g.userData.camel = color;
  g.userData.entity = true;
  g.traverse((o) => { o.userData.camel = color; });
  return g;
}

/** Registry of the 7 stable camel entities (1..5 stripes by racing index). */
export function buildCamelRegistry(): Map<CamelColor, THREE.Group> {
  const reg = new Map<CamelColor, THREE.Group>();
  const order = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'BLACK', 'WHITE'] as const;
  order.forEach((c, i) => {
    reg.set(c, makeCamel(c, c === 'BLACK' || c === 'WHITE' ? (c === 'BLACK' ? 1 : 2) : i + 1));
  });
  return reg;
}
