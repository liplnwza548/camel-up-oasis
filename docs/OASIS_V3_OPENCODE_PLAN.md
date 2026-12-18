# Camel Up 2nd Edition — Oasis 3D v3 Execution Plan (For OpenCode / DeepSeek V4 Flash)

> **Prepared by:** Antigravity (AGY) for Philip
> **Target Executor:** OpenCode (`Deepseek V4 Flash 1214`)
> **Reviewer:** Antigravity (AGY) will audit diff, audio/UX, tests, and screenshots after completion.
> **Base Archive:** `oasis-v2-gemini/camel-up-oasis-v2-source.zip` (86 clean files)

---

## 0. Hard Guardrails (MUST FOLLOW — Violations = Automatic Reject)

1. **Pure Simulation Boundary (`AGENTS.md`):**
   - **NEVER** edit `src/sim/**` or `src/ai/**`. They are already verified (10,000-game soak = 0 failures) and must remain 100% pure (no Three.js, DOM, Audio, or browser imports).
   - Outside `src/sim/`, import only from `../sim/index.js` (ESM `.js` extensions).
   - All game mutations must go through `applyIntent()` in `src/ui/session.ts`.
2. **Hot-Seat Privacy (`docs/VISIBILITY_MODEL.md`):**
   - Any player-facing UI (cards in hand, overall bets) must read exclusively from `playerView(state, meId)`.
   - Never hide other players' secrets with CSS; they must be structurally absent until `confirmHandoff`.
3. **Hard IP Constraint:**
   - **100% original procedural / self-synthesized assets only.** Do NOT download or embed copyrighted audio, artwork, logos, models, or fonts from the commercial Camel Up product.
4. **Windows PowerShell 5.1 Environment:**
   - Do not use `&&` or `||` in PowerShell commands; use `;` and check `$LASTEXITCODE`.
   - Leave untracked `desktop.ini` files untouched. Do NOT delete `oasis-v2-gemini/` or `phase10-gemini/`.
   - Do NOT use `git checkout -- .` or `git reset --hard`.

---

## Milestone 1 (M1): Integrate Oasis v2 + `?ui=legacy` Switch + Clean Test Config

### Tasks
1. **Extract Oasis v2 files cleanly** from `oasis-v2-gemini/camel-up-oasis-v2-source.zip` into the main workspace:
   - `src/oasis/*` (`oasisApp.ts`, `oasisScene.ts`, `hud.ts`, `audio.ts`, `cards.ts`, `textures.ts`, `glbAssets.ts`, `oasis.css`)
   - `public/oasis_glb/*` (`camel.glb`, `pyramid.glb`, `palm.glb`, `tent.glb`)
   - `scripts/sculpt_oasis_assets.py`
   - `vitest.config.ts` (verify it excludes `tests/browser/**` so `npm test` runs cleanly without Playwright collision).
   - **Keep** existing `src/ui/*` and `src/renderer/*` intact for legacy compatibility.
2. **Dual-UI Entrypoint (`src/main.ts`):**
   - Default route (`/`) boots `OasisApp` and loads `./oasis/oasis.css`.
   - Query param `?ui=legacy` dynamically imports `src/ui/app.ts` + `src/ui/styles.css` so the legacy bundle is NOT loaded for Oasis players.
   ```ts
   const params = new URLSearchParams(window.location.search);
   const root = document.getElementById('app');
   if (root) {
     if (params.get('ui') === 'legacy') {
       void Promise.all([import('./ui/styles.css'), import('./ui/app.js')]).then(([, m]) => new m.App(root));
     } else {
       void Promise.all([import('./oasis/oasis.css'), import('./oasis/oasisApp.js')]).then(([, m]) => new m.OasisApp(root));
     }
   }
   ```
3. **Playwright Config (`playwright.config.ts`):**
   - Configure two projects (both using system Chrome `channel: 'chrome'`):
     - `legacy`: `testMatch: /phase[0-9]+\.spec\.ts/`, `use: { baseURL: 'http://localhost:4173/?ui=legacy' }` — ensures all 59 existing Phase 3–10 tests pass **without editing any legacy spec file** (if any legacy spec uses `page.goto('/')`, check whether `baseURL` with query string is preserved by Playwright; if not, keep `baseURL: 'http://localhost:4173'` and check how specs navigate).
     - `oasis`: `testMatch: /oasis\.spec\.ts/`, `use: { baseURL: 'http://localhost:4173' }`.

### M1 Acceptance Criteria
- `npm run typecheck` passes with 0 errors.
- `npm test` runs Vitest unit tests (excluding `tests/browser/**`) cleanly.
- Visiting `/` loads Oasis 3D v2; visiting `/?ui=legacy` loads the legacy UI.

---

## Milestone 2 (M2): Rich Audio System (Realistic SFX + Oasis BGM/Ambience + Haptics + iOS Safari)

### Architecture
Upgrade `src/oasis/audio.ts` to a **Hybrid Asset + Web Audio Fallback** engine and add `src/oasis/haptics.ts`.

### Tasks
1. **Generate Original Audio Assets (`scripts/generate_oasis_audio.py` -> `public/audio/*.mp3`):**
   - Write a deterministic Python script (using stdlib `math`/`wave`/`struct` or `numpy` + `C:\Users\Administrator\ffmpeg\bin\ffmpeg.exe` to encode compact `.mp3` at 96–128 kbps) that synthesizes warm, rich, layered audio files saved in `public/audio/`:
     - **SFX (11 files, short & punchy):**
       - `sfx-pyramid-shake.mp3` — wooden rattle + hollow knock
       - `sfx-die-pop.mp3` — wooden die bounce on stone/sand
       - `sfx-camel-hop.mp3` — soft sand thud + playful bounce
       - `sfx-stack-land.mp3` — cushioned thump + wooden clack
       - `sfx-card-take.mp3` — crisp paper card flick/snap
       - `sfx-tile-cheer.mp3` — bright marimba chord + short crowd cheer shimmer
       - `sfx-tile-boo.mp3` — comical descending brass/woodwind + groan shimmer
       - `sfx-coin-burst.mp3` — metallic golden coin clink cascade
       - `sfx-crazy-twist.mp3` — quirky desert trill / plot-twist sting (for black/white crazy camel)
       - `sfx-leg-fanfare.mp3` — celebratory short oasis brass/oud cadence
       - `sfx-victory.mp3` — grand desert victory fanfare
       - `sfx-ui-click.mp3` — crisp tactile wooden tap
     - **BGM (`bgm-oasis.mp3`, ~32–48s seamless loop, <= 600 KB):**
       - Warm Arabian/Oasis Hijaz-scale melody (plucked oud-like timbre + soft darbuka rhythm + warm desert drone pad), mastered gently at `-14 LUFS` so it never overpowers SFX.
       - Keep filename `public/audio/bgm-oasis.mp3` clean so Philip can drop in any custom track later without changing code.
     - **Ambience (`amb-oasis.mp3`, ~20–30s seamless loop, <= 300 KB):**
       - Gentle desert breeze + soft oasis water trickle (low volume background layer).
2. **Audio Engine Upgrade (`src/oasis/audio.ts`):**
   - **3 independent GainNodes** routed through a `masterGain`:
     - `sfxGain` (default `0.85`)
     - `bgmGain` (default `0.35`, with smooth 0.6s fade-in/out on start/mute)
     - `ambGain` (default `0.25`, tied to BGM toggle or separate subtle layer)
   - **Preload & Cache:** Fetch & `decodeAudioData` lazily after first user gesture (so boot is instant and never blocks render); play with slight random playbackRate jitter (`0.96–1.04`) on repetitive sounds (`camel-hop`, `coin-burst`, `ui-click`) so it feels alive.
   - **Graceful Fallback:** If any `.mp3` fails to fetch/decode (e.g., offline or missing), fall back cleanly to the procedural Web Audio synth without throwing.
   - **iOS Safari Unlock:**
     - Listen on `['touchstart', 'pointerdown', 'click', 'keydown']` (once/re-armable if `ctx.state === 'suspended'`).
     - On unlock: call `ctx.resume()` AND play a 1-sample silent `AudioBufferSourceNode` to unlock iOS Safari audio hardware reliably.
   - **Tab Visibility Lifecycle:**
     - On `document.visibilitychange`: fade/suspend BGM & Ambience when `document.hidden === true`; resume when visible again (if not muted).
   - **Persistence (`localStorage` key `cu-oasis-audio-v1`):**
     - Save `{ muted, sfxVol, bgmVol, haptics }`.
3. **Haptics Module (`src/oasis/haptics.ts`):**
   - Safe wrapper around `navigator.vibrate?.(pattern)` (no-op when unsupported or disabled).
   - Patterns:
     - `roll`: `[18, 25, 35]`
     - `stack`: `[25]`
     - `tileHit`: `[30, 30, 30]`
     - `coin`: `[15, 20, 15, 20, 30]`
     - `victory`: `[40, 30, 40, 30, 80]`
     - `tap`: `[10]`
4. **Audio & Haptics UI Controls (`src/oasis/hud.ts` + `src/oasis/oasis.css`):**
   - Keep top-right quick mute button (`🔊/🔇`).
   - Inside Settings modal (`⚙️`): add Thai sliders/toggles:
     - `เสียงเอฟเฟกต์ (SFX)` (0–100%)
     - `เพลงโอเอซิส (BGM)` (0–100%)
     - `สั่นมือถือ (Haptic)` (เปิด/ปิด)
   - Wire all game events in `oasisApp.ts` (including crazy camel roll -> `playCrazyTwist()`, UI tab/button taps -> `playUiClick()`, leg end -> `playLegFanfare()`).

### M2 Acceptance Criteria
- All `public/audio/*.mp3` files exist, are non-empty, and load with HTTP 200.
- Changing SFX/BGM sliders or mute persists across page reload.
- `document.hidden` pauses BGM/Ambience cleanly.
- Zero console errors in headless Chrome when audio is triggered.

---

## Milestone 3 (M3): Mobile UI Fixes & Three.js Memory Audit

### Tasks
1. **Fix Speech Bubble Overlap on Mobile (`02_mobile_held_v2.png` bug):**
   - Enforce strictly **1 active speech bubble** across all seats (already partially in `say()`, verify no stale DOM nodes linger in `hud.ts`).
   - Fix CSS positioning in `src/oasis/oasis.css` so the speech bubble never overlaps `#dice-tracker` on `390×844` mobile screens (e.g., render the active bubble as a compact floating pill anchored neatly below the active avatar or beside the dice bar with `max-width` & viewport clamping, and verify via Playwright bounding-box non-overlap assertion).
2. **Mobile Touch Targets (`>= 44×44px`):**
   - Audit top-bar buttons (`speed`, `audio`, `settings`, `history`), mode tabs (`เต็งขา`, `วางไทล์`, `แทงรวม`), and action buttons to ensure comfortable tap areas on `390×844`.
3. **Three.js Resource & New Game Lifecycle Audit (`src/oasis/oasisScene.ts`):**
   - Audit `syncState()`, `tilG`, `fxG`, and `fxs[]` when starting a New Game / Rematch:
     - Ensure every temporary mesh/material/geometry created for desert tiles, burst dice, or coin/dust FX is properly removed from scene AND `.dispose()`d when cleared.
     - Ensure `OasisApp.onNewGame()` reuses the existing `OasisScene` cleanly (no duplicate `WebGLRenderer` creation) and resets `fxs`, `speechBubbles`, `dieCallout`, `legBanner`, `botTimer`, `toastTimer`.
   - Expose read-only debug hook `window.__oasisDebug` returning `{ geometries, textures, calls, activeBubbles }` from `renderer.info` for Playwright memory leak verification.

### M3 Acceptance Criteria
- On `390×844`, active speech bubble bounding box does **not** intersect the 6-dice tracker bounding box.
- Starting a New Game 3 consecutive times keeps `renderer.info.memory.geometries` and `textures` flat (delta <= 2).

---

## Milestone 4 (M4): Gameplay Enhancements (Setup, Pass-and-Play, Turn History)

### Tasks
1. **Enhanced Setup Modal (`src/oasis/hud.ts` & `src/oasis/oasisApp.ts`):**
   - **Mode selector:**
     - `เล่นคนเดียว (vs บอท)` — 1 human + N-1 bots (no handoff screen between turns)
     - `ผลัดกันเล่น (Pass & Play)` — all human seats (or custom mix of human + bot per seat!)
   - **Player count:** 2–5 players.
   - **Bot difficulty:** `ง่าย` (`easy`), `ปกติ` (`normal`), `โหด` (`hard` — already exists in `src/ai/`).
   - **Editable player names:** allow typing custom Thai/English names per seat (with sensible defaults: `คุณ`, `บอท 1`, `บอท 2` or `ผู้เล่น 1`, `ผู้เล่น 2`...).
2. **Hot-Seat Privacy Verification:**
   - When `humanCount >= 2`, `session.handoffFor` activates after every turn, showing `handoffEl` ("ส่งเครื่องให้ [ชื่อผู้เล่น] — กดเมื่อพร้อม") while masking hand/overall bets via `playerView(state, meId)`.
   - When `humanCount === 1`, skip handoff screen automatically (smooth solo flow).
3. **Turn History Drawer (`ประวัติตาเดิน`):**
   - Add a compact `📜` icon button in the top-right bar opening a clean slide-over drawer/modal.
   - Translate `GameEvent` log into concise, natural Thai lines grouped by Leg (`ขาที่ 1`, `ขาที่ 2`, ...), newest at top, capped at last 80 entries.
   - Never leak hidden overall-bet camel colors in history (only show `"แทงรวม (อูฐชนะ/อูฐบ๊วย)"`, never which color!).

### M4 Acceptance Criteria
- Can start 2–5 player games in Solo (`easy`/`normal`/`hard`) and Pass & Play modes with custom names.
- Pass & Play shows handoff privacy overlay and never leaks other players' overall bet colors in DOM or History drawer.
- History drawer opens/closes cleanly on both desktop and mobile without causing page scroll.

---

## Milestone 5 (M5): Playwright Oasis E2E Suite + Free Web Deploy Prep

### Tasks
1. **New Playwright Spec (`tests/browser/oasis.spec.ts`):**
   - Test 1: Desktop `1280×720` & Mobile `390×844` boot -> 0 console/page errors, 0px X/Y overflow, 3D canvas visible.
   - Test 2: Audio settings modal -> adjust SFX/BGM sliders & toggle haptics -> reload -> values persisted in `localStorage`; verify `public/audio/bgm-oasis.mp3` & `sfx-die-pop.mp3` return HTTP 200.
   - Test 3: Speech bubble on mobile `390×844` -> trigger bubble -> assert strictly 1 visible bubble and bounding box does not overlap dice tracker.
   - Test 4: Setup & Hot-seat privacy -> start 2-human Pass & Play -> place overall bet -> assert handoff screen appears and next player DOM + History drawer contain zero leaked secret camel color.
   - Test 5: Solo game turn flow + History drawer -> roll die, take leg bet, open history drawer -> verify Thai entries appear.
   - Test 6: New Game memory leak check -> start new game 3 times -> assert `window.__oasisDebug.geometries` and `textures` do not grow unbounded.
2. **Build Optimization & Free Hosting Config:**
   - Add `vite.config.ts`:
     - `base: './'` (works seamlessly on Vercel, Cloudflare Pages, and GitHub Pages subpath!).
     - `build.rollupOptions.output.manualChunks`: split `three` into its own vendor chunk (`three-vendor`) so main app bundle is lean and Vite chunk warnings are resolved.
   - Add `vercel.json` (clean static SPA headers + immutable caching for `/audio/*` and `/oasis_glb/*`).
   - Create `docs/DEPLOYMENT_GUIDE.md` with step-by-step free deployment instructions (Vercel CLI / GitHub Pages / Cloudflare Pages).
3. **Capture Review Screenshots** (save to `test-results/`):
   - `oasis-v3-mobile-turn.png` (`390×844`)
   - `oasis-v3-mobile-bubble.png` (`390×844`, proving no overlap)
   - `oasis-v3-settings-audio.png` (showing SFX/BGM/Haptic controls)
   - `oasis-v3-history.png` (showing Thai Turn History drawer)
   - `oasis-v3-desktop.png` (`1280×720`)

---

## Final Verification Gate (Required Before Handoff Back to AGY)

Run in order (Windows PowerShell 5.1) and record exact command outputs in `OASIS_V3_REPORT.md`:

```powershell
npm run typecheck
npm test
npm run build
npm run test:e2e
```

**Report Checklist (`OASIS_V3_REPORT.md`):**
- List of files created/modified (confirming `src/sim/` and `src/ai/` have 0 changes via `git diff --stat`).
- Exact outputs of `typecheck`, `npm test`, `build` (chunk sizes), and `test:e2e` (legacy + oasis counts).
- Audio asset list with file sizes in `public/audio/`.
- Memory audit numbers (`geometries` / `textures` across 3 New Game resets).
- Paths to all 5 review screenshots in `test-results/`.
