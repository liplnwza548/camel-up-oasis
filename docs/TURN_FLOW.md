# TURN FLOW — strict state machine

> Companion: `RULES_SPEC.md` (what), `GAME_STATE_MODEL.md` (data), `ANIMATION_SYSTEM.md` (view).
> This doc is the transition truth: which phase → which action → which phase.

## 1. Phase diagram (normative)

```
SETUP
  │ (setup(seed, n) complete)
  ▼
PLAYER_TURN ──► ACTION_SELECTION (UI collects one of 4 actions; sim sees a single dispatch)
  │ dispatch(action)
  ▼
ACTION_RESOLUTION
  ├─ ROLL path ──► CAMEL_MOVEMENT ──► STACK_RESOLUTION ──► SPECTATOR_RESOLUTION ──► (leg/race check)
  ├─ TILE path  ──► (validate → place/move event) ───────────────────────────────► (turn end)
  ├─ LEG_BET ──► (validate → take card event) ──────────────────────────────────► (turn end)
  └─ OVERALL ──► (validate → secret bet event) ─────────────────────────────────► (turn end)
                                                        │
                              ┌─────────────────────────┼─────────────────────────┐
                              ▼                         ▼                         ▼
                        (raceFinished?)           (legEnd?)                   (continue)
                              │                         │                         │
                              ▼                         ▼                         ▼
                       FINAL_SCORING              LEG_SCORING              (next TURN_STARTED)
                              │                   (bets→tickets)
                              │                         │
                              │                         ▼
                              │                     LEG_RESET (refill, rotate starter)
                              │                         │
                              │                         ▼
                              │                   PLAYER_TURN (next leg / next player)
                              ▼
                          GAME_OVER
```

Sub-state note: `ACTION_SELECTION` is a UI/RPC concept (whose turn, what is legal).
The sim's authoritative phases are `PLAYER_TURN` (awaiting dispatch) and
`ACTION_RESOLUTION` + movement/scoring sub-phases (busy, reject new dispatches).
`CAMEL_MOVEMENT / STACK_RESOLUTION / SPECTATOR_RESOLUTION` are logged sub-steps of
one atomic roll resolution — they exist so animation can sequence, but the sim
commits them as one dispatch (no interleaving turns mid-movement).

## 2. Phase responsibilities

| Phase | Owner | Accepts dispatch? | Exit condition |
|---|---|---|---|
| SETUP | sim | no | board/players/pyramid initialized → `PLAYER_TURN` + `GAME_STARTED` + `TURN_STARTED` |
| PLAYER_TURN | sim waits; UI offers `legalActions` | yes (active player only) | valid action → `ACTION_RESOLUTION` |
| ACTION_SELECTION | UI only (not authoritative) | — | player picks → dispatch |
| ACTION_RESOLUTION | sim | no (busy) | branch by action type |
| CAMEL_MOVEMENT | sim | no | unit lifted, walked, landed; events appended |
| STACK_RESOLUTION | sim | no | destination re-stack committed |
| SPECTATOR_RESOLUTION | sim | no | ≤1 tile trigger resolved |
| LEG_SCORING | sim | no | leg bets + tickets paid, `LEG_ENDED`/`LEG_SCORED` appended |
| LEG_RESET | sim | no | pyramid refilled, piles restored, starter rotated → `PLAYER_TURN` |
| FINAL_SCORING | sim | no | leg tail scored → overall scored → `RACE_FINISHED` → `GAME_OVER` |
| GAME_OVER | terminal | no | — |

## 3. Turn lifecycle (happy paths)

**Roll turn:** `TURN_STARTED(P)` → dispatch `ROLL_DICE` (+`CHOOSE_CRAZY` if grey) →
`DIE_REVEALED` → `PYRAMID_TICKET_TAKEN` → `CAMEL_MOVED` → (`STACK_LANDED`) →
(`TILE_TRIGGERED` + `COIN_GAINED` + shift `CAMEL_MOVED`) → turn end check
(race/leg/continue) → next `TURN_STARTED` or scoring.

**Tile turn:** `TURN_STARTED(P)` → dispatch `PLACE_TILE`/`MOVE_TILE` →
`TILE_PLACED`/`TILE_MOVED` → next `TURN_STARTED` (tiles never trigger on placement).

**Leg-bet turn:** → `LEG_BET_TAKEN` → next turn.

**Overall turn:** → `OVERALL_BET_PLACED` (order only, camel hidden) → next turn.

Turn counter increments per dispatch; active player advances round-robin within a leg.
New leg starter = player after last roller (rotation, `RULES_SPEC.md` §2.7).

## 4. Leg / race detection points (exact)

After every roll resolution (post-spectator), in order:
1. Set `raceFinished = any racing camel position > TRACK_LENGTH`.
2. If `raceFinished` → `FINAL_SCORING` (skip `LEG_SCORING` as separate phase; final scoring *includes* the tail leg scoring first — `RULES_SPEC.md` §8.4).
3. Else if `revealedRace.length === 5` → `LEG_SCORING` → `LEG_RESET` → `PLAYER_TURN`.
4. Else → next `PLAYER_TURN` (same leg, next player).

Non-roll actions never trigger leg/race checks.

## 5. Concurrency & timing rules

- One dispatch at a time. While in any `*_RESOLUTION`/`*_SCORING`/`*_RESET` phase,
  further dispatches are rejected (`ACTION_REJECTED{code:'BUSY'}`).
- Animation confirmation (see `ANIMATION_SYSTEM.md`) gates the *presentation* of the
  next `TURN_STARTED`, never the sim commit: sim commits instantly; renderer plays
  the event queue, then signals "ready for input". Fast-clicking during animation
  queues UI-side, dispatches only when renderer is ready — sim never sees overlap.
- Grey-die pending state blocks turn advance: the same dispatch bundle must include
  the crazy choice (atomic), so there is no observable "waiting for color" sim phase.

## 6. Edge cases in flow

- Last racing die also finishes the race → `FINAL_SCORING` (not leg scoring standalone).
- Tile relocation onto the space a camel will later land on is legal (fires on landing).
- Overall bets placed on the final turn before race end still count (order preserved).
- Partnerships don't change flow; only money pooling + multiple tiles/overall bets per team.
- Save/load allowed only at `PLAYER_TURN` boundaries (mid-resolution snapshots rejected).

## 7. Acceptance criteria (flow layer)

- [ ] State-machine test: every phase reachable, every illegal transition rejected.
- [ ] Flow fuzz: 10k games never stall (every `PLAYER_TURN` has ≥1 legal action; every game reaches `GAME_OVER`).
- [ ] Replay test: event log re-applied from `SETUP` reproduces identical phase path.
- [ ] UI contract test: `legalActions` non-empty exactly when phase == `PLAYER_TURN`.
