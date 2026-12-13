// Node tests for Ember Banner rules: pathfinding over terrain costs,
// damage math and the weapon triangle, AI plan legality, seeded RNG
// determinism, objectives and XP growth. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeRng, seedFromText } from '../game/src/rng.js';
import { MAPS, proceduralMap, terrainAt, moveCost, WEATHER } from '../game/src/maps.js';
import { makeUnit, makePlayerRoster, triangleBonus, CLASSES, bondRank, bondPartner } from '../game/src/classes.js';
import {
  reachableTiles, attackTilesFrom, forecast, resolveCombat, grantXp,
  checkObjective, turnOrder, key, threatTiles, dangerTilesForSide, expectedDamage,
  weatherMods, supportBonus, checkBossPhase,
} from '../game/src/rules.js';
import { planEnemyTurn, isLegalPlan } from '../game/src/ai.js';
import { newCampaign, startBattle, endEnemyPhase, afterAction, runSummary, deployedRoster } from '../game/src/state.js';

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

test('all five campaign maps are well-formed and passable', () => {
  assert.equal(MAPS.length, 5);
  for (const map of MAPS) {
    assert.equal(map.rows.length, 11, map.id);
    assert.ok(map.rows.every((r) => r.length === 14), `${map.id} rows are 14 wide`);
    assert.ok(WEATHER[map.weather], `${map.id} has weather`);
    for (const e of map.enemies) assert.notEqual(map.rows[e.y][e.x], 'W', `${map.id} enemy not in water`);
    for (const [x, y] of map.playerSpots) assert.notEqual(map.rows[y][x], 'W', `${map.id} spot not in water`);
    const spots = new Set(map.enemies.map((e) => key(e.x, e.y)));
    assert.equal(spots.size, map.enemies.length, `${map.id} enemies not stacked`);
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
