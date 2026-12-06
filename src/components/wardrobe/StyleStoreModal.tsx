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
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useWardrobe } from '@/context/WardrobeContext';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { triggerHaptic } from '@/utils/haptics';
import { COLORS, RADIUS } from '@/utils/colors';
import { WEB_POINTER } from '@/utils/webStyle';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SPRING } from '@/utils/motion';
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
import { MOCHI_INK } from '@/rig/mannequin';
import {
  COSMETIC_SLOTS,
  type EyeStyleDef,
  type EyeStyleSelection,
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
}

const OUTFIT_TABS: readonly StoreTabMeta[] = [
  { id: 'hat', label: 'Hats', icon: 'delapouite/jester-hat' },
  { id: 'eyewear', label: 'Shades', icon: 'lorc/spectacles' },
  { id: 'neck', label: 'Neck', icon: 'lorc/gem-pendant' },
  { id: 'outfit', label: 'Outfits', icon: 'lorc/angel-outfit' },
  { id: 'cape', label: 'Capes', icon: 'lorc/angel-wings' },
  { id: 'prop', label: 'Props', icon: 'lorc/crystal-wand' },
];

const STYLE_TABS: readonly StoreTabMeta[] = [
  { id: 'eyes', label: 'Eyes', icon: 'delapouite/sparkles' },
  { id: 'emotes', label: 'Emotes', icon: 'delapouite/party-popper' },
  { id: 'emotions', label: 'Faces', icon: 'lorc/drama-masks' },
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

const INK = MOCHI_INK;

export interface StyleStoreModalProps {
  visible: boolean;
  onClose: () => void;
  /** Optional initial fighter to focus when opening */
  initialCharacter?: RigCharacterId | string;
}

export const StyleStoreModal: React.FC<StyleStoreModalProps> = ({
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
  const [stageCaption, setStageCaption] = useState<string>('Tap fighter to react!');

  // Style-menu-only 2D / 3D playground state (isolated strictly to StyleStoreModal; never persisted to gameplay)
  const [renderMode, setRenderMode] = useState<'2d' | '3d'>('2d');
  const [threeDTrack, setThreeDTrack] = useState<ThreeDTrackId>('track_a');
  const [threeDClip, setThreeDClip] = useState<AxolotlClipId>('idle');
  const [threeDYaw, setThreeDYaw] = useState<number>(0);
  const [threeDPitch, setThreeDPitch] = useState<number>(0);
  const [threeDAutoSpin, setThreeDAutoSpin] = useState<boolean>(false);
  const [threeDShowSockets, setThreeDShowSockets] = useState<boolean>(false);

  const wasVisibleRef = useRef(false);
  const reactionSeqRef = useRef(0);
  const tapCountRef = useRef(0);
  const captionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wideCharScrollRef = useRef<ScrollView | null>(null);
  const wideCharScrollXRef = useRef(0);

  // Sync initial character strictly on `visible` false -> true transition so in-modal
  // character switching NEVER snaps back when `initialCharacter` is passed statically!
  useEffect(() => {
    if (!visible) {
      wasVisibleRef.current = false;
      return;
    }
    if (!wasVisibleRef.current) {
      wasVisibleRef.current = true;
      const resolved = resolveRigCharacterId(initialCharacter) ?? storeCharacter ?? 'orange_tabby';
      setActiveCharId(resolved);
      setSelectedEmotion(null);
      setActiveEmote(null);
      setReaction(null);
      setPreferNeutralEyes(false);
      setPreviewBare(false);
      setRenderMode('2d');
      setThreeDClip('idle');
      setThreeDYaw(0);
      setThreeDPitch(0);
      setThreeDAutoSpin(false);
      setThreeDShowSockets(false);
      setStageCaption('100% free — tap to try on!');
    }
  }, [visible, initialCharacter, storeCharacter]);

  // Clean up caption timer
  useEffect(() => {
    return () => {
      if (captionTimerRef.current) {
        clearTimeout(captionTimerRef.current);
        captionTimerRef.current = null;
      }
    };
  }, []);

  // Subtle one-shot stage pop on cosmetic equip / surprise
  const stagePopScale = useSharedValue(1);
  useEffect(() => () => cancelAnimation(stagePopScale), [stagePopScale]);

  const pulseStagePop = useCallback(() => {
    if (reducedMotion) return;
    cancelAnimation(stagePopScale);
    stagePopScale.value = withSequence(
      withTiming(1.06, { duration: MS.feedback, easing: EASE.popSoft }),
      withSpring(1, SPRING.playful)
    );
  }, [reducedMotion, stagePopScale]);

  const stagePopStyle = useAnimatedStyle(() => ({
    transform: [{ scale: stagePopScale.value }],
  }));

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
      setStageCaption('Tap fighter to react!');
    }, 2400);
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

  const sortedEyeStyles = useMemo(
    () =>
      [...EYE_STYLES].sort((a, b) => {
        const rank = (id: EyeStyleDef['id']) => {
          if (!isEyeStyleUnlocked(id)) return 2;
          return unseenAssets.has(eyeAssetKey(id)) ? 0 : 1;
        };
        return rank(a.id) - rank(b.id);
      }),
    [isEyeStyleUnlocked, unseenAssets]
  );

  const sortedEmotes = useMemo(
    () =>
      [...EMOTES].sort((a, b) => {
        const rank = (id: string) => {
          if (!isEmoteUnlocked(id)) return 2;
          return unseenAssets.has(emoteAssetKey(id)) ? 0 : 1;
        };
        return rank(a.id) - rank(b.id);
      }),
    [isEmoteUnlocked, unseenAssets]
  );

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
    if (emotionFilter === 'all') return EMOTION_LIST;
    return EMOTION_LIST.filter((e) => e.category === emotionFilter);
  }, [emotionFilter]);

  const handleSelectCharacter = useCallback(
    (charId: RigCharacterId) => {
      sfx('click');
      triggerHaptic('light');
      setActiveCharId(charId);
      setStoreCharacter(charId);
      setActiveEmote(null);
      setSelectedEmotion(null);
      setPreviewBare(false);
      if (activeTab === 'eyes') {
        setReaction(null);
        setPreferNeutralEyes(true);
      } else {
        setPreferNeutralEyes(false);
        triggerReaction('entrance');
      }
      const target = CHARACTERS_BY_ID[charId];
      if (renderMode === '3d') {
        flashCaption(
          target ? `3D ${target.name} · Drag to orbit or tap!` : '3D Track A · Drag to orbit or tap!'
        );
      } else if (target) {
        flashCaption(`Styling ${target.name}`);
      }
    },
    [activeTab, renderMode, setStoreCharacter, triggerReaction, flashCaption]
  );

  const handleEquipItem = useCallback(
    (slot: CosmeticSlot, item: CosmeticItemDef | null) => {
      triggerHaptic('light');
      setPreferNeutralEyes(false);
      setPreviewBare(false);
      if (!item) {
        sfx('deselect');
        equipCosmetic(activeCharId, slot, null);
        flashCaption(`Cleared ${slot}`);
        return;
      }
      if (!isCosmeticUnlocked(item.id)) {
        sfx('click');
        const hint = formatWardrobeUnlockHint(getWardrobeUnlockSource(cosmeticAssetKey(item.id)));
        flashCaption(`Locked · ${hint}`);
        return;
      }
      const alreadyWorn = activeLoadout?.[slot] === item.id;
      if (alreadyWorn) {
        sfx('deselect');
        equipCosmetic(activeCharId, slot, null);
        flashCaption(`Took off ${item.name}`);
        return;
      }
      sfx('confirm');
      equipCosmetic(activeCharId, slot, item.id);
      pulseStagePop();
      if (item.previewEmotion) {
        setSelectedEmotion(item.previewEmotion);
      } else {
        setSelectedEmotion(null);
      }
      triggerReaction(slot === 'eyewear' ? 'cool' : 'powerup');
      if (renderMode === '3d') {
        flashCaption(`Equipped ${item.name} — 3D LIVE!`);
      } else {
        flashCaption(`Equipped ${item.name} — FREE!`);
      }
    },
    [activeCharId, activeLoadout, equipCosmetic, isCosmeticUnlocked, pulseStagePop, triggerReaction, renderMode, flashCaption]
  );

  const handleSelectSwatch = useCallback(
    (slot: CosmeticSlot, swatchId: string | null, label: string) => {
      sfx('click');
      triggerHaptic('light');
      setSwatch(activeCharId, slot, swatchId);
      pulseStagePop();
      flashCaption(`Colorway: ${label}`);
    },
    [activeCharId, setSwatch, pulseStagePop, flashCaption]
  );

  const handleSelectEyeStyle = useCallback(
    (selection: EyeStyleSelection, eyeDef?: EyeStyleDef) => {
      triggerHaptic('light');
      setActiveEmote(null);
      setSelectedEmotion(null);
      setReaction(null);
      setPreferNeutralEyes(true);
      if (selection === 'default' || activeEyeStyle === selection) {
        sfx(selection === 'default' ? 'click' : 'deselect');
        setEyeStyle(activeCharId, 'default');
        pulseStagePop();
        if (renderMode === '3d') {
          const defaultEyeLabel = EYE_STYLES_BY_ID[activeCharacter.defaultEyeStyle]?.name ?? 'Signature';
          setThreeDClip('neutral');
          flashCaption(`3D Eyes: ${defaultEyeLabel}`);
        } else {
          flashCaption(`Signature eyes for ${activeCharacter.name}`);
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
      setEyeStyle(activeCharId, selection);
      pulseStagePop();
      if (renderMode === '3d') {
        setThreeDClip('neutral');
        flashCaption(`3D Eyes: ${eyeDef?.name ?? selection}`);
      } else {
        flashCaption(`Eyes: ${eyeDef?.name ?? selection} — FREE!`);
      }
    },
    [activeCharId, activeCharacter.defaultEyeStyle, activeCharacter.name, activeEyeStyle, isEyeStyleUnlocked, setEyeStyle, pulseStagePop, renderMode, flashCaption]
  );

  const handlePlayEmote = useCallback(
    (emote: EmoteDef) => {
      if (renderMode !== '3d' && !isEmoteUnlocked(emote.id)) {
        sfx('click');
        const hint = formatWardrobeUnlockHint(getWardrobeUnlockSource(emoteAssetKey(emote.id)));
        flashCaption(`Locked · ${hint}`);
        return;
      }
      sfx('rainbow');
      triggerHaptic('light');
      markAssetSeen(emoteAssetKey(emote.id));
      setPreferNeutralEyes(false);
      setSelectedEmotion(null);
      setActiveEmote(emote);
      setEmotePlayId((n) => n + 1);
      if (renderMode === '3d') {
        const clipId: AxolotlClipId = isThreeDEmoteClipId(emote.id) ? emote.id : 'cheer';
        setThreeDClip(clipId);
        flashCaption(`3D Emote: ${emote.name}`);
      } else {
        flashCaption(`Emote: ${emote.name}`);
      }
    },
    [renderMode, isEmoteUnlocked, markAssetSeen, flashCaption]
  );

  const handleStopEmote = useCallback(() => {
    sfx('deselect');
    setActiveEmote(null);
    if (renderMode === '3d') {
      setThreeDClip('idle');
    }
    flashCaption('Emote stopped');
  }, [renderMode, flashCaption]);

  const handleToggleFavoriteEmote = useCallback(
    (emote: EmoteDef) => {
      if (!isEmoteUnlocked(emote.id)) {
        sfx('click');
        const hint = formatWardrobeUnlockHint(getWardrobeUnlockSource(emoteAssetKey(emote.id)));
        flashCaption(`Locked · ${hint}`);
        return;
      }
      sfx('click');
      const isFav = activeLoadout?.favoriteEmoteId === emote.id;
      setFavoriteEmote(activeCharId, isFav ? null : emote.id);
      flashCaption(isFav ? `Unpinned ${emote.name}` : `Pinned ${emote.name} as favorite!`);
    },
    [activeCharId, activeLoadout?.favoriteEmoteId, isEmoteUnlocked, setFavoriteEmote, flashCaption]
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
        flashCaption(`3D ${activeCharacter.name} · Drag to orbit or play animations!`);
      } else {
        flashCaption('Back to 2D SVG Style Store');
      }
    },
    [supports3DPreview, renderMode, activeCharacter.name, flashCaption]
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
    } else {
      setActiveEmote(null);
    }
    triggerReaction('ecstatic');
    pulseStagePop();
    flashCaption(`Surprise look for ${activeCharacter.name}!`);
  }, [
    activeCharId,
    activeCharacter.name,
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
    triggerReaction('relief');
    flashCaption(`Reset ${activeCharacter.name} to natural look`);
  }, [activeCharId, activeCharacter.name, resetCharacter, triggerReaction, flashCaption]);

  if (!visible) return null;

  const heroSize = isWide ? 228 : isCompactLandscape ? 88 : isUltraNarrow ? 86 : 102;
  const compactHeroW = Math.min(316, Math.max(244, Math.round((viewportW - insets.left - insets.right - 28) * 0.42)));
  const thumbSize = isWide ? 54 : 44;
  const eyeThumbSize = isWide ? 64 : 48;
  const gridCardWidth = isWide ? '31.5%' : isUltraNarrow ? '47.5%' : '31.2%';
  const charPortraitSize = isWide ? 34 : 26;
  const totalSlots = COSMETIC_SLOTS.length;
  const resetDisabled = !hasCustomStyle && !activeEmote && !selectedEmotion;
  const signatureEyeName = EYE_STYLES_BY_ID[activeCharacter.defaultEyeStyle]?.name ?? 'Signature';
  // On the Eyes tab (or right after picking an eye style), force `'neutral'` so any lingering
  // equip/preview reaction never hides the chosen eyeStyle behind temporary stars or scowls!
  const heroEmotion: RigEmotionId | null =
    selectedEmotion ?? (preferNeutralEyes && !activeEmote ? 'neutral' : null);
  const is3DMode = supports3DPreview && renderMode === '3d';
  const active3DTrackMeta = THREE_D_TRACKS.find((t) => t.id === threeDTrack) ?? THREE_D_TRACKS[0];
  const threeDViewportSize = isWide ? 236 : isCompactLandscape ? 88 : isUltraNarrow ? 88 : 104;

  const modeTogglePill = supports3DPreview ? (
    <View style={st.modeToggle} testID="style-store-render-mode-toggle">
      <TouchableOpacity
        testID="style-store-mode-2d"
        onPress={() => handleSetRenderMode('2d')}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ selected: !is3DMode }}
        accessibilityLabel="2D SVG mode"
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
        <Text style={[st.modeToggleText, is3DMode && st.modeToggleTextActive]}>3D</Text>
      </TouchableOpacity>
    </View>
  ) : null;

  const threeDAnimationStrip = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={st.quickEmotionScroll}
      contentContainerStyle={st.quickEmotionRow}
      testID="style-store-3d-anim-bar"
    >
      {THREE_D_CLIPS.map((c) => {
        const isOn = threeDClip === c.id && !selectedEmotion;
        return (
          <TouchableOpacity
            key={c.id}
            testID={`style-store-3d-clip-${c.id}`}
            onPress={() => handleSelect3DClip(c.id)}
            style={[st.quickEmoChip, isOn && st.threeDClipChipActive]}
          >
            <Text style={[st.quickEmoText, isOn && st.quickEmoTextActive]}>{c.label}</Text>
          </TouchableOpacity>
        );
      })}
      {THREE_D_EMOTE_CLIPS.map((c) => {
        const isOn = threeDClip === c.id;
        return (
          <TouchableOpacity
            key={c.id}
            testID={`style-store-3d-clip-${c.id}`}
            onPress={() => handleSelect3DClip(c.id)}
            style={[st.quickEmoChip, isOn && st.threeDClipChipActive]}
          >
            <Text style={[st.quickEmoText, isOn && st.quickEmoTextActive]}>{c.label}</Text>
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
            style={[st.quickEmoChip, isOn && st.quickEmoChipActive]}
          >
            <Text style={[st.quickEmoText, isOn && st.quickEmoTextActive]}>{ang.label}</Text>
          </TouchableOpacity>
        );
      })}
      <TouchableOpacity
        testID="style-store-3d-spin"
        onPress={() => {
          sfx('click');
          setThreeDAutoSpin((v) => !v);
        }}
        style={[st.quickEmoChip, threeDAutoSpin && st.quickEmoChipActive]}
      >
        <Text style={[st.quickEmoText, threeDAutoSpin && st.quickEmoTextActive]}>
          {threeDAutoSpin ? 'Spinning' : 'Spin'}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        testID="style-store-3d-sockets"
        onPress={() => {
          sfx('click');
          setThreeDShowSockets((v) => !v);
        }}
        style={[st.quickEmoChip, threeDShowSockets && st.quickEmoChipActive]}
      >
        <Text style={[st.quickEmoText, threeDShowSockets && st.quickEmoTextActive]}>
          Sockets
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );

  const quickEmotionStrip = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={st.quickEmotionScroll}
      contentContainerStyle={st.quickEmotionRow}
    >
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
    </ScrollView>
  );

  const characterPills = CHARACTERS.map((char) => {
    const isSelected = char.id === activeCharId;
    const charLoadout = loadouts[char.id];
    const charResolved = resolveLoadoutForRenderer(charLoadout);
    const wornCount = countEquippedCosmetics(charLoadout);
    return (
      <TouchableOpacity
        key={char.id}
        testID={`style-store-char-${char.id}`}
        onPress={() => handleSelectCharacter(char.id)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        accessibilityLabel={`Switch to ${char.name}${wornCount > 0 ? `, ${wornCount} cosmetics equipped` : ''}`}
        style={[
          st.charPill,
          isWide ? st.charPillWide : st.charPillCompact,
          isSelected && st.charPillSelected,
        ]}
      >
        <View
          style={[
            st.charPortraitRing,
            {
              width: charPortraitSize,
              height: charPortraitSize,
              borderRadius: charPortraitSize / 2,
            },
            isSelected && st.charPortraitRingSelected,
          ]}
        >
          <SkeletalRigRenderer
            character={char}
            equipped={charResolved.equipped}
            colorOverrides={charResolved.colorOverrides}
            eyeStyle={charResolved.eyeStyle}
            size={charPortraitSize}
            animate={false}
            lightweight
            closeup="face"
          />
        </View>
        <Text
          style={[
            st.charPillName,
            isWide && st.charPillNameWide,
            isSelected && st.charPillNameSelected,
          ]}
          numberOfLines={1}
        >
          {char.name.replace('Orange ', '').replace('Emperor ', '')}
        </Text>
        {wornCount > 0 && (
          <View style={st.charWornDot}>
            <Text style={st.charWornDotText}>{wornCount}</Text>
          </View>
        )}
      </TouchableOpacity>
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
      {/* On mobile portrait & compact landscape, render compact horizontal character switcher directly above hero stage;
          on tall wide desktop, the 6-character strip spans full modal width above wideBody! */}
      {!isWide && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={st.charRowScroll}
          contentContainerStyle={st.charRow}
          testID="style-store-char-switcher"
        >
          {characterPills}
        </ScrollView>
      )}

      {/* Unified Hero Live Animated Showcase Stage — stays stably mounted across portrait/landscape/desktop flips */}
      <View
        style={[
          st.stageCard,
          isWide ? st.stageCardWide : st.stageCardCompact,
          isCompactLandscape && st.stageCardCompactLandscape,
        ]}
        testID="style-store-hero-stage"
      >
        {isWide && (
          <View style={st.stageHeaderRow}>
            <View style={st.stageTitleCol}>
              <Text style={st.stageCharName} numberOfLines={1}>
                {activeCharacter.name}
              </Text>
              <Text style={st.stageCharTag} numberOfLines={1}>
                {is3DMode
                  ? `${active3DTrackMeta.label} · 14 clips · 23 faces · 10 eyes`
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
          {is3DMode ? (
            <View
              testID="style-store-hero-3d-stage"
              style={[
                st.stageSpotlight,
                st.stageSpotlight3D,
                isWide
                  ? st.stageSpotlightWide
                  : isCompactLandscape
                    ? st.stageSpotlightCompactLandscape
                    : isUltraNarrow
                      ? st.stageSpotlightUltraNarrow
                      : st.stageSpotlightMobile,
              ]}
            >
              <Style3DAxolotlPreview
                characterId={activeCharId}
                equipped={previewBare ? undefined : equipped}
                colorOverrides={previewBare ? undefined : colorOverrides}
                clip={threeDClip}
                emotion={selectedEmotion}
                eyeStyle={resolveEyeStyle(activeCharacter, activeEyeStyle)}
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
              style={[
                st.stageSpotlight,
                isWide
                  ? st.stageSpotlightWide
                  : isCompactLandscape
                    ? st.stageSpotlightCompactLandscape
                    : isUltraNarrow
                      ? st.stageSpotlightUltraNarrow
                      : st.stageSpotlightMobile,
                WEB_POINTER,
              ]}
            >
              <View
                style={isWide ? st.stageFloorHalo : st.stageFloorHaloCompact}
                pointerEvents="none"
              />
              <Animated.View style={stagePopStyle}>
                <SkeletalRigRenderer
                  character={activeCharacter}
                  equipped={previewBare ? undefined : equipped}
                  colorOverrides={previewBare ? undefined : colorOverrides}
                  eyeStyle={activeEyeStyle}
                  size={heroSize}
                  emotion={heroEmotion}
                  mood="idle"
                  reaction={reaction}
                  emote={activeEmote}
                  emotePlayId={emotePlayId}
                  animate={visible && appActive}
                  showShadow
                  testID="style-store-hero-rig"
                />
              </Animated.View>
            </Pressable>
          )}

          <View style={isWide ? st.wideStageControls : st.mobileStageSide}>
            {!isWide && (
              <View style={st.stageHeaderRow}>
                <Text style={st.stageCharNameCompact} numberOfLines={1}>
                  {activeCharacter.name}
                </Text>
                <View style={st.stageWornPill}>
                  <Text style={st.stageWornText}>
                    {equippedCount}/{totalSlots} WORN
                  </Text>
                </View>
              </View>
            )}

            <View style={isWide ? st.captionRow : st.mobileModeRow}>
              {!isWide && modeTogglePill}
              <Text
                style={isWide ? st.captionText : st.captionTextCompact}
                numberOfLines={isWide || isCompactLandscape ? 1 : 2}
              >
                {!is3DMode && selectedEmotion
                  ? `Face: ${EMOTION_META[selectedEmotion].label}`
                  : stageCaption}
              </Text>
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

            <View style={isWide ? st.actionRow : st.actionRowCompact}>
              <TouchableOpacity
                testID="style-store-surprise"
                onPress={handleSurpriseMe}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Surprise outfit for ${activeCharacter.name}`}
                style={[
                  st.surpriseBtn,
                  !isWide && st.surpriseBtnCompact,
                  !isWide && isUltraNarrow && st.compactBtnNarrow,
                ]}
              >
                <Icon
                  name="delapouite/rolling-dices"
                  size={isWide ? 16 : 14}
                  color={INK}
                  noShadow
                />
                <Text
                  style={isWide ? st.surpriseBtnText : st.surpriseBtnTextCompact}
                  numberOfLines={1}
                >
                  {isWide ? 'Surprise Me!' : isUltraNarrow ? 'Mix!' : 'Surprise!'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="style-store-reset"
                onPress={handleReset}
                disabled={resetDisabled}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Reset ${activeCharacter.name} cosmetics`}
                style={[
                  st.resetBtn,
                  !isWide && st.resetBtnCompact,
                  !isWide && isUltraNarrow && st.compactBtnNarrow,
                  resetDisabled && st.resetBtnDisabled,
                ]}
              >
                <Icon name="lorc/recycle" size={isWide ? 15 : 14} color={INK} noShadow />
                <Text style={isWide ? st.resetBtnText : st.resetBtnTextCompact}>Reset</Text>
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

        <View style={isWide ? st.quickEmotionWrap : st.quickEmotionWrapCompact}>
          {isWide && (
            <View style={st.stripLabelRow}>
              <Text style={st.quickEmotionLabel}>
                {is3DMode
                  ? `3D ANIMATIONS · ${active3DTrackMeta.label.toUpperCase()}`
                  : 'LIVE EMOTIONS'}
              </Text>
              {is3DMode && THREE_D_TRACKS.length > 1 && (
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
      <TouchableOpacity
        key={t.id}
        testID={`style-store-tab-${t.id}`}
        onPress={() => {
          sfx('click');
          setActiveTab(t.id);
          if (t.id === 'eyes') {
            setSelectedEmotion(null);
            setActiveEmote(null);
            setReaction(null);
            setPreferNeutralEyes(true);
          } else {
            setPreferNeutralEyes(false);
          }
        }}
        activeOpacity={0.85}
        accessibilityRole="tab"
        accessibilityState={{ selected: isOn }}
        style={[
          st.tabBtn,
          !isWide && st.tabBtnCompact,
          isUltraNarrow && st.tabBtnUltraNarrow,
          isOn && st.tabBtnActive,
        ]}
      >
        <Icon
          name={t.icon}
          size={isWide ? 13 : 12}
          color={isOn ? INK : COLORS.canvasWhite}
          noShadow
        />
        <Text
          style={[
            st.tabBtnText,
            !isWide && st.tabBtnTextCompact,
            isOn && st.tabBtnTextActive,
          ]}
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
  };

  const catalogPanel = (
    <View style={[st.catalogCol, isWide && st.catalogColWide]}>
      {/* Clean 2-Group Navigation Hierarchy: OUTFIT (6 wearable slots) + STYLE (Eyes / Emotes / Faces) */}
      <View
        style={[st.tabHierarchyWrap, !isWide && st.tabHierarchyWrapCompact]}
        testID="style-store-tabs"
      >
        <View style={st.tabGroupRow} testID="style-store-group-outfit">
          <View style={st.tabGroupBadge}>
            <Text style={st.tabGroupBadgeText}>OUTFIT</Text>
          </View>
          <View style={[st.tabStrip, !isWide && st.tabStripCompact]}>
            {OUTFIT_TABS.map(renderCategoryTab)}
          </View>
        </View>
        <View style={st.tabGroupRow} testID="style-store-group-style">
          <View style={[st.tabGroupBadge, st.tabGroupBadgeStyle]}>
            <Text style={[st.tabGroupBadgeText, st.tabGroupBadgeTextStyle]}>STYLE</Text>
          </View>
          <View style={[st.tabStrip, !isWide && st.tabStripCompact]}>
            {STYLE_TABS.map(renderCategoryTab)}
          </View>
        </View>
      </View>

      {/* Free Deduplicated Colorway Swatch Picker when equipped cosmetic supports multiple distinct colors */}
      {isCosmeticSlotTab &&
        activeSlotEquippedItem &&
        activeSlotSwatchOptions.length > 1 && (
          <View
            style={[st.swatchBar, !isWide && st.swatchBarCompact]}
            testID="style-store-swatch-bar"
          >
            <Text style={st.swatchBarLabel}>
              {isWide ? `COLORS · ${activeSlotEquippedItem.name.toUpperCase()}` : 'COLOR'}
            </Text>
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
                    style={[st.swatchChip, isSwOn && st.swatchChipActive]}
                  >
                    <View
                      style={[st.swatchDot, { backgroundColor: opt.colors.primary }]}
                    />
                    <Text style={st.swatchChipText}>{opt.name}</Text>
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
            <TouchableOpacity
              testID="style-store-item-none"
              onPress={() => handleEquipItem(activeTab, null)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${activeTab}`}
              style={[
                st.itemCard,
                !isWide && st.itemCardCompact,
                { width: gridCardWidth },
                !activeLoadout?.[activeTab] && st.itemCardEquipped,
              ]}
            >
              <CosmeticThumb item={null} slot={activeTab} size={thumbSize} />
              <Text style={st.itemName} numberOfLines={1}>
                None
              </Text>
              {isWide && (
                <Text style={st.itemTagline} numberOfLines={2}>
                  Natural look
                </Text>
              )}
              <View
                style={[
                  st.pricePill,
                  !activeLoadout?.[activeTab] && st.equippedPill,
                ]}
              >
                <Text
                  style={[
                    st.pricePillText,
                    !activeLoadout?.[activeTab] && st.equippedPillText,
                  ]}
                >
                  {!activeLoadout?.[activeTab] ? '✓ ACTIVE' : 'CLEAR'}
                </Text>
              </View>
            </TouchableOpacity>

            {/* Cosmetics for this slot (NEW unlocked first, then unlocked, then locked with earn hints) */}
            {currentSlotItems.map((item) => {
              const unlocked = isCosmeticUnlocked(item.id);
              const isNew = unlocked && isAssetNew(cosmeticAssetKey(item.id));
              const isEquipped = unlocked && activeLoadout?.[activeTab] === item.id;
              const thumbColors = isEquipped
                ? resolveCosmeticColors(item, activeSlotSwatchId)
                : item.defaultColors;
              const source = getWardrobeUnlockSource(cosmeticAssetKey(item.id));
              const shortHint = formatWardrobeUnlockShortHint(source);
              return (
                <TouchableOpacity
                  key={item.id}
                  testID={`style-store-item-${item.id}`}
                  onPress={() => handleEquipItem(activeTab, item)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isEquipped }}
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
                  {isNew && (
                    <View style={st.newCornerBadge} testID={`style-store-new-${item.id}`}>
                      <Text style={st.newCornerBadgeText}>NEW</Text>
                    </View>
                  )}
                  <View style={!unlocked ? st.lockedThumbWrap : undefined}>
                    <CosmeticThumb
                      item={item}
                      colors={thumbColors}
                      characterId={activeCharId}
                      size={thumbSize}
                    />
                  </View>
                  <Text
                    style={[st.itemName, !isWide && st.itemNameCompact, !unlocked && st.itemNameLocked]}
                    numberOfLines={isWide ? 1 : 2}
                  >
                    {item.name}
                  </Text>
                  {isWide && (
                    <Text style={st.itemTagline} numberOfLines={2}>
                      {unlocked ? item.tagline : formatWardrobeUnlockHint(source)}
                    </Text>
                  )}
                  {unlocked ? (
                    <View style={[st.pricePill, isNew && !isEquipped && st.newStatusPill, isEquipped && st.equippedPill]}>
                      <Text style={[st.pricePillText, isNew && !isEquipped && st.newStatusPillText, isEquipped && st.equippedPillText]}>
                        {isEquipped ? '✓ WORN' : isNew ? 'TRY NEW' : 'EQUIP'}
                      </Text>
                    </View>
                  ) : (
                    <View style={st.lockedPill} testID={`style-store-locked-${item.id}`}>
                      <Icon name="lorc/padlock" size={9} color="#FDE68A" noShadow />
                      <Text style={st.lockedPillText} numberOfLines={1}>
                        {shortHint}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Swappable Eye Styles Grid (100% Free — live face preview on active species!) */}
        {activeTab === 'eyes' && (
          <View style={st.itemGrid} testID="style-store-grid-eyes">
            {/* Species Default Signature Eyes */}
            <TouchableOpacity
              testID="style-store-eye-default"
              onPress={() => handleSelectEyeStyle('default')}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityState={{ selected: activeEyeStyle === 'default' }}
              accessibilityLabel={`Default signature eyes (${signatureEyeName}), free`}
              style={[
                st.itemCard,
                !isWide && st.itemCardCompact,
                { width: gridCardWidth },
                activeEyeStyle === 'default' && st.itemCardEquipped,
              ]}
            >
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
              <Text style={st.itemName} numberOfLines={1}>
                Default
              </Text>
              {isWide && (
                <Text style={st.itemTagline} numberOfLines={2}>
                  Signature: {signatureEyeName}
                </Text>
              )}
              <View
                style={[
                  st.pricePill,
                  activeEyeStyle === 'default' && st.equippedPill,
                ]}
              >
                <Text
                  style={[
                    st.pricePillText,
                    activeEyeStyle === 'default' && st.equippedPillText,
                  ]}
                >
                  {activeEyeStyle === 'default' ? '✓ ACTIVE' : 'FREE'}
                </Text>
              </View>
            </TouchableOpacity>

            {/* Mashimaro / Mochi Eye Styles (NEW unlocked first, then unlocked, then locked with earn hints) */}
            {sortedEyeStyles.map((eye) => {
              const unlocked = isEyeStyleUnlocked(eye.id);
              const isNew = unlocked && isAssetNew(eyeAssetKey(eye.id));
              const isSelected = unlocked && activeEyeStyle === eye.id;
              const source = getWardrobeUnlockSource(eyeAssetKey(eye.id));
              const shortHint = formatWardrobeUnlockShortHint(source);
              return (
                <TouchableOpacity
                  key={eye.id}
                  testID={`style-store-eye-${eye.id}`}
                  onPress={() => handleSelectEyeStyle(eye.id, eye)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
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
                  {isNew && (
                    <View style={st.newCornerBadge} testID={`style-store-new-eye-${eye.id}`}>
                      <Text style={st.newCornerBadgeText}>NEW</Text>
                    </View>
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
                  {unlocked ? (
                    <View style={[st.pricePill, isNew && !isSelected && st.newStatusPill, isSelected && st.equippedPill]}>
                      <Text style={[st.pricePillText, isNew && !isSelected && st.newStatusPillText, isSelected && st.equippedPillText]}>
                        {isSelected ? '✓ WORN' : isNew ? 'TRY NEW' : 'EQUIP'}
                      </Text>
                    </View>
                  ) : (
                    <View style={st.lockedPill} testID={`style-store-locked-eye-${eye.id}`}>
                      <Icon name="lorc/padlock" size={9} color="#FDE68A" noShadow />
                      <Text style={st.lockedPillText} numberOfLines={1}>
                        {shortHint}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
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
              const source = getWardrobeUnlockSource(emoteAssetKey(emote.id));
              const shortHint = formatWardrobeUnlockShortHint(source);
              return (
                <View
                  key={emote.id}
                  style={[
                    st.emoteCard,
                    isNew && !isPlaying && st.itemCardNew,
                    isPlaying && st.emoteCardPlaying,
                    !unlocked && st.itemCardLocked,
                  ]}
                >
                  <TouchableOpacity
                    testID={`style-store-emote-${emote.id}`}
                    onPress={() => handlePlayEmote(emote)}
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
                      <Icon name={unlocked ? emote.icon : 'lorc/padlock'} size={22} color={INK} noShadow />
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
                        {unlocked ? (
                          <View style={[st.pricePill, isPlaying && st.equippedPill]}>
                            <Text style={[st.pricePillText, isPlaying && st.equippedPillText]}>
                              {isPlaying ? 'PLAYING' : 'PLAY'}
                            </Text>
                          </View>
                        ) : (
                          <View style={st.lockedPill} testID={`style-store-locked-emote-${emote.id}`}>
                            <Icon name="lorc/padlock" size={9} color="#FDE68A" noShadow />
                            <Text style={st.lockedPillText} numberOfLines={1}>
                              {shortHint}
                            </Text>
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
                    onPress={() => handleToggleFavoriteEmote(emote)}
                    accessibilityRole="button"
                    accessibilityLabel={isFav ? `Unpin ${emote.name}` : `Pin ${emote.name}`}
                    style={[st.favBtn, isFav && st.favBtnOn, !unlocked && st.lockedThumbWrap]}
                  >
                    <Icon
                      name={unlocked ? 'lorc/flat-star' : 'lorc/padlock'}
                      size={16}
                      color={isFav ? COLORS.actionYellow : '#94A3B8'}
                      noShadow
                    />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}

        {activeTab === 'emotions' && (
          <View style={st.emotionTabWrap} testID="style-store-grid-emotions">
            <View style={st.emotionFilterRow}>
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
            </View>

            <View style={st.emotionGrid}>
              {filteredEmotions.map((meta) => {
                const isOn = selectedEmotion === meta.id;
                return (
                  <TouchableOpacity
                    key={meta.id}
                    testID={`style-store-emotion-${meta.id}`}
                    onPress={() => {
                      sfx('click');
                      setPreferNeutralEyes(false);
                      setActiveEmote(null);
                      const nextEmotion = isOn ? null : meta.id;
                      setSelectedEmotion(nextEmotion);
                      if (renderMode === '3d') {
                        setThreeDClip('idle');
                        flashCaption(nextEmotion ? `3D Face: ${meta.label}` : '3D Auto Expression');
                      }
                    }}
                    activeOpacity={0.85}
                    style={[
                      st.emotionCard,
                      { width: isWide ? '48.5%' : '48%' },
                      isOn && st.emotionCardActive,
                    ]}
                  >
                    <View style={st.emotionCardTop}>
                      <View
                        style={[st.emotionDot, { backgroundColor: meta.accentColor }]}
                      />
                      <Text style={st.emotionCardName} numberOfLines={1}>
                        {meta.label}
                      </Text>
                    </View>
                    <Text style={st.emotionCardTrigger} numberOfLines={2}>
                      {meta.gameplayTrigger}
                    </Text>
                    <View style={[st.pricePill, isOn && st.equippedPill]}>
                      <Text style={[st.pricePillText, isOn && st.equippedPillText]}>
                        {isOn ? 'PREVIEWING' : 'FREE'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );

  const padTop = Math.max(insets.top, 6);
  const padBottom = Math.max(insets.bottom, 6);
  const padLeft = Math.max(insets.left, 8);
  const padRight = Math.max(insets.right, 8);
  const availSheetH = Math.max(240, viewportH - padTop - padBottom - (isWide ? 16 : 0));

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
            isWide
              ? { maxWidth: 1020, height: Math.min(availSheetH, 760) }
              : isCompactLandscape
                ? { maxWidth: 960, height: availSheetH }
                : { maxWidth: 560, height: Math.min(availSheetH, 860) },
          ]}
        >
          {/* Storybook Store Header */}
          <View
            style={[
              st.header,
              !isWide && st.headerCompact,
              isCompactLandscape && st.headerCompactLandscape,
            ]}
          >
            <View style={[st.headerIconBox, !isWide && st.headerIconBoxCompact]}>
              <Icon name="delapouite/jester-hat" size={isWide ? 22 : 18} color={INK} noShadow />
            </View>
            <View style={st.headerTitleCol}>
              <View style={st.headerTitleRow}>
                <Text style={[st.headerTitle, !isWide && st.headerTitleCompact]}>
                  STYLE STORE
                </Text>
                <View style={st.freeBannerPill} testID="style-store-free-banner">
                  <Text style={st.freeBannerText}>100% FREE</Text>
                </View>
                <View style={st.unlockCountPill} testID="style-store-unlock-count">
                  <Text style={st.unlockCountText}>
                    {`${unlockedCount}/${ALL_WARDROBE_ASSET_KEYS.length}`}
                  </Text>
                </View>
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
                    style={st.headerNewPill}
                  >
                    <Text style={st.headerNewPillText}>{`${unseenCount} NEW`}</Text>
                  </TouchableOpacity>
                )}
              </View>
              {!isCompactLandscape && (
                <Text style={st.headerSubtitle}>
                  {isWide
                    ? `Unlock looks across Adventure, Starfall Summit & Free Play — 100% free for all ${CHARACTERS.length} critters`
                    : `Earn looks across every mode — 100% free`}
                </Text>
              )}
            </View>
            <TouchableOpacity
              testID="style-store-close"
              onPress={() => {
                sfx('back');
                onClose();
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Close Style Store"
              style={[st.closeBtn, !isWide && st.closeBtnCompact]}
            >
              <Icon name="lorc/cross-mark" size={isWide ? 16 : 14} color={INK} noShadow />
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
                onScroll={e => {
                  wideCharScrollXRef.current = e.nativeEvent.contentOffset.x;
                }}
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
                    const nextX = wideCharScrollXRef.current + 280;
                    wideCharScrollXRef.current = nextX;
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
    backgroundColor: 'rgba(24, 18, 14, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  sheet: {
    width: '100%',
    backgroundColor: COLORS.walnutFrame,
    borderRadius: RADIUS.sheet,
    borderWidth: 3,
    borderColor: INK,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.actionYellow,
    borderBottomWidth: 2.5,
    borderBottomColor: INK,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  headerCompact: {
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  headerCompactLandscape: {
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  headerIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerIconBoxCompact: {
    width: 32,
    height: 32,
    borderRadius: 8,
  },
  headerTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  headerTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: INK,
  },
  headerTitleCompact: {
    fontSize: 15.5,
    letterSpacing: 0.8,
  },
  freeBannerPill: {
    backgroundColor: INK,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  freeBannerText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: COLORS.actionYellow,
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: '700',
    color: INK,
    opacity: 0.84,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  closeBtnCompact: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  wideCharBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 2,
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
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  wideCharBarCentered: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  wideCharNavBtn: {
    width: 28,
    height: 32,
    borderRadius: 14,
    backgroundColor: COLORS.walnutSurface,
    borderWidth: 1.5,
    borderColor: COLORS.walnutBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  wideCharNavText: {
    fontSize: 18,
    lineHeight: 20,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  wideBody: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 8,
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
    padding: 8,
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
  charRowScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  charRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  charPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 5,
    backgroundColor: COLORS.walnutSurface,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.walnutBorder,
    paddingLeft: 4,
    paddingRight: 9,
    paddingVertical: 3,
  },
  charPillCompact: {
    paddingLeft: 3,
    paddingRight: 7,
    paddingVertical: 2,
    gap: 4,
  },
  charPillWide: {
    paddingLeft: 5,
    paddingRight: 11,
    paddingVertical: 3.5,
    gap: 6,
  },
  charPillSelected: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
    borderWidth: 2,
  },
  charPortraitRing: {
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1.5,
    borderColor: INK,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  charPortraitRingSelected: {
    borderWidth: 2,
  },
  charPillName: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.ivoryCard,
    maxWidth: 74,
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
    backgroundColor: COLORS.tealSurface,
    borderRadius: 999,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: INK,
  },
  charWornDotText: {
    fontSize: 9.5,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    color: COLORS.canvasWhite,
  },
  stageCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADIUS.module,
    borderWidth: 2.5,
    borderBottomWidth: 5,
    borderColor: INK,
    padding: 10,
    gap: 8,
  },
  stageCardWide: {
    flex: 1,
    justifyContent: 'space-between',
  },
  stageCardCompact: {
    padding: 7,
    gap: 5,
    borderBottomWidth: 4,
  },
  stageCardCompactLandscape: {
    padding: 6,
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
    gap: 4,
  },
  stageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  stageTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  stageCharName: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '900',
    color: INK,
  },
  stageCharNameCompact: {
    flex: 1,
    flexShrink: 1,
    fontSize: 14.5,
    fontWeight: '900',
    color: INK,
  },
  stageCharTag: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '600',
    color: INK,
    opacity: 0.72,
  },
  stageWornPill: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexShrink: 0,
  },
  stageWornText: {
    fontSize: 10,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    color: INK,
  },
  stageSpotlight: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3E9D8',
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#D6C8B4',
    paddingVertical: 6,
    position: 'relative',
    overflow: 'visible',
  },
  stageSpotlight3D: {
    overflow: 'hidden',
    backgroundColor: '#EFE4D2',
    ...(Platform.OS === 'web'
      ? ({
          backgroundImage:
            'radial-gradient(ellipse 76% 68% at 50% 42%, #FFFDF9 0%, #F5EBDA 54%, #E3D2B7 100%)',
        } as object)
      : {}),
  },
  stageSpotlightWide: {
    flex: 1,
    minHeight: 248,
  },
  stageSpotlightCompactLandscape: {
    width: 92,
    height: 92,
    paddingVertical: 2,
    flexShrink: 0,
  },
  stageSpotlightMobile: {
    width: 110,
    height: 108,
    paddingVertical: 2,
    flexShrink: 0,
  },
  stageSpotlightUltraNarrow: {
    width: 92,
    height: 92,
    paddingVertical: 2,
    flexShrink: 0,
  },
  stageFloorHalo: {
    position: 'absolute',
    width: 156,
    height: 156,
    borderRadius: 78,
    backgroundColor: 'rgba(255, 222, 0, 0.14)',
  },
  stageFloorHaloCompact: {
    position: 'absolute',
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(255, 222, 0, 0.16)',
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
  surpriseBtn: {
    flex: 1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.actionYellow,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  surpriseBtnCompact: {
    minHeight: 32,
    borderBottomWidth: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 4,
  },
  surpriseBtnText: {
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: INK,
  },
  surpriseBtnTextCompact: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  resetBtn: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  resetBtnCompact: {
    minHeight: 32,
    borderBottomWidth: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 4,
  },
  compactBtnNarrow: {
    paddingHorizontal: 6,
    gap: 3,
  },
  resetBtnDisabled: {
    opacity: 0.45,
  },
  resetBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  resetBtnTextCompact: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  quickEmotionWrap: {
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: '#E5DDD1',
    paddingTop: 6,
  },
  quickEmotionWrapCompact: {
    borderTopWidth: 1,
    borderTopColor: '#E5DDD1',
    paddingTop: 4,
  },
  quickEmotionScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  quickEmotionLabel: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: INK,
    opacity: 0.68,
  },
  autoEmotionChip: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
  },
  autoEmotionChipActive: {
    backgroundColor: INK,
  },
  autoEmotionText: {
    fontSize: 10.5,
    fontWeight: '900',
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
  },
  quickEmoChip: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#C9C1B6',
    backgroundColor: COLORS.paperBeige,
  },
  quickEmoChipActive: {
    backgroundColor: COLORS.tealSurface,
    borderColor: INK,
  },
  quickEmoText: {
    fontSize: 10.5,
    fontWeight: '800',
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
  tabHierarchyWrap: {
    gap: 5,
    flexShrink: 0,
  },
  tabHierarchyWrapCompact: {
    gap: 4,
  },
  tabGroupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  tabGroupBadge: {
    backgroundColor: 'rgba(255, 224, 102, 0.14)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 224, 102, 0.34)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    minWidth: 46,
    alignItems: 'center',
  },
  tabGroupBadgeStyle: {
    backgroundColor: 'rgba(94, 234, 212, 0.14)',
    borderColor: 'rgba(94, 234, 212, 0.38)',
  },
  tabGroupBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: COLORS.actionYellow,
  },
  tabGroupBadgeTextStyle: {
    color: '#5EEAD4',
  },
  tabStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
    flex: 1,
    minWidth: 0,
  },
  tabStripCompact: {
    gap: 4,
  },
  tabNewPill: {
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  tabNewPillText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  headerNewPill: {
    backgroundColor: '#DC2626',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  headerNewPillText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: '#FFFFFF',
  },
  itemCardNew: {
    borderColor: '#D97706',
    backgroundColor: '#FFFBEB',
  },
  newCornerBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    zIndex: 4,
    backgroundColor: '#DC2626',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: INK,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  newCornerBadgeText: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: '#FFFFFF',
  },
  inlineNewPill: {
    backgroundColor: '#DC2626',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: INK,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  inlineNewPillText: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: '#FFFFFF',
  },
  newStatusPill: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  newStatusPillText: {
    color: '#92400E',
  },
  itemNameCompact: {
    fontSize: 10.5,
    lineHeight: 13,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    minHeight: 32,
    backgroundColor: COLORS.walnutSurface,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: COLORS.walnutBorder,
    paddingHorizontal: 6.5,
    paddingVertical: 4,
  },
  tabBtnCompact: {
    minHeight: 28,
    borderRadius: 7,
    borderBottomWidth: 2.5,
    paddingHorizontal: 6.5,
    paddingVertical: 3.5,
    gap: 3,
  },
  tabBtnUltraNarrow: {
    paddingHorizontal: 5.5,
    gap: 2.5,
  },
  tabBtnActive: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  tabBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  tabBtnTextCompact: {
    fontSize: 10.5,
  },
  tabBtnTextActive: {
    color: INK,
    fontWeight: '900',
  },
  tabEquippedDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.logicTeal,
    borderWidth: 1,
    borderColor: INK,
  },
  swatchBar: {
    backgroundColor: COLORS.walnutSurface,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.walnutBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 5,
    flexShrink: 0,
  },
  swatchBarCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 6,
  },
  swatchScroll: {
    flex: 1,
    minWidth: 0,
  },
  swatchBarLabel: {
    flexShrink: 0,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: COLORS.actionYellow,
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  swatchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.ivoryCard,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  swatchChipActive: {
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2,
  },
  swatchDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 1.5,
    borderColor: INK,
  },
  swatchChipText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: INK,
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
    gap: 7,
  },
  itemCard: {
    position: 'relative',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: 11,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 8,
    alignItems: 'center',
    gap: 4,
  },
  itemCardCompact: {
    padding: 6,
    gap: 3,
    borderBottomWidth: 3.5,
  },
  itemCardEquipped: {
    backgroundColor: '#FFFBEB',
    borderColor: COLORS.tealSurface,
    borderWidth: 2.5,
  },
  itemCardLocked: {
    backgroundColor: '#EFECE6',
    borderColor: '#A8A29E',
  },
  lockedThumbWrap: {
    opacity: 0.45,
  },
  itemNameLocked: {
    color: '#57534E',
  },
  lockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: '#44403C',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 1,
    maxWidth: '100%',
  },
  lockedPillText: {
    flexShrink: 1,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.3,
    color: '#FDE68A',
  },
  unlockCountPill: {
    backgroundColor: '#FFFBEB',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  unlockCountText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  eyeThumbFrame: {
    borderRadius: 10,
    backgroundColor: '#F3E9D8',
    borderWidth: 1.5,
    borderColor: '#D6C8B4',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  eyeThumbZoom: {
    transform: [{ scale: 1.22 }, { translateY: 2 }],
  },
  itemName: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
    width: '100%',
  },
  itemTagline: {
    fontSize: 10.5,
    lineHeight: 13.5,
    color: INK,
    opacity: 0.75,
    textAlign: 'center',
    minHeight: 27,
  },
  pricePill: {
    backgroundColor: INK,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginTop: 1,
  },
  pricePillText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: COLORS.actionYellow,
  },
  equippedPill: {
    backgroundColor: COLORS.tealSurface,
  },
  equippedPillText: {
    color: COLORS.canvasWhite,
  },
  emoteList: {
    gap: 7,
  },
  emoteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: 11,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 8,
    gap: 8,
  },
  emoteCardPlaying: {
    backgroundColor: '#FFFBEB',
    borderColor: COLORS.tealSurface,
  },
  emoteCardMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emoteIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: COLORS.paperBeige,
    borderWidth: 1.5,
    borderColor: INK,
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
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '900',
    color: INK,
  },
  emoteTagline: {
    fontSize: 11,
    color: INK,
    opacity: 0.78,
  },
  favBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.paperBeige,
    borderWidth: 1.5,
    borderColor: '#C9C1B6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  favBtnOn: {
    backgroundColor: INK,
    borderColor: INK,
  },
  emotionTabWrap: {
    gap: 8,
  },
  emotionFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  filterPill: {
    paddingHorizontal: 8.5,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.walnutBorder,
    backgroundColor: COLORS.walnutSurface,
  },
  filterPillOn: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  filterPillText: {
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
    gap: 7,
  },
  emotionCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 8,
    gap: 4,
    alignItems: 'flex-start',
  },
  emotionCardActive: {
    backgroundColor: '#FFFBEB',
    borderColor: COLORS.tealSurface,
  },
  emotionCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: '100%',
  },
  emotionDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 1,
    borderColor: INK,
    flexShrink: 0,
  },
  emotionCardName: {
    flex: 1,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  emotionCardTrigger: {
    fontSize: 10.5,
    lineHeight: 14,
    color: INK,
    opacity: 0.78,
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
    backgroundColor: COLORS.paperBeige,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    padding: 2,
    flexShrink: 0,
  },
  modeToggleBtn: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  modeToggleBtnActive: {
    backgroundColor: INK,
  },
  modeToggleBtn3DActive: {
    backgroundColor: COLORS.tealSurface,
  },
  modeToggleText: {
    fontSize: 10,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    color: INK,
  },
  modeToggleTextActive: {
    color: COLORS.canvasWhite,
  },
  mobileModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
    borderWidth: 1,
    borderColor: INK,
    paddingHorizontal: 6,
    paddingVertical: 1,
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
  threeDClipChipActive: {
    backgroundColor: '#DA6D78',
    borderColor: INK,
  },
});

export default StyleStoreModal;
