import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS = path.resolve('test-results');
fs.mkdirSync(SHOTS, { recursive: true });

interface CameraSnapshot {
  yaw: number;
  targetYaw: number;
  pitch: number;
  targetPitch: number;
  distance: number;
  targetDistance: number;
  focusX: number;
  targetFocusX: number;
  focusZ: number;
  targetFocusZ: number;
  preset: 'overview' | 'topdown' | 'cinematic';
  autoFollow: boolean;
}

interface OasisV7Api {
  startQuick: (seed?: number) => void;
  roll: () => Promise<void>;
  takeLegBet: (camel: string) => Promise<void>;
  selectTile: (side: 'CHEER' | 'BOO' | null) => void;
  getCamera: () => CameraSnapshot;
  setCameraPreset: (preset: 'overview' | 'topdown' | 'cinematic') => void;
  resetCamera: () => void;
  inspectCamel: (color: string) => void;
  inspectSpace: (space: number) => void;
  finishLocalWithReveal: () => { ok: boolean; turns: number; revealSteps: number };
  getHash: () => string;
  getState: () => { phase: string; leg: number; revealed: unknown[] };
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  return errors;
}

async function boot(page: Page): Promise<string[]> {
  const errors = collectErrors(page);
  await page.goto('/?ui=oasis');
  await page.waitForFunction(() => {
    const dbg = (window as unknown as { __oasisDebug?: { info: () => { ready: boolean } } }).__oasisDebug;
    return Boolean(dbg?.info().ready);
  }, undefined, { timeout: 60_000 });
  await expect(page.locator('canvas')).toBeVisible();
  return errors;
}

async function startSolo(page: Page, seed = 641911): Promise<void> {
  await page.evaluate((s) => {
    (window as unknown as { __oasis?: OasisV7Api }).__oasis?.startQuick(s);
  }, seed);
  await expect(page.locator('[data-testid="topbar"]')).toHaveAttribute('data-players', '4');
}

function rectOverlap(
  a: { x: number; y: number; width: number; height: number } | null,
  b: { x: number; y: number; width: number; height: number } | null,
): number {
  if (!a || !b) return 0;
  const x = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return x * y;
}

test('1. v7.0 Free 360 orbit (no snap-back), pan, presets, reset, and mobile non-overlap', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = await boot(page);
  await startSolo(page, 641911);
  await page.waitForTimeout(350);

  // Desktop overview screenshot with Living Oasis 3D v7.1 world
  await page.screenshot({ path: path.join(SHOTS, 'v7-desktop-overview.png') });

  // 1a. Left-drag orbit: yaw must stay rotated after releasing pointer (no snap-back to 0!)
  await page.mouse.move(640, 340);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(460, 330, { steps: 10 });
  await page.mouse.up({ button: 'left' });
  await page.waitForTimeout(850);

  const afterOrbit = await page.evaluate(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.getCamera());
  expect(Math.abs(afterOrbit.yaw), `yaw snapped back to 0: ${afterOrbit.yaw}`).toBeGreaterThan(0.5);

  // 1b. Shift + drag pan: focusX/focusZ must move and remain clamped <= 11
  await page.keyboard.down('Shift');
  await page.mouse.move(640, 340);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(500, 260, { steps: 10 });
  await page.mouse.up({ button: 'left' });
  await page.keyboard.up('Shift');
  await page.waitForTimeout(450);

  const afterPan = await page.evaluate(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.getCamera());
  const panRadius = Math.hypot(afterPan.focusX, afterPan.focusZ);
  expect(panRadius, `pan did not move camera focus (${afterPan.focusX}, ${afterPan.focusZ})`).toBeGreaterThan(0.4);
  expect(panRadius).toBeLessThanOrEqual(11.1);

  // 1c. Camera presets & reset buttons
  await page.locator('[data-testid="cam-topdown"]').click();
  await page.waitForFunction(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.getCamera().pitch > 1.32, undefined, { timeout: 5000 });
  const topdown = await page.evaluate(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.getCamera());
  expect(topdown.preset).toBe('topdown');
  expect(topdown.pitch).toBeGreaterThan(1.3);
  await page.screenshot({ path: path.join(SHOTS, 'v7-desktop-topdown.png') });

  await page.locator('[data-testid="cam-cinematic"]').click();
  await page.waitForFunction(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.getCamera().pitch < 0.48, undefined, { timeout: 5000 });
  const cinematic = await page.evaluate(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.getCamera());
  expect(cinematic.preset).toBe('cinematic');
  expect(cinematic.pitch).toBeLessThan(0.5);
  await page.screenshot({ path: path.join(SHOTS, 'v7-desktop-cinematic.png') });

  await page.locator('[data-testid="cam-reset"]').click();
  await page.waitForFunction(() => {
    const c = (window as unknown as { __oasis: OasisV7Api }).__oasis.getCamera();
    return Math.abs(c.yaw) < 0.15 && Math.hypot(c.focusX, c.focusZ) < 0.25;
  }, undefined, { timeout: 5000 });
  const resetCam = await page.evaluate(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.getCamera());
  expect(Math.abs(resetCam.yaw)).toBeLessThan(0.15);
  expect(Math.hypot(resetCam.focusX, resetCam.focusZ)).toBeLessThan(0.25);

  // 1d. Auto-follow toggle
  const followBtn = page.locator('[data-testid="cam-follow"]');
  const wasFollow = (await followBtn.getAttribute('aria-pressed')) === 'true';
  await followBtn.click();
  await expect(followBtn).toHaveAttribute('aria-pressed', String(!wasFollow));

  // 1e. Mobile 390x844 layout & zero overlap
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(350);
  const overflow = await page.evaluate(() => ({
    w: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    h: document.documentElement.scrollHeight - document.documentElement.clientHeight,
  }));
  expect(overflow.w).toBeLessThanOrEqual(0);
  expect(overflow.h).toBeLessThanOrEqual(0);

  const camBox = await page.locator('[data-testid="camera-controls"]').boundingBox();
  const topBox = await page.locator('[data-testid="topbar"]').boundingBox();
  const fabBox = await page.locator('[data-testid="oasis-party-fab"]').boundingBox();
  const dockBox = await page.locator('.oasis-bottom-dock').boundingBox();
  expect(camBox).toBeTruthy();
  expect(rectOverlap(camBox, topBox), 'camera controls overlap topbar').toBe(0);
  expect(rectOverlap(camBox, fabBox), 'camera controls overlap party fab').toBe(0);
  expect(rectOverlap(camBox, dockBox), 'camera controls overlap bottom dock').toBe(0);
  await page.screenshot({ path: path.join(SHOTS, 'v7-mobile-gameplay.png') });

  expect(errors).toEqual([]);
});

test('2. v7.2 Public ticket chips, board inspector, tile threats, and solo bot banter', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = await boot(page);
  await startSolo(page, 641911);

  // Take a leg bet so seat 0 displays a public leg-bet chip in the Top Bar
  await page.locator('[data-action="leg-bet"]').first().click();
  await expect(page.locator('[data-testid="seat-public-0"]')).toBeVisible({ timeout: 15_000 });

  // Open Camel Inspector and verify focus + close controls
  await page.evaluate(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.inspectCamel('RED'));
  const inspector = page.locator('[data-testid="board-inspector"]');
  await expect(inspector).toBeVisible();
  await expect(inspector).toContainText('อูฐสีแดง');
  await page.screenshot({ path: path.join(SHOTS, 'v7-desktop-inspector.png') });
  await page.locator('[data-testid="inspector-focus-btn"]').click();
  await page.waitForTimeout(350);
  const focusedCam = await page.evaluate(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.getCamera());
  expect(Math.hypot(focusedCam.focusX, focusedCam.focusZ)).toBeGreaterThan(1.0);
  await page.locator('[data-testid="inspector-close-btn"]').click();
  await expect(inspector).toBeHidden();

  // Solo Party Props unlocked + bot banter reaction
  const fab = page.locator('[data-testid="oasis-party-fab"]');
  await expect(fab).toBeVisible();
  await fab.click();
  await page.locator('[data-testid="throw-tomato"]').click();
  await expect(page.locator('[data-testid="speech-bubble"]')).toBeVisible({ timeout: 5_000 });

  expect(errors).toEqual([]);
});

test('3. v7.3 Grand Finale Overall Reveal, skip to podium, and Quick Rematch vs Home', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = await boot(page);
  await startSolo(page, 641911);

  const fin = await page.evaluate(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.finishLocalWithReveal());
  expect(fin.ok).toBe(true);
  expect(fin.revealSteps).toBeGreaterThan(0);

  // Reveal overlay shows BEFORE game-over podium
  const reveal = page.locator('[data-testid="overall-reveal"]');
  await expect(reveal).toBeVisible();
  await expect(page.locator('[data-testid="game-over"]')).toBeHidden();
  await page.waitForTimeout(750);
  await page.screenshot({ path: path.join(SHOTS, 'v7-desktop-reveal.png') });

  // Skip jumps cleanly to the compact podium
  await page.locator('[data-testid="skip-reveal-btn"]').click();
  await expect(reveal).toBeHidden();
  await expect(page.locator('[data-testid="game-over"]')).toBeVisible();

  // Quick Rematch starts a brand-new match directly (no setup modal!)
  await page.locator('[data-testid="new-game-btn"]').click();
  await expect(page.locator('[data-testid="game-over"]')).toBeHidden();
  await expect(page.locator('[data-testid="start-game"]')).toBeHidden();
  const restarted = await page.evaluate(() => (window as unknown as { __oasis: OasisV7Api }).__oasis.getState());
  expect(restarted.phase).toBe('PLAYER_TURN');
  expect(restarted.leg).toBe(1);

  expect(errors).toEqual([]);
});
