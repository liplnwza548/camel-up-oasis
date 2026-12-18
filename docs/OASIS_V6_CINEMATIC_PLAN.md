# Oasis 3D v6 (Cinematic Party Edition) — Implementation, Audio, QA & Deploy Plan

Execute milestones **M1 -> M6** in order inside `h:\ไดรฟ์ของฉัน\บีน\20_projects\Camel Up 2nd Edition`.

## 0. Project Onboarding & Hard Guardrails (Read First)
- **Project:** Camel Up 2nd Edition (Thai digital tabletop board game — TypeScript + Vite + Three.js + DOM HUD).
- **Entry:** `index.html` → `src/main.ts` → `src/oasis/oasisApp.ts` (uses `OasisScene` in `src/oasis/oasisScene.ts`, `OasisHud` in `src/oasis/hud.ts`, `OasisAudio` in `src/oasis/audio.ts`, `src/oasis/oasis.css`, `src/oasis/cards.ts`, `src/oasis/haptics.ts`).
- **Build & Deploy Target:** `vite.config.ts` uses `base: './'`. `npm run build` outputs `dist/`, which deploys to `https://github.com/liplnwza548/camel-up-oasis.git` branch `gh-pages` (`https://liplnwza548.github.io/camel-up-oasis/`).
- **Read `AGENTS.md` completely** before editing any files.

### Hard Guardrails (MUST OBEY)
- **NEVER modify:** `src/sim/`, `src/ai/`, `.env`, `public/oasis_glb/`, `public/oasis_v5/`, `public/oasis_v6/`, any `desktop.ini`, `oasis-v2-gemini/`, `phase10-gemini/`.
- **NEVER run `npm install` or `npm ci`** (Google Drive `H:` path breaks `node_modules` with `EBADF`/`ENOTEMPTY`).
- **PowerShell 5.1 syntax only:** Do NOT use `&&` or `||`. Use `;` and check `$LASTEXITCODE`.
- **Keep `AGENTS.md` rules intact:** All relative imports use `.js` extensions (`../sim/index.js`, `./cards.js`). Pure sim/AI boundary untouched (`git diff src/sim src/ai` must remain empty).
- **Preserve all existing `data-testid`s and never weaken or skip Playwright assertions.** In particular, `tests/browser/oasis.spec.ts` test 3 ("single speech bubble does not overlap dice tracker on mobile") must stay 0 overlap on `390×844`.

---

## M1 — Cut-in Art Pack Integration (`src/oasis/cards.ts`)
1. Confirm the 4 Cut-in illustrations generated in `public/oasis_v6/` exist and each is `> 1 KB` and `< 40 KB`:
   - `public/oasis_v6/cutin-cheer.webp`
   - `public/oasis_v6/cutin-boo.webp`
   - `public/oasis_v6/cutin-crazy.webp`
   - `public/oasis_v6/cutin-leg-end.webp`
2. In `src/oasis/cards.ts`, export:
   ```ts
   export const CUTIN_ART_URLS = {
     cheer: './oasis_v6/cutin-cheer.webp',
     boo: './oasis_v6/cutin-boo.webp',
     crazy: './oasis_v6/cutin-crazy.webp',
     legEnd: './oasis_v6/cutin-leg-end.webp',
   } as const;
   ```
   (Relative `./oasis_v6/...` paths match `base: './'` for GitHub Pages subpath safety.)

---

## M2 — Smooth Cinematic 3D Animations & Cut-ins (`src/oasis/oasisScene.ts`, `src/oasis/oasisApp.ts`, `src/oasis/hud.ts`)

### Goal
Replace the abrupt, fast 0.43s–0.66s snaps with relaxed, expressive tabletop pacing (~2.5–3.5s per roll turn at `1x`, faster at `2x`) so friends watching together can follow every beat smoothly.

### Required Upgrades in `src/oasis/oasisScene.ts`
1. **Smooth Easing Helpers (internal or exported):**
   - `easeOutCubic(t)`
   - `easeInOutQuad(t)`
   - `easeOutBounce(t)` (classic 3-bounce damped curve)
2. **Export Pure Step-Path Helper (`computeHopSpaces`):**
   - Export `export function computeHopSpaces(from: number, to: number, dir: 1 | -1): number[]`
   - Given `from` and `to` (clamped/mapped cleanly to track spaces `1..16`, handling finish >16 clamped to `16` and crazy camel `dir === -1` wrapping/stepping backward cleanly), returns the ordered list of space numbers visited one space at a time (e.g., `from=3, to=6, dir=1` → `[4, 5, 6]`; `from=5, to=3, dir=-1` → `[4, 3]`; `from=0, to=2, dir=1` → `[1, 2]`).
   - Used both by `playEvents` AND verified by unit tests in `tests/oasis-v6.test.ts`.
3. **Track Pre-Event Stack Heights (`preAnimState` vs `finalState`) & `playEvents` Upgrade:**
   - Note: In `oasisApp.ts`, `this.session.state` is already mutated when `playEvents(res.events, this.session.state, this.speed)` is called. Update `playEvents` signature cleanly (keep optional 4th param or track local `simPositions` from current `this.cmls` Y heights before each move) so camels NEVER drop to `BY` and teleport up later:
     - Look up the destination space's current stack height from the non-moving camels already positioned at `toSp` (or compute `destStackCount * SY`), so the moving camel(s) land directly on top of the destination stack!
   - **`DIE_RELEASED` (3 distinct phases, ~1.55s at `1x`):**
     1. *Pyramid Shake (`550ms / sp`):* `this.op.audio?.playPyramidShake()`; pyramid rocks smoothly (`rotation.z` + slight `position.y` bounce) + golden sand puffs around pyramid base.
     2. *Launch & Bounce (`550ms / sp`):* Die shoots out from pyramid onto the sand pedestal in front (`z ≈ 2.4`), arcing up and bouncing 2–3 times using `easeOutBounce`, tumbling smoothly and calling `this.op.audio?.playDieBounce()` at the primary bounce impact.
     3. *Reveal Hold (`500ms / sp`):* Die settles upright facing the camera with a glowing golden ring + `this.op.audio?.playDiePop()`, triggering `this.op.onDieReveal?.(colKey, ev.pips, ev.die === 'GREY')`. If `ev.die === 'GREY'`, also trigger `this.op.onCutIn?.({ kind: 'crazy', title: 'อูฐบ้าป่วนสนาม!', subtitle: ... })` and `this.op.audio?.playCrazyTwist()`. Then smoothly scale down/fade out (`180ms / sp`).
   - **`CAMEL_MOVED` (smooth step-by-step hopping, no teleport!):**
     - Compute `steps = computeHopSpaces(ev.from, ev.to, ev.dir)`.
     - For each step space (`380ms / sp` per hop):
       - Smooth `easeInOutQuad(t)` horizontal path from `prevSp` to `nextSp`, parabolic arc `sin(t * PI) * 1.45`, gentle forward tilt (`rotation.x` leaning into the jump, `rotation.z` slight waddle), and squash-and-stretch on landing (`t > 0.80`).
       - On each intermediate landing, puff sand dust (`burst(..., '#E8C58E', 6)`) and play `this.op.audio?.playCamelStep(stepIdx)`.
       - On the final step landing, settle smoothly onto the true destination stack elevation (`destStackCount * SY`) and play `this.op.audio?.playStackLand()`.
   - **`TILE_TRIGGERED` (at real space `ev.space` + camera nudge + 2D Cut-in):**
     - Locate `spPos = sP(ev.space)` (fix old v5 bug that bursted at `0, BY+1, 0`!).
     - Smoothly nudge camera target toward `spPos` (lerp 35% toward `spPos` over `240ms / sp`), spawn glowing 3D ring + emerald confetti (`CHEER`) or red tomato/smoke burst (`BOO`) directly at `spPos`.
     - Trigger `await this.op.onCutIn?.({ kind: ev.side === 'CHEER' ? 'cheer' : 'boo', ... })` AND play `this.op.audio?.playTileCheer()` or `this.op.audio?.playTileBoo()`.
     - Hold for `~1100ms / sp`, then smoothly restore camera target back to center.
   - **`TILE_PLACED` / `TILE_MOVED`:**
     - Animate the placed/moved desert tile dropping from above onto `sP(...)` with `easeOutBounce` (`360ms / sp`) + sand puff + `playTilePlace(side)`.
   - **`PAYOUT` (`delta > 0`):**
     - Spawn golden coins bursting upward (`360ms / sp`) + `this.op.audio?.playCoinBurst(ev.delta)`.
   - **`LEG_ENDED`:**
     - Play `playLegFanfare()` and include `CUTIN_ART_URLS.legEnd` inside the Leg Summary modal header.
   - **`RACE_FINISHED`:**
     - Play `playVictoryFanfare()` + celebratory multi-color confetti bursts around the finish line.

### Cut-in Callback Wiring (`oasisScene.ts` → `oasisApp.ts` → `hud.ts`)
- Add `CutInData` (`{ kind: 'cheer' | 'boo' | 'crazy' | 'legEnd'; title: string; subtitle: string; accent: string }`) to `HudViewModel` and `OasisApp`.
- Expose `onCutIn?: (data: CutInData) => Promise<void> | void` on `OasisSceneOptions` so `OasisApp` displays the Cut-in overlay in `HudViewModel.cutIn` cleanly for `~1100ms / this.speed` and clears it automatically when done (and clears it on `handleNewGame()`).
- In Online mode (`onOnlineCommit`), ensure `drainOnlineCommits` sets `this.busy = true` while `playEvents` runs so Online players see the exact same smooth animations, Cut-ins, and Cinematic Mode!

---

## M3 — Declutter UX/UI + Cinematic Mode (`src/oasis/hud.ts`, `src/oasis/oasis.css`)
1. **Reduce Text Clutter During Gameplay (`hud.ts`, `oasis.css`):**
   - Replace the 4 stacked mid/bottom text elements (Action Ticker + Beginner Tip + Turn Banner + Held Tray) with a **clean, compact single-line status bar** (`oasis-status-pill`) showing only who is acting / short action badge + compact icon/number chips for held leg bets/tickets/overall cards.
   - Remove the persistent `oasis-beginner-tip` banner from the gameplay HUD (keep the 4-panel illustrated How-To-Play modal accessible via the `?` / rules button in the top bar).
2. **Cinematic Mode During Animations:**
   - When `vm.busy` is true (during `playEvents` roll/move/cut-in), apply `is-cinematic` to `.oasis-hud` / `.oasis-bottom-dock` so the bottom dock smoothly slides down & fades out (`opacity: 0; transform: translateY(24px); pointer-events: none; transition: opacity 220ms ease, transform 240ms ease;`), leaving the 3D desert track and Cut-in unobstructed. Restore smoothly as soon as `vm.busy` returns to `false`.
   - Keep `data-testid="dice-tracker"`, `data-testid="standings-bar"`, `data-testid="speech-bubble"`, `data-testid="oasis-party-fab"`, and all action buttons intact and clickable when not busy.
3. **2D Cartoon Cut-in Overlay (`.oasis-cutin`):**
   - Responsive card/banner centered in the safe middle zone with springy pop-in keyframe animation, bold cartoon border, `CUTIN_ART_URLS[kind]` WebP artwork, and crisp 1-line Thai headline + short effect badge (`+1 เดินต่อ!`, `-1 ถอยหลัง!`, `อูฐบ้าสวนทาง!`).
   - Must have `pointer-events: none` so it never blocks HUD controls or clicks, and must NEVER cause `speech-bubble` to overlap `dice-tracker` on `390×844` mobile!

---

## M4 — Full Audio Overhaul (`scripts/generate_oasis_audio.py`, `src/oasis/audio.ts`, `src/oasis/oasisApp.ts`)
1. **Upgrade `scripts/generate_oasis_audio.py`:**
   - Add new dedicated SFX builders:
     - `sfx-die-bounce.mp3`: crisp wooden/bone die bouncing 3 decaying taps on sand/stone.
     - `sfx-tile-place.mp3`: heavy wooden sign thud + sand crunch when placing a cheer/boo tile.
     - `sfx-card-slide.mp3`: crisp parchment/ticket snap & shimmer when taking a leg/overall card.
   - Upgrade existing SFX builders for richer, more expressive sound:
     - `sfx-camel-step.mp3`: bouncy hoof/sand step + playful marimba pop.
     - `sfx-stack-land.mp3`: warm cushion thump + harmonic chime.
     - `sfx-tile-cheer.mp3`: lively crowd cheer swell + upbeat major fanfare triad.
     - `sfx-tile-boo.mp3`: comical descending trombone/wah + playful crowd groan/splat.
     - `sfx-coin.mp3`: bright metallic Egyptian gold clink with shimmer.
     - `sfx-crazy-twist.mp3`: goofy cartoon spring/boing + reverse slide whistle.
   - Run `python scripts/generate_oasis_audio.py` using `C:\Users\Administrator\ffmpeg\bin\ffmpeg.exe` and verify all `.mp3` files in `public/audio/` build with exit code 0.
2. **Update `src/oasis/audio.ts` & `oasisApp.ts`:**
   - Include the new SFX names in `SfxName` and `ALL_ASSETS` (`sfx-die-bounce`, `sfx-tile-place`, `sfx-card-slide`) and export `AUDIO_SFX_NAMES` for testing.
   - Add/update public methods with subtle pitch variation (`0.94–1.06`) and Web Audio fallback synthesis:
     - `playDieBounce()`
     - `playCamelStep(stepIndex)` (rising pitch per step!)
     - `playTileCheer()` and `playTileBoo()` (separate from `playTilePlace(side)` which plays the sand thud)
     - `playCardTake()` using `sfx-card-slide` / `sfx-leg-bet`
     - `playCoinBurst(delta)` triggering staggered metallic coin ticks (up to 5 ticks for big payouts)
   - **Dynamic Final-Stretch BGM:** add `setTension(excited: boolean)` on `OasisAudio` that smoothly shifts `bgmSrc.playbackRate` to `1.07` (and procedural BGM interval slightly faster) when any racing camel reaches space `>= 12`, and resets to `1.0` on new game / leg reset. Call `this.audio.setTension(...)` in `OasisApp.syncVisuals()`.

---

## M5 — Tests & Local Verification Gates (Run in Order, ALL Must Exit 0)
1. Create `tests/oasis-v6.test.ts` covering:
   - `CUTIN_ART_URLS` resolves to 4 `.webp` files in `public/oasis_v6/` (each `> 1 KB` and `< 40 KB`, total `< 200 KB`).
   - `computeHopSpaces`: tests 1-step, 3-step forward, finish clamping (`>16`), and crazy camel backward (`dir: -1`).
   - `AUDIO_SFX_NAMES` includes all new & upgraded `.mp3` assets in `public/audio/`, verifying every referenced `.mp3` file exists and is `> 1 KB`.
2. Run gates in order:
   1. `npm run typecheck`
   2. `npx vitest run --exclude tests/soak.test.ts`
   3. `npm run build`
      - Verify `dist/oasis_v6/*.webp` (4 files), `dist/oasis_v5/*.webp` (15 files), `dist/audio/*.mp3` (17+ files), `dist/oasis_glb/*.glb` (4 files), and `supabase.co` present in `dist/assets/oasisApp-*.js`.
   4. `npx playwright test tests/browser/oasis.spec.ts tests/browser/oasis-v4-online.spec.ts`
      - Must pass 12/12 (exit 0) with 0 console errors. Note: if Cinematic Mode hides dock buttons during `busy`, verify Playwright clicks happen when `!busy` (or wait cleanly until animations settle if needed without weakening assertions!).
3. Verify `git diff src/sim src/ai` returns empty output (0 diff).

---

## M6 — Deploy `dist/` to `gh-pages` & Write `OASIS_V6_DEPLOY_REPORT.md`
1. Deploy using `C:\Temp\camel-up-oasis-deploy` (outside Google Drive `H:`):
   - Clone `https://github.com/liplnwza548/camel-up-oasis.git` (`-b gh-pages --depth 1`).
   - Remove old files (keep `.git`), copy `dist\*` excluding any `desktop.ini`, ensure `.nojekyll` exists.
   - Commit `deploy: Oasis 3D v6 Cinematic Party Edition` and `git push origin gh-pages`.
   - Clean up `C:\Temp\camel-up-oasis-deploy`.
2. Wait for GitHub Pages `built` status (`gh api repos/liplnwza548/camel-up-oasis/pages/builds/latest`) and verify HTTP 200 on:
   - `https://liplnwza548.github.io/camel-up-oasis/`
   - `https://liplnwza548.github.io/camel-up-oasis/oasis_v6/cutin-cheer.webp`
   - `https://liplnwza548.github.io/camel-up-oasis/oasis_v5/camel-red.webp`
   - `https://liplnwza548.github.io/camel-up-oasis/audio/bgm-oasis.mp3`
3. Write `OASIS_V6_DEPLOY_REPORT.md` in project root with exact commands, exit codes, test counts, `git diff --stat`, `dist/` check, commit SHA, and live HTTP verification results.
