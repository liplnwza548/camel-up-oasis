// GLB/glTF-compatible loader boundary (ASSET_SPEC pipeline).
// Phase 4: procedural only. `tryLoadGLB` is the future drop-in point: same URL
// contract, same anchor names; on failure the caller keeps its procedural mesh.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface AssetManifestEntry {
  id: string;
  glb: string;
  anchors: string[];
}

let loader: GLTFLoader | null = null;

/** Attempt a GLB load; resolve null on any failure (procedural fallback wins). */
export async function tryLoadGLB(url: string): Promise<THREE.Group | null> {
  try {
    loader ??= new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    return gltf.scene as THREE.Group;
  } catch {
    return null;
  }
}
