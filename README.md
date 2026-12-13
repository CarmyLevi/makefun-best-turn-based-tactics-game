# makefun-best-turn-based-tactics-game

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/CarmyLevi/makefun-best-turn-based-tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/CarmyLevi/makefun-best-turn-based-tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Ember Banner** — an original turn-based tactics campaign in the
browser: canvas-rendered, fully offline, no network calls. Six
heroes carry their levels across a 3-map campaign (rout, seize,
defeat-the-boss) plus a seeded procedural skirmish, against an AI
that focus-fires, retreats to forts, and heals its own wounded.

## The battlefield

- **3 handcrafted 14×11 maps + procedural skirmish** — 9 terrain
  types: forest cover cuts enemy hit rates, hills and peaks grant
  height bonuses, rivers block movement except at bridges, forts
  heal, seize points end maps. Objectives: rout, seize,
  defeat-boss, survive.
- **7 classes + a boss** — blade, spear, archer, mage, healer,
  cavalry, armor — with a weapon triangle, effectiveness bonuses,
  and 7 cooldown skills (Long Volley, Pierce, Rally, Mend, and
  more).
- **Honest forecasts** — every attack previews hit %, damage,
  crit %, counterattack, doubling, and lethal outcomes before you
  commit, with miss explanations after the fact ("MISS · forest
  cover"). Blue move ranges, red attack ranges, path preview, and
  a T-key threat overlay show exactly what the enemy can reach.
- **An AI that plans** — scored (tile, target) plans with focus
  fire, danger-aware advance, retreat-to-fort at low HP, and a
  healer that keeps its front line standing. AI-vs-AI simulations
  always terminate; a human using forecasts and skills plays far
  stronger than the naive planner.
- **Campaign carry-over** — XP and levels persist across maps,
  permadeath is a toggle, progress saves to localStorage, and the
  victory screen grades your run against par: turns, kills,
  damage, level-ups, survivors.

## Controls

Mouse or full keyboard: cursor keys move, Tab cycles units, Enter
confirms, Esc undoes a move before acting, Q fires a skill, E ends
the phase, T toggles threat range, P saves. Procedural WebAudio
SFX, damage numbers, and level-up banners round out the feedback.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
node --test tests/rules.test.mjs                      # 17 rules tests
python3 -m http.server -d game 8000                   # then open /index.html
```

`main.ts` (Node 22) validates the screenshot gate locally — 3–4
images, ≤262,144 bytes each, long side ≤1280, short side ≥480 —
then copies `game/` and `screenshots/` and writes `dossier.json`
(707,948 bytes, byte-identical across runs). All randomness is a
seeded mulberry32, so tests, screenshots, and skirmish maps
reproduce exactly. The 17-test suite covers Dijkstra movement
budgets and river blocking, weapon-triangle and forest-cover math,
forecast counter/doubling, AI legality across 3 maps × 5 seeds,
focus-fire and retreat behaviour, all four objectives, and XP
level-ups.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
