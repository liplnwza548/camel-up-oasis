# DECISION LOG — rules disputes → resolutions

> Strongest source: official Camel Up 2nd Edition rulebook (Lookout Spiele,
> `CamelUp_PZE30070_Rules_EN_WEB_240305.pdf`, mirrored at rulespal.com).
> Tag `[OFFICIAL]` = rulebook-verbatim. `[ENG]` = engineering decision where the
> book is silent or the table cannot supply input (digital adaptation).
> Wayfinder `RULES_SPEC.md` §13 items R1–R13 each close here. Bible: `RULES_BIBLE.md`.

## R1 — Grey die: chooser's choice vs die-face color
- Baseline default: roller's choice. **OVERTURNED.**
- Official: grey die shows 1,2,3 in white AND 1,2,3 in black. White pips → move
  WHITE; black pips → move BLACK. Two exceptions: (a) exactly one crazy camel has
  racing riders → move it regardless of color; (b) crazy directly atop crazy with no
  racing between → move the top one.
- Proof of no conflict: (b) implies the bottom crazy's direct riders are {top crazy},
  so under a direct-rider reading (a) agrees with (b); under a transitive reading (a)
  is off and (b) decides. All configurations agree → evaluate (b), then (a), then color.
- Sim impact: NO `CHOOSE_CRAZY` input. Grey resolution is deterministic from board +
  die face. `DieFace = { pips: 1|2|3, color: 'WHITE'|'BLACK' }`.
- Decision: **D1 — die-face color + exceptions (b)→(a)→color.** [OFFICIAL]

## R2 — Leg end: 5 racing dice vs 5 of 6 dice
- Baseline default: leg ends when all 5 racing dice revealed. **REFINED.**
- Official: "A leg ends when 5 of the 6 dice have been revealed (so one die remains
  in the pyramid)." Mechanism: exactly 5 pyramid tickets exist; each roll consumes
  one ("When a player takes the last pyramid ticket... he first reveals a die...
  Then... leg scoring"). The unrevealed 6th die stays in the pyramid; cleanup returns
  the 5 revealed dice, so every leg starts with 6.
- Sim model (equivalent distribution): each leg loads 6 dice; at most 5 `ROLL`
  intents (ticket-gated); leg ends after the 5th roll resolves. No carry-over state
  needed (leftover identity is unobservable next leg).
- Decision: **D2 — ticket-gated 5 reveals; leftover stays; reload 6 each leg.** [OFFICIAL + ENG reload equivalence]

## R3 — Crazy camel start squares
- Baseline default: both stacked on 16. **OVERTURNED.**
- Official: roll grey per crazy camel: 1→16, 2→15, 3→14; "take either" camel for the
  first roll, then the other; same-space → stack. Setup order: racing camels first,
  then crazies (so a crazy can start atop racing camels on 14–16? No — racing camels
  start on 1–3 only. No interaction).
- "Take either" choice is unobservable (colors symmetric, both riderless) → sim
  assigns first roll→BLACK, second→WHITE deterministically.
- Decision: **D3 — grey rolls map 1/2/3→16/15/14; fixed color assignment.** [OFFICIAL + ENG assignment]

## R4 — Spectator tiles: move, adjacency, persistence, placement range
- Baseline: move allowed, adjacency ban, persists all game, spaces 2–16. **PARTLY OVERTURNED.**
- Official: "If your spectator tile is already on the game board, you may use this
  action to move it" → move allowed CONFIRMED. "Not adjacent to another tile" →
  ban CONFIRMED. "Never onto space 1" CONFIRMED (no upper bound → 2..16 CONFIRMED).
  BUT: "the tile still remains on its space (at least until the end of the leg...)"
  + cleanup "returning any spectator tiles from the race track to their owners" →
  tiles return to hand at EVERY leg reset, and can fire multiple times within a leg.
- Decision: **D4 — move allowed; adjacency ban; spaces 2..16; persists within leg;
  multi-trigger allowed; all tiles return to hand at leg reset.** [OFFICIAL]

## R5 — Tile chains + shift stacking + crazy direction
- Baseline: max 1 trigger, cheering on top. **CONFIRMED + EXTENDED.**
- Official: adjacency ban makes chains structurally impossible (shift ±1 can never
  reach another tile). Cheering shift: land on top as usual. Booing shift: "it is
  placed UNDERNEATH that unit" (new!). Crazy camels: "influenced in the same way,
  just in the opposite direction" → effect relative to unit orientation
  (cheering = 1 forward, booing = 1 backward; crazy forward = counterclockwise).
  Alternative absolute-direction reading rejected (contradicts "opposite direction").
- Decision: **D5 — no chains (structural); cheer=top, boo=underneath; crazy mirrored
  by orientation.** [OFFICIAL + ENG rejection note]

## R6 — Leg-bet piles: values + refill
- Baseline default: [5,3,2] refilled. **VALUES OVERTURNED.**
- Official: 4 tickets per color stacked 2,2,3,5 bottom→top → top-first **[5,3,2,2]**.
  Cleanup restores "in the usual order (2>2>3>5)" → full refill each leg CONFIRMED.
  Takes unlimited ("no limit... several of the same color") CONFIRMED.
- Decision: **D6 — piles [5,3,2,2], full refill per leg, unlimited takes.** [OFFICIAL]

## R7 — Pyramid ticket economy
- Baseline: 5 supply, leg-end 1 EP each, gates rolls. **CONFIRMED.**
- Official: 5 tickets; "you will receive 1 EP for each pyramid ticket"; last-ticket
  roll ends leg. Roll intent with no tickets left is illegal.
- Decision: **D7 — confirmed, plus ticket-gating is THE leg clock (see D2).** [OFFICIAL]

## R8 — Overall ladder
- Baseline default: [8,5,3,2], wrong −1. **EXTENDED.**
- Official: first correct 8, second 5, third 3, fourth 2, **all others 1**; each wrong
  card −1. Applies identically to loser deck.
- Decision: **D8 — ladder [8,5,3,2,1…], wrong −1 per card.** [OFFICIAL]

## R9 — Leg scoring before overall scoring
- Baseline: leg first. **CONFIRMED.** ("carry out one more leg scoring round. Next,
  the end of game scoring round...") Decision **D9**. [OFFICIAL]

## R10 — Money floor
- Baseline: floor 0. **CONFIRMED.** ("No player can drop below 0 EP... spared".)
  Settlement is net ("adding up his total"): `money = max(0, money + delta)` per
  scoring round (leg and overall separately).
- Decision: **D10 — net settlement, floor 0.** [OFFICIAL]

## R11 — Partnerships (6–8 players)
- Baseline default: team money pools. **OVERTURNED — rewrite.**
- Official: 5th action "Enter into a betting partnership" (6+ players only): swap
  partnership cards with another AVAILABLE player (forced accept); partners for the
  remainder of THIS leg only; at leg scoring each partner MAY copy ONE ticket reward
  (betting or pyramid) from the partner's tickets on top of own; may decline
  (partner only holds negatives); cards return after scoring.
- Copying max-positive is strictly dominant (no cost) → sim auto-copies best reward
  >0, declines otherwise, logs `PARTNER_COPY`. No extra input needed (deterministic).
- Decision: **D11 — leg-long pairs + auto-copy best positive ticket reward; 5th action;
  6+ players only.** [OFFICIAL + ENG auto-copy]

## R12 — Starting-player rotation
- Baseline: left of (after) last roller; initial youngest. **CONFIRMED.**
- "Marker to the player to the left of the player who just took the last pyramid
  ticket." Digital tables have no youngest → initial starter via seeded RNG.
- Decision: **D12 — rotate to left of last roller; initial starter RNG.** [OFFICIAL + ENG]

## R13 — Movement below space 1
- Baseline default: clamp at 0. **OVERTURNED.**
- Official: backward line-crossings exist — race ends "even if a crazy camel crosses
  the finish line in a counterclockwise direction"; racing camels carried across
  "count as the least advanced camels" (a special rule only needed if below-start
  states exist). Model: linear positions, unbounded below; race ends when any unit
  sits >16 OR <1 after full resolution; rank by position desc (≤0 naturally last).
- Decision: **D13 — no clamp; <1 allowed; backward crossing ends race.** [OFFICIAL]

## R14 (new) — Overall-bet multiplicity
- Baseline assumed one winner + one loser bet per player. **OVERTURNED.**
- Official: "as long as you have finish cards in hand, you may always choose as your
  action to place 1 of them onto either betting space." Each player holds 5 finish
  cards (one per racing color); each overall action spends 1 card on either pile;
  max 5 overall bets/player/game. Crazy camels have no cards (unbettable, structural).
- Decision: **D14 — hand of 5 color cards; 1 card per overall action; either pile.** [OFFICIAL]

## R15 (new) — Winner/loser stack tiebreak + backward-ending winner
- Official: lead-stack winner = TOP camel; least-stack loser = BOTTOM camel; crazy
  camels ignored for all ranking; if race ends by backward crossing, winner = furthest
  racing camel (no camel "crossed" clockwise).
- Decision: **D15 — top-wins / bottom-loses; furthest-racing fallback.** [OFFICIAL]

## R16 (new) — Racing colors + player count (cosmetic/boundary)
- Rulebook examples name red, yellow, green, blue, purple racing camels.
  Sim IDs: `RED YELLOW GREEN BLUE PURPLE` (display mapping is asset config).
  Box supports 3–8 (8 tiles/cards); sim enforces 3–8.
- Decision: **D16.** [OFFICIAL-examples + ENG-sim-IDs]

## Open/conflict register
- NONE. All 13 baseline items + 3 discovered items resolved. `[VERIFY] = 0`.
- Rejected readings recorded above (D1 chooser, D5 absolute-direction, R11 team-pool).
