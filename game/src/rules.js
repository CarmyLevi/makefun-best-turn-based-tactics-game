// Battle rules for Ember Banner: Dijkstra movement over terrain costs,
// attack ranges, the damage forecast the player confirms against, combat
// resolution with counters and follow-up strikes, and XP/level growth.
// Pure functions over plain unit objects, so the node tests exercise the
// exact code the browser runs.

import { MAP_W, MAP_H, terrainAt, moveCost } from './maps.js';
import { classOf, weaponOf, triangleBonus, effectivenessBonus } from './classes.js';
import { rollPercent } from './rng.js';

export const key = (x, y) => `${x},${y}`;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function unitAt(units, x, y) {
  return units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

// Reachable tiles with cheapest paths. Enemies block passage entirely;
// allies may be passed through but not stopped on. Returns a Map from
// "x,y" to {cost, path} where path includes the start and the tile.
export function reachableTiles(map, units, unit) {
  const budget = classOf(unit).move;
  const best = new Map();
  const startKey = key(unit.x, unit.y);
  best.set(startKey, { cost: 0, path: [{ x: unit.x, y: unit.y }] });
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    const curEntry = best.get(key(cur.x, cur.y));
    if (!curEntry || cur.cost > curEntry.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      const step = moveCost(map, nx, ny, unit.cls);
      if (step >= 90) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const k = key(nx, ny);
      if (!best.has(k) || cost < best.get(k).cost) {
        best.set(k, { cost, path: [...curEntry.path, { x: nx, y: ny }] });
        frontier.push({ x: nx, y: ny, cost });
      }
    }
  }
  // Allies can be crossed but not shared: drop stop-tiles held by friends.
  for (const [k, entry] of [...best.entries()]) {
    const end = entry.path[entry.path.length - 1];
    const occupant = unitAt(units, end.x, end.y);
    if (occupant && occupant !== unit) best.delete(k);
  }
  return best;
}

export function attackRangeOf(unit) {
  const cls = classOf(unit);
  let max = cls.maxRange;
  if (unit.cls === 'archer' && unit.skillArmed) max = 3;
  return { min: cls.minRange, max };
}

// Tiles this unit could strike from a given position: the red overlay.
export function attackTilesFrom(unit, x, y) {
  const { min, max } = attackRangeOf(unit);
  const tiles = [];
  for (let ty = Math.max(0, y - max); ty <= Math.min(MAP_H - 1, y + max); ty += 1) {
    for (let tx = Math.max(0, x - max); tx <= Math.min(MAP_W - 1, x + max); tx += 1) {
      const d = Math.abs(tx - x) + Math.abs(ty - y);
      if (d >= min && d <= max) tiles.push({ x: tx, y: ty });
    }
  }
  return tiles;
}

// Every tile threatened if the unit moves first: reachable tiles expanded
// by weapon range, used for the danger overlay and AI exposure scoring.
export function threatTiles(map, units, unit) {
  const reach = reachableTiles(map, units, unit);
  const set = new Set();
  for (const entry of reach.values()) {
    const end = entry.path[entry.path.length - 1];
    for (const t of attackTilesFrom(unit, end.x, end.y)) set.add(key(t.x, t.y));
  }
  return set;
}

export function canAttackFrom(unit, x, y, target) {
  const d = Math.abs(target.x - x) + Math.abs(target.y - y);
  const { min, max } = attackRangeOf(unit);
  return d >= min && d <= max;
}

function strikeStats(map, attacker, defender, opts = {}) {
  const weapon = weaponOf(attacker);
  const tri = triangleBonus(classOf(attacker).weapon, classOf(defender).weapon);
  const terrain = terrainAt(map, defender.x, defender.y);
  const magic = classOf(attacker).weapon === 'tome';
  const guard = magic ? defender.res : defender.def;
  const terrainDef = opts.pierce ? 0 : terrain.def;
  let dmg = attacker.atk + weapon.might + tri.dmg + effectivenessBonus(attacker.cls, defender.cls)
    - guard - terrainDef - (defender.bulwark || 0);
  if (opts.chargeBonus) dmg += 4;
  if (opts.riposteBonus) dmg += 5;
  dmg = Math.max(0, dmg);
  const avoid = defender.spd * 2 + defender.luck + terrain.avo;
  const hit = Math.max(5, Math.min(99, weapon.hit + attacker.skl * 2 + tri.hit - avoid));
  const crit = Math.max(0, Math.min(60, weapon.crit + Math.floor(attacker.skl / 2) - defender.luck));
  return { dmg, hit, crit, tri: tri.label, terrainName: terrain.name, magic };
}

// The forecast shown before confirming: damage per strike, hit and crit
// chances, how many strikes each side gets (a 4+ speed edge doubles), and
// whether the defender can counter from this distance.
export function forecast(map, attacker, defender, fromX = attacker.x, fromY = attacker.y) {
  const dist = Math.abs(defender.x - fromX) + Math.abs(defender.y - fromY);
  const aRange = attackRangeOf(attacker);
  const inRange = dist >= aRange.min && dist <= aRange.max;
  const pierce = attacker.cls === 'spear' && attacker.skillArmed;
  const chargeBonus = attacker.cls === 'cavalry' && attacker.skillArmed && attacker.movedTiles >= 3;
  const atk = strikeStats(map, attacker, defender, { pierce, chargeBonus });
  const atkStrikes = attacker.spd - defender.spd >= 4 ? 2 : 1;
  const dRange = attackRangeOf(defender);
  const canCounter = defender.alive && classOf(defender).weapon !== 'staff'
    && dist >= dRange.min && dist <= dRange.max;
  let counter = null;
  let counterStrikes = 0;
  if (canCounter) {
    const riposteBonus = defender.cls === 'blade' && defender.skillArmed;
    const counterPierce = defender.cls === 'spear' && defender.skillArmed;
    counter = strikeStats(map, defender, attacker, { riposteBonus, pierce: counterPierce });
    counterStrikes = defender.spd - attacker.spd >= 4 ? 2 : 1;
  }
  const expected = (atk.dmg * atkStrikes * atk.hit) / 100;
  const counterExpected = counter ? (counter.dmg * counterStrikes * counter.hit) / 100 : 0;
  return {
    inRange,
    dist,
    atk,
    atkStrikes,
    counter,
    counterStrikes,
    lethal: atk.dmg * atkStrikes >= defender.hp,
    counterLethal: counter !== null && counter.dmg * counterStrikes >= attacker.hp,
    expected,
    counterExpected,
  };
}

export function healAmount(healer) {
  const base = 8 + healer.atk;
  return healer.cls === 'healer' && healer.skillArmed ? base * 2 : base;
}

// Resolve one full exchange. Returns an event list the renderer animates
// (strike, miss, crit, splash, death) and mutates HP. Order: attacker,
// counter if the defender survives and can reach, then follow-up strikes.
export function resolveCombat(map, units, rng, attacker, defender) {
  const events = [];
  const fc = forecast(map, attacker, defender);
  const strike = (who, target, stats, isCounter) => {
    if (!target.alive) return;
    if (!rollPercent(rng, stats.hit)) {
      events.push({ type: 'miss', from: who.id, to: target.id, x: target.x, y: target.y, reason: explainMiss(map, who, target) });
      return;
    }
    const crit = rollPercent(rng, stats.crit);
    const dmg = crit ? stats.dmg * 3 : stats.dmg;
    target.hp = Math.max(0, target.hp - dmg);
    events.push({ type: crit ? 'crit' : 'hit', from: who.id, to: target.id, dmg, x: target.x, y: target.y, counter: isCounter });
    if (who.cls === 'mage' && who.skillArmed && !isCounter) {
      for (const other of units) {
        if (other.alive && other.side !== who.side && other !== target && manhattan(other, target) === 1) {
          other.hp = Math.max(0, other.hp - 4);
          events.push({ type: 'splash', from: who.id, to: other.id, dmg: 4, x: other.x, y: other.y });
          if (other.hp <= 0) killUnit(other, who, events);
        }
      }
    }
    if (target.hp <= 0) killUnit(target, who, events);
  };
  strike(attacker, defender, fc.atk, false);
  if (defender.alive && fc.counter) strike(defender, attacker, fc.counter, true);
  if (attacker.alive && defender.alive && fc.atkStrikes === 2) strike(attacker, defender, fc.atk, false);
  if (attacker.alive && defender.alive && fc.counter && fc.counterStrikes === 2) strike(defender, attacker, fc.counter, true);
  if (attacker.skillArmed) attacker.skillArmed = false;
  if (defender.skillArmed && fc.counter) defender.skillArmed = false;
  return events;
}

function killUnit(unit, killer, events) {
  unit.alive = false;
  unit.hp = 0;
  if (killer) killer.kills += 1;
  events.push({ type: 'death', to: unit.id, x: unit.x, y: unit.y });
}

// Why a shot missed, in words the battle log can show: cover, speed or the
// weapon triangle. Feedback, not just a number.
export function explainMiss(map, attacker, defender) {
  const terrain = terrainAt(map, defender.x, defender.y);
  const tri = triangleBonus(classOf(attacker).weapon, classOf(defender).weapon);
  if (tri.label === 'disadvantage') return 'weapon triangle';
  if (terrain.avo >= 15) return `${terrain.name.toLowerCase()} cover`;
  if (defender.spd >= attacker.spd + 3) return 'too fast';
  return 'a near miss';
}

// XP: chip damage teaches a little, a kill teaches a lot, healing counts.
// Returns level-up stat gains when a threshold is crossed (100 XP a level,
// growth rolls on the battle RNG so replays stay honest).
export function grantXp(rng, unit, amount) {
  if (!unit.alive) return null;
  unit.xp += amount;
  if (unit.xp < 100) return null;
  unit.xp -= 100;
  unit.level += 1;
  const growth = classOf(unit).growth;
  const gains = {};
  for (const stat of ['hp', 'atk', 'def', 'res', 'spd', 'skl']) {
    if (rollPercent(rng, growth[stat])) gains[stat] = 1;
  }
  if (gains.hp) { unit.maxHp += 1; unit.hp += 1; }
  if (gains.atk) unit.atk += 1;
  if (gains.def) unit.def += 1;
  if (gains.res) unit.res += 1;
  if (gains.spd) unit.spd += 1;
  if (gains.skl) unit.skl += 1;
  return gains;
}

export function xpForCombat(attacker, defender, killed) {
  const levelGap = Math.max(0, defender.level - attacker.level);
  return killed ? 34 + levelGap * 4 : 12 + levelGap * 2;
}

// Objectives evaluated after every action.
export function checkObjective(map, units, turn) {
  const players = units.filter((u) => u.side === 'player' && u.alive);
  const enemies = units.filter((u) => u.side === 'enemy' && u.alive);
  if (players.length === 0) return 'defeat';
  if (map.objective === 'rout' && enemies.length === 0) return 'victory';
  if (map.objective === 'boss' && !enemies.some((u) => u.cls === 'boss')) return 'victory';
  if (map.objective === 'seize') {
    for (let y = 0; y < MAP_H; y += 1) {
      for (let x = 0; x < MAP_W; x += 1) {
        if (map.rows[y][x] === 'S' && players.some((u) => u.x === x && u.y === y)) return 'victory';
      }
    }
    if (enemies.length === 0) return 'victory';
  }
  if (map.objective === 'survive' && turn > (map.surviveTurns || 8)) return 'victory';
  return null;
}

// Every tile one side could strike next phase: the danger overlay the
// player toggles with T, and the exposure map the AI scores against.
export function dangerTilesForSide(map, units, side) {
  const set = new Set();
  for (const unit of units) {
    if (!unit.alive || unit.side !== side) continue;
    for (const t of threatTiles(map, units, unit)) set.add(t);
  }
  return set;
}

export function expectedDamage(map, attacker, defender, fromX = attacker.x, fromY = attacker.y) {
  const fc = forecast(map, attacker, defender, fromX, fromY);
  return fc.inRange ? fc.expected : 0;
}

// Initiative for the turn-order panel: speed first, name as a stable tiebreak.
export function turnOrder(units) {
  return units.filter((u) => u.alive).slice().sort((a, b) => (b.spd - a.spd) || a.name.localeCompare(b.name));
}
