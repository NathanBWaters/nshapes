/**
 * Starfall Summit — Commemorative Crew Group Photo Studio (`SummitGroupPhotoModal`).
 * 1–8P photobooth with live Mashimaro rigs, poses, mirror flip, squad presets,
 * 4 SVG studio backdrops, procedural camera shutter SFX + flash, and 1080×1350 PNG export.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import {
  Circle, Defs, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop, Svg,
} from 'react-native-svg';
import { sfx } from '@/audio';
import { chip } from '@/audio/chip';
import { audioFlags } from '@/audio/settings';
import { FighterAvatar } from '@/components/fighters';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { PaperSurface, PaperTextureLayer, StitchedButton, WashiTape } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getEmoteById } from '@/rig/emotes';
import { shareImageBlob } from '@/social/share';
import { captureElementPngBlob } from '@/social/videoCapture';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import { getIsAppActive } from '@/utils/appLifecycle';
import { formatBigNumber } from '@/utils/bigNumber';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  EASE, IMPACT_FX, MS, PHASE, SCALE, SPRING,
  nextDeterministicUnit, reducedFadeMs, seedFromKey, staySequence, stayTiming,
} from '@/utils/motion';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import {
  GROUP_PHOTO_BACKDROPS, GROUP_PHOTO_POSES, GROUP_PHOTO_SQUAD_PRESETS,
  type GroupPhotoBackdropDef, type GroupPhotoPoseDef, type GroupPhotoSquadPresetDef,
  type SummitCrewMemberRecap, type SummitRecapBundle,
} from '../engine/summitRecap';
import { SpireCrossfadeSwap, SpireTactilePressable } from './SpireMotion';

export interface SummitGroupPhotoModalProps {
  visible: boolean;
  recap: SummitRecapBundle;
  onClose: () => void;
  onBackToReel?: () => void;
}

interface MemberPoseState { poseId: string; emotePlayId: number; flipped: boolean }

const EXPORT_PNG_W = 1080;
const EXPORT_PNG_H = 1350;
const DEFAULT_POSE: MemberPoseState = { poseId: GROUP_PHOTO_POSES[0].id, emotePlayId: 1, flipped: false };
const POSES_BY_ID: Readonly<Record<string, GroupPhotoPoseDef>> = Object.fromEntries(GROUP_PHOTO_POSES.map(p => [p.id, p]));
const BACKDROPS_BY_ID: Readonly<Record<string, GroupPhotoBackdropDef>> = Object.fromEntries(GROUP_PHOTO_BACKDROPS.map(b => [b.id, b]));

const ARCADE_RAYS: readonly [number, number][] = [
  [0, 40], [80, 0], [200, 0], [320, 0], [400, 40], [400, 190], [400, 360], [340, 500], [60, 500], [0, 360], [0, 190],
];
const AURORA_STARS: readonly [number, number, number, string, number][] = [
  [44, 112, 1.6, '#FEF9E7', 0.75], [148, 48, 1.8, '#FDE68A', 0.8], [268, 62, 1.5, '#FEF9E7', 0.7],
  [356, 126, 1.8, '#99F6E4', 0.75], [82, 212, 1.4, '#FEF9E7', 0.55], [328, 204, 1.5, '#FDE68A', 0.6],
];
const STARBURST_CORNERS: readonly [number, number][] = [[36, 36], [364, 36], [36, 464], [364, 464]];

const resolveInitialPoseId = (m: SummitCrewMemberRecap, idx: number) =>
  GROUP_PHOTO_POSES.find(p => p.emoteId === m.suggestedEmoteId && p.emotion === m.suggestedEmotion)?.id
  ?? GROUP_PHOTO_POSES.find(p => p.emoteId === m.suggestedEmoteId)?.id
  ?? GROUP_PHOTO_POSES[idx % GROUP_PHOTO_POSES.length].id;

function shouldFlipInitial(crewLen: number, idx: number): boolean {
  if (crewLen <= 1) return false;
  if (crewLen === 2) return idx === 1;
  if (crewLen <= 4) return idx === 2;
  const backCount = Math.ceil(crewLen / 2);
  const rowIdx = idx < backCount ? idx : idx - backCount;
  const rowLen = idx < backCount ? backCount : crewLen - backCount;
  return rowIdx >= Math.ceil(rowLen / 2);
}

function buildInitialPoseMap(crew: readonly SummitCrewMemberRecap[]): Record<string, MemberPoseState> {
  return Object.fromEntries(
    crew.map((m, idx) => [m.id, { poseId: resolveInitialPoseId(m, idx), emotePlayId: 1, flipped: shouldFlipInitial(crew.length, idx) }]),
  );
}

function playCameraShutterSfx(): void {
  if (!audioFlags.sfx || !getIsAppActive() || !chip.ensure()) return;
  const t = chip.now + 0.008;
  chip.noise({ at: t, dur: 0.028, vol: 0.4, short: true, filter: 3200, type: 'highpass', bus: 'sfx', tier: 'A', space: 'dry' });
  chip.tone({ voice: 'pulse1', freq: 1180, slideTo: 420, at: t, dur: 0.022, vol: 0.22, duty: 0.25, bus: 'sfx', tier: 'A', space: 'dry' });
  chip.noise({ at: t + 0.044, dur: 0.036, vol: 0.32, short: false, filter: 1900, sweepTo: 880, bus: 'sfx', tier: 'A', space: 'dry' });
  chip.tone({ voice: 'pulse2', freq: 880, at: t + 0.11, dur: 0.11, vol: 0.16, duty: 0.5, bus: 'sfx', tier: 'B', space: 'sfxRoom' });
  chip.tone({ voice: 'pulse1', freq: 1318.5, at: t + 0.15, dur: 0.16, vol: 0.18, duty: 0.25, bus: 'sfx', tier: 'B', space: 'sfxRoom' });
}

function scheduleTwoFramePaint(rafRef: React.MutableRefObject<number[]>): Promise<void> {
  return new Promise(resolve => {
    if (Platform.OS === 'web' && typeof requestAnimationFrame === 'function') {
      const id1 = requestAnimationFrame(() => {
        const id2 = requestAnimationFrame(() => {
          rafRef.current = rafRef.current.filter(id => id !== id1 && id !== id2);
          resolve();
        });
        rafRef.current.push(id2);
      });
      rafRef.current.push(id1);
    } else {
      Promise.resolve().then(() => resolve());
    }
  });
}

function buildPhotoShareMeta(recap: SummitRecapBundle) {
  const squadTag = recap.isCoop ? `${recap.crew.length}P Co-Op` : 'Solo';
  const ascentTag = recap.ascent > 0 ? `Ascension ${recap.ascent}` : 'Starfall Summit';
  const crewLine = recap.crew.map(m => `${m.playerName} (${m.title})`).join(' · ');
  const cleanSeed = (recap.seed || 'summit').replace(/^#/, '');
  return {
    title: `TrioEvo ${ascentTag} Group Photo`,
    text: [
      `${recap.headline} — TrioEvo ${ascentTag} (${squadTag}, Floor ${recap.floorsCleared}/${recap.totalFloors})`,
      recap.crewTagline,
      crewLine ? `Crew: ${crewLine}` : '',
      `Seed #${cleanSeed} · Total Damage ${formatBigNumber(recap.totalCrewDamage)}`,
    ].filter(Boolean).join('\n'),
    fileName: `trioevo-summit-photo-${cleanSeed.replace(/[^A-Za-z0-9_-]/g, '-')}.png`,
  };
}

const PhotoChip: React.FC<{
  testID: string;
  active: boolean;
  onPress: () => void;
  style: StyleProp<ViewStyle>;
  activeStyle: StyleProp<ViewStyle>;
  textStyle: StyleProp<TextStyle>;
  activeTextStyle: StyleProp<TextStyle>;
  label: string;
  leading: React.ReactNode;
}> = ({ testID, active, onPress, style, activeStyle, textStyle, activeTextStyle, label, leading }) => (
  <SpireTactilePressable
    testID={testID}
    small
    onPress={onPress}
    style={[style, active && activeStyle, WEB_POINTER, WEB_TAP_CLEAN]}
    accessibilityRole="button"
    accessibilityState={{ selected: active }}
  >
    {leading}
    <Text style={[textStyle, active && activeTextStyle]} numberOfLines={1}>{label}</Text>
  </SpireTactilePressable>
);

const BackdropArtwork: React.FC<{ backdrop: GroupPhotoBackdropDef; seed: string }> = React.memo(
  function BackdropArtwork({ backdrop, seed }) {
    const gradId = `gp-bg-${backdrop.id}`;
    const glowId = `gp-glow-${backdrop.id}`;
    const fs = backdrop.frameStyle;
    const linX2 = fs === 'arcade' ? '1' : fs === 'polaroid' || fs === 'starburst' ? '0' : '0.2';
    const glowCfg = fs === 'polaroid'
      ? { cy: '46%', r: '55%', stops: [['0', '#FFFDF7', '0.95'], ['0.7', '#F5E6CB', '0.65'], ['1', '#DFC7A0', '0.45']] }
      : fs === 'arcade'
        ? { cy: '50%', r: '58%', stops: [['0', '#FF4D6D', '0.34'], ['0.6', '#7C1D42', '0.14'], ['1', '#18122B', '0']] }
        : fs === 'starburst'
          ? { cy: '48%', r: '48%', stops: [['0', '#FFE033', '0.34'], ['0.55', '#F59E0B', '0.12'], ['1', '#09090B', '0']] }
          : { cy: '44%', r: '52%', stops: [['0', '#F5B800', '0.24'], ['0.55', '#14B8A6', '0.14'], ['1', '#0F172A', '0']] };

    return (
      <Svg width="100%" height="100%" viewBox="0 0 400 500" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2={linX2} y2="1">
            <Stop offset="0" stopColor={backdrop.bgColors[0]} />
            <Stop offset={fs === 'aurora' ? '0.52' : '0.55'} stopColor={backdrop.bgColors[1]} />
            <Stop offset="1" stopColor={backdrop.bgColors[2]} />
          </LinearGradient>
          <RadialGradient id={glowId} cx="50%" cy={glowCfg.cy} r={glowCfg.r}>
            {glowCfg.stops.map(([o, c, op]) => <Stop key={o} offset={o} stopColor={c} stopOpacity={op} />)}
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="400" height="500" fill={`url(#${gradId})`} />

        {fs === 'polaroid' && (
          <>
            <Rect x="5" y="5" width="390" height="490" fill="none" stroke="#D6C4A8" strokeWidth="1.5" rx="8" />
            <Rect x="16" y="18" width="368" height="386" rx="10" fill={`url(#${glowId})`} stroke="#1C1917" strokeWidth="2.5" />
            <Path d="M28 362 Q120 340 200 356 T372 348" fill="none" stroke="#D97706" strokeWidth="2" strokeOpacity="0.28" strokeDasharray="6 6" />
            <Circle cx="46" cy="54" r="3" fill="#D97706" opacity="0.45" />
            <Circle cx="354" cy="58" r="3.5" fill="#D97706" opacity="0.4" />
            <Path d="M342 42 L345 50 L353 53 L345 56 L342 64 L339 56 L331 53 L339 50 Z" fill="#D97706" opacity="0.55" />
            <Path d="M56 320 L58 326 L64 328 L58 330 L56 336 L54 330 L48 328 L54 326 Z" fill="#B45309" opacity="0.4" />
            <Line x1="28" y1="418" x2="372" y2="418" stroke="#CBB696" strokeWidth="1.2" strokeDasharray="4 4" />
          </>
        )}

        {fs === 'arcade' && (
          <>
            <Rect x="0" y="0" width="400" height="500" fill={`url(#${glowId})`} />
            <G opacity="0.14" stroke="#FFFDF7" strokeWidth="2">
              {ARCADE_RAYS.map(([x2, y2], idx) => <Line key={idx} x1="200" y1="255" x2={x2} y2={y2} />)}
            </G>
            <Rect x="10" y="10" width="380" height="480" rx="10" fill="none" stroke="#FF4D6D" strokeWidth="3" />
            <Rect x="17" y="17" width="366" height="466" rx="6" fill="none" stroke="#FFE033" strokeWidth="1.2" strokeOpacity="0.6" />
            <Polygon points="0,425 400,408 400,420 0,437" fill="#FF4D6D" opacity="0.22" />
            <Circle cx="362" cy="48" r="18" fill="#FF4D6D" opacity="0.24" />
            <Circle cx="38" cy="446" r="12" fill="#FFE033" opacity="0.2" />
          </>
        )}

        {fs === 'starburst' && (
          <>
            <G>
              {Array.from({ length: 16 }, (_, i) => {
                const a0 = (i * 2 * Math.PI) / 16;
                const a1 = a0 + Math.PI / 16;
                return (
                  <Polygon
                    key={`ray-${seed}-${i}`}
                    points={`200,250 ${(200 + Math.cos(a0) * 340).toFixed(1)},${(250 + Math.sin(a0) * 340).toFixed(1)} ${(200 + Math.cos(a1) * 340).toFixed(1)},${(250 + Math.sin(a1) * 340).toFixed(1)}`}
                    fill="#FFE033"
                    opacity="0.085"
                  />
                );
              })}
            </G>
            <Circle cx="200" cy="246" r="158" fill={`url(#${glowId})`} />
            <Circle cx="200" cy="246" r="144" fill="none" stroke="#FFE033" strokeWidth="1" strokeOpacity="0.22" strokeDasharray="5 8" />
            <Rect x="10" y="10" width="380" height="480" rx="12" fill="none" stroke="#FFE033" strokeWidth="2.2" strokeOpacity="0.72" />
            <Rect x="16" y="16" width="368" height="468" rx="8" fill="none" stroke="#FFE033" strokeWidth="1" strokeOpacity="0.3" />
            {STARBURST_CORNERS.map(([cx, cy], idx) => <Circle key={idx} cx={cx} cy={cy} r="3" fill="#FFE033" opacity="0.8" />)}
          </>
        )}

        {fs !== 'polaroid' && fs !== 'arcade' && fs !== 'starburst' && (
          <>
            <Rect x="0" y="0" width="400" height="500" fill={`url(#${glowId})`} />
            <Path d="M-20 140 Q100 72 210 132 T420 96 L420 156 Q290 198 190 158 T-20 194 Z" fill="#14B8A6" opacity="0.2" />
            <Path d="M-20 196 Q130 136 250 184 T420 148 L420 188 Q280 226 160 198 T-20 230 Z" fill="#F5B800" opacity="0.16" />
            <Line x1="58" y1="42" x2="96" y2="74" stroke="#FEF08A" strokeWidth="1.8" strokeOpacity="0.7" />
            <Circle cx="96" cy="74" r="2.5" fill="#FEF9C3" />
            <Line x1="312" y1="34" x2="348" y2="62" stroke="#99F6E4" strokeWidth="1.5" strokeOpacity="0.65" />
            <Circle cx="348" cy="62" r="2.2" fill="#CCFBF1" />
            {AURORA_STARS.map(([cx, cy, r, fill, opacity], idx) => <Circle key={idx} cx={cx} cy={cy} r={r} fill={fill} opacity={opacity} />)}
            <Polygon points="0,418 76,348 134,384 202,318 274,376 336,340 400,404 400,500 0,500" fill="#0B1220" opacity="0.52" />
            <Rect x="10" y="10" width="380" height="480" rx="12" fill="none" stroke="#F5B800" strokeWidth="1.8" strokeOpacity="0.65" />
          </>
        )}
      </Svg>
    );
  },
);

const CrewStageSlot = React.memo(function CrewStageSlot({
  member, pose, emotePlayId, flipped, avatarSize, compact, ultraCompact = false,
  isSelected, showSelectionRing, won, backdrop, animate, onSelect,
}: {
  member: SummitCrewMemberRecap;
  pose: GroupPhotoPoseDef;
  emotePlayId: number;
  flipped: boolean;
  avatarSize: number;
  compact: boolean;
  ultraCompact?: boolean;
  isSelected: boolean;
  showSelectionRing: boolean;
  won: boolean;
  backdrop: GroupPhotoBackdropDef;
  animate: boolean;
  onSelect: (memberId: string) => void;
}) {
  const isLight = backdrop.frameStyle === 'polaroid';
  const emoteDef = useMemo(() => getEmoteById(pose.emoteId), [pose.emoteId]);
  const plateBg = isLight ? 'rgba(28, 25, 23, 0.92)' : 'rgba(15, 23, 42, 0.88)';
  const plateBorder = member.color || (isLight ? '#44403C' : 'rgba(255, 255, 255, 0.24)');

  return (
    <SpireTactilePressable
      testID={`summit-photo-member-${member.id}`}
      small
      onPress={() => onSelect(member.id)}
      accessibilityRole="button"
      accessibilityLabel={`Select ${member.playerName} (${member.fighter}) to change pose`}
      accessibilityState={{ selected: isSelected }}
      style={[st.stageSlot, compact && st.stageSlotCompact, ultraCompact && st.stageSlotUltraCompact, showSelectionRing && st.stageSlotSelected, WEB_POINTER, WEB_TAP_CLEAN]}
    >
      {showSelectionRing && (
        <View style={st.editingPill} testID="summit-photo-selection-ring">
          <Text style={st.editingPillText} numberOfLines={1}>POSING</Text>
        </View>
      )}
      <View style={st.avatarWrap}>
        <View style={flipped ? st.flippedRig : undefined}>
          <FighterAvatar
            character={member.fighter}
            size={avatarSize}
            loadoutOverride={member.wardrobe}
            closeup="full"
            mood={won ? 'victory' : 'idle'}
            emote={emoteDef}
            emotePlayId={emotePlayId}
            emotion={pose.emotion}
            animate={animate}
            testID={`summit-photo-rig-${member.id}`}
          />
        </View>
      </View>
      <View style={[st.memberPlate, compact && st.memberPlateCompact, ultraCompact && st.memberPlateUltraCompact, { backgroundColor: plateBg, borderColor: plateBorder }]}>
        <View style={st.memberNameRow}>
          <View style={[st.memberColorDot, { backgroundColor: member.color }]} />
          <Text style={[st.memberNameText, compact && st.memberNameTextCompact, ultraCompact && st.memberNameTextUltraCompact]} numberOfLines={1}>
            {member.playerName}
          </Text>
        </View>
        <View style={st.memberTitleRow}>
          <Icon name={member.titleBadgeIcon} size={ultraCompact ? 8 : compact ? 10 : 11} color={member.color || backdrop.accentColor} noShadow />
          <Text style={[st.memberTitleText, compact && st.memberTitleTextCompact, ultraCompact && st.memberTitleTextUltraCompact]} numberOfLines={1}>
            {member.title}
          </Text>
        </View>
        {!ultraCompact && (
          <View style={st.memberStatPill}>
            <Text style={[st.memberStatText, compact && st.memberStatTextCompact]} numberOfLines={1}>{member.greatestHitValue}</Text>
          </View>
        )}
      </View>
    </SpireTactilePressable>
  );
});

export function SummitGroupPhotoModal({
  visible, recap, onClose, onBackToReel,
}: SummitGroupPhotoModalProps): React.ReactElement | null {
  const { width: winW, height: winH } = useWindowDimensions();
  const appActive = useAppActive();
  const reduced = useReducedMotion();
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible);

  const crew = useMemo(() => recap.crew.slice(0, COOP_MAX_PLAYERS), [recap.crew]);
  const crewKey = useMemo(() => `${recap.seed}:${crew.map(m => m.id).join(',')}`, [recap.seed, crew]);

  const [selectedMemberId, setSelectedMemberId] = useState(() => crew[0]?.id || '');
  const [poseMap, setPoseMap] = useState<Record<string, MemberPoseState>>(() => buildInitialPoseMap(crew));
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [backdropId, setBackdropId] = useState(GROUP_PHOTO_BACKDROPS[0].id);
  const [isCapturing, setIsCapturing] = useState(false);
  const [photoReady, setPhotoReady] = useState(false);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'share' | 'download' | null>(null);

  const stageRef = useRef<View | null>(null);
  const mountedRef = useRef(true);
  const rafIdsRef = useRef<number[]>([]);
  const crewRef = useRef(crew);
  crewRef.current = crew;
  const randSeedRef = useRef(seedFromKey(`photo-rand:${recap.seed || 'summit'}`));
  const dateStamp = useMemo(() => { try { return new Date().toISOString().slice(0, 10); } catch { return 'SUMMIT'; } }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (typeof cancelAnimationFrame === 'function') {
        for (const id of rafIdsRef.current) cancelAnimationFrame(id);
      }
      rafIdsRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const activeCrew = crewRef.current;
    randSeedRef.current = seedFromKey(`photo-rand:${recap.seed || 'summit'}`);
    setSelectedMemberId(activeCrew[0]?.id || '');
    setPoseMap(buildInitialPoseMap(activeCrew));
    setActivePresetId(null);
    setIsCapturing(false);
    setPhotoReady(false);
    setCapturedBlob(null);
    setShareNote(null);
    setBusyAction(null);
  }, [visible, crewKey, recap.seed]);

  const flashOp = useSharedValue(0);
  const stageRecoil = useSharedValue(1);

  useEffect(() => () => { cancelAnimation(flashOp); cancelAnimation(stageRecoil); }, [flashOp, stageRecoil]);

  const flashAnimStyle = useAnimatedStyle(() => ({ opacity: flashOp.value }));
  const stageRecoilStyle = useAnimatedStyle(() => ({ transform: [{ scale: stageRecoil.value }] }));

  const activeBackdrop = BACKDROPS_BY_ID[backdropId] ?? GROUP_PHOTO_BACKDROPS[0];
  const effectiveSelectedId = crew.some(m => m.id === selectedMemberId) ? selectedMemberId : (crew[0]?.id ?? '');
  const selectedMember = crew.find(m => m.id === effectiveSelectedId) ?? crew[0];
  const selectedPoseState = poseMap[effectiveSelectedId] ?? DEFAULT_POSE;

  const isWideDesktop = winW >= 820;
  const isCompactPhone = winW < 420 || winH < 720;
  const stageWidth = useMemo(() => {
    if (isWideDesktop) return Math.max(280, Math.min(368, Math.floor(Math.max(420, winH - 140) * 0.8), Math.floor(winW * 0.42)));
    const maxW = Math.max(204, Math.min(340, winW - 36));
    const targetH = photoReady ? Math.max(250, Math.min(420, winH - 190)) : Math.max(230, Math.min(336, Math.floor(winH * 0.42)));
    return Math.min(maxW, Math.max(photoReady ? 0 : 196, Math.floor(targetH * 0.8)));
  }, [isWideDesktop, winW, winH, photoReady]);
  const stageHeight = Math.round(stageWidth * 1.25);

  const handleSelectMember = useCallback((id: string) => { sfx('click'); setSelectedMemberId(id); }, []);
  const handleSelectBackdrop = useCallback((id: string) => { sfx('click'); setBackdropId(id); }, []);
  const handleRetake = useCallback(() => { sfx('back'); setPhotoReady(false); setCapturedBlob(null); setShareNote(null); }, []);

  const updateSelectedPose = useCallback((updater: (cur: MemberPoseState) => MemberPoseState, clearPreset = false) => {
    if (!effectiveSelectedId) return;
    sfx('click');
    if (clearPreset) setActivePresetId(null);
    setPoseMap(prev => ({ ...prev, [effectiveSelectedId]: updater(prev[effectiveSelectedId] ?? DEFAULT_POSE) }));
  }, [effectiveSelectedId]);

  const handleSelectPose = useCallback((poseId: string) => updateSelectedPose(c => ({ ...c, poseId, emotePlayId: c.emotePlayId + 1 }), true), [updateSelectedPose]);
  const handleToggleFlip = useCallback(() => updateSelectedPose(c => ({ ...c, flipped: !c.flipped, emotePlayId: c.emotePlayId + 1 })), [updateSelectedPose]);

  const applyCrewPoses = useCallback((presetId: string | null, pick: (idx: number) => { poseId: string; flipped: boolean }) => {
    sfx('confirm');
    setActivePresetId(presetId);
    setPoseMap(prev => Object.fromEntries(
      crew.map((m, idx) => [m.id, { ...pick(idx), emotePlayId: (prev[m.id]?.emotePlayId ?? 1) + 1 }]),
    ));
  }, [crew]);

  const handleRandomize = useCallback(() => applyCrewPoses(null, idx => {
    const rPose = nextDeterministicUnit(randSeedRef.current);
    const rFlip = nextDeterministicUnit(rPose.nextSeed);
    randSeedRef.current = rFlip.nextSeed;
    return {
      poseId: (GROUP_PHOTO_POSES[Math.floor(rPose.value * GROUP_PHOTO_POSES.length)] ?? GROUP_PHOTO_POSES[idx % GROUP_PHOTO_POSES.length]).id,
      flipped: rFlip.value < 0.4,
    };
  }), [applyCrewPoses]);

  const handleApplyPreset = useCallback((preset: GroupPhotoSquadPresetDef) => applyCrewPoses(preset.id, idx => ({
    poseId: preset.memberPoses[idx % preset.memberPoses.length] ?? GROUP_PHOTO_POSES[0].id,
    flipped: shouldFlipInitial(crew.length, idx),
  })), [applyCrewPoses, crew.length]);

  const handleSnapPhoto = useCallback(async () => {
    if (isCapturing) return;
    setIsCapturing(true);
    setShareNote(null);
    playCameraShutterSfx();
    cancelAnimation(flashOp);
    cancelAnimation(stageRecoil);
    if (reduced) {
      // Calm, meaning-preserving shutter confirmation under OS reduced motion (zero scale recoil).
      stageRecoil.value = 1;
      flashOp.value = staySequence(
        stayTiming(0.28, { duration: reducedFadeMs(MS.feedback), easing: EASE.ui }),
        stayTiming(0, { duration: reducedFadeMs(MS.quick), easing: EASE.exitSoft }),
      );
    } else {
      flashOp.value = staySequence(
        stayTiming(0.55, { duration: IMPACT_FX.flashMs, easing: EASE.enter }),
        stayTiming(0, { duration: MS.feedback, easing: EASE.exitSoft }),
      );
      stageRecoil.value = withSequence(
        withTiming(SCALE.press, { duration: PHASE.uiGatherMs, easing: EASE.ui }),
        withSpring(1, SPRING.snappy),
      );
    }
    try {
      await scheduleTwoFramePaint(rafIdsRef);
      const stageEl = stageRef.current as unknown as HTMLElement | null;
      const blob = stageEl ? await captureElementPngBlob(stageEl, EXPORT_PNG_W, EXPORT_PNG_H) : null;
      if (!mountedRef.current) return;
      setCapturedBlob(blob);
      setPhotoReady(true);
      if (!blob) setShareNote('Photo framed! Tap Share to send your crew recap or screenshot this card.');
    } catch {
      if (!mountedRef.current) return;
      setCapturedBlob(null);
      setPhotoReady(true);
      setShareNote('Photo framed! Tap Share to copy your Summit crew card.');
    } finally {
      if (mountedRef.current) setIsCapturing(false);
    }
  }, [isCapturing, reduced, flashOp, stageRecoil]);

  const runBlobAction = useCallback(async (kind: 'share' | 'download') => {
    if (busyAction) return;
    sfx('click');
    setBusyAction(kind);
    try {
      const meta = buildPhotoShareMeta(recap);
      if (kind === 'download' && Platform.OS === 'web' && capturedBlob && typeof document !== 'undefined' && typeof URL?.createObjectURL === 'function') {
        const url = URL.createObjectURL(capturedBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = meta.fileName;
        a.rel = 'noopener';
        a.style.display = 'none';
        document.body?.appendChild(a);
        a.click();
        a.remove();
        const revokeTimer = setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }, 10_000);
        if (typeof revokeTimer === 'object' && revokeTimer !== null && 'unref' in revokeTimer) (revokeTimer as { unref?: () => void }).unref?.();
        if (mountedRef.current) setShareNote(`Saved ${meta.fileName}!`);
        return;
      }
      const blob = capturedBlob ?? (typeof Blob !== 'undefined' ? new Blob([], { type: 'image/png' }) : ({} as Blob));
      const outcome = await shareImageBlob(blob, meta);
      if (mountedRef.current) setShareNote(outcome.message);
    } catch {
      if (mountedRef.current) setShareNote(kind === 'share' ? 'Could not share photo right now.' : 'Could not save PNG right now.');
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  }, [busyAction, capturedBlob, recap]);

  if (!rendered) return null;

  const isLight = activeBackdrop.frameStyle === 'polaroid';
  const showSelectionRing = !isCapturing && !photoReady;
  const rigAnimate = appActive && !reduced && !closing;

  const renderSlot = (member: SummitCrewMemberRecap, idx: number, avatarSize: number, compact: boolean, ultraCompact = false) => {
    const state = poseMap[member.id];
    const pose = POSES_BY_ID[state?.poseId ?? resolveInitialPoseId(member, idx)] ?? GROUP_PHOTO_POSES[0];
    const selected = effectiveSelectedId === member.id;
    return (
      <CrewStageSlot
        key={member.id}
        member={member}
        pose={pose}
        emotePlayId={state?.emotePlayId ?? 1}
        flipped={state?.flipped ?? false}
        avatarSize={avatarSize}
        compact={compact}
        ultraCompact={ultraCompact}
        isSelected={selected}
        showSelectionRing={showSelectionRing && selected}
        won={recap.won}
        backdrop={activeBackdrop}
        animate={rigAnimate}
        onSelect={handleSelectMember}
      />
    );
  };

  const renderCrewFormation = () => {
    const n = crew.length;
    if (n === 0) return null;
    if (n === 1) {
      const soloSize = Math.round(Math.min(164, Math.max(118, stageWidth * 0.44)));
      return (
        <View style={st.formationSolo}>
          <View style={st.soloCrestFlank}><Icon name={recap.won ? 'lorc/trophy' : 'lorc/mountaintop'} size={22} color={activeBackdrop.accentColor} noShadow /></View>
          {renderSlot(crew[0], 0, soloSize, false)}
          <View style={st.soloCrestFlank}><Icon name="delapouite/falling-star" size={22} color={activeBackdrop.accentColor} noShadow /></View>
        </View>
      );
    }
    if (n <= 3) {
      const size = n === 2 ? Math.round(Math.min(118, Math.max(88, stageWidth * 0.32))) : Math.round(Math.min(94, Math.max(62, stageWidth * 0.27)));
      return (
        <View style={n === 2 ? st.formationDuo : st.formationTrio}>
          {crew.map((m, idx) => <View key={m.id} style={st.flexSlotWrap}>{renderSlot(m, idx, size, n === 3 && stageWidth < 330)}</View>)}
        </View>
      );
    }
    const isQuad = n === 4;
    const backCount = isQuad ? 2 : Math.ceil(n / 2);
    const rows = [
      crew.slice(0, backCount).map((m, i) => ({ m, i })),
      crew.slice(backCount).map((m, i) => ({ m, i: backCount + i })),
    ];
    const size = isQuad ? Math.round(Math.min(86, Math.max(64, stageWidth * 0.235)))
      : n <= 6 ? Math.round(Math.min(68, Math.max(40, stageWidth * 0.2)))
        : Math.round(Math.min(54, Math.max(34, stageWidth * 0.155)));

    return (
      <View style={isQuad ? st.formationQuad : st.formationLarge}>
        {rows.map((row, rowIdx) => (
          <View key={rowIdx} style={[isQuad ? st.quadRow : st.largeRow, { zIndex: rowIdx === 0 ? 2 : 5 }]}>
            {row.map(({ m, i }) => renderSlot(m, i, size, true, !isQuad))}
          </View>
        ))}
      </View>
    );
  };

  const ascentBadgeLabel = `${recap.ascent > 0 ? `ASCENT ${recap.ascent}` : 'SUMMIT'} · FL ${recap.floorsCleared}/${recap.totalFloors}`;
  const cleanSeed = (recap.seed || 'SUMMIT').replace(/^#/, '');
  const squadSummaryLabel = `${recap.isCoop ? `${crew.length}P SQUAD` : 'SOLO CLIMB'} · ${formatBigNumber(recap.totalCrewDamage)} DMG · ${recap.totalDurationLabel}`;

  const stageSection = (
    <View style={st.stageColumn}>
      <Animated.View style={[st.stageOuterFrame, stageRecoilStyle]}>
        <View ref={stageRef} collapsable={false} testID="summit-photo-stage" style={[st.stageCanvas, { width: stageWidth, height: stageHeight, backgroundColor: activeBackdrop.bgColors[0] }]}>
          <SpireCrossfadeSwap swapKey={activeBackdrop.id} fast minOpacity={0.35} style={StyleSheet.absoluteFill}>
            <BackdropArtwork backdrop={activeBackdrop} seed={recap.seed} />
          </SpireCrossfadeSwap>
          <View style={[st.stageContent, isLight && st.stageContentPolaroid]}>
            <View style={st.stageHeader}>
              <View style={st.stageBadgeRow}>
                <View style={[st.ascentBadge, { backgroundColor: activeBackdrop.badgeBg }]}>
                  <Icon name={activeBackdrop.icon} size={11} color={activeBackdrop.badgeText} noShadow />
                  <Text style={[st.ascentBadgeText, { color: activeBackdrop.badgeText }]} numberOfLines={1}>{ascentBadgeLabel}</Text>
                </View>
                <View style={[st.outcomePill, { borderColor: activeBackdrop.accentColor, backgroundColor: isLight ? 'rgba(217, 119, 6, 0.14)' : 'rgba(15, 23, 42, 0.56)' }]}>
                  <Text style={[st.outcomePillText, { color: isLight ? '#92400E' : activeBackdrop.accentColor }]} numberOfLines={1}>
                    {recap.won ? 'SUMMIT CLEARED' : 'SUMMIT RUN'}
                  </Text>
                </View>
              </View>
              <Text style={[st.stageHeadline, isCompactPhone && st.stageHeadlineCompact, { color: activeBackdrop.textColor }, !isLight && st.stageHeadlineShadow]} numberOfLines={2}>
                {recap.headline}
              </Text>
            </View>
            <View style={st.crewStageArea}>{renderCrewFormation()}</View>
            <View style={[st.stageFooter, isLight ? st.stageFooterPolaroid : st.stageFooterDark]}>
              <Text style={[st.squadSummaryText, { color: activeBackdrop.textColor }]} numberOfLines={1}>{squadSummaryLabel}</Text>
              <Text style={[st.seedStampText, { color: activeBackdrop.subtextColor }]} numberOfLines={1}>SEED #{cleanSeed} · {dateStamp}</Text>
              <Text style={[st.watermarkText, { color: isLight ? '#92400E' : activeBackdrop.accentColor }]} numberOfLines={1}>TRIOEVO • STARFALL SUMMIT</Text>
            </View>
          </View>
        </View>
        <Animated.View pointerEvents="none" style={[st.flashOverlay, flashAnimStyle]} testID="summit-photo-flash" />
      </Animated.View>
    </View>
  );

  const controlsSection = (
    <View style={[st.controlsPanel, isWideDesktop && st.controlsPanelWide]}>
      {!photoReady ? (
        <>
          <View style={st.controlSection}>
            <View style={st.controlHeaderRow}>
              <Text style={st.controlLabel} numberOfLines={1}>{selectedMember ? `POSING: ${selectedMember.playerName.toUpperCase()}` : 'SELECT FIGHTER'}</Text>
              <View style={st.quickToolsRow}>
                <SpireTactilePressable testID="summit-photo-flip" small onPress={handleToggleFlip} style={[st.toolMiniBtn, selectedPoseState.flipped && st.toolMiniBtnActive, WEB_POINTER, WEB_TAP_CLEAN]} accessibilityRole="button" accessibilityLabel="Flip selected fighter horizontally">
                  <Icon name="lorc/mirror-mirror" size={12} color={selectedPoseState.flipped ? '#1A1715' : '#FEF9E7'} noShadow />
                  <Text style={[st.toolMiniBtnText, selectedPoseState.flipped && st.toolMiniBtnTextActive]} numberOfLines={1}>Flip</Text>
                </SpireTactilePressable>
                <SpireTactilePressable testID="summit-photo-randomize" small onPress={handleRandomize} style={[st.toolMiniBtn, WEB_POINTER, WEB_TAP_CLEAN]} accessibilityRole="button" accessibilityLabel="Randomize all crew poses">
                  <Icon name="delapouite/rolling-dices" size={12} color="#FFE033" noShadow />
                  <Text style={st.toolMiniBtnText} numberOfLines={1}>Randomize</Text>
                </SpireTactilePressable>
              </View>
            </View>
            {crew.length > 1 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipStrip}>
                {crew.map(m => (
                  <PhotoChip
                    key={m.id}
                    testID={`summit-photo-select-${m.id}`}
                    active={m.id === effectiveSelectedId}
                    onPress={() => handleSelectMember(m.id)}
                    style={st.crewPill}
                    activeStyle={st.crewPillActive}
                    textStyle={st.crewPillText}
                    activeTextStyle={st.darkText}
                    label={m.playerName}
                    leading={<View style={[st.crewPillDot, { backgroundColor: m.color }]} />}
                  />
                ))}
              </ScrollView>
            )}
          </View>

          <View style={st.controlSection}>
            <Text style={st.controlLabel} numberOfLines={1}>POSE</Text>
            <View style={st.wrapRow}>
              {GROUP_PHOTO_POSES.map(pose => {
                const active = selectedPoseState.poseId === pose.id;
                return (
                  <PhotoChip
                    key={pose.id}
                    testID={`summit-photo-pose-${pose.id}`}
                    active={active}
                    onPress={() => handleSelectPose(pose.id)}
                    style={st.poseChip}
                    activeStyle={st.crewPillActive}
                    textStyle={st.poseChipText}
                    activeTextStyle={st.darkText}
                    label={pose.label}
                    leading={<Icon name={pose.icon} size={13} color={active ? '#1A1715' : '#FFE033'} noShadow />}
                  />
                );
              })}
            </View>
          </View>

          <View style={st.controlSection}>
            <Text style={st.controlLabel} numberOfLines={1}>SQUAD PRESETS</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipStrip}>
              {GROUP_PHOTO_SQUAD_PRESETS.map(preset => {
                const active = activePresetId === preset.id;
                return (
                  <PhotoChip
                    key={preset.id}
                    testID={`summit-photo-preset-${preset.id}`}
                    active={active}
                    onPress={() => handleApplyPreset(preset)}
                    style={st.presetPill}
                    activeStyle={st.presetPillActive}
                    textStyle={st.presetPillText}
                    activeTextStyle={st.presetPillTextActive}
                    label={preset.label}
                    leading={<Icon name={preset.icon} size={12} color={active ? '#1A1715' : '#99F6E4'} noShadow />}
                  />
                );
              })}
            </ScrollView>
          </View>

          <View style={st.controlSection}>
            <Text style={st.controlLabel} numberOfLines={1}>BACKDROP & FRAME</Text>
            <View style={st.wrapRow}>
              {GROUP_PHOTO_BACKDROPS.map(bg => (
                <PhotoChip
                  key={bg.id}
                  testID={`summit-photo-backdrop-${bg.id}`}
                  active={bg.id === activeBackdrop.id}
                  onPress={() => handleSelectBackdrop(bg.id)}
                  style={st.backdropCard}
                  activeStyle={st.backdropCardActive}
                  textStyle={st.backdropLabel}
                  activeTextStyle={st.backdropLabelActive}
                  label={bg.label}
                  leading={
                    <View style={[st.backdropSwatch, { backgroundColor: bg.bgColors[0], borderColor: bg.accentColor }]}>
                      <Icon name={bg.icon} size={11} color={bg.accentColor} noShadow />
                    </View>
                  }
                />
              ))}
            </View>
          </View>
        </>
      ) : isWideDesktop ? (
        <PaperSurface testID="summit-photo-ready-panel" tone="walnut" stitched borderColor={PAPER.goldDark} radius={12} elevation="sm" contentStyle={st.readyCardInner}>
          <View style={st.readyBadgeRow}>
            <Icon name="delapouite/party-popper" size={18} color={PAPER.goldLight} noShadow />
            <Text style={st.readyTitle} numberOfLines={1}>Photo Ready!</Text>
          </View>
          <Text style={st.readySub}>4:5 Studio Polaroid snapped at 1080×1350 with zero HUD clutter — ready for X, Discord, or iMessage!</Text>
          {shareNote && (
            <View style={st.shareNoteBox} testID="summit-photo-status-note">
              <Text style={st.shareNoteText}>{shareNote}</Text>
            </View>
          )}
        </PaperSurface>
      ) : null}
    </View>
  );

  const narrowReady = winW < 400;
  const shareBtn = (
    <StitchedButton testID="summit-photo-share" variant="gold" size="sm" fullWidth disabled={busyAction === 'share'} icon="delapouite/post-stamp" label={busyAction === 'share' ? 'Sharing…' : 'Share Photo'} onPress={() => void runBlobAction('share')} accessibilityLabel="Share Group Photo" style={narrowReady ? undefined : { flex: 1.3 }} />
  );
  const downloadBtn = (
    <StitchedButton testID="summit-photo-download" variant="teal" size="sm" fullWidth disabled={busyAction === 'download'} icon="delapouite/upgrade" label={busyAction === 'download' ? 'Saving…' : 'Save PNG'} onPress={() => void runBlobAction('download')} accessibilityLabel="Save Group Photo PNG" style={{ flex: 1 }} />
  );
  const retakeBtn = (
    <StitchedButton testID="summit-photo-retake" variant="cream" size="sm" fullWidth={narrowReady} icon="lorc/cycle" label="Retake" onPress={handleRetake} accessibilityLabel="Retake Group Photo" style={narrowReady ? { flex: 1 } : undefined} />
  );

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose} statusBarTranslucent>
      <View style={st.backdropHost} testID="summit-group-photo-modal" pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdropScrimLayer, backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} disabled={closing} onPress={closing ? undefined : onClose} accessibilityRole="button" accessibilityLabel="Close Group Photo Studio" />
        <Animated.View style={[st.modalSheet, isWideDesktop ? st.modalSheetWide : st.modalSheetCompact, { maxHeight: Math.max(520, winH - 24) }, panelStyle]}>
          <PaperTextureLayer tone="walnut" opacity={0.76} />
          <View pointerEvents="none" style={st.sheetInnerStitch} />
          <WashiTape variant="gold" angle={-18} width={38} height={11} style={st.sheetTapeTL} />
          <WashiTape variant="cream" angle={16} width={38} height={11} style={st.sheetTapeTR} />

          <View style={st.topHeader}>
            <View style={st.topHeaderLeft}>
              <View style={st.studioDot}><Icon name="delapouite/sparkles" size={14} color={PAPER.ink} noShadow /></View>
              <View style={st.flexMinZero}>
                <Text style={st.topTitle} numberOfLines={1}>PHOTO STUDIO</Text>
                <Text style={st.topSub} numberOfLines={1}>Tap a hero to pose</Text>
              </View>
            </View>
            <View style={st.quickToolsRow}>
              {onBackToReel && (
                <SpireTactilePressable testID="summit-photo-back-to-reel" small onPress={() => { sfx('back'); onBackToReel(); }} style={[st.reelPillBtn, WEB_POINTER, WEB_TAP_CLEAN]} accessibilityRole="button" accessibilityLabel="Back to Highlight Reel">
                  <Icon name="delapouite/theater" size={13} color={PAPER.cream} noShadow />
                  <Text style={st.reelPillText} numberOfLines={1}>{winW < 420 ? 'Reel' : 'Highlight Reel'}</Text>
                </SpireTactilePressable>
              )}
              <SpireTactilePressable testID="summit-photo-close" small onPress={() => { sfx('back'); onClose(); }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={[st.closeBtn, WEB_POINTER, WEB_TAP_CLEAN]} accessibilityRole="button" accessibilityLabel="Close Photo Studio">
                <Icon name="lorc/cross-mark" size={14} color={PAPER.ink} noShadow />
              </SpireTactilePressable>
            </View>
          </View>

          <Animated.View style={[st.modalBodyContent, contentStyle]}>
            {isWideDesktop ? (
              <View style={st.bodyWideRow}>
                {stageSection}
                <ScrollView style={st.controlsScrollWide} contentContainerStyle={st.controlsScrollContent} showsVerticalScrollIndicator={false}>{controlsSection}</ScrollView>
              </View>
            ) : (
              <View style={st.bodyPortraitCol}>
                <View style={st.pinnedStageWrap}>{stageSection}</View>
                {!photoReady && (
                  <ScrollView style={st.controlsScrollPortrait} contentContainerStyle={st.controlsScrollContent} showsVerticalScrollIndicator={false}>{controlsSection}</ScrollView>
                )}
              </View>
            )}
          </Animated.View>

          <View style={st.footerActionBar} testID="summit-photo-action-bar">
            <SpireCrossfadeSwap swapKey={photoReady ? 'ready' : 'capture'} fast>
              {!photoReady ? (
                <StitchedButton testID="summit-photo-snap" variant="gold" size="md" fullWidth staples disabled={isCapturing} icon="delapouite/eye-target" label={isCapturing ? 'Snapping 1080×1350…' : 'Snap Photo'} onPress={() => void handleSnapPhoto()} accessibilityLabel="Snap Summit Group Photo" />
              ) : (
                <View style={st.photoReadyFooter} testID="summit-photo-ready-bar">
                  {!isWideDesktop && (
                    <View style={st.photoReadyBannerRow}>
                      <Icon name="delapouite/party-popper" size={15} color={PAPER.goldLight} noShadow />
                      <Text style={st.photoReadyBannerText} numberOfLines={1}>Photo Ready!</Text>
                      {shareNote && <Text style={st.photoReadyInlineNote} numberOfLines={1} testID="summit-photo-status-note">· {shareNote}</Text>}
                    </View>
                  )}
                  {narrowReady ? (
                    <View style={st.photoReadyFooter}>
                      {shareBtn}
                      <View style={st.photoReadyBtnRow}>{downloadBtn}{retakeBtn}</View>
                    </View>
                  ) : (
                    <View style={st.photoReadyBtnRow}>{shareBtn}{downloadBtn}{retakeBtn}</View>
                  )}
                </View>
              )}
            </SpireCrossfadeSwap>
          </View>
        </Animated.View>
      </View>
    </MotionModal>
  );
}

export default SummitGroupPhotoModal;

const st = StyleSheet.create({
  flexMinZero: { flex: 1, minWidth: 0 },
  darkText: { color: '#1A1715' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  backdropHost: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 10 },
  backdropScrimLayer: { backgroundColor: 'rgba(26, 20, 15, 0.92)' },
  modalBodyContent: { flexShrink: 1, minHeight: 0, width: '100%' },
  modalSheet: { position: 'relative', width: '100%', backgroundColor: PAPER.walnut, borderRadius: RADIUS.sheet, borderWidth: 2.5, borderBottomWidth: 4, borderColor: PAPER.kraftRim, borderBottomColor: PAPER.corrugated, overflow: 'hidden', ...PAPER_SHADOW.lg },
  sheetInnerStitch: { position: 'absolute', top: 4, right: 4, bottom: 4, left: 4, borderRadius: RADIUS.sheet - 4, borderWidth: 1.2, borderStyle: 'dashed', borderColor: 'rgba(255, 250, 238, 0.16)', zIndex: 1 },
  sheetTapeTL: { position: 'absolute', top: 2, left: 10, zIndex: 12 },
  sheetTapeTR: { position: 'absolute', top: 2, right: 10, zIndex: 12 },
  modalSheetCompact: { maxWidth: 460 },
  modalSheetWide: { maxWidth: 860 },

  topHeader: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#362A20', borderBottomWidth: 1.5, borderStyle: 'dashed', borderBottomColor: 'rgba(255, 250, 238, 0.2)' },
  topHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  studioDot: { width: 28, height: 28, borderRadius: 8, backgroundColor: PAPER.gold, borderWidth: 1.5, borderColor: PAPER.goldEdge, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.cream, letterSpacing: 0.8 },
  topSub: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '700', color: PAPER.kraftLight },
  reelPillBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: PAPER.walnutSurface, borderWidth: 1.5, borderStyle: 'dashed', borderColor: PAPER.walnutBorder, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  reelPillText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.cream, flexShrink: 1 },
  closeBtn: { width: 28, height: 28, borderRadius: 999, backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center' },

  bodyPortraitCol: { flexShrink: 1, alignItems: 'center', width: '100%', minHeight: 0 },
  pinnedStageWrap: { paddingTop: 8, paddingBottom: 6, paddingHorizontal: 10, alignItems: 'center', width: '100%', flexShrink: 0 },
  controlsScrollPortrait: { width: '100%', flexShrink: 1 },
  bodyWideRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 18, padding: 16, flexShrink: 1, minHeight: 0 },
  controlsScrollWide: { flex: 1, maxWidth: 420, minWidth: 280 },
  controlsScrollContent: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 10, gap: 8 },

  stageColumn: { alignItems: 'center', justifyContent: 'center' },
  stageOuterFrame: { borderRadius: 16, borderWidth: 3, borderColor: PAPER.kraftLight, overflow: 'hidden', ...PAPER_SHADOW.lg },
  stageCanvas: { position: 'relative', overflow: 'hidden', borderRadius: 14 },
  stageContent: { flex: 1, paddingHorizontal: 10, paddingTop: 10, paddingBottom: 9, justifyContent: 'space-between' },
  stageContentPolaroid: { paddingHorizontal: 15, paddingTop: 15, paddingBottom: 9 },
  flashOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: '#FFFDF5', borderRadius: 14 },

  stageHeader: { alignItems: 'center', gap: 5 },
  stageBadgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, flexWrap: 'wrap' },
  ascentBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  ascentBadgeText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6, flexShrink: 1 },
  outcomePill: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2 },
  outcomePillText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.8, flexShrink: 1 },
  stageHeadline: { fontFamily: DISPLAY_FONT, fontSize: 18, lineHeight: 21, fontWeight: '900', textAlign: 'center', letterSpacing: 0.5 },
  stageHeadlineCompact: { fontSize: 15.5, lineHeight: 18.5 },
  stageHeadlineShadow: { textShadowColor: 'rgba(0, 0, 0, 0.55)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 4 },

  crewStageArea: { flex: 1, justifyContent: 'center', alignItems: 'center', width: '100%', paddingVertical: 4 },
  formationSolo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, width: '100%' },
  soloCrestFlank: { opacity: 0.82, paddingBottom: 24 },
  formationDuo: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 10, width: '100%' },
  formationTrio: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', width: '100%', gap: 4 },
  flexSlotWrap: { flex: 1, alignItems: 'center' },
  formationQuad: { width: '100%', alignItems: 'center', justifyContent: 'center', gap: 4 },
  quadRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-evenly', width: '100%' },
  formationLarge: { width: '100%', alignItems: 'center', justifyContent: 'center', gap: 3 },
  largeRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', width: '100%', gap: 2 },

  stageSlot: { alignItems: 'center', justifyContent: 'flex-end', padding: 4, borderRadius: 12, borderWidth: 2, borderColor: 'transparent', position: 'relative' },
  stageSlotCompact: { padding: 2 },
  stageSlotUltraCompact: { flex: 1, minWidth: 0, padding: 1, borderRadius: 8 },
  stageSlotSelected: { borderColor: '#FFE033', borderStyle: 'dashed', backgroundColor: 'rgba(255, 224, 51, 0.1)' },
  editingPill: { position: 'absolute', top: -9, right: 2, zIndex: 12, backgroundColor: '#FFE033', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  editingPillText: { fontSize: 8, fontWeight: '900', color: '#1A1715', letterSpacing: 0.6 },
  avatarWrap: { alignItems: 'center', justifyContent: 'center', position: 'relative' },
  flippedRig: { transform: [{ scaleX: -1 }] },

  memberPlate: { alignItems: 'center', borderRadius: 8, borderWidth: 1, paddingHorizontal: 5, paddingVertical: 2.5, marginTop: 2, maxWidth: 112, gap: 1 },
  memberPlateCompact: { paddingHorizontal: 3, paddingVertical: 2, maxWidth: 78, borderRadius: 7 },
  memberPlateUltraCompact: { width: '100%', paddingHorizontal: 2, paddingVertical: 1.5, maxWidth: 72, borderRadius: 6 },
  memberNameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, maxWidth: '100%' },
  memberColorDot: { width: 6, height: 6, borderRadius: 999, flexShrink: 0 },
  memberNameText: { fontSize: 10, fontWeight: '900', color: '#FFFFFF', flexShrink: 1 },
  memberNameTextCompact: { fontSize: 8.5 },
  memberNameTextUltraCompact: { fontSize: 7.5 },
  memberTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2.5, maxWidth: '100%' },
  memberTitleText: { fontSize: 8, fontWeight: '900', letterSpacing: 0.3, flexShrink: 1, color: '#FDE68A' },
  memberTitleTextCompact: { fontSize: 6.5, letterSpacing: 0.15 },
  memberTitleTextUltraCompact: { fontSize: 6, letterSpacing: 0.1 },
  memberStatPill: { backgroundColor: 'rgba(255, 255, 255, 0.12)', borderRadius: 999, paddingHorizontal: 5, paddingVertical: 1, marginTop: 1 },
  memberStatText: { fontFamily: MONO_FONT, fontSize: 8, fontWeight: '800', color: '#E2E8F0', fontVariant: ['tabular-nums'] },
  memberStatTextCompact: { fontSize: 7 },

  stageFooter: { width: '100%', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, gap: 1, alignItems: 'center' },
  stageFooterDark: { backgroundColor: 'rgba(9, 9, 11, 0.66)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.14)' },
  stageFooterPolaroid: { backgroundColor: 'transparent', paddingTop: 6, paddingBottom: 2 },
  squadSummaryText: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '800', letterSpacing: 0.3, fontVariant: ['tabular-nums'] },
  seedStampText: { fontFamily: MONO_FONT, fontSize: 7.5, fontWeight: '700', letterSpacing: 0.2 },
  watermarkText: { fontFamily: DISPLAY_FONT, fontSize: 7.5, fontWeight: '900', letterSpacing: 0.9 },

  controlsPanel: { width: '100%', gap: 10 },
  controlsPanelWide: { flex: 1, minWidth: 300, maxWidth: 420, gap: 12 },
  controlSection: { gap: 6 },
  controlHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  controlLabel: { fontSize: 10.5, fontWeight: '900', color: '#D6D3D1', letterSpacing: 0.9, flexShrink: 1 },
  quickToolsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  toolMiniBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.walnutSurface, borderWidth: 1, borderColor: COLORS.walnutBorder, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  toolMiniBtnActive: { backgroundColor: COLORS.actionYellow, borderColor: COLORS.actionYellow },
  toolMiniBtnText: { fontSize: 10.5, fontWeight: '800', color: '#FEF9E7', flexShrink: 1 },
  toolMiniBtnTextActive: { color: '#1A1715' },

  chipStrip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 1 },
  crewPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.walnutSurface, borderWidth: 1.5, borderColor: COLORS.walnutBorder, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  crewPillActive: { backgroundColor: COLORS.actionYellow, borderColor: '#FEF08A' },
  crewPillDot: { width: 7, height: 7, borderRadius: 999 },
  crewPillText: { fontSize: 11, fontWeight: '800', color: '#FEF9E7', flexShrink: 1 },
  poseChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.walnutSurface, borderWidth: 1.5, borderColor: COLORS.walnutBorder, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, minWidth: '23%', flexGrow: 1 },
  poseChipText: { fontSize: 11, fontWeight: '800', color: '#F5F5F4', flexShrink: 1 },
  presetPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#243433', borderWidth: 1.5, borderColor: '#16AA98', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  presetPillActive: { backgroundColor: '#16AA98', borderColor: '#99F6E4' },
  presetPillText: { fontSize: 11, fontWeight: '800', color: '#CCFBF1', flexShrink: 1 },
  presetPillTextActive: { color: '#0B1F1D' },
  backdropCard: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.walnutSurface, borderWidth: 1.5, borderColor: COLORS.walnutBorder, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6, minWidth: '47%', flexGrow: 1 },
  backdropCardActive: { borderColor: COLORS.actionYellow, backgroundColor: '#4A4139' },
  backdropSwatch: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  backdropLabel: { fontSize: 11, fontWeight: '800', color: '#E7E5E4', flexShrink: 1 },
  backdropLabelActive: { color: COLORS.actionYellow },

  readyCardInner: { padding: 14, gap: 8 },
  readyBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  readyTitle: { fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: PAPER.goldLight, flexShrink: 1 },
  readySub: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 17, fontWeight: '600', color: PAPER.creamDeep },
  shareNoteBox: { backgroundColor: 'rgba(36, 105, 96, 0.3)', borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.sageHeader, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  shareNoteText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.sageHeader },

  footerActionBar: { position: 'relative', zIndex: 2, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#362A20', borderTopWidth: 1.5, borderStyle: 'dashed', borderTopColor: 'rgba(255, 250, 238, 0.2)' },
  photoReadyFooter: { gap: 7 },
  photoReadyBannerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  photoReadyBannerText: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.goldLight, flexShrink: 1 },
  photoReadyInlineNote: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.sageHeader, flexShrink: 1 },
  photoReadyBtnRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
