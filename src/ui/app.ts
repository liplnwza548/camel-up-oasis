// Ugly-but-complete DOM shell. Reads sim only; writes only via session.applyIntent.
// Private info: hands + own overall colors render ONLY after handoff confirm,
// and NEVER for other players (see publicView in sim).
import {
  activePlayer, hashState, legalIntents, playerView, publicView, save, standings,
} from '../sim/index.js';
import type {
  BetCategory, GameEvent, GameState, Intent, RacingColor, Side,
} from '../sim/index.js';
import {
  applyIntent, confirmHandoff, createSession, nextBotSeed, passDevice, randomSeed, rematch, seatKind,
} from './session.js';
import type { Session } from './session.js';
import { easyPolicy, hardPolicy, normalPolicy } from '../ai/index.js';
import type { BotPolicy, SeatKind, Trace } from '../ai/index.js';
import { TableApp } from '../renderer/table.js';
import type { CameraCue } from '../renderer/interact.js';
import './styles.css';

const POLICIES: Record<Exclude<SeatKind, 'human'>, BotPolicy> = {
  easy: easyPolicy,
  normal: normalPolicy,
  hard: hardPolicy,
};
const BOT_BUDGET: Record<Exclude<SeatKind, 'human'>, number> = {
  easy: 25,
  normal: 250,
  hard: 1000,
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!
  ));
}

function describeEvent(e: GameEvent): string {
  switch (e.kind) {
    case 'GAME_STARTED': return `เริ่มเกม (ซีด ${e.seed}) — เริ่มที่ ${e.starter}`;
    case 'TURN_STARTED': return `— ตาของ ${e.playerId} (ขาที่ ${e.leg})`;
    case 'PYRAMID_TICKET_TAKEN': return `${e.playerId} หยิบตั๋วพีระมิด (เหลือ ${e.remaining})`;
    case 'DIE_RELEASED':
      return e.die === 'GREY'
        ? `ทอยได้เทา ${e.pips} (${e.greyColor === 'WHITE' ? 'ขาว' : 'ดำ'}) → ${e.mover}`
        : `ทอยได้ ${camelName(String(e.die))} ${e.pips}`;
    case 'CAMEL_MOVED': return `${camelName(String(e.mover))} ${e.dir === 1 ? 'เดินหน้า' : 'ถอยหลัง'} ${e.from}→${e.to}` +
      (e.carried.length ? ` (พา ${e.carried.map((c) => camelName(String(c))).join(', ')})` : '');
    case 'STACK_LANDED': return `ลงช่อง ${e.space}: [${e.stack.map((c) => camelName(String(c))).join(', ')}] (${e.mode})`;
    case 'TILE_PLACED': return `วาง tile ${e.tile} ไว้ช่อง ${e.pos} (${e.side === 'CHEER' ? 'เชียร์ +1' : 'โห่ −1'})`;
    case 'TILE_MOVED': return `ย้าย tile ${e.tile} ${e.from}→${e.to} (${e.side === 'CHEER' ? 'เชียร์ +1' : 'โห่ −1'})`;
    case 'TILE_TRIGGERED': return `tile ${e.tile} ทำงาน (${e.side === 'CHEER' ? 'เชียร์ +1' : 'โห่ −1'}) — เจ้าของ ${e.owner} ได้ +1`;
    case 'LEG_BET_TAKEN': return `${e.playerId} เต็งขา ${camelName(String(e.camel))} (จ่าย ${e.value})`;
    case 'OVERALL_PLACED': return `${e.playerId} แทงรวม ${e.category === 'WINNER' ? 'ผู้ชนะ' : 'ที่โหล่'} (ลับ #${e.seq})`;
    case 'PARTNERSHIP_FORMED': return `จับคู่ ${e.a} + ${e.b}`;
    case 'LEG_ENDED': return `จบขาที่ ${e.leg} — ผู้นำ: ${camelName(String(e.ranking[0]))}`;
    case 'PAYOUT': return `${e.playerId} ${e.delta >= 0 ? '+' : ''}${e.delta} (${e.lines.join('; ') || '—'})`;
    case 'PARTNER_COPY': return `${e.playerId} ก็อปปี้ ${e.desc} +${e.amount} จาก ${e.from}`;
    case 'LEG_RESET': return `ขึ้นขาที่ ${e.leg} — เริ่มที่ ${e.starter}`;
    case 'RACE_FINISHED': return `จบการแข่งขัน! ${camelName(String(e.ranking[0]))} ชนะ${e.byBackwardCross ? ' (ข้ามเส้นถอยหลัง)' : ''}`;
    case 'OVERALL_REVEALED': return `เปิดแทงรวม ${e.category === 'WINNER' ? 'ผู้ชนะ' : 'ที่โหล่'}: ${e.cards.map((c) => `${c.playerId}=${camelName(String(c.camel))}`).join(', ') || '—'}`;
    case 'GAME_OVER': return `จบเกม! ชนะ: ${e.winners.join(', ')}`;
    case 'ACTION_REJECTED': return `ปฏิเสธ ${e.playerId}: ${e.code}`;
    default: return (e as { kind: string }).kind;
  }
}

const CAMEL_TH: Record<string, string> = {
  RED: 'แดง', YELLOW: 'เหลือง', GREEN: 'เขียว', BLUE: 'ฟ้า', PURPLE: 'ม่วง',
  BLACK: 'ดำ', WHITE: 'ขาว',
};
const CAMEL_HEX: Record<string, string> = {
  RED: '#d0483a', YELLOW: '#e6c619', GREEN: '#36b06c', BLUE: '#3b8fc4', PURPLE: '#9b5ec0',
  BLACK: '#555555', WHITE: '#eeeeee',
};
const camelName = (c: string): string => `${CAMEL_TH[c] ?? c} (${c})`;
const swatch = (c: string): string =>
  `<span class="swatch" style="background:${CAMEL_HEX[c] ?? '#999'}"></span>`;

interface SetupDraft { count: number; names: string[]; kinds: SeatKind[]; seed: string }

export class App {
  root: HTMLElement;
  screenHost: HTMLElement;
  glHost: HTMLElement;
  table: TableApp | null = null;
  glFailed: string | null = null;
  lastCue: CameraCue | null = null;
  session: Session | null = null;
  draft: SetupDraft = {
    count: 3,
    names: ['ผู้เล่น 1', 'ผู้เล่น 2', 'ผู้เล่น 3'],
    kinds: ['human', 'human', 'human'],
    seed: String(randomSeed()),
  };
  tileSide: Side = 'CHEER';
  overallCat: BetCategory = 'WINNER';
  private lastScreen = '';
  private tutorialOpen = false;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private botGen = 0;
  private aiFlashes = 0;
  private aiThinkMs: number[] = [];
  private aiLastTrace: Trace | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    // Persistent 3D host lives OUTSIDE the re-rendered screen area so the
    // WebGL context survives every DOM update (no context churn per click).
    this.glHost = document.createElement('div');
    this.glHost.id = 'gl-host';
    this.screenHost = document.createElement('div');
    this.screenHost.id = 'screen-host';
    root.append(this.glHost, this.screenHost);
    this.render();
    // Test/smoke hooks: read-only projections + pipeline entry. __table exposes
    // renderer-side reports for the sync tests (mapping verified, never rules).
    const hooks = {
      phase: () => this.session?.state.phase ?? 'NO_SESSION',
      screen: () => this.screen(),
      hash: () => (this.session ? hashState(this.session.state) : 'none'),
      save: () => (this.session ? save(this.session.state) : 'none'),
      legalCount: () => {
        const s = this.session?.state;
        if (!s || s.phase !== 'PLAYER_TURN') return 0;
        return legalIntents(s, activePlayer(s).id).length;
      },
      tryIntent: (intent: Intent) => {
        if (!this.session) return { ok: false, code: 'NO_SESSION' };
        const r = applyIntent(this.session, intent);
        this.render();
        return r.ok ? { ok: true } : { ok: false, code: r.code };
      },
    };
    (window as unknown as { __camel: unknown }).__camel = hooks;
    (window as unknown as { __table: unknown }).__table = {
      ready: () => this.table !== null,
      failed: () => this.glFailed,
      counts: () => this.table?.counts() ?? null,
      stats: () => this.table?.stats() ?? null,
      camelReport: () => this.table?.camelReport() ?? null,
      camelParts: () => this.table?.camelParts() ?? null,
      verifySync: () => this.table?.verifySync() ?? null,
      selected: () => this.table?.selectedInfo() ?? null,
      camera: () => this.table?.cameraState() ?? null,
    };
    (window as unknown as { __interact: unknown }).__interact = {
      armed: () => this.table?.interaction?.armed ?? null,      preview: () => this.table?.interaction?.preview ?? null,
      rings: () => this.table?.interaction?.legalRingPositions() ?? [],
      markers: () => this.table?.interaction?.markers() ?? null,
      side: () => this.table?.interaction?.side ?? null,
      category: () => this.table?.interaction?.category ?? null,
      selectedLabel: () => this.table?.interaction?.selectedLabel() ?? null,
      perf: () => this.table?.interaction?.perf() ?? null,
      lastPick: () => this.table?.interaction?.lastPick ?? null,
      cue: () => this.lastCue,
      hint: () => document.getElementById('hint')?.textContent ?? '',
      armTile: () => this.table?.interaction?.armTile(),
      armOverall: (category: BetCategory) => this.table?.interaction?.armOverall(category),
      setSide: (side: Side) => this.table?.interaction?.setSide(side),
      setCategory: (category: BetCategory) => this.table?.interaction?.setCategory(category),
      confirm: () => this.table?.interaction?.confirm(),
      cancel: () => this.table?.interaction?.cancel(),
      screenOf: (kind: string, id?: string) => this.table?.interaction?.screenOfKind(
        kind as 'pyramid' | 'space' | 'legpile' | 'overall' | 'camel' | 'placard', id ?? '',
      ) ?? null,
    };
    (window as unknown as { __present: unknown }).__present = {
      state: () => this.table?.presentState ?? 'NO_TABLE',
      presenting: () => this.table?.presenting ?? false,
      skip: () => this.table?.skipPresentation(),
      setSpeed: (m: 'normal' | 'fast') => this.table?.setSpeed(m),
      speed: () => this.table?.speed ?? 'normal',
      setRM: (v: boolean) => this.table?.setReducedMotion(v),
      beats: () => this.table?.lastPlanBeats() ?? 0,
      beatKinds: () => this.table?.lastBeatKinds() ?? [],
      dustPeak: () => (this.table as unknown as { dustPeak?: () => number })?.dustPeak?.() ?? null,
    };
    (window as unknown as { __ai: unknown }).__ai = {
      flashes: () => this.aiFlashes,
      thinkMs: () => [...this.aiThinkMs],
      lastTrace: () => this.aiLastTrace,
      seats: () => this.session?.seats.map((x) => ({ id: x.playerId, kind: x.kind })) ?? [],
    };
  }

  /** 3D debug snapshot: selection, camera, camel logic->world mapping, stats. */
  tableDebug(): string {
    if (this.glFailed) return `3D failed: ${this.glFailed}`;
    if (!this.table) return '3D not initialized';
    return JSON.stringify({
      selected: this.table.selectedInfo(),
      camera: this.table.cameraState(),
      camels: this.table.camelReport(),
      stats: this.table.stats(),
      armed: this.table.interaction?.armed ?? null,
      preview: this.table.interaction?.preview ?? null,
      markers: this.table.interaction?.markers() ?? null,
      cue: this.lastCue,
    }, null, 1);
  }
  screen(): string {
    if (!this.session) return 'setup';
    if (this.session.state.phase === 'GAME_OVER') return 'gameover';
    if (this.session.handoffFor) return 'handoff';
    return 'turn';
  }

  // ---------------- tutorial / help (Phase 10) ----------------
  private tutorialSeen(): boolean {
    try { return localStorage.getItem('cu-tutorial-seen') === '1'; } catch { return false; }
  }
  private markTutorialSeen(): void {
    try { localStorage.setItem('cu-tutorial-seen', '1'); } catch { /* private mode */ }
  }
  /** Shared Thai how-to content: 4 steps (UI_UX_SPEC §1). */
  viewTutorialSteps(): string {
    return `<ol class="tut-steps">
      <li><b>🎲 ทอยลูกเต๋า</b> — แตะพีระมิดกลางโต๊ะ หรือกดปุ่ม “ทอยลูกเต๋า” เพื่อให้อูฐเดิน (มีตั๋วพีระมิด 5 ใบต่อขา)</li>
      <li><b>🎯 วางไทล์</b> — เลือกช่องอูฐแล้ววางไทล์ “เชียร์ +1” หรือ “โห่ −1” (ไทล์ทำงานเมื่ออูฐเดินมาถึง)</li>
      <li><b>🎟️ เต็งขา</b> — ทายว่าอูฐตัวไหนจะนำเมื่อจบขา (ถูกได้เงินตามกอง)</li>
      <li><b>🤫 แทงรวมลับ</b> — ทายผู้ชนะ/ที่โหล่ของทั้งเกมด้วยการ์ดในมือ เก็บเป็นความลับจนจบเกม</li>
    </ol>
    <p class="note-line">จบขาแล้วได้เงิน — ใครมีเงินมากสุดตอนจบเกมคือผู้ชนะ</p>`;
  }
  /** Modal help (turn screen): opened from the top-bar วิธีเล่น button. */
  viewTutorialOverlay(): string {
    return `<div id="tutorial-overlay" class="tutorial-overlay" data-testid="tutorial-overlay" role="dialog" aria-modal="true" aria-label="วิธีเล่น">
      <div class="overlay-card tutorial-card">
        <h2>🎓 วิธีเล่นใน 4 ขั้น</h2>
        ${this.viewTutorialSteps()}
        <div class="handoff-actions">
          <button data-testid="tutorial-close" id="tutorial-close" class="primary">เข้าใจแล้ว — ปิด</button>
        </div>
      </div>
    </div>`;
  }

  start(count: number, names: string[], seed: number, kinds: SeatKind[] = []): void {
    this.cancelBot();
    this.session = createSession(count, names, seed, kinds);
    this.tileSide = 'CHEER';
    this.overallCat = 'WINNER';
    this.render();
  }

  submit(intent: Intent): void {
    if (!this.session || this.session.handoffFor) return;
    const r = applyIntent(this.session, intent);
    this.render();
    this.present(r.events);
  }

  /**
   * Hand committed events to the presenter (event-driven presentation).
   * Test pipeline (tryIntent) skips this and snaps — same sim, no show.
   * `instant`: bot->bot transitions snap immediately (still exact).
   */
  private present(events: GameEvent[], instant = false): void {
    if (!this.session || !this.table || this.glFailed) return;
    try {
      this.table.playEvents(events, this.session.state);
      if (instant) this.table.skipPresentation();
      this.render();
    } catch (e) {
      this.glFailed = String(e);
    }
  }

  render(): void {
    const sc = this.screen();
    if (sc === 'setup') this.screenHost.innerHTML = this.viewSetup();
    else if (sc === 'handoff') this.screenHost.innerHTML = this.viewHandoff();
    else if (sc === 'turn') this.screenHost.innerHTML = this.viewTurn();
    else this.screenHost.innerHTML = this.viewGameOver();
    this.wire();
    this.syncTable();
    this.maybeBotAct();
    // Keyboard focus follows OWNERSHIP changes only (never on same-screen
    // updates, so focus is never yanked mid-turn).
    if (sc !== this.lastScreen) {
      this.lastScreen = sc;
      const h = this.screenHost.querySelector(
        '#screen-setup h1, #screen-handoff h2, #banner-active, #screen-gameover h2',
      ) as HTMLElement | null;
      h?.setAttribute('tabindex', '-1');
      try {
        h?.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    }
  }

  /** Project sim state into the 3D table (renderer is a pure adapter). */
  private syncTable(): void {
    const sc = this.screen();
    const show = this.session !== null && sc !== 'setup';
    this.glHost.style.display = show ? 'block' : 'none';
    if (!show || !this.session) return;
    if (!this.table && !this.glFailed) {
      try {
        this.table = new TableApp(this.glHost);
        this.table.attachInteraction({
          getIntents: () => {
            const st = this.session?.state;
            if (!st || st.phase !== 'PLAYER_TURN' || this.session?.handoffFor) return [];
            return legalIntents(st, activePlayer(st).id);
          },
          getActiveId: () => {
            const st = this.session?.state;
            if (!st || st.phase !== 'PLAYER_TURN' || this.session?.handoffFor) return null;
            return activePlayer(st).id;
          },
          canInteract: () => {
            const st = this.session?.state;
            return !!st && st.phase === 'PLAYER_TURN' && !this.session?.handoffFor
              && !this.table?.presenting;
          },
          ownTileOnBoard: () => {
            const st = this.session?.state;
            if (!st) return false;
            return activePlayer(st).tile.location.kind === 'board';
          },
          dispatch: (intent) => {
            if (!this.session) return { ok: false, code: 'NO_SESSION' };
            const r = applyIntent(this.session, intent);
            this.table?.interaction?.revalidate();
            this.render();
            this.present(r.events);
            return r.ok ? { ok: true } : { ok: false, code: r.code };
          },
          onHint: () => undefined, // hint line is painted by TableApp directly
          onCue: (cue) => { this.lastCue = cue; },
          onChange: () => this.render(),
        });
      } catch (e) {
        // WebGL unavailable: DOM game remains fully playable (fallback).
        this.glFailed = String(e);
        const note = document.createElement('div');
        note.id = 'gl-fallback';
        note.textContent = '3D unavailable in this browser — DOM board active.';
        this.glHost.appendChild(note);
      }
    }
    try {
      // While presenting, meshes are mid-flight: never snap camels here
      // (playEvents owns them until COMPLETE/skip resolves to target).
      if (!this.table?.presenting) this.table?.sync(this.session.state);
      if (this.table) this.table.onPresentDone = () => this.render();
      const st = this.session.state;
      const key = st.phase === 'PLAYER_TURN'
        ? `${st.phase}:${st.players[st.activeIdx]!.id}:leg${st.leg}`
        : st.phase;
      this.table?.interactionTurn(key);
    } catch (e) {
      this.glFailed = String(e);
    }
  }

  // ---------------- setup ----------------
  viewSetup(): string {
    const seatKinds: { v: SeatKind; label: string }[] = [
      { v: 'human', label: 'คน' },
      { v: 'easy', label: 'บอท ง่าย' },
      { v: 'normal', label: 'บอท ปกติ' },
      { v: 'hard', label: 'บอท เก่ง' },
    ];
    const nameInputs = Array.from({ length: this.draft.count }, (_, i) => {
      const opts = seatKinds.map((k) =>
        `<option value="${k.v}"${(this.draft.kinds[i] ?? 'human') === k.v ? ' selected' : ''}>${k.label}</option>`,
      ).join('');
      return `<div class="seat-row"><span class="seat-badge">P${i}</span>` +
        `<input data-testid="name-${i}" data-name="${i}" aria-label="ชื่อผู้เล่น P${i}" value="${esc(this.draft.names[i] ?? '')}" />` +
        `<select data-testid="seat-kind-${i}" data-kind="${i}" aria-label="ประเภทที่นั่ง P${i}">${opts}</select></div>`;
    }).join('');
    const counts = [3, 4, 5, 6, 7, 8].map((n) =>
      `<option value="${n}"${n === this.draft.count ? ' selected' : ''}>${n} คน</option>`,
    ).join('');
    return `<div id="screen-setup">
      <div class="setup-card">
        <header class="setup-head">
          <div class="brand-big">🐫 <span>Camel Up</span> · ฉบับไทย</div>
          <h1>Camel Up 2nd Edition — โต๊ะอูฐไทย</h1>
          <p class="sub">เกมกระดานอูฐสุดป่วน: ทอยลูกเต๋า วางไทล์เชียร์/โห่ เต็งขา และแทงรวมลับ</p>
        </header>
        <div class="setup-grid">
          <section class="setup-form">
            <button data-testid="quick-solo" id="quick-solo" class="primary big quick-solo">🤖 เล่นคนเดียวกับบอท <small>(คุณ 1 + บอทปกติ 2)</small></button>
            <div class="or-line"><span>หรือตั้งค่าเองด้านล่าง</span></div>
            <label class="field">จำนวนผู้เล่น
              <select data-testid="setup-count" id="setup-count">${counts}</select>
            </label>
            <div class="seat-list">${nameInputs}</div>
            <p class="note-line">ประเภทที่นั่ง: <b>คน</b> = ผู้เล่นจริงบนเครื่องนี้ · <b>บอท</b> = คอมเล่นเอง (ง่าย/ปกติ/เก่ง)</p>
            <label class="field">ซีด (seed)
              <input data-testid="setup-seed" id="setup-seed" value="${esc(this.draft.seed)}" />
            </label>
            <p class="note-line">6+ คน: มีปุ่มจับคู่ (partnership) · ผลัดกันเล่นบนเครื่องเดียว</p>
            <button data-testid="start-game" id="start-game" class="primary big">▶ เริ่มเกม</button>
          </section>
          <aside class="setup-side">
            ${this.tutorialOpen || !this.tutorialSeen()
              ? `<div class="howto-card" id="tutorial-panel" data-testid="tutorial-panel">
                  <h3>🎓 วิธีเล่นใน 4 ขั้น</h3>
                  ${this.viewTutorialSteps()}
                  <div class="handoff-actions">
                    <button data-testid="tutorial-skip" id="tutorial-skip" class="ghost">ข้าม — ไม่ต้องแสดงอีก</button>
                  </div>
                </div>`
              : `<div class="howto-card">
                  <h3>🎓 วิธีเล่น</h3>
                  <p class="note-line">ลืมวิธีเล่นใช่ไหม? เปิดดูได้ตลอดเวลา</p>
                  <button data-testid="help-btn" id="help-btn" class="ghost">เปิดวิธีเล่น</button>
                </div>`}
          </aside>
        </div>
      </div>
    </div>`;
  }

  // ---------------- handoff ----------------
  viewHandoff(): string {
    const s = this.session!;
    const p = s.state.players.find((x) => x.id === s.handoffFor)!;
    const result = s.lastEvents.length
      ? `<h3>📜 ผลล่าสุด (สาธารณะ)</h3><div id="handoff-feed">${
        s.lastEvents.map((e) => `<div>${esc(describeEvent(e))}</div>`).join('')
      }</div>`
      : '';
    const kind = seatKind(s, p.id);
    if (kind !== 'human') {
      // Bot turn: thinking indicator only — the bot's hand is never rendered.
      return `<div id="screen-handoff">
        <div class="overlay-card handoff-card">
          <h2 data-testid="handoff-name">${esc(p.name)} (${p.id}) กำลังคิด…</h2>
          <div id="thinking" data-testid="thinking">🤖 บอท (${kind}) กำลังเลือก…</div>
          ${result}
          ${this.viewPresentBar()}
        </div>
      </div>`;
    }
    return `<div id="screen-handoff">
      <div class="overlay-card handoff-card">
        <h2 data-testid="handoff-name">ส่งเครื่องให้ ${esc(p.name)} (${p.id})</h2>
        <p class="note-line">🙈 อย่าให้คนอื่นเห็นมือ/แทงลับของคุณ</p>
        ${result}
        <div class="handoff-actions">
          <button data-testid="handoff-confirm" id="handoff-confirm" class="primary">ฉันคือ ${esc(p.name)} — เริ่มเทิร์น</button>
        </div>
        ${this.viewPresentBar()}
      </div>
    </div>`;
  }

  // ---------------- turn ----------------
  // VISIBILITY: this screen renders EXCLUSIVELY from playerView(me) — the
  // canonical masked projection. Own secrets read identically; others' secrets
  // do not exist in this object (structural masking, not CSS hiding).
  viewTurn(): string {
    const s = this.session!;
    const st = s.state;
    const meId = activePlayer(st).id;
    const v = playerView(st, meId);
    const me = v.players.find((p) => p.id === meId)!;
    const intents = legalIntents(st, meId);

    const rows = standings(st).map((r) =>
      `<tr><td>${swatch(r.camel)}${camelName(r.camel)}</td><td>${r.pos > 16 ? 'เข้าเส้น!' : r.pos < 1 ? 'หลังจุดเริ่ม' : r.pos}</td><td>${r.height}</td></tr>`,
    ).join('');

    let board = '';
    for (let pos = 1; pos <= 16; pos++) {
      const stack = v.stacks[String(pos)] ?? [];
      const tileOwner = v.players.find((p) => p.tile.location.kind === 'board' && p.tile.location.position === pos);
      board += `<div class="space" data-pos="${pos}"><b>${pos}</b>` +
        stack.map((c) => `<span class="camel" data-camel="${c}">${CAMEL_TH[c] ?? c}</span>`).join('') +
        (tileOwner ? `<span class="tile" data-tile="${tileOwner.id}">${tileOwner.tile.side === 'CHEER' ? '+1' : '−1'}(${tileOwner.id})</span>` : '') +
        `</div>`;
    }
    const behind = Object.keys(v.stacks).filter((k) => Number(k) < 1)
      .map((k) => `@${k}:[${v.stacks[k]!.join(',')}]`).join(' ') || '—';
    const finished = Object.keys(v.stacks).filter((k) => Number(k) > 16)
      .map((k) => `@${k}:[${v.stacks[k]!.join(',')}]`).join(' ') || '—';

    const dice = v.revealed.map((d) =>
      d.kind === 'GREY'
        ? `<span class="die-chip">🎲 เทา <b>${d.pips}</b> → ${d.greyColor === 'WHITE' ? 'ขาว' : 'ดำ'}</span>`
        : `<span class="die-chip">${swatch(String(d.color))}${camelName(String(d.color))} <b>${d.pips}</b></span>`,
    ).join('') || '<span class="muted">ยังไม่มีลูกเต๋าออก</span>';
    const piles = (Object.keys(v.legBetPiles) as RacingColor[]).map((c) =>
      `<span class="pile" title="${camelName(c)}">${swatch(c)}${CAMEL_TH[c] ?? c} <b>${v.legBetPiles[c].join(',') || 'หมด'}</b></span>`,
    ).join('');

    const myOverall = me.overall.map((b) => `${b.category}:${camelName(b.camel)}`).join(', ') || '—';
    const othersOverall = v.players.filter((p) => p.id !== me.id)
      .map((p) => {
        const n = (p as unknown as { overallCount?: number }).overallCount ?? p.overall.length;
        return `${esc(p.name)}: แทงแล้ว ${n} ใบ (ลับ)`;
      }).join('<br/>');

    const feed = v.log.slice(-8).map((e) => `<div>${esc(describeEvent(e))}</div>`).join('');

    // action groups (legal only — from sim)
    const has = (t: Intent['type']): boolean => intents.some((i) => i.type === t);
    let actions = '';
    if (has('ROLL')) {
      actions += `<button data-testid="action-ROLL" data-act="ROLL" class="primary big">🎲 ทอยลูกเต๋า <small>(ตั๋วเหลือ ${st.pyramidTicketsLeft})</small></button>`;
    }
    const legTargets = [...new Set(intents.filter((i) => i.type === 'TAKE_LEG_BET').map((i) => (i as { camel: RacingColor }).camel))];
    if (legTargets.length) {
      actions += `<fieldset><legend>เต็งขา — ทายอูฐที่จะนำเมื่อจบขา</legend>` + legTargets.map((c) => {
        const top = v.legBetPiles[c][0];
        return `<button data-testid="opt-leg-${c}" data-leg="${c}" title="${camelName(c)}">${swatch(c)}${CAMEL_TH[c] ?? c} <b>(${top})</b></button>`;
      }).join('') + `</fieldset>`;
    }
    if (has('PLACE_TILE') || has('MOVE_TILE')) {
      const isMove = me.tile.location.kind === 'board';
      const spaces = [...new Set(intents
        .filter((i) => i.type === 'PLACE_TILE' || i.type === 'MOVE_TILE')
        .map((i) => (i as { position: number }).position))].sort((a, b) => a - b);
      actions += `<fieldset><legend>${isMove ? 'ย้ายไทล์' : 'วางไทล์'} (เชียร์ +1 / โห่ −1)</legend>
        <button data-testid="arm-tile" data-arm="tile">🎯 เลือกช่องใน 3D</button>
        <button data-testid="side-CHEER" data-side="CHEER"${this.tileSide === 'CHEER' ? ' disabled' : ''}>เชียร์ +1</button>
        <button data-testid="side-BOO" data-side="BOO"${this.tileSide === 'BOO' ? ' disabled' : ''}>โห่ −1</button>
        <div class="pos-grid">${spaces.map((p) => `<button data-testid="opt-tile-${p}" data-tilepos="${p}">ช่อง ${p}</button>`).join('')}</div>
      </fieldset>`;
    }
    if (me.hand.length) {
      actions += `<fieldset><legend>แทงรวม — ทายผู้ชนะ/ที่โหล่ของทั้งเกม</legend>
        <button data-testid="arm-overall" data-arm="overall">🎯 เลือกอูฐใน 3D</button>
        <button data-testid="cat-WINNER" data-cat="WINNER"${this.overallCat === 'WINNER' ? ' disabled' : ''}>ผู้ชนะ</button>
        <button data-testid="cat-LOSER" data-cat="LOSER"${this.overallCat === 'LOSER' ? ' disabled' : ''}>ที่โหล่</button>
        <div class="pos-grid">${me.hand.map((c) => `<button data-testid="opt-all-${this.overallCat}-${c}" data-all="${c}" title="${camelName(c)}">${swatch(c)}${CAMEL_TH[c] ?? c}</button>`).join('')}</div>
      </fieldset>`;
    }
    const parts = intents.filter((i) => i.type === 'ENTER_PARTNERSHIP');
    if (parts.length) {
      actions += `<fieldset><legend>จับคู่</legend>` + parts.map((i) => {
        const t = (i as { targetPlayerId: string }).targetPlayerId;
        const tp = v.players.find((p) => p.id === t)!;
        return `<button data-testid="opt-part-${t}" data-part="${t}">จับคู่ ${esc(tp.name)}</button>`;
      }).join('') + `</fieldset>`;
    }

    const turnHint = this.table?.presenting
      ? 'กำลังเล่นแอนิเมชัน… (กด “ข้าม ⏩” ได้ที่แถบด้านบน)'
      : has('ROLL')
        ? 'ตาคุณ — แตะพีระมิดกลางโต๊ะ หรือกดปุ่ม “ทอยลูกเต๋า” เพื่อเริ่มตานี้'
        : 'เลือกการกระทำจากด้านล่าง หรือแตะชิ้นส่วนบนโต๊ะ 3D';

    const debug = (import.meta as unknown as { env: { DEV: boolean } }).env.DEV ? `
      <details id="debug"><summary>debug (dev only, masked view)</summary><pre>${esc(JSON.stringify({
        phase: st.phase, active: me.id, leg: st.leg, ticketsLeft: st.pyramidTicketsLeft,
        money: Object.fromEntries(v.players.map((p) => [p.id, p.money])),
        stacks: v.stacks, revealed: v.revealed, logLength: st.log.length,
        latest: st.log[st.log.length - 1] ?? null,
        aiTrace: this.aiLastTrace,
      }, null, 1))}</pre>
      <details><summary>player view (${me.id})</summary><pre>${esc(JSON.stringify(v))}</pre></details>
      <details><summary>3D table</summary><pre id="debug-3d">${esc(this.tableDebug())}</pre></details></details>` : '';

    const phaseTh = st.phase === 'PLAYER_TURN'
      ? (this.table?.presenting ? 'กำลังเล่นแอนิเมชัน…' : 'ตาคุณเลือกการกระทำ')
      : st.phase;
    // Contextual hint derived from the LEGAL intents (never invents options).
    // `has` is declared with the action groups below; compute after them.

    return `<div id="screen-turn" data-active-player="${me.id}">
      <header class="tb">
        <div class="tb-brand">🐫 <b>Camel Up</b></div>
        <h2 id="banner-active" class="tb-banner" data-testid="banner-active" role="status">ตาของ ${esc(me.name)} (${me.id}) — ขาที่ ${st.leg}</h2>
        <div class="tb-chips">
          <span class="chip" id="phase">${esc(phaseTh)}</span>
          <span class="chip">ซีด ${st.seed}</span>
        </div>
        <div class="tb-controls">
          <button data-testid="help-btn" id="help-btn" class="ghost">🎓 วิธีเล่น</button>
          ${this.viewPresentBar()}
        </div>
      </header>

      ${s.rejected ? `<div id="toast-error" data-testid="toast-error">⚠ ปฏิเสธ: ${esc(s.rejected)}</div>` : ''}

      <aside class="rail rail-left">
        <section class="card">
          <h3>🏆 อันดับอูฐ</h3>
          <table id="standings"><tr><th>อูฐ</th><th>ช่อง</th><th>ชั้น</th></tr>${rows}</table>
        </section>
        <section class="card">
          <h3>🎲 ลูกเต๋า / ตั๋วพีระมิด</h3>
          <div class="dice-line" id="revealed-dice">${dice}</div>
          <div class="line">ตั๋วพีระมิดเหลือ: <b id="tickets-left">${st.pyramidTicketsLeft}</b></div>
        </section>
        <section class="card">
          <h3>🎟️ กองเต็งขา</h3>
          <div id="leg-piles" class="piles">${piles}</div>
        </section>
        <section class="card">
          <h3>🗺️ กระดาน</h3>
          <div id="board">${board}</div>
          <div class="trays">
            <div>หลังจุดเริ่ม: <span id="tray-behind">${esc(behind)}</span></div>
            <div>เข้าเส้น: <span id="tray-finished">${esc(finished)}</span></div>
          </div>
        </section>
        ${debug}
      </aside>

      <aside class="rail rail-right">
        <section class="card card-me">
          <h3>👤 ของฉัน <span class="who">${esc(me.name)} (${me.id})</span></h3>
          <div class="stat-row">
            <div class="stat"><span class="stat-label">💰 เงิน</span><b id="my-money">${me.money}</b></div>
            <div class="stat"><span class="stat-label">🎫 ตั๋วพีระมิด</span><b id="my-tickets">${me.tickets}</b></div>
          </div>
          <div class="line">เต็งขา: <span id="my-legbets">${me.legBets.map((b) => `${camelName(b.camel)}(${b.value})`).join(', ') || '—'}</span></div>
          <div id="hand" data-owner="${me.id}" class="line hand">มือ: ${me.hand.map(camelName).join(', ') || 'หมด'}</div>
          <div class="line">แทงรวมของฉัน: <span id="my-overall" data-owner="${me.id}">${esc(myOverall)}</span></div>
          <div class="line muted">คนอื่น: <span id="others-overall">${othersOverall || '—'}</span></div>
          ${me.partnerId ? `<div class="line">คู่ของฉัน: <b>${me.partnerId}</b></div>` : ''}
        </section>
        <section class="card card-actions">
          <h3>🎯 ลงมือทำ</h3>
          <div id="turn-hint" class="turn-hint">${esc(turnHint)}</div>
          ${this.viewConfirmBar()}
          <div id="actions">${actions}</div>
        </section>
        <div class="side-buttons">
          <button data-testid="pass-device" id="pass-device" class="ghost">📱 ส่งเครื่อง (พักจอ)</button>
          <button data-testid="abandon-game" id="abandon-game" class="ghost danger">↩ เลิกเกมนี้</button>
        </div>
      </aside>

      <footer class="bottom">
        <div class="feed-head">📜 เหตุการณ์ล่าสุด</div>
        <div id="feed" aria-live="polite">${feed}</div>
      </footer>
      ${this.tutorialOpen ? this.viewTutorialOverlay() : ''}
    </div>`;
  }

  /** Presentation controls: shared by turn + handoff screens so skip/speed
   *  stay reachable while a sequence plays behind either screen. */
  viewPresentBar(): string {
    return `<div id="present-bar">
      <button data-testid="speed-toggle" id="speed-toggle">ความเร็ว: ${this.table?.speed === 'fast' ? 'เร็ว' : 'ปกติ'}</button>
      ${this.table?.presenting ? '<button data-testid="skip-btn" id="skip-btn">ข้าม ⏩</button>' : ''}
      <button data-testid="mute-btn" id="mute-btn">เสียง: ${this.table && !this.table.muted ? 'เปิด' : 'ปิด'}</button>
      <button data-testid="rm-toggle" id="rm-toggle">ลดการเคลื่อนไหว: ${this.table?.reducedMotion ? 'เปิด' : 'ปิด'}</button>
    </div>`;
  }

  /** Bot driver: auto-act bot seats through the normal Intent pipeline. */
  private maybeBotAct(): void {
    const s = this.session;
    if (!s || !s.handoffFor || s.state.phase !== 'PLAYER_TURN') return;
    if (this.table?.presenting) return; // chain after presentation via onDone
    const kind = seatKind(s, s.handoffFor);
    if (kind === 'human' || this.botTimer) return;
    const gen = this.botGen;
    const botId = s.handoffFor;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (gen !== this.botGen) return; // cancelled (rematch/setup/restart)
      const cur = this.session;
      if (!cur || cur.state.phase !== 'PLAYER_TURN' || cur.handoffFor !== botId) return;
      if (seatKind(cur, botId) === 'human') return;
      const policy = POLICIES[seatKind(cur, botId) as Exclude<SeatKind, 'human'>];
      const t0 = Date.now();
      let intent: Intent;
      let trace: Trace | undefined;
      try {
        const view = publicView(cur.state, botId);
        const ctx = {
          playerId: botId,
          seed: nextBotSeed(cur),
          deadlineMs: BOT_BUDGET[seatKind(cur, botId) as Exclude<SeatKind, 'human'>],
          trace: {} as Trace,
        };
        intent = policy.decide(view, ctx);
        trace = ctx.trace;
      } catch {
        // Deterministic fallback: always a legal Intent (never deadlocks).
        const legal = legalIntents(cur.state, botId);
        intent = legal[0]!;
      }
      this.aiFlashes += 1;
      this.aiThinkMs.push(Date.now() - t0);
      if (trace && trace.chosen) this.aiLastTrace = trace;
      const r = applyIntent(cur, intent);
      this.table?.interaction?.revalidate();
      this.render();
      // Instant visuals when no human watches the transition (bot->bot):
      // poses still snap exactly; feed still logs every GameEvent.
      const next = cur.state.phase === 'PLAYER_TURN' ? activePlayer(cur.state).id : null;
      this.present(r.events, !!next && seatKind(cur, next) !== 'human');
    }, 30); // yield-to-paint only; no gameplay effect
  }

  private cancelBot(): void {
    this.botGen += 1;
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }
  /** 3D confirm bar: SELECT -> PREVIEW -> CONFIRM -> DISPATCH (Phase 5). */
  viewConfirmBar(): string {
    const ctl = this.table?.interaction;
    const pv = ctl?.preview;
    if (!pv) {
      if (ctl?.armed) {
        return `<div id="confirm-bar" data-testid="confirm-bar" data-state="armed">
          <span>${ctl.armed.name === 'tile' ? 'เลือกช่องปลายทางใน 3D (วงแหวนทอง) หรือคลิกที่ว่างเพื่อยกเลิก' : 'เลือกอูฐบนกระดาน 3D หรือคลิกที่ว่างเพื่อยกเลิก'}</span>
          <button data-testid="cf-cancel" id="cf-cancel">ยกเลิก</button>
        </div>`;
      }
      return '';
    }
    let detail = '';
    if (pv.flow.name === 'tile' && pv.pos != null) {
      detail = `tile → ช่อง ${pv.pos} ฝั่ง
        <button data-testid="cf-side-CHEER" data-cfside="CHEER"${ctl.side === 'CHEER' ? ' disabled' : ''}>เชียร์ +1</button>
        <button data-testid="cf-side-BOO" data-cfside="BOO"${ctl.side === 'BOO' ? ' disabled' : ''}>โห่ −1</button>`;
    } else if (pv.flow.name === 'overall' && pv.camel) {
      detail = `แทงรวม ${camelName(pv.camel)}
        <button data-testid="cf-cat-WINNER" data-cfcat="WINNER"${ctl.category === 'WINNER' ? ' disabled' : ''}>ผู้ชนะ</button>
        <button data-testid="cf-cat-LOSER" data-cfcat="LOSER"${ctl.category === 'LOSER' ? ' disabled' : ''}>ที่โหล่</button>`;
    }
    return `<div id="confirm-bar" data-testid="confirm-bar" data-state="preview">
      <span id="confirm-text" data-testid="confirm-text">${detail}</span>
      <button data-testid="cf-ok" id="cf-ok">ยืนยัน</button>
      <button data-testid="cf-cancel" id="cf-cancel">ยกเลิก</button>
    </div>`;
  }

  // ---------------- game over ----------------
  viewGameOver(): string {
    const s = this.session!;
    const st = s.state;
    const table = [...st.players].sort((a, b) => b.money - a.money)
      .map((p) => `<tr><td>${esc(p.name)} (${p.id})</td><td>${p.money}</td><td>${st.winners!.includes(p.id) ? '🏆' : ''}</td></tr>`).join('');
    return `<div id="screen-gameover">
      <div class="overlay-card gameover-card">
        <h2>🏁 จบเกม! ชนะ: <span id="winners">${st.winners!.map((w) => {
          const p = st.players.find((x) => x.id === w)!;
          return esc(p.name);
        }).join(', ')}</span></h2>
        <div class="line">อันดับอูฐ: ${st.ranking!.map(camelName).join(' &gt; ')}</div>
        <table id="final-table"><tr><th>ผู้เล่น</th><th>เงิน</th><th></th></tr>${table}</table>
        ${this.viewPresentBar()}
        <div class="handoff-actions">
          <button data-testid="rematch" id="rematch" class="primary">🔁 รีแมตช์ (ทีมเดิม seed ใหม่)</button>
          <button data-testid="back-setup" id="back-setup" class="ghost">⚙ ตั้งค่าใหม่</button>
        </div>
      </div>
    </div>`;
  }

  // ---------------- wiring ----------------
  wire(): void {
    const q = (sel: string): HTMLElement | null => this.root.querySelector(sel);
    const qAll = (sel: string): HTMLElement[] =>
      [...this.root.querySelectorAll(sel)] as HTMLElement[];

    const count = q('#setup-count') as HTMLSelectElement | null;
    if (count) {
      count.onchange = () => {
        this.draft.count = Number(count.value);
        while (this.draft.names.length < this.draft.count) {
          this.draft.names.push(`ผู้เล่น ${this.draft.names.length + 1}`);
        }
        while (this.draft.kinds.length < this.draft.count) {
          this.draft.kinds.push('human');
        }
        this.render();
      };
    }
    qAll('[data-name]').forEach((el) => {
      (el as HTMLInputElement).onchange = () => {
        this.draft.names[Number((el as HTMLElement).dataset.name)] = (el as HTMLInputElement).value;
      };
    });
    qAll('[data-kind]').forEach((el) => {
      (el as HTMLSelectElement).onchange = () => {
        this.draft.kinds[Number((el as HTMLElement).dataset.kind)] = (el as HTMLSelectElement).value as SeatKind;
      };
    });
    const quickSolo = q('#quick-solo');
    if (quickSolo) {
      quickSolo.onclick = () => {
        const seedRaw = (q('#setup-seed') as HTMLInputElement | null)?.value ?? '';
        const seed = /^-?\d+$/.test(seedRaw.trim()) ? Number(seedRaw) : randomSeed();
        this.start(3, ['คุณ', 'บอท 1', 'บอท 2'], seed, ['human', 'normal', 'normal']);
      };
    }
    const start = q('#start-game');
    if (start) {
      start.onclick = () => {
        const seedRaw = (q('#setup-seed') as HTMLInputElement | null)?.value ?? '';
        const seed = /^-?\d+$/.test(seedRaw.trim()) ? Number(seedRaw) : randomSeed();
        const names = Array.from({ length: this.draft.count },
          (_, i) => (this.draft.names[i] ?? '').trim() || `ผู้เล่น ${i + 1}`);
        const kinds = Array.from({ length: this.draft.count },
          (_, i) => this.draft.kinds[i] ?? 'human' as SeatKind);
        this.start(this.draft.count, names, seed, kinds);
      };
    }
    const help = q('#help-btn');
    if (help) help.onclick = () => { this.tutorialOpen = true; this.render(); };
    const tutSkip = q('#tutorial-skip');
    if (tutSkip) tutSkip.onclick = () => { this.tutorialOpen = false; this.markTutorialSeen(); this.render(); };
    const tutClose = q('#tutorial-close');
    if (tutClose) tutClose.onclick = () => { this.tutorialOpen = false; this.markTutorialSeen(); this.render(); };
    const hc = q('#handoff-confirm');
    if (hc && this.session) hc.onclick = () => { confirmHandoff(this.session!); this.render(); };
    const pd = q('#pass-device');
    if (pd && this.session) pd.onclick = () => { passDevice(this.session!); this.render(); };
    const ab = q('#abandon-game');
    if (ab) ab.onclick = () => { this.cancelBot(); this.session = null; this.render(); };

    qAll('[data-act]').forEach((el) => {
      el.onclick = () => this.submit({ type: (el as HTMLElement).dataset.act as 'ROLL' });
    });
    qAll('[data-leg]').forEach((el) => {
      el.onclick = () => this.submit({ type: 'TAKE_LEG_BET', camel: (el as HTMLElement).dataset.leg as RacingColor });
    });
    qAll('[data-side]').forEach((el) => {
      el.onclick = () => { this.tileSide = (el as HTMLElement).dataset.side as Side; this.render(); };
    });
    qAll('[data-tilepos]').forEach((el) => {
      el.onclick = () => {
        const pos = Number((el as HTMLElement).dataset.tilepos);
        const s = this.session!;
        const me = activePlayer(s.state);
        this.submit(me.tile.location.kind === 'board'
          ? { type: 'MOVE_TILE', position: pos, side: this.tileSide }
          : { type: 'PLACE_TILE', position: pos, side: this.tileSide });
      };
    });
    qAll('[data-cat]').forEach((el) => {
      el.onclick = () => { this.overallCat = (el as HTMLElement).dataset.cat as BetCategory; this.render(); };
    });
    qAll('[data-arm]').forEach((el) => {
      el.onclick = () => {
        const kind = (el as HTMLElement).dataset.arm;
        if (kind === 'tile') this.table?.interaction?.armTile();
        else this.table?.interaction?.armOverall(this.overallCat);
      };
    });
    qAll('[data-cfside]').forEach((el) => {
      el.onclick = () => {
        this.table?.interaction?.setSide((el as HTMLElement).dataset.cfside as Side);
      };
    });
    qAll('[data-cfcat]').forEach((el) => {
      el.onclick = () => {
        this.table?.interaction?.setCategory((el as HTMLElement).dataset.cfcat as BetCategory);
      };
    });
    const cfOk = q('#cf-ok');
    if (cfOk) cfOk.onclick = () => this.table?.interaction?.confirm();
    const cfCancel = q('#cf-cancel');
    if (cfCancel) cfCancel.onclick = () => this.table?.interaction?.cancel();
    const spd = q('#speed-toggle');
    if (spd) spd.onclick = () => {
      const next = this.table?.speed === 'fast' ? 'normal' : 'fast';
      this.table?.setSpeed(next);
      this.table?.audio.play('ui');
      this.render();
    };
    const skp = q('#skip-btn');
    if (skp) skp.onclick = () => this.table?.skipPresentation();
    const mut = q('#mute-btn');
    if (mut) mut.onclick = () => {
      this.table?.setMuted(!(this.table?.muted ?? true));
      this.render();
    };
    const rmt = q('#rm-toggle');
    if (rmt) rmt.onclick = () => {
      this.table?.setReducedMotion(!this.table?.reducedMotion);
      this.render();
    };
    qAll('[data-all]').forEach((el) => {
      el.onclick = () => this.submit({
        type: 'PLACE_OVERALL', category: this.overallCat, camel: (el as HTMLElement).dataset.all as RacingColor,
      });
    });
    qAll('[data-part]').forEach((el) => {
      el.onclick = () => this.submit({
        type: 'ENTER_PARTNERSHIP', targetPlayerId: (el as HTMLElement).dataset.part!,
      });
    });
    const rm = q('#rematch');
    if (rm && this.session) {
      rm.onclick = () => {
        this.cancelBot();
        this.session = rematch(this.session!, randomSeed());
        this.render();
      };
    }
    const bs = q('#back-setup');
    if (bs) bs.onclick = () => { this.cancelBot(); this.session = null; this.render(); };
  }
}
