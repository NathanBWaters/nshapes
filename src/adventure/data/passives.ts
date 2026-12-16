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
  last_stand: { 'lastStand.multiplier': 2 },
  patience: { 'patience.windowMs': 5000, 'patience.damage': 5 },
  deep_freeze: { 'deepFreeze.ms': 1500 },
  zoomies: { 'zoomies.every': 5, 'zoomies.powerCards': 2, 'zoomies.empower': 0, 'zoomies.shield': 1 },
  fetch: { 'fetch.count': 1 },
  big_scoop: { 'scoop.every': 6 },
  tidal_counter: { 'tidalCounter.windowPct': 35, 'tidalCounter.scoopAdvance': 2, 'tidalCounter.damage': 8 },
  living_monument: {
    'cairn.startDamage': 10,
    'cairn.stepDamage': 10,
    'cairn.shatterMisses': 3,
    'cairn.shatterMult': 2,
    'cairn.unanchoredMult': 0.80,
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
    'contraband.stampEvery': 3,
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
    'storm.calmMult': 0.75,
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
    `Keep matches within ${secs(t['combo.windowMs'])} to build Combo and deal more damage (+${t['combo.perStep']} per step, up to +${t['combo.max'] * t['combo.perStep']}; a little longer with 4 or 5 features). A mistake breaks it.`,
  hot_streak: t => {
    const dmg = t['hotStreak.damage'] ?? 0;
    const mult = Math.round((t['hotStreak.multiplier'] ?? 1.35) * 100) / 100;
    const extraPct = Math.round((mult - 1) * 100);
    const multPhrase = mult === 2 ? 'Double Damage' : `+${extraPct}% extra damage`;
    return dmg > 0
      ? `Every 3 Combo steps powers up your next manual match for +${dmg} damage and ${multPhrase}.`
      : `Every 3 Combo steps powers up your next manual match for ${multPhrase}.`;
  },
  last_stand: t => {
    const mult = Math.round((t['lastStand.multiplier'] ?? 2) * 100) / 100;
    const multLabel = mult === 2 ? 'Double Damage' : mult === 3 ? 'Triple Damage' : `${mult}× damage`;
    return `While at 1 heart, you deal ${multLabel}.`;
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
    `Every ${nth(t['scoop.every'])} manual match triggers an Echo Match (full match damage & all on-match effects).`,
  tidal_counter: t =>
    `+${t['tidalCounter.windowPct']}% wider Perfect Parry window (matching in the golden sweet spot of an enemy attack bar). Parries deal +${t['tidalCounter.damage']} damage and speed up Big Scoop by ${t['tidalCounter.scoopAdvance']}.`,
  living_monument: t => {
    const start = Math.round(t['cairn.startDamage']);
    const step = Math.round(t['cairn.stepDamage']);
    const misses = Math.max(1, Math.round(t['cairn.shatterMisses']));
    const mult = Math.round(t['cairn.shatterMult'] * 100) / 100;
    const lessPct = Math.round((1 - Math.min(1, t['cairn.unanchoredMult'])) * 100);
    const shatterPhrase = mult === 2 ? 'Double its damage' : mult === 3 ? 'Triple its damage' : `${mult}× its damage`;
    return `+ One board spot has a Turtle icon (starts at +${start} damage); every match on it adds +${step} damage to that spot. − Matches without it deal ${lessPct}% less, and ${misses} matches in a row without it shatter the spot for ${shatterPhrase} (permanently gone).`;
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
    const f4 = Math.round(t['ladder.rung4Flat']);
    const m4 = Math.round(t['ladder.rung4Mult'] * 100) / 100;
    const lessPct = Math.round((1 - Math.min(1, t['ladder.repeatMult'])) * 100);
    const ticks = Math.max(1, Math.round(t['ladder.apexEvoTicks']));
    return `+ Make matches with more differing features in a row (1, 2, 3, or 4) to climb for +${f2} (×${m2}), +${f3} (×${m3}), and +${f4} (×${m4}) plus +${ticks} evolution charge at step 3+. − Repeating the same number of differences twice in a row deals ${lessPct}% less and resets.`;
  },
  counterfeit_stamp: t => {
    const every = Math.max(1, Math.round(t['contraband.stampEvery']));
    const flat = Math.round(t['contraband.flat']);
    const mult = Math.round(t['contraband.mult'] * 100) / 100;
    const tax = Math.round(t['contraband.honestFlatTax']);
    const lessPct = Math.round((1 - Math.min(1, t['contraband.honestMult'])) * 100);
    const felony = Math.max(1, Math.round(t['contraband.felonyHearts']));
    const taxPart = tax < 0 ? `${tax} damage and ${lessPct}% less` : `${lessPct}% less`;
    return `+ Start with a Forgery Stamp (recharges every ${every} honest manual matches) so 1-feature near-misses count as full matches (+${flat} damage and ×${mult}). − Honest matches deal ${taxPart}, and any un-forged mistake costs ${felony} hearts.`;
  },
  three_shell_finale: t => {
    const flash = secs(t['mimic.shellFlashMs'] ?? 2500);
    const step = t['mimic.blindChainStep'] ?? 0.30;
    const firstMult = Math.round((1 + step) * 100) / 100;
    const stepPct = Math.round(step * 100);
    const count = Math.max(1, Math.round(t['mimic.refillShellCount'] ?? 1));
    const snap = Math.max(0, Math.round(t['mimic.veiledMistakeSec'] ?? 3));
    return `+ After every match, ${count} new card${s(count)} flashes face-up for ${flash} before flipping face-down. Matching a face-down card deals ×${firstMult} and adds +${stepPct}% per face-down match in a row. − Skipping face-down cards resets your chain, and missing on one flips it up and costs ${snap}s or 1 move (Free Peek anytime).`;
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
    return `+ Match all Bolts to start a ${dur} Storm that adds +1 board feature like Shading (×2 damage${extra1}); match all Bolts again to add a 2nd feature like Background Color (×4 damage${extra2}) and +${dur}. − Matches outside a Storm deal ${lessPct}% less, and failing to match without a hint in ${dur} costs 1 heart.`;
  },
  coiled_ambush: t => {
    const coil = Math.round(t['viper.coilMaxMult'] * 100) / 100;
    const charge = secs(t['viper.coilChargeMs']);
    const win = secs(t['viper.chainWindowMs']);
    const s2 = Math.round(t['viper.secondStrikeMult'] * 100) / 100;
    const s3 = Math.round(t['viper.thirdStrikeMult'] * 100) / 100;
    const s3Text = s3 === 2 ? 'deals Double Damage' : s3 === 3 ? 'deals Triple Damage' : `hits ×${s3}`;
    return `+ Pause up to ${charge} to boost your next match up to ×${coil}. After your 1st match, a 2nd match within ${win} hits ×${s2}, and a 3rd match within ${win} ${s3Text}. − Fail to make your 2nd match within ${win} and you lose 1 heart.`;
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
    const thirdLabel = third === 3 ? 'Triple Damage' : third === 2 ? 'Double Damage' : `${third}× damage`;
    const earlyLabel = early === 0.5 ? 'half' : `${early}×`;
    return `+ Your 3rd selected card in a match deals ${thirdLabel} (and boosts Holo shine and Gold coins too)! − Your 1st and 2nd selected cards count for ${earlyLabel} — pick your strongest card 3rd.`;
  },
};

const META: Record<PassiveId, Pick<PassiveDef, 'name' | 'icon'>> = {
  nine_lives: { name: 'Nine Lives', icon: 'lorc/cat' },
  scrappy: { name: 'Scrappy', icon: 'lorc/fist' },
  combo: { name: 'Combo', icon: 'lorc/lightning-branches' },
  hot_streak: { name: 'Hot Streak', icon: 'lorc/fireball' },
  last_stand: { name: 'Last Stand', icon: 'lorc/fist' },
  patience: { name: 'Patience', icon: 'lorc/hourglass' },
  deep_freeze: { name: 'Deep Freeze', icon: 'lorc/snowflake-1' },
  zoomies: { name: 'Zoomies', icon: 'delapouite/jumping-dog' },
  fetch: { name: 'Fetch', icon: 'delapouite/sitting-dog' },
  big_scoop: { name: 'Big Scoop', icon: 'caro-asercion/axolotl' },
  tidal_counter: { name: 'Tidal Counter', icon: 'lorc/big-wave' },
  living_monument: { name: 'Turtle Spot', icon: 'lorc/turtle' },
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
