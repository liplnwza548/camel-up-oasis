import type { RacingColor } from '../sim/index.js';

export interface CamelPalette {
  color: RacingColor;
  thaiName: string;
  primary: string;
  deep: string;
  light: string;
  saddle: string;
  saddleTrim: string;
  badgeBg: string;
  frameStroke: string;
}

export const CAMEL_PALETTES: Record<RacingColor, CamelPalette> = {
  RED: {
    color: 'RED', thaiName: 'แดง', primary: '#C4342D', deep: '#7E1A16', light: '#E35B52',
    saddle: '#F0B642', saddleTrim: '#FFF2CC', badgeBg: '#B62B24', frameStroke: '#9E241E',
  },
  YELLOW: {
    color: 'YELLOW', thaiName: 'เหลือง', primary: '#D79E28', deep: '#8E6110', light: '#F3C756',
    saddle: '#2F6F8F', saddleTrim: '#FBF0CC', badgeBg: '#C48A1B', frameStroke: '#A67214',
  },
  GREEN: {
    color: 'GREEN', thaiName: 'เขียว', primary: '#2F8A47', deep: '#195429', light: '#52B46A',
    saddle: '#E8B63E', saddleTrim: '#F9F3D2', badgeBg: '#27773C', frameStroke: '#1E6130',
  },
  BLUE: {
    color: 'BLUE', thaiName: 'ฟ้า', primary: '#2B6FA8', deep: '#16416A', light: '#4F95D1',
    saddle: '#E7B44A', saddleTrim: '#FFF4D4', badgeBg: '#225D91', frameStroke: '#1B4B75',
  },
  PURPLE: {
    color: 'PURPLE', thaiName: 'ม่วง', primary: '#7D3EA8', deep: '#4A1F6B', light: '#A563D1',
    saddle: '#EBB844', saddleTrim: '#FFF3D1', badgeBg: '#6B3194', frameStroke: '#552478',
  },
};

export const CAMEL_ART_URLS: Record<RacingColor, string> = {
  RED: './oasis_v5/camel-red.webp',
  YELLOW: './oasis_v5/camel-yellow.webp',
  GREEN: './oasis_v5/camel-green.webp',
  BLUE: './oasis_v5/camel-blue.webp',
  PURPLE: './oasis_v5/camel-purple.webp',
};

export const AVATAR_ART_URLS: readonly string[] = [
  './oasis_v5/avatar-0.webp',
  './oasis_v5/avatar-1.webp',
  './oasis_v5/avatar-2.webp',
  './oasis_v5/avatar-3.webp',
  './oasis_v5/avatar-4.webp',
  './oasis_v5/avatar-5.webp',
] as const;

export const HOWTO_ART_URLS: readonly string[] = [
  './oasis_v5/howto-1.webp',
  './oasis_v5/howto-2.webp',
  './oasis_v5/howto-3.webp',
  './oasis_v5/howto-4.webp',
] as const;

export const CUTIN_ART_URLS = {
  cheer: './oasis_v6/cutin-cheer.webp',
  boo: './oasis_v6/cutin-boo.webp',
  crazy: './oasis_v6/cutin-crazy.webp',
  legEnd: './oasis_v6/cutin-leg-end.webp',
} as const;

/** v6.2: icon-dominant short labels shown on the Cut-in sticker (the only text on the card). */
export const CUTIN_SHORT_LABELS = {
  cheer: '+1',
  boo: '-1',
  crazy: 'อูฐป่วน!',
} as const;

export const OVERALL_WINNER_ICON = '👑';
export const OVERALL_LOSER_ICON = '🐢';
export const LEADER_CROWN_ICON = '👑';

export interface CamelCardArtOptions {
  color: RacingColor;
  valueLabel: string;
  remaining?: number;
  variant?: 'leg' | 'overallWinner' | 'overallLoser';
  exhausted?: boolean;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createAvatarArtHtml(idx: number, alt?: string): string {
  const safeIdx = ((Math.trunc(Number.isFinite(idx) ? idx : 0) % 6) + 6) % 6;
  const src = AVATAR_ART_URLS[safeIdx];
  const safeAlt = escapeHtmlAttr(alt ?? `รูปประจำตัว ${safeIdx + 1}`);
  return `<img class="oasis-avatar-img" src="${src}" alt="${safeAlt}" loading="eager" decoding="async" />`;
}

const MEDAL_CROWN_SVG = `<svg class="oasis-v5-medal-icon" viewBox="0 0 24 20" width="16" height="14" aria-hidden="true"><path d="M2.5 15.5 L4.5 5 L9 10 L12 3.5 L15 10 L19.5 5 L21.5 15.5 Z" fill="#FFF4BF" stroke="#6B3D08" stroke-width="1.6" stroke-linejoin="round"/><rect x="3.5" y="16" width="17" height="2.6" rx="1.2" fill="#F8C84A" stroke="#6B3D08" stroke-width="1.1"/></svg>`;
const MEDAL_SKULL_SVG = `<svg class="oasis-v5-medal-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.5 C7.5 3.5 4.5 6.6 4.5 10.6 C4.5 13 5.7 15 7.5 16.1 V18.8 C7.5 19.6 8.2 20.3 9 20.3 H15 C15.8 20.3 16.5 19.6 16.5 18.8 V16.1 C18.3 15 19.5 13 19.5 10.6 C19.5 6.6 16.5 3.5 12 3.5 Z" fill="#FFF5E6" stroke="#5A1A14" stroke-width="1.6" stroke-linejoin="round"/><circle cx="9.3" cy="11" r="1.7" fill="#5A1A14"/><circle cx="14.7" cy="11" r="1.7" fill="#5A1A14"/><path d="M10.2 17.6 V20 M12 17.6 V20 M13.8 17.6 V20" stroke="#5A1A14" stroke-width="1.3" stroke-linecap="round"/></svg>`;

export function createCamelCardArtHtml(options: CamelCardArtOptions): string {
  const { color, valueLabel, remaining, variant = 'leg', exhausted = false } = options;
  const pal = CAMEL_PALETTES[color];
  const src = CAMEL_ART_URLS[color];

  const variantCls =
    variant === 'overallWinner'
      ? ' is-overall-winner'
      : variant === 'overallLoser'
        ? ' is-overall-loser'
        : ' is-leg';
  const exhaustedCls = exhausted ? ' is-exhausted' : '';
  // v6.2: overall cards use big icon-dominant corner badges (crown for winner, turtle for loser)
  const medalContent =
    variant === 'overallWinner'
      ? `<span class="oasis-v5-medal-emoji" aria-hidden="true">${OVERALL_WINNER_ICON}</span>`
      : variant === 'overallLoser'
        ? `<span class="oasis-v5-medal-emoji" aria-hidden="true">${OVERALL_LOSER_ICON}</span>`
        : escapeHtmlAttr(valueLabel);

  const remHtml =
    remaining !== undefined
      ? `<span class="oasis-v5-card-rem" aria-label="เหลือ ${remaining} ใบ">×${remaining}</span>`
      : '';

  const styleVars = [
    `--card-primary:${pal.primary}`,
    `--card-deep:${pal.deep}`,
    `--card-light:${pal.light}`,
    `--card-frame:${pal.frameStroke}`,
    `--card-badge:${pal.badgeBg}`,
  ].join(';');

  return `<span class="oasis-v5-card${variantCls}${exhaustedCls}" data-camel="${color}" style="${styleVars}">
    <img class="oasis-v5-card-art" src="${src}" alt="อูฐสี${pal.thaiName}" loading="eager" decoding="async" draggable="false" />
    <span class="oasis-v5-card-medal${variant !== 'leg' ? ' is-icon' : ''}">${medalContent}</span>
    ${remHtml}
  </span>`;
}

export interface CamelCardSvgOptions {
  color: RacingColor;
  valueLabel: string;
  variant?: 'leg' | 'overallWinner' | 'overallLoser';
  exhausted?: boolean;
  uid?: string;
}

let svgUidCounter = 0;
function nextUid(prefix: string): string {
  svgUidCounter += 1;
  return `${prefix}-${svgUidCounter}`;
}

export function createCamelBetCardSvg(options: CamelCardSvgOptions): string {
  const { color, valueLabel, variant = 'leg', exhausted = false } = options;
  const pal = CAMEL_PALETTES[color];
  const id = options.uid ?? nextUid(`card-${color}`);

  const parchmentTop = exhausted ? '#DFD6C3' : '#FAF2DE';
  const parchmentMid = exhausted ? '#D0C4AC' : '#F2E3C2';
  const parchmentBot = exhausted ? '#BFB094' : '#E2CCA0';
  const bodyFill = exhausted ? '#8F8778' : pal.primary;
  const bodyDeep = exhausted ? '#6E675B' : pal.deep;
  const bodyLight = exhausted ? '#A9A091' : pal.light;
  const saddleFill = exhausted ? '#B5AC9B' : pal.saddle;
  const frameColor = exhausted ? '#8A806E' : pal.frameStroke;
  const badgeColor = exhausted ? '#7E7565' : pal.badgeBg;

  const isCompactLabel = valueLabel.length >= 2;
  const numeralFontSize = isCompactLabel ? 14 : 21;
  const numeralY = isCompactLabel ? 31 : 33;

  const topBadgeInner =
    variant === 'overallWinner'
      ? `<path d="M20 31 L22 22 L26 26 L28 19 L30 26 L34 22 L36 31 Z" fill="#FFF7D6" stroke="#8C5D11" stroke-width="1" stroke-linejoin="round"/><rect x="20" y="31.5" width="16" height="2.6" rx="1.2" fill="#F8D26A"/>`
      : variant === 'overallLoser'
        ? `<path d="M22 20 H34 L29.5 26.5 L34 33 H22 L26.5 26.5 Z" fill="#FFF3D6" stroke="#7A241A" stroke-width="1" stroke-linejoin="round"/>`
        : `<text x="28" y="${numeralY}" text-anchor="middle" fill="#FFF9E8" font-family="'Prompt','Noto Sans Thai',sans-serif" font-weight="800" font-size="${numeralFontSize}" letter-spacing="-0.5">${valueLabel}</text>`;

  return `<svg class="oasis-card-svg" viewBox="0 0 120 168" width="120" height="168" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${id}-paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${parchmentTop}"/><stop offset="58%" stop-color="${parchmentMid}"/><stop offset="100%" stop-color="${parchmentBot}"/></linearGradient>
    <radialGradient id="${id}-vignette" cx="50%" cy="46%" r="62%"><stop offset="55%" stop-color="#C89B54" stop-opacity="0"/><stop offset="100%" stop-color="#8B5E25" stop-opacity="0.22"/></radialGradient>
    <linearGradient id="${id}-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FCE49B"/><stop offset="48%" stop-color="#D49B38"/><stop offset="100%" stop-color="#8F5E15"/></linearGradient>
    <linearGradient id="${id}-camel" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${bodyLight}"/><stop offset="45%" stop-color="${bodyFill}"/><stop offset="100%" stop-color="${bodyDeep}"/></linearGradient>
    <linearGradient id="${id}-badge" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${bodyLight}"/><stop offset="100%" stop-color="${badgeColor}"/></linearGradient>
  </defs>
  <rect x="2" y="2" width="116" height="164" rx="11" fill="url(#${id}-paper)" stroke="#D4B57B" stroke-width="1.6"/>
  <rect x="2" y="2" width="116" height="164" rx="11" fill="url(#${id}-vignette)"/>
  <rect x="8" y="8" width="104" height="152" rx="7" fill="none" stroke="${frameColor}" stroke-width="3.2"/>
  <rect x="12.5" y="12.5" width="95" height="143" rx="4.5" fill="none" stroke="url(#${id}-gold)" stroke-width="1.4"/>
  <polygon points="60,6 66,11 60,16 54,11" fill="url(#${id}-gold)" stroke="${frameColor}" stroke-width="1"/>
  <polygon points="60,152 66,157 60,162 54,157" fill="url(#${id}-gold)" stroke="${frameColor}" stroke-width="1"/>
  <circle cx="101" cy="21" r="4.2" fill="none" stroke="url(#${id}-gold)" stroke-width="1.2"/>
  <circle cx="101" cy="21" r="1.5" fill="${frameColor}"/>
  <circle cx="99" cy="147" r="4.2" fill="none" stroke="url(#${id}-gold)" stroke-width="1.2"/>
  <circle cx="99" cy="147" r="1.5" fill="${frameColor}"/>
  <ellipse cx="62" cy="95" rx="34" ry="30" fill="#FFF8E5" opacity="0.55"/>
  <ellipse cx="62" cy="126" rx="30" ry="5.5" fill="#7D5828" opacity="0.22"/>
  <g transform="translate(15, 48)">
    <path d="M22 46 L18 72 C17.8 74 19.6 75.2 21.3 74.8 L24.5 74 L27 52 Z" fill="${bodyDeep}"/>
    <path d="M55 46 L52 72 C51.8 74 53.5 75.2 55.3 74.8 L58.4 74 L61 52 Z" fill="${bodyDeep}"/>
    <path d="M16 39 C10 42 8 49 11 54 C12.5 55.2 14.2 53.5 13.6 51.5 C12.6 48.2 14 44.5 18 42.5 Z" fill="${bodyDeep}"/>
    <path d="M16 40 C16 28 24 22 33 21 C38 12 49 12 54 22 C61 24 67 28 71 23 C74 19 75 11 79 8 C82 6 88 7 91 10 C93 12 92 16 88 17 L83 18 C81 26 78 35 72 41 C68 45 64 48 63 54 L64 74 C64 75.6 62.2 76.5 60.4 76.2 L57.5 75.5 L57 52 C49 54 37 54 29 51 L28 74 C28 75.6 26.2 76.5 24.4 76.2 L21.5 75.5 L21 49 C17.5 47 16 44 16 40 Z" fill="url(#${id}-camel)" stroke="${bodyDeep}" stroke-width="1.3" stroke-linejoin="round"/>
    <ellipse cx="78.5" cy="7.5" rx="2.3" ry="3.4" transform="rotate(-18 78.5 7.5)" fill="${bodyLight}" stroke="${bodyDeep}" stroke-width="0.9"/>
    <circle cx="85.5" cy="11.5" r="1.4" fill="#2A1A0E"/>
    <circle cx="85.9" cy="11.1" r="0.45" fill="#FFF8E8"/>
    <path d="M31 23 C36 14 50 14 55 24 L59 38 C50 42 36 42 28 37 Z" fill="${saddleFill}" stroke="${bodyDeep}" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M33 27 H54 M31 33 H56" stroke="${pal.saddleTrim}" stroke-width="1.4" stroke-dasharray="3 2.5" stroke-linecap="round"/>
    <polygon points="43.5,24 47,29.5 43.5,35 40,29.5" fill="${frameColor}" stroke="${pal.saddleTrim}" stroke-width="0.9"/>
  </g>
  <circle cx="23" cy="146" r="8.5" fill="${frameColor}" stroke="url(#${id}-gold)" stroke-width="1.5"/>
  <path d="M18 149 C18 146 20 144.5 22 144.5 C23 142.5 25 142.5 26 144.5 L28 142.5 L29.2 143.5 L27.6 146.5 L27.4 150 H26 L26 147.8 H21.5 L21.5 150 H20 L20 148 Z" fill="#FCE9B3"/>
  <circle cx="28" cy="27" r="16.5" fill="url(#${id}-gold)"/>
  <circle cx="28" cy="27" r="13.5" fill="url(#${id}-badge)" stroke="#FFF3CC" stroke-width="1.1"/>
  ${topBadgeInner}
</svg>`;
}

export function createAvatarSvg(seatIndex: number): string {
  const variant = ((seatIndex % 6) + 6) % 6;
  const id = nextUid(`avatar-${variant}`);

  if (variant === 0) {
    return `<svg class="oasis-avatar-svg" viewBox="0 0 80 80" width="80" height="80" aria-hidden="true"><defs><clipPath id="${id}-clip"><circle cx="40" cy="40" r="34"/></clipPath><linearGradient id="${id}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4A9AD4"/><stop offset="100%" stop-color="#1E4D7A"/></linearGradient></defs><circle cx="40" cy="40" r="34" fill="url(#${id}-bg)"/><g clip-path="url(#${id}-clip)"><path d="M14 78 C16 61 26 55 40 55 C54 55 64 61 66 78 Z" fill="#C49A6C" stroke="#5A391E" stroke-width="1.6"/><path d="M31 56 L40 68 L49 56" fill="#F2DEC1" stroke="#6E4725" stroke-width="1.4"/><path d="M35 58 L40 64 L45 58 Z" fill="#9E3B2C"/><rect x="34" y="47" width="12" height="12" rx="4" fill="#D99E73"/><ellipse cx="40" cy="39" rx="13.5" ry="15.5" fill="#E6AE83" stroke="#7A4928" stroke-width="1.2"/><path d="M31 35 Q34.5 33 37.5 35 M42.5 35 Q45.5 33 49 35" fill="none" stroke="#472814" stroke-width="1.7" stroke-linecap="round"/><circle cx="34.5" cy="38.5" r="1.7" fill="#2B180C"/><circle cx="45.5" cy="38.5" r="1.7" fill="#2B180C"/><path d="M33.5 45.5 C36 43 39 43.5 40 45 C41 43.5 44 43 46.5 45.5 C44.5 47.4 41.8 47 40 46.2 C38.2 47 35.5 47.4 33.5 45.5 Z" fill="#5A331A"/><ellipse cx="40" cy="27" rx="25" ry="5.5" fill="#8C592B" stroke="#4A2B12" stroke-width="1.5"/><path d="M23 26 C24 14 31 11 40 12 C49 11 56 14 57 26 Z" fill="#A66B36" stroke="#4A2B12" stroke-width="1.5"/><path d="M24 24.5 Q40 28 56 24.5" fill="none" stroke="#4D2912" stroke-width="3.2"/></g></svg>`;
  }
  if (variant === 1) {
    return `<svg class="oasis-avatar-svg" viewBox="0 0 80 80" width="80" height="80" aria-hidden="true"><defs><clipPath id="${id}-clip"><circle cx="40" cy="40" r="34"/></clipPath><linearGradient id="${id}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#D1493E"/><stop offset="100%" stop-color="#7A1D18"/></linearGradient></defs><circle cx="40" cy="40" r="34" fill="url(#${id}-bg)"/><g clip-path="url(#${id}-clip)"><path d="M12 78 C15 58 24 52 40 52 C56 52 65 58 68 78 Z" fill="#E8D8BE" stroke="#6E4F33" stroke-width="1.5"/><path d="M22 30 C16 44 16 62 22 76 L58 76 C64 62 64 44 58 30 Z" fill="#F4E7CF" stroke="#7A5A3A" stroke-width="1.3"/><ellipse cx="40" cy="40" rx="13" ry="15" fill="#D59567" stroke="#6E4124" stroke-width="1.2"/><path d="M27.5 41 C28 53 34 57 40 57 C46 57 52 53 52.5 41 C50 46 46 47 40 47 C34 47 30 46 27.5 41 Z" fill="#2E1C12"/><circle cx="34.5" cy="38.5" r="1.7" fill="#1F110A"/><circle cx="45.5" cy="38.5" r="1.7" fill="#1F110A"/><path d="M22 31 C22 18 30 13 40 13 C50 13 58 18 58 31 C52 26 28 26 22 31 Z" fill="#F5E9D3" stroke="#7D5C3B" stroke-width="1.4"/><path d="M24 23 Q40 19 56 23" fill="none" stroke="#2B1E18" stroke-width="3.4" stroke-linecap="round"/></g></svg>`;
  }
  if (variant === 2) {
    return `<svg class="oasis-avatar-svg" viewBox="0 0 80 80" width="80" height="80" aria-hidden="true"><defs><clipPath id="${id}-clip"><circle cx="40" cy="40" r="34"/></clipPath><linearGradient id="${id}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3CA85D"/><stop offset="100%" stop-color="#19592E"/></linearGradient></defs><circle cx="40" cy="40" r="34" fill="url(#${id}-bg)"/><g clip-path="url(#${id}-clip)"><path d="M24 34 C21 48 22 60 27 66 L53 66 C58 60 59 48 56 34 Z" fill="#4D2918"/><path d="M15 78 C17 61 27 56 40 56 C53 56 63 61 65 78 Z" fill="#B59363" stroke="#574122" stroke-width="1.5"/><rect x="35" y="48" width="10" height="10" rx="4" fill="#DCA078"/><ellipse cx="40" cy="40" rx="12.5" ry="14.5" fill="#E8B088" stroke="#7D4C2D" stroke-width="1.2"/><circle cx="35" cy="39" r="1.7" fill="#2A170D"/><circle cx="45" cy="39" r="1.7" fill="#2A170D"/><path d="M36 46.8 Q40 50 44 46.8" fill="none" stroke="#A1473A" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="40" cy="27.5" rx="24.5" ry="5.5" fill="#6D7A3C" stroke="#36401B" stroke-width="1.5"/><path d="M24 26.5 C25 15 31 12 40 12.5 C49 12 55 15 56 26.5 Z" fill="#829148" stroke="#36401B" stroke-width="1.5"/></g></svg>`;
  }
  if (variant === 3) {
    return `<svg class="oasis-avatar-svg" viewBox="0 0 80 80" width="80" height="80" aria-hidden="true"><defs><clipPath id="${id}-clip"><circle cx="40" cy="40" r="34"/></clipPath><linearGradient id="${id}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#9A54CA"/><stop offset="100%" stop-color="#4A1F6E"/></linearGradient></defs><circle cx="40" cy="40" r="34" fill="url(#${id}-bg)"/><g clip-path="url(#${id}-clip)"><path d="M13 78 C16 60 25 55 40 55 C55 55 64 60 67 78 Z" fill="#7D5435" stroke="#3E2514" stroke-width="1.5"/><ellipse cx="40" cy="41" rx="13" ry="14.5" fill="#D59467" stroke="#6B3E21" stroke-width="1.2"/><path d="M27.5 42 C28.5 53 34 57 40 57 C46 57 51.5 53 52.5 42 C49.5 46.5 45.5 47.5 40 47.5 C34.5 47.5 30.5 46.5 27.5 42 Z" fill="#3B2418"/><circle cx="34.5" cy="39" r="1.7" fill="#21120B"/><circle cx="45.5" cy="39" r="1.7" fill="#21120B"/><path d="M22 32 C20 18 29 11 40 11 C51 11 60 18 58 32 C51 28 29 28 22 32 Z" fill="#F3E9D6" stroke="#826E52" stroke-width="1.5"/><circle cx="40" cy="21" r="3" fill="#E8B339" stroke="#7A4F10" stroke-width="1"/></g></svg>`;
  }
  if (variant === 4) {
    return `<svg class="oasis-avatar-svg" viewBox="0 0 80 80" width="80" height="80" aria-hidden="true"><defs><clipPath id="${id}-clip"><circle cx="40" cy="40" r="34"/></clipPath><linearGradient id="${id}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2FA3A0"/><stop offset="100%" stop-color="#12464F"/></linearGradient></defs><circle cx="40" cy="40" r="34" fill="url(#${id}-bg)"/><g clip-path="url(#${id}-clip)"><path d="M14 78 C17 60 26 54 40 54 C54 54 63 60 66 78 Z" fill="#C25F52" stroke="#5C241E" stroke-width="1.5"/><path d="M31 55 L40 66 L49 55" fill="#F6E3C8" stroke="#6D3327" stroke-width="1.3"/><rect x="34" y="46" width="12" height="12" rx="4" fill="#C58A63"/><ellipse cx="40" cy="38" rx="13" ry="15" fill="#DCA27A" stroke="#71401F" stroke-width="1.2"/><path d="M30.5 34.5 Q34 32 37.5 34.2 M42.5 34.2 Q46 32 49.5 34.5" fill="none" stroke="#3F2110" stroke-width="1.8" stroke-linecap="round"/><circle cx="34.6" cy="38.4" r="1.8" fill="#26140A"/><circle cx="45.4" cy="38.4" r="1.8" fill="#26140A"/><path d="M35 46 Q40 49.5 45 46" fill="none" stroke="#A3473C" stroke-width="1.7" stroke-linecap="round"/><path d="M25 33 C23 20 31 12 40 12 C49 12 57 20 55 33 C49 27 31 27 25 33 Z" fill="#2A1A16" stroke="#140B08" stroke-width="1.4"/><path d="M55 30 C62 36 62 54 54 64 C51 56 52 44 55 30 Z" fill="#2A1A16" stroke="#140B08" stroke-width="1.2"/><path d="M25 30 C18 36 18 54 26 64 C29 56 28 44 25 30 Z" fill="#2A1A16" stroke="#140B08" stroke-width="1.2"/><circle cx="55" cy="34" r="2.6" fill="#E8B339" stroke="#7A4F10" stroke-width="1"/></g></svg>`;
  }
  return `<svg class="oasis-avatar-svg" viewBox="0 0 80 80" width="80" height="80" aria-hidden="true"><defs><clipPath id="${id}-clip"><circle cx="40" cy="40" r="34"/></clipPath><linearGradient id="${id}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#E08A3C"/><stop offset="100%" stop-color="#7A3512"/></linearGradient></defs><circle cx="40" cy="40" r="34" fill="url(#${id}-bg)"/><g clip-path="url(#${id}-clip)"><path d="M13 78 C16 59 25 53 40 53 C55 53 64 59 67 78 Z" fill="#4E6B52" stroke="#26382A" stroke-width="1.5"/><path d="M30 55 L40 68 L50 55" fill="#EFE2C6" stroke="#4A3320" stroke-width="1.3"/><rect x="34" y="45" width="12" height="12" rx="4" fill="#C98F68"/><ellipse cx="40" cy="38" rx="13" ry="15" fill="#DDA277" stroke="#6E3D20" stroke-width="1.2"/><circle cx="34.5" cy="37.5" r="1.8" fill="#241307"/><circle cx="45.5" cy="37.5" r="1.8" fill="#241307"/><path d="M30 33 Q34 30.5 37.5 33 M42.5 33 Q46 30.5 50 33" fill="none" stroke="#584031" stroke-width="1.7" stroke-linecap="round"/><path d="M30 47 C32 55 36 58 40 58 C44 58 48 55 50 47 C46 50 34 50 30 47 Z" fill="#E7E0D2" stroke="#8C8578" stroke-width="1.2"/><path d="M34 53 Q40 55 46 53" fill="none" stroke="#8C8578" stroke-width="1.2"/><ellipse cx="40" cy="26" rx="25" ry="6" fill="#F1E3C4" stroke="#8A7648" stroke-width="1.5"/><path d="M22 25 C24 13 32 9 40 10 C48 9 56 13 58 25 C50 21 30 21 22 25 Z" fill="#FBF2DC" stroke="#8A7648" stroke-width="1.5"/><path d="M23 24 Q40 28 57 24" fill="none" stroke="#C9A85F" stroke-width="2.6"/></g></svg>`;
}

export function createMiniCamelSvg(color: RacingColor): string {
  const pal = CAMEL_PALETTES[color];
  return `<svg class="oasis-mini-camel" viewBox="0 0 36 28" width="28" height="22" aria-hidden="true"><path d="M5 15 C5 10 8 8 12 8 C14 4 19 4 21 8 C24 9 26 10 28 8 C29 6 30 3 32 3 C34 3 35 5 33 7 L30 8 C29 12 28 16 25 18 L25 25 H22 L22 19 H14 L14 25 H11 L11 19 C7 19 5 17.5 5 15 Z" fill="${pal.primary}" stroke="${pal.deep}" stroke-width="1.3" stroke-linejoin="round"/><path d="M12 9 C14 5.5 19 5.5 21 9 L22 14 H11 Z" fill="${pal.saddle}"/></svg>`;
}

export const UI_ICONS = {
  speed: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4.5 6.8 L11.5 12 L4.5 17.2 Z M12.5 6.8 L19.5 12 L12.5 17.2 Z" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9.5 H8.2 L13.5 5.2 V18.8 L8.2 14.5 H4 Z" fill="currentColor"/><path d="M16.4 8.6 C17.9 10.1 17.9 13.9 16.4 15.4 M18.9 6.2 C21.6 9.1 21.6 14.9 18.9 17.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9.5 H8.2 L13.5 5.2 V18.8 L8.2 14.5 H4 Z" fill="currentColor" opacity="0.72"/><path d="M16.2 9.2 L21 14 M21 9.2 L16.2 14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>`,
  menuGear: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 8.4 A3.6 3.6 0 1 0 12 15.6 A3.6 3.6 0 1 0 12 8.4 Z M19.4 13.1 L21 12 L19.4 10.9 L18.7 9.2 L19.5 7.4 L17.9 5.8 L16.1 6.6 L14.4 5.9 L13.3 4.3 H10.7 L9.6 5.9 L7.9 6.6 L6.1 5.8 L4.5 7.4 L5.3 9.2 L4.6 10.9 L3 12 L4.6 13.1 L5.3 14.8 L4.5 16.6 L6.1 18.2 L7.9 17.4 L9.6 18.1 L10.7 19.7 H13.3 L14.4 18.1 L16.1 17.4 L17.9 18.2 L19.5 16.6 L18.7 14.8 Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  pyramidRoll: `<svg viewBox="0 0 44 40" width="34" height="30" aria-hidden="true"><defs><linearGradient id="pyr-lit" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FFF2B8"/><stop offset="100%" stop-color="#D99B2B"/></linearGradient><linearGradient id="pyr-shade" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#B8791A"/><stop offset="100%" stop-color="#74460C"/></linearGradient></defs><polygon points="22,3 5,34 22,37" fill="url(#pyr-lit)" stroke="#6B3F0A" stroke-width="1.4" stroke-linejoin="round"/><polygon points="22,3 39,34 22,37" fill="url(#pyr-shade)" stroke="#6B3F0A" stroke-width="1.4" stroke-linejoin="round"/><rect x="17" y="24" width="10" height="10" rx="2" fill="#FFF7DF" stroke="#7A4A0E" stroke-width="1.3"/><circle cx="20" cy="27" r="1.2" fill="#7A4A0E"/><circle cx="24" cy="31" r="1.2" fill="#7A4A0E"/><circle cx="22" cy="29" r="1.2" fill="#C4342D"/></svg>`,
  tileCheer: `<svg viewBox="0 0 28 28" width="22" height="22" aria-hidden="true"><circle cx="14" cy="14" r="11" fill="rgba(255,244,205,0.18)" stroke="currentColor" stroke-width="1.6"/><path d="M14 7 V21 M7 14 H21" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`,
  tileBoo: `<svg viewBox="0 0 28 28" width="22" height="22" aria-hidden="true"><circle cx="14" cy="14" r="11" fill="rgba(255,230,220,0.18)" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 14 H20.5" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>`,
  crown: `<svg viewBox="0 0 28 24" width="20" height="18" aria-hidden="true"><path d="M3 18 L5.5 6 L10.5 11.5 L14 4 L17.5 11.5 L22.5 6 L25 18 Z" fill="#F8CE5C" stroke="#7D4F0C" stroke-width="1.5" stroke-linejoin="round"/><rect x="4" y="18.5" width="20" height="3" rx="1.4" fill="#E3A82F" stroke="#7D4F0C" stroke-width="1.2"/></svg>`,
  close: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6 L18 18 M18 6 L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  help: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M9.4 9.2 C9.6 7.7 10.7 6.9 12.2 6.9 C13.8 6.9 14.9 7.8 14.9 9.2 C14.9 10.3 14.2 11 13.1 11.6 C12.3 12 12 12.5 12 13.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="16.7" r="1.25" fill="currentColor"/></svg>`,
  coin: `<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><circle cx="10" cy="10" r="8.5" fill="#F5C34B" stroke="#8C580E" stroke-width="1.5"/><circle cx="10" cy="10" r="5.5" fill="none" stroke="#FFF3BC" stroke-width="1.1"/></svg>`,
  cardIcon: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 9 H15 M9 13 H13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  history: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 6 H20 M4 12 H20 M4 18 H14" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="17.5" cy="18" r="2.1" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>`,
  sliders: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 4 V20 M12 4 V20 M18 4 V20" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="6" cy="9" r="2.2" fill="currentColor"/><circle cx="12" cy="15" r="2.2" fill="currentColor"/><circle cx="18" cy="8" r="2.2" fill="currentColor"/></svg>`,
  // v6.2 icon-dominant tab icons (big, currentColor so active/inactive states tint cleanly)
  tabLeg: `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.2" cy="8.2" r="1.55" fill="currentColor"/><circle cx="15.8" cy="8.2" r="1.55" fill="currentColor"/><circle cx="12" cy="12" r="1.55" fill="currentColor"/><circle cx="8.2" cy="15.8" r="1.55" fill="currentColor"/><circle cx="15.8" cy="15.8" r="1.55" fill="currentColor"/></svg>`,
  tabTile: `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.6 V16.4 M7.6 12 H16.4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  tabOverall: `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3.4 18 L5.4 7.4 L9.7 11.6 L12 5 L14.3 11.6 L18.6 7.4 L20.6 18 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4.4 20 H19.6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  // v8.0 custom gold-cream SVG icons (replacing OS emojis on camera, inspector & party UI)
  camOverview: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 2.5 V5.2 M12 18.8 V21.5 M2.5 12 H5.2 M18.8 12 H21.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  camTopdown: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3.8" y="3.8" width="16.4" height="16.4" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 3.8 V7.8 M12 16.2 V20.2 M3.8 12 H7.8 M16.2 12 H20.2" stroke="currentColor" stroke-width="1.5"/></svg>`,
  camCinematic: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3" y="6.5" width="13" height="11" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M16 10.2 L21 7.6 V16.4 L16 13.8 Z" fill="currentColor"/></svg>`,
  camReset: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4.5 12 A7.5 7.5 0 1 1 7.2 17.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4.5 7.2 V12.2 H9.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  camFollow: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M2.5 12 C5.2 7.2 8.4 5.5 12 5.5 C15.6 5.5 18.8 7.2 21.5 12 C18.8 16.8 15.6 18.5 12 18.5 C8.4 18.5 5.2 16.8 2.5 12 Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.1" fill="currentColor"/></svg>`,
  zoomIn: `<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M15.6 15.6 L20.2 20.2 M10.8 8 V13.6 M8 10.8 H13.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  zoomOut: `<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M15.6 15.6 L20.2 20.2 M8 10.8 H13.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  camToggle: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 8.2 C4 6.9 5 6 6.2 6 H8.5 L10 4.2 H14 L15.5 6 H17.8 C19 6 20 6.9 20 8.2 V17.2 C20 18.5 19 19.5 17.8 19.5 H6.2 C5 19.5 4 18.5 4 17.2 Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="12.6" r="3.3" fill="none" stroke="currentColor" stroke-width="1.9"/></svg>`,
  focusTarget: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><path d="M12 2.5 V5.5 M12 18.5 V21.5 M2.5 12 H5.5 M18.5 12 H21.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  partySpark: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2.5 L14.4 9.2 L21.2 11.5 L14.4 13.8 L12 20.5 L9.6 13.8 L2.8 11.5 L9.6 9.2 Z" fill="currentColor"/><circle cx="18.6" cy="5.4" r="1.6" fill="currentColor" opacity="0.85"/><circle cx="5.4" cy="17.8" r="1.4" fill="currentColor" opacity="0.8"/></svg>`,
};
