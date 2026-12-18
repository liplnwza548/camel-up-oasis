import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS = path.resolve('test-results');
fs.mkdirSync(SHOTS, { recursive: true });

const COLOR_TH: Record<string, string> = {
  RED: 'แดง', YELLOW: 'เหลือง', GREEN: 'เขียว', BLUE: 'ฟ้า', PURPLE: 'ม่วง',
};

interface Ident {
  guestId: string;
  guestToken: string;
  name: string;
  avatar: number;
}

interface OnlineInfo {
  online?: boolean;
  role?: string;
  roomCode?: string;
  phase?: string;
  myPlayerId?: string | null;
  mySeatIndex?: number;
  seatNames?: string[];
  seats?: Array<{ name: string; kind: string; connected: boolean; botTakeover: boolean; isHost: boolean }>;
  turnTimerSec?: number;
  turnRemainingMs?: number | null;
  canStart?: boolean;
  transport?: string;
}

interface Api {
  getState: () => {
    phase: string;
    activeIdx: number;
    leg: number;
    players: Array<{
      id: string; name: string; money: number; hand: string[];
      overall: Array<{ camel: string; category: string }>;
      overallCount?: number; handCount?: number;
    }>;
  };
  getHistory: () => Array<{ leg: number; text: string }>;
  getHash: () => string;
  finishNow: () => { ok: boolean; turns: number };
  onlineInfo: () => OnlineInfo;
  getAwardCard: () => string | null;
  roll: () => void;
  throwProp: (kind: string) => void;
}

const HOST: Ident = { guestId: 'e2e-host-1', guestToken: 'e2e-tok-host-1', name: 'โฮสต์', avatar: 0 };
const GUEST: Ident = { guestId: 'e2e-guest-1', guestToken: 'e2e-tok-guest-1', name: 'เกสต์', avatar: 1 };

function urlFor(ident: Ident, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  p.set('ui', 'oasis');
  p.set('transport', 'local');
  p.set('guestId', ident.guestId);
  p.set('guestToken', ident.guestToken);
  p.set('name', ident.name);
  p.set('avatar', String(ident.avatar));
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return `/?${p.toString()}`;
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

async function boot(page: Page, url: string): Promise<string[]> {
  const errors = collectErrors(page);
  await page.goto(url);
  await page.waitForFunction(() => {
    const dbg = (window as unknown as { __oasisDebug?: { info: () => { ready: boolean } } }).__oasisDebug;
    return Boolean(dbg?.info().ready);
  }, undefined, { timeout: 60_000 });
  return errors;
}

async function createRoom(host: Page, ident: Ident, timerSec?: 15 | 20): Promise<string> {
  await host.locator('[data-testid="setup-mode-online"]').click();
  await host.locator('[data-testid="nickname-input"]').fill(ident.name);
  await host.locator(`[data-testid="avatar-${ident.avatar}"]`).click();
  await host.locator('[data-testid="create-room"]').click();
  await expect(host.locator('[data-testid="online-lobby"]')).toBeVisible();
  const code = (await host.locator('[data-testid="room-code"]').innerText()).trim();
  expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
  if (timerSec) await host.locator(`[data-testid="turn-timer-${timerSec}"]`).click();
  return code;
}

async function joinRoom(guest: Page, code: string, ident: Ident, expectLobby = true): Promise<void> {
  await expect(guest.locator('[data-testid="online-entry"]')).toBeVisible();
  await expect(guest.locator('[data-testid="join-code-input"]')).toHaveValue(code);
  const nick = guest.locator('[data-testid="nickname-input"]');
  if ((await nick.inputValue()) !== ident.name) await nick.fill(ident.name);
  await guest.locator('[data-testid="join-room"]').click();
  if (expectLobby) await expect(guest.locator('[data-testid="online-lobby"]')).toBeVisible();
}

async function waitPlaying(p: Page): Promise<void> {
  await p.waitForFunction(() => {
    const api = (window as unknown as { __oasis?: Api }).__oasis;
    return api?.onlineInfo().phase === 'playing' && api.getState().phase === 'PLAYER_TURN';
  }, undefined, { timeout: 30_000 });
}

async function startOnline(host: Page, others: Page[], players: number): Promise<void> {
  await host.locator('[data-testid="start-online"]').click();
  for (const p of [host, ...others]) {
    await expect(p.locator('[data-testid="topbar"]')).toHaveAttribute('data-players', String(players));
    await expect(p.locator('[data-testid="handoff"]')).toBeHidden();
    await waitPlaying(p);
  }
}

async function hashOf(p: Page): Promise<string> {
  return p.evaluate(() => (window as unknown as { __oasis: Api }).__oasis.getHash());
}

/** Wait until `actor`'s human seat is active; nudge `other` human so the turn comes around. */
async function waitForTurn(actor: Page, other: Page, timeoutMs = 30_000): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const mine = await actor.evaluate(() => {
      const api = (window as unknown as { __oasis: Api }).__oasis;
      const st = api.getState();
      return { activeId: st.phase === 'PLAYER_TURN' ? st.players[st.activeIdx]?.id ?? null : null, me: api.onlineInfo().myPlayerId };
    });
    if (mine.activeId && mine.activeId === mine.me) return;
    if (mine.activeId) {
      const otherTurn = await other.evaluate(() => {
        const api = (window as unknown as { __oasis: Api }).__oasis;
        const st = api.getState();
        return st.phase === 'PLAYER_TURN' && st.players[st.activeIdx]?.id === api.onlineInfo().myPlayerId;
      });
      if (otherTurn) {
        await other.evaluate(() => {
          void (window as unknown as { __oasis: Api }).__oasis.roll();
        });
      }
    }
    await actor.waitForTimeout(220);
  }
  throw new Error('turn never reached the expected actor');
}

async function waitForMyTurn(page: Page, timeoutMs = 30_000): Promise<void> {
  await page.waitForFunction(() => {
    const api = (window as unknown as { __oasis: Api }).__oasis;
    const st = api.getState();
    return st.phase === 'PLAYER_TURN' && st.players[st.activeIdx]?.id === api.onlineInfo().myPlayerId;
  }, undefined, { timeout: timeoutMs });
}

// --------------------------------------------------------------------------- tests

test('1. online lobby, invite copy, synced start, host + mobile screenshots', async ({ page, context }) => {
  const errors = await boot(page, urlFor(HOST));
  const code = await createRoom(page, HOST, 20);

  const guest = await context.newPage();
  await boot(guest, urlFor(GUEST, { room: code }));
  await joinRoom(guest, code, GUEST);

  // Host lobby sees the guest seat (avatar + connected badge) and can add a bot.
  const guestSeat = page.locator('[data-testid="online-lobby"] [data-testid="lobby-seat-1"]');
  await expect(guestSeat).toContainText(GUEST.name);
  await expect(guestSeat).toContainText('เชื่อมต่อแล้ว');
  await page.locator('[data-testid="add-bot"]').click();
  await expect(page.locator('[data-testid="lobby-seat-2"]')).toContainText('บอท');
  await expect(page.locator('[data-testid="start-online"]')).toBeEnabled();

  // Invite copy copies a room deep link and shows the Thai confirmation toast.
  await page.locator('[data-testid="copy-invite"]').click();
  await expect(page.locator('.oasis-toast')).toContainText('คัดลอกลิงก์แล้ว');
  await page.screenshot({ path: path.join(SHOTS, 'oasis-v4-lobby.png') });

  // Guest lobby mirrors the same three seats.
  await expect(guest.locator('[data-testid="lobby-seat-0"]')).toContainText(HOST.name);
  await expect(guest.locator('[data-testid="lobby-seat-2"]')).toContainText('บอท');

  await startOnline(page, [guest], 3);
  await expect(page.locator('[data-testid="turn-timer"]')).toBeVisible();
  const hostInfo = await page.evaluate(() => (window as unknown as { __oasis: Api }).__oasis.onlineInfo());
  const guestInfo = await guest.evaluate(() => (window as unknown as { __oasis: Api }).__oasis.onlineInfo());
  expect(hostInfo.role).toBe('host');
  expect(guestInfo.role).toBe('guest');
  expect(hostInfo.roomCode).toBe(code);
  expect(guestInfo.roomCode).toBe(code);
  expect(hostInfo.transport).toBe('local');
  expect(hostInfo.turnTimerSec).toBe(20);

  // Identical deterministic state right after START_MATCH.
  expect(await hashOf(guest)).toBe(await hashOf(page));

  // Host screenshot with the emote sheet + throw props + live turn timer open.
  await page.locator('[data-testid="oasis-party-fab"]').click();
  await expect(page.locator('[data-testid="emote-bar"]')).toBeVisible();
  await expect(page.locator('[data-testid="turn-timer"]')).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, 'oasis-v4-online-host.png') });

  // Mobile layout: clean rail, zero horizontal/vertical page overflow.
  await page.locator('[data-testid="oasis-party-fab"]').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(() => ({
    w: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    h: document.documentElement.scrollHeight - document.documentElement.clientHeight,
  }));
  expect(overflow.w, 'horizontal overflow on 390x844').toBeLessThanOrEqual(0);
  expect(overflow.h, 'vertical overflow on 390x844').toBeLessThanOrEqual(0);
  await page.screenshot({ path: path.join(SHOTS, 'oasis-v4-mobile-online.png') });

  expect(errors).toEqual([]);
  await guest.close();
});

test('2. deterministic turn sync, guest overall bet, and no secret leak on host', async ({ page, context }) => {
  await boot(page, urlFor(HOST));
  const code = await createRoom(page, HOST);
  const guest = await context.newPage();
  await boot(guest, urlFor(GUEST, { room: code }));
  await joinRoom(guest, code, GUEST);
  await page.locator('[data-testid="add-bot"]').click();
  await startOnline(page, [guest], 3);

  const hostPlayerId = await page.evaluate(() => (window as unknown as { __oasis: Api }).__oasis.onlineInfo().myPlayerId as string);
  const guestPlayerId = await guest.evaluate(() => (window as unknown as { __oasis: Api }).__oasis.onlineInfo().myPlayerId as string);
  expect(hostPlayerId).toBeTruthy();
  expect(guestPlayerId).toBeTruthy();

  // Host rolls on their own turn (the helper nudges the guest / waits on bots).
  await waitForTurn(page, guest);
  const rolledBeforeHost = await guest.evaluate(() => {
    const st = (window as unknown as { __oasis: Api }).__oasis.getState() as unknown as { revealed?: unknown[] };
    return st.revealed?.length ?? 0;
  });
  const hostBefore = await hashOf(page);
  await page.locator('[data-testid="roll-btn"]').click();
  await page.waitForFunction((prev) => (window as unknown as { __oasis: Api }).__oasis.getHash() !== prev, hostBefore, { timeout: 20_000 });

  // Guest applies the exact same commit and advances the revealed-die counter by exactly one.
  await guest.waitForFunction((hostHash) => {
    const api = (window as unknown as { __oasis: Api }).__oasis;
    return api.getHash() === hostHash && api.getHistory().some((h) => h.text.includes('ทอยได้'));
  }, await hashOf(page), { timeout: 20_000 });
  await expect(guest.locator('[data-testid="roll-progress"]')).toContainText(`${rolledBeforeHost + 1}/5`);

  // Guest places a secret overall WINNER bet on their own turn.
  await waitForTurn(guest, page);
  await guest.locator('[data-action="set-mode"][data-mode="overall"]').click();
  const overallCard = guest.locator('[data-action="overall-bet"]').first();
  await expect(overallCard).toBeVisible();
  await expect(overallCard).toHaveAttribute('data-secret', '1');
  await overallCard.click();

  await guest.waitForFunction((id) => {
    const api = (window as unknown as { __oasis: Api }).__oasis;
    const p = api.getState().players.find((x) => x.id === id);
    return (p?.overall?.length ?? 0) === 1;
  }, guestPlayerId, { timeout: 15_000 });

  // Guest sees their own secret chip; host sees a hidden count only.
  await expect(guest.locator('.oasis-held-chip.is-overall')).toHaveCount(1);
  const secretCamel = await guest.evaluate((id) => {
    const api = (window as unknown as { __oasis: Api }).__oasis;
    return api.getState().players.find((p) => p.id === id)?.overall[0]?.camel ?? '';
  }, guestPlayerId);
  expect(secretCamel).toBeTruthy();

  // Host reaches the guest's commit through the commit log.
  await page.waitForFunction((id) => {
    const api = (window as unknown as { __oasis: Api }).__oasis;
    const p = api.getState().players.find((x) => x.id === id);
    return (p?.overallCount ?? 0) === 1;
  }, guestPlayerId, { timeout: 20_000 });

  const hostView = await page.evaluate((id) => {
    const api = (window as unknown as { __oasis: Api }).__oasis;
    const p = api.getState().players.find((x) => x.id === id);
    return { overallLen: p?.overall.length ?? -1, overallCount: p?.overallCount ?? -1 };
  }, guestPlayerId);
  expect(hostView.overallLen, 'host masked view must not contain guest overall cards').toBe(0);
  expect(hostView.overallCount).toBe(1);
  await expect(page.locator('.oasis-held-chip.is-overall')).toHaveCount(0);

  // Turn history on the host never reveals the secret camel colour.
  await page.locator('[data-testid="history-btn"]').click();
  const drawer = page.locator('[data-testid="history-drawer"]');
  await expect(drawer).toBeVisible();
  const entries = await drawer.locator('[data-testid="history-entry"]').allInnerTexts();
  const betEntries = entries.filter((t) => t.includes('แทง'));
  expect(betEntries.length, 'overall bet must be logged in history').toBeGreaterThan(0);
  const secretWord = COLOR_TH[secretCamel] ?? '';
  expect(secretWord).toBeTruthy();
  for (const entry of betEntries) {
    expect(entry, `history leaked ${secretWord}`).not.toContain(secretWord);
  }

  await guest.screenshot({ path: path.join(SHOTS, 'oasis-v4-online-guest.png') });
  await guest.close();
});

test('3. Thai emote + thrown prop sync to the guest and scene memory stays flat', async ({ page, context }) => {
  await boot(page, urlFor(HOST));
  const code = await createRoom(page, HOST);
  const guest = await context.newPage();
  await boot(guest, urlFor(GUEST, { room: code }));
  await joinRoom(guest, code, GUEST);
  await page.locator('[data-testid="add-bot"]').click();
  await startOnline(page, [guest], 3);

  // Sit on the host's turn so no bot reaction can overwrite the party bubble.
  await waitForTurn(page, guest);

  await page.locator('[data-testid="oasis-party-fab"]').click();
  await expect(page.locator('[data-testid="emote-bar"]')).toBeVisible();
  await page.locator('[data-testid="emote-lol"]').click();
  await expect(guest.locator('[data-testid="speech-bubble"]')).toBeVisible();
  await expect(guest.locator('[data-testid="speech-bubble"]')).toContainText('555');

  const mem = async (): Promise<{ geometries: number; textures: number }> =>
    guest.evaluate(() => {
      const info = (window as unknown as { __oasisDebug: { info: () => { geometries: number; textures: number } } }).__oasisDebug.info();
      return { geometries: info.geometries, textures: info.textures };
    });
  const before = await mem();

  const throwBtn = page.locator('[data-testid="throw-tomato"]');
  if (!(await throwBtn.isVisible())) {
    await page.locator('[data-testid="oasis-party-fab"]').click();
    await expect(throwBtn).toBeVisible();
  }
  await throwBtn.click();
  await guest.waitForTimeout(180);
  await guest.screenshot({ path: path.join(SHOTS, 'oasis-v4-emote-throw.png') });

  const throwCounts = await Promise.all([
    page.evaluate(() => (window as unknown as { __oasisDebug: { info: () => { throwCount: number } } }).__oasisDebug.info().throwCount),
    guest.evaluate(() => (window as unknown as { __oasisDebug: { info: () => { throwCount: number } } }).__oasisDebug.info().throwCount),
  ]);
  expect(throwCounts[0]).toBeGreaterThanOrEqual(1);
  expect(throwCounts[1]).toBeGreaterThanOrEqual(1);

  await guest.waitForTimeout(1800);
  const after = await mem();
  expect(Math.abs(after.geometries - before.geometries), `geometries ${before.geometries} -> ${after.geometries}`).toBeLessThanOrEqual(2);
  expect(Math.abs(after.textures - before.textures), `textures ${before.textures} -> ${after.textures}`).toBeLessThanOrEqual(2);
  await guest.close();
});

test('4. turn timer auto-rolls for an idle human and advances the turn', async ({ page }) => {
  await boot(page, urlFor(HOST, { turnTimerMs: '2500' }));
  await createRoom(page, HOST);
  await page.locator('[data-testid="add-bot"]').click();
  await page.locator('[data-testid="add-bot"]').click();
  await startOnline(page, [], 3);
  await waitForMyTurn(page);

  await expect(page.locator('[data-testid="turn-timer"]')).toBeVisible();
  const beforeLen = await page.evaluate(() => (window as unknown as { __oasis: Api }).__oasis.getHistory().length);
  const hostName = HOST.name;

  const toast = expect(page.locator('.oasis-toast')).toContainText('หมดเวลา', { timeout: 12_000 });
  await page.waitForFunction(({ name, prevLen }) => {
    const api = (window as unknown as { __oasis: Api }).__oasis;
    const hist = api.getHistory();
    const fresh = hist.slice(0, Math.max(0, hist.length - prevLen));
    const rolled = fresh.some((h) => h.text.includes(name) && h.text.includes('ทอยได้'));
    const st = api.getState();
    const movedOn = st.phase === 'GAME_OVER' || st.players[st.activeIdx]?.id !== api.onlineInfo().myPlayerId;
    return rolled && movedOn;
  }, { name: hostName, prevLen: beforeLen }, { timeout: 25_000 });
  await toast;
});

test('5. disconnect triggers bot takeover; reconnecting guest re-syncs to host hash', async ({ page, context }) => {
  await boot(page, urlFor(HOST, { takeoverMs: '1500', heartbeatMs: '300' }));
  const code = await createRoom(page, HOST);

  const guest = await context.newPage();
  await boot(guest, urlFor(GUEST, { room: code, heartbeatMs: '300' }));
  await joinRoom(guest, code, GUEST);
  await page.locator('[data-testid="add-bot"]').click();
  await startOnline(page, [guest], 3);

  // Wait for the guest's turn, then close the guest tab (heartbeats stop).
  await waitForTurn(guest, page);
  await guest.close();

  await page.waitForFunction((guestName) => {
    const api = (window as unknown as { __oasis: Api }).__oasis;
    const seat = api.onlineInfo().seats?.find((s) => s.name === guestName);
    return Boolean(seat && !seat.connected && seat.botTakeover);
  }, GUEST.name, { timeout: 15_000 });

  // The auto-bot plays the guest's turn so the table never stalls.
  await page.waitForFunction((guestName) => {
    const api = (window as unknown as { __oasis: Api }).__oasis;
    const st = api.getState();
    return st.phase === 'GAME_OVER' || (st.phase === 'PLAYER_TURN' && st.players[st.activeIdx]?.name !== guestName);
  }, GUEST.name, { timeout: 15_000 });

  // Reopen the guest tab with the same stored identity + deep link.
  const guest2 = await context.newPage();
  await boot(guest2, urlFor(GUEST, { room: code, heartbeatMs: '300' }));
  // Rejoining a match in progress lands straight in the game (no lobby screen).
  await joinRoom(guest2, code, GUEST, false);
  await waitPlaying(guest2);

  await page.waitForFunction((guestName) => {
    const api = (window as unknown as { __oasis: Api }).__oasis;
    const seat = api.onlineInfo().seats?.find((s) => s.name === guestName);
    return Boolean(seat && seat.connected && !seat.botTakeover);
  }, GUEST.name, { timeout: 15_000 });

  let matched = false;
  let lastHost = '';
  let lastGuest = '';
  for (let i = 0; i < 40 && !matched; i += 1) {
    [lastHost, lastGuest] = await Promise.all([hashOf(page), hashOf(guest2)]);
    matched = lastHost === lastGuest;
    if (!matched) await page.waitForTimeout(120);
  }
  expect(matched, `hash mismatch host=${lastHost} guest=${lastGuest}`).toBe(true);
  await guest2.close();
});

test('6. game over awards + shareable 1080x1920 PNG award card', async ({ page }) => {
  await boot(page, urlFor(HOST));
  await createRoom(page, HOST);
  await page.locator('[data-testid="add-bot"]').click();
  await page.locator('[data-testid="add-bot"]').click();
  await startOnline(page, [], 3);

  const fin = await page.evaluate(() => (window as unknown as { __oasis: Api }).__oasis.finishNow());
  expect(fin.ok, 'hostFinishNow must reach GAME_OVER through applyIntent').toBe(true);
  expect(fin.turns).toBeGreaterThan(5);

  const modal = page.locator('[data-testid="game-over"]');
  await expect(modal).toBeVisible();
  await expect(page.locator('[data-testid="award-row"]')).toHaveCount(3);
  const titles = await page.locator('.oasis-award-title').allInnerTexts();
  expect(titles.length).toBe(3);
  expect(new Set(titles).size).toBe(3);
  expect(titles).toContain('เจ้าแห่งโอเอซิส');
  for (const t of titles) expect(t.trim().length).toBeGreaterThan(2);

  // v6.2: compact 1-2-3 podium replaces the forced share preview card.
  await expect(page.locator('[data-testid="podium-list"]')).toBeVisible();
  await expect(page.locator('[data-testid="new-game-btn"]')).toContainText('เล่นรอบใหญ่ใหม่');
  await expect(page.locator('[data-testid="home-btn"]')).toBeVisible();
  await expect(page.locator('[data-testid="award-card-img"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="share-award-card"]')).toHaveCount(0);

  await modal.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, 'oasis-v4-award-card.png') });
});
