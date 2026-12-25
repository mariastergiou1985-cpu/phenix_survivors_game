// EDEN PROTOCOLS — Eden Headquarters scene.  Milestone C1.
//
// A meta hub, not a replacement: every facility opens the screen the game already has, through the
// game's own method, with its real unlock and economy rules. Nothing here duplicates a menu, and
// nothing grants anything. The Protocol Lab launches a PRACTICE duel: CyberDeckDuel({practice:true}),
// which has no reward path at all.
//
// Isolated from Game.js by design — the only hooks on the game object are the five existing
// navigation methods, the pre-decoded portrait cache, and MetaProgress read accessors.

import { CyberDeckDuel, DUEL_STATE } from './CyberDeckDuel.js?v=20261225020000';
import { LAYERS, PLATE_SRC, IMG, heroImage, materialise, preloadProtocolArt } from './EdenProtocolsArt.js?v=20261225020000';
import { EdenProtocolsUI, HERO_NAMES } from './EdenProtocolsUI.js?v=20261225020000';

const W = 1280, H = 720;

/**
 * The five existing destinations plus the new lab. `method` is looked up on the game at call time
 * so a missing one degrades to a readable notice instead of throwing.
 */
export const FACILITIES = Object.freeze([
  { id: 'nexus',    label: 'NEXUS CORE',   method: 'goToUpgradesScreen',     state: 'upgrades',     x: .500, y: .615 },
  { id: 'arsenal',  label: 'ARSENAL',      method: 'goToNullArsenal',        state: null,           x: .205, y: .520 },
  { id: 'archives', label: 'ARCHIVES',     method: 'goToAchievementsScreen', state: 'achievements', x: .165, y: .250 },
  { id: 'relics',   label: 'RELICS',       method: 'goToRelicsScreen',       state: 'relics',       x: .655, y: .800 },
  { id: 'hangar',   label: 'HANGAR',       method: 'goToHangar',             state: 'hangar',       x: .845, y: .245 },
  { id: 'lab',      label: 'PROTOCOL LAB', method: null,                     state: null,           x: .900, y: .430 },
]);

export class EdenHeadquarters {
  constructor(game) {
    this.game = game;
    this.ui = new EdenProtocolsUI();
    this.focus = 0;
    this.duel = null;            // practice duel, or null while in the hub
    this.ready = false;
    this.failure = null;         // readable notice when art could not load
    this.toast = null;
    this._t = 0;
    this._commitLock = 0;
    this._heroToken = 0;
    this._heroId = null;
    this._rects = [];
    this.backRect = { x: 24, y: 640, w: 232, h: 60 };   // visible physical Back/Home control
  }

  // ── lifecycle ──────────────────────────────────────────────────────────────

  /** Loads art once. On failure HQ stays disabled and the game keeps working. */
  async init() {
    if (this.ready || this.failure) return;
    try {
      const rep = await preloadProtocolArt();
      if (!rep.ok) { this.failure = 'EDEN PROTOCOLS art unavailable (' + rep.missing.length + ' file(s))'; return; }
      await materialise();
      this.ready = true;
    } catch (e) {
      this.failure = 'EDEN PROTOCOLS failed to initialise';
      console.warn('[EdenHQ]', e);
    }
  }

  async enter() {
    await this.init();
    this.duel = null; this.focus = 0; this.toast = null;
    this.ui.detail = null; this.ui.anim = null; this.ui.flash = null;
    await this._refreshHero();
  }

  leave() { this._heroToken++; this._commitLock = 0; this.duel = null; this.ui.detail = null; this.ui.anim = null; this.ui.flash = null; }

  get inDuel() { return !!this.duel; }

  /**
   * C1.1 — token-guarded. Leaving HQ or switching hero while the outfit image is still decoding
   * used to let a stale load overwrite the current one; a late result is now discarded.
   */
  async _refreshHero() {
    const g = this.game;
    const id = g?.characters?.[g.characterIndex]?.id || g?.player?.selectedCharacter || 'skeleton_warrior';
    this._heroId = id;
    const token = ++this._heroToken;
    this.ui.heroImg = null;
    let img = null;
    try { img = await heroImage(g, id); }
    catch (err) { console.warn('[EdenHQ] hero art failed for ' + id, err); }
    if (token !== this._heroToken) return;      // superseded — drop the stale result
    this.ui.heroImg = img;
  }

  setCompact(on) { this.ui.setCompact(on); }
  setReducedMotion(on) { this.ui.reduced = !!on; }

  // ── navigation ─────────────────────────────────────────────────────────────

  _openFacility(f) {
    const g = this.game;
    if (f.id === 'lab') return this._startPractice();
    const fn = f.method && typeof g[f.method] === 'function' ? g[f.method] : null;
    if (!fn) { this.toast = { t: 0, msg: f.label + ' is unavailable in this build' }; return; }
    // One explicit, temporary HQ-origin context. Consumed by the narrow hook in Game.goToMainMenu,
    // and cleared on every leave/start/reset so it can never affect ordinary navigation.
    g._edenHQReturn = { facility: f.id, state: f.state };
    fn.call(g);
  }

  _startPractice() {
    if (!this.ready) { this.toast = { t: 0, msg: this.failure || 'PROTOCOL LAB unavailable' }; return; }
    const seed = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
    const d = new CyberDeckDuel({ seed, practice: true });
    d.offer();
    const echo = ['echo_ai_overlord', 'echo_cyber_serpent', 'echo_matrix_annihilator'][seed % 3];
    if (!d.accept({ heroId: this._heroId, opponentId: echo })) {
      this.toast = { t: 0, msg: 'PRACTICE DEAL REFUSED — ' + (d.planFailure ? d.planFailure.reason : 'unknown') };
      return;
    }
    this.duel = d; this.ui.focus = 0; this.ui.detail = null; this.ui.anim = null; this.ui.flash = null;
    this.game._quiesceMovementInput?.();
  }

  _endPractice() {
    this.duel = null; this.ui.detail = null; this.ui.anim = null; this.ui.flash = null;
    this.game._quiesceMovementInput?.();
  }

  // ── update ─────────────────────────────────────────────────────────────────

  update(dt) {
    this._t += dt;
    if (this._commitLock > 0) this._commitLock = Math.max(0, this._commitLock - dt);
    this.ui.update(dt);
    if (this.toast) { this.toast.t += dt; if (this.toast.t > 2.6) this.toast = null; }
  }

  // ── input ──────────────────────────────────────────────────────────────────

  /** @returns {boolean} true when the press was consumed by HQ. */
  handlePointer(x, y) {
    if (this.duel) return this._duelPointer(x, y);
    for (let i = 0; i < this._rects.length; i++) {
      if (this._rects[i] && EdenProtocolsUI.hit(this._rects[i], x, y)) { this.focus = i; this._openFacility(FACILITIES[i]); return true; }
    }
    if (EdenProtocolsUI.hit(this.backRect, x, y)) { this._exitToMenu(); return true; }
    return false;
  }

  _duelPointer(x, y) {
    const d = this.duel, ui = this.ui;
    if (ui.detail) { if (ui.detail._close && EdenProtocolsUI.hit(ui.detail._close, x, y)) ui.detail = null; return true; }
    if (d.forfeitPending) {                       // C1.1 — the dialog now has real buttons
      if (ui.forfeitYes && EdenProtocolsUI.hit(ui.forfeitYes, x, y)) { d.confirmForfeit(); this._endPractice(); }
      else if (ui.forfeitNo && EdenProtocolsUI.hit(ui.forfeitNo, x, y)) d.cancelForfeit();
      return true;
    }
    if (d.state === DUEL_STATE.REWARD) { this._endPractice(); return true; }
    if (!d.acceptsInput) return true;
    for (let i = 0; i < d.hand.length; i++) {
      if (EdenProtocolsUI.hit(ui.cardRect(i), x, y) || EdenProtocolsUI.hit(ui.stripRect(i), x, y)) {
        if (ui.focus === i && ui.compact) { ui.detail = d.snapshot().hand[i]; return true; }
        ui.focus = i;
        d.selection.includes(i) ? d.deselect(i) : d.select(i);
        return true;
      }
    }
    if (EdenProtocolsUI.hit(ui._L.resolve, x, y)) { this._commit(); return true; }
    if (EdenProtocolsUI.hit(ui._L.back, x, y)) { d.requestForfeit(); return true; }
    return true;
  }

  handleKey(key) {
    const ui = this.ui;
    if (this.duel) {
      const d = this.duel;
      if (ui.detail) { if (key === 'escape' || key === 'enter') ui.detail = null; return true; }
      if (d.state === DUEL_STATE.REWARD) { if (key === 'enter' || key === 'escape') this._endPractice(); return true; }
      if (d.forfeitPending) {
        if (key === 'enter') { d.confirmForfeit(); this._endPractice(); }
        else if (key === 'escape') d.cancelForfeit();
        return true;
      }
      if (!d.acceptsInput) return true;
      if (key >= '1' && key <= '4') { const i = +key - 1; ui.focus = i; d.selection.includes(i) ? d.deselect(i) : d.select(i); }
      else if (key === 'arrowright' || key === 'd') ui.focus = (ui.focus + 1) % d.hand.length;
      else if (key === 'arrowleft' || key === 'a') ui.focus = (ui.focus - 1 + d.hand.length) % d.hand.length;
      else if (key === 'arrowup' || key === 'w') ui.detail = d.snapshot().hand[ui.focus];
      else if (key === ' ') d.selection.includes(ui.focus) ? d.deselect(ui.focus) : d.select(ui.focus);
      else if (key === 'enter') this._commit();
      else if (key === 'escape') d.requestForfeit();
      return true;
    }
    const n = FACILITIES.length;
    if (key === 'arrowright' || key === 'arrowdown' || key === 'd' || key === 's') this.focus = (this.focus + 1) % n;
    else if (key === 'arrowleft' || key === 'arrowup' || key === 'a' || key === 'w') this.focus = (this.focus - 1 + n) % n;
    else if (key === 'enter' || key === ' ') this._openFacility(FACILITIES[this.focus]);
    else if (key === 'escape') this._exitToMenu();
    else return false;
    return true;
  }

  /**
   * C1.1 — the controller gets its own path with the game's own button names, so A/Cross can no
   * longer arrive as the same synthetic Enter that Start sends. `e` carries fresh-press edges:
   *   a      select / deselect the focused card      (never Resolve)
   *   dpad   move between cards / facilities
   *   start  Resolve                                 (also rt = R2/RT)
   *   b      back, cancel, close
   */
  handlePad(e) {
    const ui = this.ui;
    if (this.duel) {
      const d = this.duel;
      if (ui.detail) { if (e.a || e.b) ui.detail = null; return; }
      if (d.state === DUEL_STATE.REWARD) { if (e.a || e.b || e.start) this._endPractice(); return; }
      if (d.forfeitPending) {
        if (e.a || e.start) { d.confirmForfeit(); this._endPractice(); }
        else if (e.b) d.cancelForfeit();
        return;
      }
      if (!d.acceptsInput) return;
      if (e.right) ui.focus = (ui.focus + 1) % d.hand.length;
      if (e.left)  ui.focus = (ui.focus - 1 + d.hand.length) % d.hand.length;
      if (e.up)    ui.detail = d.snapshot().hand[ui.focus];
      if (e.a)     d.selection.includes(ui.focus) ? d.deselect(ui.focus) : d.select(ui.focus);
      if (e.start || e.rt) this._commit();
      if (e.b)     d.requestForfeit();
      return;
    }
    const n = FACILITIES.length;
    if (e.right || e.down) this.focus = (this.focus + 1) % n;
    if (e.left  || e.up)   this.focus = (this.focus - 1 + n) % n;
    if (e.a || e.start) this._openFacility(FACILITIES[this.focus]);
    if (e.b) this._exitToMenu();
  }

  /**
   * C1.1 — one commit per press. The engine already refuses a second resolve inside the same
   * round, but a fast double press could land on the NEXT round the instant it opened. The lock
   * covers that window and is released when the resolution animation ends.
   */
  _commit() {
    const d = this.duel;
    if (!d || !d.acceptsInput) return;
    if (this._commitLock > 0) return;
    this._commitLock = this.ui.reduced ? 0.22 : 0.60;
    const pre = d.previewSelection();
    d.resolve();
    this.ui.startAnim(pre.packet, pre);
  }

  _exitToMenu() {
    const g = this.game;
    g._edenHQReturn = null;
    this.leave();
    // Same exit every other menu screen uses. Its run-finalisation branches are inert here: there
    // is no active run (gameState is 'headquarters', this.endless is false), so nothing is banked.
    g.goToMainMenu();
  }

  // ── draw ───────────────────────────────────────────────────────────────────

  draw(ctx) {
    if (this.duel) {
      this.ui.draw(ctx, this.duel, { practice: true, backLabel: 'LEAVE PRACTICE', rewardLine: 'practice duel — nothing is banked' });
      this.ui.drawReducedFlash(ctx);
      return;
    }
    const hqImg = IMG[LAYERS.hq];
    if (!this.ready || !hqImg) {
      ctx.fillStyle = '#05070d'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffcf6b'; ctx.font = "18px 'Share Tech Mono',ui-monospace,monospace"; ctx.textAlign = 'center';
      ctx.fillText(this.failure || 'LOADING EDEN HEADQUARTERS…', W / 2, H / 2);
      ctx.fillStyle = '#9fb6d0'; ctx.font = "13px 'Share Tech Mono',ui-monospace,monospace";
      ctx.fillText('Press ESC to return to the main menu', W / 2, H / 2 + 34);
      return;
    }
    const s = Math.max(W / hqImg.width, H / hqImg.height);
    ctx.drawImage(hqImg, (W - hqImg.width * s) / 2, (H - hqImg.height * s) / 2, hqImg.width * s, hqImg.height * s);

    if (!this.ui.reduced) {
      const p = .5 + .5 * Math.sin(this._t * 1.1);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .10 + .10 * p;
      const g = ctx.createRadialGradient(640, 250, 10, 640, 250, 190);
      g.addColorStop(0, 'rgba(255,90,80,1)'); g.addColorStop(1, 'rgba(255,90,80,0)');
      ctx.fillStyle = g; ctx.fillRect(400, 40, 480, 420); ctx.restore();
    }
    ctx.fillStyle = 'rgba(4,6,12,.16)'; ctx.fillRect(0, 0, W, H);

    const plate = (r, alpha = 1) => {
      const im = IMG[LAYERS.plate]; if (!im) return;
      ctx.save(); ctx.globalAlpha = alpha;
      ctx.drawImage(im, PLATE_SRC.sx, PLATE_SRC.sy, PLATE_SRC.sw, PLATE_SRC.sh, r.x, r.y, r.w, r.h); ctx.restore();
    };
    const label = (t, x, y, o = {}) => {
      ctx.fillStyle = o.col || '#dff2ff'; ctx.textAlign = 'center';
      ctx.font = `${o.weight || ''} ${o.size || 14}px ${o.font || "'Share Tech Mono'"},ui-monospace,monospace`.trim();
      ctx.fillText(t, x, y);
    };

    plate({ x: 360, y: 12, w: 560, h: 54 });
    label('EDEN HEADQUARTERS', 640, 46, { size: 22, col: '#eaf6ff', weight: 'bold', font: "'Orbitron'" });

    // EDEN PROTOCOLS C2 — real Eden Intel holdings, read straight from the live save on every
    // frame. Display only: nothing here can be spent yet, and nothing is written back.
    const intel = this.game?.meta?.getEdenIntel?.() ?? 0;
    plate({ x: 962, y: 12, w: 260, h: 54 }, .92);
    label('EDEN INTEL', 1092, 34, { size: 11, col: '#9fb6d0' });
    label(String(intel), 1092, 56, { size: 20, col: '#ffcf6b', weight: 'bold', font: "'Orbitron'" });

    this._rects = FACILITIES.map((f, i) => {
      const w = 228, h = 54, x = Math.round(f.x * W - w / 2), y = Math.round(f.y * H - h / 2);
      const r = { x, y, w, h }, foc = i === this.focus;
      plate(r, foc ? 1 : .86);
      if (foc) {
        ctx.save(); ctx.shadowColor = 'rgba(255,196,87,.8)'; ctx.shadowBlur = 14;
        ctx.strokeStyle = '#ffc457'; ctx.lineWidth = 2.5; ctx.strokeRect(x - 3, y - 3, w + 6, h + 6); ctx.restore();
      }
      label(f.label, x + w / 2, y + 34, { size: 15, col: foc ? '#ffc457' : '#dff2ff', weight: 'bold', font: "'Orbitron'" });
      return r;
    });

    // the live selected hero, in the outfit the game itself would show
    if (this.ui.heroImg) {
      const im = this.ui.heroImg, box = { x: 1046, y: 356, w: 220, h: 304 }, baseY = 672;
      const k = Math.min((box.w - 10) / im.width, (box.h - 10) / im.height);
      const w = im.width * k, h = im.height * k;
      ctx.save(); ctx.globalAlpha = .42; ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(box.x + box.w / 2, baseY - 4, w * .30, 11, 0, 0, 7); ctx.fill(); ctx.restore();
      ctx.drawImage(im, box.x + (box.w - w) / 2, baseY - h, w, h);
    }
    plate({ x: 1040, y: 664, w: 230, h: 36 }, .92);
    label((HERO_NAMES[this._heroId] || this._heroId || '').toUpperCase(), 1155, 688, { size: 11, col: '#9fd0ff' });

    // visible physical Back/Home control — not keyboard-only
    plate(this.backRect, .95);
    label('\u25C0  BACK TO MENU', this.backRect.x + this.backRect.w / 2, this.backRect.y + this.backRect.h / 2 + 6,
      { size: 15, col: '#cfe9ff', weight: 'bold' });

    if (this.toast) {
      plate({ x: 340, y: 572, w: 600, h: 48 }, .95);
      label(this.toast.msg, 640, 602, { size: 14, col: '#ffcf6b', weight: 'bold' });
    }
  }
}
