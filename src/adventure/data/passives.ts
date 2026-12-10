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
  zoomies: { 'zoomies.every': 5, 'zoomies.powerCards': 2, 'zoomies.empower': 0, 'zoomies.shield': 1 },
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
    'contraband.honestFlatTax': 0,
    'contraband.honestMult': 0.80,
    'contraband.felonyHearts': 2,
    'contraband.bailBondCoins': 0,
  },
  three_shell_finale: {
    'mimic.shellFlashMs': 2500,
    'mimic.blindChainStep': 0.30,
    'mimic.shellMax': 9,
    'mimic.refillShellCount': 1,
    'mimic.veiledMistakeSec': 3,
    'mimic.multiShellStep': 0,
    'mimic.fogAsShell': 0,
    'mimic.chainKeepSkip': 0,
    'mimic.waveStartShells': 0,
  },
  voltaic_storm: {
    'storm.durationMs': 7000,
    'storm.maxTimerMs': 14000,
    'storm.tier1Flat': 0,
    'storm.tier1Mult': 1,
    'storm.tier2Flat': 0,
    'storm.tier2Mult': 1,
    'storm.calmMult': 0.45,
    'storm.boltBiasPct': 5,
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
    'beat.waveStartFermata': 0,
  },
  third_card_crown: {
    'monkey.earlyMult': 0.50,
    'monkey.thirdMult': 3.00,
    'monkey.thirdInstaCrack': 0,
    'monkey.thirdSlotPaint': 0,
    'monkey.thirdEchoOnce': 0,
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
      ? `+${base} claw damage on every match, plus +${perHeart} per missing heart.`
      : `+${perHeart} damage per missing heart on every match.`;
  },
  combo: t =>
    `Make manual matches within ${secs(t['combo.windowMs'])} to chain Combo (a little longer with 4 or 5 features): +${t['combo.perStep']} damage per step, up to +${t['combo.max'] * t['combo.perStep']}. A mistake breaks it.`,
  hot_streak: t => {
    const dmg = t['hotStreak.damage'] ?? 0;
    const mult = Math.round((t['hotStreak.multiplier'] ?? 1.35) * 100) / 100;
    return dmg > 0
      ? `Every 3 Combo steps powers up your next manual match for +${dmg} damage and ×${mult}.`
      : `Every 3 Combo steps powers up your next manual match for ×${mult}.`;
  },
  grudge: t =>
    `Losing a heart or blocking a hit with Shield stores 1 Grudge (max ${t['grudge.max']}). Your next match unleashes +${t['grudge.damage']} damage per Grudge.`,
  thick_hide: t => {
    const n = t['thickHide.perWave'];
    return n === 1
      ? 'Start each wave with 1 Overshield (blocks any 1 heart loss and feeds Grudge).'
      : `Start each wave with ${n} Overshields (each blocks any 1 heart loss and feeds Grudge).`;
  },
  patience: t => {
    const ms = Math.max(2500, t['patience.windowMs'] ?? 5000);
    return `A match made ${secs(ms)}+ after the last one deals +${t['patience.damage']} damage (keeps ticking during Deep Freeze).`;
  },
  deep_freeze: t =>
    `Every Rainbow match (all 3 colors) slows enemies & freezes timers in timed fights for ${secs(t['deepFreeze.ms'])} while Patience keeps ticking.`,
  zoomies: t => {
    const extras: string[] = [];
    if (t['zoomies.powerCards'] > 0) {
      extras.push(`creates ${t['zoomies.powerCards']} glowing Power card${s(t['zoomies.powerCards'])} (+5 bonus damage)`);
    }
    if ((t['zoomies.empower'] ?? 0) > 0) {
      extras.push(`adds +${t['zoomies.empower']} Card Power`);
    }
    if ((t['zoomies.shield'] ?? 0) > 0) {
      extras.push(`grants ${t['zoomies.shield']} Shield`);
    }
    const tail =
      extras.length === 0
        ? ''
        : extras.length === 1
          ? ` Also ${extras[0]}.`
          : ` Also ${extras.slice(0, -1).join(', ')} and ${extras[extras.length - 1]}.`;
    return `Every ${nth(t['zoomies.every'])} manual match deals a fresh, clean board.${tail}`;
  },
  fetch: t => {
    const n = t['fetch.count'];
    return `Matching a glowing Power card (+5 bonus damage), Gold coin card, or shimmering Holo bonus card brings ${n === 1 ? 'a new bonus card' : `${n} new bonus cards`} onto your board.`;
  },
  big_scoop: t =>
    `Every ${nth(t['scoop.every'])} match triggers an Echo Match (full match damage & all on-match effects).`,
  tidal_counter: t =>
    `+${t['tidalCounter.windowPct']}% wider Perfect Parry window (matching in the golden sweet spot of an enemy attack bar). Parries deal +${t['tidalCounter.damage']} damage and speed up Big Scoop by ${t['tidalCounter.scoopAdvance']}.`,
  living_monument: t => {
    const base = Math.round(t['cairn.baseBounty']);
    const maxTier = Math.max(2, Math.round(t['cairn.maxTier']));
    const topBounty = base + Math.round(t['cairn.stepBounty']) * (maxTier - 1);
    const lessPct = Math.round((1 - Math.min(1, t['cairn.unanchoredMult'])) * 100);
    const erosion = Math.max(1, Math.round(t['cairn.erosionSets']));
    return `+ Matching without a Cairn turns the center card into a Sticky Cairn; match it ${maxTier} times to shatter it in a 2×2 blast (up to +${topBounty} damage). − Matches without a Cairn deal ${lessPct}% less, and skipping one for ${erosion} matches crumbles it.`;
  },
  crucible_blaze: t => {
    const dur = secs(t['ember.durationMs']);
    const wh = secs(t['ember.whiteHotMs']);
    const sm = Math.round(t['ember.smolderFlat']);
    const wf = Math.round(t['ember.whiteHotFlat']);
    const mult = Math.round((1 + t['ember.perCardMult']) * 100) / 100;
    const lessPct = Math.round((1 - Math.min(1, t['ember.coldBiteMult'])) * 100);
    return `+ Every match lights a live Ember (${dur}, White-Hot in its final ${wh}); matching Embers adds +${sm} damage (+${wf} White-Hot) and ×${mult} per Ember. − Skipping live Embers deals ${lessPct}% less, and burned-out Embers block a spot.`;
  },
  chromatic_ladder: t => {
    const f2 = Math.round(t['ladder.rung2Flat']);
    const m2 = Math.round(t['ladder.rung2Mult'] * 100) / 100;
    const f3 = Math.round(t['ladder.rung3Flat']);
    const m3 = Math.round(t['ladder.rung3Mult'] * 100) / 100;
    const lessPct = Math.round((1 - Math.min(1, t['ladder.repeatMult'])) * 100);
    const ticks = Math.max(1, Math.round(t['ladder.apexEvoTicks']));
    return `+ Make matches with more differing features in a row (1, then 2, then 3+) to climb for +${f2} (×${m2}) and +${f3} (×${m3}) plus +${ticks} evolution charge at step 3+. − Repeating the same number of differences twice in a row deals ${lessPct}% less and resets.`;
  },
  counterfeit_stamp: t => {
    const graces = Math.max(1, Math.round(t['contraband.startGraces']));
    const every = Math.max(1, Math.round(t['contraband.stampEvery']));
    const flat = Math.round(t['contraband.flat']);
    const mult = Math.round(t['contraband.mult'] * 100) / 100;
    const tax = Math.round(t['contraband.honestFlatTax']);
    const lessPct = Math.round((1 - Math.min(1, t['contraband.honestMult'])) * 100);
    const felony = Math.max(1, Math.round(t['contraband.felonyHearts']));
    const taxPart = tax < 0 ? `${tax} damage and ${lessPct}% less` : `${lessPct}% less`;
    return `+ Start with ${graces} Graces and a Stamp (recharges every ${every} matches) so 1-feature near-misses count as full matches (+${flat} damage and ×${mult}). − Honest matches deal ${taxPart}, and mistakes off by 2+ features cost ${felony} hearts and 1 Grace.`;
  },
  three_shell_finale: t => {
    const flash = secs(t['mimic.shellFlashMs'] ?? 2500);
    const step = t['mimic.blindChainStep'] ?? 0.30;
    const firstMult = Math.round((1 + step) * 100) / 100;
    const stepPct = Math.round(step * 100);
    const count = Math.max(1, Math.round(t['mimic.refillShellCount'] ?? 1));
    const snap = Math.max(0, Math.round(t['mimic.veiledMistakeSec'] ?? 3));
    return `+ After every match, ${count} new card${s(count)} flashes face-up for ${flash} before flipping face-down. Matching a face-down card deals ×${firstMult} and adds +${stepPct}% per face-down match in a row. − Skipping face-down cards resets your chain, and missing on one flips it up and costs ${snap}s (Free Peek anytime).`;
  },
  voltaic_storm: t => {
    const dur = secs(t['storm.durationMs']);
    const f1 = Math.round(t['storm.tier1Flat']);
    const m1 = Math.round(t['storm.tier1Mult'] * 100) / 100;
    const f2 = Math.round(t['storm.tier2Flat']);
    const m2 = Math.round(t['storm.tier2Mult'] * 100) / 100;
    const lessPct = Math.round((1 - Math.min(1, t['storm.calmMult'])) * 100);
    const extra1Bits: string[] = [];
    if (f1 > 0) extra1Bits.push(`+${f1} damage`);
    if (m1 > 1.005) extra1Bits.push(`×${m1}`);
    const extra2Bits: string[] = [];
    if (f2 > 0) extra2Bits.push(`+${f2} damage`);
    if (m2 > 1.005) extra2Bits.push(`×${m2}`);
    const extra1 = extra1Bits.length > 0 ? ` and ${extra1Bits.join(' ')}` : '';
    const extra2 = extra2Bits.length > 0 ? ` and ${extra2Bits.join(' ')}` : '';
    return `+ Match all Bolts to start a ${dur} Storm that adds +1 board feature like Shading (×10 damage${extra1}); match all Bolts again to add a 2nd feature like Background Color (×100 damage${extra2}) and +${dur}. − Matches outside a Storm deal ${lessPct}% less, and failing to match without a hint in ${dur} costs 1 heart.`;
  },
  coiled_ambush: t => {
    const coil = Math.round(t['viper.coilMaxMult'] * 100) / 100;
    const charge = secs(t['viper.coilChargeMs']);
    const win = secs(t['viper.chainWindowMs']);
    const s2 = Math.round(t['viper.secondStrikeMult'] * 100) / 100;
    const s3 = Math.round(t['viper.thirdStrikeMult'] * 100) / 100;
    return `+ Pause up to ${charge} to boost your next match up to ×${coil}. After your 1st match, a 2nd match within ${win} hits ×${s2}, and a 3rd match within ${win} hits ×${s3}. − Fail to make your 2nd match within ${win} and you lose 1 heart.`;
  },
  four_four_pocket: t => {
    const lo = secs(t['beat.minMs']);
    const hi = secs(t['beat.maxMs']);
    const flat = Math.round(t['beat.flatPerStack']);
    const pct = Math.round(t['beat.multPerStack'] * 100);
    const max = Math.max(1, Math.round(t['beat.maxStacks']));
    const lessPct = Math.round((1 - Math.min(1, t['beat.offBeatMult'])) * 100);
    return `+ Match inside the beat window (${lo}–${hi}; Perfect Parries always count) to build Harmony (+${flat} damage and +${pct}% per stack, up to ${max}); at Peak Harmony (4+ stacks), every 2nd beat doubles your next weapon trigger. − Matching too early or too late deals ${lessPct}% less and resets Harmony.`;
  },
  third_card_crown: t => {
    const early = Math.round((t['monkey.earlyMult'] ?? 0.50) * 100) / 100;
    const third = Math.round((t['monkey.thirdMult'] ?? 3.00) * 100) / 100;
    return `+ Your 3rd selected card in a match is worth ${third}× damage, Holo shine, and Gold coins! − Your 1st and 2nd selected cards are worth ${early}× — pick your strongest card 3rd.`;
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
  three_shell_finale: { name: 'Shell Game', icon: 'lorc/drama-masks' },
  voltaic_storm: { name: 'Voltaic Storm', icon: 'lorc/power-lightning' },
  coiled_ambush: { name: 'Slow Stretch', icon: 'caro-asercion/sloth' },
  four_four_pocket: { name: 'The 4/4 Pocket', icon: 'delapouite/metronome' },
  third_card_crown: { name: 'Third-Card Crown', icon: 'lorc/crown' },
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

// ─── Late-Game Exclusive Passives (15 fighters × 3 = 45; 1 active at a time) ───

/** Legacy star milestone constants (Adventure unlock is now gated by the fighter's sealed Skill Tree capstone). */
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
    tagline: 'Start with 1 fewer Max Heart; each time you lose a heart, break a Shield, or heal at full hearts, future matches hit ×1.16 harder.',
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
    tagline: 'Matches after a match that destroys no extra cards deal 15% less; every 6 extra cards destroyed makes future matches ×1.2 stronger.',
    shortHudLabel: 'Detonator',
    synergyTags: ['destruction', 'board_power'],
    tuning: { step: 1.20, cap: 8.0, everyCards: 6, slotPower: 0, taxMult: 0.85 },
  }),
  sp({
    id: 'tabby_cataclysm_purr',
    fighter: 'Orange Tabby',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Apex Predator',
    icon: 'lorc/shining-heart',
    accent: '#D97706',
    tagline: 'Scrappy turns off above half hearts, but every Echo Match or Nine Lives save makes all future matches ×1.25 stronger.',
    shortHudLabel: 'Predator',
    synergyTags: ['echoes', 'streaks'],
    tuning: { step: 1.25, cap: 10.0, echoChancePct: 0, maxEchoChancePct: 40 },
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
    tagline: 'Your Combo timer is 1s shorter and dropping Combo halves this bonus, but every Hot Streak makes future matches ×1.2 stronger.',
    shortHudLabel: 'Overclock',
    synergyTags: ['streaks', 'time'],
    modifiers: { passiveTuning: { 'combo.windowMs': -1000 } },
    tuning: { step: 1.20, cap: 8.0, hotStreakStep: 0, hotStreakCap: 1.50 },
  }),
  sp({
    id: 'fox_wildfire_sly',
    fighter: 'Sly Fox',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Wildfire Trail',
    icon: 'lorc/flame-spin',
    accent: '#DC2626',
    tagline: 'Manual matches below Combo 2 deal 20% less; every 5 cards burned makes all future match and Burn damage ×1.2 stronger.',
    shortHudLabel: 'Wildfire',
    synergyTags: ['burn', 'streaks'],
    tuning: { step: 1.20, cap: 8.0, everyBurned: 5, burnFlat: 0, taxMult: 0.80 },
  }),
  sp({
    id: 'fox_phantom_heist',
    fighter: 'Sly Fox',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Slipstream Echo',
    icon: 'lorc/echo-ripples',
    accent: '#7C3AED',
    tagline: 'Max-Combo matches without a Mark drop Combo to 1; matching a Mark at max Combo fires an Echo Match and makes future matches ×1.22 stronger.',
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
    tagline: 'Matches with no Grudge and no Shield deal 15% less; spending Grudge or breaking a Shield makes all future matches ×1.2 stronger.',
    shortHudLabel: 'Karma',
    synergyTags: ['shields', 'parries'],
    tuning: { step: 1.20, cap: 8.0, slotPower: 0, taxMult: 0.85 },
  }),
  sp({
    id: 'panda_seismic_weight',
    fighter: 'Panda',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Tectonic Bamboo',
    icon: 'delapouite/bamboo',
    accent: '#15803D',
    tagline: 'No Wave-1 Shield from Thick Hide; healing (even at full hearts) or gaining a Max Heart makes future matches ×1.1 stronger (×1.2 at full hearts).',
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
    tagline: 'Matches with no Grudge deal 15% less; Grudge adds +30% match damage each, and every Grace used or Board Wipe makes future matches ×1.22 stronger.',
    shortHudLabel: 'Zen',
    synergyTags: ['graces', 'board_wipe'],
    tuning: { step: 1.22, cap: 10.0, grudgeMultPerStack: 0.30, allSlotPower: 0, taxMult: 0.85 },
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
    tagline: 'Quick non-Rainbow matches deal 20% less; every Rainbow match (all 3 colors) or Freeze makes all future matches ×1.15 stronger.',
    shortHudLabel: 'Epoch',
    synergyTags: ['prism', 'time'],
    tuning: { step: 1.15, cap: 6.0, freezeAddMs: 0, maxFreezeAddMs: 3000, taxMult: 0.80 },
  }),
  sp({
    id: 'penguin_aurora_refraction',
    fighter: 'Emperor Penguin',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Aurora Refraction',
    icon: 'delapouite/prism',
    accent: '#7C3AED',
    tagline: 'Matches without a Holo deal 15% less and Patience stops adding bonus damage; matching Holo cards boosts Holo shine (+10%) and future matches (×1.12).',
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
    tagline: 'Patience takes 1.5s longer and matches under 2.5s lose a boost; each Patient match makes future matches ×1.15 stronger (×1.25 during Freeze or Shading).',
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
    tagline: 'Matches on 12 or fewer cards deal 15% less; Zoomies adds 1 card, and every Zoomies or growth powers up all spots (+2) and future matches (×1.16).',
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
    tagline: 'Matches with no bonus cards deal 20% less and pause Zoomies; every 3 bonus cards you Fetch makes all future matches ×1.2 stronger.',
    shortHudLabel: 'Retriever',
    synergyTags: ['coins', 'holo'],
    tuning: { step: 1.20, cap: 8.0, everyFetched: 3, powerAdd: 0, goldAdd: 0, taxMult: 0.80 },
  }),
  sp({
    id: 'corgi_zoomies_overdrive',
    fighter: 'Corgi',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Hyper-Zoomies',
    icon: 'delapouite/jumping-dog',
    accent: '#D97706',
    tagline: 'Zoomies gives no Shield and takes 1 more match, but every Zoomies or Board Wipe makes all future matches ×1.25 stronger.',
    shortHudLabel: 'Zoomies+',
    synergyTags: ['board_wipe', 'echoes'],
    modifiers: { passiveTuning: { 'zoomies.every': 1, 'zoomies.shield': -1 } },
    tuning: { step: 1.25, cap: 10.0, zoomPowerAdd: 0, zoomPowerCap: 24 },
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
    tagline: 'Big Scoop needs 1 extra match and skipped Parries lose 2 boosts; Parries (2× if Perfect) or every 2nd Scoop boost matches ×1.16 and Echoes +15%.',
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
    tagline: 'Matches without a Linked card deal 15% less; every 2 broken Links or Echo Matches makes all future matches ×1.18 stronger.',
    shortHudLabel: 'Coral',
    synergyTags: ['links', 'echoes'],
    tuning: { step: 1.18, cap: 6.0, everyLinksOrEchoes: 2, linkMultStep: 0, linkMultCap: 2.0, taxMult: 0.85 },
  }),
  sp({
    id: 'axolotl_prophetic_tide',
    fighter: 'Axolotl',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Oracle Surge',
    icon: 'lorc/third-eye',
    accent: '#7C3AED',
    tagline: 'Unhinted matches while holding 2+ Hints deal 20% less; using a Hint, Grace, or evolution moves Big Scoop +2 and makes future matches ×1.1 stronger.',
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
    tagline: 'Matches without a Cairn deal 30% less damage, but every Cairn you shatter makes all future matches ×1.25 stronger.',
    shortHudLabel: 'Heirloom',
    synergyTags: ['sticky', 'marks'],
    modifiers: { passiveTuning: { 'cairn.unanchoredMult': -0.10 } },
    tuning: { step: 1.25, cap: 8.0, bountyPctStep: 0, bountyPctCap: 2.10 },
  }),
  sp({
    id: 'cairn_bedrock_foundation',
    fighter: 'Cairn Turtle',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Bedrock Sanctum',
    icon: 'delapouite/stone-wall',
    accent: '#475569',
    tagline: "Shattered Cairns don't explode; growing a Cairn adds +2 nearby Board-Slot Power and ×1.1 future matches, and shattering boosts its spot ×1.5.",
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
    tagline: 'Shattering 1 Cairn alone deals 15% less; crashing 2 Cairns together or wiping one raises your Cairn limit by 1 and makes future matches ×1.3 stronger.',
    shortHudLabel: 'Drift',
    synergyTags: ['board_wipe', 'destruction'],
    tuning: { step: 1.30, cap: 10.0, singleTaxMult: 0.85, maxExtraCairns: 2 },
  }),

  // 8. Ember Tiger
  sp({
    id: 'drake_white_hot_furnace',
    fighter: 'Ember Tiger',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Crucible Furnace',
    icon: 'lorc/fire-ring',
    accent: '#EA580C',
    tagline: 'Warm Embers give no bonus and matches without an Ember deal 35% less; matching a White-Hot Ember makes all future matches ×1.25 stronger.',
    shortHudLabel: 'Furnace',
    synergyTags: ['burn', 'time'],
    modifiers: { passiveTuning: { 'ember.coldBiteMult': -0.10 } },
    tuning: { step: 1.25, cap: 8.0, whiteHotPctStep: 0, whiteHotPctCap: 2.10 },
  }),
  sp({
    id: 'drake_ash_phoenix',
    fighter: 'Ember Tiger',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Ash Phoenix',
    icon: 'skoll/burning-skull',
    accent: '#B91C1C',
    tagline: 'Start each wave with 1 blocked Ash card; clearing an Ash card or trap lights 1 new Ember and makes all future matches ×1.1 stronger.',
    shortHudLabel: 'Phoenix',
    synergyTags: ['hazards', 'board_wipe'],
    tuning: { step: 1.10, cap: 6.0 },
  }),
  sp({
    id: 'drake_solar_flare',
    fighter: 'Ember Tiger',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Solar Conflagration',
    icon: 'lorc/sun',
    accent: '#D97706',
    tagline: 'Matches without an Ember or all-Orange cards light no new Ember; every all-Orange or 2-Ember match makes all future matches ×1.25 stronger.',
    shortHudLabel: 'Solar',
    synergyTags: ['color_orange', 'destruction'],
    tuning: { step: 1.25, cap: 10.0, burnBlastStep: 0, burnBlastCap: 2.50 },
  }),

  // 9. Plump Pig
  sp({
    id: 'frog_harmonic_crescendo',
    fighter: 'Plump Pig',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Harmonic Crescendo',
    icon: 'lorc/rainbow-star',
    accent: '#8B5CF6',
    tagline: 'Repeating the same difference count deals 35% less and loses a boost; reaching step 3 on your Ladder makes all future matches ×1.25 stronger.',
    shortHudLabel: 'Crescendo',
    synergyTags: ['prism', 'holo'],
    modifiers: { passiveTuning: { 'ladder.repeatMult': -0.10 } },
    tuning: { step: 1.25, cap: 8.0, extraApexEvoCap: 0 },
  }),
  sp({
    id: 'frog_four_trait_virtuoso',
    fighter: 'Plump Pig',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Quadra Virtuoso',
    icon: 'delapouite/palette',
    accent: '#0D9488',
    tagline: '3-feature matches deal 15% less; every 3rd match turns Shading on, and 4-feature all-unique matches boost future matches ×1.2 (×1.1 every 2nd Shaded).',
    shortHudLabel: 'Quadra',
    synergyTags: ['shading', 'prism'],
    tuning: { step: 1.10, rainbowStep: 1.20, everyShading: 2, cap: 6.0, shadingMs: 12000, everyManual: 3, taxMult: 0.85 },
  }),
  sp({
    id: 'frog_spectrum_cascade',
    fighter: 'Plump Pig',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Chromatic Echo',
    icon: 'delapouite/star-formation',
    accent: '#0284C7',
    tagline: "Same-number matches deal 25% less and can't climb; every 2nd 1-2-3 match or climb makes future matches ×1.15 stronger and adds +10% Echo at step 3+.",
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
    name: 'Laundered Riches',
    icon: 'delapouite/two-coins',
    accent: '#CA8A04',
    tagline: 'Honest matches cost 2 coins; each Contraband match steals 10 coins, makes future matches ×1.16 stronger, and adds +5% damage per 20 fight coins.',
    shortHudLabel: 'Riches',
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
    tagline: 'Big mistakes wipe your Shields and halve this bonus; each Contraband match makes future matches ×1.2 stronger and grants 1 Shield every 2nd one.',
    shortHudLabel: 'Forger',
    synergyTags: ['graces', 'shields'],
    tuning: { step: 1.20, cap: 8.0, contrabandMultStep: 0, contrabandMultCap: 1.50 },
  }),
  sp({
    id: 'raccoon_black_market_syndicate',
    fighter: 'Bandit Raccoon',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Black Market Boss',
    icon: 'lorc/domino-mask',
    accent: '#9333EA',
    tagline: "Honest matches deal 25% less and don't recharge Stamp; Marked cards recharge Stamp, and Marked Contraband or Chests boost future matches ×1.25.",
    shortHudLabel: 'Syndicate',
    synergyTags: ['marks', 'destruction'],
    tuning: { step: 1.25, cap: 10.0, honestTaxMult: 0.75, markBountyStep: 0, markBountyCap: 2.10 },
  }),

  // 11. Crafty Platypus
  sp({
    id: 'octopus_grand_prestige',
    fighter: 'Crafty Platypus',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Grand Prestige',
    icon: 'lorc/drama-masks',
    accent: '#7C3AED',
    tagline: 'Peeking loses 1 boost; matching 1 face-down card makes future matches ×1.15 stronger (×1.35 when matching 2 or more face-down cards at once).',
    shortHudLabel: 'Prestige',
    synergyTags: ['streaks', 'board_power'],
    tuning: { step: 1.15, boostStep: 1.35, cap: 3.5 },
  }),
  sp({
    id: 'octopus_ink_mirror',
    fighter: 'Crafty Platypus',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Shell Mirage',
    icon: 'lorc/mirror-mirror',
    accent: '#0891B2',
    tagline: 'Free Peek costs 2s; every face-down match adds +2 Board-Slot Power and makes future matches ×1.15 stronger (×1.4 if all 3 cards are face-down).',
    shortHudLabel: 'Mirage',
    synergyTags: ['board_power', 'time'],
    tuning: { step: 1.15, fullStep: 1.40, cap: 4.0, peekCostSec: 2, slotPower: 2 },
  }),
  sp({
    id: 'octopus_kraken_choreography',
    fighter: 'Crafty Platypus',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Triple Sweep',
    icon: 'delapouite/jester-hat',
    accent: '#BE185D',
    tagline: 'Refills flip 2 cards face-down instead of 1; every match with 2 or more face-down cards fires an Echo Match and makes future matches ×1.25 stronger.',
    shortHudLabel: 'Sweep',
    synergyTags: ['echoes', 'streaks'],
    modifiers: { passiveTuning: { 'mimic.refillShellCount': 1 } },
    tuning: { step: 1.25, cap: 3.5 },
  }),

  // 12. Chill Capybara
  sp({
    id: 'jellyfish_eye_of_supercell',
    fighter: 'Chill Capybara',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Supercell Overcharge',
    icon: 'lorc/power-lightning',
    accent: '#2563EB',
    tagline: 'Matches outside a Storm deal 65% less; every unhinted match during a Storm makes future matches ×1.14 stronger (×1.24 in a Tier 2 Storm).',
    shortHudLabel: 'Supercell',
    synergyTags: ['shape_bolt', 'shading'],
    modifiers: { passiveTuning: { 'storm.calmMult': -0.10 } },
    tuning: { step: 1.14, tier2Step: 1.24, cap: 8.0 },
  }),
  sp({
    id: 'jellyfish_voltaic_conduit',
    fighter: 'Chill Capybara',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Arc Capacitor',
    icon: 'lorc/tesla-coil',
    accent: '#0284C7',
    tagline: 'Non-Bolt matches outside a Storm deal 15% less; each All-Bolt match or Storm laser deals 1 new Bolt and makes all future matches ×1.15 stronger.',
    shortHudLabel: 'Capacitor',
    synergyTags: ['destruction', 'shape_bolt'],
    tuning: { step: 1.15, cap: 6.0, laserRallyAdd: 0, calmNonBoltTax: 0.85 },
  }),
  sp({
    id: 'jellyfish_tempest_conductor',
    fighter: 'Chill Capybara',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Monsoon Ascension',
    icon: 'lorc/lightning-helix',
    accent: '#4F46E5',
    tagline: 'Failing a Storm costs 2 hearts; surviving a Storm or triggering an evolution during one adds +2s to future Storms and ×1.28 future matches.',
    shortHudLabel: 'Monsoon',
    synergyTags: ['time', 'prism'],
    tuning: { step: 1.28, cap: 10.0, stormAddMs: 2000, stormAddCapMs: 8000, backlashHearts: 2 },
  }),

  // 13. Sleepy Sloth
  sp({
    id: 'viper_neurotoxin_fangs',
    fighter: 'Sleepy Sloth',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Deep Slumber',
    icon: 'lorc/moon',
    accent: '#15803D',
    tagline: 'Stopping a chain at match 2 halves your next Nap Charge speed, but every 3rd match in a chain makes all future matches ×1.25 stronger.',
    shortHudLabel: 'Slumber',
    synergyTags: ['streaks', 'time'],
    tuning: { step: 1.25, cap: 8.0, coilCeilingStep: 0, coilCeilingCap: 3.0 },
  }),
  sp({
    id: 'viper_serpent_parry',
    fighter: 'Sleepy Sloth',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Drowsy Counter',
    icon: 'lorc/shield-reflect',
    accent: '#0F766E',
    tagline: 'Nap Charge builds 30% slower on Parry stages; Parrying or a 3rd chain match maxes Nap Charge, grants 1 Shield, and boosts future matches ×1.2.',
    shortHudLabel: 'Counter',
    synergyTags: ['parries', 'shields'],
    tuning: { step: 1.20, cap: 8.0, coilSlowFactor: 0.70 },
  }),
  sp({
    id: 'viper_hydra_shedding',
    fighter: 'Sleepy Sloth',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Dream Echoes',
    icon: 'lorc/fluffy-cloud',
    accent: '#047857',
    tagline: 'Your 2nd chain match deals 15% less without an Echo; each Echo during a chain adds +1.5s chain time and makes future matches ×1.2 stronger.',
    shortHudLabel: 'Dream',
    synergyTags: ['echoes', 'board_power'],
    tuning: { step: 1.20, cap: 10.0, chainExtendMs: 1500, slotPower: 0, fang2TaxMult: 0.85 },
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
    tagline: 'Off-beat matches deal 35% less and lose 2 boosts; matching on-beat at Peak Harmony (4+) raises Max Harmony (up to 10) and boosts future matches ×1.16.',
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
    tagline: 'Harmony stops adding bonus damage; each doubled trigger or on-beat Echo adds +5% on-beat Echo chance and makes future matches ×1.15 stronger.',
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
    tagline: 'Your beat window is 25% narrower; each Perfect Parry, same-number on-beat match, or evolution shields your next off-beat and boosts matches ×1.2.',
    shortHudLabel: 'Fermata',
    synergyTags: ['parries', 'number_same'],
    tuning: { step: 1.20, cap: 10.0, pocketNarrowPct: 0.25 },
  }),

  // 15. Monkey
  sp({
    id: 'monkey_golden_finale',
    fighter: 'Monkey',
    slotIndex: 0,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[0],
    name: 'Golden Finale',
    icon: 'lorc/crown',
    accent: '#D97706',
    tagline: 'Your 1st and 2nd cards give no bonus power; every match with a Power, Holo, or Gold card picked 3rd makes all future matches ×1.2 stronger.',
    shortHudLabel: 'Finale',
    synergyTags: ['board_power', 'holo', 'coins'],
    tuning: { step: 1.20, cap: 4.0 },
  }),
  sp({
    id: 'monkey_bounty_king',
    fighter: 'Monkey',
    slotIndex: 1,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[1],
    name: 'Showstopper Mark',
    icon: 'lorc/archery-target',
    accent: '#DC2626',
    tagline: 'Skipping a special 3rd card loses 1 boost; picking a Marked, Sticky, or trap card 3rd adds +2 Board-Slot Power and makes future matches ×1.25 stronger.',
    shortHudLabel: 'Showstopper',
    synergyTags: ['marks', 'sticky', 'hazards'],
    tuning: { step: 1.25, cap: 4.0, slotPower: 2 },
  }),
  sp({
    id: 'monkey_trickster_hoard',
    fighter: 'Monkey',
    slotIndex: 2,
    unlockStars: SCALING_PASSIVE_UNLOCK_STARS[2],
    name: 'Triple Jackpot',
    icon: 'delapouite/rolling-dices',
    accent: '#CA8A04',
    tagline: 'Ordinary 3rd cards deal 20% less; whenever your 3rd card beats both earlier cards in value, gain 2 coins and make future matches ×1.15 stronger.',
    shortHudLabel: 'Jackpot',
    synergyTags: ['coins', 'board_power', 'echoes'],
    tuning: { step: 1.15, cap: 3.5, taxMult: 0.80, bonusCoins: 2 },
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

/** The 3 mutually-exclusive late-game Passives for a fighter. */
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

/** First late-game Passive ID for a fighter (helper for tests/benchmarks; NOT auto-equipped in runs). */
export const defaultScalingPassiveForFighter = (fighter: string): ScalingPassiveId =>
  scalingPassivesForFighter(fighter)[0].id;

/** True when `id` is one of `fighter`'s 3 mutually-exclusive late-game Passives. */
export const isScalingPassiveForFighter = (fighter: string, id: unknown): id is ScalingPassiveId => {
  if (!isScalingPassiveId(id)) return false;
  return SCALING_PASSIVES[id].fighter === normalizeFighterName(fighter);
};

/** Legacy helper retained for compatibility (Adventure unlock is governed by Skill Tree ownership). */
export const isScalingPassiveUnlocked = (
  starsEarned: number,
  id: ScalingPassiveId,
  allUnlocked = false
): boolean => allUnlocked || starsEarned >= SCALING_PASSIVES[id].unlockStars;
