# AI EVALUATION — methodology, benchmark, limits

> Evaluation judges AI behavior only. Rules were NOT rebalanced from any number
> below (Bible D-rules unchanged; `git diff` over `src/sim` is empty for Phase 8
> except nothing — sim untouched).

## 1. Methodology (`tests/ai-bench.test.ts`, gated `AI_BENCH=1`)

- Fixed-seed 3P matchups, all seats bot-driven through raw `dispatch` (illegal
  acts throw loudly — none occurred). Seeds 1000–5000, no seed reuse across rows.
- Rows: EEE×120, NEE×120, NNN×120, HEE×80, HNN×80 (520 games, ~4.3 min).
- Metrics per row: per-seat win share + normal-approx 95% CI, per-seat avg money,
  avg turns, p95 think ms, timeouts, illegal count. Raw JSON: `bench-results/`.
- Fair share in 3P = 33.3% per seat.

## 2. Results (2026-09-08 run)

| Matchup | Games | Win shares | Per-seat money | Turns | p95 think |
|---|---|---|---|---|---|
| EEE | 120 | easy 100% | 59.9 | 48 | 1ms |
| NEE | 120 | **normal 95.8% ±3.6**, easy 4.2% | 46.1 / 43.0 | 62 | 10ms |
| NNN | 120 | normal 100% | 121.6 | 102 | 14ms |
| HEE | 80 | **hard 96.3%**, easy 3.7% | 50.4 / 45.0 | 66 | 38ms |
| HNN | 80 | **hard 40.0% ±10.7**, normal 30.0% each | 44.1 / ~42.7 | 102 | 55ms |

- Timeouts: 0. Illegal choices: 0. Deadlocks: 0.
- Reading: Normal >> Easy (huge, significant). Hard ≈ Normal+ (directional,
  inside noise at n=80). Longer games for betting bots (more non-roll turns:
  48 → 102) with proportionally more bank extraction — emergent, not tuned.
- Worker decision: p95 ≤55ms sync ⇒ no worker (a worker would add complexity
  for zero UX gain; revisit threshold: sustained >100ms).

## 3. Golden behaviors (`tests/ai.test.ts` A–H)

Fixed-seed, jitter-free Normal: takes leader 5-ticket (A), refuses trailer
2-ticket for the roll (B), tile surface legal (C), ROLL baseline sane (D),
WINNER on runaway leader with emptied piles (E), LOSER on stranded trailer (F),
partnership candidate legal (G), stack-heavy deterministic + fast (H).

## 4. Known limitations

- Rollouts are dice-only (future tile placements/bets ignored — bounded
  rationality, documented in `rollout.ts`).
- Overall heuristic (Normal) is positional, not probabilistic; Hard's race
  rollout fixes exactly this at +40ms.
- No opponent modeling, no partnership coordination, no table talk.
- n=80 underpowers the Hard-vs-Normal claim — reported as directional.
