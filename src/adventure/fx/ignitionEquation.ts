/**
 * Pure Balatro-style damage breakdown & primed next-hit equation helpers for `MultiplierIgnition`.
 *
 * Delegates live rule-condition and scaling-counter evaluation directly to the canonical
 * combat rule engine (`conditionsHold`, `scaleCount` from `@/adventure/rules/engine`) so
 * primed HUD previews can never drift from actual combat resolution.
 */
import { formatBigNumber } from '@/utils/bigNumber';
import { COLORS } from '@/utils/colors';
import { isValidCombination } from '@/utils/gameUtils';
import { getArmoryWeapon } from '../data/armory';
import { evalEvoFormula } from '../data/evoScaling';
import { getWeaponEvolution } from '../data/evolutions';
import { comboWindowFor, DEFAULT_COMBO_WINDOW_MS, PASSIVE_TUNING } from '../data/passives';
import { BASE_RULES, SURGE_RULES } from '../data/rules';
import { WEAPON_GROWTH, growthModifiers } from '../data/weaponGrowth';
import { ownerOfEvent } from '../data/weaponGuide';
import { activeSimplifiedTraits, dimensionLabel, dimensionMultiplierFor, dimensionStepMultiplier, effectiveDimensions, matchDimensionTier, traitCountLabel } from '../engine/dimensions';
import { CLOCK_SLOW_CAP_PCT, isCardEmber, type Draft } from '../engine/fight';
import { isHintedSet } from '../engine/growth';
import { beatPocketForValues, patientWindowMsForMods } from '../engine/passives';
import { effectiveWeaponIdAt, liveRules, liveSources } from '../engine/sources';
import { conditionsHold, scaleCount } from '../rules/engine';
import type { Condition, Scale, Trigger } from '../rules/types';
import type { FightLogEntry, FightLogLine, FightLogMathItem, RunEventType, RunState, SetFollowUpItem, SetIgnition } from '../types';
import { INK } from '../ui/theme';

export type HeatTier = 0 | 1 | 2 | 3;
export interface IgnitionStep { key: string; label: string; value: string; color: string; bg: string; kind: 'base' | 'mult' | 'extra' }
export interface IgnitionPlan { steps: IgnitionStep[]; total: number; heatTier: HeatTier; show: boolean }
export interface TallyStep {
  key: string; label: string; rawLabel?: string; value: string; kind: 'base' | 'mult' | 'bonus';
  baseAfter: number; multAfter: number; bonusAfter: number; note?: string; sourceRef?: string; explain?: string;
}
export interface BalatroBreakdown { steps: TallyStep[]; finalBase: number; finalMult: number; finalBonus: number; finalTotal: number; heatTier: HeatTier; receiptLine: string }
export interface PrimedEquationItem { label: string; rawLabel?: string; value: string; kind: 'base' | 'mult'; note?: string; sourceRef?: string; explain?: string }
export interface PrimedEquation { base: number; mult: number; total: number; items: PrimedEquationItem[]; summaryLine: string }

export const fmtIgnition = (n: number): string => {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1000) return formatBigNumber(n, { compactFrom: 1000 });
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? rounded.toLocaleString() : rounded.toFixed(1);
};
const signedFmt = (n: number): string => (n >= 0 ? `+${fmtIgnition(n)}` : `−${fmtIgnition(Math.abs(n))}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const clampMult = (m: number): number => Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, m));
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export const heatTierFor = (total: number): HeatTier => (total >= 200 ? 3 : total >= 60 ? 2 : total >= 20 ? 1 : 0);

const SHORT_LABEL_RULES: readonly [readonly string[], string][] = [
  [['perfect parry', 'perfect counter'], 'Perfect Counter'], [['counter parry', 'counter'], 'Counter'],
  [['holo'], 'Holo'], [['synergy'], 'Synergy'], [['active evolution', 'evolved'], 'Evolved'],
  [['hot streak'], 'Hot Streak'], [['next-set', 'next-match'], 'Charged'], [['surge'], 'Surge'],
  [['purity'], 'Purity'], [['traps'], 'Traps'],
];

const shortLabel = (label: string): string => {
  if (/^\d+(?:D|\s+Traits?)\b/i.test(label)) return label;
  const lower = label.toLowerCase();
  if (lower === 'rainbow strike') return 'Rainbow';
  return SHORT_LABEL_RULES.find(([needles]) => needles.some(n => lower.includes(n)))?.[1] ?? label;
};

const PLAN_STYLE_RULES: readonly [readonly string[], string, string, string?][] = [
  [['surge'], 'SURGE', '#DB2777'], [['holo'], 'HOLO', '#7C3AED'], [['rainbow'], 'RAINBOW', '#D97706'],
  [['perfect parry', 'perfect counter'], 'PERFECT COUNTER', COLORS.actionYellow, INK], [['parry', 'counter'], 'COUNTER', '#0F766E'],
  [['evolution', 'evolved'], 'EVOLVED', '#C2410C'],
  [['hot streak'], 'STREAK', '#EA580C'], [['shell game'], 'SHELL GAME', '#7C3AED'],
];

const legacyPreSurgeOf = (m: SetIgnition['math']): number => {
  const surge = m.surgeMultiplier && m.surgeMultiplier > 1 ? m.surgeMultiplier : 1;
  return !(m.multItems ?? []).some(it => it.label.toLowerCase().includes('surge')) && surge > 1 ? surge : 1;
};

export const buildIgnitionPlan = (ignition: SetIgnition): IgnitionPlan => {
  const m = ignition.math;
  const preSurgeBase = m.cards + Object.values(m.collateral).reduce((s, n) => s + (n ?? 0), 0);
  const legacyPreSurge = legacyPreSurgeOf(m);
  const steps: IgnitionStep[] = [{
    key: 'base', label: m.flatBonus > 0 ? 'BASE' : 'MATCH',
    value: fmtIgnition(legacyPreSurge > 1 ? preSurgeBase : Math.max(0, r1(preSurgeBase + m.flatBonus))),
    color: INK, bg: COLORS.canvasWhite, kind: 'base',
  }];
  if (legacyPreSurge > 1) {
    steps.push({ key: 'surge', label: 'SURGE', value: `×${fmtIgnition(legacyPreSurge)}`, color: '#FFFFFF', bg: '#DB2777', kind: 'mult' });
    if (m.flatBonus !== 0) steps.push({ key: 'flat', label: 'GEAR', value: signedFmt(m.flatBonus), color: m.flatBonus < 0 ? '#B45309' : INK, bg: '#FEF3C7', kind: 'extra' });
  }
  let sawHolo = false, sawEvo = false;
  (m.multItems ?? []).forEach((item, i) => {
    if (Math.abs(item.amount - 1) < 0.005) return;
    const lower = item.label.toLowerCase();
    let short = lower.length > 12 ? item.label.slice(0, 10).toUpperCase() : item.label.toUpperCase();
    let bg = '#EA580C', color = '#FFFFFF';
    if (item.sourceRef === 'bonus:dimension' || /^\d+(?:d|\s+traits?)\b/i.test(lower)) {
      short = item.label.toUpperCase(); bg = lower.includes('surge') ? '#DB2777' : '#4F46E5';
    } else {
      const rule = PLAN_STYLE_RULES.find(([needles]) => needles.some(n => lower.includes(n)));
      if (rule) { short = rule[1]; bg = rule[2]; if (rule[3]) color = rule[3]; if (short === 'HOLO') sawHolo = true; if (short === 'EVOLVED') sawEvo = true; }
    }
    steps.push({ key: `m-${i}`, label: short, value: `×${fmtIgnition(item.amount)}`, color, bg, kind: 'mult' });
  });
  if (!sawHolo && m.holoMultiplier && m.holoMultiplier > 1.01) steps.push({ key: 'holo', label: 'HOLO', value: `×${fmtIgnition(m.holoMultiplier)}`, color: '#FFFFFF', bg: '#7C3AED', kind: 'mult' });
  if (!sawEvo && m.activeEvoMultiplier && m.activeEvoMultiplier > 1.01) steps.push({ key: 'evo', label: 'EVOLVED', value: `×${fmtIgnition(m.activeEvoMultiplier)}`, color: '#FFFFFF', bg: '#C2410C', kind: 'mult' });
  if (m.extra > 0) steps.push({ key: 'extra', label: 'BONUS', value: `+${fmtIgnition(m.extra)}`, color: '#FFFFFF', bg: '#0D9488', kind: 'extra' });
  const total = Math.round(ignition.turnDamage ?? m.hit);
  return { steps: steps.slice(0, 6), total, heatTier: heatTierFor(total), show: steps.length >= 2 || total >= 10 };
};

const COLLATERAL_META: readonly [keyof SetIgnition['math']['collateral'], string, string][] = [
  ['explosion', 'Blast', 'fx:blast'], ['laser', 'Laser', 'fx:laser'], ['ricochet', 'Ricochet', 'fx:ricochet'],
  ['fire', 'Burn', 'fx:burn'], ['connected', 'Link', 'fx:link'],
];

export const buildBalatroBreakdown = (ignition: SetIgnition): BalatroBreakdown => {
  const m = ignition.math;
  const legacyPreSurge = legacyPreSurgeOf(m);
  const steps: TallyStep[] = [];
  let base = m.cards * legacyPreSurge, mult = 1, bonus = 0;

  const pushStep = (key: string, label: string, value: string, kind: TallyStep['kind'], opts: Pick<TallyStep, 'rawLabel' | 'note' | 'sourceRef' | 'explain'> & { baseAfter?: number } = {}) => {
    steps.push({
      key, label, value, kind, baseAfter: opts.baseAfter ?? base, multAfter: mult, bonusAfter: bonus,
      ...(opts.rawLabel !== undefined ? { rawLabel: opts.rawLabel } : {}),
      ...(opts.note !== undefined ? { note: opts.note } : {}),
      ...(opts.sourceRef ? { sourceRef: opts.sourceRef } : {}),
      ...(opts.explain !== undefined ? { explain: opts.explain } : {}),
    });
  };

  const cardCount = m.cardCount ?? 3;
  const baseCards = m.baseCards ?? Math.min(m.cards, cardCount * BASE_RULES.cardBasePoints);
  const cardBonus = m.cardBonus ?? Math.max(0, m.cards - baseCards);
  const cardLabel = legacyPreSurge > 1 ? `Cards ${fmtIgnition(m.cards)} ×${fmtIgnition(legacyPreSurge)} Surge` : cardBonus > 0 ? `Cards ${fmtIgnition(baseCards)} (+${fmtIgnition(cardBonus)})` : `${cardCount} Cards`;
  const explainParts = [`You matched ${cardCount} cards (${fmtIgnition(cardCount > 0 ? baseCards / cardCount : BASE_RULES.cardBasePoints)} base damage each = ${fmtIgnition(baseCards)}).`];
  if (cardBonus > 0) explainParts.push(`Card bonuses added +${fmtIgnition(cardBonus)}${m.cardBonusNote ? ` (${m.cardBonusNote})` : ''} for ${fmtIgnition(m.cards)} total from cards.`);
  if (legacyPreSurge > 1) explainParts.push(`Shading Surge multiplied your matched cards by ×${fmtIgnition(legacyPreSurge)} (= ${fmtIgnition(base)}).`);
  pushStep('cards', cardLabel, fmtIgnition(base), 'base', {
    rawLabel: cardBonus > 0 ? 'Power & Holo Cards' : 'Matched Cards',
    note: m.matchType ? (m.cardBonusNote ? `${m.matchType} · ${m.cardBonusNote}` : m.matchType) : (m.cardBonusNote ?? `${cardCount} matched cards`),
    sourceRef: cardBonus > 0 ? 'set:card_bonus' : 'set:cards',
    explain: m.matchType ? `${m.matchType}! ${explainParts.join(' ')}` : explainParts.join(' '),
  });

  for (const [key, label, sourceRef] of COLLATERAL_META) {
    const raw = m.collateral[key] ?? 0;
    if (raw <= 0) continue;
    const add = raw * legacyPreSurge;
    base += add;
    pushStep(`col-${key}`, label, `+${fmtIgnition(add)}`, 'base', { rawLabel: label, note: 'collateral cards', sourceRef, explain: `Extra board cards destroyed by ${label} folded +${fmtIgnition(add)} base damage into this match before multipliers.` });
  }

  if (m.flatItems?.length) {
    m.flatItems.forEach((item, i) => {
      if (item.amount === 0) return;
      base += item.amount;
      const val = signedFmt(item.amount);
      pushStep(`flat-${i}`, shortLabel(item.label), val, 'base', { rawLabel: item.label, baseAfter: Math.max(0, r1(base)), note: item.note, sourceRef: item.sourceRef, explain: `${item.label} ${item.amount < 0 ? 'reduced' : 'added'} base damage by ${val} before multipliers${item.note ? ` (${item.note})` : ''}.` });
    });
    base = Math.max(0, base);
  } else if (m.flatBonus !== 0) {
    base = Math.max(0, base + m.flatBonus);
    const val = signedFmt(m.flatBonus);
    pushStep('flat-0', 'Gear', val, 'base', {
      rawLabel: 'Match Bonuses', note: 'per-match bonuses', sourceRef: 'bonus:flat',
      explain: m.flatBonus < 0 ? `Per-match adjustments from your weapons, skills, passives, and upgrades changed base damage by ${val} before multipliers.` : `Flat per-match bonuses from your weapons, skills, passives, and upgrades added ${val} base damage before multipliers.`,
    });
  }

  let sawHoloMult = false, sawEvoMult = false;
  (m.multItems ?? []).forEach((item, i) => {
    if (Math.abs(item.amount - 1) < 0.005) return;
    const lower = item.label.toLowerCase();
    if (lower.includes('holo')) sawHoloMult = true;
    if (lower.includes('evolution') || lower.includes('evolved')) sawEvoMult = true;
    mult = clampMult(mult * item.amount);
    pushStep(`mult-${i}`, shortLabel(item.label), `×${fmtIgnition(item.amount)}`, 'mult', { rawLabel: item.label, note: item.note, sourceRef: item.sourceRef, explain: `${item.label} multiplied this match by ×${fmtIgnition(item.amount)}${item.note ? ` (${item.note})` : ''}.` });
  });
  if (!sawHoloMult && m.holoMultiplier && m.holoMultiplier > 1.01) {
    mult = clampMult(mult * m.holoMultiplier);
    pushStep('mult-holo', 'Holo', `×${fmtIgnition(m.holoMultiplier)}`, 'mult', { rawLabel: 'Holo Shine', note: 'Holo card multiplier (+0.2× each)', sourceRef: 'bonus:holo', explain: `Holo cards in this match multiplied your base damage by ×${fmtIgnition(m.holoMultiplier)}.` });
  }
  if (!sawEvoMult && m.activeEvoMultiplier && m.activeEvoMultiplier > 1.01) {
    mult = clampMult(mult * m.activeEvoMultiplier);
    pushStep('mult-evo', 'Evolved', `×${fmtIgnition(m.activeEvoMultiplier)}`, 'mult', { rawLabel: 'Active Evolution', note: 'Active Evolution additive multiplier', sourceRef: 'bonus:mult', explain: `Active Weapon Evolutions multiplied this match by ×${fmtIgnition(m.activeEvoMultiplier)}.` });
  }
  mult = clampMult(mult);

  if (m.extraItems?.length) {
    m.extraItems.forEach((item, i) => {
      if (item.amount === 0) return;
      const amt = r1(item.amount);
      bonus += amt;
      pushStep(`extra-${i}`, shortLabel(item.label), `+${fmtIgnition(amt)}`, 'bonus', { rawLabel: item.label, note: item.note, sourceRef: item.sourceRef, explain: `${item.label} added +${fmtIgnition(amt)} bonus damage after match multipliers${item.note ? ` (${item.note})` : ''}.` });
    });
  } else if (m.extra > 0) {
    const amt = r1(m.extra);
    bonus += amt;
    pushStep('extra-0', 'Purity & traps', `+${fmtIgnition(amt)}`, 'bonus', { rawLabel: 'Purity Chain', note: 'post-multiplier bonus', sourceRef: 'bonus:purity', explain: `Purity chain and trap-clearing effects added +${fmtIgnition(amt)} damage after match multipliers.` });
  }

  (ignition.followUps ?? []).forEach((f, i) => {
    if (f.amount <= 0) return;
    bonus += f.amount;
    pushStep(`fu-${i}`, shortLabel(f.label), `+${fmtIgnition(f.amount)}`, 'bonus', { rawLabel: f.label, note: 'triggered follow-up', sourceRef: f.sourceRef, explain: `${f.label} fired right after this match for +${fmtIgnition(f.amount)} follow-up damage.` });
  });

  const finalTotal = Math.round(ignition.turnDamage ?? m.hit);
  return {
    steps, finalBase: r1(base), finalMult: Math.round(mult * 1000) / 1000, finalBonus: r1(bonus), finalTotal,
    heatTier: heatTierFor(finalTotal),
    receiptLine: steps.map(s => (s.key === 'cards' ? s.label : `${s.value} ${s.label}`)).join(' · '),
  };
};

/** Log line types representing follow-up damage folded into a Set turn's Balatro receipt. */
export const FOLLOW_UP_DAMAGE_LINE_TYPES: ReadonlySet<RunEventType> = new Set([
  'hit',
  'rainbow',
  'surge_hit',
  'blast',
  'laser',
  'ricochet',
  'pinata_break',
  'board_wipe',
  'links_snapped',
  'cairn_shatter',
]);

const FOLLOW_UP_DEFAULTS: Partial<Record<RunEventType, [string, string]>> = {
  pinata_break: ['Piñata', 'fx:triggered'], blast: ['Explosion', 'fx:blast'], laser: ['Laser', 'fx:laser'],
  ricochet: ['Ricochet', 'fx:ricochet'], board_wipe: ['Board Wipe', 'fx:board_wipe'], links_snapped: ['Linked Cards', 'fx:link'],
  cairn_shatter: ['Turtle Spot', 'passive:living_monument'],
};

const isPrimarySetHitLine = (line: FightLogLine): boolean =>
  !line.text && (line.type === 'hit' || line.type === 'rainbow' || line.type === 'surge_hit');

export const ignitionFromLogEntry = (entry: FightLogEntry, held: readonly string[] = [], foeName = ''): SetIgnition | null => {
  if (entry.kind !== 'set' || !entry.set) return null;
  const m = entry.set;
  let math = m;

  if (!m.flatItems?.length && m.flatBonus !== 0) {
    const recovered: FightLogMathItem[] = [];
    let accounted = 0;
    const pushRec = (item: FightLogMathItem) => { accounted += item.amount; recovered.push(item); };
    if (m.synergyBonus && m.synergyBonus > 0) pushRec({ label: 'Synergy Graph hooks', amount: m.synergyBonus, note: 'cross-weapon Synergy scaling', sourceRef: 'bonus:synergy' });
    for (const l of entry.lines) {
      if (l.type === 'rule' && l.amount !== undefined && !l.text?.includes('×') && Number.isFinite(l.amount) && l.amount !== 0) {
        const owner = !l.sourceRef ? ownerOfEvent(l.type, l.text, held) : null;
        const sourceRef = l.sourceRef ?? (owner ? `weapon:${owner}` : undefined);
        pushRec({ label: (l.text ?? 'Rule bonus').replace(/!$/, ''), amount: l.amount, ...(sourceRef ? { sourceRef } : {}) });
      } else if (l.type === 'grudge_release' && l.amount) pushRec({ label: 'Grudge', amount: l.amount, note: 'stored mistakes released', sourceRef: 'passive:grudge' });
      else if (l.type === 'patience' && l.amount) pushRec({ label: 'Patience', amount: l.amount, note: 'slow careful match bonus', sourceRef: 'passive:patience' });
    }
    const rem = r1(m.flatBonus - accounted);
    if (Math.abs(rem) >= 0.1) recovered.push({ label: recovered.length > 0 ? 'Other per-match bonuses' : 'Per-match bonuses', amount: rem, note: 'standing gear & skill bonuses', sourceRef: 'bonus:flat' });
    if (recovered.length > 0) math = { ...m, flatItems: recovered };
  }

  const followUps: SetFollowUpItem[] = [];
  let skippedPrimary = false;
  for (const line of entry.lines) {
    if (!skippedPrimary && isPrimarySetHitLine(line)) { skippedPrimary = true; continue; }
    const amt = line.amount ?? 0;
    if (!FOLLOW_UP_DAMAGE_LINE_TYPES.has(line.type) || amt <= 0) continue;
    const owner = line.sourceRef?.startsWith('weapon:') ? line.sourceRef.slice(7) : ownerOfEvent(line.type, line.text, held) ?? undefined;
    const ownerName = owner ? getArmoryWeapon(owner)?.name : undefined;
    const [defLabel, defRef] = FOLLOW_UP_DEFAULTS[line.type] ?? ['Bonus hit', 'fx:triggered'];
    const trimmedText = line.text?.trim();
    const meaningfulText = trimmedText && !/^\d+(?:\.\d+)?$/.test(trimmedText) ? trimmedText : undefined;
    followUps.push({ label: line.source ?? meaningfulText ?? ownerName ?? defLabel, amount: r1(amt), sourceRef: line.sourceRef ?? (owner ? `weapon:${owner}` : defRef) });
  }

  return { id: Math.max(1, Math.round(entry.t)), math, ...(followUps.length > 0 ? { followUps } : {}), turnDamage: entry.damage, lethal: entry.foeHp <= 0, isBossOrElite: false, foeName };
};

const ordinal = (n: number): string => (n % 100 >= 11 && n % 100 <= 13 ? `${n}th` : `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`);

const ownerWeaponIdForPrimedKey = (run: RunState, key: string): string | undefined => {
  const base = key.split('#')[0];
  if (base.startsWith('evo:')) return getWeaponEvolution(base.slice(4))?.weaponId;
  const rightSlot = /^w(\d+):([^:]+):right$/.exec(base);
  if (rightSlot) return rightSlot[2];
  const slot = /^w(\d+):([^:]+)/.exec(base);
  return slot ? (effectiveWeaponIdAt(run.weapons, Number(slot[1])) || slot[2]) : base.startsWith('weapon:') ? base.slice(7) : undefined;
};

const EMPTY_STRING_SET = new Set<string>();
const ZERO_RNG = { next: () => 1, int: () => 0, pick: <T,>(arr: readonly T[]) => arr[0] };

/**
 * Construct a read-only `Draft` facade over `RunState` so primed previews reuse the
 * exact canonical `conditionsHold` & `scaleCount` implementations from `rules/engine.ts`
 * without mutating `run` or acquiring reducer scratch buffers.
 */
const createPreviewDraft = (run: RunState): Draft => {
  const fallbackMetrics = {
    boardWipes: 0, cardsBurned: 0, echoes: 0, blasts: run.explosionsTriggered ?? 0, lasers: 0, ricochets: 0, overheals: 0,
  };
  return {
    ...run,
    weaponEvolutions: run.weaponEvolutions ?? [],
    replacing: run.replacing ?? [],
    connections: run.connections ?? [],
    synergy: run.synergy ?? ({} as RunState['synergy']),
    fightMetrics: (run.fightMetrics ?? fallbackMetrics) as RunState['fightMetrics'],
    realElapsedMs: run.realElapsedMs ?? run.elapsedMs ?? 0,
    lastMatchRealMs: run.lastMatchRealMs ?? run.lastMatchAtMs ?? 0,
    parriesLanded: run.parriesLanded ?? 0,
    trapsDefused: run.trapsDefused ?? 0,
    coins: run.coins ?? 0,
    _setCtx: null,
    _mods: null,
    _rules: null,
    _rulesBundle: null,
    _turnWeaponsTriggered: EMPTY_STRING_SET,
    _lastEndedStormTier: 0,
    _rng: ZERO_RNG,
  } as unknown as Draft;
};

/** Evaluate whether all deterministic rule conditions currently hold for the next match. */
export const evalPrimedConditions = (draft: Draft, when: Condition[] | undefined, ownerWeaponId?: string): boolean => {
  if (!when?.length) return true;
  // Never advertise probabilistic `chance` procs as guaranteed primed damage
  if (when.some(c => c.kind === 'chance')) return false;
  return conditionsHold(draft, when, ownerWeaponId);
};

/** Canonical scale count for primed equation previews (delegated directly to `rules/engine.ts`). */
export const evalPrimedScaleCount = (draft: Draft, per: Scale, ownerWeaponId?: string): number =>
  scaleCount(draft, per, ownerWeaponId);

const primedTriggerNote = (run: RunState, key: string, t: Trigger, ownerWeaponId?: string, rallyEveryN?: number): string | null => {
  if (t.on === 'firstSetOfWave') return run.setsThisWave === 0 ? 'Wave opener primed' : null;
  if (t.on === 'everyNthSet') {
    const n = ownerWeaponId === 'rally-horn' && rallyEveryN !== undefined ? rallyEveryN : t.n;
    const nextManual = run.manualMatches + 1;
    return n > 0 && nextManual % n === 0 ? `Match #${nextManual} (every ${ordinal(n)} match) primed` : null;
  }
  if (t.on === 'setsWithin') return (run.ruleState[key]?.times ?? []).filter(x => run.elapsedMs - x <= t.withinMs).length >= t.count - 1 ? `${t.count} fast matches primed` : null;
  return t.on === 'set' || t.on === 'manualSet' ? 'Triggers on next match' : null;
};

const primedRuleLabel = (run: RunState, key: string, callout?: string): string => {
  const base = key.split('#')[0];
  if (base.startsWith('evo:')) return getWeaponEvolution(base.slice(4))?.name ?? callout?.replace(/!$/, '') ?? 'Evolution';
  const slot = /^w(\d+):(.*)$/.exec(base);
  return slot ? (run.weapons[Number(slot[1])]?.name ?? slot[2]) : (callout?.replace(/!$/, '') ?? 'Bonus');
};

const primedRuleSourceRef = (run: RunState, key: string): string | undefined => {
  const base = key.split('#')[0];
  if (base.startsWith('evo:')) return base;
  const slot = /^w(\d+):(.*)$/.exec(base);
  return slot ? `weapon:${run.weapons[Number(slot[1])]?.id ?? slot[2]}` : undefined;
};

const countInvalidTraits = (cards: readonly RunState['board'][number][], attrs: RunState['attributes']): number => {
  if (cards.length !== 3) return attrs.length;
  let bad = 0;
  for (const attr of attrs) {
    const vals = new Set(cards.map(c => (attr === 'background' ? (c.background ?? 'white') : c[attr])));
    if (vals.size === 2) bad += 1;
  }
  return bad;
};

const countDiffTraits = (cards: readonly RunState['board'][number][], attrs: RunState['attributes']): number => {
  if (cards.length !== 3) return 0;
  let diff = 0;
  for (const attr of attrs) {
    const vals = new Set(cards.map(c => (attr === 'background' ? (c.background ?? 'white') : c[attr])));
    if (vals.size === 3) diff += 1;
  }
  return diff;
};

export const computePrimedEquation = (run: RunState): PrimedEquation => {
  const draft = createPreviewDraft(run);
  const surge = run.surge?.active ? SURGE_RULES.multiplier : 1;
  const selectedCards = run.board.filter(c => c.selected);
  const selectedHolo = selectedCards.filter(c => c.holo).length;
  const baseItems: PrimedEquationItem[] = [];
  const multItems: PrimedEquationItem[] = [];
  let base = 3 * BASE_RULES.cardBasePoints;
  let mult = 1;

  const addBase = (amt: number, label: string, note: string, explain: string, sourceRef?: string, opts?: { signed?: boolean; rawLabel?: string }) => {
    base += amt;
    baseItems.push({ label, value: opts?.signed ? signedFmt(amt) : `+${fmtIgnition(amt)}`, kind: 'base', note, explain, ...(opts?.rawLabel ? { rawLabel: opts.rawLabel } : {}), ...(sourceRef ? { sourceRef } : {}) });
  };
  const addMult = (factor: number, label: string, note: string, explain: string, sourceRef?: string, rawLabel?: string) => {
    mult *= factor;
    multItems.push({ label, value: `×${fmtIgnition(factor)}`, kind: 'mult', note, explain, ...(rawLabel ? { rawLabel } : {}), ...(sourceRef ? { sourceRef } : {}) });
  };

  baseItems.push({
    label: '3 cards', rawLabel: 'Matched Cards', value: fmtIgnition(base), kind: 'base',
    note: `Base ${BASE_RULES.cardBasePoints} damage per card`, sourceRef: 'set:cards',
    explain: `Every valid 3-card match starts at ${BASE_RULES.cardBasePoints} base damage per card (= ${fmtIgnition(base)}) before card bonuses and multipliers.`,
  });

  if (selectedHolo > 0) {
    const hf = selectedHolo * BASE_RULES.holoCardBonus;
    addBase(hf, selectedHolo === 1 ? 'Holo card' : `${selectedHolo} Holo cards`, `+${BASE_RULES.holoCardBonus} base per selected Holo card`, `Your currently selected Holo card${selectedHolo === 1 ? '' : 's'} add +${fmtIgnition(hf)} base damage before multipliers.`, 'bonus:holo', { rawLabel: 'Holo Shine' });
  }
  if (run.bonusDamagePerMatch !== 0) addBase(run.bonusDamagePerMatch, 'Heavy Hitter', 'Workshop upgrade', `Heavy Hitter adds +${fmtIgnition(run.bonusDamagePerMatch)} flat base damage to every match.`, 'upgrade:heavy_hitter');
  if ((run.fightBaseDamageBonus ?? 0) !== 0) addBase(run.fightBaseDamageBonus, 'Forged Base', 'Permanent fight base damage', `Permanent fight-long scaling adds +${fmtIgnition(run.fightBaseDamageBonus)} base damage to every match for the rest of this battle.`, 'bonus:battle_scaling', { rawLabel: 'Battle Scaling' });
  for (const [srcRef, entry] of Object.entries(run.fightScaling?.baseDamageBySource ?? {})) {
    if (Number.isFinite(entry.amount) && entry.amount !== 0) addBase(entry.amount, entry.label, 'Fight-long base scaling', `${entry.label} permanently adjusts every match by ${signedFmt(entry.amount)} base damage this fight.`, srcRef, { signed: true });
  }

  const sourceInput = {
    weapons: run.weapons,
    weaponEvolutions: run.weaponEvolutions ?? [],
    growth: growthModifiers(run.growth ?? {}),
    boardLength: run.board.length,
    weaponBuilds: run.weaponBuilds,
    blankEvolutionRules: run.blankEvolutionRules,
  };
  const sources = liveSources(sourceInput);
  const sumTuning = (k: string) => sources.reduce((s, x) => s + (x.source.modifiers?.passiveTuning?.[k] ?? 0), 0);
  const tunedPassive = (id: keyof typeof PASSIVE_TUNING, k: string) => ((PASSIVE_TUNING[id] as Record<string, number>)[k] ?? 0) + sumTuning(k);
  const patienceWinMs = patientWindowMsForMods({ 'patience.windowMs': sumTuning('patience.windowMs'), 'patience.msPerTrait': sumTuning('patience.msPerTrait') }, run.attributes?.length ?? 3);

  // Dimension, Holo, Surge multipliers lead the mult list
  const hintedPreview =
    Boolean(run.hintUsedThisSet) ||
    isHintedSet(draft, false) ||
    selectedCards.some(c => Boolean(c.isHint) || (run.manualHintCardIds?.includes(c.id) ?? false));
  const effDim = effectiveDimensions(run);
  const scoreDim = matchDimensionTier(run, hintedPreview);
  const dimMult = dimensionMultiplierFor(scoreDim);
  if (dimMult > 1) {
    const baseLbl = dimensionLabel(run);
    const dimLbl = hintedPreview && scoreDim < effDim ? `${baseLbl} (Hinted)` : baseLbl;
    const simpCount = activeSimplifiedTraits(run).length;
    const stormAdded = (run.passive?.stormTier ?? 0) > 0 ? (run.passive?.stormAddedAttrs ?? []) : [];
    const surgeAttr = run.surge?.active ? (run.surge.surgeTrait ?? run.dimension?.surgeTrait ?? null) : null;
    const dimNote = hintedPreview && scoreDim < effDim
      ? `Hinted match steps down 1 trait tier (${traitCountLabel(effDim)} → ${traitCountLabel(scoreDim)})`
      : run.surge?.active
        ? `Trait Surge +1 trait (×${dimensionStepMultiplier(
            surgeAttr ? effectiveDimensions({ attributes: run.attributes.filter(a => a !== surgeAttr), simplified: run.simplified }) : Math.max(1, effDim - 1),
            effDim
          )})`
        : stormAdded.length > 0
          ? `Voltaic Storm +${plural(stormAdded.length, 'trait')} (×${dimensionStepMultiplier(
              effectiveDimensions({ attributes: run.attributes.filter(a => !stormAdded.includes(a)), simplified: run.simplified }),
              effDim
            )})`
          : simpCount > 0
            ? `Clarity Lens simplified −${plural(simpCount, 'trait')} (keeps full ×${dimMult.toLocaleString()})`
            : `${effDim} active board ${effDim === 1 ? 'trait' : 'traits'} (×2 · ×2.5 · ×5 · ×6 scaling)`;
    const dimExplain = hintedPreview && scoreDim < effDim
      ? `Hinted matches score 1 trait tier lower (${traitCountLabel(effDim)} → ${traitCountLabel(scoreDim)} = ×${dimMult.toLocaleString()}). Unassisted matches earn the full ×${dimensionMultiplierFor(effDim).toLocaleString()} reward.`
      : `Each added board trait escalates all damage (×2 · ×2.5 · ×5 · ×6): ${traitCountLabel(effDim)} = ×${dimMult.toLocaleString()}.`;
    addMult(dimMult, dimLbl, dimNote, dimExplain, 'bonus:dimension', dimLbl);
  }
  let bargainBase = 0, baseSnowStep = 0, baseGlassDmg = 0, clockSlowPct = 0, holoMultBonus = run.fightScaling?.holoMultBonus ?? 0;
  let rallyEveryN: number | undefined, earlyPenUntil = 0, earlyPenMult = 1;
  for (const { source } of sources) {
    const m = source.modifiers;
    if (!m) continue;
    bargainBase += m.missingHeartDamage ?? 0;
    baseSnowStep += m.snowballStep ?? 0;
    baseGlassDmg += m.glassDamage ?? 0;
    clockSlowPct += m.clockSlowPct ?? 0;
    holoMultBonus += m.holoMultBonus ?? 0;
    if (m.rallyEveryN !== undefined) rallyEveryN = rallyEveryN !== undefined ? Math.min(rallyEveryN, m.rallyEveryN) : m.rallyEveryN;
    if (m.earlySetMultPenalty) { earlyPenUntil = Math.max(earlyPenUntil, m.earlySetMultPenalty.untilSet); earlyPenMult *= m.earlySetMultPenalty.mult; }
  }
  const perHoloMult = (BASE_RULES.holoCardMult ?? 0.2) + holoMultBonus;
  if (selectedHolo > 0) {
    let holoMultExtra = 0;
    if (run.passives.includes('third_card_crown') && selectedCards.length === 3) {
      const earlyW = Math.max(0, Math.min(1.5, tunedPassive('third_card_crown', 'monkey.earlyMult') || 0.50));
      const thirdW = Math.max(1, tunedPassive('third_card_crown', 'monkey.thirdMult') || 3.00);
      const earlyHolos = (selectedCards[0].holo ? 1 : 0) + (selectedCards[1].holo ? 1 : 0);
      const thirdHolo = selectedCards[2].holo ? 1 : 0;
      holoMultExtra = earlyHolos * perHoloMult * (earlyW - 1) + thirdHolo * perHoloMult * (thirdW - 1);
    }
    const holoMult = Math.max(1, Math.round((1 + selectedHolo * perHoloMult + holoMultExtra) * 100) / 100);
    if (Math.abs(holoMult - 1) >= 0.005) {
      addMult(holoMult, 'Holo', `+${Math.round(perHoloMult * 100) / 100}× per Holo card in match`, `Matching ${selectedHolo} selected Holo card${selectedHolo === 1 ? '' : 's'} multiplies your match by ×${fmtIgnition(holoMult)}.`, 'bonus:holo', 'Holo Shine');
    }
  }
  if (surge > 1) addMult(surge, 'Shading Surge', '4-trait Shading Surge multiplier', `Shading Surge is active and multiplies your entire match base damage by ×${fmtIgnition(surge)}.`, 'bonus:surge');

  // Single pass over liveSources collecting both base & mult modifiers via canonical engine evaluators
  for (const { key, source } of sources) {
    const m = source.modifiers;
    if (!m) continue;
    const lbl = primedRuleLabel(run, key), ref = primedRuleSourceRef(run, key), ownerWeaponId = ownerWeaponIdForPrimedKey(run, key);
    if (key !== 'growth') {
      if (m.setDamage) addBase(m.setDamage, lbl, ref?.startsWith('evo:') ? 'Active Evolution' : 'Standing weapon bonus', `${lbl} ${m.setDamage < 0 ? 'reduces' : 'adds'} standing base damage ${m.setDamage < 0 ? 'by ' : ''}${signedFmt(m.setDamage)} on every match before multipliers.`, ref, { signed: true });
      const hh = (m.hintHeldDamage ?? 0) * run.stats.hints;
      if (hh > 0) addBase(hh, lbl, `${plural(run.stats.hints, 'hint')} held`, `${lbl} adds +${fmtIgnition(hh)} base damage from holding ${plural(run.stats.hints, 'hint')}.`, ref);
      for (const cd of m.conditionalDamage ?? []) {
        if (cd.amount !== 0 && evalPrimedConditions(draft, cd.when, ownerWeaponId)) addBase(cd.amount, lbl, 'Conditional match bonus', `${lbl} currently meets its condition and adjusts base damage by ${signedFmt(cd.amount)} on your next match.`, ref, { signed: true });
      }
      for (const sds of m.setDamagePerScale ?? []) {
        if (!sds.amount || !evalPrimedConditions(draft, sds.when, ownerWeaponId)) continue;
        const cnt = evalPrimedScaleCount(draft, sds.scale, ownerWeaponId);
        const amt = cnt > 0 ? r1(sds.cap !== undefined ? Math.min(sds.cap, cnt * sds.amount) : cnt * sds.amount) : 0;
        if (amt !== 0) addBase(amt, lbl, `${cnt}× scaling`, `${lbl} scales to ${signedFmt(amt)} base damage on your next match.`, ref, { signed: true });
      }
      for (const ed of m.evoDamage ?? []) {
        if (!evalPrimedConditions(draft, ed.when, ownerWeaponId)) continue;
        const amt = evalEvoFormula(ed.formula, run.evoCounter ?? 0, 'damage', ed.cap);
        if (amt !== 0) addBase(amt, ed.label ?? lbl, `EVO Counter (${run.evoCounter ?? 0})`, `${ed.label ?? lbl} scales off your EVO Counter (${run.evoCounter ?? 0}) for ${signedFmt(amt)} base damage.`, ref, { signed: true });
      }
    }
    for (const cm of m.conditionalMultiplier ?? []) {
      if (cm.multiplier !== 1 && evalPrimedConditions(draft, cm.when, ownerWeaponId)) addMult(cm.multiplier, lbl, 'Conditional match multiplier', `${lbl} currently meets its condition and multiplies your next match by ×${fmtIgnition(cm.multiplier)}.`, ref);
    }
    if (key !== 'growth' && m.compoundingMult && Math.abs(m.compoundingMult - 1) >= 0.005) {
      const val = Math.max(0.1, m.compoundingMult);
      addMult(val, lbl, 'Compounding multiplier', `${lbl} multiplies your next match by ×${fmtIgnition(val)}.`, ref);
    }
    for (const sms of m.setMultPerScale ?? []) {
      if (!evalPrimedConditions(draft, sms.when, ownerWeaponId)) continue;
      const count = evalPrimedScaleCount(draft, sms.scale, ownerWeaponId);
      if (count <= 0) continue;
      let factor = sms.mode === 'compounding' ? Math.pow(Math.max(0.01, sms.perUnit), count) : 1 + count * sms.perUnit;
      if (sms.cap !== undefined) factor = Math.min(sms.cap, factor);
      factor = Math.max(0.1, Math.min(BASE_RULES.maxFightMultBucket, Math.round(factor * 1000) / 1000));
      if (Math.abs(factor - 1) >= 0.005) addMult(factor, lbl, `${count}× scaling`, `${lbl} scales to ×${fmtIgnition(factor)} on your next match.`, ref);
    }
    for (const em of m.evoMultiplier ?? []) {
      if (!evalPrimedConditions(draft, em.when, ownerWeaponId)) continue;
      const factor = evalEvoFormula(em.formula, run.evoCounter ?? 0, 'mult', em.cap);
      if (Math.abs(factor - 1) >= 0.005) addMult(factor, em.label ?? lbl, `EVO Counter (${run.evoCounter ?? 0})`, `${em.label ?? lbl} scales off your EVO Counter (${run.evoCounter ?? 0}) to multiply your next match by ×${fmtIgnition(factor)}.`, ref);
    }
  }

  // Single pass over growth tracks for both base & compounding mult
  for (const [gKey, track] of Object.entries(run.growth ?? {})) {
    if (!track.stacks) continue;
    const [wId, index] = gKey.split('#');
    const mods = WEAPON_GROWTH[wId]?.[Number(index)]?.mods;
    if (!mods) continue;
    const wName = run.weapons.find(w => w.id === wId)?.name ?? getArmoryWeapon(wId)?.name ?? wId;
    const sd = (mods.setDamage ?? 0) * track.stacks;
    if (sd !== 0) addBase(sd, wName, plural(track.stacks, 'scaling stack'), `${wName} has stacked ${signedFmt(sd)} in-fight growth base damage (${plural(track.stacks, 'stack')}).`, `weapon:${wId}`, { signed: true });
    const hh = (mods.hintHeldDamage ?? 0) * track.stacks * run.stats.hints;
    if (hh > 0) addBase(hh, wName, `${plural(run.stats.hints, 'hint')} held`, `${wName} adds +${fmtIgnition(hh)} base damage from held hints.`, `weapon:${wId}`);
    if (mods.compoundingMult && Math.abs(mods.compoundingMult - 1) >= 0.005) {
      const factor = Math.max(0.1, Math.min(BASE_RULES.maxFightMultBucket, Math.pow(mods.compoundingMult, track.stacks)));
      addMult(factor, wName, plural(track.stacks, 'scaling stack'), `${wName} has stacked ×${fmtIgnition(factor)} compounding match damage (${plural(track.stacks, 'stack')}).`, `weapon:${wId}`);
    }
  }

  // Fighter passives & standing gear (base)
  if (run.passives.includes('scrappy') && run.hearts !== null && run.maxHearts !== null) {
    const missing = Math.max(0, run.maxHearts - run.hearts);
    const dmg = tunedPassive('scrappy', 'scrappy.base') + missing * tunedPassive('scrappy', 'scrappy.perHeart');
    if (dmg > 0) addBase(dmg, 'Scrappy', missing > 0 ? `${missing} missing ♥` : 'baseline bonus', `Scrappy is primed to add +${fmtIgnition(dmg)} base damage on your next match${missing > 0 ? ` (${missing} missing ♥)` : ''}.`, 'passive:scrappy');
  }
  const comboWinMs = Math.max(2500, comboWindowFor(run.passives.includes('combo') ? tunedPassive('combo', 'combo.windowMs') : DEFAULT_COMBO_WINDOW_MS, run.attributes?.length ?? 3));
  const comboLive = run.combo > 0 && (run.elapsedMs ?? 0) - (run.lastMatchAtMs ?? 0) <= comboWinMs;
  const comboMax = Math.max(1, tunedPassive('combo', 'combo.max'));
  if (run.passives.includes('combo') && comboLive) {
    const steps = Math.min(run.combo, comboMax), dmg = steps * tunedPassive('combo', 'combo.perStep');
    if (dmg > 0) addBase(dmg, 'Combo', `${steps}-match speed streak`, `Your active ${steps}-match Combo speed streak adds +${fmtIgnition(dmg)} base damage if you keep matching quickly.`, 'passive:combo');
  } else if (!run.passives.includes('combo') && (run.bonusCombo ?? 0) > 0 && comboLive) {
    const steps = Math.min(run.bonusCombo!, comboMax);
    if (steps > 0) addBase(steps, 'Combo', plural(steps, 'bonus Combo step'), `Bonus Combo adds +${fmtIgnition(steps)} base damage on fast consecutive matches.`, 'passive:combo');
  }
  if ((run.fightScaling?.comboStepDamageBonus ?? 0) > 0) {
    const nextCombo = comboLive ? run.combo + 1 : 1, amt = r1(nextCombo * run.fightScaling!.comboStepDamageBonus!);
    if (amt > 0) addBase(amt, 'Combo Scaling', `${nextCombo} Combo steps`, `Fight-long Combo scaling adds +${fmtIgnition(amt)} base damage on your next match.`, 'passive:combo');
  }
  if (run.passive.hotStreak) {
    const hotFlat = Math.max(0, tunedPassive('hot_streak', 'hotStreak.damage'));
    if (hotFlat > 0) addBase(hotFlat, 'Hot Streak', 'Max Combo flat bonus', `Hot Streak is lit at max Combo, adding +${fmtIgnition(hotFlat)} base damage before multipliers.`, 'passive:hot_streak');
  }
  if (run.passives.includes('living_monument') && run.passive.turtleSlot !== null) {
    const turtleCard = run.board[run.passive.turtleSlot];
    const dmg = Math.max(0, run.passive.turtleSpotDamage);
    if (turtleCard?.selected && dmg > 0) {
      addBase(dmg, 'Turtle Spot', 'selected on Turtle spot', `Matching the Turtle spot adds +${fmtIgnition(dmg)} base damage and grows the spot by +${fmtIgnition(Math.max(0, tunedPassive('living_monument', 'cairn.stepDamage') || 10))}.`, 'passive:living_monument');
    }
  }
  const primedEmbersSelected = run.passives.includes('crucible_blaze') ? selectedCards.filter(isCardEmber) : [];
  if (primedEmbersSelected.length > 0) {
    const startDmg = Math.max(0, Math.round(tunedPassive('crucible_blaze', 'ember.startDamage') || 15));
    const stepDmg = Math.max(0, Math.round(tunedPassive('crucible_blaze', 'ember.stepDamage') || 15));
    let streak = Math.max(0, run.passive.emberStreak ?? 0);
    let emberFlat = 0;
    for (let k = 0; k < primedEmbersSelected.length; k++) {
      emberFlat += startDmg + streak * stepDmg;
      streak += 1;
    }
    if (emberFlat > 0) {
      addBase(
        emberFlat,
        'Ember Burn',
        streak === 1 ? 'burn streak #1' : `burn streak #${streak}`,
        `Matching ${primedEmbersSelected.length} Ember${primedEmbersSelected.length === 1 ? '' : 's'} reaches burn streak #${streak} for +${fmtIgnition(emberFlat)} base damage.`,
        'passive:crucible_blaze'
      );
    }
  }
  const primedSelectedValid = selectedCards.length === 3 && isValidCombination(selectedCards, run.attributes).isValid;
  let primedLadderMult: { factor: number; label: string; note: string; explain: string } | null = null;
  if (run.passives.includes('chromatic_ladder') && primedSelectedValid && run.passive.prismPrevDiff > 0) {
    const prev = run.passive.prismPrevDiff;
    const diff = countDiffTraits(selectedCards, run.attributes);
    if (diff > 0) {
      const vaultSkip = tunedPassive('chromatic_ladder', 'ladder.vaultSkip') > 0;
      const reverseOctave = tunedPassive('chromatic_ladder', 'ladder.reverseOctave') > 0;
      if (diff > prev) {
        const nextRung = vaultSkip && prev === 1 && diff >= 3
          ? Math.min(4, Math.max(3, diff))
          : Math.min(4, Math.max(2, run.passive.prismRung + 1));
        if (nextRung === 2) {
          const flat2 = tunedPassive('chromatic_ladder', 'ladder.rung2Flat') || 8;
          const mult2 = run.attributes.length <= 2
            ? Math.max(1.35, (tunedPassive('chromatic_ladder', 'ladder.rung2Mult') || 1.25) + 0.1)
            : (tunedPassive('chromatic_ladder', 'ladder.rung2Mult') || 1.25);
          addBase(flat2, 'Chromatic Rung 2', `${prev}→${diff} differing traits`, `Climbing to Rung 2 adds +${fmtIgnition(flat2)} base damage.`, 'passive:chromatic_ladder');
          primedLadderMult = { factor: mult2, label: 'Chromatic Ladder', note: 'ascending step', explain: `Chromatic Rung 2 multiplies your match by ×${fmtIgnition(mult2)}.` };
        } else if (nextRung === 3) {
          const flat3 = tunedPassive('chromatic_ladder', 'ladder.rung3Flat') || 18;
          const mult3 = tunedPassive('chromatic_ladder', 'ladder.rung3Mult') || 1.6;
          addBase(flat3, 'Prism Apex (Rung 3)', `${prev}→${diff} Rainbow climb`, `Climbing to Rung 3 Apex adds +${fmtIgnition(flat3)} base damage.`, 'passive:chromatic_ladder');
          primedLadderMult = { factor: mult3, label: 'Chromatic Ladder', note: 'Rung 3 Apex', explain: `Chromatic Rung 3 multiplies your match by ×${fmtIgnition(mult3)}.` };
        } else {
          const flat4 = tunedPassive('chromatic_ladder', 'ladder.rung4Flat') || 30;
          const mult4 = tunedPassive('chromatic_ladder', 'ladder.rung4Mult') || 2.0;
          addBase(flat4, 'Quadra Apex (Rung 4)', `${prev}→${diff} 4-trait climb`, `Climbing to Rung 4 Quadra Apex adds +${fmtIgnition(flat4)} base damage.`, 'passive:chromatic_ladder');
          primedLadderMult = { factor: mult4, label: 'Chromatic Ladder', note: 'Rung 4 Quadra Apex', explain: `Chromatic Rung 4 multiplies your match by ×${fmtIgnition(mult4)}.` };
        }
      } else if (diff === prev && !run.passive.prismFreeNote) {
        const repMult = Math.min(1, Math.max(0.5, tunedPassive('chromatic_ladder', 'ladder.repeatMult') || 0.75));
        primedLadderMult = { factor: repMult, label: 'Repeat Note', note: `back-to-back ${diff}-diff repeat`, explain: `Repeating ${diff} differing traits applies ×${fmtIgnition(repMult)} damage.` };
      } else if (diff < prev && reverseOctave) {
        addBase(8, 'Grand Symphony', `descending ${prev}→${diff}`, 'Grand Symphony rewards a descending step with +8 base damage.', 'passive:chromatic_ladder');
        primedLadderMult = { factor: 1.25, label: 'Grand Symphony', note: 'reverse climb', explain: 'Grand Symphony multiplies your descending step by ×1.25.' };
      }
    }
  }
  const primedContraband = run.passives.includes('counterfeit_stamp') && run.passive.stampReady && selectedCards.length === 3 && !primedSelectedValid && countInvalidTraits(selectedCards, run.attributes) === 1;
  if (run.passives.includes('counterfeit_stamp')) {
    if (primedContraband) {
      const baseFlat = tunedPassive('counterfeit_stamp', 'contraband.flat') || 11;
      const traits = run.attributes.length;
      const traitShift = traits <= 2 ? -5 : traits === 3 ? 0 : traits === 4 ? 3 : 6;
      const contraFlat = Math.max(4, baseFlat + traitShift);
      addBase(contraFlat, 'Contraband Match', '1-trait near-miss forged', `Forging a Contraband match adds +${fmtIgnition(contraFlat)} base damage.`, 'passive:counterfeit_stamp');
    } else {
      const honestTax = tunedPassive('counterfeit_stamp', 'contraband.honestFlatTax');
      if (honestTax !== 0) addBase(honestTax, 'Honest Tax', 'legal match toll', `Honest matches adjust base damage by ${signedFmt(honestTax)}.`, 'passive:counterfeit_stamp', { signed: true });
    }
  }
  if (run.passives.includes('third_card_crown')) {
    const earlyW = Math.max(0, Math.min(1.5, tunedPassive('third_card_crown', 'monkey.earlyMult') || 0.50));
    const thirdW = Math.max(1, tunedPassive('third_card_crown', 'monkey.thirdMult') || 3.00);
    const earlyDisp = Math.round(earlyW * 100) / 100;
    const thirdDisp = Math.round(thirdW * 100) / 100;
    const cardBase = BASE_RULES.cardBasePoints ?? 2;
    let earlyDelta: number;
    let thirdDelta: number;
    if (selectedCards.length === 3) {
      const holoFlat = BASE_RULES.holoCardBonus ?? 4;
      const cardPowerMult = Math.max(0.1, run.fightScaling?.cardPowerMult ?? 1);
      const slotPowerMult = Math.max(0.1, run.fightScaling?.slotPowerMult ?? 1);
      const fullVal = (c: RunState['board'][number]) => {
        const sl = run.board.findIndex(b => b.id === c.id);
        const bp = Math.round((c.bonusPoints ?? 0) * cardPowerMult * 10) / 10;
        const sp = sl >= 0 ? Math.round((run.slotBonus?.[sl] ?? 0) * slotPowerMult * 10) / 10 : 0;
        return cardBase + (c.holo ? holoFlat : 0) + bp + sp;
      };
      earlyDelta = Math.round((fullVal(selectedCards[0]) + fullVal(selectedCards[1])) * (earlyW - 1) * 10) / 10;
      thirdDelta = Math.round(fullVal(selectedCards[2]) * (thirdW - 1) * 10) / 10;
    } else {
      earlyDelta = Math.round(2 * cardBase * (earlyW - 1) * 10) / 10;
      thirdDelta = Math.round(cardBase * (thirdW - 1) * 10) / 10;
    }
    if (earlyDelta !== 0) {
      addBase(earlyDelta, `1st & 2nd Card (×${earlyDisp})`, 'first two cards halved', `Monkey weights the first two selected cards at ×${earlyDisp} (${signedFmt(earlyDelta)} base damage).`, 'passive:third_card_crown', { signed: true });
    }
    if (thirdDelta !== 0) {
      addBase(thirdDelta, `Third-Card Crown (×${thirdDisp})`, '3rd selected card boosted', `Monkey boosts the 3rd selected card by ×${thirdDisp} (${signedFmt(thirdDelta)} base damage).`, 'passive:third_card_crown', { signed: true });
    }
  }
  if (run.passives.includes('voltaic_storm')) {
    const curTier = run.passive.stormTier;
    if (curTier === 1) {
      const supercell = (run.passive.stormAddedAttrs?.length ?? 0) === 0;
      const t1Flat = Math.max(0, tunedPassive('voltaic_storm', 'storm.tier1Flat')) + (supercell ? 4 : 0);
      if (t1Flat > 0) addBase(t1Flat, supercell ? 'Supercell I' : 'Voltaic Storm I', '+1 trait storm bonus', `Active Voltaic Storm Tier 1 adds +${fmtIgnition(t1Flat)} base damage.`, 'passive:voltaic_storm');
    } else if (curTier === 2) {
      const supercell = (run.passive.stormAddedAttrs?.length ?? 0) < 2;
      const t2Flat = Math.max(0, tunedPassive('voltaic_storm', 'storm.tier2Flat')) + (supercell ? 4 : 0);
      if (t2Flat > 0) addBase(t2Flat, supercell ? 'Supercell II' : 'Voltaic Storm II', '+2 traits storm bonus', `Active Voltaic Storm Tier 2 adds +${fmtIgnition(t2Flat)} base damage.`, 'passive:voltaic_storm');
    }
  }
  let primedHareMult: { factor: number; label: string; note: string; explain: string } | null = null;
  if (run.passives.includes('four_four_pocket')) {
    const { minMs, maxMs } = beatPocketForValues(
      tunedPassive('four_four_pocket', 'beat.minMs') || 2200,
      tunedPassive('four_four_pocket', 'beat.maxMs') || 4400,
      run.attributes.length
    );
    const elapsed = run.passive.hareBeatElapsedMs ?? 0;
    const isWaveOpener = (run.setsThisWave ?? 0) === 0;
    const isHalfBeat = !isWaveOpener && tunedPassive('four_four_pocket', 'beat.halfBeatEnabled') > 0 && elapsed >= 900 && elapsed <= 1300;
    const isOnBeat = isWaveOpener || isHalfBeat || (elapsed >= minMs && elapsed <= maxMs);
    if (isOnBeat) {
      const maxStacks = Math.max(1, Math.round(tunedPassive('four_four_pocket', 'beat.maxStacks') || 5));
      const stacks = Math.min(maxStacks, (run.passive.hareHarmony ?? 0) + (isHalfBeat ? 2 : 1));
      const flatPer = tunedPassive('four_four_pocket', 'beat.flatPerStack') || 4;
      const multPer = tunedPassive('four_four_pocket', 'beat.multPerStack') || 0.1;
      if (flatPer > 0) {
        addBase(stacks * flatPer, isHalfBeat ? 'Double-Time Beat' : 'On-Beat Harmony', `${stacks}/${maxStacks} Harmony`, `Matching on the beat builds ${stacks}/${maxStacks} Harmony for +${fmtIgnition(stacks * flatPer)} base damage.`, 'passive:four_four_pocket');
      }
      primedHareMult = { factor: 1 + stacks * multPer, label: '4/4 Pocket', note: `${stacks} Harmony stack${stacks === 1 ? '' : 's'}`, explain: `Matching inside the 4/4 beat pocket multiplies your hit by ×${fmtIgnition(1 + stacks * multPer)}.` };
    } else if (!run.passive.hareFermataShield) {
      const offMult = Math.min(1, Math.max(0.5, tunedPassive('four_four_pocket', 'beat.offBeatMult') || 0.75));
      if (Math.abs(offMult - 1) >= 0.005) {
        const lbl = elapsed < minMs ? 'Rushed!' : 'Dragged!';
        primedHareMult = { factor: offMult, label: lbl, note: 'outside 4/4 beat pocket', explain: `Matching outside the 4/4 beat pocket applies ×${fmtIgnition(offMult)} damage.` };
      }
    }
  }
  if (run.passives.includes('patience') && (run.realElapsedMs ?? run.elapsedMs ?? 0) - (run.lastMatchRealMs ?? run.lastMatchAtMs ?? 0) >= patienceWinMs) {
    const dmg = Math.max(0, tunedPassive('patience', 'patience.damage'));
    if (dmg > 0) addBase(dmg, 'Patience', 'Slow careful match bonus', `Patience is charged and ready to add +${fmtIgnition(dmg)} base damage to your next match.`, 'passive:patience');
  }
  if ((run.nextSetBonusDamage ?? 0) > 0) addBase(run.nextSetBonusDamage!, 'Time Surge', 'Untimed Time conversion bonus', `Time gains on untimed levels converted into +${fmtIgnition(run.nextSetBonusDamage!)} queued base damage for your next match.`, 'bonus:time_surge');
  if (bargainBase > 0) {
    const copies = Math.max(1, run.weapons.filter((_, i) => effectiveWeaponIdAt(run.weapons, i) === 'devils-bargain').length);
    const missingTotal = (run.hearts !== null && run.maxHearts !== null ? Math.max(0, run.maxHearts - run.hearts) : 0) + copies;
    const dmg = Math.round(missingTotal * (bargainBase + (run.fightScaling?.bargainDamageBonus ?? 0)) * 100) / 100;
    if (dmg > 0) addBase(dmg, "Devil's Bargain", plural(missingTotal, 'missing heart'), `Devil's Bargain adds +${fmtIgnition(dmg)} base damage (${plural(missingTotal, 'missing heart')}).`, 'weapon:devils-bargain');
  }
  if (baseSnowStep > 0 && run.gear.snowball > 0) {
    const dmg = Math.round(run.gear.snowball * (baseSnowStep + (run.fightScaling?.snowballStepBonus ?? 0)) * 100) / 100;
    addBase(dmg, 'Snowball', `${run.gear.snowball} matches rolled`, `Snowball has rolled ${run.gear.snowball} match${run.gear.snowball === 1 ? '' : 'es'} for +${fmtIgnition(dmg)} base damage.`, 'weapon:snowball');
  }
  if (baseGlassDmg > 0 && !run.gear.glassBroken) {
    const dmg = baseGlassDmg + (run.fightScaling?.glassDamageBonus ?? 0);
    addBase(dmg, 'Glass Sword', 'Unbroken window active', `Glass Sword is still intact and adds +${fmtIgnition(dmg)} base damage to your next match.`, 'weapon:glass-sword');
  }
  if (run.surge?.active && SURGE_RULES.flatBonus > 0) addBase(SURGE_RULES.flatBonus, 'Shading Surge', 'Active Surge flat bonus', `Active Shading Surge adds +${fmtIgnition(SURGE_RULES.flatBonus)} base damage before its ×${fmtIgnition(SURGE_RULES.multiplier)} multiplier.`, 'bonus:surge');
  if (run.timeLeft === null && clockSlowPct > 0 && base > 0) {
    const slowPct = Math.min(CLOCK_SLOW_CAP_PCT, clockSlowPct), dmg = Math.max(1, Math.round(base * (slowPct / 100)));
    addBase(dmg, 'Clock Slow', `+${slowPct}% untimed slow bonus`, `On untimed levels, ${slowPct}% clock slow converts into +${fmtIgnition(dmg)} flat base damage before multipliers.`, 'bonus:clock_slow');
  }

  // Primed deterministic flat rules (using canonical `evalPrimedConditions` + `evalPrimedScaleCount`)
  for (const kr of liveRules(sourceInput)) {
    const rs = run.ruleState[kr.key];
    if ((kr.rule.maxPerFight !== undefined && (rs?.fightFirings ?? 0) >= kr.rule.maxPerFight) || (kr.rule.maxPerWave !== undefined && (rs?.waveFirings ?? 0) >= kr.rule.maxPerWave) || (kr.rule.maxPerEvo !== undefined && (rs?.evoFirings ?? 0) >= kr.rule.maxPerEvo)) continue;
    if (kr.rule.everyNth !== undefined && kr.rule.everyNth > 1 && ((rs?.matchCount ?? 0) + 1) % kr.rule.everyNth !== 0) continue;
    const ownerWeaponId = ownerWeaponIdForPrimedKey(run, kr.key);
    const note = primedTriggerNote(run, kr.key, kr.rule.trigger, ownerWeaponId, rallyEveryN);
    if (!note || !evalPrimedConditions(draft, kr.rule.when, ownerWeaponId)) continue;
    let ruleFlat = 0;
    for (const e of kr.rule.effects) {
      if (e.do !== 'damage' || e.amount <= 0) continue;
      const times = e.evoCounterKey ? (run.evoCounters?.[e.evoCounterKey] ?? 0) : e.per ? evalPrimedScaleCount(draft, e.per, ownerWeaponId) : 1;
      if (times <= 0) continue;
      const baseAmt = ownerWeaponId === 'rally-horn' && !kr.key.startsWith('evo:') ? (e.amount + (run.fightScaling?.rallyDamageBonus ?? 0)) * (run.fightScaling?.rallyDamageMult ?? 1) : e.amount;
      ruleFlat += e.cap !== undefined ? Math.min(e.cap, baseAmt * times) : baseAmt * times;
    }
    if (ruleFlat > 0) {
      const lbl = primedRuleLabel(run, kr.key, kr.rule.callout);
      addBase(ruleFlat, lbl, note, `${lbl} is primed to fire on your next match for +${fmtIgnition(ruleFlat)} base damage (${note}).`, primedRuleSourceRef(run, kr.key));
    }
  }
  base = Math.max(0, r1(base));

  // Remaining fight-wide multipliers
  for (const b of Object.values(run.fightScaling?.fightMults ?? {})) {
    if (Number.isFinite(b.value) && b.value > 0 && Math.abs(b.value - 1) >= 0.005) addMult(b.value, b.label, b.stacks > 0 ? plural(b.stacks, 'scaling stack') : 'Compounding multiplier', `${b.label} compounds your match damage by ×${fmtIgnition(b.value)} for the rest of this battle.`, b.sourceRef);
  }
  const rawRes = run.summitScaling?.resonanceMult ?? 1;
  if (rawRes > 1) {
    const resMult = 1 + (rawRes - 1) * Math.min(1, run.matches / 6);
    if (Math.abs(resMult - 1) >= 0.005) addMult(resMult, 'Summit Resonance', 'Starfall Summit Resonance', `Starfall Summit Resonance multiplies your next match by ×${fmtIgnition(resMult)}.`, 'summit:resonance');
  }
  if (earlyPenUntil > 0 && run.manualMatches + 1 <= earlyPenUntil && Math.abs(earlyPenMult - 1) >= 0.005) {
    addMult(earlyPenMult, 'Slow Start', `Matches 1–${earlyPenUntil} drawback`, `Your Scaling Passive starts slower on early matches (×${fmtIgnition(earlyPenMult)} through match ${earlyPenUntil}).`);
  }
  const combinedNextSet = Math.min(BASE_RULES.maxNextSetMultiplier, run.nextSetMultiplier * (run.passive.hotStreak ? tunedPassive('hot_streak', 'hotStreak.multiplier') : 1));
  if (combinedNextSet > 1) {
    const hot = run.passive.hotStreak;
    addMult(combinedNextSet, hot ? 'Hot Streak' : 'Next Match', hot ? 'Sly Fox streak ready' : 'Charged for next match', hot ? `Hot Streak is ready to multiply your next match by ×${fmtIgnition(combinedNextSet)}.` : `A stored Next-Match multiplier is ready to amplify your next match by ×${fmtIgnition(combinedNextSet)}.`, hot ? 'passive:hot_streak' : 'bonus:next_set_boost', hot ? 'Hot Streak' : 'Next-Match Boost');
  }
  if (run.passives.includes('living_monument')) {
    const offMult = Math.min(1, Math.max(0.5, tunedPassive('living_monument', 'cairn.unanchoredMult') || 0.85));
    const turtleSlot = run.passive.turtleSlot;
    const selectedCount = selectedCards.length;
    const offSpotSelected = turtleSlot !== null && selectedCount === 3 && !run.board[turtleSlot]?.selected;
    if (offSpotSelected && Math.abs(offMult - 1) >= 0.005) {
      const offPct = Math.round((1 - offMult) * 100);
      addMult(
        offMult,
        'Off-Spot',
        'no Turtle spot in match',
        `Matches without the Turtle spot deal ${offPct}% less damage.`,
        'passive:living_monument'
      );
    }
  }
  if (run.passives.includes('crucible_blaze')) {
    if (primedEmbersSelected.length === 0 && selectedCards.length === 3 && run.board.some(isCardEmber)) {
      const coldMult = Math.min(1, Math.max(0.5, tunedPassive('crucible_blaze', 'ember.coldBiteMult') || 0.80));
      if (Math.abs(coldMult - 1) >= 0.005) addMult(coldMult, 'Cold-Bite', 'skipped live Ember', `Matching without a live Ember applies ×${fmtIgnition(coldMult)} damage and resets your burn streak.`, 'passive:crucible_blaze');
    }
  }
  if (primedLadderMult && Math.abs(primedLadderMult.factor - 1) >= 0.005) {
    addMult(primedLadderMult.factor, primedLadderMult.label, primedLadderMult.note, primedLadderMult.explain, 'passive:chromatic_ladder');
  }
  if (run.passives.includes('counterfeit_stamp')) {
    if (primedContraband) {
      const contraMult = Math.max(1, tunedPassive('counterfeit_stamp', 'contraband.mult') || 1.3);
      if (contraMult > 1.005) addMult(contraMult, 'Counterfeit Stamp', 'Contraband heist', `Forging a Contraband match multiplies your hit by ×${fmtIgnition(contraMult)}.`, 'passive:counterfeit_stamp');
    } else {
      const honestMult = Math.min(1, Math.max(0.5, tunedPassive('counterfeit_stamp', 'contraband.honestMult') || 0.9));
      if (Math.abs(honestMult - 1) >= 0.005) addMult(honestMult, 'Honest Tax', 'legal match tax', `Honest matches deal ×${fmtIgnition(honestMult)} damage — forge a 1-trait near-miss when Stamp Ready!`, 'passive:counterfeit_stamp');
    }
  }
  if (run.passives.includes('three_shell_finale')) {
    const veiledCount = selectedCards.filter(c => Boolean(c.veiled)).length;
    if (veiledCount > 0) {
      const nextChain = (run.passive.platypusBlindChain ?? 0) + 1;
      const step = Math.max(0.05, tunedPassive('three_shell_finale', 'mimic.blindChainStep') || 0.30);
      const blindMult = Math.round((1 + step * nextChain) * 100) / 100;
      addMult(blindMult, 'Shell Game', `blind chain #${nextChain}`, `Matching a face-down shell raises your blind chain to #${nextChain} for ×${fmtIgnition(blindMult)} damage.`, 'passive:three_shell_finale');
      const multiStep = Math.max(0, tunedPassive('three_shell_finale', 'mimic.multiShellStep') || 0);
      if (veiledCount >= 2 && multiStep > 0) {
        const sweepMult = Math.round((1 + (veiledCount - 1) * multiStep) * 100) / 100;
        addMult(sweepMult, 'Multi-Shell Sweep', `${veiledCount} face-down cards swept`, `Sweeping ${veiledCount} face-down cards adds ×${fmtIgnition(sweepMult)} damage.`, 'passive:three_shell_finale');
      }
    }
  }
  if (run.passives.includes('voltaic_storm')) {
    const curTier = run.passive.stormTier;
    const isAllBoltSelected = selectedCards.length === 3 && selectedCards.every(c => c.shape === 'squiggle');
    if (curTier === 1) {
      const supercell = (run.passive.stormAddedAttrs?.length ?? 0) === 0;
      const t1Mult = Math.max(1, tunedPassive('voltaic_storm', 'storm.tier1Mult')) + (supercell ? 0.15 : 0);
      if (t1Mult > 1.005) addMult(t1Mult, supercell ? 'Supercell I' : 'Voltaic Storm I', 'Storm Tier 1', `Active Voltaic Storm Tier 1 multiplies your match by ×${fmtIgnition(t1Mult)}.`, 'passive:voltaic_storm');
    } else if (curTier === 2) {
      const supercell = (run.passive.stormAddedAttrs?.length ?? 0) < 2;
      const t2Mult = Math.max(1, tunedPassive('voltaic_storm', 'storm.tier2Mult')) + (supercell ? 0.15 : 0);
      if (t2Mult > 1.005) addMult(t2Mult, supercell ? 'Supercell II' : 'Voltaic Storm II', 'Storm Tier 2', `Active Voltaic Storm Tier 2 multiplies your match by ×${fmtIgnition(t2Mult)}.`, 'passive:voltaic_storm');
    } else if (!isAllBoltSelected) {
      const calmMult = Math.min(1, Math.max(0.30, tunedPassive('voltaic_storm', 'storm.calmMult') || 0.45));
      if (Math.abs(calmMult - 1) >= 0.005) addMult(calmMult, 'Calm Damper', 'outside Voltaic Storm', `Outside Voltaic Storm, matches deal ×${fmtIgnition(calmMult)} damage — match 3 Bolts to spark a storm!`, 'passive:voltaic_storm');
    }
  }
  if (run.passives.includes('coiled_ambush')) {
    const step = run.passive.viperFlurryStep;
    if (step === 0) {
      const coilUsed = Math.max(1, run.passive.viperCoilMult ?? 1);
      if (coilUsed > 1.005) addMult(coilUsed, 'Slow Stretch', 'rested charge hit', `Your rested charge multiplies your opening match by ×${fmtIgnition(coilUsed)}.`, 'passive:coiled_ambush');
    } else if (step === 1) {
      const m2 = Math.max(1, tunedPassive('coiled_ambush', 'viper.secondStrikeMult') || 1.15);
      if (m2 > 1.005) addMult(m2, 'Double Stretch', '2nd match inside 3s chain', `Your 2nd chained match multiplies damage by ×${fmtIgnition(m2)}.`, 'passive:coiled_ambush');
    } else if (step === 2) {
      const m3 = Math.max(1.5, tunedPassive('coiled_ambush', 'viper.thirdStrikeMult') || 2.0);
      addMult(m3, 'Triple Stretch', '3rd match inside 3s chain', `Your 3rd chained match explodes for ×${fmtIgnition(m3)} damage.`, 'passive:coiled_ambush');
    } else {
      const m4 = Math.max(2.0, tunedPassive('coiled_ambush', 'viper.fourthStrikeMult') || 2.5);
      addMult(m4, 'Quad Stretch', '4th match inside 3s chain', `Your 4th chained match deals ×${fmtIgnition(m4)} damage.`, 'passive:coiled_ambush');
    }
  }
  if (primedHareMult && Math.abs(primedHareMult.factor - 1) >= 0.005) {
    addMult(primedHareMult.factor, primedHareMult.label, primedHareMult.note, primedHareMult.explain, 'passive:four_four_pocket');
  }
  if (run.passives.includes('last_stand') && run.hearts === 1) {
    const lsMult = Math.max(1, tunedPassive('last_stand', 'lastStand.multiplier') || 2);
    if (lsMult > 1) {
      addMult(lsMult, 'Last Stand', 'at 1 heart', `At 1 heart, Last Stand multiplies all your damage by ×${fmtIgnition(lsMult)}.`, 'passive:last_stand');
    }
  }

  mult = Math.round(clampMult(mult) * 1000) / 1000;
  const items = [...baseItems, ...multItems];
  return { base, mult, total: Math.round(base * mult), items, summaryLine: items.map((it, idx) => (idx === 0 ? it.label : `${it.value} ${it.label}`)).join(' · ') };
};

export const primedRunSignature = (run: RunState | undefined): string => {
  if (!run) return '';
  const pBucket = run.passives.includes('patience') ? Math.floor(((run.realElapsedMs ?? run.elapsedMs ?? 0) - (run.lastMatchRealMs ?? run.lastMatchAtMs ?? 0)) / 1000) : 0;
  const cBucket = run.combo > 0 || (run.bonusCombo ?? 0) > 0 ? Math.floor((run.elapsedMs - run.lastMatchAtMs) / 1000) : 0;
  const selectedKey = run.board
    .map((c, i) => (c.selected ? `${i}:${c.holo ? 'h' : ''}${isCardEmber(c) ? 'e' : ''}${c.veiled ? 'v' : ''}` : ''))
    .filter(Boolean)
    .join(',');
  const turtleSlot = run.passive.turtleSlot;
  const turtleSelected = turtleSlot !== null && run.board[turtleSlot]?.selected ? 1 : 0;
  const hasEmbers = run.passives.includes('crucible_blaze') && run.board.some(isCardEmber) ? 1 : 0;
  const beatZone = run.passives.includes('four_four_pocket')
    ? (() => {
        const el = run.passive.hareBeatElapsedMs ?? 0;
        const { minMs, maxMs } = beatPocketForValues(
          PASSIVE_TUNING.four_four_pocket['beat.minMs'],
          PASSIVE_TUNING.four_four_pocket['beat.maxMs'],
          run.attributes.length
        );
        return (run.setsThisWave ?? 0) === 0 ? 'open' : el < minMs ? (el >= 900 && el <= 1300 ? 'half' : 'rush') : el <= maxMs ? 'hit' : 'drag';
      })()
    : '';
  return [
    run.matches, run.manualMatches, run.setsThisWave ?? 0, run.combo, run.bonusCombo ?? 0, run.hearts ?? 'n', run.maxHearts ?? 'n',
    run.shields ?? 0, run.waveShields ?? 0, run.nextSetMultiplier, run.nextSetBonusDamage ?? 0, run.board.length,
    selectedKey, turtleSlot ?? 'n', run.passive.turtleSpotDamage, turtleSelected, hasEmbers, run.passive.emberStreak ?? 0,
    run.parry?.phase ?? 'n', run.surge?.active ? 1 : 0, run.attributes.join(','),
    run.simplified ? `${run.simplified.attribute}:${run.simplified.also?.attribute ?? ''}` : '',
    run.passive.stormTier, run.passive.stormAddedAttrs?.length ?? 0, run.passive.hotStreak ? 1 : 0,
    run.passive.viperFlurryStep, Math.round((run.passive.viperCoilMult ?? 1) * 100),
    run.passive.hareHarmony ?? 0, run.passive.hareFermataShield ? 1 : 0, beatZone,
    run.passive.platypusBlindChain ?? 0, run.passive.stampReady ? 1 : 0,
    run.passive.prismRung, run.passive.prismPrevDiff, run.passive.prismFreeNote ? 1 : 0,
    run.gear.snowball, run.gear.glassBroken ? 1 : 0, run.stats.hints, run.blankEvolutionRules ? 1 : 0,
    run.timeLeft === null ? 0 : 1, pBucket, cBucket,
  ].join('|');
};
