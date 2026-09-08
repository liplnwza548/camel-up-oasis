// Event-driven synth audio: original WebAudio beeps, zero assets, zero copies.
// Autoplay-safe: context resumes on first gesture; every call is guarded and
// no-ops when audio is unavailable (headless) or muted. Never blocks gameplay.
export type AudioName =
  | 'shake' | 'die' | 'hop' | 'step' | 'land' | 'tileGood' | 'tileBad'
  | 'card' | 'coin' | 'score' | 'fanfare' | 'error' | 'ui';

const MUTE_KEY = 'cu-muted';

export class AudioEngine {
  muted = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
    const resume = (): void => {
      this.ensure();
    };
    try {
      window.addEventListener('pointerdown', resume, { once: true });
      window.addEventListener('keydown', resume, { once: true });
    } catch {
      /* non-DOM (tests) */
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  /** Best-effort context creation. Returns false when audio is impossible. */
  ensure(): boolean {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      return true;
    }
    try {
      const AC = window.AudioContext
        ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.4);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      return true;
    } catch {
      this.ctx = null;
      return false;
    }
  }

  play(name: AudioName): void {
    if (this.muted) return;
    try {
      if (!this.ensure() || !this.ctx || !this.master) return;
      const t0 = this.ctx.currentTime;
      switch (name) {
        case 'shake': this.noise(t0, 0.28, 900, 0.5); break;
        case 'die': this.noise(t0, 0.09, 2400, 0.7); this.tone(t0, 660, 0.07, 0.25); break;
        case 'hop': this.tone(t0, 420, 0.09, 0.3); this.tone(t0 + 0.07, 560, 0.09, 0.25); break;
        case 'step': this.noise(t0, 0.04, 1400, 0.22); break;
        case 'land': this.noise(t0, 0.12, 500, 0.6); this.tone(t0, 140, 0.12, 0.4); break;
        case 'tileGood': this.tone(t0, 523, 0.1, 0.3); this.tone(t0 + 0.09, 784, 0.14, 0.3); break;
        case 'tileBad': this.tone(t0, 392, 0.12, 0.3); this.tone(t0 + 0.1, 262, 0.18, 0.3); break;
        case 'card': this.noise(t0, 0.05, 3200, 0.35); break;
        case 'coin': this.tone(t0, 988, 0.07, 0.25); this.tone(t0 + 0.06, 1319, 0.12, 0.25); break;
        case 'score': [523, 659, 784, 1047].forEach((f, i) => this.tone(t0 + i * 0.09, f, 0.12, 0.3)); break;
        case 'fanfare': [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(t0 + i * 0.11, f, 0.16, 0.32)); break;
        case 'error': this.tone(t0, 160, 0.2, 0.35); break;
        case 'ui': this.tone(t0, 700, 0.04, 0.15); break;
      }
    } catch {
      /* audio must never break the game */
    }
  }

  private tone(at: number, freq: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g);
    g.connect(this.master!);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private noise(at: number, dur: number, cutoff: number, vol: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master!);
    src.start(at);
    src.stop(at + dur + 0.02);
  }
}
