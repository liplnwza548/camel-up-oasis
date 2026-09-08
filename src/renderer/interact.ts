// Phase 5 interaction layer.
// - Intent Translator (translatePick / buildConfirmIntent): PURE, unit-tested.
//   Derives everything from sim `legalIntents`. No rules live here or in meshes.
// - InteractionController: PointerEvents (mouse/touch/pen ready), tap-vs-drag
//   disambiguation, hover (1 raycast/frame max), select, preview+confirm/cancel,
//   input lock + priority, CameraCue hooks for Phase 6. No GameState mutation:
//   the ONLY way out is deps.dispatch(intent) -> simulation.
import * as THREE from 'three';
import type { BetCategory, CamelColor, Intent, RacingColor, Side } from '../sim/index.js';
import { isRacing } from '../sim/index.js';
import { spaceAnchor, tileAnchor } from './layout.js';

export type LogicalPick =
  | { kind: 'pyramid' }
  | { kind: 'legpile'; camel: RacingColor }
  | { kind: 'overall'; category: BetCategory }
  | { kind: 'space'; pos: number }
  | { kind: 'camel'; camel: CamelColor }
  | { kind: 'tile'; owner: string }
  | { kind: 'placard'; playerId: string }
  | { kind: 'pyramid-tickets' }
  | { kind: 'other' };

export type Flow =
  | { name: 'tile' }
  | { name: 'overall'; category: BetCategory }
  | null;

export type TranslateOut =
  | { effect: 'dispatch'; intent: Intent }
  | { effect: 'arm'; flow: Exclude<Flow, null>; hint: string }
  | { effect: 'preview'; flow: Exclude<Flow, null>; targetKey: string; hint: string }
  | { effect: 'select'; info: string }
  | { effect: 'cancel' }
  | { effect: 'ignore'; hint: string };

export interface Ctx { activeId: string; ownTileOnBoard: boolean }

const has = (intents: Intent[], t: Intent['type']): boolean => intents.some((i) => i.type === t);
const tileIntents = (intents: Intent[]): Extract<Intent, { type: 'PLACE_TILE' | 'MOVE_TILE' }>[] =>
  intents.filter((i) => i.type === 'PLACE_TILE' || i.type === 'MOVE_TILE') as Extract<Intent, { type: 'PLACE_TILE' | 'MOVE_TILE' }>[];
export function legalTileTargets(intents: Intent[]): number[] {
  return [...new Set(tileIntents(intents).map((i) => i.position))].sort((a, b) => a - b);
}

/**
 * Translate one logical pick into an interaction effect.
 * Pure: (legal intents, pick, flow, context) -> effect. All legality from sim.
 */
export function translatePick(
  intents: Intent[], pick: LogicalPick, flow: Flow, ctx: Ctx,
): TranslateOut {
  if (flow?.name === 'tile') {
    if (pick.kind === 'space') {
      const ok = tileIntents(intents).some((i) => i.position === pick.pos);
      return ok
        ? { effect: 'preview', flow, targetKey: `space:${pick.pos}`, hint: `ช่อง ${pick.pos} — ตรวจแล้วกดยืนยัน` }
        : { effect: 'ignore', hint: `วางช่อง ${pick.pos} ไม่ได้ (เต็ม/ติดกัน/มีอูฐ)` };
    }
    if (pick.kind === 'tile') {
      return { effect: 'arm', flow, hint: 'ย้าย tile: เลือกช่องปลายทาง (วงแหวนทอง)' };
    }
    if (pick.kind === 'other') return { effect: 'cancel' };
    return { effect: 'ignore', hint: 'กำลังวาง tile — เลือกช่องปลายทางหรือคลิกที่ว่างเพื่อยกเลิก' };
  }
  if (flow?.name === 'overall') {
    if (pick.kind === 'camel') {
      if (!isRacing(pick.camel)) return { effect: 'ignore', hint: 'แทงอูฐบ้าไม่ได้' };
      return {
        effect: 'preview', flow, targetKey: `camel:${pick.camel}`,
        hint: `แทงรวม ${flow.category === 'WINNER' ? 'ผู้ชนะ' : 'ที่โหล่'}: ${pick.camel} — กดยืนยัน`,
      };
    }
    if (pick.kind === 'overall') {
      if (pick.category !== flow.category) {
        return { effect: 'arm', flow: { name: 'overall', category: pick.category }, hint: 'เปลี่ยนเป็นแทงอีกฝั่ง — เลือกอูฐบนกระดาน' };
      }
      return { effect: 'ignore', hint: 'เลือกอูฐบนกระดานได้เลย' };
    }
    if (pick.kind === 'other') return { effect: 'cancel' };
    return { effect: 'ignore', hint: 'กำลังแทงรวม — เลือกอูฐ หรือคลิกที่ว่างเพื่อยกเลิก' };
  }
  // idle (no flow)
  switch (pick.kind) {
    case 'pyramid':
      return has(intents, 'ROLL')
        ? { effect: 'dispatch', intent: { type: 'ROLL' } }
        : { effect: 'ignore', hint: 'ทอยตอนนี้ไม่ได้ (หมดตั๋ว/ไม่ใช่จังหวะทอย)' };
    case 'legpile': {
      const found = intents.find((i) => i.type === 'TAKE_LEG_BET' && i.camel === pick.camel);
      return found
        ? { effect: 'dispatch', intent: found }
        : { effect: 'ignore', hint: `กองเต็ง ${pick.camel} หมดแล้ว` };
    }
    case 'overall':
      return {
        effect: 'arm', flow: { name: 'overall', category: pick.category },
        hint: `แทงรวม${pick.category === 'WINNER' ? 'ผู้ชนะ' : 'ที่โหล่'} — เลือกอูฐบนกระดาน`,
      };
    case 'tile':
      if (pick.owner === ctx.activeId && (has(intents, 'PLACE_TILE') || has(intents, 'MOVE_TILE'))) {
        return {
          effect: 'arm', flow: { name: 'tile' },
          hint: ctx.ownTileOnBoard ? 'ย้าย tile: เลือกช่องปลายทาง' : 'วาง tile: เลือกช่องปลายทาง (วงแหวนทอง)',
        };
      }
      return { effect: 'select', info: `tile ของ ${pick.owner}` };
    case 'space':
      return { effect: 'select', info: `ช่อง ${pick.pos}` };
    case 'camel':
      return { effect: 'select', info: `${pick.camel}` };
    case 'placard': {
      const found = intents.find((i) => i.type === 'ENTER_PARTNERSHIP' && i.targetPlayerId === pick.playerId);
      return found
        ? { effect: 'dispatch', intent: found }
        : { effect: 'select', info: `ผู้เล่น ${pick.playerId}` };
    }
    default:
      return { effect: 'ignore', hint: '' };
  }
}

/** Build the confirm-time intent from flow+target, re-validated against FRESH intents. */
export function buildConfirmIntent(
  intents: Intent[],
  flow: Exclude<Flow, null>,
  targetKey: string,
  opts: { side: Side; category: BetCategory },
): Intent | null {
  if (flow.name === 'tile') {
    const pos = Number(targetKey.split(':')[1]);
    const base = tileIntents(intents).find((i) => i.position === pos);
    if (!base) return null;
    return base.type === 'PLACE_TILE'
      ? { type: 'PLACE_TILE', position: pos, side: opts.side }
      : { type: 'MOVE_TILE', position: pos, side: opts.side };
  }
  const camel = targetKey.split(':')[1] as RacingColor;
  const found = intents.find(
    (i) => i.type === 'PLACE_OVERALL' && i.category === opts.category && i.camel === camel,
  );
  return found ?? null;
}

// ---------------------------------------------------------------------------

export interface CameraCue {
  type: 'arm' | 'preview' | 'confirm' | 'cancel' | 'select' | 'dispatch';
  flow?: string;
  targetId?: string;
}

export interface InteractDeps {
  canvas: HTMLCanvasElement;
  camera: THREE.Camera;
  scene: THREE.Scene;
  getIntents: () => Intent[];
  getActiveId: () => string | null;
  canInteract: () => boolean;
  ownTileOnBoard: () => boolean;
  dispatch: (intent: Intent) => { ok: boolean; code?: string };
  onHint: (text: string) => void;
  onCue: (cue: CameraCue) => void;
  onChange: () => void;
}

export interface PreviewState {
  flow: Exclude<Flow, null>;
  targetKey: string;
  pos: number | null;
  camel: RacingColor | null;
}

const TAP_SLOP_PX = 7;

export class InteractionController {
  armed: Exclude<Flow, null> | null = null;
  preview: PreviewState | null = null;
  side: Side = 'CHEER';
  category: BetCategory = 'WINNER';
  selectInfo: string | null = null;
  private turnKey = '';
  private down: { x: number; y: number } | null = null;
  private selectedMesh: THREE.Object3D | null = null;
  /** Last tap's resolved pick (debug/test hook). */
  lastPick: string | null = null;
  private ndc = new THREE.Vector2();
  private hoverDirty = false;
  private hovered: THREE.Object3D | null = null;
  private raycaster = new THREE.Raycaster();
  private tmpV = new THREE.Vector3();
  private rings: THREE.Mesh[] = [];
  private ghost: THREE.Mesh;
  private group = new THREE.Group();
  private raycasts = 0;
  private lastMs = 0;

  constructor(private deps: InteractDeps) {
    // legal-target rings (pooled, max 15 spaces 2..16)
    const ringGeo = new THREE.RingGeometry(0.72, 0.92, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#f7dc6f', transparent: true, opacity: 0.85, side: THREE.DoubleSide,
    });
    for (let i = 0; i < 15; i++) {
      const r = new THREE.Mesh(ringGeo, ringMat);
      r.rotation.x = -Math.PI / 2;
      r.visible = false;
      r.userData = { kind: 'ring', helper: true };
      this.rings.push(r);
      this.group.add(r);
    }
    this.ghost = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.1, 0.7),
      new THREE.MeshStandardMaterial({ color: '#229954', transparent: true, opacity: 0.75 }),
    );
    this.ghost.visible = false;
    this.ghost.userData = { kind: 'ghost', helper: true };
    this.group.add(this.ghost);
    deps.scene.add(this.group);

    deps.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.down = { x: e.clientX, y: e.clientY };
    });
    deps.canvas.addEventListener('pointerup', (e) => {
      if (e.button !== 0 || !this.down) return;
      const dx = e.clientX - this.down.x;
      const dy = e.clientY - this.down.y;
      this.down = null;
      // Drags belong to the camera; taps belong to gameplay (input priority).
      if (dx * dx + dy * dy > TAP_SLOP_PX * TAP_SLOP_PX) return;
      this.tap(e);
    });
    deps.canvas.addEventListener('pointermove', (e) => {
      const rect = deps.canvas.getBoundingClientRect();
      this.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.hoverDirty = true;
    });
  }

  // ---- public API (DOM buttons + tests) ----
  armTile(): void {
    this.setArmed({ name: 'tile' }, 'วาง/ย้าย tile: เลือกช่องปลายทาง (วงแหวนทอง)');
  }

  armOverall(category: BetCategory): void {
    this.category = category;
    this.setArmed({ name: 'overall', category }, 'แทงรวม — เลือกอูฐบนกระดาน');
  }

  confirm(): void {
    if (!this.preview) return;
    const intents = this.deps.getIntents();
    const intent = buildConfirmIntent(intents, this.preview.flow, this.preview.targetKey, {
      side: this.side, category: this.category,
    });
    if (!intent) {
      this.clearAll();
      this.deps.onHint('เป้าหมายใช้ไม่ได้แล้ว — เลือกใหม่');
      this.deps.onChange();
      return;
    }
    const r = this.deps.dispatch(intent);
    this.clearAll();
    this.deps.onCue({ type: 'confirm', flow: this.preview?.flow.name });
    if (!r.ok) this.deps.onHint(`ถูกปฏิเสธ: ${r.code}`);
    this.deps.onChange();
  }

  cancel(): void {
    if (!this.armed && !this.preview) return;
    this.clearAll();
    this.deps.onHint('');
    this.deps.onCue({ type: 'cancel' });
    this.deps.onChange();
  }

  /** Call when turn/phase/leg changes: stale previews die, selection survives. */
  setTurnKey(key: string): void {
    if (key === this.turnKey) return;
    this.turnKey = key;
    this.armed = null;
    this.preview = null;
    this.refreshMarkers();
    this.deps.onHint('');
  }

  /** Re-validate after any same-turn dispatch (e.g. DOM action while armed). */
  revalidate(): void {
    if (!this.armed && !this.preview) return;
    const intents = this.deps.getIntents();
    if (this.armed?.name === 'tile' && !intents.some((i) => i.type === 'PLACE_TILE' || i.type === 'MOVE_TILE')) {
      this.clearAll();
    } else if (this.preview) {
      const still = buildConfirmIntent(intents, this.preview.flow, this.preview.targetKey, {
        side: this.side, category: this.category,
      });
      if (!still) this.preview = null;
    }
    this.refreshMarkers();
  }

  legalRingPositions(): number[] {
    return legalTileTargets(this.deps.getIntents());
  }

  selectedLabel(): string | null {
    return this.selectInfo;
  }

  /** Display-only selection report (logical id + world pos, never rules). */
  describeSelection(): { kind: string; id: string | null; world: [number, number, number] } | null {
    if (!this.selectedMesh) return null;
    const u = this.selectedMesh.userData as Record<string, unknown>;
    const p = new THREE.Vector3();
    this.selectedMesh.getWorldPosition(p);
    const id = (u.camel ?? u.owner ?? u.die ?? u.holder ?? null) as string | null;
    return { kind: String(u.kind ?? u.rootKind ?? 'unknown'), id, world: [p.x, p.y, p.z] };
  }

  perf(): { raycasts: number; lastMs: number } {
    return { raycasts: this.raycasts, lastMs: this.lastMs };
  }

  /** Screen-space (page px) position of the first mesh matching userData. */
  screenOf(match: (u: Record<string, unknown>) => boolean): { x: number; y: number } | null {    const found = this.findMesh(match);
    if (!found) return null;
    found.getWorldPosition(this.tmpV);
    this.tmpV.project(this.deps.camera);
    if (this.tmpV.z > 1) return null;
    const rect = this.deps.canvas.getBoundingClientRect();
    return {
      x: rect.left + ((this.tmpV.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - this.tmpV.y) / 2) * rect.height,
    };
  }

  /** Named-object screen lookup for tests/debug (stable logical ids). */
  screenOfKind(kind: 'pyramid' | 'space' | 'legpile' | 'overall' | 'camel' | 'placard', id = ''): { x: number; y: number } | null {
    return this.screenOf((u) => {
      if (kind === 'pyramid') return u.rootKind === 'pyramid' || u.kind === 'pyramid';
      if (kind === 'space') return u.kind === 'space' && String(u.pos) === id;
      if (kind === 'legpile') return u.kind === 'legpile' && u.camel === id;
      if (kind === 'overall') return u.kind === 'overall' && u.category === id;
      if (kind === 'camel') return (u.camel as string) === id && !!u.entity;
      if (kind === 'placard') return u.kind === 'coins' && u.owner === id;
      return false;
    });
  }

  /** Visible helper counts (rings + ghost) for tests. */
  markers(): { rings: number; ghost: boolean } {
    return { rings: this.rings.filter((r) => r.visible).length, ghost: this.ghost.visible };
  }

  setSide(side: Side): void {
    this.side = side;
    this.refreshMarkers();
    this.deps.onChange();
  }

  setCategory(category: BetCategory): void {
    this.category = category;
    this.deps.onChange();
  }

  /** Per-frame upkeep: at most one hover raycast, only when the pointer moved. */
  frame(): void {
    if (!this.hoverDirty) return;
    this.hoverDirty = false;
    if (!this.deps.canInteract()) {
      this.setHover(null);
      return;
    }
    const t0 = performance.now();
    this.raycaster.setFromCamera(this.ndc, this.deps.camera);
    this.raycasts += 1;
    const hits = this.raycaster.intersectObjects(this.deps.scene.children, true);
    let target: THREE.Object3D | null = null;
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && !o.userData.entity) o = o.parent;
      if (o && !o.userData.helper) {
        target = o;
        break;
      }
    }
    this.lastMs = performance.now() - t0;
    this.setHover(target);
  }

  // ---- internals ----
  private findMesh(match: (u: Record<string, unknown>) => boolean): THREE.Object3D | null {
    let out: THREE.Object3D | null = null;
    this.deps.scene.traverse((o) => {
      if (!out && o.userData.entity && match(o.userData as Record<string, unknown>)) out = o;
    });
    return out;
  }

  private setHover(o: THREE.Object3D | null): void {
    if (o === this.hovered) return;
    if (this.hovered) this.hovered.scale.setScalar(1);
    this.hovered = o;
    if (o) {
      o.scale.setScalar(1.06);
      this.deps.canvas.style.cursor = 'pointer';
    } else {
      this.deps.canvas.style.cursor = 'default';
      if (!this.preview && !this.armed) this.deps.onHint('');
    }
  }

  private tap(e: PointerEvent): void {
    if (!this.deps.canInteract()) return; // input lock: handoff/gameover/modal-off
    const rect = this.deps.canvas.getBoundingClientRect();
    this.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.deps.camera);
    const hits = this.raycaster.intersectObjects(this.deps.scene.children, true);
    const activeId = this.deps.getActiveId();
    if (!activeId) return;
    const flow: Flow = this.preview?.flow ?? this.armed;
    // Targeting mode: prefer actionable kinds along the ray so tall stacks
    // can't swallow clicks meant for the space/camel behind them. Falls back
    // to normal resolution (empty -> cancel, other -> ignore).
    let found = null;
    if (flow?.name === 'tile') {
      found = this.firstMatch(hits, (u) => u.kind === 'space');
    } else if (flow?.name === 'overall') {
      found = this.firstMatch(hits, (u) => !!u.camel);
    }
    found ??= this.toLogical(hits);
    const pick: LogicalPick = found?.pick ?? { kind: 'other' };
    this.lastPick = JSON.stringify(pick);
    const out = translatePick(this.deps.getIntents(), pick, flow, {
      activeId,
      ownTileOnBoard: this.deps.ownTileOnBoard(),
    });
    if (out.effect === 'select' && found) this.selectedMesh = found.mesh;
    this.applyEffect(out);
  }

  /** First entity along the ray matching a predicate (helpers skipped). */
  private firstMatch(
    hits: THREE.Intersection[],
    match: (u: Record<string, unknown>) => boolean,
  ): { pick: LogicalPick; mesh: THREE.Object3D } | null {
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && !o.userData.entity) o = o.parent;
      if (!o || o.userData.helper) continue;
      const u = o.userData as Record<string, unknown>;
      if (!match(u)) continue;
      if (u.kind === 'space') return { pick: { kind: 'space', pos: u.pos as number }, mesh: o };
      if (u.camel) return { pick: { kind: 'camel', camel: u.camel as CamelColor }, mesh: o };
    }
    return null;
  }

  private toLogical(hits: THREE.Intersection[]): { pick: LogicalPick; mesh: THREE.Object3D } | null {
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && !o.userData.entity) o = o.parent;
      if (!o || o.userData.helper) continue;
      const u = o.userData as Record<string, unknown>;
      if (u.rootKind === 'pyramid' || u.kind === 'pyramid') return { pick: { kind: 'pyramid' }, mesh: o };
      if (u.kind === 'legpile') return { pick: { kind: 'legpile', camel: u.camel as RacingColor }, mesh: o };
      if (u.kind === 'overall') return { pick: { kind: 'overall', category: u.category as BetCategory }, mesh: o };
      if (u.kind === 'space') return { pick: { kind: 'space', pos: u.pos as number }, mesh: o };
      if (u.camel) return { pick: { kind: 'camel', camel: u.camel as CamelColor }, mesh: o };
      if (u.kind === 'tile') return { pick: { kind: 'tile', owner: u.owner as string }, mesh: o };
      if (u.kind === 'coins') return { pick: { kind: 'placard', playerId: u.owner as string }, mesh: o };
      return { pick: { kind: 'other' }, mesh: o };
    }
    return null;
  }

  private applyEffect(out: ReturnType<typeof translatePick>): void {
    switch (out.effect) {
      case 'dispatch': {
        const r = this.deps.dispatch(out.intent);
        this.clearAll();
        this.deps.onCue({ type: 'dispatch' });
        if (!r.ok) this.deps.onHint(`ถูกปฏิเสธ: ${r.code}`);
        this.deps.onChange();
        break;
      }
      case 'arm':
        this.setArmed(out.flow, out.hint);
        break;
      case 'preview': {
        const [head, tail] = out.targetKey.split(':');
        this.preview = {
          flow: out.flow,
          targetKey: out.targetKey,
          pos: head === 'space' ? Number(tail) : null,
          camel: head === 'camel' ? (tail as RacingColor) : null,
        };
        this.refreshMarkers();
        this.deps.onHint(out.hint);
        this.deps.onCue({ type: 'preview', flow: out.flow.name, targetId: out.targetKey });
        this.deps.onChange();
        break;
      }
      case 'select':
        this.selectInfo = out.info;
        this.deps.onHint(out.info);
        this.deps.onCue({ type: 'select', targetId: out.info });
        break;
      case 'cancel':
        this.clearAll();
        this.deps.onCue({ type: 'cancel' });
        this.deps.onChange();
        break;
      case 'ignore':
        if (out.hint) this.deps.onHint(out.hint);
        break;
    }
  }

  private setArmed(flow: Exclude<Flow, null>, hint: string): void {
    this.armed = flow;
    this.preview = null;
    if (flow.name === 'overall') this.category = flow.category;
    this.refreshMarkers();
    this.deps.onHint(hint);
    this.deps.onCue({ type: 'arm', flow: flow.name });
    this.deps.onChange();
  }

  private clearAll(): void {
    this.armed = null;
    this.preview = null;
    this.refreshMarkers();
  }

  private refreshMarkers(): void {
    const spots = this.armed?.name === 'tile' || this.preview?.flow.name === 'tile'
      ? legalTileTargets(this.deps.getIntents())
      : [];
    this.rings.forEach((r, i) => {
      if (i < spots.length) {
        const a = spaceAnchor(spots[i]!);
        r.position.set(a.x, 0.09, a.z);
        r.visible = true;
      } else {
        r.visible = false;
      }
    });
    if (this.preview?.pos != null) {
      const a = tileAnchor(this.preview.pos);
      this.ghost.position.set(a.x, 0.08, a.z);
      (this.ghost.material as THREE.MeshStandardMaterial).color.set(
        this.side === 'CHEER' ? '#229954' : '#c0392b',
      );
      this.ghost.visible = true;
    } else {
      this.ghost.visible = false;
    }
  }
}
