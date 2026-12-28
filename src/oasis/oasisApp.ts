import { easyPolicy, hardPolicy, normalPolicy } from '../ai/index.js';
import type { SeatKind } from '../ai/policy.js';
import { activePlayer, hashState, legalTileSpaces, playerView, rankRacing } from '../sim/index.js';
import type { CamelColor, GameEvent, GameState, Intent, RacingColor, Side } from '../sim/index.js';
import { applyIntent, confirmHandoff, createSession, nextBotSeed, randomSeed, seatKind } from '../ui/session.js';
import type { Session } from '../ui/session.js';
import { OasisAudio } from './audio.js';
import { computeAwards } from './awards.js';
import type { AwardRow } from './awards.js';
import { computeTileThreatSpaces, getPlayerPublicAssets, inspectCamel, inspectSpace } from './boardInspector.js';
import type { CameraPreset } from './cameraRig.js';
import { CUTIN_ART_KINDS, cutInArtStatus, isCutInArtDecoded, preloadCutInArt } from './cutinPreload.js';
import type { CutInArtKind } from './cutinPreload.js';
import { OASIS_GLB_BASE64 } from './glbAssets.js';
import { OasisHaptics } from './haptics.js';
import { OasisHud } from './hud.js';
import type {
  BoardInspectorData, CutInData, DieCalloutData, HistoryEntry, LegBannerData, OnlineSeatView, OnlineViewModel,
  PlayMode, RevealOverlayState, SeatMode, StartGameConfig,
} from './hud.js';
export type { CutInData } from './hud.js';
import { RoomController, loadGuestIdentity, saveGuestIdentity } from './net/roomController.js';
import type { GuestIdentity } from './net/roomController.js';
import { createTransport } from './net/transport.js';
import { normalizeRoomCode } from './net/types.js';
import type { Commit, PropKind } from './net/types.js';
import { OasisScene } from './oasisScene.js';
import { buildOverallRevealPlan } from './overallReveal.js';

const THAI_COLOR: Record<CamelColor, string> = {
  RED: 'แดง', YELLOW: 'เหลือง', GREEN: 'เขียว', BLUE: 'ฟ้า', PURPLE: 'ม่วง', BLACK: 'ดำ', WHITE: 'ขาว',
};

const SOLO_PROP_BANTER: Record<PropKind, readonly string[]> = {
  tomato: ['เห้ย! ปามาโดนอูฐข้า!', 'อย่ารังแกอูฐนะ!', 'เลอะหมดแล้ว!'],
  coin: ['รับสินบนเหรอ?!', 'โยนมาทางนี้ด้วย!', 'สายเปย์มาเอง!'],
  fire: ['ไฟลุกแล้ววว!', 'ร้อนแรงเกินต้าน!', 'อูฐซิ่งติดเทอร์โบ!'],
};

const CAMERA_PRESET_CYCLE: readonly CameraPreset[] = ['overview', 'topdown', 'cinematic'];

/**
 * Local Solo / all-bot games (<= 1 human seat) must never enter a pass-the-device
 * handoff state: the HUD hides the handoff modal when `humanCount <= 1`, so any
 * non-null `handoffFor` disables every action button with no way to dismiss it.
 * Pass-and-Play (>= 2 human seats) is left untouched.
 */
export function clearHandoffIfSolo(session: Session): boolean {
  if (!session.handoffFor) return false;
  const humans = session.seats.filter((s) => s.kind === 'human').length;
  if (humans <= 1) {
    confirmHandoff(session);
    return true;
  }
  return false;
}

export class OasisApp {
  private readonly audio = new OasisAudio();
  private readonly haptics = new OasisHaptics(this.audio.preferences.haptics);
  private readonly scene: OasisScene;
  private readonly hud: OasisHud;
  private readonly urlParams: URLSearchParams;
  private session: Session;
  private busy = false;
  private speed: 1 | 2 = 1;
  private tileSide: Side | null = null;
  private toast: string | null = null;
  private toastTimer: number | null = null;
  private legBanner: LegBannerData | null = null;
  private cutIn: CutInData | null = null;
  private cutInTimer: number | null = null;
  private botTimer: number | null = null;
  private started = false;

  private speechBubbles: Record<number, string> = {};
  private bubbleTimers: Record<number, number> = {};
  private dieCallout: DieCalloutData | null = null;
  private dieCalloutTimer: number | null = null;
  private showBeginnerTip = true;
  private shakeSeq = 0;
  private history: HistoryEntry[] = [];

  // v7 UX, Camera, Quick Rematch & Grand Finale Reveal
  private lastStartConfig: StartGameConfig | null = null;
  private cameraState: { preset: CameraPreset; autoFollow: boolean } = { preset: 'overview', autoFollow: true };
  private inspectorTarget: { kind: 'camel'; color: CamelColor } | { kind: 'space'; space: number } | null = null;
  private revealState: RevealOverlayState | null = null;
  private revealTimer: number | null = null;
  private banterTimer: number | null = null;
  private banterSeq = 0;

  // Online party (V4). `controller` is null for solo / pass-and-play.
  private playMode: PlayMode = 'local';
  private controller: RoomController | null = null;
  private tickTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private commitQueue: Array<{ events: GameEvent[]; state: GameState; actorIdx: number }> = [];
  private draining = false;
  private fastForward = false;
  private currentActorIdx: number | null = null;
  private awards: AwardRow[] | null = null;
  private awardsAnnounced = false;

  constructor(root: HTMLElement) {
    root.innerHTML = '';
    this.urlParams = new URLSearchParams(window.location.search);
    const canvasHost = document.createElement('div');
    canvasHost.className = 'oasis-canvas-layer';
    const hudHost = document.createElement('div');
    root.append(canvasHost, hudHost);

    this.session = createSession(4, ['คุณ', 'บอท 1', 'บอท 2', 'บอท 3'], 641911, ['human', 'normal', 'normal', 'normal']);
    this.confirmHandoffIfSolo();

    this.scene = new OasisScene(canvasHost, {
      glbBase64: OASIS_GLB_BASE64,
      audio: this.audio,
      onPyramidTap: () => {
        if (!this.started || this.busy || this.legBanner || this.session.handoffFor) return;
        const p = activePlayer(this.session.state);
        if (seatKind(this.session, p.id) !== 'human') return;
        this.tileSide = null;
        this.inspectorTarget = null;
        void this.submitIntent({ type: 'ROLL' });
      },
      onSpaceTap: (space) => {
        if (!this.started) return;
        if (this.tileSide) {
          if (this.busy || this.legBanner || this.session.handoffFor) return;
          const p = activePlayer(this.session.state);
          if (seatKind(this.session, p.id) !== 'human') return;
          const type = p.tile.location.kind === 'hand' ? 'PLACE_TILE' : 'MOVE_TILE';
          const side = this.tileSide;
          this.tileSide = null;
          this.inspectorTarget = null;
          void this.submitIntent({ type, position: space, side });
          return;
        }
        if (this.session.handoffFor || this.session.state.phase === 'GAME_OVER') return;
        this.inspectorTarget = { kind: 'space', space };
        this.audio.playUiClick();
        this.renderHud();
      },
      onSpaceInspect: (space) => {
        if (!this.started || this.tileSide || this.session.handoffFor || this.session.state.phase === 'GAME_OVER') return;
        this.inspectorTarget = { kind: 'space', space };
        this.audio.playUiClick();
        this.renderHud();
      },
      onCamelTap: (color) => {
        if (!this.started || this.session.handoffFor || this.session.state.phase === 'GAME_OVER') return;
        this.inspectorTarget = { kind: 'camel', color };
        this.audio.playUiClick();
        this.renderHud();
      },
      onCameraChange: (st) => {
        if (this.cameraState.preset === st.preset && this.cameraState.autoFollow === st.autoFollow) return;
        this.cameraState = { preset: st.preset, autoFollow: st.autoFollow };
        this.renderHud();
      },
      onDieReveal: (_color, _pips, isCrazy) => {
        // v6.2: no floating die-callout capsule; the 3D scene floats +N/-N numbers + dust.
        if (isCrazy) {
          this.haptics.pulse('warn');
          // React at the actual reveal moment (never spoil the grey roll at turn start).
          this.say(this.nextActorIdx(), 'อูฐบ้าป่วนแล้ว!');
        }
      },
      onCutIn: (data) => { this.showCutIn(data); },
      onCamelMoved: (ev) => {
        if (ev.carried.length >= 2) {
          this.say(this.speechActorIdx(), `แบก ${ev.carried.length} ตัวเลย!`);
        }
      },
      onTileTriggered: (side, ownerId) => {
        const ownerIdx = this.seatIdxById(ownerId);
        if (ownerIdx >= 0) this.say(ownerIdx, side === 'CHEER' ? 'หวานเจี๊ยบ +1!' : 'โห่ดังลั่น!');
      },
    });

    this.hud = new OasisHud(hudHost, {
      onStartGame: (cfg) => this.startNewMatch(cfg),
      onIntent: (intent) => {
        this.inspectorTarget = null;
        void this.submitIntent(intent);
      },
      onSelectTileMode: (side) => {
        this.tileSide = side;
        if (side) this.inspectorTarget = null;
        this.syncVisuals();
      },
      onUiTab: () => this.audio.playUiTab(),
      onToggleSpeed: () => {
        this.speed = this.speed === 1 ? 2 : 1;
        this.renderHud();
      },
      onToggleMute: () => {
        this.audio.toggleMute();
        this.renderHud();
      },
      onSetSfxVolume: (value) => this.audio.setSfxVolume(value),
      onSetBgmVolume: (value) => this.audio.setBgmVolume(value),
      onToggleHaptics: () => {
        const next = !this.audio.preferences.haptics;
        this.audio.setHaptics(next);
        this.haptics.setEnabled(next);
        if (next) this.haptics.pulse('tap');
      },
      onConfirmHandoff: () => {
        confirmHandoff(this.session);
        this.syncVisuals();
      },
      onDismissLegBanner: () => {
        this.legBanner = null;
        this.confirmHandoffIfSolo();
        this.syncVisuals();
        this.scheduleBotIfNeeded();
      },
      onDismissBeginnerTip: () => {
        this.showBeginnerTip = false;
        this.renderHud();
      },
      onNewGame: () => this.handleNewGame(),
      onRematch: () => this.handleRematch(),
      onCameraPreset: (preset) => {
        this.audio.playUiTab();
        this.scene.setCameraPreset(preset);
      },
      onCameraReset: () => {
        this.audio.playUiClick();
        this.scene.resetCamera();
      },
      onCameraZoom: (factor) => {
        this.audio.playUiClick();
        this.scene.zoomCamera(factor);
      },
      onToggleAutoFollow: () => {
        this.audio.playUiClick();
        this.scene.setAutoFollow(!this.cameraState.autoFollow);
      },
      onCloseInspector: () => {
        this.inspectorTarget = null;
        this.renderHud();
      },
      onFocusInspector: () => {
        if (!this.inspectorTarget) return;
        this.audio.playUiClick();
        if (this.inspectorTarget.kind === 'camel') this.scene.focusOnCamel(this.inspectorTarget.color);
        else this.scene.focusOnSpace(this.inspectorTarget.space);
      },
      onSkipReveal: () => this.finishReveal(),
      onOnlineCreate: (name, avatarIdx) => this.onOnlineCreate(name, avatarIdx),
      onOnlineJoin: (code, name, avatarIdx) => this.onOnlineJoin(code, name, avatarIdx),
      onOnlineAddBot: () => this.controller?.addBot('normal'),
      onOnlineRemoveBot: (seatIndex) => this.controller?.removeBot(seatIndex),
      onOnlineSetTimer: (sec) => this.controller?.setTurnTimer(sec),
      onOnlineStart: () => this.onOnlineStart(),
      onOnlineLeave: () => this.handleNewGame(),
      onEmote: (id, text) => this.onEmoteRequest(id, text),
      onThrowProp: (kind) => this.onThrowRequest(kind),
      onCopyInvite: (url) => void this.copyText(url),
    });

    // v6.2 Blocker Fix: preload + decode all animated Cut-ins at page boot, before gameplay.
    void preloadCutInArt();

    (window as unknown as { __oasisDebug?: unknown }).__oasisDebug = {
      info: () => ({
        ...this.scene.debugInfo(),
        activeBubbles: document.querySelectorAll('[data-testid="speech-bubble"]').length,
        cutinPreloaded: CUTIN_ART_KINDS.every((k) => isCutInArtDecoded(k)),
        cutinImages: cutInArtStatus(),
      }),
      reset: () => this.scene.reset(),
      cutinInfo: () => this.hud.cutInPreloadInfo(),
    };

    void this.scene.whenReady().then(() => {
      this.scene.syncState(this.session.state);
      this.syncVisuals();
    });

    (window as unknown as { __oasis?: unknown }).__oasis = {
      app: this,
      getState: () => this.presentedState(),
      startQuick: (seed = 641911) => {
        this.hud.showStartModal(false);
        this.startNewMatch({
          playerCount: 4,
          kinds: ['human', 'bot', 'bot', 'bot'],
          botLevel: 'normal',
          playerNames: ['คุณ', 'บอท 1', 'บอท 2', 'บอท 3'],
        }, seed);
      },
      getHistory: () => this.history.slice(),
      roll: () => this.submitIntent({ type: 'ROLL' }),
      takeLegBet: (camel: RacingColor) => this.submitIntent({ type: 'TAKE_LEG_BET', camel }),
      selectTile: (side: Side | null) => { this.tileSide = side; this.syncVisuals(); },
      showBubble: (idx: number, text: string) => this.say(idx, text, 4000),
      whenReady: () => this.scene.whenReady(),
      getHash: () => hashState(this.session.state),
      finishNow: () => this.finishNow(),
      finishLocalWithReveal: () => this.finishLocalWithReveal(),
      onlineInfo: () => this.onlineDebugInfo(),
      whenCutInsReady: () => preloadCutInArt().then(() => cutInArtStatus()),
      previewCutIn: (kind: CutInArtKind, holdMs = 1800) => this.previewCutIn(kind, holdMs),
      throwProp: (kind: PropKind) => this.onThrowRequest(kind),
      getCamera: () => this.scene.getCameraState(),
      setCameraPreset: (preset: CameraPreset) => this.scene.setCameraPreset(preset),
      resetCamera: () => this.scene.resetCamera(),
      inspectCamel: (color: CamelColor) => {
        this.inspectorTarget = { kind: 'camel', color };
        this.renderHud();
      },
      inspectSpace: (space: number) => {
        this.inspectorTarget = { kind: 'space', space };
        this.renderHud();
      },
    };

    // Deep link: `?room=CODE` lands on the online tab with the code prefilled.
    const roomParam = normalizeRoomCode(this.urlParams.get('room') ?? '');
    if (roomParam) {
      const stored = loadGuestIdentity(window.localStorage, Math.random);
      const name = this.urlParams.get('name') ?? stored.name;
      const avatarRaw = this.urlParams.get('avatar');
      const avatarIdx = avatarRaw !== null && Number.isFinite(Number(avatarRaw))
        ? Math.max(0, Math.floor(Number(avatarRaw))) % 6 : stored.avatarIdx;
      this.hud.prefillJoin(roomParam, name, avatarIdx);
    }

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable)) {
        return;
      }
      if (e.code === 'Escape') {
        if (this.inspectorTarget) {
          this.inspectorTarget = null;
          this.renderHud();
        } else if (this.tileSide) {
          this.tileSide = null;
          this.syncVisuals();
        }
        return;
      }
      if (!this.started || this.session.state.phase === 'GAME_OVER') return;
      if (e.code === 'KeyC') {
        const idx = CAMERA_PRESET_CYCLE.indexOf(this.cameraState.preset);
        const next = CAMERA_PRESET_CYCLE[(idx + 1) % CAMERA_PRESET_CYCLE.length]!;
        this.audio.playUiTab();
        this.scene.setCameraPreset(next);
        return;
      }
      if (e.code === 'Space') {
        if (this.busy || this.legBanner || this.session.handoffFor) return;
        const st = this.session.state;
        if (st.phase !== 'PLAYER_TURN' || st.pyramidTicketsLeft <= 0) return;
        const cur = activePlayer(st);
        const mine = this.playMode !== 'online' || this.controller?.myPlayerId === cur.id;
        if (seatKind(this.session, cur.id) !== 'human' || !mine) return;
        e.preventDefault();
        this.tileSide = null;
        this.inspectorTarget = null;
        void this.submitIntent({ type: 'ROLL' });
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.controller?.role === 'guest') this.controller.heartbeat();
    });
  }

  // ------------------------------------------------------------------ local game

  private clearTimers(): void {
    if (this.botTimer !== null) { window.clearTimeout(this.botTimer); this.botTimer = null; }
    if (this.toastTimer !== null) { window.clearTimeout(this.toastTimer); this.toastTimer = null; }
    if (this.dieCalloutTimer !== null) { window.clearTimeout(this.dieCalloutTimer); this.dieCalloutTimer = null; }
    if (this.cutInTimer !== null) { window.clearTimeout(this.cutInTimer); this.cutInTimer = null; }
    if (this.revealTimer !== null) { window.clearTimeout(this.revealTimer); this.revealTimer = null; }
    if (this.banterTimer !== null) { window.clearTimeout(this.banterTimer); this.banterTimer = null; }
    this.cutIn = null;
    this.revealState = null;
    this.currentActorIdx = null;
    for (const k of Object.keys(this.bubbleTimers)) window.clearTimeout(this.bubbleTimers[Number(k)]);
    this.bubbleTimers = {};
  }

  private startNewMatch(cfg: StartGameConfig, forcedSeed?: number): void {
    if (this.playMode === 'online') this.teardownOnline();
    this.clearTimers();
    this.lastStartConfig = {
      playerCount: cfg.playerCount,
      kinds: cfg.kinds.slice(),
      botLevel: cfg.botLevel,
      playerNames: cfg.playerNames.slice(),
    };
    const kinds: SeatKind[] = [];
    const seatModes: SeatMode[] = cfg.kinds.length > 0
      ? cfg.kinds
      : Array.from({ length: cfg.playerCount }, (_, i): SeatMode => (i === 0 ? 'human' : 'bot'));
    for (let i = 0; i < cfg.playerCount; i += 1) {
      kinds.push(seatModes[i] === 'human' ? 'human' : cfg.botLevel);
    }
    const seed = forcedSeed ?? randomSeed();
    this.session = createSession(cfg.playerCount, cfg.playerNames, seed, kinds);
    this.confirmHandoffIfSolo();
    this.started = true;
    this.busy = false;
    this.tileSide = null;
    this.inspectorTarget = null;
    this.legBanner = null;
    this.dieCallout = null;
    this.speechBubbles = {};
    this.toast = null;
    this.history = [];
    this.showBeginnerTip = true;
    this.currentActorIdx = null;
    this.awards = null;
    this.awardsAnnounced = false;
    this.audio.unlock();
    this.audio.playUiClick();
    this.haptics.pulse('tap');
    this.scene.reset();
    this.scene.syncState(this.session.state);
    this.syncVisuals();
    this.scheduleBotIfNeeded();
  }

  private handleRematch(): void {
    if (this.playMode === 'online' || !this.lastStartConfig) {
      this.handleNewGame();
      return;
    }
    this.hud.showStartModal(false);
    this.startNewMatch(this.lastStartConfig);
  }

  private handleNewGame(): void {
    this.clearTimers();
    this.started = false;
    this.busy = false;
    this.tileSide = null;
    this.inspectorTarget = null;
    this.legBanner = null;
    this.dieCallout = null;
    this.cutIn = null;
    this.currentActorIdx = null;
    this.speechBubbles = {};
    this.toast = null;
    this.awards = null;
    this.awardsAnnounced = false;
    if (this.playMode === 'online') this.teardownOnline();
    this.hud.showStartModal(true);
    this.syncVisuals();
  }

  private say(seatIdx: number, text: string, ms = 2100): void {
    if (seatIdx < 0 || seatIdx >= this.session.seats.length) return;
    for (const k of Object.keys(this.bubbleTimers)) {
      window.clearTimeout(this.bubbleTimers[Number(k)]);
      delete this.bubbleTimers[Number(k)];
    }
    this.speechBubbles = { [seatIdx]: text };
    if (this.bubbleTimers[seatIdx]) window.clearTimeout(this.bubbleTimers[seatIdx]);
    this.bubbleTimers[seatIdx] = window.setTimeout(() => {
      const next = { ...this.speechBubbles };
      delete next[seatIdx];
      this.speechBubbles = next;
      delete this.bubbleTimers[seatIdx];
      this.renderHud();
    }, ms);
    this.renderHud();
  }

  private speechActorIdx(): number {
    if (this.currentActorIdx !== null) return this.currentActorIdx;
    if (!this.started) return 0;
    return this.seatIdxById(this.session.state.players[this.session.state.activeIdx]?.id ?? '');
  }

  private nextActorIdx(): number {
    const actor = Math.max(0, this.speechActorIdx());
    const count = Math.max(1, this.session.seats.length);
    return (actor + 1) % count;
  }

  private showCutIn(data: CutInData, holdOverride?: number): void {
    if (data.kind === 'crazy') {
      if (this.dieCalloutTimer !== null) {
        window.clearTimeout(this.dieCalloutTimer);
        this.dieCalloutTimer = null;
      }
      this.dieCallout = null;
    }
    this.cutIn = data;
    if (this.cutInTimer !== null) window.clearTimeout(this.cutInTimer);
    const holdMs = holdOverride ?? Math.max(700, Math.round(1100 / this.speed));
    this.cutInTimer = window.setTimeout(() => {
      this.cutIn = null;
      this.cutInTimer = null;
      this.renderHud();
    }, holdMs);
    this.renderHud();
  }

  /** Test / preview surface used by the v6.2 verification screenshots. */
  private previewCutIn(kind: CutInArtKind, holdMs = 1800): void {
    const data: CutInData = kind === 'cheer'
      ? { kind: 'cheer', title: 'เชียร์สุดกำลัง!', subtitle: 'อูฐทะยานต่อ +1 ช่อง', accent: '#1E9E6A' }
      : kind === 'boo'
        ? { kind: 'boo', title: 'โห่ดังลั่น!', subtitle: 'อูฐถอยหลัง -1 ช่อง', accent: '#D64B3C' }
        : { kind: 'crazy', title: 'อูฐป่วน!', subtitle: 'อูฐบ้าพลิกเกม!', accent: '#8B4BC0' };
    this.showCutIn(data, holdMs);
  }

  private flashToast(msg: string): void {
    this.toast = msg;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast = null;
      this.toastTimer = null;
      this.renderHud();
    }, 1800);
    this.renderHud();
  }

  private seatIdxById(playerId: string): number {
    return this.session.seats.findIndex((s) => s.playerId === playerId);
  }

  private triggerEventReactions(actorIdx: number, intent: Intent, events: GameEvent[]): void {
    if (intent.type === 'TAKE_LEG_BET') {
      const taken = events.find((e): e is Extract<GameEvent, { kind: 'LEG_BET_TAKEN' }> => e.kind === 'LEG_BET_TAKEN');
      if (taken && taken.value >= 5) {
        this.say(actorIdx, 'ขอใบ 5 ก่อนนะ!');
      } else {
        this.say(actorIdx, `เชียร์สี${THAI_COLOR[intent.camel]}!`);
      }
      // If another player already bet on the same camel, react playfully!
      const rivalIdx = this.session.state.players.findIndex(
        (pl, i) => i !== actorIdx && pl.legBets.some((b) => b.camel === intent.camel),
      );
      if (rivalIdx >= 0) {
        window.setTimeout(() => this.say(rivalIdx, 'อ้าว แย่งกันเฉย!'), 360);
      }
    } else if (intent.type === 'PLACE_TILE' || intent.type === 'MOVE_TILE') {
      this.say(actorIdx, intent.side === 'CHEER' ? 'ดันหน่อยเพื่อน!' : 'สกัดดาวรุ่ง!');
    } else if (intent.type === 'PLACE_OVERALL') {
      this.say(actorIdx, intent.category === 'WINNER' ? 'แอบแทงแชมป์!' : 'สีนี้บ๊วยแน่!');
    }

    // Event-driven speech (grey reveal, carried stack, tile trigger) is fired from
    // OasisScene callbacks at the real animation moment, not scheduled up front.
  }

  private extractLegBanner(events: GameEvent[]): LegBannerData | null {
    const legEv = events.find((e): e is Extract<GameEvent, { kind: 'LEG_ENDED' }> => e.kind === 'LEG_ENDED');
    if (!legEv) return null;
    const byId = new Map<string, number>();
    const camelPayouts: Partial<Record<RacingColor, number>> = {};
    for (const ev of events) {
      if (ev.kind === 'PAYOUT') {
        byId.set(ev.playerId, (byId.get(ev.playerId) ?? 0) + ev.delta);
        // v6.2 mini podium: sum the leg-bet winnings of each camel (e.g. +10, +4 coins).
        for (const line of ev.lines ?? []) {
          const m = /^leg-bet (RED|YELLOW|GREEN|BLUE|PURPLE) ([+-]?\d+)$/.exec(line);
          if (m) {
            const camel = m[1] as RacingColor;
            camelPayouts[camel] = (camelPayouts[camel] ?? 0) + Number(m[2]);
          }
        }
      }
    }
    const payouts = this.session.seats.map((s) => ({
      name: s.name,
      delta: byId.get(s.playerId) ?? 0,
    }));
    return { leg: legEv.leg, ranking: legEv.ranking as RacingColor[], payouts, camelPayouts };
  }

  private nameOf(playerId: string): string {
    const idx = this.seatIdxById(playerId);
    const seat = idx >= 0 ? this.session.seats[idx] : null;
    return seat ? seat.name : 'ผู้เล่น';
  }

  private recordHistory(actorIdx: number, events: GameEvent[]): void {
    const actorSeat = this.session.seats[actorIdx];
    const actorName = actorSeat ? actorSeat.name : 'ผู้เล่น';
    // Local bot seats use policy names ('easy'/'normal'/'hard'); normalize for the HUD.
    const actorKind = actorSeat?.kind === 'human' ? 'human' : 'bot';
    const leg = this.session.state.leg;
    const entries: HistoryEntry[] = [];
    const push = (text: string, entryLeg = leg): void => {
      entries.push({ leg: entryLeg, text, actorKind });
    };

    for (const ev of events) {
      if (ev.kind === 'DIE_RELEASED') {
        const color = ev.die === 'GREY' ? (ev.greyColor ?? 'BLACK') : ev.die;
        const crazy = ev.die === 'GREY' ? ' (อูฐบ้า)' : '';
        push(`${actorName} ทอยได้ ${ev.pips} · ${THAI_COLOR[color]}${crazy}`);
      } else if (ev.kind === 'CAMEL_MOVED') {
        const dir = ev.dir === 1 ? 'วิ่ง' : 'ถอย';
        push(`อูฐ${THAI_COLOR[ev.mover]} ${dir} ${ev.from} → ${ev.to}`);
      } else if (ev.kind === 'LEG_BET_TAKEN') {
        push(`${this.nameOf(ev.playerId)} หยิบเต็ง ${THAI_COLOR[ev.camel]} มูลค่า ${ev.value}`);
      } else if (ev.kind === 'TILE_PLACED') {
        push(`${actorName} วางไทล์${ev.side === 'CHEER' ? 'เชียร์ +1' : 'โห่ -1'} ช่อง ${ev.pos}`);
      } else if (ev.kind === 'TILE_MOVED') {
        push(`${actorName} ย้ายไทล์${ev.side === 'CHEER' ? 'เชียร์ +1' : 'โห่ -1'} ไปช่อง ${ev.to}`);
      } else if (ev.kind === 'TILE_TRIGGERED') {
        push(`อูฐเหยียบไทล์ของ ${this.nameOf(ev.owner)} (${ev.side === 'CHEER' ? '+1' : '-1'})`);
      } else if (ev.kind === 'OVERALL_PLACED') {
        // Privacy: the overall-bet camel colour is secret until GAME_OVER reveal.
        // Never write the colour into the shared/DOM history log.
        push(`${this.nameOf(ev.playerId)} แทง${ev.category === 'WINNER' ? 'แชมป์' : 'ที่โหล่'}`);
      } else if (ev.kind === 'LEG_ENDED') {
        const lead = ev.ranking[0];
        push(`จบรอบเล็กที่ ${ev.leg} · ${lead ? THAI_COLOR[lead] : 'ไม่ทราบสี'} นำ`, ev.leg);
      } else if (ev.kind === 'RACE_FINISHED') {
        push(`อูฐเข้าเส้นชัย! ${ev.ranking[0] ? THAI_COLOR[ev.ranking[0]] : ''} ที่ 1`);
      }
    }

    if (entries.length === 0) return;
    this.history = [...entries.reverse(), ...this.history].slice(0, 120);
  }

  private reactToEvents(intent: Intent, events: GameEvent[]): void {
    if (intent.type === 'ROLL') this.haptics.pulse('roll');
    else if (intent.type === 'TAKE_LEG_BET') this.haptics.pulse('tap');
    else if (intent.type === 'PLACE_OVERALL') this.haptics.pulse('coin');
    else if (intent.type === 'PLACE_TILE' || intent.type === 'MOVE_TILE') this.haptics.pulse('tile');

    for (const ev of events) {
      if (ev.kind === 'TILE_TRIGGERED') this.haptics.pulse('tile');
      else if (ev.kind === 'LEG_ENDED') {
        this.haptics.pulse('coin');
      } else if (ev.kind === 'RACE_FINISHED') {
        this.haptics.pulse('victory');
      }
    }
  }

  private confirmHandoffIfSolo(): void {
    if (this.playMode !== 'local') return;
    clearHandoffIfSolo(this.session);
  }

  private async submitIntent(intent: Intent): Promise<void> {
    if (this.playMode === 'online') {
      this.submitOnlineIntent(intent);
      return;
    }
    if (this.busy || this.legBanner || this.session.state.phase === 'GAME_OVER') return;
    const actorIdx = this.session.state.activeIdx;
    const actorKind = seatKind(this.session, activePlayer(this.session.state).id);
    if (actorKind === 'human' && this.showBeginnerTip) {
      this.showBeginnerTip = false;
    }

    if (intent.type === 'TAKE_LEG_BET') {
      this.audio.playLegBet();
    } else if (intent.type === 'PLACE_OVERALL') {
      this.audio.playCardTake();
    }

    const res = applyIntent(this.session, intent);
    if (!res.ok) {
      this.confirmHandoffIfSolo();
      this.flashToast('ไม่สามารถทำคำสั่งนี้ในช่องนี้ได้');
      this.syncVisuals();
      return;
    }

    this.busy = true;
    this.currentActorIdx = actorIdx;
    this.scene.setHighlightedSpaces([], null);
    this.scene.setPyramidPrompt(false);
    this.reactToEvents(intent, res.events);
    this.recordHistory(actorIdx, res.events);
    this.confirmHandoffIfSolo();
    this.triggerEventReactions(actorIdx, intent, res.events);
    this.renderHud();

    const banner = this.extractLegBanner(res.events);
    await this.scene.playEvents(res.events, this.session.state, this.speed);
    this.currentActorIdx = null;

    this.busy = false;
    this.confirmHandoffIfSolo();
    const postState: GameState = this.session.state;
    if (postState.phase === 'GAME_OVER') {
      this.legBanner = null;
      this.inspectorTarget = null;
      this.startOverallRevealIfNeeded(postState);
      this.syncVisuals();
      return;
    }
    if (banner) {
      this.legBanner = banner;
      this.syncVisuals();
      // Pause bots until player clicks "รอบเล็กถัดไป ➔" so they can savor the leg payout!
      return;
    }
    this.syncVisuals();
    this.scheduleBotIfNeeded();
  }

  private scheduleBotIfNeeded(): void {
    if (this.playMode === 'online') return;
    if (!this.started || this.busy || this.legBanner || this.session.state.phase === 'GAME_OVER') return;
    this.confirmHandoffIfSolo();
    const p = activePlayer(this.session.state);
    const kind = seatKind(this.session, p.id);
    if (kind === 'human') return;

    if (this.session.handoffFor === p.id) confirmHandoff(this.session);
    const delay = this.speed === 2 ? 180 : 380;
    this.botTimer = window.setTimeout(() => {
      this.botTimer = null;
      if (!this.started || this.busy || this.legBanner || this.session.state.phase === 'GAME_OVER') return;
      const cur = activePlayer(this.session.state);
      const k = seatKind(this.session, cur.id);
      if (k === 'human') return;
      const seed = nextBotSeed(this.session);
      const policy = k === 'easy' ? easyPolicy : k === 'hard' ? hardPolicy : normalPolicy;
      const intent = policy.decide(playerView(this.session.state, cur.id), { playerId: cur.id, seed, deadlineMs: 40 });
      void this.submitIntent(intent);
    }, delay);
  }

  // ------------------------------------------------------------------ online party

  private resolveIdentity(): GuestIdentity {
    const q = this.urlParams;
    const stored = loadGuestIdentity(window.localStorage, Math.random);
    const urlGuest = q.get('guestId');
    const name = q.get('name') ?? stored.name;
    const avatarRaw = q.get('avatar');
    const avatarIdx = avatarRaw !== null && Number.isFinite(Number(avatarRaw))
      ? Math.max(0, Math.floor(Number(avatarRaw))) % 6 : stored.avatarIdx;
    if (urlGuest) {
      // Test / automation override: isolated identity, never written back to storage.
      return {
        guestId: urlGuest,
        reconnectToken: q.get('guestToken') ?? stored.reconnectToken,
        name,
        avatarIdx,
      };
    }
    return { guestId: stored.guestId, reconnectToken: stored.reconnectToken, name, avatarIdx };
  }

  private persistIdentity(id: GuestIdentity): void {
    if (this.urlParams.get('guestId')) return;
    saveGuestIdentity(window.localStorage, id);
  }

  private ensureController(): RoomController {
    if (this.controller) return this.controller;
    const q = this.urlParams;
    const forceLocal = q.get('transport') === 'local';
    const takeoverRaw = Number(q.get('takeoverMs'));
    const timerRaw = q.get('turnTimerMs');
    const controller = new RoomController({
      createTransport: (code) => createTransport(code, { forceLocal }),
      now: () => Date.now(),
      identity: this.resolveIdentity(),
      takeoverMs: Number.isFinite(takeoverRaw) && takeoverRaw > 0 ? takeoverRaw : 30_000,
      botDelayMs: 320,
      turnTimerOverrideMs: timerRaw !== null && Number.isFinite(Number(timerRaw))
        ? Math.max(500, Number(timerRaw)) : undefined,
      seed: () => randomSeed(),
      onUpdate: () => this.onRoomUpdate(),
      onCommit: (commit, events) => this.onOnlineCommit(commit, events),
      onEmote: (playerId, _emoteId, text) => this.onRemoteEmote(playerId, text),
      onThrow: (_fromPlayerId, target, prop) => this.onRemoteThrow(target, prop),
      onToast: (_kind, text) => this.flashToast(text),
    });
    this.controller = controller;
    this.playMode = 'online';
    this.startOnlineTimers(forceLocal);
    return controller;
  }

  private startOnlineTimers(_forceLocal: boolean): void {
    this.stopOnlineTimers();
    const heartbeatRaw = Number(this.urlParams.get('heartbeatMs'));
    const heartbeatMs = Number.isFinite(heartbeatRaw) && heartbeatRaw > 0 ? heartbeatRaw : 5000;
    this.tickTimer = window.setInterval(() => this.onOnlineTick(), 250);
    this.heartbeatTimer = window.setInterval(() => {
      const c = this.controller;
      if (!c || c.role !== 'guest') return;
      c.heartbeat();
    }, heartbeatMs);
  }

  private stopOnlineTimers(): void {
    if (this.tickTimer !== null) { window.clearInterval(this.tickTimer); this.tickTimer = null; }
    if (this.heartbeatTimer !== null) { window.clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
  }

  private onOnlineTick(): void {
    const c = this.controller;
    if (!c) return;
    c.tick();
    const rem = c.turnRemaining();
    if (rem) this.updateTimerDom(rem.remainingMs, rem.totalMs);
  }

  private updateTimerDom(remainingMs: number, totalMs: number): void {
    const el = document.querySelector<HTMLElement>('[data-testid="turn-timer"]');
    if (!el) return;
    const clamped = Math.max(0, remainingMs);
    el.dataset.remaining = String(Math.round(clamped));
    const bar = el.querySelector<HTMLElement>('.oasis-turn-timer-bar');
    if (bar) bar.style.width = `${Math.round(Math.max(0, Math.min(1, clamped / Math.max(1, totalMs))) * 100)}%`;
    const txt = el.querySelector<HTMLElement>('.oasis-turn-timer-text');
    if (txt) txt.textContent = `${Math.ceil(clamped / 1000)} วิ`;
  }

  private teardownOnline(): void {
    this.stopOnlineTimers();
    const c = this.controller;
    this.controller = null;
    this.playMode = 'local';
    this.commitQueue = [];
    this.draining = false;
    this.fastForward = false;
    this.currentActorIdx = null;
    if (c) c.destroy();
    this.started = false;
    this.busy = false;
    this.legBanner = null;
    this.tileSide = null;
  }

  private inviteUrl(code: string): string {
    const u = new URL(window.location.href);
    const params = new URLSearchParams();
    params.set('ui', 'oasis');
    params.set('room', code);
    const transport = this.urlParams.get('transport');
    if (transport) params.set('transport', transport);
    u.search = params.toString();
    u.hash = '';
    return u.toString();
  }

  private onlineViewModel(c: RoomController): OnlineViewModel | null {
    const snap = c.snapshot();
    if (!snap.roomCode) return null;
    const seats: OnlineSeatView[] = snap.seats.map((s, i) => ({
      seatIndex: s.seatIndex,
      name: s.name,
      avatarIdx: s.avatarIdx,
      kind: s.kind,
      connected: s.connected,
      botTakeover: s.botTakeover,
      isHost: s.isHost,
      isMe: i === snap.mySeatIndex,
    }));
    return {
      role: snap.role,
      roomCode: snap.roomCode,
      phase: snap.phase,
      seats,
      canStart: snap.canStart,
      turnTimerSec: snap.config.turnTimerSec,
      maxPlayers: snap.config.maxPlayers,
      inviteUrl: this.inviteUrl(snap.roomCode),
      turnRemainingMs: snap.turnRemainingMs,
      turnTotalMs: snap.turnTotalMs,
    };
  }

  private onOnlineCreate(name: string, avatarIdx: number): void {
    const c = this.ensureController();
    c.identity.name = name;
    c.identity.avatarIdx = avatarIdx;
    this.persistIdentity(c.identity);
    void c.createRoom(name, avatarIdx).then(() => this.onRoomUpdate());
    this.onRoomUpdate();
  }

  private onOnlineJoin(rawCode: string, name: string, avatarIdx: number): void {
    const code = normalizeRoomCode(rawCode);
    if (!code) {
      this.flashToast('รหัสห้องต้องเป็น 4 ตัวอักษร/ตัวเลข');
      return;
    }
    const c = this.ensureController();
    c.identity.name = name;
    c.identity.avatarIdx = avatarIdx;
    this.persistIdentity(c.identity);
    void c.joinRoom(code, name, avatarIdx).then(() => this.onRoomUpdate());
  }

  private onOnlineStart(): void {
    const c = this.controller;
    if (!c) return;
    if (!c.startMatch()) this.flashToast(c.lastError ?? 'ยังเริ่มเกมไม่ได้');
  }

  private onRoomUpdate(): void {
    const c = this.controller;
    if (!c) return;
    const sess = c.gameSession;
    if (sess) this.session = sess;
    if (this.fastForward) return;
    if (c.phase === 'playing' && sess && !this.started) {
      this.clearTimers();
      this.started = true;
      this.busy = false;
      this.tileSide = null;
      this.legBanner = null;
      this.dieCallout = null;
      this.speechBubbles = {};
      this.history = [];
      this.awards = null;
        this.awardsAnnounced = false;
      this.commitQueue = [];
      this.showBeginnerTip = true;
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.pulse('tap');
      this.scene.reset();
      this.scene.syncState(sess.state);
    }
    this.syncVisuals();
  }

  private submitOnlineIntent(intent: Intent): void {
    const c = this.controller;
    if (!c || c.phase !== 'playing') return;
    if (this.busy || this.legBanner) return;
    const st = c.gameSession?.state;
    if (!st || st.phase === 'GAME_OVER') return;
    if (c.myPlayerId !== activePlayer(st).id) return;
    if (!c.submitIntent(intent)) {
      this.flashToast('ไม่สามารถทำคำสั่งนี้ในช่องนี้ได้');
    }
  }

  private onOnlineCommit(commit: Commit, events: GameEvent[]): void {
    const c = this.controller;
    if (!c) return;
    const sess = c.gameSession;
    if (!sess) return;
    this.session = sess;
    if (this.fastForward) return;
    const actorIdx = this.seatIdxById(commit.actorId);
    const intent = commit.intent;
    if (this.showBeginnerTip && this.session.seats[actorIdx]?.kind === 'human') {
      this.showBeginnerTip = false;
    }
    if (intent.type === 'TAKE_LEG_BET') {
      this.audio.playLegBet();
    } else if (intent.type === 'PLACE_OVERALL') {
      this.audio.playCardTake();
    }
    this.scene.setHighlightedSpaces([], null);
    this.scene.setPyramidPrompt(false);
    this.reactToEvents(intent, events);
    this.recordHistory(actorIdx, events);
    this.triggerEventReactions(actorIdx, intent, events);
    // Each queued commit keeps an immutable snapshot of its own post-commit state;
    // otherwise online bursts animate every item against the newest board and warp.
    this.commitQueue.push({ events, state: structuredClone(sess.state), actorIdx });
    void this.drainOnlineCommits();
  }

  private async drainOnlineCommits(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    this.busy = true;
    try {
      while (this.commitQueue.length > 0) {
        if (this.fastForward || this.session.state.phase === 'GAME_OVER') {
          // Match over (or a scripted fast-forward): skip the remaining animation
          // backlog and land straight on the authoritative final board.
          this.commitQueue.length = 0;
          break;
        }
        const item = this.commitQueue.shift()!;
        this.currentActorIdx = item.actorIdx;
        this.renderHud();
        await this.scene.playEvents(item.events, item.state, this.speed);
        const banner = this.extractLegBanner(item.events);
        if (banner) this.legBanner = banner;
      }
    } finally {
      this.currentActorIdx = null;
      this.busy = false;
      this.draining = false;
      if (!this.fastForward) {
        if (this.session.state.phase === 'GAME_OVER') {
          this.legBanner = null;
          this.inspectorTarget = null;
          this.startOverallRevealIfNeeded(this.session.state);
        }
        this.scene.syncState(this.session.state);
        this.syncVisuals();
      }
    }
  }

  private onEmoteRequest(id: string, text: string): void {
    if (this.playMode === 'online' && this.controller) {
      this.controller.sendEmote(id, text);
      return;
    }
    this.audio.playUiClick();
    this.say(this.session.state.activeIdx, text, 3200);
  }

  private onRemoteEmote(playerId: string, text: string): void {
    const idx = this.seatIdxById(playerId);
    this.audio.playUiClick();
    this.haptics.pulse('tap');
    if (idx >= 0) this.say(idx, text, 3200);
  }

  private onThrowRequest(kind: PropKind): void {
    const target: CamelColor = rankRacing(this.session.state)[0] ?? 'RED';
    if (this.playMode === 'online' && this.controller) {
      this.controller.throwProp(kind, target);
      return;
    }
    this.onRemoteThrow(target, kind);
    // v7.3 Solo party banter: let a bot react playfully when hit/showered with props.
    const botIndices = this.session.seats
      .map((s, i) => (s.kind !== 'human' ? i : -1))
      .filter((i) => i >= 0);
    if (botIndices.length > 0) {
      const fanIdx = botIndices.find((i) =>
        this.session.state.players[i]?.legBets.some((b) => b.camel === target),
      );
      const speakerIdx = fanIdx ?? botIndices[this.banterSeq % botIndices.length]!;
      const pool = SOLO_PROP_BANTER[kind];
      const line = pool[this.banterSeq % pool.length]!;
      this.banterSeq += 1;
      if (this.banterTimer !== null) window.clearTimeout(this.banterTimer);
      this.banterTimer = window.setTimeout(() => {
        this.banterTimer = null;
        if (this.started && this.session.state.phase !== 'GAME_OVER') {
          this.say(speakerIdx, line, 2400);
        }
      }, 460);
    }
  }

  private onRemoteThrow(target: CamelColor, kind: PropKind): void {
    this.scene.throwProp(target, kind);
  }

  private startOverallRevealIfNeeded(state: GameState): RevealOverlayState | null {
    if (this.fastForward || this.revealState) return this.revealState;
    const plan = buildOverallRevealPlan(state, this.session.seats);
    if (plan.steps.length === 0) return null;
    if (this.revealTimer !== null) {
      window.clearTimeout(this.revealTimer);
      this.revealTimer = null;
    }
    this.revealState = { plan, revealedCount: 0, done: false };
    const stepDelayMs = Math.max(320, Math.round(680 / this.speed));
    const advance = (): void => {
      if (!this.revealState || this.revealState.done) return;
      const nextCount = this.revealState.revealedCount + 1;
      if (nextCount <= this.revealState.plan.steps.length) {
        const step = this.revealState.plan.steps[nextCount - 1]!;
        this.revealState = { ...this.revealState, revealedCount: nextCount };
        this.audio.playCardTake();
        if (step.isCorrect) this.audio.playCoinBurst(step.payout);
        else this.audio.playTileBoo();
        this.renderHud();
        this.revealTimer = window.setTimeout(advance, stepDelayMs);
      } else {
        this.revealTimer = window.setTimeout(() => this.finishReveal(), Math.max(450, Math.round(900 / this.speed)));
      }
    };
    this.revealTimer = window.setTimeout(advance, Math.max(220, Math.round(420 / this.speed)));
    return this.revealState;
  }

  private finishReveal(): void {
    if (this.revealTimer !== null) {
      window.clearTimeout(this.revealTimer);
      this.revealTimer = null;
    }
    if (this.revealState) {
      this.revealState = {
        ...this.revealState,
        revealedCount: this.revealState.plan.steps.length,
        done: true,
      };
    }
    this.renderHud();
  }

  private prepareAwards(): void {
    if (this.awards) return;
    const res = computeAwards(this.session.state);
    this.awards = res.rows;
    if (!this.awardsAnnounced) this.awardsAnnounced = true;
  }

  private async copyText(text: string): Promise<void> {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }
    this.flashToast(ok ? 'คัดลอกลิงก์แล้ว! ส่งเข้าไลน์กลุ่มได้เลย' : 'คัดลอกไม่สำเร็จ');
  }

  private finishNow(): { ok: boolean; turns: number } {
    const c = this.controller;
    if (!c || c.role !== 'host') return { ok: false, turns: 0 };
    this.fastForward = true;
    try {
      return c.hostFinishNow();
    } finally {
      this.fastForward = false;
      this.awards = null;
      this.revealState = null;
      this.scene.syncState(this.session.state);
      this.syncVisuals();
    }
  }

  /** Test helper for v7.3 E2E: finishes a local Solo match via bots and launches the Grand Finale Reveal. */
  private finishLocalWithReveal(): { ok: boolean; turns: number; revealSteps: number } {
    if (this.playMode !== 'local') return { ok: false, turns: 0, revealSteps: 0 };
    this.clearTimers();
    this.busy = false;
    this.legBanner = null;
    let turns = 0;
    while (this.session.state.phase === 'PLAYER_TURN' && turns < 300) {
      this.confirmHandoffIfSolo();
      const cur = activePlayer(this.session.state);
      if (this.session.handoffFor === cur.id) confirmHandoff(this.session);
      const seed = nextBotSeed(this.session);
      let intent: Intent;
      if (turns < 3 && cur.hand.length > 0) {
        // Ensure at least a couple overall bets exist so reveal sequence has cards to flip.
        intent = { type: 'PLACE_OVERALL', category: turns % 2 === 0 ? 'WINNER' : 'LOSER', camel: cur.hand[0]! };
      } else {
        intent = normalPolicy.decide(playerView(this.session.state, cur.id), { playerId: cur.id, seed, deadlineMs: 40 });
      }
      const res = applyIntent(this.session, intent);
      if (!res.ok) applyIntent(this.session, { type: 'ROLL' });
      turns += 1;
    }
    this.awards = null;
    this.revealState = null;
    this.inspectorTarget = null;
    this.scene.syncState(this.session.state);
    const revealed = this.session.state.phase === 'GAME_OVER'
      ? this.startOverallRevealIfNeeded(this.session.state)
      : null;
    this.syncVisuals();
    return {
      ok: this.session.state.phase === 'GAME_OVER',
      turns,
      revealSteps: revealed?.plan.steps.length ?? 0,
    };
  }

  private onlineDebugInfo(): Record<string, unknown> {
    const c = this.controller;
    if (!c) return { mode: this.playMode, online: false };
    const snap = c.snapshot();
    return {
      mode: this.playMode,
      online: true,
      role: snap.role,
      roomCode: snap.roomCode,
      phase: snap.phase,
      mySeatIndex: snap.mySeatIndex,
      myPlayerId: snap.myPlayerId,
      seatCount: snap.seats.length,
      seatNames: snap.seats.map((s) => s.name),
      seats: snap.seats.map((s) => ({
        name: s.name, kind: s.kind, connected: s.connected, botTakeover: s.botTakeover, isHost: s.isHost,
      })),
      turnTimerSec: snap.config.turnTimerSec,
      turnRemainingMs: snap.turnRemainingMs,
      canStart: snap.canStart,
      transport: c.transportMode,
      lastError: snap.lastError,
    };
  }

  // ------------------------------------------------------------------ rendering

  private presentedState() {
    const c = this.controller;
    if (this.playMode === 'online' && c) {
      const viewerId = c.myPlayerId;
      if (viewerId) return playerView(this.session.state, viewerId);
    }
    return this.session.state;
  }

  private syncVisuals(): void {
    this.confirmHandoffIfSolo();
    const st = this.session.state;
    let maxRacingSpace = 0;
    for (const [key, stack] of Object.entries(st.stacks)) {
      const pos = Number(key);
      if (Number.isFinite(pos) && stack.some((c) => c !== 'BLACK' && c !== 'WHITE')) {
        if (pos > maxRacingSpace) maxRacingSpace = pos;
      }
    }
    const finalStretch = this.started && st.phase === 'PLAYER_TURN' && maxRacingSpace >= 12;
    this.audio.setTension(finalStretch);
    const tensionProgress = this.started && st.phase === 'PLAYER_TURN'
      ? Math.max(0, Math.min(1, (maxRacingSpace - 10) / 5))
      : 0;
    this.scene.setTensionProgress(tensionProgress);
    const online = this.playMode === 'online';
    const mine = !online || this.controller?.myPlayerId === activePlayer(st).id;
    const isHumanTurn = this.started && !this.busy && !this.legBanner && st.phase === 'PLAYER_TURN'
      && !this.session.handoffFor && seatKind(this.session, activePlayer(st).id) === 'human' && mine;
    this.scene.setPyramidPrompt(isHumanTurn && !this.tileSide && st.pyramidTicketsLeft > 0);

    if (isHumanTurn && this.tileSide) {
      const p = activePlayer(st);
      const spaces = legalTileSpaces(st, p);
      const threats = computeTileThreatSpaces(st, spaces);
      this.scene.setHighlightedSpaces(spaces, this.tileSide, threats);
    } else {
      this.scene.setHighlightedSpaces([], null);
    }
    this.renderHud();
  }

  private renderHud(): void {
    this.confirmHandoffIfSolo();
    if (this.session.state.phase === 'GAME_OVER') this.prepareAwards();
    const c = this.controller;
    const online = this.playMode === 'online' && c ? c : null;
    const viewerId = online ? online.myPlayerId : null;
    const raw = this.session.state;
    const state = online && viewerId ? playerView(raw, viewerId) : raw;
    const handoffFor = online ? null : this.session.handoffFor;

    let inspector: BoardInspectorData | null = null;
    if (this.inspectorTarget && this.started && !handoffFor && state.phase !== 'GAME_OVER') {
      inspector = this.inspectorTarget.kind === 'camel'
        ? { kind: 'camel', data: inspectCamel(state, this.session.seats, this.inspectorTarget.color) }
        : { kind: 'space', data: inspectSpace(state, this.session.seats, this.inspectorTarget.space) };
    }

    this.hud.render({
      state,
      seats: this.session.seats,
      handoffFor,
      busy: this.busy,
      speed: this.speed,
      audio: {
        muted: this.audio.muted,
        sfxVol: this.audio.preferences.sfxVol,
        bgmVol: this.audio.preferences.bgmVol,
        haptics: this.audio.preferences.haptics,
      },
      tileSide: this.tileSide,
      toast: this.toast,
      legBanner: this.legBanner,
      speechBubbles: this.speechBubbles,
      dieCallout: this.dieCallout,
      cutIn: this.cutIn,
      showBeginnerTip: this.showBeginnerTip,
      shakeSeq: this.shakeSeq,
      history: this.history,
      playMode: this.playMode,
      viewerPlayerId: viewerId,
      online: online ? this.onlineViewModel(online) : null,
      awards: this.awards,
      camera: { ...this.cameraState },
      publicAssets: getPlayerPublicAssets(state),
      inspector,
      reveal: this.revealState,
    });
  }
}
