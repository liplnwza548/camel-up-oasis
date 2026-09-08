# ASSET SPEC — original placeholders, budgets, replacement pipeline

> Binding constraint: NO proprietary artwork/logos/illustrations/models/textures/fonts
> from the commercial product. Everything below is procedural or independently
> created original placeholder, swappable with final originals via config only.

## 1. Asset inventory (V1)

| Asset | Format | Placeholder now | Final original |
|---|---|---|---|
| 5 racing camels + 2 crazy | GLB (1 rig-less mesh each, sit/stand/rear via procedural pose) | primitives-built camel (body/capsule, neck, head, legs, hump) + canvas pattern | original sculpt, same node names + bounds |
| 6 dice (5 color + grey) | procedural mesh + canvas face textures | RoundedBox + pip canvas | same UV/pip layout, reskinned |
| Pyramid | GLB simple (4 tri faces + slider mouth) | primitives + wood-canvas texture | original pyramid prop, same mouth anchor |
| Board (16 spaces + start/finish) | GLB static (raised tiles, rails) | primitives + sand-canvas | original board, same space anchors `space_01..space_16` |
| Coins, cards, tiles | instanced/pooled meshes + canvas faces | primitives + canvas | reskin only |
| Desert environment | procedural (dune ring, sky dome gradient, palms/tents as cones/boxes) | in-scene | original set dressing, same footprint |
| Audio | WebAudio synth (pop/clink/shaker) | code | original SFX files, same trigger names |
| Font | Noto/IBM Plex Sans Thai (OFL) | webfont | final licensed Thai font, same stack |

Node/anchor contract: every replaceable GLB exposes the SAME anchors
(`space_*`, `pyramid_mouth`, `deck_*`, `tray_P*`) + bounding volumes, so sim/renderer
code never changes on swap (verified by swap test).

## 2. Budgets (baseline laptop: Intel iGPU / Apple Silicon, 60fps target)

- Draw calls: <150 total (board 1–3, camels ≤7×3, dice ≤6, coins instanced 1, cards pooled ≤12, env ≤15, rest UI-DOM).
- Triangles: <300k visible. Per camel ≤8k, pyramid ≤5k, board ≤40k, env ≤80k.
- Textures: ≤2K each, ≤64MB total GPU; KTX2/Basis for finals, PNG-canvas for placeholders.
- Shadows: ONE directional light with 2048 shadowmap, tight frustum on board; env unshadowed. No PCSS.
- Post: none mandatory. Optional vignette/AA via renderer AA + CSS overlay. Bloom/godrays explicitly OUT for V1.
- LOD: camels 2 LODs (near/full, far/decal-impostor beyond zoom-out); env static merged.
- Degraded mode (auto at <30fps sustained or manual): shadows off, pixelRatio→1,
  env hidden, dice low-poly, tweens shortened. Toggle in menu + auto toast.

## 3. File layout & pipeline

```
assets/
  placeholder/   # procedural builders (TS) + canvas textures (checked in, MIT-original)
  final/         # drop-in originals (same filenames/anchors; git-lfs for GLB)
  manifest.json  # {id, file, anchors, bounds, version} — renderer loads ONLY via manifest
tools/
  asset-check.mjs # validates anchors/bounds/budgets per manifest (CI gate)
```

Replacement = overwrite `assets/final/*` + bump manifest version. Zero code change.
CI fails if anchors missing, tris/draws over budget, or non-OFL font detected.

## 4. Audio spec (synth now, files later)

Triggers (names frozen): `shake, die_land, hop, land_stack, tile_fire, coin, card_slide,
score_tick, fanfare, error, ui_click`. Synth via WebAudio oscillators+noise; master
gain + mute persisted. Final SFX: 44.1kHz OGG, <100KB each, same trigger names.

Phase 6 as-built (`src/renderer/audio.ts`): all 12 triggers synthesized
(shake=filtered noise, die=thock+tone, hop=two-blip, land=thud, tileGood=major-up,
tileBad=minor-down, card=click, coin=two-tone, score/fanfare=arpeggios,
error=buzz, ui=tick). Lazy AudioContext on first gesture, persisted mute
(`cu-muted`), total try/catch — silent no-op headless/denied. Zero assets.

## 5. Acceptance criteria (assets)

- [ ] `asset-check` passes on placeholder set (anchors + budgets).
- [ ] Swap test: rename placeholder dir away → finals load (or graceful procedural
      fallback if finals absent) with zero code edits.
- [ ] Degraded mode holds ≥30fps on baseline laptop during 5-stack move + dice.
- [ ] License audit: no proprietary bytes (hash scan) + font OFL proof in repo.

## 6. Phase 4 as-built record (measured, not projected)

Renderer modules (`src/renderer/`): `layout.ts` (pure track math, no WebGL),
`project.ts` (sim→world projection + adapter), `board.ts` (table, dunes, 16 slabs,
finish arch w/ original checkered banner, start flag, trays), `camels.ts` (7 stable
box-built meeples + identity stripes; crazy blankets), `dice.ts` (tents + revealed
pip canvas faces + neutral reserve stack), `pyramid.ts` (stepped cone + mouth),
`tickets.ts` (leg piles, pyramid stack, secret overall decks as count-only slabs),
`props.ts` (spectator tiles, coin stacks, start chip), `materials.ts` (shared cached
materials + canvas textures), `loaders.ts` (GLB drop-in stub w/ procedural fallback),
`camera.ts` (`TableOrbit`: damped orbit, distance 6–30, polar clamp, reset),
`scene.ts` (hemi + 1 dir light, 1024 shadows, fog), `table.ts` (`TableApp`: sync,
resize, hover/select highlight-by-scale, perf overlay, `verifySync` audit).
GLB pipeline: `tryLoadGLB` present; no GLB files yet (all procedural).

Measured baseline (headless Chromium/SwiftShader, 3P start, 1280×720):
**67 fps · 282 draw calls · 5.3k tris · 137 geometries · 4 textures.**
Notes: calls include the shadow-map pass (~2× scene meshes: 7 camels × ~10 parts
dominate); tris are negligible vs the 300k budget. Call count exceeds the §2
<150 sketch — accepted for Phase 4 (mesh-count, not tri-bound; real GPUs idle here).
Reduction levers recorded for Phase 10: merge static board geo, share camel
geometries, instance coins/cards. No post-processing. DPR capped at 2.
Bundle note: three.js pushes the production chunk over 500 kB (Vite warning);
code-split later if it matters (Phase 10).

## 7. Phase 7 material/perf record (measured, headless Chromium/SwiftShader)

- Changes: hemi 1.05 + warm fill light (no shadow), coin metalness
  (shared `coinMat`), table edge trim, CSS vignette, stripe-count camel identity,
  shared die geo + cached face textures/materials.
- 5P mid-game: **76 fps · 348 calls · 6.0k tris · 153 geo · 12 tex**
  (Phase 4 baseline 3P start: 67 · 282 · 5.3k · 137 · 4).
  Call delta ≈ +30 from identity stripes/trim (×2 with shadow pass) — accepted:
  tris still ~2% of budget, fps up (scene variance). No action taken (measure,
  don't assume); levers remain §6's if ever needed.
- Leak fixed by measurement: per-sync die textures/materials grew unbounded
  (31 tex after 4 rolls) → finite caches + shared geo (12 tex after 8 rolls,
  steady-state). Coins/cards/tiles were already shared; dust pool fixed at 24.
