# Oasis 3D v6 (Cinematic Party Edition) — Deploy & Verification Report

- **Date:** 2026-12-17
- **Project:** `H:\ไดรฟ์ของฉัน\บีน\20_projects\Camel Up 2nd Edition`
- **Plan:** `docs/OASIS_V6_CINEMATIC_PLAN.md`
- **Deploy target:** `https://github.com/liplnwza548/camel-up-oasis.git` branch `gh-pages`
- **Deploy commit:** `dde60d85cf8211fc585d333714124286f4b4eeb6` (`deploy: Oasis 3D v6 Cinematic Party Edition`)
- **Live URL:** https://liplnwza548.github.io/camel-up-oasis/

## 1. Implemented (M1–M4)

- **M1:** Verified all 4 Cut-in WebP assets in `public/oasis_v6/`; added `CUTIN_ART_URLS` to `src/oasis/cards.ts`.
  - `cutin-cheer.webp` 34,604 B
  - `cutin-boo.webp` 34,610 B
  - `cutin-crazy.webp` 25,612 B
  - `cutin-leg-end.webp` 22,904 B
- **M2:** Added `easeOutCubic`, `easeInOutQuad`, `easeOutBounce` and `computeHopSpaces`; rebuilt `playEvents` with pre-event stack tracking, 3-phase die reveal/bounce, step-by-step camel hops onto true stack heights, real-space tile triggers with camera nudge/cut-ins, tile drop animation, coin payout bursts, leg fanfare/art, and multi-colour finish confetti. Wired `CutInData` through scene → app → HUD, including the 1100 ms/speed auto-clear timer and Online `busy` drain path.
- **M3:** Replaced stacked dock text with a compact single-line status pill (actor, short action badge, icon/number held-card chips), removed the persistent beginner tip, added a top-bar `?` rules button (4-panel How-To-Play modal), added `.is-cinematic` dock hide/restore transitions, and added the pointer-events-none springy `.oasis-cutin` overlay. Existing `data-testid` attributes preserved.
- **M4:** Upgraded `scripts/generate_oasis_audio.py` with new `sfx-die-bounce`, `sfx-tile-place`, `sfx-card-slide`, `sfx-die-pop` and richer upgrades to camel step, stack land, tile cheer/boo, coin, and crazy twist. Updated `src/oasis/audio.ts` with `AUDIO_SFX_NAMES`, new pitch-varied methods/fallbacks, 1–5 staggered coin ticks, and `setTension()` dynamic BGM speed (1.07× when a racing camel reaches space ≥12; reset on new game/leg reset). Called from `OasisApp.syncVisuals()`.

### Modified / created project files

- `src/oasis/cards.ts`
- `src/oasis/oasisScene.ts`
- `src/oasis/oasisApp.ts`
- `src/oasis/hud.ts`
- `src/oasis/oasis.css`
- `src/oasis/audio.ts`
- `scripts/generate_oasis_audio.py`
- `tests/oasis-v6.test.ts`
- `public/audio/*.mp3` (regenerated)
- `OASIS_V6_DEPLOY_REPORT.md` (this report)

Guardrails: `src/sim/`, `src/ai/`, `.env`, `public/oasis_glb/`, `public/oasis_v5/`, `public/oasis_v6/`, `desktop.ini` files, `oasis-v2-gemini/`, and `phase10-gemini/` were not modified. No `npm install` / `npm ci` was run.

## 2. Audio Generation

```powershell
python scripts/generate_oasis_audio.py
# exit 0
```

Output: 18 SFX + `bgm-oasis.mp3` + `amb-oasis.mp3` = 20 MP3 files, total 997,604 bytes; every generated SFX is > 1 KB.

## 3. M5 Verification Gates (run in order)

| # | Command | Exit code | Result |
|---|---|---|---|
| 1 | `npm run typecheck` | 0 | Passed (`tsc --noEmit`) |
| 2 | `npx vitest run --exclude tests/soak.test.ts` | 0 | **13 test files passed, 1 skipped; 147 tests passed, 1 skipped** |
| 3 | `npm run build` | 0 | Vite production build passed |
| 4 | `npx playwright test tests/browser/oasis.spec.ts tests/browser/oasis-v4-online.spec.ts` | 0 | **12/12 passed (1.2m)** — 6 Oasis + 6 Online, including mobile 390×844 speech-bubble overlap = 0 |

Additional unit-test coverage in `tests/oasis-v6.test.ts`: 11 tests passed (Cut-in art budget, hop path helper, easing helpers, SFX manifest/assets, audio methods).

### `dist/` check

```text
webp_v6=4 webp_v5=15 mp3=20 glb=4 desktop_ini=0
oasisApp=oasisApp-ClVYQXfP.js supabase=True
```

- `dist/oasis_v6/*.webp`: 4 files
- `dist/oasis_v5/*.webp`: 15 files
- `dist/audio/*.mp3`: 20 files
- `dist/oasis_glb/*.glb`: 4 files
- `supabase.co` present in `dist/assets/oasisApp-ClVYQXfP.js`
- No `desktop.ini` under `dist/`

### `git diff src/sim src/ai`

```powershell
git diff src/sim src/ai
# (empty output; diff line count = 0)
```

### `git diff --stat`

```text
 .gitignore                    |   3 +
 docs/IMPLEMENTATION_STATUS.md |  61 +++++++
 index.html                    |   3 +-
 package-lock.json             | 108 ++++++++++++
 package.json                  |   1 +
 playwright.config.ts          |  20 ++-
 src/main.ts                   |  24 ++-
 src/renderer/board.ts         |  28 ++--
 src/renderer/camels.ts        | 136 +++++++++++---
 src/renderer/materials.ts     |  15 +-
 src/renderer/scene.ts         |  27 ++-
 src/ui/app.ts                 | 320 +++++++++++++++++++++++++----------
 src/ui/styles.css             | 381 +++++++++++++++++++++++++++++-----
 13 files changed, 954 insertions(+), 173 deletions(-)
```

Note: the V6 source/test/audio/art additions are in untracked paths in this working copy (`src/oasis/`, `public/`, `scripts/`, `tests/oasis-v6.test.ts`), so plain `git diff --stat` reports only pre-existing tracked-file changes. The deployment commit contains the full built `dist/` snapshot.

## 4. M6 Deployment

```powershell
git clone --branch gh-pages --depth 1 https://github.com/liplnwza548/camel-up-oasis.git C:\Temp\camel-up-oasis-deploy
# removed old files except .git; copied dist\* excluding desktop.ini; ensured .nojekyll
git -C C:\Temp\camel-up-oasis-deploy add -A
git -C C:\Temp\camel-up-oasis-deploy commit -m "deploy: Oasis 3D v6 Cinematic Party Edition"
# exit 0
git -C C:\Temp\camel-up-oasis-deploy push origin gh-pages
# exit 0
```

- **Commit SHA:** `dde60d85cf8211fc585d333714124286f4b4eeb6`
- **Push:** `b3c6588..dde60d8  gh-pages -> gh-pages`
- **Deploy tree check:** `v6=4`, `v5=15`, `mp3=20`, `glb=4`, `desktop.ini=0`, `.nojekyll=True`
- **Cleanup:** `C:\Temp\camel-up-oasis-deploy` removed; `Test-Path` = `False`

### GitHub Pages build

```text
repos/liplnwza548/camel-up-oasis/pages/builds/latest
status=building commit=dde60d85cf8211fc585d333714124286f4b4eeb6
status=building commit=dde60d85cf8211fc585d333714124286f4b4eeb6
status=built    commit=dde60d85cf8211fc585d333714124286f4b4eeb6 updated=2026-12-17T10:45:29Z
```

### Live HTTP verification

| URL | Status | Size / type |
|---|---|---|
| https://liplnwza548.github.io/camel-up-oasis/ | **200** | 419 B, `text/html; charset=utf-8` |
| https://liplnwza548.github.io/camel-up-oasis/oasis_v6/cutin-cheer.webp | **200** | 34,604 B, `image/webp` |
| https://liplnwza548.github.io/camel-up-oasis/oasis_v5/camel-red.webp | **200** | 19,476 B, `image/webp` |
| https://liplnwza548.github.io/camel-up-oasis/audio/bgm-oasis.mp3 | **200** | 549,713 B, `audio/mp3` |

Additional live check: `https://liplnwza548.github.io/camel-up-oasis/assets/oasisApp-ClVYQXfP.js` returned **200**, contains `oasis_v6/cutin-cheer.webp` and `sfx-die-bounce`; live index references `./assets/index-BwrcU-a0.js`.

## 5. Result

All milestones M1–M6 completed. Local typecheck, unit tests (excluding soak), production build, and the 12 required Playwright E2E tests passed; `src/sim` and `src/ai` diffs remain empty; GitHub Pages deployment is `built` on commit `dde60d8`, and all four live verification URLs returned HTTP 200.
