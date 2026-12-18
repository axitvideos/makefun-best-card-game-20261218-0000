// Duel rules: suit advantage, the five combos, and lane-by-lane clash maths.
// Everything here is pure, so the AI and the UI preview share one truth.

import { SUITS } from './cards.js';

export const INK_PER_ROUND = 7;
export const HAND_SIZE = 5;
export const MAX_ROUNDS = 9;
export const EMPTY_LANE_DAMAGE = 3;

// +2 when your suit beats theirs, +1 for a Star against anything, else 0.
export function advantageBonus(card, foeCard) {
  if (!card || !foeCard) return 0;
  if (card.suit === 'star') return 1;
  return SUITS[card.suit].beats === foeCard.suit ? 2 : 0;
}

// The combos a set of placed cards (one per lane, nulls allowed) forges.
// Returns the list found and the per-lane power bonus each card earns.
export function findCombos(placed) {
  const cards = placed.filter(Boolean);
  const bonus = placed.map(() => 0);
  const found = [];
  if (cards.length < 2) return { found, bonus };

  const suits = cards.map((c) => c.suit);
  const stars = suits.filter((s) => s === 'star').length;
  const plain = suits.filter((s) => s !== 'star');
  const counts = {};
  for (const s of plain) counts[s] = (counts[s] || 0) + 1;
  const biggest = Math.max(0, ...Object.values(counts));

  const award = (label, amount, lanes) => {
    found.push({ label, amount });
    for (const lane of lanes) bonus[lane] += amount;
  };
  const lanesOf = (pred) => placed.map((c, i) => (c && pred(c) ? i : -1)).filter((i) => i >= 0);

  if (cards.length === 3 && biggest >= 1 && biggest + stars >= 3) {
    award('TRIAD +3', 3, lanesOf(() => true));
  } else if (biggest >= 2) {
    const suit = Object.keys(counts).find((s) => counts[s] === biggest);
    award('PAIR +2', 2, lanesOf((c) => c.suit === suit || c.suit === 'star'));
  }

  const distinct = new Set(plain).size + Math.min(stars, 3 - new Set(plain).size);
  if (cards.length === 3 && distinct >= 3 && biggest <= 1) {
    award('RAINBOW +2', 2, lanesOf(() => true));
  }

  const values = cards.map((c) => c.value).sort((a, b) => a - b);
  if (cards.length === 3 && values[1] === values[0] + 1 && values[2] === values[1] + 1) {
    award('RUN +3', 3, lanesOf(() => true));
  }

  if (cards.length === 3 && values.reduce((a, b) => a + b, 0) >= 20) {
    award('HIGH COURT +1', 1, lanesOf(() => true));
  }
  return { found, bonus };
}

// Effective power of one lane card against its opposite number.
export function lanePower(card, foeCard, comboBonus) {
  if (!card) return 0;
  return card.value + advantageBonus(card, foeCard) + (comboBonus || 0);
}

// Resolve a full clash. Returns per-lane verdicts plus total damage and mending
// for each side, with Scorch / Shield / Mend folded in and explained.
export function resolveClash(playerPlaced, foePlaced) {
  const playerCombo = findCombos(playerPlaced);
  const foeCombo = findCombos(foePlaced);
  const lanes = [];
  let damageToFoe = 0;
  let damageToPlayer = 0;
  let mendPlayer = 0;
  let mendFoe = 0;

  for (let lane = 0; lane < 3; lane++) {
    const mine = playerPlaced[lane];
    const theirs = foePlaced[lane];
    const myPower = lanePower(mine, theirs, playerCombo.bonus[lane]);
    const foePower = lanePower(theirs, mine, foeCombo.bonus[lane]);
    const result = { lane, mine, theirs, myPower, foePower, winner: 'draw', damage: 0, notes: [] };

    if (!mine && theirs) {
      result.winner = 'foe';
      result.damage = EMPTY_LANE_DAMAGE;
      result.notes.push('empty lane concedes 3');
      damageToPlayer += EMPTY_LANE_DAMAGE;
    } else if (mine && !theirs) {
      result.winner = 'player';
      result.damage = EMPTY_LANE_DAMAGE;
      result.notes.push('empty lane concedes 3');
      damageToFoe += EMPTY_LANE_DAMAGE;
    } else if (mine && theirs && myPower !== foePower) {
      const playerWins = myPower > foePower;
      const winnerCard = playerWins ? mine : theirs;
      const loserCard = playerWins ? theirs : mine;
      let damage = Math.abs(myPower - foePower);
      if (winnerCard.suit === 'ember') { damage += 2; result.notes.push('▲ Scorch +2'); }
      if (loserCard.suit === 'tide') {
        const blocked = Math.min(2, damage);
        damage -= blocked;
        if (blocked) result.notes.push(`≈ Shield blocks ${blocked}`);
      }
      if (winnerCard.suit === 'bloom') {
        result.notes.push('✿ Mend +2');
        if (playerWins) mendPlayer += 2; else mendFoe += 2;
      }
      result.winner = playerWins ? 'player' : 'foe';
      result.damage = damage;
      if (playerWins) damageToFoe += damage; else damageToPlayer += damage;
    }
    lanes.push(result);
  }
  return { lanes, playerCombo, foeCombo, damageToFoe, damageToPlayer, mendPlayer, mendFoe };
}

// A rough strength score for a placement, used by the AI and hint text.
export function placementScore(placed, foePlaced) {
  const clash = resolveClash(placed, foePlaced || [null, null, null]);
  const lanesWon = clash.lanes.filter((l) => l.winner === 'player').length;
  return clash.damageToFoe * 3 - clash.damageToPlayer * 3 + lanesWon * 2 + clash.mendPlayer;
}
