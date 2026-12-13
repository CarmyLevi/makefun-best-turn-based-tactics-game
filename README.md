# makefun-best-turn-based-tactics-game

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/CarmyLevi/makefun-best-turn-based-tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/CarmyLevi/makefun-best-turn-based-tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Ember Banner** — an original turn-based tactics campaign in the
browser: canvas-rendered, fully offline, no network calls. Eight
heroes carry their levels, wounds, bonds and tier-2 promotions
across a 7-map campaign — rout, seize, a fog-bound boss stand, a
rainy escape across Ember Ford, a storm-lashed stand against an
enraging warlord, a night ambush in fog-of-war, and a castle siege
with ballistae and breakable walls — plus a seeded procedural
skirmish and New Game+, against an AI that focus-fires, retreats
to forts, dives with its fliers, springs ambushes from the dark,
batters walls down, and heals its own wounded. Every victory
replays turn by turn from the summary screen.

## The battlefield

- **7 handcrafted 14×11 maps + procedural skirmish** — 14 terrain
  types: forest cover cuts enemy hit rates, forts heal, lava
  burns, rivers block movement except at bridges (fliers cross
  everything but castle walls), escape gates end the ford run,
  ballistae fire 3–5 tiles, and siege walls and bridges can be
  battered down mid-battle (walls fall to rubble, bridges to
  river). Objectives: rout, seize, defeat-boss, survive, defend,
  escape. Map 6 is a night ambush under fog-of-war — sight 3
  tiles, tier-2 heroes see 4, unseen foes cannot be targeted, and
  ambushers wait in the dark until you blunder within 4 tiles.
- **9 classes + 9 tier-2 promotions + a boss** — blade, spear,
  archer, mage, healer, cavalry, armor, pegasus knight, dark
  mage — with a weapon triangle, effectiveness bonuses (bows
  bring down fliers), and 9 cooldown skills. At Lv5 a hero
  promotes on the deploy screen (gold ★ PROMOTE badge): Swordmaster
  (Ember Flurry), Sentinel (Phalanx), Sniper (Deadeye, range 4),
  Sage (Inferno), Bishop (Radiance), Paladin (Crusade Charge),
  General (Aegis), Falcon Knight (Sky Rend), Sorcerer (Soul
  Rend) — each with a stat package and +5 crit mastery, all of
  it named in the forecast.
- **Weather and bonds, priced into every forecast** — rain slicks
  bowstrings (-12 hit), fog swallows long shots (-15) and deepens
  forest cover, storms wilden every strike (-8) while feeding
  magic (+2), night dims everything (-5, bows -8 more, ranged
  -10). Allies within 2 tiles grant support; bonded pairs
  (Rowan♥Sera, Tomas♥Mira, Kellan♥Odette, Lira♥Corin) grant more,
  deepening to rank A as they fight side by side. Rain streaks,
  fog bands, lightning and a moonlit starfield render over the
  board; unseen ground falls dark.
- **Honest forecasts** — every attack previews hit %, damage,
  crit %, counterattack, doubling, lethal outcomes, weather,
  bond, tier-2 skill, ballista (+5 dmg, -5 hit) and fog-of-war
  modifiers before you commit, with miss explanations after the
  fact ("MISS · the dark"). Siege structures get their own
  battering forecast (magic +4, axes +2 vs stone). Blue move
  ranges, red attack ranges, path preview, and a T-key threat
  overlay show exactly what the enemy can reach.
- **An AI that plans** — scored (tile, target) plans with focus
  fire, danger-aware advance, retreat-to-fort at low HP, dive and
  drain skill use, ballista crewing, wall-battering and
  bridge-cutting, seize-point races, and a healer that keeps its
  front line standing. At half health Malachar enrages (+3 ATK,
  +2 SPD, +10 crit) and never retreats. AI-vs-AI simulations
  always terminate, night and siege maps included.
- **Campaign carry-over, replay and New Game+** — deploy 6 of 8
  heroes before every map; XP, levels, bonds and promotions
  persist; Normal/Hard difficulty and a permadeath toggle;
  progress saves to localStorage. The victory screen grades your
  run S/A/B, lists the battle's turning points, and scrubs a
  frozen frame of every turn (◀ ▶ or , .). Clear the siege to
  unlock New Game+: the same seasoned roster, wounds mended,
  against foes two levels and a fifth of their HP stronger per
  cycle, for +25% XP.

## Controls

Mouse or full keyboard: cursor keys move, Tab cycles units, Enter
confirms, Esc undoes a move before acting, Q fires a skill, E ends
the phase, T toggles threat range, P saves. Click a cracked wall
or bridge to batter it. On the deploy screen, click cards or
press 1–8 to pick your squad and click a gold ★ PROMOTE badge
(or press R) to promote a Lv5 hero; D toggles Hard on the title
screen. On the victory screen, , and . scrub the replay.
Procedural WebAudio SFX, damage numbers, and level-up and
promotion banners round out the feedback.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
node --test tests/rules.test.mjs                      # 37 rules tests
python3 -m http.server -d game 8000                   # then open /index.html
```

`main.ts` (Node 22) validates the screenshot gate locally — 3–4
images, ≤262,144 bytes each, long side ≤1280, short side ≥480 —
then copies `game/` and `screenshots/` and writes `dossier.json`
(byte-identical across runs). All randomness is a seeded
mulberry32, so tests, screenshots, and skirmish maps reproduce
exactly. The 37-test suite covers Dijkstra movement budgets and
river blocking, flight, weapon-triangle and forest-cover math,
weather and bond modifiers in the forecast, Gale Dive and Hex
Drain, the boss's phase-2 enrage, AI legality across 7 maps × 5
seeds, focus-fire and retreat behaviour, all six objectives,
deployment and Hard difficulty, reinforcements, run grading,
AI-vs-AI termination, XP level-ups, tier-2 promotion and skill
forecasts, Radiance and Soul Rend, night fog-of-war and ambush
behaviour, siege destruction and ballista math, replay history,
and New Game+ carry-over.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
