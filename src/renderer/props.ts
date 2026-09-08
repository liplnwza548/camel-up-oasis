// Spectator tiles + coins + start marker chip. All counts/positions from sim.
import * as THREE from 'three';
import type { GameState } from '../sim/index.js';
import { coinMat, mat } from './materials.js';
import { playerAnchor, startMarkerAnchor, tileAnchor } from './layout.js';

// Shared geometries: dyn.clear() on every sync must not leak GPU memory.
let _tileGeo: THREE.BoxGeometry | null = null;
let _coinGeo: THREE.CylinderGeometry | null = null;
let _padGeo: THREE.BoxGeometry | null = null;
let _chipGeo: THREE.CylinderGeometry | null = null;
const tileGeo = (): THREE.BoxGeometry => (_tileGeo ??= new THREE.BoxGeometry(0.7, 0.06, 0.7));
const coinGeo = (): THREE.CylinderGeometry => (_coinGeo ??= new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14));
const padGeo = (): THREE.BoxGeometry => (_padGeo ??= new THREE.BoxGeometry(0.9, 0.06, 0.9));
const chipGeo = (): THREE.CylinderGeometry => (_chipGeo ??= new THREE.CylinderGeometry(0.22, 0.22, 0.08, 16));

export interface PropsRefs {
  group: THREE.Group;
  sync: (s: GameState) => void;
}

export function buildProps(): PropsRefs {
  const group = new THREE.Group();
  const dyn = new THREE.Group();
  group.add(dyn);

  const sync = (s: GameState): void => {
    dyn.clear();
    // spectator tiles on board (green cheer / red boo), tagged by owner
    for (const p of s.players) {
      if (p.tile.location.kind !== 'board') continue;
      const a = tileAnchor(p.tile.location.position);
      const m = new THREE.Mesh(
        tileGeo(),
        mat(p.tile.side === 'CHEER' ? '#229954' : '#c0392b'),
      );
      m.position.set(a.x, a.y, a.z);
      m.castShadow = true;
      m.userData = { kind: 'tile', owner: p.id, side: p.tile.side, pos: p.tile.location.position, entity: true };
      dyn.add(m);
    }
    // coin stacks per player placard (height ~ money, capped for sanity)
    s.players.forEach((p, i) => {
      const a = playerAnchor(i, s.players.length);
      const n = Math.min(p.money, 24);
      for (let k = 0; k < n; k++) {
        const coin = new THREE.Mesh(coinGeo(), coinMat());
        coin.position.set(a.x, 0.05 + k * 0.055, a.z);
        if (k === n - 1) coin.userData = { kind: 'coins', owner: p.id, money: p.money, entity: true };
        dyn.add(coin);
      }
      // placard base
      const pad = new THREE.Mesh(padGeo(), mat('#4e342e'));
      pad.position.set(a.x, 0.03, a.z);
      dyn.add(pad);
    });
    // start-player chip beside space 1, tagged with holder id
    const sm = startMarkerAnchor();
    const chip = new THREE.Mesh(chipGeo(), mat('#f0f0f0'));
    chip.position.set(sm.x, 0.1, sm.z);
    chip.userData = { kind: 'start-marker', holder: s.players[s.starterIdx]?.id ?? null, entity: true };
    dyn.add(chip);
  };
  return { group, sync };
}
