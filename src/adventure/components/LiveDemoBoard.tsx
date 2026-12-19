/**
 * Reusable looping 3×3 visual demonstration board powered by the REAL `GameBoard` + `Card`.
 *
 * Zero duplicated card or board rendering code: every shape, color, badge (Mark, Piñata,
 * Wanted, Chest, Bomb, Snare, Link, Dud, Face-Down, Holo, Gold, Fire, Sticky, Giant, Wild),
 * and visual improvement to the live game board automatically flows through here.
 *
 * Battery & motion guardrails:
 *  - Gated on `useAppActive()` and tracked via `registerInterval('LiveDemoBoard')`.
 *  - Honors `useReducedMotion()` with a crisp static keyframe (`staticStepIndex`) and 0 timers.
 *  - Uses only GPU-composited `transform` and `opacity` with `cancelAnimation` cleanup.
 */
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Polygon, Rect } from 'react-native-svg';
import { CardBoardProvider, type CardBoardOverlay } from '@/components/Card';
import GameBoard from '@/components/GameBoard';
import Icon, { type IconName } from '@/components/Icon';
import { CraftIcon } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { AttributeName, BoardConnection, Card as CardType, Color, Number as CardNumber, Shape } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import { EASE, MS, SPRING, stayTiming } from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import { isSvgEl } from './armoryHudShared';
import { INK } from './ui';

const HAS_SVG = isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(Circle) && isSvgEl(Polygon) && isSvgEl(Line) && isSvgEl(Rect);

const DEMO_NOOP = () => {};
const EMPTY_OVERLAY: CardBoardOverlay = {};
const EMPTY_CONNECTIONS: BoardConnection[] = [];
const DEFAULT_DEMO_ATTRS: AttributeName[] = ['shape', 'color', 'number'];

// Match GameBoard's exact grid metrics (paddingHorizontal: 9, paddingTop: 7, paddingBottom: 9, gap: 9)
const GRID_PAD_X = 9;
const GRID_PAD_TOP = 7;
const GRID_PAD_BOTTOM = 9;
const GRID_GAP = 9;
const GRID_COLS = 3;
const VIRTUAL_W = 306;
const VIRTUAL_ROW_H = 74;

const virtualHeightForRows = (rows: number): number =>
  GRID_PAD_TOP + GRID_PAD_BOTTOM + rows * VIRTUAL_ROW_H + Math.max(0, rows - 1) * GRID_GAP;

export interface DemoCallout {
  text: string;
  tone?: 'gold' | 'crimson' | 'teal' | 'purple' | 'orange' | 'sky';
  icon?: IconName;
  /** Anchor near a specific board slot (0..8); omit for centered stage banner. */
  slot?: number;
}

export type DemoHudState =
  | { kind: 'counter'; fillPct: number; ruleLabel: string; hitState?: 'charging' | 'gold' | 'perfect' }
  | { kind: 'hints'; count: number; pressed?: boolean }
  | { kind: 'hearts'; current: number; max: number; shield?: number; deltaText?: string }
  | { kind: 'timer'; seconds: number; delta?: string; frozen?: boolean; urgent?: boolean }
  | { kind: 'meter'; label: string; value: string; progress?: number; accent?: string; icon?: IconName };

export interface DemoBoardStep {
  /** Hold duration before advancing to the next step (ms). */
  durationMs: number;
  /** Short 1-line label describing this step (e.g. "1. Spot the Piñata", "2. Match 2× → POP!"). */
  stepLabel?: string;
  /** Real `Card` objects rendered directly by `GameBoard` (`columns={3}`). */
  cards: readonly CardType[];
  /** Active traits for `GameBoard` (defaults to shape, color, number). */
  activeAttributes?: AttributeName[];
  /** Selected card IDs (in pick order 1-2-3) passed to `GameBoard` `demoSelectedIds`. */
  selectedIds?: readonly string[];
  /** Hinted / glowing card IDs passed to `GameBoard` `manualHintCardIds`. */
  hintIds?: readonly string[];
  /** Wrong-pick card IDs passed to `GameBoard` `demoMissedIds` (triggers real crimson X shake). */
  missedIds?: readonly string[];
  /** Matched / clearing card IDs passed to `GameBoard` `externalMatchedCardIds`. */
  matchedIds?: readonly string[];
  /** Dimmed card IDs passed to `GameBoard` `dimmedCardIds`. */
  dimmedIds?: readonly string[];
  /** Slot index (0..N-1) to zoom/spotlight with a crisp ring & tag so players see what to look for. */
  spotlightSlot?: number | null;
  /** Crisp micro-tag shown on the spotlighted slot (e.g. "MARK!", "BOMB!", "SAFE ✓"). */
  spotlightTag?: string;
  /** Color of the spotlight ring (defaults to warm gold `#D97706`). */
  spotlightColor?: string;
  /** Real `BoardConnection` links rendered via `GameBoard`'s `BoardLinkTethers`. */
  connections?: BoardConnection[];
  /** Optional `CardBoardProvider` overlay (mirror, tightrope, bingo, pendulum, bounty, potatoAtMs). */
  boardOverlay?: CardBoardOverlay;
  /** Optional `CardBoardProvider` clockMs for live gamble countdown badges. */
  clockMs?: number | null;
  /** Slots bursting with an explosion / fire / shatter ring. */
  blastSlots?: readonly number[];
  /** Color tint for blast rings (defaults to `#EA580C`). */
  blastColor?: string;
  /** Optional horizontal laser beam across a grid row (0..2). */
  laserRow?: number | null;
  /** Optional vertical laser beam across a grid column (0..2). */
  laserCol?: number | null;
  /** Laser color tint (defaults to `#0284C7`). */
  laserColor?: string;
  /** Ordered slot indices connected by electric ricochet bolts. */
  ricochetSlots?: readonly number[];
  /** Dashed rope rectangle drawn around a Card Lasso bounding box. */
  lassoBox?: { r0: number; c0: number; r1: number; c1: number };
  /** Crisp directional arrow from one slot to another (Snare, Twin, Gravity, Copy). */
  arrow?: { fromSlot: number; toSlot: number; color?: string };
  /** Floating callout pills rendered over the board or target slot. */
  callouts?: readonly DemoCallout[];
  /** Optional authentic mini HUD bar paired with the board (Counter Bar, Hint Bulb, Hearts, Timer, Meter). */
  hud?: DemoHudState;
}

export interface LiveDemoBoardProps {
  steps: readonly DemoBoardStep[];
  /** Which step to display statically when `useReducedMotion()` is enabled (defaults to last step). */
  staticStepIndex?: number;
  /** Maximum rendered board width in px (auto-shrinks cleanly if parent is narrower). */
  maxWidth?: number;
  /** Compact padding & HUD height for inline cards. */
  compact?: boolean;
  /** Optional border/stage accent tint. */
  accent?: string;
  /** Hide the footer step label / dots strip when embedding tightly inside another header. */
  hideStepFooter?: boolean;
  /** Optional testID applied to the outer demo board frame. */
  testID?: string;
  /** Optional testID applied specifically to the looping vs static board stage wrapper. */
  stageTestID?: string;
  /** Optional accessibility label summarizing the demonstration. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Concise helper for building real `Card` objects in demo scenarios. */
export const demoCard = (
  id: string,
  shape: Shape,
  color: Color,
  number: CardNumber = 1,
  extra?: Partial<Omit<CardType, 'id' | 'shape' | 'color' | 'number'>>
): CardType => ({
  id,
  shape,
  color,
  number,
  shading: extra?.shading ?? 'solid',
  selected: false,
  ...extra,
});

const CALLOUT_TONES: Record<NonNullable<DemoCallout['tone']>, { bg: string; border: string; fg: string }> = {
  gold: { bg: '#FEF3C7', border: '#B45309', fg: '#78350F' },
  crimson: { bg: '#DC2626', border: '#7F1D1D', fg: '#FFFFFF' },
  teal: { bg: '#0F766E', border: '#115E59', fg: '#FFFFFF' },
  purple: { bg: '#7C3AED', border: '#4C1D95', fg: '#FFFFFF' },
  orange: { bg: '#EA580C', border: '#9A3412', fg: '#FFFFFF' },
  sky: { bg: '#0284C7', border: '#075985', fg: '#FFFFFF' },
};

const slotRect = (slot: number, rowCount: number) => {
  const cellW = (VIRTUAL_W - GRID_PAD_X * 2 - (GRID_COLS - 1) * GRID_GAP) / GRID_COLS;
  const virtualH = virtualHeightForRows(rowCount);
  const cellH = (virtualH - GRID_PAD_TOP - GRID_PAD_BOTTOM - (rowCount - 1) * GRID_GAP) / rowCount;
  const row = Math.floor(slot / GRID_COLS);
  const col = slot % GRID_COLS;
  const x = GRID_PAD_X + col * (cellW + GRID_GAP);
  const y = GRID_PAD_TOP + row * (cellH + GRID_GAP);
  return { x, y, w: cellW, h: cellH, cx: x + cellW * 0.5, cy: y + cellH * 0.5 };
};

const DemoCounterFill: React.FC<{ fillPct: number; isPerfect: boolean; reducedMotion: boolean }> = ({
  fillPct, isPerfect, reducedMotion,
}) => {
  const frac = Math.max(0.08, Math.min(1, fillPct / 100));
  const scaleX = useSharedValue(frac);
  useEffect(() => {
    cancelAnimation(scaleX);
    if (reducedMotion) {
      scaleX.value = frac;
      return;
    }
    scaleX.value = withTiming(frac, { duration: MS.quick, easing: EASE.ui });
    return () => cancelAnimation(scaleX);
  }, [frac, reducedMotion, scaleX]);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: scaleX.value }] }));
  return <Animated.View style={[st.hudCounterFill, isPerfect && st.hudCounterFillPerfect, animStyle]} />;
};

const DemoHudStrip: React.FC<{ hud: DemoHudState; compact?: boolean; reducedMotion?: boolean }> = memo(function DemoHudStrip({ hud, compact, reducedMotion = false }) {
  switch (hud.kind) {
    case 'counter': {
      const clampedFill = Math.max(8, Math.min(100, hud.fillPct));
      const isPerfect = hud.hitState === 'perfect';
      const isGold = hud.hitState === 'gold' || isPerfect;
      return (
        <View style={[st.hudCounterWrap, compact && st.hudCounterWrapCompact]} testID="brief-counter-bar-preview">
          <DemoCounterFill fillPct={clampedFill} isPerfect={isPerfect} reducedMotion={reducedMotion} />
          <View style={[st.hudCounterGoldZone, isGold && st.hudCounterGoldZoneHot]}>
            <Text style={st.hudCounterStar}>★</Text>
          </View>
          <View pointerEvents="none" style={st.hudCounterStitch} />
          <View style={st.hudCounterInner}>
            <CraftIcon name="swords" size={compact ? 12 : 14} />
            <Text style={st.hudCounterLabel} numberOfLines={1}>
              {isPerfect ? 'PERFECT ★ COUNTER!' : `COUNTER · ${hud.ruleLabel}`}
            </Text>
          </View>
        </View>
      );
    }

    case 'hints':
      return (
        <View style={st.hudTopRightRow}>
          <View style={st.hudHintHintLabelWrap}>
            <Text style={st.hudMiniSub} numberOfLines={1}>
              {hud.pressed ? 'Match lit up!' : 'Top-right Hint'}
            </Text>
          </View>
          <View
            testID="brief-hint-btn-preview"
            style={[st.hudHintBtn, hud.pressed && st.hudHintBtnPressed]}
          >
            <View pointerEvents="none" style={st.hudHintStitch} />
            <Icon name="lorc/light-bulb" size={14} color={INK} noShadow />
            <Text style={st.hudHintCount}>{hud.count}</Text>
          </View>
        </View>
      );

    case 'hearts':
      return (
        <View style={st.hudBarRow} testID="demo-hud-hearts">
          <View style={st.hudHeartsIcons}>
            {Array.from({ length: Math.min(5, Math.max(1, hud.max)) }, (_, idx) => (
              <Icon
                key={idx}
                name={idx < hud.current ? 'lorc/shining-heart' : 'lorc/broken-heart'}
                size={15}
                color={idx < hud.current ? '#DC2626' : '#A8A29E'}
                noShadow
              />
            ))}
            {(hud.shield ?? 0) > 0 && (
              <View style={st.hudShieldPill}>
                <Icon name="lorc/checked-shield" size={12} color="#1D4ED8" noShadow />
                <Text style={st.hudShieldText}>{`+${hud.shield}`}</Text>
              </View>
            )}
          </View>
          {hud.deltaText ? (
            <View style={st.hudDeltaPill}>
              <Text style={st.hudDeltaText} numberOfLines={1}>{hud.deltaText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'timer':
      return (
        <View style={st.hudBarRow} testID="demo-hud-timer">
          <View style={[st.hudTimerPill, hud.frozen && st.hudTimerFrozen, hud.urgent && st.hudTimerUrgent]}>
            <Icon
              name={hud.frozen ? 'lorc/snowflake-1' : 'lorc/stopwatch'}
              size={13}
              color={hud.urgent ? '#FFFFFF' : hud.frozen ? '#0369A1' : '#1E4A7A'}
              noShadow
            />
            <Text style={[st.hudTimerText, hud.urgent && st.hudTimerTextUrgent]}>{`${hud.seconds}s`}</Text>
            {hud.frozen && <Text style={st.hudFrozenTag}>FROZEN</Text>}
          </View>
          {hud.delta ? (
            <View style={st.hudDeltaPill}>
              <Text style={st.hudDeltaText} numberOfLines={1}>{hud.delta}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'meter':
      return (
        <View style={st.hudBarRow} testID="demo-hud-meter">
          <View style={st.hudMeterLeft}>
            {hud.icon ? <Icon name={hud.icon} size={13} color={hud.accent ?? PAPER.tealDark} noShadow /> : null}
            <Text style={st.hudMeterLabel} numberOfLines={1}>{hud.label}</Text>
          </View>
          <View style={[st.hudMeterValuePill, hud.accent ? { backgroundColor: hud.accent } : undefined]}>
            <Text style={st.hudMeterValueText} numberOfLines={1}>{hud.value}</Text>
          </View>
        </View>
      );
  }
});

const LiveDemoBoard: React.FC<LiveDemoBoardProps> = ({
  steps,
  staticStepIndex,
  maxWidth = 286,
  compact = false,
  accent = '#D6C4A8',
  hideStepFooter = false,
  testID = 'live-demo-board',
  stageTestID,
  accessibilityLabel,
  style,
}) => {
  const reducedMotion = useReducedMotion();
  const appActive = useAppActive();
  const [measuredWidth, setMeasuredWidth] = useState<number>(maxWidth);
  const [stepIndex, setStepIndex] = useState(0);

  const safeStaticIdx = Math.max(0, Math.min(steps.length - 1, staticStepIndex ?? steps.length - 1));
  const isAnimating = appActive && !reducedMotion && steps.length > 1;
  const activeIdx = reducedMotion ? safeStaticIdx : stepIndex % Math.max(1, steps.length);
  const step = steps[activeIdx] ?? steps[0];

  useEffect(() => {
    setStepIndex(0);
  }, [steps]);

  useEffect(() => {
    if (!isAnimating) return;
    const unregister = registerInterval('LiveDemoBoard');
    const delay = Math.max(260, steps[activeIdx]?.durationMs ?? 700);
    const timer = setTimeout(() => {
      setStepIndex(prev => (prev + 1) % steps.length);
    }, delay);
    return () => {
      clearTimeout(timer);
      unregister();
    };
  }, [isAnimating, activeIdx, steps]);

  // Crisp one-shot pop on FX/callout step entry (0 idle RAFs between beats)
  const fxPop = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(fxPop);
    if (reducedMotion) {
      fxPop.value = 1;
      return () => cancelAnimation(fxPop);
    }
    fxPop.value = 0.84;
    fxPop.value = withSpring(1, SPRING.snappy);
    return () => cancelAnimation(fxPop);
  }, [activeIdx, reducedMotion, fxPop]);

  const fxFade = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(fxFade);
    if (reducedMotion) {
      fxFade.value = 1;
      return () => cancelAnimation(fxFade);
    }
    fxFade.value = 0.55;
    fxFade.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
    return () => cancelAnimation(fxFade);
  }, [activeIdx, reducedMotion, fxFade]);

  const fxPopStyle = useAnimatedStyle(() => ({
    opacity: fxFade.value,
    transform: [{ scale: fxPop.value }],
  }));

  const handleContainerLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const w = Math.floor(e.nativeEvent.layout.width);
      if (w > 40) setMeasuredWidth(prev => (Math.abs(prev - w) < 2 ? prev : w));
    },
    []
  );

  const maxRows = useMemo(
    () => Math.max(3, ...steps.map(s => Math.max(1, Math.ceil(s.cards.length / GRID_COLS)))),
    [steps]
  );
  const virtualH = virtualHeightForRows(maxRows);
  const stageW = Math.min(maxWidth, Math.max(120, measuredWidth));
  const scale = Math.min(1, stageW / VIRTUAL_W);
  const scaledW = Math.round(VIRTUAL_W * scale);
  const scaledH = Math.round(virtualH * scale);

  const renderedCards = useMemo<CardType[]>(() => {
    if (!step) return [];
    const sel = step.selectedIds ? new Set(step.selectedIds) : null;
    if (!sel) return step.cards as CardType[];
    return step.cards.map(c => (sel.has(c.id) !== c.selected ? { ...c, selected: sel.has(c.id) } : c));
  }, [step]);

  if (!step) return null;

  const stepRows = Math.max(1, Math.ceil(step.cards.length / GRID_COLS));

  const spotlightBox =
    step.spotlightSlot !== undefined && step.spotlightSlot !== null && step.spotlightSlot >= 0 && step.spotlightSlot < step.cards.length
      ? slotRect(step.spotlightSlot, stepRows)
      : null;

  const showHudTop = step.hud && step.hud.kind !== 'counter';
  const showHudBottom = step.hud && step.hud.kind === 'counter';

  return (
    <View
      testID={testID}
      accessibilityLabel={accessibilityLabel ?? step.stepLabel ?? 'Interactive board demonstration'}
      style={[st.outer, compact && st.outerCompact, { borderColor: accent }, style]}
      onLayout={handleContainerLayout}
    >
      {showHudTop && step.hud ? <DemoHudStrip hud={step.hud} compact={compact} reducedMotion={reducedMotion} /> : null}

      <View
        testID={stageTestID}
        pointerEvents="none"
        style={[st.boardStageClip, { width: scaledW, height: scaledH }]}
      >
        <View
          style={[
            st.virtualStage,
            {
              width: VIRTUAL_W,
              height: virtualH,
              transform: [{ scale }],
            },
          ]}
        >
          <CardBoardProvider overlay={step.boardOverlay ?? EMPTY_OVERLAY} clockMs={step.clockMs ?? null}>
            <GameBoard
              cards={renderedCards}
              columns={GRID_COLS}
              onMatch={DEMO_NOOP}
              onInvalidSelection={DEMO_NOOP}
              playerStats={DEFAULT_PLAYER_STATS}
              isPlayerTurn
              activeAttributes={step.activeAttributes ?? DEFAULT_DEMO_ATTRS}
              isPaused
              disableManualHint
              disableSleepyIdle
              quietRewards
              effects={!reducedMotion}
              connections={step.connections ?? EMPTY_CONNECTIONS}
              manualHintCardIds={step.hintIds ? [...step.hintIds] : undefined}
              dimmedCardIds={step.dimmedIds ? [...step.dimmedIds] : undefined}
              dimmedOpacity={0.42}
              externalMatchedCardIds={step.matchedIds}
              demoSelectedIds={step.selectedIds}
              demoMissedIds={step.missedIds}
              demoSpotlightSlot={step.spotlightSlot ?? null}
              demoQuiet
            />
          </CardBoardProvider>

          {/* Declarative SVG & Pop FX layer aligned 1:1 to virtual GameBoard grid coordinates */}
          <View pointerEvents="none" style={st.fxLayer}>
            {HAS_SVG && (step.lassoBox || step.arrow || (step.ricochetSlots && step.ricochetSlots.length >= 2) || step.laserRow != null || step.laserCol != null) && (
              <Svg width={VIRTUAL_W} height={virtualH} style={StyleSheet.absoluteFill}>
                {/* Card Lasso bounding box */}
                {step.lassoBox && (() => {
                  const tl = slotRect(step.lassoBox.r0 * GRID_COLS + step.lassoBox.c0, stepRows);
                  const br = slotRect(step.lassoBox.r1 * GRID_COLS + step.lassoBox.c1, stepRows);
                  return (
                    <Rect
                      x={tl.x - 4}
                      y={tl.y - 4}
                      width={br.x + br.w - tl.x + 8}
                      height={br.y + br.h - tl.y + 8}
                      rx={14}
                      ry={14}
                      fill="rgba(245, 158, 11, 0.14)"
                      stroke="#D97706"
                      strokeWidth={3.5}
                      strokeDasharray="8,5"
                    />
                  );
                })()}

                {/* Horizontal Row Laser */}
                {step.laserRow !== undefined && step.laserRow !== null && (() => {
                  const left = slotRect(step.laserRow * GRID_COLS, stepRows);
                  const color = step.laserColor ?? '#0284C7';
                  return (
                    <>
                      <Rect x={4} y={left.cy - 11} width={VIRTUAL_W - 8} height={22} rx={11} fill={color} opacity={0.28} />
                      <Rect x={6} y={left.cy - 5} width={VIRTUAL_W - 12} height={10} rx={5} fill={color} opacity={0.92} />
                      <Rect x={10} y={left.cy - 2} width={VIRTUAL_W - 20} height={4} rx={2} fill="#FFFFFF" opacity={0.95} />
                    </>
                  );
                })()}

                {/* Vertical Column Laser */}
                {step.laserCol !== undefined && step.laserCol !== null && (() => {
                  const top = slotRect(step.laserCol, stepRows);
                  const color = step.laserColor ?? '#0284C7';
                  return (
                    <>
                      <Rect x={top.cx - 11} y={4} width={22} height={virtualH - 8} rx={11} fill={color} opacity={0.28} />
                      <Rect x={top.cx - 5} y={6} width={10} height={virtualH - 12} rx={5} fill={color} opacity={0.92} />
                      <Rect x={top.cx - 2} y={10} width={4} height={virtualH - 20} rx={2} fill="#FFFFFF" opacity={0.95} />
                    </>
                  );
                })()}

                {/* Ricochet Lightning Chain */}
                {step.ricochetSlots && step.ricochetSlots.length >= 2 && (() => {
                  const pts = step.ricochetSlots.map(s => slotRect(s, stepRows));
                  const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.cx.toFixed(1)} ${p.cy.toFixed(1)}`).join(' ');
                  return (
                    <>
                      <Path d={d} fill="none" stroke="#FFFFFF" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
                      <Path d={d} fill="none" stroke="#9333EA" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="6,4" />
                      {pts.map((p, idx) => (
                        <Circle key={idx} cx={p.cx} cy={p.cy} r={idx === 0 ? 7 : 9} fill="#FDE047" stroke="#7E22CE" strokeWidth={2.5} />
                      ))}
                    </>
                  );
                })()}

                {/* Directional Arrow (Snare safe target, Twin pop, Gravity drop) */}
                {step.arrow && (() => {
                  const from = slotRect(step.arrow.fromSlot, stepRows);
                  const to = slotRect(step.arrow.toSlot, stepRows);
                  const dx = to.cx - from.cx;
                  const dy = to.cy - from.cy;
                  const len = Math.hypot(dx, dy) || 1;
                  const ux = dx / len;
                  const uy = dy / len;
                  const sx = from.cx + ux * 18;
                  const sy = from.cy + uy * 18;
                  const ex = to.cx - ux * 18;
                  const ey = to.cy - uy * 18;
                  const px = -uy;
                  const py = ux;
                  const headPts = `${ex.toFixed(1)},${ey.toFixed(1)} ${(ex - ux * 12 + px * 7).toFixed(1)},${(ey - uy * 12 + py * 7).toFixed(1)} ${(ex - ux * 12 - px * 7).toFixed(1)},${(ey - uy * 12 - py * 7).toFixed(1)}`;
                  const color = step.arrow.color ?? '#0F766E';
                  return (
                    <>
                      <Line x1={sx} y1={sy} x2={ex - ux * 6} y2={ey - uy * 6} stroke="#FFFFFF" strokeWidth={7} strokeLinecap="round" />
                      <Line x1={sx} y1={sy} x2={ex - ux * 6} y2={ey - uy * 6} stroke={color} strokeWidth={4} strokeLinecap="round" />
                      <Polygon points={headPts} fill={color} stroke="#FFFFFF" strokeWidth={1.5} strokeLinejoin="round" />
                    </>
                  );
                })()}
              </Svg>
            )}

            {/* Blast / Explosion / Fire Shockwave Rings */}
            {step.blastSlots?.map(slot => {
              if (slot < 0 || slot >= step.cards.length) return null;
              const box = slotRect(slot, stepRows);
              const blastColor = step.blastColor ?? '#EA580C';
              return (
                <Animated.View
                  key={`blast-${slot}`}
                  testID={`demo-blast-slot-${slot}`}
                  style={[
                    st.blastRing,
                    {
                      left: box.x - 3,
                      top: box.y - 3,
                      width: box.w + 6,
                      height: box.h + 6,
                      borderColor: blastColor,
                      backgroundColor: `${blastColor}26`,
                    },
                    fxPopStyle,
                  ]}
                >
                  <View style={[st.blastBadge, { backgroundColor: blastColor }]}>
                    <Icon
                      name={blastColor === '#DC2626' ? 'lorc/campfire' : 'lorc/bright-explosion'}
                      size={12}
                      color="#FFFFFF"
                      noShadow
                    />
                  </View>
                </Animated.View>
              );
            })}

            {/* Zoom / Spotlight Target Ring + Tag */}
            {spotlightBox && (
              <Animated.View
                testID={`demo-spotlight-slot-${step.spotlightSlot}`}
                style={[
                  st.spotlightRing,
                  {
                    left: spotlightBox.x - 5,
                    top: spotlightBox.y - 5,
                    width: spotlightBox.w + 10,
                    height: spotlightBox.h + 10,
                    borderColor: step.spotlightColor ?? '#D97706',
                  },
                  fxPopStyle,
                ]}
              >
                {step.spotlightTag ? (
                  <View
                    style={[
                      st.spotlightTagPill,
                      { backgroundColor: step.spotlightColor ?? '#D97706' },
                      (step.spotlightSlot ?? 0) < GRID_COLS ? st.spotlightTagBottom : st.spotlightTagTop,
                    ]}
                  >
                    <Text style={st.spotlightTagText} numberOfLines={1}>{step.spotlightTag}</Text>
                  </View>
                ) : null}
              </Animated.View>
            )}

            {/* Impact / Payoff Floating Callouts */}
            {step.callouts?.map((c, idx) => {
              const tone = CALLOUT_TONES[c.tone ?? 'gold'];
              const pos =
                c.slot !== undefined && c.slot >= 0 && c.slot < step.cards.length
                  ? (() => {
                      const r = slotRect(c.slot, stepRows);
                      return { left: Math.max(8, Math.min(VIRTUAL_W - 148, r.cx - 68)), top: Math.max(8, r.cy - 18) };
                    })()
                  : null;
              return (
                <Animated.View
                  key={`callout-${idx}-${c.text}`}
                  testID={`demo-callout-${idx}`}
                  style={[
                    st.calloutPill,
                    pos ? { position: 'absolute', left: pos.left, top: pos.top } : st.calloutCentered,
                    { backgroundColor: tone.bg, borderColor: tone.border },
                    fxPopStyle,
                  ]}
                >
                  {c.icon ? <Icon name={c.icon} size={13} color={tone.fg} noShadow /> : null}
                  <Text style={[st.calloutText, { color: tone.fg }]} numberOfLines={1}>{c.text}</Text>
                </Animated.View>
              );
            })}
          </View>
        </View>
      </View>

      {showHudBottom && step.hud ? <DemoHudStrip hud={step.hud} compact={compact} reducedMotion={reducedMotion} /> : null}

      {!hideStepFooter && (step.stepLabel || steps.length > 1) ? (
        <View style={st.footerRow}>
          <Text style={st.stepLabel}>
            {step.stepLabel ?? ''}
          </Text>
          {steps.length > 1 && (
            <View style={st.dotsRow}>
              {steps.map((_, idx) => (
                <View key={idx} style={[st.dot, idx === activeIdx && st.dotActive]} />
              ))}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
};

const st = StyleSheet.create({
  outer: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: PAPER.creamDeep,
    borderRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#D6C4A8',
    borderBottomColor: '#BDA786',
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 5,
    overflow: 'hidden',
  },
  outerCompact: {
    paddingHorizontal: 4,
    paddingVertical: 4,
    gap: 4,
    borderRadius: 10,
  },
  boardStageClip: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 8,
  },
  virtualStage: {
    position: 'relative',
  },
  fxLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
  },
  spotlightRing: {
    position: 'absolute',
    borderRadius: 14,
    borderWidth: 3.5,
    backgroundColor: 'rgba(254, 243, 199, 0.14)',
    alignItems: 'center',
  },
  spotlightTagPill: {
    position: 'absolute',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    ...PAPER_SHADOW.sm,
  },
  spotlightTagTop: { top: -13 },
  spotlightTagBottom: { bottom: -13 },
  spotlightTagText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: '#FFFFFF',
  },
  blastRing: {
    position: 'absolute',
    borderRadius: 13,
    borderWidth: 3,
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    padding: 3,
  },
  blastBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calloutPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 2,
    ...PAPER_SHADOW.md,
  },
  calloutCentered: {
    position: 'absolute',
    alignSelf: 'center',
    top: '42%',
  },
  calloutText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  footerRow: {
    width: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    gap: 8,
  },
  stepLabel: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '800',
    color: PAPER.ink,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#CBB89A',
  },
  dotActive: {
    width: 14,
    backgroundColor: PAPER.teal,
  },

  // Mini HUD strips paired with board demos
  hudBarRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    gap: 6,
  },
  hudTopRightRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 4,
    gap: 8,
  },
  hudHintHintLabelWrap: {
    flex: 1,
    alignItems: 'flex-end',
  },
  hudMiniSub: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.inkMuted,
  },
  hudHintBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 42,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: PAPER.gold,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.goldEdge,
    borderBottomColor: '#8B6210',
  },
  hudHintBtnPressed: {
    backgroundColor: '#FEF08A',
    borderColor: '#CA8A04',
    transform: [{ scale: 0.96 }],
  },
  hudHintStitch: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 2,
    right: 2,
    borderRadius: 5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.45)',
  },
  hudHintCount: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  hudCounterWrap: {
    position: 'relative',
    width: '100%',
    height: 28,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.crimson,
    borderBottomColor: PAPER.crimsonDark,
    backgroundColor: '#FAE2DF',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudCounterWrapCompact: {
    height: 25,
  },
  hudCounterFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: '#E89B96',
    transformOrigin: 'left center',
  },
  hudCounterFillPerfect: {
    backgroundColor: '#FACC15',
  },
  hudCounterGoldZone: {
    position: 'absolute',
    right: '8%',
    top: 0,
    bottom: 0,
    width: '26%',
    backgroundColor: 'rgba(250, 204, 21, 0.85)',
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: '#B45309',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudCounterGoldZoneHot: {
    backgroundColor: '#FACC15',
  },
  hudCounterStar: {
    fontSize: 11,
    fontWeight: '900',
    color: '#78350F',
  },
  hudCounterStitch: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 2.5,
    right: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(153, 41, 37, 0.42)',
  },
  hudCounterInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    zIndex: 3,
  },
  hudCounterLabel: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#7F1D1D',
    letterSpacing: 0.3,
  },
  hudHeartsIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hudShieldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#DBEAFE',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#2563EB',
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  hudShieldText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#1D4ED8',
  },
  hudTimerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E7F3FC',
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: '#1E4A7A',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  hudTimerFrozen: {
    backgroundColor: '#E0F2FE',
    borderColor: '#0284C7',
  },
  hudTimerUrgent: {
    backgroundColor: '#DC2626',
    borderColor: '#991B1B',
  },
  hudTimerText: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: '#1E4A7A',
  },
  hudTimerTextUrgent: {
    color: '#FFFFFF',
  },
  hudFrozenTag: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#0369A1',
  },
  hudDeltaPill: {
    backgroundColor: PAPER.cream,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#C5AD89',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  hudDeltaText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  hudMeterLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hudMeterLabel: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  hudMeterValuePill: {
    backgroundColor: PAPER.teal,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 1.5,
  },
  hudMeterValueText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.canvasWhite,
  },
});

export default memo(LiveDemoBoard);
