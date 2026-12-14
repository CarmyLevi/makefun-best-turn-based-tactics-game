// Enemy AI for Ember Banner. Each enemy scores every (tile, target) pair it
// can reach: expected damage (weather, support, bonds, tier-2 skills,
// ballista fire and elevation priced in by the same forecast the player
// sees), kill bonuses, focus fire on the ally the squad already hurt,
// terrain it would end on, and the counterattack it would eat. Hurt
// enemies fall back to forts; enemy healers mend the most wounded ally
// in reach; fliers dive, hexers hunt armor, and on Hard the whole squad
// trades more boldly. Night ambushers hold still in the fog until a hero
// comes close; siege crews batter walls down when no foe is reachable
// and race for seize points. Ground units climb terraces for high
// ground and avoid ending a turn on emberglass that would shatter
// under them. On a tide map the planner reads the same Ember Tide
// preview and Cinder Slam zone the player sees: it refuses to end a
// turn where the flood arrives next turn or the slam lands, values
// high ground doubly while the tide is rising, and works the brass
// vents — heroes open shut vents to drain the flood, foes slam open
// vents shut to let it back in. Every plan it returns is legal by construction: the
// destination comes from reachableTiles and the target from the real
// attack range, which the node tests verify.
//
// The same planner drives the intent telegraphs: enemyIntents() runs
// planEnemyTurn for every living enemy in turn order over a cloned
// board, applying each plan's movement and forecast damage before
// planning the next enemy (focus fire chains exactly as the real enemy
// phase chains it). The arrows the player sees are therefore the plans
// the AI would execute if the enemy phase started now — recomputed
// live whenever the board changes, never decoration.

import { reachableTiles, forecast, forecastBreakable, healAmount, manhattan, key, dangerTilesForSide, visibleTiles, attackTilesFrom, tidePreviewSet, inSlamZone } from './rules.js';
import { terrainAt, MAP_W, MAP_H, elevationAt, emberglassAt, isFlierCls, ventAt } from './maps.js';
import { classOf, baseClassOf } from './classes.js';

export function planEnemyTurn(map, units, unit, focusId = null, opts = {}) {
  const hard = Boolean(opts.hard);
  const allFoes = units.filter((u) => u.alive && u.side !== unit.side);
  const allies = units.filter((u) => u.alive && u.side === unit.side);
  if (allFoes.length === 0) return { type: 'wait' };
  // Fog-of-war honesty: a side only plans against foes it can see. The
  // forecast enforces the same rule, so plans stay legal either way.
  const vis = visibleTiles(map, units, unit.side);
  const foes = map.fogOfWar ? allFoes.filter((f) => vis.has(key(f.x, f.y))) : allFoes;
  const reach = reachableTiles(map, units, unit);
  // The living battlefield, read exactly as the player reads it: tiles
  // the Ember Tide floods next turn, and the Cinder Slam zone landing
  // at the enemy phase. Grounded units pay dearly for ending on either.
  const tideSet = tidePreviewSet(map);
  const slam = map.slamZone || null;
  const hazardAt = (x, y) => {
    if (isFlierCls(unit.cls)) return inSlamZone(slam, x, y) ? 10 : 0;
    let h = 0;
    if (tideSet.has(key(x, y))) h += 30;
    if (inSlamZone(slam, x, y)) h += 26;
    return h;
  };
  // Vent work: ending a turn on a brass vent works its wheel. Heroes
  // open shut vents (drain + bar the flood); foes slam open vents
  // shut (let the flood back in). Worth a detour, never a death.
  const ventScore = (x, y) => {
    const vent = ventAt(map, x, y);
    if (!vent) return 0;
    if (unit.side === 'player') return vent.open ? 0 : 16;
    return vent.open ? 16 : 0;
  };

  // Ambushers lie still in the dark until a foe comes within 4 tiles
  // of them personally: the night map's first strike belongs to
  // whoever blunders into the trap.
  if (unit.ambush && map.fogOfWar) {
    const nearest = Math.min(...allFoes.map((f) => manhattan(unit, f)));
    if (nearest > 4) return { type: 'wait', ambush: true };
    unit.ambush = false;
  }
  if (foes.length === 0) {
    // Nothing visible: hold position on good ground rather than
    // wandering blind (survive maps are won by patience anyway).
    return { type: 'wait' };
  }

  if (baseClassOf(unit.cls) === 'healer') {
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
    // High ground is worth holding, and emberglass is a trap: ending
    // on intact glass cracks it, on cracked glass it shatters for 5.
    const elevHere = isFlierCls(unit.cls) ? 0 : elevationAt(map, end.x, end.y);
    const glassHere = !isFlierCls(unit.cls) ? emberglassAt(map, end.x, end.y) : null;
    const coverScore = terrain.def * 1.2 + terrain.avo / 12 + Math.max(0, terrain.heal) * 0.6 - (terrain.heal < 0 ? 14 : 0)
      + elevHere * 2.5 - (glassHere ? (glassHere.cracked ? 16 : 8) : 0)
      - hazardAt(end.x, end.y) + ventScore(end.x, end.y)
      + (tideSet.size && elevHere > 0 ? 3 : 0);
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
      if (['healer', 'mage', 'darkmage'].includes(baseClassOf(foe.cls))) score += 3;
      // A flier loves a long dive: plans that fly far and strike with
      // Gale Dive / Sky Rend armed score extra, and the dive cannot be
      // countered, which the forecast already prices in.
      if (baseClassOf(unit.cls) === 'pegasus' && entry.path.length - 1 >= 4) score += 6;
      // Hexers hunt armor and low-RES targets their hex can crack.
      if (baseClassOf(unit.cls) === 'darkmage' && baseClassOf(foe.cls) === 'armor') score += 4;
      // Bowmen on either side shoot fliers down first.
      if (baseClassOf(unit.cls) === 'archer' && baseClassOf(foe.cls) === 'pegasus') score += 5;
      // Crewing a ballista is worth marching for: +5 damage at range 5.
      if (fc.ballista) score += 7;
      // Tier-2 foes are priority targets before their mastery tells.
      if (foe.promoted) score += 2;
      // Elevation is already priced into fc.expected, but the AI also
      // values the ground itself: downhill strikes and terrace holds
      // beat flat trades, and attacking from emberglass costs 5 HP
      // when the sheet shatters — worth it only for a kill.
      score += (fc.elevDiff || 0) * 3;
      if (fc.emberglass && fc.emberglass.attackerShatters) score -= fc.lethal ? 2 : 9;
      if (fc.emberglass && fc.emberglass.defenderShatters) score += 4;
      // The ground is a weapon too: a foe standing where the tide
      // floods or the slam lands is already half-beaten — press it,
      // but never trade your own footing in the flood for the kill.
      if (fc.tide && fc.tide.defenderFloods && !isFlierCls(foe.cls)) score += 5;
      if (fc.tide && fc.tide.defenderInSlam) score += 4;
      if (fc.tide && fc.tide.attackerFloods && !isFlierCls(unit.cls)) score -= fc.lethal ? 6 : 18;
      score -= entry.cost * 0.12;
      if (!best || score > best.score) {
        best = { type: 'attack', x: end.x, y: end.y, path: entry.path, targetId: foe.id, score };
      }
    }
  }
  if (best) return best;

  // Siege craft: no foe reachable, but a wall or bridge in range gets
  // battered — defenders cut bridges, attackers breach walls. Stone
  // takes honest deterministic damage, so the plan is legal by forecast.
  const breakPlan = planBreak(map, units, unit, reach);
  if (breakPlan) return breakPlan;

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
    // Advance onto the terraces when closing: high ground next turn
    // beats flat ground now, and never loiter on emberglass.
    if (!isFlierCls(unit.cls)) {
      score += elevationAt(map, end.x, end.y) * 3;
      const glass = emberglassAt(map, end.x, end.y);
      if (glass) score -= glass.cracked ? 18 : 9;
    }
    if (danger.has(key(end.x, end.y))) score -= 6;
    // Advance out of the flood's path and out of the slam zone; a
    // vent worth working pulls the advance toward the basin rim.
    score -= hazardAt(end.x, end.y);
    score += ventScore(end.x, end.y);
    if (tideSet.size && !isFlierCls(unit.cls) && elevationAt(map, end.x, end.y) > 0) score += 3;
    // On a defend map the squad races for the golden point itself;
    // on a seize map the attacking side does the same (castle siege).
    if (map.objective === 'defend' && map.rows[end.y][end.x] === 'S') score += 40;
    if (map.objective === 'seize' && unit.side === 'player' && map.rows[end.y][end.x] === 'S') score += 60;
    if (map.objective === 'seize' && unit.side === 'player') {
      // March on the throne, not just the nearest guard.
      for (let sy = 0; sy < MAP_H; sy += 1) for (let sx = 0; sx < MAP_W; sx += 1) {
        if (map.rows[sy][sx] === 'S') score -= Math.abs(end.x - sx) + Math.abs(end.y - sy);
      }
    }
    // Ballista tiles draw crews even before a target is in range.
    if (map.rows[end.y][end.x] === 'A' && classOf(unit).weapon !== 'staff') score += 8;
    if (!advance || score > advance.score) advance = { type: 'move', x: end.x, y: end.y, path: entry.path, score };
  }
  return advance || { type: 'wait' };
}

function planHeal(map, units, unit, reach, allies) {
  const wounded = allies.filter((a) => a !== unit && a.hp < a.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  if (wounded.length === 0) return null;
  const amount = healAmount(unit);
  const tideSet = tidePreviewSet(map);
  let best = null;
  for (const entry of reach.values()) {
    const end = entry.path[entry.path.length - 1];
    for (const ally of wounded) {
      const d = manhattan(end, ally);
      if (d < 1 || d > 2) continue;
      const restored = Math.min(amount, ally.maxHp - ally.hp);
      // Mend from dry, unslammed ground when the basin offers it.
      const hazard = (!isFlierCls(unit.cls) && tideSet.has(key(end.x, end.y)) ? 24 : 0)
        + (inSlamZone(map.slamZone || null, end.x, end.y) ? 20 : 0);
      const score = restored * 3 - entry.cost * 0.2 + terrainAt(map, end.x, end.y).def - hazard;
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
    // A hurt unit retreats uphill and never onto glass that would
    // shatter under it — nor into the tide's next step or the slam.
    if (!isFlierCls(unit.cls)) {
      score += elevationAt(map, end.x, end.y) * 2;
      if (emberglassAt(map, end.x, end.y)) score -= 14;
      if (tidePreviewSet(map).has(key(end.x, end.y))) score -= 30;
    }
    if (inSlamZone(map.slamZone || null, end.x, end.y)) score -= 26;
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

// Batter the weakest reachable structure, preferring a finishing blow
// and ground the unit can strike from safely.
function planBreak(map, units, unit, reach) {
  if (!map.breakables || map.breakables.length === 0) return null;
  if (classOf(unit).weapon === 'staff') return null;
  let best = null;
  for (const entry of reach.values()) {
    const end = entry.path[entry.path.length - 1];
    for (const b of map.breakables) {
      if (b.destroyed) continue;
      // Attackers breach walls; defenders cut bridges only when a foe
      // is closing on the span (never strand their own side for fun).
      if (unit.side === 'enemy' && b.kind === 'wall') continue;
      if (unit.side === 'player' && b.kind === 'bridge') continue;
      if (unit.side === 'enemy' && b.kind === 'bridge') {
        const closing = units.some((u) => u.alive && u.side !== unit.side && Math.abs(u.x - b.x) + Math.abs(u.y - b.y) <= 3);
        if (!closing) continue;
      }
      const fc = forecastBreakable(map, units, unit, b.x, b.y, end.x, end.y);
      if (!fc || !fc.inRange) continue;
      let score = fc.dmg * 2 - entry.cost * 0.2;
      if (fc.lethal) score += 20;
      if (!best || score > best.score) best = { type: 'break', x: end.x, y: end.y, path: entry.path, breakX: b.x, breakY: b.y, score };
    }
  }
  return best;
}

export function isLegalPlan(map, units, unit, plan) {
  if (plan.type === 'wait') return true;
  const reach = reachableTiles(map, units, unit);
  if (!reach.has(key(plan.x, plan.y))) return false;
  if (plan.type === 'break') {
    const fc = forecastBreakable(map, units, unit, plan.breakX, plan.breakY, plan.x, plan.y);
    return Boolean(fc && fc.inRange);
  }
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

// ---- Intent telegraphs -------------------------------------------------
// Every living enemy's next-phase plan, computed by the very planner
// that will execute it. Enemies are planned in turn order (speed, then
// name — the order the enemy phase uses) over a cloned board: each
// plan's movement is applied and its forecast damage subtracted before
// the next enemy plans, and the focus target chains to the last unit
// struck, mirroring pickFocusTarget in the real phase. The result is
// deterministic for a given board: same board, same arrows, every run.
// Ambush flags are preserved (planning must not spring the trap), and
// the live battle is never mutated.
export function enemyIntents(map, units, opts = {}) {
  const clones = units.map((u) => ({ ...u }));
  const byId = new Map(clones.map((u) => [u.id, u]));
  const order = clones
    .filter((u) => u.alive && u.side === 'enemy')
    .sort((a, b) => (b.spd - a.spd) || a.name.localeCompare(b.name));
  let focusId = opts.focusId || pickFocusTarget(clones, null);
  const intents = [];
  for (const unit of order) {
    if (!unit.alive) continue;
    const ambushBefore = unit.ambush;
    const plan = planEnemyTurn(map, clones, unit, focusId, opts);
    unit.ambush = ambushBefore;
    const intent = {
      unitId: unit.id,
      unitName: unit.name,
      cls: unit.cls,
      type: plan.type,
      from: { x: unit.x, y: unit.y },
      to: plan.x !== undefined ? { x: plan.x, y: plan.y } : { x: unit.x, y: unit.y },
      path: plan.path ? plan.path.map((p) => ({ x: p.x, y: p.y })) : [{ x: unit.x, y: unit.y }],
      targetId: plan.targetId || null,
      targetTile: null,
      targetName: null,
      forecast: null,
      healAmount: 0,
      breakTile: plan.type === 'break' ? { x: plan.breakX, y: plan.breakY } : null,
      score: plan.score || 0,
    };
    // A plan ending on a brass vent works its wheel at turn's end —
    // telegraph that too, so a foe marching to slam your vent shut
    // is never a surprise.
    const destVent = ventAt(map, intent.to.x, intent.to.y);
    if (destVent) { intent.ventName = destVent.name; intent.ventOpen = destVent.open; }
    if (plan.type === 'attack') {
      const target = byId.get(plan.targetId);
      if (target) {
        const fc = forecast(map, unit, target, plan.x, plan.y, clones, opts.bonds || null);
        intent.targetTile = { x: target.x, y: target.y };
        intent.targetName = target.name;
        intent.forecast = {
          dmg: fc.atk.dmg, strikes: fc.atkStrikes, hit: fc.atk.hit, crit: fc.atk.crit,
          lethal: fc.lethal, expected: fc.expected, elevNote: fc.elevNote,
          counterLethal: fc.counterLethal,
          tideNote: fc.tideNote || '',
        };
        // Apply the strike deterministically (forecast damage, no RNG)
        // so later enemies plan against the board this strike creates:
        // a slain hero draws no further arrows.
        target.hp = Math.max(0, target.hp - fc.atk.dmg * fc.atkStrikes);
        if (target.hp <= 0) target.alive = false;
        else focusId = target.id;
        if (fc.counter && unit.alive) {
          unit.hp = Math.max(0, unit.hp - fc.counter.dmg * fc.counterStrikes);
          if (unit.hp <= 0) unit.alive = false;
        }
      }
    } else if (plan.type === 'heal') {
      const target = byId.get(plan.targetId);
      if (target) {
        intent.targetTile = { x: target.x, y: target.y };
        intent.targetName = target.name;
        intent.healAmount = Math.min(healAmount(unit), target.maxHp - target.hp);
        target.hp += intent.healAmount;
      }
    } else if (plan.type === 'break') {
      intent.targetTile = { x: plan.breakX, y: plan.breakY };
    }
    // Apply movement so the next enemy's reachable tiles respect the
    // tile this enemy will actually occupy.
    if (plan.x !== undefined && unit.alive) { unit.x = plan.x; unit.y = plan.y; }
    intents.push(intent);
  }
  return intents;
}

// The intent threat-zone: every tile an enemy will be able to strike
// from where its intent leaves it, plus the exact tiles its arrows
// target. This is narrower and more honest than the raw danger map —
// it shows next turn's real reach, not every hypothetical one.
export function intentThreatTiles(map, units, intents) {
  const struck = new Set();
  const threatened = new Set();
  const byId = new Map(units.map((u) => [u.id, u]));
  for (const intent of intents) {
    const unit = byId.get(intent.unitId);
    if (!unit || !unit.alive) continue;
    for (const t of attackTilesFrom(unit, intent.to.x, intent.to.y, map)) threatened.add(key(t.x, t.y));
    if (intent.type === 'attack' && intent.targetTile) struck.add(key(intent.targetTile.x, intent.targetTile.y));
  }
  return { struck, threatened };
}

// One line of intent in words, for unit cards, forecast warnings and
// the turn-order panel: "strike Rowan · 9 dmg · 82% hit".
export function intentLabel(intent) {
  if (!intent) return '';
  if (intent.type === 'attack' && intent.forecast) {
    const f = intent.forecast;
    return `strike ${intent.targetName} · ${f.dmg}${f.strikes > 1 ? ` ×${f.strikes}` : ''} dmg · ${f.hit}% hit${f.lethal ? ' · LETHAL' : ''}${f.elevNote ? ` · ${f.elevNote}` : ''}${f.tideNote ? ` · ${f.tideNote}` : ''}`;
  }
  if (intent.type === 'heal') return `heal ${intent.targetName} +${intent.healAmount}`;
  if (intent.type === 'break') return 'batter the structure';
  if (intent.type === 'retreat') return 'retreat to heal';
  if (intent.ventName) return intent.ventOpen ? `shut the ${intent.ventName}` : `work the ${intent.ventName}`;
  if (intent.type === 'move') return 'advance';
  return 'hold position';
}
