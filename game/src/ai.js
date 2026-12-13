// Enemy AI for Ember Banner. Each enemy scores every (tile, target) pair it
// can reach: expected damage (weather, support and bonds priced in by the
// same forecast the player sees), kill bonuses, focus fire on the ally the
// squad already hurt, terrain it would end on, and the counterattack it
// would eat. Hurt enemies fall back to forts; enemy healers mend the most
// wounded ally in reach; pegasus knights dive, dark mages hunt armor, and
// on Hard the whole squad trades more boldly. Every plan it returns is
// legal by construction: the destination comes from reachableTiles and the
// target from the real attack range, which the node tests verify.

import { reachableTiles, forecast, healAmount, manhattan, key, dangerTilesForSide } from './rules.js';
import { terrainAt, MAP_W, MAP_H } from './maps.js';
import { classOf } from './classes.js';

export function planEnemyTurn(map, units, unit, focusId = null, opts = {}) {
  const hard = Boolean(opts.hard);
  const foes = units.filter((u) => u.alive && u.side !== unit.side);
  const allies = units.filter((u) => u.alive && u.side === unit.side);
  if (foes.length === 0) return { type: 'wait' };
  const reach = reachableTiles(map, units, unit);

  if (unit.cls === 'healer') {
    const plan = planHeal(map, units, unit, reach, allies);
    if (plan) return plan;
  }

  // The warlord holds his peak: he only falls back when nearly dead — and
  // once enraged (phase 2) he never falls back at all.
  const retreatFrac = unit.cls === 'boss' ? (unit.phase2 ? 0 : 0.12) : 0.3;
  const hurt = retreatFrac > 0 && unit.hp <= Math.max(4, Math.floor(unit.maxHp * retreatFrac));
  if (hurt) {
    const retreat = planRetreat(map, units, unit, reach, foes);
    if (retreat) return retreat;
  }

  let best = null;
  for (const entry of reach.values()) {
    const end = entry.path[entry.path.length - 1];
    const terrain = terrainAt(map, end.x, end.y);
    const coverScore = terrain.def * 1.2 + terrain.avo / 12 + Math.max(0, terrain.heal) * 0.6 - (terrain.heal < 0 ? 14 : 0);
    for (const foe of foes) {
      const fc = forecast(map, unit, foe, end.x, end.y, units, opts.bonds || null);
      if (!fc.inRange) continue;
      let score = fc.expected * 2.2 + coverScore;
      if (fc.lethal) score += hard ? 34 : 26;
      if (foe.id === focusId) score += hard ? 13 : 9;
      score += (1 - foe.hp / foe.maxHp) * 7;
      if (fc.atk.tri === 'advantage') score += 3;
      if (fc.counter) score -= fc.counterExpected * (hard ? 1.1 : 1.6);
      if (fc.counterLethal) score -= hard ? 18 : 30;
      if (foe.cls === 'healer' || foe.cls === 'mage' || foe.cls === 'darkmage') score += 3;
      // A pegasus knight loves a long dive: plans that fly 4+ tiles and
      // strike with Gale Dive armed score extra, and the dive cannot be
      // countered, which the forecast already prices in.
      if (unit.cls === 'pegasus' && entry.path.length - 1 >= 4) score += 6;
      // Dark mages hunt armor and low-RES targets their hex can crack.
      if (unit.cls === 'darkmage' && foe.cls === 'armor') score += 4;
      // Archers on either side shoot pegasus knights down first.
      if (unit.cls === 'archer' && foe.cls === 'pegasus') score += 5;
      score -= entry.cost * 0.12;
      if (!best || score > best.score) {
        best = { type: 'attack', x: end.x, y: end.y, path: entry.path, targetId: foe.id, score };
      }
    }
  }
  if (best) return best;

  // No attack in reach: advance toward the nearest foe, ending on the
  // safest tile that still closes distance (and not inside a kill zone).
  const danger = dangerTilesForSide(map, units, foes[0].side);
  let advance = null;
  for (const entry of reach.values()) {
    const end = entry.path[entry.path.length - 1];
    const nearest = Math.min(...foes.map((f) => manhattan(end, f)));
    const terrain = terrainAt(map, end.x, end.y);
    let score = -nearest * 3 + terrain.def + terrain.avo / 15;
    if (terrain.heal < 0) score -= 16;
    if (danger.has(key(end.x, end.y))) score -= 6;
    // On a defend map the squad races for the golden point itself.
    if (map.objective === 'defend' && map.rows[end.y][end.x] === 'S') score += 40;
    if (!advance || score > advance.score) advance = { type: 'move', x: end.x, y: end.y, path: entry.path, score };
  }
  return advance || { type: 'wait' };
}

function planHeal(map, units, unit, reach, allies) {
  const wounded = allies.filter((a) => a !== unit && a.hp < a.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  if (wounded.length === 0) return null;
  const amount = healAmount(unit);
  let best = null;
  for (const entry of reach.values()) {
    const end = entry.path[entry.path.length - 1];
    for (const ally of wounded) {
      const d = manhattan(end, ally);
      if (d < 1 || d > 2) continue;
      const restored = Math.min(amount, ally.maxHp - ally.hp);
      const score = restored * 3 - entry.cost * 0.2 + terrainAt(map, end.x, end.y).def;
      if (!best || score > best.score) best = { type: 'heal', x: end.x, y: end.y, path: entry.path, targetId: ally.id, score };
    }
  }
  return best;
}

function planRetreat(map, units, unit, reach, foes) {
  let best = null;
  for (const entry of reach.values()) {
    const end = entry.path[entry.path.length - 1];
    const terrain = terrainAt(map, end.x, end.y);
    const nearest = Math.min(...foes.map((f) => manhattan(end, f)));
    let score = nearest * 2 + terrain.heal * 4 + terrain.def * 2 + terrain.avo / 10;
    if (terrain.heal > 0) score += 8;
    if (!best || score > best.score) best = { type: 'retreat', x: end.x, y: end.y, path: entry.path, score };
  }
  return best;
}

// The squad's focus target: the player unit the previous enemy hurt most,
// so later enemies pile onto the same victim instead of spreading damage.
export function pickFocusTarget(units, lastHurtId) {
  const hurt = units.find((u) => u.id === lastHurtId && u.alive);
  if (hurt) return hurt.id;
  const foes = units.filter((u) => u.alive && u.side === 'player').sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  return foes.length ? foes[0].id : null;
}

export function isLegalPlan(map, units, unit, plan) {
  if (plan.type === 'wait') return true;
  const reach = reachableTiles(map, units, unit);
  if (!reach.has(key(plan.x, plan.y))) return false;
  if (plan.type === 'attack') {
    const target = units.find((u) => u.id === plan.targetId);
    if (!target || !target.alive || target.side === unit.side) return false;
    return forecast(map, unit, target, plan.x, plan.y, units).inRange;
  }
  if (plan.type === 'heal') {
    const target = units.find((u) => u.id === plan.targetId);
    if (!target || target.side !== unit.side) return false;
    const d = manhattan({ x: plan.x, y: plan.y }, target);
    return d >= 1 && d <= 2;
  }
  return plan.x >= 0 && plan.y >= 0 && plan.x < MAP_W && plan.y < MAP_H;
}

export function moveRangeOf(unit) {
  return classOf(unit).move;
}
