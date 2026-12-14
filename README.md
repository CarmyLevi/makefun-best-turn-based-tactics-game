# makefun-best-turn-based-tactics-game

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/CarmyLevi/makefun-best-turn-based-tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/CarmyLevi/makefun-best-turn-based-tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Ember Banner** — an original turn-based tactics campaign in the
browser: canvas-rendered, fully offline, no network calls. Eight
heroes carry their levels, wounds, bonds and tier-2 promotions
across an 8-map campaign — rout, seize, a fog-bound boss stand, a
rainy escape across Ember Ford, a storm-lashed stand against an
enraging warlord, a night ambush in fog-of-war, a castle siege
with ballistae and breakable walls, and the Ashen Terraces, a
stepped climb over shattering emberglass — plus a seeded
procedural skirmish and New Game+, against an AI that focus-fires,
retreats to forts, dives with its fliers, springs ambushes from
the dark, batters walls down, climbs for high ground, and heals
its own wounded. Every foe telegraphs its next-phase plan with a
red intent arrow, and every victory replays turn by turn from the
summary screen.

## The battlefield

- **8 handcrafted 14×11 maps + procedural skirmish** — 15 terrain
  types: forest cover cuts enemy hit rates, forts heal, lava
  burns, rivers block movement except at bridges (fliers cross
  everything but castle walls), escape gates end the ford run,
  ballistae fire 3–5 tiles, and siege walls and bridges can be
  battered down mid-battle (walls fall to rubble, bridges to
  river). Objectives: rout, seize, defeat-boss, survive, defend,
  escape. Map 6 is a night ambush under fog-of-war — sight 3
  tiles, tier-2 heroes see 4, unseen foes cannot be targeted, and
  ambushers wait in the dark until you blunder within 4 tiles.
- **Elevation and emberglass** — tiles carry height 0–2 (hills,
  peaks, and the explicit terrace grids of the peak, throne,
  siege and Ashen Terraces maps), drawn with cliff shading and ▲
  pips. Striking downhill gains **+10 hit / +2 damage per level**
  ("High ground" in the forecast), uphill shots lose the same,
  fliers ignore height, climbing costs +1 move, and two-level
  cliffs block ground units. Emberglass sheets crack when a
  defender is struck on them or a unit ends its turn standing on
  them, and shatter for 5 damage into rubble — attacking from
  emberglass shatters it under you. All of it is named in the
  forecast before you commit.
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
- **Honest forecasts and enemy intents** — every attack previews
  hit %, damage, crit %, counterattack, doubling, lethal outcomes,
  weather, bond, tier-2 skill, ballista (+5 dmg, -5 hit),
  elevation, emberglass and fog-of-war modifiers before you
  commit, with miss explanations after the fact ("MISS · the
  uphill shot"). Siege structures get their own battering forecast
  (magic +4, axes +2 vs stone). Above the board, **red intent
  arrows telegraph every foe's next-phase plan** — planned route,
  target, and the strike's real damage/hit from the same AI
  planner that will execute it, recomputed live as the board
  changes (I toggles). The T-key intent threat-zone shades every
  tile those arrows can reach, deep red on the exact targets, and
  the forecast card warns you which foes will strike your attacker
  next phase.
- **An AI that plans** — scored (tile, target) plans with focus
  fire, danger-aware advance, retreat-to-fort at low HP, dive and
  drain skill use, ballista crewing, wall-battering and
  bridge-cutting, seize-point races, terrace climbing for high
  ground, emberglass avoidance, and a healer that keeps its front
  line standing. At half health Malachar enrages (+3 ATK, +2 SPD,
  +10 crit) and never retreats. The intent arrows are this
  planner's own output, simulated in turn order with focus fire
  chained — the telegraph is the plan. AI-vs-AI simulations always
  terminate, night, siege and terraces maps included.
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
the phase, I toggles enemy intent arrows, T toggles the intent
threat-zone, P saves. Click a cracked wall
or bridge to batter it. On the deploy screen, click cards or
press 1–8 to pick your squad and click a gold ★ PROMOTE badge
(or press R) to promote a Lv5 hero; D toggles Hard on the title
screen. On the victory screen, , and . scrub the replay.
Procedural WebAudio SFX, damage numbers, and level-up and
promotion banners round out the feedback.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
node --test tests/rules.test.mjs                      # 43 rules tests
python3 -m http.server -d game 8000                   # then open /index.html
```

`main.ts` (Node 22) validates the screenshot gate locally — 3–4
images, ≤262,144 bytes each, long side ≤1280, short side ≥480 —
then copies `game/` and `screenshots/` and writes `dossier.json`
(byte-identical across runs). All randomness is a seeded
mulberry32, so tests, screenshots, and skirmish maps reproduce
exactly. The 43-test suite covers Dijkstra movement budgets,
terrace climbing and river blocking, flight, weapon-triangle and
forest-cover math, weather and bond modifiers in the forecast,
elevation bonuses and uphill penalties (fliers exempt), emberglass
cracking and shattering in combat and underfoot, enemy intent
determinism, legality and forecast honesty, AI high-ground and
emberglass avoidance, Gale Dive and Hex Drain, the boss's phase-2
enrage, AI legality across 8 maps × 5 seeds, focus-fire and
retreat behaviour, all six objectives, deployment and Hard
difficulty, reinforcements, run grading, AI-vs-AI termination, XP
level-ups, tier-2 promotion and skill forecasts, Radiance and
Soul Rend, night fog-of-war and ambush behaviour, siege
destruction and ballista math, replay history, and New Game+
carry-over.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
