# RULES SPEC — Camel Up 2nd Edition (mechanics-compatible model)

> Role: pure-simulation rules truth. No Three.js, no DOM, no animation here.
> Companion docs: `GAME_STATE_MODEL.md` (types), `TURN_FLOW.md` (state machine),
> `TEST_STRATEGY.md` (verification).
> Convention: `[VERIFY]` = must be checked against the physical 2nd Edition rulebook
> before locking V1. Each has a DEFAULT RULING so the sim stays internally consistent now.

## 0. Design stance

- This spec models *mechanics*, not art/text of the commercial product.
- Where the public rules memory is ambiguous, we pick one deterministic default,
  mark it `[VERIFY]`, and gate it behind a named config constant so it can change
  without restructuring the sim.
- Nothing in this spec may reference meshes, cameras, or animation.

## 1. Components & vocabulary

| Symbol | Meaning |
|---|---|
| Racing camels (5) | `BLUE, YELLOW, ORANGE, GREEN, PURPLE` — move clockwise (forward, +). |
| Crazy camels (2) | `BLACK, WHITE` — move counterclockwise (backward, −). Never win/lose overall. Can carry and be carried. |
| Track | `TRACK_LENGTH = 16` spaces, numbered 1..16. Position 0 = start staging (off space 1). Position > 16 = finished (past the line). |
| Racing dice (5) | One per racing color, faces {1,2,3}. |
| Grey die (1) | Faces {1,2,3} + roller chooses `BLACK` or `WHITE`. `[VERIFY: some groups play die faces pre-colored; DEFAULT: chooser's choice — more fun, matches common 2nd Ed teaching.]` |
| Pyramid | Holds unrolled dice for the current leg. Releases exactly one die per roll action. |
| Pyramid tickets | Taken when rolling. Worth `ROLL_REWARD = 1` coin each at leg scoring. (Alternative printings pay immediately; we standardize to leg-end payout so animation and log match.) `[VERIFY]` |
| Leg-bet cards | Per racing camel a stack of values `LEG_BET_VALUES = [5, 3, 2]` (top-first: first taker gets 5). `[VERIFY: some printings use 5/3/2/2 or 5/2; DEFAULT [5,3,2] keeps 3 takers max per camel per leg.]` |
| Overall bets | Secret winner + secret loser bets, one of each per player per game (partnerships: see §10). Pay ladder `OVERALL_PAY = [8, 5, 3, 2]` by order placed among correct bettors; wrong = −1. `[VERIFY amounts]` |
| Spectator tiles | One double-sided tile per player: `OASIS (+1)` / `MIRAGE (−1)`. Owner gains `TILE_REWARD = 1` coin each time own tile triggers. |
| Money | Coins (Egyptian pounds). Start `START_MONEY = 3`. Floor `MONEY_FLOOR = 0` (never negative; losses at 0 stay 0). `[VERIFY floor vs debt]` |
| Players | 3–8. 6–8 use partnerships (§10). |

Camel colors note: 1st Edition's 5th color was white; 2nd Edition's is purple
(crazy camels take black/white). We use `PURPLE`. `[VERIFY box contents]`

## 2. Setup (deterministic order)

1. Board: empty 16-space track. Finish line after space 16.
2. Camels: all 7 camels stacked by 5 racing-dice rolls? Standard setup: roll all 5
   racing dice and place camels (bottom-to-top in roll order?) — to keep determinism
   we define: `setup(seed)`: shuffle 5 racing colors via RNG, roll each 1–3 via RNG,
   place in that order (first-placed = bottom). Crazy camels start stacked
   (`WHITE` bottom, `BLACK` top) on space 16+? DEFAULT: both on space 16
   (on the finish space, representing "started from the finish going backwards").
   `[VERIFY exact crazy-camel start squares; DEFAULT space 16 keeps them visible and immediately threatening.]`
3. Pyramid: load 5 racing dice + 1 grey die (6 total).
4. Leg-bet cards: 5 piles (one per racing color), each `[5,3,2]` top-first.
5. Overall bet slots: empty winner + loser stacks (order-tracked for payout ladder).
6. Players: each `START_MONEY = 3`, one spectator tile (starts in hand, `OASIS` side up
   as default suggestion), zero bets/tickets. Seating randomized via RNG.
7. Starting player: randomized via RNG in game 1; afterwards rotate: the player
   *after* the one who took the last die of the previous leg starts the next leg
   (standard). `[VERIFY rotation rule]`
8. Phase: `SETUP → PLAYER_TURN` (first leg, starting player to act).

## 3. Turn structure — the 4 actions

On your turn you MUST take exactly one:

### A. Roll (take pyramid ticket + release a die)
1. Take 1 pyramid ticket (from supply; if supply empty, take a marker — tickets are unlimited markers worth 1 each; `[VERIFY]`).
2. Shake pyramid → exactly one random remaining die is released (uniform over remaining dice, via seeded RNG).
3. If racing die of color C showing N: move camel unit C forward N (§4).
4. If grey die showing N: active player chooses `BLACK` or `WHITE`, moves that crazy-camel unit backward N (§4).
5. Movement (including carried stack + spectator resolution §5) completes fully before anything else.
6. If movement causes a racing camel to pass the finish (>16), flag `raceFinished=true`; the current movement + spectator resolution still completes, then go to `FINAL_SCORING` (no further turns/legs).

### B. Place / move spectator tile
- You own exactly one tile. It is either in hand or on the track.
- Action options: place (hand → empty legal space) OR move (board → another empty legal space) OR flip-and-(re)place? DEFAULT: on your turn with tile in hand you place; with tile on board you may relocate it (including flipping side) as your whole action. `[VERIFY: some groups play tiles are placed once and never moved; DEFAULT allows moving own tile — matches common 2nd Ed teaching and is more fun. Gate: ALLOW_TILE_MOVE = true.]`
- Legal space: 2..16 (never space 1, never past finish), unoccupied by any camel,
  unoccupied by any spectator tile. DEFAULT also forbids spaces adjacent to another
  spectator tile? `[VERIFY: 2nd Ed forbids adjacent? DEFAULT: ADJACENT_TILE_BAN = true (no tile on a space next to another tile) — prevents +1/−1 chains ambiguity.]`
- Choose side on placement: `OASIS` (+1, cheering) or `MIRAGE` (−1, booing).
- A tile never moves a camel on placement; it fires only when a unit *ends* movement on it (§5).

### C. Take a leg bet (back a camel to win the leg)
- Take the top card of any one racing-camel pile that still has cards.
- At most one leg-bet card per player per... DEFAULT: unlimited per leg across
  different camels, but only the top card of each pile (so max 5 per leg, realistically 1–2).
  `[VERIFY: some groups limit 1 leg bet per player per leg; DEFAULT: no per-player cap — cap emerges from piles. Gate: MAX_LEG_BETS_PER_PLAYER_PER_LEG = Infinity.]`
- Cards are public (kept face-up in front of player).

### D. Place an overall bet (winner OR loser, secret)
- Once per game per category: each player may place exactly one overall-WINNER bet
  and one overall-LOSER bet, on any racing camel, at any of their turns.
- Bets are secret (placed face-down under pyramid insert / in slot); order is recorded
  for the 8/5/3/2 ladder.
- You may not bet a crazy camel overall (illegal action).
- You may not change or retract an overall bet.

## 4. Movement & stacking (the core)

Definitions: a *unit* = a camel + everything stacked on top of it. The board per
space holds a *stack* (bottom→top list). Rank: higher `position` wins; ties broken
by higher `stackIndex` (top wins). Crazy camels participate in stacks fully.

Procedure `moveCamel(color C, steps N, direction d)` where d=+1 racing, −1 crazy:

1. Identify the unit: camel C + all camels above C on its space. Camels below C stay.
2. Lift the unit (preserve internal order).
3. Walk N spaces in direction d, one space at a time (for logging; no mid-path triggers).
4. Destination space S:
   - If S < 1 (crazy camels going below start): clamp to... DEFAULT: position 0 staging is allowed (camels can sit "before space 1"); further backward movement stays at 0.
     `[VERIFY]` Going below 1 is rare but must not crash the sim.
   - If S has a stack: place the moving unit ON TOP preserving order.
   - If S empty: place unit as the new stack.
5. Spectator resolution (§5) fires once if S has the active player's... no — ANY player's tile: owner +1 coin, then unit shifts +1 (oasis) or −1 (mirage), with re-stacking at the new space (which may chain onto another stack but does NOT chain onto a second tile — DEFAULT: at most one tile trigger per movement. `[VERIFY chaining]`).
6. After resolution, recompute ranks. If any racing camel now >16 → race end flag.

Carrying rules (invariants):
- The whole unit always moves together; a camel never leaves camels that were on top of it behind.
- A moving unit always lands ON TOP of any destination stack (never inserted below).
- Crazy camels carry racing camels backward and vice versa — direction comes from the *rolled* camel, the unit follows.
- Finished camels (position >16) keep their relative order; further movement after race end never happens (game is over).

## 5. Spectator tiles (cheer +1 / boo −1)

Trigger conditions (all must hold):
1. A unit *ends* its die movement on the tile's space (passing over does nothing).
2. Tile belongs to any player (including the mover — self-trigger pays yourself).
3. At most one trigger per movement (no tile chains).

Effect (in order):
1. Tile owner gains `TILE_REWARD = 1` coin (bank → player, immediate, logged).
2. The triggering unit shifts +1 (oasis) or −1 (mirage) with full re-stacking rules (§4 step 4–5, minus further tile checks).
3. The shift CAN carry the unit across the finish line (counts as race end) or below 1 (clamp §4).
4. The tile stays on the board (consumed? No — persists all game unless owner relocates it).

Edge: oasis +1 onto a space with another tile → second tile does NOT fire (one-trigger rule).

## 6. Leg end & leg scoring

Leg end trigger: all 5 racing dice have been released (pyramid has only the grey die
left, or is empty). DEFAULT: leg ends immediately after the 5th racing die's movement
resolves, even if grey was never rolled. Leftover grey die is returned to the box
(no effect). `[VERIFY: some groups play leg = all 6 dice; DEFAULT 5-race-dice rule keeps legs tight.]`

Scoring order (all in `LEG_SCORING`, fully logged):
1. Rank racing camels (crazy camels excluded from rank prizes but keep board spots).
2. Leg bets: for each leg-bet card held *this leg*:
   - Camel ranked 1st → owner gains card face value (5/3/2).
   - Ranked 2nd → owner gains 1.
   - Else → owner loses 1 (floor 0).
   Discard all this leg's leg-bet cards (out of game).
3. Pyramid tickets: each ticket held this leg pays `ROLL_REWARD = 1`. Discard tickets to supply.
4. Check race end: if `raceFinished` → `FINAL_SCORING`, else `LEG_RESET`.

## 7. Leg reset

1. Return all 5 racing dice + grey die to pyramid.
2. Refill each empty... no — leg-bet piles: DEFAULT: restore every camel pile to full `[5,3,2]` each leg (discarded cards from last leg leave the game; new full piles are fresh cards).
   `[VERIFY: some printings do NOT refill — piles deplete across legs?? DEFAULT refill (standard 2nd Ed: new cards each leg).]`
3. Spectator tiles stay where they are. Overall bets stay secret.
4. Starting player = player after last roller (rotation). Phase → `PLAYER_TURN`.

## 8. Race end & final scoring

Race ends the instant a *racing* camel's resolved position exceeds 16
(crazy-camel crossings never end the race).

Final scoring order (`FINAL_SCORING`):
1. Final rank of the 5 racing camels (position desc, stack height desc).
2. Overall WINNER bets: correct bettors (bet camel == 1st) paid by placement order:
   1st correct → 8, 2nd → 5, 3rd → 3, rest → 2. Incorrect → −1 (floor 0).
3. Overall LOSER bets: same ladder against last place (5th).
4. Unresolved leg bets/tickets of the final (partial) leg are still scored as a normal leg first (leg scoring precedes overall scoring — order: leg bets/tickets → overall). `[VERIFY order]`
5. Richest player wins. Ties → shared victory (no tiebreak by seats/cards).
   Partnerships: team total decides (§10).

## 9. Tie handling (summary)

- Track rank ties: impossible after stack-height rule (total order always).
- Simultaneous finish (stack crosses line as unit): topmost of the unit ranks higher; lower members rank below in unit order. Only racing camels count for 1st/5th.
- Money ties at game end: shared win. No roll-off.
- Leg-bet pile ties: n/a (distinct card values, order matters only for overall ladder).

## 10. Partnerships (6–8 players) `[VERIFY HEAVILY]`

Public memory of 2nd Ed partnership rules is the least reliable part of this spec.
DEFAULT MODEL (internally consistent, flagged for rulebook check):

- 6 players → 3 teams of 2; 7 players → 2+2+3? DEFAULT: 7 = 2+2+3, 8 = 2+2+2+2.
  Teammates sit alternately (no adjacent teammates) via seeded shuffle. Gate: `PARTNERSHIP_TEAMS`.
- Shared money pool per team (single balance). Either teammate may spend/gain for the team.
- Each *player* still has one spectator tile (so a team of 2 controls 2 tiles).
- Each *player* still places one overall winner + one overall loser bet (a team may thus hold 2 winner bets; both pay independently if correct).
- Leg bets: per-player (no sharing needed; gains go to team pool).
- Win: richest TEAM wins; ties shared.
- Table talk/bet-sharing rules are social, not simulated.

Alternative (if rulebook says otherwise): team = single "seat" sharing one tile and
one overall bet each. The sim isolates partnerships in `PartnershipState` so either
model is a config switch, not a rewrite.

## 11. Illegal actions (non-exhaustive; sim must reject with typed errors)

- Roll when pyramid has no racing dice left (leg is over — must be in scoring, not turn).
- Bet grey/crazy camel overall; bet a camel pile with no cards left (leg bet).
- Place second overall winner (or loser) bet in one game.
- Place spectator tile on space 1, finished zone, occupied space, tile-occupied space, or adjacent to another tile (with `ADJACENT_TILE_BAN`).
- Move another player's tile. Move tile onto illegal space.
- Any action out of turn / in wrong phase.
- Move a camel directly (only dice move camels — no debug backdoor in production sim).

## 12. Determinism contract

- All randomness (setup shuffle, pyramid release order, die faces, crazy choice by bots)
  flows from one seeded RNG stream (`RNG state` in `GAME_STATE_MODEL.md`).
- Same `(seed, action list)` → identical event log, byte-for-byte.
- Grey-die color choice is an *action input* (human) or RNG-derived (bot), always logged.

## 13. Ambiguity & risk register (must clear before V1 lock)

| # | Question | Default ruling (this spec) | Risk if wrong |
|---|---|---|---|
| 1 | Grey die: chooser's choice vs pre-colored faces? | Chooser's choice | Medium — affects crazy-camel strategy |
| 2 | Leg = 5 racing dice or all 6 incl. grey? | 5 racing dice end the leg | High — leg tempo + payout rate |
| 3 | Crazy camel start squares? | Both on 16 stacked | Medium — early-game threats |
| 4 | Tile move allowed? Adjacent ban? | Move own tile allowed; adjacent ban ON | Medium — tile strategy depth |
| 5 | Tile chains (landing on 2nd tile)? | Max 1 trigger per move | Low — rare |
| 6 | Leg-bet piles refill each leg? Values [5,3,2]? | Refill; [5,3,2] | High — economy |
| 7 | Pyramid ticket pays now vs leg end? | Leg end, 1 each | Medium — economy feel |
| 8 | Overall ladder [8,5,3,2], wrong −1? | Yes | High — endgame incentives |
| 9 | Leg scoring before overall? | Yes | Medium |
| 10 | Money floor 0 (no debt)? | Floor 0 | Low |
| 11 | Partnership exact model (6/7/8)? | §10 team-pool model | High — 6–8 playability |
| 12 | Starting-player rotation? | After-last-roller | Low |
| 13 | Below-space-1 clamp? | Clamp at 0 | Low — crash safety |

## 14. Acceptance criteria (rules layer)

- [ ] All §11 illegal actions rejected with typed errors, covered by tests.
- [ ] 10,000 seeded full games complete with zero invariant violations (§4 rank total order, money floor, dice counts).
- [ ] Leg + final scoring spot-checked against 20 hand-computed fixtures.
- [ ] Every `[VERIFY]` row has a rulebook citation or an explicit "house rule" sign-off.
