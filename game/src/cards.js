// The deck of Ember & Ink: four original suits, eight ranks each, every card
// named and priced in ink. Pure data plus the seeded shuffle both duelists use.

export const SUITS = {
  ember: {
    id: 'ember', name: 'EMBER', glyph: '▲', beats: 'bloom',
    ability: 'Scorch +2',
    names: ['Cinder', 'Spark', 'Kindling', 'Lantern', 'Forge', 'Wildfire', 'Pyre', 'Sunheart'],
  },
  tide: {
    id: 'tide', name: 'TIDE', glyph: '≈', beats: 'ember',
    ability: 'Shield 2',
    names: ['Ripple', 'Brook', 'Current', 'Harbour', 'Wave', 'Maelstrom', 'Deep', 'Moonsea'],
  },
  bloom: {
    id: 'bloom', name: 'BLOOM', glyph: '✿', beats: 'tide',
    ability: 'Mend +2 ♥',
    names: ['Seed', 'Sprout', 'Clover', 'Garden', 'Thicket', 'Orchard', 'Eldergrove', 'Worldtree'],
  },
  star: {
    id: 'star', name: 'STAR', glyph: '★', beats: null,
    ability: 'Fate +1 wild',
    names: ['Mote', 'Comet', 'Wish', 'Lantern-Star', 'Nova', 'Constellation', 'Eclipse', 'First Light'],
  },
};

export const SUIT_IDS = Object.keys(SUITS);
export const LANE_NAMES = ['West Gate', 'Lantern Bridge', 'East Gate'];

// Ink cost rises with rank, so a 9 always asks a real question of the round.
export function inkCost(value) {
  return Math.ceil((value - 1) / 2);
}

let nextCardId = 1;

// One fresh 32-card deck: values 2..9 in every suit.
export function buildDeck() {
  const deck = [];
  for (const suitId of SUIT_IDS) {
    const suit = SUITS[suitId];
    for (let value = 2; value <= 9; value++) {
      deck.push({
        id: nextCardId++,
        suit: suitId,
        value,
        cost: inkCost(value),
        name: suit.names[value - 2],
      });
    }
  }
  return deck;
}

// Deterministic RNG so a seed deals the same duel (and screenshots match).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(deck, rng) {
  const out = deck.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// A card by suit and value, for the staged screenshot hands.
export function findCard(deck, suit, value) {
  const at = deck.findIndex((c) => c.suit === suit && c.value === value);
  return at >= 0 ? deck.splice(at, 1)[0] : null;
}
