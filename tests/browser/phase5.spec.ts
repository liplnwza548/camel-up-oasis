// Phase 5 browser gate: 3D interaction end-to-end (system Chrome).
// Covers the 12 required interaction tests via stable logical-id screen lookup.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

interface InteractHook {
  armed: () => { name: string } | null;
  preview: () => { flow: { name: string }; targetKey: string; pos: number | null; camel: string | null } | null;
  rings: () => number[];
  markers: () => { rings: number; ghost: boolean } | null;
  perf: () => { raycasts: number; lastMs: number } | null;
  hint: () => string;
  cue: () => { type: string } | null;
  armTile: () => void;
  armOverall: (c: string) => void;
  confirm: () => void;
  cancel: () => void;
  screenOf: (kind: string, id?: string) => { x: number; y: number } | null;
}
interface CamelHook {
  screen: () => string;
  hash: () => string;
  tryIntent: (i: unknown) => { ok: boolean; code?: string };
}
interface TableHook {
  verifySync: () => { ok: boolean; mismatches: string[] } | null;
  camera: () => { pos: [number, number, number] } | null;
  selected: () => { kind: string; id: string | null } | null;
  camelReport: () => { color: string; logicPos: number; level: number }[] | null;
}

// NOTE: hook objects must be CALLED inside evaluate — Playwright drops
// functions when serializing return values, so never return the hooks.
const callCamel = (page: Page, method: string, arg?: unknown): Promise<any> =>
  page.evaluate(([m, a]) => {
    const h = (window as unknown as Record<string, any>).__camel;
    return a === undefined ? h[m]() : h[m](a);
  }, [method, arg] as [string, unknown]);
const callInteract = (page: Page, method: string, arg?: unknown): Promise<any> =>
  page.evaluate(([m, a]) => {
    const h = (window as unknown as Record<string, any>).__interact;
    return a === undefined ? h[m]() : h[m](a);
  }, [method, arg] as [string, unknown]);
const callTable = (page: Page, method: string, arg?: unknown): Promise<any> =>
  page.evaluate(([m, a]) => {
    const h = (window as unknown as Record<string, any>).__table;
    return a === undefined ? h[m]() : h[m](a);
  }, [method, arg] as [string, unknown]);

async function startTurn(page: Page, seed = 6001): Promise<void> {
  await page.goto('/');
  await page.getByTestId('setup-count').selectOption('3');
  await page.getByTestId('setup-seed').fill(String(seed));
  await page.getByTestId('start-game').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
  await expect(page.locator('#gl-canvas')).toBeVisible();
}

async function clickKind(page: Page, kind: string, id = ''): Promise<void> {
  // DOM clicks (e.g. arm buttons below the canvas) scroll the page; re-anchor
  // the canvas first so viewport-relative 3D points actually hit the canvas.
  await page.locator('#gl-canvas').scrollIntoViewIfNeeded();
  const pt = await page.evaluate(
    ([k, i]) => (window as unknown as { __interact: { screenOf: (k: string, i?: string) => { x: number; y: number } | null } }).__interact.screenOf(k, i),
    [kind, id] as [string, string],
  );
  expect(pt, `screenOf(${kind},${id})`).not.toBeNull();
  await page.mouse.click(pt!.x, pt!.y);
  await page.waitForTimeout(250);
}

/** A racing camel on top of its stack (guaranteed clickable, not buried). */
async function topRacingCamel(page: Page): Promise<string> {
  interface Row { color: string; logicPos: number; level: number }
  const rep = (await page.evaluate(
    () => (window as unknown as { __table: TableHook }).__table.camelReport(),
  )) as Row[];
  const bySpace = new Map<number, Row[]>();
  for (const r of rep) {
    const arr = bySpace.get(r.logicPos) ?? [];
    arr.push(r);
    bySpace.set(r.logicPos, arr);
  }
  for (const arr of bySpace.values()) {
    const top = arr.reduce((a, b) => (a.level > b.level ? a : b));
    if (['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE'].includes(top.color)) return top.color;
  }
  throw new Error('no racing camel on top anywhere');
}

test('1. pyramid click dispatches ROLL through the pipeline', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await startTurn(page);
  const before = await callCamel(page, 'hash');
  await clickKind(page, 'pyramid');
  const after = await callCamel(page, 'hash');
  expect(after).not.toBe(before);
  // handoff result feed shows the public roll outcome
  await expect(page.locator('#screen-handoff')).toBeVisible();
  expect(errors).toEqual([]);
});

test('2. arming tile shows legal-target rings only', async ({ page }) => {
  await startTurn(page, 6002);
  await page.getByTestId('arm-tile').click();
  const armed = await callInteract(page, 'armed');
  expect(armed?.name).toBe('tile');
  const rings = await callInteract(page, 'rings');
  expect(rings.length).toBeGreaterThan(0);
  expect(rings.every((p: number) => p >= 2 && p <= 16)).toBe(true);
  const markers = await callInteract(page, 'markers');
  expect(markers?.rings).toBe(rings.length);
  expect(markers?.ghost).toBe(false);
  // never space 1, never occupied/duplicates
  expect(rings).not.toContain(1);
  expect(new Set(rings).size).toBe(rings.length);
});

test('3. illegal tile target cannot be committed', async ({ page }) => {
  await startTurn(page, 6003);
  const before = await callCamel(page, 'hash');
  await page.getByTestId('arm-tile').click();
  await clickKind(page, 'space', '1'); // always illegal
  const preview = await callInteract(page, 'preview');
  expect(preview).toBeNull();
  expect(await callCamel(page, 'hash')).toBe(before);
  // still armed (ignore, not cancel) with an explanatory hint
  expect((await callInteract(page, 'armed'))?.name).toBe('tile');
  expect((await callInteract(page, 'hint')).length).toBeGreaterThan(0);
});

test('4. tile preview -> confirm dispatches and updates state', async ({ page }) => {
  await startTurn(page, 6004);
  const before = await callCamel(page, 'hash');
  await page.getByTestId('arm-tile').click();
  const rings = await callInteract(page, 'rings');
  await clickKind(page, 'space', String(rings[0]));
  const preview = await callInteract(page, 'preview');
  expect(preview?.pos).toBe(rings[0]);
  expect((await callInteract(page, 'markers'))?.ghost).toBe(true);
  await expect(page.getByTestId('confirm-bar')).toBeVisible();
  await page.getByTestId('cf-ok').click();
  expect(await callCamel(page, 'hash')).not.toBe(before);
  expect(await callInteract(page, 'preview')).toBeNull();
  expect((await callInteract(page, 'markers'))?.rings).toBe(0);
  const v = await page.evaluate(() => (window as unknown as { __table: TableHook }).__table.verifySync());
  expect(v?.ok).toBe(true);
});

test('5. cancel leaves state unchanged', async ({ page }) => {
  await startTurn(page, 6005);
  await page.getByTestId('arm-tile').click();
  const mid = await callCamel(page, 'hash');
  const rings = await callInteract(page, 'rings');
  await clickKind(page, 'space', String(rings[0]));
  expect(await callInteract(page, 'preview')).not.toBeNull();
  await page.getByTestId('cf-cancel').click();
  expect(await callCamel(page, 'hash')).toBe(mid);
  expect(await callInteract(page, 'preview')).toBeNull();
  expect(await callInteract(page, 'armed')).toBeNull();
});

test('6. leg-pile click dispatches the correct TAKE_LEG_BET', async ({ page }) => {
  await startTurn(page, 6006);
  const before = await callCamel(page, 'hash');
  await clickKind(page, 'legpile', 'RED');
  expect(await callCamel(page, 'hash')).not.toBe(before);
  await expect(page.locator('#screen-handoff')).toBeVisible();
  const feed = await page.locator('#handoff-feed').innerText();
  expect(feed).toContain('RED');
});

test('7. camera drag orbits without touching game state', async ({ page }) => {
  await startTurn(page, 6007);
  const before = await callCamel(page, 'hash');
  const cam0 = await callTable(page, 'camera');
  const box = await page.locator('#gl-canvas').boundingBox();
  const cx = box!.x + box!.width * 0.85;
  const cy = box!.y + box!.height * 0.85;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 140, cy + 50, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const cam1 = await callTable(page, 'camera');
  const moved = Math.hypot(
    cam1!.pos[0] - cam0!.pos[0], cam1!.pos[1] - cam0!.pos[1], cam1!.pos[2] - cam0!.pos[2],
  );
  expect(moved).toBeGreaterThan(0.5);
  expect(await callCamel(page, 'hash')).toBe(before);
});

test('8. gameplay tap dispatches; camera leaves and reliably returns', async ({ page }) => {
  await startTurn(page, 6008);
  const cam0 = await callTable(page, 'camera');
  const before = await callCamel(page, 'hash');
  await clickKind(page, 'pyramid'); // tap -> ROLL dispatch + dice-shot presentation
  await page.waitForFunction(
    () => (window as unknown as { __present: { state: () => string } }).__present.state() === 'IDLE',
    { timeout: 25000 },
  );
  const cam1 = await callTable(page, 'camera');
  const moved = Math.hypot(
    cam1.pos[0] - cam0.pos[0], cam1.pos[1] - cam0.pos[1], cam1.pos[2] - cam0.pos[2],
  );
  expect(moved).toBeLessThan(0.05); // temporary control restored the player pose
  expect(await callCamel(page, 'hash')).not.toBe(before);
});

test('9. locked input (handoff) cannot act for another player', async ({ page }) => {
  await startTurn(page, 6009);
  // act once via DOM -> handoff screen for the next player (input locked)
  await page.getByTestId('action-ROLL').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
  const before = await callCamel(page, 'hash');
  await page.locator('#gl-canvas').scrollIntoViewIfNeeded();
  const box = await page.locator('#gl-canvas').boundingBox();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.waitForTimeout(250);
  expect(await callCamel(page, 'hash')).toBe(before);
  const sel = await callTable(page, 'selected');
  expect(sel).toBeNull();
});

test('10. overall 3D flow keeps colors secret in DOM', async ({ page }) => {
  await startTurn(page, 6010);
  await clickKind(page, 'overall', 'WINNER');
  expect((await callInteract(page, 'armed'))?.name).toBe('overall');
  const camel = await topRacingCamel(page);
  await clickKind(page, 'camel', camel);
  const preview = await callInteract(page, 'preview');
  expect(preview?.camel).toBe(camel);
  await expect(page.getByTestId('confirm-bar')).toBeVisible();
  const text = await page.getByTestId('confirm-text').innerText();
  expect(text).toContain(camel);
  // no leak anywhere in DOM (betting choice is public only after final reveal)
  expect(await page.locator('[data-secret-camel]').count()).toBe(0);
  await page.getByTestId('cf-ok').click();
  expect(await page.locator('[data-secret-camel]').count()).toBe(0);
  const feed = await page.locator('#handoff-feed').innerText();
  expect(feed).toContain('แทงรวม');
});

test('11+12. interactions keep renderer synchronized (audit after every flow)', async ({ page }) => {
  await startTurn(page, 6011);
  const verify = () => page.evaluate(
    () => (window as unknown as { __table: TableHook }).__table.verifySync(),
  );
  const waitIdle = () => page.waitForFunction(
    () => (window as unknown as { __present: { state: () => string } }).__present.state() === 'IDLE',
    { timeout: 25000 },
  );
  expect((await verify())?.ok).toBe(true);
  await clickKind(page, 'pyramid');
  await waitIdle();
  expect((await verify())?.ok).toBe(true);
  await page.getByTestId('handoff-confirm').click();
  await clickKind(page, 'legpile', 'BLUE');
  await waitIdle();
  expect((await verify())?.ok).toBe(true);
  const perf = await callInteract(page, 'perf');
  console.log(`PERF_PICK ${JSON.stringify(perf)}`);
});
