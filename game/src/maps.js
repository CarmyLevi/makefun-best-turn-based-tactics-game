// Maps, terrain and weather for Ember Banner. Nine handcrafted campaign
// maps, each with its own objective and weather, plus a seeded procedural
// skirmish generator. Terrain drives movement cost, cover and healing,
// weather bends hit rates, and elevation (0-2) bends them further: high
// ground strikes harder and truer, uphill shots falter, fliers ignore
// height entirely. Emberglass tiles are beautiful and treacherous —
// they crack underfoot and shatter for 5 damage into rubble. The last
// maps add night fog-of-war with ambushers, a castle siege with
// ballistae and breakable walls, the Ashen Terraces, a stepped
// seize-point climb, and the Cinderfall Basin, where the Ember Tide —
// a living flood of molten ember — rises one telegraphed step every
// turn across the low ground, sweeping anyone it catches, unless a
// hero works the brass ember vents to drain and redirect it.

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
  // Siege terrain: castle walls block movement entirely until battered
  // down into rubble; a ballista tile turns its crew into long-range
  // artillery (range 3-5, +5 damage, -5 hit — all in the forecast).
  X: { name: 'Castle Wall', cost: 99, def: 3, avo: 0, heal: 0, color: '#6b6f78', dark: '#595d66' },
  r: { name: 'Rubble', cost: 2, def: 1, avo: 10, heal: 0, color: '#8a8378', dark: '#756e62' },
  A: { name: 'Ballista', cost: 1, def: 1, avo: 0, heal: 0, color: '#a8895a', dark: '#93764c' },
  // Emberglass: volcanic glass sheets cooled over old lava flows. They
  // glitter, they grant a little shimmering cover, and they cannot bear
  // a fight: attacking from emberglass shatters it under the attacker
  // (5 damage, tile becomes rubble), being struck on emberglass cracks
  // it, and a cracked sheet shatters on the next hit or the next turn
  // ended standing on it. Every part of that is named in the forecast.
  E: { name: 'Emberglass', cost: 1, def: 0, avo: 5, heal: 0, color: '#d97b2f', dark: '#c26424' },
  // Ember vent: a brass sluice-wheel set into the basin rim. A unit that
  // ends its turn standing on a vent works the wheel: an open vent
  // drains every flooded tile in its channel back to solid ground and
  // bars the Ember Tide from that channel while it stays open, so the
  // flood is redirected to the other side of the basin. Foes work the
  // wheels too — an enemy ending its turn on your open vent slams it
  // shut. The tide preview recomputes live, so the wheel's effect is
  // never a surprise.
  V: { name: 'Ember Vent', cost: 1, def: 1, avo: 5, heal: 0, color: '#b08a4f', dark: '#97743f' },
};

export const EMBERGLASS_DAMAGE = 5;

// The Ember Tide: molten ember that floods the low ground (elevation 0)
// one deterministic step per turn from its source tiles. The next step
// is always previewed (rules.tidePreview) — tiles that will flood are
// drawn pulsing, named in every forecast, and avoided by the AI. A unit
// caught when the tide arrives takes TIDE_DAMAGE and is swept one tile
// away from the flow (a unit with nowhere to be swept to takes 3 more);
// fliers hover clear, and the warlord is too rooted to sweep. Flooded
// tiles become lava (burn 3 at phase start) until an open vent drains
// their channel back to the ground that was there before.
export const TIDE_DAMAGE = 6;
export const TIDE_SWEEP_BONUS = 3;
export const SLAM_DAMAGE = 8;
export const SLAM_FLIER_DAMAGE = 4;

// Elevation 0-2. A map may carry an explicit `elevations` grid of digit
// strings; otherwise height derives from terrain (Hill 1, Peak 2).
// Striking downhill: +10 hit and +2 damage per level of advantage.
// Striking uphill: -10 hit and -2 damage per level. Fliers fight from
// the sky and ignore elevation on both sides of the exchange. Climbing
// one level costs +1 movement; a two-level cliff cannot be climbed at
// all by ground units (find the terrace steps, or fly).
export function elevationAt(map, x, y) {
  if (!map || x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return 0;
  if (map.elevations && map.elevations[y]) {
    const v = Number(map.elevations[y][x]);
    return Number.isFinite(v) ? Math.max(0, Math.min(2, v)) : 0;
  }
  const ch = map.rows[y][x];
  if (ch === 'M') return 2;
  if (ch === 'H') return 1;
  return 0;
}

export function isFlierCls(cls) {
  return cls === 'pegasus' || cls === 'falcon';
}

// The elevation exchange between a striker standing on (fromX, fromY)
// and a target standing on (toX, toY): signed hit/damage modifiers and
// the words the forecast shows. Zero for fliers on either side.
export function elevationMods(map, attackerCls, defenderCls, fromX, fromY, toX, toY) {
  if (isFlierCls(attackerCls) || isFlierCls(defenderCls)) {
    return { diff: 0, hit: 0, dmg: 0, note: '', attackerElev: elevationAt(map, fromX, fromY), defenderElev: elevationAt(map, toX, toY) };
  }
  const attackerElev = elevationAt(map, fromX, fromY);
  const defenderElev = elevationAt(map, toX, toY);
  const diff = attackerElev - defenderElev;
  if (diff > 0) return { diff, hit: 10 * diff, dmg: 2 * diff, note: `High ground +${10 * diff} hit/+${2 * diff} dmg`, attackerElev, defenderElev };
  if (diff < 0) return { diff, hit: 10 * diff, dmg: 2 * diff, note: `Uphill ${10 * diff} hit/${2 * diff} dmg`, attackerElev, defenderElev };
  return { diff: 0, hit: 0, dmg: 0, note: '', attackerElev, defenderElev };
}

// Breakable structures tracked per battle (see state.startBattle): a wall
// falls to rubble, a bridge falls to the river. HP lives on the battle's
// copy, never on the shared map definition.
export const BREAKABLE_KINDS = {
  wall: { name: 'Castle Wall', maxHp: 18, becomes: 'r', def: 2 },
  bridge: { name: 'Bridge', maxHp: 12, becomes: 'W', def: 1 },
};

// Weather bends the forecast, honestly and visibly: rain slicks bowstrings,
// fog swallows long shots and deepens forest cover, a storm makes every
// strike wilder while feeding tome and hex magic, and night dims every
// shot a little while the ambush map's fog-of-war hides what no hero can
// see (sight radius 3, tier-2 heroes see 4).
export const WEATHER = {
  clear: { name: 'Clear', label: 'Clear skies', bowHit: 0, rangedHit: 0, allHit: 0, forestAvo: 0, magicDmg: 0 },
  rain: { name: 'Rain', label: 'Rain · bows -12 hit', bowHit: -12, rangedHit: 0, allHit: 0, forestAvo: 0, magicDmg: 0 },
  fog: { name: 'Fog', label: 'Fog · ranged -15 hit, forest +10 avoid', bowHit: 0, rangedHit: -15, allHit: 0, forestAvo: 10, magicDmg: 0 },
  storm: { name: 'Storm', label: 'Storm · all -8 hit, magic +2 dmg', bowHit: 0, rangedHit: 0, allHit: -8, forestAvo: 0, magicDmg: 2 },
  night: { name: 'Night', label: 'Night · all -5 hit, ranged -10, sight 3', bowHit: -8, rangedHit: -10, allHit: -5, forestAvo: 5, magicDmg: 1 },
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
      '..H....BB...EH',
      '....FF.WW.F...',
      '.F.....WW...T.',
      '....H..WW.....',
      '..FF...BB..FF.',
      '....F..WW..H..',
      '.T..E..WW...F.',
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
    intro: 'Fog on the peak: long shots fade, forests hide more. The peak is high ground (elevation 2) — strikes downhill gain +10 hit/+2 dmg per level. Malachar waits above.',
    weather: 'fog',
    deployLimit: 6,
    par: 12,
    rows: [
      '....MM....MM..',
      '..F.MT....TM..',
      '....MM.FF.MM..',
      '.FF....HH...F.',
      '....WW....WW..',
      '..H.BB.EF.BB.H',
      '....WW....WW..',
      '.F....FF....F.',
      '....H....H....',
      '..FF..TT..FF..',
      '....F....F....',
    ],
    elevations: [
      '00002200002200',
      '00012111111200',
      '00002200112200',
      '00000001100000',
      '00000000000000',
      '00100000000010',
      '00000000000000',
      '00000000000000',
      '00001000010000',
      '00000000000000',
      '00000000000000',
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
    intro: 'Storm over the Ashen Throne. Lava burns, magic bites deeper, the throne terrace is high ground, and emberglass sheets glitter over the old flows — they shatter underfoot. Malachar enrages at half health.',
    weather: 'storm',
    deployLimit: 6,
    par: 13,
    rows: [
      '...MM......MM.',
      '..F.MTTT..TM..',
      '....M..S..M...',
      '.FF..LLLL..FF.',
      '.....L..L.....',
      '..H..EFFE...H.',
      '.....WWWW.....',
      '.F...WBBW...F.',
      '.....WWWW.....',
      '..TT......TT..',
      '....F....F....',
    ],
    elevations: [
      '00022000000220',
      '00012111112100',
      '00002001020000',
      '00000000000000',
      '00000000000000',
      '00100000000010',
      '00000000000000',
      '00000000000000',
      '00000000000000',
      '00000000000000',
      '00000000000000',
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
  {
    id: 'moonlit-ambush',
    name: 'Map 6 · Moonlit Ambush',
    objective: 'survive',
    objectiveText: 'Survive the ambush: hold out for 6 turns.',
    intro: 'Night fog-of-war: you see only 3 tiles around each hero (tier-2 heroes see 4). Ambushers strike from the dark — survive 6 turns.',
    surviveTurns: 6,
    fogOfWar: true,
    sight: 3,
    weather: 'night',
    deployLimit: 6,
    par: 7,
    rows: [
      '....FF....FF..',
      '.F....HH....F.',
      '....F....F....',
      '..FF..TT..FF..',
      '.....FFFF.....',
      '.H...F..F...H.',
      '....F....F....',
      '..FF..HH..FF..',
      '....F....F....',
      '.T....FF....T.',
      '....FF....FF..',
    ],
    playerSpots: [[6, 9], [5, 8], [7, 8], [4, 9], [8, 9], [6, 10]],
    enemies: [
      { cls: 'archer', x: 4, y: 2, ambush: true }, { cls: 'archer', x: 9, y: 2, ambush: true },
      { cls: 'darkmage', x: 7, y: 3, ambush: true }, { cls: 'spear', x: 5, y: 4 },
      { cls: 'blade', x: 8, y: 4 }, { cls: 'mage', x: 6, y: 1, ambush: true },
      { cls: 'cavalry', x: 2, y: 5, ambush: true }, { cls: 'armor', x: 7, y: 5 },
    ],
    reinforcements: [
      { turn: 2, cls: 'cavalry', x: 1, y: 6 }, { turn: 2, cls: 'cavalry', x: 12, y: 6 },
      { turn: 4, cls: 'pegasus', x: 7, y: 0 }, { turn: 4, cls: 'darkmage', x: 3, y: 1 },
    ],
  },
  {
    id: 'castle-siege',
    name: 'Map 7 · Castle Siege',
    objective: 'seize',
    objectiveText: 'Siege the castle: seize the throne inside the walls.',
    intro: 'Batter the walls down or storm the gate bridge. Ballistae fire 3-5 tiles for +5 damage; bridges and walls can be destroyed.',
    weather: 'clear',
    deployLimit: 6,
    par: 14,
    rows: [
      '....XXXXXX....',
      '..F.X..S...XF.',
      '....X.TT...X..',
      '.FF.XXX..XXX..',
      '....WWBBBBWW..',
      '..H..WW..WW.H.',
      '.FF..EFFE..FF.',
      '....H....H....',
      '.A....FF....A.',
      '..TT......TT..',
      '....F....F....',
    ],
    elevations: [
      '00001111110000',
      '00001111111100',
      '00001111111000',
      '00001110011100',
      '00000000000000',
      '00100000000010',
      '00000000000000',
      '00001000010000',
      '00000000000000',
      '00000000000000',
      '00000000000000',
    ],
    playerSpots: [[6, 9], [4, 8], [9, 8], [5, 9], [8, 9], [6, 10]],
    enemies: [
      { cls: 'boss', x: 8, y: 1 }, { cls: 'armor', x: 6, y: 2 },
      { cls: 'armor', x: 8, y: 2 }, { cls: 'healer', x: 7, y: 2 },
      { cls: 'darkmage', x: 5, y: 1 }, { cls: 'archer', x: 10, y: 1 },
      { cls: 'spear', x: 7, y: 3 }, { cls: 'pegasus', x: 12, y: 5 },
    ],
    breakables: [
      { x: 4, y: 3, kind: 'wall' }, { x: 5, y: 3, kind: 'wall' }, { x: 6, y: 3, kind: 'wall' },
      { x: 9, y: 3, kind: 'wall' }, { x: 10, y: 3, kind: 'wall' }, { x: 11, y: 3, kind: 'wall' },
      { x: 7, y: 4, kind: 'bridge' }, { x: 8, y: 4, kind: 'bridge' },
    ],
    reinforcements: [
      { turn: 4, cls: 'cavalry', x: 1, y: 6 }, { turn: 4, cls: 'cavalry', x: 12, y: 6 },
    ],
  },
  {
    id: 'ashen-terraces',
    name: 'Map 8 · Ashen Terraces',
    objective: 'seize',
    objectiveText: 'Climb the terraces: seize the ember shrine on the high plateau.',
    intro: 'Stepped terraces of ash and emberglass. High ground: +10 hit/+2 dmg per level downhill. Glass shatters (-5). Red arrows telegraph every foe.',
    weather: 'clear',
    deployLimit: 6,
    par: 14,
    rows: [
      '....FF..S..FF.',
      '.F....TTTT..F.',
      '....F......F..',
      '..FF..EEEE..FF',
      '.....FF..FF...',
      '.H...F....F.H.',
      '....E..FF..E..',
      '..FF...BB...FF',
      '....H..WW..H..',
      '.T....FF....T.',
      '....FF....FF..',
    ],
    elevations: [
      '00002222220000',
      '00002222220000',
      '00001111111000',
      '00001111111000',
      '00001100011000',
      '00111000011100',
      '00011000011000',
      '00000000000000',
      '00001000010000',
      '00000000000000',
      '00000000000000',
    ],
    playerSpots: [[6, 9], [4, 8], [9, 8], [5, 9], [8, 9], [6, 10]],
    enemies: [
      { cls: 'boss', x: 8, y: 1 }, { cls: 'armor', x: 6, y: 1 },
      { cls: 'archer', x: 5, y: 2 }, { cls: 'mage', x: 9, y: 2 },
      { cls: 'spear', x: 7, y: 4 }, { cls: 'blade', x: 6, y: 5 },
      { cls: 'pegasus', x: 11, y: 4 }, { cls: 'healer', x: 9, y: 0 },
      { cls: 'darkmage', x: 4, y: 4 },
    ],
    reinforcements: [
      { turn: 4, cls: 'cavalry', x: 1, y: 7 }, { turn: 4, cls: 'cavalry', x: 12, y: 7 },
      { turn: 6, cls: 'pegasus', x: 7, y: 0 },
    ],
  },
  {
    id: 'cinderfall-basin',
    name: 'Map 9 · Cinderfall Basin',
    objective: 'seize',
    objectiveText: 'Outrun the Ember Tide: seize the cinder shrine on the north plateau.',
    intro: 'The Ember Tide floods low ground each turn — pulsing tiles flood next (-6 + swept). ▲ is safe. End a turn on a vent to drain its channel. Beware the red Cinder Slam 3×3!',
    weather: 'storm',
    deployLimit: 6,
    par: 14,
    bossSlam: true,
    emberTide: {
      rate: 7,
      sources: [[3, 10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10], [10, 10]],
      vents: [
        { x: 1, y: 4, name: 'West Vent', zone: { x0: 0, x1: 6 } },
        { x: 12, y: 4, name: 'East Vent', zone: { x0: 7, x1: 13 } },
      ],
    },
    rows: [
      '....FF..S..FF.',
      '.F....TTTT..F.',
      '....F..EE..F..',
      '..FF...FF...F.',
      '.V...F....F.V.',
      '....E..FF..E..',
      '..H...FFFF...H',
      '....F......F..',
      '.T..H....H..T.',
      '..FF..E..E.FF.',
      '...LLLLLLLL...',
    ],
    elevations: [
      '00002222220000',
      '00002222220000',
      '00001111111000',
      '00011000011000',
      '01110000001110',
      '00110000001100',
      '00100000000010',
      '00000000000000',
      '01110000001110',
      '00000000000000',
      '00000000000000',
    ],
    playerSpots: [[1, 8], [3, 8], [10, 8], [12, 8], [5, 8], [8, 8]],
    enemies: [
      { cls: 'boss', x: 8, y: 1 }, { cls: 'armor', x: 6, y: 1 },
      { cls: 'archer', x: 5, y: 2 }, { cls: 'mage', x: 9, y: 2 },
      { cls: 'spear', x: 7, y: 4 }, { cls: 'blade', x: 6, y: 5 },
      { cls: 'pegasus', x: 11, y: 3 }, { cls: 'healer', x: 9, y: 0 },
      { cls: 'darkmage', x: 4, y: 4 }, { cls: 'cavalry', x: 10, y: 6 },
    ],
    reinforcements: [
      { turn: 4, cls: 'cavalry', x: 0, y: 7 }, { turn: 4, cls: 'cavalry', x: 13, y: 7 },
      { turn: 6, cls: 'pegasus', x: 7, y: 0 },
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
// flier simply flies over all of it — except castle walls, which block
// even wings until they fall. The same tile costs different classes
// different movement; tier-2 classes keep their base class's footing.
export function moveCost(map, x, y, cls) {
  const ch = terrainChar(map, x, y);
  if (cls === 'pegasus' || cls === 'falcon') return ch === 'X' ? 99 : 1;
  const base = terrainAt(map, x, y).cost;
  if (base >= 90) return base;
  if ((cls === 'cavalry' || cls === 'paladin') && ch === 'F') return 3;
  if ((cls === 'cavalry' || cls === 'paladin') && ch === 'M') return 4;
  if ((cls === 'armor' || cls === 'general') && (ch === 'H' || ch === 'M')) return base + 1;
  if ((cls === 'mage' || cls === 'darkmage' || cls === 'sage' || cls === 'sorcerer') && ch === 'M') return 2;
  return base;
}

// A per-battle copy of a map: rows become mutable strings so destroyed
// walls and bridges can change the ground without corrupting the shared
// definition, breakables gain live HP, every emberglass sheet gains a
// crack state (intact -> cracked -> shattered into rubble), and a tide
// map gains its live Ember Tide state: the flooded tiles (each
// remembering the ground it covered, so an open vent can restore it)
// and the brass vents, shut until a unit works one.
export function cloneMapForBattle(map) {
  const rows = map.rows.slice();
  const breakables = (map.breakables || []).map((b) => ({
    x: b.x, y: b.y, kind: b.kind,
    hp: BREAKABLE_KINDS[b.kind].maxHp, maxHp: BREAKABLE_KINDS[b.kind].maxHp,
    destroyed: false,
  }));
  const emberglass = [];
  for (let y = 0; y < MAP_H; y += 1) {
    for (let x = 0; x < MAP_W; x += 1) {
      if (rows[y][x] === 'E') emberglass.push({ x, y, cracked: false, shattered: false });
    }
  }
  const tideState = map.emberTide ? {
    rate: map.emberTide.rate || 7,
    sources: (map.emberTide.sources || []).map(([x, y]) => ({ x, y })),
    flooded: [],
    vents: (map.emberTide.vents || []).map((v) => ({ x: v.x, y: v.y, name: v.name, zone: { ...v.zone }, open: false })),
    advances: 0,
  } : null;
  return {
    ...map, rows, breakables, emberglass, tideState,
    elevations: map.elevations ? map.elevations.slice() : undefined,
    playerSpots: map.playerSpots.map((s) => s.slice()), enemies: map.enemies.map((e) => ({ ...e })),
  };
}

export function tideStateOf(map) {
  return (map && map.tideState) || null;
}

export function ventAt(map, x, y) {
  const tide = tideStateOf(map);
  if (!tide) return null;
  return tide.vents.find((v) => v.x === x && v.y === y) || null;
}

export function isTideSource(map, x, y) {
  const tide = tideStateOf(map);
  return Boolean(tide && tide.sources.some((s) => s.x === x && s.y === y));
}

export function floodedAt(map, x, y) {
  const tide = tideStateOf(map);
  if (!tide) return null;
  return tide.flooded.find((f) => f.x === x && f.y === y) || null;
}

export function emberglassAt(map, x, y) {
  if (!map || !map.emberglass) return terrainChar(map, x, y) === 'E' ? { x, y, cracked: false, shattered: false } : null;
  return map.emberglass.find((g) => !g.shattered && g.x === x && g.y === y) || null;
}

export function isEmberglassTile(map, x, y) {
  return Boolean(emberglassAt(map, x, y));
}

export function breakableAt(map, x, y) {
  return (map.breakables || []).find((b) => !b.destroyed && b.x === x && b.y === y) || null;
}

// Replace one tile's terrain char (wall -> rubble, bridge -> river).
export function setTerrainChar(map, x, y, ch) {
  const row = map.rows[y];
  map.rows[y] = row.slice(0, x) + ch + row.slice(x + 1);
}

export function isBallistaTile(map, x, y) {
  return terrainChar(map, x, y) === 'A';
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
  // Emberglass sheets pool in the vale too — and the hills are high
  // ground (elevation derives from terrain when no grid is given).
  blob('E', 3); blob('E', 2);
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
