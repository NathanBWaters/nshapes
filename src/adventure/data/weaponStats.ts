/**
 * A weapon's numbers in Adventure, and the two separate ways to grow them.
 *
 *  - LEVEL (1-5) is found in the world. The first star or bounty reward that
 *    names a weapon unlocks it; every later one is +1 level. Continuous stats
 *    add `perLevel`; whole-unit stats (`WHOLE_STATS`) use clean integer Lv 1–5
 *    breakpoints (`byLevel`) with zero fractional gambling.
 *  - TUNING is bought at the Camp Workshop with coins, one track per number:
 *    continuous stats multiply by ×1.1, ×1.2, ×1.35, ×1.5; tunable whole-unit
 *    stats grant a guaranteed +1 whole unit per tier (+1 / +2 / +3 / +4 at
 *    Tiers 1–4) — zero +0 dead tiers and zero random fight-start rounding.
 */
import type { PlayerStats, Weapon, WeaponRarity } from '@/types';
import type { AdventureWeapon, WeaponBuild, WeaponBuilds, WeaponStatDef } from '../types';
import { getEffectiveWeaponStats } from '../engine/devOverrides';
import {
  ADVENTURE_TUNING,
  LIFE_LINK_PULSE_EVERY,
} from './weaponTuning';
import { type StatUnit } from './weapons/schema';

export type { WeaponBuild, WeaponBuilds, WeaponStatDef };

export const MAX_WEAPON_LEVEL = 5;
/** Workshop tuning multipliers by tier (tier 0 = untuned) */
export const TUNING_MULTIPLIERS = [1, 1.1, 1.2, 1.35, 1.5] as const;
export const MAX_TUNING_TIER = TUNING_MULTIPLIERS.length - 1;
/** Coins for tuning tier 1, 2, 3, 4 of one number */
export const TUNING_COSTS = [240, 600, 1280, 2400] as const;

export const BASE_BUILD: WeaponBuild = { level: 1, tuning: {} };

type Unit = StatUnit;

/** A weapon number at a build: base → levelled → tuned. */
export interface StatLine extends WeaponStatDef {
  key: string;
  levelled: number;
  tier: number;
  multiplier: number;
  value: number;
  tunable: boolean;
}

/** Whole-unit stats that always resolve to clean integers (zero fractional gambling). */
export const WHOLE_STATS = ['fieldSize', 'maxHealth', 'health', 'maxHints', 'hints', 'startingConnections'] as const;
const WHOLE_STAT_SET = new Set<string>(WHOLE_STATS);

/** Guaranteed integer bonus granted by Workshop tiers on tunable whole-unit stats (+1 per tier: +1/+2/+3/+4, zero +0 dead tiers). */
export const wholeStatTuningBonus = (tier: number): number =>
  Math.max(0, Math.min(MAX_TUNING_TIER, Math.floor(tier) || 0));

/** Player-facing tuning breakdown suffix for Camp Workshop (e.g. `"(3 +2)"` for whole stats, `"(20% ×1.2)"` for continuous). */
export const formatTuningBreakdown = (
  line: Pick<StatLine, 'unit' | 'levelled' | 'tier' | 'multiplier' | 'whole'>
): string =>
  line.whole
    ? `(${formatStat(line.unit, line.levelled)} +${wholeStatTuningBonus(line.tier)})`
    : `(${formatStat(line.unit, line.levelled)} ×${line.multiplier})`;

/** Player-facing label for the next Workshop tuning button (e.g. `"+1"` for whole stats, `"×1.2"` for continuous). */
export const formatNextTuningLabel = (line: Pick<StatLine, 'tier' | 'whole'>): string => {
  const curTier = Math.max(0, Math.min(MAX_TUNING_TIER, Math.floor(line.tier) || 0));
  const nextTier = Math.min(MAX_TUNING_TIER, curTier + 1);
  if (line.whole) {
    const delta = wholeStatTuningBonus(nextTier) - wholeStatTuningBonus(curTier);
    return `+${delta}`;
  }
  return `×${TUNING_MULTIPLIERS[nextTier]}`;
};

const STAT_META: Partial<Record<keyof PlayerStats | 'bridgeChance', { label: string; unit: Unit }>> = {
  explosionChance: { label: 'Blast chance', unit: '%' },
  explosionDamage: { label: 'Extra blast damage (+2 base)', unit: 'dmg' },
  laserChance: { label: 'Laser chance', unit: '%' },
  laserDamage: { label: 'Extra laser damage (+4 base)', unit: 'dmg' },
  fireSpreadChance: { label: 'Fire chance', unit: '%' },
  burnDamage: { label: 'Extra burn damage (+2 base)', unit: 'dmg' },
  ricochetChance: { label: 'Ricochet chance', unit: '%' },
  ricochetChainChance: { label: 'Bounce-on chance', unit: '%' },
  ricochetDamage: { label: 'Extra ricochet damage (+2 base)', unit: 'dmg' },
  echoChance: { label: 'Echo chance', unit: '%' },
  chainReactionChance: { label: 'Double-echo chance', unit: '%' },
  healingChance: { label: 'Heal chance', unit: '%' },
  hintGainChance: { label: 'Hint chance', unit: '%' },
  coinGainChance: { label: 'Coin chance', unit: '%' },
  timeGainChance: { label: 'Time chance', unit: '%' },
  startingTime: { label: 'Extra seconds', unit: 's' },
  boardGrowthChance: { label: 'Growth chance', unit: '%' },
  fieldSize: { label: 'Extra board cards', unit: 'count' },
  maxHealth: { label: 'Extra hearts', unit: 'count' },
  timeGainAmount: { label: 'Seconds per time gain', unit: 's' },
  maxHints: { label: 'Extra hint slots', unit: 'count' },
  connectionChance: { label: 'Link chance', unit: '%' },
  startingConnections: { label: 'Starting links', unit: 'count' },
  echoTimeBonusPerLink: { label: 'Seconds per linked card', unit: 's' },
  bonusConnectionChance: { label: 'Bonus link chance', unit: '%' },
  linkedFireMultiplier: { label: 'Linked fire', unit: '×' },
  bridgeChance: { label: 'Trigger chance', unit: '%' },
};

/** `health` rides along with `maxHealth`, `hints` with `maxHints`; `luck` and timing knobs are not weapon numbers. */
const HIDDEN_STATS = new Set(['health', 'hints', 'luck']);

/** The numbers of a weapon and how each one levels. */
export const weaponStatDefs = (w: Weapon): Record<string, WeaponStatDef> => {
  const rule = (w as AdventureWeapon).stats;
  if (rule) return rule;
  const defs: Record<string, WeaponStatDef> = {};
  const per = (w.perLevel ?? {}) as Record<string, number | undefined>;
  const tuning = ADVENTURE_TUNING[w.id];
  const untunable = new Set(tuning?.untunable ?? []);
  for (const [key, v] of Object.entries(w.effects)) {
    if (typeof v !== 'number' || HIDDEN_STATS.has(key)) continue;
    const meta = STAT_META[key as keyof PlayerStats] ?? { label: key, unit: '%' as const };
    const byLevel = tuning?.byLevel?.[key];
    const whole = WHOLE_STAT_SET.has(key);
    defs[key] = {
      ...meta,
      base: byLevel ? byLevel[0] : v,
      perLevel: per[key] ?? 0,
      ...(byLevel ? { byLevel } : {}),
      ...(whole ? { whole: true } : {}),
      ...(untunable.has(key) ? { tunable: false } : {}),
    };
  }
  if (w.bridgeEffect) {
    const byLevel = tuning?.byLevel?.bridgeChance;
    defs.bridgeChance = {
      ...STAT_META.bridgeChance!,
      base: byLevel ? byLevel[0] : w.bridgeEffect.chance,
      perLevel: per.bridgeChance ?? 0,
      ...(byLevel ? { byLevel } : {}),
      ...(untunable.has('bridgeChance') ? { tunable: false } : {}),
    };
  }
  return { ...defs, ...tuning?.extra };
};

const clampLevel = (level: number) => Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(level) || 1));
const clampTier = (tier: number | undefined) => Math.max(0, Math.min(MAX_TUNING_TIER, Math.floor(tier ?? 0) || 0));
const tidy = (n: number) => Math.round(n * 100) / 100;

/** Every number of a weapon at a build, in authoring order. */
export const weaponStatLines = (w: Weapon, build: WeaponBuild = BASE_BUILD): StatLine[] => {
  const level = clampLevel(build.level);
  const lines = Object.entries(weaponStatDefs(w)).map(([key, def]) => {
    const tunable = def.tunable !== false;
    const tier = tunable ? clampTier(build.tuning[key]) : 0;
    const isWhole = def.whole === true || WHOLE_STAT_SET.has(key);
    const levelled = def.byLevel ? def.byLevel[level - 1] : tidy(def.base + def.perLevel * (level - 1));
    const multiplier = TUNING_MULTIPLIERS[tier];
    const value = isWhole ? Math.round(levelled) + wholeStatTuningBonus(tier) : tidy(levelled * multiplier);
    return { ...def, key, whole: isWhole, tunable, levelled, tier, multiplier, value };
  });
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    const rawValues = Object.fromEntries(lines.map(l => [l.key, l.value]));
    const effective = getEffectiveWeaponStats(w.id, rawValues);
    if (effective !== rawValues) {
      return lines.map(l => (l.key in effective && effective[l.key] !== l.value ? { ...l, value: tidy(effective[l.key]) } : l));
    }
  }
  return lines;
};

/** Numbers by key at a build. */
export const weaponValues = (w: Weapon, build: WeaponBuild = BASE_BUILD): Record<string, number> =>
  Object.fromEntries(weaponStatLines(w, build).map(l => [l.key, l.value]));

// ─── Wording ────────────────────────────────────────────────────────────────

const num = (n: number) => String(tidy(Math.round(n * 10) / 10));
const num2 = (n: number) => String(tidy(n));
const fmtSec = (n: number) => (Number.isInteger(tidy(n) * 4) ? num2(n) : num(n));
const pct = (n: number) => `${num(n)}%`;
/** Indefinite article + percentage ("a 20%", "an 80%", "an 85%", "an 18%"). */
const anPct = (n: number) => {
  const s = pct(n);
  return /^(?:8\d?|11|18)(?:\.|%)/.test(s) ? `an ${s}` : `a ${s}`;
};
/** Clean integer count (never fractional ranges like "2-3") */
export const count = (n: number) => String(Math.round(tidy(n)));
const plural = (n: number, word: string) => `${word}${Math.round(tidy(n)) === 1 ? '' : 's'}`;

/** A stat line's value as shown in the Workshop ("36%", "+1.5", "2") */
export const formatStat = (unit: Unit, n: number): string =>
  unit === '%' ? pct(n) : unit === 's' ? `${fmtSec(n)}s` : unit === 'dmg' ? `+${num(n)}` : unit === '×' ? `×${num2(n)}` : num(n);

type Text = { description: string; shortDescription: string };
type V = Record<string, number>;

/**
 * Descriptions of the plain (stat) weapons from their current numbers.
 * Collateral base damage per destroyed card (engine/fight.ts: 2 blast/burn/ricochet,
 * 4 laser) is shown as a total with the weapon's bonus.
 */
const STAT_TEXT: Record<string, (v: V) => Text> = {
  'blast-powder': v => ({
    description: `All-Circle matches have ${anPct(v.explosionChance)} chance to explode every card touching them for ${num(2 + v.explosionDamage)} damage each. Stays on your belt forever — never used up!`,
    shortDescription: `All-Circle matches: ${pct(v.explosionChance)} to blast every touching card (${num(2 + v.explosionDamage)} damage, never used up)`,
  }),
  'field-stone': v => ({
    description: `Start every fight with +${count(v.fieldSize)} extra ${plural(v.fieldSize, 'card')} on the board.`,
    shortDescription: `+${count(v.fieldSize)} extra starting ${plural(v.fieldSize, 'card')}`,
  }),
  'growth-seed': v => ({
    description: `${pct(v.boardGrowthChance)} chance per match to add a card to the board and give every card currently on the board +4 temporary Card Power.`,
    shortDescription: `${pct(v.boardGrowthChance)} chance to grow board & +4 Card Power to current cards`,
  }),
  'flint-spark': v => ({
    description: `All-Orange matches have ${anPct(v.fireSpreadChance)} chance to ignite every card touching them for ${num(2 + v.burnDamage)} burn damage each (boosted by match multipliers) and add +${count(v.scorch)} permanent Board-Slot Power to matched spots.`,
    shortDescription: `All-Orange matches: ${pct(v.fireSpreadChance)} to ignite every touching card (${num(2 + v.burnDamage)} damage) & +${count(v.scorch)} Board-Slot Power`,
  }),
  'life-vessel': v => ({
    description: `Start every fight with +${count(v.maxHealth)} extra max ${plural(v.maxHealth, 'heart')}, with ${anPct(v.healingChance)} chance per match to heal 1 heart.`,
    shortDescription: `+${count(v.maxHealth)} max ${plural(v.maxHealth, 'heart')}, ${pct(v.healingChance)} heal chance per match`,
  }),
  'mending-charm': v => ({
    description: `${pct(v.healingChance)} chance per match to heal 1 heart. At full hearts, grants an Overshield that blocks your next heart loss.`,
    shortDescription: `${pct(v.healingChance)} heal; at full hearts, grants an Overshield`,
  }),
  'crystal-orb': v => ({
    description: `Start every fight with +${count(v.maxHints)} filled hint ${plural(v.maxHints, 'slot')}. Spending a hint freezes the clock and enemy for ${fmtSec(v.freeze)}s.`,
    shortDescription: `+${count(v.maxHints)} ${plural(v.maxHints, 'hint')}; spending a hint freezes ${fmtSec(v.freeze)}s`,
  }),
  'seeker-lens': v => ({
    description: `${pct(v.hintGainChance)} chance per match to gain a hint. Every unspent hint you hold adds +${num(v.perHint)} base damage to every match.`,
    shortDescription: `${pct(v.hintGainChance)} hint; +${num(v.perHint)} damage per unspent hint`,
  }),
  'fortunes-favor': v => ({
    description: `${pct(v.coinGainChance)} chance per match for +1 coin, and +${pct(v.coinBonus)} more coins from all sources. Every 3rd match turns 1 card Gold.`,
    shortDescription: `${pct(v.coinGainChance)} coin, +${pct(v.coinBonus)} all coins & Gold card every 3rd match`,
  }),
  'chrono-shard': v => ({
    description: `Adds +${fmtSec(v.startingTime)}s to timed fights and slows the clock by ${pct(v.slow)}. On untimed fights, that slow turns into +${pct(v.slow)} base match damage.`,
    shortDescription: `+${fmtSec(v.startingTime)}s clock & ${pct(v.slow)} slower (+${pct(v.slow)} damage if untimed)`,
  }),
  'time-drop': v => ({
    description: `${pct(v.timeGainChance)} chance per match to add +${fmtSec(v.timeGainAmount)}s to the clock (extra time past the cap or on untimed fights becomes bonus match damage).`,
    shortDescription: `${pct(v.timeGainChance)} chance for +${fmtSec(v.timeGainAmount)}s (overflow/untimed: bonus damage)`,
  }),
  'prismatic-ray': v => ({
    description: `${pct(v.laserChance)} chance per match to fire a laser across a full row or column. Each card hit deals ${num(4 + v.laserDamage)} damage.`,
    shortDescription: `${pct(v.laserChance)} laser, ${num(4 + v.laserDamage)} damage per card`,
  }),
  'chaos-shard': v => ({
    description: `${pct(v.ricochetChance)} chance per match to ricochet into a random card, with a ${pct(v.ricochetChainChance)} chance to keep bouncing. Each hit deals ${num(2 + v.ricochetDamage)} damage.`,
    shortDescription: `${pct(v.ricochetChance)} ricochet, ${num(2 + v.ricochetDamage)} damage per hit`,
  }),
  'echo-stone': v => ({
    description: `${pct(v.echoChance)} chance per match to auto-match a bonus Echo Match for +${num(v.strike)} damage. Echo Matches trigger all your other on-match effects too.`,
    shortDescription: `${pct(v.echoChance)} Echo Match for +${num(v.strike)} damage (full on-match triggers)`,
  }),
  'chain-reaction': v => ({
    description: `${pct(v.echoChance)} chance per match to trigger an Echo Match, and ${pct(v.chainReactionChance)} of Echo Matches chain into a second Echo Match. Every Echo Match hits the enemy for +${num(v.strike)} damage.`,
    shortDescription: `${pct(v.echoChance)} Echo Match (${pct(v.chainReactionChance)} double), +${num(v.strike)} each`,
  }),
  connector: v => ({
    description: `${pct(v.connectionChance)} chance per match to link two spots, unbroken links stay across waves, and all Link damage deals +${pct(v.linkBoost)} more.`,
    shortDescription: `${pct(v.connectionChance)} link on match, kept across waves, +${pct(v.linkBoost)} Link damage`,
  }),
  'web-weaver': v => ({
    description: `Start every wave with ${count(v.startingConnections)} pre-wired ${plural(v.startingConnections, 'link')} and spin 1 more every 3rd match. Every snapped link hits the foe for +${num(v.strike)} damage.`,
    shortDescription: `${count(v.startingConnections)} wave ${plural(v.startingConnections, 'link')} (+1 every 3rd match); +${num(v.strike)} damage per snap`,
  }),
  'echo-chamber': v => ({
    description: `Start every wave with ${count(v.startingConnections)} ${plural(v.startingConnections, 'link')} and weave 1 more every 3rd match. Every snapped link adds +${fmtSec(v.echoTimeBonusPerLink)}s to the clock (or bonus match damage on untimed fights).`,
    shortDescription: `${count(v.startingConnections)} wave ${plural(v.startingConnections, 'link')} (+1 every 3rd); +${fmtSec(v.echoTimeBonusPerLink)}s per snapped link`,
  }),
  'neural-network': v => ({
    description: `${pct(v.connectionChance)} chance per match to link two spots, with a ${pct(v.bonusConnectionChance)} chance to branch that link into a 3rd card. Every broken link deals +${num(v.strike)} damage.`,
    shortDescription: `${pct(v.connectionChance)} link (${pct(v.bonusConnectionChance)} branch to 3rd card), +${num(v.strike)} damage per break`,
  }),
  'temporal-rift': v => ({
    description: `${pct(v.timeGainChance)} chance per match to add +${fmtSec(v.timeGainAmount)}s to the clock (or bonus damage on untimed fights). Every time gain has a ${pct(v.bridgeChance)} chance to trigger an Echo Match.`,
    shortDescription: `${pct(v.timeGainChance)} for +${fmtSec(v.timeGainAmount)}s; time gains ${pct(v.bridgeChance)} Echo Match`,
  }),
  'soul-harvest': v => ({
    description: `${pct(v.ricochetChance)} chance per match to ricochet a random card for ${num(2 + v.ricochetDamage)} damage. Each extra card you destroy has a ${pct(v.bridgeChance)} chance to heal 1 heart, and every heal hits the foe for +${num(v.strike)} damage.`,
    shortDescription: `${pct(v.ricochetChance)} ricochet; extra clears ${pct(v.bridgeChance)} heal; heals deal +${num(v.strike)}`,
  }),
  'cascade-core': v => ({
    description: `${pct(v.echoChance)} chance per match to trigger an Echo Match. Every Echo Match has a ${pct(v.bridgeChance)} chance to ignite a card for ${num(2 + v.burnDamage)} burn damage.`,
    shortDescription: `${pct(v.echoChance)} Echo Match; Echo Matches have ${pct(v.bridgeChance)} fire chance`,
  }),
  'fortunes-blessing': v => ({
    description: `Turns 1 card Gold each wave and every 4th match, and matching any Gold, Power, or Holo card pays +${count(v.extraCoins)} extra coins. Whenever you earn coins, there is a ${pct(v.bridgeChance)} chance to gain a hint.`,
    shortDescription: `Gold card each wave & 4th match (+${count(v.extraCoins)} bonus coins); coins ${pct(v.bridgeChance)} hint`,
  }),
  'life-link': v => ({
    description: `Start every fight with +${count(v.maxHealth)} extra max ${plural(v.maxHealth, 'heart')} and a free Overshield every wave. Every ${LIFE_LINK_PULSE_EVERY}th manual match (when at full hearts) blasts 2 cards (+${num(v.strike)} damage) and Links 1 pair, and losing a heart has a ${pct(v.bridgeChance)} chance to blast 4 cards back.`,
    shortDescription: `+${count(v.maxHealth)} max ${plural(v.maxHealth, 'heart')} & wave Overshield; full-heart blast +${num(v.strike)} & 1 Link, or ${pct(v.bridgeChance)} blast if hurt`,
  }),
};

/** Level → relic trim (WeaponAvatar art). Not a rarity: just how polished it looks. */
const TRIM: readonly WeaponRarity[] = ['common', 'common', 'rare', 'epic', 'legendary', 'legendary'];
export const trimForLevel = (level: number): WeaponRarity => TRIM[clampLevel(level)];

/**
 * A weapon at a build: its numbers, wording and trim. Rule weapons rebuild
 * their rules from the numbers (`build`); plain weapons get their `effects`
 * and bridge chance replaced. Never mutates the weapon tables. `grown` are
 * numbers gained during a fight, added after level and tuning.
 */
export const buildWeapon = (w: Weapon, build: WeaponBuild = BASE_BUILD, grown?: Readonly<Record<string, number>>): Weapon => {
  const baseV = weaponValues(w, build);
  const v = { ...baseV };
  // What the weapon has gained during this fight is added on top of its level and tuning (data/weaponGrowth.ts)
  if (grown) for (const [k, add] of Object.entries(grown)) if (k in v) v[k] = tidy(v[k] + add);
  const level = clampLevel(build.level);
  const a = w as AdventureWeapon;
  if (a.stats && a.build) {
    const built = a.build(v);
    return { ...w, ...built, rarity: trimForLevel(level), rules: built.rules ?? a.rules, modifiers: built.modifiers ?? a.modifiers } as Weapon;
  }
  const effects: Record<string, number> = { ...(w.effects as Record<string, number>) };
  for (const [k, value] of Object.entries(v)) if (k in effects) effects[k] = value;
  if ('maxHealth' in effects && 'health' in w.effects) effects.health = effects.maxHealth;
  // Starting filled hints match clean integer levelled+tuned maxHints (using baseV so mid-fight growth doesn't double-grant)
  if ('maxHints' in effects && 'hints' in w.effects) effects.hints = Math.round(baseV.maxHints);
  const text = STAT_TEXT[w.id]?.(v);
  return {
    ...w,
    ...(text ?? {}),
    ...ADVENTURE_TUNING[w.id]?.rider?.(v),
    rarity: trimForLevel(level),
    effects: effects as Weapon['effects'],
    ...(w.bridgeEffect && v.bridgeChance !== undefined ? { bridgeEffect: { ...w.bridgeEffect, chance: Math.min(95, v.bridgeChance) } } : {}),
  };
};

/** Whether this weapon has text for every number (checked by tests). */
export const hasWeaponText = (id: string): boolean => id in STAT_TEXT;
