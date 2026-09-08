// Camel placeholders: original procedural "wooden meeple" style.
// Stable entity per camel ID (userData.camel). Pose ONLY from projection.
import * as THREE from 'three';
import type { CamelColor } from '../sim/index.js';
import { isRacing } from '../sim/index.js';
import { CAMEL_COLORS, mat } from './materials.js';

function box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/** Build one camel ~0.9 long. Crazy camels get a dark blanket + white stripe. */
export function makeCamel(color: CamelColor): THREE.Group {
  const g = new THREE.Group();
  const body = CAMEL_COLORS[color]!;
  // body, neck, head, hump, 4 legs, tail
  g.add(box(0.42, 0.34, 0.8, body, 0, 0.42, 0));
  g.add(box(0.2, 0.2, 0.24, body, 0, 0.66, 0.02)); // hump
  g.add(box(0.18, 0.42, 0.18, body, 0, 0.62, 0.44)); // neck
  g.add(box(0.2, 0.2, 0.34, body, 0, 0.86, 0.56)); // head
  for (const [lx, lz] of [[-0.13, 0.28], [0.13, 0.28], [-0.13, -0.28], [0.13, -0.28]] as const) {
    g.add(box(0.11, 0.3, 0.11, body, lx, 0.15, lz));
  }
  g.add(box(0.07, 0.3, 0.07, body, 0, 0.5, -0.44)); // tail
  // identity stripe (colorblind aid: pattern differs per camel index, plus shape)
  const stripeColors = ['#ffffff', '#111111'];
  g.add(box(0.44, 0.1, 0.5, stripeColors[color.length % 2]!, 0, 0.42, 0));
  if (!isRacing(color)) {
    // crazy blanket: contrasting band
    g.add(box(0.46, 0.12, 0.34, color === 'BLACK' ? '#e8e4da' : '#2b2b2b', 0, 0.5, -0.05));
  }
  g.userData.camel = color;
  g.userData.entity = true;
  g.traverse((o) => { o.userData.camel = color; });
  return g;
}

/** Registry of the 7 stable camel entities. */
export function buildCamelRegistry(): Map<CamelColor, THREE.Group> {
  const reg = new Map<CamelColor, THREE.Group>();
  for (const c of ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'BLACK', 'WHITE'] as const) {
    reg.set(c, makeCamel(c));
  }
  return reg;
}
