# makefun-best-turn-based-tactics-game

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/CarmyLevi/makefun-best-turn-based-tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/CarmyLevi/makefun-best-turn-based-tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Ember Banner** — an original turn-based tactics campaign in the
browser: canvas-rendered, fully offline, no network calls. Eight
heroes carry their levels, wounds, bonds and tier-2 promotions
across a 9-map campaign — rout, seize, a fog-bound boss stand, a
rainy escape across Ember Ford, a storm-lashed stand against an
enraging warlord, a night ambush in fog-of-war, a castle siege
with ballistae and breakable walls, the Ashen Terraces, a
stepped climb over shattering emberglass, and the Cinderfall
Basin, where the Ember Tide floods the low ground one telegraphed
step every turn and brass vents let you drain and redirect it —
plus a seeded procedural skirmish and New Game+, against an AI
that focus-fires, retreats to forts, dives with its fliers,
springs ambushes from the dark, batters walls down, climbs for
high ground, steps out of the flood and the slam zone, slams your
open vents shut, and heals its own wounded. Every foe telegraphs
its next-phase plan with a red intent arrow, and every victory
replays turn by turn from the summary screen.

## The battlefield

- **9 handcrafted 14×11 maps + procedural skirmish** — 16 terrain
  types: forest cover cuts enemy hit rates, forts heal, lava
  burns, rivers block movement except at bridges (fliers cross
  everything but castle walls), escape gates end the ford run,
  ballistae fire 3–5 tiles, and siege walls and bridges can be
  battered down mid-battle (walls fall to rubble, bridges to
  river). Objectives: rout, seize, defeat-boss, survive, defend,
  escape. Map 6 is a night ambush under fog-of-war — sight 3
  tiles, tier-2 heroes see 4, unseen foes cannot be targeted, and
  ambushers wait in the dark until you blunder within 4 tiles.
- **The Ember Tide and the Cinder Slam (Map 9)** — the battlefield
  itself moves. Molten ember floods the low ground (elevation 0)
  one deterministic step per turn from its southern sources: the
  next step pulses on the board with rising arrows, is named in
  every forecast, and is exactly what floods when the turn rolls
  over. Anyone grounded caught in the rise takes **-6 HP and is
  swept** a tile toward safety (nowhere to be swept to: -3 more);
  flooded tiles become lava until drained. High ground (▲) and
  fliers are safe, so the terraces become lifelines. Two **brass
  ember vents** govern the flood: end a turn on a vent to work it
  — an open vent drains every flooded tile in its channel back to
  solid ground and bars the tide from that channel, visibly
  redirecting the next step to the other side of the basin. Foes
  work the wheels too: an enemy ending its turn on your open vent
  slams it shut, and its intent arrow telegraphs the sabotage.
  Every second turn Malachar telegraphs a **Cinder Slam** — a red
  3×3 centred on your densest cluster, **-8 HP** (fliers -4) and a
  throw outward at the enemy phase. It burns his own troops too,
  so baiting a foe into the zone is a real tactic; the AI steps
  out of both hazards exactly as you do.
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
  elevation, emberglass, fog-of-war, Ember Tide and Cinder Slam
  modifiers before you commit, with miss explanations after the
  fact ("MISS · the uphill shot"). Siege structures get their own battering forecast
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
  ground, emberglass avoidance, Ember Tide and Cinder Slam
  avoidance, vent sabotage (marching to slam your open vent shut),
  and a healer that keeps its front line standing. At half health
  Malachar enrages (+3 ATK, +2 SPD, +10 crit) and never retreats. The intent arrows are this
  planner's own output, simulated in turn order with focus fire
  chained — the telegraph is the plan. AI-vs-AI simulations always
  terminate, night, siege, terraces and tide-basin maps included.
- **Campaign carry-over, replay and New Game+** — deploy 6 of 8
  heroes before every map; XP, levels, bonds and promotions
  persist; Normal/Hard difficulty and a permadeath toggle;
  progress saves to localStorage. The victory screen grades your
  run S/A/B, lists the battle's turning points, and scrubs a
  frozen frame of every turn (◀ ▶ or , .). Clear the basin to
  unlock New Game+: the same seasoned roster, wounds mended,
  against foes two levels and a fifth of their HP stronger per
  cycle, for +25% XP.

## Controls

Mouse or full keyboard: cursor keys move, Tab cycles units, Enter
confirms, Esc undoes a move before acting, Q fires a skill, E ends
the phase, I toggles enemy intent arrows, T toggles the intent
threat-zone, P saves. Click a cracked wall
or bridge to batter it. End a unit's turn on a brass vent (click
the vent, Space, or Wait) to work its wheel and drain or release
the Ember Tide. On the deploy screen, click cards or
press 1–8 to pick your squad and click a gold ★ PROMOTE badge
(or press R) to promote a Lv5 hero; D toggles Hard on the title
screen. On the victory screen, , and . scrub the replay.
Procedural WebAudio SFX, damage numbers, and level-up and
promotion banners round out the feedback.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
node --test tests/rules.test.mjs                      # 51 rules tests
python3 -m http.server -d game 8000                   # then open /index.html
```

`main.ts` (Node 22) validates the screenshot gate locally — 3–4
images, ≤262,144 bytes each, long side ≤1280, short side ≥480 —
then copies `game/` and `screenshots/` and writes `dossier.json`
(byte-identical across runs). All randomness is a seeded
mulberry32, so tests, screenshots, and skirmish maps reproduce
exactly. The 51-test suite covers Dijkstra movement budgets,
terrace climbing and river blocking, flight, weapon-triangle and
forest-cover math, weather and bond modifiers in the forecast,
elevation bonuses and uphill penalties (fliers exempt), emberglass
cracking and shattering in combat and underfoot, enemy intent
determinism, legality and forecast honesty, AI high-ground and
emberglass avoidance, Gale Dive and Hex Drain, the boss's phase-2
enrage, AI legality across 9 maps × 5 seeds, focus-fire and
retreat behaviour, all six objectives, deployment and Hard
difficulty, reinforcements, run grading, AI-vs-AI termination, XP
level-ups, tier-2 promotion and skill forecasts, Radiance and
Soul Rend, night fog-of-war and ambush behaviour, siege
destruction and ballista math, Ember Tide preview determinism and
honesty, sweeping (fliers exempt, warlord anchored), vent drainage
and flood redirection, Cinder Slam telegraphing and both-sides
damage, AI tide/slam avoidance and vent sabotage, phase-flow tide
and slam timing, replay history, and New Game+ carry-over.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
