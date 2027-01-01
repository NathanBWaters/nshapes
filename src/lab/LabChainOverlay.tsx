/**
 * Summit Peak Visual Causation & Adaptive Chain Theater (`src/lab/LabChainOverlay.tsx` — Master Plan v3 §3.2):
 *  1. `computeAdaptiveChainSchedule` — Adaptive Chain Acceleration for uncapped sequential
 *     fresh-refill chains: smoothly compresses step pacing past step 8 / 20 / 40 so even an 80-step or
 *     250-step god-chain finishes exhilaratingly in `<= 3.5s` (normal) / `<= 1.9s` (fast) with monotonic
 *     rising key-locked audio pitch (`1..12` passed into `band.cue('multStep')`), zero input lock, and
 *     instant tap-to-snap!
 *  2. `LabBoardOverlay` — Real TrioEvo GPU-composited papercraft card VFX (`Explosion`, `Beam`, `Flames`,
 *     `Sparkles`, `Starburst`, `Ring`, `Ticks`, `Flash`) rendered directly on affected cards, plus optional
 *     standalone Socket Power gems (suppressed when `GameBoard` renders canonical Top Mat Tabs!).
 *  3. `LabHiddenChestUnderlay` — Warm golden halo rendered BEHIND `GameBoard` on a Hidden Treasure Chest slot
 *     (GPU transform/opacity only, gated on `useAppActive()`, cancelled cleanly on unmount).
 */
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { Beam, centerOf, Explosion, explosionSlotBudgets, Flames, Flash, Ring, Sparkles, Starburst, Ticks } from '@/fx/visuals';
import type { Rect } from '@/fx/types';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER_SHADOW } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { EASE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { STICKER_DEPTH } from '@/components/cardBadges';
import type { ChainStep } from './types';

// Exact grid layout metrics matching `GameBoard.tsx`
const GRID_PAD_X = 9;
const GRID_PAD_TOP = 7;
const GRID_PAD_BOTTOM = 9;
const GRID_GAP = 9;

// ─── 0. Adaptive Chain Acceleration (<= 3.5s Hard Cap!) ──────────────────────

/** Hard ceiling for even an 80–250 step god-chain at 1× normal speed (`<= 3.5s`). */
export const CHAIN_MAX_DURATION_NORMAL_MS = 3400;
/** Hard ceiling at 2× fast speed (`<= 1.9s`). */
export const CHAIN_MAX_DURATION_FAST_MS = 1850;
/** Minimum audio spacing (ms) during ultra-fast overdrive cascades to keep chimes crisp & musical. */
const AUDIO_MIN_GAP_MS = 48;

export type ChainPaceTier = 0 | 1 | 2 | 3;

export interface AdaptiveChainSchedule {
  /** Millisecond offset from chain start when each step fires (`delaysMs[0] === 0`). */
  delaysMs: number[];
  /** Stride duration (ms) allocated to each step before the next step fires. */
  stridesMs: number[];
  /** Total span from first step to final step (guaranteed `<= 3400ms` normal / `<= 1850ms` fast). */
  totalDurationMs: number;
  /** Monotonic key-locked pitch ladder step (`1..12`) for `band.cue('multStep', { amount })`. */
  pitchSteps: number[];
  /** Compression band per step: `0` (<8), `1` (8–19), `2` (20–39), `3` (40+ overdrive). */
  paceTiers: ChainPaceTier[];
}

const isMajorChainFx = (step: ChainStep): boolean =>
  step.vfx === 'explosion' ||
  step.vfx === 'beam' ||
  step.vfx === 'zap' ||
  step.vfx === 'flame' ||
  step.damageDelta >= 45 ||
  Boolean(step.isCrit) ||
  Boolean(step.isSuperCrit);

const paceTierForIndex = (i: number): ChainPaceTier => {
  if (i >= 40) return 3;
  if (i >= 20) return 2;
  if (i >= 8) return 1;
  return 0;
};

/** Raw per-step stride before whole-chain budget compression (follows §3.2 wave acceleration). */
const rawStepStrideMs = (step: ChainStep, i: number, fastMode: boolean): number => {
  // A reason is a word and a number: quicker to read than a hit, and the hit is what everybody waits for.
  if (step.kind === 'boost' && i < 20) return fastMode ? Math.max(48, 84 - i * 3) : Math.max(84, 144 - i * 5);
  const big = isMajorChainFx(step);
  if (i < 8) {
    // Opening deliberate cadence compressing smoothly from step 0 -> 7 (245->145ms normal / 130->78ms fast)
    const decay = i * (fastMode ? 7 : 13);
    const base = fastMode ? (big ? 132 : 100) : big ? 248 : 178;
    return Math.max(fastMode ? 70 : 120, base - decay);
  }
  if (i < 20) {
    // Band 1 (8..19): accelerating crescendo
    const decay = (i - 8) * (fastMode ? 2 : 3.5);
    const base = fastMode ? (big ? 68 : 54) : big ? 122 : 96;
    return Math.max(fastMode ? 40 : 68, Math.round(base - decay));
  }
  if (i < 40) {
    // Band 2 (20..39): turbo cascade
    const decay = (i - 20) * (fastMode ? 0.6 : 1.1);
    const base = fastMode ? (big ? 38 : 30) : big ? 64 : 50;
    return Math.max(fastMode ? 22 : 34, Math.round(base - decay));
  }
  // Band 3 (40+): supernova overdrive
  return fastMode ? (big ? 20 : 16) : big ? 30 : 24;
};

/**
 * Computes adaptive chain timing so short chains punch deliberately,
 * medium chains crescendo smoothly past steps 8 and 20, and 40–250 step god-chains
 * compress cleanly to finish in `<= 3.4s` (`<= 1.85s` in 2× fast mode).
 */
export const computeAdaptiveChainSchedule = (
  steps: readonly ChainStep[],
  fastMode: boolean
): AdaptiveChainSchedule => {
  const n = steps.length;
  if (n === 0) {
    return { delaysMs: [], stridesMs: [], totalDurationMs: 0, pitchSteps: [], paceTiers: [] };
  }

  const maxBudgetMs = fastMode ? CHAIN_MAX_DURATION_FAST_MS : CHAIN_MAX_DURATION_NORMAL_MS;
  const rawStrides: number[] = new Array(n);
  const paceTiers: ChainPaceTier[] = new Array(n);
  const pitchSteps: number[] = new Array(n);

  let rawSpanMs = 0;
  for (let i = 0; i < n; i++) {
    paceTiers[i] = paceTierForIndex(i);
    // Monotonic key-locked pitch progression 1..12 across the entire chain
    pitchSteps[i] = n <= 1 ? 1 : Math.min(12, Math.max(1, 1 + Math.round((i / (n - 1)) * 11)));
    const stride = rawStepStrideMs(steps[i], i, fastMode);
    rawStrides[i] = stride;
    if (i < n - 1) rawSpanMs += stride;
  }

  const scale = rawSpanMs > maxBudgetMs && rawSpanMs > 0 ? maxBudgetMs / rawSpanMs : 1;
  const delaysMs: number[] = new Array(n);
  const stridesMs: number[] = new Array(n);

  let acc = 0;
  for (let i = 0; i < n; i++) {
    delaysMs[i] = Math.min(maxBudgetMs, Math.round(acc));
    const scaledStride = i < n - 1 ? Math.max(1, rawStrides[i] * scale) : Math.max(18, Math.round(rawStrides[i] * scale));
    stridesMs[i] = Math.round(scaledStride);
    if (i < n - 1) acc += scaledStride;
  }

  // Guarantee exact monotone non-decreasing delays capped strictly <= maxBudgetMs
  if (n > 1 && delaysMs[n - 1] > maxBudgetMs) {
    delaysMs[n - 1] = maxBudgetMs;
  }

  return {
    delaysMs,
    stridesMs,
    totalDurationMs: delaysMs[n - 1] ?? 0,
    pitchSteps,
    paceTiers,
  };
};

/** Convenience helper returning only `delaysMs` from `computeAdaptiveChainSchedule`. */
export const computeCascadeDelaysMs = (steps: readonly ChainStep[], fastMode: boolean): number[] =>
  computeAdaptiveChainSchedule(steps, fastMode).delaysMs;

/**
 * Decides whether a given accelerated step should trigger a fresh audio chime so rapid
 * 40–250 step cascades stay crisp, rising, and key-locked without WebAudio voice spam.
 */
export const shouldPlayChainStepAudio = (
  stepIdx: number,
  totalSteps: number,
  strideMs: number,
  step: ChainStep
): boolean => {
  if (stepIdx === 0 || stepIdx === totalSteps - 1) return true;
  if (stepIdx < 10 || strideMs >= AUDIO_MIN_GAP_MS) return true;
  if (step.isSuperCrit || step.vfx === 'explosion' || step.sound === 'fighter') return true;
  const skipFactor = strideMs < 24 ? 4 : strideMs < 36 ? 3 : 2;
  return stepIdx % skipFactor === 0;
};

// ─── 1. Persistent Board Socket Tiers + Real Papercraft Card VFX ─────────────

const socketTierVisual = (power: number) => {
  if (power >= 30) {
    return {
      rim: '#BE123C',
      pillBg: '#FFE4E6',
      pillBorder: '#9F1239',
      text: '#881337',
      iconColor: '#BE123C',
      glowBg: 'rgba(190, 18, 60, 0.12)',
    };
  }
  if (power >= 12) {
    return {
      rim: '#7C3AED',
      pillBg: '#EDE9FE',
      pillBorder: '#6D28D9',
      text: '#4C1D95',
      iconColor: '#6D28D9',
      glowBg: 'rgba(124, 58, 237, 0.10)',
    };
  }
  if (power >= 5) {
    return {
      rim: '#CA8A04',
      pillBg: '#FEF08A',
      pillBorder: '#A16207',
      text: '#713F12',
      iconColor: '#A16207',
      glowBg: 'rgba(234, 179, 8, 0.11)',
    };
  }
  return {
    rim: '#D97706',
    pillBg: '#FEF3C7',
    pillBorder: '#B45309',
    text: '#78350F',
    iconColor: '#92400E',
    glowBg: 'rgba(217, 119, 6, 0.06)',
  };
};

/** Where somebody reads what a beat did, its cards stay marked. */
const MARK_STAYS = 0.8;
const BeatCellFlash: React.FC<{ accent: string; beatKey: string; reduced: boolean; durationMs?: number; /** Keeps its color while the beat lasts. */ stays?: boolean }> = memo(
  function BeatCellFlash({ accent, beatKey, reduced, durationMs, stays = false }) {
    const scale = useSharedValue(reduced ? 1 : 0.86);
    const opacity = useSharedValue(0);

    useEffect(() => {
      cancelAnimation(scale);
      cancelAnimation(opacity);
      const decayMs = durationMs ? Math.max(70, Math.min(220, Math.round(durationMs * 1.15))) : 220;
      const enterMs = durationMs ? Math.max(32, Math.min(75, Math.round(durationMs * 0.35))) : 75;
      if (reduced) {
        opacity.value = withSequence(
          withTiming(0.85, { duration: Math.min(60, enterMs), easing: EASE.ui }),
          withTiming(stays ? MARK_STAYS : 0.32, { duration: Math.min(180, decayMs), easing: EASE.exitSoft })
        );
        return () => { cancelAnimation(opacity); };
      }
      scale.value = 0.84;
      opacity.value = 0.96;
      scale.value = withSpring(1.04, SPRING.snappy);
      opacity.value = withSequence(
        withTiming(0.92, { duration: enterMs, easing: EASE.enter }),
        withTiming(stays ? MARK_STAYS : 0.22, { duration: decayMs, easing: EASE.exitSoft })
      );
      return () => { cancelAnimation(scale); cancelAnimation(opacity); };
    }, [beatKey, reduced, durationMs, stays, scale, opacity]);

    const animStyle = useAnimatedStyle(() => ({
      opacity: opacity.value,
      transform: [{ scale: scale.value }],
    }));

    return (
      <Animated.View
        pointerEvents="none"
        style={[
          st.beatFlashFrame,
          { borderColor: accent, backgroundColor: `${accent}20` },
          animStyle,
        ]}
      />
    );
  }
);

/** Real TrioEvo card-level VFX layer for the currently firing chain beat! */
const LabStepCardVfx: React.FC<{
  step: ChainStep;
  boardLength: number;
  columns: number;
  width: number;
  height: number;
}> = memo(function LabStepCardVfx({ step, boardLength, columns, width, height }) {
  const rows = Math.max(1, Math.ceil(boardLength / columns));
  const cellW = Math.max(24, (width - GRID_PAD_X * 2 - GRID_GAP * (columns - 1)) / columns);
  const cellH = Math.max(24, (height - GRID_PAD_TOP - GRID_PAD_BOTTOM - GRID_GAP * (rows - 1)) / rows);

  const rectOf = useCallback(
    (idx: number): Rect => ({
      x: GRID_PAD_X + (idx % columns) * (cellW + GRID_GAP),
      y: GRID_PAD_TOP + Math.floor(idx / columns) * (cellH + GRID_GAP),
      w: cellW,
      h: cellH,
    }),
    [columns, cellW, cellH]
  );

  const validSlots = useMemo(
    () => [...new Set(step.affectedSlots)].filter(s => s >= 0 && s < boardLength),
    [step.affectedSlots, boardLength]
  );

  if (validSlots.length === 0) return null;

  const unit = Math.min(cellW, cellH);

  // 1. Explosions (4-stage fireball + smoke clouds + flying ember shards!)
  if (step.vfx === 'explosion') {
    const capped = validSlots.slice(0, 9);
    return (
      <View pointerEvents="none" style={st.vfxStage} testID="lab-vfx-explosion">
        {capped.map((slot, i) => {
          const r = rectOf(slot);
          const { cloudBudget, emberBudget } = explosionSlotBudgets(capped.length, i);
          const delay = Math.min(110, i * 22);
          return (
            <React.Fragment key={`exp-${slot}`}>
              <Flash rect={r} color="#FFF8D6" delay={delay} ms={130} />
              <Explosion
                rect={r}
                color={step.accent}
                delay={delay}
                cloudBudget={cloudBudget}
                emberBudget={emberBudget}
              />
            </React.Fragment>
          );
        })}
      </View>
    );
  }

  // 2. Wildfire Flames (rising crimson-gold teardrops + scorch ring!)
  if (step.vfx === 'flame') {
    const capped = validSlots.slice(0, 8);
    return (
      <View pointerEvents="none" style={st.vfxStage} testID="lab-vfx-flame">
        {capped.map((slot, i) => (
          <Flames
            key={`flm-${slot}`}
            rect={rectOf(slot)}
            color="#FF6B1A"
            delay={Math.min(120, i * 24)}
          />
        ))}
      </View>
    );
  }

  // 3. Prismatic / Cross Lasers (horizontal row beams + vertical column beams + tile sparkles!)
  if (step.vfx === 'beam') {
    const byRow = new Map<number, number[]>();
    const byCol = new Map<number, number[]>();
    for (const s of validSlots) {
      const r = Math.floor(s / columns);
      const c = s % columns;
      const rl = byRow.get(r) ?? [];
      rl.push(s);
      byRow.set(r, rl);
      const cl = byCol.get(c) ?? [];
      cl.push(s);
      byCol.set(c, cl);
    }

    const beams: { key: string; from: { x: number; y: number }; to: { x: number; y: number }; delay: number }[] = [];
    let delayStep = 0;

    for (const [r, slots] of byRow.entries()) {
      if (slots.length >= Math.min(columns, 2)) {
        const sorted = [...slots].sort((a, b) => a - b);
        const firstR = rectOf(sorted[0]);
        const lastR = rectOf(sorted[sorted.length - 1]);
        beams.push({
          key: `row-${r}`,
          from: { x: firstR.x + 4, y: firstR.y + firstR.h / 2 },
          to: { x: lastR.x + lastR.w - 4, y: lastR.y + lastR.h / 2 },
          delay: delayStep * 32,
        });
        delayStep += 1;
      }
    }
    for (const [c, slots] of byCol.entries()) {
      if (slots.length >= 2) {
        const sorted = [...slots].sort((a, b) => a - b);
        const topR = rectOf(sorted[0]);
        const botR = rectOf(sorted[sorted.length - 1]);
        beams.push({
          key: `col-${c}`,
          from: { x: topR.x + topR.w / 2, y: topR.y + 4 },
          to: { x: botR.x + botR.w / 2, y: botR.y + botR.h - 4 },
          delay: delayStep * 32,
        });
        delayStep += 1;
      }
    }

    return (
      <View pointerEvents="none" style={st.vfxStage} testID="lab-vfx-beam">
        {beams.map(b => (
          <Beam
            key={b.key}
            from={b.from}
            to={b.to}
            thickness={15}
            color={step.accent}
            delay={b.delay}
            hold={150}
            core
          />
        ))}
        {validSlots.slice(0, 6).map((slot, i) => (
          <Sparkles
            key={`bsp-${slot}`}
            rect={rectOf(slot)}
            color={step.accent}
            delay={Math.min(100, i * 20)}
          />
        ))}
      </View>
    );
  }

  // 4. Ricochet Lightning / Link Snap Zaps (slot-to-slot electric arcs + impact ticks!)
  if (step.vfx === 'zap') {
    const capped = validSlots.slice(0, 6);
    const rects = capped.map(rectOf);
    return (
      <View pointerEvents="none" style={st.vfxStage} testID="lab-vfx-zap">
        {rects.map((r, i) => {
          const c = centerOf(r);
          const prevC = i > 0 ? centerOf(rects[i - 1]) : null;
          const delay = Math.min(120, i * 26);
          return (
            <React.Fragment key={`zap-${capped[i]}`}>
              {prevC && (
                <Beam
                  from={prevC}
                  to={c}
                  thickness={7}
                  color={step.accent}
                  delay={delay}
                  hold={95}
                  core={false}
                />
              )}
              <Ticks at={c} size={unit * 0.96} color={step.accent} delay={delay} tier={1} />
              <Sparkles rect={r} color={step.accent} delay={delay} />
            </React.Fragment>
          );
        })}
      </View>
    );
  }

  // 5. Starburst (All-Unique Prism, Echo Match, Big Magnet Marks!)
  if (step.vfx === 'starburst') {
    const capped = validSlots.slice(0, 4);
    return (
      <View pointerEvents="none" style={st.vfxStage} testID="lab-vfx-starburst">
        {capped.map((slot, i) => {
          const r = rectOf(slot);
          const c = centerOf(r);
          const delay = Math.min(80, i * 22);
          return (
            <React.Fragment key={`stb-${slot}`}>
              <Starburst at={c} size={unit * 1.06} color={step.accent} bigTier={3} delay={delay} />
              <Ticks at={c} size={unit * 1.12} color={step.accent} tier={2} delay={delay} />
            </React.Fragment>
          );
        })}
      </View>
    );
  }

  // 6. Anvil Socket Forging (heavy impact ticks + golden ring!)
  if (step.vfx === 'anvil') {
    const capped = validSlots.slice(0, 6);
    return (
      <View pointerEvents="none" style={st.vfxStage} testID="lab-vfx-anvil">
        {capped.map((slot, i) => {
          const r = rectOf(slot);
          const c = centerOf(r);
          const delay = Math.min(90, i * 18);
          return (
            <React.Fragment key={`anv-${slot}`}>
              <Ring at={c} size={unit * 1.0} color="#D97706" width={3.5} ms={230} delay={delay} />
              <Ticks at={c} size={unit * 1.04} color="#D97706" tier={2} delay={delay} />
            </React.Fragment>
          );
        })}
      </View>
    );
  }

  // 7. Coin Shower (gold sparkles + bright star pop!)
  if (step.vfx === 'coin') {
    const capped = validSlots.slice(0, 5);
    return (
      <View pointerEvents="none" style={st.vfxStage} testID="lab-vfx-coin">
        {capped.map((slot, i) => {
          const r = rectOf(slot);
          const delay = Math.min(80, i * 18);
          return (
            <React.Fragment key={`cn-${slot}`}>
              <Sparkles rect={r} color="#F59E0B" delay={delay} />
              <Starburst at={centerOf(r)} size={unit * 0.64} color="#F59E0B" bigTier={1} delay={delay} />
            </React.Fragment>
          );
        })}
      </View>
    );
  }

  // 8. Shield Ward (emerald guard rings + sparkles!)
  if (step.vfx === 'shield') {
    const capped = validSlots.slice(0, 4);
    return (
      <View pointerEvents="none" style={st.vfxStage} testID="lab-vfx-shield">
        {capped.map((slot, i) => {
          const r = rectOf(slot);
          const delay = Math.min(80, i * 20);
          return (
            <React.Fragment key={`sh-${slot}`}>
              <Ring at={centerOf(r)} size={unit * 1.08} color="#15803D" width={4} ms={250} delay={delay} />
              <Sparkles rect={r} color="#4ADE80" delay={delay} />
            </React.Fragment>
          );
        })}
      </View>
    );
  }

  // 9. Sparkle (Rainbow / Holo / Clarity / Paint!)
  if (step.vfx === 'sparkle') {
    const capped = validSlots.slice(0, 6);
    return (
      <View pointerEvents="none" style={st.vfxStage} testID="lab-vfx-sparkle">
        {capped.map((slot, i) => {
          const r = rectOf(slot);
          const delay = Math.min(90, i * 20);
          return (
            <React.Fragment key={`sp-${slot}`}>
              <Sparkles rect={r} color={step.accent} delay={delay} />
              <Ring at={centerOf(r)} size={unit * 0.94} color={step.accent} width={2.5} ms={220} delay={delay} />
            </React.Fragment>
          );
        })}
      </View>
    );
  }

  // 10. Clean Impact Ring (Core Match / War Drum / Mark / Link weave!)
  return (
    <View pointerEvents="none" style={st.vfxStage} testID="lab-vfx-ring">
      {validSlots.slice(0, 6).map((slot, i) => {
        const r = rectOf(slot);
        return (
          <Ring
            key={`rg-${slot}`}
            at={centerOf(r)}
            size={unit * 0.98}
            color={step.accent}
            width={3}
            ms={220}
            delay={Math.min(70, i * 18)}
          />
        );
      })}
    </View>
  );
});

// ─── 1b. Hidden Treasure Chest Golden Under-Card Glow (Rendered BEHIND GameBoard!) ───

const HiddenChestHaloCell: React.FC<{ slotIdx: number; reduced: boolean }> = memo(function HiddenChestHaloCell({
  slotIdx,
  reduced,
}) {
  const appActive = useAppActive();
  const breath = useSharedValue(0);

  useEffect(() => {
    if (reduced || !appActive) {
      cancelAnimation(breath);
      breath.value = 0.5;
      return;
    }
    breath.value = 0;
    breath.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1150, easing: EASE.drift }),
        withTiming(0, { duration: 1150, easing: EASE.drift })
      ),
      -1,
      false
    );
    return () => cancelAnimation(breath);
  }, [reduced, appActive, breath]);

  const outerStyle = useAnimatedStyle(() => ({
    opacity: 0.64 + breath.value * 0.34,
    transform: [{ scale: 0.97 + breath.value * 0.06 }],
  }));

  const innerStyle = useAnimatedStyle(() => ({
    opacity: 0.8 + breath.value * 0.2,
    transform: [{ scale: 0.985 + breath.value * 0.032 }],
  }));

  return (
    <View style={st.chestUnderCell} pointerEvents="none" testID={`lab-hidden-chest-glow-${slotIdx}`}>
      <Animated.View style={[st.chestOuterAura, outerStyle]} />
      <Animated.View style={[st.chestInnerAura, innerStyle]} />
      <View style={st.chestPeekRim} testID={`lab-hidden-chest-rim-${slotIdx}`} />
    </View>
  );
});

export interface LabHiddenChestUnderlayProps {
  boardLength: number;
  columns?: number;
  hiddenChestSlot: number | null | undefined;
}

/**
 * Renders a warm golden halo BEHIND `<GameBoard>` on the slot concealing a Hidden Treasure Chest.
 * Steady slow breathing (never strobing) so players feel the treasure peeking out from behind the card
 * without disrupting Set symbol scanning.
 */
export const LabHiddenChestUnderlay: React.FC<LabHiddenChestUnderlayProps> = memo(function LabHiddenChestUnderlay({
  boardLength,
  columns = 3,
  hiddenChestSlot,
}) {
  const reduced = useReducedMotion();
  if (hiddenChestSlot === null || hiddenChestSlot === undefined || hiddenChestSlot < 0 || hiddenChestSlot >= boardLength) {
    return null;
  }
  const rows = Math.max(1, Math.ceil(boardLength / columns));

  return (
    <View pointerEvents="none" style={st.gridUnderlay} testID="lab-hidden-chest-underlay">
      {Array.from({ length: rows }).map((_, r) => (
        <View key={r} style={st.gridRow}>
          {Array.from({ length: columns }).map((__, c) => {
            const idx = r * columns + c;
            if (idx >= boardLength) return <View key={idx} style={st.gridCell} />;
            return (
              <View key={idx} style={st.gridCell}>
                {idx === hiddenChestSlot && <HiddenChestHaloCell slotIdx={idx} reduced={reduced} />}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
});

export interface LabBoardOverlayProps {
  boardLength: number;
  slotPower: readonly number[];
  columns?: number;
  activeStep: ChainStep | null;
  hiddenChestSlot?: number | null;
  /** Suppress duplicate slot-power rim/badge when `GameBoard` renders canonical Top Mat Tabs. */
  hideSlotPowerBadges?: boolean;
  /** Adaptive stride duration (ms) of the active step so beat flashes scale smoothly during turbo chains. */
  stepDurationMs?: number;
  /** The cards of a beat stay marked until the next one: for the page about an item, where it is read and not played. */
  marksStay?: boolean;
}

export const LabBoardOverlay: React.FC<LabBoardOverlayProps> = memo(function LabBoardOverlay({
  boardLength,
  slotPower,
  columns = 3,
  activeStep,
  hiddenChestSlot,
  hideSlotPowerBadges = false,
  stepDurationMs,
  marksStay = false,
}) {
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const rows = Math.max(1, Math.ceil(boardLength / columns));
  const hitSlots = activeStep ? new Set(activeStep.affectedSlots) : null;

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setSize(prev => (Math.abs(prev.w - width) < 1 && Math.abs(prev.h - height) < 1 ? prev : { w: width, h: height }));
    }
  }, []);

  return (
    <View pointerEvents="none" style={st.gridOverlay} onLayout={handleLayout} testID="lab-board-overlay">
      {Array.from({ length: rows }).map((_, r) => (
        <View key={r} style={st.gridRow}>
          {Array.from({ length: columns }).map((__, c) => {
            const idx = r * columns + c;
            if (idx >= boardLength) return <View key={idx} style={st.gridCell} />;
            const power = Math.round(slotPower[idx] ?? 0);
            const tier = !hideSlotPowerBadges && power > 0 ? socketTierVisual(power) : null;
            const isHit = Boolean(hitSlots && hitSlots.has(idx));
            const hasHiddenChest = hiddenChestSlot === idx;
            return (
              <View key={idx} style={st.gridCell}>
                {tier && (
                  <>
                    <View
                      testID={`lab-slot-frame-${idx}`}
                      style={[
                        st.socketRim,
                        { borderColor: tier.rim, backgroundColor: tier.glowBg },
                        power >= 5 && st.socketRimGold,
                      ]}
                    />
                    <View
                      testID={`lab-slot-badge-${idx}`}
                      style={[
                        st.socketBadge,
                        { backgroundColor: tier.pillBg, borderColor: tier.pillBorder },
                      ]}
                    >
                      <Icon name="lorc/anvil" size={9.5} color={tier.iconColor} noShadow />
                      <Text style={[st.socketBadgeText, { color: tier.text, fontSize: scaleText(11, textScale) }]}>+{power}</Text>
                    </View>
                  </>
                )}
                {hasHiddenChest && (
                  <>
                    <View style={st.chestCornerPip} testID={`lab-hidden-chest-pip-${idx}`}>
                      <Icon name="lorc/locked-chest" size={11} color="#78350F" noShadow />
                    </View>
                  </>
                )}
                {isHit && activeStep && (
                  <BeatCellFlash
                    accent={activeStep.accent}
                    beatKey={activeStep.id}
                    reduced={reduced}
                    durationMs={stepDurationMs}
                    stays={marksStay}
                  />
                )}
              </View>
            );
          })}
        </View>
      ))}

      {activeStep && size.w > 0 && size.h > 0 && (
        <LabStepCardVfx
          key={activeStep.id}
          step={activeStep}
          boardLength={boardLength}
          columns={columns}
          width={size.w}
          height={size.h}
        />
      )}
    </View>
  );
});

const st = StyleSheet.create({
  gridUnderlay: {
    ...StyleSheet.absoluteFillObject,
    paddingHorizontal: GRID_PAD_X,
    paddingTop: GRID_PAD_TOP,
    paddingBottom: GRID_PAD_BOTTOM,
    gap: GRID_GAP,
    zIndex: 0,
    overflow: 'visible',
  },
  chestUnderCell: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'visible',
  },
  chestOuterAura: {
    position: 'absolute',
    top: -5,
    bottom: -5,
    left: -6,
    right: -6,
    borderRadius: 17,
    backgroundColor: 'rgba(251, 191, 36, 0.52)',
    borderWidth: 2,
    borderColor: 'rgba(245, 158, 11, 0.85)',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 0 18px 6px rgba(245, 158, 11, 0.72), 0 0 8px 2px rgba(254, 240, 138, 0.92)' } as object)
      : {
          shadowColor: '#F59E0B',
          shadowOpacity: 0.8,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 0 },
          elevation: 8,
        }),
  },
  chestInnerAura: {
    position: 'absolute',
    top: -2,
    bottom: -2,
    left: -2,
    right: -2,
    borderRadius: 14,
    backgroundColor: 'rgba(254, 240, 138, 0.58)',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
  },
  // Around the card and behind it, so it does not run through the tab over the spot.
  chestPeekRim: {
    position: 'absolute',
    top: -2,
    bottom: -2,
    left: -2,
    right: -2,
    borderRadius: 14,
    borderWidth: 2.2,
    borderColor: '#D97706',
    backgroundColor: 'rgba(254, 243, 199, 0.08)',
  },
  chestCornerPip: {
    position: 'absolute',
    top: STICKER_DEPTH - 18,
    left: -3,
    width: 17,
    height: 17,
    borderRadius: 8.5,
    backgroundColor: '#FEF08A',
    borderWidth: 1.8,
    borderColor: '#B45309',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 13,
    ...PAPER_SHADOW.sm,
  },
  gridOverlay: {
    ...StyleSheet.absoluteFillObject,
    paddingHorizontal: GRID_PAD_X,
    paddingTop: GRID_PAD_TOP,
    paddingBottom: GRID_PAD_BOTTOM,
    gap: GRID_GAP,
    zIndex: 8,
  },
  vfxStage: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 25,
    overflow: 'visible',
  },
  gridRow: {
    flex: 1,
    flexDirection: 'row',
    gap: GRID_GAP,
  },
  gridCell: {
    flex: 1,
    position: 'relative',
  },
  socketRim: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 11,
    borderWidth: 2,
    borderStyle: 'dashed',
  },
  socketRimGold: {
    borderWidth: 2.5,
    borderStyle: 'solid',
  },
  socketBadge: {
    position: 'absolute',
    // Straddles the card's top edge, mostly in the gap between cards: STICKER_DEPTH is all it takes from the card.
    top: STICKER_DEPTH - 16,
    height: 16,
    right: -3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    zIndex: 12,
  },
  socketBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  beatFlashFrame: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 12,
    borderWidth: 3.5,
    zIndex: 14,
  },
});
