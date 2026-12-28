// Oasis 3D v7 CameraRig unit tests:
// Orbit persistence, camera-relative ground-plane pan + arena clamping, zoom,
// presets & reset, HUD-safe viewport framing, auto-follow nudges, and shake decay.
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../src/oasis/cameraRig.js';

function stepFrames(rig: CameraRig, frames: number, dt = 1 / 60) {
  let pose = rig.step(0);
  for (let i = 0; i < frames; i++) {
    pose = rig.step(dt);
  }
  return pose;
}

describe('Oasis v7 CameraRig — orbit & pitch bounds', () => {
  it('never snaps orbit yaw back to 0 after release across 120 frames', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);

    rig.setUserControlling(true);
    rig.orbitBy(-240, 0); // targetYaw = +1.56 rad
    const expectedYaw = 240 * 0.0065;
    rig.setUserControlling(false);

    stepFrames(rig, 120, 1 / 60);
    const snap = rig.snapshot();
    expect(snap.targetYaw).toBeCloseTo(expectedYaw, 6);
    expect(snap.yaw).toBeCloseTo(expectedYaw, 4);
    expect(Math.abs(snap.yaw)).toBeGreaterThan(1.5);
  });

  it('persists negative and multi-turn yaw without decaying', () => {
    const rig = new CameraRig();
    rig.orbitBy(600, 0); // targetYaw = -3.9 rad
    const expectedYaw = -600 * 0.0065;

    stepFrames(rig, 120, 1 / 60);
    const snap = rig.snapshot();
    expect(snap.targetYaw).toBeCloseTo(expectedYaw, 6);
    expect(snap.yaw).toBeCloseTo(expectedYaw, 4);
  });

  it('clamps pitch strictly within [0.24, 1.48]', () => {
    const rig = new CameraRig();
    rig.orbitBy(0, -10000);
    expect(rig.snapshot().targetPitch).toBeCloseTo(0.24, 6);

    rig.orbitBy(0, 10000);
    expect(rig.snapshot().targetPitch).toBeCloseTo(1.48, 6);
  });
});

describe('Oasis v7 CameraRig — panning & arena clamp', () => {
  it('pans along camera-relative ground plane at yaw = 0', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);
    const dist = rig.snapshot().distance;
    const scale = dist / 720;

    // Drag right (+dx) pulls board right -> focus moves -X (-right)
    rig.panByScreenDelta(100, 0, 720);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(-100 * scale, 5);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(0, 5);

    // Drag down (+dy) pulls board down -> focus moves -Z (+forward)
    rig.panByScreenDelta(0, 50, 720);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(-100 * scale, 5);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(-50 * scale, 5);
  });

  it('pans along rotated camera-relative ground plane when orbited 90 degrees', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);
    // Rotate yaw to +pi/2: camera sits on +X looking toward -X
    // right = [cos(pi/2), -sin(pi/2)] = [0, -1]
    // forward = [-sin(pi/2), -cos(pi/2)] = [-1, 0]
    rig.orbitBy(-Math.PI / 2 / 0.0065, 0);
    stepFrames(rig, 120, 1 / 60);

    const dist = rig.snapshot().distance;
    const scale = dist / 720;

    // Drag right (+100) -> -right = [0, +1] -> focusZ increases
    rig.panByScreenDelta(100, 0, 720);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(0, 4);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(100 * scale, 4);

    // Drag down (+50) -> +forward = [-1, 0] -> focusX decreases
    rig.panByScreenDelta(0, 50, 720);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(-50 * scale, 4);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(100 * scale, 4);
  });

  it('scales panByScreenDelta with viewportHeight floor of 240 and clamps to radius <= 11', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);

    rig.panByScreenDelta(5000, 5000, 100);
    const snap = rig.snapshot();
    const radius = Math.hypot(snap.targetFocusX, snap.targetFocusZ);
    expect(radius).toBeCloseTo(11, 5);
    expect(radius).toBeLessThanOrEqual(11 + 1e-9);
  });

  it('panWorld adds directly and clamps to circular radius <= 11', () => {
    const rig = new CameraRig();
    rig.panWorld(3, -4);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(3, 6);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(-4, 6);

    rig.panWorld(30, 40);
    const snap = rig.snapshot();
    const radius = Math.hypot(snap.targetFocusX, snap.targetFocusZ);
    expect(radius).toBeCloseTo(11, 5);
    expect(radius).toBeLessThanOrEqual(11 + 1e-9);
  });

  it('panRelative moves along camera right/forward axes and clamps to radius <= 11', () => {
    const rig = new CameraRig();
    // At yaw = 0: right = [+1, 0], forward = [0, -1]
    rig.panRelative(2, 3);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(2, 6);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(-3, 6);

    // Rotate to yaw = +pi/2: right = [0, -1], forward = [-1, 0]
    rig.reset();
    stepFrames(rig, 120, 1 / 60);
    rig.orbitBy(-Math.PI / 2 / 0.0065, 0);
    stepFrames(rig, 120, 1 / 60);

    rig.panRelative(2, 3);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(-3, 4);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(-2, 4);

    rig.panRelative(50, 50);
    expect(Math.hypot(rig.snapshot().targetFocusX, rig.snapshot().targetFocusZ)).toBeLessThanOrEqual(11 + 1e-9);
  });
});

describe('Oasis v7 CameraRig — zoom, presets, reset, and focusOn', () => {
  it('clamps zoomByFactor and zoomByWheel within [9, 48]', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);

    rig.zoomByFactor(0.1);
    expect(rig.snapshot().targetDistance).toBe(9);

    rig.zoomByFactor(10);
    expect(rig.snapshot().targetDistance).toBe(48);

    rig.zoomByWheel(-10000);
    expect(rig.snapshot().targetDistance).toBe(9);

    rig.zoomByWheel(10000);
    expect(rig.snapshot().targetDistance).toBe(48);
  });

  it('applies overview, topdown, and cinematic presets while preserving yaw, and reset restores defaults', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720); // defaultDistance = 29, defaultPitch = 0.86

    rig.orbitBy(-100, 0);
    const userYaw = rig.snapshot().targetYaw;
    rig.panWorld(5, -2);

    rig.applyPreset('topdown');
    let snap = rig.snapshot();
    expect(snap.preset).toBe('topdown');
    expect(snap.targetPitch).toBeCloseTo(1.46, 5);
    expect(snap.targetDistance).toBeCloseTo(29 * 0.96, 5);
    expect(snap.targetFocusX).toBe(0);
    expect(snap.targetFocusZ).toBe(0);
    expect(snap.targetYaw).toBeCloseTo(userYaw, 6);

    rig.panWorld(4, 3);
    rig.applyPreset('cinematic');
    snap = rig.snapshot();
    expect(snap.preset).toBe('cinematic');
    expect(snap.targetPitch).toBeCloseTo(0.32, 5);
    expect(snap.targetDistance).toBeCloseTo(Math.max(13, 29 * 0.62), 5);
    expect(snap.targetFocusX).toBeCloseTo(4, 5);
    expect(snap.targetFocusZ).toBeCloseTo(3, 5);
    expect(snap.targetYaw).toBeCloseTo(userYaw, 6);

    rig.applyPreset('overview');
    snap = rig.snapshot();
    expect(snap.preset).toBe('overview');
    expect(snap.targetPitch).toBeCloseTo(0.86, 5);
    expect(snap.targetDistance).toBeCloseTo(29, 5);
    expect(snap.targetFocusX).toBe(0);
    expect(snap.targetFocusZ).toBe(0);
    expect(snap.targetYaw).toBeCloseTo(userYaw, 6);

    rig.orbitBy(-200, 30);
    rig.panWorld(6, 4);
    rig.zoomByFactor(0.5);
    rig.reset();
    stepFrames(rig, 150, 1 / 60);
    snap = rig.snapshot();
    expect(snap.preset).toBe('overview');
    expect(snap.targetYaw).toBe(0);
    expect(snap.yaw).toBeCloseTo(0, 4);
    expect(snap.pitch).toBeCloseTo(0.86, 4);
    expect(snap.distance).toBeCloseTo(29, 4);
    expect(snap.focusX).toBeCloseTo(0, 4);
    expect(snap.focusZ).toBeCloseTo(0, 4);
  });

  it('focusOn moves target focus with clamp and optionally updates distance', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);

    rig.focusOn(6, -5, 16);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(6, 5);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(-5, 5);
    expect(rig.snapshot().targetDistance).toBe(16);

    rig.focusOn(100, 0, 2);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(11, 5);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(0, 5);
    expect(rig.snapshot().targetDistance).toBe(9);
  });
});

describe('Oasis v7 CameraRig — auto-follow nudge & release', () => {
  it('restores user prior pan position instead of (0, 0) on releaseTemporaryNudge', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);

    rig.panWorld(4, -3);
    rig.nudgeToward(10, 5, 0.35);

    const nudged = rig.snapshot();
    expect(nudged.targetFocusX).toBeCloseTo(4 + (10 - 4) * 0.35, 5);
    expect(nudged.targetFocusZ).toBeCloseTo(-3 + (5 - -3) * 0.35, 5);

    // Second sequential nudge should still preserve the original pre-nudge focus (4, -3)
    rig.nudgeToward(-6, 7, 0.35);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(4 + (-6 - 4) * 0.35, 5);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(-3 + (7 - -3) * 0.35, 5);

    rig.releaseTemporaryNudge();
    const restored = rig.snapshot();
    expect(restored.targetFocusX).toBeCloseTo(4, 5);
    expect(restored.targetFocusZ).toBeCloseTo(-3, 5);
  });

  it('does not nudge when autoFollow is false', () => {
    const rig = new CameraRig();
    rig.panWorld(2, -1);
    rig.setAutoFollow(false);

    rig.nudgeToward(9, 8, 0.5);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(2, 6);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(-1, 6);

    rig.releaseTemporaryNudge();
    expect(rig.snapshot().targetFocusX).toBeCloseTo(2, 6);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(-1, 6);
  });

  it('does not nudge when userControlling is true', () => {
    const rig = new CameraRig();
    rig.panWorld(-3, 2);
    rig.setUserControlling(true);

    rig.nudgeToward(8, 8, 0.5);
    expect(rig.snapshot().targetFocusX).toBeCloseTo(-3, 6);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(2, 6);
  });

  it('cancels saved nudge when user pans or orbits while nudged', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);

    rig.panWorld(4, -3);
    rig.nudgeToward(10, 5, 0.35);

    // User pans while nudged -> user now owns the camera
    rig.panWorld(1, 2);
    const userOwnedX = rig.snapshot().targetFocusX;
    const userOwnedZ = rig.snapshot().targetFocusZ;

    rig.releaseTemporaryNudge();
    expect(rig.snapshot().targetFocusX).toBeCloseTo(userOwnedX, 6);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(userOwnedZ, 6);

    // Same when user orbits while nudged
    rig.nudgeToward(-8, -6, 0.4);
    const nudgedX = rig.snapshot().targetFocusX;
    const nudgedZ = rig.snapshot().targetFocusZ;
    rig.orbitBy(50, 0);

    rig.releaseTemporaryNudge();
    expect(rig.snapshot().targetFocusX).toBeCloseTo(nudgedX, 6);
    expect(rig.snapshot().targetFocusZ).toBeCloseTo(nudgedZ, 6);
  });
});

describe('Oasis v7 CameraRig — viewport framing & HUD-safe viewOffsetY', () => {
  it('returns non-zero viewOffsetY while keeping orbit pivot at (0, 0)', () => {
    const rig = new CameraRig();
    const landscape = rig.configureViewport(1280, 720);
    expect(landscape.mode).toBe('landscape');
    expect(landscape.fov).toBe(38);
    expect(landscape.viewOffsetY).toBeGreaterThan(0);
    expect(landscape.viewOffsetY).toBeCloseTo(720 * 0.075, 4);

    const poseL = rig.step(1 / 60);
    expect(poseL.lookX).toBe(0);
    expect(poseL.lookY).toBeCloseTo(0.25, 6);
    expect(poseL.lookZ).toBe(0);

    const portrait = rig.configureViewport(390, 844);
    expect(portrait.mode).toBe('portrait');
    expect(portrait.fov).toBe(44);
    expect(portrait.viewOffsetY).toBeGreaterThan(0);
    expect(portrait.viewOffsetY).toBeCloseTo(844 * 0.055, 4);

    stepFrames(rig, 120, 1 / 60);
    const poseP = rig.step(1 / 60);
    expect(poseP.lookX).toBeCloseTo(0, 6);
    expect(poseP.lookY).toBeCloseTo(0.25, 6);
    expect(poseP.lookZ).toBeCloseTo(0, 6);
  });

  it('does not clobber user pan, orbit, pitch, or zoom on minor resizes', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);

    rig.orbitBy(-120, 40);
    rig.panWorld(4.5, -2.5);
    rig.zoomByFactor(0.7);
    const before = rig.snapshot();

    // Minor resize within aspect delta <= 0.08 (1280/720=1.778 vs 1250/710=1.761, diff=0.017)
    rig.configureViewport(1250, 710);
    const after = rig.snapshot();

    expect(after.targetYaw).toBeCloseTo(before.targetYaw, 6);
    expect(after.targetPitch).toBeCloseTo(before.targetPitch, 6);
    expect(after.targetDistance).toBeCloseTo(before.targetDistance, 6);
    expect(after.targetFocusX).toBeCloseTo(before.targetFocusX, 6);
    expect(after.targetFocusZ).toBeCloseTo(before.targetFocusZ, 6);
  });
});

describe('Oasis v7 CameraRig — micro camera shake & pose math', () => {
  it('applies shake offset and decays cleanly back to exact zero', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);
    const baseline = rig.step(1 / 60);

    rig.addShake(0.6, 0.25);
    const during = rig.step(0.02);
    const offsetDuring = Math.hypot(
      during.camX - baseline.camX,
      during.camY - baseline.camY,
      during.camZ - baseline.camZ,
    );
    expect(offsetDuring).toBeGreaterThan(0.05);

    // Step past the 0.25s shake duration
    let after = during;
    for (let i = 0; i < 30; i++) {
      after = rig.step(1 / 60);
    }
    expect(after.camX).toBeCloseTo(baseline.camX, 10);
    expect(after.camY).toBeCloseTo(baseline.camY, 10);
    expect(after.camZ).toBeCloseTo(baseline.camZ, 10);
    expect(after.lookX).toBeCloseTo(baseline.lookX, 10);
    expect(after.lookY).toBeCloseTo(baseline.lookY, 10);
    expect(after.lookZ).toBeCloseTo(baseline.lookZ, 10);
  });

  it('computes exact spherical camera pose and returns defensive snapshot copies', () => {
    const rig = new CameraRig();
    rig.configureViewport(1280, 720);
    rig.orbitBy(-100, 20);
    rig.panWorld(3, -2);
    const pose = stepFrames(rig, 180, 1 / 60);
    const snap = rig.snapshot();

    const hr = Math.cos(snap.pitch) * snap.distance;
    expect(pose.camX).toBeCloseTo(snap.focusX + Math.sin(snap.yaw) * hr, 6);
    expect(pose.camY).toBeCloseTo(0.25 + Math.sin(snap.pitch) * snap.distance, 6);
    expect(pose.camZ).toBeCloseTo(snap.focusZ + Math.cos(snap.yaw) * hr, 6);
    expect(pose.lookX).toBeCloseTo(snap.focusX, 6);
    expect(pose.lookY).toBeCloseTo(0.25, 6);
    expect(pose.lookZ).toBeCloseTo(snap.focusZ, 6);

    // Mutating snapshot must not affect internal state
    snap.yaw = 999;
    snap.targetFocusX = 999;
    expect(rig.snapshot().yaw).not.toBe(999);
    expect(rig.snapshot().targetFocusX).not.toBe(999);
  });
});
