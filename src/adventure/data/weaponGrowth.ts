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
  // ── Tier 1 Pure-Utility Growth (4 weapons — ZERO damage compounding) ──────
  'chrono-shard': [
    { watch: { on: 'set' }, every: 3, max: 3, mods: { clockSlowPct: 5 }, look: 'Sets you make', gives: 'the clock runs 5% slower' },
  ],
  'crystal-orb': [
    { watch: { on: 'hintUsed' }, every: 3, max: 6, stat: { maxHints: 1 }, now: { do: 'hint', amount: 1 }, look: 'hints you use', gives: '+1 hint slot and +1 hint' },
  ],
  'life-vessel': [
    { watch: { on: 'set', test: 'fullHearts' }, every: 4, max: 5, now: { do: 'emptyHeart', amount: 1 }, look: 'Sets at full hearts', gives: '+1 max heart (it arrives empty)' },
  ],
  'wild-card': [
    { watch: trickOn('wild'), every: 5, max: 2, mods: { wildMax: 1 }, look: 'Wild cards you match', gives: '+1 max Wild card on the board at once' },
  ],

  // ── Tier 2 Tactical / Conditional / Engine-Builders (14 compounding engines) ─
  'war-drum': [
    {
      watch: { on: 'own' },
      stat: { power: 1, slam: 2 },
      compoundingMult: 1.1,
      softCap: GROWTH_SOFT_CAP,
      look: 'War Drum beat you hit',
      gives: '+1 Card Power on future beats, +2 slam, and ×1.10 compounding damage',
    },
  ],
  pinata: [
    {
      watch: { on: 'cardBroken' },
      stat: { bounty: 6 },
      compoundingMult: 1.1,
      softCap: GROWTH_SOFT_CAP,
      look: 'Piñata you break',
      gives: 'later Piñatas pay +6 more and ×1.10 compounding damage',
    },
  ],
  magnet: [
    {
      watch: trickOn('magnet'),
      every: 3,
      stat: { damage: 4 },
      mods: { magnetMarks: 1 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Magnet Sets',
      gives: '+4 Magnet damage, +1 extra Mark (up to 4), and ×1.15 compounding damage',
    },
  ],
  'bounty-poster': [
    {
      watch: { on: 'feat', name: 'posterDone' },
      stat: { damage: 2 },
      mods: { bountyCards: 1 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'poster you finish',
      gives: '+2 per Wanted card, +1 poster quota (up to 5), and ×1.15 compounding damage',
    },
  ],
  'mirror-shard': [
    {
      watch: { on: 'feat', name: 'doubleMirror' },
      stat: { damage: 3 },
      mods: { mirrorDepth: 1, mirrorSlotBonus: 1 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Set reusing 2+ spots',
      gives: '+3 Mirror damage, +1 extra permanent Board-Slot Power per reuse, +1 memory (up to 3), and ×1.15 compounding damage',
    },
  ],
  'odd-one-out': [
    {
      watch: trickOn('odd'),
      every: 2,
      stat: { damage: 3 },
      compoundingMult: 1.1,
      softCap: GROWTH_SOFT_CAP,
      look: 'Odd-One-Out Sets',
      gives: '+3 Odd-One-Out damage and ×1.10 compounding damage',
    },
  ],
  snowball: [
    {
      watch: { on: 'feat', name: 'fullSnowball' },
      stat: { max: 3 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Avalanche at max Snowball',
      gives: '+3 max stacks and permanent ×1.15 compounding damage (survives waves)',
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
      gives: '+5 Twin damage and ×1.10 compounding damage',
    },
  ],
  'tar-pit': [
    {
      watch: trickOn('tar'),
      every: 3,
      stat: { damage: 3 },
      mods: { tarRows: 1 },
      compoundingMult: 1.1,
      softCap: GROWTH_SOFT_CAP,
      look: 'Tar Pit Sets',
      gives: '+3 Tar Pit damage, spreads Sticky row (up to 3 rows), and ×1.10 compounding damage',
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
      gives: '+4 Tripwire & Revenge damage and ×1.15 compounding damage',
    },
  ],
  'seeker-lens': [
    {
      watch: { on: 'set', test: 'unhintedHoard' },
      every: 3,
      stat: { perHint: 0.5 },
      compoundingMult: 1.1,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'unhinted Sets holding 3+ hints',
      gives: '+0.5 damage per unspent hint and ×1.10 compounding damage',
    },
  ],
  'temporal-rift': [
    {
      watch: { on: 'weapon', kind: 'time' },
      every: 2,
      stat: { timeGainAmount: 0.5 },
      compoundingMult: 1.1,
      softCap: GROWTH_SOFT_CAP,
      look: 'time gains',
      gives: '+0.5s per time gain and ×1.10 compounding damage',
    },
  ],
  'catalyst-prism': [
    {
      watch: { on: 'set', test: 'rainbow' },
      stat: { strike: 5 },
      mods: { holoMultBonus: 0.05 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'Rainbow Set',
      gives: '+5 Rainbow damage, +0.05× per Holo card, and ×1.15 compounding damage',
    },
  ],
  'encore-mask': [
    {
      watch: { on: 'evolutionStart' },
      alsoWatch: [{ on: 'evolutionAscend' }, { on: 'evolutionEnd' }],
      stat: { damage: 4, bonus: 2 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'evolution ignition, Ascension, or finale',
      gives: '+4 Encore blast, +2 evolved Set damage, and ×1.15 compounding damage',
    },
  ],

  // ── Tier 3 High-Skill / High-Risk / Sacrifice Mastery Engines (14 compounding) ─
  decoy: [
    {
      watch: trickOn('decoy'),
      stat: { damage: 12 },
      compoundingMult: 1.2,
      softCap: GROWTH_SOFT_CAP,
      look: 'Decoy pair you catch',
      gives: '+12 Decoy damage and ×1.20 compounding damage',
    },
  ],
  'long-fuse': [
    {
      watch: trickOn('fuse'),
      stat: { damage: 6 },
      mods: { fuseHotMs: 500 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'hot Fuse matched',
      gives: '+6 Fuse damage, +0.5s hot window (up to +2s), and ×1.15 compounding damage',
    },
  ],
  'cursed-idol': [
    {
      watch: trickOn('curse'),
      stat: { damage: 5 },
      mods: { curseMultiplierBonus: 0.1 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'lifted Curse matched',
      gives: '+5 Curse damage, +0.10× on later Curses (up to +1.5×), and ×1.15 compounding damage',
    },
  ],
  'thorn-bush': [
    {
      watch: trickOn('thorn'),
      stat: { damage: 5 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Thorn cleared in time',
      gives: '+5 Thorn damage and ×1.15 compounding damage',
    },
  ],
  'hot-potato': [
    {
      watch: trickOn('potato'),
      stat: { damage: 5 },
      mods: { potatoFasterMs: 1000 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Hot Potato matched',
      gives: '+5 Potato damage, jumps 1s sooner (min 4s), and ×1.15 compounding damage',
    },
  ],
  tightrope: [
    {
      watch: { on: 'feat', name: 'tightropeStreak3' },
      stat: { damage: 4 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: '3 consecutive Tightrope Sets',
      gives: '+4 Tightrope damage and ×1.15 compounding damage',
    },
  ],
  'glass-sword': [
    {
      watch: { on: 'feat', name: 'unbrokenGlassSet' },
      every: 3,
      stat: { damage: 4 },
      mods: { glassSpares: 1 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Sets while Glass Sword is intact',
      gives: '+4 Glass damage, +1 shatter spare (up to 2), and ×1.15 compounding damage',
    },
  ],
  'devils-bargain': [
    {
      watch: { on: 'set', test: 'lowHearts' },
      every: 3,
      stat: { damage: 2 },
      compoundingMult: 1.15,
      softCap: GROWTH_SOFT_CAP,
      look: 'Sets at half Hearts or fewer',
      gives: '+2 damage per missing heart and ×1.15 compounding damage',
    },
  ],
  'collectors-album': [
    {
      watch: { on: 'feat', name: 'albumDone' },
      stat: { damage: 12 },
      now: { do: 'empowerSlots', amount: 2, target: 'matched' },
      compoundingMult: 1.2,
      softCap: GROWTH_SOFT_CAP,
      look: 'Album you complete',
      gives: '+12 next Album damage, +2 permanent Board-Slot Power on matched slots, and ×1.20 compounding damage',
    },
  ],
  'ice-block': [
    {
      watch: trickOn('ice'),
      stat: { damage: 12 },
      mods: { iceSetsLess: 1 },
      now: { do: 'freeze', ms: 2000 },
      compoundingMult: 1.2,
      softCap: GROWTH_SOFT_CAP,
      look: 'thawed Ice card matched',
      gives: '+12 thawed damage, freezes 2s, thaws 1 Set sooner (min 2), and ×1.20 compounding damage',
    },
  ],
  rust: [
    {
      watch: trickOn('rust'),
      stat: { gold: 8 },
      mods: { rustSetsLess: 1 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'Golden card matched',
      gives: '+8 Golden damage, turns golden 1 Set sooner (min 3), and ×1.15 compounding damage',
    },
  ],
  'greedy-chest': [
    {
      watch: { on: 'feat', name: 'fatChest' },
      stat: { start: 4, growth: 2 },
      compoundingMult: 1.2,
      softCap: GROWTH_SOFT_CAP,
      look: 'Chest opened after growing 3+ Sets',
      gives: '+4 Chest floor, +2 growth per Set, and ×1.20 compounding damage',
    },
  ],
  'chain-gang': [
    {
      watch: trickOn('chain'),
      stat: { damage: 5 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'Chained pair matched together',
      gives: '+5 Chain damage and ×1.15 compounding damage',
    },
  ],
  'fog-lantern': [
    {
      watch: { on: 'feat', name: 'fogMatched' },
      stat: { bonus: 4 },
      compoundingMult: 1.15,
      softCap: FAST_GROWTH_SOFT_CAP,
      look: 'Fog-lifted card matched',
      gives: '+4 Fog damage and ×1.15 compounding damage',
    },
  ],
};

/** Brief notes for weapons intentionally without separate in-fight growth tracks. */
export const NO_GROWTH: Record<string, string> = {
  'blast-powder': 'Reliable Tier 1 blast floor — evolutions drive its exponential scaling.',
  'flint-spark': 'Reliable Tier 1 fire floor — evolutions drive its exponential scaling.',
  'prismatic-ray': 'Reliable Tier 1 laser floor — evolutions carry its exponential scaling.',
  'chaos-shard': 'Reliable Tier 1 ricochet floor — evolutions carry its exponential scaling.',
  'echo-stone': 'Full-parity Echo Sets multiply your entire scaling belt — evolutions carry its scaling.',
  'chain-reaction': 'Double-Echo chains multiply every scaling engine on your belt.',
  'cascade-core': 'Echo-to-Fire bridge — evolutions drive its exponential scaling.',
  connector: 'Reliable Tier 1 link weaver — evolutions carry its exponential scaling.',
  'web-weaver': 'Opening wave links — evolutions carry its exponential scaling.',
  'echo-chamber': 'Link-to-Time bridge — evolutions carry its exponential scaling.',
  'neural-network': 'Branching link webs already scale geometrically with the board.',
  'field-stone': 'Pure board size from turn one — evolutions drive its scaling.',
  'growth-seed': 'Every growth already expands and adds Card Power to the board.',
  'clarity-lens': 'Pure board clarity utility — evolutions carry its scaling.',
  'rainbow-charm': 'Clean Rainbow floor — evolutions carry its Prism scaling.',
  'rally-horn': 'All-Bolt Rallies permanently add +8 Rally damage and ×1.20 compounding damage directly via its base rule.',
  'amplifier-coil': 'Doubled triggers naturally amplify every scaling engine on your belt.',
  'mending-charm': 'Pure heal & Overshield survival — evolutions carry its scaling.',
  'life-link': 'Wave Overshields and full-Heart pulses — evolutions carry its scaling.',
  'soul-harvest': 'Destruction heals scale with every blast on the belt.',
  'second-chance': 'Pure starting Graces cushion — evolutions carry its scaling.',
  'fortune-token': 'Pure Grace generator — evolutions carry its scaling.',
  'grace-conduit': 'Grace-to-laser retaliation — evolutions carry its scaling.',
  'chaos-conduit': 'Blast-to-Grace bridge — evolutions carry its scaling.',
  'fortunes-favor': 'Pure Gold card & coin economy — fuels coin-scaling builds & evolutions.',
  'fortunes-blessing': 'Gilded hints & coin economy — evolutions carry its scaling.',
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
