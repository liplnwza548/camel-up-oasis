"""
Oasis 3D v6.2 - Full Audio Overhaul builder (Tactile Party, real CC0 recordings).

Replaces the 20 synthesized MP3 files in public/audio/ with audio built ONLY from
CC0 / public-domain recordings (Freesound CC0 previews, OpenGameArt CC0 files and
Kenney.nl CC0 audio packs). Every source, author, license URL and edit is listed
in docs/AUDIO_CREDITS_V6_2.md.

Usage (Windows PowerShell 5.1):
    python scripts/build_oasis_audio_v6_2.py [--src <cache-dir>]

The default cache dir is C:\\Users\\Administrator\\AppData\\Local\\Temp\\opencode\\audio_src
(it is re-used when present; missing files are downloaded from their CC0 source).
Output goes to <repo>/public/audio/*.mp3 (44.1 kHz, mono SFX 96-128 kbps, stereo BGM).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import tempfile
import urllib.request
import zipfile

import numpy as np
import soundfile as sf

try:
    import librosa
except Exception as exc:  # pragma: no cover
    raise SystemExit(f"librosa is required: {exc}")

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "audio")
DEFAULT_SRC = os.environ.get(
    "OASIS_AUDIO_SRC",
    os.path.join(tempfile.gettempdir(), "opencode", "audio_src"),
)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

# ---------------------------------------------------------------------------
# Source manifest (all CC0 / public domain)
# ---------------------------------------------------------------------------
FS_PREVIEWS = {
    # slug: (freesound author, sound id, url)
    "dice_wood": ("ekfink", "235489", "https://cdn.freesound.org/previews/235/235489_4255182-hq.mp3"),
    "hoof_muffled": ("craigsmith", "479691", "https://cdn.freesound.org/previews/479/479691_2524442-hq.mp3"),
    "cheer2": ("FoolBoyMedia", "397435", "https://cdn.freesound.org/previews/397/397435_4019029-hq.mp3"),
    "boo_619047": ("mrrap4food", "619047", "https://cdn.freesound.org/previews/619/619047_781461-hq.mp3"),
    "boo_drskitz": ("dr_skitz", "353925", "https://cdn.freesound.org/previews/353/353925_4161250-hq.mp3"),
    "coins": ("Vrymaa", "770106", "https://cdn.freesound.org/previews/770/770106_13973196-hq.mp3"),
    "camel_grunt": ("craigsmith", "437937", "https://cdn.freesound.org/previews/437/437937_2524442-hq.mp3"),
    "slide_whistle": ("martian", "403002", "https://cdn.freesound.org/previews/403/403002_84709-hq.mp3"),
    "boing": ("magnuswaker", "540790", "https://cdn.freesound.org/previews/540/540790_11537497-hq.mp3"),
    "fanfare_trumpets": ("FunWithSound", "456966", "https://cdn.freesound.org/previews/456/456966_13954940-hq.mp3"),
    "tada_f": ("plasterbrain", "397354", "https://cdn.freesound.org/previews/397/397354_5121236-hq.mp3"),
    "desert_wind": ("dhallcomposer", "697217", "https://cdn.freesound.org/previews/697/697217_7678208-hq.mp3"),
    "arabic_2_4": ("nemaavla", "510745", "https://cdn.freesound.org/previews/510/510745_2007100-hq.mp3"),
    "arabic_flute": ("DYEKHO", "713120", "https://cdn.freesound.org/previews/713/713120_14632469-hq.mp3"),
    "saz": ("Hybridkin", "749332", "https://cdn.freesound.org/previews/749/749332_14632469-hq.mp3"),
    "darbuka_perc": ("McDrok_the_RhythmDoc", "538253", "https://cdn.freesound.org/previews/538/538253_14632469-hq.mp3"),
    "clap": ("mrrap4food", "619035", "https://cdn.freesound.org/previews/619/619035_781461-hq.mp3"),
}
# Freesound preview URLs contain per-user hashes for some sounds; resolve them from the
# public sound page when the direct preview URL above does not exist (keeps the script robust).
FS_FALLBACK = {
    "hoof_muffled": ("craigsmith", "479691"),
    "fanfare_trumpets": ("FunWithSound", "456966"),
    "tada_f": ("plasterbrain", "397354"),
    "arabic_2_4": ("nemaavla", "510745"),
    "arabic_flute": ("DYEKHO", "713120"),
    "saz": ("Hybridkin", "749332"),
    "darbuka_perc": ("McDrok_the_RhythmDoc", "538253"),
}
KENNEY_PACKS = ["casino-audio", "interface-sounds", "ui-audio", "music-jingles"]

# Kenney file usage (all CC0, from kenney.nl packs, mirrored on OpenGameArt)
K_CASINO = "casino-audio/Audio/"
K_IFACE = "interface-sounds/Audio/"
K_UI = "ui-audio/Audio/"


def http_get(url: str, timeout: int = 90) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def ensure_sources(src: str) -> None:
    raw = os.path.join(src, "raw")
    os.makedirs(raw, exist_ok=True)
    for slug, (author, sid, url) in FS_PREVIEWS.items():
        path = os.path.join(raw, slug + ".mp3")
        if os.path.exists(path) and os.path.getsize(path) > 4096:
            continue
        try:
            data = http_get(url)
            if len(data) < 4096:
                raise RuntimeError("tiny response")
            open(path, "wb").write(data)
            print(f"  downloaded {slug}")
        except Exception:
            if slug not in FS_FALLBACK:
                raise
            user, fsid = FS_FALLBACK[slug]
            page = http_get(f"https://freesound.org/people/{user}/sounds/{fsid}/").decode("utf-8", "replace")
            m = re.search(r"https://cdn\.freesound\.org/previews/[^\"\s]+-hq\.mp3", page)
            if not m:
                raise
            open(path, "wb").write(http_get(m.group(0)))
            print(f"  downloaded {slug} (resolved from sound page)")
    for pack in KENNEY_PACKS:
        marker = os.path.join(src, pack)
        if os.path.isdir(marker):
            continue
        zpath = os.path.join(src, pack + ".zip")
        if not os.path.exists(zpath):
            html = http_get(f"https://kenney.nl/assets/{pack}").decode("utf-8", "replace")
            m = re.search(r"data-download-id='([0-9a-f]+)'", html)
            if not m:
                raise RuntimeError(f"Kenney pack id not found: {pack}")
            req = urllib.request.Request(
                f"https://kenney.nl/download-link/{m.group(1)}",
                headers={"User-Agent": UA, "Referer": f"https://kenney.nl/assets/{pack}", "Accept": "application/json"},
            )
            info = json.loads(urllib.request.urlopen(req, timeout=60).read().decode("utf-8"))
            open(zpath, "wb").write(http_get(info["url"], timeout=180))
        with zipfile.ZipFile(zpath) as zf:
            zf.extractall(marker)
        print(f"  downloaded {pack}")


def p(src: str, *parts: str) -> str:
    return os.path.join(src, *parts)


def load(path: str, mono: bool = True) -> np.ndarray:
    y, _ = librosa.load(path, sr=SR, mono=mono)
    if mono:
        return np.asarray(y, dtype=np.float32)
    return np.asarray(y.T if y.ndim == 1 else y, dtype=np.float32)


def rms_db(y: np.ndarray) -> float:
    return float(20 * np.log10(np.sqrt(np.mean(np.square(y, dtype=np.float64))) + 1e-12))


def normalize_peak(y: np.ndarray, target_db: float = -1.5) -> np.ndarray:
    pk = float(np.max(np.abs(y))) + 1e-12
    return (y * ((10 ** (target_db / 20.0)) / pk)).astype(np.float32)


def set_rms(y: np.ndarray, target_db: float) -> np.ndarray:
    cur = rms_db(y)
    return (y * (10 ** ((target_db - cur) / 20.0))).astype(np.float32)


def fade(y: np.ndarray, fin_ms: float = 8.0, fout_ms: float = 30.0) -> np.ndarray:
    out = y.copy()
    n = len(out)
    a = min(n, int(SR * fin_ms / 1000.0))
    b = min(n, int(SR * fout_ms / 1000.0))
    if a > 0:
        out[:a] *= np.linspace(0.0, 1.0, a, dtype=np.float32)
    if b > 0:
        out[n - b:] *= np.linspace(1.0, 0.0, b, dtype=np.float32) ** 1.6
    return out


def cut(y: np.ndarray, start: float, end: float, fin: float = 8.0, fout: float = 40.0, normalize_to: float | None = None) -> np.ndarray:
    a = max(0, int(round(start * SR)))
    b = min(len(y), int(round(end * SR)))
    seg = fade(y[a:b], fin, fout)
    if normalize_to is not None:
        seg = normalize_peak(seg, normalize_to)
    return seg


def pad_to(y: np.ndarray, seconds: float) -> np.ndarray:
    n = int(round(seconds * SR))
    if len(y) >= n:
        return y[:n]
    out = np.zeros(n, dtype=np.float32)
    out[:len(y)] = y
    return out


def encode_mp3(y: np.ndarray, out_path: str, kbps: int, note: str = "") -> None:
    """Encode float array (mono (n,) or stereo (n,2)) to MP3 44.1 kHz via ffmpeg/libmp3lame."""
    tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    tmp.close()
    try:
        sf.write(tmp.name, y, SR, subtype="PCM_16")
        cmd = [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", tmp.name,
            "-codec:a", "libmp3lame", "-b:a", f"{kbps}k", "-ar", str(SR),
            "-ac", "1" if y.ndim == 1 else "2",
            "-metadata", f"comment=Oasis 3D v6.2 CC0 audio. {note}".strip(),
            out_path,
        ]
        subprocess.run(cmd, check=True)
    finally:
        try:
            os.remove(tmp.name)
        except OSError:
            pass


def fold_loop(seg: np.ndarray, length: int, tail: int) -> np.ndarray:
    """Equal-power fold of the extra `tail` samples back over the loop start."""
    out = seg[:length].copy()
    if tail > 0 and len(seg) >= length + tail:
        t = np.linspace(0.0, 1.0, tail, dtype=np.float32)
        out[:tail] = seg[:tail] * np.sqrt(t) + seg[length:length + tail] * np.sqrt(1.0 - t)
    return out


def tile(loop: np.ndarray, total: int) -> np.ndarray:
    reps = int(np.ceil(total / len(loop)))
    return np.tile(loop, reps)[:total].astype(np.float32)


def add_wrap(buf: np.ndarray, sig: np.ndarray, start: int, gain: float = 1.0) -> None:
    n = len(buf)
    idx = (np.arange(len(sig)) + start) % n
    np.add.at(buf, idx, sig * gain)


def build_sfx(src: str) -> dict[str, int]:
    raw = p(src, "raw")
    # --- raw loads -----------------------------------------------------------
    dice_shake_1 = load(p(src, K_CASINO, "dice-shake-1.ogg"))
    dice_shake_2 = load(p(src, K_CASINO, "dice-shake-2.ogg"))
    woodblock = load(p(raw, "woodblock.mp3"))
    dice_wood = load(p(raw, "dice_wood.mp3"))
    hoof_muffled = load(p(raw, "hoof_muffled.mp3"))
    darbuka_perc = load(p(raw, "darbuka_perc.mp3"))
    chip_lay_2 = load(p(src, K_CASINO, "chip-lay-2.ogg"))
    cheer2 = load(p(raw, "cheer2.mp3"))
    boo_619047 = load(p(raw, "boo_619047.mp3"))
    boo_drskitz = load(p(raw, "boo_drskitz.mp3"))
    coins = load(p(raw, "coins.mp3"))
    card_slide = load(p(src, K_CASINO, "card-slide-5.ogg"))
    card_place = load(p(src, K_CASINO, "card-place-2.ogg"))
    tada_f = load(p(raw, "tada_f.mp3"))
    fanfare_trumpets = load(p(raw, "fanfare_trumpets.mp3"))
    camel_grunt = load(p(raw, "camel_grunt.mp3"))
    slide_whistle = load(p(raw, "slide_whistle.mp3"))
    boing = load(p(raw, "boing.mp3"))
    ui_click = load(p(src, K_IFACE, "click_001.ogg"))

    jobs: list[tuple[str, np.ndarray, int, str]] = []

    # 1. sfx-pyramid-shake: wooden dice cup shake (Kenney dice-shake-1)
    jobs.append(("sfx-pyramid-shake", cut(dice_shake_1, 0.0, 1.32, 4, 120, -1.5), 112, "dice cup shake"))

    # 2. sfx-die-rattle: shorter rattle (Kenney dice-shake-2)
    jobs.append(("sfx-die-rattle", cut(dice_shake_2, 0.0, 1.12, 4, 110, -1.5), 112, "dice rattle"))

    # 3. sfx-die-land: single crisp wooden dice clack on table (Freesound dice_wood, 2.11s hit)
    jobs.append(("sfx-die-land", cut(dice_wood, 1.97, 2.52, 2, 90, -1.5), 112, "wooden dice land"))

    # 4. sfx-die-pop: real woodblock pop (Freesound woodblock), short tail
    pop = cut(woodblock, 0.03, 0.31, 1, 55, -1.5)
    jobs.append(("sfx-die-pop", pad_to(pop, 0.54), 112, "woodblock pop"))

    # 5. sfx-die-bounce: wooden dice bouncing on wooden table (Freesound dice_wood 0.80-1.70s)
    jobs.append(("sfx-die-bounce", cut(dice_wood, 0.80, 1.70, 2, 120, -1.5), 112, "wooden dice bounce"))

    # 6. sfx-camel-step: soft muffled hoof on sand (Freesound hoof_muffled first step)
    step = cut(hoof_muffled, 0.10, 0.52, 3, 80, -1.5)
    jobs.append(("sfx-camel-step", pad_to(step, 0.56), 112, "muffled hoof step"))

    # 7. sfx-stack-land: darbuka dum (real plastic darbuka) + woodblock knock
    dum = cut(darbuka_perc, 2.10, 2.62, 2, 90, -1.5)
    knock = cut(woodblock, 0.03, 0.31, 1, 55, -3.0)
    stack = dum.copy()
    stack[:len(knock)] += knock * 0.75
    stack = normalize_peak(fade(stack, 2, 80), -1.5)
    jobs.append(("sfx-stack-land", pad_to(stack, 0.62), 112, "darbuka dum + woodblock stack land"))

    # 8. sfx-tile-place: casino chip/token placed (Kenney chip-lay-2)
    jobs.append(("sfx-tile-place", pad_to(cut(chip_lay_2, 0.0, 0.27, 1, 60, -1.5), 0.54), 112, "token placed"))

    # 9. sfx-tile-cheer: real crowd cheer (Freesound Crowd Cheer II by FoolBoyMedia)
    jobs.append(("sfx-tile-cheer", cut(cheer2, 1.68, 3.48, 18, 240, -1.5), 96, "crowd cheer"))

    # 10. sfx-tile-boo: real crowd booing (Freesound Crowd Booing 3) + close boo voices (dr_skitz)
    boo_a = set_rms(cut(boo_619047, 0.46, 2.26, 18, 240, None), -15.0)
    boo_b = set_rms(cut(boo_drskitz, 0.05, 1.25, 30, 240, None), -17.5)
    boo_len = int(1.80 * SR)
    boo_mix = np.zeros(boo_len, dtype=np.float32)
    boo_mix[:len(boo_a)] += boo_a[:boo_len]
    off = int(0.28 * SR)
    boo_mix[off:off + len(boo_b)] += boo_b[: boo_len - off]
    boo_mix = normalize_peak(fade(boo_mix, 8, 240), -1.5)
    jobs.append(("sfx-tile-boo", boo_mix, 96, "crowd boo"))

    # 11. sfx-coin: single bright gold coin clink/rattle from real gold coins recording
    jobs.append(("sfx-coin", cut(coins, 4.70, 5.24, 2, 130, -1.5), 112, "gold coin clink"))

    # 12. sfx-card-slide: real playing card slide (Kenney card-slide-5)
    jobs.append(("sfx-card-slide", cut(card_slide, 0.0, 0.60, 2, 70, -1.5), 112, "card slide"))

    # 13. sfx-leg-bet: card placed on table (Kenney card-place-2)
    jobs.append(("sfx-leg-bet", pad_to(cut(card_place, 0.0, 0.50, 2, 70, -1.5), 0.56), 112, "bet card placed"))

    # 14. sfx-leg-end: short Tada fanfare (Freesound Tada Fanfare F by plasterbrain)
    jobs.append(("sfx-leg-end", cut(tada_f, 0.0, 1.66, 2, 220, -1.5), 96, "round-end fanfare"))

    # 15. sfx-victory: real trumpet fanfare + crowd cheer
    fan = set_rms(cut(fanfare_trumpets, 0.0, 1.95, 4, 380, None), -14.0)
    crowd = set_rms(cut(cheer2, 1.95, 3.40, 80, 320, None), -19.0)
    vic = np.zeros(int(1.95 * SR), dtype=np.float32)
    vic[:len(fan)] += fan[:len(vic)]
    co = int(0.30 * SR)
    vic[co:co + len(crowd)] += crowd[: len(vic) - co]
    vic = normalize_peak(fade(vic, 4, 220), -1.5)
    jobs.append(("sfx-victory", vic, 96, "victory fanfare + crowd"))

    # 16. sfx-crazy-twist: real camel grunt + cartoon boing + slide whistle squeak
    cg = set_rms(cut(camel_grunt, 1.30, 1.96, 8, 140, None), -13.0)
    bg = set_rms(cut(boing, 0.0, 0.98, 3, 160, None), -15.0)
    sw = set_rms(cut(slide_whistle, 0.34, 1.02, 6, 120, None), -19.0)
    crazy_len = int(1.88 * SR)
    crazy = np.zeros(crazy_len, dtype=np.float32)
    crazy[:len(cg)] += cg[:crazy_len]
    o1 = int(0.58 * SR)
    crazy[o1:o1 + len(bg)] += bg[: crazy_len - o1]
    o2 = int(0.54 * SR)
    crazy[o2:o2 + len(sw)] += sw[: crazy_len - o2]
    crazy = normalize_peak(fade(crazy, 4, 160), -1.5)
    jobs.append(("sfx-crazy-twist", crazy, 96, "camel grunt + boing + slide whistle"))

    # 17. sfx-ui-click: real interface click (Kenney interface click_001) padded tail
    jobs.append(("sfx-ui-click", pad_to(cut(ui_click, 0.0, 0.16, 1, 45, -2.0), 0.53), 112, "ui click"))

    # 18. sfx-ui-tab: soft switch click (Kenney interface switch_004)
    sw_tab = load(p(src, K_IFACE, "switch_004.ogg"))
    jobs.append(("sfx-ui-tab", pad_to(cut(sw_tab, 0.0, 0.34, 1, 70, -2.0), 0.54), 112, "ui tab"))

    sizes: dict[str, int] = {}
    for name, y, kbps, note in jobs:
        out = os.path.join(OUT_DIR, name + ".mp3")
        encode_mp3(y.astype(np.float32), out, kbps, note)
        sizes[name] = os.path.getsize(out)
    return sizes


def build_bgm(src: str) -> int:
    """16-bar (29.538 s) 130 BPM desert party loop arranged from real CC0 recordings."""
    raw = p(src, "raw")
    bpm = 130.0
    beat = 60.0 / bpm
    bars16 = 16 * 4 * beat
    n = int(round(bars16 * SR))  # 1,302,646 samples
    half = n // 2
    quarter = n // 4

    # --- Layer 1: real Turkish davul groove (120 BPM -> 130 BPM, +2 semitones E->F#)
    davul = load(p(raw, "davul.mp3"))
    davul = librosa.effects.pitch_shift(davul, sr=SR, n_steps=2)
    davul = librosa.effects.time_stretch(davul, rate=130.0 / 120.0)
    need_q = quarter + int(0.10 * SR)
    if len(davul) < need_q:
        davul = np.pad(davul, (0, need_q - len(davul)))
    davul_loop = fold_loop(davul[:need_q], quarter, int(0.10 * SR))
    davul_loop = set_rms(davul_loop, -19.5)
    davul_track = tile(davul_loop, n)

    # --- Layer 2: real Arabic 2/4 rhythm & tambourine loop (127 BPM -> 130 BPM, F#)
    a24 = load(p(raw, "arabic_2_4.mp3"))
    a24 = librosa.effects.time_stretch(a24, rate=130.0 / 127.0)
    need_h = half + int(0.12 * SR)
    if len(a24) < need_h:
        a24 = np.pad(a24, (0, need_h - len(a24)))
    a24_loop = fold_loop(a24[:need_h], half, int(0.12 * SR))
    a24_loop = set_rms(a24_loop, -19.0)
    a24_track = tile(a24_loop, n)

    # --- Layer 3: real Arabic flute loop 130 BPM (8 bars, +4 semitones D -> F#), bars 1-8
    flute = load(p(raw, "arabic_flute.mp3"))
    flute = librosa.effects.pitch_shift(flute, sr=SR, n_steps=4)
    need_f = half + int(0.22 * SR)
    if len(flute) < need_f:
        flute = np.pad(flute, (0, need_f - len(flute)))
    flute_loop = fold_loop(flute[:need_f], half, int(0.22 * SR))
    flute_loop = set_rms(flute_loop, -17.6)
    # gentle fade-out over the last half second of bars 1-8 so the saz takes over cleanly
    fo = int(0.45 * SR)
    flute_loop[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)
    flute_track = np.zeros(n, dtype=np.float32)
    flute_track[:half] = flute_loop

    # --- Layer 4: real saz jam @130 BPM (F#), 8 bars from the high-energy final section, bars 9-16
    saz = load(p(raw, "saz.mp3"))
    start_s = 0.10 + 30 * 4 * beat  # bar 31 downbeat (after the short intro)
    a = int(round(start_s * SR))
    need_s = half + int(0.35 * SR)
    seg = saz[a:a + need_s]
    if len(seg) < need_s:
        seg = np.pad(seg, (0, need_s - len(seg)))
    saz_loop = fold_loop(seg, half, int(0.35 * SR))
    saz_loop = librosa.effects.preemphasis(saz_loop, coef=0.12)  # keep it from mud (brighten lightly)
    saz_loop = set_rms(saz_loop, -17.2)
    fi = int(0.06 * SR)
    saz_loop[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
    saz_track = np.zeros(n, dtype=np.float32)
    saz_track[half:] = saz_loop

    # --- Layer 5: real single-hand claps on beats 2 and 4 (Freesound clap, CC0)
    clap_src = load(p(raw, "clap.mp3"))
    clap_hits = [cut(clap_src, 0.06, 0.30, 2, 110, -2.0), cut(clap_src, 1.22, 1.46, 2, 110, -2.0),
                 cut(clap_src, 1.87, 2.11, 2, 110, -2.0)]
    clap_track = np.zeros(n, dtype=np.float32)
    rng = np.random.default_rng(6226)
    for bar in range(16):
        for b in (1, 3):  # beat 2 and beat 4 (0-indexed 1,3)
            t = (bar * 4 + b) * beat
            hit = clap_hits[int(rng.integers(0, len(clap_hits)))]
            g = 0.55 + 0.15 * float(rng.random())
            if bar < 4:
                g *= 0.55  # build up first 4 bars
            add_wrap(clap_track, hit, int(round(t * SR)), g)
    clap_track = set_rms(clap_track, -27.5)

    mix = davul_track + a24_track + flute_track + saz_track + clap_track
    # gentle soft-knee limiter then normalize to -1.2 dBFS peak
    mix = mix - np.mean(mix)
    pk = float(np.max(np.abs(mix))) + 1e-12
    mix = mix / pk * 0.92
    mix = np.tanh(mix * 1.18) / np.tanh(1.18 * 0.92) * 0.90  # soft saturation glue
    mix = normalize_peak(mix.astype(np.float32), -1.2)

    # stereo image: davul/a24 centered, flute slightly right, saz slightly left, claps alternating
    left = mix - 0.12 * flute_track + 0.05 * saz_track
    right = mix + 0.12 * flute_track - 0.05 * saz_track
    stereo = np.stack([left, right], axis=1)
    stereo = normalize_peak(np.tanh(stereo * 1.02).astype(np.float32), -1.2)

    out = os.path.join(OUT_DIR, "bgm-oasis.mp3")
    encode_mp3(stereo, out, 160, "16-bar 130 BPM desert party loop (CC0 arrangement)")
    return os.path.getsize(out)


def build_amb(src: str) -> int:
    """24.0 s seamless oasis ambience: real desert wind over an open plain (Freesound CC0)."""
    raw = p(src, "raw")
    seconds = 24.0
    n = int(round(seconds * SR))
    tail = int(1.5 * SR)
    wind = load(p(raw, "desert_wind.mp3"))
    wind = set_rms(wind[: n + tail], -20.0)
    wind_loop = fold_loop(wind, n, tail)
    # dual-mono stereo keeps the gust clean (a Haas delay smeared it into a whoosh)
    stereo = np.stack([wind_loop, wind_loop], axis=1)
    stereo = normalize_peak(stereo.astype(np.float32), -3.0)
    edge = int(0.04 * SR)
    t = np.linspace(0, 1, edge, dtype=np.float32)
    stereo[:edge] *= np.sqrt(t)[:, None]
    stereo[-edge:] *= np.sqrt(1 - t)[:, None]
    out = os.path.join(OUT_DIR, "amb-oasis.mp3")
    encode_mp3(stereo, out, 128, "24s CC0 looping desert wind ambience")
    return os.path.getsize(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    args = ap.parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)
    ensure_sources(args.src)
    sizes: dict[str, int] = {}
    print("Building SFX...")
    sizes.update(build_sfx(args.src))
    print("Building BGM (16 bars @130 BPM, 29.538 s)...")
    sizes["bgm-oasis"] = build_bgm(args.src)
    print("Building ambience (24.0 s)...")
    sizes["amb-oasis"] = build_amb(args.src)
    expected = {k + ".mp3" for k in sizes}
    for f in os.listdir(OUT_DIR):
        if f.endswith(".mp3") and f not in expected:
            os.remove(os.path.join(OUT_DIR, f))
    total = sum(sizes.values())
    print("\nBuilt files:")
    for k in sorted(sizes):
        print(f"  {k + '.mp3':<24} {sizes[k]:>8,} bytes")
    print(f"  TOTAL {total:,} bytes ({total / 1024:.1f} KB, {total / (1024 * 1024):.2f} MB)")
    meta = {"bytes": sizes, "total": total}
    with open(os.path.join(ROOT, "scripts", "audio_v6_2_build_report.json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh, indent=2)


if __name__ == "__main__":
    main()
