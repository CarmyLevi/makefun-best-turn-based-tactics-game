// Maps, terrain and weather for Ember Banner. Five handcrafted campaign
// maps, each with its own objective and weather, plus a seeded procedural
// skirmish generator. Terrain drives movement cost, cover and healing,
// and weather bends hit rates, so where and when a unit stands matters as
// much as which unit it is.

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
  G: { name: 'Escape Gate', cost: 1, def: 2, avo: 10, heal: 0, color: '#b8c4ce', dark: '#9fb0bc' },
  L: { name: 'Lava', cost: 2, def: 0, avo: 0, heal: -3, color: '#c1440e', dark: '#a83a0c' },
};

// Weather bends the forecast, honestly and visibly: rain slicks bowstrings,
// fog swallows long shots and deepens forest cover, and a storm makes every
// strike wilder while feeding tome and hex magic.
export const WEATHER = {
  clear: { name: 'Clear', label: 'Clear skies', bowHit: 0, rangedHit: 0, allHit: 0, forestAvo: 0, magicDmg: 0 },
  rain: { name: 'Rain', label: 'Rain · bows -12 hit', bowHit: -12, rangedHit: 0, allHit: 0, forestAvo: 0, magicDmg: 0 },
  fog: { name: 'Fog', label: 'Fog · ranged -15 hit, forest +10 avoid', bowHit: 0, rangedHit: -15, allHit: 0, forestAvo: 10, magicDmg: 0 },
  storm: { name: 'Storm', label: 'Storm · all -8 hit, magic +2 dmg', bowHit: 0, rangedHit: 0, allHit: -8, forestAvo: 0, magicDmg: 2 },
};

export const MAP_W = 14;
export const MAP_H = 11;

export const MAPS = [
  {
    id: 'verdant-crossing',
    name: 'Map 1 · Verdant Crossing',
    objective: 'rout',
    objectiveText: 'Rout the enemy: defeat every foe.',
    intro: 'A river vale in clear weather. Cross at the bridges and rout the raiders.',
    weather: 'clear',
    deployLimit: 6,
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
    intro: 'Rain over Fort Ashen: bows lose 12 hit. Take the golden point behind the walls.',
    weather: 'rain',
    deployLimit: 6,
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
      { cls: 'healer', x: 11, y: 4 }, { cls: 'spear', x: 8, y: 7 },
    ],
  },
  {
    id: 'warlord-peak',
    name: 'Map 3 · Warlord Peak',
    objective: 'boss',
    objectiveText: 'Defeat Warlord Malachar on the peak.',
    intro: 'Fog on the peak: long shots fade, forests hide more. Malachar waits above.',
    weather: 'fog',
    deployLimit: 6,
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
  {
    id: 'ember-ford',
    name: 'Map 4 · Ember Ford',
    objective: 'escape',
    objectiveText: 'Escape: end 3 heroes\' turns on the north gates.',
    intro: 'The ford is lost. Slip 3 heroes through the north gates — pegasus knights fly the river.',
    escapeNeeded: 3,
    weather: 'rain',
    deployLimit: 6,
    par: 9,
    rows: [
      '......GG......',
      '..FF......FF..',
      '.F...HHHH...F.',
      '.....WWWW.....',
      '..H..WW..WW.H.',
      '.FF..WB..BW...',
      '.....WW..WW...',
      '..F..WWBBWW.F.',
      '.....WW..WW...',
      '.T....FF....T.',
      '..FF......FF..',
    ],
    playerSpots: [[6, 9], [4, 8], [8, 8], [4, 9], [8, 9], [6, 10]],
    enemies: [
      { cls: 'archer', x: 4, y: 2 }, { cls: 'archer', x: 9, y: 2 },
      { cls: 'spear', x: 7, y: 4 }, { cls: 'darkmage', x: 7, y: 2 },
      { cls: 'armor', x: 7, y: 5 }, { cls: 'cavalry', x: 8, y: 6 },
      { cls: 'mage', x: 4, y: 6 }, { cls: 'pegasus', x: 11, y: 4 },
    ],
  },
  {
    id: 'ashen-throne',
    name: 'Map 5 · Ashen Throne',
    objective: 'boss',
    objectiveText: 'Defeat Malachar — beware his second wind.',
    intro: 'Storm over the Ashen Throne. Lava burns, magic bites deeper, and Malachar enrages at half health.',
    weather: 'storm',
    deployLimit: 6,
    par: 13,
    rows: [
      '...MM......MM.',
      '..F.MTTT..TM..',
      '....M..S..M...',
      '.FF..LLLL..FF.',
      '.....L..L.....',
      '..H...FF....H.',
      '.....WWWW.....',
      '.F...WBBW...F.',
      '.....WWWW.....',
      '..TT......TT..',
      '....F....F....',
    ],
    playerSpots: [[6, 9], [4, 8], [9, 8], [4, 9], [8, 9], [6, 10]],
    enemies: [
      { cls: 'boss', x: 7, y: 1 }, { cls: 'armor', x: 6, y: 2 },
      { cls: 'armor', x: 8, y: 2 }, { cls: 'darkmage', x: 4, y: 3 },
      { cls: 'archer', x: 9, y: 3 }, { cls: 'pegasus', x: 10, y: 5 },
      { cls: 'healer', x: 7, y: 2 }, { cls: 'spear', x: 6, y: 4 },
    ],
    reinforcements: [
      { turn: 3, cls: 'cavalry', x: 1, y: 5 }, { turn: 3, cls: 'cavalry', x: 12, y: 5 },
      { turn: 5, cls: 'darkmage', x: 7, y: 0 },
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

// Cavalry struggles in woods, armor hauls itself up peaks slowly, and a
// pegasus knight simply flies over all of it: the same tile costs
// different classes different movement.
export function moveCost(map, x, y, cls) {
  if (cls === 'pegasus') return 1;
  const ch = terrainChar(map, x, y);
  const base = terrainAt(map, x, y).cost;
  if (base >= 90) return base;
  if (cls === 'cavalry' && ch === 'F') return 3;
  if (cls === 'cavalry' && ch === 'M') return 4;
  if (cls === 'armor' && (ch === 'H' || ch === 'M')) return base + 1;
  if ((cls === 'mage' || cls === 'darkmage') && ch === 'M') return 2;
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
  const classes = ['blade', 'spear', 'archer', 'mage', 'armor', 'cavalry', 'pegasus', 'darkmage'];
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
  const roll = rng.int(1, 100);
  const objective = roll <= 25 ? 'survive' : roll <= 45 ? 'defend' : 'rout';
  const weather = ['clear', 'rain', 'fog', 'storm'][rng.int(0, 3)];
  const finalRows = rows.map((r) => r.split(''));
  if (objective === 'defend') finalRows[5][3] = 'S';
  return {
    id: 'skirmish',
    name: 'Skirmish · Seeded Vale',
    objective,
    objectiveText: objective === 'survive' ? 'Survive 8 turns against the onslaught.'
      : objective === 'defend' ? 'Defend the golden point for 7 turns — if a foe takes it, all is lost.'
        : 'Rout the enemy: defeat every foe.',
    surviveTurns: objective === 'defend' ? 7 : 8,
    weather,
    deployLimit: 6,
    par: 10,
    rows: finalRows.map((r) => r.join('')),
    playerSpots: [[1, 5], [1, 4], [1, 6], [0, 5], [1, 3], [1, 7]],
    enemies,
  };
}
