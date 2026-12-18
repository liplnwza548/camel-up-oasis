# -*- coding: utf-8 -*-
"""Generate 100% original Oasis audio (synthesized from scratch, no samples).

Outputs 18 SFX + looping BGM + looping ambience into public/audio/.
Everything is deterministic: seeded PRNG, no Date.now / external assets.
"""
from __future__ import annotations

import math
import os
import subprocess
import tempfile
import wave

import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "audio")
FFMPEG = r"C:\Users\Administrator\ffmpeg\bin\ffmpeg.exe"
RNG = np.random.default_rng(0xC0FFEE)

TAU = 2.0 * math.pi


def t_axis(dur: float) -> np.ndarray:
    return np.arange(int(round(SR * dur)), dtype=np.float64) / SR


def white(dur: float) -> np.ndarray:
    return RNG.standard_normal(int(round(SR * dur)))


def exp_decay(dur: float, tau: float) -> np.ndarray:
    return np.exp(-t_axis(dur) / max(tau, 1e-4))


def attack_env(dur: float, attack: float) -> np.ndarray:
    x = t_axis(dur)
    if attack <= 0:
        return np.ones_like(x)
    return np.minimum(1.0, x / attack)


def smoothstep(x: np.ndarray) -> np.ndarray:
    return x * x * (3.0 - 2.0 * x)


def lowpass(sig: np.ndarray, cutoff: float, order: int = 4) -> np.ndarray:
    spec = np.fft.rfft(sig)
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    spec *= 1.0 / (1.0 + (freqs / max(cutoff, 1.0)) ** order)
    return np.fft.irfft(spec, len(sig))


def highpass(sig: np.ndarray, cutoff: float, order: int = 4) -> np.ndarray:
    spec = np.fft.rfft(sig)
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    ratio = (freqs / max(cutoff, 1.0)) ** order
    spec *= ratio / (1.0 + ratio)
    return np.fft.irfft(spec, len(sig))


def band(sig: np.ndarray, center: float, width: float) -> np.ndarray:
    spec = np.fft.rfft(sig)
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    spec *= np.exp(-0.5 * ((freqs - center) / max(width, 1.0)) ** 2)
    return np.fft.irfft(spec, len(sig))


def place(track: np.ndarray, sig: np.ndarray, at: float, gain: float = 1.0) -> None:
    start = int(round(at * SR))
    if start >= len(track):
        return
    end = min(len(track), start + len(sig))
    track[start:end] += sig[: end - start] * gain


def place_wrap(track: np.ndarray, sig: np.ndarray, at: float, gain: float = 1.0) -> None:
    """Place a sample, folding any tail past the loop end back to the start."""
    n = len(track)
    start = int(round(at * SR)) % n
    pos = 0
    while pos < len(sig):
        chunk = min(len(sig) - pos, n - start)
        track[start:start + chunk] += sig[pos:pos + chunk] * gain
        pos += chunk
        start = 0


def normalize(sig: np.ndarray, peak_db: float = -1.5) -> np.ndarray:
    peak = float(np.max(np.abs(sig))) + 1e-12
    return sig * (10.0 ** (peak_db / 20.0) / peak)


def dc_block(sig: np.ndarray) -> np.ndarray:
    return sig - float(np.mean(sig))


def soft_clip(sig: np.ndarray, drive: float = 1.2) -> np.ndarray:
    return np.tanh(sig * drive) / math.tanh(drive)


def sine(freq: float, dur: float, phase: float = 0.0) -> np.ndarray:
    return np.sin(TAU * freq * t_axis(dur) + phase)


def saw(freq: float, dur: float, harmonics: int = 12) -> np.ndarray:
    x = t_axis(dur)
    out = np.zeros_like(x)
    for k in range(1, harmonics + 1):
        out += np.sin(TAU * freq * k * x) / k
    return out * (2.0 / math.pi)


def chirp(f0: float, f1: float, dur: float, exponential: bool = True) -> np.ndarray:
    x = t_axis(dur)
    if exponential and f0 > 0 and f1 > 0:
        k = math.log(f1 / f0) / max(dur, 1e-6)
        phase = TAU * f0 * (np.exp(k * x) - 1.0) / k
    else:
        phase = TAU * (f0 * x + 0.5 * (f1 - f0) / max(dur, 1e-6) * x * x)
    return np.sin(phase)


def pluck(freq: float, dur: float, bright: float = 0.55) -> np.ndarray:
    x = t_axis(dur)
    out = np.zeros_like(x)
    for k in range(1, 7):
        amp = (bright ** (k - 1)) / k
        out += amp * np.sin(TAU * freq * k * x) * np.exp(-x * (2.2 + 1.7 * k))
    attack = attack_env(dur, 0.004)
    return out * attack


def marimba(freq: float, dur: float) -> np.ndarray:
    x = t_axis(dur)
    return (
        1.0 * np.sin(TAU * freq * x) * np.exp(-x * 5.5)
        + 0.45 * np.sin(TAU * freq * 4.0 * x) * np.exp(-x * 11.0)
        + 0.18 * np.sin(TAU * freq * 10.0 * x) * np.exp(-x * 18.0)
    ) * attack_env(dur, 0.002)


def bell(freq: float, dur: float) -> np.ndarray:
    x = t_axis(dur)
    return (
        np.sin(TAU * freq * x) * np.exp(-x * 2.6)
        + 0.5 * np.sin(TAU * freq * 2.01 * x) * np.exp(-x * 3.4)
        + 0.25 * np.sin(TAU * freq * 3.02 * x) * np.exp(-x * 4.8)
        + 0.12 * np.sin(TAU * freq * 5.03 * x) * np.exp(-x * 7.0)
    ) * attack_env(dur, 0.003)


def brass(freq: float, dur: float, vibrato: float = 5.0) -> np.ndarray:
    x = t_axis(dur)
    vib = 1.0 + 0.004 * np.sin(TAU * vibrato * x)
    out = np.zeros_like(x)
    for k in range(1, 10):
        out += np.sin(TAU * freq * k * x * vib) / k
    out = lowpass(out, 2600.0)
    env = attack_env(dur, 0.035) * np.exp(-x * 1.1)
    return out * env


def thud(freq: float, dur: float, drop: float = 0.55) -> np.ndarray:
    x = t_axis(dur)
    f = freq * (1.0 - drop * smoothstep(np.minimum(1.0, x / max(dur, 1e-6))))
    phase = TAU * np.cumsum(f) / SR
    body = np.sin(phase) * np.exp(-x * 16.0)
    click = band(white(dur), 2200.0, 900.0) * np.exp(-x * 90.0) * 0.5
    return body + click


def darbuka(freq: float, dur: float, slap: float = 0.5) -> np.ndarray:
    x = t_axis(dur)
    body = np.sin(TAU * freq * x) * np.exp(-x * 14.0)
    skin = band(white(dur), 1700.0, 1100.0) * np.exp(-x * 38.0)
    return body * 0.8 + skin * slap


def write_wav(path: str, data: np.ndarray) -> None:
    data = np.clip(data, -1.0, 1.0)
    if data.ndim == 1:
        data = data[:, None]
    pcm = (data * 32767.0).astype("<i2")
    with wave.open(path, "wb") as handle:
        handle.setnchannels(int(data.shape[1]))
        handle.setsampwidth(2)
        handle.setframerate(SR)
        handle.writeframes(pcm.tobytes())


def encode(wav_path: str, mp3_path: str, bitrate: str, mono: bool, loudnorm: bool = False) -> None:
    cmd = [
        FFMPEG, "-y", "-hide_banner", "-loglevel", "error",
        "-i", wav_path,
        "-codec:a", "libmp3lame", "-b:a", bitrate, "-ar", str(SR),
    ]
    if mono:
        cmd += ["-ac", "1"]
    else:
        cmd += ["-ac", "2"]
    if loudnorm:
        cmd += ["-af", "loudnorm=I=-14:TP=-1.5:LRA=11"]
    cmd += [mp3_path]
    subprocess.run(cmd, check=True)


def loopify(sig: np.ndarray, fade: float) -> np.ndarray:
    n = int(round(fade * SR))
    if n <= 0 or len(sig) <= 2 * n:
        return sig
    if sig.ndim == 2:
        ramp = np.linspace(0.0, 1.0, n)[:, None]
    else:
        ramp = np.linspace(0.0, 1.0, n)
    head = sig[:n]
    tail = sig[-n:]
    mixed = head * ramp + tail * (1.0 - ramp)
    return np.concatenate([mixed, sig[n:-n]], axis=0)


def export_sfx(name: str, sig: np.ndarray) -> None:
    sig = normalize(dc_block(sig), -1.5)
    with tempfile.TemporaryDirectory() as tmp:
        wav_path = os.path.join(tmp, name + ".wav")
        write_wav(wav_path, sig)
        encode(wav_path, os.path.join(OUT_DIR, name + ".mp3"), "128k", mono=True)


# ---------------------------------------------------------------------------
# SFX
# ---------------------------------------------------------------------------
def sfx_pyramid_shake() -> np.ndarray:
    dur = 0.5
    x = t_axis(dur)
    wobble = 64.0 + 9.0 * np.sin(TAU * 6.5 * x)
    phase = TAU * np.cumsum(wobble) / SR
    rumble = np.sin(phase) * np.exp(-x * 4.0)
    # Boost the woody mid-band so the shake reads on phone speakers instead of only sub-bass.
    mid = band(white(dur), 720.0, 430.0) * np.exp(-x * 3.4) * (0.55 + 0.45 * np.sin(TAU * 12.0 * x + 0.4))
    mid_body = np.sin(TAU * 210.0 * x) * np.exp(-x * 5.0)
    grit = band(white(dur), 1500.0, 850.0) * np.exp(-x * 9.0)
    trem = 0.55 + 0.45 * np.sin(TAU * 18.0 * x)
    return (rumble * 0.56 * trem + mid * 0.58 + mid_body * 0.18 + grit * 0.26) * attack_env(dur, 0.006)


def sfx_die_rattle() -> np.ndarray:
    dur = 0.4
    track = np.zeros(int(round(SR * dur)))
    times = [0.0, 0.065, 0.125, 0.185, 0.25, 0.305]
    for index, at in enumerate(times):
        click = band(white(0.055), 3200.0, 1400.0) * exp_decay(0.055, 0.007)
        click += np.sin(TAU * 1350.0 * t_axis(0.055)) * exp_decay(0.055, 0.005) * 0.45
        place(track, click, at, 0.85 - 0.09 * index)
    return track


def sfx_die_land() -> np.ndarray:
    dur = 0.24
    body = thud(150.0, dur, 0.45) * 0.9
    tick = band(white(0.04), 4200.0, 1800.0) * exp_decay(0.04, 0.006) * 0.5
    place(body, tick, 0.0)
    return body


def sfx_die_pop() -> np.ndarray:
    dur = 0.34
    track = np.zeros(int(round(SR * dur)))
    pop = chirp(420.0, 980.0, 0.085, exponential=True) * attack_env(0.085, 0.004) * exp_decay(0.085, 0.04)
    place(track, pop, 0.0, 0.65)
    place(track, bell(1318.51, 0.26), 0.025, 0.52)
    place(track, bell(1975.53, 0.2), 0.055, 0.22)
    click = band(white(0.03), 3600.0, 1500.0) * exp_decay(0.03, 0.005)
    place(track, click, 0.0, 0.35)
    return track


def sfx_die_bounce() -> np.ndarray:
    dur = 0.44
    track = np.zeros(int(round(SR * dur)))
    taps = [(0.0, 1.0, 212.0), (0.09, 0.68, 185.0), (0.165, 0.44, 162.0)]
    for at, amp, freq in taps:
        body = thud(freq, 0.11, 0.42) * exp_decay(0.11, 0.045)
        place(track, body, at, 0.78 * amp)
        wood = np.sin(TAU * (freq * 4.1) * t_axis(0.075)) * exp_decay(0.075, 0.022)
        place(track, wood, at, 0.24 * amp)
        grit = band(white(0.045), 2700.0, 1200.0) * exp_decay(0.045, 0.008)
        place(track, grit, at, 0.22 * amp)
    return track


def sfx_camel_step() -> np.ndarray:
    dur = 0.38
    track = np.zeros(int(round(SR * dur)))
    place(track, thud(128.0, 0.16, 0.38), 0.0, 0.72)
    sand = lowpass(white(dur), 1200.0) * exp_decay(dur, 0.085)
    place(track, sand, 0.01, 0.22)
    place(track, marimba(523.25, 0.26), 0.02, 0.42)
    sparkle = highpass(white(0.18), 5000.0) * exp_decay(0.18, 0.06)
    place(track, sparkle, 0.03, 0.05)
    return track


def sfx_stack_land() -> np.ndarray:
    dur = 0.62
    track = np.zeros(int(round(SR * dur)))
    cushion = thud(172.0, 0.24, 0.46) * 0.85 + lowpass(white(0.24), 650.0) * exp_decay(0.24, 0.07) * 0.28
    place(track, cushion, 0.0, 0.85)
    place(track, thud(118.0, 0.3, 0.35), 0.025, 0.55)
    place(track, bell(523.25, 0.5), 0.05, 0.36)
    place(track, bell(659.25, 0.46), 0.055, 0.28)
    place(track, bell(783.99, 0.35), 0.10, 0.18)
    return track


def sfx_tile_place() -> np.ndarray:
    dur = 0.48
    track = np.zeros(int(round(SR * dur)))
    x = t_axis(dur)
    place(track, thud(148.0, 0.26, 0.55), 0.0, 0.90)
    wood = np.sin(TAU * 310.0 * t_axis(0.14)) * exp_decay(0.14, 0.035)
    place(track, wood, 0.01, 0.38)
    crunch = band(white(dur), 1500.0, 900.0) * exp_decay(dur, 0.075)
    place(track, crunch, 0.02, 0.42)
    grains = lowpass(white(dur), 4200.0) * np.exp(-x * 16.0) * np.maximum(0.0, np.sin(TAU * 42.0 * x))
    place(track, grains, 0.0, 0.12)
    return track


def sfx_tile_cheer() -> np.ndarray:
    dur = 1.05
    n = int(round(SR * dur))
    track = np.zeros(n)
    x = t_axis(dur)
    env = np.clip(x / 0.12, 0.0, 1.0) * np.exp(-np.maximum(0.0, x - 0.25) * 2.6)
    env *= np.clip((dur - x) / 0.2, 0.0, 1.0)
    crowd = np.zeros(n)
    # Warmer, lower crowd bands (less 2-4kHz glare) for a cozy party cheer.
    for center, width in ((680.0, 300.0), (1120.0, 420.0), (1780.0, 520.0)):
        layer = band(white(dur), center, width)
        layer /= float(np.max(np.abs(layer))) + 1e-9
        crowd += layer * (0.55 + 0.45 * np.sin(TAU * (4.2 + center / 1200.0) * x + center))
    place(track, crowd * env, 0.0, 0.22)
    for at, f0 in ((0.08, 330.0), (0.15, 392.0), (0.22, 466.0)):
        chirp_sig = chirp(f0, f0 * 1.45, 0.25, exponential=True) * exp_decay(0.25, 0.14)
        place(track, chirp_sig, at, 0.06)
    for index, freq in enumerate((523.25, 659.25, 783.99, 1046.5)):
        place(track, brass(freq * 0.5, 0.4, 5.0), 0.03 + index * 0.085, 0.16)
        place(track, marimba(freq, 0.3), 0.03 + index * 0.085, 0.20)
    warm_dur = 0.62
    warm_x = t_axis(warm_dur)
    warm = (np.sin(TAU * 196.0 * warm_x) + 0.55 * np.sin(TAU * 261.63 * warm_x)) * attack_env(warm_dur, 0.03) * np.exp(-warm_x * 3.2)
    place(track, warm, 0.03, 0.20)
    place(track, bell(1318.51, 0.36), 0.34, 0.14)
    sparkle = band(white(dur), 4800.0, 1200.0) * exp_decay(dur, 0.2) * 0.028
    return lowpass(track + sparkle, 4300.0)


def sfx_tile_boo() -> np.ndarray:
    dur = 1.05
    track = np.zeros(int(round(SR * dur)))
    x = t_axis(dur)
    drop = np.clip(x / 0.65, 0.0, 1.0)
    freq = 360.0 * (0.48 ** drop) * (1.0 + 0.035 * np.sin(TAU * 7.2 * x) * smoothstep(np.clip(x / 0.12, 0.0, 1.0)))
    phase = TAU * np.cumsum(freq) / SR
    trombone = np.zeros_like(x)
    for k in range(1, 9):
        trombone += np.sin(k * phase) / k
    trombone = lowpass(trombone, 1900.0) * attack_env(dur, 0.035) * np.exp(-x * 1.5)
    wah = 0.62 + 0.38 * np.sin(TAU * 5.5 * x) ** 2
    place(track, trombone * wah, 0.0, 0.52)
    groan_env = np.sin(np.pi * np.clip(x / dur, 0.0, 1.0)) ** 1.2 * np.clip(x / 0.08, 0.0, 1.0)
    groan = band(white(dur), 620.0, 360.0) * groan_env * (0.6 + 0.4 * np.sin(TAU * 3.1 * x))
    groan /= float(np.max(np.abs(groan))) + 1e-9
    place(track, groan, 0.0, 0.26)
    low_voice = chirp(190.0, 105.0, 0.5, exponential=True) * exp_decay(0.5, 0.24)
    place(track, low_voice, 0.12, 0.16)
    place(track, thud(160.0, 0.22, 0.5) + lowpass(white(0.22), 700.0) * exp_decay(0.22, 0.05) * 0.35, 0.58, 0.5)
    return track


def sfx_coin() -> np.ndarray:
    dur = 0.46
    track = np.zeros(int(round(SR * dur)))
    # Softer gold clink: fewer shrill partials and a gently rolled-off top end.
    for index, (freq, length) in enumerate(((1568.0, 0.24), (2093.0, 0.20), (2637.0, 0.16), (3136.0, 0.11))):
        y = t_axis(length)
        tone = np.sin(TAU * freq * y) * np.exp(-y * (16.0 + 3.0 * index))
        if index < 2:
            tone += 0.30 * np.sin(TAU * freq * 1.006 * y) * np.exp(-y * 21.0)
        place(track, tone, index * 0.004, 0.38 / (1.0 + index * 0.32))
    place(track, bell(1046.5, 0.3), 0.0, 0.30)
    place(track, bell(1568.0, 0.34), 0.08, 0.18)
    click = band(white(0.025), 3200.0, 900.0) * exp_decay(0.025, 0.004)
    place(track, click, 0.0, 0.12)
    shim_t = t_axis(0.3)
    shimmer = band(white(0.3), 3600.0, 900.0) * (0.5 + 0.5 * np.sin(TAU * 30.0 * shim_t)) * np.exp(-shim_t * 10.0)
    place(track, shimmer, 0.02, 0.045)
    return lowpass(track, 4600.0)


def sfx_card_slide() -> np.ndarray:
    dur = 0.42
    track = np.zeros(int(round(SR * dur)))
    x = t_axis(dur)
    slide_env = np.sin(np.pi * np.clip(x / 0.26, 0.0, 1.0)) ** 1.4 * (x < 0.26)
    place(track, band(white(dur), 3600.0, 1800.0) * slide_env, 0.0, 0.50)
    place(track, band(white(0.05), 5200.0, 1800.0) * exp_decay(0.05, 0.008), 0.055, 0.60)
    for index, (freq, gain) in enumerate(((1318.51, 0.24), (1760.0, 0.20), (2093.0, 0.16))):
        place(track, bell(freq, 0.24), 0.08 + index * 0.045, gain)
    paper = lowpass(white(dur), 2800.0) * exp_decay(dur, 0.055)
    place(track, paper, 0.0, 0.12)
    return track


def sfx_leg_bet() -> np.ndarray:
    dur = 0.5
    track = np.zeros(int(round(SR * dur)))
    whoosh = band(white(dur), 2200.0, 1600.0) * np.sin(np.pi * np.minimum(1.0, t_axis(dur) / dur)) ** 2
    place(track, whoosh, 0.0, 0.4)
    place(track, pluck(440.0, 0.32, 0.5), 0.12, 0.8)
    place(track, pluck(659.25, 0.3, 0.45), 0.2, 0.5)
    return track


def sfx_leg_end() -> np.ndarray:
    dur = 1.3
    track = np.zeros(int(round(SR * dur)))
    notes = [293.66, 369.99, 440.0, 587.33]
    for index, freq in enumerate(notes):
        tone = brass(freq, 0.7, 5.5)
        place(track, tone, index * 0.14, 0.55)
        place(track, tone * 0.25, index * 0.14 + 0.09, 0.25)
    return track


def sfx_victory() -> np.ndarray:
    dur = 2.1
    track = np.zeros(int(round(SR * dur)))
    notes = [293.66, 369.99, 440.0, 587.33, 739.99, 880.0]
    for index, freq in enumerate(notes):
        gain = 0.55 if index < 4 else 0.38
        place(track, bell(freq, 0.8), index * 0.11, gain)
    for freq in (293.66, 440.0, 587.33):
        place(track, brass(freq, 1.1, 4.5), 0.72, 0.38)
    swell = highpass(white(dur), 5200.0) * np.sin(np.pi * np.minimum(1.0, t_axis(dur) / dur)) ** 2
    place(track, swell, 0.0, 0.055)
    place(track, thud(80.0, 0.5, 0.4), 0.0, 0.5)
    return lowpass(track, 4800.0)


def sfx_crazy_twist() -> np.ndarray:
    dur = 1.25
    track = np.zeros(int(round(SR * dur)))
    # Goofy cartoon spring/boing with a decaying wobble + harmonics.
    boing_dur = 0.72
    bx = t_axis(boing_dur)
    wobble = 280.0 + 180.0 * np.exp(-bx * 3.2) * np.sin(TAU * 14.0 * bx + 0.4)
    boing_phase = TAU * np.cumsum(wobble) / SR
    boing = np.sin(boing_phase) * np.exp(-bx * 2.6)
    for k in range(2, 6):
        boing += 0.35 * np.sin(k * boing_phase) / k * np.exp(-bx * (2.4 + k * 0.8))
    place(track, boing * attack_env(boing_dur, 0.01), 0.0, 0.65)
    # Reverse slide whistle rising, then a falling slide whistle answer.
    up_t = t_axis(0.55)
    up = chirp(300.0, 1500.0, 0.55, exponential=True) * (0.65 + 0.35 * np.sin(TAU * 11.0 * up_t))
    place(track, up * exp_decay(0.55, 0.36), 0.36, 0.28)
    down_t = t_axis(0.5)
    down = chirp(1300.0, 240.0, 0.5, exponential=True) * (0.6 + 0.4 * np.sin(TAU * 9.0 * down_t))
    place(track, down * exp_decay(0.5, 0.32), 0.62, 0.26)
    for at, freq in ((0.2, 620.0), (0.48, 780.0), (0.75, 440.0)):
        place(track, marimba(freq, 0.22), at, 0.32)
    sweep = band(white(0.6), 3000.0, 1800.0) * exp_decay(0.6, 0.2)
    place(track, sweep, 0.05, 0.18)
    return track


def sfx_ui_click() -> np.ndarray:
    dur = 0.07
    return band(white(dur), 2600.0, 1200.0) * exp_decay(dur, 0.012) * 0.8 + (
        np.sin(TAU * 1700.0 * t_axis(dur)) * exp_decay(dur, 0.009) * 0.4
    )


def sfx_ui_tab() -> np.ndarray:
    dur = 0.1
    track = np.zeros(int(round(SR * dur)))
    place(track, bell(1244.5, 0.09), 0.0, 0.5)
    place(track, bell(1661.2, 0.09), 0.035, 0.35)
    return track


# ---------------------------------------------------------------------------
# BGM (D Hijaz, 96 BPM, 16 bars)
# ---------------------------------------------------------------------------
SCALE = {
    "D3": 146.83, "A3": 220.00,
    "D4": 293.66, "Eb4": 311.13, "F#4": 369.99, "G4": 392.00,
    "A4": 440.00, "Bb4": 466.16, "C5": 523.25, "D5": 587.33,
}


def build_bgm() -> np.ndarray:
    """Exact 16-bar (40.0 s) seamless loop: every tail event folds back to the start."""
    bpm = 96.0
    beat = 60.0 / bpm
    bar = beat * 4.0
    bars = 16
    dur = bar * bars
    n = int(round(SR * dur))
    track = np.zeros(n)
    put = place_wrap

    # Continuous drone: quantize each partial to an integer number of cycles over 40 s
    # so the sample at the loop seam matches phase-continuously with no click.
    x = np.arange(n, dtype=np.float64) / SR
    def loop_freq(freq: float) -> float:
        return round(freq * dur) / dur

    drone = (
        np.sin(TAU * loop_freq(73.42) * x) * 0.5
        + np.sin(TAU * loop_freq(146.83) * x) * 0.32
        + np.sin(TAU * loop_freq(220.0) * x + 0.4) * 0.18
        + np.sin(TAU * loop_freq(110.0) * x + 1.1) * 0.12
    )
    drone *= 0.55 + 0.45 * np.sin(TAU * 0.125 * x)
    track += drone * 0.075

    # Bass plucks on 1 and 3.
    for b in range(bars):
        root = "D3" if b % 2 == 0 else "A3"
        put(track, pluck(SCALE[root], 0.9, 0.35), b * bar, 0.16)
        put(track, pluck(SCALE[root] * 0.5, 1.1, 0.3), b * bar + beat * 2.0, 0.12)

    # Darbuka + riq groove.
    for b in range(bars):
        base = b * bar
        put(track, darbuka(96.0, 0.24, 0.5), base, 0.2)
        put(track, darbuka(170.0, 0.16, 0.7), base + beat * 1.75, 0.14)
        put(track, darbuka(96.0, 0.24, 0.5), base + beat * 2.0, 0.18)
        put(track, darbuka(170.0, 0.16, 0.7), base + beat * 3.5, 0.13)
        put(track, darbuka(210.0, 0.12, 0.8), base + beat * 2.5, 0.09)
        if b % 2 == 1:
            clap = band(white(0.12), 1900.0, 900.0) * exp_decay(0.12, 0.035)
            put(track, clap, base + beat * 3.0, 0.09)

    # Oud melody (4-bar phrase, varied on repeats).
    phrase = [
        [("D4", 0.55), ("F#4", 0.3), ("G4", 0.55), ("A4", 0.9)],
        [("Bb4", 0.55), ("A4", 0.3), ("G4", 0.55), ("F#4", 0.9)],
        [("D4", 0.55), ("Eb4", 0.3), ("F#4", 0.55), ("G4", 0.9)],
        [("A4", 0.55), ("G4", 0.3), ("F#4", 0.55), ("D4", 1.0)],
    ]
    for rep in range(4):
        octave = 1.0 if rep % 2 == 0 else 2.0
        for bar_index, notes in enumerate(phrase):
            b = rep * 4 + bar_index
            cursor = b * bar
            for note_index, (name, length) in enumerate(notes):
                freq = SCALE[name] * (octave if note_index > 0 else 1.0)
                gain = 0.2 if rep % 2 == 0 else 0.16
                put(track, pluck(freq, min(1.0, length + 0.35), 0.5), cursor, gain)
                if note_index == 0 and rep % 2 == 1:
                    put(track, pluck(freq * 0.5, 0.8, 0.3), cursor, 0.08)
                cursor += length

    # Counter-melody shimmer in second half.
    for b in range(8, 16):
        base = b * bar
        for step in (0.0, beat * 1.5, beat * 2.5, beat * 3.5):
            freq = SCALE["D5"] if (b + int(step)) % 2 == 0 else SCALE["A4"]
            put(track, bell(freq, 0.35), base + step, 0.035)

    track = lowpass(track, 5200.0)
    track = soft_clip(track, 1.15)
    track = normalize(dc_block(track), -2.0)
    return track


# ---------------------------------------------------------------------------
# Ambience (oasis wind + water)
# ---------------------------------------------------------------------------
def build_ambience() -> np.ndarray:
    dur = 25.0
    n = int(round(SR * dur))
    t = np.arange(n, dtype=np.float64) / SR

    def breeze(seed_offset: float, rate: float) -> np.ndarray:
        local_rng = np.random.default_rng(0xA11CE + int(seed_offset))
        raw = local_rng.standard_normal(n)
        spec = np.fft.rfft(raw)
        freqs = np.fft.rfftfreq(n, 1.0 / SR)
        spec /= np.sqrt(np.maximum(freqs, 20.0))
        wind = np.fft.irfft(spec, n)
        wind = lowpass(wind, 1100.0)
        wind /= float(np.max(np.abs(wind))) + 1e-9
        lfo = 0.55 + 0.45 * np.sin(TAU * rate * t + seed_offset)
        gust = 0.7 + 0.3 * np.sin(TAU * 0.043 * t + seed_offset * 2.0) ** 3
        return wind * lfo * gust

    left = breeze(0.0, 0.071)
    right = breeze(1.7, 0.093)

    droplets = np.zeros(n)
    local_rng = np.random.default_rng(0xBEE5)
    for _ in range(42):
        at = float(local_rng.uniform(0.4, dur - 0.4))
        freq0 = float(local_rng.uniform(780.0, 1500.0))
        drop = chirp(freq0, freq0 * 1.7, 0.07, exponential=True)
        drop *= exp_decay(0.07, 0.022)
        drop += band(local_rng.standard_normal(int(round(SR * 0.07))), 2600.0, 1200.0) * exp_decay(0.07, 0.012) * 0.4
        place(droplets, drop, at, float(local_rng.uniform(0.05, 0.16)))

    trickle = band(local_rng.standard_normal(n), 3300.0, 1500.0)
    trickle *= 0.35 + 0.65 * np.abs(np.sin(TAU * 0.21 * t + 0.8)) ** 4
    trickle /= float(np.max(np.abs(trickle))) + 1e-9

    birds = np.zeros(n)
    for at in (3.4, 9.8, 16.2, 21.7):
        chirp_sig = chirp(2400.0, 3100.0, 0.09, exponential=True)
        chirp_sig *= 0.5 + 0.5 * np.sin(TAU * 28.0 * t_axis(0.09))
        chirp_sig *= exp_decay(0.09, 0.05)
        place(birds, chirp_sig, at, 0.05)

    left = left * 0.32 + droplets * 0.6 + trickle * 0.05 + birds
    right = right * 0.32 + droplets * 0.55 + trickle * 0.05 + birds * 0.8
    stereo = np.stack([left, right], axis=1)
    stereo = normalize(dc_block(stereo), -3.0)
    return loopify(stereo, 1.0)


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    sfx = {
        "sfx-pyramid-shake": sfx_pyramid_shake,
        "sfx-die-rattle": sfx_die_rattle,
        "sfx-die-land": sfx_die_land,
        "sfx-die-pop": sfx_die_pop,
        "sfx-die-bounce": sfx_die_bounce,
        "sfx-camel-step": sfx_camel_step,
        "sfx-stack-land": sfx_stack_land,
        "sfx-tile-place": sfx_tile_place,
        "sfx-tile-cheer": sfx_tile_cheer,
        "sfx-tile-boo": sfx_tile_boo,
        "sfx-coin": sfx_coin,
        "sfx-card-slide": sfx_card_slide,
        "sfx-leg-bet": sfx_leg_bet,
        "sfx-leg-end": sfx_leg_end,
        "sfx-victory": sfx_victory,
        "sfx-crazy-twist": sfx_crazy_twist,
        "sfx-ui-click": sfx_ui_click,
        "sfx-ui-tab": sfx_ui_tab,
    }
    for name, builder in sfx.items():
        export_sfx(name, builder())
        print("wrote", name + ".mp3")

    with tempfile.TemporaryDirectory() as tmp:
        bgm_wav = os.path.join(tmp, "bgm-oasis.wav")
        write_wav(bgm_wav, build_bgm())
        encode(bgm_wav, os.path.join(OUT_DIR, "bgm-oasis.mp3"), "112k", mono=False, loudnorm=True)
        print("wrote bgm-oasis.mp3")

        amb_wav = os.path.join(tmp, "amb-oasis.wav")
        write_wav(amb_wav, build_ambience())
        encode(amb_wav, os.path.join(OUT_DIR, "amb-oasis.mp3"), "80k", mono=False)
        print("wrote amb-oasis.mp3")

    total = 0
    for filename in sorted(os.listdir(OUT_DIR)):
        if not filename.endswith(".mp3"):
            continue
        size = os.path.getsize(os.path.join(OUT_DIR, filename))
        total += size
        print(f"{filename:26s} {size:8d} bytes")
    print(f"{'TOTAL':26s} {total:8d} bytes")


if __name__ == "__main__":
    main()
