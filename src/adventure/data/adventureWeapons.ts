/**
 * Adventure-only weapons. Each one is a plain Weapon (so the Armory, shop,
 * picks and inventory treat it like any other) whose behaviour lives in its
 * rules and modifiers (rules/types.ts). `effects` stays empty: nothing here
 * touches PlayerStats.
 *
 * Every weapon is one item. Its numbers are `stats`: levels (found as star and
 * bounty rewards) add `perLevel`, Workshop tuning multiplies the result, and
 * `build` turns the numbers into rules and wording (data/weaponStats.ts).
 */
import type { AdventureWeapon } from '../types';
import type { Rule } from '../rules/types';
import { TRICK_RULES } from './rules';
import { WEAPON_CADENCE } from './weapons/schema';

const T = TRICK_RULES;
const FOG_MS = TRICK_RULES.fogMs;
const BOUNTY_CARDS = TRICK_RULES.bountyCards;

const r = Math.round;
const d1 = (n: number) => Math.round(n * 10) / 10;
const d2 = (n: number) => Math.round(n * 100) / 100;
const num = (n: number) => String(d1(n));
const num2 = (n: number) => String(d2(n));

const { CLARITY_EVERY, CLARITY_EVERY_HIGH, DRUM_SETS, RALLY_EVERY, REVENGE_EVERY } = WEAPON_CADENCE;

const clarity = (every: number, ms: number): Rule[] => [
  { trigger: { on: 'everyNthSet', n: every }, effects: [{ do: 'simplify', ms }], callout: 'Clarity!' },
];
const warDrum = (withinMs: number, power: number, slam: number): Rule[] => [
  { trigger: { on: 'setsWithin', count: DRUM_SETS, withinMs }, effects: [{ do: 'empowerBoard', amount: power }, { do: 'damage', amount: slam }], callout: 'War Drum!' },
];
const amplifier = (pct: number, amount: number): Rule[] => [
  { trigger: { on: 'set' }, when: [{ kind: 'chance', pct }], effects: [{ do: 'damage', amount }, { do: 'doubleNext' }], callout: 'Amplified!' },
];
const pinata = (pct: number, bounty: number): Rule[] => [
  { trigger: { on: 'waveStart' }, effects: [{ do: 'makeSticky', target: 'random', count: 1, extraHealth: 1, bounty, asPinata: true }], callout: 'Piñata!' },
  { trigger: { on: 'set' }, when: [{ kind: 'chance', pct }], effects: [{ do: 'makeSticky', target: 'random', count: 1, extraHealth: 1, bounty, asPinata: true }], callout: 'Piñata!' },
];
const rallyHorn = (amount: number): Rule[] => [
  { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'damage', amount }], callout: 'Rally!' },
  { trigger: { on: 'everyNthSet', n: RALLY_EVERY }, effects: [{ do: 'damage', amount }], callout: 'Rally!' },
  {
    trigger: { on: 'rally' },
    when: [{ kind: 'traitMatch', match: { shape: 'squiggle' } }],
    effects: [
      { do: 'addFightScaling', stat: 'rallyDamage', amount: 8 },
      { do: 'addFightMult', mode: 'multiply', amount: 1.2, key: 'weapon:rally-horn', label: 'Bolt Rally' },
    ],
    callout: 'Bolt Rally +8!',
  },
];
const revenge = (pct: number, amount: number): Rule[] => [
  { trigger: { on: 'everyNthSet', n: REVENGE_EVERY }, effects: [{ do: 'link', count: 1 }, { do: 'damage', amount }], callout: 'Tripwire!' },
  { trigger: { on: 'trapDefused' }, effects: [{ do: 'link', count: 1 }, { do: 'damage', amount }], callout: 'Counter!' },
  { trigger: { on: 'hurt' }, effects: [{ do: 'damage', amount: d1(amount * 2) }, { do: 'explode', area: { shape: 'random', count: 1 } }], callout: 'Revenge!' },
  ...[0, 1, 2].map(() => ({ trigger: { on: 'hurt' }, when: [{ kind: 'chance', pct }], effects: [{ do: 'link', count: 1 }] }) as Rule),
];

export const ADVENTURE_WEAPONS: AdventureWeapon[] = [
  // ── Rainbow Charm (intro hunt): all-different Sets deal +5→+15 bonus damage & ×1.30→×1.50 ────────
  {
    id: 'rainbow-charm',
    name: 'Rainbow Charm',
    rarity: 'common',
    level: 1,
    price: 8,
    description: '',
    shortDescription: '',
    flavorText: 'Three of nothing alike: every feature different, every hit prism-charged.',
    icon: 'lorc/rainbow-star',
    specialEffect: 'bridge',
    effects: {},
    maxCount: 1,
    stats: {
      mult: { label: 'All-different multiplier', unit: '×', base: 1.3, perLevel: 0.05, tunable: false },
      prism: { label: 'All-different bonus damage', unit: 'dmg', base: 5, perLevel: 2.5 },
    },
    build: v => {
      const m = Math.round(v.mult * 100) / 100;
      const bonus = Math.max(0, Math.round((m - 1) * 100) / 100);
      const prism = d1(v.prism);
      return {
        modifiers: {
          rainbowMultiplierBonus: bonus,
          conditionalDamage: [{ when: [{ kind: 'rainbowSet' }], amount: prism }],
        },
        description: `All-different matches (all different shapes, colors, and numbers) deal +${num(prism)} extra damage and ×${m} total damage.`,
        shortDescription: `All-different matches: +${num(prism)} damage and ×${m}`,
      };
    },
  },

  // ── Clarity Lens (pure board utility): steady easier boards, 2-feature simplify at Lv 3+ ──
  {
    id: 'clarity-lens',
    name: 'Clarity Lens',
    rarity: 'common',
    level: 1,
    price: 9,
    description: '',
    shortDescription: '',
    flavorText: 'Squint through it and half the noise just... goes away.',
    icon: 'lorc/magnifying-glass',
    effects: {},
    maxCount: 1,
    stats: {
      seconds: { label: 'Simplify seconds', unit: 's', base: 10, perLevel: 2 },
      doubleClarity: { label: '2-feature simplify chance (Lv 3+)', unit: '%', base: 0, perLevel: 15, byLevel: [0, 0, 25, 40, 50], tunable: false },
    },
    build: v => {
      const every = v.doubleClarity >= 40 ? CLARITY_EVERY_HIGH : CLARITY_EVERY;
      const dbl = r(v.doubleClarity);
      return {
        rules: clarity(every, r(v.seconds * 1000)),
        ...(dbl > 0 ? { modifiers: { doubleClarityChance: dbl } } : {}),
        description:
          dbl > 0
            ? `Every ${every}th Set simplifies the board for ${num(v.seconds)}s (one feature matches across every card), with a ${dbl}% chance to simplify 2 features at once.`
            : `Every ${every}th Set simplifies the board for ${num(v.seconds)}s: one feature becomes the same on every card.`,
        shortDescription:
          dbl > 0
            ? `Every ${every}th Set: simplify ${num(v.seconds)}s (${dbl}% 2-feature)`
            : `Every ${every}th Set: simplify board for ${num(v.seconds)}s`,
      };
    },
  },

  // ── War Drum (offense): keep the beat and the whole board gets heavier ─────
  {
    id: 'war-drum',
    name: 'War Drum',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'BOOM. BOOM. BOOM. Every card on the table stands up straighter.',
    icon: 'delapouite/drum',
    specialEffect: 'bridge',
    effects: {},
    maxCount: 1,
    stats: {
      window: { label: `Seconds for ${DRUM_SETS} Sets`, unit: 's', base: 14, perLevel: 0.5, tunable: false },
      power: { label: 'Power per card', unit: 'dmg', base: 2, perLevel: 0.5, tunable: false },
      slam: { label: 'Drumbeat hit', unit: 'dmg', base: 10, perLevel: 3 },
    },
    build: v => {
      const power = d1(v.power);
      const slam = d1(v.slam);
      return {
        rules: warDrum(r(v.window * 1000), power, slam),
        description: `${DRUM_SETS} Sets within ${num(v.window)}s: hit the enemy for +${num(slam)} and add +${num(power)} temporary Card Power to current board cards (lost when matched).`,
        shortDescription: `${DRUM_SETS} Sets in ${num(v.window)}s: +${num(slam)} dmg & +${num(power)} Card Power to board`,
      };
    },
  },

  // ── Amplifier Coil (combo): sometimes the next weapon fires twice ─────────
  {
    id: 'amplifier-coil',
    name: 'Amplifier Coil',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Whatever goes in comes out twice as loud.',
    icon: 'lorc/tesla-coil',
    specialEffect: 'chainReaction',
    effects: {},
    maxCount: 1,
    stats: {
      chance: { label: 'Amplify chance', unit: '%', base: 35, perLevel: 5 },
      shock: { label: 'Shock damage', unit: 'dmg', base: 5, perLevel: 2 },
    },
    build: v => ({
      rules: amplifier(d1(v.chance), d1(v.shock)),
      description: `Each Set: ${num(v.chance)}% chance to shock the foe for +${num(v.shock)} and make the next weapon trigger (blast, heal, laser, fire...) happen twice.`,
      shortDescription: `${num(v.chance)}%: +${num(v.shock)} and next trigger ×2`,
    }),
  },

  // ── Piñata (offense): mark a card, then match it twice to crack it open ──
  {
    id: 'pinata',
    name: 'Piñata',
    rarity: 'common',
    level: 1,
    price: 9,
    description: '',
    shortDescription: '',
    flavorText: 'Whack it. Whack it again. CANDY! (The candy is damage.)',
    icon: 'delapouite/pinata',
    specialEffect: 'bridge',
    effects: {},
    maxCount: 1,
    stats: {
      chance: { label: 'Piñata chance', unit: '%', base: 25, perLevel: 5 },
      bounty: { label: 'Piñata damage', unit: 'dmg', base: 14, perLevel: 5 },
    },
    build: v => ({
      rules: pinata(d1(v.chance), d1(v.bounty)),
      description: `Starts each wave with a Sticky Piñata Mark on 1 card — and each Set has a ${num(v.chance)}% chance to add another. Match a Piñata twice to crack it for +${num(v.bounty)} bonus damage.`,
      shortDescription: `Sticky Piñata Mark at start (+${num(v.chance)}%/Set) — match twice for +${num(v.bounty)} damage`,
    }),
  },

  // ── Catalyst Prism (evolution): Rainbows spawn Holo & extend active evolutions ───
  {
    id: 'catalyst-prism',
    name: 'Catalyst Prism',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Light bends through it and awakens every weapon on your belt.',
    icon: 'delapouite/prism',
    effects: {},
    maxCount: 1,
    stats: {
      holo: { label: 'Holo card chance', unit: '%', base: 5, perLevel: 5 },
      extend: { label: 'Evo extension on Rainbow', unit: 's', base: 1.5, perLevel: 0.5 },
      strike: { label: 'Rainbow Strike damage', unit: 'dmg', base: 10, perLevel: 4 },
    },
    build: v => ({
      rules: [
        {
          trigger: { on: 'rainbow' },
          effects: [
            { do: 'damage', amount: d1(v.strike) },
            { do: 'convert', to: 'holo', count: 1 },
            { do: 'extendEvolutions', ms: r(v.extend * 1000) },
          ],
          callout: 'Prism!',
        },
      ],
      modifiers: { holoChance: d1(v.holo) },
      description: `+${num(v.holo)}% Holo card odds. Rainbow Strikes hit for +${num(v.strike)} base damage, turn 1 card Holo, and advance active evolutions (+${num(v.extend)}s on timed evolutions).`,
      shortDescription: `Rainbows +${num(v.strike)}, Holo 1 & advance active evos (+${num(v.extend)}s)`,
    }),
  },

  // ── Rally Horn (offense): a haymaker on a steady beat ─────────────────────
  {
    id: 'rally-horn',
    name: 'Rally Horn',
    rarity: 'common',
    level: 1,
    price: 8,
    description: '',
    shortDescription: '',
    flavorText: 'One blast and the whole meadow knows the fight has started.',
    icon: 'lorc/hunting-horn',
    specialEffect: 'bridge',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Rally damage', unit: 'dmg', base: 12, perLevel: 4 } },
    build: v => ({
      rules: rallyHorn(d1(v.damage)),
      description: `The first Set of each wave, and every ${RALLY_EVERY}th Set of the fight, hits for +${num(v.damage)} base damage (multiplied by that Set). Triggering Rally with an all-Bolt Set permanently adds +8 Rally damage and ×1.20 compounding damage for the rest of the fight.`,
      shortDescription: `Wave openers & every ${RALLY_EVERY}th Set: +${num(v.damage)} base (all-Bolt: +8 & ×1.20 perm)`,
    }),
  },

  // ── Revenge Linker (Adventure version): Tripwires, trap counters & payback ─
  {
    id: 'revenge-linker',
    name: 'Revenge Linker',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Every scratch you take is another thread in the web.',
    icon: 'lorc/linked-rings',
    specialEffect: 'revengeLinker',
    effects: {},
    maxCount: 1,
    stats: {
      strike: { label: 'Tripwire & Revenge damage', unit: 'dmg', base: 6, perLevel: 2.5 },
      chance: { label: 'Link chance per roll', unit: '%', base: 20, perLevel: 5 },
    },
    build: v => ({
      rules: revenge(d1(v.chance), d1(v.strike)),
      description: `Every ${REVENGE_EVERY}th Set — and every trap you defuse — links 2 cards and hits for +${num(v.strike)}. Losing a heart hits for +${num(v.strike * 2)}, detonates a card (and its links), and rolls 3× at ${num(v.chance)}% to link pairs.`,
      shortDescription: `Every ${REVENGE_EVERY}th Set/defuse: link +${num(v.strike)}; hurt: blast +${num(v.strike * 2)} & 3× ${num(v.chance)}% link`,
    }),
  },

  // ═══ Trick weapons: something to hunt for or keep up (engine/gear.ts) ═════

  // ── Magnet: one marked card to build your next Set around
  {
    id: 'magnet',
    name: 'Magnet',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'It always points at one card. Trust it.',
    icon: 'lorc/magnet',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Magnet damage', unit: 'dmg', base: 10, perLevel: 3 } },
    build: v => ({
      modifiers: { magnetDamage: d1(v.damage) },
      description: `Always puts a Magnet Mark on 1 card. Matching it deals +${num(v.damage)} base damage, then the Mark moves.`,
      shortDescription: `Magnet Mark on 1 card: matching it deals +${num(v.damage)} base damage`,
    }),
  },

  // ── Bounty Poster: a wanted value that keeps changing
  {
    id: 'bounty-poster',
    name: 'Bounty Poster',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'WANTED: anything pink. Reward: pain, for someone else.',
    icon: 'delapouite/wanted-reward',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Damage per wanted card', unit: 'dmg', base: 3.5, perLevel: 1 } },
    build: v => ({
      modifiers: { bountyDamage: v.damage },
      description: `Marks every card matching the Wanted feature (e.g., pink). Each Wanted Mark you match deals +${num(v.damage)} base damage. Rotates after ${BOUNTY_CARDS} matches.`,
      shortDescription: `Marks all Wanted cards: +${num(v.damage)} base damage each`,
    }),
  },

  // ── Mirror Shard: play where the new cards just landed
  {
    id: 'mirror-shard',
    name: 'Mirror Shard',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Look where you just were. Something new is standing there.',
    icon: 'lorc/mirror-mirror',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Mirror damage', unit: 'dmg', base: 7, perLevel: 2 } },
    build: v => ({
      modifiers: { mirrorDamage: d1(v.damage) },
      description: `A Set that reuses a spot from your last Set deals +${num(v.damage)} base damage and permanently adds +1 Board-Slot Power to each reused slot.`,
      shortDescription: `Reuse a last-Set spot: +${num(v.damage)} & +1 perm slot power`,
    }),
  },

  // ── Odd One Out: the extreme Sets, not the middle ones
  {
    id: 'odd-one-out',
    name: 'Odd One Out',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Nearly identical. Nearly.',
    icon: 'delapouite/puzzle',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Odd-one-out damage', unit: 'dmg', base: 9, perLevel: 2.5 } },
    build: v => ({
      modifiers: { oddOneOutDamage: d1(v.damage) },
      description: `Sets with exactly 1 trait different deal +${num(v.damage)} base damage. With 4 or more traits, so do Sets with exactly 1 trait the same.`,
      shortDescription: `Exactly 1 trait different (or the same): +${num(v.damage)}`,
    }),
  },

  // ── Devil's Bargain: a heart for damage
  {
    id: 'devils-bargain',
    name: "Devil's Bargain",
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Sign here. And here. And in blood, here.',
    icon: 'delapouite/devil-mask',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Damage per missing heart', unit: 'dmg', base: 4, perLevel: 1 } },
    build: v => ({
      modifiers: { maxHearts: -1, missingHeartDamage: d1(v.damage) },
      description: `Start every fight with 1 heart fewer. Every Set deals +${num(v.damage)} base damage for that missing heart and for every other heart you are missing.`,
      shortDescription: `-1 max heart; +${num(v.damage)} per missing heart`,
    }),
  },

  // ── Snowball: clean streaks stack up over a wave
  {
    id: 'snowball',
    name: 'Snowball',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Small at the top of the hill. Not small at the bottom.',
    icon: 'lorc/snowman',
    effects: {},
    maxCount: 1,
    stats: {
      step: { label: 'Damage per stack', unit: 'dmg', base: 2, perLevel: 0.75 },
      max: { label: 'Most stacks', unit: 'count', base: 6, perLevel: 0.25, byLevel: [6, 6, 6, 7, 7], tunable: false },
    },
    build: v => {
      const step = d2(v.step);
      const max = r(v.max);
      return {
        modifiers: { snowballStep: step, snowballMax: max },
        description: `Every clean Set adds +${num2(step)} base damage to all later Sets this wave, up to ${max} stacks (+${num2(step * max)}). A mistake halves your stacks.`,
        shortDescription: `+${num2(step)}/Set this wave (max ${max} stacks); mistakes halve it`,
      };
    },
  },

  // ── Collector's Album: one page per trait, then a big hit
  {
    id: 'collectors-album',
    name: "Collector's Album",
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Three empty pages. You know what to do.',
    icon: 'delapouite/post-stamp',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Album damage', unit: 'dmg', base: 24, perLevel: 8 } },
    build: v => ({
      modifiers: { albumDamage: r(v.damage) },
      description: `Fill one page per trait ("all the same except X", up to 2 differing traits on 4-trait boards or 3 on 5-trait boards). Each page deals +6, and filling the last page deals +${r(v.damage)} and resets the album.`,
      shortDescription: `Stamp each trait page (+6 each); finish the album for +${r(v.damage)}`,
    }),
  },

  // ── Wild Card: a card that completes any Set
  {
    id: 'wild-card',
    name: 'Wild Card',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'It is whatever you need it to be.',
    icon: 'delapouite/card-joker',
    effects: {},
    maxCount: 1,
    stats: { chance: { label: 'Wild card chance', unit: '%', base: 15, perLevel: 5 } },
    build: v => ({
      modifiers: { wildChance: d1(v.chance) },
      description: `${num(v.chance)}% chance that a new card is a Wild Card: it completes any Set, arrives Holo (+4 base & ×1.2), and adds +2 temporary Card Power to current board cards when matched. One on the board at a time.`,
      shortDescription: `${num(v.chance)}% Wild Cards (Holo + +2 Card Power to board on match)`,
    }),
  },

  // ── Twin Seed: a harder board that pays when you clear it
  {
    id: 'twin-seed',
    name: 'Twin Seed',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Two of a kind is a problem. Until it is a plan.',
    icon: 'delapouite/gemini',
    effects: {},
    maxCount: 1,
    stats: { chance: { label: 'Twin chance', unit: '%', base: 20, perLevel: 5 }, damage: { label: 'Twin damage', unit: 'dmg', base: 14, perLevel: 4 } },
    build: v => ({
      modifiers: { twinChance: d1(v.chance), twinDamage: d1(v.damage) },
      description: `${num(v.chance)}% chance that a new card is an exact twin of a card on the board. Twins can never share a Set, but matching one destroys the other for +${num(v.damage)} damage.`,
      shortDescription: `${num(v.chance)}% twins; match one, the other hits for +${num(v.damage)}`,
    }),
  },

  // ── Glass Sword: fast and flawless, or reforge on a Rainbow / 3 clean Sets
  {
    id: 'glass-sword',
    name: 'Glass Sword',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'The sharpest thing you will ever drop.',
    icon: 'lorc/shard-sword',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Glass Sword damage', unit: 'dmg', base: 10, perLevel: 2 }, window: { label: 'Seconds between Sets', unit: 's', base: 6, perLevel: 0.5 } },
    build: v => ({
      modifiers: { glassDamage: d1(v.damage), glassWindowMs: r(v.window * 1000) },
      description: `Every Set deals +${num(v.damage)} base damage. Shatters on a mistake or after ${num(v.window)}s without a Set (+1.5s per trait beyond 3). A Rainbow Set, Parry, or 3 clean Sets in a row reforges it.`,
      shortDescription: `Sets +${num(v.damage)}; shatters on mistake/${num(v.window)}s, reforges on Rainbow/Parry/3 clean`,
    }),
  },

  // ── Fog Lantern: fewer cards now, stronger cards soon (flips Holo at Lv 3+)
  {
    id: 'fog-lantern',
    name: 'Fog Lantern',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'What comes out of the fog is never what went in.',
    icon: 'lorc/lantern-flame',
    effects: {},
    maxCount: 1,
    stats: {
      chance: { label: 'Fog chance', unit: '%', base: 10, perLevel: 5, byLevel: [10, 10, 15, 15, 20] },
      bonus: { label: 'Damage when the fog lifts', unit: 'dmg', base: 12, perLevel: 3 },
      holoFlip: { label: 'Flips as Holo (Lv 3+)', unit: 'count', base: 0, perLevel: 0.25, byLevel: [0, 0, 1, 1, 1], tunable: false },
    },
    build: v => ({
      modifiers: {
        fogChance: d1(v.chance),
        fogBonus: d1(v.bonus),
        ...(v.holoFlip > 0 ? { fogHolo: 1 } : {}),
      },
      description:
        v.holoFlip > 0
          ? `${num(v.chance)}% chance that a new card arrives face-down. After ${FOG_MS / 1000}s it flips up as a Holo Power card worth +${num(v.bonus)} base damage.`
          : `${num(v.chance)}% chance that a new card arrives face-down. After ${FOG_MS / 1000}s it flips up as a Power card worth +${num(v.bonus)} base damage.`,
      shortDescription:
        v.holoFlip > 0
          ? `${num(v.chance)}% face-down cards flip Holo at +${num(v.bonus)}`
          : `${num(v.chance)}% face-down cards flip up at +${num(v.bonus)}`,
    }),
  },

  // ── Understudy: a second copy of your favourite weapon (data/armory.ts fills it in)
  {
    id: 'understudy',
    name: 'Understudy',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'Knows every line. Has never once been asked.',
    icon: 'lorc/two-shadows',
    effects: {},
    maxCount: 1,
    stats: { level: { label: 'Minimum copy level', unit: 'count', base: 1, perLevel: 1, tunable: false } },
    build: v => ({
      modifiers: {},
      description: `Copies the weapon to its left — its stats, rules, and Synergy profile — at that weapon's level (at least level ${r(v.level)}), untuned. Does nothing in the first slot.`,
      shortDescription: `Copies left weapon & Synergy profile (min Lv ${r(v.level)})`,
    }),
  },

  // ── Encore Mask: longer, harder evolutions + Curtain Call ×1.3
  {
    id: 'encore-mask',
    name: 'Encore Mask',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'The show is over. The show is never over.',
    icon: 'delapouite/theater-curtains',
    effects: {},
    maxCount: 1,
    stats: {
      damage: { label: 'Encore blast', unit: 'dmg', base: 24, perLevel: 7 },
      bonus: { label: 'Set bonus while evolved', unit: 'dmg', base: 6, perLevel: 2 },
      duration: { label: 'Extra evo duration', unit: 's', base: 4, perLevel: 1 },
    },
    build: v => ({
      rules: [{ trigger: { on: 'evolutionEnd' }, effects: [{ do: 'nextSetMultiplier', times: 1.3 }], callout: 'Curtain Call!' }],
      modifiers: {
        encoreDamage: r(v.damage),
        evolutionDurationMs: r(v.duration * 1000),
        conditionalDamage: [{ when: [{ kind: 'evolutionActive' }], amount: d1(v.bonus) }],
      },
      description: `Evolutions last +${num(v.duration)}s and add +${num(v.bonus)} base damage to every Set while active. Whenever an evolution Ascends or ends, it blasts for +${r(v.damage)}, replays its opening effect, and primes your next manual Set for ×1.3.`,
      shortDescription: `Evos +${num(v.duration)}s & +${num(v.bonus)}/Set; Ascend/end: +${r(v.damage)} & next Set ×1.3`,
    }),
  },

  // ═══ Board tricks: a harder board for a bigger payoff (engine/gear.ts) ════

  // ── Cursed Idol: locked cards that return with +12→+24 base & ×1.35
  {
    id: 'cursed-idol',
    name: 'Cursed Idol',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'Do not look at it. Do not match it. Wait.',
    icon: 'lorc/totem-head',
    effects: {},
    maxCount: 1,
    stats: {
      chance: { label: 'Curse chance', unit: '%', base: 5, perLevel: 5, byLevel: [5, 5, 10, 10, 15] },
      damage: { label: 'Lifted curse base damage', unit: 'dmg', base: 12, perLevel: 3 },
    },
    build: v => ({
      modifiers: { curseChance: d1(v.chance), curseFlatDamage: d1(v.damage) },
      description: `${num(v.chance)}% chance that a new card arrives cursed: locked for ${T.curseMs / 1000}s. When the timer ends, it either lifts as a Marked +${num(v.damage)} base / ×${T.curseMultiplier} card or spreads to a neighbour.`,
      shortDescription: `${num(v.chance)}% cursed cards: wait ${T.curseMs / 1000}s for Marked +${num(v.damage)} & ×${T.curseMultiplier}`,
    }),
  },

  // ── Chain Gang: two cards that want to leave together
  {
    id: 'chain-gang',
    name: 'Chain Gang',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Where one goes, the other goes. That is the deal.',
    icon: 'lorc/crossed-chains',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Chain damage', unit: 'dmg', base: 14, perLevel: 3.5 } },
    build: v => ({
      modifiers: { chainDamage: d1(v.damage) },
      description: `Links and chains two cards together on the board. Match both in the same Set for +${num(v.damage)} base damage; a chained card matched alone stays Sticky on the board.`,
      shortDescription: `Links 2 chained cards; match both: +${num(v.damage)} (alone stays Sticky)`,
    }),
  },

  // ── Thorn Bush: cards on a deadline
  {
    id: 'thorn-bush',
    name: 'Thorn Bush',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Pretty. Pick it quickly.',
    icon: 'lorc/thorny-vine',
    effects: {},
    maxCount: 1,
    stats: { chance: { label: 'Thorn chance', unit: '%', base: 10, perLevel: 5, byLevel: [10, 10, 15, 15, 20] }, damage: { label: 'Thorn damage', unit: 'dmg', base: 16, perLevel: 3.5 } },
    build: v => ({
      modifiers: { thornChance: d1(v.chance), thornDamage: d1(v.damage) },
      description: `${num(v.chance)}% chance that a new card has thorns. Match it within ${T.thornMs / 1000}s (+${T.thornMsPerExtraTrait / 1000}s per trait beyond 3) for +${num(v.damage)} base damage; leave it and it costs a heart. One at a time.`,
      shortDescription: `${num(v.chance)}% thorn cards: +${num(v.damage)} in time, a heart if not`,
    }),
  },

  // ── Rust: old cards fade, then turn to gold
  {
    id: 'rust',
    name: 'Rust',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Everything you leave lying around gets worse. Then, suddenly, much better.',
    icon: 'delapouite/rusty-sword',
    effects: {},
    maxCount: 1,
    stats: { gold: { label: 'Golden card damage', unit: 'dmg', base: 18, perLevel: 4 } },
    build: v => ({
      modifiers: { rustGold: d1(v.gold) },
      description: `Every card loses 1 damage for each Set it sits through (never below 0). The card that has sat longest, once it has sat through ${T.rustSets} Sets, turns golden: +${num(v.gold)} base damage and +${T.rustCoins} coins when matched.`,
      shortDescription: `Cards rust by 1/Set; after ${T.rustSets} they turn golden (+${num(v.gold)} & +${T.rustCoins}¢)`,
    }),
  },

  // ── Tar Pit: a row that pays every time you wade in
  {
    id: 'tar-pit',
    name: 'Tar Pit',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'You can leave any time you like. Twice.',
    icon: 'delapouite/sticky-boot',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Tar Pit damage', unit: 'dmg', base: 9, perLevel: 2.5 } },
    build: v => ({
      modifiers: { tarDamage: d1(v.damage) },
      description: `Makes one row Sticky each wave (+1 health: cards take two matches to clear). Every Set using a card in that Sticky row deals +${num(v.damage)} base damage.`,
      shortDescription: `Sticky row (2 hits per card): +${num(v.damage)} base damage per Set there`,
    }),
  },

  // ── Decoy: a secret pair to spot
  {
    id: 'decoy',
    name: 'Decoy',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'One of these is not quite like the other.',
    icon: 'delapouite/plastic-duck',
    effects: {},
    maxCount: 1,
    stats: { chance: { label: 'Decoy chance', unit: '%', base: 20, perLevel: 5 }, damage: { label: 'Decoy damage', unit: 'dmg', base: 26, perLevel: 8 } },
    build: v => ({
      modifiers: { decoyChance: d1(v.chance), decoyDamage: r(v.damage) },
      description: `${num(v.chance)}% chance that a new card is a decoy: a copy of a card on the board with one trait changed. Nothing marks it. Match a decoy and its original in the same Set for +${r(v.damage)} base damage.`,
      shortDescription: `${num(v.chance)}% unmarked near-copies; catch the pair: +${r(v.damage)}`,
    }),
  },

  // ── Long Fuse: cards worth more the longer you dare
  {
    id: 'long-fuse',
    name: 'Long Fuse',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Wait for it. Not that long.',
    icon: 'delapouite/time-dynamite',
    effects: {},
    maxCount: 1,
    stats: { chance: { label: 'Fuse chance', unit: '%', base: 20, perLevel: 5, byLevel: [20, 20, 25, 25, 30] }, damage: { label: 'Short-fuse damage', unit: 'dmg', base: 14, perLevel: 3.5 } },
    build: v => ({
      modifiers: { fuseChance: d1(v.chance), fuseDamage: d1(v.damage) },
      description: `${num(v.chance)}% chance that a new card carries a ${T.fuseMs / 1000}s fuse. Matched in its last ${T.fuseHotMs / 1000}s it deals +${num(v.damage)} base damage and ignites 2 cards. If it burns out it becomes a dud.`,
      shortDescription: `${num(v.chance)}% fused cards: +${num(v.damage)} & ignite in last ${T.fuseHotMs / 1000}s, dud after`,
    }),
  },

  // ── Ice Block: one card out of play, then a big Holo hit
  {
    id: 'ice-block',
    name: 'Ice Block',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Something is in there. Keep chipping.',
    icon: 'lorc/frozen-block',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Thawed card damage', unit: 'dmg', base: 42, perLevel: 9 } },
    build: v => ({
      modifiers: { frozenDamage: r(v.damage) },
      description: `One card on the board is frozen and can't be matched. It thaws after ${T.iceSets} of your Sets as a Holo card worth +${r(v.damage)} base damage when matched. Then another card freezes.`,
      shortDescription: `Frozen card thaws Holo after ${T.iceSets} Sets: +${r(v.damage)}`,
    }),
  },

  // ── Greedy Chest: cash in now, or one more Set?
  {
    id: 'greedy-chest',
    name: 'Greedy Chest',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'It gets heavier every time you walk past. So do you.',
    icon: 'delapouite/mimic-chest',
    effects: {},
    maxCount: 1,
    stats: {
      start: { label: 'Chest floor', unit: 'dmg', base: 6, perLevel: 2, tunable: false },
      growth: { label: 'Growth per Set', unit: 'dmg', base: 5, perLevel: 1.5 },
    },
    build: v => ({
      modifiers: { chestStart: r(v.start), chestGrowth: d1(v.growth) },
      description: `Puts a Chest Mark on 1 card starting at +${r(v.start)} base damage and +2 battle coins. Every Set you skip it adds +${num(v.growth)} damage and +1 coin; a mistake resets it to +${r(v.start)}.`,
      shortDescription: `Chest Mark: +${r(v.start)} & +2¢ (+${num(v.growth)} & +1¢/Set); mistakes reset`,
    }),
  },

  // ── Tightrope: every Set next to the last
  {
    id: 'tightrope',
    name: 'Tightrope',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'One foot in front of the other. Do not look at the rest of the board.',
    icon: 'delapouite/tightrope',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Tightrope damage', unit: 'dmg', base: 8, perLevel: 2.5 } },
    build: v => ({
      modifiers: { tightropeDamage: d1(v.damage) },
      description: `A Set that uses a spot from your last Set, or one next to it, deals +${num(v.damage)} base damage. Stepping off the rope deals ×${T.offRopeMultiplier} damage.`,
      shortDescription: `Sets touching your last Set +${num(v.damage)}; off-rope ×${T.offRopeMultiplier}`,
    }),
  },

  // ── Hot Potato: a moving target with a price
  {
    id: 'hot-potato',
    name: 'Hot Potato',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Whatever you do, do not be holding it when you slip.',
    icon: 'delapouite/potato',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Hot Potato damage', unit: 'dmg', base: 16, perLevel: 4.5 } },
    build: v => ({
      modifiers: { potatoDamage: d1(v.damage) },
      description: `Puts a Hot Potato Mark on 1 card that jumps every ${T.potatoMs / 1000}s. Matching it deals +${num(v.damage)} base damage and ignites a card; mistakes cost +1 heart while it is out.`,
      shortDescription: `Hot Potato Mark: +${num(v.damage)} & ignite when matched; mistakes cost +1 heart`,
    }),
  },
];

// Authored descriptions are the level-1 wording (Free Play, tests, guides)
for (const w of ADVENTURE_WEAPONS) {
  if (!w.stats || !w.build) continue;
  const built = w.build(Object.fromEntries(Object.entries(w.stats).map(([k, d]) => [k, d.byLevel ? d.byLevel[0] : d.base])));
  w.description = built.description;
  w.shortDescription = built.shortDescription;
  if (built.rules) w.rules = built.rules;
  if (built.modifiers) w.modifiers = built.modifiers;
}

/**
 * Ids of the old common/rare copies. Each rare copy is now a level of its one
 * weapon, so an old save holding it gets that upgrade tier (save migration).
 */
export const LEGACY_ADVENTURE_WEAPON_IDS: Record<string, { id: string; tier: number }> = Object.fromEntries(
  ADVENTURE_WEAPONS.flatMap(w => [
    [`${w.id}-common`, { id: w.id, tier: 0 }],
    [`${w.id}-rare`, { id: w.id, tier: 1 }],
  ])
);

/** The trick weapons (engine/gear.ts). */
export const TRICK_WEAPON_IDS: readonly string[] = [
  'magnet', 'bounty-poster', 'mirror-shard', 'odd-one-out', 'devils-bargain', 'snowball', 'collectors-album',
  'wild-card', 'twin-seed', 'glass-sword', 'fog-lantern', 'understudy', 'encore-mask',
  'cursed-idol', 'chain-gang', 'thorn-bush', 'rust', 'tar-pit', 'decoy', 'long-fuse', 'ice-block', 'greedy-chest', 'tightrope', 'hot-potato',
];
export const UNDERSTUDY_ID = 'understudy';
