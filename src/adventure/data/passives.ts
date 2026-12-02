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
