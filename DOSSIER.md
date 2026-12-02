# NEON VOID — Dossier (source outline for the judges)

Entry for make.fun bounty `best-arcade-game-20261201-2000` — "Make the best arcade game".
Deadline: 2026-12-02 20:00 UTC. Pot: $100 (1st $20, 2nd $11, 3rd $7, … top 50 paid).

## What it is

An original vertical arcade space shooter, written from scratch for this bounty.
One canvas, one game loop, zero dependencies, zero network requests.

## Files

| File | What it does |
|---|---|
| `index.html` (16 lines) | Page shell, `<canvas>`, loads `style.css` + `game.js` |
| `style.css` (41 lines) | Full-screen dark layout, neon frame, centred canvas |
| `game.js` (835 lines) | All game code: state machine, input, enemies, waves, power-ups, particles, HUD, sound, high score |
| `screenshots/01-menu.png` | Start screen |
| `screenshots/02-gameplay.png` | Live play: score 250, 3 lives, wave 1 |
| `screenshots/03-gameover.png` | Game over: final score 350, NEW HIGH SCORE |

## Required bounty elements (where to find them)

- **Score at the top:** `drawHUD()` draws `SCORE` centred at the top every frame.
- **Lives in a corner:** `drawHUD()` draws ship icons top-left (`LIVES`).
- **Wave number:** `drawHUD()` draws `WAVE` top-right.
- **Game over with final score:** `drawGameOver()` shows `FINAL SCORE`, `HI-SCORE`, `WAVE REACHED`, and restart instructions. Reached via `gameOver()` when lives hit 0.
- **Keyboard and mouse:** mouse moves the ship, click/Space bombs; arrows/WASD move; P pauses; M mutes; Enter starts/restarts.
- **Static files, no network:** grep of all three files finds no `http://`, `https://`, CDN, `@import`, or external font. Audio is WebAudio oscillators only. No images or audio files are loaded.

## How the game works

- **State machine:** `menu → playing → paused → gameover`, in `state`.
- **Player:** ship with 3 lives, auto-fire, 3 bombs (max 5, +1 per cleared wave).
- **Enemies:** drone (1 HP, +100), weaver (sine movement, 2 HP, +150), tank (3 HP, aimed shots, +300). Spawned per wave from `spawnQueue`; wave clears when `enemies` is empty, paying `250 × wave` bonus.
- **Power-ups:** shield (absorbs one hit), double-shot (10 s), extra life (rare).
- **Juice:** parallax starfield + nebula blobs, particle explosions, screen shake on player hit, floating score popups, bomb flash, animated start screen.
- **Persistence:** high score in `localStorage` (`neonvoid_highscore`), guarded with try/catch so the game still plays when storage is unavailable.
- **Test hooks:** `window.NEONVOID` exposes read-only state (`state`, `score`, `lives`, `wave`) plus `start()`, `hurt()`, `bomb()` for automated play-testing only; they change nothing about normal play.

## Verification done before submission

- `node --check game.js` — syntax OK.
- Grep for external references — none found.
- Headless-browser play-test (Playwright + Chromium): menu → start → enemies spawn → HUD draws SCORE/WAVE/LIVES → bomb clears bullets → wave advances with bonus → 3 hits = game over with FINAL SCORE drawn and high score saved → restart resets. 27/27 checks passed.
- Screenshots captured from the real running game (see `screenshots/`).
