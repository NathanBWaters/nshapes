/**
 * Weapon growth: concise, playstyle-defining in-fight progression tracks
 * (data/weaponGrowth.ts → engine/growth.ts, WeaponExplainer, HUD).
 *
 * Noisy passive "+1% / +2% / +3%" filler tracks are intentionally pruned so
 * weapon cards stay punchy and readable in 2 seconds; evolutions and base
 * scaling rules carry build identity, while only iconic trick/tempo weapons
 * that genuinely reshape their own board loop keep a crisp growth line.
 */
import type { Effect, Modifiers, TrickKind, WeaponTriggerKind } from '../rules/types';

/** A Set counts as made "on a hint" when a hint was shown this recently */
export const HINTED_SET_MS = 12000;

/** What a Set has to be, beyond being a Set */
export type SetTest =
  /** Made while at full hearts */
  | 'fullHearts'
  /** All one color, and so was the Set before it, in the same color */
  | 'sameColorAgain'
  /** Uses at least two of the board's four corner cards */
  | 'corners'
  /** Has a 1, a 2 and a 3 */
  | 'oneTwoThree'
  /** Made on a hint (a card of it was pointed out) */
  | 'hinted'
  | 'rainbow';

export type GrowthWatch =
  | { on: 'set'; test?: SetTest }
  /** A wrong Set (with `allRed`: all three cards red) */
  | { on: 'mistake'; allRed?: boolean }
  | { on: 'weapon'; kind: WeaponTriggerKind }
  | { on: 'trick'; kind: TrickKind }
  /** One of this weapon's own rules fired (the Rally, the Clarity, the War Drum…) */
  | { on: 'own' }
  /** A doubled weapon trigger landed */
  | { on: 'doubled' }
  /** Something a trick weapon pulled off (engine/gear.ts): a finished poster, a full Snowball, a big chest… */
  | { on: 'feat'; name: 'posterDone' | 'doubleMirror' | 'fullSnowball' | 'albumDone' | 'lastHeart' }
  | { on: 'healed' | 'hurt' | 'hintUsed' | 'graceUsed' | 'cardBurned' | 'linkDestroyed' | 'cardBroken' | 'evolutionEnd' };

/** Modifier numbers a stack can add to */
export type GrowthMods = { [K in keyof Modifiers as Modifiers[K] extends number | undefined ? K : never]?: number };

export interface GrowthDef {
  watch: GrowthWatch;
  /** This many of them make one stack (default 1) */
  every?: number;
  /** With `every`: the count starts over when a Set fails the test */
  unbroken?: boolean;
  /** % chance that one of them counts (default 100) */
  chance?: number;
  /** Most stacks (default: no limit) */
  max?: number;
  /** What ONE stack adds: to the weapon's own numbers (data/weaponStats.ts keys) and to standing modifiers */
  stat?: Record<string, number>;
  mods?: GrowthMods;
  /** Done once each time a stack is gained */
  now?: Effect;
  /**
   * A stack makes something MORE LIKELY: each stack adds `pct`% chance that,
   * whenever `on` happens, `effect` happens too.
   */
  proc?: { on: GrowthWatch; pct: number; effect: Effect };
  /** What to look for, as "Every …" (the count and chance are written in front of it) */
  look: string;
  /** What a stack gives, in a few words */
  gives: string;
}

const trickOn = (kind: TrickKind): GrowthWatch => ({ on: 'trick', kind });

export const WEAPON_GROWTH: Record<string, GrowthDef[]> = {
  // ── Tempo & Utility Snowballers ───────────────────────────────────────────
  'chrono-shard': [
    { watch: { on: 'set' }, every: 3, max: 5, mods: { clockSlowPct: 5 }, look: 'Sets you make', gives: 'the clock runs 5% slower' },
  ],
  'crystal-orb': [
    { watch: { on: 'hintUsed' }, every: 3, max: 3, stat: { maxHints: 1 }, now: { do: 'hint', amount: 1 }, look: 'hints you use', gives: '+1 hint slot and +1 hint' },
  ],
  'life-vessel': [
    { watch: { on: 'set', test: 'fullHearts' }, every: 4, max: 3, now: { do: 'emptyHeart', amount: 1 }, look: 'Sets at full hearts', gives: '+1 max heart (it arrives empty)' },
  ],
  'oracle-eye': [
    { watch: { on: 'set', test: 'hinted' }, max: 6, stat: { refund: 0.25 }, look: 'hinted Set', gives: 'hinted Sets refund +0.25s more on the clock' },
  ],
  pinata: [
    { watch: { on: 'cardBroken' }, max: 8, stat: { bounty: 4 }, look: 'Piñata you break', gives: 'later Piñatas pay +4 more' },
  ],

  // ── Tricks: each one deepens its own board game ───────────────────────────
  magnet: [
    { watch: trickOn('magnet'), chance: 25, max: 3, mods: { magnetMarks: 1 }, look: 'Magnet Set', gives: '+1 extra marked card' },
  ],
  'bounty-poster': [
    { watch: { on: 'feat', name: 'posterDone' }, max: 3, stat: { damage: 1 }, mods: { bountyCards: 1 }, look: 'poster you finish', gives: 'next poster wants +1 card and pays +1 more each' },
  ],
  'mirror-shard': [
    { watch: { on: 'feat', name: 'doubleMirror' }, max: 2, stat: { damage: 2 }, mods: { mirrorDepth: 1 }, look: 'Set reusing 2 spots', gives: 'remembers 1 Set further back and pays +2' },
  ],
  snowball: [
    { watch: { on: 'feat', name: 'fullSnowball' }, max: 2, stat: { max: 1 }, look: 'time Snowball maxes out', gives: '+1 max stack' },
  ],
  'collectors-album': [
    { watch: { on: 'feat', name: 'albumDone' }, stat: { damage: 6 }, now: { do: 'empowerBoard', amount: 1 }, look: 'Album you complete', gives: 'current board cards +1 and next Album +6' },
  ],
  'wild-card': [
    { watch: trickOn('wild'), every: 5, max: 1, mods: { wildMax: 1 }, look: 'Wild cards you match', gives: 'up to 2 Wild cards on the board at once' },
  ],
  'glass-sword': [
    { watch: { on: 'set' }, every: 6, max: 2, mods: { glassSpares: 1 }, look: 'Sets you make', gives: 'survives 1 extra shatter' },
  ],
  'cursed-idol': [
    { watch: trickOn('curse'), max: 2, stat: { damage: 4 }, mods: { curseMultiplierBonus: 0.1 }, look: 'lifted Curse matched', gives: '+4 damage and +0.1× on later Curses' },
  ],
  rust: [
    { watch: trickOn('rust'), max: 2, mods: { rustSetsLess: 1 }, look: 'Golden card matched', gives: 'cards turn golden 1 Set sooner' },
  ],
  'tar-pit': [
    { watch: trickOn('tar'), every: 6, max: 2, mods: { tarRows: 1 }, look: 'Tar Pit Sets', gives: 'the Sticky row spreads to 1 more row' },
  ],
  'long-fuse': [
    { watch: trickOn('fuse'), max: 4, mods: { fuseHotMs: 1000 }, look: 'hot Fuse matched', gives: 'hot Fuse window lasts +1s longer' },
  ],
  'ice-block': [
    { watch: trickOn('ice'), max: 2, mods: { iceSetsLess: 1 }, now: { do: 'freeze', ms: 2000 }, look: 'thawed Ice card matched', gives: 'freezes clock 2s and thaws 1 Set sooner' },
  ],
  'greedy-chest': [
    { watch: trickOn('chest'), max: 3, stat: { start: 2 }, look: 'Chest you open', gives: 'Chest floor rises by +2' },
  ],
  tightrope: [
    { watch: trickOn('tightrope'), every: 4, max: 4, stat: { damage: 2 }, mods: { offRopeBonus: 0.05 }, look: 'Tightrope Sets', gives: 'Rope Sets +2 and stepping off costs 5% less' },
  ],
  'hot-potato': [
    { watch: trickOn('potato'), max: 4, stat: { damage: 2 }, mods: { potatoFasterMs: 1500 }, look: 'Hot Potato matched', gives: '+2 damage and jumps 1.5s sooner' },
  ],
};

/** Brief notes for weapons intentionally without separate in-fight growth tracks. */
export const NO_GROWTH: Record<string, string> = {
  'blast-powder': 'Blast explosions and evolutions drive its scaling.',
  'flint-spark': 'Fire waves and evolutions drive its scaling.',
  'prismatic-ray': 'Laser sweeps and evolutions carry its power.',
  'chaos-shard': 'Ricochet chains and evolutions carry its power.',
  'echo-stone': 'Full-parity Echo Sets and evolutions carry its power.',
  'chain-reaction': 'Double-Echo chains scale with every Echo weapon.',
  'temporal-rift': 'Clock echoes and evolutions carry its power.',
  'cascade-core': 'Fire-to-Echo cascades drive its scaling.',
  'connector': 'Board links and evolutions carry its power.',
  'web-weaver': 'Starting links and evolutions carry its power.',
  'echo-chamber': 'Linked Echo bursts and evolutions carry its power.',
  'neural-network': 'Expanding link webs scale with the board.',
  'revenge-linker': 'Tripwire links and retaliation carry its identity.',
  'field-stone': 'Bigger board from turn one — its evolutions drive the scaling.',
  'growth-seed': 'Every growth already expands and powers up the board.',
  'clarity-lens': 'Trait simplification and evolutions carry its identity.',
  'rainbow-charm': 'Rainbow triggers and evolutions carry its power.',
  'war-drum': 'Cadence board buffs and evolutions carry its power.',
  'rally-horn': 'All-Bolt Sets permanently scale Rally damage directly.',
  'amplifier-coil': 'Doubled triggers scale with your whole belt.',
  'catalyst-prism': 'Evolution bursts and Holo loops carry its power.',
  'encore-mask': 'Extended evolutions scale with your whole belt.',
  'mending-charm': 'Heals, full-Heart Shields, and evolutions carry its identity.',
  'life-link': 'Heal-to-blast chains and evolutions carry its power.',
  'soul-harvest': 'Destruction heals scale with every blast on the belt.',
  'second-chance': 'Starting Graces and evolutions carry its identity.',
  'fortune-token': 'Grace generation and evolutions carry its identity.',
  'grace-conduit': 'Grace-to-laser bursts and evolutions carry its power.',
  'chaos-conduit': 'Grace explosions and evolutions carry its power.',
  'seeker-lens': 'Unspent Hint scaling and evolutions carry its power.',
  'mystic-sight': 'Hinted snipes and evolutions carry its power.',
  'fortunes-favor': 'Gold cards and coin evolutions carry its power.',
  'fortunes-blessing': 'Gilded hints and coin evolutions carry its power.',
  'scholars-tome': 'XP boosts and evolutions carry its identity.',
  'wisdom-chain': 'XP-to-coin loops and evolutions carry its identity.',
  'time-drop': 'Clock refills and evolutions carry its identity.',
  'odd-one-out': 'Single-difference Sets and evolutions carry its identity.',
  'devils-bargain': 'High-risk damage multipliers carry its identity.',
  'twin-seed': 'Twin pair pops and evolutions carry its identity.',
  'fog-lantern': 'Fog reveals and evolutions carry its identity.',
  understudy: 'Copies your left weapon at the higher of both levels.',
  'chain-gang': 'Chained pair bursts and evolutions carry its identity.',
  'thorn-bush': 'Thorn clears and evolutions carry its identity.',
  decoy: 'Decoy pair catches and evolutions carry its identity.',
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
