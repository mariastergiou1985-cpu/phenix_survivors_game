import { PlatformAchievements } from '../platform/PlatformAchievements.js?v=20260712370000';
import { FUSION_DEFS, FUSION_MAX_TIER, fusionCost } from './FusionCatalog.js?v=20260902070000';
export const META_UPGRADES = [
  { key: 'maxHp',        name: 'Max HP',        desc: '+10 max HP per level',              maxLevel: 5, baseCost: 10 },
  { key: 'moveSpeed',    name: 'Move Speed',     desc: '+5% movement speed per level',       maxLevel: 5, baseCost: 10 },
  { key: 'coreMagnet',   name: 'Core Magnet',    desc: '+10% pickup radius per level',       maxLevel: 5, baseCost: 10 },
  { key: 'coreCapacity', name: 'Nexus Capacity',  desc: '+1 Nexus charge capacity per level',  maxLevel: 3, baseCost: 20 },
  { key: 'pulseDamage',  name: 'Pulse Damage',   desc: '+1 projectile damage per level',     maxLevel: 5, baseCost: 10 },
  { key: 'firewall',     name: 'Firewall',       desc: '-2% contact damage per level',       maxLevel: 5, baseCost: 10 },
  // ── Upgrade Economy phase additions (save-compatible: unknown keys default to level 0) ──
  { key: 'combatCalibration', name: 'Combat Calibration', desc: '+0.5 shot damage per level',        maxLevel: 5, baseCost: 12 },
  { key: 'armorPlating',      name: 'Armor Plating',      desc: '-3% contact damage per level',       maxLevel: 5, baseCost: 12 },
  { key: 'manaCapacitor',     name: 'Mana Capacitor',     desc: '+10 max mana per level',             maxLevel: 5, baseCost: 12 },
  { key: 'xpUplink',          name: 'XP Uplink',          desc: '+5% XP gain per level',              maxLevel: 5, baseCost: 12 },
  { key: 'cacheScanner',      name: 'Cache Scanner',      desc: '+5% chance / level of a SECOND Endless cache bonus', maxLevel: 5, baseCost: 12 },
];

// Explicit per-level cost curves (steeper sink so a single run can't max everything).
const COST_5 = [25, 50, 90, 140, 220];  // 5-level upgrades
const COST_3 = [35, 90, 180];           // 3-level upgrades (e.g. Core Capacity)

export function upgradeCost(upg, level) {
  if (upg.flatCost) return upg.flatCost;   // synergy upgrades: flat cost per star (1000)
  if (upg.costTable) return upg.costTable[Math.min(level, upg.costTable.length - 1)];  // #78 skill-tree per-node curve
  const table = upg.maxLevel <= 3 ? COST_3 : COST_5;
  return table[Math.min(level, table.length - 1)];
}

// ─── #78 UNIVERSAL SKILL TREE — permanent, cross-character passives bought with Grid Cores.
// A real tree: tier-2 nodes stay LOCKED until their tier-1 `prereq` node is owned (level ≥ 1),
// tier-3 capstones until their tier-2 prereq is owned. Levels live in the SAME `levels` dict as
// META_UPGRADES (save-compatible; unknown keys default to 0). Effects applied in Game._applyMetaUpgrades.
export const SKILL_TREE = [
  // Φ11 rework — TACTICAL tree: decisions, information and run-changing capstones instead of
  // flat stat food. Keys are unchanged so existing saves keep their invested levels (respec exists).
  // Tier 1 — roots (no prereq)
  { key:'st_vitality', name:'Emergency Protocol', desc:'Hit below 30% HP → auto-shield 30% for 1s (CD 20/15/12/10/8s)', tier:1, prereq:null, maxLevel:5, costTable:[20,40,70,110,160] },
  { key:'st_power',    name:'Executioner Cache',  desc:'Enemies below 10/12/14/16/18% HP take DOUBLE damage from you', tier:1, prereq:null, maxLevel:5, costTable:[20,40,70,110,160] },
  { key:'st_agility',  name:'Adrenal Dash',       desc:'After a dash: +15% move speed for 1.5s (+0.3s per level)',     tier:1, prereq:null, maxLevel:5, costTable:[20,40,70,110,160] },
  // Tier 2 — require the matching tier-1 root
  { key:'st_fortress',   name:'Guardian Info-Link',  desc:'Enemy HP bars always visible + elite/boss threat marks · +2% armor/lvl', tier:2, prereq:'st_vitality', maxLevel:3, costTable:[60,120,200] },
  { key:'st_overcharge', name:'Overload Window',     desc:'Casting Q or E grants +8% fire rate per level for 3s',                   tier:2, prereq:'st_power',    maxLevel:3, costTable:[60,120,200] },
  { key:'st_momentum',   name:'Scavenger Doctrine',  desc:'+10%/lvl pickup magnet on EVERYTHING · health cells heal +5%/lvl more',  tier:2, prereq:'st_agility',  maxLevel:3, costTable:[60,120,200] },
  // Tier 3 — capstones
  { key:'st_ascendant',   name:'Phoenix Vow',     desc:'Once per run: a killing blow leaves you at 1 HP + 2s immunity (L2: also heal 25%)', tier:3, prereq:'st_fortress',   maxLevel:2, costTable:[150,300] },
  { key:'st_annihilator', name:'Apex Ultimatum',  desc:'Your ULTIMATE deals +10% damage per level (stacks with amulets)',                   tier:3, prereq:'st_overcharge', maxLevel:2, costTable:[150,300] },
];

// ─── Character Weapon Synergy meta-upgrades (5★, flat 1000 Grid Cores per star) ───────────────
// A deep late-game Grid-Core sink, rendered on a separate SYNERGY tab of the Upgrades screen.
// Save-compatible: levels live in the SAME `levels` dict as META_UPGRADES; unknown keys default to
// 0 on load, so old saves are untouched. `char`/`charName` tie each synergy to a playable character;
// `lockedUntil` (a protocolUnlock id) keeps a synergy LOCKED until that character is unlocked (Oni),
// so this never exposes or free-unlocks a locked character.
export const SYNERGY_UPGRADES = [
  { key: 'syn_storm_conductor',   name: 'Storm Conductor ★',        char: 'skeleton_warrior',        charName: 'Skeleton Warrior', desc: '+mark duration & burst damage',   maxLevel: 5, flatCost: 1000 },
  { key: 'syn_furnace_chains',    name: 'Furnace Chains ★',         char: 'cyber_arm_hero',          charName: 'Cyber Arm Hero',   desc: '+burn duration & bonus damage',   maxLevel: 5, flatCost: 1000 },
  { key: 'syn_crescent_tide',     name: 'Crescent Tide Combo ★',    char: 'taekwondo_girl',          charName: 'Neon Taekwondo',   desc: '+splash radius & mana gain',      maxLevel: 5, flatCost: 1000 },
  { key: 'syn_rift_rebound',      name: 'Rift Rebound ★',           char: 'brawler_warrior',         charName: 'Brawler Warrior',  desc: '+rift burst radius & damage',     maxLevel: 5, flatCost: 1000 },
  { key: 'syn_plasma_execution',  name: 'Plasma Execution Loop ★',  char: 'assassin_clone',          charName: 'Assassin Clone',   desc: '+execution damage & uptime',      maxLevel: 5, flatCost: 1000 },
  { key: 'syn_toxic_geometry',    name: 'Toxic Geometry ★',         char: 'euclid_vector',           charName: 'Euclid Vector',    desc: '+poison tick & mark duration',    maxLevel: 5, flatCost: 1000 },
  { key: 'syn_cataclysm_chain',   name: 'Cataclysm Chain Reaction ★', char: 'oni_cataclysm_protocol', charName: 'Oni Cataclysm',  desc: '+4% Protocol 0 detonation per star', maxLevel: 5, flatCost: 1000, lockedUntil: 'oni_cataclysm_protocol' },
  { key: 'syn_red_thunder',       name: 'Red Thunder Resonance ★',   char: 'eddie',                  charName: 'Eddie',            desc: '+4% chain arc chance & +6% bolt damage per star', maxLevel: 5, flatCost: 1000, lockedUntil: 'eddie' },
  { key: 'syn_phase_companion',   name: 'Phase Overload Matrix ★',  char: 'japan_phasewalker',       charName: 'Japan Phasewalker', desc: '+phase-shard damage & void-shard resonance per star', maxLevel: 5, flatCost: 1000 },
  { key: 'syn_gauntlet_resonance', name: 'Resonance Plasma Gauntlets ★', char: 'dimis_kickboxer',       charName: 'Dimi Kickboxer',    desc: '+Cyber-Gauntlet Shockwave radius, damage & cadence per star', maxLevel: 5, flatCost: 1000 },
];

// Secret unlock flags — set on a victory, persisted in localStorage, read by the
// Victory screen and Character Select. Additive: never gates existing progression.
export const UNLOCK_KEYS = [
  'log_1985',
  'log_1983',
  'golden_skeleton_warrior',
  'dark_cyber_arm_hero',
  'grandmaster_dojang_girl',
  'log_1997',   // Endless-only LOG that unlocks the Brawler Warrior secret outfit
  'log_1998',   // Assassin Clone secret outfit (LOG #1998). Reserved key — stays LOCKED for now
  // ── BROKEN ARCHIVE — Chaos lore earned by FAILING. Text only: these keys unlock archive
  // entries in the LORE tab and nothing else. No outfit, no currency, no stat, no gameplay.
  'ba_cold_open',        // died in Chaos inside the first 3:00
  'ba_still_standing',   // died in Chaos with a Mega Titan still alive on the field
  'ba_long_silence',     // survived 10:00 in Chaos without destroying a single Mega Titan
  'ba_broken_word',      // ended a Chaos run with its contract unfulfilled
  'ba_the_bargain',      // died in Chaos after sealing a corrupted pact
  'ba_unfinished',       // died in Chaos with a Mega Titan still active (companion to C2)
  // ── CHAOS SIGILS — cosmetic marks for HOW a Chaos run was played. Like the archive keys
  // above they are inert: read only by the CHAOS tab and the character card. No stat, no
  // currency, no outfit, no gameplay effect of any kind.
  'sg_titanbreaker',     // destroyed all four Mega Titans in one Chaos run
  'sg_unbroken',         // reached 10:00 in Chaos without taking a single CHAOS PULSE
  'sg_apex',             // cleared a Boss Rush in Chaos
  'sg_pactbound',        // sealed three corrupted pacts in one Chaos run
  'sg_lawless',          // survived 12:00 in Chaos with NO LAW active
  'sg_centurion',        // 1,000 kills in a single Chaos run
  'sg_full_roster',      // logged a Chaos rank with all ten characters
  'sg_iron_will',        // reached 15:00 in Chaos without spending a single Phoenix revive
  'sg_archivist',        // recovered all three Broken Archive entries
  'sg_reliquary',        // owns all four Mega Titan relics
  'sg_platinum',         // earned PLATINUM with any character
  'sg_chronicler',       // filled the Chaos Ledger to its full 20 runs
];

// Equippable outfits per base character. `default` is always available; `secret` reuses the
// EXISTING Easter-Egg unlock flags + secret-skin assets (no new keys/assets invented).
// Cosmetic only — outfits change the sprite path, never stats/weapons/balance.
// SECRET SKINS THE PLAYER NEVER REQUESTED. One list, exported, so the reward pool, the persistence
// sweep in _load() and the three UI strips that hide them cannot drift apart — which is exactly how
// a skin came to be announced by the Null Cache and deleted on the next launch. Membership here is
// a display/reward decision only: it changes no unlock requirement and no reward rate.
export const RETIRED_SECRET_SKINS = new Set(['toxic_overload', 'null_walker', 'crimson_oni']);
// Bumped only if that list ever changes and the sweep needs to run once more.
const SECRET_SKIN_LOCK_VERSION = 1;

export const CHARACTER_OUTFITS = {
  skeleton_warrior: {
    default: { name: 'Default', asset: 'assets/characters/skeleton_warrior.png' },
    secret:  { name: 'Cyber Skeleton Warrior', asset: 'assets/unlocks/secret_skins/cyber_skeleton_warrior_secret.png', unlockKey: 'golden_skeleton_warrior' },
  },
  taekwondo_girl: {
    default: { name: 'Default', asset: 'assets/characters/taekwondo_girl.png' },
    secret:  { name: 'Grandmaster Dojang Girl', asset: 'assets/unlocks/secret_skins/cyber_dojang_girl_secret.png', unlockKey: 'grandmaster_dojang_girl' },
  },
  cyber_arm_hero: {
    default: { name: 'Default', asset: 'assets/characters/cyber_arm_hero.png' },
    secret:  { name: 'Neon Cyber Arm Hero', asset: 'assets/unlocks/secret_skins/neon_cyber_arm_hero_secret.png', unlockKey: 'dark_cyber_arm_hero' },
  },
  // Brawler Warrior secret outfit — Endless-only, gated on the LOG #1997 flag (unlock key log_1997).
  // Internal outfit identity is brawler_warrior_log1997; the unlock flag stays log_1997 for save clarity.
  brawler_warrior: {
    default: { name: 'Default', asset: 'assets/characters/brawler_warrior.png' },
    secret:  { name: 'LOG #1997 Brawler', asset: 'assets/unlocks/secret_skins/brawler_warrior_log1997_secret.png', unlockKey: 'log_1997' },
  },
  // Assassin Clone secret outfit — LOG #1998 (Phantom Assassin). Gated on the log_1998 flag,
  // which has no in-game grant, so it stays LOCKED (preview only). A future Chaos Mode /
  // Assassin condition may set log_1998.
  assassin_clone: {
    default: { name: 'Default', asset: 'assets/characters/assassin_clone.png' },
    secret:  { name: 'LOG #1998 — Phantom Assassin', asset: 'assets/unlocks/secret_skins/assassin_clone_log1998_secret.png', unlockKey: 'log_1998' },
  },
  // Endless-tier secret outfits — palette-signature variants, survival-gated in Endless
  // (same pattern as LOG #1997/#1998: unlock flags granted in Game.js _updateEliteWaves).
  euclid_vector: {
    default: { name: 'Default', asset: 'assets/characters/endless/euclid_vector.png' },
    secret:  { name: 'Toxic Overload Euclid', asset: 'assets/unlocks/secret_skins/euclid_vector_toxic_overload_secret.png', unlockKey: 'toxic_overload' },
  },
  japan_phasewalker: {
    default: { name: 'Default', asset: 'assets/characters/endless/japan_phasewalker.png' },
    secret:  { name: 'Null Walker Phasewalker', asset: 'assets/unlocks/secret_skins/japan_phasewalker_null_walker_secret.png', unlockKey: 'null_walker' },
  },
  oni_cataclysm_protocol: {
    default: { name: 'Default', asset: 'assets/characters/endless/oni_cataclysm_protocol.png' },
    secret:  { name: 'Crimson Protocol Oni', asset: 'assets/unlocks/secret_skins/oni_cataclysm_crimson_secret.png', unlockKey: 'crimson_oni' },
  },
  // Eddie — default outfit only (no secret skin yet; PF-gated via PF_CHARACTER_COSTS).
  eddie: {
    default: { name: 'Default', asset: 'assets/characters/eddie_thunder_guitar.png' },
  },
  dimis_kickboxer: {
    default: { name: 'Default', asset: 'assets/characters/dimis_kickboxer.png' },
  },
};

// Endless-only achievement milestones. Each `test` is a PURE read-only predicate over a
// finished-run stats snapshot { time (s), level, score, combo, cores } — it never mutates
// game state. Recognition only: no rewards, no stat bonuses. Persisted in `phenix_meta`.
// Each entry also carries its Achievement Protocol (auto-active passive, Endless-only) and
// Achievement Card (special Endless-only upgrade card) reward metadata. These strings are
// DISPLAY ONLY — the actual effects live in Game.js (protocols) / Upgrades.js (cards), all
// gated to Endless. Rewards derive from the same `achievements` unlock flag → no save migration.
export const ENDLESS_ACHIEVEMENTS = [
  { id: 'first_endless',   name: 'FIRST ENDLESS RUN', desc: 'Finish one Endless run',       test: ()  => true,
    protocolName: 'Endless Initiate Protocol', protocolEffect: '+5% XP gain',
    cardName: 'Endless Spark', cardEffect: '+8% XP gain per level' },
  { id: 'endless_survivor', name: 'ENDLESS SURVIVOR',  desc: 'Survive 15:00 in Endless',     test: (s) => s.time  >= 15 * 60,
    protocolName: 'Survivor Core Protocol', protocolEffect: '+5% max HP',
    cardName: 'Survivor Plating', cardEffect: '+8% max HP per level' },
  { id: 'grid_legend',     name: 'GRID LEGEND',        desc: 'Survive 20:00 in Endless',     test: (s) => s.time  >= 20 * 60,
    protocolName: 'Grid Stabilizer Protocol', protocolEffect: '+1 Nexus charge capacity',
    cardName: 'Grid Stabilizer', cardEffect: '-5% Nexus charge decay / level (capped)' },
  { id: 'level_breaker',   name: 'LEVEL BREAKER',      desc: 'Reach Level 30 in Endless',    test: (s) => s.level >= 30,
    protocolName: 'Weapon Evolution Protocol', protocolEffect: 'Your mastery cards appear more often',
    cardName: 'Evolution Algorithm', cardEffect: 'Even better mastery-card odds / level' },
  { id: 'score_hunter',    name: 'SCORE HUNTER',       desc: 'Reach 50,000 score in Endless', test: (s) => s.score >= 50000,
    protocolName: 'Damage Uplink Protocol', protocolEffect: '+5% damage vs normal enemies',
    cardName: 'Damage Uplink', cardEffect: '+6% damage per level' },
  { id: 'combo_master',    name: 'COMBO MASTER',       desc: 'Reach combo x100 in Endless',  test: (s) => s.combo >= 100,
    protocolName: 'Combo Surge Protocol', protocolEffect: '+5% dmg at combo x50, +8% at x100',
    cardName: 'Combo Overdrive', cardEffect: 'Stronger high-combo damage / level' },
  { id: 'core_defender',   name: 'CORE DEFENDER',      desc: 'Secure 25 cores in Endless',   test: (s) => s.cores >= 25,
    protocolName: 'Nexus Defender Protocol', protocolEffect: '+1 Nexus charge capacity',
    cardName: 'Core Magnetizer', cardEffect: '+1 Nexus charge capacity per level' },

  // ── Phase 2: extended high-milestone ladder. Purely additive — unknown ids default to false on
  // load and the idempotent PF backfill pays them out automatically, so existing saves are safe. ──
  { id: 'endless_titan',   name: 'ENDLESS TITAN',     desc: 'Survive 25:00 in Endless',       test: (s) => s.time  >= 25 * 60,
    protocolName: 'Titan Reactor Protocol', protocolEffect: '+10% fire rate',
    cardName: 'Overclocked Core', cardEffect: '+20% fire rate & +10% projectile speed / level' },
  { id: 'score_legend',    name: 'SCORE LEGEND',      desc: 'Reach 150,000 score in Endless',  test: (s) => s.score >= 150000,
    protocolName: 'Titan Plating Protocol', protocolEffect: '+10% max HP',
    cardName: 'Titan Plating', cardEffect: '+60 max HP / level' },
  { id: 'level_ascendant', name: 'LEVEL ASCENDANT',   desc: 'Reach Level 45 in Endless',       test: (s) => s.level >= 45,
    protocolName: 'Nexus Capacitor Protocol', protocolEffect: '+15% max mana',
    cardName: 'Nexus Capacitor', cardEffect: '+40 max mana / level (faster ultimates)' },
  { id: 'combo_god',       name: 'COMBO GOD',         desc: 'Reach combo x250 in Endless',     test: (s) => s.combo >= 250,
    protocolName: 'Hyper Mobility Protocol', protocolEffect: '+8% move speed',
    cardName: 'Hyper Mobility', cardEffect: '+12% move speed / level' },
  { id: 'core_warden',     name: 'CORE WARDEN',       desc: 'Secure 60 cores in Endless',      test: (s) => s.cores >= 60,
    protocolName: 'Core Hoarder Protocol', protocolEffect: '+1 Nexus charge capacity',
    cardName: 'Core Hoarder', cardEffect: '+2 Nexus charge capacity' },
];

// ─── Protocol Fragments (PF) — Phase 1 ──────────────────────────────────────────
// A SEPARATE, rare Endless progression currency (NOT Grid Credits). Earned one-time from
// Endless achievements; spent to unlock future Endless characters. All payout/cost numbers
// live here (single source of truth — no scattered magic numbers).
//
// Payout per achievement, scaled by difficulty (intro/easy=1, medium/hard=2, elite=3):
export const PF_PAYOUTS = {
  first_endless:    1,   // finish one Endless run        (intro)
  core_defender:    1,   // secure 25 cores               (easy)
  endless_survivor: 2,   // survive 15:00                 (medium)
  score_hunter:     2,   // 50,000 score                  (medium)
  grid_legend:      2,   // survive 20:00                 (hard)
  combo_master:     3,   // combo x100                    (hard)
  level_breaker:    3,   // reach Level 30                (hard)
  // Phase 2 high-milestone payouts — kept at 1 PF each so PF stays a RARE currency and existing
  // character-unlock pacing is barely shifted (the weighty Endless cards are the main reward).
  endless_titan:    1,   // survive 25:00                 (hard)
  score_legend:     1,   // 150,000 score                 (hard)
  level_ascendant:  1,   // reach Level 45                (elite)
  combo_god:        1,   // combo x250                    (elite)
  core_warden:      1,   // secure 60 cores               (medium-hard)
};
// Sum of ALL payouts (currently 19 = Phase 1 [14] + Phase 2 [5]). Computed, not hard-coded, so it
// stays correct if the table changes. This is the denominator for the "X / 19" progression display.
export const PF_TOTAL_OBTAINABLE = Object.values(PF_PAYOUTS).reduce((a, b) => a + b, 0);

// Future Endless-character unlock costs. Progression targets (of the 14 total):
//   Japan Phasewalker 8 = 57% · Euclid Vector 10 = 71% · Oni Cataclysm 14 = 100%.
// Campaign stage-gated unlock ladder (PHENIX_DESIGN_DECISIONS A1): Skeleton is the starter; one
// character unlocks per stage cleared; Eddie + Japan Phasewalker unlock after the FINAL stage
// (all cleared). Order confirmed with Maria. Extracted 2026-08-03 so the Character-Select UI can
// SHOW each requirement from the SAME source isCharacterUnlocked enforces — never a second copy.
// Returns the required stagesCleared count, or null for unmapped characters (always unlocked).
export function characterStageRequirement(characterId, totalStages) {
  const REQ = {
    skeleton_warrior:       0,
    taekwondo_girl:         1,
    cyber_arm_hero:         2,
    brawler_warrior:        3,
    assassin_clone:         4,
    euclid_vector:          5,
    oni_cataclysm_protocol: 6,
    eddie:                  totalStages,   // 7 → after FINAL (all stages cleared)
    japan_phasewalker:      totalStages,   // #74 restored — unlocks after the FINAL stage (bonus glitch-walker)
  };
  const req = REQ[characterId];
  return req == null ? null : req;
}

export const PF_CHARACTER_COSTS = {
  // Characters no longer unlock via Protocol Fragments — they unlock through campaign stage
  // progression (see MetaProgress.isCharacterUnlocked). Kept as an empty map so existing
  // references (protocolUnlockCost, _pfUnlockCharacterRect) resolve to "no PF path".
};

// ─── Protocol Fragment unlock cards (permanent meta-upgrades, bought with spendable PF) ─────────
// SEPARATE from Oni character unlock (PF_CHARACTER_COSTS) and from the PF payout ledger. Each card
// is a one-time permanent purchase saved in MetaProgress.protocolCards. `comingSoon` cards are shown
// but cannot be bought (no spend path) until their system is wired. Runtime effects live in Game.js.
export const PROTOCOL_CARDS = [
  { id: 'elite_arsenal',        name: 'Elite Arsenal Protocol',     cat: 'ENEMY',   cost: 2, desc: 'Endless elites gain stronger projectile pressure.' },
  { id: 'blood_path',           name: 'Blood Path Protocol',        cat: 'ENEMY',   cost: 3, desc: 'Boss corruption trails hit harder & linger longer.' },
  { id: 'predator_aim',         name: 'Predator Aim Protocol',      cat: 'ENEMY',   cost: 2, desc: 'Enemy & boss aim improves (still dodgeable).' },
  { id: 'armored_swarm',        name: 'Armored Swarm Protocol',     cat: 'ENEMY',   cost: 2, desc: 'Endless enemy HP scaling is slightly tougher.' },
  { id: 'lightning_plus',       name: 'Lightning Storm+',           cat: 'WEATHER', cost: 2, desc: 'Lightning Storm lasts longer.' },
  { id: 'lava_plus',            name: 'Lava Rain+',                 cat: 'WEATHER', cost: 2, desc: 'Lava Rain lasts longer.' },
  { id: 'airstrike_plus',       name: 'Airstrike+',                 cat: 'WEATHER', cost: 2, desc: 'Airstrike fires a larger salvo (fair aim kept).' },
  { id: 'frozen_sleet',         name: 'Frozen Sleet Storm+',        cat: 'WEATHER', cost: 2, desc: 'Endless/Chaos hazard: Frozen Sleet Storm holds you frozen ~2s longer.' },
  { id: 'elemental_mastery',    name: 'Elemental Mastery',          cat: 'PLAYER',  cost: 3, desc: 'Stronger elemental bursts (boss-capped).' },
  { id: 'fusion_mastery',       name: 'Fusion Mastery',             cat: 'PLAYER',  cost: 4, desc: 'Stronger fusion damage & radius (boss-capped).' },
  { id: 'ult_infusion_mastery', name: 'Ult Infusion Mastery',       cat: 'PLAYER',  cost: 4, desc: 'Bigger Forbidden Ultimate Infusion nova.' },
  { id: 'synergy_mastery',      name: 'Character Synergy Mastery',  cat: 'PLAYER',  cost: 3, desc: 'Stronger synergy bursts (boss-capped).' },
  { id: 'phoenix_revival',      name: 'Phoenix Revival Protocol',   cat: 'PLAYER',  cost: 5, desc: '+1 Phoenix revive per run with massive HP/mana recovery.', icon: 'assets/ui/protocols/phoenix_revival_protocol.png' },
];
export const PROTOCOL_CARD_BY_ID = Object.fromEntries(PROTOCOL_CARDS.map(c => [c.id, c]));


// ─── Null Relics V1 ─────────────────────────────────────────────────────────
// GRID FORGE exchange rate: Cores(grids) spent per 1 Protocol Fragment forged.
// Derived, not guessed — see qa_reports/ECONOMY_MATH.md. Break-even for finishing all
// content is 6.63 grids per PF; real income is ~37, so the excess is ~30.5 grids per PF.
// 30 absorbs that excess almost exactly, leaving PF rare (10 would collapse a 179-run
// grind to 63 and was rejected as too generous).
export const GRID_TO_PF_RATE = 30;

export const RELIC_FRAGMENT_COST = 25;   // flat fragment cost per relic (Maria's economy: 25 PF each)
export const RELIC_GRID_COST     = 250;  // flat grid (credits) cost per relic (Maria's economy: 250 grids each)

// Maria 2026-07-18: COLLECTIBLES (achievement protocol+card) and BOSS ECHO passives are no
// longer free-on-milestone — the milestone makes them AVAILABLE, activating the effect costs
// BOTH currencies (fragments AND grids), scaled under the 25/250 relic anchor.
export const COLLECTIBLE_FRAGMENT_COST = 10;   // activate an earned collectible (protocol + card)
export const COLLECTIBLE_GRID_COST     = 150;
export const ECHO_FRAGMENT_COST        = 8;    // activate an archived boss-echo passive
export const ECHO_GRID_COST            = 120;
export const RELIC_DEFS = [
  { id:'eden_core_fragment',   name:'Eden Core Fragment',   type:'universal',  cost:5,
    effect:'Every boss kill this run grants +15 bonus XP.',
    req:null, reqChar:null },
  { id:'null_battery',         name:'Null Battery',         type:'universal',  cost:4,
    effect:'Q and E ability cooldowns recharge 8% faster.',
    req:null, reqChar:null },
  { id:'broken_halo',          name:'Broken Halo',          type:'universal',  cost:5,
    effect:'Once per run, death is refused: revive at 25% HP with brief invulnerability.',
    req:null, reqChar:null },
  { id:'blacknet_coupon',      name:'Blacknet Coupon',      type:'universal',  cost:4,
    effect:'First level-up screen each run grants 1 extra reroll.',
    req:null, reqChar:null },
  { id:'null_riff_capacitor',  name:'Null Riff Capacitor',  type:'character',  cost:6,
    effect:'Eddie: dash note clouds last 3.2s and tick for 12. Solo Red Thunder bolts +10% damage.',
    req:null, reqChar:'eddie' },
  { id:'serpent_ember_coil',   name:'Serpent Ember Coil',   type:'boss',       cost:6,
    effect:'Dash leaves a 1.5s ember trail. Enemies touching it take burn damage.',
    req:'cyberSerpent', reqChar:null },
  { id:'dragon_cryo_heart',    name:'Dragon Cryo Heart',    type:'boss',       cost:8,
    effect:'Every 30s, your next hit calls a cryo shard on the target.',
    req:'cyberDragon', reqChar:null },
  { id:'oni_blood_circuit',    name:'Oni Blood Circuit',    type:'character',  cost:6,
    effect:'When Oni uses Ultimate, nearby enemies are marked for 5s: +15% damage.',
    req:null, reqChar:'oni_cataclysm_protocol' },
  { id:'dimi_cyber_relic',     name:"Dimi's Cyber-Relic",   type:'character',  cost:6,
    effect:'Dimi: heavier cyber-gauntlet strikes (+2 projectile damage) and +5% armor plating.',
    req:null, reqChar:'dimis_kickboxer' },
  { id:'crescent_soul_bead',   name:'Crescent Soul Bead',   type:'character',  cost:6,
    effect:'Every 7th Spirit Kick pierces +2 extra enemies and creates a shockwave.',
    req:null, reqChar:'taekwondo_girl' },
  { id:'null_venom_chamber',   name:'Null Venom Chamber',   type:'character',  cost:7,
    effect:'When you take a hit, release a poison cloud that damages nearby enemies over time.',
    req:null, reqChar:'euclid_vector' },
  { id:'ossuary_marrow',       name:'Ossuary Marrow',       type:'character',  cost:6,
    effect:'Skeleton: marrow-charged strikes (+0.5 Pulse Damage) and +5% Max HP.',
    req:null, reqChar:'skeleton warrior' },
  { id:'overheat_regulator',   name:'Overheat Regulator',   type:'character',  cost:6,
    effect:'Cyber Arm: regulated overdrive (+0.5 Pulse Damage) and +3% fire rate.',
    req:null, reqChar:'cyber arm hero' },
  { id:'seismic_knuckle',      name:'Seismic Knuckle',      type:'character',  cost:6,
    effect:'Brawler: +0.4 Pulse Damage and -3% contact damage taken.',
    req:null, reqChar:'brawler warrior' },
  { id:'null_shard_loop',      name:'Null Shard Loop',      type:'character',  cost:6,
    effect:'Phasewalker: Q/E recharge 6% faster and +2% move speed.',
    req:null, reqChar:'japan phasewalker' },
  { id:'rush_titan_pact',      name:'Titan Pact',           type:'arena',      cost:12,
    effect:'BOSS RUSH: every Titan pays DOUBLE Fragments — but all Titans gain +25% HP.',
    req:null, reqChar:null },
  { id:'rush_glass_vow',       name:'Glass Vow',            type:'arena',      cost:10,
    effect:'BOSS RUSH: +1.0 Pulse Damage while the rush runs — but you take +25% damage inside it.',
    req:null, reqChar:null },
  { id:'mirror_kill_protocol', name:'Mirror Kill Protocol', type:'character',  cost:8,
    effect:'When a clone expires, it releases a shadow slash. 3+ hits refunds 20 mana.',
    req:null, reqChar:'assassin_clone' },
  // ─── Chaos Mega Titan reward relics (earned by defeating each Titan in Chaos) ──
  { id:'overlord_prism_array',   name:"Overlord's Prism Array",   type:'boss', cost:8,
    effect:'Orbiting drones fire Plasma-White laser beams that pierce the swarm.',
    req:'titan_overlord', reqChar:null },
  { id:'leviathan_nanite_core',  name:"Leviathan's Nanite Core",  type:'boss', cost:8,
    effect:'Enemies that die release Toxic-Cyan nanites that spread damage-over-time.',
    req:'titan_leviathan', reqChar:null },
  { id:'emperor_singularity_edge', name:"Emperor's Singularity Edge", type:'boss', cost:8,
    effect:'Every few attacks open a miniature Amber-Gold black hole that pulls enemies in.',
    req:'titan_emperor', reqChar:null },
  { id:'tyrant_antimatter_battery', name:"Tyrant's Anti-Matter Battery", type:'boss', cost:8,
    effect:'Drop below 30% HP: call in a barrage of anti-matter carpet-bombing missiles.',
    req:'titan_tyrant', reqChar:null },
  // ─── MILESTONE 2 / Slice B — Act 1 STAGE BOSS reward relics ───────────────
  // One per selectable biome, earned by defeating that biome's stage boss in Act 1.
  // `req` is the same boss-kill key the stage boss records, so these follow the EXISTING
  // type:'boss' + req: gating model — no second progression system. Two more stage rewards
  // (serpent_ember_coil / dragon_cryo_heart) already existed above and are reused as-is.
  { id:'neon_defector_core',    name:'Defector Core',        type:'boss', cost:6,
    effect:'Arc-circuit overclock: +0.5 Pulse Damage and +3% fire rate.',
    req:'mech', reqChar:null },
  { id:'annihilator_forge_plate', name:'Forge Plate',        type:'boss', cost:7,
    effect:'Industrial plating: +6% Max HP and 6% less contact damage taken.',
    req:'annihilator', reqChar:null },
  { id:'titan_orbital_gyro',    name:'Orbital Gyro',         type:'boss', cost:7,
    effect:'Zero-g stabilizer: +6% move speed and Q/E recharge 6% faster.',
    req:'titan', reqChar:null },
  { id:'bloodfang_wastes_fang', name:'Wastes Fang',          type:'boss', cost:6,
    effect:'Scavenger instinct: +12% XP from every source.',
    req:'bloodfang', reqChar:null },
  // ─── Arena-Specific Relics (NULL BREACH ARENA) ───────────────────────────
  { id:'breach_crown',       name:'Breach Crown',       type:'arena',     cost:7,
    effect:'Complete NULL BREACH ARENA without EDEN CORE rescue: gain +0.5 Pulse Damage for the rest of the run.',
    req:'null_breach_cleared', reqChar:null },
  { id:'second_signal_debt', name:'Second Signal Debt', type:'arena',     cost:5,
    effect:'If EDEN CORE rescues you inside NULL BREACH ARENA: gain a 6-second protective shield on extraction.',
    req:'arena_rescue_used',   reqChar:null },
  { id:'elite_signal_core',  name:'Elite Signal Core',  type:'arena',     cost:6,
    effect:'Arena elite kills pay +30 bonus score each.',
    req:'arena_elite_3',       reqChar:null },
];

// ─── AMULETS (Maria's art, assets/amulets/) ────────────────────────────────────
// One per character. Purchased with Protocol FRAGMENTS only (never Grid Credits).
// Owning a character's amulet empowers that character's SPACE ULTIMATE (+30% damage,
// applied at every ult damage hook via Game._amuletUltMult). Permanent, one-time buys.
export const AMULET_DEFS = [
  { id: 'amulet_skeleton',    char: 'skeleton_warrior',       charName: 'Cyber Skeleton',   name: 'Ossuary Sigil',      sprite: 'assets/amulets/amulet_skeleton.png',    cost: 110, creditCost: 2500 },
  { id: 'amulet_taekwon',     char: 'taekwondo_girl',         charName: 'Neon Taekwondo',   name: 'Afterimage Charm',   sprite: 'assets/amulets/amulet_taekwon.png',     cost: 110, creditCost: 2500 },
  { id: 'amulet_cyber',       char: 'cyber_arm_hero',         charName: 'Cyber Arm Hero',   name: 'Railgun Core',       sprite: 'assets/amulets/amulet_cyber.png',       cost: 110, creditCost: 2500 },
  { id: 'amulet_assasin',     char: 'assassin_clone',         charName: 'Assassin Clone',   name: 'Phantom Seal',       sprite: 'assets/amulets/amulet_assasin.png',     cost: 110, creditCost: 2500 },
  { id: 'amulet_eddie',       char: 'eddie',                  charName: 'Eddie',            name: 'Feedback Pick',      sprite: 'assets/amulets/amulet_eddie.png',       cost: 110, creditCost: 2500 },
  { id: 'amulet_dimi',        char: 'dimis_kickboxer',        charName: 'Dimi',             name: 'Angelic Relay',      sprite: 'assets/amulets/amulet_dimi.png',        cost: 110, creditCost: 2500 },
  { id: 'amulet_phasewalker', char: 'japan_phasewalker',      charName: 'Phasewalker',      name: 'Singularity Knot',   sprite: 'assets/amulets/amulet_phasewalker.png', cost: 110, creditCost: 2500 },
  { id: 'amulet_eyklid',      char: 'euclid_vector',          charName: 'Euclid Vector',    name: 'Axiom Locket',       sprite: 'assets/amulets/amulet_eyklid.png',      cost: 110, creditCost: 2500 },
  { id: 'amulet_brawler',     char: 'brawler_warrior',        charName: 'Brawler Warrior',  name: 'Magma Core Fist',    sprite: 'assets/amulets/amulet_brawler.png',     cost: 110, creditCost: 2500 },
  { id: 'amulet_oni',         char: 'oni_cataclysm_protocol', charName: 'Oni',              name: 'Cataclysm Bead',     sprite: 'assets/amulets/amulet_oni.png',         cost: 130, creditCost: 3000 },
];
export const AMULET_BY_ID   = Object.fromEntries(AMULET_DEFS.map(a => [a.id, a]));
export const AMULET_BY_CHAR = Object.fromEntries(AMULET_DEFS.map(a => [a.char, a]));

export class MetaProgress {
  constructor() {
    this.credits = 0;
    this.levels  = {};
    this.unlocks = {};
    this.secretSkinLockVersion = SECRET_SKIN_LOCK_VERSION;   // one-time retired-skin sweep — see _load()
    // Personal Endless-mode records — kept SEPARATE from Act 1 / global high score.
    // { time: seconds survived, score: best score, level: highest player level }.
    this.endlessRecords = { time: 0, score: 0, level: 0 };
    this.bestEddieTime = 0;   // longest survival AS EDDIE (seconds) — progressively unlocks OST jukebox tracks
    this.totalEddieTime = 0;  // CUMULATIVE Eddie survival across ALL runs (any mode) — OST jukebox unlock (reachable from Act 1)
    // Endless achievement flags: { [id]: true } once earned. Persisted alongside records.
    this.achievements = {};
    // Equipped outfit per character: { [characterId]: 'default' | 'secret' }. Stored SEPARATELY
    // from `unlocks` (which gates availability). Cosmetic selection only.
    this.selectedOutfits = {};
    // EDEN PROTOCOLS C2 — a separate, explicitly named resource. Never Grid Cores, never
    // Protocol Fragments. Default 0, additive, and absent from a legacy save means 0.
    this.edenIntel = 0;
    // Endless Mode access flag. Set true the first time the player enters Endless (Continue —
    // Endless after an Act 1 victory). Once set, the Main Menu shows a direct ENDLESS MODE entry
    // so the player never has to replay Act 1. Persisted; fresh saves start false (locked).
    this.endlessUnlocked = false;
    this.stagesCleared   = 0;   // STAGE CAMPAIGN progress
    // ─── Protocol Fragments (Phase 1) — SEPARATE from Grid Credits (this.credits) ───
    this.protocolFragments = 0;   // current PF balance
    this.pfEarnedFrom      = {};  // { [achievementId]: true } — idempotent payout ledger
    this.protocolUnlocks   = {};  // { [characterId]: true }   — PF-purchased character unlocks
    this.protocolCards     = {};  // { [cardId]: true }        — PF-purchased permanent Protocol cards
    this.amulets           = {};  // { [amuletId]: true }      — PF-purchased character amulets (ult +30%)
    this.fusionCards       = {};  // { [fusionId]: tier 1..3 } — FUSION ARMORY cards (PF+Grids, atomic).
                                  //   Tier 1 = η κάρτα αγοράστηκε· 2-3 = tier upgrades. Η κατοχή
                                  //   ΔΕΝ δίνει το όπλο — ξεκλειδώνει μόνο τη δυνατότητα σχηματισμού
                                  //   σε Endless/Chaos όταν ικανοποιηθεί το 3-weapon recipe in-run.
    this.profileName       = null;// optional custom player profile name (fallback 'PLAYER_01' in UI)
    this.relics       = {};  // { [relicId]: true }  — purchased relics
    this.equippedRelic = null; // 1R loadout (Maria 2026-07-18): the ONE relic active per run
    this.bossKills    = {};  // { [bossKey]: true }  — required boss kills for boss relics
    this.runHistory   = [];  // last 20 runs { time, score, level, char, mode, date }
    // ── Eden Core narrative system ──────────────────────────────────────────
    this.edenMemoryPercent  = 0;   // 0–100, persisted
    this.lastPlayerLevelRewarded = 1;   // account-level rewards claimed up to this menu level
    this.rewardedPFTotal = 0;           // PF granted BY level rewards — excluded from progression (breaks the feedback loop)
    // A brand-new profile is born already migrated: it cannot be a polluted save, and starting
    // at 0 would make its very first _save() write 0 and put it through the migration branch on
    // the next load for nothing. _load() overwrites this from disk for an existing save.
    this.economyRepairVersion = 3;      // ECONOMY_REPAIR_VERSION — see the repair block in _load()
    this.systemFeedMessages = [];  // last 8 { text, ts } entries, newest first
    this.bossEchoes         = {};  // { [bossKey]: true } first-time echo archives
    this.collectiblesActive = {};  // { [achId]: true }  — paid activation (PF + grids) of earned collectibles
    this.echoesActive       = {};  // { [echoId]: true } — paid activation (PF + grids) of archived echoes
    this.edenMilestonesSeen = {};  // { [threshold]: true } milestone one-fire guard
    this.systemLogsSeen    = {};  // { [threshold]: true } system log one-fire feed guard
    this.chaosRanks    = {};  // Phase B: { [charId]: { bestSecs, bestRank } } — Chaos Survival Rank per character
    // CHAOS LEDGER — the last 20 Chaos runs, newest first. One entry is minted per Chaos run and
    // is never spent, bought or gated: it is a record of what happened, not a currency.
    // { char, law, secs, rank, kills, titans, corrupted, date }
    this.chaosLedger   = [];
    // LAW MASTERY — the best Chaos survival time achieved under each Chaos Law.
    // { [lawId]: bestSecs }. A RECORD, not a currency and not a tier: nothing reads it except
    // the law card in the pre-run selection overlay. There is deliberately no Law II here.
    this.lawMastery    = {};
    // ── Vessel system ──────────────────────────────────────────────────────
    this.selectedVessel   = 'alpha_phoenix';   // currently equipped vessel id
    this.unlockedVessels  = { alpha_phoenix: true };  // { [vesselId]: true }
    // ── Cyber-Pet system ────────────────────────────────────────────────
    // Maria 2026-07-18 (§1): NO companion is equipped by default — fresh runs carry ONLY the
    // starter weapon. byte_mite stays unlocked in the HANGAR; the player equips it explicitly.
    this.selectedPets    = [];                  // equipped pet ids (1-2 slots) — empty by default
    this.unlockedPets    = { byte_mite: true }; // { [petId]: true }
    this.petSlots        = 1;                   // max pet slots (1 default, 2nd unlockable)
    this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem('phenix_meta');
      if (!raw) return;
      const d = JSON.parse(raw);
      this.credits = Number(d.credits) || 0;
      // Corruption-safe: a save where these are a string/number would pass `|| {}` intact and
      // later THROW on `this.unlocks[key] = true` ("cannot create property on string").
      // Same typeof guard already used for protocolUnlocks/amulets/relics below.
      this.levels  = (d.levels  && typeof d.levels  === 'object') ? d.levels  : {};
      this.unlocks = (d.unlocks && typeof d.unlocks === 'object') ? d.unlocks : {};
      this.secretSkinLockVersion = Number(d.secretSkinLockVersion) || 0;
      const er = (d.endlessRecords && typeof d.endlessRecords === 'object') ? d.endlessRecords : {};
      this.endlessRecords = {
        time:  Number(er.time)  || 0,
        score: Number(er.score) || 0,
        level: Number(er.level) || 0,
      };
      this.bestEddieTime = Number(d.bestEddieTime) || 0;   // longest Eddie survival (unlocks OST jukebox tracks)
      this.totalEddieTime = Number(d.totalEddieTime) || 0; // cumulative Eddie survival
      this.achievements = (d.achievements && typeof d.achievements === 'object') ? d.achievements : {};
      this.selectedOutfits = (d.selectedOutfits && typeof d.selectedOutfits === 'object') ? d.selectedOutfits : {};
      this.endlessUnlocked = d.endlessUnlocked === true;
      this.stagesCleared   = Math.max(0, Number(d.stagesCleared) || 0);   // highest Stage cleared (0 = none); Stage N unlocked when stagesCleared >= N-1
      // Protocol Fragments — corruption-safe defaults (Number||0 / object-or-{}).
      this.protocolFragments = Number(d.protocolFragments) || 0;
      // EDEN PROTOCOLS C2. Rejects NaN, Infinity, negatives, non-numbers and anything past
      // the safe-integer range; a missing key (every legacy save) simply reads 0.
      this.edenIntel = MetaProgress._safeCount(d.edenIntel);
      this.pfEarnedFrom    = (d.pfEarnedFrom    && typeof d.pfEarnedFrom    === 'object') ? d.pfEarnedFrom    : {};
      this.protocolUnlocks = (d.protocolUnlocks && typeof d.protocolUnlocks === 'object') ? d.protocolUnlocks : {};
      this.protocolCards   = (d.protocolCards   && typeof d.protocolCards   === 'object') ? d.protocolCards   : {};
      this.amulets         = (d.amulets         && typeof d.amulets         === 'object') ? d.amulets         : {};
      // FUSION ARMORY — corruption-safe: missing → locked default ({}), invalid ids
      // αγνοούνται/επισκευάζονται, tiers κόβονται στο [1..FUSION_MAX_TIER].
      this.fusionCards = {};
      if (d.fusionCards && typeof d.fusionCards === 'object') {
        for (const [fid, tier] of Object.entries(d.fusionCards)) {
          if (!FUSION_DEFS[fid]) continue;                       // άγνωστο id → ignore (repair)
          const t = Math.floor(Number(tier));
          if (t >= 1) this.fusionCards[fid] = Math.min(FUSION_MAX_TIER, t);
        }
      }
      this.profileName     = (typeof d.profileName === 'string' && d.profileName.trim()) ? d.profileName.slice(0, 16) : null;
      this.relics      = (d.relics     && typeof d.relics    === 'object') ? d.relics    : {};
      this.equippedRelic = (typeof d.equippedRelic === 'string') ? d.equippedRelic : null;
      this.bossKills   = (d.bossKills  && typeof d.bossKills === 'object') ? d.bossKills : {};
      this.runHistory  = Array.isArray(d.runHistory) ? d.runHistory.slice(-20) : [];
      // Eden Core — safe defaults for old saves
      this.edenMemoryPercent  = Math.min(100, Math.max(0, Number(d.edenMemoryPercent) || 0));
      this.lastPlayerLevelRewarded = Math.max(1, Math.floor(Number(d.lastPlayerLevelRewarded) || 1));
      this.rewardedPFTotal = Math.max(0, Math.floor(Number(d.rewardedPFTotal) || 0));
      // ── ONE-TIME ECONOMY REPAIR ────────────────────────────────────────────────
      // v1/v2 (2026-07-12): the first version of level rewards fed PF back into the level
      // metric → runaway loop (levels 213→1494, cores in the millions). A polluted save is
      // settled to generous-but-sane values. v2 also settled saves that had run the
      // too-generous v1 repair (100k/300).
      //
      // v3 (this change) fixes the half that had NO version flag at all. The second clamp
      // below used to sit bare in the load path, gated only on
      //     lastPlayerLevelRewarded > 300 || credits > 500000
      // and it re-ran on EVERY load. Because it rewrites lastPlayerLevelRewarded to the
      // current level it looked self-limiting, but `credits > 500000` is a threshold a real
      // late-game player reaches — and once they did, every single launch reset them to
      // 20000 credits and 120 PF. A banked 600k was destroyed again and again, silently.
      //
      // The whole repair now sits behind a PERSISTED version number. Once a save records
      // version 3 it is never inspected again, so no later load can reduce a balance the
      // player legitimately earned. Not one repair VALUE changed: a save that still needs
      // migrating gets exactly the same numbers it would have got before.
      const ECONOMY_REPAIR_VERSION = 3;
      // A save written by the previous build has no version field but does carry
      // economyRepairV2:true, so it is treated as already at v2 — it must not be clamped by
      // the v2 rule a second time.
      const _repairAt = Math.max(Number(d.economyRepairVersion) || 0, d.economyRepairV2 ? 2 : 0);
      if (_repairAt < ECONOMY_REPAIR_VERSION) {
        if (_repairAt < 2 && ((this.credits || 0) > 20000 || (this.protocolFragments || 0) > 120)) {
          this.credits           = Math.min(this.credits || 0, 20000);
          this.protocolFragments = Math.min(this.protocolFragments || 0, 120);
        }
        // TRIGGER NARROWED to the actual signature of the runaway loop. It used to also fire on
        // `credits > 500000`, which is not corruption at all — it is a number a real late-game
        // player banks, and it cost them the whole balance. lastPlayerLevelRewarded is the metric
        // the old bug actually polluted: PF was fed back into the level, driving it 213 → 1494,
        // and no legitimate account reaches 300. That is the one condition that identifies a
        // damaged save without accusing a rich one. Repair values are untouched.
        if (this.lastPlayerLevelRewarded > 300) {
          this.credits           = Math.min(this.credits || 0, 20000);    // Maria's numbers
          this.protocolFragments = Math.min(this.protocolFragments || 0, 120);
          this.rewardedPFTotal   = Math.max(0, this.getProtocolFragmentsEarned() - 250);
          const lv = this.getPlayerProgression().level;
          this.lastPlayerLevelRewarded = lv;      // no back-claims on the repaired level
        }
        this.economyRepairVersion = ECONOMY_REPAIR_VERSION;
        this._save();                    // the version is written in the SAME save as the repair
      } else {
        this.economyRepairVersion = _repairAt;
      }
      this.economyRepairV2 = true;       // kept so an older build reading this save still sees it
      this.systemFeedMessages = Array.isArray(d.systemFeedMessages) ? d.systemFeedMessages.slice(0, 8) : [];
      this.bossEchoes         = (d.bossEchoes && typeof d.bossEchoes === 'object') ? d.bossEchoes : {};
      // Paid-activation maps (Maria 2026-07-18). GRANDFATHERING: a save from before this
      // system earned everything when activation was free — auto-activate what it already
      // had, exactly once (only when the field is absent from the save).
      const _hadColl = d.collectiblesActive !== undefined;
      const _hadEcho = d.echoesActive !== undefined;
      this.collectiblesActive = (_hadColl && typeof d.collectiblesActive === 'object') ? d.collectiblesActive : {};
      this.echoesActive       = (_hadEcho && typeof d.echoesActive === 'object') ? d.echoesActive : {};
      if (!_hadColl) { for (const k in this.achievements) if (this.achievements[k]) this.collectiblesActive[k] = true; }
      if (!_hadEcho) { for (const k in this.bossEchoes)   if (this.bossEchoes[k])   this.echoesActive[k]       = true; }
      this.edenMilestonesSeen = (d.edenMilestonesSeen && typeof d.edenMilestonesSeen === 'object') ? d.edenMilestonesSeen : {};
      this.systemLogsSeen    = (d.systemLogsSeen    && typeof d.systemLogsSeen    === 'object') ? d.systemLogsSeen    : {};
      this.chaosRanks    = (d.chaosRanks    && typeof d.chaosRanks    === 'object') ? d.chaosRanks    : {}; // Phase B
      this.chaosLedger   = Array.isArray(d.chaosLedger) ? d.chaosLedger.slice(0, 20) : [];   // newest first
      this.lawMastery    = (d.lawMastery    && typeof d.lawMastery    === 'object') ? d.lawMastery    : {}; // best secs per Law
      // Vessel system — safe defaults for old saves (alpha_phoenix always unlocked)
      this.selectedVessel  = (typeof d.selectedVessel === 'string' && d.selectedVessel) ? d.selectedVessel : 'alpha_phoenix';
      this.unlockedVessels = (d.unlockedVessels && typeof d.unlockedVessels === 'object') ? d.unlockedVessels : { alpha_phoenix: true };
      if (!this.unlockedVessels.alpha_phoenix) this.unlockedVessels.alpha_phoenix = true; // always available
      // Cyber-Pet system — safe defaults for old saves (byte_mite always unlocked)
      this.selectedPets  = Array.isArray(d.selectedPets) ? d.selectedPets : [];
      this.unlockedPets  = (d.unlockedPets && typeof d.unlockedPets === 'object') ? d.unlockedPets : { byte_mite: true };
      this.petSlots      = Math.max(1, Math.min(2, Number(d.petSlots) || 1));
      if (!this.unlockedPets.byte_mite) this.unlockedPets.byte_mite = true;
      // One-time retroactive payout for already-earned Endless achievements (idempotent).
      this._backfillProtocolFragments();

      // ── Backfill migration ──────────────────────────────────────────────────
      // Saves from before the endlessUnlocked flag existed have no such field. If the
      // save carries any proof the player already reached/played Endless, unlock it and
      // persist — so returning players see ENDLESS MODE without replaying Act 1. A truly
      // fresh save has none of these markers, so it stays locked.
      if (!this.endlessUnlocked && this._hasEndlessHistory()) {
        this.endlessUnlocked = true;
        this._save();
      }

      // Backfill brawler_warrior character unlock for saves that earned it before
      // the unlock flag existed (threshold: survived 10:00+ in Endless mode = 600s).
      if (!this.isUnlocked('brawler_warrior')) {
        const er = this.endlessRecords || {};
        if ((er.time || 0) >= 600) {
          this.unlocks['brawler_warrior'] = true;
          this._save();
        }
      }

      // Clear the three secret skins the player never requested (Euclid TOXIC OVERLOAD,
      // Phasewalker NULL WALKER, Oni CRIMSON PROTOCOL) out of saves that picked one up from the
      // old Null Cache pool. Those slots stay retired — the decision is unchanged — but this is a
      // ONE-TIME migration now, not a sweep on every launch.
      //
      // Deleting on every load was half of a loop: hasLockedSecretSkin() saw the three keys as
      // "still locked", so the cache kept spawning; the decrypt granted one; the announcement
      // fired; the next load deleted it; repeat forever. The other half is fixed at the source —
      // unlockRandomSecretSkin() can no longer pick a retired key — so nothing puts one back and
      // there is nothing left for a repeated sweep to catch. Anything the player unlocks from here
      // on is theirs: _load() no longer deletes a single unlock flag.
      if ((Number(this.secretSkinLockVersion) || 0) < SECRET_SKIN_LOCK_VERSION) {
        let _relockedSecret = false;
        for (const _k of RETIRED_SECRET_SKINS) {
          if (this.unlocks[_k]) { delete this.unlocks[_k]; _relockedSecret = true; }
        }
        this.secretSkinLockVersion = SECRET_SKIN_LOCK_VERSION;
        if (_relockedSecret || !d.secretSkinLockVersion) this._save();
      }
    } catch (_) {}
  }

  // True if the loaded save shows any Endless activity. Every marker below is written by code that
  // can ONLY run inside an Endless run, and that is the whole requirement: this backfill decides
  // whether ENDLESS + CHAOS open, so a marker a campaign player can also earn opens both modes six
  // stages early and the 7-stage gate stops meaning anything.
  //
  //   achievements     — unlockEndlessAchievements(), called from _checkEndlessAchievements()
  //                      (returns unless this.endless) and from _grantRewards() under if (this.endless).
  //   endlessRecords   — submitEndlessRun(), called only under if (this.endless).
  //   brawler_warrior  — Game.js grants it at _eliteWaveElapsed >= 600, a clock that only ticks in
  //                      the Endless update path, with no character gate.
  //
  // log_1997 / log_1998 were listed here and had to go. Campaign now pays a secret skin on every
  // FIRST stage clear (_completeCampaignStage -> unlockRandomSecretSkin), both LOG keys sit in that
  // random pool, and drawing one made a player who had never touched Endless look like a veteran:
  // measured on the pre-fix build, 60 of 60 fresh saves opened ENDLESS + CHAOS after 1-4 campaign
  // clears. Removing them costs the migration nothing — the in-run grants are at 15:00 (log_1998)
  // and 18:00 (log_1997) of an Endless run and brawler_warrior fires at 10:00 of that same run, so
  // any save that earned a LOG the real way already carries the marker above it.
  _hasEndlessHistory() {
    if (this.achievements && Object.keys(this.achievements).length > 0) return true;
    const r = this.endlessRecords || {};
    if ((r.time || 0) > 0 || (r.score || 0) > 0 || (r.level || 0) > 0) return true;
    if (this.isUnlocked('brawler_warrior')) return true;
    return false;
  }

  _save() {
    try {
      localStorage.setItem('phenix_meta', JSON.stringify({
        credits: this.credits,
        levels:  this.levels,
        unlocks: this.unlocks,
        secretSkinLockVersion: this.secretSkinLockVersion || 0,
        endlessRecords: this.endlessRecords,
        bestEddieTime: this.bestEddieTime,
        totalEddieTime: this.totalEddieTime,
        achievements: this.achievements,
        selectedOutfits: this.selectedOutfits,
        endlessUnlocked: this.endlessUnlocked,
        stagesCleared:   this.stagesCleared,
        protocolFragments: this.protocolFragments,
        edenIntel: MetaProgress._safeCount(this.edenIntel),   // EDEN PROTOCOLS C2
        pfEarnedFrom: this.pfEarnedFrom,
        protocolUnlocks: this.protocolUnlocks,
        protocolCards: this.protocolCards,
        amulets: this.amulets,
        fusionCards: this.fusionCards,
        profileName: this.profileName,
        relics:    this.relics,
        equippedRelic: this.equippedRelic,
        bossKills: this.bossKills,
        runHistory: this.runHistory,
        edenMemoryPercent:  this.edenMemoryPercent,
        lastPlayerLevelRewarded: this.lastPlayerLevelRewarded,
        rewardedPFTotal: this.rewardedPFTotal,
        economyRepairV2: true,
        // Without this the version never reaches disk and the repair runs again on every
        // load — which is the whole bug. Defaults to 0 so a save written before this field
        // existed is still migrated exactly once.
        economyRepairVersion: this.economyRepairVersion || 0,
        systemFeedMessages: this.systemFeedMessages,
        bossEchoes:         this.bossEchoes,
        collectiblesActive: this.collectiblesActive,
        echoesActive:       this.echoesActive,
        edenMilestonesSeen: this.edenMilestonesSeen,
        systemLogsSeen:     this.systemLogsSeen,
        chaosRanks:         this.chaosRanks,           // Phase B: Chaos Survival Rank per character
        chaosLedger:        this.chaosLedger,          // last 20 Chaos runs, newest first
        lawMastery:         this.lawMastery,           // best Chaos secs per Chaos Law
        selectedVessel:     this.selectedVessel,
        unlockedVessels:    this.unlockedVessels,
        selectedPets:       this.selectedPets,
        unlockedPets:       this.unlockedPets,
        petSlots:           this.petSlots,
      }));
    } catch (_) {}
  }

  // ── STAGE CAMPAIGN progression (7 stages: 1-6 + Final). Sequential unlock; clearing all
  // unlocks Endless + Chaos. Persisted as stagesCleared (highest stage number cleared). ──
  get totalStages() { return 7; }
  isStageUnlocked(n) { return n <= (this.stagesCleared || 0) + 1; }   // Stage 1 always open; N opens once N-1 cleared
  allStagesCleared() { return (this.stagesCleared || 0) >= this.totalStages; }
  clearStage(n) {
    if (n > (this.stagesCleared || 0)) { this.stagesCleared = Math.min(this.totalStages, n); this._save(); return true; }
    return false;
  }

  // ── OST Jukebox unlock: longest survival AS EDDIE (seconds) ──
  getBestEddieTime() { return this.bestEddieTime || 0; }
  getTotalEddieTime() { return this.totalEddieTime || 0; }
  recordEddieTime(seconds) {
    const t = Number(seconds) || 0;
    if (t > (this.bestEddieTime || 0)) { this.bestEddieTime = t; this._save(); return true; }
    return false;
  }

  // Submit a finished Endless run. Updates any beaten personal records and persists.
  // Returns per-record flags { time, score, level } marking which records this run set,
  // so the end screen can show ★ NEW BEST. Compares against the PRIOR bests.
  submitEndlessRun(run) {
    const r = this.endlessRecords;
    const beat = {
      time:  (run.time  || 0) > (r.time  || 0),
      score: (run.score || 0) > (r.score || 0),
      level: (run.level || 0) > (r.level || 0),
    };
    if (beat.time)  r.time  = Math.floor(run.time  || 0);
    if (beat.score) r.score = Math.floor(run.score || 0);
    if (beat.level) r.level = Math.floor(run.level || 0);
    if (beat.time || beat.score || beat.level) this._save();
    return beat;
  }

  // Phase B — Chaos Survival Rank persistence.
  // Records the best Chaos survival time per character; safe to call with any secs value.
  submitChaosRun(charId, secs) {
    if (!charId || typeof secs !== 'number' || secs <= 0) return;
    const cur = this.chaosRanks[charId] || { bestSecs: 0, bestRank: 'BRONZE' };
    if (secs > cur.bestSecs) {
      const mins = Math.floor(secs / 60);
      this.chaosRanks[charId] = {
        bestSecs: secs,
        bestRank: mins >= 30 ? 'PLATINUM' : mins >= 20 ? 'GOLD' : mins >= 10 ? 'SILVER' : 'BRONZE',
      };
      this._save();
    }
  }

  // LAW MASTERY — best Chaos survival time per Chaos Law. Deliberately the same shape and the
  // same guards as submitChaosRun above, because it is the same kind of thing: a personal best.
  // It grants NOTHING. No tier, no Law II, no stat, no currency — the only reader is the law
  // card in the pre-run selection overlay.
  submitLawRun(lawId, secs) {
    if (!lawId || typeof secs !== 'number' || secs <= 0) return false;
    if (!this.lawMastery || typeof this.lawMastery !== 'object') this.lawMastery = {};
    const cur = Math.max(0, Math.floor(this.lawMastery[lawId] || 0));
    const now = Math.floor(secs);
    if (now <= cur) return false;
    this.lawMastery[lawId] = now;
    this._save();
    return true;                                     // true = a NEW record, for the banner
  }

  getLawBest(lawId) { return Math.max(0, Math.floor((this.lawMastery || {})[lawId] || 0)); }
  getLawMastery()   { return this.lawMastery || {}; }

  // CONTRACT PAYOUT — Protocol Fragments earned by completing a run contract.
  //
  // Deliberately NOT addProtocolFragment(). That helper (the arena Null Fragment) leaves the PF
  // visible to getProtocolFragmentsEarned(), which drives the PILOT LEVEL, which itself pays out
  // Cores and more PF — so a "+2 PF" reward would quietly become "+2 PF and a slice of a level".
  // The brief was +2 PF and nothing else, so this mirrors convertGridsToPF and
  // claimPlayerLevelRewards: the fragments are spendable, but excluded from the level metric via
  // rewardedPFTotal. Loop-proof by construction.
  awardContractPF(n) {
    const pf = Math.max(0, Math.floor(Number(n) || 0));
    if (pf <= 0) return 0;
    this.protocolFragments = Math.max(0, (this.protocolFragments || 0) + pf);
    this.rewardedPFTotal   = Math.max(0, (this.rewardedPFTotal   || 0) + pf);   // level-neutral
    this._save();
    return pf;
  }

  // Evaluate Endless achievements against a finished-run stats snapshot
  // { time, level, score, combo, cores }. Marks newly-earned ones, persists once,
  // and returns ONLY the newly-earned [{ id, name }] (already-earned ones are skipped),
  // so the end screen shows just what was unlocked this run.
  unlockEndlessAchievements(stats) {
    const newly = [];
    for (const a of ENDLESS_ACHIEVEMENTS) {
      if (this.achievements[a.id]) continue;          // already earned — don't re-report
      let earned = false;
      try { earned = !!a.test(stats); } catch (_) {}  // a bad predicate must never break game-over
      if (earned) {
        this.achievements[a.id] = true;
        newly.push({ id: a.id, name: a.name });
        PlatformAchievements.unlock(a.id);   // Steam bridge: journals now, activates on the Steam build
      }
    }
    if (newly.length) { this._backfillProtocolFragments(); this._save(); }   // pay PF for newly-earned (idempotent)
    return newly;
  }

  // ─── Protocol Fragments (PF) ────────────────────────────────────────────────
  // One-time retroactive/idempotent payout: for every EARNED Endless achievement not yet paid,
  // add its PF and record it in pfEarnedFrom so a reload never double-pays. Safe for fresh saves
  // (no achievements → no payout) and corrupted ledgers (treated as empty). Persists if changed.
  _backfillProtocolFragments() {
    let changed = false;
    for (const a of ENDLESS_ACHIEVEMENTS) {
      if (this.achievements[a.id] && !this.pfEarnedFrom[a.id]) {
        const pay = PF_PAYOUTS[a.id] || 0;
        if (pay > 0) { this.protocolFragments += pay; this.pfEarnedFrom[a.id] = true; changed = true; }
      }
    }
    if (changed) this._save();
    return changed;
  }

  getProtocolFragments() { return this.protocolFragments; }

  // LIFETIME PF earned (sum of payouts for every achievement in the idempotent ledger). Unlike the
  // spendable balance, this never decreases when PF is spent — so the "X / 19" progression display
  // stays honest after unlocking a character. Falls back to balance if the ledger is empty/legacy.
  getProtocolFragmentsEarned() {
    let earned = 0;
    for (const id in this.pfEarnedFrom) if (this.pfEarnedFrom[id]) earned += (PF_PAYOUTS[id] || 0);
    return Math.max(earned, this.protocolFragments);
  }

  // Menu-only player progression. Derived from existing save data so old saves keep working
  // and PF/relic/achievement balances are not migrated or re-awarded.
  // ── ACCOUNT-LEVEL REWARDS (Maria 2026-07-12) — every new menu level pays out:
  //    +75 x level Cores and +1 Protocol Fragment per level, plus a MILESTONE bonus
  //    every 5 levels (+3 PF, +3% Eden Memory). Claimed once, persisted.
  claimPlayerLevelRewards() {
    const prog = this.getPlayerProgression();
    const from = Math.max(1, this.lastPlayerLevelRewarded || 1);
    if (prog.level <= from) return null;
    let cores = 0, pf = 0, eden = 0;
    for (let L = from + 1; L <= prog.level; L++) {
      cores += Math.min(1200, 40 * L);            // toned down + capped per level
      pf    += 1;
      if (L % 5 === 0) { pf += 3; eden += 3; }
    }
    this.lastPlayerLevelRewarded = prog.level;
    this.credits = (this.credits || 0) + cores;
    this.protocolFragments = (this.protocolFragments || 0) + pf;
    this.rewardedPFTotal   = (this.rewardedPFTotal || 0) + pf;   // excluded from the level metric
    if (eden > 0) this.addEdenMemory(eden);
    this._save();
    return { levels: prog.level - from, level: prog.level, cores, pf, eden };
  }

  getPlayerProgression() {
    const pfEarned = Math.max(0, Math.floor((this.getProtocolFragmentsEarned() || 0) - (this.rewardedPFTotal || 0)));   // reward PF never feeds the level (loop-proof)
    const achievementCount = this.achievements ? Object.keys(this.achievements).filter((id) => this.achievements[id]).length : 0;
    const records = this.endlessRecords || {};
    const bestLevel = Math.max(0, Math.floor(records.level || 0));
    const bestMinutes = Math.max(0, Math.floor((records.time || 0) / 60));
    const points = Math.max(pfEarned, achievementCount, bestLevel, bestMinutes);
    const level = Math.max(1, points);
    const step = 5;
    const next = Math.max(step, Math.ceil((level + 1) / step) * step);
    const progress = Math.max(0, Math.min(0.98, level / next));
    const rank = this._rankForPlayerLevel(level, achievementCount);
    return {
      level,
      rank,
      current: level,
      next,
      progress,
      label: `${level} / ${next} NEXT LV`,   // shorter — the old text clipped in the menu panel (Maria)
    };
  }

  _rankForPlayerLevel(level, achievementCount) {
    const allAchievements = ENDLESS_ACHIEVEMENTS.length > 0 && achievementCount >= ENDLESS_ACHIEVEMENTS.length;
    if (level >= 50) return 'NULL EDEN LEGEND';
    if (level >= 40) return 'RELIC HUNTER';
    if (level >= 30) return 'BOSS SLAYER';
    if (allAchievements || level >= Math.max(20, PF_TOTAL_OBTAINABLE)) return 'GRID MASTER';
    if (level >= 14) return 'OVERRIDE';
    if (level >= 7) return 'OPERATIVE';
    return 'ROOKIE';
  }

  // PF-based future-character unlocks (separate from Grid Credits / secret-skin unlocks).
  protocolUnlockCost(characterId) { return PF_CHARACTER_COSTS[characterId] || 0; }
  isProtocolUnlocked(characterId) { return this.protocolUnlocks[characterId] === true; }
  canAffordProtocolUnlock(characterId) {
    const cost = this.protocolUnlockCost(characterId);
    return cost > 0 && !this.isProtocolUnlocked(characterId) && this.protocolFragments >= cost;
  }

  // Spend PF to unlock a character. Returns 'ok' | 'owned' | 'invalid' | 'poor'. Idempotent:
  // an already-owned character is never re-charged.
  tryUnlockCharacterWithPF(characterId) {
    if (this.isProtocolUnlocked(characterId)) return 'owned';
    const cost = this.protocolUnlockCost(characterId);
    if (cost <= 0) return 'invalid';
    if (this.protocolFragments < cost) return 'poor';
    this.protocolFragments -= cost;
    this.protocolUnlocks[characterId] = true;
    this._save();
    return 'ok';
  }

  getLevel(key) { return Number(this.levels[key]) || 0; }

  addCredits(n) { this.credits += n; this._save(); }

  // ── EDEN PROTOCOLS C2 ──────────────────────────────────────────────────────
  /** Non-negative safe integer, or 0. The single validator used by load, save and add. */
  static _safeCount(v) {
    // Type-strict on purpose. Number('') is 0, Number(true) is 1 and Number([3]) is 3, so a
    // coercing check would quietly accept booleans, arrays and numeric strings out of a
    // corrupted or hand-edited save. Only a real number is a count; everything else is 0.
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return 0;
    return Math.min(Math.floor(v), Number.MAX_SAFE_INTEGER);
  }
  getEdenIntel() { return MetaProgress._safeCount(this.edenIntel); }
  /**
   * Adds Intel. Deliberately does NOT call _save(): C2 banks inside the existing end-of-run
   * settlement so the write happens once, in the atomic meta save the game already performs.
   */
  addEdenIntel(n) {
    const add = MetaProgress._safeCount(n);
    if (!add) return this.getEdenIntel();
    const cur = this.getEdenIntel();
    this.edenIntel = Math.min(cur + add, Number.MAX_SAFE_INTEGER);   // saturate, never overflow
    return this.edenIntel;
  }

  /**
   * Is a meta-upgrade's `lockedUntil` gate open?
   *
   * `lockedUntil` was written against protocolUnlocks — the Protocol-Fragment purchase path. That
   * path is closed: PF_CHARACTER_COSTS is deliberately an empty map (characters unlock through
   * campaign stages now), so protocolUnlockCost() returns 0, tryUnlockCharacterWithPF() answers
   * 'invalid', and NOTHING can ever write protocolUnlocks[id] = true. The two synergies carrying a
   * lockedUntil — Cataclysm Chain Reaction and Red Thunder Resonance — were therefore locked
   * forever: 10,000 Grid Cores of content behind a flag with no writer.
   *
   * The requirement itself is unchanged and is NOT relaxed. `lockedUntil` names a CHARACTER, and
   * that character's real gate is the campaign ladder (Oni at stage 6, Eddie after the final
   * stage), which is what the sibling `char` check on the same entries already uses. This resolves
   * the gate through whichever path can actually be satisfied.
   *
   * An id that is neither a purchased protocol unlock nor a known character stays LOCKED — the
   * safety default of isCharacterUnlocked() (unmapped → true) must not leak in here and open a
   * gate nobody earned.
   */
  isMetaGateOpen(id) {
    if (!id) return true;
    if (this.isProtocolUnlocked(id)) return true;                       // PF path, if it ever reopens
    if (characterStageRequirement(id, this.totalStages) != null) return this.isCharacterUnlocked(id);
    return false;
  }

  // ─── Secret unlocks ─────────────────────────────────────────────────────────
  isUnlocked(key) { return this.unlocks[key] === true; }

  unlock(key) {
    if (this.unlocks[key] === true) return;
    this.unlocks[key] = true;
    this._save();
  }

  // ── Secret skins (Null Cache discovery) ──────────────────────────────────────
  // Both of these now read RETIRED_SECRET_SKINS, which is the same list _load() keeps empty and the
  // same list the Character Select / Collection / Victory strips hide. Before that they walked the
  // FULL outfit table: hasLockedSecretSkin() therefore stayed true forever (three keys can never be
  // unlocked), so the Null Cache was scheduled in every eligible run and, once the five grantable
  // skins were owned, its only possible reward was a retired key — announced as a discovery, saved,
  // and deleted again by the very next _load(). The reward pool and the requirements are unchanged;
  // what is gone is the ability to promise something that does not exist.
  // True if any character still has a GRANTABLE locked secret skin (drives Null Cache spawning).
  hasLockedSecretSkin() {
    return Object.values(CHARACTER_OUTFITS)
      .some(o => o?.secret?.unlockKey && !RETIRED_SECRET_SKINS.has(o.secret.unlockKey)
                 && !this.isUnlocked(o.secret.unlockKey));
  }
  // Unlock a RANDOM still-locked secret skin (Null Cache decrypt reward). Returns its name or null.
  unlockRandomSecretSkin() {
    const locked = Object.values(CHARACTER_OUTFITS)
      .map(o => o?.secret)
      .filter(s => s?.unlockKey && !RETIRED_SECRET_SKINS.has(s.unlockKey) && !this.isUnlocked(s.unlockKey));
    if (!locked.length) return null;
    const pick = locked[Math.floor(Math.random() * locked.length)];
    this.unlock(pick.unlockKey);   // persists via unlock()
    return pick.name;
  }

  // Unlock several flags and persist once (used by the Victory screen).
  unlockMany(keys) {
    let changed = false;
    for (const k of keys) {
      if (this.unlocks[k] !== true) { this.unlocks[k] = true; changed = true; }
    }
    if (changed) this._save();
  }

  tryBuy(upg) {
    const lvl  = this.getLevel(upg.key);
    const cost = upgradeCost(upg, lvl);
    if (lvl >= upg.maxLevel)  return 'max';
    if (this.credits < cost)  return 'poor';
    this.credits -= cost;
    this.levels[upg.key] = lvl + 1;
    this._save();
    return 'ok';
  }

  // ─── Respec (Upgrades screen RESET PROTOCOL) ───────────────────────────────────────
  // Total Grid Cores spent on levelled upgrades (CORE + ★ SYNERGY tabs), recomputed
  // from current levels and the live cost tables, so the confirmation dialog always
  // shows exactly what respec() will pay back.
  getRespecRefund() {
    let total = 0;
    for (const upg of [...META_UPGRADES, ...SYNERGY_UPGRADES, ...SKILL_TREE]) {
      const lvl = Math.min(this.getLevel(upg.key), upg.maxLevel);
      for (let i = 0; i < lvl; i++) total += upgradeCost(upg, i);
    }
    return total;
  }

  // Reset ALL upgrade levels and refund 100% of the Grid Cores spent on them.
  // Touches ONLY credits + levels — character unlocks, Protocol Fragments, relics,
  // records, achievements and Eden state are never affected.
  respec() {
    this.credits += this.getRespecRefund();
    this.levels = {};
    this._save();
  }

  reset() {
    this.credits = 0;
    this.levels  = {};
    this.unlocks = {};
    this.endlessRecords = { time: 0, score: 0, level: 0 };
    this.achievements   = {};
    this.selectedOutfits = {};
    this.endlessUnlocked = false;
    this.stagesCleared   = 0;   // STAGE CAMPAIGN progress
    this.protocolFragments = 0;
    this.pfEarnedFrom      = {};
    this.protocolUnlocks   = {};
    this.protocolCards     = {};
    this.amulets           = {};
    this.selectedVessel   = 'alpha_phoenix';
    this.unlockedVessels  = { alpha_phoenix: true };
    this.selectedPets     = [];
    this.unlockedPets     = { byte_mite: true };
    this.petSlots         = 1;
    this.relics    = {};
    this.equippedRelic = null;
    this.bossKills = {};
    this.runHistory = [];
    this.chaosLedger = [];
    this.lawMastery  = {};
    this.edenMemoryPercent  = 0;
    this.systemFeedMessages = [];
    this.bossEchoes         = {};
    this.collectiblesActive = {};
    this.echoesActive       = {};
    // ── FIELDS THAT USED TO SURVIVE A RESET ────────────────────────────────────
    // Every one of these is PERSISTED by _save(), so leaving it out of reset() did not merely skip
    // it — it brought the value straight back on the next load, while everything around it was
    // zero. Found by diffing the constructor's field list against this method: nine survivors.
    //
    // chaosRanks is the one that matters most and the one that was asked for: the Chaos Survival
    // Rank per character is THE Chaos record, and it outlived a wipe entirely. Everything derived
    // from it came back with it — NULL EDEN MASTER, the RANKS column of CHAOS COMPLETION, and the
    // FULL ROSTER sigil's condition.
    this.chaosRanks              = {};   // Chaos Survival Rank per character — the Chaos record
    // rewardedPFTotal is the Contract residue: awardContractPF adds to it to keep contract PF out
    // of the pilot level. Left behind, it permanently suppressed level progression after a wipe.
    this.rewardedPFTotal         = 0;
    // One-fire guards. `unlocks` was cleared but these were not, so after a reset the Eden
    // milestones and system logs could never fire again — permanently silent, with no way back.
    this.edenMilestonesSeen      = {};
    this.systemLogsSeen          = {};
    // Progress that is not Chaos but is the same defect: all persisted, all survived.
    this.fusionCards             = {};
    this.lastPlayerLevelRewarded = 1;
    this.bestEddieTime           = 0;
    this.totalEddieTime          = 0;
    // profileName is DELIBERATELY kept. It is the player's chosen name, not progress, and wiping
    // it on a progress reset would be a surprise rather than a fix. Say the word and it goes.
    this._save();
  }

  // Custom profile name (optional; UI falls back to 'PLAYER_01'). Capped + persisted.
  getProfileName() { return this.profileName; }
  setProfileName(n) { this.profileName = (typeof n === 'string' && n.trim()) ? n.trim().slice(0, 16) : null; this._save(); }

  // ─── Protocol Fragment unlock cards (permanent meta-upgrades) ────────────────
  hasProtocolCard(id) { return this.protocolCards[id] === true; }

  // Spend spendable PF on a permanent Protocol card. Returns 'ok' | 'owned' | 'soon' | 'invalid' | 'poor'.
  // Idempotent (owned cards never re-charge); deducts the spendable balance once. Lifetime-earned PF
  // (getProtocolFragmentsEarned) is unaffected, so progress never regresses on the menu.
  tryBuyProtocolCard(id) {
    const card = PROTOCOL_CARD_BY_ID[id];
    if (!card)                       return 'invalid';
    if (card.comingSoon)             return 'soon';
    if (this.protocolCards[id])      return 'owned';
    if (this.protocolFragments < card.cost) return 'poor';
    this.protocolFragments -= card.cost;
    this.protocolCards[id]  = true;
    this._save();
    return 'ok';
  }

  // ─── Amulets (PF-only, one per character, empowers that character's ultimate) ──
  hasAmuletFor(char) { const a = AMULET_BY_CHAR[char]; return !!(a && this.amulets[a.id]); }
  tryBuyAmulet(id) {
    const a = AMULET_BY_ID[id];
    if (!a)               return 'invalid';
    if (this.amulets[id]) return 'owned';
    // Dual pricing (Maria): Fragments preferred, Grid Cores accepted as the alternative.
    if (this.protocolFragments >= a.cost)            this.protocolFragments -= a.cost;
    else if (this.credits >= (a.creditCost || 2500)) this.credits -= (a.creditCost || 2500);
    else return 'poor';
    this.amulets[id] = true;
    this._save();
    return 'ok';
  }

  // ─── FUSION ARMORY cards (PF + Grid Cores, BOTH required — atomic) ──────────
  // Ίδιο συμβόλαιο με tryBuyVessel/tryUnlockRelic: έλεγχος ΚΑΙ των δύο πόρων ΠΡΙΝ
  // από κάθε μετάλλαξη, μετά χρέωση και των δύο ακριβώς μία φορά, dict, _save().
  // Καμία μερική χρέωση, κανένα throw, string status codes.
  getFusionTier(id) { return Math.max(0, Math.min(FUSION_MAX_TIER, Math.floor(Number(this.fusionCards?.[id]) || 0))); }
  hasFusionCard(id) { return this.getFusionTier(id) >= 1; }
  tryBuyFusionCard(id) {
    const def = FUSION_DEFS[id];
    if (!def)                                 return 'invalid';
    const tier = this.getFusionTier(id);
    if (tier >= FUSION_MAX_TIER)              return 'max';
    // Endgame gate: οι κάρτες FUSION αγοράζονται μόνο όταν το Endless έχει ανοίξει
    // (ίδιο pattern με τα endless-tier vessels/pets) — ποτέ μέσα στο campaign arc.
    if (!this.isEndlessUnlocked())            return 'locked';
    const cost = fusionCost(tier + 1);
    if (this.protocolFragments < cost.pf || this.credits < cost.grids) return 'poor';
    this.protocolFragments -= cost.pf;
    this.credits           -= cost.grids;
    this.fusionCards[id] = tier + 1;
    this._save();
    return 'ok';
  }

  // ─── Endless Mode access ────────────────────────────────────────────────────
  // True once the player has entered Endless at least once. Read by the Main Menu to
  // show/hide the ENDLESS MODE entry. Never gates achievements/outfits/balance.
  isEndlessUnlocked() { return this.endlessUnlocked === true || this.allStagesCleared(); }

  unlockEndless() {
    if (this.endlessUnlocked === true) return;
    this.endlessUnlocked = true;
    this._save();
  }

  // ─── Secret outfit equip system ─────────────────────────────────────────────
  // Display/equip helpers. Default is always available; secret reuses the existing
  // Easter-Egg unlock flag. Cosmetic only — never affects stats/balance.
  isOutfitUnlocked(characterId, outfitId) {
    if (outfitId === 'default') return true;
    const o = CHARACTER_OUTFITS[characterId]?.[outfitId];
    if (!o) return false;
    if (!o.unlockKey) return true;
    return this.isUnlocked(o.unlockKey);
  }

  // The equipped outfit for a character — falls back to 'default' if none chosen, an
  // unknown id, or a secret that is no longer unlocked (defensive).
  getSelectedOutfit(characterId) {
    const sel = this.selectedOutfits[characterId];
    if (sel && sel !== 'default' && this.isOutfitUnlocked(characterId, sel)) return sel;
    return 'default';
  }

  // Equip an outfit. No-op + false if the outfit is locked/unknown; persists on success.
  setSelectedOutfit(characterId, outfitId) {
    if (!CHARACTER_OUTFITS[characterId]) return false;
    if (!this.isOutfitUnlocked(characterId, outfitId)) return false;
    this.selectedOutfits[characterId] = outfitId;
    this._save();
    return true;
  }

  // True once an Endless achievement is earned. Achievement Protocols + Achievement Cards
  // derive their active state directly from this flag, so existing saves light up with no
  // migration. Read-only; never mutates state.
  hasAchievement(id) { return !!this.achievements[id]; }

  // ─── Paid activation (Maria 2026-07-18): milestone earns it, BOTH currencies switch it on ──
  isCollectibleActive(id) { return !!(this.achievements[id] && this.collectiblesActive[id]); }
  tryActivateCollectible(id) {
    if (!this.achievements[id] || this.collectiblesActive[id]) return 'no';
    if (this.protocolFragments < COLLECTIBLE_FRAGMENT_COST || this.credits < COLLECTIBLE_GRID_COST) return 'poor';
    this.protocolFragments -= COLLECTIBLE_FRAGMENT_COST;
    this.credits           -= COLLECTIBLE_GRID_COST;
    this.collectiblesActive[id] = true; this._save(); return 'ok';
  }
  isEchoActive(id) { return !!(this.bossEchoes?.[id] && this.echoesActive[id]); }
  tryActivateEcho(id) {
    if (!this.bossEchoes?.[id] || this.echoesActive[id]) return 'no';
    if (this.protocolFragments < ECHO_FRAGMENT_COST || this.credits < ECHO_GRID_COST) return 'poor';
    this.protocolFragments -= ECHO_FRAGMENT_COST;
    this.credits           -= ECHO_GRID_COST;
    this.echoesActive[id] = true; this._save(); return 'ok';
  }

  // Character unlock gate. The 3 base characters are always available; Brawler Warrior is
  // unlocked by reaching 10:00 in Endless (flag set via unlock('brawler_warrior')).
  isCharacterUnlocked(characterId) {
    const req = characterStageRequirement(characterId, this.totalStages);
    if (req == null) return true;                 // any unmapped character defaults unlocked (safety)
    return (this.stagesCleared || 0) >= req;
  }

  // Resolve the sprite asset for a character+outfit (always returns a valid path).
  getOutfitAsset(characterId, outfitId) {
    const c = CHARACTER_OUTFITS[characterId];
    if (!c) return `assets/characters/${characterId}.png`;
    return (c[outfitId] || c.default).asset;
  }
  // ─── Relic helpers ───────────────────────────────────────────────────────────
  isRelicUnlocked(id)  { return this.relics[id] === true; }
  // 1R loadout (Maria 2026-07-18): ONE relic is active per run. Auto-default: a player
  // who never opened the picker gets the first owned relic in catalog order — the cap
  // never silently strips a save down to zero bonuses.
  getEquippedRelic() {
    // Phase 13 fix (save matrix case 9): unknown/deprecated relic ids in a save are IGNORED
    // with a warning — they must never occupy the equip slot (which silently disabled the
    // real relics). Only ids that exist in RELIC_DEFS count.
    const known = id => RELIC_DEFS.some(r => r.id === id);
    if (this.equippedRelic && !known(this.equippedRelic)) {
      console.warn('[Meta] unknown equipped relic id ignored:', this.equippedRelic);
      this.equippedRelic = null;
    }
    if (this.equippedRelic && this.relics[this.equippedRelic] === true) return this.equippedRelic;
    for (const r of RELIC_DEFS) if (this.relics[r.id] === true) { this.equippedRelic = r.id; return r.id; }
    return null;
  }
  equipRelic(id) {
    if (this.relics[id] !== true) return false;
    this.equippedRelic = id; this._save(); return true;
  }
  isRelicEquipped(id) { return this.getEquippedRelic() === id; }
  recordBossKill(id)   { if (!this.bossKills[id]) { this.bossKills[id] = true; this._save(); } }
  hasBossKill(id)      { return this.bossKills[id] === true; }

  // MILESTONE 2 / Slice B — an Act 1 stage boss PAYS its relic instead of selling it. Writes into
  // the SAME `this.relics` store every other relic uses (no parallel inventory), and returns true
  // only on the very first grant so a duplicate death callback can never pay twice.
  // Unknown ids are refused, so forged/renamed save data cannot inject a relic that has no def.
  grantStageRelic(id) {
    if (!RELIC_DEFS.some(r => r.id === id)) return false;   // invalid id → ignored, safe fallback
    if (!this.relics || typeof this.relics !== 'object') this.relics = {};
    if (this.relics[id] === true) return false;             // already owned → no duplicate reward
    this.relics[id] = true;
    this._save();
    return true;
  }

  tryUnlockRelic(id) {
    const def = RELIC_DEFS.find(r => r.id === id);
    if (!def)                                  return 'invalid';
    if (this.relics[id])                       return 'owned';
    // Category availability (PHENIX_DESIGN_DECISIONS A9): boss relics need the boss kill;
    // character relics need the character unlocked (stage-gated); universal relics need some
    // campaign progress; arena relics gate through their Endless clear flag (def.req).
    if (def.req && !this.bossKills[def.req])                       return 'req';
    if (def.reqChar && !this.isCharacterUnlocked(def.reqChar))     return 'req';
    if (def.type === 'universal' && (this.stagesCleared || 0) < 1) return 'req';
    if (this.protocolFragments < RELIC_FRAGMENT_COST || this.credits < RELIC_GRID_COST) return 'poor';
    this.protocolFragments -= RELIC_FRAGMENT_COST;
    this.credits          -= RELIC_GRID_COST;
    this.relics[id] = true;
    this._save();
    return 'ok';
  }

  // ─── Run history ─────────────────────────────────────────────────────────────
  // Records { time, score, level, char, mode, date } (up to 20, newest first)
  recordRun(entry) {
    // Cumulative Eddie survival (any mode) — powers the OST jukebox unlocks (reachable from Act 1).
    if ((entry.char || entry.character) === 'eddie')
      this.totalEddieTime = (this.totalEddieTime || 0) + Math.max(0, Math.floor(entry.time || 0));
    this.runHistory.unshift({
      time:  Math.floor(entry.time  || 0),
      score: Math.floor(entry.score || 0),
      level: Math.floor(entry.level || 0),
      char:  entry.char  || 'Unknown',
      mode:  entry.mode  || 'Act 1',
      date:  new Date().toLocaleDateString(),
    });
    if (this.runHistory.length > 20) this.runHistory.length = 20;
    this._save();
  }
  getRunHistory() { return this.runHistory || []; }

  // ─── CHAOS LEDGER ───────────────────────────────────────────────────────────
  // One entry per Chaos run: what the run WAS, not what it earned. Nothing here is spendable and
  // nothing gates on it, so it can never affect balance — it exists so a run leaves a trace.
  // Newest first, hard-capped at 20 like runHistory.
  recordChaosRun(entry) {
    if (!entry || typeof entry !== 'object') return null;
    if (!Array.isArray(this.chaosLedger)) this.chaosLedger = [];
    const e = {
      char:      entry.char || 'Unknown',
      law:       entry.law || null,                       // null = ran with NO LAW, a real state
      secs:      Math.max(0, Math.floor(entry.secs || 0)),
      rank:      entry.rank || 'BRONZE',
      kills:     Math.max(0, Math.floor(entry.kills || 0)),
      titans:    Math.max(0, Math.floor(entry.titans || 0)),
      corrupted: Math.max(0, Math.floor(entry.corrupted || 0)),
      // Which contract the run carried, and whether it was completed. null = a legacy entry from
      // before contracts existed, which the renderers must not print as "failed".
      contract:     entry.contract || null,
      contractDone: entry.contract ? !!entry.contractDone : false,
      date:      new Date().toLocaleDateString(),
    };
    this.chaosLedger.unshift(e);
    if (this.chaosLedger.length > 20) this.chaosLedger.length = 20;
    this._save();
    return e;
  }
  getChaosLedger() { return this.chaosLedger || []; }

  // ─── Eden Core narrative methods ────────────────────────────────────────────
  getEdenMemory()  { return Math.min(100, Math.max(0, this.edenMemoryPercent || 0)); }

  addEdenMemory(amount) {
    if (!amount || amount <= 0) return;
    this.edenMemoryPercent = Math.min(100, (this.edenMemoryPercent || 0) + amount);
    this._save();
  }

  // Add Protocol Fragments (e.g. Null Fragment from arena clear). Safe — clamps negative to 0.
  addProtocolFragment(n) {
    if (!n || n <= 0) return;
    this.protocolFragments = Math.max(0, (this.protocolFragments || 0) + n);
    this._save();
  }

  // ── GRID FORGE: convert surplus Cores(grids) into Protocol Fragments ────────────────
  // Economy measurement (2026-07-18): a typical run earns ~37 grids per 1 PF, while
  // finishing all content needs only 6.63 — so grids are ~5.6x oversupplied and every
  // grid purchase is done by ~run 32, while PF content needs ~179 runs. This drains the
  // surplus without trivialising PF (rate chosen to absorb the ~30.5 excess grids per PF).
  //
  // LOOP SAFETY (critical): getProtocolFragmentsEarned() returns max(ledger, balance), and
  // that value drives the PILOT LEVEL, which itself pays out grids. Adding PF to the balance
  // WITHOUT excluding it would feed grids -> PF -> level -> grids: the exact runaway that
  // corrupted saves before (see the economyRepairV2 block in _load). We therefore add the
  // converted amount to rewardedPFTotal, the existing exclusion used by level rewards, so
  // forged PF can never raise the pilot level.
  convertGridsToPF(fragments = 1) {
    const n = Math.max(1, Math.floor(Number(fragments) || 0));
    const cost = n * GRID_TO_PF_RATE;
    if ((this.credits || 0) < cost) return { ok: false, reason: 'insufficient', cost };
    this.credits = Math.max(0, (this.credits || 0) - cost);
    this.protocolFragments = Math.max(0, (this.protocolFragments || 0) + n);
    this.rewardedPFTotal   = Math.max(0, (this.rewardedPFTotal || 0) + n);   // loop-proof
    this._save();
    return { ok: true, spent: cost, gained: n };
  }

  // How many fragments the current grid balance could forge.
  affordableForgedPF() { return Math.floor((this.credits || 0) / GRID_TO_PF_RATE); }

  addSystemMessage(text) {
    if (!text) return;
    if (!Array.isArray(this.systemFeedMessages)) this.systemFeedMessages = [];
    // Deduplicate — don't store same message twice in a row
    if (this.systemFeedMessages.length > 0 && this.systemFeedMessages[0].text === text) return;
    this.systemFeedMessages.unshift({ text, ts: Date.now() });
    if (this.systemFeedMessages.length > 8) this.systemFeedMessages.length = 8;
    this._save();
  }

  getSystemFeed() {
    if (!Array.isArray(this.systemFeedMessages)) return [];
    return this.systemFeedMessages.slice(0, 5);
  }

  recordBossEcho(id) {
    if (!this.bossEchoes) this.bossEchoes = {};
    if (!this.bossEchoes[id]) { this.bossEchoes[id] = true; this._save(); return true; }
    return false; // already archived
  }

  hasBossEcho(id) { return !!(this.bossEchoes && this.bossEchoes[id]); }

  // Returns true the FIRST time this threshold is crossed, false on repeats.
  checkAndRecordMilestone(threshold) {
    if (!this.edenMilestonesSeen) this.edenMilestonesSeen = {};
    if (this.edenMilestonesSeen[threshold]) return false;
    if (this.getEdenMemory() >= threshold) {
      this.edenMilestonesSeen[threshold] = true;
      this._save();
      return true;
    }
    return false;
  }

  hasMilestone(threshold) { return !!(this.edenMilestonesSeen && this.edenMilestonesSeen[threshold]); }

  // One-fire guard: returns true the first time Eden Memory >= threshold.
  // Subsequent calls return false. Safe with old saves (defaults to {}).
  checkAndRecordSystemLog(threshold) {
    if (!this.systemLogsSeen) this.systemLogsSeen = {};
    if (this.systemLogsSeen[threshold]) return false;
    if (this.getEdenMemory() < threshold) return false;
    this.systemLogsSeen[threshold] = true;
    this._save();
    return true;
  }
  hasSystemLog(threshold) { return !!(this.systemLogsSeen && this.systemLogsSeen[threshold]); }

  // ─── Vessel system ─────────────────────────────────────────────────────────
  isVesselUnlocked(id) { return this.unlockedVessels[id] === true; }

  getSelectedVessel() { return this.selectedVessel || 'alpha_phoenix'; }

  selectVessel(id) {
    if (!this.isVesselUnlocked(id)) return false;
    this.selectedVessel = id;
    this._save();
    return true;
  }

  // Purchase a vessel. Deducts Grids + Fragments. Returns 'ok'|'owned'|'poor'.
  /** Direct condition-based vessel unlock (e.g. Glitch Phantom survival condition). */
  unlockVessel(id) {
    if (this.unlockedVessels[id]) return false;
    this.unlockedVessels[id] = true;
    this._save();
    return true;
  }

  tryBuyVessel(id, costGrids, costFragments) {
    if (this.isVesselUnlocked(id)) return 'owned';
    // Endless-tier vessels are locked until the campaign is fully cleared (Endless unlocked).
    // Only Grid Eraser (campaign unlock) + Alpha Phoenix (starter) are available during the campaign.
    if ((id === 'null_singularity' || id === 'glitch_phantom' || id === 'overclocked_vanguard')
        && !this.isEndlessUnlocked()) return 'locked';
    if (this.credits < costGrids || this.protocolFragments < costFragments) return 'poor';
    this.credits -= costGrids;
    this.protocolFragments -= costFragments;
    this.unlockedVessels[id] = true;
    this._save();
    return 'ok';
  }

  // ─── Cyber-Pet system ─────────────────────────────────────────────────────
  isPetUnlocked(id) { return this.unlockedPets[id] === true; }
  getSelectedPets() {
    // Phase 13 fix (save matrix case 9): a pet id that was never unlocked (corrupted or
    // deprecated save data) is dropped with a warning instead of spawning a broken pet.
    const list = (this.selectedPets || []).filter(id => {
      if (this.unlockedPets && this.unlockedPets[id]) return true;
      if (id) console.warn('[Meta] unknown/locked pet id ignored:', id);
      return false;
    });
    return list.slice(0, this.petSlots || 1);
  }
  getPetSlots() { return this.petSlots || 1; }

  selectPet(slotIndex, petId) {
    if (!this.isPetUnlocked(petId)) return false;
    if (slotIndex < 0 || slotIndex >= this.petSlots) return false;
    if (!Array.isArray(this.selectedPets)) this.selectedPets = [];
    // Prevent duplicate: if pet is in another slot, swap
    const existingIdx = this.selectedPets.indexOf(petId);
    if (existingIdx >= 0 && existingIdx !== slotIndex) {
      this.selectedPets[existingIdx] = this.selectedPets[slotIndex] || null;
    }
    this.selectedPets[slotIndex] = petId;
    // Clean up nulls at end
    while (this.selectedPets.length > this.petSlots) this.selectedPets.pop();
    this._save();
    return true;
  }

  deselectPet(slotIndex) {
    if (!Array.isArray(this.selectedPets)) return;
    if (slotIndex >= 0 && slotIndex < this.selectedPets.length) {
      this.selectedPets.splice(slotIndex, 1);
      this._save();
    }
  }

  // Unlock 2nd pet slot. Costs Fragments. Returns 'ok'|'owned'|'poor'.
  tryUnlockPetSlot() {
    if (this.petSlots >= 2) return 'owned';
    const cost = 6; // 6 Protocol Fragments for 2nd slot
    if (this.protocolFragments < cost) return 'poor';
    this.protocolFragments -= cost;
    this.petSlots = 2;
    this._save();
    return 'ok';
  }

  // Purchase a pet. Returns 'ok'|'owned'|'poor'.
  tryBuyPet(id, costGrids, costFragments) {
    if (this.isPetUnlocked(id)) return 'owned';
    // Endless-tier pets are locked until Endless unlocks; only Byte-Mite (campaign/starter) is early.
    if ((id === 'data_miner_drone' || id === 'firewall_sentinel' || id === 'error_code_bomber')
        && !this.isEndlessUnlocked()) return 'locked';
    if (this.credits < costGrids || this.protocolFragments < costFragments) return 'poor';
    this.credits -= costGrids;
    this.protocolFragments -= costFragments;
    this.unlockedPets[id] = true;
    this._save();
    return 'ok';
  }

}