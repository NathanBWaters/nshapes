/**
 * Unified Real-React Highlight Reel Player & Video Exporter (`HighlightReelModal`).
 *
 * Plays and records a 9:16 vertical highlight reel built 100% from the REAL
 * shared React game components — zero duplicated Canvas2D game drawings:
 *
 *   - **Act 1 (Gameplay Highlights):** Plays the Top 5 coolest / highest-impact
 *     matches in chronological order PLUS the Final Clincher knockout match on
 *     the shared `BattleReplayStage` (`FighterAvatar`, `EnemyAvatar`, `GearBelt`,
 *     `MultiplierIgnition`, 12-card `Card` board, `FxStage`, biome arena, and
 *     live mastered Web Audio).
 *   - **Act 2 (Animated Graphs & Build Stats):** Transitions into the shared
 *     `BattleResultsHeroBand`, `BattleResultsScoreStrip`, `ResultStars`, and
 *     `BattleDamageStory` (3-second animated cumulative over-time damage graph,
 *     golden playhead, peak sparks, real weapon voices, and animated Brotato
 *     weapon/evolution/skill damage bars).
 *
 * When recording (`autoRecord` or tapping "Save Video"), `videoCapture.ts`
 * captures the live rendered React DOM subtree (`stageRef`) + real Web Audio
 * (`chip.tapAudioStream()`) straight to MP4/WebM with zero visual duplication.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import { EASE, MS } from '@/utils/motion';
import { band, sfx } from '@/audio';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { restingPassiveState } from '@/adventure/engine/passives';
import {
  AnchorsProvider,
  GearBelt,
  fxClock,
  scriptFor,
  useAnchors,
  useFightFx,
} from '@/adventure/fx';
import BattleDamageStory, { STORY_SWEEP_MS } from '@/adventure/components/BattleDamageStory';
import BattleReplayStage from '@/adventure/components/BattleReplayStage';
import {
  BattleResultsHeroBand,
  BattleResultsScoreStrip,
  type ResultsScoreTile,
} from '@/adventure/components/BattleResultsChrome';
import { INK, StarRow } from '@/adventure/components/ui';
import type { RunState } from '@/adventure/types';
import type { HighlightReelPlan } from '../highlightReel';
import { formatClearTime } from '../protocol';
import {
  captureElementPngBlob,
  isOnDeviceVideoCaptureSupported,
  startLiveElementVideoRecording,
  type HighlightVideoResult,
  type LiveElementRecordingHandle,
} from '../videoCapture';

export type HighlightReelAct = 'highlights' | 'summary';

export interface HighlightReelModalProps {
  visible: boolean;
  plan: HighlightReelPlan | null;
  /** Automatically begin recording the live React stage to MP4/WebM on open. */
  autoRecord?: boolean;
  onClose: () => void;
  onVideoExported?: (result: HighlightVideoResult) => void;
  testID?: string;
}

const REEL_W = 360;
const REEL_H = 640;
const SUMMARY_HOLD_AFTER_CRESCENDO_MS = 950;
const SUMMARY_FALLBACK_HOLD_MS = 2800;

const noop = () => {};

const HighlightReelModal: React.FC<HighlightReelModalProps> = ({
  visible,
  plan,
  autoRecord = false,
  onClose,
  onVideoExported,
  testID = 'highlight-reel-modal',
}) => {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const anchors = useAnchors();
  const fx = useFightFx({ anchors, reduced: reducedMotion });

  const reelStageRef = useRef<View | null>(null);
  const recorderRef = useRef<LiveElementRecordingHandle | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const savedSlowRef = useRef<number | null>(null);
  const recordingRef = useRef(false);
  const fxPlayRef = useRef(fx.play);
  fxPlayRef.current = fx.play;
  const anchorsMeasureRef = useRef(anchors.measure);
  anchorsMeasureRef.current = anchors.measure;
  const onVideoExportedRef = useRef(onVideoExported);
  onVideoExportedRef.current = onVideoExported;
  const autoStartedPlanRef = useRef<HighlightReelPlan | null>(null);

  const [act, setAct] = useState<HighlightReelAct>('highlights');
  const [clipIdx, setClipIdx] = useState(0);
  const [playNonce, setPlayNonce] = useState(0);
  const [recording, setRecording] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [framesCaptured, setFramesCaptured] = useState(0);

  const canCaptureVideo = useMemo(() => isOnDeviceVideoCaptureSupported(), []);

  // Scale the 360×640 vertical reel cleanly to fit any phone viewport while preserving exact 9:16 proportions
  const availW = Math.max(240, winW - Math.max(20, insets.left + insets.right) - 20);
  const availH = Math.max(360, winH - insets.top - insets.bottom - 148);
  const previewScale = Math.min(1, availW / REEL_W, availH / REEL_H);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  const stopRecorder = useCallback((cancelOnly: boolean) => {
    const handle = recorderRef.current;
    recorderRef.current = null;
    recordingRef.current = false;
    setRecording(false);
    if (!handle) return null;
    if (cancelOnly) {
      handle.cancel();
      return null;
    }
    return handle.stopAndExport();
  }, []);

  const restoreFxClock = useCallback(() => {
    if (savedSlowRef.current !== null) {
      fxClock.slow = savedSlowRef.current;
      savedSlowRef.current = null;
    }
  }, []);

  // Cleanup everything on close or unmount
  useEffect(() => {
    if (!visible) {
      autoStartedPlanRef.current = null;
      clearTimers();
      stopRecorder(true);
      restoreFxClock();
    }
    return () => {
      clearTimers();
      stopRecorder(true);
      restoreFxClock();
    };
  }, [visible, clearTimers, stopRecorder, restoreFxClock]);

  const actOpacity = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(actOpacity);
    if (reducedMotion) {
      actOpacity.value = 1;
      return;
    }
    actOpacity.value = 0.01;
    actOpacity.value = withTiming(1, { duration: MS.quick, easing: EASE.enter });
    return () => cancelAnimation(actOpacity);
  }, [act, clipIdx, reducedMotion, actOpacity]);

  const actFadeStyle = useAnimatedStyle(() => ({
    opacity: actOpacity.value,
  }));

  const finalizeRecordingIfActive = useCallback(async () => {
    if (!recordingRef.current) return;
    setStatusNote('Finalizing video…');
    const promise = stopRecorder(false);
    if (!promise) return;
    const result = await promise;
    setStatusNote(result.message);
    onVideoExportedRef.current?.(result);
  }, [stopRecorder]);

  const beginReelPlayback = useCallback(
    (shouldRecord: boolean) => {
      if (!plan) return;
      clearTimers();
      stopRecorder(true);
      setStatusNote(shouldRecord ? 'Recording real gameplay highlights…' : null);
      setFramesCaptured(0);

      if (savedSlowRef.current === null) {
        savedSlowRef.current = fxClock.slow;
      }

      const startAct: HighlightReelAct = plan.clips.length > 0 ? 'highlights' : 'summary';
      setAct(startAct);
      setClipIdx(0);
      setPlayNonce(n => n + 1);

      if (shouldRecord && Platform.OS === 'web' && canCaptureVideo) {
        // Wait 1 frame so the 9:16 stage ref is mounted & laid out before starting MediaRecorder
        timersRef.current.push(
          setTimeout(() => {
            const domEl = reelStageRef.current as unknown as HTMLElement | null;
            if (!domEl || typeof domEl.getBoundingClientRect !== 'function') {
              setStatusNote('Stage unavailable for video capture.');
              return;
            }
            const handle = startLiveElementVideoRecording({
              element: domEl,
              fileBaseName: `nshapes-highlight-${plan.replayId ?? plan.build.levelId ?? plan.mode}`,
              width: 720,
              height: 1280,
              fps: 24,
              onFrame: n => setFramesCaptured(n),
            });
            if (!handle) {
              setStatusNote('Video recorder unavailable on this browser.');
              return;
            }
            recorderRef.current = handle;
            recordingRef.current = true;
            setRecording(true);
          }, 80),
        );
      }

      // Schedule every highlight clip beat + smooth handoff into Act 2 (Animated Graphs & Build)
      let cursorMs = 120;
      plan.clips.forEach((clip, idx) => {
        timersRef.current.push(
          setTimeout(() => {
            setAct('highlights');
            setClipIdx(idx);
            setPlayNonce(n => n + 1);
            if (recordingRef.current) {
              setStatusNote(`Recording Highlight ${idx + 1}/${plan.clips.length} (${clip.badge})…`);
            }
            fxClock.slow = reducedMotion ? 1 : 1 / clip.speed;
            // Fire real FxStage cascade right after board slot anchors settle
            timersRef.current.push(
              setTimeout(() => {
                anchorsMeasureRef.current();
                const script = scriptFor(clip.snapshot.events, {
                  weapons: clip.snapshot.weapons,
                  reduced: reducedMotion,
                });
                fxPlayRef.current(script);
              }, 75),
            );
          }, cursorMs),
        );
        cursorMs += clip.holdMs;
      });

      // Transition into Act 2: Real BattleResultsHeroBand + BattleResultsScoreStrip + Animated BattleDamageStory
      timersRef.current.push(
        setTimeout(() => {
          fxClock.slow = 1;
          setAct('summary');
          setPlayNonce(n => n + 1);
          if (recordingRef.current) {
            setStatusNote('Recording animated graphs & build stats…');
          }
          if (plan.won) {
            band.cue('star', { amount: Math.max(1, plan.stars) });
          }
        }, cursorMs),
      );

      const summaryDurationMs = plan.damageStory
        ? STORY_SWEEP_MS + 220 + SUMMARY_HOLD_AFTER_CRESCENDO_MS
        : SUMMARY_FALLBACK_HOLD_MS;

      timersRef.current.push(
        setTimeout(() => {
          void finalizeRecordingIfActive();
        }, cursorMs + summaryDurationMs),
      );
    },
    [plan, clearTimers, stopRecorder, canCaptureVideo, reducedMotion, finalizeRecordingIfActive],
  );

  // Expose a clean Web diagnostic hook while mounted so Playwright E2E can verify exact video-frame rasterization
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !visible) return;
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
  }, [visible]);

  // Auto-start ONCE per opened plan (never reset when fx state or tabs update!)
  useEffect(() => {
    if (!visible || !plan || !appActive) return;
    if (autoStartedPlanRef.current === plan) return;
    autoStartedPlanRef.current = plan;
    beginReelPlayback(autoRecord);
  }, [visible, plan, autoRecord, appActive, beginReelPlayback]);

  const activeClip = plan && plan.clips.length > 0 ? plan.clips[Math.min(clipIdx, plan.clips.length - 1)] : null;

  /** Lightweight RunState stub for `MultiplierIgnition` inside Act 1 `BattleReplayStage`. */
  const previewRun = useMemo(() => {
    if (!activeClip) return undefined;
    const snap = activeClip.snapshot;
    const zeroSynergy = {
      field_size: 0,
      destruction: 0,
      marks: 0,
      coins: 0,
      burn: 0,
      links: 0,
      holo: 0,
      graces: 0,
      hints: 0,
      vitality: 0,
      streaks: 0,
      hazards: 0,
      parries: 0,
      prism: 0,
      echoes: 0,
    };
    return {
      board: snap.boardBefore,
      connections: [],
      weapons: snap.weapons,
      skillNodes: [],
      weaponEvolutions: snap.weaponEvolutions ?? [],
      equippedEvolutions: plan?.equippedEvolutions ?? {},
      unlockedWeaponEvolutions: [],
      forgedEvolutions: [],
      synergy: zeroSynergy,
      synergyPeak: zeroSynergy,
      fightBaseDamageBonus: 0,
      cleanStreak: 0,
      maxCleanStreak: 0,
      growth: {},
      stats: { ...DEFAULT_PLAYER_STATS },
      passives: [],
      passive: restingPassiveState(),
      gear: {
        bounty: null,
        lastSetSlots: [],
        snowball: 0,
        album: [],
        glassBroken: false,
        glassSinceMs: 0,
        tarRow: null,
        potatoAtMs: 0,
        mirrorMemory: [],
        glassSparesUsed: 0,
      },
      ruleState: {},
      surge: null,
      parry: null,
      hearts: snap.heartsBefore ?? snap.entry.hearts,
      maxHearts: snap.maxHearts ?? snap.entry.hearts,
      foeHp: snap.foeHpBefore,
      foeMaxHp: snap.foeMaxHp,
      bonusDamagePerMatch: 0,
      nextSetMultiplier: 1,
      frozenMs: 0,
      combo: snap.entry.set?.combo ?? 0,
      matches: 0,
      mistakes: 0,
      setsThisWave: 0,
      elapsedMs: snap.entry.t,
    } as unknown as RunState;
  }, [activeClip, plan?.equippedEvolutions]);

  const activeIgnition = useMemo(() => {
    if (!activeClip?.snapshot.ignition) return null;
    return {
      ...activeClip.snapshot.ignition,
      id: activeClip.snapshot.ignition.id * 1000 + playNonce,
    };
  }, [activeClip?.snapshot.ignition, playNonce]);

  const scoreTiles = useMemo<ResultsScoreTile[]>(() => {
    if (!plan) return [];
    return [
      {
        key: 'dpm',
        label: 'DMG / MIN',
        value: plan.stats.dpm.toLocaleString('en-US'),
        hot: true,
        testID: 'reel-stat-dpm',
      },
      {
        key: 'time',
        label: 'CLEAR TIME',
        value: formatClearTime(plan.stats.clearMs),
        testID: 'reel-stat-time',
      },
      {
        key: 'peak',
        label: 'PEAK HIT',
        value: plan.stats.biggestHit.toLocaleString('en-US'),
        testID: 'reel-stat-peak',
      },
    ];
  }, [plan]);

  const fallbackWeapons = useMemo(() => {
    if (!plan) return [];
    return plan.build.weapons
      .map(w => getArmoryWeapon(w.id, plan.weaponBuilds))
      .filter((w): w is NonNullable<typeof w> => Boolean(w));
  }, [plan]);

  const { rendered, closing, backdropStyle, panelStyle } = useModalMotion(
    visible && Boolean(plan),
    { travelY: 28 },
  );

  if (!rendered || !plan) return null;

  const totalSteps = plan.clips.length + 1;
  const activeStep = act === 'highlights' ? clipIdx : plan.clips.length;

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose} testID={testID}>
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

        <Animated.View style={[st.outerCard, panelStyle]}>
          {/* Modal Chrome Header (excluded from recorded video) */}
          <View style={st.chromeHeader}>
            <Icon name="delapouite/sparkles" size={16} color={INK} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.chromeEyebrow} numberOfLines={1}>
                {recording
                  ? `RECORDING LIVE GAMEPLAY (${framesCaptured} FRAMES)`
                  : 'HIGHLIGHT REEL · REAL GAMEPLAY + GRAPHS'}
              </Text>
              <Text style={st.chromeTitle} numberOfLines={1}>
                {plan.clips.length > 0
                  ? `${plan.clips.length} Highlight ${plan.clips.length === 1 ? 'Match' : 'Matches'} + Animated Stats`
                  : 'Animated Battle Stats'}
              </Text>
            </View>
            <TouchableOpacity
              testID="highlight-reel-close"
              onPress={() => {
                sfx('click');
                stopRecorder(true);
                onClose();
              }}
              style={st.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close highlight reel"
            >
              <Icon name="lorc/cross-mark" size={15} color={INK} />
            </TouchableOpacity>
          </View>

          {/* Centered 9:16 Vertical Stage Container */}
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
                <AnchorsProvider value={anchors}>
                  <Animated.View style={[st.reelBody, actFadeStyle]}>
                    {act === 'highlights' && activeClip ? (
                      <View style={st.act1Wrap} testID="highlight-reel-act-highlights">
                        {/* Act 1 Header Ribbon */}
                        <View style={st.act1Masthead}>
                          <View style={st.act1TopRow}>
                            <Text style={st.act1Eyebrow} numberOfLines={1}>
                              {plan.bannerText}
                            </Text>
                            <View style={st.clipCountPill}>
                              <Text style={st.clipCountText} numberOfLines={1}>
                                CLIP {activeClip.clipNumber}/{activeClip.totalClips}
                              </Text>
                            </View>
                          </View>
                          <Text style={st.act1Subtitle} numberOfLines={1}>
                            {plan.subtitle}
                          </Text>
                          {/* Chapter Progress Pills */}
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
                        </View>

                        {/* Shared Unified Real-React Battle Stage */}
                        <BattleReplayStage
                          anchors={anchors}
                          fx={fx}
                          fighter={activeClip.snapshot.fighter}
                          foeName={activeClip.snapshot.foeName}
                          foeIcon={activeClip.snapshot.foeIcon}
                          foeTier={activeClip.snapshot.foeTier ?? plan.foeTier}
                          biomeId={activeClip.snapshot.biomeId ?? plan.biomeId}
                          foeHpBefore={activeClip.snapshot.foeHpBefore}
                          foeHpAfter={activeClip.snapshot.foeHpAfter}
                          foeMaxHp={activeClip.snapshot.foeMaxHp}
                          weapons={activeClip.snapshot.weapons}
                          weaponEvolutions={activeClip.snapshot.weaponEvolutions}
                          boardCards={activeClip.snapshot.boardBefore}
                          ignition={activeIgnition}
                          previewRun={previewRun}
                          highlightBadge={{
                            badge: activeClip.badge,
                            damage: activeClip.damage,
                            clipLabel: activeClip.role === 'clincher' ? 'FINISHER' : undefined,
                            isClincher: activeClip.role === 'clincher',
                          }}
                          animateAvatars
                          cardsPaused={false}
                          reducedMotion={reducedMotion}
                          compact
                          style={st.act1Stage}
                          testID="highlight-reel-battle-stage"
                        />
                      </View>
                    ) : (
                      <View style={st.act2Wrap} testID="highlight-reel-act-summary">
                        {/* Shared Real Hero Band + Stars + 3 Competitive Score Tiles */}
                        <BattleResultsHeroBand
                          won={plan.won}
                          sunburstStars={plan.mode === 'adventure' ? plan.stars : plan.won ? 3 : 0}
                          reduced={reducedMotion}
                          bannerText={plan.bannerText}
                          title={plan.title}
                          titleCompact
                          reelCompact
                          subtitle={plan.subtitle}
                          matchup={{
                            fighter: plan.fighter,
                            health: 3,
                            maxHealth: 3,
                            won: plan.won,
                            cheer: plan.won,
                            stars: plan.stars,
                            foe: { name: plan.foeName, icon: plan.foeIcon, tier: plan.foeTier },
                            foeKnockedOut: plan.won,
                            koTagText: 'K.O.!',
                          }}
                        >
                          {plan.mode === 'adventure' && (
                            <StarRow stars={plan.stars} max={3} size={18} />
                          )}
                          <BattleResultsScoreStrip
                            tiles={scoreTiles}
                            delayStartMs={80}
                            reduced={reducedMotion}
                            testID="reel-score-strip"
                          />
                        </BattleResultsHeroBand>

                        {/* Shared Real Animated Over-Time Damage Graph & Weapon Build Breakdown */}
                        <View style={st.act2GraphWrap}>
                          {plan.damageStory ? (
                            <BattleDamageStory
                              key={`reel-story-${playNonce}`}
                              story={plan.damageStory}
                              title={
                                plan.damageStory.xAxisMode === 'floors'
                                  ? 'CLIMB BREAKDOWN'
                                  : 'DAMAGE & BUILD'
                              }
                              weaponBuilds={plan.weaponBuilds}
                              equippedEvolutions={plan.equippedEvolutions}
                              unlockedEvolutionIds={plan.unlockedEvolutionIds}
                              allEvolutionsUnlocked={plan.allEvolutionsUnlocked}
                              startDelayMs={140}
                              active
                              reduced={reducedMotion}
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
                                onInspect={noop}
                              />
                            </View>
                          ) : null}
                        </View>
                      </View>
                    )}
                  </Animated.View>
                </AnchorsProvider>

                {/* Crisp NShapes Watermark Footer inside the 9:16 video */}
                <View style={st.reelFooter}>
                  <Text style={st.reelBrand} numberOfLines={1}>
                    NSHAPES
                  </Text>
                  <Text style={st.reelFooterCode} numberOfLines={1}>
                    {plan.replayId ? `REPLAY #${plan.replayId}` : 'CAN YOU BEAT THIS RUN?'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* Status & Controls outside the recorded frame */}
          {statusNote ? (
            <Text style={st.statusNote} numberOfLines={1} testID="highlight-reel-status">
              {statusNote}
            </Text>
          ) : null}

          <View style={st.controlsRow}>
            {plan.clips.length > 0 && (
              <TouchableOpacity
                testID="highlight-reel-tab-highlights"
                onPress={() => {
                  sfx('click');
                  clearTimers();
                  setAct('highlights');
                  setClipIdx(0);
                  setPlayNonce(n => n + 1);
                }}
                style={[st.ctrlPill, act === 'highlights' && st.ctrlPillActive]}
                activeOpacity={0.85}
              >
                <Icon name="lorc/bright-explosion" size={13} color={act === 'highlights' ? COLORS.canvasWhite : INK} />
                <Text style={[st.ctrlText, act === 'highlights' && st.ctrlTextActive]}>
                  Highlights ({plan.clips.length})
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              testID="highlight-reel-tab-summary"
              onPress={() => {
                sfx('click');
                clearTimers();
                fxClock.slow = 1;
                setAct('summary');
                setPlayNonce(n => n + 1);
              }}
              style={[st.ctrlPill, act === 'summary' && st.ctrlPillActive]}
              activeOpacity={0.85}
            >
              <Icon name="delapouite/chart" size={13} color={act === 'summary' ? COLORS.canvasWhite : INK} />
              <Text style={[st.ctrlText, act === 'summary' && st.ctrlTextActive]}>Graphs &amp; Build</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="highlight-reel-replay"
              onPress={() => {
                sfx('click');
                beginReelPlayback(false);
              }}
              disabled={recording}
              style={[st.ctrlPill, recording && { opacity: 0.5 }]}
              activeOpacity={0.85}
            >
              <Icon name="lorc/cycle" size={13} color={INK} />
              <Text style={st.ctrlText}>Replay</Text>
            </TouchableOpacity>
            {canCaptureVideo && (
              <TouchableOpacity
                testID="highlight-reel-save-video"
                onPress={() => {
                  sfx('confirm');
                  beginReelPlayback(true);
                }}
                disabled={recording}
                style={[st.ctrlPill, st.ctrlPillGold, recording && { opacity: 0.7 }]}
                activeOpacity={0.85}
              >
                <Icon name="delapouite/sparkles" size={13} color={INK} />
                <Text style={st.ctrlText}>{recording ? 'Recording…' : 'Save Video'}</Text>
              </TouchableOpacity>
            )}
          </View>
        </Animated.View>
      </View>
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
    backgroundColor: 'rgba(18,18,18,0.84)',
  },
  outerCard: {
    alignItems: 'center',
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: INK,
    overflow: 'hidden',
    maxWidth: '96%',
  },
  chromeHeader: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.actionYellow,
    borderBottomWidth: 2,
    borderColor: INK,
  },
  chromeEyebrow: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
    color: INK,
    opacity: 0.75,
    flexShrink: 1,
  },
  chromeTitle: {
    fontSize: 13.5,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageViewport: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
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
    backgroundColor: '#1C1917',
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  reelBody: {
    flex: 1,
    overflow: 'hidden',
  },
  act1Wrap: {
    flex: 1,
    backgroundColor: COLORS.paperBeige,
  },
  act1Masthead: {
    backgroundColor: '#1C1917',
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 7,
    gap: 4,
    borderBottomWidth: 3,
    borderBottomColor: COLORS.actionYellow,
  },
  act1TopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  act1Eyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    color: '#FFE033',
    flex: 1,
    minWidth: 0,
  },
  clipCountPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255,253,245,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245,184,0,0.65)',
  },
  clipCountText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#FFFDF5',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  act1Subtitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFDF5',
    flexShrink: 1,
  },
  stepTrack: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 2,
  },
  stepSeg: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,253,245,0.2)',
  },
  stepSegDone: {
    backgroundColor: COLORS.logicTeal,
  },
  stepSegActive: {
    backgroundColor: COLORS.actionYellow,
  },
  act1Stage: {
    flex: 1,
    justifyContent: 'center',
  },
  act2Wrap: {
    flex: 1,
    backgroundColor: COLORS.paperBeige,
  },
  act2GraphWrap: {
    flex: 1,
    padding: 8,
    justifyContent: 'flex-start',
  },
  fallbackBuildBox: {
    backgroundColor: '#FAF7F0',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: INK,
    padding: 10,
    gap: 8,
  },
  fallbackBuildTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: INK,
  },
  reelFooter: {
    height: 28,
    paddingHorizontal: 12,
    backgroundColor: '#1C1917',
    borderTopWidth: 2,
    borderTopColor: COLORS.actionYellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  reelBrand: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.6,
    color: COLORS.actionYellow,
    flexShrink: 1,
  },
  reelFooterCode: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#E7E0D5',
    flexShrink: 1,
  },
  statusNote: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.logicTeal,
    paddingTop: 6,
    paddingHorizontal: 10,
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  ctrlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.paperBeige,
    borderWidth: 2,
    borderColor: INK,
  },
  ctrlPillActive: {
    backgroundColor: INK,
  },
  ctrlPillGold: {
    backgroundColor: COLORS.actionYellow,
  },
  ctrlText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  ctrlTextActive: {
    color: COLORS.canvasWhite,
  },
});

export default HighlightReelModal;
