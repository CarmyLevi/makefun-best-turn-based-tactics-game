# makefun-best-turn-based-tactics-game

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/CarmyLevi/makefun-best-turn-based-tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/CarmyLevi/makefun-best-turn-based-tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Ember Banner** — an original turn-based tactics campaign in the
browser: canvas-rendered, fully offline, no network calls. Eight
heroes carry their levels, wounds and bonds across a 5-map
campaign — rout, seize, a fog-bound boss stand, a rainy escape
across Ember Ford, and a storm-lashed final stand against an
enraging warlord — plus a seeded procedural skirmish, against an
AI that focus-fires, retreats to forts, dives with its pegasus
knights, and heals its own wounded.

## The battlefield

- **5 handcrafted 14×11 maps + procedural skirmish** — 11 terrain
  types: forest cover cuts enemy hit rates, forts heal, lava
  burns, rivers block movement except at bridges (pegasus knights
  fly over everything), escape gates end the ford run. Objectives:
  rout, seize, defeat-boss, survive, defend, escape. The final map
  sends cavalry reinforcements on turn 3.
- **9 classes + a boss** — blade, spear, archer, mage, healer,
  cavalry, armor, pegasus knight, dark mage — with a weapon
  triangle, effectiveness bonuses (bows bring down fliers), and 9
  cooldown skills: Gale Dive, Hex Drain, Ember Nova, Long Volley,
  Pierce, Riposte, Grand Mend, Full Charge, Bulwark.
- **Weather and bonds, priced into every forecast** — rain slicks
  bowstrings (-12 hit), fog swallows long shots (-15) and deepens
  forest cover, storms wilden every strike (-8) while feeding
  magic (+2). Allies within 2 tiles grant support; bonded pairs
  (Rowan♥Sera, Tomas♥Mira, Kellan♥Odette, Lira♥Corin) grant more,
  deepening to rank A as they fight side by side. Rain streaks,
  fog bands and lightning render over the board.
- **Honest forecasts** — every attack previews hit %, damage,
  crit %, counterattack, doubling, lethal outcomes, weather and
  bond modifiers before you commit, with miss explanations after
  the fact ("MISS · storm winds"). Blue move ranges, red attack
  ranges, path preview, and a T-key threat overlay show exactly
  what the enemy can reach.
- **An AI that plans** — scored (tile, target) plans with focus
  fire, danger-aware advance, retreat-to-fort at low HP, dive and
  drain skill use, and a healer that keeps its front line
  standing. At half health Malachar enrages (+3 ATK, +2 SPD, +10
  crit) and never retreats. AI-vs-AI simulations always terminate.
- **Campaign carry-over** — deploy 6 of 8 heroes before every map
  on the preparation screen; XP, levels and bonds persist across
  maps; Normal/Hard difficulty and a permadeath toggle; progress
  saves to localStorage; the victory screen grades your run
  S/A/B against par, speed and survival.

## Controls

Mouse or full keyboard: cursor keys move, Tab cycles units, Enter
confirms, Esc undoes a move before acting, Q fires a skill, E ends
the phase, T toggles threat range, P saves. On the deploy screen,
click cards or press 1–8 to pick your squad; D toggles Hard on
the title screen. Procedural WebAudio SFX, damage numbers, and
level-up banners round out the feedback.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
node --test tests/rules.test.mjs                      # 28 rules tests
python3 -m http.server -d game 8000                   # then open /index.html
```

`main.ts` (Node 22) validates the screenshot gate locally — 3–4
images, ≤262,144 bytes each, long side ≤1280, short side ≥480 —
then copies `game/` and `screenshots/` and writes `dossier.json`
(865,346 bytes, byte-identical across runs). All randomness is a
seeded mulberry32, so tests, screenshots, and skirmish maps
reproduce exactly. The 28-test suite covers Dijkstra movement
budgets and river blocking, pegasus flight, weapon-triangle and
forest-cover math, weather and bond modifiers in the forecast,
Gale Dive and Hex Drain, the boss's phase-2 enrage, AI legality
across 5 maps × 5 seeds, focus-fire and retreat behaviour, all
six objectives, deployment and Hard difficulty, reinforcements,
run grading, AI-vs-AI termination on the new maps, and XP
level-ups.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
