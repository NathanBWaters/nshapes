/**
 * Unified Replay Theater, Highlight Reel & Video Exporter (`ReplayTheaterModal`).
 *
 * Replaces the fragmented 2-modal Spectator -> Highlight jump with ONE cohesive
 * `MotionModal` powered strictly by Wave 1 shared primitives:
 *   - Single-pass deterministic replay (`parseSocialReplayBundle` + `buildReplayTimeline`)
 *   - Shared live-audio & creature-reaction controller (`useReplayStageController`)
 *   - Live-fidelity `BattleReplayStage` (StageBackdrop, FighterBuildAura, Dopamine Max VFX,
 *     live reactions, screen shake, frozen wardrobe `loadoutOverride`)
 *   - Seamless Tab 1 (`Full Fight`) <-> Tab 2 (`Highlight Video (9:16)`)
 *   - Clickable Peak / Evolution / Clincher highlight markers on a scrubbable timeline
 *   - Real DOM + live `<canvas>` composited video export (`startLiveElementVideoRecording` +
 *     `handle.refreshAssets()` on clip/act change) with honest capability UX via
 *     `getVideoCaptureCapability()`
 *   - Unified action bar: Save Video / Share Link / Save Card PNG / Copy Build / Challenge
 *   - Tappable `GearBelt` reusing the single `WeaponExplainer.tsx` card.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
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
import { EASE, MS } from '@/utils/motion';
import { band, sfx } from '@/audio';
import { DEFAULT_SHARE_BASE_URL } from '@/adventure/dailySeed';
import { getArmoryWeapon } from '@/adventure/data/armory';
import {
  buildPreviewRunState,
  buildReplayTimeline,
  parseSocialReplayBundle,
  type ReplayTimelineFrame,
} from '@/adventure/engine/replay';
import { AnchorsProvider, GearBelt, fxClock } from '@/adventure/fx';
import {
  useReplayPlaybackInterval,
  useReplayStageController,
} from '@/adventure/fx/useReplayStageController';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import BattleReplayStage from '@/adventure/components/BattleReplayStage';
import {
  BattleResultsHeroBand,
  BattleResultsScoreStrip,
  type ResultsScoreTile,
} from '@/adventure/components/BattleResultsChrome';
import { INK, StarRow } from '@/adventure/components/ui';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import {
  buildHighlightReelFromFight,
  resolveClipPickSchedule,
  type HighlightMarker,
  type HighlightMarkerKind,
  type HighlightReelPlan,
} from '../highlightReel';
import { playSelect } from '@/utils/sounds';
import { safeDisplayNameForViewer } from '../moderation';
import {
  formatClearTime,
  resolveFrozenWardrobe,
  type SocialReplayResponse,
} from '../protocol';
import { captureElementPngBlob, shareRunResult } from '../share';
import { renderAndDeliverServerClip } from '../clipRenderClient';
import { resolveClipViewport, type ClipRenderFormat } from '../clipRenderProtocol';
import {
  DIRECTOR_DURATIONS,
  type DirectorDurationSec,
} from '@/director/protocol';
import {
  formatDirectorStageLabel,
  renderAndDeliverDirectorsCut,
} from '../directorClient';
import {
  getVideoCaptureCapability,
  isOnDeviceVideoCaptureSupported,
  type HighlightVideoResult,
  type VideoCaptureCapability,
} from '../videoCapture';

export type ReplayTheaterMode = 'full' | 'highlights';
export type ReplayPlaybackSpeed = 0.5 | 1 | 2;
export type HighlightReelAct = 'highlights' | 'summary';

export interface ReplayTheaterModalProps {
  visible: boolean;
  /** Full social replay (from Leaderboards, Rival Card, or `?replay=` deep link). */
  replay?: SocialReplayResponse | null;
  /** Precomputed highlight reel plan (e.g. post-fight from `LevelResults` / `SpireEndScreen`). */
  plan?: HighlightReelPlan | null;
  /** Which tab to open initially (`'full'` or `'highlights'`). */
  initialMode?: ReplayTheaterMode;
  /** Automatically begin recording when opening in Highlights mode (if supported). */
  autoRecord?: boolean;
  serverBaseUrl?: string | null;
  onClose: () => void;
  onCopyBuild?: (replay: SocialReplayResponse) => void;
  onChallenge?: (replay: SocialReplayResponse) => void;
  onShareStatus?: (message: string) => void;
  onVideoExported?: (result: HighlightVideoResult) => void;
  /** Optional legacy callback for `SpectatorReplayModal` callers overriding Save Video behavior. */
  onSaveVideo?: (params: {
    replay: SocialReplayResponse;
    stageRef: React.RefObject<View | null>;
    jumpToPeak: () => void;
  }) => void;
  savingVideo?: boolean;
  videoProgress?: number;
  closeTestID?: string;
  testID?: string;
}

const REEL_W = 360;
const REEL_H = 640;
const EMPTY_WARDROBE_LOADOUT: WardrobeLoadout = createEmptyLoadout();
const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;

interface ResolvedTimelineMarker extends HighlightMarker {
  frameIndex: number;
  pct: number;
}

function markerStyleMeta(kind: HighlightMarkerKind): {
  icon: IconName;
  color: string;
  bg: string;
  shortLabel: string;
} {
  switch (kind) {
    case 'peak':
      return {
        icon: 'lorc/bright-explosion',
        color: INK,
        bg: COLORS.actionYellow,
        shortLabel: 'Peak',
      };
    case 'evo':
      return {
        icon: 'delapouite/sparkles',
        color: COLORS.canvasWhite,
        bg: '#7C3AED',
        shortLabel: 'Evo',
      };
    case 'clincher':
      return {
        icon: 'lorc/crown',
        color: COLORS.actionYellow,
        bg: INK,
        shortLabel: 'KO',
      };
    default:
      return {
        icon: 'lorc/lightning-arc',
        color: COLORS.canvasWhite,
        bg: COLORS.logicTeal,
        shortLabel: 'Combo',
      };
  }
}

async function deliverPngBlob(blob: Blob, fileName: string): Promise<string> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav && typeof nav.share === 'function' && typeof File !== 'undefined' && typeof nav.canShare === 'function') {
    try {
      const file = new File([blob], fileName, { type: 'image/png' });
      if (nav.canShare({ files: [file] })) {
        await nav.share({
          title: 'TrioEvo Highlight Card',
          text: 'Check out this TrioEvo run!',
          files: [file],
        });
        return 'Shared highlight card PNG!';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'PNG share cancelled.';
      }
    }
  }
  if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return `Saved ${fileName}!`;
  }
  return 'Card snapshot ready.';
}

const ReplayTheaterModal: React.FC<ReplayTheaterModalProps> = ({
  visible,
  replay = null,
  plan: providedPlan = null,
  initialMode,
  autoRecord = false,
  serverBaseUrl,
  onClose,
  onCopyBuild,
  onChallenge,
  onShareStatus,
  onVideoExported,
  onSaveVideo,
  savingVideo = false,
  videoProgress = 0,
  closeTestID,
  testID = 'replay-theater-modal',
}) => {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();

  // ── 1. Single-pass replay parse + timeline + highlight plan ───────────────
  const parsedBundle = useMemo(() => (replay ? parseSocialReplayBundle(replay) : null), [replay]);

  // Frozen cosmetics for social replays: NEVER undefined so viewer's local wardrobe never leaks
  const socialFrozenWardrobe = useMemo<WardrobeLoadout | null>(() => {
    if (!replay) return null;
    if (replay.appearance?.wardrobe) {
      return resolveFrozenWardrobe(replay.appearance) as WardrobeLoadout;
    }
    if (parsedBundle?.frozenWardrobe) {
      return parsedBundle.frozenWardrobe;
    }
    return EMPTY_WARDROBE_LOADOUT;
  }, [replay, parsedBundle]);

  const timeline = useMemo(() => {
    if (!parsedBundle) return null;
    try {
      return buildReplayTimeline(parsedBundle.level, parsedBundle.save, parsedBundle.recording, {
        loadout: socialFrozenWardrobe,
      });
    } catch {
      return null;
    }
  }, [parsedBundle, socialFrozenWardrobe]);

  const effectivePlan = useMemo<HighlightReelPlan | null>(() => {
    if (providedPlan) return providedPlan;
    if (!replay) return null;
    return buildHighlightReelFromFight({
      displayName: safeDisplayNameForViewer(replay.displayName),
      mode: replay.mode,
      level: parsedBundle?.level ?? null,
      run: timeline?.finalState ?? null,
      startSave: parsedBundle?.save ?? null,
      recording: parsedBundle?.recording ?? null,
      precomputedSnapshots: timeline?.snapshotsByMoveIndex ?? null,
      loadout: socialFrozenWardrobe,
      replayId: replay.replayId,
      stars: replay.stats.stars,
      won: replay.stats.victory,
      stats: replay.stats,
      build: replay.build,
      allEvolutionsUnlocked: replay.mode === 'summit',
    });
  }, [providedPlan, replay, parsedBundle, timeline, socialFrozenWardrobe]);

  const canShowFullTab = Boolean(replay);
  const canShowHighlightsTab = Boolean(effectivePlan);
  const resolvedInitialMode: ReplayTheaterMode =
    initialMode ?? (replay ? 'full' : 'highlights');

  // ── 2. Theater state ──────────────────────────────────────────────────────
  const [mode, setMode] = useState<ReplayTheaterMode>(resolvedInitialMode);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<ReplayPlaybackSpeed>(1);
  const [frameIdx, setFrameIdx] = useState(0);
  const frameIdxRef = useRef(0);
  const clockMsRef = useRef(0);
  const [scrubberW, setScrubberW] = useState(280);
  const [inspectedWeapon, setInspectedWeapon] = useState<Weapon | null>(null);

  // Highlight Video (9:16) state
  const [act, setAct] = useState<HighlightReelAct>('highlights');
  const [clipIdx, setClipIdx] = useState(0);
  const [clipPhase, setClipPhase] = useState<'select' | 'launch' | 'refill'>('select');
  const [revealedPickCount, setRevealedPickCount] = useState(0);
  const [previewClockOffsetSec, setPreviewClockOffsetSec] = useState(0);
  const [playNonce, setPlayNonce] = useState(0);
  const [leadLandSeq, setLeadLandSeq] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recordingProgress, setRecordingProgress] = useState(0);
  const [clipFormat, setClipFormat] = useState<ClipRenderFormat>('vertical');
  const [directorDuration, setDirectorDuration] = useState<DirectorDurationSec>(60);
  const [directorExporting, setDirectorExporting] = useState(false);
  const [directorProgress, setDirectorProgress] = useState(0);
  const [directorStageLabel, setDirectorStageLabel] = useState<string>('');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [savingPng, setSavingPng] = useState(false);
  const [sharingLink, setSharingLink] = useState(false);

  // Dynamic chrome measurements so the 9:16 stage always fits above Act tabs + Save/Share bar
  const [headerH, setHeaderH] = useState(60);
  const [modeTabsH, setModeTabsH] = useState(64);
  const [highlightsControlsH, setHighlightsControlsH] = useState(56);
  const [statusNoteH, setStatusNoteH] = useState(28);
  const [footerH, setFooterH] = useState(54);

  // Honest browser video/PNG capability state
  const [capability, setCapability] = useState<VideoCaptureCapability>(() => {
    const syncCapable = isOnDeviceVideoCaptureSupported();
    return {
      canRecordVideo: syncCapable,
      canCaptureDomPng: Platform.OS === 'web',
      mimeType: null,
    };
  });

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void getVideoCaptureCapability().then(cap => {
      if (!cancelled) setCapability(cap);
    });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const stageContainerRef = useRef<View | null>(null);
  const reelStageRef = useRef<View | null>(null);
  const serverAbortRef = useRef<AbortController | null>(null);
  const directorAbortRef = useRef<AbortController | null>(null);
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const recordingRef = useRef(false);
  const directorExportingRef = useRef(false);
  const autoStartedKeyRef = useRef<string | null>(null);
  const onVideoExportedRef = useRef(onVideoExported);
  onVideoExportedRef.current = onVideoExported;
  const onShareStatusRef = useRef(onShareStatus);
  onShareStatusRef.current = onShareStatus;

  // Derived active frames & clips
  const clampedFrameIdx = timeline
    ? Math.max(0, Math.min(frameIdx, timeline.frames.length - 1))
    : 0;
  const currentFrame = timeline?.frames[clampedFrameIdx] ?? null;
  const prevFrame = clampedFrameIdx > 0 ? timeline?.frames[clampedFrameIdx - 1] ?? null : null;
  const runState = currentFrame?.state ?? null;

  const activeClip =
    effectivePlan && effectivePlan.clips.length > 0
      ? effectivePlan.clips[Math.min(clipIdx, effectivePlan.clips.length - 1)]
      : null;

  const activeFighter: CharacterName =
    mode === 'highlights'
      ? (activeClip?.snapshot.fighter ?? effectivePlan?.fighter ?? 'Orange Tabby')
      : ((runState?.fighter ?? replay?.fighter ?? 'Orange Tabby') as CharacterName);

  const activeWeaponIds = useMemo(() => {
    if (mode === 'highlights') {
      return activeClip?.snapshot.weapons.map(w => w.id) ?? [];
    }
    return runState?.weapons.map(w => w.id) ?? [];
  }, [mode, activeClip, runState]);

  const activeCombo =
    mode === 'highlights'
      ? (activeClip?.snapshot.entry.set?.combo ?? 0)
      : (runState?.combo ?? 0);

  const activeClockSpeed =
    mode === 'highlights'
      ? (act === 'highlights' ? (activeClip?.speed ?? 1) : 1)
      : speed;

  // ── 3. Shared Live-Audio & Creature-Reaction Stage Controller ─────────────
  const handleReplayBeatLand = useCallback((beat: { lead?: boolean }) => {
    if (beat.lead) {
      setLeadLandSeq(s => s + 1);
    }
  }, []);

  const controller = useReplayStageController({
    active: visible && Boolean(replay || effectivePlan),
    speed: activeClockSpeed,
    audioEnabled: true,
    fighter: activeFighter,
    weaponIds: activeWeaponIds,
    combo: activeCombo,
    stageWidth: mode === 'highlights' ? REEL_W : 360,
    onLand: handleReplayBeatLand,
  });

  const playEventsRef = useRef(controller.playEvents);
  playEventsRef.current = controller.playEvents;
  const resetControllerRef = useRef(controller.reset);
  resetControllerRef.current = controller.reset;
  const setPlaybackSpeedRef = useRef(controller.setPlaybackSpeed);
  setPlaybackSpeedRef.current = controller.setPlaybackSpeed;
  const anchorsMeasureRef = useRef(controller.anchors.measure);
  anchorsMeasureRef.current = controller.anchors.measure;

  // ── 4. Timer & recorder lifecycle helpers ─────────────────────────────────
  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  const stopRecorder = useCallback((cancelOnly: boolean) => {
    if (progressTimerRef.current) {
      clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    const ctrl = serverAbortRef.current;
    serverAbortRef.current = null;
    if (cancelOnly && ctrl) {
      ctrl.abort();
    }
    const dirCtrl = directorAbortRef.current;
    directorAbortRef.current = null;
    if (cancelOnly && dirCtrl) {
      dirCtrl.abort();
    }
    recordingRef.current = false;
    directorExportingRef.current = false;
    setRecording(false);
    setDirectorExporting(false);
    setDirectorStageLabel('');
    return null;
  }, []);

  // Reset modal mode & playback state when a new replay/plan opens
  const sessionKey = `${replay?.replayId ?? ''}:${providedPlan ? 'plan' : 'replay'}:${resolvedInitialMode}`;
  useEffect(() => {
    if (!visible) {
      autoStartedKeyRef.current = null;
      clearTimers();
      stopRecorder(true);
      setStatusNote(null);
      setRecordingProgress(0);
      setDirectorProgress(0);
      setDirectorStageLabel('');
      setInspectedWeapon(null);
      return;
    }
    setMode(resolvedInitialMode);
    frameIdxRef.current = 0;
    setFrameIdx(0);
    clockMsRef.current = 0;
    setPlaying(true);
    setAct(effectivePlan && effectivePlan.clips.length > 0 ? 'highlights' : 'summary');
    setClipIdx(0);
    setClipPhase('select');
    setStatusNote(null);
    setRecordingProgress(0);
    setDirectorProgress(0);
    setDirectorStageLabel('');
  }, [visible, sessionKey, resolvedInitialMode, effectivePlan, clearTimers, stopRecorder]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimers();
      stopRecorder(true);
    };
  }, [clearTimers, stopRecorder]);

  // ── 5. Full Fight Playback, Scrubbing & Clickable Highlight Markers ───────
  const triggerFrameFx = useCallback((frame: ReplayTimelineFrame, resetFirst = false) => {
    if (frame.newEvents.length === 0) return;
    playEventsRef.current(frame.newEvents, {
      weapons: frame.state.weapons,
      combo: frame.state.combo,
      fighter: frame.state.fighter,
      resetFirst,
    });
  }, []);

  const handlePlaybackTick = useCallback(() => {
    if (!timeline) return;
    const STEP_MS = 50;
    clockMsRef.current += STEP_MS * speed;
    const prev = Math.min(frameIdxRef.current, Math.max(0, timeline.frames.length - 1));
    if (prev >= timeline.frames.length - 1) {
      setPlaying(false);
      return;
    }
    let next = prev;
    while (
      next + 1 < timeline.frames.length &&
      timeline.frames[next + 1].atMs <= clockMsRef.current
    ) {
      next += 1;
      if (timeline.frames[next].isSetAction) {
        clockMsRef.current = timeline.frames[next].atMs;
        break;
      }
    }
    if (next !== prev) {
      frameIdxRef.current = next;
      setFrameIdx(next);
      triggerFrameFx(timeline.frames[next], false);
    }
  }, [timeline, speed, triggerFrameFx]);

  useReplayPlaybackInterval(
    'ReplayTheaterModal.playback',
    visible && mode === 'full' && playing && Boolean(timeline),
    50,
    handlePlaybackTick,
  );

  const jumpToFrame = useCallback(
    (targetIndex: number, playAfter = true) => {
      if (!timeline || timeline.frames.length === 0) return;
      const clamped = Math.max(0, Math.min(targetIndex, timeline.frames.length - 1));
      const target = timeline.frames[clamped];
      if (!target) return;
      clockMsRef.current = target.atMs;
      frameIdxRef.current = clamped;
      setFrameIdx(clamped);
      triggerFrameFx(target, true);
      setPlaying(playAfter);
    },
    [timeline, triggerFrameFx],
  );

  const handleRestartFull = useCallback(() => {
    sfx('click');
    resetControllerRef.current();
    clockMsRef.current = 0;
    frameIdxRef.current = 0;
    setFrameIdx(0);
    setPlaying(true);
  }, []);

  const handleJumpToPeak = useCallback(() => {
    if (!timeline) return;
    sfx('confirm');
    jumpToFrame(timeline.peakFrameIndex, true);
  }, [timeline, jumpToFrame]);

  const handleScrubPress = useCallback(
    (e: GestureResponderEvent) => {
      if (!timeline || timeline.frames.length === 0 || scrubberW <= 0) return;
      const locX = e.nativeEvent?.locationX;
      if (typeof locX !== 'number' || !Number.isFinite(locX)) return;
      const ratio = Math.max(0, Math.min(1, locX / scrubberW));
      const targetMs = ratio * timeline.totalMs;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < timeline.frames.length; i++) {
        const d = Math.abs(timeline.frames[i].atMs - targetMs);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      sfx('click');
      jumpToFrame(bestIdx, playing);
    },
    [timeline, scrubberW, jumpToFrame, playing],
  );

  const resolvedMarkers = useMemo<ResolvedTimelineMarker[]>(() => {
    if (!timeline || !effectivePlan?.markers || effectivePlan.markers.length === 0) return [];
    const totalMs = Math.max(1, timeline.totalMs);
    const out: ResolvedTimelineMarker[] = [];
    for (const marker of effectivePlan.markers) {
      let matchedFrame = timeline.frames.findIndex(f => f.logIndex === marker.moveIndex);
      if (matchedFrame < 0 && typeof marker.atMs === 'number') {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < timeline.frames.length; i++) {
          const d = Math.abs(timeline.frames[i].atMs - marker.atMs);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        matchedFrame = bestIdx;
      }
      if (matchedFrame < 0) continue;
      const atMs = timeline.frames[matchedFrame].atMs;
      const pct = Math.max(3, Math.min(97, (atMs / totalMs) * 100));
      out.push({ ...marker, frameIndex: matchedFrame, pct });
    }
    return out;
  }, [timeline, effectivePlan?.markers]);

  // ── 6. Highlight Video (9:16) Choreography & Real-DOM Recording ───────────
  // Only crossfade on Act 1 ↔ Act 2 transitions (not between Act 1 highlight clips, so GPU backdrop & real-game HUD never dim between clips)
  const actOpacity = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(actOpacity);
    if (controller.reducedMotion || mode !== 'highlights') {
      actOpacity.value = 1;
      return;
    }
    actOpacity.value = 0.01;
    actOpacity.value = withTiming(1, { duration: MS.quick, easing: EASE.enter });
    return () => cancelAnimation(actOpacity);
  }, [act, mode, controller.reducedMotion, actOpacity]);

  const actFadeStyle = useAnimatedStyle(() => ({
    opacity: actOpacity.value,
  }));

  const effectiveReplayBundle = effectivePlan?.replayBundle ?? replay?.replayBundle ?? null;
  const canRenderServerVideo = Boolean(effectiveReplayBundle);
  const busyExporting = recording || directorExporting;

  const exportServerClip = useCallback(
    async (formatOverride?: ClipRenderFormat) => {
      if (!effectivePlan || !effectiveReplayBundle || recordingRef.current || directorExportingRef.current) return;
      const chosenFormat = formatOverride ?? clipFormat;
      const vp = resolveClipViewport({
        format: chosenFormat,
        viewportWidth: Math.round(winW),
        viewportHeight: Math.round(winH),
        fps: 60,
      });

      const controllerAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
      serverAbortRef.current = controllerAbort;
      recordingRef.current = true;
      setRecording(true);
      setRecordingProgress(0.12);
      setStatusNote(
        chosenFormat === 'match'
          ? `Rendering 60 FPS HD clip (${vp.outputWidth}×${vp.outputHeight} Match Screen)…`
          : 'Rendering 60 FPS HD clip (9:16 Reels / TikTok)…',
      );

      // Smooth staged progress feedback while Cloudflare Container / Mac renders the 60 FPS MP4
      let step = 0;
      const tickProgress = () => {
        if (!recordingRef.current) return;
        step += 1;
        const pct = Math.min(0.9, 0.12 + step * 0.08);
        setRecordingProgress(pct);
        if (pct < 0.9) {
          progressTimerRef.current = setTimeout(tickProgress, 1100);
        }
      };
      progressTimerRef.current = setTimeout(tickProgress, 900);

      try {
        const result = await renderAndDeliverServerClip(
          {
            replayBundle: effectiveReplayBundle,
            replayId: effectivePlan.replayId ?? replay?.replayId ?? null,
            displayName: effectivePlan.displayName,
            mode: effectivePlan.mode,
            stars: effectivePlan.stars,
            won: effectivePlan.won,
            stats: effectivePlan.stats,
            build: effectivePlan.build,
            wardrobe: replay?.appearance?.wardrobe ?? null,
            format: chosenFormat,
            viewportWidth: Math.round(winW),
            viewportHeight: Math.round(winH),
            fps: 60,
          },
          {
            serverBaseUrl,
            fileBaseName: `trioevo-highlight-${effectivePlan.replayId ?? effectivePlan.build.levelId ?? effectivePlan.mode}`,
            signal: controllerAbort?.signal,
          },
        );
        if (progressTimerRef.current) {
          clearTimeout(progressTimerRef.current);
          progressTimerRef.current = null;
        }
        serverAbortRef.current = null;
        recordingRef.current = false;
        setRecording(false);
        setRecordingProgress(result.ok ? 1 : 0);
        setStatusNote(result.message);
        onVideoExportedRef.current?.(result);
        onShareStatusRef.current?.(result.message);
      } catch {
        if (progressTimerRef.current) {
          clearTimeout(progressTimerRef.current);
          progressTimerRef.current = null;
        }
        serverAbortRef.current = null;
        recordingRef.current = false;
        setRecording(false);
        setRecordingProgress(0);
        setStatusNote('Could not render 60 FPS clip right now — try Share Link instead.');
      }
    },
    [effectivePlan, effectiveReplayBundle, clipFormat, winW, winH, replay?.replayId, replay?.appearance?.wardrobe, serverBaseUrl],
  );

  const exportDirectorsCut = useCallback(
    async (durationOverride?: DirectorDurationSec) => {
      if (!effectiveReplayBundle || recordingRef.current || directorExportingRef.current) return;
      const chosenDuration = durationOverride ?? directorDuration;
      const controllerAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
      directorAbortRef.current = controllerAbort;
      directorExportingRef.current = true;
      setDirectorExporting(true);
      setDirectorProgress(0.05);
      setDirectorStageLabel('Analyzing moves…');
      setStatusNote(`Director's Cut (${chosenDuration}s): Analyzing moves…`);

      const targetReplayId = effectivePlan?.replayId ?? replay?.replayId ?? null;
      const targetDisplayName = safeDisplayNameForViewer(replay?.displayName ?? effectivePlan?.displayName);
      const targetMode = effectivePlan?.mode ?? replay?.mode ?? 'adventure';
      const targetStats = effectivePlan?.stats ?? replay?.stats;
      const targetBuild = effectivePlan?.build ?? replay?.build;

      try {
        const result = await renderAndDeliverDirectorsCut(
          {
            replayBundle: effectiveReplayBundle,
            replayId: targetReplayId,
            displayName: targetDisplayName,
            mode: targetMode,
            stars: effectivePlan?.stars ?? replay?.stats.stars,
            won: effectivePlan?.won ?? replay?.stats.victory,
            stats: targetStats,
            build: targetBuild,
            wardrobe: replay?.appearance?.wardrobe ?? null,
            durationSec: chosenDuration,
          },
          {
            serverBaseUrl,
            fileBaseName: `trioevo-directors-cut-${targetReplayId ?? targetBuild?.levelId ?? targetMode}-${chosenDuration}s`,
            signal: controllerAbort?.signal,
            onProgress: job => {
              if (!directorExportingRef.current) return;
              const label = formatDirectorStageLabel(job);
              setDirectorProgress(Math.max(0.06, Math.min(1, job.progress || 0.06)));
              setDirectorStageLabel(label);
              setStatusNote(`Director's Cut (${chosenDuration}s): ${label}`);
            },
          },
        );
        directorAbortRef.current = null;
        directorExportingRef.current = false;
        setDirectorExporting(false);
        setDirectorProgress(result.ok ? 1 : 0);
        setDirectorStageLabel('');
        setStatusNote(result.message);
        onVideoExportedRef.current?.(result);
        onShareStatusRef.current?.(result.message);
      } catch {
        directorAbortRef.current = null;
        directorExportingRef.current = false;
        setDirectorExporting(false);
        setDirectorProgress(0);
        setDirectorStageLabel('');
        setStatusNote("Could not render Director's Cut right now — try Save 60fps Video instead.");
      }
    },
    [effectiveReplayBundle, directorDuration, effectivePlan, replay, serverBaseUrl],
  );

  const beginReelPlayback = useCallback(
    (shouldRecord: boolean, formatOverride?: ClipRenderFormat) => {
      if (!effectivePlan) return;
      clearTimers();
      if (!shouldRecord) {
        stopRecorder(true);
      }
      resetControllerRef.current();
      if (!shouldRecord) {
        setRecordingProgress(0);
        setStatusNote(null);
      }

      const startAct: HighlightReelAct = effectivePlan.clips.length > 0 ? 'highlights' : 'summary';
      setAct(startAct);
      setClipIdx(0);
      setClipPhase('select');
      setRevealedPickCount(0);
      setPreviewClockOffsetSec(0);
      setPlayNonce(n => n + 1);

      if (shouldRecord && canRenderServerVideo) {
        void exportServerClip(formatOverride);
      }

      let cursorMs = 0;
      effectivePlan.clips.forEach((clip, idx) => {
        const action = clip.snapshot.action;
        const slotCount =
          action && (action.type === 'MATCH' || action.type === 'GRACE_SAVE')
            ? Math.min(3, action.cards.length)
            : 3;
        const schedule = resolveClipPickSchedule(clip, slotCount);
        const startOffsetSec =
          clip.snapshot.stateBefore?.timeLeft !== null && clip.snapshot.stateBefore?.timeLeft !== undefined
            ? schedule.commitAtMs / 1000
            : 0;

        timersRef.current.push(
          setTimeout(() => {
            setAct('highlights');
            setClipIdx(idx);
            setClipPhase('select');
            setRevealedPickCount(0);
            setPreviewClockOffsetSec(startOffsetSec);
            setPlayNonce(n => n + 1);
            setPlaybackSpeedRef.current(clip.speed);

            // Count live timer down across the 500 ms pre-roll + player card selection window
            if (startOffsetSec > 0) {
              for (let elapsed = 100; elapsed < schedule.commitAtMs; elapsed += 100) {
                const rem = Math.max(0, startOffsetSec - elapsed / 1000);
                timersRef.current.push(
                  setTimeout(() => {
                    setPreviewClockOffsetSec(rem);
                  }, elapsed),
                );
              }
            }

            // Reveal Card 1 → Card 2 → Card 3 at the player's actual recorded cadence + ascending 1-2-3 chimes
            schedule.tapTimesMs.forEach((tapAtMs, tapIdx) => {
              timersRef.current.push(
                setTimeout(() => {
                  if (tapIdx === 0) anchorsMeasureRef.current();
                  setRevealedPickCount(tapIdx + 1);
                  playSelect(Math.min(3, tapIdx + 1));
                }, tapAtMs),
              );
            });

            // Commit the completed Set right at the 80 ms 3-card pop peak → explosions + card refills
            const launchDelayMs = schedule.commitAtMs;
            timersRef.current.push(
              setTimeout(() => {
                setPreviewClockOffsetSec(0);
                anchorsMeasureRef.current();
                setClipPhase('launch');
                playEventsRef.current(clip.snapshot.events, {
                  weapons: clip.snapshot.weapons,
                  combo: clip.snapshot.entry.set?.combo ?? 0,
                  fighter: clip.snapshot.fighter,
                  speed: clip.speed,
                  resetFirst: true,
                });
              }, launchDelayMs),
            );

            const refillDelayMs = launchDelayMs + Math.round(240 / Math.max(0.5, clip.speed));
            if (refillDelayMs < schedule.totalHoldMs - 140) {
              timersRef.current.push(
                setTimeout(() => {
                  setClipPhase('refill');
                }, refillDelayMs),
              );
            }
          }, cursorMs),
        );
        cursorMs += schedule.totalHoldMs;
      });

      // Transition into Act 2: Hero Band + Score Strip + Animated BattleDamageStory
      timersRef.current.push(
        setTimeout(() => {
          fxClock.slow = 1;
          setAct('summary');
          setPlayNonce(n => n + 1);
          if (effectivePlan.won && typeof band?.cue === 'function') {
            band.cue('star', { amount: Math.max(1, effectivePlan.stars) });
          }
        }, cursorMs),
      );
    },
    [effectivePlan, clearTimers, stopRecorder, canRenderServerVideo, exportServerClip],
  );

  // Auto-start highlights choreography ONCE when entering Highlights mode
  useEffect(() => {
    if (!visible || mode !== 'highlights' || !effectivePlan || !controller.appActive) return;
    const key = `${sessionKey}:${effectivePlan.replayId ?? ''}:${effectivePlan.clips.length}`;
    if (autoStartedKeyRef.current === key) return;
    autoStartedKeyRef.current = key;
    beginReelPlayback(autoRecord && canRenderServerVideo);
  }, [visible, mode, effectivePlan, controller.appActive, sessionKey, autoRecord, canRenderServerVideo, beginReelPlayback]);

  // Diagnostic Web hook for Playwright E2E frame verification while Highlights stage is mounted
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !visible || mode !== 'highlights') return;
    const win = window as unknown as {
      __nshapesCaptureReelFrameDataUrl?: () => Promise<string | null>;
    };
    win.__nshapesCaptureReelFrameDataUrl = async () => {
      const domEl = reelStageRef.current as unknown as HTMLElement | null;
      if (!domEl) return null;
      const blob = await captureElementPngBlob(domEl, 720, 1280);
      if (!blob) return null;
      return await new Promise<string | null>(resolve => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    };
    return () => {
      delete win.__nshapesCaptureReelFrameDataUrl;
    };
  }, [visible, mode]);

  // ── 7. Tab Switching & Unified Share / PNG / Save Actions ─────────────────
  const switchMode = useCallback(
    (next: ReplayTheaterMode, startRecording = false) => {
      if (busyExporting) return;
      sfx('click');
      clearTimers();
      stopRecorder(true);
      resetControllerRef.current();
      setMode(next);
      if (next === 'highlights') {
        autoStartedKeyRef.current = `${sessionKey}:${effectivePlan?.replayId ?? ''}:${effectivePlan?.clips.length ?? 0}`;
        timersRef.current.push(
          setTimeout(() => {
            beginReelPlayback(startRecording && canRenderServerVideo);
          }, 40),
        );
      } else {
        setPlaying(true);
      }
    },
    [busyExporting, clearTimers, stopRecorder, sessionKey, effectivePlan, beginReelPlayback, canRenderServerVideo],
  );

  const handleShareLink = useCallback(async () => {
    if (sharingLink) return;
    const targetMode = replay?.mode ?? effectivePlan?.mode;
    const targetStats = replay?.stats ?? effectivePlan?.stats;
    const targetBuild = replay?.build ?? effectivePlan?.build;
    if (!targetMode || !targetStats || !targetBuild) return;

    sfx('click');
    setSharingLink(true);
    try {
      const domEl = (mode === 'highlights' ? reelStageRef.current : stageContainerRef.current) as unknown as HTMLElement | null;
      const out = await shareRunResult({
        displayName: safeDisplayNameForViewer(replay?.displayName ?? effectivePlan?.displayName),
        mode: targetMode,
        replayId: replay?.replayId ?? effectivePlan?.replayId ?? null,
        fallbackUrl: DEFAULT_SHARE_BASE_URL,
        stats: targetStats,
        build: targetBuild,
        serverBaseUrl,
        cardElement: Platform.OS === 'web' && capability.canCaptureDomPng ? domEl : null,
      });
      setStatusNote(out.message);
      onShareStatusRef.current?.(out.message);
    } catch {
      setStatusNote('Could not share replay link right now.');
    } finally {
      setSharingLink(false);
    }
  }, [sharingLink, replay, effectivePlan, mode, serverBaseUrl, capability.canCaptureDomPng]);

  const handleSaveCardPng = useCallback(async () => {
    if (savingPng || Platform.OS !== 'web') return;
    const domEl = (mode === 'highlights' ? reelStageRef.current : stageContainerRef.current) as unknown as HTMLElement | null;
    if (!domEl) return;
    sfx('click');
    setSavingPng(true);
    setStatusNote('Capturing snapshot PNG…');
    try {
      const blob = await captureElementPngBlob(
        domEl,
        mode === 'highlights' ? 720 : undefined,
        mode === 'highlights' ? 1280 : undefined,
      );
      if (!blob) {
        setStatusNote('Could not capture snapshot PNG on this browser.');
        return;
      }
      const idPart = (replay?.replayId ?? effectivePlan?.replayId ?? 'run').replace(/[^a-zA-Z0-9_-]/g, '-');
      const msg = await deliverPngBlob(blob, `trioevo-${idPart}.png`);
      setStatusNote(msg);
      onShareStatusRef.current?.(msg);
    } catch {
      setStatusNote('Could not capture snapshot PNG right now.');
    } finally {
      setSavingPng(false);
    }
  }, [savingPng, mode, replay?.replayId, effectivePlan?.replayId]);

  // ── 8. Strongly-typed Preview RunState & Act 2 Score Tiles ────────────────
  const previewRun = useMemo(() => {
    if (!activeClip) return undefined;
    const base = buildPreviewRunState(activeClip.snapshot, {
      equippedEvolutions: effectivePlan?.equippedEvolutions,
      unlockedWeaponEvolutions: effectivePlan?.unlockedEvolutionIds,
    });
    if (base && base.timeLeft !== null && previewClockOffsetSec > 0) {
      return {
        ...base,
        timeLeft: base.timeLeft + previewClockOffsetSec,
      };
    }
    return base;
  }, [activeClip, effectivePlan?.equippedEvolutions, effectivePlan?.unlockedEvolutionIds, previewClockOffsetSec]);

  const activeIgnition = useMemo(() => {
    if (!activeClip?.snapshot.ignition) return null;
    return {
      ...activeClip.snapshot.ignition,
      id: activeClip.snapshot.ignition.id * 1000 + playNonce,
    };
  }, [activeClip?.snapshot.ignition, playNonce]);

  const activeClipSelectedSlots = useMemo(() => {
    if (!activeClip || clipPhase !== 'select' || revealedPickCount <= 0) return undefined;
    const action = activeClip.snapshot.action;
    const boardBefore = activeClip.snapshot.boardBefore;
    const actionSlots =
      action && (action.type === 'MATCH' || action.type === 'GRACE_SAVE')
        ? action.cards
            .slice(0, 3)
            .map(c => boardBefore.findIndex(bc => bc.id === c.id))
            .filter(idx => idx >= 0)
        : [];
    const leadSlots =
      actionSlots.length > 0
        ? actionSlots
        : activeClip.snapshot.events.find(
            ev => (ev.type === 'hit' || ev.type === 'rainbow' || ev.type === 'surge_hit') && ev.slots && ev.slots.length > 0,
          )?.slots;
    return leadSlots ? leadSlots.slice(0, revealedPickCount) : undefined;
  }, [activeClip, clipPhase, revealedPickCount]);

  const activeClipEmptiedIds = useMemo(() => {
    if (!activeClip || clipPhase !== 'launch') return null;
    if (activeClip.snapshot.replacingIds && activeClip.snapshot.replacingIds.length > 0) {
      return new Set(activeClip.snapshot.replacingIds);
    }
    const lead = activeClip.snapshot.events.find(
      ev => (ev.type === 'hit' || ev.type === 'rainbow' || ev.type === 'surge_hit') && ev.slots && ev.slots.length > 0,
    );
    if (!lead?.slots) return null;
    const ids = lead.slots
      .map(slot => activeClip.snapshot.boardBefore[slot]?.id)
      .filter((id): id is string => Boolean(id));
    return ids.length > 0 ? new Set(ids) : null;
  }, [activeClip, clipPhase]);

  const activeClipBoardCards = useMemo(() => {
    if (!activeClip) return [];
    if (clipPhase === 'refill') {
      return activeClip.snapshot.boardReplaced ?? activeClip.snapshot.boardAfter ?? activeClip.snapshot.boardBefore;
    }
    return activeClip.snapshot.boardBefore;
  }, [activeClip, clipPhase]);

  const scoreTiles = useMemo<ResultsScoreTile[]>(() => {
    if (!effectivePlan) return [];
    return [
      {
        key: 'dpm',
        label: 'DMG / MIN',
        value: effectivePlan.stats.dpm.toLocaleString('en-US'),
        hot: true,
        testID: 'reel-stat-dpm',
      },
      {
        key: 'time',
        label: 'CLEAR TIME',
        value: formatClearTime(effectivePlan.stats.clearMs),
        testID: 'reel-stat-time',
      },
      {
        key: 'peak',
        label: 'PEAK HIT',
        value: effectivePlan.stats.biggestHit.toLocaleString('en-US'),
        testID: 'reel-stat-peak',
      },
    ];
  }, [effectivePlan]);

  const fallbackWeapons = useMemo(() => {
    if (!effectivePlan) return [];
    return effectivePlan.build.weapons
      .map(w => getArmoryWeapon(w.id, effectivePlan.weaponBuilds))
      .filter((w): w is NonNullable<typeof w> => Boolean(w));
  }, [effectivePlan]);

  // 9:16 stage scaling: reserve exact measured chrome height inside st.card (maxHeight: '94%')
  // so Act tabs (Highlights | Graphs & Build | Replay) AND bottom Save Video / Share Link bar
  // are ALWAYS 100% visible without clipping on 390x844, 375x667, and compact phones.
  const showModeTabs = canShowFullTab && canShowHighlightsTab;
  const cardMaxH = Math.floor((winH - insets.top - insets.bottom - 16) * 0.94) - 18;
  const cardInnerW = Math.min(468, winW - Math.max(8, insets.left) - Math.max(8, insets.right)) - 18;
  const reservedChromeH =
    headerH +
    (showModeTabs ? modeTabsH : 0) +
    highlightsControlsH +
    (statusNote ? statusNoteH : 0) +
    footerH +
    20; // stageViewport vertical margin (12) + border (4) + 4px breathing room
  const availW = Math.max(200, cardInnerW - 16);
  const availH = Math.max(160, cardMaxH - reservedChromeH);
  const previewScale = Math.min(1, availW / REEL_W, availH / REEL_H);

  const [copiedReplayId, setCopiedReplayId] = useState(false);
  const copyIdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeReplayId = (replay?.replayId ?? effectivePlan?.replayId ?? '').trim() || null;

  useEffect(() => () => {
    if (copyIdTimerRef.current) {
      clearTimeout(copyIdTimerRef.current);
      copyIdTimerRef.current = null;
    }
  }, []);

  const handleCopyReplayId = useCallback(async () => {
    if (!activeReplayId) return;
    sfx('click');
    if (await copyToClipboard(activeReplayId)) {
      setCopiedReplayId(true);
      setStatusNote(`Copied Game ID: ${activeReplayId}`);
      if (copyIdTimerRef.current) clearTimeout(copyIdTimerRef.current);
      copyIdTimerRef.current = setTimeout(() => {
        copyIdTimerRef.current = null;
        setCopiedReplayId(false);
      }, 1500);
    }
  }, [activeReplayId]);

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(
    visible && Boolean(replay || effectivePlan),
    { travelY: 28 },
  );

  if (!rendered || (!replay && !effectivePlan)) return null;

  const safeViewerName = safeDisplayNameForViewer(replay?.displayName ?? effectivePlan?.displayName);
  const foeMaxHp = Math.max(1, runState?.foeMaxHp ?? 1);
  const foeHp = Math.max(0, runState?.foeHp ?? 0);
  const foeHpBefore = Math.max(foeHp, prevFrame?.state.foeHp ?? foeHp);
  const progressPct =
    timeline && currentFrame
      ? Math.min(100, Math.round((currentFrame.atMs / timeline.totalMs) * 100))
      : 0;

  // Resolve frozen loadout for BattleReplayStage (social replays ALWAYS get explicit WardrobeLoadout, never undefined)
  const effectiveLoadout: WardrobeLoadout | null | undefined = replay
    ? socialFrozenWardrobe
    : activeClip?.snapshot.loadout !== undefined
      ? activeClip.snapshot.loadout
      : effectivePlan?.loadout;

  const totalSteps = (effectivePlan?.clips.length ?? 0) + 1;
  const activeStep = act === 'highlights' ? clipIdx : (effectivePlan?.clips.length ?? 0);
  const resolvedCloseTestID =
    closeTestID ?? (mode === 'highlights' && !replay ? 'highlight-reel-close' : 'replay-theater-close');

  const handleClose = () => {
    sfx('click');
    clearTimers();
    stopRecorder(true);
    onClose();
  };

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={handleClose} testID={testID}>
      <View
        style={[
          st.backdrop,
          {
            paddingTop: insets.top + 8,
            paddingBottom: insets.bottom + 8,
            paddingLeft: Math.max(8, insets.left),
            paddingRight: Math.max(8, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdropScrim, backdropStyle]} />

        <AnchorsProvider value={controller.anchors} skipFoeJump>
          <Animated.View style={[st.cardOuter, panelStyle]}>
            <CorrugatedFrame
              framePadding={6}
              corrugatedDepth={5}
              innerTone="cream"
              showStackedPages={false}
              style={st.cardCorrugated}
              innerStyle={[st.card, { maxHeight: cardMaxH }]}
            >
              {/* Unified Header Chrome */}
              <View
                style={st.header}
                onLayout={e => {
                  const next = Math.ceil(e.nativeEvent.layout.height);
                  if (next > 0) setHeaderH(prev => (prev === next ? prev : next));
                }}
              >
                <PaperTextureLayer tone="cream" opacity={0.22} blendMode="multiply" />
                <View pointerEvents="none" style={st.headerStitch} />
                <Icon
                  name={mode === 'highlights' ? 'delapouite/sparkles' : 'delapouite/eye-target'}
                  size={18}
                  color={PAPER.ink}
                />
                <View style={st.headerTextCol}>
                  <Text style={st.eyebrow}>
                    {directorExporting
                      ? `DIRECTOR'S CUT · ${Math.max(5, Math.round(directorProgress * 100))}%`
                      : recording
                        ? 'RENDERING 60 FPS HD CLIP…'
                        : mode === 'highlights'
                          ? replay
                            ? `HIGHLIGHT VIDEO · #${replay.replayId}`
                            : 'HIGHLIGHT REEL'
                          : `REPLAY THEATER · #${replay?.replayId ?? ''}`}
                  </Text>
                  {mode === 'highlights' && effectivePlan ? (
                    /* No numberOfLines={1} here so multi-word titles wrap cleanly on compact phones */
                    <Text style={st.title}>
                      {effectivePlan.clips.length > 0
                        ? `${effectivePlan.clips.length} Highlight ${effectivePlan.clips.length === 1 ? 'Match' : 'Matches'} + Stats`
                        : 'Animated Battle Stats'}
                    </Text>
                  ) : replay ? (
                    <Text style={st.title} numberOfLines={2}>
                      {safeViewerName} · {replay.stats.dpm.toLocaleString('en-US')} DPM · {formatClearTime(replay.stats.clearMs)}
                    </Text>
                  ) : null}
                </View>
                {activeReplayId && (
                  <TouchableOpacity
                    testID="replay-theater-copy-id"
                    onPress={handleCopyReplayId}
                    style={[st.copyIdPill, copiedReplayId && st.copyIdPillCopied]}
                    hitSlop={HIT_SLOP}
                    accessibilityRole="button"
                    accessibilityLabel={copiedReplayId ? 'Copied Game ID' : `Copy Game ID ${activeReplayId}`}
                  >
                    <Icon
                      name={copiedReplayId ? 'lorc/checked-shield' : 'delapouite/ticket'}
                      size={13}
                      color={copiedReplayId ? PAPER.teal : PAPER.ink}
                      noShadow
                    />
                    <Text
                      style={[st.copyIdPillText, copiedReplayId && st.copyIdPillTextCopied]}
                      numberOfLines={1}
                    >
                      {copiedReplayId ? 'Copied!' : 'Copy ID'}
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  testID={resolvedCloseTestID}
                  onPress={handleClose}
                  style={st.closeBtn}
                  hitSlop={HIT_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel="Close replay theater"
                >
                  <Icon name="lorc/cross-mark" size={16} color={PAPER.ink} noShadow />
                </TouchableOpacity>
              </View>

            {/* Seamless Mode Switcher Tabs (Full Fight <-> Highlight Video 9:16) */}
            {showModeTabs && (
              <View
                style={st.modeTabBar}
                testID="replay-theater-mode-tabs"
                onLayout={e => {
                  const next = Math.ceil(e.nativeEvent.layout.height);
                  if (next > 0) setModeTabsH(prev => (prev === next ? prev : next));
                }}
              >
                <TouchableOpacity
                  testID="replay-theater-tab-full"
                  disabled={busyExporting}
                  onPress={() => switchMode('full')}
                  style={[st.modeTab, mode === 'full' && st.modeTabActive, busyExporting && st.disabledOpacity]}
                  hitSlop={HIT_SLOP}
                  activeOpacity={0.85}
                >
                  <Icon
                    name="delapouite/eye-target"
                    size={14}
                    color={mode === 'full' ? COLORS.canvasWhite : INK}
                  />
                  <Text style={[st.modeTabText, mode === 'full' && st.modeTabTextActive]}>
                    Full Fight
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="replay-theater-tab-highlights"
                  disabled={busyExporting}
                  onPress={() => switchMode('highlights')}
                  style={[st.modeTab, mode === 'highlights' && st.modeTabActive, busyExporting && st.disabledOpacity]}
                  hitSlop={HIT_SLOP}
                  activeOpacity={0.85}
                >
                  <Icon
                    name="delapouite/sparkles"
                    size={14}
                    color={mode === 'highlights' ? COLORS.canvasWhite : INK}
                  />
                  <Text style={[st.modeTabText, mode === 'highlights' && st.modeTabTextActive]}>
                    Highlight Video (9:16)
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Modal Body */}
            <Animated.View style={[st.bodyWrap, contentStyle]}>
              {mode === 'full' && replay ? (
                <>
                  <ScrollView style={st.bodyScroll} bounces={false}>
                    {!timeline || !runState ? (
                      <View style={st.emptyStage}>
                        <Icon name="lorc/scroll-unfurled" size={32} color={INK} />
                        <Text style={st.emptyTitle}>No action tape attached to this run</Text>
                        <Text style={st.emptySub}>
                          You can still inspect {safeViewerName}&apos;s build, copy it, or challenge their seed!
                        </Text>
                      </View>
                    ) : (
                      <BattleReplayStage
                        anchors={controller.anchors}
                        fx={controller.fx}
                        stageRef={stageContainerRef}
                        fighter={runState.fighter as CharacterName}
                        loadoutOverride={effectiveLoadout}
                        fighterReaction={controller.fighterReaction}
                        foeName={runState.foeName}
                        foeIcon={runState.foeIcon}
                        foeTier={runState.foe.tier}
                        enemyReaction={controller.enemyReaction}
                        biomeId={timeline.biomeId}
                        foeHpBefore={foeHpBefore}
                        foeHpAfter={foeHp}
                        foeMaxHp={foeMaxHp}
                        weapons={runState.weapons}
                        weaponEvolutions={runState.weaponEvolutions}
                        boardCards={runState.board}
                        connections={runState.connections}
                        slotBonus={runState.slotBonus}
                        surgeActive={Boolean(runState.surge?.active)}
                        ignition={runState.lastSetIgnition}
                        previewRun={runState}
                        clockText={formatClearTime(currentFrame!.atMs)}
                        animateAvatars={playing}
                        cardsPaused={!playing}
                        reducedMotion={controller.reducedMotion}
                        shakeStyle={controller.shakeStyle}
                        onInspectWeapon={w => setInspectedWeapon(w)}
                        leadLandSeq={leadLandSeq}
                        testID="spectator-fx-stage"
                      />
                    )}
                  </ScrollView>

                  {/* Scrubbable Timeline Bar + Clickable Highlight Markers */}
                  {timeline && (
                    <View style={st.scrubberWrap}>
                      <Pressable
                        testID="replay-theater-scrubber"
                        onPress={handleScrubPress}
                        onLayout={e => {
                          const w = e.nativeEvent.layout.width;
                          if (w > 0) setScrubberW(w);
                        }}
                        style={st.scrubberHitArea}
                        accessibilityRole="adjustable"
                        accessibilityLabel="Replay timeline scrubber"
                      >
                        <View style={st.progressTrack}>
                          <View style={[st.progressFill, { width: `${progressPct}%` }]} />
                        </View>
                        {resolvedMarkers.map((m, idx) => {
                          const meta = markerStyleMeta(m.kind);
                          return (
                            <View
                              key={`pin-${m.moveIndex}-${idx}`}
                              pointerEvents="none"
                              style={[
                                st.markerPin,
                                { left: `${m.pct}%`, backgroundColor: meta.bg },
                              ]}
                            />
                          );
                        })}
                      </Pressable>

                      {resolvedMarkers.length > 0 && (
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={st.markerChipsRow}
                        >
                          {resolvedMarkers.map((m, idx) => {
                            const meta = markerStyleMeta(m.kind);
                            const isActive = clampedFrameIdx === m.frameIndex;
                            return (
                              <TouchableOpacity
                                key={`marker-${m.moveIndex}-${idx}`}
                                testID={`replay-theater-marker-${idx}`}
                                onPress={() => {
                                  sfx('confirm');
                                  jumpToFrame(m.frameIndex, true);
                                }}
                                style={[
                                  st.markerChip,
                                  { backgroundColor: meta.bg },
                                  isActive && st.markerChipActive,
                                ]}
                                hitSlop={HIT_SLOP}
                                activeOpacity={0.85}
                              >
                                <Icon name={meta.icon} size={12} color={meta.color} noShadow />
                                <Text style={[st.markerChipText, { color: meta.color }]}>
                                  {meta.shortLabel} {Math.round(m.damage)}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      )}
                    </View>
                  )}

                  {/* Full Fight Playback Controls */}
                  {timeline && (
                    <View style={st.controls}>
                      <View style={st.controlGroup}>
                        <TouchableOpacity
                          testID="spectator-play-pause"
                          onPress={() => {
                            sfx('click');
                            if (!playing && clampedFrameIdx >= timeline.frames.length - 1) {
                              handleRestartFull();
                            } else {
                              setPlaying(p => !p);
                            }
                          }}
                          style={st.pillBtn}
                          hitSlop={HIT_SLOP}
                          activeOpacity={0.85}
                        >
                          <Text style={st.pillBtnText}>{playing ? 'Pause' : 'Play'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          testID="spectator-restart"
                          onPress={handleRestartFull}
                          style={st.pillBtn}
                          hitSlop={HIT_SLOP}
                          activeOpacity={0.85}
                          accessibilityLabel="Restart replay"
                        >
                          <Icon name="lorc/cycle" size={14} color={INK} />
                        </TouchableOpacity>
                        {([0.5, 1, 2] as const).map(s => (
                          <TouchableOpacity
                            key={s}
                            testID={`spectator-speed-${s}`}
                            onPress={() => {
                              sfx('click');
                              setSpeed(s);
                            }}
                            style={[st.pillBtn, speed === s && st.pillBtnActive]}
                            hitSlop={HIT_SLOP}
                            activeOpacity={0.85}
                          >
                            <Text style={[st.pillBtnText, speed === s && st.pillBtnTextActive]}>
                              {s}×
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>

                      <TouchableOpacity
                        testID="spectator-jump-peak"
                        onPress={handleJumpToPeak}
                        style={[st.pillBtn, st.peakBtn]}
                        hitSlop={HIT_SLOP}
                        activeOpacity={0.85}
                      >
                        <Icon name="lorc/bright-explosion" size={13} color={INK} />
                        <Text style={st.pillBtnText}>Best Hit</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              ) : effectivePlan ? (
                /* Tab 2: Highlight Video (9:16 Vertical Stage) */
                <View style={st.highlightsOuter}>
                  <View
                    style={[
                      st.stageViewport,
                      {
                        width: Math.round(REEL_W * previewScale),
                        height: Math.round(REEL_H * previewScale),
                      },
                    ]}
                  >
                    <View
                      style={[
                        st.scaleWrap,
                        previewScale < 0.999 && { transform: [{ scale: previewScale }] },
                      ]}
                    >
                      {/* EXACT 360×640 DOM SUBTREE RECORDED TO 720×1280 9:16 HD VIDEO */}
                      <View
                        ref={reelStageRef}
                        collapsable={false}
                        testID="highlight-reel-stage"
                        style={st.reelCanvas}
                      >
                        <Animated.View style={[st.reelBody, actFadeStyle]}>
                          {act === 'highlights' && activeClip ? (
                            <View style={st.act1Wrap} testID="highlight-reel-act-highlights">
                              <View style={st.act1Masthead}>
                                <View style={st.stepTrack}>
                                  {Array.from({ length: totalSteps }).map((_, i) => (
                                    <View
                                      key={i}
                                      style={[
                                        st.stepSeg,
                                        i < activeStep && st.stepSegDone,
                                        i === activeStep && st.stepSegActive,
                                      ]}
                                    />
                                  ))}
                                </View>
                                <View style={st.act1TopRow}>
                                  <Text style={st.act1Eyebrow} numberOfLines={1}>
                                    {effectivePlan.bannerText}
                                  </Text>
                                  <View style={st.act1MastheadBadges} testID="replay-stage-highlight-badge">
                                    <View
                                      style={[
                                        st.act1HighlightPill,
                                        activeClip.role === 'clincher' && st.act1HighlightPillClincher,
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          st.act1HighlightText,
                                          activeClip.role === 'clincher' && st.act1HighlightTextClincher,
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {activeClip.badge} · {Math.round(activeClip.damage)} DMG
                                      </Text>
                                    </View>
                                    <View style={st.clipCountPill}>
                                      <Text style={st.clipCountText} numberOfLines={1}>
                                        {activeClip.clipNumber}/{activeClip.totalClips}
                                      </Text>
                                    </View>
                                  </View>
                                </View>
                              </View>

                              <BattleReplayStage
                                anchors={controller.anchors}
                                fx={controller.fx}
                                fighter={activeClip.snapshot.fighter}
                                loadoutOverride={effectiveLoadout}
                                fighterReaction={controller.fighterReaction}
                                foeName={activeClip.snapshot.foeName}
                                foeIcon={activeClip.snapshot.foeIcon}
                                foeTier={activeClip.snapshot.foeTier ?? effectivePlan.foeTier}
                                enemyReaction={controller.enemyReaction}
                                biomeId={activeClip.snapshot.biomeId ?? effectivePlan.biomeId}
                                foeHpBefore={activeClip.snapshot.foeHpBefore}
                                foeHpAfter={activeClip.snapshot.foeHpAfter}
                                foeMaxHp={activeClip.snapshot.foeMaxHp}
                                weapons={activeClip.snapshot.weapons}
                                weaponEvolutions={activeClip.snapshot.weaponEvolutions}
                                boardCards={activeClipBoardCards}
                                emptiedCardIds={activeClipEmptiedIds}
                                selectedSlots={activeClipSelectedSlots}
                                connections={activeClip.snapshot.connections}
                                slotBonus={activeClip.snapshot.slotBonus}
                                surgeActive={Boolean(activeClip.snapshot.surge?.active)}
                                ignition={activeIgnition}
                                previewRun={previewRun}
                                highlightBadge={null}
                                animateAvatars
                                cardsPaused={false}
                                reducedMotion={controller.reducedMotion}
                                shakeStyle={controller.shakeStyle}
                                compact
                                playNonce={playNonce}
                                leadLandSeq={leadLandSeq}
                                onInspectWeapon={w => setInspectedWeapon(w)}
                                style={st.act1Stage}
                                testID="highlight-reel-battle-stage"
                              />
                            </View>
                          ) : (
                            <View style={st.act2Wrap} testID="highlight-reel-act-summary">
                              <BattleResultsHeroBand
                                won={effectivePlan.won}
                                sunburstStars={effectivePlan.mode === 'adventure' ? effectivePlan.stars : effectivePlan.won ? 3 : 0}
                                reduced={controller.reducedMotion}
                                bannerText={effectivePlan.bannerText}
                                title={effectivePlan.title}
                                titleCompact
                                reelCompact
                                subtitle={effectivePlan.subtitle}
                                matchup={{
                                  fighter: effectivePlan.fighter,
                                  health: 3,
                                  maxHealth: 3,
                                  won: effectivePlan.won,
                                  cheer: effectivePlan.won,
                                  stars: effectivePlan.stars,
                                  loadoutOverride: effectiveLoadout ?? undefined,
                                  foe: {
                                    name: effectivePlan.foeName,
                                    icon: effectivePlan.foeIcon,
                                    tier: effectivePlan.foeTier,
                                  },
                                  foeKnockedOut: effectivePlan.won,
                                  koTagText: 'K.O.!',
                                }}
                              >
                                {effectivePlan.mode === 'adventure' && effectivePlan.stars > 0 && (
                                  <StarRow
                                    stars={Math.min(5, effectivePlan.stars)}
                                    max={Math.min(5, Math.max(1, effectivePlan.stars))}
                                    size={18}
                                  />
                                )}
                                <BattleResultsScoreStrip
                                  tiles={scoreTiles}
                                  delayStartMs={80}
                                  reduced={controller.reducedMotion}
                                  testID="reel-score-strip"
                                />
                              </BattleResultsHeroBand>

                              <View style={st.act2GraphWrap}>
                                {effectivePlan.damageStory ? (
                                  <BattleDamageStory
                                    key={`reel-story-${playNonce}`}
                                    story={effectivePlan.damageStory}
                                    title={
                                      effectivePlan.damageStory.xAxisMode === 'floors'
                                        ? 'CLIMB BREAKDOWN'
                                        : 'DAMAGE & BUILD'
                                    }
                                    weaponBuilds={effectivePlan.weaponBuilds}
                                    equippedEvolutions={effectivePlan.equippedEvolutions}
                                    unlockedEvolutionIds={effectivePlan.unlockedEvolutionIds}
                                    allEvolutionsUnlocked={effectivePlan.allEvolutionsUnlocked}
                                    startDelayMs={140}
                                    active
                                    reduced={controller.reducedMotion}
                                    defaultExpanded
                                    reelMode
                                    testID="highlight-reel-damage-story"
                                  />
                                ) : fallbackWeapons.length > 0 ? (
                                  <View style={st.fallbackBuildBox}>
                                    <Text style={st.fallbackBuildTitle}>BUILD LOADOUT</Text>
                                    <GearBelt
                                      weapons={fallbackWeapons}
                                      evolutions={[]}
                                      width={320}
                                      onInspect={w => setInspectedWeapon(w)}
                                    />
                                  </View>
                                ) : null}
                              </View>
                            </View>
                          )}
                        </Animated.View>

                        {/* Crisp TrioEvo Watermark Footer inside the 9:16 frame */}
                        <View style={st.reelFooter}>
                          <Text style={st.reelBrand} numberOfLines={1}>
                            TRIOEVO
                          </Text>
                          <Text style={st.reelFooterCode} numberOfLines={1}>
                            {effectivePlan.replayId
                              ? `REPLAY #${effectivePlan.replayId}`
                              : 'CAN YOU BEAT THIS RUN?'}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>

                  {/* Highlight Stage Controls Chrome (measured so 9:16 stage never pushes it off-screen) */}
                  <View
                    style={st.highlightsChrome}
                    onLayout={e => {
                      const next = Math.ceil(e.nativeEvent.layout.height);
                      if (next > 0) setHighlightsControlsH(prev => (prev === next ? prev : next));
                    }}
                  >
                    {/* Live Recording / Director's Cut Progress Bar */}
                    {busyExporting && (
                      <View style={st.recordProgressWrap} testID="replay-theater-recording-progress">
                        <View style={st.recordProgressTrack}>
                          <View
                            style={[
                              st.recordProgressFill,
                              directorExporting && st.directorProgressFill,
                              {
                                width: `${Math.max(
                                  6,
                                  Math.round((directorExporting ? directorProgress : recordingProgress) * 100),
                                )}%`,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    )}

                    {/* Highlight Act Switcher & Replay Controls (single crisp row on mobile) */}
                    <View style={st.reelControlsRow}>
                      {effectivePlan.clips.length > 0 && (
                        <TouchableOpacity
                          testID="highlight-reel-tab-highlights"
                          disabled={busyExporting}
                          onPress={() => {
                            if (busyExporting) return;
                            sfx('click');
                            clearTimers();
                            setAct('highlights');
                            setClipIdx(0);
                            setPlayNonce(n => n + 1);
                          }}
                          style={[
                            st.ctrlPill,
                            act === 'highlights' && st.ctrlPillActive,
                            busyExporting && st.disabledOpacity,
                          ]}
                          hitSlop={HIT_SLOP}
                          activeOpacity={0.85}
                        >
                          <Icon
                            name="lorc/bright-explosion"
                            size={13}
                            color={act === 'highlights' ? COLORS.canvasWhite : INK}
                          />
                          <Text style={[st.ctrlText, act === 'highlights' && st.ctrlTextActive]}>
                            Highlights ({effectivePlan.clips.length})
                          </Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        testID="highlight-reel-tab-summary"
                        disabled={busyExporting}
                        onPress={() => {
                          if (busyExporting) return;
                          sfx('click');
                          clearTimers();
                          fxClock.slow = 1;
                          setAct('summary');
                          setPlayNonce(n => n + 1);
                        }}
                        style={[
                          st.ctrlPill,
                          act === 'summary' && st.ctrlPillActive,
                          busyExporting && st.disabledOpacity,
                        ]}
                        hitSlop={HIT_SLOP}
                        activeOpacity={0.85}
                      >
                        <Icon
                          name="delapouite/chart"
                          size={13}
                          color={act === 'summary' ? COLORS.canvasWhite : INK}
                        />
                        <Text style={[st.ctrlText, act === 'summary' && st.ctrlTextActive]}>
                          Graphs &amp; Build
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        testID="highlight-reel-replay"
                        onPress={() => {
                          sfx('click');
                          beginReelPlayback(false);
                        }}
                        disabled={busyExporting}
                        style={[st.ctrlPill, busyExporting && st.disabledOpacity]}
                        hitSlop={HIT_SLOP}
                        activeOpacity={0.85}
                      >
                        <Icon name="lorc/cycle" size={13} color={INK} />
                        <Text style={st.ctrlText}>
                          {canRenderServerVideo ? 'Replay' : 'Play Highlights'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* Output Aspect Selector + Compact Director's Cut Duration Pills */}
                    {canRenderServerVideo && (
                      <View style={st.formatRow} testID="clip-format-picker">
                        <TouchableOpacity
                          testID="clip-format-vertical"
                          disabled={busyExporting}
                          onPress={() => {
                            sfx('click');
                            setClipFormat('vertical');
                          }}
                          style={[
                            st.formatPill,
                            clipFormat === 'vertical' && st.formatPillActive,
                            busyExporting && st.disabledOpacity,
                          ]}
                          activeOpacity={0.85}
                        >
                          <Text
                            style={[
                              st.formatPillText,
                              clipFormat === 'vertical' && st.formatPillTextActive,
                            ]}
                          >
                            9:16 Reels / TikTok
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          testID="clip-format-match"
                          disabled={busyExporting}
                          onPress={() => {
                            sfx('click');
                            setClipFormat('match');
                          }}
                          style={[
                            st.formatPill,
                            clipFormat === 'match' && st.formatPillActive,
                            busyExporting && st.disabledOpacity,
                          ]}
                          activeOpacity={0.85}
                        >
                          <Text
                            style={[
                              st.formatPillText,
                              clipFormat === 'match' && st.formatPillTextActive,
                            ]}
                          >
                            Match Screen
                          </Text>
                        </TouchableOpacity>

                        <View style={st.directorDurationGroup} testID="director-duration-picker">
                          {DIRECTOR_DURATIONS.map(sec => {
                            const active = directorDuration === sec;
                            return (
                              <TouchableOpacity
                                key={sec}
                                testID={`director-duration-${sec}`}
                                disabled={busyExporting}
                                onPress={() => {
                                  sfx('click');
                                  setDirectorDuration(sec);
                                }}
                                style={[
                                  st.durationPill,
                                  active && st.durationPillActive,
                                  busyExporting && st.disabledOpacity,
                                ]}
                                activeOpacity={0.85}
                              >
                                <Text
                                  style={[
                                    st.durationPillText,
                                    active && st.durationPillTextActive,
                                  ]}
                                >
                                  {sec}s
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>
                    )}

                    {/* Honest Capability Fallback Note when no portable replay tape is attached */}
                    {!canRenderServerVideo && (
                      <Text style={st.capabilityNote} testID="replay-theater-capability-note">
                        Full 60 FPS video export requires a recorded fight tape — share the interactive replay link
                        {capability.canCaptureDomPng ? ' or save a Card PNG instead.' : ' instead.'}
                      </Text>
                    )}
                  </View>
                </View>
              ) : null}

              {/* Live Director's Cut Progress Bar in Full Fight mode */}
              {mode === 'full' && directorExporting && (
                <View style={st.fullModeProgressWrap} testID="replay-theater-recording-progress">
                  <View style={st.recordProgressTrack}>
                    <View
                      style={[
                        st.recordProgressFill,
                        st.directorProgressFill,
                        { width: `${Math.max(6, Math.round(directorProgress * 100))}%` },
                      ]}
                    />
                  </View>
                </View>
              )}

              {/* Status Banner (Recording, Director's Cut, PNG Capture, Share Link Feedback) */}
              {statusNote ? (
                <Text
                  style={st.statusNote}
                  testID="highlight-reel-status"
                  onLayout={e => {
                    const next = Math.ceil(e.nativeEvent.layout.height);
                    if (next > 0) setStatusNoteH(prev => (prev === next ? prev : next));
                  }}
                >
                  {statusNote}
                </Text>
              ) : null}

              {/* Unified Action Bar (Consistent across Leaderboard, Post-Fight & Shared Replay) */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={st.footerScroll}
                contentContainerStyle={[
                  st.footerActions,
                  !replay && st.footerActionsCentered,
                ]}
                onLayout={e => {
                  const next = Math.ceil(e.nativeEvent.layout.height);
                  if (next > 0) setFooterH(prev => (prev === next ? prev : next));
                }}
              >
                {mode === 'highlights' && effectivePlan && canRenderServerVideo && (
                  <>
                    <TouchableOpacity
                      testID="highlight-reel-save-video"
                      onPress={() => {
                        sfx('confirm');
                        void exportServerClip(clipFormat);
                      }}
                      disabled={busyExporting}
                      style={[st.footerBtn, st.footerBtnGold, busyExporting && st.disabledOpacity]}
                      hitSlop={HIT_SLOP}
                      activeOpacity={0.85}
                    >
                      <Icon name="delapouite/sparkles" size={14} color={INK} />
                      <Text style={st.footerBtnText}>
                        {recording ? 'Rendering 60fps…' : 'Save 60fps Video'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      testID="highlight-reel-directors-cut"
                      onPress={() => {
                        sfx('confirm');
                        void exportDirectorsCut(directorDuration);
                      }}
                      disabled={busyExporting}
                      style={[st.footerBtn, st.footerBtnDirector, busyExporting && st.disabledOpacity]}
                      hitSlop={HIT_SLOP}
                      activeOpacity={0.85}
                    >
                      <Icon name="delapouite/theater" size={14} color={COLORS.canvasWhite} noShadow />
                      <Text style={st.footerBtnDirectorText}>
                        {directorExporting
                          ? directorStageLabel || "Director's Cut…"
                          : `Director's Cut · ${directorDuration}s`}
                      </Text>
                    </TouchableOpacity>
                  </>
                )}

                {mode === 'highlights' && effectivePlan && !canRenderServerVideo && capability.canCaptureDomPng && (
                  <TouchableOpacity
                    testID="replay-theater-save-png"
                    onPress={() => void handleSaveCardPng()}
                    disabled={savingPng}
                    style={[st.footerBtn, st.footerBtnGold, savingPng && st.disabledOpacity]}
                    hitSlop={HIT_SLOP}
                    activeOpacity={0.85}
                  >
                    <Icon name="delapouite/post-stamp" size={14} color={INK} />
                    <Text style={st.footerBtnText}>{savingPng ? 'Saving…' : 'Save Card PNG'}</Text>
                  </TouchableOpacity>
                )}

                {mode === 'full' && replay && (onSaveVideo || canShowHighlightsTab) && (
                  <TouchableOpacity
                    testID="spectator-save-video"
                    onPress={() => {
                      if (onSaveVideo) {
                        onSaveVideo({
                          replay,
                          stageRef: stageContainerRef,
                          jumpToPeak: handleJumpToPeak,
                        });
                        return;
                      }
                      switchMode('highlights', canRenderServerVideo);
                    }}
                    disabled={savingVideo || busyExporting}
                    style={[st.footerBtn, (savingVideo || busyExporting) && st.disabledOpacity]}
                    hitSlop={HIT_SLOP}
                    activeOpacity={0.85}
                  >
                    <Icon name="delapouite/sparkles" size={14} color={INK} />
                    <Text style={st.footerBtnText}>
                      {savingVideo
                        ? `Saving ${Math.round(videoProgress * 100)}%…`
                        : canRenderServerVideo
                          ? 'Save 60fps Video'
                          : 'Highlight Reel'}
                    </Text>
                  </TouchableOpacity>
                )}

                {mode === 'full' && replay && canRenderServerVideo && (
                  <View style={st.fullDirectorCluster}>
                    <TouchableOpacity
                      testID="spectator-directors-cut"
                      onPress={() => {
                        sfx('confirm');
                        void exportDirectorsCut(directorDuration);
                      }}
                      disabled={savingVideo || busyExporting}
                      style={[
                        st.footerBtn,
                        st.footerBtnDirector,
                        (savingVideo || busyExporting) && st.disabledOpacity,
                      ]}
                      hitSlop={HIT_SLOP}
                      activeOpacity={0.85}
                    >
                      <Icon name="delapouite/theater" size={14} color={COLORS.canvasWhite} noShadow />
                      <Text style={st.footerBtnDirectorText}>
                        {directorExporting
                          ? directorStageLabel || "Director's Cut…"
                          : `Director's Cut · ${directorDuration}s`}
                      </Text>
                    </TouchableOpacity>
                    <View style={st.directorDurationGroup} testID="spectator-director-duration-picker">
                      {DIRECTOR_DURATIONS.map(sec => {
                        const active = directorDuration === sec;
                        return (
                          <TouchableOpacity
                            key={sec}
                            testID={`spectator-director-duration-${sec}`}
                            disabled={savingVideo || busyExporting}
                            onPress={() => {
                              sfx('click');
                              setDirectorDuration(sec);
                            }}
                            style={[
                              st.durationPill,
                              active && st.durationPillActive,
                              (savingVideo || busyExporting) && st.disabledOpacity,
                            ]}
                            activeOpacity={0.85}
                          >
                            <Text
                              style={[
                                st.durationPillText,
                                active && st.durationPillTextActive,
                              ]}
                            >
                              {sec}s
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                <TouchableOpacity
                  testID="replay-theater-share-link"
                  onPress={() => void handleShareLink()}
                  disabled={sharingLink}
                  style={[st.footerBtn, sharingLink && st.disabledOpacity]}
                  hitSlop={HIT_SLOP}
                  activeOpacity={0.85}
                >
                  <Icon name="lorc/return-arrow" size={14} color={INK} />
                  <Text style={st.footerBtnText}>
                    {sharingLink ? 'Sharing…' : 'Share Link'}
                  </Text>
                </TouchableOpacity>

                {onCopyBuild && replay && replay.mode === 'adventure' && (
                  <TouchableOpacity
                    testID="spectator-copy-build"
                    onPress={() => onCopyBuild(replay)}
                    style={st.footerBtn}
                    hitSlop={HIT_SLOP}
                    activeOpacity={0.85}
                  >
                    <Icon name="lorc/belt-buckles" size={14} color={INK} />
                    <Text style={st.footerBtnText}>Copy Build</Text>
                  </TouchableOpacity>
                )}

                {onChallenge && replay && (
                  <TouchableOpacity
                    testID="spectator-challenge"
                    onPress={() => onChallenge(replay)}
                    style={[st.footerBtn, st.footerBtnGold]}
                    hitSlop={HIT_SLOP}
                    activeOpacity={0.85}
                  >
                    <Icon name="lorc/crossed-swords" size={14} color={PAPER.ink} noShadow />
                    <Text style={st.footerBtnText}>Challenge {safeViewerName}</Text>
                  </TouchableOpacity>
                )}
              </ScrollView>
            </Animated.View>
            </CorrugatedFrame>
          </Animated.View>
        </AnchorsProvider>
      </View>

      {/* Reuse single WeaponExplainer for inspecting any weapon in the build */}
      {inspectedWeapon && (
        <MotionModal visible interactive transparent onRequestClose={() => setInspectedWeapon(null)}>
          <View
            style={[
              st.explainerOverlay,
              {
                paddingTop: Math.max(16, insets.top + 8),
                paddingBottom: Math.max(16, insets.bottom + 8),
                paddingLeft: Math.max(16, insets.left),
                paddingRight: Math.max(16, insets.right),
              },
            ]}
          >
            <CorrugatedFrame
              framePadding={6}
              corrugatedDepth={4}
              innerTone="cream"
              showStackedPages={false}
              style={st.explainerOuter}
              innerStyle={[st.explainerCard, { maxHeight: Math.floor(winH * 0.82) }]}
            >
              <ScrollView style={st.bodyScroll} bounces={false}>
                <WeaponExplainer
                  weapon={getArmoryWeapon(inspectedWeapon.id) ?? inspectedWeapon}
                  build={runState?.weaponBuilds?.[inspectedWeapon.id] ?? effectivePlan?.weaponBuilds?.[inspectedWeapon.id]}
                  evolutionMode="preview"
                  equippedEvolutionId={
                    runState?.equippedEvolutions?.[inspectedWeapon.id] ??
                    effectivePlan?.equippedEvolutions?.[inspectedWeapon.id] ??
                    null
                  }
                  unlockedEvolutionIds={
                    runState?.unlockedWeaponEvolutions ?? effectivePlan?.unlockedEvolutionIds
                  }
                  evolutionUnlockContext={
                    (replay?.mode ?? effectivePlan?.mode) === 'summit' ? 'summit' : 'adventure'
                  }
                  defaultOpen
                />
              </ScrollView>
              <TouchableOpacity
                testID="replay-theater-explainer-close"
                style={st.explainerClose}
                onPress={() => setInspectedWeapon(null)}
                hitSlop={HIT_SLOP}
                activeOpacity={0.85}
              >
                <Text style={st.explainerCloseText}>Close</Text>
              </TouchableOpacity>
            </CorrugatedFrame>
          </View>
        </MotionModal>
      )}
    </MotionModal>
  );
};

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdropScrim: {
    backgroundColor: 'rgba(24, 18, 14, 0.8)',
  },
  cardOuter: {
    width: '100%',
    maxWidth: 468,
    flexShrink: 1,
  },
  cardCorrugated: {
    width: '100%',
    flexShrink: 1,
  },
  card: {
    width: '100%',
    flexShrink: 1,
    backgroundColor: PAPER.cream,
    overflow: 'hidden',
  },
  header: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: PAPER.gold,
    borderBottomWidth: 2,
    borderColor: PAPER.kraftDark,
    overflow: 'hidden',
  },
  headerStitch: {
    position: 'absolute',
    left: 4,
    right: 4,
    bottom: 3,
    height: 0,
    borderBottomWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(92, 61, 20, 0.42)',
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: PAPER.inkMuted,
  },
  title: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '900',
    color: PAPER.ink,
    flexShrink: 1,
  },
  copyIdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  copyIdPillCopied: {
    backgroundColor: '#D4F0EC',
    borderColor: PAPER.teal,
  },
  copyIdPillText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  copyIdPillTextCopied: {
    color: PAPER.teal,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTabBar: {
    flexDirection: 'row',
    flexShrink: 0,
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: PAPER.creamDeep,
    borderBottomWidth: 1.5,
    borderColor: PAPER.kraftDark,
  },
  modeTab: {
    flex: 1,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  modeTabActive: {
    backgroundColor: PAPER.ink,
    borderColor: '#1B140F',
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
  },
  modeTabTextActive: {
    color: PAPER.cream,
  },
  bodyWrap: {
    flexShrink: 1,
    minHeight: 0,
  },
  bodyScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  emptyStage: {
    padding: 28,
    alignItems: 'center',
    gap: 8,
    backgroundColor: PAPER.creamDeep,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: PAPER.ink,
  },
  emptySub: {
    fontSize: 12.5,
    color: PAPER.inkMuted,
    textAlign: 'center',
  },
  scrubberWrap: {
    backgroundColor: PAPER.creamDeep,
    borderTopWidth: 1.5,
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 4,
    gap: 4,
  },
  scrubberHitArea: {
    position: 'relative',
    justifyContent: 'center',
    height: 22,
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: PAPER.kraftLight,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
  },
  progressFill: {
    height: '100%',
    backgroundColor: PAPER.teal,
  },
  markerPin: {
    position: 'absolute',
    top: 4,
    marginLeft: -5,
    width: 10,
    height: 14,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: PAPER.ink,
  },
  markerChipsRow: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 2,
  },
  markerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 28,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.ink,
  },
  markerChipActive: {
    borderWidth: 2.5,
  },
  markerChipText: {
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: PAPER.creamDeep,
    borderTopWidth: 1,
    borderColor: PAPER.kraftLight,
    gap: 6,
  },
  controlGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  pillBtnActive: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
  },
  pillBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  pillBtnTextActive: {
    color: PAPER.cream,
  },
  peakBtn: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldDark,
  },
  highlightsOuter: {
    alignItems: 'center',
    backgroundColor: PAPER.cream,
    flexShrink: 1,
    minHeight: 0,
  },
  highlightsChrome: {
    alignSelf: 'stretch',
    flexShrink: 0,
  },
  stageViewport: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 6,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: PAPER.ink,
    backgroundColor: '#1C1917',
  },
  scaleWrap: {
    width: REEL_W,
    height: REEL_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reelCanvas: {
    width: REEL_W,
    height: REEL_H,
    backgroundColor: COLORS.paperBeige,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  reelBody: {
    flex: 1,
    minHeight: 0,
  },
  act1Wrap: {
    flex: 1,
    minHeight: 0,
    backgroundColor: COLORS.paperBeige,
  },
  act1Masthead: {
    backgroundColor: '#1C1917',
    paddingHorizontal: 8,
    paddingTop: 3,
    paddingBottom: 3,
    borderBottomWidth: 1.5,
    borderColor: '#F5B800',
    gap: 2.5,
  },
  act1TopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  act1Eyebrow: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: COLORS.actionYellow,
    flex: 1,
    minWidth: 0,
  },
  act1MastheadBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  act1HighlightPill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.55)',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  act1HighlightPillClincher: {
    backgroundColor: '#9F1239',
    borderColor: COLORS.actionYellow,
  },
  act1HighlightText: {
    fontSize: 9,
    fontWeight: '900',
    color: COLORS.canvasWhite,
  },
  act1HighlightTextClincher: {
    color: COLORS.actionYellow,
  },
  clipCountPill: {
    backgroundColor: '#F5B800',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  clipCountText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: INK,
  },
  stepTrack: {
    flexDirection: 'row',
    gap: 3,
  },
  stepSeg: {
    flex: 1,
    height: 2.5,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  stepSegDone: {
    backgroundColor: COLORS.logicTeal,
  },
  stepSegActive: {
    backgroundColor: COLORS.actionYellow,
  },
  act1Stage: {
    flex: 1,
  },
  act2Wrap: {
    flex: 1,
    minHeight: 0,
    backgroundColor: COLORS.paperBeige,
  },
  act2GraphWrap: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  fallbackBuildBox: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: INK,
    padding: 10,
    gap: 8,
    alignItems: 'center',
  },
  fallbackBuildTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    color: INK,
  },
  reelFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: '#1C1917',
    borderTopWidth: 1.5,
    borderColor: '#F5B800',
  },
  reelBrand: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1.3,
    color: COLORS.actionYellow,
    flexShrink: 1,
  },
  reelFooterCode: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#E7E0D5',
    flexShrink: 1,
  },
  recordProgressWrap: {
    alignSelf: 'stretch',
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  recordProgressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: PAPER.kraftLight,
    borderWidth: 1,
    borderColor: PAPER.kraftDark,
    overflow: 'hidden',
  },
  recordProgressFill: {
    height: '100%',
    backgroundColor: PAPER.crimson,
  },
  directorProgressFill: {
    backgroundColor: PAPER.teal,
  },
  fullModeProgressWrap: {
    alignSelf: 'stretch',
    paddingHorizontal: 12,
    paddingVertical: 5,
    backgroundColor: PAPER.creamDeep,
    borderTopWidth: 1,
    borderColor: PAPER.kraftLight,
  },
  reelControlsRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: PAPER.creamDeep,
    borderTopWidth: 1.5,
    borderColor: PAPER.kraftDark,
  },
  ctrlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  ctrlPillActive: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
  },
  ctrlText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  ctrlTextActive: {
    color: PAPER.cream,
  },
  capabilityNote: {
    alignSelf: 'stretch',
    paddingHorizontal: 12,
    paddingBottom: 6,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
    textAlign: 'center',
    backgroundColor: PAPER.creamDeep,
  },
  statusNote: {
    alignSelf: 'stretch',
    flexShrink: 0,
    paddingHorizontal: 12,
    paddingVertical: 5,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.teal,
    textAlign: 'center',
    backgroundColor: PAPER.cream,
    borderTopWidth: 1,
    borderColor: PAPER.kraftLight,
  },
  footerScroll: {
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: PAPER.cream,
    borderTopWidth: 1.5,
    borderColor: PAPER.kraftDark,
  },
  footerActions: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  footerActionsCentered: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  footerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  footerBtnGold: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldDark,
  },
  footerBtnDirector: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
  },
  footerBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
  },
  footerBtnDirectorText: {
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.cream,
  },
  fullDirectorCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  disabledOpacity: {
    opacity: 0.55,
  },
  explainerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(24, 18, 14, 0.74)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  explainerOuter: {
    width: '100%',
    maxWidth: 428,
    flexShrink: 1,
  },
  explainerCard: {
    width: '100%',
    flexShrink: 1,
    backgroundColor: PAPER.cream,
    padding: 12,
    gap: 10,
  },
  explainerClose: {
    alignSelf: 'center',
    minHeight: 38,
    paddingHorizontal: 24,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.goldDark,
    backgroundColor: PAPER.gold,
    justifyContent: 'center',
  },
  explainerCloseText: {
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.ink,
  },
  formatRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 4,
    paddingHorizontal: 6,
    paddingBottom: 4,
  },
  formatPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  formatPillActive: {
    backgroundColor: PAPER.ink,
    borderColor: '#1B140F',
  },
  formatPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  formatPillTextActive: {
    color: PAPER.gold,
  },
  directorDurationGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingLeft: 4,
  },
  durationPill: {
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  durationPillActive: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
  },
  durationPillText: {
    fontSize: 10,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    color: PAPER.ink,
  },
  durationPillTextActive: {
    color: PAPER.cream,
  },
});

export default ReplayTheaterModal;
