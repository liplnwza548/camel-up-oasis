# DETERMINISM BOUNDARY — what is random, what is not

> Algorithm: mulberry32(seed) + u32 cursor, both serialized in state.
> Helpers: `nextInt(rng, lo, hi)` inclusive; `drawIndex(rng, n)`; `shuffle(rng, arr)`.
> NOTHING else may consume randomness. No `Math.random` / `Date.now` in `src/sim`
> (CI grep gate). Visual-only jitter lives in renderer with its own PRNG.

## RNG consumption order (fixed — replay depends on it)
1. Setup: seat shuffle (Fisher-Yates, n−1 draws) → starter pick (1 draw) →
   5 racing faces in color order RED,YELLOW,GREEN,BLUE,PURPLE (5 draws, 1–3) →
   per-space stack shuffles (only spaces with >1 camel, ascending space) →
   grey setup roll ×2 (pips 1–3; color bit unused at setup).
2. Per ROLL intent: `drawIndex(remaining)` → face: racing 1–3; grey pips 1–3 +
   color bit (white/black, 50/50).
3. NOTHING else: tile/bet/overall/partnership intents are pure choice (human) or
   policy (bot, see below).

## Bot randomness (Phase 8)
Bots draw from `forkRng(state)` (cursor copy) for rollouts; live cursor untouched.
Bot's submitted intent is part of the deterministic intent list.

## Replay contract
`replay(seed, intents[])` re-runs setup + dispatch with fresh RNG → must equal live
`save()` byte-for-byte (canonical JSON). Soak asserts this on sampled games (T-DET-03).

## Floating point
Sim uses integers only (positions, money, pips, counts). No floats cross the boundary.
Renderer interpolation floats never feed back.
