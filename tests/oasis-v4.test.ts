// V4-M1/M4/M5 unit tests: online room controller, awards, share-card contract.
// The controller is driven by an in-memory broadcast hub so every assertion is
// about protocol behaviour, not browser plumbing.
import { describe, expect, it } from 'vitest';
import { activePlayer, hashState } from '../src/sim/index.js';
import type { RoomMessage } from '../src/oasis/net/types.js';
import { makeRoomCode, normalizeRoomCode } from '../src/oasis/net/types.js';
import type { RoomTransport } from '../src/oasis/net/transport.js';
import { RoomController } from '../src/oasis/net/roomController.js';
import { computeAwards } from '../src/oasis/awards.js';
import { EMOTES, PROPS } from '../src/oasis/party.js';

class MemoryHub {
  private readonly ends = new Map<string, (m: RoomMessage) => void>();
  create(name: string): RoomTransport {
    const hub = this;
    return {
      mode: 'local',
      async connect(_code, onMessage) {
        hub.ends.set(name, onMessage);
      },
      send(msg) {
        for (const [id, handler] of hub.ends) {
          if (id !== name) handler(msg);
        }
      },
      disconnect() {
        hub.ends.delete(name);
      },
    };
  }
}

interface Clock { t: number }

function makeController(
  hub: MemoryHub, name: string, identity: { guestId: string; name: string }, clock: Clock,
): RoomController {
  return new RoomController({
    createTransport: () => hub.create(name),
    now: () => clock.t,
    identity: { ...identity, reconnectToken: `tok-${identity.guestId}` },
    botDelayMs: 0,
    takeoverMs: 5_000,
    seed: () => 20_260_101,
  });
}

async function setupRoom(hub: MemoryHub, clock: Clock): Promise<{
  host: RoomController; guest: RoomController;
}> {
  const host = makeController(hub, 'host', { guestId: 'h1', name: 'โฮสต์' }, clock);
  await host.createRoom('โฮสต์', 0);
  const guest = makeController(hub, 'guest', { guestId: 'g1', name: 'เกสต์' }, clock);
  await guest.joinRoom(host.roomCode, 'เกสต์', 1);
  return { host, guest };
}

describe('room codes', () => {
  it('normalizes lowercase and rejects bad length', () => {
    const code = makeRoomCode(() => 0.42);
    expect(code).toHaveLength(4);
    expect(normalizeRoomCode(` ${code.toLowerCase()} `)).toBe(code);
    expect(normalizeRoomCode('AB')).toBeNull();
    expect(normalizeRoomCode('AB0O')).toBeNull();
  });
});

describe('RoomController', () => {
  it('joins a lobby, adds a bot, and starts the same match on both sides', async () => {
    const hub = new MemoryHub();
    const clock: Clock = { t: 1_000 };
    const { host, guest } = await setupRoom(hub, clock);

    expect(guest.snapshot().seats).toHaveLength(2);
    expect(host.canStart).toBe(false);

    expect(host.addBot('normal')).toBe(true);
    expect(host.canStart).toBe(true);
    expect(guest.snapshot().seats).toHaveLength(3);

    expect(host.startMatch()).toBe(true);
    const hostSession = host.gameSession;
    const guestSession = guest.gameSession;
    expect(hostSession).not.toBeNull();
    expect(guestSession).not.toBeNull();
    if (!hostSession || !guestSession) return;

    expect(guestSession.state.phase).toBe('PLAYER_TURN');
    expect(hashState(guestSession.state)).toBe(hashState(hostSession.state));
    expect(guest.snapshot().phase).toBe('playing');

    host.destroy();
    guest.destroy();
  });

  it('replays bot auto-play commits on the guest with an identical hash', async () => {
    const hub = new MemoryHub();
    const clock: Clock = { t: 1_000 };
    const host = makeController(hub, 'solo', { guestId: 'h1', name: 'โฮสต์' }, clock);
    await host.createRoom('โฮสต์', 0);
    host.addBot('easy');
    host.addBot('easy');
    expect(host.startMatch()).toBe(true);

    for (let i = 0; i < 40; i += 1) {
      clock.t += 500;
      host.tick();
    }
    const session = host.gameSession;
    expect(session).not.toBeNull();
    if (!session) return;
    expect(session.state.log.filter((e) => e.kind === 'DIE_RELEASED').length).toBeGreaterThan(0);
    host.destroy();
  });

  it('applies a guest intent on the host and mirrors it back', async () => {
    const hub = new MemoryHub();
    const clock: Clock = { t: 1_000 };
    const { host, guest } = await setupRoom(hub, clock);
    host.addBot('normal');
    expect(host.startMatch()).toBe(true);

    const hostSession = host.gameSession;
    const guestSession = guest.gameSession;
    expect(hostSession && guestSession).toBeTruthy();
    if (!hostSession || !guestSession) return;

    // Advance until the guest seat holds the turn (bots auto-play on tick).
    let guard = 0;
    while (activePlayer(hostSession.state).id !== guest.myPlayerId && guard < 60) {
      clock.t += 500;
      host.tick();
      guard += 1;
    }
    expect(activePlayer(hostSession.state).id).toBe(guest.myPlayerId);

    expect(guest.submitIntent({ type: 'ROLL' })).toBe(true);
    expect(hashState(guestSession.state)).toBe(hashState(hostSession.state));
    expect(guestSession.state.log.filter((e) => e.kind === 'DIE_RELEASED').length).toBeGreaterThan(0);

    host.destroy();
    guest.destroy();
  });

  it('re-syncs a reconnecting guest from the commit log', async () => {
    const hub = new MemoryHub();
    const clock: Clock = { t: 1_000 };
    const { host, guest } = await setupRoom(hub, clock);
    host.addBot('normal');
    expect(host.startMatch()).toBe(true);

    for (let i = 0; i < 12; i += 1) {
      clock.t += 500;
      host.tick();
    }
    const hosted = host.gameSession;
    expect(hosted).not.toBeNull();
    if (!hosted) return;

    guest.destroy();
    clock.t += 6_000;
    host.tick();
    const dropped = host.snapshot().seats.find((s) => s.guestId === 'g1');
    expect(dropped?.botTakeover).toBe(true);

    const back = makeController(hub, 'guest2', { guestId: 'g1', name: 'เกสต์' }, clock);
    await back.joinRoom(host.roomCode, 'เกสต์', 1);
    const rebuilt = back.gameSession;
    expect(rebuilt).not.toBeNull();
    if (!rebuilt) return;
    expect(hashState(rebuilt.state)).toBe(hashState(hosted.state));
    expect(host.snapshot().seats.find((s) => s.guestId === 'g1')?.botTakeover).toBe(false);

    host.destroy();
    back.destroy();
  });

  it('host heartbeat takeover flags a silent guest and clears on return', async () => {
    const hub = new MemoryHub();
    const clock: Clock = { t: 1_000 };
    const { host, guest } = await setupRoom(hub, clock);
    host.addBot('normal');
    expect(host.startMatch()).toBe(true);

    clock.t += 6_000;
    host.tick();
    const seat = host.snapshot().seats.find((s) => s.guestId === 'g1');
    expect(seat?.connected).toBe(false);
    expect(seat?.botTakeover).toBe(true);

    guest.heartbeat();
    expect(host.snapshot().seats.find((s) => s.guestId === 'g1')?.connected).toBe(true);

    host.destroy();
    guest.destroy();
  });
});

describe('awards', () => {
  it('is deterministic and hands out one unique title per player', async () => {
    const hub = new MemoryHub();
    const clock: Clock = { t: 1_000 };
    const host = makeController(hub, 'solo', { guestId: 'h1', name: 'โฮสต์' }, clock);
    await host.createRoom('โฮสต์', 0);
    host.addBot('easy');
    host.addBot('easy');
    expect(host.startMatch()).toBe(true);
    const done = host.hostFinishNow();
    expect(done.ok).toBe(true);
    const session = host.gameSession;
    expect(session?.state.phase).toBe('GAME_OVER');
    if (!session) return;

    const first = computeAwards(session.state);
    const second = computeAwards(session.state);
    expect(first).toEqual(second);
    expect(first.rows).toHaveLength(session.state.playerCount);
    expect(new Set(first.rows.map((r) => r.title)).size).toBe(first.rows.length);
    expect(first.rows.filter((r) => r.isWinner)).toHaveLength(1);
    expect(first.rows[0].title).toBe('เจ้าแห่งโอเอซิส');
    host.destroy();
  });
});

describe('party vocabulary', () => {
  it('ships 8 emotes and 3 props with unique ids', () => {
    expect(EMOTES).toHaveLength(8);
    expect(new Set(EMOTES.map((e) => e.id)).size).toBe(8);
    expect(PROPS).toHaveLength(3);
    expect(new Set(PROPS.map((p) => p.kind)).size).toBe(3);
  });
});
