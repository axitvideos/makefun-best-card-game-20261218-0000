// Rendering: parchment cards with big values, suit colour and shape, ink
// cost, ability text, plus the table furniture (life, ink, pips, floaters).

import { SUITS } from './cards.js';

export const $ = (sel) => document.querySelector(sel);
export const $$ = (sel) => [...document.querySelectorAll(sel)];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// One face-up card. `power` adds the black chip shown during a clash.
export function cardElement(card, { power = null, keyChip = null } = {}) {
  const suit = SUITS[card.suit];
  const root = el('div', `card ${card.suit}`);
  root.dataset.cardId = card.id;
  root.setAttribute('role', 'button');
  root.setAttribute('aria-label', `${card.name}, ${suit.name} ${card.value}, costs ${card.cost} ink. ${suit.ability}`);

  const head = el('div', 'card-head');
  head.append(el('span', 'card-value', `${suit.glyph} ${card.value}`));
  head.append(el('span', 'card-cost', '◆'.repeat(card.cost) + ` ${card.cost}`));
  root.append(head);

  const art = el('div', 'card-art');
  art.append(el('span', 'card-glyph', suit.glyph));
  root.append(art);
  root.append(el('div', 'card-name', card.name));
  root.append(el('div', 'card-suit-line', suit.name));
  root.append(el('div', 'card-ability', suit.ability));
  if (keyChip != null) root.append(el('span', 'key-chip', String(keyChip)));
  if (power != null) root.append(el('span', 'power-chip', `⚔ ${power}`));
  return root;
}

export function cardBackElement(extraClass = '') {
  return el('div', `card face-down ${extraClass}`, '✦');
}

// The opponent's remaining hand as a fanned row of backs.
export function renderFoeHand(count) {
  const wrap = $('#foe-hand');
  wrap.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const back = el('div', 'card-back', '✦');
    back.style.setProperty('--tilt', `${(i - (count - 1) / 2) * 5}deg`);
    wrap.append(back);
  }
}

export function renderLife(side, life, maxLife) {
  const fill = $(side === 'foe' ? '#foe-life-fill' : '#hero-life-fill');
  const text = $(side === 'foe' ? '#foe-life-text' : '#hero-life-text');
  fill.style.width = `${Math.max(0, Math.min(100, (life / maxLife) * 100))}%`;
  text.textContent = `♥ ${Math.max(0, life)} / ${maxLife}`;
}

export function renderPips(side, lanesWon) {
  const node = $(side === 'foe' ? '#foe-pips' : '#hero-pips');
  node.textContent = '●'.repeat(Math.min(lanesWon, 12)) + (lanesWon ? ` ${lanesWon}` : ' —');
}

export function renderInk(inkLeft, inkTotal) {
  const pips = $('#ink-pips');
  pips.innerHTML = '';
  for (let i = 0; i < inkTotal; i++) {
    pips.append(el('span', i < inkLeft ? '' : 'spent', '◆'));
  }
  $('#ink-text').textContent = `${inkLeft} of ${inkTotal} ink left · place up to 3 cards`;
}

export function setMessage(text) {
  $('#message').textContent = text;
}

// A rising damage / mend / combo label over a lane or portrait.
export function floater(text, color, xPercent, yPercent) {
  const node = el('div', 'floater', text);
  node.style.color = color;
  node.style.left = `${xPercent}%`;
  node.style.top = `${yPercent}%`;
  $('#floaters').append(node);
  setTimeout(() => node.remove(), 1600);
}

export function showComboBanner(text) {
  const banner = $('#combo-banner');
  banner.textContent = text;
  banner.hidden = false;
  clearTimeout(showComboBanner.timer);
  showComboBanner.timer = setTimeout(() => { banner.hidden = true; }, 1900);
}

export function hurtPortrait(side) {
  const node = $(side === 'foe' ? '#foe-portrait' : '.hero-portrait');
  node.classList.remove('hurt');
  void node.offsetWidth;
  node.classList.add('hurt');
}

// Slow drifting embers and motes behind the table.
export function seedParticles() {
  const wrap = $('#particles');
  const colours = ['#ffb347', '#7fd4ff', '#7fe0a8', '#ffd97a'];
  for (let i = 0; i < 42; i++) {
    const spark = el('span', 'spark');
    const size = 2 + Math.random() * 4;
    spark.style.width = `${size}px`;
    spark.style.height = `${size}px`;
    spark.style.left = `${Math.random() * 100}%`;
    spark.style.top = `${20 + Math.random() * 85}%`;
    spark.style.background = colours[i % colours.length];
    spark.style.animationDuration = `${7 + Math.random() * 9}s`;
    spark.style.animationDelay = `${-Math.random() * 9}s`;
    wrap.append(spark);
  }
}

// Victory rain: a shower of the four suits' cards.
export function rainCards(cards) {
  const felt = $('#felt');
  cards.forEach((card, i) => {
    const node = cardElement(card);
    node.classList.add('rain-card');
    node.style.left = `${4 + (i * 91) / Math.max(1, cards.length - 1)}%`;
    node.style.animationDuration = `${2.6 + (i % 5) * 0.35}s`;
    node.style.animationDelay = `${0.55 + i * 0.14}s`;
    felt.append(node);
    setTimeout(() => node.remove(), 5200);
  });
}
