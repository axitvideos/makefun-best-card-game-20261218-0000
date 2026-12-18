// Ember & Ink — game state and turn flow. The Cartographer commits first,
// her intent is shown honestly, then the player spends ink across three
// lanes and locks in the clash.

import { buildDeck, shuffle, mulberry32, findCard, SUITS, LANE_NAMES } from './cards.js';
import { INK_PER_ROUND, HAND_SIZE, MAX_ROUNDS, findCombos, resolveClash } from './rules.js';
import { DIFFICULTIES, planRound, describeIntent } from './ai.js';
import { sfx, startPad, setSound, soundOn } from './audio.js';
import {
  $, $$, cardElement, cardBackElement, renderFoeHand, renderLife, renderPips,
  renderInk, setMessage, floater, showComboBanner, hurtPortrait, seedParticles, rainCards,
} from './ui.js';

const params = new URLSearchParams(location.search);
const state = {
  screen: 'title',
  difficulty: 'adept',
  rng: mulberry32(Number(params.get('seed')) || (Date.now() % 100000)),
  round: 1,
  heroLife: 24, heroMax: 24, foeLife: 24, foeMax: 24,
  heroDeck: [], foeDeck: [], heroDiscard: [], foeDiscard: [],
  hand: [], foeHand: [], placed: [null, null, null], foePlan: [null, null, null],
  selectedId: null, redrawUsed: false, clashing: false,
  heroLanes: 0, foeLanes: 0, combosForged: 0, biggestHit: 0,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const inkSpent = () => state.placed.reduce((sum, c) => sum + (c ? c.cost : 0), 0);
const inkLeft = () => INK_PER_ROUND - inkSpent();
const selectedCard = () => state.hand.find((c) => c.id === state.selectedId) || null;

function drawUp(deck, discard, hand) {
  while (hand.length < HAND_SIZE) {
    if (!deck.length) {
      if (!discard.length) break;
      deck.push(...shuffle(discard.splice(0), state.rng));
    }
    hand.push(deck.pop());
  }
}

function startMatch(difficulty) {
  state.difficulty = difficulty;
  const diff = DIFFICULTIES[difficulty];
  state.round = 1;
  state.heroLife = state.heroMax = 24;
  state.foeLife = state.foeMax = diff.foeLife;
  state.heroDeck = shuffle(buildDeck(), state.rng);
  state.foeDeck = shuffle(buildDeck(), state.rng);
  state.heroDiscard = []; state.foeDiscard = [];
  state.hand = []; state.foeHand = [];
  state.heroLanes = 0; state.foeLanes = 0;
  state.combosForged = 0; state.biggestHit = 0;
  state.screen = 'playing';
  $('#title-screen').hidden = true;
  $('#end-screen').hidden = true;
  $('#foe-tag').textContent = `${diff.label} · maps every road you take`;
  startRound(true);
}

function startRound(first = false) {
  state.placed = [null, null, null];
  state.selectedId = null;
  state.redrawUsed = false;
  state.clashing = false;
  drawUp(state.heroDeck, state.heroDiscard, state.hand);
  drawUp(state.foeDeck, state.foeDiscard, state.foeHand);
  // She commits before you place a single card; the tell is honest.
  state.foePlan = planRound(state.foeHand, state.difficulty, {
    lifeLead: state.foeLife - state.heroLife,
  }, state.rng);
  const committed = new Set(state.foePlan.filter(Boolean).map((c) => c.id));
  state.foeHand = state.foeHand.filter((c) => !committed.has(c.id));
  $('#intent-text').textContent = describeIntent(state.foePlan);
  $('#round-banner').textContent =
    `Round ${state.round} of ${MAX_ROUNDS} · ${DIFFICULTIES[state.difficulty].label} duel · first life to zero falls`;
  setMessage(first
    ? 'Her three cards are already down. Read the intent, then answer.'
    : `Round ${state.round}. Her cards are down — counter them.`);
  renderAll(true);
  state.hand.forEach((_, i) => setTimeout(() => sfx.deal(), i * 90));
}

function renderAll(dealt = false) {
  renderLife('hero', state.heroLife, state.heroMax);
  renderLife('foe', state.foeLife, state.foeMax);
  renderPips('hero', state.heroLanes);
  renderPips('foe', state.foeLanes);
  renderInk(inkLeft(), INK_PER_ROUND);
  renderFoeHand(state.foeHand.length);
  $('#hero-deck-count').textContent = state.heroDeck.length;
  $('#foe-deck-count').textContent = state.foeDeck.length;
  renderLanes();
  renderHand(dealt);
  $('#lock-btn').disabled = state.clashing || !state.placed.some(Boolean);
  $('#redraw-btn').disabled = state.clashing || state.redrawUsed || !selectedCard();
}

function renderLanes(reveal = null) {
  const combo = findCombos(state.placed);
  $$('.lane').forEach((laneEl, lane) => {
    const foeSlot = laneEl.querySelector('.foe-slot');
    const playerSlot = laneEl.querySelector('.player-slot');
    const badge = laneEl.querySelector('.clash-badge');
    foeSlot.innerHTML = '';
    playerSlot.innerHTML = '';
    playerSlot.classList.toggle('armed', Boolean(selectedCard()) && !state.placed[lane] && !state.clashing);

    const foeCard = state.foePlan[lane];
    if (reveal && reveal.lanes[lane] && foeCard) {
      const node = cardElement(foeCard, { power: reveal.lanes[lane].foePower });
      node.classList.add('flip-in');
      if (reveal.lanes[lane].winner === 'foe') node.classList.add('lane-winner');
      if (reveal.lanes[lane].winner === 'player') node.classList.add('lane-loser');
      foeSlot.append(node);
    } else if (foeCard) {
      foeSlot.append(cardBackElement());
    } else {
      foeSlot.innerHTML = '<span class="slot-ghost">✦</span>';
    }

    const mine = state.placed[lane];
    if (mine) {
      const revealed = reveal && reveal.lanes[lane];
      const power = revealed ? reveal.lanes[lane].myPower : mine.value + combo.bonus[lane];
      const node = cardElement(mine, { power });
      if (revealed) {
        if (reveal.lanes[lane].winner === 'player') node.classList.add('lane-winner');
        if (reveal.lanes[lane].winner === 'foe') node.classList.add('lane-loser');
      }
      node.title = 'Click to take this card back';
      node.addEventListener('click', () => takeBack(lane));
      playerSlot.append(node);
    } else {
      playerSlot.innerHTML = '<span class="slot-ghost">＋</span>';
    }

    if (reveal && reveal.lanes[lane]) {
      const r = reveal.lanes[lane];
      badge.hidden = false;
      badge.className = `clash-badge ${r.winner === 'player' ? 'win' : r.winner === 'foe' ? 'lose' : ''}`;
      badge.textContent = r.winner === 'draw'
        ? `⚔ ${r.myPower} — ${r.foePower} · drawn lane`
        : `⚔ ${r.myPower} — ${r.foePower} · ${r.damage} damage${r.notes.length ? ' · ' + r.notes.join(' · ') : ''}`;
    } else {
      badge.hidden = true;
    }
  });
}

function renderHand(dealt = false) {
  const wrap = $('#hand');
  wrap.innerHTML = '';
  state.hand.forEach((card, i) => {
    const node = cardElement(card, { keyChip: i + 1 });
    node.style.setProperty('--tilt', `${(i - (state.hand.length - 1) / 2) * 4}deg`);
    node.style.setProperty('--lift', `${Math.abs(i - (state.hand.length - 1) / 2) * 5}px`);
    if (dealt) { node.classList.add('dealt'); node.style.animationDelay = `${i * 0.09}s`; }
    if (card.id === state.selectedId) node.classList.add('selected');
    if (card.cost > inkLeft() && card.id !== state.selectedId) node.classList.add('unaffordable');
    node.addEventListener('click', () => selectCard(card.id));
    wrap.append(node);
  });
}

function selectCard(id) {
  if (state.clashing || state.screen !== 'playing') return;
  state.selectedId = state.selectedId === id ? null : id;
  const card = selectedCard();
  if (card) {
    sfx.pick();
    setMessage(card.cost > inkLeft()
      ? `${card.name} costs ◆${card.cost} — only ${inkLeft()} ink left. Take a card back or redraw.`
      : `${SUITS[card.suit].glyph} ${card.name} (${card.value}) chosen — click a lane, or press Q / W / E.`);
  }
  renderAll();
}

function placeInLane(lane) {
  if (state.clashing || state.screen !== 'playing') return;
  const card = selectedCard();
  if (!card) { setMessage('Pick a card from your hand first.'); return; }
  if (state.placed[lane]) { setMessage(`${LANE_NAMES[lane]} already holds a card — click it to take it back.`); return; }
  if (card.cost > inkLeft()) { sfx.denied(); setMessage(`Not enough ink for ${card.name}.`); return; }
  state.hand = state.hand.filter((c) => c.id !== card.id);
  state.placed[lane] = card;
  state.selectedId = null;
  sfx.place();
  const combo = findCombos(state.placed);
  const filled = state.placed.filter(Boolean).length;
  setMessage(combo.found.length
    ? `✦ Combo forged: ${combo.found.map((c) => c.label).join(' + ')}! ${filled === 3 ? 'Lock it in.' : 'One lane still open.'}`
    : `${card.name} holds the ${LANE_NAMES[lane]}. ${filled === 3 ? 'All lanes set — lock and clash!' : `${3 - filled} lane${filled === 2 ? '' : 's'} to fill, ${inkLeft()} ink left.`}`);
  renderAll();
}

function takeBack(lane) {
  if (state.clashing || state.screen !== 'playing' || !state.placed[lane]) return;
  state.hand.push(state.placed[lane]);
  state.placed[lane] = null;
  sfx.takeBack();
  setMessage('Card taken back. Ink refunded.');
  renderAll();
}

function redrawSelected() {
  const card = selectedCard();
  if (!card || state.redrawUsed || state.clashing) return;
  state.hand = state.hand.filter((c) => c.id !== card.id);
  state.heroDiscard.push(card);
  state.redrawUsed = true;
  state.selectedId = null;
  drawUp(state.heroDeck, state.heroDiscard, state.hand);
  sfx.redraw();
  setMessage(`Discarded ${card.name} and drew fresh ink.`);
  renderAll(true);
}

async function lockAndClash() {
  if (state.clashing || !state.placed.some(Boolean)) return;
  state.clashing = true;
  state.selectedId = null;
  renderAll();
  const clash = resolveClash(state.placed, state.foePlan);
  if (clash.playerCombo.found.length) {
    state.combosForged += clash.playerCombo.found.length;
    showComboBanner(`✦ ${clash.playerCombo.found.map((c) => c.label).join('  +  ')} ✦`);
    sfx.combo();
    await sleep(650);
  }
  // Reveal lane by lane so each flip lands.
  const partial = { lanes: [null, null, null] };
  for (let lane = 0; lane < 3; lane++) {
    partial.lanes[lane] = clash.lanes[lane];
    sfx.flip();
    renderLanes(partial);
    const r = clash.lanes[lane];
    const x = 27 + lane * 23;
    if (r.winner === 'player') { sfx.clashWin(); floater(`−${r.damage} ♥`, '#ffd97a', x, 16); }
    if (r.winner === 'foe') { sfx.clashLose(); floater(`−${r.damage} ♥`, '#c9a7ff', x, 62); }
    if (r.winner === 'draw') floater('drawn', '#cfe3d8', x, 40);
    await sleep(620);
  }
  state.heroLanes += clash.lanes.filter((l) => l.winner === 'player').length;
  state.foeLanes += clash.lanes.filter((l) => l.winner === 'foe').length;
  state.biggestHit = Math.max(state.biggestHit, clash.damageToFoe);
  state.foeLife = Math.min(state.foeMax, state.foeLife - clash.damageToFoe + clash.mendFoe);
  state.heroLife = Math.min(state.heroMax, state.heroLife - clash.damageToPlayer + clash.mendPlayer);
  if (clash.damageToFoe > 0) hurtPortrait('foe');
  if (clash.damageToPlayer > 0) { hurtPortrait('hero'); sfx.hurt(); }
  if (clash.mendPlayer) floater(`✿ +${clash.mendPlayer} ♥`, '#7fe0a8', 16, 66);
  setMessage(
    `Clash settled: you deal ${clash.damageToFoe}, take ${clash.damageToPlayer}` +
    `${clash.mendPlayer ? `, mend ${clash.mendPlayer}` : ''}. ` +
    (state.foeLife <= 0 || state.heroLife <= 0 ? '' : 'Dealing the next round…'),
  );
  renderLife('hero', state.heroLife, state.heroMax);
  renderLife('foe', state.foeLife, state.foeMax);
  renderPips('hero', state.heroLanes);
  renderPips('foe', state.foeLanes);
  await sleep(2100);

  state.heroDiscard.push(...state.placed.filter(Boolean));
  state.foeDiscard.push(...state.foePlan.filter(Boolean));
  if (state.foeLife <= 0 || state.heroLife <= 0 || state.round >= MAX_ROUNDS) {
    endMatch();
    return;
  }
  state.round++;
  startRound();
}

function endMatch() {
  state.screen = 'end';
  $('#combo-banner').hidden = true;
  const won = state.foeLife <= 0 || (state.heroLife > 0 && state.heroLife > state.foeLife);
  const drawn = state.heroLife === state.foeLife && state.heroLife > 0;
  $('#end-title').textContent = drawn ? 'A DRAWN MAP' : won ? '★ VICTORY ★' : 'THE MAP CLOSES';
  $('#end-suits').innerHTML = won
    ? '<span class="suit-ember">▲</span><span class="suit-star">★</span><span class="suit-bloom">✿</span>'
    : '<span class="suit-tide">≈</span><span class="suit-star">★</span><span class="suit-tide">≈</span>';
  $('#end-text').textContent = drawn
    ? 'Nine rounds, two lives level. The Cartographer folds her map with something almost like respect.'
    : won
      ? `The Cartographer's life empties in round ${state.round}. Every road she mapped led here — to you, holding the ink.`
      : `Your life empties in round ${state.round}. She inks your name into the margin and turns the page. Deal again and read her better.`;
  $('#end-stats').innerHTML = [
    [`♥ ${Math.max(0, state.heroLife)} — ${Math.max(0, state.foeLife)}`, 'FINAL LIFE'],
    [`${state.heroLanes} — ${state.foeLanes}`, 'LANES WON'],
    [String(state.combosForged), 'COMBOS FORGED'],
    [String(state.biggestHit), 'BIGGEST HIT'],
  ].map(([num, label]) => `<div class="stat-box"><div class="stat-num">${num}</div><div class="stat-label">${label}</div></div>`).join('');
  $('#end-screen').hidden = false;
  if (won) { sfx.victory(); rainCards(shuffle(buildDeck(), state.rng).slice(0, 14)); }
  else sfx.defeat();
}

// ---------- staged screenshot scenes (real renders of the real table) ----------
function stageBase() {
  state.screen = 'playing';
  state.difficulty = 'adept';
  state.heroDeck = shuffle(buildDeck(), state.rng);
  state.foeDeck = shuffle(buildDeck(), state.rng);
  state.heroDiscard = []; state.foeDiscard = [];
  $('#title-screen').hidden = true;
  $('#end-screen').hidden = true;
}

function stageBattle() {
  stageBase();
  state.round = 4;
  state.heroLife = 17; state.foeLife = 13;
  state.heroLanes = 5; state.foeLanes = 4;
  state.placed = [findCard(state.heroDeck, 'ember', 5), findCard(state.heroDeck, 'tide', 5), null];
  state.hand = [
    findCard(state.heroDeck, 'bloom', 4),
    findCard(state.heroDeck, 'star', 6),
    findCard(state.heroDeck, 'ember', 3),
  ];
  state.selectedId = state.hand[1].id;
  state.foePlan = [findCard(state.foeDeck, 'bloom', 8), findCard(state.foeDeck, 'ember', 6), findCard(state.foeDeck, 'star', 5)];
  state.foeHand = [findCard(state.foeDeck, 'tide', 4), findCard(state.foeDeck, 'bloom', 3)];
  $('#intent-text').textContent = describeIntent(state.foePlan);
  $('#round-banner').textContent = 'Round 4 of 9 · Adept duel · first life to zero falls';
  setMessage('★ Nova chosen — the East Gate is open, and a rainbow is one card away.');
  state.heroDeck.length = 14;
  state.foeDeck.length = 13;
  renderAll();
}

function stageClash() {
  stageBase();
  state.round = 6;
  state.heroLife = 14; state.foeLife = 6;
  state.heroLanes = 8; state.foeLanes = 6;
  state.placed = [findCard(state.heroDeck, 'ember', 4), findCard(state.heroDeck, 'tide', 5), findCard(state.heroDeck, 'star', 6)];
  state.hand = [findCard(state.heroDeck, 'bloom', 4), findCard(state.heroDeck, 'ember', 2)];
  state.foePlan = [findCard(state.foeDeck, 'bloom', 5), findCard(state.foeDeck, 'ember', 6), findCard(state.foeDeck, 'tide', 4)];
  state.foeHand = [findCard(state.foeDeck, 'bloom', 3), findCard(state.foeDeck, 'star', 4)];
  state.clashing = true;
  $('#intent-text').textContent = describeIntent(state.foePlan);
  $('#round-banner').textContent = 'Round 6 of 9 · Adept duel · first life to zero falls';
  const clash = resolveClash(state.placed, state.foePlan);
  state.heroDeck.length = 9;
  state.foeDeck.length = 8;
  renderAll();
  renderLanes(clash);
  showComboBanner(`✦ ${clash.playerCombo.found.map((c) => c.label).join('  +  ')} ✦`);
  setMessage(`Clash settled: you deal ${clash.damageToFoe}, take ${clash.damageToPlayer}. Her life is nearly ink.`);
}

function stageEnd(won) {
  stageClash();
  state.clashing = false;
  state.round = 7;
  state.heroLife = won ? 11 : 0;
  state.foeLife = won ? 0 : 9;
  state.heroLanes = won ? 11 : 6;
  state.foeLanes = won ? 6 : 11;
  state.combosForged = 5;
  state.biggestHit = 9;
  renderAll();
  renderLanes(resolveClash(state.placed, state.foePlan));
  endMatch();
}

function stageTitle() {
  state.screen = 'title';
  const fan = $('#title-fan');
  fan.innerHTML = '';
  const deck = buildDeck();
  [['ember', 9], ['tide', 8], ['star', 9], ['bloom', 8], ['ember', 6]].forEach(([suit, value], i) => {
    const node = cardElement(findCard(deck, suit, value));
    node.style.setProperty('--tilt', `${(i - 2) * 9}deg`);
    fan.append(node);
  });
  // A live table waits behind the title so the first frame is already a game.
  stageBattle();
  state.screen = 'title';
  $('#title-screen').hidden = false;
  fan.innerHTML = '';
  const deck2 = buildDeck();
  [['ember', 9], ['tide', 8], ['star', 9], ['bloom', 8], ['ember', 6]].forEach(([suit, value], i) => {
    const node = cardElement(findCard(deck2, suit, value));
    node.style.setProperty('--tilt', `${(i - 2) * 9}deg`);
    fan.append(node);
  });
}

// ---------- wiring ----------
function init() {
  seedParticles();
  $$('.diff-btn').forEach((btn) => btn.addEventListener('click', () => {
    $$('.diff-btn').forEach((b) => b.classList.toggle('selected', b === btn));
    state.difficulty = btn.dataset.diff;
    sfx.pick();
  }));
  $('#start-btn').addEventListener('click', () => { startPad(); startMatch(state.difficulty); });
  $('#again-btn').addEventListener('click', () => startMatch(state.difficulty));
  $('#end-title-btn').addEventListener('click', () => { $('#end-screen').hidden = true; stageTitle(); });
  $('#restart-btn').addEventListener('click', () => { if (state.screen !== 'title') startMatch(state.difficulty); });
  $('#help-btn').addEventListener('click', () => { $('#help-screen').hidden = false; });
  $('#help-close').addEventListener('click', () => { $('#help-screen').hidden = true; });
  $('#sound-btn').addEventListener('click', (e) => {
    setSound(!soundOn);
    e.currentTarget.textContent = soundOn ? '♪ Sound on' : '♪ Sound off';
  });
  $('#lock-btn').addEventListener('click', lockAndClash);
  $('#redraw-btn').addEventListener('click', redrawSelected);
  $$('.player-slot').forEach((slot, lane) => slot.addEventListener('click', () => placeInLane(lane)));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { $('#help-screen').hidden = true; return; }
    if (state.screen === 'title' && (e.key === 'Enter' || e.key === ' ')) { startPad(); startMatch(state.difficulty); return; }
    if (state.screen !== 'playing') return;
    const laneKeys = { q: 0, w: 1, e: 2 };
    if (/^[1-5]$/.test(e.key)) {
      const card = state.hand[Number(e.key) - 1];
      if (card) selectCard(card.id);
    } else if (e.key.toLowerCase() in laneKeys) {
      placeInLane(laneKeys[e.key.toLowerCase()]);
    } else if (e.key === 'Enter') {
      lockAndClash();
    } else if (e.key.toLowerCase() === 'r') {
      redrawSelected();
    } else if (e.key.toLowerCase() === 'h') {
      $('#help-screen').hidden = false;
    }
  });
  document.addEventListener('pointerdown', () => startPad(), { once: true });

  const shot = params.get('shot');
  if (shot === 'battle') stageBattle();
  else if (shot === 'clash') stageClash();
  else if (shot === 'victory') stageEnd(true);
  else if (shot === 'defeat') stageEnd(false);
  else stageTitle();
  setTimeout(() => { window.__shotReady = true; }, 420);
}

init();
