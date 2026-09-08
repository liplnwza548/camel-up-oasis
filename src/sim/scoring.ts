// Leg + final scoring, leg reset, race finish (B-060, B-070, B-080).
import {
  LEG_PILE_FULL, MONEY_FLOOR, PYRAMID_TICKETS_PER_LEG,
  SECOND_PLACE_LEG_PRIZE, PYRAMID_TICKET_PRIZE, overallPrize, WRONG_BET_PENALTY,
} from './config.js';
import { rankRacing } from './movement.js';
import type {
  BetCategory, GameEvent, GameState, PlayerState, RacingColor,
} from './types.js';
import { RACING_COLORS } from './types.js';

function settle(player: PlayerState, delta: number): void {
  player.money = Math.max(MONEY_FLOOR, player.money + delta);
}

function betReward(ranking: RacingColor[], camel: RacingColor, value: number): number {
  if (camel === ranking[0]) return value;
  if (camel === ranking[1]) return SECOND_PLACE_LEG_PRIZE;
  return -WRONG_BET_PENALTY;
}

/**
 * Full leg scoring (B-070). Settles own tickets, then partnership copies
 * (D11: auto-copy best positive partner-ticket reward). No reset here.
 */
export function scoreLeg(s: GameState, events: GameEvent[]): RacingColor[] {
  const ranking = rankRacing(s);
  events.push({ kind: 'LEG_ENDED', leg: s.leg, ranking: [...ranking] });

  // Snapshot partner tickets BEFORE clearing (copy phase needs them).
  const snap = new Map<string, { bets: { camel: RacingColor; value: number }[]; tickets: number }>();
  for (const p of s.players) {
    snap.set(p.id, {
      bets: p.legBets.map((b) => ({ camel: b.camel, value: b.value })),
      tickets: p.tickets,
    });
  }

  for (const p of s.players) {
    let delta = 0;
    const lines: string[] = [];
    const held = snap.get(p.id)!;
    for (const b of held.bets) {
      const r = betReward(ranking, b.camel, b.value);
      delta += r;
      lines.push(`leg-bet ${b.camel} ${r >= 0 ? '+' : ''}${r}`);
    }
    if (held.tickets > 0) {
      delta += held.tickets * PYRAMID_TICKET_PRIZE;
      lines.push(`pyramid x${held.tickets} +${held.tickets * PYRAMID_TICKET_PRIZE}`);
    }
    settle(p, delta);
    events.push({ kind: 'PAYOUT', playerId: p.id, delta, lines });
    p.legBets = [];
    p.tickets = 0;
  }

  for (const p of s.players) {
    if (!p.partnerId) continue;
    const held = snap.get(p.partnerId);
    if (!held) continue;
    let best = 0;
    let desc = '';
    for (const b of held.bets) {
      const r = betReward(ranking, b.camel, b.value);
      if (r > best) { best = r; desc = `copy ${b.camel} leg-bet`; }
    }
    if (held.tickets > 0 && PYRAMID_TICKET_PRIZE > best) {
      best = PYRAMID_TICKET_PRIZE;
      desc = 'copy pyramid ticket';
    }
    if (best > 0) {
      settle(p, best);
      events.push({
        kind: 'PARTNER_COPY', playerId: p.id, from: p.partnerId, amount: best, desc,
      });
      events.push({ kind: 'PAYOUT', playerId: p.id, delta: best, lines: [`partner ${desc} +${best}`] });
    }
  }
  return ranking;
}

/** Overall winner/loser deck scoring (B-080). */
export function scoreOverall(s: GameState, events: GameEvent[], category: BetCategory): void {
  const ranking = rankRacing(s);
  const target = category === 'WINNER' ? ranking[0]! : ranking[ranking.length - 1]!;
  const cards = s.players
    .flatMap((p) => p.overall.filter((b) => b.category === category)
      .map((b) => ({ playerId: p.id, camel: b.camel, seq: b.seq })))
    .sort((a, b) => a.seq - b.seq);
  events.push({
    kind: 'OVERALL_REVEALED', category,
    cards: cards.map((c) => ({ ...c })),
  });
  const deltas = new Map<string, { delta: number; lines: string[] }>();
  let correctRank = 0;
  for (const c of cards) {
    let d: number;
    let line: string;
    if (c.camel === target) {
      correctRank += 1;
      d = overallPrize(correctRank);
      line = `overall-${category} ${c.camel} correct #${correctRank} +${d}`;
    } else {
      d = -WRONG_BET_PENALTY;
      line = `overall-${category} ${c.camel} wrong -${WRONG_BET_PENALTY}`;
    }
    const e = deltas.get(c.playerId) ?? { delta: 0, lines: [] };
    e.delta += d;
    e.lines.push(line);
    deltas.set(c.playerId, e);
  }
  for (const p of s.players) {
    const e = deltas.get(p.id);
    if (!e) continue;
    settle(p, e.delta);
    events.push({ kind: 'PAYOUT', playerId: p.id, delta: e.delta, lines: e.lines });
  }
}

/** Leg cleanup + next-leg setup (B-070.7). */
export function doLegReset(s: GameState, events: GameEvent[]): void {
  for (const c of RACING_COLORS) s.legBetPiles[c] = [...LEG_PILE_FULL];
  s.pyramidTicketsLeft = PYRAMID_TICKETS_PER_LEG;
  for (const p of s.players) {
    p.tile.location = { kind: 'hand' };
    p.partnerId = null;
    p.partnerAvailable = s.playerCount >= 6;
  }
  s.pyramid = [
    ...RACING_COLORS.map((color) => ({ kind: 'RACE' as const, color })),
    { kind: 'GREY' as const },
  ];
  s.revealed = [];
  s.starterIdx = (s.lastRollerIdx + 1) % s.playerCount;
  s.activeIdx = s.starterIdx;
  s.leg += 1;
  events.push({ kind: 'LEG_RESET', leg: s.leg, starter: s.players[s.activeIdx]!.id });
  events.push({ kind: 'TURN_STARTED', playerId: s.players[s.activeIdx]!.id, leg: s.leg });
}

/** Race finish: tail leg scoring + overall + game over (B-080). */
export function finishRace(s: GameState, events: GameEvent[], byBackwardCross: boolean): void {
  const ranking = scoreLeg(s, events);
  s.ranking = [...ranking];
  s.byBackwardCross = byBackwardCross;
  s.raceOver = true;
  events.push({ kind: 'RACE_FINISHED', ranking: [...ranking], byBackwardCross });
  scoreOverall(s, events, 'WINNER');
  scoreOverall(s, events, 'LOSER');
  let best = -Infinity;
  for (const p of s.players) best = Math.max(best, p.money);
  s.winners = s.players.filter((p) => p.money === best).map((p) => p.id);
  s.finalMoney = {};
  for (const p of s.players) s.finalMoney[p.id] = p.money;
  s.phase = 'GAME_OVER';
  events.push({ kind: 'GAME_OVER', winners: [...s.winners], money: { ...s.finalMoney } });
}
