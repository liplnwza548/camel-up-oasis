// Card/ticket trays: leg-bet piles, pyramid-ticket stack, overall winner/loser
// decks. Counts/heights from sim; camel colors of secret decks NEVER shown.
import * as THREE from 'three';
import type { GameState, RacingColor } from '../sim/index.js';
import { RACING_COLORS } from '../sim/index.js';
import { CAMEL_COLORS, mat } from './materials.js';
import {
  OVERALL_LOSE_ANCHOR, OVERALL_WIN_ANCHOR, PYRAMID_TICKET_ANCHOR, legPileAnchor,
} from './layout.js';

export interface TicketsRefs {
  group: THREE.Group;
  sync: (s: GameState) => void;
}

function cardSlab(color: string, w = 0.5, d = 0.7): THREE.Mesh {
  // Dynamic cards share one geometry (dyn.clear() must not leak GPU memory).
  const geo = w === 0.5 && d === 0.7
    ? sharedCardGeo()
    : new THREE.BoxGeometry(w, 0.05, d);
  const m = new THREE.Mesh(geo, mat(color));
  m.castShadow = true;
  return m;
}

let _cardGeo: THREE.BoxGeometry | null = null;
function sharedCardGeo(): THREE.BoxGeometry {
  _cardGeo ??= new THREE.BoxGeometry(0.5, 0.05, 0.7);
  return _cardGeo;
}

export function buildTickets(): TicketsRefs {
  const group = new THREE.Group();
  const dyn = new THREE.Group();
  group.add(dyn);

  // static tray bases
  RACING_COLORS.forEach((c, i) => {
    const a = legPileAnchor(i);
    const base = cardSlab('#3e2723', 0.7, 0.9);
    base.position.set(a.x, 0.03, a.z);
    group.add(base);
  });
  const decks: { anchor: { x: number; y: number; z: number }; color: string; category: 'WINNER' | 'LOSER' }[] = [
    { anchor: OVERALL_WIN_ANCHOR, color: '#1b4f72', category: 'WINNER' },
    { anchor: OVERALL_LOSE_ANCHOR, color: '#641e16', category: 'LOSER' },
    { anchor: PYRAMID_TICKET_ANCHOR, color: '#7d6608', category: 'WINNER' },
  ];
  for (const deck of decks.slice(0, 2)) {
    const base = cardSlab('#3e2723', 0.9, 1.1);
    base.position.set(deck.anchor.x, 0.03, deck.anchor.z);
    base.userData = { kind: 'overall', category: deck.category, entity: true };
    group.add(base);
    const label = cardSlab(deck.color, 0.7, 0.9);
    label.position.set(deck.anchor.x, 0.07, deck.anchor.z);
    label.userData = { kind: 'overall', category: deck.category, entity: true };
    group.add(label);
  }
  {
    // pyramid-ticket tray base (no gameplay pick; informational only)
    const base = cardSlab('#3e2723', 0.9, 1.1);
    base.position.set(PYRAMID_TICKET_ANCHOR.x, 0.03, PYRAMID_TICKET_ANCHOR.z);
    group.add(base);
    const label = cardSlab('#7d6608', 0.7, 0.9);
    label.position.set(PYRAMID_TICKET_ANCHOR.x, 0.07, PYRAMID_TICKET_ANCHOR.z);
    group.add(label);
  }

  const sync = (s: GameState): void => {
    dyn.clear();
    RACING_COLORS.forEach((c: RacingColor, i) => {
      const a = legPileAnchor(i);
      s.legBetPiles[c].forEach((_v, k) => {
        const m = cardSlab(CAMEL_COLORS[c]!);
        m.position.set(a.x, 0.1 + k * 0.055, a.z);
        m.userData = { kind: 'legpile', camel: c, entity: true };
        dyn.add(m);
      });
    });
    // pyramid tickets: one slab per remaining ticket
    for (let k = 0; k < s.pyramidTicketsLeft; k++) {
      const m = cardSlab('#f4d03f');
      m.position.set(PYRAMID_TICKET_ANCHOR.x, 0.12 + k * 0.055, PYRAMID_TICKET_ANCHOR.z);
      m.userData = { kind: 'pyramid-tickets', entity: true };
      dyn.add(m);
    }
    // overall decks: height = count, colors hidden (secret)
    const win = s.players.reduce((n, p) => n + p.overall.filter((b) => b.category === 'WINNER').length, 0);
    const lose = s.players.reduce((n, p) => n + p.overall.filter((b) => b.category === 'LOSER').length, 0);
    for (let k = 0; k < win; k++) {
      const m = cardSlab('#2e86c1');
      m.position.set(OVERALL_WIN_ANCHOR.x, 0.12 + k * 0.055, OVERALL_WIN_ANCHOR.z);
      dyn.add(m);
    }
    for (let k = 0; k < lose; k++) {
      const m = cardSlab('#922b21');
      m.position.set(OVERALL_LOSE_ANCHOR.x, 0.12 + k * 0.055, OVERALL_LOSE_ANCHOR.z);
      dyn.add(m);
    }
  };
  return { group, sync };
}
