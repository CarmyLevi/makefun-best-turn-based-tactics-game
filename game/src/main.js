// Ember Banner bootstrap: builds the view, runs the render loop, animates
// movement along real paths, resolves combat and siege battering through
// rules.js (emberglass shattering included), records replay events for
// the victory scrubber, sequences the enemy phase one AI plan at a time
// (ambushes, bridge-cutting, vent-sabotage and tide-dodging included —
// the same plans the red intent arrows telegraphed during the player
// phase), lands the telegraphed Cinder Slam as the enemy phase opens
// and raises the Ember Tide as each new player turn begins (both via
// state.js, so the log, floats and replay all tell the same story),
// and routes buttons including promotion badges and New Game+.
// Screenshot mode (?shot=cover|enemy|roster|victory) stages a frozen
// real frame: the Cinderfall Basin cover with the Ember Tide mid-rise,
// a drained vent channel, a telegraphed Cinder Slam and intent arrows,
// the night ambush, the deploy screen with PROMOTE badges, and the
// replay victory screen.

import { draw, VIEW_W, VIEW_H } from './render.js';
import { attachInput, deselect, undoMove, selectedUnit } from './input.js';
import { newCampaign, newGamePlus, ngPlusXpScale, startBattle, beginPhase, endPlayerPhase, endEnemyPhase, afterAction, pushLog, unitById, armSkill, saveGame, loadGame, grantBondPoints, deployedRoster, promoteHero, recordReplayEvent, snapshotBattle } from './state.js';
import { MAPS } from './maps.js';
import { resolveCombat, grantXp, xpForCombat, healAmount, radianceSplash, attackBreakable } from './rules.js';
import { planEnemyTurn, pickFocusTarget } from './ai.js';
import { classOf, canPromote, baseClassOf } from './classes.js';
import { sfx } from './audio.js';
import { stageShot } from './shots.js';
import { seedFromText } from './rng.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const view = {
  campaign: newCampaign(20261213, false),
  battle: null,
  screen: 'title',
  help: false,
  hover: null,
  animating: false,
  flash: null,
  levelUpBanner: null,
  enemyTimer: 0,
  enemyQueue: [],
  deployMapIndex: 0,
  replayIndex: null,
};

if (shot) {
  const staged = stageShot(shot);
  view.campaign = staged.campaign;
  view.battle = staged.battle;
  view.screen = staged.screen;
  view.flash = staged.flash || null;
  view.showThreat = Boolean(staged.showThreat);
  view.showIntents = staged.showIntents !== false;
  view.deployMapIndex = staged.deployMapIndex || 0;
  view.replayIndex = staged.replayIndex !== undefined ? staged.replayIndex : null;
  view.levelUpBanner = staged.levelUpBanner || null;
} else {
  view.battle = startBattle(view.campaign, 0);
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function addFloat(battle, x, y, text, color) {
  battle.floats.push({ x, y, text, color, age: 0, life: 1.5 });
}

function applyCombatEvents(battle, attacker, defender, events) {
  let killed = false;
  for (const ev of events) {
    if (ev.type === 'hit' || ev.type === 'crit') {
      addFloat(battle, ev.x, ev.y, ev.type === 'crit' ? `CRIT ${ev.dmg}!` : `-${ev.dmg}`, ev.type === 'crit' ? '#f2c14e' : '#ff7b72');
      view.flash = { x: ev.x, y: ev.y, alpha: 0.5 };
      if (ev.type === 'crit') sfx.crit(); else sfx.hit();
      const from = unitById(battle, ev.from);
      const to = unitById(battle, ev.to);
      pushLog(battle, `${from.name} ${ev.counter ? 'counters' : 'hits'} ${to.name} for ${ev.dmg}${ev.type === 'crit' ? ' — CRITICAL!' : '.'}`);
      if (attacker.side === 'player' && !ev.counter) battle.stats.damageDealt += ev.dmg;
      if (defender.side === 'player' && ev.counter) battle.stats.damageDealt += ev.dmg;
      if (to.side === 'player') battle.stats.damageTaken += ev.dmg;
    } else if (ev.type === 'miss') {
      addFloat(battle, ev.x, ev.y, 'MISS', '#9aa5b5');
      sfx.miss();
      const from = unitById(battle, ev.from);
      const to = unitById(battle, ev.to);
      pushLog(battle, `${from.name} attacks ${to.name}… MISS (${ev.reason}).`);
    } else if (ev.type === 'splash') {
      addFloat(battle, ev.x, ev.y, `-${ev.dmg}`, '#ff9d45');
      const to = unitById(battle, ev.to);
      pushLog(battle, `${ev.dmg >= 7 ? 'Inferno' : 'Ember Nova'} splashes ${to.name} for ${ev.dmg}.`);
    } else if (ev.type === 'drain') {
      addFloat(battle, ev.x, ev.y, `+${ev.dmg} DRAIN`, '#b07dff');
      const to = unitById(battle, ev.to);
      pushLog(battle, `${classOf(to).skill.name} restores ${ev.dmg} HP to ${to.name}.`);
      sfx.heal();
    } else if (ev.type === 'phase2') {
      addFloat(battle, ev.x, ev.y, 'MALACHAR ENRAGED!', '#ff9d45');
      pushLog(battle, 'Malachar enrages! +3 ATK, +2 SPD, +10 crit — he will not retreat.');
      recordReplayEvent(battle, 'Malachar enrages at half health!');
      announce('Malachar enraged!');
      sfx.crit();
    } else if (ev.type === 'emberglass') {
      if (ev.shattered) {
        addFloat(battle, ev.x, ev.y, `EMBERGLASS SHATTERS -${ev.dmg}`, '#ff9d45');
        const to = ev.to ? unitById(battle, ev.to) : null;
        pushLog(battle, `Emberglass shatters${to ? ` under ${to.name} (-${ev.dmg} HP)` : ''} — the sheet becomes rubble!`);
        recordReplayEvent(battle, `Emberglass shatters${to ? ` under ${to.name}` : ''}.`);
        battle.stats.shatters = (battle.stats.shatters || 0) + 1;
        if (to && to.side === 'player') battle.stats.damageTaken += ev.dmg;
        sfx.crit();
      } else if (ev.cracked) {
        addFloat(battle, ev.x, ev.y, 'EMBERGLASS CRACKS!', '#ffd94d');
        pushLog(battle, 'Emberglass cracks — the next hit or turn standing on it shatters the sheet.');
      }
    } else if (ev.type === 'death') {
      const to = unitById(battle, ev.to);
      sfx.death();
      pushLog(battle, `${to.name} falls!`);
      recordReplayEvent(battle, `${to.name} (${classOf(to).name}) falls.`);
      if (to.side === 'enemy') { battle.stats.kills += 1; killed = true; }
      if (to.side === 'player') battle.stats.playerDeaths += 1;
      battle.focusId = pickFocusTarget(battle.units, null);
    }
  }
  return killed;
}

function awardXp(battle, unit, amount) {
  const gains = grantXp(battle.rng, unit, amount);
  if (gains && unit.side === 'player') {
    const parts = Object.keys(gains).map((s) => `${s.toUpperCase()}+1`);
    battle.stats.levelUps.push(unit.name);
    const promoNote = unit.promotionReady ? ' — PROMOTION READY at deploy!' : '';
    view.levelUpBanner = { text: `${unit.name} reached Lv${unit.level}${parts.length ? ` — ${parts.join(', ')}` : ''}${promoNote}`, life: 2.6 };
    pushLog(battle, `${unit.name} levels up to Lv${unit.level}! ${parts.join(', ')}${promoNote}`);
    recordReplayEvent(battle, `${unit.name} reaches Lv${unit.level}${unit.promotionReady ? ' — promotion ready!' : ''}`);
    sfx.level();
  }
  return gains;
}

function applyBreakEvents(battle, attacker, events) {
  for (const ev of events) {
    if (ev.type === 'breakHit') {
      addFloat(battle, ev.x, ev.y, `-${ev.dmg} STONE`, '#ffd94d');
      view.flash = { x: ev.x, y: ev.y, alpha: 0.4 };
      pushLog(battle, `${attacker.name} batters the ${ev.name.toLowerCase()} for ${ev.dmg} (${ev.hp} HP left).`);
      sfx.hit();
    } else if (ev.type === 'breakDown') {
      addFloat(battle, ev.x, ev.y, `${ev.name.toUpperCase()} FALLS!`, '#f2c14e');
      pushLog(battle, `The ${ev.name.toLowerCase()} falls — ${ev.becomes === 'W' ? 'the river takes the span!' : 'rubble where the wall stood!'}`);
      recordReplayEvent(battle, `${attacker.name} breaks the ${ev.name.toLowerCase()} down!`);
      battle.stats.breaks = (battle.stats.breaks || 0) + 1;
      sfx.crit();
    }
  }
}

function finishUnitTurn(battle, unit) {
  unit.acted = true;
  deselect(battle);
  battle.undo = null;
  const result = afterAction(battle, unit);
  if (result) {
    view.screen = 'summary';
    if (result === 'victory') sfx.victory(); else sfx.defeat();
    announce(result === 'victory' ? 'Victory!' : 'Defeat.');
    return;
  }
  const ready = battle.units.filter((u) => u.alive && u.side === 'player' && !u.acted);
  if (battle.phase === 'player' && ready.length === 0) startEnemyPhase();
}

function animatePath(unit, path, done) {
  if (!path || path.length <= 1) { done(); return; }
  view.animating = true;
  sfx.move();
  let step = 1;
  const timer = setInterval(() => {
    unit.x = path[step].x;
    unit.y = path[step].y;
    view.battle.cursor = { x: unit.x, y: unit.y };
    step += 1;
    if (step >= path.length) {
      clearInterval(timer);
      view.animating = false;
      done();
    }
  }, 90);
}

const hooks = {
  deployToggle(unitId) {
    const campaign = view.campaign;
    const unit = campaign.roster.find((u) => u.id === unitId);
    if (!unit || !unit.alive) return;
    const map = MAPS[view.deployMapIndex || 0];
    const limit = map.deployLimit || 6;
    if (!campaign.deployed) campaign.deployed = [];
    if (campaign.deployed.includes(unitId)) {
      campaign.deployed = campaign.deployed.filter((id) => id !== unitId);
    } else if (deployedRoster(campaign, map).length < limit) {
      campaign.deployed.push(unitId);
    } else {
      announce(`Squad full (${limit}). Bench someone first.`);
      return;
    }
    sfx.select();
  },
  moveUnit(unit, path, done) {
    const battle = view.battle;
    battle.undo = { x: unit.x, y: unit.y };
    unit.movedTiles = path.length - 1;
    animatePath(unit, path, () => { if (done) done(); });
  },
  attack(attacker, defender) {
    const battle = view.battle;
    battle.mode = 'select';
    battle.forecastTargetId = null;
    battle.breakTarget = null;
    const events = resolveCombat(battle.map, battle.units, battle.rng, attacker, defender, battle.bonds);
    const killed = applyCombatEvents(battle, attacker, defender, events);
    const xpScale = (battle.campaign.difficulty === 'hard' ? 1.2 : 1) * ngPlusXpScale(battle.campaign);
    if (attacker.alive) awardXp(battle, attacker, Math.round(xpForCombat(attacker, defender, killed) * xpScale));
    if (defender.alive && defender.side === 'player') awardXp(battle, defender, Math.round(8 * xpScale));
    const bondUp = grantBondPoints(battle, attacker, killed);
    if (bondUp) {
      pushLog(battle, `Bond deepens: ${attacker.name} & ${bondUp.partner} reach rank ${bondUp.rank}!`);
      recordReplayEvent(battle, `${attacker.name} & ${bondUp.partner} reach bond rank ${bondUp.rank}.`);
      addFloat(battle, attacker.x, attacker.y, `BOND ${bondUp.rank}!`, '#f2c14e');
      sfx.level();
    }
    finishUnitTurn(battle, attacker);
  },
  breakStructure(unit, x, y) {
    const battle = view.battle;
    battle.mode = 'select';
    battle.breakTarget = null;
    const events = attackBreakable(battle.map, battle.units, unit, x, y);
    applyBreakEvents(battle, unit, events);
    if (events.length) awardXp(battle, unit, 10);
    finishUnitTurn(battle, unit);
  },
  promote(unitId) {
    const result = promoteHero(view.campaign, unitId);
    if (!result) return;
    const member = view.campaign.roster.find((u) => u.id === unitId);
    view.levelUpBanner = { text: `${member.name}: ${result.from} → ${result.to}!`, life: 3 };
    announce(`${member.name} promoted to ${result.to}!`);
    sfx.level();
  },
  promoteFirst() {
    const eligible = view.campaign.roster.find((u) => canPromote(u));
    if (eligible) hooks.promote(eligible.id);
    else announce('No hero is ready to promote yet (Lv5).');
  },
  heal(healer, ally) {
    const battle = view.battle;
    const amount = Math.min(healAmount(healer), ally.maxHp - ally.hp);
    ally.hp += amount;
    battle.stats.heals += amount;
    addFloat(battle, ally.x, ally.y, `+${amount}`, '#7ee787');
    pushLog(battle, `${healer.name} mends ${ally.name} (+${amount} HP).`);
    for (const splash of radianceSplash(battle.units, healer, ally)) {
      splash.unit.hp += splash.amount;
      battle.stats.heals += splash.amount;
      addFloat(battle, splash.unit.x, splash.unit.y, `+${splash.amount}`, '#7ee787');
      pushLog(battle, `Radiance mends ${splash.unit.name} (+${splash.amount} HP).`);
    }
    sfx.heal();
    if (healer.skillArmed) healer.skillArmed = false;
    awardXp(battle, healer, 16);
    finishUnitTurn(battle, healer);
  },
  wait(unit) {
    pushLog(view.battle, `${unit.name} waits.`);
    finishUnitTurn(view.battle, unit);
  },
  button(id) {
    const battle = view.battle;
    if (id === 'help') { view.help = !view.help; return; }
    if (id === 'save') {
      const ok = saveGame(view.campaign, battle);
      if (battle) pushLog(battle, ok ? 'Game saved.' : 'Save unavailable in this browser.');
      return;
    }
    if (id === 'campaign') {
      view.campaign = newCampaign(20261213, view.campaign.permadeath, view.campaign.difficulty);
      view.deployMapIndex = 0;
      view.replayIndex = null;
      view.screen = 'deploy';
      sfx.phase();
      return;
    }
    if (id === 'ngplus') {
      view.campaign = newGamePlus(view.campaign);
      view.deployMapIndex = 0;
      view.replayIndex = null;
      view.screen = 'deploy';
      announce(`New Game+ ${view.campaign.ngPlus}: levels, bonds and promotions carried over. Foes are stronger.`);
      sfx.phase();
      return;
    }
    if (id === 'replay-prev' || id === 'replay-next' || id === 'replay-live') {
      if (!battle || !battle.history.length) return;
      if (id === 'replay-live') view.replayIndex = null;
      else {
        const cur = view.replayIndex === null ? battle.history.length - 1 : view.replayIndex;
        view.replayIndex = Math.max(0, Math.min(battle.history.length - 1, cur + (id === 'replay-next' ? 1 : -1)));
      }
      sfx.select();
      return;
    }
    if (id === 'begin') {
      view.battle = startBattle(view.campaign, view.deployMapIndex);
      view.replayIndex = null;
      view.screen = 'battle';
      sfx.phase();
      announce(`${view.battle.map.name}. ${view.battle.map.objectiveText}`);
      return;
    }
    if (id === 'back') {
      view.screen = 'title';
      return;
    }
    if (id === 'skirmish') {
      view.battle = startBattle(view.campaign, 0, seedFromText(`skirmish-${Date.now() % 100000}`));
      view.screen = 'battle';
      sfx.phase();
      return;
    }
    if (id === 'difficulty') {
      view.campaign.difficulty = view.campaign.difficulty === 'hard' ? 'normal' : 'hard';
      announce(`Difficulty: ${view.campaign.difficulty === 'hard' ? 'Hard' : 'Normal'}.`);
      return;
    }
    if (id === 'permadeath') {
      view.campaign.permadeath = !view.campaign.permadeath;
      return;
    }
    if (id === 'continue') {
      const loaded = loadGame();
      if (loaded && loaded.battle) {
        view.campaign = loaded.campaign;
        view.battle = loaded.battle;
        view.screen = 'battle';
      }
      return;
    }
    if (id === 'next') {
      if (battle && battle.result === 'victory' && !battle.skirmish && battle.mapIndex < MAPS.length - 1) {
        view.deployMapIndex = battle.mapIndex + 1;
        view.screen = 'deploy';
        sfx.phase();
      } else {
        view.screen = 'title';
      }
      return;
    }
    if (!battle || battle.phase !== 'player' || view.animating) return;
    if (id === 'end') startEnemyPhase();
    if (id === 'undo') undoMove(battle);
    if (id === 'wait') {
      const unit = selectedUnit(battle);
      if (unit) hooks.wait(unit);
    }
    if (id === 'skill') {
      const unit = selectedUnit(battle);
      if (unit && armSkill(battle, unit)) {
        sfx.skill();
        announce(`${unit.name} arms ${classOf(unit).skill.name}.`);
      } else if (unit) {
        pushLog(battle, `${unit.name}'s skill is not ready yet.`);
      }
    }
  },
};

function startEnemyPhase() {
  const battle = view.battle;
  if (!battle || battle.result) return;
  deselect(battle);
  const slamWasTelegraphed = Boolean(battle.slam);
  endPlayerPhase(battle);
  if (slamWasTelegraphed) sfx.crit();
  if (battle.result) {
    // Phase-start upkeep (lava, the Cinder Slam) can end the battle
    // before the enemy moves.
    view.screen = 'summary';
    if (battle.result === 'victory') sfx.victory(); else sfx.defeat();
    return;
  }
  sfx.phase();
  announce(slamWasTelegraphed ? 'The Cinder Slam lands! Enemy phase.' : 'Enemy phase.');
  view.enemyQueue = battle.units.filter((u) => u.alive && u.side === 'enemy')
    .sort((a, b) => b.spd - a.spd);
  view.enemyTimer = 0.55;
}

function runEnemyStep() {
  const battle = view.battle;
  const unit = view.enemyQueue.shift();
  if (!unit) {
    endEnemyPhase(battle);
    battle.enemyActiveId = null;
    if (battle.result) {
      view.screen = 'summary';
      if (battle.result === 'victory') sfx.victory(); else sfx.defeat();
    } else {
      sfx.phase();
      // The tide rose and the slam may be telegraphing again: say so.
      const tideNote = battle.map.tideState ? ' The Ember Tide rises — pulsing tiles flood next turn.' : '';
      const slamNote = battle.slam ? ' A Cinder Slam is telegraphed — spread out!' : '';
      announce(`Turn ${battle.turn}. Your move.${tideNote}${slamNote}`);
    }
    return;
  }
  if (!unit.alive) { view.enemyTimer = 0.15; return; }
  battle.enemyActiveId = unit.id;
  battle.cursor = { x: unit.x, y: unit.y };
  if (unit.cooldown <= 0 && (baseClassOf(unit.cls) === 'armor' || unit.cls === 'boss') && unit.hp < unit.maxHp * 0.6) armSkill(battle, unit);
  const plan = planEnemyTurn(battle.map, battle.units, unit, battle.focusId, { hard: battle.campaign.difficulty === 'hard', bonds: battle.bonds });
  const act = () => {
    if (plan.type === 'attack') {
      const target = unitById(battle, plan.targetId);
      if (target && target.alive) {
        // Enemies use their skills too: dives after a long flight, drains
        // and novas on the strike, ripostes when holding ground.
        if (unit.cooldown <= 0) {
          const base = baseClassOf(unit.cls);
          if (base === 'pegasus' && unit.movedTiles >= 4) armSkill(battle, unit);
          else if (base === 'darkmage' || base === 'mage') armSkill(battle, unit);
          else if (base === 'blade') armSkill(battle, unit);
          else if (base === 'archer') armSkill(battle, unit);
        }
        const events = resolveCombat(battle.map, battle.units, battle.rng, unit, target, battle.bonds);
        applyCombatEvents(battle, unit, target, events);
        battle.focusId = target.alive ? target.id : pickFocusTarget(battle.units, null);
      }
    } else if (plan.type === 'break') {
      const events = attackBreakable(battle.map, battle.units, unit, plan.breakX, plan.breakY);
      applyBreakEvents(battle, unit, events);
    } else if (plan.type === 'heal') {
      const target = unitById(battle, plan.targetId);
      if (target && target.alive) {
        const amount = Math.min(healAmount(unit), target.maxHp - target.hp);
        target.hp += amount;
        addFloat(battle, target.x, target.y, `+${amount}`, '#7ee787');
        pushLog(battle, `${unit.name} mends ${target.name} (+${amount} HP).`);
        for (const splash of radianceSplash(battle.units, unit, target)) {
          splash.unit.hp += splash.amount;
          addFloat(battle, splash.unit.x, splash.unit.y, `+${splash.amount}`, '#7ee787');
        }
        if (unit.skillArmed) unit.skillArmed = false;
        sfx.heal();
      }
    } else if (plan.type === 'retreat') {
      pushLog(battle, `${unit.name} falls back to recover.`);
    } else if (plan.type === 'wait' && plan.ambush) {
      pushLog(battle, 'Something stirs in the dark…');
    }
    unit.acted = true;
    const result = afterAction(battle, unit);
    if (result) {
      view.enemyQueue = [];
      view.screen = 'summary';
      if (result === 'victory') sfx.victory(); else sfx.defeat();
      return;
    }
    view.enemyTimer = 0.7;
  };
  if (plan.path && plan.path.length > 1) {
    unit.movedTiles = plan.path.length - 1;
    animatePath(unit, plan.path, act);
  } else {
    view.enemyTimer = 0.25;
    act();
  }
}

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const battle = view.battle;
  if (battle) {
    for (const f of battle.floats) f.age += dt;
    battle.floats = battle.floats.filter((f) => f.age < f.life);
  }
  if (view.flash) {
    view.flash.alpha -= dt * 1.6;
    if (view.flash.alpha <= 0) view.flash = null;
  }
  if (view.levelUpBanner) {
    view.levelUpBanner.life -= dt;
    if (view.levelUpBanner.life <= 0) view.levelUpBanner = null;
  }
  if (battle && battle.phase === 'enemy' && !battle.result && !view.animating && !shot) {
    view.enemyTimer -= dt;
    if (view.enemyTimer <= 0) runEnemyStep();
  }
  draw(ctx, view, now / 1000);
  requestAnimationFrame(frame);
}

attachInput(canvas, view, hooks);
announce('Ember Banner. Start the campaign or a skirmish.');
requestAnimationFrame(frame);
