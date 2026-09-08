# UI / UX SPEC — DOM HUD over WebGL tabletop

> Principle: UI is separate from WebGL. All HUD is DOM (Thai-first, accessible,
> testable without renderer). WebGL canvas never contains critical text.

## 1. Language & tone

- Primary: Thai (all actions, phases, payouts, errors). English kept in parentheses
  only for community terms: leg, pyramid ticket, overall bet.
- Numbers: Arabic numerals + ฿-style coin icon (original icon, not copied art).
- Tone: party-host, short: "ตาคุณ — เลือก 1 อย่าง" not paragraphs.
- Tutorial: 60-second interactive overlay (roll → move tile → bet leg → bet overall),
  skippable, replayable from menu.

## 2. Screen layout (desktop 1440×900 baseline)

```
┌─────────────────────────────────────────────────┐
│ Top bar: logo(mark only) | leg # | phase | seed ││ menu, help, sound, speed, skip │
├──────────┬──────────────────────────┬───────────┤
│ Left:    │   WebGL canvas (table)   │ Right:    │
│ standings│                          │ my hand:  │
│ (rank    │   + center toast         │ money,    │
│  order + │   + turn banner          │ tickets,  │
│  money)  │                          │ leg bets, │
│          │                          │ overall?  │
│ Leg bets │                          │           │
│ piles    │                          │ Action bar│
│ (5×3)    │                          │ (4 buttons│
├──────────┴──────────────────────────┴───────────┤ + confirm) │
│ Bottom: event feed (Thai, last 5) + urgencies   │
└─────────────────────────────────────────────────┘
```

- Mobile/narrow: canvas top, action bar sticky bottom, standings collapsible.
- No critical info inside canvas: canvas shows pieces; all numbers/cards in DOM.

## 3. Always-visible contract (never hide behind animation)

1. Whose turn (banner + avatar ring + "ตาคุณ" highlight for local player).
2. Available actions (4 buttons; illegal ones disabled WITH Thai reason tooltip).
3. Selected action (pressed state + confirm row; tile placement arms space picker).
4. What happened (toast + feed: "P2 ทอยได้ น้ำเงิน 3 — ขึ้นนำ!").
5. Standings (rank order with stack-height tiebreak noted).
6. Betting opportunities (leg piles remaining, overall placed/not per player — camel hidden).
7. Money (all players + team totals in partnership mode).
8. Leg state (dice revealed 3/5 with colors, tickets held).
9. Phase (เทิร์น / ขยับอูฐ / คิดแต้มขา / จบขา / จบเกม).

## 4. Camera UX (poses; renderer implements, UI triggers cues)

| Rig | Pose | FOV | When |
|---|---|---|---|
| Tabletop (primary) | 3/4 high, full 16 spaces + trays | 40° | default, tile/bet actions |
| Action focus | low push toward moving unit | 35° | camel movement |
| Dice | close on pyramid mouth + tray | 30° | roll reveal |
| Scoring | top-down-ish over standings side | 45° | leg/final scoring |
| Finish | dolly along finish line | 35° | race end |
| Inspect (player) | free orbit (user-driven) | — | anytime; cues yield to it after ≤1.2s |

Controls: drag orbit, wheel zoom (clamped), R = reset to tabletop. No camera ever blocks the action bar.

## 5. Interaction details (Phase 5 as-built; 3D + DOM dual path)

- Roll: 1 click — DOM button OR 3D pyramid tap (immediate; grey resolves by
  rulebook color/exceptions, no chooser — Bible D1 supersedes the old line below).
- Tile: DOM button or 3D "🎯"/own-tile tap arms targeting → legal spaces get gold
  rings (sim-derived) → click space → ghost preview → side toggle (เชียร์/โห่) →
  ยืนยัน/ยกเลิก. Illegal spaces explain via hint; misses cancel.
- Leg bet: DOM pile button OR 3D pile tap (immediate, top card).
- Overall: DOM hand buttons OR 3D deck tap → pick camel on the PUBLIC board →
  category toggle → ยืนยัน/ยกเลิก. Colors never leak (counts only for others).
- Partnership (6+): DOM button OR 3D coin-placard tap (immediate if legal).
- Confirmation rules: immediate = reversible-cheap (roll/bet/pair); disruptive =
  preview+confirm (tile/overall). No undo/redo (deferred).
- Camera/input separation: drags orbit, taps interact (7px slop); camera never
  moves on gameplay taps and gameplay never fires on drags (browser-proven).
- Errors: Thai hint line + toast (e.g. "วางช่อง 1 ไม่ได้"); rejections never queued.
- Selection: scale-only highlight, survives re-renders (controller-owned), cleared
  on turn change for previews, kept for inspection selection.

## 6. Accessibility & i18n

- WCAG AA contrast; keyboard: Tab/Enter full flow, Space skip animation, M mute.
- Reduced motion respected (see `ANIMATION_SYSTEM.md` §5).
- Font: licensed Thai webfont (e.g. IBM Plex Sans Thai / Noto Sans Thai — OFL);
  never bundle the commercial product's fonts.
- All strings in `src/ui/th.json` (no hardcoded Thai in components) for review + future EN toggle.

## 7. Acceptance criteria (UI layer)

- [ ] New-player test: 3 first-time Thai players finish a race unaided.
- [ ] All 9 always-visible items present in DOM without opening menus (audit).
- [ ] Full game playable with renderer disabled (DOM fallback board).
- [ ] Keyboard-only full game completable. Reduced-motion passes.
- [ ] No WebGL-canvas-only text (screenshot audit).

## 8. Phase 7 as-built notes (UI polish + Thai + a11y)

- FAST = ×0.45 presentation-duration multiplier (planner estimates, tween/camera
  timings). NORMAL ≈ theatrical-but-concise (roll ≤ ~2s); skip = instant resolve
  to sim-determined poses. Speed never affects sim/RNG/events/scores/order.
- Thai typography: system Thai-capable stack (`Segoe UI`/Tahoma/Noto),
  line-height 1.75 (tone marks never clip), tabular numerals for money,
  `white-space: nowrap` on board chips, `lang="th"` on root. Feed/standings keep
  color IDENTIFIERS as text (ม่วง/ฟ้า/...) alongside swatches — never color-only.
- Hierarchy: banner highlight, legend emphasis, button hover/selected/disabled
  states, `:focus-visible` ring, feed row separators + 14px size. No new
  persistent clutter (present-bar/confirm-bar are contextual only).
- 3D identity backstop: stripe-count patterns per camel + crazy blankets;
  browser-audited (`camelParts` distinct across the 5 racing camels).
