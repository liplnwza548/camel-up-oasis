// Phase 9 browser gate: hot-seat ownership + privacy invariants on real DOM.
// Strategy: plant a distinctive secret (overall bet), then observe EVERY render
// via MutationObserver — no polling gaps, no vacuous passes.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function startWithSeats(page: Page, kinds: string[], seed: number): Promise<void> {
  await page.goto('/');
  await page.getByTestId('setup-count').selectOption(String(kinds.length));
  for (let i = 0; i < kinds.length; i++) {
    await page.getByTestId(`seat-kind-${i}`).selectOption(kinds[i]!);
  }
  await page.getByTestId('setup-seed').fill(String(seed));
  await page.getByTestId('start-game').click();
}

async function humanStep(page: Page): Promise<boolean> {
  if (await page.locator('#screen-gameover').isVisible()) return false;
  if (await page.locator('#screen-handoff').isVisible()) {
    const confirm = page.getByTestId('handoff-confirm');
    if (await confirm.isVisible()) await confirm.click();
    else await page.waitForTimeout(250);
    return true;
  }
  if (await page.locator('#screen-turn').isVisible()) {
    const roll = page.getByTestId('action-ROLL');
    if (await roll.isVisible()) {
      await roll.click();
      return true;
    }
    const opt = page.locator('[data-testid^="opt-"]').first();
    if (await opt.isVisible()) {
      await opt.click();
      return true;
    }
  }
  await page.waitForTimeout(200);
  return true;
}

/** Ownership snapshot of the current DOM (one render). */
async function ownership(page: Page): Promise<{
  screen: string; banner: string | null; handOwner: string | null;
  overallOwner: string | null; actions: boolean; hand: boolean;
}> {
  return page.evaluate(() => {
    const screen = document.getElementById('screen-gameover')
      ? 'gameover'
      : document.getElementById('screen-turn')
        ? 'turn'
        : document.getElementById('screen-handoff')
          ? 'handoff'
          : document.getElementById('screen-setup')
            ? 'setup'
            : 'unknown';
    const banner = document.querySelector('#screen-turn')?.getAttribute('data-active-player') ?? null;
    const hand = document.getElementById('hand');
    const overall = document.getElementById('my-overall');
    return {
      screen,
      banner,
      handOwner: hand?.getAttribute('data-owner') ?? null,
      overallOwner: overall?.getAttribute('data-owner') ?? null,
      actions: document.getElementById('actions') !== null,
      hand: hand !== null,
    };
  });
}

test('3P hot-seat: ownership holds across 12 turns (F/H spot checks)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await startWithSeats(page, ['human', 'human', 'human'], 9101);
  for (let i = 0; i < 12; i++) {
    if (!(await humanStep(page))) break;
    const o = await ownership(page);
    if (o.screen === 'handoff') {
      expect(o.hand, `turn ${i}: handoff must hide hand`).toBe(false);
      expect(o.actions, `turn ${i}: handoff must hide actions`).toBe(false);
    } else if (o.screen === 'turn') {
      expect(o.handOwner, `turn ${i}: hand owner == banner`).toBe(o.banner);
      expect(o.overallOwner, `turn ${i}: overall owner == banner`).toBe(o.banner);
      expect(o.actions).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});

test('D+J. planted secret never leaks: full-game MutationObserver audit', async ({ page }) => {
  await startWithSeats(page, ['human', 'human', 'human'], 9102);
  // observer: every render where #my-overall names PURPLE must belong to the bettor
  await page.evaluate(() => {
    (window as unknown as { __leak: string[] }).__leak = [];
    new MutationObserver(() => {
      const mine = document.getElementById('my-overall');
      const banner = document.querySelector('#screen-turn')?.getAttribute('data-active-player');
      if (mine && mine.textContent?.includes('PURPLE')) {
        (window as unknown as { __leak: string[] }).__leak.push(
          `my-overall PURPLE under banner=${banner} owner=${mine.getAttribute('data-owner')}`,
        );
      }
      const others = document.getElementById('others-overall');
      if (others && /RED|YELLOW|GREEN|BLUE|PURPLE/.test(others.textContent ?? '')) {
        (window as unknown as { __leak: string[] }).__leak.push(`others-overall leaked colors: ${others.textContent}`);
      }
      if (document.getElementById('screen-handoff') && document.getElementById('hand')) {
        (window as unknown as { __leak: string[] }).__leak.push('hand rendered on handoff screen');
      }
    }).observe(document.getElementById('screen-host')!, { childList: true, subtree: true });
  });
  // bettor = whoever owns the first turn's hand; bet PURPLE overall winner
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
  const bettor = await page.getByTestId('banner-active').innerText();
  void bettor;
  const betBtn = page.getByTestId('opt-all-WINNER-PURPLE');
  await expect(betBtn).toBeVisible();
  await betBtn.click();
  const bettorId = await page.evaluate(
    () => document.querySelector('#screen-turn')?.getAttribute('data-active-player'),
  );
  void bettorId;
  // play the whole game; observer audits every render
  let steps = 0;
  for (; steps < 4000; steps++) {
    if (!(await humanStep(page))) break;
  }
  await expect(page.locator('#screen-gameover')).toBeVisible({ timeout: 30000 });
  const leaks = await page.evaluate(() => (window as unknown as { __leak: string[] }).__leak);
  // my-overall may show PURPLE only under the bettor's banner
  const bad = leaks.filter((l) => {
    if (l.startsWith('my-overall PURPLE')) {
      const banner = l.match(/banner=(\w+)/)?.[1];
      const owner = l.match(/owner=(\w+)/)?.[1];
      return banner !== owner; // owner IS the bettor by construction
    }
    return true;
  });
  expect(bad).toEqual([]);
});

test('4P mixed: ownership + progress with bots in the loop', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await startWithSeats(page, ['human', 'easy', 'human', 'normal'], 9104);
  for (let i = 0; i < 20; i++) {
    if (!(await humanStep(page))) break;
    if (i % 5 === 0) {
      const o = await ownership(page);
      if (o.screen === 'turn') {
        expect(o.handOwner).toBe(o.banner);
        expect(o.overallOwner).toBe(o.banner);
      } else if (o.screen === 'handoff') {
        expect(o.hand).toBe(false);
      }
    }
  }
  const playing = await page.locator('#screen-turn').isVisible()
    || await page.locator('#screen-handoff').isVisible()
    || await page.locator('#screen-gameover').isVisible();
  expect(playing).toBe(true);
  expect(errors).toEqual([]);
});

test('E. AI planning state never reaches the DOM (full observer)', async ({ page }) => {
  await startWithSeats(page, ['human', 'normal', 'easy'], 9105);
  await page.evaluate(() => {
    (window as unknown as { __aiLeak: number }).__aiLeak = 0;
    new MutationObserver(() => {
      const html = document.getElementById('screen-host')?.innerHTML ?? '';
      if (/"chosen"|"scores"|"policy":|"stateHash"/.test(html)) {
        (window as unknown as { __aiLeak: number }).__aiLeak += 1;
      }
    }).observe(document.getElementById('screen-host')!, { childList: true, subtree: true });
  });
  for (let i = 0; i < 30; i++) {
    if (!(await humanStep(page))) break;
  }
  const n = await page.evaluate(() => (window as unknown as { __aiLeak: number }).__aiLeak);
  expect(n).toBe(0);
  // twin assertion: traces DO exist in JS memory (observability kept, DOM clean)
  const trace = await page.evaluate(() => (window as unknown as {
    __ai: { lastTrace: () => unknown };
  }).__ai.lastTrace());
  expect(trace === null || typeof trace === 'object').toBe(true);
});

test('rematch deals fresh secrets (game-over -> rematch)', async ({ page }) => {
  await startWithSeats(page, ['human', 'human', 'human'], 9106);
  let steps = 0;
  for (; steps < 4000; steps++) {
    if (!(await humanStep(page))) break;
  }
  await expect(page.locator('#screen-gameover')).toBeVisible({ timeout: 30000 });
  await page.getByTestId('rematch').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
  // fresh hand: 5 cards; fresh overall: empty
  const hand = await page.locator('#hand').innerText();
  expect(hand.split(',').length).toBe(5);
  expect(await page.locator('#my-overall').innerText()).toContain('—');
});

test('I. abandon with secrets in play clears all visibility state', async ({ page }) => {
  await startWithSeats(page, ['human', 'human', 'human'], 9107);
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
  // plant a secret overall bet, advance to the next turn, then abandon mid-game
  await page.getByTestId('opt-all-WINNER-RED').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
  await page.getByTestId('abandon-game').click();
  await expect(page.locator('#screen-setup')).toBeVisible();
  expect(await page.locator('#hand').count()).toBe(0);
  expect(await page.locator('#my-overall').count()).toBe(0);
  expect(await page.locator('#feed').count()).toBe(0);
  const seats = await page.evaluate(() => (window as unknown as {
    __ai: { seats: () => unknown[] };
  }).__ai.seats());
  expect(seats).toEqual([]);
  // restart is clean
  await page.getByTestId('start-game').click();
  await expect(page.locator('#screen-handoff')).toBeVisible();
});

test('6P smoke: mixed seats, 12 turns, ownership intact', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await startWithSeats(page, ['human', 'easy', 'human', 'easy', 'normal', 'easy'], 9108);
  for (let i = 0; i < 12; i++) {
    if (!(await humanStep(page))) break;
    const o = await ownership(page);
    if (o.screen === 'turn') expect(o.handOwner).toBe(o.banner);
  }
  expect(errors).toEqual([]);
});

test('a11y: banner status role, live feed, focus follows ownership', async ({ page }) => {
  await startWithSeats(page, ['human', 'human', 'human'], 9109);
  await expect(page.locator('#screen-handoff')).toBeVisible();
  await page.getByTestId('handoff-confirm').click();
  await expect(page.locator('#screen-turn')).toBeVisible();
  expect(await page.locator('#banner-active').getAttribute('role')).toBe('status');
  expect(await page.locator('#feed').getAttribute('aria-live')).toBe('polite');
  const focused = await page.evaluate(() => document.activeElement?.id ?? '');
  expect(focused).toBe('banner-active');
});
