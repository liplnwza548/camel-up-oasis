// Scene scaffold: renderer, lights, sky. No gameplay here.
// Phase 10 art pass: warm desert gradient sky + soft toy-table lighting.
import * as THREE from 'three';

export interface SceneRefs {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
}

export const MAX_DPR = 2;

/** Warm desert sky gradient (original, canvas-drawn once at boot). */
function skyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#ffe6b3');
  grad.addColorStop(0.55, '#f7cd86');
  grad.addColorStop(1, '#eab26a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildScene(canvas: HTMLCanvasElement): SceneRefs {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;

  const scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = new THREE.Fog('#f2c879', 34, 70);

  const hemi = new THREE.HemisphereLight('#fff6e6', '#a07a4a', 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d2', 1.9);
  sun.position.set(10, 16, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.camera.far = 45;
  scene.add(sun);
  // Warm bounce fill (no shadows): lifts the shadow side of pieces cheaply.
  const fill = new THREE.DirectionalLight('#ffd9a0', 0.42);
  fill.position.set(-8, 6, -10);
  scene.add(fill);
  return { renderer, scene };
}
