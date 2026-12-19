/**
 * Unified Replay Theater, Highlight Reel & Video Exporter (`ReplayTheaterModal`).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions,
  View, type GestureResponderEvent, type LayoutChangeEvent,
} from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CharacterName, Weapon } from '@/types';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { createEmptyLoadout } from '@/rig/wardrobeStore';
import type { WardrobeLoadout } from '@/rig/types';
import { COLORS, PAPER } from '@/utils/colors';
import { CorrugatedFrame, PaperTextureLayer } from '@/components/papercraft';
import { copyToClipboard } from '@/utils/clipboard';
import { ACCESSIBLE, BTN_PRESS, EASE, MS, STAGGER, stayTiming } from '@/utils/motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { band, sfx } from '@/audio';
import { DEFAULT_SHARE_BASE_URL } from '@/adventure/dailySeed';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { buildPreviewRunState, buildReplayTimeline, parseSocialReplayBundle, type ReplayTimelineFrame } from '@/adventure/engine/replay';
import { AnchorsProvider, GearBelt, fxClock } from '@/adventure/fx';
import { useReplayPlaybackInterval, useReplayStageController } from '@/adventure/fx/useReplayStageController';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import BattleReplayStage from '@/adventure/components/BattleReplayStage';
import { BattleResultsHeroBand, BattleResultsScoreStrip, type ResultsScoreTile } from '@/adventure/components/BattleResultsChrome';
import { INK, StarRow, TactilePressable } from '@/adventure/components/ui';
import { playSelect } from '@/utils/sounds';
import { DIRECTOR_DURATIONS, type DirectorDurationSec } from '@/director/protocol';
import { renderAndDeliverServerClip } from '../clipRenderClient';
import { resolveClipViewport, type ClipRenderFormat } from '../clipRenderProtocol';
import { blobToDataUrl, canDeliverVideoOnPlatform, downloadBlobWeb, tryWebShare } from '../delivery';
import { formatDirectorStageLabel, renderAndDeliverDirectorsCut } from '../directorClient';
import { buildHighlightReelFromFight, resolveClipPickSchedule, type HighlightMarker, type HighlightMarkerKind, type HighlightReelPlan } from '../highlightReel';
import { safeDisplayNameForViewer } from '../moderation';
import { formatClearTime, resolveFrozenWardrobe, sanitizeFrozenWardrobe, type SocialReplayResponse } from '../protocol';
import { captureElementPngBlob, shareRunResult } from '../share';
import { getVideoCaptureCapability, isOnDeviceVideoCaptureSupported, type HighlightVideoResult, type VideoCaptureCapability } from '../videoCapture';
import { SOCIAL_HIT_SLOP, WeaponExplainerModal, safeBackdropPadding, socialStyles } from './socialUi';

export type ReplayTheaterMode = 'full' | 'highlights';
export type ReplayPlaybackSpeed = 0.5 | 1 | 2;
export type HighlightReelAct = 'highlights' | 'summary';

export interface ReplayTheaterModalProps {
  visible: boolean;
  replay?: SocialReplayResponse | null;
  plan?: HighlightReelPlan | null;
  initialMode?: ReplayTheaterMode;
  autoRecord?: boolean;
  serverBaseUrl?: string | null;
  onClose: () => void;
  onCopyBuild?: (replay: SocialReplayResponse) => void;
  onChallenge?: (replay: SocialReplayResponse) => void;
  onShareStatus?: (message: string) => void;
  onVideoExported?: (result: HighlightVideoResult) => void;
  onSaveVideo?: (params: { replay: SocialReplayResponse; stageRef: React.RefObject<View | null>; jumpToPeak: () => void }) => void;
  savingVideo?: boolean;
  videoProgress?: number;
  closeTestID?: string;
  testID?: string;
}

const REEL_W = 360;
const REEL_H = 640;
const EMPTY_WARDROBE: WardrobeLoadout = createEmptyLoadout();
const MARKER_META: Record<HighlightMarkerKind, { icon: IconName; color: string; bg: string; shortLabel: string }> = {
  peak: { icon: 'lorc/bright-explosion', color: INK, bg: COLORS.actionYellow, shortLabel: 'Peak' },
  evo: { icon: 'delapouite/sparkles', color: COLORS.canvasWhite, bg: '#7C3AED', shortLabel: 'Evo' },
  clincher: { icon: 'lorc/crown', color: COLORS.actionYellow, bg: INK, shortLabel: 'KO' },
  combo: { icon: 'lorc/lightning-arc', color: COLORS.canvasWhite, bg: COLORS.logicTeal, shortLabel: 'Combo' },
};

function findNearestFrameIndex(frames: readonly ReplayTimelineFrame[], targetMs: number): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = Math.abs(frames[i].atMs - targetMs);
    if (d < bestDist) { bestDist = d; bestIdx = i; }
  }
  return bestIdx;
}

async function deliverPngBlob(blob: Blob, fileName: string): Promise<string> {
  if (typeof File !== 'undefined') {
    const res = await tryWebShare({ title: 'TrioEvo Highlight Card', text: 'Check out this TrioEvo run!', file: new File([blob], fileName, { type: 'image/png' }) });
    if (res === 'shared') return 'Shared highlight card PNG!';
    if (res === 'cancelled') return 'PNG share cancelled.';
  }
  return downloadBlobWeb(blob, fileName, 1000) ? `Saved ${fileName}!` : 'Card snapshot ready.';
}

type ExportJobState = { kind: 'clip' | 'director'; progress: number; stageLabel: string; indeterminate?: boolean } | null;

const TheaterBtn: React.FC<{
  testID: string; icon?: IconName; iconSize?: number; label?: string;
  variant?: 'pill' | 'footer'; tone?: 'default' | 'active' | 'gold' | 'director';
  disabled?: boolean; accessibilityLabel?: string; onPress: () => void;
}> = ({ testID, icon, iconSize = 14, label, variant = 'footer', tone = 'default', disabled, accessibilityLabel, onPress }) => {
  const isDarkText = tone === 'default' || tone === 'gold';
  const toneStyle =
    tone === 'active' || tone === 'director' ? st.toneTeal
      : tone === 'gold' ? st.toneGold
      : null;
  const textStyle = [variant === 'pill' ? st.pillBtnText : st.footerBtnText, (tone === 'active' || tone === 'director') && { color: PAPER.cream }];

  return (
    <TactilePressable
      testID={testID} onPress={onPress} disabled={disabled} hitSlop={SOCIAL_HIT_SLOP}
      pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      style={[variant === 'pill' ? st.pillBtn : st.footerBtn, toneStyle, disabled && st.disabledOpacity]}
    >
      {icon && <Icon name={icon} size={iconSize} color={isDarkText ? INK : COLORS.canvasWhite} noShadow={tone === 'director' || tone === 'gold'} />}
      {label ? <Text style={textStyle}>{label}</Text> : null}
    </TactilePressable>
  );
};

const ExportProgressBar: React.FC<{ progress: number; director: boolean; indeterminate?: boolean; stageLabel?: string; fullMode?: boolean }> = ({
  progress, director, indeterminate, stageLabel, fullMode,
}) => {
  const reducedMotion = useReducedMotion();
  const clamped = Math.max(0.06, Math.min(1, progress));
  const fillScale = useSharedValue(clamped);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(fillScale);
      fillScale.value = clamped;
    } else {
      fillScale.value = withTiming(clamped, { duration: MS.feedback, easing: EASE.ui });
    }
  }, [clamped, reducedMotion, fillScale]);

  useEffect(() => () => cancelAnimation(fillScale), [fillScale]);
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: fillScale.value }] }));

  return (
    <View style={fullMode ? st.fullModeProgressWrap : st.recordProgressWrap} testID="replay-theater-recording-progress">
      {indeterminate ? (
        <View style={st.indeterminateRow} testID="replay-theater-indeterminate-progress">
          <ActivityIndicator size="small" color={director ? PAPER.teal : PAPER.crimson} />
          <Text style={st.indeterminateLabel} numberOfLines={1}>{stageLabel || 'Rendering 60 FPS video on server…'}</Text>
        </View>
      ) : (
        <View style={st.recordProgressTrack}>
          <Animated.View style={[st.recordProgressFill, director && { backgroundColor: PAPER.teal }, fillStyle]} />
        </View>
      )}
    </View>
  );
};

const DirectorDurationPicker: React.FC<{
  value: DirectorDurationSec; disabled: boolean; prefix: string; onChange: (sec: DirectorDurationSec) => void;
}> = ({ value, disabled, prefix, onChange }) => (
  <View style={st.directorDurationGroup} testID={`${prefix}-picker`}>
    {DIRECTOR_DURATIONS.map(sec => (
      <TouchableOpacity
        key={sec} testID={`${prefix}-${sec}`} disabled={disabled} activeOpacity={0.85}
        onPress={() => { sfx('click'); onChange(sec); }}
        style={[st.miniPill, { paddingHorizontal: 7, paddingVertical: 3.5 }, value === sec && st.toneTeal, disabled && st.disabledOpacity]}
      >
        <Text style={[st.miniPillText, { fontVariant: ['tabular-nums'] }, value === sec && { color: PAPER.cream }]}>{sec}s</Text>
      </TouchableOpacity>
    ))}
  </View>
);

export interface ReplayTheaterRetainedPayload {
  replay: SocialReplayResponse | null;
  plan: HighlightReelPlan | null;
}

/** Atomically retains the last active `(replay, plan)` pair for closing exit frames so switching modes never revives a stale counterpart. */
export const resolveReplayTheaterPayload = (
  replayProp: SocialReplayResponse | null,
  providedPlanProp: HighlightReelPlan | null,
  retained: ReplayTheaterRetainedPayload,
): ReplayTheaterRetainedPayload => {
  if (replayProp || providedPlanProp) {
    return { replay: replayProp, plan: providedPlanProp };
  }
  return retained;
};

const ReplayTheaterModal: React.FC<ReplayTheaterModalProps> = ({
  visible, replay: replayProp = null, plan: providedPlanProp = null, initialMode, autoRecord = false, serverBaseUrl,
  onClose, onCopyBuild, onChallenge, onShareStatus, onVideoExported, onSaveVideo,
  savingVideo = false, videoProgress = 0, closeTestID, testID = 'replay-theater-modal',
}) => {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const lastPayloadRef = useRef<ReplayTheaterRetainedPayload>({ replay: replayProp, plan: providedPlanProp });
  if (replayProp || providedPlanProp) {
    lastPayloadRef.current = { replay: replayProp, plan: providedPlanProp };
  }
  const { replay, plan: providedPlan } = resolveReplayTheaterPayload(replayProp, providedPlanProp, lastPayloadRef.current);

  const parsedBundle = useMemo(() => (replay ? parseSocialReplayBundle(replay) : null), [replay]);
  const socialFrozenWardrobe = useMemo<WardrobeLoadout | null>(
    () => (!replay ? null : replay.appearance?.wardrobe ? (resolveFrozenWardrobe(replay.appearance) as WardrobeLoadout) : (parsedBundle?.frozenWardrobe ?? EMPTY_WARDROBE)),
    [replay, parsedBundle],
  );
  const timeline = useMemo(() => {
    if (!parsedBundle) return null;
    try { return buildReplayTimeline(parsedBundle.level, parsedBundle.save, parsedBundle.recording, { loadout: socialFrozenWardrobe }); } catch { return null; }
  }, [parsedBundle, socialFrozenWardrobe]);

  const effectivePlan = useMemo<HighlightReelPlan | null>(() => {
    if (providedPlan) return providedPlan;
    if (!replay) return null;
    return buildHighlightReelFromFight({
      displayName: safeDisplayNameForViewer(replay.displayName), mode: replay.mode,
      level: parsedBundle?.level ?? null, run: timeline?.finalState ?? null,
      startSave: parsedBundle?.save ?? null, recording: parsedBundle?.recording ?? null,
      precomputedSnapshots: timeline?.snapshotsByMoveIndex ?? null, loadout: socialFrozenWardrobe,
      replayId: replay.replayId, stars: replay.stats.stars, won: replay.stats.victory,
      stats: replay.stats, build: replay.build, allEvolutionsUnlocked: replay.mode === 'summit',
    });
  }, [providedPlan, replay, parsedBundle, timeline, socialFrozenWardrobe]);

  const canShowFullTab = Boolean(replay);
  const canShowHighlightsTab = Boolean(effectivePlan);
  const resolvedInitialMode: ReplayTheaterMode = initialMode ?? (replay ? 'full' : 'highlights');

  const [mode, setMode] = useState<ReplayTheaterMode>(resolvedInitialMode);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<ReplayPlaybackSpeed>(1);
  const [frameIdx, setFrameIdx] = useState(0);
  const [scrubberW, setScrubberW] = useState(280);
  const [inspectedWeapon, setInspectedWeapon] = useState<Weapon | null>(null);
  const [clip, setClip] = useState<{ act: HighlightReelAct; idx: number; phase: 'select' | 'launch' | 'refill'; picks: number; clockOff: number; nonce: number }>({
    act: 'highlights', idx: 0, phase: 'select', picks: 0, clockOff: 0, nonce: 0,
  });
  const [leadLandSeq, setLeadLandSeq] = useState(0);
  const [clipFormat, setClipFormat] = useState<ClipRenderFormat>('vertical');
  const [directorDuration, setDirectorDuration] = useState<DirectorDurationSec>(60);
  const [exportJob, setExportJob] = useState<ExportJobState>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [savingPng, setSavingPng] = useState(false);
  const [sharingLink, setSharingLink] = useState(false);
  const [copiedReplayId, setCopiedReplayId] = useState(false);
  const [chromeH, setChromeH] = useState({ header: 60, tabs: 64, ctrl: 56, note: 28, footer: 54 });
  const [capability, setCapability] = useState<VideoCaptureCapability>(() => ({
    canRecordVideo: isOnDeviceVideoCaptureSupported(), canCaptureDomPng: Platform.OS === 'web', mimeType: null,
  }));

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void getVideoCaptureCapability().then(cap => { if (!cancelled) setCapability(cap); });
    return () => { cancelled = true; };
  }, [visible]);

  const frameIdxRef = useRef(0);
  const clockMsRef = useRef(0);
  const stageContainerRef = useRef<View | null>(null);
  const reelStageRef = useRef<View | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const exportBusyRef = useRef(false);
  const copyIdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const autoStartedKeyRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onVideoExported, onShareStatus });
  callbacksRef.current = { onVideoExported, onShareStatus };

  const onChromeLayout = (key: keyof typeof chromeH) => (e: LayoutChangeEvent) => {
    const next = Math.ceil(e.nativeEvent.layout.height);
    if (next > 0) setChromeH(prev => (prev[key] === next ? prev : { ...prev, [key]: next }));
  };

  const clampedFrameIdx = timeline ? Math.max(0, Math.min(frameIdx, timeline.frames.length - 1)) : 0;
  const currentFrame = timeline?.frames[clampedFrameIdx] ?? null;
  const prevFrame = clampedFrameIdx > 0 ? timeline?.frames[clampedFrameIdx - 1] ?? null : null;
  const runState = currentFrame?.state ?? null;
  const activeClip = effectivePlan?.clips.length ? effectivePlan.clips[Math.min(clip.idx, effectivePlan.clips.length - 1)] : null;
  const activeFighter: CharacterName = mode === 'highlights'
    ? (activeClip?.snapshot.fighter ?? effectivePlan?.fighter ?? 'Orange Tabby')
    : ((runState?.fighter ?? replay?.fighter ?? 'Orange Tabby') as CharacterName);
  const activeWeaponIds = useMemo(
    () => (mode === 'highlights' ? activeClip?.snapshot.weapons.map(w => w.id) : runState?.weapons.map(w => w.id)) ?? [],
    [mode, activeClip, runState],
  );
  const handleReplayBeatLand = useCallback((beat: { lead?: boolean }) => { if (beat.lead) setLeadLandSeq(s => s + 1); }, []);

  const controller = useReplayStageController({
    active: visible && Boolean(replay || effectivePlan),
    speed: mode === 'highlights' ? (clip.act === 'highlights' ? (activeClip?.speed ?? 1) : 1) : speed,
    audioEnabled: true, fighter: activeFighter, weaponIds: activeWeaponIds,
    combo: mode === 'highlights' ? (activeClip?.snapshot.entry.set?.combo ?? 0) : (runState?.combo ?? 0),
    stageWidth: REEL_W, onLand: handleReplayBeatLand,
  });
  const ctrlRef = useRef(controller);
  ctrlRef.current = controller;

  const clearTimers = useCallback(() => { timersRef.current.forEach(clearTimeout); timersRef.current = []; }, []);
  const stopRecorder = useCallback((cancelOnly: boolean) => {
    if (cancelOnly) exportAbortRef.current?.abort();
    exportAbortRef.current = null;
    exportBusyRef.current = false;
    setExportJob(null);
  }, []);

  const sessionKey = `${replay?.replayId ?? ''}:${providedPlan ? 'plan' : 'replay'}:${resolvedInitialMode}`;
  useEffect(() => {
    if (!visible) {
      autoStartedKeyRef.current = null;
      clearTimers();
      stopRecorder(true);
      setStatusNote(null);
      setInspectedWeapon(null);
      return;
    }
    setMode(resolvedInitialMode);
    frameIdxRef.current = 0;
    setFrameIdx(0);
    clockMsRef.current = 0;
    setPlaying(true);
    setClip({ act: effectivePlan && effectivePlan.clips.length > 0 ? 'highlights' : 'summary', idx: 0, phase: 'select', picks: 0, clockOff: 0, nonce: 0 });
    setStatusNote(null);
  }, [visible, sessionKey, resolvedInitialMode, effectivePlan, clearTimers, stopRecorder]);

  useEffect(() => () => {
    clearTimers();
    stopRecorder(true);
    if (copyIdTimerRef.current) clearTimeout(copyIdTimerRef.current);
  }, [clearTimers, stopRecorder]);

  const triggerFrameFx = useCallback((frame: ReplayTimelineFrame, resetFirst = false) => {
    if (frame.newEvents.length === 0) return;
    ctrlRef.current.playEvents(frame.newEvents, { weapons: frame.state.weapons, combo: frame.state.combo, fighter: frame.state.fighter, resetFirst });
  }, []);

  const handlePlaybackTick = useCallback(() => {
    if (!timeline) return;
    clockMsRef.current += 50 * speed;
    const prev = Math.min(frameIdxRef.current, Math.max(0, timeline.frames.length - 1));
    if (prev >= timeline.frames.length - 1) { setPlaying(false); return; }
    let next = prev;
    while (next + 1 < timeline.frames.length && timeline.frames[next + 1].atMs <= clockMsRef.current) {
      next += 1;
      if (timeline.frames[next].isSetAction) { clockMsRef.current = timeline.frames[next].atMs; break; }
    }
    if (next !== prev) {
      frameIdxRef.current = next;
      setFrameIdx(next);
      triggerFrameFx(timeline.frames[next], false);
    }
  }, [timeline, speed, triggerFrameFx]);

  useReplayPlaybackInterval('ReplayTheaterModal.playback', visible && mode === 'full' && playing && Boolean(timeline), 50, handlePlaybackTick);

  const jumpToFrame = useCallback((targetIndex: number, playAfter = true) => {
    if (!timeline?.frames.length) return;
    const clamped = Math.max(0, Math.min(targetIndex, timeline.frames.length - 1));
    const target = timeline.frames[clamped];
    if (!target) return;
    clockMsRef.current = target.atMs;
    frameIdxRef.current = clamped;
    setFrameIdx(clamped);
    triggerFrameFx(target, true);
    setPlaying(playAfter);
  }, [timeline, triggerFrameFx]);

  const handleRestartFull = useCallback(() => {
    sfx('click');
    ctrlRef.current.reset();
    clockMsRef.current = 0;
    frameIdxRef.current = 0;
    setFrameIdx(0);
    setPlaying(true);
  }, []);

  const handleJumpToPeak = useCallback(() => { if (timeline) { sfx('confirm'); jumpToFrame(timeline.peakFrameIndex, true); } }, [timeline, jumpToFrame]);

  const handleScrubPress = useCallback((e: GestureResponderEvent) => {
    if (!timeline?.frames.length || scrubberW <= 0) return;
    const locX = e.nativeEvent?.locationX;
    if (typeof locX !== 'number' || !Number.isFinite(locX)) return;
    sfx('click');
    jumpToFrame(findNearestFrameIndex(timeline.frames, Math.max(0, Math.min(1, locX / scrubberW)) * timeline.totalMs), playing);
  }, [timeline, scrubberW, jumpToFrame, playing]);

  const resolvedMarkers = useMemo(() => {
    if (!timeline || !effectivePlan?.markers?.length) return [];
    const totalMs = Math.max(1, timeline.totalMs);
    return effectivePlan.markers.reduce<(HighlightMarker & { frameIndex: number; pct: number })[]>((acc, marker) => {
      let frameIndex = timeline.frames.findIndex(f => f.logIndex === marker.moveIndex);
      if (frameIndex < 0 && typeof marker.atMs === 'number') frameIndex = findNearestFrameIndex(timeline.frames, marker.atMs);
      if (frameIndex >= 0) acc.push({ ...marker, frameIndex, pct: Math.max(3, Math.min(97, (timeline.frames[frameIndex].atMs / totalMs) * 100)) });
      return acc;
    }, []);
  }, [timeline, effectivePlan?.markers]);

  const actOpacity = useSharedValue(1);
  const actY = useSharedValue(0);
  const prevActRef = useRef(clip.act);
  useEffect(() => {
    cancelAnimation(actOpacity); cancelAnimation(actY);
    const changed = prevActRef.current !== clip.act;
    prevActRef.current = clip.act;
    if (mode !== 'highlights' || !changed) { actOpacity.value = 1; actY.value = 0; return; }
    if (controller.reducedMotion) {
      actY.value = 0;
      actOpacity.value = 0;
      actOpacity.value = stayTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui });
      return;
    }
    actOpacity.value = 0;
    actY.value = 12;
    actOpacity.value = stayTiming(1, { duration: MS.quick, easing: EASE.ui });
    actY.value = withTiming(0, { duration: MS.move, easing: EASE.enterSoft });
    return () => { cancelAnimation(actOpacity); cancelAnimation(actY); };
  }, [clip.act, mode, controller.reducedMotion, actOpacity, actY]);
  const actFadeStyle = useAnimatedStyle(() => ({
    opacity: actOpacity.value,
    transform: [{ translateY: actY.value }],
  }));

  const effectiveReplayBundle = effectivePlan?.replayBundle ?? replay?.replayBundle ?? null;
  const isPlatformVideoSupported = canDeliverVideoOnPlatform();
  const canRenderServerVideo = Boolean(effectiveReplayBundle) && isPlatformVideoSupported;
  const busyExporting = exportJob !== null;
  const recording = exportJob?.kind === 'clip';
  const directorExporting = exportJob?.kind === 'director';

  const runVideoExport = useCallback(async (
    kind: 'clip' | 'director', initialProgress: number, initialStageLabel: string,
    initialStatus: string, errorFallback: string, task: (signal?: AbortSignal) => Promise<HighlightVideoResult>,
    indeterminate = false,
  ) => {
    if (exportBusyRef.current) return;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    exportAbortRef.current = ctrl;
    exportBusyRef.current = true;
    setExportJob({ kind, progress: initialProgress, stageLabel: initialStageLabel, indeterminate });
    setStatusNote(initialStatus);
    try {
      const result = await task(ctrl?.signal);
      setStatusNote(result.message);
      callbacksRef.current.onVideoExported?.(result);
      callbacksRef.current.onShareStatus?.(result.message);
    } catch {
      setStatusNote(errorFallback);
    } finally {
      exportAbortRef.current = null;
      exportBusyRef.current = false;
      setExportJob(null);
    }
  }, []);

  const buildBaseExportPayload = useCallback(() => {
    if (!effectiveReplayBundle) return null;
    return {
      replayBundle: effectiveReplayBundle,
      replayId: effectivePlan?.replayId ?? replay?.replayId ?? null,
      displayName: safeDisplayNameForViewer(replay?.displayName ?? effectivePlan?.displayName),
      mode: effectivePlan?.mode ?? replay?.mode ?? ('adventure' as const),
      stars: effectivePlan?.stars ?? replay?.stats.stars,
      won: effectivePlan?.won ?? replay?.stats.victory,
      stats: effectivePlan?.stats ?? replay?.stats,
      build: effectivePlan?.build ?? replay?.build,
      wardrobe: replay?.appearance?.wardrobe ?? (effectivePlan?.loadout ? sanitizeFrozenWardrobe(effectivePlan.loadout) : null),
    };
  }, [effectiveReplayBundle, effectivePlan, replay]);

  const exportServerClip = useCallback(async (formatOverride?: ClipRenderFormat) => {
    const base = buildBaseExportPayload();
    if (!effectivePlan || !base || !canDeliverVideoOnPlatform()) return;
    const chosenFormat = formatOverride ?? clipFormat;
    const vp = resolveClipViewport({ format: chosenFormat, viewportWidth: Math.round(winW), viewportHeight: Math.round(winH), fps: 60 });
    const stageText = chosenFormat === 'match'
      ? `Rendering 60 FPS HD clip (${vp.outputWidth}×${vp.outputHeight} Match Screen)…`
      : 'Rendering 60 FPS HD clip (9:16 Reels / TikTok)…';

    await runVideoExport(
      'clip', 0, stageText, stageText,
      'Could not render 60 FPS clip right now — try Share Link instead.',
      signal => renderAndDeliverServerClip(
        { ...base, displayName: effectivePlan.displayName, format: chosenFormat, viewportWidth: Math.round(winW), viewportHeight: Math.round(winH), fps: 60 },
        { serverBaseUrl, fileBaseName: `trioevo-highlight-${base.replayId ?? effectivePlan.build.levelId ?? effectivePlan.mode}`, signal },
      ),
      true,
    );
  }, [effectivePlan, buildBaseExportPayload, clipFormat, winW, winH, serverBaseUrl, runVideoExport]);

  const exportDirectorsCut = useCallback(async (durationOverride?: DirectorDurationSec) => {
    const base = buildBaseExportPayload();
    if (!base) return;
    const dur = durationOverride ?? directorDuration;
    await runVideoExport(
      'director', 0.05, 'Analyzing moves…',
      `Director's Cut (${dur}s): Analyzing moves…`,
      "Could not render Director's Cut right now — try Save 60fps Video instead.",
      signal => renderAndDeliverDirectorsCut(
        { ...base, durationSec: dur },
        {
          serverBaseUrl,
          fileBaseName: `trioevo-directors-cut-${base.replayId ?? base.build?.levelId ?? base.mode}-${dur}s`,
          signal,
          onProgress: job => {
            if (!exportBusyRef.current) return;
            const label = formatDirectorStageLabel(job);
            setExportJob({ kind: 'director', progress: Math.max(0.06, Math.min(1, job.progress || 0.06)), stageLabel: label });
            setStatusNote(`Director's Cut (${dur}s): ${label}`);
          },
        },
      ),
    );
  }, [buildBaseExportPayload, directorDuration, serverBaseUrl, runVideoExport]);

  const beginReelPlayback = useCallback((shouldRecord: boolean, formatOverride?: ClipRenderFormat) => {
    if (!effectivePlan) return;
    clearTimers();
    if (!shouldRecord) { stopRecorder(true); setStatusNote(null); }
    ctrlRef.current.reset();
    setClip(prev => ({ act: effectivePlan.clips.length > 0 ? 'highlights' : 'summary', idx: 0, phase: 'select', picks: 0, clockOff: 0, nonce: prev.nonce + 1 }));
    if (shouldRecord && canRenderServerVideo) void exportServerClip(formatOverride);

    const scheduleAt = (ms: number, fn: () => void) => timersRef.current.push(setTimeout(fn, ms));
    let cursorMs = 0;

    effectivePlan.clips.forEach((c, idx) => {
      const slotCount = c.snapshot.action?.type === 'MATCH' ? Math.min(3, c.snapshot.action.cards.length) : 3;
      const schedule = resolveClipPickSchedule(c, slotCount);
      const startOff = c.snapshot.stateBefore?.timeLeft != null ? schedule.commitAtMs / 1000 : 0;

      scheduleAt(cursorMs, () => {
        setClip(prev => ({ act: 'highlights', idx, phase: 'select', picks: 0, clockOff: startOff, nonce: prev.nonce + 1 }));
        ctrlRef.current.setPlaybackSpeed(c.speed);
        for (let el = 100; startOff > 0 && el < schedule.commitAtMs; el += 100) {
          const rem = Math.max(0, startOff - el / 1000);
          scheduleAt(el, () => setClip(p => ({ ...p, clockOff: rem })));
        }
        schedule.tapTimesMs.forEach((tapAtMs, tapIdx) => {
          scheduleAt(tapAtMs, () => {
            if (tapIdx === 0) ctrlRef.current.anchors.measure();
            setClip(p => ({ ...p, picks: tapIdx + 1 }));
            playSelect(Math.min(3, tapIdx + 1));
          });
        });
        scheduleAt(schedule.commitAtMs, () => {
          ctrlRef.current.anchors.measure();
          setClip(p => ({ ...p, clockOff: 0, phase: 'launch' }));
          ctrlRef.current.playEvents(c.snapshot.events, {
            weapons: c.snapshot.weapons, combo: c.snapshot.entry.set?.combo ?? 0,
            fighter: c.snapshot.fighter, speed: c.speed, resetFirst: true,
          });
        });
        const refillDelay = schedule.commitAtMs + Math.round(240 / Math.max(0.5, c.speed));
        if (refillDelay < schedule.totalHoldMs - 140) scheduleAt(refillDelay, () => setClip(p => ({ ...p, phase: 'refill' })));
      });
      cursorMs += schedule.totalHoldMs;
    });

    scheduleAt(cursorMs, () => {
      fxClock.slow = 1;
      setClip(p => ({ ...p, act: 'summary', nonce: p.nonce + 1 }));
      if (effectivePlan.won && typeof band?.cue === 'function') band.cue('star', { amount: Math.max(1, effectivePlan.stars) });
    });
  }, [effectivePlan, clearTimers, stopRecorder, canRenderServerVideo, exportServerClip]);

  useEffect(() => {
    if (!visible || mode !== 'highlights' || !effectivePlan || !controller.appActive) return;
    const key = `${sessionKey}:${effectivePlan.replayId ?? ''}:${effectivePlan.clips.length}`;
    if (autoStartedKeyRef.current === key) return;
    autoStartedKeyRef.current = key;
    // Preview highlights on open; only invoke the remote 60fps renderer on explicit user action.
    beginReelPlayback(false);
  }, [visible, mode, effectivePlan, controller.appActive, sessionKey, beginReelPlayback]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !visible || mode !== 'highlights') return;
    const win = window as unknown as { __trioevoCaptureReelFrameDataUrl?: () => Promise<string | null> };
    win.__trioevoCaptureReelFrameDataUrl = async () => {
      const domEl = reelStageRef.current as unknown as HTMLElement | null;
      const blob = domEl ? await captureElementPngBlob(domEl, 720, 1280) : null;
      return blob ? blobToDataUrl(blob) : null;
    };
    return () => { delete win.__trioevoCaptureReelFrameDataUrl; };
  }, [visible, mode]);

  const switchMode = useCallback((next: ReplayTheaterMode, startRecording = false) => {
    if (exportBusyRef.current) return;
    sfx('click');
    clearTimers();
    stopRecorder(true);
    ctrlRef.current.reset();
    setMode(next);
    if (next === 'highlights') {
      autoStartedKeyRef.current = `${sessionKey}:${effectivePlan?.replayId ?? ''}:${effectivePlan?.clips.length ?? 0}`;
      timersRef.current.push(setTimeout(() => beginReelPlayback(startRecording && canRenderServerVideo), 40));
    } else {
      setPlaying(true);
    }
  }, [clearTimers, stopRecorder, sessionKey, effectivePlan, beginReelPlayback, canRenderServerVideo]);

  const handleShareLink = useCallback(async () => {
    const targetMode = replay?.mode ?? effectivePlan?.mode;
    const targetStats = replay?.stats ?? effectivePlan?.stats;
    const targetBuild = replay?.build ?? effectivePlan?.build;
    if (sharingLink || !targetMode || !targetStats || !targetBuild) return;
    sfx('click');
    setSharingLink(true);
    try {
      const domEl = (mode === 'highlights' ? reelStageRef.current : stageContainerRef.current) as unknown as HTMLElement | null;
      const out = await shareRunResult({
        displayName: safeDisplayNameForViewer(replay?.displayName ?? effectivePlan?.displayName),
        mode: targetMode, replayId: replay?.replayId ?? effectivePlan?.replayId ?? null,
        fallbackUrl: DEFAULT_SHARE_BASE_URL, stats: targetStats, build: targetBuild, serverBaseUrl,
        cardElement: Platform.OS === 'web' && capability.canCaptureDomPng ? domEl : null,
      });
      setStatusNote(out.message);
      callbacksRef.current.onShareStatus?.(out.message);
    } catch {
      setStatusNote('Could not share replay link right now.');
    } finally {
      setSharingLink(false);
    }
  }, [sharingLink, replay, effectivePlan, mode, serverBaseUrl, capability.canCaptureDomPng]);

  const handleSaveCardPng = useCallback(async () => {
    const domEl = (mode === 'highlights' ? reelStageRef.current : stageContainerRef.current) as unknown as HTMLElement | null;
    if (savingPng || Platform.OS !== 'web' || !domEl) return;
    sfx('click');
    setSavingPng(true);
    setStatusNote('Capturing snapshot PNG…');
    try {
      const blob = await captureElementPngBlob(domEl, mode === 'highlights' ? 720 : undefined, mode === 'highlights' ? 1280 : undefined);
      if (!blob) { setStatusNote('Could not capture snapshot PNG on this browser.'); return; }
      const msg = await deliverPngBlob(blob, `trioevo-${(replay?.replayId ?? effectivePlan?.replayId ?? 'run').replace(/[^a-zA-Z0-9_-]/g, '-')}.png`);
      setStatusNote(msg);
      callbacksRef.current.onShareStatus?.(msg);
    } catch {
      setStatusNote('Could not capture snapshot PNG right now.');
    } finally {
      setSavingPng(false);
    }
  }, [savingPng, mode, replay?.replayId, effectivePlan?.replayId]);

  const previewRun = useMemo(() => {
    if (!activeClip) return undefined;
    const base = buildPreviewRunState(activeClip.snapshot, { equippedEvolutions: effectivePlan?.equippedEvolutions, unlockedWeaponEvolutions: effectivePlan?.unlockedEvolutionIds });
    return base && base.timeLeft !== null && clip.clockOff > 0 ? { ...base, timeLeft: base.timeLeft + clip.clockOff } : base;
  }, [activeClip, effectivePlan?.equippedEvolutions, effectivePlan?.unlockedEvolutionIds, clip.clockOff]);

  const activeIgnition = useMemo(
    () => (activeClip?.snapshot.ignition ? { ...activeClip.snapshot.ignition, id: activeClip.snapshot.ignition.id * 1000 + clip.nonce } : null),
    [activeClip?.snapshot.ignition, clip.nonce],
  );

  const activeClipSelectedSlots = useMemo(() => {
    if (!activeClip || clip.phase !== 'select' || clip.picks <= 0) return undefined;
    const { action, boardBefore, events } = activeClip.snapshot;
    const actionSlots = action?.type === 'MATCH' ? action.cards.slice(0, 3).map(c => boardBefore.findIndex(bc => bc.id === c.id)).filter(i => i >= 0) : [];
    const leadSlots = actionSlots.length > 0 ? actionSlots : events.find(ev => (ev.type === 'hit' || ev.type === 'rainbow' || ev.type === 'surge_hit') && ev.slots?.length)?.slots;
    return leadSlots ? leadSlots.slice(0, clip.picks) : undefined;
  }, [activeClip, clip.phase, clip.picks]);

  const activeClipEmptiedIds = useMemo(() => {
    if (!activeClip || clip.phase !== 'launch') return null;
    if (activeClip.snapshot.replacingIds?.length) return new Set(activeClip.snapshot.replacingIds);
    const lead = activeClip.snapshot.events.find(ev => (ev.type === 'hit' || ev.type === 'rainbow' || ev.type === 'surge_hit') && ev.slots?.length);
    const ids = (lead?.slots ?? []).map(s => activeClip.snapshot.boardBefore[s]?.id).filter((id): id is string => Boolean(id));
    return ids.length > 0 ? new Set(ids) : null;
  }, [activeClip, clip.phase]);

  const activeClipBoardCards = useMemo(
    () => (!activeClip ? [] : clip.phase === 'refill' ? (activeClip.snapshot.boardReplaced ?? activeClip.snapshot.boardAfter ?? activeClip.snapshot.boardBefore) : activeClip.snapshot.boardBefore),
    [activeClip, clip.phase],
  );

  const scoreTiles = useMemo<ResultsScoreTile[]>(
    () => !effectivePlan ? [] : [
      { key: 'dpm', label: 'DMG / MIN', value: effectivePlan.stats.dpm.toLocaleString('en-US'), hot: true, testID: 'reel-stat-dpm' },
      { key: 'time', label: 'CLEAR TIME', value: formatClearTime(effectivePlan.stats.clearMs), testID: 'reel-stat-time' },
      { key: 'peak', label: 'PEAK HIT', value: effectivePlan.stats.biggestHit.toLocaleString('en-US'), testID: 'reel-stat-peak' },
    ],
    [effectivePlan],
  );

  const fallbackWeapons = useMemo(
    () => (effectivePlan ? effectivePlan.build.weapons.map(w => getArmoryWeapon(w.id, effectivePlan.weaponBuilds)).filter((w): w is Weapon => Boolean(w)) : []),
    [effectivePlan],
  );

  const showModeTabs = canShowFullTab && canShowHighlightsTab;
  const stageBorderPx = 2;
  const cardMaxH = Math.floor((winH - insets.top - insets.bottom - 16) * 0.94) - 18;
  const cardInnerW = Math.min(468, winW - Math.max(8, insets.left) - Math.max(8, insets.right)) - 18;
  const reservedChromeH = chromeH.header + (showModeTabs ? chromeH.tabs : 0) + chromeH.ctrl + (statusNote ? chromeH.note : 0) + chromeH.footer + 20;
  const previewScale = Math.min(
    1,
    Math.max(200, cardInnerW - 16 - stageBorderPx * 2) / REEL_W,
    Math.max(160, cardMaxH - reservedChromeH - stageBorderPx * 2) / REEL_H,
  );

  const activeReplayId = (replay?.replayId ?? effectivePlan?.replayId ?? '').trim() || null;
  const handleCopyReplayId = useCallback(async () => {
    if (!activeReplayId) return;
    sfx('click');
    if (await copyToClipboard(activeReplayId)) {
      setCopiedReplayId(true);
      setStatusNote(`Copied Game ID: ${activeReplayId}`);
      if (copyIdTimerRef.current) clearTimeout(copyIdTimerRef.current);
      copyIdTimerRef.current = setTimeout(() => { copyIdTimerRef.current = null; setCopiedReplayId(false); }, 1500);
    }
  }, [activeReplayId]);

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible && Boolean(replayProp || providedPlanProp), { travelY: 28 });
  if (!rendered || (!replay && !effectivePlan)) return null;

  const safeViewerName = safeDisplayNameForViewer(replay?.displayName ?? effectivePlan?.displayName);
  const foeMaxHp = Math.max(1, runState?.foeMaxHp ?? 1);
  const foeHp = Math.max(0, runState?.foeHp ?? 0);
  const progressRatio = timeline && currentFrame ? Math.max(0, Math.min(1, currentFrame.atMs / Math.max(1, timeline.totalMs))) : 0;
  const effectiveLoadout: WardrobeLoadout | null | undefined = replay
    ? socialFrozenWardrobe
    : activeClip?.snapshot.loadout !== undefined ? activeClip.snapshot.loadout : effectivePlan?.loadout;
  const totalSteps = (effectivePlan?.clips.length ?? 0) + 1;
  const activeStep = clip.act === 'highlights' ? clip.idx : (effectivePlan?.clips.length ?? 0);
  const resolvedCloseTestID = closeTestID ?? (mode === 'highlights' && !replay ? 'highlight-reel-close' : 'replay-theater-close');
  const directorLabel = directorExporting ? exportJob.stageLabel || "Director's Cut…" : `Director's Cut · ${directorDuration}s`;

  const sharedStageProps = {
    anchors: controller.anchors, fx: controller.fx, loadoutOverride: effectiveLoadout,
    fighterReaction: controller.fighterReaction, enemyReaction: controller.enemyReaction,
    reducedMotion: controller.reducedMotion, shakeStyle: controller.shakeStyle,
    onInspectWeapon: setInspectedWeapon, leadLandSeq,
  };
  const handleClose = () => { sfx('click'); clearTimers(); stopRecorder(true); onClose(); };

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={handleClose} testID={testID}>
      <View style={[socialStyles.backdrop, safeBackdropPadding(insets, 8, 8)]} pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdropScrim, backdropStyle]} />

        <AnchorsProvider value={controller.anchors} skipFoeJump>
          <Animated.View style={[st.cardOuter, panelStyle]}>
            <CorrugatedFrame framePadding={6} corrugatedDepth={5} innerTone="cream" showStackedPages={false} style={st.cardCorrugated} innerStyle={[st.card, { maxHeight: cardMaxH }]}>
              <View style={st.header} onLayout={onChromeLayout('header')}>
                <PaperTextureLayer tone="cream" opacity={0.22} blendMode="multiply" />
                <View pointerEvents="none" style={st.headerStitch} />
                <Icon name={mode === 'highlights' ? 'delapouite/sparkles' : 'delapouite/eye-target'} size={18} color={PAPER.ink} />
                <View style={socialStyles.flex1Min0}>
                  <Text style={st.eyebrow}>
                    {directorExporting
                      ? `DIRECTOR'S CUT · ${Math.max(5, Math.round(exportJob.progress * 100))}%`
                      : recording ? 'RENDERING 60 FPS HD CLIP…'
                      : mode === 'highlights' ? (replay ? `HIGHLIGHT VIDEO · #${replay.replayId}` : 'HIGHLIGHT REEL')
                      : `REPLAY THEATER · #${replay?.replayId ?? ''}`}
                  </Text>
                  {mode === 'highlights' && effectivePlan ? (
                    <Text style={st.title}>
                      {effectivePlan.clips.length > 0 ? `${effectivePlan.clips.length} Highlight ${effectivePlan.clips.length === 1 ? 'Match' : 'Matches'} + Stats` : 'Animated Battle Stats'}
                    </Text>
                  ) : replay ? (
                    <Text style={st.title} numberOfLines={2}>{safeViewerName} · {replay.stats.dpm.toLocaleString('en-US')} DPM · {formatClearTime(replay.stats.clearMs)}</Text>
                  ) : null}
                </View>
                {activeReplayId && (
                  <TactilePressable testID="replay-theater-copy-id" onPress={handleCopyReplayId} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                    style={[st.copyIdPill, copiedReplayId && st.copyIdPillCopied]} hitSlop={SOCIAL_HIT_SLOP} accessibilityRole="button" accessibilityLabel={copiedReplayId ? 'Copied Game ID' : `Copy Game ID ${activeReplayId}`}>
                    <Icon name={copiedReplayId ? 'lorc/checked-shield' : 'delapouite/ticket'} size={13} color={copiedReplayId ? PAPER.teal : PAPER.ink} noShadow />
                    <Text style={[st.copyIdPillText, copiedReplayId && { color: PAPER.teal }]} numberOfLines={1}>{copiedReplayId ? 'Copied!' : 'Copy ID'}</Text>
                  </TactilePressable>
                )}
                <TactilePressable testID={resolvedCloseTestID} onPress={handleClose} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                  style={st.closeBtn} hitSlop={SOCIAL_HIT_SLOP} accessibilityRole="button" accessibilityLabel="Close replay theater">
                  <Icon name="lorc/cross-mark" size={16} color={PAPER.ink} noShadow />
                </TactilePressable>
              </View>

              {showModeTabs && (
                <View style={st.modeTabBar} testID="replay-theater-mode-tabs" onLayout={onChromeLayout('tabs')}>
                  {([
                    { key: 'full', testID: 'replay-theater-tab-full', icon: 'delapouite/eye-target', label: 'Full Fight' },
                    { key: 'highlights', testID: 'replay-theater-tab-highlights', icon: 'delapouite/sparkles', label: 'Highlight Video (9:16)' },
                  ] as const).map(tab => (
                    <TactilePressable key={tab.key} testID={tab.testID} disabled={busyExporting} onPress={() => switchMode(tab.key)}
                      pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                      style={[st.modeTab, mode === tab.key && st.modeTabActive, busyExporting && st.disabledOpacity]} hitSlop={SOCIAL_HIT_SLOP}
                      accessibilityRole="tab" accessibilityState={{ selected: mode === tab.key }}>
                      <Icon name={tab.icon} size={14} color={mode === tab.key ? COLORS.canvasWhite : INK} />
                      <Text style={[st.modeTabText, mode === tab.key && { color: PAPER.cream }]}>{tab.label}</Text>
                    </TactilePressable>
                  ))}
                </View>
              )}

              <Animated.View style={[socialStyles.shrinkScroll, contentStyle]}>
                {mode === 'full' && replay ? (
                  <>
                    <ScrollView style={socialStyles.shrinkScroll} bounces={false}>
                      {!timeline || !runState ? (
                        <View style={st.emptyStage}>
                          <Icon name="lorc/scroll-unfurled" size={32} color={INK} />
                          <Text style={st.emptyTitle}>No action tape attached to this run</Text>
                          <Text style={st.emptySub}>You can still inspect {safeViewerName}&apos;s build, copy it, or challenge their seed!</Text>
                        </View>
                      ) : (
                        <BattleReplayStage
                          {...sharedStageProps} stageRef={stageContainerRef} fighter={runState.fighter as CharacterName}
                          foeName={runState.foeName} foeIcon={runState.foeIcon} foeTier={runState.foe.tier}
                          biomeId={timeline.biomeId} foeHpBefore={Math.max(foeHp, prevFrame?.state.foeHp ?? foeHp)}
                          foeHpAfter={foeHp} foeMaxHp={foeMaxHp} weapons={runState.weapons}
                          weaponEvolutions={runState.weaponEvolutions} boardCards={runState.board}
                          connections={runState.connections} slotBonus={runState.slotBonus}
                          surgeActive={Boolean(runState.surge?.active)} ignition={runState.lastSetIgnition}
                          previewRun={runState} clockText={formatClearTime(currentFrame!.atMs)}
                          animateAvatars={playing} cardsPaused={!playing} testID="spectator-fx-stage"
                        />
                      )}
                    </ScrollView>

                    {timeline && (
                      <>
                        <View style={st.scrubberWrap}>
                          <Pressable
                            testID="replay-theater-scrubber" onPress={handleScrubPress} style={st.scrubberHitArea}
                            onLayout={e => { if (e.nativeEvent.layout.width > 0) setScrubberW(e.nativeEvent.layout.width); }}
                            accessibilityRole="adjustable" accessibilityLabel="Replay timeline scrubber"
                          >
                            <View style={st.progressTrack}><View style={[st.progressFill, { transform: [{ scaleX: Math.max(0.0001, progressRatio) }] }]} /></View>
                            {resolvedMarkers.map((m, idx) => (
                              <View key={`pin-${m.moveIndex}-${idx}`} pointerEvents="none"
                                style={[st.markerPin, { backgroundColor: MARKER_META[m.kind].bg, transform: [{ translateX: Math.max(0, (m.pct / 100) * scrubberW - 5) }] }]} />
                            ))}
                          </Pressable>

                          {resolvedMarkers.length > 0 && (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.markerChipsRow}>
                              {resolvedMarkers.map((m, idx) => {
                                const meta = MARKER_META[m.kind];
                                return (
                                  <TouchableOpacity key={`marker-${m.moveIndex}-${idx}`} testID={`replay-theater-marker-${idx}`} onPress={() => { sfx('confirm'); jumpToFrame(m.frameIndex, true); }} style={[st.markerChip, { backgroundColor: meta.bg }, clampedFrameIdx === m.frameIndex && st.markerChipActive]} hitSlop={SOCIAL_HIT_SLOP} activeOpacity={0.85}>
                                    <Icon name={meta.icon} size={12} color={meta.color} noShadow />
                                    <Text style={[st.markerChipText, { color: meta.color }]}>{meta.shortLabel} {Math.round(m.damage)}</Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </ScrollView>
                          )}
                        </View>

                        <View style={st.controls}>
                          <View style={st.rowGap5}>
                            <TheaterBtn variant="pill" testID="spectator-play-pause" label={playing ? 'Pause' : 'Play'} onPress={() => { sfx('click'); if (!playing && clampedFrameIdx >= timeline.frames.length - 1) handleRestartFull(); else setPlaying(p => !p); }} />
                            <TheaterBtn variant="pill" testID="spectator-restart" icon="lorc/cycle" accessibilityLabel="Restart replay" onPress={handleRestartFull} />
                            {([0.5, 1, 2] as const).map(s => (
                              <TheaterBtn key={s} variant="pill" testID={`spectator-speed-${s}`} label={`${s}×`} tone={speed === s ? 'active' : 'default'} onPress={() => { sfx('click'); setSpeed(s); }} />
                            ))}
                          </View>
                          <TheaterBtn variant="pill" testID="spectator-jump-peak" icon="lorc/bright-explosion" iconSize={13} label="Best Hit" tone="gold" onPress={handleJumpToPeak} />
                        </View>
                      </>
                    )}
                  </>
                ) : effectivePlan ? (
                  <View style={st.highlightsOuter}>
                    <View
                      style={[
                        st.stageViewport,
                        {
                          width: Math.round(REEL_W * previewScale) + stageBorderPx * 2,
                          height: Math.round(REEL_H * previewScale) + stageBorderPx * 2,
                        },
                      ]}
                    >
                      <View style={[st.scaleWrap, previewScale < 0.999 && { transform: [{ scale: previewScale }] }]}>
                        <View ref={reelStageRef} collapsable={false} testID="highlight-reel-stage" style={st.reelCanvas}>
                          <Animated.View style={[st.reelBody, actFadeStyle]}>
                            {clip.act === 'highlights' && activeClip ? (
                              <View style={st.actWrap} testID="highlight-reel-act-highlights">
                                <View style={st.act1Masthead}>
                                  <View style={st.stepTrack}>
                                    {Array.from({ length: totalSteps }).map((_, i) => (
                                      <View key={i} style={[st.stepSeg, i < activeStep && { backgroundColor: COLORS.logicTeal }, i === activeStep && { backgroundColor: COLORS.actionYellow }]} />
                                    ))}
                                  </View>
                                  <View style={st.act1TopRow}>
                                    <Text style={st.act1Eyebrow} numberOfLines={1}>{effectivePlan.bannerText}</Text>
                                    <View style={st.act1MastheadBadges} testID="replay-stage-highlight-badge">
                                      <View style={[st.act1HighlightPill, activeClip.role === 'clincher' && st.act1HighlightPillClincher]}>
                                        <Text style={[st.act1HighlightText, activeClip.role === 'clincher' && { color: COLORS.actionYellow }]} numberOfLines={1}>
                                          {activeClip.badge} · {Math.round(activeClip.damage)} DMG
                                        </Text>
                                      </View>
                                      <View style={st.clipCountPill}><Text style={st.clipCountText} numberOfLines={1}>{activeClip.clipNumber}/{activeClip.totalClips}</Text></View>
                                    </View>
                                  </View>
                                </View>

                                <BattleReplayStage
                                  {...sharedStageProps} shakeStyle={undefined} fighter={activeClip.snapshot.fighter} foeName={activeClip.snapshot.foeName}
                                  foeIcon={activeClip.snapshot.foeIcon} foeTier={activeClip.snapshot.foeTier ?? effectivePlan.foeTier}
                                  biomeId={activeClip.snapshot.biomeId ?? effectivePlan.biomeId}
                                  foeHpBefore={activeClip.snapshot.foeHpBefore} foeHpAfter={activeClip.snapshot.foeHpAfter}
                                  foeMaxHp={activeClip.snapshot.foeMaxHp} weapons={activeClip.snapshot.weapons}
                                  weaponEvolutions={activeClip.snapshot.weaponEvolutions} boardCards={activeClipBoardCards}
                                  emptiedCardIds={activeClipEmptiedIds} selectedSlots={activeClipSelectedSlots}
                                  connections={activeClip.snapshot.connections} slotBonus={activeClip.snapshot.slotBonus}
                                  surgeActive={Boolean(activeClip.snapshot.surge?.active)} ignition={activeIgnition}
                                  previewRun={previewRun} highlightBadge={null} animateAvatars cardsPaused={false}
                                  compact playNonce={clip.nonce} style={socialStyles.flex1} testID="highlight-reel-battle-stage"
                                />
                              </View>
                            ) : (
                              <View style={st.actWrap} testID="highlight-reel-act-summary">
                                <BattleResultsHeroBand
                                  won={effectivePlan.won} sunburstStars={effectivePlan.mode === 'adventure' ? effectivePlan.stars : effectivePlan.won ? 3 : 0}
                                  reduced={controller.reducedMotion} bannerText={effectivePlan.bannerText}
                                  title={effectivePlan.title} titleCompact reelCompact subtitle={effectivePlan.subtitle}
                                  matchup={{
                                    fighter: effectivePlan.fighter, health: 3, maxHealth: 3, won: effectivePlan.won, cheer: effectivePlan.won,
                                    stars: effectivePlan.stars, loadoutOverride: effectiveLoadout ?? undefined,
                                    foe: { name: effectivePlan.foeName, icon: effectivePlan.foeIcon, tier: effectivePlan.foeTier },
                                    foeKnockedOut: effectivePlan.won, koTagText: 'K.O.!',
                                  }}
                                >
                                  {effectivePlan.mode === 'adventure' && effectivePlan.stars > 0 && (
                                    <StarRow stars={Math.min(5, effectivePlan.stars)} max={Math.min(5, Math.max(1, effectivePlan.stars))} size={18} />
                                  )}
                                  <BattleResultsScoreStrip tiles={scoreTiles} delayStartMs={STAGGER.item} reduced={controller.reducedMotion} testID="reel-score-strip" />
                                </BattleResultsHeroBand>

                                <View style={st.act2GraphWrap}>
                                  {effectivePlan.damageStory ? (
                                    <BattleDamageStory
                                      key={`reel-story-${clip.nonce}`} story={effectivePlan.damageStory}
                                      title={effectivePlan.damageStory.xAxisMode === 'floors' ? 'CLIMB BREAKDOWN' : 'DAMAGE & BUILD'}
                                      weaponBuilds={effectivePlan.weaponBuilds} equippedEvolutions={effectivePlan.equippedEvolutions}
                                      unlockedEvolutionIds={effectivePlan.unlockedEvolutionIds} allEvolutionsUnlocked={effectivePlan.allEvolutionsUnlocked}
                                      startDelayMs={MS.feedback} active reduced={controller.reducedMotion} defaultExpanded reelMode testID="highlight-reel-damage-story"
                                    />
                                  ) : fallbackWeapons.length > 0 ? (
                                    <View style={st.fallbackBuildBox}>
                                      <Text style={st.fallbackBuildTitle}>BUILD LOADOUT</Text>
                                      <GearBelt weapons={fallbackWeapons} evolutions={[]} width={320} onInspect={setInspectedWeapon} />
                                    </View>
                                  ) : null}
                                </View>
                              </View>
                            )}
                          </Animated.View>

                          <View style={st.reelFooter}>
                            <Text style={st.reelBrand} numberOfLines={1}>TRIOEVO</Text>
                            <Text style={st.reelFooterCode} numberOfLines={1}>{effectivePlan.replayId ? `REPLAY #${effectivePlan.replayId}` : 'CAN YOU BEAT THIS RUN?'}</Text>
                          </View>
                        </View>
                      </View>
                    </View>

                    <View style={st.highlightsChrome} onLayout={onChromeLayout('ctrl')}>
                      {exportJob && (
                        <ExportProgressBar
                          progress={exportJob.progress}
                          director={directorExporting}
                          indeterminate={exportJob.indeterminate}
                          stageLabel={exportJob.stageLabel}
                        />
                      )}

                      <View style={st.reelControlsRow}>
                        {effectivePlan.clips.length > 0 && (
                          <TheaterBtn
                            variant="pill" testID="highlight-reel-tab-highlights" icon="lorc/bright-explosion" iconSize={13}
                            label={`Highlights (${effectivePlan.clips.length})`} tone={clip.act === 'highlights' ? 'active' : 'default'}
                            disabled={busyExporting}
                            onPress={() => { if (!busyExporting) { sfx('click'); beginReelPlayback(false); } }}
                          />
                        )}
                        <TheaterBtn
                          variant="pill" testID="highlight-reel-tab-summary" icon="delapouite/chart" iconSize={13}
                          label="Graphs & Build" tone={clip.act === 'summary' ? 'active' : 'default'} disabled={busyExporting}
                          onPress={() => { if (!busyExporting) { sfx('click'); clearTimers(); fxClock.slow = 1; setClip(p => ({ ...p, act: 'summary', nonce: p.nonce + 1 })); } }}
                        />
                        <TheaterBtn
                          variant="pill" testID="highlight-reel-replay" icon="lorc/cycle" iconSize={13}
                          label={canRenderServerVideo ? 'Replay' : 'Play Highlights'} disabled={busyExporting}
                          onPress={() => { sfx('click'); beginReelPlayback(false); }}
                        />
                      </View>

                      {canRenderServerVideo ? (
                        <View style={st.formatRow} testID="clip-format-picker">
                          {([{ fmt: 'vertical' as const, label: '9:16 Reels / TikTok' }, { fmt: 'match' as const, label: 'Match Screen' }]).map(({ fmt, label }) => (
                            <TouchableOpacity key={fmt} testID={`clip-format-${fmt}`} disabled={busyExporting} onPress={() => { sfx('click'); setClipFormat(fmt); }} style={[st.miniPill, clipFormat === fmt && st.modeTabActive, busyExporting && st.disabledOpacity]} activeOpacity={0.85}>
                              <Text style={[st.miniPillText, clipFormat === fmt && { color: PAPER.gold }]}>{label}</Text>
                            </TouchableOpacity>
                          ))}
                          <DirectorDurationPicker value={directorDuration} disabled={busyExporting} prefix="director-duration" onChange={setDirectorDuration} />
                        </View>
                      ) : (
                        <Text style={st.capabilityNote} testID="replay-theater-capability-note">
                          {effectiveReplayBundle && !isPlatformVideoSupported
                            ? "60 FPS & Director's Cut MP4 downloads are available on Web — tap Share Link to share this replay!"
                            : `Full 60 FPS video export requires a recorded fight tape — share the interactive replay link${capability.canCaptureDomPng ? ' or save a Card PNG instead.' : ' instead.'}`}
                        </Text>
                      )}
                    </View>
                  </View>
                ) : null}

                {mode === 'full' && directorExporting && <ExportProgressBar progress={exportJob.progress} director fullMode />}
                {statusNote ? <Text style={st.statusNote} testID="highlight-reel-status" onLayout={onChromeLayout('note')}>{statusNote}</Text> : null}

                <View style={[st.footerWrap, st.footerActions, !replay && st.footerActionsCentered]} onLayout={onChromeLayout('footer')}>
                  {mode === 'highlights' && effectivePlan && canRenderServerVideo && (
                    <>
                      <TheaterBtn testID="highlight-reel-save-video" icon="delapouite/sparkles" label={recording ? 'Rendering 60fps…' : 'Save 60fps Video'} tone="gold" disabled={busyExporting} onPress={() => { sfx('confirm'); void exportServerClip(clipFormat); }} />
                      <TheaterBtn testID="highlight-reel-directors-cut" icon="delapouite/theater" label={directorLabel} tone="director" disabled={busyExporting} onPress={() => { sfx('confirm'); void exportDirectorsCut(directorDuration); }} />
                    </>
                  )}
                  {mode === 'highlights' && effectivePlan && !canRenderServerVideo && capability.canCaptureDomPng && (
                    <TheaterBtn testID="replay-theater-save-png" icon="delapouite/post-stamp" label={savingPng ? 'Saving…' : 'Save Card PNG'} tone="gold" disabled={savingPng} onPress={() => void handleSaveCardPng()} />
                  )}
                  {mode === 'full' && replay && (onSaveVideo || canShowHighlightsTab) && (
                    <TheaterBtn
                      testID="spectator-save-video" icon="delapouite/sparkles"
                      label={savingVideo ? `Saving ${Math.round(videoProgress * 100)}%…` : canRenderServerVideo ? 'Save 60fps Video' : 'Highlight Reel'}
                      disabled={savingVideo || busyExporting}
                      onPress={() => (onSaveVideo ? onSaveVideo({ replay, stageRef: stageContainerRef, jumpToPeak: handleJumpToPeak }) : switchMode('highlights', canRenderServerVideo))}
                    />
                  )}
                  {mode === 'full' && replay && canRenderServerVideo && (
                    <View style={st.rowGap5}>
                      <TheaterBtn testID="spectator-directors-cut" icon="delapouite/theater" label={directorLabel} tone="director" disabled={savingVideo || busyExporting} onPress={() => { sfx('confirm'); void exportDirectorsCut(directorDuration); }} />
                      <DirectorDurationPicker value={directorDuration} disabled={savingVideo || busyExporting} prefix="spectator-director-duration" onChange={setDirectorDuration} />
                    </View>
                  )}
                  <TheaterBtn testID="replay-theater-share-link" icon="lorc/return-arrow" label={sharingLink ? 'Sharing…' : 'Share Link'} disabled={sharingLink} onPress={() => void handleShareLink()} />
                  {onCopyBuild && replay && replay.mode === 'adventure' && (
                    <TheaterBtn testID="spectator-copy-build" icon="lorc/belt-buckles" label="Copy Build" onPress={() => onCopyBuild(replay)} />
                  )}
                  {onChallenge && replay && (
                    <TheaterBtn testID="spectator-challenge" icon="lorc/crossed-swords" label={`Challenge ${safeViewerName}`} tone="gold" onPress={() => onChallenge(replay)} />
                  )}
                </View>
              </Animated.View>
            </CorrugatedFrame>
          </Animated.View>
        </AnchorsProvider>
      </View>

      <WeaponExplainerModal
        visible={Boolean(inspectedWeapon)}
        weapon={inspectedWeapon ? (getArmoryWeapon(inspectedWeapon.id) ?? inspectedWeapon) : null}
        build={inspectedWeapon ? (runState?.weaponBuilds?.[inspectedWeapon.id] ?? effectivePlan?.weaponBuilds?.[inspectedWeapon.id]) : undefined}
        equippedEvolutionId={inspectedWeapon ? (runState?.equippedEvolutions?.[inspectedWeapon.id] ?? effectivePlan?.equippedEvolutions?.[inspectedWeapon.id] ?? null) : null}
        unlockedEvolutionIds={runState?.unlockedWeaponEvolutions ?? effectivePlan?.unlockedEvolutionIds}
        evolutionUnlockContext={(replay?.mode ?? effectivePlan?.mode) === 'summit' ? 'summit' : 'adventure'}
        insets={insets} closeTestID="replay-theater-explainer-close" onClose={() => setInspectedWeapon(null)}
      />
    </MotionModal>
  );
};

const st = StyleSheet.create({
  backdropScrim: { backgroundColor: 'rgba(24, 18, 14, 0.8)' },
  cardOuter: { width: '100%', maxWidth: 468, flexShrink: 1 },
  cardCorrugated: { width: '100%', flexShrink: 1 },
  card: { width: '100%', flexShrink: 1, backgroundColor: PAPER.cream, overflow: 'hidden' },
  header: { position: 'relative', flexDirection: 'row', alignItems: 'center', flexShrink: 0, gap: 8, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: PAPER.gold, borderBottomWidth: 2, borderColor: PAPER.kraftDark, overflow: 'hidden' },
  headerStitch: { position: 'absolute', left: 4, right: 4, bottom: 3, height: 0, borderBottomWidth: 1.2, borderStyle: 'dashed', borderColor: 'rgba(92, 61, 20, 0.42)' },
  eyebrow: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.9, color: PAPER.inkMuted },
  title: { fontSize: 14, lineHeight: 18, fontWeight: '900', color: PAPER.ink, flexShrink: 1 },
  copyIdPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream },
  copyIdPillCopied: { backgroundColor: '#D4F0EC', borderColor: PAPER.teal },
  copyIdPillText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  closeBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream, alignItems: 'center', justifyContent: 'center' },
  modeTabBar: { flexDirection: 'row', flexShrink: 0, gap: 6, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: PAPER.creamDeep, borderBottomWidth: 1.5, borderColor: PAPER.kraftDark },
  modeTab: { flex: 1, minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream },
  modeTabActive: { backgroundColor: PAPER.ink, borderColor: '#1B140F' },
  modeTabText: { fontSize: 12, fontWeight: '900', color: PAPER.ink },
  emptyStage: { padding: 28, alignItems: 'center', gap: 8, backgroundColor: PAPER.creamDeep },
  emptyTitle: { fontSize: 15, fontWeight: '900', color: PAPER.ink },
  emptySub: { fontSize: 12.5, color: PAPER.inkMuted, textAlign: 'center' },
  scrubberWrap: { backgroundColor: PAPER.creamDeep, borderTopWidth: 1.5, borderColor: PAPER.kraftDark, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 4, gap: 4 },
  scrubberHitArea: { position: 'relative', justifyContent: 'center', height: 22 },
  progressTrack: { height: 7, borderRadius: 4, backgroundColor: PAPER.kraftLight, overflow: 'hidden', borderWidth: 1.5, borderColor: PAPER.kraftDark },
  progressFill: { width: '100%', height: '100%', backgroundColor: PAPER.teal, transformOrigin: 'left center' },
  markerPin: { position: 'absolute', left: 0, top: 4, width: 10, height: 14, borderRadius: 3, borderWidth: 1.5, borderColor: PAPER.ink },
  markerChipsRow: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
  markerChip: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.ink },
  markerChipActive: { borderWidth: 2.5 },
  markerChipText: { fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 8, backgroundColor: PAPER.creamDeep, borderTopWidth: 1, borderColor: PAPER.kraftLight, gap: 6 },
  rowGap5: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pillBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 34, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream },
  pillBtnText: { fontSize: 11.5, fontWeight: '900', color: PAPER.ink },
  toneTeal: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  toneGold: { backgroundColor: PAPER.gold, borderColor: PAPER.goldDark },
  highlightsOuter: { alignItems: 'center', backgroundColor: PAPER.cream, flexShrink: 1, minHeight: 0 },
  highlightsChrome: { alignSelf: 'stretch', flexShrink: 0 },
  stageViewport: { alignItems: 'center', justifyContent: 'center', marginVertical: 6, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: PAPER.ink, backgroundColor: '#1C1917' },
  scaleWrap: { width: REEL_W, height: REEL_H, alignItems: 'center', justifyContent: 'center' },
  reelCanvas: { width: REEL_W, height: REEL_H, backgroundColor: COLORS.paperBeige, overflow: 'hidden', justifyContent: 'space-between' },
  reelBody: { flex: 1, minHeight: 0 },
  actWrap: { flex: 1, minHeight: 0, backgroundColor: COLORS.paperBeige },
  act1Masthead: { backgroundColor: '#1C1917', paddingHorizontal: 8, paddingVertical: 3, borderBottomWidth: 1.5, borderColor: '#F5B800', gap: 2.5 },
  act1TopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  act1Eyebrow: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7, color: COLORS.actionYellow, flex: 1, minWidth: 0 },
  act1MastheadBadges: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  act1HighlightPill: { backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(253,224,71,0.55)', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  act1HighlightPillClincher: { backgroundColor: '#9F1239', borderColor: COLORS.actionYellow },
  act1HighlightText: { fontSize: 9, fontWeight: '900', color: COLORS.canvasWhite },
  clipCountPill: { backgroundColor: '#F5B800', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  clipCountText: { fontSize: 9.5, fontWeight: '900', color: INK },
  stepTrack: { flexDirection: 'row', gap: 3 },
  stepSeg: { flex: 1, height: 2.5, borderRadius: 1.5, backgroundColor: 'rgba(255,255,255,0.22)' },
  act2GraphWrap: { flex: 1, minHeight: 0, paddingHorizontal: 10, paddingVertical: 8 },
  fallbackBuildBox: { backgroundColor: COLORS.canvasWhite, borderRadius: 12, borderWidth: 2, borderColor: INK, padding: 10, gap: 8, alignItems: 'center' },
  fallbackBuildTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 1, color: INK },
  reelFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 3, backgroundColor: '#1C1917', borderTopWidth: 1.5, borderColor: '#F5B800' },
  reelBrand: { fontSize: 9.5, fontWeight: '900', letterSpacing: 1.3, color: COLORS.actionYellow, flexShrink: 1 },
  reelFooterCode: { fontSize: 9.5, fontWeight: '800', color: '#E7E0D5', flexShrink: 1 },
  recordProgressWrap: { alignSelf: 'stretch', paddingHorizontal: 12, paddingBottom: 6 },
  recordProgressTrack: { height: 6, borderRadius: 3, backgroundColor: PAPER.kraftLight, borderWidth: 1, borderColor: PAPER.kraftDark, overflow: 'hidden' },
  recordProgressFill: { width: '100%', height: '100%', backgroundColor: PAPER.crimson, transformOrigin: 'left center' },
  indeterminateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 2 },
  indeterminateLabel: { fontSize: 11, fontWeight: '800', color: PAPER.ink, flexShrink: 1 },
  fullModeProgressWrap: { alignSelf: 'stretch', paddingHorizontal: 12, paddingVertical: 5, backgroundColor: PAPER.creamDeep, borderTopWidth: 1, borderColor: PAPER.kraftLight },
  reelControlsRow: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 7, backgroundColor: PAPER.creamDeep, borderTopWidth: 1.5, borderColor: PAPER.kraftDark },
  capabilityNote: { alignSelf: 'stretch', paddingHorizontal: 12, paddingBottom: 6, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, textAlign: 'center', backgroundColor: PAPER.creamDeep },
  statusNote: { alignSelf: 'stretch', flexShrink: 0, paddingHorizontal: 12, paddingVertical: 5, fontSize: 11.5, fontWeight: '800', color: PAPER.teal, textAlign: 'center', backgroundColor: PAPER.cream, borderTopWidth: 1, borderColor: PAPER.kraftLight },
  footerWrap: { flexShrink: 0, backgroundColor: PAPER.cream, borderTopWidth: 1.5, borderColor: PAPER.kraftDark },
  footerActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 7 },
  footerActionsCentered: { justifyContent: 'center' },
  footerBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4.5, minHeight: 34, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream },
  footerBtnText: { fontSize: 11.5, fontWeight: '900', color: PAPER.ink },
  disabledOpacity: { opacity: 0.55 },
  formatRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 4, paddingHorizontal: 6, paddingBottom: 4 },
  miniPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream },
  miniPillText: { fontSize: 10.5, fontWeight: '800', color: PAPER.ink },
  directorDurationGroup: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingLeft: 4 },
});

export default ReplayTheaterModal;
