// Maps and terrain for Ember Banner. Three handcrafted campaign maps, each
// with its own objective, plus a seeded procedural skirmish generator.
// Terrain drives movement cost, cover and healing, so where a unit stands
// matters as much as which unit it is.

export const TERRAIN = {
  '.': { name: 'Plain', cost: 1, def: 0, avo: 0, heal: 0, color: '#8fae5f', dark: '#7c9a50' },
  R: { name: 'Road', cost: 1, def: 0, avo: 0, heal: 0, color: '#c2a878', dark: '#b0965f' },
  F: { name: 'Forest', cost: 2, def: 1, avo: 20, heal: 0, color: '#4d7c3a', dark: '#406832' },
  H: { name: 'Hill', cost: 2, def: 1, avo: 15, heal: 0, color: '#b09a63', dark: '#9a8552' },
  W: { name: 'River', cost: 99, def: 0, avo: 0, heal: 0, color: '#3d6f9e', dark: '#335e86' },
  B: { name: 'Bridge', cost: 1, def: 0, avo: 0, heal: 0, color: '#9a7b4f', dark: '#85683f' },
  T: { name: 'Fort', cost: 1, def: 2, avo: 10, heal: 4, color: '#a8a29a', dark: '#8f8a82' },
  S: { name: 'Seize Point', cost: 1, def: 2, avo: 10, heal: 0, color: '#c9a227', dark: '#ad8a1d' },
  M: { name: 'Peak', cost: 3, def: 2, avo: 20, heal: 0, color: '#8d8577', dark: '#776f60' },
};

export const MAP_W = 14;
export const MAP_H = 11;

export const MAPS = [
  {
    id: 'verdant-crossing',
    name: 'Map 1 · Verdant Crossing',
    objective: 'rout',
    objectiveText: 'Rout the enemy: defeat every foe.',
    par: 8,
    rows: [
      '....FF....H...',
      '.FF....WW...F.',
      '....F..WW..FF.',
      '..H....BB....H',
      '....FF.WW.F...',
      '.F.....WW...T.',
      '....H..WW.....',
      '..FF...BB..FF.',
      '....F..WW..H..',
      '.T.....WW...F.',
      '....FF....FF..',
    ],
    playerSpots: [[1, 5], [2, 4], [2, 6], [1, 3], [3, 5], [1, 7]],
    enemies: [
      { cls: 'spear', x: 9, y: 3 }, { cls: 'blade', x: 10, y: 5 },
      { cls: 'archer', x: 11, y: 2 }, { cls: 'armor', x: 10, y: 7 },
      { cls: 'mage', x: 12, y: 4 }, { cls: 'cavalry', x: 11, y: 8 },
      { cls: 'spear', x: 12, y: 6 },
    ],
  },
  {
    id: 'fort-ashen',
    name: 'Map 2 · Fort Ashen',
    objective: 'seize',
    objectiveText: 'Seize the golden point with any unit.',
    par: 10,
    rows: [
      '...FF....FF...',
      '.F.....HH...F.',
      '....W......W..',
      '..H.WW..TT.WW.',
      '....WW.TS.W...',
      '.FF.WW....WW..',
      '....WW.TT.W.F.',
      '..F..W....W...',
      '....H..FF..H..',
      '.T....FF....T.',
      '...FF....FF...',
    ],
    playerSpots: [[1, 5], [2, 4], [2, 6], [1, 8], [3, 5], [1, 2]],
    enemies: [
      { cls: 'armor', x: 8, y: 4 }, { cls: 'spear', x: 7, y: 3 },
      { cls: 'archer', x: 9, y: 2 }, { cls: 'mage', x: 9, y: 6 },
      { cls: 'blade', x: 7, y: 6 },
      { cls: 'healer', x: 10, y: 4 }, { cls: 'spear', x: 8, y: 7 },
    ],
  },
  {
    id: 'warlord-peak',
    name: 'Map 3 · Warlord Peak',
    objective: 'boss',
    objectiveText: 'Defeat Warlord Malachar on the peak.',
    par: 12,
    rows: [
      '....MM....MM..',
      '..F.MT....TM..',
      '....MM.FF.MM..',
      '.FF....HH...F.',
      '....WW....WW..',
      '..H.BB.FF.BB.H',
      '....WW....WW..',
      '.F....FF....F.',
      '....H....H....',
      '..FF..TT..FF..',
      '....F....F....',
    ],
    playerSpots: [[6, 9], [5, 8], [7, 8], [4, 9], [8, 9], [6, 10]],
    enemies: [
      { cls: 'boss', x: 7, y: 1 }, { cls: 'armor', x: 6, y: 2 },
      { cls: 'armor', x: 8, y: 2 }, { cls: 'mage', x: 5, y: 3 },
      { cls: 'archer', x: 9, y: 3 }, { cls: 'cavalry', x: 4, y: 5 },
      { cls: 'healer', x: 7, y: 3 },
      { cls: 'blade', x: 6, y: 4 },
    ],
  },
];

export function terrainAt(map, x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return null;
  return TERRAIN[map.rows[y][x]] || TERRAIN['.'];
}

export function terrainChar(map, x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return 'W';
  return map.rows[y][x];
}

export function passable(map, x, y) {
  const t = terrainAt(map, x, y);
  return t !== null && t.cost < 90;
}

// Cavalry struggles in woods, armor hauls itself up peaks slowly: the same
// tile costs different classes different movement.
export function moveCost(map, x, y, cls) {
  const ch = terrainChar(map, x, y);
  const base = terrainAt(map, x, y).cost;
  if (base >= 90) return base;
  if (cls === 'cavalry' && ch === 'F') return 3;
  if (cls === 'cavalry' && ch === 'M') return 4;
  if (cls === 'armor' && (ch === 'H' || ch === 'M')) return base + 1;
  if (cls === 'mage' && ch === 'M') return 2;
  return base;
}

// A seeded skirmish: scatter terrain in blobs, carve a river with bridges,
// keep both deployment zones clear, and mirror-check reachability by
// construction (bridges guarantee a crossing).
export function proceduralMap(rng, enemyCount = 8) {
  const grid = Array.from({ length: MAP_H }, () => Array(MAP_W).fill('.'));
  const blob = (ch, n) => {
    let x = rng.int(2, MAP_W - 3);
    let y = rng.int(1, MAP_H - 2);
    for (let i = 0; i < n; i += 1) {
      grid[y][x] = ch;
      x = Math.max(1, Math.min(MAP_W - 2, x + rng.int(-1, 1)));
      y = Math.max(0, Math.min(MAP_H - 1, y + rng.int(-1, 1)));
    }
  };
  blob('F', 10); blob('F', 8); blob('H', 6); blob('F', 6); blob('H', 4);
  const riverX = rng.int(5, 8);
  for (let y = 0; y < MAP_H; y += 1) grid[y][riverX] = 'W';
  grid[rng.int(1, 4)][riverX] = 'B';
  grid[rng.int(6, 9)][riverX] = 'B';
  grid[rng.int(0, MAP_H - 1)][rng.int(9, 12)] = 'T';
  grid[rng.int(0, MAP_H - 1)][rng.int(1, 3)] = 'T';
  for (let y = 0; y < MAP_H; y += 1) {
    grid[y][0] = y % 3 === 0 ? 'F' : '.';
    grid[y][1] = '.';
    grid[y][MAP_W - 1] = y % 4 === 0 ? 'F' : '.';
  }
  const rows = grid.map((r) => r.join(''));
  const classes = ['blade', 'spear', 'archer', 'mage', 'armor', 'cavalry'];
  const enemies = [];
  let guard = 0;
  while (enemies.length < enemyCount && guard < 300) {
    guard += 1;
    const x = rng.int(9, MAP_W - 1);
    const y = rng.int(0, MAP_H - 1);
    if (rows[y][x] === 'W') continue;
    if (enemies.some((e) => e.x === x && e.y === y)) continue;
    enemies.push({ cls: classes[enemies.length % classes.length], x, y });
  }
  const survive = rng.chance(35);
  return {
    id: 'skirmish',
    name: 'Skirmish · Seeded Vale',
    objective: survive ? 'survive' : 'rout',
    objectiveText: survive ? 'Survive 8 turns against the onslaught.' : 'Rout the enemy: defeat every foe.',
    surviveTurns: 8,
    par: 10,
    rows,
    playerSpots: [[1, 5], [1, 4], [1, 6], [0, 5], [1, 3], [1, 7]],
    enemies,
  };
}
