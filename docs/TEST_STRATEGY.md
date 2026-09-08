# TEST STRATEGY — headless first, visuals last

> Order: sim correctness → flow → scoring → bots → renderer contract → polish.
> No visual-polish work may gate sim tests. Renderer-free CI is the default.

## 1. Layers

| Layer | Tool | What | Gate |
|---|---|---|---|
| Sim unit | Vitest (`src/sim/*.test.ts`) | movement/stacking, spectator ±1, dice conservation, tile legality, bet rules, scoring math, RNG determinism | per-commit |
| Invariant fuzz | `tools/sim-harness` (node CLI, no browser) | random-legal-action games + `assertInvariants` per dispatch | per-commit (1k games) + nightly (10k) |
| Fixtures | hand-computed JSON (`tools/fixtures/*.json`: 20 scoring + 15 edge cases) | leg/final payouts, stack-finish order, grey choice, tile-onto-finish, floor-0, partnerships | per-commit |
| Illegal-action | table test over `RULES_SPEC.md` §11 | every rejection code | per-commit |
| Regression | `(seed, actions)` replay corpus | log+state byte-stable vs checked-in blobs | per-commit |
| Scale soak | harness `--games 10000 --workers N` | zero invariant failures, perf (games/sec) | nightly + pre-release |
| Renderer contract | Vitest + headless three (or stub) | every event kind has sequence; skip-to-endpos == sim pos; no sim-mutator imports in renderer | per-commit |
| UI contract | Playwright component + DOM-fallback | 9 always-visible items; keyboard-only game; fallback-board game | pre-release + nightly |
| Bot eval | harness round-robin | win-rates, illegal-action count = 0, p95 latency | nightly |
| Multiplayer-ready | dual-client + desync + reconnect sim tests (no sockets) | `MULTIPLAYER_PLAN.md` §6 | pre-release |

## 2. Harness CLI (build in Phase 0 — first code written)

```
npm run sim -- --games 1000 --seed 42 --players 5 [--partnerships] [--report json]
  → plays full games headless, checks invariants, prints scoring distribution,
    slowest paths, and any ACTION_REJECTED anomalies.
```

- Deterministic: `--seed` reproduces exactly. `--workers` for the 10k soak.
- Output feeds `ROADMAP.md` acceptance gates (attach reports to phase sign-off).

## 3. Coverage targets

- Sim branches: ≥90% lines, 100% of scoring/movement edge table.
- Fixtures: all `RULES_SPEC.md` §13 defaults pinned by at least one fixture each
  (so a rulebook correction shows up as a precise diff, not a mystery).
- Renderer: exhaustiveness (TS `never` check on event switch) > pixel diffing.

## 4. No-flake rules

- No wall-clock, no `Math.random`, no network in sim tests (seeded RNG only).
- Renderer timing tests use fake clocks. Playwright retries capped + quarantine flag.

## 5. Acceptance criteria (testing)

- [ ] `npm run sim -- --games 10000` green on CI nightly before any Phase 2 (3D) sign-off.
- [ ] 20 scoring + 15 edge fixtures checked in and green.
- [ ] Renderer contract + UI fallback tests green without GPU (CI software GL).
