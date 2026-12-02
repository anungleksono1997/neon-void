# NEON VOID — Arcade Space Shooter

[![make.fun bounty](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/anungleksono1997/neon-void/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/anungleksono1997/neon-void/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)

An original arcade game built for the [make.fun "Make the best arcade game" bounty](https://make.fun/bounty/best-arcade-game-20261201-2000). A neon vertical space shooter that runs in a desktop browser from static files — no network requests, no build step.

## How to play

Open `index.html` in a desktop browser (works from `file://`), or serve the folder with any static server, e.g. `python3 -m http.server`.

- **Move:** mouse, or arrow keys / WASD
- **Shoot:** auto-fire is always on
- **Bomb:** click or Space (clears enemy bullets, limited)
- **Pause:** P — **Mute:** M — **Start / restart:** Enter or click

## The game

- **Score** at the top, **lives** as ship icons in the top-left corner, **wave number** top-right, bombs bottom-left, high score bottom-right.
- 3 enemy types: drones (1 HP, +100), weavers (sine-wave, 2 HP, +150), tanks (3 HP, shoot back, +300). Clearing a wave pays a bonus and starts a harder wave.
- Power-ups: shield, double-shot, rare extra life.
- **Game over** shows the final score, wave reached, and a NEW HIGH SCORE badge when beaten. High score persists in `localStorage`.
- Visuals: neon palette on a parallax starfield, particle explosions, screen shake, floating score popups. Sound is generated with WebAudio oscillators only.

## Files

- `index.html` — page + canvas
- `style.css` — layout and neon styling
- `game.js` — the whole game (835 lines, no dependencies)
- `screenshots/` — menu, gameplay, and game-over captures
- `DOSSIER.md` — source outline for the judges
