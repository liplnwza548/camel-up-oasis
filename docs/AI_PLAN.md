# AI PLAN — bots for solo play & simulation load

> Bots consume ONLY: masked `publicView` + `legalIntents` + an independent rng.
> Same sandbox as a networked player (see `MULTIPLAYER_PLAN.md`). No sim internals,
> no hidden overall-bet peeking, no live-RNG consumption (all proven by tests).

## 1. Difficulty ladder (shipped)

| Bot | Policy (`src/ai/`) | Measured p95/turn | Purpose |
|---|---|---|---|
| Easy | legal random + obvious-leader-5 bias (`easy.ts`) | 1ms | warm-up seat |
| Normal | heuristic + EV, bounded leg rollout N=24 (`normal.ts`) | 14ms | believable party guest |
| Hard | Normal + N=80, zero jitter, full-race rollout N=24 for overall (`normal.ts` preset) | 55ms | solo challenge |

Benchmark (520 games, `docs/AI_EVALUATION.md`): Normal wins 95.8% ±3.6 of NEE
seats; Hard wins 96.3% of HEE and 40.0% ±10.7 per-seat in HNN (small edge over
Normal, within noise at n=80 — documented honestly, kept: +40ms is affordable
and race-rollout overall play is real).

## 2. Architecture (as built)

```
src/ai/
  policy.ts   # BotPolicy { decide(view, ctx): Intent }, DecideCtx{seed,deadlineMs,trace}, Trace
  easy.ts     # easyPolicy
  normal.ts   # makePolicy(id, opts) + NORMAL_OPTS/HARD_OPTS + normalPolicy/hardPolicy
  rollout.ts  # estimateLeg/estimateRace on MASKED CLONES with independent rng
```

- `decide` is synchronous with a soft deadline + deterministic legal fallback
  (first legal intent). Zero-budget path returns the fallback immediately.
- Deterministic under seed: same `(masked view, seed)` → same intent (tested).
- Rollouts deep-clone the masked view; opponent hidden info is stripped BEFORE
  cloning (`publicView`), so search cannot leak even transitively.
- No Web Worker: p95 ≤55ms sync leaves no frame-budget case for one (measured
  decision; revisit only if a future policy exceeds ~100ms sustained).
- No ML. No personality knobs in V1 (jitter seed-variety only).

## 3. App integration (`src/ui/app.ts` + `session.ts`)

- Setup screen assigns Human/Easy/Normal/Hard per seat (`seats`, kinds ride
  with names on rematch).
- Bot driver: handoff screen shows a thinking indicator (never the bot's hand),
  auto-acts after a 30ms paint yield through `applyIntent` + normal presentation;
  bot→bot transitions skip visuals (poses still exact, feed still complete).
- Cancellation: generation-guarded timer, cleared on rematch/abandon/setup;
  an abandon button exists mid-game. Fallback on decide-throw: first legal.
- Trace (dev): policy, hash, legal count, per-intent scores, choice, ms, seed —
  in the debug panel and `__ai.lastTrace`. No secrets (public view only).

## 4. Acceptance criteria (AI) — all met

- [x] Bots complete full games with zero illegal actions (soak-style AI games + 10k sim soak).
- [x] Normal dominates Easy (95.8% ±3.6, n=120, far above the 60% bar).
- [x] Hard p95 55ms sync (worker unnecessary; 300ms budget untouched).
- [x] Timeout/fallback/cancellation covered by unit + browser tests.
