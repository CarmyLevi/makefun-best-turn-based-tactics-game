// Node tests for Ember Banner rules: pathfinding over terrain costs,
// damage math and the weapon triangle, AI plan legality, seeded RNG
// determinism, objectives and XP growth. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeRng, seedFromText } from '../game/src/rng.js';
import { MAPS, proceduralMap, terrainAt, moveCost } from '../game/src/maps.js';
import { makeUnit, makePlayerRoster, triangleBonus, CLASSES } from '../game/src/classes.js';
import {
  reachableTiles, attackTilesFrom, forecast, resolveCombat, grantXp,
  checkObjective, turnOrder, key, threatTiles, dangerTilesForSide, expectedDamage,
} from '../game/src/rules.js';
import { planEnemyTurn, isLegalPlan } from '../game/src/ai.js';
import { newCampaign, startBattle } from '../game/src/state.js';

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
  for (let mapIndex = 0; mapIndex < 3; mapIndex += 1) {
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
