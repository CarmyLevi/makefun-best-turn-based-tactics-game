// Screenshot scenes for Ember Banner (?shot=cover|enemy|roster|victory).
// Each scene builds a real battle through the same state functions the game
// uses, then arranges units, selection, forecast and damage numbers so the
// frame shows the game mid-play: cover is the castle siege at the moment
// of Lira's promotion to Falcon Knight — Sky Rend forecast open against
// the gate spear, a cracked wall, a crewed ballista, the enraged warlord
// on his throne; enemy is the night ambush springing from fog-of-war;
// roster is the siege deploy screen with gold PROMOTE badges; victory is
// the graded summary with the replay scrubber mid-battle and the concise
// battle log. Units stay large and readable in every frame.

import { newCampaign, startBattle, finishBattle, unitById, snapshotBattle, recordReplayEvent } from './state.js';
import { grantXp, checkBossPhase, attackBreakable } from './rules.js';
import { promoteUnit } from './classes.js';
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

// A levelled late-campaign roster: heroes carry levels, wounds, a rank-B
// bond between Lira and Corin, and tier-2 promotions into the siege.
// Lira has just promoted to Falcon Knight; Rowan and Sera stand at Lv5
// with their PROMOTE badges waiting on the deploy screen.
function seasonedCampaign() {
  const campaign = newCampaign(20261213, false, 'normal');
  const rng = makeRng(99);
  campaign.mapsCleared = 5;
  campaign.totalKills = 34;
  campaign.roster.forEach((unit, i) => {
    for (let lvl = 0; lvl < 4; lvl += 1) grantXp(rng, unit, 100);
    grantXp(rng, unit, 40 + i * 7);
    unit.xp = 22 + i * 9;
    unit.hp = unit.maxHp - (i % 3);
    unit.kills = 2 + (i % 4);
  });
  const lira = campaign.roster.find((u) => u.name === 'Lira');
  promoteUnit(lira);
  lira.hp = lira.maxHp - 3;
  const corin = campaign.roster.find((u) => u.name === 'Corin');
  promoteUnit(corin);
  campaign.bonds = { 'Corin|Lira': 17, 'Rowan|Sera': 11 };
  // Deploy the fliers' bond pair for the siege; Kellan and Odette rest.
  campaign.deployed = campaign.roster.filter((u) => !['Kellan', 'Odette'].includes(u.name)).map((u) => u.id);
  return campaign;
}

export function stageShot(name) {
  if (name === 'roster') {
    const campaign = seasonedCampaign();
    return { campaign, battle: null, screen: 'deploy', help: false, deployMapIndex: 6 };
  }

  if (name === 'enemy') {
    // Night ambush: the trap springs. One archer is visible striking
    // Rowan; the rest of the ambush stays hidden in fog-of-war darkness.
    const campaign = seasonedCampaign();
    const battle = startBattle(campaign, 5);
    battle.turn = 3;
    battle.phase = 'enemy';
    battle.banner = 'ENEMY PHASE';
    const rowan = place(battle, byCls(battle, 'player', 'blade').id, 6, 6, 17);
    const sera = place(battle, byCls(battle, 'player', 'spear').id, 5, 6, 22);
    place(battle, byCls(battle, 'player', 'archer').id, 4, 8, 18);
    place(battle, byCls(battle, 'player', 'mage').id, 8, 8, 15);
    place(battle, byCls(battle, 'player', 'falcon').id, 7, 5, 20);
    place(battle, byCls(battle, 'player', 'sorcerer').id, 7, 8, 16);
    const ambusher = place(battle, byCls(battle, 'enemy', 'archer', 0).id, 6, 4, 18);
    ambusher.ambush = false;
    const dark = place(battle, byCls(battle, 'enemy', 'darkmage').id, 8, 5, 14);
    dark.ambush = false;
    battle.enemyActiveId = ambusher.id;
    battle.cursor = { x: rowan.x, y: rowan.y };
    battle.floats = [
      { x: rowan.x, y: rowan.y, text: '-9 AMBUSH!', color: '#f2c14e', age: 0.2, life: 1.7 },
      { x: ambusher.x, y: ambusher.y, text: 'FROM THE DARK!', color: '#ff9d45', age: 0.7, life: 1.8 },
      { x: sera.x, y: sera.y, text: 'MISS · the dark', color: '#9aa5b5', age: 0.9, life: 1.6 },
    ];
    battle.log = [
      'Enemy phase: the ambush springs from the night fog!',
      'You see 3 tiles around each hero — tier-2 heroes see 4.',
      'Survive 6 turns. Something else stirs in the dark…',
    ];
    return { campaign, battle, screen: 'battle', help: false, flash: { x: rowan.x, y: rowan.y, alpha: 0.35 } };
  }

  // Castle siege scenes (cover + victory share the staging).
  const campaign = seasonedCampaign();
  const battle = startBattle(campaign, 6);
  battle.turn = 6;
  battle.log = [
    'Castle Siege — batter the walls or storm the gate bridge.',
    'Lira promotes to Falcon Knight! Sky Rend is armed.',
    'Malachar enrages on his throne. He will not retreat.',
  ];
  const rowan = place(battle, byCls(battle, 'player', 'blade').id, 6, 5, 22);
  const sera = place(battle, byCls(battle, 'player', 'spear').id, 5, 6, 24);
  const tomas = place(battle, byCls(battle, 'player', 'archer').id, 1, 8, 19);
  const mira = place(battle, byCls(battle, 'player', 'mage').id, 9, 6, 16);
  const lira = place(battle, byCls(battle, 'player', 'falcon').id, 7, 4, 21);
  const corin = place(battle, byCls(battle, 'player', 'sorcerer').id, 8, 5, 18);
  const boss = place(battle, byCls(battle, 'enemy', 'boss').id, 8, 1, 16);
  checkBossPhase(boss);
  place(battle, byCls(battle, 'enemy', 'armor', 0).id, 6, 2, 22);
  place(battle, byCls(battle, 'enemy', 'armor', 1).id, 8, 2, 25);
  place(battle, byCls(battle, 'enemy', 'healer').id, 7, 2, 18);
  place(battle, byCls(battle, 'enemy', 'darkmage').id, 5, 1, 15);
  place(battle, byCls(battle, 'enemy', 'archer').id, 10, 1, 19);
  const eSpear = place(battle, byCls(battle, 'enemy', 'spear').id, 7, 3, 17);
  // Siege damage already done: the west wall is cracked and near falling.
  mira.x = 6; mira.y = 5;
  attackBreakable(battle.map, battle.units, mira, 6, 3);
  mira.x = 9; mira.y = 6;
  rowan.x = 6; rowan.y = 5;
  battle.reinforcementsPending = battle.reinforcementsPending.filter((r) => r.turn > 4);
  tomas.acted = false;
  mira.acted = true;
  recordReplayEvent(battle, 'Lira promotes to Falcon Knight!');
  recordReplayEvent(battle, 'Mira cracks the west castle wall.');
  snapshotBattle(battle, 'Turn 6 · the breach');
  lira.x = 7; lira.y = 4;
  snapshotBattle(battle, 'Turn 6 · Sky Rend');

  if (name === 'victory') {
    battle.turn = 11;
    battle.stats = { kills: 10, damageDealt: 238, damageTaken: 64, heals: 26, levelUps: ['Rowan', 'Sera'], playerDeaths: 0, promotions: ['Lira → Falcon Knight', 'Corin → Sorcerer'], breaks: 2 };
    recordReplayEvent(battle, 'The west wall falls — rubble where the wall stood!');
    recordReplayEvent(battle, 'Lira seizes the throne. Malachar falls.');
    for (const foe of battle.units.filter((u) => u.side === 'enemy')) { foe.alive = false; foe.hp = 0; }
    lira.x = 7; lira.y = 1;
    finishBattle(battle, 'victory');
    return { campaign, battle, screen: 'summary', help: false, replayIndex: 1 };
  }

  // Cover: the promotion moment inside the siege. Lira the new Falcon
  // Knight hovers over the gate bridge, Sky Rend armed, forecast open
  // against the gate spear; Corin the Sorcerer steadies her within bond
  // range; Tomas crews the ballista; the west wall cracks; Malachar
  // burns enraged above the throne. Gold trim keeps every unit large
  // and readable, and the forecast names Sky Rend, the bond and tier-2
  // mastery — nothing hidden.
  lira.movedTiles = 5;
  lira.skillArmed = true;
  battle.selectedId = lira.id;
  battle.mode = 'forecast';
  battle.undo = { x: 6, y: 9 };
  battle.forecastTargetId = eSpear.id;
  battle.cursor = { x: eSpear.x, y: eSpear.y };
  battle.floats = [
    { x: lira.x, y: lira.y, text: 'PROMOTED: FALCON KNIGHT!', color: '#f2c14e', age: 0.35, life: 2 },
    { x: boss.x, y: boss.y, text: 'ENRAGED', color: '#ff9d45', age: 0.5, life: 1.8 },
    { x: 6, y: 3, text: 'WALL CRACKED!', color: '#ffd94d', age: 0.7, life: 1.7 },
  ];
  return {
    campaign, battle, screen: 'battle', help: false,
    levelUpBanner: { text: 'Lira: Pegasus Knight → Falcon Knight — Sky Rend!', life: 3 },
  };
}
