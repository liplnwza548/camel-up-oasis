# ANIMATION SYSTEM — event-driven view layer

> Law: animation NEVER changes authoritative rules. Sim commits instantly;
> renderer plays the `GameEvent[]` queue as sequences, then signals ready.
> No gameplay reads from meshes. No `Math.random` in sim-driven motion
> (visual-only jitter uses a separate non-authoritative PRNG).

## 1. Pipeline

```
dispatch(action) → sim commits → GameEvent[] appended
  → AnimationDirector.enqueue(events)
    → per-event Sequence (tween/keyframe/sound/camera cue)
      → play in order (skippable, see §5)
        → onQueueEmpty: signal 'ready-for-input' → UI enables next turn
```

- `AnimationDirector` owns: queue, clock, active tweens, camera cues, sound triggers.
- `GameState` is read-only input (start/end poses). Interpolations derive from
  `(from, to, carried, stack)` event data — never by querying "who should win".
- State confirmation = renderer acknowledges queue drain; sim needs nothing back
  (fire-and-forget with backpressure on input only).

## 2. Sequence catalog (event → beats → timing budget)

| Game event(s) | Sequence beats | Budget |
|---|---|---|
| `DIE_REVEALED` + shake | camera→dice cam; pyramid shake (0.4s); die pops + tumbles (0.9s); face settle + label | ≤1.5s |
| `CAMEL_MOVED` (plain) | action cam; camel hop per space (0.18s/space); dust puff; land squash | 0.5–1.2s |
| `CAMEL_MOVED` (carrying stack) | whole unit lifts as one rigid group; waddle; lands together; height stagger | ≤1.6s |
| `STACK_LANDED` (jump on top) | incoming unit arcs; resident stack squashes; newcomer settles on top | ≤0.9s |
| `TILE_TRIGGERED` | tile flashes side color; coin flies tile→owner tray; unit slides ±1 | ≤1.2s |
| `TILE_PLACED/MOVED` | card flies hand→space; flip if side changed; snap + shadow | ≤0.8s |
| `LEG_BET_TAKEN` / `OVERALL_BET_PLACED` | card slides deck→player / →pyramid slot (face-down for overall) | ≤0.7s |
| `COIN_GAINED/LOST` | coin arc bank↔tray; counter ticks; sound | ≤0.8s (batched in scoring) |
| `LEG_ENDED/LEG_SCORED` | scoring cam; rank-ordered payouts cascade; tickets dissolve | ≤3.0s total |
| `RACE_FINISHED` | finish cam slow push-in; winner rear-up; coin fountain; banner (DOM) | ≤3.5s |

Total worst-case turn: roll path ≤ ~4s; non-roll ≤ ~1s. Scoring phases ≤ ~4s.
All budgets validated in vertical slice on iGPU hardware.

## 3. Implementation notes (Three.js)

- One `AnimationMixer`-free approach for board pieces: procedural tween system
  (`clock, easeInOutCubic/outBack`) driving `position/quaternion/scale` — predictable,
  serializable-friendly, no GLB-embedded animation dependency in V1.
- Grouping: each space-stack = `THREE.Group`; moving unit re-parented to a
  `carryGroup` for the move, then re-parented to destination group (visual only).
- Dice: low-poly d6 with rounded shader; face pips via canvas texture per color.
  Tumble = scripted ballistic + spin decay (NOT Rapier by default; Rapier only if
  playtest demands real tumbling — gated, see §6).
- Coins/cards/tiles: instanced meshes (coins) + pooled card meshes; no per-frame allocation.
- Sounds: WebAudio synth pops/clinks (no licensed SFX in repo); mute + volume in HUD.

## 4. Camera direction (cues, not control)

- Director emits camera cues; `CameraRig` blends (damped lerp, 0.8–1.2s):
  tabletop (default) → dice (roll) → action (move) → scoring → finish.
  User orbit (OrbitControls, damped, clamped polar/zoom) always available;
  cues never lock input >1.2s and never hide HUD-critical state.
- Full camera spec (poses, FOV, transitions) lives in `UI_UX_SPEC.md` §4.

## 5. Skip, speed, accessibility

- "Skip" button + keyboard (Space) drains queue instantly to end poses (state already committed — safe).
- Speed toggle: 1x / 2x (timing scale). Reduced-motion mode: crossfade poses, no shake/bounce (WCAG-friendly).
- Color-blind-safe camel accents (shape + pattern, not hue alone) — asset requirement.

## 6. Rapier policy (optional, gated)

- Default: NO physics engine. Scripted tweens only.
- Rapier allowed ONLY if vertical-slice playtest shows dice/stack feel is unconvincing AND
  perf budget holds. Scope if enabled: dice tumble + coin scatter (visual clones, not
  authoritative bodies; sim poses are still the landing truth — bodies are killed/blended
  to event poses on settle).
- Decision gate at end of Phase 1 (see `ROADMAP.md`).

## 7. Failure handling

- Missing GLB/texture → procedural fallback mesh (never blank, never crash).
- Dropped frames → director uses wall-clock deltas; sequences shorten (not queue up).
- WebGL unavailable → DOM fallback board (grid + emoji/Thai labels) so the sim game
  remains fully playable (accessibility + test fallback).

## 8. Acceptance criteria (animation layer)

- [ ] Every `GameEvent` kind has a sequence (or explicit no-op) — compile-time exhaustiveness check.
- [ ] Skip drains any queue to correct end poses (property test vs sim state).
- [ ] Worst-case turn ≤4s at 1x on baseline laptop; scoring ≤4s.
- [ ] Renderer imports nothing from sim mutators (only types + selectors + events).
- [ ] No authoritative reads from scene graph (grep gate: no `scene.getObject` in scoring/decisions).

## 9. Phase 6 as-built record (measured)

Modules: `tween.ts` (pooled engine), `present.ts` (pure planner: events+targets →
beats; camera priority finish > dice/move > none), `presenter.ts` (IDLE →
PRESENTATION → SEQUENCE → COMPLETE → IDLE; `finish()` skip; NORMAL/FAST 0.45×;
reduced-motion collapse), `audio.ts` (12 synth triggers, lazy ctx, persisted
mute), `fx.ts` (24-sprite pooled dust). Executor: audio/fx/pulse fire-and-forget;
moves block (220ms/space, 400–1100 clamp, arc hop, shortest-path yaw); camera
flies out once per plan max and restores the exact saved pose; new intent
collapses the live sequence instantly (never queues — proven by the Phase 3
golden suite passing unchanged).

Mapping to the §2 catalog (compact patterns, not 12 cinematics): dice =
shake+die+pyramid pulse + dice shot; moves (plain/stack/crazy/shift) = hop arc +
dust + action shot; tile ±1 = tileGood/tileBad + chained shift beat (UNDER
insertion shown by target poses); bets/partnership/tiles = card blip, no camera;
payouts = coin/score; leg end = score; finish = finish shot + deterministic sine
shake + fanfare + dust. Worst NORMAL roll ≈ 2s; FAST ≈ 0.9s; skip = instant.

Budgets held (§2): roll path ≤ ~2s < 4s. Red-motion: durations → 5ms, no shake,
no camera moves, same end poses. Audio degrades silently (headless/denied).
Perf: tweens bounded per plan; FX pool-capped (peak telemetered); hover 0
raycasts/frame idle; measured suite deltas in IMPLEMENTATION_STATUS.

## 10. Phase 7 polish record (all presentation-side; sim untouched)

- Motion: anticipation dip + travel arc + per-level phased waddle + landing
  squash + deterministic footstep ticks (≥2 spaces); UNDER-insertions rise from
  below into exact sim slots (`under` lookahead on STACK_LANDED mode).
- Dice: scripted tumble (spawn at pyramid mouth, 2-turn deterministic spin, drop
  + pop onto the sim-determined tent/face); pyramid wobble acknowledgement.
- Scoring ceremony (no camera): owner coin-stack bounce + coin clink; finish =
  gold dust at winner pose + fanfare + sine shake.
- Camera: tighter dice/action/finish framing; exact restore (drift <0.05).
- Audio: added `step`; mute persisted; never blocks.
- Materials/lights: hemi 1.05 + warm fill, coin metalness, table trim beams,
  CSS vignette (zero GPU). Dice texture/material caches + shared geos fixed a
  real per-turn GPU leak found by measurement (31 → 12 textures after 8 rolls).
- Accessibility: stripe-COUNT identity per camel (1–5 racing, blanket shape for
  crazy) + text names everywhere in DOM; focus-visible outlines; Thai-safe
  line-height; tabular numerals.
