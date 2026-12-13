// Screenshot scenes for Ember Banner (?shot=cover|enemy|roster|victory).
// Each scene builds a real battle through the same state functions the game
// uses, then arranges units, selection, forecast and damage numbers so the
// frame shows the game mid-play: cover proves grid + ranges + turn order +
// forecast, enemy shows the AI phase resolving, roster shows the campaign
// screen with levelled heroes, victory shows the run summary.

import { newCampaign, startBattle, finishBattle, unitById } from './state.js';
import { grantXp } from './rules.js';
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

export function stageShot(name) {
  const campaign = newCampaign(20261213, false);
  if (name === 'roster') {
    const rng = makeRng(99);
    campaign.mapsCleared = 1;
    campaign.totalKills = 7;
    campaign.roster.forEach((unit, i) => {
      grantXp(rng, unit, 100 + i * 12);
      unit.xp = 20 + i * 11;
      unit.hp = unit.maxHp - (i % 3);
      unit.kills = i % 3;
    });
    const battle = startBattle(campaign, 1);
    return { campaign, battle, screen: 'title', help: false };
  }
  const battle = startBattle(campaign, 0);
  battle.turn = 3;
  battle.log = [
    'Sera strikes Ghor for 9 — lance over sword, triangle advantage.',
    'Mira\'s Ember Nova splashes Vex for 4.',
    'Rowan is ready. Move beside a foe to preview damage.',
  ];
  const rowan = place(battle, byCls(battle, 'player', 'blade').id, 5, 5, 19);
  const sera = place(battle, byCls(battle, 'player', 'spear').id, 5, 3, 21);
  const tomas = place(battle, byCls(battle, 'player', 'archer').id, 4, 7, 20);
  const mira = place(battle, byCls(battle, 'player', 'mage').id, 4, 4, 16);
  const odette = place(battle, byCls(battle, 'player', 'healer').id, 3, 6, 20);
  const kellan = place(battle, byCls(battle, 'player', 'cavalry').id, 6, 6, 22);
  const eSpear = place(battle, byCls(battle, 'enemy', 'spear', 0).id, 8, 3, 15);
  const eBlade = place(battle, byCls(battle, 'enemy', 'blade').id, 9, 5, 13);
  const eArcher = place(battle, byCls(battle, 'enemy', 'archer').id, 11, 2, 20);
  const eArmor = place(battle, byCls(battle, 'enemy', 'armor').id, 10, 7, 24);
  place(battle, byCls(battle, 'enemy', 'mage').id, 12, 4, 19);
  place(battle, byCls(battle, 'enemy', 'cavalry').id, 11, 8, 24);
  place(battle, byCls(battle, 'enemy', 'spear', 1).id, 12, 6, 24);
  rowan.level = 2; rowan.xp = 46; rowan.kills = 2;
  sera.level = 2; sera.xp = 18;
  mira.xp = 64;
  tomas.acted = true;
  odette.acted = true;

  if (name === 'enemy') {
    battle.phase = 'enemy';
    battle.banner = 'ENEMY PHASE';
    battle.enemyActiveId = eBlade.id;
    battle.selectedId = null;
    battle.cursor = { x: kellan.x, y: kellan.y };
    battle.floats = [
      { x: kellan.x, y: kellan.y, text: '-9', color: '#ff7b72', age: 0.35, life: 1.6 },
      { x: rowan.x, y: rowan.y, text: 'CRIT 14!', color: '#f2c14e', age: 0.55, life: 1.6 },
      { x: sera.x, y: sera.y, text: 'MISS · forest cover', color: '#9aa5b5', age: 0.25, life: 1.6 },
    ];
    battle.log = [
      'Enemy phase: Vex charges Odette for 9.',
      'Ghor lands a CRIT on Rowan — 14 damage!',
      'Skaal shoots Sera… MISS (forest cover).',
    ];
    return { campaign, battle, screen: 'battle', help: false, flash: { x: kellan.x, y: kellan.y, alpha: 0.35 } };
  }

  if (name === 'victory') {
    battle.stats = { kills: 7, damageDealt: 96, damageTaken: 41, heals: 15, levelUps: ['Rowan', 'Sera'] };
    for (const foe of battle.units.filter((u) => u.side === 'enemy')) { foe.alive = false; foe.hp = 0; }
    finishBattle(battle, 'victory');
    return { campaign, battle, screen: 'summary', help: false };
  }

  // Cover: Rowan selected mid-bridge, move + attack overlays up, forecast
  // open against the enemy blade holding the far bank, threat tiles lit.
  rowan.x = 7;
  rowan.y = 3;
  eBlade.x = 8;
  eBlade.y = 3;
  eSpear.x = 10;
  eSpear.y = 2;
  battle.selectedId = rowan.id;
  battle.mode = 'forecast';
  battle.undo = { x: 6, y: 3 };
  battle.forecastTargetId = eBlade.id;
  battle.cursor = { x: eBlade.x, y: eBlade.y };
  battle.floats = [
    { x: sera.x, y: sera.y, text: '-7', color: '#ff7b72', age: 0.5, life: 1.6 },
  ];
  return { campaign, battle, screen: 'battle', help: false };
}
