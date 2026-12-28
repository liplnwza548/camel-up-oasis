// Pure math 3D tabletop camera rig for Camel Up Oasis (no DOM / Three.js imports).
// Manages orbit, ground-plane pan, zoom, presets, HUD-safe viewport framing,
// temporary auto-follow nudges, and micro camera shake.

export type CameraPreset = 'overview' | 'topdown' | 'cinematic';

export interface CameraRigState {
  yaw: number;
  targetYaw: number;
  pitch: number;
  targetPitch: number;
  distance: number;
  targetDistance: number;
  focusX: number;
  targetFocusX: number;
  focusZ: number;
  targetFocusZ: number;
  preset: CameraPreset;
  autoFollow: boolean;
  userControlling: boolean;
}

export interface CameraViewportResult {
  mode: 'portrait' | 'landscape';
  fov: number;
  viewOffsetY: number;
}

export interface CameraPose {
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
}

const MIN_PITCH = 0.24;
const MAX_PITCH = 1.48;
const MIN_DISTANCE = 9;
const MAX_DISTANCE = 48;
const MAX_FOCUS_RADIUS = 11;
const LOOK_Y = 0.25;
const ORBIT_YAW_SPEED = 0.0065;
const ORBIT_PITCH_SPEED = 0.005;
const WHEEL_ZOOM_SPEED = 0.015;
const DAMPING_RATE = 9;
const DEFAULT_LANDSCAPE_DISTANCE = 29;
const DEFAULT_LANDSCAPE_PITCH = 0.86;
const DEFAULT_PORTRAIT_PITCH = 0.88;
const ASPECT_RESET_THRESHOLD = 0.08;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function clampFocus(x: number, z: number): [number, number] {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeZ = Number.isFinite(z) ? z : 0;
  const radius = Math.hypot(safeX, safeZ);
  if (radius <= MAX_FOCUS_RADIUS) {
    return [safeX, safeZ];
  }
  const scale = MAX_FOCUS_RADIUS / radius;
  return [safeX * scale, safeZ * scale];
}

function wrapAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  const twoPi = Math.PI * 2;
  let wrapped = (angle + Math.PI) % twoPi;
  if (wrapped < 0) wrapped += twoPi;
  return wrapped - Math.PI;
}

export class CameraRig {
  private mode: 'portrait' | 'landscape' = 'landscape';
  private lastMode: 'portrait' | 'landscape' | null = null;
  private lastAspect = 0;

  private defaultDistance = DEFAULT_LANDSCAPE_DISTANCE;
  private defaultPitch = DEFAULT_LANDSCAPE_PITCH;

  private yaw = 0;
  private targetYaw = 0;
  private pitch = DEFAULT_LANDSCAPE_PITCH;
  private targetPitch = DEFAULT_LANDSCAPE_PITCH;
  private distance = DEFAULT_LANDSCAPE_DISTANCE;
  private targetDistance = DEFAULT_LANDSCAPE_DISTANCE;
  private focusX = 0;
  private targetFocusX = 0;
  private focusZ = 0;
  private targetFocusZ = 0;

  private preset: CameraPreset = 'overview';
  private autoFollow = true;
  private userControlling = false;

  private savedNudgeFocus: { x: number; z: number } | null = null;

  private shakeIntensity = 0;
  private shakeDuration = 0;
  private shakeElapsed = 0;
  private shakePhase = 0;

  configureViewport(width: number, height: number): CameraViewportResult {
    const safeW = Math.max(1, Number.isFinite(width) ? width : 1);
    const safeH = Math.max(1, Number.isFinite(height) ? height : 1);
    const aspect = safeW / safeH;
    const mode: 'portrait' | 'landscape' = aspect < 0.95 ? 'portrait' : 'landscape';
    const fov = mode === 'portrait' ? 44 : 38;
    const viewOffsetY = mode === 'portrait' ? safeH * 0.055 : safeH * 0.075;

    const nextDefaultDistance = clamp(
      mode === 'portrait'
        ? Math.max(27, 19.5 / Math.max(0.42, aspect))
        : DEFAULT_LANDSCAPE_DISTANCE,
      MIN_DISTANCE,
      MAX_DISTANCE,
    );
    const nextDefaultPitch =
      mode === 'portrait' ? DEFAULT_PORTRAIT_PITCH : DEFAULT_LANDSCAPE_PITCH;

    const isFirstCall = this.lastMode === null;
    const modeChanged = this.lastMode !== mode;
    const significantAspectChange = Math.abs(aspect - this.lastAspect) > ASPECT_RESET_THRESHOLD;

    this.mode = mode;
    this.defaultDistance = nextDefaultDistance;
    this.defaultPitch = nextDefaultPitch;

    if (isFirstCall || modeChanged || significantAspectChange) {
      this.targetDistance = nextDefaultDistance;
      this.targetPitch = nextDefaultPitch;
      if (isFirstCall) {
        this.distance = nextDefaultDistance;
        this.pitch = nextDefaultPitch;
      }
      this.lastMode = mode;
      this.lastAspect = aspect;
    }

    return { mode, fov, viewOffsetY };
  }

  orbitBy(deltaX: number, deltaY: number): void {
    if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
    this.clearSavedNudge();
    this.targetYaw -= deltaX * ORBIT_YAW_SPEED;
    this.targetPitch = clamp(
      this.targetPitch + deltaY * ORBIT_PITCH_SPEED,
      MIN_PITCH,
      MAX_PITCH,
    );
  }

  panByScreenDelta(deltaX: number, deltaY: number, viewportHeight: number): void {
    if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
    this.clearSavedNudge();
    const safeHeight = Math.max(240, Number.isFinite(viewportHeight) ? viewportHeight : 240);
    const scale = this.distance / safeHeight;
    const yaw = this.targetYaw;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);

    // Grab-and-drag: dragging pointer right shifts board right (focus moves -right);
    // dragging pointer down shifts board down (focus moves +forward).
    const dx = (-deltaX * rightX + deltaY * forwardX) * scale;
    const dz = (-deltaX * rightZ + deltaY * forwardZ) * scale;
    [this.targetFocusX, this.targetFocusZ] = clampFocus(
      this.targetFocusX + dx,
      this.targetFocusZ + dz,
    );
  }

  panWorld(dx: number, dz: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return;
    this.clearSavedNudge();
    [this.targetFocusX, this.targetFocusZ] = clampFocus(
      this.targetFocusX + dx,
      this.targetFocusZ + dz,
    );
  }

  panRelative(right: number, forward: number): void {
    if (!Number.isFinite(right) || !Number.isFinite(forward)) return;
    this.clearSavedNudge();
    const yaw = this.targetYaw;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);

    const dx = right * rightX + forward * forwardX;
    const dz = right * rightZ + forward * forwardZ;
    [this.targetFocusX, this.targetFocusZ] = clampFocus(
      this.targetFocusX + dx,
      this.targetFocusZ + dz,
    );
  }

  zoomByFactor(factor: number): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    this.targetDistance = clamp(this.targetDistance * factor, MIN_DISTANCE, MAX_DISTANCE);
  }

  zoomByWheel(deltaY: number): void {
    if (!Number.isFinite(deltaY)) return;
    this.targetDistance = clamp(
      this.targetDistance + deltaY * WHEEL_ZOOM_SPEED,
      MIN_DISTANCE,
      MAX_DISTANCE,
    );
  }

  applyPreset(preset: CameraPreset): void {
    this.clearSavedNudge();
    this.preset = preset;
    switch (preset) {
      case 'overview':
        this.targetPitch = this.mode === 'portrait' ? DEFAULT_PORTRAIT_PITCH : DEFAULT_LANDSCAPE_PITCH;
        this.targetDistance = clamp(this.defaultDistance, MIN_DISTANCE, MAX_DISTANCE);
        this.targetFocusX = 0;
        this.targetFocusZ = 0;
        break;
      case 'topdown':
        this.targetPitch = 1.46;
        this.targetDistance = clamp(this.defaultDistance * 0.96, MIN_DISTANCE, MAX_DISTANCE);
        this.targetFocusX = 0;
        this.targetFocusZ = 0;
        break;
      case 'cinematic':
        this.targetPitch = 0.32;
        this.targetDistance = clamp(
          Math.max(13, this.defaultDistance * 0.62),
          MIN_DISTANCE,
          MAX_DISTANCE,
        );
        break;
    }
  }

  reset(): void {
    this.clearSavedNudge();
    this.yaw = wrapAngle(this.yaw);
    this.targetYaw = 0;
    this.targetPitch = this.defaultPitch;
    this.targetDistance = clamp(this.defaultDistance, MIN_DISTANCE, MAX_DISTANCE);
    this.targetFocusX = 0;
    this.targetFocusZ = 0;
    this.preset = 'overview';
  }

  focusOn(x: number, z: number, distance?: number): void {
    this.clearSavedNudge();
    [this.targetFocusX, this.targetFocusZ] = clampFocus(x, z);
    if (distance !== undefined && Number.isFinite(distance)) {
      this.targetDistance = clamp(distance, MIN_DISTANCE, MAX_DISTANCE);
    }
  }

  nudgeToward(x: number, z: number, weight = 0.35): void {
    if (!this.autoFollow || this.userControlling) return;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    if (!this.savedNudgeFocus) {
      this.savedNudgeFocus = { x: this.targetFocusX, z: this.targetFocusZ };
    }
    const w = clamp(weight, 0, 1);
    const base = this.savedNudgeFocus;
    const nx = base.x + (x - base.x) * w;
    const nz = base.z + (z - base.z) * w;
    [this.targetFocusX, this.targetFocusZ] = clampFocus(nx, nz);
  }

  releaseTemporaryNudge(): void {
    if (!this.savedNudgeFocus) return;
    if (this.userControlling) {
      this.savedNudgeFocus = null;
      return;
    }
    const { x, z } = this.savedNudgeFocus;
    this.savedNudgeFocus = null;
    [this.targetFocusX, this.targetFocusZ] = clampFocus(x, z);
  }

  setAutoFollow(enabled: boolean): void {
    this.autoFollow = Boolean(enabled);
  }

  setUserControlling(active: boolean): void {
    this.userControlling = Boolean(active);
  }

  addShake(intensity: number, durationSec = 0.28): void {
    if (!Number.isFinite(intensity) || intensity <= 0) return;
    const dur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0.28;
    const activeRemaining =
      this.shakeDuration > 0 && this.shakeElapsed < this.shakeDuration
        ? this.shakeIntensity * (1 - this.shakeElapsed / this.shakeDuration)
        : 0;
    this.shakeIntensity = Math.max(activeRemaining, intensity);
    this.shakeDuration = dur;
    this.shakeElapsed = 0;
  }

  step(dt: number): CameraPose {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const alpha = safeDt > 0 ? 1 - Math.exp(-DAMPING_RATE * safeDt) : 0;

    this.yaw += (this.targetYaw - this.yaw) * alpha;
    this.pitch += (this.targetPitch - this.pitch) * alpha;
    this.distance += (this.targetDistance - this.distance) * alpha;
    this.focusX += (this.targetFocusX - this.focusX) * alpha;
    this.focusZ += (this.targetFocusZ - this.focusZ) * alpha;

    let shakeX = 0;
    let shakeY = 0;
    let shakeZ = 0;
    if (this.shakeDuration > 0 && this.shakeIntensity > 0) {
      this.shakeElapsed += safeDt;
      this.shakePhase += safeDt;
      if (this.shakeElapsed >= this.shakeDuration) {
        this.shakeIntensity = 0;
        this.shakeDuration = 0;
        this.shakeElapsed = 0;
      } else {
        const progress = this.shakeElapsed / this.shakeDuration;
        const decay = (1 - progress) * (1 - progress);
        const amp = this.shakeIntensity * decay;
        shakeX = Math.sin(this.shakePhase * 62.0 + 0.7) * amp;
        shakeY = Math.cos(this.shakePhase * 79.0 + 1.3) * amp * 0.65;
        shakeZ = Math.sin(this.shakePhase * 53.0 + 2.1) * amp * 0.5;
      }
    }

    const hr = Math.cos(this.pitch) * this.distance;
    const camX = this.focusX + Math.sin(this.yaw) * hr + shakeX;
    const camY = LOOK_Y + Math.sin(this.pitch) * this.distance + shakeY;
    const camZ = this.focusZ + Math.cos(this.yaw) * hr + shakeZ;
    const lookX = this.focusX + shakeX * 0.4;
    const lookY = LOOK_Y + shakeY * 0.4;
    const lookZ = this.focusZ + shakeZ * 0.4;

    return { camX, camY, camZ, lookX, lookY, lookZ };
  }

  snapshot(): CameraRigState {
    return {
      yaw: this.yaw,
      targetYaw: this.targetYaw,
      pitch: this.pitch,
      targetPitch: this.targetPitch,
      distance: this.distance,
      targetDistance: this.targetDistance,
      focusX: this.focusX,
      targetFocusX: this.targetFocusX,
      focusZ: this.focusZ,
      targetFocusZ: this.targetFocusZ,
      preset: this.preset,
      autoFollow: this.autoFollow,
      userControlling: this.userControlling,
    };
  }

  private clearSavedNudge(): void {
    this.savedNudgeFocus = null;
  }
}
