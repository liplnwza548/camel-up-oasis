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

## 5. Acceptance criteria (assets)

- [ ] `asset-check` passes on placeholder set (anchors + budgets).
- [ ] Swap test: rename placeholder dir away → finals load (or graceful procedural
      fallback if finals absent) with zero code edits.
- [ ] Degraded mode holds ≥30fps on baseline laptop during 5-stack move + dice.
- [ ] License audit: no proprietary bytes (hash scan) + font OFL proof in repo.
