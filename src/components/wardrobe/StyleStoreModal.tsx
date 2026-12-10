/**
 * Free Character Style Store (`StyleStoreModal`) — NShapes Tactile Storybook Locker.
 *
 * Inspired by Fortnite Locker / Brawl Stars / Cult of the Lamb:
 *  - 100% FREE: every character, hat, sunglasses, neckwear, outfit, cape, prop,
 *    colorway, swappable eye style, emote, and gameplay expression is unlocked out of the box!
 *  - Live animated hero stage with tap-to-react, 23-emotion Live Emotion Bar,
 *    8 cross-character Emote triggers, Surprise Me randomizer, and Reset.
 *  - Per-character persisted loadouts via WardrobeContext + MMKV.
 *  - Responsive split-stage desktop layout AND compact mobile portrait layout
 *    with 2+ visible cosmetic card rows on 375×667 and zero text overflow at 320×568.
 *  - Strict guardrails: registered IconName keys only, zero PostHog calls,
 *    zero raw OS emojis, zero active frame loops when closed.
 */
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Circle, Defs, Ellipse, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import {
  CraftIcon,
  PaperStandee,
  PaperTextureLayer,
  type CraftIconName,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import type { BiomeId } from '@/adventure/types';
import { useWardrobe } from '@/context/WardrobeContext';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { loadAdventureSave } from '@/adventure/save';
import { sfx } from '@/audio';
import { triggerHaptic } from '@/utils/haptics';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { WEB_POINTER } from '@/utils/webStyle';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  BTN_PRESS,
  EASE,
  MS,
  OVERLAP,
  PHASE,
  SCALE,
  SPRING,
  SQUASH_TIER,
  STAYS,
  reducedMs,
  volumeScale,
} from '@/utils/motion';
import {
  EMOTION_LIST,
  EMOTION_META,
  SkeletalRigRenderer,
  resolveRigCharacterId,
  type CosmeticItemDef,
  type CosmeticSlot,
  type EmoteDef,
  type RigCharacterId,
  type RigEmotionCategory,
  type RigEmotionId,
  type RigReactionEvent,
  type RigReactionType,
} from '@/rig';
import { EYE_STYLES, EYE_STYLES_BY_ID, resolveEyeStyle } from '@/rig/emotions';
import {
  COSMETIC_SLOTS,
  type CharacterAppearanceDef,
  type EyeStyleDef,
  type EyeStyleSelection,
  type WardrobeLoadout,
} from '@/rig/types';
import { CHARACTERS, CHARACTERS_BY_ID } from '@/rig/characters';
import {
  COSMETICS_BY_ID,
  COSMETICS_BY_SLOT,
  getCosmeticSwatchOptions,
  resolveCosmeticColors,
} from '@/rig/cosmetics';
import {
  ALL_WARDROBE_ASSET_KEYS,
  cosmeticAssetKey,
  emoteAssetKey,
  eyeAssetKey,
  formatWardrobeUnlockHint,
  formatWardrobeUnlockShortHint,
  getWardrobeUnlockSource,
} from '@/rig/cosmeticUnlocks';
import { EMOTES, getEmoteById } from '@/rig/emotes';
import {
  areLoadoutsEqual,
  cleanEyeStyle,
  countEquippedCosmetics,
  hasCustomWardrobeStyle,
  resolveLoadoutForRenderer,
} from '@/rig/wardrobeStore';
import { CosmeticThumb } from './CosmeticThumb';
import {
  ALL_THREE_D_CLIPS,
  isThreeDEmoteClipId,
  Style3DAxolotlPreview,
  THREE_D_CLIPS,
  THREE_D_EMOTE_CLIPS,
  THREE_D_TRACKS,
  type AxolotlClipId,
  type ThreeDTrackId,
} from './Style3DAxolotlPreview';

export type StoreTabId = CosmeticSlot | 'eyes' | 'emotes' | 'emotions';

interface StoreTabMeta {
  id: StoreTabId;
  label: string;
  icon: IconName;
  craftIcon?: CraftIconName;
}

const OUTFIT_TABS: readonly StoreTabMeta[] = [
  { id: 'hat', label: 'Hats', icon: 'delapouite/jester-hat', craftIcon: 'hat' },
  { id: 'eyewear', label: 'Shades', icon: 'lorc/spectacles', craftIcon: 'shades' },
  { id: 'neck', label: 'Neck', icon: 'lorc/gem-pendant', craftIcon: 'scarf' },
  { id: 'outfit', label: 'Outfits', icon: 'lorc/angel-outfit', craftIcon: 'tunic' },
  { id: 'cape', label: 'Capes', icon: 'lorc/angel-wings', craftIcon: 'cape' },
  { id: 'prop', label: 'Props', icon: 'lorc/crystal-wand', craftIcon: 'wand' },
];

const STYLE_TABS: readonly StoreTabMeta[] = [
  { id: 'eyes', label: 'Eyes', icon: 'delapouite/sparkles', craftIcon: 'eye' },
  { id: 'emotes', label: 'Emotes', icon: 'delapouite/party-popper', craftIcon: 'sparkles' },
  { id: 'emotions', label: 'Faces', icon: 'lorc/drama-masks', craftIcon: 'jester' },
];

const STORE_TABS: readonly StoreTabMeta[] = [...OUTFIT_TABS, ...STYLE_TABS];

const QUICK_EMOTION_IDS: readonly RigEmotionId[] = [
  'confident',
  'mistake_oops',
  'counter_parry',
  'shield_block',
  'fired_up',
  'ecstatic_joy',
  'cool_shades',
  'silly_blep',
  'pet_blush',
  'pain_wince',
  'grace_relief',
  'heal_bliss',
  'victory_proud',
  'sleepy_doze',
];

const EMOTION_CATEGORY_LABELS: Readonly<Record<RigEmotionCategory | 'all', string>> = {
  all: 'All (23)',
  combat: 'Combat',
  feedback: 'Reactions',
  celebration: 'Victory',
  ambient: 'Ambient',
  playful: 'Playful',
};

const TAP_REACTIONS: readonly { type: RigReactionType; label: string }[] = [
  { type: 'pet', label: 'Pet Blush!' },
  { type: 'joy', label: 'Happy Hop!' },
  { type: 'silly', label: 'Silly Blep!' },
  { type: 'cool', label: 'Too Cool!' },
  { type: 'dizzy_joy', label: '5x Zoomie Spin!' },
];

const THREE_D_ANGLES: readonly { label: string; yaw: number }[] = [
  { label: '0°', yaw: 0 },
  { label: '3/4', yaw: 30 },
  { label: 'Side', yaw: 90 },
  { label: 'Back', yaw: 180 },
];

const THREE_D_TAP_CYCLE: readonly AxolotlClipId[] = [
  'cheer',
  'bouncy_vibe',
  'cool_shades_flex',
  'hurt',
  'happy_zoomies_spin',
  'victory_boogie',
  'hero_bow',
  'muscle_flex',
  'dramatic_oops',
  'counter_stance',
  'attack',
  'sleepy',
];

const THREE_D_PRIMARY_POSE_IDS: readonly {
  id: AxolotlClipId;
  label: string;
}[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'cheer', label: 'Happy' },
  { id: 'hurt', label: 'Hit' },
  { id: 'victory_boogie', label: 'Win' },
];

const THREE_D_PRIMARY_CLIP_SET = new Set<AxolotlClipId>(
  THREE_D_PRIMARY_POSE_IDS.map((p) => p.id)
);

const THREE_D_SECONDARY_CLIPS = THREE_D_CLIPS.filter((c) => !THREE_D_PRIMARY_CLIP_SET.has(c.id));
const THREE_D_SECONDARY_EMOTES = THREE_D_EMOTE_CLIPS.filter(
  (c) => !THREE_D_PRIMARY_CLIP_SET.has(c.id)
);

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const INK = PAPER.ink;
const IS_JEST_ENV = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

interface StyleStoreStickerCardProps {
  testID?: string;
  selected: boolean;
  animatePeel?: boolean;
  peelSign?: 1 | -1;
  onPress: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Animated peel-pop settle mounted ONLY for the single card that was just equipped,
 * keeping all idle/unselected grid cards at 0 Reanimated shared values on modal open.
 */
const StyleStorePeelStickerCard: React.FC<StyleStoreStickerCardProps> = React.memo(
  function StyleStorePeelStickerCard({
    testID,
    selected,
    peelSign = 1,
    onPress,
    accessibilityLabel,
    style,
    children,
  }) {
    const reducedMotion = useReducedMotion();
    const pressed = useSharedValue(0);
    const peelY = useSharedValue(0);
    const peelScaleY = useSharedValue(1);
    const peelRot = useSharedValue(0);
    const equipFade = useSharedValue(1);

    useEffect(() => {
      cancelAnimation(peelY);
      cancelAnimation(peelScaleY);
      cancelAnimation(peelRot);
      cancelAnimation(equipFade);

      if (reducedMotion) {
        const dur = reducedMs(MS.feedback);
        equipFade.value = withSequence(
          withTiming(0.76, { duration: dur, easing: EASE.ui, ...STAYS }),
          withTiming(1, { duration: dur, easing: EASE.ui, ...STAYS })
        );
        return;
      }

      peelY.value = withSequence(
        withTiming(-5, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }),
        withSpring(0, SPRING.lively)
      );
      peelScaleY.value = withSequence(
        withTiming(SCALE.pop, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }),
        withTiming(SQUASH_TIER.ui.squashY, { duration: PHASE.uiGatherMs, easing: EASE.ui }),
        withSpring(1, SPRING.lively)
      );
      peelRot.value = withSequence(
        withTiming(peelSign * 2.2, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }),
        withSpring(0, SPRING.lively)
      );
    }, [peelSign, reducedMotion, peelY, peelScaleY, peelRot, equipFade]);

    useEffect(() => {
      return () => {
        cancelAnimation(pressed);
        cancelAnimation(peelY);
        cancelAnimation(peelScaleY);
        cancelAnimation(peelRot);
        cancelAnimation(equipFade);
      };
    }, [pressed, peelY, peelScaleY, peelRot, equipFade]);

    const handlePressIn = useCallback(() => {
      cancelAnimation(pressed);
      pressed.value = withTiming(1, {
        duration: BTN_PRESS.pressInMs,
        easing: EASE.ui,
        ...(reducedMotion ? STAYS : {}),
      });
    }, [pressed, reducedMotion]);

    const handlePressOut = useCallback(() => {
      cancelAnimation(pressed);
      if (reducedMotion) {
        pressed.value = withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS });
      } else {
        pressed.value = withSpring(0, SPRING.snappy);
      }
    }, [pressed, reducedMotion]);

    const cardAnimStyle = useAnimatedStyle(() => {
      if (reducedMotion) {
        return {
          opacity: equipFade.value * (1 - pressed.value * (1 - BTN_PRESS.reducedOpacity)),
          transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }, { rotate: '0deg' }],
        };
      }
      const vol = volumeScale(peelScaleY.value, SQUASH_TIER.ui.conserve);
      const pressScaleY = 1 - pressed.value * (1 - SQUASH_TIER.ui.squashY);
      const pressScaleX = 1 + pressed.value * (SQUASH_TIER.ui.stretchY - 1);
      return {
        transform: [
          { translateY: peelY.value + pressed.value * BTN_PRESS.smallTranslateY },
          { scaleX: vol.scaleX * pressScaleX },
          { scaleY: vol.scaleY * pressScaleY },
          { rotate: `${peelRot.value}deg` },
        ],
      };
    });

    return (
      <AnimatedPressable
        testID={testID}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={accessibilityLabel}
        style={[style, cardAnimStyle]}
      >
        {children}
      </AnimatedPressable>
    );
  }
);

/**
 * Die-cut tactile cosmetic / eye sticker card:
 * - Zero Reanimated shared values on idle/unselected tiles (instant tactile Pressable squash)
 * - Mounts `StyleStorePeelStickerCard` only on the newly equipped tile for the 1-shot peel-pop settle
 */
const StyleStoreStickerCard: React.FC<StyleStoreStickerCardProps> = React.memo(
  function StyleStoreStickerCard({
    testID,
    selected,
    animatePeel = false,
    peelSign = 1,
    onPress,
    accessibilityLabel,
    style,
    children,
  }) {
    if (selected && animatePeel) {
      return (
        <StyleStorePeelStickerCard
          testID={testID}
          selected={selected}
          peelSign={peelSign}
          onPress={onPress}
          accessibilityLabel={accessibilityLabel}
          style={style}
        >
          {children}
        </StyleStorePeelStickerCard>
      );
    }

    return (
      <Pressable
        testID={testID}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [style, pressed && st.itemCardPressed]}
      >
        {children}
      </Pressable>
    );
  }
);

/** Corner check-badge that pops in with `OVERLAP.primaryMs` lag when a cosmetic sticker settles. */
const EquippedBadgePop: React.FC<{ style?: StyleProp<ViewStyle>; children: React.ReactNode }> = React.memo(function EquippedBadgePop({
  style,
  children,
}) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(reducedMotion ? 1 : 0.45);
  const opacity = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    cancelAnimation(scale);
    cancelAnimation(opacity);
    if (reducedMotion) {
      scale.value = 1;
      opacity.value = 1;
      return;
    }
    scale.value = withDelay(OVERLAP.primaryMs, withSpring(1, SPRING.playful));
    opacity.value = withDelay(
      OVERLAP.primaryMs,
      withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }),
      STAYS.reduceMotion
    );
    return () => {
      cancelAnimation(scale);
      cancelAnimation(opacity);
    };
  }, [reducedMotion, scale, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
});

/** Biome paper-cut diorama backdrop paired with each playable fighter inside the shadowbox stage. */
const FIGHTER_STAGE_BIOME: Readonly<Record<RigCharacterId, BiomeId>> = {
  orange_tabby: 'meadow',
  sly_fox: 'woods',
  panda: 'woods',
  emperor_penguin: 'peaks',
  corgi: 'meadow',
  axolotl: 'summit',
  cairn_turtle: 'canyon',
  ember_tiger: 'canyon',
  plump_pig: 'meadow',
  bandit_raccoon: 'woods',
  crafty_platypus: 'summit',
  chill_capybara: 'summit',
  sleepy_sloth: 'woods',
  march_hare: 'meadow',
  monkey: 'woods',
};

const BIOME_BACKDROP_SKY: Readonly<Record<BiomeId, string>> = {
  meadow: '#DCEEF6',
  woods: '#D8E8D6',
  canyon: '#F3DFC8',
  peaks: '#DCEAF5',
  summit: '#CFD8EA',
};

function isSvgComp(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_DIORAMA_SVG =
  isSvgComp(Svg) && isSvgComp(Path) && isSvgComp(Polygon) && isSvgComp(Rect);
const HAS_DIORAMA_CIRCLE = isSvgComp(Circle);
const HAS_DIORAMA_ELLIPSE = isSvgComp(Ellipse);
const HAS_DIORAMA_GRAD =
  isSvgComp(Defs) && isSvgComp(LinearGradient) && isSvgComp(RadialGradient) && isSvgComp(Stop);

/** Compact overhanging NB3 crimson swallowtail bookmark ribbon for `NEW` cosmetic tiles (Ref 10). */
const NewBookmarkRibbon: React.FC = React.memo(function NewBookmarkRibbon() {
  return (
    <View style={st.newBookmarkHost}>
      <NineSlicePlate
        source={NB3_HUB_ASSETS.ribbonNewRed}
        slice={NB3_HUB_SLICES.ribbonNewRed.slice}
        edgeWidth={NB3_HUB_SLICES.ribbonNewRed.edgeWidth}
      />
      <Text style={st.newBookmarkText} numberOfLines={1}>
        NEW
      </Text>
    </View>
  );
});

/** Quiet warm taupe-stone padlock for locked cosmetic tiles & unrescued tabs (Ref 10). */
const LockedPadlockGlyph: React.FC<{ size?: number; light?: boolean }> = React.memo(function LockedPadlockGlyph({
  size = 13,
  light = false,
}) {
  const bodyFill = light ? '#CFC2AE' : '#7C7062';
  const strokeCol = light ? '#3E3228' : '#5E5347';
  const hiCol = light ? '#ECE2D2' : '#96897A';
  const keyhole = light ? '#3E3228' : '#CFC3B0';
  return HAS_DIORAMA_SVG ? (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Path
        d="M 5.2 7 V 5.2 C 5.2 3.3 6.45 2.1 8 2.1 C 9.55 2.1 10.8 3.3 10.8 5.2 V 7"
        fill="none"
        stroke={strokeCol}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <Rect
        x={3.4}
        y={6.8}
        width={9.2}
        height={7.2}
        rx={1.8}
        fill={bodyFill}
        stroke={strokeCol}
        strokeWidth={1.1}
      />
      <Rect x={4.4} y={7.7} width={7.2} height={1.2} rx={0.6} fill={hiCol} fillOpacity={0.55} />
      {HAS_DIORAMA_CIRCLE && <Circle cx={8} cy={10.4} r={1.15} fill={keyhole} />}
    </Svg>
  ) : (
    <Icon name="lorc/padlock" size={size} color={bodyFill} noShadow />
  );
});

/** Quiet warm taupe-stone 5-point star for locked earn-hint captions (`1-5 ★★★`, Ref 10). */
const MutedTaupeStar: React.FC<{ size?: number }> = React.memo(function MutedTaupeStar({ size = 9.5 }) {
  return HAS_DIORAMA_SVG ? (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Polygon
        points="8,1.5 10.05,5.6 14.6,6.25 11.3,9.45 12.1,14 8,11.85 3.9,14 4.7,9.45 1.4,6.25 5.95,5.6"
        fill="#7C7062"
        stroke="#62574B"
        strokeWidth={0.85}
        strokeLinejoin="round"
      />
    </Svg>
  ) : (
    <View style={[st.mutedStarDot, { width: size * 0.7, height: size * 0.7, borderRadius: size }]} />
  );
});

/** Clean spruce-teal cel-shaded shield badge for the selected `None` tile (Ref 10). */
const TealShieldBadge: React.FC<{ size?: number }> = React.memo(function TealShieldBadge({ size = 16 }) {
  return HAS_DIORAMA_SVG ? (
    <Svg width={size} height={Math.round(size * 1.1)} viewBox="0 0 18 20">
      <Path
        d="M 9 1.6 L 15.8 4.1 V 9.8 C 15.8 14.1 12.8 17 9 18.5 C 5.2 17 2.2 14.1 2.2 9.8 V 4.1 Z"
        fill="#39857C"
        stroke="#225750"
        strokeWidth={1.35}
        strokeLinejoin="round"
      />
      <Path
        d="M 9 3.6 L 13.8 5.4 V 9.6 C 13.8 12.8 11.6 15.0 9 16.2 C 6.4 15.0 4.2 12.8 4.2 9.6 V 5.4 Z"
        fill="#53A399"
        stroke="#DCF2EE"
        strokeOpacity={0.75}
        strokeWidth={0.95}
        strokeLinejoin="round"
      />
      <Path
        d="M 9 3.9 V 15.9 C 11.5 14.8 13.6 12.6 13.6 9.6 V 5.5 Z"
        fill="#2D7169"
        fillOpacity={0.45}
      />
    </Svg>
  ) : (
    <CraftIcon name="check-badge" size={size} />
  );
});

/** Renders locked short unlock hints (`1-5 ★★★`, `5-5 Boss`) with quiet muted taupe stars (Ref 10). */
const LockedHintLabel: React.FC<{ hint: string }> = React.memo(function LockedHintLabel({ hint }) {
  const starMatch = /^(.*?)\s*(★+)$/.exec(hint.trim());
  if (!starMatch) {
    return (
      <Text style={st.lockedCaptionText} numberOfLines={1}>
        {hint}
      </Text>
    );
  }
  const prefix = starMatch[1].trim();
  const starCount = starMatch[2].length;
  return (
    <View style={st.lockedHintInline}>
      {prefix.length > 0 && (
        <Text style={st.lockedCaptionText} numberOfLines={1}>
          {prefix}
        </Text>
      )}
      <View style={st.lockedStarsRow}>
        {Array.from({ length: starCount }).map((_, idx) => (
          <MutedTaupeStar key={idx} size={9.5} />
        ))}
      </View>
    </View>
  );
});

/**
 * Tactile 3D tabletop studio turntable plinth rendered inside the recessed
 * shadowbox when 3D mode is active (Plate 14b), giving the 3D figurine a
 * layered wooden/cardboard pedestal, warm studio vignette, and ground shadow.
 */
const ThreeDTurntablePlinth: React.FC = React.memo(function ThreeDTurntablePlinth() {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!HAS_DIORAMA_SVG) return null;
  return (
    <View pointerEvents="none" style={st.scenerySvgWrap}>
      <Svg width="100%" height="100%" viewBox="0 0 180 120" preserveAspectRatio="xMidYMid slice">
        {HAS_DIORAMA_GRAD && (
          <Defs>
            <LinearGradient id={`tt-sky-${safeId}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#DCEEF8" />
              <Stop offset="0.62" stopColor="#EAF2E6" />
              <Stop offset="1" stopColor="#DFD0B5" />
            </LinearGradient>
            <RadialGradient id={`tt-vig-${safeId}`} cx="50%" cy="46%" r="68%">
              <Stop offset="0" stopColor="#FFF8E8" stopOpacity={0.18} />
              <Stop offset="0.65" stopColor="#D6C09E" stopOpacity={0.12} />
              <Stop offset="1" stopColor="#947855" stopOpacity={0.34} />
            </RadialGradient>
            <LinearGradient id={`tt-rim-${safeId}`} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#7A562E" />
              <Stop offset="0.25" stopColor="#C4965C" />
              <Stop offset="0.52" stopColor="#E2B980" />
              <Stop offset="0.82" stopColor="#9E7340" />
              <Stop offset="1" stopColor="#6D4B26" />
            </LinearGradient>
            <LinearGradient id={`tt-top-${safeId}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#F5E5C6" />
              <Stop offset="1" stopColor="#D7B47F" />
            </LinearGradient>
          </Defs>
        )}
        {/* Soft Paper Mario pastel-sky + sage hill diorama backdrop behind turntable */}
        <Rect
          x={0}
          y={0}
          width={180}
          height={120}
          fill={HAS_DIORAMA_GRAD ? `url(#tt-sky-${safeId})` : '#DCEEF7'}
        />
        {/* Puffy distant cut-paper studio clouds */}
        <Path
          d="M 16 26 Q 16 18 25 18 Q 30 12 40 15 Q 48 15 51 21 Q 58 21 58 26 Z"
          fill="#FAF8F2"
          fillOpacity={0.86}
        />
        <Path
          d="M 124 24 Q 124 17 132 17 Q 137 12 146 14 Q 154 14 157 20 Q 164 20 164 24 Z"
          fill="#FAF8F2"
          fillOpacity={0.82}
        />
        {/* Soft layered sage paper hills behind studio shelf */}
        <Path d="M -8 78 Q 48 52 106 72 Q 148 56 188 74 L 188 94 L -8 94 Z" fill="#B5CFA0" />
        <Path d="M -8 86 Q 62 68 128 84 Q 158 76 188 86 L 188 102 L -8 102 Z" fill="#9BBD86" />
        {/* Warm tabletop studio floor shelf */}
        <Rect x={0} y={84} width={180} height={36} fill="#DECAA9" />
        <Path d="M 0 84 H 180" stroke="#B79E79" strokeOpacity={0.65} strokeWidth={1.1} />
        {/* Soft studio vignette frame */}
        {HAS_DIORAMA_GRAD && <Rect x={0} y={0} width={180} height={120} fill={`url(#tt-vig-${safeId})`} />}
        {/* Deep floor shadow under turntable */}
        {HAS_DIORAMA_ELLIPSE && (
          <Ellipse cx={90} cy={104} rx={64} ry={12} fill="#362413" fillOpacity={0.34} />
        )}
        {/* Cylindrical layered cardboard/wood turntable wall */}
        <Path
          d="M 32 90 L 32 100 A 58 11 0 0 0 148 100 L 148 90 Z"
          fill={HAS_DIORAMA_GRAD ? `url(#tt-rim-${safeId})` : '#A87D49'}
          stroke="#5C3D1E"
          strokeWidth={1.3}
        />
        {/* Subtle 360-degree turntable rim tick notches */}
        <Path
          d="M 52 94 V 100 M 70 97 V 103 M 90 98 V 104 M 110 97 V 103 M 128 94 V 100"
          stroke="#5C3D1E"
          strokeOpacity={0.42}
          strokeWidth={1.2}
          strokeLinecap="round"
        />
        {/* Wooden/cardboard turntable top deck + stitched rim + figurine ground contact shadow */}
        {HAS_DIORAMA_ELLIPSE && (
          <>
            <Ellipse
              cx={90}
              cy={90}
              rx={58}
              ry={11}
              fill={HAS_DIORAMA_GRAD ? `url(#tt-top-${safeId})` : '#E5C694'}
              stroke="#6E4B24"
              strokeWidth={1.3}
            />
            <Ellipse
              cx={90}
              cy={90}
              rx={50}
              ry={8.2}
              fill="none"
              stroke="#8E6638"
              strokeOpacity={0.55}
              strokeWidth={1}
              strokeDasharray="4 3"
            />
            <Ellipse cx={90} cy={90.5} rx={30} ry={5.6} fill="#3B2612" fillOpacity={0.32} />
          </>
        )}
      </Svg>
    </View>
  );
});

const EMPTY_EYE_STYLES: readonly EyeStyleDef[] = [];
const EMPTY_EMOTES: readonly EmoteDef[] = [];
type EmotionMetaItem = typeof EMOTION_LIST[number];
const EMPTY_EMOTIONS: readonly EmotionMetaItem[] = [];

function loadRescuedFighterSet(): ReadonlySet<RigCharacterId> {
  const out = new Set<RigCharacterId>(['orange_tabby']);
  try {
    for (const name of loadAdventureSave().unlockedFighters) {
      const id = resolveRigCharacterId(name);
      if (id) out.add(id);
    }
  } catch {
    // Ignore storage failures in isolated test harnesses
  }
  return out;
}

function computeVisibleCharRange(
  scrollX: number,
  viewW: number,
  stride: number,
  total: number,
  isWide: boolean
): { start: number; end: number } {
  const safeStride = Math.max(64, stride);
  const safeViewW = Math.max(viewW, safeStride * 3);
  const leftOverscan = isWide ? 160 : safeStride;
  const rightOverscan = isWide ? 160 : Math.round(safeStride * 1.2);
  const start = Math.max(0, Math.floor((scrollX - leftOverscan) / safeStride));
  const end = Math.min(total - 1, Math.floor((scrollX + safeViewW + rightOverscan) / safeStride));
  return { start, end };
}

interface StyleStoreCharPillProps {
  char: CharacterAppearanceDef;
  loadout: WardrobeLoadout | undefined;
  isSelected: boolean;
  isRescued: boolean;
  isWide: boolean;
  isMobilePortrait: boolean;
  mobileTabW: number;
  isUltraNarrow: boolean;
  charPortraitSize: number;
  renderPortrait: boolean;
  onSelect: (charId: RigCharacterId) => void;
}

const StyleStoreCharPill: React.FC<StyleStoreCharPillProps> = React.memo(
  function StyleStoreCharPill({
    char,
    loadout,
    isSelected,
    isRescued,
    isWide,
    isMobilePortrait,
    mobileTabW,
    isUltraNarrow,
    charPortraitSize,
    renderPortrait,
    onSelect,
  }) {
    const hideUnrescuedIdentity = !isRescued && !isSelected;
    const charResolved = useMemo(
      () => (renderPortrait ? resolveLoadoutForRenderer(loadout) : null),
      [renderPortrait, loadout]
    );
    const wornCount = countEquippedCosmetics(loadout);
    const handlePress = useCallback(() => {
      onSelect(char.id);
    }, [char.id, onSelect]);

    return (
      <TouchableOpacity
        testID={`style-store-char-${char.id}`}
        onPress={handlePress}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        accessibilityLabel={
          hideUnrescuedIdentity
            ? `Unrescued friend (locked in Adventure Mode)${wornCount > 0 ? `, ${wornCount} cosmetics equipped` : ''}`
            : `Switch to ${char.name}${!isRescued ? ' (not yet rescued in Adventure Mode)' : ''}${wornCount > 0 ? `, ${wornCount} cosmetics equipped` : ''}`
        }
        style={[
          st.charPill,
          isWide ? st.charPillWide : st.charPillCompact,
          isMobilePortrait && { width: mobileTabW, justifyContent: 'center' },
          !renderPortrait && st.charPillOffscreenFallback,
          hideUnrescuedIdentity && st.charPillUnrescued,
          isSelected && st.charPillSelected,
        ]}
      >
        {renderPortrait && (
          <NineSlicePlate
            source={isSelected ? NB3_HUB_ASSETS.tabGold : NB3_HUB_ASSETS.tabDark}
            slice={isSelected ? NB3_HUB_SLICES.tabGold.slice : NB3_HUB_SLICES.tabDark.slice}
            edgeWidth={isSelected ? NB3_HUB_SLICES.tabGold.edgeWidth : NB3_HUB_SLICES.tabDark.edgeWidth}
          />
        )}
        <View style={st.charPortraitWrap}>
          <View
            style={[
              st.charPortraitRing,
              {
                width: charPortraitSize,
                height: charPortraitSize,
                borderRadius: charPortraitSize / 2,
              },
              hideUnrescuedIdentity && st.charPortraitRingUnrescued,
              isSelected && st.charPortraitRingSelected,
            ]}
          >
            {renderPortrait && charResolved ? (
              <SkeletalRigRenderer
                character={char}
                equipped={charResolved.equipped}
                colorOverrides={charResolved.colorOverrides}
                eyeStyle={charResolved.eyeStyle}
                silhouette={hideUnrescuedIdentity}
                size={charPortraitSize}
                animate={false}
                lightweight
                closeup="face"
              />
            ) : (
              <View
                style={{
                  width: charPortraitSize,
                  height: charPortraitSize,
                  borderRadius: charPortraitSize / 2,
                  backgroundColor: hideUnrescuedIdentity ? '#6E6050' : char.palette.base,
                  opacity: 0.72,
                }}
              />
            )}
          </View>
          {!isRescued && (
            <View style={st.charLockIcon} testID={`style-store-char-locked-${char.id}`}>
              {renderPortrait && <LockedPadlockGlyph size={11} light={!isSelected} />}
            </View>
          )}
        </View>
        <Text
          style={[
            st.charPillName,
            isWide && st.charPillNameWide,
            isUltraNarrow && st.charPillNameUltraNarrow,
            hideUnrescuedIdentity && st.charPillNameUnrescued,
            isSelected && st.charPillNameSelected,
          ]}
          numberOfLines={1}
        >
          {hideUnrescuedIdentity
            ? 'Locked'
            : char.name.replace('Orange ', '').replace('Emperor ', '')}
        </Text>
        {wornCount > 0 && (
          <View style={st.charWornDot}>
            <Text style={st.charWornDotText}>{wornCount}</Text>
          </View>
        )}
      </TouchableOpacity>
    );
  },
  (prev, next) =>
    prev.char === next.char &&
    prev.isSelected === next.isSelected &&
    prev.isRescued === next.isRescued &&
    prev.isWide === next.isWide &&
    prev.isMobilePortrait === next.isMobilePortrait &&
    prev.mobileTabW === next.mobileTabW &&
    prev.isUltraNarrow === next.isUltraNarrow &&
    prev.charPortraitSize === next.charPortraitSize &&
    prev.renderPortrait === next.renderPortrait &&
    prev.onSelect === next.onSelect &&
    areLoadoutsEqual(prev.loadout, next.loadout)
);

interface StyleStoreCategoryTabProps {
  tab: StoreTabMeta;
  isOn: boolean;
  hasEquippedInSlot: boolean;
  tabNewCount: number;
  isWide: boolean;
  isMobilePortrait: boolean;
  mobileTabW: number;
  isUltraNarrow: boolean;
  onSelectTab: (tabId: StoreTabId) => void;
}

const StyleStoreCategoryTab: React.FC<StyleStoreCategoryTabProps> = React.memo(
  function StyleStoreCategoryTab({
    tab: t,
    isOn,
    hasEquippedInSlot,
    tabNewCount,
    isWide,
    isMobilePortrait,
    mobileTabW,
    isUltraNarrow,
    onSelectTab,
  }) {
    const handlePress = useCallback(() => {
      onSelectTab(t.id);
    }, [t.id, onSelectTab]);

    return (
      <TouchableOpacity
        testID={`style-store-tab-${t.id}`}
        onPress={handlePress}
        activeOpacity={0.85}
        accessibilityRole="tab"
        accessibilityState={{ selected: isOn }}
        style={[
          st.tabBtn,
          !isWide && st.tabBtnCompact,
          isMobilePortrait && { width: mobileTabW, justifyContent: 'center' },
          isUltraNarrow && st.tabBtnUltraNarrow,
          isOn && st.tabBtnActive,
        ]}
      >
        <NineSlicePlate
          source={isOn ? NB3_HUB_ASSETS.tabGold : NB3_HUB_ASSETS.tabDark}
          slice={isOn ? NB3_HUB_SLICES.tabGold.slice : NB3_HUB_SLICES.tabDark.slice}
          edgeWidth={isOn ? NB3_HUB_SLICES.tabGold.edgeWidth : NB3_HUB_SLICES.tabDark.edgeWidth}
        />
        <CraftIcon
          name={t.craftIcon ?? 'hat'}
          size={isWide ? 22 : isUltraNarrow ? 15 : 18}
          sticker={!isOn}
          stickerBorderPx={0.85}
        />
        <Text
          style={[
            st.tabBtnText,
            !isWide && st.tabBtnTextCompact,
            isUltraNarrow && st.tabBtnTextUltraNarrow,
            isOn && st.tabBtnTextActive,
          ]}
          numberOfLines={1}
        >
          {t.label}
        </Text>
        {tabNewCount > 0 && (
          <View style={st.tabNewPill} testID={`style-store-tab-new-${t.id}`}>
            <Text style={st.tabNewPillText}>{tabNewCount}</Text>
          </View>
        )}
        {hasEquippedInSlot && <View style={st.tabEquippedDot} />}
      </TouchableOpacity>
    );
  }
);

interface StyleStoreCosmeticCardProps {
  slot: CosmeticSlot;
  item: CosmeticItemDef;
  peelSign: 1 | -1;
  animatePeel: boolean;
  unlocked: boolean;
  isNew: boolean;
  isEquipped: boolean;
  activeSwatchId: string | null;
  activeCharId: RigCharacterId;
  isWide: boolean;
  gridCardWidth: DimensionValue;
  thumbSize: number;
  onEquip: (slot: CosmeticSlot, item: CosmeticItemDef) => void;
}

const StyleStoreCosmeticCard: React.FC<StyleStoreCosmeticCardProps> = React.memo(
  function StyleStoreCosmeticCard({
    slot,
    item,
    peelSign,
    animatePeel,
    unlocked,
    isNew,
    isEquipped,
    activeSwatchId,
    activeCharId,
    isWide,
    gridCardWidth,
    thumbSize,
    onEquip,
  }) {
    const thumbColors = useMemo(
      () => (isEquipped ? resolveCosmeticColors(item, activeSwatchId) : item.defaultColors),
      [isEquipped, item, activeSwatchId]
    );
    const source = getWardrobeUnlockSource(cosmeticAssetKey(item.id));
    const shortHint = formatWardrobeUnlockShortHint(source);
    const handlePress = useCallback(() => {
      onEquip(slot, item);
    }, [slot, item, onEquip]);

    return (
      <StyleStoreStickerCard
        testID={`style-store-item-${item.id}`}
        selected={isEquipped}
        animatePeel={animatePeel}
        peelSign={peelSign}
        onPress={handlePress}
        accessibilityLabel={
          unlocked
            ? `${item.name}${isNew ? ', newly unlocked' : ''}, free${isEquipped ? ', equipped' : ''}`
            : `${item.name}, locked, ${formatWardrobeUnlockHint(source)}`
        }
        style={[
          st.itemCard,
          !isWide && st.itemCardCompact,
          { width: gridCardWidth },
          isNew && !isEquipped && st.itemCardNew,
          isEquipped && st.itemCardEquipped,
          !unlocked && st.itemCardLocked,
        ]}
      >
        <NineSlicePlate
          source={
            !unlocked
              ? NB3_HUB_ASSETS.cardLocked
              : isEquipped
                ? NB3_HUB_ASSETS.cardEquipped
                : NB3_HUB_ASSETS.cardCream
          }
          slice={
            !unlocked
              ? NB3_HUB_SLICES.cardLocked.slice
              : isEquipped
                ? NB3_HUB_SLICES.cardEquipped.slice
                : NB3_HUB_SLICES.cardCream.slice
          }
          edgeWidth={
            !unlocked
              ? NB3_HUB_SLICES.cardLocked.edgeWidth
              : isEquipped
                ? NB3_HUB_SLICES.cardEquipped.edgeWidth
                : NB3_HUB_SLICES.cardCream.edgeWidth
          }
        />
        {!unlocked && (
          <View pointerEvents="none" style={st.lockedCornerPadlock}>
            <LockedPadlockGlyph size={13} />
          </View>
        )}
        {isNew && (
          <View style={st.newCornerRibbonWrap} testID={`style-store-new-${item.id}`}>
            <NewBookmarkRibbon />
          </View>
        )}
        {isEquipped && !isNew && (
          <EquippedBadgePop style={st.wornCornerCheck}>
            <CraftIcon name="check-badge" size={18} />
          </EquippedBadgePop>
        )}
        <View style={[!isWide && st.thumbStageCompact, !unlocked && st.lockedThumbWrap]}>
          <CosmeticThumb
            item={item}
            colors={thumbColors}
            characterId={activeCharId}
            size={thumbSize}
          />
        </View>
        <View style={st.itemLabelBlock}>
          <Text
            style={[st.itemName, !isWide && st.itemNameCompact, !unlocked && st.itemNameLocked]}
            numberOfLines={1}
            adjustsFontSizeToFit={!isWide}
            minimumFontScale={0.76}
          >
            {item.name}
          </Text>
          {isWide && (
            <Text style={st.itemTagline} numberOfLines={2}>
              {unlocked ? item.tagline : formatWardrobeUnlockHint(source)}
            </Text>
          )}
          {!unlocked && (
            <View style={st.lockedCaptionRow} testID={`style-store-locked-${item.id}`}>
              <LockedHintLabel hint={shortHint} />
            </View>
          )}
        </View>
      </StyleStoreStickerCard>
    );
  }
);

interface StyleStoreEyeCardProps {
  eye: EyeStyleDef;
  peelSign: 1 | -1;
  animatePeel: boolean;
  unlocked: boolean;
  isNew: boolean;
  isSelected: boolean;
  activeCharacter: CharacterAppearanceDef;
  isWide: boolean;
  gridCardWidth: DimensionValue;
  eyeThumbSize: number;
  onSelectEye: (selection: EyeStyleSelection, eyeDef?: EyeStyleDef) => void;
}

const StyleStoreEyeCard: React.FC<StyleStoreEyeCardProps> = React.memo(
  function StyleStoreEyeCard({
    eye,
    peelSign,
    animatePeel,
    unlocked,
    isNew,
    isSelected,
    activeCharacter,
    isWide,
    gridCardWidth,
    eyeThumbSize,
    onSelectEye,
  }) {
    const source = getWardrobeUnlockSource(eyeAssetKey(eye.id));
    const shortHint = formatWardrobeUnlockShortHint(source);
    const handlePress = useCallback(() => {
      onSelectEye(eye.id, eye);
    }, [eye, onSelectEye]);

    return (
      <StyleStoreStickerCard
        testID={`style-store-eye-${eye.id}`}
        selected={isSelected}
        animatePeel={animatePeel}
        peelSign={peelSign}
        onPress={handlePress}
        accessibilityLabel={
          unlocked
            ? `${eye.name} eyes${isNew ? ', newly unlocked' : ''}, free${isSelected ? ', equipped' : ''}`
            : `${eye.name} eyes, locked, ${formatWardrobeUnlockHint(source)}`
        }
        style={[
          st.itemCard,
          !isWide && st.itemCardCompact,
          { width: gridCardWidth },
          isNew && !isSelected && st.itemCardNew,
          isSelected && st.itemCardEquipped,
          !unlocked && st.itemCardLocked,
        ]}
      >
        <NineSlicePlate
          source={
            !unlocked
              ? NB3_HUB_ASSETS.cardLocked
              : isSelected
                ? NB3_HUB_ASSETS.cardEquipped
                : NB3_HUB_ASSETS.cardCream
          }
          slice={
            !unlocked
              ? NB3_HUB_SLICES.cardLocked.slice
              : isSelected
                ? NB3_HUB_SLICES.cardEquipped.slice
                : NB3_HUB_SLICES.cardCream.slice
          }
          edgeWidth={
            !unlocked
              ? NB3_HUB_SLICES.cardLocked.edgeWidth
              : isSelected
                ? NB3_HUB_SLICES.cardEquipped.edgeWidth
                : NB3_HUB_SLICES.cardCream.edgeWidth
          }
        />
        {!unlocked && (
          <View pointerEvents="none" style={st.lockedCornerPadlock}>
            <LockedPadlockGlyph size={13} />
          </View>
        )}
        {isNew && (
          <View style={st.newCornerRibbonWrap} testID={`style-store-new-eye-${eye.id}`}>
            <NewBookmarkRibbon />
          </View>
        )}
        {isSelected && !isNew && (
          <EquippedBadgePop style={st.wornCornerCheck}>
            <CraftIcon name="check-badge" size={18} />
          </EquippedBadgePop>
        )}
        <View style={[st.eyeThumbFrame, { width: eyeThumbSize, height: eyeThumbSize }, !unlocked && st.lockedThumbWrap]}>
          <View style={st.eyeThumbZoom}>
            <SkeletalRigRenderer
              character={activeCharacter}
              eyeStyle={eye.id}
              emotion="neutral"
              size={eyeThumbSize}
              animate={false}
              lightweight
              closeup="face"
              blinkStageOverride={0}
            />
          </View>
        </View>
        <Text
          style={[st.itemName, !isWide && st.itemNameCompact, !unlocked && st.itemNameLocked]}
          numberOfLines={isWide ? 1 : 2}
        >
          {eye.name}
        </Text>
        {isWide && (
          <Text style={st.itemTagline} numberOfLines={2}>
            {unlocked ? eye.tagline : formatWardrobeUnlockHint(source)}
          </Text>
        )}
        {!unlocked && (
          <View style={st.lockedCaptionRow} testID={`style-store-locked-eye-${eye.id}`}>
            <LockedHintLabel hint={shortHint} />
          </View>
        )}
      </StyleStoreStickerCard>
    );
  }
);

interface StyleStoreEmoteCardProps {
  emote: EmoteDef;
  unlocked: boolean;
  isNew: boolean;
  isPlaying: boolean;
  isFav: boolean;
  onPlay: (emote: EmoteDef) => void;
  onToggleFav: (emote: EmoteDef) => void;
}

const StyleStoreEmoteCard: React.FC<StyleStoreEmoteCardProps> = React.memo(
  function StyleStoreEmoteCard({ emote, unlocked, isNew, isPlaying, isFav, onPlay, onToggleFav }) {
    const source = getWardrobeUnlockSource(emoteAssetKey(emote.id));
    const shortHint = formatWardrobeUnlockShortHint(source);
    const handlePlay = useCallback(() => {
      onPlay(emote);
    }, [emote, onPlay]);
    const handleFav = useCallback(() => {
      onToggleFav(emote);
    }, [emote, onToggleFav]);

    return (
      <View
        style={[
          st.emoteCard,
          isNew && !isPlaying && st.itemCardNew,
          isPlaying && st.emoteCardPlaying,
          !unlocked && st.itemCardLocked,
        ]}
      >
        <TouchableOpacity
          testID={`style-store-emote-${emote.id}`}
          onPress={handlePlay}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={
            unlocked
              ? `Play ${emote.name} emote`
              : `${emote.name} emote, locked, ${formatWardrobeUnlockHint(source)}`
          }
          style={st.emoteCardMain}
        >
          <View style={[st.emoteIconBox, isPlaying && st.emoteIconBoxPlaying, !unlocked && st.lockedThumbWrap]}>
            {unlocked ? (
              <Icon name={emote.icon} size={20} color={INK} noShadow />
            ) : (
              <CraftIcon name="lock" size={18} />
            )}
          </View>
          <View style={st.emoteTextCol}>
            <View style={st.emoteTitleRow}>
              <Text style={[st.emoteName, !unlocked && st.itemNameLocked]} numberOfLines={1}>
                {emote.name}
              </Text>
              {isNew && (
                <View style={st.inlineNewPill} testID={`style-store-new-emote-${emote.id}`}>
                  <Text style={st.inlineNewPillText}>NEW</Text>
                </View>
              )}
              {unlocked && isPlaying && (
                <View style={st.playingTag}>
                  <Text style={st.playingTagText}>PLAYING</Text>
                </View>
              )}
              {!unlocked && (
                <View style={st.lockedCaptionRow} testID={`style-store-locked-emote-${emote.id}`}>
                  <LockedHintLabel hint={shortHint} />
                </View>
              )}
            </View>
            <Text style={st.emoteTagline} numberOfLines={2}>
              {unlocked ? emote.tagline : formatWardrobeUnlockHint(source)}
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          testID={`style-store-emote-fav-${emote.id}`}
          onPress={handleFav}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityLabel={isFav ? `Unpin ${emote.name}` : `Pin ${emote.name}`}
          style={[st.favBtn, isFav && st.favBtnOn, !unlocked && st.lockedThumbWrap]}
        >
          {unlocked ? (
            <CraftIcon name={isFav ? 'star' : 'star-empty'} size={17} />
          ) : (
            <CraftIcon name="lock" size={15} />
          )}
        </TouchableOpacity>
      </View>
    );
  }
);

interface StyleStoreEmotionCardProps {
  meta: EmotionMetaItem;
  isOn: boolean;
  isWide: boolean;
  onSelect: (meta: EmotionMetaItem) => void;
}

const StyleStoreEmotionCard: React.FC<StyleStoreEmotionCardProps> = React.memo(
  function StyleStoreEmotionCard({ meta, isOn, isWide, onSelect }) {
    const handlePress = useCallback(() => {
      onSelect(meta);
    }, [meta, onSelect]);

    return (
      <TouchableOpacity
        testID={`style-store-emotion-${meta.id}`}
        onPress={handlePress}
        activeOpacity={0.85}
        style={[
          st.emotionCard,
          { width: isWide ? '48.5%' : '48%' },
          isOn && st.emotionCardActive,
        ]}
      >
        {isOn && (
          <View style={st.wornCornerCheck}>
            <CraftIcon name="check-badge" size={18} />
          </View>
        )}
        <View style={st.emotionCardTop}>
          <View style={[st.emotionDot, { backgroundColor: meta.accentColor }]} />
          <Text style={st.emotionCardName} numberOfLines={1}>
            {meta.label}
          </Text>
        </View>
        <Text style={st.emotionCardTrigger} numberOfLines={2}>
          {meta.gameplayTrigger}
        </Text>
      </TouchableOpacity>
    );
  }
);

export interface StyleStoreModalProps {
  visible: boolean;
  onClose: () => void;
  /** Optional initial fighter to focus when opening */
  initialCharacter?: RigCharacterId | string;
}

/**
 * Lightweight closed shell: zero hooks, subscriptions, or storage reads when closed.
 * Mounting `StyleStoreModalInner` fresh on open also eliminates the 13-setState open cascade.
 */
export const StyleStoreModal: React.FC<StyleStoreModalProps> = props => {
  if (!props.visible) return null;
  return <StyleStoreModalInner {...props} />;
};

const StyleStoreModalInner: React.FC<StyleStoreModalProps> = ({
  visible,
  onClose,
  initialCharacter,
}) => {
  const insets = useSafeAreaInsets();
  const { width: viewportW, height: viewportH } = useWindowDimensions();
  const isWide = viewportW >= 820 && viewportH >= 540;
  const isCompactLandscape = !isWide && viewportW > viewportH && viewportW >= 560 && viewportH < 540;
  const isSideBySide = isWide || isCompactLandscape;
  const isUltraNarrow = viewportW < 360;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();

  const {
    loadouts,
    unlockedAssets,
    unseenAssets,
    unseenCount,
    isAssetNew,
    markAssetSeen,
    isCosmeticUnlocked,
    isEyeStyleUnlocked,
    isEmoteUnlocked,
    storeCharacter,
    setStoreCharacter,
    equipCosmetic,
    setSwatch,
    setEyeStyle,
    setFavoriteEmote,
    randomizeCharacter,
    resetCharacter,
  } = useWardrobe();

  const [activeCharId, setActiveCharId] = useState<RigCharacterId>(
    () => resolveRigCharacterId(initialCharacter) ?? storeCharacter ?? 'orange_tabby'
  );
  const [activeTab, setActiveTab] = useState<StoreTabId>('hat');
  const [selectedEmotion, setSelectedEmotion] = useState<RigEmotionId | null>(null);
  const [emotionFilter, setEmotionFilter] = useState<RigEmotionCategory | 'all'>('all');
  const [activeEmote, setActiveEmote] = useState<EmoteDef | null>(null);
  const [emotePlayId, setEmotePlayId] = useState(0);
  const [reaction, setReaction] = useState<RigReactionEvent | null>(null);
  const [preferNeutralEyes, setPreferNeutralEyes] = useState(false);
  const [previewBare, setPreviewBare] = useState(false);
  const [stageCaption, setStageCaption] = useState<string>('');
  const [lastEquippedPeelKey, setLastEquippedPeelKey] = useState<string | null>(null);
  const [rescuedFighterIds] = useState<ReadonlySet<RigCharacterId>>(loadRescuedFighterSet);

  // Defer below-the-fold catalog cards by 1 animation frame after initial open / tab switch
  // so Frame 1 paints the visible rows immediately with ~50% fewer SVGs & NineSlicePlates.
  const initialGridBatch = isWide ? 12 : 8;
  const [gridHydrated, setGridHydrated] = useState<boolean>(IS_JEST_ENV);
  useEffect(() => {
    if (IS_JEST_ENV) return;
    setGridHydrated(false);
    let cancelled = false;
    let rafId = 0;
    const flush = () => {
      if (!cancelled) setGridHydrated(true);
    };
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(flush);
    } else {
      flush();
    }
    return () => {
      cancelled = true;
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
    };
  }, [activeTab]);

  // Style-menu-only 2D / 3D playground state (isolated strictly to StyleStoreModal; never persisted to gameplay)
  const [renderMode, setRenderMode] = useState<'2d' | '3d'>('2d');
  const [threeDTrack, setThreeDTrack] = useState<ThreeDTrackId>('track_a');
  const [threeDClip, setThreeDClip] = useState<AxolotlClipId>('idle');
  const [threeDYaw, setThreeDYaw] = useState<number>(0);
  const [threeDPitch, setThreeDPitch] = useState<number>(0);
  const [threeDAutoSpin, setThreeDAutoSpin] = useState<boolean>(false);
  const [threeDShowSockets, setThreeDShowSockets] = useState<boolean>(false);

  const reactionSeqRef = useRef(0);
  const tapCountRef = useRef(0);
  const captionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wideCharScrollRef = useRef<ScrollView | null>(null);
  const wideCharScrollXRef = useRef(0);
  const wideCharContentWRef = useRef(0);
  const wideCharViewWRef = useRef(0);

  const padTop = Math.max(insets.top, 6);
  const padBottom = Math.max(insets.bottom, 6);
  const padLeft = Math.max(insets.left, 8);
  const padRight = Math.max(insets.right, 8);
  const availSheetH = Math.max(240, viewportH - padTop - padBottom - (isWide ? 16 : 0));
  const isMobilePortrait = !isWide && !isCompactLandscape;
  const mobileContentW = Math.max(272, Math.min(560, viewportW - padLeft - padRight) - 24);
  const mobileTabW = Math.floor((mobileContentW - 15) / 4);
  const mobileStageInnerW = Math.max(240, mobileContentW - 19);
  const mobilePoseChipW = Math.floor((mobileStageInnerW - 20) / 5);
  const compactHeroW = Math.min(316, Math.max(244, Math.round((viewportW - insets.left - insets.right - 28) * 0.42)));

  const charPillStride = isWide ? 112 : isMobilePortrait ? mobileTabW + 5 : 96;
  const defaultCharStripViewW = isWide
    ? Math.max(320, Math.min(1020, viewportW - padLeft - padRight) - 84)
    : isCompactLandscape
      ? Math.max(220, compactHeroW - 16)
      : mobileContentW;
  const charStripViewWRef = useRef(defaultCharStripViewW);
  const charStripScrollXRef = useRef(0);
  const [visibleCharRange, setVisibleCharRange] = useState(() =>
    computeVisibleCharRange(0, defaultCharStripViewW, charPillStride, CHARACTERS.length, isWide)
  );

  const updateVisibleCharRange = useCallback(
    (scrollX: number, viewW: number) => {
      const next = computeVisibleCharRange(
        scrollX,
        viewW,
        charPillStride,
        CHARACTERS.length,
        isWide
      );
      setVisibleCharRange(prev =>
        prev.start === next.start && prev.end === next.end ? prev : next
      );
    },
    [charPillStride, isWide]
  );

  const handleCharStripLayout = useCallback(
    (e: { nativeEvent: { layout: { width: number } } }) => {
      const width = e.nativeEvent.layout.width;
      if (width > 0) {
        wideCharViewWRef.current = width;
        if (Math.abs(width - charStripViewWRef.current) >= 4) {
          charStripViewWRef.current = width;
          updateVisibleCharRange(charStripScrollXRef.current, width);
        }
      }
    },
    [updateVisibleCharRange]
  );

  const handleCharStripScroll = useCallback(
    (e: { nativeEvent: { contentOffset: { x: number } } }) => {
      const x = e.nativeEvent.contentOffset.x;
      wideCharScrollXRef.current = x;
      charStripScrollXRef.current = x;
      updateVisibleCharRange(x, charStripViewWRef.current);
    },
    [updateVisibleCharRange]
  );

  // Clean up caption timer
  useEffect(() => {
    return () => {
      if (captionTimerRef.current) {
        clearTimeout(captionTimerRef.current);
        captionTimerRef.current = null;
      }
    };
  }, []);

  // Gentle shadowbox diorama reveal on modal open & character swap + volume-preserving cardstock equip pop
  const stagePopScaleY = useSharedValue(1);
  const shadowboxScale = useSharedValue(1);
  const shadowboxOpacity = useSharedValue(1);
  const standeeRevealY = useSharedValue(0);
  const standeeRevealScale = useSharedValue(1);

  useEffect(() => {
    if (!visible) return;
    cancelAnimation(shadowboxScale);
    cancelAnimation(shadowboxOpacity);
    cancelAnimation(standeeRevealY);
    cancelAnimation(standeeRevealScale);

    if (reducedMotion) {
      shadowboxScale.value = 1;
      standeeRevealY.value = 0;
      standeeRevealScale.value = 1;
      shadowboxOpacity.value = 0.7;
      shadowboxOpacity.value = withTiming(1, {
        duration: reducedMs(MS.quick),
        easing: EASE.ui,
        ...STAYS,
      });
      return;
    }

    shadowboxScale.value = 0.95;
    shadowboxOpacity.value = 0.72;
    standeeRevealY.value = 8;
    standeeRevealScale.value = 0.93;

    shadowboxScale.value = withTiming(1, { duration: MS.move, easing: EASE.enterSoft });
    shadowboxOpacity.value = withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS });
    standeeRevealY.value = withDelay(OVERLAP.primaryMs, withSpring(0, SPRING.settle));
    standeeRevealScale.value = withDelay(OVERLAP.primaryMs, withSpring(1, SPRING.settle));
  }, [visible, activeCharId, reducedMotion, shadowboxScale, shadowboxOpacity, standeeRevealY, standeeRevealScale]);

  useEffect(() => () => {
    cancelAnimation(stagePopScaleY);
    cancelAnimation(shadowboxScale);
    cancelAnimation(shadowboxOpacity);
    cancelAnimation(standeeRevealY);
    cancelAnimation(standeeRevealScale);
  }, [stagePopScaleY, shadowboxScale, shadowboxOpacity, standeeRevealY, standeeRevealScale]);

  const pulseStagePop = useCallback(() => {
    if (reducedMotion) return;
    cancelAnimation(stagePopScaleY);
    stagePopScaleY.value = withSequence(
      withTiming(SCALE.pop, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }),
      withTiming(SQUASH_TIER.ui.squashY, { duration: PHASE.uiGatherMs, easing: EASE.ui }),
      withSpring(1, SPRING.lively)
    );
  }, [reducedMotion, stagePopScaleY]);

  const shadowboxRevealStyle = useAnimatedStyle(() => ({
    opacity: shadowboxOpacity.value,
    transform: [{ scale: shadowboxScale.value }],
  }));

  const stagePopStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] };
    }
    const vol = volumeScale(stagePopScaleY.value, SQUASH_TIER.ui.conserve);
    return {
      transform: [
        { translateY: standeeRevealY.value },
        { scaleX: vol.scaleX * standeeRevealScale.value },
        { scaleY: vol.scaleY * standeeRevealScale.value },
      ],
    };
  });

  // Escape closes the modal cleanly on web
  useKeyboardNav({
    enabled: visible,
    priority: KEY_PRIORITY.MODAL,
    onCancel: onClose,
  });

  const flashCaption = useCallback((msg: string) => {
    setStageCaption(msg);
    if (captionTimerRef.current) clearTimeout(captionTimerRef.current);
    captionTimerRef.current = setTimeout(() => {
      captionTimerRef.current = null;
      setStageCaption('');
    }, 4000);
  }, []);

  const triggerReaction = useCallback((type: RigReactionType) => {
    reactionSeqRef.current += 1;
    setReaction({ type, id: reactionSeqRef.current });
  }, []);

  const activeCharacter = CHARACTERS_BY_ID[activeCharId] ?? CHARACTERS[0];
  const activeLoadout = loadouts[activeCharId];
  const equippedCount = countEquippedCosmetics(activeLoadout);
  const hasCustomStyle = hasCustomWardrobeStyle(activeLoadout);
  const activeEyeStyle: EyeStyleSelection = cleanEyeStyle(activeLoadout?.eyeStyle);

  const { equipped, colorOverrides } = useMemo(
    () => resolveLoadoutForRenderer(activeLoadout),
    [activeLoadout]
  );

  const isCosmeticSlotTab =
    activeTab === 'hat' ||
    activeTab === 'eyewear' ||
    activeTab === 'neck' ||
    activeTab === 'outfit' ||
    activeTab === 'cape' ||
    activeTab === 'prop';

  const newCountByTab = useMemo<Record<StoreTabId, number>>(() => {
    const counts: Record<StoreTabId, number> = {
      hat: 0,
      eyewear: 0,
      neck: 0,
      outfit: 0,
      cape: 0,
      prop: 0,
      eyes: 0,
      emotes: 0,
      emotions: 0,
    };
    for (const slot of COSMETIC_SLOTS) {
      for (const item of COSMETICS_BY_SLOT[slot]) {
        if (unseenAssets.has(cosmeticAssetKey(item.id))) {
          counts[slot] += 1;
        }
      }
    }
    for (const eye of EYE_STYLES) {
      if (unseenAssets.has(eyeAssetKey(eye.id))) {
        counts.eyes += 1;
      }
    }
    for (const emote of EMOTES) {
      if (unseenAssets.has(emoteAssetKey(emote.id))) {
        counts.emotes += 1;
      }
    }
    return counts;
  }, [unseenAssets]);

  const currentSlotItems: readonly CosmeticItemDef[] = useMemo(() => {
    if (!isCosmeticSlotTab) return [];
    const list = COSMETICS_BY_SLOT[activeTab] ?? [];
    return [...list].sort((a, b) => {
      const rank = (id: string) => {
        if (!isCosmeticUnlocked(id)) return 2;
        return unseenAssets.has(cosmeticAssetKey(id)) ? 0 : 1;
      };
      return rank(a.id) - rank(b.id);
    });
  }, [activeTab, isCosmeticSlotTab, isCosmeticUnlocked, unseenAssets]);

  const sortedEyeStyles = useMemo(() => {
    if (activeTab !== 'eyes') return EMPTY_EYE_STYLES;
    return [...EYE_STYLES].sort((a, b) => {
      const rank = (id: EyeStyleDef['id']) => {
        if (!isEyeStyleUnlocked(id)) return 2;
        return unseenAssets.has(eyeAssetKey(id)) ? 0 : 1;
      };
      return rank(a.id) - rank(b.id);
    });
  }, [activeTab, isEyeStyleUnlocked, unseenAssets]);

  const sortedEmotes = useMemo(() => {
    if (activeTab !== 'emotes') return EMPTY_EMOTES;
    return [...EMOTES].sort((a, b) => {
      const rank = (id: string) => {
        if (!isEmoteUnlocked(id)) return 2;
        return unseenAssets.has(emoteAssetKey(id)) ? 0 : 1;
      };
      return rank(a.id) - rank(b.id);
    });
  }, [activeTab, isEmoteUnlocked, unseenAssets]);

  const unlockedCount = unlockedAssets.size;

  const activeSlotEquippedItem = isCosmeticSlotTab
    ? activeLoadout?.[activeTab]
      ? COSMETICS_BY_ID[activeLoadout[activeTab]!] ?? null
      : null
    : null;

  const activeSlotSwatchOptions = useMemo(
    () => (activeSlotEquippedItem ? getCosmeticSwatchOptions(activeSlotEquippedItem) : []),
    [activeSlotEquippedItem]
  );

  const activeSlotSwatchId = isCosmeticSlotTab ? activeLoadout?.swatches?.[activeTab] ?? null : null;

  const filteredEmotions = useMemo(() => {
    if (activeTab !== 'emotions') return EMPTY_EMOTIONS;
    if (emotionFilter === 'all') return EMOTION_LIST;
    return EMOTION_LIST.filter((e) => e.category === emotionFilter);
  }, [activeTab, emotionFilter]);

  // Ref mirrors keep memoized pill/card callbacks stable across equip/tab/emotion changes.
  const activeCharIdRef = useRef(activeCharId);
  activeCharIdRef.current = activeCharId;
  const activeCharacterRef = useRef(activeCharacter);
  activeCharacterRef.current = activeCharacter;
  const activeLoadoutRef = useRef(activeLoadout);
  activeLoadoutRef.current = activeLoadout;
  const activeEyeStyleRef = useRef(activeEyeStyle);
  activeEyeStyleRef.current = activeEyeStyle;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const renderModeRef = useRef(renderMode);
  renderModeRef.current = renderMode;
  const rescuedFighterIdsRef = useRef(rescuedFighterIds);
  rescuedFighterIdsRef.current = rescuedFighterIds;
  const selectedEmotionRef = useRef(selectedEmotion);
  selectedEmotionRef.current = selectedEmotion;

  const handleSelectCharacter = useCallback(
    (charId: RigCharacterId) => {
      sfx('click');
      triggerHaptic('light');
      setActiveCharId(charId);
      setStoreCharacter(charId);
      setActiveEmote(null);
      setSelectedEmotion(null);
      setPreviewBare(false);
      if (renderModeRef.current === '3d') {
        setThreeDClip('idle');
      }
      if (activeTabRef.current === 'eyes') {
        setReaction(null);
        setPreferNeutralEyes(true);
      } else {
        setPreferNeutralEyes(false);
        triggerReaction('entrance');
      }
      const target = CHARACTERS_BY_ID[charId];
      if (renderModeRef.current === '3d') {
        flashCaption(target ? `3D ${target.name}` : '3D Preview');
      } else if (target && !rescuedFighterIdsRef.current.has(charId)) {
        flashCaption(`Previewing ${target.name} · Rescue in Adventure Mode`);
      } else {
        setStageCaption('');
      }
    },
    [setStoreCharacter, triggerReaction, flashCaption]
  );

  const handleEquipItem = useCallback(
    (slot: CosmeticSlot, item: CosmeticItemDef | null) => {
      const charId = activeCharIdRef.current;
      const curLoadout = activeLoadoutRef.current;
      const curRenderMode = renderModeRef.current;
      triggerHaptic('light');
      setPreferNeutralEyes(false);
      setPreviewBare(false);
      if (!item) {
        sfx('deselect');
        setLastEquippedPeelKey(`${slot}:none`);
        equipCosmetic(charId, slot, null);
        flashCaption(`Cleared ${slot}`);
        return;
      }
      if (!isCosmeticUnlocked(item.id)) {
        sfx('click');
        const hint = formatWardrobeUnlockHint(getWardrobeUnlockSource(cosmeticAssetKey(item.id)));
        flashCaption(`Locked · ${hint}`);
        return;
      }
      const alreadyWorn = curLoadout?.[slot] === item.id;
      if (alreadyWorn) {
        sfx('deselect');
        setLastEquippedPeelKey(`${slot}:none`);
        equipCosmetic(charId, slot, null);
        flashCaption(`Took off ${item.name}`);
        return;
      }
      sfx('confirm');
      setLastEquippedPeelKey(`${slot}:${item.id}`);
      equipCosmetic(charId, slot, item.id);
      pulseStagePop();
      if (item.previewEmotion) {
        setSelectedEmotion(item.previewEmotion);
      } else {
        setSelectedEmotion(null);
      }
      triggerReaction(slot === 'eyewear' ? 'cool' : 'powerup');
      if (curRenderMode === '3d') {
        flashCaption(`Equipped ${item.name} — 3D LIVE!`);
      } else {
        flashCaption(`Equipped ${item.name}`);
      }
    },
    [equipCosmetic, isCosmeticUnlocked, pulseStagePop, triggerReaction, flashCaption]
  );

  const handleSelectSwatch = useCallback(
    (slot: CosmeticSlot, swatchId: string | null, label: string) => {
      sfx('click');
      triggerHaptic('light');
      setSwatch(activeCharIdRef.current, slot, swatchId);
      pulseStagePop();
      flashCaption(`Colorway: ${label}`);
    },
    [setSwatch, pulseStagePop, flashCaption]
  );

  const handleSelectEyeStyle = useCallback(
    (selection: EyeStyleSelection, eyeDef?: EyeStyleDef) => {
      const charId = activeCharIdRef.current;
      const charDef = activeCharacterRef.current;
      const curRenderMode = renderModeRef.current;
      triggerHaptic('light');
      setActiveEmote(null);
      setSelectedEmotion(null);
      setReaction(null);
      setPreferNeutralEyes(true);
      if (selection === 'default' || activeEyeStyleRef.current === selection) {
        sfx(selection === 'default' ? 'click' : 'deselect');
        setLastEquippedPeelKey('eyes:default');
        setEyeStyle(charId, 'default');
        pulseStagePop();
        if (curRenderMode === '3d') {
          const defaultEyeLabel = EYE_STYLES_BY_ID[charDef.defaultEyeStyle]?.name ?? 'Signature';
          setThreeDClip('neutral');
          flashCaption(`3D Eyes: ${defaultEyeLabel}`);
        } else {
          flashCaption(`Signature eyes for ${charDef.name}`);
        }
        return;
      }
      if (!isEyeStyleUnlocked(selection)) {
        sfx('click');
        const hint = formatWardrobeUnlockHint(getWardrobeUnlockSource(eyeAssetKey(selection)));
        flashCaption(`Locked · ${hint}`);
        return;
      }
      sfx('confirm');
      setLastEquippedPeelKey(`eyes:${selection}`);
      setEyeStyle(charId, selection);
      pulseStagePop();
      if (curRenderMode === '3d') {
        setThreeDClip('neutral');
        flashCaption(`3D Eyes: ${eyeDef?.name ?? selection}`);
      } else {
        flashCaption(`Eyes: ${eyeDef?.name ?? selection}`);
      }
    },
    [isEyeStyleUnlocked, setEyeStyle, pulseStagePop, flashCaption]
  );

  const handlePlayEmote = useCallback(
    (emote: EmoteDef) => {
      const curRenderMode = renderModeRef.current;
      if (curRenderMode !== '3d' && !isEmoteUnlocked(emote.id)) {
        sfx('click');
        const hint = formatWardrobeUnlockHint(getWardrobeUnlockSource(emoteAssetKey(emote.id)));
        flashCaption(`Locked · ${hint}`);
        return;
      }
      sfx('rainbow');
      triggerHaptic('light');
      if (isEmoteUnlocked(emote.id)) {
        markAssetSeen(emoteAssetKey(emote.id));
      }
      setPreferNeutralEyes(false);
      setSelectedEmotion(null);
      setActiveEmote(emote);
      setEmotePlayId((n) => n + 1);
      if (curRenderMode === '3d') {
        const clipId: AxolotlClipId = isThreeDEmoteClipId(emote.id) ? emote.id : 'cheer';
        setThreeDClip(clipId);
        flashCaption(`3D Emote: ${emote.name}`);
      } else {
        flashCaption(`Emote: ${emote.name}`);
      }
    },
    [isEmoteUnlocked, markAssetSeen, flashCaption]
  );

  const handleStopEmote = useCallback(() => {
    sfx('deselect');
    setActiveEmote(null);
    if (renderModeRef.current === '3d') {
      setThreeDClip('idle');
    }
    flashCaption('Emote stopped');
  }, [flashCaption]);

  const handleToggleFavoriteEmote = useCallback(
    (emote: EmoteDef) => {
      if (!isEmoteUnlocked(emote.id)) {
        sfx('click');
        const hint = formatWardrobeUnlockHint(getWardrobeUnlockSource(emoteAssetKey(emote.id)));
        flashCaption(`Locked · ${hint}`);
        return;
      }
      sfx('click');
      const isFav = activeLoadoutRef.current?.favoriteEmoteId === emote.id;
      setFavoriteEmote(activeCharIdRef.current, isFav ? null : emote.id);
      flashCaption(isFav ? `Unpinned ${emote.name}` : `Pinned ${emote.name} as favorite!`);
    },
    [isEmoteUnlocked, setFavoriteEmote, flashCaption]
  );

  const handleSelectTab = useCallback((tabId: StoreTabId) => {
    sfx('click');
    setActiveTab(tabId);
    if (tabId === 'eyes') {
      setSelectedEmotion(null);
      setActiveEmote(null);
      setReaction(null);
      setPreferNeutralEyes(true);
    } else {
      setPreferNeutralEyes(false);
    }
  }, []);

  const handleSelectEmotion = useCallback(
    (meta: EmotionMetaItem) => {
      sfx('click');
      setPreferNeutralEyes(false);
      setActiveEmote(null);
      const isOn = selectedEmotionRef.current === meta.id;
      const nextEmotion = isOn ? null : meta.id;
      setSelectedEmotion(nextEmotion);
      if (renderModeRef.current === '3d') {
        setThreeDClip('idle');
        flashCaption(nextEmotion ? `3D Face: ${meta.label}` : '3D Auto Expression');
      }
    },
    [flashCaption]
  );

  const handleHeroTap = useCallback(() => {
    sfx('click');
    triggerHaptic('light');
    setPreferNeutralEyes(false);
    setActiveEmote(null);
    setSelectedEmotion(null);
    const next = TAP_REACTIONS[tapCountRef.current % TAP_REACTIONS.length];
    tapCountRef.current += 1;
    triggerReaction(next.type);
    pulseStagePop();
    flashCaption(next.label);
  }, [triggerReaction, pulseStagePop, flashCaption]);

  const supports3DPreview = Platform.OS === 'web';

  const handleSetRenderMode = useCallback(
    (nextMode: '2d' | '3d') => {
      if (nextMode === '3d' && !supports3DPreview) return;
      if (nextMode === renderMode) return;
      sfx('click');
      triggerHaptic('light');
      setRenderMode(nextMode);
      if (nextMode === '3d') {
        setThreeDYaw(0);
        setThreeDPitch(0);
        setThreeDAutoSpin(false);
        setStageCaption('');
      } else {
        // Clear any locked 3D-preview emote when returning to 2D so locked emotes never leak into 2D mode
        setActiveEmote((prev) => (prev && !isEmoteUnlocked(prev.id) ? null : prev));
        setStageCaption('');
      }
    },
    [supports3DPreview, renderMode, isEmoteUnlocked]
  );

  const handleSelect3DClip = useCallback(
    (clipId: AxolotlClipId) => {
      sfx('click');
      triggerHaptic('light');
      setSelectedEmotion(null);
      setThreeDClip(clipId);
      const matchingEmote = EMOTES.find((e) => e.id === clipId) ?? null;
      setActiveEmote(matchingEmote);
      const meta = ALL_THREE_D_CLIPS.find((c) => c.id === clipId);
      if (meta) flashCaption(meta.caption);
    },
    [flashCaption]
  );

  const handle3DTap = useCallback(() => {
    const idx = THREE_D_TAP_CYCLE.indexOf(threeDClip);
    const next = THREE_D_TAP_CYCLE[(idx + 1) % THREE_D_TAP_CYCLE.length];
    handleSelect3DClip(next);
  }, [threeDClip, handleSelect3DClip]);

  const handle3DOrbitChange = useCallback((nextYaw: number, nextPitch: number) => {
    setThreeDAutoSpin(false);
    setThreeDYaw(nextYaw);
    setThreeDPitch(nextPitch);
  }, []);

  const handleSurpriseMe = useCallback(() => {
    sfx('unlock');
    triggerHaptic('medium');
    setPreferNeutralEyes(false);
    setPreviewBare(false);
    const unlockedBySlot = {
      hat: COSMETICS_BY_SLOT.hat.filter((c) => isCosmeticUnlocked(c.id)),
      eyewear: COSMETICS_BY_SLOT.eyewear.filter((c) => isCosmeticUnlocked(c.id)),
      neck: COSMETICS_BY_SLOT.neck.filter((c) => isCosmeticUnlocked(c.id)),
      outfit: COSMETICS_BY_SLOT.outfit.filter((c) => isCosmeticUnlocked(c.id)),
      cape: COSMETICS_BY_SLOT.cape.filter((c) => isCosmeticUnlocked(c.id)),
      prop: COSMETICS_BY_SLOT.prop.filter((c) => isCosmeticUnlocked(c.id)),
    };
    const unlockedEmotes = EMOTES.filter((e) => isEmoteUnlocked(e.id));
    const unlockedEyes = EYE_STYLES.filter((e) => isEyeStyleUnlocked(e.id));
    const rolled = randomizeCharacter(activeCharId, {
      bySlot: unlockedBySlot,
      emotes: unlockedEmotes,
      eyeStyles: unlockedEyes,
    });
    setSelectedEmotion(null);
    const rolledEmote = getEmoteById(rolled.favoriteEmoteId);
    if (rolledEmote) {
      setActiveEmote(rolledEmote);
      setEmotePlayId((n) => n + 1);
      if (renderMode === '3d') {
        const clipId: AxolotlClipId = isThreeDEmoteClipId(rolledEmote.id) ? rolledEmote.id : 'cheer';
        setThreeDClip(clipId);
      }
    } else {
      setActiveEmote(null);
      if (renderMode === '3d') {
        setThreeDClip('idle');
      }
    }
    triggerReaction('ecstatic');
    pulseStagePop();
    flashCaption(`Surprise look for ${activeCharacter.name}!`);
  }, [
    activeCharId,
    activeCharacter.name,
    renderMode,
    isCosmeticUnlocked,
    isEmoteUnlocked,
    isEyeStyleUnlocked,
    randomizeCharacter,
    triggerReaction,
    pulseStagePop,
    flashCaption,
  ]);

  const handleReset = useCallback(() => {
    sfx('back');
    triggerHaptic('light');
    setPreferNeutralEyes(false);
    setPreviewBare(false);
    resetCharacter(activeCharId);
    setActiveEmote(null);
    setSelectedEmotion(null);
    if (renderMode === '3d') {
      setThreeDClip('idle');
    }
    triggerReaction('relief');
    flashCaption(`Reset ${activeCharacter.name} to natural look`);
  }, [activeCharId, activeCharacter.name, renderMode, resetCharacter, triggerReaction, flashCaption]);

  const heroSize = isWide ? 192 : isCompactLandscape ? 66 : isUltraNarrow ? 64 : 74;
  const thumbSize =
    activeTab === 'prop'
      ? isWide ? 68 : isUltraNarrow ? 50 : 58
      : isWide ? 82 : isUltraNarrow ? 64 : 76;
  const noneThumbSize = isWide ? 56 : isUltraNarrow ? 42 : 48;
  const eyeThumbSize = isWide ? 72 : 52;
  const gridCardWidth = isWide ? '31.5%' : isUltraNarrow ? '47.5%' : '31.1%';
  const charPortraitSize = isWide ? 34 : isUltraNarrow ? 18 : 22;
  const totalSlots = COSMETIC_SLOTS.length;
  const is3DMode = supports3DPreview && renderMode === '3d';
  const resetDisabled = !hasCustomStyle && !activeEmote && !selectedEmotion && !(is3DMode && threeDClip !== 'idle');
  const signatureEyeName = EYE_STYLES_BY_ID[activeCharacter.defaultEyeStyle]?.name ?? 'Signature';
  const stageBiome: BiomeId = FIGHTER_STAGE_BIOME[activeCharId] ?? 'meadow';
  const stageBackdropSky = BIOME_BACKDROP_SKY[stageBiome];
  const isArcticStage = stageBiome === 'peaks';
  // On the Eyes tab (or right after picking an eye style), force `'neutral'` so any lingering
  // equip/preview reaction never hides the chosen eyeStyle behind temporary stars or scowls!
  const heroEmotion: RigEmotionId | null =
    selectedEmotion ?? (preferNeutralEyes && !activeEmote ? 'neutral' : null);
  // Greet players on the Outfit/Hat tabs with cheerful open shiny eyes rather than squinting slits
  const stageEyeStyle: EyeStyleSelection =
    activeEyeStyle === 'default' &&
    !preferNeutralEyes &&
    activeTab !== 'eyes' &&
    activeCharacter.defaultEyeStyle === 'chill_lines'
      ? 'cozy_dots'
      : activeEyeStyle;
  const showQuickEmotionBar =
    is3DMode || activeTab === 'emotions' || (viewportW >= 600 && !isCompactLandscape);
  const active3DTrackMeta = THREE_D_TRACKS.find((t) => t.id === threeDTrack) ?? THREE_D_TRACKS[0];
  const threeDViewportSize = isWide ? 210 : isCompactLandscape ? 82 : isUltraNarrow ? 82 : 100;
  const mobileStageHeight = isCompactLandscape ? 92 : isUltraNarrow ? 98 : 114;

  const modeTogglePill = supports3DPreview ? (
    <View style={st.modeToggle} testID="style-store-render-mode-toggle">
      <TouchableOpacity
        testID="style-store-mode-2d"
        onPress={() => handleSetRenderMode('2d')}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ selected: !is3DMode }}
        accessibilityLabel="2D mode"
        style={[st.modeToggleBtn, !is3DMode && st.modeToggleBtnActive]}
      >
        <Text style={[st.modeToggleText, !is3DMode && st.modeToggleTextActive]}>2D</Text>
      </TouchableOpacity>
      <TouchableOpacity
        testID="style-store-mode-3d"
        onPress={() => handleSetRenderMode('3d')}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ selected: is3DMode }}
        accessibilityLabel="3D Toon preview mode"
        style={[st.modeToggleBtn, is3DMode && st.modeToggleBtn3DActive]}
      >
        <Text style={[st.modeToggleText, is3DMode && st.modeToggleText3DActive]}>3D</Text>
      </TouchableOpacity>
    </View>
  ) : null;

  const threeDAnimationStrip =
    showQuickEmotionBar && is3DMode ? (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={st.quickEmotionScroll}
        contentContainerStyle={st.threeDPoseRow}
        testID="style-store-3d-anim-bar"
      >
        {THREE_D_PRIMARY_POSE_IDS.map((p) => {
          const isOn = threeDClip === p.id && !selectedEmotion;
          return (
            <TouchableOpacity
              key={p.id}
              testID={`style-store-3d-clip-${p.id}`}
              onPress={() => handleSelect3DClip(p.id)}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              style={[
                st.threeDPoseChip,
                isMobilePortrait && { width: mobilePoseChipW },
                isOn && st.threeDClipChipActive,
              ]}
            >
              <Text style={[st.threeDPoseText, isOn && st.threeDPoseTextActive]} numberOfLines={1}>
                {p.label}
              </Text>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          testID="style-store-3d-spin"
          onPress={() => {
            sfx('click');
            setThreeDAutoSpin((v) => !v);
          }}
          hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
          style={[
            st.threeDPoseChip,
            isMobilePortrait && { width: mobilePoseChipW },
            threeDAutoSpin && st.threeDClipChipActive,
          ]}
        >
          <Text
            style={[st.threeDPoseText, threeDAutoSpin && st.threeDPoseTextActive]}
            numberOfLines={1}
          >
            {threeDAutoSpin ? 'Spinning' : 'Spin'}
          </Text>
        </TouchableOpacity>
        {THREE_D_SECONDARY_CLIPS.map((c) => {
          const isOn = threeDClip === c.id && !selectedEmotion;
          return (
            <TouchableOpacity
              key={c.id}
              testID={`style-store-3d-clip-${c.id}`}
              onPress={() => handleSelect3DClip(c.id)}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              style={[st.threeDPoseChip, isOn && st.threeDClipChipActive]}
            >
              <Text style={[st.threeDPoseText, isOn && st.threeDPoseTextActive]} numberOfLines={1}>
                {c.label}
              </Text>
            </TouchableOpacity>
          );
        })}
        {THREE_D_SECONDARY_EMOTES.map((c) => {
          const isOn = threeDClip === c.id;
          return (
            <TouchableOpacity
              key={c.id}
              testID={`style-store-3d-clip-${c.id}`}
              onPress={() => handleSelect3DClip(c.id)}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              style={[st.threeDPoseChip, isOn && st.threeDClipChipActive]}
            >
              <Text style={[st.threeDPoseText, isOn && st.threeDPoseTextActive]} numberOfLines={1}>
                {c.label}
              </Text>
            </TouchableOpacity>
          );
        })}
        {THREE_D_ANGLES.map((ang) => {
          const isOn = !threeDAutoSpin && threeDYaw === ang.yaw && threeDPitch === 0;
          return (
            <TouchableOpacity
              key={ang.label}
              testID={`style-store-3d-angle-${ang.yaw}`}
              onPress={() => {
                sfx('click');
                setThreeDAutoSpin(false);
                setThreeDYaw(ang.yaw);
                setThreeDPitch(0);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              style={[st.threeDPoseChip, isOn && st.threeDClipChipActive]}
            >
              <Text style={[st.threeDPoseText, isOn && st.threeDPoseTextActive]} numberOfLines={1}>
                {ang.label}
              </Text>
            </TouchableOpacity>
          );
        })}
        {__DEV__ && (
          <TouchableOpacity
            testID="style-store-3d-sockets"
            onPress={() => {
              sfx('click');
              setThreeDShowSockets((v) => !v);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
            style={[st.threeDPoseChip, threeDShowSockets && st.threeDClipChipActive]}
          >
            <Text
              style={[st.threeDPoseText, threeDShowSockets && st.threeDPoseTextActive]}
              numberOfLines={1}
            >
              Sockets
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    ) : null;

  const quickEmotionChips =
    showQuickEmotionBar && !is3DMode ? (
      <>
        <TouchableOpacity
          testID="style-store-emotion-auto"
          onPress={() => {
            sfx('click');
            setSelectedEmotion(null);
          }}
          style={[st.autoEmotionChip, selectedEmotion === null && st.autoEmotionChipActive]}
        >
          <Text
            style={[
              st.autoEmotionText,
              selectedEmotion === null && st.autoEmotionTextActive,
            ]}
          >
            Auto
          </Text>
        </TouchableOpacity>
        {equippedCount > 0 && (
          <TouchableOpacity
            testID="style-store-bare-toggle"
            onPress={() => {
              sfx('click');
              const next = !previewBare;
              setPreviewBare(next);
              flashCaption(next ? 'Bare-face preview (outfit saved)' : 'Showing full outfit');
            }}
            accessibilityRole="button"
            accessibilityLabel={previewBare ? 'Show equipped outfit' : 'Preview bare face'}
            style={[st.quickEmoChip, previewBare && st.quickEmoChipActive]}
          >
            <Text style={[st.quickEmoText, previewBare && st.quickEmoTextActive]}>
              {previewBare ? 'Show Outfit' : 'Bare Face'}
            </Text>
          </TouchableOpacity>
        )}
        {QUICK_EMOTION_IDS.map((emoId) => {
          const meta = EMOTION_META[emoId];
          const isOn = selectedEmotion === emoId;
          return (
            <TouchableOpacity
              key={emoId}
              testID={`style-store-quick-emotion-${emoId}`}
              onPress={() => {
                sfx('click');
                setPreferNeutralEyes(false);
                setActiveEmote(null);
                setSelectedEmotion(isOn ? null : emoId);
              }}
              style={[st.quickEmoChip, isOn && st.quickEmoChipActive]}
            >
              <Text style={[st.quickEmoText, isOn && st.quickEmoTextActive]}>
                {meta.shortLabel}
              </Text>
            </TouchableOpacity>
          );
        })}
      </>
    ) : null;

  const quickEmotionStrip =
    showQuickEmotionBar && !is3DMode ? (
      isWide ? (
        <View style={st.quickEmotionWrapGrid} testID="style-store-quick-emotions">
          {quickEmotionChips}
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={st.quickEmotionScroll}
          contentContainerStyle={st.quickEmotionRow}
          testID="style-store-quick-emotions"
        >
          {quickEmotionChips}
        </ScrollView>
      )
    ) : null;

  const characterPills = CHARACTERS.map((char, idx) => {
    const isSelected = char.id === activeCharId;
    const inViewportWindow =
      idx >= visibleCharRange.start && idx <= visibleCharRange.end;
    return (
      <StyleStoreCharPill
        key={char.id}
        char={char}
        loadout={loadouts[char.id]}
        isSelected={isSelected}
        isRescued={rescuedFighterIds.has(char.id)}
        isWide={isWide}
        isMobilePortrait={isMobilePortrait}
        mobileTabW={mobileTabW}
        isUltraNarrow={isUltraNarrow}
        charPortraitSize={charPortraitSize}
        renderPortrait={inViewportWindow || isSelected}
        onSelect={handleSelectCharacter}
      />
    );
  });

  const heroPanel = (
    <ScrollView
      scrollEnabled={isSideBySide}
      showsVerticalScrollIndicator={false}
      style={[
        st.heroCol,
        isWide && st.heroColWide,
        isCompactLandscape && [st.heroColCompactLandscape, { width: compactHeroW }],
      ]}
      contentContainerStyle={[
        st.heroColContent,
        isWide && st.heroColWideContent,
        isCompactLandscape && st.heroColCompactContent,
      ]}
    >
      {/* On mobile portrait & compact landscape, render folder-tab character switcher directly above hero stage;
          on tall wide desktop, the character folder strip spans full modal width above wideBody! */}
      {!isWide && (
        <View style={st.folderStripWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            onLayout={handleCharStripLayout}
            onScroll={handleCharStripScroll}
            scrollEventThrottle={32}
            style={st.charRowScroll}
            contentContainerStyle={st.charRow}
            testID="style-store-char-switcher"
          >
            {characterPills}
          </ScrollView>
          <View pointerEvents="none" style={st.folderGoldRule} />
        </View>
      )}

      {/* Unified Hero Live Animated Showcase Stage — NB3 stitched cream cardstock panel + recessed 3D Papercraft Shadowbox */}
      <View
        style={[
          st.stageCard,
          isWide ? st.stageCardWide : st.stageCardCompact,
          isCompactLandscape && st.stageCardCompactLandscape,
        ]}
        testID="style-store-hero-stage"
      >
        <NineSlicePlate
          source={NB3_HUB_ASSETS.cardCream}
          slice={NB3_HUB_SLICES.cardCream.slice}
          edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth}
        />
        {isWide && (
          <View style={st.stageHeaderRow}>
            <View style={st.stageTitleCol}>
              <Text style={st.stageCharName} numberOfLines={1}>
                {activeCharacter.name}
              </Text>
              <Text style={st.stageCharTag} numberOfLines={1}>
                {is3DMode
                  ? __DEV__
                    ? `${active3DTrackMeta.label} · 14 clips · 23 faces · 10 eyes`
                    : '3D Preview · 14 clips · 23 faces · 10 eyes'
                  : activeCharacter.tagline}
              </Text>
            </View>
            <View style={st.stageHeaderRight}>
              {modeTogglePill}
              <View style={st.stageWornPill}>
                <Text style={st.stageWornText}>
                  {equippedCount}/{totalSlots} WORN
                </Text>
              </View>
            </View>
          </View>
        )}

        <View style={isWide ? st.wideStageBody : st.mobileStageTop}>
          <Animated.View
            style={[
              st.shadowboxOuter,
              st.nb3ShadowboxHost,
              { backgroundColor: is3DMode ? '#DCEEF7' : stageBackdropSky },
              isWide
                ? st.shadowboxWide
                : isCompactLandscape
                  ? [st.shadowboxCompactLandscape, { height: mobileStageHeight }]
                  : isUltraNarrow
                    ? [st.shadowboxUltraNarrow, { height: mobileStageHeight }]
                    : [st.shadowboxMobile, { height: mobileStageHeight }],
              shadowboxRevealStyle,
            ]}
          >
            {/* Layer 0: NB3 Arctic Ice-Floe (Emperor Penguin / Ref 10) or Cozy Boutique Dressing-Room Diorama (ZERO baked character!) */}
            {is3DMode ? (
              <ThreeDTurntablePlinth />
            ) : isArcticStage ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
                <Image
                  source={NB3_HUB_ASSETS.wardrobeStageArctic}
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                  style={st.fullImg}
                />
              </View>
            ) : (
              <View pointerEvents="none" style={st.boutiqueWindowLayer}>
                <Image
                  source={NB3_HUB_ASSETS.wardrobeStageBoutique}
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                  style={st.fullImg}
                />
              </View>
            )}

            {/* Layer 1: Live Animated Fighter Standee or 3D Turntable Figurine */}
            {is3DMode ? (
              <View testID="style-store-hero-3d-stage" style={[st.stageInnerFill, st.stage3DPerch]}>
                <Style3DAxolotlPreview
                  characterId={activeCharId}
                  equipped={previewBare ? undefined : equipped}
                  colorOverrides={previewBare ? undefined : colorOverrides}
                  clip={threeDClip}
                  emotion={selectedEmotion}
                  eyeStyle={resolveEyeStyle(activeCharacter, stageEyeStyle)}
                  track={threeDTrack}
                  active={visible && appActive}
                  yawDeg={threeDYaw}
                  pitchDeg={threeDPitch}
                  autoSpin={threeDAutoSpin}
                  showSockets={threeDShowSockets}
                  size={threeDViewportSize}
                  onOrbitChange={handle3DOrbitChange}
                  onTap={handle3DTap}
                  onFallbackTo2D={() => setRenderMode('2d')}
                  testID="style-store-3d-axolotl"
                />
                {isWide && (
                  <TouchableOpacity
                    testID="style-store-3d-reset-orbit"
                    onPress={() => {
                      sfx('click');
                      setThreeDAutoSpin(false);
                      setThreeDYaw(0);
                      setThreeDPitch(0);
                    }}
                    activeOpacity={0.85}
                    style={st.orbitCornerPill}
                  >
                    <Text style={st.orbitCornerText}>
                      {threeDYaw === 0 && threeDPitch === 0 && !threeDAutoSpin
                        ? 'Drag 360° · Tap to animate'
                        : `Yaw ${threeDYaw}° · Tap to reset`}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <Pressable
                testID="style-store-hero-tap"
                onPress={handleHeroTap}
                accessibilityRole="button"
                accessibilityLabel={`Tap ${activeCharacter.name} to react`}
                style={[st.stageInnerFill, st.stageStandeeLift, WEB_POINTER]}
              >
                <Animated.View style={stagePopStyle}>
                  <PaperStandee
                    size={heroSize}
                    borderPx={2.6}
                    showStandeeBase
                    baseOffsetY={isWide ? -4 : -2}
                  >
                    <SkeletalRigRenderer
                      character={activeCharacter}
                      equipped={previewBare ? undefined : equipped}
                      colorOverrides={previewBare ? undefined : colorOverrides}
                      eyeStyle={stageEyeStyle}
                      size={heroSize}
                      emotion={heroEmotion}
                      mood="idle"
                      reaction={reaction}
                      emote={activeEmote}
                      emotePlayId={emotePlayId}
                      animate={visible && appActive}
                      showShadow={false}
                      testID="style-store-hero-rig"
                    />
                  </PaperStandee>
                </Animated.View>
              </Pressable>
            )}

            {/* Layer 2: NB3 3D Stepped Recessed Cardboard Shadowbox Frame Overlay */}
            <View pointerEvents="none" style={st.shadowboxFrameOverlay}>
              <Image
                source={NB3_HUB_ASSETS.wardrobeShadowboxFrame}
                resizeMode="stretch"
                accessibilityIgnoresInvertColors
                style={st.fullImg}
              />
            </View>
          </Animated.View>

          <View style={isWide ? st.wideStageControls : st.mobileStageSide}>
            {!isWide && (
              <View style={st.stageHeaderRow}>
                <View style={st.stageTitleCol}>
                  <Text
                    style={st.stageCharNameCompact}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.86}
                  >
                    {activeCharacter.name}
                  </Text>
                  <Text style={st.stageWornInline} numberOfLines={1}>
                    {`${equippedCount}/${totalSlots} WORN`}
                  </Text>
                </View>
                {modeTogglePill}
              </View>
            )}

            {((!is3DMode && selectedEmotion) || stageCaption.length > 0 || (isWide && !is3DMode && activeEmote)) && (
              <View style={st.captionRow}>
                {((!is3DMode && selectedEmotion) || stageCaption.length > 0) && (
                  <Text
                    style={isWide ? st.captionText : st.captionTextCompact}
                    numberOfLines={2}
                  >
                    {!is3DMode && selectedEmotion
                      ? `Face: ${EMOTION_META[selectedEmotion].label}`
                      : stageCaption}
                  </Text>
                )}
                {isWide && !is3DMode && activeEmote && (
                  <TouchableOpacity
                    testID="style-store-stop-emote"
                    onPress={handleStopEmote}
                    style={st.stopEmoteChip}
                  >
                    <Text style={st.stopEmoteText}>Stop Emote</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            <View style={isWide ? st.actionRow : st.actionRowCompact}>
              <TouchableOpacity
                testID="style-store-surprise"
                onPress={handleSurpriseMe}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Surprise outfit for ${activeCharacter.name}`}
                style={[st.surpriseBtnWrap, st.surpriseNb3Btn, isWide && st.surpriseNb3BtnWide]}
              >
                <NineSlicePlate
                  source={NB3_HUB_ASSETS.pillGold}
                  slice={NB3_HUB_SLICES.pillGold.slice}
                  edgeWidth={NB3_HUB_SLICES.pillGold.edgeWidth}
                />
                <CraftIcon name="dice" size={isWide ? 18 : 16} />
                <Text style={isWide ? st.surpriseBtnText : st.surpriseBtnTextCompact} numberOfLines={1}>
                  {isWide ? 'Surprise Me!' : 'Surprise'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="style-store-reset"
                onPress={handleReset}
                disabled={resetDisabled}
                activeOpacity={0.85}
                hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
                accessibilityRole="button"
                accessibilityLabel={`Reset ${activeCharacter.name} cosmetics`}
                style={[
                  st.resetIconBtn,
                  isWide && st.resetBtnWide,
                  resetDisabled && st.resetBtnDisabled,
                ]}
              >
                <NineSlicePlate
                  source={NB3_HUB_ASSETS.cardCream}
                  slice={NB3_HUB_SLICES.cardCream.slice}
                  edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth}
                />
                <CraftIcon name="recycle" size={17} />
                {isWide && <Text style={st.resetBtnText}>Reset</Text>}
              </TouchableOpacity>
            </View>

            {!isWide && activeEmote && (
              <TouchableOpacity
                testID="style-store-stop-emote"
                onPress={handleStopEmote}
                style={st.stopEmoteChip}
              >
                <Text style={st.stopEmoteText}>Stop Emote</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {showQuickEmotionBar && (
          <View style={isWide ? st.quickEmotionWrap : st.quickEmotionWrapCompact}>
            {isWide && (
              <View style={st.stripLabelRow}>
                <Text style={st.quickEmotionLabel}>
                  {is3DMode
                    ? __DEV__
                      ? `3D ANIMATIONS · ${active3DTrackMeta.label.toUpperCase()}`
                      : '3D ANIMATIONS'
                    : 'LIVE EMOTIONS'}
                </Text>
                {__DEV__ && is3DMode && THREE_D_TRACKS.length > 1 && (
                  <View style={st.trackSwitchRow}>
                    {THREE_D_TRACKS.map((tr) => (
                      <TouchableOpacity
                        key={tr.id}
                        testID={`style-store-3d-track-${tr.id}`}
                        onPress={() => {
                          sfx('click');
                          setThreeDTrack(tr.id);
                        }}
                        style={[st.trackMiniChip, threeDTrack === tr.id && st.trackMiniChipActive]}
                      >
                        <Text
                          style={[
                            st.trackMiniText,
                            threeDTrack === tr.id && st.trackMiniTextActive,
                          ]}
                        >
                          {tr.shortLabel}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            )}
            {is3DMode ? threeDAnimationStrip : quickEmotionStrip}
          </View>
        )}
      </View>
    </ScrollView>
  );

  const renderCategoryTab = (t: StoreTabMeta) => {
    const isOn = activeTab === t.id;
    const hasEquippedInSlot =
      t.id === 'eyes'
        ? activeEyeStyle !== 'default'
        : t.id !== 'emotes' && t.id !== 'emotions' && Boolean(activeLoadout?.[t.id]);
    const tabNewCount = newCountByTab[t.id] ?? 0;
    return (
      <StyleStoreCategoryTab
        key={t.id}
        tab={t}
        isOn={isOn}
        hasEquippedInSlot={hasEquippedInSlot}
        tabNewCount={tabNewCount}
        isWide={isWide}
        isMobilePortrait={isMobilePortrait}
        mobileTabW={mobileTabW}
        isUltraNarrow={isUltraNarrow}
        onSelectTab={handleSelectTab}
      />
    );
  };

  const catalogPanel = (
    <View style={[st.catalogCol, isWide && st.catalogColWide]}>
      {/* Single-Row Horizontally Scrollable Stitched Folder Category Tab Strip */}
      <View style={st.folderStripWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={st.tabBarScroll}
          contentContainerStyle={st.tabBarRow}
          testID="style-store-tabs"
        >
          <View style={st.tabGroupInline} testID="style-store-group-outfit">
            {OUTFIT_TABS.map(renderCategoryTab)}
          </View>
          <View style={st.tabGroupSep} />
          <View style={st.tabGroupInline} testID="style-store-group-style">
            {STYLE_TABS.map(renderCategoryTab)}
          </View>
        </ScrollView>
        <View pointerEvents="none" style={st.folderGoldRule} />
      </View>

      {/* NB3 Wooden Coat-Hanger / Brass-Pegged Color Swatch Tray */}
      {isCosmeticSlotTab &&
        activeSlotEquippedItem &&
        activeSlotSwatchOptions.length > 1 && (
          <View
            style={[st.swatchBar, !isWide && st.swatchBarCompact]}
            testID="style-store-swatch-bar"
          >
            <NineSlicePlate
              source={NB3_HUB_ASSETS.wardrobeSwatchTray}
              slice={NB3_HUB_SLICES.wardrobeSwatchTray.slice}
              edgeWidth={NB3_HUB_SLICES.wardrobeSwatchTray.edgeWidth}
            />
            <Text style={st.swatchBarLabel}>COLOR</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={st.swatchScroll}
              contentContainerStyle={st.swatchRow}
            >
              {activeSlotSwatchOptions.map((opt) => {
                const isSwOn = opt.isDefault
                  ? !activeSlotSwatchId || activeSlotSwatchId === opt.aliasSwatchId
                  : activeSlotSwatchId === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    testID={`style-store-swatch-${opt.key}`}
                    onPress={() => handleSelectSwatch(activeTab, opt.value, opt.name)}
                    hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSwOn }}
                    accessibilityLabel={`${opt.name} color`}
                    style={[st.swatchDotBtn, isSwOn && st.swatchDotBtnActive]}
                  >
                    <View
                      style={[st.swatchCircle, { backgroundColor: opt.colors.primary }]}
                    />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

      {/* Main Scrollable Catalog Grid */}
      <ScrollView
        style={st.gridScroll}
        contentContainerStyle={st.gridContent}
        showsVerticalScrollIndicator={false}
      >
        {isCosmeticSlotTab && (
          <View style={st.itemGrid} testID={`style-store-grid-${activeTab}`}>
            {/* None / Natural Clear Card */}
            <StyleStoreStickerCard
              testID="style-store-item-none"
              selected={!activeLoadout?.[activeTab]}
              animatePeel={lastEquippedPeelKey === `${activeTab}:none`}
              peelSign={-1}
              onPress={() => handleEquipItem(activeTab, null)}
              accessibilityLabel={`Remove ${activeTab}`}
              style={[
                st.itemCard,
                !isWide && st.itemCardCompact,
                { width: gridCardWidth },
                !activeLoadout?.[activeTab] && st.itemCardEquipped,
              ]}
            >
              <NineSlicePlate
                source={!activeLoadout?.[activeTab] ? NB3_HUB_ASSETS.cardEquipped : NB3_HUB_ASSETS.cardCream}
                slice={!activeLoadout?.[activeTab] ? NB3_HUB_SLICES.cardEquipped.slice : NB3_HUB_SLICES.cardCream.slice}
                edgeWidth={!activeLoadout?.[activeTab] ? NB3_HUB_SLICES.cardEquipped.edgeWidth : NB3_HUB_SLICES.cardCream.edgeWidth}
              />
              {!activeLoadout?.[activeTab] && (
                <EquippedBadgePop style={st.wornCornerCheck}>
                  <TealShieldBadge size={16} />
                </EquippedBadgePop>
              )}
              <View style={!isWide ? st.thumbStageCompact : undefined}>
                <View
                  style={[
                    st.noneThumbBadge,
                    { width: noneThumbSize, height: noneThumbSize, borderRadius: noneThumbSize / 2 },
                    !activeLoadout?.[activeTab] && st.noneThumbBadgeActive,
                  ]}
                >
                  {Svg && Circle && Path ? (
                    <Svg width={Math.round(noneThumbSize * 0.62)} height={Math.round(noneThumbSize * 0.62)} viewBox="0 0 24 24">
                      <Circle
                        cx={12}
                        cy={12}
                        r={9}
                        fill="none"
                        stroke={!activeLoadout?.[activeTab] ? PAPER.teal : '#6E6256'}
                        strokeWidth={2.4}
                      />
                      <Path
                        d="M6.2 17.8L17.8 6.2"
                        stroke={!activeLoadout?.[activeTab] ? PAPER.teal : '#6E6256'}
                        strokeWidth={2.4}
                        strokeLinecap="round"
                      />
                    </Svg>
                  ) : (
                    <Text style={st.noneFallbackGlyph}>/</Text>
                  )}
                </View>
              </View>
              <View style={st.itemLabelBlock}>
                <Text style={[st.itemName, !isWide && st.itemNameCompact]} numberOfLines={1}>
                  None
                </Text>
              </View>
              {isWide && (
                <Text style={st.itemTagline} numberOfLines={2}>
                  Natural look
                </Text>
              )}
            </StyleStoreStickerCard>

            {/* Cosmetics for this slot (NEW unlocked first, then unlocked, then locked with earn hints) */}
            {(gridHydrated ? currentSlotItems : currentSlotItems.slice(0, initialGridBatch)).map((item, itemIdx) => {
              const unlocked = isCosmeticUnlocked(item.id);
              const isNew = unlocked && isAssetNew(cosmeticAssetKey(item.id));
              const isEquipped = unlocked && activeLoadout?.[activeTab] === item.id;
              return (
                <StyleStoreCosmeticCard
                  key={item.id}
                  slot={activeTab}
                  item={item}
                  peelSign={itemIdx % 2 === 0 ? 1 : -1}
                  animatePeel={lastEquippedPeelKey === `${activeTab}:${item.id}`}
                  unlocked={unlocked}
                  isNew={isNew}
                  isEquipped={isEquipped}
                  activeSwatchId={isEquipped ? activeSlotSwatchId : null}
                  activeCharId={activeCharId}
                  isWide={isWide}
                  gridCardWidth={gridCardWidth}
                  thumbSize={thumbSize}
                  onEquip={handleEquipItem}
                />
              );
            })}
          </View>
        )}

        {/* Swappable Eye Styles Grid (100% Free — live face preview on active species!) */}
        {activeTab === 'eyes' && (
          <View style={st.itemGrid} testID="style-store-grid-eyes">
            {/* Species Default Signature Eyes */}
            <StyleStoreStickerCard
              testID="style-store-eye-default"
              selected={activeEyeStyle === 'default'}
              animatePeel={lastEquippedPeelKey === 'eyes:default'}
              peelSign={-1}
              onPress={() => handleSelectEyeStyle('default')}
              accessibilityLabel={`Default signature eyes (${signatureEyeName}), free`}
              style={[
                st.itemCard,
                !isWide && st.itemCardCompact,
                { width: gridCardWidth },
                activeEyeStyle === 'default' && st.itemCardEquipped,
              ]}
            >
              <NineSlicePlate
                source={activeEyeStyle === 'default' ? NB3_HUB_ASSETS.cardEquipped : NB3_HUB_ASSETS.cardCream}
                slice={activeEyeStyle === 'default' ? NB3_HUB_SLICES.cardEquipped.slice : NB3_HUB_SLICES.cardCream.slice}
                edgeWidth={activeEyeStyle === 'default' ? NB3_HUB_SLICES.cardEquipped.edgeWidth : NB3_HUB_SLICES.cardCream.edgeWidth}
              />
              {activeEyeStyle === 'default' && (
                <EquippedBadgePop style={st.wornCornerCheck}>
                  <CraftIcon name="check-badge" size={18} />
                </EquippedBadgePop>
              )}
              <View style={[st.eyeThumbFrame, { width: eyeThumbSize, height: eyeThumbSize }]}>
                <View style={st.eyeThumbZoom}>
                  <SkeletalRigRenderer
                    character={activeCharacter}
                    eyeStyle={activeCharacter.defaultEyeStyle}
                    emotion="neutral"
                    size={eyeThumbSize}
                    animate={false}
                    lightweight
                    closeup="face"
                    blinkStageOverride={0}
                  />
                </View>
              </View>
              <Text style={[st.itemName, !isWide && st.itemNameCompact]} numberOfLines={1}>
                Default
              </Text>
              {isWide && (
                <Text style={st.itemTagline} numberOfLines={2}>
                  Signature: {signatureEyeName}
                </Text>
              )}
            </StyleStoreStickerCard>

            {/* Mashimaro / Mochi Eye Styles (NEW unlocked first, then unlocked, then locked with earn hints) */}
            {(gridHydrated ? sortedEyeStyles : sortedEyeStyles.slice(0, initialGridBatch)).map((eye, eyeIdx) => {
              const unlocked = isEyeStyleUnlocked(eye.id);
              const isNew = unlocked && isAssetNew(eyeAssetKey(eye.id));
              const isSelected = unlocked && activeEyeStyle === eye.id;
              return (
                <StyleStoreEyeCard
                  key={eye.id}
                  eye={eye}
                  peelSign={eyeIdx % 2 === 0 ? 1 : -1}
                  animatePeel={lastEquippedPeelKey === `eyes:${eye.id}`}
                  unlocked={unlocked}
                  isNew={isNew}
                  isSelected={isSelected}
                  activeCharacter={activeCharacter}
                  isWide={isWide}
                  gridCardWidth={gridCardWidth}
                  eyeThumbSize={eyeThumbSize}
                  onSelectEye={handleSelectEyeStyle}
                />
              );
            })}
          </View>
        )}

        {activeTab === 'emotes' && (
          <View style={st.emoteList} testID="style-store-grid-emotes">
            {sortedEmotes.map((emote) => {
              const unlocked = isEmoteUnlocked(emote.id);
              const isNew = unlocked && isAssetNew(emoteAssetKey(emote.id));
              const isPlaying = activeEmote?.id === emote.id;
              const isFav = unlocked && activeLoadout?.favoriteEmoteId === emote.id;
              return (
                <StyleStoreEmoteCard
                  key={emote.id}
                  emote={emote}
                  unlocked={unlocked}
                  isNew={isNew}
                  isPlaying={isPlaying}
                  isFav={isFav}
                  onPlay={handlePlayEmote}
                  onToggleFav={handleToggleFavoriteEmote}
                />
              );
            })}
          </View>
        )}

        {activeTab === 'emotions' && (
          <View style={st.emotionTabWrap} testID="style-store-grid-emotions">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={st.emotionFilterRow}
            >
              {(['all', 'combat', 'feedback', 'celebration', 'ambient', 'playful'] as const).map(
                (cat) => {
                  const isOn = emotionFilter === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => {
                        sfx('click');
                        setEmotionFilter(cat);
                      }}
                      style={[st.filterPill, isOn && st.filterPillOn]}
                    >
                      <Text style={[st.filterPillText, isOn && st.filterPillTextOn]}>
                        {EMOTION_CATEGORY_LABELS[cat]}
                      </Text>
                    </TouchableOpacity>
                  );
                }
              )}
            </ScrollView>

            <View style={st.emotionGrid}>
              {filteredEmotions.map((meta) => (
                <StyleStoreEmotionCard
                  key={meta.id}
                  meta={meta}
                  isOn={selectedEmotion === meta.id}
                  isWide={isWide}
                  onSelect={handleSelectEmotion}
                />
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );

  return (
    <MotionModal
      visible={visible}
      interactive={visible}
      transparent
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          st.backdrop,
          {
            paddingTop: padTop,
            paddingBottom: padBottom,
            paddingLeft: padLeft,
            paddingRight: padRight,
          },
        ]}
      >
        <View
          testID="style-store-modal"
          style={[
            st.sheet,
            PAPER_SHADOW.lg,
            isWide
              ? { maxWidth: 1020, height: Math.min(availSheetH, 760) }
              : isCompactLandscape
                ? { maxWidth: 960, height: availSheetH }
                : { maxWidth: 560, height: Math.min(availSheetH, 860) },
          ]}
        >
          {/* Textured espresso-walnut craft paper backdrop (#3E3228) */}
          <PaperTextureLayer tone="walnut" opacity={0.92} borderRadius={RADIUS.sheet} />

          {/* NB3 Stitched Golden-Ochre Header Banner: [icon] STYLE + EARN BY PLAYING + crimson swallowtail NEW ribbon + round stitched close */}
          <View
            style={[
              st.header,
              !isWide && st.headerCompact,
              isCompactLandscape && st.headerCompactLandscape,
            ]}
          >
            <NineSlicePlate
              source={NB3_HUB_ASSETS.wardrobeHeaderGold}
              slice={NB3_HUB_SLICES.wardrobeHeaderGold.slice}
              edgeWidth={NB3_HUB_SLICES.wardrobeHeaderGold.edgeWidth}
            />
            <CraftIcon name="jester" size={isWide ? 28 : 25} />
            <View style={st.headerTitleRow}>
              <Text style={[st.headerTitle, !isWide && st.headerTitleCompact]}>
                STYLE
              </Text>
              {!isUltraNarrow && (
                <Text style={st.freeHeaderMeta} testID="style-store-free-banner" numberOfLines={1}>
                  EARN BY PLAYING
                </Text>
              )}
              <Text style={st.unlockCountText} testID="style-store-unlock-count" numberOfLines={1}>
                {`${unlockedCount}/${ALL_WARDROBE_ASSET_KEYS.length}`}
              </Text>
              {unseenCount > 0 && (
                <TouchableOpacity
                  testID="style-store-new-banner"
                  onPress={() => {
                    sfx('click');
                    const firstNewTab = STORE_TABS.find((t) => (newCountByTab[t.id] ?? 0) > 0);
                    if (firstNewTab) {
                      setActiveTab(firstNewTab.id);
                      if (firstNewTab.id === 'eyes') {
                        setSelectedEmotion(null);
                        setActiveEmote(null);
                        setReaction(null);
                        setPreferNeutralEyes(true);
                      } else {
                        setPreferNeutralEyes(false);
                      }
                    }
                  }}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`Jump to ${unseenCount} newly unlocked items`}
                  style={st.headerNewRibbonTouch}
                >
                  <View style={st.headerNewRibbonPlate}>
                    <NineSlicePlate
                      source={NB3_HUB_ASSETS.ribbonNewRed}
                      slice={NB3_HUB_SLICES.ribbonNewRed.slice}
                      edgeWidth={NB3_HUB_SLICES.ribbonNewRed.edgeWidth}
                    />
                    <Text style={st.headerNewPillText} numberOfLines={1}>
                      {`${unseenCount} NEW`}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity
              testID="style-store-close"
              onPress={() => {
                sfx('back');
                onClose();
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Close Style Store"
              style={[st.closeBtn, PAPER_SHADOW.sm, !isWide && st.closeBtnCompact]}
            >
              <View pointerEvents="none" style={st.closeBtnStitch} />
              {Svg && Path ? (
                <Svg width={isWide ? 14 : 12} height={isWide ? 14 : 12} viewBox="0 0 16 16">
                  <Path
                    d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5"
                    stroke={INK}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                  />
                </Svg>
              ) : (
                <Text style={st.closeFallbackGlyph}>X</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Smooth single-row scrollable Character Switcher Strip on Wide Desktop (scales cleanly to 14+ critters without crushing hero preview) */}
          {isWide && (
            <View style={st.wideCharBarWrap} testID="style-store-char-switcher">
              {CHARACTERS.length > 6 && (
                <TouchableOpacity
                  testID="style-store-char-scroll-left"
                  onPress={() => {
                    sfx('click');
                    const nextX = Math.max(0, wideCharScrollXRef.current - 280);
                    wideCharScrollXRef.current = nextX;
                    charStripScrollXRef.current = nextX;
                    updateVisibleCharRange(nextX, charStripViewWRef.current);
                    wideCharScrollRef.current?.scrollTo({ x: nextX, animated: !reducedMotion });
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Scroll fighters left"
                  style={st.wideCharNavBtn}
                >
                  <Text style={st.wideCharNavText}>‹</Text>
                </TouchableOpacity>
              )}
              <ScrollView
                ref={wideCharScrollRef}
                horizontal
                showsHorizontalScrollIndicator={Platform.OS === 'web'}
                onLayout={handleCharStripLayout}
                onContentSizeChange={w => {
                  wideCharContentWRef.current = w;
                }}
                onScroll={handleCharStripScroll}
                scrollEventThrottle={32}
                style={st.wideCharScroll}
                contentContainerStyle={[
                  st.wideCharBar,
                  CHARACTERS.length <= 6 && st.wideCharBarCentered,
                ]}
              >
                {characterPills}
              </ScrollView>
              {CHARACTERS.length > 6 && (
                <TouchableOpacity
                  testID="style-store-char-scroll-right"
                  onPress={() => {
                    sfx('click');
                    const maxScroll = Math.max(0, wideCharContentWRef.current - wideCharViewWRef.current);
                    const nextX =
                      wideCharContentWRef.current > 0 && wideCharViewWRef.current > 0
                        ? Math.min(maxScroll, wideCharScrollXRef.current + 280)
                        : wideCharScrollXRef.current + 280;
                    wideCharScrollXRef.current = nextX;
                    charStripScrollXRef.current = nextX;
                    updateVisibleCharRange(nextX, charStripViewWRef.current);
                    wideCharScrollRef.current?.scrollTo({ x: nextX, animated: !reducedMotion });
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Scroll fighters right"
                  style={st.wideCharNavBtn}
                >
                  <Text style={st.wideCharNavText}>›</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Unified Responsive Body — keeps heroPanel & catalogPanel mounted across orientation flips */}
          <View
            style={
              isWide
                ? st.wideBody
                : isCompactLandscape
                  ? st.compactLandscapeBody
                  : st.mobileBody
            }
          >
            {heroPanel}
            {catalogPanel}
          </View>
        </View>
      </View>
    </MotionModal>
  );
};

/** Global root host mounted inside `app/_layout.tsx` alongside `<WardrobeProvider hasGlobalHost>`. */
export const StyleStoreHost: React.FC = () => {
  const { isStoreOpen, storeCharacter, closeStyleStore } = useWardrobe();
  return (
    <StyleStoreModal
      visible={isStoreOpen}
      onClose={closeStyleStore}
      initialCharacter={storeCharacter}
    />
  );
};

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 18, 14, 0.76)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  sheet: {
    position: 'relative',
    width: '100%',
    backgroundColor: '#3E3228',
    borderRadius: RADIUS.sheet,
    borderWidth: 2,
    borderColor: '#665341',
    overflow: 'hidden',
  },
  fullImg: {
    width: '100%',
    height: '100%',
  },
  header: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  headerCompact: {
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  headerCompactLandscape: {
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  headerTitleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'nowrap',
  },
  headerTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: INK,
  },
  headerTitleCompact: {
    fontSize: 15.5,
    letterSpacing: 0.9,
  },
  freeHeaderMeta: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: INK,
    opacity: 0.72,
  },
  headerNewRibbonTouch: {
    flexShrink: 0,
  },
  headerNewRibbonPlate: {
    position: 'relative',
    minWidth: 52,
    height: 22,
    paddingLeft: 13,
    paddingRight: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    position: 'relative',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: PAPER.cream,
    borderWidth: 2,
    borderColor: PAPER.goldEdge,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  closeBtnCompact: {
    width: 30,
    height: 30,
    borderRadius: 15,
  },
  closeBtnStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  closeFallbackGlyph: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: INK,
  },
  noneThumbBadge: {
    backgroundColor: 'rgba(54, 41, 32, 0.06)',
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noneThumbBadgeActive: {
    backgroundColor: 'rgba(43, 122, 114, 0.12)',
    borderColor: 'rgba(255, 255, 255, 0.65)',
  },
  noneFallbackGlyph: {
    fontFamily: DISPLAY_FONT,
    fontSize: 18,
    fontWeight: '900',
    color: '#6E6256',
  },
  wideCharBarWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 0,
    borderBottomWidth: 2,
    borderBottomColor: PAPER.goldDark,
    flexShrink: 0,
  },
  wideCharScroll: {
    flex: 1,
    flexGrow: 1,
    minWidth: 0,
  },
  wideCharBar: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'flex-end',
    gap: 6,
    paddingHorizontal: 2,
    paddingTop: 8,
    paddingRight: 8,
  },
  wideCharBarCentered: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  wideCharNavBtn: {
    width: 28,
    height: 32,
    borderRadius: 14,
    marginBottom: 4,
    backgroundColor: PAPER.walnutSurface,
    borderWidth: 1.25,
    borderColor: PAPER.walnutBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  wideCharNavText: {
    fontSize: 18,
    lineHeight: 20,
    fontWeight: '900',
    color: PAPER.cream,
  },
  wideBody: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 10,
    minHeight: 0,
  },
  compactLandscapeBody: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    padding: 8,
    minHeight: 0,
  },
  mobileBody: {
    flex: 1,
    flexDirection: 'column',
    gap: 6,
    padding: 10,
    paddingTop: 6,
    minHeight: 0,
  },
  heroCol: {
    flexGrow: 0,
    flexShrink: 0,
  },
  heroColContent: {
    gap: 6,
  },
  heroColWide: {
    width: 384,
    height: '100%',
    flexGrow: 0,
    flexShrink: 0,
  },
  heroColWideContent: {
    flexGrow: 1,
    gap: 8,
  },
  heroColCompactLandscape: {
    height: '100%',
    flexGrow: 0,
    flexShrink: 0,
  },
  heroColCompactContent: {
    gap: 5,
    paddingBottom: 4,
  },
  folderStripWrap: {
    position: 'relative',
    flexShrink: 0,
  },
  folderGoldRule: {
    height: 2,
    backgroundColor: PAPER.goldDark,
    marginTop: -1,
    borderRadius: 1,
  },
  folderTabTexClip: {
    ...StyleSheet.absoluteFillObject,
    borderTopLeftRadius: 8.5,
    borderTopRightRadius: 8.5,
    overflow: 'hidden',
  },
  folderTabStitch: {
    position: 'absolute',
    top: 3,
    left: 3,
    right: 3,
    bottom: 1,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 0,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.25)',
  },
  folderTabStitchActive: {
    borderColor: 'rgba(116, 79, 14, 0.5)',
  },
  charRowScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  charRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
    paddingTop: 6,
    paddingRight: 4,
  },
  charPill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 4,
    paddingLeft: 7,
    paddingRight: 9,
    paddingVertical: 5,
    overflow: 'visible',
  },
  charPillCompact: {
    paddingLeft: 6,
    paddingRight: 7,
    paddingVertical: 5,
    gap: 4,
  },
  charPillWide: {
    paddingLeft: 9,
    paddingRight: 13,
    paddingVertical: 6,
    gap: 6,
  },
  charPillSelected: {
    paddingVertical: 6.5,
    zIndex: 2,
  },
  charPillUnrescued: {
    opacity: 0.9,
  },
  charPillOffscreenFallback: {
    backgroundColor: '#554434',
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
  },
  itemCardPressed: {
    transform: [{ translateY: 1.5 }, { scale: 0.96 }],
  },
  charPortraitWrap: {
    position: 'relative',
    flexShrink: 0,
  },
  charPortraitRing: {
    backgroundColor: PAPER.stickerWhite,
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  charPortraitRingUnrescued: {
    backgroundColor: '#9C8F7F',
    borderColor: '#6E6050',
  },
  charPortraitRingSelected: {
    backgroundColor: PAPER.stickerWhite,
    borderColor: PAPER.stickerWhite,
  },
  charLockIcon: {
    position: 'absolute',
    right: -4,
    bottom: -3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  charPillName: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 10.5,
    fontWeight: '800',
    color: PAPER.cream,
    maxWidth: 68,
  },
  charPillNameUltraNarrow: {
    fontSize: 9.5,
  },
  charPillNameUnrescued: {
    color: '#D7C9B8',
  },
  charPillNameWide: {
    fontSize: 12,
    maxWidth: undefined,
  },
  charPillNameSelected: {
    color: INK,
    fontWeight: '900',
  },
  charWornDot: {
    position: 'absolute',
    top: -7,
    right: -5,
    zIndex: 8,
    backgroundColor: PAPER.teal,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  charWornDotText: {
    fontSize: 9.5,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    color: COLORS.canvasWhite,
  },
  stageCard: {
    position: 'relative',
    padding: 13,
    gap: 8,
  },
  stageCardWide: {
    flex: 1,
    justifyContent: 'space-between',
  },
  stageCardCompact: {
    padding: 11,
    gap: 6,
  },
  stageCardCompactLandscape: {
    padding: 9,
    gap: 5,
  },
  wideStageBody: {
    flex: 1,
    gap: 8,
    justifyContent: 'space-between',
  },
  wideStageControls: {
    gap: 8,
  },
  mobileStageTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mobileStageSide: {
    flex: 1,
    minWidth: 0,
    gap: 7,
  },
  stageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  stageTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  stageCharName: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '900',
    color: INK,
  },
  stageCharNameCompact: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 14.2,
    letterSpacing: -0.2,
    fontWeight: '900',
    color: INK,
  },
  stageWornInline: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 10.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
  stageCharTag: {
    fontFamily: BODY_FONT,
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '600',
    color: PAPER.inkMuted,
  },
  stageWornPill: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 8,
    paddingVertical: 2,
    flexShrink: 0,
  },
  stageWornText: {
    fontSize: 10.5,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    color: INK,
  },
  shadowboxOuter: {
    flexShrink: 0,
  },
  nb3ShadowboxHost: {
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
  },
  boutiqueWindowLayer: {
    position: 'absolute',
    top: '11.5%',
    right: '11.5%',
    bottom: '11.5%',
    left: '11.5%',
  },
  shadowboxFrameOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5,
  },
  stageStandeeLift: {
    zIndex: 3,
    paddingTop: 6,
  },
  shadowboxWide: {
    flex: 1,
    minHeight: 224,
  },
  shadowboxMobile: {
    width: 118,
  },
  shadowboxCompactLandscape: {
    width: 96,
  },
  shadowboxUltraNarrow: {
    width: 102,
  },
  scenerySvgWrap: {
    ...StyleSheet.absoluteFillObject,
  },
  stageInnerFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage3DPerch: {
    paddingTop: 10,
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  captionText: {
    flex: 1,
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.tealSurface,
  },
  captionTextCompact: {
    flex: 1,
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '800',
    color: COLORS.tealSurface,
  },
  stopEmoteChip: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEE2E2',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.redSurface,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  stopEmoteText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: COLORS.redSurface,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionRowCompact: {
    flexDirection: 'row',
    gap: 6,
  },
  surpriseBtnWrap: {
    flex: 1,
  },
  surpriseNb3Btn: {
    position: 'relative',
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  surpriseNb3BtnWide: {
    minHeight: 44,
    paddingHorizontal: 16,
  },
  surpriseBtnText: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '900',
    letterSpacing: 0.3,
    color: INK,
  },
  surpriseBtnTextCompact: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '900',
    letterSpacing: 0.2,
    color: INK,
  },
  resetIconBtn: {
    position: 'relative',
    width: 38,
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  resetBtnWide: {
    width: undefined,
    height: undefined,
    minHeight: 44,
    paddingHorizontal: 14,
  },
  resetBtnDisabled: {
    opacity: 0.72,
  },
  resetBtnText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  quickEmotionWrap: {
    marginTop: 6,
    gap: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(56, 56, 56, 0.14)',
    paddingTop: 6,
  },
  quickEmotionWrapCompact: {
    marginTop: 5,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(92, 68, 44, 0.2)',
    paddingTop: 5,
  },
  quickEmotionScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  quickEmotionLabel: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    color: INK,
    opacity: 0.6,
  },
  autoEmotionChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.paperBeige,
  },
  autoEmotionChipActive: {
    backgroundColor: INK,
  },
  autoEmotionText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: INK,
  },
  autoEmotionTextActive: {
    color: COLORS.actionYellow,
  },
  quickEmotionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 1,
    paddingRight: 8,
  },
  quickEmotionWrapGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 1,
  },
  quickEmoChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.paperBeige,
  },
  quickEmoChipActive: {
    backgroundColor: COLORS.tealSurface,
  },
  quickEmoText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: INK,
  },
  quickEmoTextActive: {
    color: COLORS.canvasWhite,
  },
  catalogCol: {
    flex: 1,
    minHeight: 0,
    gap: 6,
  },
  catalogColWide: {
    flex: 1,
    gap: 8,
  },
  tabBarScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  tabBarRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
    paddingTop: 8,
    paddingRight: 4,
  },
  tabGroupInline: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
  },
  tabGroupSep: {
    width: 1,
    height: 18,
    marginBottom: 6,
    backgroundColor: 'rgba(255, 250, 238, 0.22)',
    marginHorizontal: 2,
  },
  tabNewPill: {
    position: 'absolute',
    top: -6,
    right: -2,
    zIndex: 8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: PAPER.crimson,
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    ...PAPER_SHADOW.sm,
  },
  tabNewPillText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  headerNewPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: '#FFFFFF',
  },
  itemCardNew: {
    backgroundColor: 'transparent',
  },
  itemCardTexClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 9.5,
    overflow: 'hidden',
  },
  newCornerRibbonWrap: {
    position: 'absolute',
    top: 3,
    right: -3,
    zIndex: 6,
  },
  newBookmarkHost: {
    position: 'relative',
    minWidth: 44,
    height: 19,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 10,
    paddingRight: 6,
    paddingBottom: 1.5,
  },
  newBookmarkText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 8.4,
    fontWeight: '900',
    letterSpacing: 0.45,
    color: '#FFFFFF',
  },
  mutedStarDot: {
    backgroundColor: '#7C7062',
  },
  lockedCornerPadlock: {
    position: 'absolute',
    top: 6,
    left: 6,
    zIndex: 4,
  },
  itemCardStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 8.5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(92, 68, 44, 0.24)',
  },
  itemCardStitchEquipped: {
    borderColor: 'rgba(41, 105, 106, 0.48)',
  },
  itemCardStitchLocked: {
    borderColor: 'rgba(88, 74, 56, 0.28)',
  },
  wornCornerCheck: {
    position: 'absolute',
    top: 5,
    right: 5,
    zIndex: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineNewPill: {
    backgroundColor: PAPER.crimson,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  inlineNewPillText: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: '#FFFFFF',
  },
  playingTag: {
    backgroundColor: PAPER.teal,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  playingTagText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: COLORS.canvasWhite,
  },
  thumbStageCompact: {
    height: 52,
    width: '100%',
    paddingTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  itemLabelBlock: {
    width: '100%',
    alignItems: 'center',
    gap: 1.5,
  },
  itemNameCompact: {
    fontSize: 9.4,
    lineHeight: 11.5,
    letterSpacing: -0.25,
  },
  tabBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 6,
    overflow: 'visible',
  },
  tabBtnCompact: {
    minHeight: 32,
    paddingHorizontal: 6,
    paddingVertical: 5,
    gap: 3,
  },
  tabBtnUltraNarrow: {
    paddingHorizontal: 4,
    gap: 2,
  },
  tabBtnActive: {
    paddingVertical: 6.5,
    zIndex: 2,
  },
  tabBtnText: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '800',
    color: PAPER.cream,
  },
  tabBtnTextCompact: {
    fontSize: 10.5,
  },
  tabBtnTextUltraNarrow: {
    fontSize: 9.5,
  },
  tabBtnTextActive: {
    color: INK,
    fontWeight: '900',
  },
  tabEquippedDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: COLORS.logicTeal,
  },
  swatchBar: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 6,
    gap: 8,
    flexShrink: 0,
  },
  swatchBarCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 5,
    gap: 7,
  },
  swatchScroll: {
    flex: 1,
    minWidth: 0,
  },
  swatchBarLabel: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 0,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: '#4B331C',
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  swatchDotBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  swatchDotBtnActive: {
    backgroundColor: 'rgba(255, 222, 0, 0.25)',
    borderWidth: 2,
    borderColor: COLORS.actionYellow,
  },
  swatchCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  gridScroll: {
    flex: 1,
    minHeight: 0,
  },
  gridContent: {
    paddingBottom: 12,
  },
  itemGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 2,
    paddingRight: 4,
  },
  itemCard: {
    position: 'relative',
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 5,
    overflow: 'visible',
  },
  itemCardCompact: {
    height: 108,
    paddingTop: 8,
    paddingBottom: 11,
    paddingHorizontal: 5,
    justifyContent: 'space-between',
    gap: 2,
  },
  itemCardEquipped: {
    backgroundColor: 'transparent',
  },
  itemCardLocked: {
    backgroundColor: 'transparent',
  },
  lockedThumbWrap: {
    opacity: 0.84,
  },
  itemNameLocked: {
    color: '#3A2E24',
  },
  lockedCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    maxWidth: '100%',
  },
  lockedHintInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    maxWidth: '100%',
  },
  lockedStarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0.5,
    flexShrink: 0,
  },
  lockedCaptionText: {
    fontFamily: BODY_FONT,
    flexShrink: 1,
    fontSize: 9.5,
    fontWeight: '800',
    color: '#5A4A38',
  },
  unlockCountText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: INK,
    opacity: 0.72,
    fontVariant: ['tabular-nums'],
  },
  eyeThumbFrame: {
    borderRadius: 10,
    backgroundColor: '#F3E9D8',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  eyeThumbZoom: {
    transform: [{ scale: 1.22 }, { translateY: 2 }],
  },
  itemName: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: INK,
    textAlign: 'center',
    width: '100%',
  },
  itemTagline: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    lineHeight: 13.5,
    color: INK,
    opacity: 0.72,
    textAlign: 'center',
    minHeight: 27,
  },
  emoteList: {
    gap: 8,
  },
  emoteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: 12,
    padding: 10,
    gap: 10,
  },
  emoteCardPlaying: {
    backgroundColor: '#FFFDF0',
    borderWidth: 2,
    borderColor: COLORS.logicTeal,
  },
  emoteCardMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emoteIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoteIconBoxPlaying: {
    backgroundColor: COLORS.actionYellow,
  },
  emoteTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  emoteTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  emoteName: {
    fontFamily: BODY_FONT,
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '800',
    color: INK,
  },
  emoteTagline: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    color: INK,
    opacity: 0.72,
  },
  favBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favBtnOn: {
    backgroundColor: INK,
  },
  emotionTabWrap: {
    gap: 8,
  },
  emotionFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.walnutSurface,
  },
  filterPillOn: {
    backgroundColor: COLORS.actionYellow,
  },
  filterPillText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  filterPillTextOn: {
    color: INK,
    fontWeight: '900',
  },
  emotionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  emotionCard: {
    position: 'relative',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: 12,
    padding: 10,
    gap: 4,
    alignItems: 'flex-start',
  },
  emotionCardActive: {
    backgroundColor: '#FFFDF0',
    borderWidth: 2,
    borderColor: COLORS.logicTeal,
  },
  emotionCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: '100%',
  },
  emotionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  emotionCardName: {
    fontFamily: BODY_FONT,
    flex: 1,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  emotionCardTrigger: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    lineHeight: 14,
    color: INK,
    opacity: 0.72,
  },
  stageHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  modeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E5D8BF',
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: '#C2AC8A',
    padding: 2,
    flexShrink: 0,
  },
  modeToggleBtn: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  modeToggleBtnActive: {
    backgroundColor: '#FFFDF8',
    borderWidth: 1,
    borderColor: '#C9B493',
    ...PAPER_SHADOW.sm,
  },
  modeToggleBtn3DActive: {
    backgroundColor: '#FFFDF8',
    borderWidth: 1,
    borderColor: '#C9B493',
    ...PAPER_SHADOW.sm,
  },
  modeToggleText: {
    fontSize: 10.5,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    color: '#85725C',
  },
  modeToggleTextActive: {
    color: PAPER.ink,
  },
  modeToggleText3DActive: {
    color: PAPER.ink,
  },
  orbitCornerPill: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(35, 26, 22, 0.78)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  orbitCornerText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  stripLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  trackSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  trackMiniChip: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  trackMiniChipActive: {
    backgroundColor: COLORS.tealSurface,
  },
  trackMiniText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: INK,
  },
  trackMiniTextActive: {
    color: COLORS.canvasWhite,
  },
  threeDPoseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 1,
    paddingRight: 4,
  },
  threeDPoseChip: {
    height: 26,
    paddingHorizontal: 8,
    borderRadius: 13,
    backgroundColor: '#EFE4CE',
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: '#C9B594',
    borderBottomColor: '#B19975',
    alignItems: 'center',
    justifyContent: 'center',
  },
  threeDClipChipActive: {
    backgroundColor: '#3A2B20',
    borderColor: '#241911',
    borderBottomColor: '#19110B',
  },
  threeDPoseText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: '#3A2B20',
  },
  threeDPoseTextActive: {
    color: '#FAF2E1',
  },
});

export default StyleStoreModal;
