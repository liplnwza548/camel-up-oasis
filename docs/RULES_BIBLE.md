# RULES BIBLE — canonical gameplay truth (v1.0)

> STATUS: `[VERIFY] = 0`. Every rule below is `[OFFICIAL]` (2nd Ed rulebook) or
> `[ENG-n]` (logged digital adaptation). Supersedes `RULES_SPEC.md` §2–§10 on any
> conflict (see `DECISION_LOG.md` R1–R16). Sim, tests, and UI must cite Bible IDs
> (`B-xxx`). No Three.js / DOM / animation in this document.

## B-001 Components & constants [OFFICIAL]
- Racing camels (5): RED, YELLOW, GREEN, BLUE, PURPLE. Move clockwise (+).
- Crazy camels (2): BLACK, WHITE. Move counterclockwise (−). Never ranked, never bet on.
- Track spaces 1..16. Position 0/negative = behind start (legal, ranks last).
  Position >16 = finished.
- Dice: 5 racing (faces 1–3), 1 grey (faces 1–3 in WHITE + 1–3 in BLACK).
- Pyramid tickets: 5. Leg-bet tickets: per color [5,3,2,2] top-first.
- Finish cards: 5 per player (one per racing color). Partnership cards (6+ games).
- Spectator tile: 1 per player, cheering (+1) / booing (−1).
- `START_MONEY=3`, `MONEY_FLOOR=0`, `TRACK_LENGTH=16`, players 3–8.

## B-010 Setup (seeded order) [OFFICIAL + ENG-1]
1. Seat players (RNG shuffle). `ENG-1`: initial starter = RNG pick (table rule
   "youngest" is unobservable digitally).
2. Roll 5 racing dice (RNG, fixed color order); place each camel on space 1/2/3;
   same-space stacks shuffled (RNG).
3. Roll grey twice (RNG); place BLACK on 16/15/14 for 1/2/3 (first roll), then WHITE
   (second roll); same space → second on top. (Color assignment symmetric — D3.)
4. Load pyramid with all 6 dice. Leg piles full [5,3,2,2]. 5 pyramid tickets stacked.
   Hands: 5 finish cards each. Tiles in hand (no side until placed).
   Partnership cards "available" (6+ only).

## B-020 Turn actions (exactly one of 4; 5th in 6+ games) [OFFICIAL]
- **B-021 Roll:** take 1 pyramid ticket (must remain; else illegal), release 1 random
  remaining die (uniform), resolve movement fully. Grey → B-040.
- **B-022 Tile:** place (hand→board) or move (board→board) own tile: empty space,
  2..16 (never 1), not adjacent to another tile; choose side. Illegal if no legal
  space exists.
- **B-023 Leg bet:** take top card of any non-empty racing pile. Unlimited per leg,
  repeats of one color allowed.
- **B-024 Overall:** spend 1 finish card from hand onto winner OR loser pile
  (face-down, order recorded, unchangeable). Hand-limited (≤5 lifetime).
- **B-025 Partnership (6+ only):** both self and target cards "available"; swap to
  "partnership" (forced); pair lasts until leg scoring. [OFFICIAL]

## B-030 Movement & stacking [OFFICIAL]
- Unit = camel + all camels above it. Move N spaces in unit direction.
- Destination occupied → cheer-style landing ON TOP (whole unit, order kept).
- Rank: position desc, then stack height desc (top wins). Crazy camels skipped.
- Finished units (>16) keep order; race ends after resolution (B-060).

## B-040 Grey die resolution (deterministic, no input) [OFFICIAL]
Face `{pips, color}`. Mover =
1. top crazy of a directly-stacked crazy-on-crazy pair (no racing between), else
2. the only crazy with racing riders (if exactly one), else
3. WHITE if face white, BLACK if face black.
Move it pips spaces counterclockwise, carrying riders.

## B-050 Spectator tiles [OFFICIAL]
- Trigger: unit ENDS die movement on tile space (passing ignored; chains impossible
  by adjacency ban).
- Effect order: owner +1 EP (bank) → unit shifts 1 (cheer = unit-forward, boo = unit-backward)
  → cheer landing on unit = ON TOP; boo landing on unit = UNDERNEATH.
- Racing forward = clockwise; crazy forward = counterclockwise (mirrored).
- Tile stays; may fire again later this leg. All tiles return to hand at leg reset.

## B-060 Leg end & race end [OFFICIAL]
- Leg ends after the 5th roll of the leg resolves (tickets exhausted), unless the
  race ends first.
- Race ends after full resolution (move + stack + tile) if any unit sits >16
  (clockwise crossing) or <1 (counterclockwise crossing).
- Backward-carried racing camels rank least (natural order, no special case needed).

## B-070 Leg scoring (order fixed) [OFFICIAL]
1. Rank racing camels (crazy ignored).
2. Starter marker → left of last roller.
3. Leg bets: 1st-place color → face value; 2nd → +1 each; 3rd–5th → −1 each.
4. Pyramid tickets → +1 each.
5. Partnerships: each partnered player auto-copies best positive partner-ticket
   reward (>0 else decline), logged. (Dominant strategy — D11.)
6. Net settle per player: `money = max(0, money + delta)`.
7. Cleanup: leg piles refilled [5,3,2,2]; pyramid tickets restacked (5);
   tiles to owners; partnership cards to "available"; 5 revealed dice → pyramid
   (6th never left). Discard played leg tickets/cards.

## B-080 Final scoring [OFFICIAL]
1. Run B-070 tail leg scoring first.
2. Winner = top of lead stack (or furthest racing if backward ending). Loser =
   bottom of least stack (crazies ignored; ≤0 camels naturally least).
3. Winner deck (first-placed on top after flip): correct cards pay 8/5/3/2/1…
   by correct-order; wrong cards −1 each. Same for loser deck.
4. Net settle with floor 0. Richest wins; ties shared.

## B-090 Illegal actions (reject, state untouched) [OFFICIAL-derived]
Roll with no tickets; roll with empty pyramid; leg-bet empty pile; overall with no
matching card in hand (incl. spent color, incl. crazy); tile place/move with no
legal space; tile on 1/adjacent/occupied; partnership when unavailable (self/target,
<6 players, already paired); any action out of turn or wrong phase.

## B-100 Determinism [ENG-2]
One seeded stream; consumption order fixed (see `DETERMINISM_BOUNDARY.md`).
Same `(seed, intent list)` → identical event log. Grey needs no input (B-040).
Setup "choices" (stack orders, crazy assignment) are RNG-drawn, logged.
