/**
 * Fight replay: the "what just happened" timeline & move-by-move receipt.
 *
 * - Plain-English summary + per-weapon Evolution triggers + clickable series totals.
 * - Move-column damage chart directly above the Move Inspector so players
 *   immediately see every move's damage, move label, and timestamp.
 * - Tapping any card, outcome chip, math row, or triggered effect opens an
 *   inline plain-English explanation.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Pressable, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Rect, Path, Line, Circle, Text as SvgText } from 'react-native-svg';
import { copyToClipboard } from '@/utils/clipboard';
import { commitStagedEvent, getAnalyticsInspectorState } from '@/analytics/posthog';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Card from '@/components/Card';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import {
  PaperRibbon,
  PaperSurface,
  PaperTextureLayer,
  ScallopedHeader,
  StitchedButton,
} from '@/components/papercraft';
import { SCREEN_INSTANT, useModalMotion } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { stripEvoTokensForA11y } from '../data/evoScaling';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SPRING, STAYS } from '@/utils/motion';
import { sfx } from '@/audio';
import type { Card as CardType } from '@/types';
import type { AdventureSave, FightLogCard, FightLogEntry, PassiveId, RunState } from '../types';
import { INK, TONE } from './ui';
import { getArmoryWeapon } from '../data/armory';
import { getWeaponEvolution } from '../data/evolutions';
import { LEVELS, PRACTICE_LEVELS } from '../data/levels';
import { getPassive, PASSIVES } from '../data/passives';
import { weaponGuide } from '../data/weaponGuide';
import { buildReplayTimeline, synthesizeHighlightSnapshot, type FightRecording } from '../engine/replay';
import { getSkillNode } from '../engine/sources';
import { buildFightDebugJson, buildReplayWeapons, fightReplayOf, type FightReplayData } from '../history';
import HighlightStageModal from './HighlightStageModal';
import {
  describeLines,
  entrySummary,
  entryTitle,
  explainLogCard,
  fightSummary,
  fmtClock,
  gearStats,
  gearStatText,
} from './fightReplayText';
import { FOLLOW_UP_DAMAGE_LINE_TYPES, ignitionFromLogEntry } from '../fx/MultiplierIgnition';
import DamageSourceExplainer from './DamageSourceExplainer';
import MatchBreakdownReceipt, { MatchSourceDropdown, type MatchBreakdownContext } from './MatchBreakdownReceipt';
import WeaponExplainer, { type EvolutionUnlockContext } from './WeaponExplainer';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import { beltSynergyAttrSet } from '../ui/synergyMeta';

/** Categorical slots 1–3 of the validated chart palette, plus the reserved "critical" status color. */
export const REPLAY_SERIES = {
  set: { color: '#2a78d6', label: 'Match hit' },
  triggered: { color: '#eb6834', label: 'Triggered' },
  clock: { color: '#1baf7a', label: 'Burns & clock' },
} as const;
const SERIES = REPLAY_SERIES;
export type ReplaySeries = keyof typeof REPLAY_SERIES;
type Series = ReplaySeries;
const CRITICAL = PAPER.crimson;
const GRID = '#DFD1BA';
const MUTED = PAPER.inkMuted;

const PLOT_TOP = 18;
const PLOT_H = 132;
const AXIS_H = 30;
const GAP_H = 12;
const HP_H = 50;
const HEARTS_H = 36;
const TRACK_PAD_Y = 5;
const Y_AXIS_W = 46;
const PANEL_INSET = 27;
const PAD_X = 6;
const MIN_SLOT_W = 48;

const SERIES_HELP: Record<Series, string> = {
  set: 'Damage dealt directly when you matched 3 cards—card damage, Synergy hooks, and flat bonuses × Match multipliers.',
  triggered: 'Bonus blasts, lasers, ricochets, and bursts triggered immediately after a Match.',
  clock: 'Ongoing burn ticks, timed hazards, or clock events between moves.',
};

export const niceMax = (v: number) => {
  if (v <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
};

/** A bar with 4px-rounded data end, square on the baseline. */
export const barPath = (x: number, y: number, w: number, h: number, rounded: boolean) => {
  if (h <= 0) return '';
  const r = rounded ? Math.min(4, h, w / 2) : 0;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

/** How an entry's damage splits across the three series (guards legacy logs missing `setDamage`). */
const split = (e: FightLogEntry): Record<Series, number> => {
  const totalDamage = Number.isFinite(e.damage) ? e.damage : 0;
  if (e.kind === 'set') {
    const setDamage = Number.isFinite(e.setDamage) ? e.setDamage : 0;
    return { set: setDamage, triggered: Math.max(0, totalDamage - setDamage), clock: 0 };
  }
  return { set: 0, triggered: 0, clock: totalDamage };
};

/** Total Set / Triggered / Burns & clock damage across a whole log. */
export const splitLogDamage = (log: readonly FightLogEntry[]): Record<ReplaySeries, number> => {
  const t: Record<ReplaySeries, number> = { set: 0, triggered: 0, clock: 0 };
  for (const e of log) {
    const s = split(e);
    t.set += s.set;
    t.triggered += s.triggered;
    t.clock += s.clock;
  }
  return t;
};

/** Proportional stacked bar showing how damage split across Set hits, Triggered, and Burns & clock. */
export const DamageSplitBar: React.FC<{
  totals: Record<ReplaySeries, number>;
  totalDamage?: number;
  height?: number;
  showLegend?: boolean;
  testID?: string;
}> = ({ totals, totalDamage, height = 10, showLegend = false, testID }) => {
  const sum = totals.set + totals.triggered + totals.clock;
  const denom = totalDamage && totalDamage > 0 ? totalDamage : sum;
  if (sum <= 0 || denom <= 0) return null;
  const keys: ReplaySeries[] = ['set', 'triggered', 'clock'];
  return (
    <View style={{ gap: 4 }} testID={testID}>
      <View style={[st.splitTrack, { height }]}>
        {keys.map(k => {
          const v = totals[k];
          if (v <= 0) return null;
          return <View key={k} style={{ width: `${(v / sum) * 100}%`, height: '100%', backgroundColor: SERIES[k].color }} />;
        })}
      </View>
      {showLegend && (
        <View style={st.splitLegend}>
          {keys.map(k => {
            const v = totals[k];
            if (v <= 0) return null;
            const pct = Math.round((v / denom) * 100);
            return (
              <View key={k} style={st.splitItem}>
                <View style={[st.splitDot, { backgroundColor: SERIES[k].color }]} />
                <Text style={st.splitText}>{SERIES[k].label} {pct}%</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

const shortMoveLabel = (e: FightLogEntry, setNo: number): string => {
  switch (e.kind) {
    case 'wave': return e.wave === 0 ? 'Start' : `Wave ${e.wave + 1}`;
    case 'set': return `Match ${setNo}`;
    case 'mistake': return 'Miss';
    case 'pick': return 'Pick';
    case 'buy': return 'Shop';
    case 'hint': return 'Hint';
    case 'burn': return 'Burn';
    case 'time': return 'Clock';
  }
};

const MARK: Partial<Record<FightLogEntry['kind'], { glyph?: string; vector?: 'burn' | 'time'; color: string }>> = {
  mistake: { glyph: '✕', color: CRITICAL },
  pick: { glyph: '★', color: INK },
  buy: { glyph: '¢', color: INK },
  hint: { glyph: '?', color: MUTED },
  burn: { vector: 'burn', color: CRITICAL },
  time: { vector: 'time', color: MUTED },
};

const toCard = (c: FightLogCard, i: number): CardType => ({
  id: `replay-${i}`, shape: c.shape, color: c.color, number: c.number, shading: c.shading, background: c.background, selected: false,
});

interface Props {
  run?: RunState;
  replay?: FightReplayData;
  /** Stable fight ID matching PostHog `fight_ended.fight_id` for 1-tap Copy Game ID. */
  fightId?: string | null;
  /** Optional SocialHub 7-char replay code fallback when opened from a shared replay. */
  replayId?: string | null;
  /** Optional deterministic action tape & save for exact board reconstruction in Highlight Replay */
  recording?: FightRecording;
  save?: AdventureSave;
  /** Optional explicit list of unlocked evolution IDs (e.g. Summit run unlocks) */
  unlockedEvolutionIds?: readonly string[];
  /** Treat all evolutions as unlocked (Starfall Summit legacy replays) */
  allEvolutionsUnlocked?: boolean;
  /** How locked evolutions explain their unlock source: Adventure Bounties/Achievements vs Starfall Summit Elites */
  evolutionUnlockContext?: EvolutionUnlockContext;
  visible: boolean;
  onClose: () => void;
}

/** What a log source is, in the words the rest of the game uses for it. */
const explainRef = (
  ref: string,
  weapons: ReturnType<typeof buildReplayWeapons>,
  weaponBuilds: FightReplayData['weaponBuilds']
): { name: string; text: string; kind: string; icon?: IconName } => {
  const colon = ref.indexOf(':');
  if (colon < 0) return { name: '', text: '', kind: '' };
  const type = ref.slice(0, colon);
  const id = ref.slice(colon + 1);
  if (type === 'weapon') {
    const w = weapons.find(x => x.id === id) ?? getArmoryWeapon(id, weaponBuilds);
    return { name: w?.name ?? id, text: w?.description ?? '', kind: 'weapon', icon: w?.icon };
  }
  if (type === 'evo') {
    const evo = getWeaponEvolution(id);
    if (evo) {
      const parent = weapons.find(x => x.id === evo.weaponId) ?? getArmoryWeapon(evo.weaponId, weaponBuilds);
      const lc = resolveEvolutionLifecycle(evo);
      const lifecycleLabel =
        lc === 'permanent'
          ? 'Permanent all fight'
          : lc === 'one_shot'
            ? 'One-Shot'
            : `${Math.round(evo.durationMs / 1000)}s active`;
      return {
        name: parent ? `${parent.name} → ${evo.name}` : evo.name,
        text: `${stripEvoTokensForA11y(evo.tagline)} (${lifecycleLabel} · Trigger: ${evo.conditionText})`,
        kind: 'evolution',
        icon: evo.icon,
      };
    }
    return { name: id, text: 'Weapon Evolution active during this fight.', kind: 'evolution', icon: 'lorc/crystal-shine' };
  }
  if (type === 'node') {
    const n = getSkillNode(id);
    return { name: n?.name ?? id, text: n?.text ?? '', kind: 'fighter skill', icon: n?.icon };
  }
  if (type === 'passive') {
    const p = PASSIVES[id as PassiveId];
    return { name: p?.name ?? id, text: p?.text ?? '', kind: 'passive', icon: p?.icon };
  }
  return { name: '', text: '', kind: '' };
};

type ChipKind = 'damage' | 'set' | 'triggered' | 'coins' | 'hearts' | 'foeHp';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Subtle GPU enter transition (EASE.ui, MS.feedback) on inspector move swaps & expandable breakdown rows. */
const ReplayReveal: React.FC<{
  children: React.ReactNode;
  revealKey?: string | number | null;
  translateY?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ children, revealKey, translateY = 6, style, testID }) => {
  const reduced = useReducedMotion();
  const o = useSharedValue(SCREEN_INSTANT ? 1 : 0);
  const y = useSharedValue(SCREEN_INSTANT || reduced ? 0 : translateY);

  useEffect(() => {
    if (SCREEN_INSTANT) {
      o.value = 1;
      y.value = 0;
      return;
    }
    cancelAnimation(o);
    cancelAnimation(y);
    o.value = 0;
    o.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
    if (reduced) {
      y.value = 0;
    } else {
      y.value = translateY;
      y.value = withTiming(0, { duration: MS.feedback, easing: EASE.ui });
    }
    return () => {
      cancelAnimation(o);
      cancelAnimation(y);
    };
  }, [revealKey, reduced, translateY, o, y]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: y.value }],
  }));

  return (
    <Animated.View testID={testID} style={[style, animStyle]}>
      {children}
    </Animated.View>
  );
};

/** Emil-Kowalski tactile copy button: scroll/copy icon morphs into check icon + teal pill pop via SPRING.snappy. */
const CopyActionButton: React.FC<{
  testID: string;
  copied: boolean;
  label: string;
  copiedLabel: string;
  accessibilityIdleLabel?: string;
  icon: IconName;
  primary?: boolean;
  iconTestIdPrefix?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}> = ({
  testID,
  copied,
  label,
  copiedLabel,
  accessibilityIdleLabel,
  icon,
  primary = false,
  iconTestIdPrefix,
  onPress,
  style,
}) => {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);
  const morph = useSharedValue(copied ? 1 : 0);
  const pillPop = useSharedValue(1);
  const prevCopiedRef = useRef(copied);

  useEffect(() => () => {
    cancelAnimation(pressed);
    cancelAnimation(morph);
    cancelAnimation(pillPop);
  }, [pressed, morph, pillPop]);

  useEffect(() => {
    const wasCopied = prevCopiedRef.current;
    prevCopiedRef.current = copied;
    cancelAnimation(morph);
    cancelAnimation(pillPop);

    if (reduced) {
      morph.value = withTiming(copied ? 1 : 0, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      pillPop.value = 1;
      return;
    }

    morph.value = withSpring(copied ? 1 : 0, SPRING.snappy);
    if (!wasCopied && copied) {
      pillPop.value = withSequence(
        withTiming(1.04, { duration: 60, easing: EASE.ui }),
        withSpring(1, SPRING.snappy)
      );
    } else {
      pillPop.value = 1;
    }
  }, [copied, reduced, morph, pillPop]);

  const handlePressIn = useCallback(() => {
    pressed.value = withTiming(1, {
      duration: BTN_PRESS.pressInMs,
      easing: EASE.ui,
      ...(reduced ? STAYS : {}),
    });
  }, [pressed, reduced]);

  const handlePressOut = useCallback(() => {
    if (reduced) {
      pressed.value = withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS });
    } else {
      pressed.value = withSpring(0, SPRING.snappy);
    }
  }, [pressed, reduced]);

  const buttonStyle = useAnimatedStyle(() => {
    if (reduced) {
      return {
        opacity: 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity),
        transform: [{ translateY: 0 }, { scale: 1 }],
      };
    }
    const scale = (1 - pressed.value * (1 - BTN_PRESS.scale)) * pillPop.value;
    const translateY = pressed.value * BTN_PRESS.smallTranslateY;
    return {
      transform: [{ translateY }, { scale }],
    };
  });

  const copyIconStyle = useAnimatedStyle(() => ({
    opacity: 1 - morph.value,
    transform: [{ scale: reduced ? 1 : 1 - 0.45 * morph.value }],
  }));

  const checkIconStyle = useAnimatedStyle(() => ({
    opacity: morph.value,
    transform: [{ scale: reduced ? 1 : 0.55 + 0.45 * morph.value }],
  }));

  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={copied ? copiedLabel : (accessibilityIdleLabel ?? label)}
      accessibilityState={{ selected: copied }}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[st.copyBtn, primary && st.copyBtnPrimary, copied && st.copyBtnCopied, style, buttonStyle]}
    >
      <View
        pointerEvents="none"
        style={[
          st.copyBtnStitch,
          copied && { borderColor: 'rgba(36, 105, 96, 0.35)' },
        ]}
      />
      <View style={st.copyIconSlot} pointerEvents="none">
        <Animated.View
          testID={iconTestIdPrefix ? `${iconTestIdPrefix}-copy-icon` : undefined}
          style={[st.copyIconLayer, copyIconStyle]}
        >
          <Icon name={icon} size={14} color={INK} />
        </Animated.View>
        <Animated.View
          testID={iconTestIdPrefix ? `${iconTestIdPrefix}-check-icon` : undefined}
          style={[st.copyIconLayer, checkIconStyle]}
        >
          <Icon name="lorc/checked-shield" size={14} color={PAPER.teal} noShadow />
        </Animated.View>
      </View>
      <Text style={[st.copyBtnText, copied && st.copyBtnTextCopied]} numberOfLines={1}>
        {copied ? copiedLabel : label}
      </Text>
    </AnimatedPressable>
  );
};

const CopyJsonButton: React.FC<{
  copied: boolean;
  compact?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}> = ({ copied, compact = false, onPress, style }) => (
  <CopyActionButton
    testID="replay-copy-json"
    copied={copied}
    label={compact ? 'JSON' : 'Copy log as JSON'}
    copiedLabel="Copied!"
    accessibilityIdleLabel="Copy log as JSON"
    icon="lorc/scroll-unfurled"
    iconTestIdPrefix="replay"
    onPress={onPress}
    style={style}
  />
);

const FightReplay: React.FC<Props> = ({ run, replay, fightId, replayId, recording, save, unlockedEvolutionIds, allEvolutionsUnlocked = false, evolutionUnlockContext, visible, onClose }) => {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const freshData = useMemo(() => replay ?? (run ? fightReplayOf(run) : null), [replay, run]);
  const [cachedData, setCachedData] = useState<FightReplayData | null>(freshData);
  useEffect(() => {
    if (freshData) setCachedData(freshData);
  }, [freshData]);
  const data = freshData ?? cachedData;
  const modal = useModalMotion(visible && Boolean(data), { travelY: 36, sheet: true });
  const log = useMemo(() => data?.log ?? [], [data]);
  const heldWeapons = useMemo(
    () => (run ? run.weapons : data ? buildReplayWeapons(data.weapons, data.weaponBuilds, data.growth) : []),
    [run, data]
  );
  const scrollRef = useRef<ScrollView>(null);
  const inspectorY = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyIdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const [copied, setCopied] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const resolvedFightId = (fightId ?? data?.fightId ?? '').trim() || null;
  const resolvedGameId = resolvedFightId ?? ((replayId ?? '').trim() || null);

  useEffect(() => () => {
    mountedRef.current = false;
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (copyIdTimerRef.current) {
      clearTimeout(copyIdTimerRef.current);
      copyIdTimerRef.current = null;
    }
  }, []);

  const biggest = useMemo(() => log.reduce((best, e, i) => (e.damage > (log[best]?.damage ?? -1) ? i : best), log.length - 1), [log]);
  const [selected, setSelected] = useState(biggest);
  const [openLine, setOpenLine] = useState<number | null>(null);
  const [openCard, setOpenCard] = useState<number | null>(null);
  const [openChip, setOpenChip] = useState<ChipKind | null>(null);
  const [openSeries, setOpenSeries] = useState<Series | null>(null);
  const [highlightIndex, setHighlightIndex] = useState<number | null>(null);

  const highlightOpen = highlightIndex !== null;
  const replaySnapshotsByMove = useMemo(() => {
    if (!highlightOpen || !data || !recording || !save) return null;
    const level = run?.level ?? [...LEVELS, ...PRACTICE_LEVELS].find(l => l.id === data.levelId);
    if (!level) return null;
    try {
      return buildReplayTimeline(level, save, recording).snapshotsByMoveIndex;
    } catch {
      return null;
    }
  }, [highlightOpen, data, recording, save, run?.level]);

  const highlightSnapshot = useMemo(() => {
    if (highlightIndex === null || !data) return null;
    const exact = replaySnapshotsByMove?.get(highlightIndex);
    if (exact) return exact;
    return synthesizeHighlightSnapshot(data, highlightIndex, heldWeapons, run?.foeIcon);
  }, [highlightIndex, data, replaySnapshotsByMove, heldWeapons, run?.foeIcon]);

  useEffect(() => {
    if (!visible) {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      if (copyIdTimerRef.current) {
        clearTimeout(copyIdTimerRef.current);
        copyIdTimerRef.current = null;
      }
      setCopied(false);
      setCopiedId(false);
      setHighlightIndex(null);
    }
  }, [visible]);

  useEffect(() => {
    setSelected(biggest);
    setOpenLine(null);
    setOpenCard(null);
    setOpenChip(null);
    setOpenSeries(null);
    setCopied(false);
    setCopiedId(false);
  }, [data, biggest]);

  const sel = Math.min(Math.max(0, selected), Math.max(0, log.length - 1));
  const entry = log[sel];

  const setNos = useMemo(() => {
    let n = 0;
    return log.map(e => (e.kind === 'set' ? ++n : n));
  }, [log]);

  const heldIds = useMemo(() => [...new Set(heldWeapons.map(w => w.id))], [heldWeapons]);
  const totals = useMemo(() => splitLogDamage(log), [log]);

  // Who did the damage, over the whole fight
  const sources = useMemo(() => {
    const by = new Map<string, { name: string; series: Series; damage: number }>();
    const add = (name: string, series: Series, damage: number) => {
      if (damage <= 0) return;
      const key = `${series}|${name}`;
      const cur = by.get(key) ?? { name, series, damage: 0 };
      cur.damage += damage;
      by.set(key, cur);
    };
    add('Match hits', 'set', totals.set);
    for (const e of log) {
      for (const l of describeLines(e.lines, heldIds)) {
        if (l.damage) add(l.source ?? l.label, e.kind === 'set' ? 'triggered' : 'clock', l.damage);
      }
    }
    return [...by.values()].sort((a, b) => b.damage - a.damage).slice(0, 8);
  }, [log, heldIds, totals.set]);

  // ─── Move-column Chart geometry ───────────────────────────────────────────
  const contentW = Math.min(width, 760) - 32;
  const availPlotW = Math.max(160, contentW - PANEL_INSET - Y_AXIS_W);
  const slotW = log.length > 0 ? Math.max(MIN_SLOT_W, availPlotW / log.length) : MIN_SLOT_W;
  const barW = Math.min(34, Math.max(16, slotW * 0.56));
  const plotW = Math.max(availPlotW, 2 * PAD_X + log.length * slotW);
  const xs = useMemo(() => log.map((_e, i) => PAD_X + (i + 0.5) * slotW), [log, slotW]);

  const isPractice = !!data?.sandbox;
  const hasHp = !isPractice && log.some(e => e.foeMaxHp > 0);
  // Hide flat hearts track when hearts never changed during the fight (keeps chart clean on no-damage runs & Dummy)
  const hasHearts = data !== null && data.maxHearts !== null && data.maxHearts > 0 && log.some(e => e.heartsDelta !== 0);

  const baselineY = PLOT_TOP + PLOT_H;
  const hpTop = baselineY + AXIS_H + GAP_H;
  const heartsTop = hpTop + (hasHp ? HP_H + GAP_H : 0);
  const totalH = (hasHearts ? heartsTop + HEARTS_H : hasHp ? hpTop + HP_H : baselineY + AXIS_H) + 6;

  const yMax = niceMax(Math.max(1, ...log.map(e => e.damage)));
  const yOf = (v: number) => baselineY - (v / yMax) * PLOT_H;
  const hpInnerH = HP_H - TRACK_PAD_Y * 2;
  const hpY = (ratio: number) => hpTop + TRACK_PAD_Y + (1 - Math.max(0, Math.min(1, ratio))) * hpInnerH;
  const heartsMax = Math.max(1, ...log.map(e => e.hearts ?? 0), data?.maxHearts ?? 0);
  const heartsInnerH = HEARTS_H - TRACK_PAD_Y * 2;
  const heartsY = (h: number) => heartsTop + TRACK_PAD_Y + (1 - Math.max(0, h) / heartsMax) * heartsInnerH;

  const hpPath = useMemo(() => {
    if (!hasHp || log.length === 0) return '';
    let p = `M${xs[0]},${hpY(log[0].foeMaxHp > 0 ? log[0].foeHp / log[0].foeMaxHp : 1)}`;
    for (let i = 1; i < log.length; i++) {
      const ratio = log[i].foeMaxHp > 0 ? log[i].foeHp / log[i].foeMaxHp : 0;
      p += `H${xs[i]}V${hpY(ratio)}`;
    }
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, xs, hasHp, hpTop]);

  const heartsPath = useMemo(() => {
    if (!hasHearts || log.length === 0) return '';
    let p = `M${xs[0]},${heartsY(log[0]?.hearts ?? 0)}`;
    for (let i = 1; i < log.length; i++) {
      p += `H${xs[i]}V${heartsY(log[i]?.hearts ?? 0)}`;
    }
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, xs, hasHearts, heartsMax, heartsTop]);

  // Shading Surge and Evolution active columns
  const columnBand = useMemo(() => {
    let inSurge = false;
    let evoDepth = 0;
    return log.map(e => {
      for (const l of e.lines) {
        if (l.type === 'surge_start') inSurge = true;
        if (l.type === 'surge_end') inSurge = false;
        if (l.type === 'evolution_start') evoDepth++;
        if (l.type === 'evolution_end' && evoDepth > 0) evoDepth--;
      }
      return { surge: inSurge || (e.set?.surgeMultiplier ?? 1) > 1, evo: evoDepth > 0 };
    });
  }, [log]);

  const select = (i: number, scroll = false) => {
    sfx('click');
    setOpenLine(null);
    setOpenCard(null);
    setOpenChip(null);
    setSelected(i);
    if (scroll) scrollRef.current?.scrollTo({ y: Math.max(0, inspectorY.current - 8), animated: true });
  };

  // Your gear: every weapon held (once each), what it is and what it did, busiest first
  const stats = useMemo(() => gearStats(log, heldIds), [log, heldIds]);
  const gear = useMemo(
    () => heldIds
      .map(id => ({ id, weapon: heldWeapons.find(w => w.id === id)!, stat: stats[`weapon:${id}`] }))
      .sort((a, b) => (b.stat?.damage ?? 0) - (a.stat?.damage ?? 0) || (b.stat?.fired ?? 0) - (a.stat?.fired ?? 0)),
    [heldIds, heldWeapons, stats]
  );
  /** Evolutions and skill nodes */
  const others = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    const passiveIds = new Set<string>(data.passives ?? []);
    const refs: string[] = [];
    for (const ref of Object.keys(stats)) {
      if (ref.startsWith('weapon:')) continue;
      if (ref.startsWith('passive:') && passiveIds.has(ref.slice(8))) continue;
      seen.add(ref);
      refs.push(ref);
    }
    return refs
      .map(ref => ({ ref, stat: stats[ref], ...explainRef(ref, heldWeapons, data.weaponBuilds) }))
      .filter(o => o.name);
  }, [stats, data, heldWeapons]);
  const passivesList = useMemo(
    () => (data?.passives ?? []).map(id => getPassive(id)),
    [data?.passives]
  );

  const summary = useMemo(() => {
    if (!data) return '';
    const best = [...gear.map(g => ({ name: g.weapon.name, damage: g.stat?.damage ?? 0 })), ...others.map(o => ({ name: o.name, damage: o.stat?.damage ?? 0 }))]
      .sort((a, b) => b.damage - a.damage)[0];
    return fightSummary({ totalDamage: data.totalDamage, ms: data.elapsedMs, sets: data.matches, mistakes: data.mistakes, setDamage: totals.set, timeLeft: data.timeLeft, best });
  }, [gear, others, data, totals.set]);

  const copyGameId = async () => {
    if (!resolvedGameId) return;
    // Flush the single staged `fight_ended` event immediately if still staged so the ID resolves right away in PostHog
    if (resolvedFightId && getAnalyticsInspectorState().stagedFightId === resolvedFightId) {
      commitStagedEvent('copy_game_id', true);
    }
    if (await copyToClipboard(resolvedGameId)) {
      if (!mountedRef.current || !visibleRef.current) return;
      setCopiedId(true);
      if (copyIdTimerRef.current) clearTimeout(copyIdTimerRef.current);
      copyIdTimerRef.current = setTimeout(() => {
        copyIdTimerRef.current = null;
        if (mountedRef.current) setCopiedId(false);
      }, 1500);
    }
  };

  const copyJson = async () => {
    if (!data) return;
    const enrichedData = resolvedFightId && !data.fightId ? { ...data, fightId: resolvedFightId } : data;
    const payload = buildFightDebugJson(enrichedData, heldWeapons, save);
    if (await copyToClipboard(JSON.stringify(payload, null, 1))) {
      if (!mountedRef.current || !visibleRef.current) return;
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current) setCopied(false);
      }, 1500);
    }
  };

  /** Timeline markers for every per-weapon Evolution ignited or powered up across the fight. */
  const evolutionTimeline = useMemo(() => {
    const out: { moveIndex: number; label: string; badge?: string }[] = [];
    const seenCounts = new Map<string, number>();
    log.forEach((e, idx) => {
      for (const l of e.lines) {
        if (l.type !== 'evolution_start') continue;
        const evoId = l.sourceRef?.startsWith('evo:') ? l.sourceRef.slice(4) : undefined;
        const evoDef = evoId ? getWeaponEvolution(evoId) : undefined;
        const parentW = evoDef ? (heldWeapons.find(w => w.id === evoDef.weaponId) ?? getArmoryWeapon(evoDef.weaponId)) : undefined;
        const evoName = evoDef?.name ?? l.text ?? 'Evolution';
        const label = parentW ? `${parentW.name} → ${evoName}` : evoName;
        const key = evoId ?? evoName;
        const triggerNum = (seenCounts.get(key) ?? 0) + 1;
        seenCounts.set(key, triggerNum);
        const lifecycle = evoDef ? resolveEvolutionLifecycle(evoDef) : 'permanent';
        const badge =
          lifecycle === 'permanent'
            ? triggerNum > 1
              ? `Tier ${triggerNum}`
              : 'Permanent'
            : lifecycle === 'one_shot'
              ? 'One-Shot'
              : evoDef
                ? `${Math.round(evoDef.durationMs / 1000)}s`
                : undefined;
        out.push({
          moveIndex: idx,
          label,
          badge,
        });
      }
    });
    return out;
  }, [log, heldWeapons]);

  const highlightableIndices = useMemo(
    () =>
      log
        .map((e, idx) => (e.kind === 'set' || e.damage > 0 ? idx : -1))
        .filter(idx => idx >= 0),
    [log]
  );
  const highlightPos = highlightIndex !== null ? highlightableIndices.indexOf(highlightIndex) : -1;

  if (!modal.rendered || !data || !entry) return null;
  const moveIgnition = entry.kind === 'set' ? ignitionFromLogEntry(entry, heldIds, data.foeName) : null;
  const otherRawLines = moveIgnition
    ? entry.lines.filter(l => !(FOLLOW_UP_DAMAGE_LINE_TYPES.has(l.type) && (l.amount ?? 0) > 0))
    : entry.lines;
  const lines = describeLines(
    otherRawLines,
    heldIds,
    entry.kind === 'set' ? { excludeSetMathRules: true } : undefined
  );
  const s = split(entry);
  const moveEvoStarts = evolutionTimeline.filter(item => item.moveIndex === sel);
  const effectiveEvolutionUnlockContext: EvolutionUnlockContext =
    evolutionUnlockContext ?? (data.levelId.startsWith('spire-') ? 'summit' : 'adventure');
  const effectiveUnlockedEvolutionIds = allEvolutionsUnlocked
    ? undefined
    : (unlockedEvolutionIds ?? save?.unlockedWeaponEvolutions ?? run?.unlockedWeaponEvolutions);
  const matchContext: MatchBreakdownContext = {
    heldWeapons,
    weaponBuilds: data.weaponBuilds,
    growth: data.growth,
    equippedEvolutions: data.equippedEvolutions,
    unlockedEvolutionIds: effectiveUnlockedEvolutionIds,
    allEvolutionsUnlocked,
    evolutionUnlockContext: effectiveEvolutionUnlockContext,
    evolutionLabTier: save?.upgrades?.evolution_lab ?? 0,
    saveContext: save ?? undefined,
    mode: 'preview',
    scopeKey: sel,
  };

  const chipHelp = (chip: ChipKind): React.ReactNode => {
    switch (chip) {
      case 'damage':
        return <Text style={st.explainText}>Total damage dealt to {data.foeName} during this move (Match hit + any triggered blasts/effects).</Text>;
      case 'set':
        return <Text style={st.explainText}>Damage from this match itself before extra triggered blasts—itemized step by step below in HOW THE MATCH HIT.</Text>;
      case 'triggered':
        return <Text style={st.explainText}>Extra damage from weapons, skills, or evolutions that fired right after this match.</Text>;
      case 'coins':
        return <Text style={st.explainText}>Coins banked on this move from matching cards, Gold cards (+¢), or weapon effects.</Text>;
      case 'hearts':
        return <Text style={st.explainText}>{entry.heartsDelta > 0 ? `Healed ${entry.heartsDelta} heart${entry.heartsDelta === 1 ? '' : 's'} on this move.` : `Lost ${Math.abs(entry.heartsDelta)} heart${entry.heartsDelta === -1 ? '' : 's'} on this move.`}</Text>;
      case 'foeHp':
        return <Text style={st.explainText}>Remaining foe HP right after this move ({entry.foeHp} out of {entry.foeMaxHp}).</Text>;
    }
  };

  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent onRequestClose={onClose} testID="fight-replay">
      <View style={StyleSheet.absoluteFill} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdrop, modal.backdropStyle]} />
        <Animated.View
          style={[
            st.root,
            {
              paddingTop: insets.top + 8,
              paddingBottom: insets.bottom,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
            modal.panelStyle,
          ]}
        >
          <PaperTextureLayer tone="cream" opacity={0.5} />
          <Animated.View style={[{ flex: 1, zIndex: 2 }, modal.contentStyle]}>
        <View style={st.headerWrap}>
          <ScallopedHeader
            tone="gold"
            icon="lorc/magnifying-glass"
            eyebrow={`DETAILED GAME VIEW · ${data.sandbox ? 'PRACTICE' : data.levelId}`}
            title={`vs ${data.foeName}`}
            onClose={onClose}
            closeTestID="fight-replay-close"
          />
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={st.scroll}>
          <View style={[st.body, { width: contentW }]}>
            {/* 1. In plain words + clickable Power banner */}
            <PaperSurface
              tone="cream"
              stitched
              stitchInset={4}
              radius={RADIUS.module}
              elevation="sm"
              borderColor="#D4C3A8"
              contentStyle={st.panel}
              testID="replay-summary"
            >
              <Text style={st.panelTitle}>In short</Text>
              <Text style={st.summary}>{summary}</Text>
              <DamageSplitBar totals={totals} totalDamage={data.totalDamage} />

              <View style={st.tiles}>
                {(Object.keys(SERIES) as Series[]).map(k => {
                  const active = openSeries === k;
                  return (
                    <TouchableOpacity
                      key={k}
                      testID={`replay-total-${k}`}
                      activeOpacity={0.78}
                      accessibilityRole="button"
                      onPress={() => { sfx('click'); setOpenSeries(active ? null : k); }}
                      style={[st.tile, active && st.tileActive]}
                    >
                      <View style={st.tileHead}>
                        <View style={[st.swatch, { backgroundColor: SERIES[k].color }]} />
                        <Text style={st.tileLabel} numberOfLines={2}>{SERIES[k].label}</Text>
                      </View>
                      <Text style={st.tileValue}>{totals[k]}</Text>
                      <Text style={st.tileSub}>{data.totalDamage > 0 ? Math.round((totals[k] / data.totalDamage) * 100) : 0}% · tap ?</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {openSeries && (
                <ReplayReveal revealKey={openSeries} style={st.explainBox}>
                  <Text style={st.explainText}><Text style={st.bold}>{SERIES[openSeries].label}: </Text>{SERIES_HELP[openSeries]}</Text>
                </ReplayReveal>
              )}

              {log[biggest] && log[biggest].damage > 0 && (
                <StitchedButton
                  testID="replay-watch-biggest"
                  variant="gold"
                  size="sm"
                  fullWidth
                  icon="lorc/bright-explosion"
                  label={`Replay Highlights · Biggest Hit (${log[biggest].damage} dmg)`}
                  accessibilityLabel={`Watch biggest hit highlight (${log[biggest].damage} damage) in 0.5x slow motion`}
                  onPress={() => {
                    sfx('confirm');
                    setHighlightIndex(biggest);
                  }}
                />
              )}

              {evolutionTimeline.length > 0 && (
                <View style={st.evoTimelineWrap} testID="replay-evos-triggered">
                  <PaperRibbon label="EVOLUTIONS TRIGGERED" tone="lavender" size="xs" notches="right" stitched textStyle={st.evoTimelineHead} />
                  <View style={st.evoChipRow}>
                    {evolutionTimeline.map((item, idx) => (
                      <TouchableOpacity
                        key={`${item.moveIndex}-${idx}`}
                        testID={`replay-evo-chip-${idx}`}
                        onPress={() => select(item.moveIndex, true)}
                        activeOpacity={0.8}
                        style={st.evoChip}
                        accessibilityRole="button"
                      >
                        <Icon name="lorc/crystal-shine" size={12} color="#7C3AED" />
                        <Text style={st.evoChipText}>
                          {item.label}{item.badge ? ` (${item.badge})` : ''}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
            </PaperSurface>

            {/* 2. Damage per move timeline directly above Move Inspector */}
            <PaperSurface
              tone="cream"
              stitched
              stitchInset={4}
              radius={RADIUS.module}
              elevation="sm"
              borderColor="#D4C3A8"
              contentStyle={st.panel}
            >
              <View style={st.chartHead}>
                <Text style={st.panelTitle}>Damage per move</Text>
                <Text style={st.chartHint}>Tap any bar to inspect</Text>
              </View>
              <View style={st.chartLegend}>
                {(Object.keys(SERIES) as Series[]).map(k => (
                  <View key={k} style={st.splitItem}>
                    <View style={[st.splitDot, { backgroundColor: SERIES[k].color }]} />
                    <Text style={st.splitText}>{SERIES[k].label}</Text>
                  </View>
                ))}
                {hasHp && (
                  <View style={st.splitItem}>
                    <View style={[st.lineDot, { backgroundColor: INK }]} />
                    <Text style={st.splitText}>Foe HP</Text>
                  </View>
                )}
                {hasHearts && (
                  <View style={st.splitItem}>
                    <View style={[st.lineDot, { backgroundColor: CRITICAL }]} />
                    <Text style={st.splitText}>Hearts</Text>
                  </View>
                )}
              </View>

              <View style={{ flexDirection: 'row' }}>
                <Svg width={Y_AXIS_W} height={totalH} pointerEvents="none">
                  {[0, yMax / 2, yMax].map(v => (
                    <SvgText key={v} x={Y_AXIS_W - 5} y={yOf(v) + 4} fontSize={10} fill={MUTED} textAnchor="end">{Number.isInteger(v) ? v : v.toFixed(1)}</SvgText>
                  ))}
                  {hasHp && (
                    <>
                      <SvgText x={Y_AXIS_W - 5} y={hpTop + 12} fontSize={9} fontWeight="700" fill={MUTED} textAnchor="end">Foe HP</SvgText>
                      <SvgText x={Y_AXIS_W - 5} y={hpTop + HP_H - 3} fontSize={9} fill={MUTED} textAnchor="end">0</SvgText>
                    </>
                  )}
                  {hasHearts && (
                    <>
                      <SvgText x={Y_AXIS_W - 5} y={heartsTop + 12} fontSize={9} fontWeight="700" fill={CRITICAL} textAnchor="end">{`${heartsMax}♥`}</SvgText>
                      <SvgText x={Y_AXIS_W - 5} y={heartsTop + HEARTS_H - 3} fontSize={9} fill={MUTED} textAnchor="end">0</SvgText>
                    </>
                  )}
                </Svg>

                <ScrollView horizontal showsHorizontalScrollIndicator={plotW > availPlotW} style={{ flex: 1 }}>
                  <View style={{ position: 'relative', width: plotW, height: totalH }}>
                    <Svg width={plotW} height={totalH} testID="replay-chart" pointerEvents="none">
                    {/* Active Surge / Evolution column tints */}
                    {columnBand.map((b, i) => {
                      if (!b.surge && !b.evo) return null;
                      return (
                        <Rect
                          key={`band-${i}`}
                          x={xs[i] - slotW / 2 + 2}
                          y={PLOT_TOP}
                          width={Math.max(4, slotW - 4)}
                          height={PLOT_H}
                          fill={b.surge ? TONE.surgePale : TONE.coinPale}
                          opacity={0.75}
                        />
                      );
                    })}

                    {/* Selected move highlight */}
                    <Rect
                      x={xs[sel] - slotW / 2 + 2}
                      y={2}
                      width={Math.max(8, slotW - 4)}
                      height={baselineY + AXIS_H - 2}
                      rx={6}
                      fill={TONE.selected}
                      stroke={INK}
                      strokeWidth={1.5}
                    />

                    {/* Grid lines */}
                    {[0, yMax / 2, yMax].map(v => (
                      <Line key={v} x1={0} x2={plotW} y1={yOf(v)} y2={yOf(v)} stroke={v === 0 ? INK : GRID} strokeWidth={v === 0 ? 1.5 : 1} />
                    ))}
                    {hasHp && <Line x1={0} x2={plotW} y1={hpTop + HP_H} y2={hpTop + HP_H} stroke={GRID} />}
                    {hasHearts && <Line x1={0} x2={plotW} y1={heartsTop + HEARTS_H} y2={heartsTop + HEARTS_H} stroke={GRID} />}

                    {/* Stacked move bars + total damage value above each non-zero bar */}
                    {log.map((e, i) => {
                      const cx = xs[i];
                      const dim = i === sel ? 1 : 0.72;
                      if (e.damage <= 0) {
                        const m = MARK[e.kind] ?? (e.heartsDelta < 0 ? { glyph: '♥', color: CRITICAL } : { glyph: '·', color: MUTED });
                        if (m.vector === 'burn') {
                          const my = baselineY - 13;
                          return (
                            <Path
                              key={`mk-${i}`}
                              d={`M ${cx} ${my - 5} C ${cx + 4} ${my - 1}, ${cx + 4} ${my + 4}, ${cx} ${my + 5} C ${cx - 4} ${my + 4}, ${cx - 4} ${my - 1}, ${cx} ${my - 5} Z`}
                              fill={m.color}
                              opacity={dim}
                            />
                          );
                        }
                        if (m.vector === 'time') {
                          const my = baselineY - 12;
                          return (
                            <React.Fragment key={`mk-${i}`}>
                              <Circle cx={cx} cy={my} r={4.2} stroke={m.color} strokeWidth={1.5} fill="none" opacity={dim} />
                              <Path d={`M ${cx} ${my - 2.4} L ${cx} ${my} L ${cx + 2} ${my + 1.2}`} stroke={m.color} strokeWidth={1.4} strokeLinecap="round" fill="none" opacity={dim} />
                            </React.Fragment>
                          );
                        }
                        return (
                          <SvgText
                            key={`mk-${i}`}
                            x={cx}
                            y={baselineY - 8}
                            fontSize={12}
                            fontWeight="900"
                            fill={m.color}
                            textAnchor="middle"
                            opacity={dim}
                          >
                            {m.glyph}
                          </SvgText>
                        );
                      }
                      const parts = split(e);
                      const bx = cx - barW / 2;
                      const order: Series[] = ['set', 'triggered', 'clock'];
                      const shown = order.filter(k => parts[k] > 0);
                      let base = 0;
                      const topY = yOf(e.damage);
                      return (
                        <React.Fragment key={`col-${i}`}>
                          {shown.map((k, j) => {
                            const y0 = yOf(base);
                            const y1 = yOf(base + parts[k]);
                            base += parts[k];
                            const gap = j > 0 ? 1.5 : 0;
                            return (
                              <Path
                                key={`${i}${k}`}
                                d={barPath(bx, y1, barW, Math.max(2, y0 - y1 - gap), j === shown.length - 1)}
                                fill={SERIES[k].color}
                                opacity={dim}
                              />
                            );
                          })}
                          <SvgText
                            x={cx}
                            y={Math.max(11, topY - 4)}
                            fontSize={11}
                            fontWeight="900"
                            fill={INK}
                            textAnchor="middle"
                          >
                            {e.damage}
                          </SvgText>
                        </React.Fragment>
                      );
                    })}

                    {/* Move label + clock under each column */}
                    {log.map((e, i) => (
                      <React.Fragment key={`ax-${i}`}>
                        <SvgText
                          x={xs[i]}
                          y={baselineY + 13}
                          fontSize={10}
                          fontWeight={i === sel ? '900' : '700'}
                          fill={e.kind === 'mistake' ? CRITICAL : INK}
                          textAnchor="middle"
                        >
                          {shortMoveLabel(e, setNos[i])}
                        </SvgText>
                        <SvgText x={xs[i]} y={baselineY + 25} fontSize={9} fill={MUTED} textAnchor="middle">
                          {fmtClock(e.t)}
                        </SvgText>
                      </React.Fragment>
                    ))}

                    {/* Foe HP track */}
                    {hasHp && (
                      <>
                        <Path d={hpPath} stroke={INK} strokeWidth={2} fill="none" />
                        {log.map((e, i) => (
                          <Circle
                            key={`hp-${i}`}
                            cx={xs[i]}
                            cy={hpY(e.foeMaxHp > 0 ? e.foeHp / e.foeMaxHp : 0)}
                            r={i === sel ? 3.5 : 2}
                            fill={i === sel ? COLORS.actionYellow : INK}
                            stroke={INK}
                            strokeWidth={1}
                          />
                        ))}
                      </>
                    )}

                    {/* Hearts track (only when hearts actually changed) */}
                    {hasHearts && (
                      <>
                        <Path d={heartsPath} stroke={CRITICAL} strokeWidth={2} fill="none" />
                        {log.map((e, i) => (
                          <Circle
                            key={`ht-${i}`}
                            cx={xs[i]}
                            cy={heartsY(e.hearts ?? 0)}
                            r={i === sel ? 3.5 : 2}
                            fill={CRITICAL}
                          />
                        ))}
                      </>
                    )}

                    </Svg>
                    {/* Native Pressable hit overlays avoid spreading RN responder handlers onto SVG DOM nodes on Web */}
                    {log.map((e, i) => (
                      <Pressable
                        key={`h${i}`}
                        testID={`replay-bar-${i}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${shortMoveLabel(e, setNos[i])}, ${e.damage} damage`}
                        onPress={() => select(i)}
                        style={{
                          position: 'absolute',
                          left: xs[i] - slotW / 2,
                          top: 0,
                          width: slotW,
                          height: totalH,
                        }}
                      />
                    ))}
                  </View>
                </ScrollView>
              </View>
            </PaperSurface>

            {/* 3. Interactive Move Inspector */}
            <View onLayout={ev => { inspectorY.current = ev.nativeEvent.layout.y; }}>
              <PaperSurface
                tone="cream"
                stitched
                stitchInset={4}
                radius={RADIUS.module}
                elevation="sm"
                borderColor="#D4C3A8"
                contentStyle={st.panel}
                testID="replay-inspector"
              >
              <View style={st.inspectHead}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous move" disabled={sel <= 0} onPress={() => select(sel - 1)} style={[st.step, sel <= 0 && { opacity: 0.3 }]}>
                  <Text style={st.stepText}>◀</Text>
                </TouchableOpacity>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={st.inspectTitle} testID="replay-entry-title">{entryTitle(entry, setNos[sel])}</Text>
                  <Text style={st.panelSub}>
                    {fmtClock(entry.t)} · wave {entry.wave + 1}
                    {entry.set ? ` · ${(entry.set.sinceLastMs / 1000).toFixed(1)}s after the last match` : ''}
                  </Text>
                </View>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Next move" disabled={sel >= log.length - 1} onPress={() => select(sel + 1)} style={[st.step, sel >= log.length - 1 && { opacity: 0.3 }]}>
                  <Text style={st.stepText}>▶</Text>
                </TouchableOpacity>
              </View>

              <ReplayReveal revealKey={sel} style={{ gap: 8 }} testID="replay-inspector-body">

              {moveEvoStarts.length > 0 && (
                <View style={st.evoChipRow} testID="replay-move-evos">
                  {moveEvoStarts.map((item, idx) => (
                    <View key={idx} style={st.evoChip}>
                      <Icon name="lorc/crystal-shine" size={12} color="#7C3AED" />
                      <Text style={st.evoChipText}>
                        Evolution Triggered: {item.label}{item.badge ? ` (${item.badge})` : ''}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Unified Match Breakdown (shared with in-game HudInspector): 3 matched cards + Balatro equation + clickable rich dropdowns */}
              {moveIgnition ? (
                <MatchBreakdownReceipt
                  testID="replay-match-receipt"
                  title="HOW THE MATCH HIT"
                  ignition={moveIgnition}
                  cards={entry.cards}
                  context={matchContext}
                  cardTestIdPrefix="replay-card"
                  rowTestIdPrefix="replay-math"
                />
              ) : entry.cards ? (
                <View style={{ gap: 6 }}>
                  <View style={st.cards}>
                    {entry.cards.map((c, i) => {
                      const isCardOpen = openCard === i;
                      return (
                        <TouchableOpacity
                          key={i}
                          testID={`replay-card-${i}`}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          onPress={() => { sfx('click'); setOpenCard(isCardOpen ? null : i); }}
                          style={[st.cardPick, isCardOpen && st.cardPickActive]}
                        >
                          <View style={st.cardSlot}><Card card={toCard(c, i)} onClick={() => {}} disabled isPaused /></View>
                          {c.tags.map(tag => (
                            <View key={tag} style={st.cardTagPill}>
                              <Text style={st.cardTag}>{tag}</Text>
                            </View>
                          ))}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <Text style={st.tapHint}>
                    {openCard !== null ? 'Tap card again to hide details' : 'Tap any card to see its details'}
                  </Text>
                  {openCard !== null && entry.cards[openCard] && (() => {
                    const info = explainLogCard(entry.cards[openCard]);
                    return (
                      <ReplayReveal revealKey={`${sel}-card-${openCard}`} style={st.explainBox} testID={`replay-card-detail-${openCard}`}>
                        <Text style={st.explainTitle}>{info.title} · {info.points} damage</Text>
                        <Text style={st.explainText}>{info.summary}</Text>
                        {info.notes.map((n, ni) => (
                          <Text key={ni} style={st.explainBullet}>• {n}</Text>
                        ))}
                      </ReplayReveal>
                    );
                  })()}
                </View>
              ) : null}

              {/* Clickable outcome chips (replaces ambiguous "Set / triggered") */}
              <View style={st.chips}>
                <Chip
                  label="Total damage"
                  value={`${entry.damage}`}
                  active={openChip === 'damage'}
                  onPress={() => { sfx('click'); setOpenChip(openChip === 'damage' ? null : 'damage'); }}
                />
                {entry.kind === 'set' && (
                  <Chip
                    label="Match hit"
                    value={`${s.set}`}
                    active={openChip === 'set'}
                    onPress={() => { sfx('click'); setOpenChip(openChip === 'set' ? null : 'set'); }}
                  />
                )}
                {entry.kind === 'set' && s.triggered > 0 && (
                  <Chip
                    label="Extra triggers"
                    value={`+${s.triggered}`}
                    active={openChip === 'triggered'}
                    onPress={() => { sfx('click'); setOpenChip(openChip === 'triggered' ? null : 'triggered'); }}
                  />
                )}
                {entry.coins !== 0 && (
                  <Chip
                    label="Coins"
                    value={`${entry.coins > 0 ? '+' : ''}${entry.coins}¢`}
                    active={openChip === 'coins'}
                    onPress={() => { sfx('click'); setOpenChip(openChip === 'coins' ? null : 'coins'); }}
                  />
                )}
                {entry.heartsDelta !== 0 && (
                  <Chip
                    label="Hearts"
                    value={`${entry.heartsDelta > 0 ? '+' : ''}${entry.heartsDelta}`}
                    bad={entry.heartsDelta < 0}
                    active={openChip === 'hearts'}
                    onPress={() => { sfx('click'); setOpenChip(openChip === 'hearts' ? null : 'hearts'); }}
                  />
                )}
                {!isPractice && (
                  <Chip
                    label="Foe HP left"
                    value={`${entry.foeHp}/${entry.foeMaxHp}`}
                    active={openChip === 'foeHp'}
                    onPress={() => { sfx('click'); setOpenChip(openChip === 'foeHp' ? null : 'foeHp'); }}
                  />
                )}
              </View>

              {openChip && <ReplayReveal revealKey={`${sel}-chip-${openChip}`} style={st.chipDetail}>{chipHelp(openChip)}</ReplayReveal>}

              {/* Post-Set / non-Set events without redundant rule amounts */}
              <View style={st.section}>
                <Text style={st.sectionTitle}>{entry.kind === 'set' ? 'OTHER EFFECTS ON THIS MOVE' : 'MOVE DETAILS'}</Text>
                {lines.length === 0 ? (
                  <Text style={st.empty}>Nothing else triggered on this move.</Text>
                ) : (
                  lines.map((l, i) => {
                    const about = l.sourceRef ? explainRef(l.sourceRef, heldWeapons, data.weaponBuilds) : null;
                    const from = l.source ?? about?.name;
                    const canExpand = Boolean(l.sourceRef || l.source);
                    const isOpen = openLine === i && canExpand;
                    return (
                      <TouchableOpacity
                        key={i}
                        testID={`replay-line-${i}`}
                        disabled={!canExpand}
                        onPress={() => { sfx('click'); setOpenLine(isOpen ? null : i); }}
                        activeOpacity={0.8}
                        accessibilityRole={canExpand ? 'button' : undefined}
                        accessibilityState={canExpand ? { expanded: isOpen } : undefined}
                        style={st.lineBlock}
                      >
                        <View style={st.row}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={st.rowLabel}>{l.label}{l.count > 1 ? ` ×${l.count}` : ''}</Text>
                            {from && <Text style={st.source}>from {from}{canExpand ? (isOpen ? '  ▲' : '  ▼ what is that?') : ''}</Text>}
                          </View>
                          {l.damage !== undefined && <Text style={st.rowValue}>{l.damage} damage</Text>}
                        </View>
                        {isOpen && (
                          <ReplayReveal revealKey={`${sel}-line-${i}`} style={st.lineDropdown} testID={`replay-line-about-${i}`}>
                            <MatchSourceDropdown
                              sourceRef={l.sourceRef}
                              label={from ?? l.label}
                              badge={l.damage !== undefined ? `${l.damage} dmg` : l.count > 1 ? `×${l.count}` : undefined}
                              resultText={`${l.label}${l.count > 1 ? ` ×${l.count}` : ''}${l.damage !== undefined ? ` · ${l.damage} damage` : ''}.`}
                              scopeLabel="THIS MOVE"
                              context={matchContext}
                            />
                          </ReplayReveal>
                        )}
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
              </ReplayReveal>
              </PaperSurface>
            </View>

            {/* 4. Top sources */}
            <PaperSurface
              tone="cream"
              stitched
              stitchInset={4}
              radius={RADIUS.module}
              elevation="sm"
              borderColor="#D4C3A8"
              contentStyle={st.panel}
              testID="replay-sources"
            >
              <Text style={st.panelTitle}>Where the damage came from</Text>
              {sources.map(src => (
                <View key={`${src.series}${src.name}`} style={st.srcRow}>
                  <Text style={st.srcName} numberOfLines={1}>{src.name}</Text>
                  <View style={st.srcTrack}>
                    <View style={[st.srcBar, { width: `${Math.max(2, (src.damage / (sources[0]?.damage || 1)) * 100)}%`, backgroundColor: SERIES[src.series].color }]} />
                  </View>
                  <Text style={st.srcValue}>{src.damage}</Text>
                </View>
              ))}
            </PaperSurface>

            {/* 5. Gear & passives (reuses WeaponExplainer.tsx for all weapons) */}
            {(gear.length > 0 || others.length > 0 || passivesList.length > 0) && (
              <View style={{ gap: 8 }} testID="replay-gear">
                <View style={st.gearHeaderRow}>
                  <PaperRibbon label="YOUR GEAR THIS FIGHT" tone="gold" size="xs" notches="right" stitched />
                  <Text style={st.gearHint}>tap one for how it works</Text>
                </View>
                {gear.map(g => (
                  <WeaponExplainer
                    key={g.id}
                    weapon={g.weapon}
                    build={data.weaponBuilds[g.id]}
                    growth={data.growth}
                    growthScopeLabel="End of fight"
                    evolutionMode={
                      allEvolutionsUnlocked || (effectiveUnlockedEvolutionIds?.length ?? 0) > 0
                        ? 'preview'
                        : 'none'
                    }
                    equippedEvolutionId={data.equippedEvolutions?.[g.id] ?? null}
                    unlockedEvolutionIds={effectiveUnlockedEvolutionIds}
                    allEvolutionsUnlocked={allEvolutionsUnlocked}
                    evolutionUnlockContext={effectiveEvolutionUnlockContext}
                    saveContext={save ?? undefined}
                    beltSynergyIds={beltSynergyAttrSet(data.weapons, g.id)}
                    result={{
                      text: gearStatText(g.stat, data.totalDamage, weaponGuide(g.id).kind === 'always' ? 'always' : 'other'),
                      share: data.totalDamage > 0 ? (g.stat?.damage ?? 0) / data.totalDamage : 0,
                    }}
                  />
                ))}
                {others.map(o => {
                  const resultText = gearStatText(o.stat, data.totalDamage, 'other');
                  return (
                    <DamageSourceExplainer
                      key={o.ref}
                      testID={`replay-gear-${o.ref}`}
                      sourceId={o.ref}
                      name={o.name}
                      icon={o.icon}
                      description={o.text}
                      result={{
                        text: resultText,
                        share:
                          data.totalDamage > 0 && o.stat && o.stat.damage > 0
                            ? o.stat.damage / data.totalDamage
                            : undefined,
                      }}
                    />
                  );
                })}
                {passivesList.map(p => {
                  const pStat = stats[`passive:${p.id}`];
                  return (
                    <DamageSourceExplainer
                      key={p.id}
                      testID={`replay-gear-passive:${p.id}`}
                      sourceId={`passive:${p.id}`}
                      name={p.name}
                      icon={p.icon}
                      subtitle={`${data.fighter} Passive`}
                      description={p.text}
                      result={
                        pStat && pStat.fired > 0
                          ? {
                              text: gearStatText(pStat, data.totalDamage, 'always'),
                              share:
                                data.totalDamage > 0 && pStat.damage > 0
                                  ? pStat.damage / data.totalDamage
                                  : undefined,
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </View>
            )}

            {/* 6. Full move table */}
            <PaperSurface
              tone="cream"
              stitched
              stitchInset={4}
              radius={RADIUS.module}
              elevation="sm"
              borderColor="#D4C3A8"
              contentStyle={st.panel}
            >
              <Text style={st.panelTitle}>Every move</Text>
              {log.map((e, i) => {
                const moveSummary = entrySummary(e, heldIds);
                return (
                  <TouchableOpacity key={i} testID={`replay-row-${i}`} onPress={() => select(i, true)} style={[st.listRow, i > 0 && st.listRowDivider, i === sel && st.listRowSelected]}>
                    <Text style={st.listTime}>{fmtClock(e.t)}</Text>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[st.listTitle, e.kind === 'mistake' && { color: CRITICAL }]} numberOfLines={1}>{entryTitle(e, setNos[i])}</Text>
                      {!!moveSummary && <Text style={st.source}>{moveSummary}</Text>}
                    </View>
                    <Text style={st.listDmg}>{e.damage > 0 ? e.damage : '–'}</Text>
                  </TouchableOpacity>
                );
              })}
            </PaperSurface>

            {resolvedGameId && (
              <TouchableOpacity
                testID="replay-game-id-pill"
                onPress={copyGameId}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={`Game ID ${resolvedGameId}, tap to copy`}
                style={st.gameIdBar}
              >
                <Icon name="delapouite/ticket" size={14} color={INK} />
                <Text style={st.gameIdLabel}>GAME ID</Text>
                <Text style={st.gameIdValue} numberOfLines={1} ellipsizeMode="middle">
                  {resolvedGameId}
                </Text>
                <Text style={[st.gameIdHint, copiedId && st.copyBtnTextCopied]}>
                  {copiedId ? 'Copied!' : 'Tap to copy'}
                </Text>
              </TouchableOpacity>
            )}

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {resolvedGameId ? (
                <>
                  <CopyActionButton
                    testID="replay-copy-id"
                    copied={copiedId}
                    label="Copy Game ID"
                    copiedLabel="Copied ID!"
                    icon="delapouite/ticket"
                    primary
                    onPress={copyGameId}
                    style={{ flex: 2 }}
                  />
                  <CopyJsonButton copied={copied} compact onPress={copyJson} style={{ minWidth: 74 }} />
                </>
              ) : (
                <CopyJsonButton copied={copied} onPress={copyJson} style={{ flex: 1 }} />
              )}
              <StitchedButton label="Close" variant="cream" size="sm" fullWidth onPress={onClose} style={{ flex: 1 }} />
            </View>
          </View>
        </ScrollView>
          </Animated.View>
        </Animated.View>
      </View>
      <HighlightStageModal
        visible={highlightIndex !== null}
        snapshot={highlightSnapshot}
        stepLabel={
          highlightPos >= 0 && highlightableIndices.length > 1
            ? `Highlight ${highlightPos + 1} of ${highlightableIndices.length}`
            : undefined
        }
        canPrev={highlightPos > 0}
        canNext={highlightPos >= 0 && highlightPos < highlightableIndices.length - 1}
        onPrev={
          highlightableIndices.length > 1
            ? () => {
                if (highlightPos > 0) setHighlightIndex(highlightableIndices[highlightPos - 1]);
              }
            : undefined
        }
        onNext={
          highlightableIndices.length > 1
            ? () => {
                if (highlightPos >= 0 && highlightPos < highlightableIndices.length - 1) {
                  setHighlightIndex(highlightableIndices[highlightPos + 1]);
                }
              }
            : undefined
        }
        onClose={() => setHighlightIndex(null)}
      />
    </MotionModal>
  );
};

const Chip: React.FC<{
  label: string;
  value: string;
  bad?: boolean;
  hot?: boolean;
  active?: boolean;
  testID?: string;
  onPress?: () => void;
}> = ({ label, value, bad, hot, active, testID, onPress }) => (
  <TouchableOpacity
    testID={testID}
    disabled={!onPress}
    onPress={onPress}
    activeOpacity={0.75}
    accessibilityRole={onPress ? 'button' : undefined}
    style={[
      st.chip,
      hot && { backgroundColor: TONE.coinPale, borderWidth: 1, borderColor: INK },
      active && { backgroundColor: COLORS.actionYellow, borderWidth: 1, borderColor: INK },
    ]}
  >
    <Text style={st.chipLabel}>{label}</Text>
    <Text style={[st.chipValue, bad && { color: CRITICAL }]}>{value}</Text>
  </TouchableOpacity>
);

const st = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(54, 41, 32, 0.42)' },
  summary: { fontFamily: BODY_FONT, fontSize: 14, lineHeight: 20, color: INK, fontVariant: ['tabular-nums'] },
  gearHeaderRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  gearHint: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: MUTED },
  lineBlock: { gap: 4 },
  lineDropdown: { paddingTop: 2, paddingBottom: 4 },
  root: { flex: 1, position: 'relative', backgroundColor: PAPER.creamDeep },
  headerWrap: { paddingHorizontal: 10, paddingBottom: 4 },
  scroll: { alignItems: 'center', paddingTop: 4, paddingBottom: 24 },
  body: { gap: 12 },
  tiles: { flexDirection: 'row', gap: 6 },
  tile: {
    flex: 1,
    minWidth: 0,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 10,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 6,
    paddingVertical: 7,
    gap: 2,
  },
  tileActive: {
    backgroundColor: TONE.selected,
    borderColor: PAPER.kraftRim,
  },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  swatch: { width: 8, height: 8, borderRadius: 2.5, flexShrink: 0 },
  tileLabel: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 9.5, lineHeight: 12, fontWeight: '800', color: INK },
  tileValue: { fontSize: 19, fontWeight: '900', color: INK, fontFamily: MONO_FONT, fontVariant: ['tabular-nums'] },
  tileSub: { fontFamily: BODY_FONT, fontSize: 10, color: MUTED, fontVariant: ['tabular-nums'] },
  evoTimelineWrap: { gap: 6 },
  evoTimelineHead: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 1, color: '#5B21B6' },
  evoChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  evoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.lavenderBanner,
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: '#9C88BF',
    paddingHorizontal: 9,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  evoChipText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#5B21B6', fontVariant: ['tabular-nums'] },
  panel: { padding: 12, gap: 8 },
  panelTitle: { fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', color: INK },
  panelSub: { fontFamily: BODY_FONT, fontSize: 11, color: MUTED, fontVariant: ['tabular-nums'] },
  chartHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  chartHint: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: MUTED },
  chartLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  lineDot: { width: 10, height: 3, borderRadius: 1.5 },
  inspectHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inspectTitle: { fontFamily: DISPLAY_FONT, fontSize: 17, fontWeight: '900', color: INK, textAlign: 'center', fontVariant: ['tabular-nums'] },
  step: {
    width: 40,
    height: 40,
    borderRadius: 9,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAPER.creamDeep,
  },
  stepText: { fontSize: 15, fontWeight: '900', color: INK },
  cards: { flexDirection: 'row', justifyContent: 'center', gap: 10 },
  cardPick: { alignItems: 'center', gap: 3, padding: 4, borderRadius: 9, borderWidth: 1.5, borderColor: 'transparent' },
  cardPickActive: { borderColor: PAPER.kraftRim, backgroundColor: TONE.selected },
  cardSlot: { width: 56, height: 75 },
  cardTagPill: { backgroundColor: TONE.coinPale, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 1, borderColor: PAPER.goldDark },
  cardTag: { fontFamily: BODY_FONT, fontSize: 9.5, fontWeight: '800', color: INK },
  tapHint: { fontFamily: BODY_FONT, fontSize: 10.5, color: MUTED, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderColor: '#D6C4A6',
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  chipDetail: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    padding: 8,
  },
  chipLabel: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '800', color: MUTED, letterSpacing: 0.4 },
  chipValue: { fontSize: 14, fontWeight: '900', color: INK, fontFamily: MONO_FONT, fontVariant: ['tabular-nums'] },
  section: { gap: 4 },
  sectionTitle: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 1.3, color: MUTED },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, paddingHorizontal: 4, borderRadius: 6 },
  rowLabel: { fontFamily: BODY_FONT, fontSize: 13, color: INK, fontVariant: ['tabular-nums'] },
  rowValue: { fontSize: 13, color: INK, fontVariant: ['tabular-nums'], fontFamily: MONO_FONT },
  bold: { fontWeight: '900' },
  explainBox: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftRim,
    padding: 9,
    gap: 4,
  },
  explainTitle: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  explainText: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 17, color: INK, fontVariant: ['tabular-nums'] },
  explainBullet: { fontFamily: BODY_FONT, fontSize: 11.5, lineHeight: 16, color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  source: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, color: MUTED, fontVariant: ['tabular-nums'] },
  empty: { fontFamily: BODY_FONT, fontSize: 12, color: MUTED, fontStyle: 'italic' },
  srcRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  srcName: { width: 116, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: INK },
  srcTrack: {
    flex: 1,
    height: 10,
    justifyContent: 'center',
    backgroundColor: PAPER.creamMuted,
    borderRadius: 999,
    overflow: 'hidden',
  },
  srcBar: { height: 10, borderRadius: 999 },
  srcValue: { width: 42, textAlign: 'right', fontSize: 12, fontWeight: '800', color: INK, fontFamily: MONO_FONT, fontVariant: ['tabular-nums'] },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6.5, paddingHorizontal: 6, borderRadius: 7, minWidth: 0 },
  listRowDivider: { borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#E1D2BC' },
  listRowSelected: { backgroundColor: TONE.selected },
  listTime: { width: 44, flexShrink: 0, fontSize: 12, color: MUTED, fontFamily: MONO_FONT, fontVariant: ['tabular-nums'] },
  listTitle: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 13, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
  listDmg: { width: 38, flexShrink: 0, textAlign: 'right', fontSize: 13, fontWeight: '900', color: INK, fontFamily: MONO_FONT, fontVariant: ['tabular-nums'] },
  splitTrack: {
    flexDirection: 'row',
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: PAPER.creamMuted,
    borderWidth: 0.75,
    borderColor: '#D6C5AA',
  },
  splitLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  splitItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  splitDot: { width: 8, height: 8, borderRadius: 2.5 },
  splitText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: MUTED, fontVariant: ['tabular-nums'] },
  gameIdBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 10,
    paddingVertical: 8,
    ...PAPER_SHADOW.sm,
  },
  gameIdLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1,
    color: MUTED,
  },
  gameIdValue: {
    flex: 1,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    color: INK,
  },
  gameIdHint: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: MUTED,
  },
  copyBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  copyBtnStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: Math.max(4, RADIUS.button - 3),
    borderWidth: 1.1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  copyBtnPrimary: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
    borderBottomColor: '#9B7012',
  },
  copyBtnCopied: {
    backgroundColor: '#D7EFEA',
    borderColor: PAPER.teal,
    borderBottomColor: PAPER.tealDark,
  },
  copyIconSlot: {
    width: 16,
    height: 16,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyIconLayer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyBtnText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: INK,
  },
  copyBtnTextCopied: {
    color: PAPER.tealDark,
  },
});

export default FightReplay;
