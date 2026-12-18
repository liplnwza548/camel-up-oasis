# Camel Up 2nd Edition (Thai digital board game)

Pure-sim-first tabletop game: TypeScript + Vite + Three.js + DOM HUD.
Entry: `index.html` → `src/main.ts` → `src/ui/app.ts` (`new App`).

**Hard IP constraint:** mechanics-compatible only. Never add proprietary
artwork, logos, models, textures, or fonts from the commercial product.
Everything is original procedural placeholders (`docs/ASSET_SPEC.md`).

## Commands (no lint/format/CI config exists — do not invent scripts)

```powershell
npm run dev          # vite dev server
npm run typecheck    # tsc --noEmit (gate; tsconfig strict, includes src+tests)
npm run build        # tsc --noEmit && vite build
npm run preview      # vite preview --port 4173 --strictPort
npm test             # vitest run — INCLUDES the 10k-game soak, so it is slow
npm run soak         # only tests/soak.test.ts (10,000 games, 600s timeout)
npx vitest run tests/sim.test.ts   # single focused unit test
npm run test:e2e     # playwright test (builds + previews itself, see below)
```

- Playwright: `playwright.config.ts` uses **system Chrome** (`channel: chrome`,
  no browser download), `webServer` runs `npm run build && vite preview` on
  `localhost:4173` with `reuseExistingServer: !CI`. Single spec:
  `npx playwright test tests/browser/phase9.spec.ts`.
- Gated, off by default (PowerShell): `$env:AI_BENCH='1'; npx vitest run tests/ai-bench.test.ts`
  (slow one-off AI benchmark); `$env:GEN_GOLDEN='1'; npx vitest run tests/golden.test.ts`
  (rewrites `tests/golden/golden-3p.json` — always review that diff).
- No `vite.config.*` / `vitest.config.*`: Vite/Vitest defaults apply.

## Architecture — boundaries that break the game if crossed

- `src/sim/` is the sole authority and is **pure**: no three, DOM, browser,
  animation, or physics imports. Outside `src/sim`, import only from
  `src/sim/index.js` (the declared public surface) — never deep sim files.
  All relative imports use `.js` extensions (ESM style), keep doing so.
- Flow is one-way: `Intent` → `tryDispatch` (validates, atomic commit) →
  `GameEvent[]` → renderer projection + DOM UI. UI writes **only** via
  `src/ui/session.ts` `applyIntent`; never mutate `GameState` from UI/renderer.
  Rejections return `ACTION_REJECTED` and must leave core state untouched
  (the audit log entry is the only permitted change).
- `src/renderer/` (Three.js) is a read-only adapter: it reads sim types/
  selectors for projection and plays `GameEvent`s; it contains **no rules,
  scoring, or RNG**. The only intent-producing renderer code is
  `interact.ts` (`translatePick`/`buildConfirmIntent` → session pipeline).
  Rapier/physics is gated out — presentation is scripted tweens, not physics.
- `src/ai/` bots are pure Intent producers over a **masked** view
  (`publicView`) with an independent seed (`nextBotSeed` in session.ts;
  rollouts use a forked RNG cursor). Bots never touch live state/RNG/
  renderer/hidden info. Don't upgrade Hard's strength claims — docs record
  it as directional vs Normal (`docs/AI_EVALUATION.md`).

## Determinism (the golden hash depends on it)

- Seeded mulberry32 + persisted cursor in state (`src/sim/rng.ts`) is the
  **only** randomness in sim. No `Math.random`/`Date.now` in `src/sim`
  (visual jitter belongs in renderer with its own PRNG; `randomSeed()` for a
  new game lives in `ui/session.ts`, outside sim).
- RNG consumption order is locked in `docs/DETERMINISM_BOUNDARY.md`
  (setup shuffle → starter → racing faces → stack shuffles → grey rolls;
  per ROLL: die draw → grey pips+color). Reordering draws breaks save/load
  byte-stability, `replay(seed, intents)`, and the golden fixture.
- Sim is integer-only; renderer floats must never feed back into sim.

## Visibility / privacy (hot-seat)

- Turn screen renders **exclusively** from `playerView(state, me)`
  (`publicView` is its identical alias, used for bots). Never render other
  players' hands/overall colors from raw state — masked-absent, not hidden
  by CSS. Own secrets must be identical in the masked view.
- After every successful intent the session sets `handoffFor` to the next
  player; their hand/actions stay unrendered until `confirmHandoff`.
- Window test hooks (`__camel`, `__table`, `__interact`, `__present`,
  `__ai` in `app.ts`) are intentional public test surface — keep them.

## Rules & docs — which file wins

- `docs/RULES_BIBLE.md` is canonical gameplay truth (`[VERIFY] = 0`) and
  **supersedes `RULES_SPEC.md` §2–§10** on conflict. Cite Bible IDs
  (`B-xxx`) in sim/tests/UI; rule changes belong with `DECISION_LOG.md` +
  `RULE_TEST_MATRIX.md` + tests, not code alone.
- `docs/IMPLEMENTATION_STATUS.md` is the per-phase gauntlet log: current
  state Phase 9 PASS, Phase 10 (QA/performance) gated/not started. Never
  mark a phase complete unless its gate actually passes.
- `docs/ROADMAP.md` §0–§4 and `docs/TEST_STRATEGY.md` are the original
  Wayfinder blueprint (planned `tools/sim-harness`, `npm run sim`, etc.
  were never built) — trust executable sources (`package.json`, configs,
  code) over those sections.
- Untracked `desktop.ini` files scattered in the tree are Windows OS junk,
  not project files — leave them alone.

## Before claiming done

Run, in order, and read real output: `npm run typecheck` → focused
`vitest` for the touched layer → `npm run build` → browser suite
(`npm run test:e2e`) if renderer/UI changed. Full `npm test` includes the
10k soak; use `npm run soak` explicitly when you need it.
