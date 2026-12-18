export type HapticPattern = 'tap' | 'roll' | 'stack' | 'tile' | 'coin' | 'victory' | 'warn';

const PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 12,
  roll: [14, 36, 18, 36, 24],
  stack: [18, 28, 28],
  tile: 26,
  coin: [10, 18, 14],
  victory: [22, 55, 22, 55, 45],
  warn: [32, 45, 32],
};

const GESTURE_EVENTS = ['pointerdown', 'touchstart', 'keydown', 'click'] as const;

type NavigatorWithActivation = Navigator & {
  userActivation?: { hasBeenActive?: boolean };
};

/** Tiny wrapper over the Vibration API; silently no-ops where unsupported or pre-gesture. */
export class OasisHaptics {
  private enabled: boolean;
  private lastTap = 0;
  private gestureUnlocked = false;

  constructor(enabled: boolean) {
    this.enabled = enabled;
    if (this.hasUserActivation()) {
      this.gestureUnlocked = true;
    } else if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const unlock = (ev?: Event): void => {
        if (ev && 'isTrusted' in ev && ev.isTrusted === false) return;
        this.gestureUnlocked = true;
        for (const evt of GESTURE_EVENTS) {
          window.removeEventListener(evt, unlock, true);
        }
      };
      for (const evt of GESTURE_EVENTS) {
        window.addEventListener(evt, unlock, { capture: true, passive: true });
      }
    }
  }

  private getUserActivation(): { hasBeenActive?: boolean } | undefined {
    if (typeof navigator === 'undefined') return undefined;
    return (navigator as NavigatorWithActivation).userActivation;
  }

  private hasUserActivation(): boolean {
    return Boolean(this.getUserActivation()?.hasBeenActive);
  }

  private isGestureUnlocked(): boolean {
    const ua = this.getUserActivation();
    if (ua !== undefined) {
      if (ua.hasBeenActive) {
        this.gestureUnlocked = true;
        return true;
      }
      return false;
    }
    return this.gestureUnlocked;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public pulse(pattern: HapticPattern): void {
    if (!this.enabled) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (!this.isGestureUnlocked()) return;
    if (pattern === 'tap') {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - this.lastTap < 45) return;
      this.lastTap = now;
    }
    try {
      navigator.vibrate(PATTERNS[pattern]);
    } catch {
      /* some browsers throw when vibration is blocked */
    }
  }
}
