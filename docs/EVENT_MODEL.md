# EVENT MODEL — authoritative game events (v1)

> Sim appends events on every committed dispatch. Renderer/UI project state+events.
> Overall-bet colors NEVER appear pre-reveal (multiplayer hiding, enforced here).
> TS `GameEvent` union must stay exhaustive with the animation switch (compile gate).

```ts
type GameEvent =
  | { kind: 'GAME_STARTED'; seed: number; order: string[]; starter: string }
  | { kind: 'TURN_STARTED'; playerId: string; leg: number }
  | { kind: 'DIE_RELEASED'; die: 'RED'|'YELLOW'|'GREEN'|'BLUE'|'PURPLE'|'GREY';
        pips: 1|2|3; greyColor?: 'WHITE'|'BLACK'; mover?: CamelColor }
  | { kind: 'PYRAMID_TICKET_TAKEN'; playerId: string; remaining: number }
  | { kind: 'CAMEL_MOVED'; mover: CamelColor; dir: +1|-1; from: number; to: number;
        carried: CamelColor[] }
  | { kind: 'STACK_LANDED'; space: number; stack: CamelColor[]; mode: 'TOP'|'UNDER' }
  | { kind: 'TILE_PLACED'; tile: string; pos: number; side: Side }
  | { kind: 'TILE_MOVED'; tile: string; from: number; to: number; side: Side }
  | { kind: 'TILE_TRIGGERED'; tile: string; owner: string; side: Side;
        delta: +1|-1; shifted: CamelColor[] }
  | { kind: 'LEG_BET_TAKEN'; playerId: string; camel: RacingColor; value: number }
  | { kind: 'OVERALL_PLACED'; playerId: string; category: 'WINNER'|'LOSER'; seq: number }
  | { kind: 'PARTNERSHIP_FORMED'; a: string; b: string }
  | { kind: 'LEG_ENDED'; leg: number; ranking: RacingColor[] }
  | { kind: 'PAYOUT'; playerId: string; delta: number; lines: string[] }
  | { kind: 'PARTNER_COPY'; playerId: string; from: string; amount: number; desc: string }
  | { kind: 'LEG_RESET'; leg: number; starter: string }
  | { kind: 'RACE_FINISHED'; ranking: RacingColor[]; byBackwardCross: boolean }
  | { kind: 'OVERALL_REVEALED'; category: 'WINNER'|'LOSER';
        cards: { playerId: string; camel: RacingColor; seq: number }[] }
  | { kind: 'GAME_OVER'; winners: string[]; money: Record<string, number> }
  | { kind: 'ACTION_REJECTED'; playerId: string; code: string };
```

Money moves are folded into `PAYOUT` lines (one event per player per scoring round;
coin animation fans out from lines). No separate coin events (keeps log compact;
`lines` carry reasons for feed/sound mapping).
