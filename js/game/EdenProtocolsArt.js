// EDEN PROTOCOLS — art map and loader.  Milestone C1.
//
// An ES module, not JSON: the packaged Electron build runs over file://, where fetch() is blocked.
// Every path below is an EXISTING tracked asset or one of the nine new protocol layers. Nothing
// here generates artwork, and no hero, outfit or boss image is ever substituted for another.

export const PROTOCOL_V = '20261225020000';

export const LAYERS = Object.freeze({
  arena: 'assets/ui/protocols/duel/arena_background.png',
  hq:    'assets/ui/protocols/hq/headquarters_background.png',
  frame: 'assets/ui/protocols/duel/card_frame.png',
  plate: 'assets/ui/protocols/shared/metal_plate.png',
});

// The visible plate inside metal_plate.png (alpha>=128 bounding box), so bevels are never stretched.
export const PLATE_SRC = Object.freeze({ sx: 28, sy: 147, sw: 2117, sh: 422 });

// Native safe regions of card_frame.png, normalized.
export const FRAME_SAFE = Object.freeze({ ax:.13, ay:.19, aw:.74, ah:.57, socx:.17, socy:.11, ty:.815, th:.085, tw:.70 });

export const CARD_ART = Object.freeze({
  "pulse_shot": "assets/weapons/rail-spike.png",
  "system_crash": "assets/weapons/tactical/System Reboot.png",
  "firewall": "assets/weapons/tactical/Firewall Matrix.png",
  "tactical_relay": "assets/weapons/sentry-drone.png",
  "disrupt": "assets/ui/protocols/cards/disrupt.png",
  "surge": "assets/weapons/tactical/Overclock.png",
  "sig_marrow_pulse": "assets/weapons/vfx/bonecircuit_storm.png",
  "sig_ossuary_shell": "assets/weapons/fusions/skeleton_warrior/fus_ossuary_impaler.png",
  "sig_bone_shockwave": "assets/effects/attacks/bone_shockwave.png",
  "sig_crescent_dash": "assets/ui/protocols/cards/sig_crescent_dash.png",
  "sig_reflex_step": "assets/weapons/crescent_aura.png",
  "sig_lightning_chain": "assets/weapons/fusions/taekwondo_girl/fus_null_storm_eye.png",
  "sig_flame_arc": "assets/weapons/nexus/arm_inferno_crescent_aura.png",
  "sig_heat_shield": "assets/weapons/fusions/cyber_arm_hero/fus_scrapstorm_foundry.png",
  "sig_overdrive_beam": "assets/weapons/nexus/arm_missile_barrage_overdrive.png",
  "sig_rage_strike": "assets/weapons/nexus/brawler_heavy_impact_burst.png",
  "sig_iron_stance": "assets/weapons/fusions/brawler_warrior/fus_tectonic_maw.png",
  "sig_rage_burst": "assets/weapons/fusions/brawler_warrior/fus_pyroclast_payload.png",
  "sig_precision_strike": "assets/weapons/arrow_assasin.png",
  "sig_shadow_reposition": "assets/abilities/ultimates/assassin_clone_chrome_clone.png",
  "sig_phantom_strike": "assets/abilities/ultimates/assassin_clone_phantom_clone.png",
  "sig_emp_shockwave": "assets/ui/protocols/cards/sig_emp_shockwave.png",
  "sig_glitch_dash": "assets/weapons/fusions/japan_phasewalker/fus_event_horizon_roulette.png",
  "sig_digital_singularity": "assets/weapons/fusions/japan_phasewalker/fus_die_of_fates.png",
  "sig_toxic_sniper": "assets/weapons/toxic_bullet.png",
  "sig_plague_trail": "assets/weapons/vfx/venom_shroud.png",
  "sig_orbital_katana": "assets/weapons/katana.png",
  "sig_cataclysm_pulse": "assets/ui/protocols/cards/sig_cataclysm_pulse.png",
  "sig_cataclysm_guard": "assets/relics/oni_blood_circuit.png",
  "sig_quad_laser_array": "assets/weapons/vfx/cataclysm_chain.png",
  "sig_red_thunder": "assets/weapons/solo_red_thunder.png",
  "sig_riff_shield": "assets/ui/protocols/cards/sig_riff_shield.png",
  "sig_last_riff": "assets/abilities/ultimates/eddie_ultimate.png",
  "sig_plasma_gauntlet": "assets/weapons/Cyber-Gauntlets Injection.png",
  "sig_ironframe": "assets/weapons/fusions/dimis_kickboxer/fus_aegis_of_judgement.png",
  "sig_cyber_angel_nova": "assets/abilities/ultimates/cyber_angel_divine.png"
});
export const ECHO_ART = Object.freeze({
  "echo_ai_overlord": "assets/enemies/bosses/ai_overlord.png",
  "echo_cyber_serpent": "assets/enemies/bosses/cyber_serpent_boss.png",
  "echo_matrix_annihilator": "assets/enemies/bosses/matrix_annihilator.png"
});
/** Base portraits only. The live outfit is resolved through MetaProgress at runtime. */
export const HERO_ART_FALLBACK = Object.freeze({
  "skeleton_warrior": "assets/characters/skeleton_warrior.png",
  "taekwondo_girl": "assets/characters/taekwondo_girl.png",
  "cyber_arm_hero": "assets/characters/cyber_arm_hero.png",
  "brawler_warrior": "assets/characters/brawler_warrior.png",
  "assassin_clone": "assets/characters/assassin_clone.png",
  "japan_phasewalker": "assets/characters/endless/japan_phasewalker.png",
  "euclid_vector": "assets/characters/endless/euclid_vector.png",
  "oni_cataclysm_protocol": "assets/characters/endless/oni_cataclysm_protocol.png",
  "eddie": "assets/characters/eddie_thunder_guitar.png",
  "dimis_kickboxer": "assets/characters/dimis_kickboxer.png"
});

const _cache = new Map();

/** Decode once, reuse. Resolves to null instead of throwing, so a missing file fails closed. */
export function loadImage(path) {
  if (_cache.has(path)) return _cache.get(path);
  const p = new Promise((res) => {
    const i = new Image();
    i.onload  = () => res(i);
    i.onerror = () => { console.warn('[EdenProtocols] missing asset: ' + path); res(null); };
    i.src = path + '?v=' + PROTOCOL_V;
  });
  _cache.set(path, p);
  return p;
}

/**
 * Preloads every layer and card illustration. Returns { ok, missing[] } — the caller disables the
 * feature and shows a readable notice rather than drawing invented art.
 */
export async function preloadProtocolArt() {
  const paths = [...Object.values(LAYERS), ...Object.values(CARD_ART), ...Object.values(ECHO_ART)];
  const imgs = await Promise.all(paths.map(loadImage));
  const missing = paths.filter((p, i) => !imgs[i]);
  return { ok: missing.length === 0, missing };
}

export function cached(path) {
  const p = _cache.get(path);
  return p && p.__img ? p.__img : null;
}

/** Synchronous accessor built after preload, so the render loop never awaits. */
export const IMG = Object.create(null);
export async function materialise() {
  const paths = [...Object.values(LAYERS), ...Object.values(CARD_ART), ...Object.values(ECHO_ART)];
  await Promise.all(paths.map(async (p) => { IMG[p] = await loadImage(p); }));
  return IMG;
}

/**
 * The hero image the game itself would show: the selected unlocked outfit when there is one, and
 * that hero's own authorised default art otherwise. Never another hero.
 */
export async function heroImage(game, charId) {
  try {
    const outfit = game?.meta?.getSelectedOutfit?.(charId) || 'default';
    if (outfit !== 'default' && game?.meta?.getOutfitAsset) {
      const path = game.meta.getOutfitAsset(charId, outfit);
      if (path) { const im = await loadImage(path); if (im) return im; }
    }
  } catch (e) { console.warn('[EdenProtocols] outfit lookup failed for ' + charId, e); }
  const pre = game?._charImages?.[charId];
  if (pre && pre.complete && pre.naturalWidth > 0) return pre;      // already decoded by the game
  const fb = HERO_ART_FALLBACK[charId];
  return fb ? await loadImage(fb) : null;
}
