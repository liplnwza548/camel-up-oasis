# ANIMATION STATE MACHINE — presentation only, never authoritative

> Presentation State ≠ Authoritative Game State. The sim commits instantly; this
> machine only paces the SHOWING of committed events. Skip ⇒ jump to end poses.

```
IDLE ──enqueue(events)──► ACTION_PRESENTATION ──expand──► EVENT_SEQUENCE
  ▲                           (banner + camera cue)        (per-event beats,
  │                                                         §2 ANIMATION_SYSTEM.md)
  │                          ┌──skip/timeout──┐                │
  └──── RESTORE_PLAYER ─◄── COMPLETE ◄────────┘◄──────────────┘
      (input unlock,        (end poses == sim state,
       camera returns)       verify by assert)
```

## Rules (binding)
1. No transition reads/writes sim state except `endPose(state)` snapshots.
2. `COMPLETE` asserts visual poses == authoritative poses (dev-mode invariant;
   mismatch = renderer bug, never "fix" by touching sim).
3. Save/load serializes sim only; loading forces `IDLE` + instant end poses.
4. Camera cues yield to user orbit after ≤1.2s; control always returns.
5. Dice "physics" (if ever added) is cosmetic: result fixed before tumble starts.
6. Reduced-motion: EVENT_SEQUENCE collapses to crossfade (same end poses).

## Phase 5 — UI events vs GAME events (binding)
- `GameEvent[]` (sim) and UI-only effects (hover, rings, ghost, selection,
  hints, `CameraCue`) are separate streams. The interaction layer MUST NOT invent
  game events: every state change arrives via `dispatch()` first, visuals follow.
- Permitted minimal feedback (Phase 5): hover lift, selection scale, button
  feedback, ghost preview, confirm bar. Full movement/stacking/dice/scoring
  ceremony stays Phase 6+.
- `InteractionController` state (armed/preview/selection) is presentation-only:
  never serialized, cleared on turn change, re-validated after dispatches.
