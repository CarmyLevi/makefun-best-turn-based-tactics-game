// Campaign and battle state for Ember Banner: an eight-map campaign with
// a persistent roster of eight heroes (levels, XP, wounds, bonds and
// tier-2 promotions carry over), a deployment choice before every map,
// Normal/Hard difficulty, a permadeath toggle, skirmish mode, New Game+
// (the same seasoned roster against stronger foes), phase flow, fort
// healing and lava burns, reinforcements, escapes, night ambushes, siege
// destruction, emberglass cracking under units that end their turn on
// it, a per-turn replay history with a concise battle log, cooldown
// ticks and a localStorage save. Rendering and input read this state;
// they never own it.

import { MAPS, proceduralMap, terrainAt, cloneMapForBattle } from './maps.js';
import { makePlayerRoster, makeUnit, classOf, bondPartner, bondKey, bondRank, canPromote, promoteUnit, describePromotion } from './classes.js';
import { checkObjective, visibleTiles, emberglassStandCheck } from './rules.js';
import { makeRng, seedFromText } from './rng.js';

const SAVE_KEY = 'ember-banner-save-v3';
const ENEMY_NAMES = ['Ghor', 'Vex', 'Marn', 'Skaal', 'Rurik', 'Tessa', 'Odo', 'Nyx', 'Bran', 'Hessa', 'Ivo', 'Selka'];

export function newCampaign(seed = 20261213, permadeath = false, difficulty = 'normal') {
  const roster = makePlayerRoster();
  return {
    seed,
    permadeath,
    difficulty,
    ngPlus: 0,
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

// New Game+: the campaign restarts with the same heroes — levels, XP,
// tier-2 promotions and bonds all carry over, wounds mend — while every
// enemy grows stronger (see startBattle) and XP pays 25% more per cycle.
export function newGamePlus(campaign) {
  const next = newCampaign(campaign.seed, campaign.permadeath, campaign.difficulty);
  next.ngPlus = (campaign.ngPlus || 0) + 1;
  next.roster = campaign.roster.map((u) => ({
    ...u, hp: u.maxHp, alive: true, acted: false, cooldown: 0, skillArmed: false, bulwark: 0, escaped: false,
  }));
  next.bonds = { ...(campaign.bonds || {}) };
  next.deployed = campaign.deployed && campaign.deployed.length ? campaign.deployed.slice() : next.roster.slice(0, 6).map((u) => u.id);
  next.totalKills = campaign.totalKills || 0;
  next.log = [`New Game+ ${next.ngPlus}: the banner marches again, stronger foes ahead.`];
  return next;
}

export function ngPlusXpScale(campaign) {
  return 1 + (campaign.ngPlus || 0) * 0.25;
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
  const rng = makeRng(campaign.seed + mapIndex * 7919 + (skirmishSeed || 0) + (campaign.ngPlus || 0) * 104729);
  // Clone so siege destruction mutates this battle's ground only.
  const map = cloneMapForBattle(skirmishSeed !== null ? proceduralMap(makeRng(skirmishSeed), 8) : MAPS[mapIndex]);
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
    enemy.ambush = Boolean(spec.ambush);
    if (spec.cls === 'boss') enemy.level = 5;
    if (mapIndex > 0 && spec.cls !== 'boss') {
      enemy.level = mapIndex + 1;
      enemy.hp += mapIndex * 2;
      enemy.maxHp += mapIndex * 2;
    }
    if (campaign.ngPlus > 0) {
      // New Game+ foes: two levels and a fifth more HP per cycle.
      const bonus = Math.ceil(enemy.maxHp * 0.2 * campaign.ngPlus);
      enemy.hp += bonus;
      enemy.maxHp += bonus;
      enemy.level += campaign.ngPlus * 2;
      enemy.atk += campaign.ngPlus;
      enemy.def += campaign.ngPlus;
      enemy.res += campaign.ngPlus;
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
  const battle = {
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
    breakTarget: null,
    focusId: null,
    result: null,
    log: [`${map.name} — ${map.objectiveText}`],
    floats: [],
    banner: 'PLAYER PHASE',
    stats: { kills: 0, damageDealt: 0, damageTaken: 0, heals: 0, levelUps: [], playerDeaths: 0, promotions: [], breaks: 0, shatters: 0 },
    // Replay: a snapshot at every turn boundary plus a concise event
    // log, so the victory screen can scrub the battle turn by turn.
    history: [],
    replayLog: [],
  };
  recordReplayEvent(battle, `Turn 1 — ${map.name}: ${map.objectiveText}`);
  snapshotBattle(battle, 'Turn 1 · deployment');
  return battle;
}

// One frozen frame of the battle for the replay scrubber: positions, HP,
// classes (promotions included), destroyed structures and the log tail.
export function snapshotBattle(battle, label) {
  const snap = {
    turn: battle.turn,
    phase: battle.phase,
    label: label || `Turn ${battle.turn}`,
    units: battle.units.map((u) => ({
      id: u.id, name: u.name, cls: u.cls, side: u.side, x: u.x, y: u.y,
      hp: u.hp, maxHp: u.maxHp, level: u.level, alive: u.alive, escaped: Boolean(u.escaped),
    })),
    breakables: (battle.map.breakables || []).map((b) => ({ x: b.x, y: b.y, kind: b.kind, hp: b.hp, maxHp: b.maxHp, destroyed: b.destroyed })),
    emberglass: (battle.map.emberglass || []).map((g) => ({ x: g.x, y: g.y, cracked: g.cracked, shattered: g.shattered })),
    elevations: battle.map.elevations ? battle.map.elevations.slice() : null,
    rows: battle.map.rows.slice(),
    logTail: battle.log.slice(-3),
    kills: battle.stats.kills,
  };
  battle.history.push(snap);
  if (battle.history.length > 40) battle.history.splice(0, battle.history.length - 40);
  return snap;
}

export function recordReplayEvent(battle, text) {
  battle.replayLog.push({ turn: battle.turn, text });
  if (battle.replayLog.length > 80) battle.replayLog.splice(0, battle.replayLog.length - 80);
}

// The concise battle log for the victory screen: the turning points
// only — kills, level-ups, promotions, broken stone, escapes, enrage.
export function battleLogSummary(battle, limit = 7) {
  const lines = battle.replayLog.map((e) => `T${e.turn} · ${e.text}`);
  if (lines.length <= limit) return lines;
  return [...lines.slice(0, 2), `… ${lines.length - limit + 1} more turns of fighting …`, ...lines.slice(-(limit - 3))];
}

// Scrubber access: clamp an index and return that turn's frozen frame.
export function replayFrame(battle, index) {
  if (!battle.history.length) return null;
  const i = Math.max(0, Math.min(battle.history.length - 1, index));
  return { index: i, total: battle.history.length, frame: battle.history[i] };
}

// Which enemy units the player can currently see (all of them off a
// fog-of-war map). The renderer hides the rest behind night fog.
export function visibleEnemyIds(battle) {
  const vis = visibleTiles(battle.map, battle.units, 'player');
  const ids = new Set();
  for (const u of battle.units) {
    if (u.side === 'enemy' && u.alive && vis.has(`${u.x},${u.y}`)) ids.add(u.id);
  }
  return ids;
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
  snapshotBattle(battle, `Turn ${battle.turn} · enemy phase`);
  beginPhase(battle, 'enemy');
  const result = checkObjective(battle.map, battle.units, battle.turn);
  if (result && !battle.result) finishBattle(battle, result);
}

export function endEnemyPhase(battle) {
  battle.turn += 1;
  beginPhase(battle, 'player');
  spawnReinforcements(battle);
  snapshotBattle(battle, `Turn ${battle.turn} · your move`);
  const result = checkObjective(battle.map, battle.units, battle.turn);
  if (result && !battle.result) finishBattle(battle, result);
}

// Emberglass under a unit that just ended its turn: intact glass
// cracks, cracked glass shatters for 5 and becomes rubble. Combat
// already shatters the attacker's sheet inside resolveCombat, so this
// covers moves, waits, heals and battering — both sides alike.
export function applyEmberglassStand(battle, unit) {
  const events = emberglassStandCheck(battle.map, battle.units, unit);
  for (const ev of events) {
    if (ev.shattered) {
      battle.stats.shatters = (battle.stats.shatters || 0) + 1;
      battle.floats.push({ x: ev.x, y: ev.y, text: `EMBERGLASS SHATTERS -${ev.dmg}`, color: '#ff9d45', age: 0, life: 1.6 });
      pushLog(battle, `The emberglass under ${unit.name} shatters (-${ev.dmg} HP) — rubble where the sheet stood!`);
      recordReplayEvent(battle, `Emberglass shatters under ${unit.name}.`);
      if (!unit.alive && unit.side === 'player') battle.stats.playerDeaths += 1;
      if (!unit.alive && unit.side === 'enemy') battle.stats.kills += 1;
    } else if (ev.cracked) {
      battle.floats.push({ x: ev.x, y: ev.y, text: 'EMBERGLASS CRACKS!', color: '#ffd94d', age: 0, life: 1.4 });
      pushLog(battle, `The emberglass under ${unit.name} cracks — one more turn on it and it shatters.`);
    }
  }
  return events;
}

// After every action: the acting unit's emberglass gives way, heroes
// ending their turn on an escape gate slip away, then the objective
// is judged.
export function afterAction(battle, justActed = null) {
  if (justActed) applyEmberglassStand(battle, justActed);
  if (battle.map.objective === 'escape') {
    for (const unit of battle.units) {
      if (!unit.alive || unit.side !== 'player' || !unit.acted) continue;
      if (battle.map.rows[unit.y][unit.x] === 'G') {
        unit.escaped = true;
        unit.alive = false;
        battle.escapedCount += 1;
        battle.floats.push({ x: unit.x, y: unit.y, text: 'ESCAPED!', color: '#7ee787', age: 0, life: 1.8 });
        pushLog(battle, `${unit.name} escapes through the gate! (${battle.escapedCount}/${battle.map.escapeNeeded || 3})`);
        recordReplayEvent(battle, `${unit.name} escapes through the gate (${battle.escapedCount}/${battle.map.escapeNeeded || 3}).`);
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
  recordReplayEvent(battle, result === 'victory' ? `Victory on turn ${battle.turn}.` : `Defeat on turn ${battle.turn}.`);
  snapshotBattle(battle, result === 'victory' ? 'Victory' : 'Defeat');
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
      cls: inBattle.cls, level: inBattle.level, xp: inBattle.xp, maxHp: inBattle.maxHp,
      atk: inBattle.atk, def: inBattle.def, res: inBattle.res,
      spd: inBattle.spd, skl: inBattle.skl, luck: inBattle.luck, kills: inBattle.kills,
      promoted: Boolean(inBattle.promoted), promotionReady: Boolean(inBattle.promotionReady),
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
    promotions: (battle.stats.promotions || []).slice(),
    breaks: battle.stats.breaks || 0,
    shatters: battle.stats.shatters || 0,
    logSummary: battleLogSummary(battle),
    replayTurns: battle.history.length,
    ngPlus: campaign.ngPlus || 0,
    campaignComplete: !battle.skirmish && battle.result === 'victory' && battle.mapIndex >= MAPS.length - 1,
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
  if (skill.id === 'bulwark' || skill.id === 'aegis') {
    unit.bulwark = skill.id === 'aegis' ? 5 : 3;
    pushLog(battle, `${unit.name} raises ${skill.name} (+${unit.bulwark} defence).`);
    return true;
  }
  unit.skillArmed = true;
  pushLog(battle, `${unit.name} arms ${skill.name}.`);
  return true;
}

// Promote a roster hero from the deploy screen (or a battle unit in
// tests): tier-2 class, stat package, banner-ready result. The roster
// member and any live battle copy stay in sync through finishBattle.
export function promoteHero(campaign, unitId) {
  const member = campaign.roster.find((u) => u.id === unitId);
  if (!member || !canPromote(member)) return null;
  const result = promoteUnit(member);
  if (result) campaign.log = [`${member.name} promotes: ${result.from} → ${result.to}! ${describePromotion(member)}`];
  return result;
}

export function saveGame(campaign, battle) {
  try {
    const data = {
      campaign: {
        seed: campaign.seed, permadeath: campaign.permadeath, difficulty: campaign.difficulty,
        ngPlus: campaign.ngPlus || 0,
        mapIndex: campaign.mapIndex, deployed: campaign.deployed, bonds: campaign.bonds,
        roster: campaign.roster, fallen: campaign.fallen,
        totalKills: campaign.totalKills, totalTurns: campaign.totalTurns, mapsCleared: campaign.mapsCleared,
      },
      battle: battle ? {
        mapIndex: battle.mapIndex, skirmish: battle.skirmish, turn: battle.turn,
        units: battle.units, rngState: battle.rng.state, stats: battle.stats,
        bonds: battle.bonds, escapedCount: battle.escapedCount,
        reinforcementsPending: battle.reinforcementsPending,
        mapRows: battle.map.rows, breakables: battle.map.breakables,
        emberglass: battle.map.emberglass, elevations: battle.map.elevations,
        history: battle.history, replayLog: battle.replayLog,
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
      if (data.battle.mapRows) battle.map.rows = data.battle.mapRows;
      if (data.battle.breakables) battle.map.breakables = data.battle.breakables;
      if (data.battle.emberglass) battle.map.emberglass = data.battle.emberglass;
      if (data.battle.elevations) battle.map.elevations = data.battle.elevations;
      if (data.battle.history) battle.history = data.battle.history;
      if (data.battle.replayLog) battle.replayLog = data.battle.replayLog;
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
  const promoted = campaign.roster.filter((u) => u.promoted).length;
  const ng = campaign.ngPlus ? ` · NG+${campaign.ngPlus}` : '';
  return `${campaign.mapsCleared}/${MAPS.length} maps cleared · ${campaign.totalKills} kills · roster level total ${levels} · ${promoted} promoted${ng}`;
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* storage unavailable */ }
}
