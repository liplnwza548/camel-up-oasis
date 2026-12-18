// Authoritative online room controller (V4-M1). DOM-free and app-driven:
// the app calls tick(); nothing here schedules its own timers.
//
// Host = source of truth. Every accepted intent becomes a Commit in a strictly
// increasing sequence, and guests reconstruct the exact same GameState by
// replaying those commits. Nothing here fakes rules: validation is applyIntent.
import { activePlayer, playerView } from '../../sim/index.js';
import type { CamelColor, GameEvent, Intent } from '../../sim/index.js';
import { easyPolicy, hardPolicy, normalPolicy } from '../../ai/index.js';
import type { SeatKind } from '../../ai/policy.js';
import {
  applyIntent, confirmHandoff, createSession, nextBotSeed, randomSeed,
} from '../../ui/session.js';
import type { Session } from '../../ui/session.js';
import type { RoomTransport, TransportOptions } from './transport.js';
import type {
  Commit, NetBotLevel, PropKind, RoomConfig, RoomMessage, RoomPhase, RoomSeat,
} from './types.js';
import { makeRoomCode, normalizeRoomCode } from './types.js';

export interface GuestIdentity {
  guestId: string;
  reconnectToken: string;
  name: string;
  avatarIdx: number;
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const IDENTITY_KEY = 'cu-oasis-guest-v1';
const AVATAR_COUNT = 6;

export function loadGuestIdentity(
  storage: StorageLike | null, seed: () => number = Math.random,
): GuestIdentity {
  let parsed: Partial<GuestIdentity> | null = null;
  if (storage) {
    try {
      const raw = storage.getItem(IDENTITY_KEY);
      if (raw) parsed = JSON.parse(raw) as Partial<GuestIdentity>;
    } catch {
      parsed = null;
    }
  }
  const hex = (n: number): string => Math.floor(seed() * 16 ** n).toString(16).padStart(n, '0');
  const guestId = typeof parsed?.guestId === 'string' && parsed.guestId.length >= 4
    ? parsed.guestId : `g-${hex(8)}`;
  const reconnectToken = typeof parsed?.reconnectToken === 'string' && parsed.reconnectToken.length >= 6
    ? parsed.reconnectToken : `t-${hex(12)}`;
  const rawName = typeof parsed?.name === 'string' ? parsed.name.trim().slice(0, 14) : '';
  const name = rawName.length > 0 ? rawName : 'คุณ';
  const avatarIdx = Number.isInteger(parsed?.avatarIdx)
    ? (((parsed?.avatarIdx as number) % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT
    : 0;
  return { guestId, reconnectToken, name, avatarIdx };
}

export function saveGuestIdentity(storage: StorageLike | null, id: GuestIdentity): void {
  if (!storage) return;
  try {
    storage.setItem(IDENTITY_KEY, JSON.stringify(id));
  } catch {
    // Private-mode quota: identity just won't survive a reload.
  }
}

export interface RoomControllerDeps {
  createTransport: (roomCode: string, opts?: TransportOptions) => RoomTransport;
  now?: () => number;
  storage?: StorageLike | null;
  identity?: Partial<GuestIdentity>;
  takeoverMs?: number;
  botDelayMs?: number;
  /** E2E/debug: force a short turn timer regardless of the lobby setting. */
  turnTimerOverrideMs?: number;
  seed?: () => number;
  onUpdate?: () => void;
  onCommit?: (commit: Commit, events: GameEvent[]) => void;
  onEmote?: (playerId: string, emoteId: string, text: string) => void;
  onThrow?: (fromPlayerId: string | null, target: CamelColor, prop: PropKind) => void;
  onToast?: (kind: 'info' | 'error', text: string) => void;
}

export interface RoomSnapshot {
  role: 'host' | 'guest';
  roomCode: string;
  phase: RoomPhase;
  seats: RoomSeat[];
  config: RoomConfig;
  mySeatIndex: number;
  myPlayerId: string | null;
  turnRemainingMs: number | null;
  turnTotalMs: number;
  canStart: boolean;
  lastError: string | null;
}

const DEFAULT_CONFIG: RoomConfig = { turnTimerSec: 0, maxPlayers: 5 };

export class RoomController {
  readonly identity: GuestIdentity;
  private readonly deps: RoomControllerDeps;
  private readonly now: () => number;
  private readonly takeoverMs: number;
  private readonly botDelayMs: number;

  role: 'host' | 'guest' = 'guest';
  roomCode = '';
  phase: RoomPhase = 'lobby';
  seats: RoomSeat[] = [];
  config: RoomConfig = { ...DEFAULT_CONFIG };
  mySeatIndex = -1;
  lastError: string | null = null;

  private transport: RoomTransport | null = null;
  private session: Session | null = null;
  private seed = 0;
  private seq = 0;
  private commits: Commit[] = [];
  private turnTimerMs = 0;
  private turnStartedAt = 0;
  private lastSeen = new Map<string, number>();
  private destroying = false;

  constructor(deps: RoomControllerDeps) {
    this.deps = deps;
    this.now = deps.now ?? (() => Date.now());
    this.takeoverMs = deps.takeoverMs ?? 30_000;
    this.botDelayMs = deps.botDelayMs ?? 320;
    this.identity = {
      guestId: deps.identity?.guestId ?? 'host',
      reconnectToken: deps.identity?.reconnectToken ?? 'host-token',
      name: deps.identity?.name ?? 'คุณ',
      avatarIdx: deps.identity?.avatarIdx ?? 0,
    };
  }

  // ---------------------------------------------------------------- lifecycle

  private async openTransport(code: string, onMessage: (m: RoomMessage) => void): Promise<void> {
    this.transport?.disconnect();
    const t = this.deps.createTransport(code);
    this.transport = t;
    await t.connect(code, (msg) => {
      if (this.destroying) return;
      this.handle(msg);
    });
  }

  private send(msg: RoomMessage): void {
    this.transport?.send(msg);
  }

  private notify(): void {
    this.deps.onUpdate?.();
  }

  private fail(text: string): void {
    this.lastError = text;
    this.deps.onToast?.('error', text);
    this.notify();
  }

  private info(text: string): void {
    this.deps.onToast?.('info', text);
  }

  private get hostGuestId(): string {
    return this.seats.find((s) => s.isHost)?.guestId ?? this.identity.guestId;
  }

  get myPlayerId(): string | null {
    return this.seats[this.mySeatIndex]?.playerId ?? null;
  }

  get gameSession(): Session | null {
    return this.session;
  }

  get transportMode(): 'supabase' | 'local' {
    return this.transport?.mode ?? 'local';
  }

  get canStart(): boolean {
    return this.role === 'host' && this.phase === 'lobby' && this.seats.length >= 3;
  }

  // ---------------------------------------------------------------------- host

  async createRoom(name: string, avatarIdx: number): Promise<void> {
    this.role = 'host';
    this.roomCode = makeRoomCode(this.deps.seed);
    this.phase = 'lobby';
    this.seats = [{
      seatIndex: 0,
      guestId: this.identity.guestId,
      name: name.trim().slice(0, 14) || this.identity.name,
      avatarIdx,
      kind: 'human',
      botLevel: 'normal',
      connected: true,
      botTakeover: false,
      isHost: true,
      playerId: null,
    }];
    this.mySeatIndex = 0;
    this.lastSeen.set(this.identity.guestId, this.now());
    await this.openTransport(this.roomCode, (m) => this.handle(m));
    this.broadcastState();
    this.notify();
  }

  addBot(level: NetBotLevel = 'normal'): boolean {
    if (this.role !== 'host' || this.phase !== 'lobby') return false;
    if (this.seats.length >= this.config.maxPlayers) {
      this.fail(`ห้องเต็มแล้ว (สูงสุด ${this.config.maxPlayers} คน)`);
      return false;
    }
    const idx = this.seats.length;
    this.seats.push({
      seatIndex: idx,
      guestId: null,
      name: this.uniqueName(`บอท ${idx}`),
      avatarIdx: idx % AVATAR_COUNT,
      kind: 'bot',
      botLevel: level,
      connected: true,
      botTakeover: false,
      isHost: false,
      playerId: null,
    });
    this.broadcastState();
    this.notify();
    return true;
  }

  removeBot(seatIndex: number): boolean {
    if (this.role !== 'host' || this.phase !== 'lobby') return false;
    const seat = this.seats[seatIndex];
    if (!seat || seat.kind !== 'bot' || seat.isHost) return false;
    this.seats.splice(seatIndex, 1);
    this.reindexSeats();
    this.broadcastState();
    this.notify();
    return true;
  }

  setTurnTimer(sec: 0 | 15 | 20): void {
    if (this.role !== 'host' || this.phase !== 'lobby') return;
    this.config = { ...this.config, turnTimerSec: sec };
    this.broadcastState();
    this.notify();
  }

  private uniqueName(base: string): string {
    const used = new Set(this.seats.map((s) => s.name));
    if (!used.has(base)) return base;
    for (let i = 2; i < 100; i += 1) {
      const candidate = `${base} (${i})`;
      if (!used.has(candidate)) return candidate;
    }
    return `${base} ${this.seats.length + 1}`;
  }

  private reindexSeats(): void {
    this.seats.forEach((s, i) => { s.seatIndex = i; });
    const mine = this.seats.findIndex((s) => s.guestId === this.identity.guestId);
    this.mySeatIndex = mine;
  }

  startMatch(): boolean {
    if (this.role !== 'host') return false;
    if (this.phase !== 'lobby') return false;
    if (this.seats.length < 3) {
      this.fail('ต้องมีผู้เล่น 3–5 คน (ชวนเพื่อนหรือเพิ่มบอท)');
      return false;
    }
    const seed = this.deps.seed ? this.deps.seed() : randomSeed();
    const names = this.seats.map((s) => s.name);
    const kinds: SeatKind[] = this.seats.map((s) => (s.kind === 'bot' ? s.botLevel : 'human'));
    const session = createSession(names.length, names, seed, kinds);
    this.session = session;
    this.seed = seed;
    this.seq = 0;
    this.commits = [];
    for (const seat of this.seats) {
      seat.playerId = session.seats.find((x) => x.name === seat.name)?.playerId ?? null;
      seat.botTakeover = false;
      if (seat.guestId) {
        // Everyone in the lobby is live by definition; staleness starts now.
        seat.connected = true;
        this.lastSeen.set(seat.guestId, this.now());
      }
    }
    confirmHandoff(session);
    this.phase = 'playing';
    this.turnTimerMs = this.effectiveTimerMs();
    this.turnStartedAt = this.now();
    this.send({
      type: 'START_MATCH',
      seed,
      seats: this.cloneSeats(),
      config: { ...this.config },
      turnTimerMs: this.turnTimerMs,
    });
    this.notify();
    return true;
  }

  private effectiveTimerMs(): number {
    if (this.deps.turnTimerOverrideMs !== undefined) return this.deps.turnTimerOverrideMs;
    return this.config.turnTimerSec * 1000;
  }

  private cloneSeats(): RoomSeat[] {
    return this.seats.map((s) => ({ ...s }));
  }

  private broadcastState(): void {
    if (this.role !== 'host') return;
    this.send({
      type: 'ROOM_STATE',
      roomCode: this.roomCode,
      hostGuestId: this.identity.guestId,
      phase: this.phase,
      seats: this.cloneSeats(),
      config: { ...this.config },
    });
  }

  // --------------------------------------------------------------------- guest

  async joinRoom(rawCode: string, name: string, avatarIdx: number): Promise<boolean> {
    const code = normalizeRoomCode(rawCode);
    if (!code) {
      this.fail('รหัสห้องต้องเป็น 4 ตัวอักษร/ตัวเลข');
      return false;
    }
    this.role = 'guest';
    this.roomCode = code;
    this.phase = 'lobby';
    this.seats = [];
    this.mySeatIndex = -1;
    this.identity.name = name.trim().slice(0, 14) || this.identity.name;
    this.identity.avatarIdx = avatarIdx;
    await this.openTransport(code, (m) => this.handle(m));
    this.send({
      type: 'JOIN_REQ',
      guestId: this.identity.guestId,
      reconnectToken: this.identity.reconnectToken,
      name: this.identity.name,
      avatarIdx: this.identity.avatarIdx,
    });
    this.notify();
    return true;
  }

  heartbeat(): void {
    if (this.role !== 'guest') return;
    this.send({ type: 'HEARTBEAT', guestId: this.identity.guestId });
  }

  // -------------------------------------------------------------------- intents

  /** Submit the viewer's intent (host applies locally, guest asks the host). */
  submitIntent(intent: Intent): boolean {
    if (this.phase !== 'playing') return false;
    const myId = this.myPlayerId;
    if (!myId) return false;
    if (this.role === 'host') return this.hostApply(myId, intent, false);
    this.send({ type: 'INTENT_REQ', guestId: this.identity.guestId, intent });
    return true;
  }

  sendEmote(emoteId: string, text: string): void {
    const seatIndex = this.mySeatIndex;
    if (seatIndex < 0) return;
    const playerId = this.seats[seatIndex]?.playerId ?? null;
    this.send({ type: 'EMOTE', seatIndex, emoteId, text });
    this.deps.onEmote?.(playerId ?? '', emoteId, text);
  }

  throwProp(propKind: PropKind, targetCamel: CamelColor): void {
    const fromSeat = this.mySeatIndex;
    if (fromSeat < 0) return;
    const playerId = this.seats[fromSeat]?.playerId ?? null;
    this.send({ type: 'THROW_PROP', fromSeat, targetCamel, propKind });
    this.deps.onThrow?.(playerId, targetCamel, propKind);
  }

  /** E2E helper: roll the race out to GAME_OVER through the normal pipeline. */
  hostFinishNow(): { ok: boolean; turns: number } {
    if (this.role !== 'host' || !this.session) return { ok: false, turns: 0 };
    let turns = 0;
    while (this.session.state.phase === 'PLAYER_TURN' && turns < 800) {
      const actorId = activePlayer(this.session.state).id;
      if (!this.hostApply(actorId, { type: 'ROLL' }, true)) break;
      turns += 1;
    }
    const ok = this.session.state.phase === 'GAME_OVER';
    this.broadcastState();
    this.notify();
    return { ok, turns };
  }

  // ------------------------------------------------------------------ host core

  private hostApply(actorId: string, intent: Intent, isAuto: boolean): boolean {
    const s = this.session;
    if (!s) return false;
    if (s.state.phase !== 'PLAYER_TURN') return false;
    if (activePlayer(s.state).id !== actorId) return false;
    const res = applyIntent(s, intent);
    if (!res.ok) return false;
    confirmHandoff(s);
    const commit: Commit = { seq: this.seq + 1, actorId, intent, isAuto };
    this.seq = commit.seq;
    this.commits.push(commit);
    this.turnStartedAt = this.now();
    this.send({
      type: 'INTENT_COMMIT',
      seq: commit.seq,
      actorId,
      intent,
      isAuto,
      turnTimerMs: this.turnTimerMs,
    });
    this.deps.onCommit?.(commit, res.events);
    this.notify();
    return true;
  }

  private guestApplyCommit(msg: Extract<RoomMessage, { type: 'INTENT_COMMIT' }>): void {
    const s = this.session;
    if (!s) {
      this.requestResync();
      return;
    }
    if (msg.seq <= this.seq) return;
    if (msg.seq !== this.seq + 1) {
      this.requestResync();
      return;
    }
    const commit: Commit = {
      seq: msg.seq, actorId: msg.actorId, intent: msg.intent, isAuto: msg.isAuto,
    };
    let events: GameEvent[] = [];
    if (s.state.phase === 'PLAYER_TURN' && activePlayer(s.state).id === msg.actorId) {
      const res = applyIntent(s, msg.intent);
      if (!res.ok) {
        this.requestResync();
        return;
      }
      confirmHandoff(s);
      events = res.events;
    } else if (s.state.phase === 'PLAYER_TURN') {
      this.requestResync();
      return;
    }
    this.seq = msg.seq;
    this.commits.push(commit);
    this.turnTimerMs = msg.turnTimerMs;
    this.turnStartedAt = this.now();
    this.deps.onCommit?.(commit, events);
    this.notify();
  }

  private requestResync(): void {
    this.send({ type: 'RESYNC_REQ', guestId: this.identity.guestId });
  }

  // --------------------------------------------------------------------- tick

  tick(): void {
    if (this.role !== 'host') return;
    const s = this.session;
    if (!s || this.phase !== 'playing') return;
    if (s.state.phase !== 'PLAYER_TURN') return;
    const t = this.now();
    let rosterChanged = false;
    for (const seat of this.seats) {
      if (!seat.guestId || seat.guestId === this.identity.guestId) continue;
      const seen = this.lastSeen.get(seat.guestId);
      if (seat.connected && seen !== undefined && t - seen > this.takeoverMs) {
        seat.connected = false;
        if (seat.kind === 'human') seat.botTakeover = true;
        rosterChanged = true;
      }
    }
    if (rosterChanged) {
      this.broadcastState();
      this.notify();
    }

    const activeId = activePlayer(s.state).id;
    const seat = this.seats.find((x) => x.playerId === activeId) ?? null;
    if (!seat) return;
    const elapsed = t - this.turnStartedAt;
    const autoSeat = seat.kind === 'bot' || seat.botTakeover;
    if (autoSeat) {
      if (elapsed < this.botDelayMs) return;
      this.autoAct(activeId, seat, seat.kind === 'bot' ? 'bot' : 'takeover');
      return;
    }
    if (this.turnTimerMs > 0 && elapsed >= this.turnTimerMs) {
      this.autoAct(activeId, seat, 'timeout');
    }
  }

  private autoAct(actorId: string, seat: RoomSeat | null, reason: 'bot' | 'takeover' | 'timeout'): void {
    const s = this.session;
    if (!s) return;
    if (reason === 'timeout') this.info(`หมดเวลา! บังคับทอยเต๋าให้ ${seat?.name ?? 'ผู้เล่น'}`);
    else if (reason === 'takeover') this.info(`บอทช่วยเดินให้ ${seat?.name ?? 'ผู้เล่น'}`);
    let intent: Intent | null = null;
    if (reason === 'timeout') {
      intent = { type: 'ROLL' };
    } else {
      const level = seat?.botLevel ?? 'normal';
      const policy = level === 'easy' ? easyPolicy : level === 'hard' ? hardPolicy : normalPolicy;
      intent = policy.decide(playerView(s.state, actorId), {
        playerId: actorId, seed: nextBotSeed(s), deadlineMs: 40,
      });
    }
    if (!intent) return;
    if (this.hostApply(actorId, intent, true)) return;
    if (intent.type !== 'ROLL') this.hostApply(actorId, { type: 'ROLL' }, true);
  }

  // ------------------------------------------------------------------ messages

  private handle(msg: RoomMessage): void {
    if (this.role === 'guest' && this.seats.length > 0) {
      const hostId = this.seats.find((s) => s.isHost)?.guestId;
      if (hostId) this.lastSeen.set(hostId, this.now());
    }
    switch (msg.type) {
      case 'JOIN_REQ': this.hostAcceptJoin(msg); return;
      case 'JOIN_ACK': this.guestAcceptJoin(msg); return;
      case 'JOIN_REJECT':
        this.fail(msg.code === 'ROOM_FULL' ? 'ห้องเต็มแล้ว' : 'เข้าร่วมไม่สำเร็จ');
        return;
      case 'ROOM_STATE': this.guestApplyRoomState(msg); return;
      case 'START_MATCH': this.guestApplyStart(msg); return;
      case 'INTENT_REQ': this.hostAcceptIntent(msg); return;
      case 'INTENT_COMMIT': if (this.role === 'guest') this.guestApplyCommit(msg); return;
      case 'SYNC_SNAPSHOT': if (this.role === 'guest') this.guestApplySnapshot(msg); return;
      case 'HEARTBEAT': this.hostSeen(msg.guestId); return;
      case 'RESYNC_REQ': this.hostSendSnapshot(msg.guestId); return;
      case 'EMOTE': {
        const playerId = this.seats[msg.seatIndex]?.playerId ?? null;
        this.deps.onEmote?.(playerId ?? '', msg.emoteId, msg.text);
        return;
      }
      case 'THROW_PROP': {
        const playerId = this.seats[msg.fromSeat]?.playerId ?? null;
        this.deps.onThrow?.(playerId, msg.targetCamel, msg.propKind);
        return;
      }
      case 'LEAVE': this.hostAcceptLeave(msg.guestId); return;
      default: return;
    }
  }

  private hostAcceptJoin(msg: Extract<RoomMessage, { type: 'JOIN_REQ' }>): void {
    if (this.role !== 'host') return;
    const existing = this.seats.findIndex((s) => s.guestId === msg.guestId);
    if (existing >= 0) {
      const seat = this.seats[existing];
      seat.connected = true;
      seat.botTakeover = false;
      this.lastSeen.set(msg.guestId, this.now());
      this.send({ type: 'JOIN_ACK', guestId: msg.guestId, seatIndex: existing, roomCode: this.roomCode });
      this.broadcastState();
      if (this.phase === 'playing') this.hostSendSnapshot(msg.guestId);
      return;
    }
    if (this.phase !== 'lobby') {
      this.send({ type: 'JOIN_REJECT', guestId: msg.guestId, code: 'LOBBY_CLOSED' });
      return;
    }
    if (this.seats.length >= this.config.maxPlayers) {
      this.send({ type: 'JOIN_REJECT', guestId: msg.guestId, code: 'ROOM_FULL' });
      return;
    }
    const seatIndex = this.seats.length;
    this.seats.push({
      seatIndex,
      guestId: msg.guestId,
      name: this.uniqueName(msg.name || `ผู้เล่น ${seatIndex + 1}`),
      avatarIdx: msg.avatarIdx % AVATAR_COUNT,
      kind: 'human',
      botLevel: 'normal',
      connected: true,
      botTakeover: false,
      isHost: false,
      playerId: null,
    });
    this.lastSeen.set(msg.guestId, this.now());
    this.send({ type: 'JOIN_ACK', guestId: msg.guestId, seatIndex, roomCode: this.roomCode });
    this.broadcastState();
    this.info(`${msg.name || 'ผู้เล่น'} เข้าห้องแล้ว`);
    this.notify();
  }

  private hostSeen(guestId: string): void {
    if (this.role !== 'host') return;
    const seat = this.seats.find((s) => s.guestId === guestId);
    this.lastSeen.set(guestId, this.now());
    if (seat && (!seat.connected || seat.botTakeover)) {
      seat.connected = true;
      seat.botTakeover = false;
      this.broadcastState();
      if (this.phase === 'playing') this.hostSendSnapshot(guestId);
      this.notify();
    }
  }

  private hostAcceptLeave(guestId: string): void {
    if (this.role !== 'host') return;
    if (this.phase !== 'lobby') {
      const seat = this.seats.find((s) => s.guestId === guestId);
      if (seat) {
        seat.connected = false;
        if (seat.kind === 'human') seat.botTakeover = true;
        this.broadcastState();
        this.notify();
      }
      return;
    }
    const idx = this.seats.findIndex((s) => s.guestId === guestId);
    if (idx < 0) return;
    this.seats.splice(idx, 1);
    this.reindexSeats();
    this.broadcastState();
    this.notify();
  }

  private hostAcceptIntent(msg: Extract<RoomMessage, { type: 'INTENT_REQ' }>): void {
    if (this.role !== 'host' || this.phase !== 'playing' || !this.session) return;
    const seat = this.seats.find((s) => s.guestId === msg.guestId);
    if (!seat || !seat.playerId) return;
    if (activePlayer(this.session.state).id !== seat.playerId) return;
    this.lastSeen.set(msg.guestId, this.now());
    this.hostApply(seat.playerId, msg.intent, false);
  }

  private hostSendSnapshot(guestId: string): void {
    if (this.role !== 'host' || !this.session) return;
    this.send({
      type: 'SYNC_SNAPSHOT',
      guestId,
      seed: this.seed,
      seats: this.cloneSeats(),
      config: { ...this.config },
      commits: this.commits.slice(),
      turnTimerMs: this.turnTimerMs,
    });
  }

  private guestAcceptJoin(msg: Extract<RoomMessage, { type: 'JOIN_ACK' }>): void {
    if (this.role !== 'guest') return;
    this.roomCode = msg.roomCode || this.roomCode;
    this.mySeatIndex = msg.seatIndex;
    this.notify();
  }

  private guestApplyRoomState(msg: Extract<RoomMessage, { type: 'ROOM_STATE' }>): void {
    if (this.role !== 'guest') return;
    if (msg.roomCode && msg.roomCode !== this.roomCode) return;
    this.seats = msg.seats.map((s) => ({ ...s }));
    this.config = { ...msg.config };
    this.phase = msg.phase;
    this.seats.forEach((s) => { s.isHost = s.guestId === msg.hostGuestId; });
    const mine = this.seats.findIndex((s) => s.guestId === this.identity.guestId);
    if (mine >= 0) this.mySeatIndex = mine;
    this.notify();
  }

  private guestApplyStart(msg: Extract<RoomMessage, { type: 'START_MATCH' }>): void {
    if (this.role !== 'guest') return;
    this.rebuild(msg.seed, msg.seats, [], msg.turnTimerMs);
    this.config = { ...msg.config };
    this.notify();
  }

  private guestApplySnapshot(msg: Extract<RoomMessage, { type: 'SYNC_SNAPSHOT' }>): void {
    if (this.role !== 'guest') return;
    if (msg.guestId && msg.guestId !== this.identity.guestId) return;
    this.rebuild(msg.seed, msg.seats, msg.commits, msg.turnTimerMs);
    this.config = { ...msg.config };
    this.notify();
  }

  private rebuild(
    seed: number, seats: RoomSeat[], commits: Commit[], turnTimerMs: number,
  ): void {
    const names = seats.map((s) => s.name);
    const kinds: SeatKind[] = seats.map((s) => (s.kind === 'bot' ? s.botLevel : 'human'));
    const session = createSession(names.length, names, seed, kinds);
    for (const seat of seats) {
      seat.playerId = session.seats.find((x) => x.name === seat.name)?.playerId ?? null;
    }
    session.handoffFor = null;
    const ordered = commits.slice().sort((a, b) => a.seq - b.seq);
    for (const c of ordered) {
      if (session.state.phase !== 'PLAYER_TURN') break;
      if (activePlayer(session.state).id !== c.actorId) continue;
      applyIntent(session, c.intent);
      confirmHandoff(session);
    }
    this.session = session;
    this.seats = seats.map((s) => ({ ...s }));
    this.seed = seed;
    this.commits = ordered;
    this.seq = ordered.reduce((m, c) => Math.max(m, c.seq), 0);
    this.turnTimerMs = turnTimerMs;
    this.turnStartedAt = this.now();
    this.phase = 'playing';
    const mine = this.seats.findIndex((s) => s.guestId === this.identity.guestId);
    if (mine >= 0) this.mySeatIndex = mine;
  }

  // ------------------------------------------------------------------ snapshots

  turnRemaining(): { remainingMs: number; totalMs: number } | null {
    if (this.phase !== 'playing' || this.turnTimerMs <= 0) return null;
    const elapsed = this.now() - this.turnStartedAt;
    return { remainingMs: Math.max(0, this.turnTimerMs - elapsed), totalMs: this.turnTimerMs };
  }

  snapshot(): RoomSnapshot {
    const rem = this.turnRemaining();
    return {
      role: this.role,
      roomCode: this.roomCode,
      phase: this.phase,
      seats: this.cloneSeats(),
      config: { ...this.config },
      mySeatIndex: this.mySeatIndex,
      myPlayerId: this.myPlayerId,
      turnRemainingMs: rem ? rem.remainingMs : null,
      turnTotalMs: rem ? rem.totalMs : 0,
      canStart: this.canStart,
      lastError: this.lastError,
    };
  }

  destroy(): void {
    this.destroying = true;
    if (this.role === 'guest') {
      this.send({ type: 'LEAVE', guestId: this.identity.guestId });
    }
    this.transport?.disconnect();
    this.transport = null;
    this.session = null;
  }
}
