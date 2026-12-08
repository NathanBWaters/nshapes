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
  Image,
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
import { Circle, Path, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import {
  CardboardShadowbox,
  PaperRibbon,
  PaperStandee,
  PaperTextureLayer,
} from '@/components/papercraft';
import { BIOME_BACKDROP_ASSETS } from '@/adventure/components/StageBackdrop';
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

const INK = PAPER.ink;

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
  const [stageCaption, setStageCaption] = useState<string>('');
  const [rescuedFighterIds, setRescuedFighterIds] = useState<ReadonlySet<RigCharacterId>>(() => {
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
  });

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
  const wideCharContentWRef = useRef(0);
  const wideCharViewWRef = useRef(0);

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
      setStageCaption('');
      const rescued = new Set<RigCharacterId>(['orange_tabby']);
      try {
        for (const name of loadAdventureSave().unlockedFighters) {
          const id = resolveRigCharacterId(name);
          if (id) rescued.add(id);
        }
      } catch {
        // Ignore storage failures in isolated test harnesses
      }
      setRescuedFighterIds(rescued);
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
      if (renderMode === '3d') {
        setThreeDClip('idle');
      }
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
          target ? `3D ${target.name} · Drag to orbit or tap!` : '3D Preview · Drag to orbit or tap!'
        );
      } else if (target) {
        flashCaption(
          rescuedFighterIds.has(charId)
            ? `Styling ${target.name}`
            : `Previewing ${target.name} · Rescue in Adventure Mode`
        );
      }
    },
    [activeTab, renderMode, rescuedFighterIds, setStoreCharacter, triggerReaction, flashCaption]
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
        flashCaption(`Equipped ${item.name}`);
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
        flashCaption(`Eyes: ${eyeDef?.name ?? selection}`);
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
      if (isEmoteUnlocked(emote.id)) {
        markAssetSeen(emoteAssetKey(emote.id));
      }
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
        // Clear any locked 3D-preview emote when returning to 2D so locked emotes never leak into 2D mode
        setActiveEmote((prev) => (prev && !isEmoteUnlocked(prev.id) ? null : prev));
        flashCaption('Back to 2D Style Store');
      }
    },
    [supports3DPreview, renderMode, activeCharacter.name, isEmoteUnlocked, flashCaption]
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

  if (!visible) return null;

  const heroSize = isWide ? 192 : isCompactLandscape ? 74 : isUltraNarrow ? 74 : 84;
  const compactHeroW = Math.min(316, Math.max(244, Math.round((viewportW - insets.left - insets.right - 28) * 0.42)));
  const thumbSize = isWide ? 54 : 44;
  const eyeThumbSize = isWide ? 64 : 48;
  const gridCardWidth = isWide ? '31.5%' : isUltraNarrow ? '47.5%' : '31.2%';
  const charPortraitSize = isWide ? 34 : 26;
  const totalSlots = COSMETIC_SLOTS.length;
  const is3DMode = supports3DPreview && renderMode === '3d';
  const resetDisabled = !hasCustomStyle && !activeEmote && !selectedEmotion && !(is3DMode && threeDClip !== 'idle');
  const signatureEyeName = EYE_STYLES_BY_ID[activeCharacter.defaultEyeStyle]?.name ?? 'Signature';
  const stageBiome: BiomeId = FIGHTER_STAGE_BIOME[activeCharId] ?? 'meadow';
  const stageBackdropSource = BIOME_BACKDROP_ASSETS[stageBiome];
  const stageBackdropSky = BIOME_BACKDROP_SKY[stageBiome];
  // On the Eyes tab (or right after picking an eye style), force `'neutral'` so any lingering
  // equip/preview reaction never hides the chosen eyeStyle behind temporary stars or scowls!
  const heroEmotion: RigEmotionId | null =
    selectedEmotion ?? (preferNeutralEyes && !activeEmote ? 'neutral' : null);
  const showQuickEmotionBar =
    is3DMode || activeTab === 'emotions' || (viewportW >= 600 && !isCompactLandscape);
  const active3DTrackMeta = THREE_D_TRACKS.find((t) => t.id === threeDTrack) ?? THREE_D_TRACKS[0];
  const threeDViewportSize = isWide ? 216 : isCompactLandscape ? 74 : isUltraNarrow ? 74 : 84;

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
      {__DEV__ && (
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
      )}
    </ScrollView>
  );

  const quickEmotionChips = (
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
  );

  const quickEmotionStrip = isWide ? (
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
  );

  const characterPills = CHARACTERS.map((char) => {
    const isSelected = char.id === activeCharId;
    const isRescued = rescuedFighterIds.has(char.id);
    const hideUnrescuedIdentity = !isRescued && !isSelected;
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
        accessibilityLabel={
          hideUnrescuedIdentity
            ? `Unrescued friend (locked in Adventure Mode)${wornCount > 0 ? `, ${wornCount} cosmetics equipped` : ''}`
            : `Switch to ${char.name}${!isRescued ? ' (not yet rescued in Adventure Mode)' : ''}${wornCount > 0 ? `, ${wornCount} cosmetics equipped` : ''}`
        }
        style={[
          st.charPill,
          isWide ? st.charPillWide : st.charPillCompact,
          hideUnrescuedIdentity && st.charPillUnrescued,
          isSelected && st.charPillSelected,
        ]}
      >
        <View
          pointerEvents="none"
          style={[st.folderTabStitch, isSelected && st.folderTabStitchActive]}
        />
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
        </View>
        {!isRescued && (
          <View style={st.charLockIcon} testID={`style-store-char-locked-${char.id}`}>
            <Icon
              name="lorc/padlock"
              size={10}
              color={isSelected ? INK : '#E9D5A1'}
              noShadow
            />
          </View>
        )}
        <Text
          style={[
            st.charPillName,
            isWide && st.charPillNameWide,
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
            style={st.charRowScroll}
            contentContainerStyle={st.charRow}
            testID="style-store-char-switcher"
          >
            {characterPills}
          </ScrollView>
          <View pointerEvents="none" style={st.folderGoldRule} />
        </View>
      )}

      {/* Unified Hero Live Animated Showcase Stage — stitched cream cardstock panel + recessed 3D CardboardShadowbox */}
      <View
        style={[
          st.stageCard,
          PAPER_SHADOW.md,
          isWide ? st.stageCardWide : st.stageCardCompact,
          isCompactLandscape && st.stageCardCompactLandscape,
        ]}
        testID="style-store-hero-stage"
      >
        <PaperTextureLayer tone="cream" opacity={0.58} borderRadius={RADIUS.module} />
        <View pointerEvents="none" style={st.stageCardStitch} />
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
          <CardboardShadowbox
            frameColor={PAPER.kraftLight}
            innerWallColor="#B09068"
            backdropColor={stageBackdropSky}
            bevelDepth={isWide ? 10 : 6}
            stageHeight={isWide ? 224 : isCompactLandscape ? 86 : isUltraNarrow ? 86 : 100}
            radius={14}
            style={[
              st.shadowboxOuter,
              isWide
                ? st.shadowboxWide
                : isCompactLandscape
                  ? st.shadowboxCompactLandscape
                  : isUltraNarrow
                    ? st.shadowboxUltraNarrow
                    : st.shadowboxMobile,
            ]}
            stageStyle={st.shadowboxCavity}
          >
            <Image
              source={stageBackdropSource}
              resizeMode="cover"
              accessibilityIgnoresInvertColors
              style={st.stageBiomeImage}
            />
            <View pointerEvents="none" style={st.stageBiomeVeil} />

            {is3DMode ? (
              <View testID="style-store-hero-3d-stage" style={st.stageInnerFill}>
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
                style={[st.stageInnerFill, WEB_POINTER]}
              >
                <Animated.View style={stagePopStyle}>
                  <PaperStandee
                    size={heroSize}
                    borderPx={2.5}
                    showStandeeBase
                    baseOffsetY={isWide ? -4 : -2}
                  >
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
                      showShadow={false}
                      testID="style-store-hero-rig"
                    />
                  </PaperStandee>
                </Animated.View>
              </Pressable>
            )}
          </CardboardShadowbox>

          <View style={isWide ? st.wideStageControls : st.mobileStageSide}>
            {!isWide && (
              <View style={st.stageHeaderRow}>
                <View style={st.stageTitleCol}>
                  <Text style={st.stageCharNameCompact} numberOfLines={1}>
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
                hitSlop={{ top: 5, bottom: 5, left: 4, right: 4 }}
                accessibilityRole="button"
                accessibilityLabel={`Surprise outfit for ${activeCharacter.name}`}
                style={[
                  st.surpriseBtn,
                  PAPER_SHADOW.sm,
                  !isWide && st.surpriseBtnCompact,
                  !isWide && isUltraNarrow && st.compactBtnNarrow,
                ]}
              >
                <View pointerEvents="none" style={st.btnStitchGold} />
                <Icon
                  name="delapouite/rolling-dices"
                  size={isWide ? 16 : 15}
                  color={INK}
                  noShadow
                />
                <Text
                  style={isWide ? st.surpriseBtnText : st.surpriseBtnTextCompact}
                  numberOfLines={1}
                >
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
                  PAPER_SHADOW.sm,
                  isWide && st.resetBtnWide,
                  resetDisabled && st.resetBtnDisabled,
                ]}
              >
                <View pointerEvents="none" style={st.btnStitchCream} />
                <Icon name="lorc/recycle" size={16} color={INK} noShadow />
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
        <View
          pointerEvents="none"
          style={[st.folderTabStitch, isOn && st.folderTabStitchActive]}
        />
        <Icon
          name={t.icon}
          size={isWide ? 13 : 12}
          color={isOn ? INK : PAPER.cream}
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

      {/* Sleek Circular Color Swatch Dots (zero long text-pill chrome) */}
      {isCosmeticSlotTab &&
        activeSlotEquippedItem &&
        activeSlotSwatchOptions.length > 1 && (
          <View
            style={[st.swatchBar, !isWide && st.swatchBarCompact]}
            testID="style-store-swatch-bar"
          >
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
            <TouchableOpacity
              testID="style-store-item-none"
              onPress={() => handleEquipItem(activeTab, null)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityState={{ selected: !activeLoadout?.[activeTab] }}
              accessibilityLabel={`Remove ${activeTab}`}
              style={[
                st.itemCard,
                PAPER_SHADOW.sm,
                !isWide && st.itemCardCompact,
                { width: gridCardWidth },
                !activeLoadout?.[activeTab] && st.itemCardEquipped,
              ]}
            >
              <View
                pointerEvents="none"
                style={[st.itemCardStitch, !activeLoadout?.[activeTab] && st.itemCardStitchEquipped]}
              />
              {!activeLoadout?.[activeTab] && (
                <View style={st.wornCornerCheck}>
                  <Icon name="lorc/checked-shield" size={11} color={COLORS.canvasWhite} noShadow />
                </View>
              )}
              <View style={[st.noneThumbBadge, { width: thumbSize, height: thumbSize, borderRadius: thumbSize / 2 }]}>
                {Svg && Circle && Path ? (
                  <Svg width={Math.round(thumbSize * 0.56)} height={Math.round(thumbSize * 0.56)} viewBox="0 0 24 24">
                    <Circle cx={12} cy={12} r={9} fill="none" stroke="#6E6256" strokeWidth={2.2} />
                    <Path d="M6.2 17.8L17.8 6.2" stroke="#6E6256" strokeWidth={2.2} strokeLinecap="round" />
                  </Svg>
                ) : (
                  <Text style={st.noneFallbackGlyph}>/</Text>
                )}
              </View>
              <Text style={[st.itemName, !isWide && st.itemNameCompact]} numberOfLines={1}>
                None
              </Text>
              {isWide && (
                <Text style={st.itemTagline} numberOfLines={2}>
                  Natural look
                </Text>
              )}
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
                    PAPER_SHADOW.sm,
                    !isWide && st.itemCardCompact,
                    { width: gridCardWidth },
                    isNew && !isEquipped && st.itemCardNew,
                    isEquipped && st.itemCardEquipped,
                    !unlocked && st.itemCardLocked,
                  ]}
                >
                  <View
                    pointerEvents="none"
                    style={[
                      st.itemCardStitch,
                      isEquipped && st.itemCardStitchEquipped,
                      !unlocked && st.itemCardStitchLocked,
                    ]}
                  />
                  {!unlocked && (
                    <View pointerEvents="none" style={st.lockedCornerPadlock}>
                      <Icon name="lorc/padlock" size={11} color="#6D6356" noShadow />
                    </View>
                  )}
                  {isNew && (
                    <View style={st.newCornerRibbonWrap} testID={`style-store-new-${item.id}`}>
                      <PaperRibbon tone="crimson" notches="left" size="xs" label="NEW" textStyle={st.newCornerRibbonText} />
                    </View>
                  )}
                  {isEquipped && !isNew && (
                    <View style={st.wornCornerCheck}>
                      <Icon name="lorc/checked-shield" size={11} color={COLORS.canvasWhite} noShadow />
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
                  {!unlocked && (
                    <View style={st.lockedCaptionRow} testID={`style-store-locked-${item.id}`}>
                      <Icon name="lorc/padlock" size={10} color="#78716C" noShadow />
                      <Text style={st.lockedCaptionText} numberOfLines={1}>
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
                PAPER_SHADOW.sm,
                !isWide && st.itemCardCompact,
                { width: gridCardWidth },
                activeEyeStyle === 'default' && st.itemCardEquipped,
              ]}
            >
              <View
                pointerEvents="none"
                style={[st.itemCardStitch, activeEyeStyle === 'default' && st.itemCardStitchEquipped]}
              />
              {activeEyeStyle === 'default' && (
                <View style={st.wornCornerCheck}>
                  <Icon name="lorc/checked-shield" size={11} color={COLORS.canvasWhite} noShadow />
                </View>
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
                    PAPER_SHADOW.sm,
                    !isWide && st.itemCardCompact,
                    { width: gridCardWidth },
                    isNew && !isSelected && st.itemCardNew,
                    isSelected && st.itemCardEquipped,
                    !unlocked && st.itemCardLocked,
                  ]}
                >
                  <View
                    pointerEvents="none"
                    style={[
                      st.itemCardStitch,
                      isSelected && st.itemCardStitchEquipped,
                      !unlocked && st.itemCardStitchLocked,
                    ]}
                  />
                  {!unlocked && (
                    <View pointerEvents="none" style={st.lockedCornerPadlock}>
                      <Icon name="lorc/padlock" size={11} color="#6D6356" noShadow />
                    </View>
                  )}
                  {isNew && (
                    <View style={st.newCornerRibbonWrap} testID={`style-store-new-eye-${eye.id}`}>
                      <PaperRibbon tone="crimson" notches="left" size="xs" label="NEW" textStyle={st.newCornerRibbonText} />
                    </View>
                  )}
                  {isSelected && !isNew && (
                    <View style={st.wornCornerCheck}>
                      <Icon name="lorc/checked-shield" size={11} color={COLORS.canvasWhite} noShadow />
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
                  {!unlocked && (
                    <View style={st.lockedCaptionRow} testID={`style-store-locked-eye-${eye.id}`}>
                      <Icon name="lorc/padlock" size={10} color="#78716C" noShadow />
                      <Text style={st.lockedCaptionText} numberOfLines={1}>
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
                      <Icon name={unlocked ? emote.icon : 'lorc/padlock'} size={20} color={INK} noShadow />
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
                            <Icon name="lorc/padlock" size={10} color="#78716C" noShadow />
                            <Text style={st.lockedCaptionText} numberOfLines={1}>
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
                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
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
                    {isOn && (
                      <View style={st.wornCornerCheck}>
                        <Icon name="lorc/checked-shield" size={11} color={COLORS.canvasWhite} noShadow />
                      </View>
                    )}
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
            PAPER_SHADOW.lg,
            isWide
              ? { maxWidth: 1020, height: Math.min(availSheetH, 760) }
              : isCompactLandscape
                ? { maxWidth: 960, height: availSheetH }
                : { maxWidth: 560, height: Math.min(availSheetH, 860) },
          ]}
        >
          {/* Textured dark walnut-kraft construction paper backdrop */}
          <PaperTextureLayer tone="walnut" opacity={0.82} borderRadius={RADIUS.sheet} />

          {/* Stitched Sunny-Gold Header Strip: [icon] STYLE + EARN BY PLAYING 20/76 + crimson swallowtail NEW ribbon + round stitched close */}
          <View
            style={[
              st.header,
              !isWide && st.headerCompact,
              isCompactLandscape && st.headerCompactLandscape,
            ]}
          >
            <PaperTextureLayer tone="cream" opacity={0.18} blendMode="multiply" />
            <View pointerEvents="none" style={st.headerStitchTop} />
            <View pointerEvents="none" style={st.headerStitchBottom} />
            <Icon name="delapouite/jester-hat" size={isWide ? 22 : 18} color={INK} noShadow />
            <View style={st.headerTitleRow}>
              <Text style={[st.headerTitle, !isWide && st.headerTitleCompact]}>
                STYLE
              </Text>
              <Text style={st.freeHeaderMeta} testID="style-store-free-banner" numberOfLines={1}>
                EARN BY PLAYING
              </Text>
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
                  <PaperRibbon
                    tone="crimson"
                    notches="right"
                    size="xs"
                    label={`${unseenCount} NEW`}
                    textStyle={st.headerNewPillText}
                  />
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
                onLayout={e => {
                  wideCharViewWRef.current = e.nativeEvent.layout.width;
                }}
                onContentSizeChange={w => {
                  wideCharContentWRef.current = w;
                }}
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
                    const maxScroll = Math.max(0, wideCharContentWRef.current - wideCharViewWRef.current);
                    const nextX =
                      wideCharContentWRef.current > 0 && wideCharViewWRef.current > 0
                        ? Math.min(maxScroll, wideCharScrollXRef.current + 280)
                        : wideCharScrollXRef.current + 280;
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
    backgroundColor: 'rgba(24, 18, 14, 0.76)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  sheet: {
    position: 'relative',
    width: '100%',
    backgroundColor: PAPER.walnut,
    borderRadius: RADIUS.sheet,
    borderWidth: 2,
    borderColor: PAPER.walnutBorder,
    overflow: 'hidden',
  },
  header: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PAPER.gold,
    borderBottomWidth: 2,
    borderBottomColor: PAPER.goldEdge,
    paddingHorizontal: 14,
    paddingVertical: 11,
    overflow: 'hidden',
  },
  headerCompact: {
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  headerCompactLandscape: {
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  headerStitchTop: {
    position: 'absolute',
    top: 3,
    left: 6,
    right: 6,
    height: 0,
    borderTopWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.45)',
  },
  headerStitchBottom: {
    position: 'absolute',
    bottom: 3,
    left: 6,
    right: 6,
    height: 0,
    borderTopWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.45)',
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
    width: 32,
    height: 32,
    borderRadius: 16,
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
    backgroundColor: 'rgba(54, 41, 32, 0.08)',
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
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
    paddingTop: 2,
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
    gap: 8,
    padding: 10,
    paddingTop: 8,
    minHeight: 0,
  },
  heroCol: {
    flexGrow: 0,
    flexShrink: 0,
  },
  heroColContent: {
    gap: 8,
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
    paddingTop: 2,
  },
  charPill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 5,
    backgroundColor: PAPER.walnutSurface,
    borderTopLeftRadius: 11,
    borderTopRightRadius: 11,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: PAPER.walnutBorder,
    paddingLeft: 5,
    paddingRight: 10,
    paddingVertical: 5,
  },
  charPillCompact: {
    paddingLeft: 4,
    paddingRight: 9,
    paddingVertical: 4,
    gap: 5,
  },
  charPillWide: {
    paddingLeft: 6,
    paddingRight: 11,
    paddingVertical: 5,
    gap: 6,
  },
  charPillSelected: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
    paddingVertical: 6,
    zIndex: 2,
  },
  charPillUnrescued: {
    opacity: 0.82,
    backgroundColor: '#3C3026',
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
    backgroundColor: '#A89B8B',
    borderColor: '#7A6D5E',
  },
  charPortraitRingSelected: {
    backgroundColor: PAPER.stickerWhite,
    borderColor: PAPER.stickerWhite,
  },
  charLockIcon: {
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -2,
  },
  charPillName: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.cream,
    maxWidth: 74,
  },
  charPillNameUnrescued: {
    color: '#D5C7B6',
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
    backgroundColor: PAPER.teal,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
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
    backgroundColor: PAPER.cream,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#D6C6AC',
    padding: 10,
    gap: 8,
    overflow: 'hidden',
  },
  stageCardStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 10,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  stageCardWide: {
    flex: 1,
    justifyContent: 'space-between',
  },
  stageCardCompact: {
    padding: 9,
    gap: 6,
  },
  stageCardCompactLandscape: {
    padding: 7,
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
    gap: 10,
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
    gap: 6,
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
    fontSize: 15.5,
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
  shadowboxWide: {
    flex: 1,
    minHeight: 224,
  },
  shadowboxMobile: {
    width: 118,
  },
  shadowboxCompactLandscape: {
    width: 100,
  },
  shadowboxUltraNarrow: {
    width: 98,
  },
  shadowboxCavity: {
    flex: 1,
  },
  stageBiomeImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    opacity: 0.92,
  },
  stageBiomeVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 252, 245, 0.14)',
  },
  stageInnerFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
    position: 'relative',
    flex: 1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: PAPER.gold,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  surpriseBtnCompact: {
    minHeight: 36,
    borderBottomWidth: 3.5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 5,
  },
  btnStitchGold: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.5)',
  },
  btnStitchCream: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  surpriseBtnText: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.3,
    color: INK,
  },
  surpriseBtnTextCompact: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '900',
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
    backgroundColor: PAPER.creamDeep,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftDark,
  },
  resetBtnWide: {
    width: undefined,
    minHeight: 38,
    paddingHorizontal: 12,
  },
  compactBtnNarrow: {
    paddingHorizontal: 8,
    gap: 4,
  },
  resetBtnDisabled: {
    opacity: 0.4,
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
    marginTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(56, 56, 56, 0.14)',
    paddingTop: 6,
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
    gap: 8,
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
    paddingTop: 6,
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
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: PAPER.crimson,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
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
    borderWidth: 1.5,
    borderColor: PAPER.goldDark,
    backgroundColor: PAPER.cream,
  },
  newCornerRibbonWrap: {
    position: 'absolute',
    top: 4,
    right: -2,
    zIndex: 6,
  },
  newCornerRibbonText: {
    fontSize: 8.5,
    letterSpacing: 0.6,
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
    borderColor: 'rgba(36, 105, 96, 0.35)',
  },
  itemCardStitchLocked: {
    borderColor: 'rgba(92, 68, 44, 0.22)',
  },
  wornCornerCheck: {
    position: 'absolute',
    top: 5,
    right: 5,
    zIndex: 4,
    width: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: PAPER.teal,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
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
  itemNameCompact: {
    fontSize: 11,
    lineHeight: 14,
  },
  tabBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    backgroundColor: PAPER.walnutSurface,
    borderTopLeftRadius: 11,
    borderTopRightRadius: 11,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: PAPER.walnutBorder,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  tabBtnCompact: {
    minHeight: 32,
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 4,
  },
  tabBtnUltraNarrow: {
    paddingHorizontal: 8,
    gap: 3,
  },
  tabBtnActive: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
    paddingVertical: 7,
    zIndex: 2,
  },
  tabBtnText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: PAPER.cream,
  },
  tabBtnTextCompact: {
    fontSize: 11.5,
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
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 2,
    gap: 8,
    flexShrink: 0,
  },
  swatchBarCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 2,
    paddingVertical: 2,
    gap: 8,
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
    color: COLORS.ivoryCard,
    opacity: 0.65,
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
  },
  itemCard: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D6C6AC',
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 5,
    overflow: 'visible',
  },
  itemCardCompact: {
    paddingVertical: 9,
    paddingHorizontal: 6,
    gap: 4,
  },
  itemCardEquipped: {
    backgroundColor: '#D7EDE9',
    borderColor: PAPER.tealLight,
    borderWidth: 2.5,
  },
  itemCardLocked: {
    backgroundColor: '#CFC4B2',
    borderColor: '#B5A791',
  },
  lockedThumbWrap: {
    opacity: 0.42,
  },
  itemNameLocked: {
    color: '#57534E',
  },
  lockedCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    maxWidth: '100%',
  },
  lockedCaptionText: {
    fontFamily: BODY_FONT,
    flexShrink: 1,
    fontSize: 9.5,
    fontWeight: '700',
    color: '#78716C',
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
    backgroundColor: PAPER.creamMuted,
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: PAPER.kraftDark,
    padding: 2,
    flexShrink: 0,
  },
  modeToggleBtn: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  modeToggleBtnActive: {
    backgroundColor: PAPER.cream,
    borderWidth: 1,
    borderColor: PAPER.kraftRim,
  },
  modeToggleBtn3DActive: {
    backgroundColor: PAPER.teal,
  },
  modeToggleText: {
    fontSize: 10.5,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    color: PAPER.inkMuted,
  },
  modeToggleTextActive: {
    color: INK,
  },
  modeToggleText3DActive: {
    color: COLORS.canvasWhite,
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
  threeDClipChipActive: {
    backgroundColor: '#DA6D78',
  },
});

export default StyleStoreModal;
