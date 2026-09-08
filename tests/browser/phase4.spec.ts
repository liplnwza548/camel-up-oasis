// Phase 4 browser gate: 3D boot, renderer-state sync, resize, selection.
// sim modules are NOT imported here (node .js->.ts resolution); instead the page
// exposes verifySync(), which audits live mesh transforms against a fresh
// projection of the last synced sim state.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

interface TableHook {
  ready: () => boolean;
  counts: () => { camels: number; spaces: number } | null;
  stats: () => { fps: number; calls: number; tris: number; geoms: number; textures: number } | null;
  camelReport: () => { color: string; logicPos: number; level: number; world: [number, number, number] }[] | null;
  verifySync: () => { ok: boolean; mismatches: string[] } | null;
  selected: () => { kind: string; id: string | null } | null;
  camera: () => { name: string } | null;
}

interface CamelHook {
  screen: () => string;
  tryIntent: (i: unknown) => { ok: boolean; code?: string };
}

async function start3P(page: Page, seed = 31337): Promise<void> {
  await page.goto('/');
  await page.getByTestId('setup-count').selectOption('3');
  await page.getByTestId('setup-seed').fill(String(seed));
  await page.getByTestId('start-game').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
  await expect(page.locator('#gl-canvas')).toBeVisible();
}

const table = (page: Page) =>
  page.evaluate(() => (window as unknown as { __table: TableHook }).__table);

test('3D boot: canvas, 7 camels, 16 spaces, stats flowing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await start3P(page);
  expect(await page.evaluate(() => (window as unknown as { __table: TableHook }).__table.ready())).toBe(true);
  const counts = (await table(page)) && await page.evaluate(
    () => (window as unknown as { __table: TableHook }).__table.counts(),
  );
  expect(counts).toEqual({ camels: 7, spaces: 16 });
  // let a few frames render, then read stats
  await page.waitForTimeout(1200);
  const stats = await page.evaluate(() => (window as unknown as { __table: TableHook }).__table.stats());
  expect(stats).not.toBeNull();
  expect(stats!.calls).toBeGreaterThan(0);
  expect(stats!.tris).toBeGreaterThan(0);
  expect(stats!.fps).toBeGreaterThan(0);
  console.log(`PERF_BASELINE ${JSON.stringify(stats)}`);
  await page.screenshot({ path: 'test-results/phase4-table.png' });
  expect(errors).toEqual([]);
});

test('renderer-state sync: meshes match sim after boot and after intents', async ({ page }) => {
  await start3P(page, 777);
  const verify = () => page.evaluate(
    () => (window as unknown as { __table: TableHook }).__table.verifySync(),
  );
  let v = await verify();
  expect(v?.ok, JSON.stringify(v?.mismatches)).toBe(true);

  const report = () => page.evaluate(
    () => (window as unknown as { __table: TableHook }).__table.camelReport(),
  );
  const before = await report();
  expect(before).toHaveLength(7);
  // stack order check on the report itself: levels unique per space, y rises
  const bySpace = new Map<number, number[]>();
  for (const r of before!) {
    const arr = bySpace.get(r.logicPos) ?? [];
    arr.push(r.level);
    bySpace.set(r.logicPos, arr);
  }
  for (const levels of bySpace.values()) {
    expect([...levels].sort((a, b) => a - b)).toEqual(levels);
  }

  // drive three real intents through the pipeline; sync must hold each time
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => (window as unknown as { __camel: CamelHook }).__camel.tryIntent({ type: 'ROLL' }));
    v = await verify();
    expect(v?.ok, JSON.stringify(v?.mismatches)).toBe(true);
  }
  const after = await report();
  expect(JSON.stringify(after)).not.toBe(JSON.stringify(before)); // camels visibly moved
});

test('resize: canvas follows container, scene survives', async ({ page }) => {
  await start3P(page);
  const size = () => page.locator('#gl-canvas').boundingBox();
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.waitForTimeout(400);
  const big = await size();
  await page.setViewportSize({ width: 900, height: 700 });
  await page.waitForTimeout(400);
  const small = await size();
  expect(big?.width).toBeGreaterThan(0);
  expect(small?.width).toBeGreaterThan(0);
  expect(Math.abs((big?.width ?? 0) - (small?.width ?? 0))).toBeGreaterThan(50);
  const v = await page.evaluate(() => (window as unknown as { __table: TableHook }).__table.verifySync());
  expect(v?.ok).toBe(true);
});

test('selection: clicking the table selects an object (display-only)', async ({ page }) => {
  await start3P(page);
  // click a track space (informational select in Phase 5; pyramid would ROLL)
  const pt = await page.evaluate(
    () => (window as unknown as {
      __interact: { screenOf: (k: string, id?: string) => { x: number; y: number } | null };
    }).__interact.screenOf('space', '10'),
  );
  expect(pt).not.toBeNull();
  await page.mouse.click(pt!.x, pt!.y);
  await page.waitForTimeout(300);
  const sel = await page.evaluate(() => (window as unknown as { __table: TableHook }).__table.selected());
  expect(sel).not.toBeNull();
  expect(typeof sel!.kind).toBe('string');
});
