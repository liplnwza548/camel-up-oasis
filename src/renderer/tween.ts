// Minimal pooled tween engine. No per-frame allocation (freelist of actives;
// onUpdate closures are bounded: a few per presentation, never per frame).
export type Ease = (k: number) => number;
export const easeInOut: Ease = (k) => (k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2);
export const easeOut: Ease = (k) => 1 - (1 - k) ** 3;
export const easeLinear: Ease = (k) => k;

export interface TweenHandle {
  readonly done: boolean;
  cancel(): void;
  finish(): void;
}

interface Active {
  t: number;
  dur: number;
  ease: Ease;
  onUpdate: (k: number) => void;
  onDone: (() => void) | null;
  handle: TweenHandleImpl;
  alive: boolean;
}

class TweenHandleImpl implements TweenHandle {
  done = false;
  constructor(private active: Active | null) {}
  rebind(a: Active | null): void {
    this.active = a;
    this.done = false;
  }
  cancel(): void {
    if (this.active) this.active.alive = false;
    this.done = true;
  }
  finish(): void {
    const a = this.active;
    if (a && a.alive) {
      a.alive = false;
      try {
        a.onUpdate(1);
      } finally {
        a.onDone?.();
      }
    }
    this.done = true;
  }
}

export class TweenEngine {
  private active: Active[] = [];
  private pool: Active[] = [];

  add(durMs: number, onUpdate: (k: number) => void, ease: Ease = easeInOut, onDone: (() => void) | null = null): TweenHandle {
    const a: Active = this.pool.pop() ?? {
      t: 0, dur: 0, ease: easeInOut, onUpdate: () => undefined, onDone: null,
      handle: null as unknown as TweenHandleImpl, alive: false,
    };
    a.t = 0;
    a.dur = Math.max(1, durMs);
    a.ease = ease;
    a.onUpdate = onUpdate;
    a.onDone = onDone;
    a.alive = true;
    if (!a.handle) a.handle = new TweenHandleImpl(a);
    else a.handle.rebind(a);
    this.active.push(a);
    // Zero-duration (reduced motion) resolves on next update, never instantly,
    // so async sequencing stays uniform.
    return a.handle;
  }

  update(dtMs: number): void {
    if (this.active.length === 0) return;
    const dt = Math.min(Math.max(dtMs, 0), 250);
    for (let i = this.active.length - 1; i >= 0; i--) {
      const a = this.active[i]!;
      if (!a.alive) {
        this.release(i);
        continue;
      }
      a.t += dt;
      const k = Math.min(a.t / a.dur, 1);
      a.onUpdate(a.ease(k));
      if (k >= 1) {
        a.alive = false;
        const cb = a.onDone;
        this.release(i);
        a.handle.done = true;
        cb?.();
      }
    }
  }

  /** Complete every live tween instantly (skip semantics). */
  finishAll(): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const a = this.active[i]!;
      a.handle.finish();
    }
    this.active.length = 0;
  }

  cancelAll(): void {
    for (const a of this.active) {
      a.alive = false;
      a.handle.done = true;
      this.pool.push(a);
    }
    this.active.length = 0;
  }

  get alive(): number {
    return this.active.length;
  }

  private release(i: number): void {
    const [a] = this.active.splice(i, 1);
    a!.onUpdate = () => undefined;
    a!.onDone = null;
    this.pool.push(a!);
  }
}
