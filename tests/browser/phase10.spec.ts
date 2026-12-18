// Phase 10 browser gate — full-screen game HUD (1440×900 baseline).
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const VIEW = { width: 1440, height: 900 };

async function start3P(page: Page, seed = 10001): Promise<void> {
  await page.goto('/');
  await page.getByTestId('setup-count').selectOption('3');
  await page.getByTestId('setup-seed').fill(String(seed));
  await page.getByTestId('start-game').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
}

/** Element has a real box fully inside the 1440×900 viewport (no scrolling needed). */
async function expectFullyInside(page: Page, selector: string): Promise<void> {
  const box = await page.locator(selector).first().boundingBox();
  expect(box, `${selector} must have a box`).not.toBeNull();
  expect(box!.width, `${selector} width>0`).toBeGreaterThan(0);
  expect(box!.height, `${selector} height>0`).toBeGreaterThan(0);
  expect(box!.x, `${selector} left>=0`).toBeGreaterThanOrEqual(0);
  expect(box!.y, `${selector} top>=0`).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, `${selector} right<=viewport`).toBeLessThanOrEqual(VIEW.width + 1);
  expect(box!.y + box!.height, `${selector} bottom<=viewport`).toBeLessThanOrEqual(VIEW.height + 1);
}

test('layout: 9 always-visible items on screen at 1440×900 without scrolling', async ({ page }) => {
  await page.setViewportSize(VIEW);
  await start3P(page, 10001);
  // 1) whose turn  4) what happened  5) standings  6) betting  7) money  8) leg state  9) phase
  for (const sel of [
    '#banner-active', '#phase', '#feed', '#standings', '#leg-piles', '#revealed-dice',
    '#tickets-left', '#my-money', '#my-tickets', '#hand', '#my-overall', '#others-overall',
    '#pass-device', '#abandon-game',
  ]) {
    await expectFullyInside(page, sel);
  }
  // 2) available actions: the primary ROLL control must be on screen (no scrolling)
  await expect(page.locator('#actions')).toBeAttached();
  await expectFullyInside(page, '[data-testid="action-ROLL"]');
  await expectFullyInside(page, '#turn-hint');
  // the 3D table fills the center between the rails
  const gl = await page.locator('#gl-host').boundingBox();
  expect(gl!.width).toBeGreaterThan(700);
  expect(gl!.height).toBeGreaterThan(600);
  // no page scrolling exists (fixed app shell)
  const scroll = await page.evaluate(() => ({
    y: window.scrollY,
    sh: document.documentElement.scrollHeight,
    ih: window.innerHeight,
  }));
  expect(scroll.y).toBe(0);
  expect(scroll.sh).toBeLessThanOrEqual(scroll.ih + 1);
  await page.screenshot({ path: 'test-results/phase10-turn-1440.png' });
});

test('layout: 900×700 window keeps the table and all panels usable', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await start3P(page, 10002);
  const gl = await page.locator('#gl-host').boundingBox();
  expect(gl!.width).toBeGreaterThan(300);
  expect(gl!.height).toBeGreaterThan(400);
  await expect(page.getByTestId('action-ROLL')).toBeVisible();
  await expect(page.locator('#standings')).toBeVisible();
  await page.screenshot({ path: 'test-results/phase10-turn-900.png' });
});

test('3D art: toy camels close-up + stripe identity + perf record', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto('http://localhost:4173/');
  await page.getByTestId('setup-count').selectOption('3');
  await page.getByTestId('setup-seed').fill('10005');
  await page.getByTestId('start-game').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
  const gl = await page.locator('#gl-canvas').boundingBox();
  const cx = gl!.x + gl!.width / 2;
  const cy = gl!.y + gl!.height / 2;
  // orbit a little toward the near-side stack, then one gentle dolly-in
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy + 40, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -180);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'test-results/phase10-art-closeup.png', clip: gl! });
  const stats = await page.evaluate(() => (window as unknown as {
    __table: { stats: () => { fps: number; calls: number; tris: number; geoms: number; textures: number } };
  }).__table.stats());
  const parts = await page.evaluate(() => (window as unknown as {
    __table: { camelParts: () => { color: string; parts: number }[] };
  }).__table.camelParts());
  console.log(`PERF_PHASE10 ${JSON.stringify(stats)}`);
  console.log(`CAMEL_PARTS ${JSON.stringify(parts)}`);
  const racing = parts.filter((p) => p.color !== 'BLACK' && p.color !== 'WHITE');
  expect(new Set(racing.map((p) => p.parts)).size).toBe(5);
  expect(stats.calls).toBeLessThan(450);
  await ctx.close();
});

test('tutorial: first visit shows Thai how-to; skip hides it; help button reopens it', async ({ page }) => {
  await page.setViewportSize(VIEW);
  await page.goto('/');
  const panel = page.locator('#tutorial-panel');
  await expect(panel).toBeVisible();
  expect(await panel.locator('li').count()).toBe(4);
  await page.screenshot({ path: 'test-results/phase10-setup-tutorial-1440.png' });
  await page.getByTestId('tutorial-skip').click();
  await expect(page.locator('#tutorial-panel')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('cu-tutorial-seen'))).toBe('1');
  // reload: inline tutorial stays hidden
  await page.reload();
  await expect(page.locator('#tutorial-panel')).toHaveCount(0);
  // reopen from the setup help button
  await page.getByTestId('help-btn').click();
  await expect(page.locator('#tutorial-panel')).toBeVisible();
  await page.getByTestId('tutorial-skip').click();
  // in-game: top-bar help opens the modal overlay; closing keeps the game playable
  await page.getByTestId('setup-count').selectOption('3');
  await page.getByTestId('setup-seed').fill('10003');
  await page.getByTestId('start-game').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
  await page.getByTestId('help-btn').click();
  const overlay = page.locator('#tutorial-overlay');
  await expect(overlay).toBeVisible();
  expect(await overlay.locator('li').count()).toBe(4);
  await page.screenshot({ path: 'test-results/phase10-help-overlay-1440.png' });
  await page.getByTestId('tutorial-close').click();
  await expect(overlay).toHaveCount(0);
  await page.getByTestId('action-ROLL').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
});

test('solo vs bots: quick-solo starts 1 human + 2 normal bots and plays to GAME_OVER via UI', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize(VIEW);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await expect(page.getByTestId('quick-solo')).toBeVisible();
  await page.getByTestId('quick-solo').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
  const seats = await page.evaluate(() => (window as unknown as {
    __ai: { seats: () => { id: string; kind: string }[] };
  }).__ai.seats());
  // seats ride with names through the setup shuffle — order may vary, kinds must not
  expect(seats.map((s) => s.kind).sort()).toEqual(['human', 'normal', 'normal']);
  // fast presentation keeps the full-game loop short (present-bar exists on handoff too)
  await page.getByTestId('speed-toggle').click();
  let hintChecked = false;
  let steps = 0;
  for (; steps < 8000; steps++) {
    if (await page.locator('#screen-gameover').isVisible()) break;
    if (await page.locator('#screen-handoff').isVisible()) {
      const confirm = page.getByTestId('handoff-confirm');
      if (await confirm.isVisible().catch(() => false)) {
        await confirm.click();
        continue;
      }
      await page.waitForTimeout(120); // bot handoff: bot acts by itself
      continue;
    }
    if (await page.locator('#screen-turn').isVisible()) {
      if (!hintChecked) {
        // turn hint on the human's turn comes from legal intents (ROLL legal → pyramid hint)
        await expect(page.locator('#turn-hint')).toContainText('พีระมิด');
        hintChecked = true;
      }
      const roll = page.getByTestId('action-ROLL');
      if (await roll.isVisible().catch(() => false)) { await roll.click(); continue; }
      const opt = page.locator('[data-testid^="opt-"]').first();
      if (await opt.isVisible().catch(() => false)) { await opt.click(); continue; }
    }
    await page.waitForTimeout(100);
  }
  await expect(page.locator('#screen-gameover')).toBeVisible({ timeout: 60_000 });
  expect(hintChecked).toBe(true);
  expect((await page.locator('#winners').innerText()).trim().length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  await page.screenshot({ path: 'test-results/phase10-gameover-1440.png' });
});

test('Thai-first: turn screen has no leftover English UI labels', async ({ page }) => {
  await page.setViewportSize(VIEW);
  await start3P(page, 10004);
  const txt = await page.locator('#screen-turn').innerText();
  expect(txt).not.toMatch(/Actions|Feed|rank|PLAYER_TURN|GAME_OVER|ugly/i);
  expect(txt).toContain('ตาของ');
  expect(txt).toContain('ทอยลูกเต๋า');
  expect(txt).toContain('ลงมือทำ');
  expect(txt).toContain('เหตุการณ์ล่าสุด');
  expect(txt).toContain('อันดับอูฐ');
});
