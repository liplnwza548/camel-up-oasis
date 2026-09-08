# AI PLAN — bots for solo play & simulation load

> Bots consume ONLY: `GameState` (public view) + `legalActions` + `selectors` + `forkRng`.
> Same sandbox as a networked player (see `MULTIPLAYER_PLAN.md`). No sim internals,
> no hidden overall-bet peeking (bots see order counts only, like humans).

## 1. Difficulty ladder (V1 ships all three)

| Bot | Policy | Cost/turn | Purpose |
|---|---|---|---|
| Tourist (easy) | random legal action; grey = random; tile = random legal space/side | ~0ms | tutorial punching bag |
| Regular (medium, default) | 1-ply expected value: leg-bet EV by rank proximity + payout; roll preferred early-leg; tile near leader; overall = leader/trailer at leg ≥2 | <5ms | believable party guest |
| Gambler (hard) | Regular + Monte-Carlo leg rollout (N=200 forked sims) for leg-bet camel + overall timing; tile optimization (max harm to opponents' leader) | <150ms (worker, async) | solo challenge |

Personality knobs (seeded): `risk ∈ [0,1]`, `spite` (mirage bias), `loyalty` (stick to one camel).
Thai flavor text per bot (taunts kept friendly, mutable in `th.json`).

## 2. Architecture

```
src/ai/
  policy.ts     # BotPolicy interface { decide(view, rng): Action }
  tourist.ts / regular.ts / gambler.ts
  rollout.ts    # forkRng + simulate-to-leg-end (headless, no renderer)
  worker.ts     # Gambler rollouts in Web Worker (fallback: sync slice ≤50 sims)
```

- `decide` is synchronous except Gambler (async with 300ms cap → fallback to Regular).
- Deterministic under seed: same `(state, seed)` → same bot action (testable).

## 3. Training/eval hooks (no ML in V1)

- Eval = headless round-robins: win-rate + coins/turn vs Tourist baseline over 2k games
  per policy change (CI nightly, not per-commit).
- No learned weights in repo. MCTS/RL is a post-V1 option reusing `rollout.ts`.

## 4. Acceptance criteria (AI)

- [ ] All bots complete 1k games each with zero illegal actions.
- [ ] Regular beats Tourist ≥60% (3P, 2k games, fixed seed set).
- [ ] Gambler turn p95 <300ms on baseline laptop (worker path).
- [ ] Bot games distributionally sane: avg legs/race, tile triggers/game within 20% of human pilot data (or documented why not).
