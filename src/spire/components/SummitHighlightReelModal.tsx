/**
 * Starfall Summit — Animated Motion-Graphic Highlight Reel Modal.
 *
 * Choreographed 4-act broadcast stage (9:16 portrait, responsive on 375×667
 * mobile through desktop web) featuring live animated Mashimaro 16-bone rigs
 * in their real equipped outfits, diagonal whip-wipe transitions, GPU-only
 * accent color crossfades, kinetic editorial typography slams, spring-settled
 * bento stat tiles, intentional MVP drumroll slowdown, procedural audio
 * stingers, live DOM+Audio video export, 1-tap PNG Share Card, and seamless
 * handoff to the Summit Group Photo Studio.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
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
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line, Polygon, Rect } from 'react-native-svg';
import { band, sfx } from '@/audio';
import { FighterAvatar } from '@/components/fighters';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getEmoteById } from '@/rig/emotes';
import { shareImageBlob } from '@/social/share';
import {
  captureElementPngBlob,
  deliverVideoBlob,
  getVideoCaptureCapability,
  isOnDeviceVideoCaptureSupported,
  startLiveElementVideoRecording,
  type LiveElementRecordingHandle,
  type VideoCaptureCapability,
} from '@/social/videoCapture';
import { formatBigNumber } from '@/utils/bigNumber';
import { COLORS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING, STAGGER, STAYS, staggerDelay } from '@/utils/motion';
import type {
  SummitCrewMemberRecap,
  SummitGreatestHitMoment,
  SummitRecapBundle,
} from '../engine/summitRecap';

// ---------------------------------------------------------------------------
// Exported Contract & Pure Beat Builder
// ---------------------------------------------------------------------------

export interface SummitHighlightReelModalProps {
  visible: boolean;
  recap: SummitRecapBundle;
  onClose: () => void;
  onOpenGroupPhoto?: () => void;
}

export type SummitReelBeatKind =
  | 'cold_open'
  | 'member_spotlight'
  | 'greatest_hit_spotlight'
  | 'mvp_reveal'
  | 'finale';

export interface SummitReelBeat {
  id: string;
  kind: SummitReelBeatKind;
  actNumber: 1 | 2 | 3 | 4;
  label: string;
  durationMs: number;
  accentColor: string;
  member?: SummitCrewMemberRecap;
  moment?: SummitGreatestHitMoment;
}

const STAGE_W = 360;
const STAGE_H = 640;
const COLD_OPEN_MS = 2000;
const SPOTLIGHT_MS = 3200;
const MVP_TENSION_MS = 650;
const MVP_TOTAL_MS = 3500;
const FINALE_RECORD_HOLD_MS = 1500;
const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;

const INK = COLORS.deepOnyx;
const STAGE_BG = '#0B1020';
const CARD_DARK = '#151B2E';
const CARD_LIGHT = COLORS.ivoryCard;

/** Build the ordered 4-act broadcast beat sequence from a `SummitRecapBundle`. */
export function buildSummitReelBeats(recap: SummitRecapBundle): SummitReelBeat[] {
  const mvpMember = recap.crew.find(m => m.id === recap.mvpId) ?? recap.crew[0];
  const beats: SummitReelBeat[] = [
    {
      id: 'cold-open',
      kind: 'cold_open',
      actNumber: 1,
      label: 'COLD OPEN',
      durationMs: COLD_OPEN_MS,
      accentColor: recap.won ? '#F5B800' : COLORS.impactRed,
      member: mvpMember,
    },
  ];

  // Act 2: Spotlight every crew member in turn
  recap.crew.forEach((member, idx) => {
    beats.push({
      id: `spotlight-${member.id}-${idx}`,
      kind: 'member_spotlight',
      actNumber: 2,
      label: recap.isCoop ? `SPOTLIGHT ${idx + 1}/${recap.crew.length}` : 'HERO SPOTLIGHT',
      durationMs: SPOTLIGHT_MS,
      accentColor: member.color || COLORS.logicTeal,
      member,
    });
  });

  // Solo runs also get a dedicated top Greatest Hit spotlight beat from greatestHitsTimeline
  if (!recap.isCoop && recap.greatestHitsTimeline.length > 0) {
    const topMoment = recap.greatestHitsTimeline[0];
    const momentMember = recap.crew.find(m => m.id === topMoment.memberId) ?? mvpMember;
    beats.push({
      id: `greatest-hit-${topMoment.id}`,
      kind: 'greatest_hit_spotlight',
      actNumber: 2,
      label: 'GREATEST HIT',
      durationMs: SPOTLIGHT_MS,
      accentColor: topMoment.color || '#F5B800',
      member: momentMember,
      moment: topMoment,
    });
  }

  // Act 3: Dramatic slowdown -> Summit MVP Reveal
  beats.push({
    id: 'mvp-reveal',
    kind: 'mvp_reveal',
    actNumber: 3,
    label: 'SUMMIT MVP',
    durationMs: MVP_TOTAL_MS,
    accentColor: '#F5B800',
    member: mvpMember,
  });

  // Act 4: Interactive Crew Finale & Viral Handoff
  beats.push({
    id: 'crew-finale',
    kind: 'finale',
    actNumber: 4,
    label: 'CREW FINALE',
    durationMs: 0,
    accentColor: COLORS.logicTeal,
    member: mvpMember,
  });

  return beats;
}

/** Arrange 1–4 crew members so the MVP stands proudly centered on the Finale podium. */
function orderCrewForFinale(crew: readonly SummitCrewMemberRecap[]): SummitCrewMemberRecap[] {
  if (crew.length <= 2) return [...crew];
  const mvpIdx = crew.findIndex(m => m.isMvp);
  if (mvpIdx < 0) return [...crew];
  const mvp = crew[mvpIdx];
  const others = crew.filter((_, i) => i !== mvpIdx);
  if (crew.length === 3) {
    return [others[0], mvp, others[1]];
  }
  return [others[0], mvp, others[1], others[2]];
}

// ---------------------------------------------------------------------------
// Safe Audio Helpers (never throw in Jest / SSR / muted contexts)
// ---------------------------------------------------------------------------

function safeSfx(name: Parameters<typeof sfx>[0]): void {
  try {
    sfx(name);
  } catch {
    // ignore audio unavailability in Jest / SSR
  }
}

function safeBandCue(name: Parameters<typeof band.cue>[0], opts?: Parameters<typeof band.cue>[1]): void {
  try {
    band.cue(name, opts);
  } catch {
    // ignore audio unavailability
  }
}

function safeFighterCall(
  fighter: string,
  kind: 'signature' | 'cheer' | 'hurt' = 'cheer',
  bypassCooldown = false,
): void {
  try {
    band.fighterCall(fighter, kind, { bypassCooldown });
  } catch {
    // ignore audio unavailability
  }
}

// ---------------------------------------------------------------------------
// Sub-components: Progress Bar, Bento Stat Chip, Starburst & Act Views
// ---------------------------------------------------------------------------

interface StorySegmentProps {
  index: number;
  total: number;
  activeIndex: number;
  epoch: number;
  durationMs: number;
  playing: boolean;
  appActive: boolean;
  reduced: boolean;
  segWidth: number;
  onSelect: (index: number) => void;
}

const StorySegment: React.FC<StorySegmentProps> = ({
  index,
  activeIndex,
  epoch,
  durationMs,
  playing,
  appActive,
  reduced,
  segWidth,
  onSelect,
}) => {
  const fillProgress = useSharedValue(index < activeIndex ? 1 : 0);

  useEffect(() => {
    cancelAnimation(fillProgress);
    if (index < activeIndex) {
      fillProgress.value = 1;
      return;
    }
    if (index > activeIndex) {
      fillProgress.value = 0;
      return;
    }
    // Active beat
    if (durationMs <= 0) {
      fillProgress.value = 1;
      return;
    }
    if (!playing || !appActive) {
      // Freeze in place while paused or backgrounded
      return;
    }
    if (reduced) {
      fillProgress.value = 1;
      return;
    }
    fillProgress.value = 0;
    fillProgress.value = withTiming(1, {
      duration: durationMs,
      easing: EASE.linear,
      ...STAYS,
    });
    return () => cancelAnimation(fillProgress);
  }, [index, activeIndex, epoch, durationMs, playing, appActive, reduced, fillProgress]);

  const fillStyle = useAnimatedStyle(() => {
    const shift = (fillProgress.value - 1) * segWidth;
    return {
      transform: [{ translateX: shift }],
    };
  });

  return (
    <TouchableOpacity
      testID={`summit-reel-seg-${index}`}
      onPress={() => onSelect(index)}
      activeOpacity={0.85}
      hitSlop={{ top: 10, bottom: 10, left: 2, right: 2 }}
      style={[st.segTrack, { width: segWidth }]}
      accessibilityRole="button"
      accessibilityLabel={`Jump to beat ${index + 1}`}
    >
      <Animated.View style={[st.segFill, { width: segWidth }, fillStyle]} />
    </TouchableOpacity>
  );
};

interface BentoStatChipProps {
  label: string;
  value: string;
  accent?: string;
  index: number;
  total: number;
  beatKey: string;
  reduced: boolean;
}

const BentoStatChip: React.FC<BentoStatChipProps> = ({
  label,
  value,
  accent = COLORS.actionYellow,
  index,
  total,
  beatKey,
  reduced,
}) => {
  const ty = useSharedValue(reduced ? 0 : 18);
  const sc = useSharedValue(reduced ? 1 : 0.9);
  const op = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    cancelAnimation(ty);
    cancelAnimation(sc);
    cancelAnimation(op);
    if (reduced) {
      ty.value = 0;
      sc.value = 1;
      op.value = 1;
      return;
    }
    const delayMs = 150 + staggerDelay(index, total, STAGGER.item);
    ty.value = 18;
    sc.value = 0.9;
    op.value = 0;
    ty.value = withDelay(delayMs, withSpring(0, SPRING.lively));
    sc.value = withDelay(delayMs, withSpring(1, SPRING.lively));
    op.value = withDelay(delayMs, withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS }));
    return () => {
      cancelAnimation(ty);
      cancelAnimation(sc);
      cancelAnimation(op);
    };
  }, [beatKey, index, total, reduced, ty, sc, op]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [{ translateY: ty.value }, { scale: sc.value }],
  }));

  return (
    <Animated.View style={[st.bentoChip, animStyle]}>
      <View style={[st.bentoAccentRail, { backgroundColor: accent }]} />
      <Text style={st.bentoLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={st.bentoValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {value}
      </Text>
    </Animated.View>
  );
};

interface KineticTitleSlamProps {
  title: string;
  badgeIcon: SummitCrewMemberRecap['titleBadgeIcon'];
  accentColor: string;
  beatKey: string;
  reduced: boolean;
}

const KineticTitleSlam: React.FC<KineticTitleSlamProps> = ({
  title,
  badgeIcon,
  accentColor,
  beatKey,
  reduced,
}) => {
  const scale = useSharedValue(reduced ? 1 : SCALE.slam);
  const opacity = useSharedValue(reduced ? 1 : 0);
  const rot = useSharedValue(reduced ? -1.4 : -5.5);

  useEffect(() => {
    cancelAnimation(scale);
    cancelAnimation(opacity);
    cancelAnimation(rot);
    if (reduced) {
      scale.value = 1;
      opacity.value = 1;
      rot.value = -1.4;
      return;
    }
    scale.value = SCALE.slam;
    opacity.value = 0;
    rot.value = -5.5;
    scale.value = withDelay(70, withSpring(1, SPRING.lively));
    rot.value = withDelay(70, withSpring(-1.4, SPRING.lively));
    opacity.value = withDelay(70, withTiming(1, { duration: MS.feedback, easing: EASE.enter, ...STAYS }));
    return () => {
      cancelAnimation(scale);
      cancelAnimation(opacity);
      cancelAnimation(rot);
    };
  }, [beatKey, reduced, scale, opacity, rot]);

  const slamStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }, { rotate: `${rot.value}deg` }],
  }));

  return (
    <Animated.View style={[st.titleSlamSticker, { backgroundColor: accentColor }, slamStyle]}>
      <View style={st.titleSlamIconWrap}>
        <Icon name={badgeIcon} size={18} color={INK} />
      </View>
      <Text style={st.titleSlamText} numberOfLines={1}>
        {title}
      </Text>
    </Animated.View>
  );
};

interface AnticipationRigBounceProps {
  beatKey: string;
  reduced: boolean;
  children: React.ReactNode;
}

/** Disney anticipation crouch -> energetic upward hop -> playful settle wrapper for hero Mashimaro rigs. */
const AnticipationRigBounce: React.FC<AnticipationRigBounceProps> = ({
  beatKey,
  reduced,
  children,
}) => {
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const translateY = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(scaleX);
    cancelAnimation(scaleY);
    cancelAnimation(translateY);
    if (reduced) {
      scaleX.value = 1;
      scaleY.value = 1;
      translateY.value = 0;
      return;
    }
    // Anticipation gather -> upward stretch hop -> playful squash-and-settle
    scaleX.value = withSequence(
      withTiming(1.1, { duration: 70, easing: EASE.exitSoft }),
      withTiming(0.92, { duration: 120, easing: EASE.enter }),
      withSpring(1, SPRING.playful),
    );
    scaleY.value = withSequence(
      withTiming(0.9, { duration: 70, easing: EASE.exitSoft }),
      withTiming(1.09, { duration: 120, easing: EASE.enter }),
      withSpring(1, SPRING.playful),
    );
    translateY.value = withSequence(
      withTiming(7, { duration: 70, easing: EASE.exitSoft }),
      withTiming(-14, { duration: 120, easing: EASE.enter }),
      withSpring(0, SPRING.playful),
    );
    return () => {
      cancelAnimation(scaleX);
      cancelAnimation(scaleY);
      cancelAnimation(translateY);
    };
  }, [beatKey, reduced, scaleX, scaleY, translateY]);

  const bounceStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: translateY.value },
      { scaleX: scaleX.value },
      { scaleY: scaleY.value },
    ],
  }));

  return <Animated.View style={bounceStyle}>{children}</Animated.View>;
};

const STARBURST_RAYS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as const;

interface GoldenStarburstProps {
  active: boolean;
  appActive: boolean;
  reduced: boolean;
}

const GoldenStarburst: React.FC<GoldenStarburstProps> = ({ active, appActive, reduced }) => {
  const spin = useSharedValue(0);
  const bloom = useSharedValue(reduced ? 1 : 0.35);

  useEffect(() => {
    cancelAnimation(spin);
    cancelAnimation(bloom);
    if (!active) {
      bloom.value = 0;
      return;
    }
    if (reduced) {
      bloom.value = 1;
      spin.value = 0;
      return;
    }
    bloom.value = 0.35;
    bloom.value = withSpring(1, SPRING.playful);
    if (!appActive) {
      return () => {
        cancelAnimation(spin);
        cancelAnimation(bloom);
      };
    }
    spin.value = 0;
    spin.value = withRepeat(withTiming(360, { duration: 16000, easing: EASE.linear }), -1, false);
    return () => {
      cancelAnimation(spin);
      cancelAnimation(bloom);
    };
  }, [active, appActive, reduced, spin, bloom]);

  const burstStyle = useAnimatedStyle(() => ({
    opacity: bloom.value * 0.9,
    transform: [{ scale: bloom.value }, { rotate: `${spin.value}deg` }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[st.starburstWrap, burstStyle]}>
      <Svg width={290} height={290} viewBox="-145 -145 290 290">
        {STARBURST_RAYS.map(deg => (
          <G key={deg} rotation={deg}>
            <Polygon points="0,0 -13,-140 13,-140" fill="#FFE033" fillOpacity={0.2} />
          </G>
        ))}
        <Circle cx={0} cy={0} r={86} fill="#F5B800" fillOpacity={0.22} />
        <Circle cx={0} cy={0} r={54} fill="#FFE033" fillOpacity={0.26} />
      </Svg>
    </Animated.View>
  );
};

interface MvpTensionPulseProps {
  active: boolean;
  appActive: boolean;
  reduced: boolean;
}

const MvpTensionPulse: React.FC<MvpTensionPulseProps> = ({ active, appActive, reduced }) => {
  const pulse = useSharedValue(1);

  useEffect(() => {
    cancelAnimation(pulse);
    if (!active || !appActive || reduced) {
      pulse.value = 1;
      return;
    }
    pulse.value = 0.94;
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.06, { duration: 160, easing: EASE.enter }),
        withTiming(0.94, { duration: 160, easing: EASE.exitSoft }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(pulse);
  }, [active, appActive, reduced, pulse]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  return (
    <View style={st.tensionContainer} testID="summit-reel-mvp-tension">
      <Animated.View style={[st.tensionEmblem, pulseStyle]}>
        <Icon name="lorc/crown" size={44} color={COLORS.actionYellow} />
      </Animated.View>
      <Text style={st.tensionEyebrow}>HOLD EVERYTHING</Text>
      <Text style={st.tensionHeadline}>CROWNING THE SUMMIT MVP…</Text>
      <Text style={st.tensionSub}>LOCKING IN THE CLUTCH LEADER</Text>
    </View>
  );
};

// ---------------------------------------------------------------------------
// Main Component: SummitHighlightReelModal
// ---------------------------------------------------------------------------

export function SummitHighlightReelModal({
  visible,
  recap,
  onClose,
  onOpenGroupPhoto,
}: SummitHighlightReelModalProps): React.ReactElement | null {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const reduced = useReducedMotion();
  const appActive = useAppActive();
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible);

  const beats = useMemo(() => buildSummitReelBeats(recap), [recap]);
  const mvpBeatIndex = useMemo(() => beats.findIndex(b => b.kind === 'mvp_reveal'), [beats]);
  const finaleBeatIndex = useMemo(() => beats.findIndex(b => b.kind === 'finale'), [beats]);
  const mvpMember = useMemo(
    () => recap.crew.find(m => m.id === recap.mvpId) ?? recap.crew[0],
    [recap],
  );

  const [beatIndex, setBeatIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [playing, setPlaying] = useState(true);
  const [playbackEpoch, setPlaybackEpoch] = useState(0);
  const [emoteNonce, setEmoteNonce] = useState(1);
  const [mvpPhase, setMvpPhase] = useState<'tension' | 'revealed'>('revealed');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [sharingPng, setSharingPng] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingFrames, setRecordingFrames] = useState(0);
  const [prevAccent, setPrevAccent] = useState<string>(beats[0]?.accentColor ?? '#F5B800');
  const [capability, setCapability] = useState<VideoCaptureCapability>(() => ({
    canRecordVideo: isOnDeviceVideoCaptureSupported(),
    canCaptureDomPng: Platform.OS === 'web',
    mimeType: null,
  }));

  const stageRef = useRef<View | null>(null);
  const recorderRef = useRef<LiveElementRecordingHandle | null>(null);
  const recordingRef = useRef(false);
  const finalizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const beatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tensionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAccentRef = useRef<string>(beats[0]?.accentColor ?? '#F5B800');

  // Shared values for kinetic broadcast transitions
  const wipeProgress = useSharedValue(1);
  const slideX = useSharedValue(0);
  const slideOp = useSharedValue(1);
  const parallaxX = useSharedValue(0);
  const accentMorph = useSharedValue(1);
  const crownDropY = useSharedValue(0);
  const crownScale = useSharedValue(1);
  const coldHeadlineScale = useSharedValue(1);

  const activeBeat = beats[Math.min(beatIndex, Math.max(0, beats.length - 1))] ?? beats[0];

  // Probe browser video capture capability once when modal opens on web
  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    let alive = true;
    void getVideoCaptureCapability().then(cap => {
      if (alive) setCapability(cap);
    });
    return () => {
      alive = false;
    };
  }, [visible]);

  const clearScheduledTimers = useCallback(() => {
    if (beatTimerRef.current !== null) {
      clearTimeout(beatTimerRef.current);
      beatTimerRef.current = null;
    }
    if (tensionTimerRef.current !== null) {
      clearTimeout(tensionTimerRef.current);
      tensionTimerRef.current = null;
    }
    if (finalizeTimerRef.current !== null) {
      clearTimeout(finalizeTimerRef.current);
      finalizeTimerRef.current = null;
    }
  }, []);

  const stopActiveRecorder = useCallback((cancelOnly: boolean) => {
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

  // Reset state whenever modal opens
  useEffect(() => {
    if (!visible) {
      clearScheduledTimers();
      stopActiveRecorder(true);
      return;
    }
    setBeatIndex(0);
    setDirection(1);
    setPlaying(true);
    setEmoteNonce(n => n + 1);
    setMvpPhase(reduced ? 'revealed' : 'tension');
    setStatusNote(null);
    setRecordingFrames(0);
    const firstAccent = beats[0]?.accentColor ?? '#F5B800';
    setPrevAccent(firstAccent);
    lastAccentRef.current = firstAccent;
  }, [visible, recap, beats, reduced, clearScheduledTimers, stopActiveRecorder]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearScheduledTimers();
      stopActiveRecorder(true);
      cancelAnimation(wipeProgress);
      cancelAnimation(slideX);
      cancelAnimation(slideOp);
      cancelAnimation(parallaxX);
      cancelAnimation(accentMorph);
      cancelAnimation(crownDropY);
      cancelAnimation(crownScale);
      cancelAnimation(coldHeadlineScale);
    };
  }, [
    clearScheduledTimers,
    stopActiveRecorder,
    wipeProgress,
    slideX,
    slideOp,
    parallaxX,
    accentMorph,
    crownDropY,
    crownScale,
    coldHeadlineScale,
  ]);

  // Beat transition choreography + backdrop accent morph + procedural audio stingers
  useEffect(() => {
    if (!visible || !activeBeat) return;

    // 1. Backdrop GPU accent color crossfade
    const incomingAccent = activeBeat.accentColor;
    if (incomingAccent !== lastAccentRef.current) {
      setPrevAccent(lastAccentRef.current);
      lastAccentRef.current = incomingAccent;
    }
    cancelAnimation(accentMorph);
    if (reduced) {
      accentMorph.value = 1;
    } else {
      accentMorph.value = 0;
      accentMorph.value = withTiming(1, { duration: MS.panel, easing: EASE.enter, ...STAYS });
    }

    // 2. Diagonal whip-wipe slash bar + horizontal camera slide / parallax push
    cancelAnimation(wipeProgress);
    cancelAnimation(slideX);
    cancelAnimation(slideOp);
    cancelAnimation(parallaxX);
    cancelAnimation(coldHeadlineScale);

    if (reduced) {
      wipeProgress.value = 1;
      slideX.value = 0;
      slideOp.value = 1;
      parallaxX.value = 0;
      coldHeadlineScale.value = 1;
    } else {
      wipeProgress.value = 0;
      wipeProgress.value = withTiming(1, { duration: MS.move, easing: EASE.enter });

      slideX.value = direction * 46;
      slideX.value = withSpring(0, SPRING.settle);

      parallaxX.value = direction * 22;
      parallaxX.value = withSpring(0, SPRING.heavy);

      slideOp.value = 0.08;
      slideOp.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });

      if (activeBeat.kind === 'cold_open') {
        coldHeadlineScale.value = 1.28;
        coldHeadlineScale.value = withSpring(1, SPRING.lively);
      } else {
        coldHeadlineScale.value = 1;
      }
    }

    // 3. Re-warm video capture raster cache if recording
    if (recordingRef.current) {
      recorderRef.current?.refreshAssets();
      setStatusNote(`Recording ${beatIndex + 1}/${beats.length} · ${activeBeat.label}…`);
    }

    // 4. Beat-specific audio & Act 3 tension -> MVP crown drop choreography
    if (tensionTimerRef.current !== null) {
      clearTimeout(tensionTimerRef.current);
      tensionTimerRef.current = null;
    }

    if (activeBeat.kind === 'mvp_reveal') {
      if (reduced) {
        setMvpPhase('revealed');
        crownDropY.value = 0;
        crownScale.value = 1;
        if (appActive) {
          safeSfx('victory');
          safeBandCue('rankSeal');
        }
      } else {
        setMvpPhase('tension');
        if (appActive) {
          safeBandCue('warDrum');
          safeBandCue('killCamRiser');
        }
        tensionTimerRef.current = setTimeout(() => {
          tensionTimerRef.current = null;
          setMvpPhase('revealed');
          setEmoteNonce(n => n + 1);
          cancelAnimation(crownDropY);
          cancelAnimation(crownScale);
          crownDropY.value = -48;
          crownScale.value = SCALE.slam;
          crownDropY.value = withSpring(0, SPRING.playful);
          crownScale.value = withSpring(1, SPRING.playful);
          if (appActive) {
            safeSfx('victory');
            safeBandCue('rankSeal');
            if (mvpMember) {
              safeFighterCall(mvpMember.fighter, 'signature', true);
            }
          }
          if (recordingRef.current) {
            recorderRef.current?.refreshAssets();
          }
        }, MVP_TENSION_MS);
      }
    } else {
      setMvpPhase('revealed');
      if (appActive) {
        if (activeBeat.kind === 'cold_open') {
          safeSfx('whoosh');
          safeBandCue('starSwoosh');
        } else if (
          activeBeat.kind === 'member_spotlight' ||
          activeBeat.kind === 'greatest_hit_spotlight'
        ) {
          safeSfx('whoosh');
          safeBandCue('multStep', { slot: beatIndex });
          if (!reduced && activeBeat.member) {
            safeFighterCall(activeBeat.member.fighter, 'cheer', false);
          }
        } else if (activeBeat.kind === 'finale') {
          safeBandCue('storyClimax');
          safeSfx('star3');
        }
      }
    }

    return () => {
      if (tensionTimerRef.current !== null) {
        clearTimeout(tensionTimerRef.current);
        tensionTimerRef.current = null;
      }
    };
  }, [
    visible,
    beatIndex,
    playbackEpoch,
    activeBeat,
    beats.length,
    direction,
    reduced,
    appActive,
    mvpMember,
    accentMorph,
    wipeProgress,
    slideX,
    slideOp,
    parallaxX,
    coldHeadlineScale,
    crownDropY,
    crownScale,
  ]);

  // Auto-advance timer (pauses cleanly when paused, backgrounded, or at Finale)
  useEffect(() => {
    if (beatTimerRef.current !== null) {
      clearTimeout(beatTimerRef.current);
      beatTimerRef.current = null;
    }
    if (!visible || !playing || !appActive || !activeBeat) return;

    if (activeBeat.kind === 'finale') {
      // If actively recording video, hold Finale briefly then finalize & deliver
      if (recordingRef.current && finalizeTimerRef.current === null) {
        setStatusNote('Capturing Finale squad shot…');
        finalizeTimerRef.current = setTimeout(() => {
          finalizeTimerRef.current = null;
          void (async () => {
            const safeSeed = recap.seed.replace(/[^a-zA-Z0-9_-]/g, '-');
            const fileBaseName = `nshapes-summit-reel-${safeSeed}`;
            setStatusNote('Finalizing highlight video…');
            const exportRes = await stopActiveRecorder(false);
            if (!exportRes) return;
            if (exportRes.ok && exportRes.blob && exportRes.mimeType) {
              const delivered = await deliverVideoBlob(
                exportRes.blob,
                exportRes.mimeType,
                fileBaseName,
                exportRes.framesCaptured ?? 0,
              );
              setStatusNote(delivered.message);
            } else {
              setStatusNote(exportRes.message);
            }
          })();
        }, FINALE_RECORD_HOLD_MS);
      }
      return;
    }

    const delayMs = Math.max(800, activeBeat.durationMs);
    beatTimerRef.current = setTimeout(() => {
      beatTimerRef.current = null;
      setDirection(1);
      setBeatIndex(prev => Math.min(beats.length - 1, prev + 1));
      setEmoteNonce(n => n + 1);
    }, delayMs);

    return () => {
      if (beatTimerRef.current !== null) {
        clearTimeout(beatTimerRef.current);
        beatTimerRef.current = null;
      }
    };
  }, [
    visible,
    playing,
    playbackEpoch,
    appActive,
    activeBeat,
    beats.length,
    recap.seed,
    stopActiveRecorder,
  ]);

  // Navigation handlers
  const goToBeat = useCallback(
    (targetIdx: number) => {
      if (recordingRef.current) return;
      const clamped = Math.max(0, Math.min(beats.length - 1, targetIdx));
      setDirection(clamped >= beatIndex ? 1 : -1);
      setBeatIndex(clamped);
      setEmoteNonce(n => n + 1);
      safeSfx('click');
    },
    [beats.length, beatIndex],
  );

  const handlePrev = useCallback(() => {
    if (recordingRef.current) return;
    if (beatIndex <= 0) {
      setDirection(-1);
      setBeatIndex(0);
      setEmoteNonce(n => n + 1);
      safeSfx('click');
      return;
    }
    setDirection(-1);
    setBeatIndex(prev => Math.max(0, prev - 1));
    setEmoteNonce(n => n + 1);
    safeSfx('click');
  }, [beatIndex]);

  const handleNext = useCallback(() => {
    if (recordingRef.current) return;
    if (beatIndex >= beats.length - 1) {
      // At finale, tapping right replays cleanly from Beat 0
      setDirection(1);
      setBeatIndex(0);
      setPlaying(true);
      setEmoteNonce(n => n + 1);
      safeSfx('click');
      return;
    }
    setDirection(1);
    setBeatIndex(prev => Math.min(beats.length - 1, prev + 1));
    setEmoteNonce(n => n + 1);
    safeSfx('click');
  }, [beatIndex, beats.length]);

  const handleTogglePlay = useCallback(() => {
    if (recordingRef.current) return;
    safeSfx('click');
    if (beatIndex >= beats.length - 1) {
      setDirection(1);
      setBeatIndex(0);
      setPlaying(true);
      setEmoteNonce(n => n + 1);
      return;
    }
    setPlaying(p => !p);
  }, [beatIndex, beats.length]);

  const handleReplay = useCallback(() => {
    if (recordingRef.current) return;
    safeSfx('click');
    setDirection(1);
    setBeatIndex(0);
    setPlaying(true);
    setPlaybackEpoch(e => e + 1);
    setEmoteNonce(n => n + 1);
  }, []);

  const handleClose = useCallback(() => {
    safeSfx('back');
    clearScheduledTimers();
    stopActiveRecorder(true);
    onClose();
  }, [clearScheduledTimers, stopActiveRecorder, onClose]);

  const handleOpenPhoto = useCallback(() => {
    safeSfx('confirm');
    clearScheduledTimers();
    stopActiveRecorder(true);
    onOpenGroupPhoto?.();
  }, [clearScheduledTimers, stopActiveRecorder, onOpenGroupPhoto]);

  // Share Card PNG (1080×1920 crisp portrait capture of active stage)
  const handleShareCard = useCallback(async () => {
    if (sharingPng || recordingRef.current) return;
    safeSfx('click');
    const stageEl = stageRef.current as unknown as HTMLElement | null;
    if (!stageEl) {
      setStatusNote('Stage is still loading — try again in a moment.');
      return;
    }
    setSharingPng(true);
    setStatusNote('Capturing 9:16 Share Card…');
    try {
      const blob = await captureElementPngBlob(stageEl, 1080, 1920);
      if (!blob) {
        setStatusNote('PNG capture unavailable on this browser.');
        return;
      }
      const safeSeed = recap.seed.replace(/[^a-zA-Z0-9_-]/g, '-');
      const mvpTag = mvpMember ? `${mvpMember.playerName} — ${mvpMember.title}` : recap.headline;
      const outcome = await shareImageBlob(blob, {
        title: `NShapes Starfall Summit · ${recap.headline}`,
        text: `${recap.headline} · MVP: ${mvpTag} · ${formatBigNumber(recap.totalCrewDamage)} Total Damage (Ascent ${recap.ascent})`,
        fileName: `nshapes-summit-card-${safeSeed}.png`,
      });
      setStatusNote(outcome.message);
    } catch {
      setStatusNote('Could not share highlight card right now.');
    } finally {
      setSharingPng(false);
    }
  }, [sharingPng, recap, mvpMember]);

  // Save Video (live DOM + Web Audio recording from Beat 0 through Finale)
  const handleSaveVideo = useCallback(async () => {
    if (recordingRef.current) return;
    safeSfx('click');
    if (Platform.OS !== 'web') {
      setStatusNote('Video export is supported on Chrome & Edge Web — try Share Card PNG!');
      return;
    }
    const cap = await getVideoCaptureCapability();
    setCapability(cap);
    if (!cap.canRecordVideo) {
      setStatusNote(
        cap.reason ?? 'Video export unavailable on this browser — try Share Card PNG!',
      );
      return;
    }
    const domEl = stageRef.current as unknown as HTMLElement | null;
    if (!domEl) {
      setStatusNote('Stage unavailable for video capture.');
      return;
    }

    clearScheduledTimers();
    const safeSeed = recap.seed.replace(/[^a-zA-Z0-9_-]/g, '-');
    const handle = startLiveElementVideoRecording({
      element: domEl,
      fileBaseName: `nshapes-summit-reel-${safeSeed}`,
      width: 720,
      height: 1280,
      fps: 24,
      skipDelivery: true,
      onFrame: count => setRecordingFrames(count),
    });

    if (!handle) {
      setStatusNote('Video recorder unavailable on this browser — try Share Card PNG!');
      return;
    }

    recorderRef.current = handle;
    recordingRef.current = true;
    setRecording(true);
    setRecordingFrames(0);
    setDirection(1);
    setBeatIndex(0);
    setPlaying(true);
    setPlaybackEpoch(e => e + 1);
    setEmoteNonce(n => n + 1);
    setStatusNote(`Recording 1/${beats.length} · ${beats[0]?.label ?? 'REEL'}…`);
  }, [beats, clearScheduledTimers, recap.seed]);

  // Responsive 9:16 stage scaling (fits 375×667 mobile AND desktop web without clipping!)
  const chromeHeight = 204;
  const availW = Math.max(220, winW - Math.max(insets.left, insets.right) * 2 - 24);
  const availH = Math.max(300, winH - insets.top - insets.bottom - chromeHeight);
  const stageScale = Math.min(1, availW / STAGE_W, availH / STAGE_H);
  const scaledW = Math.round(STAGE_W * stageScale);
  const scaledH = Math.round(STAGE_H * stageScale);

  const segGap = 4;
  const segTotalW = STAGE_W - 28;
  const segWidth = Math.max(
    18,
    Math.floor((segTotalW - segGap * Math.max(0, beats.length - 1)) / Math.max(1, beats.length)),
  );

  // Animated styles (strictly GPU transform + opacity only)
  const prevGlowStyle = useAnimatedStyle(() => ({
    opacity: (1 - accentMorph.value) * 0.42,
  }));

  const nextGlowStyle = useAnimatedStyle(() => ({
    opacity: accentMorph.value * 0.42,
  }));

  const wipeSlashStyle = useAnimatedStyle(() => {
    const travel = direction === 1 ? -460 + wipeProgress.value * 920 : 460 - wipeProgress.value * 920;
    const vis = wipeProgress.value > 0.01 && wipeProgress.value < 0.99 ? 0.92 : 0;
    return {
      opacity: vis,
      transform: [{ translateX: travel }, { rotate: '-14deg' }],
    };
  });

  const sceneSlideStyle = useAnimatedStyle(() => ({
    opacity: slideOp.value,
    transform: [{ translateX: slideX.value }],
  }));

  const parallaxStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: parallaxX.value }],
  }));

  const crownDropStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: crownDropY.value }, { scale: crownScale.value }],
  }));

  const coldHeadlineStyle = useAnimatedStyle(() => ({
    transform: [{ scale: coldHeadlineScale.value }, { rotate: '-1.2deg' }],
  }));

  if (!rendered) return null;

  const activeBeatKey = `${activeBeat?.id ?? 'beat'}-${beatIndex}`;
  const finaleCrew = orderCrewForFinale(recap.crew);

  return (
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={handleClose}
      testID="summit-highlight-reel-modal"
    >
      <View
        style={[
          st.backdrop,
          {
            paddingTop: insets.top + 6,
            paddingBottom: insets.bottom + 8,
            paddingLeft: Math.max(8, insets.left),
            paddingRight: Math.max(8, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, st.backdropScrim, backdropStyle]}
        />

        <Animated.View style={[st.modalShell, panelStyle]}>
          {/* Top Modal Header */}
          <View style={st.topHeader}>
            <View style={st.topHeaderLeft}>
              <View style={st.liveDotBadge}>
                <Icon
                  name={recording ? 'delapouite/sparkles' : 'delapouite/theater'}
                  size={14}
                  color={INK}
                />
              </View>
              <Text style={st.topHeaderTitle} numberOfLines={1}>
                {recording
                  ? `RECORDING REEL (${recordingFrames}f)`
                  : recap.isCoop
                    ? 'SUMMIT CREW HIGHLIGHT REEL'
                    : 'SUMMIT HIGHLIGHT REEL'}
              </Text>
            </View>
            <TouchableOpacity
              testID="summit-reel-close"
              onPress={handleClose}
              style={st.closeBtn}
              hitSlop={HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel="Close highlight reel"
            >
              <Icon name="lorc/cross-mark" size={14} color={INK} />
            </TouchableOpacity>
          </View>

          <Animated.View style={[st.bodyCenter, contentStyle]}>
            {/* Responsive 9:16 Portrait Broadcast Stage */}
            <View style={[st.stageViewport, { width: scaledW, height: scaledH }]}>
              <View
                style={[
                  st.stageScaleHost,
                  {
                    transform: [{ scale: stageScale }],
                  },
                ]}
              >
                <View
                  ref={stageRef}
                  collapsable={false}
                  testID="summit-reel-stage"
                  style={st.stageCanvas}
                >
                  {/* Continuous GPU Accent Color-Morph Glows */}
                  <Animated.View
                    pointerEvents="none"
                    style={[st.accentGlowTop, { backgroundColor: prevAccent }, prevGlowStyle]}
                  />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      st.accentGlowTop,
                      { backgroundColor: activeBeat.accentColor },
                      nextGlowStyle,
                    ]}
                  />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      st.accentGlowBottom,
                      { backgroundColor: activeBeat.accentColor },
                      nextGlowStyle,
                    ]}
                  />

                  {/* Parallax Broadcast Grid & Anidoodle Architectural Frame */}
                  <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, parallaxStyle]}>
                    <Svg width={STAGE_W} height={STAGE_H} viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}>
                      <Line x1={0} y1={116} x2={STAGE_W} y2={116} stroke="#FFFFFF" strokeOpacity={0.06} strokeWidth={1} />
                      <Line x1={0} y1={520} x2={STAGE_W} y2={520} stroke="#FFFFFF" strokeOpacity={0.06} strokeWidth={1} />
                      <Line x1={-30} y1={430} x2={390} y2={210} stroke={activeBeat.accentColor} strokeOpacity={0.14} strokeWidth={2} />
                      <Line x1={-30} y1={448} x2={390} y2={228} stroke="#FFDE00" strokeOpacity={0.08} strokeWidth={1.5} />
                      <Rect
                        x={10}
                        y={10}
                        width={STAGE_W - 20}
                        height={STAGE_H - 20}
                        rx={18}
                        fill="none"
                        stroke="#FFFFFF"
                        strokeOpacity={0.12}
                        strokeWidth={1.5}
                      />
                    </Svg>
                  </Animated.View>

                  {/* Top Instagram-Stories Segmented Progress Bars */}
                  <View style={st.storiesBar} testID="summit-reel-progress-bar">
                    {beats.map((b, idx) => (
                      <StorySegment
                        key={b.id}
                        index={idx}
                        total={beats.length}
                        activeIndex={beatIndex}
                        epoch={playbackEpoch}
                        durationMs={b.durationMs}
                        playing={playing}
                        appActive={appActive}
                        reduced={reduced}
                        segWidth={segWidth}
                        onSelect={goToBeat}
                      />
                    ))}
                  </View>

                  {/* Broadcast Bug Header */}
                  <View style={st.stageTopBug}>
                    <View style={[st.actPill, { borderColor: activeBeat.accentColor }]}>
                      <Text style={st.actPillText} numberOfLines={1}>
                        ACT 0{activeBeat.actNumber} · {activeBeat.label}
                      </Text>
                    </View>
                    <Text style={st.seedBugText} numberOfLines={1}>
                      A{recap.ascent} · {recap.seed}
                    </Text>
                  </View>

                  {/* Tap-Left / Tap-Right Story Scrubbing Zones */}
                  <View style={st.tapZonesOverlay} pointerEvents="box-none">
                    <Pressable
                      testID="summit-reel-tap-prev"
                      onPress={handlePrev}
                      style={st.tapZoneLeft}
                      accessibilityRole="button"
                      accessibilityLabel="Previous highlight beat"
                    />
                    <Pressable
                      testID="summit-reel-tap-next"
                      onPress={handleNext}
                      style={st.tapZoneRight}
                      accessibilityRole="button"
                      accessibilityLabel="Next highlight beat"
                    />
                  </View>

                  {/* Active Scene Content (ONLY the active scene's Mashimaro rigs mount!) */}
                  <Animated.View style={[st.sceneBody, sceneSlideStyle]} pointerEvents="none">
                    {/* ── ACT 1: COLD OPEN TITLE SLAM ── */}
                    {activeBeat.kind === 'cold_open' && (
                      <View style={st.actCenter} testID="summit-reel-act-cold-open">
                        <View style={st.coldEyebrowRow}>
                          <Icon
                            name={recap.won ? 'delapouite/falling-star' : 'lorc/mountaintop'}
                            size={15}
                            color={COLORS.actionYellow}
                          />
                          <Text style={st.coldEyebrowText} numberOfLines={1}>
                            {recap.isCoop ? 'STARFALL SUMMIT · CREW BROADCAST' : 'STARFALL SUMMIT · SOLO BROADCAST'}
                          </Text>
                        </View>

                        <Animated.View style={[st.coldHeadlinePlate, coldHeadlineStyle]}>
                          <Text style={st.coldHeadlineText}>{recap.headline}</Text>
                        </Animated.View>

                        <Text style={st.coldSubheadline} numberOfLines={2}>
                          {recap.subheadline}
                        </Text>

                        {/* Single Hero Teaser Rig (activeFrameLoops <= 1) */}
                        {mvpMember && (
                          <View style={st.coldCrestWrap}>
                            <View style={[st.coldCrestRing, { borderColor: activeBeat.accentColor }]}>
                              <AnticipationRigBounce beatKey={activeBeatKey} reduced={reduced}>
                                <FighterAvatar
                                  character={mvpMember.fighter}
                                  size={118}
                                  closeup="full"
                                  loadoutOverride={mvpMember.wardrobe}
                                  emote={getEmoteById('hero_bow')}
                                  emotePlayId={emoteNonce}
                                  emotion="confident"
                                  animate={!reduced}
                                />
                              </AnticipationRigBounce>
                            </View>
                          </View>
                        )}

                        {/* Run Metadata Strip */}
                        <View style={st.metaBadgeRow}>
                          <View style={st.metaBadge}>
                            <Text style={st.metaBadgeLabel}>ASCENT</Text>
                            <Text style={st.metaBadgeVal}>A{recap.ascent}</Text>
                          </View>
                          <View style={st.metaBadge}>
                            <Text style={st.metaBadgeLabel}>FLOORS</Text>
                            <Text style={st.metaBadgeVal}>
                              {recap.floorsCleared}/{recap.totalFloors}
                            </Text>
                          </View>
                          <View style={st.metaBadge}>
                            <Text style={st.metaBadgeLabel}>TIME</Text>
                            <Text style={st.metaBadgeVal}>{recap.totalDurationLabel}</Text>
                          </View>
                        </View>

                        {/* Crew Roster Tease Pills */}
                        <View style={st.crewTeaseWrap}>
                          {recap.crew.map(member => (
                            <View key={member.id} style={st.crewTeasePill}>
                              <View style={[st.crewDot, { backgroundColor: member.color }]} />
                              <Text style={st.crewTeaseName} numberOfLines={1}>
                                {member.playerName}
                              </Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    )}

                    {/* ── ACT 2A: CREW MEMBER GREATEST HIT SPOTLIGHT ── */}
                    {activeBeat.kind === 'member_spotlight' && activeBeat.member && (
                      <View style={st.actSpotlight} testID="summit-reel-act-spotlight">
                        <View style={st.spotlightIdentityRow}>
                          <View
                            style={[
                              st.spotlightColorBar,
                              { backgroundColor: activeBeat.member.color },
                            ]}
                          />
                          <View style={st.spotlightNameCol}>
                            <Text style={st.spotlightPlayerName} numberOfLines={1}>
                              {activeBeat.member.playerName}
                            </Text>
                            <Text style={st.spotlightFighterSub} numberOfLines={1}>
                              {activeBeat.member.fighter}
                              {recap.isCoop ? ` · ${activeBeat.member.damageSharePct}% Crew DMG` : ''}
                            </Text>
                          </View>
                        </View>

                        {/* Uncropped Large Live Mashimaro Rig + Disney Anticipation Bounce */}
                        <View style={st.heroRigStage}>
                          <View
                            style={[
                              st.heroRigHalo,
                              { borderColor: activeBeat.member.color },
                            ]}
                          />
                          <AnticipationRigBounce beatKey={activeBeatKey} reduced={reduced}>
                            <FighterAvatar
                              character={activeBeat.member.fighter}
                              size={156}
                              closeup="full"
                              loadoutOverride={activeBeat.member.wardrobe}
                              emote={getEmoteById(activeBeat.member.suggestedEmoteId)}
                              emotePlayId={emoteNonce}
                              emotion={activeBeat.member.suggestedEmotion}
                              animate={!reduced}
                            />
                          </AnticipationRigBounce>
                        </View>

                        {/* Kinetic Badass Title Slam */}
                        <KineticTitleSlam
                          title={activeBeat.member.title}
                          badgeIcon={activeBeat.member.titleBadgeIcon}
                          accentColor={activeBeat.member.color}
                          beatKey={activeBeatKey}
                          reduced={reduced}
                        />
                        <Text style={st.spotlightSubtitle} numberOfLines={2}>
                          {activeBeat.member.subtitle}
                        </Text>

                        {/* Prominent Greatest Hit Cutout Card */}
                        <View
                          style={[
                            st.greatestHitCard,
                            { borderLeftColor: activeBeat.member.color },
                          ]}
                        >
                          <View style={st.greatestHitTopRow}>
                            <Text style={st.greatestHitLabel} numberOfLines={1}>
                              {activeBeat.member.greatestHitLabel}
                            </Text>
                            <Text style={st.greatestHitValue} numberOfLines={1}>
                              {activeBeat.member.greatestHitValue}
                            </Text>
                          </View>
                          <Text style={st.greatestHitDetail} numberOfLines={2}>
                            {activeBeat.member.greatestHitDetail}
                          </Text>
                        </View>

                        {/* 3 Spring-Settled Bento Stat Chips */}
                        <View style={st.bentoRow}>
                          {activeBeat.member.keyStats.slice(0, 3).map((stat, idx) => (
                            <BentoStatChip
                              key={`${stat.label}-${idx}`}
                              label={stat.label}
                              value={stat.value}
                              accent={stat.accent ?? activeBeat.member?.color}
                              index={idx}
                              total={Math.min(3, activeBeat.member?.keyStats.length ?? 3)}
                              beatKey={activeBeatKey}
                              reduced={reduced}
                            />
                          ))}
                        </View>
                      </View>
                    )}

                    {/* ── ACT 2B: SOLO DEDICATED GREATEST HIT SPOTLIGHT ── */}
                    {activeBeat.kind === 'greatest_hit_spotlight' && activeBeat.moment && (
                      <View style={st.actSpotlight} testID="summit-reel-act-greatest-hit">
                        <View style={st.spotlightIdentityRow}>
                          <View
                            style={[
                              st.spotlightColorBar,
                              { backgroundColor: activeBeat.moment.color },
                            ]}
                          />
                          <View style={st.spotlightNameCol}>
                            <Text style={st.spotlightPlayerName} numberOfLines={1}>
                              SIGNATURE MOMENT
                            </Text>
                            <Text style={st.spotlightFighterSub} numberOfLines={1}>
                              {activeBeat.moment.playerName} · {activeBeat.moment.fighter}
                            </Text>
                          </View>
                        </View>

                        {/* Live Hero Rig in Power Flex */}
                        <View style={st.heroRigStage}>
                          <View
                            style={[
                              st.heroRigHalo,
                              { borderColor: activeBeat.moment.color },
                            ]}
                          />
                          <AnticipationRigBounce beatKey={activeBeatKey} reduced={reduced}>
                            <FighterAvatar
                              character={activeBeat.moment.fighter}
                              size={150}
                              closeup="full"
                              loadoutOverride={activeBeat.member?.wardrobe}
                              emote={getEmoteById('muscle_flex')}
                              emotePlayId={emoteNonce}
                              emotion="fired_up"
                              animate={!reduced}
                            />
                          </AnticipationRigBounce>
                        </View>

                        <KineticTitleSlam
                          title={activeBeat.moment.headline}
                          badgeIcon={activeBeat.moment.badgeIcon}
                          accentColor={activeBeat.moment.color}
                          beatKey={activeBeatKey}
                          reduced={reduced}
                        />

                        {/* Hero Metric Readout */}
                        <View
                          style={[
                            st.soloMetricHero,
                            { borderColor: activeBeat.moment.color },
                          ]}
                        >
                          <Text style={st.soloMetricValue} numberOfLines={1}>
                            {activeBeat.moment.metricValue}
                          </Text>
                          <Text style={st.soloMetricDetail} numberOfLines={2}>
                            {activeBeat.moment.detail}
                          </Text>
                        </View>

                        {/* Secondary Timeline Moments */}
                        {recap.greatestHitsTimeline.length > 1 && (
                          <View style={st.bentoRow}>
                            {recap.greatestHitsTimeline.slice(1, 3).map((m, idx) => (
                              <BentoStatChip
                                key={m.id}
                                label={m.headline}
                                value={m.metricValue}
                                accent={m.color}
                                index={idx}
                                total={Math.min(2, recap.greatestHitsTimeline.length - 1)}
                                beatKey={activeBeatKey}
                                reduced={reduced}
                              />
                            ))}
                          </View>
                        )}
                      </View>
                    )}

                    {/* ── ACT 3: DRAMATIC SLOWDOWN -> SUMMIT MVP REVEAL ── */}
                    {activeBeat.kind === 'mvp_reveal' && mvpMember && (
                      <View style={st.actMvp} testID="summit-reel-act-mvp">
                        {mvpPhase === 'tension' && !reduced ? (
                          <MvpTensionPulse active appActive={appActive} reduced={reduced} />
                        ) : (
                          <View style={st.mvpRevealedWrap} testID="summit-reel-mvp-revealed">
                            <GoldenStarburst active appActive={appActive} reduced={reduced} />

                            {/* Gold Foil SUMMIT MVP Stamp */}
                            <View style={st.mvpFoilStamp}>
                              <Icon name="lorc/trophy" size={16} color={INK} />
                              <Text style={st.mvpFoilStampText} numberOfLines={1}>
                                SUMMIT MVP
                              </Text>
                              <Icon name="lorc/trophy" size={16} color={INK} />
                            </View>

                            {/* Golden Crown Drop + Large Animated MVP Rig */}
                            <View style={st.mvpHeroStage}>
                              <Animated.View style={[st.mvpCrownBadge, crownDropStyle]}>
                                <Icon name="lorc/crown" size={20} color={INK} />
                              </Animated.View>
                              <AnticipationRigBounce
                                beatKey={`${activeBeatKey}-revealed`}
                                reduced={reduced}
                              >
                                <FighterAvatar
                                  character={mvpMember.fighter}
                                  size={140}
                                  closeup="full"
                                  loadoutOverride={mvpMember.wardrobe}
                                  emote={getEmoteById('victory_boogie')}
                                  emotePlayId={emoteNonce}
                                  emotion="ecstatic_joy"
                                  animate={!reduced}
                                />
                              </AnticipationRigBounce>
                            </View>

                            <Text style={st.mvpPlayerName} numberOfLines={1}>
                              {mvpMember.playerName}
                            </Text>

                            <KineticTitleSlam
                              title={mvpMember.title}
                              badgeIcon={mvpMember.titleBadgeIcon}
                              accentColor={COLORS.actionYellow}
                              beatKey={`${activeBeatKey}-revealed`}
                              reduced={reduced}
                            />

                            <Text style={st.mvpReasonText} numberOfLines={2}>
                              {recap.mvpReason}
                            </Text>

                            {/* Crew Damage Share Bar */}
                            <View style={st.damageBarCard}>
                              <View style={st.damageBarHeader}>
                                <Text style={st.damageBarLabel} numberOfLines={1}>
                                  {recap.isCoop ? 'CREW DAMAGE SHARE' : 'TOTAL SUMMIT OUTPUT'}
                                </Text>
                                <Text style={st.damageBarTotal} numberOfLines={1}>
                                  {formatBigNumber(recap.totalCrewDamage)}
                                </Text>
                              </View>
                              <View style={st.damageBarTrack}>
                                {recap.crew.map(member => (
                                  <View
                                    key={member.id}
                                    style={[
                                      st.damageBarSeg,
                                      {
                                        flex: Math.max(8, member.damageSharePct),
                                        backgroundColor: member.color,
                                      },
                                    ]}
                                  />
                                ))}
                              </View>
                              <View style={st.damageLegendRow}>
                                {recap.crew.map(member => (
                                  <View key={member.id} style={st.damageLegendItem}>
                                    <View
                                      style={[st.legendDot, { backgroundColor: member.color }]}
                                    />
                                    <Text style={st.damageLegendText} numberOfLines={1}>
                                      {member.playerName} {member.damageSharePct}%
                                    </Text>
                                  </View>
                                ))}
                              </View>
                            </View>
                          </View>
                        )}
                      </View>
                    )}

                    {/* ── ACT 4: CREW FINALE & VIRAL HANDOFF ── */}
                    {activeBeat.kind === 'finale' && (
                      <View style={st.actFinale} testID="summit-reel-act-finale">
                        <View style={st.finaleHeader}>
                          <Text style={st.finaleEyebrow} numberOfLines={1}>
                            {recap.isCoop ? 'EVERYONE IS HERE' : 'STARFALL CHAMPION'}
                          </Text>
                          <Text style={st.finaleHeadline} numberOfLines={1}>
                            {recap.headline}
                          </Text>
                        </View>

                        {/* Full Crew Podium (1–4 live animated Mashimaro rigs, MVP centered & crowned!) */}
                        <View style={st.finalePodium}>
                          {finaleCrew.map(member => {
                            const rigSize =
                              finaleCrew.length === 1
                                ? 142
                                : finaleCrew.length === 2
                                  ? member.isMvp
                                    ? 118
                                    : 102
                                  : finaleCrew.length === 3
                                    ? member.isMvp
                                      ? 104
                                      : 84
                                    : member.isMvp
                                      ? 84
                                      : 72;
                            return (
                              <View
                                key={member.id}
                                style={[
                                  st.finaleMemberSlot,
                                  member.isMvp && st.finaleMemberSlotMvp,
                                ]}
                              >
                                {member.isMvp && (
                                  <View style={st.finaleCrownPill}>
                                    <Icon name="lorc/crown" size={14} color={INK} />
                                    <Text style={st.finaleCrownText} numberOfLines={1}>
                                      MVP
                                    </Text>
                                  </View>
                                )}
                                <FighterAvatar
                                  character={member.fighter}
                                  size={rigSize}
                                  closeup="full"
                                  loadoutOverride={member.wardrobe}
                                  emote={getEmoteById(
                                    member.isMvp ? 'victory_boogie' : member.suggestedEmoteId,
                                  )}
                                  emotePlayId={emoteNonce}
                                  emotion={member.isMvp ? 'ecstatic_joy' : member.suggestedEmotion}
                                  animate={!reduced}
                                />
                              </View>
                            );
                          })}
                        </View>

                        {/* Crew Title Pills */}
                        <View style={st.finaleTitlesList}>
                          {recap.crew.map(member => (
                            <View
                              key={member.id}
                              style={[
                                st.finaleTitleRow,
                                { borderLeftColor: member.color },
                              ]}
                            >
                              <Icon name={member.titleBadgeIcon} size={14} color={member.color} />
                              <Text style={st.finaleMemberName} numberOfLines={1}>
                                {member.playerName}
                              </Text>
                              <View
                                style={[
                                  st.finaleTitleBadge,
                                  {
                                    backgroundColor: member.isMvp
                                      ? COLORS.actionYellow
                                      : 'rgba(255,255,255,0.12)',
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    st.finaleTitleBadgeText,
                                    member.isMvp && st.finaleTitleBadgeTextMvp,
                                  ]}
                                  numberOfLines={1}
                                >
                                  {member.title}
                                </Text>
                              </View>
                            </View>
                          ))}
                        </View>

                        {/* Run Stats Bar */}
                        <View style={st.finaleStatsBar}>
                          <View style={st.finaleStatCell}>
                            <Text style={st.finaleStatLabel}>DAMAGE</Text>
                            <Text style={st.finaleStatVal}>
                              {formatBigNumber(recap.totalCrewDamage)}
                            </Text>
                          </View>
                          <View style={st.finaleStatDivider} />
                          <View style={st.finaleStatCell}>
                            <Text style={st.finaleStatLabel}>SETS</Text>
                            <Text style={st.finaleStatVal}>{recap.totalCrewSets}</Text>
                          </View>
                          <View style={st.finaleStatDivider} />
                          <View style={st.finaleStatCell}>
                            <Text style={st.finaleStatLabel}>FLOORS</Text>
                            <Text style={st.finaleStatVal}>
                              {recap.floorsCleared}/{recap.totalFloors}
                            </Text>
                          </View>
                          <View style={st.finaleStatDivider} />
                          <View style={st.finaleStatCell}>
                            <Text style={st.finaleStatLabel}>ASCENT</Text>
                            <Text style={st.finaleStatVal}>A{recap.ascent}</Text>
                          </View>
                        </View>
                      </View>
                    )}
                  </Animated.View>

                  {/* Crisp Broadcast Watermark Footer (always crisp in PNG & Video exports) */}
                  <View style={st.stageWatermark} pointerEvents="none">
                    <Text style={st.watermarkText} numberOfLines={1}>
                      NSHAPES • STARFALL SUMMIT
                    </Text>
                    <Text style={st.watermarkSeed} numberOfLines={1}>
                      {recap.seed}
                    </Text>
                  </View>

                  {/* Diagonal Kinetic Whip-Wipe Slash Bar Overlay */}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      st.whipSlashOuter,
                      { backgroundColor: activeBeat.accentColor },
                      wipeSlashStyle,
                    ]}
                  >
                    <View style={st.whipSlashEdge} />
                  </Animated.View>
                </View>
              </View>
            </View>

            {/* Playback Scrub & Quick-Jump Controls */}
            <View style={st.playbackRow}>
              <TouchableOpacity
                testID="summit-reel-prev"
                disabled={recording}
                onPress={handlePrev}
                style={[st.ctrlBtn, recording && st.disabledBtn]}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel="Previous beat"
              >
                <Text style={st.ctrlBtnText}>◀</Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="summit-reel-play-pause"
                disabled={recording}
                onPress={handleTogglePlay}
                style={[st.ctrlBtnWide, recording && st.disabledBtn]}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel={playing ? 'Pause highlight reel' : 'Play highlight reel'}
              >
                <Text style={st.ctrlBtnText} numberOfLines={1}>
                  {beatIndex >= beats.length - 1
                    ? '↺ Replay'
                    : playing
                      ? '❚❚ Pause'
                      : '▶ Play'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="summit-reel-next"
                disabled={recording}
                onPress={handleNext}
                style={[st.ctrlBtn, recording && st.disabledBtn]}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel="Next beat"
              >
                <Text style={st.ctrlBtnText}>▶</Text>
              </TouchableOpacity>

              {mvpBeatIndex >= 0 && (
                <TouchableOpacity
                  testID="summit-reel-jump-mvp"
                  disabled={recording}
                  onPress={() => goToBeat(mvpBeatIndex)}
                  style={[
                    st.jumpPill,
                    beatIndex === mvpBeatIndex && st.jumpPillActive,
                    recording && st.disabledBtn,
                  ]}
                  hitSlop={HIT_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel="Jump to Summit MVP reveal"
                >
                  <Icon name="lorc/crown" size={12} color={beatIndex === mvpBeatIndex ? INK : COLORS.actionYellow} />
                  <Text
                    style={[
                      st.jumpPillText,
                      beatIndex === mvpBeatIndex && st.jumpPillTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    MVP
                  </Text>
                </TouchableOpacity>
              )}

              {finaleBeatIndex >= 0 && (
                <TouchableOpacity
                  testID="summit-reel-jump-finale"
                  disabled={recording}
                  onPress={() => goToBeat(finaleBeatIndex)}
                  style={[
                    st.jumpPill,
                    beatIndex === finaleBeatIndex && st.jumpPillActive,
                    recording && st.disabledBtn,
                  ]}
                  hitSlop={HIT_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel="Jump to Crew Finale"
                >
                  <Text
                    style={[
                      st.jumpPillText,
                      beatIndex === finaleBeatIndex && st.jumpPillTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    Finale
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                testID="summit-reel-replay"
                disabled={recording}
                onPress={handleReplay}
                style={[st.ctrlBtn, recording && st.disabledBtn]}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel="Replay from beginning"
              >
                <Icon name="lorc/return-arrow" size={13} color={COLORS.canvasWhite} />
              </TouchableOpacity>
            </View>

            {/* Optional Export / Recording Status Note */}
            {statusNote ? (
              <Text style={st.statusNote} testID="summit-reel-status-note" numberOfLines={2}>
                {statusNote}
              </Text>
            ) : null}

            {/* Viral Action Bar */}
            <View style={st.actionBar}>
              <TouchableOpacity
                testID="summit-reel-open-photo"
                onPress={handleOpenPhoto}
                style={st.primaryPhotoBtn}
                activeOpacity={0.86}
                accessibilityRole="button"
                accessibilityLabel="Take Crew Photo"
              >
                <Icon name="delapouite/sparkles" size={16} color={INK} />
                <Text style={st.primaryPhotoBtnText} numberOfLines={1}>
                  Take Crew Photo
                </Text>
              </TouchableOpacity>

              <View style={st.secondaryBtnRow}>
                <TouchableOpacity
                  testID="summit-reel-save-video"
                  disabled={recording}
                  onPress={() => void handleSaveVideo()}
                  style={[
                    st.secondaryBtn,
                    st.videoBtn,
                    (!capability.canRecordVideo && Platform.OS === 'web') && st.mutedSecondaryBtn,
                    recording && st.disabledBtn,
                  ]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Save Video"
                >
                  <Icon name="delapouite/theater" size={14} color={COLORS.canvasWhite} />
                  <Text style={st.secondaryBtnTextLight} numberOfLines={1}>
                    {recording ? `Recording ${beatIndex + 1}/${beats.length}…` : 'Save Video'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="summit-reel-share-card"
                  disabled={sharingPng || recording}
                  onPress={() => void handleShareCard()}
                  style={[st.secondaryBtn, st.shareCardBtn, (sharingPng || recording) && st.disabledBtn]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Share Card"
                >
                  <Icon name="delapouite/post-stamp" size={14} color={INK} />
                  <Text style={st.secondaryBtnTextDark} numberOfLines={1}>
                    {sharingPng ? 'Capturing…' : 'Share Card'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </Animated.View>
        </Animated.View>
      </View>
    </MotionModal>
  );
}

export default SummitHighlightReelModal;

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdropScrim: {
    backgroundColor: 'rgba(8, 10, 18, 0.95)',
  },
  modalShell: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
  },
  topHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    paddingHorizontal: 4,
    gap: 8,
  },
  topHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  liveDotBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topHeaderTitle: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1,
    color: COLORS.canvasWhite,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: CARD_LIGHT,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyCenter: {
    width: '100%',
    alignItems: 'center',
  },

  // 9:16 Stage Scaling Host
  stageViewport: {
    overflow: 'hidden',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#2E3650',
    backgroundColor: STAGE_BG,
  },
  stageScaleHost: {
    width: STAGE_W,
    height: STAGE_H,
  },
  stageCanvas: {
    width: STAGE_W,
    height: STAGE_H,
    backgroundColor: STAGE_BG,
    overflow: 'hidden',
    position: 'relative',
  },

  // GPU-Only Backdrop Accent Glows
  accentGlowTop: {
    position: 'absolute',
    top: -110,
    left: -60,
    width: 340,
    height: 340,
    borderRadius: 170,
  },
  accentGlowBottom: {
    position: 'absolute',
    bottom: -150,
    right: -70,
    width: 310,
    height: 310,
    borderRadius: 155,
  },

  // Diagonal Kinetic Whip-Wipe Slash Bar
  whipSlashOuter: {
    position: 'absolute',
    top: -80,
    left: 110,
    width: 110,
    height: STAGE_H + 160,
    zIndex: 40,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderColor: INK,
  },
  whipSlashEdge: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 6,
    width: 14,
    backgroundColor: COLORS.actionYellow,
  },

  // Stories Progress Bar
  storiesBar: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    gap: 4,
    zIndex: 30,
  },
  segTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
  },
  segFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.actionYellow,
  },

  stageTopBug: {
    position: 'absolute',
    top: 24,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    zIndex: 25,
  },
  actPill: {
    backgroundColor: 'rgba(11, 16, 32, 0.85)',
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    flexShrink: 1,
  },
  actPillText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: COLORS.canvasWhite,
  },
  seedBugText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.72)',
  },

  // Tap-left / Tap-right scrub zones
  tapZonesOverlay: {
    position: 'absolute',
    top: 44,
    bottom: 34,
    left: 0,
    right: 0,
    flexDirection: 'row',
    zIndex: 20,
  },
  tapZoneLeft: {
    width: '32%',
    height: '100%',
  },
  tapZoneRight: {
    width: '68%',
    height: '100%',
  },

  // Scene Body
  sceneBody: {
    flex: 1,
    paddingTop: 58,
    paddingBottom: 42,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },

  // ── Act 1: Cold Open ──
  actCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  coldEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 222, 0, 0.35)',
  },
  coldEyebrowText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: COLORS.actionYellow,
  },
  coldHeadlinePlate: {
    backgroundColor: COLORS.actionYellow,
    borderWidth: 3,
    borderColor: INK,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    width: '100%',
    alignItems: 'center',
  },
  coldHeadlineText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 32,
    letterSpacing: 1,
    color: INK,
    textAlign: 'center',
  },
  coldSubheadline: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
    color: '#E2E8F0',
    textAlign: 'center',
    paddingHorizontal: 6,
  },
  coldCrestWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  coldCrestRing: {
    width: 156,
    height: 156,
    borderRadius: 78,
    borderWidth: 3,
    backgroundColor: 'rgba(21, 27, 46, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaBadgeRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  metaBadge: {
    flex: 1,
    backgroundColor: CARD_DARK,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  metaBadgeLabel: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.8,
  },
  metaBadgeVal: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    marginTop: 2,
  },
  crewTeaseWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  crewTeasePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  crewDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  crewTeaseName: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },

  // ── Act 2: Spotlight ──
  actSpotlight: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  spotlightIdentityRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  spotlightColorBar: {
    width: 5,
    height: 36,
    borderRadius: 3,
  },
  spotlightNameCol: {
    flex: 1,
  },
  spotlightPlayerName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 22,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    letterSpacing: 0.4,
  },
  spotlightFighterSub: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  heroRigStage: {
    width: 184,
    height: 174,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  heroRigHalo: {
    position: 'absolute',
    width: 158,
    height: 158,
    borderRadius: 79,
    borderWidth: 2.5,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  titleSlamSticker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 2.5,
    borderColor: INK,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 7,
    maxWidth: '100%',
  },
  titleSlamIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleSlamText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: INK,
  },
  spotlightSubtitle: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#E2E8F0',
    textAlign: 'center',
    lineHeight: 16,
  },
  greatestHitCard: {
    width: '100%',
    backgroundColor: CARD_LIGHT,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: INK,
    borderLeftWidth: 7,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  greatestHitTopRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  greatestHitLabel: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: '#57534E',
  },
  greatestHitValue: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 24,
    fontWeight: '900',
    color: INK,
  },
  greatestHitDetail: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#292524',
    marginTop: 2,
  },

  // Solo Greatest Hit Hero Metric
  soloMetricHero: {
    width: '100%',
    backgroundColor: CARD_LIGHT,
    borderRadius: 16,
    borderWidth: 3,
    paddingVertical: 14,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  soloMetricValue: {
    fontFamily: MONO_FONT,
    fontSize: 34,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.5,
  },
  soloMetricDetail: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '700',
    color: '#292524',
    textAlign: 'center',
    marginTop: 4,
  },

  // Spring-Settled Bento Chips
  bentoRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 7,
  },
  bentoChip: {
    flex: 1,
    backgroundColor: CARD_DARK,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 8,
    paddingVertical: 7,
    overflow: 'hidden',
  },
  bentoAccentRail: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  bentoLabel: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#94A3B8',
    marginTop: 2,
  },
  bentoValue: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    marginTop: 2,
  },

  // ── Act 3: MVP Tension + Reveal ──
  actMvp: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tensionContainer: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 12,
  },
  tensionEmblem: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(245, 184, 0, 0.16)',
    borderWidth: 3,
    borderColor: COLORS.actionYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tensionEyebrow: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    color: COLORS.actionYellow,
  },
  tensionHeadline: {
    fontFamily: DISPLAY_FONT,
    fontSize: 26,
    fontWeight: '900',
    lineHeight: 31,
    color: COLORS.canvasWhite,
    textAlign: 'center',
  },
  tensionSub: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: '#94A3B8',
  },
  mvpRevealedWrap: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  starburstWrap: {
    position: 'absolute',
    top: 22,
    width: 290,
    height: 290,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mvpFoilStamp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2.5,
    borderColor: INK,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 5,
  },
  mvpFoilStampText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: INK,
  },
  mvpHeroStage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    position: 'relative',
  },
  mvpCrownBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2.5,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    zIndex: 5,
  },
  mvpPlayerName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 23,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    textAlign: 'center',
  },
  mvpReasonText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#FEF3C7',
    textAlign: 'center',
    lineHeight: 16,
    paddingHorizontal: 6,
  },
  damageBarCard: {
    width: '100%',
    backgroundColor: 'rgba(21, 27, 46, 0.92)',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 222, 0, 0.35)',
    padding: 10,
    gap: 6,
  },
  damageBarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  damageBarLabel: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#CBD5E1',
  },
  damageBarTotal: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.actionYellow,
  },
  damageBarTrack: {
    width: '100%',
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    gap: 2,
  },
  damageBarSeg: {
    height: '100%',
    borderRadius: 3,
  },
  damageLegendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  damageLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  damageLegendText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '700',
    color: '#E2E8F0',
  },

  // ── Act 4: Crew Finale ──
  actFinale: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  finaleHeader: {
    alignItems: 'center',
    gap: 2,
  },
  finaleEyebrow: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: COLORS.actionYellow,
  },
  finaleHeadline: {
    fontFamily: DISPLAY_FONT,
    fontSize: 22,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    textAlign: 'center',
  },
  finalePodium: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
    minHeight: 152,
    paddingTop: 8,
  },
  finaleMemberSlot: {
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  finaleMemberSlotMvp: {
    marginBottom: 8,
  },
  finaleCrownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2,
    borderColor: INK,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginBottom: -4,
    zIndex: 5,
  },
  finaleCrownText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '900',
    color: INK,
  },
  finaleTitlesList: {
    width: '100%',
    gap: 5,
  },
  finaleTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: CARD_DARK,
    borderRadius: 10,
    borderLeftWidth: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  finaleMemberName: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },
  finaleTitleBadge: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: '58%',
  },
  finaleTitleBadgeText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '900',
    color: '#E2E8F0',
  },
  finaleTitleBadgeTextMvp: {
    color: INK,
  },
  finaleStatsBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  finaleStatCell: {
    flex: 1,
    alignItems: 'center',
  },
  finaleStatDivider: {
    width: 1,
    height: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  finaleStatLabel: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '700',
    color: '#94A3B8',
  },
  finaleStatVal: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    marginTop: 1,
  },

  // Broadcast Watermark Footer
  stageWatermark: {
    position: 'absolute',
    bottom: 12,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  watermarkText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: 'rgba(255, 255, 255, 0.65)',
  },
  watermarkSeed: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '700',
    color: 'rgba(255, 222, 0, 0.72)',
  },

  // Playback Controls Strip
  playbackRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 8,
  },
  ctrlBtn: {
    height: 32,
    minWidth: 34,
    paddingHorizontal: 8,
    borderRadius: 9,
    backgroundColor: '#1E2538',
    borderWidth: 1.5,
    borderColor: '#394362',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnWide: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 9,
    backgroundColor: '#1E2538',
    borderWidth: 1.5,
    borderColor: '#394362',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnText: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },
  jumpPill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: '#1E2538',
    borderWidth: 1.5,
    borderColor: '#394362',
  },
  jumpPillActive: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  jumpPillText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: '#E2E8F0',
  },
  jumpPillTextActive: {
    color: INK,
  },

  statusNote: {
    marginTop: 5,
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FDE68A',
    textAlign: 'center',
    paddingHorizontal: 8,
  },

  // Viral Action Bar
  actionBar: {
    width: '100%',
    gap: 7,
    marginTop: 8,
  },
  primaryPhotoBtn: {
    width: '100%',
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2.5,
    borderColor: INK,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryPhotoBtnText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: INK,
  },
  secondaryBtnRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: INK,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  videoBtn: {
    backgroundColor: COLORS.tealSurface,
  },
  mutedSecondaryBtn: {
    backgroundColor: '#334155',
  },
  shareCardBtn: {
    backgroundColor: CARD_LIGHT,
  },
  secondaryBtnTextLight: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },
  secondaryBtnTextDark: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '800',
    color: INK,
  },
  disabledBtn: {
    opacity: 0.55,
  },
});
