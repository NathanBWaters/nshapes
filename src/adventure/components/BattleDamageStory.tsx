/**
 * Arena-roguelike Cumulative Damage Breakdown & 3-Second Animated Battle Story.
 * Used across Adventure (`LevelResults`) and Starfall Summit (`SpireRewardScreen`, `SpireEndScreen`).
 * GPU-only curtain/playhead/bars, zero infinite loops, full Reduced Motion support.
 */
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import Icon from '@/components/Icon';
import { WeaponArtIcon } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { band, sfx } from '@/audio';
import { beltSynergyAttrSet } from '../ui/synergyMeta';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SPRING, exitMs, reducedFadeMs, stayTiming } from '@/utils/motion';
import { getArmoryWeapon } from '../data/armory';
import { getWeaponEvolution } from '../data/evolutions';
import type { WeaponBuild, WeaponBuilds } from '../data/weaponStats';
import type { CrescendoBeat, DamageSourceKind, DamageSourceSummary, DamageStory } from '../engine/damageStory';
import { FILL_LEFT, RotatingCaret } from './armoryHudShared';
import DamageSourceExplainer from './DamageSourceExplainer';
import { AnimatedDisclosure, INK, TONE, TactilePressable } from './ui';
import WeaponExplainer, { type EvolutionUnlockContext } from './WeaponExplainer';
import { bs, cancelAll, CreamPanel, ExpandCaret } from './battleShared';

export const STORY_SWEEP_MS = 2700;

const SWEEP_BEZ = [0.24, 0.06, 0.68, 1] as const;
const SWEEP_EASING = Easing.bezier(SWEEP_BEZ[0], SWEEP_BEZ[1], SWEEP_BEZ[2], SWEEP_BEZ[3]);
const cubic1d = (a: number, b: number, t: number): number =>
  3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
const bisectCubic = (inA: number, inB: number, outA: number, outB: number, target: number): number => {
  const clamped = Math.max(0, Math.min(1, target));
  let lo = 0; let hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) * 0.5;
    if (cubic1d(inA, inB, mid) < clamped) lo = mid; else hi = mid;
  }
  return cubic1d(outA, outB, (lo + hi) * 0.5);
};
const timeForSweepProgress = (p: number) => bisectCubic(SWEEP_BEZ[1], SWEEP_BEZ[3], SWEEP_BEZ[0], SWEEP_BEZ[2], p);
const sweepProgressAtTime = (u: number) => bisectCubic(SWEEP_BEZ[0], SWEEP_BEZ[2], SWEEP_BEZ[1], SWEEP_BEZ[3], u);

const CHART_H = 196;
const PAD_L = 36;
const PAD_R = 10;
const PAD_T = 28;
const PAD_B = 22;

const KIND_TAG: Record<DamageSourceKind, string> = {
  weapon: 'WEAPON', passive: 'PASSIVE', skill: 'SKILL', evolution: 'EVOLUTION', set: 'MATCHES', bonus: 'BONUS',
};
const formatSourceName = (name: string) => (name === 'Matched Sets' ? 'Matches' : name);
const formatStoryCopy = (text: string) => text.replace(/\bMatched Sets\b/g, 'Matches');
const isSlotPowerSource = (src: Pick<DamageSourceSummary, 'id' | 'name'>) =>
  src.id === 'set:slot_bonus' || src.id === 'bonus:slot_bonus' || src.id === 'bonus:slot_power' ||
  src.id === 'bonus:board_power' || /board.?slot|slot\s*(power|bonus)/i.test(src.name);

const niceAxisMax = (v: number): number => {
  if (v <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
};
const fmtDmg = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`);
const SPARK_DIRS = [[0, -16], [15, -7], [-15, -7], [11, 12], [-11, 12]] as const;

const PeakDot: React.FC<{ dx: number; dy: number; color: string; progress: SharedValue<number> }> = ({ dx, dy, color, progress }) => {
  const anim = useAnimatedStyle(() => {
    const t = progress.value;
    return { opacity: t <= 0 || t >= 1 ? 0 : (1 - t) * 0.95, transform: [{ translateX: dx * t }, { translateY: dy * t }, { scale: 0.5 + (1 - t) * 0.7 }] };
  });
  return <Animated.View style={[st.burstDot, { backgroundColor: color }, anim]} />;
};

const PeakBurst: React.FC<{ x: number; y: number; color: string; delayMs: number }> = ({ x, y, color, delayMs }) => {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = 0;
    p.value = withDelay(delayMs, withTiming(1, { duration: MS.panel, easing: EASE.enter }));
    return () => cancelAll(p);
  }, [delayMs, p]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: p.value <= 0 || p.value >= 1 ? 0 : (1 - p.value) * 0.95, transform: [{ scale: 0.3 + p.value * 1.65 }] }));
  return (
    <View pointerEvents="none" style={[st.burstAnchor, { left: x, top: y }]}>
      <Animated.View style={[st.burstRing, { borderColor: color }, ringStyle]} />
      {SPARK_DIRS.map(([dx, dy], i) => <PeakDot key={i} dx={dx} dy={dy} color={color} progress={p} />)}
    </View>
  );
};

const DamageSourceBar: React.FC<{ ratio: number; color: string; barProgress: SharedValue<number>; reduced: boolean }> = ({ ratio, color, barProgress, reduced }) => {
  const targetRatio = Math.max(0.06, Math.min(1, ratio));
  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.max(0.001, (reduced ? 1 : barProgress.value) * targetRatio) }],
  }));
  return (
    <View style={st.barTrack}>
      <Animated.View style={[st.barFillGpu, { backgroundColor: color }, fillStyle]} />
    </View>
  );
};

interface Props {
  story: DamageStory;
  title?: string;
  weaponBuilds?: WeaponBuilds;
  equippedEvolutions?: Record<string, string>;
  unlockedEvolutionIds?: readonly string[];
  allEvolutionsUnlocked?: boolean;
  evolutionUnlockContext?: EvolutionUnlockContext;
  resolveSourceCopy?: (src: DamageSourceSummary) => { title?: string; subtitle?: string; description?: string; body?: React.ReactNode } | null;
  startDelayMs?: number;
  active?: boolean;
  reduced?: boolean;
  muted?: boolean;
  defaultExpanded?: boolean;
  reelMode?: boolean;
  onCrescendoComplete?: () => void;
  onInteract?: () => void;
  headerRight?: React.ReactNode;
  slotBonus?: readonly number[];
  testID?: string;
}

const BattleDamageStory: React.FC<Props> = ({
  story, title, weaponBuilds, equippedEvolutions, unlockedEvolutionIds, allEvolutionsUnlocked = false,
  evolutionUnlockContext, resolveSourceCopy, startDelayMs = 260, active = true, reduced: reducedProp, muted = false,
  defaultExpanded = false, reelMode = false, onCrescendoComplete, onInteract, headerRight, slotBonus,
  testID = 'battle-damage-story',
}) => {
  const osReduced = useReducedMotion();
  const reduced = reducedProp ?? osReduced;
  const [expanded, setExpanded] = useState(defaultExpanded || reelMode);
  const chartUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradIdFor = (id: string) => `grad-${chartUid}-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const [chartWidth, setChartWidth] = useState(318);
  const chartH = reelMode ? 124 : CHART_H;
  const plotH = chartH - PAD_T - PAD_B;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [playRun, setPlayRun] = useState(0);
  const [liveCallout, setLiveCallout] = useState<string | null>(null);
  const [liveTotal, setLiveTotal] = useState<number>(story.totalDamage);

  const sweep = useSharedValue(reduced ? 1 : 0);
  const playheadOp = useSharedValue(0);
  const mvpScale = useSharedValue(1);
  const calloutOp = useSharedValue(1);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const autoPlayed = useRef(false);
  const plotW = Math.max(120, chartWidth - PAD_L - PAD_R);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  useEffect(() => () => { clearTimers(); cancelAll(sweep, playheadOp, mvpScale, calloutOp); }, [clearTimers, sweep, playheadOp, mvpScale, calloutOp]);

  useEffect(() => {
    calloutOp.value = 0;
    calloutOp.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.feedback) : MS.feedback, easing: EASE.ui });
  }, [liveCallout, selectedId, reduced, calloutOp]);

  const chartData = useMemo(() => {
    const pts = story.points;
    const n = pts.length;
    const maxY = niceAxisMax(Math.max(1, story.totalDamage));
    const xOf = (idx: number) => PAD_L + (n <= 1 ? plotW : (idx / (n - 1)) * plotW);
    const yOf = (val: number) => PAD_T + plotH - Math.min(1, Math.max(0, val / maxY)) * plotH;

    const topIds = new Set(story.chartSources.map(s => s.id));
    const tailSources = story.sources.filter(s => !topIds.has(s.id));
    const stackLayers: { id: string; color: string; cumulative: number[] }[] = [];
    if (tailSources.length > 0) {
      const tailCum = new Array<number>(n).fill(0);
      for (const s of tailSources) for (let i = 0; i < n; i++) tailCum[i] += s.cumulative[i] ?? 0;
      stackLayers.push({ id: '__other__', color: '#64748B', cumulative: tailCum });
    }
    for (const src of [...story.chartSources].reverse()) stackLayers.push({ id: src.id, color: src.color, cumulative: src.cumulative });

    const runningBase = new Array<number>(n).fill(0);
    const areas = stackLayers.map(src => {
      const tops: { x: number; y: number }[] = [];
      const bots: { x: number; y: number }[] = [];
      for (let i = 0; i < n; i++) {
        const b = runningBase[i];
        const t = b + (src.cumulative[i] ?? 0);
        runningBase[i] = t;
        const x = xOf(i);
        tops.push({ x, y: yOf(t) });
        bots.push({ x, y: yOf(b) });
      }
      const topPath = tops.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
      const botCmd = bots.slice().reverse().map(pt => `L${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
      const lastTop = tops[tops.length - 1] ?? { x: PAD_L, y: PAD_T + plotH };
      return { id: src.id, color: src.color, areaPath: `${topPath} ${botCmd} Z`, topPath, endX: lastTop.x, endY: lastTop.y };
    });

    const singlePaths = new Map<string, string>();
    for (const src of story.sources) {
      singlePaths.set(src.id, pts.map((_, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(src.cumulative[i] ?? 0).toFixed(1)}`).join(' '));
    }
    const totalPath = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(pt.totalCumulative).toFixed(1)}`).join(' ');
    const beatsWithPos = story.crescendoBeats.map(b => {
      const pt = pts[b.pointIndex] ?? pts[pts.length - 1];
      return { ...b, atMs: Math.round(timeForSweepProgress(b.progress) * STORY_SWEEP_MS), x: xOf(b.pointIndex), y: yOf(pt?.totalCumulative ?? story.totalDamage) };
    });
    const midIdx = Math.floor((n - 1) / 2);
    const xTicks = n >= 3
      ? [{ x: xOf(0), label: pts[0].label }, { x: xOf(midIdx), label: pts[midIdx].label }, { x: xOf(n - 1), label: pts[n - 1].label }]
      : [{ x: xOf(0), label: pts[0]?.label ?? '0:00' }, { x: xOf(n - 1), label: pts[n - 1]?.label ?? '' }];

    return { maxY, areas, singlePaths, totalPath, beatsWithPos, xTicks, yOf };
  }, [story, plotW, plotH]);

  const runCrescendo = useCallback((delay: number, allowAudio: boolean) => {
    clearTimers();
    if (reduced || story.totalDamage <= 0) {
      sweep.value = 1; playheadOp.value = 0; mvpScale.value = 1;
      setLiveTotal(story.totalDamage); setLiveCallout(null);
      return;
    }
    const startFn = () => {
      setPlayRun(r => r + 1); setLiveTotal(0); setLiveCallout(null);
      sweep.value = 0; playheadOp.value = 1; mvpScale.value = 1;
      sweep.value = withTiming(1, { duration: STORY_SWEEP_MS, easing: SWEEP_EASING });
      playheadOp.value = withDelay(STORY_SWEEP_MS - MS.feedback, withTiming(0, { duration: exitMs(MS.quick), easing: EASE.exitSoft }));

      const pts = story.points;
      const maxIdx = Math.max(1, pts.length - 1);
      for (let s = 1; s < 22; s++) {
        const u = s / 22;
        const fIdx = sweepProgressAtTime(u) * maxIdx;
        const lo = Math.floor(fIdx);
        const hi = Math.min(maxIdx, lo + 1);
        const v0 = pts[lo]?.totalCumulative ?? 0;
        const interp = Math.round(v0 + ((pts[hi]?.totalCumulative ?? v0) - v0) * (fIdx - lo));
        timers.current.push(setTimeout(() => setLiveTotal(interp), Math.round(u * STORY_SWEEP_MS)));
      }
      const beats = story.crescendoBeats;
      beats.forEach((beat, idx) => {
        const atMs = Math.round(timeForSweepProgress(beat.progress) * STORY_SWEEP_MS);
        timers.current.push(setTimeout(() => {
          setLiveCallout(beat.label);
          if (allowAudio && !muted) band.storyBeat({ weaponId: beat.weaponId, step: idx, totalSteps: beats.length });
        }, atMs));
      });
      timers.current.push(setTimeout(() => {
        setLiveTotal(story.totalDamage); setLiveCallout(null);
        mvpScale.value = withSequence(withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.lively));
        if (allowAudio && !muted) band.cue('storyClimax');
        onCrescendoComplete?.();
      }, STORY_SWEEP_MS));
    };

    if (delay > 0) {
      sweep.value = 1; setLiveTotal(story.totalDamage);
      timers.current.push(setTimeout(startFn, delay));
    } else {
      startFn();
    }
  }, [clearTimers, reduced, story, sweep, playheadOp, mvpScale, muted, onCrescendoComplete]);

  useEffect(() => {
    clearTimers(); autoPlayed.current = false;
    setSelectedId(null); setShowAll(false); setLiveCallout(null); setLiveTotal(story.totalDamage);
  }, [story, clearTimers]);

  useEffect(() => {
    if (!active || !expanded) {
      clearTimers(); cancelAll(sweep, playheadOp, mvpScale);
      playheadOp.value = 0; mvpScale.value = 1;
      if (autoPlayed.current || reduced) sweep.value = 1;
      setLiveCallout(null); setLiveTotal(story.totalDamage);
      return;
    }
    if (autoPlayed.current) return;
    autoPlayed.current = true;
    runCrescendo(defaultExpanded ? startDelayMs : 0, true);
  }, [active, expanded, defaultExpanded, startDelayMs, runCrescendo, clearTimers, sweep, playheadOp, mvpScale, reduced, story.totalDamage]);

  const curtainStyle = useAnimatedStyle(() => ({ opacity: sweep.value >= 0.999 ? 0 : 1, transform: [{ translateX: sweep.value * plotW }] }));
  const playheadStyle = useAnimatedStyle(() => ({ opacity: playheadOp.value, transform: [{ translateX: sweep.value * plotW }] }));
  const mvpStyle = useAnimatedStyle(() => ({ transform: [{ scale: mvpScale.value }] }));
  const calloutAnimStyle = useAnimatedStyle(() => ({ opacity: calloutOp.value }));

  if (story.totalDamage <= 0 || story.sources.length === 0) return null;

  const isExpanded = reelMode || expanded;
  const visibleSources = showAll && !reelMode ? story.sources : story.sources.slice(0, reelMode ? 3 : 4);
  const topSourceDmg = Math.max(1, story.sources[0]?.totalDamage ?? 1);
  const hiddenCount = reelMode ? 0 : Math.max(0, story.sources.length - visibleSources.length);
  const selectedSource: DamageSourceSummary | null = selectedId ? story.sources.find(s => s.id === selectedId) ?? null : null;
  const customCopy = selectedSource && resolveSourceCopy ? resolveSourceCopy(selectedSource) : null;
  const selectedWeapon = !customCopy && selectedSource?.kind === 'weapon' && selectedSource.weaponId ? getArmoryWeapon(selectedSource.weaponId, weaponBuilds) : undefined;
  const selectedBuild: WeaponBuild | undefined = selectedWeapon && weaponBuilds ? weaponBuilds[selectedWeapon.id] : undefined;
  const slotPowerSource = story.sources.find(isSlotPowerSource) ?? null;
  const slotBonusTotal = (slotBonus ?? []).reduce((sum, v) => sum + (v > 0 ? v : 0), 0);
  const empoweredSlotCount = (slotBonus ?? []).filter(v => v > 0).length;

  return (
    <CreamPanel stitched={!reelMode} elevation={reelMode ? 'none' : 'sm'} style={st.panelOuter} contentStyle={[st.panel, reelMode && st.panelReel]} testID={testID}>
      <TactilePressable
        testID={`${testID}-toggle`}
        disabled={reelMode}
        onPress={() => { sfx('click'); onInteract?.(); setExpanded(v => !v); }}
        translateY={BTN_PRESS.smallTranslateY}
        accessibilityRole="button"
        accessibilityState={{ expanded: isExpanded }}
        accessibilityLabel={`${isExpanded ? 'Collapse' : 'Expand'} Damage Breakdown`}
        style={st.headerRow}
      >
        <View style={st.titleGroup}>
          {!reelMode && <RotatingCaret open={isExpanded} color={INK} size={11} style={st.chevronWrap} />}
          <Icon name="delapouite/chart" size={16} color={PAPER.goldDark} />
          <Text style={st.titleText} numberOfLines={1}>{title ?? (story.xAxisMode === 'floors' ? 'Climb Damage Report' : 'Damage Breakdown')}</Text>
        </View>
        <View style={st.totalPillWrap}>
          <Text style={st.totalPill} testID={`${testID}-summary-total`}>{Math.round(story.totalDamage).toLocaleString()} Damage</Text>
        </View>
      </TactilePressable>

      <AnimatedDisclosure visible={isExpanded} travelY={8} style={st.expandedBody}>
        <>
          {headerRight && <View style={st.expandedControls}>{headerRight}</View>}
          <Text style={st.headline} numberOfLines={reelMode ? 1 : 2} testID={`${testID}-headline`}>{formatStoryCopy(story.headline)}</Text>

          <View style={st.chartBox} testID={`${testID}-chart`} onLayout={e => { const innerW = Math.floor(e.nativeEvent.layout.width) - 4; if (innerW > 120) setChartWidth(innerW); }}>
            <View style={st.chartTopBar} pointerEvents="none">
              <Animated.View style={[bs.flex1, calloutAnimStyle]}>
                {liveCallout ? (
                  <View style={st.calloutPill}><Text style={st.calloutText} numberOfLines={1}>{formatStoryCopy(liveCallout)}</Text></View>
                ) : selectedSource ? (
                  <View style={[st.calloutPill, { borderColor: selectedSource.color }]}>
                    <Text style={[st.calloutText, { color: selectedSource.color }]} numberOfLines={1}>{formatSourceName(selectedSource.name)} · {Math.round(selectedSource.totalDamage)} damage</Text>
                  </View>
                ) : (
                  <Text style={st.chartAxisHint} numberOfLines={1}>{story.xAxisMode === 'floors' ? 'Total damage by floor' : 'Total damage over time'}</Text>
                )}
              </Animated.View>
              <Text style={st.liveTotal} testID={`${testID}-total`}>{Math.round(liveTotal).toLocaleString()} Damage</Text>
            </View>

            <Svg width={chartWidth} height={chartH} pointerEvents="none">
              <Defs>
                {chartData.areas.map(a => (
                  <LinearGradient key={a.id} id={gradIdFor(a.id)} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={a.color} stopOpacity="0.62" />
                    <Stop offset="1" stopColor={a.color} stopOpacity="0.2" />
                  </LinearGradient>
                ))}
              </Defs>
              {[0, 0.5, 1].map((frac, idx) => {
                const val = chartData.maxY * frac;
                const y = chartData.yOf(val);
                return (
                  <React.Fragment key={idx}>
                    <Line x1={PAD_L} y1={y} x2={PAD_L + plotW} y2={y} stroke="rgba(54,36,18,0.16)" strokeWidth={1} strokeDasharray={frac === 0 ? undefined : '3,3'} />
                    <SvgText x={PAD_L - 5} y={y + 3.5} fill="#6B5744" fontSize="11" fontWeight="700" textAnchor="end">{fmtDmg(val)}</SvgText>
                  </React.Fragment>
                );
              })}
              {chartData.areas.map(a => {
                const dimmed = selectedId !== null && selectedId !== a.id;
                return (
                  <React.Fragment key={a.id}>
                    <Path d={a.areaPath} fill={`url(#${gradIdFor(a.id)})`} opacity={dimmed ? 0.14 : 1} />
                    <Path d={a.topPath} fill="none" stroke={a.color} strokeWidth={selectedId === a.id ? 2.8 : 1.8} strokeLinejoin="round" strokeLinecap="round" opacity={dimmed ? 0.22 : 0.95} />
                  </React.Fragment>
                );
              })}
              {selectedId && chartData.singlePaths.has(selectedId) && (
                <Path d={chartData.singlePaths.get(selectedId)!} fill="none" stroke={selectedSource?.color ?? PAPER.gold} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
              )}
              {!selectedId && <Path d={chartData.totalPath} fill="none" stroke={INK} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" opacity={0.78} />}
              {!selectedId && chartData.beatsWithPos.map((b, idx) => (
                <Circle key={idx} cx={b.x} cy={b.y} r={idx === chartData.beatsWithPos.length - 1 ? 4 : 3} fill={b.color} stroke={INK} strokeWidth={1.5} />
              ))}
              {chartData.xTicks.map((tk, i) => (
                <SvgText key={i} x={tk.x} y={chartH - 5} fill="#6B5744" fontSize="11" fontWeight="800" textAnchor={i === 0 ? 'start' : i === chartData.xTicks.length - 1 ? 'end' : 'middle'}>{tk.label}</SvgText>
              ))}
            </Svg>

            {!reduced && (
              <View pointerEvents="none" style={[st.revealClip, { left: PAD_L, top: PAD_T - 5, width: plotW + 8, height: plotH + 10 }]}>
                <Animated.View style={[st.curtain, curtainStyle]} />
                <Animated.View style={[st.playheadWrap, playheadStyle]}>
                  <View style={st.playheadGlow} />
                  <View style={st.playheadLine} />
                </Animated.View>
              </View>
            )}
            {!reduced && playRun > 0 && chartData.beatsWithPos.map((b: CrescendoBeat & { atMs: number; x: number; y: number }, idx) => (
              <PeakBurst key={`${playRun}-${idx}`} x={b.x} y={b.y} color={b.color} delayMs={b.atMs} />
            ))}
          </View>

          {!reelMode && (Boolean(slotPowerSource) || slotBonusTotal > 0) && (
            <View style={st.slotPowerStrip} testID={`${testID}-slot-power`}>
              <View style={st.slotPowerIcon}><Icon name="lorc/anvil-impact" size={14} color="#78350F" noShadow /></View>
              <View style={bs.flex1}>
                <Text style={st.slotPowerTitle} numberOfLines={1}>
                  Permanent Board-Slot Power{slotPowerSource ? ` · ${Math.round(slotPowerSource.totalDamage).toLocaleString()} damage` : ''}
                </Text>
                <Text style={st.slotPowerSub} numberOfLines={2}>
                  {slotBonusTotal > 0
                    ? `+${Math.round(slotBonusTotal)} permanent damage forged across ${empoweredSlotCount} board ${empoweredSlotCount === 1 ? 'slot' : 'slots'} (persists under new refills).`
                    : `Persisted on board sockets across card refills (${Math.max(1, Math.round((slotPowerSource?.share ?? 0) * 100))}% of fight damage).`}
                </Text>
              </View>
            </View>
          )}

          <View style={st.list} testID={`${testID}-rows`}>
            {visibleSources.map((src, idx) => {
              const isMvp = idx === 0 && story.sources.length > 1;
              const isSelected = selectedId === src.id;
              const pct = Math.max(1, Math.round(src.share * 100));
              const isSlotPower = isSlotPowerSource(src);
              const evoDef = src.kind === 'evolution' && src.id.startsWith('evo:') ? getWeaponEvolution(src.id.slice(4)) : undefined;
              const ownerWeaponId = src.weaponId ?? evoDef?.weaponId;
              const weaponObj = ownerWeaponId ? getArmoryWeapon(ownerWeaponId, weaponBuilds) : undefined;
              const cleanSourceName = formatSourceName(src.name);
              const rowDisplayName = src.kind === 'evolution' && weaponObj ? `${weaponObj.name} · ${cleanSourceName}` : cleanSourceName;
              const kindLabel = isSlotPower ? 'SLOT POWER' : src.id === 'bonus:holo' ? 'HOLO' : src.id === 'bonus:synergy' || src.id.startsWith('synergy:') ? 'SYNERGY' : (KIND_TAG[src.kind] ?? 'BONUS');
              const selectedSharePct = selectedSource ? (selectedSource.share > 0 ? Math.max(1, Math.round(selectedSource.share * 100)) : 0) : 0;
              const hitText = selectedSource ? `${Math.round(selectedSource.totalDamage).toLocaleString()} total damage (${selectedSharePct}%) · ${selectedSource.hits} ${selectedSource.hits === 1 ? 'hit' : 'hits'} · biggest hit +${Math.round(selectedSource.biggestHit)}.` : '';

              return (
                <View key={src.id} style={st.list} testID={`${testID}-item-${idx}`}>
                  <TactilePressable
                    testID={`${testID}-row-${idx}`}
                    translateY={BTN_PRESS.smallTranslateY}
                    onPress={() => { sfx('click'); onInteract?.(); setSelectedId(cur => (cur === src.id ? null : src.id)); }}
                    style={[st.row, isSelected && st.rowSelected, isSlotPower && st.rowSlotPower]}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isSelected }}
                    accessibilityLabel={`${rowDisplayName}: ${Math.round(src.totalDamage)} damage, ${pct}% of total`}
                  >
                    <View style={[st.iconBadge, { borderColor: isSlotPower ? PAPER.goldDark : src.color }]}>
                      {src.weaponId ? (
                        <WeaponArtIcon weaponId={src.weaponId} fallbackIcon={src.icon} size={24} />
                      ) : weaponObj ? (
                        <WeaponArtIcon weaponId={weaponObj.id} fallbackIcon={weaponObj.icon} size={24} />
                      ) : isSlotPower ? (
                        <Icon name="lorc/anvil-impact" size={16} color={PAPER.goldEdge} />
                      ) : (
                        <Icon name={src.icon} size={16} color={src.color} />
                      )}
                    </View>
                    <View style={st.rowCenter}>
                      <View style={st.rowLabelLine}>
                        <View style={[st.dot, { backgroundColor: isSlotPower ? '#D97706' : src.color }]} />
                        <Text style={st.rowName} numberOfLines={1}>{rowDisplayName}</Text>
                        {isMvp ? (
                          <Animated.View style={[st.mvpBadge, mvpStyle]}>
                            <Icon name="lorc/crown" size={10} color={INK} />
                            <Text style={st.mvpText}>Top Hit</Text>
                          </Animated.View>
                        ) : src.kind === 'weapon' ? null : (
                          <View style={[st.kindPill, src.kind === 'evolution' && st.evoKindPill, isSlotPower && st.slotPowerKindPill]}>
                            {src.kind === 'evolution' && <Icon name="lorc/crystal-shine" size={9} color="#6D28D9" />}
                            {isSlotPower && <Icon name="lorc/anvil-impact" size={9} color="#92400E" noShadow />}
                            <Text style={[st.kindText, src.kind === 'evolution' && st.evoKindText, isSlotPower && st.slotPowerKindText]}>{kindLabel}</Text>
                          </View>
                        )}
                      </View>
                      <DamageSourceBar ratio={src.totalDamage / topSourceDmg} color={src.color} barProgress={sweep} reduced={reduced} />
                    </View>
                    <View style={st.rowMetrics}>
                      <Text style={st.rowDmg}>{Math.round(src.totalDamage).toLocaleString()}</Text>
                      <Text style={st.rowSub}>{pct}% · {src.hits}×</Text>
                    </View>
                    {!reelMode && <ExpandCaret open={isSelected} size="sm" />}
                  </TactilePressable>

                  <AnimatedDisclosure visible={Boolean(isSelected && selectedSource)} travelY={6}>
                    {selectedSource && (
                      <View style={st.inspector} testID={`${testID}-inspector`}>
                        {selectedWeapon ? (
                          <WeaponExplainer
                            key={selectedWeapon.id}
                            weapon={selectedWeapon}
                            build={selectedBuild}
                            evolutionMode="preview"
                            equippedEvolutionId={equippedEvolutions?.[selectedWeapon.id] ?? null}
                            unlockedEvolutionIds={unlockedEvolutionIds}
                            allEvolutionsUnlocked={allEvolutionsUnlocked}
                            evolutionUnlockContext={evolutionUnlockContext}
                            beltSynergyIds={weaponBuilds ? beltSynergyAttrSet(Object.keys(weaponBuilds), selectedWeapon.id) : undefined}
                            badge={selectedSource === story.sources[0] ? 'Top Hit' : `${selectedSharePct}% Damage`}
                            result={{ text: hitText, share: selectedSource.share }}
                          />
                        ) : (
                          <DamageSourceExplainer
                            key={selectedSource.id}
                            sourceId={selectedSource.id}
                            name={customCopy?.title ?? formatSourceName(selectedSource.name)}
                            kind={selectedSource.kind}
                            icon={selectedSource.icon}
                            accentColor={selectedSource.color}
                            subtitle={customCopy?.subtitle}
                            description={customCopy?.description}
                            body={customCopy?.body}
                            scopeLabel={story.xAxisMode === 'floors' ? 'THIS CLIMB' : 'THIS BATTLE'}
                            badge={selectedSource === story.sources[0] ? 'Top Hit' : `${Math.max(1, Math.round(selectedSource.share * 100))}% Damage`}
                            result={{ text: hitText, share: selectedSource.share }}
                          />
                        )}
                      </View>
                    )}
                  </AnimatedDisclosure>
                </View>
              );
            })}

            {hiddenCount > 0 && (
              <TactilePressable testID={`${testID}-show-all`} onPress={() => { sfx('click'); onInteract?.(); setShowAll(true); }} style={st.moreBtn} translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button">
                <Text style={st.moreBtnText}>Show all {story.sources.length} damage sources (+{hiddenCount})</Text>
              </TactilePressable>
            )}
          </View>
        </>
      </AnimatedDisclosure>
    </CreamPanel>
  );
};

const CHART_PAPER = '#FFFDF7';

const st = StyleSheet.create({
  panelOuter: { alignSelf: 'stretch' },
  panel: { padding: 10, gap: 7 },
  panelReel: { padding: 8, gap: 6 },
  expandedBody: { gap: 7 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, minWidth: 0, minHeight: 44 },
  chevronWrap: { width: 14 },
  totalPillWrap: { backgroundColor: PAPER.creamDeep, borderRadius: 999, borderWidth: 1, borderColor: '#D4C3A8', paddingHorizontal: 8, paddingVertical: 2, flexShrink: 0 },
  totalPill: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  expandedControls: { flexDirection: 'row', justifyContent: 'flex-end' },
  titleGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
  titleText: { fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', color: INK, flexShrink: 1 },
  headline: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '700', color: PAPER.inkMuted, lineHeight: 18 },
  chartBox: { position: 'relative', backgroundColor: CHART_PAPER, borderRadius: 12, borderWidth: 1.5, borderColor: '#DCCBB2', overflow: 'hidden' },
  chartTopBar: { position: 'absolute', top: 4, left: 8, right: 8, zIndex: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  chartAxisHint: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#6B5744' },
  calloutPill: { alignSelf: 'flex-start', backgroundColor: 'rgba(30, 44, 58, 0.92)', borderWidth: 1, borderColor: PAPER.gold, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1.5, maxWidth: '100%' },
  calloutText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.goldLight },
  liveTotal: { fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'], flexShrink: 0 },
  revealClip: { position: 'absolute', overflow: 'hidden', zIndex: 2 },
  curtain: { ...StyleSheet.absoluteFillObject, backgroundColor: CHART_PAPER },
  playheadWrap: { position: 'absolute', left: -14, top: 0, bottom: 0, width: 16, flexDirection: 'row' },
  playheadGlow: { width: 14, height: '100%', backgroundColor: 'rgba(249, 223, 123, 0.24)' },
  playheadLine: { width: 2, height: '100%', backgroundColor: PAPER.gold },
  burstAnchor: { position: 'absolute', width: 0, height: 0, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  burstRing: { position: 'absolute', width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
  burstDot: { position: 'absolute', width: 4, height: 4, borderRadius: 2 },
  list: { gap: 6 },
  slotPowerStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FCF3D6', borderRadius: 9, borderWidth: 1.25, borderStyle: 'dashed', borderColor: PAPER.goldDark, paddingHorizontal: 9, paddingVertical: 6.5 },
  slotPowerIcon: { width: 26, height: 26, borderRadius: 7, borderWidth: 1.5, borderColor: PAPER.goldEdge, backgroundColor: PAPER.cream, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  slotPowerTitle: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink },
  slotPowerSub: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.inkMuted, lineHeight: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: PAPER.stickerWhite, borderRadius: 9, borderWidth: 1.25, borderColor: '#DCCBB2', paddingHorizontal: 8, paddingVertical: 6.5, minWidth: 0, ...PAPER_SHADOW.sm },
  rowSlotPower: { borderColor: PAPER.goldDark, backgroundColor: '#FCF3D6' },
  rowSelected: { borderColor: PAPER.kraftRim, backgroundColor: TONE.selected },
  iconBadge: { width: 30, height: 30, borderRadius: 8, borderWidth: 1.5, backgroundColor: PAPER.creamDeep, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  rowCenter: { flex: 1, minWidth: 0, gap: 4 },
  rowLabelLine: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  dot: { width: 7, height: 7, borderRadius: 3.5, flexShrink: 0 },
  rowName: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: INK, flex: 1, flexShrink: 1 },
  mvpBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: PAPER.gold, borderWidth: 1.25, borderColor: PAPER.goldEdge, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, flexShrink: 0 },
  mvpText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: INK, letterSpacing: 0.5 },
  kindPill: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: PAPER.creamDeep, borderWidth: 1, borderColor: '#DAC8AC', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, flexShrink: 0 },
  evoKindPill: { backgroundColor: PAPER.lavenderBanner, borderColor: '#C2AEE0' },
  slotPowerKindPill: { backgroundColor: '#FCF3D6', borderWidth: 1, borderColor: PAPER.goldDark },
  kindText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.inkMuted, letterSpacing: 0.5 },
  evoKindText: { color: '#6D28D9' },
  slotPowerKindText: { color: '#92400E' },
  barTrack: { position: 'relative', height: 7.5, backgroundColor: PAPER.creamMuted, borderRadius: 999, borderWidth: 0.75, borderColor: '#D6C5AA', overflow: 'hidden' },
  barFillGpu: { ...FILL_LEFT, borderRadius: 999 },
  rowMetrics: { alignItems: 'flex-end', minWidth: 46, flexShrink: 0 },
  rowDmg: { fontFamily: MONO_FONT, fontSize: 13.5, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  rowSub: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: PAPER.inkSoft, fontVariant: ['tabular-nums'] },
  moreBtn: { alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 8, backgroundColor: PAPER.creamDeep, borderWidth: 1.25, borderStyle: 'dashed', borderColor: PAPER.kraftDark },
  moreBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: INK },
  inspector: { paddingLeft: 4 },
});

export default BattleDamageStory;
