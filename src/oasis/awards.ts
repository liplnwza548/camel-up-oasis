// End-of-game awards (V4-M4). Pure and deterministic: same log -> same titles.
import type { GameEvent, GameState } from '../sim/index.js';

export interface AwardRow {
  playerId: string;
  name: string;
  coins: number;
  title: string;
  line: string;
  badge: string;
  isWinner: boolean;
}

export interface AwardResult {
  rows: AwardRow[];
  winnerId: string | null;
  crazyRolls: number;
}

interface Metrics {
  five: number;
  boo: number;
  tickets: number;
  losses: number;
}

interface TitleDef {
  key: string;
  title: string;
  badge: string;
  metric: (m: Metrics) => number;
  line: (n: number) => string;
}

const TITLES: readonly TitleDef[] = [
  {
    key: 'five',
    title: 'นักตบใบ 5',
    badge: '🖐️',
    metric: (m) => m.five,
    line: (n) => (n > 0 ? `กวาดใบ 5 ไป ${n} ใบ` : 'ยังไม่เคยแตะใบ 5 เลยสักใบ'),
  },
  {
    key: 'tickets',
    title: 'นักทอยมือทอง',
    badge: '🎲',
    metric: (m) => m.tickets,
    line: (n) => (n > 0 ? `ทอยพีระมิดเก็บเหรียญไป ${n} ครั้ง` : 'ไม่กล้าทอยพีระมิดเลย'),
  },
  {
    key: 'boo',
    title: 'เจ้าพ่อแทงสวน',
    badge: '🐫',
    metric: (m) => m.boo,
    line: (n) => (n > 0 ? `วางไทล์โห่จนอูฐสะดุด ${n} ครั้ง` : 'ไม่เคยวางไทล์โห่เลย'),
  },
  {
    key: 'losses',
    title: 'สายมูแต่บ้ง',
    badge: '😭',
    metric: (m) => m.losses,
    line: (n) => (n > 0 ? `ทายพลาดติดลบ ${n} ครั้ง แต่ยังยิ้มได้` : 'ไม่เคยพลาดเลย'),
  },
];

function collectMetrics(state: GameState): Map<string, Metrics> {
  const out = new Map<string, Metrics>();
  for (const p of state.players) {
    out.set(p.id, { five: 0, boo: 0, tickets: 0, losses: 0 });
  }
  const bump = (id: string, key: keyof Metrics): void => {
    const m = out.get(id);
    if (m) m[key] += 1;
  };
  for (const e of state.log as GameEvent[]) {
    if (e.kind === 'LEG_BET_TAKEN' && e.value === 5) bump(e.playerId, 'five');
    else if (e.kind === 'PYRAMID_TICKET_TAKEN') bump(e.playerId, 'tickets');
    else if (e.kind === 'TILE_TRIGGERED' && e.side === 'BOO') bump(e.owner, 'boo');
    else if (e.kind === 'PAYOUT' && e.delta < 0) bump(e.playerId, 'losses');
  }
  return out;
}

function crazyRolls(state: GameState): number {
  let n = 0;
  for (const e of state.log as GameEvent[]) {
    if (e.kind === 'DIE_RELEASED' && e.greyColor !== undefined) n += 1;
  }
  return n;
}

/** Money first, then player id, so ties never depend on array shuffles. */
function byStanding(state: GameState): string[] {
  return state.players
    .slice()
    .sort((a, b) => (b.money - a.money) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((p) => p.id);
}

export function computeAwards(state: GameState): AwardResult {
  const metrics = collectMetrics(state);
  const crazy = crazyRolls(state);
  const money = new Map(state.players.map((p) => [p.id, p.money]));
  const name = new Map(state.players.map((p) => [p.id, p.name]));
  const order = byStanding(state);
  const winnerId = order[0] ?? null;
  const taken = new Set<string>();

  const rows: AwardRow[] = [];
  if (winnerId) {
    taken.add(winnerId);
    const coins = money.get(winnerId) ?? 0;
    rows.push({
      playerId: winnerId,
      name: name.get(winnerId) ?? 'ผู้เล่น',
      coins,
      title: 'เจ้าแห่งโอเอซิส',
      line: `กวาดไป ${coins} เหรียญ ปิดจ็อบแบบไม่ต้องลุ้น`,
      badge: '🏆',
      isWinner: true,
    });
  }

  const ZERO: Metrics = { five: 0, boo: 0, tickets: 0, losses: 0 };
  const metricOf = (def: TitleDef, id: string): number => def.metric(metrics.get(id) ?? ZERO);
  for (const def of TITLES) {
    const pool = order.filter((id) => !taken.has(id));
    if (pool.length === 0) break;
    const allZero = pool.every((id) => metricOf(def, id) === 0);
    if (allZero) continue;
    let best = pool[0];
    for (const id of pool) {
      if (metricOf(def, id) > metricOf(def, best)) best = id;
    }
    taken.add(best);
    const n = metricOf(def, best);
    rows.push({
      playerId: best,
      name: name.get(best) ?? 'ผู้เล่น',
      coins: money.get(best) ?? 0,
      title: def.title,
      line: def.line(n),
      badge: def.badge,
      isWinner: false,
    });
  }

  const FALLBACKS = [
    { title: 'เหยื่ออูฐบ้าแห่งชาติ', badge: '🌪️', line: () => (crazy > 0 ? `โดนอูฐบ้าวิ่งสวนไป ${crazy} รอบทั้งโต๊ะ` : 'รอลุ้นอูฐบ้าจนจบเกม') },
    { title: 'สายชิลล์ริมโอเอซิส', badge: '🌴', line: () => 'นั่งจิบชาดูเพื่อนปาดกันมันส์ๆ' },
    { title: 'ผู้ชมแถวหน้า', badge: '🍿', line: () => 'เน้นเชียร์ไม่เน้นปะทะ แต่ใจถึง' },
    { title: 'นักลุ้นเงียบๆ', badge: '👀', line: () => 'ซุ่มดูเชิงจนวินาทีสุดท้าย' },
  ] as const;
  let fbIdx = 0;
  for (const id of order) {
    if (taken.has(id)) continue;
    taken.add(id);
    const fb = FALLBACKS[fbIdx % FALLBACKS.length];
    fbIdx += 1;
    rows.push({
      playerId: id,
      name: name.get(id) ?? 'ผู้เล่น',
      coins: money.get(id) ?? 0,
      title: fb.title,
      line: fb.line(),
      badge: fb.badge,
      isWinner: false,
    });
  }

  return { rows, winnerId, crazyRolls: crazy };
}
