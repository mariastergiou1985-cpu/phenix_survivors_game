import { Game } from './game/Game.js?v=20261225020000';
import { AudioManager } from './audio/AudioManager.js?v=20260904100000';
import { PlatformAchievements } from './platform/PlatformAchievements.js?v=20260712370000';
// Steam build: replay any web-earned achievements to Steam on boot (no-op in browsers)
setTimeout(() => { try { PlatformAchievements.syncPending(); } catch (_) {} }, 3000);
import { GamepadInput } from './Gamepad.js?v=20260727000000';
import { initTouchControls } from './TouchInput.js?v=20260815000000';

const canvas = document.getElementById('game');
const ctx    = canvas.getContext('2d');

// (2026-07-16, Maria) The global mobile shadowBlur-kill was REMOVED: it flattened the
// weapon/evolution/ultimate art on phones — mobile must look identical to desktop.
// Perf is covered instead by the targeted passes that removed shadowBlur from every
// hot per-particle loop (2026-07-12) plus the mobile enemy/particle caps.

// Scale canvas to fill the window while preserving 16:9
function resizeCanvas() {
  // Use the VISUAL viewport when available — on mobile this is the actually-visible area
  // (excludes the browser address bar), so the menu/canvas fits the real landscape space.
  const vv = window.visualViewport;
  const vw = (vv && vv.width)  || window.innerWidth;
  const vh = (vv && vv.height) || window.innerHeight;
  const scale = Math.min(vw / canvas.width, vh / canvas.height);
  canvas.style.width  = `${Math.floor(canvas.width  * scale)}px`;
  canvas.style.height = `${Math.floor(canvas.height * scale)}px`;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);
window.addEventListener('orientationchange', () => { resizeCanvas(); setTimeout(resizeCanvas, 250); });
window.visualViewport?.addEventListener('resize', resizeCanvas);
document.addEventListener('fullscreenchange', () => { resizeCanvas(); [100, 300, 750].forEach(ms => setTimeout(resizeCanvas, ms)); });
// Mobile reports its final viewport only after the address bar settles — re-fit shortly after load.
window.addEventListener('load', () => {
  setTimeout(resizeCanvas, 300);
  setTimeout(resizeCanvas, 750);
  setTimeout(resizeCanvas, 1500);
});

// ─── Input state ──────────────────────────────────────────────────────────────
const keys    = new Set();
let mousePos  = { x: 0, y: 0 };
let mouseDown = false;
// P1-4: the card guard is keyed to the PANEL INSTANCE, not a wall-clock deadline. Its only job
// is to stop ONE physical click being consumed twice as one panel is replaced by the next. The
// old 250ms lock also deafened the MOUSE on back-to-back level-ups (pendingLevelupCount>1 is
// common in dense combat), while the keyboard 1/2/3 path was never gated — which is exactly why
// clicking cards felt unreliable and players fell back to the number keys.
let cardPanelJustClosed = null;

// ─── Game instance ────────────────────────────────────────────────────────────
const game = new Game();
console.log('BUILD 20260616080000 cgm-overlay active');

// ─── Keyboard handling ────────────────────────────────────────────────────────
const SCROLL_KEYS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ']);
const MOVEMENT_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift']);

window.addEventListener('keydown', e => {
  // NULL ARSENAL owns the keyboard while its panel is up. Its own window-capture listener stops
  // real keypresses before this one runs; this guard is for the CONTROLLER, whose keys arrive as
  // window.dispatchEvent() from padTap() and are therefore targeted AT window, where capture
  // cannot pre-empt anything. Returning before `keys.add` is the point: otherwise the key stays
  // in the Set and Game.update's start_menu handler drives the menu behind the opaque panel.
  // ESCAPE is not special-cased here — the panel's own listener closes it.
  if (window.__phenixArsenalModal) return;
  const key = e.key.toLowerCase();
  if (SCROLL_KEYS.has(key)) e.preventDefault();

  // ── EDEN PROTOCOLS C2 ──────────────────────────────────────────────────────
  // The in-run duel modal owns the keyboard outright. Returning before `keys.add` keeps the key
  // out of the held-input Set, so nothing leaks back into the run when the modal closes.
  if (game._edenRunDuel?.overlayOpen) {
    // Auto-repeat is swallowed here. Holding Enter would otherwise fire resolve() once per
    // repeat and march through rounds, and holding Escape would request a forfeit and cancel
    // it again in the same press. The key still never reaches `keys`, so nothing leaks out.
    if (e.repeat) { e.preventDefault(); return; }
    if (game._edenRunDuel.handleKey(key, game)) { e.preventDefault(); return; }
    return;
  }

  // ── EDEN PROTOCOLS C1 ──────────────────────────────────────────────────────
  // Eden Headquarters and its practice duel own the keyboard while they are up. The controller
  // arrives here too: padTap() dispatches synthetic key events, so D-pad/A/B are covered by the
  // same path as every other menu screen. Returning before `keys.add` keeps the key out of the
  // held-input Set, so nothing leaks back into the menu underneath.
  if (game.gameState === 'headquarters' && game._edenHQ) {
    if (e.repeat) { e.preventDefault(); return; }   // no auto-repeat into the hub or its duel
    if (game._edenHQ.handleKey(key)) { e.preventDefault(); return; }
    return;
  }

  // RAW PHYSICAL STATE (2026-07-26, P1 held-movement resume). `keys` is the authoritative record
  // of what is ACTUALLY held down, and it is now updated unconditionally. It used to drop movement
  // keydowns while a card panel / pause was up, which broke two cases Maria hit in real play:
  // a key pressed during the panel was never recorded, and — combined with the modal quiesce that
  // wiped this Set — a key held THROUGH the panel came back as "not held" and the character stood
  // still until she released and pressed again. Suppressing movement is NOT this listener's job:
  // Game.update() returns before the player is touched while paused / upgradeUI / mutationUI /
  // gameOver / victory, so the world is already frozen and nothing can leak through.
  keys.add(key);
  if (game.fateEngine?.overlayOpen) {
    if (!e.repeat && key === 'enter') { keys.delete(key); game.fateEngine.confirm(game); }
    return;
  }
  // (Audio init handled by _initAudioOnGesture on document — covers overlay clicks too)

  // Forced mutation card selection (1/2/3 only — NO skip, NO reroll; ESC cannot close it)
  // ArrowLeft/ArrowRight move the controller cursor; Enter confirms it (dispatched by gamepad A/Cross).
  if (game.mutationUI) {
    if (game.mutationUI === cardPanelJustClosed) return;
    if (e.repeat) return;
    if (e.key === 'Escape') return;   // a card panel can NEVER be dismissed — pick one
    const midx = { '1': 0, '2': 1, '3': 2 }[e.key];
    if (midx !== undefined) {
      game.mutationUI.selectedIndex = midx;
      game.selectMutation(midx);
    } else if (e.key === 'ArrowLeft') {
      const n = game.mutationUI.choices.length;
      game.mutationUI.selectedIndex = (game.mutationUI.selectedIndex - 1 + n) % n;
    } else if (e.key === 'ArrowRight') {
      const n = game.mutationUI.choices.length;
      game.mutationUI.selectedIndex = (game.mutationUI.selectedIndex + 1) % n;
    } else if (e.key === 'Enter') {
      game.selectMutation(game.mutationUI.selectedIndex);
    }
    return;
  }

  // Upgrade card selection (1/2/3) + reroll (R)
  // ArrowLeft/ArrowRight move the controller cursor; Enter confirms it (dispatched by gamepad A/Cross).
  if (game.upgradeUI) {
    if (e.repeat) return;
    // ESC cannot dismiss an upgrade panel. This was already true by omission — the branch fell
    // through to the return below — but "by omission" is one careless `else` away from becoming
    // false, and losing an upgrade to a stray ESC is not a bug worth re-earning. Explicit now,
    // and asserted by toxic card-guard proof E01/E02.
    if (e.key === 'Escape') return;
    const idx = { '1': 0, '2': 1, '3': 2 }[e.key];
    if (idx !== undefined) {
      game.upgradeUI.selectedIndex = idx;
      game.selectUpgrade(idx);
    } else if (key === 'r') {
      game.rerollUpgrade();
    } else if (key === 'b') {
      game.buildEngine?.banishFromUI?.(game.upgradeUI);   // P2.7 (?p2=1): B = Banish/Seal την BE κάρτα
    } else if (e.key === 'ArrowLeft') {
      const n = game.upgradeUI.choices.length;
      game.upgradeUI.selectedIndex = (game.upgradeUI.selectedIndex - 1 + n) % n;
    } else if (e.key === 'ArrowRight') {
      const n = game.upgradeUI.choices.length;
      game.upgradeUI.selectedIndex = (game.upgradeUI.selectedIndex + 1) % n;
    } else if (e.key === 'Enter') {
      game.selectUpgrade(game.upgradeUI.selectedIndex);
    }
    return;
  }

  // ── End-screen controller navigation (ArrowLeft/Right cycle buttons, Enter confirms) ──
  if (game.gameOver && !game.upgradeUI) {
    if (e.key === 'ArrowLeft') {
      game._endScreenBtnIndex = ((game._endScreenBtnIndex ?? 0) - 1 + 3) % 3;
      return;
    }
    if (e.key === 'ArrowRight') {
      game._endScreenBtnIndex = ((game._endScreenBtnIndex ?? 0) + 1) % 3;
      return;
    }
    if (e.key === 'Enter') {
      const idx = game._endScreenBtnIndex ?? 0;
      // retryRun(), not reset(): a Chaos run must restart in Chaos. This line is BOTH the
      // keyboard Enter and the controller A/Cross (the pad dispatches a synthetic Enter).
      if (idx === 0) { game.retryRun(); }
      else if (idx === 1) { game.audio?.startMenuMusic(); game.goToUpgradesScreen(); }
      else { game.goToMainMenu(); }
      return;
    }
  }
  if (game.victory && !game.upgradeUI) {
    if (e.key === 'ArrowLeft') {
      game._endScreenBtnIndex = ((game._endScreenBtnIndex ?? 0) - 1 + 2) % 2;
      return;
    }
    if (e.key === 'ArrowRight') {
      game._endScreenBtnIndex = ((game._endScreenBtnIndex ?? 0) + 1) % 2;
      return;
    }
    if (e.key === 'Enter') {
      const idx = game._endScreenBtnIndex ?? 0;
      if (idx === 0) { game.goToMainMenu(); }
      else { game.continueEndless(); }
      return;
    }
  }

  // ── Pause menu controller navigation (ArrowUp/Down cycle buttons, Enter confirms) ──
  if (game.paused && game.gameState === 'playing' && !game.gameOver && !game.victory && !game._stageCompleteBanner) {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      game._pauseMenuIndex = ((game._pauseMenuIndex ?? 0) + dir + 2) % 2;
      return;
    }
    if (e.key === 'Enter') {
      const idx = game._pauseMenuIndex ?? 0;
      if (idx === 0) { game.paused = false; }         // RESUME
      else           { game.goToMainMenu(); }          // RETURN TO MAIN MENU
      return;
    }
  }

  // One-shot abilities
  if (key === 'q') game.activatePulseShield();   // Pulse Shield — shared by ALL characters
  if (key === 'e') game.activateEMPCloud();       // EMP stun — shared by ALL (Phasewalker layers his Shockwave VFX inside)
  if (key === ' ') { game.activateThunderSolo(); game.activateOverheatedChains(); game.activateCyberBikeRush(); game.activateSkyfallLances(); game.activateChromePhantomProtocol(); game.activateDigitalSingularity(); game.activateEuclidPlague(); game.activateProtocol0Cataclysm(); game.activateRedThunderCurtain(); game.activateDimiAngelUltimate(); }   // SPACE ultimate (per-character; each self-guards)
  // C — per-character SPECIAL. activateSpecial() has existed since the special system shipped,
  // with a 25s cooldown on Player (specialCooldown / specialMaxCooldown) that ticks down every
  // frame and a HUD ring already drawing it — but NOTHING ever called it. Dimi was rewired out
  // of it into the SPACE chain and nobody noticed the other three went with it, so Bone Guard
  // Blast, Lightning Dash + Crystal Ice Field and Overdrive Beam could not be fired at all.
  // A new key rather than an existing one: Q/E/SPACE/SHIFT are all taken and remapping any of
  // them would change a binding players already have in their fingers.
  if (key === 'c') game.activateSpecial();
  // V — Spirit Dojang Flag. Fully implemented (field, tick damage, update and draw both wired
  // into the loop) but in no input path: taekwondo's SPACE goes to activateCyberBikeRush, which
  // now fires Afterimage Tribunal. It needs its own key because SPACE and C are both already
  // spoken for on this character.
  if (key === 'v') game.activateSpiritDojang();
  if (key === 'm') game.audio?.toggleMute();
  // P2 FULL MIGRATION (Maria 2026-07-18): F9 opt-out retired — the Build Engine is
  // unconditionally ON (a stale phenix_p2='0' from the soft-migration era is cleared
  // once so old testers are not silently opted out of anything ever again).
  try { if (localStorage.getItem('phenix_p2') !== null) localStorage.removeItem('phenix_p2'); } catch (_) {}
  if (key === 'f') {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }
  if (key === 't' && game.gameState === 'playing' && !game.gameOver && !game.victory) {
    game.aimAssist = !game.aimAssist;
  }
  // Restart after game over / victory — retryRun() keeps a Chaos run in Chaos.
  if (key === 'r' && (game.gameOver || game.victory)) {
    game.retryRun();
  }

  // ESC — context-sensitive behaviour
  if (e.key === 'Escape') {
    if (game.gameState === 'character_select') {
      game._charSelectBack();       // character select → back to the screen that opened it (menu / mode select / stage map)
    } else if (game.gameState === 'exit_screen') {
      game.goToMainMenu();          // exit screen → back to start menu
    } else if (game.gameState === 'credits') {
      game.goToMainMenu();
    } else if (game.gameState === 'instructions') {
      game.goToMainMenu();
    } else if (game.gameState === 'achievements') {
      game.goToMainMenu();
    } else if (game.gameState === 'evolution_matrix') {
      game.goToMainMenu();
    } else if (game.gameState === 'relics' || game.gameState === 'hangar') {
      // RELICS and HANGAR were the only two menu screens with no ESC branch here. RELICS had no
      // keyboard exit anywhere in the codebase, and HANGAR's own handler in Game.update tested
      // `keys.has('Escape')` while this listener stores `e.key.toLowerCase()` — so it never
      // matched either. Both could only be left by clicking their BACK button, which on a
      // controller-only setup is a hard lock: B/Circle dispatches this exact Escape event.
      game.goToMainMenu();
    } else if (game.gameState === 'playing') {
      // CHAOS LAW overlay first, and it must be a no-op here. The CHAOS DOCTRINE reroll opens
      // the law overlay MID-RUN, which leaves gameState === 'playing'. This branch then toggled
      // pause AND called _releaseAllHeldInput(), which clears `keys` — so the run froze behind
      // the overlay and the 'escape' the overlay's OWN handler waits for
      // (Game._updateChaosLawKeys -> cls-back-btn.click()) was already gone. Doing nothing here
      // lets the key survive into update(), where the shipped handler cancels the reroll exactly
      // as the mouse does. Same fix covers the controller: B/Circle dispatches Escape.
      if (game._clsVisible) {
        /* the overlay owns this key — see Game._updateChaosLawKeys */
      } else
      // POST-ARENA PANEL FIRST (2026-08-04). The panel prints "ESC = CONTINUE ENDLESS" and
      // Game.update has always had a handler for it — but it could never run: this branch
      // toggled pause and _releaseAllHeldInput() clears `keys`, so 'escape' was gone before
      // update() looked. ESC therefore paused the game instead of doing what the panel said,
      // and the controller inherited the same bug through B / Start. Routed to the panel's
      // OWN existing action; nothing about the three options changed.
      if (game._postArenaChoice) {
        game._selectPostArenaChoice(0);
      } else if (game.gameOver || game.victory) {
        game.goToMainMenu();        // game ended → back to start menu
      } else if (!game._stageCompleteBanner) {
        game.paused = !game.paused; // mid-game → toggle pause (blocked during STAGE COMPLETE banner)
        _releaseAllHeldInput();
      }
    }
    // start_menu: ESC does nothing (no crash)
    // upgrades: handled via keydown in game update
  }
});

window.addEventListener('keyup', e => {
  keys.delete(e.key.toLowerCase());
});

// ─── Mouse handling ───────────────────────────────────────────────────────────
function _canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width  / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top)  * scaleY,
  };
}

canvas.addEventListener('pointermove', e => {
  mousePos = _canvasPoint(e);
  game.upgradeUI?.updateHover?.(mousePos);
  game.mutationUI?.updateHover?.(mousePos);
});

// ─── Web Audio init on FIRST user gesture anywhere (overlay OR canvas) ───────
function _initAudioOnGesture() {
  if (game.audio) return;
  game.audio = new AudioManager();
  const hint = document.getElementById('click-to-start');
  if (hint) hint.style.display = 'none';
  if (game.gameState === 'playing') {
    game.audio.startGameplayMusic();
  } else if (game.gameState === 'start_menu' || game.gameState === 'character_select') {
    game.audio.startMenuMusic();
    // EDEN CORE menu greeting — spoken ONCE per session, only when the main menu
    // wakes with audio. Respects mute (playEdenTransmission gates on this.muted),
    // never repeats on returning to the menu, and can never block boot (try/catch).
    if (game.gameState === 'start_menu' && !game._menuGreetingDone) {
      game._menuGreetingDone = true;
      try {
        game.audio.playEdenTransmission(null, game._edenMenuGreeting || 'PHENIX. NULL EDEN. Your pattern is expected.');
      } catch (_) { /* speech/audio unavailable — menu continues silently */ }
      // PHENIX NULL RADIO — after the greeting settles, EDEN announces the channel,
      // then the lore broadcast starts (once per session, menu only, mute-aware).
      setTimeout(() => {
        try {
          if (game.gameState === 'start_menu' && game.audio) {
            game.audio.playEdenTransmission(null, 'PHENIX NULL RADIO: online.');
            setTimeout(() => {
              try { if (game.gameState === 'start_menu') game.audio.playMenuRadio(); } catch (_) {}
            }, 2600);
          }
        } catch (_) {}
      }, 6000);
    }
  }
}
document.addEventListener('mousedown', _initAudioOnGesture, { once: true });
document.addEventListener('keydown',   _initAudioOnGesture, { once: true });
document.addEventListener('touchstart',_initAudioOnGesture, { once: true });

canvas.addEventListener('mousedown', e => {
  if (e.button !== 0) return;
  mousePos = _canvasPoint(e);
  game.setMousePos(mousePos);
  mouseDown = true;

  if (game.fateEngine?.overlayOpen) {
    game.fateEngine.handleClick(mousePos, game); mouseDown = false; return;
  }

  // EDEN PROTOCOLS C2 — the in-run duel consumes the click itself.
  if (game._edenRunDuel?.overlayOpen) {
    game._edenRunDuel.handlePointer(mousePos.x, mousePos.y, game); mouseDown = false; return;
  }

  // EDEN PROTOCOLS C1 — the hub and its practice duel consume the click themselves.
  if (game.gameState === 'headquarters' && game._edenHQ) {
    game._edenHQ.handlePointer(mousePos.x, mousePos.y); mouseDown = false; return;
  }

  // Each block is else-if so only ONE handler fires per click,
  // even if a handler changes game.gameState mid-event.

  if (game.mutationUI) {
    const openPanel = game.mutationUI;
    // ── Forced mutation card (Endless) — click selects; no skip/reroll ─
    game.mutationUI.handleClick(mousePos, game);
    if (game.mutationUI !== openPanel) cardPanelJustClosed = openPanel;

  } else if (game.upgradeUI) {
    if (game.upgradeUI === cardPanelJustClosed) return;
    const openPanel = game.upgradeUI;
    // ── In-game upgrade card (level-up choice) ────────────────────
    game.upgradeUI.handleClick(mousePos, game);
    if (game.upgradeUI !== openPanel) cardPanelJustClosed = openPanel;

  } else if (game._postArenaChoice && game._pacMsgStep >= 5) {
    // ── Post-Arena NULL decision panel — click on option cards ───
    // Panel: PW=560,PH=390,PX=(1280-560)/2=360,PY=(720-390)/2=165
    // Options OW=480,OH=46,OX=360+(560-480)/2=400, start oy=PY+200=365
    const _pac_OW = 480, _pac_OH = 46, _pac_OX = 400;
    let _pac_oy = 365;
    for (let _pi = 0; _pi < 3; _pi++) {
      if (mousePos.x >= _pac_OX && mousePos.x <= _pac_OX + _pac_OW &&
          mousePos.y >= _pac_oy  && mousePos.y <= _pac_oy + _pac_OH) {
        game._selectPostArenaChoice(_pi);
        break;
      }
      _pac_oy += _pac_OH + 8;
    }

  } else if (game.victory) {
    // ── Victory screen — two buttons ─────────────────────────────
    // Rects kept in sync with Game._drawVictoryScreen (BW=300, BH=50, BY=540).
    // RETURN TO MAIN MENU (x 328–628) • CONTINUE — ENDLESS (x 652–952).
    if (mousePos.y >= 540 && mousePos.y <= 590) {
      if (mousePos.x >= 328 && mousePos.x <= 628) {
        game.goToMainMenu();
      } else if (mousePos.x >= 652 && mousePos.x <= 952) {
        game.continueEndless();
      }
    }

  } else if (game.gameOver) {
    // ── Game Over screen buttons (dynamic rects from drawEndScreen) ──
    const ebr = game._endBtnRects;
    const _hit = (r) => r && mousePos.x >= r.x && mousePos.x <= r.x + r.w &&
                         mousePos.y >= r.y && mousePos.y <= r.y + r.h;
    if (ebr && _hit(ebr[0])) {
      game.retryRun();                 // canvas-fallback end screen — same rule as the DOM one
    } else if (ebr && _hit(ebr[1])) {
      game.audio?.startMenuMusic();
      game.goToUpgradesScreen();
    } else if (ebr && _hit(ebr[2])) {
      game.goToMainMenu();
    }

  } else if (game.gameState === 'playing' && !game.paused && !game.gameOver && !game.victory &&
             mousePos.x >= 1208 && mousePos.x <= 1272 && mousePos.y >= 646 && mousePos.y <= 710) {
    // ── Clickable ULT button (bottom-right HUD box, WIDTH-64/HEIGHT-66, 48px + ring pad) ──
    // Mirrors the SPACE chain exactly: every activate self-guards by character/mana,
    // so at most one fires. Click is swallowed (no stray aim-fire on the ult box).
    game.activateThunderSolo(); game.activateOverheatedChains(); game.activateCyberBikeRush();
    game.activateSkyfallLances(); game.activateChromePhantomProtocol(); game.activateDigitalSingularity();
    game.activateEuclidPlague(); game.activateProtocol0Cataclysm(); game.activateRedThunderCurtain();
    game.activateDimiAngelUltimate();
    mouseDown = false;

  } else if (game.gameState === 'lore_archive') {
    // ── LORE / ARCHIVE — clickable section nav (mirrors ↑↓/W-S) + BACK ──
    // Geometry mirrors _drawLoreArchive: panel 1200×624 centered, header 48,
    // nav at (52,104) 192×518, 7 rows of ~71px starting y=124.
    if (mousePos.x >= 52 && mousePos.x <= 244 && mousePos.y >= 124 && mousePos.y <= 621) {
      const idx = Math.max(0, Math.min(6, Math.floor((mousePos.y - 124) / 71)));
      game._loreSection = idx;
    } else if (mousePos.y >= 622 && mousePos.y <= 666 && mousePos.x >= 556 && mousePos.x <= 724) {
      game.goToSettings();   // BACK button zone (bottom center)
    }

  } else if (game.gameState === 'start_menu') {
    // ── Start Menu ───────────────────────────────────────────────
    // Top-right gear icon → shortcut to the SAME Settings screen (no duplicate logic).
    const gr = game._menuGearRect();
    if (mousePos.x >= gr.x && mousePos.x <= gr.x + gr.w &&
        mousePos.y >= gr.y && mousePos.y <= gr.y + gr.h) {
      game.goToSettings();
    } else {
      // Hit-test the baked central button slots via the shared Game._menuButtonRect geometry.
      for (let i = 0; i < game.menuItems.length; i++) {
        const r = game._menuButtonRect(i);
        if (mousePos.x >= r.x && mousePos.x <= r.x + r.w &&
            mousePos.y >= r.y && mousePos.y <= r.y + r.h) {
          game.menuIndex = i;
          game._selectMenuItem(game.menuItems[i]);
          break;
        }
      }
    }

  } else if (game.gameState === 'settings') {
    // ── Settings sub-menu — buttons use Game._settingsButtonRect (shared geometry) ─
    for (let i = 0; i < game.settingsItems.length; i++) {
      const r = game._settingsButtonRect(i);
      if (mousePos.x >= r.x && mousePos.x <= r.x + r.w &&
          mousePos.y >= r.y && mousePos.y <= r.y + r.h) {
        game._settingsIndex = i;
        game._selectSettingsItem(game.settingsItems[i]);
        break;
      }
    }

  } else if (game.gameState === 'audio_settings') {
    // ── Audio Settings screen — handle on the DOWN event so BACK / sliders / radio
    // work on a mobile TAP (instantaneous down+up) as well as desktop click/drag. ──
    const { sliders, radioRect, backRect } = game._audioRects();
    let handled = false;
    const _inR2 = (r) => r && mousePos.x >= r.x && mousePos.x <= r.x + r.w &&
                         mousePos.y >= r.y && mousePos.y <= r.y + r.h;
    for (const s of sliders) {
      if (_inR2(s.minus)) { game._setAudioVolume(s.key, game._audioVolumeFor(s.key) - 0.05); handled = true; break; }
      if (_inR2(s.plus))  { game._setAudioVolume(s.key, game._audioVolumeFor(s.key) + 0.05); handled = true; break; }
      if (mousePos.y >= s.y0 && mousePos.y <= s.y1 &&
          mousePos.x >= s.tx - 8 && mousePos.x <= s.tx + s.tw + 8) {
        const v = Math.max(0, Math.min(1, (mousePos.x - s.tx) / s.tw));
        game._setAudioVolume(s.key, v);
        handled = true;
        break;
      }
    }
    if (!handled && radioRect &&
        mousePos.x >= radioRect.x && mousePos.x <= radioRect.x + radioRect.w &&
        mousePos.y >= radioRect.y && mousePos.y <= radioRect.y + radioRect.h) {
      if (game.audio) game.audio.setRadioEnabled(!game.audio.radioEnabled);
      handled = true;
    }
    if (!handled && backRect &&
        mousePos.x >= backRect.x && mousePos.x <= backRect.x + backRect.w &&
        mousePos.y >= backRect.y && mousePos.y <= backRect.y + backRect.h) {
      game.goToMainMenu();
    }

  } else if (game.gameState === 'upgrades') {
    // ── Upgrades screen ──────────────────────────────────────────
    game.handleUpgradesClick(mousePos);

  } else if (game.gameState === 'achievements') {
    // ── Achievements screen (display only) ───────────────────────
    game.handleAchievementsClick(mousePos);

  } else if (game.gameState === 'credits') {
    const ph = 460, bw = 220, bh = 46;
    const py = canvas.height / 2 - ph / 2 - 10;
    const bx = canvas.width  / 2 - bw / 2;
    const by = py + ph - 60;
    if (mousePos.x >= bx && mousePos.x <= bx + bw &&
        mousePos.y >= by && mousePos.y <= by + bh) {
      game.goToMainMenu();
    }

  } else if (game.gameState === 'instructions') {
    // BACK button: bw=160,bh=40 centered, by=py+ph-52 where pw=1140,ph=580,py=70
    const bw = 160, bh = 40;
    const bx = Math.round(canvas.width / 2 - bw / 2);
    const by = Math.round((canvas.height - 580) / 2) + 580 - 52;
    if (mousePos.x >= bx && mousePos.x <= bx + bw &&
        mousePos.y >= by && mousePos.y <= by + bh) {
      game.goToMainMenu();
    }

  } else if (game.gameState === 'lore_archive') {
    // Left nav section click — navX=50+16=66, navY=55+66=121, navW=206, sH=floor(490/7)=70
    const navX = 66, navY = 121, navW = 206, navH = 490;
    const SECTION_COUNT = 7;
    const sH = Math.floor(navH / SECTION_COUNT);
    for (let i = 0; i < SECTION_COUNT; i++) {
      const sy = navY + i * sH;
      if (mousePos.x >= navX && mousePos.x <= navX + navW &&
          mousePos.y >= sy   && mousePos.y <= sy + sH) {
        game._loreSection = i;
        break;
      }
    }
    // BACK button: bw=160,bh=38 centered, by=py+ph-48 where ph=610,py=55
    const bw = 160, bh = 38;
    const bx = Math.round(canvas.width / 2 - bw / 2);
    const by = Math.round((canvas.height - 610) / 2) + 610 - 48;
    if (mousePos.x >= bx && mousePos.x <= bx + bw &&
        mousePos.y >= by && mousePos.y <= by + bh) {
      game.goToSettings();
    }

  } else if (game.gameState === 'campaign_select') {
    // ── CAMPAIGN stage select — handled on the DOWN event so a mobile TAP
    // (instantaneous synthetic down+up from TouchInput) enters the stage too.
    game._campaignClickAt(mousePos);

  } else if (game.gameState === 'character_select') {
    // ── Character Select ─────────────────────────────────────────
    // Outfit toggle buttons first (top-centre) — equip a cosmetic outfit for the
    // highlighted character WITHOUT starting the run. Locked secret is a no-op.
    const ob   = game._outfitBtnRects();
    const ocid = game.characters[game.characterIndex].id;
    const pfBtn = game._pfUnlockBtnRect();
    const act = game._charSelectActionRects();
    if (pfBtn && game._inRect(mousePos, pfBtn)) {
      game.tryUnlockSelectedCharacterPF();          // spend Protocol Fragments to unlock the highlighted char
    } else if (game._inRect(mousePos, ob.defaultRect)) {
      game.meta.setSelectedOutfit(ocid, 'default');
    } else if (game._inRect(mousePos, ob.secretRect)) {
      game.meta.setSelectedOutfit(ocid, 'secret');
    } else if (game._inRect(mousePos, act.back)) {
      game._charSelectBack();                           // BACK — returns to the screen that opened Character Select
    } else if (game._inRect(mousePos, act.start)) {
      game._charSelectConfirm();                        // START — routes into campaign/endless/chaos per entry mode; self-guards locked
    } else if (game._inRect(mousePos, act.endless)) {
      game.startSelectedEndless();                      // START ENDLESS (guards: char + Endless unlocked)
    } else {
      // Hit-test the SAME 2-row grid the screen draws (Game._charCardLayout) — always in sync.
      const lay = game._charCardLayout();
      for (let i = 0; i < lay.cards.length; i++) {
        const r = lay.cards[i];
        if (mousePos.x >= r.x && mousePos.x <= r.x + r.w &&
            mousePos.y >= r.y && mousePos.y <= r.y + r.h) {
          game.previewCharacter(i);                     // highlight + preview only (no auto-start)
          break;
        }
      }
    }

  } else if (game.gameState === 'playing' && game.paused && !game.gameOver && !game.victory && !game._stageCompleteBanner) {
    // ── Pause menu — RESUME / RETURN TO MAIN MENU (dynamic rects) ──
    const pbr = game._pauseBtnRects;
    const _pHit = (r) => r && mousePos.x >= r.x && mousePos.x <= r.x + r.w &&
                          mousePos.y >= r.y && mousePos.y <= r.y + r.h;
    const sliders = game._pauseSliders || [];
    let hitSlider = false;
    const _inR = (r) => r && mousePos.x >= r.x && mousePos.x <= r.x + r.w &&
                        mousePos.y >= r.y && mousePos.y <= r.y + r.h;
    const _cur = (key) => game._audioVolumeFor(key);
    for (const s of sliders) {
      if (_inR(s.minus)) { game._setAudioVolume(s.key, _cur(s.key) - 0.05); hitSlider = true; break; }
      if (_inR(s.plus))  { game._setAudioVolume(s.key, _cur(s.key) + 0.05); hitSlider = true; break; }
      if (mousePos.y >= s.y0 && mousePos.y <= s.y1 &&
          mousePos.x >= s.tx - 8 && mousePos.x <= s.tx + s.tw + 8) {
        const v = Math.max(0, Math.min(1, (mousePos.x - s.tx) / s.tw));
        game._setAudioVolume(s.key, v);
        hitSlider = true;
        break;
      }
    }
    if (hitSlider) {
      // volume set — do nothing else
    } else if (pbr && _pHit(pbr[0])) {
      game.paused = false;
    } else if (pbr && _pHit(pbr[1])) {
      game.goToMainMenu();
    }
  }
});

canvas.addEventListener('mouseup', e => {
  if (e.button === 0) mouseDown = false;
});

// Prevent context menu on right-click over canvas
canvas.addEventListener('contextmenu', e => e.preventDefault());

// ─── Contextual cursor ────────────────────────────────────────────────────────
// Hide the OS cursor during active combat (shooting is automatic); show it for any
// screen where the player must click/select — menus, pause, end-screen, upgrade cards.
let _lastCursor = '';
function applyContextualCursor() {
  const inCombat = game.gameState === 'playing'
    && !game.paused && !game.gameOver && !game.victory && !game.upgradeUI && !game.mutationUI
    && !game._postArenaChoice && !game.fateEngine?.overlayOpen;
  const want = inCombat ? 'crosshair' : (game.upgradeUI || game.mutationUI || game.fateEngine?.overlayOpen ? 'pointer' : 'default');
  if (want !== _lastCursor) {
    // P1-4: Chrome does NOT re-evaluate the cursor for a STATIONARY pointer. During combat the
    // mouse sits still for minutes (movement is WASD, fire is automatic), so when a card panel
    // opened the new cursor was not picked up and the player was clicking blind. Toggling
    // through a different value + a reflow forces the compositor to adopt it immediately.
    canvas.style.cursor = want === 'default' ? 'auto' : 'default';
    void canvas.offsetWidth;                              // reflow — makes the change observable
    canvas.style.cursor = want;
    _lastCursor = want;
  }
}

// ─── Controller support (Gamepad API) ──────────────────────────────────────────
// Maps a connected controller onto the EXISTING keyboard paths: held keys are injected into the
// `keys` Set (movement/dash, read by game.update); one-shot actions are dispatched as synthetic
// keydown events so the real keydown handler runs (abilities, ESC/pause, menu select, cards). This
// keeps all game logic unchanged and leaves keyboard/mouse fully working when no pad is present.
const pad         = new GamepadInput();
const padHeld     = new Set();   // keys this controller is currently injecting (so we only clear ours)
const padTapUp    = [];          // synthetic keydowns to release next frame (one press = one action)
const prevDir     = { up: false, down: false, left: false, right: false };

function padSetHeld(key, on) {
  if (on) { if (!padHeld.has(key)) { keys.add(key);    padHeld.add(key); } }
  else    { if (padHeld.has(key)) { keys.delete(key); padHeld.delete(key); } }
}
function padClearHeld() { for (const k of padHeld) keys.delete(k); padHeld.clear(); }
function padTap(key) { window.dispatchEvent(new KeyboardEvent('keydown', { key })); padTapUp.push(key); }
function padDirEdge(name, now) { const was = prevDir[name]; prevDir[name] = now; return now && !was; }

// CARD PANEL INPUT GUARD state (2026-08-06, Maria). See the cardUI branch below for what this
// exists to stop. Reset the moment no panel is up, so the next level-up re-arms from scratch.
let padCardPanel    = null;    // the panel instance the guard is currently armed against
let padCardArmed    = false;   // face buttons may act on the panel
let padCardOpenedAt = 0;       // performance.now() at the frame the panel appeared
const CARD_GUARD_MS = 200;     // settle window; long enough to swallow a spam re-press

function applyGamepad() {
  if (window.__phenixTutModal) { padClearHeld(); return; }   // tutorial modal: κανένα gamepad bleed
  // Release last frame's taps so a held button still fires only once.
  for (const k of padTapUp) window.dispatchEvent(new KeyboardEvent('keyup', { key: k }));
  padTapUp.length = 0;

  const s = pad.poll();
  game._controllerConnected = pad.connected;
  game._controllerType      = pad.type;
  game._controllerActivated = pad.activated;
  if (!s || !s.activated) { padClearHeld(); prevDir.up = prevDir.down = prevDir.left = prevDir.right = false; return; }

  // NULL ARSENAL modal: opaque, full-screen, and it owns the pad the same way it owns the
  // keyboard. Only BACK gets through, mapped to the panel's own ESCAPE — without this the
  // D-pad and A/Cross went to the start menu underneath and could start a run behind it.
  if (window.__phenixArsenalModal) {
    padClearHeld();
    prevDir.up = prevDir.down = prevDir.left = prevDir.right = false;
    if (s.btn.b.pressed || s.btn.start.pressed) padTap('Escape');
    return;
  }

  // ── EDEN PROTOCOLS C2 — direct controller path for the in-run duel ─────────
  if (game._edenRunDuel?.overlayOpen) {
    padClearHeld();
    const dz2 = 0.38, rel2 = 0.28;
    const _u2 = s.axes.ly < -(prevDir.up ? rel2 : dz2) || s.btn.up.held;
    const _d2 = s.axes.ly > (prevDir.down ? rel2 : dz2) || s.btn.down.held;
    const _l2 = s.axes.lx < -(prevDir.left ? rel2 : dz2) || s.btn.left.held;
    const _r2 = s.axes.lx > (prevDir.right ? rel2 : dz2) || s.btn.right.held;
    game._edenRunDuel.handlePad({
      a: s.btn.a.pressed, b: s.btn.b.pressed, start: s.btn.start.pressed, rt: s.btn.rt.pressed,
      up: padDirEdge('up', _u2), down: padDirEdge('down', _d2),
      left: padDirEdge('left', _l2), right: padDirEdge('right', _r2),
    }, game);
    return;
  }

  // ── EDEN PROTOCOLS C1.1 — direct controller path ───────────────────────────
  // Everywhere else the pad is translated into synthetic key events, which collapses A/Cross and
  // Start onto the same Enter/Escape. Inside Eden Headquarters that is wrong: A must select a
  // card and Start must resolve. So the hub reads the real buttons here and nothing is
  // synthesised, which also keeps the pad out of `keys` and out of the menu underneath.
  if (game.gameState === 'headquarters' && game._edenHQ) {
    padClearHeld();
    const dz = 0.38, rel = 0.28;
    const _u = s.axes.ly < -(prevDir.up ? rel : dz) || s.btn.up.held;
    const _d = s.axes.ly > (prevDir.down ? rel : dz) || s.btn.down.held;
    const _l = s.axes.lx < -(prevDir.left ? rel : dz) || s.btn.left.held;
    const _r = s.axes.lx > (prevDir.right ? rel : dz) || s.btn.right.held;
    game._edenHQ.handlePad({
      a:     s.btn.a.pressed,
      b:     s.btn.b.pressed,
      start: s.btn.start.pressed,
      rt:    s.btn.rt.pressed,
      up:    padDirEdge('up', _u),   down:  padDirEdge('down', _d),
      left:  padDirEdge('left', _l), right: padDirEdge('right', _r),
    });
    return;
  }

  const enter = 0.38, release = 0.28;
  const up = s.axes.ly < -(prevDir.up ? release : enter) || s.btn.up.held;
  const down = s.axes.ly > (prevDir.down ? release : enter) || s.btn.down.held;
  const left = s.axes.lx < -(prevDir.left ? release : enter) || s.btn.left.held;
  const right = s.axes.lx > (prevDir.right ? release : enter) || s.btn.right.held;
  const eUp = padDirEdge('up', up), eDown = padDirEdge('down', down);
  const eLeft = padDirEdge('left', left), eRight = padDirEdge('right', right);

  // _postArenaChoice belongs in this list (2026-08-04). The post-Endless panel freezes the
  // run but leaves gameState === 'playing', so without it the controller kept driving the
  // hero: the stick/D-pad never reached CONTINUE ENDLESS / ENTER CHAOS MODE / RETURN MAIN
  // MENU and A/B did nothing there. applyContextualCursor already excluded it; this is the
  // same omission on the input side. Keyboard and mouse are untouched.
  // _clsVisible joins that list for the same reason (2026-08-04). The CHAOS DOCTRINE law
  // reroll reopens the Chaos Law overlay MID-RUN, which freezes the run but leaves
  // gameState === 'playing' — so without this the pad kept driving the hero: A/Cross is not
  // even bound in gameplay, so the overlay could not be confirmed by controller at all, and
  // the D-pad only appeared to work because it was emitting WASD movement that the overlay's
  // handler happens to also accept. Measured: 4 consecutive A presses swallowed, twice.
  // Keyboard and mouse are untouched; this only restores the menu mapping while a menu is up.
  // _stageCompleteBanner is listed EXPLICITLY (2026-08-10) even though the banner also sets
  // `paused`. Measured: with the banner up and `paused` false — the state the Phase 15 watchdog
  // and the 4.2 s setTimeout both pass through — the pad drove the hero and burned the ultimate,
  // Pulse Shield, EMP, SPECIAL and the Dojang flag under a full-screen "STAGE n COMPLETE". Every
  // other entry in this list is a panel that owns the screen; the banner is one too, and it should
  // not be relying on a second flag staying in sync to say so. Nothing else changes: during the
  // banner the run is paused anyway, so no reachable input was taken away.
  //
  // Deliberately NOT here: _vaultPending. That flag means "a vault window is open but a boss rush /
  // arena / Titan owns the screen" — it is true during LIVE combat, and gating on it would freeze
  // the player's controller in the middle of a boss fight.
  const inGameplay = game.gameState === 'playing' && !game.paused && !game.gameOver &&
                     !game.victory && !game.upgradeUI && !game.mutationUI &&
                     !game._postArenaChoice && !game._clsVisible && !game._stageCompleteBanner && !game.fateEngine?.overlayOpen;
  const cardUI = game.upgradeUI || game.mutationUI;

  if (inGameplay) {
    padSetHeld('w', up); padSetHeld('s', down); padSetHeld('a', left); padSetHeld('d', right);
    padSetHeld('shift', s.btn.rt.held || s.btn.lt.held || s.btn.b.held);   // RT/R2 / LT/L2 / B/Circle = dash
    if (s.btn.rt.pressed || s.btn.lt.pressed || s.btn.b.pressed) pad.rumble(70, 0.5, 0.3);   // dash kick
    if (s.btn.lb.pressed)    { padTap('q'); pad.rumble(90, 0.4, 0.5); }   // LB / L1 → Pulse Shield
    if (s.btn.rb.pressed)    { padTap('e'); pad.rumble(90, 0.4, 0.5); }   // RB / R1 → EMP
    if (s.btn.y.pressed)     { padTap(' '); pad.rumble(200, 0.85, 0.6); } // Y / Triangle → Ultimate (big rumble)
    // X/Square and A/Cross were the only face buttons with NO gameplay binding, which is why
    // they are the ones taken here — nothing is remapped and dash (RT/LT/B) and the ultimate (Y)
    // are untouched. Both go through padTap, so they land on the same keyboard handlers above and
    // there is exactly one implementation of each ability.
    if (s.btn.x.pressed)     { padTap('c'); pad.rumble(120, 0.6, 0.5); }  // X / Square → SPECIAL
    if (s.btn.a.pressed)     { padTap('v'); pad.rumble(120, 0.6, 0.5); }  // A / Cross → Spirit Dojang Flag
    if (s.btn.start.pressed) padTap('Escape');   // Start/Options → pause (B/Circle is now gameplay dash)
    // Right stick → manual aim direction (overrides auto-aim while active)
    if (s.axes.rx !== 0 || s.axes.ry !== 0) {
      game.gamepadAimDir = { x: s.axes.rx, y: s.axes.ry };
    } else {
      game.gamepadAimDir = null;
    }
  } else {
    padClearHeld();                              // no held movement outside gameplay
    if (eUp)    padTap('ArrowUp');
    if (eDown)  padTap('ArrowDown');
    if (eLeft)  padTap('ArrowLeft');
    if (eRight) padTap('ArrowRight');
    if (cardUI) {                                // forced/level-up card screens
      // A/Cross confirms the cursor-highlighted card (cursor starts at 0 = card 1, same as before).
      // X/Square and Y/Triangle remain direct shortcuts for cards 2 and 3.
      // Left/Right (D-pad + analog) move the cursor via the ArrowLeft/ArrowRight events already
      // dispatched above; the keydown handler updates selectedIndex and the draw method highlights it.
      //
      // ── INPUT BLEED GUARD (2026-08-06, Maria) ───────────────────────────────────
      // Y/Triangle is the ULTIMATE in gameplay and a direct shortcut for card 3 here. The panel
      // opens between two polls, so a Triangle the player pressed to fire the ultimate landed on
      // the card screen instead and instantly picked card 3 — from the player's seat the cards
      // "closed" and the upgrade was gone. B/Circle is the same bleed one button over: it is dash
      // in gameplay and REROLL here, so a dash mashed at level-up silently burned the reroll.
      //
      // The guard is deliberately about the PRESS, not the button: a face button may only act on
      // the panel once every face button has been RELEASED after the panel appeared, and after a
      // short settle window that swallows a spam re-press across the same transition. Nothing is
      // remapped and no shortcut is removed — a real, fresh press still does exactly what it did.
      if (padCardPanel !== cardUI) {
        padCardPanel   = cardUI;
        padCardArmed   = false;
        padCardOpenedAt = performance.now();
      }
      const faceIdle = !s.btn.a.held && !s.btn.b.held && !s.btn.x.held && !s.btn.y.held;
      if (!padCardArmed && faceIdle && (performance.now() - padCardOpenedAt) >= CARD_GUARD_MS) {
        padCardArmed = true;
      }
      if (padCardArmed) {
        if (s.btn.a.pressed) padTap('Enter');    // confirm cursor
        if (s.btn.x.pressed) padTap('2');
        if (s.btn.b.pressed) padTap('r');
      }
      // Y/TRIANGLE SELECTS NOTHING HERE — deliberately, and this is a real trade, not an
      // oversight. The arm guard above stops the press that COINCIDED with the panel, but
      // Triangle is the ultimate: a player mashing it through a level-up releases and re-presses,
      // and a later fresh press was still landing on card 3. Measured, spamming through the
      // transition: the panel closed and card 3 was taken. Maria's requirement is that spamming
      // Triangle leaves the panel OPEN and loses nothing, and the only way to mean that is for
      // this button to have no card action at all.
      // What this costs: the Triangle -> card 3 shortcut is gone. A/Cross plus Left/Right still
      // reaches every card, and X/Square still takes card 2, so nothing became unreachable.
      // NO BACK/CANCEL, by construction. Start/Options and B/Circle are not mapped to Escape in
      // this branch, and the keydown handler swallows Escape while a panel is up. A card panel
      // can only be left by choosing a card.
    } else {
      padCardPanel = null;
      padCardArmed = false;
      if (s.btn.a.pressed)     padTap('Enter');  // A / Cross → confirm/select
      if (s.btn.b.pressed)     padTap('Escape'); // B / Circle → back
      if (s.btn.start.pressed) padTap('Escape'); // Start/Options → back/menu
    }
  }
}

// ─── STUCK-KEY GUARD: focus loss / tab hidden (2026-07-20) ──────────────────
// `keyup` only fires while the window has focus. Alt-Tab, clicking another window, the
// Windows/Command key, a notification stealing focus, or the tab being backgrounded all
// swallow the keyup — so a held W/A/S/D stayed in `keys` FOREVER and the hero kept walking
// by himself on return, with SHIFT stuck meaning a permanent dash attempt and a held mouse
// button meaning permanent auto-fire. Releasing everything on blur/hide is the standard fix
// and is safe: a key that is still physically down re-fires keydown on the next repeat.
// padHeld is cleared through padClearHeld() so the controller bridge does not desync — it
// only re-adds a key it believes it has not already injected.
function _releaseAllHeldInput() {
  keys.clear();
  mouseDown = false;
  padClearHeld();
  prevDir.up = prevDir.down = prevDir.left = prevDir.right = false;
  game.player?.cancelMovement?.();
}
game._releaseHeldInput = _releaseAllHeldInput;

// MODAL QUIESCE — deliberately NOT the same path as _releaseAllHeldInput (2026-07-26).
// Focus loss means the physical keyboard state becomes UNKNOWABLE, so clearing everything is the
// only safe answer there. A card panel is the opposite situation: the window still has focus, the
// key is still physically down, and the browser will not tell us again until the user releases it.
// Wiping `keys` here is what forced a release/re-press after every level-up. So this clears only
// the transient pointer latch (a card is selected on mousedown; without this the held button would
// carry straight into auto-fire) and leaves the keyboard, gamepad and touch state untouched.
function _quiesceModalInput() {
  mouseDown = false;
}
game._quiesceModalInput = _quiesceModalInput;

// SCREEN-TRANSITION KEY DROP (2026-08-04).
// A screen change runs through a fade, so the screen that ARRIVES is live while the key
// that triggered the change can still be held. Both screens then consume the same press:
// measured, a single ENTER on START GAME advanced twice — through MODE SELECT and on into
// ACT SELECT, skipping the screen entirely — and a single ESC could walk back two levels.
// Only the transient confirm/back keys are dropped; movement and modifiers are untouched,
// so nothing that must survive a transition is affected.
function _dropTransitionKeys() {
  for (const k of ['enter', ' ', 'escape', 'backspace']) { keys.delete(k); padHeld.delete(k); }
}
game._dropTransitionKeys = _dropTransitionKeys;
window.addEventListener('blur', _releaseAllHeldInput);
window.addEventListener('pagehide', _releaseAllHeldInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) _releaseAllHeldInput(); });

// EDDIE SEQUENTIAL PLAYLIST — rAF stops while the tab is hidden, so the per-frame
// _syncEddiePlaylistPause() cannot run. Pause/resume the playlist explicitly on focus
// loss/regain. Never restarts or advances it — the track and index are preserved.
window.addEventListener('blur',     () => game.audio?.pauseEddieUltimateTrack?.());
window.addEventListener('pagehide', () => game.audio?.pauseEddieUltimateTrack?.());
window.addEventListener('focus',    () => game._syncEddiePlaylistPause?.());
document.addEventListener('visibilitychange', () => { game._syncEddiePlaylistPause?.(); });

// ─── Mobile touch controls ──────────────────────────────────────────────────
// Touch-device-gated (no-op on desktop). Injects into the SAME `keys` Set + synthetic
// KeyboardEvents as the gamepad bridge; canvas taps update mousePos then drive the
// existing mousedown hit-testing. setAim mirrors the mousemove scaling.
initTouchControls({
  canvas,
  keys,
  game,
  setAim: (x, y) => { mousePos = { x, y }; game.setMousePos(mousePos); },
  onQ:   () => game.activatePulseShield(),
  onE:   () => game.activateEMPCloud(),
  onUlt: () => { game.activateThunderSolo(); game.activateOverheatedChains(); game.activateCyberBikeRush(); game.activateSkyfallLances(); game.activateChromePhantomProtocol(); game.activateDigitalSingularity(); game.activateEuclidPlague(); game.activateProtocol0Cataclysm(); game.activateRedThunderCurtain(); game.activateDimiAngelUltimate(); },
});

// ─── Game loop ────────────────────────────────────────────────────────────────
let lastTime = 0;

// Persist loop errors so a black screen can be diagnosed AFTER the fact. The console line
// is easy to miss (it fires once and the tab is usually mid-run), so the first error and
// each NEW message are written to localStorage['phenix_lasterror'] with the run time and
// mode. Throttled to message changes — never writes every frame.
function _logLoopError(err, phase) {
  const msg = String((err && err.message) || err);
  _logLoopError.count = (_logLoopError.count || 0) + 1;
  if (!_logLoopError.logged) { console.error('[game loop]', phase, err); _logLoopError.logged = true; }
  if (_logLoopError.lastMsg === msg) return;
  _logLoopError.lastMsg = msg;
  try {
    const rec = {
      when: new Date().toISOString(), phase, msg,
      stack: String((err && err.stack) || '').split('\n').slice(0, 8).join('\n'),
      tAlive: +((game && game.timeAlive) || 0).toFixed(1),
      mode: (game && game._chaosMode) ? 'chaos' : ((game && game.gameState) || '?'),
      count: _logLoopError.count,
    };
    const prev = JSON.parse(localStorage.getItem('phenix_lasterror') || 'null');
    localStorage.setItem('phenix_lasterror', JSON.stringify({ first: (prev && prev.first) || rec, last: rec }));
  } catch (_) {}
}

// ── CANVAS CONTEXT LOSS DETECTOR (2026-07-18) ────────────────────────────────────────
// A 2D canvas context CAN be lost under GPU / memory pressure — precisely the conditions
// of a long, dense run (hundreds of enemies, heavy additive VFX). Once lost, every draw
// call silently no-ops: the result is a BLACK SCREEN with NO JavaScript error anywhere,
// which is exactly the reported 9-12 min symptom that left the console clean.
// preventDefault() is REQUIRED, otherwise the browser never fires 'contextrestored'.
canvas.addEventListener('contextlost', (e) => {
  e.preventDefault();
  console.error('[canvas] CONTEXT LOST — the screen will stay black until it is restored');
  try {
    const prev = JSON.parse(localStorage.getItem('phenix_lasterror') || 'null');
    const rec = {
      when: new Date().toISOString(), phase: 'canvas-contextlost',
      msg: '2D canvas context lost (GPU/memory pressure) — all draws silently no-op',
      stack: '', tAlive: +((game && game.timeAlive) || 0).toFixed(1),
      mode: (game && game._chaosMode) ? 'chaos' : ((game && game.gameState) || '?'),
      enemies: (game && game.enemies && game.enemies.length) || 0,
    };
    localStorage.setItem('phenix_lasterror', JSON.stringify({ first: (prev && prev.first) || rec, last: rec }));
  } catch (_) {}
});
canvas.addEventListener('contextrestored', () => {
  console.warn('[canvas] context restored — resuming');
  try { resizeCanvas(); } catch (_) {}
});

function loop(timestamp) {
  window.__phenixQA?._recordFrame?.(timestamp);
  const dt = Math.min((timestamp - lastTime) / 1000, 0.05);  // cap at 50ms
  lastTime = timestamp;

  // Crash-resilient: a single transient error in update/draw must NOT stop the rAF loop
  // (that was a hard-freeze with the timer stuck). We always reschedule, keep the canvas
  // save-stack balanced via finally, and log the first error so the cause stays visible.
  const _fStart = performance.now();
  try {
    // ── FRAME-STATE HARD RESET (2026-07-12): the giant-tile / zoom-corruption class of
    // bugs came from leaked ctx.save() levels accumulating across frames (the finally
    // below can only pop ONE level). ctx.reset() wipes transforms, clips, alpha, blend
    // and the whole save stack every frame — no leak can ever survive into the next
    // frame again, in ANY mode. (Fallback covers older browsers; identity transform is
    // the game's true baseline — no DPR scaling is used.)
    if (ctx.reset) ctx.reset();
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0; }
    applyGamepad();   // inject controller input into keys/handlers before the update reads them
    game.setMousePos(mousePos);
    // BLACK-SCREEN GUARD (2026-07-18): update and draw are caught SEPARATELY on purpose.
    // ctx.reset() above wipes the canvas at the top of every frame, so if update() throws
    // the old code skipped draw() entirely and the canvas stayed blank — a persistent
    // throw from ~10:00 (Endless/Chaos) therefore showed as a permanent BLACK SCREEN while
    // the loop kept spinning. Now a failing update can never stop the frame from painting.
    try { game.update(dt, { keys, mousePos, mouseDown }); }
    catch (err) { _logLoopError(err, 'update'); }
    applyContextualCursor();

    // Apply screen shake offset
    const allowShake = game.gameState === 'playing' && !game.paused && !game.upgradeUI && !game.mutationUI && !game.fateEngine?.overlayOpen;
    const [ox, oy] = allowShake ? game.screenShake.getOffset() : [0, 0];
    ctx.save();
    try { ctx.translate(ox, oy); game.draw(ctx); }
    finally { ctx.restore(); }
  } catch (err) {
    _logLoopError(err, 'draw');
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
// ═══════════════════════════════════════════════════════════════════════════════
// QA RUNTIME BRIDGE — browser verification only. ABSENT from every normal boot.
// ═══════════════════════════════════════════════════════════════════════════════
// Time-gated states (Locked Vault at 5:00, Null Breach at 5:00, Boss Rush at 2:00 of Chaos,
// Titan at 0:40) cannot be reached in a browser verification pass: the page runs in real time
// and `game` is a module-scoped const, so there is no way to advance the clock or force an
// event from outside. This bridge exists solely so those states can be driven through the REAL
// production paths and photographed.
//
// SAFETY CONTRACT:
//  · Requires BOTH ?qa=1 AND an explicit sessionStorage opt-in. Either alone does nothing.
//  · Nothing is defined on window unless both are present — a normal boot cannot see it.
//  · Reads return SNAPSHOTS (numbers / plain objects), never live Game/Player/array refs.
//  · Enabling QA swaps MetaProgress._save for a no-op and snapshots the balances, so a QA
//    session cannot write credits, cores, Eden Memory, Protocol Fragments, unlocks or
//    best-run records into localStorage. disable() restores the real save.
//  · The driver calls the real Game.update with a fixed dt, is hard-bounded on iterations,
//    yields between batches so the real loop keeps drawing, and returns an error instead of
//    spinning forever when a predicate never becomes true.
/* PHENIX-QA-BRIDGE-BEGIN
   Do not move, rename or duplicate this marker, and do not repeat its text anywhere else in
   this file. electron/prepare-game.js cuts everything between this marker and its closing twin
   out of the PACKAGED copy of main.js, so a release build carries no QA bridge at all. The
   source file is never modified, so browser and local development keep the bridge as before.
   The packager aborts the build if either marker is missing or appears more than once, and if
   the bridge definition survives the cut. The optional-chained `window.__phenixQA?.` call in
   the frame loop stays on purpose: with the bridge gone it is a no-op. */
(function installQaBridge() {
  const params = new URLSearchParams(location.search);
  let optIn = false;
  try { optIn = sessionStorage.getItem('phenix_qa_optin') === '1'; } catch (_) {}
  if (params.get('qa') !== '1' || !optIn) return;   // no flag or no opt-in -> no bridge at all

  let savedRealSave = null, savedBalances = null, savedAchUnlock = null;
  let lastFrameAt = null;
  const frameSamples = [];
  const meta = () => game.meta;
  const isolateSave = () => {
    const m = meta();
    if (!m || savedRealSave) return;
    savedRealSave = m._save;
    savedBalances = { credits: m.credits, protocolFragments: m.protocolFragments,
                      edenMemory: m.edenMemory, coresSecured: m.coresSecured };
    m._save = () => {};                              // QA can never touch localStorage
    // Also isolate the platform achievement journal — earning e.g. "first_endless" while
    // driving real runs would write phenix_platform_achievements_v1 and break the storage gate.
    if (savedAchUnlock == null) { savedAchUnlock = PlatformAchievements.unlock; PlatformAchievements.unlock = () => {}; }
  };
  const restoreSave = () => {
    const m = meta();
    if (!m || !savedRealSave) return;
    m._save = savedRealSave;
    Object.assign(m, savedBalances);
    if (savedAchUnlock != null) { PlatformAchievements.unlock = savedAchUnlock; savedAchUnlock = null; }
    savedRealSave = null; savedBalances = null;
  };
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const len = a => (Array.isArray(a) ? a.length : 0);

  window.__phenixQA = {
    version: '1',
    build: (document.querySelector('script[src*="main.js"]')?.getAttribute('src') || '').split('?v=')[1] || null,

    snapshot() {
      const p = game.player, c = game.camera;
      return {
        mode: game._chaosMode ? 'chaos' : game.endless ? 'endless' : 'act1',
        gameState: game.gameState, paused: !!game.paused, gameOver: !!game.gameOver,
        upgradeOpen: !!game.upgradeUI, mutationOpen: !!game.mutationUI,
        timeAlive: num(game.timeAlive), level: num(p && p.level),
        player: p ? { x: num(p.pos.x), y: num(p.pos.y), hp: num(p.hp), maxHp: num(p.maxHp), mana: num(p.mana) } : null,
        camera: c ? { x: num(c.x), y: num(c.y) } : null,
        enemies: len(game.enemies), projectiles: len(game.projectiles), enemyBullets: len(game.enemyBullets),
        xpShards: len(game.xpShards && game.xpShards.active), healthPickups: len(game.healthPickups),
        manaPickups: len(game.manaPickups), groundCores: len(game.groundCores),
        hazards: {
          bossLavaZones: len(game.bossLavaZones), lightningZones: len(game.lightningZones),
          nullEchoZones: len(game.nullEchoZones), cybermoteMines: len(game.cybermoteMines),
          iceFields: len(game._iceFields), voidRifts: len(game._voidRifts),
          ventBursts: len(game._ventBursts), chaosPylons: len(game._chaosPylons),
        },
        petBolts: len(game._petBolts),
        vault: game.vaultDrop
          ? { active: true, kills: num(game.vaultDrop.kills), needed: num(game.vaultDrop.needed),
              unlocked: !!game.vaultDrop.unlocked, timer: num(game.vaultDrop.timer) }
          : { active: false },
        vaultIdx: num(game._vaultIdx), vaultSchedule: (game._vaultSchedule || []).slice(),
        nullBreach: { active: !!game._nullBreachActive, panel: !!game._postArenaChoice,
                      msgStep: num(game._pacMsgStep), b1: !!game._nullBreach1Done, b2: !!game._nullBreach2Done },
        bossRush: game._bossRush
          ? { active: true, t: num(game._bossRush.t), hazard: (game._bossRush.hazard && game._bossRush.hazard.kind) || null }
          : { active: false, count: num(game._bossRushCount) },
        titan: game._activeTitan ? { type: game._activeTitan.enemyType, hp: num(game._activeTitan.hp) } : null,
        matrixRoles: (game.matrices || []).map(m => (m.chaosRole == null ? 'undefined' : m.chaosRole)),
        pets: len(game._activePets),
        rewardOrbs: len(game.nexusManager && game.nexusManager.rewardOrbs),
        hazardPhase: (function () {
          let tel = 0, act = 0;
          const scan = (arr) => { if (Array.isArray(arr)) for (const z of arr) {
            if (z && typeof z.t === 'number' && typeof z.warn === 'number') { if (z.t < z.warn) tel++; else act++; } } };
          scan(game.bossLavaZones); scan(game.lightningZones);
          return { telegraphing: tel, active: act };
        })(),
        petBoltStats: (function () {
          const bolts = game._petBolts, enemies = game.enemies, count = len(bolts);
          if (!count) return { count: 0, moving: 0, nearestEnemyDist: null };
          let moving = 0, nearest = null;
          const nb = Math.min(count, 64), ne = Array.isArray(enemies) ? Math.min(enemies.length, 96) : 0;
          for (let i = 0; i < nb; i++) {
            const b = bolts[i]; if (!b) continue;
            if (Math.abs(b.vx || 0) + Math.abs(b.vy || 0) > 1) moving++;
            for (let jx = 0; jx < ne; jx++) {
              const e = enemies[jx]; if (!e || !e.pos) continue;
              const d = Math.hypot(b.x - e.pos.x, b.y - e.pos.y);
              if (nearest == null || d < nearest) nearest = d;
            }
          }
          return { count: count, moving: moving, nearestEnemyDist: (nearest == null ? null : +nearest.toFixed(1)) };
        })(),
        lastError: (function () { try { return localStorage.getItem('phenix_lasterror'); } catch (_) { return null; } })(),
      };
    },

    startRun(characterId) {
      isolateSave();
      if (characterId) game.selectedCharacter = characterId;
      game.gameState = 'playing'; game.reset(); game._enterEndless();
      return this.snapshot();
    },
    startChaos(characterId) {
      isolateSave();
      if (characterId) game.selectedCharacter = characterId;
      game.gameState = 'playing'; game.reset(); game._beginChaosRun();   // real Chaos entry
      return this.snapshot();
    },
    setNoPets() { game._activePets = []; return len(game._activePets) === 0; },

    // ── MULTI-DECK QA SURFACE (BATCH 1) ────────────────────────────────────────────────────
    // Read-only. Everything here is a number or a plain object, never a live reference.
    deckInfo() {
      const mm = game.mapManager;
      const mode = game._chaosMode ? 'chaos' : 'endless';
      const gate = (t) => { const w = game._deckGateWorld ? game._deckGateWorld(t) : null;
                            return w ? { x: num(w.x), y: num(w.y), dist: num(w.d) } : null; };
      const deck = game._deck || 'main';
      const anchor = (deck !== 'main' && mm && mm.deckAnchorWorld) ? mm.deckAnchorWorld(mode, deck) : null;
      const b = (deck !== 'main' && mm && mm.deckBounds) ? mm.deckBounds(mode, deck) : null;
      return {
        deck, mode,
        gateUpper: deck === 'main' ? gate('upper') : null,
        gateLower: deck === 'main' ? gate('lower') : null,
        returnAnchor: anchor ? { x: num(anchor.x), y: num(anchor.y) } : null,
        bounds: b ? { x0: num(b.x0), x1: num(b.x1), y0: num(b.y0), y1: num(b.y1) } : null,
        cooldown: num(game._deckCd), gateArmed: !!game._deckGateArmed,
        lockT: num(game._deckLockT), blockedBy: game._deckTransitionBlocked ? game._deckTransitionBlocked() : null,
        parked: Object.keys(game._deckPark || {}),
      };
    },

    // ── QA-ONLY DETERMINISTIC NAVIGATION ───────────────────────────────────────────────────
    // Drives the REAL production update with a REAL input object - the same {keys, mousePos,
    // mouseDown} shape the browser loop builds - so movement and collision run through
    // resolveWalkableMove exactly as they do in play. It NEVER writes player.pos, never teleports
    // through anything, and never calls _enterDeck: a deck change can only happen because the
    // player physically walked into a gate and the production validation accepted it.
    //
    // It exists because a held-key driver cannot tell a DRIVER stall from a COLLISION stall. This
    // one measures per-frame displacement, re-aims around props when progress stops, releases every
    // key before changing direction, and reports the active input and the number of legal escape
    // directions at the moment it gives up - so the two failure modes are distinguishable.
    navigate(tx, ty, maxFrames = 2400, tol = 44) {
      isolateSave();
      const keys = new Set();
      const input = { keys, mousePos: { x: 0, y: 0 }, mouseDown: false };
      const p0deck = game._deck || 'main';
      let best = Infinity, stall = 0, side = 0, frames = 0, moved = 0, movedFrames = 0;
      for (; frames < maxFrames; frames++) {
        const p = game.player; if (!p || !p.pos) break;
        if (game.upgradeUI) { try { game.selectUpgrade(0); } catch (_) { game.upgradeUI = null; } }
        if (game.mutationUI) { try { game.selectMutation(0); } catch (_) { game.mutationUI = null; } }
        // A post-arena choice panel pauses the whole simulation. Without answering it the driver
        // sees a player that cannot move with every direction legal - which reads as a collision
        // bug and is not one.
        if (game._postArenaChoice) { try { game._selectPostArenaChoice(0); } catch (_) { game._postArenaChoice = null; } }
        if (game.paused) game.paused = false;
        if ((game._deck || 'main') !== p0deck) break;          // the gate fired — done
        const dx = tx - p.pos.x, dy = ty - p.pos.y, d = Math.hypot(dx, dy);
        if (d <= tol) break;
        if (d < best - 4) { best = d; stall = 0; } else stall++;
        if (stall > 36) { side = (side + 1) % 5; stall = 0; }   // 0.6s of no progress -> go around
        keys.clear();                                           // release EVERY key before re-aiming
        if (side === 0) {
          if (dx > 14) keys.add('d'); else if (dx < -14) keys.add('a');
          if (dy > 14) keys.add('s'); else if (dy < -14) keys.add('w');
        } else if (side === 1) { keys.add('w'); keys.add(dx > 0 ? 'd' : 'a'); }
        else if (side === 2)   { keys.add('s'); keys.add(dx > 0 ? 'd' : 'a'); }
        else if (side === 3)   { keys.add('w'); }
        else                   { keys.add('s'); }
        const bx = p.pos.x, by = p.pos.y;
        try { game.update(1 / 60, input); } catch (_) { break; }
        if (game.gameOver) { game.gameOver = false; p.hp = p.maxHp; }   // survival is not the subject
        const step = Math.hypot(p.pos.x - bx, p.pos.y - by);
        moved += step; if (step > 0.25) movedFrames++;
      }
      const p = game.player;
      const mode = game._chaosMode ? 'chaos' : 'endless';
      const wm = game._walkMode ? game._walkMode() : null;
      const mm = game.mapManager;
      let legal = 0;
      if (p && wm && mm && mm.isWalkableFootprint) {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          if (mm.isWalkableFootprint(p.pos.x + Math.cos(a) * 6, p.pos.y + Math.sin(a) * 6, 16, wm)) legal++;
        }
      }
      const out = {
        frames, deckBefore: p0deck, deck: game._deck || 'main', deckChanged: (game._deck || 'main') !== p0deck,
        pos: p ? { x: num(p.pos.x), y: num(p.pos.y) } : null,
        target: { x: num(tx), y: num(ty) },
        distance: p ? num(Math.hypot(tx - p.pos.x, ty - p.pos.y)) : null,
        totalDisplacement: num(Math.round(moved)), framesThatMoved: movedFrames,
        activeKeysAtStop: [...keys],
        legalEscapeDirections: legal,          // 0 => COLLISION stall. >0 with no movement => DRIVER stall.
        stallKind: movedFrames === 0 ? (legal === 0 ? 'collision' : 'driver') : null,
        mode, walkMode: wm,
      };
      keys.clear();
      return out;
    },

    // Arms the next Boss Rush to fire immediately, through the PRODUCTION scheduler - the rush
    // itself, the deck transfer, the arena placement and the exit lock are all real.
    armBossRush() {
      isolateSave();
      game._bossRushCount = 0;
      game._bossRushSchedule = [0, 999999];
      game._chaosStartTime = 0;
      game._nullBreachActive = false;
      return { armed: true, deck: game._deck || 'main' };
    },

    // Advance the real simulation by N frames without any input, auto-answering panels.
    run(frames = 60) {
      isolateSave();
      const input = { keys: new Set(), mousePos: { x: 0, y: 0 }, mouseDown: false };
      for (let i = 0; i < frames; i++) {
        if (game.upgradeUI) { try { game.selectUpgrade(0); } catch (_) { game.upgradeUI = null; } }
        if (game.mutationUI) { try { game.selectMutation(0); } catch (_) { game.mutationUI = null; } }
        // A post-arena choice panel pauses the whole simulation. Without answering it the driver
        // sees a player that cannot move with every direction legal - which reads as a collision
        // bug and is not one.
        if (game._postArenaChoice) { try { game._selectPostArenaChoice(0); } catch (_) { game._postArenaChoice = null; } }
        if (game.paused) game.paused = false;
        if (game.player && game.gameOver) { game.gameOver = false; game.player.hp = game.player.maxHp; }
        try { game.update(1 / 60, input); } catch (_) { break; }
      }
      return this.snapshot();
    },

    bossRushInfo() {
      const br = game._bossRush;
      const bosses = (game.enemies || []).filter(e => e && (e.isMegaBoss || (e.isBoss && e.isBoss()))).length;
      return {
        active: !!br,
        t: br ? num(br.t) : null, dur: br ? num(br.dur) : null,
        remaining: br ? num(Math.max(0, br.dur - br.t)) : null,
        cx: br ? num(br.cx) : null, cy: br ? num(br.cy) : null, r: br ? num(br.r) : null,
        deck: game._deck || 'main', lockT: num(game._deckLockT),
        exitBlockedBy: game._deckTransitionBlocked ? game._deckTransitionBlocked() : null,
        enemies: len(game.enemies), bosses,
        majorEventBlocked: game._majorEventBlocked ? !!game._majorEventBlocked() : null,
        externalEvents: {
          acidRain: !!game.acidRain, airstrikes: len(game.airstrikeShips),
          gunships: len(game.gunshipZones), vault: !!game.vaultDrop,
          nullBreach: !!game._nullBreachActive, titan: !!game._activeTitan,
        },
        credits: num(game.meta && game.meta.credits),
      };
    },
    pause(v) { game.paused = !!v; return !!game.paused; },
    resetRun() { isolateSave(); game.reset(); return this.snapshot(); },
    showUpgrade() {
      isolateSave();
      if (!game.player || game.gameState !== 'playing') return { error: 'run not active' };
      game.player.level = Math.max(game.player.level || 1, game._nextCardLevel || 1);
      game.player.pendingLevelupCount = Math.max(1, game.player.pendingLevelupCount || 0);
      try { game.update(0, { keys: new Set(), mousePos: { x: 0, y: 0 }, mouseDown: false }); }
      catch (e) { return { error: String(e.message) }; }
      return {
        state: this.snapshot(),
        cards: (game.upgradeUI?.cardRects || []).map(r => ({ x: r.x, y: r.y, w: r.w, h: r.h })),
      };
    },
    selectUpgrade(index = 0) {
      isolateSave();
      try { game.selectUpgrade(index); } catch (e) { return { error: String(e.message) }; }
      return this.snapshot();
    },
    _recordFrame(timestamp) {
      if (lastFrameAt != null) {
        const elapsed = timestamp - lastFrameAt;
        if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 5000) {
          frameSamples.push(elapsed);
          if (frameSamples.length > 900) frameSamples.shift();
        }
      }
      lastFrameAt = timestamp;
    },
    frameStats(reset = false) {
      const sorted = frameSamples.slice().sort((a, b) => a - b);
      const pct = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : null;
      const result = {
        count: sorted.length, p50: pct(0.50), p95: pct(0.95), p99: pct(0.99),
        max: sorted.length ? sorted[sorted.length - 1] : null,
        over50: sorted.filter(ms => ms > 50).length,
        over250: sorted.filter(ms => ms > 250).length,
      };
      if (reset) { frameSamples.length = 0; lastFrameAt = null; }
      return result;
    },

    async advance(seconds, predicate) {
      isolateSave();
      const dt = 1 / 60, maxIter = Math.min(Math.ceil((seconds || 1) / dt), 60 * 60 * 90);
      const input = { keys: new Set(), mousePos: { x: 0, y: 0 }, mouseDown: false };
      let i = 0, hit = false;
      const test = predicate ? new Function('g', 'return (' + predicate + ');') : null;
      while (i < maxIter) {
        for (let b = 0; b < 600 && i < maxIter; b++, i++) {
          if (game.upgradeUI) { try { game.selectUpgrade(0); } catch (_) { game.upgradeUI = null; } }
          if (game.mutationUI) { try { game.selectMutation(0); } catch (_) { game.mutationUI = null; } }
          if (game.player) { game.player.hp = game.player.maxHp; game.gameOver = false; }
          try { game.update(dt, input); } catch (_) {}
          if (test) { try { if (test(game)) { hit = true; break; } } catch (_) {} }
        }
        if (hit) break;
        await new Promise(r => setTimeout(r, 0));    // let the real loop draw a frame
      }
      return { reached: !!hit || !predicate, iterations: i, simSeconds: +(i * dt).toFixed(1),
               error: (predicate && !hit) ? 'predicate never became true within bounds' : null,
               state: this.snapshot() };
    },

    forceVault() { isolateSave(); try { game._spawnVaultAt(game.player.pos.clone()); } catch (e) { return { error: String(e.message) }; } return this.snapshot().vault; },
    completeArena() { isolateSave(); try { game._completeNullBreachArena(); } catch (e) { return { error: String(e.message) }; } return this.snapshot().nullBreach; },
    addLateMatrix() {
      isolateSave();
      const m = game.matrices && game.matrices[0];
      if (!m) return { error: 'no matrices' };
      game.matrices.push({ pos: m.pos.clone ? m.pos.clone() : { x: m.pos.x + 400, y: m.pos.y }, stored: 6, capacity: 6 });
      try { game._updateNexusDefence(1 / 60); } catch (_) {}
      return this.snapshot().matrixRoles;
    },
    /**
     * Reliable localStorage snapshot. Use THIS, never Object.entries(localStorage).
     * A save-isolation "leak" was reported against this bridge and turned out to be a
     * measurement error: Object.entries() on a Storage object is not a dependable
     * enumeration, and the baseline had been taken before boot finished writing the default
     * save, so boot-time writes were attributed to the QA session. Instrumenting
     * Storage.prototype during a full session (startChaos + advance(240s) + forceVault +
     * completeArena) recorded ZERO setItem/removeItem/clear calls and a byte-identical
     * 335-byte store. Snapshot with length + key(i), and only after boot has settled.
     */
    storageSnapshot() {
      const o = {};
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          o[k] = localStorage.getItem(k);
        }
      } catch (_) { /* blocked store — an empty snapshot, not a thrown QA hook */ }
      const json = JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]]));
      return { keys: Object.keys(o).sort(), bytes: json.length, hash: json };
    },
    // ── Batch 2 additions (QA-only). Each goes through isolateSave() and calls a REAL
    //    production path; none exposes a live Game/array reference or writes progression. ──
    // Single-frame stepper — the reusable driver in tools/qa/browser/batch2-proof-runner.js
    // advances the sim one frame at a time through THIS, never touching Game directly.
    step(dt) {
      isolateSave();
      const input = { keys: new Set(), mousePos: { x: 0, y: 0 }, mouseDown: false };
      if (game.upgradeUI) { try { game.selectUpgrade(0); } catch (_) { game.upgradeUI = null; } }
      if (game.mutationUI) { try { game.selectMutation(0); } catch (_) { game.mutationUI = null; } }
      if (game.player) { game.player.hp = game.player.maxHp; game.gameOver = false; }
      try { game.update(dt || (1 / 60), input); } catch (_) {}
      return this.snapshot();
    },
    showMenu() { isolateSave(); try { game.goToMainMenu(); this._settleFade(); } catch (_) {} return this.snapshot(); },
    showCharacterSelect() { isolateSave(); try { game.goToCharacterSelect(); this._settleFade(); } catch (_) {} return this.snapshot(); },
    // Commit any queued screen-transition callback immediately and clear the fade, so a menu /
    // character-select transition never leaks into a following run and freezes its simulation.
    _settleFade() { try { const cb = game._fadeCb; game._fadeCb = null; game._fadeDir = 0; game._fadeAlpha = 0; if (cb) cb(); } catch (_) {} },
    // Force the REAL production draw so a capture is valid even when the QA tab is backgrounded
    // (Chrome pauses the game's own rAF draw loop when the tab is hidden; canvas readback still
    // works). This is the exact loop draw path — reset, shake translate, game.draw(ctx).
    draw() {
      try {
        if (ctx.reset) ctx.reset();
        else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0; }
        const allowShake = game.gameState === 'playing' && !game.paused && !game.upgradeUI && !game.mutationUI && !game.fateEngine?.overlayOpen;
        const off = allowShake && game.screenShake?.getOffset ? game.screenShake.getOffset() : [0, 0];
        ctx.save();
        try { ctx.translate(off[0], off[1]); game.draw(ctx); } finally { ctx.restore(); }
      } catch (_) {}
      return true;
    },
    enterArena() { isolateSave(); try { game._enterNullBreachArena(); } catch (e) { return { error: String(e.message) }; } return this.snapshot().nullBreach; },
    unlockVault() {
      isolateSave();
      try {
        if (!game.vaultDrop) game._spawnVaultAt(game.player.pos.clone());
        const need = (game.vaultDrop && game.vaultDrop.needed) || 30;
        for (let i = 0; i < need; i++) game._onVaultKill(game.vaultDrop.pos);   // REAL per-kill unlock path
      } catch (e) { return { error: String(e.message) }; }
      return this.snapshot().vault;
    },
    // ── QA-ONLY FORCED WEAPON RENDER PROOF (evolution/BE archetypes) ──────────────
    //   Evolution-only archetypes are blocked from natural view by the P1 reachability defect
    //   (no weapon reaches L5 in natural play, so no evolution ever fires). This gated proof path
    //   injects a catalog weapon at a chosen level into the REAL acquired-weapon fire path
    //   (_tickAcquiredWeapons/_autoFireWeapon) so its VFX renders on the production canvas. It goes
    //   through isolateSave() (never touches localStorage / progression), is bounded, is fully
    //   removed by clearWeaponProofState(), and NEVER returns Game/Player/weapon/arrays — only
    //   frozen immutable snapshots + numeric counters. Reachable ONLY after both gates above.
    equipWeaponForProof(weaponId, level) {
      isolateSave();
      const g = game, L = Math.max(1, Math.min(5, (level | 0) || 1)), wid = String(weaponId);
      try {
        if (g._weaponLevels && g._weaponLevels.clear) g._weaponLevels.clear();
        if (g.buildEngine) { if (g.buildEngine.weapons && g.buildEngine.weapons.clear) g.buildEngine.weapons.clear();
                             if (g.buildEngine.passives && g.buildEngine.passives.clear) g.buildEngine.passives.clear(); }
        if (g._evolvedWeapons && g._evolvedWeapons.clear) g._evolvedWeapons.clear();
        if (g._consumedWeapons && g._consumedWeapons.clear) g._consumedWeapons.clear();
        if (g._acquiredWeaponTimers && g._acquiredWeaponTimers.clear) g._acquiredWeaponTimers.clear();
      } catch (_) {}
      // Neutralize character natives: getWeaponForCharacter()->null so the injected weapon still
      // auto-fires, while every per-character native system's `selectedCharacter !== 'X'` guard fails.
      if (this._proofPrevChar == null) this._proofPrevChar = g.selectedCharacter;
      g.selectedCharacter = '__qa_weapon_proof__';
      if (g.player) g.player.selectedCharacter = '__qa_weapon_proof__';
      let ok = false;
      try { g._weaponLevels.set(wid, L); ok = g._weaponLevels.has(wid); } catch (_) {}
      this._proofWeapon = ok ? wid : null; this._proofLevel = ok ? L : 0;
      return Object.freeze({ ok: !!ok, weaponId: wid, level: L });
    },
    // Drive the natural spawner briefly + freeze the field so the proof weapon has stable targets.
    spawnProofTargets(seconds) {
      isolateSave();
      const g = game, frames = Math.max(1, Math.min(600, Math.ceil((seconds || 3) * 60)));
      const input = { keys: new Set(), mousePos: { x: 0, y: 0 }, mouseDown: false };
      for (let i = 0; i < frames; i++) {
        if (g.player) { g.player.hp = g.player.maxHp; g.gameOver = false; }
        try { game.update(1 / 60, input); } catch (_) {}
      }
      if (Array.isArray(g.enemies)) for (const e of g.enemies) { if (e && e.maxHp) e.hp = e.maxHp; }
      return Object.freeze({ targets: len(g.enemies) });
    },
    // Drive the proof weapon's fire for `seconds` (bounded), keeping targets alive so VFX renders.
    fireWeaponProof(seconds) {
      isolateSave();
      const g = game, frames = Math.max(1, Math.min(600, Math.ceil((seconds || 1) * 60)));
      const input = { keys: new Set(), mousePos: { x: 0, y: 0 }, mouseDown: false };
      let vfxPeak = 0;
      for (let i = 0; i < frames; i++) {
        if (g.player) { g.player.hp = g.player.maxHp; g.gameOver = false; }
        if (Array.isArray(g.enemies)) for (const e of g.enemies) { if (e && e.maxHp) e.hp = e.maxHp; }
        try { game.update(1 / 60, input); } catch (_) {}
        const v = len(g._activeWeaponVFX) + len(g._evoFx); if (v > vfxPeak) vfxPeak = v;
      }
      return Object.freeze(Object.assign({}, this.snapshotWeaponProof(), { vfxPeak: num(vfxPeak) }));
    },
    snapshotWeaponProof() {
      const g = game;
      return Object.freeze({
        weapon: this._proofWeapon || null, level: num(this._proofLevel) || 0,
        enemies: len(g.enemies), projectiles: len(g.projectiles), enemyBullets: len(g.enemyBullets),
        weaponVfx: len(g._activeWeaponVFX) + len(g._evoFx),
        floatingTexts: len(g.floatingTexts), dmgNums: len(g.dmgNums),
        playerX: num(g.player && g.player.pos && g.player.pos.x), playerY: num(g.player && g.player.pos && g.player.pos.y),
        cameraX: num(g.camera && g.camera.x), cameraY: num(g.camera && g.camera.y),
        lastError: (function () { try { return localStorage.getItem('phenix_lasterror'); } catch (_) { return null; } })(),
      });
    },
    clearWeaponProofState() {
      const g = game;
      try {
        if (g._weaponLevels && g._weaponLevels.clear) g._weaponLevels.clear();
        if (g._acquiredWeaponTimers && g._acquiredWeaponTimers.clear) g._acquiredWeaponTimers.clear();
        if (Array.isArray(g._activeWeaponVFX)) g._activeWeaponVFX.length = 0;
        if (Array.isArray(g._evoFx)) g._evoFx.length = 0;
        if (Array.isArray(g.projectiles)) g.projectiles.length = 0;
        if (this._proofPrevChar != null) { g.selectedCharacter = this._proofPrevChar; if (g.player) g.player.selectedCharacter = this._proofPrevChar; }
      } catch (_) {}
      this._proofPrevChar = null; this._proofWeapon = null; this._proofLevel = 0;
      restoreSave();
      return Object.freeze({ cleared: true, weaponVfx: len(game._activeWeaponVFX) + len(game._evoFx) });
    },

    // ── QA-ONLY BUILDENGINE-LIVE EVOLUTION PROOF (the SHIPPED evolution layer) ────
    //   Activates a be_ evolution through the REAL BuildEngine production path
    //   (addWeapon→L5, addPassive→L3, _evolutionReady, _evolve) so the live
    //   BuildEngineRuntime update/draw path renders it. It NEVER injects the legacy
    //   _weaponLevels evolution path — in fact it clears the legacy natives so only the
    //   BE evolution fires. localStorage.setItem is stubbed across _evolve (it writes
    //   phenix_be_discovered), so no storage/progression write. Returns ONLY frozen
    //   snapshots (never Game/Player/BE-weapon/arrays), is bounded, and is fully removed
    //   by clearBeEvolutionProof(). Reachable ONLY after both QA gates.
    async activateBeEvolutionForProof(evolutionId) {
      isolateSave();
      const g = game;
      if (!g.buildEngine) return Object.freeze({ ok: false, reason: 'no-buildengine' });
      let be;
      try { be = await import('./game/BuildEngine.js?v=20260908350000'); }
      catch (_) { return Object.freeze({ ok: false, reason: 'import-failed' }); }
      const r = be.EVOLUTION_RECIPES[String(evolutionId)];
      if (!r) return Object.freeze({ ok: false, reason: 'unknown-evolution' });
      const wd = be.WEAPON_DEFS[r.weapon] || {};
      if (this._beProofPrevChar == null) this._beProofPrevChar = g.selectedCharacter;
      if (wd.owner) { g.selectedCharacter = wd.owner; if (g.player) g.player.selectedCharacter = wd.owner; }
      let _set = null;
      try { _set = localStorage.setItem.bind(localStorage); localStorage.setItem = function () {}; } catch (_) {}
      let evolved = false, eligible = false;
      try {
        if (wd.external) { g._weaponLevels.set(r.weapon, 5); }
        else { g.buildEngine.addWeapon(r.weapon); const w = g.buildEngine.weapons.get(r.weapon); if (w) w.level = 5; }
        for (let i = 0; i < (r.passiveLevel || 3); i++) g.buildEngine.addPassive(r.passive);
        const ready = g.buildEngine._evolutionReady();
        eligible = !!(ready && ready.eid === String(evolutionId));
        g.buildEngine._evolve(r.weapon);
        const w = g.buildEngine.weapons.get(r.weapon);
        evolved = !!(w && w.evolved) || !!wd.external;
        if (!wd.external && g._weaponLevels && g._weaponLevels.clear) g._weaponLevels.clear();   // isolate: only the BE evo fires
      } catch (_) {}
      finally { try { if (_set) localStorage.setItem = _set; } catch (_) {} }
      this._beProofEvo = String(evolutionId); this._beProofWeapon = r.weapon;
      return Object.freeze({ ok: !!evolved, evolution: String(evolutionId), weapon: r.weapon, eligible: !!eligible });
    },
    // Equip the evolution's BE BASE weapon at max level (NOT evolved) for the base-vs-evo frame.
    async equipBeBaseForProof(evolutionId) {
      isolateSave();
      const g = game;
      if (!g.buildEngine) return Object.freeze({ ok: false, reason: 'no-buildengine' });
      let be;
      try { be = await import('./game/BuildEngine.js?v=20260908350000'); }
      catch (_) { return Object.freeze({ ok: false, reason: 'import-failed' }); }
      const r = be.EVOLUTION_RECIPES[String(evolutionId)];
      if (!r) return Object.freeze({ ok: false, reason: 'unknown-evolution' });
      const wd = be.WEAPON_DEFS[r.weapon] || {};
      if (this._beProofPrevChar == null) this._beProofPrevChar = g.selectedCharacter;
      if (wd.owner) { g.selectedCharacter = wd.owner; if (g.player) g.player.selectedCharacter = wd.owner; }
      try {
        if (wd.external) { g._weaponLevels.set(r.weapon, 5); }
        else { g.buildEngine.addWeapon(r.weapon); const w = g.buildEngine.weapons.get(r.weapon); if (w) { w.level = 5; w.evolved = false; } if (g._weaponLevels && g._weaponLevels.clear) g._weaponLevels.clear(); }
      } catch (_) {}
      this._beProofEvo = String(evolutionId) + ':base'; this._beProofWeapon = r.weapon;
      return Object.freeze({ ok: true, weapon: r.weapon, level: 5, evolved: false });
    },
    spawnBeEvolutionProofTargets(seconds) {
      isolateSave();
      const g = game, frames = Math.max(1, Math.min(600, Math.ceil((seconds || 3) * 60)));
      const input = { keys: new Set(), mousePos: { x: 0, y: 0 }, mouseDown: false };
      for (let i = 0; i < frames; i++) { if (g.player) { g.player.hp = g.player.maxHp; g.gameOver = false; } try { game.update(1 / 60, input); } catch (_) {} }
      if (Array.isArray(g.enemies)) for (const e of g.enemies) { if (e && e.maxHp) e.hp = e.maxHp; }
      return Object.freeze({ targets: len(g.enemies) });
    },
    advanceBeEvolutionProof(seconds) {
      isolateSave();
      const g = game, frames = Math.max(1, Math.min(600, Math.ceil((seconds || 1) * 60)));
      const input = { keys: new Set(), mousePos: { x: 0, y: 0 }, mouseDown: false };
      let fxPeak = 0;
      for (let i = 0; i < frames; i++) {
        if (g.player) { g.player.hp = g.player.maxHp; g.gameOver = false; }
        if (Array.isArray(g.enemies)) for (const e of g.enemies) { if (e && e.maxHp) e.hp = e.maxHp; }
        try { game.update(1 / 60, input); } catch (_) {}
        const be = g.buildEngine, v = be ? (len(be.shards) + len(be.novas) + len(be.fx) + len(be.patches)) : 0;
        if (v > fxPeak) fxPeak = v;
      }
      return Object.freeze(Object.assign({}, this.snapshotBeEvolutionProof(), { beFxPeak: num(fxPeak) }));
    },
    snapshotBeEvolutionProof() {
      const g = game, be = g.buildEngine;
      const w = be && this._beProofWeapon ? be.weapons.get(this._beProofWeapon) : null;
      return Object.freeze({
        evolution: this._beProofEvo || null, weapon: this._beProofWeapon || null,
        evolvedActive: !!(w && w.evolved), beWeapons: be ? be.weapons.size : 0,
        enemies: len(g.enemies), projectiles: len(g.projectiles),
        beShards: be ? len(be.shards) : 0, beNovas: be ? len(be.novas) : 0, beFx: be ? len(be.fx) : 0,
        weaponVfx: len(g._activeWeaponVFX) + len(g._evoFx),
        floatingTexts: len(g.floatingTexts), dmgNums: len(g.dmgNums),
        legacyEvolved: (g._evolvedWeapons && g._evolvedWeapons.size) || 0,   // must stay 0 (no dual-layer)
        playerX: num(g.player && g.player.pos && g.player.pos.x), playerY: num(g.player && g.player.pos && g.player.pos.y),
        cameraX: num(g.camera && g.camera.x), cameraY: num(g.camera && g.camera.y),
        lastError: (function () { try { return localStorage.getItem('phenix_lasterror'); } catch (_) { return null; } })(),
      });
    },
    clearBeEvolutionProof() {
      const g = game, be = g.buildEngine;
      try {
        if (be) {
          be.weapons && be.weapons.clear && be.weapons.clear(); be.passives && be.passives.clear && be.passives.clear();
          if (Array.isArray(be.shards)) be.shards.length = 0; if (Array.isArray(be.novas)) be.novas.length = 0;
          if (Array.isArray(be.fx)) be.fx.length = 0; if (Array.isArray(be.patches)) be.patches.length = 0;
        }
        if (Array.isArray(g._activeWeaponVFX)) g._activeWeaponVFX.length = 0;
        if (Array.isArray(g._evoFx)) g._evoFx.length = 0;
        if (Array.isArray(g.projectiles)) g.projectiles.length = 0;
        if (g._weaponLevels && g._weaponLevels.clear) g._weaponLevels.clear();
        if (this._beProofPrevChar != null) { g.selectedCharacter = this._beProofPrevChar; if (g.player) g.player.selectedCharacter = this._beProofPrevChar; }
      } catch (_) {}
      this._beProofPrevChar = null; this._beProofEvo = null; this._beProofWeapon = null;
      restoreSave();
      const be2 = game.buildEngine;
      return Object.freeze({ cleared: true, beWeapons: be2 ? be2.weapons.size : 0, beFx: be2 ? (len(be2.shards) + len(be2.novas) + len(be2.fx)) : 0 });
    },

    // ── EDEN PROTOCOLS C2 — test accessors ────────────────────────────────────
    // Read-only state plus the three input routes, so the in-run duel can be driven and
    // inspected by the automated suite. Lives behind the same ?qa=1 + sessionStorage opt-in
    // gate as every other helper here and is deleted by disable() with the rest of the bridge.
    edenDuelInfo() {
      const d = game._edenRunDuel;
      return Object.freeze({
        present: !!d,
        state: d?.state ?? null,
        overlayOpen: !!d?.overlayOpen,
        pending: !!d?.pending,
        offered: !!d?.offered,
        settled: !!d?.settled,
        outcome: d?.outcome ?? null,
        pendingIntel: d?.pendingIntel ?? 0,
        bankedThisRun: !!d?.bankedThisRun,
        appliedEffect: d?.appliedEffect ?? null,
        choices: (d?.choiceAvailable || []).map((c) => c.id),
        choiceIndex: d?.choiceIndex ?? 0,
        duelState: d?.duel?.state ?? null,
        duelRound: d?.duel?.round ?? null,
        forfeitPending: !!d?.duel?.forfeitPending,
        selection: d?.duel ? d.duel.selection.slice() : null,
        handSize: d?.duel?.hand?.length ?? 0,
        safeWindow: !!(d && d.constructor.safeWindow(game)),
        // host-side evidence that the world is frozen while the modal is up
        timeAlive: game.timeAlive, score: game.score, stage: game.stage ?? null,
        enemies: (game.enemies || []).length,
        hp: game.player?.hp ?? null, maxHp: game.player?.maxHp ?? null,
        mana: game.player?.mana ?? null, maxMana: game.player?.maxMana ?? null,
        px: game.player?.pos?.x ?? null, py: game.player?.pos?.y ?? null,
        metaEdenIntel: game.meta?.getEdenIntel?.() ?? null,
        runEdenIntelEarned: game.runEdenIntelEarned ?? null,
        gameState: game.gameState, endless: !!game.endless, chaos: !!game._chaosMode,
        fateOverlay: !!game.fateEngine?.overlayOpen,
      });
    },
    /** A normal Act 1 run. startRun() above enters Endless, which C2 deliberately excludes. */
    edenDuelStartAct1(characterId) {
      isolateSave();
      if (characterId) game.selectedCharacter = characterId;
      game.gameState = 'playing';
      game.reset();
      return this.snapshot();
    },
    /** Per-guard trace of the safe window, so a refusal can be attributed to one condition. */
    edenDuelGuards() {
      const g = game, p2 = g.player;
      return Object.freeze({
        mode: !g.endless && !g._chaosMode && g.gameState === 'playing',
        player: !!p2, paused: !!g.paused, gameOver: !!g.gameOver, victory: !!g.victory,
        upgradeUI: !!g.upgradeUI, mutationUI: !!g.mutationUI,
        fateOverlay: !!g.fateEngine?.overlayOpen, fatePending: !!g.fateEngine?.pending, fateActive: !!g.fateEngine?.active,
        postArena: !!g._postArenaChoice, stageBanner: !!g._stageCompleteBanner, cls: !!g._clsVisible,
        stageBoss: !!g._activeStageBoss, bossRush: !!g._bossRush, titan: !!g._activeTitan,
        nullBreach: !!g._nullBreachActive, announcement: !!g.announcement, annQueue: (g._annQueue||[]).length,
        tutorial: !!g._tutorial?.visible, pendingLevelup: p2?.pendingLevelupCount ?? null,
        enemies: (g.enemies || []).length, px: p2?.pos?.x ?? null, py: p2?.pos?.y ?? null,
      });
    },
    /**
     * The proven winning line for the current deal, computed by the engine's OWN exported solver
     * against the engine's own planned hands. Used by the suite to exercise the victory branch
     * without hand-picking cards, and therefore without assuming anything about balance.
     */
    async edenDuelSolve() {
      const d = game._edenRunDuel?.duel;
      if (!d || !d._plannedHands) return null;
      const m = await import('./game/CyberDeckDuel.js?v=20261225020000');
      const line = m.solveSequence(
        d._plannedHands, d.opponent.intents,
        d.player.maxIntegrity, d.enemy.maxIntegrity,
      );
      return line ? JSON.parse(JSON.stringify(line)) : null;
    },
    /** Puts the player below max HP and mana so the recovery choices become valid. */
    edenDuelHurt() {
      isolateSave();
      const pl = game.player;
      pl.hp = Math.max(1, Math.floor(pl.maxHp * 0.4));
      pl.mana = Math.max(0, Math.floor(pl.maxMana * 0.3));
      return { hp: pl.hp, mana: pl.mana };
    },
    /**
     * A plain simulation tick. advance() and step() above deliberately force player.hp to maxHp
     * and gameOver to false on every iteration, which is right for long survivability proofs but
     * destroys any test that depends on HP or on a run actually ending. This one touches nothing.
     */
    edenDuelTick(seconds) {
      isolateSave();
      const dt = 1 / 60, n = Math.max(1, Math.min(Math.ceil((seconds || dt) / dt), 60 * 600));
      const input = { keys: new Set(), mousePos: { x: 0, y: 0 }, mouseDown: false };
      for (let i = 0; i < n; i++) {
        if (game.upgradeUI) { try { game.selectUpgrade(0); } catch (_) { game.upgradeUI = null; } }
        if (game.mutationUI) { try { game.selectMutation(0); } catch (_) { game.mutationUI = null; } }
        try { game.update(dt, input); } catch (_) {}
      }
      return { ticks: n, simSeconds: +(n * dt).toFixed(2) };
    },
    edenDuelArtReady() { const d = game._edenRunDuel; return { ready: !!d?.ready, failure: d?.failure ?? null }; },
    edenDuelQueue() { isolateSave(); return !!game._edenRunDuel?.queue(game); },
    /** Clears the field so the no-pressure half of the safe window can be reached on demand. */
    edenDuelClearField() { isolateSave(); game.enemies.length = 0; return true; },
    edenDuelKey(key) { isolateSave(); return !!game._edenRunDuel?.handleKey(String(key).toLowerCase(), game); },
    edenDuelPad(e) { isolateSave(); return !!game._edenRunDuel?.handlePad(Object(e), game); },
    edenDuelPointer(x, y) { isolateSave(); return !!game._edenRunDuel?.handlePointer(+x, +y, game); },
    /** Forces a terminal run so the once-only Intel settlement can be observed. */
    /**
     * Forces a genuinely terminal run so the once-only Intel settlement can be observed.
     * Death normally climbs the Phoenix revive ladder first, so those rungs are spent here.
     */
    edenDuelKillPlayer() {
      isolateSave();
      game.phoenixReviveCount = 99;
      game._lastPhoenixUsed = true;
      game.player.hp = 0;
      return true;
    },

    disable() { restoreSave(); try { sessionStorage.removeItem('phenix_qa_optin'); } catch (_) {} delete window.__phenixQA; return true; },
  };
  // ── Batch 2 proof runner — QA-only, lazy dynamic import. Both gates (?qa=1 AND the
  //    sessionStorage opt-in) already passed above, so neither this import nor the file it
  //    fetches can occur on a normal boot, and a normal boot exposes no runBatch2Proof. ──
  import('../tools/qa/browser/batch2-proof-runner.js?v=20260808000000')
    .then(m => m.installBatch2Proof(window.__phenixQA, {
      getCanvas: () => document.getElementById('game'),
      sha: (typeof window !== 'undefined' && window.__PHENIX_SHA__) || null,
    }))
    .catch(e => { try { console.warn('[QA] batch2 runner failed to load', e); } catch (_) {} });

  console.log('[QA] runtime bridge active - save isolated, no progression will persist');
})();
/* PHENIX-QA-BRIDGE-END */
