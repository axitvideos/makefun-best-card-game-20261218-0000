// The Cartographer: she commits three cards at the start of every round and
// her intent card honestly reports the shape of that commitment, so the
// player always has something readable to counter.

import { SUITS, LANE_NAMES } from './cards.js';
import { INK_PER_ROUND, findCombos } from './rules.js';

export const DIFFICULTIES = {
  apprentice: { label: 'Apprentice', foeLife: 20, sharpness: 0.35, savesCards: false },
  adept: { label: 'Adept', foeLife: 24, sharpness: 0.7, savesCards: false },
  master: { label: 'Master', foeLife: 30, sharpness: 1, savesCards: true },
};

// Every legal way to spend the ink on up to three lanes from this hand.
function legalPlacements(hand) {
  const options = [];
  const picks = [null, null, null];
  const used = new Set();
  const walk = (lane, inkLeft) => {
    if (lane === 3) {
      if (picks.some(Boolean)) options.push(picks.slice());
      return;
    }
    picks[lane] = null;
    walk(lane + 1, inkLeft);
    for (const card of hand) {
      if (used.has(card.id) || card.cost > inkLeft) continue;
      used.add(card.id);
      picks[lane] = card;
      walk(lane + 1, inkLeft - card.cost);
      used.delete(card.id);
    }
    picks[lane] = null;
  };
  walk(0, INK_PER_ROUND);
  return options;
}

// How good a placement looks before seeing the player's cards: raw power,
// combo bonuses, ink efficiency, and (for the Master) keeping a 9 in reserve
// while comfortably ahead on life.
function ratePlacement(placed, context) {
  const combo = findCombos(placed);
  let score = 0;
  placed.forEach((card, lane) => {
    if (!card) { score -= 4; return; }
    score += card.value + combo.bonus[lane] * 1.4;
    if (card.suit === 'star') score += 1;
    if (card.suit === 'ember') score += 0.8;
  });
  const spent = placed.reduce((sum, c) => sum + (c ? c.cost : 0), 0);
  score -= Math.max(0, INK_PER_ROUND - spent) * 0.35;
  if (context.savesCards && context.lifeLead > 6) {
    score -= placed.filter((c) => c && c.value >= 9).length * 3;
  }
  return score;
}

// Choose the commitment for this round. Sharpness blends the best line she
// can see with a merely decent one, which is what difficulty really changes.
export function planRound(hand, difficulty, context, rng) {
  const options = legalPlacements(hand)
    .map((placed) => ({ placed, score: ratePlacement(placed, context) + rng() * 2.5 }))
    .sort((a, b) => b.score - a.score);
  const sharp = DIFFICULTIES[difficulty].sharpness;
  const pool = Math.max(1, Math.floor(options.length * (1 - sharp) * 0.4));
  const pick = options[Math.floor(rng() * Math.min(pool, options.length))];
  return pick.placed;
}

// The honest tell: her strongest lane and the suit she leans on most.
export function describeIntent(placed) {
  const cards = placed.map((card, lane) => ({ card, lane })).filter((x) => x.card);
  if (!cards.length) return 'She folds her map and waits…';
  const strongest = cards.slice().sort((a, b) => b.card.value - a.card.value)[0];
  const counts = {};
  for (const { card } of cards) counts[card.suit] = (counts[card.suit] || 0) + 1;
  const bestOfSuit = (suit) => Math.max(...cards.filter((x) => x.card.suit === suit).map((x) => x.card.value));
  const favourite = Object.keys(counts).sort(
    (a, b) => counts[b] - counts[a] || bestOfSuit(b) - bestOfSuit(a),
  )[0];
  const suit = SUITS[favourite];
  const combo = findCombos(placed);
  const comboHint = combo.found.length ? ` A ${combo.found[0].label.split(' ')[0].toLowerCase()} is forming.` : '';
  return `She guards the ${LANE_NAMES[strongest.lane]} hardest and leans ${suit.glyph} ${suit.name}.${comboHint}`;
}
