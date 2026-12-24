// PHENIX: NULL EDEN — EDEN FATE ENGINE layout contract.
// Authored as a MODULE, not JSON: the Electron build loads the game over file://,
// where fetch() is blocked. An ES import works in both the browser and Electron.
export const FATE_LAYOUT = {
  "$schema": "PHENIX EDEN FATE ENGINE — asset layout contract v1",
  "designSpace": {
    "w": 1280,
    "h": 720,
    "note": "All coordinates are in this space. The renderer scales uniformly to the real canvas."
  },
  "contracts": {
    "continueHitbox": {
      "x": 470,
      "y": 596,
      "w": 340,
      "h": 48,
      "locked": true,
      "reason": "EdenFateEngine.handleClick() tests this rectangle. Keyboard, gamepad A and touch all resolve through it. Art may not move it."
    },
    "rollSeconds": 2.4,
    "autoContinueSeconds": 7.0,
    "faces": 6
  },
  "layers": [
    {
      "id": "dim",
      "z": 0,
      "type": "generated",
      "desc": "Radial vignette over the battlefield. Never opaque — the fight stays readable."
    },
    {
      "id": "inner_fill",
      "z": 9,
      "type": "generated",
      "rect": {
        "x": 276,
        "y": 60,
        "w": 728,
        "h": 600
      },
      "anchor": "topleft",
      "radius": 18,
      "opacity": 0.93,
      "desc": "Dark plate UNDER the frame. fate_panel_frame.png has a transparent centre, so without this the live HUD text reads straight through the panel. Sits inside the frame art, so the battlefield still shows everywhere outside it. Tune with opacity (0 = fully transparent interior)."
    },
    {
      "id": "panel_frame",
      "z": 10,
      "type": "image",
      "asset": "fate_panel_frame.png",
      "rect": {
        "x": 260,
        "y": 44,
        "w": 760,
        "h": 632
      },
      "anchor": "topleft",
      "safeArea": {
        "x": 288,
        "y": 72,
        "w": 704,
        "h": 576
      },
      "desc": "Metal panel. Transparent centre — everything below is composited inside it."
    },
    {
      "id": "title",
      "z": 20,
      "type": "text",
      "rect": {
        "x": 640,
        "y": 72,
        "w": 704,
        "h": 70
      },
      "anchor": "topcenter"
    },
    {
      "id": "roulette_base",
      "z": 30,
      "type": "image",
      "asset": "fate_roulette_base.png",
      "rect": {
        "x": 640,
        "y": 327,
        "w": 350,
        "h": 350
      },
      "anchor": "center",
      "sectorZeroAt": -60,
      "sectorSweep": 60,
      "desc": "Six sectors, 60deg each. MEASURED from the delivered fate_sector_glow_*.png: sector 1 is centred on -60deg (upper right), then 2=0, 3=60, 4=120, 5=180, 6=-120 clockwise. Hub hole radius 75px at 350px wide."
    },
    {
      "id": "sector_glow",
      "z": 40,
      "type": "imageSet",
      "asset": "fate_sector_glow_{n}.png",
      "count": 6,
      "rect": {
        "x": 640,
        "y": 327,
        "w": 350,
        "h": 350
      },
      "anchor": "center",
      "blend": "lighter",
      "desc": "One pre-rotated glow per sector, same canvas size as the base so it overlays 1:1. No runtime rotation = no seams."
    },
    {
      "id": "icons",
      "z": 50,
      "type": "imageSet",
      "asset": "fate_icon_{n}.png",
      "count": 6,
      "ringRadius": 128,
      "size": {
        "w": 84,
        "h": 84
      },
      "anchor": "center",
      "desc": "Buff icons, one per face, placed on the ring. Centres are computed from sectorZeroAt + sectorSweep."
    },
    {
      "id": "dice_shell",
      "z": 60,
      "type": "image",
      "asset": "fate_dice_shell.png",
      "rect": {
        "x": 640,
        "y": 327,
        "w": 150,
        "h": 150
      },
      "anchor": "center",
      "desc": "Die body WITHOUT pips. Pips come from fate_dice_pips.png so the result can change without swapping the shell."
    },
    {
      "id": "dice_pips",
      "z": 61,
      "type": "imageSet",
      "asset": "fate_dice_pips_{n}.png",
      "count": 6,
      "rect": {
        "x": 640,
        "y": 327,
        "w": 150,
        "h": 150
      },
      "anchor": "center",
      "desc": "Pip overlay for faces 1-6, aligned to the shell's front face."
    },
    {
      "id": "energy_vfx",
      "z": 70,
      "type": "imageSet",
      "asset": "fate_energy_{n}.png",
      "count": 8,
      "rect": {
        "x": 640,
        "y": 327,
        "w": 350,
        "h": 350
      },
      "anchor": "center",
      "blend": "lighter",
      "fps": 24,
      "desc": "Optional looping energy sheet, 8 frames, SAME 350x350 canvas as the roulette base so it overlays 1:1 and cannot spill into the title or the reward panel. Omit the files and the layer self-disables."
    },
    {
      "id": "reward_panel",
      "z": 80,
      "type": "image",
      "asset": "fate_reward_panel.png",
      "rect": {
        "x": 640,
        "y": 516,
        "w": 592,
        "h": 58
      },
      "anchor": "topcenter",
      "textSafe": {
        "insetX": 24,
        "insetY": 10
      }
    },
    {
      "id": "button",
      "z": 90,
      "type": "imageSet",
      "asset": "fate_button_{state}.png",
      "states": [
        "idle",
        "ready",
        "pressed"
      ],
      "rect": {
        "x": 470,
        "y": 596,
        "w": 340,
        "h": 48
      },
      "anchor": "topleft",
      "desc": "MUST render exactly on the locked hitbox. 'idle' while rolling, 'ready' once revealed, 'pressed' on activation."
    }
  ],
  "animation": {
    "dice": {
      "spinRevolutions": 4.5,
      "easing": "easeOutCubic",
      "settleWobbleDeg": 3.5,
      "settleSeconds": 0.45
    },
    "sector": {
      "cycleHz": 7.0,
      "winnerPulseHz": 1.6,
      "winnerGlowMin": 0.55,
      "winnerGlowMax": 0.95
    },
    "reveal": {
      "flashSeconds": 0.85,
      "ringExpandPx": 110,
      "panelSlideInPx": 14
    },
    "button": {
      "readyPulseHz": 1.2
    }
  },
  "collisionBudget": {
    "verified": true,
    "rows": [
      "title        72 .. 142",
      "roulette    152 .. 502   (gap 10)",
      "reward      516 .. 574   (gap 14)",
      "button      596 .. 644   (gap 22)",
      "frame inner  72 .. 648   (button clears bottom by 4)",
      "energy_vfx  152 .. 502   (stacked 1:1 on the wheel)"
    ]
  }
};
