// Sim -> renderer projection. Reads sim state ONLY (stacks record); never mutates.
// `applyProjection` operates on a minimal view interface so the adapter logic is
// unit-testable with stubs (three meshes satisfy it structurally).
import type { CamelColor, GameState } from '../sim/index.js';
import { camelTransform } from './layout.js';
import type { Vec3 } from './layout.js';

export interface CamelProjection {
  color: CamelColor;
  logicPos: number;
  level: number;
  world: Vec3;
  rotY: number;
}

/** Project every camel's authoritative (space, level) to world transforms. */
export function projectCamels(s: GameState): CamelProjection[] {
  const out: CamelProjection[] = [];
  const keys = Object.keys(s.stacks).map(Number).sort((a, b) => a - b);
  for (const pos of keys) {
    const stack = s.stacks[String(pos)]!;
    stack.forEach((color, level) => {
      const t = camelTransform(pos, level, color);
      out.push({ color, logicPos: pos, level, world: t.world, rotY: t.rotY });
    });
  }
  return out;
}

export interface CamelView {
  position: Vec3;
  rotationY: number;
}

/** Push a projection into live views. Views keyed by camel color. */
export function applyProjection(
  views: ReadonlyMap<CamelColor, CamelView>, proj: CamelProjection[],
): void {
  for (const p of proj) {
    const v = views.get(p.color);
    if (!v) throw new Error(`missing view for camel ${p.color}`);
    v.position.x = p.world.x;
    v.position.y = p.world.y;
    v.position.z = p.world.z;
    v.rotationY = p.rotY;
  }
}
