import * as THREE from 'three';
import type { CamelColor, Side } from '../sim/index.js';

export const CAMEL_HEX_COLORS: Record<CamelColor, string> = {
  RED: '#C8372D',
  YELLOW: '#E5AA28',
  GREEN: '#2F8B49',
  BLUE: '#2269A8',
  PURPLE: '#7E3C9E',
  BLACK: '#262329',
  WHITE: '#F1E8D5',
};

interface Rgb { r: number; g: number; b: number; }

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function parseHex(hex: string): Rgb {
  const cleaned = hex.replace('#', '').trim();
  const full = cleaned.length === 3 ? cleaned.split('').map((ch) => ch + ch).join('') : cleaned.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 210, g: 175, b: 120 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbCss(c: Rgb, alpha = 1): string {
  const r = Math.max(0, Math.min(255, Math.round(c.r)));
  const g = Math.max(0, Math.min(255, Math.round(c.g)));
  const b = Math.max(0, Math.min(255, Math.round(c.b)));
  return alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${alpha})` : `rgb(${r}, ${g}, ${b})`;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
}

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to acquire 2D canvas context');
  return { canvas, ctx };
}

function finalizeTexture(canvas: HTMLCanvasElement, repeat = false, anisotropy = 8): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function makeWoodGrainTexture(hexColor: string, isCrazy = false): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = createPrng(hashString(`${hexColor}:${isCrazy ? 'crazy' : 'race'}`));
  const base = parseHex(hexColor);
  const warmLight: Rgb = { r: 255, g: 242, b: 214 };
  const deepUmber: Rgb = { r: 34, g: 20, b: 12 };

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, rgbCss(mixRgb(base, warmLight, isCrazy ? 0.14 : 0.22)));
  grad.addColorStop(0.5, rgbCss(base));
  grad.addColorStop(1, rgbCss(mixRgb(base, deepUmber, 0.24)));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const grainDark = mixRgb(base, deepUmber, 0.32);
  const grainLight = mixRgb(base, warmLight, 0.22);

  for (let i = 0; i < 150; i += 1) {
    const y = rand() * size;
    const amp = 2 + rand() * 8;
    const freq = (1 + Math.floor(rand() * 3)) * ((Math.PI * 2) / size);
    const phase = rand() * Math.PI * 2;
    const isLightStroke = rand() > 0.68;
    ctx.beginPath();
    ctx.strokeStyle = rgbCss(isLightStroke ? grainLight : grainDark, isLightStroke ? 0.14 : 0.18 + rand() * 0.14);
    ctx.lineWidth = 0.8 + rand() * 2.4;
    for (let x = 0; x <= size; x += 16) {
      const py = y + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, py);
      else ctx.lineTo(x, py);
    }
    ctx.stroke();
  }

  for (let k = 0; k < 3; k += 1) {
    const kx = 80 + rand() * (size - 160);
    const ky = 80 + rand() * (size - 160);
    const rx = 20 + rand() * 28;
    const ry = 6 + rand() * 10;
    for (let ring = 1; ring <= 4; ring += 1) {
      ctx.beginPath();
      ctx.ellipse(kx, ky, rx * (ring / 4), ry * (ring / 4), (rand() - 0.5) * 0.2, 0, Math.PI * 2);
      ctx.strokeStyle = rgbCss(grainDark, 0.12);
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  }

  if (isCrazy) {
    ctx.fillStyle = base.r + base.g + base.b < 240 ? 'rgba(232, 185, 92, 0.45)' : 'rgba(62, 42, 26, 0.28)';
    ctx.fillRect(0, 34, size, 8);
    ctx.fillRect(0, size - 42, size, 8);
  }

  const edgeGrad = ctx.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.68);
  edgeGrad.addColorStop(0, 'rgba(255, 244, 220, 0.08)');
  edgeGrad.addColorStop(0.75, 'rgba(255, 240, 200, 0.0)');
  edgeGrad.addColorStop(1, 'rgba(255, 232, 185, 0.22)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, size, size);

  return finalizeTexture(canvas, true, 8);
}

export function makeSaddleTexture(color: CamelColor): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const schemes: Record<CamelColor, { bg: string; secondary: string; motif: string; trim: string; pattern: string }> = {
    RED: { bg: '#8C1F1A', secondary: '#C9382B', motif: '#F7DC94', trim: '#E6B34B', pattern: 'diamonds' },
    YELLOW: { bg: '#B97814', secondary: '#E8B130', motif: '#5A1B16', trim: '#FFF0C2', pattern: 'chevrons' },
    GREEN: { bg: '#1B5E31', secondary: '#2E8B4B', motif: '#F6DE97', trim: '#E4B145', pattern: 'stars' },
    BLUE: { bg: '#144472', secondary: '#236DA8', motif: '#72E6DC', trim: '#F1C765', pattern: 'waves' },
    PURPLE: { bg: '#4E2068', secondary: '#7D3B9E', motif: '#F9D678', trim: '#F4E6C4', pattern: 'stripes' },
    BLACK: { bg: '#1C1920', secondary: '#352E3A', motif: '#E85543', trim: '#E5B44D', pattern: 'zigzag' },
    WHITE: { bg: '#D8CCB4', secondary: '#F2E8D5', motif: '#234C7A', trim: '#C99235', pattern: 'lattice' },
  };
  const scheme = schemes[color];
  ctx.fillStyle = scheme.bg;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = scheme.secondary;
  ctx.fillRect(28, 28, size - 56, size - 88);

  ctx.strokeStyle = 'rgba(255, 248, 230, 0.07)';
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 6) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(40, 40, size - 80, size - 112);
  ctx.clip();
  ctx.strokeStyle = scheme.motif;
  ctx.fillStyle = scheme.motif;
  ctx.lineWidth = 5;

  if (scheme.pattern === 'diamonds') {
    for (let y = 48; y < size - 60; y += 64) {
      for (let x = 48; x < size - 40; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x + 32, y + 6); ctx.lineTo(x + 58, y + 32);
        ctx.lineTo(x + 32, y + 58); ctx.lineTo(x + 6, y + 32);
        ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.arc(x + 32, y + 32, 6, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (scheme.pattern === 'chevrons') {
    for (let y = 52; y < size - 60; y += 44) {
      ctx.beginPath();
      for (let x = 20; x <= size - 20; x += 48) {
        ctx.moveTo(x, y + 18); ctx.lineTo(x + 24, y); ctx.lineTo(x + 48, y + 18);
      }
      ctx.stroke();
    }
  } else if (scheme.pattern === 'stars') {
    for (let y = 84; y < size - 80; y += 84) {
      for (let x = 84; x < size - 60; x += 84) {
        ctx.beginPath();
        for (let i = 0; i < 16; i += 1) {
          const a = (i * Math.PI) / 8;
          const r = i % 2 === 0 ? 24 : 10;
          if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
          else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        ctx.closePath(); ctx.fill();
      }
    }
  } else if (scheme.pattern === 'waves') {
    for (let y = 68; y < size - 70; y += 46) {
      ctx.beginPath();
      for (let x = 32; x <= size - 32; x += 8) {
        const wy = y + Math.sin((x / 54) * Math.PI * 2) * 14;
        if (x === 32) ctx.moveTo(x, wy); else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  } else if (scheme.pattern === 'stripes') {
    for (let x = 58; x < size - 50; x += 44) {
      ctx.fillRect(x, 40, 12, size - 112);
      for (let y = 66; y < size - 85; y += 44) {
        ctx.beginPath(); ctx.arc(x + 28, y, 6, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (scheme.pattern === 'zigzag') {
    ctx.lineWidth = 7;
    for (let y = 68; y < size - 80; y += 58) {
      ctx.beginPath();
      for (let x = 36; x <= size - 36; x += 36) {
        const zy = y + (((x - 36) / 36) % 2 === 0 ? -16 : 16);
        if (x === 36) ctx.moveTo(x, zy); else ctx.lineTo(x, zy);
      }
      ctx.stroke();
    }
  } else {
    ctx.lineWidth = 4;
    for (let i = -size; i < size * 2; i += 48) {
      ctx.beginPath(); ctx.moveTo(i, 40); ctx.lineTo(i + size, size - 72); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + size, 40); ctx.lineTo(i, size - 72); ctx.stroke();
    }
  }
  ctx.restore();

  ctx.strokeStyle = scheme.trim;
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, size - 40, size - 76);
  ctx.lineWidth = 3;
  ctx.strokeRect(34, 34, size - 68, size - 104);

  ctx.fillStyle = '#E8B84B';
  for (let x = 22; x < size - 22; x += 24) {
    ctx.fillRect(x, size - 54, 10, 40);
    ctx.beginPath(); ctx.arc(x + 5, size - 12, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#B87E22'; ctx.fillRect(x - 1, size - 44, 12, 5);
    ctx.fillStyle = '#E8B84B';
  }
  return finalizeTexture(canvas, false, 8);
}

export function makeSandstoneTileTexture(spaceNumber: number, isFinish = false): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = createPrng(spaceNumber * 9187 + (isFinish ? 777 : 0));

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#E9CE9F');
  grad.addColorStop(0.5, '#DEC08D');
  grad.addColorStop(1, '#CCA66E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 1.6;
    ctx.fillStyle = rand() > 0.5 ? `rgba(128, 86, 44, ${0.06 + rand() * 0.1})` : `rgba(255, 245, 224, ${0.07 + rand() * 0.1})`;
    ctx.fillRect(x, y, r, r);
  }

  ctx.strokeStyle = 'rgba(255, 246, 226, 0.58)'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, size - 16, size - 16);
  ctx.strokeStyle = 'rgba(110, 74, 38, 0.55)'; ctx.lineWidth = 6; ctx.strokeRect(20, 20, size - 40, size - 40);
  ctx.strokeStyle = 'rgba(122, 82, 42, 0.36)'; ctx.lineWidth = 4; ctx.strokeRect(42, 42, size - 84, size - 84);

  const drawCornerInlay = (cx: number, cy: number, dx: number, dy: number): void => {
    ctx.save(); ctx.translate(cx, cy); ctx.scale(dx, dy);
    ctx.fillStyle = '#C45B3A'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(56, 0); ctx.lineTo(0, 56); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2B9C9F'; ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(38, 8); ctx.lineTo(8, 38); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#F0C76B'; ctx.beginPath(); ctx.arc(16, 16, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };
  drawCornerInlay(44, 44, 1, 1);
  drawCornerInlay(size - 44, 44, -1, 1);
  drawCornerInlay(44, size - 44, 1, -1);
  drawCornerInlay(size - 44, size - 44, -1, -1);

  if (isFinish) {
    const cell = 22;
    const startX = size / 2 - cell * 4;
    const startY = 66;
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#5C3A1E' : '#F4D484';
        ctx.fillRect(startX + col * cell, startY + row * cell, cell, cell);
      }
    }
    ctx.strokeStyle = '#6D4320'; ctx.lineWidth = 3; ctx.strokeRect(startX, startY, cell * 8, cell * 2);
  }

  const label = String(spaceNumber);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${isFinish ? 190 : 216}px Georgia, "Times New Roman", serif`;
  const textY = isFinish ? size * 0.59 : size * 0.52;
  ctx.fillStyle = 'rgba(255, 245, 222, 0.65)'; ctx.fillText(label, size / 2 + 4, textY + 5);
  ctx.fillStyle = 'rgba(72, 42, 18, 0.45)'; ctx.fillText(label, size / 2 - 2, textY - 2);
  ctx.fillStyle = '#54351C'; ctx.fillText(label, size / 2, textY);

  return finalizeTexture(canvas, false, 8);
}

export function makePyramidStoneTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = createPrng(8821);
  ctx.fillStyle = '#DFC08B';
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < 8; row += 1) {
    const y = row * 64;
    const offset = (row % 2) * 42;
    for (let x = -64; x < size + 64; x += 84) {
      const shade = 0.92 + rand() * 0.14;
      ctx.fillStyle = `rgb(${Math.round(218 * shade)}, ${Math.round(186 * shade)}, ${Math.round(132 * shade)})`;
      ctx.fillRect(x + offset + 2, y + 2, 80, 60);
      ctx.strokeStyle = 'rgba(104, 68, 32, 0.36)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + offset + 2, y + 2, 80, 60);
    }
  }
  for (let i = 0; i < 2000; i += 1) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(110,74,36,0.1)' : 'rgba(255,244,218,0.12)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  return finalizeTexture(canvas, true, 8);
}

export function makeDesertSandTexture(): THREE.CanvasTexture {
  const size = 1024;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = createPrng(42071);
  ctx.fillStyle = '#E5C083';
  ctx.fillRect(0, 0, size, size);

  const rippleCount = 18;
  for (let i = 0; i < rippleCount; i += 1) {
    const baseY = (i / rippleCount) * size;
    const bandH = size / rippleCount;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const wave = Math.sin((x / size) * Math.PI * 2 + i * 0.55) * 14 + Math.sin((x / size) * Math.PI * 6 - i * 0.35) * 4;
      if (x === 0) ctx.moveTo(x, baseY + wave); else ctx.lineTo(x, baseY + wave);
    }
    ctx.strokeStyle = 'rgba(255, 242, 208, 0.19)'; ctx.lineWidth = bandH * 0.42; ctx.stroke();

    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const wave = Math.sin((x / size) * Math.PI * 2 + i * 0.55) * 14 + Math.sin((x / size) * Math.PI * 6 - i * 0.35) * 4;
      if (x === 0) ctx.moveTo(x, baseY + bandH * 0.48 + wave); else ctx.lineTo(x, baseY + bandH * 0.48 + wave);
    }
    ctx.strokeStyle = 'rgba(186, 132, 66, 0.13)'; ctx.lineWidth = bandH * 0.36; ctx.stroke();
  }

  for (let i = 0; i < 8000; i += 1) {
    const warm = rand();
    ctx.fillStyle = warm > 0.72 ? 'rgba(255, 248, 224, 0.22)' : warm > 0.35 ? 'rgba(176, 124, 62, 0.14)' : 'rgba(132, 86, 38, 0.09)';
    ctx.fillRect(rand() * size, rand() * size, 1.8, 1.8);
  }
  const tex = finalizeTexture(canvas, true, 8);
  tex.repeat.set(9, 9);
  return tex;
}

export function makeOasisWaterTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = createPrng(99103);
  ctx.fillStyle = '#22A8AE';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 18; i += 1) {
    const cx = rand() * size; const cy = rand() * size; const r = 50 + rand() * 85;
    const deep = i % 2 === 0;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox; const py = cy + oy;
        if (px < -r || px > size + r || py < -r || py > size + r) continue;
        const pool = ctx.createRadialGradient(px, py, 6, px, py, r);
        pool.addColorStop(0, deep ? 'rgba(12, 104, 122, 0.24)' : 'rgba(116, 232, 224, 0.22)');
        pool.addColorStop(1, 'rgba(12, 104, 122, 0)');
        ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  for (let i = 0; i < 38; i += 1) {
    const cx = rand() * size; const cy = rand() * size; const rx = 18 + rand() * 42; const ry = 12 + rand() * 30;
    const rot = rand() * Math.PI; const alpha = 0.16 + rand() * 0.22;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox; const py = cy + oy;
        if (px < -rx || px > size + rx || py < -ry || py > size + ry) continue;
        ctx.beginPath(); ctx.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(176, 250, 245, ${alpha})`; ctx.lineWidth = 2.4; ctx.stroke();
      }
    }
  }
  const tex = finalizeTexture(canvas, true, 8);
  tex.repeat.set(3, 3);
  return tex;
}

export function makeTentStripeTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const stripeW = size / 8;
  for (let i = 0; i < 8; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(i * stripeW, 0, stripeW + 1, size);
    ctx.fillStyle = 'rgba(54, 30, 14, 0.14)';
    ctx.fillRect(i * stripeW, 0, 2, size);
  }
  const shade = ctx.createLinearGradient(0, 0, 0, size);
  shade.addColorStop(0, 'rgba(255, 246, 224, 0.14)');
  shade.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
  shade.addColorStop(1, 'rgba(60, 32, 12, 0.22)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#E6B954';
  ctx.fillRect(0, size - 34, size, 12);
  return finalizeTexture(canvas, true, 8);
}

export function makeDieFaceTexture(color: string, pips: 1 | 2 | 3): THREE.CanvasTexture {
  const { canvas, ctx: c } = makeCanvas(128, 128);
  const b = parseHex(color[0] === '#' ? color : (CAMEL_HEX_COLORS[color as CamelColor] ?? '#C9A875'));
  const l = mixRgb(b, { r: 255, g: 242, b: 215 }, 0.25);
  const d = mixRgb(b, { r: 34, g: 18, b: 8 }, 0.42);
  const g = c.createLinearGradient(0, 0, 128, 128);
  g.addColorStop(0, rgbCss(l)); g.addColorStop(1, rgbCss(d));
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  const r = createPrng(hashString(color + pips));
  c.strokeStyle = rgbCss(d, 0.18);
  for (let i = 0; i < 8; i += 1) {
    const y = r() * 128;
    c.beginPath(); c.moveTo(0, y); c.lineTo(128, y + (r() - 0.5) * 6); c.stroke();
  }
  c.strokeStyle = rgbCss(l, 0.55); c.lineWidth = 6; c.strokeRect(5, 5, 118, 118);
  const ink = b.r * 0.3 + b.g * 0.59 + b.b * 0.11 > 165 ? '#2C1B10' : '#FFF7E4';
  const pts: ReadonlyArray<[number, number]> = pips === 1 ? [[64, 64]] : pips === 2 ? [[40, 40], [88, 88]] : [[36, 36], [64, 64], [92, 92]];
  for (const [x, y] of pts) {
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.arc(x + 2, y + 2, 13, 0, 6.29); c.fill();
    c.fillStyle = ink; c.beginPath(); c.arc(x, y, 12, 0, 6.29); c.fill();
  }
  return finalizeTexture(canvas, false, 4);
}

export function makeSpectatorTileTexture(side: Side, ownerInitial: string): THREE.CanvasTexture {
  const { canvas, ctx: c } = makeCanvas(128, 128);
  const ok = side === 'CHEER';
  c.fillStyle = ok ? '#218A74' : '#B63E28'; c.fillRect(0, 0, 128, 128);
  c.strokeStyle = '#F2C96B'; c.lineWidth = 8; c.strokeRect(6, 6, 116, 116);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#FFF6DF'; c.font = 'bold 48px Georgia,serif'; c.fillText(ok ? '+1' : '-1', 64, 52);
  c.fillStyle = '#F2C96B'; c.beginPath(); c.arc(64, 98, 18, 0, 6.29); c.fill();
  c.fillStyle = '#2B180C'; c.font = 'bold 18px sans-serif'; c.fillText((ownerInitial || 'ค').slice(0, 2), 64, 99);
  return finalizeTexture(canvas, false, 4);
}
