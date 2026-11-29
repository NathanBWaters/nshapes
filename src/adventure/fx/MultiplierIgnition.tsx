/**
 * Live Balatro-Style Score Equation Bar (`MultiplierIgnition`).
 *
 * Docked permanently in the HUD (never covering the card board, zero reflow):
 *   [ NEXT / LIVE / LAST ]  [ BASE  19.3 ]  ×  [ MULT  2× ]  =  [  39  ]  ?
 *   Cards 9 · +2.3 Blast · +3 Heavy Hitter · +5 Rally Horn · ×2 Rainbow
 *
 * - Before the first Set: displays your live primed NEXT SET equation so anyone
 *   joining a Twitch stream understands the build's engine immediately.
 * - When a Set lands: steps through every itemized Base contributor, Multiplier,
 *   Power boost, and Turn Follow-up using `src/utils/motion.ts` tokens (`MS`,
 *   `EASE`, `SPRING`, `STAGGER`, `cascadeDelay`, `SCALE`) with zero layout shift.
 * - After settling: stays cleanly readable as the persistent Last Set receipt
 *   until the next Set. Tapping anywhere opens the full itemized breakdown in
 *   `HudInspector` while pausing the clock.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { cascadeDelay, EASE, MS, SCALE, SPRING, STAGGER } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { arcanaRules, getArcana } from '../data/arcana';
import { getWeaponEvolution } from '../data/evolutions';
import { PARRY_RULES } from '../data/parry';
import { BASE_RULES, SURGE_RULES } from '../data/rules';
import { evaluateWeaponSynergyDamage } from '../data/synergy';
import { growthModifiers } from '../data/weaponGrowth';
import { synergyCtxOf } from '../engine/fight';
import {
  EVOLUTION_CHASSIS,
  activeWeaponEvolutions,
  effectiveWeaponIdAt,
  effectiveWeaponLevelAt,
  getSkillNode,
  liveRules,
  liveSources,
} from '../engine/sources';
import { PASSIVE_TUNING } from '../data/passives';
import type { Condition, Scale, Trigger } from '../rules/types';
import type { RunState, SetIgnition } from '../types';
import { INK } from '../components/ui';
import { fxMs } from './clock';
import { FX_TIMING } from './script';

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
  /** Formatted delta ("9", "+3", "×2", "+11") */
  value: string;
  kind: 'base' | 'mult' | 'bonus';
  /** Running equation numbers right after this step fires */
  baseAfter: number;
  multAfter: number;
  bonusAfter: number;
  note?: string;
}

export interface BalatroBreakdown {
  steps: TallyStep[];
  finalBase: number;
  finalMult: number;
  finalBonus: number;
  finalTotal: number;
  heatTier: HeatTier;
  /** Compact single-line summary pieces shown in Row 2 at rest */
  receiptLine: string;
}

export interface PrimedEquation {
  base: number;
  mult: number;
  total: number;
  items: { label: string; value: string; kind: 'base' | 'mult'; note?: string }[];
  summaryLine: string;
}

const fmt = (n: number): string => {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? rounded.toLocaleString() : rounded.toFixed(1);
};

export const heatTierFor = (total: number): HeatTier =>
  total >= 200 ? 3 : total >= 60 ? 2 : total >= 20 ? 1 : 0;

/** Compact label helper so receipts read cleanly at 320px/375px phone widths. */
const shortLabel = (label: string): string => {
  const lower = label.toLowerCase();
  if (lower === 'rainbow strike') return 'Rainbow';
  if (lower.includes('perfect parry')) return 'Perfect Parry';
  if (lower.includes('counter parry')) return 'Parry';
  if (lower.includes('stagger')) return 'Stagger';
  if (lower.includes('holo')) return 'Holo';
  if (lower.includes('synergy')) return 'Synergy';
  if (lower.includes('active evolution') || lower.includes('evolved')) return 'Evolved';
  if (lower.includes('hot streak')) return 'Hot Streak';
  if (lower.includes('next-set')) return 'Charged';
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
      label: m.flatBonus > 0 ? 'BASE' : 'SET',
      value: fmt(legacyPreSurge > 1 ? preSurgeBase : baseWithFlat),
      color: INK,
      bg: COLORS.canvasWhite,
      kind: 'base',
    },
  ];

  if (legacyPreSurge > 1) {
    steps.push({ key: 'surge', label: 'SURGE', value: `×${fmt(legacyPreSurge)}`, color: '#FFFFFF', bg: '#DB2777', kind: 'mult' });
    if (m.flatBonus > 0) {
      steps.push({ key: 'flat', label: 'GEAR', value: `+${fmt(m.flatBonus)}`, color: INK, bg: '#FEF3C7', kind: 'extra' });
    }
  }

  let sawHolo = false;
  let sawEvo = false;
  for (let i = 0; i < (m.multItems?.length ?? 0); i++) {
    const item = m.multItems![i];
    if (Math.abs(item.amount - 1) < 0.01) continue;
    const lower = item.label.toLowerCase();
    let short = item.label.toUpperCase();
    let bg = '#EA580C';
    let color = '#FFFFFF';
    if (lower.includes('surge')) { short = 'SURGE'; bg = '#DB2777'; }
    else if (lower.includes('holo')) { short = 'HOLO'; bg = '#7C3AED'; sawHolo = true; }
    else if (lower.includes('rainbow')) { short = 'RAINBOW'; bg = '#D97706'; }
    else if (lower.includes('perfect parry')) { short = 'PERFECT PARRY'; bg = COLORS.actionYellow; color = INK; }
    else if (lower.includes('parry')) { short = 'PARRY'; bg = '#0F766E'; }
    else if (lower.includes('stagger')) { short = 'STAGGER'; bg = '#0D9488'; }
    else if (lower.includes('evolution') || lower.includes('evolved')) { short = 'EVOLVED'; bg = '#C2410C'; sawEvo = true; }
    else if (lower.includes('hot streak')) { short = 'STREAK'; bg = '#EA580C'; }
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
  const cardLabel = legacyPreSurge > 1
    ? `Cards ${fmt(m.cards)} ×${fmt(legacyPreSurge)} Surge`
    : (m.cardBonus ?? 0) > 0
      ? `Cards ${m.baseCards ?? (m.cardCount ?? 3) * BASE_RULES.cardBasePoints} (+${fmt(m.cardBonus!)})`
      : `${m.cardCount ?? 3} Cards`;
  steps.push({
    key: 'cards',
    label: cardLabel,
    value: fmt(base),
    kind: 'base',
    baseAfter: base,
    multAfter: mult,
    bonusAfter: bonus,
    note: m.cardBonusNote ?? `${m.cardCount ?? 3} matched cards`,
  });

  // 2. Collateral cards destroyed with the Set (Blast / Laser / Ricochet / Link)
  const collLabels: [keyof typeof m.collateral, string][] = [
    ['explosion', 'Blast'],
    ['laser', 'Laser'],
    ['ricochet', 'Ricochet'],
    ['connected', 'Link'],
  ];
  for (const [key, label] of collLabels) {
    const raw = m.collateral[key] ?? 0;
    if (raw <= 0) continue;
    const add = raw * legacyPreSurge;
    base += add;
    steps.push({
      key: `col-${key}`,
      label,
      value: `+${fmt(add)}`,
      kind: 'base',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'collateral cards',
    });
  }

  // 3. Every itemized flat contributor (Piñata, Purity, Traps, Heavy Hitter, Weapons, Passives, Active Evolution, Growth)
  if (m.flatItems && m.flatItems.length > 0) {
    for (let i = 0; i < m.flatItems.length; i++) {
      const item = m.flatItems[i];
      if (item.amount === 0) continue;
      base = Math.max(0, base + item.amount);
      steps.push({
        key: `flat-${i}`,
        label: shortLabel(item.label),
        value: `${item.amount > 0 ? '+' : ''}${fmt(item.amount)}`,
        kind: 'base',
        baseAfter: base,
        multAfter: mult,
        bonusAfter: bonus,
        note: item.note,
      });
    }
  } else if (m.flatBonus !== 0) {
    base = Math.max(0, base + m.flatBonus);
    steps.push({
      key: 'flat-0',
      label: 'Gear',
      value: `${m.flatBonus > 0 ? '+' : ''}${fmt(m.flatBonus)}`,
      kind: 'base',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'per-Set bonuses',
    });
  }

  // 4. Every itemized multiplier (Holo, Active Evolution, Rainbow, Parry, Stagger, Hot Streak, Arcana, etc.)
  let sawHoloMult = false;
  let sawEvoMult = false;
  for (let i = 0; i < (m.multItems?.length ?? 0); i++) {
    const item = m.multItems![i];
    if (Math.abs(item.amount - 1) < 0.01) continue;
    const lower = item.label.toLowerCase();
    if (lower.includes('holo')) sawHoloMult = true;
    if (lower.includes('evolution') || lower.includes('evolved')) sawEvoMult = true;
    mult *= item.amount;
    steps.push({
      key: `mult-${i}`,
      label: shortLabel(item.label),
      value: `×${fmt(item.amount)}`,
      kind: 'mult',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: item.note,
    });
  }

  // Fallback for direct holoMultiplier / activeEvoMultiplier fields if not itemized in multItems
  if (!sawHoloMult && m.holoMultiplier && m.holoMultiplier > 1.01) {
    mult *= m.holoMultiplier;
    steps.push({
      key: 'mult-holo',
      label: 'Holo',
      value: `×${fmt(m.holoMultiplier)}`,
      kind: 'mult',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'Holo card multiplier (+0.2× each)',
    });
  }
  if (!sawEvoMult && m.activeEvoMultiplier && m.activeEvoMultiplier > 1.01) {
    mult *= m.activeEvoMultiplier;
    steps.push({
      key: 'mult-evo',
      label: 'Evolved',
      value: `×${fmt(m.activeEvoMultiplier)}`,
      kind: 'mult',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'Active Evolution additive multiplier',
    });
  }

  // 5. Post-mult extra Set damage (Purity chain, Traps defused, Ignition Bursts)
  for (let i = 0; i < (m.extraItems?.length ?? 0); i++) {
    const item = m.extraItems![i];
    if (item.amount === 0) continue;
    const amt = Math.round(item.amount * 10) / 10;
    bonus += amt;
    steps.push({
      key: `extra-${i}`,
      label: shortLabel(item.label),
      value: `+${fmt(amt)}`,
      kind: 'bonus',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: item.note,
    });
  }

  // 7. Follow-up damage lines fired during the same turn (Rally Horn, Free Set, Piñata, Blast rules, etc.)
  for (let i = 0; i < (ignition.followUps?.length ?? 0); i++) {
    const f = ignition.followUps![i];
    if (f.amount <= 0) continue;
    bonus += f.amount;
    steps.push({
      key: `fu-${i}`,
      label: shortLabel(f.label),
      value: `+${fmt(f.amount)}`,
      kind: 'bonus',
      baseAfter: base,
      multAfter: mult,
      bonusAfter: bonus,
      note: 'triggered follow-up',
    });
  }

  const finalTotal = Math.round(ignition.turnDamage ?? m.hit);
  const receiptLine = steps
    .map(s => (s.key === 'cards' ? s.label : `${s.value} ${s.label}`))
    .join(' · ');

  return {
    steps,
    finalBase: Math.round(base * 10) / 10,
    finalMult: Math.round(mult * 100) / 100,
    finalBonus: Math.round(bonus * 10) / 10,
    finalTotal,
    heatTier: heatTierFor(finalTotal),
    receiptLine,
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

const scaleCountForState = (run: RunState, per: Scale): number => {
  switch (per) {
    case 'boardCard': return run.board.length;
    case 'missingHeart': return run.hearts !== null && run.maxHearts !== null ? Math.max(0, run.maxHearts - run.hearts) : 0;
    case 'heart': return run.hearts ?? 0;
    case 'hint': return run.stats.hints;
    case 'grace': return run.stats.graces;
    case 'link': return run.connections.length;
    case 'combo': return run.combo;
    case 'bonusCard': return run.board.filter(c => (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || !!c.holo).length;
    case 'burning': return run.board.filter(c => c.onFire).length;
    case 'evolution':
    case 'activeEvos': return activeWeaponEvolutions(run.weaponEvolutions ?? []).length;
    case 'grudgeReleased': return run.passive.grudge;
    default:
      return run.synergy ? (run.synergy[per as keyof typeof run.synergy] ?? 0) : 0;
  }
};

const primedConditionsHold = (run: RunState, when: Condition[] | undefined): boolean => {
  if (!when?.length) return true;
  const activeEvos = activeWeaponEvolutions(run.weaponEvolutions ?? []);
  return when.every(c => {
    switch (c.kind) {
      case 'heartsAtMost': return run.hearts !== null && run.hearts <= c.n;
      case 'heartsFull': return run.hearts !== null && run.maxHearts !== null && run.hearts >= run.maxHearts;
      case 'comboAtLeast': return run.combo >= c.n;
      case 'noMistakesThisFight': return run.mistakes === 0;
      case 'evolutionActive': return activeEvos.length > 0;
      case 'activeEvosAtLeast': return activeEvos.length >= c.n;
      case 'weaponEvolved':
        return c.weaponId
          ? activeEvos.some(e => e.weaponId === c.weaponId)
          : activeEvos.length > 0;
      case 'synergyAtLeast':
        return (run.synergy?.[c.attr] ?? 0) >= c.n;
      case 'boardAtLeast': return run.board.length >= c.n;
      case 'foeHpBelow': return run.foeMaxHp > 0 && run.foeHp > 0 && run.foeHp / run.foeMaxHp < c.fraction;
      case 'grudgeAtLeast': return run.passive.grudge >= c.n;
      case 'frozen': return run.frozenMs > 0;
      // Chance, Rainbow, Hinted, HoloInSet, diffCount, and timing depend on the exact Set played — don't promise them in NEXT
      default: return false;
    }
  });
};

const primedTriggerNote = (run: RunState, key: string, t: Trigger): string | null => {
  if (t.on === 'firstSetOfWave') return run.setsThisWave === 0 ? 'Wave opener primed' : null;
  if (t.on === 'everyNthSet') return t.n > 0 && (run.matches + 1) % t.n === 0 ? `Set #${run.matches + 1} (every ${ordinal(t.n)} Set) primed` : null;
  if (t.on === 'setsWithin') {
    const times = (run.ruleState[key]?.times ?? []).filter(x => run.elapsedMs - x <= t.withinMs);
    return times.length >= t.count - 1 ? `${t.count} fast Sets primed` : null;
  }
  if (t.on === 'grudgeRelease') return run.passives.includes('grudge') && run.passive.grudge > 0 ? `${run.passive.grudge} Grudge primed` : null;
  if (t.on === 'set') return 'Triggers on next Set';
  return null;
};

const primedRuleLabel = (run: RunState, key: string, callout?: string): string => {
  const base = key.split('#')[0];
  if (base.startsWith('node:')) return getSkillNode(base.slice(5))?.name ?? callout?.replace(/!$/, '') ?? 'Skill';
  if (base.startsWith('evo:')) return getWeaponEvolution(base.slice(4))?.name ?? callout?.replace(/!$/, '') ?? 'Evolution';
  const slot = /^w(\d+):(.*)$/.exec(base);
  if (slot) return run.weapons[Number(slot[1])]?.name ?? slot[2];
  return callout?.replace(/!$/, '') ?? 'Bonus';
};

/**
 * Pure primed Next-Set preview: tells players & Twitch viewers what a plain
 * 3-card Set is primed to hit for RIGHT NOW before they tap anything (plus any
 * currently selected Holo cards).
 */
export const computePrimedEquation = (run: RunState): PrimedEquation => {
  const surge = run.surge?.active ? SURGE_RULES.multiplier : 1;
  const activeEvos = activeWeaponEvolutions(run.weaponEvolutions ?? []);
  const selectedHolo = run.board.filter(c => c.selected && c.holo).length;
  const items: PrimedEquation['items'] = [];
  let base = 3 * BASE_RULES.cardBasePoints;
  items.push({
    label: '3 cards',
    value: fmt(base),
    kind: 'base',
    note: `Base ${BASE_RULES.cardBasePoints} damage per card`,
  });

  if (selectedHolo > 0) {
    const holoFlat = selectedHolo * BASE_RULES.holoCardBonus;
    base += holoFlat;
    items.push({
      label: selectedHolo === 1 ? 'Holo card' : `${selectedHolo} Holo cards`,
      value: `+${fmt(holoFlat)}`,
      kind: 'base',
      note: `+${BASE_RULES.holoCardBonus} base per selected Holo card`,
    });
  }

  if (run.bonusDamagePerMatch !== 0) {
    base += run.bonusDamagePerMatch;
    items.push({ label: 'Heavy Hitter', value: `+${fmt(run.bonusDamagePerMatch)}`, kind: 'base', note: 'Workshop upgrade' });
  }

  if ((run.fightBaseDamageBonus ?? 0) !== 0) {
    base += run.fightBaseDamageBonus;
    items.push({ label: 'Forged Base', value: `+${fmt(run.fightBaseDamageBonus)}`, kind: 'base', note: 'Permanent fight base damage' });
  }

  const synergyCtx = run.synergy ? synergyCtxOf(run) : undefined;
  const sourceInput = {
    skillNodes: run.skillNodes,
    weapons: run.weapons,
    weaponEvolutions: run.weaponEvolutions ?? [],
    weaponBuilds: run.weaponBuilds,
    synergy: run.synergy,
    synergyCtx,
    growth: growthModifiers(run.growth ?? {}),
  };
  const sources = liveSources(sourceInput);
  let gearFlat = 0;
  let hintFlat = 0;
  for (const { source } of sources) {
    gearFlat += source.modifiers?.setDamage ?? 0;
    hintFlat += (source.modifiers?.hintHeldDamage ?? 0) * run.stats.hints;
  }
  if (gearFlat !== 0) {
    base += gearFlat;
    items.push({ label: 'Gear', value: `${gearFlat > 0 ? '+' : ''}${fmt(gearFlat)}`, kind: 'base', note: 'Standing weapon & skill bonuses' });
  }
  if (hintFlat > 0) {
    base += hintFlat;
    items.push({ label: 'Hints held', value: `+${fmt(hintFlat)}`, kind: 'base', note: `${run.stats.hints} hints held` });
  }

  // Live 15-Node Synergy Graph weapon damage hooks
  if (run.synergy && synergyCtx) {
    let synergyFlat = 0;
    for (let i = 0; i < run.weapons.length; i++) {
      const effId = effectiveWeaponIdAt(run.weapons, i);
      const effLv = effectiveWeaponLevelAt(run.weapons, i, run.weaponBuilds);
      synergyFlat += evaluateWeaponSynergyDamage(effId, effLv, run.synergy, synergyCtx).total;
    }
    if (synergyFlat > 0) {
      base += synergyFlat;
      items.push({ label: 'Synergy', value: `+${fmt(synergyFlat)}`, kind: 'base', note: 'Live Synergy Graph scaling' });
    }
  }

  // Missing-heart / baseline Scrappy passive (Orange Tabby) & stored Grudge (Badger)
  if (run.passives.includes('scrappy') && run.hearts !== null && run.maxHearts !== null) {
    const missing = Math.max(0, run.maxHearts - run.hearts);
    const scrappyTuning = PASSIVE_TUNING.scrappy as Record<string, number>;
    const scrappyBase = (scrappyTuning['scrappy.base'] ?? 0) +
      sources.reduce((s, x) => s + (x.source.modifiers?.passiveTuning?.['scrappy.base'] ?? 0), 0);
    const perHeart = (scrappyTuning['scrappy.perHeart'] ?? 0) +
      sources.reduce((s, x) => s + (x.source.modifiers?.passiveTuning?.['scrappy.perHeart'] ?? 0), 0);
    const scrappyDmg = scrappyBase + missing * perHeart;
    if (scrappyDmg > 0) {
      base += scrappyDmg;
      items.push({ label: 'Scrappy', value: `+${fmt(scrappyDmg)}`, kind: 'base', note: missing > 0 ? `${missing} missing ♥` : 'baseline bonus' });
    }
  }
  if (run.passives.includes('grudge') && run.passive.grudge > 0) {
    const perGrudge = PASSIVE_TUNING.grudge['grudge.damage'] +
      sources.reduce((s, x) => s + (x.source.modifiers?.passiveTuning?.['grudge.damage'] ?? 0), 0);
    const grudgeDmg = run.passive.grudge * perGrudge;
    if (grudgeDmg > 0) {
      base += grudgeDmg;
      items.push({ label: 'Grudge', value: `+${fmt(grudgeDmg)}`, kind: 'base', note: `${run.passive.grudge} stored mistake${run.passive.grudge === 1 ? '' : 's'}` });
    }
  }

  // Snowball & Glass Sword standing bonuses
  const snowStep = sources.reduce((s, x) => s + (x.source.modifiers?.snowballStep ?? 0), 0);
  if (snowStep > 0 && run.gear.snowball > 0) {
    const snowDmg = run.gear.snowball * snowStep;
    base += snowDmg;
    items.push({ label: 'Snowball', value: `+${fmt(snowDmg)}`, kind: 'base', note: `${run.gear.snowball} Sets rolled` });
  }
  const glassDmg = sources.reduce((s, x) => s + (x.source.modifiers?.glassDamage ?? 0), 0);
  if (glassDmg > 0 && !run.gear.glassBroken) {
    base += glassDmg;
    items.push({ label: 'Glass Sword', value: `+${fmt(glassDmg)}`, kind: 'base', note: 'Unbroken window active' });
  }

  // Active Shading Surge & Stagger flat bonuses
  if (run.surge?.active && SURGE_RULES.flatBonus > 0) {
    base += SURGE_RULES.flatBonus;
    items.push({ label: 'Shading Surge', value: `+${fmt(SURGE_RULES.flatBonus)}`, kind: 'base', note: 'Active Surge flat bonus' });
  }
  if (run.parry?.phase === 'staggered' && PARRY_RULES.staggerFlatBonus > 0) {
    base += PARRY_RULES.staggerFlatBonus;
    items.push({ label: 'Staggered', value: `+${fmt(PARRY_RULES.staggerFlatBonus)}`, kind: 'base', note: 'Foe staggered by Parry' });
  }

  // Active per-weapon Evolution flat bonus (+8 base per active evolution)
  if (activeEvos.length > 0) {
    const evoFlat = activeEvos.length * EVOLUTION_CHASSIS.setFlatDamage;
    base += evoFlat;
    const names = activeEvos.map(e => getWeaponEvolution(e.evoId)?.name ?? 'Evolution').join(', ');
    items.push({ label: names, value: `+${fmt(evoFlat)}`, kind: 'base', note: `+${EVOLUTION_CHASSIS.setFlatDamage} per active Evolution` });
  }

  // Primed deterministic Set-triggered flat damage rules (Rally Horn, Clarity Lens, Revenge Linker, War Drum, etc.)
  for (const kr of liveRules(sourceInput)) {
    const note = primedTriggerNote(run, kr.key, kr.rule.trigger);
    if (!note || !primedConditionsHold(run, kr.rule.when)) continue;
    let ruleFlat = 0;
    for (const e of kr.rule.effects) {
      if (e.do === 'damage' && e.amount > 0) {
        const times = e.per ? scaleCountForState(run, e.per) : 1;
        if (times > 0) ruleFlat += e.amount * times;
      } else if (e.do === 'cashIn') {
        const held = e.resource === 'hints' ? run.stats.hints : run.stats.graces;
        if (held > 0) ruleFlat += held * e.damageEach;
      }
    }
    if (ruleFlat > 0) {
      base += ruleFlat;
      items.push({
        label: primedRuleLabel(run, kr.key, kr.rule.callout),
        value: `+${fmt(ruleFlat)}`,
        kind: 'base',
        note,
      });
    }
  }
  base = Math.max(0, Math.round(base * 10) / 10);

  let mult = 1;
  if (selectedHolo > 0) {
    const holoMult = Math.round((1 + selectedHolo * BASE_RULES.holoCardMult) * 100) / 100;
    mult *= holoMult;
    items.push({
      label: 'Holo',
      value: `×${fmt(holoMult)}`,
      kind: 'mult',
      note: `+${BASE_RULES.holoCardMult}× per Holo card in Set`,
    });
  }
  if (surge > 1) {
    mult *= surge;
    items.push({
      label: 'Shading Surge',
      value: `×${fmt(surge)}`,
      kind: 'mult',
      note: '4-trait Shading Surge multiplier',
    });
  }
  // Active per-weapon Evolution additive multiplier (+0.2× per active evolution)
  if (activeEvos.length > 0) {
    const extraPerEvo = sources.reduce((s, x) => s + (x.source.modifiers?.evoAdditiveMultBonus ?? 0), 0);
    const perEvoStep = EVOLUTION_CHASSIS.setAdditiveMult + extraPerEvo;
    const evoMult = Math.round((1 + activeEvos.length * perEvoStep) * 100) / 100;
    if (evoMult > 1.005) {
      mult *= evoMult;
      const evoLabel =
        activeEvos.length === 1
          ? (getWeaponEvolution(activeEvos[0].evoId)?.name ?? 'Evolved')
          : `${activeEvos.length}× Evolved`;
      items.push({
        label: evoLabel,
        value: `×${fmt(evoMult)}`,
        kind: 'mult',
        note: `+${fmt(perEvoStep)}× additive per active Evolution`,
      });
    }
  }
  for (const { key, source } of sources) {
    for (const cm of source.modifiers?.conditionalMultiplier ?? []) {
      if (primedConditionsHold(run, cm.when) && cm.multiplier !== 1) {
        mult *= cm.multiplier;
        items.push({
          label: primedRuleLabel(run, key),
          value: `×${fmt(cm.multiplier)}`,
          kind: 'mult',
          note: 'Conditional Set multiplier',
        });
      }
    }
  }
  const a = arcanaRules(run.arcana);
  if ((a.damageScale ?? 1) !== 1) {
    const arc = run.arcana.map(getArcana).find(x => x.rules.damageScale !== undefined);
    mult *= a.damageScale!;
    items.push({ label: arc?.name ?? 'Arcana', value: `×${fmt(a.damageScale!)}`, kind: 'mult', note: 'Arcana Set multiplier' });
  }
  if (activeEvos.length === 0 && (a.nonEvolvedDamageScale ?? 1) !== 1) {
    const arc = run.arcana.map(getArcana).find(x => x.rules.nonEvolvedDamageScale !== undefined);
    mult *= a.nonEvolvedDamageScale!;
    items.push({ label: arc?.name ?? 'Arcana', value: `×${fmt(a.nonEvolvedDamageScale!)}`, kind: 'mult', note: 'Non-evolved Arcana boost' });
  }
  const hotMult = run.passive.hotStreak
    ? PASSIVE_TUNING.hot_streak['hotStreak.multiplier'] +
      sources.reduce((s, x) => s + (x.source.modifiers?.passiveTuning?.['hotStreak.multiplier'] ?? 0), 0)
    : 1;
  const combinedNextSet = Math.min(BASE_RULES.maxNextSetMultiplier, run.nextSetMultiplier * hotMult);
  if (combinedNextSet > 1) {
    mult *= combinedNextSet;
    items.push({
      label: run.passive.hotStreak ? 'Hot Streak' : 'Next Set',
      value: `×${fmt(combinedNextSet)}`,
      kind: 'mult',
      note: run.passive.hotStreak ? 'Sly Fox streak ready' : 'Charged for next Set',
    });
  }
  if (run.parry?.phase === 'staggered') {
    mult *= PARRY_RULES.staggerDamageMult;
    items.push({ label: 'Staggered', value: `×${fmt(PARRY_RULES.staggerDamageMult)}`, kind: 'mult', note: 'Foe staggered by Parry' });
  }

  mult = Math.round(mult * 100) / 100;
  const total = Math.round(base * mult);
  const summaryLine = items.map((it, idx) => (idx === 0 ? it.label : `${it.value} ${it.label}`)).join(' · ');
  return { base, mult, total, items, summaryLine };
};

/** How long the floating itemized receipt stays visible after a Set settles on mobile portrait ([UI-13]). */
export const RECEIPT_HOLD_MS = 1800;

interface Props {
  ignition: SetIgnition | null;
  run?: RunState;
  enabled: boolean;
  /** Desktop landscape sidebar: allow 2 full lines of itemized receipt docked permanently */
  wide?: boolean;
  /** [FX-23] Incremented by AdventureRun on every lead `Beat.onLand` to fire the final TOTAL slam on exact impact */
  landSeq?: number;
  /** [FX-23] Planned flight + slip duration (ms) for distributing tally steps up to impact */
  impactMs?: number;
  /** [UI-15] Require long-press on the main bar during active Parry wind-up / card selection (keep `?` dot instant) */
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

const fitReceiptParts = (parts: readonly string[], maxChars: number): string => {
  if (parts.length === 0) return '';
  let out = parts[0];
  let shown = 1;
  for (let i = 1; i < parts.length; i++) {
    const remaining = parts.length - i;
    const moreReserve = remaining > 1 ? ` · +${remaining} more`.length : 0;
    const candidate = `${out} · ${parts[i]}`;
    if (candidate.length + moreReserve > maxChars) {
      return `${out} · +${remaining} more`;
    }
    out = candidate;
    shown++;
  }
  return shown < parts.length ? `${out} · +${parts.length - shown} more` : out;
};

const MultiplierIgnition: React.FC<Props> = ({
  ignition,
  run,
  enabled,
  wide = false,
  landSeq,
  impactMs = FX_TIMING.flightMs,
  guardPress = false,
  onPress,
}) => {
  const appActive = useAppActive();
  const sysReduced = useReducedMotion();
  const textScale = useTextScale();
  const animate = enabled && !sysReduced;

  const breakdown = useMemo(() => (ignition ? buildBalatroBreakdown(ignition) : null), [ignition]);
  const primed = useMemo(() => (run ? computePrimedEquation(run) : null), [run]);

  const [stepIdx, setStepIdx] = useState<number>(() => (ignition ? 0 : -1));
  const [phase, setPhase] = useState<'primed' | 'tally' | 'settled'>(() =>
    ignition ? (animate ? 'tally' : 'settled') : 'primed'
  );
  // [UI-13] Compact single-row bar at rest on mobile portrait; expand floating receipt during tally + 1.8s post-settle
  const [receiptExpanded, setReceiptExpanded] = useState<boolean>(() => Boolean(ignition));
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const receiptHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slamFnRef = useRef<(() => void) | null>(null);
  const prevLandSeqRef = useRef<number | undefined>(landSeq);

  const baseScale = useSharedValue(1);
  const multScale = useSharedValue(1);
  const bonusScale = useSharedValue(1);
  const totalScale = useSharedValue(1);
  const tickerY = useSharedValue(0);
  const tickerOp = useSharedValue(1);

  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (receiptHideTimer.current) {
      clearTimeout(receiptHideTimer.current);
      receiptHideTimer.current = null;
    }
    slamFnRef.current = null;

    if (!ignition || !breakdown) {
      setPhase('primed');
      setStepIdx(-1);
      setReceiptExpanded(false);
      baseScale.value = 1;
      multScale.value = 1;
      bonusScale.value = 1;
      totalScale.value = 1;
      tickerY.value = 0;
      tickerOp.value = 1;
      return;
    }

    const scheduleReceiptCollapse = () => {
      if (receiptHideTimer.current) clearTimeout(receiptHideTimer.current);
      receiptHideTimer.current = setTimeout(() => {
        receiptHideTimer.current = null;
        setReceiptExpanded(false);
      }, fxMs(RECEIPT_HOLD_MS));
    };

    const lastIdx = breakdown.steps.length - 1;

    // Reduced motion / effects off: show the exact finished Balatro receipt briefly, zero bounce/flames
    if (!animate) {
      setStepIdx(lastIdx);
      setPhase('settled');
      setReceiptExpanded(true);
      scheduleReceiptCollapse();
      baseScale.value = 1;
      multScale.value = 1;
      bonusScale.value = 1;
      totalScale.value = 1;
      tickerY.value = 0;
      tickerOp.value = 1;
      return () => {
        if (receiptHideTimer.current) {
          clearTimeout(receiptHideTimer.current);
          receiptHideTimer.current = null;
        }
      };
    }

    const popValue = (sv: { value: number }) => {
      sv.value = withSequence(
        withTiming(SCALE.pop, { duration: fxMs(Math.round(MS.feedback * 0.55)), easing: EASE.pop }),
        withTiming(1, { duration: fxMs(Math.round(MS.feedback * 0.8)), easing: EASE.ui })
      );
    };

    const flashTicker = () => {
      tickerY.value = 5;
      tickerOp.value = 0.6;
      tickerY.value = withTiming(0, { duration: fxMs(Math.round(MS.feedback * 0.75)), easing: EASE.enter });
      tickerOp.value = withTiming(1, { duration: fxMs(Math.round(MS.feedback * 0.75)), easing: EASE.enter });
    };

    // f0: immediately open tally on Step 0 (Cards base)
    setPhase('tally');
    setStepIdx(0);
    setReceiptExpanded(true);
    popValue(baseScale);
    flashTicker();

    // [FX-23]: Distribute intermediate steps across 0..(impactMs - 32) scaled by fxMs so nothing finishes early
    const plannedImpact = Math.max(80, impactMs);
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
          flashTicker();
          if (step.kind === 'base') popValue(baseScale);
          else if (step.kind === 'mult') popValue(multScale);
          else popValue(bonusScale);
          // slot: 0 guarantees zero double-offset delay; amount climbs the musical pitch cleanly
          band.cue('multStep', { slot: 0, amount: idx });
        }, fxMs(rawDelay))
      );
    }

    // [FX-23]: Payoff Slam fires on the exact lead `Beat.onLand` commit (`landSeq`),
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
      scheduleReceiptCollapse();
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
      if (receiptHideTimer.current) {
        clearTimeout(receiptHideTimer.current);
        receiptHideTimer.current = null;
      }
      cancelAnimation(baseScale);
      cancelAnimation(multScale);
      cancelAnimation(bonusScale);
      cancelAnimation(totalScale);
      cancelAnimation(tickerY);
      cancelAnimation(tickerOp);
    };
  }, [ignition, breakdown, animate, impactMs, baseScale, multScale, bonusScale, totalScale, tickerY, tickerOp]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const tickerAnim = useAnimatedStyle(() => ({ opacity: tickerOp.value, transform: [{ translateY: tickerY.value }] }));
  const compactReceipt = useMemo(() => {
    if (!breakdown) return '';
    if (wide) return breakdown.receiptLine;
    const parts = breakdown.steps.map(s => (s.key === 'cards' ? s.label : `${s.value} ${s.label}`));
    return fitReceiptParts(parts, 56);
  }, [breakdown, wide]);
  const compactPrimed = useMemo(() => {
    if (!primed) return '';
    if (wide) return `Next Set: ${primed.summaryLine}`;
    const parts = primed.items.map((it, idx) => (idx === 0 ? it.label : `${it.value} ${it.label}`));
    return `Next: ${fitReceiptParts(parts, 50)}`;
  }, [primed, wide]);
  /** Where the equation row sits inside the bar, so the `?` dot can float over its reserved slot */
  const [eqRowBox, setEqRowBox] = useState<{ x: number; y: number; h: number } | null>(null);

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

  const tagText = !showingSet ? 'NEXT HIT' : phase === 'tally' ? 'HIT' : 'LAST HIT';
  const row2Text = showingSet && breakdown
    ? (phase === 'tally' && activeStep
        ? `${activeStep.key === 'cards' ? activeStep.label : `${activeStep.value} ${activeStep.label}`}${activeStep.note ? ` · ${activeStep.note}` : ''}`
        : `Last hit: ${fmt(breakdown.finalTotal)} damage · ${compactReceipt}`)
    : compactPrimed;

  const hasFinalBonus = showingSet && !!breakdown && breakdown.finalBonus > 0;
  const row2Color = showingSet && phase === 'tally' && activeStep
    ? (activeStep.kind === 'base' ? '#BAE6FD' : activeStep.kind === 'mult' ? '#FECACA' : '#FDE047')
    : '#F5F0E8';

  const showFloatingReceipt = !wide && showingSet && (phase === 'tally' || receiptExpanded);
  const pillValFont = { fontSize: scaleText(11.5, textScale) };
  const totalFont = { fontSize: scaleText(12.5, textScale) };
  const receiptFont = { fontSize: scaleText(11, textScale), color: row2Color };

  const barHitSlop = wide
    ? { top: 8, bottom: 8, left: 4, right: 4 }
    : { top: 16, bottom: 0, left: 4, right: 4 };
  const infoDotHitSlop = wide
    ? { top: 12, bottom: 12, left: 12, right: 12 }
    : { top: 20, bottom: 0, left: 12, right: 12 };

  const eqRowContent = (
    <View
      style={st.eqRow}
      onLayout={
        onPress
          ? e => {
              const { x, y, height } = e.nativeEvent.layout;
              setEqRowBox(prev => (prev && prev.x === x && prev.y === y && prev.h === height ? prev : { x, y, h: height }));
            }
          : undefined
      }
    >
      <View style={[st.tagPill, phase === 'tally' && st.tagPillLive, showingSet && phase === 'settled' && st.tagPillLast]}>
        <Text style={[st.tagText, phase === 'tally' && st.tagTextLive, showingSet && phase === 'settled' && st.tagTextLast]} numberOfLines={1}>
          {tagText}
        </Text>
      </View>

      <View style={st.eqMath}>
        <Animated.View style={[st.basePill, baseAnim]} testID="score-base-pill">
          <Text style={st.pillCap}>BASE</Text>
          <Text style={[st.pillVal, pillValFont]} numberOfLines={1}>{fmt(shownBase)}</Text>
        </Animated.View>

        <Text style={st.op}>×</Text>

        <Animated.View style={[st.multPill, shownMult > 1.01 && st.multPillHot, multAnim]} testID="score-mult-pill">
          <Text style={st.pillCap}>MULT</Text>
          <Text style={[st.pillVal, pillValFont]} numberOfLines={1}>{fmt(shownMult)}×</Text>
        </Animated.View>

        {hasFinalBonus && (
          <>
            <Text style={[st.op, shownBonus <= 0 && { opacity: 0.3 }]}>+</Text>
            <Animated.View
              style={[st.bonusPill, shownBonus <= 0 && { opacity: 0.3 }, bonusAnim]}
              testID="score-bonus-pill"
            >
              <Text style={[st.pillVal, pillValFont]} numberOfLines={1}>{fmt(shownBonus)}</Text>
            </Animated.View>
          </>
        )}

        <Text style={st.op}>=</Text>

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
              damage
            </Text>
          </View>
        </Animated.View>
      </View>

      {/* Reserved slot for the `?` dot: the real button floats over it as a SIBLING of the bar button
          (a button inside a button is invalid HTML and React-DOM errors on it) */}
      <View style={{ width: 20 }} />
    </View>
  );

  const inner = (
    <View
      style={[
        st.bar,
        !wide && st.barCompact,
        showingSet && heatTier === 1 && st.barHot,
        showingSet && heatTier === 2 && st.barBlazing,
        showingSet && heatTier === 3 && st.barNuclear,
      ]}
    >
      {/* Row 1: Balanced 3-zone fixed-geometry Balatro Equation — ZERO horizontal reflow */}
      {eqRowContent}

      {/* Row 2 (Wide sidebar only): Docked itemized source ticker → persistent receipt */}
      {wide && (
        <Animated.View style={[st.receiptRow, st.receiptRowWide, tickerAnim]}>
          <Text
            testID="score-receipt-line"
            style={[st.receiptText, receiptFont]}
            numberOfLines={2}
            ellipsizeMode="tail"
          >
            {row2Text}
          </Text>
        </Animated.View>
      )}
    </View>
  );

  // [UI-13] On mobile portrait, float itemized receipt below the bar ONLY during tally + 1.8s post-settle (zero board reflow)
  const floatingReceipt = showFloatingReceipt ? (
    <Animated.View
      testID="score-receipt-popover"
      pointerEvents="none"
      style={[st.floatingReceipt, tickerAnim]}
    >
      <Text
        testID="score-receipt-line"
        style={[st.receiptText, receiptFont]}
        numberOfLines={2}
        ellipsizeMode="tail"
      >
        {row2Text}
      </Text>
    </Animated.View>
  ) : null;

  if (onPress) {
    // Before the first layout pass, fall back to the bar's static border + padding geometry
    const rowX = eqRowBox?.x ?? 7.5;
    const rowY = eqRowBox?.y ?? (wide ? 4 : 3.5);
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
          accessibilityLabel={`${showingSet ? 'Last hit' : 'Next hit'}: ${fmt(shownTotal)} damage (Base ${fmt(shownBase)} times ${fmt(shownMult)}). ${guardPress ? 'Hold or tap question mark for full damage breakdown.' : 'Tap for full damage breakdown.'}`}
          style={st.wrap}
        >
          {inner}
        </TouchableOpacity>
        {/* Explicit `?` stays 1-tap instant even while the thumb-zone guard is on ([UI-15]) */}
        <TouchableOpacity
          testID="score-info-dot"
          onPress={onPress}
          hitSlop={infoDotHitSlop}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Inspect damage breakdown"
          style={[st.infoDot, st.infoDotFloat, { top: rowY + (rowH - 20) / 2, right: rowX }]}
        >
          <Text style={st.infoText}>?</Text>
        </TouchableOpacity>
        {floatingReceipt}
      </View>
    );
  }

  return (
    <View style={st.outerWrap}>
      <View testID="multiplier-ignition" style={st.wrap}>
        {inner}
      </View>
      {floatingReceipt}
    </View>
  );
};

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
    backgroundColor: '#241E19',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    gap: 2,
    overflow: 'hidden',
  },
  barCompact: {
    paddingVertical: 2,
    gap: 0,
  },
  barHot: {
    borderColor: '#D97706',
  },
  barBlazing: {
    borderColor: '#F97316',
    backgroundColor: '#2E1A12',
  },
  barNuclear: {
    borderColor: '#38BDF8',
    backgroundColor: '#162436',
  },
  eqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
    minHeight: 22,
  },
  eqMath: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tagPill: {
    minWidth: 50,
    alignItems: 'center',
    backgroundColor: '#3A2F26',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  tagPillLast: {
    backgroundColor: '#4E3F33',
    borderWidth: 1,
    borderColor: '#A18B77',
  },
  tagPillLive: {
    backgroundColor: COLORS.actionYellow,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.3,
    color: '#E7E0D6',
  },
  tagTextLast: {
    color: '#FFFDF7',
  },
  tagTextLive: {
    color: INK,
  },
  basePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#0E7490',
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#164E63',
    paddingHorizontal: 5,
    paddingVertical: 1,
    minWidth: 46,
    justifyContent: 'center',
  },
  multPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#9A3412',
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#7C2D12',
    paddingHorizontal: 5,
    paddingVertical: 1,
    minWidth: 44,
    justifyContent: 'center',
  },
  multPillHot: {
    backgroundColor: '#DC2626',
    borderColor: '#991B1B',
  },
  bonusPill: {
    backgroundColor: '#B45309',
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#78350F',
    paddingHorizontal: 4.5,
    paddingVertical: 1,
    justifyContent: 'center',
  },
  pillCap: {
    fontSize: 11,
    fontWeight: '900',
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 0.2,
  },
  pillVal: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  op: {
    fontSize: 11,
    fontWeight: '900',
    color: '#E7E0D6',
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
    backgroundColor: COLORS.actionYellow,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 7,
    paddingVertical: 1,
    minWidth: 56,
  },
  totalHot: {
    backgroundColor: '#F59E0B',
  },
  totalBlazing: {
    backgroundColor: '#EA580C',
    borderColor: '#FDE047',
  },
  totalNuclear: {
    backgroundColor: '#0284C7',
    borderColor: '#7DD3FC',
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
  infoDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#3A2F26',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoDotFloat: {
    position: 'absolute',
    zIndex: 2,
  },
  infoText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#E7E0D6',
  },
  receiptRow: {
    minHeight: 18,
    width: '100%',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptRowWide: {
    minHeight: 30,
  },
  floatingReceipt: {
    position: 'absolute',
    top: '100%',
    left: 4,
    right: 4,
    marginTop: 2,
    backgroundColor: 'rgba(36, 30, 25, 0.95)',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    zIndex: 45,
  },
  receiptText: {
    flexShrink: 1,
    width: '100%',
    maxWidth: '100%',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.1,
    textAlign: 'center',
  },
});

export default MultiplierIgnition;
