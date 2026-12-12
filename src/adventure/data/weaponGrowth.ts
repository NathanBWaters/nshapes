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

const GROWTH_SOFT_CAP = { at: 3, slope: 0.25 } as const;
const FAST_GROWTH_SOFT_CAP = { at: 2, slope: 0.2 } as const;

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
  'fortune-token': [
    {
      watch: { on: 'set', test: 'allDiffColor' },
      every: 3,
      unbroken: true,
      max: 4,
      stat: { graceGainChance: 10 },
      look: 'Rainbow Matches in a row',
      gives: 'raise Grace chance by +10%',
    },
  ],

  // ── Tier 2 Tactical / Conditional / Engine-Builders (14 scaling engines) ─
  'war-drum': [
    {
      watch: { on: 'own' },
      stat: { slam: 3 },
      compoundingMult: 1.1,
      softCap: GROWTH_SOFT_CAP,
      look: 'War Drum beat you hit',
      gives: 'future War Drum hits deal +3 more damage and all matches hit 10% harder',
    },
  ],
  pinata: [
    {
      watch: { on: 'cardBroken' },
      stat: { bounty: 6 },
      compoundingMult: 1.1,
      softCap: GROWTH_SOFT_CAP,
      look: 'Piñata you crack',
      gives: 'future Piñatas pay +6 more damage and all matches hit 10% harder',
    },
  ],
  magnet: [
    {
      watch: { on: 'feat', name: 'markMatched' },
      every: 3,
      mods: { magnetMarks: 1 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Marks you match',
      gives: 'leave +1 extra random Mark after each match (up to 4) and all matches hit 15% harder',
    },
  ],
  'bounty-poster': [
    {
      watch: { on: 'feat', name: 'posterDone' },
      mods: { bountyCards: 1 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Wanted poster you finish',
      gives: 'next posters hold +1 extra Wanted match (up to 5) and all matches hit 15% harder',
    },
  ],
  'mirror-shard': [
    {
      watch: { on: 'feat', name: 'doubleMirror' },
      mods: { mirrorSlotBonus: 1 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'match reusing 2+ spots',
      gives: 'reused spots gain +1 extra Board-Slot Power and all matches hit 15% harder',
    },
  ],
  'odd-one-out': [
    {
      watch: trickOn('odd'),
      every: 2,
      stat: { damage: 3 },
      compoundingMult: 1.1,
      softCap: GROWTH_SOFT_CAP,
      look: 'Odd-One-Out matches',
      gives: 'Odd-One-Out hits deal +3 more damage and all matches hit 10% harder',
    },
  ],
  snowball: [
    {
      watch: { on: 'feat', name: 'snowballRoll5' },
      stat: { step: 0.25 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: '5 Snowball stacks you reach',
      gives: 'Snowball gains +0.25 more damage per stack and all matches hit 15% harder',
    },
  ],
  'twin-seed': [
    {
      watch: trickOn('twin'),
      every: 2,
      stat: { damage: 5 },
      compoundingMult: 1.1,
      softCap: GROWTH_SOFT_CAP,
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
      softCap: GROWTH_SOFT_CAP,
      look: 'Tar Pit matches',
      gives: 'turn 1 more row Sticky (up to 3) and all matches hit 10% harder',
    },
  ],
  'revenge-linker': [
    {
      watch: { on: 'trapDefused' },
      alsoWatch: [{ on: 'hurt' }],
      stat: { strike: 4 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'trap defused or heart lost',
      gives: 'Tripwire and Revenge deal +4 more damage and all matches hit 15% harder',
    },
  ],
  'seeker-lens': [
    {
      watch: { on: 'set', test: 'unhintedHoard' },
      every: 3,
      stat: { perHint: 1 },
      compoundingMult: 1.1,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'unhinted matches holding 3+ hints',
      gives: 'each unspent hint adds +1 more damage and all matches hit 10% harder',
    },
  ],
  'temporal-rift': [
    {
      watch: { on: 'weapon', kind: 'time' },
      every: 2,
      stat: { timeGainAmount: 1 },
      compoundingMult: 1.1,
      softCap: GROWTH_SOFT_CAP,
      look: 'time gains',
      gives: 'time gains add +1s more and all matches hit 10% harder',
    },
  ],
  'catalyst-prism': [
    {
      watch: { on: 'set', test: 'rainbow' },
      stat: { strike: 5 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'Rainbow Match',
      gives: 'Rainbow Match hits deal +5 more damage and all matches hit 15% harder',
    },
  ],
  'encore-mask': [
    {
      watch: { on: 'evolutionStart' },
      alsoWatch: [{ on: 'evolutionAscend' }],
      stat: { damage: 4 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'evolution you trigger or power up',
      gives: 'Encore blasts deal +4 more damage and all matches hit 15% harder',
    },
  ],

  // ── Tier 3 High-Skill / High-Risk / Sacrifice Mastery Engines (14 scaling) ─
  decoy: [
    {
      watch: trickOn('decoy'),
      stat: { damage: 12 },
      compoundingMult: 1.2,
      softCap: GROWTH_SOFT_CAP,
      look: 'Decoy pair you catch',
      gives: 'Decoy pairs deal +12 more damage and all matches hit 20% harder',
    },
  ],
  'long-fuse': [
    {
      watch: trickOn('fuse'),
      stat: { damage: 6 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'hot Fuse matched',
      gives: 'hot Fuses deal +6 more damage and all matches hit 15% harder',
    },
  ],
  'cursed-idol': [
    {
      watch: trickOn('curse'),
      stat: { damage: 6 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'lifted Curse matched',
      gives: 'lifted Curses deal +6 more damage and all matches hit 15% harder',
    },
  ],
  'thorn-bush': [
    {
      watch: trickOn('thorn'),
      stat: { damage: 5 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Thorn cleared in time',
      gives: 'Thorn clears deal +5 more damage and all matches hit 15% harder',
    },
  ],
  'hot-potato': [
    {
      watch: trickOn('potato'),
      stat: { damage: 6 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Hot Potato matched',
      gives: 'Hot Potato hits deal +6 more damage and all matches hit 15% harder',
    },
  ],
  tightrope: [
    {
      watch: { on: 'feat', name: 'tightropeStreak3' },
      stat: { damage: 4 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: '3 Tightrope matches in a row',
      gives: 'Tightrope matches deal +4 more damage and all matches hit 15% harder',
    },
  ],
  'glass-sword': [
    {
      watch: { on: 'feat', name: 'unbrokenGlassSet' },
      every: 3,
      mods: { glassSpares: 1 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'matches while Glass Sword is intact',
      gives: 'survive 1 shatter without breaking (up to 2) and all matches hit 15% harder',
    },
  ],
  'devils-bargain': [
    {
      watch: { on: 'set', test: 'lowHearts' },
      every: 3,
      stat: { damage: 2 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'matches at half hearts or fewer',
      gives: 'each missing heart adds +2 more damage and all matches hit 15% harder',
    },
  ],
  'collectors-album': [
    {
      watch: { on: 'feat', name: 'albumDone' },
      now: { do: 'empowerSlots', amount: 2, target: 'matched' },
      compoundingMult: 1.2,
      softCap: GROWTH_SOFT_CAP,
      look: 'Album you finish',
      gives: 'matched spots gain +2 permanent Board-Slot Power and all matches hit 20% harder',
    },
  ],
  'ice-block': [
    {
      watch: trickOn('ice'),
      now: { do: 'freeze', ms: 2000 },
      compoundingMult: 1.2,
      softCap: GROWTH_SOFT_CAP,
      look: 'thawed Ice card matched',
      gives: 'freeze the clock and enemy for 2s and all matches hit 20% harder',
    },
  ],
  rust: [
    {
      watch: trickOn('rust'),
      mods: { rustSetsLess: 1 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'Golden card matched',
      gives: 'cards turn golden 1 match sooner (down to 3 matches) and all matches hit 15% harder',
    },
  ],
  'greedy-chest': [
    {
      watch: { on: 'feat', name: 'fatChest' },
      stat: { start: 4 },
      compoundingMult: 1.2,
      softCap: GROWTH_SOFT_CAP,
      look: 'Chest opened after growing 3+ matches',
      gives: 'raise the Chest starting damage by +4 and all matches hit 20% harder',
    },
  ],
  'chain-gang': [
    {
      watch: trickOn('chain'),
      stat: { damage: 5 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'Chained pair matched together',
      gives: 'Chain Gang hits deal +5 more damage and all matches hit 15% harder',
    },
  ],
  'fog-lantern': [
    {
      watch: { on: 'feat', name: 'fogMatched' },
      stat: { bonus: 4 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'Fog card matched after flipping',
      gives: 'flipped Fog cards deal +4 more damage and all matches hit 15% harder',
    },
  ],
};

/** Brief notes for weapons intentionally without separate in-fight growth tracks. */
export const NO_GROWTH: Record<string, string> = {
  'blast-powder': 'Reliable Tier 1 blast floor — evolutions drive its scaling.',
  'flint-spark': 'Reliable Tier 1 fire floor — evolutions drive its scaling.',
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
  'rally-horn': 'All-Bolt Rallies permanently add +8 Rally damage and +20% future match damage directly via its base rule.',
  'amplifier-coil': 'Doubled triggers naturally amplify every engine on your belt.',
  'mending-charm': 'Pure heal & Overshield survival — evolutions carry its scaling.',
  'life-link': 'Wave Overshields, full-heart blasts, and hurt payback — evolutions carry its scaling.',
  'soul-harvest': 'Destruction heals scale with every blast on the belt.',
  'second-chance': 'Hoarding Graces directly fuels match damage — spend them to survive or stack them for power.',
  'grace-conduit': 'Grace-to-laser retaliation — evolutions carry its scaling.',
  'chaos-conduit': 'Blast-to-Grace bridge — evolutions carry its scaling.',
  'fortunes-favor': 'Pure Gold card & coin economy — fuels coin-scaling builds & evolutions.',
  'fortunes-blessing': 'Wave Gold cards and Coins-to-Hints economy — evolutions carry its scaling.',
  'time-drop': 'Reliable clock & evolution charge refills — evolutions carry its scaling.',
  understudy: 'Copies your left weapon at the higher of both levels.',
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

/** Standing modifiers from every stack held. */
export const growthModifiers = (growth: GrowthState): Modifiers => {
  const out: Record<string, number> = {};
  for (const [key, track] of Object.entries(growth)) {
    if (!track.stacks) continue;
    const [id, index] = key.split('#');
    const def = WEAPON_GROWTH[id]?.[Number(index)];
    for (const [k, add] of Object.entries(def?.mods ?? {})) out[k] = (out[k] ?? 0) + (add as number) * track.stacks;
  }
  return out as Modifiers;
};

/** Stacks a weapon holds across all its tracks (the number on its belt badge). */
export const growthStacks = (growth: GrowthState, weaponId: string): number =>
  (WEAPON_GROWTH[weaponId] ?? []).reduce((sum, _def, i) => sum + (growth[growthKey(weaponId, i)]?.stacks ?? 0), 0);

// ─── Wording ────────────────────────────────────────────────────────────────

/** "Every 3 Sets you make: the clock runs 5% slower (up to 5 times)." */
export const growthText = (def: GrowthDef): string => {
  const count = def.every && def.every > 1 ? `Every ${def.every} ${def.look}` : `Every ${def.look}`;
  const chance = def.chance && def.chance < 100 ? ` has a ${def.chance}% chance to count` : '';
  const limit = def.max ? `up to ${def.max} times` : 'no limit';
  return chance ? `${count}${chance}: ${def.gives} (${limit}).` : `${count}: ${def.gives} (${limit}).`;
};
