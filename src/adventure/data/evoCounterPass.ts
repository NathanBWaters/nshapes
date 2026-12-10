/**
 * Curated Shared Evolution Counter (`{evo}`) Integration Pass across the 180 Evolutions.
 *
 * Exact split across the 180 Armory evolutions:
 *  - ~30% (54 evolutions): `replace_ascend` — strips bespoke `onAscend` micro-multipliers
 *    so the shared battle `{evo}` counter IS their clean, single-lever scaling engine.
 *  - ~48% (86 evolutions): `augment_ascend` — preserves existing mechanics & `onAscend`
 *    while adding clean `{evo}` scaling on top.
 *  - ~22% (40 evolutions): untouched pure originals (board sculptors, utilities, iconic finishers).
 *
 * 4-Tier Effort-to-Scaling Ladder (zero `^` symbols, Mom-readable plain English):
 *  - Tier 1 Additive (`N + {evo}`): easy/reliable evolutions.
 *  - Tier 2 Linear (`N × {evo}` / `× {evo}`): tactical hunt & board-shaping evolutions.
 *  - Tier 3 Polynomial (`{evo} × {evo}` & `{evo} × {evo} × {evo}`): hard Tier-2/3 evolutions.
 *  - Tier 4 Nuclear (`2^E` "doubles for every {evo}" & `3^E` "triples for every {evo}"):
 *    strictly on hard Tier-3 evolutions, firing ON MATCH while active with a conditional
 *    match requirement so Balatro K/M/B/e15 hits feel earned.
 *
 * Also defines Synergy Graph Node #31 (`evolutions`) Enablers, Mega-Payoffs, and
 * Brotato Anti-Evo Tradeoffs (cash in `{evo}` or suppress evolutions for cross-system gains).
 */
import type { EvoScaleFormula, EvoScalingSpec } from './evoScaling';
import type { Condition, Effect, Modifiers, Rule, SynergyAttrId } from '../rules/types';

export type EvoCounterPassMode = 'replace_ascend' | 'augment_ascend';

export interface EvoCounterOverride {
  mode: EvoCounterPassMode;
  tagline: string;
  shortVerb: string;
  evoScaling?: EvoScalingSpec;
  addModifiers?: Partial<Modifiers>;
  addRules?: Rule[];
  addOpeningEffects?: Effect[];
  addAscendEffects?: Effect[];
  addEnables?: readonly SynergyAttrId[];
  addPayoffs?: readonly SynergyAttrId[];
  addAnti?: readonly SynergyAttrId[];
  /** Strip legacy filler `addFightMult` effects replaced by `{evo}` scaling. */
  stripLegacyFightMult?: boolean;
  /** Keep opening `addFightMult` when `stripLegacyFightMult` is true. */
  keepOpeningFightMult?: boolean;
  /** Strip legacy `setMultPerScale` replaced by `{evo}` scaling. */
  stripLegacySetMultPerScale?: boolean;
  /** Strip legacy `conditionalMultiplier` replaced by `{evo}` scaling. */
  stripLegacyConditionalMult?: boolean;
  /** Strip legacy `nextSetMultiplier` replaced by `{evo}` scaling. */
  stripLegacyNextSetMult?: boolean;
}

const F = {
  add: (base: number, step = 1): EvoScaleFormula => (step === 1 ? { kind: 'add', base } : { kind: 'add', base, step }),
  mul: (coeff: number): EvoScaleFormula => ({ kind: 'mul', coeff }),
  pow2: (coeff = 1): EvoScaleFormula => (coeff === 1 ? { kind: 'pow2' } : { kind: 'pow2', coeff }),
  pow3: (coeff = 1): EvoScaleFormula => (coeff === 1 ? { kind: 'pow3' } : { kind: 'pow3', coeff }),
  exp: (base: number, coeff = 1): EvoScaleFormula => (coeff === 1 ? { kind: 'exp', base } : { kind: 'exp', base, coeff }),
};

const dmg = (
  formula: EvoScaleFormula,
  when?: Condition[],
  label?: string
): Pick<EvoCounterOverride, 'evoScaling' | 'addModifiers'> => ({
  evoScaling: { formula, target: 'damage' },
  addModifiers: { evoDamage: [{ ...(when ? { when } : {}), formula, ...(label ? { label } : {}) }] },
});

const mult = (
  formula: EvoScaleFormula,
  when?: Condition[],
  label?: string
): Pick<EvoCounterOverride, 'evoScaling' | 'addModifiers'> => ({
  evoScaling: { formula, target: 'mult' },
  addModifiers: { evoMultiplier: [{ ...(when ? { when } : {}), formula, ...(label ? { label } : {}) }] },
});

/**
 * Curated overrides keyed by canonical evolution ID (`weaponId:evoSlug`).
 * Merged non-destructively inside `evo()` in `weaponEvolutions.ts` so every
 * existing synergy edge, condition, and board-sculpting rule is preserved 100%.
 */
export const EVO_COUNTER_PASS: Readonly<Record<string, EvoCounterOverride>> = {
  // ═══════════════════════════════════════════════════════════════════════════
  // 1. TIER 4 NUCLEAR EXPONENTIAL — 3^E ("triples for every {evo}") [4 APEX]
  //    Hard Tier-3 unlock + brutal conditional match requirement while active!
  // ═══════════════════════════════════════════════════════════════════════════
  'long-fuse:countdown-rush': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(3), [{ kind: 'cardInSet', tag: 'hot_fuse_final_2s' }], 'Countdown Rush'),
    addPayoffs: ['evolutions'],
    tagline: 'Matching a Fuse in its final 2 seconds ignites 3 cards and triples Match damage for every {evo}.',
    shortVerb: 'Final-2s Fuse: ×3 per {evo}',
  },
  'thorn-bush:rose-garden': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(3), [{ kind: 'cardInSet', tag: 'thorn_final_3s' }], 'Rose Garden'),
    addPayoffs: ['evolutions'],
    tagline: 'Clearing a Thorn in its final 3 seconds heals 1 heart with Pink Holo and triples Match damage for every {evo}.',
    shortVerb: 'Final-3s Thorn: ×3 per {evo}',
  },
  'tightrope:compass-walk': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(3), [{ kind: 'setInSingleRow' }, { kind: 'tightropeStreakAtLeast', n: 3 }], 'Compass Walk'),
    addPayoffs: ['evolutions'],
    tagline: 'Same-row Tightrope matches add +4 row Board-Slot Power, and at 3+ streak they triple Match damage for every {evo}.',
    shortVerb: 'Row Tightrope (3+): ×3 per {evo}',
  },
  'devils-bargain:faustian-zenith': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(3), [{ kind: 'heartsAtMost', n: 1 }], 'Faustian Zenith'),
    addPayoffs: ['evolutions'],
    tagline: 'You cannot heal (blocked heals blast 2×2 for +1 empty Max Heart), and Matches at 1 heart triple damage for every {evo}.',
    shortVerb: 'No heal; at 1♥: ×3 per {evo}',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. TIER 4 NUCLEAR EXPONENTIAL — 2^E ("doubles for every {evo}") [10 APEX]
  //    Hard Tier-3 unlock + conditional match requirement while active!
  // ═══════════════════════════════════════════════════════════════════════════
  'blast-powder:supernova-core': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(2), [{ kind: 'traitMatch', match: { number: 'diff' } }], 'Supernova Core'),
    addPayoffs: ['evolutions'],
    tagline: 'Blasts start at 5% Wipe odds (+10% per 1-2-3 Match), and 1-2-3 Matches double damage for every {evo}.',
    shortVerb: '1-2-3 Wipe odds; 1-2-3: ×2 per {evo}',
  },
  'rainbow-charm:spectrum-flare': {
    mode: 'augment_ascend',
    ...mult(
      F.exp(2),
      [{ kind: 'traitMatch', match: { fourFeatureRainbow: true } }, { kind: 'evoCounterAtLeast', n: 3 }],
      'Spectrum Flare'
    ),
    addPayoffs: ['evolutions'],
    tagline: 'Turns Shading ON for 15s (×1.25 matches); 4-feature Rainbows repeat ×1.25, grow Slots ×1.5, and at 3+ {evo} double per {evo}.',
    shortVerb: 'Shading 15s ×1.25; 3+{evo} Rainbow ×2/{evo}',
  },
  'pinata:powder-keg': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(2), [{ kind: 'cardInSet', tag: 'pinata', min: 2 }], 'Powder Keg'),
    addPayoffs: ['evolutions'],
    tagline: 'Circle matches hang a Piñata; matching 2 Piñatas in one match wipes the board and doubles damage for every {evo}.',
    shortVerb: '2 Piñatas: Wipe & ×2 per {evo}',
  },
  'war-drum:thunder-anthem': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(2), [{ kind: 'comboAtLeast', n: 4 }], 'Thunder Anthem'),
    addPayoffs: ['evolutions'],
    tagline: 'Combo steps add +15 board Slot Power, Parries add +2 Combo & +1.5s Stagger, and 4+ Combo Matches double for every {evo}.',
    shortVerb: '4+ Combo: ×2 per {evo}',
  },
  'bounty-poster:most-wanted': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(2), [{ kind: 'cardInSet', tag: 'wanted' }, { kind: 'foeStaggered' }], 'Most Wanted'),
    addPayoffs: ['evolutions'],
    tagline: 'Parrying claims all Wanted cards; matching a Wanted card on a Staggered foe doubles damage for every {evo}.',
    shortVerb: 'Staggered Wanted: ×2 per {evo}',
  },
  'glass-sword:knife-edge-parry': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(2), [{ kind: 'hasShield' }, { kind: 'foeStaggered' }], 'Knife-Edge Parry'),
    addPayoffs: ['evolutions'],
    tagline: 'Give up 1 Max Heart so Glass never breaks and Parries are Perfect; Staggered Shield matches double for every {evo}.',
    shortVerb: 'Perfect Parries; Staggered+Shield: ×2/{evo}',
  },
  'tar-pit:quicksand-snare': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(2), [{ kind: 'setInTarRow' }], 'Quicksand Snare'),
    addPayoffs: ['evolutions'],
    tagline: 'Matching all 3 cards inside the Tar row adds +4 row Slot Power and doubles Match damage for every {evo}.',
    shortVerb: 'All-Tar Match: +4 row & ×2 per {evo}',
  },
  'field-stone:horizon-monolith': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(2), [{ kind: 'boardAtLeast', n: 15 }], 'Horizon Monolith'),
    addPayoffs: ['evolutions'],
    tagline: 'Add 6 cards and make the whole board Sticky; while at 15+ cards, Matches double damage for every {evo}.',
    shortVerb: '+6 Sticky; 15+ cards: ×2 per {evo}',
  },
  'mending-charm:sanctuary-pulse': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(2), [{ kind: 'foeStaggered' }], 'Sanctuary Pulse'),
    addPayoffs: ['evolutions'],
    tagline: 'Parrying at full hearts spends 1 heart for +3 board cards, and Staggered Matches double damage for every {evo}.',
    shortVerb: 'Full-♥ Parry +3; Staggered: ×2 per {evo}',
  },
  'chrono-shard:time-sight': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...mult(F.exp(2), [{ kind: 'frozen' }], 'Time Sight'),
    addPayoffs: ['evolutions'],
    tagline: 'Freeze time for 4s (Board Wipes freeze time), and Matches while Frozen double damage for every {evo}.',
    shortVerb: 'Freeze 4s; Frozen Matches: ×2 per {evo}',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. NODE #31 SPECIALISTS — ENABLERS (pump {evo} directly) [7]
  // ═══════════════════════════════════════════════════════════════════════════
  'catalyst-prism:ignition-catalyst': {
    mode: 'augment_ascend',
    addEnables: ['evolutions'],
    addRules: [
      {
        trigger: { on: 'manualSet' },
        when: [{ kind: 'holoOnBoardAtLeast', n: 1 }],
        effects: [{ do: 'bumpEvoCounter', amount: 1 }],
        maxPerTurn: 1,
        callout: '+1 EVO!',
      },
    ],
    tagline: 'Drains 1 Holo card each match to charge other evolutions, stamp +4 Slot Power, and add +1 {evo}.',
    shortVerb: 'Drain Holo → charge evos & +1 {evo}',
  },
  'catalyst-prism:prism-cannon': {
    mode: 'augment_ascend',
    addEnables: ['evolutions'],
    addPayoffs: ['evolutions'],
    evoScaling: { formula: F.pow2(), target: 'damage' },
    addModifiers: {
      evoGainBonus: 1,
      evoDamage: [{ when: [{ kind: 'traitMatch', match: { shape: 'diamond' } }], formula: F.pow2(), label: 'Prism Cannon' }],
    },
    tagline: 'Every evolution grants +1 extra {evo}; Rainbow and Triangle matches fire a Holo laser (+15% Blasts) for +{evo} × {evo}.',
    shortVerb: '+1 extra {evo}; Tri laser +{evo}×{evo}',
  },
  'encore-mask:second-act': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    addEnables: ['evolutions'],
    addPayoffs: ['evolutions'],
    evoScaling: { formula: F.mul(6), target: 'damage' },
    addModifiers: {
      evoDamage: [{ formula: F.mul(6), label: 'Second Act' }],
    },
    addRules: [
      {
        trigger: { on: 'evolutionAscend', otherOnly: true },
        effects: [{ do: 'bumpEvoCounter', amount: 1 }],
        maxPerTurn: 1,
        callout: 'Encore +1 EVO!',
      },
    ],
    tagline: 'When another evolution triggers, fire a Pink Echo for +1 extra {evo}, and all matches deal +6 × {evo} damage.',
    shortVerb: 'Other evo: Pink Echo +1 {evo}; +6 × {evo}',
  },
  'encore-mask:curtain-of-gold': {
    mode: 'augment_ascend',
    addEnables: ['evolutions'],
    addPayoffs: ['evolutions'],
    evoScaling: { formula: F.pow2(), target: 'damage' },
    addModifiers: {
      evoGainBonus: 1,
      evoDamage: [{ formula: F.pow2(), label: 'Curtain of Gold' }],
    },
    tagline: 'Other evos recharge 25% faster, grant +1 {evo} (+15 coins), spend 3s for ×1.2 & +10% scaling, and add {evo} × {evo}.',
    shortVerb: 'Fast evos +1 {evo}; ×1.2 & +{evo}×{evo}',
  },
  'echo-stone:resonance-wave': {
    mode: 'augment_ascend',
    addEnables: ['evolutions'],
    addRules: [
      {
        trigger: { on: 'trapDefused' },
        effects: [{ do: 'bumpEvoCounter', amount: 1 }],
        maxPerTurn: 1,
        callout: '+1 EVO!',
      },
    ],
    tagline: 'Echo Matches target traps, Marks, and Holo first; defusing traps adds +20% Echo chance and +1 {evo}.',
    shortVerb: 'Defuse traps → +20% Echo & +1 {evo}',
  },
  'chrono-shard:chronosphere': {
    mode: 'augment_ascend',
    addEnables: ['evolutions'],
    addRules: [
      {
        trigger: { on: 'set' },
        when: [{ kind: 'traitMatch', match: { shape: 'squiggle' } }],
        effects: [{ do: 'bumpEvoCounter', amount: 1 }],
        everyNth: 2,
        callout: 'Chrono +1 EVO!',
      },
    ],
    tagline: 'Bolt matches refill 1 Bolt, add +2s, charge other evolutions, and add +1 {evo} every 2nd Bolt match.',
    shortVerb: 'Bolts +2s, charge evos & +1 {evo}',
  },
  'understudy:body-double': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    addEnables: ['evolutions'],
    addRules: [
      {
        trigger: { on: 'manualSet' },
        when: [{ kind: 'shadingActive' }],
        effects: [{ do: 'bumpEvoCounter', amount: 1 }],
        everyNth: 2,
        callout: 'Double +1 EVO!',
      },
    ],
    tagline: 'Turn Shading ON for 12s; your left weapon fires twice during Shading and every 2nd Shaded match adds +1 {evo}.',
    shortVerb: 'Shading 12s; left ×2 & +1 {evo}',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. NODE #31 SPECIALISTS — BROTATO ANTI-EVO TRADEOFFS [6]
  //    Cash in {evo} or suppress evolutions to supercharge another system!
  // ═══════════════════════════════════════════════════════════════════════════
  'fortunes-favor:golden-touch': {
    mode: 'augment_ascend',
    addAnti: ['evolutions'],
    addRules: [
      {
        trigger: { on: 'manualSet' },
        when: [{ kind: 'evoCounterAtLeast', n: 3 }],
        effects: [{ do: 'spendEvoCounter', amount: 'all', minRequired: 3, perSpent: { coinsEach: 15 } }],
        everyNth: 3,
        callout: 'EVO Cash-In!',
      },
    ],
    tagline: 'Gain +5% damage per 10 coins (up to double); every 3rd match at 3+ {evo} cashes in all {evo} for +15 coins each.',
    shortVerb: 'Cash in 3+ {evo} → +15¢ each',
  },
  'soul-harvest:reapers-toll': {
    mode: 'augment_ascend',
    addAnti: ['evolutions'],
    addRules: [
      {
        trigger: { on: 'hurt' },
        when: [{ kind: 'evoCounterAtLeast', n: 2 }],
        effects: [
          {
            do: 'spendEvoCounter',
            amount: 2,
            minRequired: 2,
            thenEffects: [{ do: 'heal', amount: 1 }, { do: 'shield', amount: 1, scope: 'fight' }],
          },
        ],
        maxPerTurn: 1,
        callout: 'Soul Cash-In!',
      },
    ],
    tagline: 'Every 3 full-heart heals burst for 30 (+1 Max Heart); when hurt, spend 2 {evo} to heal 1 heart and gain a Shield.',
    shortVerb: 'Spend 2 {evo} on hit → +1♥ & Shield',
  },
  'catalyst-prism:harmonic-convergence': {
    mode: 'augment_ascend',
    addAnti: ['evolutions'],
    addRules: [
      {
        trigger: { on: 'manualSet' },
        when: [{ kind: 'holoOnBoardAtLeast', n: 3 }, { kind: 'evoCounterAtLeast', n: 1 }],
        effects: [
          {
            do: 'spendEvoCounter',
            amount: 'all',
            minRequired: 1,
            perSpent: { slotPowerEach: 4, slotPowerTarget: 'all' },
          },
        ],
        callout: 'Spectrum Cash-In!',
      },
    ],
    tagline: 'At 3+ Holo, drain all Holo (+5 Slot Power & +30% each) and cash in all {evo} (+4 board Slot Power each), then ends.',
    shortVerb: 'Cash in Holo + {evo} → Slot Power',
  },
  'hot-potato:volcanic-toss': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    addAnti: ['evolutions'],
    addOpeningEffects: [
      {
        do: 'suppressEvolution',
        target: 'other',
        thenEffects: [{ do: 'heal', amount: 1 }, { do: 'ignite', count: 3 }],
      },
    ],
    tagline: 'Suppresses another evolution to heal 1 heart and ignite 3 cards; Blue Hot Potatoes quench Fire to heal 1 and grant 1 Grace.',
    shortVerb: 'Suppress evo → Heal + Burn; Blue heals',
  },
  'odd-one-out:outlier-surge': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    addAnti: ['evolutions'],
    addModifiers: {
      suppressOtherEvos: true,
      conditionalMultiplier: [{ when: [{ kind: 'diffCount', n: 1 }], multiplier: 2.5 }],
    },
    tagline: 'Stops other weapons from evolving and banishes Orange; non-Orange 1-diff matches deal ×2.5 damage and +1 Combo.',
    shortVerb: 'Stop other evos; 1-diff matches ×2.5',
  },
  'greedy-chest:kings-vault': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    addAnti: ['evolutions'],
    addRules: [
      {
        trigger: { on: 'trick', kind: 'chest' },
        when: [{ kind: 'evoCounterAtLeast', n: 4 }],
        effects: [
          {
            do: 'spendEvoCounter',
            amount: 'all',
            minRequired: 4,
            perSpent: { coinsEach: 10 },
            thenEffects: [{ do: 'wipeBoard' }],
          },
        ],
        callout: 'Vault Cash-In!',
      },
    ],
    tagline: 'Board Wipes double all Chest loot; opening a Chest at 4+ {evo} cashes in all {evo} for a Wipe and +10 coins each.',
    shortVerb: 'Cash in 4+ {evo} on Chest → Wipe & ¢',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 5. TIER 3 POLYNOMIAL — CUBED ({evo} × {evo} × {evo}) [10 APEX TIER-3]
  // ═══════════════════════════════════════════════════════════════════════════
  'encore-mask:standing-ovation': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow3(), [{ kind: 'evoCounterAtLeast', n: 3 }], 'Standing Ovation'),
    addPayoffs: ['evolutions'],
    tagline: 'Other weapon evolutions heal 1 heart (+2 Max Hearts cap); at 3+ {evo}, matches multiply by {evo} × {evo} × {evo}.',
    shortVerb: 'Evos heal; 3+ {evo}: ×({evo}×{evo}×{evo})',
  },
  'amplifier-coil:overvolt-arc': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow3(), [{ kind: 'weaponTriggeredThisSet', weaponId: 'amplifier-coil' }], 'Overvolt Arc'),
    addPayoffs: ['evolutions'],
    tagline: 'When Amplifier Coil fires, those slots refill as all Bolts and multiply Match damage by {evo} × {evo} × {evo}.',
    shortVerb: 'Coil fire → Bolts & ×({evo}×{evo}×{evo})',
  },
  'collectors-album:foil-edition': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow3(), [{ kind: 'holoOnBoardAtLeast', n: 4 }], 'Foil Edition'),
    addPayoffs: ['evolutions'],
    tagline: 'Album pages turn 2 cards Holo (completing fires Echo); with 4+ Holo on board, matches multiply by {evo} × {evo} × {evo}.',
    shortVerb: '4+ Holo: ×({evo}×{evo}×{evo})',
  },
  'snowball:avalanche-roll': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow3(), [{ kind: 'snowballAtLeast', n: 5 }], 'Avalanche Roll'),
    addPayoffs: ['evolutions'],
    tagline: 'Banishes Triangles and refills Circles (+2 Snowball); at 5+ Snowball, matches multiply by {evo} × {evo} × {evo}.',
    shortVerb: '5+ Snowball: ×({evo}×{evo}×{evo})',
  },
  'wild-card:chaos-royal': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow3(), [{ kind: 'rainbowSet' }], 'Chaos Royal'),
    addPayoffs: ['evolutions'],
    tagline: 'Cancels your next Board Wipe for 4 Wilds (+15 Card Power), and Rainbows multiply damage by {evo} × {evo} × {evo}.',
    shortVerb: 'Cancel Wipe→4 Wilds; Rainbow ×{evo}×{evo}×{evo}',
  },
  'seeker-lens:eureka-flash': {
    mode: 'replace_ascend',
    stripLegacyConditionalMult: true,
    stripLegacyFightMult: true,
    ...mult(F.pow3(), [{ kind: 'holdingZero', resource: 'hints' }], 'Eureka Flash'),
    addPayoffs: ['evolutions'],
    tagline: 'Burns all Hints for +10 board Slot Power; while at 0 Hints, matches multiply damage by {evo} × {evo} × {evo}.',
    shortVerb: '0 Hints: ×({evo}×{evo}×{evo})',
  },
  'neural-network:hivemind-singularity': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow3(), [{ kind: 'boardAtMost', n: 9 }], 'Hivemind Singularity'),
    addPayoffs: ['evolutions'],
    tagline: 'Shrinks the board by 3; at 9 or fewer cards, broken Links 50% Echo and matches multiply by {evo} × {evo} × {evo}.',
    shortVerb: '≤9 cards: ×({evo}×{evo}×{evo})',
  },
  'chain-gang:shackle-line': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow3(), undefined, 'Shackle Line'),
    addPayoffs: ['evolutions'],
    tagline: 'Matching 1 Chained card turns its partner into a +20 Piñata, and matches add {evo} × {evo} × {evo} bonus damage.',
    shortVerb: 'Single Chain→Piñata; +{evo}×{evo}×{evo}',
  },
  'decoy:master-counterfeit': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow3(), [{ kind: 'shadingActive' }], 'Master Counterfeit'),
    addPayoffs: ['evolutions'],
    tagline: 'Turns Shading ON for 12s (catching Decoys fires Holo Echo), and Shaded matches multiply by {evo} × {evo} × {evo}.',
    shortVerb: 'Shading 12s: ×({evo}×{evo}×{evo})',
  },
  'ice-block:absolute-zero': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow3(), undefined, 'Absolute Zero'),
    addPayoffs: ['evolutions'],
    tagline: 'Echoes bank until Ice thaws (unleashing up to 3 Echoes), and every match adds {evo} × {evo} × {evo} bonus damage.',
    shortVerb: 'Thaw Echoes; +{evo}×{evo}×{evo} dmg',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 6. TIER 3 POLYNOMIAL — SQUARED ({evo} × {evo}) [24 EVOLUTIONS]
  // ═══════════════════════════════════════════════════════════════════════════
  'rainbow-charm:chroma-cascade': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow2(), [{ kind: 'rainbowSet' }], 'Chroma Cascade'),
    addPayoffs: ['evolutions'],
    tagline: 'Rainbows refill Orange, Blue, and Pink Holo; Rainbow Parries give 3× next match, and Rainbows multiply by {evo} × {evo}.',
    shortVerb: 'Rainbows→Holo, Parry 3× & ×({evo}×{evo})',
  },
  'prismatic-ray:prism-refraction': {
    mode: 'augment_ascend',
    ...dmg(F.pow2(), [{ kind: 'holoOnBoardAtLeast', n: 1 }], 'Prism Refraction'),
    addPayoffs: ['evolutions'],
    tagline: 'Turns 2 cards Holo (Holo lasers fire cross lasers & ×1.35 Blasts), and Holo boards add {evo} × {evo} damage.',
    shortVerb: 'Holo cross-lasers; +{evo}×{evo} dmg',
  },
  'chaos-shard:shatterstorm': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), undefined, 'Shatterstorm'),
    tagline: 'Turns Board Wipes into 8 ricochets (+1 Slot Power), fires 3 ricochets on activation, and adds {evo} × {evo} damage.',
    shortVerb: 'Wipe→8 ricochets; +{evo}×{evo} dmg',
  },
  'pinata:candy-barrage': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow2(), [{ kind: 'cardInSet', tag: 'pinata' }], 'Candy Barrage'),
    addPayoffs: ['evolutions'],
    tagline: 'Parrying with a Piñata fills the right column with Piñatas, and Piñata matches multiply damage by {evo} × {evo}.',
    shortVerb: 'Piñata Parry→col; Piñata ×({evo}×{evo})',
  },
  'odd-one-out:spot-the-difference': {
    mode: 'augment_ascend',
    stripLegacyConditionalMult: true,
    stripLegacyFightMult: true,
    ...mult(F.pow2(), [{ kind: 'diffCount', n: 1 }], 'Spot the Difference'),
    tagline: '1-different-feature matches clear Shading for +1 Hint and multiply Match damage by {evo} × {evo}.',
    shortVerb: '1-diff clears Shading & ×({evo}×{evo})',
  },
  'collectors-album:mint-completion': {
    mode: 'replace_ascend',
    ...dmg(F.pow2(), undefined, 'Mint Completion'),
    tagline: 'Banishes up to 2 stamped colors for +40% match damage each, and every match adds {evo} × {evo} bonus damage.',
    shortVerb: 'Banish stamped colors; +{evo}×{evo} dmg',
  },
  'glass-sword:tempered-edge': {
    mode: 'augment_ascend',
    ...dmg(F.pow2(), undefined, 'Tempered Edge'),
    tagline: 'When Glass Sword reforges, boost future matches ×1.4, turn 2 cards Holo, widen Parry 50%, and add {evo} × {evo}.',
    shortVerb: 'Reforge→×1.4, 2 Holo & +{evo}×{evo}',
  },
  'devils-bargain:blood-tithe': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow2(), [{ kind: 'missingHeartsAtLeast', n: 1 }], 'Blood Tithe'),
    addPayoffs: ['evolutions'],
    tagline: 'Skip a Parry or spend a Shield to blast 2×2; while missing hearts, Matches multiply damage by {evo} × {evo}.',
    shortVerb: 'Missing ♥: ×({evo}×{evo})',
  },
  'understudy:doppelganger-cast': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), undefined, 'Doppelganger Cast'),
    tagline: 'Manual matches drain 1 Holo card to fire your left weapon twice and add {evo} × {evo} bonus damage.',
    shortVerb: 'Drain Holo→left twice & +{evo}×{evo}',
  },
  'cursed-idol:hex-monolith': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow2(), [{ kind: 'heartsAtMost', n: 2 }], 'Hex Monolith'),
    tagline: 'Spend 1 heart to match locked Curses for 3× and +1 Grace; at 2 or fewer hearts, Matches multiply by {evo} × {evo}.',
    shortVerb: 'Locked Curses 3×; ≤2♥: ×({evo}×{evo})',
  },
  'thorn-bush:crown-of-thorns': {
    mode: 'augment_ascend',
    ...dmg(F.pow2(), undefined, 'Crown of Thorns'),
    tagline: 'Losing a heart or blocking with a Shield blasts a row (×1.4 future damage) and adds {evo} × {evo} to every Match.',
    shortVerb: 'Hit/Shield→row ×1.4 & +{evo}×{evo}',
  },
  'decoy:private-eye': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'cardInSet', tag: 'marked' }], 'Private Eye'),
    tagline: 'Hints expose all Decoy pairs as Marked Holo cards, and Marked matches add {evo} × {evo} bonus damage.',
    shortVerb: 'Hints reveal Decoys; Marked +{evo}×{evo}',
  },
  'decoy:red-herring': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'hasShield' }], 'Red Herring'),
    tagline: 'Skip a Parry to sacrifice a Decoy for a Shield and row blast; while Shielded, Matches add {evo} × {evo} damage.',
    shortVerb: 'Skip Parry→Shield; Shielded +{evo}×{evo}',
  },
  'ice-block:cryo-prism': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'holoOnBoardAtLeast', n: 2 }], 'Cryo Prism'),
    tagline: 'Fire or blasts thaw frozen Ice in a 2×2 Holo blast; with 2+ Holo on board, Matches add {evo} × {evo} damage.',
    shortVerb: 'Thaw Holo blast; 2+ Holo +{evo}×{evo}',
  },
  'greedy-chest:mimic-bite': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow2(), [{ kind: 'boardAtMost', n: 11 }], 'Mimic Bite'),
    tagline: 'Shrink board by 3; under 12 cards Chests grow +14 per match (bites under 24) and Matches multiply by {evo} × {evo}.',
    shortVerb: 'Compact Chests; <12 cards ×({evo}×{evo})',
  },
  'fog-lantern:lighthouse-beam': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'traitMatch', match: { color: 'green' } }], 'Lighthouse Beam'),
    tagline: 'Fog cards flip Blue (fast Fog matches fire a column laser), and Blue matches add {evo} × {evo} bonus damage.',
    shortVerb: 'Blue Fog laser; Blue +{evo}×{evo}',
  },
  'fog-lantern:whiteout-mirage': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'shadingActive' }], 'Whiteout Mirage'),
    tagline: 'Flipping Fog turns Shading ON for 8s as Holo (+2 Slot Power), and Shaded matches add {evo} × {evo} damage.',
    shortVerb: 'Fog→Shading Holo; Shaded +{evo}×{evo}',
  },
  'wild-card:jokers-rainbow': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'rainbowSet' }], "Joker's Rainbow"),
    tagline: 'Wild cards count as Rainbows, turn Shading ON for 10s, and Rainbow matches add {evo} × {evo} bonus damage.',
    shortVerb: 'Wild=Rainbow+Shading; +{evo}×{evo}',
  },
  'life-link:heartblast-ward': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'linksAtLeast', n: 2 }], 'Heartblast Ward'),
    tagline: 'Skip a Parry or spend a Shield to blast 4 cards and Link 2; with 2+ Links, Matches add {evo} × {evo} damage.',
    shortVerb: 'Parry/Shield→blast; 2+ Links +{evo}×{evo}',
  },
  'life-link:crimson-superpulse': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'traitMatch', match: { color: 'purple' } }], 'Crimson Superpulse'),
    tagline: 'Banish Orange; Pink matches spend 1 heart (at 2+) for a cross laser, Pink refill, and +{evo} × {evo} damage.',
    shortVerb: 'Pink cross-laser & +{evo}×{evo}',
  },
  'revenge-linker:trap-counter': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'foeStaggered' }], 'Trap Counter'),
    tagline: 'Parrying grants a wave Shield and clears 1 trap (+3 Linked Slot Power); Staggered matches add {evo} × {evo} damage.',
    shortVerb: 'Parry→Shield/trap; Staggered +{evo}×{evo}',
  },
  'second-chance:iron-will': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...mult(F.pow2(), [{ kind: 'holdingZero', resource: 'graces' }], 'Iron Will'),
    tagline: 'Give up all Graces and 1 Shield; while at 0 Graces, Parries heal 1 heart and Matches multiply by {evo} × {evo}.',
    shortVerb: '0 Graces: Parry heals & ×({evo}×{evo})',
  },
  'grace-conduit:judgement-beam': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'traitMatch', match: { shape: 'diamond' } }], 'Judgement Beam'),
    tagline: 'Triangle matches spend 1 Grace to fire a cross laser and add {evo} × {evo} bonus damage.',
    shortVerb: 'Tri+Grace→cross laser & +{evo}×{evo}',
  },
  'grace-conduit:hymn-of-light': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'shadingActive' }], 'Hymn of Light'),
    tagline: 'Turns Shading ON for 20s; spending a Grace clears Shading for a row laser, and Shaded matches add {evo} × {evo} damage.',
    shortVerb: 'Shading 20s; Grace→laser; +{evo}×{evo}',
  },
  'grace-conduit:seraph-halo': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'hasShield' }], 'Seraph Halo'),
    tagline: 'Blasts spare Marked and Holo (+2 Slot Power); Parries grant Grace + Shield, and Shielded matches add {evo} × {evo}.',
    shortVerb: 'Spare Holo/Mark; Shielded +{evo}×{evo}',
  },
  'time-drop:golden-hour': {
    mode: 'augment_ascend',
    ...dmg(F.pow2(), [{ kind: 'patient' }], 'Golden Hour'),
    tagline: 'Slow matches (5s+) cash in Combo (+20%/step, +4s), quench Fires to heal 1, and deal +{evo} × {evo} damage.',
    shortVerb: 'Slow match→+4s/heal & +{evo}×{evo}',
  },
  'time-drop:second-spring': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'shadingActive' }], 'Second Spring'),
    tagline: 'Turns Shading ON for 15s (Time clears Shading to heal and Echo), and Shaded matches add {evo} × {evo} damage.',
    shortVerb: 'Shading 15s; Shaded +{evo}×{evo}',
  },
  'temporal-rift:rewind-ward': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.pow2(), [{ kind: 'foeStaggered' }], 'Rewind Ward'),
    tagline: 'Parries add +2s Stagger and restore a Link (50% Echo), and Staggered matches add {evo} × {evo} bonus damage.',
    shortVerb: 'Parry→Link/Echo; Staggered +{evo}×{evo}',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 7. TIER 2 LINEAR MULTIPLICATIVE (N × {evo} or × {evo}) [48 EVOLUTIONS]
  // ═══════════════════════════════════════════════════════════════════════════
  'blast-powder:napalm-payload': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'traitMatch', match: { color: 'red' } }], 'Napalm Payload'),
    tagline: 'Blasts 50% ignite neighbors (×1.25 Burn damage), and Orange matches add +4 × {evo} bonus damage.',
    shortVerb: 'Blasts ignite; Orange +4 × {evo}',
  },
  'flint-spark:cinder-trail': {
    mode: 'augment_ascend',
    stripLegacySetMultPerScale: true,
    ...dmg(F.mul(4), [{ kind: 'boardAtMost', n: 11 }], 'Cinder Trail'),
    tagline: 'Burned cards refill Orange (+3 Slot Power) and shrink toward 6; under 12 cards, matches add +4 × {evo} damage.',
    shortVerb: 'Burn shrinks; <12 cards +4 × {evo}',
  },
  'flint-spark:smelting-forge': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    keepOpeningFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { color: 'green' } }], 'Smelting Forge'),
    tagline: 'Quenches Fires for ×2.5 future damage; Blue matches heal 1 heart (2/wave) and deal +5 × {evo} bonus damage.',
    shortVerb: 'Quench Fires; Blue heals & +5 × {evo}',
  },
  'flint-spark:hellfire-corona': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), undefined, 'Hellfire Corona'),
    tagline: 'Burning Sticky cards melts them, ignites their row, boosts Burn ×1.3, and adds +4 × {evo} Match damage.',
    shortVerb: 'Melt Sticky→row Burn; +4 × {evo}',
  },
  'prismatic-ray:sweep-beam': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { shape: 'diamond' } }], 'Sweep Beam'),
    tagline: 'Banishes Circles; Triangle matches fire a row laser (×1.25 Blasts), turn a row into Triangles, and deal +5 × {evo}.',
    shortVerb: 'Tri row-laser & +5 × {evo} dmg',
  },
  'chaos-shard:pinball-frenzy': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { shape: 'oval' } }], 'Pinball Frenzy'),
    tagline: 'Banishes Triangles; Circle ricochets bounce +20% more as Circles (×1.25 Blasts), and Circle matches add +5 × {evo}.',
    shortVerb: 'Circle pinball & +5 × {evo} dmg',
  },
  'chaos-shard:butterfly-effect': {
    mode: 'augment_ascend',
    stripLegacySetMultPerScale: true,
    ...dmg(F.mul(4), [{ kind: 'boardAtMost', n: 11 }], 'Butterfly Effect'),
    tagline: 'Ricochets shrink toward 6 cards (+10% bounce per missing card), and compact matches add +4 × {evo} damage.',
    shortVerb: 'Compact ricochets & +4 × {evo}',
  },
  'war-drum:battle-cadence': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'timeSinceLastSetAtMost', ms: 5000 }], 'Battle Cadence'),
    tagline: 'Quick matches (<5s) stamp +3 Slot Power in a 3×3 (every 3rd ×1.35 Slots) and add +5 × {evo} bonus damage.',
    shortVerb: 'Quick match: 3×3 Slot & +5 × {evo}',
  },
  'rally-horn:brass-apocalypse': {
    mode: 'augment_ascend',
    ...dmg(F.mul(6), [{ kind: 'onRallyTrigger' }], 'Brass Apocalypse'),
    tagline: 'Every Rally blasts a row, fires an Echo (×1.25 Echo damage), and adds +6 × {evo} bonus damage.',
    shortVerb: 'Rally row+Echo & +6 × {evo} dmg',
  },
  'amplifier-coil:power-grid': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'linksAtLeast', n: 1 }], 'Power Grid'),
    tagline: 'Links 3 pairs (breaking Links doubles your next trigger & ×1.25 Links), and Linked boards add +4 × {evo} damage.',
    shortVerb: 'Link 3 pairs; +4 × {evo} dmg',
  },
  'magnet:lodestone-pull': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'cardInSet', tag: 'marked' }], 'Lodestone Pull'),
    tagline: 'Matching a Magnet Links old to new, turns it Pink (×1.25 Links), and adds +5 × {evo} bonus damage.',
    shortVerb: 'Magnet Link+Pink & +5 × {evo}',
  },
  'magnet:shrapnel-magnet': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'cardInSet', tag: 'marked', exclude: true }], 'Shrapnel Magnet'),
    tagline: 'Matches without Marks fire a laser down the Magnet row (×1.2 Blast) and add +4 × {evo} bonus damage.',
    shortVerb: 'Unmarked→Magnet laser & +4 × {evo}',
  },
  'magnet:gold-detector': {
    mode: 'augment_ascend',
    ...dmg(F.mul(6), [{ kind: 'traitMatch', match: { shape: 'squiggle' } }], 'Gold Detector'),
    tagline: 'Matching a Magnet in Bolts refills 2 Bolts (×1.35 Marks), and Bolt matches add +6 × {evo} bonus damage.',
    shortVerb: 'Bolt Magnet & Bolts +6 × {evo}',
  },
  'bounty-poster:dead-or-alive': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'cardInSet', tag: 'wanted' }], 'Dead or Alive'),
    tagline: 'Wanted matches spend 10 coins for an Echo (×1.3 Echoes) and add +5 × {evo} bonus damage.',
    shortVerb: 'Wanted Echo & +5 × {evo} dmg',
  },
  'bounty-poster:witch-hunt': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(4), [{ kind: 'cardInSet', tag: 'marked' }], 'Witch Hunt'),
    tagline: 'Skipping a Parry spends 20 coins for a wave Shield and 3 Marks, and Marked matches add +4 × {evo} damage.',
    shortVerb: 'Skip→Shield/Marks; Marked +4 × {evo}',
  },
  'mirror-shard:hall-of-mirrors': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'slotPowerAtLeast', n: 3 }], 'Hall of Mirrors'),
    tagline: 'Left-right mirror spots trigger Mirror Shard (25% Holo, +15% Slot Power), adding +4 × {evo} damage at 3+ Slot Power.',
    shortVerb: 'Symmetric Mirror & +4 × {evo} dmg',
  },
  'mirror-shard:looking-glass': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { number: 'same' } }], 'Looking Glass'),
    tagline: 'Reused Mirror spots refill matching numbers (+4 Slot Power), and same-number matches add +5 × {evo} damage.',
    shortVerb: 'Mirror same-# +4 Slot & +5 × {evo}',
  },
  'odd-one-out:purity-conductor': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(6), [{ kind: 'traitMatch', match: { number: 'same' } }], 'Purity Conductor'),
    tagline: 'Stops 1-2-3 refills; same-number matches with 1 different feature refill matching numbers and add +6 × {evo} damage.',
    shortVerb: 'Same-# 1-diff & +6 × {evo} dmg',
  },
  'snowball:frostbite-glide': {
    mode: 'augment_ascend',
    stripLegacySetMultPerScale: true,
    ...dmg(F.mul(4), [{ kind: 'traitMatch', match: { color: 'green' } }], 'Frostbite Glide'),
    tagline: 'Blue matches freeze a Sticky Holo card (Sticky protects Snowball) and add +4 × {evo} bonus damage.',
    shortVerb: 'Blue Sticky Snowball & +4 × {evo}',
  },
  'devils-bargain:brimstone-contract': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { color: 'red' } }], 'Brimstone Contract'),
    tagline: 'Banishes Blue; Orange or 1-heart matches ignite 3 cards (×1.25 Burn), refill Orange, and add +5 × {evo} damage.',
    shortVerb: 'Orange Burn & +5 × {evo} dmg',
  },
  'tightrope:high-wire-act': {
    mode: 'replace_ascend',
    stripLegacySetMultPerScale: true,
    ...dmg(F.mul(5), [{ kind: 'boardAtMost', n: 11 }], 'High-Wire Act'),
    tagline: 'Tightrope Matches shrink the board by 1 (down to 6), and compact matches add +5 × {evo} bonus damage.',
    shortVerb: 'Shrink on rope; compact +5 × {evo}',
  },
  'understudy:dress-rehearsal': {
    mode: 'replace_ascend',
    ...dmg(F.mul(4), [{ kind: 'boardAtMost', n: 11 }], 'Dress Rehearsal'),
    tagline: 'Shrinks the board by 3; under 12 cards, copy both neighbors and add +4 × {evo} Match damage.',
    shortVerb: 'Copy both <12 cards & +4 × {evo}',
  },
  'cursed-idol:evil-eye': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), undefined, 'Evil Eye'),
    tagline: 'Every 3rd unlocked Curse heals 1 heart and adds +1 Max Heart, and matches add +5 × {evo} bonus damage.',
    shortVerb: '3 Curses→+1♥/+1 Max♥; +5 × {evo}',
  },
  'cursed-idol:ancient-relic': {
    mode: 'replace_ascend',
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { color: 'purple' } }], 'Ancient Relic'),
    tagline: 'Unlocked Curses turn Pink; Pink matches break all locked Curses for +20 each and add +5 × {evo} damage.',
    shortVerb: 'Pink breaks Curses & +5 × {evo}',
  },
  'chain-gang:ball-and-chain': {
    mode: 'augment_ascend',
    stripLegacySetMultPerScale: true,
    ...dmg(F.mul(4), [{ kind: 'linksAtLeast', n: 1 }], 'Ball and Chain'),
    tagline: 'Cancels your next Board Wipe to save and power up Links, and Linked matches add +4 × {evo} bonus damage.',
    shortVerb: 'Cancel Wipe→Links; +4 × {evo} dmg',
  },
  'chain-gang:iron-brotherhood': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { number: 'same' } }], 'Iron Brotherhood'),
    tagline: 'Chained pairs share the same number (no 1-2-3 refills), and same-number matches add +5 × {evo} damage.',
    shortVerb: 'Same-# Chains & +5 × {evo} dmg',
  },
  'thorn-bush:bramble-patch': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { shape: 'diamond' } }], 'Bramble Patch'),
    tagline: 'Banishes Pink; Triangle matches refill 2 Triangles, sprout 2 Thorns (+20 damage), and add +5 × {evo} damage.',
    shortVerb: 'Tri Thorns & +5 × {evo} damage',
  },
  'rust:patina-polish': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(4), undefined, 'Patina Polish'),
    tagline: 'Blasts spare Rusted cards and age them 2 matches closer to Gold, and matches add +4 × {evo} bonus damage.',
    shortVerb: 'Blasts age Rust; +4 × {evo} dmg',
  },
  'rust:old-powder': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'holdingAtLeast', resource: 'coins', n: 15 }], 'Old Powder'),
    tagline: 'Spend 5 coins per match so Gold cards blast neighbors (+25% Blast), adding +5 × {evo} damage at 15+ coins.',
    shortVerb: 'Gold blasts; 15+¢ adds +5 × {evo}',
  },
  'tar-pit:mangrove-mire': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { color: 'red' } }], 'Mangrove Mire'),
    tagline: 'Orange cards in the Tar row clear Sticky and ignite the whole row (×1.3 Burn), adding +5 × {evo} Orange damage.',
    shortVerb: 'Tar Orange burns row & +5 × {evo}',
  },
  'tar-pit:fossil-amber': {
    mode: 'augment_ascend',
    stripLegacySetMultPerScale: true,
    ...dmg(F.mul(4), [{ kind: 'boardAtLeast', n: 13 }], 'Fossil Amber'),
    tagline: 'Cracking Sticky adds 2 cards as 1-2-3, and matches on 13+ cards add +4 × {evo} bonus damage.',
    shortVerb: 'Sticky→+2 cards; 13+ adds +4 × {evo}',
  },
  'long-fuse:playing-with-fire': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    keepOpeningFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { color: 'green' } }], 'Playing with Fire'),
    tagline: 'Defuses Fuses for ×1.45 future damage; Blue matches defuse Fuses (heal 1, +1 Hint) and add +5 × {evo} damage.',
    shortVerb: 'Blue defuses Fuse & +5 × {evo}',
  },
  'ice-block:glacier-clock': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { color: 'green' } }], 'Glacier Clock'),
    tagline: 'Thawed Ice refills all Blue and freezes time for 3s, and Blue matches add +5 × {evo} bonus damage.',
    shortVerb: 'Blue Ice Freeze 3s & +5 × {evo}',
  },
  'greedy-chest:treasure-hunt': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(4), undefined, 'Treasure Hunt'),
    tagline: 'Leaving a Chest unopened adds 1 board card, pays 5 coins, and every match adds +4 × {evo} bonus damage.',
    shortVerb: 'Unopened Chest→+1 card/5¢; +4 × {evo}',
  },
  'hot-potato:hot-shrapnel': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { color: 'red' } }], 'Hot Shrapnel'),
    tagline: 'Orange matches toss the Hot Potato for +20 damage (refilling Orange, ×1.25 Burn) and add +5 × {evo} damage.',
    shortVerb: 'Orange Potato toss & +5 × {evo}',
  },
  'twin-seed:burning-twins': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'linksAtLeast', n: 1 }], 'Burning Twins'),
    tagline: 'Twins arrive Linked (+12 per Link, ×1.25 Link damage), and Linked boards add +4 × {evo} Match damage.',
    shortVerb: 'Linked Twins & +4 × {evo} damage',
  },
  'twin-seed:sprouting-doubles': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { shape: 'oval' } }], 'Sprouting Doubles'),
    tagline: 'Banishes Triangles; Circle matches create 2 Sticky Twins (+16 damage) and add +5 × {evo} bonus damage.',
    shortVerb: 'Circle Sticky Twins & +5 × {evo}',
  },
  'twin-seed:mirrored-echo': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'traitMatch', match: { number: 'same' } }], 'Mirrored Echo'),
    tagline: 'Twins 50% fire a same-number Echo (×1.25 Echoes), and same-number matches add +4 × {evo} bonus damage.',
    shortVerb: 'Twin same-# Echo & +4 × {evo}',
  },
  'fog-lantern:smoke-bomb': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(4), [{ kind: 'cardInSet', tag: 'marked' }], 'Smoke Bomb'),
    tagline: 'Hints flip and Mark all Fog cards (+15 Card Power), and Marked matches add +4 × {evo} bonus damage.',
    shortVerb: 'Hints Mark Fog; Marked +4 × {evo}',
  },
  'clarity-lens:crystal-focus': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'holoOnBoardAtLeast', n: 1 }], 'Crystal Focus'),
    tagline: 'Clarity turns 2 cards Holo (quenches Shading for a Shield), and Holo boards add +5 × {evo} Match damage.',
    shortVerb: 'Clarity Holo/Shield & +5 × {evo}',
  },
  'clarity-lens:prism-optics': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { number: 'same' } }], 'Prism Optics'),
    tagline: 'Clarity locks the board to matching numbers; same-number matches deal double damage plus +5 × {evo}.',
    shortVerb: 'Same-# 2× + 5 × {evo} dmg',
  },
  'wild-card:stacked-deck': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(4), undefined, 'Stacked Deck'),
    tagline: 'Wild cards arrive Sticky and pay 10 coins when cracked, and every match adds +4 × {evo} bonus damage.',
    shortVerb: 'Sticky coin Wilds & +4 × {evo}',
  },
  'life-vessel:vital-bastion': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'heartsFull' }], 'Vital Bastion'),
    tagline: 'At full hearts, gain +20% damage per Max Heart, ×1.4 while Shielded, and +5 × {evo} bonus damage.',
    shortVerb: 'Full♥ Shield bastion & +5 × {evo}',
  },
  'life-link:martyrs-retort': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(4), [{ kind: 'hasShield' }], "Martyr's Retort"),
    tagline: 'Broken Links grant a Shield (+2 Linked Slot Power; blocks blast 3), and Shielded matches add +4 × {evo} damage.',
    shortVerb: 'Link Shield; Shielded +4 × {evo}',
  },
  'soul-harvest:pyre-of-souls': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'traitMatch', match: { color: 'red' } }], 'Pyre of Souls'),
    tagline: 'Orange matches ignite 2 cards (4 burns heal 1 heart & ×1.3 Burn), and Orange matches add +4 × {evo} damage.',
    shortVerb: 'Orange Burn heals & +4 × {evo}',
  },
  'soul-harvest:spectral-choir': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), undefined, 'Spectral Choir'),
    tagline: 'Board Wipes heal 2 hearts and grant +1 Max Heart (up to +2), and every match adds +5 × {evo} bonus damage.',
    shortVerb: 'Wipes heal/+Max♥ & +5 × {evo}',
  },
  'chaos-conduit:static-discharge': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { shape: 'squiggle' } }], 'Static Discharge'),
    tagline: 'Gaining or spending a Grace refills all Bolts, and Bolt matches add +5 × {evo} bonus damage.',
    shortVerb: 'Grace→Bolt refills; Bolts +5 × {evo}',
  },
  'chaos-conduit:stormglass-core': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'holdingAtLeast', resource: 'graces', n: 3 }], 'Stormglass Core'),
    tagline: 'At 3+ Graces, explosions 50% fire a Holo Echo (×1.25 Echoes) and matches add +5 × {evo} bonus damage.',
    shortVerb: '3+ Graces: Blast Echo & +5 × {evo}',
  },
  'fortunes-blessing:gilded-oracle': {
    mode: 'replace_ascend',
    ...dmg(F.mul(5), [{ kind: 'cardInSet', tag: 'marked' }], 'Gilded Oracle'),
    tagline: 'Marked cards pay +5 coins; gaining a Hint Marks 2 cards (+15% Mark damage), and Marked matches add +5 × {evo}.',
    shortVerb: 'Hints Mark 2; Marked +5 × {evo}',
  },
  'crystal-orb:time-stop-vault': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'traitMatch', match: { shape: 'oval' } }], 'Time-Stop Vault'),
    tagline: 'Held Hints add +10% damage each (up to double); Circle matches grant +1 Holo Circle, +1 Hint, and +4 × {evo}.',
    shortVerb: 'Circle Holo+Hint & +4 × {evo}',
  },
  'crystal-orb:crystal-garden': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'boardAtMost', n: 11 }], 'Crystal Garden'),
    tagline: 'Using a Hint shrinks the board by 1 card, and compact matches (<12 cards) add +5 × {evo} bonus damage.',
    shortVerb: 'Hint shrinks; compact +5 × {evo}',
  },
  'fortunes-favor:gold-rush-blast': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'holdingAtLeast', resource: 'coins', n: 10 }], 'Gold Rush Blast'),
    tagline: 'Spend 5 coins per match for a 2×2 blast (+15% Blast, ignite 1), adding +4 × {evo} damage at 10+ coins.',
    shortVerb: '5¢→2×2 blast; 10+¢ adds +4 × {evo}',
  },
  'fortunes-favor:midas-cascade': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { number: 'same' } }], 'Midas Cascade'),
    tagline: 'Same-number matches drop +10 coins, deal 2 matching numbers (no 1-2-3), and add +5 × {evo} bonus damage.',
    shortVerb: 'Same-# +10¢ & +5 × {evo} dmg',
  },
  'fortunes-blessing:sovereign-mint': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { shape: 'oval' } }], 'Sovereign Mint'),
    tagline: 'Banishes Bolts; Circle matches refill 2 Circles, drop +8 coins, and add +5 × {evo} bonus damage.',
    shortVerb: 'Circle +8¢ & +5 × {evo} dmg',
  },
  'chrono-shard:tempo-lock': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { color: 'green' } }], 'Tempo Lock'),
    tagline: 'Banishes Orange; Blue matches freeze the clock for 3s, refill 2 Blue cards, and add +5 × {evo} damage.',
    shortVerb: 'Blue Freeze 3s & +5 × {evo} dmg',
  },
  'time-drop:broken-hourglass': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(5), [{ kind: 'boardAtMost', n: 11 }], 'Broken Hourglass'),
    tagline: 'Every 2nd match spends 5s to shrink the board by 1 and turn 1 card Holo; compact matches add +5 × {evo} damage.',
    shortVerb: '5s→shrink+Holo; compact +5 × {evo}',
  },
  'temporal-rift:deja-vu': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'traitMatch', match: { number: 'diff' } }], 'Déjà Vu'),
    tagline: 'Echo Matches refill as 1-2-3 cards (+2s, +15% Echoes), and 1-2-3 matches add +4 × {evo} bonus damage.',
    shortVerb: 'Echo→1-2-3/+2s; 1-2-3 +4 × {evo}',
  },
  'chain-reaction:cascade-beam': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { shape: 'squiggle' } }], 'Cascade Beam'),
    tagline: 'Manual Bolt matches fire an Echo (50% for two, +20% Echoes, 1 Bolt refill) and add +5 × {evo} damage.',
    shortVerb: 'Bolt Echoes & +5 × {evo} dmg',
  },
  'chain-reaction:crystal-choir': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(4), [{ kind: 'traitMatch', match: { noShape: 'squiggle' } }], 'Crystal Choir'),
    tagline: 'Banishes Bolts; Echoes without Bolts fire a row laser (+20% Blasts), and non-Bolt matches add +4 × {evo} damage.',
    shortVerb: 'No-Bolt Echo laser & +4 × {evo}',
  },
  'cascade-core:wildfire-echo': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'traitMatch', match: { color: 'red' } }], 'Wildfire Echo'),
    tagline: 'Banishes Blue; Orange matches 50% Echo (Echoes ignite 2 cards, +20% Burn) and add +4 × {evo} damage.',
    shortVerb: 'Orange Burn Echo & +4 × {evo}',
  },
  'cascade-core:ember-swarm': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'traitMatch', match: { number: 'diff' } }], 'Ember Swarm'),
    tagline: 'Stops same-number refills; Echoes deal 1-2-3 cards and ignite 2 (+20% Burn), and 1-2-3 matches add +4 × {evo}.',
    shortVerb: '1-2-3 Burn Echo & +4 × {evo}',
  },
  'connector:stitch-and-mend': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'linksAtLeast', n: 1 }], 'Stitch and Mend'),
    tagline: 'Every 3rd broken Link heals 1 heart, strips Linked Sticky (+18, +25% Links), and Linked boards add +4 × {evo}.',
    shortVerb: 'Links heal/strip & +4 × {evo}',
  },
  'web-weaver:silk-snare': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'linksAtLeast', n: 1 }], 'Silk Snare'),
    tagline: 'Linked refills arrive Sticky and Marked (+12; Sticky boosts Links +10%), and Linked boards add +4 × {evo} damage.',
    shortVerb: 'Sticky Linked Marks & +4 × {evo}',
  },
  'web-weaver:web-of-echoes': {
    mode: 'replace_ascend',
    ...dmg(F.mul(5), [{ kind: 'traitMatch', match: { shape: 'diamond' } }], 'Web of Echoes'),
    tagline: 'Linked Triangle matches refill Triangles, 50% Echo (+20% Links), and Triangle matches add +5 × {evo} damage.',
    shortVerb: 'Linked Tri Echo & +5 × {evo}',
  },
  'web-weaver:gilded-gossamer': {
    mode: 'replace_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(4), [{ kind: 'linksAtLeast', n: 1 }], 'Gilded Gossamer'),
    tagline: 'Broken Links drop +4 coins (Board Wipes weave 3 Links), and Linked boards add +4 × {evo} Match damage.',
    shortVerb: 'Link +4¢; Linked +4 × {evo}',
  },
  'neural-network:deep-learning': {
    mode: 'augment_ascend',
    ...dmg(F.mul(5), [{ kind: 'shadingActive' }], 'Deep Learning'),
    tagline: 'Turns Shading ON for 15s; Shaded matches weave 2 Links (+20% Links, +1 Hint every 2nd) and add +5 × {evo}.',
    shortVerb: 'Shading Links/Hints & +5 × {evo}',
  },
  'echo-chamber:overclock-web': {
    mode: 'augment_ascend',
    stripLegacyFightMult: true,
    ...dmg(F.mul(4), [{ kind: 'traitMatch', match: { number: 'same' } }], 'Overclock Web'),
    tagline: 'Linked refills keep the same number (+2 Slot Power), and same-number matches add +4 × {evo} bonus damage.',
    shortVerb: 'Linked same-# & +4 × {evo} dmg',
  },
  'echo-chamber:acoustic-vault': {
    mode: 'augment_ascend',
    ...dmg(F.mul(4), [{ kind: 'linksAtLeast', n: 1 }], 'Acoustic Vault'),
    tagline: 'Blasts spare Linked cards (+2 Slot Power, +1s), and active Links add +10% damage plus +4 × {evo}.',
    shortVerb: 'Blast-safe Links & +4 × {evo}',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 8. TIER 1 ADDITIVE (N + {evo}) [14 EVOLUTIONS — TIER 1 & COZY RELIABLE]
  // ═══════════════════════════════════════════════════════════════════════════
  'blast-powder:cluster-charge': {
    mode: 'replace_ascend',
    ...dmg(F.add(6), [{ kind: 'cardInSet', tag: 'marked' }], 'Marked Column'),
    tagline: 'Matching a Marked card blows up its whole column (+4 blast damage) and deals +6 plus {evo} bonus damage.',
    shortVerb: 'Marked col blast; +6 + {evo} damage',
  },
  'prismatic-ray:orbital-lance': {
    mode: 'augment_ascend',
    ...dmg(F.add(5), undefined, 'Orbital Lance'),
    tagline: 'Lasers Mark cards with +80 Card Power (+35% per laser) instead of breaking them, adding +5 plus {evo} damage.',
    shortVerb: 'Lasers Mark +80 Power; +5 + {evo}',
  },
  'field-stone:fertile-expanse': {
    mode: 'replace_ascend',
    ...dmg(F.add(5), [{ kind: 'boardAtLeast', n: 13 }], 'Fertile Expanse'),
    tagline: 'Adds 3 board cards right away; past 12 cards, gain +10% per extra card and +5 plus {evo} bonus damage.',
    shortVerb: '+3 cards; 13+ adds +5 + {evo}',
  },
  'growth-seed:overgrowth-bloom': {
    mode: 'replace_ascend',
    ...dmg(F.add(5), undefined, 'Overgrowth Bloom'),
    tagline: 'Growing stamps +3 bottom-row Slot Power (Wipes add 3 cards & ×1.3 Slot Power), plus +5 plus {evo} Match damage.',
    shortVerb: 'Grow→Slot Power; +5 + {evo} dmg',
  },
  'revenge-linker:tripwire-web': {
    mode: 'replace_ascend',
    ...dmg(F.add(6), [{ kind: 'linksAtLeast', n: 1 }], 'Tripwire Web'),
    tagline: 'Every 4th match or defused trap Links 2 cards (+2 Triangles, +20% Links), and Links add +6 plus {evo} damage.',
    shortVerb: '4th/trap→Links; +6 + {evo} dmg',
  },
  'chaos-conduit:short-fuse-mercy': {
    mode: 'replace_ascend',
    ...dmg(F.add(5), [{ kind: 'holdingAtLeast', resource: 'graces', n: 1 }], 'Short-Fuse Mercy'),
    tagline: 'Blasts spare cards (+2 Slot Power, +1 Grace every 2nd blast); holding Graces adds +15% and +5 plus {evo} damage.',
    shortVerb: 'Safe blasts+Grace; +5 + {evo}',
  },
  'seeker-lens:hoarders-glare': {
    mode: 'replace_ascend',
    ...dmg(F.add(5), [{ kind: 'holdingAtLeast', resource: 'hints', n: 1 }], "Hoarder's Glare"),
    tagline: 'Each Hint held adds +20% Match damage (up to ×2.5) plus +5 plus {evo} bonus damage.',
    shortVerb: 'Hints +20% & +5 + {evo} dmg',
  },
  'neural-network:synapse-surge': {
    mode: 'replace_ascend',
    ...dmg(F.add(5), undefined, 'Synapse Surge'),
    tagline: 'Creating a Link refills 1 Bolt and adds +1 Combo (+2 Combo damage per 3rd Link), plus +5 plus {evo} Match damage.',
    shortVerb: 'Link→Bolt+Combo; +5 + {evo}',
  },
  'rally-horn:vanguard-blast': {
    mode: 'augment_ascend',
    ...dmg(F.add(8), [{ kind: 'onRallyTrigger' }], 'Vanguard Blast'),
    tagline: 'Rally sounds every 2nd match (+5 permanent Rally damage) and adds +8 plus {evo} bonus damage on Rally.',
    shortVerb: 'Rally every 2nd; +8 + {evo} dmg',
  },
};
