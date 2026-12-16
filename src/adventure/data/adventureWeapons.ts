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
const m2 = (n: number) => String(Math.round(n * 100) / 100);
const num = (n: number) => String(d1(n));
const fmtSec = (n: number) => (Number.isInteger((Math.round(n * 100) / 100) * 4) ? m2(n) : num(n));

const { CLARITY_EVERY, CLARITY_EVERY_HIGH, DRUM_SETS, RALLY_EVERY, REVENGE_EVERY } = WEAPON_CADENCE;

const clarity = (every: number, ms: number, focus: number): Rule[] => [
  { trigger: { on: 'everyNthSet', n: every }, effects: [{ do: 'simplify', ms }, { do: 'empowerBoard', amount: focus }], callout: 'Clarity!' },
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
      { do: 'addFightScaling', stat: 'rallyDamage', amount: 10 },
      { do: 'addFightMult', mode: 'multiply', amount: 1.25, key: 'weapon:rally-horn', label: 'Bolt Rally' },
    ],
    callout: 'Bolt Rally +10!',
  },
];
const revenge = (amount: number): Rule[] => [
  { trigger: { on: 'everyNthSet', n: REVENGE_EVERY }, effects: [{ do: 'link', count: 1 }, { do: 'damage', amount }], callout: 'Tripwire!' },
  { trigger: { on: 'trapDefused' }, effects: [{ do: 'link', count: 1 }, { do: 'damage', amount }], callout: 'Counter!' },
  { trigger: { on: 'hurt' }, effects: [{ do: 'damage', amount: d1(amount * 2) }, { do: 'explode', area: { shape: 'random', count: 1 } }, { do: 'link', count: 1 }], callout: 'Revenge!' },
];

export const ADVENTURE_WEAPONS: AdventureWeapon[] = [
  // ── Rainbow Charm (intro hunt): Rainbow Matches (all different colors) deal +5→+15 & ×1.30→×1.50 ────────
  {
    id: 'rainbow-charm',
    name: 'Rainbow Charm',
    rarity: 'common',
    level: 1,
    price: 8,
    description: '',
    shortDescription: '',
    flavorText: 'Three different colors: every Rainbow Match hits prism-charged.',
    icon: 'lorc/rainbow-star',
    specialEffect: 'bridge',
    effects: {},
    maxCount: 1,
    stats: {
      mult: { label: 'Rainbow Match multiplier', unit: '×', base: 1.3, perLevel: 0.05, tunable: false },
      prism: { label: 'Rainbow Match bonus damage', unit: 'dmg', base: 6, perLevel: 2.5, byLevel: [6, 8, 11, 14, 16] },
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
        description: `Rainbow Matches (all different colors) deal +${num(prism)} extra damage and ×${m} total damage.`,
        shortDescription: `Rainbow Matches (all different colors): +${num(prism)} damage and ×${m}`,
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
      focus: { label: 'Board Card Power on Clarity', unit: 'dmg', base: 16, perLevel: 6 },
      doubleClarity: { label: '2-feature simplify chance (Lv 3+)', unit: '%', base: 0, perLevel: 15, byLevel: [0, 0, 25, 40, 50], tunable: false },
    },
    build: v => {
      const every = v.doubleClarity >= 40 ? CLARITY_EVERY_HIGH : CLARITY_EVERY;
      const dbl = r(v.doubleClarity);
      const focus = d1(v.focus);
      return {
        rules: clarity(every, r(v.seconds * 1000), focus),
        ...(dbl > 0 ? { modifiers: { doubleClarityChance: dbl } } : {}),
        description:
          dbl > 0
            ? `Every ${every}th match simplifies 1 board trait for ${fmtSec(v.seconds)}s (${dbl}% chance for 2, lowering the trait multiplier while active) and gives every card on the board +${num(focus)} temporary Card Power.`
            : `Every ${every}th match simplifies 1 board trait for ${fmtSec(v.seconds)}s (lowering the trait multiplier while active) and gives every card on the board +${num(focus)} temporary Card Power.`,
        shortDescription:
          dbl > 0
            ? `Every ${every}th match: simplify ${fmtSec(v.seconds)}s (${dbl}% for 2 traits) & +${num(focus)} Card Power`
            : `Every ${every}th match: simplify board ${fmtSec(v.seconds)}s & +${num(focus)} Card Power`,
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
      window: { label: `Seconds for ${DRUM_SETS} matches`, unit: 's', base: 14, perLevel: 0.5, tunable: false },
      power: { label: 'Power per card', unit: 'dmg', base: 2, perLevel: 1, tunable: false },
      slam: { label: 'Drumbeat hit', unit: 'dmg', base: 14, perLevel: 5 },
    },
    build: v => {
      const power = d1(v.power);
      const slam = d1(v.slam);
      return {
        rules: warDrum(r(v.window * 1000), power, slam),
        description: `${DRUM_SETS} matches within ${fmtSec(v.window)}s hit the enemy for +${num(slam)} damage and add +${num(power)} temporary Card Power to every card on the board.`,
        shortDescription: `${DRUM_SETS} matches in ${fmtSec(v.window)}s: +${num(slam)} damage & +${num(power)} Card Power`,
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
      shock: { label: 'Shock damage', unit: 'dmg', base: 8, perLevel: 3 },
    },
    build: v => ({
      rules: amplifier(d1(v.chance), d1(v.shock)),
      description: `Each match has a ${num(v.chance)}% chance to shock the enemy for +${num(v.shock)} damage and double ANY next weapon trigger (including Echo Stone, blasts, lasers, fire, and heals).`,
      shortDescription: `${num(v.chance)}% chance: +${num(v.shock)} damage & double ANY next weapon trigger`,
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
      bounty: { label: 'Piñata damage', unit: 'dmg', base: 15, perLevel: 4 },
    },
    build: v => ({
      rules: pinata(d1(v.chance), d1(v.bounty)),
      description: `Marks 1 card as a Sticky Piñata at battle start, and each match has a ${num(v.chance)}% chance to add another. Match a Piñata twice to burst it open for +${num(v.bounty)} bonus damage.`,
      shortDescription: `Sticky Piñata at battle start (${num(v.chance)}% on matches) — match twice for +${num(v.bounty)}`,
    }),
  },

  // ── Catalyst Prism (evolution): Rainbows spawn Holo & charge active evolutions ───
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
      strike: { label: 'Rainbow Match damage', unit: 'dmg', base: 4, perLevel: 3 },
      extend: { label: 'Evolution charge (3 = 1 step)', unit: 'count', base: 3, perLevel: 1 },
    },
    build: v => {
      const charge = d1(v.extend);
      const extendMs = r(charge * 1000);
      const steps = Math.floor(extendMs / 3000);
      const hasCarry = extendMs % 3000 > 0;
      const stepLabel = `+${steps} ${steps === 1 ? 'step' : 'steps'}`;
      return {
        rules: [
          {
            trigger: { on: 'rainbow' },
            effects: [
              { do: 'damage', amount: d1(v.strike) },
              { do: 'convert', to: 'holo', count: 1 },
              { do: 'extendEvolutions', ms: extendMs },
            ],
            callout: 'Prism!',
          },
        ],
        description: `Rainbow Matches (all different colors) hit for +${num(v.strike)} bonus damage, turn 1 card Holo, and add ${num(charge)} evolution charge (${stepLabel}${hasCarry ? ' now, extra carries over' : ''}) to active evolutions.`,
        shortDescription: `Rainbow Matches: +${num(v.strike)} damage, 1 Holo card & ${num(charge)} evolution charge (${stepLabel})`,
      };
    },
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
    stats: { damage: { label: 'Rally damage', unit: 'dmg', base: 18, perLevel: 6 } },
    build: v => ({
      rules: rallyHorn(d1(v.damage)),
      description: `Your first match of each wave, and every ${RALLY_EVERY}th match, hits for +${num(v.damage)} base damage (multiplied by that match). Triggering Rally with all Bolts adds +10 Rally damage and makes all future matches hit 25% harder for the rest of the fight.`,
      shortDescription: `Wave opener & every ${RALLY_EVERY}th match: +${num(v.damage)} base (all Bolts: +10 Rally & +25% matches)`,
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
      strike: { label: 'Tripwire & Revenge damage', unit: 'dmg', base: 10, perLevel: 4.5, byLevel: [10, 14, 19, 24, 28] },
    },
    build: v => ({
      rules: revenge(d1(v.strike)),
      description: `Every ${REVENGE_EVERY}th match (and every trap you defuse) links 2 cards and hits for +${num(v.strike)} damage. Losing a heart blasts a card for +${num(v.strike * 2)} damage and links 2 more cards.`,
      shortDescription: `Every ${REVENGE_EVERY}th match or trap: link & +${num(v.strike)}; losing a heart blasts +${num(v.strike * 2)}`,
    }),
  },

  // ═══ Trick weapons: something to hunt for or keep up (engine/gear.ts) ═════

  // ── Marker: leaves random Marks (up to 5/card) and pays per Mark matched
  {
    id: 'magnet',
    name: 'Marker',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'One mark starts a hunt. Five turn a card into a bullseye.',
    icon: 'lorc/magnet',
    effects: {},
    maxCount: 1,
    stats: { damage: { label: 'Damage per Mark', unit: 'dmg', base: 4, perLevel: 1.5, byLevel: [4, 5, 7, 9, 10] } },
    build: v => ({
      modifiers: { magnetDamage: d1(v.damage) },
      description: `Marks 1 card after each match (and at battle start) — match any Marked card for +${num(v.damage)} bonus damage per Mark (stacks up to 5×)!`,
      shortDescription: `Marks 1 card per match — match it for +${num(v.damage)} damage (up to 5×)`,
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
    stats: { damage: { label: 'Damage per wanted card', unit: 'dmg', base: 4, perLevel: 1.5, byLevel: [4, 5, 7, 9, 10] } },
    build: v => ({
      modifiers: { bountyDamage: v.damage },
      description: `Marks every card matching the Wanted feature (for example, pink). Each Wanted card you match deals +${num(v.damage)} base damage, then a new target appears after ${BOUNTY_CARDS} Wanted cards.`,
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
    stats: { damage: { label: 'Mirror damage', unit: 'dmg', base: 10, perLevel: 3 } },
    build: v => ({
      modifiers: { mirrorDamage: d1(v.damage) },
      description: `A match that reuses a spot from your last match deals +${num(v.damage)} base damage and permanently adds +1 Board-Slot Power to each reused spot.`,
      shortDescription: `Reuse a last-match spot: +${num(v.damage)} damage & +1 Board-Slot Power`,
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
    stats: { damage: { label: 'Odd-one-out damage', unit: 'dmg', base: 15, perLevel: 4 } },
    build: v => ({
      modifiers: { oddOneOutDamage: d1(v.damage) },
      description: `Matches with only 1 feature different deal +${num(v.damage)} base damage. On boards with 4 or more features, matches with only 1 feature the same also pay.`,
      shortDescription: `Only 1 feature different (or 1 the same on 4+ features): +${num(v.damage)}`,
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
    stats: { damage: { label: 'Damage per missing heart', unit: 'dmg', base: 8, perLevel: 4 } },
    build: v => ({
      modifiers: { maxHearts: -1, missingHeartDamage: d1(v.damage) },
      description: `Start every fight with 1 fewer max heart. Every match deals +${num(v.damage)} base damage for each heart you are missing (including that one).`,
      shortDescription: `Start 1 heart down; +${num(v.damage)} damage per missing heart`,
    }),
  },

  // ── Snowball: starts at 0, scales infinitely on clean matches, resets on mistake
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
      step: { label: 'Damage per clean match', unit: 'dmg', base: 1, perLevel: 0.75, byLevel: [1, 1.5, 2.5, 3.5, 4] },
    },
    build: v => {
      const step = d1(v.step);
      return {
        modifiers: { snowballStep: step },
        description: `Every match in a row adds +${num(step)} damage (no limit!). A mistake resets it to 0.`,
        shortDescription: `+${num(step)} damage per match in a row (no limit); resets on a mistake`,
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
    stats: { damage: { label: 'Album damage', unit: 'dmg', base: 44, perLevel: 18 } },
    build: v => ({
      modifiers: { albumDamage: d1(v.damage) },
      description: `Stamp one page for each card feature by making matches where almost everything is the same (just that feature differs). Each earlier page deals +6 damage, and the final page deals +${num(v.damage)} damage and starts a fresh album.`,
      shortDescription: `Stamp each feature page (+6 each); finish the album for +${num(v.damage)}`,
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
    stats: { chance: { label: 'Wild card chance', unit: '%', base: 10, perLevel: 2.5, byLevel: [10, 10, 15, 15, 20] } },
    build: v => ({
      modifiers: { wildChance: d1(v.chance) },
      description: `${num(v.chance)}% chance a new card arrives as a Holo Wild Card that completes any match (one on the board at a time). Matching it also gives every card on the board +2 temporary Card Power.`,
      shortDescription: `${num(v.chance)}% Holo Wild Cards (completes any match & +2 Card Power to board)`,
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
    stats: { chance: { label: 'Twin chance', unit: '%', base: 20, perLevel: 5 }, damage: { label: 'Twin damage', unit: 'dmg', base: 13, perLevel: 4.5, byLevel: [13, 17, 22, 27, 31] } },
    build: v => ({
      modifiers: { twinChance: d1(v.chance), twinDamage: d1(v.damage) },
      description: `${num(v.chance)}% chance a new card arrives as an exact twin of another card on the board. Twins can't share a match, but matching one pops the other for +${num(v.damage)} damage.`,
      shortDescription: `${num(v.chance)}% twins; match one and its twin hits for +${num(v.damage)}`,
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
    stats: { damage: { label: 'Glass Sword damage', unit: 'dmg', base: 10, perLevel: 4.5, byLevel: [10, 14, 19, 24, 28] }, window: { label: 'Seconds between matches', unit: 's', base: 8, perLevel: 0.5 } },
    build: v => ({
      modifiers: { glassDamage: d1(v.damage), glassWindowMs: r(v.window * 1000) },
      description: `Every match deals +${num(v.damage)} base damage, but a mistake or waiting ${fmtSec(v.window)}s shatters the sword (extra time on 4+ feature boards). Make a Rainbow Match, Parry, or 3 clean matches in a row to repair it.`,
      shortDescription: `Matches deal +${num(v.damage)}; shatters on mistakes or slow play, repair with 3 clean matches`,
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
      bonus: { label: 'Damage when the fog lifts', unit: 'dmg', base: 18, perLevel: 5 },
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
          ? `${num(v.chance)}% chance a new card arrives face-down. After ${FOG_MS / 1000}s it flips up as a Holo card worth +${num(v.bonus)} base damage.`
          : `${num(v.chance)}% chance a new card arrives face-down. After ${FOG_MS / 1000}s it flips up worth +${num(v.bonus)} base damage.`,
      shortDescription:
        v.holoFlip > 0
          ? `${num(v.chance)}% face-down cards flip Holo for +${num(v.bonus)} damage`
          : `${num(v.chance)}% face-down cards flip up for +${num(v.bonus)} damage`,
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
      description: `Copies the weapon directly to its left at that weapon's level (at least level ${r(v.level)}). Does nothing in the first slot.`,
      shortDescription: `Copies the weapon to its left (at least level ${r(v.level)})`,
    }),
  },

  // ── Encore Mask: blasts, replays opening effects & primes ×1.3 when evolutions power up or end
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
    },
    build: v => ({
      rules: [{ trigger: { on: 'evolutionEnd' }, effects: [{ do: 'nextSetMultiplier', times: 1.3 }], callout: 'Curtain Call!' }],
      modifiers: {
        encoreDamage: d1(v.damage),
        evolutionDurationMs: WEAPON_CADENCE.ENCORE_EXTRA_MS,
      },
      description: `Whenever any weapon evolution powers up again (or a 1-shot finishes), it blasts the enemy for +${num(v.damage)} damage, replays its opening effect, and makes your next match deal ×1.3 damage.`,
      shortDescription: `When an evolution powers up or ends: +${num(v.damage)} blast & next match ×1.3`,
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
      chance: { label: 'Curse chance', unit: '%', base: 10, perLevel: 5, byLevel: [10, 10, 15, 15, 20] },
      damage: { label: 'Lifted curse base damage', unit: 'dmg', base: 24, perLevel: 9 },
    },
    build: v => ({
      modifiers: { curseChance: d1(v.chance), curseFlatDamage: d1(v.damage) },
      description: `${num(v.chance)}% chance a new card arrives cursed and locked for ${T.curseMs / 1000}s. When the timer ends, it either unlocks as a Marked reward card (+${num(v.damage)} damage and ×${T.curseMultiplier}) or spreads to a neighbor.`,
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
    stats: { damage: { label: 'Chain damage', unit: 'dmg', base: 14, perLevel: 6 } },
    build: v => ({
      modifiers: { chainDamage: d1(v.damage) },
      description: `Links and chains two cards together on the board. Match both in the same match for +${num(v.damage)} base damage; matching just one leaves it Sticky on the board.`,
      shortDescription: `Chains 2 cards together: match both for +${num(v.damage)} (alone stays Sticky)`,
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
    stats: { chance: { label: 'Thorn chance', unit: '%', base: 10, perLevel: 5, byLevel: [10, 10, 15, 15, 20] }, damage: { label: 'Thorn damage', unit: 'dmg', base: 24, perLevel: 10 } },
    build: v => ({
      modifiers: { thornChance: d1(v.chance), thornDamage: d1(v.damage) },
      description: `${num(v.chance)}% chance a new card grows thorns (one at a time). Match it within ${T.thornMs / 1000}s for +${num(v.damage)} base damage (extra time on 4+ feature boards), or lose 1 heart when time runs out.`,
      shortDescription: `${num(v.chance)}% thorn cards: clear in time for +${num(v.damage)} damage, or lose 1 heart`,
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
    stats: { gold: { label: 'Golden card damage', unit: 'dmg', base: 30, perLevel: 10 } },
    build: v => ({
      modifiers: { rustGold: d1(v.gold) },
      description: `Every card loses 1 damage for each match it sits unused (never below 0). Once the oldest card has sat for ${T.rustSets} matches, it turns golden for +${num(v.gold)} base damage and +${T.rustCoins} coins.`,
      shortDescription: `Cards lose 1 damage each match; after ${T.rustSets} matches the oldest turns golden (+${num(v.gold)} & +${T.rustCoins} coins)`,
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
    stats: { damage: { label: 'Tar Pit damage', unit: 'dmg', base: 11, perLevel: 3.5, byLevel: [11, 14, 18, 22, 25] } },
    build: v => ({
      modifiers: { tarDamage: d1(v.damage) },
      description: `Makes one row Sticky each wave (cards take 2 matches to clear). Every match using a card in that Sticky row deals +${num(v.damage)} base damage.`,
      shortDescription: `Sticky row (2 hits per card): matches touching it deal +${num(v.damage)} damage`,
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
    stats: { chance: { label: 'Decoy chance', unit: '%', base: 25, perLevel: 5 }, damage: { label: 'Decoy damage', unit: 'dmg', base: 48, perLevel: 18 } },
    build: v => ({
      modifiers: { decoyChance: d1(v.chance), decoyDamage: d1(v.damage) },
      description: `${num(v.chance)}% chance a new card arrives as an unmarked decoy: identical to another card except for 1 changed feature. Match a decoy with its original in the same match for +${num(v.damage)} base damage.`,
      shortDescription: `${num(v.chance)}% unmarked near-copies: match the pair together for +${num(v.damage)} damage`,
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
    stats: { chance: { label: 'Fuse chance', unit: '%', base: 20, perLevel: 5, byLevel: [20, 20, 25, 25, 30] }, damage: { label: 'Long-fuse damage', unit: 'dmg', base: 18, perLevel: 8 } },
    build: v => ({
      modifiers: { fuseChance: d1(v.chance), fuseDamage: d1(v.damage) },
      description: `${num(v.chance)}% chance a new card carries a ${T.fuseMs / 1000}s fuse. Match it in its final ${T.fuseHotMs / 1000}s for +${num(v.damage)} base damage and 2 ignited cards, or it burns out into a dud.`,
      shortDescription: `${num(v.chance)}% fused cards: match in last ${T.fuseHotMs / 1000}s for +${num(v.damage)} & 2 fires`,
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
    stats: { damage: { label: 'Thawed card damage', unit: 'dmg', base: 64, perLevel: 16 } },
    build: v => ({
      modifiers: { frozenDamage: d1(v.damage) },
      description: `Freezes 1 card on the board so it can't be matched. After ${T.iceSets} of your matches it thaws into a Holo card worth +${num(v.damage)} base damage, then a new card freezes.`,
      shortDescription: `Freezes 1 card; thaws Holo after ${T.iceSets} matches for +${num(v.damage)} damage`,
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
      start: { label: 'Chest floor', unit: 'dmg', base: 10, perLevel: 7, tunable: false },
      growth: { label: 'Growth per match', unit: 'dmg', base: 8, perLevel: 5 },
    },
    build: v => ({
      modifiers: { chestStart: r(v.start), chestGrowth: d1(v.growth) },
      description: `Puts a Chest Mark on 1 card starting at +${r(v.start)} base damage and +2 coins. Every match you skip it adds +${num(v.growth)} damage and +1 coin, while a mistake resets it back to +${r(v.start)}.`,
      shortDescription: `Chest Mark starts at +${r(v.start)} & +2 coins (+${num(v.growth)} each skipped match); mistakes reset`,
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
    stats: { damage: { label: 'Tightrope damage', unit: 'dmg', base: 7, perLevel: 3.5, byLevel: [7, 10, 14, 18, 21] } },
    build: v => ({
      modifiers: { tightropeDamage: d1(v.damage) },
      description: `Making a match on or next to a spot from your last match deals +${num(v.damage)} base damage. Stepping off the rope deals 30% less damage.`,
      shortDescription: `Matches touching your last match deal +${num(v.damage)}; off-rope deals 30% less`,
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
    stats: { damage: { label: 'Hot Potato damage', unit: 'dmg', base: 16, perLevel: 8 } },
    build: v => ({
      modifiers: { potatoDamage: d1(v.damage) },
      description: `Puts a Hot Potato Mark on 1 card that jumps every ${T.potatoMs / 1000}s. Matching it deals +${num(v.damage)} base damage and ignites a card, but mistakes cost +1 extra heart while it is out.`,
      shortDescription: `Hot Potato Mark: +${num(v.damage)} damage & fire when matched; mistakes cost +1 heart`,
    }),
  },

  // ═══ New Armory Weapons (Spatial, Board Craft & Gambles) ═════════════════

  // ── Card Lasso: quadratic bounding-box damage on caught untouched cards
  {
    id: 'card-lasso',
    name: 'Card Lasso',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'Wide loop, heavy haul.',
    icon: 'delapouite/lasso',
    effects: {},
    maxCount: 1,
    stats: {
      perCard: { label: 'Damage per boxed card', unit: 'dmg', base: 1, perLevel: 0.25, byLevel: [1, 1.2, 1.5, 1.8, 2] },
    },
    build: v => ({
      modifiers: { lassoPerCard: d1(v.perCard) },
      description: `Draws a box around your 3 matched cards. When untouched cards are caught inside, every card in the box adds +${num(v.perCard)} base damage and each caught card gains +1 temporary Card Power.`,
      shortDescription: `Box untouched cards inside your match: +${num(v.perCard)} base damage per card in box & +1 Power each`,
    }),
  },

  // ── Bowling Ball: 2 in a line bowls the row/column; all 3 in a line STRIKES 5×
  {
    id: 'bowling-ball',
    name: 'Bowling Ball',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'Keep it straight down the lane.',
    icon: 'delapouite/bowling-strike',
    effects: {},
    maxCount: 1,
    stats: {
      damage: { label: 'Bowling pin damage', unit: 'dmg', base: 3, perLevel: 1.5, byLevel: [3, 4, 6, 8, 9] },
    },
    build: v => ({
      modifiers: { bowlingDamage: d1(v.damage) },
      description: `Matching 2 cards in the same row or column bowls through the rest of that line for +${num(v.damage)} damage per smashed card. Matching all 3 in one row or column scores a STRIKE for +${num(d1(v.damage * T.bowlingStrikeHits))} base damage (${T.bowlingStrikeHits}× pin damage)!`,
      shortDescription: `2 in a line bowls that row or column (+${num(v.damage)}/card); all 3 in a line STRIKES for +${num(d1(v.damage * T.bowlingStrikeHits))} damage`,
    }),
  },

  // ── Board Pendulum: swing top half ↔ bottom half for escalating hits & center blasts
  {
    id: 'board-pendulum',
    name: 'Board Pendulum',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'Tick up top, tock down low.',
    icon: 'delapouite/pendulum-swing',
    effects: {},
    maxCount: 1,
    stats: {
      damage: { label: 'Damage per swing', unit: 'dmg', base: 7, perLevel: 3 },
    },
    build: v => ({
      modifiers: { pendulumDamage: d1(v.damage) },
      description: `Alternate matches entirely in the top half and bottom half of the board. Each clean swing adds +${num(v.damage)} stacked base damage and blasts ${T.pendulumCenterBlast} middle cards on swing 2+ (matching outside the lit half resets the streak).`,
      shortDescription: `Swing top half ↔ bottom half for +${num(v.damage)} stacked damage & middle blasts`,
    }),
  },

  // ── Long Shot: non-touching match multiplier scaling with untouched cards between
  {
    id: 'long-shot',
    name: 'Long Shot',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'The further apart they sit, the harder it lands.',
    icon: 'delapouite/spyglass',
    effects: {},
    maxCount: 1,
    stats: {
      basePct: { label: 'Base spacing bonus', unit: '%', base: 10, perLevel: 5, byLevel: [10, 15, 20, 25, 30] },
      perCardPct: { label: 'Bonus per card between', unit: '%', base: 5, perLevel: 1.25, byLevel: [5, 5, 5, 5, 10] },
    },
    build: v => ({
      modifiers: { longShotBasePct: d1(v.basePct), longShotPerCardPct: d1(v.perCardPct) },
      description: `Match 3 cards that don't touch each other for +${num(v.basePct)}% match damage, plus +${num(v.perCardPct)}% more for every untouched card between them.`,
      shortDescription: `Non-touching matches deal +${num(v.basePct)}% (+${num(v.perCardPct)}% per card between)`,
    }),
  },

  // ── Bingo Card: stamp matched board spots; finish a line for an escalating BINGO blast
  {
    id: 'bingo-card',
    name: 'Bingo Card',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'Daub the grid, shout the word.',
    icon: 'delapouite/bingo',
    effects: {},
    maxCount: 1,
    stats: {
      damage: { label: 'Bingo blast damage', unit: 'dmg', base: 10, perLevel: 5 },
    },
    build: v => ({
      modifiers: { bingoDamage: d1(v.damage) },
      description: `Every matched card stamps its spot on the board. Complete any row, column, or diagonal to yell BINGO — blasting that line for +${num(v.damage)} damage, clearing stamps, and adding +${T.bingoEscalation} to future Bingos.`,
      shortDescription: `Stamp matched spots; finish a line for a +${num(v.damage)} BINGO blast (+${T.bingoEscalation} each time)`,
    }),
  },

  // ── Falling Tiles: Tetris column gravity charging dropped cards with Card Power
  {
    id: 'falling-tiles',
    name: 'Falling Tiles',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Gravity does the heavy lifting.',
    icon: 'delapouite/falling-blocks',
    effects: {},
    maxCount: 1,
    stats: {
      power: { label: 'Card Power per row fallen', unit: 'dmg', base: 2, perLevel: 1 },
    },
    build: v => ({
      modifiers: { fallingPower: d1(v.power) },
      description: `Matched spots pull cards above them straight down like blocks, with fresh cards arriving at the top. Every row a card falls adds +${num(v.power)} temporary Card Power to it.`,
      shortDescription: `Cards drop down to fill gaps; +${num(v.power)} Card Power per row fallen`,
    }),
  },

  // ── Trash Compactor: shrinks the board by 1 each match; 6-card Slam Wipe reopens it
  {
    id: 'trash-compactor',
    name: 'Trash Compactor',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'The walls keep closing until something snaps.',
    icon: 'delapouite/crusher',
    effects: {},
    maxCount: 1,
    stats: {
      crush: { label: 'Crush damage per match', unit: 'dmg', base: 5, perLevel: 2 },
      slam: { label: 'Compactor Slam damage', unit: 'dmg', base: 18, perLevel: 6 },
    },
    build: v => ({
      modifiers: { compactorCrushDamage: d1(v.crush), compactorSlamDamage: d1(v.slam) },
      description: `Every match shrinks the board by 1 card, crushing it into the enemy for +${num(v.crush)} damage. At ${T.compactorSlamFloor} cards, the walls slam shut for +${num(v.slam)} damage, a Board Wipe, and a full reopen.`,
      shortDescription: `Shrinks board by 1 each match (+${num(v.crush)}); at ${T.compactorSlamFloor} cards, +${num(v.slam)} Slam Wipe`,
    }),
  },

  // ── Giant Card: merges 4 neighboring cards into 1 Giant Card for ×3→×4 damage
  {
    id: 'giant-card',
    name: 'Giant Card',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'Hard to miss. Harder to fit on the table.',
    icon: 'delapouite/giant-card',
    effects: {},
    maxCount: 1,
    stats: {
      mult: { label: 'Giant Card multiplier', unit: '×', base: 3, perLevel: 0.1, byLevel: [3, 3.1, 3.2, 3.3, 3.4] },
    },
    build: v => ({
      modifiers: { giantCardMult: Math.round(v.mult * 100) / 100 },
      description: `Merges 4 neighboring cards into 1 Giant Card (leaving 3 fewer cards on the board to scan). Matching the Giant Card multiplies your match by ×${m2(v.mult)}.`,
      shortDescription: `Merges 4 cards into 1 Giant Card; matching it deals ×${m2(v.mult)} damage`,
    }),
  },

  // ── Paint Roller: same-color match repaints touching cards that color + Card Power
  {
    id: 'paint-roller',
    name: 'Paint Roller',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'One coat covers the whole neighborhood.',
    icon: 'delapouite/paint-roller',
    effects: {},
    maxCount: 1,
    stats: {
      power: { label: 'Splashed Card Power', unit: 'dmg', base: 2, perLevel: 1, byLevel: [2, 3, 4, 5, 6] },
    },
    build: v => ({
      modifiers: { paintPower: d1(v.power) },
      description: `Matching 3 cards of the same color splashes that exact color onto every touching card on the board and gives each one +${num(v.power)} temporary Card Power.`,
      shortDescription: `Same-color matches paint touching cards that color with +${num(v.power)} Card Power`,
    }),
  },

  // ── Neat Freak: auto-sorts board by Color & Shape; touching 3-card clusters deal ×1.5+
  {
    id: 'neat-freak',
    name: 'Neat Freak',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'A place for every shape, and every color in its place.',
    icon: 'delapouite/feather-duster',
    effects: {},
    maxCount: 1,
    stats: {
      pct: { label: 'Touching cluster bonus', unit: '%', base: 60, perLevel: 10, byLevel: [60, 70, 80, 90, 100] },
    },
    build: v => ({
      modifiers: { neatClusterPct: r(v.pct) },
      description: `Automatically sorts the whole board neatly by color and shape after every match. Matching 3 cards sitting together in one touching cluster deals +${num(v.pct)}% damage.`,
      shortDescription: `Auto-sorts board by color & shape; 3-card touching clusters deal +${num(v.pct)}%`,
    }),
  },

  // ── Polar Opposites: share no colors or no shapes with your last match for ×2+
  {
    id: 'polar-opposites',
    name: 'Polar Opposites',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'Fire and lightning never agree, and that is the point.',
    icon: 'delapouite/polar-star',
    effects: {},
    maxCount: 1,
    stats: {
      mult: { label: 'Opposite match multiplier', unit: '×', base: 2, perLevel: 0.2, byLevel: [2, 2.2, 2.4, 2.6, 2.8] },
    },
    build: v => ({
      modifiers: { polarMultPct: Math.round((v.mult - 1) * 100) },
      description: `Make a match sharing no colors with your last match (like Orange → Blue) or no shapes (like Circles → Bolts) to deal ×${m2(v.mult)} damage.`,
      shortDescription: `Share no colors or no shapes with your last match for ×${m2(v.mult)} damage`,
    }),
  },

  // ── Keystone Crown: pure scanning utility crowning top hub card(s) with ZERO bonus damage
  {
    id: 'keystone-crown',
    name: 'Keystone Crown',
    rarity: 'common',
    level: 1,
    price: 10,
    description: '',
    shortDescription: '',
    flavorText: 'Follow the gem and every match falls into view.',
    icon: 'delapouite/keystone-crown',
    effects: {},
    maxCount: 1,
    stats: {
      crowns: { label: 'Crowned hub cards', unit: 'count', base: 1, perLevel: 0.5, byLevel: [1, 1, 2, 2, 3], whole: true, tunable: false },
    },
    build: v => {
      const n = r(v.crowns);
      return {
        modifiers: { keystoneCrowns: n },
        description:
          n === 1
            ? 'Crowns the 1 card on the board that belongs to the most possible matches and shows its match count. Pure scanning aid — adds no bonus damage.'
            : `Crowns the top ${n} cards on the board that belong to the most possible matches and shows their match counts. Pure scanning aid — adds no bonus damage.`,
        shortDescription:
          n === 1
            ? 'Crowns the #1 hub card with its live match count (no bonus damage)'
            : `Crowns the top ${n} hub cards with their live match counts (no bonus damage)`,
      };
    },
  },

  // ── Golden Goose: protect the fragile Golden Egg to hatch Holo & Gold cards
  {
    id: 'golden-goose',
    name: 'Golden Goose',
    rarity: 'common',
    level: 1,
    price: 12,
    description: '',
    shortDescription: '',
    flavorText: 'Do not crack the egg before it pays for the farm.',
    icon: 'delapouite/golden-egg',
    effects: {},
    maxCount: 1,
    stats: {
      holoChance: { label: 'Holo hatch chance', unit: '%', base: 35, perLevel: 7.5, byLevel: [35, 45, 55, 60, 65] },
      coins: { label: 'Gold egg coins', unit: 'count', base: 3, perLevel: 1, whole: true, tunable: false },
    },
    build: v => ({
      modifiers: { gooseHoloChance: d1(v.holoChance), gooseGoldCoins: r(v.coins) },
      description: `Places 1 fragile Golden Egg on a card each wave. Every match made without touching it hatches a Holo (${num(v.holoChance)}%) or Gold (+${r(v.coins)} coins) card elsewhere; matching the Egg breaks it for the wave.`,
      shortDescription: `Protect the Golden Egg: every match without it hatches a Holo or Gold card`,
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
  'card-lasso', 'bowling-ball', 'board-pendulum', 'long-shot', 'bingo-card', 'falling-tiles', 'trash-compactor',
  'giant-card', 'paint-roller', 'neat-freak', 'polar-opposites', 'keystone-crown', 'golden-goose',
];
export const UNDERSTUDY_ID = 'understudy';
