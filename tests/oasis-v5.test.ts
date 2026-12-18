// Oasis 3D v5 regression tests:
// 1. Solo soft-lock prevention (80 games: 20 seeds x 4 human seat positions) + Pass-and-Play handoff preservation.
// 2. Haptics user-gesture guard (OasisHaptics).
// 3. Oasis v5 WebP asset pack integrity & card/avatar HTML helpers.
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalPolicy } from '../src/ai/index.js';
import type { SeatKind } from '../src/ai/policy.js';
import {
  AVATAR_ART_URLS,
  CAMEL_ART_URLS,
  HOWTO_ART_URLS,
  createAvatarArtHtml,
  createCamelCardArtHtml,
} from '../src/oasis/cards.js';
import { OasisHaptics } from '../src/oasis/haptics.js';
import { clearHandoffIfSolo } from '../src/oasis/oasisApp.js';
import { activePlayer, playerView } from '../src/sim/index.js';
import {
  applyIntent,
  createSession,
  nextBotSeed,
  passDevice,
  seatKind,
} from '../src/ui/session.js';

describe('Oasis v5 Solo soft-lock regression', () => {
  it('completes 80 Solo games (20 seeds x 4 human seat positions) with handoffFor always null', () => {
    const names = ['คุณ', 'บอท 1', 'บอท 2', 'บอท 3'];
    let gamesCompleted = 0;

    for (let seed = 641911; seed <= 641930; seed += 1) {
      for (let humanSeatIdx = 0; humanSeatIdx < 4; humanSeatIdx += 1) {
        const kinds: SeatKind[] = ['normal', 'normal', 'normal', 'normal'];
        kinds[humanSeatIdx] = 'human';

        const session = createSession(4, names, seed, kinds);
        clearHandoffIfSolo(session);
        expect(session.handoffFor).toBeNull();

        // Inject passDevice at game start and verify clearHandoffIfSolo immediately clears it.
        passDevice(session);
        expect(clearHandoffIfSolo(session)).toBe(true);
        expect(session.handoffFor).toBeNull();

        let steps = 0;
        let injectedMidGame = false;
        while (session.state.phase !== 'GAME_OVER' && steps < 400) {
          const current = activePlayer(session.state);
          const kind = seatKind(session, current.id);

          if (!injectedMidGame && kind === 'human') {
            passDevice(session);
            expect(clearHandoffIfSolo(session)).toBe(true);
            expect(session.handoffFor).toBeNull();
            injectedMidGame = true;
          }

          const view = playerView(session.state, current.id);
          const intent = normalPolicy.decide(view, {
            playerId: current.id,
            seed: nextBotSeed(session),
            deadlineMs: 0,
          });
          const res = applyIntent(session, intent);
          expect(res.ok).toBe(true);

          clearHandoffIfSolo(session);
          expect(session.handoffFor).toBeNull();
          steps += 1;
        }

        expect(session.state.phase).toBe('GAME_OVER');
        expect(session.handoffFor).toBeNull();
        gamesCompleted += 1;
      }
    }

    expect(gamesCompleted).toBe(80);
  });

  it('preserves session.handoffFor in Pass-and-Play (2 humans + 2 bots)', () => {
    const names = ['ผู้เล่น 1', 'ผู้เล่น 2', 'บอท 1', 'บอท 2'];
    const kinds: SeatKind[] = ['human', 'human', 'normal', 'normal'];
    const session = createSession(4, names, 641911, kinds);

    // At game start, handoffFor is set for the starter and must NOT be cleared.
    const initialHandoff = session.handoffFor;
    expect(initialHandoff).not.toBeNull();
    expect(clearHandoffIfSolo(session)).toBe(false);
    expect(session.handoffFor).toBe(initialHandoff);

    // Play turns until we observe at least two distinct human seats receiving handoff.
    const seenHumanHandoffs = new Set<string>();
    let steps = 0;
    while (session.state.phase !== 'GAME_OVER' && steps < 60 && seenHumanHandoffs.size < 2) {
      const current = activePlayer(session.state);
      const view = playerView(session.state, current.id);
      const intent = normalPolicy.decide(view, {
        playerId: current.id,
        seed: nextBotSeed(session),
        deadlineMs: 0,
      });
      const res = applyIntent(session, intent);
      expect(res.ok).toBe(true);

      if (session.state.phase === 'PLAYER_TURN') {
        const next = activePlayer(session.state);
        const expectedHandoff = next.id;
        expect(session.handoffFor).toBe(expectedHandoff);
        expect(clearHandoffIfSolo(session)).toBe(false);
        expect(session.handoffFor).toBe(expectedHandoff);

        if (seatKind(session, next.id) === 'human') {
          seenHumanHandoffs.add(next.id);
        }
      }
      steps += 1;
    }

    expect(seenHumanHandoffs.size).toBe(2);
  });
});

describe('OasisHaptics gesture guard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('blocks navigator.vibrate before user activation and allows it once active', () => {
    const vibrate = vi.fn(() => true);
    const userActivation = { hasBeenActive: false };
    vi.stubGlobal('navigator', { vibrate, userActivation });

    const haptics = new OasisHaptics(true);

    // Before user gesture/activation, pulse must not invoke navigator.vibrate.
    haptics.pulse('tap');
    expect(vibrate).not.toHaveBeenCalled();

    // Once userActivation.hasBeenActive becomes true, pulse invokes navigator.vibrate.
    userActivation.hasBeenActive = true;
    haptics.pulse('tap');
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(12);
  });

  it('unlocks via window gesture event when userActivation is unavailable', () => {
    const vibrate = vi.fn(() => true);
    const listeners = new Map<string, Set<() => void>>();
    const mockWindow = {
      addEventListener: vi.fn((evt: string, fn: () => void) => {
        const set = listeners.get(evt) ?? new Set<() => void>();
        set.add(fn);
        listeners.set(evt, set);
      }),
      removeEventListener: vi.fn((evt: string, fn: () => void) => {
        listeners.get(evt)?.delete(fn);
      }),
    };

    vi.stubGlobal('navigator', { vibrate });
    vi.stubGlobal('window', mockWindow);

    const haptics = new OasisHaptics(true);
    haptics.pulse('tap');
    expect(vibrate).not.toHaveBeenCalled();

    // Simulate a user pointerdown gesture.
    for (const fn of listeners.get('pointerdown') ?? []) fn();

    haptics.pulse('tap');
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(12);
  });
});

describe('Oasis v5 WebP asset pack & card helpers', () => {
  it('resolves all CAMEL_ART_URLS, AVATAR_ART_URLS, and HOWTO_ART_URLS to valid WebP files within size budget', () => {
    const allUrls = [
      ...Object.values(CAMEL_ART_URLS),
      ...AVATAR_ART_URLS,
      ...HOWTO_ART_URLS,
    ];

    expect(allUrls).toHaveLength(15);
    const publicDir = resolve(process.cwd(), 'public');
    let totalBytes = 0;

    for (const url of allUrls) {
      expect(url.startsWith('./oasis_v5/')).toBe(true);
      expect(url.endsWith('.webp')).toBe(true);

      const filePath = resolve(publicDir, url.slice(2));
      expect(existsSync(filePath), `Missing WebP asset: ${filePath}`).toBe(true);

      const size = statSync(filePath).size;
      expect(size, `${url} should be > 1 KB`).toBeGreaterThan(1024);
      expect(size, `${url} should be < 40 KB`).toBeLessThan(40 * 1024);
      totalBytes += size;
    }

    expect(totalBytes).toBeLessThan(1_000_000);
  });

  it('renders avatar art HTML with modulo wrap and valid WebP paths', () => {
    const html0 = createAvatarArtHtml(0, 'คุณ');
    expect(html0).toContain('<img');
    expect(html0).toContain('class="oasis-avatar-img"');
    expect(html0).toContain('src="./oasis_v5/avatar-0.webp"');
    expect(html0).toContain('alt="คุณ"');

    const html7 = createAvatarArtHtml(7);
    expect(html7).toContain('<img');
    expect(html7).toContain('class="oasis-avatar-img"');
    expect(html7).toContain('src="./oasis_v5/avatar-1.webp"');
    const srcMatch = html7.match(/src="(\.\/oasis_v5\/avatar-\d+\.webp)"/);
    expect(srcMatch).not.toBeNull();
    expect(AVATAR_ART_URLS).toContain(srcMatch?.[1]);
  });

  it('renders camel card art HTML with value, remaining count, and exhausted state', () => {
    const activeHtml = createCamelCardArtHtml({
      color: 'RED',
      valueLabel: '5',
      remaining: 3,
    });
    expect(activeHtml).toContain('oasis-v5-card');
    expect(activeHtml).toContain('./oasis_v5/camel-red.webp');
    expect(activeHtml).toContain('>5<');
    expect(activeHtml).toContain('×3');
    expect(activeHtml).not.toContain('is-exhausted');

    const exhaustedHtml = createCamelCardArtHtml({
      color: 'RED',
      valueLabel: '5',
      remaining: 0,
      exhausted: true,
    });
    expect(exhaustedHtml).toContain('oasis-v5-card');
    expect(exhaustedHtml).toContain('is-exhausted');
  });
});
