/**
 * Starfall Summit — Commemorative Crew Group Photo Studio (`SummitGroupPhotoModal`).
 *
 * "Everyone Is Here" photobooth & 4:5 viral PNG studio card export:
 *  - Renders all 1–8 crew members (`recap.crew`) live using real Mashimaro 16-bone
 *    `FighterAvatar` rigs with equipped outfits (`loadoutOverride={member.wardrobe}`),
 *    selectable poses (`GROUP_PHOTO_POSES`), mirror flip, squad presets
 *    (`GROUP_PHOTO_SQUAD_PRESETS`), and 4 SVG-crafted studio backdrops
 *    (`GROUP_PHOTO_BACKDROPS`).
 *  - Captures the spotless live studio stage (selection ring automatically hidden)
 *    to a crisp 1080×1350 PNG Blob via `captureElementPngBlob` paired with a
 *    procedural camera-shutter audio beat and aperture flash (respecting
 *    `useReducedMotion()`).
 *  - Delivers via `shareImageBlob` (Web Share API files → desktop PNG download →
 *    native Share fallback) with zero PostHog events and full battery guardrails.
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
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
  Svg,
} from 'react-native-svg';
import { sfx } from '@/audio';
import { chip } from '@/audio/chip';
import { audioFlags } from '@/audio/settings';
import { FighterAvatar } from '@/components/fighters';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import {
  PaperSurface,
  PaperTextureLayer,
  StitchedButton,
  WashiTape,
} from '@/components/papercraft';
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
import { EASE, MODAL_MOTION, MS, SCALE, SPRING, STAYS, reducedMs } from '@/utils/motion';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import {
  GROUP_PHOTO_BACKDROPS,
  GROUP_PHOTO_POSES,
  GROUP_PHOTO_SQUAD_PRESETS,
  type GroupPhotoBackdropDef,
  type GroupPhotoPoseDef,
  type GroupPhotoSquadPresetDef,
  type SummitCrewMemberRecap,
  type SummitRecapBundle,
} from '../engine/summitRecap';

export interface SummitGroupPhotoModalProps {
  visible: boolean;
  recap: SummitRecapBundle;
  onClose: () => void;
  onBackToReel?: () => void;
}

interface MemberPoseState {
  poseId: string;
  emotePlayId: number;
  flipped: boolean;
}

const EXPORT_PNG_WIDTH = 1080;
const EXPORT_PNG_HEIGHT = 1350;

const POSES_BY_ID: Readonly<Record<string, GroupPhotoPoseDef>> = Object.fromEntries(
  GROUP_PHOTO_POSES.map(p => [p.id, p]),
);

const BACKDROPS_BY_ID: Readonly<Record<string, GroupPhotoBackdropDef>> = Object.fromEntries(
  GROUP_PHOTO_BACKDROPS.map(b => [b.id, b]),
);

function resolveInitialPoseId(member: SummitCrewMemberRecap, index: number): string {
  const exact = GROUP_PHOTO_POSES.find(
    p => p.emoteId === member.suggestedEmoteId && p.emotion === member.suggestedEmotion,
  );
  if (exact) return exact.id;
  const byEmote = GROUP_PHOTO_POSES.find(p => p.emoteId === member.suggestedEmoteId);
  if (byEmote) return byEmote.id;
  return GROUP_PHOTO_POSES[index % GROUP_PHOTO_POSES.length].id;
}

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
  const map: Record<string, MemberPoseState> = {};
  crew.forEach((member, idx) => {
    map[member.id] = {
      poseId: resolveInitialPoseId(member, idx),
      emotePlayId: 1,
      // Gently angle outer teammates inward toward center for balanced composition
      flipped: shouldFlipInitial(crew.length, idx),
    };
  });
  return map;
}

/** Synthesizes a tactile 2-blade mechanical camera shutter + warm Polaroid chime via `chip`. */
function playCameraShutterSfx(): void {
  if (!audioFlags.sfx || !getIsAppActive()) return;
  if (!chip.ensure()) return;
  const t = chip.now + 0.008;
  // Blade 1 crisp aperture click
  chip.noise({
    at: t,
    dur: 0.028,
    vol: 0.4,
    short: true,
    filter: 3200,
    type: 'highpass',
    bus: 'sfx',
    tier: 'A',
    space: 'dry',
  });
  chip.tone({
    voice: 'pulse1',
    freq: 1180,
    slideTo: 420,
    at: t,
    dur: 0.022,
    vol: 0.22,
    duty: 0.25,
    bus: 'sfx',
    tier: 'A',
    space: 'dry',
  });
  // Blade 2 mechanical shutter close
  chip.noise({
    at: t + 0.044,
    dur: 0.036,
    vol: 0.32,
    short: false,
    filter: 1900,
    sweepTo: 880,
    bus: 'sfx',
    tier: 'A',
    space: 'dry',
  });
  // Warm "photo ready" 2-note chime
  chip.tone({
    voice: 'pulse2',
    freq: 880,
    at: t + 0.11,
    dur: 0.11,
    vol: 0.16,
    duty: 0.5,
    bus: 'sfx',
    tier: 'B',
    space: 'sfxRoom',
  });
  chip.tone({
    voice: 'pulse1',
    freq: 1318.5,
    at: t + 0.15,
    dur: 0.16,
    vol: 0.18,
    duty: 0.25,
    bus: 'sfx',
    tier: 'B',
    space: 'sfxRoom',
  });
}

function scheduleTwoFramePaint(
  rafRef: React.MutableRefObject<number[]>,
): Promise<void> {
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

function formatPhotoDateStamp(): string {
  try {
    return new Date().toISOString().slice(0, 10);
  } catch {
    return 'SUMMIT';
  }
}

function buildPhotoShareMeta(recap: SummitRecapBundle): {
  title: string;
  text: string;
  fileName: string;
} {
  const squadTag = recap.isCoop ? `${recap.crew.length}P Co-Op` : 'Solo';
  const ascentTag = recap.ascent > 0 ? `Ascension ${recap.ascent}` : 'Starfall Summit';
  const title = `TrioEvo ${ascentTag} Group Photo`;
  const crewLine = recap.crew.map(m => `${m.playerName} (${m.title})`).join(' · ');
  const cleanSeed = (recap.seed || 'summit').replace(/^#/, '');
  const text = [
    `${recap.headline} — TrioEvo ${ascentTag} (${squadTag}, Floor ${recap.floorsCleared}/${recap.totalFloors})`,
    recap.crewTagline,
    crewLine ? `Crew: ${crewLine}` : '',
    `Seed #${cleanSeed} · Total Damage ${formatBigNumber(recap.totalCrewDamage)}`,
  ]
    .filter(Boolean)
    .join('\n');
  const safeSeed = cleanSeed.replace(/[^A-Za-z0-9_-]/g, '-');
  return {
    title,
    text,
    fileName: `trioevo-summit-photo-${safeSeed}.png`,
  };
}

/** Rich SVG commemorative artwork for all 4 selectable `GROUP_PHOTO_BACKDROPS`. */
const BackdropArtwork: React.FC<{ backdrop: GroupPhotoBackdropDef; seed: string }> = React.memo(
  function BackdropArtwork({ backdrop, seed }) {
    const gradId = `gp-bg-${backdrop.id}`;
    const glowId = `gp-glow-${backdrop.id}`;

    if (backdrop.frameStyle === 'polaroid') {
      return (
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 400 500"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={backdrop.bgColors[0]} />
              <Stop offset="0.55" stopColor={backdrop.bgColors[1]} />
              <Stop offset="1" stopColor={backdrop.bgColors[2]} />
            </LinearGradient>
            <RadialGradient id={glowId} cx="50%" cy="46%" r="55%">
              <Stop offset="0" stopColor="#FFFDF7" stopOpacity="0.95" />
              <Stop offset="0.7" stopColor="#F5E6CB" stopOpacity="0.65" />
              <Stop offset="1" stopColor="#DFC7A0" stopOpacity="0.45" />
            </RadialGradient>
          </Defs>
          {/* Warm tactile Polaroid outer cardstock */}
          <Rect x="0" y="0" width="400" height="500" fill={`url(#${gradId})`} />
          <Rect x="5" y="5" width="390" height="490" fill="none" stroke="#D6C4A8" strokeWidth="1.5" rx="8" />
          {/* Inner instant-print photo window */}
          <Rect
            x="16"
            y="18"
            width="368"
            height="386"
            rx="10"
            fill={`url(#${glowId})`}
            stroke="#1C1917"
            strokeWidth="2.5"
          />
          {/* Subtle hand-drawn studio horizon & sparkle doodles */}
          <Path
            d="M28 362 Q120 340 200 356 T372 348"
            fill="none"
            stroke="#D97706"
            strokeWidth="2"
            strokeOpacity="0.28"
            strokeDasharray="6 6"
          />
          <Circle cx="46" cy="54" r="3" fill="#D97706" opacity="0.45" />
          <Circle cx="354" cy="58" r="3.5" fill="#D97706" opacity="0.4" />
          <Path d="M342 42 L345 50 L353 53 L345 56 L342 64 L339 56 L331 53 L339 50 Z" fill="#D97706" opacity="0.55" />
          <Path d="M56 320 L58 326 L64 328 L58 330 L56 336 L54 330 L48 328 L54 326 Z" fill="#B45309" opacity="0.4" />
          {/* Subtle bottom cardstock rule line */}
          <Line x1="28" y1="418" x2="372" y2="418" stroke="#CBB696" strokeWidth="1.2" strokeDasharray="4 4" />
        </Svg>
      );
    }

    if (backdrop.frameStyle === 'arcade') {
      return (
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 400 500"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={backdrop.bgColors[0]} />
              <Stop offset="0.55" stopColor={backdrop.bgColors[1]} />
              <Stop offset="1" stopColor={backdrop.bgColors[2]} />
            </LinearGradient>
            <RadialGradient id={glowId} cx="50%" cy="50%" r="58%">
              <Stop offset="0" stopColor="#FF4D6D" stopOpacity="0.34" />
              <Stop offset="0.6" stopColor="#7C1D42" stopOpacity="0.14" />
              <Stop offset="1" stopColor="#18122B" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="500" fill={`url(#${gradId})`} />
          <Rect x="0" y="0" width="400" height="500" fill={`url(#${glowId})`} />
          {/* Comic / Arcade diagonal speed-line rays */}
          <G opacity="0.14" stroke="#FFFDF7" strokeWidth="2">
            <Line x1="200" y1="255" x2="0" y2="40" />
            <Line x1="200" y1="255" x2="80" y2="0" />
            <Line x1="200" y1="255" x2="200" y2="0" />
            <Line x1="200" y1="255" x2="320" y2="0" />
            <Line x1="200" y1="255" x2="400" y2="40" />
            <Line x1="200" y1="255" x2="400" y2="190" />
            <Line x1="200" y1="255" x2="400" y2="360" />
            <Line x1="200" y1="255" x2="340" y2="500" />
            <Line x1="200" y1="255" x2="60" y2="500" />
            <Line x1="200" y1="255" x2="0" y2="360" />
            <Line x1="200" y1="255" x2="0" y2="190" />
          </G>
          {/* Bold tournament poster double frame + corner crop marks */}
          <Rect x="10" y="10" width="380" height="480" rx="10" fill="none" stroke="#FF4D6D" strokeWidth="3" />
          <Rect x="17" y="17" width="366" height="466" rx="6" fill="none" stroke="#FFE033" strokeWidth="1.2" strokeOpacity="0.6" />
          {/* Editorial accent stripes */}
          <Polygon points="0,425 400,408 400,420 0,437" fill="#FF4D6D" opacity="0.22" />
          <Circle cx="362" cy="48" r="18" fill="#FF4D6D" opacity="0.24" />
          <Circle cx="38" cy="446" r="12" fill="#FFE033" opacity="0.2" />
        </Svg>
      );
    }

    if (backdrop.frameStyle === 'starburst') {
      const rays: React.ReactElement[] = [];
      const rayCount = 16;
      for (let i = 0; i < rayCount; i++) {
        const a0 = (i * 2 * Math.PI) / rayCount;
        const a1 = a0 + Math.PI / rayCount;
        const r = 340;
        const x1 = 200 + Math.cos(a0) * r;
        const y1 = 250 + Math.sin(a0) * r;
        const x2 = 200 + Math.cos(a1) * r;
        const y2 = 250 + Math.sin(a1) * r;
        rays.push(
          <Polygon
            key={`ray-${seed}-${i}`}
            points={`200,250 ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`}
            fill="#FFE033"
            opacity="0.085"
          />,
        );
      }
      return (
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 400 500"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={backdrop.bgColors[0]} />
              <Stop offset="0.55" stopColor={backdrop.bgColors[1]} />
              <Stop offset="1" stopColor={backdrop.bgColors[2]} />
            </LinearGradient>
            <RadialGradient id={glowId} cx="50%" cy="48%" r="48%">
              <Stop offset="0" stopColor="#FFE033" stopOpacity="0.34" />
              <Stop offset="0.55" stopColor="#F59E0B" stopOpacity="0.12" />
              <Stop offset="1" stopColor="#09090B" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="500" fill={`url(#${gradId})`} />
          <G>{rays}</G>
          <Circle cx="200" cy="246" r="158" fill={`url(#${glowId})`} />
          {/* Constellation ring & gold double crest frame */}
          <Circle cx="200" cy="246" r="144" fill="none" stroke="#FFE033" strokeWidth="1" strokeOpacity="0.22" strokeDasharray="5 8" />
          <Rect x="10" y="10" width="380" height="480" rx="12" fill="none" stroke="#FFE033" strokeWidth="2.2" strokeOpacity="0.72" />
          <Rect x="16" y="16" width="368" height="468" rx="8" fill="none" stroke="#FFE033" strokeWidth="1" strokeOpacity="0.3" />
          <Circle cx="36" cy="36" r="3" fill="#FFE033" opacity="0.8" />
          <Circle cx="364" cy="36" r="3" fill="#FFE033" opacity="0.8" />
          <Circle cx="36" cy="464" r="3" fill="#FFE033" opacity="0.8" />
          <Circle cx="364" cy="464" r="3" fill="#FFE033" opacity="0.8" />
        </Svg>
      );
    }

    // Default: 'aurora' (starfall_aurora)
    return (
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 400 500"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0.2" y2="1">
            <Stop offset="0" stopColor={backdrop.bgColors[0]} />
            <Stop offset="0.52" stopColor={backdrop.bgColors[1]} />
            <Stop offset="1" stopColor={backdrop.bgColors[2]} />
          </LinearGradient>
          <RadialGradient id={glowId} cx="50%" cy="44%" r="52%">
            <Stop offset="0" stopColor="#F5B800" stopOpacity="0.24" />
            <Stop offset="0.55" stopColor="#14B8A6" stopOpacity="0.14" />
            <Stop offset="1" stopColor="#0F172A" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="400" height="500" fill={`url(#${gradId})`} />
        <Rect x="0" y="0" width="400" height="500" fill={`url(#${glowId})`} />
        {/* Sweeping aurora ribbons */}
        <Path
          d="M-20 140 Q100 72 210 132 T420 96 L420 156 Q290 198 190 158 T-20 194 Z"
          fill="#14B8A6"
          opacity="0.2"
        />
        <Path
          d="M-20 196 Q130 136 250 184 T420 148 L420 188 Q280 226 160 198 T-20 230 Z"
          fill="#F5B800"
          opacity="0.16"
        />
        {/* Falling stars & twinkling starfield */}
        <Line x1="58" y1="42" x2="96" y2="74" stroke="#FEF08A" strokeWidth="1.8" strokeOpacity="0.7" />
        <Circle cx="96" cy="74" r="2.5" fill="#FEF9C3" />
        <Line x1="312" y1="34" x2="348" y2="62" stroke="#99F6E4" strokeWidth="1.5" strokeOpacity="0.65" />
        <Circle cx="348" cy="62" r="2.2" fill="#CCFBF1" />
        <Circle cx="44" cy="112" r="1.6" fill="#FEF9E7" opacity="0.75" />
        <Circle cx="148" cy="48" r="1.8" fill="#FDE68A" opacity="0.8" />
        <Circle cx="268" cy="62" r="1.5" fill="#FEF9E7" opacity="0.7" />
        <Circle cx="356" cy="126" r="1.8" fill="#99F6E4" opacity="0.75" />
        <Circle cx="82" cy="212" r="1.4" fill="#FEF9E7" opacity="0.55" />
        <Circle cx="328" cy="204" r="1.5" fill="#FDE68A" opacity="0.6" />
        {/* Starfall Summit mountain silhouette */}
        <Polygon
          points="0,418 76,348 134,384 202,318 274,376 336,340 400,404 400,500 0,500"
          fill="#0B1220"
          opacity="0.52"
        />
        {/* Crisp golden commemorative hairline frame */}
        <Rect x="10" y="10" width="380" height="480" rx="12" fill="none" stroke="#F5B800" strokeWidth="1.8" strokeOpacity="0.65" />
      </Svg>
    );
  },
);

interface CrewStageSlotProps {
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
}

const CrewStageSlot: React.FC<CrewStageSlotProps> = React.memo(function CrewStageSlot({
  member,
  pose,
  emotePlayId,
  flipped,
  avatarSize,
  compact,
  ultraCompact = false,
  isSelected,
  showSelectionRing,
  won,
  backdrop,
  animate,
  onSelect,
}) {
  const isLightBackdrop = backdrop.frameStyle === 'polaroid';
  const emoteDef = useMemo(() => getEmoteById(pose.emoteId), [pose.emoteId]);
  const plateBg = isLightBackdrop ? 'rgba(28, 25, 23, 0.92)' : 'rgba(15, 23, 42, 0.88)';
  const plateBorder = member.color || (isLightBackdrop ? '#44403C' : 'rgba(255, 255, 255, 0.24)');

  return (
    <TouchableOpacity
      testID={`summit-photo-member-${member.id}`}
      activeOpacity={0.88}
      onPress={() => onSelect(member.id)}
      accessibilityRole="button"
      accessibilityLabel={`Select ${member.playerName} (${member.fighter}) to change pose`}
      accessibilityState={{ selected: isSelected }}
      style={[
        st.stageSlot,
        compact ? st.stageSlotCompact : null,
        ultraCompact ? st.stageSlotUltraCompact : null,
        showSelectionRing && st.stageSlotSelected,
        WEB_POINTER,
        WEB_TAP_CLEAN,
      ]}
    >
      {/* Editing indicator pill (automatically hidden on PNG capture) */}
      {showSelectionRing && (
        <View style={st.editingPill} testID="summit-photo-selection-ring">
          <Text style={st.editingPillText} numberOfLines={1}>
            POSING
          </Text>
        </View>
      )}

      {/* Live Mashimaro 16-bone Rig with equipped wardrobe & active pose (equal stature for every hero!) */}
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

      {/* Crisp Nameplate + Sandbox-VR Badass Title + Signature Stat Micro-Tag */}
      <View
        style={[
          st.memberPlate,
          compact && st.memberPlateCompact,
          ultraCompact && st.memberPlateUltraCompact,
          { backgroundColor: plateBg, borderColor: plateBorder },
        ]}
      >
        <View style={st.memberNameRow}>
          <View style={[st.memberColorDot, { backgroundColor: member.color }]} />
          <Text
            style={[
              st.memberNameText,
              compact && st.memberNameTextCompact,
              ultraCompact && st.memberNameTextUltraCompact,
            ]}
            numberOfLines={1}
          >
            {member.playerName}
          </Text>
        </View>
        <View style={st.memberTitleRow}>
          <Icon
            name={member.titleBadgeIcon}
            size={ultraCompact ? 8 : compact ? 10 : 11}
            color={member.color || backdrop.accentColor}
            noShadow
          />
          <Text
            style={[
              st.memberTitleText,
              compact && st.memberTitleTextCompact,
              ultraCompact && st.memberTitleTextUltraCompact,
              { color: '#FDE68A' },
            ]}
            numberOfLines={1}
          >
            {member.title}
          </Text>
        </View>
        {!ultraCompact && (
          <View style={st.memberStatPill}>
            <Text style={[st.memberStatText, compact && st.memberStatTextCompact]} numberOfLines={1}>
              {member.greatestHitValue}
            </Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
});

export function SummitGroupPhotoModal({
  visible,
  recap,
  onClose,
  onBackToReel,
}: SummitGroupPhotoModalProps): React.ReactElement | null {
  const { width: winW, height: winH } = useWindowDimensions();
  const appActive = useAppActive();
  const reduced = useReducedMotion();

  const crew = useMemo(() => recap.crew.slice(0, COOP_MAX_PLAYERS), [recap.crew]);
  const crewKey = useMemo(() => `${recap.seed}:${crew.map(m => m.id).join(',')}`, [recap.seed, crew]);

  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    () => crew[0]?.id || '',
  );
  const [poseMap, setPoseMap] = useState<Record<string, MemberPoseState>>(() =>
    buildInitialPoseMap(crew),
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [backdropId, setBackdropId] = useState<string>(GROUP_PHOTO_BACKDROPS[0].id);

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
  const dateStamp = useMemo(() => formatPhotoDateStamp(), []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (typeof cancelAnimationFrame === 'function') {
        for (const id of rafIdsRef.current) {
          cancelAnimationFrame(id);
        }
      }
      rafIdsRef.current = [];
    };
  }, []);

  // Reset studio state cleanly whenever the modal opens for a new climb
  useEffect(() => {
    if (!visible) return;
    const activeCrew = crewRef.current;
    setSelectedMemberId(activeCrew[0]?.id || '');
    setPoseMap(buildInitialPoseMap(activeCrew));
    setActivePresetId(null);
    setIsCapturing(false);
    setPhotoReady(false);
    setCapturedBlob(null);
    setShareNote(null);
    setBusyAction(null);
  }, [visible, crewKey]);

  // Modal entrance + camera aperture flash + stage shutter recoil
  const sheetOp = useSharedValue(reduced ? 1 : 0);
  const sheetScale = useSharedValue(reduced ? 1 : MODAL_MOTION.popInFromScale);
  const flashOp = useSharedValue(0);
  const stageRecoil = useSharedValue(1);

  useEffect(() => {
    if (!visible) return;
    if (reduced) {
      sheetOp.value = 0;
      sheetScale.value = 1;
      sheetOp.value = withTiming(1, {
        duration: reducedMs(MODAL_MOTION.enterMs),
        easing: EASE.ui,
        ...STAYS,
      });
    } else {
      sheetOp.value = 0;
      sheetScale.value = MODAL_MOTION.popInFromScale;
      sheetOp.value = withTiming(1, { duration: MODAL_MOTION.enterMs, easing: EASE.ui });
      sheetScale.value = withSpring(1, SPRING.snappy);
    }
    return () => {
      cancelAnimation(sheetOp);
      cancelAnimation(sheetScale);
    };
  }, [visible, reduced, sheetOp, sheetScale]);

  useEffect(() => {
    return () => {
      cancelAnimation(flashOp);
      cancelAnimation(stageRecoil);
    };
  }, [flashOp, stageRecoil]);

  const sheetAnimStyle = useAnimatedStyle(() => ({
    opacity: sheetOp.value,
    transform: [{ scale: sheetScale.value }],
  }));

  const flashAnimStyle = useAnimatedStyle(() => ({
    opacity: flashOp.value,
  }));

  const stageRecoilStyle = useAnimatedStyle(() => ({
    transform: [{ scale: stageRecoil.value }],
  }));

  const activeBackdrop = BACKDROPS_BY_ID[backdropId] ?? GROUP_PHOTO_BACKDROPS[0];
  const effectiveSelectedId =
    crew.some(m => m.id === selectedMemberId) ? selectedMemberId : (crew[0]?.id ?? '');
  const selectedMember = crew.find(m => m.id === effectiveSelectedId) ?? crew[0];
  const selectedPoseState: MemberPoseState = poseMap[effectiveSelectedId] ?? {
    poseId: GROUP_PHOTO_POSES[0].id,
    emotePlayId: 1,
    flipped: false,
  };

  // Responsive layout math for 375x667 mobile AND desktop web
  const isWideDesktop = winW >= 820;
  const isCompactPhone = winW < 420 || winH < 720;
  const stageWidth = useMemo(() => {
    if (isWideDesktop) {
      const byHeight = Math.floor(Math.max(420, winH - 140) * 0.8);
      return Math.max(280, Math.min(368, byHeight, Math.floor(winW * 0.42)));
    }
    const maxByWidth = Math.max(204, Math.min(340, winW - 36));
    if (photoReady) {
      const readyH = Math.max(250, Math.min(420, winH - 190));
      return Math.min(maxByWidth, Math.floor(readyH * 0.8));
    }
    // Pin full 4:5 stage above scrollable controls tray so tapping backdrops/poses NEVER scrolls the stage off-screen
    const pinnedTargetH = Math.max(230, Math.min(336, Math.floor(winH * 0.42)));
    return Math.min(maxByWidth, Math.max(196, Math.floor(pinnedTargetH * 0.8)));
  }, [isWideDesktop, winW, winH, photoReady]);
  const stageHeight = Math.round(stageWidth * 1.25);

  const handleSelectMember = useCallback((memberId: string) => {
    sfx('click');
    setSelectedMemberId(memberId);
  }, []);

  const handleSelectPose = useCallback(
    (poseId: string) => {
      if (!effectiveSelectedId) return;
      sfx('click');
      setActivePresetId(null);
      setPoseMap(prev => {
        const cur = prev[effectiveSelectedId] ?? {
          poseId: GROUP_PHOTO_POSES[0].id,
          emotePlayId: 1,
          flipped: false,
        };
        return {
          ...prev,
          [effectiveSelectedId]: {
            ...cur,
            poseId,
            emotePlayId: cur.emotePlayId + 1,
          },
        };
      });
    },
    [effectiveSelectedId],
  );

  const handleToggleFlip = useCallback(() => {
    if (!effectiveSelectedId) return;
    sfx('click');
    setPoseMap(prev => {
      const cur = prev[effectiveSelectedId] ?? {
        poseId: GROUP_PHOTO_POSES[0].id,
        emotePlayId: 1,
        flipped: false,
      };
      return {
        ...prev,
        [effectiveSelectedId]: {
          ...cur,
          flipped: !cur.flipped,
          emotePlayId: cur.emotePlayId + 1,
        },
      };
    });
  }, [effectiveSelectedId]);

  const handleRandomize = useCallback(() => {
    sfx('confirm');
    setActivePresetId(null);
    setPoseMap(prev => {
      const next: Record<string, MemberPoseState> = {};
      crew.forEach((member, idx) => {
        const cur = prev[member.id];
        const randIdx = Math.floor(Math.random() * GROUP_PHOTO_POSES.length);
        const picked = GROUP_PHOTO_POSES[randIdx] ?? GROUP_PHOTO_POSES[idx % GROUP_PHOTO_POSES.length];
        next[member.id] = {
          poseId: picked.id,
          emotePlayId: (cur?.emotePlayId ?? 1) + 1,
          flipped: Math.random() < 0.4,
        };
      });
      return next;
    });
  }, [crew]);

  const handleApplyPreset = useCallback(
    (preset: GroupPhotoSquadPresetDef) => {
      sfx('confirm');
      setActivePresetId(preset.id);
      setPoseMap(prev => {
        const next: Record<string, MemberPoseState> = {};
        crew.forEach((member, idx) => {
          const cur = prev[member.id];
          const targetPoseId = preset.memberPoses[idx % preset.memberPoses.length] ?? GROUP_PHOTO_POSES[0].id;
          next[member.id] = {
            poseId: targetPoseId,
            emotePlayId: (cur?.emotePlayId ?? 1) + 1,
            flipped: shouldFlipInitial(crew.length, idx),
          };
        });
        return next;
      });
    },
    [crew],
  );

  const handleSelectBackdrop = useCallback((id: string) => {
    sfx('click');
    setBackdropId(id);
  }, []);

  const handleSnapPhoto = useCallback(async () => {
    if (isCapturing) return;
    setIsCapturing(true);
    setShareNote(null);
    playCameraShutterSfx();

    if (!reduced) {
      cancelAnimation(flashOp);
      flashOp.value = withSequence(
        withTiming(0.55, { duration: Math.round(MS.feedback * 0.25), easing: EASE.enter }),
        withTiming(0, { duration: MS.feedback, easing: EASE.exitSoft }),
      );
      cancelAnimation(stageRecoil);
      stageRecoil.value = withSequence(
        withTiming(SCALE.press, { duration: Math.round(MS.feedback * 0.4), easing: EASE.ui }),
        withSpring(1, SPRING.snappy),
      );
    }

    try {
      // Wait for selection ring removal to commit before rasterizing the 1080x1350 PNG
      await scheduleTwoFramePaint(rafIdsRef);
      const stageEl = stageRef.current as unknown as HTMLElement | null;
      const blob = stageEl
        ? await captureElementPngBlob(stageEl, EXPORT_PNG_WIDTH, EXPORT_PNG_HEIGHT)
        : null;
      if (!mountedRef.current) return;
      setCapturedBlob(blob);
      setPhotoReady(true);
      if (!blob) {
        setShareNote('Photo framed! Tap Share to send your crew recap or screenshot this card.');
      }
    } catch {
      if (!mountedRef.current) return;
      setCapturedBlob(null);
      setPhotoReady(true);
      setShareNote('Photo framed! Tap Share to copy your Summit crew card.');
    } finally {
      if (mountedRef.current) {
        setIsCapturing(false);
      }
    }
  }, [isCapturing, reduced, flashOp, stageRecoil]);

  const handleSharePhoto = useCallback(async () => {
    if (busyAction) return;
    sfx('click');
    setBusyAction('share');
    try {
      const meta = buildPhotoShareMeta(recap);
      const blobToShare =
        capturedBlob ??
        (typeof Blob !== 'undefined' ? new Blob([], { type: 'image/png' }) : ({} as Blob));
      const outcome = await shareImageBlob(blobToShare, meta);
      if (mountedRef.current) {
        setShareNote(outcome.message);
      }
    } catch {
      if (mountedRef.current) {
        setShareNote('Could not share photo right now.');
      }
    } finally {
      if (mountedRef.current) {
        setBusyAction(null);
      }
    }
  }, [busyAction, capturedBlob, recap]);

  const handleDownloadPng = useCallback(async () => {
    if (busyAction) return;
    sfx('click');
    setBusyAction('download');
    try {
      const meta = buildPhotoShareMeta(recap);
      if (
        Platform.OS === 'web' &&
        capturedBlob &&
        typeof document !== 'undefined' &&
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function'
      ) {
        const url = URL.createObjectURL(capturedBlob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = meta.fileName;
        anchor.rel = 'noopener';
        anchor.style.display = 'none';
        document.body?.appendChild(anchor);
        anchor.click();
        anchor.remove();
        const revokeTimer = setTimeout(() => {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // ignore revoke errors
          }
        }, 10_000);
        if (typeof revokeTimer === 'object' && revokeTimer !== null && 'unref' in revokeTimer) {
          (revokeTimer as { unref?: () => void }).unref?.();
        }
        if (mountedRef.current) {
          setShareNote(`Saved ${meta.fileName}!`);
        }
        return;
      }

      const blobToShare =
        capturedBlob ??
        (typeof Blob !== 'undefined' ? new Blob([], { type: 'image/png' }) : ({} as Blob));
      const outcome = await shareImageBlob(blobToShare, meta);
      if (mountedRef.current) {
        setShareNote(outcome.message);
      }
    } catch {
      if (mountedRef.current) {
        setShareNote('Could not save PNG right now.');
      }
    } finally {
      if (mountedRef.current) {
        setBusyAction(null);
      }
    }
  }, [busyAction, capturedBlob, recap]);

  const handleRetake = useCallback(() => {
    sfx('back');
    setPhotoReady(false);
    setCapturedBlob(null);
    setShareNote(null);
  }, []);

  if (!visible) return null;

  const isLightBackdrop = activeBackdrop.frameStyle === 'polaroid';
  const showSelectionRing = !isCapturing && !photoReady;
  const rigAnimate = appActive && !reduced;

  const getMemberPose = (member: SummitCrewMemberRecap, idx: number): {
    pose: GroupPhotoPoseDef;
    emotePlayId: number;
    flipped: boolean;
  } => {
    const state = poseMap[member.id];
    const poseId = state?.poseId ?? resolveInitialPoseId(member, idx);
    const pose = POSES_BY_ID[poseId] ?? GROUP_PHOTO_POSES[0];
    return {
      pose,
      emotePlayId: state?.emotePlayId ?? 1,
      flipped: state?.flipped ?? false,
    };
  };

  // Render balanced equal-stature 1P–8P crew studio formations
  const renderCrewFormation = () => {
    if (crew.length === 0) return null;

    if (crew.length === 1) {
      const m = crew[0];
      const { pose, emotePlayId, flipped } = getMemberPose(m, 0);
      const soloSize = Math.round(Math.min(164, Math.max(118, stageWidth * 0.44)));
      return (
        <View style={st.formationSolo}>
          <View style={st.soloCrestFlank}>
            <Icon
              name={recap.won ? 'lorc/trophy' : 'lorc/mountaintop'}
              size={22}
              color={activeBackdrop.accentColor}
              noShadow
            />
          </View>
          <CrewStageSlot
            member={m}
            pose={pose}
            emotePlayId={emotePlayId}
            flipped={flipped}
            avatarSize={soloSize}
            compact={false}
            isSelected={effectiveSelectedId === m.id}
            showSelectionRing={showSelectionRing && effectiveSelectedId === m.id}
            won={recap.won}
            backdrop={activeBackdrop}
            animate={rigAnimate}
            onSelect={handleSelectMember}
          />
          <View style={st.soloCrestFlank}>
            <Icon
              name="delapouite/falling-star"
              size={22}
              color={activeBackdrop.accentColor}
              noShadow
            />
          </View>
        </View>
      );
    }

    if (crew.length === 2) {
      const duoSize = Math.round(Math.min(118, Math.max(88, stageWidth * 0.32)));
      return (
        <View style={st.formationDuo}>
          {crew.map((member, idx) => {
            const { pose, emotePlayId, flipped } = getMemberPose(member, idx);
            return (
              <View key={member.id} style={st.duoSlotWrap}>
                <CrewStageSlot
                  member={member}
                  pose={pose}
                  emotePlayId={emotePlayId}
                  flipped={flipped}
                  avatarSize={duoSize}
                  compact={false}
                  isSelected={effectiveSelectedId === member.id}
                  showSelectionRing={showSelectionRing && effectiveSelectedId === member.id}
                  won={recap.won}
                  backdrop={activeBackdrop}
                  animate={rigAnimate}
                  onSelect={handleSelectMember}
                />
              </View>
            );
          })}
        </View>
      );
    }

    if (crew.length === 3) {
      // Balanced equal-height trio side-by-side — every hero shines equally!
      const trioSize = Math.round(Math.min(94, Math.max(62, stageWidth * 0.27)));
      return (
        <View style={st.formationTrio}>
          {crew.map((member, origIdx) => {
            const { pose, emotePlayId, flipped } = getMemberPose(member, origIdx);
            return (
              <View key={member.id} style={st.trioSlotWrap}>
                <CrewStageSlot
                  member={member}
                  pose={pose}
                  emotePlayId={emotePlayId}
                  flipped={flipped}
                  avatarSize={trioSize}
                  compact={stageWidth < 330}
                  isSelected={effectiveSelectedId === member.id}
                  showSelectionRing={showSelectionRing && effectiveSelectedId === member.id}
                  won={recap.won}
                  backdrop={activeBackdrop}
                  animate={rigAnimate}
                  onSelect={handleSelectMember}
                />
              </View>
            );
          })}
        </View>
      );
    }

    if (crew.length === 4) {
      // 4P Co-Op: balanced 2×2 equal-stature studio lineup
      const topRow = [
        { member: crew[0], origIdx: 0 },
        { member: crew[1], origIdx: 1 },
      ];
      const bottomRow = [
        { member: crew[2], origIdx: 2 },
        { member: crew[3], origIdx: 3 },
      ];
      const quadSize = Math.round(Math.min(86, Math.max(64, stageWidth * 0.235)));

      return (
        <View style={st.formationQuad}>
          <View style={st.quadBackRow}>
            {topRow.map(({ member, origIdx }) => {
              const { pose, emotePlayId, flipped } = getMemberPose(member, origIdx);
              return (
                <CrewStageSlot
                  key={member.id}
                  member={member}
                  pose={pose}
                  emotePlayId={emotePlayId}
                  flipped={flipped}
                  avatarSize={quadSize}
                  compact
                  isSelected={effectiveSelectedId === member.id}
                  showSelectionRing={showSelectionRing && effectiveSelectedId === member.id}
                  won={recap.won}
                  backdrop={activeBackdrop}
                  animate={rigAnimate}
                  onSelect={handleSelectMember}
                />
              );
            })}
          </View>
          <View style={st.quadFrontRow}>
            {bottomRow.map(({ member, origIdx }) => {
              const { pose, emotePlayId, flipped } = getMemberPose(member, origIdx);
              return (
                <CrewStageSlot
                  key={member.id}
                  member={member}
                  pose={pose}
                  emotePlayId={emotePlayId}
                  flipped={flipped}
                  avatarSize={quadSize}
                  compact
                  isSelected={effectiveSelectedId === member.id}
                  showSelectionRing={showSelectionRing && effectiveSelectedId === member.id}
                  won={recap.won}
                  backdrop={activeBackdrop}
                  animate={rigAnimate}
                  onSelect={handleSelectMember}
                />
              );
            })}
          </View>
        </View>
      );
    }

    // 5P–8P Co-Op: balanced 2-row equal-stature studio formation (3+2, 3+3, 4+3, 4+4)
    const backCount = Math.ceil(crew.length / 2);
    const backRow = crew.slice(0, backCount).map((member, i) => ({ member, origIdx: i }));
    const frontRow = crew.slice(backCount).map((member, i) => ({ member, origIdx: backCount + i }));
    const largeSize =
      crew.length <= 6
        ? Math.round(Math.min(68, Math.max(40, stageWidth * 0.2)))
        : Math.round(Math.min(54, Math.max(34, stageWidth * 0.155)));

    return (
      <View style={st.formationLarge}>
        <View style={st.largeBackRow}>
          {backRow.map(({ member, origIdx }) => {
            const { pose, emotePlayId, flipped } = getMemberPose(member, origIdx);
            return (
              <CrewStageSlot
                key={member.id}
                member={member}
                pose={pose}
                emotePlayId={emotePlayId}
                flipped={flipped}
                avatarSize={largeSize}
                compact
                ultraCompact
                isSelected={effectiveSelectedId === member.id}
                showSelectionRing={showSelectionRing && effectiveSelectedId === member.id}
                won={recap.won}
                backdrop={activeBackdrop}
                animate={rigAnimate}
                onSelect={handleSelectMember}
              />
            );
          })}
        </View>
        <View style={st.largeFrontRow}>
          {frontRow.map(({ member, origIdx }) => {
            const { pose, emotePlayId, flipped } = getMemberPose(member, origIdx);
            return (
              <CrewStageSlot
                key={member.id}
                member={member}
                pose={pose}
                emotePlayId={emotePlayId}
                flipped={flipped}
                avatarSize={largeSize}
                compact
                ultraCompact
                isSelected={effectiveSelectedId === member.id}
                showSelectionRing={showSelectionRing && effectiveSelectedId === member.id}
                won={recap.won}
                backdrop={activeBackdrop}
                animate={rigAnimate}
                onSelect={handleSelectMember}
              />
            );
          })}
        </View>
      </View>
    );
  };

  const ascentBadgeLabel =
    recap.ascent > 0
      ? `ASCENT ${recap.ascent} · FL ${recap.floorsCleared}/${recap.totalFloors}`
      : `SUMMIT · FL ${recap.floorsCleared}/${recap.totalFloors}`;

  const cleanSeed = (recap.seed || 'SUMMIT').replace(/^#/, '');
  const squadSummaryLabel = `${
    recap.isCoop ? `${crew.length}P SQUAD` : 'SOLO CLIMB'
  } · ${formatBigNumber(recap.totalCrewDamage)} DMG · ${recap.totalDurationLabel}`;

  const stageSection = (
    <View style={st.stageColumn}>
      <Animated.View style={[st.stageOuterFrame, stageRecoilStyle]}>
        {/* Live 4:5 Commemorative Studio Stage — captured verbatim at 1080x1350 */}
        <View
          ref={stageRef}
          collapsable={false}
          testID="summit-photo-stage"
          style={[
            st.stageCanvas,
            {
              width: stageWidth,
              height: stageHeight,
              backgroundColor: activeBackdrop.bgColors[0],
            },
          ]}
        >
          <BackdropArtwork backdrop={activeBackdrop} seed={recap.seed} />

          {/* Stage Inner Content */}
          <View
            style={[
              st.stageContent,
              isLightBackdrop && st.stageContentPolaroid,
            ]}
          >
            {/* Top Commemorative Framing Header */}
            <View style={st.stageHeader}>
              <View style={st.stageBadgeRow}>
                <View
                  style={[
                    st.ascentBadge,
                    { backgroundColor: activeBackdrop.badgeBg },
                  ]}
                >
                  <Icon
                    name={activeBackdrop.icon}
                    size={11}
                    color={activeBackdrop.badgeText}
                    noShadow
                  />
                  <Text
                    style={[st.ascentBadgeText, { color: activeBackdrop.badgeText }]}
                    numberOfLines={1}
                  >
                    {ascentBadgeLabel}
                  </Text>
                </View>
                <View
                  style={[
                    st.outcomePill,
                    {
                      borderColor: activeBackdrop.accentColor,
                      backgroundColor: isLightBackdrop
                        ? 'rgba(217, 119, 6, 0.14)'
                        : 'rgba(15, 23, 42, 0.56)',
                    },
                  ]}
                >
                  <Text
                    style={[
                      st.outcomePillText,
                      { color: isLightBackdrop ? '#92400E' : activeBackdrop.accentColor },
                    ]}
                    numberOfLines={1}
                  >
                    {recap.won ? 'SUMMIT CLEARED' : 'SUMMIT RUN'}
                  </Text>
                </View>
              </View>

              <Text
                style={[
                  st.stageHeadline,
                  isCompactPhone && st.stageHeadlineCompact,
                  { color: activeBackdrop.textColor },
                  !isLightBackdrop && st.stageHeadlineShadow,
                ]}
                numberOfLines={2}
              >
                {recap.headline}
              </Text>
            </View>

            {/* Crew Stage Centerpiece */}
            <View style={st.crewStageArea}>{renderCrewFormation()}</View>

            {/* Bottom Commemorative Footer + Watermark */}
            <View
              style={[
                st.stageFooter,
                isLightBackdrop ? st.stageFooterPolaroid : st.stageFooterDark,
              ]}
            >
              <Text
                style={[st.squadSummaryText, { color: activeBackdrop.textColor }]}
                numberOfLines={1}
              >
                {squadSummaryLabel}
              </Text>
              <Text
                style={[st.seedStampText, { color: activeBackdrop.subtextColor }]}
                numberOfLines={1}
              >
                SEED #{cleanSeed} · {dateStamp}
              </Text>
              <Text
                style={[
                  st.watermarkText,
                  { color: isLightBackdrop ? '#92400E' : activeBackdrop.accentColor },
                ]}
                numberOfLines={1}
              >
                TRIOEVO • STARFALL SUMMIT
              </Text>
            </View>
          </View>
        </View>

        {/* White Camera Aperture Flash Overlay (strictly outside stageRef so PNG never washes out!) */}
        <Animated.View
          pointerEvents="none"
          style={[st.flashOverlay, flashAnimStyle]}
          testID="summit-photo-flash"
        />
      </Animated.View>
    </View>
  );

  const controlsSection = (
    <View style={[st.controlsPanel, isWideDesktop && st.controlsPanelWide]}>
      {!photoReady ? (
        <>
          {/* Crew Member Focus Row + Flip / Randomize */}
          <View style={st.controlSection}>
            <View style={st.controlHeaderRow}>
              <Text style={st.controlLabel} numberOfLines={1}>
                {selectedMember
                  ? `POSING: ${selectedMember.playerName.toUpperCase()}`
                  : 'SELECT FIGHTER'}
              </Text>
              <View style={st.quickToolsRow}>
                <TouchableOpacity
                  testID="summit-photo-flip"
                  onPress={handleToggleFlip}
                  activeOpacity={0.82}
                  style={[
                    st.toolMiniBtn,
                    selectedPoseState.flipped && st.toolMiniBtnActive,
                    WEB_POINTER,
                    WEB_TAP_CLEAN,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Flip selected fighter horizontally"
                >
                  <Icon
                    name="lorc/mirror-mirror"
                    size={12}
                    color={selectedPoseState.flipped ? '#1A1715' : '#FEF9E7'}
                    noShadow
                  />
                  <Text
                    style={[
                      st.toolMiniBtnText,
                      selectedPoseState.flipped && st.toolMiniBtnTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    Flip
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="summit-photo-randomize"
                  onPress={handleRandomize}
                  activeOpacity={0.82}
                  style={[st.toolMiniBtn, WEB_POINTER, WEB_TAP_CLEAN]}
                  accessibilityRole="button"
                  accessibilityLabel="Randomize all crew poses"
                >
                  <Icon name="delapouite/rolling-dices" size={12} color="#FFE033" noShadow />
                  <Text style={st.toolMiniBtnText} numberOfLines={1}>
                    Randomize
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {crew.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={st.chipStrip}
              >
                {crew.map(member => {
                  const active = member.id === effectiveSelectedId;
                  return (
                    <TouchableOpacity
                      key={member.id}
                      testID={`summit-photo-select-${member.id}`}
                      onPress={() => handleSelectMember(member.id)}
                      activeOpacity={0.82}
                      style={[
                        st.crewPill,
                        active && st.crewPillActive,
                        WEB_POINTER,
                        WEB_TAP_CLEAN,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={[st.crewPillDot, { backgroundColor: member.color }]} />
                      <Text
                        style={[st.crewPillText, active && st.crewPillTextActive]}
                        numberOfLines={1}
                      >
                        {member.playerName}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* 8 Curated Poses */}
          <View style={st.controlSection}>
            <Text style={st.controlLabel} numberOfLines={1}>
              POSE
            </Text>
            <View style={st.poseGrid}>
              {GROUP_PHOTO_POSES.map(pose => {
                const active = selectedPoseState.poseId === pose.id;
                return (
                  <TouchableOpacity
                    key={pose.id}
                    testID={`summit-photo-pose-${pose.id}`}
                    onPress={() => handleSelectPose(pose.id)}
                    activeOpacity={0.82}
                    style={[
                      st.poseChip,
                      active && st.poseChipActive,
                      WEB_POINTER,
                      WEB_TAP_CLEAN,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Icon
                      name={pose.icon}
                      size={13}
                      color={active ? '#1A1715' : '#FFE033'}
                      noShadow
                    />
                    <Text
                      style={[st.poseChipText, active && st.poseChipTextActive]}
                      numberOfLines={1}
                    >
                      {pose.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* 5 Whole-Crew Squad Presets */}
          <View style={st.controlSection}>
            <Text style={st.controlLabel} numberOfLines={1}>
              SQUAD PRESETS
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={st.chipStrip}
            >
              {GROUP_PHOTO_SQUAD_PRESETS.map(preset => {
                const active = activePresetId === preset.id;
                return (
                  <TouchableOpacity
                    key={preset.id}
                    testID={`summit-photo-preset-${preset.id}`}
                    onPress={() => handleApplyPreset(preset)}
                    activeOpacity={0.82}
                    style={[
                      st.presetPill,
                      active && st.presetPillActive,
                      WEB_POINTER,
                      WEB_TAP_CLEAN,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Icon
                      name={preset.icon}
                      size={12}
                      color={active ? '#1A1715' : '#99F6E4'}
                      noShadow
                    />
                    <Text
                      style={[st.presetPillText, active && st.presetPillTextActive]}
                      numberOfLines={1}
                    >
                      {preset.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* 4 Studio Backdrops */}
          <View style={st.controlSection}>
            <Text style={st.controlLabel} numberOfLines={1}>
              BACKDROP & FRAME
            </Text>
            <View style={st.backdropRow}>
              {GROUP_PHOTO_BACKDROPS.map(bg => {
                const active = bg.id === activeBackdrop.id;
                return (
                  <TouchableOpacity
                    key={bg.id}
                    testID={`summit-photo-backdrop-${bg.id}`}
                    onPress={() => handleSelectBackdrop(bg.id)}
                    activeOpacity={0.82}
                    style={[
                      st.backdropCard,
                      active && st.backdropCardActive,
                      WEB_POINTER,
                      WEB_TAP_CLEAN,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <View
                      style={[
                        st.backdropSwatch,
                        {
                          backgroundColor: bg.bgColors[0],
                          borderColor: bg.accentColor,
                        },
                      ]}
                    >
                      <Icon name={bg.icon} size={11} color={bg.accentColor} noShadow />
                    </View>
                    <Text
                      style={[st.backdropLabel, active && st.backdropLabelActive]}
                      numberOfLines={1}
                    >
                      {bg.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </>
      ) : isWideDesktop ? (
        /* Polaroid Confirmation Card inside controls pane on wide desktop */
        <PaperSurface
          testID="summit-photo-ready-panel"
          tone="walnut"
          stitched
          borderColor={PAPER.goldDark}
          radius={12}
          elevation="sm"
          contentStyle={st.readyCardInner}
        >
          <View style={st.readyBadgeRow}>
            <Icon name="delapouite/party-popper" size={18} color={PAPER.goldLight} noShadow />
            <Text style={st.readyTitle} numberOfLines={1}>
              Photo Ready!
            </Text>
          </View>
          <Text style={st.readySub}>
            4:5 Studio Polaroid snapped at 1080×1350 with zero HUD clutter — ready for X, Discord, or iMessage!
          </Text>
          {shareNote && (
            <View style={st.shareNoteBox} testID="summit-photo-status-note">
              <Text style={st.shareNoteText}>{shareNote}</Text>
            </View>
          )}
        </PaperSurface>
      ) : null}
    </View>
  );

  return (
    <MotionModal
      visible={visible}
      interactive={visible}
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={st.backdropScrim} testID="summit-group-photo-modal">
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close Group Photo Studio"
        />

        <Animated.View
          style={[
            st.modalSheet,
            isWideDesktop ? st.modalSheetWide : st.modalSheetCompact,
            { maxHeight: Math.max(520, winH - 24) },
            sheetAnimStyle,
          ]}
        >
          <PaperTextureLayer tone="walnut" opacity={0.76} />
          <View pointerEvents="none" style={st.sheetInnerStitch} />
          <WashiTape variant="gold" angle={-18} width={38} height={11} style={st.sheetTapeTL} />
          <WashiTape variant="cream" angle={16} width={38} height={11} style={st.sheetTapeTR} />

          {/* Compact Top Studio Header Bar */}
          <View style={st.topHeader}>
            <View style={st.topHeaderLeft}>
              <View style={st.studioDot}>
                <Icon name="delapouite/sparkles" size={14} color={PAPER.ink} noShadow />
              </View>
              <View style={st.topHeaderTitles}>
                <Text style={st.topTitle} numberOfLines={1}>
                  PHOTO STUDIO
                </Text>
                <Text style={st.topSub} numberOfLines={1}>
                  Tap a hero to pose
                </Text>
              </View>
            </View>

            <View style={st.topHeaderActions}>
              {onBackToReel && (
                <TouchableOpacity
                  testID="summit-photo-back-to-reel"
                  onPress={() => {
                    sfx('back');
                    onBackToReel();
                  }}
                  activeOpacity={0.82}
                  style={[st.reelPillBtn, WEB_POINTER, WEB_TAP_CLEAN]}
                  accessibilityRole="button"
                  accessibilityLabel="Back to Highlight Reel"
                >
                  <Icon name="delapouite/theater" size={13} color={PAPER.cream} noShadow />
                  <Text style={st.reelPillText} numberOfLines={1}>
                    {winW < 420 ? 'Reel' : 'Highlight Reel'}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                testID="summit-photo-close"
                onPress={() => {
                  sfx('back');
                  onClose();
                }}
                activeOpacity={0.82}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={[st.closeBtn, WEB_POINTER, WEB_TAP_CLEAN]}
                accessibilityRole="button"
                accessibilityLabel="Close Photo Studio"
              >
                <Icon name="lorc/cross-mark" size={14} color={PAPER.ink} noShadow />
              </TouchableOpacity>
            </View>
          </View>

          {/* Main Responsive Body: stage pinned above scrollable controls tray on portrait so stage NEVER scrolls away */}
          {isWideDesktop ? (
            <View style={st.bodyWideRow}>
              {stageSection}
              <ScrollView
                style={st.controlsScrollWide}
                contentContainerStyle={st.controlsScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {controlsSection}
              </ScrollView>
            </View>
          ) : (
            <View style={st.bodyPortraitCol}>
              <View style={st.pinnedStageWrap}>{stageSection}</View>
              {!photoReady && (
                <ScrollView
                  style={st.controlsScrollPortrait}
                  contentContainerStyle={st.controlsScrollContent}
                  showsVerticalScrollIndicator={false}
                >
                  {controlsSection}
                </ScrollView>
              )}
            </View>
          )}

          {/* Sticky Tactile Camera Shutter / Photo Ready Confirmation Bar */}
          <View style={st.footerActionBar} testID="summit-photo-action-bar">
            {!photoReady ? (
              <StitchedButton
                testID="summit-photo-snap"
                variant="gold"
                size="md"
                fullWidth
                staples
                disabled={isCapturing}
                icon="delapouite/eye-target"
                label={isCapturing ? 'Snapping 1080×1350…' : 'Snap Photo'}
                onPress={() => void handleSnapPhoto()}
                accessibilityLabel="Snap Summit Group Photo"
              />
            ) : (
              <View style={st.photoReadyFooter} testID="summit-photo-ready-bar">
                {!isWideDesktop && (
                  <View style={st.photoReadyBannerRow}>
                    <Icon name="delapouite/party-popper" size={15} color={PAPER.goldLight} noShadow />
                    <Text style={st.photoReadyBannerText} numberOfLines={1}>
                      Photo Ready!
                    </Text>
                    {shareNote && (
                      <Text
                        style={st.photoReadyInlineNote}
                        numberOfLines={1}
                        testID="summit-photo-status-note"
                      >
                        · {shareNote}
                      </Text>
                    )}
                  </View>
                )}

                {winW < 400 ? (
                  <View style={st.photoReadyCompactStack}>
                    <StitchedButton
                      testID="summit-photo-share"
                      variant="gold"
                      size="sm"
                      fullWidth
                      disabled={busyAction === 'share'}
                      icon="delapouite/post-stamp"
                      label={busyAction === 'share' ? 'Sharing…' : 'Share Photo'}
                      onPress={() => void handleSharePhoto()}
                      accessibilityLabel="Share Group Photo"
                    />
                    <View style={st.photoReadyBtnRow}>
                      <StitchedButton
                        testID="summit-photo-download"
                        variant="teal"
                        size="sm"
                        fullWidth
                        disabled={busyAction === 'download'}
                        icon="delapouite/upgrade"
                        label={busyAction === 'download' ? 'Saving…' : 'Save PNG'}
                        onPress={() => void handleDownloadPng()}
                        accessibilityLabel="Save Group Photo PNG"
                        style={{ flex: 1 }}
                      />
                      <StitchedButton
                        testID="summit-photo-retake"
                        variant="cream"
                        size="sm"
                        fullWidth
                        icon="lorc/cycle"
                        label="Retake"
                        onPress={handleRetake}
                        accessibilityLabel="Retake Group Photo"
                        style={{ flex: 1 }}
                      />
                    </View>
                  </View>
                ) : (
                  <View style={st.photoReadyBtnRow}>
                    <StitchedButton
                      testID="summit-photo-share"
                      variant="gold"
                      size="sm"
                      fullWidth
                      disabled={busyAction === 'share'}
                      icon="delapouite/post-stamp"
                      label={busyAction === 'share' ? 'Sharing…' : 'Share Photo'}
                      onPress={() => void handleSharePhoto()}
                      accessibilityLabel="Share Group Photo"
                      style={{ flex: 1.3 }}
                    />

                    <StitchedButton
                      testID="summit-photo-download"
                      variant="teal"
                      size="sm"
                      fullWidth
                      disabled={busyAction === 'download'}
                      icon="delapouite/upgrade"
                      label={busyAction === 'download' ? 'Saving…' : 'Save PNG'}
                      onPress={() => void handleDownloadPng()}
                      accessibilityLabel="Save Group Photo PNG"
                      style={{ flex: 1 }}
                    />

                    <StitchedButton
                      testID="summit-photo-retake"
                      variant="cream"
                      size="sm"
                      icon="lorc/cycle"
                      label="Retake"
                      onPress={handleRetake}
                      accessibilityLabel="Retake Group Photo"
                    />
                  </View>
                )}
              </View>
            )}
          </View>
        </Animated.View>
      </View>
    </MotionModal>
  );
}

export default SummitGroupPhotoModal;

const st = StyleSheet.create({
  backdropScrim: {
    flex: 1,
    backgroundColor: 'rgba(26, 20, 15, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 10,
  },
  modalSheet: {
    position: 'relative',
    width: '100%',
    backgroundColor: PAPER.walnut,
    borderRadius: RADIUS.sheet,
    borderWidth: 2.5,
    borderBottomWidth: 4,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.corrugated,
    overflow: 'hidden',
    ...PAPER_SHADOW.lg,
  },
  sheetInnerStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: RADIUS.sheet - 4,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.16)',
    zIndex: 1,
  },
  sheetTapeTL: {
    position: 'absolute',
    top: 2,
    left: 10,
    zIndex: 12,
  },
  sheetTapeTR: {
    position: 'absolute',
    top: 2,
    right: 10,
    zIndex: 12,
  },
  modalSheetCompact: {
    maxWidth: 460,
  },
  modalSheetWide: {
    maxWidth: 860,
  },

  // Top Header
  topHeader: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#362A20',
    borderBottomWidth: 1.5,
    borderStyle: 'dashed',
    borderBottomColor: 'rgba(255, 250, 238, 0.2)',
  },
  topHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  studioDot: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: PAPER.gold,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topHeaderTitles: {
    flex: 1,
    minWidth: 0,
  },
  topTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.cream,
    letterSpacing: 0.8,
  },
  topSub: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: PAPER.kraftLight,
  },
  topHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reelPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.walnutSurface,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.walnutBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  reelPillText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.cream,
    flexShrink: 1,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Body
  bodyPortraitCol: {
    flexShrink: 1,
    alignItems: 'center',
    width: '100%',
    minHeight: 0,
  },
  pinnedStageWrap: {
    paddingTop: 8,
    paddingBottom: 6,
    paddingHorizontal: 10,
    alignItems: 'center',
    width: '100%',
    flexShrink: 0,
  },
  controlsScrollPortrait: {
    width: '100%',
    flexShrink: 1,
  },
  bodyWideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 18,
    padding: 16,
    flexShrink: 1,
    minHeight: 0,
  },
  controlsScrollWide: {
    flex: 1,
    maxWidth: 420,
    minWidth: 280,
  },
  controlsScrollContent: {
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 10,
    gap: 8,
  },

  // Studio Stage
  stageColumn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageOuterFrame: {
    borderRadius: 16,
    borderWidth: 3,
    borderColor: PAPER.kraftLight,
    overflow: 'hidden',
    ...PAPER_SHADOW.lg,
  },
  stageCanvas: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 14,
  },
  stageContent: {
    flex: 1,
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 9,
    justifyContent: 'space-between',
  },
  stageContentPolaroid: {
    paddingHorizontal: 15,
    paddingTop: 15,
    paddingBottom: 9,
  },
  flashOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFFDF5',
    borderRadius: 14,
  },

  // Stage Header
  stageHeader: {
    alignItems: 'center',
    gap: 5,
  },
  stageBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  ascentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  ascentBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    flexShrink: 1,
  },
  outcomePill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  outcomePillText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
    flexShrink: 1,
  },
  stageHeadline: {
    fontFamily: DISPLAY_FONT,
    fontSize: 18,
    lineHeight: 21,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  stageHeadlineCompact: {
    fontSize: 15.5,
    lineHeight: 18.5,
  },
  stageHeadlineShadow: {
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },

  // Crew Stage Formations
  crewStageArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    paddingVertical: 4,
  },
  formationSolo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    width: '100%',
  },
  soloCrestFlank: {
    opacity: 0.82,
    paddingBottom: 24,
  },
  formationDuo: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 10,
    width: '100%',
  },
  duoSlotWrap: {
    flex: 1,
    alignItems: 'center',
  },
  formationTrio: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    width: '100%',
    gap: 4,
  },
  trioSlotWrap: {
    flex: 1,
    alignItems: 'center',
  },
  formationQuad: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  quadBackRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-evenly',
    width: '100%',
    zIndex: 2,
  },
  quadFrontRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-evenly',
    width: '100%',
    zIndex: 5,
  },
  formationLarge: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  largeBackRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    width: '100%',
    gap: 2,
    zIndex: 2,
  },
  largeFrontRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    width: '100%',
    gap: 2,
    zIndex: 5,
  },

  // Individual Fighter Slot on Stage
  stageSlot: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    position: 'relative',
  },
  stageSlotCompact: {
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  stageSlotUltraCompact: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 1,
    paddingVertical: 1,
    borderRadius: 8,
  },
  stageSlotSelected: {
    borderColor: '#FFE033',
    borderStyle: 'dashed',
    backgroundColor: 'rgba(255, 224, 51, 0.1)',
  },
  editingPill: {
    position: 'absolute',
    top: -9,
    right: 2,
    zIndex: 12,
    backgroundColor: '#FFE033',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  editingPillText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#1A1715',
    letterSpacing: 0.6,
  },
  avatarWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  flippedRig: {
    transform: [{ scaleX: -1 }],
  },

  // Per-Fighter Nameplate + Badass Title + Signature Stat
  memberPlate: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 2.5,
    marginTop: 2,
    maxWidth: 112,
    gap: 1,
  },
  memberPlateCompact: {
    paddingHorizontal: 3,
    paddingVertical: 2,
    maxWidth: 78,
    borderRadius: 7,
  },
  memberPlateUltraCompact: {
    width: '100%',
    paddingHorizontal: 2,
    paddingVertical: 1.5,
    maxWidth: 72,
    borderRadius: 6,
  },
  memberNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    maxWidth: '100%',
  },
  memberColorDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    flexShrink: 0,
  },
  memberNameText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  memberNameTextCompact: {
    fontSize: 8.5,
  },
  memberNameTextUltraCompact: {
    fontSize: 7.5,
  },
  memberTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    maxWidth: '100%',
  },
  memberTitleText: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  memberTitleTextCompact: {
    fontSize: 6.5,
    letterSpacing: 0.15,
  },
  memberTitleTextUltraCompact: {
    fontSize: 6,
    letterSpacing: 0.1,
  },
  memberStatPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginTop: 1,
  },
  memberStatText: {
    fontFamily: MONO_FONT,
    fontSize: 8,
    fontWeight: '800',
    color: '#E2E8F0',
    fontVariant: ['tabular-nums'],
  },
  memberStatTextCompact: {
    fontSize: 7,
  },

  // Stage Footer
  stageFooter: {
    width: '100%',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 1,
    alignItems: 'center',
  },
  stageFooterDark: {
    backgroundColor: 'rgba(9, 9, 11, 0.66)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  stageFooterPolaroid: {
    backgroundColor: 'transparent',
    paddingTop: 6,
    paddingBottom: 2,
  },
  squadSummaryText: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.3,
    fontVariant: ['tabular-nums'],
  },
  seedStampText: {
    fontFamily: MONO_FONT,
    fontSize: 7.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  watermarkText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 7.5,
    fontWeight: '900',
    letterSpacing: 0.9,
  },

  // Controls Panel
  controlsPanel: {
    width: '100%',
    gap: 10,
  },
  controlsPanelWide: {
    flex: 1,
    minWidth: 300,
    maxWidth: 420,
    gap: 12,
  },
  controlSection: {
    gap: 6,
  },
  controlHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  controlLabel: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#D6D3D1',
    letterSpacing: 0.9,
    flexShrink: 1,
  },
  quickToolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.walnutSurface,
    borderWidth: 1,
    borderColor: COLORS.walnutBorder,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  toolMiniBtnActive: {
    backgroundColor: COLORS.actionYellow,
    borderColor: COLORS.actionYellow,
  },
  toolMiniBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#FEF9E7',
    flexShrink: 1,
  },
  toolMiniBtnTextActive: {
    color: '#1A1715',
  },

  // Crew Pills
  chipStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 1,
  },
  crewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.walnutSurface,
    borderWidth: 1.5,
    borderColor: COLORS.walnutBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  crewPillActive: {
    backgroundColor: COLORS.actionYellow,
    borderColor: '#FEF08A',
  },
  crewPillDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  crewPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FEF9E7',
    flexShrink: 1,
  },
  crewPillTextActive: {
    color: '#1A1715',
  },

  // Pose Grid (8 poses)
  poseGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  poseChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.walnutSurface,
    borderWidth: 1.5,
    borderColor: COLORS.walnutBorder,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
    minWidth: '23%',
    flexGrow: 1,
  },
  poseChipActive: {
    backgroundColor: COLORS.actionYellow,
    borderColor: '#FEF08A',
  },
  poseChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F5F5F4',
    flexShrink: 1,
  },
  poseChipTextActive: {
    color: '#1A1715',
  },

  // Squad Presets
  presetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#243433',
    borderWidth: 1.5,
    borderColor: '#16AA98',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  presetPillActive: {
    backgroundColor: '#16AA98',
    borderColor: '#99F6E4',
  },
  presetPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#CCFBF1',
    flexShrink: 1,
  },
  presetPillTextActive: {
    color: '#0B1F1D',
  },

  // Backdrops
  backdropRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  backdropCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.walnutSurface,
    borderWidth: 1.5,
    borderColor: COLORS.walnutBorder,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    minWidth: '47%',
    flexGrow: 1,
  },
  backdropCardActive: {
    borderColor: COLORS.actionYellow,
    backgroundColor: '#4A4139',
  },
  backdropSwatch: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  backdropLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#E7E5E4',
    flexShrink: 1,
  },
  backdropLabelActive: {
    color: COLORS.actionYellow,
  },

  // Photo Ready Panel (desktop companion box)
  readyCardInner: {
    padding: 14,
    gap: 8,
  },
  readyBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  readyTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 16,
    fontWeight: '900',
    color: PAPER.goldLight,
    flexShrink: 1,
  },
  readySub: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
    color: PAPER.creamDeep,
  },
  shareNoteBox: {
    backgroundColor: 'rgba(36, 105, 96, 0.3)',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.sageHeader,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  shareNoteText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.sageHeader,
  },

  // Sticky Footer Camera Action Bar
  footerActionBar: {
    position: 'relative',
    zIndex: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#362A20',
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderTopColor: 'rgba(255, 250, 238, 0.2)',
  },
  photoReadyFooter: {
    gap: 7,
  },
  photoReadyCompactStack: {
    gap: 7,
  },
  photoReadyBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  photoReadyBannerText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.goldLight,
    flexShrink: 1,
  },
  photoReadyInlineNote: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.sageHeader,
    flexShrink: 1,
  },
  photoReadyBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
