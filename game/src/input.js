// Mouse and keyboard input for Ember Banner. Clicks select units, preview
// paths, move, open the damage forecast and confirm strikes; siege walls
// and bridges open their own battering forecast; a unit standing on a
// brass ember vent works its wheel by waiting there (click the vent,
// Space, or the Wait button — state.afterAction drains or releases the
// Ember Tide); deploy cards carry gold promotion badges; the victory
// replay scrubs with , and . keys. T toggles the intent threat-zone
// (tiles next phase's arrows can reach), I toggles the enemy intent
// arrows themselves. The keyboard mirrors all of it (cursor keys, Tab
// to cycle, Enter to confirm, Esc to undo a move before acting). This
// module decides what an input means and calls hooks for anything
// animated; rules stay in rules.js.

import { pixelToTile, computeButtons, deployCardRects, promoRects } from './render.js';
import { reachableTiles, canAttackFrom, forecastBreakable, unitAt, key } from './rules.js';
import { unitById } from './state.js';
import { classOf } from './classes.js';
import { breakableAt, ventAt } from './maps.js';
import { sfx } from './audio.js';

export function selectedUnit(battle) {
  return battle.selectedId ? unitById(battle, battle.selectedId) : null;
}

export function selectUnit(battle, unit) {
  battle.selectedId = unit.id;
  battle.cursor = { x: unit.x, y: unit.y };
  battle.mode = 'move';
  battle.forecastTargetId = null;
  battle.breakTarget = null;
  sfx.select();
}

export function deselect(battle) {
  battle.selectedId = null;
  battle.mode = 'select';
  battle.forecastTargetId = null;
  battle.breakTarget = null;
}

export function cycleUnit(battle, dir = 1) {
  const ready = battle.units.filter((u) => u.alive && u.side === 'player' && !u.acted);
  if (ready.length === 0) return;
  const current = ready.findIndex((u) => u.id === battle.selectedId);
  const next = ready[(current + dir + ready.length) % ready.length] || ready[0];
  selectUnit(battle, next);
}

function targetsInRange(battle, unit, side) {
  return battle.units.filter((u) => u.alive && u.side === side && u !== unit && canAttackFrom(unit, unit.x, unit.y, u, battle.map));
}

// One click on a board tile, interpreted against the current mode.
// Returns true when the click changed something.
export function clickTile(view, hooks, tile) {
  const battle = view.battle;
  if (!battle || battle.result || battle.phase !== 'player' || view.animating) return false;
  battle.cursor = { x: tile.x, y: tile.y };
  const clicked = unitAt(battle.units, tile.x, tile.y);
  const unit = selectedUnit(battle);

  if (battle.mode === 'forecast' && unit) {
    if (battle.breakTarget && tile.x === battle.breakTarget.x && tile.y === battle.breakTarget.y) {
      hooks.breakStructure(unit, tile.x, tile.y);
      return true;
    }
    const target = unitById(battle, battle.forecastTargetId);
    if (clicked && target && clicked.id === target.id) {
      hooks.attack(unit, target);
      return true;
    }
    battle.mode = battle.undo ? 'moved' : 'move';
    battle.forecastTargetId = null;
    battle.breakTarget = null;
    return true;
  }

  if (!unit || (clicked && clicked.side === 'player' && !clicked.acted && clicked !== unit && battle.mode === 'move')) {
    if (clicked && clicked.side === 'player' && !clicked.acted) {
      selectUnit(battle, clicked);
      return true;
    }
    if (!unit) return false;
  }

  if (unit.acted) { deselect(battle); return true; }

  // Healer (or bishop): clicking a wounded ally in staff range heals.
  if (classOf(unit).weapon === 'staff' && clicked && clicked.side === 'player' && clicked !== unit && clicked.hp < clicked.maxHp
      && canAttackFrom(unit, unit.x, unit.y, clicked, battle.map)) {
    hooks.heal(unit, clicked);
    return true;
  }

  // Siege structure: clicking a wall or bridge opens the battering
  // forecast (walking into range first when needed).
  const structure = breakableAt(battle.map, tile.x, tile.y);
  if (structure && classOf(unit).weapon !== 'staff') {
    const here = forecastBreakable(battle.map, battle.units, unit, tile.x, tile.y);
    if (here && here.inRange) {
      battle.breakTarget = { x: tile.x, y: tile.y };
      battle.forecastTargetId = null;
      battle.mode = 'forecast';
      sfx.select();
      return true;
    }
    if (battle.mode === 'move') {
      const reach = reachableTiles(battle.map, battle.units, unit);
      let bestEntry = null;
      for (const entry of reach.values()) {
        const end = entry.path[entry.path.length - 1];
        const fc = forecastBreakable(battle.map, battle.units, unit, tile.x, tile.y, end.x, end.y);
        if (fc && fc.inRange && (!bestEntry || entry.cost < bestEntry.cost)) bestEntry = entry;
      }
      if (bestEntry) {
        hooks.moveUnit(unit, bestEntry.path, () => {
          battle.breakTarget = { x: tile.x, y: tile.y };
          battle.mode = 'forecast';
        });
        return true;
      }
    }
  }

  // Enemy in range from where the unit stands: open the forecast.
  if (clicked && clicked.side === 'enemy' && canAttackFrom(unit, unit.x, unit.y, clicked, battle.map)) {
    battle.forecastTargetId = clicked.id;
    battle.breakTarget = null;
    battle.mode = 'forecast';
    sfx.select();
    return true;
  }

  // Enemy reachable after a move: walk to the best tile, then forecast.
  if (clicked && clicked.side === 'enemy' && battle.mode === 'move') {
    const reach = reachableTiles(battle.map, battle.units, unit);
    let bestEntry = null;
    for (const entry of reach.values()) {
      const end = entry.path[entry.path.length - 1];
      if (canAttackFrom(unit, end.x, end.y, clicked, battle.map)) {
        if (!bestEntry || entry.cost < bestEntry.cost) bestEntry = entry;
      }
    }
    if (bestEntry) {
      hooks.moveUnit(unit, bestEntry.path, () => {
        battle.forecastTargetId = clicked.id;
        battle.mode = 'forecast';
      });
      return true;
    }
  }

  // Plain move onto a blue tile.
  if (battle.mode === 'move') {
    const reach = reachableTiles(battle.map, battle.units, unit);
    const entry = reach.get(key(tile.x, tile.y));
    if (entry && entry.path.length > 1) {
      hooks.moveUnit(unit, entry.path, () => { battle.mode = 'moved'; });
      return true;
    }
    if (clicked === unit) {
      battle.mode = 'moved';
      battle.undo = { x: unit.x, y: unit.y };
      return true;
    }
  }

  // After moving, clicking your own tile waits.
  if (battle.mode === 'moved' && clicked === unit) {
    hooks.wait(unit);
    return true;
  }

  // Standing on a brass vent: clicking the vent works its wheel now
  // (waiting there is what turns it — see state.applyVentWork).
  if (clicked === unit && ventAt(battle.map, tile.x, tile.y)) {
    hooks.wait(unit);
    return true;
  }
  return false;
}

export function undoMove(battle) {
  const unit = selectedUnit(battle);
  if (!unit || !battle.undo) return false;
  unit.x = battle.undo.x;
  unit.y = battle.undo.y;
  unit.movedTiles = 0;
  battle.cursor = { x: unit.x, y: unit.y };
  battle.undo = null;
  battle.mode = 'move';
  battle.forecastTargetId = null;
  battle.breakTarget = null;
  sfx.move();
  return true;
}

export function handleKey(view, hooks, event) {
  const battle = view.battle;
  const k = event.key;
  if (k === 'h' || k === 'H') { view.help = !view.help; return true; }
  if (k === 'm' || k === 'M') { sfx.toggleMute(); return true; }
  if (view.screen === 'title' && (k === 'd' || k === 'D')) { hooks.button('difficulty'); return true; }
  if (view.screen === 'title' && k === 'Enter') { hooks.button('campaign'); return true; }
  if (view.screen === 'summary') {
    if (k === 'Enter') { hooks.button('next'); return true; }
    if (k === ',' || k === 'ArrowLeft') { hooks.button('replay-prev'); return true; }
    if (k === '.' || k === 'ArrowRight') { hooks.button('replay-next'); return true; }
    if (k === 'l' || k === 'L') { hooks.button('replay-live'); return true; }
    return false;
  }
  if (view.screen === 'deploy') {
    if (k === 'Enter') { hooks.button('begin'); return true; }
    if (k === 'Escape') { hooks.button('back'); return true; }
    if (k === 'r' || k === 'R') { hooks.promoteFirst(); return true; }
    const idx = Number.parseInt(k, 10) - 1;
    if (idx >= 0 && idx < view.campaign.roster.length) {
      hooks.deployToggle(view.campaign.roster[idx].id);
      return true;
    }
    return false;
  }
  if (view.screen !== 'battle' || !battle) return false;
  const cursor = battle.cursor;
  const moves = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
  if (k === 'p' || k === 'P') { hooks.button('save'); return true; }
  if (k === 't' || k === 'T') { view.showThreat = !view.showThreat; return true; }
  // I toggles the enemy intent arrows (on by default): the red
  // telegraphs showing exactly what each foe plans to do next phase.
  if (k === 'i' || k === 'I') { view.showIntents = view.showIntents === false ? true : false; return true; }
  if (moves[k]) {
    const [dx, dy] = moves[k];
    cursor.x = Math.max(0, Math.min(13, cursor.x + dx));
    cursor.y = Math.max(0, Math.min(10, cursor.y + dy));
    view.hover = { ...cursor };
    return true;
  }
  if (k === 'Tab') { cycleUnit(battle, event.shiftKey ? -1 : 1); return true; }
  if (k === 'Enter') {
    if (battle.mode === 'forecast') {
      const unit = selectedUnit(battle);
      if (unit && battle.breakTarget) { hooks.breakStructure(unit, battle.breakTarget.x, battle.breakTarget.y); return true; }
      const target = unitById(battle, battle.forecastTargetId);
      if (unit && target) hooks.attack(unit, target);
      return true;
    }
    return clickTile(view, hooks, { ...cursor });
  }
  if (k === 'Escape') {
    if (view.help) { view.help = false; return true; }
    if (battle.mode === 'forecast') { battle.mode = battle.undo ? 'moved' : 'move'; battle.forecastTargetId = null; battle.breakTarget = null; return true; }
    if (undoMove(battle)) return true;
    deselect(battle);
    return true;
  }
  if (k === 'e' || k === 'E') { hooks.button('end'); return true; }
  if (k === 'q' || k === 'Q') { hooks.button('skill'); return true; }
  if (k === ' ') {
    const unit = selectedUnit(battle);
    if (unit && battle.phase === 'player') hooks.wait(unit);
    return true;
  }
  return false;
}

export function attachInput(canvas, view, hooks) {
  const toLocal = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  };
  canvas.addEventListener('mousemove', (event) => {
    const p = toLocal(event);
    view.hover = pixelToTile(p.x, p.y);
  });
  canvas.addEventListener('click', (event) => {
    const p = toLocal(event);
    for (const b of computeButtons(view)) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        hooks.button(b.id);
        return;
      }
    }
    if (view.screen === 'deploy') {
      // Promotion badges sit on top of their cards: test them first.
      for (const badge of promoRects(view)) {
        if (p.x >= badge.x && p.x <= badge.x + badge.w && p.y >= badge.y && p.y <= badge.y + badge.h) {
          hooks.promote(badge.id);
          return;
        }
      }
      for (const rect of deployCardRects(view)) {
        if (p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h) {
          hooks.deployToggle(rect.id);
          return;
        }
      }
      return;
    }
    if (view.screen !== 'battle') return;
    const tile = pixelToTile(p.x, p.y);
    if (tile) clickTile(view, hooks, tile);
  });
  window.addEventListener('keydown', (event) => {
    if (['Tab', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) event.preventDefault();
    handleKey(view, hooks, event);
  });
}

export function skillReady(unit) {
  return unit && unit.cooldown <= 0 && !unit.acted && classOf(unit).skill !== undefined;
}
