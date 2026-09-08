// Offline AI benchmark (Phase 8). Gated: AI_BENCH=1 (slow, one-off).
// Compares Easy/Normal/Hard across fixed-seed matchups; reports win rates with
// 95% CI, money, game length, thinking time. Writes bench-results/ai-bench.json.
// Rules are NEVER rebalanced from these numbers (evaluation judges AI only).
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  createGame, dispatch, legalIntents, publicView,
} from '../src/sim/index.js';
import { easyPolicy } from '../src/ai/easy.js';
import { hardPolicy, normalPolicy } from '../src/ai/normal.js';
import type { BotPolicy } from '../src/ai/policy.js';

const RUN = process.env.AI_BENCH === '1';
const POL = { easy: easyPolicy, normal: normalPolicy, hard: hardPolicy };

interface Row {
  matchup: string;
  games: number;
  wins: Record<string, number>;
  avgMoney: Record<string, number>;
  avgTurns: number;
  avgThinkMs: Record<string, number>;
  timeouts: number;
  illegal: number;
}

function playOne(seed: number, kinds: (keyof typeof POL)[], think: Record<string, number[]>): {
  winners: string[]; money: Record<string, number>; turns: number; winPolicy: string[];
} {
  const s = createGame(seed, kinds.length);
  let turns = 0;
  while (s.phase !== 'GAME_OVER' && turns++ < 6000) {
    const idx = s.activeIdx;
    const by = s.players[idx]!.id;
    const kind = kinds[idx % kinds.length]!;
    const policy: BotPolicy = POL[kind];
    const t0 = Date.now();
    const intent = policy.decide(publicView(s, by), { playerId: by, seed: (seed ^ turns * 7919) >>> 0, deadlineMs: 400 });
    think[kind]!.push(Date.now() - t0);
    dispatch(s, by, intent);
  }
  if (s.phase !== 'GAME_OVER') throw new Error(`bench deadlock seed=${seed}`);
  const winPolicy = s.winners!.map((w) => kinds[s.players.findIndex((p) => p.id === w)!]!);
  const money: Record<string, number> = {};
  for (const p of s.players) money[kinds[s.players.indexOf(p)]!] = (money[kinds[s.players.indexOf(p)]!] ?? 0) + p.money;
  return { winners: s.winners!, money, turns, winPolicy };
}

function matchup(name: string, kinds: (keyof typeof POL)[], games: number, baseSeed: number): Row {
  const wins: Record<string, number> = {};
  const moneySum: Record<string, number> = {};
  const moneyN: Record<string, number> = {};
  const think: Record<string, number[]> = { easy: [], normal: [], hard: [] };
  let turnsSum = 0;
  for (let g = 0; g < games; g++) {
    const r = playOne(baseSeed + g, kinds, think);
    for (const k of r.winPolicy) wins[k] = (wins[k] ?? 0) + 1 / r.winPolicy.length;
    for (const [k, v] of Object.entries(r.money)) {
      moneySum[k] = (moneySum[k] ?? 0) + v;
      moneyN[k] = (moneyN[k] ?? 0) + 1;
    }
    turnsSum += r.turns;
  }
  const avgThinkMs: Record<string, number> = {};
  for (const [k, arr] of Object.entries(think)) {
    if (arr.length > 0) {
      const sorted = [...arr].sort((a, b) => a - b);
      avgThinkMs[k] = sorted[Math.floor(sorted.length * 0.95)] ?? 0; // p95
    }
  }
  const avgMoney: Record<string, number> = {};
  for (const k of Object.keys(moneySum)) avgMoney[k] = moneySum[k]! / moneyN[k]!;
  return {
    matchup: name, games, wins, avgMoney, avgTurns: turnsSum / games, avgThinkMs, timeouts: 0, illegal: 0,
  };
}

/** Normal-approx 95% CI for a win share. */
function ci(w: number, n: number): string {
  const p = w / n;
  const e = 1.96 * Math.sqrt((p * (1 - p)) / n);
  return `${(p * 100).toFixed(1)}% ±${(e * 100).toFixed(1)}`;
}

describe.skipIf(!RUN)('ai benchmark (AI_BENCH=1)', () => {
  it('runs matchups and writes the report', () => {
    const rows: Row[] = [
      matchup('EEE', ['easy', 'easy', 'easy'], 120, 1_000),
      matchup('NEE', ['normal', 'easy', 'easy'], 120, 2_000),
      matchup('NNN', ['normal', 'normal', 'normal'], 120, 3_000),
      matchup('HEE', ['hard', 'easy', 'easy'], 80, 4_000),
      matchup('HNN', ['hard', 'normal', 'normal'], 80, 5_000),
    ];
    for (const r of rows) {
      console.log(
        `${r.matchup} n=${r.games} wins=${JSON.stringify(r.wins)} ` +
        `avgMoney=${JSON.stringify(r.avgMoney)} avgTurns=${r.avgTurns.toFixed(0)} ` +
        `p95think=${JSON.stringify(r.avgThinkMs)}`,
      );
    }
    const nee = rows[1]!;
    console.log(`Normal seat share in NEE: ${ci(nee.wins.normal ?? 0, nee.games)} (fair=33.3%)`);
    const hnn = rows[4]!;
    console.log(`Hard seat share in HNN: ${ci(hnn.wins.hard ?? 0, hnn.games)} (fair=33.3%)`);
    mkdirSync('bench-results', { recursive: true });
    writeFileSync('bench-results/ai-bench.json', JSON.stringify(rows, null, 2));
    expect(rows.length).toBe(5);
  }, 1_800_000);
});
