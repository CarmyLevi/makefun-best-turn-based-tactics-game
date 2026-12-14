// Screenshot scenes for Ember Banner (?shot=cover|enemy|roster|victory).
// Each scene builds a real battle through the same state functions the game
// uses, then arranges units, selection, forecast and damage numbers so the
// frame shows the game mid-play: cover is the Cinderfall Basin at the
// moment the Ember Tide turns — the flood has claimed the south-east
// basin and its next step pulses north, Sera has just thrown the West
// Vent open so the western channel stands drained and dry, a swept
// cavalryman clings to the shore, Malachar's Cinder Slam is telegraphed
// over the hero cluster (with one of his own blades baited inside it),
// and Tomas the Sniper stands on emberglass high ground with a Deadeye
// forecast naming High ground, the shattering glass and the foe
// intents, while red arrows telegraph the whole enemy phase over the
// intent threat-zone; enemy is the night ambush springing from
// fog-of-war under the threat overlay; roster is the basin deploy
// screen with gold PROMOTE badges; victory is the graded summary with
// the replay scrubber mid-battle and the concise battle log. Units stay
// large and readable in every frame.

import { newCampaign, startBattle, finishBattle, unitById, snapshotBattle, recordReplayEvent, applyTideAdvance, applyVentWork, refreshSlam } from './state.js';
import { grantXp, checkBossPhase, crackEmberglass } from './rules.js';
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
// bond between Lira and Corin, and tier-2 promotions into the basin.
// Lira has just promoted to Falcon Knight; Rowan and Sera stand at Lv5
// with their PROMOTE badges waiting on the deploy screen.
function seasonedCampaign() {
  const campaign = newCampaign(20261213, false, 'normal');
  const rng = makeRng(99);
  campaign.mapsCleared = 8;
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
    return { campaign, battle: null, screen: 'deploy', help: false, deployMapIndex: 8 };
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

  // Cinderfall Basin scenes (cover + victory share the staging).
  const campaign = seasonedCampaign();
  const battle = startBattle(campaign, 8);
  battle.turn = 4;
  const rowan = place(battle, byCls(battle, 'player', 'blade').id, 6, 6, 21);
  const sera = place(battle, byCls(battle, 'player', 'spear').id, 1, 4, 23);
  const tomas = place(battle, byCls(battle, 'player', 'sniper').id, 7, 2, 20);
  const mira = place(battle, byCls(battle, 'player', 'mage').id, 7, 6, 16);
  const lira = place(battle, byCls(battle, 'player', 'falcon').id, 9, 6, 20);
  const corin = place(battle, byCls(battle, 'player', 'sorcerer').id, 7, 7, 17);
  const boss = place(battle, byCls(battle, 'enemy', 'boss').id, 8, 1, 18);
  checkBossPhase(boss);
  place(battle, byCls(battle, 'enemy', 'armor').id, 6, 1, 24);
  place(battle, byCls(battle, 'enemy', 'healer').id, 9, 0, 18);
  place(battle, byCls(battle, 'enemy', 'archer').id, 5, 2, 17);
  place(battle, byCls(battle, 'enemy', 'mage').id, 9, 2, 15);
  const eSpear = place(battle, byCls(battle, 'enemy', 'spear').id, 7, 4, 12);
  const eBlade = place(battle, byCls(battle, 'enemy', 'blade').id, 7, 5, 19);
  place(battle, byCls(battle, 'enemy', 'pegasus').id, 11, 3, 16);
  place(battle, byCls(battle, 'enemy', 'darkmage').id, 4, 4, 14);
  const eCavalry = place(battle, byCls(battle, 'enemy', 'cavalry').id, 9, 8, 20);
  // Three turns of tide: the flood claims the southern basin, and the
  // last rise sweeps the cavalryman who lingered on the shore.
  battle.floats = [];
  applyTideAdvance(battle);
  applyTideAdvance(battle);
  applyTideAdvance(battle);
  // Sera throws the West Vent open: the western channel drains back to
  // dry ground and the tide is barred from it — the flood now presses
  // only against the east, exactly as the pulsing preview shows.
  applyVentWork(battle, sera);
  sera.acted = true;
  refreshSlam(battle);
  // The terrace glass has already claimed its toll beside Tomas.
  crackEmberglass(battle.map, 8, 2, []);
  battle.reinforcementsPending = battle.reinforcementsPending.filter((r) => r.turn > 4);
  mira.acted = true;
  battle.log = [
    'Cinderfall Basin — outrun the Ember Tide, seize the cinder shrine.',
    'Sera throws the West Vent open — the western channel drains dry!',
    'Malachar telegraphs a Cinder Slam — spread out, or bait his blade in!',
  ];
  recordReplayEvent(battle, 'The Ember Tide floods the southern basin.');
  recordReplayEvent(battle, 'Sera opens the West Vent — the flood turns east.');
  recordReplayEvent(battle, 'A Cinder Slam is telegraphed over the banner.');
  snapshotBattle(battle, 'Turn 4 · the tide turns');
  snapshotBattle(battle, 'Turn 4 · Deadeye on the glass');

  if (name === 'victory') {
    battle.turn = 13;
    battle.stats = { kills: 12, damageDealt: 288, damageTaken: 83, heals: 30, levelUps: ['Rowan', 'Sera'], playerDeaths: 0, promotions: ['Tomas → Sniper', 'Lira → Falcon Knight'], breaks: 0, shatters: 2, tideSweeps: 4, ventsWorked: 3, slamHits: 5 };
    recordReplayEvent(battle, 'Tomas strikes downhill — high ground tells!');
    recordReplayEvent(battle, 'Lira seizes the cinder shrine as the tide takes the basin.');
    for (const foe of battle.units.filter((u) => u.side === 'enemy')) { foe.alive = false; foe.hp = 0; }
    lira.x = 8; lira.y = 0;
    finishBattle(battle, 'victory');
    return { campaign, battle, screen: 'summary', help: false, replayIndex: 1 };
  }

  // Cover: the tide turns in the Cinderfall Basin. Tomas the Sniper
  // stands on emberglass high ground (▲), Deadeye armed, forecast open
  // downhill against the spearman — the card names High ground, the
  // shattering glass under Tomas, Deadeye and tier-2 mastery. Below
  // him the Ember Tide floods the south-east with its next step
  // pulsing north, the West Vent steams open over drained ground, the
  // swept cavalryman clings to the shore, and Malachar's Cinder Slam
  // zone burns red over the hero cluster — with his own blade baited
  // inside it. Red intent arrows telegraph the whole enemy phase.
  tomas.skillArmed = true;
  battle.selectedId = tomas.id;
  battle.mode = 'forecast';
  battle.undo = { x: 5, y: 8 };
  battle.forecastTargetId = eSpear.id;
  battle.cursor = { x: eSpear.x, y: eSpear.y };
  battle.floats = [
    { x: tomas.x, y: tomas.y, text: 'HIGH GROUND ▲', color: '#f2c14e', age: 0.3, life: 2 },
    { x: boss.x, y: boss.y, text: 'ENRAGED', color: '#ff9d45', age: 0.5, life: 1.8 },
    { x: 9, y: 9, text: 'EMBER TIDE RISES!', color: '#ff9d45', age: 0.4, life: 1.9 },
    { x: sera.x, y: sera.y, text: 'VENT OPEN!', color: '#7ee7d2', age: 0.6, life: 1.8 },
    { x: eCavalry.x, y: eCavalry.y, text: 'SWEPT! -6', color: '#ff9d45', age: 0.7, life: 1.7 },
    // No float on the baited blade: the CINDER SLAM chip above the
    // zone must stay readable, and the log names the bait.
  ];
  return {
    campaign, battle, screen: 'battle', help: false, showThreat: true, showIntents: true,
    // No promotion banner on the basin cover: the flooded south and
    // the swept cavalryman are the story, and Tomas's Sniper rank
    // already reads from his unit card and gold tier-2 trim.
    levelUpBanner: null,
  };
}
