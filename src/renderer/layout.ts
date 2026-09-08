// Logical track -> world mapping. PURE MATH — no three.js here, unit-testable.
// Single source of truth for every world transform; three.js only consumes it.
// Units: meters-ish. Track: circle radius R, 16 spaces, space 1 at angle A0.
import type { CamelColor } from '../sim/index.js';
import { isRacing } from '../sim/index.js';

export interface Vec3 { x: number; y: number; z: number }

export const TRACK_R = 6.2;
export const ANGLE_0 = Math.PI / 2; // space 1 at +Z (near default camera)
export const STEP = (Math.PI * 2) / 16;
export const SPACE_Y = 0.0;
export const STACK_BASE_Y = 0.14;
export const STACK_DY = 0.5;
export const TRAY_SPACING = 1.15;

const angleOf = (pos: number): number => ANGLE_0 + (pos - 1) * STEP;

/** Center of a loop space 1..16. */
export function loopPoint(pos: number): Vec3 {
  const a = angleOf(pos);
  return { x: TRACK_R * Math.cos(a), y: SPACE_Y, z: TRACK_R * Math.sin(a) };
}

/** Unit tangent of travel (increasing pos) at a loop space. */
export function loopTangent(pos: number): Vec3 {
  const a = angleOf(pos);
  return { x: -Math.sin(a), y: 0, z: Math.cos(a) };
}

/** Anchor for any logical position: loop for 1..16, trays otherwise. */
export function spaceAnchor(pos: number): Vec3 {
  if (pos >= 1 && pos <= 16) return loopPoint(pos);
  if (pos < 1) {
    const p1 = loopPoint(1);
    const t = loopTangent(1);
    const k = 1 - pos;
    return { x: p1.x - t.x * k * TRAY_SPACING, y: SPACE_Y, z: p1.z - t.z * k * TRAY_SPACING };
  }
  const p16 = loopPoint(16);
  const t16 = loopTangent(16);
  const k = pos - 16;
  return { x: p16.x + t16.x * k * TRAY_SPACING, y: SPACE_Y, z: p16.z + t16.z * k * TRAY_SPACING };
}

/** Yaw (radians) facing travel direction; crazy camels face opposite. */
export function facingYaw(pos: number, color: CamelColor): number {
  const t = pos >= 1 && pos <= 16 ? loopTangent(pos) : pos < 1
    ? { x: -loopTangent(1).x, y: 0, z: -loopTangent(1).z }
    : loopTangent(16);
  const yaw = Math.atan2(t.x, t.z);
  return isRacing(color) ? yaw : yaw + Math.PI;
}

/** World transform for one camel given logical (space, stack level). */
export function camelTransform(pos: number, level: number, color: CamelColor): { world: Vec3; rotY: number } {
  const a = spaceAnchor(pos);
  const jx = (((level * 37) % 5) - 2) * 0.02;
  const jz = (((level * 53) % 5) - 2) * 0.02;
  return {
    world: { x: a.x + jx, y: STACK_BASE_Y + level * STACK_DY, z: a.z + jz },
    rotY: facingYaw(pos, color),
  };
}

/** Flat tile anchor on a loop space (offset aside so the stack stays visible). */
export function tileAnchor(pos: number): Vec3 {
  const a = loopPoint(pos);
  const t = loopTangent(pos);
  // perpendicular offset
  return { x: a.x + -t.z * 0.95, y: 0.03, z: a.z + t.x * 0.95 };
}

export const PYRAMID_ANCHOR: Vec3 = { x: 0, y: 0, z: 0 };

/** Dice-tent anchors: arc around the pyramid (index 0..5). */
export function tentAnchor(i: number): Vec3 {
  const a = Math.PI * 0.15 + i * (Math.PI * 1.7) / 5;
  return { x: 2.3 * Math.cos(a), y: 0, z: 2.3 * Math.sin(a) };
}

/** Leg-bet pile anchors per racing color index 0..4. */
export function legPileAnchor(i: number): Vec3 {
  const a = Math.PI * 1.15 + i * 0.22;
  return { x: 3.6 * Math.cos(a), y: 0, z: 3.6 * Math.sin(a) };
}

export const OVERALL_WIN_ANCHOR: Vec3 = { x: -3.4, y: 0, z: -3.4 };
export const OVERALL_LOSE_ANCHOR: Vec3 = { x: 3.4, y: 0, z: -3.4 };
export const PYRAMID_TICKET_ANCHOR: Vec3 = { x: 0, y: 0, z: -3.2 };

/** Player placard/coin anchors around the table. */
export function playerAnchor(i: number, n: number): Vec3 {
  const a = Math.PI * 0.5 + (i / Math.max(n, 1)) * Math.PI * 2;
  return { x: 9.6 * Math.cos(a), y: 0, z: 9.6 * Math.sin(a) };
}

/** Start-player marker anchor (beside space 1). */
export function startMarkerAnchor(): Vec3 {
  const p1 = loopPoint(1);
  return { x: p1.x * 1.18, y: 0, z: p1.z * 1.18 };
}

/** Finish arch anchor (between space 16 and space 1). */
export function finishAnchor(): Vec3 {
  const a = ANGLE_0 - STEP / 2;
  return { x: TRACK_R * Math.cos(a), y: 0, z: TRACK_R * Math.sin(a) };
}
