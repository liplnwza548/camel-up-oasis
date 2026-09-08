# MULTIPLAYER PLAN — possible later without sim redesign

> Guarantee: the sim never changes for netcode. Multiplayer is a transport over
> `(seed, action list, event log)` + snapshots. Design now, build after V1 local.

## 1. Model: authoritative host + event sync

- One host (a player's browser, or later a tiny relay server) owns the sim instance.
  Clients send `Intent(action)`; host validates via `dispatch`, broadcasts `GameEvent[]`
  + `stateHash` + `rngCursor`. Clients apply events to their local projection
  (renderer/UI identical to local play).
- Join/rejoin: host sends `snapshot = save(state)` + log tail; client `load()` +
  fast-forwards. Desync guard: `hash(state)` per turn (FNV over canonical JSON);
  mismatch → resnapshot (no trust in client math).
- Hidden info: overall-bet camel choices NEVER leave host until `RACE_FINISHED`
  reveal (events carry order only — already the sim contract in `GAME_STATE_MODEL.md`).
- Cheating surface: host-authoritative validation kills illegal-action cheats;
  RNG lives host-side only. No client-side rolls, ever.

## 2. Transport (phased)

- Phase A (V1): local hot-seat + bots (no network; but intents already flow through
  the same `Intent → dispatch → events` channel so net is a drop-in).
- Phase B: WebRTC P2P (host as peer, signaling via free tier relay) or WebSocket
  relay (single Node process, <200 lines: rooms, intents, snapshots). Recommendation:
  WebSocket relay first (simpler NAT story for Thai home networks), WebRTC optional later.
- Messages (JSON, versioned): `HELLO, SNAPSHOT, INTENT, EVENTS, HASH, RESYNC, BYE`.
  All idempotent; intents carry `(turnCount, playerId, action)` nonce.

## 3. Lobby & UX (Thai)

- Room code (4 Thai-friendly chars), seat pick, bot fill, partnership auto-teams,
  host migrates on disconnect (highest-seat client with full log takes over).
- Reconnect window: 5 min (snapshot kept). Spectators: read-only event stream.
- Latency handling: optimistic UI for selection, commit on host echo; animation
  queues absorb ≤500ms jitter (skip/speed controls already exist).

## 4. What we build NOW to stay ready (cheap)

1. `Intent` channel abstraction in UI (local dispatch goes through it already).
2. `save/load/hash` + overall-bet hiding in events (already specced — implement in sim Phase 0).
3. `rngCursor` in every broadcast payload (field exists even when local).
4. Bot = "remote player" interface proof (validates the sandbox boundary).

## 5. Explicit non-goals (V1)

Ranked ladder, anti-smurf, server-side accounts, replay marketplace. Replays are just
`(seed, actions)` files — shareable manually from day one.

## 6. Acceptance criteria (multiplayer readiness, pre-network)

- [ ] Two local "clients" (two UI instances, one host sim) play a full game via `Intent` channel only.
- [ ] Desync injection test: corrupted client resyncs from snapshot mid-leg.
- [ ] Overall-bet camel invisible in all pre-reveal traffic (packet/log audit).
- [ ] Reconnect test: client drops mid-scoring, rejoins, finishes game identically.
