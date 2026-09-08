// Pooled dust-puff FX: fixed pool, shared geometry/material/texture, reused
// temp vectors — zero allocation in update(). Restrained by design.
import * as THREE from 'three';

function puffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(232,217,174,0.85)');
  grad.addColorStop(1, 'rgba(232,217,174,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Puff {
  sprite: THREE.Sprite;
  alive: boolean;
  t: number;
  dur: number;
  vy: number;
}

const POOL_N = 24;
const TMP = new THREE.Vector3();

export class DustPool {
  private puffs: Puff[] = [];
  /** Peak concurrent puffs since reset (perf telemetry). */
  peak = 0;
  private live = 0;

  constructor(private scene: THREE.Scene) {
    const tex = puffTexture();
    for (let i = 0; i < POOL_N; i++) {
      const m = new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: 0, depthWrite: false,
      });
      const sprite = new THREE.Sprite(m);
      sprite.visible = false;
      sprite.scale.setScalar(0.6);
      scene.add(sprite);
      this.puffs.push({ sprite, alive: false, t: 0, dur: 0.5, vy: 1.2 });
    }
  }

  spawn(x: number, y: number, z: number, n = 3, color = '#e8d9ae'): void {
    for (let k = 0; k < n; k++) {
      const p = this.puffs.find((q) => !q.alive);
      if (!p) return; // pool exhausted: drop (restraint over excess)
      p.alive = true;
      p.t = 0;
      p.dur = 0.45 + (k % 3) * 0.08;
      p.vy = 1.0 + (k % 4) * 0.25;
      p.sprite.visible = true;
      p.sprite.position.set(x + (k % 2 ? 0.18 : -0.18), y + 0.1, z + (k % 3 ? 0.12 : -0.12));
      (p.sprite.material as THREE.SpriteMaterial).color.set(color);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.7;
      p.sprite.scale.setScalar(0.45);
      this.live += 1;
      if (this.live > this.peak) this.peak = this.live;
    }
  }

  update(dtMs: number): void {
    const dt = Math.min(Math.max(dtMs, 0), 100) / 1000;
    for (const p of this.puffs) {
      if (!p.alive) continue;
      p.t += dt;
      const k = p.t / p.dur;
      if (k >= 1) {
        p.alive = false;
        p.sprite.visible = false;
        this.live -= 1;
        continue;
      }
      TMP.copy(p.sprite.position);
      TMP.y += p.vy * dt;
      p.sprite.position.copy(TMP);
      p.sprite.scale.setScalar(0.45 + k * 0.9);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.7 * (1 - k);
    }
  }

  /** Instantly clear (skip path). */
  clear(): void {
    for (const p of this.puffs) {
      p.alive = false;
      p.sprite.visible = false;
    }
    this.live = 0;
  }

  resetPeak(): void {
    this.peak = 0;
  }
}
