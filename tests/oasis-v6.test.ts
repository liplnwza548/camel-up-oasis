// Oasis 3D v6 (Cinematic Party Edition) regression tests:
// Cut-in art pack, pure hop path helper, easing helpers, and upgraded SFX manifest.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUDIO_SFX_NAMES, OasisAudio, camelStepRate, coinTickCount } from '../src/oasis/audio.js';
import { CUTIN_ART_KINDS } from '../src/oasis/cutinPreload.js';
import { CUTIN_ART_URLS } from '../src/oasis/cards.js';
import {
  computeHopSpaces,
  easeInOutQuad,
  easeOutBounce,
  easeOutCubic,
} from '../src/oasis/oasisScene.js';

describe('Oasis v6 cut-in art pack', () => {
  it('exports the four v6 Cut-in WebP URLs', () => {
    expect(Object.keys(CUTIN_ART_URLS).sort()).toEqual(['boo', 'cheer', 'crazy', 'legEnd']);
    for (const url of Object.values(CUTIN_ART_URLS)) {
      expect(url.startsWith('./oasis_v6/')).toBe(true);
      expect(url.endsWith('.webp')).toBe(true);
    }
  });

  it('resolves all Cut-in artwork within the size budget', () => {
    const publicDir = resolve(process.cwd(), 'public');
    let totalBytes = 0;
    for (const url of Object.values(CUTIN_ART_URLS)) {
      const filePath = resolve(publicDir, url.slice(2));
      expect(existsSync(filePath), `Missing Cut-in asset: ${filePath}`).toBe(true);
      const size = statSync(filePath).size;
      expect(size, `${url} should be > 1 KB`).toBeGreaterThan(1024);
      expect(size, `${url} should be < 180 KB (animated WebP)`).toBeLessThan(180 * 1024);
      totalBytes += size;
    }
    expect(totalBytes).toBeLessThan(600 * 1024);
  });
});

describe('Oasis v6 computeHopSpaces', () => {
  it('returns one space for a single step', () => {
    expect(computeHopSpaces(5, 6, 1)).toEqual([6]);
  });

  it('visits every intermediate space for a three-space forward move', () => {
    expect(computeHopSpaces(3, 6, 1)).toEqual([4, 5, 6]);
  });

  it('keeps finish overshoots distinct beyond space 16', () => {
    expect(computeHopSpaces(15, 18, 1)).toEqual([16, 17, 18]);
    expect(computeHopSpaces(14, 19, 1)).toEqual([15, 16, 17, 18, 19]);
    expect(computeHopSpaces(16, 18, 1)).toEqual([17, 18]);
  });

  it('steps the crazy camel backward one space at a time', () => {
    expect(computeHopSpaces(5, 3, -1)).toEqual([4, 3]);
    expect(computeHopSpaces(2, 0, -1)).toEqual([1]);
  });

  it('wraps crazy backward movement around the start gate instead of crossing the pyramid', () => {
    expect(computeHopSpaces(1, 15, -1)).toEqual([16, 15]);
    expect(computeHopSpaces(2, 15, -1)).toEqual([1, 16, 15]);
  });

  it('maps off-track start/target spaces into 1..16', () => {
    expect(computeHopSpaces(0, 2, 1)).toEqual([1, 2]);
    expect(computeHopSpaces(3, 3, 1)).toEqual([]);
  });
});

describe('Oasis v6 smooth easing helpers', () => {
  it('keeps endpoints and easing bounds', () => {
    for (const fn of [easeOutCubic, easeInOutQuad, easeOutBounce]) {
      expect(fn(-1)).toBe(0);
      expect(fn(0)).toBeCloseTo(0, 6);
      expect(fn(1)).toBeCloseTo(1, 6);
      expect(fn(2)).toBeCloseTo(1, 6);
    }
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    expect(easeInOutQuad(0.25)).toBeLessThan(0.25);
    expect(easeInOutQuad(0.75)).toBeGreaterThan(0.75);
    expect(easeOutBounce(0.5)).toBeGreaterThan(0.5);
  });
});

describe('Oasis v6 audio assets & methods', () => {
  it('includes every new and upgraded SFX in the exported manifest', () => {
    const expected = [
      'sfx-die-pop',
      'sfx-die-bounce',
      'sfx-camel-step',
      'sfx-stack-land',
      'sfx-tile-place',
      'sfx-tile-cheer',
      'sfx-tile-boo',
      'sfx-coin',
      'sfx-card-slide',
      'sfx-crazy-twist',
    ];
    for (const name of expected) {
      expect(AUDIO_SFX_NAMES).toContain(name);
    }
  });

  it('resolves every referenced SFX to an existing MP3 over 1 KB', () => {
    const audioDir = resolve(process.cwd(), 'public', 'audio');
    for (const base of AUDIO_SFX_NAMES) {
      const filePath = resolve(audioDir, `${base}.mp3`);
      expect(existsSync(filePath), `Missing audio asset: ${filePath}`).toBe(true);
      expect(statSync(filePath).size, `${base}.mp3 should be > 1 KB`).toBeGreaterThan(1024);
    }
    const onDisk = readdirSync(audioDir)
      .filter((name) => name.startsWith('sfx-') && name.endsWith('.mp3'))
      .map((name) => name.slice(0, -4))
      .sort();
    expect([...AUDIO_SFX_NAMES].sort()).toEqual(onDisk);
  });

  it('exposes the upgraded public audio methods including the formerly dead SFX', () => {
    const prototype = OasisAudio.prototype as unknown as Record<string, unknown>;
    for (const method of [
      'playDieRattle',
      'playDieLand',
      'playDiePop',
      'playDieBounce',
      'playCamelStep',
      'playStackLand',
      'playLegBet',
      'playCardTake',
      'playTilePlace',
      'playTileCheer',
      'playTileBoo',
      'playCoinBurst',
      'playLegFanfare',
      'playVictoryFanfare',
      'playUiTab',
      'setTension',
    ]) {
      expect(typeof prototype[method], method).toBe('function');
    }
  });
});

describe('Oasis v6.1 P0 regression guards', () => {
  const readSrc = (rel: string): string => readFileSync(resolve(process.cwd(), rel), 'utf8');

  it('snapshots each online commit and guards submitOnlineIntent while busy', () => {
    const app = readSrc('src/oasis/oasisApp.ts');
    expect(app).toContain('structuredClone(sess.state)');
    expect(app).toMatch(/submitOnlineIntent\(intent: Intent\): void \{[\s\S]*?if \(this\.busy \|\| this\.legBanner\) return;/);
    expect(app).toContain('await this.scene.playEvents(item.events, item.state, this.speed)');
  });

  it('does not duplicate the leg summary with a legEnd cut-in', () => {
    const scene = readSrc('src/oasis/oasisScene.ts');
    expect(scene).not.toContain("kind: 'legEnd'");
    expect(scene).toContain('computeHopSpaces(ev.from, ev.to, ev.dir)');
    expect(scene).toContain('findLandingForMove');
    expect(scene).toContain('rawSpacePos');
  });

  it('keeps the cut-in compact and readable with a 700ms minimum', () => {
    const css = readSrc('src/oasis/oasis.css');
    const app = readSrc('src/oasis/oasisApp.ts');
    expect(css).toMatch(/\.oasis-cutin-art-wrap\s*\{[\s\S]*?aspect-ratio:\s*16 \/ 10/);
    expect(css).toMatch(/\.oasis-cutin-art\s*\{[\s\S]*?object-fit:\s*contain/);
    expect(css).toMatch(/\.oasis-cutin-sub\s*\{[\s\S]*?font-size:\s*(?:clamp\(12px|12px)/);
    expect(app).toContain('Math.max(700, Math.round(1100 / this.speed))');
    expect(css).not.toMatch(/\.oasis-cutin-layer\s*\{[\s\S]*?top:\s*47%/);
  });

  it('normalizes bot actor kinds so bot action text never enters the status pill', () => {
    const app = readSrc('src/oasis/oasisApp.ts');
    expect(app).toContain("const actorKind = actorSeat?.kind === 'human' ? 'human' : 'bot';");
  });

  it('keeps the bottom dock visible and only disables guarded actions', () => {
    const css = readSrc('src/oasis/oasis.css');
    const hud = readSrc('src/oasis/hud.ts');
    expect(css).not.toMatch(/\.oasis-bottom-dock\.is-cinematic[\s\S]{0,200}opacity:\s*0\s*;/);
    expect(hud).toContain('this.busyGuardUntil = nowMs + 180');
    expect(hud).toContain('canActNow()');
    expect(hud).toContain('latestEntry?.actorKind !== \'bot\'');
  });
});

describe('Oasis v6.2 Icon-Dominant, Glossary, Preload & Tactile Audio guards', () => {
  const readSrc = (rel: string): string => readFileSync(resolve(process.cwd(), rel), 'utf8');

  it('exports CUTIN_ART_KINDS matching the 3 animated Cut-ins and oasisApp imports it cleanly', () => {
    expect([...CUTIN_ART_KINDS]).toEqual(['cheer', 'boo', 'crazy']);
    const app = readSrc('src/oasis/oasisApp.ts');
    expect(app).toContain('CUTIN_ART_KINDS');
    expect(app).not.toContain('CUTIN_KINDS');
  });

  it('preloads and decodes all Cut-ins ahead of gameplay to prevent dark-box flashes', () => {
    const preload = readSrc('src/oasis/cutinPreload.ts');
    const app = readSrc('src/oasis/oasisApp.ts');
    expect(preload).toContain('img.decode()');
    expect(app).toContain('void preloadCutInArt();');
  });

  it('locks glossary to รอบเล็ก / รอบใหญ่ and removes old game-over share card UI', () => {
    const hud = readSrc('src/oasis/hud.ts');
    expect(hud).toContain('รอบเล็ก');
    expect(hud).toContain('รอบใหญ่');
    expect(hud).toContain('รอบเล็กถัดไป');
    expect(hud).toContain('เล่นรอบใหญ่ใหม่');
    expect(hud).not.toContain('dice-tracker');
    expect(hud).not.toContain('award-card-img');
    expect(hud).not.toContain('share-award-card');
    expect(hud).toContain('data-testid="podium-list"');
    expect(hud).toContain('data-testid="new-game-btn"');
  });

  it('scales camel step pitch and coin tick count dynamically', () => {
    expect(camelStepRate(0)).toBe(1);
    expect(camelStepRate(1)).toBe(1.08);
    expect(camelStepRate(2)).toBe(1.16);
    expect(coinTickCount(0)).toBe(1);
    expect(coinTickCount(4)).toBe(4);
    expect(coinTickCount(99)).toBe(12);
  });

  it('keeps public/audio/ total payload within the ~1.5 MB budget', () => {
    const audioDir = resolve(process.cwd(), 'public', 'audio');
    const total = readdirSync(audioDir)
      .filter((n) => n.endsWith('.mp3'))
      .reduce((sum, n) => sum + statSync(resolve(audioDir, n)).size, 0);
    expect(total).toBeLessThanOrEqual(1.5 * 1024 * 1024);
  });
});
