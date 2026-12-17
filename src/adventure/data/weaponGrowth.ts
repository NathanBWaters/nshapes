/**
 * Weapon growth: playstyle-defining in-fight exponential progression tracks
 * (data/weaponGrowth.ts → engine/growth.ts, WeaponExplainer, HUD).
 *
 * Execution-difficulty correlation (Sakurai Risk & Reward):
 *  - Tier 1 Easy/Reliable floor & utility weapons stay clean & recognizable
 *    (zero compounding base-weapon mults; 4 pure-utility tracks only).
 *  - Tier 2 Tactical / Conditional / Engine-Builders gain uncapped steady
 *    compounding (`×1.10`–`×1.15`, plus second-order board/Holo/slot scaling).
 *  - Tier 3 Hard / High-Risk / Timing / Sacrifice weapons become flagship
 *    exponential engines (`×1.15`–`×1.30` uncapped compounding + escalating
 *    signature payoffs).
 */
import type { Modifiers, TrickKind } from '../rules/types';
import type { WeaponGrowthDef, WeaponGrowthSetTest, WeaponGrowthWatch } from '../types';

/** A Set counts as made "on a hint" when a hint was shown this recently */
export const HINTED_SET_MS = 12000;

/** What a Set has to be, beyond being a Set */
export type SetTest = WeaponGrowthSetTest;

export type GrowthWatch = WeaponGrowthWatch;

/** Modifier numbers a stack can add to */
export type GrowthMods = { [K in keyof Modifiers as Modifiers[K] extends number | undefined ? K : never]?: number };

export type GrowthDef = WeaponGrowthDef;

const trickOn = (kind: TrickKind): GrowthWatch => ({ on: 'trick', kind });

export const WEAPON_GROWTH: Record<string, GrowthDef[]> = {
  // ── Tier 1 Pure-Utility Growth (6 weapons — ZERO damage compounding) ──────
  'chrono-shard': [
    { watch: { on: 'set' }, every: 3, max: 3, mods: { clockSlowPct: 5 }, look: 'matches you make', gives: 'the clock runs 5% slower' },
  ],
  'crystal-orb': [
    { watch: { on: 'hintUsed' }, every: 3, max: 6, stat: { maxHints: 1 }, now: { do: 'hint', amount: 1 }, look: 'hints you use', gives: 'gain +1 max hint slot and a fresh hint' },
  ],
  'life-vessel': [
    { watch: { on: 'set', test: 'fullHearts' }, every: 4, max: 5, now: { do: 'emptyHeart', amount: 1 }, look: 'matches at full hearts', gives: 'gain +1 empty max heart' },
  ],
  'wild-card': [
    { watch: trickOn('wild'), every: 5, max: 2, mods: { wildMax: 1 }, look: 'Wild Cards you match', gives: 'allow 1 more Wild Card on the board at once' },
  ],
  'growth-seed': [
    {
      watch: { on: 'set', test: 'allCircle' },
      every: 3,
      unbroken: true,
      max: 3,
      stat: { boardGrowthChance: 10 },
      look: 'all-Circle matches in a row',
      gives: 'raise board-growth chance by +10%',
    },
  ],

  // ── Tier 2 Tactical / Conditional / Engine-Builders (14 uncapped scaling engines, ZERO soft caps) ─
  'war-drum': [
    {
      watch: { on: 'own' },
      every: 3,
      stat: { slam: 4 },
      compoundingMult: 1.1,
      look: 'War Drum beats you hit',
      gives: 'future War Drum hits deal +4 more damage and all matches hit 10% harder',
    },
  ],
  pinata: [
    {
      watch: { on: 'cardBroken' },
      every: 3,
      stat: { bounty: 6 },
      compoundingMult: 1.1,
      look: 'Piñatas or Sticky cards you break',
      gives: 'future Piñatas pay +6 more damage and all matches hit 10% harder',
    },
  ],
  magnet: [
    {
      watch: { on: 'feat', name: 'markMatched' },
      every: 5,
      mods: { magnetMarks: 1 },
      compoundingMult: 1.1,
      look: 'Marks you match',
      gives: 'leave +1 extra random Mark after each match (up to 4) and all matches hit 10% harder',
    },
  ],
  'bounty-poster': [
    {
      watch: { on: 'feat', name: 'posterDone' },
      every: 2,
      mods: { bountyCards: 1 },
      compoundingMult: 1.1,
      look: 'Wanted posters you finish',
      gives: 'next posters hold +1 extra Wanted card (up to 5) and all matches hit 10% harder',
    },
  ],
  'mirror-shard': [
    {
      watch: { on: 'feat', name: 'doubleMirror' },
      every: 2,
      mods: { mirrorSlotBonus: 1 },
      compoundingMult: 1.1,
      look: 'matches reusing 2+ spots',
      gives: 'reused spots gain +1 extra Board-Slot Power and all matches hit 10% harder',
    },
  ],
  'odd-one-out': [
    {
      watch: trickOn('odd'),
      every: 2,
      stat: { damage: 5 },
      compoundingMult: 1.1,
      look: 'Odd-One-Out matches',
      gives: 'Odd-One-Out hits deal +5 more damage and all matches hit 10% harder',
    },
  ],
  snowball: [
    {
      watch: { on: 'feat', name: 'snowballRoll5' },
      stat: { step: 0.5 },
      compoundingMult: 1.1,
      look: '5 Snowball stacks you reach',
      gives: 'Snowball gains +0.5 more damage per stack and all matches hit 10% harder',
    },
  ],
  'twin-seed': [
    {
      watch: trickOn('twin'),
      every: 3,
      stat: { damage: 5 },
      compoundingMult: 1.1,
      look: 'Twins you pop',
      gives: 'Twin pops deal +5 more damage and all matches hit 10% harder',
    },
  ],
  'tar-pit': [
    {
      watch: trickOn('tar'),
      every: 3,
      mods: { tarRows: 1 },
      compoundingMult: 1.1,
      look: 'Tar Pit matches',
      gives: 'turn 1 more row Sticky (up to 3) and all matches hit 10% harder',
    },
  ],
  'revenge-linker': [
    {
      watch: { on: 'trapDefused' },
      alsoWatch: [{ on: 'hurt' }],
      stat: { strike: 5 },
      compoundingMult: 1.15,
      look: 'trap defused or heart lost',
      gives: 'Tripwire and Revenge deal +5 more damage and all matches hit 15% harder',
    },
  ],
  'seeker-lens': [
    {
      watch: { on: 'set', test: 'unhintedHoard' },
      every: 4,
      stat: { perHint: 1 },
      compoundingMult: 1.1,
      look: 'unhinted matches holding 3+ hints',
      gives: 'each unspent hint adds +1 more damage and all matches hit 10% harder',
    },
  ],
  'temporal-rift': [
    {
      watch: { on: 'weapon', kind: 'time' },
      every: 3,
      stat: { timeGainAmount: 1 },
      compoundingMult: 1.1,
      look: 'time gains',
      gives: 'time gains add +1s more and all matches hit 10% harder',
    },
  ],
  'catalyst-prism': [
    {
      watch: { on: 'set', test: 'rainbow' },
      every: 3,
      stat: { strike: 5 },
      compoundingMult: 1.1,
      look: 'Rainbow Matches',
      gives: 'Rainbow Match hits deal +5 more damage and all matches hit 10% harder',
    },
  ],
  'encore-mask': [
    {
      watch: { on: 'evolutionStart' },
      alsoWatch: [{ on: 'evolutionAscend' }],
      stat: { damage: 4 },
      compoundingMult: 1.1,
      look: 'evolution you trigger or power up',
      gives: 'Encore blasts deal +4 more damage and all matches hit 10% harder',
    },
  ],

  // ── Tier 3 High-Skill / High-Risk / Sacrifice Mastery Engines (14 uncapped scaling engines, ZERO soft caps) ─
  decoy: [
    {
      watch: trickOn('decoy'),
      stat: { damage: 18 },
      compoundingMult: 1.3,
      look: 'Decoy pair you catch',
      gives: 'Decoy pairs deal +18 more damage and all matches hit 30% harder',
    },
  ],
  'long-fuse': [
    {
      watch: trickOn('fuse'),
      every: 2,
      stat: { damage: 8 },
      compoundingMult: 1.2,
      look: 'hot Fuses matched',
      gives: 'hot Fuses deal +8 more damage and all matches hit 20% harder',
    },
  ],
  'cursed-idol': [
    {
      watch: trickOn('curse'),
      every: 2,
      stat: { damage: 8 },
      compoundingMult: 1.25,
      look: 'lifted Curses matched',
      gives: 'lifted Curses deal +8 more damage and all matches hit 25% harder',
    },
  ],
  'thorn-bush': [
    {
      watch: trickOn('thorn'),
      every: 2,
      stat: { damage: 6 },
      compoundingMult: 1.2,
      look: 'Thorns cleared in time',
      gives: 'Thorn clears deal +6 more damage and all matches hit 20% harder',
    },
  ],
  'hot-potato': [
    {
      watch: trickOn('potato'),
      every: 2,
      stat: { damage: 6 },
      compoundingMult: 1.2,
      look: 'Hot Potatoes matched',
      gives: 'Hot Potato hits deal +6 more damage and all matches hit 20% harder',
    },
  ],
  tightrope: [
    {
      watch: { on: 'feat', name: 'tightropeStreak3' },
      every: 2,
      stat: { damage: 4 },
      compoundingMult: 1.15,
      look: '3-match Tightrope streaks',
      gives: 'Tightrope matches deal +4 more damage and all matches hit 15% harder',
    },
  ],
  'glass-sword': [
    {
      watch: { on: 'feat', name: 'unbrokenGlassSet' },
      every: 3,
      mods: { glassSpares: 1 },
      compoundingMult: 1.15,
      look: 'matches while Glass Sword is intact',
      gives: 'survive 1 shatter without breaking (up to 2) and all matches hit 15% harder',
    },
  ],
  'devils-bargain': [
    {
      watch: { on: 'set', test: 'lowHearts' },
      every: 3,
      stat: { damage: 4 },
      compoundingMult: 1.2,
      look: 'matches at half hearts or fewer',
      gives: 'each missing heart adds +4 more damage and all matches hit 20% harder',
    },
  ],
  'collectors-album': [
    {
      watch: { on: 'feat', name: 'albumDone' },
      now: { do: 'empowerSlots', amount: 3, target: 'matched' },
      compoundingMult: 1.3,
      look: 'Album you finish',
      gives: 'matched spots gain +3 permanent Board-Slot Power and all matches hit 30% harder',
    },
  ],
  'ice-block': [
    {
      watch: trickOn('ice'),
      every: 2,
      now: { do: 'freeze', ms: 2000 },
      compoundingMult: 1.25,
      look: 'thawed Ice cards matched',
      gives: 'freeze the clock and enemy for 2s and all matches hit 25% harder',
    },
  ],
  rust: [
    {
      watch: trickOn('rust'),
      every: 2,
      mods: { rustSetsLess: 1 },
      compoundingMult: 1.25,
      look: 'Golden cards matched',
      gives: 'cards turn golden 1 match sooner (down to 3 matches) and all matches hit 25% harder',
    },
  ],
  'greedy-chest': [
    {
      watch: { on: 'feat', name: 'fatChest' },
      stat: { start: 8 },
      compoundingMult: 1.25,
      look: 'Chest opened after growing 3+ matches',
      gives: 'raise the Chest starting damage by +8 and all matches hit 25% harder',
    },
  ],
  'chain-gang': [
    {
      watch: trickOn('chain'),
      every: 4,
      stat: { damage: 6 },
      compoundingMult: 1.15,
      look: 'Chained pairs matched together',
      gives: 'Chain Gang hits deal +6 more damage and all matches hit 15% harder',
    },
  ],
  'fog-lantern': [
    {
      watch: { on: 'feat', name: 'fogMatched' },
      every: 2,
      stat: { bonus: 5 },
      compoundingMult: 1.2,
      look: 'Fog cards matched after flipping',
      gives: 'flipped Fog cards deal +5 more damage and all matches hit 20% harder',
    },
  ],
  'card-lasso': [
    {
      watch: trickOn('lasso'),
      every: 6,
      stat: { perCard: 0.5 },
      compoundingMult: 1.1,
      look: 'Card Lasso boxes landed',
      gives: 'Card Lasso adds +0.5 more base damage per boxed card and all matches hit 10% harder',
    },
  ],
  'bowling-ball': [
    {
      watch: { on: 'feat', name: 'bowlingStrike' },
      every: 2,
      stat: { damage: 2 },
      compoundingMult: 1.15,
      look: 'Bowling Ball 3-in-line Strikes',
      gives: 'Bowling Ball deals +2 more pin damage and all matches hit 15% harder',
    },
  ],
  'board-pendulum': [
    {
      watch: { on: 'feat', name: 'pendulumSwing' },
      every: 3,
      stat: { damage: 3 },
      compoundingMult: 1.15,
      look: 'pairs of Pendulum swings',
      gives: 'Pendulum adds +3 more damage per swing and all matches hit 15% harder',
    },
  ],
  'long-shot': [
    {
      watch: trickOn('long_shot'),
      every: 6,
      stat: { basePct: 5 },
      compoundingMult: 1.1,
      look: 'Long Shot non-touching matches',
      gives: 'Long Shot adds +5% base spacing bonus and all matches hit 10% harder',
    },
  ],
  'bingo-card': [
    {
      watch: { on: 'feat', name: 'bingoLine' },
      every: 4,
      stat: { damage: 4 },
      compoundingMult: 1.15,
      look: 'BINGO lines completed',
      gives: 'BINGO blasts deal +4 more damage and all matches hit 15% harder',
    },
  ],
  'trash-compactor': [
    {
      watch: { on: 'feat', name: 'compactorSlam' },
      every: 2,
      stat: { slam: 6 },
      compoundingMult: 1.2,
      look: 'Compactor Slam Board Wipes',
      gives: 'Compactor Slam deals +6 more damage and all matches hit 20% harder',
    },
  ],
  'giant-card': [
    {
      watch: trickOn('giant_card'),
      every: 5,
      mods: { giantCardBonusMult: 0.1 },
      compoundingMult: 1.15,
      look: 'Giant Cards matched',
      gives: 'Giant Card adds +0.1× more bonus and all matches hit 15% harder',
    },
  ],
  'paint-roller': [
    {
      watch: { on: 'feat', name: 'paintSplash' },
      every: 6,
      stat: { power: 1 },
      compoundingMult: 1.1,
      look: 'Paint Roller color splashes',
      gives: 'Paint Roller splashes +1 more temporary Card Power and all matches hit 10% harder',
    },
  ],
  'polar-opposites': [
    {
      watch: trickOn('polar_opposites'),
      every: 4,
      stat: { mult: 0.15 },
      compoundingMult: 1.15,
      look: 'Polar Opposites matches',
      gives: 'Polar Opposites adds +0.15× more bonus and all matches hit 15% harder',
    },
  ],
  'golden-goose': [
    {
      watch: { on: 'feat', name: 'gooseHatch' },
      every: 3,
      stat: { coins: 2 },
      compoundingMult: 1.2,
      look: 'Golden Egg hatches while untouched',
      gives: 'hatched Gold cards hold +2 more coins and all matches hit 20% harder',
    },
  ],
};

/** Brief notes for weapons intentionally without separate in-fight growth tracks. */
export const NO_GROWTH: Record<string, string> = {
  'blast-powder': 'All-Circle spatial blast hunt — leveling raises blast odds up to 90% and evolutions drive late scaling.',
  'flint-spark': 'All-Orange wildfire hunt — leveling raises ignition odds up to 90% and evolutions drive late scaling.',
  'prismatic-ray': 'Reliable Tier 1 laser floor — evolutions carry its scaling.',
  'chaos-shard': 'Reliable Tier 1 ricochet floor — evolutions carry its scaling.',
  'echo-stone': 'Full-parity Echo Matches multiply your entire belt — evolutions carry its scaling.',
  'chain-reaction': 'Double-Echo chains multiply every engine on your belt.',
  'cascade-core': 'Echo-to-Fire bridge — evolutions drive its scaling.',
  connector: 'Reliable Tier 1 link weaver — evolutions carry its scaling.',
  'web-weaver': 'Opening wave links — evolutions carry its scaling.',
  'echo-chamber': 'Link-to-Time bridge — evolutions carry its scaling.',
  'neural-network': 'Branching link webs already scale naturally with the board.',
  'field-stone': 'Pure board size from turn one — evolutions drive its scaling.',
  'clarity-lens': 'Pure board clarity utility — evolutions carry its scaling.',
  'rainbow-charm': 'Clean Rainbow floor — evolutions carry its Prism scaling.',
  'rally-horn': 'All-Bolt Rallies permanently add +10 Rally damage and +25% future match damage directly via its base rule.',
  'amplifier-coil': 'Doubled triggers naturally amplify every engine on your belt.',
  'mending-charm': 'Pure heal & Overshield survival — evolutions carry its scaling.',
  'life-link': 'Wave Overshields, full-heart blasts, and hurt payback — evolutions carry its scaling.',
  'soul-harvest': 'Destruction heals scale with every blast on the belt.',
  'fortunes-favor': 'Pure Gold card & coin economy — fuels coin-scaling builds & evolutions.',
  'fortunes-blessing': 'Wave Gold cards and Coins-to-Hints economy — evolutions carry its scaling.',
  'time-drop': 'Reliable clock refills and Time Surge damage on overflow or untimed fights — evolutions carry its scaling.',
  understudy: 'Copies your left weapon at the higher of both levels.',
  'falling-tiles': 'Gravity drops stack temporary Card Power on falling cards every match — evolutions drive its scaling.',
  'neat-freak': 'Auto-sorts the board and boosts touching clusters — evolutions carry its scaling.',
  'keystone-crown': 'Pure scanning aid with zero bonus damage — evolutions open utility & synergy paths.',
};

// ─── Stacks ─────────────────────────────────────────────────────────────────

/** One growth track of one held weapon. */
export interface GrowthTrack {
  stacks: number;
  /** Events counted toward the next stack (for `every`) */
  progress: number;
}
/** Keyed `${weaponId}#${index into WEAPON_GROWTH[weaponId]}` */
export type GrowthState = Readonly<Record<string, GrowthTrack>>;

export const growthKey = (weaponId: string, index: number) => `${weaponId}#${index}`;

/** What this weapon's stacks add to its own numbers right now. */
export const growthStatBonus = (growth: GrowthState, weaponId: string): Record<string, number> => {
  const out: Record<string, number> = {};
  (WEAPON_GROWTH[weaponId] ?? []).forEach((def, i) => {
    const stacks = growth[growthKey(weaponId, i)]?.stacks ?? 0;
    if (!stacks || !def.stat) return;
    for (const [k, add] of Object.entries(def.stat)) out[k] = (out[k] ?? 0) + add * stacks;
  });
  return out;
};

const EMPTY_GROWTH_MODIFIERS: Modifiers = Object.freeze({});
const growthModifiersCache = new WeakMap<GrowthState, Modifiers>();

/** Standing modifiers from every stack held (WeakMap-memoized per immutable GrowthState ref). */
export const growthModifiers = (growth: GrowthState): Modifiers => {
  const cached = growthModifiersCache.get(growth);
  if (cached) return cached;
  let out: Record<string, number> | null = null;
  for (const key in growth) {
    const track = growth[key];
    if (!track || !track.stacks) continue;
    const hashIdx = key.indexOf('#');
    const id = hashIdx >= 0 ? key.slice(0, hashIdx) : key;
    const index = hashIdx >= 0 ? Number(key.slice(hashIdx + 1)) : 0;
    const mods = WEAPON_GROWTH[id]?.[index]?.mods;
    if (!mods) continue;
    if (!out) out = {};
    for (const k in mods) {
      const add = mods[k as keyof typeof mods];
      if (add !== undefined) out[k] = (out[k] ?? 0) + (add as number) * track.stacks;
    }
  }
  const result = out ? (out as Modifiers) : EMPTY_GROWTH_MODIFIERS;
  growthModifiersCache.set(growth, result);
  return result;
};

/** Stacks a weapon holds across all its tracks (the number on its belt badge). */
export const growthStacks = (growth: GrowthState, weaponId: string): number =>
  (WEAPON_GROWTH[weaponId] ?? []).reduce((sum, _def, i) => sum + (growth[growthKey(weaponId, i)]?.stacks ?? 0), 0);

// ─── Wording ────────────────────────────────────────────────────────────────

/** "Every 3 matches you make: the clock runs 5% slower (up to 3 times)." */
export const growthText = (def: GrowthDef): string => {
  const count = def.every && def.every > 1 ? `Every ${def.every} ${def.look}` : `Every ${def.look}`;
  const chance = def.chance && def.chance < 100 ? ` has a ${def.chance}% chance to count` : '';
  const limit = def.max ? `up to ${def.max} times` : 'no limit';
  return chance ? `${count}${chance}: ${def.gives} (${limit}).` : `${count}: ${def.gives} (${limit}).`;
};
