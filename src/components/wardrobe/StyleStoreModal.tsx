/**
 * Free Character Style Store (`StyleStoreModal`) — NShapes Tactile Storybook Locker.
 *
 * Inspired by Fortnite Locker / Brawl Stars / Cult of the Lamb:
 *  - 100% FREE: every character, hat, sunglasses, outfit, cape, prop, colorway,
 *    emote, and gameplay expression is unlocked out of the box (zero paywalls!).
 *  - Live animated hero stage with tap-to-react, 23-emotion Live Emotion Bar,
 *    8 cross-character Emote triggers, Surprise Me randomizer, and Reset.
 *  - Per-character persisted loadouts via WardrobeContext + MMKV.
 *  - Responsive split-stage desktop layout AND compact mobile portrait layout
 *    with 2+ visible cosmetic card rows on 375×667 and zero text overflow.
 *  - Strict guardrails: registered IconName keys only, zero PostHog calls,
 *    zero raw OS emojis, zero active frame loops when closed.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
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
import { useWardrobe } from '@/context/WardrobeContext';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { triggerHaptic } from '@/utils/haptics';
import { COLORS, RADIUS } from '@/utils/colors';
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
import { CHARACTERS, CHARACTERS_BY_ID } from '@/rig/characters';
import {
  COSMETICS_BY_ID,
  COSMETICS_BY_SLOT,
  resolveCosmeticColors,
} from '@/rig/cosmetics';
import { EMOTES, getEmoteById } from '@/rig/emotes';
import {
  countEquippedCosmetics,
  resolveLoadoutForRenderer,
} from '@/rig/wardrobeStore';
import { CosmeticThumb } from './CosmeticThumb';

export type StoreTabId = CosmeticSlot | 'emotes' | 'emotions';

interface StoreTabMeta {
  id: StoreTabId;
  label: string;
  icon: IconName;
}

const STORE_TABS: readonly StoreTabMeta[] = [
  { id: 'hat', label: 'Hats', icon: 'delapouite/jester-hat' },
  { id: 'eyewear', label: 'Shades', icon: 'lorc/spectacles' },
  { id: 'outfit', label: 'Outfits', icon: 'lorc/angel-outfit' },
  { id: 'cape', label: 'Capes', icon: 'lorc/angel-wings' },
  { id: 'prop', label: 'Props', icon: 'lorc/crystal-wand' },
  { id: 'emotes', label: 'Emotes', icon: 'delapouite/party-popper' },
  { id: 'emotions', label: 'Faces', icon: 'lorc/drama-masks' },
];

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

const INK = COLORS.slateCharcoal;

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
  const isWide = viewportW >= 820;
  const isUltraNarrow = viewportW < 360;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();

  const {
    loadouts,
    storeCharacter,
    setStoreCharacter,
    equipCosmetic,
    setSwatch,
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
  const [stageCaption, setStageCaption] = useState<string>('Tap fighter to react!');

  const wasVisibleRef = useRef(false);
  const reactionSeqRef = useRef(0);
  const tapCountRef = useRef(0);
  const captionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const activeCharacter = CHARACTERS_BY_ID[activeCharId];
  const activeLoadout = loadouts[activeCharId];
  const equippedCount = countEquippedCosmetics(activeLoadout);

  const { equipped, colorOverrides } = useMemo(
    () => resolveLoadoutForRenderer(activeLoadout),
    [activeLoadout]
  );

  const isCosmeticSlotTab =
    activeTab === 'hat' ||
    activeTab === 'eyewear' ||
    activeTab === 'outfit' ||
    activeTab === 'cape' ||
    activeTab === 'prop';

  const currentSlotItems: readonly CosmeticItemDef[] = useMemo(() => {
    if (!isCosmeticSlotTab) return [];
    return COSMETICS_BY_SLOT[activeTab];
  }, [activeTab, isCosmeticSlotTab]);

  const activeSlotEquippedItem = isCosmeticSlotTab
    ? activeLoadout?.[activeTab]
      ? COSMETICS_BY_ID[activeLoadout[activeTab]!] ?? null
      : null
    : null;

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
      triggerReaction('entrance');
      flashCaption(`Styling ${CHARACTERS_BY_ID[charId].name}`);
    },
    [setStoreCharacter, triggerReaction, flashCaption]
  );

  const handleEquipItem = useCallback(
    (slot: CosmeticSlot, item: CosmeticItemDef | null) => {
      triggerHaptic('light');
      if (!item) {
        sfx('deselect');
        equipCosmetic(activeCharId, slot, null);
        flashCaption(`Cleared ${slot}`);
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
      flashCaption(`Equipped ${item.name} — FREE!`);
    },
    [activeCharId, activeLoadout, equipCosmetic, pulseStagePop, triggerReaction, flashCaption]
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

  const handlePlayEmote = useCallback(
    (emote: EmoteDef) => {
      sfx('rainbow');
      triggerHaptic('light');
      setSelectedEmotion(null);
      setActiveEmote(emote);
      setEmotePlayId((n) => n + 1);
      flashCaption(`Emote: ${emote.name}`);
    },
    [flashCaption]
  );

  const handleStopEmote = useCallback(() => {
    sfx('deselect');
    setActiveEmote(null);
    flashCaption('Emote stopped');
  }, [flashCaption]);

  const handleToggleFavoriteEmote = useCallback(
    (emote: EmoteDef) => {
      sfx('click');
      const isFav = activeLoadout?.favoriteEmoteId === emote.id;
      setFavoriteEmote(activeCharId, isFav ? null : emote.id);
      flashCaption(isFav ? `Unpinned ${emote.name}` : `Pinned ${emote.name} as favorite!`);
    },
    [activeCharId, activeLoadout?.favoriteEmoteId, setFavoriteEmote, flashCaption]
  );

  const handleHeroTap = useCallback(() => {
    sfx('click');
    triggerHaptic('light');
    setActiveEmote(null);
    setSelectedEmotion(null);
    const next = TAP_REACTIONS[tapCountRef.current % TAP_REACTIONS.length];
    tapCountRef.current += 1;
    triggerReaction(next.type);
    pulseStagePop();
    flashCaption(next.label);
  }, [triggerReaction, pulseStagePop, flashCaption]);

  const handleSurpriseMe = useCallback(() => {
    sfx('unlock');
    triggerHaptic('medium');
    const rolled = randomizeCharacter(activeCharId, {
      bySlot: COSMETICS_BY_SLOT,
      emotes: EMOTES,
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
  }, [activeCharId, activeCharacter.name, randomizeCharacter, triggerReaction, pulseStagePop, flashCaption]);

  const handleReset = useCallback(() => {
    sfx('back');
    triggerHaptic('light');
    resetCharacter(activeCharId);
    setActiveEmote(null);
    setSelectedEmotion(null);
    triggerReaction('relief');
    flashCaption(`Reset ${activeCharacter.name} to natural look`);
  }, [activeCharId, activeCharacter.name, resetCharacter, triggerReaction, flashCaption]);

  if (!visible) return null;

  const heroSize = isWide ? 228 : isUltraNarrow ? 88 : 104;
  const thumbSize = isWide ? 54 : 44;
  const gridCardWidth = isWide ? '31.5%' : isUltraNarrow ? '47.5%' : '31.2%';
  const charPortraitSize = isWide ? 34 : 26;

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
      {QUICK_EMOTION_IDS.map((emoId) => {
        const meta = EMOTION_META[emoId];
        const isOn = selectedEmotion === emoId;
        return (
          <TouchableOpacity
            key={emoId}
            testID={`style-store-quick-emotion-${emoId}`}
            onPress={() => {
              sfx('click');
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

  const heroPanel = (
    <View style={[st.heroCol, isWide && st.heroColWide]}>
      {/* 6-Character Switcher Strip with live wardrobe mini-portraits (fixed height, zero vertical stretch!) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={st.charRowScroll}
        contentContainerStyle={st.charRow}
        testID="style-store-char-switcher"
      >
        {CHARACTERS.map((char) => {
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
                !isWide && st.charPillCompact,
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
                  size={charPortraitSize}
                  animate={false}
                  lightweight
                  closeup="face"
                />
              </View>
              <Text
                style={[st.charPillName, isSelected && st.charPillNameSelected]}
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
        })}
      </ScrollView>

      {/* Hero Live Animated Showcase Stage (Desktop: tall showcase; Mobile: compact 2-col card so 2 full catalog rows show!) */}
      {isWide ? (
        <View style={[st.stageCard, st.stageCardWide]} testID="style-store-hero-stage">
          <View style={st.stageHeaderRow}>
            <View style={st.stageTitleCol}>
              <Text style={st.stageCharName} numberOfLines={1}>
                {activeCharacter.name}
              </Text>
              <Text style={st.stageCharTag} numberOfLines={1}>
                {activeCharacter.tagline}
              </Text>
            </View>
            <View style={st.stageWornPill}>
              <Text style={st.stageWornText}>{equippedCount}/5 WORN</Text>
            </View>
          </View>

          <Pressable
            testID="style-store-hero-tap"
            onPress={handleHeroTap}
            accessibilityRole="button"
            accessibilityLabel={`Tap ${activeCharacter.name} to react`}
            style={[
              st.stageSpotlight,
              st.stageSpotlightWide,
              Platform.OS === 'web' && { cursor: 'pointer' as any },
            ]}
          >
            <View style={st.stageFloorHalo} pointerEvents="none" />
            <Animated.View style={stagePopStyle}>
              <SkeletalRigRenderer
                character={activeCharacter}
                equipped={equipped}
                colorOverrides={colorOverrides}
                size={heroSize}
                emotion={selectedEmotion}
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

          <View style={st.captionRow}>
            <Text style={st.captionText} numberOfLines={1}>
              {selectedEmotion
                ? `Face: ${EMOTION_META[selectedEmotion].label}`
                : stageCaption}
            </Text>
            {activeEmote && (
              <TouchableOpacity
                testID="style-store-stop-emote"
                onPress={handleStopEmote}
                style={st.stopEmoteChip}
              >
                <Text style={st.stopEmoteText}>Stop Emote</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={st.actionRow}>
            <TouchableOpacity
              testID="style-store-surprise"
              onPress={handleSurpriseMe}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Surprise outfit for ${activeCharacter.name}`}
              style={st.surpriseBtn}
            >
              <Icon name="delapouite/rolling-dices" size={16} color={INK} noShadow />
              <Text style={st.surpriseBtnText} numberOfLines={1}>
                Surprise Me!
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="style-store-reset"
              onPress={handleReset}
              disabled={equippedCount === 0 && !activeEmote && !selectedEmotion}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Reset ${activeCharacter.name} cosmetics`}
              style={[
                st.resetBtn,
                equippedCount === 0 && !activeEmote && !selectedEmotion && st.resetBtnDisabled,
              ]}
            >
              <Icon name="lorc/recycle" size={15} color={INK} noShadow />
              <Text style={st.resetBtnText}>Reset</Text>
            </TouchableOpacity>
          </View>

          <View style={st.quickEmotionWrap}>
            <Text style={st.quickEmotionLabel}>LIVE EMOTIONS</Text>
            {quickEmotionStrip}
          </View>
        </View>
      ) : (
        <View style={[st.stageCard, st.stageCardCompact]} testID="style-store-hero-stage">
          <View style={st.mobileStageTop}>
            <Pressable
              testID="style-store-hero-tap"
              onPress={handleHeroTap}
              accessibilityRole="button"
              accessibilityLabel={`Tap ${activeCharacter.name} to react`}
              style={[
                st.stageSpotlight,
                isUltraNarrow ? st.stageSpotlightUltraNarrow : st.stageSpotlightMobile,
                Platform.OS === 'web' && { cursor: 'pointer' as any },
              ]}
            >
              <View style={st.stageFloorHaloCompact} pointerEvents="none" />
              <Animated.View style={stagePopStyle}>
                <SkeletalRigRenderer
                  character={activeCharacter}
                  equipped={equipped}
                  colorOverrides={colorOverrides}
                  size={heroSize}
                  emotion={selectedEmotion}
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

            <View style={st.mobileStageSide}>
              <View style={st.stageHeaderRow}>
                <Text style={st.stageCharNameCompact} numberOfLines={1}>
                  {activeCharacter.name}
                </Text>
                <View style={st.stageWornPill}>
                  <Text style={st.stageWornText}>{equippedCount}/5 WORN</Text>
                </View>
              </View>

              <Text style={st.captionTextCompact} numberOfLines={2}>
                {selectedEmotion
                  ? `Face: ${EMOTION_META[selectedEmotion].label}`
                  : stageCaption}
              </Text>

              <View style={st.actionRowCompact}>
                <TouchableOpacity
                  testID="style-store-surprise"
                  onPress={handleSurpriseMe}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`Surprise outfit for ${activeCharacter.name}`}
                  style={[
                    st.surpriseBtn,
                    st.surpriseBtnCompact,
                    isUltraNarrow && st.compactBtnNarrow,
                  ]}
                >
                  <Icon name="delapouite/rolling-dices" size={14} color={INK} noShadow />
                  <Text style={st.surpriseBtnTextCompact} numberOfLines={1}>
                    {isUltraNarrow ? 'Mix!' : 'Surprise!'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="style-store-reset"
                  onPress={handleReset}
                  disabled={equippedCount === 0 && !activeEmote && !selectedEmotion}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`Reset ${activeCharacter.name} cosmetics`}
                  style={[
                    st.resetBtn,
                    st.resetBtnCompact,
                    isUltraNarrow && st.compactBtnNarrow,
                    equippedCount === 0 && !activeEmote && !selectedEmotion && st.resetBtnDisabled,
                  ]}
                >
                  <Icon name="lorc/recycle" size={14} color={INK} noShadow />
                  <Text style={st.resetBtnTextCompact}>Reset</Text>
                </TouchableOpacity>
              </View>

              {activeEmote && (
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

          <View style={st.quickEmotionWrapCompact}>{quickEmotionStrip}</View>
        </View>
      )}
    </View>
  );

  const catalogPanel = (
    <View style={[st.catalogCol, isWide && st.catalogColWide]}>
      {/* Category Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={st.tabStrip}
        style={st.tabStripScroll}
        testID="style-store-tabs"
      >
        {STORE_TABS.map((t) => {
          const isOn = activeTab === t.id;
          const hasEquippedInSlot =
            t.id !== 'emotes' && t.id !== 'emotions' && Boolean(activeLoadout?.[t.id]);
          return (
            <TouchableOpacity
              key={t.id}
              testID={`style-store-tab-${t.id}`}
              onPress={() => {
                sfx('click');
                setActiveTab(t.id);
              }}
              activeOpacity={0.85}
              accessibilityRole="tab"
              accessibilityState={{ selected: isOn }}
              style={[st.tabBtn, isOn && st.tabBtnActive]}
            >
              <Icon
                name={t.icon}
                size={14}
                color={isOn ? INK : COLORS.canvasWhite}
                noShadow
              />
              <Text style={[st.tabBtnText, isOn && st.tabBtnTextActive]}>{t.label}</Text>
              {hasEquippedInSlot && <View style={st.tabEquippedDot} />}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Free Colorway Swatch Picker when equipped cosmetic supports swatches */}
      {isCosmeticSlotTab &&
        activeSlotEquippedItem &&
        activeSlotEquippedItem.swatches &&
        activeSlotEquippedItem.swatches.length > 0 && (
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
              <TouchableOpacity
                testID="style-store-swatch-default"
                onPress={() => handleSelectSwatch(activeTab, null, 'Classic')}
                style={[st.swatchChip, !activeSlotSwatchId && st.swatchChipActive]}
              >
                <View
                  style={[
                    st.swatchDot,
                    { backgroundColor: activeSlotEquippedItem.defaultColors.primary },
                  ]}
                />
                <Text style={st.swatchChipText}>Classic</Text>
              </TouchableOpacity>
              {activeSlotEquippedItem.swatches.map((sw) => {
                const isSwOn = activeSlotSwatchId === sw.id;
                return (
                  <TouchableOpacity
                    key={sw.id}
                    testID={`style-store-swatch-${sw.id}`}
                    onPress={() => handleSelectSwatch(activeTab, sw.id, sw.name)}
                    style={[st.swatchChip, isSwOn && st.swatchChipActive]}
                  >
                    <View
                      style={[st.swatchDot, { backgroundColor: sw.colors.primary }]}
                    />
                    <Text style={st.swatchChipText}>{sw.name}</Text>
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

            {/* All 100% Free Cosmetics for this slot */}
            {currentSlotItems.map((item) => {
              const isEquipped = activeLoadout?.[activeTab] === item.id;
              const thumbColors = isEquipped
                ? resolveCosmeticColors(item, activeSlotSwatchId)
                : item.defaultColors;
              return (
                <TouchableOpacity
                  key={item.id}
                  testID={`style-store-item-${item.id}`}
                  onPress={() => handleEquipItem(activeTab, item)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isEquipped }}
                  accessibilityLabel={`${item.name}, free${isEquipped ? ', equipped' : ''}`}
                  style={[
                    st.itemCard,
                    !isWide && st.itemCardCompact,
                    { width: gridCardWidth },
                    isEquipped && st.itemCardEquipped,
                  ]}
                >
                  <CosmeticThumb
                    item={item}
                    colors={thumbColors}
                    characterId={activeCharId}
                    size={thumbSize}
                  />
                  <Text style={st.itemName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  {isWide && (
                    <Text style={st.itemTagline} numberOfLines={2}>
                      {item.tagline}
                    </Text>
                  )}
                  <View style={[st.pricePill, isEquipped && st.equippedPill]}>
                    <Text style={[st.pricePillText, isEquipped && st.equippedPillText]}>
                      {isEquipped ? '✓ WORN' : 'FREE'}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {activeTab === 'emotes' && (
          <View style={st.emoteList} testID="style-store-grid-emotes">
            {EMOTES.map((emote) => {
              const isPlaying = activeEmote?.id === emote.id;
              const isFav = activeLoadout?.favoriteEmoteId === emote.id;
              return (
                <View
                  key={emote.id}
                  style={[st.emoteCard, isPlaying && st.emoteCardPlaying]}
                >
                  <TouchableOpacity
                    testID={`style-store-emote-${emote.id}`}
                    onPress={() => handlePlayEmote(emote)}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`Play ${emote.name} emote`}
                    style={st.emoteCardMain}
                  >
                    <View style={[st.emoteIconBox, isPlaying && st.emoteIconBoxPlaying]}>
                      <Icon name={emote.icon} size={22} color={INK} noShadow />
                    </View>
                    <View style={st.emoteTextCol}>
                      <View style={st.emoteTitleRow}>
                        <Text style={st.emoteName} numberOfLines={1}>
                          {emote.name}
                        </Text>
                        <View style={[st.pricePill, isPlaying && st.equippedPill]}>
                          <Text style={[st.pricePillText, isPlaying && st.equippedPillText]}>
                            {isPlaying ? 'PLAYING' : 'FREE'}
                          </Text>
                        </View>
                      </View>
                      <Text style={st.emoteTagline} numberOfLines={2}>
                        {emote.tagline}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID={`style-store-emote-fav-${emote.id}`}
                    onPress={() => handleToggleFavoriteEmote(emote)}
                    accessibilityRole="button"
                    accessibilityLabel={isFav ? `Unpin ${emote.name}` : `Pin ${emote.name}`}
                    style={[st.favBtn, isFav && st.favBtnOn]}
                  >
                    <Icon
                      name="lorc/flat-star"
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
                      setActiveEmote(null);
                      setSelectedEmotion(isOn ? null : meta.id);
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

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          st.backdrop,
          {
            paddingTop: Math.max(insets.top, 6),
            paddingBottom: Math.max(insets.bottom, 6),
          },
        ]}
      >
        <View
          testID="style-store-modal"
          style={[
            st.sheet,
            isWide
              ? { maxWidth: 1020, height: Math.min(viewportH - 28, 760) }
              : { maxWidth: 560, height: Math.min(viewportH - 12, 860) },
          ]}
        >
          {/* Storybook Store Header */}
          <View style={[st.header, !isWide && st.headerCompact]}>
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
              </View>
              <Text style={st.headerSubtitle}>
                {isWide
                  ? 'Every look, hat, shade, outfit, cape & emote unlocked for all 6 critters'
                  : 'All looks & emotes free for all 6 critters'}
              </Text>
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

          {/* Responsive Body: 2-Column Split on Desktop Web, Compact Stacked Locker on Mobile */}
          {isWide ? (
            <View style={st.wideBody}>
              {heroPanel}
              {catalogPanel}
            </View>
          ) : (
            <View style={st.mobileBody}>
              {heroPanel}
              {catalogPanel}
            </View>
          )}
        </View>
      </View>
    </Modal>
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
    backgroundColor: 'rgba(18, 18, 18, 0.72)',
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
    backgroundColor: COLORS.deepOnyx,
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
    opacity: 0.82,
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
  wideBody: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 12,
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
    gap: 6,
    flexShrink: 0,
  },
  heroColWide: {
    width: 384,
    gap: 8,
    flexShrink: 0,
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
    gap: 6,
    borderBottomWidth: 4,
  },
  mobileStageTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mobileStageSide: {
    flex: 1,
    minWidth: 0,
    gap: 5,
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
    backgroundColor: COLORS.paperBeige,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#D6CFC4',
    paddingVertical: 6,
    position: 'relative',
    overflow: 'visible',
  },
  stageSpotlightWide: {
    flex: 1,
    minHeight: 248,
  },
  stageSpotlightMobile: {
    width: 114,
    height: 112,
    paddingVertical: 2,
    flexShrink: 0,
  },
  stageSpotlightUltraNarrow: {
    width: 94,
    height: 94,
    paddingVertical: 2,
    flexShrink: 0,
  },
  stageFloorHalo: {
    position: 'absolute',
    width: 156,
    height: 156,
    borderRadius: 78,
    backgroundColor: 'rgba(255, 222, 0, 0.16)',
  },
  stageFloorHaloCompact: {
    position: 'absolute',
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: 'rgba(255, 222, 0, 0.18)',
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
    minHeight: 34,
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
    minHeight: 34,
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
    paddingTop: 5,
  },
  quickEmotionScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  quickEmotionLabel: {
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
  tabStripScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  tabStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 1,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    minHeight: 34,
    backgroundColor: COLORS.walnutSurface,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: COLORS.walnutBorder,
    paddingHorizontal: 6.5,
    paddingVertical: 5,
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
  tabBtnTextActive: {
    color: INK,
    fontWeight: '900',
  },
  tabEquippedDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.25,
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
    backgroundColor: COLORS.deepOnyx,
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
});

export default StyleStoreModal;
