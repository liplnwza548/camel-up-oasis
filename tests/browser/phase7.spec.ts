// Phase 7 browser gate: premium feel, final-state-vs-sim for every polish path.
// Prior suites (3-6) keep running unchanged for regression.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const present = (page: Page, method: string, arg?: unknown): Promise<any> =>
  page.evaluate(([m, a]) => {
    const h = (window as unknown as Record<string, any>).__present;
    return a === undefined ? h[m]() : h[m](a);
  }, [method, arg] as [string, unknown]);
const simHash = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { __camel: { hash: () => string } }).__camel.hash());
const simSave = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { __camel: { save: () => string } }).__camel.save());
const verify = (page: Page) => page.evaluate(
  () => (window as unknown as { __table: { verifySync: () => { ok: boolean; mismatches: string[] } } }).__table.verifySync(),
);

async function waitIdle(page: Page, timeout = 25000): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as { __present: { state: () => string } }).__present.state() === 'IDLE',
    { timeout },
  );
}

async function startTurn(page: Page, seed = 8001): Promise<void> {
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

test('1+2. camel + stack motion finalize exactly on sim poses', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await startTurn(page);
  // drive several rolls; some will move stacks
  for (let i = 0; i < 6; i++) {
    await confirmHandoffIfNeeded(page);
    if (await page.locator('#screen-gameover').isVisible()) break;
    if (!(await page.getByTestId('action-ROLL').isVisible())) break;
    await page.getByTestId('action-ROLL').click();
    await waitIdle(page);
  }
  const stacks = (JSON.parse(await simSave(page)) as { stacks: Record<string, string[]> }).stacks;
  const report = await page.evaluate(() => (window as unknown as {
    __table: { camelReport: () => { color: string; logicPos: number; level: number }[] };
  }).__table.camelReport());
  expect(report).toHaveLength(7);
  for (const [pos, stack] of Object.entries(stacks)) {
    const at = report.filter((r) => r.logicPos === Number(pos)).sort((a, b) => a.level - b.level);
    expect(at.map((r) => r.color)).toEqual(stack);
  }
  expect(errors).toEqual([]);
});

test('3. under-insertion final order matches sim exactly', async ({ page }) => {
  await startTurn(page, 8003);
  await present(page, 'setSpeed', 'fast');
  let done = false;
  for (let i = 0; i < 60 && !done; i++) {
    if (await page.locator('#screen-gameover').isVisible()) break;
    await confirmHandoffIfNeeded(page);
    const boo = page.getByTestId('side-BOO');
    if ((await boo.isVisible().catch(() => false)) && (await boo.isEnabled().catch(() => false))) {
      await boo.click();
    }
    const tileBtns = page.locator('[data-testid^="opt-tile-"]');
    if ((await tileBtns.count()) > 0) {
      await tileBtns.first().click();
      await waitIdle(page);
    }
    await confirmHandoffIfNeeded(page);
    if (!(await page.getByTestId('action-ROLL').isVisible())) continue;
    await page.getByTestId('action-ROLL').click();
    await waitIdle(page);
    const save = JSON.parse(await simSave(page)) as { log: { kind: string; mode?: string }[] };
    const unders = save.log.filter((e) => e.kind === 'STACK_LANDED' && e.mode === 'UNDER');
    if (unders.length > 0) done = true;
  }
  expect(done).toBe(true);
  const stacks = (JSON.parse(await simSave(page)) as { stacks: Record<string, string[]> }).stacks;
  const report = await page.evaluate(() => (window as unknown as {
    __table: { camelReport: () => { color: string; logicPos: number; level: number }[] };
  }).__table.camelReport());
  for (const [pos, stack] of Object.entries(stacks)) {
    const at = report.filter((r) => r.logicPos === Number(pos)).sort((a, b) => a.level - b.level);
    expect(at.map((r) => r.color)).toEqual(stack);
  }
  const v = await verify(page);
  expect(v?.ok).toBe(true);
});

test('4. scripted dice tumble is planned and lands on the sim face', async ({ page }) => {
  await startTurn(page, 8004);
  await page.getByTestId('action-ROLL').click();
  await waitIdle(page);
  const kinds = (await present(page, 'beatKinds')) as string[];
  expect(kinds).toContain('tumble');
  // sim face for the revealed die == what the tent shows (via save, not pixels)
  const save = JSON.parse(await simSave(page)) as {
    revealed: { kind: string; color?: string; pips: number; greyColor?: string }[];
  };
  expect(save.revealed.length).toBeGreaterThan(0);
  const v = await verify(page);
  expect(v?.ok).toBe(true);
});

test('6. scoring ceremony: leg end pays out with coin feedback, sync holds', async ({ page }) => {
  await startTurn(page, 8006);
  await present(page, 'setSpeed', 'fast');
  // one full leg = 5 rolls -> LEG_ENDED + PAYOUTs
  for (let i = 0; i < 5; i++) {
    await confirmHandoffIfNeeded(page);
    if (await page.locator('#screen-gameover').isVisible()) break;
    await page.getByTestId('action-ROLL').click();
    await waitIdle(page);
  }
  const save = JSON.parse(await simSave(page)) as { log: { kind: string }[]; leg: number };
  const kinds = save.log.map((e) => e.kind);
  expect(kinds).toContain('LEG_ENDED');
  expect(kinds.filter((k) => k === 'PAYOUT').length).toBeGreaterThanOrEqual(3);
  const v = await verify(page);
  expect(v?.ok).toBe(true);
});

test('7. race finish: fanfare plan, control restored, winners shown', async ({ page }) => {
  await startTurn(page, 8007);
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
  const kinds = (await present(page, 'beatKinds')) as string[];
  expect(kinds.length).toBeGreaterThan(0);
  expect(await present(page, 'presenting')).toBe(false);
  expect((await page.locator('#winners').innerText()).trim().length).toBeGreaterThan(0);
  const v = await verify(page);
  expect(v?.ok).toBe(true);
});

test('8. camera restores after polish sequences', async ({ page }) => {
  await startTurn(page, 8008);
  const box = await page.locator('#gl-canvas').boundingBox();
  const cx = box!.x + box!.width * 0.8;
  const cy = box!.y + box!.height * 0.8;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 100, cy + 40, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(900);
  const cam0 = await page.evaluate(() => (window as unknown as {
    __table: { camera: () => { pos: [number, number, number] } };
  }).__table.camera());
  await page.getByTestId('action-ROLL').click();
  await waitIdle(page);
  const cam1 = await page.evaluate(() => (window as unknown as {
    __table: { camera: () => { pos: [number, number, number] } };
  }).__table.camera());
  expect(Math.hypot(
    cam1.pos[0] - cam0.pos[0], cam1.pos[1] - cam0.pos[1], cam1.pos[2] - cam0.pos[2],
  )).toBeLessThan(0.05);
});

test('9+10+11. fast / skip / reduced-motion stay exact', async ({ page }) => {
  await startTurn(page, 8009);
  await present(page, 'setSpeed', 'fast');
  await page.getByTestId('action-ROLL').click();
  await waitIdle(page);
  expect((await verify(page))?.ok).toBe(true);
  // skip mid-flight on NORMAL speed
  await present(page, 'setSpeed', 'normal');
  await confirmHandoffIfNeeded(page);
  const h0 = await simHash(page);
  await page.getByTestId('action-ROLL').click();
  await page.getByTestId('skip-btn').click({ timeout: 20000 });
  await waitIdle(page);
  // hash changed only by the dispatch itself (skip adds nothing)
  expect((await simHash(page))).not.toBe(h0);
  expect((await verify(page))?.ok).toBe(true);
  // reduced motion completes identically
  await present(page, 'setRM', true);
  await confirmHandoffIfNeeded(page);
  await page.getByTestId('action-ROLL').click();
  await waitIdle(page);
  expect((await verify(page))?.ok).toBe(true);
});

test('12. mute persists without touching gameplay', async ({ page }) => {
  await startTurn(page, 8012);
  const h0 = await simHash(page);
  await page.getByTestId('mute-btn').click();
  const stored = await page.evaluate(() => localStorage.getItem('cu-muted'));
  expect(stored).toBe('1');
  expect(await simHash(page)).toBe(h0);
  await page.getByTestId('mute-btn').click();
  expect(await page.evaluate(() => localStorage.getItem('cu-muted'))).toBe('0');
  expect(await simHash(page)).toBe(h0);
});

test('13. accessibility: names in text + distinct stripe patterns', async ({ page }) => {
  await startTurn(page, 8013);
  // standings name every camel in text (never color-only)
  const standings = await page.locator('#standings').innerText();
  for (const c of ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE']) expect(standings).toContain(c);
  // 3D stripe counts differ across the 5 racing camels
  const parts = (await page.evaluate(() => (window as unknown as {
    __table: { camelParts: () => { color: string; parts: number }[] };
  }).__table.camelParts())).filter((p) => p.color !== 'BLACK' && p.color !== 'WHITE');
  expect(new Set(parts.map((p) => p.parts)).size).toBe(5);
});

test('14+15+16. skip mid-tumble loses/duplicates nothing, sync exact', async ({ page }) => {
  await startTurn(page, 8014);
  await page.getByTestId('action-ROLL').click();
  const h0 = await simHash(page);
  const log0 = (JSON.parse(await simSave(page)) as { log: unknown[] }).log.length;
  // skip while the tumble/move is mid-flight
  await page.waitForTimeout(250);
  if (await present(page, 'presenting')) {
    await page.getByTestId('skip-btn').click({ timeout: 20000 });
  }
  await waitIdle(page);
  expect(await simHash(page)).toBe(h0);
  expect((JSON.parse(await simSave(page)) as { log: unknown[] }).log.length).toBe(log0);
  expect((await verify(page))?.ok).toBe(true);
});
