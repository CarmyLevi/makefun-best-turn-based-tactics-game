// Campaign and battle state for Ember Banner: a five-map campaign with a
// persistent roster of eight heroes (levels, XP, wounds and bonds carry
// over), a deployment choice before every map, Normal/Hard difficulty, a
// permadeath toggle, skirmish mode, phase flow, fort healing and lava
// burns, reinforcements, escapes, cooldown ticks and a localStorage save.
// Rendering and input read this state; they never own it.

import { MAPS, proceduralMap, terrainAt } from './maps.js';
import { makePlayerRoster, makeUnit, classOf, bondPartner, bondKey, bondRank } from './classes.js';
import { checkObjective } from './rules.js';
import { makeRng, seedFromText } from './rng.js';

const SAVE_KEY = 'ember-banner-save-v2';
const ENEMY_NAMES = ['Ghor', 'Vex', 'Marn', 'Skaal', 'Rurik', 'Tessa', 'Odo', 'Nyx', 'Bran', 'Hessa', 'Ivo', 'Selka'];

export function newCampaign(seed = 20261213, permadeath = false, difficulty = 'normal') {
  const roster = makePlayerRoster();
  return {
    seed,
    permadeath,
    difficulty,
    mapIndex: 0,
    roster,
    deployed: roster.slice(0, 6).map((u) => u.id),
    bonds: {},
    fallen: [],
    totalKills: 0,
    totalTurns: 0,
    mapsCleared: 0,
    log: ['The Ember Banner marches. Map 1 awaits.'],
  };
}

// The heroes who take the field: the player's deployment picks, alive and
// capped at the map's deploy limit. Falls back to the first six standing.
export function deployedRoster(campaign, map) {
  const limit = (map && map.deployLimit) || 6;
  const picked = campaign.roster.filter((u) => u.alive && (campaign.deployed || []).includes(u.id));
  const squad = (picked.length > 0 ? picked : campaign.roster.filter((u) => u.alive)).slice(0, limit);
  return squad;
}

export function startBattle(campaign, mapIndex, skirmishSeed = null) {
  const rng = makeRng(campaign.seed + mapIndex * 7919 + (skirmishSeed || 0));
  const map = skirmishSeed !== null ? proceduralMap(makeRng(skirmishSeed), 8) : MAPS[mapIndex];
  const roster = deployedRoster(campaign, map);
  const units = [];
  roster.forEach((member, i) => {
    const spot = map.playerSpots[i % map.playerSpots.length];
    const unit = { ...member, x: spot[0], y: spot[1], acted: false, cooldown: 0, skillArmed: false, bulwark: 0, movedTiles: 0, escaped: false, phase2: false };
    // Heroes are a cut above common troops: +3 HP keeps a six-unit roster
    // viable against seven-to-nine enemies without flattening the threat.
    if (unit.level === 1 && unit.kills === 0 && mapIndex === 0 && !unit.heroBonus) {
      unit.maxHp += 3;
      unit.hp += 3;
      unit.heroBonus = true;
    }
    units.push(unit);
  });
  map.enemies.forEach((spec, i) => {
    const enemy = makeUnit(spec.cls, 'enemy', spec.cls === 'boss' ? 'Malachar' : ENEMY_NAMES[i % ENEMY_NAMES.length], i);
    enemy.x = spec.x;
    enemy.y = spec.y;
    if (spec.cls === 'boss') enemy.level = 5;
    if (mapIndex > 0 && spec.cls !== 'boss') {
      enemy.level = mapIndex + 1;
      enemy.hp += mapIndex * 2;
      enemy.maxHp += mapIndex * 2;
    }
    if (campaign.difficulty === 'hard') {
      // Hard: tougher, sharper enemies — and 20% more XP for beating them.
      const bonus = Math.ceil(enemy.maxHp * 0.2);
      enemy.hp += bonus;
      enemy.maxHp += bonus;
      enemy.atk += 2;
      enemy.spd += 1;
      enemy.skl += 1;
    }
    units.push(enemy);
  });
  return {
    campaign,
    map,
    mapIndex,
    skirmish: skirmishSeed !== null,
    units,
    rng,
    bonds: { ...(campaign.bonds || {}) },
    deployedCount: roster.length,
    escapedCount: 0,
    reinforcementsPending: (map.reinforcements || []).map((r) => ({ ...r })),
    turn: 1,
    phase: 'player',
    selectedId: null,
    cursor: { x: units[0].x, y: units[0].y },
    mode: 'select',
    undo: null,
    forecastTargetId: null,
    focusId: null,
    result: null,
    log: [`${map.name} — ${map.objectiveText}`],
    floats: [],
    banner: 'PLAYER PHASE',
    stats: { kills: 0, damageDealt: 0, damageTaken: 0, heals: 0, levelUps: [], playerDeaths: 0 },
  };
}

export function livingUnits(battle, side) {
  return battle.units.filter((u) => u.alive && (side ? u.side === side : true));
}

export function unitById(battle, id) {
  return battle.units.find((u) => u.id === id) || null;
}

export function pushLog(battle, line) {
  battle.log.push(line);
  if (battle.log.length > 60) battle.log.splice(0, battle.log.length - 60);
}

// Start-of-phase upkeep for one side: fort healing, lava burns, cooldowns
// ticking down, bulwark expiring, acted flags clearing.
export function beginPhase(battle, side) {
  battle.phase = side;
  battle.banner = side === 'player' ? 'PLAYER PHASE' : 'ENEMY PHASE';
  for (const unit of battle.units) {
    if (!unit.alive || unit.side !== side) continue;
    unit.acted = false;
    unit.movedTiles = 0;
    if (unit.cooldown > 0) unit.cooldown -= 1;
    unit.bulwark = 0;
    const terrain = terrainAt(battle.map, unit.x, unit.y);
    if (terrain.heal > 0 && unit.hp < unit.maxHp) {
      const healed = Math.min(terrain.heal, unit.maxHp - unit.hp);
      unit.hp += healed;
      battle.floats.push({ x: unit.x, y: unit.y, text: `+${healed}`, color: '#7ee787', age: 0, life: 1.4 });
      pushLog(battle, `${unit.name} rests on the ${terrain.name.toLowerCase()} (+${healed} HP).`);
    }
    if (terrain.heal < 0) {
      const burn = Math.min(-terrain.heal, unit.hp);
      unit.hp -= burn;
      battle.floats.push({ x: unit.x, y: unit.y, text: `-${burn} BURN`, color: '#ff9d45', age: 0, life: 1.4 });
      if (unit.hp <= 0) {
        unit.alive = false;
        unit.hp = 0;
        if (unit.side === 'player') battle.stats.playerDeaths += 1;
        pushLog(battle, `${unit.name} is consumed by the lava!`);
      } else {
        pushLog(battle, `${unit.name} is scorched by lava (-${burn} HP).`);
      }
    }
  }
  battle.selectedId = null;
  battle.mode = 'select';
  battle.undo = null;
  battle.forecastTargetId = null;
}

// Enemy reinforcements arrive on schedule, on the nearest free passable
// tile to their marked entry point.
export function spawnReinforcements(battle) {
  const due = battle.reinforcementsPending.filter((r) => r.turn === battle.turn);
  battle.reinforcementsPending = battle.reinforcementsPending.filter((r) => r.turn !== battle.turn);
  for (const spec of due) {
    let spot = null;
    for (let radius = 0; radius < 4 && !spot; radius += 1) {
      for (let dy = -radius; dy <= radius && !spot; dy += 1) {
        for (let dx = -radius; dx <= radius && !spot; dx += 1) {
          const x = spec.x + dx;
          const y = spec.y + dy;
          if (x < 0 || y < 0 || x >= 14 || y >= 11) continue;
          const terrain = terrainAt(battle.map, x, y);
          if (!terrain || terrain.cost >= 90) continue;
          if (battle.units.some((u) => u.alive && u.x === x && u.y === y)) continue;
          spot = { x, y };
        }
      }
    }
    if (!spot) continue;
    const enemy = makeUnit(spec.cls, 'enemy', ENEMY_NAMES[battle.units.length % ENEMY_NAMES.length], battle.units.length);
    enemy.x = spot.x;
    enemy.y = spot.y;
    enemy.level = battle.mapIndex + 1;
    if (battle.campaign.difficulty === 'hard') { enemy.atk += 2; enemy.spd += 1; }
    battle.units.push(enemy);
    battle.floats.push({ x: spot.x, y: spot.y, text: 'REINFORCEMENT!', color: '#ff7b72', age: 0, life: 1.8 });
    pushLog(battle, `Enemy reinforcements: a ${classOf(enemy).name} enters the field!`);
  }
  return due.length;
}

export function endPlayerPhase(battle) {
  battle.campaign.totalTurns += 1;
  beginPhase(battle, 'enemy');
  const result = checkObjective(battle.map, battle.units, battle.turn);
  if (result && !battle.result) finishBattle(battle, result);
}

export function endEnemyPhase(battle) {
  battle.turn += 1;
  beginPhase(battle, 'player');
  spawnReinforcements(battle);
  const result = checkObjective(battle.map, battle.units, battle.turn);
  if (result && !battle.result) finishBattle(battle, result);
}

// After every action: heroes ending their turn on an escape gate slip
// away, then the objective is judged.
export function afterAction(battle) {
  if (battle.map.objective === 'escape') {
    for (const unit of battle.units) {
      if (!unit.alive || unit.side !== 'player' || !unit.acted) continue;
      if (battle.map.rows[unit.y][unit.x] === 'G') {
        unit.escaped = true;
        unit.alive = false;
        battle.escapedCount += 1;
        battle.floats.push({ x: unit.x, y: unit.y, text: 'ESCAPED!', color: '#7ee787', age: 0, life: 1.8 });
        pushLog(battle, `${unit.name} escapes through the gate! (${battle.escapedCount}/${battle.map.escapeNeeded || 3})`);
      }
    }
  }
  const result = checkObjective(battle.map, battle.units, battle.turn);
  if (result && !battle.result) finishBattle(battle, result);
  return result;
}

// Fighting beside a bonded partner deepens the bond. Returns the new rank
// when a threshold is crossed, so the battle can celebrate it.
export function grantBondPoints(battle, attacker, killed) {
  if (!attacker || attacker.side !== 'player' || !attacker.alive) return null;
  const partnerName = bondPartner(attacker.name);
  if (!partnerName) return null;
  const partner = battle.units.find((u) => u.alive && u.name === partnerName && u.side === 'player');
  if (!partner) return null;
  const dist = Math.abs(partner.x - attacker.x) + Math.abs(partner.y - attacker.y);
  if (dist > 2) return null;
  const key = bondKey(attacker.name, partnerName);
  const before = bondRank(battle.bonds[key] || 0);
  battle.bonds[key] = (battle.bonds[key] || 0) + (killed ? 3 : 2);
  const after = bondRank(battle.bonds[key]);
  return after && after !== before ? { partner: partnerName, rank: after } : null;
}

export function finishBattle(battle, result) {
  battle.result = result;
  const campaign = battle.campaign;
  campaign.totalKills += battle.stats.kills;
  campaign.bonds = { ...battle.bonds };
  if (result === 'victory' && !battle.skirmish) {
    campaign.mapsCleared = Math.max(campaign.mapsCleared, battle.mapIndex + 1);
    campaign.mapIndex = Math.min(MAPS.length - 1, battle.mapIndex + 1);
  }
  // Roster carry-over: survivors keep level/XP/stats and recover half
  // their missing HP between maps; the fallen stay fallen only under
  // permadeath, otherwise they return wounded at 1 HP.
  for (const member of campaign.roster) {
    const inBattle = battle.units.find((u) => u.id === member.id);
    if (!inBattle) continue;
    Object.assign(member, {
      level: inBattle.level, xp: inBattle.xp, maxHp: inBattle.maxHp,
      atk: inBattle.atk, def: inBattle.def, res: inBattle.res,
      spd: inBattle.spd, skl: inBattle.skl, kills: inBattle.kills,
    });
    if (inBattle.escaped) {
      // Escaped heroes slipped away whole: they keep their wounds as-is.
      member.hp = Math.max(1, inBattle.hp);
      member.alive = true;
    } else if (inBattle.alive) {
      member.hp = Math.min(member.maxHp, inBattle.hp + Math.floor((member.maxHp - inBattle.hp) / 2));
      member.alive = true;
    } else if (campaign.permadeath) {
      member.alive = false;
      member.hp = 0;
      if (!campaign.fallen.includes(member.name)) campaign.fallen.push(member.name);
    } else {
      member.alive = true;
      member.hp = 1;
    }
  }
}

// The run grade: S for a flawless, at-or-under-par victory, then A and B
// as turns and losses mount. Defeat earns no letter.
export function gradeFor(battle) {
  if (battle.result !== 'victory') return '—';
  const deaths = battle.stats.playerDeaths || 0;
  if (battle.turn <= battle.map.par && deaths === 0) return 'S';
  if (battle.turn <= battle.map.par + 2 && deaths <= 1) return 'A';
  return 'B';
}

export function runSummary(battle) {
  const campaign = battle.campaign;
  const escaped = battle.units.filter((u) => u.side === 'player' && u.escaped);
  return {
    result: battle.result,
    grade: gradeFor(battle),
    difficulty: campaign.difficulty,
    weather: battle.map.weather || 'clear',
    mapName: battle.map.name,
    turns: battle.turn,
    par: battle.map.par,
    kills: battle.stats.kills,
    damageDealt: battle.stats.damageDealt,
    damageTaken: battle.stats.damageTaken,
    heals: battle.stats.heals,
    escaped: escaped.map((u) => u.name),
    levelUps: battle.stats.levelUps.slice(),
    survivors: livingUnits(battle, 'player').map((u) => `${u.name} Lv${u.level}`),
    fallen: campaign.fallen.slice(),
    campaignKills: campaign.totalKills,
    mapsCleared: campaign.mapsCleared,
    mapsTotal: MAPS.length,
  };
}

export function armSkill(battle, unit) {
  const skill = classOf(unit).skill;
  if (unit.cooldown > 0 || unit.acted) return false;
  unit.cooldown = skill.cooldown;
  if (skill.id === 'bulwark') {
    unit.bulwark = 3;
    pushLog(battle, `${unit.name} raises Bulwark (+3 defence).`);
    return true;
  }
  unit.skillArmed = true;
  pushLog(battle, `${unit.name} arms ${skill.name}.`);
  return true;
}

export function saveGame(campaign, battle) {
  try {
    const data = {
      campaign: {
        seed: campaign.seed, permadeath: campaign.permadeath, difficulty: campaign.difficulty,
        mapIndex: campaign.mapIndex, deployed: campaign.deployed, bonds: campaign.bonds,
        roster: campaign.roster, fallen: campaign.fallen,
        totalKills: campaign.totalKills, totalTurns: campaign.totalTurns, mapsCleared: campaign.mapsCleared,
      },
      battle: battle ? {
        mapIndex: battle.mapIndex, skirmish: battle.skirmish, turn: battle.turn,
        units: battle.units, rngState: battle.rng.state, stats: battle.stats,
        bonds: battle.bonds, escapedCount: battle.escapedCount,
        reinforcementsPending: battle.reinforcementsPending,
      } : null,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const campaign = { ...newCampaign(data.campaign.seed, data.campaign.permadeath, data.campaign.difficulty || 'normal'), ...data.campaign };
    let battle = null;
    if (data.battle) {
      battle = startBattle(campaign, data.battle.mapIndex, data.battle.skirmish ? seedFromText('skirmish-save') : null);
      battle.units = data.battle.units;
      battle.turn = data.battle.turn;
      battle.rng.state = data.battle.rngState;
      if (data.battle.stats) battle.stats = data.battle.stats;
      if (data.battle.bonds) battle.bonds = data.battle.bonds;
      if (data.battle.escapedCount !== undefined) battle.escapedCount = data.battle.escapedCount;
      if (data.battle.reinforcementsPending) battle.reinforcementsPending = data.battle.reinforcementsPending;
      battle.log = ['Save loaded. The banner holds.'];
    }
    return { campaign, battle };
  } catch {
    return null;
  }
}

// One line of campaign progress for the title screen and summaries.
export function campaignProgress(campaign) {
  const levels = campaign.roster.reduce((sum, u) => sum + u.level, 0);
  return `${campaign.mapsCleared}/${MAPS.length} maps cleared · ${campaign.totalKills} kills · roster level total ${levels}`;
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* storage unavailable */ }
}
