// Pyramid placeholder: original stepped pyramid with a dark mouth slot.
// Phase 4: placement + presence + hover readiness only (no shake/physics).
import * as THREE from 'three';
import { PYRAMID_ANCHOR } from './layout.js';
import { mat } from './materials.js';

export function buildPyramid(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.25, 1.7), mat('#6d4c41'));
  base.position.y = 0.12;
  base.receiveShadow = true;
  g.add(base);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.5, 4), mat('#8d6e63'));
  cone.position.y = 1.0;
  cone.rotation.y = Math.PI / 4;
  cone.castShadow = true;
  g.add(cone);
  // mouth slot (dark inset = "press here" affordance for later input phase)
  const mouth = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 20),
    new THREE.MeshBasicMaterial({ color: '#1a120b' }),
  );
  mouth.position.set(0, 0.62, 0.78);
  mouth.rotation.x = -0.35;
  mouth.userData = { kind: 'pyramid-mouth' };
  g.add(mouth);
  g.position.set(PYRAMID_ANCHOR.x, PYRAMID_ANCHOR.y, PYRAMID_ANCHOR.z);
  g.userData = { kind: 'pyramid', selectable: true, entity: true };
  g.traverse((o) => { o.userData.rootKind = 'pyramid'; });
  return g;
}
