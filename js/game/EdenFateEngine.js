// PHENIX: NULL EDEN — isolated, run-only Fate Core reward system.
// No save changes, external assets, or new currency; deterministic injectable RNG.
export const FATE_REWARDS = Object.freeze([
  { name: 'EMERGENCY SHIELD', desc: '40% damage resistance', color: '#62eaff', icon: 'shield', duration: 18, damageTaken: 0.60 },
  { name: 'HYPER SPEED', desc: '+30% movement speed', color: '#ffe46b', icon: 'bolt', duration: 20, speed: 1.30 },
  { name: 'XP MAGNET', desc: '+100% XP attraction radius', color: '#ff74d5', icon: 'magnet', duration: 22, magnet: 2 },
  { name: 'DAMAGE AMPLIFICATION', desc: '+25% damage to normal enemies', color: '#ff8b45', icon: 'flame', duration: 20, damage: 1.25 },
  { name: 'RAPID FIRE', desc: '+35% primary fire rate', color: '#79e9ff', icon: 'target', duration: 20, fireRate: 1.35 },
  { name: 'EDEN OVERDRIVE', desc: '+20% damage / +15% speed / +15% fire rate', color: '#ffcf58', icon: 'diamond', duration: 17, damage: 1.20, speed: 1.15, fireRate: 1.15, damageTaken: 0.85 },
]);

// ── Premium art layer ────────────────────────────────────────────────────────
// The pipeline REPLACES the procedural overlay below once the pack has decoded. Until then —
// and forever, if any file is missing or fails — the procedural overlay keeps drawing, so a
// bad or absent art pack can never black-screen the Fate panel.
import { FateAssetPack, FateAssetRenderer } from './FateAssetPipeline.js?v=20261224010000';
import { FATE_LAYOUT } from './FateLayout.js?v=20261224010000';

let _art = null, _artTried = false;
function _ensureArt() {
  if (_art || _artTried) return;
  _artTried = true;
  (async () => {
    try {
      const pack = new FateAssetPack(FATE_LAYOUT, 'assets/ui/fate/');
      const rep = await pack.load();
      if (rep.missing.length === 0 && rep.sizeIssues.length === 0) {
        _art = new FateAssetRenderer(pack, FATE_REWARDS, { allowPlaceholders: false });
      } else {
        console.warn('[FATE] art pack incomplete, keeping the procedural overlay', rep);
      }
    } catch (e) {
      console.warn('[FATE] art pack failed to load, keeping the procedural overlay', e);
    }
  })();
}

const ROLL_SECONDS = 2.4;
const AUTO_CONTINUE = 7.0;
const COOLDOWN_SECONDS = 90;
const CONTINUE_RECT = { x: 470, y: 596, w: 340, h: 48 };
const TAU = Math.PI * 2;
const pipMap = [
  [[0, 0]],
  [[-1, -1], [1, 1]],
  [[-1, -1], [0, 0], [1, 1]],
  [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
];

function resetModifiers(player) {
  if (!player) return;
  player._fateSpeedMult = 1;
  player._fateDamageMult = 1;
  player._fateDamageTakenMult = 1;
  player._fateFireRateMult = 1;
  player._fateMagnetMult = 1;
}

function drawIcon(ctx, icon, r, color) {
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.10);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const path = (pts, closed = false) => {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (closed) ctx.closePath();
    ctx.stroke();
  };
  if (icon === 'shield') path([[-r*.70,-r*.55],[0,-r*.9],[r*.70,-r*.55],[r*.53,r*.35],[0,r*.88],[-r*.53,r*.35]], true);
  else if (icon === 'bolt') path([[r*.20,-r*.9],[-r*.58,r*.05],[-r*.06,r*.05],[-r*.20,r*.90],[r*.65,-r*.16],[r*.12,-r*.16]], true);
  else if (icon === 'magnet') { ctx.beginPath(); ctx.arc(0,0,r*.58,0,Math.PI); ctx.stroke(); path([[-r*.58,0],[-r*.58,-r*.8]]); path([[r*.58,0],[r*.58,-r*.8]]); }
  else if (icon === 'flame') path([[0,-r*.92],[-r*.35,-r*.18],[-r*.65,-r*.35],[-r*.8,r*.25],[-r*.4,r*.75],[0,r*.9],[r*.5,r*.65],[r*.72,r*.15],[r*.18,-r*.18]], true);
  else if (icon === 'target') { ctx.beginPath(); ctx.arc(0,0,r*.65,0,TAU); ctx.stroke(); path([[-r,0],[-r*.42,0]]); path([[r*.42,0],[r,0]]); path([[0,-r],[0,-r*.42]]); path([[0,r*.42],[0,r]]); }
  else path([[0,-r],[r*.75,0],[0,r],[-r*.75,0]], true);
  ctx.restore();
}

export class EdenFateEngine {
  constructor({ rng = Math.random } = {}) { this.rng = rng; this.reset(); _ensureArt(); }
  reset(player = null) {
    resetModifiers(this.player);
    this.player = player;
    resetModifiers(player);
    this.pending = false;
    this.overlayOpen = false;
    this.rollElapsed = 0;
    this.lastGrantedAt = -Infinity;
    this.active = null;
    this.remaining = 0;
    this.result = 0;
  }
  queueCore(game) {
    const now = game?.timeAlive ?? 0;
    if (!Number.isFinite(now) || this.pending || this.overlayOpen || now - this.lastGrantedAt < COOLDOWN_SECONDS) return false;
    this.pending = true;
    this.lastGrantedAt = now;
    return true;
  }
  tryOpen(game) {
    if (!this.pending || this.overlayOpen || this.active || !game?.player ||
        game.paused || game.gameOver || game.victory || game.upgradeUI || game.mutationUI ||
        game._postArenaChoice || game._stageCompleteBanner || game._clsVisible) return false;
    this.pending = false;
    this.overlayOpen = true;
    this.rollElapsed = 0;
    const n = Number(this.rng());
    this.result = Math.max(0, Math.min(5, Math.floor((Number.isFinite(n) ? n : 0) * 6)));
    game._quiesceMovementInput?.();
    return true;
  }
  get revealed() { return this.overlayOpen && this.rollElapsed >= ROLL_SECONDS; }
  updateOverlay(dt, game) {
    if (!this.overlayOpen) return false;
    this.rollElapsed += Math.max(0, Number.isFinite(dt) ? dt : 0);
    if (this.rollElapsed >= ROLL_SECONDS + AUTO_CONTINUE) this.confirm(game);
    return true;
  }
  confirm(game) {
    if (!this.revealed || !game?.player) return false;
    this.overlayOpen = false;
    this.player = game.player;
    resetModifiers(this.player);
    const reward = FATE_REWARDS[this.result];
    this.active = reward;
    this.remaining = reward.duration;
    this.player._fateSpeedMult = reward.speed ?? 1;
    this.player._fateDamageMult = reward.damage ?? 1;
    this.player._fateDamageTakenMult = reward.damageTaken ?? 1;
    this.player._fateFireRateMult = reward.fireRate ?? 1;
    this.player._fateMagnetMult = reward.magnet ?? 1;
    _art?.notifyPressed();
    game._quiesceMovementInput?.();
    return true;
  }
  handleClick(pos, game) {
    if (!pos || !this.revealed) return false;
    const b = CONTINUE_RECT;
    return pos.x >= b.x && pos.x <= b.x+b.w && pos.y >= b.y && pos.y <= b.y+b.h && this.confirm(game);
  }
  tickBuff(dt, game) {
    if (!this.active) return;
    if (game?.player !== this.player) { this.reset(game?.player); return; }
    this.remaining = Math.max(0, this.remaining - Math.max(0, Number.isFinite(dt) ? dt : 0));
    if (this.remaining <= 0) { resetModifiers(this.player); this.active = null; }
  }
  drawStatus(ctx) {
    if (!this.active && !this.pending) return;
    ctx.save();
    const x = 14, y = 110, w = 222, h = 47;
    const color = this.active?.color || '#62eaff';
    ctx.fillStyle = 'rgba(3,10,20,0.84)'; ctx.fillRect(x,y,w,h);
    ctx.strokeStyle = color; ctx.lineWidth = 1.25; ctx.strokeRect(x+.5,y+.5,w-1,h-1);
    ctx.fillStyle = color; ctx.font = 'bold 12px Consolas, monospace'; ctx.textAlign = 'left';
    ctx.fillText(this.active?.name || 'FATE CORE QUEUED', x+10, y+17);
    if (this.active) {
      ctx.fillStyle = '#d7eafa'; ctx.font = '12px Consolas, monospace';
      ctx.fillText(Math.ceil(this.remaining) + 's', x+10, y+35);
      ctx.fillStyle = 'rgba(255,255,255,.13)'; ctx.fillRect(x+48,y+29,w-60,6);
      ctx.fillStyle = color; ctx.fillRect(x+48,y+29,(w-60)*(this.remaining/this.active.duration),6);
    }
    ctx.restore();
  }
  drawOverlay(ctx, width = 1280, height = 720) {
    if (!this.overlayOpen) return;
    _ensureArt();
    if (_art) { _art.draw(ctx, this, width, height); return; }   // premium pack
    ctx.save();
    ctx.fillStyle = 'rgba(2,6,13,.83)'; ctx.fillRect(0,0,width,height);
    ctx.scale(width/1280, height/720);
    const cx=640, cy=339, outer=191, inner=81;
    const t = Math.min(1,this.rollElapsed/ROLL_SECONDS);
    const eased = 1-Math.pow(1-t,3);
    const selected = this.revealed ? this.result : Math.floor(eased*31 + this.result) % 6;
    const panel = ctx.createLinearGradient(0,70,0,658);
    panel.addColorStop(0,'rgba(9,24,39,.98)'); panel.addColorStop(1,'rgba(4,10,22,.98)');
    ctx.fillStyle=panel; ctx.strokeStyle='#55d8ff'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(330,76); ctx.lineTo(950,76); ctx.lineTo(996,122); ctx.lineTo(996,617);
    ctx.lineTo(958,656); ctx.lineTo(322,656); ctx.lineTo(284,617); ctx.lineTo(284,122); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle='rgba(81,199,255,.24)'; ctx.strokeRect(304,96,672,540);
    ctx.fillStyle='#d5f6ff'; ctx.font='bold 34px Consolas, monospace'; ctx.textAlign='center';
    ctx.fillText('EDEN FATE ENGINE',640,125);
    ctx.fillStyle='#62eaff'; ctx.font='bold 13px Consolas, monospace';
    // 143, not 153: the wheel's outer edge starts at cy-outer = 339-191 = 148, so the old
    // baseline sat ON the ring. 10px up clears it with the subtitle still tied to the title.
    ctx.fillText('FATE CORE SYNCHRONIZED',640,143);
    for(let i=0;i<6;i++) {
      const step=TAU/6, a=-Math.PI/2+i*step, mid=a+step/2, b=a+step;
      const reward=FATE_REWARDS[i], hot=i===selected;
      ctx.beginPath(); ctx.arc(cx,cy,outer,a+.012,b-.012); ctx.arc(cx,cy,inner,b-.012,a+.012,true); ctx.closePath();
      ctx.fillStyle=hot ? reward.color+'42' : reward.color+'12'; ctx.fill();
      ctx.strokeStyle=hot ? reward.color : 'rgba(71,207,255,.50)'; ctx.lineWidth=hot?3:1.4; ctx.stroke();
      ctx.save(); ctx.translate(cx+Math.cos(mid)*136,cy+Math.sin(mid)*136);
      drawIcon(ctx,reward.icon,25,reward.color); ctx.restore();
      ctx.fillStyle=hot?'#ffffff':reward.color; ctx.font='bold 13px Consolas, monospace';
      ctx.fillText(String(i+1),cx+Math.cos(mid)*177,cy+Math.sin(mid)*177+5);
    }
    ctx.strokeStyle='#f9c95b'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(cx,cy,outer+9,0,TAU); ctx.stroke();
    ctx.save(); ctx.translate(cx,cy); ctx.rotate(this.revealed ? -0.10 : (1-eased)*TAU*1.7);
    const dg=ctx.createLinearGradient(-53,-53,53,53); dg.addColorStop(0,'#1c3551'); dg.addColorStop(.5,'#08101d'); dg.addColorStop(1,'#0d1d30');
    ctx.fillStyle=dg; ctx.strokeStyle='#ffd476'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.roundRect(-53,-53,106,106,14); ctx.fill(); ctx.stroke();
    ctx.strokeStyle='rgba(98,234,255,.64)'; ctx.lineWidth=1; ctx.strokeRect(-43,-43,86,86);
    ctx.fillStyle='#ffe291';
    for(const [x,y] of pipMap[selected]) { ctx.beginPath(); ctx.arc(x*27,y*27,6.6,0,TAU); ctx.fill(); }
    ctx.restore();
    const reward=FATE_REWARDS[this.result], resultColor=this.revealed?reward.color:'#66dfff';
    ctx.fillStyle='rgba(3,8,18,.96)'; ctx.fillRect(344,542,592,46);
    ctx.strokeStyle=resultColor; ctx.strokeRect(344.5,542.5,591,45);
    ctx.fillStyle=resultColor; ctx.font='bold 19px Consolas, monospace';
    ctx.fillText(this.revealed ? String(this.result+1).padStart(2,'0')+' // '+reward.name : 'SYNCHRONIZING D6...',640,561);
    ctx.fillStyle='#d3e6ee'; ctx.font='12px Consolas, monospace';
    ctx.fillText(this.revealed ? reward.desc+'  |  '+reward.duration+'s' : 'EQUAL 1/6 CHANCE PER FACE',640,579);
    const b=CONTINUE_RECT;
    ctx.globalAlpha=this.revealed?1:.4;
    ctx.fillStyle='rgba(16,54,76,.9)'; ctx.strokeStyle='#62eaff'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.roundRect(b.x,b.y,b.w,b.h,8); ctx.fill(); ctx.stroke();
    ctx.fillStyle='#d8f8ff'; ctx.font='bold 20px Consolas, monospace';
    ctx.fillText(this.revealed?'CONTINUE  [ENTER / A]':'ROLLING...',640,b.y+30);
    ctx.restore();
  }
}
