// Scene scaffold: renderer, lights, sky. No gameplay here.
import * as THREE from 'three';

export interface SceneRefs {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
}

export const MAX_DPR = 2;

export function buildScene(canvas: HTMLCanvasElement): SceneRefs {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f2c879');
  scene.fog = new THREE.Fog('#f2c879', 34, 70);

  const hemi = new THREE.HemisphereLight('#fff4e0', '#8a6d3b', 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff2d9', 1.6);
  sun.position.set(10, 16, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.camera.far = 45;
  scene.add(sun);
  return { renderer, scene };
}
