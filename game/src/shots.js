// Screenshot scenes for Ember Banner (?shot=cover|enemy|roster|victory).
// Each scene builds a real battle through the same state functions the game
// uses, then arranges units, selection, forecast and damage numbers so the
// frame shows the game mid-play: cover is the Ashen Terraces at the moment
// of Tomas's promotion to Sniper — he stands on the high plateau (▲▲)
// with a Deadeye forecast open downhill against a spearman standing on
// emberglass, the forecast naming High ground and the cracking glass,
// while red intent arrows telegraph every foe's next-phase strike over
// the intent threat-zone; enemy is the night ambush springing from
// fog-of-war under the threat overlay; roster is the terraces deploy
// screen with gold PROMOTE badges; victory is the graded summary with
// the replay scrubber mid-battle and the concise battle log. Units stay
// large and readable in every frame.

import { newCampaign, startBattle, finishBattle, unitById, snapshotBattle, recordReplayEvent } from './state.js';
import { grantXp, checkBossPhase, attackBreakable, shatterEmberglass, crackEmberglass } from './rules.js';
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
  campaign.mapsCleared = 7;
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
  const tomas = campaign.roster.find((u) => u.name === 'Tomas');
  promoteUnit(tomas);
  tomas.hp = tomas.maxHp - 2;
  campaign.bonds = { 'Corin|Lira': 17, 'Rowan|Sera': 11 };
  // Deploy the fliers' bond pair for the siege; Kellan and Odette rest.
  campaign.deployed = campaign.roster.filter((u) => !['Kellan', 'Odette'].includes(u.name)).map((u) => u.id);
  return campaign;
}

export function stageShot(name) {
  if (name === 'roster') {
    const campaign = seasonedCampaign();
    return { campaign, battle: null, screen: 'deploy', help: false, deployMapIndex: 7 };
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
    place(battle, byCls(battle, 'player', 'sniper').id, 4, 8, 18);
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
    return { campaign, battle, screen: 'battle', help: false, showThreat: true, flash: { x: rowan.x, y: rowan.y, alpha: 0.35 } };
  }

  // Ashen Terraces scenes (cover + victory share the staging).
  const campaign = seasonedCampaign();
  const battle = startBattle(campaign, 7);
  battle.turn = 5;
  battle.log = [
    'Ashen Terraces — seize the ember shrine on the high plateau.',
    'Tomas promotes to Sniper! Deadeye is armed on the high ground.',
    'Red arrows telegraph every foe — plan around the intents, then strike.',
  ];
  const rowan = place(battle, byCls(battle, 'player', 'blade').id, 6, 6, 21);
  const sera = place(battle, byCls(battle, 'player', 'spear').id, 5, 7, 23);
  const tomas = place(battle, byCls(battle, 'player', 'sniper').id, 5, 1, 20);
  const mira = place(battle, byCls(battle, 'player', 'mage').id, 9, 5, 16);
  const lira = place(battle, byCls(battle, 'player', 'falcon').id, 10, 3, 20);
  const corin = place(battle, byCls(battle, 'player', 'sorcerer').id, 8, 6, 17);
  const boss = place(battle, byCls(battle, 'enemy', 'boss').id, 8, 1, 18);
  checkBossPhase(boss);
  place(battle, byCls(battle, 'enemy', 'armor').id, 6, 1, 24);
  place(battle, byCls(battle, 'enemy', 'healer').id, 9, 0, 18);
  place(battle, byCls(battle, 'enemy', 'archer').id, 4, 4, 17);
  place(battle, byCls(battle, 'enemy', 'mage').id, 9, 2, 15);
  const eSpear = place(battle, byCls(battle, 'enemy', 'spear').id, 6, 3, 13);
  place(battle, byCls(battle, 'enemy', 'blade').id, 6, 5, 19);
  place(battle, byCls(battle, 'enemy', 'pegasus').id, 11, 4, 16);
  place(battle, byCls(battle, 'enemy', 'darkmage').id, 8, 4, 14);
  // The terrace edge has already claimed its toll: one emberglass
  // sheet shattered into rubble, its neighbour cracked and pulsing.
  shatterEmberglass(battle.map, battle.units, 7, 3, []);
  crackEmberglass(battle.map, 8, 3, []);
  battle.stats.shatters = 1;
  battle.reinforcementsPending = battle.reinforcementsPending.filter((r) => r.turn > 5);
  mira.acted = true;
  recordReplayEvent(battle, 'Tomas promotes to Sniper on the high plateau!');
  recordReplayEvent(battle, 'Emberglass shatters on the terrace edge.');
  recordReplayEvent(battle, 'Enemy intents telegraph six strikes — the banner holds the steps.');
  snapshotBattle(battle, 'Turn 5 · the terraces');
  lira.x = 10; lira.y = 3;
  snapshotBattle(battle, 'Turn 5 · Deadeye');

  if (name === 'victory') {
    battle.turn = 12;
    battle.stats = { kills: 11, damageDealt: 264, damageTaken: 71, heals: 30, levelUps: ['Rowan', 'Sera'], playerDeaths: 0, promotions: ['Tomas → Sniper', 'Lira → Falcon Knight'], breaks: 0, shatters: 2 };
    recordReplayEvent(battle, 'Tomas strikes downhill — high ground tells!');
    recordReplayEvent(battle, 'Lira seizes the ember shrine. Malachar falls.');
    for (const foe of battle.units.filter((u) => u.side === 'enemy')) { foe.alive = false; foe.hp = 0; }
    lira.x = 8; lira.y = 0;
    finishBattle(battle, 'victory');
    return { campaign, battle, screen: 'summary', help: false, replayIndex: 1 };
  }

  // Cover: the promotion moment on the terraces. Tomas the new Sniper
  // stands on the ▲▲ plateau, Deadeye armed, forecast open downhill
  // against a spearman standing on emberglass — the card names High
  // ground, Deadeye, tier-2 mastery and the cracking glass. Around
  // him the red intent arrows telegraph the whole enemy phase: the
  // armor beside him, the blade about to strike Rowan, the pegasus
  // diving Lira, the healer mending the enraged warlord. The intent
  // threat-zone shades the ground those arrows can reach.
  tomas.skillArmed = true;
  battle.selectedId = tomas.id;
  battle.mode = 'forecast';
  battle.undo = { x: 6, y: 9 };
  battle.forecastTargetId = eSpear.id;
  battle.cursor = { x: eSpear.x, y: eSpear.y };
  battle.floats = [
    { x: tomas.x, y: tomas.y, text: 'HIGH GROUND ▲▲', color: '#f2c14e', age: 0.3, life: 2 },
    { x: boss.x, y: boss.y, text: 'ENRAGED', color: '#ff9d45', age: 0.5, life: 1.8 },
    { x: 7, y: 3, text: 'EMBERGLASS SHATTERED!', color: '#ff9d45', age: 0.7, life: 1.7 },
  ];
  return {
    campaign, battle, screen: 'battle', help: false, showThreat: true, showIntents: true,
    levelUpBanner: { text: 'Tomas: Archer → Sniper — Deadeye!', life: 3 },
  };
}
