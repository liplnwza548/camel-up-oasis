# OASIS V4 REPORT — Oasis 3D v4 Party Online Edition

- **Plan:** `docs/OASIS_V4_PARTY_PLAN.md` (V4-M0 → V4-M5)
- **Status:** done — all 4 gates pass on the final tree
- **Scope:** deterministic online room engine + lobby, party emotes/props, turn timer, reconnect/auto-bot takeover, Thai banter awards + shareable 1080×1920 PNG card, multi-client Playwright coverage, 6 review screenshots.

---

## 1. Done เมื่อ (plan checklist)

| # | Condition (plan) | Evidence (real command + result) |
|---|---|---|
| 1 | `src/sim/**` + `src/ai/**` untouched | `git diff --stat -- src/sim src/ai` → empty (0 lines). Only pre-existing untracked `src/sim/desktop.ini`, `src/ai/desktop.ini` remain (OS junk, not created by this task). |
| 2 | Deterministic room engine | `src/oasis/net/types.ts`, `transport.ts`, `roomController.ts`; `npx vitest run tests/oasis-v4.test.ts` → **8 passed**; E2E test 1 & 2 compare `__oasis.getHash()` across host/guest → equal. |
| 3 | Online lobby + invite | `hud.ts` mode tab `ห้องออนไลน์`, `renderOnlineEntry`, `renderLobby`, `?room=CODE` deep link (`prefillJoin`); E2E test 1 (lobby, seat badges, add bot, copy invite toast `คัดลอกลิงก์แล้ว…`, start). |
| 4 | Privacy (masked view only, no leaks) | `renderHud` passes `playerView(state, viewerPlayerId)` online; dock/hand/tray gated by `seat.playerId === viewerPlayerId`; overall-bet cards carry `data-secret="1"`; history never logs the overall camel colour. E2E test 2 (host `overall.length === 0`, `overallCount === 1`, `.oasis-held-chip.is-overall` count 0, no colour word in any `แทง` history entry). |
| 5 | Emotes + 3D prop throw | `party.ts` (8 emotes / 3 props, cooldown 1500 ms), `oasisScene.throwProp`, HUD party rail; E2E test 3 (guest speech bubble `555`, `__oasisDebug.info().throwCount >= 1` on both, geometries/textures flat ±2 after impact cleanup). |
| 6 | Turn timer auto-roll | `roomController.tick()` + `effectiveTimerMs`, `?turnTimerMs=` seam; E2E test 4 (toast `หมดเวลา…`, host history gains `ทอยได้`, active seat moves on). |
| 7 | Reconnect + 30 s auto-bot takeover | `HEARTBEAT`/`lastSeen`/`takeoverMs`, `SYNC_SNAPSHOT` replay; E2E test 5 (`?takeoverMs=1500&heartbeatMs=300`: seat `connected:false, botTakeover:true` → bot plays → reopen same identity → `connected:true, botTakeover:false`, host hash === guest hash). |
| 8 | Thai banter awards + shareable card | `awards.ts`, `shareCard.ts`; E2E test 6 (`finishNow()` → GAME_OVER, 3 unique titles incl. `เจ้าแห่งโอเอซิส`, img decodes to **1080×1920** PNG data URL, share button visible). |
| 9 | Gates | `npm run typecheck` → 0; `npm test` → 130 passed / 1 skipped (gated ai-bench), 12 files; `npm run build` → built; `npm run test:e2e` → **71 passed** (59 legacy + 6 oasis + 6 oasis-v4). |
| 10 | 6 screenshots in `test-results/` | see §5. |
| 11 | `.env.example` | created, documents `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, optional `VITE_TRANSPORT=local`. |

---

## 2. Gate outputs (final tree, in order)

### 2.1 `npm run typecheck`
```
> camel-up-thai@0.1.0 typecheck
> tsc --noEmit
TYPECHECK_EXIT=0
```

### 2.2 `npm test` (vitest, includes 10k soak)
```
 ✓ tests/oasis-v4.test.ts (8 tests) 47ms
soak: 10000 games, 2514645 turns, 20 replays, 739 games/s, failures=0
 Test Files  12 passed | 1 skipped (13)
      Tests  130 passed | 1 skipped (131)
   Duration  21.22s
VITEST_EXIT=0
```
(`tests/ai-bench.test.ts` is the gated, off-by-default benchmark — 1 skipped as designed.)

### 2.3 `npm run build`
```
> camel-up-thai@0.1.0 build
> tsc --noEmit && vite build
vite v5.4.21 building for production...
✓ 105 modules transformed.
dist/index.html                      0.39 kB │ gzip:   0.32 kB
dist/assets/styles-DvuMsqUa.css     11.87 kB │ gzip:   3.31 kB
dist/assets/oasis-BfJ3bMSW.css      31.28 kB │ gzip:   7.04 kB
dist/assets/index-CftiGi0_.js        2.80 kB │ gzip:   1.34 kB
dist/assets/normal-DxYYuK9I.js      18.38 kB │ gzip:   6.93 kB
dist/assets/app-vdZLz_rV.js         74.93 kB │ gzip:  25.18 kB
dist/assets/index-BmSDcxwV.js      237.57 kB │ gzip:  62.39 kB
dist/assets/oasisApp-zBlzfBcz.js   329.23 kB │ gzip: 126.05 kB
dist/assets/three-vendor-Dwr-R0sF.js 683.73 kB │ gzip: 177.25 kB
✓ built in 5.68s
BUILD_EXIT=0
```
`@supabase/supabase-js` is **not** in the entry chunk: it lives in the lazily-imported chunk `index-BmSDcxwV.js` (verified: that chunk contains `RealtimeClient`, `RealtimeChannel`, `supabase-js`), and the entry calls `import("./index-BmSDcxwV.js")` only inside `SupabaseRoomTransport.connect`.

### 2.4 `npm run test:e2e`
```
> camel-up-thai@0.1.0 test:e2e
> playwright test
Running 71 tests using 8 workers
…
 71 passed (2.7m)
E2E_EXIT=0
```
Per-project split (measured from the run log): `legacy = 59`, `oasis = 6`, `oasis-v4 = 6` → **71**. Raw logs kept in `test-results/gate-typecheck.txt`, `gate-vitest.txt`, `gate-build.txt`, `gate-e2e.txt` (ANSI codes included).

---

## 3. What was built (per milestone)

### V4-M0 — carry-over polish (`src/oasis/hud.ts`)
- `HudViewModel` gained `playMode: 'local' | 'online'`, `viewerPlayerId: string | null`.
- Dock status wording: `ส่งเครื่องให้ [ชื่อ]` now renders **only** when `playMode === 'local'` **and** the `handoffFor` target resolves to a `human` seat. Bot / online cases show `ตาของ …` / `รอ … เล่น...` / `ตาของคุณ · ทอยหรือเดิมพัน`.
- `renderHandoff` overlay is gated to `playMode === 'local' && humanCount > 1`.
- `canAct()` in online mode requires `activeSeat.playerId === viewerPlayerId`.

### V4-M1 — deterministic online room engine (`src/oasis/net/`)
- `types.ts` — `RoomCode` helpers (`ROOM_CODE_ALPHABET` excludes `0/O/1/I`), `RoomSeat`, `RoomConfig`, `Commit`, full `RoomMessage` union (JOIN_REQ/ACK/REJECT, ROOM_STATE, START_MATCH, INTENT_REQ, INTENT_COMMIT, SYNC_SNAPSHOT, EMOTE, THROW_PROP, HEARTBEAT, RESYNC_REQ, LEAVE, RESYNC).
- `transport.ts` — `RoomTransport` interface; `LocalChannelTransport` (`BroadcastChannel('oasis-room:'+code)`), `SupabaseRoomTransport` (lazy `import('@supabase/supabase-js')`, Realtime Broadcast channel `oasis-room:${code}`, `self:false`), `createTransport()` picks Supabase only when `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` are set and not forced local (`VITE_TRANSPORT=local` or `?transport=local`).
- `roomController.ts` — host-authoritative commit log with strictly increasing `seq`; guests apply `INTENT_COMMIT` in order and request `SYNC_SNAPSHOT` on gaps; host tracks `lastSeen` heartbeats, flags `botTakeover` after `takeoverMs` (30 s default, `?takeoverMs=` seam), auto-plays bot/takeover/timeout turns via the real AI policies + `nextBotSeed`; `hostFinishNow()` for tests; zero-login guest identity persisted in `localStorage['cu-oasis-guest-v1']`; `turnRemaining()` / `snapshot()`; `autoAct` emits Thai toasts (`หมดเวลา! บังคับทอยเต๋าให้ …`, `บอทช่วยเดินให้ …`).

### V4-M2 — online lobby (`hud.ts`, `oasisApp.ts`, `oasis.css`)
- Setup modal now has 3 modes: `แข่งกับบอท` / `ส่งเครื่องเล่นกับเพื่อน` / `ห้องออนไลน์`.
- Online entry (`data-testid="online-entry"`): nickname input, 6 procedural avatars (`cards.ts` `createAvatarSvg` extended 4 → 6 variants), `สร้างห้องใหม่`, 4-char code input + `เข้าห้องด้วยรหัส`.
- `?room=CODE` deep link opens the online tab prefilled (`Hud.prefillJoin`).
- Lobby overlay (`online-lobby`): big `room-code`, `copy-invite` (copies `?ui=oasis&room=CODE` + toast `คัดลอกลิงก์แล้ว! ส่งเข้าไลน์กลุ่มได้เลย`), live seat list (`lobby-seat-${i}` with avatar, `เจ้าของห้อง` / `เชื่อมต่อแล้ว` / `หลุด (บอทช่วยเดิน)` / `บอท` / `คุณ` badges), host controls `add-bot`, `remove-bot-${i}`, `turn-timer-0|15|20`, `start-online` (disabled < 3 players); guests see the waiting note; `online-leave`.

### V4-M3 — party juice (`party.ts`, `hud.ts`, `oasisScene.ts`, `oasisApp.ts`, `oasis.css`)
- 8 one-tap emotes (`EMOTES`: lol/wow/fire/cry/go/gg/clap/think with glyph + Thai label) and 3 props (`PROPS`: tomato/coin/fire); `EMOTE_COOLDOWN_MS = 1500`.
- HUD party rail (`emote-toggle`, `emote-bar`, `emote-${id}`, `throw-${kind}`); emote → `say()` bubble on every client (255 for the sender via controller local echo).
- `OasisScene.throwProp(target, kind)` — cosmetic parabolic projectile towards the leading camel, burst particles, `playStackLand`, every temporary geometry/material/particle disposed; `debugInfo().throwCount`.
- Turn timer: thin bar `[data-testid="turn-timer"]` in the status strip, updated in place every 250 ms (no full re-render while counting), driven by `RoomController.tick()`; timeout → auto `{ type: 'ROLL' }`.

### V4-M4 — awards + shareable card (`awards.ts`, `shareCard.ts`, `hud.ts`, `oasisApp.ts`)
- `computeAwards(state)`: winner `เจ้าแห่งโอเอซิส`, greedy unique assignment of `นักตบใบ 5`, `นักทอยมือทอง`, `เจ้าพ่อแทงสวน`, `สายมูแต่บ้ง`, leftovers `เหยื่ออูฐบ้าแห่งชาติ`; stats derived from `state.log` (`LEG_BET_TAKEN value 5`, `PYRAMID_TICKET_TAKEN`, `TILE_TRIGGERED BOO`, `PAYOUT delta < 0`, `DIE_RELEASED greyColor`); deterministic tie-breaks.
- `createAwardCardDataUrl()` — 1080×1920 canvas, procedural dunes/sun/oasis/camel silhouettes, room code + date + podium rows; `shareAwardCard()` uses `navigator.share({ files })` when allowed, otherwise downloads `camel-up-oasis-award.png`.
- Game Over modal: podium + `awards-list` rows + `award-card-img` preview + `share-award-card` button + `เล่นรอบใหม่`.

### V4-M5 — tests
- `tests/oasis-v4.test.ts` (8): room-code normalize/make; lobby join + addBot + start → identical hash on two controllers; bot auto-play replay symmetric hash; guest intent mirrored to host; snapshot resync rebuilds hash; heartbeat takeover flag set/cleared; awards determinism/uniqueness; party vocabulary (8/3).
- `tests/browser/oasis-v4-online.spec.ts` (6, new Playwright project `oasis-v4`): described in §4.
- `playwright.config.ts`: added project `{ name: 'oasis-v4', testMatch: /oasis-v4-online\.spec\.ts/ }`.

---

## 4. Multi-client E2E details (host + guest in one browser context, `?transport=local`)

Because `BroadcastChannel` does not cross `browser.newContext()`, host and guest are two pages of the same context; identity isolation uses URL overrides `?guestId=&guestToken=&name=&avatar=` (never written back to `localStorage`; the app only persists the identity when no `guestId` override is present). Other test seams: `?takeoverMs=`, `?heartbeatMs=`, `?turnTimerMs=`, `?transport=local`; hooks `__oasis.getState()` (masked `playerView` online), `getHash()`, `getHistory()`, `onlineInfo()`, `finishNow()`, `getAwardCard()`, `throwProp()`; `__oasisDebug.info()` now includes `throwCount`.

| Test | Result | Key assertions |
|---|---|---|
| 1. Lobby, invite, synced start, screenshots | PASS | 4-char code; guest joins via `?room=CODE` landing prefilled; host lobby shows guest seat `เชื่อมต่อแล้ว`; add bot → 3 seats; copy invite toast; both `data-players="3"`, handoff hidden, `role` host/guest, `roomCode` equal, `transport=local`, `turnTimerSec=20`; `getHash()` host === guest; zero overflow at 390×844. |
| 2. Turn sync + guest bet + privacy | PASS | Host rolls on own turn (helper nudges guest / waits out bots) → guest hash & history `ทอยได้` & die tracker updated; guest places overall WINNER (`data-secret="1"`); guest own `overall.length=1` + `ลับ ×1` chip; host view `overall.length=0`, `overallCount=1`, 0 held-overall chips; every host history entry containing `แทง` excludes the secret colour word. |
| 3. Emote + prop + memory | PASS | host `emote-lol` → guest bubble contains `555`; host `throw-tomato` → `throwCount >= 1` on host and guest; geometries/textures within ±2 of baseline after particles die. |
| 4. Turn timer auto-roll | PASS | `?turnTimerMs=2500`; timer element visible; idle host → toast `หมดเวลา…`, history gains `โฮสต์ … ทอยได้`, active seat moves on — with no click from host. |
| 5. Disconnect → takeover → reconnect | PASS | guest tab closed on guest's turn → host marks seat `connected:false, botTakeover:true` within ~1.5 s → active seat moves past guest without guest action; guest reopened with same identity → `connected:true, botTakeover:false`; host/guest `getHash()` equal within poll. |
| 6. Game over + award PNG | PASS | `finishNow()` returns `{ ok: true, turns > 5 }` via `applyIntent` loop; 3 award rows, 3 unique titles incl. `เจ้าแห่งโอเอซิส`; `award-card-img` `naturalWidth=1080, naturalHeight=1920`, `src` starts `data:image/png;base64,`; share button visible. |

---

## 5. Screenshots (`test-results/`)

| File | Bytes | What it shows |
|---|---|---|
| `test-results/oasis-v4-lobby.png` | 582,502 | Host lobby: room code `9999`, copy-invite, 3 seats (host/guest/bot with badges), timer selector `20 วิ` active, `เริ่มแข่งอูฐ!` |
| `test-results/oasis-v4-online-host.png` | 908,763 | Host in online match: emote sheet open, 3 prop buttons, live turn-timer bar (`19 วิ`), status `ขาที่ 1 · ตาของคุณ · ทอยหรือเดิมพัน` |
| `test-results/oasis-v4-online-guest.png` | 887,317 | Guest synced view: rolled red die `2`, bubble `เกสต์ แอบแทงแชมป์!`, `ในมือคุณ: ลับ ×1`, overall mode with remaining cards |
| `test-results/oasis-v4-emote-throw.png` | 907,088 | Guest view: bubble `โฮสต์ 😂 555` + tomato projectile in flight toward the leading camel |
| `test-results/oasis-v4-award-card.png` | 579,343 | Game Over modal scrolled to awards + 1080×1920 card preview + `บันทึกรูป / แชร์เข้าไลน์` |
| `test-results/oasis-v4-mobile-online.png` | 390,463 | 390×844 host view in-match: compact rail, timer bar, 0 px horizontal/vertical page overflow |

All six were regenerated by the final `npm run test:e2e` run (17:57–17:58).

---

## 6. `.env.example`

Created at repo root (git-ignored `.env` is not touched):

```
# Oasis 3D v4 — Online Party Room (optional transport config)
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
# VITE_TRANSPORT=local
```
Both blank → BroadcastChannel bus (same-browser tabs/windows). Filled → Supabase Realtime Broadcast `oasis-room:${code}` (no SQL tables). `?transport=local` or `VITE_TRANSPORT=local` forces the local bus.

---

## 7. Files

**Added**
- `src/oasis/net/types.ts`, `src/oasis/net/transport.ts`, `src/oasis/net/roomController.ts`
- `src/oasis/party.ts`, `src/oasis/awards.ts`, `src/oasis/shareCard.ts`
- `tests/oasis-v4.test.ts`, `tests/browser/oasis-v4-online.spec.ts`, `.env.example`, `OASIS_V4_REPORT.md`

**Modified**
- `src/oasis/hud.ts` (view model, M0 gating, online entry/lobby, party rail, timer, awards/game over, 6-avatar picker, `prefillJoin`)
- `src/oasis/oasisApp.ts` (controller wiring, tick/heartbeat timers, commit queue + fast-forward, masked render, hooks)
- `src/oasis/oasisScene.ts` (`throwProp`, `throwCount`)
- `src/oasis/cards.ts` (`createAvatarSvg` 4 → 6 variants)
- `src/oasis/oasis.css` (v4 styles appended)
- `playwright.config.ts` (project `oasis-v4`)
- `package.json` / `package-lock.json` (`@supabase/supabase-js` — from the prior session's install workaround on this Google-Drive path; see §8)
- `docs/IMPLEMENTATION_STATUS.md`, `index.html`, `src/main.ts`, `src/renderer/*`, `src/ui/*` were already modified by the v3 session (not part of this v4 change set — left as found).

---

## 8. Notes, decisions, caveats

1. **Privacy model (design statement).** Each client replays all commits into its local deterministic `Session` so the sim state is identical, and `INTENT_COMMIT` wire payloads carry the true intent — that is the internal sim transport, not a UI payload. Everything a client *renders* goes through `playerView(state, viewerPlayerId)` (`src/oasis/oasisApp.ts#renderHud`, `presentedState()`), and the dock additionally gates own-card rendering on `seat.playerId === viewerPlayerId`. Turn History never records the overall-bet camel colour for `OVERALL_PLACED`, and outcome bubbles are colour-free (`แอบแทงแชมป์!` / `สีนี้บ๊วยแน่!`). Test 2 enforces the DOM/history half.
2. **Supabase path not exercised against a live endpoint.** No `VITE_SUPABASE_URL` / key was available, so the end-to-end runs used `LocalChannelTransport`. The Supabase transport typechecks, is lazily bundled (`index-BmSDcxwV.js` contains `supabase-js`), and follows the same `RoomTransport` interface. Cross-device play over the internet is therefore *implemented but unverified live*.
3. **Plan supersets.** Emotes: 8 (plan listed 6 sample lines); rewards keep all six plan titles (winner title + 4 stat titles + `เหยื่ออูฐบ้าแห่งชาติ` fallback). Emote cooldown = 1500 ms per plan §M3.
4. **Fixes found while running E2E.** (a) `setup-mode` click handler had to accept `'online'` (only solo/passplay before). (b) `render()` force-hid the history drawer on every online re-render, which also closed it on every commit — removed; drawer now live-updates while open. (c) `autoAct` now surfaces the timeout/takeover Thai toasts through `onToast`.
5. **Test determinism without fixing starter.** `createGame` shuffles seats, so tests use `waitForTurn` (nudges the other human; bots act via the host tick) and never assume host is starter.
6. **`npm install` on this Google-Drive `H:` path is unreliable** (`EBADF`/`ENOTEMPTY`/0-byte package files). `@supabase/supabase-js@2.120.1` was installed in the prior session via a `C:` temp prefix + `robocopy` into `node_modules`; `package-lock.json` was rewritten by those install attempts and may not exactly mirror the tree. No gate runs `npm ci`, so this does not affect any result above.
7. **Never touched:** `oasis-v2-gemini/`, `phase10-gemini/`, any `desktop.ini`, `src/sim/**` tracked files, `src/ai/**` tracked files. No `git push`, no commits made.
8. **Screenshots are git-ignored** (`test-results/` is in `.gitignore`); gate logs live there too.
