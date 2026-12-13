// Screenshot scenes for Ember Banner (?shot=cover|enemy|roster|victory).
// Each scene builds a real battle through the same state functions the game
// uses, then arranges units, selection, forecast and damage numbers so the
// frame shows the game mid-play: cover proves grid + ranges + turn order +
// forecast on the storm-lashed final map, enemy shows the enraged warlord
// striking, roster shows the deploy screen with the full eight-hero squad,
// victory shows the graded run summary.

import { newCampaign, startBattle, finishBattle, unitById } from './state.js';
import { grantXp, checkBossPhase } from './rules.js';
import { makeRng } from './rng.js';

function place(battle, id, x, y, hp) {
  const unit = unitById(battle, id);
  if (!unit) return null;
  unit.x = x;
  unit.y = y;
  if (hp !== undefined) unit.hp = hp;
  return unit;
}

function byCls(battle, side, cls, nth = 0) {
  return battle.units.filter((u) => u.side === side && u.cls === cls)[nth] || null;
}

// A levelled mid-campaign roster: heroes carry levels, wounds and a
// rank-B bond between Lira and Corin into the final map.
function seasonedCampaign() {
  const campaign = newCampaign(20261213, false, 'normal');
  const rng = makeRng(99);
  campaign.mapsCleared = 3;
  campaign.totalKills = 21;
  campaign.roster.forEach((unit, i) => {
    grantXp(rng, unit, 100 + i * 9);
    grantXp(rng, unit, 60 + i * 7);
    unit.xp = 18 + i * 9;
    unit.hp = unit.maxHp - (i % 3);
    unit.kills = 1 + (i % 4);
  });
  campaign.bonds = { 'Corin|Lira': 17, 'Rowan|Sera': 11 };
  // Deploy the fliers' bond pair for the finale; Kellan and Odette rest.
  campaign.deployed = campaign.roster.filter((u) => !['Kellan', 'Odette'].includes(u.name)).map((u) => u.id);
  return campaign;
}

export function stageShot(name) {
  if (name === 'roster') {
    const campaign = seasonedCampaign();
    campaign.mapsCleared = 2;
    campaign.totalKills = 14;
    return { campaign, battle: null, screen: 'deploy', help: false, deployMapIndex: 3 };
  }

  const campaign = seasonedCampaign();
  const battle = startBattle(campaign, 4);
  battle.turn = 6;
  battle.log = [
    'Storm over the Ashen Throne — magic bites deeper, aim suffers.',
    'Malachar enrages at half health. He will not retreat now.',
    'Lira dives from the storm — Corin\'s hex steadies her lance.',
  ];

  const rowan = place(battle, byCls(battle, 'player', 'blade').id, 5, 5, 20);
  const sera = place(battle, byCls(battle, 'player', 'spear').id, 4, 5, 22);
  const tomas = place(battle, byCls(battle, 'player', 'archer').id, 4, 7, 17);
  const mira = place(battle, byCls(battle, 'player', 'mage').id, 9, 7, 15);
  const lira = place(battle, byCls(battle, 'player', 'pegasus').id, 6, 4, 18);
  const corin = place(battle, byCls(battle, 'player', 'darkmage').id, 7, 7, 16);
  const boss = place(battle, byCls(battle, 'enemy', 'boss').id, 7, 2, 15);
  checkBossPhase(boss);
  const eArmor = place(battle, byCls(battle, 'enemy', 'armor', 0).id, 4, 4, 19);
  place(battle, byCls(battle, 'enemy', 'armor', 1).id, 9, 4, 24);
  const eDark = place(battle, byCls(battle, 'enemy', 'darkmage').id, 4, 3, 14);
  place(battle, byCls(battle, 'enemy', 'archer').id, 9, 3, 20);
  place(battle, byCls(battle, 'enemy', 'pegasus').id, 10, 5, 21);
  place(battle, byCls(battle, 'enemy', 'healer').id, 8, 2, 18);
  place(battle, byCls(battle, 'enemy', 'spear').id, 7, 4, 17);
  // Turn-3 reinforcements have already arrived on the flanks.
  battle.reinforcementsPending = battle.reinforcementsPending.filter((r) => r.turn > 3);
  tomas.acted = true;
  mira.acted = true;

  if (name === 'enemy') {
    battle.phase = 'enemy';
    battle.banner = 'ENEMY PHASE';
    battle.enemyActiveId = boss.id;
    battle.selectedId = null;
    boss.x = 6;
    boss.y = 4;
    eArmor.x = 9;
    eArmor.y = 4;
    rowan.x = 6;
    rowan.y = 5;
    battle.cursor = { x: rowan.x, y: rowan.y };
    battle.floats = [
      { x: rowan.x, y: rowan.y, text: 'CRIT 17!', color: '#f2c14e', age: 0.15, life: 1.6 },
      { x: boss.x, y: boss.y, text: 'MALACHAR ENRAGED!', color: '#ff9d45', age: 1.05, life: 1.8 },
      { x: sera.x, y: sera.y, text: 'MISS · storm winds', color: '#9aa5b5', age: 0.85, life: 1.6 },
      { x: corin.x, y: corin.y, text: '+6 DRAIN', color: '#b07dff', age: 0.5, life: 1.6 },
    ];
    battle.log = [
      'Enemy phase: Malachar CRITS Rowan for 17!',
      'The enraged warlord will not retreat — finish him.',
      'Skaal shoots Sera… MISS (storm winds).',
    ];
    return { campaign, battle, screen: 'battle', help: false, flash: { x: rowan.x, y: rowan.y, alpha: 0.35 } };
  }

  if (name === 'victory') {
    battle.turn = 9;
    battle.stats = { kills: 11, damageDealt: 214, damageTaken: 58, heals: 22, levelUps: ['Lira', 'Rowan', 'Corin'], playerDeaths: 0 };
    for (const foe of battle.units.filter((u) => u.side === 'enemy')) { foe.alive = false; foe.hp = 0; }
    finishBattle(battle, 'victory');
    return { campaign, battle, screen: 'summary', help: false };
  }

  // Cover: Lira selected mid-dive over the lava shelf, Gale Dive armed,
  // Corin within bond range, forecast open against the enemy spear below
  // the enraged warlord. Storm, lava, wings, bond and boss in one frame.
  const eSpear = byCls(battle, 'enemy', 'spear');
  lira.x = 7;
  lira.y = 5;
  lira.movedTiles = 5;
  lira.skillArmed = true;
  corin.x = 7;
  corin.y = 7;
  eSpear.x = 7;
  eSpear.y = 4;
  battle.selectedId = lira.id;
  battle.mode = 'forecast';
  battle.undo = { x: 6, y: 9 };
  battle.forecastTargetId = eSpear.id;
  battle.cursor = { x: eSpear.x, y: eSpear.y };
  battle.floats = [
    { x: boss.x, y: boss.y, text: 'ENRAGED', color: '#ff9d45', age: 0.4, life: 1.8 },
    { x: sera.x, y: sera.y, text: '-8', color: '#ff7b72', age: 0.5, life: 1.6 },
  ];
  return { campaign, battle, screen: 'battle', help: false };
}
