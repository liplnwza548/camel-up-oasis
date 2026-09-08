# RULE TEST MATRIX — Bible rule → test IDs (Phase 2 contract)

> Naming: `T-<area>-<nn>`. Harness soak invariants: `S-<nn>`.
> Every B-xxx with gameplay content has ≥1 test. Status column filled in Phase 2.

| Bible | Rule | Tests | Status |
|---|---|---|---|
| B-001 | constants (5+2 camels, 16 spaces, money) | T-SET-01 | pass |
| B-010 | setup placement 1-3 + crazy 16/15/14 + stacks | T-SET-01..04 | pass |
| B-021 | roll: ticket gate, die release, 5-roll leg clock | T-ROLL-01..04 | pass |
| B-022 | tile place/move legality (empty, 2..16, non-adjacent) | T-TILE-01..07 | pass |
| B-023 | leg bets unlimited, top-card order [5,3,2,2] | T-BET-01..03 | pass |
| B-024 | overall hand of 5, either pile, multi-bets | T-ALL-01..04 | pass |
| B-025 | partnership pair/copy/return, 6+ only | T-PART-01..06 | pass |
| B-030 | stack carry, land-on-top, rank order | T-STACK-01..06 | pass |
| B-040 | grey color + exception (b) top + exception (a) carrier | T-GREY-01..05 | pass |
| B-050 | tile trigger, cheer-top, boo-underneath, crazy mirror, multi-fire | T-TILE-08..14 | pass |
| B-060 | 5-roll leg end, >16 end, <1 end, backward-least | T-END-01..05 | pass |
| B-070 | leg payouts 1st/2nd/other, tickets, net+floor, refill | T-SCORE-01..08 | pass |
| B-080 | tail-leg-first, 8/5/3/2/1, wrong −1, top/bottom, ties | T-FINAL-01..08 | pass |
| B-090 | all illegal intents rejected untouched | T-ILL-01..12 | pass |
| B-100 | replay determinism, serialization round-trip | T-DET-01..03 | pass |
| — | golden full game (3P seed-fixed) | T-GOLD-01 | pass |
| — | soak 10k: S-01 no invariant fail, S-02 no deadlock, S-03 score conserved, S-04 no orphan camel, S-05 stacks valid, S-06 dice conserved | SOAK | pass |

Score conservation (S-03): total player money deltas per scoring == bank-paid log sums
(bank infinite; conservation = ledger consistency, not fixed total).
