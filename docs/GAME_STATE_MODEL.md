# GAME STATE MODEL — pure simulation types & invariants

> Principle: sim owns truth. Zero imports from Three.js/DOM. Everything serializable
> (plain JSON). All gameplay mutations happen via `dispatch(action)` → `GameEvent[]`.
> Renderer/UI are read-only projections of state + events.

## 1. Module layout (proposed)

```
src/sim/
  types.ts      # all state types (this doc)
  config.ts     # tunable constants (TRACK_LENGTH, payouts, gates)
  rng.ts        # seeded RNG (mulberry32 + helpers)
  setup.ts      # setup(seed, playerCount) -> GameState
  actions.ts    # action validation + dispatch (the ONLY mutator)
  movement.ts   # camel/stack/spectator resolution (pure)
  scoring.ts    # leg + final scoring (pure)
  events.ts     # GameEvent union + log append
  selectors.ts  # rank, legalActions, standings (pure reads)
  serialize.ts  # save/load/versioning
  index.ts      # public API surface
```

Rule: `movement.ts` / `scoring.ts` never touch RNG except through passed-in values;
only `actions.ts` (roll release) and `setup.ts` consume the RNG stream.

## 2. Core types (TypeScript sketch — normative)

```ts
type RacingColor = 'BLUE' | 'YELLOW' | 'ORANGE' | 'GREEN' | 'PURPLE';
type CrazyColor = 'BLACK' | 'WHITE';
type CamelColor = RacingColor | CrazyColor;
type TileSide = 'OASIS' | 'MIRAGE';           // +1 | -1
type Phase =
  | 'SETUP' | 'PLAYER_TURN' | 'ACTION_SELECTION'
  | 'ACTION_RESOLUTION' | 'CAMEL_MOVEMENT' | 'STACK_RESOLUTION'
  | 'SPECTATOR_RESOLUTION' | 'LEG_SCORING' | 'LEG_RESET'
  | 'FINAL_SCORING' | 'GAME_OVER';

interface RNGState { seed: number; cursor: number; }  // mulberry32 counter

interface CamelState {
  color: CamelColor;
  position: number;        // 0..16 on track, >16 finished (17+ keeps overrun distance for order stability)
  stackIndex: number;      // 0 = bottom of its space-stack; derived, but stored for O(1) reads
  isCrazy: boolean;
  finished: boolean;       // position > TRACK_LENGTH
}

interface TrackSpace { position: number; stack: CamelColor[]; tileId: string | null; }
// stack bottom->top. Invariant: every camel appears in exactly one space stack.

interface DieState {
  color: RacingColor | 'GREY';
  face: 1 | 2 | 3 | null;  // null = unrolled / in pyramid
  revealed: boolean;
  crazyChoice?: CrazyColor; // set when GREY resolves
}

interface PyramidState {
  remaining: DieState[];   // unrolled dice currently inside (length shrinks per roll)
  revealedRace: DieState[];// racing dice revealed this leg (length 0..5)
  revealedGrey: DieState[];// grey dice revealed this leg (0..1)
}

interface TicketState {
  legBetCards: { camel: RacingColor; value: 5 | 3 | 2; pileOrder: number }[];
  pyramidTickets: number;  // count (each worth ROLL_REWARD at leg scoring)
  overallWinner: { camel: RacingColor; order: number } | null; // order = global placement seq
  overallLoser: { camel: RacingColor; order: number } | null;
}

interface PlayerState {
  id: string;              // 'P0'..'P7'
  name: string;            // Thai display name
  money: number;           // >= MONEY_FLOOR
  tileId: string;          // owned spectator tile
  tickets: TicketState;
  teamId: string | null;   // null when no partnerships
}

interface SpectatorTileState {
  id: string;              // `tile-P0`...
  ownerId: string;
  side: TileSide;
  location: { kind: 'hand' } | { kind: 'board'; position: number };
}

interface PartnershipState {
  enabled: boolean;
  teams: { id: string; playerIds: string[]; money: number }[];
  // when enabled, team.money is authoritative; player.money mirrors for display.
}

interface ScoringState {
  legNumber: number;       // 1-based
  raceFinished: boolean;
  finishingOrder: RacingColor[] | null; // set at FINAL_SCORING (best->worst)
  legBetPiles: Record<RacingColor, (5 | 3 | 2)[]>; // remaining top-last; reset each leg
  overallWinnerBets: { playerId: string; camel: RacingColor; order: number }[];
  overallLoserBets: { playerId: string; camel: RacingColor; order: number }[];
}

interface GameState {
  version: 1;
  seed: number;
  rng: RNGState;
  phase: Phase;
  turn: { activePlayerIndex: number; startingPlayerIndex: number; turnCount: number };
  players: PlayerState[];
  camels: Record<CamelColor, CamelState>;
  spaces: TrackSpace[];    // index by position 0..TRACK_LENGTH (+ overflow list for >16)
  overflow: CamelColor[][];// finished units in arrival order (rarely >1 unit)
  tiles: SpectatorTileState[];
  pyramid: PyramidState;
  scoring: ScoringState;
  log: GameEvent[];        // append-only, deterministic
}
```

`TrackPosition` = integer (`0..16`, `>16` finished). Space 1 placement ban enforced in validation, not in the type.

## 3. Actions (inputs) — discriminated union

```ts
type Action =
  | { type: 'ROLL_DICE' }                                            // A
  | { type: 'PLACE_TILE'; position: number; side: TileSide }          // B (hand->board)
  | { type: 'MOVE_TILE'; position: number; side: TileSide }           // B (board->board)
  | { type: 'TAKE_LEG_BET'; camel: RacingColor }                     // C
  | { type: 'PLACE_OVERALL_WINNER'; camel: RacingColor }              // D
  | { type: 'PLACE_OVERALL_LOSER'; camel: RacingColor }               // D
  | { type: 'CHOOSE_CRAZY'; camel: CrazyColor };                      // sub-input resolving a GREY roll
```

`CHOOSE_CRAZY` is required inline with grey rolls: UI collects it before dispatch
(`ROLL_DICE` with pending grey → resolver asks → single atomic event pair).
Bots supply it from policy+RNG. It is part of the deterministic action list.

## 4. Events (outputs) — the animation/UI contract

```ts
type GameEvent =
  | { kind: 'GAME_STARTED'; seed: number; playerOrder: string[] }
  | { kind: 'TURN_STARTED'; playerId: string; legNumber: number }
  | { kind: 'DIE_REVEALED'; color: DieState['color']; face: 1|2|3; crazyChoice?: CrazyColor }
  | { kind: 'PYRAMID_TICKET_TAKEN'; playerId: string }
  | { kind: 'CAMEL_MOVED'; color: CamelColor; from: number; to: number; carried: CamelColor[] }
  | { kind: 'STACK_LANDED'; space: number; stack: CamelColor[] }
  | { kind: 'TILE_PLACED'; tileId: string; position: number; side: TileSide }
  | { kind: 'TILE_MOVED'; tileId: string; from: number; to: number; side: TileSide }
  | { kind: 'TILE_TRIGGERED'; tileId: string; ownerId: string; side: TileSide; shifted: CamelColor[]; delta: +1|-1 }
  | { kind: 'COIN_GAINED'; playerId: string; amount: number; reason: string }
  | { kind: 'COIN_LOST'; playerId: string; amount: number; reason: string }
  | { kind: 'LEG_BET_TAKEN'; playerId: string; camel: RacingColor; value: number }
  | { kind: 'OVERALL_BET_PLACED'; playerId: string; category: 'WINNER'|'LOSER'; order: number } // camel hidden until reveal!
  | { kind: 'LEG_ENDED'; legNumber: number; ranking: RacingColor[] }
  | { kind: 'LEG_SCORED'; playerId: string; delta: number; breakdown: string }
  | { kind: 'LEG_RESET'; legNumber: number; startingPlayerId: string }
  | { kind: 'RACE_FINISHED'; winner: RacingColor; ranking: RacingColor[] }
  | { kind: 'OVERALL_SCORED'; playerId: string; delta: number; category: 'WINNER'|'LOSER' }
  | { kind: 'GAME_OVER'; winners: string[]; money: Record<string, number> }
  | { kind: 'ACTION_REJECTED'; playerId: string; action: Action; code: string };
```

Notes:
- Overall bet *camel choice* is NOT in the public event until final reveal
  (multiplayer hiding); the sim stores it, the event carries order only. Headless
  tests use a separate `reveal` selector.
- Every state-changing dispatch appends ≥1 event. No silent mutations.

## 5. Selectors (pure reads; UI/renderer may only use these + state)

- `rankRacingCamels(state): RacingColor[]` — position desc, stackIndex desc.
- `legalActions(state, playerId): Action[]` — exact list for the active player in `PLAYER_TURN`.
- `standings(state)` — rank + money + tickets + bets (public parts).
- `isLegEnd(state)`, `isRaceEnd(state)`, `activePlayer(state)`.

## 6. Invariants (checked in debug + harness after every dispatch)

1. Camel uniqueness: each of the 7 camels appears in exactly one space/overflow stack.
2. Stack coherence: `camel.stackIndex` matches index in its space array; positions match space keys.
3. Dice conservation: `remaining + revealedRace + revealedGrey` == full set (6) during a leg; `revealedRace ≤ 5`.
4. Money floor: all balances ≥ `MONEY_FLOOR` (0); team pool == sum of member display when partnerships on.
5. Bet integrity: ≤1 overall winner + ≤1 overall loser per player; leg-bet cards reference live piles.
6. Tile integrity: each tile in exactly one location; board tiles on legal spaces (2..16, ≤1 per space, adjacency ban when enabled); tile count on board ≤ player count.
7. Phase legality: rolls only in `PLAYER_TURN` with racing dice remaining; scoring phases contain no turn actions.
8. Rank total order: `rankRacingCamels` returns all 5, no duplicates.
9. Log monotonicity: event indices strictly increasing; state hash after replay == live hash.
10. Determinism: re-running `(seed, actions)` reproduces identical log + final state.

## 7. Illegal-state protections

- `dispatch` validates `(phase, turn, action)` BEFORE mutating; violations return
  `ACTION_REJECTED` event + typed `SimError(code)` — state untouched.
- All numeric writes clamped/checked (`position`, `money`); assertion failures throw
  in dev/test, degrade to `ACTION_REJECTED` + log in production builds (never half-mutate).
- `CHOOSE_CRAZY` without a pending grey roll is rejected. Pending grey blocks all other actions until resolved.
- Serialization version check: `load()` rejects `version !== 1` with migration error (no silent misread).

## 8. RNG contract

- Algorithm: `mulberry32(seed)` with explicit `cursor` counter stored in state
  (serializable; no `Math.random` anywhere in sim).
- Streams (single counter, call order fixed): setup shuffle → setup rolls →
  per-roll: `releaseDie()` (uniform over remaining) → `dieFace()` (1–3 uniform) →
  bot crazy-choice (if applicable).
- API: `nextInt(rng, min, max)`, `shuffle(rng, arr)`, `pickRemaining(rng, dice)`.
- Test hook: `forkRng(state)` for Monte-Carlo bot rollouts without touching live cursor.

## 9. Serialization

- `save(state): string` = canonical JSON (sorted keys) + `{version, seed, rng, ...}`.
- `load(json): GameState` validates version + all invariants; used by save/resume,
  hot-seat handoff, future netcode snapshots, and regression fixtures.
- Event-sourced replay: `replay(seed, actions): {state, log}` must equal live `save()`.

## 10. Acceptance criteria (state layer)

- [ ] `dispatch` is the sole mutator (lint: no exported setters elsewhere).
- [ ] 100% of §6 invariants enforced in `assertInvariants(state)` and run per dispatch in tests.
- [ ] Fuzz test: 10k random-legal-action games, zero invariant failures.
- [ ] Save/load round-trip byte-stable across 1k games.
- [ ] No `three`, `dom`, `Math.random`, `Date.now` imports inside `src/sim` (CI grep gate).
