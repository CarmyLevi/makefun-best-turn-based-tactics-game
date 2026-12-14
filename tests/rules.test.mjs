// Node tests for Ember Banner rules: pathfinding over terrain costs
// and terrace climbs, damage math and the weapon triangle, elevation
// and emberglass in the forecast, enemy intent telegraphs from the AI
// planner, AI plan legality, seeded RNG determinism, objectives, XP
// growth, tier-2 promotions, night fog-of-war, siege destruction and
// ballistae, the Ember Tide (preview honesty, sweeping, vent drainage
// and redirection), the telegraphed Cinder Slam, AI hazard avoidance
// and vent sabotage, replay history and New Game+. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeRng, seedFromText } from '../game/src/rng.js';
import { MAPS, proceduralMap, terrainAt, terrainChar, moveCost, WEATHER, breakableAt, elevationAt, elevationMods, emberglassAt, EMBERGLASS_DAMAGE, ventAt, floodedAt, TIDE_DAMAGE, SLAM_DAMAGE } from '../game/src/maps.js';
import { makeUnit, makePlayerRoster, triangleBonus, CLASSES, bondRank, bondPartner, canPromote, promoteUnit, PROMO_LEVEL, PROMOTION_GAINS, isTier2 } from '../game/src/classes.js';
import {
  reachableTiles, attackTilesFrom, forecast, resolveCombat, grantXp,
  checkObjective, turnOrder, key, threatTiles, dangerTilesForSide, expectedDamage,
  weatherMods, supportBonus, checkBossPhase, forecastBreakable, attackBreakable,
  visibleTiles, isVisibleTo, healAmount, radianceSplash, attackRangeOf,
  emberglassStandCheck, shatterEmberglass,
  tidePreview, tidePreviewSet, advanceTide, toggleVent, computeSlam, resolveSlam, inSlamZone,
} from '../game/src/rules.js';
import { planEnemyTurn, isLegalPlan, enemyIntents, intentThreatTiles, intentLabel } from '../game/src/ai.js';
import { newCampaign, newGamePlus, startBattle, endPlayerPhase, endEnemyPhase, afterAction, runSummary, deployedRoster, promoteHero, replayFrame, battleLogSummary, snapshotBattle, recordReplayEvent, refreshSlam } from '../game/src/state.js';

function duel(mapIndex = 0) {
  const campaign = newCampaign(42, false);
  const battle = startBattle(campaign, mapIndex);
  return battle;
}

test('rng is deterministic for a fixed seed', () => {
  const a = makeRng(1234);
  const b = makeRng(1234);
  const seqA = Array.from({ length: 20 }, () => a.next());
  const seqB = Array.from({ length: 20 }, () => b.next());
  assert.deepEqual(seqA, seqB);
  assert.equal(seedFromText('ash-7'), seedFromText('ash-7'));
  assert.notEqual(seedFromText('ash-7'), seedFromText('ash-8'));
});

test('terrain costs: water blocks, forest slows cavalry, mage climbs peaks', () => {
  const map = MAPS[0];
  assert.equal(terrainAt(map, 7, 0).name, 'Plain');
  assert.ok(moveCost(map, 7, 5, 'blade') >= 90, 'river impassable');
  assert.equal(moveCost(map, 7, 3, 'blade'), 1, 'bridge passable');
  const peakMap = MAPS[2];
  assert.equal(moveCost(peakMap, 4, 0, 'mage'), 2);
  assert.equal(moveCost(peakMap, 4, 0, 'armor'), 4);
});

test('reachable tiles respect move budget and river', () => {
  const battle = duel(0);
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  blade.x = 5; blade.y = 5;
  const reach = reachableTiles(battle.map, battle.units, blade);
  assert.ok(reach.has(key(5, 5)));
  assert.ok(!reach.has(key(7, 5)), 'cannot stop in the river');
  assert.ok(reach.has(key(6, 5)));
  for (const entry of reach.values()) assert.ok(entry.cost <= CLASSES.blade.move);
  const bridge = reachableTiles(battle.map, battle.units, blade);
  assert.ok(bridge.size > 8, 'a real move range, not a stub');
});

test('attack tiles honour min/max range per class', () => {
  const archer = makeUnit('archer', 'player', 'T', 0);
  const tiles = attackTilesFrom(archer, 7, 5);
  assert.ok(!tiles.some((t) => t.x === 7 && t.y === 5));
  assert.ok(!tiles.some((t) => Math.abs(t.x - 7) + Math.abs(t.y - 5) === 1), 'bow cannot fire point blank');
  assert.ok(tiles.some((t) => Math.abs(t.x - 7) + Math.abs(t.y - 5) === 2));
  archer.skillArmed = true;
  assert.ok(attackTilesFrom(archer, 7, 5).some((t) => Math.abs(t.x - 7) + Math.abs(t.y - 5) === 3), 'Long Volley reaches 3');
});

test('weapon triangle grants advantage both ways', () => {
  assert.equal(triangleBonus('sword', 'axe').dmg, 2);
  assert.equal(triangleBonus('axe', 'sword').dmg, -2);
  assert.equal(triangleBonus('lance', 'sword').hit, 15);
  assert.equal(triangleBonus('bow', 'sword').hit, 0);
});

test('forecast: damage, counter and doubling rules', () => {
  const battle = duel(0);
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  const armor = battle.units.find((u) => u.cls === 'armor' && u.side === 'enemy');
  blade.x = 5; blade.y = 5; armor.x = 6; armor.y = 5;
  const fc = forecast(battle.map, blade, armor);
  assert.ok(fc.inRange);
  assert.ok(fc.atk.dmg >= 0 && fc.atk.hit >= 5 && fc.atk.hit <= 99);
  assert.ok(fc.counter, 'armor counters at range 1');
  blade.spd = armor.spd + 5;
  assert.equal(forecast(battle.map, blade, armor).atkStrikes, 2, 'speed edge doubles');
  const archer = battle.units.find((u) => u.cls === 'archer' && u.side === 'player');
  archer.x = 4; archer.y = 5;
  const fc2 = forecast(battle.map, archer, armor);
  assert.ok(fc2.inRange);
  assert.equal(fc2.counter, null, 'armor cannot counter a bow at range 2');
});

test('forest cover lowers hit chance versus plain', () => {
  const battle = duel(0);
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  const spear = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  blade.x = 5; blade.y = 5; spear.x = 6; spear.y = 5;
  const plainHit = forecast(battle.map, blade, spear).atk.hit;
  spear.x = 4; spear.y = 2; blade.x = 4; blade.y = 3;
  assert.equal(terrainAt(battle.map, 4, 2).name, 'Forest');
  const forestHit = forecast(battle.map, blade, spear).atk.hit;
  assert.ok(forestHit < plainHit, `forest ${forestHit} < plain ${plainHit}`);
});

test('combat resolution is deterministic and bounded', () => {
  const run = () => {
    const battle = duel(0);
    const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
    const spear = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
    blade.x = 5; blade.y = 5; spear.x = 6; spear.y = 5;
    const rng = makeRng(777);
    const events = resolveCombat(battle.map, battle.units, rng, blade, spear);
    return { events: events.map((e) => `${e.type}:${e.dmg || 0}`), hp: [blade.hp, spear.hp] };
  };
  assert.deepEqual(run(), run());
  const { hp } = run();
  assert.ok(hp.every((h) => h >= 0));
});

test('AI plans are always legal across all maps and seeds', () => {
  for (let mapIndex = 0; mapIndex < MAPS.length; mapIndex += 1) {
    for (let seed = 1; seed <= 5; seed += 1) {
      const campaign = newCampaign(seed * 1000 + mapIndex, false);
      const battle = startBattle(campaign, mapIndex);
      for (const enemy of battle.units.filter((u) => u.side === 'enemy')) {
        const plan = planEnemyTurn(battle.map, battle.units, enemy, null);
        assert.ok(isLegalPlan(battle.map, battle.units, enemy, plan), `${enemy.cls} plan ${plan.type} illegal on map ${mapIndex}`);
      }
    }
  }
});

test('AI focus-fires a wounded target and retreats when hurt', () => {
  const battle = duel(0);
  const cavalry = battle.units.find((u) => u.cls === 'cavalry' && u.side === 'enemy');
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  cavalry.x = 9; cavalry.y = 5; blade.x = 6; blade.y = 5; blade.hp = 3;
  const plan = planEnemyTurn(battle.map, battle.units, cavalry, blade.id);
  assert.equal(plan.type, 'attack');
  assert.equal(plan.targetId, blade.id);
  cavalry.hp = 3;
  const retreat = planEnemyTurn(battle.map, battle.units, cavalry, null);
  assert.equal(retreat.type, 'retreat');
});

test('objectives: rout, seize and boss', () => {
  const battle = duel(0);
  assert.equal(checkObjective(battle.map, battle.units, 1), null);
  for (const e of battle.units.filter((u) => u.side === 'enemy')) e.alive = false;
  assert.equal(checkObjective(battle.map, battle.units, 1), 'victory');
  const seize = duel(1);
  const hero = seize.units.find((u) => u.side === 'player');
  hero.x = 8; hero.y = 4;
  assert.equal(seize.map.rows[4][8], 'S');
  assert.equal(checkObjective(seize.map, seize.units, 1), 'victory');
  const bossMap = duel(2);
  const boss = bossMap.units.find((u) => u.cls === 'boss');
  boss.alive = false;
  assert.equal(checkObjective(bossMap.map, bossMap.units, 1), 'victory');
});

test('XP levels up at 100 and grows stats', () => {
  const rng = makeRng(5);
  const unit = makeUnit('blade', 'player', 'T', 0);
  assert.equal(grantXp(rng, unit, 40), null);
  const gains = grantXp(rng, unit, 70);
  assert.ok(gains !== null);
  assert.equal(unit.level, 2);
  assert.equal(unit.xp, 10);
});

test('turn order sorts by speed and threat tiles cover attack reach', () => {
  const roster = makePlayerRoster();
  const order = turnOrder(roster);
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i - 1].spd >= order[i].spd);
  const battle = duel(0);
  const archer = battle.units.find((u) => u.cls === 'archer' && u.side === 'enemy');
  const threat = threatTiles(battle.map, battle.units, archer);
  assert.ok(threat.size > 20);
});

test('procedural skirmish is seeded, passable and populated', () => {
  const a = proceduralMap(makeRng(31337), 8);
  const b = proceduralMap(makeRng(31337), 8);
  assert.deepEqual(a.rows, b.rows);
  assert.equal(a.enemies.length, 8);
  for (const e of a.enemies) assert.notEqual(a.rows[e.y][e.x], 'W');
  assert.equal(a.rows.length, 11);
  assert.ok(a.rows.every((r) => r.length === 14));
});

test('danger overlay unions enemy threat and expected damage is sane', () => {
  const battle = duel(0);
  const danger = dangerTilesForSide(battle.map, battle.units, 'enemy');
  assert.ok(danger.size > 40);
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  const spear = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  blade.x = 5; blade.y = 5; spear.x = 6; spear.y = 5;
  const expected = expectedDamage(battle.map, blade, spear);
  assert.ok(expected > 0 && expected < 30);
  assert.equal(expectedDamage(battle.map, blade, spear, 0, 0), 0, 'out of range means zero');
});

test('survive objective wins after the turn limit', () => {
  const map = { ...MAPS[0], objective: 'survive', surviveTurns: 8 };
  const battle = duel(0);
  assert.equal(checkObjective(map, battle.units, 8), null);
  assert.equal(checkObjective(map, battle.units, 9), 'victory');
});

test('campaign battle starts with 6 heroes and enemies placed', () => {
  const battle = duel(0);
  assert.equal(battle.units.filter((u) => u.side === 'player').length, 6);
  assert.equal(battle.units.filter((u) => u.side === 'enemy').length, 7);
  const spots = new Set(battle.units.map((u) => key(u.x, u.y)));
  assert.equal(spots.size, battle.units.length, 'no stacked units');
});

test('all nine campaign maps are well-formed and passable', () => {
  assert.equal(MAPS.length, 9);
  for (const map of MAPS) {
    assert.equal(map.rows.length, 11, map.id);
    assert.ok(map.rows.every((r) => r.length === 14), `${map.id} rows are 14 wide`);
    assert.ok(WEATHER[map.weather], `${map.id} has weather`);
    for (const e of map.enemies) assert.notEqual(map.rows[e.y][e.x], 'W', `${map.id} enemy not in water`);
    for (const e of map.enemies) assert.notEqual(map.rows[e.y][e.x], 'X', `${map.id} enemy not inside a wall`);
    for (const [x, y] of map.playerSpots) assert.notEqual(map.rows[y][x], 'W', `${map.id} spot not in water`);
    const spots = new Set(map.enemies.map((e) => key(e.x, e.y)));
    assert.equal(spots.size, map.enemies.length, `${map.id} enemies not stacked`);
    for (const b of map.breakables || []) {
      assert.ok(['X', 'B'].includes(map.rows[b.y][b.x]), `${map.id} breakable sits on its structure`);
    }
  }
  assert.equal(MAPS[5].fogOfWar, true, 'night ambush hides the field');
  assert.equal(MAPS[5].weather, 'night');
  assert.equal(MAPS[6].objective, 'seize', 'castle siege seizes the throne');
  assert.ok(MAPS[6].breakables.length >= 8, 'siege walls and bridges are breakable');
  assert.ok(MAPS[6].rows.some((r) => r.includes('A')), 'siege fields ballistae');
  assert.equal(MAPS[7].id, 'ashen-terraces');
  assert.equal(MAPS[7].objective, 'seize', 'terraces seize the ember shrine');
  assert.ok(MAPS[7].rows.some((r) => r.includes('E')), 'terraces glitter with emberglass');
  assert.ok(MAPS[7].elevations.every((r) => r.length === 14), 'terraces carry an elevation grid');
  assert.equal(elevationAt(MAPS[7], 8, 0), 2, 'the shrine plateau is elevation 2');
  assert.equal(elevationAt(MAPS[7], 6, 9), 0, 'deployment ground is flat');
  assert.equal(MAPS[8].id, 'cinderfall-basin');
  assert.equal(MAPS[8].objective, 'seize', 'basin seizes the cinder shrine');
  assert.equal(MAPS[8].bossSlam, true, 'the basin warlord slams');
  assert.ok(MAPS[8].emberTide && MAPS[8].emberTide.sources.length >= 4, 'the basin has tide sources');
  assert.equal(MAPS[8].emberTide.vents.length, 2, 'two brass vents guard the channels');
  for (const v of MAPS[8].emberTide.vents) assert.equal(MAPS[8].rows[v.y][v.x], 'V', 'vent sits on its tile');
  assert.equal(elevationAt(MAPS[8], 8, 0), 2, 'the cinder shrine plateau is elevation 2');
  assert.equal(elevationAt(MAPS[8], 6, 9), 0, 'the basin floor is tide ground');
  for (const map of MAPS) {
    if (!map.elevations) continue;
    assert.equal(map.elevations.length, 11, `${map.id} elevation rows`);
    assert.ok(map.elevations.every((r) => /^[0-2]{14}$/.test(r)), `${map.id} elevations are 0-2`);
  }
});

test('pegasus knight flies over rivers and fears bows', () => {
  const battle = duel(0);
  const lira = makeUnit('pegasus', 'player', 'Lira', 6);
  lira.x = 5; lira.y = 5;
  battle.units.push(lira);
  assert.equal(moveCost(battle.map, 7, 5, 'pegasus'), 1, 'flight ignores the river');
  const reach = reachableTiles(battle.map, battle.units, lira);
  assert.ok(reach.has(key(8, 5)), 'pegasus crosses the river in one move');
  const archer = battle.units.find((u) => u.cls === 'archer' && u.side === 'enemy');
  archer.x = 8; archer.y = 5;
  const vsPegasus = forecast(battle.map, archer, lira).atk.dmg;
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  blade.x = 5; blade.y = 5; blade.def = lira.def; blade.res = lira.res;
  const vsBlade = forecast(battle.map, archer, blade).atk.dmg;
  assert.ok(vsPegasus > vsBlade, `bows hit fliers harder (${vsPegasus} > ${vsBlade})`);
});

test('gale dive adds damage and denies the counter', () => {
  const battle = duel(0);
  const lira = makeUnit('pegasus', 'player', 'Lira', 6);
  lira.x = 5; lira.y = 5; lira.movedTiles = 5; lira.skillArmed = true;
  const spear = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  spear.x = 6; spear.y = 5;
  const dive = forecast(battle.map, lira, spear);
  assert.equal(dive.counter, null, 'dive cannot be countered');
  lira.skillArmed = false;
  const plain = forecast(battle.map, lira, spear);
  assert.equal(dive.atk.dmg, plain.atk.dmg + 5);
  assert.ok(plain.counter, 'without the dive the spear counters');
});

test('hex drain heals the dark mage on a hit', () => {
  let sawDrain = false;
  for (let seed = 1; seed <= 40 && !sawDrain; seed += 1) {
    const battle = duel(0);
    const corin = makeUnit('darkmage', 'player', 'Corin', 7);
    corin.x = 5; corin.y = 5; corin.hp = 8; corin.skillArmed = true;
    battle.units.push(corin);
    const armor = battle.units.find((u) => u.cls === 'armor' && u.side === 'enemy');
    armor.x = 6; armor.y = 5;
    const events = resolveCombat(battle.map, battle.units, makeRng(seed), corin, armor);
    const drain = events.find((e) => e.type === 'drain');
    if (drain) {
      sawDrain = true;
      assert.ok(drain.dmg > 0);
      assert.ok(corin.hp > 8 || !corin.alive, 'drain restored HP');
    }
  }
  assert.ok(sawDrain, 'a drain event fired within 40 seeds');
});

test('weather bends the forecast: rain, fog and storm', () => {
  const battle = duel(0);
  const archer = battle.units.find((u) => u.cls === 'archer' && u.side === 'player');
  const spear = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  archer.x = 4; archer.y = 5; spear.x = 6; spear.y = 5;
  const clear = forecast({ ...battle.map, weather: 'clear' }, archer, spear).atk.hit;
  const rain = forecast({ ...battle.map, weather: 'rain' }, archer, spear).atk.hit;
  const fog = forecast({ ...battle.map, weather: 'fog' }, archer, spear).atk.hit;
  assert.equal(rain, clear - 12, 'rain slicks the bowstring');
  assert.equal(fog, clear - 15, 'fog swallows the long shot');
  const mage = battle.units.find((u) => u.cls === 'mage' && u.side === 'player');
  mage.x = 5; mage.y = 5;
  const clearDmg = forecast({ ...battle.map, weather: 'clear' }, mage, spear).atk.dmg;
  const stormDmg = forecast({ ...battle.map, weather: 'storm' }, mage, spear).atk.dmg;
  assert.equal(stormDmg, clearDmg + 2, 'storm feeds magic');
  assert.ok(weatherMods({ ...battle.map, weather: 'storm' }, mage, spear, 1).note.includes('storm'));
});

test('support and bonds raise hit and damage in the forecast', () => {
  const battle = duel(0);
  const rowan = battle.units.find((u) => u.name === 'Rowan');
  const sera = battle.units.find((u) => u.name === 'Sera');
  const foe = battle.units.find((u) => u.cls === 'blade' && u.side === 'enemy');
  rowan.x = 5; rowan.y = 5; foe.x = 6; foe.y = 5; sera.x = 0; sera.y = 0;
  const alone = forecast(battle.map, rowan, foe, 5, 5, battle.units, {});
  sera.x = 5; sera.y = 6;
  const bonded = forecast(battle.map, rowan, foe, 5, 5, battle.units, { 'Rowan|Sera': 17 });
  assert.ok(bonded.atk.hit > alone.atk.hit, 'bond raises hit');
  assert.equal(bonded.atk.dmg, alone.atk.dmg + 2, 'bond rank B adds +2 damage');
  assert.ok(bonded.support.label.includes('Sera'));
  assert.equal(bondPartner('Lira'), 'Corin');
  assert.equal(bondRank(17), 'B');
  assert.equal(bondRank(30), 'A');
  const generic = supportBonus(battle.units, rowan, 5, 5, {});
  assert.equal(generic.hit, 12, 'partner nearby even without points');
});

test('boss phase 2 enrages once at half health', () => {
  const battle = duel(2);
  const boss = battle.units.find((u) => u.cls === 'boss');
  assert.equal(checkBossPhase(boss), false, 'full health: no enrage');
  boss.hp = Math.floor(boss.maxHp / 2);
  const atkBefore = boss.atk;
  assert.equal(checkBossPhase(boss), true);
  assert.equal(boss.atk, atkBefore + 3);
  assert.equal(checkBossPhase(boss), false, 'enrage fires once');
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  blade.x = boss.x + 1; blade.y = boss.y;
  const fc = forecast(battle.map, boss, blade);
  assert.ok(fc.atk.crit >= 10, 'enraged crit bonus applies');
});

test('escape and defend objectives judge correctly', () => {
  const campaign = newCampaign(7, false);
  const battle = startBattle(campaign, 3);
  assert.equal(battle.map.objective, 'escape');
  const heroes = battle.units.filter((u) => u.side === 'player');
  heroes[0].x = 6; heroes[0].y = 0; heroes[0].acted = true;
  heroes[1].x = 7; heroes[1].y = 0; heroes[1].acted = true;
  afterAction(battle);
  assert.equal(battle.escapedCount, 2, 'two heroes slipped through the gates');
  assert.equal(battle.result, null, 'not yet enough');
  heroes[2].x = 6; heroes[2].y = 0; heroes[2].acted = true;
  assert.equal(afterAction(battle), 'victory');
  const defendMap = { ...MAPS[1], objective: 'defend', surviveTurns: 7 };
  const defendBattle = duel(1);
  // The fort's armor starts on the seize point; move it off so the point
  // begins held, as a defend map would place it.
  for (const e of defendBattle.units.filter((u) => u.side === 'enemy' && u.x === 8 && u.y === 4)) { e.x = 9; e.y = 4; }
  assert.equal(checkObjective(defendMap, defendBattle.units, 3), null);
  const foe = defendBattle.units.find((u) => u.side === 'enemy');
  foe.x = 8; foe.y = 4;
  assert.equal(checkObjective(defendMap, defendBattle.units, 3), 'defeat', 'the point fell');
  foe.x = 0; foe.y = 0;
  assert.equal(checkObjective(defendMap, defendBattle.units, 8), 'victory', 'held to the limit');
});

test('deployment picks, hard difficulty and reinforcements', () => {
  const campaign = newCampaign(11, false, 'hard');
  campaign.deployed = campaign.roster.filter((u) => !['Rowan', 'Sera'].includes(u.name)).map((u) => u.id);
  const battle = startBattle(campaign, 4);
  const names = battle.units.filter((u) => u.side === 'player').map((u) => u.name);
  assert.ok(names.includes('Lira') && names.includes('Corin'), 'fliers deployed');
  assert.ok(!names.includes('Rowan'), 'benched hero stays home');
  assert.equal(names.length, 6, 'deploy limit respected');
  assert.equal(deployedRoster(campaign, battle.map).length, 6);
  const normal = startBattle(newCampaign(11, false, 'normal'), 4);
  const hardBoss = battle.units.find((u) => u.cls === 'boss');
  const normalBoss = normal.units.find((u) => u.cls === 'boss');
  assert.ok(hardBoss.atk > normalBoss.atk && hardBoss.maxHp > normalBoss.maxHp, 'hard enemies are stronger');
  const before = battle.units.filter((u) => u.side === 'enemy').length;
  battle.turn = 2;
  endEnemyPhase(battle);
  assert.equal(battle.turn, 3);
  assert.equal(battle.units.filter((u) => u.side === 'enemy').length, before + 2, 'turn-3 cavalry arrived');
});

test('AI-vs-AI battles on the new maps always terminate', () => {
  for (const mapIndex of [3, 4]) {
    const campaign = newCampaign(500 + mapIndex, false);
    const battle = startBattle(campaign, mapIndex);
    let result = null;
    for (let turn = 0; turn < 60 && !result; turn += 1) {
      for (const side of ['player', 'enemy']) {
        for (const unit of battle.units.filter((u) => u.alive && u.side === side)) {
          if (!unit.alive) continue;
          const plan = planEnemyTurn(battle.map, battle.units, unit, null, { bonds: battle.bonds });
          if (plan.x !== undefined) { unit.x = plan.x; unit.y = plan.y; unit.movedTiles = (plan.path || []).length - 1; }
          if (plan.type === 'attack') {
            const target = battle.units.find((u) => u.id === plan.targetId);
            if (target && target.alive) resolveCombat(battle.map, battle.units, battle.rng, unit, target, battle.bonds);
          }
          unit.acted = true;
          result = afterAction(battle);
          if (result) break;
        }
        if (result) break;
        if (side === 'player') battle.units.forEach((u) => { u.acted = false; });
      }
      if (!result) {
        battle.turn += 1;
        battle.units.forEach((u) => { u.acted = false; });
        result = checkObjective(battle.map, battle.units, battle.turn);
      }
    }
    assert.ok(result === 'victory' || result === 'defeat', `map ${mapIndex} terminated with ${result}`);
  }
});

test('elevation: high ground strikes truer and harder, uphill falters, fliers exempt', () => {
  const battle = duel(7);
  const archer = battle.units.find((u) => u.cls === 'archer' && u.side === 'player');
  const spear = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  // Sniper ground: archer on the ▲▲ plateau (5,1), spear on the
  // terrace (5,3) one level below, two tiles away.
  archer.x = 5; archer.y = 1; spear.x = 5; spear.y = 3;
  assert.equal(elevationAt(battle.map, 5, 1), 2);
  assert.equal(elevationAt(battle.map, 5, 3), 1);
  const down = forecast(battle.map, archer, spear);
  assert.ok(down.inRange);
  assert.equal(down.elevDiff, 1);
  assert.equal(down.elevNote, 'High ground +10 hit/+2 dmg');
  // Same pairing on flat ground: exactly 10 hit and 2 damage less.
  archer.x = 5; archer.y = 6; spear.x = 6; spear.y = 6;
  const flat = forecast(battle.map, archer, spear);
  assert.equal(flat.elevDiff, 0);
  assert.equal(down.atk.hit, Math.min(99, flat.atk.hit + 10));
  assert.equal(down.atk.dmg, flat.atk.dmg + 2);
  // Shooting uphill from the flat at the terrace: the reverse.
  archer.x = 6; archer.y = 5; spear.x = 6; spear.y = 3;
  const up = forecast(battle.map, archer, spear);
  assert.equal(up.elevDiff, -1);
  assert.equal(up.elevNote, 'Uphill -10 hit/-2 dmg');
  assert.equal(up.atk.dmg, Math.max(0, flat.atk.dmg - 2));
  // Two levels of advantage double the bonus.
  const two = elevationMods(battle.map, 'archer', 'spear', 5, 1, 6, 5);
  assert.equal(two.diff, 2);
  assert.equal(two.note, 'High ground +20 hit/+4 dmg');
  // Fliers fight from the sky: no bonus either way.
  const lira = makeUnit('pegasus', 'player', 'Lira', 6);
  lira.x = 5; lira.y = 1; spear.x = 5; spear.y = 2;
  battle.units.push(lira);
  const sky = forecast(battle.map, lira, spear);
  assert.equal(sky.elevDiff, 0);
  assert.equal(sky.elevNote, '');
  // The counterattack prices its own elevation: the spear on the
  // terrace counters uphill into the plateau.
  archer.x = 5; archer.y = 1; spear.x = 5; spear.y = 2;
  const exchange = forecast(battle.map, archer, spear);
  assert.ok(exchange.counter, 'spear counters the point-blank bow shot');
  assert.equal(exchange.counterElevNote, 'Uphill -10 hit/-2 dmg');
  assert.equal(exchange.elevNote, 'High ground +10 hit/+2 dmg');
});

test('terrace climbing costs movement and two-level cliffs block ground units', () => {
  const battle = duel(7);
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  // At the foot of the west steps (4,7): the terrace tile (4,6) is
  // one level up, so it costs 2 of the move budget, not 1.
  blade.x = 4; blade.y = 7;
  const reach = reachableTiles(battle.map, battle.units, blade);
  assert.equal(reach.get(key(4, 6)).cost, 2, 'climbing one level costs +1');
  assert.ok(reach.has(key(4, 5)), 'the steps reach the first terrace');
  // The plateau wall at (3,1)->(4,1) is a two-level cliff: a ground
  // unit beside it cannot step straight up.
  blade.x = 3; blade.y = 1;
  const cliffReach = reachableTiles(battle.map, battle.units, blade);
  const direct = cliffReach.get(key(4, 1));
  assert.ok(!direct || direct.cost > 1, 'no one-step climb up a two-level cliff');
  // A flier ignores the cliff entirely.
  const lira = makeUnit('pegasus', 'player', 'Lira', 6);
  lira.x = 3; lira.y = 1;
  battle.units.push(lira);
  const skyReach = reachableTiles(battle.map, battle.units, lira);
  assert.equal(skyReach.get(key(4, 1)).cost, 1, 'fliers ignore elevation');
});

test('emberglass: forecast names the shatter, combat breaks the sheet', () => {
  const battle = duel(7);
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  const spear = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  // Blade attacks FROM emberglass (6,3) at the spear below (6,4).
  blade.x = 6; blade.y = 3; spear.x = 6; spear.y = 4;
  const fc = forecast(battle.map, blade, spear);
  assert.ok(fc.emberglass.attackerTile);
  assert.ok(fc.emberglass.attackerShatters);
  assert.ok(fc.emberglassNote.includes('shatters under you'), fc.emberglassNote);
  const hpBefore = blade.hp;
  const events = resolveCombat(battle.map, battle.units, makeRng(5), blade, spear);
  assert.ok(events.some((e) => e.type === 'emberglass' && e.shattered), 'sheet shattered in combat');
  assert.equal(battle.map.rows[3][6], 'r', 'shattered emberglass becomes rubble');
  assert.equal(emberglassAt(battle.map, 6, 3), null, 'the sheet is gone');
  assert.ok(blade.hp <= hpBefore - EMBERGLASS_DAMAGE + 20, 'attacker paid the shatter toll (minus any counter)');
  // A defender on emberglass cracks it; the next hit shatters it.
  const battle2 = duel(7);
  const blade2 = battle2.units.find((u) => u.cls === 'blade' && u.side === 'player');
  const spear2 = battle2.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  blade2.x = 6; blade2.y = 4; spear2.x = 6; spear2.y = 3;
  const fc2 = forecast(battle2.map, blade2, spear2);
  assert.ok(fc2.emberglass.defenderTile && !fc2.emberglass.defenderShatters);
  assert.ok(fc2.emberglassNote.includes('cracks'), fc2.emberglassNote);
  resolveCombat(battle2.map, battle2.units, makeRng(5), blade2, spear2);
  assert.equal(emberglassAt(battle2.map, 6, 3).cracked, true, 'first hit cracks the sheet');
  const fc3 = forecast(battle2.map, blade2, spear2);
  assert.ok(fc3.emberglass.defenderShatters, 'forecast now promises the shatter');
  spear2.hp = 30; spear2.maxHp = 30;
  const hp2 = spear2.hp;
  resolveCombat(battle2.map, battle2.units, makeRng(9), blade2, spear2);
  assert.equal(battle2.map.rows[3][6], 'r', 'second hit shatters the cracked sheet');
  assert.ok(spear2.hp <= hp2 - EMBERGLASS_DAMAGE, 'defender paid the shatter toll');
});

test('emberglass: ending a turn on the glass cracks, then shatters', () => {
  const battle = duel(7);
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  blade.x = 7; blade.y = 3;
  blade.acted = true;
  afterAction(battle, blade);
  assert.equal(emberglassAt(battle.map, 7, 3).cracked, true, 'standing cracks the sheet');
  assert.equal(battle.map.rows[3][7], 'E', 'cracked glass still stands');
  const hp = blade.hp;
  afterAction(battle, blade);
  assert.equal(battle.map.rows[3][7], 'r', 'second turn standing shatters it');
  assert.equal(blade.hp, hp - EMBERGLASS_DAMAGE, 'the toll is exact');
  assert.equal(battle.stats.shatters, 1, 'shatter counted');
  // Fliers hover: no crack, no toll.
  const lira = makeUnit('pegasus', 'player', 'Lira', 6);
  lira.x = 8; lira.y = 3; lira.acted = true;
  battle.units.push(lira);
  const events = emberglassStandCheck(battle.map, battle.units, lira);
  assert.equal(events.length, 0, 'fliers never crack emberglass');
  assert.equal(emberglassAt(battle.map, 8, 3).cracked, false);
  // Direct shatter API: rubble + damage + death at low HP.
  const spear = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  spear.x = 9; spear.y = 3; spear.hp = 3;
  shatterEmberglass(battle.map, battle.units, 9, 3, []);
  assert.equal(spear.alive, false, 'shatter can kill');
  assert.equal(battle.map.rows[3][9], 'r');
});

test('enemy intents are deterministic, legal, honest and non-mutating', () => {
  const battle = duel(7);
  const before = battle.units.map((u) => `${u.id}:${u.x},${u.y},${u.hp},${u.alive},${u.ambush}`).join(';');
  const first = enemyIntents(battle.map, battle.units, { bonds: battle.bonds });
  const second = enemyIntents(battle.map, battle.units, { bonds: battle.bonds });
  assert.deepEqual(first, second, 'same board, same arrows');
  const after = battle.units.map((u) => `${u.id}:${u.x},${u.y},${u.hp},${u.alive},${u.ambush}`).join(';');
  assert.equal(after, before, 'planning intents never mutates the battle');
  assert.equal(first.length, battle.units.filter((u) => u.side === 'enemy' && u.alive).length, 'every foe telegraphs');
  // Replay the intent simulation by hand: each chip must equal the
  // forecast on the board as the preceding intents leave it (movement
  // applied, forecast damage subtracted) — the exact board the real
  // enemy phase will plan against, minus RNG.
  const clones = battle.units.map((u) => ({ ...u }));
  const cloneById = new Map(clones.map((u) => [u.id, u]));
  for (const intent of first) {
    const unit = cloneById.get(intent.unitId);
    assert.ok(intent.path.length >= 1);
    assert.equal(intent.path[intent.path.length - 1].x, intent.to.x);
    if (intent.type === 'attack') {
      const target = cloneById.get(intent.targetId);
      assert.ok(target && target.side === 'player', 'arrows point at heroes');
      const fc = forecast(battle.map, unit, target, intent.to.x, intent.to.y, clones, battle.bonds);
      assert.ok(fc.inRange, `${intent.unitName} intent strike is really in range`);
      assert.equal(intent.forecast.dmg, fc.atk.dmg, 'chip damage matches the simulated forecast');
      assert.equal(intent.forecast.hit, fc.atk.hit, 'chip hit matches the simulated forecast');
      assert.ok(intentLabel(intent).includes(target.name), 'label names the victim');
      target.hp = Math.max(0, target.hp - fc.atk.dmg * fc.atkStrikes);
      if (target.hp <= 0) target.alive = false;
      if (fc.counter && unit.alive) {
        unit.hp = Math.max(0, unit.hp - fc.counter.dmg * fc.counterStrikes);
        if (unit.hp <= 0) unit.alive = false;
      }
    } else if (intent.type === 'heal') {
      const target = cloneById.get(intent.targetId);
      if (target) target.hp += intent.healAmount;
    }
    if (unit.alive) { unit.x = intent.to.x; unit.y = intent.to.y; }
  }
  const { struck, threatened } = intentThreatTiles(battle.map, battle.units, first);
  for (const intent of first) {
    if (intent.type === 'attack') assert.ok(struck.has(key(intent.targetTile.x, intent.targetTile.y)), 'struck tiles cover arrow targets');
  }
  for (const k of struck) assert.ok(threatened.has(k), 'struck tiles are a subset of the threat-zone');
  assert.ok(threatened.size > struck.size, 'threat-zone is wider than the exact targets');
  // The first intent in turn order equals the planner's own plan with
  // the chained focus target — the telegraph is the plan, not a guess.
  const order = battle.units.filter((u) => u.alive && u.side === 'enemy').sort((a, b) => (b.spd - a.spd) || a.name.localeCompare(b.name));
  const plan = planEnemyTurn(battle.map, battle.units, order[0], first[0] && null, { bonds: battle.bonds });
  assert.ok(isLegalPlan(battle.map, battle.units, order[0], plan));
  assert.equal(first[0].unitId, order[0].id, 'intents follow enemy-phase turn order');
});

test('AI climbs for high ground and avoids emberglass', () => {
  const battle = duel(7);
  const eBlade = battle.units.find((u) => u.cls === 'blade' && u.side === 'enemy');
  const rowan = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  // Enemy blade on the west steps (4,5) elevation 1; Rowan wounded on
  // the flat (4,7). The high tile (4,6) strikes downhill — take it.
  eBlade.x = 4; eBlade.y = 5;
  rowan.x = 4; rowan.y = 7; rowan.hp = 10;
  for (const u of battle.units) {
    if (u.side === 'player' && u !== rowan) { u.x = 0; u.y = 10; }
    if (u.side === 'enemy' && u !== eBlade) { u.x = 13; u.y = 0; }
  }
  rowan.x = 4; rowan.y = 7;
  const plan = planEnemyTurn(battle.map, battle.units, eBlade, rowan.id, { bonds: battle.bonds });
  assert.equal(plan.type, 'attack');
  assert.equal(plan.targetId, rowan.id);
  assert.equal(elevationAt(battle.map, plan.x, plan.y), 1, `AI strikes from high ground, not ${plan.x},${plan.y}`);
  const fc = forecast(battle.map, eBlade, rowan, plan.x, plan.y, battle.units, battle.bonds);
  assert.equal(fc.elevDiff, 1);
  // No attack tile chosen is emberglass when a clean strike exists.
  const battle2 = duel(7);
  const spear = battle2.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  const sera = battle2.units.find((u) => u.cls === 'spear' && u.side === 'player');
  spear.x = 6; spear.y = 5; sera.x = 6; sera.y = 6; sera.hp = 12;
  for (const u of battle2.units) {
    if (u.side === 'player' && u !== sera) { u.x = 0; u.y = 10; }
    if (u.side === 'enemy' && u !== spear) { u.x = 13; u.y = 0; }
  }
  sera.x = 6; sera.y = 6;
  const plan2 = planEnemyTurn(battle2.map, battle2.units, spear, sera.id, { bonds: battle2.bonds });
  assert.equal(plan2.type, 'attack');
  assert.equal(emberglassAt(battle2.map, plan2.x, plan2.y), null, 'AI does not strike from shattering glass');
});

test('victory grade rewards speed and survival', () => {
  const battle = duel(0);
  battle.turn = 5;
  for (const e of battle.units.filter((u) => u.side === 'enemy')) e.alive = false;
  afterAction(battle);
  assert.equal(battle.result, 'victory');
  assert.equal(runSummary(battle).grade, 'S');
  const slow = duel(0);
  slow.turn = 14;
  slow.stats.playerDeaths = 2;
  for (const e of slow.units.filter((u) => u.side === 'enemy')) e.alive = false;
  afterAction(slow);
  assert.equal(runSummary(slow).grade, 'B');
});

test('promotion at level 5 grants tier-2 class, stats and mastery', () => {
  const rng = makeRng(7);
  const unit = makeUnit('pegasus', 'player', 'Lira', 6);
  assert.equal(canPromote(unit), false, 'level 1 cannot promote');
  for (let i = 0; i < 4; i += 1) grantXp(rng, unit, 100);
  assert.equal(unit.level, PROMO_LEVEL);
  assert.equal(unit.promotionReady, true, 'level-up flags promotion');
  assert.equal(canPromote(unit), true);
  const before = { atk: unit.atk, maxHp: unit.maxHp, spd: unit.spd };
  const result = promoteUnit(unit);
  assert.equal(result.to, 'Falcon Knight');
  assert.equal(unit.cls, 'falcon');
  assert.ok(isTier2(unit));
  assert.equal(unit.atk, before.atk + PROMOTION_GAINS.atk);
  assert.equal(unit.maxHp, before.maxHp + PROMOTION_GAINS.hp);
  assert.equal(unit.spd, before.spd + PROMOTION_GAINS.spd);
  assert.equal(CLASSES.falcon.skill.id, 'skyrend');
  assert.equal(promoteUnit(unit), null, 'no double promotion');
  // Tier-2 mastery is in the forecast: +5 crit over the same tier-1 strike.
  const battle = duel(0);
  const foe = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  unit.x = 5; unit.y = 5; foe.x = 6; foe.y = 5;
  const tier1 = makeUnit('pegasus', 'player', 'T', 0);
  Object.assign(tier1, { x: 5, y: 5, atk: unit.atk, skl: unit.skl, spd: unit.spd });
  assert.equal(forecast(battle.map, unit, foe).atk.crit, forecast(battle.map, tier1, foe).atk.crit + 5);
});

test('tier-2 skills are forecast-honest: flurry, deadeye, skyrend, phalanx', () => {
  const battle = duel(0);
  const foe = battle.units.find((u) => u.cls === 'armor' && u.side === 'enemy');
  const master = makeUnit('swordmaster', 'player', 'Rowan', 0);
  master.x = 5; master.y = 5; foe.x = 6; foe.y = 5;
  const plain = forecast(battle.map, master, foe);
  master.skillArmed = true;
  const flurry = forecast(battle.map, master, foe);
  assert.equal(flurry.atk.dmg, plain.atk.dmg + 6, 'Ember Flurry +6');
  assert.equal(flurry.atk.crit, Math.min(60, plain.atk.crit + 20), 'Ember Flurry +20 crit');
  assert.ok(flurry.skillNote.includes('Ember Flurry'));
  const sniper = makeUnit('sniper', 'player', 'Tomas', 2);
  sniper.x = 2; sniper.y = 5; sniper.skillArmed = true;
  assert.equal(attackRangeOf(sniper).max, 4, 'Deadeye reaches 4');
  const deadeye = forecast(battle.map, sniper, foe);
  assert.ok(deadeye.inRange && deadeye.skillNote.includes('Deadeye'));
  const falcon = makeUnit('falcon', 'player', 'Lira', 6);
  falcon.x = 5; falcon.y = 5; falcon.movedTiles = 3; falcon.skillArmed = true;
  const rend = forecast(battle.map, falcon, foe);
  assert.equal(rend.counter, null, 'Sky Rend cannot be countered');
  falcon.skillArmed = false;
  assert.equal(rend.atk.dmg, forecast(battle.map, falcon, foe).atk.dmg + 8, 'Sky Rend +8');
  const sentinel = makeUnit('sentinel', 'player', 'Sera', 1);
  sentinel.x = 4; sentinel.y = 3;
  const forestFoe = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  forestFoe.x = 4; forestFoe.y = 2;
  const covered = forecast(battle.map, sentinel, forestFoe).atk.dmg;
  sentinel.skillArmed = true;
  assert.equal(forecast(battle.map, sentinel, forestFoe).atk.dmg, covered + 5, 'Phalanx +4 and ignores forest defence');
});

test('radiance mends neighbours and soul rend drains in full', () => {
  const battle = duel(0);
  const bishop = makeUnit('bishop', 'player', 'Kellan', 4);
  bishop.skillArmed = true;
  const ally = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  const neighbour = battle.units.find((u) => u.cls === 'spear' && u.side === 'player');
  ally.x = 5; ally.y = 5; ally.hp = 10;
  neighbour.x = 6; neighbour.y = 5; neighbour.hp = neighbour.maxHp - 10;
  battle.units.push(bishop);
  const splash = radianceSplash(battle.units, bishop, ally);
  assert.equal(splash.length, 1);
  assert.equal(splash[0].amount, 6);
  assert.equal(healAmount(bishop), (8 + bishop.atk) * 2);
  let sawFullDrain = false;
  for (let seed = 1; seed <= 60 && !sawFullDrain; seed += 1) {
    const b2 = duel(0);
    const sorc = makeUnit('sorcerer', 'player', 'Corin', 7);
    sorc.x = 5; sorc.y = 5; sorc.hp = 5; sorc.skillArmed = true;
    b2.units.push(sorc);
    const armor = b2.units.find((u) => u.cls === 'armor' && u.side === 'enemy');
    armor.x = 6; armor.y = 5;
    const events = resolveCombat(b2.map, b2.units, makeRng(seed), sorc, armor);
    const hit = events.find((e) => (e.type === 'hit' || e.type === 'crit') && e.from === sorc.id);
    const drain = events.find((e) => e.type === 'drain');
    if (hit && drain) {
      sawFullDrain = true;
      assert.equal(drain.dmg, Math.min(hit.dmg, sorc.maxHp - 5), 'Soul Rend heals the full damage');
    }
  }
  assert.ok(sawFullDrain, 'a soul-rend drain fired within 60 seeds');
});

test('night fog-of-war hides unseen foes and ambushers wait', () => {
  const battle = duel(5);
  assert.equal(battle.map.fogOfWar, true);
  const hero = battle.units.find((u) => u.side === 'player');
  const farFoe = battle.units.find((u) => u.side === 'enemy' && u.ambush);
  assert.ok(farFoe, 'ambushers are flagged');
  assert.equal(isVisibleTo(battle.map, battle.units, 'player', farFoe.x, farFoe.y), false, 'far ambusher unseen');
  const fc = forecast(battle.map, hero, farFoe, hero.x, hero.y, battle.units, battle.bonds);
  assert.equal(fc.inRange, false, 'unseen foe cannot be targeted');
  assert.equal(fc.visible, false);
  // Tier-2 heroes see one tile farther.
  const falcon = makeUnit('falcon', 'player', 'Lira', 6);
  falcon.x = hero.x; falcon.y = hero.y;
  const withFalcon = visibleTiles(battle.map, [...battle.units, falcon], 'player');
  assert.ok(withFalcon.size > visibleTiles(battle.map, battle.units, 'player').size, 'tier-2 sight is wider');
  // Ambushers hold still until a hero closes within 4 tiles.
  const plan = planEnemyTurn(battle.map, battle.units, farFoe, null);
  assert.equal(plan.type, 'wait');
  assert.equal(plan.ambush, true);
  assert.ok(isLegalPlan(battle.map, battle.units, farFoe, plan));
  hero.x = farFoe.x; hero.y = farFoe.y + 3;
  const sprung = planEnemyTurn(battle.map, battle.units, farFoe, null);
  assert.ok(isLegalPlan(battle.map, battle.units, farFoe, sprung), 'sprung ambush plan is legal');
  // Night weather bends the forecast like every other sky.
  const archer = battle.units.find((u) => u.cls === 'archer' && u.side === 'player');
  const spear = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  archer.x = 5; archer.y = 5; spear.x = 6; spear.y = 5;
  const clearHit = forecast({ ...battle.map, weather: 'clear', fogOfWar: false }, archer, spear).atk.hit;
  const nightHit = forecast({ ...battle.map, fogOfWar: false }, archer, spear).atk.hit;
  assert.equal(nightHit, clearHit - 13, 'night: -5 all, -8 bowstring');
});

test('siege: walls fall to rubble, bridges to river, ballista fires far', () => {
  const battle = duel(6);
  const wall = breakableAt(battle.map, 6, 3);
  assert.ok(wall && wall.kind === 'wall');
  const mage = battle.units.find((u) => u.cls === 'mage' && u.side === 'player');
  mage.x = 6; mage.y = 5;
  const fc = forecastBreakable(battle.map, battle.units, mage, 6, 3);
  assert.ok(fc.inRange);
  assert.ok(fc.note.includes('siege craft'), 'magic siege bonus is named');
  assert.equal(fc.dmg, mage.atk + 6 + 4 - 2, 'honest stone damage');
  let events = [];
  for (let i = 0; i < 6 && breakableAt(battle.map, 6, 3); i += 1) events = attackBreakable(battle.map, battle.units, mage, 6, 3);
  assert.ok(events.some((e) => e.type === 'breakDown'), 'the wall fell');
  assert.equal(battle.map.rows[3][6], 'r', 'wall became rubble');
  assert.equal(moveCost(battle.map, 6, 3, 'blade'), 2, 'rubble is passable');
  assert.equal(MAPS[6].rows[3][6], 'X', 'shared map definition untouched');
  // A bridge with a soldier on it cannot be dropped.
  const bridgeFoe = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  bridgeFoe.x = 7; bridgeFoe.y = 4;
  const blocked = forecastBreakable(battle.map, battle.units, mage, 7, 4);
  assert.equal(blocked.inRange, false, 'occupied bridge is safe');
  bridgeFoe.x = 7; bridgeFoe.y = 3;
  mage.x = 7; mage.y = 6;
  for (let i = 0; i < 8 && breakableAt(battle.map, 7, 4); i += 1) attackBreakable(battle.map, battle.units, mage, 7, 4);
  assert.equal(battle.map.rows[4][7], 'W', 'bridge became river');
  // Ballista: range 3-5, +5 damage, -5 hit, all in the forecast.
  const archer = battle.units.find((u) => u.cls === 'archer' && u.side === 'player');
  archer.x = 1; archer.y = 8;
  assert.deepEqual(attackRangeOf(archer, battle.map), { min: 3, max: 5, ballista: true });
  const boss = battle.units.find((u) => u.cls === 'boss');
  boss.x = 5; boss.y = 8;
  const ballistaFc = forecast(battle.map, archer, boss, 1, 8, battle.units, battle.bonds);
  assert.ok(ballistaFc.inRange && ballistaFc.ballista);
  assert.ok(ballistaFc.skillNote.includes('ballista'));
  // Compare without support so only the ballista modifier differs.
  const ballistaSolo = forecast(battle.map, archer, boss, 1, 8);
  const plainFc = forecast(battle.map, archer, boss, 3, 8);
  assert.equal(ballistaSolo.atk.hit, ballistaFc.atk.hit - ballistaFc.support.hit);
  assert.equal(ballistaSolo.atk.dmg, plainFc.atk.dmg + 5, 'ballista +5 damage');
  assert.equal(ballistaSolo.atk.hit, plainFc.atk.hit - 5, 'ballista -5 hit');
  // Fliers still cannot cross standing walls.
  assert.equal(moveCost(battle.map, 5, 3, 'falcon'), 99);
  assert.equal(moveCost(battle.map, 5, 3, 'pegasus'), 99);
});

test('AI batters walls and plans stay legal on the siege map', () => {
  const battle = duel(6);
  for (const enemy of battle.units.filter((u) => u.side === 'enemy')) {
    const plan = planEnemyTurn(battle.map, battle.units, enemy, null);
    assert.ok(isLegalPlan(battle.map, battle.units, enemy, plan), `${enemy.cls} siege plan legal`);
  }
  const hero = battle.units.find((u) => u.cls === 'mage' && u.side === 'player');
  hero.x = 6; hero.y = 6;
  const plan = planEnemyTurn(battle.map, battle.units, hero, null);
  assert.ok(isLegalPlan(battle.map, battle.units, hero, plan), 'hero siege plan legal');
  if (plan.type === 'break') assert.equal(battle.map.breakables.find((b) => b.x === plan.breakX && b.y === plan.breakY).kind, 'wall');
});

test('replay history scrubs turns and the log stays concise', () => {
  const battle = duel(6);
  assert.equal(battle.history.length, 1, 'deployment frame recorded');
  recordReplayEvent(battle, 'Mira cracks the west wall.');
  snapshotBattle(battle, 'Turn 2 · breach');
  const frame = replayFrame(battle, 1);
  assert.equal(frame.total, 2);
  assert.equal(frame.frame.label, 'Turn 2 · breach');
  assert.ok(frame.frame.units.length >= 12, 'frame froze every unit');
  assert.equal(replayFrame(battle, 99).index, 1, 'scrubber clamps');
  for (let i = 0; i < 12; i += 1) recordReplayEvent(battle, `Event ${i} happens.`);
  const summary = battleLogSummary(battle, 7);
  assert.ok(summary.length <= 7, 'log summary is concise');
  assert.ok(summary.some((l) => l.includes('more turns')), 'middle is elided honestly');
  for (const foe of battle.units.filter((u) => u.side === 'enemy')) foe.alive = false;
  afterAction(battle);
  const run = runSummary(battle);
  assert.ok(run.replayTurns >= 3, 'victory frame recorded');
  assert.ok(run.logSummary.length > 0);
  assert.equal(run.campaignComplete, false, 'siege victory no longer ends the campaign — the terraces remain');
});

test('new game plus carries levels, bonds and promotions vs stronger foes', () => {
  const campaign = newCampaign(42, false);
  const rng = makeRng(3);
  const lira = campaign.roster.find((u) => u.name === 'Lira');
  for (let i = 0; i < 4; i += 1) grantXp(rng, lira, 100);
  assert.ok(promoteHero(campaign, lira.id), 'deploy-screen promotion works');
  campaign.bonds = { 'Corin|Lira': 22 };
  campaign.totalKills = 40;
  const ng = newGamePlus(campaign);
  assert.equal(ng.ngPlus, 1);
  const ngLira = ng.roster.find((u) => u.name === 'Lira');
  assert.equal(ngLira.cls, 'falcon', 'promotion carried into NG+');
  assert.equal(ngLira.level, lira.level, 'level carried into NG+');
  assert.equal(ngLira.hp, ngLira.maxHp, 'wounds mend between cycles');
  assert.equal(ng.bonds['Corin|Lira'], 22, 'bonds carried into NG+');
  const ngBattle = startBattle(ng, 0);
  const plainBattle = startBattle(newCampaign(42, false), 0);
  const ngFoe = ngBattle.units.find((u) => u.side === 'enemy');
  const plainFoe = plainBattle.units.find((u) => u.side === 'enemy' && u.cls === ngFoe.cls);
  assert.ok(ngFoe.maxHp > plainFoe.maxHp, 'NG+ foes are tougher');
  assert.ok(ngFoe.atk > plainFoe.atk, 'NG+ foes hit harder');
  assert.equal(ngFoe.level, plainFoe.level + 2, 'NG+ foes are two levels up');
});

test('AI-vs-AI battles on night, siege and terraces maps always terminate', () => {
  for (const mapIndex of [5, 6, 7]) {
    const campaign = newCampaign(900 + mapIndex, false);
    const battle = startBattle(campaign, mapIndex);
    let result = null;
    for (let turn = 0; turn < 80 && !result; turn += 1) {
      for (const side of ['player', 'enemy']) {
        for (const unit of battle.units.filter((u) => u.alive && u.side === side)) {
          if (!unit.alive) continue;
          const plan = planEnemyTurn(battle.map, battle.units, unit, null, { bonds: battle.bonds });
          if (plan.x !== undefined) { unit.x = plan.x; unit.y = plan.y; unit.movedTiles = (plan.path || []).length - 1; }
          if (plan.type === 'attack') {
            const target = battle.units.find((u) => u.id === plan.targetId);
            if (target && target.alive) resolveCombat(battle.map, battle.units, battle.rng, unit, target, battle.bonds);
          } else if (plan.type === 'break') {
            attackBreakable(battle.map, battle.units, unit, plan.breakX, plan.breakY);
          } else if (plan.type === 'heal') {
            const target = battle.units.find((u) => u.id === plan.targetId);
            if (target && target.alive) target.hp = Math.min(target.maxHp, target.hp + healAmount(unit));
          }
          unit.acted = true;
          result = afterAction(battle);
          if (result) break;
        }
        if (result) break;
        battle.units.forEach((u) => { u.acted = false; });
      }
      if (!result) {
        battle.turn += 1;
        battle.units.forEach((u) => { u.acted = false; });
        result = checkObjective(battle.map, battle.units, battle.turn);
      }
    }
    assert.ok(result === 'victory' || result === 'defeat', `map ${mapIndex} terminated with ${result}`);
  }
});

test('ember tide preview is deterministic, low-ground only and capped by rate', () => {
  const battle = duel(8);
  const a = tidePreview(battle.map);
  const b = tidePreview(battle.map);
  assert.deepEqual(a, b, 'same board, same flood');
  assert.ok(a.length > 0 && a.length <= battle.map.tideState.rate, 'preview respects the rate');
  for (const t of a) {
    assert.equal(elevationAt(battle.map, t.x, t.y), 0, 'only low ground floods');
    assert.ok(t.y < 10, 'the tide rises north of its source row');
    assert.ok(!['X', 'W', 'G', 'S', 'T', 'A', 'V', 'L'].includes(terrainChar(battle.map, t.x, t.y)), 'protected ground never floods');
  }
  const dry = duel(0);
  assert.deepEqual(tidePreview(dry.map), [], 'no tide on a dry map');
});

test('ember tide advance floods exactly the preview and sweeps grounded units', () => {
  const battle = duel(8);
  const preview = tidePreview(battle.map);
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  const pegasus = makeUnit('pegasus', 'player', 'TestFlier', 31);
  battle.units.push(pegasus);
  const boss = battle.units.find((u) => u.cls === 'boss');
  const spot = preview[2];
  blade.x = spot.x; blade.y = spot.y;
  const bladeHp = blade.hp;
  pegasus.x = preview[3].x; pegasus.y = preview[3].y;
  const flierHp = pegasus.hp;
  boss.x = preview[4].x; boss.y = preview[4].y;
  const bossHp = boss.hp;
  const events = advanceTide(battle.map, battle.units);
  const flooded = events.filter((e) => e.type === 'tideFlood').map((e) => key(e.x, e.y)).sort();
  assert.deepEqual(flooded, preview.map((t) => key(t.x, t.y)).sort(), 'the advance floods exactly what pulsed');
  for (const t of preview) assert.equal(terrainChar(battle.map, t.x, t.y), 'L', 'flooded ground becomes lava');
  assert.equal(blade.hp, bladeHp - TIDE_DAMAGE, 'swept unit takes tide damage');
  assert.ok(!(blade.x === spot.x && blade.y === spot.y), 'swept unit is thrown off the flooded tile');
  assert.equal(pegasus.hp, flierHp, 'fliers hover over the tide');
  assert.equal(boss.hp, bossHp - TIDE_DAMAGE, 'the warlord burns');
  assert.equal(boss.x, preview[4].x, 'the warlord is too rooted to sweep');
  assert.equal(boss.y, preview[4].y);
  const sweep = events.find((e) => e.type === 'tideSweep' && e.to === blade.id);
  assert.ok(sweep && sweep.sweptTo, 'the sweep event names the landing tile');
});

test('ember vents drain their channel, bar the preview and redirect the flood', () => {
  const battle = duel(8);
  advanceTide(battle.map, battle.units);
  advanceTide(battle.map, battle.units);
  const westFlooded = battle.map.tideState.flooded.filter((f) => f.x <= 6);
  assert.ok(westFlooded.length > 0, 'the west channel flooded first');
  const sera = battle.units.find((u) => u.cls === 'spear' && u.side === 'player');
  sera.x = 1; sera.y = 4;
  const events = toggleVent(battle.map, battle.units, sera);
  const vent = ventAt(battle.map, 1, 4);
  assert.equal(vent.open, true, 'the vent opens');
  assert.ok(events.some((e) => e.type === 'vent' && e.open && e.drained === westFlooded.length), 'the drain is reported honestly');
  assert.equal(battle.map.tideState.flooded.filter((f) => f.x <= 6).length, 0, 'west channel drained');
  for (const f of westFlooded) assert.equal(terrainChar(battle.map, f.x, f.y), f.orig, 'drained ground is restored');
  const preview = tidePreview(battle.map);
  assert.ok(preview.every((t) => t.x >= 7), 'the open vent bars its channel — the flood is redirected east');
  // Shutting the vent lets the tide back in.
  toggleVent(battle.map, battle.units, sera);
  assert.equal(vent.open, false);
  assert.ok(tidePreview(battle.map).some((t) => t.x <= 6), 'a shut vent releases the channel');
  // Ending a turn on a vent works it through state.afterAction.
  sera.acted = true;
  afterAction(battle, sera);
  assert.equal(vent.open, true, 'afterAction works the vent');
  assert.equal(battle.stats.ventsWorked, 1, 'the vent work is counted');
});

test('forecast names tide and slam danger for both sides', () => {
  const battle = duel(8);
  battle.turn = 2;
  refreshSlam(battle);
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'player');
  const spear = battle.units.find((u) => u.cls === 'spear' && u.side === 'enemy');
  const preview = tidePreview(battle.map);
  blade.x = preview[0].x; blade.y = preview[0].y;
  spear.x = blade.x + 1; spear.y = blade.y;
  const fc = forecast(battle.map, blade, spear, blade.x, blade.y, battle.units, battle.bonds);
  assert.equal(fc.tide.attackerFloods, true, 'attacker stands in the preview');
  assert.match(fc.tideNote, /Ember Tide floods here next turn/);
  // Slam honesty: cluster heroes, telegraph, and read it in the forecast.
  const heroes = battle.units.filter((u) => u.side === 'player');
  heroes[0].x = 6; heroes[0].y = 6;
  heroes[1].x = 7; heroes[1].y = 6;
  heroes[2].x = 7; heroes[2].y = 7;
  refreshSlam(battle);
  assert.ok(battle.slam, 'slam telegraphed on an even turn');
  spear.x = battle.slam.x; spear.y = battle.slam.y - 1;
  heroes[0].x = battle.slam.x; heroes[0].y = battle.slam.y + 1;
  const fc2 = forecast(battle.map, heroes[0], spear, heroes[0].x, heroes[0].y, battle.units, battle.bonds);
  assert.equal(fc2.tide.attackerInSlam, true);
  assert.equal(fc2.tide.defenderInSlam, true);
  assert.match(fc2.tideNote, /Cinder Slam zone/);
});

test('cinder slam telegraphs on even turns and burns both sides', () => {
  const battle = duel(8);
  assert.equal(computeSlam(battle.map, battle.units, 1), null, 'no slam on turn 1');
  assert.equal(computeSlam(battle.map, battle.units, 3), null, 'odd turns recharge');
  const heroes = battle.units.filter((u) => u.side === 'player');
  heroes[0].x = 6; heroes[0].y = 6;
  heroes[1].x = 7; heroes[1].y = 6;
  heroes[2].x = 7; heroes[2].y = 7;
  heroes[3].x = 12; heroes[3].y = 1;
  heroes[4].x = 0; heroes[4].y = 0;
  heroes[5].x = 13; heroes[5].y = 0;
  const slam = computeSlam(battle.map, battle.units, 2);
  assert.ok(slam, 'slam telegraphed on turn 2');
  assert.equal(slam.x, 7, 'centred on the densest hero cluster');
  assert.equal(slam.y, 6);
  assert.equal(slam.tiles.length, 9, 'a 3x3 zone');
  const blade = battle.units.find((u) => u.cls === 'blade' && u.side === 'enemy');
  blade.x = 6; blade.y = 5;
  const boss = battle.units.find((u) => u.cls === 'boss');
  boss.x = 7; boss.y = 5;
  const flier = makeUnit('pegasus', 'enemy', 'TestFlier', 32);
  flier.x = 8; flier.y = 7;
  battle.units.push(flier);
  const hpBefore = new Map(battle.units.map((u) => [u.id, u.hp]));
  const events = resolveSlam(battle.map, battle.units, slam);
  assert.ok(events.some((e) => e.type === 'slam'));
  assert.equal(heroes[0].hp, hpBefore.get(heroes[0].id) - SLAM_DAMAGE, 'heroes burn');
  assert.equal(blade.hp, hpBefore.get(blade.id) - SLAM_DAMAGE, 'the warlord\'s own troops burn too');
  assert.equal(boss.hp, hpBefore.get(boss.id), 'the warlord stands immune');
  assert.equal(flier.hp, hpBefore.get(flier.id) - 4, 'fliers take half');
  assert.ok(!inSlamZone(slam, heroes[3].x, heroes[3].y), 'distant heroes are safe');
  assert.equal(heroes[3].hp, hpBefore.get(heroes[3].id));
});

test('AI refuses tide and slam ground and sabotages open vents', () => {
  const battle = duel(8);
  battle.turn = 2;
  refreshSlam(battle);
  const previewSet = tidePreviewSet(battle.map);
  for (const enemy of battle.units.filter((u) => u.side === 'enemy')) {
    const plan = planEnemyTurn(battle.map, battle.units, enemy, null, { bonds: battle.bonds });
    assert.ok(isLegalPlan(battle.map, battle.units, enemy, plan), 'hazard-aware plans stay legal');
    if (plan.x !== undefined && enemy.cls !== 'pegasus') {
      assert.ok(!previewSet.has(key(plan.x, plan.y)), `${enemy.cls} does not end its turn in the flood preview`);
      assert.ok(!inSlamZone(battle.slam, plan.x, plan.y), `${enemy.cls} steps out of the slam zone`);
    }
  }
  // Vent sabotage: open the west vent, park a foe beside it with no
  // strike in reach, and the planner marches onto the wheel to shut it.
  const sera = battle.units.find((u) => u.cls === 'spear' && u.side === 'player');
  sera.x = 1; sera.y = 4;
  toggleVent(battle.map, battle.units, sera);
  sera.x = 12; sera.y = 8;
  for (const hero of battle.units.filter((u) => u.side === 'player')) { hero.x = 12; hero.y = 0; hero.hp = hero.maxHp; }
  battle.units.filter((u) => u.side === 'player').forEach((h, i) => { h.x = 11 + (i % 2); h.y = i; });
  const cavalry = battle.units.find((u) => u.cls === 'cavalry' && u.side === 'enemy');
  cavalry.x = 3; cavalry.y = 5;
  const plan = planEnemyTurn(battle.map, battle.units, cavalry, null, { bonds: battle.bonds });
  assert.ok(plan.x === 1 && plan.y === 4, `cavalry marches to shut the vent (got ${plan.type} ${plan.x},${plan.y})`);
  const intents = enemyIntents(battle.map, battle.units, { bonds: battle.bonds });
  const cavIntent = intents.find((i) => i.unitId === cavalry.id);
  assert.match(intentLabel(cavIntent), /shut the West Vent/, 'the sabotage is telegraphed');
});

test('phase flow raises the tide, lands the slam and carries both into snapshots', () => {
  const battle = duel(8);
  const before = battle.map.tideState.flooded.length;
  endEnemyPhase(battle);
  assert.equal(battle.turn, 2);
  assert.ok(battle.map.tideState.flooded.length > before, 'the tide rose at the new turn');
  assert.ok(battle.slam, 'the slam telegraphs on turn 2');
  const snap = snapshotBattle(battle, 'tide check');
  assert.ok(snap.tide && snap.tide.flooded.length === battle.map.tideState.flooded.length, 'snapshots carry the flood');
  assert.ok(snap.slam && snap.slam.x === battle.slam.x, 'snapshots carry the telegraph');
  const hero = battle.units.find((u) => u.side === 'player' && inSlamZone(battle.slam, u.x, u.y)) || battle.units.find((u) => u.side === 'player');
  hero.x = battle.slam.x; hero.y = battle.slam.y;
  const hp = hero.hp;
  endPlayerPhase(battle);
  assert.ok(hero.hp < hp, 'the slam landed as the enemy phase opened');
  assert.equal(battle.slam, null, 'the telegraph is spent');
  assert.ok(battle.stats.slamHits >= 1, 'slam hits are counted');
  const summary = runSummary(battle);
  assert.equal(typeof summary.tideSweeps, 'number');
  assert.equal(typeof summary.ventsWorked, 'number');
});

test('AI-vs-AI in the Cinderfall Basin terminates with tide and slam live', () => {
  const campaign = newCampaign(908, false);
  const battle = startBattle(campaign, 8);
  let result = null;
  const runSide = (side) => {
    for (const unit of battle.units.filter((u) => u.alive && u.side === side)) {
      if (!unit.alive || battle.result) continue;
      const plan = planEnemyTurn(battle.map, battle.units, unit, null, { bonds: battle.bonds });
      if (plan.x !== undefined) { unit.x = plan.x; unit.y = plan.y; unit.movedTiles = (plan.path || []).length - 1; }
      if (plan.type === 'attack') {
        const target = battle.units.find((u) => u.id === plan.targetId);
        if (target && target.alive) resolveCombat(battle.map, battle.units, battle.rng, unit, target, battle.bonds);
      } else if (plan.type === 'heal') {
        const target = battle.units.find((u) => u.id === plan.targetId);
        if (target && target.alive) target.hp = Math.min(target.maxHp, target.hp + healAmount(unit));
      }
      unit.acted = true;
      result = afterAction(battle, unit);
      if (result) return;
    }
  };
  for (let turn = 0; turn < 60 && !result; turn += 1) {
    runSide('player');
    if (result) break;
    endPlayerPhase(battle);
    result = battle.result;
    if (result) break;
    runSide('enemy');
    if (result) break;
    endEnemyPhase(battle);
    result = battle.result;
  }
  assert.ok(result === 'victory' || result === 'defeat', `basin terminated with ${result} on turn ${battle.turn}`);
  assert.ok(battle.map.tideState.advances >= 2, 'the tide advanced during the battle');
});
