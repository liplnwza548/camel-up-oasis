# Camel Up 2nd Edition — Oasis 3D v4 (Party Online Edition) Execution Plan

> **Prepared by:** Antigravity (AGY) for Philip
> **Target Executor:** OpenCode (`opencode/deepseek-v4.1-flash-free`) or OpenBot
> **Reviewer:** Antigravity (AGY)
> **Prerequisite:** Oasis 3D v3 (M1–M5) PASS (65/65 Playwright, 122/122 Vitest + 10k soak)

---

## 0. Hard Guardrails (MUST FOLLOW — Violations = Automatic Reject)

1. **Pure Simulation Boundary (`AGENTS.md`):**
   - **NEVER** edit `src/sim/**` or `src/ai/**` (must remain **0 diff**).
   - Outside `src/sim/`, import only from `../sim/index.js` (ESM `.js` extensions).
   - All game mutations must go through `applyIntent()` in `src/ui/session.ts`.
2. **Online & Hot-Seat Privacy (`docs/VISIBILITY_MODEL.md`):**
   - Every client renders exclusively from `playerView(state, mySeatId)`.
   - Never broadcast or expose another player's secret overall-bet camel color in DOM, network UI payloads, or Turn History.
3. **Hard IP Constraint:**
   - 100% original procedural 3D props, canvas graphics, and audio. Never copy commercial Camel Up assets.
4. **Windows PowerShell 5.1 Environment:**
   - Never use `&&` or `||`; use `;` and check `$LASTEXITCODE`.
   - Leave `desktop.ini`, `oasis-v2-gemini/`, `phase10-gemini/` untouched.
   - Never use `git checkout -- .` or `git reset --hard`.

---

## Milestone 0 (V4-M0): Carry-Over Polish Fix from v3

- In `src/oasis/hud.ts`: fix the status bar wording so `"ส่งเครื่องให้ [ชื่อ]"` is shown **only** when the active seat is a `human` in Pass & Play mode — never show `"ส่งเครื่องให้ บอท 2"` (show `"ตาของ บอท 2..."` instead).

---

## Milestone 1 (V4-M1): Deterministic Online Room Engine & Transport Layer

Create `src/oasis/net/`:

1. **`src/oasis/net/types.ts`**
   - `RoomCode`: 4-char uppercase alphanumeric (excluding confusing chars `0/O/1/I`, e.g. `K7M4`).
   - `RoomSeat`: `{ seatIndex: number; guestId: string | null; name: string; avatarIdx: number; kind: 'human' | 'bot'; botLevel: 'easy' | 'normal' | 'hard'; connected: boolean; botTakeover: boolean }`.
   - `RoomConfig`: `{ turnTimerSec: 0 | 15 | 20; maxPlayers: 3 | 4 | 5 }`.
   - Wire messages (`RoomMessage` discriminated union):
     - `JOIN_REQ` (`guestId`, `reconnectToken`, `name`, `avatarIdx`)
     - `ROOM_STATE` (`roomCode`, `hostGuestId`, `phase: 'lobby' | 'playing'`, `seats`, `config`)
     - `START_MATCH` (`seed`, `seats`, `config`)
     - `INTENT_REQ` (`guestId`, `intent`)
     - `INTENT_COMMIT` (`seq`, `actorId`, `intent`, `isAuto?: boolean`)
     - `SYNC_SNAPSHOT` (`seed`, `seats`, `config`, `commits: Array<{ seq: number; actorId: string; intent: Intent }>`)
     - `EMOTE` (`seatIndex`, `emoteId`, `text`)
     - `THROW_PROP` (`fromSeat`, `targetCamel`, `propKind: 'tomato' | 'coin' | 'fire'`)
     - `HEARTBEAT` (`guestId`, `ts`)

2. **`src/oasis/net/transport.ts`**
   - Interface `RoomTransport`: `connect(roomCode, onMessage)`, `send(msg)`, `disconnect()`, `readonly mode: 'supabase' | 'local'`.
   - **`SupabaseRoomTransport`** (uses `@supabase/supabase-js` Realtime Broadcast channel `oasis-room:${roomCode}` — **zero SQL tables required**, works 100% on Supabase Free Tier when `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` are set).
   - **`LocalChannelTransport`** (uses standard browser `BroadcastChannel('oasis-room:' + roomCode)` — automatically selected when `?transport=local` is passed OR when Supabase env vars are absent; enables deterministic multi-tab / Playwright multi-context online testing without external network dependency).

3. **`src/oasis/net/roomController.ts`**
   - **Zero-Login Guest Identity:** Generates and persists `{ guestId, reconnectToken, name, avatarIdx }` in `localStorage` (`cu-oasis-guest-v1`).
   - **Host-Authoritative Determinism:**
     - Host creates the room, manages lobby seats (3–5 seats, can fill empty seats with bots), and starts the match with a single `seed`.
     - When any player submits an `Intent`, guests send `INTENT_REQ` to Host; Host validates via `applyIntent` and broadcasts `INTENT_COMMIT { seq, actorId, intent }`.
     - Every client applies commits in exact `seq` order to its local deterministic `Session` — guaranteeing 100% identical 3D board state across all devices.
   - **Reconnect & Auto-Bot Takeover (30s):**
     - Track `lastSeen` via `HEARTBEAT` (every 5s) + `visibilitychange`.
     - Default disconnect takeover threshold: `30_000` ms (overridable via `?takeoverMs=<ms>` for fast E2E testing).
     - If an active human seat is disconnected beyond threshold, Host marks `botTakeover = true` and runs `normalPolicy` with `nextBotSeed` to commit an intent so the game never stalls.
     - When the guest reconnects with matching `guestId` + `reconnectToken`, Host clears `botTakeover`, sends `SYNC_SNAPSHOT`, and the guest replays commits seamlessly back into their seat.
   - **Online Privacy:** In online mode, `session.handoffFor` is **bypassed** (each player is on their own screen) and `hud.render` strictly uses `playerView(state, mySeatId)`.

---

## Milestone 2 (V4-M2): Online Lobby UI & Shareable Invite Link

Update `src/oasis/hud.ts`, `src/oasis/oasisApp.ts`, `src/oasis/oasis.css`:

1. **Setup Modal Mode Tabs (3 modes):**
   - `แข่งกับบอท` (Solo)
   - `ส่งเครื่องเล่นกับเพื่อน` (Pass & Play)
   - `ห้องออนไลน์` (Online Party Room — **NEW**)
2. **Online Entry Flow (Zero-Login):**
   - Player enters nickname + picks 1 of 6 desert avatars.
   - Two clear actions: **`สร้างห้องใหม่`** (generates 4-char code + copyable invite URL `/?room=XXXX`) or **`เข้าห้องด้วยรหัส`** (4-char input).
   - Deep-link auto-join: opening `/?room=XXXX` opens directly on the "เข้าร่วมห้อง XXXX" screen (just type name & tap join!).
3. **Room Lobby View:**
   - Displays Room Code in large bold text + **`คัดลอกลิงก์ชวนเพื่อน`** button (copies URL with `?room=XXXX`, shows toast `"คัดลอกลิงก์แล้ว! ส่งเข้าไลน์กลุ่มได้เลย"`).
   - Live player list (shows `เจ้าของห้อง`, `เชื่อมต่อแล้ว`, `หลุด (บอทช่วยเดิน)` badges).
   - Host controls: add/remove bot seats (total 3–5 players), set Turn Timer (`ปิด` / `15 วิ` / `20 วิ`), and **`เริ่มแข่งอูฐ!`** button.

---

## Milestone 3 (V4-M3): Party Juice — Thai Banter Emotes, 3D Prop Throws & Turn Timer

1. **Quick Emotes (`src/oasis/party.ts`):**
   - 6 Thai Banter quick-tap buttons in a collapsible compact bar on the HUD:
     1. `"ใบ 5 จ๋าพ่อมาแล้ว!"`
     2. `"อูฐบ้ามาเยือน!"`
     3. `"โห่ยยย!"`
     4. `"แทงสวนแม่งเลย!"`
     5. `"รอดูความพินาศ"`
     6. `"เฮงจัด!"`
   - Cooldown: `1500ms` per player to prevent spam.
   - Works in both Solo/Pass-and-Play (local fun) and Online mode (broadcasts `EMOTE` to all connected clients, triggers avatar speech bubble + UI audio pop + haptics).
2. **3D Prop Throwing on the Oasis Board (`src/oasis/oasisScene.ts`):**
   - Add 3 compact throw buttons (`🍅`, `🪙`, `🔥`) next to the emote bar.
   - Selecting a prop + tapping any camel (or tapping the quick-throw button targeting the leading camel) launches a parabolic 3D projectile toward that camel, bursts into colored particles on impact, plays a playful SFX, and broadcasts `THROW_PROP` to all clients.
   - **Memory Discipline:** Reuse shared geometry/materials or strictly `.dispose()` temporary meshes/particles on impact; expose `throwCount` on `window.__oasisDebug.info()`.
3. **Turn Timer (`15s` / `20s`, configurable via `?turnTimerMs=<ms>` for tests):**
   - Circular countdown badge/ring around the active player's avatar + countdown text (`15s`).
   - Subtle tick sound on the last 5 seconds.
   - On timeout (Host in online mode, or local in solo): automatically dispatches `{ type: 'ROLL' }` with toast `"หมดเวลา! บังคับทอยเต๋าให้ [ชื่อ]"`.

---

## Milestone 4 (V4-M4): Shareable Thai Banter Award Card (Canvas PNG)

1. **`src/oasis/awards.ts` (Pure, Unit-Tested):**
   - Analyzes the match's `GameEvent[]` + final `GameState` to assign hilarious Thai Banter titles to every player:
     - `เจ้าแห่งโอเอซิส` (Winner — highest final coins)
     - `เหยื่ออูฐบ้าแห่งชาติ` (Most impacted by crazy camel movements / bad leg bets)
     - `นักตบใบ 5` (Took the most 5-coin leg bet cards)
     - `เจ้าพ่อแทงสวน` (Triggered the most `-1` boo tiles or bold underdog bets)
     - `นักทอยมือทอง` (Collected the most pyramid roll coins)
     - `สายมูแต่บ้ง` (Most losing bets — funny consolation award)
   - Every player receives 1 unique award title + 1-line Thai roast subtitle with real match stats (e.g., `"กวาดใบ 5 ไป 4 ใบ"`).
2. **`src/oasis/shareCard.ts`:**
   - Renders a crisp `1080×1920` (9:16 vertical story/LINE-friendly) desert-themed summary card on an offscreen `<canvas>`:
     - Title `"ศึกอูฐทะเลทราย · สรุปผล"` + Room Code / Date
     - Podium & full player rankings with coins and Thai Banter award badges
     - Clean original procedural oasis border & camel silhouettes (100% IP-safe)
   - Game Over modal adds:
     - Inline preview thumbnail of the award card
     - **`บันทึกรูป / แชร์เข้าไลน์`** button (`navigator.share({ files })` when supported, automatic `.png` download fallback)

---

## Milestone 5 (V4-M5): Full Verification & Multi-Client Testing Before Handoff

### 1. New Vitest Unit Tests (`tests/oasis-v4.test.ts`)
- Test `awards.ts` title assignment & stat extraction on a real simulated 3-player game from `src/sim/`.
- Test `roomController.ts` with mock in-memory transport:
  - Room creation, join, start match, deterministic commit sync across 2 controllers.
  - Reconnect replay (`SYNC_SNAPSHOT`) restores exact state hash.
  - Auto-bot takeover triggers after timeout and hands control back on reconnect.

### 2. New Playwright Multi-Client E2E Tests (`tests/browser/oasis-v4-online.spec.ts`)
Use `browser.newContext()` to open **2 separate isolated clients (Host + Guest)** in the same room via `?transport=local`:
- **Test 1 — Lobby, Invite Link & Sync Start:** Host creates room -> gets 4-char code -> Guest opens `/?room=XXXX&transport=local` -> joins -> Host adds 1 bot (3 players) & starts -> both clients enter game with identical camel positions and **zero** handoff overlay.
- **Test 2 — Deterministic Turn Sync & Online Privacy:** Host rolls die -> Guest sees updated die tracker & history; Guest places overall WINNER bet -> assert Host DOM & History drawer contain **zero** leaked secret camel color.
- **Test 3 — Thai Banter Emotes & 3D Prop Throw Sync:** Host sends emote `"ใบ 5 จ๋าพ่อมาแล้ว!"` and throws `🍅` at a camel -> Guest sees speech bubble and `window.__oasisDebug.info().throwCount > 0`; assert `geometries`/`textures` remain flat after impact cleanup.
- **Test 4 — Turn Timer Auto-Roll:** Start room with `?turnTimerMs=2500` -> wait without acting -> verify auto-roll commits and active turn advances.
- **Test 5 — Reconnect & Auto-Bot Takeover:** Start room with `?takeoverMs=2000` -> close Guest tab -> verify bot takes over Guest's turn -> reopen Guest with same `localStorage` guest token -> verify Guest rejoins seat and state matches Host.
- **Test 6 — Shareable Award Card PNG:** Reach Game Over (or trigger via test helper / fast finish) -> verify award titles render -> click generate/preview card -> verify non-empty PNG data URL (`image/png`, width=1080, height=1920).

### 3. Review Screenshots (save to `test-results/`)
1. `oasis-v4-lobby.png` (Online lobby with 4-char room code & copy link button)
2. `oasis-v4-online-host.png` (Host view during active online match with emote/throw bar & turn timer)
3. `oasis-v4-online-guest.png` (Guest view synced to same state)
4. `oasis-v4-emote-throw.png` (Active Thai banter speech bubble + 3D projectile in flight / impact)
5. `oasis-v4-award-card.png` (Game Over modal with rendered Thai banter award card)
6. `oasis-v4-mobile-online.png` (390×844 mobile online match, 0px overflow)

### 4. Final Verification Gate (Required Before Handoff Back to AGY)
Run in order (Windows PowerShell 5.1) and record exact outputs in `OASIS_V4_REPORT.md`:

```powershell
npm run typecheck
npm test
npm run build
npm run test:e2e
```

**Report Checklist (`OASIS_V4_REPORT.md`):**
- `git diff --stat -- src/sim src/ai` confirming **0 diff**.
- Exact outputs of all 4 gate commands (including legacy 59 + oasis v3 6 + oasis v4 6 = **71+ E2E tests PASS**).
- Multi-client sync, privacy, timer, takeover, and PNG award card verification results.
- Paths to all 6 screenshots in `test-results/`.
- `.env.example` documenting `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never commit real secrets).
