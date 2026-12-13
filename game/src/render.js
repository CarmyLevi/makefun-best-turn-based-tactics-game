// Canvas rendering for Ember Banner: the board with terrain art (castle
// walls that crack as they take damage, ballistae, rubble), range
// overlays that never hide the tiles beneath, night fog-of-war that hides
// unseen foes, procedurally drawn unit silhouettes per class with gold
// tier-2 trim, the turn-order panel, the damage forecast card (tier-2
// skills, ballista fire and wall forecasts named), battle log, and the
// title / deploy-with-promotion / help / victory-with-replay screens.
// One 1280x800 canvas, everything drawn from state each frame.

import { MAP_W, MAP_H, TERRAIN, WEATHER, MAPS, terrainChar, breakableAt } from './maps.js';
import { classOf, weaponOf, CLASSES, bondPartner, bondKey, bondRank, roleOf, canPromote, describePromotion, isTier2 } from './classes.js';
import { reachableTiles, attackTilesFrom, forecast, forecastBreakable, turnOrder, key, unitAt, dangerTilesForSide, visibleTiles } from './rules.js';
import { unitById, runSummary, deployedRoster, replayFrame, visibleEnemyIds } from './state.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;
export const BOARD = { x: 28, y: 86, tile: 54 };
export const PANEL = { x: 802, w: 450 };

const COLORS = {
  bg: '#171a21', panel: '#22262f', panelEdge: '#3a4152', ink: '#eef1f6', dim: '#9aa5b5',
  gold: '#f2c14e', player: '#3f8cff', playerDark: '#1d4e8a', enemy: '#e5534b', enemyDark: '#8c2f29',
  move: 'rgba(63,140,255,0.36)', attack: 'rgba(229,83,75,0.50)', heal: 'rgba(126,231,135,0.40)',
  cursor: '#ffd94d', good: '#7ee787', bad: '#ff7b72',
};

export function tileCenter(x, y) {
  return { x: BOARD.x + x * BOARD.tile + BOARD.tile / 2, y: BOARD.y + y * BOARD.tile + BOARD.tile / 2 };
}

export function pixelToTile(px, py) {
  const x = Math.floor((px - BOARD.x) / BOARD.tile);
  const y = Math.floor((py - BOARD.y) / BOARD.tile);
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return null;
  return { x, y };
}

export function computeButtons(view) {
  const buttons = [];
  const x = PANEL.x + 14;
  const w = (PANEL.w - 42) / 2;
  const rows = [
    [{ id: 'end', label: 'End Phase (E)' }, { id: 'skill', label: 'Use Skill (Q)' }],
    [{ id: 'undo', label: 'Undo Move (Esc)' }, { id: 'wait', label: 'Wait (Space)' }],
    [{ id: 'help', label: 'Help (H)' }, { id: 'save', label: 'Save (P)' }],
  ];
  rows.forEach((row, r) => {
    row.forEach((b, c) => buttons.push({ ...b, x: x + c * (w + 14), y: 618 + r * 50, w, h: 40 }));
  });
  if (view.screen === 'title') {
    buttons.push({ id: 'campaign', label: 'Start Campaign', x: 440, y: 458, w: 400, h: 48 });
    buttons.push({ id: 'skirmish', label: 'Seeded Skirmish', x: 440, y: 514, w: 400, h: 48 });
    buttons.push({ id: 'difficulty', label: `Difficulty: ${view.campaign.difficulty === 'hard' ? 'HARD' : 'Normal'} (D)`, x: 440, y: 570, w: 400, h: 42 });
    buttons.push({ id: 'permadeath', label: `Permadeath: ${view.campaign.permadeath ? 'ON' : 'OFF'}`, x: 440, y: 620, w: 400, h: 42 });
    buttons.push({ id: 'continue', label: 'Continue Saved Game', x: 440, y: 670, w: 400, h: 42 });
    if (view.campaign.mapsCleared >= MAPS.length || view.campaign.ngPlus > 0) {
      buttons.push({ id: 'ngplus', label: `New Game+ ${(view.campaign.ngPlus || 0) + 1} — keep levels, bonds, promotions`, x: 340, y: 722, w: 600, h: 42 });
    }
  }
  if (view.screen === 'deploy') {
    buttons.push({ id: 'begin', label: 'Begin Battle', x: 440, y: 648, w: 400, h: 52 });
    buttons.push({ id: 'back', label: 'Back to Title', x: 440, y: 708, w: 400, h: 40 });
  }
  if (view.screen === 'summary') {
    const complete = view.battle && view.battle.result === 'victory' && !view.battle.skirmish && view.battle.mapIndex >= MAPS.length - 1;
    buttons.push({ id: 'next', label: view.battle && view.battle.result === 'victory' && !view.battle.skirmish && view.battle.mapIndex < MAPS.length - 1 ? 'Next Map' : 'Back to Title', x: 505, y: 608, w: 270, h: 48 });
    if (complete) buttons.push({ id: 'ngplus', label: `New Game+ ${(view.campaign.ngPlus || 0) + 1}`, x: 505, y: 662, w: 270, h: 42 });
    // Replay scrubber: step the frozen turn frames on the victory board.
    buttons.push({ id: 'replay-prev', label: '◀ Turn', x: 70, y: 712, w: 120, h: 40 });
    buttons.push({ id: 'replay-next', label: 'Turn ▶', x: 200, y: 712, w: 120, h: 40 });
    buttons.push({ id: 'replay-live', label: 'Final Board', x: 330, y: 712, w: 140, h: 40 });
  }
  return buttons;
}

// Promotion badges on deploy cards: one gold button per eligible hero.
// Input hit-tests exactly these rectangles.
export function promoRects(view) {
  const rects = [];
  for (const card of deployCardRects(view)) {
    if (canPromote(card.unit)) rects.push({ id: card.id, unit: card.unit, x: card.x + card.w - 128, y: card.y + 112, w: 116, h: 30 });
  }
  return rects;
}

// Deploy-screen roster cards: 4 across, 2 down. Input hit-tests the same
// rectangles the renderer draws, so what you see is what you click.
export function deployCardRects(view) {
  const rects = [];
  view.campaign.roster.forEach((unit, i) => {
    rects.push({ id: unit.id, unit, x: 92 + (i % 4) * 282, y: 216 + Math.floor(i / 4) * 166, w: 262, h: 152 });
  });
  return rects;
}

// Shrink-to-fit: trim a line with an ellipsis until it fits its card.
function fitLine(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 4 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
  return `${out}…`;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function panelBox(ctx, x, y, w, h, title) {
  ctx.fillStyle = COLORS.panel;
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (title) {
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, x + 12, y + 22);
  }
}

function drawTerrainTile(ctx, ch, px, py, x, y, time) {
  const t = TERRAIN[ch] || TERRAIN['.'];
  const s = BOARD.tile;
  ctx.fillStyle = (x + y) % 2 === 0 ? t.color : t.dark;
  ctx.fillRect(px, py, s, s);
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
  const cx = px + s / 2;
  const cy = py + s / 2;
  ctx.save();
  if (ch === 'F') {
    ctx.fillStyle = '#2f5a26';
    for (const [ox, oy, sc] of [[-11, 4, 1], [9, 6, 0.85], [0, -7, 0.9]]) {
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - 13 * sc);
      ctx.lineTo(cx + ox - 8 * sc, cy + oy + 8 * sc);
      ctx.lineTo(cx + ox + 8 * sc, cy + oy + 8 * sc);
      ctx.closePath();
      ctx.fill();
    }
  } else if (ch === 'H') {
    ctx.strokeStyle = 'rgba(90,70,30,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx - 6, cy + 8, 13, Math.PI, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + 10, cy + 10, 9, Math.PI, 0); ctx.stroke();
  } else if (ch === 'M') {
    ctx.fillStyle = '#6e6656';
    ctx.beginPath(); ctx.moveTo(cx, cy - 16); ctx.lineTo(cx - 15, cy + 13); ctx.lineTo(cx + 15, cy + 13); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8e4da';
    ctx.beginPath(); ctx.moveTo(cx, cy - 16); ctx.lineTo(cx - 5, cy - 6); ctx.lineTo(cx + 5, cy - 6); ctx.closePath(); ctx.fill();
  } else if (ch === 'W') {
    ctx.strokeStyle = 'rgba(200,230,255,0.55)';
    ctx.lineWidth = 2.5;
    const wave = Math.sin(time * 2 + x + y) * 2;
    ctx.beginPath(); ctx.moveTo(px + 8, cy - 6 + wave); ctx.quadraticCurveTo(cx, cy - 12 + wave, px + s - 8, cy - 6 + wave); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px + 12, cy + 7 - wave); ctx.quadraticCurveTo(cx, cy + 1 - wave, px + s - 12, cy + 7 - wave); ctx.stroke();
  } else if (ch === 'B') {
    ctx.fillStyle = '#7d5f36';
    for (let i = 0; i < 4; i += 1) ctx.fillRect(px + 4, py + 8 + i * 11, s - 8, 6);
  } else if (ch === 'T' || ch === 'S') {
    ctx.fillStyle = ch === 'S' ? '#8a6d14' : '#6f6a61';
    ctx.fillRect(px + 9, py + 14, s - 18, s - 22);
    for (let i = 0; i < 3; i += 1) ctx.fillRect(px + 9 + i * 13, py + 7, 8, 9);
    ctx.fillStyle = ch === 'S' ? COLORS.gold : '#57534c';
    ctx.beginPath(); ctx.arc(cx, cy + 5, 5, 0, Math.PI * 2); ctx.fill();
    if (ch === 'S') {
      ctx.strokeStyle = COLORS.gold;
      ctx.lineWidth = 2;
      const pulse = 3 + Math.sin(time * 3) * 1.5;
      ctx.strokeRect(px + 3 + pulse / 2, py + 3 + pulse / 2, s - 6 - pulse, s - 6 - pulse);
    }
  } else if (ch === 'R') {
    ctx.fillStyle = 'rgba(120,95,55,0.5)';
    ctx.beginPath(); ctx.arc(cx - 8, cy + 4, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 9, cy - 5, 2, 0, Math.PI * 2); ctx.fill();
  } else if (ch === 'G') {
    // Escape gate: a stone arch with a glowing doorway and a pulsing EXIT.
    ctx.fillStyle = '#5d6b76';
    ctx.fillRect(px + 7, py + 10, 7, s - 16);
    ctx.fillRect(px + s - 14, py + 10, 7, s - 16);
    ctx.fillRect(px + 7, py + 6, s - 14, 8);
    ctx.fillStyle = '#aef3e2';
    ctx.fillRect(px + 16, py + 16, s - 32, s - 22);
    ctx.fillStyle = '#0e4d42';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', cx, cy + 4);
    ctx.textAlign = 'left';
    ctx.strokeStyle = '#7ee7d2';
    ctx.lineWidth = 2;
    const pulse = 3 + Math.sin(time * 3) * 1.5;
    ctx.strokeRect(px + 3 + pulse / 2, py + 3 + pulse / 2, s - 6 - pulse, s - 6 - pulse);
  } else if (ch === 'L') {
    // Lava: bubbling crust that scorches anyone who ends a phase on it.
    ctx.fillStyle = '#e86a17';
    for (const [ox, oy, r] of [[-11, 6, 5], [8, -6, 6], [2, 12, 4]]) {
      const grow = r + Math.sin(time * 2.4 + x * 2 + y + ox) * 1.4;
      ctx.beginPath(); ctx.arc(cx + ox, cy + oy, grow, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(cx + 8, cy - 6, 2.4, 0, Math.PI * 2); ctx.fill();
  } else if (ch === 'X') {
    // Castle wall: stone courses with battlements. Cracks and an HP bar
    // are drawn by drawBreakables as siege damage mounts.
    ctx.fillStyle = '#7d828c';
    ctx.fillRect(px + 3, py + 12, s - 6, s - 15);
    ctx.strokeStyle = 'rgba(20,22,28,0.55)';
    ctx.lineWidth = 1.6;
    for (const yy of [py + 24, py + 36]) { ctx.beginPath(); ctx.moveTo(px + 3, yy); ctx.lineTo(px + s - 3, yy); ctx.stroke(); }
    ctx.fillStyle = '#8f949e';
    for (let i = 0; i < 3; i += 1) ctx.fillRect(px + 5 + i * 16, py + 4, 10, 10);
    ctx.fillStyle = '#575c66';
    ctx.fillRect(px + 20, py + 27, 12, 16);
  } else if (ch === 'r') {
    // Rubble: the broken wall, passable at cost 2 with light cover.
    ctx.fillStyle = '#6f675a';
    for (const [ox, oy, w2, h2] of [[-14, 8, 13, 8], [0, 2, 15, 10], [10, 10, 11, 7], [-6, -8, 10, 7]]) {
      ctx.fillRect(cx + ox, cy + oy, w2, h2);
    }
    ctx.fillStyle = '#9a9182';
    ctx.fillRect(cx - 2, cy + 3, 6, 4);
  } else if (ch === 'A') {
    // Ballista: a timber frame, twin arms and a loaded bolt. Crew it to
    // fire 3-5 tiles for +5 damage (forecast shows the -5 hit too).
    ctx.strokeStyle = '#5d4326';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx - 16, cy + 14); ctx.lineTo(cx + 16, cy + 14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy + 14); ctx.lineTo(cx, cy - 8); ctx.stroke();
    ctx.strokeStyle = '#7a5a36';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(cx - 18, cy - 14); ctx.quadraticCurveTo(cx, cy - 4, cx + 18, cy - 14); ctx.stroke();
    ctx.strokeStyle = '#e9eef5';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx, cy + 6); ctx.lineTo(cx, cy - 20); ctx.stroke();
    ctx.fillStyle = '#e9eef5';
    ctx.beginPath(); ctx.moveTo(cx, cy - 25); ctx.lineTo(cx - 4, cy - 16); ctx.lineTo(cx + 4, cy - 16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BALLISTA', cx, py + s - 4);
    ctx.textAlign = 'left';
  }
  ctx.restore();
}

// Siege damage made visible: cracks spread and an HP bar shrinks as a
// wall or bridge is battered, so the next blow's forecast is no surprise.
function drawBreakables(ctx, battle) {
  for (const b of battle.map.breakables || []) {
    if (b.destroyed) continue;
    const px = BOARD.x + b.x * BOARD.tile;
    const py = BOARD.y + b.y * BOARD.tile;
    const s = BOARD.tile;
    const frac = b.hp / b.maxHp;
    ctx.save();
    ctx.strokeStyle = 'rgba(12,12,16,0.8)';
    ctx.lineWidth = 2;
    if (frac < 0.75) { ctx.beginPath(); ctx.moveTo(px + 12, py + 8); ctx.lineTo(px + 22, py + 24); ctx.lineTo(px + 16, py + 38); ctx.stroke(); }
    if (frac < 0.45) { ctx.beginPath(); ctx.moveTo(px + s - 10, py + 12); ctx.lineTo(px + s - 22, py + 28); ctx.lineTo(px + s - 14, py + 44); ctx.stroke(); }
    if (frac < 0.25) { ctx.beginPath(); ctx.moveTo(px + 8, py + 30); ctx.lineTo(px + s - 8, py + 34); ctx.stroke(); }
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(px + 5, py + 2, s - 10, 9);
    ctx.fillStyle = frac > 0.5 ? COLORS.good : frac > 0.25 ? COLORS.gold : COLORS.bad;
    ctx.fillRect(px + 6, py + 3.5, (s - 12) * frac, 6);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${b.hp}`, px + s / 2, py + 11);
    ctx.textAlign = 'left';
    ctx.restore();
  }
}

// One silhouette per class, drawn with paths and bold outlines so units
// stay readable when the frame is shrunk: sword, lance, bow, staff and
// orb, healing cross, horse, tower shield, winged pegasus, hooded dark
// mage, crowned warlord (wreathed in flame once enraged).
function drawUnitFigure(ctx, unit, cx, cy, time) {
  const side = unit.side === 'player';
  const body = side ? COLORS.player : COLORS.enemy;
  const dark = side ? COLORS.playerDark : COLORS.enemyDark;
  // Tier-2 classes keep their base silhouette (gold trim marks the rank).
  const figCls = { swordmaster: 'blade', sentinel: 'spear', sniper: 'archer', sage: 'mage', bishop: 'healer', paladin: 'cavalry', general: 'armor', falcon: 'pegasus', sorcerer: 'darkmage' }[unit.cls] || unit.cls;
  const bob = unit.acted ? 0 : Math.sin(time * 3 + unit.x * 1.7 + unit.y) * 1.4;
  cy += bob;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 19, 17, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  if (isTier2(unit)) {
    // Tier-2 trim: a gold ring and plume so promoted heroes read at a
    // glance, even shrunk into a cover thumbnail.
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy + 19, 19, 6.5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = COLORS.gold;
    ctx.beginPath(); ctx.moveTo(cx - 3, cy - 18); ctx.quadraticCurveTo(cx - 12, cy - 26, cx - 16, cy - 20); ctx.quadraticCurveTo(cx - 8, cy - 16, cx - 3, cy - 14); ctx.closePath(); ctx.fill();
  }
  if (unit.cls === 'boss' && unit.phase2) {
    // Enraged aura: flickering flame tongues behind the warlord.
    ctx.fillStyle = 'rgba(255,125,40,0.55)';
    for (let i = 0; i < 5; i += 1) {
      const fx = cx - 16 + i * 8;
      const fh = 16 + Math.sin(time * 7 + i * 1.9) * 5;
      ctx.beginPath();
      ctx.moveTo(fx - 5, cy + 14); ctx.lineTo(fx, cy + 14 - fh); ctx.lineTo(fx + 5, cy + 14);
      ctx.closePath(); ctx.fill();
    }
  }
  if (figCls === 'cavalry' || figCls === 'pegasus') {
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.ellipse(cx, cy + 9, 19, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 16, cy + 1, 6.5, 5.5, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(cx - 15, cy + 13, 4.5, 9); ctx.fillRect(cx + 10, cy + 13, 4.5, 9);
  }
  if (figCls === 'pegasus') {
    // Wings: two swept arcs that beat slowly, white with a dark edge.
    const flap = Math.sin(time * 3.2 + unit.x) * 3;
    ctx.fillStyle = '#eef3f8';
    ctx.strokeStyle = dark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy - 4);
    ctx.quadraticCurveTo(cx - 24, cy - 16 - flap, cx - 26, cy - 2 - flap);
    ctx.quadraticCurveTo(cx - 16, cy - 2, cx - 6, cy + 4);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 4, cy - 4);
    ctx.quadraticCurveTo(cx + 22, cy - 18 - flap, cx + 25, cy - 4 - flap);
    ctx.quadraticCurveTo(cx + 15, cy - 3, cx + 6, cy + 4);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (figCls === 'armor' || figCls === 'boss') {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(cx - 15, cy - 9); ctx.lineTo(cx + 15, cy - 9); ctx.lineTo(cx + 15, cy + 9);
    ctx.quadraticCurveTo(cx + 15, cy + 19, cx, cy + 21);
    ctx.quadraticCurveTo(cx - 15, cy + 19, cx - 15, cy + 9);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(cx, cy + 5, 4.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = body;
  ctx.strokeStyle = 'rgba(8,10,14,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy - 2, 13.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f2d5b8';
  ctx.beginPath(); ctx.arc(cx, cy - 9, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = figCls === 'darkmage' ? '#3a2b52' : dark;
  ctx.beginPath(); ctx.arc(cx, cy - 12, 7, Math.PI, 0); ctx.fill();
  if (figCls === 'darkmage') {
    // Hood peak and a violet hex orb.
    ctx.beginPath(); ctx.moveTo(cx - 7, cy - 12); ctx.lineTo(cx, cy - 21); ctx.lineTo(cx + 7, cy - 12); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = '#e9eef5';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  if (figCls === 'blade') {
    ctx.beginPath(); ctx.moveTo(cx + 10, cy + 4); ctx.lineTo(cx + 22, cy - 13); ctx.stroke();
    ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx + 7, cy + 7); ctx.lineTo(cx + 14, cy); ctx.stroke();
  } else if (figCls === 'spear' || figCls === 'cavalry' || figCls === 'pegasus') {
    ctx.beginPath(); ctx.moveTo(cx + 9, cy + 12); ctx.lineTo(cx + 20, cy - 19); ctx.stroke();
    ctx.fillStyle = '#e9eef5';
    ctx.beginPath(); ctx.moveTo(cx + 20, cy - 24); ctx.lineTo(cx + 15, cy - 14); ctx.lineTo(cx + 24, cy - 15); ctx.closePath(); ctx.fill();
  } else if (figCls === 'archer') {
    ctx.strokeStyle = '#a9743f'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(cx + 14, cy - 2, 13, -1.2, 1.2); ctx.stroke();
    ctx.strokeStyle = '#e9eef5'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(cx + 14 + Math.cos(-1.2) * 13, cy - 2 + Math.sin(-1.2) * 13);
    ctx.lineTo(cx + 14 + Math.cos(1.2) * 13, cy - 2 + Math.sin(1.2) * 13); ctx.stroke();
  } else if (figCls === 'mage') {
    ctx.strokeStyle = '#7a5a36';
    ctx.beginPath(); ctx.moveTo(cx + 13, cy + 12); ctx.lineTo(cx + 16, cy - 14); ctx.stroke();
    ctx.fillStyle = '#ff9d45';
    ctx.beginPath(); ctx.arc(cx + 16, cy - 18, 5.5 + Math.sin(time * 4) * 0.7, 0, Math.PI * 2); ctx.fill();
  } else if (figCls === 'darkmage') {
    ctx.strokeStyle = '#4a3566';
    ctx.beginPath(); ctx.moveTo(cx + 13, cy + 12); ctx.lineTo(cx + 16, cy - 13); ctx.stroke();
    ctx.fillStyle = '#b07dff';
    ctx.beginPath(); ctx.arc(cx + 16, cy - 17, 5.5 + Math.sin(time * 4.6) * 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e6d5ff';
    ctx.beginPath(); ctx.arc(cx + 16, cy - 17, 2, 0, Math.PI * 2); ctx.fill();
  } else if (figCls === 'healer') {
    ctx.strokeStyle = '#7a5a36';
    ctx.beginPath(); ctx.moveTo(cx + 13, cy + 12); ctx.lineTo(cx + 15, cy - 12); ctx.stroke();
    ctx.strokeStyle = COLORS.good; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(cx + 15, cy - 20); ctx.lineTo(cx + 15, cy - 11); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 10.5, cy - 15.5); ctx.lineTo(cx + 19.5, cy - 15.5); ctx.stroke();
  } else if (figCls === 'armor') {
    ctx.strokeStyle = '#c9ced6';
    ctx.beginPath(); ctx.moveTo(cx + 14, cy + 3); ctx.lineTo(cx + 21, cy - 12); ctx.stroke();
    ctx.fillStyle = '#c9ced6';
    ctx.beginPath(); ctx.arc(cx + 21, cy - 13, 6, -0.6, 1.6); ctx.fill();
  } else if (unit.cls === 'boss') {
    ctx.fillStyle = COLORS.gold;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 15); ctx.lineTo(cx - 8, cy - 21); ctx.lineTo(cx - 3.5, cy - 16);
    ctx.lineTo(cx, cy - 22); ctx.lineTo(cx + 3.5, cy - 16); ctx.lineTo(cx + 8, cy - 21); ctx.lineTo(cx + 8, cy - 15);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#c9ced6';
    ctx.beginPath(); ctx.moveTo(cx + 14, cy + 5); ctx.lineTo(cx + 22, cy - 14); ctx.stroke();
  }
  ctx.restore();
}

function drawUnit(ctx, unit, time, isSelected, battle = null) {
  const { x: cx, y: cy } = tileCenter(unit.x, unit.y);
  const s = BOARD.tile;
  if (isSelected) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(cx - s / 2 + 2, cy - s / 2 + 2, s - 4, s - 4);
  }
  ctx.save();
  if (unit.acted) ctx.globalAlpha = 0.55;
  drawUnitFigure(ctx, unit, cx, cy, time);
  ctx.restore();
  const barW = 46;
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(cx - barW / 2 - 1.5, cy + 21, barW + 3, 10);
  ctx.fillStyle = frac > 0.5 ? COLORS.good : frac > 0.25 ? COLORS.gold : COLORS.bad;
  ctx.fillRect(cx - barW / 2, cy + 22.5, barW * frac, 7);
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.strokeText(`${unit.hp}`, cx, cy + 31);
  ctx.fillStyle = '#fff';
  ctx.fillText(`${unit.hp}`, cx, cy + 31);
  ctx.fillStyle = unit.side === 'player' ? COLORS.playerDark : COLORS.enemyDark;
  ctx.beginPath(); ctx.arc(cx - 21, cy - 21, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText(classOf(unit).glyph, cx - 21, cy - 17);
  if (unit.level > 1) {
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.strokeText(`Lv${unit.level}`, cx + 19, cy - 18);
    ctx.fillText(`Lv${unit.level}`, cx + 19, cy - 18);
  }
  if (unit.skillArmed) {
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('★', cx + 21, cy + 5);
  }
  // Bond marker: a gold heart when this unit's bonded partner stands
  // within support range, so the bonus is visible before you commit.
  if (battle && unit.side === 'player') {
    const partnerName = bondPartner(unit.name);
    const partner = partnerName && battle.units.find((u) => u.alive && u.name === partnerName && u.side === 'player');
    if (partner && Math.abs(partner.x - unit.x) + Math.abs(partner.y - unit.y) <= 2) {
      ctx.fillStyle = COLORS.gold;
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText('♥', cx - 21, cy + 6);
    }
  }
  if (unit.cls === 'boss' && unit.phase2) {
    ctx.fillStyle = '#ff9d45';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.strokeText('ENRAGED', cx, cy - 30);
    ctx.fillText('ENRAGED', cx, cy - 30);
  }
}

// Weather over the board: rain streaks, drifting fog bands, storm gloom
// with sheet lightning — plus a chip naming the exact forecast effect, so
// the sky is a rule, not just decoration.
function drawWeather(ctx, battle, time) {
  const weather = battle.map.weather || 'clear';
  const bx = BOARD.x;
  const by = BOARD.y;
  const bw = MAP_W * BOARD.tile;
  const bh = MAP_H * BOARD.tile;
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx, by, bw, bh);
  ctx.clip();
  if (weather === 'rain' || weather === 'storm') {
    ctx.strokeStyle = weather === 'storm' ? 'rgba(190,220,255,0.5)' : 'rgba(170,205,240,0.45)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 70; i += 1) {
      const speed = weather === 'storm' ? 260 : 180;
      const x = bx + ((i * 97 + time * speed * 0.35) % (bw + 40)) - 20;
      const y = by + ((i * 61 + time * speed) % (bh + 30)) - 15;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4, y + 13);
      ctx.stroke();
    }
  }
  if (weather === 'fog') {
    ctx.fillStyle = 'rgba(225,232,240,0.20)';
    for (let i = 0; i < 4; i += 1) {
      const y = by + ((i * 150 + time * 12) % (bh + 80)) - 40;
      ctx.fillRect(bx, y, bw, 46);
    }
  }
  if (weather === 'storm') {
    ctx.fillStyle = 'rgba(10,14,26,0.16)';
    ctx.fillRect(bx, by, bw, bh);
    const flash = Math.max(0, Math.sin(time * 0.7) - 0.965) * 9;
    if (flash > 0) {
      ctx.fillStyle = `rgba(230,240,255,${Math.min(0.35, flash)})`;
      ctx.fillRect(bx, by, bw, bh);
    }
  }
  if (weather === 'night') {
    ctx.fillStyle = 'rgba(8,10,30,0.22)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(240,246,255,0.85)';
    for (let i = 0; i < 40; i += 1) {
      const sx = bx + ((i * 173) % bw);
      const sy = by + ((i * 97) % bh);
      const tw = 0.5 + Math.abs(Math.sin(time * 1.5 + i)) * 0.5;
      ctx.globalAlpha = tw;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#f4ecd8';
    ctx.beginPath(); ctx.arc(bx + bw - 46, by + 38, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(8,10,30,0.22)';
    ctx.beginPath(); ctx.arc(bx + bw - 39, by + 33, 13, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // Weather chip, top-left of the board.
  const w = WEATHER[weather] || WEATHER.clear;
  ctx.textAlign = 'left';
  ctx.font = 'bold 13px system-ui, sans-serif';
  const label = `☁ ${w.label}`;
  const tw = ctx.measureText(label).width + 22;
  ctx.fillStyle = 'rgba(14,17,24,0.82)';
  rr(ctx, bx + 8, by + 8, tw, 26, 7);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#cfe4ff';
  ctx.fillText(label, bx + 19, by + 26);
  // Range legend, bottom-left of the board.
  ctx.fillStyle = 'rgba(14,17,24,0.82)';
  rr(ctx, bx + 8, by + bh - 34, 252, 26, 7);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.stroke();
  ctx.fillStyle = COLORS.move;
  ctx.fillRect(bx + 18, by + bh - 27, 13, 13);
  ctx.fillStyle = COLORS.ink;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('move', bx + 36, by + bh - 16);
  ctx.fillStyle = COLORS.attack;
  ctx.fillRect(bx + 92, by + bh - 27, 13, 13);
  ctx.fillStyle = COLORS.ink;
  ctx.fillText('attack', bx + 110, by + bh - 16);
  ctx.fillStyle = COLORS.gold;
  ctx.fillText('♥ bond', bx + 168, by + bh - 16);
}

function drawBoard(ctx, view, time) {
  const battle = view.battle;
  // Replay scrubber: on the victory screen a frozen turn frame can
  // replace the live board (terrain as it then was, walls included).
  const replay = view.screen === 'summary' && view.replayIndex !== null && view.replayIndex !== undefined
    ? replayFrame(battle, view.replayIndex) : null;
  const rows = replay ? replay.frame.rows : battle.map.rows;
  ctx.fillStyle = '#0e1015';
  rr(ctx, BOARD.x - 8, BOARD.y - 8, MAP_W * BOARD.tile + 16, MAP_H * BOARD.tile + 16, 10);
  ctx.fill();
  for (let y = 0; y < MAP_H; y += 1) {
    for (let x = 0; x < MAP_W; x += 1) {
      drawTerrainTile(ctx, rows[y][x], BOARD.x + x * BOARD.tile, BOARD.y + y * BOARD.tile, x, y, time);
    }
  }
  if (!replay) drawBreakables(ctx, battle);
  if (replay) {
    ctx.fillStyle = 'rgba(14,17,24,0.88)';
    rr(ctx, BOARD.x + MAP_W * BOARD.tile - 368, BOARD.y + 8, 360, 30, 7);
    ctx.fill();
    ctx.strokeStyle = COLORS.gold;
    ctx.stroke();
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`REPLAY ${replay.index + 1}/${replay.total} · ${replay.frame.label}`, BOARD.x + MAP_W * BOARD.tile - 358, BOARD.y + 28);
  }
  if (view.showThreat) {
    ctx.fillStyle = 'rgba(200,80,220,0.30)';
    for (const k of dangerTilesForSide(battle.map, battle.units, 'enemy')) {
      const [tx, ty] = k.split(',').map(Number);
      ctx.fillRect(BOARD.x + tx * BOARD.tile + 2, BOARD.y + ty * BOARD.tile + 2, BOARD.tile - 4, BOARD.tile - 4);
    }
    ctx.fillStyle = '#e9b8ff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ENEMY THREAT (T)', BOARD.x + 8, BOARD.y - 14);
  }
  const selected = battle.selectedId ? unitById(battle, battle.selectedId) : null;
  if (selected && selected.alive && battle.phase === 'player' && !selected.acted) {
    const reach = reachableTiles(battle.map, battle.units, selected);
    ctx.fillStyle = COLORS.move;
    for (const entry of reach.values()) {
      const end = entry.path[entry.path.length - 1];
      ctx.fillRect(BOARD.x + end.x * BOARD.tile + 2, BOARD.y + end.y * BOARD.tile + 2, BOARD.tile - 4, BOARD.tile - 4);
    }
    ctx.strokeStyle = 'rgba(120,180,255,0.9)';
    ctx.lineWidth = 1.5;
    for (const entry of reach.values()) {
      const end = entry.path[entry.path.length - 1];
      ctx.strokeRect(BOARD.x + end.x * BOARD.tile + 2, BOARD.y + end.y * BOARD.tile + 2, BOARD.tile - 4, BOARD.tile - 4);
    }
    const attackSet = new Set();
    const origin = battle.mode === 'moved' ? { x: selected.x, y: selected.y } : null;
    const origins = origin ? [origin] : [...reach.values()].map((e) => e.path[e.path.length - 1]);
    for (const o of origins) {
      for (const t of attackTilesFrom(selected, o.x, o.y, battle.map)) attackSet.add(key(t.x, t.y));
    }
    ctx.fillStyle = classOf(selected).weapon === 'staff' ? COLORS.heal : COLORS.attack;
    ctx.strokeStyle = classOf(selected).weapon === 'staff' ? 'rgba(126,231,135,0.95)' : 'rgba(255,120,110,0.95)';
    ctx.lineWidth = 1.5;
    for (const k of attackSet) {
      const [tx, ty] = k.split(',').map(Number);
      if (reach.has(k) && battle.mode !== 'moved') continue;
      ctx.fillRect(BOARD.x + tx * BOARD.tile + 2, BOARD.y + ty * BOARD.tile + 2, BOARD.tile - 4, BOARD.tile - 4);
      ctx.strokeRect(BOARD.x + tx * BOARD.tile + 2, BOARD.y + ty * BOARD.tile + 2, BOARD.tile - 4, BOARD.tile - 4);
    }
    // Path preview to the hovered / cursor tile.
    const target = view.hover && reach.has(key(view.hover.x, view.hover.y)) ? view.hover : battle.cursor;
    const entry = reach.get(key(target.x, target.y));
    if (entry && entry.path.length > 1 && battle.mode === 'move') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      entry.path.forEach((p, i) => {
        const c = tileCenter(p.x, p.y);
        if (i === 0) ctx.moveTo(c.x, c.y); else ctx.lineTo(c.x, c.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  const displayUnits = replay ? replay.frame.units : battle.units;
  const seenEnemies = battle.map.fogOfWar && !replay ? visibleEnemyIds(battle) : null;
  for (const unit of displayUnits) {
    if (!unit.alive) continue;
    // Night fog-of-war: unseen foes are simply not drawn — what you
    // cannot see, you cannot target (the forecast agrees).
    if (seenEnemies && unit.side === 'enemy' && !seenEnemies.has(unit.id)) continue;
    drawUnit(ctx, unit, time, selected && unit.id === selected.id && !replay, battle);
  }
  if (battle.map.fogOfWar && !replay) {
    // Darkness beyond sight: dim every unseen tile, keep seen ground lit.
    const vis = visibleTiles(battle.map, battle.units, 'player');
    ctx.save();
    ctx.fillStyle = 'rgba(6,8,20,0.62)';
    for (let y = 0; y < MAP_H; y += 1) {
      for (let x = 0; x < MAP_W; x += 1) {
        if (!vis.has(key(x, y))) ctx.fillRect(BOARD.x + x * BOARD.tile, BOARD.y + y * BOARD.tile, BOARD.tile, BOARD.tile);
      }
    }
    ctx.restore();
    ctx.fillStyle = '#cfe4ff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('NIGHT FOG — sight 3 (tier-2: 4)', BOARD.x + 8, BOARD.y - 14);
  }
  drawWeather(ctx, battle, time);
  const cursor = battle.cursor;
  ctx.strokeStyle = COLORS.cursor;
  ctx.lineWidth = 3;
  ctx.strokeRect(BOARD.x + cursor.x * BOARD.tile + 1.5, BOARD.y + cursor.y * BOARD.tile + 1.5, BOARD.tile - 3, BOARD.tile - 3);
  for (const f of battle.floats) {
    const c = tileCenter(f.x, f.y);
    const rise = f.age * 26;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - f.age / f.life);
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(f.text, c.x, c.y - 18 - rise);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, c.x, c.y - 18 - rise);
    ctx.restore();
  }
  if (view.flash) {
    const c = tileCenter(view.flash.x, view.flash.y);
    ctx.save();
    ctx.globalAlpha = view.flash.alpha;
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(c.x, c.y, 24, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function hpBar(ctx, x, y, w, unit) {
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(x, y, w, 6);
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? COLORS.good : frac > 0.25 ? COLORS.gold : COLORS.bad;
  ctx.fillRect(x, y, w * frac, 6);
}

function drawTurnOrder(ctx, battle) {
  const x = PANEL.x;
  const w = WEATHER[battle.map.weather] || WEATHER.clear;
  panelBox(ctx, x, 86, PANEL.w, 208, `TURN ORDER · by speed · ${w.name}${battle.campaign.difficulty === 'hard' ? ' · HARD' : ''}`);
  const order = turnOrder(battle.units);
  const seen = battle.map.fogOfWar ? visibleEnemyIds(battle) : null;
  ctx.font = '12px system-ui, sans-serif';
  order.slice(0, 13).forEach((unit, i) => {
    const hidden = seen && unit.side === 'enemy' && !seen.has(unit.id);
    const y = 122 + i * 14;
    if (unit.cls === 'boss' && unit.phase2) {
      ctx.fillStyle = '#ff9d45';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('ENRAGED', x + 196, y);
      ctx.font = '12px system-ui, sans-serif';
    }
    const active = battle.selectedId === unit.id || (battle.phase === 'enemy' && battle.enemyActiveId === unit.id);
    if (active) {
      ctx.fillStyle = 'rgba(242,193,78,0.18)';
      ctx.fillRect(x + 8, y - 12, PANEL.w - 16, 17);
    }
    ctx.fillStyle = unit.side === 'player' ? COLORS.player : COLORS.enemy;
    ctx.beginPath(); ctx.arc(x + 20, y - 4, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = unit.acted ? COLORS.dim : COLORS.ink;
    ctx.textAlign = 'left';
    ctx.fillText(hidden ? '??? · hidden in the dark' : `${unit.name} · ${classOf(unit).name} Lv${unit.level}`, x + 32, y);
    ctx.fillStyle = COLORS.dim;
    ctx.fillText(hidden ? 'SPD ?' : `SPD ${unit.spd}`, x + 252, y);
    if (!hidden) hpBar(ctx, x + 308, y - 9, 76, unit);
    ctx.fillStyle = unit.acted ? COLORS.dim : COLORS.ink;
    ctx.textAlign = 'right';
    ctx.fillText(hidden ? '?' : unit.acted ? 'done' : `${unit.hp}/${unit.maxHp}`, x + PANEL.w - 12, y);
    ctx.textAlign = 'left';
  });
}

function drawUnitCard(ctx, battle) {
  const x = PANEL.x;
  panelBox(ctx, x, 304, PANEL.w, 150, 'UNIT');
  const cursorUnit = unitAt(battle.units, battle.cursor.x, battle.cursor.y);
  const unit = (battle.selectedId && unitById(battle, battle.selectedId)) || cursorUnit;
  ctx.font = '14px system-ui, sans-serif';
  if (!unit) {
    const t = TERRAIN[terrainChar(battle.map, battle.cursor.x, battle.cursor.y)];
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(`${t.name} — DEF +${t.def}, avoid +${t.avo}${t.heal ? `, heals ${t.heal}` : ''}, move cost ${t.cost >= 90 ? 'impassable' : t.cost}`, x + 12, 340);
    ctx.fillStyle = COLORS.dim;
    ctx.fillText('Select a blue unit to move. Tab cycles units.', x + 12, 366);
    ctx.fillText('Blue = move range · Red = attack range.', x + 12, 388);
    return;
  }
  const cls = classOf(unit);
  const weapon = weaponOf(unit);
  ctx.fillStyle = unit.side === 'player' ? COLORS.player : COLORS.enemy;
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText(`${unit.name} · ${cls.name} Lv${unit.level}`, x + 12, 346);
  hpBar(ctx, x + 12, 354, 200, unit);
  ctx.fillStyle = COLORS.ink;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(`HP ${unit.hp}/${unit.maxHp}   XP ${unit.xp}/100`, x + 224, 364);
  const stats = [['ATK', unit.atk], ['DEF', unit.def + (unit.bulwark || 0)], ['RES', unit.res], ['SPD', unit.spd], ['SKL', unit.skl], ['MOV', cls.move]];
  stats.forEach(([label, value], i) => {
    const sx = x + 12 + (i % 3) * 146;
    const sy = 386 + Math.floor(i / 3) * 20;
    ctx.fillStyle = COLORS.dim;
    ctx.fillText(label, sx, sy);
    ctx.fillStyle = COLORS.ink;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(`${value}`, sx + 42, sy);
    ctx.font = '13px system-ui, sans-serif';
  });
  ctx.fillStyle = COLORS.ink;
  const range = cls.minRange === cls.maxRange ? `${cls.maxRange}` : `${cls.minRange}-${cls.maxRange}`;
  ctx.fillText(`${weapon.name} · range ${range} · might ${weapon.might}`, x + 12, 424);
  ctx.fillStyle = unit.cooldown > 0 ? COLORS.dim : COLORS.gold;
  ctx.fillText(`Skill: ${cls.skill.name}${unit.skillArmed ? ' (armed ★)' : ''}${unit.cooldown > 0 ? ` — ready in ${unit.cooldown}` : ' — ready (Q)'}`, x + 12, 440);
  const partnerName = bondPartner(unit.name);
  ctx.textAlign = 'right';
  if (partnerName && unit.side === 'player') {
    const points = (battle.bonds || {})[bondKey(unit.name, partnerName)] || 0;
    const rank = bondRank(points);
    const partner = battle.units.find((u) => u.alive && u.name === partnerName && u.side === 'player');
    const near = partner && Math.abs(partner.x - unit.x) + Math.abs(partner.y - unit.y) <= 2;
    ctx.fillStyle = near ? COLORS.gold : COLORS.dim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`Bond: ${partnerName}${rank ? ` ${rank}` : ''} · ${points} pts${near ? ' · IN RANGE ♥' : ''}`, x + PANEL.w - 12, 424);
  } else if (unit.cls === 'boss' && unit.phase2) {
    ctx.fillStyle = '#ff9d45';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('ENRAGED: +3 ATK · +2 SPD · +10 crit', x + PANEL.w - 12, 424);
  }
  if (unit.side === 'player') {
    ctx.fillStyle = canPromote(unit) || unit.promotionReady ? COLORS.gold : COLORS.dim;
    ctx.font = canPromote(unit) ? 'bold 12px system-ui, sans-serif' : '12px system-ui, sans-serif';
    ctx.fillText(fitLine(ctx, describePromotion(unit), 210), x + PANEL.w - 12, 440);
  }
  ctx.textAlign = 'left';
}

function drawForecast(ctx, battle) {
  const x = PANEL.x;
  panelBox(ctx, x, 460, PANEL.w, 154, 'DAMAGE FORECAST');
  ctx.font = '14px system-ui, sans-serif';
  const attacker = battle.selectedId ? unitById(battle, battle.selectedId) : null;
  const target = battle.forecastTargetId ? unitById(battle, battle.forecastTargetId) : null;
  // Siege forecast: battering a wall or bridge previews its own card.
  if (attacker && battle.breakTarget) {
    const bf = forecastBreakable(battle.map, battle.units, attacker, battle.breakTarget.x, battle.breakTarget.y);
    if (bf) {
      ctx.fillStyle = COLORS.gold;
      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.fillText(`${attacker.name} ▸ ${bf.name}`, x + 12, 504);
      ctx.fillStyle = COLORS.ink;
      ctx.font = 'bold 21px system-ui, sans-serif';
      ctx.fillText(`${bf.dmg} dmg`, x + 230, 504);
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText(`Stone HP ${bf.hp}/${bf.maxHp}${bf.lethal ? ' — THIS BLOW BREAKS IT!' : ''}${bf.note ? ` · ${bf.note}` : ''}${bf.ballista ? ' · ballista fire' : ''}`, x + 12, 532);
      ctx.fillStyle = COLORS.dim;
      ctx.fillText(bf.name === 'Bridge' ? 'A fallen bridge becomes river: no one crosses.' : 'A fallen wall becomes rubble: anyone may pass.', x + 12, 554);
      ctx.fillStyle = COLORS.gold;
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText('Click the structure / Enter to batter · Esc to step back', x + 12, 590);
      return;
    }
  }
  if (!attacker || !target || !target.alive) {
    ctx.fillStyle = COLORS.dim;
    ctx.fillText('Move beside a foe, then click it (or press', x + 12, 498);
    ctx.fillText('Enter) to preview damage before striking.', x + 12, 518);
    ctx.fillText('Triangle: sword ▸ axe ▸ lance ▸ sword.', x + 12, 539);
    ctx.fillText('Forest +20 avoid · Fort heals 4 · Lava burns 3.', x + 12, 557);
    ctx.fillText('Click a cracked wall to batter it; crew a ballista for range 3-5.', x + 12, 575);
    const foesLeft = battle.units.filter((u) => u.alive && u.side === 'enemy').length;
    const escapeNote = battle.map.objective === 'escape' ? ` · escaped ${battle.escapedCount}/${battle.map.escapeNeeded || 3}` : '';
    const reinfNote = battle.reinforcementsPending && battle.reinforcementsPending.length ? ` · reinforcements turn ${battle.reinforcementsPending[0].turn}` : '';
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(`Objective: ${battle.map.objectiveText}`, x + 12, 594);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`${foesLeft} foes left${escapeNote}${reinfNote}`, x + 12, 609);
    return;
  }
  const fc = forecast(battle.map, attacker, target, attacker.x, attacker.y, battle.units, battle.bonds);
  const line = (who, stats, strikes, y, color) => {
    ctx.fillStyle = color;
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(who, x + 12, y);
    ctx.fillStyle = COLORS.ink;
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.fillText(`${stats.dmg}${strikes > 1 ? ` ×${strikes}` : ''} dmg`, x + 148, y);
    ctx.fillText(`${stats.hit}% hit`, x + 262, y);
    ctx.fillStyle = stats.crit >= 20 ? COLORS.gold : COLORS.ink;
    ctx.fillText(`${stats.crit}% crit`, x + 356, y);
    ctx.font = '14px system-ui, sans-serif';
  };
  line(`${attacker.name} ▸`, fc.atk, fc.atkStrikes, 508, COLORS.player);
  if (fc.counter) line(`${target.name} ↩`, fc.counter, fc.counterStrikes, 536, COLORS.enemy);
  else {
    ctx.fillStyle = COLORS.dim;
    ctx.font = 'bold 14px system-ui, sans-serif';
    const diveName = classOf(attacker).skill.id === 'skyrend' ? 'Sky Rend' : 'Gale Dive';
    ctx.fillText(fc.diveBonus ? `${diveName} — no counterattack!` : `${target.name} cannot counter from here.`, x + 12, 536);
  }
  if (fc.lethal) {
    ctx.fillStyle = '#c0392b';
    rr(ctx, x + PANEL.w - 108, 464, 96, 24, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LETHAL', x + PANEL.w - 60, 481);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = COLORS.ink;
  ctx.font = '13px system-ui, sans-serif';
  const notes = [];
  if (fc.atk.tri === 'advantage') notes.push('triangle advantage');
  if (fc.atk.tri === 'disadvantage') notes.push('triangle disadvantage');
  notes.push(`${fc.atk.terrainName.toLowerCase()} ground`);
  if (fc.support && fc.support.label) notes.push(`${fc.support.label} +${fc.support.hit} hit${fc.support.dmg ? ` +${fc.support.dmg} dmg` : ''}`);
  if (fc.weatherNote) notes.push(fc.weatherNote);
  if (fc.skillNote) notes.push(fc.skillNote);
  if (fc.diveBonus && !fc.skillNote.includes('Sky Rend')) notes.push('Gale Dive +5');
  if (fc.bossPhase2) notes.push('Malachar ENRAGED');
  if (fc.counterLethal) notes.push('counter could kill you');
  const notesText = notes.join(' · ');
  if (ctx.measureText(notesText).width > PANEL.w - 24) ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(notesText, x + 12, 562);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('Click foe / Enter to strike · Esc to step back', x + 12, 590);
}

function drawButtons(ctx, view) {
  for (const b of computeButtons(view)) {
    if (view.screen !== 'battle' && !['campaign', 'skirmish', 'difficulty', 'permadeath', 'continue', 'next', 'begin', 'back', 'ngplus', 'replay-prev', 'replay-next', 'replay-live'].includes(b.id)) continue;
    const disabled = view.battle && view.battle.phase !== 'player' && ['end', 'skill', 'undo', 'wait'].includes(b.id);
    ctx.fillStyle = disabled ? '#2a2f3a' : '#33405c';
    rr(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.fill();
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.stroke();
    ctx.fillStyle = disabled ? COLORS.dim : COLORS.ink;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 5);
    ctx.textAlign = 'left';
  }
}

function drawTopBar(ctx, view) {
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, 0, VIEW_W, 64);
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('EMBER BANNER', 28, 40);
  ctx.fillStyle = COLORS.dim;
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('turn-based tactics of the ashen vale', 252, 40);
  const battle = view.battle;
  if (battle) {
    ctx.fillStyle = COLORS.ink;
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${battle.map.name} · Turn ${battle.turn} (par ${battle.map.par}) · ${(WEATHER[battle.map.weather] || WEATHER.clear).name}${battle.campaign.difficulty === 'hard' ? ' · HARD' : ''}`, VIEW_W - 28, 28);
    ctx.fillStyle = battle.phase === 'player' ? COLORS.player : COLORS.enemy;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(battle.banner, VIEW_W - 28, 52);
    ctx.textAlign = 'left';
  }
}

function drawLog(ctx, battle) {
  panelBox(ctx, 28, 692, MAP_W * BOARD.tile, 92, null);
  ctx.font = '14px system-ui, sans-serif';
  const lines = battle.log.slice(-3);
  lines.forEach((line, i) => {
    ctx.fillStyle = i === lines.length - 1 ? COLORS.ink : COLORS.dim;
    ctx.fillText(line, 42, 720 + i * 21);
  });
  ctx.fillStyle = COLORS.dim;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('Mouse: select · move · strike    Keys: arrows/WASD cursor · Enter confirm · Tab next unit · E end phase · H help', 42, 776);
}

function drawTitle(ctx, view, time) {
  ctx.fillStyle = 'rgba(10,12,16,0.88)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 58px system-ui, sans-serif';
  ctx.fillText('EMBER BANNER', VIEW_W / 2, 150);
  ctx.fillStyle = COLORS.ink;
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillText('A turn-based tactics campaign: nine unit classes, weather that', VIEW_W / 2, 192);
  ctx.fillText('bends every forecast, and an enemy that hunts as a pack.', VIEW_W / 2, 218);
  // Roster strip: the eight heroes with levels and XP. Pick six per map
  // on the deploy screen; bonded pairs fight better together.
  const roster = view.campaign.roster;
  roster.forEach((unit, i) => {
    const x = 84 + i * 140;
    panelBox(ctx, x, 244, 132, 172, null);
    drawUnitFigure(ctx, unit, x + 66, 306, time);
    ctx.fillStyle = COLORS.ink;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(unit.name, x + 66, 350);
    ctx.fillStyle = COLORS.dim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`${classOf(unit).name} · Lv${unit.level}`, x + 66, 369);
    ctx.fillText(unit.alive ? `HP ${unit.hp}/${unit.maxHp} · XP ${unit.xp}` : 'FALLEN', x + 66, 387);
    const partner = bondPartner(unit.name);
    if (partner) {
      const rank = bondRank((view.campaign.bonds || {})[bondKey(unit.name, partner)] || 0);
      ctx.fillStyle = COLORS.gold;
      ctx.fillText(`♥ ${partner}${rank ? ` ${rank}` : ''}`, x + 66, 404);
    }
    hpBar(ctx, x + 14, 406, 104, unit);
  });
  ctx.fillStyle = COLORS.dim;
  ctx.font = '15px system-ui, sans-serif';
  const cleared = view.campaign.mapsCleared;
  ctx.fillText(`Campaign: ${MAPS.length} maps (rout · seize · boss · escape · final stand · night ambush · castle siege)`, VIEW_W / 2, 434);
  ctx.fillText(`cleared ${cleared}/${MAPS.length} · total kills ${view.campaign.totalKills} · ${view.campaign.difficulty === 'hard' ? 'HARD' : 'Normal'}${view.campaign.ngPlus ? ` · New Game+ ${view.campaign.ngPlus}` : ''} · heroes promote at Lv5`, VIEW_W / 2, 452);
  drawButtons(ctx, view);
  ctx.textAlign = 'left';
}

// Deployment preparation: choose which heroes take the field, see the
// map's objective, weather and enemy force before committing. Click a
// card to toggle it (keys 1-8 do the same); gold means deployed.
function drawDeploy(ctx, view, time) {
  const map = MAPS[view.deployMapIndex || 0];
  const campaign = view.campaign;
  ctx.fillStyle = 'rgba(10,12,16,0.92)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText('DEPLOY YOUR HEROES', VIEW_W / 2, 84);
  ctx.fillStyle = COLORS.ink;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(map.name, VIEW_W / 2, 118);
  ctx.fillStyle = COLORS.dim;
  ctx.font = '16px system-ui, sans-serif';
  const w = WEATHER[map.weather] || WEATHER.clear;
  ctx.fillText(`${map.objectiveText}  ·  Weather: ${w.label}  ·  Par ${map.par} turns`, VIEW_W / 2, 144);
  if (map.intro) {
    ctx.font = 'italic 14px system-ui, sans-serif';
    ctx.fillText(map.intro, VIEW_W / 2, 162);
    ctx.font = '16px system-ui, sans-serif';
  }
  const enemyLine = map.enemies.map((e) => CLASSES[e.cls].name).join(' · ');
  ctx.fillText(`Enemy force: ${enemyLine}${map.reinforcements ? `  ·  reinforcements on turn ${map.reinforcements[0].turn}` : ''}`, VIEW_W / 2, 182);
  const limit = map.deployLimit || 6;
  const deployedCount = deployedRoster(campaign, map).length;
  ctx.fillStyle = deployedCount >= limit ? COLORS.gold : COLORS.bad;
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(`Deployed ${deployedCount}/${limit} — click cards (or keys 1-8) to choose your squad`, VIEW_W / 2, 204);
  ctx.textAlign = 'left';
  for (const rect of deployCardRects(view)) {
    const unit = rect.unit;
    const isDeployed = (campaign.deployed || []).includes(unit.id) && unit.alive;
    ctx.fillStyle = isDeployed ? '#2c3550' : COLORS.panel;
    rr(ctx, rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fill();
    ctx.strokeStyle = isDeployed ? COLORS.gold : COLORS.panelEdge;
    ctx.lineWidth = isDeployed ? 3 : 1.5;
    ctx.stroke();
    if (!unit.alive) ctx.globalAlpha = 0.45;
    drawUnitFigure(ctx, unit, rect.x + 44, rect.y + 52, time);
    ctx.globalAlpha = 1;
    ctx.fillStyle = COLORS.ink;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(`${unit.name} · Lv${unit.level}`, rect.x + 84, rect.y + 28);
    ctx.font = '12.5px system-ui, sans-serif';
    ctx.fillStyle = COLORS.dim;
    ctx.fillText(fitLine(ctx, unit.alive ? `${classOf(unit).name} · HP ${unit.hp}/${unit.maxHp} · XP ${unit.xp}` : 'FALLEN', rect.w - 96), rect.x + 84, rect.y + 47);
    ctx.fillText(fitLine(ctx, `ATK ${unit.atk} DEF ${unit.def} RES ${unit.res} SPD ${unit.spd} SKL ${unit.skl}`, rect.w - 96), rect.x + 84, rect.y + 65);
    const partner = bondPartner(unit.name);
    ctx.fillStyle = COLORS.gold;
    ctx.fillText(partner ? `♥ Bond: ${partner}` : '', rect.x + 84, rect.y + 82);
    ctx.fillStyle = COLORS.dim;
    ctx.font = 'italic 11px system-ui, sans-serif';
    ctx.fillText(fitLine(ctx, roleOf(unit.cls), rect.w - 96), rect.x + 84, rect.y + 99);
    ctx.fillStyle = COLORS.ink;
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillText(fitLine(ctx, `Skill: ${classOf(unit).skill.name} — ${classOf(unit).skill.text}`, canPromote(unit) ? rect.w - 152 : rect.w - 24), rect.x + 12, rect.y + 120);
    hpBar(ctx, rect.x + 12, rect.y + 128, canPromote(unit) ? rect.w - 152 : rect.w - 24, unit);
    ctx.fillStyle = isDeployed ? COLORS.gold : COLORS.dim;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(isDeployed ? 'DEPLOYED' : 'BENCH', rect.x + 12, rect.y + 148);
    // Promotion: eligible heroes carry a gold PROMOTE badge (click it,
    // or press R for the first eligible hero). Tier-2 heroes show rank.
    if (isTier2(unit)) {
      ctx.fillStyle = COLORS.gold;
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('★ TIER-2', rect.x + rect.w - 12, rect.y + 148);
      ctx.textAlign = 'left';
    } else if (unit.alive && !canPromote(unit)) {
      ctx.fillStyle = COLORS.dim;
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(fitLine(ctx, describePromotion(unit), 150), rect.x + rect.w - 12, rect.y + 148);
      ctx.textAlign = 'left';
    }
  }
  for (const badge of promoRects(view)) {
    ctx.fillStyle = COLORS.gold;
    rr(ctx, badge.x, badge.y, badge.w, badge.h, 7);
    ctx.fill();
    ctx.fillStyle = '#241a04';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★ PROMOTE', badge.x + badge.w / 2, badge.y + 20);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = COLORS.dim;
  ctx.font = '14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Bonded pairs within 2 tiles gain +12 hit and +2 damage. Bows bring down pegasus knights; rain hurts bows; fog hides long shots.', VIEW_W / 2, 572);
  ctx.fillText(`Campaign progress: ${campaign.mapsCleared}/${MAPS.length} maps cleared · ${campaign.difficulty === 'hard' ? 'HARD difficulty' : 'Normal difficulty'}${campaign.permadeath ? ' · permadeath ON' : ''}`, VIEW_W / 2, 598);
  ctx.textAlign = 'left';
  drawButtons(ctx, view);
}

function drawSummary(ctx, view) {
  const battle = view.battle;
  const summary = runSummary(battle);
  ctx.fillStyle = 'rgba(10,12,16,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const x = 340;
  panelBox(ctx, x, 96, 600, 500, null);
  // Replay scrubber panel (bottom-left): step through frozen turns on
  // the board behind, with that frame's log tail.
  panelBox(ctx, 28, 560, 472, 142, 'REPLAY — scrub the battle turn by turn');
  const replay = view.replayIndex !== null && view.replayIndex !== undefined ? replayFrame(battle, view.replayIndex) : null;
  ctx.font = '13px system-ui, sans-serif';
  if (replay) {
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(`Frame ${replay.index + 1}/${replay.total} · ${replay.frame.label} · kills ${replay.frame.kills}`, 42, 602);
    ctx.font = '12.5px system-ui, sans-serif';
    ctx.fillStyle = COLORS.ink;
    replay.frame.logTail.forEach((line, i) => ctx.fillText(fitLine(ctx, line, 440), 42, 624 + i * 18));
  } else {
    ctx.fillStyle = COLORS.dim;
    ctx.fillText(`${summary.replayTurns} turn frames recorded. Press ◀ Turn / Turn ▶ (or , .)`, 42, 602);
    ctx.fillText('to rewatch deployments, breaches and the killing blow.', 42, 622);
  }
  // Concise battle log: the turning points of the fight.
  panelBox(ctx, 780, 560, 472, 142, 'BATTLE LOG — the turning points');
  ctx.font = '12.5px system-ui, sans-serif';
  summary.logSummary.slice(0, 5).forEach((line, i) => {
    ctx.fillStyle = i === summary.logSummary.length - 1 ? COLORS.gold : COLORS.ink;
    ctx.fillText(fitLine(ctx, line, 440), 794, 602 + i * 19);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = summary.result === 'victory' ? COLORS.gold : COLORS.bad;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(summary.result === 'victory' ? 'VICTORY' : 'DEFEAT', VIEW_W / 2, 185);
  ctx.fillStyle = COLORS.ink;
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText(`${summary.mapName} · ${(WEATHER[summary.weather] || WEATHER.clear).name} · ${summary.difficulty === 'hard' ? 'HARD' : 'Normal'}`, VIEW_W / 2, 218);
  if (summary.result === 'victory') {
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 96px system-ui, sans-serif';
    ctx.fillText(summary.grade, x + 520, 300);
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('GRADE', x + 520, 324);
  }
  ctx.textAlign = 'left';
  const rows = [
    ['Turns taken', `${summary.turns} (par ${summary.par})`],
    ['Enemies defeated', `${summary.kills}`],
    ['Damage dealt / taken', `${summary.damageDealt} / ${summary.damageTaken}`],
    ['Healing done', `${summary.heals}`],
    ['Level-ups', summary.levelUps.length ? summary.levelUps.join(', ') : 'none'],
    ...(summary.promotions.length ? [['Promotions', summary.promotions.join(', ')]] : []),
    ...(summary.breaks ? [['Structures broken', `${summary.breaks}`]] : []),
    ['Survivors', summary.survivors.join(', ') || 'none'],
    ...(summary.escaped.length ? [['Escaped', summary.escaped.join(', ')]] : []),
    ['Campaign', `${summary.mapsCleared}/${summary.mapsTotal} maps · ${summary.campaignKills} total kills${summary.ngPlus ? ` · NG+${summary.ngPlus}` : ''}`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 262 + i * 34;
    ctx.fillStyle = COLORS.dim;
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(label, x + 40, y);
    ctx.fillStyle = COLORS.ink;
    ctx.font = value.length > 42 ? 'bold 12px system-ui, sans-serif' : 'bold 15px system-ui, sans-serif';
    ctx.fillText(fitLine(ctx, value, 335), x + 250, y);
  });
  if (summary.fallen.length) {
    ctx.fillStyle = COLORS.bad;
    ctx.fillText(`Fallen forever: ${summary.fallen.join(', ')}`, x + 40, 262 + rows.length * 34);
  }
  ctx.textAlign = 'left';
  drawButtons(ctx, view);
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(10,12,16,0.9)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panelBox(ctx, 240, 90, 800, 620, 'HOW TO PLAY — EMBER BANNER');
  const lines = [
    'Goal: clear 7 maps — rout, seize, two stands against Warlord Malachar, an',
    'escape, a night ambush in fog-of-war, and a castle siege. Deploy 6 of 8 heroes.',
    '',
    'Your phase: click a blue unit (or Tab to it). Blue tiles are where it can move,',
    'red tiles where it can strike. Click a blue tile to move (path preview follows',
    'your cursor), then click a foe in range to see the damage forecast, and click',
    'again to strike. Esc undoes a move before you act. Space waits. E ends phase.',
    '',
    'Terrain and weather matter: forest +20 avoid, forts heal 4 HP, lava burns 3,',
    'rivers block everyone except bridges — fliers cross all but castle walls.',
    'Rain: bows -12. Fog: ranged -15. Storm: all -8, magic +2. Night: all -5,',
    'ranged -10, and sight is 3 tiles (tier-2 heroes see 4). Unseen foes cannot',
    'be targeted; ambushers wait in the dark until you blunder within 4 tiles.',
    '',
    'Siege: click a cracked wall or bridge to batter it (magic +4, axes +2 vs',
    'stone). Walls fall to rubble, bridges to river. Crew a ballista to fire',
    '3-5 tiles for +5 damage, -5 hit. Every modifier is named in the forecast.',
    '',
    'Promotion: at Lv5 a hero promotes on the deploy screen (gold ★ PROMOTE,',
    'or R) — Swordmaster, Sentinel, Sniper, Sage, Bishop, Paladin, General,',
    'Falcon Knight, Sorcerer — with a stronger skill and +5 crit mastery.',
    'Weapon triangle: sword ▸ axe ▸ lance ▸ sword. Bonds (♥) grant +12 hit,',
    '+2 damage. Skills (Q) charge on cooldowns. Malachar enrages at half HP.',
    'After victory, scrub the replay with , . and start New Game+ to keep',
    'levels, bonds and promotions against stronger foes. T threat, P save.',
  ];
  ctx.font = '15px system-ui, sans-serif';
  lines.forEach((line, i) => {
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(line, 272, 132 + i * 21.5);
  });
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('Press H or click Help to return to the battle.', 272, 686);
}

export function draw(ctx, view, time) {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawTopBar(ctx, view);
  if (view.battle) {
    drawBoard(ctx, view, time);
    drawTurnOrder(ctx, view.battle);
    drawUnitCard(ctx, view.battle);
    drawForecast(ctx, view.battle);
    drawLog(ctx, view.battle);
    drawButtons(ctx, view);
    if (view.levelUpBanner) {
      // Low on the board so the celebrating unit stays visible above it.
      ctx.save();
      ctx.globalAlpha = Math.min(1, view.levelUpBanner.life);
      panelBox(ctx, 180, 548, 440, 90, null);
      ctx.fillStyle = COLORS.gold;
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const promo = view.levelUpBanner.text.includes('→');
      ctx.fillText(promo ? 'PROMOTION!' : 'LEVEL UP!', 400, 586);
      ctx.fillStyle = COLORS.ink;
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(view.levelUpBanner.text, 400, 614);
      ctx.restore();
      ctx.textAlign = 'left';
    }
  }
  if (view.screen === 'title') drawTitle(ctx, view, time);
  if (view.screen === 'deploy') drawDeploy(ctx, view, time);
  if (view.screen === 'summary' && view.battle) drawSummary(ctx, view);
  if (view.help) drawHelp(ctx);
}

export function classGlyphs() {
  return Object.values(CLASSES).map((c) => c.glyph).join('');
}
