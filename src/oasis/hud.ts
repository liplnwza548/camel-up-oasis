import { isRacing, rankRacing } from '../sim/index.js';
import type { CamelColor, GameState, Intent, RacingColor, Side } from '../sim/index.js';
import type { AwardRow } from './awards.js';
import type { CamelInspection, PlayerPublicAssets, SpaceInspection } from './boardInspector.js';
import type { CameraPreset } from './cameraRig.js';
import type { PropKind } from './net/types.js';
import { normalizeRoomCode } from './net/types.js';
import type { OverallRevealPlan } from './overallReveal.js';
import {
  CAMEL_ART_URLS,
  CAMEL_PALETTES,
  CUTIN_ART_URLS,
  CUTIN_SHORT_LABELS,
  HOWTO_ART_URLS,
  LEADER_CROWN_ICON,
  OVERALL_LOSER_ICON,
  OVERALL_WINNER_ICON,
  UI_ICONS,
  createAvatarArtHtml,
  createCamelCardArtHtml,
} from './cards.js';
import type { CutInArtKind } from './cutinPreload.js';
import {
  cutInArtStatus,
  ensureCutInArt,
  getPreloadedCutInArt,
  isCutInArtDecoded,
  preloadCutInArt,
} from './cutinPreload.js';
import { EMOTES, EMOTE_COOLDOWN_MS, PROPS } from './party.js';

export type SeatMode = 'human' | 'bot';
export type BotLevel = 'easy' | 'normal' | 'hard';
export type PlayMode = 'local' | 'online';
export type SetupMode = 'solo' | 'passplay' | 'online';

export type BoardInspectorData =
  | { kind: 'camel'; data: CamelInspection }
  | { kind: 'space'; data: SpaceInspection };

export interface RevealOverlayState {
  plan: OverallRevealPlan;
  revealedCount: number;
  done: boolean;
}

export interface HudSeat {
  playerId: string;
  name: string;
  kind: string;
}

export interface OnlineSeatView {
  seatIndex: number;
  name: string;
  avatarIdx: number;
  kind: 'human' | 'bot';
  connected: boolean;
  botTakeover: boolean;
  isHost: boolean;
  isMe: boolean;
}

export interface OnlineViewModel {
  role: 'host' | 'guest';
  roomCode: string;
  phase: 'lobby' | 'playing';
  seats: OnlineSeatView[];
  canStart: boolean;
  turnTimerSec: 0 | 15 | 20;
  maxPlayers: number;
  inviteUrl: string;
  turnRemainingMs: number | null;
  turnTotalMs: number;
}

export interface StartGameConfig {
  playerCount: number;
  kinds: SeatMode[];
  botLevel: BotLevel;
  playerNames: string[];
}

export interface HistoryEntry {
  leg: number;
  text: string;
  /** Seat kind of the actor; bot actions are omitted from the compact status badge. */
  actorKind?: string;
}

export interface LegBannerData {
  leg: number;
  ranking: RacingColor[];
  payouts: { name: string; delta: number }[];
  /** v6.2 mini podium: total leg-bet payout won on each camel this round. */
  camelPayouts?: Partial<Record<RacingColor, number>>;
}

export interface DieCalloutData {
  color: CamelColor;
  pips: 1 | 2 | 3;
  isCrazy: boolean;
}

export interface CutInData {
  kind: CutInArtKind;
  title: string;
  subtitle: string;
  accent: string;
}

export interface HudAudioState {
  muted: boolean;
  sfxVol: number;
  bgmVol: number;
  haptics: boolean;
}

export interface HudViewModel {
  state: GameState;
  seats: HudSeat[];
  handoffFor: string | null;
  busy: boolean;
  speed: 1 | 2;
  audio: HudAudioState;
  tileSide: Side | null;
  toast: string | null;
  legBanner: LegBannerData | null;
  speechBubbles: Record<number, string>;
  dieCallout: DieCalloutData | null;
  cutIn: CutInData | null;
  showBeginnerTip: boolean;
  shakeSeq: number;
  history: HistoryEntry[];
  playMode: PlayMode;
  viewerPlayerId: string | null;
  online: OnlineViewModel | null;
  awards: AwardRow[] | null;
  camera?: { preset: CameraPreset; autoFollow: boolean };
  publicAssets?: PlayerPublicAssets[];
  inspector?: BoardInspectorData | null;
  reveal?: RevealOverlayState | null;
}

export interface HudCallbacks {
  onStartGame: (config: StartGameConfig) => void;
  onIntent: (intent: Intent) => void;
  onSelectTileMode: (side: Side | null) => void;
  onToggleSpeed: () => void;
  onToggleMute: () => void;
  onUiTab?: () => void;
  onSetSfxVolume: (value: number) => void;
  onSetBgmVolume: (value: number) => void;
  onToggleHaptics: () => void;
  onConfirmHandoff: () => void;
  onDismissLegBanner: () => void;
  onDismissBeginnerTip: () => void;
  onNewGame: () => void;
  onOnlineCreate: (name: string, avatarIdx: number) => void;
  onOnlineJoin: (code: string, name: string, avatarIdx: number) => void;
  onOnlineAddBot: () => void;
  onOnlineRemoveBot: (seatIndex: number) => void;
  onOnlineSetTimer: (sec: 0 | 15 | 20) => void;
  onOnlineStart: () => void;
  onOnlineLeave: () => void;
  onEmote: (id: string, text: string) => void;
  onThrowProp: (kind: PropKind) => void;
  onCopyInvite: (url: string) => void;
  onCameraPreset?: (preset: CameraPreset) => void;
  onCameraReset?: () => void;
  onCameraZoom?: (factor: number) => void;
  onToggleAutoFollow?: () => void;
  onRematch?: () => void;
  onCloseInspector?: () => void;
  onFocusInspector?: () => void;
  onSkipReveal?: () => void;
}

type DockMode = 'leg' | 'tile' | 'overall';
type OverallTarget = 'WINNER' | 'LOSER';

const COLORS: readonly RacingColor[] = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE'];
const THAI_COLOR: Record<CamelColor, string> = {
  RED: 'แดง',
  YELLOW: 'เหลือง',
  GREEN: 'เขียว',
  BLUE: 'ฟ้า',
  PURPLE: 'ม่วง',
  BLACK: 'ดำ',
  WHITE: 'ขาว',
};
const DIE_HEX: Record<CamelColor | 'GREY', string> = {
  RED: '#C8372D',
  YELLOW: '#F4B81A',
  GREEN: '#2F8B49',
  BLUE: '#2269A8',
  PURPLE: '#7E3C9E',
  BLACK: '#2B2630',
  WHITE: '#EDE4D1',
  GREY: '#767078',
};
const FAN_5 = [
  { rot: -8, y: 7, z: 1 },
  { rot: -4, y: 2, z: 2 },
  { rot: 0, y: 0, z: 3 },
  { rot: 4, y: 2, z: 4 },
  { rot: 8, y: 7, z: 5 },
] as const;

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function cleanName(name: string, idx: number, kind: string): string {
  const t = (name ?? '').trim();
  if (!t || /^P\d+$/i.test(t)) {
    if (kind === 'human' && idx === 0) return 'คุณ';
    return kind === 'human' ? `ผู้เล่น ${idx + 1}` : `บอท ${idx}`;
  }
  return t;
}

function pct(value: number): number {
  return Math.round(Math.max(0, Math.min(1, value)) * 100);
}

function tickerDotColor(text: string): string {
  if (text.includes('แดง')) return DIE_HEX.RED;
  if (text.includes('เหลือง')) return DIE_HEX.YELLOW;
  if (text.includes('เขียว')) return DIE_HEX.GREEN;
  if (text.includes('ฟ้า')) return DIE_HEX.BLUE;
  if (text.includes('ม่วง')) return DIE_HEX.PURPLE;
  if (text.includes('ดำ')) return DIE_HEX.BLACK;
  if (text.includes('ขาว')) return DIE_HEX.WHITE;
  return '#e7a528';
}

function shortActionText(text: string): string {
  if (text.includes('ทอยได้')) {
    const m = text.match(/ทอยได้\s*(\d+)\s*·\s*(\S+)/);
    return m ? `ทอย ${m[2]} ${m[1]}` : 'ทอยเต๋า';
  }
  if (text.includes('หยิบเต็ง')) {
    const m = text.match(/หยิบเต็ง\s*(\S+)\s*มูลค่า\s*(\d+)/);
    return m ? `เต็ง ${m[1]} ${m[2]}` : 'หยิบเต็ง';
  }
  if (text.includes('วางไทล์')) return text.includes('เชียร์') ? 'วางไทล์เชียร์' : 'วางไทล์โห่';
  if (text.includes('ย้ายไทล์')) return 'ย้ายไทล์';
  if (text.includes('แทงแชมป์')) return 'แทงแชมป์';
  if (text.includes('แทงที่โหล่')) return 'แทงบ๊วย';
  if (text.includes('เหยียบไทล์')) return text.includes('+1') ? 'ไทล์เชียร์' : 'ไทล์โห่';
  if (text.includes('จบรอบเล็ก')) return 'จบรอบเล็ก';
  if (text.includes('เข้าเส้นชัย')) return 'เข้าเส้นชัย';
  return text.slice(0, 14);
}

/** v6.2 glossary lock: "ขา" is never used as a round noun in the UI. */
export const GLOSSARY = {
  smallRound: 'รอบเล็ก',
  bigRound: 'รอบใหญ่',
  tabLeg: 'รอบเล็ก',
  tabTile: 'ไทล์',
  tabOverall: 'รอบใหญ่',
  legEndTitle: (leg: number): string => `จบรอบเล็กที่ ${leg}`,
  legContinue: 'รอบเล็กถัดไป ➔',
  playAgain: 'เล่นรอบใหญ่ใหม่ ↻',
  home: 'หน้าหลัก',
} as const;

export class OasisHud {
  private readonly root: HTMLElement;
  private readonly cb: HudCallbacks;

  private readonly hudEl: HTMLElement;
  private readonly topEl: HTMLElement;
  private readonly alertsEl: HTMLElement;
  private readonly cutinEl: HTMLElement;
  private readonly dockEl: HTMLElement;
  private readonly cameraEl: HTMLElement;
  private readonly inspectorEl: HTMLElement;
  private readonly startEl: HTMLElement;
  private readonly settingsEl: HTMLElement;
  private readonly historyEl: HTMLElement;
  private readonly handoffEl: HTMLElement;
  private readonly rulesEl: HTMLElement;
  private readonly revealEl: HTMLElement;
  private readonly gameOverEl: HTMLElement;
  private readonly lobbyEl: HTMLElement;
  private readonly partyEl: HTMLElement;

  private vm: HudViewModel | null = null;
  private mode: DockMode = 'leg';
  private overallTarget: OverallTarget = 'WINNER';
  private startVisible = true;
  private settingsOpen = false;
  private historyOpen = false;

  private setupMode: SetupMode = 'solo';
  private setupPlayers = 4;
  private setupBot: BotLevel = 'normal';
  private setupKinds: SeatMode[] = ['human', 'bot', 'bot', 'bot'];
  private setupNames: string[] = ['คุณ', 'บอท 1', 'บอท 2', 'บอท 3'];
  private onlineName = '';
  private onlineAvatar = 0;
  private joinCode = '';
  private cutInKey = '';
  private cutInRenderSeq = 0;
  private pickedCamel: RacingColor | null = null;
  private pickedTimer: number | null = null;
  private emoteOpen = false;
  private cameraMobileOpen = false;
  private camHintDismissed = (() => {
    try { return typeof window !== 'undefined' && window.localStorage.getItem('camelup_oasis_cam_hint_v8') === '1'; }
    catch { return true; }
  })();
  private emoteCooldownUntil = 0;

  private audioState: HudAudioState = { muted: false, sfxVol: 0.72, bgmVol: 0.42, haptics: true };

  private legKey: string | null = null;
  private dismissedLegKey: string | null = null;
  private legTimer: number | null = null;
  private lastShakeSeq = 0;
  private wasBusy = false;
  private busyGuardUntil = 0;
  private guardTimer: number | null = null;
  private readonly htmlCache = new WeakMap<HTMLElement, string>();

  private setHtml(el: HTMLElement, html: string): void {
    if (this.htmlCache.get(el) === html) return;
    this.htmlCache.set(el, html);
    el.innerHTML = html;
  }

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.cb = callbacks;

    this.hudEl = document.createElement('div');
    this.hudEl.className = 'oasis-hud-root oasis-hud';

    this.topEl = document.createElement('header');
    this.topEl.className = 'oasis-top-wrap';

    this.alertsEl = document.createElement('div');
    this.alertsEl.className = 'oasis-mid-alerts';

    this.cutinEl = document.createElement('div');
    this.cutinEl.className = 'oasis-cutin-layer';

    this.dockEl = document.createElement('section');
    this.dockEl.className = 'oasis-bottom-dock';

    this.cameraEl = document.createElement('aside');
    this.cameraEl.className = 'oasis-camera-rail is-hidden';
    this.cameraEl.setAttribute('data-testid', 'camera-controls');
    this.cameraEl.setAttribute('aria-label', 'ควบคุมมุมกล้อง');

    this.inspectorEl = document.createElement('div');
    this.inspectorEl.className = 'oasis-inspector-layer is-hidden';

    this.startEl = document.createElement('div');
    this.startEl.className = 'oasis-overlay';

    this.settingsEl = document.createElement('div');
    this.settingsEl.className = 'oasis-overlay is-hidden';

    this.historyEl = document.createElement('div');
    this.historyEl.className = 'oasis-overlay is-history is-hidden';

    this.handoffEl = document.createElement('div');
    this.handoffEl.className = 'oasis-overlay is-privacy is-hidden';

    this.rulesEl = document.createElement('div');
    this.rulesEl.className = 'oasis-overlay is-hidden';

    this.revealEl = document.createElement('div');
    this.revealEl.className = 'oasis-overlay is-reveal is-hidden';

    this.gameOverEl = document.createElement('div');
    this.gameOverEl.className = 'oasis-overlay is-hidden';

    this.lobbyEl = document.createElement('div');
    this.lobbyEl.className = 'oasis-overlay is-lobby is-hidden';

    this.partyEl = document.createElement('aside');
    this.partyEl.className = 'oasis-party-rail is-hidden';

    this.hudEl.append(
      this.topEl,
      this.alertsEl,
      this.cutinEl,
      this.dockEl,
      this.cameraEl,
      this.inspectorEl,
      this.partyEl,
      this.startEl,
      this.lobbyEl,
      this.settingsEl,
      this.historyEl,
      this.handoffEl,
      this.rulesEl,
      this.revealEl,
      this.gameOverEl,
    );
    this.root.innerHTML = '';
    this.root.appendChild(this.hudEl);

    this.bindEvents();
    this.renderStart();
    this.renderRules();
    // v6.2 Blocker Fix: fetch + decode every animated Cut-in BEFORE gameplay starts
    // so cutin-boo (and friends) never flash as a dark un-decoded box.
    void preloadCutInArt();
  }

  /** Debug/test surface: live state of the preloaded Cut-in images. */
  public cutInPreloadInfo(): Record<CutInArtKind, { src: string; complete: boolean; naturalWidth: number; decoded: boolean }> {
    return cutInArtStatus();
  }

  public showStartModal(visible: boolean): void {
    this.startVisible = visible;
    this.startEl.classList.toggle('is-hidden', !visible);
    if (visible) this.renderStart();
    if (this.vm) {
      this.renderTop(this.vm);
      this.renderDock(this.vm);
      this.renderCamera(this.vm);
      this.renderInspector(this.vm);
      this.renderParty(this.vm);
    }
  }

  /** Deep-link landing (`?room=CODE`): open the online tab with the code filled in. */
  public prefillJoin(code: string, name: string, avatarIdx: number): void {
    this.setupMode = 'online';
    this.joinCode = code.toUpperCase();
    if (name) this.onlineName = name;
    if (Number.isInteger(avatarIdx) && avatarIdx >= 0 && avatarIdx < 6) this.onlineAvatar = avatarIdx;
    this.showStartModal(true);
  }

  public render(vm: HudViewModel): void {
    this.vm = vm;
    this.audioState = { ...vm.audio };
    if (vm.online) {
      // Online rooms own the screen: the setup modal is never part of the flow.
      this.startVisible = false;
      this.startEl.classList.add('is-hidden');
      this.settingsEl.classList.add('is-hidden');
    }
    if (vm.tileSide !== null && this.mode !== 'tile') this.mode = 'tile';

    if (vm.shakeSeq !== this.lastShakeSeq) {
      this.lastShakeSeq = vm.shakeSeq;
      this.hudEl.classList.remove('is-shaking');
      void this.hudEl.offsetWidth;
      this.hudEl.classList.add('is-shaking');
    }

    if (vm.legBanner) {
      const key = `${vm.legBanner.leg}:${vm.legBanner.ranking.join(',')}`;
      if (key !== this.legKey) {
        this.legKey = key;
        this.dismissedLegKey = null;
        if (this.legTimer !== null) { window.clearTimeout(this.legTimer); this.legTimer = null; }
      }
    } else {
      this.legKey = null;
      this.dismissedLegKey = null;
      if (this.legTimer !== null) {
        window.clearTimeout(this.legTimer);
        this.legTimer = null;
      }
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (vm.busy) {
      this.wasBusy = true;
      this.busyGuardUntil = 0;
      if (this.guardTimer !== null) {
        window.clearTimeout(this.guardTimer);
        this.guardTimer = null;
      }
    } else if (this.wasBusy) {
      this.wasBusy = false;
      this.busyGuardUntil = nowMs + 180;
      if (this.guardTimer !== null) window.clearTimeout(this.guardTimer);
      this.guardTimer = window.setTimeout(() => {
        this.guardTimer = null;
        this.busyGuardUntil = 0;
        if (this.vm) {
          this.renderDock(this.vm);
          this.renderInspector(this.vm);
        }
      }, 180);
    }

    this.hudEl.classList.toggle('is-cinematic', vm.busy);
    this.dockEl.classList.toggle('is-cinematic', vm.busy);
    this.renderTop(vm);
    this.renderAlerts(vm);
    this.renderCutIn(vm);
    this.renderDock(vm);
    this.renderCamera(vm);
    this.renderInspector(vm);
    this.renderParty(vm);
    this.renderLobby(vm);
    this.renderHandoff(vm);
    this.renderReveal(vm);
    this.renderGameOver(vm);
    if (this.historyOpen) this.renderHistory(vm);
  }

  private canAct(): boolean {
    const vm = this.vm;
    if (!vm || vm.busy || this.startVisible || vm.state.phase === 'GAME_OVER') return false;
    const seat = vm.seats[vm.state.activeIdx];
    if (!seat || seat.kind !== 'human' || vm.handoffFor) return false;
    if (vm.playMode === 'online') return seat.playerId === vm.viewerPlayerId;
    return true;
  }

  private canActNow(): boolean {
    if (!this.canAct()) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return now >= this.busyGuardUntil;
  }

  private ensureSetupArrays(): void {
    const size = this.setupPlayers;
    const kinds = this.setupKinds;
    const names = this.setupNames;
    this.setupKinds = Array.from({ length: size }, (_, i) => kinds[i] ?? (i === 0 ? 'human' : 'bot'));
    this.setupNames = Array.from({ length: size }, (_, i) => names[i] ?? this.defaultName(i, this.setupKinds[i]));
    if (!this.setupKinds.includes('human')) this.setupKinds[0] = 'human';
  }

  private defaultName(idx: number, kind: SeatMode): string {
    if (kind === 'human') return idx === 0 ? 'คุณ' : `ผู้เล่น ${idx + 1}`;
    return `บอท ${idx}`;
  }

  private applySetupMode(mode: SetupMode): void {
    this.setupMode = mode;
    if (mode === 'online') {
      this.renderStart();
      return;
    }
    for (let i = 0; i < this.setupPlayers; i += 1) {
      const wasDefault = /^(คุณ|ผู้เล่น \d+|บอท \d+)$/.test(this.setupNames[i] ?? '');
      if (mode === 'solo') {
        this.setupKinds[i] = i === 0 ? 'human' : 'bot';
      } else {
        this.setupKinds[i] = 'human';
      }
      if (wasDefault) this.setupNames[i] = this.defaultName(i, this.setupKinds[i]);
    }
    this.renderStart();
  }

  private bindEvents(): void {
    this.hudEl.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
      if (!el) return;
      const act = el.dataset.action;

      if (act === 'toggle-speed') this.cb.onToggleSpeed();
      else if (act === 'toggle-mute') this.cb.onToggleMute();
      else if (act === 'open-settings') {
        this.settingsOpen = true;
        this.renderSettings();
        this.settingsEl.classList.remove('is-hidden');
      } else if (act === 'close-settings') {
        this.settingsOpen = false;
        this.settingsEl.classList.add('is-hidden');
      } else if (act === 'open-history') {
        this.historyOpen = true;
        if (this.vm) this.renderHistory(this.vm);
        this.historyEl.classList.remove('is-hidden');
      } else if (act === 'close-history') {
        this.historyOpen = false;
        this.historyEl.classList.add('is-hidden');
      } else if (act === 'toggle-haptics') {
        const supported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
        if (supported) {
          this.audioState.haptics = !this.audioState.haptics;
          this.cb.onToggleHaptics();
          const btn = this.settingsEl.querySelector<HTMLElement>('[data-testid="haptics-toggle"]');
          if (btn) {
            btn.classList.toggle('is-on', this.audioState.haptics);
            btn.setAttribute('aria-pressed', String(this.audioState.haptics));
            const stateEl = btn.querySelector<HTMLElement>('[data-haptics-state]');
            if (stateEl) stateEl.textContent = this.audioState.haptics ? 'เปิด' : 'ปิด';
          }
        }
      } else if (act === 'open-rules' || act === 'open-howto') {
        this.settingsEl.classList.add('is-hidden');
        this.rulesEl.classList.remove('is-hidden');
      } else if (act === 'close-rules') this.rulesEl.classList.add('is-hidden');
      else if (act === 'dismiss-leg') {
        if (this.legKey) this.dismissedLegKey = this.legKey;
        this.cb.onDismissLegBanner();
      } else if (act === 'dismiss-tip') {
        this.cb.onDismissBeginnerTip();
      } else if (act === 'set-mode') {
        const next = (el.dataset.mode ?? 'leg') as DockMode;
        this.mode = next;
        this.cb.onUiTab?.();
        if (next === 'tile') this.cb.onSelectTileMode(this.vm?.tileSide ?? 'CHEER');
        else this.cb.onSelectTileMode(null);
        if (this.vm) this.renderDock(this.vm);
      } else if (act === 'roll') {
        if (!this.canActNow()) return;
        this.cb.onSelectTileMode(null);
        this.cb.onIntent({ type: 'ROLL' });
      } else if (act === 'leg-bet') {
        if (!this.canActNow()) return;
        const camel = el.dataset.camel as RacingColor;
        this.pickedCamel = camel;
        if (this.pickedTimer !== null) window.clearTimeout(this.pickedTimer);
        this.pickedTimer = window.setTimeout(() => {
          this.pickedTimer = null;
          this.pickedCamel = null;
          if (this.vm) this.renderDock(this.vm);
        }, 650);
        if (this.vm) this.renderDock(this.vm);
        this.cb.onSelectTileMode(null);
        this.cb.onIntent({ type: 'TAKE_LEG_BET', camel });
      } else if (act === 'tile-side') {
        if (!this.canActNow()) return;
        const side = el.dataset.side as Side;
        this.cb.onSelectTileMode(side);
      } else if (act === 'overall-target') {
        this.overallTarget = (el.dataset.target as OverallTarget) ?? 'WINNER';
        if (this.vm) this.renderDock(this.vm);
      } else if (act === 'overall-bet') {
        if (!this.canActNow()) return;
        const camel = el.dataset.camel as RacingColor;
        this.cb.onSelectTileMode(null);
        this.cb.onIntent({ type: 'PLACE_OVERALL', category: this.overallTarget, camel });
      } else if (act === 'setup-mode') {
        const val = el.dataset.val;
        this.applySetupMode(val === 'passplay' ? 'passplay' : val === 'online' ? 'online' : 'solo');
      } else if (act === 'setup-players') {
        this.setupPlayers = Number(el.dataset.val) || 4;
        this.ensureSetupArrays();
        this.renderStart();
      } else if (act === 'setup-bot') {
        this.setupBot = el.dataset.val === 'easy' ? 'easy' : el.dataset.val === 'hard' ? 'hard' : 'normal';
        this.renderStart();
      } else if (act === 'setup-kind') {
        const idx = Number(el.dataset.idx);
        const next: SeatMode = el.dataset.val === 'bot' ? 'bot' : 'human';
        if (Number.isInteger(idx) && idx >= 0 && idx < this.setupPlayers) {
          if (next === 'bot' && this.setupKinds.filter((k) => k === 'human').length <= 1 && this.setupKinds[idx] === 'human') return;
          const wasDefault = /^(คุณ|ผู้เล่น \d+|บอท \d+)$/.test(this.setupNames[idx] ?? '');
          this.setupKinds[idx] = next;
          if (wasDefault) this.setupNames[idx] = this.defaultName(idx, next);
          this.renderStart();
        }
      } else if (act === 'start-game') {
        if (!this.setupKinds.includes('human')) this.setupKinds[0] = 'human';
        const names = this.setupNames.map((n, i) => {
          const t = (n ?? '').trim();
          return t || this.defaultName(i, this.setupKinds[i]);
        });
        this.showStartModal(false);
        this.cb.onStartGame({
          playerCount: this.setupPlayers,
          kinds: this.setupKinds.slice(0, this.setupPlayers),
          botLevel: this.setupBot,
          playerNames: names,
        });
      } else if (act === 'confirm-handoff') {
        this.cb.onConfirmHandoff();
      } else if (act === 'new-game') {
        this.settingsEl.classList.add('is-hidden');
        this.rulesEl.classList.add('is-hidden');
        this.cb.onNewGame();
      } else if (act === 'rematch') {
        this.settingsEl.classList.add('is-hidden');
        this.rulesEl.classList.add('is-hidden');
        if (this.cb.onRematch) this.cb.onRematch();
        else this.cb.onNewGame();
      } else if (act === 'cam-preset') {
        const preset = el.dataset.preset;
        if (preset === 'overview' || preset === 'topdown' || preset === 'cinematic') {
          this.cb.onCameraPreset?.(preset);
        }
      } else if (act === 'cam-reset') {
        this.cb.onCameraReset?.();
      } else if (act === 'cam-follow') {
        this.cb.onToggleAutoFollow?.();
      } else if (act === 'cam-zoom') {
        const dir = el.dataset.dir;
        this.cb.onCameraZoom?.(dir === 'in' ? 0.84 : 1.19);
      } else if (act === 'cam-toggle') {
        this.cameraMobileOpen = !this.cameraMobileOpen;
        if (this.vm) this.renderCamera(this.vm);
      } else if (act === 'dismiss-cam-hint') {
        this.camHintDismissed = true;
        try { window.localStorage.setItem('camelup_oasis_cam_hint_v8', '1'); } catch { /* ignore */ }
        if (this.vm) this.renderCamera(this.vm);
      } else if (act === 'close-inspector') {
        this.cb.onCloseInspector?.();
      } else if (act === 'inspector-focus') {
        this.cb.onFocusInspector?.();
      } else if (act === 'skip-reveal') {
        this.cb.onSkipReveal?.();
      } else if (act === 'online-avatar') {
        const idx = Number(el.dataset.idx);
        if (Number.isInteger(idx) && idx >= 0 && idx < 6) {
          this.onlineAvatar = idx;
          this.renderStart();
        }
      } else if (act === 'online-create') {
        this.cb.onOnlineCreate(this.onlineName.trim() || 'คุณ', this.onlineAvatar);
      } else if (act === 'online-join') {
        const code = normalizeRoomCode(this.joinCode) ?? this.joinCode;
        this.cb.onOnlineJoin(code, this.onlineName.trim() || 'คุณ', this.onlineAvatar);
      } else if (act === 'copy-invite') {
        const url = this.vm?.online?.inviteUrl;
        if (url) this.cb.onCopyInvite(url);
      } else if (act === 'online-add-bot') {
        this.cb.onOnlineAddBot();
      } else if (act === 'online-remove-bot') {
        const idx = Number(el.dataset.idx);
        if (Number.isInteger(idx)) this.cb.onOnlineRemoveBot(idx);
      } else if (act === 'online-timer') {
        const sec = Number(el.dataset.val);
        this.cb.onOnlineSetTimer(sec === 15 ? 15 : sec === 20 ? 20 : 0);
      } else if (act === 'online-start') {
        this.cb.onOnlineStart();
      } else if (act === 'online-leave') {
        this.cb.onOnlineLeave();
      } else if (act === 'emote-toggle') {
        this.emoteOpen = !this.emoteOpen;
        if (this.vm) this.renderParty(this.vm);
      } else if (act === 'emote') {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (now < this.emoteCooldownUntil) return;
        const emote = EMOTES.find((e) => e.id === el.dataset.id);
        if (!emote) return;
        this.emoteCooldownUntil = now + EMOTE_COOLDOWN_MS;
        this.emoteOpen = false;
        this.cb.onEmote(emote.id, `${emote.glyph} ${emote.label}`);
        if (this.vm) this.renderParty(this.vm);
      } else if (act === 'throw-prop') {
        const kind = el.dataset.kind;
        if (kind === 'tomato' || kind === 'coin' || kind === 'fire') {
          this.emoteOpen = false;
          this.cb.onThrowProp(kind);
          if (this.vm) this.renderParty(this.vm);
        }
      }
    });

    // Tapping anywhere outside the Party Sheet (including the 3D canvas) closes it.
    document.addEventListener('pointerdown', (e) => {
      if (!this.emoteOpen) return;
      const target = e.target as Element | null;
      if (target?.closest?.('.oasis-party-sheet') || target?.closest?.('[data-action="emote-toggle"]')) return;
      this.emoteOpen = false;
      if (this.vm) this.renderParty(this.vm);
    }, true);

    this.hudEl.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement | null;
      if (!el) return;
      if (el.dataset.nameIdx !== undefined) {
        const idx = Number(el.dataset.nameIdx);
        if (Number.isInteger(idx) && idx >= 0 && idx < this.setupPlayers) {
          this.setupNames[idx] = el.value;
        }
        return;
      }
      if (el.dataset.onlineName !== undefined) {
        this.onlineName = el.value;
        return;
      }
      if (el.dataset.joinCode !== undefined) {
        this.joinCode = el.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
        return;
      }
      if (el.dataset.setting === 'sfx') {
        const v = Number(el.value) / 100;
        this.audioState.sfxVol = v;
        this.cb.onSetSfxVolume(v);
        const label = this.settingsEl.querySelector<HTMLElement>('[data-label="sfx"]');
        if (label) label.textContent = `${pct(v)}%`;
      } else if (el.dataset.setting === 'bgm') {
        const v = Number(el.value) / 100;
        this.audioState.bgmVol = v;
        this.cb.onSetBgmVolume(v);
        const label = this.settingsEl.querySelector<HTMLElement>('[data-label="bgm"]');
        if (label) label.textContent = `${pct(v)}%`;
      }
    });

    window.addEventListener('resize', () => this.syncCameraRailOffset(), { passive: true });
  }

  private renderTop(vm: HudViewModel): void {
    const activeIdx = vm.state.activeIdx;
    const activeSeat = vm.seats[activeIdx];
    // v6.2: "ตาคุณ" is collapsed into a glowing frame around the active player's
    // name/avatar (and the roll button) instead of a floating pill.
    const myTurnGlow = !this.startVisible && vm.state.phase !== 'GAME_OVER' && !vm.busy && !vm.handoffFor
      && Boolean(activeSeat && activeSeat.kind === 'human')
      && (vm.playMode !== 'online' || activeSeat?.playerId === vm.viewerPlayerId);
    const seatsHtml = vm.seats
      .map((seat, idx) => {
        const player = vm.state.players[idx];
        const coins = player ? player.money : 3;
        const name = cleanName(seat.name, idx, seat.kind);
        const activeCls = idx === activeIdx ? ' is-active' : '';
        const glowCls = idx === activeIdx && myTurnGlow ? ' is-turn-glow' : '';
        const pub = vm.publicAssets?.[idx];
        let publicHtml = '';
        if (pub && (pub.legBets.length > 0 || pub.tileOnBoardSpace !== null)) {
          const shown = pub.legBets.slice(0, 4);
          const extra = pub.legBets.length - shown.length;
          const ticketsHtml = shown
            .map((b) => `<span class="oasis-pub-ticket${b.camel === 'YELLOW' ? ' is-yellow' : ''}" style="--pub-col:${DIE_HEX[b.camel]}" title="ตั๋วรอบเล็กสี${THAI_COLOR[b.camel]} มูลค่า ${b.value}">${b.value}</span>`)
            .join('');
          const moreHtml = extra > 0 ? `<span class="oasis-pub-more">+${extra}</span>` : '';
          const tileHtml = pub.tileOnBoardSpace !== null && pub.tileSide
            ? `<span class="oasis-pub-tile is-${pub.tileSide.toLowerCase()}" title="วางไทล์ช่อง ${pub.tileOnBoardSpace}">${pub.tileSide === 'CHEER' ? '🌴' : '🌵'}${pub.tileOnBoardSpace}</span>`
            : '';
          publicHtml = `<div class="oasis-seat-public" data-testid="seat-public-${idx}">${ticketsHtml}${moreHtml}${tileHtml}</div>`;
        }
        return `<div class="oasis-seat${activeCls}${glowCls}" data-seat-color="${idx % 4}" data-testid="seat-${idx}">
          <div class="oasis-seat-pointer"></div>
          <div class="oasis-avatar-frame">
            <div class="oasis-avatar-ring">${createAvatarArtHtml(idx, name)}</div>
            <span class="oasis-coin-badge">${coins}</span>
          </div>
          <span class="oasis-seat-name">${esc(name)}</span>
          ${publicHtml}
        </div>`;
      })
      .join('');

    // v6.2 (image 1): standings bar + brown dice bar are removed entirely; players
    // read the ranking from the 3D board. Only top-left players and top-right tools remain.
    this.setHtml(this.topEl, `
      <div class="oasis-top-bar" data-players="${vm.seats.length}" data-testid="topbar">
        <div class="oasis-avatars-row">${seatsHtml}</div>
        <div class="oasis-utility-group">
          <button type="button" class="oasis-icon-btn oasis-util-primary${vm.speed === 2 ? ' is-on' : ''}" data-action="toggle-speed" aria-label="ปรับความเร็ว">
            ${UI_ICONS.speed}<span class="oasis-speed-badge">${vm.speed}x</span>
          </button>
          <button type="button" class="oasis-icon-btn oasis-util-secondary${!vm.audio.muted ? ' is-on' : ''}" data-action="toggle-mute" aria-label="เปิดหรือปิดเสียง">
            ${vm.audio.muted ? UI_ICONS.soundOff : UI_ICONS.soundOn}
          </button>
          <button type="button" class="oasis-icon-btn oasis-util-primary" data-action="open-history" data-testid="history-btn" aria-label="ประวัติการเล่น">
            ${UI_ICONS.history}
          </button>
          <button type="button" class="oasis-icon-btn oasis-util-secondary" data-action="open-rules" data-testid="rules-btn" aria-label="วิธีเล่น">
            ${UI_ICONS.help}
          </button>
          <button type="button" class="oasis-icon-btn oasis-util-primary" data-action="open-settings" data-testid="settings-btn" aria-label="ตั้งค่าและวิธีเล่น">
            ${UI_ICONS.menuGear}
          </button>
        </div>
      </div>`);
  }

  private mountCutIn(cut: CutInData, img: HTMLImageElement): void {
    const label = CUTIN_SHORT_LABELS[cut.kind];
    this.cutinEl.innerHTML = '';
    const card = document.createElement('div');
    card.className = `oasis-cutin is-${cut.kind}`;
    card.dataset.kind = cut.kind;
    card.setAttribute('data-testid', 'oasis-cutin');
    card.setAttribute('role', 'status');
    card.setAttribute('aria-live', 'polite');
    card.style.setProperty('--cutin-accent', cut.accent);
    const copy = document.createElement('div');
    copy.className = 'oasis-cutin-copy';
    const sub = document.createElement('div');
    sub.className = 'oasis-cutin-sub';
    sub.textContent = label;
    copy.appendChild(sub);
    const wrap = document.createElement('div');
    wrap.className = 'oasis-cutin-art-wrap';
    img.className = 'oasis-cutin-art';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.draggable = false;
    if (img.parentElement) img.parentElement.removeChild(img);
    wrap.appendChild(img);
    card.append(copy, wrap);
    this.cutinEl.appendChild(card);
    this.cutinEl.classList.add('is-visible');
  }

  private renderCutIn(vm: HudViewModel): void {
    const cut = vm.cutIn;
    if (cut) {
      // Anchor just beneath the top HUD (names/coins + tools), never mid-board.
      const hudBottom = this.topEl.getBoundingClientRect().bottom;
      if (hudBottom > 0) this.cutinEl.style.top = `${Math.round(hudBottom + 4)}px`;
    }
    const key = cut ? `${cut.kind}\u0001${cut.accent}` : '';
    if (key === this.cutInKey) return;
    this.cutInKey = key;
    const seq = ++this.cutInRenderSeq;
    if (!cut) {
      this.cutinEl.classList.remove('is-visible');
      this.cutinEl.innerHTML = '';
      return;
    }
    // Only ever mount an <img> that has finished fetch + decode(): never a dark box.
    const ready = getPreloadedCutInArt(cut.kind);
    if (ready) {
      this.mountCutIn(cut, ready);
      return;
    }
    this.cutinEl.classList.remove('is-visible');
    this.cutinEl.innerHTML = '';
    void ensureCutInArt(cut.kind).then((img) => {
      if (seq !== this.cutInRenderSeq) return;
      const current = this.vm?.cutIn;
      if (!current || current.kind !== cut.kind || !img || !img.complete || img.naturalWidth <= 0) return;
      this.mountCutIn(current, img);
    });
  }

  private renderAlerts(vm: HudViewModel): void {
    const parts: string[] = [];
    // v6.2 (image 9): the dice callout capsule is gone; the 3D scene now floats
    // +1/+2/+3 numbers above the camel with sand dust on landing.
    if (vm.toast) {
      parts.push(`<div class="oasis-toast">${esc(vm.toast)}</div>`);
    }

    const hasToast = Boolean(vm.toast);
    const hasLeg = Boolean(vm.legBanner && this.legKey && this.dismissedLegKey !== this.legKey);
    const bubbleKey = Object.keys(vm.speechBubbles)[0];
    let bubbleInfo: { idx: number; name: string; text: string } | null = null;
    if (bubbleKey !== undefined) {
      const bubbleIdx = Number(bubbleKey);
      const seat = vm.seats[bubbleIdx];
      const text = vm.speechBubbles[bubbleIdx];
      if (seat && text) {
        bubbleInfo = { idx: bubbleIdx, name: cleanName(seat.name, bubbleIdx, seat.kind), text };
      }
    }

    // Fast in-place update when only the speech bubble is mounted so active
    // speech pills never detach from the DOM when a bot speaks right after.
    if (!hasToast && !hasLeg && bubbleInfo) {
      const existing = this.alertsEl.querySelector<HTMLElement>('[data-testid="speech-bubble"]');
      if (existing && this.alertsEl.children.length === 1) {
        existing.dataset.seat = String(bubbleInfo.idx);
        const nameEl = existing.querySelector<HTMLElement>('.oasis-speech-pill-name');
        const textEl = existing.querySelector<HTMLElement>('.oasis-speech-pill-text');
        if (nameEl && nameEl.textContent !== bubbleInfo.name) nameEl.textContent = bubbleInfo.name;
        if (textEl && textEl.textContent !== bubbleInfo.text) textEl.textContent = bubbleInfo.text;
        this.htmlCache.delete(this.alertsEl);
        return;
      }
    }

    if (bubbleInfo) {
      parts.push(`<div class="oasis-speech-pill" data-testid="speech-bubble" data-seat="${bubbleInfo.idx}">
        <span class="oasis-speech-pill-name">${esc(bubbleInfo.name)}</span>
        <span class="oasis-speech-pill-text">${esc(bubbleInfo.text)}</span>
      </div>`);
    }

    if (hasLeg && vm.legBanner) {
      const top2 = vm.legBanner.ranking.slice(0, 2);
      const podiumHtml = top2
        .map((c, i) => {
          const val = vm.legBanner?.camelPayouts?.[c] ?? 0;
          const coin = val > 0 ? `<span class="oasis-mini-coin">+${val}🪙</span>` : '';
          return `<div class="oasis-mini-slot is-rank-${i + 1}" data-camel="${c}">
            <div class="oasis-mini-step">
              ${i === 0 ? `<span class="oasis-mini-crown" aria-hidden="true">${LEADER_CROWN_ICON}</span>` : ''}
              <img class="oasis-mini-face" src="${CAMEL_ART_URLS[c]}" alt="อูฐสี${THAI_COLOR[c]}" draggable="false" decoding="async" />
            </div>
            <span class="oasis-mini-name">ที่ ${i + 1} · ${THAI_COLOR[c]}</span>
            ${coin}
          </div>`;
        })
        .join('');
      const payHtml = vm.legBanner.payouts
        .map((p) => {
          const cls = p.delta > 0 ? ' is-pos' : p.delta < 0 ? ' is-neg' : '';
          const sign = p.delta > 0 ? '+' : '';
          return `<span class="oasis-payout-pill${cls}">${esc(p.name)} ${sign}${p.delta}</span>`;
        })
        .join('');
      parts.push(`<div class="oasis-leg-banner is-mini-podium" data-testid="leg-banner">
        <div class="oasis-leg-banner-head">
          <span class="oasis-leg-banner-title">${UI_ICONS.crown} ${esc(GLOSSARY.legEndTitle(vm.legBanner.leg))} · แจกเหรียญ!</span>
        </div>
        <div class="oasis-mini-podium">${podiumHtml}</div>
        <div class="oasis-leg-payouts">${payHtml}</div>
        <button type="button" class="oasis-leg-continue-btn" data-action="dismiss-leg">${GLOSSARY.legContinue}</button>
      </div>`);
    }
    this.setHtml(this.alertsEl, parts.join(''));
  }

  private renderDock(vm: HudViewModel): void {
    const activeIdx = vm.state.activeIdx;
    const seat = vm.seats[activeIdx];
    const activeName = seat ? cleanName(seat.name, activeIdx, seat.kind) : 'คุณ';
    const isHuman = this.canActNow();
    const masked = this.startVisible || Boolean(vm.handoffFor);

    // "ส่งเครื่องให้ …" is a pass-the-device instruction. It may only appear in
    // local play when there are >1 humans and the handoff target is a human at this device.
    const humanCount = vm.seats.filter((s) => s.kind === 'human').length;
    const handoffTarget = vm.handoffFor
      ? vm.seats.find((s) => s.playerId === vm.handoffFor && s.kind === 'human') ?? null
      : null;
    const showHandoffWording = vm.playMode === 'local' && humanCount > 1 && handoffTarget !== null;

    // Whose secrets may this client draw? In online play the viewer is a fixed
    // player id; in local play the dock belongs to whoever holds the device.
    const myIdx = vm.viewerPlayerId
      ? vm.state.players.findIndex((p) => p.id === vm.viewerPlayerId)
      : activeIdx;
    const mySeat = myIdx >= 0 ? vm.seats[myIdx] : undefined;
    const myPlayer = myIdx >= 0 ? vm.state.players[myIdx] : undefined;
    const viewerIsMe = vm.viewerPlayerId === null || mySeat?.playerId === vm.viewerPlayerId;
    const myTurn = myIdx === activeIdx && mySeat?.kind === 'human';
    const ownSecrets = !masked && viewerIsMe && Boolean(mySeat && mySeat.kind === 'human') && Boolean(myPlayer);

    const waitingOnline = vm.playMode === 'online' && !myTurn && vm.state.phase !== 'GAME_OVER';
    const whoText = vm.state.phase === 'GAME_OVER'
      ? 'จบรอบใหญ่'
      : this.startVisible
        ? `รอบเล็กที่ ${vm.state.leg}`
        : showHandoffWording
          ? `ส่งเครื่องให้ ${activeName}`
          : waitingOnline
            ? `รอ ${activeName}`
            : myTurn
              ? 'ตาคุณ'
              : `ตาของ ${activeName}`;

    let stageHtml = '';
    if (this.mode === 'leg') {
      const ranked = rankRacing(vm.state);
      const leaderCamel = ranked.length > 0 ? ranked[0] : null;
      const rolledCount = Math.min(5, vm.state.revealed.length);
      const cardsHtml = COLORS.map((c, idx) => {
        const pile = vm.state.legBetPiles[c] ?? [];
        const topVal = pile.length > 0 ? pile[0] : null;
        const exhausted = topVal === null;
        const fan = FAN_5[idx];
        const disabled = !isHuman || exhausted;
        const isLeader = leaderCamel === c;
        const lastFive = topVal === 5 && pile.length === 1;
        const picked = this.pickedCamel === c;
        return `<button type="button" class="oasis-bet-card${isLeader ? ' is-leader' : ''}${lastFive ? ' is-last-five' : ''}${picked ? ' is-picked' : ''}" data-action="leg-bet" data-camel="${c}"
          style="--fan-rot:${fan.rot}deg;--fan-y:${fan.y}px;--fan-z:${fan.z}"
          ${disabled ? 'disabled' : ''} aria-label="รอบเล็กอูฐสี${THAI_COLOR[c]}">
          ${createCamelCardArtHtml({
            color: c,
            valueLabel: exhausted ? 'หมด' : String(topVal),
            remaining: pile.length,
            variant: 'leg',
            exhausted,
          })}
          ${isLeader ? `<span class="oasis-card-crown" aria-hidden="true">${LEADER_CROWN_ICON}</span>` : ''}
        </button>`;
      }).join('');

      const ticketsLeft = vm.state.pyramidTicketsLeft;
      const readyCls = isHuman && ticketsLeft > 0 ? ' is-ready' : '';
      const lastDieCls = rolledCount === 4 ? ' is-last-die' : '';
      stageHtml = `<div class="oasis-leg-dock">
        <div class="oasis-card-fan">${cardsHtml}</div>
        <button type="button" class="oasis-roll-btn${readyCls}${lastDieCls}" data-action="roll" ${!isHuman || ticketsLeft <= 0 ? 'disabled' : ''} data-testid="roll-btn" aria-label="ทอยเต๋า รับ 1 เหรียญ">
          ${UI_ICONS.pyramidRoll}
          <span class="oasis-roll-progress" data-testid="roll-progress" aria-label="เต๋าที่ออกแล้ว ${rolledCount} จาก 5">${rolledCount}/5</span>
          <span class="oasis-roll-reward" aria-label="รับ 1 เหรียญ">+1🪙</span>
          <span class="oasis-roll-label">ทอยเต๋า</span>
          <span class="oasis-roll-count">เหลือ ${ticketsLeft}</span>
        </button>
      </div>`;
    } else if (this.mode === 'tile') {
      const cheerSel = vm.tileSide === 'CHEER';
      const booSel = vm.tileSide === 'BOO';
      stageHtml = `<div class="oasis-tile-panel">
        <div class="oasis-tile-buttons">
          <button type="button" class="oasis-tile-btn is-cheer${cheerSel ? ' is-selected' : ''}" data-action="tile-side" data-side="CHEER" aria-label="วางไทล์เชียร์ +1" ${!isHuman ? 'disabled' : ''}>
            <span class="oasis-tile-emoji" aria-hidden="true">🌴</span><span class="oasis-tile-amount">+1</span><span class="oasis-tile-arrow" aria-hidden="true">➔</span>
          </button>
          <button type="button" class="oasis-tile-btn is-boo${booSel ? ' is-selected' : ''}" data-action="tile-side" data-side="BOO" aria-label="วางไทล์โห่ -1" ${!isHuman ? 'disabled' : ''}>
            <span class="oasis-tile-emoji" aria-hidden="true">🌵</span><span class="oasis-tile-amount">-1</span><span class="oasis-tile-arrow" aria-hidden="true">⬅</span>
          </button>
        </div>
      </div>`;
    } else {
      const hand = ownSecrets ? (myPlayer?.hand ?? []) : [];
      const winnerBetCount = vm.state.players.reduce(
        (sum, p) => sum + p.overall.filter((b) => b.category === 'WINNER').length,
        0,
      );
      const loserBetCount = vm.state.players.reduce(
        (sum, p) => sum + p.overall.filter((b) => b.category === 'LOSER').length,
        0,
      );
      const losing = this.overallTarget === 'LOSER';
      const emptyText = masked
        ? 'ซ่อนการ์ดลับไว้จนถึงตาของคุณ'
        : waitingOnline
          ? 'รอตาของคุณก่อนจึงจะทายรอบใหญ่ได้'
          : 'คุณลงการ์ดรอบใหญ่ครบทุกสีแล้ว';
      const cardsHtml = hand.length > 0
        ? hand.map((c, idx) => {
            const fan = FAN_5[idx % FAN_5.length];
            return `<button type="button" class="oasis-bet-card is-overall-card" data-action="overall-bet" data-camel="${c}" data-secret="1" data-mode="${losing ? 'loser' : 'winner'}"
              style="--fan-rot:${fan.rot}deg;--fan-y:${fan.y}px;--fan-z:${fan.z}"
              ${!isHuman ? 'disabled' : ''} aria-label="${losing ? 'ทายบ๊วย' : 'ทายแชมป์'}อูฐสี${THAI_COLOR[c]}">
              ${createCamelCardArtHtml({
                color: c,
                valueLabel: losing ? 'บ๊วย' : 'แชมป์',
                variant: losing ? 'overallLoser' : 'overallWinner',
              })}
            </button>`;
          }).join('')
        : `<div class="oasis-overall-empty">${emptyText}</div>`;

      stageHtml = `<div class="oasis-overall-panel ${losing ? 'is-loser-mode' : 'is-winner-mode'}">
        <div class="oasis-overall-toggle" role="group" aria-label="เลือกทายแชมป์หรือทายบ๊วย">
          <button type="button" class="oasis-overall-pill is-winner${!losing ? ' is-active' : ''}" data-action="overall-target" data-target="WINNER" aria-label="ทายแชมป์" aria-pressed="${!losing}">
            <span class="oasis-overall-icon" aria-hidden="true">${OVERALL_WINNER_ICON}</span>
            <span class="oasis-overall-count" data-testid="overall-winner-count">${winnerBetCount}</span>
          </button>
          <button type="button" class="oasis-overall-pill is-loser${losing ? ' is-active' : ''}" data-action="overall-target" data-target="LOSER" aria-label="ทายบ๊วย" aria-pressed="${losing}">
            <span class="oasis-overall-icon" aria-hidden="true">${OVERALL_LOSER_ICON}</span>
            <span class="oasis-overall-count" data-testid="overall-loser-count">${loserBetCount}</span>
          </button>
        </div>
        <div class="oasis-card-fan">${cardsHtml}</div>
      </div>`;
    }

    const heldChips: string[] = [];
    if (ownSecrets && myPlayer) {
      for (const b of myPlayer.legBets) {
        const label = `เต็งอูฐสี${THAI_COLOR[b.camel]} มูลค่า ${b.value}`;
        heldChips.push(`<span class="oasis-held-chip is-leg" style="--chip-color:${DIE_HEX[b.camel]}" title="${esc(label)}" aria-label="${esc(label)}"><span class="oasis-held-leg-dot" aria-hidden="true"></span><span>${b.value}</span></span>`);
      }
      if (myPlayer.tickets > 0) {
        heldChips.push(`<span class="oasis-held-chip is-ticket" title="ตั๋วพีระมิด ${myPlayer.tickets} ใบ" aria-label="ตั๋วพีระมิด ${myPlayer.tickets} ใบ">${UI_ICONS.pyramidRoll}<span>×${myPlayer.tickets}</span></span>`);
      }
      if (myPlayer.overall.length > 0) {
        heldChips.push(`<span class="oasis-held-chip is-overall" title="การ์ดลับ ${myPlayer.overall.length} ใบ" aria-label="การ์ดลับ ${myPlayer.overall.length} ใบ">${UI_ICONS.cardIcon}<span>×${myPlayer.overall.length}</span></span>`);
      }
    }

    // vm.history is newest-first (see oasisApp.ts), so index 0 is the latest entry.
    const latestEntry = vm.history.length > 0 ? vm.history[0] : null;
    const showAction = Boolean(latestEntry && !this.startVisible && (!vm.online || vm.online.phase === 'playing'))
      && latestEntry?.actorKind !== 'bot';
    const actionHtml = showAction && latestEntry
      ? `<span class="oasis-status-action" data-testid="action-ticker" title="${esc(latestEntry.text)}">
          <span class="oasis-ticker-dot" style="background:${tickerDotColor(latestEntry.text)}"></span>
          <span class="oasis-ticker-text">${esc(shortActionText(latestEntry.text))}</span>
        </span>`
      : '';

    // v6.2: on your own turn the floating "ตาคุณ" pill is collapsed into a glowing
    // frame around the active seat name + roll button; other turns keep the pill.
    const collapseTurnPill = myTurn && !masked;
    const showPill = !collapseTurnPill && !this.startVisible && vm.state.phase !== 'GAME_OVER';
    const pillHtml = showPill
      ? `<div class="oasis-status-pill" data-testid="status-pill" role="status" title="รอบเล็กที่ ${vm.state.leg}">
          <span class="oasis-status-who">${esc(whoText)}</span>
          ${actionHtml}
        </div>`
      : '';
    const chipsRowHtml = heldChips.length > 0
      ? `<div class="oasis-held-row" data-testid="held-row"><span class="oasis-status-chips" aria-label="การ์ดและตั๋วในมือ">${heldChips.join('')}</span></div>`
      : '';

    const online = vm.online;
    const timerHtml = online && online.phase === 'playing' && online.turnTotalMs > 0 && online.turnRemainingMs !== null
      ? `<div class="oasis-turn-timer" data-testid="turn-timer" data-remaining="${online.turnRemainingMs}">
          <span class="oasis-turn-timer-bar" style="width:${Math.round(Math.max(0, Math.min(1, online.turnRemainingMs / online.turnTotalMs)) * 100)}%"></span>
          <span class="oasis-turn-timer-text">${Math.ceil(online.turnRemainingMs / 1000)} วิ</span>
        </div>`
      : '';

    const tabButton = (mode: DockMode, label: string, icon: string): string => {
      const active = this.mode === mode;
      return `<button type="button" class="oasis-mode-tab${active ? ' is-active' : ''}" data-action="set-mode" data-mode="${mode}" aria-label="${label}" aria-pressed="${active}" title="${label}">
        <span class="oasis-tab-icon" aria-hidden="true">${icon}</span><span class="oasis-tab-label">${label}</span>
      </button>`;
    };
    const tabsHtml = `<div class="oasis-mode-tabs" role="group" aria-label="โหมดการเล่น">
      ${tabButton('leg', GLOSSARY.tabLeg, UI_ICONS.tabLeg)}
      ${tabButton('tile', GLOSSARY.tabTile, UI_ICONS.tabTile)}
      ${tabButton('overall', GLOSSARY.tabOverall, UI_ICONS.tabOverall)}
    </div>`;

    const statusInner = `${pillHtml}${timerHtml}${tabsHtml}${chipsRowHtml}`;
    if (this.mode === 'leg') {
      const statusStrip = this.dockEl.querySelector<HTMLElement>('.oasis-status-strip');
      const cardFan = this.dockEl.querySelector<HTMLElement>('.oasis-leg-dock .oasis-card-fan');
      const rollBtn = this.dockEl.querySelector<HTMLButtonElement>('[data-testid="roll-btn"]');
      if (statusStrip && cardFan && rollBtn) {
        this.setHtml(statusStrip, statusInner);
        const ranked = rankRacing(vm.state);
        const leaderCamel = ranked.length > 0 ? ranked[0] : null;
        const rolledCount = Math.min(5, vm.state.revealed.length);
        const ticketsLeft = vm.state.pyramidTicketsLeft;
        const cardsInner = COLORS.map((c, idx) => {
          const pile = vm.state.legBetPiles[c] ?? [];
          const topVal = pile.length > 0 ? pile[0] : null;
          const exhausted = topVal === null;
          const fan = FAN_5[idx];
          const disabled = !isHuman || exhausted;
          const isLeader = leaderCamel === c;
          const lastFive = topVal === 5 && pile.length === 1;
          const picked = this.pickedCamel === c;
          return `<button type="button" class="oasis-bet-card${isLeader ? ' is-leader' : ''}${lastFive ? ' is-last-five' : ''}${picked ? ' is-picked' : ''}" data-action="leg-bet" data-camel="${c}"
            style="--fan-rot:${fan.rot}deg;--fan-y:${fan.y}px;--fan-z:${fan.z}"
            ${disabled ? 'disabled' : ''} aria-label="รอบเล็กอูฐสี${THAI_COLOR[c]}">
            ${createCamelCardArtHtml({
              color: c,
              valueLabel: exhausted ? 'หมด' : String(topVal),
              remaining: pile.length,
              variant: 'leg',
              exhausted,
            })}
            ${isLeader ? `<span class="oasis-card-crown" aria-hidden="true">${LEADER_CROWN_ICON}</span>` : ''}
          </button>`;
        }).join('');
        this.setHtml(cardFan, cardsInner);
        const readyCls = isHuman && ticketsLeft > 0 ? ' is-ready' : '';
        const lastDieCls = rolledCount === 4 ? ' is-last-die' : '';
        rollBtn.className = `oasis-roll-btn${readyCls}${lastDieCls}`;
        rollBtn.disabled = !isHuman || ticketsLeft <= 0;
        const progEl = rollBtn.querySelector<HTMLElement>('[data-testid="roll-progress"]');
        if (progEl) {
          const progTxt = `${rolledCount}/5`;
          if (progEl.textContent !== progTxt) progEl.textContent = progTxt;
          progEl.setAttribute('aria-label', `เต๋าที่ออกแล้ว ${rolledCount} จาก 5`);
        }
        const countEl = rollBtn.querySelector<HTMLElement>('.oasis-roll-count');
        if (countEl) {
          const countTxt = `เหลือ ${ticketsLeft}`;
          if (countEl.textContent !== countTxt) countEl.textContent = countTxt;
        }
        this.htmlCache.delete(this.dockEl);
        return;
      }
    }

    this.setHtml(this.dockEl, `
      <div class="oasis-status-strip">
        ${statusInner}
      </div>
      <div class="oasis-action-stage">${stageHtml}</div>`);
  }

  private renderStart(): void {
    this.ensureSetupArrays();
    if (this.setupMode === 'online') {
      this.renderOnlineEntry();
      return;
    }
    const seatRows = Array.from({ length: this.setupPlayers }, (_, i) => {
      const kind = this.setupKinds[i];
      const seatName = this.setupNames[i] ?? this.defaultName(i, kind);
      const kindControl = this.setupMode === 'passplay'
        ? `<div class="oasis-kind-toggle">
            <button type="button" class="oasis-kind-btn${kind === 'human' ? ' is-active' : ''}" data-action="setup-kind" data-idx="${i}" data-val="human">คน</button>
            <button type="button" class="oasis-kind-btn${kind === 'bot' ? ' is-active' : ''}" data-action="setup-kind" data-idx="${i}" data-val="bot">บอท</button>
          </div>`
        : `<span class="oasis-seat-kind">${kind === 'human' ? 'คน' : 'บอท'}</span>`;
      return `<div class="oasis-seat-config" data-testid="setup-seat-${i}">
        <span class="oasis-lobby-avatar">${createAvatarArtHtml(i, seatName)}</span>
        <input class="oasis-name-input" data-name-idx="${i}" maxlength="14" value="${esc(this.setupNames[i] ?? '')}" aria-label="ชื่อผู้เล่น ${i + 1}" />
        ${kindControl}
      </div>`;
    }).join('');

    this.startEl.innerHTML = `<div class="oasis-modal-card oasis-start-card">
      <div class="oasis-title-crest">
        ${UI_ICONS.pyramidRoll}
        <h1 class="oasis-title-heading">ศึกอูฐทะเลทราย</h1>
        <p class="oasis-title-sub">CAMEL UP 2ND EDITION · โอเอซิส 3 มิติ</p>
      </div>
      <div class="oasis-form-group">
        <span class="oasis-form-label">โหมดการเล่น</span>
        <div class="oasis-seg-row is-three">
          <button type="button" class="oasis-seg-btn${this.setupMode === 'solo' ? ' is-active' : ''}" data-action="setup-mode" data-val="solo">แข่งกับบอท</button>
          <button type="button" class="oasis-seg-btn${this.setupMode === 'passplay' ? ' is-active' : ''}" data-action="setup-mode" data-val="passplay">ส่งเครื่องเล่นกับเพื่อน</button>
          <button type="button" class="oasis-seg-btn" data-action="setup-mode" data-val="online" data-testid="setup-mode-online">ห้องออนไลน์</button>
        </div>
      </div>
      <div class="oasis-form-group">
        <span class="oasis-form-label">จำนวนผู้เล่นทั้งหมด</span>
        <div class="oasis-seg-row">
          ${[3, 4, 5].map((n) => `<button type="button" class="oasis-seg-btn${this.setupPlayers === n ? ' is-active' : ''}" data-action="setup-players" data-val="${n}" data-testid="setup-players-${n}">${n} คน</button>`).join('')}
        </div>
      </div>
      <div class="oasis-form-group">
        <span class="oasis-form-label">รายชื่อและประเภทผู้เล่น</span>
        <div class="oasis-seat-config-list">${seatRows}</div>
      </div>
      ${this.setupMode === 'solo' ? `<div class="oasis-form-group">
        <span class="oasis-form-label">ความเก่งของบอท</span>
        <div class="oasis-seg-row">
          <button type="button" class="oasis-seg-btn${this.setupBot === 'easy' ? ' is-active' : ''}" data-action="setup-bot" data-val="easy">สบายๆ</button>
          <button type="button" class="oasis-seg-btn${this.setupBot === 'normal' ? ' is-active' : ''}" data-action="setup-bot" data-val="normal">เก่ง</button>
          <button type="button" class="oasis-seg-btn${this.setupBot === 'hard' ? ' is-active' : ''}" data-action="setup-bot" data-val="hard" data-testid="setup-bot-hard">โหด</button>
        </div>
      </div>` : ''}
      <button type="button" class="oasis-primary-cta" data-action="start-game" data-testid="start-game">เริ่มแข่งอูฐ!</button>
      <button type="button" class="oasis-secondary-cta" data-action="open-howto" data-testid="setup-howto-btn">วิธีเล่น (4 ขั้นตอน)</button>
    </div>`;
  }

  private renderOnlineEntry(): void {
    const avatars = Array.from({ length: 6 }, (_, i) => `<button type="button" class="oasis-avatar-pick${this.onlineAvatar === i ? ' is-selected' : ''}" data-action="online-avatar" data-idx="${i}" data-testid="avatar-${i}" aria-label="รูปประจำตัว ${i + 1}">${createAvatarArtHtml(i, `รูปประจำตัว ${i + 1}`)}</button>`).join('');
    this.startEl.innerHTML = `<div class="oasis-modal-card" data-testid="online-entry">
      <div class="oasis-title-crest">
        ${UI_ICONS.pyramidRoll}
        <h1 class="oasis-title-heading">ศึกอูฐทะเลทราย</h1>
        <p class="oasis-title-sub">CAMEL UP 2ND EDITION · ห้องออนไลน์</p>
      </div>
      <div class="oasis-form-group">
        <span class="oasis-form-label">โหมดการเล่น</span>
        <div class="oasis-seg-row is-three">
          <button type="button" class="oasis-seg-btn" data-action="setup-mode" data-val="solo">แข่งกับบอท</button>
          <button type="button" class="oasis-seg-btn" data-action="setup-mode" data-val="passplay">ส่งเครื่องเล่นกับเพื่อน</button>
          <button type="button" class="oasis-seg-btn is-active" data-action="setup-mode" data-val="online" data-testid="setup-mode-online">ห้องออนไลน์</button>
        </div>
      </div>
      <div class="oasis-form-group">
        <span class="oasis-form-label">ชื่อเล่นของคุณ</span>
        <input class="oasis-name-input is-wide" data-online-name data-testid="nickname-input" maxlength="14" placeholder="คุณ" value="${esc(this.onlineName)}" aria-label="ชื่อเล่น" />
      </div>
      <div class="oasis-form-group">
        <span class="oasis-form-label">เลือกรูปประจำตัว</span>
        <div class="oasis-avatar-grid">${avatars}</div>
      </div>
      <div class="oasis-online-actions">
        <button type="button" class="oasis-primary-cta" data-action="online-create" data-testid="create-room">สร้างห้องใหม่</button>
        <div class="oasis-join-row">
          <input class="oasis-name-input oasis-room-input is-code" data-join-code data-testid="join-code-input" maxlength="4" placeholder="รหัสห้อง" value="${esc(this.joinCode)}" aria-label="รหัสห้อง 4 ตัว" />
          <button type="button" class="oasis-secondary-cta" data-action="online-join" data-testid="join-room">เข้าห้องด้วยรหัส</button>
        </div>
      </div>
      <button type="button" class="oasis-secondary-cta" data-action="open-howto" data-testid="setup-howto-btn">วิธีเล่น (4 ขั้นตอน)</button>
      <p class="oasis-online-note">ไม่ต้องสมัครสมาชิก · แชร์ลิงก์ให้เพื่อนในไลน์แล้วเล่นด้วยกันได้เลย</p>
    </div>`;
  }

  private renderLobby(vm: HudViewModel): void {
    const online = vm.online;
    const show = Boolean(online && online.phase === 'lobby');
    this.lobbyEl.classList.toggle('is-hidden', !show);
    if (!show || !online) return;
    const isHost = online.role === 'host';
    const seatRows = online.seats.map((s, i) => {
      const badges: string[] = [];
      if (s.isHost) badges.push('<span class="oasis-seat-badge is-host">เจ้าของห้อง</span>');
      if (s.kind === 'bot') badges.push('<span class="oasis-seat-badge is-bot">บอท</span>');
      else if (s.connected) badges.push('<span class="oasis-seat-badge is-online">เชื่อมต่อแล้ว</span>');
      else badges.push('<span class="oasis-seat-badge is-offline">หลุด (บอทช่วยเดิน)</span>');
      if (s.botTakeover) badges.push('<span class="oasis-seat-badge is-offline">บอทช่วยเดิน</span>');
      if (s.isMe) badges.push('<span class="oasis-seat-badge is-me">คุณ</span>');
      const remove = isHost && s.kind === 'bot'
        ? `<button type="button" class="oasis-seat-remove" data-action="online-remove-bot" data-idx="${i}" data-testid="remove-bot-${i}" aria-label="ลบบอท">✕</button>`
        : '';
      return `<div class="oasis-lobby-seat${s.isMe ? ' is-me' : ''}" data-testid="lobby-seat-${i}">
        <span class="oasis-lobby-avatar">${createAvatarArtHtml(s.avatarIdx, s.name)}</span>
        <span class="oasis-lobby-seat-name">${esc(s.name)}</span>
        <span class="oasis-lobby-badges">${badges.join('')}</span>
        ${remove}
      </div>`;
    }).join('');
    const timerOptions = ([0, 15, 20] as const).map((sec) => `<button type="button" class="oasis-seg-btn${online.turnTimerSec === sec ? ' is-active' : ''}" data-action="online-timer" data-val="${sec}" data-testid="turn-timer-${sec}" ${isHost ? '' : 'disabled'}>${sec === 0 ? 'ปิด' : `${sec} วิ`}</button>`).join('');
    const canAddBot = isHost && online.seats.length < online.maxPlayers;
    const controls = isHost
      ? `<div class="oasis-form-group">
          <span class="oasis-form-label">ที่นั่งในห้อง (${online.seats.length}/${online.maxPlayers} · อย่างน้อย 3 คน)</span>
          <div class="oasis-lobby-seats">${seatRows}</div>
          <button type="button" class="oasis-secondary-cta" data-action="online-add-bot" data-testid="add-bot" ${canAddBot ? '' : 'disabled'}>+ เพิ่มบอท</button>
        </div>
        <div class="oasis-form-group">
          <span class="oasis-form-label">เวลาต่อตา</span>
          <div class="oasis-seg-row">${timerOptions}</div>
        </div>
        <button type="button" class="oasis-primary-cta" data-action="online-start" data-testid="start-online" ${online.canStart ? '' : 'disabled'}>เริ่มแข่งอูฐ!</button>
        ${online.canStart ? '' : '<p class="oasis-online-note">ต้องมีผู้เล่นอย่างน้อย 3 คน (ชวนเพื่อนหรือเพิ่มบอท)</p>'}`
      : `<div class="oasis-form-group">
          <span class="oasis-form-label">ที่นั่งในห้อง (${online.seats.length}/${online.maxPlayers})</span>
          <div class="oasis-lobby-seats">${seatRows}</div>
        </div>
        <p class="oasis-online-note">รอเจ้าของห้องเริ่มเกม... ห้องจะเริ่มเองเมื่อพร้อม</p>`;

    this.setHtml(this.lobbyEl, `<div class="oasis-modal-card is-lobby-card" data-testid="online-lobby">
      <div class="oasis-title-crest">
        <h2 class="oasis-title-heading" style="font-size:22px">ห้องออนไลน์</h2>
        <p class="oasis-title-sub">รหัสห้อง</p>
        <div class="oasis-room-code" data-testid="room-code">${esc(online.roomCode)}</div>
      </div>
      <button type="button" class="oasis-secondary-cta is-copy" data-action="copy-invite" data-testid="copy-invite">คัดลอกลิงก์ชวนเพื่อน</button>
      ${controls}
      <button type="button" class="oasis-link-btn" data-action="online-leave" data-testid="online-leave">ออกจากห้อง</button>
    </div>`);
  }

  private syncCameraRailOffset(): void {
    const topBottom = this.topEl.getBoundingClientRect().bottom;
    if (topBottom > 0) {
      this.cameraEl.style.top = `${Math.round(topBottom + 8)}px`;
    }
  }

  private renderCamera(vm: HudViewModel): void {
    const playing = !this.startVisible && vm.state.phase !== 'GAME_OVER' && (!vm.online || vm.online.phase === 'playing');
    this.cameraEl.classList.toggle('is-hidden', !playing);
    if (!playing) return;
    this.syncCameraRailOffset();

    const preset: CameraPreset = vm.camera?.preset ?? 'overview';
    const autoFollow = vm.camera?.autoFollow ?? true;
    const hintHtml = !this.camHintDismissed
      ? `<button type="button" class="oasis-cam-hint" data-action="dismiss-cam-hint" data-testid="cam-gesture-hint" title="แตะเพื่อซ่อนคำแนะนำ">ลากหมุน · ซูม/เลื่อน · แตะ 2 ครั้งโฟกัส</button>`
      : '';
    this.setHtml(this.cameraEl, `${hintHtml}<div class="oasis-camera-pill${this.cameraMobileOpen ? ' is-mobile-open' : ''}">
      <button type="button" class="oasis-cam-btn oasis-cam-mobile-toggle" data-action="cam-toggle" data-testid="cam-mobile-toggle" aria-expanded="${this.cameraMobileOpen}" title="มุมกล้อง" aria-label="มุมกล้อง">${UI_ICONS.camToggle}</button>
      <div class="oasis-cam-group">
        <button type="button" class="oasis-cam-btn${preset === 'overview' ? ' is-active' : ''}" data-action="cam-preset" data-preset="overview" data-testid="cam-overview" aria-pressed="${preset === 'overview'}" title="มุมมองรวม" aria-label="มุมมองรวม">${UI_ICONS.camOverview}</button>
        <button type="button" class="oasis-cam-btn${preset === 'topdown' ? ' is-active' : ''}" data-action="cam-preset" data-preset="topdown" data-testid="cam-topdown" aria-pressed="${preset === 'topdown'}" title="มุมมองด้านบน" aria-label="มุมมองด้านบน">${UI_ICONS.camTopdown}</button>
        <button type="button" class="oasis-cam-btn${preset === 'cinematic' ? ' is-active' : ''}" data-action="cam-preset" data-preset="cinematic" data-testid="cam-cinematic" aria-pressed="${preset === 'cinematic'}" title="มุมมองใกล้" aria-label="มุมมองใกล้">${UI_ICONS.camCinematic}</button>
        <span class="oasis-cam-divider" aria-hidden="true"></span>
        <button type="button" class="oasis-cam-btn" data-action="cam-zoom" data-dir="in" data-testid="cam-zoom-in" title="ซูมเข้า" aria-label="ซูมเข้า">${UI_ICONS.zoomIn}</button>
        <button type="button" class="oasis-cam-btn" data-action="cam-zoom" data-dir="out" data-testid="cam-zoom-out" title="ซูมออก" aria-label="ซูมออก">${UI_ICONS.zoomOut}</button>
        <span class="oasis-cam-divider" aria-hidden="true"></span>
        <button type="button" class="oasis-cam-btn" data-action="cam-reset" data-testid="cam-reset" title="รีเซ็ตมุมกล้อง" aria-label="รีเซ็ตมุมกล้อง">${UI_ICONS.camReset}</button>
        <button type="button" class="oasis-cam-btn is-follow${autoFollow ? ' is-active' : ''}" data-action="cam-follow" data-testid="cam-follow" aria-pressed="${autoFollow}" title="${autoFollow ? 'ปิดกล้องตามอูฐอัตโนมัติ' : 'เปิดกล้องตามอูฐอัตโนมัติ'}" aria-label="กล้องตามอูฐอัตโนมัติ">${UI_ICONS.camFollow}</button>
      </div>
    </div>`);
  }

  private renderInspector(vm: HudViewModel): void {
    const insp = vm.inspector ?? null;
    const show = Boolean(insp) && !this.startVisible && vm.state.phase !== 'GAME_OVER' && (!vm.online || vm.online.phase === 'playing');
    this.inspectorEl.classList.toggle('is-hidden', !show);
    if (!show || !insp) {
      this.setHtml(this.inspectorEl, '');
      return;
    }

    const renderStack = (stack: readonly CamelColor[], highlight?: CamelColor): string =>
      stack.length > 0
        ? stack
            .map((c) => {
              const cur = c === highlight ? ' is-current' : '';
              const light = c === 'YELLOW' || c === 'WHITE' ? ' is-light' : '';
              return `<span class="oasis-insp-stack-chip${cur}${light}" style="--stack-col:${DIE_HEX[c]}">${THAI_COLOR[c]}</span>`;
            })
            .join('<span class="oasis-insp-stack-sep" aria-hidden="true">›</span>')
        : '<span class="oasis-insp-muted">ช่องว่าง</span>';

    if (insp.kind === 'camel') {
      const d = insp.data;
      const racingColor: RacingColor | null = isRacing(d.color) ? d.color : null;
      const title = d.isCrazy ? `อูฐบ้าสี${THAI_COLOR[d.color]}` : `อูฐสี${THAI_COLOR[d.color]}`;
      const portraitHtml = racingColor
        ? `<div class="oasis-insp-portrait" style="--insp-col:${DIE_HEX[racingColor]}"><img class="oasis-insp-art" src="${CAMEL_ART_URLS[racingColor]}" alt="${esc(title)}" draggable="false" /></div>`
        : `<div class="oasis-insp-portrait is-crazy is-${d.color.toLowerCase()}" style="--insp-col:${DIE_HEX[d.color]}"><span class="oasis-insp-crazy-crest" aria-hidden="true">🐪</span></div>`;
      const rankText = d.rank !== null ? `อันดับ ${d.rank}` : 'วิ่งถอยหลัง';
      const dieText = d.dieRolledThisLeg
        ? (d.diePipsThisLeg !== null ? `เต๋าออกแล้ว (${d.diePipsThisLeg} แต้ม)` : 'เต๋าเทาออกแล้ว (อีกตัวเดิน)')
        : 'เต๋ายังอยู่ในพีระมิด';
      const holdersHtml = d.isCrazy
        ? '<span class="oasis-insp-muted">อูฐบ้าไม่มีตั๋วรอบเล็ก</span>'
        : d.legTicketHolders.length > 0
          ? d.legTicketHolders
              .map((h) => `<span class="oasis-insp-holder"><strong>${esc(h.name)}</strong> (${h.values.join(', ')})</span>`)
              .join('')
          : '<span class="oasis-insp-muted">ยังไม่มีใครแทง</span>';
      const betBtn = racingColor && this.canActNow() && d.nextLegTicketValue !== null
        ? `<button type="button" class="oasis-insp-btn is-bet" data-action="leg-bet" data-camel="${racingColor}" data-testid="inspector-bet-btn">แทงใบ ${d.nextLegTicketValue}</button>`
        : '';

      this.setHtml(this.inspectorEl, `<div class="oasis-inspector-card is-camel" data-testid="board-inspector" data-kind="camel" data-camel="${d.color}">
        <div class="oasis-insp-head">
          ${portraitHtml}
          <div class="oasis-insp-title-wrap">
            <div class="oasis-insp-title">${esc(title)}</div>
            <div class="oasis-insp-pills">
              <span class="oasis-insp-pill">ช่อง ${d.space}</span>
              <span class="oasis-insp-pill is-rank">${rankText}</span>
            </div>
          </div>
          <button type="button" class="oasis-insp-close" data-action="close-inspector" data-testid="inspector-close-btn" aria-label="ปิดหน้าต่างตรวจสอบ">✕</button>
        </div>
        <div class="oasis-insp-body">
          <div class="oasis-insp-row">
            <span class="oasis-insp-label">กองอูฐ (ล่าง ➔ บน)</span>
            <div class="oasis-insp-stack">${renderStack(d.stackOrder, d.color)}</div>
          </div>
          <div class="oasis-insp-row is-inline">
            <span class="oasis-insp-label">สถานะเต๋า</span>
            <span class="oasis-insp-die${d.dieRolledThisLeg ? ' is-rolled' : ''}">${dieText}</span>
          </div>
          <div class="oasis-insp-row">
            <span class="oasis-insp-label">ผู้ถือตั๋วรอบเล็ก</span>
            <div class="oasis-insp-holders">${holdersHtml}</div>
          </div>
        </div>
        <div class="oasis-insp-actions">
          <button type="button" class="oasis-insp-btn is-focus" data-action="inspector-focus" data-testid="inspector-focus-btn">${UI_ICONS.focusTarget}<span>โฟกัส</span></button>
          ${betBtn}
        </div>
      </div>`);
      return;
    }

    const d = insp.data;
    const tileHtml = d.tile
      ? `<span class="oasis-insp-tile-badge is-${d.tile.side.toLowerCase()}">${d.tile.side === 'CHEER' ? '🌴 ไทล์เชียร์ +1' : '🌵 ไทล์โห่ -1'}</span><span class="oasis-insp-owner">ของ ${esc(d.tile.ownerName)}</span>`
      : '<span class="oasis-insp-muted">ไม่มีไทล์บนช่องนี้</span>';

    this.setHtml(this.inspectorEl, `<div class="oasis-inspector-card is-space" data-testid="board-inspector" data-kind="space" data-space="${d.space}">
      <div class="oasis-insp-head">
        <div class="oasis-insp-space-badge">${d.space}</div>
        <div class="oasis-insp-title-wrap">
          <div class="oasis-insp-title">ช่องที่ ${d.space}</div>
          <div class="oasis-insp-pills">
            <span class="oasis-insp-pill">${d.stack.length > 0 ? `มีอูฐ ${d.stack.length} ตัว` : 'ช่องว่าง'}</span>
          </div>
        </div>
        <button type="button" class="oasis-insp-close" data-action="close-inspector" data-testid="inspector-close-btn" aria-label="ปิดหน้าต่างตรวจสอบ">✕</button>
      </div>
      <div class="oasis-insp-body">
        <div class="oasis-insp-row">
          <span class="oasis-insp-label">อูฐบนช่อง (ล่าง ➔ บน)</span>
          <div class="oasis-insp-stack">${renderStack(d.stack)}</div>
        </div>
        <div class="oasis-insp-row is-inline">
          <span class="oasis-insp-label">ไทล์</span>
          <div class="oasis-insp-tile-info">${tileHtml}</div>
        </div>
      </div>
      <div class="oasis-insp-actions">
        <button type="button" class="oasis-insp-btn is-focus" data-action="inspector-focus" data-testid="inspector-focus-btn">${UI_ICONS.focusTarget}<span>โฟกัส</span></button>
      </div>
    </div>`);
  }

  private renderParty(vm: HudViewModel): void {
    const playing = !this.startVisible && vm.state.phase !== 'GAME_OVER' && (!vm.online || vm.online.phase === 'playing');
    const showParty = playing;
    this.partyEl.classList.toggle('is-hidden', !showParty);
    if (!showParty) {
      this.emoteOpen = false;
      return;
    }
    const propsHtml = PROPS.map(
      (p) => `<button type="button" class="oasis-prop-btn" data-action="throw-prop" data-kind="${p.kind}" data-testid="throw-${p.kind}" style="--tone:${p.tone}" title="${esc(p.label)}" aria-label="${esc(p.label)}">${p.glyph}</button>`,
    ).join('');
    const emotesHtml = EMOTES.map(
      (e) => `<button type="button" class="oasis-emote-btn" data-action="emote" data-id="${e.id}" data-testid="emote-${e.id}" style="--tone:${e.tone}" title="${esc(e.label)}"><span class="oasis-emote-glyph">${e.glyph}</span><span class="oasis-emote-label">${esc(e.label)}</span></button>`,
    ).join('');

    this.setHtml(this.partyEl, `
      <div class="oasis-party-sheet${this.emoteOpen ? '' : ' is-hidden'}" data-testid="party-sheet">
        <div class="oasis-party-sheet-label">ปาของป่วนกระดาน</div>
        <div class="oasis-party-sheet-props">${propsHtml}</div>
        <div class="oasis-party-sheet-label">ส่งอารมณ์</div>
        <div class="oasis-party-sheet-emotes" data-testid="emote-bar">${emotesHtml}</div>
      </div>
      <button type="button" class="oasis-party-fab${this.emoteOpen ? ' is-open' : ''}" data-action="emote-toggle" data-testid="oasis-party-fab" aria-expanded="${this.emoteOpen}" aria-label="ปาของและส่งอารมณ์">${this.emoteOpen ? UI_ICONS.close : UI_ICONS.partySpark}</button>`);
  }

  private renderSettings(): void {
    const supported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    const a = this.audioState;
    this.settingsEl.innerHTML = `<div class="oasis-modal-card oasis-settings-card" data-testid="settings-modal">
      <button type="button" class="oasis-modal-close" data-action="close-settings" aria-label="ปิด">${UI_ICONS.close}</button>
      <div class="oasis-title-crest">
        <h2 class="oasis-title-heading" style="font-size:20px">ตั้งค่า</h2>
        <p class="oasis-title-sub">ปรับเสียงและการสั่น</p>
      </div>
      <div class="oasis-settings-row">
        <label class="oasis-settings-label" for="oasis-sfx">เสียงเอฟเฟกต์ <span data-label="sfx">${pct(a.sfxVol)}%</span></label>
        <input id="oasis-sfx" type="range" min="0" max="100" step="1" value="${pct(a.sfxVol)}" data-setting="sfx" data-testid="sfx-slider" />
      </div>
      <div class="oasis-settings-row">
        <label class="oasis-settings-label" for="oasis-bgm">เพลงและบรรยากาศ <span data-label="bgm">${pct(a.bgmVol)}%</span></label>
        <input id="oasis-bgm" type="range" min="0" max="100" step="1" value="${pct(a.bgmVol)}" data-setting="bgm" data-testid="bgm-slider" />
      </div>
      <button type="button" class="oasis-settings-toggle${a.haptics && supported ? ' is-on' : ''}" data-action="toggle-haptics" data-testid="haptics-toggle" aria-pressed="${a.haptics && supported}" ${supported ? '' : 'disabled'}>
        <span>สั่นเมื่อแตะ</span>
        <span data-haptics-state>${supported ? (a.haptics ? 'เปิด' : 'ปิด') : 'ไม่รองรับ'}</span>
      </button>
      <button type="button" class="oasis-secondary-cta" data-action="open-rules">วิธีเล่น</button>
      <button type="button" class="oasis-secondary-cta" data-action="new-game">เริ่มเกมใหม่ / เปลี่ยนจำนวนผู้เล่น</button>
    </div>`;
  }

  private renderHistory(vm: HudViewModel): void {
    const rows = vm.history.slice(0, 80).map((h) => `<div class="oasis-history-entry" data-testid="history-entry" data-leg="${h.leg}">
      <span class="oasis-history-leg">รอบเล็ก ${h.leg}</span>
      <span class="oasis-history-text">${esc(h.text)}</span>
    </div>`).join('');
    const body = rows || `<div class="oasis-history-empty">ยังไม่มีการเล่นในเกมนี้</div>`;
    this.historyEl.innerHTML = `<div class="oasis-history-panel" data-testid="history-drawer">
      <div class="oasis-history-head">
        <span class="oasis-history-title">ประวัติการเล่น</span>
        <button type="button" class="oasis-modal-close" data-action="close-history" aria-label="ปิด">${UI_ICONS.close}</button>
      </div>
      <div class="oasis-history-list">${body}</div>
    </div>`;
  }

  private renderRules(): void {
    const panels = [
      {
        img: HOWTO_ART_URLS[0],
        title: 'ทอยพีระมิด (+1 เหรียญ)',
        desc: 'แตะปุ่มทอยหรือพีระมิดกลางกระดานเพื่อสุ่มลูกเต๋าอูฐ 1 ลูก รับทันที 1 เหรียญ',
      },
      {
        img: HOWTO_ART_URLS[1],
        title: 'แทงอูฐประจำรอบเล็ก (สูงสุด 5)',
        desc: 'หยิบตั๋วสีอูฐที่คิดว่าจะนำตอนจบรอบเล็ก ยิ่งหยิบเร็วยิ่งได้รางวัลสูง',
      },
      {
        img: HOWTO_ART_URLS[2],
        title: 'วางไทล์เชียร์ (+1) / โห่ (-1)',
        desc: 'วางบนช่องว่าง อูฐเหยียบเมื่อไหร่รับ +1 เหรียญทันที พร้อมดันหน้าหรือถอยหลัง',
      },
      {
        img: HOWTO_ART_URLS[3],
        title: 'ทายแชมป์ / บ๊วยจบเกม (สูงสุด 8)',
        desc: 'ทายอูฐเข้าเส้นชัยที่ 1 หรือรั้งท้ายตอนจบเกม ยิ่งทายก่อนยิ่งได้แต้มเยอะ',
      },
    ];
    const cardsHtml = panels
      .map(
        (p, idx) => `<article class="oasis-howto-card">
          <div class="oasis-howto-media">
            <img class="oasis-howto-img" src="${p.img}" alt="${esc(p.title)}" loading="eager" decoding="async" />
            <span class="oasis-howto-badge">${idx + 1}</span>
          </div>
          <div class="oasis-howto-body">
            <h4 class="oasis-howto-title">${esc(p.title)}</h4>
            <p class="oasis-howto-desc">${esc(p.desc)}</p>
          </div>
        </article>`,
      )
      .join('');

    this.rulesEl.innerHTML = `<div class="oasis-modal-card is-howto" data-testid="howto-modal">
      <button type="button" class="oasis-modal-close" data-action="close-rules" aria-label="ปิด">${UI_ICONS.close}</button>
      <div class="oasis-title-crest">
        <h2 class="oasis-title-heading" style="font-size:20px">วิธีเล่นใน 4 แอ็กชัน</h2>
        <p class="oasis-title-sub">เลือกทำ 1 อย่างในตาของคุณ</p>
      </div>
      <div class="oasis-howto-grid">${cardsHtml}</div>
      <button type="button" class="oasis-primary-cta" data-action="close-rules">เข้าใจแล้ว</button>
      <button type="button" class="oasis-secondary-cta" data-action="new-game">เริ่มเกมใหม่ / เปลี่ยนจำนวนผู้เล่น</button>
    </div>`;
  }

  private renderHandoff(vm: HudViewModel): void {
    // Passing the device is a local hot-seat concept only. Online clients sit at
    // their own screens, so the handoff overlay never appears there.
    const humanCount = vm.seats.filter((s) => s.kind === 'human').length;
    const targetSeat = vm.handoffFor ? vm.seats.find((s) => s.playerId === vm.handoffFor) : null;
    const show = Boolean(vm.playMode === 'local' && humanCount > 1 && targetSeat && targetSeat.kind === 'human' && !this.startVisible && vm.state.phase !== 'GAME_OVER');
    this.handoffEl.classList.toggle('is-hidden', !show);
    if (!show || !targetSeat) return;

    const idx = vm.seats.findIndex((s) => s.playerId === targetSeat.playerId);
    const name = cleanName(targetSeat.name, idx, targetSeat.kind);
    this.handoffEl.innerHTML = `<div class="oasis-modal-card oasis-handoff-box" data-testid="handoff" data-player="${esc(targetSeat.playerId)}">
      <div class="oasis-avatar-frame" style="margin:0 auto 6px;width:68px;height:68px">
        <div class="oasis-avatar-ring">${createAvatarArtHtml(idx, name)}</div>
      </div>
      <div class="oasis-handoff-name">ส่งเครื่องให้ ${esc(name)}</div>
      <p class="oasis-handoff-note">ซ่อนการ์ดลับไว้ชั่วคราว กดยืนยันเมื่อพร้อมเล่นตาของคุณ</p>
      <button type="button" class="oasis-primary-cta" data-action="confirm-handoff" data-testid="confirm-handoff">พร้อมเล่นแล้ว</button>
    </div>`;
  }

  private renderReveal(vm: HudViewModel): void {
    const rev = vm.reveal ?? null;
    const show = Boolean(rev && !rev.done && vm.state.phase === 'GAME_OVER');
    this.revealEl.classList.toggle('is-hidden', !show);
    if (!show || !rev) {
      if (this.revealEl.innerHTML !== '') this.revealEl.innerHTML = '';
      return;
    }

    const { plan, revealedCount } = rev;
    const clampedCount = Math.max(0, Math.min(plan.steps.length, revealedCount));
    const indexed = plan.steps.map((step, globalIdx) => ({ step, globalIdx }));
    const winnerAll = indexed.filter((item) => item.step.category === 'WINNER');
    const loserAll = indexed.filter((item) => item.step.category === 'LOSER');

    const renderPile = (items: typeof indexed, label: string, icon: string, kindCls: string): string => {
      const revealed = items.filter((item) => item.globalIdx < clampedCount);
      const remaining = items.length - revealed.length;
      const cardsHtml = items.length === 0
        ? '<div class="oasis-reveal-empty">ไม่มีการ์ดในกองนี้</div>'
        : `${revealed
            .map(({ step, globalIdx }) => {
              const newestCls = globalIdx === clampedCount - 1 ? ' is-newest' : ' is-settled';
              const payCls = step.isCorrect ? ' is-pos' : ' is-neg';
              const payText = step.payout > 0 ? `+${step.payout}` : String(step.payout);
              const lightCls = step.camel === 'YELLOW' ? ' is-yellow' : '';
              return `<div class="oasis-reveal-card${newestCls}${step.isCorrect ? ' is-hit' : ' is-miss'}" data-testid="reveal-card" data-category="${step.category}">
                <span class="oasis-reveal-player">${esc(step.playerName)}</span>
                <span class="oasis-reveal-camel${lightCls}" style="--rev-col:${DIE_HEX[step.camel]}">สี${THAI_COLOR[step.camel]}</span>
                <span class="oasis-reveal-payout${payCls}">${payText}🪙</span>
              </div>`;
            })
            .join('')}${remaining > 0 ? `<div class="oasis-reveal-pending">รอเปิดอีก ${remaining} ใบ…</div>` : ''}`;

      return `<section class="oasis-reveal-section ${kindCls}">
        <div class="oasis-reveal-sec-head">
          <span class="oasis-reveal-sec-title">${icon} ${label}</span>
          <span class="oasis-reveal-sec-count">${revealed.length}/${items.length}</span>
        </div>
        <div class="oasis-reveal-list">${cardsHtml}</div>
      </section>`;
    };

    const gridHtml = `${renderPile(winnerAll, 'กองทายแชมป์', '👑', 'is-winner')}${renderPile(loserAll, 'กองทายบ๊วย', '🐢', 'is-loser')}`;
    const shellKey = `${plan.winnerCamel}:${plan.loserCamel}:${plan.steps.length}`;
    const existingShell = this.revealEl.querySelector<HTMLElement>('[data-testid="overall-reveal"]');
    if (existingShell && existingShell.dataset.shellKey === shellKey) {
      const grid = existingShell.querySelector<HTMLElement>('[data-reveal-grid]');
      if (grid && grid.innerHTML !== gridHtml) grid.innerHTML = gridHtml;
      return;
    }

    this.revealEl.innerHTML = `<div class="oasis-modal-card is-reveal-card" data-testid="overall-reveal" data-shell-key="${shellKey}">
      <div class="oasis-title-crest oasis-reveal-crest">
        <h2 class="oasis-title-heading">เปิดไพ่ทายผลรอบใหญ่!</h2>
        <div class="oasis-reveal-targets">
          <span class="oasis-reveal-target is-winner">
            <span class="oasis-reveal-dot" style="background:${DIE_HEX[plan.winnerCamel]}"></span>
            👑 แชมป์: สี${THAI_COLOR[plan.winnerCamel]}
          </span>
          <span class="oasis-reveal-target is-loser">
            <span class="oasis-reveal-dot" style="background:${DIE_HEX[plan.loserCamel]}"></span>
            🐢 บ๊วย: สี${THAI_COLOR[plan.loserCamel]}
          </span>
        </div>
      </div>
      <div class="oasis-reveal-grid" data-reveal-grid>${gridHtml}</div>
      <button type="button" class="oasis-primary-cta oasis-reveal-skip" data-action="skip-reveal" data-testid="skip-reveal-btn">ข้ามไปสรุปผล ➔</button>
    </div>`;
  }

  private renderGameOver(vm: HudViewModel): void {
    const revealActive = Boolean(vm.reveal && !vm.reveal.done);
    const over = vm.state.phase === 'GAME_OVER' && !revealActive;
    this.gameOverEl.classList.toggle('is-hidden', !over);
    if (!over) return;

    const awardByPlayer = new Map<string, AwardRow>();
    for (const a of vm.awards ?? []) awardByPlayer.set(a.playerId, a);
    const rows = vm.seats
      .map((seat, idx) => ({
        playerId: seat.playerId,
        name: cleanName(seat.name, idx, seat.kind),
        coins: vm.state.players[idx]?.money ?? 0,
        isWinner: Boolean(vm.state.winners?.includes(seat.playerId)),
        award: awardByPlayer.get(seat.playerId) ?? null,
      }))
      .sort((a, b) => b.coins - a.coins);

    // v6.2 (image 10): compact 1-2-3 podium, one row per player: rank + name + coins +
    // one title tag. No preview card and no save/share buttons.
    const podiumHtml = rows
      .map((r, i) => {
        const rankCls = i < 3 ? ` is-rank-${i + 1}` : ' is-rank-rest';
        const champCls = i === 0 ? ' is-champion' : '';
        const badge = r.award?.badge ?? '🎖️';
        const title = r.award?.title ?? 'นักผจญทะเลทราย';
        return `<div class="oasis-podium-row${champCls}${rankCls}" data-testid="award-row" data-rank="${i + 1}">
          <span class="oasis-podium-rank">${i + 1}</span>
          <span class="oasis-podium-name">${esc(r.name)}</span>
          <span class="oasis-podium-coins">${UI_ICONS.coin} ${r.coins}</span>
          <span class="oasis-award-pill" title="${esc(r.award?.line ?? title)}"><span class="oasis-award-badge" aria-hidden="true">${badge}</span><span class="oasis-award-title">${esc(title)}</span></span>
        </div>`;
      })
      .join('');

    this.gameOverEl.innerHTML = `<div class="oasis-modal-card is-gameover" data-testid="game-over">
      <div class="oasis-title-crest">
        ${UI_ICONS.crown}
        <h2 class="oasis-title-heading">จบรอบใหญ่!</h2>
        <p class="oasis-title-sub">ผู้ชนะคือ ${esc(rows[0]?.name ?? 'คุณ')}</p>
      </div>
      <div class="oasis-podium-list" data-testid="podium-list">
        ${podiumHtml}
      </div>
      <button type="button" class="oasis-primary-cta" data-action="rematch" data-testid="new-game-btn">${GLOSSARY.playAgain}</button>
      <button type="button" class="oasis-secondary-cta is-home" data-action="new-game" data-testid="home-btn">${GLOSSARY.home}</button>
    </div>`;
  }

}
