// Static tabletop: table, desert ground, 16-space loop, finish arch,
// start marker, behind/finish trays. All original procedural geometry.
import * as THREE from 'three';
import {
  finishAnchor, loopPoint, loopTangent, spaceAnchor, startMarkerAnchor,
} from './layout.js';
import { checkerTexture, mat, toyMat } from './materials.js';

export interface BoardRefs {
  group: THREE.Group;
  spaceMeshes: Map<number, THREE.Mesh>;
}

function slab(w: number, h: number, d: number, color: string): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.receiveShadow = true;
  return m;
}

export function buildBoard(): BoardRefs {
  const group = new THREE.Group();
  const spaceMeshes = new Map<number, THREE.Mesh>();

  // Table + edge trim (darker beams give the miniature-table read) + desert ground
  const table = slab(26, 1, 26, '#8a5a33');
  table.position.y = -0.75;
  group.add(table);
  for (const [w, d, x, z] of [
    [26.6, 0.5, 0, 13.05], [26.6, 0.5, 0, -13.05], [0.5, 26.6, 13.05, 0], [0.5, 26.6, -13.05, 0],
  ] as const) {
    const trim = slab(w, 1.1, d, '#5b3720');
    trim.position.set(x, -0.75, z);
    group.add(trim);
  }
  const ground = new THREE.Mesh(new THREE.CircleGeometry(34, 48), mat('#e3bf85'));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.26;
  ground.receiveShadow = true;
  group.add(ground);
  // Abstract dunes (smooth cones) — set dressing only
  const duneSpots: [number, number, number][] = [[-14, -8, 3], [13, -10, 4], [-11, 11, 2.4], [12, 10, 2.8], [0, -15, 3.4]];
  for (const [x, z, r] of duneSpots) {
    const dune = new THREE.Mesh(new THREE.ConeGeometry(r, r * 0.5, 12), mat('#d6ad6d'));
    dune.position.set(x, -1.0, z);
    group.add(dune);
  }

  // 16 loop spaces: deterministic id -> transform (layout.ts, never game state).
  // Toy-coaster look: soften bevel (tapered cylinder) + smooth painted material.
  for (let pos = 1; pos <= 16; pos++) {
    const a = loopPoint(pos);
    const tile = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 0.87, 0.16, 28),
      toyMat(pos % 2 ? '#f3e6c4' : '#e7d3a2'),
    );
    tile.position.set(a.x, 0.0, a.z);
    tile.receiveShadow = true;
    tile.userData = { kind: 'space', pos, entity: true };
    group.add(tile);
    spaceMeshes.set(pos, tile);
  }

  // Finish arch between 16 and 1 (original checkered banner)
  const f = finishAnchor();
  const post1 = slab(0.18, 2.2, 0.18, '#6b4226');
  post1.position.set(f.x - 0.9, 1.1, f.z);
  const post2 = slab(0.18, 2.2, 0.18, '#6b4226');
  post2.position.set(f.x + 0.9, 1.1, f.z);
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.5, 0.08),
    new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.9 }),
  );
  banner.position.set(f.x, 2.1, f.z);
  const t16 = loopTangent(16);
  const yaw = Math.atan2(t16.x, t16.z);
  post1.rotation.y = yaw; post2.rotation.y = yaw; banner.rotation.y = yaw;
  group.add(post1, post2, banner);

  // Start marker flag beside space 1
  const sm = startMarkerAnchor();
  const pole = slab(0.08, 1.2, 0.08, '#4a4a4a');
  pole.position.set(sm.x, 0.6, sm.z);
  const flag = slab(0.5, 0.3, 0.04, '#3b8fc4');
  flag.position.set(sm.x + 0.28, 1.0, sm.z);
  group.add(pole, flag);

  // Tray guides (visual only): behind-start + finished slots
  for (let k = 0; k < 4; k++) {
    for (const pos of [-k, 17 + k]) {
      const a = spaceAnchor(pos);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.7, 0.85, 24),
        new THREE.MeshBasicMaterial({ color: '#8a6d3b', side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(a.x, 0.065, a.z);
      ring.userData = { kind: 'tray', pos, entity: true };
      group.add(ring);
    }
  }
  return { group, spaceMeshes };
}
