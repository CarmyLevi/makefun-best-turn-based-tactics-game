// Battle rules for Ember Banner: Dijkstra movement over terrain costs
// and terrace climbs, attack ranges, the damage forecast the player
// confirms against (weather, support, bonds, tier-2 skills, ballistae,
// night fog-of-war, elevation, emberglass, the Ember Tide and the
// warlord's telegraphed Cinder Slam included, nothing hidden), combat
// resolution with counters and follow-up strikes, terrain destruction
// for siege walls and bridges, emberglass shattering, the living
// Ember Tide that floods low ground one previewed step per turn and
// sweeps the units it catches, brass vents that drain and redirect
// it, the warlord's second wind, and XP/level growth with promotion
// readiness. Pure functions over plain unit objects, so the node tests
// exercise the exact code the browser runs.

import { MAP_W, MAP_H, terrainAt, terrainChar, moveCost, WEATHER, breakableAt, setTerrainChar, BREAKABLE_KINDS, isBallistaTile, elevationAt, elevationMods, isFlierCls, emberglassAt, EMBERGLASS_DAMAGE, tideStateOf, ventAt, isTideSource, floodedAt, TIDE_DAMAGE, TIDE_SWEEP_BONUS, SLAM_DAMAGE, SLAM_FLIER_DAMAGE } from './maps.js';
import { classOf, weaponOf, triangleBonus, effectivenessBonus, isMagicWeapon, bondPartner, bondKey, bondRank, baseClassOf, isTier2, siegeBonus, TIER2_CRIT, PROMO_LEVEL } from './classes.js';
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
      let step = moveCost(map, nx, ny, unit.cls);
      if (step >= 90) continue;
      // Terrace climbing: one level up costs +1 movement, a two-level
      // cliff is impassable for ground units (take the steps or fly).
      // Dropping down is free — gravity helps. Fliers ignore height.
      if (!isFlierCls(unit.cls)) {
        const climb = elevationAt(map, nx, ny) - elevationAt(map, cur.x, cur.y);
        if (climb >= 2) continue;
        if (climb === 1) step += 1;
      }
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

// Fog-of-war visibility: on a fogOfWar map a side sees tiles within
// sight radius of its living units (tier-2 heroes see one tile farther).
// Unseen foes cannot be targeted — the forecast says so plainly — and
// ambushers hold still until a hero blunders close (see ai.js).
export function sightRadiusOf(map, unit) {
  const base = (map && map.sight) || 3;
  return base + (isTier2(unit) ? 1 : 0);
}

export function visibleTiles(map, units, side) {
  const set = new Set();
  if (!map || !map.fogOfWar) {
    for (let y = 0; y < MAP_H; y += 1) for (let x = 0; x < MAP_W; x += 1) set.add(key(x, y));
    return set;
  }
  for (const unit of units) {
    if (!unit.alive || unit.side !== side) continue;
    const r = sightRadiusOf(map, unit);
    for (let ty = Math.max(0, unit.y - r); ty <= Math.min(MAP_H - 1, unit.y + r); ty += 1) {
      for (let tx = Math.max(0, unit.x - r); tx <= Math.min(MAP_W - 1, unit.x + r); tx += 1) {
        if (Math.abs(tx - unit.x) + Math.abs(ty - unit.y) <= r) set.add(key(tx, ty));
      }
    }
  }
  return set;
}

export function isVisibleTo(map, units, side, x, y) {
  if (!map || !map.fogOfWar) return true;
  return visibleTiles(map, units, side).has(key(x, y));
}

// A unit crewing a ballista tile fires the engine instead of its own
// weapon: range 3-5. Long Volley reaches 3, Deadeye reaches 4.
export function onBallista(map, unit, x = unit.x, y = unit.y) {
  return Boolean(map && isBallistaTile(map, x, y) && classOf(unit).weapon !== 'staff');
}

export function attackRangeOf(unit, map = null, x = unit.x, y = unit.y) {
  const cls = classOf(unit);
  if (onBallista(map, unit, x, y)) return { min: 3, max: 5, ballista: true };
  let max = cls.maxRange;
  const skillId = cls.skill.id;
  if (unit.skillArmed && skillId === 'volley') max = 3;
  if (unit.skillArmed && skillId === 'deadeye') max = 4;
  return { min: cls.minRange, max, ballista: false };
}

// Tiles this unit could strike from a given position: the red overlay.
export function attackTilesFrom(unit, x, y, map = null) {
  const { min, max } = attackRangeOf(unit, map, x, y);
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
    for (const t of attackTilesFrom(unit, end.x, end.y, map)) set.add(key(t.x, t.y));
  }
  return set;
}

export function canAttackFrom(unit, x, y, target, map = null) {
  const d = Math.abs(target.x - x) + Math.abs(target.y - y);
  const { min, max } = attackRangeOf(unit, map, x, y);
  return d >= min && d <= max;
}

// Weather as the forecast sees it: a hit modifier, a magic damage bonus,
// and the words the forecast card shows. Fog also deepens forest cover.
export function weatherMods(map, attacker, defender, dist) {
  const w = WEATHER[map.weather] || WEATHER.clear;
  const weapon = classOf(attacker).weapon;
  let hit = w.allHit;
  if (weapon === 'bow') hit += w.bowHit;
  if (dist > 1) hit += w.rangedHit;
  if (terrainAt(map, defender.x, defender.y).name === 'Forest') hit -= w.forestAvo;
  const dmg = isMagicWeapon(weapon) ? w.magicDmg : 0;
  const notes = [];
  if (map.weather === 'night') {
    notes.push('night gloom');
    if (weapon === 'bow') notes.push('dim bowstring');
    if (dist > 1) notes.push('dark swallows the shot');
    if (dmg) notes.push('moon-fed magic');
  } else {
    if (w.bowHit && weapon === 'bow') notes.push('rain-slick bowstring');
    if (w.rangedHit && dist > 1) notes.push('fog swallows the shot');
    if (w.allHit) notes.push('storm winds');
    if (dmg) notes.push('storm-fed magic');
  }
  return { hit, dmg, note: notes.join(', ') };
}

// Support: any ally within 2 tiles steadies the strike (+8 hit). A bonded
// partner within 2 tiles does more (+12 hit, +2 damage), and bond ranks
// C/B/A add up to +8 more hit and +1 damage. Enemies support each other
// the same way, so the forecast stays honest for both sides.
export function supportBonus(units, attacker, fromX, fromY, bonds = null) {
  if (!units) return { hit: 0, dmg: 0, label: '' };
  const partnerName = bondPartner(attacker.name);
  let allyNear = false;
  for (const other of units) {
    if (!other.alive || other === attacker || other.side !== attacker.side) continue;
    const d = Math.abs(other.x - fromX) + Math.abs(other.y - fromY);
    if (d > 2) continue;
    if (partnerName && other.name === partnerName) {
      const points = bonds ? (bonds[bondKey(attacker.name, other.name)] || 0) : 0;
      const rank = bondRank(points);
      const rankHit = rank === 'A' ? 8 : rank === 'B' ? 4 : 0;
      const rankDmg = rank === 'A' ? 1 : 0;
      return { hit: 12 + rankHit, dmg: 2 + rankDmg, label: `bond ${other.name}${rank ? ` ${rank}` : ''}` };
    }
    allyNear = true;
  }
  return allyNear ? { hit: 8, dmg: 0, label: 'ally support' } : { hit: 0, dmg: 0, label: '' };
}

function strikeStats(map, attacker, defender, opts = {}) {
  const weapon = weaponOf(attacker);
  const tri = triangleBonus(classOf(attacker).weapon, classOf(defender).weapon);
  const fromX = opts.fromX !== undefined ? opts.fromX : attacker.x;
  const fromY = opts.fromY !== undefined ? opts.fromY : attacker.y;
  const toX = opts.toX !== undefined ? opts.toX : defender.x;
  const toY = opts.toY !== undefined ? opts.toY : defender.y;
  const terrain = terrainAt(map, toX, toY);
  const magic = isMagicWeapon(classOf(attacker).weapon);
  const guard = magic ? defender.res : defender.def;
  const terrainDef = opts.pierce ? 0 : terrain.def;
  const dist = opts.dist !== undefined ? opts.dist : manhattan(attacker, defender);
  const weather = weatherMods(map, attacker, defender, dist);
  // Elevation: high ground +10 hit/+2 dmg per level, uphill the reverse,
  // fliers exempt on both sides (see maps.elevationMods).
  const elev = elevationMods(map, attacker.cls, defender.cls, fromX, fromY, toX, toY);
  const support = opts.support || { hit: 0, dmg: 0 };
  const skillId = classOf(attacker).skill.id;
  const armed = Boolean(attacker.skillArmed) && !opts.isCounterSkillSpent;
  let dmg = attacker.atk + weapon.might + tri.dmg + effectivenessBonus(attacker.cls, defender.cls)
    - guard - terrainDef - (defender.bulwark || 0) + weather.dmg + support.dmg;
  if (opts.chargeBonus) dmg += skillId === 'crusade' ? 7 : 4;
  if (opts.riposteBonus) dmg += 5;
  if (opts.diveBonus) dmg += skillId === 'skyrend' ? 8 : 5;
  if (armed && skillId === 'flurry' && !opts.isCounter) dmg += 6;
  if (armed && skillId === 'phalanx' && !opts.isCounter) dmg += 4;
  if (armed && skillId === 'inferno' && !opts.isCounter) dmg += 3;
  if (armed && skillId === 'soulrend' && !opts.isCounter) dmg += 3;
  if (opts.ballista) dmg += 5;
  dmg += elev.dmg;
  dmg = Math.max(0, dmg);
  const avoid = defender.spd * 2 + defender.luck + terrain.avo;
  let hitBonus = elev.hit;
  if (armed && skillId === 'deadeye' && !opts.isCounter) hitBonus += 15;
  if (opts.ballista) hitBonus -= 5;
  const hit = Math.max(5, Math.min(99, weapon.hit + attacker.skl * 2 + tri.hit + weather.hit + support.hit + hitBonus - avoid));
  let crit = weapon.crit + Math.floor(attacker.skl / 2) - defender.luck;
  if (attacker.cls === 'boss' && attacker.phase2) crit += 10;
  if (isTier2(attacker)) crit += TIER2_CRIT;
  if (armed && skillId === 'flurry' && !opts.isCounter) crit += 20;
  if (armed && skillId === 'deadeye' && !opts.isCounter) crit += 20;
  crit = Math.max(0, Math.min(60, crit));
  return {
    dmg, hit, crit, tri: tri.label, terrainName: terrain.name, magic,
    weatherNote: weather.note, tier2: isTier2(attacker), ballista: Boolean(opts.ballista),
    elevDiff: elev.diff, elevNote: elev.note, attackerElev: elev.attackerElev, defenderElev: elev.defenderElev,
  };
}

// The forecast shown before confirming: damage per strike, hit and crit
// chances, how many strikes each side gets (a 4+ speed edge doubles), and
// whether the defender can counter from this distance. Weather, support,
// bonds, tier-2 mastery and skills, ballista fire and night fog-of-war
// visibility are folded in and named, so the card never lies. On a
// fog-of-war map an unseen defender is simply not in range.
export function forecast(map, attacker, defender, fromX = attacker.x, fromY = attacker.y, units = null, bonds = null) {
  const dist = Math.abs(defender.x - fromX) + Math.abs(defender.y - fromY);
  const aRange = attackRangeOf(attacker, map, fromX, fromY);
  const ballista = Boolean(aRange.ballista);
  const visible = !units || isVisibleTo(map, units, attacker.side, defender.x, defender.y);
  const inRange = visible && dist >= aRange.min && dist <= aRange.max;
  const aSkill = classOf(attacker).skill.id;
  const pierce = attacker.skillArmed && (aSkill === 'pierce' || aSkill === 'phalanx');
  const chargeBonus = attacker.skillArmed && (aSkill === 'charge' || aSkill === 'crusade') && attacker.movedTiles >= 3;
  const diveBonus = attacker.skillArmed && ((aSkill === 'dive' && attacker.movedTiles >= 4) || (aSkill === 'skyrend' && attacker.movedTiles >= 3));
  const support = supportBonus(units, attacker, fromX, fromY, bonds);
  const atk = strikeStats(map, attacker, defender, { pierce, chargeBonus, diveBonus, support, dist, ballista, fromX, fromY, toX: defender.x, toY: defender.y });
  const atkStrikes = attacker.spd - defender.spd >= 4 ? 2 : 1;
  const dRange = attackRangeOf(defender, map, defender.x, defender.y);
  const counterBallista = Boolean(dRange.ballista);
  const canCounter = defender.alive && classOf(defender).weapon !== 'staff' && !diveBonus
    && dist >= dRange.min && dist <= dRange.max;
  let counter = null;
  let counterStrikes = 0;
  if (canCounter) {
    const dSkill = classOf(defender).skill.id;
    const riposteBonus = dSkill === 'riposte' && defender.skillArmed;
    const counterPierce = defender.skillArmed && (dSkill === 'pierce' || dSkill === 'phalanx');
    const counterSupport = supportBonus(units, defender, defender.x, defender.y, bonds);
    counter = strikeStats(map, defender, attacker, { riposteBonus, pierce: counterPierce, support: counterSupport, dist, isCounter: true, ballista: counterBallista, fromX: defender.x, fromY: defender.y, toX: fromX, toY: fromY });
    counterStrikes = defender.spd - attacker.spd >= 4 ? 2 : 1;
  }
  const expected = (atk.dmg * atkStrikes * atk.hit) / 100;
  const counterExpected = counter ? (counter.dmg * counterStrikes * counter.hit) / 100 : 0;
  const skillNotes = [];
  if (ballista) skillNotes.push('ballista +5 dmg, -5 hit');
  if (isTier2(attacker)) skillNotes.push(`tier-2 mastery +${TIER2_CRIT} crit`);
  if (attacker.skillArmed && aSkill === 'flurry') skillNotes.push('Ember Flurry +6 dmg, +20 crit');
  if (attacker.skillArmed && aSkill === 'phalanx') skillNotes.push('Phalanx +4, ignores terrain defence');
  if (attacker.skillArmed && aSkill === 'deadeye') skillNotes.push('Deadeye +15 hit, +20 crit');
  if (attacker.skillArmed && aSkill === 'inferno') skillNotes.push('Inferno +3, splash 7');
  if (attacker.skillArmed && aSkill === 'soulrend') skillNotes.push('Soul Rend +3, drains full damage');
  if (chargeBonus && aSkill === 'crusade') skillNotes.push('Crusade Charge +7, heals 4');
  if (diveBonus && aSkill === 'skyrend') skillNotes.push('Sky Rend +8');
  if (!visible) skillNotes.push('hidden by night fog — move closer to see');
  // Emberglass, priced in before you commit: attacking from a sheet
  // shatters it under you (5 damage, tile becomes rubble); a defender
  // standing on a sheet cracks it, and a cracked sheet shatters.
  const glassAtk = emberglassAt(map, fromX, fromY);
  const glassDef = emberglassAt(map, defender.x, defender.y);
  const emberglassNotes = [];
  if (glassAtk) emberglassNotes.push(`Emberglass shatters under you: -${EMBERGLASS_DAMAGE} HP, tile → rubble`);
  if (glassDef && glassDef.cracked) emberglassNotes.push(`Cracked emberglass shatters: foe -${EMBERGLASS_DAMAGE} HP`);
  else if (glassDef) emberglassNotes.push('Emberglass under foe cracks → shatters -5 HP');
  // The Ember Tide and the Cinder Slam, priced in before you commit:
  // standing where the tide floods next turn costs TIDE_DAMAGE and a
  // sweep; standing in the slam zone costs SLAM_DAMAGE at the enemy
  // phase. Fliers hover over the tide and take half the slam.
  const preview = tidePreview(map);
  const atkFloods = preview.some((t) => t.x === fromX && t.y === fromY);
  const defFloods = preview.some((t) => t.x === defender.x && t.y === defender.y);
  const slam = map.slamZone || null;
  const atkSlam = inSlamZone(slam, fromX, fromY);
  const defSlam = inSlamZone(slam, defender.x, defender.y);
  const tideNotes = [];
  if (atkFloods && !isFlierCls(attacker.cls)) tideNotes.push(`⚠ Ember Tide floods here next turn: -${TIDE_DAMAGE} HP + swept`);
  if (defFloods && !isFlierCls(defender.cls)) tideNotes.push(`Ember Tide floods foe next turn: -${TIDE_DAMAGE} HP + swept`);
  if (atkSlam) tideNotes.push(`⚠ Cinder Slam zone: -${isFlierCls(attacker.cls) ? SLAM_FLIER_DAMAGE : SLAM_DAMAGE} HP at enemy phase`);
  if (defSlam && defender.cls !== 'boss') tideNotes.push(`Foe stands in the Cinder Slam zone: -${isFlierCls(defender.cls) ? SLAM_FLIER_DAMAGE : SLAM_DAMAGE} HP`);
  return {
    inRange,
    visible,
    dist,
    atk,
    atkStrikes,
    counter,
    counterStrikes,
    lethal: atk.dmg * atkStrikes >= defender.hp,
    counterLethal: counter !== null && counter.dmg * counterStrikes >= attacker.hp,
    expected,
    counterExpected,
    support,
    diveBonus,
    ballista,
    skillNote: skillNotes.join(' · '),
    weatherNote: atk.weatherNote,
    elevNote: atk.elevNote,
    elevDiff: atk.elevDiff,
    attackerElev: atk.attackerElev,
    defenderElev: atk.defenderElev,
    counterElevNote: counter ? counter.elevNote : '',
    emberglass: {
      attackerTile: Boolean(glassAtk),
      defenderTile: Boolean(glassDef),
      defenderCracked: Boolean(glassDef && glassDef.cracked),
      damage: EMBERGLASS_DAMAGE,
      attackerShatters: Boolean(glassAtk),
      defenderShatters: Boolean(glassDef && glassDef.cracked),
    },
    emberglassNote: emberglassNotes.join(' · '),
    tide: {
      active: Boolean(tideStateOf(map)),
      attackerFloods: atkFloods,
      defenderFloods: defFloods,
      attackerInSlam: atkSlam,
      defenderInSlam: defSlam,
      previewCount: preview.length,
      damage: TIDE_DAMAGE,
      slamDamage: SLAM_DAMAGE,
    },
    tideNote: tideNotes.join(' · '),
    bossPhase2: defender.cls === 'boss' && defender.phase2,
  };
}

// Terrain destruction: battering a wall or bridge. Damage is honest and
// deterministic (no hit roll against stone): attack + weapon might +
// siege craft - the structure's defence, at least 1. Magic cracks stone
// for +4, heavy axes +2. A bridge with a unit standing on it cannot be
// targeted — you cannot drop the span from under a soldier.
export function forecastBreakable(map, units, attacker, x, y, fromX = attacker.x, fromY = attacker.y) {
  const target = breakableAt(map, x, y);
  if (!target) return null;
  const dist = Math.abs(x - fromX) + Math.abs(y - fromY);
  const range = attackRangeOf(attacker, map, fromX, fromY);
  const occupied = units ? Boolean(unitAt(units, x, y)) : false;
  const kind = BREAKABLE_KINDS[target.kind];
  const dmg = Math.max(1, attacker.atk + weaponOf(attacker).might + siegeBonus(attacker.cls) - kind.def);
  const visible = !units || isVisibleTo(map, units, attacker.side, x, y);
  return {
    target, dist, dmg, hp: target.hp, maxHp: target.maxHp,
    inRange: visible && !occupied && dist >= range.min && dist <= range.max,
    occupied, visible, ballista: Boolean(range.ballista),
    lethal: dmg >= target.hp, name: kind.name,
    note: siegeBonus(attacker.cls) ? `siege craft +${siegeBonus(attacker.cls)}` : '',
  };
}

// Apply one battering strike. Returns events for the renderer/log:
// breakHit always, breakDown when the structure falls and the ground
// itself changes (wall -> rubble, bridge -> river).
export function attackBreakable(map, units, attacker, x, y) {
  const fc = forecastBreakable(map, units, attacker, x, y);
  if (!fc || !fc.inRange) return [];
  const target = fc.target;
  target.hp = Math.max(0, target.hp - fc.dmg);
  const events = [{ type: 'breakHit', from: attacker.id, x, y, dmg: fc.dmg, hp: target.hp, name: fc.name }];
  if (target.hp <= 0) {
    target.destroyed = true;
    setTerrainChar(map, x, y, BREAKABLE_KINDS[target.kind].becomes);
    events.push({ type: 'breakDown', from: attacker.id, x, y, name: fc.name, becomes: BREAKABLE_KINDS[target.kind].becomes });
  }
  if (attacker.skillArmed) attacker.skillArmed = false;
  return events;
}

export function healAmount(healer) {
  const base = 8 + healer.atk;
  const skillId = classOf(healer).skill.id;
  return healer.skillArmed && (skillId === 'mend' || skillId === 'radiance') ? base * 2 : base;
}

// Radiance (bishop): the mended ally's neighbours are mended too.
// Returns [{unit, amount}] for living allies beside the target.
export function radianceSplash(units, healer, target) {
  if (!healer.skillArmed || classOf(healer).skill.id !== 'radiance') return [];
  const out = [];
  for (const other of units) {
    if (!other.alive || other.side !== healer.side || other === target || other === healer) continue;
    if (manhattan(other, target) !== 1) continue;
    const amount = Math.min(6, other.maxHp - other.hp);
    if (amount > 0) out.push({ unit: other, amount });
  }
  return out;
}

// The warlord's second wind: at half health Malachar enrages once —
// +3 attack, +2 speed, +10 crit — and never retreats again.
export function checkBossPhase(unit) {
  if (!unit || unit.cls !== 'boss' || !unit.alive || unit.phase2) return false;
  if (unit.hp > Math.floor(unit.maxHp / 2)) return false;
  unit.phase2 = true;
  unit.atk += 3;
  unit.spd += 2;
  return true;
}

// Emberglass: volcanic glass that cannot bear a fight. Attacking from
// a sheet shatters it under the attacker after the exchange; being
// struck on a sheet cracks it; a cracked sheet shatters on the next
// hit or when a unit ends its turn standing on it. Shattering deals
// EMBERGLASS_DAMAGE to the unit on the tile and turns the tile to
// rubble. Fliers hover above the glass and never crack it.
export function shatterEmberglass(map, units, x, y, events = []) {
  const glass = emberglassAt(map, x, y);
  if (!glass) return events;
  glass.shattered = true;
  setTerrainChar(map, x, y, 'r');
  const unit = units ? unitAt(units, x, y) : null;
  let dmg = 0;
  if (unit && unit.alive && !isFlierCls(unit.cls)) {
    dmg = Math.min(EMBERGLASS_DAMAGE, unit.hp);
    unit.hp = Math.max(0, unit.hp - EMBERGLASS_DAMAGE);
  }
  events.push({ type: 'emberglass', x, y, to: unit ? unit.id : null, dmg, shattered: true });
  if (unit && unit.hp <= 0 && unit.alive) killUnit(unit, null, events);
  return events;
}

export function crackEmberglass(map, x, y, events = []) {
  const glass = emberglassAt(map, x, y);
  if (!glass || glass.cracked) return events;
  glass.cracked = true;
  events.push({ type: 'emberglass', x, y, to: null, dmg: 0, shattered: false, cracked: true });
  return events;
}

// A unit ending its turn on emberglass: intact glass cracks under its
// weight; cracked glass gives way. Called by state.afterAction and the
// enemy-phase driver so both sides obey the same ground.
export function emberglassStandCheck(map, units, unit) {
  const events = [];
  if (!unit || !unit.alive || isFlierCls(unit.cls)) return events;
  const glass = emberglassAt(map, unit.x, unit.y);
  if (!glass) return events;
  if (glass.cracked) return shatterEmberglass(map, units, unit.x, unit.y, events);
  return crackEmberglass(map, unit.x, unit.y, events);
}

// After a combat exchange: the attacker's sheet shatters outright
// (recoil and footwork are too much for glass), the defender's sheet
// cracks — or shatters if it was already cracked.
export function emberglassAfterCombat(map, units, attacker, defender) {
  const events = [];
  if (attacker && attacker.alive && !isFlierCls(attacker.cls) && emberglassAt(map, attacker.x, attacker.y)) {
    shatterEmberglass(map, units, attacker.x, attacker.y, events);
  }
  if (defender && defender.alive && !isFlierCls(defender.cls)) {
    const glass = emberglassAt(map, defender.x, defender.y);
    if (glass) {
      if (glass.cracked) shatterEmberglass(map, units, defender.x, defender.y, events);
      else crackEmberglass(map, defender.x, defender.y, events);
    }
  }
  return events;
}

// ---- The Ember Tide -------------------------------------------------
// A living flood of molten ember. Every turn it claims up to `rate`
// new tiles: the low-ground (elevation 0) neighbours of its sources
// and flooded tiles, southernmost first, skipping ground it cannot
// take (walls, rivers, gates, forts, seize points, ballistae, vents,
// high ground) and skipping any channel an open vent protects — so
// opening a vent visibly redirects the flood to the other side. The
// preview is computed by the same function the advance uses, so what
// pulses on the board is exactly what floods at the next turn start.
const TIDE_BLOCKED = new Set(['X', 'W', 'G', 'S', 'T', 'A', 'V', 'L']);

export function tidePreview(map) {
  const tide = tideStateOf(map);
  if (!tide) return [];
  // The tide rises north from its source row: it never spreads
  // sideways along the row it springs from.
  const sourceY = Math.min(...tide.sources.map((s) => s.y));
  const wet = new Set();
  for (const s of tide.sources) wet.add(key(s.x, s.y));
  for (const f of tide.flooded) wet.add(key(f.x, f.y));
  const candidates = [];
  const seen = new Set();
  for (const k of wet) {
    const [wx, wy] = k.split(',').map(Number);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = wx + dx;
      const y = wy + dy;
      if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
      const ck = key(x, y);
      if (wet.has(ck) || seen.has(ck)) continue;
      seen.add(ck);
      if (y >= sourceY) continue;
      if (elevationAt(map, x, y) > 0) continue;
      if (TIDE_BLOCKED.has(terrainChar(map, x, y))) continue;
      if (breakableAt(map, x, y)) continue;
      // An open vent bars its whole channel: the flood must go around.
      if (tide.vents.some((v) => v.open && x >= v.zone.x0 && x <= v.zone.x1)) continue;
      candidates.push({ x, y });
    }
  }
  candidates.sort((a, b) => (b.y - a.y) || (a.x - b.x));
  return candidates.slice(0, tide.rate);
}

export function tidePreviewSet(map) {
  return new Set(tidePreview(map).map((t) => key(t.x, t.y)));
}

export function inTidePreview(map, x, y) {
  return tidePreview(map).some((t) => t.x === x && t.y === y);
}

// Where a swept unit lands: one tile away from the flow (the tide
// rises from the south, so the sweep throws units north first), onto
// passable, unoccupied, unflooded ground. Being thrown uphill is
// allowed — the wave does not care about terrace steps.
function sweepDestination(map, units, unit) {
  const tries = [[0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0], [0, 1]];
  for (const [dx, dy] of tries) {
    const x = unit.x + dx;
    const y = unit.y + dy;
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
    const ch = terrainChar(map, x, y);
    if (ch === 'X' || ch === 'W' || ch === 'L') continue;
    if (isTideSource(map, x, y) || floodedAt(map, x, y)) continue;
    if (unitAt(units, x, y)) continue;
    return { x, y };
  }
  return null;
}

// Advance the tide one step: flood the previewed tiles (emberglass
// under the flood is lost with the sheet), then sweep every grounded
// unit caught standing on them. Returns events for the renderer/log:
// tideFlood per tile, tideSweep per unit hurt. The warlord takes the
// burn but is too rooted to be swept.
export function advanceTide(map, units) {
  const tide = tideStateOf(map);
  if (!tide) return [];
  const events = [];
  const tiles = tidePreview(map);
  tide.advances += 1;
  for (const t of tiles) {
    const orig = terrainChar(map, t.x, t.y);
    const glass = emberglassAt(map, t.x, t.y);
    if (glass) glass.shattered = true;
    tide.flooded.push({ x: t.x, y: t.y, orig });
    setTerrainChar(map, t.x, t.y, 'L');
    events.push({ type: 'tideFlood', x: t.x, y: t.y, orig });
  }
  for (const t of tiles) {
    const unit = unitAt(units, t.x, t.y);
    if (!unit || !unit.alive || isFlierCls(unit.cls)) continue;
    let dmg = TIDE_DAMAGE;
    let sweptTo = null;
    if (unit.cls !== 'boss') {
      sweptTo = sweepDestination(map, units, unit);
      if (sweptTo) { unit.x = sweptTo.x; unit.y = sweptTo.y; }
      else dmg += TIDE_SWEEP_BONUS;
    }
    dmg = Math.min(dmg, unit.hp);
    unit.hp = Math.max(0, unit.hp - dmg);
    events.push({ type: 'tideSweep', x: t.x, y: t.y, to: unit.id, dmg, sweptTo, anchored: unit.cls === 'boss' });
    if (unit.hp <= 0 && unit.alive) killUnit(unit, null, events);
  }
  return events;
}

// Work a brass vent: open vents drain their channel (flooded tiles
// return to the ground they covered) and bar the tide from it while
// open; shutting a vent lets the flood back in. Returns events, or an
// empty list when the unit is not standing on a vent.
export function toggleVent(map, units, unit) {
  if (!unit || !unit.alive) return [];
  const vent = ventAt(map, unit.x, unit.y);
  if (!vent) return [];
  const tide = tideStateOf(map);
  vent.open = !vent.open;
  const events = [{ type: 'vent', x: vent.x, y: vent.y, name: vent.name, open: vent.open, by: unit.id, drained: 0 }];
  if (vent.open) {
    const keep = [];
    for (const f of tide.flooded) {
      if (f.x >= vent.zone.x0 && f.x <= vent.zone.x1) {
        setTerrainChar(map, f.x, f.y, f.orig);
        events[0].drained += 1;
        events.push({ type: 'tideDrain', x: f.x, y: f.y, orig: f.orig });
      } else keep.push(f);
    }
    tide.flooded = keep;
  }
  return events;
}

// ---- The Cinder Slam -------------------------------------------------
// Every second turn the warlord telegraphs a Cinder Slam: a 3×3 zone
// centred on the densest cluster of heroes (ties break toward the
// boss, then north-west). The zone is drawn all player phase and
// named in every forecast; at the enemy phase it lands for
// SLAM_DAMAGE (fliers take half) and throws grounded units one tile
// outward. It burns the warlord's own troops too — baiting a foe into
// the zone is a real tactic, and the AI knows to step out.
export function slamTilesAt(cx, cy) {
  const tiles = [];
  for (let y = cy - 1; y <= cy + 1; y += 1) {
    for (let x = cx - 1; x <= cx + 1; x += 1) {
      if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) tiles.push({ x, y });
    }
  }
  return tiles;
}

export function computeSlam(map, units, turn) {
  if (!map || !map.bossSlam) return null;
  const boss = units.find((u) => u.alive && u.cls === 'boss');
  if (!boss) return null;
  if (turn < 2 || turn % 2 !== 0) return null;
  const heroes = units.filter((u) => u.alive && u.side === 'player');
  if (!heroes.length) return null;
  let best = null;
  for (const h of heroes) {
    const tiles = slamTilesAt(h.x, h.y);
    const count = heroes.filter((o) => tiles.some((t) => t.x === o.x && t.y === o.y)).length;
    const dist = Math.abs(h.x - boss.x) + Math.abs(h.y - boss.y);
    const score = count * 100 - dist;
    if (!best || score > best.score || (score === best.score && (h.y < best.y || (h.y === best.y && h.x < best.x)))) {
      best = { x: h.x, y: h.y, score, count };
    }
  }
  return { x: best.x, y: best.y, tiles: slamTilesAt(best.x, best.y), damage: SLAM_DAMAGE, turn, bossId: boss.id };
}

export function inSlamZone(slam, x, y) {
  return Boolean(slam && slam.tiles.some((t) => t.x === x && t.y === y));
}

export function resolveSlam(map, units, slam) {
  if (!slam) return [];
  const events = [{ type: 'slam', x: slam.x, y: slam.y, tiles: slam.tiles }];
  const caught = units.filter((u) => u.alive && u.cls !== 'boss' && inSlamZone(slam, u.x, u.y));
  for (const unit of caught) {
    const flier = isFlierCls(unit.cls);
    let dmg = flier ? SLAM_FLIER_DAMAGE : SLAM_DAMAGE;
    let pushedTo = null;
    if (!flier) {
      const dx = Math.sign(unit.x - slam.x) || (unit.y === slam.y ? 1 : 0);
      const dy = Math.sign(unit.y - slam.y);
      const tries = [[dx, dy], [dx, 0], [0, dy], [-dx, -dy]];
      for (const [tx, ty] of tries) {
        if (tx === 0 && ty === 0) continue;
        const x = unit.x + tx;
        const y = unit.y + ty;
        if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
        const ch = terrainChar(map, x, y);
        if (ch === 'X' || ch === 'W' || ch === 'L') continue;
        if (unitAt(units, x, y)) continue;
        pushedTo = { x, y };
        break;
      }
      if (pushedTo) { unit.x = pushedTo.x; unit.y = pushedTo.y; }
    }
    dmg = Math.min(dmg, unit.hp);
    unit.hp = Math.max(0, unit.hp - dmg);
    events.push({ type: 'slamHit', x: slam.x, y: slam.y, to: unit.id, dmg, pushedTo });
    if (unit.hp <= 0 && unit.alive) killUnit(unit, null, events);
  }
  return events;
}

// Resolve one full exchange. Returns an event list the renderer animates
// (strike, miss, crit, splash, drain, phase2, death, emberglass) and
// mutates HP. Order: attacker, counter if the defender survives and can
// reach, then follow-up strikes, then the ground itself gives way.
export function resolveCombat(map, units, rng, attacker, defender, bonds = null) {
  const events = [];
  const fc = forecast(map, attacker, defender, attacker.x, attacker.y, units, bonds);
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
    const whoSkill = classOf(who).skill.id;
    if ((whoSkill === 'drain' || whoSkill === 'soulrend') && who.skillArmed && who.alive && dmg > 0) {
      const healed = Math.min(whoSkill === 'soulrend' ? dmg : Math.floor(dmg / 2), who.maxHp - who.hp);
      if (healed > 0) {
        who.hp += healed;
        events.push({ type: 'drain', from: who.id, to: who.id, dmg: healed, x: who.x, y: who.y });
      }
    }
    if ((whoSkill === 'nova' || whoSkill === 'inferno') && who.skillArmed && !isCounter) {
      const splashDmg = whoSkill === 'inferno' ? 7 : 4;
      for (const other of units) {
        if (other.alive && other.side !== who.side && other !== target && manhattan(other, target) === 1) {
          other.hp = Math.max(0, other.hp - splashDmg);
          events.push({ type: 'splash', from: who.id, to: other.id, dmg: splashDmg, x: other.x, y: other.y });
          if (other.hp <= 0) killUnit(other, who, events);
        }
      }
    }
    if (whoSkill === 'crusade' && who.skillArmed && !isCounter && who.alive && who.movedTiles >= 3 && dmg > 0) {
      const healed = Math.min(4, who.maxHp - who.hp);
      if (healed > 0) {
        who.hp += healed;
        events.push({ type: 'drain', from: who.id, to: who.id, dmg: healed, x: who.x, y: who.y });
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
  // The ground gives way last: emberglass under either fighter cracks
  // or shatters exactly as the forecast promised.
  events.push(...emberglassAfterCombat(map, units, attacker, defender));
  if (checkBossPhase(defender)) events.push({ type: 'phase2', to: defender.id, x: defender.x, y: defender.y });
  if (checkBossPhase(attacker)) events.push({ type: 'phase2', to: attacker.id, x: attacker.x, y: attacker.y });
  return events;
}

function killUnit(unit, killer, events) {
  unit.alive = false;
  unit.hp = 0;
  if (killer) killer.kills += 1;
  events.push({ type: 'death', to: unit.id, x: unit.x, y: unit.y });
}

// Why a shot missed, in words the battle log can show: weather, cover,
// speed or the weapon triangle. Feedback, not just a number.
export function explainMiss(map, attacker, defender) {
  const terrain = terrainAt(map, defender.x, defender.y);
  const tri = triangleBonus(classOf(attacker).weapon, classOf(defender).weapon);
  const dist = manhattan(attacker, defender);
  if (map.weather === 'night' && dist > 1) return 'the dark';
  if (map.weather === 'night') return 'night gloom';
  if (map.weather === 'rain' && classOf(attacker).weapon === 'bow') return 'rain-slick bowstring';
  if (map.weather === 'fog' && dist > 1) return 'the fog';
  if (map.weather === 'storm') return 'storm winds';
  if (tri.label === 'disadvantage') return 'weapon triangle';
  const elev = elevationMods(map, attacker.cls, defender.cls, attacker.x, attacker.y, defender.x, defender.y);
  if (elev.diff < 0) return 'the uphill shot';
  if (terrain.avo >= 15) return `${terrain.name.toLowerCase()} cover`;
  if (defender.spd >= attacker.spd + 3) return 'too fast';
  return 'a near miss';
}

// XP: chip damage teaches a little, a kill teaches a lot, healing counts.
// Returns level-up stat gains when a threshold is crossed (100 XP a level,
// growth rolls on the battle RNG so replays stay honest). Crossing into
// promotion level flags promotionReady so the deploy screen and banners
// can offer the tier-2 class the moment the battle ends.
export function grantXp(rng, unit, amount) {
  if (!unit.alive) return null;
  unit.xp += amount;
  if (unit.xp < 100) return null;
  unit.xp -= 100;
  unit.level += 1;
  if (unit.level >= PROMO_LEVEL && baseClassOf(unit.cls) === unit.cls && unit.cls !== 'boss') unit.promotionReady = true;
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

// Objectives evaluated after every action: rout, seize, boss, survive,
// escape (enough heroes slipped through the gates) and defend (the golden
// point must not fall before the turn limit).
export function checkObjective(map, units, turn) {
  const players = units.filter((u) => u.side === 'player' && u.alive);
  const enemies = units.filter((u) => u.side === 'enemy' && u.alive);
  if (map.objective === 'escape') {
    const escaped = units.filter((u) => u.side === 'player' && u.escaped).length;
    const needed = map.escapeNeeded || 3;
    if (escaped >= needed) return 'victory';
    if (escaped + players.length < needed) return 'defeat';
    if (enemies.length === 0) return 'victory';
    return null;
  }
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
  if (map.objective === 'defend') {
    for (let y = 0; y < MAP_H; y += 1) {
      for (let x = 0; x < MAP_W; x += 1) {
        if (map.rows[y][x] === 'S' && enemies.some((u) => u.x === x && u.y === y)) return 'defeat';
      }
    }
    if (enemies.length === 0) return 'victory';
    if (turn > (map.surviveTurns || 7)) return 'victory';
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
