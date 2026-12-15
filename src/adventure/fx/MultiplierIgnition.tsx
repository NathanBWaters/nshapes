/** Live Balatro-Style Score Equation Bar (`MultiplierIgnition`). */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Polygon, Svg } from 'react-native-svg';
import { band } from '@/audio';
import { PaperTextureLayer } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { formatBigNumber } from '@/utils/bigNumber';
import { COLORS, PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { cascadeDelay, EASE, MS, SCALE, SPRING, STAGGER } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getArmoryWeapon } from '../data/armory';
import { evalEvoFormula } from '../data/evoScaling';
import { getWeaponEvolution } from '../data/evolutions';
import { comboWindowFor, DEFAULT_COMBO_WINDOW_MS, PASSIVE_TUNING } from '../data/passives';
import { BASE_RULES, SURGE_RULES } from '../data/rules';
import { WEAPON_GROWTH, growthModifiers } from '../data/weaponGrowth';
import { ownerOfEvent } from '../data/weaponGuide';
import { isCardMarked } from '../engine/cardPredicates';
import { activeSimplifiedTraits, dimensionLabel, dimensionMultiplier, dimensionStepMultiplier, effectiveDimensions, traitCountLabel } from '../engine/dimensions';
import { CLOCK_SLOW_CAP_PCT } from '../engine/fight';
import { BASE_PATIENCE_MS, patientWindowMsForMods } from '../engine/passives';
import { activeWeaponEvolutions, effectiveWeaponIdAt, liveRules, liveSources } from '../engine/sources';
import type { Condition, Scale, Trigger } from '../rules/types';
import type { FightLogEntry, FightLogLine, FightLogMathItem, RunEventType, RunState, SetFollowUpItem, SetIgnition } from '../types';
import { INK } from '../ui/theme';
import { fxMs } from './clock';
import { cancelAll, useScaleStyle } from './fxShared';
import { FX_TIMING } from './script';

const HAS_SVG =
  (typeof Svg === 'function' || (typeof Svg === 'object' && Svg !== null)) &&
  (typeof Polygon === 'function' || (typeof Polygon === 'object' && Polygon !== null));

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

const fmt = (n: number): string => {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1000) return formatBigNumber(n, { compactFrom: 1000 });
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? rounded.toLocaleString() : rounded.toFixed(1);
};
const signedFmt = (n: number): string => (n >= 0 ? `+${fmt(n)}` : `−${fmt(Math.abs(n))}`);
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
    value: fmt(legacyPreSurge > 1 ? preSurgeBase : Math.max(0, r1(preSurgeBase + m.flatBonus))),
    color: INK, bg: COLORS.canvasWhite, kind: 'base',
  }];
  if (legacyPreSurge > 1) {
    steps.push({ key: 'surge', label: 'SURGE', value: `×${fmt(legacyPreSurge)}`, color: '#FFFFFF', bg: '#DB2777', kind: 'mult' });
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
    steps.push({ key: `m-${i}`, label: short, value: `×${fmt(item.amount)}`, color, bg, kind: 'mult' });
  });
  if (!sawHolo && m.holoMultiplier && m.holoMultiplier > 1.01) steps.push({ key: 'holo', label: 'HOLO', value: `×${fmt(m.holoMultiplier)}`, color: '#FFFFFF', bg: '#7C3AED', kind: 'mult' });
  if (!sawEvo && m.activeEvoMultiplier && m.activeEvoMultiplier > 1.01) steps.push({ key: 'evo', label: 'EVOLVED', value: `×${fmt(m.activeEvoMultiplier)}`, color: '#FFFFFF', bg: '#C2410C', kind: 'mult' });
  if (m.extra > 0) steps.push({ key: 'extra', label: 'BONUS', value: `+${fmt(m.extra)}`, color: '#FFFFFF', bg: '#0D9488', kind: 'extra' });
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
  const cardLabel = legacyPreSurge > 1 ? `Cards ${fmt(m.cards)} ×${fmt(legacyPreSurge)} Surge` : cardBonus > 0 ? `Cards ${fmt(baseCards)} (+${fmt(cardBonus)})` : `${cardCount} Cards`;
  const explainParts = [`You matched ${cardCount} cards (${fmt(cardCount > 0 ? baseCards / cardCount : BASE_RULES.cardBasePoints)} base damage each = ${fmt(baseCards)}).`];
  if (cardBonus > 0) explainParts.push(`Card bonuses added +${fmt(cardBonus)}${m.cardBonusNote ? ` (${m.cardBonusNote})` : ''} for ${fmt(m.cards)} total from cards.`);
  if (legacyPreSurge > 1) explainParts.push(`Shading Surge multiplied your matched cards by ×${fmt(legacyPreSurge)} (= ${fmt(base)}).`);
  pushStep('cards', cardLabel, fmt(base), 'base', {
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
    pushStep(`col-${key}`, label, `+${fmt(add)}`, 'base', { rawLabel: label, note: 'collateral cards', sourceRef, explain: `Extra board cards destroyed by ${label} folded +${fmt(add)} base damage into this match before multipliers.` });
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
    pushStep(`mult-${i}`, shortLabel(item.label), `×${fmt(item.amount)}`, 'mult', { rawLabel: item.label, note: item.note, sourceRef: item.sourceRef, explain: `${item.label} multiplied this match by ×${fmt(item.amount)}${item.note ? ` (${item.note})` : ''}.` });
  });
  if (!sawHoloMult && m.holoMultiplier && m.holoMultiplier > 1.01) {
    mult = clampMult(mult * m.holoMultiplier);
    pushStep('mult-holo', 'Holo', `×${fmt(m.holoMultiplier)}`, 'mult', { rawLabel: 'Holo Shine', note: 'Holo card multiplier (+0.2× each)', sourceRef: 'bonus:holo', explain: `Holo cards in this match multiplied your base damage by ×${fmt(m.holoMultiplier)}.` });
  }
  if (!sawEvoMult && m.activeEvoMultiplier && m.activeEvoMultiplier > 1.01) {
    mult = clampMult(mult * m.activeEvoMultiplier);
    pushStep('mult-evo', 'Evolved', `×${fmt(m.activeEvoMultiplier)}`, 'mult', { rawLabel: 'Active Evolution', note: 'Active Evolution additive multiplier', sourceRef: 'bonus:mult', explain: `Active Weapon Evolutions multiplied this match by ×${fmt(m.activeEvoMultiplier)}.` });
  }
  mult = clampMult(mult);

  if (m.extraItems?.length) {
    m.extraItems.forEach((item, i) => {
      if (item.amount === 0) return;
      const amt = r1(item.amount);
      bonus += amt;
      pushStep(`extra-${i}`, shortLabel(item.label), `+${fmt(amt)}`, 'bonus', { rawLabel: item.label, note: item.note, sourceRef: item.sourceRef, explain: `${item.label} added +${fmt(amt)} bonus damage after match multipliers${item.note ? ` (${item.note})` : ''}.` });
    });
  } else if (m.extra > 0) {
    const amt = r1(m.extra);
    bonus += amt;
    pushStep('extra-0', 'Purity & traps', `+${fmt(amt)}`, 'bonus', { rawLabel: 'Purity Chain', note: 'post-multiplier bonus', sourceRef: 'bonus:purity', explain: `Purity chain and trap-clearing effects added +${fmt(amt)} damage after match multipliers.` });
  }

  (ignition.followUps ?? []).forEach((f, i) => {
    if (f.amount <= 0) return;
    bonus += f.amount;
    pushStep(`fu-${i}`, shortLabel(f.label), `+${fmt(f.amount)}`, 'bonus', { rawLabel: f.label, note: 'triggered follow-up', sourceRef: f.sourceRef, explain: `${f.label} fired right after this match for +${fmt(f.amount)} follow-up damage.` });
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
    const [defLabel, defRef] = FOLLOW_UP_DEFAULTS[line.type] ?? ['Bonus hit', 'fx:triggered'];
    followUps.push({ label: line.source ?? line.text ?? defLabel, amount: r1(amt), sourceRef: line.sourceRef ?? (owner ? `weapon:${owner}` : defRef) });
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

const scaleCountForState = (run: RunState, per: Scale, ownerWeaponId?: string): number => {
  const evoC = run.evoCounter ?? 0;
  const map: Record<Scale, () => number> = {
    missingHeart: () => (run.hearts !== null && run.maxHearts !== null ? Math.max(0, run.maxHearts - run.hearts) : 0),
    maxHearts: () => run.maxHearts ?? 0,
    shields: () => (run.shields ?? 0) + (run.waveShields ?? 0),
    tightropeStreak: () => run.tightropeStreak ?? 0,
    cardsAbove12: () => Math.max(0, run.board.length - 12),
    slotsBelow12: () => Math.max(0, 12 - run.board.length),
    coinsDiv5: () => Math.floor((run.coins ?? 0) / 5),
    coinsDiv10: () => Math.floor((run.coins ?? 0) / 10),
    orangeOnBoard: () => run.board.filter(c => c.color === 'red').length,
    banishedColors: () => 0,
    cairnTier: () =>
      run.passive.turtleSlot !== null && run.passive.turtleSpotDamage > 0
        ? Math.max(1, Math.floor(run.passive.turtleSpotDamage / 10))
        : run.board.reduce((mx, c) => Math.max(mx, c.cairnTier ?? 0), 0),
    harmony: () => run.passive.hareHarmony ?? 0,
    heldHints: () => run.stats.hints,
    setsPlayed: () => run.matches,
    manualSets: () => run.manualMatches,
    cleanStreak: () => run.cleanStreak,
    activeEvos: () => activeWeaponEvolutions(run.weaponEvolutions ?? []).length,
    totalEvoTiers: () => (run.weaponEvolutions ?? []).reduce((s, e) => s + (e.phase === 'active' ? (e.ascensionTier ?? 1) : 0), 0),
    ownEvoTier: () => { const own = ownerWeaponId ? (run.weaponEvolutions ?? []).find(e => e.weaponId === ownerWeaponId && e.phase === 'active') : undefined; return own ? (own.ascensionTier ?? 1) : 0; },
    totalSlotPower: () => (run.slotBonus ?? []).reduce((s, v) => s + v, 0),
    totalGrowthStacks: () => Object.values(run.growth ?? {}).reduce((s, g) => s + (g?.stacks ?? 0), 0),
    holoOnBoard: () => run.board.filter(c => c.holo).length,
    activeLinks: () => run.connections.length,
    markedOnBoard: () => run.board.filter(c => isCardMarked(c, run.gear.bounty)).length,
    stickyOnBoard: () => run.board.filter(c => (c.health ?? 1) > 1).length,
    hazardsOnBoard: () => run.board.filter(c => Boolean(c.isDud || c.isFaceDown || c.hasBomb || c.hasCountdown || c.snare || c.thornAt !== undefined || c.fuseAt !== undefined || c.cursedUntil !== undefined)).length,
    parriesLanded: () => run.parriesLanded ?? 0,
    boardWipes: () => run.fightMetrics?.boardWipes ?? 0,
    cardsBurned: () => run.fightMetrics?.cardsBurned ?? 0,
    echoesFired: () => run.fightMetrics?.echoes ?? 0,
    trapsDefused: () => run.trapsDefused ?? 0,
    totalBlasts: () => run.explosionsTriggered ?? 0,
    overheals: () => run.fightMetrics?.overheals ?? 0,
    coinsEarned: () => Math.floor((run.coinsEarnedThisFight ?? 0) / 10),
    evoCounter: () => evoC, evoCounterSq: () => evoC * evoC, evoCounterCube: () => evoC * evoC * evoC,
    evoCounterPow2: () => (evoC > 0 ? Math.min(1_000_000_000, Math.pow(2, Math.min(evoC, 30))) : 0),
    evoCounterPow3: () => (evoC > 0 ? Math.min(1_000_000_000, Math.pow(3, Math.min(evoC, 20))) : 0),
  };
  return map[per]();
};

const primedConditionsHold = (run: RunState, when: Condition[] | undefined, patienceWinMs = BASE_PATIENCE_MS, ownerWeaponId?: string): boolean => {
  if (!when?.length) return true;
  const activeEvos = activeWeaponEvolutions(run.weaponEvolutions ?? []);
  const sinceReal = (run.realElapsedMs ?? run.elapsedMs ?? 0) - (run.lastMatchRealMs ?? run.lastMatchAtMs ?? 0);
  const shields = (run.shields ?? 0) + (run.waveShields ?? 0);
  const hasHp = run.hearts !== null && run.maxHearts !== null;
  return when.every(c => {
    switch (c.kind) {
      case 'heartsAtMost': return run.hearts !== null && run.hearts <= c.n;
      case 'heartsAtLeast': return run.hearts !== null && run.hearts >= c.n;
      case 'heartsAbove': return run.hearts !== null && run.hearts > c.n;
      case 'missingHeartsAtLeast': return hasHp && run.maxHearts! - run.hearts! >= c.n;
      case 'heartsFull': return hasHp && run.hearts! >= run.maxHearts!;
      case 'hasShield': return shields > 0;
      case 'fullHpAndShield': return hasHp && run.hearts! >= run.maxHearts! && shields > 0;
      case 'comboAtLeast': return run.combo >= c.n;
      case 'evolutionActive': return activeEvos.length > 0;
      case 'boardAtLeast': return run.board.length >= c.n;
      case 'boardAtMost': return run.board.length <= c.n;
      case 'frozen': return run.frozenMs > 0;
      case 'patient': return sinceReal >= patienceWinMs;
      case 'shadingActive': return Boolean(run.attributes?.includes('shading') || run.surge?.active || (run.shadingOverrideUntilMs && run.shadingOverrideUntilMs > (run.elapsedMs ?? 0)));
      case 'setsPlayedAtLeast': return run.matches >= c.n;
      case 'cleanStreakAtLeast': return run.cleanStreak >= c.n;
      case 'activeEvosAtLeast': return activeEvos.length >= c.n;
      case 'evoCounterAtLeast': return (run.evoCounter ?? 0) >= c.n;
      case 'evoCounterAtMost': return (run.evoCounter ?? 0) <= c.n;
      case 'evoAscensionAtLeast': return c.ownOnly && ownerWeaponId ? Boolean(activeEvos.find(e => e.weaponId === ownerWeaponId && (e.ascensionTier ?? 1) >= c.tier)) : activeEvos.some(e => (e.ascensionTier ?? 1) >= c.tier);
      case 'fightMultAtLeast': return Object.values(run.fightScaling?.fightMults ?? {}).reduce((p, b) => (Number.isFinite(b.value) && b.value > 0 ? p * b.value : p), 1) >= c.mult;
      case 'synergyAtLeast': return (run.synergy?.[c.attr] ?? 0) >= c.n;
      case 'blindChainAtLeast': return (run.passive.platypusBlindChain ?? 0) >= c.n;
      default: return false;
    }
  });
};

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

export const computePrimedEquation = (run: RunState): PrimedEquation => {
  const surge = run.surge?.active ? SURGE_RULES.multiplier : 1;
  const selectedHolo = run.board.filter(c => c.selected && c.holo).length;
  const baseItems: PrimedEquationItem[] = [];
  const multItems: PrimedEquationItem[] = [];
  let base = 3 * BASE_RULES.cardBasePoints;
  let mult = 1;

  const addBase = (amt: number, label: string, note: string, explain: string, sourceRef?: string, opts?: { signed?: boolean; rawLabel?: string }) => {
    base += amt;
    baseItems.push({ label, value: opts?.signed ? signedFmt(amt) : `+${fmt(amt)}`, kind: 'base', note, explain, ...(opts?.rawLabel ? { rawLabel: opts.rawLabel } : {}), ...(sourceRef ? { sourceRef } : {}) });
  };
  const addMult = (factor: number, label: string, note: string, explain: string, sourceRef?: string, rawLabel?: string) => {
    mult *= factor;
    multItems.push({ label, value: `×${fmt(factor)}`, kind: 'mult', note, explain, ...(rawLabel ? { rawLabel } : {}), ...(sourceRef ? { sourceRef } : {}) });
  };

  baseItems.push({
    label: '3 cards', rawLabel: 'Matched Cards', value: fmt(base), kind: 'base',
    note: `Base ${BASE_RULES.cardBasePoints} damage per card`, sourceRef: 'set:cards',
    explain: `Every valid 3-card match starts at ${BASE_RULES.cardBasePoints} base damage per card (= ${fmt(base)}) before card bonuses and multipliers.`,
  });

  if (selectedHolo > 0) {
    const hf = selectedHolo * BASE_RULES.holoCardBonus;
    addBase(hf, selectedHolo === 1 ? 'Holo card' : `${selectedHolo} Holo cards`, `+${BASE_RULES.holoCardBonus} base per selected Holo card`, `Your currently selected Holo card${selectedHolo === 1 ? '' : 's'} add +${fmt(hf)} base damage before multipliers.`, 'bonus:holo', { rawLabel: 'Holo Shine' });
  }
  if (run.bonusDamagePerMatch !== 0) addBase(run.bonusDamagePerMatch, 'Heavy Hitter', 'Workshop upgrade', `Heavy Hitter adds +${fmt(run.bonusDamagePerMatch)} flat base damage to every match.`, 'upgrade:heavy_hitter');
  if ((run.fightBaseDamageBonus ?? 0) !== 0) addBase(run.fightBaseDamageBonus, 'Forged Base', 'Permanent fight base damage', `Permanent fight-long scaling adds +${fmt(run.fightBaseDamageBonus)} base damage to every match for the rest of this battle.`, 'bonus:battle_scaling', { rawLabel: 'Battle Scaling' });
  for (const [srcRef, entry] of Object.entries(run.fightScaling?.baseDamageBySource ?? {})) {
    if (Number.isFinite(entry.amount) && entry.amount !== 0) addBase(entry.amount, entry.label, 'Fight-long base scaling', `${entry.label} permanently adjusts every match by ${signedFmt(entry.amount)} base damage this fight.`, srcRef, { signed: true });
  }

  const sourceInput = { weapons: run.weapons, weaponEvolutions: run.weaponEvolutions ?? [], growth: growthModifiers(run.growth ?? {}), boardLength: run.board.length, blankEvolutionRules: run.blankEvolutionRules };
  const sources = liveSources(sourceInput);
  const sumTuning = (k: string) => sources.reduce((s, x) => s + (x.source.modifiers?.passiveTuning?.[k] ?? 0), 0);
  const tunedPassive = (id: keyof typeof PASSIVE_TUNING, k: string) => ((PASSIVE_TUNING[id] as Record<string, number>)[k] ?? 0) + sumTuning(k);
  const patienceWinMs = patientWindowMsForMods({ 'patience.windowMs': sumTuning('patience.windowMs'), 'patience.msPerTrait': sumTuning('patience.msPerTrait') }, run.attributes?.length ?? 3);

  // Dimension, Holo, Surge multipliers lead the mult list
  const effDim = effectiveDimensions(run), dimMult = dimensionMultiplier(run);
  if (dimMult > 1) {
    const dimLbl = dimensionLabel(run), simpCount = activeSimplifiedTraits(run).length;
    const stormAdded = (run.passive?.stormTier ?? 0) > 0 ? (run.passive?.stormAddedAttrs ?? []) : [];
    const surgeAttr = run.surge?.active ? (run.surge.surgeTrait ?? run.dimension?.surgeTrait ?? null) : null;
    const dimNote = run.surge?.active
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
          ? `Clarity simplified −${plural(simpCount, 'trait')} (÷${dimensionStepMultiplier(effDim, Math.max(1, run.attributes.length))})`
          : `${effDim} active board ${effDim === 1 ? 'trait' : 'traits'} (×2 per trait)`;
    addMult(dimMult, dimLbl, dimNote, `Each extra card trait doubles all damage (×2 per trait): ${traitCountLabel(effDim)} = ×${dimMult.toLocaleString()}.`, 'bonus:dimension', dimLbl);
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
    const holoMult = Math.round((1 + selectedHolo * perHoloMult) * 100) / 100;
    addMult(holoMult, 'Holo', `+${Math.round(perHoloMult * 100) / 100}× per Holo card in match`, `Matching ${selectedHolo} selected Holo card${selectedHolo === 1 ? '' : 's'} multiplies your match by ×${fmt(holoMult)}.`, 'bonus:holo', 'Holo Shine');
  }
  if (surge > 1) addMult(surge, 'Shading Surge', '4-trait Shading Surge multiplier', `Shading Surge is active and multiplies your entire match base damage by ×${fmt(surge)}.`, 'bonus:surge');

  // Single pass over liveSources collecting both base & mult modifiers in exact order
  for (const { key, source } of sources) {
    const m = source.modifiers;
    if (!m) continue;
    const lbl = primedRuleLabel(run, key), ref = primedRuleSourceRef(run, key), ownerWeaponId = ownerWeaponIdForPrimedKey(run, key);
    if (key !== 'growth') {
      if (m.setDamage) addBase(m.setDamage, lbl, ref?.startsWith('evo:') ? 'Active Evolution' : 'Standing weapon bonus', `${lbl} ${m.setDamage < 0 ? 'reduces' : 'adds'} standing base damage ${m.setDamage < 0 ? 'by ' : ''}${signedFmt(m.setDamage)} on every match before multipliers.`, ref, { signed: true });
      const hh = (m.hintHeldDamage ?? 0) * run.stats.hints;
      if (hh > 0) addBase(hh, lbl, `${plural(run.stats.hints, 'hint')} held`, `${lbl} adds +${fmt(hh)} base damage from holding ${plural(run.stats.hints, 'hint')}.`, ref);
      for (const cd of m.conditionalDamage ?? []) {
        if (cd.amount !== 0 && primedConditionsHold(run, cd.when, patienceWinMs, ownerWeaponId)) addBase(cd.amount, lbl, 'Conditional match bonus', `${lbl} currently meets its condition and adjusts base damage by ${signedFmt(cd.amount)} on your next match.`, ref, { signed: true });
      }
      for (const sds of m.setDamagePerScale ?? []) {
        if (!sds.amount || !primedConditionsHold(run, sds.when, patienceWinMs, ownerWeaponId)) continue;
        const cnt = scaleCountForState(run, sds.scale, ownerWeaponId);
        const amt = cnt > 0 ? r1(sds.cap !== undefined ? Math.min(sds.cap, cnt * sds.amount) : cnt * sds.amount) : 0;
        if (amt !== 0) addBase(amt, lbl, `${cnt}× scaling`, `${lbl} scales to ${signedFmt(amt)} base damage on your next match.`, ref, { signed: true });
      }
      for (const ed of m.evoDamage ?? []) {
        if (!primedConditionsHold(run, ed.when, patienceWinMs, ownerWeaponId)) continue;
        const amt = evalEvoFormula(ed.formula, run.evoCounter ?? 0, 'damage', ed.cap);
        if (amt !== 0) addBase(amt, ed.label ?? lbl, `EVO Counter (${run.evoCounter ?? 0})`, `${ed.label ?? lbl} scales off your EVO Counter (${run.evoCounter ?? 0}) for ${signedFmt(amt)} base damage.`, ref, { signed: true });
      }
    }
    for (const cm of m.conditionalMultiplier ?? []) {
      if (cm.multiplier !== 1 && primedConditionsHold(run, cm.when, patienceWinMs, ownerWeaponId)) addMult(cm.multiplier, lbl, 'Conditional match multiplier', `${lbl} currently meets its condition and multiplies your next match by ×${fmt(cm.multiplier)}.`, ref);
    }
    if (key !== 'growth' && m.compoundingMult && Math.abs(m.compoundingMult - 1) >= 0.005) {
      const val = Math.max(0.1, m.compoundingMult);
      addMult(val, lbl, 'Compounding multiplier', `${lbl} multiplies your next match by ×${fmt(val)}.`, ref);
    }
    for (const sms of m.setMultPerScale ?? []) {
      if (!primedConditionsHold(run, sms.when, patienceWinMs, ownerWeaponId)) continue;
      const count = scaleCountForState(run, sms.scale, ownerWeaponId);
      if (count <= 0) continue;
      let factor = sms.mode === 'compounding' ? Math.pow(Math.max(0.01, sms.perUnit), count) : 1 + count * sms.perUnit;
      if (sms.cap !== undefined) factor = Math.min(sms.cap, factor);
      factor = Math.max(0.1, Math.min(BASE_RULES.maxFightMultBucket, Math.round(factor * 1000) / 1000));
      if (Math.abs(factor - 1) >= 0.005) addMult(factor, lbl, `${count}× scaling`, `${lbl} scales to ×${fmt(factor)} on your next match.`, ref);
    }
    for (const em of m.evoMultiplier ?? []) {
      if (!primedConditionsHold(run, em.when, patienceWinMs, ownerWeaponId)) continue;
      const factor = evalEvoFormula(em.formula, run.evoCounter ?? 0, 'mult', em.cap);
      if (Math.abs(factor - 1) >= 0.005) addMult(factor, em.label ?? lbl, `EVO Counter (${run.evoCounter ?? 0})`, `${em.label ?? lbl} scales off your EVO Counter (${run.evoCounter ?? 0}) to multiply your next match by ×${fmt(factor)}.`, ref);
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
    if (hh > 0) addBase(hh, wName, `${plural(run.stats.hints, 'hint')} held`, `${wName} adds +${fmt(hh)} base damage from held hints.`, `weapon:${wId}`);
    if (mods.compoundingMult && Math.abs(mods.compoundingMult - 1) >= 0.005) {
      const factor = Math.max(0.1, Math.min(BASE_RULES.maxFightMultBucket, Math.pow(mods.compoundingMult, track.stacks)));
      addMult(factor, wName, plural(track.stacks, 'scaling stack'), `${wName} has stacked ×${fmt(factor)} compounding match damage (${plural(track.stacks, 'stack')}).`, `weapon:${wId}`);
    }
  }

  // Fighter passives & standing gear (base)
  if (run.passives.includes('scrappy') && run.hearts !== null && run.maxHearts !== null) {
    const missing = Math.max(0, run.maxHearts - run.hearts);
    const dmg = tunedPassive('scrappy', 'scrappy.base') + missing * tunedPassive('scrappy', 'scrappy.perHeart');
    if (dmg > 0) addBase(dmg, 'Scrappy', missing > 0 ? `${missing} missing ♥` : 'baseline bonus', `Scrappy is primed to add +${fmt(dmg)} base damage on your next match${missing > 0 ? ` (${missing} missing ♥)` : ''}.`, 'passive:scrappy');
  }
  const comboWinMs = Math.max(2500, comboWindowFor(run.passives.includes('combo') ? tunedPassive('combo', 'combo.windowMs') : DEFAULT_COMBO_WINDOW_MS, run.attributes?.length ?? 3));
  const comboLive = run.combo > 0 && (run.elapsedMs ?? 0) - (run.lastMatchAtMs ?? 0) <= comboWinMs;
  const comboMax = Math.max(1, tunedPassive('combo', 'combo.max'));
  if (run.passives.includes('combo') && comboLive) {
    const steps = Math.min(run.combo, comboMax), dmg = steps * tunedPassive('combo', 'combo.perStep');
    if (dmg > 0) addBase(dmg, 'Combo', `${steps}-match speed streak`, `Your active ${steps}-match Combo speed streak adds +${fmt(dmg)} base damage if you keep matching quickly.`, 'passive:combo');
  } else if (!run.passives.includes('combo') && (run.bonusCombo ?? 0) > 0 && comboLive) {
    const steps = Math.min(run.bonusCombo!, comboMax);
    if (steps > 0) addBase(steps, 'Combo', plural(steps, 'bonus Combo step'), `Bonus Combo adds +${fmt(steps)} base damage on fast consecutive matches.`, 'passive:combo');
  }
  if ((run.fightScaling?.comboStepDamageBonus ?? 0) > 0) {
    const nextCombo = comboLive ? run.combo + 1 : 1, amt = r1(nextCombo * run.fightScaling!.comboStepDamageBonus!);
    if (amt > 0) addBase(amt, 'Combo Scaling', `${nextCombo} Combo steps`, `Fight-long Combo scaling adds +${fmt(amt)} base damage on your next match.`, 'passive:combo');
  }
  if (run.passive.hotStreak) {
    const hotFlat = Math.max(0, tunedPassive('hot_streak', 'hotStreak.damage'));
    if (hotFlat > 0) addBase(hotFlat, 'Hot Streak', 'Max Combo flat bonus', `Hot Streak is lit at max Combo, adding +${fmt(hotFlat)} base damage before multipliers.`, 'passive:hot_streak');
  }
  if (run.passives.includes('living_monument') && run.passive.turtleSlot !== null) {
    const turtleCard = run.board[run.passive.turtleSlot];
    const dmg = Math.max(0, run.passive.turtleSpotDamage);
    if (turtleCard?.selected && dmg > 0) {
      addBase(dmg, 'Turtle Spot', 'selected on Turtle spot', `Matching the Turtle spot adds +${fmt(dmg)} base damage and grows the spot by +${fmt(Math.max(0, tunedPassive('living_monument', 'cairn.stepDamage') || 10))}.`, 'passive:living_monument');
    }
  }
  if (run.passives.includes('patience') && (run.realElapsedMs ?? run.elapsedMs ?? 0) - (run.lastMatchRealMs ?? run.lastMatchAtMs ?? 0) >= patienceWinMs) {
    const dmg = Math.max(0, tunedPassive('patience', 'patience.damage'));
    if (dmg > 0) addBase(dmg, 'Patience', 'Slow careful match bonus', `Patience is charged and ready to add +${fmt(dmg)} base damage to your next match.`, 'passive:patience');
  }
  if ((run.nextSetBonusDamage ?? 0) > 0) addBase(run.nextSetBonusDamage!, 'Time Surge', 'Untimed Time conversion bonus', `Time gains on untimed levels converted into +${fmt(run.nextSetBonusDamage!)} queued base damage for your next match.`, 'bonus:time_surge');
  if (bargainBase > 0) {
    const copies = Math.max(1, run.weapons.filter((_, i) => effectiveWeaponIdAt(run.weapons, i) === 'devils-bargain').length);
    const missingTotal = (run.hearts !== null && run.maxHearts !== null ? Math.max(0, run.maxHearts - run.hearts) : 0) + copies;
    const dmg = Math.round(missingTotal * (bargainBase + (run.fightScaling?.bargainDamageBonus ?? 0)) * 100) / 100;
    if (dmg > 0) addBase(dmg, "Devil's Bargain", plural(missingTotal, 'missing heart'), `Devil's Bargain adds +${fmt(dmg)} base damage (${plural(missingTotal, 'missing heart')}).`, 'weapon:devils-bargain');
  }
  if (baseSnowStep > 0 && run.gear.snowball > 0) {
    const dmg = Math.round(run.gear.snowball * (baseSnowStep + (run.fightScaling?.snowballStepBonus ?? 0)) * 100) / 100;
    addBase(dmg, 'Snowball', `${run.gear.snowball} matches rolled`, `Snowball has rolled ${run.gear.snowball} match${run.gear.snowball === 1 ? '' : 'es'} for +${fmt(dmg)} base damage.`, 'weapon:snowball');
  }
  if (baseGlassDmg > 0 && !run.gear.glassBroken) {
    const dmg = baseGlassDmg + (run.fightScaling?.glassDamageBonus ?? 0);
    addBase(dmg, 'Glass Sword', 'Unbroken window active', `Glass Sword is still intact and adds +${fmt(dmg)} base damage to your next match.`, 'weapon:glass-sword');
  }
  if (run.surge?.active && SURGE_RULES.flatBonus > 0) addBase(SURGE_RULES.flatBonus, 'Shading Surge', 'Active Surge flat bonus', `Active Shading Surge adds +${fmt(SURGE_RULES.flatBonus)} base damage before its ×${fmt(SURGE_RULES.multiplier)} multiplier.`, 'bonus:surge');
  if (run.timeLeft === null && clockSlowPct > 0 && base > 0) {
    const slowPct = Math.min(CLOCK_SLOW_CAP_PCT, clockSlowPct), dmg = Math.max(1, Math.round(base * (slowPct / 100)));
    addBase(dmg, 'Clock Slow', `+${slowPct}% untimed slow bonus`, `On untimed levels, ${slowPct}% clock slow converts into +${fmt(dmg)} flat base damage before multipliers.`, 'bonus:clock_slow');
  }

  // Primed deterministic flat rules
  for (const kr of liveRules(sourceInput)) {
    const rs = run.ruleState[kr.key];
    if ((kr.rule.maxPerFight !== undefined && (rs?.fightFirings ?? 0) >= kr.rule.maxPerFight) || (kr.rule.maxPerWave !== undefined && (rs?.waveFirings ?? 0) >= kr.rule.maxPerWave) || (kr.rule.maxPerEvo !== undefined && (rs?.evoFirings ?? 0) >= kr.rule.maxPerEvo)) continue;
    if (kr.rule.everyNth !== undefined && kr.rule.everyNth > 1 && ((rs?.matchCount ?? 0) + 1) % kr.rule.everyNth !== 0) continue;
    const ownerWeaponId = ownerWeaponIdForPrimedKey(run, kr.key);
    const note = primedTriggerNote(run, kr.key, kr.rule.trigger, ownerWeaponId, rallyEveryN);
    if (!note || !primedConditionsHold(run, kr.rule.when, patienceWinMs, ownerWeaponId)) continue;
    let ruleFlat = 0;
    for (const e of kr.rule.effects) {
      if (e.do !== 'damage' || e.amount <= 0) continue;
      const times = e.evoCounterKey ? (run.evoCounters?.[e.evoCounterKey] ?? 0) : e.per ? scaleCountForState(run, e.per, ownerWeaponId) : 1;
      if (times <= 0) continue;
      const baseAmt = ownerWeaponId === 'rally-horn' && !kr.key.startsWith('evo:') ? (e.amount + (run.fightScaling?.rallyDamageBonus ?? 0)) * (run.fightScaling?.rallyDamageMult ?? 1) : e.amount;
      ruleFlat += e.cap !== undefined ? Math.min(e.cap, baseAmt * times) : baseAmt * times;
    }
    if (ruleFlat > 0) {
      const lbl = primedRuleLabel(run, kr.key, kr.rule.callout);
      addBase(ruleFlat, lbl, note, `${lbl} is primed to fire on your next match for +${fmt(ruleFlat)} base damage (${note}).`, primedRuleSourceRef(run, kr.key));
    }
  }
  base = Math.max(0, r1(base));

  // Remaining fight-wide multipliers
  for (const b of Object.values(run.fightScaling?.fightMults ?? {})) {
    if (Number.isFinite(b.value) && b.value > 0 && Math.abs(b.value - 1) >= 0.005) addMult(b.value, b.label, b.stacks > 0 ? plural(b.stacks, 'scaling stack') : 'Compounding multiplier', `${b.label} compounds your match damage by ×${fmt(b.value)} for the rest of this battle.`, b.sourceRef);
  }
  const rawRes = run.summitScaling?.resonanceMult ?? 1;
  if (rawRes > 1) {
    const resMult = 1 + (rawRes - 1) * Math.min(1, run.matches / 6);
    if (Math.abs(resMult - 1) >= 0.005) addMult(resMult, 'Summit Resonance', 'Starfall Summit Resonance', `Starfall Summit Resonance multiplies your next match by ×${fmt(resMult)}.`, 'summit:resonance');
  }
  if (earlyPenUntil > 0 && run.manualMatches + 1 <= earlyPenUntil && Math.abs(earlyPenMult - 1) >= 0.005) {
    addMult(earlyPenMult, 'Slow Start', `Matches 1–${earlyPenUntil} drawback`, `Your Scaling Passive starts slower on early matches (×${fmt(earlyPenMult)} through match ${earlyPenUntil}).`);
  }
  const combinedNextSet = Math.min(BASE_RULES.maxNextSetMultiplier, run.nextSetMultiplier * (run.passive.hotStreak ? tunedPassive('hot_streak', 'hotStreak.multiplier') : 1));
  if (combinedNextSet > 1) {
    const hot = run.passive.hotStreak;
    addMult(combinedNextSet, hot ? 'Hot Streak' : 'Next Match', hot ? 'Sly Fox streak ready' : 'Charged for next match', hot ? `Hot Streak is ready to multiply your next match by ×${fmt(combinedNextSet)}.` : `A stored Next-Match multiplier is ready to amplify your next match by ×${fmt(combinedNextSet)}.`, hot ? 'passive:hot_streak' : 'bonus:next_set_boost', hot ? 'Hot Streak' : 'Next-Match Boost');
  }
  if (run.passives.includes('living_monument')) {
    const offMult = Math.min(1, Math.max(0.5, tunedPassive('living_monument', 'cairn.unanchoredMult') || 0.8));
    const turtleSlot = run.passive.turtleSlot;
    const selectedCount = run.board.filter(c => c.selected).length;
    const offSpotSelected = turtleSlot === null || (selectedCount === 3 && !run.board[turtleSlot]?.selected);
    if (offSpotSelected && Math.abs(offMult - 1) >= 0.005) {
      addMult(
        offMult,
        'Off-Spot',
        turtleSlot === null ? 'Turtle spot shattered (−20%)' : 'no Turtle spot in match',
        turtleSlot === null
          ? 'Your Turtle spot shattered, so matches deal 20% less damage for the rest of the fight.'
          : 'Matches without the Turtle spot deal 20% less damage.',
        'passive:living_monument'
      );
    }
  }
  if (run.passives.includes('last_stand') && run.hearts === 1) {
    const lsMult = Math.max(1, tunedPassive('last_stand', 'lastStand.multiplier') || 2);
    if (lsMult > 1) {
      addMult(lsMult, 'Last Stand', 'at 1 heart', `At 1 heart, Last Stand multiplies all your damage by ×${fmt(lsMult)}.`, 'passive:last_stand');
    }
  }

  mult = Math.round(clampMult(mult) * 1000) / 1000;
  const items = [...baseItems, ...multItems];
  return { base, mult, total: Math.round(base * mult), items, summaryLine: items.map((it, idx) => (idx === 0 ? it.label : `${it.value} ${it.label}`)).join(' · ') };
};

interface Props {
  ignition: SetIgnition | null; run?: RunState; enabled: boolean; wide?: boolean; compact?: boolean;
  landSeq?: number; impactMs?: number; guardPress?: boolean; onPress?: () => void;
}

const FlameTongue = memo(function FlameTongue({
  color, offset, delay, active, triggerId = 0,
}: { color: string; offset: number; delay: number; active: boolean; triggerId?: number }) {
  const appActive = useAppActive();
  const running = active && appActive;
  const bob = useSharedValue(0);
  useEffect(() => {
    if (!running) { cancelAnimation(bob); bob.value = 0; return; }
    const t = setTimeout(() => {
      // Crisp 4-flicker blazing burst per big hit, then rests warm at 0 idle RAFs
      bob.value = withRepeat(withSequence(withTiming(1, { duration: MS.quick, easing: EASE.drift }), withTiming(0, { duration: MS.quick + 20, easing: EASE.drift })), 4);
    }, delay);
    return () => { clearTimeout(t); cancelAnimation(bob); };
  }, [running, delay, triggerId, bob]);
  const anim = useAnimatedStyle(() => ({
    opacity: 0.72 + bob.value * 0.28,
    transform: [{ translateY: -bob.value * 2.5 }, { scaleY: 0.85 + bob.value * 0.3 }, { rotate: `${offset > 0 ? 8 : -8}deg` }],
  }));
  return <Animated.View pointerEvents="none" style={[st.flame, { backgroundColor: color, left: `${50 + offset}%` as unknown as number }, anim]} />;
});

const primedRunSignature = (run: RunState | undefined): string => {
  if (!run) return '';
  const pBucket = run.passives.includes('patience') ? Math.floor(((run.realElapsedMs ?? run.elapsedMs ?? 0) - (run.lastMatchRealMs ?? run.lastMatchAtMs ?? 0)) / 1000) : 0;
  const cBucket = run.combo > 0 || (run.bonusCombo ?? 0) > 0 ? Math.floor((run.elapsedMs - run.lastMatchAtMs) / 1000) : 0;
  return [
    run.matches, run.manualMatches, run.combo, run.bonusCombo ?? 0, run.hearts ?? 'n', run.maxHearts ?? 'n',
    run.shields ?? 0, run.waveShields ?? 0, run.nextSetMultiplier, run.nextSetBonusDamage ?? 0, run.board.length,
    run.parry?.phase ?? 'n', run.surge?.active ? 1 : 0, run.attributes.join(','),
    run.simplified ? `${run.simplified.attribute}:${run.simplified.also?.attribute ?? ''}` : '',
    run.passive.stormTier, run.passive.hotStreak ? 1 : 0, run.gear.snowball,
    run.gear.glassBroken ? 1 : 0, run.stats.hints, run.blankEvolutionRules ? 1 : 0, run.timeLeft === null ? 0 : 1, pBucket, cBucket,
  ].join('|');
};

const MultiplierIgnition: React.FC<Props> = memo(function MultiplierIgnition({
  ignition, run, enabled, wide = false, compact = false, landSeq, impactMs = FX_TIMING.flightMs, guardPress = false, onPress,
}) {
  const appActive = useAppActive();
  const sysReduced = useReducedMotion();
  const textScale = useTextScale();
  const animate = enabled && !sysReduced;

  const breakdown = useMemo(() => (ignition ? buildBalatroBreakdown(ignition) : null), [ignition]);
  const hasIgnition = Boolean(ignition);
  const primedSig = !hasIgnition ? primedRunSignature(run) : '';
  const primed = useMemo(
    () => (run && !hasIgnition ? computePrimedEquation(run) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasIgnition, primedSig, run?.weapons, run?.weaponEvolutions, run?.growth, run?.fightScaling, run?.summitScaling, run?.passives]
  );

  const [stepIdx, setStepIdx] = useState(() => (ignition ? 0 : -1));
  const [phase, setPhase] = useState<'primed' | 'tally' | 'settled'>(() => (ignition ? (animate ? 'tally' : 'settled') : 'primed'));
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const slamFnRef = useRef<(() => void) | null>(null);
  const prevLandSeqRef = useRef<number | undefined>(landSeq);
  const impactMsRef = useRef(impactMs);
  impactMsRef.current = impactMs;

  const baseScale = useSharedValue(1), multScale = useSharedValue(1), bonusScale = useSharedValue(1), totalScale = useSharedValue(1);

  useEffect(() => {
    timers.current.forEach(clearTimeout); timers.current = []; slamFnRef.current = null;
    if (!ignition || !breakdown || !animate) {
      setPhase(!ignition || !breakdown ? 'primed' : 'settled');
      setStepIdx(!ignition || !breakdown ? -1 : breakdown.steps.length - 1);
      baseScale.value = 1; multScale.value = 1; bonusScale.value = 1; totalScale.value = 1;
      return;
    }
    const lastIdx = breakdown.steps.length - 1;
    const popValue = (sv: { value: number }) => {
      sv.value = withSequence(
        withTiming(SCALE.pop, { duration: fxMs(Math.round(MS.feedback * 0.55)), easing: EASE.pop }),
        withTiming(1, { duration: fxMs(Math.round(MS.feedback * 0.8)), easing: EASE.ui })
      );
    };
    setPhase('tally'); setStepIdx(0); popValue(baseScale);

    const plannedImpact = Math.max(80, impactMsRef.current), windowMs = Math.max(40, plannedImpact - 32), extraCount = breakdown.steps.length - 1;
    let lastStepDelay = 0;
    for (let i = 1; i < breakdown.steps.length; i++) {
      const step = breakdown.steps[i];
      const rawDelay = Math.min(cascadeDelay(i, STAGGER.item), Math.round((i / extraCount) * windowMs));
      lastStepDelay = Math.max(lastStepDelay, rawDelay);
      timers.current.push(setTimeout(() => {
        setStepIdx(i);
        popValue(step.kind === 'base' ? baseScale : step.kind === 'mult' ? multScale : bonusScale);
        band.cue('multStep', { slot: 0, amount: i });
      }, fxMs(rawDelay)));
    }

    let slammed = false;
    const fireSlam = () => {
      if (slammed) return;
      slammed = true; slamFnRef.current = null; timers.current.forEach(clearTimeout); timers.current = [];
      setStepIdx(lastIdx); setPhase('settled');
      totalScale.value = 0.86;
      totalScale.value = withSequence(withTiming(SCALE.reward, { duration: fxMs(Math.round(MS.feedback * 0.7)), easing: EASE.pop }), withSpring(1, SPRING.lively));
      band.cue('multSlam', { slot: 0, amount: breakdown.heatTier });
    };
    slamFnRef.current = fireSlam;
    timers.current.push(setTimeout(fireSlam, fxMs(landSeq !== undefined ? Math.max(lastStepDelay + 55, plannedImpact + 120) : Math.max(lastStepDelay + 32, plannedImpact))));

    return () => { slamFnRef.current = null; timers.current.forEach(clearTimeout); timers.current = []; cancelAll(baseScale, multScale, bonusScale, totalScale); };
  }, [ignition?.id, breakdown, animate, baseScale, multScale, bonusScale, totalScale]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (landSeq === undefined) { prevLandSeqRef.current = undefined; return; }
    if (prevLandSeqRef.current !== undefined && landSeq !== prevLandSeqRef.current) slamFnRef.current?.();
    prevLandSeqRef.current = landSeq;
  }, [landSeq]);

  const baseAnim = useScaleStyle(baseScale), multAnim = useScaleStyle(multScale), bonusAnim = useScaleStyle(bonusScale), totalAnim = useScaleStyle(totalScale);
  const [eqRowBox, setEqRowBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  if (!breakdown && !primed) return null;

  const showingSet = Boolean(breakdown && (phase !== 'primed' || !primed));
  const activeStep = showingSet && breakdown ? breakdown.steps[Math.max(0, Math.min(stepIdx, breakdown.steps.length - 1))] : null;
  const shownBase = showingSet && breakdown ? (phase === 'tally' && activeStep ? activeStep.baseAfter : breakdown.finalBase) : primed!.base;
  const shownMult = showingSet && breakdown ? (phase === 'tally' && activeStep ? activeStep.multAfter : breakdown.finalMult) : primed!.mult;
  const shownBonus = showingSet && breakdown ? (phase === 'tally' && activeStep ? activeStep.bonusAfter : breakdown.finalBonus) : 0;
  const shownTotal = showingSet && breakdown ? (phase === 'tally' ? Math.round(shownBase * shownMult + shownBonus) : breakdown.finalTotal) : primed!.total;
  const heatTier: HeatTier = showingSet && breakdown ? breakdown.heatTier : 0;
  const isBlazing = animate && phase === 'settled' && heatTier >= 2, isNuclear = animate && phase === 'settled' && heatTier >= 3;
  const isCompactBar = compact || (eqRowBox !== null && eqRowBox.w > 0 && eqRowBox.w < 376);
  const isUltraCompactBar = eqRowBox !== null && eqRowBox.w > 0 && eqRowBox.w < 268;
  const hasFinalBonus = showingSet && !!breakdown && breakdown.finalBonus > 0;
  const isCompactBonus = isCompactBar && hasFinalBonus;
  const tagText = isCompactBar ? (!showingSet ? 'NEXT' : phase === 'tally' ? 'HIT' : 'LAST') : (!showingSet ? 'NEXT HIT' : phase === 'tally' ? 'HIT' : 'LAST HIT');
  const pillValFont = { fontSize: scaleText(isCompactBonus ? 11 : 11.5, textScale) };
  const totalFont = { fontSize: scaleText(isCompactBonus ? 11.5 : 12.5, textScale) };
  const baseA11y = `${showingSet ? (ignition?.math.matchType ? `Last hit (${ignition.math.matchType})` : 'Last hit') : 'Next hit'}: ${fmt(shownTotal)} damage (Base ${fmt(shownBase)} times ${fmt(shownMult)}).`;
  const opStyle = [st.op, !showingSet && st.opPrimed, isCompactBonus && st.opCompactBonus];
  const flames = isNuclear ? [['#38BDF8', -24, 0], ['#FDE047', 0, 70], ['#22D3EE', 22, 130]] as const : [['#FB923C', -24, 0], ['#FACC15', 0, 70], ['#F97316', 22, 130]] as const;
  const heatBarStyle = showingSet && (heatTier === 1 ? st.barHot : heatTier === 2 ? st.barBlazing : heatTier === 3 ? st.barNuclear : null);
  const heatTotalStyle = showingSet && (heatTier === 1 ? st.totalHot : heatTier === 2 ? st.totalBlazing : heatTier === 3 ? st.totalNuclear : null);

  const inner = (
    <View style={[st.bar, !showingSet && st.barPrimed, isCompactBar && st.barCompact, isCompactBonus && st.barCompactBonus, heatBarStyle]}>
      <PaperTextureLayer tone="kraft" opacity={showingSet && heatTier >= 2 ? 0.22 : 0.35} />
      <View pointerEvents="none" style={st.barTopRim} />
      {!showingSet && <View pointerEvents="none" style={st.barPrimedStitch} />}
      <View
        style={[st.eqRow, isCompactBar && st.eqRowCompact, isCompactBonus && st.eqRowCompactBonus]}
        onLayout={e => {
          const { x, y, width: w, height: h } = e.nativeEvent.layout;
          setEqRowBox(prev => (prev && prev.x === x && prev.y === y && prev.w === w && prev.h === h ? prev : { x, y, w, h }));
        }}
      >
        <View style={[st.tagPill, HAS_SVG && st.tagPillChevron, isCompactBar && st.tagPillCompact, isCompactBonus && st.tagPillCompactBonus, !HAS_SVG && phase === 'tally' && st.tagPillLive]}>
          {HAS_SVG && (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width="100%" height="100%" viewBox="0 0 64 24" preserveAspectRatio="none">
                <Polygon points="2,2 55,2 63,12 55,23 2,23" fill="rgba(54, 41, 32, 0.16)" />
                <Polygon points="1,1 54,1 62,12 54,22 1,22" fill={phase === 'tally' ? PAPER.gold : PAPER.cream} stroke={phase === 'tally' ? PAPER.goldEdge : '#BFA377'} strokeWidth={1.6} strokeLinejoin="round" />
              </Svg>
            </View>
          )}
          <Text style={st.tagText} numberOfLines={1}>{tagText}</Text>
        </View>

        <View style={[st.eqMath, isCompactBar && st.eqMathCompact, isCompactBonus && st.eqMathCompactBonus]}>
          <Animated.View style={[st.eqPill, st.basePill, !showingSet && st.primedEqPill, isCompactBar && st.pillCompact, isCompactBonus && st.pillCompactBonus, baseAnim]} testID="score-base-pill">
            {!isUltraCompactBar && <Text style={[st.pillCap, !showingSet && st.primedEqCap]}>BASE</Text>}
            <Text style={[st.pillVal, !showingSet && st.primedEqVal, pillValFont]} numberOfLines={1}>{fmt(shownBase)}</Text>
          </Animated.View>
          <Text style={opStyle}>×</Text>
          <Animated.View style={[st.eqPill, st.multPill, !showingSet && st.primedEqPill, isCompactBar && st.pillCompact, isCompactBonus && st.pillCompactBonus, showingSet && shownMult > 1.01 && st.multPillHot, multAnim]} testID="score-mult-pill">
            {!isUltraCompactBar && <Text style={[st.pillCap, !showingSet && st.primedEqCap]}>MULT</Text>}
            <Text style={[st.pillVal, !showingSet && st.primedEqVal, pillValFont]} numberOfLines={1}>{fmt(shownMult)}×</Text>
          </Animated.View>
          {hasFinalBonus && (
            <>
              <Text style={[...opStyle, shownBonus <= 0 && { opacity: 0.3 }]}>+</Text>
              <Animated.View style={[st.eqPill, st.bonusPill, isCompactBar && st.pillCompact, isCompactBonus && st.pillCompactBonus, shownBonus <= 0 && { opacity: 0.3 }, bonusAnim]} testID="score-bonus-pill">
                <Text style={[st.pillVal, pillValFont]} numberOfLines={1}>{fmt(shownBonus)}</Text>
              </Animated.View>
            </>
          )}
          <Text style={opStyle}>=</Text>
          <Animated.View style={[st.totalWrap, totalAnim]}>
            {isBlazing && flames.map(([c, off, d], i) => <FlameTongue key={i} color={c} offset={off} delay={d} active={isBlazing && appActive} triggerId={ignition?.id} />)}
            <View style={[st.totalBadge, !showingSet && st.totalBadgePrimed, isCompactBar && st.totalBadgeCompact, isCompactBonus && st.totalBadgeCompactBonus, heatTotalStyle]}>
              <Text testID="multiplier-ignition-total" style={[st.totalText, totalFont, showingSet && heatTier >= 2 && { color: '#FFFFFF' }]} numberOfLines={1}>{fmt(shownTotal)}</Text>
              <Text style={[st.totalUnit, { fontSize: scaleText(11, textScale) }, showingSet && heatTier >= 2 && { color: 'rgba(255,255,255,0.92)' }]} numberOfLines={1}>{isCompactBar ? 'dmg' : 'damage'}</Text>
            </View>
          </Animated.View>
        </View>
        {onPress && <View style={[st.infoSpacer, isCompactBonus && st.infoSpacerCompactBonus]} />}
      </View>
    </View>
  );

  return (
    <View style={st.outerWrap}>
      {onPress ? (
        <>
          <TouchableOpacity
            testID="multiplier-ignition"
            onPress={guardPress ? NOOP_PRESS : onPress}
            onLongPress={guardPress ? onPress : undefined}
            delayLongPress={250}
            hitSlop={wide ? { top: 8, bottom: 8, left: 4, right: 4 } : { top: 16, bottom: 0, left: 4, right: 4 }}
            activeOpacity={guardPress ? 1 : 0.85}
            accessibilityRole="button"
            accessibilityLabel={`${baseA11y} ${guardPress ? 'Hold or tap question mark for full damage breakdown.' : 'Tap for full damage breakdown.'}`}
            style={st.wrap}
          >
            {inner}
          </TouchableOpacity>
          <TouchableOpacity
            testID="score-info-dot"
            onPress={onPress}
            hitSlop={wide ? { top: 12, bottom: 12, left: 12, right: 12 } : { top: 20, bottom: 0, left: 12, right: 12 }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Inspect damage breakdown"
            style={[st.infoDot, isCompactBonus && st.infoDotCompactBonus, { top: (eqRowBox?.y ?? 3.5) + ((eqRowBox?.h ?? 22) - (isCompactBonus ? 19 : 21)) / 2, right: eqRowBox?.x ?? 7.5 }]}
          >
            <View pointerEvents="none" style={st.infoDotStitch} />
            <Text style={st.infoText}>?</Text>
          </TouchableOpacity>
        </>
      ) : (
        <View testID="multiplier-ignition" accessibilityLabel={baseA11y} style={st.wrap}>{inner}</View>
      )}
    </View>
  );
}, (prev, next) => {
  if (prev.ignition !== next.ignition || prev.enabled !== next.enabled || prev.wide !== next.wide || prev.compact !== next.compact || prev.landSeq !== next.landSeq || prev.impactMs !== next.impactMs || prev.guardPress !== next.guardPress || prev.onPress !== next.onPress) return false;
  if (next.ignition !== null && prev.ignition !== null) return true;
  if (prev.run === next.run) return true;
  if (!prev.run || !next.run) return false;
  return (
    prev.run.weapons === next.run.weapons && prev.run.weaponEvolutions === next.run.weaponEvolutions &&
    prev.run.growth === next.run.growth && prev.run.fightScaling === next.run.fightScaling &&
    prev.run.summitScaling === next.run.summitScaling && prev.run.passives === next.run.passives &&
    primedRunSignature(prev.run) === primedRunSignature(next.run)
  );
});

const NOOP_PRESS = () => {};

const st = StyleSheet.create({
  outerWrap: { width: '100%', position: 'relative', zIndex: 30 },
  wrap: { width: '100%' },
  bar: { position: 'relative', backgroundColor: '#AC8B5C', borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#8A6A42', borderBottomColor: PAPER.corrugated, paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden', ...PAPER_SHADOW.sm },
  barPrimed: { backgroundColor: PAPER.gold, borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge },
  barTopRim: { position: 'absolute', top: 0, left: 0, right: 0, height: 1.4, backgroundColor: PAPER_RIM.light },
  barPrimedStitch: { position: 'absolute', top: 2, right: 2.5, bottom: 2, left: 2.5, borderRadius: 6.5, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(130, 88, 12, 0.36)' },
  barCompact: { paddingHorizontal: 4 },
  barCompactBonus: { paddingHorizontal: 2.5 },
  barHot: { borderColor: '#B86314', backgroundColor: '#C57B2E' },
  barBlazing: { borderColor: '#15803D', backgroundColor: '#14533C' },
  barNuclear: { borderColor: '#1F6C9C', backgroundColor: '#1E344D' },
  eqRow: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3, minHeight: 23 },
  eqRowCompact: { gap: 2 },
  eqRowCompactBonus: { gap: 1.5 },
  eqMath: { flex: 1, flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, overflow: 'hidden' },
  eqMathCompact: { gap: 2 },
  eqMathCompactBonus: { gap: 1 },
  tagPill: { position: 'relative', minWidth: 54, flexShrink: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.cream, borderRadius: 5, borderWidth: 1.2, borderColor: PAPER.kraftRim, paddingLeft: 5.5, paddingRight: 10, paddingVertical: 2 },
  tagPillChevron: { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0 },
  tagPillCompact: { minWidth: 42, paddingLeft: 4.5, paddingRight: 9 },
  tagPillCompactBonus: { minWidth: 35, paddingLeft: 3.5, paddingRight: 7 },
  tagPillLive: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  tagText: { position: 'relative', zIndex: 2, fontSize: 11, fontWeight: '900', letterSpacing: 0.3, color: INK },
  eqPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 5, borderWidth: 1.25, borderBottomWidth: 2, paddingHorizontal: 5.5, paddingVertical: 1 },
  basePill: { backgroundColor: '#1E6F9A', borderColor: '#134C6B', minWidth: 46 },
  multPill: { backgroundColor: '#6D28D9', borderColor: '#4C1D95', minWidth: 44 },
  multPillHot: { backgroundColor: '#7C3AED', borderColor: '#4C1D95' },
  bonusPill: { backgroundColor: PAPER.terracotta, borderColor: '#8E3E12', paddingHorizontal: 5 },
  pillCompact: { minWidth: 0, paddingHorizontal: 4, gap: 2 },
  pillCompactBonus: { minWidth: 0, paddingHorizontal: 2.5, gap: 1.5 },
  primedEqPill: { backgroundColor: 'transparent', borderWidth: 0, borderBottomWidth: 0, paddingHorizontal: 1.5, minWidth: 0 },
  primedEqCap: { color: '#5C3D12' },
  primedEqVal: { color: INK },
  pillCap: { fontSize: 11, fontWeight: '900', color: 'rgba(255,253,247,0.88)', letterSpacing: 0.25 },
  pillVal: { flexShrink: 1, fontSize: 11.5, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  op: { fontSize: 11.5, fontWeight: '900', color: '#FFFDF7' },
  opCompactBonus: { fontSize: 11 },
  opPrimed: { color: '#5C3D12' },
  totalWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  flame: { position: 'absolute', top: -2.5, width: 6.5, height: 7, borderTopLeftRadius: 5, borderTopRightRadius: 5, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, marginLeft: -3.25 },
  totalBadge: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 3, backgroundColor: PAPER.gold, borderRadius: 6, borderWidth: 1.3, borderBottomWidth: 2.2, borderColor: PAPER.goldEdge, paddingHorizontal: 7, paddingVertical: 1, minWidth: 56 },
  totalBadgeCompact: { minWidth: 0, paddingHorizontal: 5, gap: 2 },
  totalBadgeCompactBonus: { minWidth: 0, paddingHorizontal: 3, gap: 1.5 },
  totalBadgePrimed: { backgroundColor: 'transparent', borderWidth: 0, borderBottomWidth: 0, paddingHorizontal: 2, minWidth: 0 },
  totalHot: { backgroundColor: '#F3B42D' },
  totalBlazing: { backgroundColor: '#15803D', borderColor: PAPER.goldLight },
  totalNuclear: { backgroundColor: '#1E73B8', borderColor: '#9CD8F7' },
  totalText: { flexShrink: 1, fontSize: 12.5, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  totalUnit: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  infoSpacer: { width: 23, flexShrink: 0 },
  infoSpacerCompactBonus: { width: 20 },
  infoDot: { position: 'absolute', zIndex: 2, width: 21, height: 21, borderRadius: 6, backgroundColor: PAPER.cream, borderWidth: 1.35, borderBottomWidth: 2.2, borderColor: '#B89B6E', borderBottomColor: '#8B6B40', alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  infoDotCompactBonus: { width: 19, height: 19 },
  infoDotStitch: { position: 'absolute', top: 2, right: 2, bottom: 2, left: 2, borderRadius: 3.5, borderWidth: 0.9, borderStyle: 'dashed', borderColor: 'rgba(136, 102, 64, 0.55)' },
  infoText: { fontSize: 11, fontWeight: '900', color: INK },
});

export default MultiplierIgnition;
