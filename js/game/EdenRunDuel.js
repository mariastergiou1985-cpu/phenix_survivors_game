// EDEN PROTOCOLS — the optional in-run Cyber Deck Duel.  Milestone C2.
//
// Owns the offer, the modal and the reward adapter. The rules live entirely in CyberDeckDuel.js,
// which is byte-identical to the approved A.2 module; this file never re-implements them and
// treats describeReward() as a DESCRIPTOR, not a grant.
//
// Guarantees, each enforced below and tested:
//   · Act 1 only. Endless and Chaos never see an offer and are otherwise untouched.
//   · At most ONE offer per run. Declining or forfeiting ends it for that run.
//   · The world is frozen while the modal is up — the host gates before every clock.
//   · Fate has priority: the duel never opens while a Fate core is pending or its overlay is up,
//     and it never consumes one.
//   · Intel is STAGED here and banked exactly once by the existing end-of-run settlement.

import { CyberDeckDuel, DUEL_STATE, DUEL_OUTCOME } from './CyberDeckDuel.js?v=20261225020000';
import { heroImage, preloadProtocolArt, materialise } from './EdenProtocolsArt.js?v=20261225020000';
import { EdenProtocolsUI, HERO_NAMES } from './EdenProtocolsUI.js?v=20261225020000';

const W = 1280, H = 720;
const ECHOES = ['echo_ai_overlord', 'echo_cyber_serpent', 'echo_matrix_annihilator'];

export const RUN_DUEL_STATE = Object.freeze({
  IDLE: 'IDLE', OFFER: 'OFFER', DUEL: 'DUEL', CHOICE: 'CHOICE', RESULT: 'RESULT', DONE: 'DONE',
});

/** Reward choices offered on a victory. `extra_intel` is always safe; the others are validated. */
const CHOICES = Object.freeze([
  { id: 'heal', label: 'REPAIR', detail: 'Restore 8% of max HP' },
  { id: 'mana', label: 'RECHARGE', detail: 'Restore 10% of max mana' },
  { id: 'intel', label: '+1 EDEN INTEL', detail: 'Bank one more Intel' },
]);

export class EdenRunDuel {
  constructor() { this.ui = new EdenProtocolsUI(); this.resetForRun(0); }

  /** Called at every run start and reset. Nothing survives a run boundary. */
  resetForRun(runToken) {
    this.runToken = runToken >>> 0;
    this.pending = false;        // a safe checkpoint has been reached
    this.offered = false;        // one OFFER per run, ever
    this.state = RUN_DUEL_STATE.IDLE;
    this.duel = null;
    this.settled = false;        // the reward was chosen and staged, once
    this.pendingIntel = 0;       // staged; banked by the host's settlement
    this.bankedThisRun = false;  // set by the host when it banks
    this.outcome = null;
    this.choiceIndex = 0;
    this.choiceAvailable = [];
    this.appliedEffect = null;
    this._commitLock = 0;
    this._heroToken = 0;
    this._t = 0;
    this.ready = false;      // art loaded and materialised
    this.failure = null;     // art unavailable — the run simply never sees an offer
    this.ui.detail = null; this.ui.anim = null; this.ui.flash = null; this.ui.heroImg = null;
  }

  get overlayOpen() {
    return this.state === RUN_DUEL_STATE.OFFER || this.state === RUN_DUEL_STATE.DUEL
        || this.state === RUN_DUEL_STATE.CHOICE || this.state === RUN_DUEL_STATE.RESULT;
  }

  setReducedMotion(on) { this.ui.reduced = !!on; }
  setCompact(on) { this.ui.setCompact(on); }

  // ── eligibility ────────────────────────────────────────────────────────────

  /**
   * A checkpoint signals eligibility. It does NOT open anything: the modal only appears once the
   * guard below is satisfied, which is after every mandatory reward, upgrade, Fate and banner
   * state has cleared and no enemy is near the player.
   */
  queue(game) {
    if (this.offered || this.pending) return false;
    if (!EdenRunDuel.modeEligible(game)) return false;
    this.pending = true;
    void this.init();   // warm the art now, so the modal never opens onto empty card frames
    return true;
  }

  /**
   * Loads the approved B.1 art pack once. If any file is missing the duel disables itself for
   * the run and the game carries on exactly as before — an offer is never shown half-dressed.
   */
  async init() {
    if (this.ready || this.failure || this._initing) return;
    this._initing = true;
    try {
      const rep = await preloadProtocolArt();
      if (!rep.ok) { this.failure = 'art unavailable (' + rep.missing.length + ')'; return; }
      await materialise();
      this.ready = true;
    } catch (e) {
      this.failure = 'art failed to initialise';
      console.warn('[EdenRunDuel]', e);
    } finally { this._initing = false; }
  }

  /** Act 1 only. Endless and Chaos are explicitly excluded and never modified. */
  static modeEligible(game) {
    return !!game && game.gameState === 'playing' && !game.endless && !game._chaosMode;
  }

  /**
   * The safe window. Everything here is an existing flag on the live game object; the Fate guard
   * is deliberately a superset of Fate's own, so Fate always gets first refusal.
   */
  static safeWindow(game) {
    if (!EdenRunDuel.modeEligible(game)) return false;
    if (!game.player || game.paused || game.gameOver || game.victory) return false;
    if (game.upgradeUI || game.mutationUI) return false;
    // Fate owns the screen whenever its overlay is up or a core is waiting to be shown, and it
    // is always given first refusal in Game.update(). fateEngine.active is a timed BUFF, not a
    // UI state, so it is deliberately not a blocker: the freeze simply pauses it like every
    // other clock, and blocking on it would hide the one offer behind every buff window.
    if (game.fateEngine?.overlayOpen || game.fateEngine?.pending) return false;
    if (game._postArenaChoice || game._stageCompleteBanner || game._clsVisible) return false;
    // Boss and set-piece pressure. _bossAnnounce is a METHOD on Game, not a flag, so the real
    // state fields are used here: an on-screen or queued banner, a live stage boss, a titan,
    // an active Null Breach and a Boss Rush encounter.
    if (game._activeStageBoss || game._bossRush || game._activeTitan || game._nullBreachActive) return false;
    if (game.announcement || (game._annQueue && game._annQueue.length > 0)) return false;
    if (game._tutorial?.visible) return false;
    if (game.player.pendingLevelupCount > 0) return false;
    // no active pressure: nothing hostile within a generous radius of the player
    const px = game.player.pos?.x, py = game.player.pos?.y;
    if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
    const R2 = 760 * 760;
    const list = game.enemies || [];
    for (let i = 0; i < list.length; i++) {
      const e = list[i]; if (!e || e.dead || !e.pos) continue;
      const dx = e.pos.x - px, dy = e.pos.y - py;
      if (dx * dx + dy * dy < R2) return false;
    }
    return true;
  }

  /** Opens the OFFER when, and only when, the window is genuinely safe. */
  tryOpen(game) {
    if (this.state !== RUN_DUEL_STATE.IDLE || !this.pending || this.offered) return false;
    if (this.failure) { this.pending = false; this.state = RUN_DUEL_STATE.DONE; return false; }
    if (!this.ready) { void this.init(); return false; }   // wait for the art, never open bare
    if (!EdenRunDuel.safeWindow(game)) return false;
    this.pending = false;
    this.offered = true;                       // consumed whatever happens next
    this.state = RUN_DUEL_STATE.OFFER;
    this.choiceIndex = 0;
    game._quiesceMovementInput?.();
    this._loadHero(game);
    return true;
  }

  async _loadHero(game) {
    const id = game?.player?.selectedCharacter || game?.characters?.[game.characterIndex]?.id || 'skeleton_warrior';
    this.heroId = id;
    const token = ++this._heroToken;
    let img = null;
    try { img = await heroImage(game, id); } catch (e) { console.warn('[EdenRunDuel] hero art', e); }
    if (token !== this._heroToken) return;
    this.ui.heroImg = img;
  }

  // ── offer actions ──────────────────────────────────────────────────────────

  decline(game) {
    if (this.state !== RUN_DUEL_STATE.OFFER) return false;
    this.state = RUN_DUEL_STATE.DONE;          // declining ends it for this run — no nuisance repeat
    this.outcome = 'declined';
    game._quiesceMovementInput?.();
    return true;
  }

  accept(game) {
    if (this.state !== RUN_DUEL_STATE.OFFER) return false;
    const seed = ((game.timeAlive * 1000) ^ (this.runToken * 2654435761)) >>> 0;
    const d = new CyberDeckDuel({ seed, practice: false });
    d.offer();
    const echo = ECHOES[seed % ECHOES.length];
    if (!d.accept({ heroId: this.heroId, opponentId: echo })) {
      // fail-closed: a plan that cannot be proven winnable is never shown
      this.state = RUN_DUEL_STATE.DONE;
      this.outcome = 'unavailable';
      console.warn('[EdenRunDuel] deal refused:', d.planFailure);
      return false;
    }
    this.duel = d;
    this.state = RUN_DUEL_STATE.DUEL;
    this.ui.focus = 0; this.ui.detail = null; this.ui.anim = null; this.ui.flash = null;
    return true;
  }

  // ── reward adapter — outside the engine, and it stages, it does not bank ───
  _onDuelFinished(game) {
    const d = this.duel;
    const desc = d.describeReward();            // descriptor only; granted is always false
    this.outcome = d.outcome;
    if (d.outcome === DUEL_OUTCOME.VICTORY) {
      this.stagedBase = 2;
      this.choiceAvailable = CHOICES.filter((c) => this._choiceValid(game, c.id));
      this.choiceIndex = 0;
      this.state = RUN_DUEL_STATE.CHOICE;
    } else if (d.outcome === DUEL_OUTCOME.DEFEAT) {
      this.stagedBase = 1;                      // a completed defeat still earns one
      this._settle(game, null);
    } else {
      this.stagedBase = 0;                      // forfeit
      this._settle(game, null);
    }
    void desc;
  }

  /** A restore choice is only offered when the underlying values are finite and sane. */
  _choiceValid(game, id) {
    const p = game.player;
    if (id === 'intel') return true;
    if (!p) return false;
    if (id === 'heal') {
      return Number.isFinite(p.hp) && Number.isFinite(p.maxHp) && p.maxHp > 0 && p.hp < p.maxHp;
    }
    if (id === 'mana') {
      return Number.isFinite(p.mana) && Number.isFinite(p.maxMana) && p.maxMana > 0 && p.mana < p.maxMana;
    }
    return false;
  }

  chooseReward(game, idx) {
    if (this.state !== RUN_DUEL_STATE.CHOICE || this.settled) return false;
    const c = this.choiceAvailable[idx];
    if (!c) return false;
    this._settle(game, c.id);
    return true;
  }

  /**
   * Stages the Intel and applies an immediate restore at most once. Nothing is written to the
   * save here: the host banks `pendingIntel` inside the existing end-of-run settlement.
   */
  _settle(game, choiceId) {
    if (this.settled) return;                   // repeated callbacks cannot stage twice
    this.settled = true;
    let intel = this.stagedBase || 0;
    this.appliedEffect = null;
    const p = game.player;
    if (choiceId === 'intel') { intel += 1; this.appliedEffect = '+1 EDEN INTEL'; }
    else if (choiceId === 'heal' && this._choiceValid(game, 'heal')) {
      const amt = Math.max(1, Math.floor(p.maxHp * 0.08));
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + amt);
      this.appliedEffect = `+${Math.round(p.hp - before)} HP`;
    } else if (choiceId === 'mana' && this._choiceValid(game, 'mana')) {
      const amt = Math.max(1, Math.floor(p.maxMana * 0.10));
      const before = p.mana;
      p.mana = Math.min(p.maxMana, p.mana + amt);
      this.appliedEffect = `+${Math.round(p.mana - before)} MANA`;
    }
    this.pendingIntel = Math.max(0, Math.floor(intel) || 0);
    this.state = RUN_DUEL_STATE.RESULT;
  }

  /** Leaves the modal and hands the world back. */
  close(game) {
    this.state = RUN_DUEL_STATE.DONE;
    this.duel = null;
    this.ui.detail = null; this.ui.anim = null; this.ui.flash = null;
    game._quiesceMovementInput?.();
  }

  // ── host-driven tick while the modal owns the frame ────────────────────────
  updateOverlay(dt, game) {
    if (!this.overlayOpen) return false;
    this._t += dt;
    if (this._commitLock > 0) this._commitLock = Math.max(0, this._commitLock - dt);
    this.ui.update(dt);
    if (this.state === RUN_DUEL_STATE.DUEL && this.duel && this.duel.state === DUEL_STATE.REWARD && !this.ui.anim) {
      this._onDuelFinished(game);
    }
    return true;
  }

  _commit() {
    const d = this.duel;
    if (!d || !d.acceptsInput || this._commitLock > 0) return;
    this._commitLock = this.ui.reduced ? 0.22 : 0.60;
    const pre = d.previewSelection();
    d.resolve();
    this.ui.startAnim(pre.packet, pre);
  }

  // ── input ──────────────────────────────────────────────────────────────────
  handleKey(key, game) {
    if (!this.overlayOpen) return false;
    const ui = this.ui;
    if (this.state === RUN_DUEL_STATE.OFFER) {
      if (key === 'arrowleft' || key === 'arrowright' || key === 'a' || key === 'd') this.choiceIndex = this.choiceIndex ? 0 : 1;
      else if (key === 'enter' || key === ' ') { this.choiceIndex === 0 ? this.accept(game) : this.decline(game); }
      else if (key === 'escape') this.decline(game);
      return true;
    }
    if (this.state === RUN_DUEL_STATE.CHOICE) {
      const n = this.choiceAvailable.length || 1;
      if (key === 'arrowright' || key === 'd') this.choiceIndex = (this.choiceIndex + 1) % n;
      else if (key === 'arrowleft' || key === 'a') this.choiceIndex = (this.choiceIndex - 1 + n) % n;
      else if (key === 'enter' || key === ' ') this.chooseReward(game, this.choiceIndex);
      return true;
    }
    if (this.state === RUN_DUEL_STATE.RESULT) {
      if (key === 'enter' || key === ' ' || key === 'escape') this.close(game);
      return true;
    }
    const d = this.duel;
    if (ui.detail) { if (key === 'escape' || key === 'enter') ui.detail = null; return true; }
    if (d.forfeitPending) {
      if (key === 'enter') { d.confirmForfeit(); this._onDuelFinished(game); }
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

  handlePad(e, game) {
    if (!this.overlayOpen) return false;
    const ui = this.ui;
    if (this.state === RUN_DUEL_STATE.OFFER) {
      if (e.left || e.right) this.choiceIndex = this.choiceIndex ? 0 : 1;
      if (e.a || e.start) { this.choiceIndex === 0 ? this.accept(game) : this.decline(game); }
      if (e.b) this.decline(game);
      return true;
    }
    if (this.state === RUN_DUEL_STATE.CHOICE) {
      const n = this.choiceAvailable.length || 1;
      if (e.right) this.choiceIndex = (this.choiceIndex + 1) % n;
      if (e.left) this.choiceIndex = (this.choiceIndex - 1 + n) % n;
      if (e.a || e.start) this.chooseReward(game, this.choiceIndex);
      return true;
    }
    if (this.state === RUN_DUEL_STATE.RESULT) { if (e.a || e.b || e.start) this.close(game); return true; }
    const d = this.duel;
    if (ui.detail) { if (e.a || e.b) ui.detail = null; return true; }
    if (d.forfeitPending) {
      if (e.a || e.start) { d.confirmForfeit(); this._onDuelFinished(game); }
      else if (e.b) d.cancelForfeit();
      return true;
    }
    if (!d.acceptsInput) return true;
    if (e.right) ui.focus = (ui.focus + 1) % d.hand.length;
    if (e.left) ui.focus = (ui.focus - 1 + d.hand.length) % d.hand.length;
    if (e.up) ui.detail = d.snapshot().hand[ui.focus];
    if (e.a) d.selection.includes(ui.focus) ? d.deselect(ui.focus) : d.select(ui.focus);
    if (e.start || e.rt) this._commit();
    if (e.b) d.requestForfeit();
    return true;
  }

  handlePointer(x, y, game) {
    if (!this.overlayOpen) return false;
    const ui = this.ui;
    if (this.state === RUN_DUEL_STATE.OFFER) {
      if (this._yes && EdenProtocolsUI.hit(this._yes, x, y)) this.accept(game);
      else if (this._no && EdenProtocolsUI.hit(this._no, x, y)) this.decline(game);
      return true;
    }
    if (this.state === RUN_DUEL_STATE.CHOICE) {
      for (let i = 0; i < (this._choiceRects || []).length; i++) {
        if (EdenProtocolsUI.hit(this._choiceRects[i], x, y)) { this.choiceIndex = i; this.chooseReward(game, i); return true; }
      }
      return true;
    }
    if (this.state === RUN_DUEL_STATE.RESULT) { if (this._ok && EdenProtocolsUI.hit(this._ok, x, y)) this.close(game); return true; }
    const d = this.duel;
    if (ui.detail) { if (ui.detail._close && EdenProtocolsUI.hit(ui.detail._close, x, y)) ui.detail = null; return true; }
    if (d.forfeitPending) {
      if (ui.forfeitYes && EdenProtocolsUI.hit(ui.forfeitYes, x, y)) { d.confirmForfeit(); this._onDuelFinished(game); }
      else if (ui.forfeitNo && EdenProtocolsUI.hit(ui.forfeitNo, x, y)) d.cancelForfeit();
      return true;
    }
    if (!d.acceptsInput) return true;
    for (let i = 0; i < d.hand.length; i++) {
      if (EdenProtocolsUI.hit(ui.cardRect(i), x, y) || EdenProtocolsUI.hit(ui.stripRect(i), x, y)) {
        if (ui.focus === i && ui.compact) { ui.detail = d.snapshot().hand[i]; return true; }
        ui.focus = i; d.selection.includes(i) ? d.deselect(i) : d.select(i); return true;
      }
    }
    if (EdenProtocolsUI.hit(ui._L.resolve, x, y)) { this._commit(); return true; }
    if (EdenProtocolsUI.hit(ui._L.back, x, y)) { d.requestForfeit(); return true; }
    return true;
  }

  /** Opaque cyber backdrop: flat base, radial lift, then a vignette. */
  static _backdrop(ctx) {
    ctx.save();
    ctx.fillStyle = '#04060c';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.62);
    g.addColorStop(0, 'rgba(22,42,68,.55)');
    g.addColorStop(0.55, 'rgba(10,18,32,.30)');
    g.addColorStop(1, 'rgba(2,4,10,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, W * 0.70);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,.70)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // ── draw ───────────────────────────────────────────────────────────────────
  draw(ctx, game) {
    if (!this.overlayOpen) return;
    const P = (r, a = 1) => this.ui._plate(ctx, r, a);
    const T = (t, x, y, o) => this.ui._text(ctx, t, x, y, o);

    if (this.state === RUN_DUEL_STATE.DUEL) {
      // Unlike the hub, the in-run board sits on top of a live world and the full combat HUD.
      // An opaque base plus a soft vignette keeps the board readable and stops the HUD text,
      // the player sprite and the minimap bleeding through the card frames.
      EdenRunDuel._backdrop(ctx);
      this.ui.draw(ctx, this.duel, {
        practice: false, backLabel: 'FORFEIT',
        forfeitNote: 'Forfeiting earns no Eden Intel.',
        rewardLine: 'resolving…',
      });
      this.ui.drawReducedFlash(ctx);
      return;
    }

    EdenRunDuel._backdrop(ctx);

    if (this.state === RUN_DUEL_STATE.OFFER) {
      P({ x: 290, y: 198, w: 700, h: 324 });
      T('EDEN PROTOCOL DETECTED', 640, 256, { size: 26, col: '#eaf6ff', weight: 'bold', font: "'Orbitron'" });
      T('A sealed Cyber Deck Duel is available at this checkpoint.', 640, 300, { size: 15, col: '#cfe9ff' });
      T('Victory: 2 Eden Intel and one recovery choice.   Defeat: 1 Intel.', 640, 330, { size: 14, col: '#9fd0ff' });
      T('Declining costs nothing. One offer per run.', 640, 358, { size: 13, col: '#9fb6d0' });
      this._yes = { x: 350, y: 392, w: 260, h: 72 };
      this._no  = { x: 670, y: 392, w: 260, h: 72 };
      [[this._yes, 'ACCEPT', '#56e0c0', this.choiceIndex === 0], [this._no, 'DECLINE', '#ffb9b9', this.choiceIndex === 1]]
        .forEach(([r, label, col, foc]) => {
          P(r, foc ? 1 : .85);
          if (foc) { ctx.strokeStyle = col; ctx.lineWidth = 2.5; this.ui._round(ctx, { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }, 10); ctx.stroke(); }
          T(label, r.x + r.w / 2, r.y + 44, { size: 20, col: foc ? col : '#cfe9ff', weight: 'bold' });
        });
      return;
    }

    if (this.state === RUN_DUEL_STATE.CHOICE) {
      P({ x: 240, y: 186, w: 800, h: 348 });
      T('VICTORY', 640, 244, { size: 32, col: '#56e0c0', weight: 'bold', font: "'Orbitron'" });
      T(`${this.stagedBase} EDEN INTEL staged — banked at run end`, 640, 284, { size: 15, col: '#ffcf6b' });
      T('Choose one:', 640, 316, { size: 14, col: '#cfe9ff' });
      this._choiceRects = this.choiceAvailable.map((c, i) => {
        const w = 230, gap = 24, n = this.choiceAvailable.length;
        const x0 = 640 - (n * w + (n - 1) * gap) / 2;
        const r = { x: x0 + i * (w + gap), y: 348, w, h: 128 };
        const foc = i === this.choiceIndex;
        P(r, foc ? 1 : .85);
        if (foc) { ctx.strokeStyle = '#ffc457'; ctx.lineWidth = 2.5; this.ui._round(ctx, { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }, 10); ctx.stroke(); }
        T(c.label, r.x + r.w / 2, r.y + 50, { size: 17, col: foc ? '#ffc457' : '#eaf6ff', weight: 'bold' });
        T(c.detail, r.x + r.w / 2, r.y + 80, { size: 12, col: '#9fb6d0' });
        return r;
      });
      if (!this.choiceAvailable.length) T('No recovery available — Intel only.', 640, 410, { size: 14, col: '#ffb9b9' });
      return;
    }

    // RESULT
    P({ x: 320, y: 220, w: 640, h: 280 });
    const col = this.outcome === DUEL_OUTCOME.VICTORY ? '#56e0c0' : (this.outcome === DUEL_OUTCOME.FORFEIT ? '#ffcf6b' : '#ff9f9f');
    T(String(this.outcome || '').toUpperCase(), 640, 284, { size: 30, col, weight: 'bold', font: "'Orbitron'" });
    T(`EDEN INTEL  +${this.pendingIntel}`, 640, 332, { size: 22, col: '#ffcf6b', weight: 'bold' });
    T('banked at run end', 640, 358, { size: 13, col: '#9fb6d0' });
    if (this.appliedEffect) T(this.appliedEffect, 640, 392, { size: 18, col: '#9fe0c8', weight: 'bold' });
    this._ok = { x: 500, y: 418, w: 280, h: 62 };
    P(this._ok);
    T('RETURN TO THE RUN', 640, 456, { size: 16, col: '#eaf6ff', weight: 'bold' });
  }
}
