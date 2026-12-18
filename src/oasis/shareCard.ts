// Shareable award card (V4-M5). Everything is drawn procedurally in canvas:
// no external image, no bundled art, so it stays 100% original and offline.
import type { AwardRow } from './awards.js';

export interface AwardCardInput {
  roomCode: string;
  dateLabel: string;
  rows: AwardRow[];
}

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1920;

const FONT = "'Prompt', 'Noto Sans Thai', 'Leelawadee UI', system-ui, sans-serif";
const GOLD = '#f0c86a';
const PARCHMENT = '#f7e7c6';
const PARCHMENT_DIM = 'rgba(247, 231, 198, 0.68)';
const INK = '#2a1a10';

function fitText(
  ctx: CanvasRenderingContext2D, text: string, maxWidth: number, base: number, min: number,
): string {
  let size = base;
  while (size > min) {
    ctx.font = `700 ${size}px ${FONT}`;
    if (ctx.measureText(text).width <= maxWidth) return text;
    size -= 2;
  }
  ctx.font = `700 ${min}px ${FONT}`;
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1) {
    out = out.slice(0, -1);
    if (ctx.measureText(`${out}…`).width <= maxWidth) return `${out}…`;
  }
  return out;
}

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string, x: number, y: number, opts: {
    maxWidth: number; size: number; min?: number; weight?: number;
    color?: string; align?: CanvasTextAlign; letterSpacing?: number;
  },
): void {
  const size = opts.size;
  const min = opts.min ?? Math.max(14, Math.round(size * 0.6));
  const content = fitText(ctx, text, opts.maxWidth, size, min);
  ctx.font = `${opts.weight ?? 700} ${size}px ${FONT}`;
  ctx.fillStyle = opts.color ?? PARCHMENT;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(content, x, y);
}

function dune(
  ctx: CanvasRenderingContext2D, y: number, amp: number, phase: number, color: string,
): void {
  ctx.beginPath();
  ctx.moveTo(0, CARD_HEIGHT);
  ctx.lineTo(0, y);
  const step = 60;
  for (let x = 0; x <= CARD_WIDTH + step; x += step) {
    const wave = Math.sin((x / CARD_WIDTH) * Math.PI * 2 + phase) * amp
      + Math.sin((x / CARD_WIDTH) * Math.PI * 4.3 + phase * 1.7) * amp * 0.35;
    ctx.lineTo(x, y + wave);
  }
  ctx.lineTo(CARD_WIDTH, CARD_HEIGHT);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function camelSilhouette(
  ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.beginPath();
  // body
  ctx.ellipse(0, 0, 46, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  // hump
  ctx.beginPath();
  ctx.ellipse(-6, -20, 20, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  // neck + head
  ctx.beginPath();
  ctx.moveTo(32, -8);
  ctx.quadraticCurveTo(54, -22, 52, -52);
  ctx.quadraticCurveTo(51, -66, 62, -68);
  ctx.quadraticCurveTo(74, -69, 72, -58);
  ctx.quadraticCurveTo(70, -50, 62, -48);
  ctx.quadraticCurveTo(64, -26, 40, -2);
  ctx.closePath();
  ctx.fill();
  // legs
  for (const [lx, lw] of [[-30, 9], [-14, 8], [14, 8], [30, 9]] as const) {
    ctx.fillRect(lx, 12, lw, 52);
  }
  ctx.restore();
}

export function createAwardCardCanvas(input: AwardCardInput): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const sky = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT * 0.72);
  sky.addColorStop(0, '#1b1030');
  sky.addColorStop(0.35, '#4a2154');
  sky.addColorStop(0.62, '#b4553f');
  sky.addColorStop(0.82, '#e8944f');
  sky.addColorStop(1, '#f6c86e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Sun disc behind the title.
  const sun = ctx.createRadialGradient(CARD_WIDTH / 2, 560, 20, CARD_WIDTH / 2, 560, 300);
  sun.addColorStop(0, 'rgba(255, 226, 160, 0.95)');
  sun.addColorStop(0.55, 'rgba(255, 190, 110, 0.35)');
  sun.addColorStop(1, 'rgba(255, 190, 110, 0)');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(CARD_WIDTH / 2, 560, 320, 0, Math.PI * 2);
  ctx.fill();

  dune(ctx, 760, 34, 0.4, '#8c3f3a');
  dune(ctx, 850, 26, 2.1, '#6b2f36');
  dune(ctx, 960, 18, 4.4, '#3f1a2a');

  // Oasis pool.
  ctx.beginPath();
  ctx.ellipse(CARD_WIDTH * 0.62, 900, 210, 46, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(86, 176, 190, 0.55)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(CARD_WIDTH * 0.62, 894, 176, 32, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(190, 240, 240, 0.35)';
  ctx.fill();

  camelSilhouette(ctx, 250, 828, 1.05, 'rgba(28, 12, 24, 0.92)');
  camelSilhouette(ctx, 470, 872, 0.72, 'rgba(28, 12, 24, 0.78)');
  camelSilhouette(ctx, 860, 852, 0.9, 'rgba(28, 12, 24, 0.86)');

  // Gold frame.
  ctx.strokeStyle = 'rgba(240, 200, 106, 0.85)';
  ctx.lineWidth = 6;
  ctx.strokeRect(34, 34, CARD_WIDTH - 68, CARD_HEIGHT - 68);
  ctx.strokeStyle = 'rgba(240, 200, 106, 0.32)';
  ctx.lineWidth = 2;
  ctx.strokeRect(52, 52, CARD_WIDTH - 104, CARD_HEIGHT - 104);

  drawText(ctx, 'CAMEL UP', CARD_WIDTH / 2, 190, {
    maxWidth: 900, size: 132, min: 60, color: GOLD, align: 'center',
  });
  drawText(ctx, 'OASIS PARTY', CARD_WIDTH / 2, 268, {
    maxWidth: 820, size: 58, min: 28, color: PARCHMENT, align: 'center',
  });
  drawText(ctx, 'สรุปผลการแข่ง', CARD_WIDTH / 2, 348, {
    maxWidth: 760, size: 44, min: 22, color: PARCHMENT_DIM, align: 'center', weight: 600,
  });

  // Room chip.
  const chipW = 340;
  const chipX = (CARD_WIDTH - chipW) / 2;
  ctx.fillStyle = 'rgba(20, 10, 20, 0.55)';
  ctx.strokeStyle = 'rgba(240, 200, 106, 0.6)';
  ctx.lineWidth = 3;
  const rounded = (x: number, y: number, w: number, h: number, r: number): void => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  rounded(chipX, 400, chipW, 78, 39);
  ctx.fill();
  ctx.stroke();
  drawText(ctx, `ห้อง ${input.roomCode}`, CARD_WIDTH / 2, 452, {
    maxWidth: chipW - 48, size: 44, min: 22, color: GOLD, align: 'center',
  });

  // Ranking rows.
  const rowTop = 1060;
  const rowH = 132;
  const rows = input.rows.slice(0, 5);
  rows.forEach((row, i) => {
    const y = rowTop + i * rowH;
    const x = 120;
    const w = CARD_WIDTH - 240;
    ctx.fillStyle = row.isWinner ? 'rgba(240, 200, 106, 0.18)' : 'rgba(20, 10, 20, 0.42)';
    ctx.strokeStyle = row.isWinner ? 'rgba(240, 200, 106, 0.75)' : 'rgba(247, 231, 198, 0.22)';
    ctx.lineWidth = row.isWinner ? 3 : 2;
    rounded(x, y, w, rowH - 16, 22);
    ctx.fill();
    ctx.stroke();

    // Rank badge.
    ctx.beginPath();
    ctx.arc(x + 58, y + 58, 34, 0, Math.PI * 2);
    ctx.fillStyle = row.isWinner ? GOLD : 'rgba(247, 231, 198, 0.16)';
    ctx.fill();
    ctx.fillStyle = row.isWinner ? INK : PARCHMENT;
    ctx.font = `800 34px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), x + 58, y + 60);

    drawText(ctx, row.name, x + 116, y + 50, {
      maxWidth: w - 360, size: 44, min: 22, color: PARCHMENT,
    });
    drawText(ctx, `${row.coins} เหรียญ`, x + w - 28, y + 50, {
      maxWidth: 220, size: 38, min: 20, color: GOLD, align: 'right',
    });
    drawText(ctx, `${row.badge} ${row.title}`, x + 116, y + 96, {
      maxWidth: w - 160, size: 32, min: 18, color: row.isWinner ? GOLD : PARCHMENT_DIM,
    });
  });

  drawText(ctx, input.dateLabel, CARD_WIDTH / 2, 1810, {
    maxWidth: 860, size: 30, min: 16, color: 'rgba(247, 231, 198, 0.5)', align: 'center', weight: 500,
  });

  return canvas;
}

export function createAwardCardDataUrl(input: AwardCardInput): string {
  return createAwardCardCanvas(input).toDataURL('image/png');
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(',');
  const mime = /:(.*?);/.exec(head)?.[1] ?? 'image/png';
  const binary = atob(body ?? '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export type ShareOutcome = 'shared' | 'downloaded' | 'failed';

/** Native share sheet when the browser allows files, download otherwise. */
export async function shareAwardCard(
  dataUrl: string, filename = 'camel-up-oasis-award.png',
): Promise<ShareOutcome> {
  try {
    const blob = dataUrlToBlob(dataUrl);
    const file = new File([blob], filename, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
    if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], title: 'CAMEL UP — Oasis Party' });
      return 'shared';
    }
  } catch {
    // Fall through to download.
  }
  try {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
