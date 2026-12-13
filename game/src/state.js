// Campaign and battle state for Ember Banner: a three-map campaign with a
// persistent roster (levels, XP and wounds carry over), a permadeath
// toggle, skirmish mode, phase flow, fort healing, cooldown ticks and a
// localStorage save. Rendering and input read this state; they never own it.

import { MAPS, proceduralMap, terrainAt } from './maps.js';
import { makePlayerRoster, makeUnit, classOf } from './classes.js';
import { checkObjective } from './rules.js';
import { makeRng, seedFromText } from './rng.js';

const SAVE_KEY = 'ember-banner-save-v1';
const ENEMY_NAMES = ['Ghor', 'Vex', 'Marn', 'Skaal', 'Rurik', 'Tessa', 'Odo', 'Nyx', 'Bran', 'Hessa'];

export function newCampaign(seed = 20261213, permadeath = false) {
  return {
    seed,
    permadeath,
    mapIndex: 0,
    roster: makePlayerRoster(),
    fallen: [],
    totalKills: 0,
    totalTurns: 0,
    mapsCleared: 0,
    log: ['The Ember Banner marches. Map 1 awaits.'],
  };
}

export function startBattle(campaign, mapIndex, skirmishSeed = null) {
  const rng = makeRng(campaign.seed + mapIndex * 7919 + (skirmishSeed || 0));
  const map = skirmishSeed !== null ? proceduralMap(makeRng(skirmishSeed), 8) : MAPS[mapIndex];
  const roster = campaign.roster.filter((u) => u.alive);
  const units = [];
  roster.forEach((member, i) => {
    const spot = map.playerSpots[i % map.playerSpots.length];
    const unit = { ...member, x: spot[0], y: spot[1], acted: false, cooldown: 0, skillArmed: false, bulwark: 0, movedTiles: 0 };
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
    units.push(enemy);
  });
  return {
    campaign,
    map,
    mapIndex,
    skirmish: skirmishSeed !== null,
    units,
    rng,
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
    stats: { kills: 0, damageDealt: 0, damageTaken: 0, heals: 0, levelUps: [] },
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

// Start-of-phase upkeep for one side: fort healing, cooldowns ticking
// down, bulwark expiring, acted flags clearing.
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
  }
  battle.selectedId = null;
  battle.mode = 'select';
  battle.undo = null;
  battle.forecastTargetId = null;
}

export function endPlayerPhase(battle) {
  battle.campaign.totalTurns += 1;
  beginPhase(battle, 'enemy');
}

export function endEnemyPhase(battle) {
  battle.turn += 1;
  beginPhase(battle, 'player');
  const result = checkObjective(battle.map, battle.units, battle.turn);
  if (result) finishBattle(battle, result);
}

export function afterAction(battle) {
  const result = checkObjective(battle.map, battle.units, battle.turn);
  if (result && !battle.result) finishBattle(battle, result);
  return result;
}

export function finishBattle(battle, result) {
  battle.result = result;
  const campaign = battle.campaign;
  campaign.totalKills += battle.stats.kills;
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
    if (inBattle.alive) {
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

export function runSummary(battle) {
  const campaign = battle.campaign;
  return {
    result: battle.result,
    mapName: battle.map.name,
    turns: battle.turn,
    par: battle.map.par,
    kills: battle.stats.kills,
    damageDealt: battle.stats.damageDealt,
    damageTaken: battle.stats.damageTaken,
    heals: battle.stats.heals,
    levelUps: battle.stats.levelUps.slice(),
    survivors: livingUnits(battle, 'player').map((u) => `${u.name} Lv${u.level}`),
    fallen: campaign.fallen.slice(),
    campaignKills: campaign.totalKills,
    mapsCleared: campaign.mapsCleared,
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
        seed: campaign.seed, permadeath: campaign.permadeath, mapIndex: campaign.mapIndex,
        roster: campaign.roster, fallen: campaign.fallen,
        totalKills: campaign.totalKills, totalTurns: campaign.totalTurns, mapsCleared: campaign.mapsCleared,
      },
      battle: battle ? {
        mapIndex: battle.mapIndex, skirmish: battle.skirmish, turn: battle.turn,
        units: battle.units, rngState: battle.rng.state, stats: battle.stats,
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
    const campaign = { ...newCampaign(data.campaign.seed, data.campaign.permadeath), ...data.campaign };
    let battle = null;
    if (data.battle) {
      battle = startBattle(campaign, data.battle.mapIndex, data.battle.skirmish ? seedFromText('skirmish-save') : null);
      battle.units = data.battle.units;
      battle.turn = data.battle.turn;
      battle.rng.state = data.battle.rngState;
      if (data.battle.stats) battle.stats = data.battle.stats;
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
  return `${campaign.mapsCleared}/3 maps cleared · ${campaign.totalKills} kills · roster level total ${levels}`;
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* storage unavailable */ }
}
