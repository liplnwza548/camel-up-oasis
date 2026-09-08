// Renderer mapping + adapter tests (Phase 4). No WebGL: layout math and
// project/apply logic only. The browser spec covers live three.js meshes.
import { describe, expect, it } from 'vitest';
import {
  camelTransform, facingYaw, loopPoint, spaceAnchor, tileAnchor,
} from '../src/renderer/layout.js';
import { applyProjection, projectCamels } from '../src/renderer/project.js';
import type { CamelView } from '../src/renderer/project.js';
import { createGame, dispatch, legalIntents } from '../src/sim/index.js';
import type { CamelColor } from '../src/sim/index.js';

const ALL: CamelColor[] = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'BLACK', 'WHITE'];

describe('layout mapping', () => {
  it('16 loop spaces are distinct and on the track circle', () => {
    const pts = Array.from({ length: 16 }, (_, i) => loopPoint(i + 1));
    const keys = new Set(pts.map((p) => `${p.x.toFixed(4)},${p.z.toFixed(4)}`));
    expect(keys.size).toBe(16);
    for (const p of pts) {
      expect(Math.hypot(p.x, p.z)).toBeCloseTo(6.2, 6);
    }
  });

  it('adjacent spaces are evenly spaced along the loop', () => {
    const d = (a: number, b: number): number => {
      const pa = loopPoint(a);
      const pb = loopPoint(b);
      return Math.hypot(pa.x - pb.x, pa.z - pb.z);
    };
    const base = d(1, 2);
    for (let i = 2; i <= 16; i++) {
      const j = i === 16 ? 1 : i + 1;
      expect(d(i, j)).toBeCloseTo(base, 6);
    }
  });

  it('stack levels rise strictly; trays leave the loop correctly', () => {
    const y0 = camelTransform(5, 0, 'RED').world.y;
    const y1 = camelTransform(5, 1, 'GREEN').world.y;
    const y2 = camelTransform(5, 2, 'BLUE').world.y;
    expect(y0).toBeLessThan(y1);
    expect(y1).toBeLessThan(y2);
    // behind tray sits before space 1 along its reverse tangent
    const b = spaceAnchor(0);
    const s1 = spaceAnchor(1);
    expect(Math.hypot(b.x - s1.x, b.z - s1.z)).toBeCloseTo(1.15, 6);
    // finish tray extends past 16
    const f = spaceAnchor(18);
    const s16 = spaceAnchor(16);
    expect(Math.hypot(f.x - s16.x, f.z - s16.z)).toBeCloseTo(2.3, 6);
  });

  it('crazy camels face opposite racing camels (pi apart)', () => {
    expect(facingYaw(8, 'BLACK') - facingYaw(8, 'RED')).toBeCloseTo(Math.PI, 9);
  });

  it('tile anchor sits beside its space', () => {
    const a = tileAnchor(4);
    const s = loopPoint(4);
    const dist = Math.hypot(a.x - s.x, a.z - s.z);
    expect(dist).toBeGreaterThan(0.5);
    expect(dist).toBeLessThan(1.5);
  });
});

describe('projection adapter', () => {
  it('projectCamels covers all 7 camels exactly once with correct logic', () => {
    const s = createGame(21, 4);
    s.stacks = { 5: ['RED', 'BLACK', 'GREEN'], 9: ['BLUE'], 3: ['YELLOW', 'PURPLE', 'WHITE'] };
    const proj = projectCamels(s);
    expect(proj.map((p) => p.color).sort()).toEqual([...ALL].sort());
    const red = proj.find((p) => p.color === 'RED')!;
    expect([red.logicPos, red.level]).toEqual([5, 0]);
    const green = proj.find((p) => p.color === 'GREEN')!;
    expect([green.logicPos, green.level]).toEqual([5, 2]);
    // world matches the pure transform (single source of truth)
    const t = camelTransform(5, 2, 'GREEN');
    expect(green.world).toEqual(t.world);
    expect(green.rotY).toBeCloseTo(t.rotY, 12);
  });

  it('applyProjection pushes poses into stub views; missing view throws', () => {
    const views = new Map<CamelColor, CamelView>();
    for (const c of ALL) views.set(c, { position: { x: 0, y: 0, z: 0 }, rotationY: 0 });
    const proj = [{ color: 'RED' as CamelColor, logicPos: 7, level: 1, world: { x: 1, y: 2, z: 3 }, rotY: 0.5 }];
    applyProjection(views, proj);
    expect(views.get('RED')!.position).toEqual({ x: 1, y: 2, z: 3 });
    expect(views.get('RED')!.rotationY).toBe(0.5);
    expect(views.get('BLUE')!.position).toEqual({ x: 0, y: 0, z: 0 });
    views.delete('RED');
    expect(() => applyProjection(views, proj)).toThrow(/missing view for camel RED/);
  });

  it('full-game projection stays total: every dispatch keeps 7 posed camels', () => {
    const s = createGame(99, 3);
    let guard = 0;
    while (s.phase === 'PLAYER_TURN' && guard++ < 60) {
      const proj = projectCamels(s);
      expect(proj).toHaveLength(7);
      const ys = new Map<number, number[]>();
      for (const p of proj) {
        const arr = ys.get(p.logicPos) ?? [];
        arr.push(p.world.y);
        ys.set(p.logicPos, arr);
      }
      for (const arr of ys.values()) {
        const sorted = [...arr].sort((a, b) => a - b);
        expect(arr).toEqual(sorted); // bottom-to-top order preserved in y
      }
      const me = s.players[s.activeIdx]!.id;
      const opts = legalIntents(s, me);
      dispatch(s, me, opts[(guard * 7) % opts.length]!);
    }
  });
});
