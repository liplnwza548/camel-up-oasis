# INPUT MODEL — Intent → Validation → Simulation → Events

> HARD RULE: humans, bots, and future network clients all submit `Intent`.
> AI never bypasses validation. One dispatch at a time; sim commits atomically.

```ts
type Intent =
  | { type: 'ROLL' }
  | { type: 'PLACE_TILE'; position: number; side: 'CHEER' | 'BOO' }
  | { type: 'MOVE_TILE'; position: number; side: 'CHEER' | 'BOO' }
  | { type: 'TAKE_LEG_BET'; camel: RacingColor }
  | { type: 'PLACE_OVERALL'; category: 'WINNER' | 'LOSER'; camel: RacingColor }
  | { type: 'ENTER_PARTNERSHIP'; targetPlayerId: string };
```

## Validation (per intent; failure → `ACTION_REJECTED`, state untouched)
- Common: phase must be `PLAYER_TURN`, sender == active player.
- ROLL: pyramid tickets remain (>0) AND dice remain in pyramid.
- PLACE_TILE: own tile in hand AND target legal (2..16, no camel, no tile, not
  adjacent to any tile). MOVE_TILE: own tile on board AND target legal AND target
  != current (side may flip even if position same? No — same position = no-op →
  reject `NOOP`).
- TAKE_LEG_BET: pile for camel non-empty.
- PLACE_OVERALL: card `camel` still in hand (unspent). Crazy colors have no cards
  (rejected at type level + runtime).
- ENTER_PARTNERSHIP: 6+ players; self card available; target exists, != self, card
  available.

## Visibility (for future network/clients; enforced now in selectors)
- Public: board, dice tents, leg piles, tickets counts per player, money totals
  (exact sums hidden by table etiquette — sim exposes totals; UI may mask),
  overall bet COUNTS per pile (not colors), partnership pairs.
- Secret: overall bet colors until final reveal; finish-card hands.
- `publicView(state, playerId)` is the ONLY reader clients/bots get.
