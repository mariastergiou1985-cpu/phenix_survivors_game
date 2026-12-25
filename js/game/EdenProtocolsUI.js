// EDEN PROTOCOLS — Cyber Deck Duel renderer and input.  Milestone C1.
//
// Rendering and input only. All rules live in CyberDeckDuel.js, which is byte-identical to the
// approved A.2 module; nothing here re-implements the maths, and every number drawn comes from
// the engine's snapshot or the immutable catalog.
//
// Draws into the game's own 1280x720 canvas. No DOM, no storage, no network, no fetch.

import { DUEL_STATE, DUEL_OUTCOME } from './CyberDeckDuel.js?v=20261225020000';
import { cardById } from './EdenProtocolsCatalog.js?v=20261225020000';
import { LAYERS, PLATE_SRC, FRAME_SAFE, CARD_ART, ECHO_ART, IMG } from './EdenProtocolsArt.js?v=20261225020000';

const W = 1280, H = 720;
const ROLE_TINT = { attack: '255,110,110', defense: '120,180,255', utility: '190,150,255', signature: '255,200,120' };

export const HERO_NAMES = Object.freeze({
  skeleton_warrior: 'Cyber Skeleton Warrior', taekwondo_girl: 'Neon Taekwondo Girl',
  cyber_arm_hero: 'Cyber Arm Hero', brawler_warrior: 'Brawler Warrior',
  assassin_clone: 'Assassin Clone', japan_phasewalker: 'Japan Phasewalker',
  euclid_vector: 'Euclid Vector', oni_cataclysm_protocol: 'Oni Cataclysm Protocol',
  eddie: 'Eddie', dimis_kickboxer: 'Dimi Kickboxer',
});

export class EdenProtocolsUI {
  constructor() {
    this.focus = 0;
    this.detail = null;          // the large touch/controller card panel
    this.anim = null;
    this.heroImg = null;
    this.compact = false;        // set by the host from the live canvas scale
    this.reduced = false;
    this._L = this._layout(false);
  }

  _layout(compact) {
    const L = {
      pBar: { x: 20, y: 18, w: 396, h: 28 }, eBar: { x: 864, y: 18, w: 396, h: 28 },
      intent: { x: 462, y: 10, w: 356, h: 92 },
      hero: { x: 8, y: 96, w: 330, h: 262 }, echo: { x: 942, y: 96, w: 330, h: 262 },
      arena: { x: 350, y: 108, w: 580, h: 250 },
      card: { w: 180, gap: 56, y: 365, h: 240 }, strip: { y: 610, h: 34 },
      resolve: { x: 1024, y: 652, w: 236, h: 56 }, back: { x: 20, y: 652, w: 180, h: 56 },
      mid: { x: 424, y: 652, w: 420, h: 56 },
    };
    if (compact) {
      // 44 CSS px at the measured landscape scale needs ~92 design px, so the action row grows and
      // the card band lifts. The fighter boxes shrink with it: the independent QA found cards and
      // focus rings touching a fighter's foot at narrow landscape.
      L.hero = { x: 6, y: 92, w: 268, h: 200 }; L.echo = { x: 1006, y: 92, w: 268, h: 200 };
      L.card.y = 312; L.card.h = 196; L.strip.y = 514; L.strip.h = 30;
      L.resolve = { x: 978, y: 572, w: 282, h: 98 }; L.back = { x: 20, y: 572, w: 250, h: 98 };
      L.mid = { x: 290, y: 572, w: 660, h: 98 };
    }
    L.card.x0 = Math.round((W - (4 * L.card.w + 3 * L.card.gap)) / 2);
    return L;
  }

  setCompact(on) {
    if (on === this.compact) return;
    this.compact = on; this._L = this._layout(on);
  }

  cardRect(i) { const L = this._L; return { x: L.card.x0 + i * (L.card.w + L.card.gap), y: L.card.y, w: L.card.w, h: L.card.h }; }
  stripRect(i) { const L = this._L; return { x: L.card.x0 + i * (L.card.w + L.card.gap), y: L.strip.y, w: L.card.w, h: L.strip.h }; }
  static hit(r, x, y) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  // ── primitives ─────────────────────────────────────────────────────────────
  _cover(ctx, im, r) {
    if (!im) return;
    const s = Math.max(r.w / im.width, r.h / im.height), w = im.width * s, h = im.height * s;
    ctx.drawImage(im, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h);
  }
  _plate(ctx, r, alpha = 1) {
    const im = IMG[LAYERS.plate]; if (!im) return;
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.drawImage(im, PLATE_SRC.sx, PLATE_SRC.sy, PLATE_SRC.sw, PLATE_SRC.sh, r.x, r.y, r.w, r.h);
    ctx.restore();
  }
  _text(ctx, s, x, y, o = {}) {
    ctx.fillStyle = o.col || '#dff2ff'; ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = `${o.weight || ''} ${o.size || 13}px ${o.font || "'Share Tech Mono'"},ui-monospace,monospace`.trim();
    ctx.fillText(s, x, y);
  }
  _round(ctx, r, rad) {
    ctx.beginPath();
    ctx.moveTo(r.x + rad, r.y); ctx.lineTo(r.x + r.w - rad, r.y); ctx.quadraticCurveTo(r.x + r.w, r.y, r.x + r.w, r.y + rad);
    ctx.lineTo(r.x + r.w, r.y + r.h - rad); ctx.quadraticCurveTo(r.x + r.w, r.y + r.h, r.x + r.w - rad, r.y + r.h);
    ctx.lineTo(r.x + rad, r.y + r.h); ctx.quadraticCurveTo(r.x, r.y + r.h, r.x, r.y + r.h - rad);
    ctx.lineTo(r.x, r.y + rad); ctx.quadraticCurveTo(r.x, r.y, r.x + rad, r.y); ctx.closePath();
  }
  _bar(ctx, r, cur, max, col, label) {
    this._plate(ctx, r, .95);
    const ix = r.x + 11, iy = r.y + 8, iw = r.w - 22, ih = r.h - 16;
    ctx.fillStyle = '#070b12'; ctx.fillRect(ix, iy, iw, ih);
    const g = ctx.createLinearGradient(ix, 0, ix + iw, 0); g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
    ctx.fillStyle = g; ctx.fillRect(ix, iy, iw * Math.max(0, Math.min(1, cur / max)), ih);
    this._text(ctx, `${label}  ${cur}/${max}`, r.x + r.w / 2, r.y + r.h / 2 + 5, { size: 13, col: '#eaf6ff' });
  }
  _fighter(ctx, im, box, baseY, tint) {
    if (!im) return;
    const s = Math.min((box.w - 10) / im.width, (box.h - 10) / im.height);
    const w = im.width * s, h = im.height * s, x = box.x + (box.w - w) / 2, y = baseY - h;
    ctx.save();
    ctx.globalAlpha = .42; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(box.x + box.w / 2, baseY - 4, w * .30, 11, 0, 0, 7); ctx.fill();
    ctx.globalAlpha = .20; ctx.fillStyle = tint;
    ctx.beginPath(); ctx.ellipse(box.x + box.w / 2, baseY - 4, w * .40, 15, 0, 0, 7); ctx.fill();
    ctx.restore();
    ctx.drawImage(im, x, y, w, h);
  }

  // ── card ───────────────────────────────────────────────────────────────────
  _card(ctx, i, c, snap) {
    const r = this.cardRect(i);
    const sel = c.selected, foc = i === this.focus, dis = !c.selectable && !sel;
    const lift = sel ? 12 : (foc ? 5 : 0), y = r.y - lift;
    const def = cardById(c.id);
    const role = c.id.startsWith('sig_') ? 'signature' : ((def && def.role) || 'attack');
    const tint = ROLE_TINT[role];

    ctx.save(); if (dis) ctx.globalAlpha = .58;
    const aw = { x: r.x + FRAME_SAFE.ax * r.w, y: y + FRAME_SAFE.ay * r.h, w: FRAME_SAFE.aw * r.w, h: FRAME_SAFE.ah * r.h };
    ctx.save(); ctx.beginPath(); ctx.rect(aw.x, aw.y, aw.w, aw.h); ctx.clip();
    const cx = aw.x + aw.w / 2, cy = aw.y + aw.h / 2, R = Math.max(aw.w, aw.h) * .78;
    const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, R);
    bg.addColorStop(0, 'rgba(10,14,22,.96)'); bg.addColorStop(.72, 'rgba(8,11,18,.88)'); bg.addColorStop(1, 'rgba(8,11,18,.42)');
    ctx.fillStyle = bg; ctx.fillRect(aw.x, aw.y, aw.w, aw.h);
    const lg = ctx.createRadialGradient(cx, cy - aw.h * .14, 4, cx, cy, R);
    lg.addColorStop(0, `rgba(${tint},.17)`); lg.addColorStop(1, `rgba(${tint},0)`);
    ctx.fillStyle = lg; ctx.fillRect(aw.x, aw.y, aw.w, aw.h);
    const im = IMG[CARD_ART[c.id]];
    if (im) {
      const k = Math.min(aw.w * .98 / im.width, aw.h * .98 / im.height);
      ctx.drawImage(im, cx - im.width * k / 2, cy - im.height * k / 2, im.width * k, im.height * k);
    }
    ctx.restore();

    const fr = IMG[LAYERS.frame]; if (fr) ctx.drawImage(fr, r.x, y, r.w, r.h);
    this._text(ctx, String(c.energy), r.x + FRAME_SAFE.socx * r.w, y + FRAME_SAFE.socy * r.h + 6, { size: 17, col: '#9fe8ff', weight: 'bold' });
    let n = c.name.toUpperCase();
    ctx.font = "bold 11px 'Share Tech Mono',monospace";
    while (ctx.measureText(n).width > FRAME_SAFE.tw * r.w && n.length > 4) n = n.slice(0, -1);
    this._text(ctx, n, r.x + r.w / 2, y + (FRAME_SAFE.ty + FRAME_SAFE.th * .78) * r.h, { size: 11, col: '#eaf6ff', weight: 'bold' });
    ctx.restore();

    if (sel) {
      ctx.save(); ctx.shadowColor = 'rgba(86,224,192,.85)'; ctx.shadowBlur = 16;
      ctx.strokeStyle = '#56e0c0'; ctx.lineWidth = 3; this._round(ctx, { x: r.x - 2, y: y - 2, w: r.w + 4, h: r.h + 4 }, 12); ctx.stroke(); ctx.restore();
      this._text(ctx, `#${snap.selection.indexOf(i) + 1}`, r.x + r.w - 17, y + 23, { size: 13, col: '#56e0c0', weight: 'bold' });
    } else if (foc) {
      ctx.strokeStyle = '#ffc457'; ctx.lineWidth = 2.5;
      this._round(ctx, { x: r.x - 2, y: y - 2, w: r.w + 4, h: r.h + 4 }, 12); ctx.stroke();
    }

    const sr = this.stripRect(i); this._plate(ctx, sr, dis ? .5 : .95);
    const parts = [];
    if (c.effect.d) parts.push(['\u25B2', `D${c.effect.d}`, '#ff9f9f']);
    if (c.effect.b) parts.push(['\u25C6', `B${c.effect.b}`, '#9fd0ff']);
    if (c.effect.h) parts.push(['\u25A0', `H${c.effect.h}`, '#c9a6ff']);
    const step = sr.w / (parts.length || 1);
    parts.forEach((p, k) => {
      const px = sr.x + step * (k + .5);
      this._text(ctx, p[0], px - 16, sr.y + 22, { size: 11, col: p[2] });
      this._text(ctx, p[1], px + 9, sr.y + 22, { size: 14, col: '#eaf6ff', weight: 'bold' });
    });
    // B.1 follow-up: the carry marker is no longer tiny type along the plate edge. It is a badge
    // on the card itself, inside the frame, and it is restated in full on the detail panel.
    if (c.effect.h >= 3) {
      // inside the lower art window, clear of the nameplate at FRAME_SAFE.ty (.815)
      const bw = 92, bx = r.x + r.w / 2 - bw / 2, by = y + r.h * 0.715;
      ctx.save(); ctx.fillStyle = 'rgba(86,40,120,.88)';
      this._round(ctx, { x: bx, y: by, w: bw, h: 17 }, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(201,166,255,.9)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      this._text(ctx, 'CARRIES -1', bx + bw / 2, by + 12.5, { size: 10, col: '#e6d4ff', weight: 'bold' });
    }
  }

  _detailPanel(ctx) {
    const c = this.detail; if (!c) return;
    ctx.fillStyle = 'rgba(2,4,10,.80)'; ctx.fillRect(0, 0, W, H);
    const r = { x: 300, y: 140, w: 680, h: 440 }; this._plate(ctx, r);
    const aw = { x: r.x + 34, y: r.y + 40, w: 260, h: 260 };
    ctx.save(); ctx.beginPath(); ctx.rect(aw.x, aw.y, aw.w, aw.h); ctx.clip();
    const g = ctx.createRadialGradient(aw.x + 130, aw.y + 130, 4, aw.x + 130, aw.y + 130, 200);
    g.addColorStop(0, 'rgba(10,14,22,.95)'); g.addColorStop(1, 'rgba(8,11,18,.35)');
    ctx.fillStyle = g; ctx.fillRect(aw.x, aw.y, aw.w, aw.h);
    const im = IMG[CARD_ART[c.id]];
    if (im) { const k = Math.min(aw.w * .95 / im.width, aw.h * .95 / im.height);
      ctx.drawImage(im, aw.x + aw.w / 2 - im.width * k / 2, aw.y + aw.h / 2 - im.height * k / 2, im.width * k, im.height * k); }
    ctx.restore();
    this._text(ctx, c.name.toUpperCase(), r.x + 360, r.y + 72, { size: 26, col: '#eaf6ff', align: 'left', weight: 'bold', font: "'Orbitron'" });
    this._text(ctx, `ENERGY ${c.energy}`, r.x + 360, r.y + 118, { size: 22, col: '#ffcf6b', align: 'left' });
    let ty = r.y + 170;
    if (c.effect.d) { this._text(ctx, `\u25B2  DAMAGE ${c.effect.d}`, r.x + 360, ty, { size: 24, col: '#ff9f9f', align: 'left' }); ty += 44; }
    if (c.effect.b) { this._text(ctx, `\u25C6  BLOCK ${c.effect.b}`, r.x + 360, ty, { size: 24, col: '#9fd0ff', align: 'left' }); ty += 44; }
    if (c.effect.h) { this._text(ctx, `\u25A0  INTERRUPT ${c.effect.h}`, r.x + 360, ty, { size: 24, col: '#c9a6ff', align: 'left' }); ty += 44; }
    if (c.effect.h >= 3) this._text(ctx, 'INTERRUPT 3+  →  NEXT INTENT -1', r.x + 360, ty, { size: 18, col: '#c9a6ff', align: 'left', weight: 'bold' });
    const close = { x: r.x + r.w - 190, y: r.y + r.h - 74, w: 160, h: 56 };
    this._plate(ctx, close); this.detail._close = close;
    this._text(ctx, 'CLOSE', close.x + close.w / 2, close.y + 36, { size: 19, col: '#eaf6ff', weight: 'bold' });
  }

  // ── scene ──────────────────────────────────────────────────────────────────
  draw(ctx, duel, opts = {}) {
    const L = this._L;
    this._cover(ctx, IMG[LAYERS.arena], { x: 0, y: 0, w: W, h: H });
    ctx.fillStyle = 'rgba(4,6,12,.30)'; ctx.fillRect(0, 0, W, H);
    if (!duel) return;
    const s = duel.snapshot();

    this._bar(ctx, L.pBar, s.player.integrity, s.player.maxIntegrity, ['#1d5fa8', '#49a7ff'], 'INTEGRITY');
    this._bar(ctx, L.eBar, s.enemy.integrity, s.enemy.maxIntegrity, ['#8e1f3c', '#ff5f7f'], 'ECHO');

    const baseY = L.hero.y + L.hero.h;
    this._fighter(ctx, this.heroImg, L.hero, baseY, '#49a7ff');
    this._fighter(ctx, IMG[ECHO_ART[s.opponent.id]], L.echo, baseY, '#ff5f7f');
    const fit = (t, w) => { ctx.font = "12px 'Share Tech Mono',monospace";
      while (ctx.measureText(t).width > w && t.length > 4) t = t.slice(0, -1); return t; };
    this._plate(ctx, { x: L.hero.x + 22, y: 54, w: L.hero.w - 44, h: 34 }, .9);
    this._text(ctx, fit((HERO_NAMES[s.heroId] || s.heroId).toUpperCase(), L.hero.w - 74), L.hero.x + L.hero.w / 2, 76, { size: 12, col: '#9fd0ff' });
    this._plate(ctx, { x: L.echo.x + 22, y: 54, w: L.echo.w - 44, h: 34 }, .9);
    this._text(ctx, fit(s.opponent.name.toUpperCase() + ' ECHO', L.echo.w - 74), L.echo.x + L.echo.w / 2, 76, { size: 12, col: '#ff9f9f' });

    this._plate(ctx, L.intent);
    this._text(ctx, `INCOMING  ${s.effectiveIntent}`, L.intent.x + L.intent.w / 2, L.intent.y + 36, { size: 21, col: '#ffb9b9', weight: 'bold' });
    if (s.suppression > 0) {
      // readable on the panel, never drawn over the plate border
      const bw = 168, bx = L.intent.x + L.intent.w / 2 - bw / 2, by = L.intent.y + 42;
      ctx.save(); ctx.fillStyle = 'rgba(86,40,120,.9)'; this._round(ctx, { x: bx, y: by, w: bw, h: 19 }, 9); ctx.fill();
      ctx.strokeStyle = 'rgba(201,166,255,.95)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      this._text(ctx, `SUPPRESSED  -${s.suppression}`, bx + bw / 2, by + 14, { size: 12, col: '#e6d4ff', weight: 'bold' });
    }
    s.intentTrack.forEach((v, k) => {
      const rr = Math.max(1, s.round);
      this._text(ctx, `R${k + 1} ${v}`, L.intent.x + 58 + k * 110, L.intent.y + 78,
        { size: 11, col: k + 1 === rr ? '#ffcf6b' : (k + 1 < rr ? 'rgba(190,220,250,.32)' : 'rgba(190,220,250,.62)') });
    });
    if (s.plannedNextSuppression > 0)
      this._text(ctx, 'NEXT INTENT -1', L.intent.x + L.intent.w / 2, L.intent.y + L.intent.h + 14, { size: 12, col: '#c9a6ff', weight: 'bold' });

    if (this.anim) this._drawAnim(ctx);
    s.hand.forEach((c, i) => this._card(ctx, i, c, s));

    const live = s.acceptsInput;
    this._plate(ctx, L.back, .92);
    this._text(ctx, opts.backLabel || 'BACK / FORFEIT', L.back.x + L.back.w / 2, L.back.y + L.back.h / 2 + 5, { size: this.compact ? 15 : 12, col: '#cfe9ff' });
    this._plate(ctx, L.resolve, live ? 1 : .45);
    this._text(ctx, 'RESOLVE', L.resolve.x + L.resolve.w / 2, L.resolve.y + L.resolve.h / 2 + 7, { size: this.compact ? 24 : 18, col: live ? '#eaf6ff' : '#56657a', weight: 'bold' });
    this._plate(ctx, L.mid, .92);
    const my = L.mid.y + L.mid.h / 2 + 6;
    this._text(ctx, `ENERGY ${s.energyLeft}/${s.energy}`, L.mid.x + 92, my, { size: this.compact ? 19 : 14, col: '#ffcf6b' });
    this._text(ctx, 'ROUND', L.mid.x + 208, my, { size: this.compact ? 15 : 12, col: '#9fb6d0' });
    for (let k = 0; k < 3; k++) {
      ctx.beginPath(); ctx.arc(L.mid.x + 256 + k * 24, my - 5, this.compact ? 8 : 6, 0, 7);
      ctx.fillStyle = k + 1 < s.round ? '#44607e' : (k + 1 === s.round ? '#ffcf6b' : '#22303f'); ctx.fill();
    }
    if (opts.practice) this._text(ctx, 'PRACTICE', L.mid.x + L.mid.w - 56, my, { size: this.compact ? 15 : 12, col: '#9fe0c8', weight: 'bold' });

    if (s.forfeitPending) {
      // C1.1 — real, hit-testable Confirm and Cancel controls, not just a keyboard hint line.
      ctx.fillStyle = 'rgba(2,4,10,.84)'; ctx.fillRect(0, 0, W, H);
      this._plate(ctx, { x: 340, y: 262, w: 600, h: 196 });
      this._text(ctx, opts.practice ? 'LEAVE THIS PRACTICE DUEL?' : 'FORFEIT THIS DUEL?', 640, 312, { size: 21, col: '#ffcf6b', weight: 'bold' });
      this._text(ctx, opts.forfeitNote || 'No reward is given for leaving.', 640, 344, { size: 13, col: '#cfe9ff' });
      this.forfeitYes = { x: 392, y: 368, w: 230, h: 62 };
      this.forfeitNo  = { x: 658, y: 368, w: 230, h: 62 };
      this._plate(ctx, this.forfeitYes);
      ctx.strokeStyle = '#ff8f8f'; ctx.lineWidth = 2;
      this._round(ctx, { x: this.forfeitYes.x - 2, y: this.forfeitYes.y - 2, w: this.forfeitYes.w + 4, h: this.forfeitYes.h + 4 }, 10); ctx.stroke();
      this._text(ctx, 'CONFIRM', this.forfeitYes.x + this.forfeitYes.w / 2, this.forfeitYes.y + 32, { size: 18, col: '#ffdede', weight: 'bold' });
      this._text(ctx, 'A  /  ENTER', this.forfeitYes.x + this.forfeitYes.w / 2, this.forfeitYes.y + 50, { size: 11, col: '#c6a0a0' });
      this._plate(ctx, this.forfeitNo);
      ctx.strokeStyle = '#56e0c0'; ctx.lineWidth = 2;
      this._round(ctx, { x: this.forfeitNo.x - 2, y: this.forfeitNo.y - 2, w: this.forfeitNo.w + 4, h: this.forfeitNo.h + 4 }, 10); ctx.stroke();
      this._text(ctx, 'CANCEL', this.forfeitNo.x + this.forfeitNo.w / 2, this.forfeitNo.y + 32, { size: 18, col: '#d8fff4', weight: 'bold' });
      this._text(ctx, 'B  /  ESC', this.forfeitNo.x + this.forfeitNo.w / 2, this.forfeitNo.y + 50, { size: 11, col: '#8fc6b8' });
    } else { this.forfeitYes = this.forfeitNo = null; }
    if (s.state === DUEL_STATE.REWARD) {
      ctx.fillStyle = 'rgba(2,4,10,.78)'; ctx.fillRect(0, 0, W, H);
      this._plate(ctx, { x: 340, y: 250, w: 600, h: 200 });
      const col = s.outcome === DUEL_OUTCOME.VICTORY ? '#56e0c0' : (s.outcome === DUEL_OUTCOME.DEFEAT ? '#ff7f7f' : '#ffcf6b');
      this._text(ctx, String(s.outcome).toUpperCase(), 640, 322, { size: 34, col, weight: 'bold', font: "'Orbitron'" });
      this._text(ctx, `INTEGRITY ${s.player.integrity}   ECHO ${s.enemy.integrity}`, 640, 368, { size: 15, col: '#cfe9ff' });
      this._text(ctx, opts.rewardLine || 'practice duel — nothing is banked', 640, 402, { size: 13, col: '#ffcf6b' });
      this._text(ctx, 'ENTER / A to continue', 640, 430, { size: 12, col: '#9fb6d0' });
    }
    if (this.detail) this._detailPanel(ctx);
  }

  // ── animation ──────────────────────────────────────────────────────────────
  startAnim(packet, res) {
    if (this.reduced) { this.anim = null; this.flash = { t: 0, packet, res }; return; }
    this.anim = { t: 0, packet, res };
  }
  update(dt) {
    if (this.anim) { this.anim.t += dt; if (this.anim.t >= 0.56) this.anim = null; }
    if (this.flash) { this.flash.t += dt; if (this.flash.t >= 2.2) this.flash = null; }
  }
  _drawAnim(ctx) {
    const L = this._L, a = L.arena, e = Math.min(1, this.anim.t / 0.56), ease = 1 - Math.pow(1 - e, 3);
    const p = this.anim.packet, r = this.anim.res;
    if (p.d > 0) {
      const x = a.x + 30 + (a.w - 60) * ease, y = a.y + a.h * .45;
      ctx.save(); ctx.globalAlpha = 1 - e; ctx.strokeStyle = '#ff9f9f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - 54, y); ctx.lineTo(x, y); ctx.stroke(); ctx.restore();
      this._text(ctx, `-${p.d}`, L.echo.x + L.echo.w / 2, L.echo.y + 54 - 30 * ease, { size: 30, col: `rgba(255,120,120,${1 - e})`, weight: 'bold' });
    }
    if (p.b > 0) {
      ctx.save(); ctx.globalAlpha = (1 - e) * .85; ctx.strokeStyle = '#9fd0ff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(L.hero.x + L.hero.w / 2, L.hero.y + L.hero.h * .55, 76 + 24 * ease, -1.1, 1.1); ctx.stroke(); ctx.restore();
      this._text(ctx, `BLOCK ${p.b}`, L.hero.x + L.hero.w / 2, L.hero.y + 30, { size: 14, col: `rgba(159,208,255,${1 - e})`, weight: 'bold' });
    }
    if (p.h > 0) {
      ctx.save(); ctx.globalAlpha = (1 - e) * .9; ctx.strokeStyle = '#c9a6ff'; ctx.lineWidth = 2.5;
      const cx = 640, cy = a.y + a.h * .42, R = 28 + 40 * ease; ctx.beginPath();
      for (let k = 0; k < 6; k++) { const ang = k * Math.PI / 3 + ease * .6; ctx[k ? 'lineTo' : 'moveTo'](cx + Math.cos(ang) * R, cy + Math.sin(ang) * R); }
      ctx.closePath(); ctx.stroke(); ctx.restore();
      this._text(ctx, `INTERRUPT ${p.h}`, cx, cy - R - 10, { size: 13, col: `rgba(201,166,255,${1 - e})`, weight: 'bold' });
    }
    if (r.taken > 0) this._text(ctx, `-${r.taken}`, L.hero.x + L.hero.w / 2, L.hero.y + 76 - 26 * ease, { size: 28, col: `rgba(255,150,150,${1 - e})`, weight: 'bold' });
    if (r.nextSuppression > 0 && e > .45) {
      const k = (e - .45) / .55; this._plate(ctx, { x: 470, y: 112, w: 340, h: 40 }, (1 - k) * .95);
      this._text(ctx, 'NEXT INTENT SUPPRESSED  -1', 640, 138, { size: 13, col: `rgba(201,166,255,${1 - k})`, weight: 'bold' });
    }
  }
  drawReducedFlash(ctx) {
    if (!this.flash) return;
    const p = this.flash.packet, r = this.flash.res;
    this._plate(ctx, { x: 340, y: 586, w: 600, h: 44 }, .95);
    this._text(ctx, `DEALT ${p.d} · BLOCK ${p.b} · INTERRUPT ${p.h} · TOOK ${r.taken}` + (r.nextSuppression ? ' · NEXT INTENT -1' : ''),
      640, 614, { size: 14, col: '#9fe0c8', weight: 'bold' });
  }
}
