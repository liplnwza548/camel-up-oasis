# VISIBILITY MODEL — canonical player visibility boundary (Phase 9)

> The single contract for who sees what. Privacy is STRUCTURAL (masked
> projections + ownership-gated rendering), never CSS hiding. Probed by
> `tests/visibility.test.ts` (unit) and `tests/browser/phase9.spec.ts` (DOM).

## 1. Information classes

| Class | Contents | Examples |
|---|---|---|
| PUBLIC | Board, money totals, leg bets (face-up), tiles (side+pos), ticket counts, dice tents, piles, pairs, event log | stacks, `PAYOUT` lines |
| OWN-PRIVATE (viewer only) | Finish-card hand, own overall colors | `#hand`, `#my-overall` |
| HIDDEN (others) | Others' hands (`handCount` shown), others' overall colors pre-reveal (`overallCount` shown) | never in DOM pre-reveal |
| UNPLAYABLE-KNOWLEDGE | Dice still in the pyramid (even the roller doesn't know) | no UI surface at all |
| AI-PRIVATE | Policy scores, traces, rollout states, bot seeds | JS memory + DEV debug only |
| RENDERER-PRIVATE | Meshes, tweens, camera, FX, presentation queue | never gameplay input |

End-of-game reveal: placed overall decks flip face-up (`OVERALL_REVEALED`,
public then). Unplayed hand cards stay hidden forever (rulebook-correct).

## 2. Canonical projection: `playerView(state, viewerId)`

`src/sim/selectors.ts` — deep clone with others' `hand`→`[]` (+`handCount`)
and pre-reveal `overall`→`[]` (+`overallCount`). `publicView` is the identical
projection under the AI-contract name (bots observe EXACTLY this; rollout
clones are masked BEFORE simulation so search cannot leak transitively).

## 3. Render rule (UI)

- Turn screen renders EXCLUSIVELY from `playerView(active)` — own secrets read
  identically, others' secrets do not exist in the object. Verified by review +
  the full-game MutationObserver audit (a planted overall color may appear ONLY
  under its owner's banner; `others-overall` never names colors).
- Handoff screen contains NO hand/actions/controls for anyone — only the public
  result feed. Confirm swaps screens synchronously (no paint between states, so
  no flash of the next player's secrets can occur).
- Ownership markers (also a11y): `#screen-turn[data-active-player]`,
  `#hand[data-owner]`, `#my-overall[data-owner]`, banner `role="status"`,
  feed `aria-live="polite"`, focus follows ownership changes only.
- DEV debug renders the MASKED view (never full state), even in dev.
- Game-over screen shows winners/table/ranking (public by then).

## 4. Handoff state machine (explicit)

TURN_END → HANDOFF (secrets unmounted, device-pass prompt) → CONFIRM →
TURN (fresh controls bound to the new owner) → ... AI seats auto-pass through
a thinking variant that renders no hand and no confirm button. Stale controls
cannot act: intents bind to the CURRENT active player and the sim rejects
`NOT_YOUR_TURN`; turn changes re-render (replacing all controls) and invalidate
interaction previews via turn keys. Abandon/rematch replace the session (setup
screen holds zero player state).

## 5. Ownership boundary

- Exactly one owner per turn: banner + `data-active-player` + focused heading.
- Only the owner's legal intents are actionable (sim-derived buttons).
- 3D picks lock during handoff/game-over/presentation (`canInteract`).
- Trace/debug/AI hooks (`__ai`, `__table`, `__camel.save`) are TEST-ONLY
  surfaces: read-only projections or pipeline entries, never player UI, never
  secreting anything the DOM doesn't already show to its owner. (The full-game
  observer audits the DOM, not JS memory — JS memory is outside the threat
  model for a local hot-seat game; documented here explicitly.)

## 6. Test coverage map (spec §5 A–J)

A/B: `visibility.test.ts` structural absence both directions.
C: hidden-identity swap leaves another view byte-identical.
D: planted-secret full-game DOM audit (`phase9` D+J).
E: AI-trace full-DOM observer (present in memory, absent in DOM).
F: handoff hides hand/actions every turn (loop asserts).
G: stale-owner dispatch rejected, core untouched (unit) + handoff has no
   actions (browser).
H: ownership markers match banner across switches (loop asserts).
I: abandon empties DOM + seats; rematch deals fresh full hands/empty bets.
J: MutationObserver suites (D+J planted secret, E trace scan).
