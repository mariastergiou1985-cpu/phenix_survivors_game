// PHENIX: NULL EDEN — EDEN FATE ENGINE asset pipeline.
// Loads the supplied art pack, composites it as independent layers, and animates it.
// It draws NO artwork of its own: a slot with no asset renders a labelled dev placeholder
// (visible only while allowPlaceholders is true) so layout can be validated before the pack lands.
//
// Contract with EdenFateEngine.js: this module READS engine state and writes nothing.
//   engine.overlayOpen, engine.rollElapsed, engine.result (0-5), engine.revealed
// The CONTINUE hitbox is owned by the engine and is never moved here.

const TAU = Math.PI * 2;
const clamp01 = t => t < 0 ? 0 : t > 1 ? 1 : t;
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);

/* ───────────────────────────── asset loading ─────────────────────────────── */
export class FateAssetPack {
  constructor(layout, baseUrl = 'assets/ui/fate/') {
    this.layout = layout; this.base = baseUrl;
    this.img = new Map(); this.missing = []; this.loaded = false; this.report = null;
  }
  _one(file) {
    return new Promise(res => {
      const im = new Image();
      im.onload  = () => res({ file, im, ok: true,  w: im.naturalWidth, h: im.naturalHeight });
      im.onerror = () => res({ file, im: null, ok: false });
      im.src = this.base + file;
    });
  }
  /** Loads every file the layout names. Never throws: a missing file disables its layer. */
  async load() {
    const want = [];
    for (const L of this.layout.layers) {
      if (L.type === 'image')    want.push({ L, key: L.id, file: L.asset });
      if (L.type === 'imageSet') {
        if (L.states) for (const s of L.states) want.push({ L, key: `${L.id}:${s}`, file: L.asset.replace('{state}', s) });
        else for (let n = 1; n <= L.count; n++)  want.push({ L, key: `${L.id}:${n}`, file: L.asset.replace('{n}', n) });
      }
    }
    const got = await Promise.all(want.map(w => this._one(w.file)));
    const sizeIssues = [];
    got.forEach((g, i) => {
      const w = want[i];
      if (!g.ok) { this.missing.push(w.file); return; }
      this.img.set(w.key, g.im);
      const r = w.L.rect || w.L.size;
      if (r && (g.w !== r.w || g.h !== r.h))
        sizeIssues.push(`${w.file}: delivered ${g.w}x${g.h}, layout expects ${r.w}x${r.h}`);
    });
    this.loaded = true;
    this.report = { total: want.length, present: this.img.size, missing: [...this.missing], sizeIssues };
    return this.report;
  }
  has(key) { return this.img.has(key); }
  get(key) { return this.img.get(key); }
}

/* ───────────────────────────── renderer ──────────────────────────────────── */
export class FateAssetRenderer {
  constructor(pack, rewards, { allowPlaceholders = true } = {}) {
    this.pack = pack; this.layout = pack.layout; this.rewards = rewards;
    this.allowPlaceholders = allowPlaceholders;
    this.L = Object.fromEntries(this.layout.layers.map(l => [l.id, l]));
    this.anim = this.layout.animation;
    this._btnPressT = 0;
  }

  /** Centre of sector n (0-5) on the icon ring, in design space. */
  sectorAngle(n) {
    const base = this.L.roulette_base;
    return ((base.sectorZeroAt + n * base.sectorSweep) * Math.PI) / 180;
  }
  iconCentre(n) {
    const b = this.L.roulette_base, ic = this.L.icons, a = this.sectorAngle(n);
    return { x: b.rect.x + Math.cos(a) * ic.ringRadius, y: b.rect.y + Math.sin(a) * ic.ringRadius };
  }

  /** The face the wheel is showing right now — the single source of truth for art + text. */
  liveFace(engine) {
    if (engine.revealed) return engine.result;
    const t = clamp01(engine.rollElapsed / this.layout.contracts.rollSeconds);
    // The wheel must DECELERATE INTO the winning face, not snap to it at the reveal.
    // steps = how many faces the cycle advances over the whole roll; starting `steps` behind the
    // result means easeOutCubic(1) lands exactly on `result`, so the last frame before the reveal
    // and the first frame after it show the same face.
    const steps = Math.round(this.anim.dice.spinRevolutions * 6);
    const start = ((engine.result - steps) % 6 + 6) % 6;
    return (start + Math.floor(easeOutCubic(t) * steps)) % 6;
  }

  notifyPressed() { this._btnPressT = 0.14; }

  _place(ctx, L, img, extra = {}) {
    const r = extra.rect || L.rect;
    let x = r.x, y = r.y;
    if (L.anchor === 'center')     { x -= r.w / 2; y -= r.h / 2; }
    if (L.anchor === 'topcenter')  { x -= r.w / 2; }
    if (img) ctx.drawImage(img, x, y, r.w, r.h);
    return { x, y, w: r.w, h: r.h };
  }

  _placeholder(ctx, box, label, size) {
    if (!this.allowPlaceholders) return;
    ctx.save();
    ctx.setLineDash([7, 5]); ctx.strokeStyle = '#ff4f7a'; ctx.lineWidth = 1.5;
    ctx.strokeRect(box.x + .5, box.y + .5, box.w - 1, box.h - 1);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,79,122,.10)'; ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.fillStyle = '#ff9fb6'; ctx.font = 'bold 11px Consolas, monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, box.x + box.w / 2, box.y + box.h / 2 - 7);
    ctx.font = '10px Consolas, monospace'; ctx.fillStyle = 'rgba(255,159,182,.75)';
    ctx.fillText(size, box.x + box.w / 2, box.y + box.h / 2 + 8);
    ctx.restore();
  }

  draw(ctx, engine, width, height) {
    if (!engine.overlayOpen) return;
    const D = this.layout.designSpace;
    const face = this.liveFace(engine);
    const revealed = engine.revealed;
    const since = Math.max(0, engine.rollElapsed - this.layout.contracts.rollSeconds);
    const reward = this.rewards[engine.result];
    const P = this.pack;

    ctx.save();
    // z0 — battlefield dim (generated, never opaque)
    const dim = ctx.createRadialGradient(width / 2, height / 2, height * .18, width / 2, height / 2, height * .95);
    dim.addColorStop(0, 'rgba(2,6,13,.70)'); dim.addColorStop(1, 'rgba(1,3,8,.93)');
    ctx.fillStyle = dim; ctx.fillRect(0, 0, width, height);
    ctx.scale(width / D.w, height / D.h);
    ctx.textBaseline = 'alphabetic';

    // z9 — dark plate under the frame (the frame art has a transparent centre)
    {
      const L = this.L.inner_fill;
      if (L && (L.opacity ?? 0) > 0) {
        const r = L.rect;
        ctx.save(); ctx.globalAlpha = L.opacity;
        const pg = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
        pg.addColorStop(0, '#0b1726'); pg.addColorStop(.55, '#070f1c'); pg.addColorStop(1, '#050b15');
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, L.radius || 0); ctx.fill();
        ctx.restore();
      }
    }

    // z10 — panel frame
    {
      const L = this.L.panel_frame, box = this._place(ctx, L, P.get('panel_frame'));
      if (!P.has('panel_frame')) this._placeholder(ctx, box, 'fate_panel_frame.png', `${L.rect.w}x${L.rect.h}`);
    }

    // z20 — title (engine text, not art)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d5f6ff'; ctx.font = 'bold 34px Consolas, monospace';
    ctx.fillText('EDEN FATE ENGINE', 640, 118);
    ctx.fillStyle = 'rgba(98,234,255,.9)'; ctx.font = 'bold 12px Consolas, monospace';
    ctx.fillText('FATE CORE SYNCHRONIZED', 640, 138);

    // z30 — roulette base
    {
      const L = this.L.roulette_base, box = this._place(ctx, L, P.get('roulette_base'));
      if (!P.has('roulette_base')) this._placeholder(ctx, box, 'fate_roulette_base.png', `${L.rect.w}x${L.rect.h}`);
    }

    // z40 — sector illumination (winner steady-pulses, others cycle during the roll)
    {
      const L = this.L.sector_glow, a = this.anim.sector;
      const alpha = revealed
        ? a.winnerGlowMin + (a.winnerGlowMax - a.winnerGlowMin) * (.5 + .5 * Math.sin(since * TAU * a.winnerPulseHz))
        : .75;
      const key = `sector_glow:${face + 1}`;
      if (P.has(key)) {
        ctx.save(); ctx.globalCompositeOperation = L.blend || 'lighter'; ctx.globalAlpha = alpha;
        this._place(ctx, L, P.get(key)); ctx.restore();
      }
    }

    // z50 — buff icons
    {
      const L = this.L.icons;
      for (let n = 0; n < 6; n++) {
        const c = this.iconCentre(n), hot = n === face;
        const s = hot ? L.size.w * 1.08 : L.size.w;
        const rect = { x: c.x, y: c.y, w: s, h: s };
        const key = `icons:${n + 1}`;
        ctx.save(); ctx.globalAlpha = hot ? 1 : .55;
        const box = this._place(ctx, { ...L, rect, anchor: 'center' }, P.get(key));
        ctx.restore();
        if (!P.has(key)) this._placeholder(ctx, box, `fate_icon_${n + 1}.png`, `${L.size.w}x${L.size.h}`);
      }
    }

    // z70 — energy sheet (optional; self-disables when absent)
    {
      const L = this.L.energy_vfx;
      const f = 1 + (Math.floor(engine.rollElapsed * (L.fps || 24)) % L.count);
      const key = `energy_vfx:${f}`;
      if (P.has(key)) {
        ctx.save(); ctx.globalCompositeOperation = L.blend || 'lighter';
        ctx.globalAlpha = revealed ? .55 : .9;
        this._place(ctx, L, P.get(key)); ctx.restore();
      }
    }

    // z60/61 — die shell + pip overlay, spun then settled
    {
      const Ls = this.L.dice_shell, d = this.anim.dice;
      const t = clamp01(engine.rollElapsed / this.layout.contracts.rollSeconds);
      let rot = easeOutCubic(t) * d.spinRevolutions * TAU;
      if (revealed && since < d.settleSeconds) {
        const k = 1 - since / d.settleSeconds;
        rot += Math.sin(since * 34) * (d.settleWobbleDeg * Math.PI / 180) * k;
      }
      const scale = revealed ? 1 + .035 * Math.sin(since * 3.1) : 1 - .06 * (1 - easeOutCubic(t));
      ctx.save();
      ctx.translate(Ls.rect.x, Ls.rect.y); ctx.rotate(rot); ctx.scale(scale, scale);
      ctx.translate(-Ls.rect.x, -Ls.rect.y);
      const shellBox = this._place(ctx, Ls, P.get('dice_shell'));
      const pipKey = `dice_pips:${face + 1}`;
      if (P.has(pipKey)) this._place(ctx, this.L.dice_pips, P.get(pipKey));
      ctx.restore();
      if (!P.has('dice_shell')) this._placeholder(ctx, shellBox, 'fate_dice_shell.png', `${Ls.rect.w}x${Ls.rect.h}`);
      else if (!P.has(pipKey)) this._placeholder(ctx, shellBox, `fate_dice_pips_${face + 1}.png`, `${Ls.rect.w}x${Ls.rect.h}`);
    }

    // cinematic reveal — generated light only, no artwork
    if (revealed && since < this.anim.reveal.flashSeconds) {
      const k = 1 - since / this.anim.reveal.flashSeconds;
      const b = this.L.roulette_base.rect;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = k * .85; ctx.strokeStyle = reward.color; ctx.lineWidth = 2 + 10 * k;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.w * .32 + this.anim.reveal.ringExpandPx * (1 - k), 0, TAU); ctx.stroke();
      ctx.globalAlpha = k * .22; ctx.fillStyle = reward.color; ctx.fillRect(0, 0, D.w, D.h);
      ctx.restore();
    }

    // z80 — reward panel + text
    {
      const L = this.L.reward_panel;
      const slide = revealed ? this.anim.reveal.panelSlideInPx * (1 - clamp01(since / .3)) : 0;
      const rect = { ...L.rect, y: L.rect.y + slide };
      const box = this._place(ctx, L, P.get('reward_panel'), { rect });
      if (!P.has('reward_panel')) this._placeholder(ctx, box, 'fate_reward_panel.png', `${L.rect.w}x${L.rect.h}`);
      ctx.save(); ctx.globalAlpha = revealed ? clamp01(since / .25) : 1;
      ctx.textAlign = 'center';
      ctx.fillStyle = revealed ? reward.color : '#66dfff';
      ctx.font = 'bold 19px Consolas, monospace';
      ctx.fillText(revealed ? `${String(engine.result + 1).padStart(2, '0')}  //  ${reward.name}`
                            : this.rewards[face].name, 640, rect.y + 25);
      ctx.fillStyle = '#cfe2ec'; ctx.font = '12px Consolas, monospace';
      ctx.fillText(revealed ? `${reward.desc}   |   ${reward.duration}s`
                            : 'EQUAL 1 / 6 CHANCE PER FACE', 640, rect.y + 44);
      ctx.restore();
    }

    // z90 — button, locked to the engine's hitbox
    {
      const L = this.L.button, hb = this.layout.contracts.continueHitbox;
      if (this._btnPressT > 0) this._btnPressT = Math.max(0, this._btnPressT - 1 / 60);
      const state = this._btnPressT > 0 ? 'pressed' : (revealed ? 'ready' : 'idle');
      const key = `button:${state}`;
      ctx.save();
      if (state === 'ready') ctx.globalAlpha = .85 + .15 * (.5 + .5 * Math.sin(since * TAU * this.anim.button.readyPulseHz));
      else if (state === 'idle') ctx.globalAlpha = .45;
      const box = this._place(ctx, { ...L, rect: hb, anchor: 'topleft' }, P.get(key));
      ctx.restore();
      if (!P.has(key)) this._placeholder(ctx, box, `fate_button_${state}.png`, `${hb.w}x${hb.h}  (LOCKED HITBOX)`);
      ctx.save(); ctx.textAlign = 'center';
      ctx.globalAlpha = revealed ? 1 : .5;
      ctx.fillStyle = '#e8fbff'; ctx.font = 'bold 18px Consolas, monospace';
      ctx.fillText(revealed ? 'CONTINUE   [ ENTER / A ]' : 'ROLLING...', 640, hb.y + 31);
      ctx.restore();
    }

    ctx.textAlign = 'left';
    ctx.restore();
  }
}
