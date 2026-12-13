// Unit classes, weapons, the weapon triangle and skills for Ember Banner.
// Seven field classes plus the boss: each has a distinct silhouette, move
// range, weapon reach and a cooldown skill, so a roster is a set of tools,
// not six copies of the same soldier.

export const CLASSES = {
  blade: {
    name: 'Blade', glyph: 'B', weapon: 'sword', move: 5, minRange: 1, maxRange: 1,
    hp: 22, atk: 8, def: 5, res: 3, spd: 8, skl: 9, luck: 5,
    skill: { id: 'riposte', name: 'Riposte', cooldown: 3, text: 'Next counterattack deals +5 damage.' },
    growth: { hp: 70, atk: 55, def: 35, res: 30, spd: 55, skl: 60 },
  },
  spear: {
    name: 'Spear', glyph: 'S', weapon: 'lance', move: 5, minRange: 1, maxRange: 1,
    hp: 24, atk: 8, def: 6, res: 3, spd: 6, skl: 8, luck: 4,
    skill: { id: 'pierce', name: 'Pierce', cooldown: 3, text: 'Next attack ignores terrain defence.' },
    growth: { hp: 75, atk: 50, def: 45, res: 25, spd: 45, skl: 55 },
  },
  archer: {
    name: 'Archer', glyph: 'A', weapon: 'bow', move: 5, minRange: 2, maxRange: 2,
    hp: 20, atk: 8, def: 4, res: 3, spd: 8, skl: 11, luck: 6,
    skill: { id: 'volley', name: 'Long Volley', cooldown: 3, text: 'Next attack reaches 3 tiles.' },
    growth: { hp: 60, atk: 50, def: 30, res: 30, spd: 60, skl: 70 },
  },
  mage: {
    name: 'Mage', glyph: 'M', weapon: 'tome', move: 5, minRange: 1, maxRange: 2,
    hp: 19, atk: 9, def: 3, res: 7, spd: 7, skl: 8, luck: 5,
    skill: { id: 'nova', name: 'Ember Nova', cooldown: 4, text: 'Next hit splashes 4 damage to foes beside the target.' },
    growth: { hp: 55, atk: 65, def: 20, res: 55, spd: 50, skl: 50 },
  },
  healer: {
    name: 'Healer', glyph: 'H', weapon: 'staff', move: 5, minRange: 1, maxRange: 2,
    hp: 20, atk: 7, def: 3, res: 8, spd: 7, skl: 8, luck: 7,
    skill: { id: 'mend', name: 'Grand Mend', cooldown: 3, text: 'Next heal restores double.' },
    growth: { hp: 60, atk: 45, def: 25, res: 60, spd: 55, skl: 55 },
  },
  cavalry: {
    name: 'Cavalry', glyph: 'C', weapon: 'lance', move: 7, minRange: 1, maxRange: 1,
    hp: 24, atk: 8, def: 5, res: 3, spd: 9, skl: 7, luck: 4,
    skill: { id: 'charge', name: 'Full Charge', cooldown: 3, text: 'After moving 3+ tiles, next attack deals +4.' },
    growth: { hp: 70, atk: 50, def: 35, res: 25, spd: 60, skl: 45 },
  },
  armor: {
    name: 'Armor', glyph: 'K', weapon: 'axe', move: 4, minRange: 1, maxRange: 1,
    hp: 28, atk: 9, def: 9, res: 2, spd: 3, skl: 6, luck: 3,
    skill: { id: 'bulwark', name: 'Bulwark', cooldown: 3, text: 'Gain +3 defence until your next turn.' },
    growth: { hp: 85, atk: 55, def: 65, res: 15, spd: 20, skl: 40 },
  },
  boss: {
    name: 'Warlord', glyph: 'W', weapon: 'axe', move: 5, minRange: 1, maxRange: 1,
    hp: 36, atk: 11, def: 8, res: 5, spd: 6, skl: 9, luck: 5,
    skill: { id: 'bulwark', name: 'Bulwark', cooldown: 3, text: 'Gain +3 defence until your next turn.' },
    growth: { hp: 80, atk: 55, def: 55, res: 30, spd: 35, skl: 50 },
  },
};

export const WEAPONS = {
  sword: { name: 'Ember Sword', might: 5, hit: 90, crit: 5 },
  lance: { name: 'Vale Lance', might: 6, hit: 85, crit: 3 },
  axe: { name: 'Ash Axe', might: 7, hit: 80, crit: 3 },
  bow: { name: 'Yew Bow', might: 5, hit: 90, crit: 5 },
  tome: { name: 'Cinder Tome', might: 6, hit: 85, crit: 5 },
  staff: { name: 'Mend Staff', might: 0, hit: 100, crit: 0 },
};

// Sword beats axe, axe beats lance, lance beats sword. Advantage grants
// +15 hit and +2 damage; disadvantage the reverse. Bows, tomes and staves
// stand outside the triangle.
const BEATS = { sword: 'axe', axe: 'lance', lance: 'sword' };

export function triangleBonus(attackerWeapon, defenderWeapon) {
  if (BEATS[attackerWeapon] === defenderWeapon) return { hit: 15, dmg: 2, label: 'advantage' };
  if (BEATS[defenderWeapon] === attackerWeapon) return { hit: -15, dmg: -2, label: 'disadvantage' };
  return { hit: 0, dmg: 0, label: 'even' };
}

// Spears are made to stop horses, and bows punish riders who stray close.
export function effectivenessBonus(attackerCls, defenderCls) {
  if (defenderCls === 'cavalry' && (attackerCls === 'spear' || attackerCls === 'archer')) return 4;
  if (defenderCls === 'armor' && attackerCls === 'mage') return 2;
  return 0;
}

const PLAYER_NAMES = ['Rowan', 'Sera', 'Tomas', 'Mira', 'Kellan', 'Odette'];
const PLAYER_CLASSES = ['blade', 'spear', 'archer', 'mage', 'healer', 'cavalry'];

export function makePlayerRoster() {
  return PLAYER_CLASSES.map((cls, i) => makeUnit(cls, 'player', PLAYER_NAMES[i], i));
}

export function makeUnit(cls, side, name, index = 0) {
  const base = CLASSES[cls];
  return {
    id: `${side}-${cls}-${index}`,
    cls,
    side,
    name: name || base.name,
    x: 0,
    y: 0,
    level: 1,
    xp: 0,
    hp: base.hp,
    maxHp: base.hp,
    atk: base.atk,
    def: base.def,
    res: base.res,
    spd: base.spd,
    skl: base.skl,
    luck: base.luck,
    cooldown: 0,
    skillArmed: false,
    bulwark: 0,
    acted: false,
    movedTiles: 0,
    kills: 0,
    alive: true,
  };
}

export function classOf(unit) {
  return CLASSES[unit.cls];
}

export function weaponOf(unit) {
  return WEAPONS[classOf(unit).weapon];
}

export const CLASS_ORDER = ['blade', 'spear', 'archer', 'mage', 'healer', 'cavalry', 'armor'];

// One-line class brief for cards and help: role, reach and skill.
export function describeClass(cls) {
  const c = CLASSES[cls];
  const range = c.minRange === c.maxRange ? `${c.maxRange}` : `${c.minRange}-${c.maxRange}`;
  return `${c.name} · move ${c.move} · range ${range} · ${c.skill.name}: ${c.skill.text}`;
}
