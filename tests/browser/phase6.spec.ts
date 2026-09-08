// Phase 6 browser gate: event-driven presentation (system Chrome).
// Verifies FINAL VISUAL STATE vs simulation — never just "animation ran".
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const present = (page: Page, method: string, arg?: unknown): Promise<any> =>
  page.evaluate(([m, a]) => {
    const h = (window as unknown as Record<string, any>).__present;
    return a === undefined ? h[m]() : h[m](a);
  }, [method, arg] as [string, unknown]);
const simHash = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { __camel: { hash: () => string } }).__camel.hash());
const verify = (page: Page) => page.evaluate(
  () => (window as unknown as { __table: { verifySync: () => { ok: boolean; mismatches: string[] } } }).__table.verifySync(),
);
const cam = (page: Page) => page.evaluate(
  () => (window as unknown as { __table: { camera: () => { pos: [number, number, number] } } }).__table.camera(),
);

async function waitIdle(page: Page, timeout = 25000): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as { __present: { state: () => string } }).__present.state() === 'IDLE',
    { timeout },
  );
}

async function startTurn(page: Page, seed = 7001): Promise<void> {
  await page.goto('/');
  await page.getByTestId('setup-count').selectOption('3');
  await page.getByTestId('setup-seed').fill(String(seed));
  await page.getByTestId('start-game').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
  await expect(page.locator('#gl-canvas')).toBeVisible();
}

async function confirmHandoffIfNeeded(page: Page): Promise<void> {
  if (await page.locator('#screen-handoff').isVisible()) {
    await page.getByTestId('handoff-confirm').click();
    await expect(page.locator('#screen-turn')).toBeVisible();
  }
}

async function rollAndIdle(page: Page): Promise<void> {
  await confirmHandoffIfNeeded(page);
  await page.getByTestId('action-ROLL').click();
  await waitIdle(page);
}

test('1. dice event sequence completes and returns control', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await startTurn(page);
  await page.getByTestId('action-ROLL').click();
  await waitIdle(page);
  expect(await present(page, 'presenting')).toBe(false);
  const v = await verify(page);
  expect(v?.ok, JSON.stringify(v?.mismatches)).toBe(true);
  expect(errors).toEqual([]);
});

test('2. skip finishes the sequence safely', async ({ page }) => {
  await startTurn(page);
  await page.getByTestId('action-ROLL').click();
  // catch it mid-flight (NORMAL mode runs ~1.5s+)
  let sawPresenting = false;
  for (let i = 0; i < 50; i++) {
    if (await present(page, 'presenting')) {
      sawPresenting = true;
      break;
    }
    await page.waitForTimeout(100);
  }
  expect(sawPresenting).toBe(true);
  await page.getByTestId('skip-btn').click();
  await waitIdle(page);
  const v = await verify(page);
  expect(v?.ok, JSON.stringify(v?.mismatches)).toBe(true);
});

test('3. fast mode finishes the sequence', async ({ page }) => {
  await startTurn(page);
  await page.getByTestId('speed-toggle').click();
  expect(await present(page, 'speed')).toBe('fast');
  await page.getByTestId('action-ROLL').click();
  await waitIdle(page);
  expect(await present(page, 'beats')).toBeGreaterThan(0);
  const v = await verify(page);
  expect(v?.ok).toBe(true);
});

test('4. camera returns to the player pose after presentation', async ({ page }) => {
  await startTurn(page);
  // user orbits first, then lets momentum settle
  const box = await page.locator('#gl-canvas').boundingBox();
  const cx = box!.x + box!.width * 0.8;
  const cy = box!.y + box!.height * 0.8;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy + 40, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(900);
  const before = await cam(page);
  await page.getByTestId('action-ROLL').click();
  await waitIdle(page);
  const after = await cam(page);
  const drift = Math.hypot(
    after!.pos[0] - before!.pos[0], after!.pos[1] - before!.pos[1], after!.pos[2] - before!.pos[2],
  );
  expect(drift).toBeLessThan(0.05);
});

test('5+6+7. skip changes no sim state, duplicates/loses no events', async ({ page }) => {
  await startTurn(page);
  await page.getByTestId('action-ROLL').click();
  const hashAfterDispatch = await simHash(page);
  const logLen = await page.evaluate(() => (window as unknown as {
    __camel: { save: () => string };
  }).__camel.save().length);
  for (let i = 0; i < 50; i++) {
    if (await present(page, 'presenting')) break;
    await page.waitForTimeout(100);
  }
  await page.getByTestId('skip-btn').click();
  await waitIdle(page);
  expect(await simHash(page)).toBe(hashAfterDispatch);
  const logLen2 = await page.evaluate(() => (window as unknown as {
    __camel: { save: () => string };
  }).__camel.save().length);
  expect(logLen2).toBe(logLen);
});

test('8+9. camel visuals + stack order match simulation after sequence', async ({ page }) => {
  await startTurn(page);
  await rollAndIdle(page);
  await rollAndIdle(page);
  const save = await page.evaluate(() => (window as unknown as {
    __camel: { save: () => string };
  }).__camel.save());
  const state = JSON.parse(save) as {
    stacks: Record<string, string[]>;
  };
  const report = await page.evaluate(() => (window as unknown as {
    __table: { camelReport: () => { color: string; logicPos: number; level: number }[] };
  }).__table.camelReport());
  expect(report).toHaveLength(7);
  for (const [pos, stack] of Object.entries(state.stacks)) {
    const at = report.filter((r) => r.logicPos === Number(pos)).sort((a, b) => a.level - b.level);
    expect(at.map((r) => r.color)).toEqual(stack); // bottom->top order exact
  }
  const v = await verify(page);
  expect(v?.ok).toBe(true);
});

test('10. spectator +1 presentation', async ({ page }) => {
  await startTurn(page, 7010);
  await present(page, 'setSpeed', 'fast');
  let triggered = false;
  for (let i = 0; i < 60 && !triggered; i++) {
    if (await page.locator('#screen-gameover').isVisible()) break;
    await confirmHandoffIfNeeded(page);
    // ensure a CHEER tile is out (re-place if it was consumed by leg reset)
    const tileBtns = page.locator('[data-testid^="opt-tile-"]');
    if ((await tileBtns.count()) > 0 && (await page.locator('#confirm-bar').count()) === 0) {
      await tileBtns.first().click();
      await waitIdle(page);
    }
    await confirmHandoffIfNeeded(page);
    if (!(await page.getByTestId('action-ROLL').isVisible())) continue;
    await page.getByTestId('action-ROLL').click();
    await waitIdle(page);
    // public result feed of the turn just played
    const txt = await page.locator('#handoff-feed').innerText().catch(() => '');
    if (txt.includes('tile') && txt.includes('+1')) triggered = true;
  }
  expect(triggered).toBe(true);
  const v = await verify(page);
  expect(v?.ok, JSON.stringify(v?.mismatches)).toBe(true);
});

test('11. spectator -1 presentation', async ({ page }) => {
  await startTurn(page, 7011);
  await present(page, 'setSpeed', 'fast');
  let triggered = false;
  for (let i = 0; i < 60 && !triggered; i++) {
    if (await page.locator('#screen-gameover').isVisible()) break;
    await confirmHandoffIfNeeded(page);
    const boo = page.getByTestId('side-BOO');
    if (await boo.isVisible()) await boo.click().catch(() => undefined);
    const tileBtns = page.locator('[data-testid^="opt-tile-"]');
    if ((await tileBtns.count()) > 0 && (await page.locator('#confirm-bar').count()) === 0) {
      await tileBtns.first().click();
      await waitIdle(page);
    }
    await confirmHandoffIfNeeded(page);
    if (!(await page.getByTestId('action-ROLL').isVisible())) continue;
    await page.getByTestId('action-ROLL').click();
    await waitIdle(page);
    const txt = await page.locator('#handoff-feed').innerText().catch(() => '');
    if (txt.includes('tile') && txt.includes('−1')) triggered = true;
  }
  expect(triggered).toBe(true);
  const v = await verify(page);
  expect(v?.ok, JSON.stringify(v?.mismatches)).toBe(true);
});

test('12. race finish presentation is readable and restores control', async ({ page }) => {
  await startTurn(page, 7012);
  await present(page, 'setSpeed', 'fast');
  let steps = 0;
  for (; steps < 4000; steps++) {
    if (await page.locator('#screen-gameover').isVisible()) break;
    if (await page.locator('#screen-handoff').isVisible()) {
      await page.getByTestId('handoff-confirm').click();
      continue;
    }
    const roll = page.getByTestId('action-ROLL');
    if (await roll.isVisible()) {
      await roll.click();
      continue;
    }
    const opt = page.locator('[data-testid^="opt-"]').first();
    if (await opt.isVisible()) {
      await opt.click();
      continue;
    }
    await page.waitForTimeout(200);
  }
  await expect(page.locator('#screen-gameover')).toBeVisible({ timeout: 30000 });
  await waitIdle(page);
  expect(await present(page, 'presenting')).toBe(false);
  const winners = await page.locator('#winners').innerText();
  expect(winners.trim().length).toBeGreaterThan(0);
  const v = await verify(page);
  expect(v?.ok).toBe(true);
});

test('13. reduced-motion path completes and matches simulation', async ({ page }) => {
  await startTurn(page, 7013);
  await page.getByTestId('rm-toggle').click();
  const t0 = Date.now();
  await page.getByTestId('action-ROLL').click();
  await waitIdle(page);
  expect(Date.now() - t0).toBeLessThan(8000);
  const v = await verify(page);
  expect(v?.ok).toBe(true);
});
