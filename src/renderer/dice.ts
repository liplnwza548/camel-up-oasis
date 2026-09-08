// Dice placeholders: 6 dice (5 racing + grey). Faces show PUBLIC results only:
// revealed dice show pips; unrevealed dice show a neutral "in-pyramid" cube.
// Outcomes always come from sim/RNG; these meshes only present them.
import * as THREE from 'three';
import type { GameState, RacingColor } from '../sim/index.js';
import { CAMEL_COLORS, dieFaceMaterial, mat } from './materials.js';
import { tentAnchor } from './layout.js';

export interface DiceRefs {
  group: THREE.Group;
  /** Rebuild dice presentation from authoritative state. */
  sync: (s: GameState) => void;
  meshes: THREE.Mesh[];
};

// Shared die geometry: sync() rebuilds meshes every dispatch, so nothing here
// may allocate per-rebuild except the Mesh shells themselves.
let _dieGeo: THREE.BoxGeometry | null = null;
const dieGeo = (): THREE.BoxGeometry => (_dieGeo ??= new THREE.BoxGeometry(0.34, 0.34, 0.34));

function dieMesh(bg: string, pips: number | null): THREE.Mesh {
  let m: THREE.Mesh;
  if (pips === null) {
    m = new THREE.Mesh(dieGeo(), mat('#8d6e63'));
  } else {
    const face = dieFaceMaterial(bg, pips);
    m = new THREE.Mesh(dieGeo(), [face, face, face, face, face, face]);
  }
  m.castShadow = true;
  return m;
}

const TENT_ORDER: (RacingColor | 'GREY')[] = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'GREY'];

export function buildDice(): DiceRefs {
  const group = new THREE.Group();
  // 6 tents (rings) around the pyramid
  TENT_ORDER.forEach((key, i) => {
    const a = tentAnchor(i);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.38, 20),
      new THREE.MeshBasicMaterial({
        color: key === 'GREY' ? '#9e9e9e' : CAMEL_COLORS[key]!, side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(a.x, 0.065, a.z);
    ring.userData = { kind: 'tent', die: key, entity: true };
    group.add(ring);
  });

  let meshes: THREE.Mesh[] = [];
  const sync = (s: GameState): void => {
    // NOTE: geometry/materials are module-shared — never dispose here.
    for (const m of meshes) group.remove(m);
    meshes = [];
    // Revealed dice sit on their tents showing pips (public info).
    for (const r of s.revealed) {
      const key = r.kind === 'GREY' ? 'GREY' : r.color!;
      const idx = TENT_ORDER.indexOf(key as RacingColor | 'GREY');
      const a = tentAnchor(idx);
      const bg = r.kind === 'GREY'
        ? (r.greyColor === 'WHITE' ? '#e8e4da' : '#2b2b2b')
        : CAMEL_COLORS[r.color!]!;
      const m = dieMesh(bg, r.pips);
      m.position.set(a.x, 0.3, a.z);
      m.rotation.y = idx * 0.5;
      m.userData = { kind: 'die', die: key, revealed: true, entity: true };
      group.add(m);
      meshes.push(m);
    }
    // Unrevealed dice: neutral stack beside the pyramid (count only, no faces).
    s.pyramid.forEach((d, i) => {
      void d;
      const m = dieMesh('#8d6e63', null);
      m.position.set(1.15, 0.2 + (i % 3) * 0.36, 1.15 + Math.floor(i / 3) * 0.4);
      m.userData = { kind: 'die', revealed: false, entity: true };
      group.add(m);
      meshes.push(m);
    });
  };
  return { group, sync, meshes };
}
