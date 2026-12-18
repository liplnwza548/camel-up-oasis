# Oasis 3D v5 (Tactile Party Edition) — Local Deploy Report

- **Date executed:** 2026-12-17
- **Project:** `H:\ไดรฟ์ของฉัน\บีน\20_projects\Camel Up 2nd Edition`
- **Plan followed:** `docs/OASIS_V5_DEPLOY_PLAN.md` (M1–M5, in order)
- **Guardrails obeyed:** `npm install` / `npm ci` never run; PowerShell 5.1 syntax only (`;` + `$LASTEXITCODE`); no writes to `src/sim/`, `src/ai/`, `.env`, `public/audio/`, `public/oasis_glb/`, any `desktop.ini`, `oasis-v2-gemini/`, `phase10-gemini/`; no test assertion weakened or skipped.

## Result summary

| Milestone | Result | Evidence |
|---|---|---|
| M1 — unpack verified (extract was already run before this run) | **PASS** | 23/23 files present, sizes match zip entries byte-for-byte; protected paths intact; `git diff src/sim src/ai` empty |
| M2 — Playwright selector compatibility | **PASS (no edits needed)** | Specs already used the v5 testids; verified against unpacked `src/oasis/hud.ts` |
| M3 — verification gates | **PASS after 1 CSS fix** (see §3.5) | typecheck 0, vitest 0 (136 passed), build 0, Playwright 12/12 passed exit 0 |
| M4 — push `dist/` to `gh-pages` | **PASS** | Commit `b3c6588b6c50556df3c64f3b667ab75a1711cf3e`, push exit 0, 3 live URLs HTTP 200 |
| M5 — this report | **PASS** | This file |

---

## 1. M1 — Unpacked files & preservation check

The zip `oasis-v5-tactile-party\camel-up-oasis-v5-source-patch.zip` contains exactly **23 entries**, and all 23 target files exist with sizes identical to their zip entries:

| Zip entry | On disk (bytes) | Match |
|---|---|---|
| `src/oasis/audio.ts` | 17418 | ✓ |
| `src/oasis/cards.ts` | 24839 | ✓ |
| `src/oasis/haptics.ts` | 2549 | ✓ |
| `src/oasis/hud.ts` | 61862 | ✓ |
| `src/oasis/oasisApp.ts` | 38024 | ✓ |
| `src/oasis/oasisScene.ts` | 44168 | ✓ |
| `src/oasis/oasis.css` | 62088 at unpack time (62356 after the §3.5 fix) | ✓ at unpack |
| `tests/oasis-v5.test.ts` | 8826 | ✓ |

`public/oasis_v5/` — 15 `.webp` files, each size-identical to its zip entry:
`avatar-0.webp` 7498, `avatar-1.webp` 8700, `avatar-2.webp` 7996, `avatar-3.webp` 7038,
`avatar-4.webp` 7086, `avatar-5.webp` 7524, `camel-blue.webp` 16116, `camel-green.webp` 17254,
`camel-purple.webp` 18450, `camel-red.webp` 19476, `camel-yellow.webp` 15668,
`howto-1.webp` 17252, `howto-2.webp` 19048, `howto-3.webp` 18798, `howto-4.webp` 13598.

**Preservation (`PASS`):**

- `.env` exists (contents not read or printed).
- `public/audio/` contains 16 `.mp3` files, including `bgm-oasis.mp3` (549713 bytes).
- `public/oasis_glb/` contains 4 `.glb` files: `camel.glb` 46760, `palm.glb` 21132, `pyramid.glb` 50108, `tent.glb` 23736.
- `git status --porcelain -- .env public/audio public/oasis_glb src/sim src/ai` shows no modified tracked files in the protected paths (only pre-existing untracked `public/audio/`, `public/oasis_glb/`, and `desktop.ini` junk files are listed).
- None of the 23 zip entries target `.env`, `public/audio/`, or `public/oasis_glb/`, so the unpack step could not touch them.
- `git diff -- src/sim src/ai` → **empty output, exit 0, length 0 characters** (re-checked at the end; see §4).

## 2. M2 — Playwright E2E selector updates

Verified against the unpacked `src/oasis/hud.ts`:

- Party FAB: `data-testid="oasis-party-fab"` (hud.ts line 1078; its `data-action` is still `emote-toggle`, but no selector uses that value as a testid).
- Emote bar: `data-testid="emote-bar"` (line 1076); emote buttons `data-testid="emote-${e.id}"` (line 1068) with `EMOTES` in `src/oasis/party.ts` including `id: 'lol'` → `emote-lol`.
- Throw buttons: `data-testid="throw-${p.kind}"` (line 1065) with `PROPS` including `kind: 'tomato'` → `throw-tomato`.
- Party sheet also exposes `data-testid="party-sheet"` (line 1072).

**`tests/browser/oasis-v4-online.spec.ts` — already compliant, no edit made in this run:**

- Lines 203, 209, 318 already click `[data-testid="oasis-party-fab"]` (plan target: replace `emote-toggle`).
- Lines 331–336 already implement the planned guard before clicking `throw-tomato`: check `throwBtn.isVisible()`, and if the `emote-lol` click collapsed the party sheet, click `[data-testid="oasis-party-fab"]` to reopen it and expect the button visible, then click.
- `grep emote-toggle` over `tests/browser/` → **no matches**.

**`tests/browser/oasis.spec.ts` — checked, no edit made:** every selector still exists in v5 `hud.ts`
(`topbar`, `settings-btn`, `settings-modal`, `sfx-slider`, `bgm-slider`, `haptics-toggle`,
`speech-bubble`, `dice-tracker`, `setup-players-3`, `start-game`, `handoff`, `confirm-handoff`,
`history-btn`, `history-drawer`, `history-entry`, `[data-action="overall-bet"]`), and the two
role-name selectors still match v5 button text (`ส่งเครื่องเล่นกับเพื่อน` — hud.ts lines 938/977;
`แทงรวม` — line 899). No selector was broken by the v5 HUD changes, so no selector-only fix was required.

## 3. M3 — Verification gates (final run, in order)

| # | Command | Exit code | Result |
|---|---|---|---|
| 1 | `npm run typecheck` | **0** | `tsc --noEmit` clean |
| 2 | `npx vitest run --exclude tests/soak.test.ts` | **0** | Test Files **12 passed \| 1 skipped** (13); Tests **136 passed \| 1 skipped** (137) |
| 3 | `npm run build` | **0** | `✓ 105 modules transformed`, built successfully |
| 4 | `npx playwright test tests/browser/oasis.spec.ts tests/browser/oasis-v4-online.spec.ts` | **0** | **12 passed (1.2m)** |

Gate details:

1. **typecheck** — exit 0 both before and after the §3.5 CSS fix (CSS-only change; re-run for clean final evidence).
2. **vitest** — exit 0. Includes `tests/oasis-v5.test.ts` (**7 tests passed**, incl. the
   “completes 80 Solo games (20 seeds x 4 human seat positions) with handoffFor always null” regression)
   and `tests/oasis-v4.test.ts` (**8 tests passed**). The 1 skipped file/test is `tests/ai-bench.test.ts`,
   gated off by design (`AI_BENCH` unset). `tests/soak.test.ts` was **excluded per the plan command and not run**.
   Identical counts on the post-fix re-run (136 passed | 1 skipped, exit 0).
3. **build** — exit 0. Final (post-fix) build output includes:
   `dist/assets/oasisApp-DdDRcClu.js` 329.09 kB, `dist/assets/oasis-KFhayLTh.css` 48.80 kB,
   `dist/assets/three-vendor-CDTl3pnR.js` 683.74 kB, `dist/index.html` 0.39 kB (9 assets total, `✓ built`).
4. **Playwright** — first full run: **11 passed, 1 failed, exit 1**. Final full run after the §3.5 fix:
   **12 passed (1.2m), exit 0** — `oasis.spec.ts` tests 1–6 and `oasis-v4-online.spec.ts` tests 1–6 all pass.

### 3.5 First Playwright failure, diagnosis, and the one CSS fix (deviation disclosure)

This is the single deviation beyond the plan’s M2 selector-only scope. It was required for the M3
“must pass 100% (exit code 0)” gate, does not touch any path on the plan’s NEVER-modify list, and
**weakens no assertion** (the overlap assertion is unchanged and now passes).

- **Failure (verbatim):** `tests/browser/oasis.spec.ts:104` — “3. single speech bubble does not overlap dice tracker on mobile”:
  `expect(received).toBe(expected)` — Expected: `0`, Received: `789.6604900946841` at line 121
  (`bubble must not cover dice tracker`). Re-running that single test in isolation produced the
  **identical** overlap value, ruling out a parallel-load flake.
- **Measured boxes** (one-off temporary spec, deleted afterwards; mobile 390×844):
  dice tracker `y=148, h=37, bottom=185`; `.oasis-mid-alerts` container `y=168, h=37`;
  speech pill `x=134.06, y=178.52, w=121.86, h=28.12` → horizontal overlap 121.86 × vertical overlap 6.48 = 789.66.
  Desktop 1280×720 for contrast: dice bottom `120.59`, pill `y=168` — no overlap.
- **Root cause:** on small screens the top wrap (avatars + standings + dice bar) ends at y=185, but
  `.oasis-mid-alerts` is fixed at `top: 168px`, so the v5 speech pill sits on top of the dice bar
  bottom edge. (Desktop is unaffected because the v5.0.2 block compresses the top wrap there.)
- **Fix (only source edit in this run):** appended to `src/oasis/oasis.css` (lines 2297–2301):

  ```css
  /* Mobile: top-wrap ends at y=185 (dice bar), below the 168px mid-alerts
     top, so speech pills overlapped the dice tracker. Push alerts under it. */
  @media (max-width: 440px) {
    .oasis-mid-alerts { top: max(194px, env(safe-area-inset-top) + 188px) !important; }
  }
  ```

  File size 62088 → 62356 bytes. The single failing test then passed isolated (`1 passed (34.9s)`, exit 0);
  typecheck, vitest, and build were re-run (all exit 0, same counts), then the full Playwright gate passed 12/12.

### 3.6 `dist/` bundle verification (final build)

| Check | Result |
|---|---|
| `dist/oasis_v5/*.webp` | **15 files** (names/sizes as in §1) |
| `dist/audio/*.mp3` | **16 files** (incl. `bgm-oasis.mp3` 549713) |
| `dist/oasis_glb/*.glb` (recursive) | **4 files** (`camel.glb`, `palm.glb`, `pyramid.glb`, `tent.glb`) |
| `supabase.co` in `dist/assets/oasisApp-DdDRcClu.js` | **present** (`.env` was bundled) |
| §3.5 fix present in built CSS | `dist/assets/oasis-KFhayLTh.css` contains `194px` |
| `dist/index.html` | exists |

Note on `desktop.ini` in `dist/`: a count **with `-Force`** finds 4 hidden `desktop.ini` files
(352 bytes each in `dist/assets/`, `dist/audio/`, `dist/oasis_glb/`, `dist/oasis_v5/`, copied by Vite
from `public/`). An earlier non-`-Force` count missed them because they are hidden/system files.
They were **excluded from the deploy copy** (§5); the deployed tree contains zero `desktop.ini`.

## 4. Git state

`git diff --stat` (tracked files; identical before and after this run — these 13 files were already
modified in the working tree before M1 and were not touched by this run; `src/oasis/` and the browser
specs are untracked, so the §3.5 CSS edit does not appear here):

```
 .gitignore                    |   3 +
 docs/IMPLEMENTATION_STATUS.md |  61 +++++++
 index.html                    |   3 +-
 package-lock.json             | 108 ++++++++++++
 package.json                  |   1 +
 playwright.config.ts          |  20 ++-
 src/main.ts                   |  24 ++-
 src/renderer/board.ts         |  28 ++--
 src/renderer/camels.ts        | 136 ++++++++++++---
 src/renderer/materials.ts     |  15 +-
 src/renderer/scene.ts         |  27 ++-
 src/ui/app.ts                 | 320 +++++++++++++++++++++++++----------
 src/ui/styles.css             | 381 +++++++++++++++++++++++++++++++++++++-----
 13 files changed, 954 insertions(+), 173 deletions(-)
```

- `git diff -- src/sim src/ai` → **empty (length 0), exit 0** — confirmed at M1 verification and again at the end.
- Only source file edited in this run: `src/oasis/oasis.css` (untracked; see §3.5). No spec file was edited.

## 5. M4 — Deploy `dist/` to `gh-pages` (run only after M1–M3 passed)

Procedure followed exactly as planned, in `C:\Temp\camel-up-oasis-deploy`:

1. Temp folder did not pre-exist; cloned `--depth 1 --branch gh-pages`
   `https://github.com/liplnwza548/camel-up-oasis.git` (clone exit 0).
   Previous `gh-pages` HEAD: `8d935d64d660b3d5be25b19c4b41f594d70230a4`
   (“deploy: Camel Up Oasis 3D v4 (Supabase Realtime live)”).
   The clone had no git identity configured, so the local temp-clone identity was set to the
   previous deploy author `liplnwza548 <liplnwza548@users.noreply.github.com>` (local config only).
2. Removed all contents except `.git`, copied `dist\*` in, **excluded all `desktop.ini`** files
   (the 4 found in `dist/` with `-Force`; this also removes the 3 legacy `desktop.ini` files that
   the old `gh-pages` branch had tracked under `assets/`, `audio/`, `oasis_glb/` — staged as deletions).
   Verified before committing: staged tree contains **0 `desktop.ini`** (`git ls-files | Select-String desktop.ini` → 0),
   15 `.webp`, 16 `.mp3`, 4 `.glb`. Created an empty `.nojekyll` (0 bytes, present in the commit).
3. Committed and pushed:

   ```
   [gh-pages b3c6588] deploy: Oasis 3D v5 Tactile Party Edition
    25 files changed, 125 insertions(+), 150 deletions(-)
   To https://github.com/liplnwza548/camel-up-oasis.git
      8d935d6..b3c6588  gh-pages -> gh-pages
   push_exit=0
   ```

   - **Deployed commit SHA: `b3c6588b6c50556df3c64f3b667ab75a1711cf3e`**
   - Commit subject exactly as planned (`deploy: Oasis 3D v5 Tactile Party Edition`), plus the
     standard OpenBot co-author trailer line; author `liplnwza548 <liplnwza548@users.noreply.github.com>`.
4. Cleaned up `C:\Temp\camel-up-oasis-deploy` — verified `Test-Path` = `False` afterwards.
5. GitHub Pages build: `gh api repos/liplnwza548/camel-up-oasis/pages/builds/latest` first reported
   `status: "building"` for commit `b3c6588…` (build id 1474586564), then `built` on the first 10 s poll.

**Live HTTP checks (all 200, downloaded sizes match the local build):**

| URL | HTTP | Bytes |
|---|---|---|
| `https://liplnwza548.github.io/camel-up-oasis/` | **200** | 419 |
| `https://liplnwza548.github.io/camel-up-oasis/oasis_v5/camel-red.webp` | **200** | 19476 |
| `https://liplnwza548.github.io/camel-up-oasis/audio/bgm-oasis.mp3` | **200** | 549713 |

Extra live sanity check: the deployed `index.html` references `./assets/index-LKhqoO67.js` (the new
build) and the live `assets/oasis-KFhayLTh.css` contains the §3.5 `194px` fix — the live site is the
post-fix v5 build, not a cached v4 page.

## 6. Not run / not checked (explicit)

- `tests/soak.test.ts` (10k-game soak) — **not run**, excluded per the plan’s vitest command.
- `tests/ai-bench.test.ts` — skipped by its own gate (`AI_BENCH` unset), as designed.
- `.env` contents were not read; only existence was verified. No secret values appear in this report.
- Project-tree `desktop.ini` files were left untouched, per `AGENTS.md`.
- The temporary measurement spec used for §3.5 diagnosis was deleted (verified absent); no other
  files were created in the project besides this report and the §3.5 CSS append.
