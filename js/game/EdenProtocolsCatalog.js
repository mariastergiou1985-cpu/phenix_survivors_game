// EDEN PROTOCOLS — card + opponent catalog.  MILESTONE A.1 (isolated prototype).
//
// Revised against EDEN_PROTOCOLS_MILESTONE_A1_SPEC.md. Declarative and immutable: no DOM, no
// canvas, no storage, no network. Card ids and hero ids are unchanged from Milestone A, so the
// art contract (assets/ui/protocols/cards/{card_id}.webp) needs no new slots.
//
// Effect keys:
//   d — damage dealt to the opponent this round
//   b — block applied against this round's incoming packet
//   h — interrupt, reduces this round's incoming packet
//
// A.1 resolution is a SIMULTANEOUS COMMITTED PACKET: both sides' numbers come from the same
// round and are applied together, so destroying the echo does not cancel its incoming damage.
// That rule lives in CyberDeckDuel.js; it is named here because the card values assume it.

// Prototype-safe maps. A plain object literal lets `signatures['constructor']` resolve through
// Object.prototype and read as a valid hero — the defect reported in review item 2.3. A
// null-prototype map cannot, and every public lookup below also checks an own key.
const nullMap = (obj) => Object.assign(Object.create(null), obj);

const deepFreeze = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
};

// ── Shared tactical cards (A.1 values) ───────────────────────────────────────
// Two cards per role now, so the hand's utility slot is no longer deterministic:
//   attack  pulse_shot / system_crash
//   defense firewall / tactical_relay
//   utility disrupt / surge          <- surge reclassified from attack, per spec
// Every shared card now carries some damage, so no slot is a dead draw.
const SHARED_CARDS = [
  { id: 'pulse_shot',     name: 'Pulse Shot',     energy: 1, role: 'attack',  effect: { d: 5 } },
  { id: 'system_crash',   name: 'System Crash',   energy: 2, role: 'attack',  effect: { d: 9 } },
  { id: 'firewall',       name: 'Firewall',       energy: 1, role: 'defense', effect: { d: 3, b: 6 } },
  { id: 'tactical_relay', name: 'Tactical Relay', energy: 1, role: 'defense', effect: { d: 4, b: 3 } },
  { id: 'disrupt',        name: 'Disrupt',        energy: 1, role: 'utility', effect: { d: 3, h: 4 } },
  { id: 'surge',          name: 'Surge',          energy: 2, role: 'utility', effect: { d: 7, b: 3 } },
];

// ── Signature cards — three per canonical hero, indexed by round (1..3) ─────
// A.2: Eddie's sig_riff_shield is D4+H4 (was D4+B6) — same id, name and art path. With
// SUPPRESSION, interrupt is no longer a synonym for block, and Eddie is the carry hero.
// Skeleton keeps D4+B3 and Phasewalker keeps D4+H3, so the two now diverge.
// A.1 changes: every round-2 signature now carries damage as well as mitigation (it was the
// pure-block round-2 cards that starved four heroes in the Milestone A measurement), plus four
// non-round-2 adjustments: bone_shockwave D10, lightning_chain D9+H2, orbital_katana D9+B2,
// cataclysm_pulse D7+H2. Energy costs are unchanged throughout.
const SIGNATURE_BY_HERO = nullMap({
  skeleton_warrior: [
    { id: 'sig_marrow_pulse',       name: 'Marrow Pulse',       energy: 1, effect: { d: 4, b: 3 } },
    { id: 'sig_ossuary_shell',      name: 'Ossuary Shell',      energy: 1, effect: { d: 4, b: 6 } },
    { id: 'sig_bone_shockwave',     name: 'Bone Shockwave',     energy: 2, effect: { d: 10 } },
  ],
  taekwondo_girl: [
    { id: 'sig_crescent_dash',      name: 'Crescent Dash',      energy: 1, effect: { d: 5 } },
    { id: 'sig_reflex_step',        name: 'Reflex Step',        energy: 1, effect: { d: 4, b: 5 } },
    { id: 'sig_lightning_chain',    name: 'Lightning Chain',    energy: 2, effect: { d: 9, h: 2 } },
  ],
  cyber_arm_hero: [
    { id: 'sig_flame_arc',          name: 'Flame Arc',          energy: 1, effect: { d: 5 } },
    { id: 'sig_heat_shield',        name: 'Heat Shield',        energy: 1, effect: { d: 4, b: 6 } },
    { id: 'sig_overdrive_beam',     name: 'Overdrive Beam',     energy: 2, effect: { d: 10 } },
  ],
  brawler_warrior: [
    { id: 'sig_rage_strike',        name: 'Rage Strike',        energy: 1, effect: { d: 6 } },
    { id: 'sig_iron_stance',        name: 'Iron Stance',        energy: 1, effect: { d: 4, b: 6 } },
    { id: 'sig_rage_burst',         name: 'Rage Burst',         energy: 2, effect: { d: 9, b: 2 } },
  ],
  assassin_clone: [
    { id: 'sig_precision_strike',   name: 'Precision Strike',   energy: 1, effect: { d: 5 } },
    { id: 'sig_shadow_reposition',  name: 'Shadow Reposition',  energy: 1, effect: { d: 4, b: 4, h: 2 } },
    { id: 'sig_phantom_strike',     name: 'Phantom Strike',     energy: 2, effect: { d: 9 } },
  ],
  japan_phasewalker: [
    { id: 'sig_emp_shockwave',      name: 'EMP Shockwave',      energy: 1, effect: { d: 4, h: 3 } },
    { id: 'sig_glitch_dash',        name: 'Glitch Dash',        energy: 1, effect: { d: 4, b: 6 } },
    { id: 'sig_digital_singularity',name: 'Digital Singularity',energy: 2, effect: { d: 10 } },
  ],
  euclid_vector: [
    { id: 'sig_toxic_sniper',       name: 'Toxic Sniper',       energy: 1, effect: { d: 5 } },
    { id: 'sig_plague_trail',       name: 'Plague Trail',       energy: 1, effect: { d: 4, h: 4 } },
    { id: 'sig_orbital_katana',     name: 'Orbital Katana',     energy: 2, effect: { d: 9, b: 2 } },
  ],
  oni_cataclysm_protocol: [
    { id: 'sig_cataclysm_pulse',    name: 'Cataclysm Pulse',    energy: 2, effect: { d: 7, h: 2 } },
    { id: 'sig_cataclysm_guard',    name: 'Cataclysm Guard',    energy: 1, effect: { d: 4, b: 6 } },
    { id: 'sig_quad_laser_array',   name: 'Quad Laser Array',   energy: 2, effect: { d: 10 } },
  ],
  eddie: [
    { id: 'sig_red_thunder',        name: 'Red Thunder',        energy: 1, effect: { d: 5 } },
    { id: 'sig_riff_shield',        name: 'Riff Shield',        energy: 1, effect: { d: 4, h: 4 } },
    { id: 'sig_last_riff',          name: 'Last Riff',          energy: 2, effect: { d: 10 } },
  ],
  dimis_kickboxer: [
    { id: 'sig_plasma_gauntlet',    name: 'Plasma Gauntlet',    energy: 1, effect: { d: 5 } },
    { id: 'sig_ironframe',          name: 'Ironframe',          energy: 1, effect: { d: 4, b: 6 } },
    { id: 'sig_cyber_angel_nova',   name: 'Cyber-Angel Nova',   energy: 2, effect: { d: 9, b: 1 } },
  ],
});

// ── Opponent echoes (A.1) ────────────────────────────────────────────────────
// Three genuinely distinct intent shapes: steady ramp, spike/lull/spike, and a hard escalation.
// assetRef names an EXISTING catalog entry; no filename is invented here. Normal boss patterns
// are untouched — these intents exist only inside the duel simulation.
const OPPONENTS = [
  { id: 'echo_ai_overlord',        name: 'AI Overlord',        assetRef: 'ai_overlord',        integrity: 32, intents: [7, 8, 9]   },
  { id: 'echo_cyber_serpent',      name: 'Cyber Serpent',      assetRef: 'cyber_serpent',      integrity: 32, intents: [10, 5, 10] },
  { id: 'echo_matrix_annihilator', name: 'Matrix Annihilator', assetRef: 'matrix_annihilator', integrity: 33, intents: [6, 9, 12]  },
];

export const DUEL_RULES = Object.freeze({
  rounds: 3,
  energyPerRound: 3,
  handSize: 4,
  maxCardsPerRound: 2,
  playerIntegrity: 15,      // A.1: was 24
  minCardEnergy: 1,
  maxCardEnergy: 2,
});

export const HERO_IDS = Object.freeze(Object.keys(SIGNATURE_BY_HERO));
const HERO_SET = new Set(HERO_IDS);

/** Canonical-roster membership. The only accepted way to validate a hero id. */
export function isHeroId(id) { return typeof id === 'string' && HERO_SET.has(id); }

export const EDEN_PROTOCOLS_CATALOG = deepFreeze({
  shared: SHARED_CARDS,
  signatures: SIGNATURE_BY_HERO,
  opponents: OPPONENTS,
  rules: DUEL_RULES,
});

// 6 shared + 30 signature = 36, on a null-prototype map so CARDS_BY_ID['toString'] is undefined.
export const CARDS_BY_ID = deepFreeze(
  [...SHARED_CARDS, ...HERO_IDS.flatMap((h) => SIGNATURE_BY_HERO[h])]
    .reduce((m, c) => { m[c.id] = c; return m; }, Object.create(null))
);

/** A card by id, or null. Own-key checked, so inherited names cannot resolve. */
export function cardById(id) {
  return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(CARDS_BY_ID, id))
    ? CARDS_BY_ID[id] : null;
}

/** Signature card for a hero in a 1-based round. Null for an unknown hero or out-of-range round. */
export function signatureFor(heroId, round) {
  if (!isHeroId(heroId)) return null;
  if (!Number.isInteger(round) || round < 1 || round > DUEL_RULES.rounds) return null;
  return SIGNATURE_BY_HERO[heroId][round - 1] || null;
}

/** Opponent by id, or null. */
export function opponentById(id) {
  return (typeof id === 'string' && OPPONENTS.find((o) => o.id === id)) || null;
}

/** Shared cards of one role, in catalog order. */
export function sharedByRole(role) {
  return SHARED_CARDS.filter((c) => c.role === role);
}

/** Short dynamic effect text, e.g. "DAMAGE 4 · BLOCK 6". Never a hardcoded mockup stat. */
export function effectText(card) {
  if (!card || !card.effect) return '';
  const e = card.effect, parts = [];
  if (e.d) parts.push(`DAMAGE ${e.d}`);
  if (e.b) parts.push(`BLOCK ${e.b}`);
  if (e.h) parts.push(`INTERRUPT ${e.h}`);
  return parts.join(' \u00b7 ');
}
