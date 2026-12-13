// Seeded RNG for Ember Banner: every hit, crit, level-up and procedural map
// draws from one mulberry32 stream, so a seed plus a list of player actions
// always replays the same battle. The stream state is a single integer the
// save file can carry.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    chance(percent) {
      return next() * 100 < percent;
    },
    percentile() {
      return 1 + Math.floor(next() * 100);
    },
    // A child stream seeded from this one plus a label, so map generation
    // and combat rolls never disturb each other's sequences.
    fork(label) {
      return makeRng((state ^ seedFromText(label)) >>> 0);
    },
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    shuffle(list) {
      const out = list.slice();
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    get state() {
      return state;
    },
    set state(value) {
      state = value >>> 0 || 1;
    },
  };
}

// A stable numeric seed from any string, so map names and skirmish codes
// ("ash-7") seed battles reproducibly.
export function seedFromText(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Roll a percentile check the way the forecast promised: the displayed hit
// chance is compared against one fresh draw, nothing hidden.
export function rollPercent(rng, percent) {
  return rng.next() * 100 < percent;
}
