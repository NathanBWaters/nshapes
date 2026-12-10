/**
 * Live Balatro-Style Score Equation Bar (`MultiplierIgnition`).
 *
 * Docked permanently in the HUD (never covering the card board, zero reflow):
 *   [ NEXT HIT / HIT / LAST HIT ]  [ BASE  19.3 ]  ×  [ MULT  2× ]  =  [  39 damage  ]  ?
 *
 * - Before the first Set: displays your live primed NEXT HIT equation so anyone
 *   joining a Twitch stream understands the build's engine immediately.
 * - When a Set lands: steps through every itemized Base contributor, Multiplier,
 *   and Turn Follow-up using `src/utils/motion.ts` tokens (`MS`, `EASE`, `SPRING`,
 *   `STAGGER`, `cascadeDelay`, `SCALE`) with zero layout shift.
 * - After settling: stays cleanly readable as the persistent LAST HIT equation
 *   until the next Set. Tapping anywhere (or `?`) opens the full itemized
 *   breakdown in `HudInspector` while pausing the clock.
 */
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
import { band } from '@/audio';
import { Polygon, Svg } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PaperTextureLayer } from '@/components/papercraft';
import { COLORS, PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { formatBigNumber } from '@/utils/bigNumber';
import { cascadeDelay, EASE, MS, SCALE, SPRING, STAGGER } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getWeaponEvolution } from '../data/evolutions';
import { PARRY_RULES } from '../data/parry';
import { BASE_RULES, SURGE_RULES } from '../data/rules';
import { evalEvoFormula } from '../data/evoScaling';
import { getArmoryWeapon } from '../data/armory';
import { WEAPON_GROWTH, growthModifiers } from '../data/weaponGrowth';
import { ownerOfEvent } from '../data/weaponGuide';
import {
  activeWeaponEvolutions,
  effectiveWeaponIdAt,
  getScalingPassive,
  getSkillNode,
  liveRules,
  liveSources,
} from '../engine/sources';
import { BASE_PATIENCE_MS, patientWindowMsForMods } from '../engine/passives';
import { CLOCK_SLOW_CAP_PCT } from '../engine/fight';
import {
  activeSimplifiedTraits,
  dimensionLabel,
  dimensionMultiplier,
  effectiveDimensions,
} from '../engine/dimensions';
import { comboWindowFor, DEFAULT_COMBO_WINDOW_MS, PASSIVE_TUNING } from '../data/passives';
import type { Condition, Scale, Trigger } from '../rules/types';
import type { FightLogEntry, FightLogLine, FightLogMathItem, RunEventType, RunState, SetFollowUpItem, SetIgnition } from '../types';
import { INK } from '../ui/theme';
import { fxMs } from './clock';
import { FX_TIMING } from './script';

const HAS_SVG =
  (typeof Svg === 'function' || (typeof Svg === 'object' && Svg !== null)) &&
  (typeof Polygon === 'function' || (typeof Polygon === 'object' && Polygon !== null));

export type HeatTier = 0 | 1 | 2 | 3;

export interface IgnitionStep {
  key: string;
  label: string;
  value: string;
  color: string;
  bg: string;
  kind: 'base' | 'mult' | 'extra';
}

export interface IgnitionPlan {
  steps: IgnitionStep[];
  total: number;
  heatTier: HeatTier;
  show: boolean;
}

export interface TallyStep {
  key: string;
  /** Short readable source name ("Cards", "Heavy Hitter", "Rainbow", "Rally Horn") */
  label: string;
  /** Full un-abbreviated source label for canonical dropdown resolution */
  rawLabel?: string;
  /** Formatted delta ("9", "+3", "×2", "+11") */
  value: string;
  kind: 'base' | 'mult' | 'bonus';
  /** Running equation numbers right after this step fires */
  baseAfter: number;
  multAfter: number;
  bonusAfter: number;
  note?: string;
  /** Canonical source ref (`weapon:<id>`, `evo:<id>`, `node:<id>`, `passive:<id>`, `upgrade:<id>`, `bonus:*`, `set:*`, `fx:*`) */
  sourceRef?: string;
  /** Plain-English 1-sentence summary of what this item did on this match */
  explain?: string;
}

export interface BalatroBreakdown {
  steps: TallyStep[];
  finalBase: number;
  finalMult: number;
  finalBonus: number;
  finalTotal: number;
  heatTier: HeatTier;
  /** Compact single-line summary of the itemized steps */
  receiptLine: string;
}

export interface PrimedEquationItem {
  label: string;
  rawLabel?: string;
  value: string;
  kind: 'base' | 'mult';
  note?: string;
  sourceRef?: string;
  explain?: string;
}

export interface PrimedEquation {
  base: number;
  mult: number;
  total: number;
  items: PrimedEquationItem[];
  summaryLine: string;
}

const fmt = (n: number): string => {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1000) return formatBigNumber(n, { compactFrom: 1000 });
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? rounded.toLocaleString() : rounded.toFixed(1);
};

/** Signed flat delta with crisp typographic minus (`−2`, `+16`, never `+−2`). */
const signedFmt = (n: number): string => (n >= 0 ? `+${fmt(n)}` : `−${fmt(Math.abs(n))}`);

export const heatTierFor = (total: number): HeatTier =>
  total >= 200 ? 3 : total >= 60 ? 2 : total >= 20 ? 1 : 0;

/** Compact label helper so receipts read cleanly at 320px/375px phone widths. */
const shortLabel = (label: string): string => {
  if (/^\d+D\b/i.test(label)) return label;
  const lower = label.toLowerCase();
  if (lower === 'rainbow strike') return 'Rainbow';
  if (lower.includes('perfect parry')) return 'Perfect Parry';
  if (lower.includes('counter parry')) return 'Parry';
  if (lower.includes('stagger')) return 'Stagger';
  if (lower.includes('holo')) return 'Holo';
  if (lower.includes('synergy')) return 'Synergy';
  if (lower.includes('active evolution') || lower.includes('evolved')) return 'Evolved';
  if (lower.includes('hot streak')) return 'Hot Streak';
  if (lower.includes('next-set') || lower.includes('next-match')) return 'Charged';
  if (lower.includes('surge')) return 'Surge';
  if (lower.includes('purity')) return 'Purity';
  if (lower.includes('traps')) return 'Traps';
  return label;
};

/**
 * Legacy-compatible flat step plan builder (preserved for existing unit tests & callers).
 */
export const buildIgnitionPlan = (ignition: SetIgnition): IgnitionPlan => {
  const m = ignition.math;
  const collateral = Object.values(m.collateral).reduce((s, n) => s + (n ?? 0), 0);
  const preSurgeBase = m.cards + collateral;
  const surge = m.surgeMultiplier && m.surgeMultiplier > 1 ? m.surgeMultiplier : 1;
  // Wave 1 unified Shading Surge ×5 directly inside multItems (add-first, multiply-second);
  // only emit the legacy pre-flat SURGE/GEAR split for older logs that omit Surge from multItems.
  const surgeInMult = (m.multItems ?? []).some(it => it.label.toLowerCase().includes('surge'));
  const legacyPreSurge = !surgeInMult && surge > 1 ? surge : 1;
  const baseWithFlat = Math.max(0, Math.round((preSurgeBase + m.flatBonus) * 10) / 10);
  const steps: IgnitionStep[] = [
    {
      key: 'base',
      label: m.flatBonus > 0 ? 'BASE' : 'MATCH',
      value: fmt(legacyPreSurge > 1 ? preSurgeBase : baseWithFlat),
      color: INK,
      bg: COLORS.canvasWhite,
      kind: 'base',
    },
  ];

  if (legacyPreSurge > 1) {
    steps.push({ key: 'surge', label: 'SURGE', value: `×${fmt(legacyPreSurge)}`, color: '#FFFFFF', bg: '#DB2777', kind: 'mult' });
    if (m.flatBonus !== 0) {
      steps.push({
        key: 'flat',
        label: 'GEAR',
        value: signedFmt(m.flatBonus),
        color: m.flatBonus < 0 ? '#B45309' : INK,
        bg: '#FEF3C7',
        kind: 'extra',
      });
    }
  }

  let sawHolo = false;
  let sawEvo = false;
  for (let i = 0; i < (m.multItems?.length ?? 0); i++) {
    const item = m.multItems![i];
    if (Math.abs(item.amount - 1) < 0.005) continue;
    const lower = item.label.toLowerCase();
    let short = item.label.toUpperCase();
    let bg = '#EA580C';
    let color = '#FFFFFF';
    if (item.sourceRef === 'bonus:dimension' || /^\d+d\b/i.test(lower)) {
      short = item.label.toUpperCase();
      bg = lower.includes('surge') ? '#DB2777' : '#4F46E5';
    }
    else if (lower.includes('surge')) { short = 'SURGE'; bg = '#DB2777'; }
    else if (lower.includes('holo')) { short = 'HOLO'; bg = '#7C3AED'; sawHolo = true; }
    else if (lower.includes('rainbow')) { short = 'RAINBOW'; bg = '#D97706'; }
    else if (lower.includes('perfect parry')) { short = 'PERFECT PARRY'; bg = COLORS.actionYellow; color = INK; }
    else if (lower.includes('parry')) { short = 'PARRY'; bg = '#0F766E'; }
    else if (lower.includes('stagger')) { short = 'STAGGER'; bg = '#0D9488'; }
    else if (lower.includes('evolution') || lower.includes('evolved')) { short = 'EVOLVED'; bg = '#C2410C'; sawEvo = true; }
    else if (lower.includes('hot streak')) { short = 'STREAK'; bg = '#EA580C'; }
    else if (lower.includes('shell game')) { short = 'SHELL GAME'; bg = '#7C3AED'; }
    else if (lower.length > 12) short = item.label.slice(0, 10).toUpperCase();
    steps.push({ key: `m-${i}`, label: short, value: `×${fmt(item.amount)}`, color, bg, kind: 'mult' });
  }

  if (!sawHolo && m.holoMultiplier && m.holoMultiplier > 1.01) {
    steps.push({ key: 'holo', label: 'HOLO', value: `×${fmt(m.holoMultiplier)}`, color: '#FFFFFF', bg: '#7C3AED', kind: 'mult' });
  }
  if (!sawEvo && m.activeEvoMultiplier && m.activeEvoMultiplier > 1.01) {
    steps.push({ key: 'evo', label: 'EVOLVED', value: `×${fmt(m.activeEvoMultiplier)}`, color: '#FFFFFF', bg: '#C2410C', kind: 'mult' });
  }

  if (m.extra > 0) {
    steps.push({ key: 'extra', label: 'BONUS', value: `+${fmt(m.extra)}`, color: '#FFFFFF', bg: '#0D9488', kind: 'extra' });
  }

  const total = Math.round(ignition.turnDamage ?? m.hit);
  const heatTier = heatTierFor(total);
  const show = steps.length >= 2 || total >= 10;
  return { steps: steps.slice(0, 6), total, heatTier, show };
};

/**
 * Pure Balatro tally builder: turns an engine `SetIgnition` into exact running
 * `BASE × MULT (+ BONUS) = TOTAL` steps so every single point is accounted for.
 */
export const buildBalatroBreakdown = (ignition: SetIgnition): BalatroBreakdown => {
  const m = ignition.math;
  const surge = m.surgeMultiplier && m.surgeMultiplier > 1 ? m.surgeMultiplier : 1;
  // Unified logs put Shading Surge ×5 directly in multItems (applied after all additions);
  // legacy saved logs applied surgeMultiplier only to cards + collateral before flatBonus.
  const surgeInMult = (m.multItems ?? []).some(it => it.label.toLowerCase().includes('surge'));
  const legacyPreSurge = !surgeInMult && surge > 1 ? surge : 1;

  const steps: TallyStep[] = [];
  let base = m.cards * legacyPreSurge;
  let mult = 1;
  let bonus = 0;

  // 1. Opening Set Cards (including Power/Charged/Holo card points, or legacy pre-flat Surge)
  const cardCount = m.cardCount ?? 3;
  const baseCards = m.baseCards ?? Math.min(m.cards, cardCount * BASE_RULES.cardBasePoints);
  const perCard = cardCount > 0 ? baseCards / cardCount : BASE_RULES.cardBasePoints;
  const cardBonus = m.cardBonus ?? Math.max(0, m.cards - baseCards);
  const cardLabel = legacyPreSurge > 1
    ? `Cards ${fmt(m.cards)} ×${fmt(legacyPreSurge)} Surge`
    : cardBonus > 0
      ? `Cards ${fmt(baseCards)} (+${fmt(cardBonus)})`
      : `${cardCount} Cards`;
  const cardExplainParts = [
    `You matched ${cardCount} cards (${fmt(perCard)} base damage each = ${fmt(baseCards)}).`,
  ];
  if (cardBonus > 0) {
    cardExplainParts.push(
      `Card bonuses added +${fmt(cardBonus)}${m.cardBonusNote ? ` (${m.cardBonusNote})` : ''} for ${fmt(m.cards)} total from cards.`
    );
  }
  if (legacyPreSurge > 1) {
    cardExplainParts.push(`Shading Surge multiplied your matched cards by ×${fmt(legacyPreSurge)} (= ${fmt(base)}).`);
  }
  const matchNote = m.matchType
    ? m.cardBonusNote
      ? `${m.matchType} · ${m.cardBonusNote}`
      : m.matchType
    : (m.cardBonusNote ?? `${cardCount} matched cards`);
  steps.push({
    key: 'cards',
    label: cardLabel,
    rawLabel: cardBonus > 0 ? 'Power & Holo Cards' : 'Matched Cards',
    value: fmt(base),
    kind: 'base',
    baseAfter: base,
    multAfter: mult,
    bonusAfter: bonus,
    note: matchNote,
    sourceRef: cardBonus > 0 ? 'set:card_bonus' : 'set:cards',
    explain: m.matchType ? `${m.matchType}! ${cardExplainParts.join(' ')}` : cardExplainParts.join(' '),
  });

  // 2. Collateral cards destroyed with the Set (Blast / Laser / Ricochet / Fire / Link)
  const collLabels: [keyof typeof m.collateral, string, string][] = [
    ['explosion', 'Blast', 'fx:blast'],
    ['laser', 'Laser', 'fx:laser'],
    ['ricochet', 'Ricochet', 'fx:ricochet'],
    ['fire', 'Burn', 'fx:burn'],
    ['connected', 'Link', 'fx:link'],
  ];
  for (const [key, label, ref] of collLabels) {
    const raw = m.collateral[key] ?? 0;
    if (raw <= 0) continue;
    const add = raw * legacyPreSurge;
    base += add;
    steps.push({
      key: `col-${key}`,
      label,
      rawLabel: label,
      value: `+${fmt(add)}`,
      kind: 'base',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'collateral cards',
      sourceRef: ref,
      explain: `Extra board cards destroyed by ${label} folded +${fmt(add)} base damage into this match before multipliers.`,
    });
  }

  // 3. Every itemized flat contributor (Piñata, Purity, Traps, Heavy Hitter, Weapons, Passives, Active Evolution, Growth)
  if (m.flatItems && m.flatItems.length > 0) {
    for (let i = 0; i < m.flatItems.length; i++) {
      const item = m.flatItems[i];
      if (item.amount === 0) continue;
      base += item.amount;
      const signedVal = signedFmt(item.amount);
      steps.push({
        key: `flat-${i}`,
        label: shortLabel(item.label),
        rawLabel: item.label,
        value: signedVal,
        kind: 'base',
        baseAfter: Math.max(0, Math.round(base * 10) / 10),
        multAfter: mult,
        bonusAfter: bonus,
        note: item.note,
        ...(item.sourceRef ? { sourceRef: item.sourceRef } : {}),
        explain:
          item.amount < 0
            ? `${item.label} reduced base damage by ${signedVal} before multipliers${item.note ? ` (${item.note})` : ''}.`
            : `${item.label} added ${signedVal} base damage before multipliers${item.note ? ` (${item.note})` : ''}.`,
      });
    }
    base = Math.max(0, base);
  } else if (m.flatBonus !== 0) {
    base = Math.max(0, base + m.flatBonus);
    const signedVal = signedFmt(m.flatBonus);
    steps.push({
      key: 'flat-0',
      label: 'Gear',
      rawLabel: 'Match Bonuses',
      value: signedVal,
      kind: 'base',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'per-match bonuses',
      sourceRef: 'bonus:flat',
      explain:
        m.flatBonus < 0
          ? `Per-match adjustments from your weapons, skills, passives, and upgrades changed base damage by ${signedVal} before multipliers.`
          : `Flat per-match bonuses from your weapons, skills, passives, and upgrades added ${signedVal} base damage before multipliers.`,
    });
  }

  // 4. Every itemized multiplier (Holo, Active Evolution, Rainbow, Parry, Stagger, Hot Streak, etc.)
  let sawHoloMult = false;
  let sawEvoMult = false;
  for (let i = 0; i < (m.multItems?.length ?? 0); i++) {
    const item = m.multItems![i];
    if (Math.abs(item.amount - 1) < 0.005) continue;
    const lower = item.label.toLowerCase();
    if (lower.includes('holo')) sawHoloMult = true;
    if (lower.includes('evolution') || lower.includes('evolved')) sawEvoMult = true;
    mult = Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, mult * item.amount));
    steps.push({
      key: `mult-${i}`,
      label: shortLabel(item.label),
      rawLabel: item.label,
      value: `×${fmt(item.amount)}`,
      kind: 'mult',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: item.note,
      ...(item.sourceRef ? { sourceRef: item.sourceRef } : {}),
      explain: `${item.label} multiplied this match by ×${fmt(item.amount)}${item.note ? ` (${item.note})` : ''}.`,
    });
  }

  // Fallback for direct holoMultiplier / activeEvoMultiplier fields if not itemized in multItems
  if (!sawHoloMult && m.holoMultiplier && m.holoMultiplier > 1.01) {
    mult = Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, mult * m.holoMultiplier));
    steps.push({
      key: 'mult-holo',
      label: 'Holo',
      rawLabel: 'Holo Shine',
      value: `×${fmt(m.holoMultiplier)}`,
      kind: 'mult',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'Holo card multiplier (+0.2× each)',
      sourceRef: 'bonus:holo',
      explain: `Holo cards in this match multiplied your base damage by ×${fmt(m.holoMultiplier)}.`,
    });
  }
  if (!sawEvoMult && m.activeEvoMultiplier && m.activeEvoMultiplier > 1.01) {
    mult = Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, mult * m.activeEvoMultiplier));
    steps.push({
      key: 'mult-evo',
      label: 'Evolved',
      rawLabel: 'Active Evolution',
      value: `×${fmt(m.activeEvoMultiplier)}`,
      kind: 'mult',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'Active Evolution additive multiplier',
      sourceRef: 'bonus:mult',
      explain: `Active Weapon Evolutions multiplied this match by ×${fmt(m.activeEvoMultiplier)}.`,
    });
  }
  mult = Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, mult));

  // 5. Post-mult extra Set damage (Purity chain, Traps defused, Ignition Bursts)
  if (m.extraItems && m.extraItems.length > 0) {
    for (let i = 0; i < m.extraItems.length; i++) {
      const item = m.extraItems[i];
      if (item.amount === 0) continue;
      const amt = Math.round(item.amount * 10) / 10;
      bonus += amt;
      steps.push({
        key: `extra-${i}`,
        label: shortLabel(item.label),
        rawLabel: item.label,
        value: `+${fmt(amt)}`,
        kind: 'bonus',
        baseAfter: base,
        multAfter: mult,
        bonusAfter: bonus,
        note: item.note,
        ...(item.sourceRef ? { sourceRef: item.sourceRef } : {}),
        explain: `${item.label} added +${fmt(amt)} bonus damage after match multipliers${item.note ? ` (${item.note})` : ''}.`,
      });
    }
  } else if (m.extra > 0) {
    const amt = Math.round(m.extra * 10) / 10;
    bonus += amt;
    steps.push({
      key: 'extra-0',
      label: 'Purity & traps',
      rawLabel: 'Purity Chain',
      value: `+${fmt(amt)}`,
      kind: 'bonus',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'post-multiplier bonus',
      sourceRef: 'bonus:purity',
      explain: `Purity chain and trap-clearing effects added +${fmt(amt)} damage after match multipliers.`,
    });
  }

  // 7. Follow-up damage lines fired during the same turn (Rally Horn, Echo Match, Piñata, Blast rules, etc.)
  for (let i = 0; i < (ignition.followUps?.length ?? 0); i++) {
    const f = ignition.followUps![i];
    if (f.amount <= 0) continue;
    bonus += f.amount;
    steps.push({
      key: `fu-${i}`,
      label: shortLabel(f.label),
      rawLabel: f.label,
      value: `+${fmt(f.amount)}`,
      kind: 'bonus',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'triggered follow-up',
      ...(f.sourceRef ? { sourceRef: f.sourceRef } : {}),
      explain: `${f.label} fired right after this match for +${fmt(f.amount)} follow-up damage.`,
    });
  }

  const finalTotal = Math.round(ignition.turnDamage ?? m.hit);
  const receiptLine = steps
    .map(s => (s.key === 'cards' ? s.label : `${s.value} ${s.label}`))
    .join(' · ');

  return {
    steps,
    finalBase: Math.round(base * 10) / 10,
    finalMult: Math.round(mult * 1000) / 1000,
    finalBonus: Math.round(bonus * 10) / 10,
    finalTotal,
    heatTier: heatTierFor(finalTotal),
    receiptLine,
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
]);

const isPrimarySetHitLine = (line: FightLogLine): boolean =>
  !line.text && (line.type === 'hit' || line.type === 'rainbow' || line.type === 'surge_hit');

/**
 * Reconstruct a `SetIgnition` from any historical `FightLogEntry` (`kind === 'set'`)
 * so FightReplay and live HudInspector share the exact same `buildBalatroBreakdown` math
 * (including follow-up damage lines and legacy saved log recovery).
 */
export const ignitionFromLogEntry = (
  entry: FightLogEntry,
  held: readonly string[] = [],
  foeName = ''
): SetIgnition | null => {
  if (entry.kind !== 'set' || !entry.set) return null;
  const m = entry.set;
  let math = m;

  // Recover itemized flat items for legacy logs saved before `flatItems` existed
  if ((!m.flatItems || m.flatItems.length === 0) && m.flatBonus !== 0) {
    const recovered: FightLogMathItem[] = [];
    let accounted = 0;
    if (m.synergyBonus && m.synergyBonus > 0) {
      accounted += m.synergyBonus;
      recovered.push({
        label: 'Synergy Graph hooks',
        amount: m.synergyBonus,
        note: 'cross-weapon Synergy scaling',
        sourceRef: 'bonus:synergy',
      });
    }
    for (const l of entry.lines) {
      const isMultRule = l.type === 'rule' && (l.text?.includes('×') ?? false);
      if (l.type === 'rule' && l.amount !== undefined && !isMultRule && Number.isFinite(l.amount) && l.amount !== 0) {
        const clean = (l.text ?? 'Rule bonus').replace(/!$/, '');
        const owner = !l.sourceRef ? ownerOfEvent(l.type, l.text, held) : null;
        const sourceRef = l.sourceRef ?? (owner ? `weapon:${owner}` : undefined);
        accounted += l.amount;
        recovered.push({
          label: clean,
          amount: l.amount,
          ...(sourceRef ? { sourceRef } : {}),
        });
      } else if (l.type === 'grudge_release' && l.amount) {
        accounted += l.amount;
        recovered.push({ label: 'Grudge', amount: l.amount, note: 'stored mistakes released', sourceRef: 'passive:grudge' });
      } else if (l.type === 'patience' && l.amount) {
        accounted += l.amount;
        recovered.push({ label: 'Patience', amount: l.amount, note: 'slow careful match bonus', sourceRef: 'passive:patience' });
      }
    }
    const rem = Math.round((m.flatBonus - accounted) * 10) / 10;
    if (Math.abs(rem) >= 0.1) {
      recovered.push({
        label: recovered.length > 0 ? 'Other per-match bonuses' : 'Per-match bonuses',
        amount: rem,
        note: 'standing gear & skill bonuses',
        sourceRef: 'bonus:flat',
      });
    }
    if (recovered.length > 0) {
      math = { ...m, flatItems: recovered };
    }
  }

  // Extract follow-up damage lines fired during the same turn (exact parity with `finalizeTurnIgnition`)
  const followUps: SetFollowUpItem[] = [];
  let skippedPrimary = false;
  for (const line of entry.lines) {
    if (!skippedPrimary && isPrimarySetHitLine(line)) {
      skippedPrimary = true;
      continue;
    }
    const amt = line.amount ?? 0;
    if (!FOLLOW_UP_DAMAGE_LINE_TYPES.has(line.type) || amt <= 0) continue;
    const owner = line.sourceRef?.startsWith('weapon:')
      ? line.sourceRef.slice(7)
      : ownerOfEvent(line.type, line.text, held) ?? undefined;
    const label =
      line.source ??
      line.text ??
      (line.type === 'pinata_break'
        ? 'Piñata'
        : line.type === 'blast'
          ? 'Explosion'
          : line.type === 'laser'
            ? 'Laser'
            : line.type === 'ricochet'
              ? 'Ricochet'
              : line.type === 'board_wipe'
                ? 'Board Wipe'
                : line.type === 'links_snapped'
                  ? 'Linked Cards'
                  : 'Bonus hit');
    const sourceRef =
      line.sourceRef ??
      (owner
        ? `weapon:${owner}`
        : line.type === 'blast'
          ? 'fx:blast'
          : line.type === 'laser'
            ? 'fx:laser'
            : line.type === 'ricochet'
              ? 'fx:ricochet'
              : line.type === 'board_wipe'
                ? 'fx:board_wipe'
                : line.type === 'links_snapped'
                  ? 'fx:link'
                  : 'fx:triggered');
    followUps.push({
      label,
      amount: Math.round(amt * 10) / 10,
      sourceRef,
    });
  }

  return {
    id: Math.max(1, Math.round(entry.t)),
    math,
    ...(followUps.length > 0 ? { followUps } : {}),
    turnDamage: entry.damage,
    lethal: entry.foeHp <= 0,
    isBossOrElite: false,
    foeName,
  };
};

const ordinal = (n: number): string => {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
};

const ownerWeaponIdForPrimedKey = (run: RunState, key: string): string | undefined => {
  const base = key.split('#')[0];
  if (base.startsWith('evo:')) return getWeaponEvolution(base.slice(4))?.weaponId;
  const rightSlot = /^w(\d+):([^:]+):right$/.exec(base);
  if (rightSlot) return rightSlot[2];
  const slot = /^w(\d+):([^:]+)/.exec(base);
  if (slot) return effectiveWeaponIdAt(run.weapons, Number(slot[1])) || slot[2];
  if (base.startsWith('weapon:')) return base.slice(7);
  return undefined;
};

const scaleCountForState = (run: RunState, per: Scale, ownerWeaponId?: string): number => {
  switch (per) {
    case 'missingHeart': return run.hearts !== null && run.maxHearts !== null ? Math.max(0, run.maxHearts - run.hearts) : 0;
    case 'maxHearts': return run.maxHearts ?? 0;
    case 'shields': return (run.shields ?? 0) + (run.waveShields ?? 0);
    case 'grace': return run.stats.graces;
    case 'grudgeReleased': return run.passive.grudge;
    case 'tightropeStreak': return run.tightropeStreak ?? 0;
    case 'cardsAbove12': return Math.max(0, run.board.length - 12);
    case 'slotsBelow12': return Math.max(0, 12 - run.board.length);
    case 'coinsDiv5': return Math.floor((run.coins ?? 0) / 5);
    case 'coinsDiv10': return Math.floor((run.coins ?? 0) / 10);
    case 'orangeOnBoard': return run.board.filter(c => c.color === 'red').length;
    case 'banishedColors': return 0;
    case 'cairnTier': return run.board.reduce((mx, c) => Math.max(mx, c.cairnTier ?? 0), 0);
    case 'harmony': return run.passive.hareHarmony ?? 0;
    case 'heldHints': return run.stats.hints;
    case 'setsPlayed': return run.matches;
    case 'manualSets': return run.manualMatches;
    case 'cleanStreak': return run.cleanStreak;
    case 'activeEvos': return activeWeaponEvolutions(run.weaponEvolutions ?? []).length;
    case 'totalEvoTiers':
      return (run.weaponEvolutions ?? []).reduce(
        (sum, e) => sum + (e.phase === 'active' ? (e.ascensionTier ?? 1) : 0),
        0
      );
    case 'ownEvoTier': {
      if (!ownerWeaponId) return 0;
      const own = (run.weaponEvolutions ?? []).find(e => e.weaponId === ownerWeaponId && e.phase === 'active');
      return own ? (own.ascensionTier ?? 1) : 0;
    }
    case 'totalSlotPower': return (run.slotBonus ?? []).reduce((sum, v) => sum + v, 0);
    case 'totalGrowthStacks':
      return Object.values(run.growth ?? {}).reduce((sum, g) => sum + (g?.stacks ?? 0), 0);
    case 'holoOnBoard': return run.board.filter(c => c.holo).length;
    case 'activeLinks': return run.connections.length;
    case 'markedOnBoard': return run.board.filter(c => Boolean(c.marked || c.magnet || c.bounty || c.chest || c.doubler || c.hot)).length;
    case 'stickyOnBoard': return run.board.filter(c => (c.health ?? 1) > 1).length;
    case 'hazardsOnBoard':
      return run.board.filter(
        c => Boolean(c.isDud || c.isFaceDown || c.hasBomb || c.hasCountdown || c.snare || c.thornAt !== undefined || c.fuseAt !== undefined || c.cursedUntil !== undefined)
      ).length;
    case 'parriesLanded': return run.parriesLanded ?? 0;
    case 'boardWipes': return run.fightMetrics?.boardWipes ?? 0;
    case 'cardsBurned': return run.fightMetrics?.cardsBurned ?? 0;
    case 'echoesFired': return run.fightMetrics?.echoes ?? 0;
    case 'trapsDefused': return run.trapsDefused ?? 0;
    case 'totalBlasts': return run.explosionsTriggered ?? 0;
    case 'overheals': return run.fightMetrics?.overheals ?? 0;
    case 'coinsEarned': return Math.floor((run.coinsEarnedThisFight ?? 0) / 10);
    case 'evoCounter': return run.evoCounter ?? 0;
    case 'evoCounterSq': {
      const e = run.evoCounter ?? 0;
      return e * e;
    }
    case 'evoCounterCube': {
      const e = run.evoCounter ?? 0;
      return e * e * e;
    }
    case 'evoCounterPow2': {
      const e = run.evoCounter ?? 0;
      return e > 0 ? Math.min(1_000_000_000, Math.pow(2, Math.min(e, 30))) : 0;
    }
    case 'evoCounterPow3': {
      const e = run.evoCounter ?? 0;
      return e > 0 ? Math.min(1_000_000_000, Math.pow(3, Math.min(e, 20))) : 0;
    }
  }
};

const tunedPassiveFromSources = (
  sources: ReturnType<typeof liveSources>,
  id: keyof typeof PASSIVE_TUNING,
  key: string
): number => {
  const baseVal = (PASSIVE_TUNING[id] as Record<string, number>)[key] ?? 0;
  return baseVal + sources.reduce((s, x) => s + (x.source.modifiers?.passiveTuning?.[key] ?? 0), 0);
};

const patientWindowMsFromSources = (
  run: RunState,
  sources: ReturnType<typeof liveSources>
): number =>
  patientWindowMsForMods(
    {
      'patience.windowMs': sources.reduce((s, x) => s + (x.source.modifiers?.passiveTuning?.['patience.windowMs'] ?? 0), 0),
      'patience.msPerTrait': sources.reduce((s, x) => s + (x.source.modifiers?.passiveTuning?.['patience.msPerTrait'] ?? 0), 0),
    },
    run.attributes?.length ?? 3
  );

const primedConditionsHold = (
  run: RunState,
  when: Condition[] | undefined,
  patienceWinMs = BASE_PATIENCE_MS,
  ownerWeaponId?: string
): boolean => {
  if (!when?.length) return true;
  const activeEvos = activeWeaponEvolutions(run.weaponEvolutions ?? []);
  const sinceReal = (run.realElapsedMs ?? run.elapsedMs ?? 0) - (run.lastMatchRealMs ?? run.lastMatchAtMs ?? 0);
  return when.every(c => {
    switch (c.kind) {
      case 'heartsAtMost': return run.hearts !== null && run.hearts <= c.n;
      case 'heartsAtLeast': return run.hearts !== null && run.hearts >= c.n;
      case 'heartsAbove': return run.hearts !== null && run.hearts > c.n;
      case 'missingHeartsAtLeast':
        return run.hearts !== null && run.maxHearts !== null && run.maxHearts - run.hearts >= c.n;
      case 'heartsFull': return run.hearts !== null && run.maxHearts !== null && run.hearts >= run.maxHearts;
      case 'hasShield': return (run.shields ?? 0) + (run.waveShields ?? 0) > 0;
      case 'fullHpAndShield':
        return (
          run.hearts !== null &&
          run.maxHearts !== null &&
          run.hearts >= run.maxHearts &&
          (run.shields ?? 0) + (run.waveShields ?? 0) > 0
        );
      case 'comboAtLeast': return run.combo >= c.n;
      case 'evolutionActive': return activeEvos.length > 0;
      case 'boardAtLeast': return run.board.length >= c.n;
      case 'boardAtMost': return run.board.length <= c.n;
      case 'frozen': return run.frozenMs > 0;
      case 'patient': return sinceReal >= patienceWinMs;
      case 'shadingActive':
        return (
          Boolean(run.attributes?.includes('shading')) ||
          Boolean(run.surge?.active) ||
          Boolean(run.shadingOverrideUntilMs && run.shadingOverrideUntilMs > (run.elapsedMs ?? 0))
        );
      case 'setsPlayedAtLeast':
        return run.matches >= c.n;
      case 'cleanStreakAtLeast':
        return run.cleanStreak >= c.n;
      case 'activeEvosAtLeast':
        return activeEvos.length >= c.n;
      case 'evoCounterAtLeast':
        return (run.evoCounter ?? 0) >= c.n;
      case 'evoCounterAtMost':
        return (run.evoCounter ?? 0) <= c.n;
      case 'evoAscensionAtLeast': {
        if (c.ownOnly && ownerWeaponId) {
          const own = activeEvos.find(e => e.weaponId === ownerWeaponId);
          return Boolean(own && (own.ascensionTier ?? 1) >= c.tier);
        }
        return activeEvos.some(e => (e.ascensionTier ?? 1) >= c.tier);
      }
      case 'fightMultAtLeast': {
        let prod = 1;
        for (const b of Object.values(run.fightScaling?.fightMults ?? {})) {
          if (Number.isFinite(b.value) && b.value > 0) prod *= b.value;
        }
        return prod >= c.mult;
      }
      case 'synergyAtLeast':
        return (run.synergy?.[c.attr] ?? 0) >= c.n;
      case 'blindChainAtLeast':
        return (run.passive.platypusBlindChain ?? 0) >= c.n;
      // Depends on the exact cards picked in the next match — don't promise in NEXT
      case 'veiledInSetAtLeast':
        return false;
      // Chance, Rainbow, Hinted, and timing depend on the exact Set played — don't promise them in NEXT
      default: return false;
    }
  });
};

const primedTriggerNote = (
  run: RunState,
  key: string,
  t: Trigger,
  ownerWeaponId?: string,
  rallyEveryN?: number
): string | null => {
  if (t.on === 'firstSetOfWave') return run.setsThisWave === 0 ? 'Wave opener primed' : null;
  if (t.on === 'everyNthSet') {
    const n = ownerWeaponId === 'rally-horn' && rallyEveryN !== undefined ? rallyEveryN : t.n;
    const nextManual = run.manualMatches + 1;
    return n > 0 && nextManual % n === 0
      ? `Match #${nextManual} (every ${ordinal(n)} match) primed`
      : null;
  }
  if (t.on === 'setsWithin') {
    const times = (run.ruleState[key]?.times ?? []).filter(x => run.elapsedMs - x <= t.withinMs);
    return times.length >= t.count - 1 ? `${t.count} fast matches primed` : null;
  }
  if (t.on === 'grudgeRelease') return run.passives.includes('grudge') && run.passive.grudge > 0 ? `${run.passive.grudge} Grudge primed` : null;
  if (t.on === 'set' || t.on === 'manualSet') return 'Triggers on next match';
  return null;
};

const primedRuleLabel = (run: RunState, key: string, callout?: string): string => {
  const base = key.split('#')[0];
  if (base.startsWith('node:')) return getSkillNode(base.slice(5))?.name ?? callout?.replace(/!$/, '') ?? 'Skill';
  if (base.startsWith('evo:')) return getWeaponEvolution(base.slice(4))?.name ?? callout?.replace(/!$/, '') ?? 'Evolution';
  if (base.startsWith('scaling_passive:')) return getScalingPassive(base.slice(16))?.name ?? callout?.replace(/!$/, '') ?? 'Scaling Passive';
  const slot = /^w(\d+):(.*)$/.exec(base);
  if (slot) return run.weapons[Number(slot[1])]?.name ?? slot[2];
  return callout?.replace(/!$/, '') ?? 'Bonus';
};

const primedRuleSourceRef = (run: RunState, key: string): string | undefined => {
  const base = key.split('#')[0];
  if (base.startsWith('node:')) return base;
  if (base.startsWith('evo:')) return base;
  if (base.startsWith('scaling_passive:')) return base;
  const slot = /^w(\d+):(.*)$/.exec(base);
  if (slot) {
    const w = run.weapons[Number(slot[1])];
    return `weapon:${w?.id ?? slot[2]}`;
  }
  return undefined;
};

/**
 * Pure primed Next-Set preview: tells players & Twitch viewers what a plain
 * 3-card Set is primed to hit for RIGHT NOW before they tap anything (plus any
 * currently selected Holo cards).
 */
export const computePrimedEquation = (run: RunState): PrimedEquation => {
  const surge = run.surge?.active ? SURGE_RULES.multiplier : 1;
  const selectedHolo = run.board.filter(c => c.selected && c.holo).length;
  const items: PrimedEquation['items'] = [];
  let base = 3 * BASE_RULES.cardBasePoints;
  items.push({
    label: '3 cards',
    rawLabel: 'Matched Cards',
    value: fmt(base),
    kind: 'base',
    note: `Base ${BASE_RULES.cardBasePoints} damage per card`,
    sourceRef: 'set:cards',
    explain: `Every valid 3-card match starts at ${BASE_RULES.cardBasePoints} base damage per card (= ${fmt(base)}) before card bonuses and multipliers.`,
  });

  if (selectedHolo > 0) {
    const holoFlat = selectedHolo * BASE_RULES.holoCardBonus;
    base += holoFlat;
    items.push({
      label: selectedHolo === 1 ? 'Holo card' : `${selectedHolo} Holo cards`,
      rawLabel: 'Holo Shine',
      value: `+${fmt(holoFlat)}`,
      kind: 'base',
      note: `+${BASE_RULES.holoCardBonus} base per selected Holo card`,
      sourceRef: 'bonus:holo',
      explain: `Your currently selected Holo card${selectedHolo === 1 ? '' : 's'} add +${fmt(holoFlat)} base damage before multipliers.`,
    });
  }

  if (run.bonusDamagePerMatch !== 0) {
    base += run.bonusDamagePerMatch;
    items.push({
      label: 'Heavy Hitter',
      value: `+${fmt(run.bonusDamagePerMatch)}`,
      kind: 'base',
      note: 'Workshop upgrade',
      sourceRef: 'upgrade:heavy_hitter',
      explain: `Heavy Hitter adds +${fmt(run.bonusDamagePerMatch)} flat base damage to every match.`,
    });
  }

  if ((run.fightBaseDamageBonus ?? 0) !== 0) {
    base += run.fightBaseDamageBonus;
    items.push({
      label: 'Forged Base',
      rawLabel: 'Battle Scaling',
      value: `+${fmt(run.fightBaseDamageBonus)}`,
      kind: 'base',
      note: 'Permanent fight base damage',
      sourceRef: 'bonus:battle_scaling',
      explain: `Permanent fight-long scaling adds +${fmt(run.fightBaseDamageBonus)} base damage to every match for the rest of this battle.`,
    });
  }
  for (const [srcRef, entry] of Object.entries(run.fightScaling?.baseDamageBySource ?? {})) {
    if (!Number.isFinite(entry.amount) || entry.amount === 0) continue;
    base += entry.amount;
    const val = signedFmt(entry.amount);
    items.push({
      label: entry.label,
      value: val,
      kind: 'base',
      note: 'Fight-long base scaling',
      sourceRef: srcRef,
      explain: `${entry.label} permanently adjusts every match by ${val} base damage this fight.`,
    });
  }

  const sourceInput = {
    skillNodes: run.skillNodes,
    weapons: run.weapons,
    weaponEvolutions: run.weaponEvolutions ?? [],
    scalingPassive: run.scalingPassive,
    growth: growthModifiers(run.growth ?? {}),
    boardLength: run.board.length,
    blankEvolutionRules: run.blankEvolutionRules,
  };
  const sources = liveSources(sourceInput);
  const patienceWinMs = patientWindowMsFromSources(run, sources);
  for (const { key, source } of sources) {
    if (key === 'growth') continue;
    const sd = source.modifiers?.setDamage ?? 0;
    if (sd !== 0) {
      base += sd;
      const lbl = primedRuleLabel(run, key);
      const ref = primedRuleSourceRef(run, key);
      const val = signedFmt(sd);
      items.push({
        label: lbl,
        value: val,
        kind: 'base',
        note: ref?.startsWith('node:') ? 'Skill tree bonus' : ref?.startsWith('evo:') ? 'Active Evolution' : 'Standing weapon bonus',
        ...(ref ? { sourceRef: ref } : {}),
        explain:
          sd < 0
            ? `${lbl} reduces standing base damage by ${val} on every match before multipliers.`
            : `${lbl} adds ${val} standing base damage to every match before multipliers.`,
      });
    }
    const hh = (source.modifiers?.hintHeldDamage ?? 0) * run.stats.hints;
    if (hh > 0) {
      base += hh;
      const lbl = primedRuleLabel(run, key);
      const ref = primedRuleSourceRef(run, key);
      items.push({
        label: lbl,
        value: `+${fmt(hh)}`,
        kind: 'base',
        note: `${run.stats.hints} hint${run.stats.hints === 1 ? '' : 's'} held`,
        ...(ref ? { sourceRef: ref } : {}),
        explain: `${lbl} adds +${fmt(hh)} base damage from holding ${run.stats.hints} hint${run.stats.hints === 1 ? '' : 's'}.`,
      });
    }
    const gh = (source.modifiers?.graceHeldDamage ?? 0) * run.stats.graces;
    if (gh !== 0) {
      base += gh;
      const lbl = primedRuleLabel(run, key);
      const ref = primedRuleSourceRef(run, key);
      const val = signedFmt(gh);
      items.push({
        label: lbl,
        value: val,
        kind: 'base',
        note: `${run.stats.graces} Grace${run.stats.graces === 1 ? '' : 's'} held`,
        ...(ref ? { sourceRef: ref } : {}),
        explain: `${lbl} adjusts base damage by ${val} from holding ${run.stats.graces} Grace${run.stats.graces === 1 ? '' : 's'}.`,
      });
    }
    const ownerWeaponId = ownerWeaponIdForPrimedKey(run, key);
    for (const cd of source.modifiers?.conditionalDamage ?? []) {
      if (primedConditionsHold(run, cd.when, patienceWinMs, ownerWeaponId) && cd.amount !== 0) {
        base += cd.amount;
        const lbl = primedRuleLabel(run, key);
        const ref = primedRuleSourceRef(run, key);
        const val = signedFmt(cd.amount);
        items.push({
          label: lbl,
          value: val,
          kind: 'base',
          note: 'Conditional match bonus',
          ...(ref ? { sourceRef: ref } : {}),
          explain: `${lbl} currently meets its condition and adjusts base damage by ${val} on your next match.`,
        });
      }
    }
    for (const sds of source.modifiers?.setDamagePerScale ?? []) {
      if (!primedConditionsHold(run, sds.when, patienceWinMs, ownerWeaponId)) continue;
      const cnt = scaleCountForState(run, sds.scale, ownerWeaponId);
      if (cnt <= 0 || sds.amount === 0) continue;
      let amt = cnt * sds.amount;
      if (sds.cap !== undefined) amt = Math.min(sds.cap, amt);
      amt = Math.round(amt * 10) / 10;
      if (amt !== 0) {
        base += amt;
        const lbl = primedRuleLabel(run, key);
        const ref = primedRuleSourceRef(run, key);
        const val = signedFmt(amt);
        items.push({
          label: lbl,
          value: val,
          kind: 'base',
          note: `${cnt}× scaling`,
          ...(ref ? { sourceRef: ref } : {}),
          explain: `${lbl} scales to ${val} base damage on your next match.`,
        });
      }
    }
    for (const ed of source.modifiers?.evoDamage ?? []) {
      if (!primedConditionsHold(run, ed.when, patienceWinMs, ownerWeaponId)) continue;
      const amt = evalEvoFormula(ed.formula, run.evoCounter ?? 0, 'damage', ed.cap);
      if (amt !== 0) {
        base += amt;
        const lbl = ed.label ?? primedRuleLabel(run, key);
        const ref = primedRuleSourceRef(run, key);
        const val = signedFmt(amt);
        items.push({
          label: lbl,
          value: val,
          kind: 'base',
          note: `EVO Counter (${run.evoCounter ?? 0})`,
          ...(ref ? { sourceRef: ref } : {}),
          explain: `${lbl} scales off your EVO Counter (${run.evoCounter ?? 0}) for ${val} base damage.`,
        });
      }
    }
  }
  for (const [gKey, track] of Object.entries(run.growth ?? {})) {
    if (!track.stacks) continue;
    const [wId, index] = gKey.split('#');
    const def = WEAPON_GROWTH[wId]?.[Number(index)];
    if (!def?.mods) continue;
    const wName = run.weapons.find(w => w.id === wId)?.name ?? getArmoryWeapon(wId)?.name ?? wId;
    const sd = (def.mods.setDamage ?? 0) * track.stacks;
    if (sd !== 0) {
      base += sd;
      const val = signedFmt(sd);
      items.push({
        label: wName,
        value: val,
        kind: 'base',
        note: `${track.stacks} scaling stack${track.stacks === 1 ? '' : 's'}`,
        sourceRef: `weapon:${wId}`,
        explain: `${wName} has stacked ${val} in-fight growth base damage (${track.stacks} stack${track.stacks === 1 ? '' : 's'}).`,
      });
    }
    const hh = (def.mods.hintHeldDamage ?? 0) * track.stacks * run.stats.hints;
    if (hh > 0) {
      base += hh;
      items.push({
        label: wName,
        value: `+${fmt(hh)}`,
        kind: 'base',
        note: `${run.stats.hints} hint${run.stats.hints === 1 ? '' : 's'} held`,
        sourceRef: `weapon:${wId}`,
        explain: `${wName} adds +${fmt(hh)} base damage from held hints.`,
      });
    }
    const gh = (def.mods.graceHeldDamage ?? 0) * track.stacks * run.stats.graces;
    if (gh !== 0) {
      base += gh;
      const val = signedFmt(gh);
      items.push({
        label: wName,
        value: val,
        kind: 'base',
        note: `${run.stats.graces} Grace${run.stats.graces === 1 ? '' : 's'} held`,
        sourceRef: `weapon:${wId}`,
        explain: `${wName} adjusts base damage by ${val} from held Graces.`,
      });
    }
  }

  // Fighter passive flat bonuses: Scrappy (Tabby), Combo & Hot Streak (Fox), Grudge (Panda), Patience (Penguin)
  if (run.passives.includes('scrappy') && run.hearts !== null && run.maxHearts !== null) {
    const scrappySleeps = run.scalingPassive === 'tabby_cataclysm_purr' && run.hearts > run.maxHearts / 2;
    const missing = Math.max(0, run.maxHearts - run.hearts);
    const scrappyBase = scrappySleeps ? 0 : tunedPassiveFromSources(sources, 'scrappy', 'scrappy.base');
    const perHeart = scrappySleeps ? 0 : tunedPassiveFromSources(sources, 'scrappy', 'scrappy.perHeart');
    const scrappyDmg = scrappyBase + missing * perHeart;
    if (scrappyDmg > 0) {
      base += scrappyDmg;
      items.push({
        label: 'Scrappy',
        value: `+${fmt(scrappyDmg)}`,
        kind: 'base',
        note: missing > 0 ? `${missing} missing ♥` : 'baseline bonus',
        sourceRef: 'passive:scrappy',
        explain: `Scrappy is primed to add +${fmt(scrappyDmg)} base damage on your next match${missing > 0 ? ` (${missing} missing ♥)` : ''}.`,
      });
    }
  }
  const attrCount = run.attributes?.length ?? 3;
  const comboWinMs = Math.max(
    2500,
    comboWindowFor(
      run.passives.includes('combo') ? tunedPassiveFromSources(sources, 'combo', 'combo.windowMs') : DEFAULT_COMBO_WINDOW_MS,
      attrCount
    )
  );
  const comboLive = run.combo > 0 && (run.elapsedMs ?? 0) - (run.lastMatchAtMs ?? 0) <= comboWinMs;
  const comboMax = Math.max(1, tunedPassiveFromSources(sources, 'combo', 'combo.max'));
  if (run.passives.includes('combo') && comboLive) {
    const nextSteps = Math.min(run.combo, comboMax);
    const perStep = tunedPassiveFromSources(sources, 'combo', 'combo.perStep');
    const comboDmg = nextSteps * perStep;
    if (comboDmg > 0) {
      base += comboDmg;
      items.push({
        label: 'Combo',
        value: `+${fmt(comboDmg)}`,
        kind: 'base',
        note: `${nextSteps}-match speed streak`,
        sourceRef: 'passive:combo',
        explain: `Your active ${nextSteps}-match Combo speed streak adds +${fmt(comboDmg)} base damage if you keep matching quickly.`,
      });
    }
  } else if (!run.passives.includes('combo') && (run.bonusCombo ?? 0) > 0 && comboLive) {
    const steps = Math.min(run.bonusCombo!, comboMax);
    if (steps > 0) {
      base += steps;
      items.push({
        label: 'Combo',
        value: `+${fmt(steps)}`,
        kind: 'base',
        note: `${steps} bonus Combo step${steps === 1 ? '' : 's'}`,
        sourceRef: 'passive:combo',
        explain: `Bonus Combo adds +${fmt(steps)} base damage on fast consecutive matches.`,
      });
    }
  }
  if ((run.fightScaling?.comboStepDamageBonus ?? 0) > 0) {
    const nextCombo = comboLive ? run.combo + 1 : 1;
    const comboScaleAmt = Math.round(nextCombo * run.fightScaling!.comboStepDamageBonus! * 10) / 10;
    if (comboScaleAmt > 0) {
      base += comboScaleAmt;
      items.push({
        label: 'Combo Scaling',
        value: `+${fmt(comboScaleAmt)}`,
        kind: 'base',
        note: `${nextCombo} Combo steps`,
        sourceRef: 'passive:combo',
        explain: `Fight-long Combo scaling adds +${fmt(comboScaleAmt)} base damage on your next match.`,
      });
    }
  }
  if (run.passive.hotStreak) {
    const hotFlat = Math.max(0, tunedPassiveFromSources(sources, 'hot_streak', 'hotStreak.damage'));
    if (hotFlat > 0) {
      base += hotFlat;
      items.push({
        label: 'Hot Streak',
        value: `+${fmt(hotFlat)}`,
        kind: 'base',
        note: 'Max Combo flat bonus',
        sourceRef: 'passive:hot_streak',
        explain: `Hot Streak is lit at max Combo, adding +${fmt(hotFlat)} base damage before multipliers.`,
      });
    }
  }
  if (run.passives.includes('grudge') && run.passive.grudge > 0 && run.scalingPassive !== 'panda_zen_counterweight') {
    const perGrudge = tunedPassiveFromSources(sources, 'grudge', 'grudge.damage');
    const grudgeDmg = run.passive.grudge * perGrudge;
    if (grudgeDmg > 0) {
      base += grudgeDmg;
      items.push({
        label: 'Grudge',
        value: `+${fmt(grudgeDmg)}`,
        kind: 'base',
        note: `${run.passive.grudge} stored stack${run.passive.grudge === 1 ? '' : 's'}`,
        sourceRef: 'passive:grudge',
        explain: `Unleashing ${run.passive.grudge} stored Grudge stack${run.passive.grudge === 1 ? '' : 's'} adds +${fmt(grudgeDmg)} base damage to your next match.`,
      });
    }
  }
  const sinceLastRealMs = (run.realElapsedMs ?? run.elapsedMs ?? 0) - (run.lastMatchRealMs ?? run.lastMatchAtMs ?? 0);
  if (
    run.passives.includes('patience') &&
    sinceLastRealMs >= patienceWinMs &&
    run.scalingPassive !== 'penguin_aurora_refraction'
  ) {
    const patienceDmg = Math.max(0, tunedPassiveFromSources(sources, 'patience', 'patience.damage'));
    if (patienceDmg > 0) {
      base += patienceDmg;
      items.push({
        label: 'Patience',
        value: `+${fmt(patienceDmg)}`,
        kind: 'base',
        note: 'Slow careful match bonus',
        sourceRef: 'passive:patience',
        explain: `Patience is charged and ready to add +${fmt(patienceDmg)} base damage to your next match.`,
      });
    }
  }
  if ((run.nextSetBonusDamage ?? 0) > 0) {
    base += run.nextSetBonusDamage!;
    items.push({
      label: 'Time Surge',
      value: `+${fmt(run.nextSetBonusDamage!)}`,
      kind: 'base',
      note: 'Untimed Time conversion bonus',
      sourceRef: 'bonus:time_surge',
      explain: `Time gains on untimed levels converted into +${fmt(run.nextSetBonusDamage!)} queued base damage for your next match.`,
    });
  }

  // Devil's Bargain, Snowball & Glass Sword standing bonuses
  const bargainBase = sources.reduce((s, x) => s + (x.source.modifiers?.missingHeartDamage ?? 0), 0);
  if (bargainBase > 0) {
    const bargainCopies = Math.max(
      1,
      run.weapons.filter((_, idx) => effectiveWeaponIdAt(run.weapons, idx) === 'devils-bargain').length
    );
    const missing =
      run.hearts !== null && run.maxHearts !== null ? Math.max(0, run.maxHearts - run.hearts) : 0;
    const missingTotal = missing + bargainCopies;
    const effBargainDmg = bargainBase + (run.fightScaling?.bargainDamageBonus ?? 0);
    const bargainDmg = Math.round(missingTotal * effBargainDmg * 100) / 100;
    if (bargainDmg > 0) {
      base += bargainDmg;
      items.push({
        label: "Devil's Bargain",
        value: `+${fmt(bargainDmg)}`,
        kind: 'base',
        note: `${missingTotal} missing heart${missingTotal === 1 ? '' : 's'}`,
        sourceRef: 'weapon:devils-bargain',
        explain: `Devil's Bargain adds +${fmt(bargainDmg)} base damage (${missingTotal} missing heart${missingTotal === 1 ? '' : 's'}).`,
      });
    }
  }
  const baseSnowStep = sources.reduce((s, x) => s + (x.source.modifiers?.snowballStep ?? 0), 0);
  if (baseSnowStep > 0 && run.gear.snowball > 0) {
    const effSnowStep = baseSnowStep + (run.fightScaling?.snowballStepBonus ?? 0);
    const snowDmg = Math.round(run.gear.snowball * effSnowStep * 100) / 100;
    base += snowDmg;
    items.push({
      label: 'Snowball',
      value: `+${fmt(snowDmg)}`,
      kind: 'base',
      note: `${run.gear.snowball} matches rolled`,
      sourceRef: 'weapon:snowball',
      explain: `Snowball has rolled ${run.gear.snowball} match${run.gear.snowball === 1 ? '' : 'es'} for +${fmt(snowDmg)} base damage.`,
    });
  }
  const baseGlassDmg = sources.reduce((s, x) => s + (x.source.modifiers?.glassDamage ?? 0), 0);
  if (baseGlassDmg > 0 && !run.gear.glassBroken) {
    const effGlassDmg = baseGlassDmg + (run.fightScaling?.glassDamageBonus ?? 0);
    base += effGlassDmg;
    items.push({
      label: 'Glass Sword',
      value: `+${fmt(effGlassDmg)}`,
      kind: 'base',
      note: 'Unbroken window active',
      sourceRef: 'weapon:glass-sword',
      explain: `Glass Sword is still intact and adds +${fmt(effGlassDmg)} base damage to your next match.`,
    });
  }

  // Active Shading Surge & Stagger flat bonuses
  if (run.surge?.active && SURGE_RULES.flatBonus > 0) {
    base += SURGE_RULES.flatBonus;
    items.push({
      label: 'Shading Surge',
      value: `+${fmt(SURGE_RULES.flatBonus)}`,
      kind: 'base',
      note: 'Active Surge flat bonus',
      sourceRef: 'bonus:surge',
      explain: `Active Shading Surge adds +${fmt(SURGE_RULES.flatBonus)} base damage before its ×${fmt(SURGE_RULES.multiplier)} multiplier.`,
    });
  }
  if (run.parry?.phase === 'staggered' && PARRY_RULES.staggerFlatBonus > 0) {
    base += PARRY_RULES.staggerFlatBonus;
    items.push({
      label: 'Staggered',
      rawLabel: 'Parry Counter',
      value: `+${fmt(PARRY_RULES.staggerFlatBonus)}`,
      kind: 'base',
      note: 'Foe staggered by Parry',
      sourceRef: 'bonus:parry',
      explain: `Your foe is Staggered from a Parry, adding +${fmt(PARRY_RULES.staggerFlatBonus)} base damage on every match until they recover.`,
    });
  }

  // Untimed-level fallback: clock slow converts into +10% base damage per 10% slow (mirrors run.ts preSlowFlat)
  const clockSlowPct = sources.reduce((s, x) => s + (x.source.modifiers?.clockSlowPct ?? 0), 0);
  if (run.timeLeft === null && clockSlowPct > 0 && base > 0) {
    const slowPct = Math.min(CLOCK_SLOW_CAP_PCT, clockSlowPct);
    const untimedSlowBonus = Math.max(1, Math.round(base * (slowPct / 100)));
    base += untimedSlowBonus;
    items.push({
      label: 'Clock Slow',
      value: `+${fmt(untimedSlowBonus)}`,
      kind: 'base',
      note: `+${slowPct}% untimed slow bonus`,
      sourceRef: 'bonus:clock_slow',
      explain: `On untimed levels, ${slowPct}% clock slow converts into +${fmt(untimedSlowBonus)} flat base damage before multipliers.`,
    });
  }

  // Primed deterministic match-triggered flat damage rules (Rally Horn, Clarity Lens, Revenge Linker, War Drum, etc.)
  let rallyEveryN: number | undefined;
  for (const { source } of sources) {
    const ren = source.modifiers?.rallyEveryN;
    if (ren !== undefined) rallyEveryN = rallyEveryN !== undefined ? Math.min(rallyEveryN, ren) : ren;
  }
  for (const kr of liveRules(sourceInput)) {
    const rs = run.ruleState[kr.key];
    if (kr.rule.maxPerFight !== undefined && (rs?.fightFirings ?? 0) >= kr.rule.maxPerFight) continue;
    if (kr.rule.maxPerWave !== undefined && (rs?.waveFirings ?? 0) >= kr.rule.maxPerWave) continue;
    if (kr.rule.maxPerEvo !== undefined && (rs?.evoFirings ?? 0) >= kr.rule.maxPerEvo) continue;
    if (
      kr.rule.everyNth !== undefined &&
      kr.rule.everyNth > 1 &&
      ((rs?.matchCount ?? 0) + 1) % kr.rule.everyNth !== 0
    ) {
      continue;
    }
    const ownerWeaponId = ownerWeaponIdForPrimedKey(run, kr.key);
    const note = primedTriggerNote(run, kr.key, kr.rule.trigger, ownerWeaponId, rallyEveryN);
    if (!note || !primedConditionsHold(run, kr.rule.when, patienceWinMs, ownerWeaponId)) continue;
    let ruleFlat = 0;
    for (const e of kr.rule.effects) {
      if (e.do === 'damage' && e.amount > 0) {
        const times = e.evoCounterKey
          ? (run.evoCounters?.[e.evoCounterKey] ?? 0)
          : e.per
            ? scaleCountForState(run, e.per, ownerWeaponId)
            : 1;
        if (times <= 0) continue;
        let baseAmt = e.amount;
        if (ownerWeaponId === 'rally-horn' && !kr.key.startsWith('evo:')) {
          baseAmt = (baseAmt + (run.fightScaling?.rallyDamageBonus ?? 0)) * (run.fightScaling?.rallyDamageMult ?? 1);
        }
        let rawBase = baseAmt * times;
        if (e.cap !== undefined) rawBase = Math.min(e.cap, rawBase);
        ruleFlat += rawBase;
      }
    }
    if (ruleFlat > 0) {
      base += ruleFlat;
      const lbl = primedRuleLabel(run, kr.key, kr.rule.callout);
      const ref = primedRuleSourceRef(run, kr.key);
      items.push({
        label: lbl,
        value: `+${fmt(ruleFlat)}`,
        kind: 'base',
        note,
        ...(ref ? { sourceRef: ref } : {}),
        explain: `${lbl} is primed to fire on your next match for +${fmt(ruleFlat)} base damage (${note}).`,
      });
    }
  }
  base = Math.max(0, Math.round(base * 10) / 10);

  let mult = 1;
  const effDim = effectiveDimensions(run);
  const dimMult = dimensionMultiplier(run);
  if (dimMult > 1) {
    const dimLbl = dimensionLabel(run);
    const simpCount = activeSimplifiedTraits(run).length;
    mult *= dimMult;
    items.push({
      label: dimLbl,
      rawLabel: dimLbl,
      value: `×${fmt(dimMult)}`,
      kind: 'mult',
      note: run.surge?.active
        ? 'Trait Surge +1 dimension (×10/dim)'
        : simpCount > 0
          ? `Clarity simplified −${simpCount}D (×10/dim)`
          : `${effDim} active board features (×10/dim)`,
      sourceRef: 'bonus:dimension',
      explain: `Every active board feature multiplies all damage by ×10 (${effDim}D = ×${dimMult.toLocaleString()}).`,
    });
  }
  const holoMultBonus =
    (run.fightScaling?.holoMultBonus ?? 0) +
    sources.reduce((s, x) => s + (x.source.modifiers?.holoMultBonus ?? 0), 0);
  const perHoloMult = (BASE_RULES.holoCardMult ?? 0.2) + holoMultBonus;
  if (selectedHolo > 0) {
    const holoMult = Math.round((1 + selectedHolo * perHoloMult) * 100) / 100;
    mult *= holoMult;
    items.push({
      label: 'Holo',
      rawLabel: 'Holo Shine',
      value: `×${fmt(holoMult)}`,
      kind: 'mult',
      note: `+${Math.round(perHoloMult * 100) / 100}× per Holo card in match`,
      sourceRef: 'bonus:holo',
      explain: `Matching ${selectedHolo} selected Holo card${selectedHolo === 1 ? '' : 's'} multiplies your match by ×${fmt(holoMult)}.`,
    });
  }
  if (surge > 1) {
    mult *= surge;
    items.push({
      label: 'Shading Surge',
      value: `×${fmt(surge)}`,
      kind: 'mult',
      note: '4-trait Shading Surge multiplier',
      sourceRef: 'bonus:surge',
      explain: `Shading Surge is active and multiplies your entire match base damage by ×${fmt(surge)}.`,
    });
  }
  for (const { key, source } of sources) {
    const ownerWeaponId = ownerWeaponIdForPrimedKey(run, key);
    for (const cm of source.modifiers?.conditionalMultiplier ?? []) {
      if (primedConditionsHold(run, cm.when, patienceWinMs, ownerWeaponId) && cm.multiplier !== 1) {
        mult *= cm.multiplier;
        const lbl = primedRuleLabel(run, key);
        const ref = primedRuleSourceRef(run, key);
        items.push({
          label: lbl,
          value: `×${fmt(cm.multiplier)}`,
          kind: 'mult',
          note: 'Conditional match multiplier',
          ...(ref ? { sourceRef: ref } : {}),
          explain: `${lbl} currently meets its condition and multiplies your next match by ×${fmt(cm.multiplier)}.`,
        });
      }
    }
    if (key !== 'growth' && source.modifiers?.compoundingMult && Math.abs(source.modifiers.compoundingMult - 1) >= 0.005) {
      const cmVal = Math.max(0.1, source.modifiers.compoundingMult);
      mult *= cmVal;
      const lbl = primedRuleLabel(run, key);
      const ref = primedRuleSourceRef(run, key);
      items.push({
        label: lbl,
        value: `×${fmt(cmVal)}`,
        kind: 'mult',
        note: 'Compounding multiplier',
        ...(ref ? { sourceRef: ref } : {}),
        explain: `${lbl} multiplies your next match by ×${fmt(cmVal)}.`,
      });
    }
    for (const sms of source.modifiers?.setMultPerScale ?? []) {
      if (!primedConditionsHold(run, sms.when, patienceWinMs, ownerWeaponId)) continue;
      const count = scaleCountForState(run, sms.scale, ownerWeaponId);
      if (count <= 0) continue;
      let factor =
        sms.mode === 'compounding'
          ? Math.pow(Math.max(0.01, sms.perUnit), count)
          : 1 + count * sms.perUnit;
      if (sms.cap !== undefined) factor = Math.min(sms.cap, factor);
      factor = Math.max(0.1, Math.min(BASE_RULES.maxFightMultBucket, Math.round(factor * 1000) / 1000));
      if (Math.abs(factor - 1) >= 0.005) {
        mult *= factor;
        const lbl = primedRuleLabel(run, key);
        const ref = primedRuleSourceRef(run, key);
        items.push({
          label: lbl,
          value: `×${fmt(factor)}`,
          kind: 'mult',
          note: `${count}× scaling`,
          ...(ref ? { sourceRef: ref } : {}),
          explain: `${lbl} scales to ×${fmt(factor)} on your next match.`,
        });
      }
    }
    for (const em of source.modifiers?.evoMultiplier ?? []) {
      if (!primedConditionsHold(run, em.when, patienceWinMs, ownerWeaponId)) continue;
      const factor = evalEvoFormula(em.formula, run.evoCounter ?? 0, 'mult', em.cap);
      if (Math.abs(factor - 1) >= 0.005) {
        mult *= factor;
        const lbl = em.label ?? primedRuleLabel(run, key);
        const ref = primedRuleSourceRef(run, key);
        items.push({
          label: lbl,
          value: `×${fmt(factor)}`,
          kind: 'mult',
          note: `EVO Counter (${run.evoCounter ?? 0})`,
          ...(ref ? { sourceRef: ref } : {}),
          explain: `${lbl} scales off your EVO Counter (${run.evoCounter ?? 0}) to multiply your next match by ×${fmt(factor)}.`,
        });
      }
    }
  }
  for (const [gKey, track] of Object.entries(run.growth ?? {})) {
    if (!track.stacks) continue;
    const [wId, index] = gKey.split('#');
    const def = WEAPON_GROWTH[wId]?.[Number(index)];
    if (!def?.mods?.compoundingMult || Math.abs(def.mods.compoundingMult - 1) < 0.005) continue;
    const factor = Math.max(
      0.1,
      Math.min(BASE_RULES.maxFightMultBucket, Math.pow(def.mods.compoundingMult, track.stacks))
    );
    mult *= factor;
    const wName = run.weapons.find(w => w.id === wId)?.name ?? getArmoryWeapon(wId)?.name ?? wId;
    items.push({
      label: wName,
      value: `×${fmt(factor)}`,
      kind: 'mult',
      note: `${track.stacks} scaling stack${track.stacks === 1 ? '' : 's'}`,
      sourceRef: `weapon:${wId}`,
      explain: `${wName} has stacked ×${fmt(factor)} compounding match damage (${track.stacks} stack${track.stacks === 1 ? '' : 's'}).`,
    });
  }
  if (run.scalingPassive === 'panda_zen_counterweight') {
    const sp = getScalingPassive('panda_zen_counterweight');
    if (run.passive.grudge > 0) {
      const perStack = sp?.tuning?.grudgeMultPerStack ?? 0.3;
      const factor = Math.round((1 + run.passive.grudge * perStack) * 1000) / 1000;
      mult *= factor;
      items.push({
        label: 'Shattered Zen',
        value: `×${fmt(factor)}`,
        kind: 'mult',
        note: `${run.passive.grudge} Grudge × +${perStack.toFixed(2)}×`,
        sourceRef: 'scaling_passive:panda_zen_counterweight',
        explain: `Shattered Zen converts your ${run.passive.grudge} stored Grudge into a ×${fmt(factor)} match multiplier.`,
      });
    } else {
      const tax = sp?.tuning?.taxMult ?? 0.85;
      mult *= tax;
      items.push({
        label: 'Shattered Zen',
        value: `×${fmt(tax)}`,
        kind: 'mult',
        note: '0 Grudge on manual match',
        sourceRef: 'scaling_passive:panda_zen_counterweight',
        explain: `Shattered Zen applies a ×${fmt(tax)} tax when you match with 0 stored Grudge.`,
      });
    }
  }
  if (run.scalingPassive === 'panda_iron_karma') {
    const totalShields = (run.shields ?? 0) + (run.waveShields ?? 0);
    if (run.passive.grudge === 0 && totalShields === 0) {
      const sp = getScalingPassive('panda_iron_karma');
      const tax = sp?.tuning?.taxMult ?? 0.85;
      mult *= tax;
      items.push({
        label: 'Iron Karma',
        value: `×${fmt(tax)}`,
        kind: 'mult',
        note: '0 Grudge & 0 Shields',
        sourceRef: 'scaling_passive:panda_iron_karma',
        explain: `Iron Karma applies a ×${fmt(tax)} tax when you match with 0 Grudge and 0 Shields.`,
      });
    }
  }
  if (run.scalingPassive === 'penguin_glacial_epoch' && sinceLastRealMs < patienceWinMs) {
    const sp = getScalingPassive('penguin_glacial_epoch');
    const tax = sp?.tuning?.taxMult ?? 0.8;
    mult *= tax;
    items.push({
      label: 'Glacial Epoch',
      value: `×${fmt(tax)}`,
      kind: 'mult',
      note: 'fast non-Rainbow match',
      sourceRef: 'scaling_passive:penguin_glacial_epoch',
      explain: `Glacial Epoch applies a ×${fmt(tax)} tax on fast non-Rainbow matches before Patience activates.`,
    });
  }
  if (run.scalingPassive === 'penguin_aurora_refraction' && selectedHolo === 0) {
    const sp = getScalingPassive('penguin_aurora_refraction');
    const tax = sp?.tuning?.taxMult ?? 0.85;
    mult *= tax;
    items.push({
      label: 'Aurora Refraction',
      value: `×${fmt(tax)}`,
      kind: 'mult',
      note: '0 Holo cards in match',
      sourceRef: 'scaling_passive:penguin_aurora_refraction',
      explain: `Aurora Refraction applies a ×${fmt(tax)} tax when a manual match has 0 Holo cards.`,
    });
  }
  if (run.scalingPassive === 'corgi_royal_kennel' && run.board.length <= 12) {
    const sp = getScalingPassive('corgi_royal_kennel');
    const tax = sp?.tuning?.taxMult ?? 0.85;
    mult *= tax;
    items.push({
      label: 'Grand Estate',
      value: `×${fmt(tax)}`,
      kind: 'mult',
      note: 'board ≤ 12 cards',
      sourceRef: 'scaling_passive:corgi_royal_kennel',
      explain: `Grand Estate applies a ×${fmt(tax)} tax while the board has 12 or fewer cards.`,
    });
  }
  if (run.scalingPassive === 'axolotl_prophetic_tide' && run.stats.hints >= 2) {
    const sp = getScalingPassive('axolotl_prophetic_tide');
    const tax = sp?.tuning?.taxMult ?? 0.8;
    mult *= tax;
    items.push({
      label: 'Oracle Surge',
      value: `×${fmt(tax)}`,
      kind: 'mult',
      note: 'unhinted match at 2+ Hints',
      sourceRef: 'scaling_passive:axolotl_prophetic_tide',
      explain: `Oracle Surge applies a ×${fmt(tax)} tax on unhinted matches while holding 2+ Hints.`,
    });
  }
  for (const b of Object.values(run.fightScaling?.fightMults ?? {})) {
    if (!Number.isFinite(b.value) || b.value <= 0 || Math.abs(b.value - 1) < 0.005) continue;
    mult *= b.value;
    items.push({
      label: b.label,
      value: `×${fmt(b.value)}`,
      kind: 'mult',
      note: b.stacks > 0 ? `${b.stacks} scaling stack${b.stacks === 1 ? '' : 's'}` : 'Compounding multiplier',
      sourceRef: b.sourceRef,
      explain: `${b.label} compounds your match damage by ×${fmt(b.value)} for the rest of this battle.`,
    });
  }
  const rawRes = run.summitScaling?.resonanceMult ?? 1;
  if (rawRes > 1) {
    const resMult = 1 + (rawRes - 1) * Math.min(1, run.matches / 6);
    if (Math.abs(resMult - 1) >= 0.005) {
      mult *= resMult;
      items.push({
        label: 'Summit Resonance',
        value: `×${fmt(resMult)}`,
        kind: 'mult',
        note: 'Starfall Summit Resonance',
        sourceRef: 'summit:resonance',
        explain: `Starfall Summit Resonance multiplies your next match by ×${fmt(resMult)}.`,
      });
    }
  }
  let earlyPenUntil = 0;
  let earlyPenMult = 1;
  for (const { source } of sources) {
    const pen = source.modifiers?.earlySetMultPenalty;
    if (pen) {
      earlyPenUntil = Math.max(earlyPenUntil, pen.untilSet);
      earlyPenMult *= pen.mult;
    }
  }
  if (earlyPenUntil > 0 && run.manualMatches + 1 <= earlyPenUntil && Math.abs(earlyPenMult - 1) >= 0.005) {
    mult *= earlyPenMult;
    items.push({
      label: 'Slow Start',
      value: `×${fmt(earlyPenMult)}`,
      kind: 'mult',
      note: `Matches 1–${earlyPenUntil} drawback`,
      explain: `Your Scaling Passive starts slower on early matches (×${fmt(earlyPenMult)} through match ${earlyPenUntil}).`,
    });
  }
  const hotMult = run.passive.hotStreak
    ? PASSIVE_TUNING.hot_streak['hotStreak.multiplier'] +
      sources.reduce((s, x) => s + (x.source.modifiers?.passiveTuning?.['hotStreak.multiplier'] ?? 0), 0)
    : 1;
  const combinedNextSet = Math.min(BASE_RULES.maxNextSetMultiplier, run.nextSetMultiplier * hotMult);
  if (combinedNextSet > 1) {
    mult *= combinedNextSet;
    items.push({
      label: run.passive.hotStreak ? 'Hot Streak' : 'Next Match',
      rawLabel: run.passive.hotStreak ? 'Hot Streak' : 'Next-Match Boost',
      value: `×${fmt(combinedNextSet)}`,
      kind: 'mult',
      note: run.passive.hotStreak ? 'Sly Fox streak ready' : 'Charged for next match',
      sourceRef: run.passive.hotStreak ? 'passive:hot_streak' : 'bonus:next_set_boost',
      explain: run.passive.hotStreak
        ? `Hot Streak is ready to multiply your next match by ×${fmt(combinedNextSet)}.`
        : `A stored Next-Match multiplier is ready to amplify your next match by ×${fmt(combinedNextSet)}.`,
    });
  }
  if (run.parry?.phase === 'staggered') {
    mult *= PARRY_RULES.staggerDamageMult;
    items.push({
      label: 'Staggered',
      rawLabel: 'Parry Counter',
      value: `×${fmt(PARRY_RULES.staggerDamageMult)}`,
      kind: 'mult',
      note: 'Foe staggered by Parry',
      sourceRef: 'bonus:parry',
      explain: `Because your foe is Staggered, every match hits for ×${fmt(PARRY_RULES.staggerDamageMult)} damage.`,
    });
  }

  mult = Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, mult));
  mult = Math.round(mult * 1000) / 1000;
  const total = Math.round(base * mult);
  const summaryLine = items.map((it, idx) => (idx === 0 ? it.label : `${it.value} ${it.label}`)).join(' · ');
  return { base, mult, total, items, summaryLine };
};

interface Props {
  ignition: SetIgnition | null;
  run?: RunState;
  enabled: boolean;
  /** Desktop landscape sidebar: adjusts touch hitSlop for non-thumb-zone placement */
  wide?: boolean;
  /** Compact narrow-rail mode (mobile/tablet landscape sidebar): prevents equation vs `?` overlap */
  compact?: boolean;
  /** Incremented by AdventureRun on every lead `Beat.onLand` to fire the final TOTAL slam on exact impact */
  landSeq?: number;
  /** Planned flight + slip duration (ms) for distributing tally steps up to impact */
  impactMs?: number;
  /** Require long-press on the main bar during active Parry wind-up / card selection (keep `?` dot instant) */
  guardPress?: boolean;
  onPress?: () => void;
}

const FlameTongue: React.FC<{ color: string; offset: number; delay: number; active: boolean }> = ({
  color,
  offset,
  delay,
  active,
}) => {
  const appActive = useAppActive();
  const running = active && appActive;
  const bob = useSharedValue(0);
  useEffect(() => {
    if (!running) {
      cancelAnimation(bob);
      bob.value = 0;
      return;
    }
    const t = setTimeout(() => {
      bob.value = withRepeat(
        withSequence(
          withTiming(1, { duration: MS.quick, easing: EASE.drift }),
          withTiming(0, { duration: MS.quick + 20, easing: EASE.drift })
        ),
        -1
      );
    }, delay);
    return () => {
      clearTimeout(t);
      cancelAnimation(bob);
    };
  }, [running, delay, bob]);

  const anim = useAnimatedStyle(() => ({
    opacity: 0.72 + bob.value * 0.28,
    transform: [
      { translateY: -bob.value * 2.5 },
      { scaleY: 0.85 + bob.value * 0.3 },
      { rotate: `${offset > 0 ? 8 : -8}deg` },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[st.flame, { backgroundColor: color, left: `${50 + offset}%` as unknown as number }, anim]}
    />
  );
};

/** Lightweight O(1) combat-modifier signature for `computePrimedEquation` (ignores 250ms clock ticks). */
const primedRunSignature = (run: RunState | undefined): string => {
  if (!run) return '';
  const hasPatience =
    run.passives.includes('patience') || run.scalingPassive === 'penguin_glacial_epoch';
  const patienceBucket = hasPatience
    ? Math.floor(((run.realElapsedMs ?? run.elapsedMs ?? 0) - (run.lastMatchRealMs ?? run.lastMatchAtMs ?? 0)) / 1000)
    : 0;
  const comboWindowBucket =
    run.combo > 0 || (run.bonusCombo ?? 0) > 0
      ? Math.floor((run.elapsedMs - run.lastMatchAtMs) / 1000)
      : 0;
  return [
    run.matches,
    run.manualMatches,
    run.combo,
    run.bonusCombo ?? 0,
    run.hearts ?? 'n',
    run.maxHearts ?? 'n',
    run.shields ?? 0,
    run.waveShields ?? 0,
    run.nextSetMultiplier,
    run.nextSetBonusDamage ?? 0,
    run.board.length,
    run.parry?.phase ?? 'n',
    run.surge?.active ? 1 : 0,
    run.attributes.join(','),
    run.simplified ? `${run.simplified.attribute}:${run.simplified.also?.attribute ?? ''}` : '',
    run.passive.stormTier,
    run.passive.hotStreak ? 1 : 0,
    run.passive.grudge,
    run.gear.snowball,
    run.gear.glassBroken ? 1 : 0,
    run.stats.hints,
    run.blankEvolutionRules ? 1 : 0,
    run.scalingPassive ?? '',
    run.timeLeft === null ? 0 : 1,
    patienceBucket,
    comboWindowBucket,
  ].join('|');
};

const MultiplierIgnition: React.FC<Props> = memo(function MultiplierIgnition({
  ignition,
  run,
  enabled,
  wide = false,
  compact = false,
  landSeq,
  impactMs = FX_TIMING.flightMs,
  guardPress = false,
  onPress,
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
    [
      hasIgnition,
      primedSig,
      run?.weapons,
      run?.skillNodes,
      run?.weaponEvolutions,
      run?.growth,
      run?.fightScaling,
      run?.summitScaling,
      run?.passives,
    ]
  );

  const [stepIdx, setStepIdx] = useState<number>(() => (ignition ? 0 : -1));
  const [phase, setPhase] = useState<'primed' | 'tally' | 'settled'>(() =>
    ignition ? (animate ? 'tally' : 'settled') : 'primed'
  );
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const slamFnRef = useRef<(() => void) | null>(null);
  const prevLandSeqRef = useRef<number | undefined>(landSeq);
  const impactMsRef = useRef(impactMs);
  impactMsRef.current = impactMs;

  const baseScale = useSharedValue(1);
  const multScale = useSharedValue(1);
  const bonusScale = useSharedValue(1);
  const totalScale = useSharedValue(1);

  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    slamFnRef.current = null;

    if (!ignition || !breakdown) {
      setPhase('primed');
      setStepIdx(-1);
      baseScale.value = 1;
      multScale.value = 1;
      bonusScale.value = 1;
      totalScale.value = 1;
      return;
    }

    const lastIdx = breakdown.steps.length - 1;

    // Reduced motion / effects off: jump straight to settled equation with zero bounce/flames
    if (!animate) {
      setStepIdx(lastIdx);
      setPhase('settled');
      baseScale.value = 1;
      multScale.value = 1;
      bonusScale.value = 1;
      totalScale.value = 1;
      return;
    }

    const popValue = (sv: { value: number }) => {
      sv.value = withSequence(
        withTiming(SCALE.pop, { duration: fxMs(Math.round(MS.feedback * 0.55)), easing: EASE.pop }),
        withTiming(1, { duration: fxMs(Math.round(MS.feedback * 0.8)), easing: EASE.ui })
      );
    };

    // f0: immediately open tally on Step 0 (Cards base)
    setPhase('tally');
    setStepIdx(0);
    popValue(baseScale);

    // Distribute intermediate steps across 0..(impactMs - 32) scaled by fxMs so nothing finishes early
    const plannedImpact = Math.max(80, impactMsRef.current);
    const windowMs = Math.max(40, plannedImpact - 32);
    const extraStepCount = breakdown.steps.length - 1;
    let lastStepDelay = 0;
    for (let i = 1; i < breakdown.steps.length; i++) {
      const idx = i;
      const step = breakdown.steps[idx];
      const evenDelay = Math.round((idx / extraStepCount) * windowMs);
      const rawDelay = Math.min(cascadeDelay(idx, STAGGER.item), evenDelay);
      lastStepDelay = Math.max(lastStepDelay, rawDelay);
      timers.current.push(
        setTimeout(() => {
          setStepIdx(idx);
          if (step.kind === 'base') popValue(baseScale);
          else if (step.kind === 'mult') popValue(multScale);
          else popValue(bonusScale);
          // slot: 0 guarantees zero double-offset delay; amount climbs the musical pitch cleanly
          band.cue('multStep', { slot: 0, amount: idx });
        }, fxMs(rawDelay))
      );
    }

    // Payoff Slam fires on the exact lead `Beat.onLand` commit (`landSeq`),
    // never spoiling damage 180 ms early at 70 ms. Safety timeout catches non-flying kills or standalone previews.
    let slammed = false;
    const fireSlam = () => {
      if (slammed) return;
      slammed = true;
      slamFnRef.current = null;
      timers.current.forEach(clearTimeout);
      timers.current = [];
      setStepIdx(lastIdx);
      setPhase('settled');
      totalScale.value = 0.86;
      totalScale.value = withSequence(
        withTiming(SCALE.reward, { duration: fxMs(Math.round(MS.feedback * 0.7)), easing: EASE.pop }),
        withSpring(1, SPRING.lively)
      );
      band.cue('multSlam', { slot: 0, amount: breakdown.heatTier });
    };
    slamFnRef.current = fireSlam;

    const syncedToBeat = landSeq !== undefined;
    const slamAtMs = syncedToBeat
      ? Math.max(lastStepDelay + 55, plannedImpact + 120)
      : Math.max(lastStepDelay + 32, plannedImpact);
    timers.current.push(setTimeout(fireSlam, fxMs(slamAtMs)));

    return () => {
      slamFnRef.current = null;
      timers.current.forEach(clearTimeout);
      timers.current = [];
      cancelAnimation(baseScale);
      cancelAnimation(multScale);
      cancelAnimation(bonusScale);
      cancelAnimation(totalScale);
    };
  }, [ignition?.id, breakdown, animate, baseScale, multScale, bonusScale, totalScale]); // eslint-disable-line react-hooks/exhaustive-deps

  // Trigger final TOTAL slam on the exact frame AdventureRun's lead beat lands
  useEffect(() => {
    if (landSeq === undefined) {
      prevLandSeqRef.current = undefined;
      return;
    }
    if (prevLandSeqRef.current !== undefined && landSeq !== prevLandSeqRef.current) {
      slamFnRef.current?.();
    }
    prevLandSeqRef.current = landSeq;
  }, [landSeq]);

  const baseAnim = useAnimatedStyle(() => ({ transform: [{ scale: baseScale.value }] }));
  const multAnim = useAnimatedStyle(() => ({ transform: [{ scale: multScale.value }] }));
  const bonusAnim = useAnimatedStyle(() => ({ transform: [{ scale: bonusScale.value }] }));
  const totalAnim = useAnimatedStyle(() => ({ transform: [{ scale: totalScale.value }] }));
  /** Where the equation row sits inside the bar, so the `?` dot can float over its reserved slot */
  const [eqRowBox, setEqRowBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // If neither an ignition nor a live run is present, nothing to render
  if (!breakdown && !primed) return null;

  const showingSet = Boolean(breakdown && (phase !== 'primed' || !primed));
  const activeStep = showingSet && breakdown ? breakdown.steps[Math.max(0, Math.min(stepIdx, breakdown.steps.length - 1))] : null;

  const shownBase = showingSet && breakdown
    ? (phase === 'tally' && activeStep ? activeStep.baseAfter : breakdown.finalBase)
    : primed!.base;
  const shownMult = showingSet && breakdown
    ? (phase === 'tally' && activeStep ? activeStep.multAfter : breakdown.finalMult)
    : primed!.mult;
  const shownBonus = showingSet && breakdown
    ? (phase === 'tally' && activeStep ? activeStep.bonusAfter : breakdown.finalBonus)
    : 0;
  const shownTotal = showingSet && breakdown
    ? (phase === 'tally' ? Math.round(shownBase * shownMult + shownBonus) : breakdown.finalTotal)
    : primed!.total;
  const heatTier: HeatTier = showingSet && breakdown ? breakdown.heatTier : 0;

  const isBlazing = animate && phase === 'settled' && heatTier >= 2;
  const isNuclear = animate && phase === 'settled' && heatTier >= 3;
  const flamesActive = isBlazing && appActive;

  const isCompactBar = compact || (eqRowBox !== null && eqRowBox.w > 0 && eqRowBox.w < 376);
  const isUltraCompactBar = eqRowBox !== null && eqRowBox.w > 0 && eqRowBox.w < 268;
  const tagText = isCompactBar
    ? (!showingSet ? 'NEXT' : phase === 'tally' ? 'HIT' : 'LAST')
    : (!showingSet ? 'NEXT HIT' : phase === 'tally' ? 'HIT' : 'LAST HIT');
  const totalUnitText = isCompactBar ? 'dmg' : 'damage';
  const hasFinalBonus = showingSet && !!breakdown && breakdown.finalBonus > 0;
  const isCompactBonus = isCompactBar && hasFinalBonus;
  const pillValFont = { fontSize: scaleText(isCompactBonus ? 11 : 11.5, textScale) };
  const totalFont = { fontSize: scaleText(isCompactBonus ? 11.5 : 12.5, textScale) };

  const barHitSlop = wide
    ? { top: 8, bottom: 8, left: 4, right: 4 }
    : { top: 16, bottom: 0, left: 4, right: 4 };
  const infoDotHitSlop = wide
    ? { top: 12, bottom: 12, left: 12, right: 12 }
    : { top: 20, bottom: 0, left: 12, right: 12 };

  const tagBgFill = phase === 'tally' ? PAPER.gold : PAPER.cream;
  const tagStrokeColor = phase === 'tally' ? PAPER.goldEdge : '#BFA377';

  const eqRowContent = (
    <View
      style={[st.eqRow, isCompactBar && st.eqRowCompact, isCompactBonus && st.eqRowCompactBonus]}
      onLayout={e => {
        const { x, y, width, height } = e.nativeEvent.layout;
        setEqRowBox(prev =>
          prev && prev.x === x && prev.y === y && prev.w === width && prev.h === height
            ? prev
            : { x, y, w: width, h: height }
        );
      }}
    >
      <View
        style={[
          st.tagPill,
          HAS_SVG && st.tagPillChevron,
          isCompactBar && st.tagPillCompact,
          isCompactBonus && st.tagPillCompactBonus,
          !HAS_SVG && phase === 'tally' && st.tagPillLive,
          !HAS_SVG && showingSet && phase === 'settled' && st.tagPillLast,
        ]}
      >
        {HAS_SVG && (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%" viewBox="0 0 64 24" preserveAspectRatio="none">
              <Polygon
                points="2,2 55,2 63,12 55,23 2,23"
                fill="rgba(54, 41, 32, 0.16)"
              />
              <Polygon
                points="1,1 54,1 62,12 54,22 1,22"
                fill={tagBgFill}
                stroke={tagStrokeColor}
                strokeWidth={1.6}
                strokeLinejoin="round"
              />
            </Svg>
          </View>
        )}
        <Text style={[st.tagText, phase === 'tally' && st.tagTextLive, showingSet && phase === 'settled' && st.tagTextLast]} numberOfLines={1}>
          {tagText}
        </Text>
      </View>

      <View style={[st.eqMath, isCompactBar && st.eqMathCompact, isCompactBonus && st.eqMathCompactBonus]}>
        <Animated.View
          style={[
            st.basePill,
            !showingSet && st.primedEqPill,
            isCompactBar && st.pillCompact,
            isCompactBonus && st.pillCompactBonus,
            baseAnim,
          ]}
          testID="score-base-pill"
        >
          {!isUltraCompactBar && <Text style={[st.pillCap, !showingSet && st.primedEqCap]}>BASE</Text>}
          <Text style={[st.pillVal, !showingSet && st.primedEqVal, pillValFont]} numberOfLines={1}>{fmt(shownBase)}</Text>
        </Animated.View>

        <Text style={[st.op, !showingSet && st.opPrimed, isCompactBonus && st.opCompactBonus]}>×</Text>

        <Animated.View
          style={[
            st.multPill,
            !showingSet && st.primedEqPill,
            isCompactBar && st.pillCompact,
            isCompactBonus && st.pillCompactBonus,
            showingSet && shownMult > 1.01 && st.multPillHot,
            multAnim,
          ]}
          testID="score-mult-pill"
        >
          {!isUltraCompactBar && <Text style={[st.pillCap, !showingSet && st.primedEqCap]}>MULT</Text>}
          <Text style={[st.pillVal, !showingSet && st.primedEqVal, pillValFont]} numberOfLines={1}>{fmt(shownMult)}×</Text>
        </Animated.View>

        {hasFinalBonus && (
          <>
            <Text style={[st.op, !showingSet && st.opPrimed, isCompactBonus && st.opCompactBonus, shownBonus <= 0 && { opacity: 0.3 }]}>+</Text>
            <Animated.View
              style={[
                st.bonusPill,
                isCompactBar && st.pillCompact,
                isCompactBonus && st.pillCompactBonus,
                shownBonus <= 0 && { opacity: 0.3 },
                bonusAnim,
              ]}
              testID="score-bonus-pill"
            >
              <Text style={[st.pillVal, pillValFont]} numberOfLines={1}>{fmt(shownBonus)}</Text>
            </Animated.View>
          </>
        )}

        <Text style={[st.op, !showingSet && st.opPrimed, isCompactBonus && st.opCompactBonus]}>=</Text>

        <Animated.View style={[st.totalWrap, totalAnim]}>
          {isBlazing && (
            <>
              <FlameTongue color={isNuclear ? '#38BDF8' : '#FB923C'} offset={-24} delay={0} active={flamesActive} />
              <FlameTongue color={isNuclear ? '#FDE047' : '#FACC15'} offset={0} delay={70} active={flamesActive} />
              <FlameTongue color={isNuclear ? '#22D3EE' : '#F97316'} offset={22} delay={130} active={flamesActive} />
            </>
          )}
          <View
            style={[
              st.totalBadge,
              !showingSet && st.totalBadgePrimed,
              isCompactBar && st.totalBadgeCompact,
              isCompactBonus && st.totalBadgeCompactBonus,
              showingSet && heatTier === 1 && st.totalHot,
              showingSet && heatTier === 2 && st.totalBlazing,
              showingSet && heatTier === 3 && st.totalNuclear,
            ]}
          >
            <Text
              testID="multiplier-ignition-total"
              style={[st.totalText, totalFont, showingSet && heatTier >= 2 && { color: '#FFFFFF' }]}
              numberOfLines={1}
            >
              {fmt(shownTotal)}
            </Text>
            <Text
              style={[
                st.totalUnit,
                { fontSize: scaleText(11, textScale) },
                showingSet && heatTier >= 2 && { color: 'rgba(255,255,255,0.92)' },
              ]}
              numberOfLines={1}
            >
              {totalUnitText}
            </Text>
          </View>
        </Animated.View>
      </View>

      {/* Reserved slot for the `?` dot: the real button floats over it as a SIBLING of the bar button
          (a button inside a button is invalid HTML and React-DOM errors on it) */}
      <View style={[st.infoSpacer, isCompactBonus && st.infoSpacerCompactBonus]} />
    </View>
  );

  const inner = (
    <View
      style={[
        st.bar,
        !showingSet && st.barPrimed,
        isCompactBar && st.barCompact,
        isCompactBonus && st.barCompactBonus,
        showingSet && heatTier === 1 && st.barHot,
        showingSet && heatTier === 2 && st.barBlazing,
        showingSet && heatTier === 3 && st.barNuclear,
      ]}
    >
      <PaperTextureLayer tone="kraft" opacity={showingSet && heatTier >= 2 ? 0.22 : 0.35} />
      <View pointerEvents="none" style={st.barTopRim} />
      {!showingSet && <View pointerEvents="none" style={st.barPrimedStitch} />}
      {/* Single crisp 3-zone fixed-geometry Balatro Equation — ZERO horizontal reflow */}
      {eqRowContent}
    </View>
  );

  if (onPress) {
    // Before the first layout pass, fall back to the bar's static border + padding geometry
    const rowX = eqRowBox?.x ?? 7.5;
    const rowY = eqRowBox?.y ?? 3.5;
    const rowH = eqRowBox?.h ?? 22;
    return (
      <View style={st.outerWrap}>
        <TouchableOpacity
          testID="multiplier-ignition"
          onPress={guardPress ? NOOP_PRESS : onPress}
          onLongPress={guardPress ? onPress : undefined}
          delayLongPress={250}
          hitSlop={barHitSlop}
          activeOpacity={guardPress ? 1 : 0.85}
          accessibilityRole="button"
          accessibilityLabel={`${showingSet ? (ignition?.math.matchType ? `Last hit (${ignition.math.matchType})` : 'Last hit') : 'Next hit'}: ${fmt(shownTotal)} damage (Base ${fmt(shownBase)} times ${fmt(shownMult)}). ${guardPress ? 'Hold or tap question mark for full damage breakdown.' : 'Tap for full damage breakdown.'}`}
          style={st.wrap}
        >
          {inner}
        </TouchableOpacity>
        {/* Explicit `?` stays 1-tap instant even while the thumb-zone guard is on */}
        <TouchableOpacity
          testID="score-info-dot"
          onPress={onPress}
          hitSlop={infoDotHitSlop}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Inspect damage breakdown"
          style={[
            st.infoDot,
            isCompactBonus && st.infoDotCompactBonus,
            st.infoDotFloat,
            { top: rowY + (rowH - (isCompactBonus ? 19 : 21)) / 2, right: rowX },
          ]}
        >
          <View pointerEvents="none" style={st.infoDotStitch} />
          <Text style={st.infoText}>?</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={st.outerWrap}>
      <View testID="multiplier-ignition" style={st.wrap}>
        {inner}
      </View>
    </View>
  );
}, (prev, next) => {
  if (
    prev.ignition !== next.ignition ||
    prev.enabled !== next.enabled ||
    prev.wide !== next.wide ||
    prev.compact !== next.compact ||
    prev.landSeq !== next.landSeq ||
    prev.impactMs !== next.impactMs ||
    prev.guardPress !== next.guardPress ||
    prev.onPress !== next.onPress
  ) {
    return false;
  }
  // Once a match ignition has landed, `primed` is never displayed — ignore 250ms `run` tick reference churn!
  if (next.ignition !== null && prev.ignition !== null) return true;
  if (prev.run === next.run) return true;
  if (!prev.run || !next.run) return false;
  return (
    prev.run.weapons === next.run.weapons &&
    prev.run.skillNodes === next.run.skillNodes &&
    prev.run.weaponEvolutions === next.run.weaponEvolutions &&
    prev.run.growth === next.run.growth &&
    prev.run.fightScaling === next.run.fightScaling &&
    prev.run.summitScaling === next.run.summitScaling &&
    prev.run.passives === next.run.passives &&
    primedRunSignature(prev.run) === primedRunSignature(next.run)
  );
});

const NOOP_PRESS = () => {};

const st = StyleSheet.create({
  outerWrap: {
    width: '100%',
    position: 'relative',
    zIndex: 30,
  },
  wrap: {
    width: '100%',
  },
  bar: {
    position: 'relative',
    backgroundColor: '#AC8B5C',
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#8A6A42',
    borderBottomColor: PAPER.corrugated,
    paddingHorizontal: 6,
    paddingVertical: 3,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  barPrimed: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldDark,
    borderBottomColor: PAPER.goldEdge,
  },
  barTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.4,
    backgroundColor: PAPER_RIM.light,
  },
  barPrimedStitch: {
    position: 'absolute',
    top: 2,
    right: 2.5,
    bottom: 2,
    left: 2.5,
    borderRadius: 6.5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(130, 88, 12, 0.36)',
  },
  barCompact: {
    paddingHorizontal: 4,
  },
  barCompactBonus: {
    paddingHorizontal: 2.5,
  },
  barHot: {
    borderColor: '#B86314',
    backgroundColor: '#C57B2E',
  },
  barBlazing: {
    borderColor: PAPER.crimsonDark,
    backgroundColor: '#7B2B1E',
  },
  barNuclear: {
    borderColor: '#1F6C9C',
    backgroundColor: '#1E344D',
  },
  eqRow: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
    minHeight: 23,
  },
  eqRowCompact: {
    gap: 2,
  },
  eqRowCompactBonus: {
    gap: 1.5,
  },
  eqMath: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    overflow: 'hidden',
  },
  eqMathCompact: {
    gap: 2,
  },
  eqMathCompactBonus: {
    gap: 1,
  },
  tagPill: {
    position: 'relative',
    minWidth: 54,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAPER.cream,
    borderRadius: 5,
    borderWidth: 1.2,
    borderColor: PAPER.kraftRim,
    paddingLeft: 5.5,
    paddingRight: 10,
    paddingVertical: 2,
  },
  tagPillChevron: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: 0,
  },
  tagPillCompact: {
    minWidth: 42,
    paddingLeft: 4.5,
    paddingRight: 9,
  },
  tagPillCompactBonus: {
    minWidth: 35,
    paddingLeft: 3.5,
    paddingRight: 7,
  },
  tagPillLast: {
    backgroundColor: PAPER.cream,
    borderWidth: 1.2,
    borderColor: PAPER.kraftRim,
  },
  tagPillLive: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
  },
  tagText: {
    position: 'relative',
    zIndex: 2,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.3,
    color: INK,
  },
  tagTextLast: {
    color: INK,
  },
  tagTextLive: {
    color: INK,
  },
  basePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#1E6F9A',
    borderRadius: 5,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#134C6B',
    paddingHorizontal: 5.5,
    paddingVertical: 1,
    minWidth: 46,
    justifyContent: 'center',
  },
  multPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#B5452A',
    borderRadius: 5,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#7D2C1A',
    paddingHorizontal: 5.5,
    paddingVertical: 1,
    minWidth: 44,
    justifyContent: 'center',
  },
  multPillHot: {
    backgroundColor: PAPER.crimson,
    borderColor: PAPER.crimsonDark,
  },
  bonusPill: {
    backgroundColor: PAPER.terracotta,
    borderRadius: 5,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#8E3E12',
    paddingHorizontal: 5,
    paddingVertical: 1,
    justifyContent: 'center',
  },
  pillCompact: {
    minWidth: 0,
    paddingHorizontal: 4,
    gap: 2,
  },
  pillCompactBonus: {
    minWidth: 0,
    paddingHorizontal: 2.5,
    gap: 1.5,
  },
  // One cohesive warm honey-gold stitched ribbon in idle NEXT mode (`t1_out_03.jpg` — zero fragmented mini-boxes)
  primedEqPill: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderBottomWidth: 0,
    paddingHorizontal: 1.5,
    minWidth: 0,
  },
  primedEqCap: {
    color: '#5C3D12',
  },
  primedEqVal: {
    color: INK,
  },
  pillCap: {
    fontSize: 11,
    fontWeight: '900',
    color: 'rgba(255,253,247,0.88)',
    letterSpacing: 0.25,
  },
  pillVal: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  op: {
    fontSize: 11.5,
    fontWeight: '900',
    color: '#FFFDF7',
  },
  opCompactBonus: {
    fontSize: 11,
  },
  opPrimed: {
    color: '#5C3D12',
  },
  totalWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flame: {
    position: 'absolute',
    top: -2.5,
    width: 6.5,
    height: 7,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    marginLeft: -3.25,
  },
  totalBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: PAPER.gold,
    borderRadius: 6,
    borderWidth: 1.3,
    borderBottomWidth: 2.2,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 7,
    paddingVertical: 1,
    minWidth: 56,
  },
  totalBadgeCompact: {
    minWidth: 0,
    paddingHorizontal: 5,
    gap: 2,
  },
  totalBadgeCompactBonus: {
    minWidth: 0,
    paddingHorizontal: 3,
    gap: 1.5,
  },
  totalBadgePrimed: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderBottomWidth: 0,
    paddingHorizontal: 2,
    minWidth: 0,
  },
  totalHot: {
    backgroundColor: '#F3B42D',
  },
  totalBlazing: {
    backgroundColor: PAPER.crimson,
    borderColor: PAPER.goldLight,
  },
  totalNuclear: {
    backgroundColor: '#1E73B8',
    borderColor: '#9CD8F7',
  },
  totalText: {
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.2,
  },
  totalUnit: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '800',
    color: INK,
  },
  infoSpacer: {
    width: 23,
    flexShrink: 0,
  },
  infoSpacerCompactBonus: {
    width: 20,
  },
  infoDot: {
    width: 21,
    height: 21,
    borderRadius: 6,
    backgroundColor: PAPER.cream,
    borderWidth: 1.35,
    borderBottomWidth: 2.2,
    borderColor: '#B89B6E',
    borderBottomColor: '#8B6B40',
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  infoDotCompactBonus: {
    width: 19,
    height: 19,
  },
  infoDotStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 3.5,
    borderWidth: 0.9,
    borderStyle: 'dashed',
    borderColor: 'rgba(136, 102, 64, 0.55)',
  },
  infoDotFloat: {
    position: 'absolute',
    zIndex: 2,
  },
  infoText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
});

export default MultiplierIgnition;
