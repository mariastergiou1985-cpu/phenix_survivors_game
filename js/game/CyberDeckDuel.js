// CYBER DECK DUEL — v1 logic engine.  MILESTONE A.2 (isolated prototype).
//
// Pure logic: no canvas, no DOM, no localStorage, no network, no Game object. Practice-only —
// no code path in this file grants anything.
//
// RESOLUTION — ONE PURE TRANSITION
// `roundTransition()` below is the single implementation used by the engine, the solver, every
// policy in the balance probe and the UI preview. Nothing re-derives the maths anywhere else.
//
//     effectiveIntent = max(0, baseIntent - pendingSuppression)
//     enemyNext       = max(0, enemy  - packet.d)
//     taken           = max(0, effectiveIntent - packet.h - packet.b)
//     playerNext      = max(0, player - taken)
//     nextSuppression = 1  iff  packet.h >= 3  and both fighters survive  and a round remains
//
// Packets are SIMULTANEOUS: destroying the echo never cancels its committed incoming damage, the
// player must be strictly above zero to win, and a simultaneous zero is a defeat.
//
// SUPPRESSION (A.2) carries exactly one round, is refreshed rather than stacked, is always
// consumed by the round it applies to, and is zero at every new deal. The displayed intent is the
// EFFECTIVE one, so a carried suppression is visible before the player commits — the raw base
// intent goes into the transition, never the already-reduced value.
//
// FAIL-CLOSED DEAL (A.2): if planning cannot prove a winning line, accept() refuses, the duel
// stays in OFFER, no hand is dealt and a diagnostic is exposed. There is no partial session.

import {
  DUEL_RULES, HERO_IDS, isHeroId, signatureFor, opponentById, sharedByRole, CARDS_BY_ID,
} from './EdenProtocolsCatalog.js';

export const DUEL_STATE = Object.freeze({
  IDLE: 'IDLE', OFFER: 'OFFER', SETUP: 'SETUP', PLAYER_SELECT: 'PLAYER_SELECT',
  RESOLVE: 'RESOLVE', REWARD: 'REWARD', EXIT: 'EXIT',
});

export const DUEL_OUTCOME = Object.freeze({
  VICTORY: 'victory', DEFEAT: 'defeat', FORFEIT: 'forfeit', DECLINED: 'declined',
});

export const SUPPRESSION = Object.freeze({ THRESHOLD: 3, AMOUNT: 1 });

const TERMINAL_STATES = new Set([DUEL_STATE.REWARD, DUEL_STATE.EXIT]);
const MAX_DEAL_ATTEMPTS = 64;

/** mulberry32 — deterministic from any 32-bit seed, including 0. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp0 = (n) => (n > 0 ? n : 0);

/** Totals for a set of cards. */
export function packetOf(cards) {
  let d = 0, b = 0, h = 0, energy = 0;
  for (const c of cards) { d += c.effect.d || 0; b += c.effect.b || 0; h += c.effect.h || 0; energy += c.energy; }
  return { d, b, h, energy };
}

/** Every legal play for one hand: the empty play, singles and affordable pairs. */
export function legalCombos(hand, energy = DUEL_RULES.energyPerRound) {
  const out = [[]];
  for (let i = 0; i < hand.length; i++) {
    if (hand[i].energy <= energy) out.push([i]);
    for (let j = i + 1; j < hand.length; j++) {
      if (hand[i].energy + hand[j].energy <= energy) out.push([i, j]);
    }
  }
  return out;
}

/**
 * THE round transition. Pure, total, and the only place these numbers are computed.
 * @param {number} baseIntent        raw catalog intent for the round — never a pre-reduced value
 * @param {number} pendingSuppression suppression carried INTO this round (consumed here)
 * @param {number} roundsRemaining    rounds after this one; 0 means this is the last
 */
export function roundTransition({ player, enemy, baseIntent, pendingSuppression = 0, packet, roundsRemaining = 0 }) {
  const effectiveIntent = clamp0(baseIntent - pendingSuppression);
  const enemyNext = clamp0(enemy - packet.d);
  const taken = clamp0(effectiveIntent - packet.h - packet.b);
  const playerNext = clamp0(player - taken);
  const nextSuppression =
    (packet.h >= SUPPRESSION.THRESHOLD && playerNext > 0 && enemyNext > 0 && roundsRemaining > 0)
      ? SUPPRESSION.AMOUNT : 0;
  return { effectiveIntent, enemyNext, taken, playerNext, nextSuppression };
}

/**
 * Exhaustive solver. Carries suppression through the search, so it answers the same question the
 * engine will. Returns the winning line (one index-array per round) or null.
 */
export function solveSequence(hands, intents, playerStart, enemyStart) {
  const line = [];
  const dfs = (round, p, e, supp) => {
    if (round >= hands.length) return false;
    for (const combo of legalCombos(hands[round])) {
      const packet = packetOf(combo.map((i) => hands[round][i]));
      const r = roundTransition({
        player: p, enemy: e, baseIntent: intents[round], pendingSuppression: supp,
        packet, roundsRemaining: hands.length - round - 1,
      });
      if (r.playerNext <= 0) continue;                  // defeat, mutual zero included
      line[round] = combo;
      if (r.enemyNext <= 0) { line.length = round + 1; return true; }
      if (dfs(round + 1, r.playerNext, r.enemyNext, r.nextSuppression)) return true;
    }
    return false;
  };
  return dfs(0, playerStart, enemyStart, 0) ? line.map((c) => [...c]) : null;
}

export class CyberDeckDuel {
  constructor({ seed = (Math.random() * 0xffffffff) >>> 0, practice = true } = {}) {
    this.seed = seed >>> 0;
    this.practice = practice !== false;
    this.state = DUEL_STATE.IDLE;
    this.outcome = null;
    this.heroId = null;
    this.opponent = null;
    this.round = 0;
    this.player = { integrity: 0, maxIntegrity: 0 };
    this.enemy = { integrity: 0, maxIntegrity: 0 };
    this.energy = 0;
    this.suppression = 0;        // carried INTO the current round
    this.hand = [];
    this.selection = [];
    this.log = [];
    this.deal = null;
    this.planFailure = null;     // set only when accept() refuses
    this._plannedHands = null;
    this._pendingForfeit = false;
  }

  // ── deal planning ──────────────────────────────────────────────────────────

  _dealRound(rng, heroId, round) {
    const cards = [
      signatureFor(heroId, round),
      sharedByRole('attack')[Math.floor(rng() * 2) % 2],
      sharedByRole('defense')[Math.floor(rng() * 2) % 2],
      sharedByRole('utility')[Math.floor(rng() * 2) % 2],
    ];
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  }

  /**
   * Plans all three hands. Takes hero and opponent as arguments rather than reading instance
   * state, so accept() can plan BEFORE it mutates anything and roll back by simply not mutating.
   * Never reads a player choice.
   */
  _planDeal(heroId, opponent) {
    const intents = opponent.intents;
    const P = DUEL_RULES.playerIntegrity, E = opponent.integrity;

    for (let attempt = 0; attempt < MAX_DEAL_ATTEMPTS; attempt++) {
      const rng = makeRng((this.seed + Math.imul(attempt, 0x9E3779B1)) >>> 0);
      const hands = [1, 2, 3].map((r) => this._dealRound(rng, heroId, r));
      const line = solveSequence(hands, intents, P, E);
      if (line) return { hands, attempts: attempt + 1, fallback: false, solvable: true, line };
    }

    const atk = sharedByRole('attack'), def = sharedByRole('defense'), utl = sharedByRole('utility');
    for (let k = 0; k < 512; k++) {
      const hands = [1, 2, 3].map((r) => {
        const s = (k >> ((r - 1) * 3)) & 7;
        return [signatureFor(heroId, r), atk[s & 1], def[(s >> 1) & 1], utl[(s >> 2) & 1]];
      });
      const line = solveSequence(hands, intents, P, E);
      if (line) return { hands, attempts: MAX_DEAL_ATTEMPTS, fallback: true, solvable: true, line };
    }
    return { hands: null, attempts: MAX_DEAL_ATTEMPTS, fallback: true, solvable: false, line: null };
  }

  // ── transitions ────────────────────────────────────────────────────────────

  offer() {
    if (this.state !== DUEL_STATE.IDLE) return false;
    this.state = DUEL_STATE.OFFER;
    return true;
  }

  decline() {
    if (this.state !== DUEL_STATE.OFFER) return false;
    this.outcome = DUEL_OUTCOME.DECLINED;
    this.state = DUEL_STATE.EXIT;
    this._log('declined');
    return true;
  }

  /**
   * OFFER -> SETUP -> PLAYER_SELECT, or a clean refusal.
   * Everything that could fail is checked before a single field is written, so a refusal leaves
   * the duel exactly as it was: still in OFFER, no hero, no hand, no playable partial session.
   */
  accept({ heroId, opponentId = 'echo_ai_overlord' } = {}) {
    if (this.state !== DUEL_STATE.OFFER) return false;
    if (!isHeroId(heroId)) return false;
    const opp = opponentById(opponentId);
    if (!opp) return false;

    const deal = this._planDeal(heroId, opp);
    if (!deal || !deal.solvable || !deal.hands) {
      this.planFailure = {
        reason: 'no_provable_winning_line',
        heroId, opponentId, seed: this.seed,
        attempts: deal ? deal.attempts : 0,
      };
      this._log('accept:refused', this.planFailure);
      return false;                                  // still OFFER; nothing was mutated
    }

    this.planFailure = null;
    this.state = DUEL_STATE.SETUP;
    this.heroId = heroId;
    this.opponent = opp;
    this.player = { integrity: DUEL_RULES.playerIntegrity, maxIntegrity: DUEL_RULES.playerIntegrity };
    this.enemy = { integrity: opp.integrity, maxIntegrity: opp.integrity };
    this.round = 0;
    this.suppression = 0;
    this._pendingForfeit = false;
    this.deal = deal;
    this._plannedHands = deal.hands;
    this._log('setup', {
      heroId, opponentId, seed: this.seed, practice: this.practice,
      dealAttempts: deal.attempts, dealFallback: deal.fallback,
    });
    this._beginRound();
    return true;
  }

  _beginRound() {
    this.round += 1;
    this.energy = DUEL_RULES.energyPerRound;
    this.selection = [];
    this.hand = this._plannedHands[this.round - 1].map((c) => ({ ...c, used: false }));
    this.state = DUEL_STATE.PLAYER_SELECT;
    this._log('round:begin', {
      round: this.round, baseIntent: this.baseIntent,
      suppression: this.suppression, effectiveIntent: this.effectiveIntent,
    });
  }

  // ── intent / suppression views ─────────────────────────────────────────────

  get intentTrack() { return this.opponent ? [...this.opponent.intents] : []; }

  /** Raw catalog intent for the current round. This is what goes INTO the transition. */
  get baseIntent() {
    if (!this.opponent || this.round < 1) return 0;
    return this.opponent.intents[Math.min(this.round, this.opponent.intents.length) - 1];
  }

  /** What the player will actually face this round. This is what the UI shows. */
  get effectiveIntent() { return clamp0(this.baseIntent - this.suppression); }

  get energySpent() { return packetOf(this.selection.map((i) => this.hand[i])).energy; }
  get energyLeft()  { return this.energy - this.energySpent; }
  get acceptsInput() { return this.state === DUEL_STATE.PLAYER_SELECT && !this._pendingForfeit; }

  /**
   * What the current selection would do, through the same transition the engine will use.
   * Lets the UI show the committed result and the carry before the player presses Resolve.
   */
  previewSelection() {
    if (this.state !== DUEL_STATE.PLAYER_SELECT) return null;
    const packet = packetOf(this.selection.map((i) => this.hand[i]));
    return {
      packet,
      ...roundTransition({
        player: this.player.integrity, enemy: this.enemy.integrity,
        baseIntent: this.baseIntent, pendingSuppression: this.suppression,
        packet, roundsRemaining: DUEL_RULES.rounds - this.round,
      }),
    };
  }

  // ── selection ──────────────────────────────────────────────────────────────

  canSelect(index) {
    if (!this.acceptsInput) return false;
    const card = this.hand[index];
    if (!card || card.used) return false;
    if (this.selection.includes(index)) return false;
    if (this.selection.length >= DUEL_RULES.maxCardsPerRound) return false;
    return card.energy <= this.energyLeft;
  }

  select(index) {
    if (!this.canSelect(index)) return false;
    this.selection.push(index);
    return true;
  }

  deselect(index) {
    if (!this.acceptsInput) return false;
    const at = this.selection.indexOf(index);
    if (at < 0) return false;
    this.selection.splice(at, 1);
    return true;
  }

  // ── resolution ─────────────────────────────────────────────────────────────

  resolve() {
    if (!this.acceptsInput) return false;
    this.state = DUEL_STATE.RESOLVE;

    const chosen = this.selection.map((i) => this.hand[i]);
    for (const i of this.selection) this.hand[i].used = true;
    const packet = packetOf(chosen);
    const carried = this.suppression;

    const r = roundTransition({
      player: this.player.integrity, enemy: this.enemy.integrity,
      baseIntent: this.baseIntent, pendingSuppression: carried,
      packet, roundsRemaining: DUEL_RULES.rounds - this.round,
    });

    this.enemy.integrity = r.enemyNext;
    this.player.integrity = r.playerNext;
    this.suppression = r.nextSuppression;            // consumed and refreshed, never stacked

    this._log('commit', {
      round: this.round, cards: chosen.map((c) => c.id).join('+') || '(none)',
      dealt: packet.d, block: packet.b, interrupt: packet.h,
      baseIntent: this.baseIntent, carriedSuppression: carried, effectiveIntent: r.effectiveIntent,
      taken: r.taken, player: r.playerNext, echo: r.enemyNext, nextSuppression: r.nextSuppression,
    });

    if (r.playerNext <= 0) return this._finish(DUEL_OUTCOME.DEFEAT);
    if (r.enemyNext <= 0)  return this._finish(DUEL_OUTCOME.VICTORY);
    if (this.round >= DUEL_RULES.rounds) return this._finish(DUEL_OUTCOME.DEFEAT);

    this._beginRound();
    return true;
  }

  // ── forfeit ────────────────────────────────────────────────────────────────

  requestForfeit() {
    if (this.state !== DUEL_STATE.PLAYER_SELECT || this._pendingForfeit) return false;
    this._pendingForfeit = true;
    this._log('forfeit:request', { round: this.round });
    return true;
  }

  cancelForfeit() {
    if (!this._pendingForfeit) return false;
    this._pendingForfeit = false;
    return true;
  }

  confirmForfeit() {
    if (!this._pendingForfeit || this.state !== DUEL_STATE.PLAYER_SELECT) return false;
    this._pendingForfeit = false;
    return this._finish(DUEL_OUTCOME.FORFEIT);
  }

  get forfeitPending() { return this._pendingForfeit; }

  _finish(outcome) {
    this.outcome = outcome;
    this.state = DUEL_STATE.REWARD;
    this._pendingForfeit = false;
    this.selection = [];
    this.suppression = 0;
    this._log('finish', { outcome, round: this.round, player: this.player.integrity, echo: this.enemy.integrity });
    return true;
  }

  // ── reward descriptor (never grants) ───────────────────────────────────────

  describeReward() {
    if (this.state !== DUEL_STATE.REWARD) return null;
    const base = { granted: false, practice: this.practice, outcome: this.outcome };
    if (this.practice) return { ...base, intel: 0, choices: [], reason: 'practice duel — no reward by design' };
    if (this.outcome === DUEL_OUTCOME.VICTORY) {
      return { ...base, intel: 2, choices: ['heal_8pct_maxhp', 'mana_10pct_maxmana', 'extra_intel_1'] };
    }
    if (this.outcome === DUEL_OUTCOME.DEFEAT) return { ...base, intel: 1, choices: [] };
    return { ...base, intel: 0, choices: [] };
  }

  exit() {
    if (!TERMINAL_STATES.has(this.state)) return false;
    if (this.state === DUEL_STATE.EXIT) return false;
    this.state = DUEL_STATE.EXIT;
    return true;
  }

  // ── introspection ──────────────────────────────────────────────────────────

  _log(type, data = {}) { this.log.push({ type, ...data }); }

  snapshot() {
    const preview = this.previewSelection();
    return {
      state: this.state, outcome: this.outcome, round: this.round, seed: this.seed,
      practice: this.practice, heroId: this.heroId,
      opponent: this.opponent ? { id: this.opponent.id, name: this.opponent.name, assetRef: this.opponent.assetRef } : null,
      intentTrack: this.intentTrack,
      baseIntent: this.baseIntent,
      effectiveIntent: this.effectiveIntent,
      suppression: this.suppression,                         // carried INTO this round
      plannedNextSuppression: preview ? preview.nextSuppression : 0,
      player: { ...this.player }, enemy: { ...this.enemy },
      energy: this.energy, energyLeft: this.energyLeft,
      acceptsInput: this.acceptsInput,
      hand: this.hand.map((c, i) => ({
        index: i, id: c.id, name: c.name, energy: c.energy, effect: { ...c.effect },
        used: c.used, selected: this.selection.includes(i), selectable: this.canSelect(i),
      })),
      selection: [...this.selection],
      forfeitPending: this._pendingForfeit,
      dealSolvable: this.deal ? this.deal.solvable : null,
      planFailure: this.planFailure,
    };
  }
}

export { CARDS_BY_ID, HERO_IDS, DUEL_RULES };
