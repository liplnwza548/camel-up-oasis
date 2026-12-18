# Oasis 3D v5 (Tactile Party Edition) — Local Patch, Verify & Deploy Plan

Execute milestones **M1 -> M5** in order inside `h:\ไดรฟ์ของฉัน\บีน\20_projects\Camel Up 2nd Edition`.

## Hard Guardrails (MUST OBEY)
- **NEVER modify:** `src/sim/`, `src/ai/`, `.env`, `public/audio/`, `public/oasis_glb/`, any `desktop.ini`, `oasis-v2-gemini/`, `phase10-gemini/`.
- **NEVER run `npm install` or `npm ci`** (Google Drive `H:` path breaks `node_modules` with `EBADF`/`ENOTEMPTY`).
- **Windows PowerShell 5.1 syntax only:** Do NOT use `&&` or `||`. Use `;` and check `$LASTEXITCODE` (`if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`).
- **Keep `AGENTS.md` rules intact:** No proprietary assets, all relative imports use `.js`, pure sim/AI boundary untouched (`git diff src/sim src/ai` must be empty).
- **Do NOT weaken assertions or skip tests** when updating Playwright selectors.

---

## M1 — Unpack v5 Source Patch Safely
1. Extract all 23 entries from `oasis-v5-tactile-party\camel-up-oasis-v5-source-patch.zip` into the project root (`src/oasis/` 7 files, `tests/oasis-v5.test.ts`, `public/oasis_v5/*.webp` 15 files) using PowerShell `System.IO.Compression.ZipFile` (creating parent directories as needed and overwriting existing files cleanly).
   - Note: PowerShell `Expand-Archive` is acceptable only if overwriting cleanly, or use `[System.IO.Compression.ZipFile]::OpenRead(...)` and write each entry to `(Join-Path (Get-Location) $entry.FullName)` after creating its parent folder so directory separators work cleanly.
2. **Acceptance Criteria:**
   - All 23 files from the zip exist at their target paths (`src/oasis/{audio,cards,haptics,hud,oasisApp,oasisScene}.ts`, `src/oasis/oasis.css`, `tests/oasis-v5.test.ts`, and 15 `.webp` files in `public/oasis_v5/`).
   - `.env`, `public/audio/*.mp3`, and `public/oasis_glb/*.glb` still exist and are untouched.
   - `git diff src/sim src/ai` outputs nothing (0 diff).

---

## M2 — Fix Playwright E2E Compatibility (`tests/browser/oasis-v4-online.spec.ts` & check `oasis.spec.ts`)
1. Inspect `src/oasis/hud.ts` (post-unpack) to verify the exact `data-testid` attributes on the party FAB (`oasis-party-fab`), emote buttons (`emote-lol`, `emote-bar`), and throw buttons (`throw-tomato`).
2. Update `tests/browser/oasis-v4-online.spec.ts`:
   - Replace `[data-testid="emote-toggle"]` with `[data-testid="oasis-party-fab"]` (around lines 203, 209, 318).
   - Around line 331 before clicking `[data-testid="throw-tomato"]`: check if `[data-testid="throw-tomato"]` is visible; if clicking `emote-lol` closed the collapsible party sheet, click `[data-testid="oasis-party-fab"]` first to reopen it before clicking `[data-testid="throw-tomato"]`.
3. Inspect `tests/browser/oasis.spec.ts` against the unpacked `src/oasis/hud.ts`. If any selector is broken solely due to v5 HUD changes, fix only that broken selector cleanly without weakening assertions.

---

## M3 — Local Verification Gates (Run in Order, ALL Must Exit 0)
1. `npm run typecheck`
2. `npx vitest run --exclude tests/soak.test.ts`
   - Must run and pass all unit tests including `tests/oasis-v5.test.ts` and `tests/oasis-v4.test.ts`.
3. `npm run build`
   - Verify `dist/oasis_v5/` contains 15 `.webp` files.
   - Verify `dist/audio/` contains `.mp3` files.
   - Verify `dist/oasis_glb/` contains `.glb` files.
   - Verify `dist/assets/oasisApp-*.js` contains `supabase.co` (confirming `.env` was bundled).
4. `npx playwright test tests/browser/oasis.spec.ts tests/browser/oasis-v4-online.spec.ts`
   - Must pass 100% (exit code 0).

---

## M4 — Push `dist/` to `gh-pages` of `liplnwza548/camel-up-oasis` (ONLY if M1–M3 ALL Pass)
1. Use a temp folder outside Google Drive: `C:\Temp\camel-up-oasis-deploy` (remove it first if it already exists).
2. Clone `https://github.com/liplnwza548/camel-up-oasis.git` branch `gh-pages` (`--depth 1`) into `C:\Temp\camel-up-oasis-deploy`.
3. Inside `C:\Temp\camel-up-oasis-deploy`:
   - Remove all existing tracked files/folders except `.git` (`Get-ChildItem -Force | Where-Object { $_.Name -ne '.git' } | Remove-Item -Recurse -Force`).
   - Copy all contents from `<project>\dist\*` into `C:\Temp\camel-up-oasis-deploy`, excluding any `desktop.ini`.
   - Ensure an empty `.nojekyll` file exists in `C:\Temp\camel-up-oasis-deploy\.nojekyll`.
   - Stage all changes, commit with message `deploy: Oasis 3D v5 Tactile Party Edition`, and run `git push origin gh-pages`.
   - Record the pushed commit SHA (`git rev-parse HEAD`).
4. Clean up `C:\Temp\camel-up-oasis-deploy`.
5. Wait briefly (or poll with `gh api repos/liplnwza548/camel-up-oasis/pages/builds/latest` up to ~60s) and verify live HTTP 200 status for:
   - `https://liplnwza548.github.io/camel-up-oasis/`
   - `https://liplnwza548.github.io/camel-up-oasis/oasis_v5/camel-red.webp`
   - `https://liplnwza548.github.io/camel-up-oasis/audio/bgm-oasis.mp3`

---

## M5 — Write Final Report
Write `OASIS_V5_LOCAL_DEPLOY_REPORT.md` in the project root containing:
1. Summary of unpacked files & `.env` / `public/audio/` / `public/oasis_glb/` preservation check.
2. Summary of Playwright E2E selector updates.
3. Exact command outputs / exit codes / test counts for:
   - `npm run typecheck`
   - `npx vitest run --exclude tests/soak.test.ts`
   - `npm run build`
   - `npx playwright test tests/browser/oasis.spec.ts tests/browser/oasis-v4-online.spec.ts`
4. `git diff --stat` and confirmation that `git diff src/sim src/ai` is empty.
5. `dist/` bundle verification (exact WebP count, MP3 count, GLB count, `supabase.co` present in `oasisApp-*.js`).
6. Deployed `gh-pages` commit SHA and live HTTP check results for the 3 URLs.
