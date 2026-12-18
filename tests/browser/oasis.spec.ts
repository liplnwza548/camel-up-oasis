import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS = path.resolve('test-results');
fs.mkdirSync(SHOTS, { recursive: true });

const OASIS_URL = '/?ui=oasis';
const COLORS_TH = ['น้ำเงิน', 'แดง', 'เขียว', 'ม่วง', 'เหลือง', 'ดำ'];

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
  await page.goto(OASIS_URL);
  await page.waitForFunction(() => {
    const dbg = (window as { __oasisDebug?: { info: () => { ready: boolean } } }).__oasisDebug;
    return Boolean(dbg?.info().ready);
  }, undefined, { timeout: 60_000 });
  await expect(page.locator('canvas')).toBeVisible();
  return errors;
}

async function startSolo(page: Page, seed = 641911): Promise<void> {
  await page.evaluate((s) => {
    const api = (window as { __oasis?: { startQuick: (seed?: number) => void } }).__oasis;
    api?.startQuick(s);
  }, seed);
  await expect(page.locator('[data-testid="topbar"]')).toHaveAttribute('data-players', '4');
}

test('1. boot desktop + mobile without errors or overflow', async ({ page }) => {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const errors = await boot(page);
    const overflow = await page.evaluate(() => ({
      w: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      h: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    }));
    expect(overflow.w, `horizontal overflow at ${viewport.width}`).toBeLessThanOrEqual(0);
    expect(overflow.h, `vertical overflow at ${viewport.width}`).toBeLessThanOrEqual(0);
    if (viewport.width === 1280) {
      await page.screenshot({ path: path.join(SHOTS, 'oasis-v3-desktop.png') });
    } else {
      await startSolo(page);
      await page.screenshot({ path: path.join(SHOTS, 'oasis-v3-mobile-turn.png') });
    }
    expect(errors, `console errors at ${viewport.width}`).toEqual([]);
  }
});

test('2. audio settings persist and audio URLs load', async ({ page, request }) => {
  await boot(page);
  await startSolo(page);
  await page.locator('[data-testid="settings-btn"]').click();
  await expect(page.locator('[data-testid="settings-modal"]')).toBeVisible();

  await page.locator('[data-testid="sfx-slider"]').evaluate((el) => {
    const input = el as HTMLInputElement;
    input.value = '33';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.locator('[data-testid="bgm-slider"]').evaluate((el) => {
    const input = el as HTMLInputElement;
    input.value = '17';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const haptics = page.locator('[data-testid="haptics-toggle"]');
  const wasOn = (await haptics.getAttribute('aria-pressed')) === 'true';
  const canToggle = !(await haptics.isDisabled());
  if (canToggle) await haptics.click();
  const expectedHaptics = canToggle ? !wasOn : wasOn;
  await page.screenshot({ path: path.join(SHOTS, 'oasis-v3-settings-audio.png') });

  const saved = await page.evaluate(() => localStorage.getItem('cu-oasis-audio-v1'));
  expect(saved).toBeTruthy();
  const parsed = JSON.parse(saved ?? '{}') as { sfxVol?: number; bgmVol?: number; haptics?: boolean };
  expect(parsed.sfxVol).toBeCloseTo(0.33, 2);
  expect(parsed.bgmVol).toBeCloseTo(0.17, 2);
  expect(parsed.haptics).toBe(expectedHaptics);

  await page.reload();
  await page.waitForFunction(() => Boolean((window as { __oasisDebug?: unknown }).__oasisDebug));
  await startSolo(page);
  await page.locator('[data-testid="settings-btn"]').click();
  await expect(page.locator('[data-testid="sfx-slider"]')).toHaveValue('33');
  await expect(page.locator('[data-testid="bgm-slider"]')).toHaveValue('17');
  const after = (await haptics.getAttribute('aria-pressed')) === 'true';
  expect(after).toBe(expectedHaptics);

  for (const file of ['bgm-oasis.mp3', 'sfx-die-pop.mp3']) {
    const res = await request.get(`http://localhost:4173/audio/${file}`);
    expect(res.status(), file).toBe(200);
  }
});

test('3. single speech bubble does not overlap dice tracker on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await startSolo(page);
  await page.evaluate(() => {
    const api = (window as { __oasis?: { showBubble: (idx: number, text: string) => void } }).__oasis;
    api?.showBubble(0, 'ดันหน่อยเพื่อน!');
  });
  const bubbles = page.locator('[data-testid="speech-bubble"]');
  await expect(bubbles).toHaveCount(1);
  const bubbleBox = await bubbles.first().boundingBox();
  const rollBox = await page.locator('[data-testid="roll-progress"]').boundingBox();
  expect(bubbleBox).toBeTruthy();
  expect(rollBox).toBeTruthy();
  if (bubbleBox && rollBox) {
    const overlap = Math.max(0, Math.min(bubbleBox.x + bubbleBox.width, rollBox.x + rollBox.width) - Math.max(bubbleBox.x, rollBox.x)) *
      Math.max(0, Math.min(bubbleBox.y + bubbleBox.height, rollBox.y + rollBox.height) - Math.max(bubbleBox.y, rollBox.y));
    expect(overlap, 'bubble must not cover roll progress').toBe(0);
  }
  await page.screenshot({ path: path.join(SHOTS, 'oasis-v3-mobile-bubble.png') });
});

test('4. pass-and-play handoff masks secrets; history never leaks overall colors', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await page.getByRole('button', { name: 'ส่งเครื่องเล่นกับเพื่อน' }).click();
  await page.locator('[data-testid="setup-players-3"]').click();
  await page.locator('[data-testid="start-game"]').click();
  await expect(page.locator('[data-testid="topbar"]')).toHaveAttribute('data-players', '3');
  await expect(page.locator('[data-testid="handoff"]')).toBeVisible();
  await page.locator('[data-testid="confirm-handoff"]').click();
  await expect(page.locator('[data-testid="handoff"]')).toBeHidden();

  await page.locator('[data-action="set-mode"][data-mode="overall"]').click();
  const card = page.locator('[data-action="overall-bet"]').first();
  await expect(card).toBeVisible();
  await card.click();

  const handoff = page.locator('[data-testid="handoff"]');
  await expect(handoff).toBeVisible();
  await expect(page.locator('.oasis-overall-empty')).toContainText('ซ่อนการ์ดลับ');

  await page.locator('[data-testid="confirm-handoff"]').click();
  await expect(handoff).toBeHidden();
  await page.locator('[data-testid="history-btn"]').click();
  const drawer = page.locator('[data-testid="history-drawer"]');
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('แทงแชมป์');
  const historyText = (await drawer.innerText()).replace('แทงแชมป์', '');
  for (const color of COLORS_TH) {
    expect(historyText, `history leaked ${color}`).not.toContain(color);
  }
  await page.screenshot({ path: path.join(SHOTS, 'oasis-v3-history.png') });
});

test('5. solo turn flow records Thai history', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await startSolo(page);
  await page.evaluate(() => {
    const api = (window as { __oasis?: { roll: () => void } }).__oasis;
    api?.roll();
  });
  await page.waitForFunction(() => {
    const api = (window as { __oasis?: { getHistory: () => unknown[] } }).__oasis;
    return (api?.getHistory().length ?? 0) > 0;
  }, undefined, { timeout: 60_000 });
  await page.locator('[data-testid="history-btn"]').click();
  const rolled = page.locator('[data-testid="history-entry"]', { hasText: 'ทอยได้' });
  await expect(rolled.first()).toBeVisible();
});

test('6. starting new games keeps renderer resources flat', async ({ page }) => {
  await boot(page);
  const read = async (): Promise<{ geometries: number; textures: number }> =>
    page.evaluate(() => {
      const info = (window as { __oasisDebug?: { info: () => { geometries: number; textures: number } } }).__oasisDebug;
      const v = info?.info();
      return { geometries: v?.geometries ?? 0, textures: v?.textures ?? 0 };
    });

  await startSolo(page, 11);
  const base = await read();
  for (const seed of [22, 33, 44]) {
    await page.evaluate((s) => {
      const api = (window as { __oasis?: { startQuick: (seed?: number) => void } }).__oasis;
      api?.startQuick(s);
    }, seed);
    await page.waitForTimeout(600);
  }
  const after = await read();
  expect(Math.abs(after.geometries - base.geometries), `geometries ${base.geometries} -> ${after.geometries}`).toBeLessThanOrEqual(2);
  expect(Math.abs(after.textures - base.textures), `textures ${base.textures} -> ${after.textures}`).toBeLessThanOrEqual(2);
});
