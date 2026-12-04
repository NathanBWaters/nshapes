/**
 * Fighter passives: two per fighter, always on. Their behaviour is hand-coded
 * in engine/passives.ts; the numbers live here as tuning keys, which skill
 * nodes adjust through `Modifiers.passiveTuning` (deltas that add up).
 */
import type { CharacterName } from '@/types';
import { normalizeFighterName } from '@/utils/fighterMigration';
import type { PassiveDef, PassiveId, ScalingPassiveDef, ScalingPassiveId } from '../types';

export const PASSIVE_TUNING = {
  nine_lives: { 'nineLives.charges': 1, 'nineLives.waveShield': 1 },
  scrappy: { 'scrappy.base': 4, 'scrappy.perHeart': 3 },
  combo: { 'combo.windowMs': 6000, 'combo.max': 3, 'combo.perStep': 3 },
  hot_streak: { 'hotStreak.multiplier': 1.35, 'hotStreak.damage': 10 },
  grudge: { 'grudge.max': 4, 'grudge.damage': 6 },
  thick_hide: { 'thickHide.perWave': 1 },
  patience: { 'patience.windowMs': 5000, 'patience.damage': 5 },
  deep_freeze: { 'deepFreeze.ms': 1500 },
  zoomies: { 'zoomies.every': 5, 'zoomies.powerCards': 2, 'zoomies.empower': 1, 'zoomies.shield': 1 },
  fetch: { 'fetch.count': 1 },
  big_scoop: { 'scoop.every': 6 },
  tidal_counter: { 'tidalCounter.windowPct': 35, 'tidalCounter.scoopAdvance': 2, 'tidalCounter.damage': 8 },
  living_monument: {
    'cairn.maxCount': 2,
    'cairn.baseBounty': 10,
    'cairn.stepBounty': 10,
    'cairn.stepPower': 3,
    'cairn.erosionSets': 2,
    'cairn.unanchoredMult': 0.80,
    'cairn.maxTier': 3,
    'cairn.waveStartCenter': 0,
  },
  crucible_blaze: {
    'ember.durationMs': 8500,
    'ember.whiteHotMs': 2500,
    'ember.smolderFlat': 3,
    'ember.whiteHotFlat': 14,
    'ember.perCardMult': 0.08,
    'ember.coldBiteMult': 0.75,
    'ember.passiveCap': 3,
  },
  chromatic_ladder: {
    'ladder.rung2Flat': 3,
    'ladder.rung2Mult': 1.12,
    'ladder.rung3Flat': 6,
    'ladder.rung3Mult': 1.22,
    'ladder.rung4Flat': 12,
    'ladder.rung4Mult': 1.40,
    'ladder.repeatMult': 0.75,
    'ladder.apexEvoTicks': 1,
    'ladder.vaultSkip': 0,
    'ladder.reverseOctave': 0,
  },
  counterfeit_stamp: {
    'contraband.startGraces': 2,
    'contraband.stampEvery': 4,
    'contraband.flat': 6,
    'contraband.mult': 1.15,
    'contraband.honestFlatTax': -3,
    'contraband.honestMult': 0.85,
    'contraband.felonyHearts': 2,
    'contraband.bailBondCoins': 0,
  },
  three_shell_finale: {
    'mimic.shellMax': 3,
    'mimic.flashMs': 2500,
    'mimic.blindFlat': 7,
    'mimic.blindMult': 1.18,
    'mimic.plainTellMult': 0.80,
    'mimic.focalMult': 2,
    'mimic.doubleFirstAndThird': 0,
    'mimic.fogAsShell': 0,
    'mimic.focalInstaCrack': 0,
  },
  voltaic_storm: {
    'storm.durationMs': 10000,
    'storm.maxTimerMs': 20000,
    'storm.tier1Flat': 7,
    'storm.tier1Mult': 1.35,
    'storm.tier2Flat': 14,
    'storm.tier2Mult': 1.70,
    'storm.calmMult': 0.80,
    'storm.boltBiasPct': 10,
    'storm.holoSatisfiesHinted': 0,
  },
  coiled_ambush: {
    'viper.coilMaxMult': 1.50,
    'viper.coilChargeMs': 9500,
    'viper.chainWindowMs': 3000,
    'viper.secondStrikeMult': 1.15,
    'viper.thirdStrikeMult': 2.00,
    'viper.fourthStrikeMult': 0,
    'viper.echoSatisfiesChain': 0,
    'viper.windupDoubleCoil': 0,
    'viper.shieldFullCoil': 0,
  },
  four_four_pocket: {
    'beat.minMs': 2200,
    'beat.maxMs': 4400,
    'beat.flatPerStack': 2,
    'beat.multPerStack': 0.05,
    'beat.maxStacks': 5,
    'beat.offBeatMult': 0.75,
    'beat.halfBeatEnabled': 0,
    'beat.anyParryOnBeat': 0,
    'beat.everyPeakDoubles': 0,
    'beat.rainbowFermata': 0,
  },
} as const satisfies Record<PassiveId, Record<string, number>>;

/** The combo window every fighter's combo counter uses when Sly Fox's tuning doesn't apply. */
export const DEFAULT_COMBO_WINDOW_MS = PASSIVE_TUNING.combo['combo.windowMs'];

/** More traits take longer to read, so the Combo window grows a little with them (Patience grows the same way). */
export const COMBO_MS_PER_EXTRA_TRAIT = 500;
/** The Combo window on a board with this many traits: the tuned window, plus 0.5s per trait beyond 3 (6s at 5 traits). */
export const comboWindowFor = (windowMs: number, traits: number): number => windowMs + COMBO_MS_PER_EXTRA_TRAIT * Math.max(0, traits - 3);

type Tuning = Record<string, number>;

const s = (n: number) => (n === 1 ? '' : 's');
const secs = (ms: number) => `${Math.round(ms / 100) / 10}s`;
const nth = (n: number) => (n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);

const TEXT: Record<PassiveId, (t: Tuning) => string> = {
  nine_lives: t => {
    const n = t['nineLives.charges'];
    const shield = t['nineLives.waveShield'] ?? 0;
    const shieldText = shield > 0
      ? ` Starts Wave 1 with ${shield} Overshield${s(shield)} (blocks any ${shield === 1 ? '1 hit' : `${shield} hits`} in Wave 1).`
      : '';
    return (
      (n === 1
        ? 'Once per fight, a knockout leaves you on 1 heart.'
        : `${n} times per fight, a knockout leaves you on 1 heart.`) + shieldText
    );
  },
  scrappy: t => {
    const base = t['scrappy.base'] ?? 0;
    const perHeart = t['scrappy.perHeart'];
    return base > 0
      ? `+${base} claw damage on every Set, plus +${perHeart} per missing heart.`
      : `+${perHeart} damage per missing heart on every Set.`;
  },
  combo: t =>
    `Manual Sets within ${secs(t['combo.windowMs'])} chain (a little longer with 4 or 5 traits): +${t['combo.perStep']} damage per step (max +${t['combo.max'] * t['combo.perStep']}). A mistake breaks it.`,
  hot_streak: t => {
    const dmg = t['hotStreak.damage'] ?? 0;
    const mult = Math.round((t['hotStreak.multiplier'] ?? 1.35) * 100) / 100;
    return dmg > 0
      ? `Every 3 Combo steps arms your next manual Set for +${dmg} base damage and ×${mult}.`
      : `Every 3 Combo steps arms your next manual Set for ×${mult}.`;
  },
  grudge: t =>
    `Losing a heart or blocking a hit with Shield stores 1 Grudge (max ${t['grudge.max']}). Your next Set unleashes +${t['grudge.damage']} damage per Grudge.`,
  thick_hide: t => {
    const n = t['thickHide.perWave'];
    return n === 1
      ? 'Start each wave with 1 Overshield (blocks any 1 heart loss and feeds Grudge).'
      : `Start each wave with ${n} Overshields (each blocks any 1 heart loss and feeds Grudge).`;
  },
  patience: t => {
    const ms = Math.max(2500, t['patience.windowMs'] ?? 5000);
    return `A Set made ${secs(ms)}+ after the last one deals +${t['patience.damage']} damage (keeps ticking during Deep Freeze).`;
  },
  deep_freeze: t =>
    `Every Rainbow Strike freezes the clock and foe for ${secs(t['deepFreeze.ms'])} while Patience keeps ticking.`,
  zoomies: t =>
    `Every ${nth(t['zoomies.every'])} manual Set re-deals the board clean (duds and hidden cards gone).` +
    (t['zoomies.powerCards'] > 0 ? ` Turns ${t['zoomies.powerCards']} card${s(t['zoomies.powerCards'])} into Power cards` : '') +
    ((t['zoomies.empower'] ?? 0) > 0 ? `, adds +${t['zoomies.empower']} Card Power` : '') +
    ((t['zoomies.shield'] ?? 0) > 0 ? `, and grants ${t['zoomies.shield']} Shield (blocks any 1 hit).` : '.'),
  fetch: t => {
    const n = t['fetch.count'];
    return `Matching a Card Power, Gold, or Holo card brings ${n === 1 ? 'a new one' : `${n} new ones`} onto the board.`;
  },
  big_scoop: t =>
    `Every ${nth(t['scoop.every'])} Set triggers an Echo Set (full Set damage & all on-match effects).`,
  tidal_counter: t =>
    `+${t['tidalCounter.windowPct']}% Perfect Parry window. Parries deal +${t['tidalCounter.damage']} damage and advance Big Scoop by ${t['tidalCounter.scoopAdvance']}.`,
  living_monument: t => {
    const base = Math.round(t['cairn.baseBounty']);
    const maxTier = Math.max(2, Math.round(t['cairn.maxTier']));
    const topBounty = base + Math.round(t['cairn.stepBounty']) * (maxTier - 1);
    const unanchored = Math.round(Math.min(1, t['cairn.unanchoredMult']) * 100) / 100;
    const erosion = Math.max(1, Math.round(t['cairn.erosionSets']));
    return `+ Match without a Cairn to petrify the center card (Sticky Mark, +${base}→+${topBounty} bounty + 2×2 shatter at T${maxTier}). − Unanchored Sets ×${unanchored}; skip a Cairn ${erosion} Sets and it crumbles.`;
  },
  crucible_blaze: t => {
    const dur = secs(t['ember.durationMs']);
    const wh = secs(t['ember.whiteHotMs']);
    const sm = Math.round(t['ember.smolderFlat']);
    const wf = Math.round(t['ember.whiteHotFlat']);
    const mult = Math.round((1 + t['ember.perCardMult']) * 100) / 100;
    const cold = Math.round(Math.min(1, t['ember.coldBiteMult']) * 100) / 100;
    return `+ Fires become ${dur} live Embers (last ${wh} White-Hot); every Set kindles 1. Devour for +${sm}/+${wf} & ×${mult}/card. − Cold Sets ×${cold}; burnt Embers leave Ash Duds.`;
  },
  chromatic_ladder: t => {
    const f2 = Math.round(t['ladder.rung2Flat']);
    const m2 = Math.round(t['ladder.rung2Mult'] * 100) / 100;
    const f3 = Math.round(t['ladder.rung3Flat']);
    const m3 = Math.round(t['ladder.rung3Mult'] * 100) / 100;
    const rep = Math.round(Math.min(1, t['ladder.repeatMult']) * 100) / 100;
    return `+ Climbing strictly higher diffCount scales +${f2}/×${m2} → +${f3}/×${m3} (+${Math.max(1, Math.round(t['ladder.apexEvoTicks']))} evo tick at Apex). − Matching the SAME diffCount back-to-back deals ×${rep} & resets!`;
  },
  counterfeit_stamp: t => {
    const graces = Math.max(1, Math.round(t['contraband.startGraces']));
    const every = Math.max(1, Math.round(t['contraband.stampEvery']));
    const flat = Math.round(t['contraband.flat']);
    const mult = Math.round(t['contraband.mult'] * 100) / 100;
    const tax = Math.round(t['contraband.honestFlatTax']);
    const hMult = Math.round(Math.min(1, t['contraband.honestMult']) * 100) / 100;
    const felony = Math.max(1, Math.round(t['contraband.felonyHearts']));
    return `+ Start +${graces} Graces & 1 Stamp (recharges/${every} Sets). 1-trait misses hit as full +${flat} & ×${mult} Sets! − Honest Sets ${tax} & ×${hMult}; 2+-trait misses cost ${felony}♥ & 1 Grace.`;
  },
  three_shell_finale: t => {
    const blind = Math.round(t['mimic.blindFlat']);
    const bMult = Math.round(t['mimic.blindMult'] * 100) / 100;
    const plain = Math.round(Math.min(1, t['mimic.plainTellMult']) * 100) / 100;
    return `+ 3rd tapped card doubles (×${Math.round(t['mimic.focalMult'])}) its Card Power, Holo, Gold & trick bonuses; 1 new card/Set flips Veiled (+${blind} & ×${bMult} blind). − Plain 3rd tap ×${plain}; Veiled miss −3s.`;
  },
  voltaic_storm: t => {
    const dur = secs(t['storm.durationMs']);
    const f1 = Math.round(t['storm.tier1Flat']);
    const m1 = Math.round(t['storm.tier1Mult'] * 100) / 100;
    const f2 = Math.round(t['storm.tier2Flat']);
    const m2 = Math.round(t['storm.tier2Mult'] * 100) / 100;
    const calm = Math.round(Math.min(1, t['storm.calmMult']) * 100) / 100;
    return `+ All-Bolt Set flips +1 trait (+${f1} & ×${m1}, ${dur}); All-Bolt again → +2 traits (+${f2} & ×${m2}, +${dur}). − Fail an unhinted Set in ${dur} → −1♥; Calm Sets ×${calm}.`;
  },
  coiled_ambush: t => {
    const coil = Math.round(t['viper.coilMaxMult'] * 100) / 100;
    const win = secs(t['viper.chainWindowMs']);
    const s2 = Math.round(t['viper.secondStrikeMult'] * 100) / 100;
    const s3 = Math.round(t['viper.thirdStrikeMult'] * 100) / 100;
    return `+ Waiting ramps attack up to ×${coil}; 2nd Set in ${win} hits ×${s2}; 3rd Set in ${win} hits ×${s3}! − After Set 1, fail to land Set 2 within ${win} → lose 1♥!`;
  },
  four_four_pocket: t => {
    const lo = secs(t['beat.minMs']);
    const hi = secs(t['beat.maxMs']);
    const flat = Math.round(t['beat.flatPerStack']);
    const mult = Math.round(t['beat.multPerStack'] * 100) / 100;
    const max = Math.max(1, Math.round(t['beat.maxStacks']));
    const off = Math.round(Math.min(1, t['beat.offBeatMult']) * 100) / 100;
    return `+ Match inside the beat pocket (${lo}–${hi}; Perfect Parries always On-Beat) → Harmony (+${flat} & +${mult}×/stack, max ${max}) & Peak ×2 triggers. − Rush OR drag → ×${off} & reset!`;
  },
};

const META: Record<PassiveId, Pick<PassiveDef, 'name' | 'icon'>> = {
  nine_lives: { name: 'Nine Lives', icon: 'lorc/cat' },
  scrappy: { name: 'Scrappy', icon: 'lorc/fist' },
  combo: { name: 'Combo', icon: 'lorc/lightning-branches' },
  hot_streak: { name: 'Hot Streak', icon: 'lorc/fireball' },
  grudge: { name: 'Grudge', icon: 'lorc/fist' },
  thick_hide: { name: 'Thick Hide', icon: 'lorc/turtle-shell' },
  patience: { name: 'Patience', icon: 'lorc/hourglass' },
  deep_freeze: { name: 'Deep Freeze', icon: 'lorc/snowflake-1' },
  zoomies: { name: 'Zoomies', icon: 'delapouite/jumping-dog' },
  fetch: { name: 'Fetch', icon: 'delapouite/sitting-dog' },
  big_scoop: { name: 'Big Scoop', icon: 'caro-asercion/axolotl' },
  tidal_counter: { name: 'Tidal Counter', icon: 'lorc/big-wave' },
  living_monument: { name: 'Living Monument', icon: 'lorc/turtle-shell' },
  crucible_blaze: { name: 'Crucible Blaze', icon: 'lorc/fireball' },
  chromatic_ladder: { name: 'Chromatic Ladder', icon: 'lorc/rainbow-star' },
  counterfeit_stamp: { name: 'Counterfeit Stamp', icon: 'delapouite/post-stamp' },
  three_shell_finale: { name: 'Three-Shell Finale', icon: 'lorc/drama-masks' },
  voltaic_storm: { name: 'Voltaic Storm', icon: 'lorc/power-lightning' },
  coiled_ambush: { name: 'Coiled Ambush', icon: 'lorc/snake' },
  four_four_pocket: { name: 'The 4/4 Pocket', icon: 'delapouite/metronome' },
};

/** Player-facing text for a passive with (possibly node-adjusted) tuning. */
export const describePassive = (id: PassiveId, tuning?: Tuning): string =>
  TEXT[id]({ ...PASSIVE_TUNING[id], ...tuning });

const passiveDef = (id: PassiveId): PassiveDef => ({
  id,
  ...META[id],
  tuning: { ...PASSIVE_TUNING[id] },
  text: describePassive(id),
});

export const PASSIVES = Object.fromEntries(
  (Object.keys(PASSIVE_TUNING) as PassiveId[]).map(id => [id, passiveDef(id)])
) as Record<PassiveId, PassiveDef>;

export const getPassive = (id: PassiveId): PassiveDef => PASSIVES[id];

// ─── Late-Term Scaling Passives (14 fighters × 3 stances = 42; 1 active at a time) ───

/** Adventure star milestones unlocking Stance I (World 2), Stance II (World 3), and Stance III (World 4). */
export const SCALING_PASSIVE_UNLOCK_STARS = [10, 24, 46] as const;

const sp = (def: ScalingPassiveDef): [ScalingPassiveId, ScalingPassiveDef] => [def.id, def];

export const SCALING_PASSIVES: Readonly<Record<ScalingPassiveId, ScalingPassiveDef>> = Object.fromEntries([
  // 1. Orange Tabby
  sp({
    id: 'tabby_scar_ledger',
    fighter: 'Orange Tabby',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Nine Scars',
    icon: 'lorc/claw-slashes',
    accent: '#DC2626',
    tagline: 'Start with -1 Max Heart; losing a Heart, breaking a Shield, or Overhealing (max 1/Set) compounds ×1.16 Set damage.',
    shortHudLabel: 'Scars',
    synergyTags: ['vitality', 'max_hearts'],
    tuning: { step: 1.16, cap: 6.0 },
  }),
  sp({
    id: 'tabby_demolition_fervor',
    fighter: 'Orange Tabby',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Catnip Detonator',
    icon: 'lorc/bright-explosion',
    accent: '#EA580C',
    tagline: 'Manual Sets after a quiet Set (0 extra cards destroyed) deal ×0.85; every 6 destroyed cards compounds ×1.15 Set damage and +2 matched Board-Slot Power.',
    shortHudLabel: 'Detonator',
    synergyTags: ['destruction', 'board_power'],
    tuning: { step: 1.15, cap: 8.0, everyCards: 6, slotPower: 2, taxMult: 0.85 },
  }),
  sp({
    id: 'tabby_cataclysm_purr',
    fighter: 'Orange Tabby',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Apex Predator',
    icon: 'lorc/shining-heart',
    accent: '#D97706',
    tagline: 'Scrappy flat bonus sleeps above half Hearts; every Echo Set or Nine Lives compounds ×1.22 Set damage and +5% Echo chance for the fight.',
    shortHudLabel: 'Predator',
    synergyTags: ['echoes', 'streaks'],
    tuning: { step: 1.22, cap: 10.0, echoChancePct: 5, maxEchoChancePct: 40 },
  }),

  // 2. Sly Fox
  sp({
    id: 'fox_afterburner',
    fighter: 'Sly Fox',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Overclocked Streak',
    icon: 'delapouite/speedometer',
    accent: '#EA580C',
    tagline: 'Combo window is 1s tighter and dropping Combo halves stacks; each Hot Streak compounds ×1.20 Set damage and +0.15× to future Hot Streaks.',
    shortHudLabel: 'Overclock',
    synergyTags: ['streaks', 'time'],
    modifiers: { passiveTuning: { 'combo.windowMs': -1000 } },
    tuning: { step: 1.20, cap: 8.0, hotStreakStep: 0.15, hotStreakCap: 1.50 },
  }),
  sp({
    id: 'fox_wildfire_sly',
    fighter: 'Sly Fox',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Wildfire Trail',
    icon: 'lorc/flame-spin',
    accent: '#DC2626',
    tagline: 'Manual Sets below 2 Combo deal ×0.80; every 5 cards burned compounds ×1.16 Set & Burn damage and adds +2 permanent Burn damage.',
    shortHudLabel: 'Wildfire',
    synergyTags: ['burn', 'streaks'],
    tuning: { step: 1.16, cap: 8.0, everyBurned: 5, burnFlat: 2, taxMult: 0.80 },
  }),
  sp({
    id: 'fox_phantom_heist',
    fighter: 'Sly Fox',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Slipstream Echo',
    icon: 'lorc/echo-ripples',
    accent: '#7C3AED',
    tagline: 'Unmarked max-Combo manual Sets drop Combo to 1; matching a Marked card at max Combo triggers an Echo Set and compounds ×1.22 Set damage.',
    shortHudLabel: 'Slipstream',
    synergyTags: ['echoes', 'marks'],
    tuning: { step: 1.22, cap: 10.0 },
  }),

  // 3. Panda
  sp({
    id: 'panda_iron_karma',
    fighter: 'Panda',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Iron Karma',
    icon: 'lorc/checked-shield',
    accent: '#0D9488',
    tagline: 'Manual Sets with 0 Grudge and 0 Shields deal ×0.85; releasing Grudge or breaking a Shield compounds ×1.18 Set damage and +3 Board-Slot Power.',
    shortHudLabel: 'Karma',
    synergyTags: ['shields', 'parries'],
    tuning: { step: 1.18, cap: 8.0, slotPower: 3, taxMult: 0.85 },
  }),
  sp({
    id: 'panda_seismic_weight',
    fighter: 'Panda',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Tectonic Bamboo',
    icon: 'delapouite/bamboo',
    accent: '#15803D',
    tagline: 'No Wave-1 Thick Hide Shield; healing, Overhealing, or gaining Max Hearts (max 1/Set) compounds ×1.10 Set damage (×1.20 at full Hearts).',
    shortHudLabel: 'Tectonic',
    synergyTags: ['max_hearts', 'vitality'],
    tuning: { step: 1.10, fullStep: 1.20, cap: 8.0 },
  }),
  sp({
    id: 'panda_zen_counterweight',
    fighter: 'Panda',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Shattered Zen',
    icon: 'delapouite/yin-yang',
    accent: '#6366F1',
    tagline: 'Manual Sets with 0 Grudge deal ×0.85; Grudge gives +0.30× mult instead of flat, and each Grace spent or Board Wipe compounds ×1.22 & +2 all-slot power.',
    shortHudLabel: 'Zen',
    synergyTags: ['graces', 'board_wipe'],
    tuning: { step: 1.22, cap: 10.0, grudgeMultPerStack: 0.30, allSlotPower: 2, taxMult: 0.85 },
  }),

  // 4. Emperor Penguin
  sp({
    id: 'penguin_glacial_epoch',
    fighter: 'Emperor Penguin',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Glacial Epoch',
    icon: 'lorc/frozen-orb',
    accent: '#0284C7',
    tagline: 'Fast non-Rainbow manual Sets deal ×0.80; every Rainbow or Freeze triggered (max 1/Set) compounds ×1.10 Set damage and adds +0.3s to future Freezes.',
    shortHudLabel: 'Epoch',
    synergyTags: ['prism', 'time'],
    tuning: { step: 1.10, cap: 6.0, freezeAddMs: 300, maxFreezeAddMs: 3000, taxMult: 0.80 },
  }),
  sp({
    id: 'penguin_aurora_refraction',
    fighter: 'Emperor Penguin',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Aurora Refraction',
    icon: 'delapouite/prism',
    accent: '#7C3AED',
    tagline: 'Non-Holo manual Sets deal ×0.85 and Patience gives 0 flat; matching Holo cards (max 1/Set) adds +10% to all Holo mults and compounds ×1.12.',
    shortHudLabel: 'Aurora',
    synergyTags: ['holo', 'prism'],
    tuning: { step: 1.12, cap: 6.0, holoMultStep: 0.10, holoMultCap: 0.60, taxMult: 0.85 },
  }),
  sp({
    id: 'penguin_permafrost_canvas',
    fighter: 'Emperor Penguin',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Absolute Patience',
    icon: 'lorc/sands-of-time',
    accent: '#1D4ED8',
    tagline: 'Patience needs +1.5s longer and manual Sets under 2.5s lose 1 stack; each Patient Set compounds ×1.15 Set damage (×1.25 during Freeze or Shading).',
    shortHudLabel: 'Permafrost',
    synergyTags: ['time', 'shading'],
    modifiers: { passiveTuning: { 'patience.windowMs': 1500 } },
    tuning: { step: 1.15, boostStep: 1.25, cap: 8.0, rushThresholdMs: 2500 },
  }),

  // 5. Corgi
  sp({
    id: 'corgi_royal_kennel',
    fighter: 'Corgi',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Grand Estate',
    icon: 'lorc/field',
    accent: '#16A34A',
    tagline: 'Manual Sets on ≤12 cards deal ×0.85; Zoomies also grows the board +1, and every Zoomies or board growth stamps +2 all-slot power & compounds ×1.16.',
    shortHudLabel: 'Estate',
    synergyTags: ['field_size', 'board_power'],
    tuning: { step: 1.16, cap: 8.0, allSlotPower: 2, taxMult: 0.85 },
  }),
  sp({
    id: 'corgi_golden_retriever',
    fighter: 'Corgi',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Golden Retriever',
    icon: 'lorc/crown-coin',
    accent: '#CA8A04',
    tagline: 'Plain manual Sets deal ×0.80 and pause Zoomies; every 3 bonus cards Fetched compounds ×1.15 Set damage and adds +2 to future Power & Gold cards.',
    shortHudLabel: 'Retriever',
    synergyTags: ['coins', 'holo'],
    tuning: { step: 1.15, cap: 8.0, everyFetched: 3, powerAdd: 2, goldAdd: 2, taxMult: 0.80 },
  }),
  sp({
    id: 'corgi_zoomies_overdrive',
    fighter: 'Corgi',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Hyper-Zoomies',
    icon: 'delapouite/jumping-dog',
    accent: '#D97706',
    tagline: 'Zoomies loses its Shield and needs +1 Set; every Zoomies or Board Wipe compounds ×1.22 Set damage and adds +3 to future Zoomies Card Power.',
    shortHudLabel: 'Zoomies+',
    synergyTags: ['board_wipe', 'echoes'],
    modifiers: { passiveTuning: { 'zoomies.every': 1, 'zoomies.shield': -1 } },
    tuning: { step: 1.22, cap: 10.0, zoomPowerAdd: 3, zoomPowerCap: 24 },
  }),

  // 6. Axolotl
  sp({
    id: 'axolotl_abyssal_undertow',
    fighter: 'Axolotl',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Abyssal Undertow',
    icon: 'lorc/big-wave',
    accent: '#0891B2',
    tagline: 'Big Scoop needs +1 Set and skipped Parries lose 2 stacks; Parries (×2 on Perfect) or every 2nd Big Scoop compound ×1.16 Set & +0.15× Echo dmg.',
    shortHudLabel: 'Undertow',
    synergyTags: ['parries', 'echoes'],
    modifiers: { passiveTuning: { 'scoop.every': 1 } },
    tuning: { step: 1.16, cap: 8.0, echoMultStep: 0.15, echoMultCap: 1.50 },
  }),
  sp({
    id: 'axolotl_coral_network',
    fighter: 'Axolotl',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Coral Conduit',
    icon: 'lorc/linked-rings',
    accent: '#EC4899',
    tagline: 'Unlinked manual Sets deal ×0.85; every 2 Link bursts or Echo Sets (max 1/Set) compound ×1.14 Set damage and add +0.20× Link damage.',
    shortHudLabel: 'Coral',
    synergyTags: ['links', 'echoes'],
    tuning: { step: 1.14, cap: 6.0, everyLinksOrEchoes: 2, linkMultStep: 0.20, linkMultCap: 2.0, taxMult: 0.85 },
  }),
  sp({
    id: 'axolotl_prophetic_tide',
    fighter: 'Axolotl',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Oracle Surge',
    icon: 'lorc/third-eye',
    accent: '#7C3AED',
    tagline: 'Unhinted non-Parry Sets at 2+ Hints deal ×0.80; using a Hint, Grace, or Evolution ignition (max 1/Set) advances Big Scoop +2 & compounds ×1.10.',
    shortHudLabel: 'Oracle',
    synergyTags: ['hints', 'graces'],
    tuning: { step: 1.10, cap: 6.0, scoopAdvance: 2, taxMult: 0.80 },
  }),

  // 7. Cairn Turtle
  sp({
    id: 'cairn_tectonic_heirloom',
    fighter: 'Cairn Turtle',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Tectonic Heirloom',
    icon: 'delapouite/stone-pile',
    accent: '#78716C',
    tagline: 'Unanchored Sets deal ×0.70; every Cairn shattered compounds ×1.20 Set damage and permanently boosts future Cairn bounties +35% (up to +210%).',
    shortHudLabel: 'Heirloom',
    synergyTags: ['sticky', 'marks'],
    modifiers: { passiveTuning: { 'cairn.unanchoredMult': -0.10 } },
    tuning: { step: 1.20, cap: 8.0, bountyPctStep: 0.35, bountyPctCap: 2.10 },
  }),
  sp({
    id: 'cairn_bedrock_foundation',
    fighter: 'Cairn Turtle',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Bedrock Sanctum',
    icon: 'delapouite/stone-wall',
    accent: '#475569',
    tagline: 'Cairn shatters lose their 2×2 blast; chiseling stamps +2 Board-Slot Power in a cross & compounds ×1.10 (max 1/Set), scaling that slot ×1.5 on shatter.',
    shortHudLabel: 'Bedrock',
    synergyTags: ['board_power', 'shields'],
    tuning: { step: 1.10, cap: 6.0, crossSlotPower: 2, shatterSlotFactor: 1.5, shatterSlotCap: 60 },
  }),
  sp({
    id: 'cairn_avalanche_quarry',
    fighter: 'Cairn Turtle',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Continental Drift',
    icon: 'lorc/cracked-ball-dunk',
    accent: '#B45309',
    tagline: 'Single-Cairn shatters deal ×0.85; every Monolith Crash or Board Wipe on a Cairn raises Cairn cap +1 (max +2) and compounds ×1.30 Set damage.',
    shortHudLabel: 'Drift',
    synergyTags: ['board_wipe', 'destruction'],
    tuning: { step: 1.30, cap: 10.0, singleTaxMult: 0.85, maxExtraCairns: 2 },
  }),

  // 8. Cinder Drake
  sp({
    id: 'drake_white_hot_furnace',
    fighter: 'Cinder Drake',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Crucible Furnace',
    icon: 'lorc/fire-ring',
    accent: '#EA580C',
    tagline: 'Smoldering Embers give 0 flat and Cold Sets deal ×0.65; devouring a White-Hot Ember compounds ×1.20 Set damage and +35% White-Hot power.',
    shortHudLabel: 'Furnace',
    synergyTags: ['burn', 'time'],
    modifiers: { passiveTuning: { 'ember.coldBiteMult': -0.10 } },
    tuning: { step: 1.20, cap: 8.0, whiteHotPctStep: 0.35, whiteHotPctCap: 2.10 },
  }),
  sp({
    id: 'drake_ash_phoenix',
    fighter: 'Cinder Drake',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Ash Phoenix',
    icon: 'skoll/burning-skull',
    accent: '#B91C1C',
    tagline: 'Start each wave with 1 Ash Dud on board; clearing or wiping an Ash Dud or Hazard (max 1/Set) compounds ×1.10 Set damage and kindles 1 Ember.',
    shortHudLabel: 'Phoenix',
    synergyTags: ['hazards', 'board_wipe'],
    tuning: { step: 1.10, cap: 6.0 },
  }),
  sp({
    id: 'drake_solar_flare',
    fighter: 'Cinder Drake',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Solar Conflagration',
    icon: 'lorc/sun',
    accent: '#D97706',
    tagline: 'Cold non-Orange manual Sets kindle no Ember; every all-Orange Set or 2+-Ember Set compounds ×1.22 Set damage and +25% Burn & Blast damage.',
    shortHudLabel: 'Solar',
    synergyTags: ['color_orange', 'destruction'],
    tuning: { step: 1.22, cap: 10.0, burnBlastStep: 0.25, burnBlastCap: 2.50 },
  }),

  // 9. Prism Frog
  sp({
    id: 'frog_harmonic_crescendo',
    fighter: 'Prism Frog',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Harmonic Crescendo',
    icon: 'lorc/rainbow-star',
    accent: '#8B5CF6',
    tagline: 'Repeat Notes deal ×0.65 and lose 1 stack; every Rung 3+ Apex compounds ×1.20 Set damage and adds +1 Evolution charge to future Apexes (cap +3).',
    shortHudLabel: 'Crescendo',
    synergyTags: ['prism', 'holo'],
    modifiers: { passiveTuning: { 'ladder.repeatMult': -0.10 } },
    tuning: { step: 1.20, cap: 8.0, extraApexEvoCap: 3 },
  }),
  sp({
    id: 'frog_four_trait_virtuoso',
    fighter: 'Prism Frog',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Quadra Virtuoso',
    icon: 'delapouite/palette',
    accent: '#0D9488',
    tagline: 'Sets on ≤3 traits deal ×0.85; every 3rd manual Set triggers Shading (12s); 4-trait Rainbows compound ×1.20 (every 2nd Shading Set ×1.10).',
    shortHudLabel: 'Quadra',
    synergyTags: ['shading', 'prism'],
    tuning: { step: 1.10, rainbowStep: 1.20, everyShading: 2, cap: 6.0, shadingMs: 12000, everyManual: 3, taxMult: 0.85 },
  }),
  sp({
    id: 'frog_spectrum_cascade',
    fighter: 'Prism Frog',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Chromatic Echo',
    icon: 'delapouite/star-formation',
    accent: '#0284C7',
    tagline: 'Same-Number manual Sets deal ×0.75 and cannot climb; every 2nd 1-2-3 Set or new Purity step compounds ×1.15 and adds +10% Echo chance on Apex.',
    shortHudLabel: 'Spectrum',
    synergyTags: ['number_diff', 'echoes'],
    tuning: { step: 1.15, everyTriggers: 2, cap: 6.0, apexEchoPctStep: 10, apexEchoPctCap: 40, sameNumTaxMult: 0.75 },
  }),

  // 10. Bandit Raccoon
  sp({
    id: 'raccoon_compound_interest',
    fighter: 'Bandit Raccoon',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Laundered Compound',
    icon: 'delapouite/two-coins',
    accent: '#CA8A04',
    tagline: 'Honest manual Sets pay 2¢ fence tax; each Contraband Set steals +10¢, compounds ×1.16 Set damage, and adds +5% mult per 20¢ earned this fight.',
    shortHudLabel: 'Compound',
    synergyTags: ['coins', 'graces'],
    tuning: { step: 1.16, cap: 8.0, stealCoins: 10, fenceTax: 2, multPer20Coins: 0.05, coinMultCap: 2.50 },
  }),
  sp({
    id: 'raccoon_master_forger',
    fighter: 'Bandit Raccoon',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Master Counterfeiter',
    icon: 'delapouite/post-stamp',
    accent: '#4F46E5',
    tagline: '2+-trait busts strip all Shields and halve stacks; each Contraband Set compounds ×1.18 Set damage, +0.15× Contraband mult, and +1 Shield every 2.',
    shortHudLabel: 'Forger',
    synergyTags: ['graces', 'shields'],
    tuning: { step: 1.18, cap: 8.0, contrabandMultStep: 0.15, contrabandMultCap: 1.50 },
  }),
  sp({
    id: 'raccoon_black_market_syndicate',
    fighter: 'Bandit Raccoon',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Black Market Boss',
    icon: 'lorc/domino-mask',
    accent: '#9333EA',
    tagline: "Honest manual Sets deal ×0.75 and won't recharge Stamp; Marked cards recharge Stamp, and Marked Contraband or Chests compound ×1.20 & +35% bounty.",
    shortHudLabel: 'Syndicate',
    synergyTags: ['marks', 'destruction'],
    tuning: { step: 1.20, cap: 10.0, honestTaxMult: 0.75, markBountyStep: 0.35, markBountyCap: 2.10 },
  }),

  // 11. Mimic Octopus
  sp({
    id: 'octopus_grand_prestige',
    fighter: 'Mimic Octopus',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'The Prestige',
    icon: 'lorc/drama-masks',
    accent: '#7C3AED',
    tagline: 'Plain 3rd taps deal ×0.70 and Peeking loses 1 stack; tapping a Veiled Shell 3rd compounds ×1.20 Set damage and adds +0.5× to 3rd-tap doubling (max ×5).',
    shortHudLabel: 'Prestige',
    synergyTags: ['board_power', 'holo'],
    modifiers: { passiveTuning: { 'mimic.plainTellMult': -0.10 } },
    tuning: { step: 1.20, cap: 8.0, focalAddStep: 0.5, focalCap: 5.0 },
  }),
  sp({
    id: 'octopus_ink_mirror',
    fighter: 'Mimic Octopus',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Chameleon Ink',
    icon: 'darkzaitzev/chameleon-glyph',
    accent: '#0891B2',
    tagline: 'Max Veiled Shells -1; tapping a Holo, Marked, or Wild card 3rd compounds ×1.15 Set damage and adds +5% Holo chance (cap +40%) & +2 refill Card Power.',
    shortHudLabel: 'Chameleon',
    synergyTags: ['holo', 'marks'],
    modifiers: { passiveTuning: { 'mimic.shellMax': -1 } },
    tuning: { step: 1.15, cap: 8.0, holoChanceStep: 5, holoChanceCap: 40, refillPowerStep: 2, refillPowerCap: 12 },
  }),
  sp({
    id: 'octopus_kraken_choreography',
    fighter: 'Mimic Octopus',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Eight-Arm Encore',
    icon: 'delapouite/kraken-tentacle',
    accent: '#BE185D',
    tagline: '1st & 2nd cards give 0 bonus power; tapping a Sticky or Hazard card 3rd shatters it, triggers an Echo Set, and compounds ×1.20 Set damage.',
    shortHudLabel: 'Kraken',
    synergyTags: ['sticky', 'echoes'],
    tuning: { step: 1.20, cap: 10.0 },
  }),

  // 12. Storm Jellyfish
  sp({
    id: 'jellyfish_eye_of_supercell',
    fighter: 'Storm Jellyfish',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Supercell Overcharge',
    icon: 'lorc/power-lightning',
    accent: '#2563EB',
    tagline: 'Calm Sets deal ×0.70; every unhinted manual Set during Storm compounds ×1.14 Set damage (×1.24 in Tier 2 Supercell) for the fight.',
    shortHudLabel: 'Supercell',
    synergyTags: ['shape_bolt', 'shading'],
    modifiers: { passiveTuning: { 'storm.calmMult': -0.10 } },
    tuning: { step: 1.14, tier2Step: 1.24, cap: 8.0 },
  }),
  sp({
    id: 'jellyfish_voltaic_conduit',
    fighter: 'Storm Jellyfish',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Arc Capacitor',
    icon: 'lorc/tesla-coil',
    accent: '#0284C7',
    tagline: 'Calm non-Bolt Sets deal ×0.85; every All-Bolt Set or Storm Laser (max 1/Set) compounds ×1.10 Set damage, +4 Laser/Rally dmg, and deals 1 Bolt.',
    shortHudLabel: 'Capacitor',
    synergyTags: ['destruction', 'shape_bolt'],
    tuning: { step: 1.10, cap: 6.0, laserRallyAdd: 4, calmNonBoltTax: 0.85 },
  }),
  sp({
    id: 'jellyfish_tempest_conductor',
    fighter: 'Storm Jellyfish',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Monsoon Ascension',
    icon: 'lorc/lightning-helix',
    accent: '#4F46E5',
    tagline: 'Storm Backlash costs 2♥; every clean Storm clear or Evolution ignited in Storm compounds ×1.28 Set damage and adds +2s to future Storms (cap +8s).',
    shortHudLabel: 'Monsoon',
    synergyTags: ['time', 'prism'],
    tuning: { step: 1.28, cap: 10.0, stormAddMs: 2000, stormAddCapMs: 8000, backlashHearts: 2 },
  }),

  // 13. Snap Viper
  sp({
    id: 'viper_neurotoxin_fangs',
    fighter: 'Snap Viper',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Venomous Escalation',
    icon: 'skoll/cobra',
    accent: '#15803D',
    tagline: 'Stopping at Fang 2 halves next Coil speed; every 3rd-Fang Deathstrike compounds ×1.24 Set damage and raises max Coil ceiling +0.25× (up to ×3.0).',
    shortHudLabel: 'Venom',
    synergyTags: ['streaks', 'time'],
    tuning: { step: 1.24, cap: 8.0, coilCeilingStep: 0.25, coilCeilingCap: 3.0 },
  }),
  sp({
    id: 'viper_serpent_parry',
    fighter: 'Snap Viper',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Fang Counter',
    icon: 'lorc/bestial-fangs',
    accent: '#0F766E',
    tagline: 'Coil charges 30% slower vs Parry foes; Parrying (or Fang 3 on non-Parry stages) maxes Coil, grants 1 Shield, and compounds ×1.20 Set damage.',
    shortHudLabel: 'Counter',
    synergyTags: ['parries', 'shields'],
    tuning: { step: 1.20, cap: 8.0, coilSlowFactor: 0.70 },
  }),
  sp({
    id: 'viper_hydra_shedding',
    fighter: 'Snap Viper',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Shedding Skin',
    icon: 'lorc/hydra',
    accent: '#047857',
    tagline: 'Fang 2 deals ×0.85 without an Echo; every Echo during a Fang Chain adds +1.5s chain time, +3 Board-Slot Power, and compounds ×1.18 Set damage.',
    shortHudLabel: 'Hydra',
    synergyTags: ['echoes', 'board_power'],
    tuning: { step: 1.18, cap: 10.0, chainExtendMs: 1500, slotPower: 3, fang2TaxMult: 0.85 },
  }),

  // 14. March Hare
  sp({
    id: 'hare_symphonic_crescendo',
    fighter: 'March Hare',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Grand Crescendo',
    icon: 'delapouite/metronome',
    accent: '#059669',
    tagline: 'Off-Beat manual Sets deal ×0.65 and lose 2 stacks; every Peak Harmony On-Beat Set compounds ×1.16 Set damage and raises Max Harmony +1 (up to 10).',
    shortHudLabel: 'Crescendo',
    synergyTags: ['time', 'streaks'],
    modifiers: { passiveTuning: { 'beat.offBeatMult': -0.10 } },
    tuning: { step: 1.16, cap: 8.0, maxHarmonyCap: 10 },
  }),
  sp({
    id: 'hare_double_time_echo',
    fighter: 'March Hare',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Polyrhythm Echo',
    icon: 'delapouite/harp',
    accent: '#0D9488',
    tagline: 'Harmony gives 0 flat damage; every doubled trigger or On-Beat Echo (max 1/Set) compounds ×1.15 Set damage and adds +5% Echo chance while On-Beat.',
    shortHudLabel: 'Polyrhythm',
    synergyTags: ['echoes', 'links'],
    tuning: { step: 1.15, cap: 8.0, onBeatEchoPctStep: 5, onBeatEchoPctCap: 40 },
  }),
  sp({
    id: 'hare_fermata_overture',
    fighter: 'March Hare',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: "Conductor's Encore",
    icon: 'delapouite/trumpet-flag',
    accent: '#6D28D9',
    tagline: 'Beat Pocket is 25% narrower; every Perfect Parry, Same-Number On-Beat, or Evolution ignition (max 1/Set) grants a Fermata Shield & compounds ×1.20.',
    shortHudLabel: 'Fermata',
    synergyTags: ['parries', 'number_same'],
    tuning: { step: 1.20, cap: 10.0, pocketNarrowPct: 0.25 },
  }),
]) as Readonly<Record<ScalingPassiveId, ScalingPassiveDef>>;

export const ALL_SCALING_PASSIVES: readonly ScalingPassiveDef[] = Object.values(SCALING_PASSIVES);

export const isScalingPassiveId = (id: unknown): id is ScalingPassiveId =>
  typeof id === 'string' && Object.prototype.hasOwnProperty.call(SCALING_PASSIVES, id);

export const getScalingPassive = (id: ScalingPassiveId | string | null | undefined): ScalingPassiveDef | undefined =>
  isScalingPassiveId(id) ? SCALING_PASSIVES[id] : undefined;

const BY_FIGHTER: Readonly<Record<CharacterName, readonly [ScalingPassiveDef, ScalingPassiveDef, ScalingPassiveDef]>> =
  ALL_SCALING_PASSIVES.reduce(
    (acc, def) => {
      const list = (acc[def.fighter] ?? []) as ScalingPassiveDef[];
      list[def.slotIndex] = def;
      acc[def.fighter] = list as unknown as [ScalingPassiveDef, ScalingPassiveDef, ScalingPassiveDef];
      return acc;
    },
    {} as Record<CharacterName, [ScalingPassiveDef, ScalingPassiveDef, ScalingPassiveDef]>
  );

/** The 3 selectable late-term Scaling Passives for a fighter (ordered Stance I → II → III). */
export const scalingPassivesForFighter = (
  fighter: string
): readonly [ScalingPassiveDef, ScalingPassiveDef, ScalingPassiveDef] => {
  const canonical = normalizeFighterName(fighter) as CharacterName;
  const defs = BY_FIGHTER[canonical];
  if (!defs || defs.length !== 3) {
    throw new Error(`Missing 3 scaling passives for fighter ${fighter}`);
  }
  return defs;
};

/** Default (Stance I) Scaling Passive ID for a fighter. */
export const defaultScalingPassiveForFighter = (fighter: string): ScalingPassiveId =>
  scalingPassivesForFighter(fighter)[0].id;

/** True when `id` is one of `fighter`'s 3 Scaling Passives. */
export const isScalingPassiveForFighter = (fighter: string, id: unknown): id is ScalingPassiveId => {
  if (!isScalingPassiveId(id)) return false;
  return SCALING_PASSIVES[id].fighter === normalizeFighterName(fighter);
};

/** True when a Scaling Passive is unlocked at `starsEarned` (always true when `allUnlocked` is set, e.g. Summit / Practice). */
export const isScalingPassiveUnlocked = (
  starsEarned: number,
  id: ScalingPassiveId,
  allUnlocked = false
): boolean => allUnlocked || starsEarned >= SCALING_PASSIVES[id].unlockStars;
