// Camera controller abstraction. Phase 4 ships ONE controller (tabletop orbit
// with readability bounds); cinematic cameras later implement the same surface.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export interface CameraPreset { position: [number, number, number]; target: [number, number, number] }

export const TABLETOP_PRESET: CameraPreset = {
  position: [0, 13.5, 13.5],
  target: [0, 0, 0],
};

export class TableOrbit {
  readonly camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  name = 'tabletop';

  constructor(dom: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.controls = new OrbitControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    // Readability bounds: never under the table, never lost in the desert.
    this.controls.minDistance = 6;
    this.controls.maxDistance = 30;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = Math.PI * 0.12;
    this.reset();
  }

  reset(): void {
    this.camera.position.set(...TABLETOP_PRESET.position);
    this.controls.target.set(...TABLETOP_PRESET.target);
    this.controls.update();
  }

  /** Live orbit target (presenter drives this during camera cues). */
  get target(): THREE.Vector3 {
    return this.controls.target;
  }

  get enabled(): boolean {
    return this.controls.enabled;
  }

  set enabled(v: boolean) {
    this.controls.enabled = v;
  }

  update(): void {
    this.controls.update();
  }

  setAspect(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  getState(): { name: string; pos: [number, number, number]; target: [number, number, number] } {
    const p = this.camera.position;
    const t = this.controls.target;
    return { name: this.name, pos: [p.x, p.y, p.z], target: [t.x, t.y, t.z] };
  }

  dispose(): void {
    this.controls.dispose();
  }
}
