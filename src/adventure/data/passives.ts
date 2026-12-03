/**
 * Fighter passives: two per fighter, always on. Their behaviour is hand-coded
 * in engine/passives.ts; the numbers live here as tuning keys, which skill
 * nodes adjust through `Modifiers.passiveTuning` (deltas that add up).
 */
import type { PassiveDef, PassiveId } from '../types';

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
