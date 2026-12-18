"""
Oasis 3D v6.2 - Animated WebP Cut-in builder.

Turns the three static 480x300 cut-in illustrations kept in scripts/cutin_v6_2_src/
into animated WebP files (16:10, 400x250, 12 frames @ 80 ms, seamless loop) sized
~80-150 KB each, written to public/oasis_v6/cutin-{cheer,boo,crazy}.webp.

Artwork is original (generated for this project in v6); no third-party art is used.
"""
from __future__ import annotations

import math
import os
import random

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "scripts", "cutin_v6_2_src")
DST = os.path.join(ROOT, "public", "oasis_v6")
W, H = 400, 250
FRAMES = 12
DURATION = 80  # ms per frame -> 0.96 s loop
GW, GH = 80, 50


def _glow_small(color: tuple[int, int, int], alpha: float, t: float, mode: str) -> Image.Image:
    layer = Image.new("RGB", (GW, GH), (0, 0, 0))
    px = layer.load()
    cx, cy = GW * 0.5, GH * 0.42
    for y in range(GH):
        for x in range(GW):
            d = math.hypot((x - cx) / (GW * 0.62), (y - cy) / (GH * 0.62))
            fall = max(0.0, 1.0 - d)
            if mode == "pulse":
                k = (0.34 + 0.34 * math.sin(2 * math.pi * t)) * fall * alpha
            elif mode == "sweep":
                band = math.exp(-(((x / GW) - ((t * 1.35) % 1.25) + 0.1) ** 2) / 0.02)
                k = band * fall * alpha
            elif mode == "flash":
                k = (0.5 + 0.5 * math.sin(4 * math.pi * t)) * (0.35 + 0.65 * fall) * alpha
            else:
                k = fall * alpha
            px[x, y] = (min(255, int(color[0] * k)), min(255, int(color[1] * k)), min(255, int(color[2] * k)))
    return layer.filter(ImageFilter.GaussianBlur(1.6)).resize((W, H), Image.BICUBIC)


def star(draw: ImageDraw.ImageDraw, x: float, y: float, r: float, fill) -> None:
    pts = []
    for i in range(10):
        ang = -math.pi / 2 + i * math.pi / 5
        rad = r if i % 2 == 0 else r * 0.44
        pts.append((x + math.cos(ang) * rad, y + math.sin(ang) * rad))
    draw.polygon(pts, fill=fill)


def particles(draw: ImageDraw.ImageDraw, t: float, kind: str) -> None:
    rnd = random.Random({"cheer": 11, "boo": 23, "crazy": 37}[kind])
    if kind == "cheer":
        colors = [(255, 224, 110), (255, 120, 120), (110, 235, 200), (255, 255, 245), (255, 170, 60)]
        n, pkind = 18, "rise"
    elif kind == "boo":
        colors = [(255, 92, 52), (255, 150, 40), (255, 210, 90), (190, 40, 30)]
        n, pkind = 16, "embers"
    else:
        colors = [(255, 240, 140), (255, 255, 255), (210, 150, 255), (255, 190, 70)]
        n, pkind = 14, "stars"
    for _ in range(n):
        phase = rnd.random()
        x0 = rnd.uniform(0, W)
        size = rnd.uniform(2.6, 6.0)
        col = rnd.choice(colors)
        u = (t + phase) % 1.0
        if pkind == "rise":
            y = H + 10 - u * (H + 20)
            x = x0 + math.sin((u * 2.4 + phase) * math.tau) * 14
            a = int(235 * (0.35 + 0.65 * math.sin(math.pi * u)))
        elif pkind == "embers":
            y = H + 8 - u * (H + 14)
            x = x0 + math.sin((u * 3.0 + phase) * math.tau) * 18
            a = int(230 * (0.45 + 0.55 * math.sin(math.pi * u)))
        else:
            ang = (phase + u) * math.tau
            rad = 34 + phase * 58
            cx = W * 0.5 + (phase - 0.5) * W * 0.7
            cy = H * 0.32 + (rnd.random() - 0.5) * 66
            x = cx + math.cos(ang) * rad * 0.7
            y = cy + math.sin(ang) * rad * 0.38
            a = int(230 * (0.35 + 0.65 * math.sin(math.pi * u)))
        fill = (col[0], col[1], col[2], max(0, min(255, a)))
        if pkind == "stars":
            star(draw, x, y, size + 1.8, fill)
        elif pkind == "embers":
            draw.ellipse((x - size * 0.6, y - size * 0.6, x + size * 0.6, y + size * 0.6), fill=fill)
        else:
            ang = (u * 3 + phase) * math.tau
            pts = []
            for dx, dy in ((-size, -size * 0.5), (size, -size * 0.5), (size, size * 0.5), (-size, size * 0.5)):
                pts.append((x + dx * math.cos(ang) - dy * math.sin(ang), y + dx * math.sin(ang) + dy * math.cos(ang)))
            draw.polygon(pts, fill=fill)


def transform(base: Image.Image, t: float, cfg: dict) -> Image.Image:
    img = base.convert("RGB")
    img = ImageEnhance.Brightness(img).enhance(cfg["bright"](t))
    img = ImageEnhance.Contrast(img).enhance(cfg.get("contrast", 1.04))
    scale = cfg["scale"](t)
    angle = cfg["angle"](t)
    dx, dy = cfg["shift"](t)
    nw, nh = int(W * scale), int(H * scale)
    img = img.resize((nw, nh), Image.BICUBIC)
    if angle:
        img = img.rotate(angle, resample=Image.BICUBIC, expand=False)
    left = (nw - W) // 2 + int(dx)
    top = (nh - H) // 2 + int(dy)
    if left < 0 or top < 0:
        canvas = Image.new("RGB", (W, H), (18, 10, 6))
        canvas.paste(img, (max(-W * 2, left), max(-H * 2, top)))
        img = canvas
    else:
        img = img.crop((left, top, left + W, top + H))
    return img


def build(kind: str, src_path: str, out_path: str) -> int:
    base = Image.open(src_path).convert("RGB").resize((W, H), Image.LANCZOS)

    if kind == "cheer":
        cfg = dict(
            bright=lambda t: 1.02 + 0.045 * math.sin(2 * math.pi * t),
            scale=lambda t: 1.02 + 0.035 * math.sin(2 * math.pi * t),
            angle=lambda t: 1.1 * math.sin(2 * math.pi * t),
            shift=lambda t: (0.0, -3.5 * abs(math.sin(2 * math.pi * t))),
        )
        glows = [((255, 196, 64), 0.42, "pulse"), ((80, 220, 255), 0.26, "sweep")]
    elif kind == "boo":
        cfg = dict(
            bright=lambda t: 0.97 + 0.045 * math.sin(4 * math.pi * t),
            scale=lambda t: 1.035 + 0.018 * math.cos(4 * math.pi * t),
            angle=lambda t: 1.5 * math.sin(4 * math.pi * t),
            shift=lambda t: (4.5 * math.sin(4 * math.pi * t), 1.5 * math.cos(4 * math.pi * t)),
            contrast=1.08,
        )
        glows = [((255, 80, 42), 0.40, "flash"), ((255, 170, 40), 0.22, "pulse")]
    else:
        cfg = dict(
            bright=lambda t: 1.03 + 0.045 * math.sin(4 * math.pi * t),
            scale=lambda t: 1.04 + 0.03 * math.sin(4 * math.pi * t),
            angle=lambda t: 2.6 * math.sin(2 * math.pi * t),
            shift=lambda t: (2.0 * math.sin(4 * math.pi * t), -2.5 * abs(math.sin(2 * math.pi * t))),
        )
        glows = [((170, 92, 255), 0.44, "pulse"), ((255, 214, 72), 0.26, "sweep")]

    frames: list[Image.Image] = []
    for i in range(FRAMES):
        t = i / FRAMES
        img = transform(base, t, cfg)
        for color, alpha, mode in glows:
            tt = (t + 0.15) % 1.0 if mode == "sweep" else t
            img = ImageChops.add(img, _glow_small(color, alpha, tt, mode))
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        particles(ImageDraw.Draw(ov), t, kind)
        img = Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")
        frames.append(img)

    target_lo, target_hi, aim = 84 * 1024, 142 * 1024, 118 * 1024
    chosen = None
    for q in (80, 74, 68, 62, 56, 50, 44, 38, 32, 26, 20, 15, 12, 10, 8, 6, 4):
        frames[0].save(
            out_path, format="WEBP", save_all=True, append_images=frames[1:],
            duration=DURATION, loop=0, quality=q, method=6, minimize_size=True, allow_mixed=False,
        )
        size = os.path.getsize(out_path)
        chosen = (q, size)
        if size <= target_hi:
            if size < target_lo and q < 80:
                pass
            break
    return chosen[1]


def main() -> None:
    os.makedirs(DST, exist_ok=True)
    for kind in ("cheer", "boo", "crazy"):
        src_path = os.path.join(SRC, f"cutin-{kind}.webp")
        out_path = os.path.join(DST, f"cutin-{kind}.webp")
        size = build(kind, src_path, out_path)
        im = Image.open(out_path)
        print(f"cutin-{kind}.webp: {size:,} bytes, frames={getattr(im, 'n_frames', 1)}, size={im.size}, animated={getattr(im, 'is_animated', False)}")


if __name__ == "__main__":
    main()
