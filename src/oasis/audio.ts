import type { Side } from '../sim/index.js';

export const AUDIO_SFX_NAMES = [
  'sfx-pyramid-shake',
  'sfx-die-rattle',
  'sfx-die-land',
  'sfx-die-pop',
  'sfx-die-bounce',
  'sfx-camel-step',
  'sfx-stack-land',
  'sfx-tile-place',
  'sfx-tile-cheer',
  'sfx-tile-boo',
  'sfx-coin',
  'sfx-card-slide',
  'sfx-leg-bet',
  'sfx-leg-end',
  'sfx-victory',
  'sfx-crazy-twist',
  'sfx-ui-click',
  'sfx-ui-tab',
] as const;

export type SfxName = (typeof AUDIO_SFX_NAMES)[number];

/** v6.2 dynamic pitch scaling: 1.0x -> 1.08x -> 1.16x for consecutive camel steps. */
export function camelStepRate(stepIndex: number): number {
  const n = Number.isFinite(stepIndex) ? Math.trunc(stepIndex) : 0;
  const idx = Math.max(0, Math.min(5, n));
  return Number((1 + idx * 0.08).toFixed(2));
}

/** v6.2 coin rattle: one bright coin tick per coin actually won (1..12 ticks). */
export function coinTickCount(delta: number): number {
  const safe = Number.isFinite(delta) ? Math.max(1, delta) : 1;
  return Math.max(1, Math.min(12, Math.round(safe)));
}

const ALL_ASSETS: readonly string[] = ['bgm-oasis', 'amb-oasis', ...AUDIO_SFX_NAMES];

const STORAGE_KEY = 'cu-oasis-audio-v1';

export interface AudioPrefs {
  muted: boolean;
  sfxVol: number;
  bgmVol: number;
  haptics: boolean;
}

const DEFAULT_PREFS: AudioPrefs = { muted: false, sfxVol: 0.82, bgmVol: 0.48, haptics: true };

// Warm desert Hijaz-pentatonic melody notes (Hz) for offline procedural BGM fallback
const DESERT_MELODY: readonly (number | null)[] = [
  293.66, null, 349.23, 440.00, 466.16, null, 440.00, 349.23,
  392.00, null, 349.23, 311.13, 293.66, null, null, null,
  440.00, null, 466.16, 587.33, 523.25, null, 466.16, 440.00,
  392.00, 440.00, 349.23, 311.13, 293.66, null, 220.00, null,
];
const DESERT_BASS: readonly (number | null)[] = [
  146.83, null, null, null, 110.00, null, null, null,
  130.81, null, null, null, 146.83, null, 110.00, null,
];

function clamp01(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
}

function loadPrefs(): AudioPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
    return {
      muted: parsed.muted === true,
      sfxVol: clamp01(parsed.sfxVol, DEFAULT_PREFS.sfxVol),
      bgmVol: clamp01(parsed.bgmVol, DEFAULT_PREFS.bgmVol),
      haptics: parsed.haptics !== false,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

/** Hybrid audio: original MP3 assets when available, lively procedural Desert Oasis BGM & SFX fallback otherwise. */
export class OasisAudio {
  public prefs: AudioPrefs;
  public muted = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private ambBus: GainNode | null = null;
  private resumePromise: Promise<void> | null = null;
  private nb: AudioBuffer | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private loading = false;
  private loadStarted = false;
  private bgmSrc: AudioBufferSourceNode | null = null;
  private ambSrc: AudioBufferSourceNode | null = null;
  private tension = false;
  private procBgmTimer: number | null = null;
  private procStep = 0;
  private hidden = false;

  private readonly unlockHandler = (): void => { this.unlock(); };
  private readonly visibilityHandler = (): void => {
    this.hidden = document.visibilityState === 'hidden';
    if (this.hidden) {
      this.applyMix();
      if (this.ctx) {
        const ctx = this.ctx;
        window.setTimeout(() => {
          if (this.hidden && ((ctx.state as string) === 'running')) void ctx.suspend().catch(() => {});
        }, 700);
      }
    } else {
      this.ensureResumed();
      this.applyMix();
      if (this.loadStarted && !this.loading) this.ensureBgmPlaying();
    }
  };

  private isInterruptedOrSuspended(ctx: AudioContext): boolean {
    const state = ctx.state as string;
    return state === 'suspended' || state === 'interrupted';
  }

  /** Coalesces resume() calls; iOS Safari can report 'interrupted' instead of 'suspended'. */
  private ensureResumed(): void {
    const ctx = this.ctx;
    if (!ctx || !this.isInterruptedOrSuspended(ctx)) return;
    if (this.resumePromise) return;
    this.resumePromise = ctx.resume()
      .catch(() => {})
      .then(() => {
        this.resumePromise = null;
        if (this.ctx !== ctx) return;
        this.applyMix();
        if (this.loadStarted && !this.loading && !this.hidden) this.ensureBgmPlaying();
      });
  }

  constructor() {
    this.prefs = loadPrefs();
    this.muted = this.prefs.muted;
    if (typeof window !== 'undefined') {
      for (const event of ['pointerdown', 'touchstart', 'keydown', 'click'] as const) {
        window.addEventListener(event, this.unlockHandler, { passive: true });
      }
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  public get preferences(): AudioPrefs {
    return { ...this.prefs };
  }

  public setMuted(muted: boolean): void {
    this.prefs.muted = muted;
    this.muted = muted;
    this.applyMix();
    this.savePrefs();
    if (!muted) this.unlock();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public setSfxVolume(value: number): void {
    this.prefs.sfxVol = clamp01(value, DEFAULT_PREFS.sfxVol);
    this.applyMix();
    this.savePrefs();
  }

  public setBgmVolume(value: number): void {
    this.prefs.bgmVol = clamp01(value, DEFAULT_PREFS.bgmVol);
    this.applyMix();
    this.savePrefs();
  }

  public setHaptics(enabled: boolean): void {
    this.prefs.haptics = enabled;
    this.savePrefs();
  }

  /** Dynamic final-stretch cue: keeps BGM pitch intact and only quickens the procedural fallback pulse. */
  public setTension(excited: boolean): void {
    if (this.tension === excited) return;
    this.tension = excited;
    // Never change playbackRate: it detunes the recorded 16-bar oasis loop.
    if (this.procBgmTimer !== null) {
      this.stopProceduralBgm();
      this.startProceduralBgm();
    }
  }

  /** Must be called from a user gesture at least once (browsers block autoplay). */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    this.ensureResumed();
    this.primeSilent();
    this.applyMix();
    if (!this.loadStarted) {
      this.loadStarted = true;
      void this.preload();
    } else if (!this.loading) {
      this.ensureBgmPlaying();
    }
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext
        ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 3.5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.18;
      this.sfxBus = ctx.createGain();
      this.bgmBus = ctx.createGain();
      this.ambBus = ctx.createGain();
      this.sfxBus.connect(this.master);
      this.bgmBus.connect(this.master);
      this.ambBus.connect(this.master);
      this.master.connect(this.compressor);
      this.compressor.connect(ctx.destination);
      this.master.gain.value = this.muted ? 0 : 1;
      this.sfxBus.gain.value = this.prefs.sfxVol ** 1.3;
      this.bgmBus.gain.value = this.muted ? 0 : this.prefs.bgmVol ** 1.2;
      this.ambBus.gain.value = this.muted ? 0 : (this.prefs.bgmVol ** 1.2) * 0.7;
      this.applyMix();
    }
    this.ensureResumed();
    return this.ctx;
  }

  private applyMix(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const ramp = 0.08;
    this.master?.gain.setTargetAtTime(this.muted ? 0 : 1, now, ramp);
    this.sfxBus?.gain.setTargetAtTime(this.prefs.sfxVol ** 1.3, now, ramp);
    const bgmTarget = this.hidden || this.muted ? 0 : this.prefs.bgmVol ** 1.2;
    this.bgmBus?.gain.setTargetAtTime(bgmTarget, now, ramp);
    this.ambBus?.gain.setTargetAtTime(bgmTarget * 0.7, now, ramp);
  }

  private savePrefs(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.prefs));
    } catch {
      /* storage disabled: keep in-memory only */
    }
  }

  private assetUrl(name: string): string {
    return new URL(`audio/${name}.mp3`, document.baseURI).href;
  }

  private async preload(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || this.loading) return;
    this.loading = true;
    try {
      // Skip fetch on data:/about:srcdoc URLs (e.g. inline Canvas preview) and go straight to procedural BGM
      const canFetch = typeof document !== 'undefined' && /^https?:/i.test(document.baseURI);
      if (canFetch) {
        await Promise.all(ALL_ASSETS.map(async (name) => {
          if (this.buffers.has(name)) return;
          try {
            const response = await fetch(this.assetUrl(name), { cache: 'force-cache' });
            if (!response.ok) return;
            const bytes = await response.arrayBuffer();
            const buffer = await ctx.decodeAudioData(bytes.slice(0));
            this.buffers.set(name, buffer);
          } catch {
            /* missing/blocked asset: procedural fallback still works */
          }
        }));
      }
    } finally {
      this.loading = false;
      if (this.ctx === ctx) this.ensureBgmPlaying();
    }
  }

  private primeSilent(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * 0.01)), ctx.sampleRate);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start();
    } catch {
      /* ignore */
    }
  }

  private ensureBgmPlaying(): void {
    if (this.loading) return;
    if (this.buffers.has('bgm-oasis')) {
      this.stopProceduralBgm();
      if (!this.bgmSrc) this.bgmSrc = this.startLoop('bgm-oasis', this.bgmBus);
      if (!this.ambSrc) this.ambSrc = this.startLoop('amb-oasis', this.ambBus);
      this.applyMix();
    } else {
      this.startProceduralBgm();
    }
  }

  private startProceduralBgm(): void {
    if (typeof window === 'undefined' || this.procBgmTimer !== null) return;
    const stepMs = this.tension ? 215 : 230; // light festive desert groove; faster final stretch
    this.procBgmTimer = window.setInterval(() => {
      if (this.muted || this.hidden || this.prefs.bgmVol <= 0.01) return;
      const c = this.ctx;
      if (!c || c.state !== 'running' || !this.bgmBus) return;
      const step = this.procStep;
      this.procStep = (this.procStep + 1) % DESERT_MELODY.length;

      const mel = DESERT_MELODY[step];
      if (mel) this.playBgmPluck(c, mel, 0.24, 0.14);

      const bass = DESERT_BASS[step % DESERT_BASS.length];
      if (bass) this.playBgmBass(c, bass, 0.34, 0.16);

      // Soft darbuka shaker on beats
      if (step % 2 === 0) this.playBgmPerc(c, step % 4 === 0);
    }, stepMs);
  }

  private stopProceduralBgm(): void {
    if (this.procBgmTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.procBgmTimer);
      this.procBgmTimer = null;
    }
  }

  private playBgmPluck(c: AudioContext, freq: number, dur: number, vol: number): void {
    if (!this.bgmBus) return;
    const s = c.currentTime + 0.01;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, s);
    g.gain.setValueAtTime(1e-4, s);
    g.gain.linearRampToValueAtTime(vol, s + 0.012);
    g.gain.exponentialRampToValueAtTime(1e-4, s + dur);
    o.connect(g).connect(this.bgmBus);
    o.start(s);
    o.stop(s + dur + 0.02);
  }

  private playBgmBass(c: AudioContext, freq: number, dur: number, vol: number): void {
    if (!this.bgmBus) return;
    const s = c.currentTime + 0.01;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, s);
    g.gain.setValueAtTime(1e-4, s);
    g.gain.linearRampToValueAtTime(vol, s + 0.018);
    g.gain.exponentialRampToValueAtTime(1e-4, s + dur);
    o.connect(g).connect(this.bgmBus);
    o.start(s);
    o.stop(s + dur + 0.02);
  }

  private playBgmPerc(c: AudioContext, accent: boolean): void {
    if (!this.bgmBus) return;
    const s = c.currentTime + 0.01;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(accent ? 135 : 260, s);
    o.frequency.exponentialRampToValueAtTime(accent ? 58 : 140, s + 0.06);
    g.gain.setValueAtTime(accent ? 0.13 : 0.055, s);
    g.gain.exponentialRampToValueAtTime(1e-4, s + 0.07);
    o.connect(g).connect(this.bgmBus);
    o.start(s);
    o.stop(s + 0.08);
  }

  private startLoop(name: string, bus: GainNode | null): AudioBufferSourceNode | null {
    const ctx = this.ctx;
    const buffer = this.buffers.get(name);
    if (!ctx || !bus || !buffer) return null;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = 1;
    source.connect(bus);
    source.start(ctx.currentTime + 0.03);
    return source;
  }

  private varied(base = 1, spread = 0.03): number {
    const offset = (Math.random() * 2 - 1) * spread;
    return Math.max(0.94, Math.min(1.06, base + offset));
  }

  private playAsset(
    name: SfxName,
    fallback: () => void,
    options: { rate?: number; gain?: number; delay?: number } = {},
  ): void {
    if (this.muted) return;
    const ctx = this.ensureCtx();
    const buffer = ctx ? this.buffers.get(name) : undefined;
    if (!ctx || !buffer || !this.sfxBus) {
      fallback();
      return;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = options.rate ?? 1;
    const gain = ctx.createGain();
    gain.gain.value = options.gain ?? 1;
    source.connect(gain).connect(this.sfxBus);
    source.start(ctx.currentTime + (options.delay ?? 0));
  }

  private ac(): AudioContext | null {
    if (this.muted) return null;
    return this.ensureCtx();
  }

  private t(f0: number, f1: number, d: number, tp: OscillatorType, v: number, del = 0): void {
    const c = this.ac(); if (!c) return;
    const s = c.currentTime + del;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = tp;
    o.frequency.setValueAtTime(f0, s);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), s + d);
    g.gain.setValueAtTime(1e-4, s);
    g.gain.linearRampToValueAtTime(v, s + 0.007);
    g.gain.exponentialRampToValueAtTime(1e-4, s + d);
    o.connect(g).connect(this.sfxBus ?? c.destination);
    o.start(s);
    o.stop(s + d + 0.02);
  }

  private n(d: number, fq: number, q: number, v: number, del = 0): void {
    const c = this.ac(); if (!c) return;
    if (!this.nb) {
      const b = c.createBuffer(1, (c.sampleRate * 0.25) | 0, c.sampleRate);
      const data = b.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      this.nb = b;
    }
    const s = c.currentTime + del;
    const src = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    src.buffer = this.nb;
    f.type = 'bandpass';
    f.frequency.setValueAtTime(fq, s);
    f.Q.value = q;
    g.gain.setValueAtTime(v, s);
    g.gain.exponentialRampToValueAtTime(1e-4, s + d);
    src.connect(f).connect(g).connect(this.sfxBus ?? c.destination);
    src.start(s);
    src.stop(s + d + 0.02);
  }

  public playPyramidShake(): void {
    this.playAsset('sfx-pyramid-shake', () => {
      [0, 0.06, 0.13, 0.21].forEach((d, i) => {
        this.n(0.055, 650 + i * 110, 2.8, 0.34, d);
        this.t(190 + i * 20, 95, 0.08, 'triangle', 0.28, d);
      });
      this.t(130, 58, 0.16, 'sine', 0.38, 0.26);
    }, { rate: this.varied(1, 0.025) });
  }

  public playDieRattle(): void {
    this.playAsset('sfx-die-rattle', () => {
      [0, 0.065, 0.125, 0.185, 0.25].forEach((d, i) => {
        this.n(0.045, 2900 - i * 120, 2.2, 0.20 - i * 0.02, d);
        this.t(1280 - i * 80, 1280 - i * 80, 0.04, 'triangle', 0.13, d);
      });
    }, { rate: this.varied(1, 0.03), gain: 0.9 });
  }

  public playDieLand(): void {
    this.playAsset('sfx-die-land', () => {
      this.t(150, 72, 0.12, 'triangle', 0.34);
      this.n(0.04, 3900, 1.8, 0.18);
    }, { rate: this.varied(1, 0.03), gain: 0.9 });
  }

  public playDiePop(): void {
    this.playAsset('sfx-die-pop', () => {
      this.n(0.045, 1500, 2.2, 0.34);
      this.t(360, 880, 0.085, 'triangle', 0.28);
      this.t(1175, 1175, 0.16, 'sine', 0.18, 0.03);
    }, { rate: this.varied(1, 0.035), gain: 0.95 });
  }

  public playDieBounce(): void {
    this.playAsset('sfx-die-bounce', () => {
      [0, 0.085, 0.16].forEach((d, i) => {
        this.t(215 - i * 28, 112 - i * 10, 0.075, 'triangle', 0.30 - i * 0.06, d);
        this.n(0.035, 2500 - i * 260, 1.8, 0.16 - i * 0.03, d);
      });
    }, { rate: this.varied(1, 0.035), gain: 0.94 });
  }

  public playCamelStep(stepIndex = 0): void {
    const idx = Math.max(0, Math.min(5, Math.trunc(stepIndex)));
    const rate = camelStepRate(idx);
    this.playAsset('sfx-camel-step', () => {
      const s = 1.08 ** idx;
      this.t(205 * s, 420 * s, 0.10, 'sine', 0.28);
      this.n(0.04, 660 * s, 1.8, 0.15);
    }, { rate: this.varied(rate, idx === 0 ? 0.02 : 0.008), gain: 0.92 });
  }

  public playCamelHop(progress = 0): void {
    this.playCamelStep(Math.round(progress));
  }

  public playStackLand(stackHeight = 1): void {
    const h = Math.max(1, Math.min(7, Math.trunc(stackHeight)));
    const pitchBoost = 1 + (h - 1) * 0.035;
    this.playAsset('sfx-stack-land', () => {
      this.t(155 * pitchBoost, 64, 0.14, 'triangle', 0.38);
      this.t(523.25, 523.25, 0.22, 'sine', 0.20, 0.025);
      this.t(659.25, 659.25, 0.24, 'sine', 0.17, 0.055);
      this.t(783.99, 783.99, 0.26, 'sine', 0.12, 0.085);
    }, { rate: this.varied(pitchBoost, 0.025) });
    if (h >= 2) {
      // Tactile wooden piece-on-piece double-clack when camels stack
      this.n(0.032, 1650 + h * 180, 2.6, 0.22, 0.015);
      this.t(290 + h * 38, 115, 0.065, 'triangle', 0.24, 0.015);
    }
  }

  public playLegBet(): void {
    this.playAsset('sfx-leg-bet', () => {
      this.n(0.12, 2100, 1.6, 0.16);
      this.t(440, 660, 0.14, 'triangle', 0.24);
      this.t(659.25, 659.25, 0.16, 'sine', 0.14, 0.06);
    }, { rate: this.varied(1, 0.03) });
  }

  public playCardTake(): void {
    this.playAsset('sfx-card-slide', () => {
      this.n(0.09, 2350, 1.4, 0.25);
      this.t(460, 880, 0.08, 'sine', 0.18);
      this.t(1320, 1320, 0.12, 'sine', 0.10, 0.04);
    }, { rate: this.varied(1, 0.03) });
  }

  public playTilePlace(side: Side): void {
    this.playAsset('sfx-tile-place', () => {
      this.t(150, 62, 0.14, 'triangle', 0.38);
      this.n(0.065, 900, 1.6, 0.20);
      this.t(side === 'CHEER' ? 520 : 390, side === 'CHEER' ? 520 : 300, 0.09, 'sine', 0.12, 0.02);
    }, { rate: this.varied(1, 0.025), gain: 0.95 });
  }

  public playTileCheer(): void {
    this.playAsset('sfx-tile-cheer', () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this.t(f, f * 1.004, 0.2, 'triangle', 0.22 - i * 0.02, i * 0.07);
      });
      this.n(0.18, 4200, 1.2, 0.15, 0.04);
    }, { rate: this.varied(1, 0.025), gain: 0.95 });
  }

  public playTileBoo(): void {
    this.playAsset('sfx-tile-boo', () => {
      this.n(0.2, 520, 1.2, 0.14, 0.05);
      this.t(392, 311, 0.16, 'sawtooth', 0.16);
      this.t(311, 196, 0.22, 'triangle', 0.18, 0.11);
    }, { rate: this.varied(1, 0.025), gain: 0.93 });
  }

  public playCoinBurst(delta = 1): void {
    const ticks = coinTickCount(delta);
    for (let i = 0; i < ticks; i += 1) {
      const delay = i * 0.052;
      this.playAsset('sfx-coin', () => {
        this.t(1750 + i * 90, 2100 + i * 90, 0.11, 'sine', 0.22 - i * 0.012, delay);
        this.n(0.025, 4800, 2.0, 0.08, delay);
      }, {
        rate: this.varied(0.98 + i * 0.02, 0.012),
        gain: Math.max(0.4, 0.94 - i * 0.045),
        delay,
      });
    }
  }

  public playLegFanfare(): void {
    this.playAsset('sfx-leg-end', () => {
      [293.66, 369.99, 440, 587.33].forEach((f, i) => this.t(f, f * 0.995, 0.42, 'triangle', 0.28, i * 0.085));
    }, { rate: this.varied(1, 0.02) });
  }

  public playVictoryFanfare(): void {
    this.playAsset('sfx-victory', () => {
      [294, 370, 440, 587, 740, 880].forEach((f, i) => this.t(f, f * 0.995, 0.44, 'triangle', 0.30, i * 0.085));
    }, { rate: this.varied(1, 0.02) });
  }

  public playCrazyTwist(): void {
    this.playAsset('sfx-crazy-twist', () => {
      this.t(220, 720, 0.4, 'triangle', 0.30);
      this.t(520, 120, 0.4, 'sine', 0.28, 0.42);
    }, { rate: this.varied(1, 0.025) });
  }

  public playUiClick(): void {
    this.playAsset('sfx-ui-click', () => {
      this.t(680, 960, 0.055, 'sine', 0.22);
      this.n(0.03, 2400, 2, 0.18);
    }, { gain: 0.75 });
  }

  public playUiTab(): void {
    this.playAsset('sfx-ui-tab', () => {
      this.t(988, 1318, 0.075, 'sine', 0.22);
      this.t(1568, 1568, 0.075, 'sine', 0.16, 0.035);
    }, { gain: 0.75 });
  }

  public dispose(): void {
    this.stopProceduralBgm();
    if (typeof window !== 'undefined') {
      for (const event of ['pointerdown', 'touchstart', 'keydown', 'click'] as const) {
        window.removeEventListener(event, this.unlockHandler);
      }
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    try { this.bgmSrc?.stop(); } catch { /* already stopped */ }
    try { this.ambSrc?.stop(); } catch { /* already stopped */ }
    this.bgmSrc = null;
    this.ambSrc = null;
    this.compressor = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
