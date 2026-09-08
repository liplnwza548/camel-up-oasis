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

## 5. Interaction details

- Roll: 1 click (if grey → inline chooser appears: ดำ/ขาว; atomic with roll).
- Tile: click tile action → legal spaces glow on board (raycast → DOM highlight list too for a11y) → click space → side toggle (โอเอซิส/ภาพลวงตา) → confirm.
- Leg bet: click pile → confirm. Overall: click winner/loser row → camel picker (secret) → confirm (face-down animation).
- Confirm pattern: every action has select → confirm (misclick-safe for party play).
- Errors: Thai toast + shake on button (e.g. "วางตรงนี้ไม่ได้ — ช่อง 1 ห้ามวาง").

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
