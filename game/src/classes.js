// Unit classes, weapons, the weapon triangle, skills, bonds and tier-2
// promotions for Ember Banner. Nine field classes plus the boss: each has
// a distinct silhouette, move range, weapon reach and a cooldown skill,
// so a roster is a set of tools, not copies of the same soldier. At level
// 5 a hero may promote to a tier-2 class — stronger stats, a sharper
// skill, and a +5 crit mastery the forecast always prices in. Bonded
// pairs fight better shoulder to shoulder, and their bond deepens as
// they do.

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
  pegasus: {
    name: 'Pegasus Knight', glyph: 'P', weapon: 'lance', move: 6, minRange: 1, maxRange: 1,
    hp: 21, atk: 8, def: 4, res: 6, spd: 10, skl: 8, luck: 7,
    skill: { id: 'dive', name: 'Gale Dive', cooldown: 3, text: 'After moving 4+ tiles, next attack deals +5 and cannot be countered.' },
    growth: { hp: 60, atk: 50, def: 30, res: 45, spd: 65, skl: 55 },
  },
  darkmage: {
    name: 'Dark Mage', glyph: 'D', weapon: 'dark', move: 5, minRange: 1, maxRange: 2,
    hp: 20, atk: 10, def: 3, res: 8, spd: 6, skl: 7, luck: 4,
    skill: { id: 'drain', name: 'Hex Drain', cooldown: 3, text: 'Next hit heals you for half the damage dealt.' },
    growth: { hp: 55, atk: 70, def: 20, res: 60, spd: 40, skl: 45 },
  },
  boss: {
    name: 'Warlord', glyph: 'W', weapon: 'axe', move: 5, minRange: 1, maxRange: 1,
    hp: 36, atk: 11, def: 8, res: 5, spd: 6, skl: 9, luck: 5,
    skill: { id: 'bulwark', name: 'Bulwark', cooldown: 3, text: 'Gain +3 defence until your next turn.' },
    growth: { hp: 80, atk: 55, def: 55, res: 30, spd: 35, skl: 50 },
  },
  // Tier-2 promotions: reached at level 5 from the deploy screen. Each
  // keeps its weapon family, gains a stat package (PROMOTION_GAINS), a
  // stronger skill, and the tier-2 mastery (+5 crit, forecast-visible).
  swordmaster: {
    name: 'Swordmaster', glyph: 'B', weapon: 'sword', move: 6, minRange: 1, maxRange: 1, tier: 2, promotesFrom: 'blade',
    hp: 27, atk: 11, def: 7, res: 5, spd: 11, skl: 13, luck: 7,
    skill: { id: 'flurry', name: 'Ember Flurry', cooldown: 3, text: 'Next attack deals +6 damage and +20 crit.' },
    growth: { hp: 75, atk: 60, def: 40, res: 35, spd: 60, skl: 65 },
  },
  sentinel: {
    name: 'Sentinel', glyph: 'S', weapon: 'lance', move: 5, minRange: 1, maxRange: 1, tier: 2, promotesFrom: 'spear',
    hp: 30, atk: 11, def: 9, res: 5, spd: 8, skl: 11, luck: 6,
    skill: { id: 'phalanx', name: 'Phalanx', cooldown: 3, text: 'Next attack ignores terrain defence and deals +4.' },
    growth: { hp: 80, atk: 55, def: 50, res: 30, spd: 50, skl: 60 },
  },
  sniper: {
    name: 'Sniper', glyph: 'A', weapon: 'bow', move: 6, minRange: 2, maxRange: 2, tier: 2, promotesFrom: 'archer',
    hp: 25, atk: 11, def: 6, res: 5, spd: 11, skl: 15, luck: 8,
    skill: { id: 'deadeye', name: 'Deadeye', cooldown: 3, text: 'Next attack reaches 4 tiles, +15 hit, +20 crit.' },
    growth: { hp: 65, atk: 55, def: 35, res: 35, spd: 65, skl: 75 },
  },
  sage: {
    name: 'Sage', glyph: 'M', weapon: 'tome', move: 6, minRange: 1, maxRange: 2, tier: 2, promotesFrom: 'mage',
    hp: 24, atk: 12, def: 5, res: 10, spd: 10, skl: 11, luck: 7,
    skill: { id: 'inferno', name: 'Inferno', cooldown: 4, text: 'Next hit deals +3 and splashes 7 to foes beside the target.' },
    growth: { hp: 60, atk: 70, def: 25, res: 60, spd: 55, skl: 55 },
  },
  bishop: {
    name: 'Bishop', glyph: 'H', weapon: 'staff', move: 6, minRange: 1, maxRange: 2, tier: 2, promotesFrom: 'healer',
    hp: 25, atk: 10, def: 5, res: 11, spd: 10, skl: 11, luck: 9,
    skill: { id: 'radiance', name: 'Radiance', cooldown: 3, text: 'Next heal restores double and mends allies beside the target for 6.' },
    growth: { hp: 65, atk: 50, def: 30, res: 65, spd: 60, skl: 60 },
  },
  paladin: {
    name: 'Paladin', glyph: 'C', weapon: 'lance', move: 8, minRange: 1, maxRange: 1, tier: 2, promotesFrom: 'cavalry',
    hp: 30, atk: 11, def: 8, res: 6, spd: 12, skl: 10, luck: 6,
    skill: { id: 'crusade', name: 'Crusade Charge', cooldown: 3, text: 'After moving 3+ tiles, next attack deals +7 and heals you 4.' },
    growth: { hp: 75, atk: 55, def: 40, res: 30, spd: 65, skl: 50 },
  },
  general: {
    name: 'General', glyph: 'K', weapon: 'axe', move: 5, minRange: 1, maxRange: 1, tier: 2, promotesFrom: 'armor',
    hp: 35, atk: 12, def: 13, res: 5, spd: 5, skl: 9, luck: 5,
    skill: { id: 'aegis', name: 'Aegis', cooldown: 3, text: 'Gain +5 defence until your next turn.' },
    growth: { hp: 90, atk: 60, def: 70, res: 20, spd: 25, skl: 45 },
  },
  falcon: {
    name: 'Falcon Knight', glyph: 'P', weapon: 'lance', move: 7, minRange: 1, maxRange: 1, tier: 2, promotesFrom: 'pegasus',
    hp: 26, atk: 11, def: 6, res: 9, spd: 13, skl: 11, luck: 9,
    skill: { id: 'skyrend', name: 'Sky Rend', cooldown: 3, text: 'After moving 3+ tiles, next attack deals +8 and cannot be countered.' },
    growth: { hp: 65, atk: 55, def: 35, res: 50, spd: 70, skl: 60 },
  },
  sorcerer: {
    name: 'Sorcerer', glyph: 'D', weapon: 'dark', move: 6, minRange: 1, maxRange: 2, tier: 2, promotesFrom: 'darkmage',
    hp: 25, atk: 13, def: 5, res: 11, spd: 9, skl: 10, luck: 6,
    skill: { id: 'soulrend', name: 'Soul Rend', cooldown: 3, text: 'Next hit deals +3 and heals you for the full damage.' },
    growth: { hp: 60, atk: 75, def: 25, res: 65, spd: 45, skl: 50 },
  },
};

// Promotion: at PROMO_LEVEL a tier-1 hero may take their tier-2 class.
// The stat package below is added on top of whatever the hero has grown
// into; current HP rises by the HP gain so promotion never wounds.
export const PROMO_LEVEL = 5;
export const PROMOTIONS = {
  blade: 'swordmaster', spear: 'sentinel', archer: 'sniper', mage: 'sage',
  healer: 'bishop', cavalry: 'paladin', armor: 'general', pegasus: 'falcon',
  darkmage: 'sorcerer',
};
export const PROMOTION_GAINS = { hp: 5, atk: 3, def: 2, res: 2, spd: 3, skl: 3, luck: 2 };
export const TIER2_CRIT = 5;

export function baseClassOf(cls) {
  const c = CLASSES[cls];
  return c && c.promotesFrom ? c.promotesFrom : cls;
}

export function isTier2(unit) {
  return Boolean(unit && CLASSES[unit.cls] && CLASSES[unit.cls].tier === 2);
}

export function promotionFor(cls) {
  return PROMOTIONS[cls] || null;
}

export function canPromote(unit) {
  return Boolean(unit && unit.alive && unit.level >= PROMO_LEVEL && PROMOTIONS[unit.cls]);
}

// Promote in place: class, stat package, fresh skill, full skill charge.
// Returns {from, to} names for banners/logs, or null when not eligible.
export function promoteUnit(unit) {
  if (!canPromote(unit)) return null;
  const from = CLASSES[unit.cls].name;
  const to = PROMOTIONS[unit.cls];
  unit.cls = to;
  unit.maxHp += PROMOTION_GAINS.hp;
  unit.hp += PROMOTION_GAINS.hp;
  unit.atk += PROMOTION_GAINS.atk;
  unit.def += PROMOTION_GAINS.def;
  unit.res += PROMOTION_GAINS.res;
  unit.spd += PROMOTION_GAINS.spd;
  unit.skl += PROMOTION_GAINS.skl;
  unit.luck += PROMOTION_GAINS.luck;
  unit.cooldown = 0;
  unit.skillArmed = false;
  unit.promotionReady = false;
  unit.promoted = true;
  return { from, to: CLASSES[to].name, cls: to };
}

export const WEAPONS = {
  sword: { name: 'Ember Sword', might: 5, hit: 90, crit: 5 },
  lance: { name: 'Vale Lance', might: 6, hit: 85, crit: 3 },
  axe: { name: 'Ash Axe', might: 7, hit: 80, crit: 3 },
  bow: { name: 'Yew Bow', might: 5, hit: 90, crit: 5 },
  tome: { name: 'Cinder Tome', might: 6, hit: 85, crit: 5 },
  dark: { name: 'Umbral Hex', might: 7, hit: 82, crit: 10 },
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

// Spears are made to stop horses, bows punish riders — and bring down
// fliers hardest of all. Magic of either school cracks armor. Tier-2
// classes inherit their base class's effectiveness both ways, so a
// sniper still downs a falcon knight and a sorcerer still cracks a
// general; the forecast shows the same numbers either way.
export function effectivenessBonus(attackerCls, defenderCls) {
  const atk = baseClassOf(attackerCls);
  const def = baseClassOf(defenderCls);
  if (def === 'pegasus' && atk === 'archer') return 5;
  if (def === 'cavalry' && (atk === 'spear' || atk === 'archer')) return 4;
  if (def === 'armor' && (atk === 'mage' || atk === 'darkmage')) return 2;
  return 0;
}

// Fliers ignore terrain costs; tier-2 falcon knights fly the same way.
export function isFlier(cls) {
  return baseClassOf(cls) === 'pegasus';
}

// Siege craft: magic and heavy axes crack castle stone fastest. The
// wall forecast (rules.forecastBreakable) prices this in openly.
export function siegeBonus(cls) {
  const base = baseClassOf(cls);
  if (base === 'mage' || base === 'darkmage') return 4;
  if (base === 'armor') return 2;
  return 0;
}

// Bonded pairs: two heroes who fight better within 2 tiles of each other.
// Fighting side by side earns bond points; ranks C, B and A deepen the
// bonus. Any ally nearby grants a smaller support bonus on its own.
export const BOND_PAIRS = [
  ['Rowan', 'Sera'],
  ['Tomas', 'Mira'],
  ['Kellan', 'Odette'],
  ['Lira', 'Corin'],
];

export function bondPartner(name) {
  for (const [a, b] of BOND_PAIRS) {
    if (a === name) return b;
    if (b === name) return a;
  }
  return null;
}

export function bondKey(nameA, nameB) {
  return [nameA, nameB].sort().join('|');
}

export function bondRank(points) {
  if (points >= 30) return 'A';
  if (points >= 15) return 'B';
  if (points >= 5) return 'C';
  return null;
}

const PLAYER_NAMES = ['Rowan', 'Sera', 'Tomas', 'Mira', 'Kellan', 'Odette', 'Lira', 'Corin'];
const PLAYER_CLASSES = ['blade', 'spear', 'archer', 'mage', 'healer', 'cavalry', 'pegasus', 'darkmage'];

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
    phase2: false,
    escaped: false,
    promoted: Boolean(base.tier === 2),
    promotionReady: false,
    ambush: false,
  };
}

export function classOf(unit) {
  return CLASSES[unit.cls];
}

export function weaponOf(unit) {
  return WEAPONS[classOf(unit).weapon];
}

export const CLASS_ORDER = ['blade', 'spear', 'archer', 'mage', 'healer', 'cavalry', 'armor', 'pegasus', 'darkmage'];

// Magic strikes RES instead of DEF, whichever school casts it.
export function isMagicWeapon(weapon) {
  return weapon === 'tome' || weapon === 'dark';
}

// One-line class brief for cards and help: role, reach and skill.
export function describeClass(cls) {
  const c = CLASSES[cls];
  const range = c.minRange === c.maxRange ? `${c.maxRange}` : `${c.minRange}-${c.maxRange}`;
  return `${c.name} · move ${c.move} · range ${range} · ${c.skill.name}: ${c.skill.text}`;
}

// The tactical niche in a phrase, for deploy cards and help: what this
// class is for, and what it must fear.
export const CLASS_ROLES = {
  blade: 'Duelist — ripostes counters, fears lances',
  spear: 'Line-holder — pierces terrain defence, stops cavalry',
  archer: 'Sniper — range 2-3, brings down fliers, fears rain',
  mage: 'Artillery — splash damage, cracks armor via RES',
  healer: 'Medic — mends at range 2, must be guarded',
  cavalry: 'Shock rider — 7 move, charges for +4, fears spears',
  armor: 'Wall — huge DEF, slow, fears magic',
  pegasus: 'Flier — ignores terrain, dives uncountered, fears bows',
  darkmage: 'Hexer — high crit, drains HP back, cracks armor',
  boss: 'Warlord — enrages at half health and never retreats',
  swordmaster: 'Tier-2 duelist — Ember Flurry crits hard, fears lances',
  sentinel: 'Tier-2 line-holder — Phalanx shatters terrain defence',
  sniper: 'Tier-2 sniper — Deadeye reaches 4 tiles, downs fliers',
  sage: 'Tier-2 artillery — Inferno splashes 7, cracks stone and armor',
  bishop: 'Tier-2 medic — Radiance mends the whole knot of allies',
  paladin: 'Tier-2 rider — 8 move, Crusade Charge heals as it hits',
  general: 'Tier-2 wall — Aegis +5 defence, breaks gates, fears magic',
  falcon: 'Tier-2 flier — 7 move, Sky Rend dives uncountered for +8',
  sorcerer: 'Tier-2 hexer — Soul Rend drinks the full damage back',
};

export function roleOf(cls) {
  return CLASS_ROLES[cls] || '';
}

// Promotion card text for the deploy screen: what changes, in one line.
export function describePromotion(unit) {
  const to = promotionFor(unit.cls);
  if (!to) return isTier2(unit) ? `${CLASSES[unit.cls].name} · tier-2 master` : '';
  const target = CLASSES[to];
  if (!canPromote(unit)) return `Promotes to ${target.name} at Lv${PROMO_LEVEL}`;
  return `PROMOTE → ${target.name}: +${PROMOTION_GAINS.hp} HP +${PROMOTION_GAINS.atk} ATK, ${target.skill.name}, +${TIER2_CRIT} crit mastery`;
}
