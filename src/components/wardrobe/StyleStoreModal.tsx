/**
 * Free Character Style Store (`StyleStoreModal`) — TrioEvo Tactile Storybook Locker.
 * Live animated hero stage, 23-emotion bar, emotes, per-character MMKV loadouts,
 * responsive desktop split-stage & mobile portrait layout, and zero loops when closed.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image, Platform, Pressable, ScrollView, StyleSheet, Text, View,
  useWindowDimensions, type DimensionValue,
} from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { Circle, Path, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { CraftIcon, PaperStandee, PaperTextureLayer, type CraftIconName } from '@/components/papercraft';
import { NB3_HUB_ASSETS } from '@/components/papercraft/nb3HubAssets';
import type { BiomeId } from '@/utils/biomes';
import { AnimatedDisclosure, TactilePressable } from '@/components/ui';
import { useWardrobe } from '@/context/WardrobeContext';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { loadSummitProgress } from '@/lab/progress';
import { labDifficultyRank } from '@/lab/difficulty';
import { lookHint, lookOf } from '@/lab/looks';
import { heroWhoBrings } from '@/lab/signatures';
import type { CharacterName } from '@/types';
import { sfx } from '@/audio';
import { triggerHaptic } from '@/utils/haptics';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { WEB_POINTER } from '@/utils/webStyle';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  BTN_PRESS, EASE, MS, OVERLAP, PHASE, SCALE, SPRING, SQUASH_TIER,
  reducedFadeMs, stayTiming, volumeScale,
} from '@/utils/motion';
import {
  EMOTION_LIST, EMOTION_META, SkeletalRigRenderer, resolveRigCharacterId,
  type CosmeticItemDef, type CosmeticSlot, type EmoteDef, type RigCharacterId,
  type RigEmotionCategory, type RigEmotionId, type RigReactionType,
} from '@/rig';
import { EYE_STYLES, EYE_STYLES_BY_ID } from '@/rig/emotions';
import {
  COSMETIC_SLOTS, type CharacterAppearanceDef, type EyeStyleDef, type EyeStyleSelection, type WardrobeLoadout,
} from '@/rig/types';
import { CHARACTERS, CHARACTERS_BY_ID } from '@/rig/characters';
import { COSMETICS_BY_ID, COSMETICS_BY_SLOT, getCosmeticSwatchOptions, resolveCosmeticColors } from '@/rig/cosmetics';
import {
  ALL_WARDROBE_ASSET_KEYS, cosmeticAssetKey, emoteAssetKey, eyeAssetKey,
  type WardrobeAssetKey,
} from '@/rig/cosmeticUnlocks';
import { EMOTES, getEmoteById } from '@/rig/emotes';
import {
  areLoadoutsEqual, cleanEyeStyle, countEquippedCosmetics, hasCustomWardrobeStyle, resolveLoadoutForRenderer,
} from '@/rig/wardrobeStore';
import { CosmeticThumb } from './CosmeticThumb';
import {
  EyeFaceThumb, HubPlate, LockedHintLabel, LockedPadlockGlyph, StoreGridTile,
  cancelShared, isSwatchSelected, useRigStageFeedback, wardrobeSt,
} from './wardrobeShared';

import { IRISES, coatsFor } from '@/heroes/coats';
import { HERO_FEEL } from '@/heroes/souls';

export type StoreTabId = CosmeticSlot | 'coats' | 'eyes' | 'emotes' | 'emotions';
type EmotionMetaItem = typeof EMOTION_LIST[number];
interface StoreTabMeta { id: StoreTabId; label: string; icon: IconName; craftIcon?: CraftIconName }

const OUTFIT_TABS: readonly StoreTabMeta[] = [
  { id: 'hat', label: 'Hats', icon: 'delapouite/jester-hat', craftIcon: 'hat' },
  { id: 'eyewear', label: 'Shades', icon: 'lorc/spectacles', craftIcon: 'shades' },
  { id: 'neck', label: 'Neck', icon: 'lorc/gem-pendant', craftIcon: 'scarf' },
  { id: 'outfit', label: 'Outfits', icon: 'lorc/angel-outfit', craftIcon: 'tunic' },
  { id: 'cape', label: 'Capes', icon: 'lorc/angel-wings', craftIcon: 'cape' },
  { id: 'prop', label: 'Props', icon: 'lorc/crystal-wand', craftIcon: 'wand' },
];
const STYLE_TABS: readonly StoreTabMeta[] = [
  { id: 'coats', label: 'Coats', icon: 'delapouite/sparkles', craftIcon: 'dice' },
  { id: 'eyes', label: 'Eyes', icon: 'delapouite/sparkles', craftIcon: 'eye' },
  { id: 'emotes', label: 'Emotes', icon: 'delapouite/party-popper', craftIcon: 'sparkles' },
  { id: 'emotions', label: 'Faces', icon: 'lorc/drama-masks', craftIcon: 'jester' },
];
const STORE_TABS: readonly StoreTabMeta[] = [...OUTFIT_TABS, ...STYLE_TABS];

const QUICK_EMOTION_IDS: readonly RigEmotionId[] = [
  'confident', 'mistake_oops', 'counter_parry', 'shield_block', 'fired_up',
  'ecstatic_joy', 'cool_shades', 'silly_blep', 'pet_blush', 'pain_wince',
  'phew_relief', 'heal_bliss', 'victory_proud', 'sleepy_doze',
];
const EMOTION_CATS = ['all', 'combat', 'feedback', 'celebration', 'ambient', 'playful'] as const;
const EMOTION_CATEGORY_LABELS: Readonly<Record<RigEmotionCategory | 'all', string>> = {
  all: 'All (23)', combat: 'Combat', feedback: 'Reactions',
  celebration: 'Victory', ambient: 'Ambient', playful: 'Playful',
};
const TAP_REACTIONS: readonly [RigReactionType, string][] = [
  ['pet', 'Pet Blush!'], ['joy', 'Happy Hop!'], ['silly', 'Silly Blep!'],
  ['cool', 'Too Cool!'], ['dizzy_joy', '5x Zoomie Spin!'],
];
const FIGHTER_STAGE_BIOME: Readonly<Record<RigCharacterId, BiomeId>> = {
  orange_tabby: 'meadow', sly_fox: 'woods', panda: 'woods', emperor_penguin: 'peaks',
  corgi: 'meadow', axolotl: 'summit', cairn_turtle: 'canyon', ember_tiger: 'canyon',
  plump_pig: 'meadow', bandit_raccoon: 'woods', crafty_platypus: 'summit',
  chill_capybara: 'summit', sleepy_sloth: 'woods', march_hare: 'meadow', monkey: 'woods',
};
const BIOME_BACKDROP_SKY: Readonly<Record<BiomeId, string>> = {
  meadow: '#DCEEF6', woods: '#D8E8D6', canyon: '#F3DFC8', peaks: '#DCEAF5', summit: '#CFD8EA',
};

const INK = PAPER.ink;
const IS_JEST_ENV = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const IRIS_OPTIONS: readonly { id: string | null; name: string; color: string }[] = [{ id: null, name: 'Natural', color: '#8A4B2A' }, ...IRISES];
const EMPTY_EYE_STYLES: readonly EyeStyleDef[] = [];
const EMPTY_EMOTES: readonly EmoteDef[] = [];
const EMPTY_EMOTIONS: readonly EmotionMetaItem[] = [];
const lockedHeroHint = (name: string): string => {
  const bringer = heroWhoBrings(name as CharacterName);
  return bringer ? `Win a climb with ${bringer} and ${name} joins your team!` : 'Win a climb to bring in a new hero!';
};

/** Whose look it is in, and one star for each step of difficulty. */
const unlockShortHintFor = (key: WardrobeAssetKey): string => {
  const look = lookOf(key);
  return look ? `${look.hero.split(' ').pop()} ${'★'.repeat(labDifficultyRank(look.difficulty) + 1)}` : '';
};
const unlockFullHintFor = lookHint;

export interface StyleStoreStageMetrics {
  sheetHeight: number;
  stageHeight: number;
  heroSize: number;
}

/**
 * Compute Dressing Room showcase dimensions so the dressed-up hero fills ~40% of
 * mobile portrait sheet height (~200–255px hero) and ~270–310px on wide desktop,
 * adapting cleanly on short landscape screens.
 */
export function computeStyleStoreStageMetrics(opts: {
  availSheetH: number;
  contentW: number;
  isWide: boolean;
  isCompactLandscape: boolean;
  isUltraNarrow: boolean;
}): StyleStoreStageMetrics {
  const { availSheetH, contentW, isWide, isCompactLandscape, isUltraNarrow } = opts;
  if (isWide) {
    const sheetHeight = Math.min(availSheetH, 760);
    const stageHeight = Math.round(Math.max(300, Math.min(410, sheetHeight * 0.50)));
    const heroSize = Math.round(Math.max(270, Math.min(310, stageHeight * 0.80)));
    return { sheetHeight, stageHeight, heroSize };
  }
  if (isCompactLandscape) {
    const sheetHeight = availSheetH;
    const stageHeight = Math.round(Math.max(156, Math.min(230, sheetHeight * 0.56)));
    const maxInnerH = Math.max(120, stageHeight - 32);
    const heroSize = Math.round(Math.max(120, Math.min(188, maxInnerH, stageHeight * 0.78, Math.max(120, contentW - 44))));
    return { sheetHeight, stageHeight, heroSize };
  }
  const sheetHeight = Math.min(availSheetH, 860);
  const stageHeight = Math.round(Math.max(190, Math.min(350, sheetHeight * 0.40)));
  const maxInnerH = Math.max(140, stageHeight - 32);
  const targetHero = Math.max(isUltraNarrow ? 164 : 200, Math.round(stageHeight * 0.78));
  const maxWidthHero = Math.max(140, Math.round((contentW - 28) * 0.74));
  const heroSize = Math.round(Math.max(140, Math.min(255, maxInnerH, targetHero, maxWidthHero)));
  return { sheetHeight, stageHeight, heroSize };
}

function sortCatalog<T extends { id: string }>(
  list: readonly T[], isUnlocked: (id: T['id']) => boolean,
  toKey: (id: T['id']) => WardrobeAssetKey, unseen: ReadonlySet<WardrobeAssetKey>
): T[] {
  const rank = (id: T['id']) => (!isUnlocked(id) ? 2 : unseen.has(toKey(id)) ? 0 : 1);
  return [...list].sort((a, b) => rank(a.id) - rank(b.id));
}

function loadRescuedFighterSet(): ReadonlySet<RigCharacterId> {
  const out = new Set<RigCharacterId>(['orange_tabby']);
  try {
    for (const name of loadSummitProgress().heroes) {
      const id = resolveRigCharacterId(name);
      if (id) out.add(id);
    }
  } catch { /* ignore storage failures in isolated test harnesses */ }
  return out;
}

function computeVisibleCharRange(scrollX: number, viewW: number, stride: number, total: number, isWide: boolean) {
  const safeStride = Math.max(64, stride);
  const safeViewW = Math.max(viewW, safeStride * 3);
  const left = isWide ? 160 : safeStride;
  const right = isWide ? 160 : Math.round(safeStride * 1.2);
  return {
    start: Math.max(0, Math.floor((scrollX - left) / safeStride)),
    end: Math.min(total - 1, Math.floor((scrollX + safeViewW + right) / safeStride)),
  };
}

interface StyleStoreCharPillProps {
  char: CharacterAppearanceDef; loadout: WardrobeLoadout | undefined; isSelected: boolean;
  isRescued: boolean; isWide: boolean; isMobilePortrait: boolean; mobileTabW: number;
  isUltraNarrow: boolean; charPortraitSize: number; renderPortrait: boolean;
  onSelect: (charId: RigCharacterId) => void;
}

const StyleStoreCharPill: React.FC<StyleStoreCharPillProps> = React.memo(
  function StyleStoreCharPill({
    char, loadout, isSelected, isRescued, isWide, isMobilePortrait,
    mobileTabW, isUltraNarrow, charPortraitSize, renderPortrait, onSelect,
  }) {
    const hideUnrescuedIdentity = !isRescued;
    const charResolved = useMemo(() => (renderPortrait ? resolveLoadoutForRenderer(loadout) : null), [renderPortrait, loadout]);
    const wornCount = countEquippedCosmetics(loadout);
    const handlePress = useCallback(() => onSelect(char.id), [char.id, onSelect]);
    const wornSuffix = wornCount > 0 ? `, ${wornCount} cosmetics equipped` : '';

    return (
      <TactilePressable
        testID={`style-store-char-${char.id}`} onPress={handlePress} translateY={BTN_PRESS.smallTranslateY}
        accessibilityRole="button" accessibilityState={{ selected: isSelected }}
        accessibilityLabel={
          hideUnrescuedIdentity
            ? `${lockedHeroHint(char.name)}${wornSuffix}`
            : `Switch to ${char.name}${wornSuffix}`
        }
        style={[
          st.charPill, isWide ? st.charPillWide : st.charPillCompact,
          isMobilePortrait && { width: mobileTabW, justifyContent: 'center' },
          !renderPortrait && st.charPillOffscreenFallback,
          hideUnrescuedIdentity && { opacity: 0.9 },
          isSelected && st.tabActiveRaise,
        ]}
      >
        {renderPortrait && <HubPlate kind={isSelected ? 'tabGold' : 'tabDark'} />}
        <View style={st.charPortraitWrap}>
          <View
            style={[
              st.charPortraitRing,
              { width: charPortraitSize, height: charPortraitSize, borderRadius: charPortraitSize / 2 },
              hideUnrescuedIdentity && st.charPortraitRingUnrescued,
            ]}
          >
            {renderPortrait && charResolved ? (
              <SkeletalRigRenderer
                character={char} equipped={charResolved.equipped} colorOverrides={charResolved.colorOverrides}
                eyeStyle={charResolved.eyeStyle} coat={charResolved.coat} iris={charResolved.iris} silhouette={hideUnrescuedIdentity}
                size={charPortraitSize} animate={false} lightweight closeup="face"
              />
            ) : (
              <View style={{ width: charPortraitSize, height: charPortraitSize, borderRadius: charPortraitSize / 2, backgroundColor: hideUnrescuedIdentity ? '#6E6050' : char.palette.base, opacity: 0.72 }} />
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
            st.charPillName, isWide ? st.charPillNameWide : st.charPillNameCompact, isUltraNarrow && { fontSize: 9.5 },
            hideUnrescuedIdentity && { color: '#D7C9B8' }, isSelected && st.tabTextActive,
          ]}
          numberOfLines={1}
        >
          {hideUnrescuedIdentity ? 'Locked' : char.name.replace('Orange ', '').replace('Emperor ', '')}
        </Text>
        {wornCount > 0 && <View style={st.charWornDot}><Text style={st.charWornDotText}>{wornCount}</Text></View>}
      </TactilePressable>
    );
  },
  (prev, next) =>
    prev.char === next.char && prev.isSelected === next.isSelected && prev.isRescued === next.isRescued &&
    prev.isWide === next.isWide && prev.isMobilePortrait === next.isMobilePortrait &&
    prev.mobileTabW === next.mobileTabW && prev.isUltraNarrow === next.isUltraNarrow &&
    prev.charPortraitSize === next.charPortraitSize && prev.renderPortrait === next.renderPortrait &&
    prev.onSelect === next.onSelect && areLoadoutsEqual(prev.loadout, next.loadout)
);

export interface StyleStoreModalProps {
  visible: boolean;
  onClose: () => void;
  /** Optional initial fighter to focus when opening */
  initialCharacter?: RigCharacterId | string;
  /** Optional active-save unlocked fighters override (e.g. a dev save) */
  unlockedFighters?: readonly string[] | null;
  /** Internal test hook: override `useModalMotion` instant-close in Jest. */
  instantMotion?: boolean;
}

type ModalMotionStyles = ReturnType<typeof useModalMotion>;

interface StyleStoreModalInnerProps extends Omit<StyleStoreModalProps, 'instantMotion'> {
  closing: boolean;
  motionBackdropStyle: ModalMotionStyles['backdropStyle'];
  motionPanelStyle: ModalMotionStyles['panelStyle'];
}

/**
 * Lightweight closed shell with `useModalMotion`: keeps Wardrobe hooks and rig unmounted
 * when closed while letting the sheet play out its full animated exit on close.
 */
export const StyleStoreModal: React.FC<StyleStoreModalProps> = (props) => {
  const motion = useModalMotion(props.visible, {
    travelY: 24,
    ...(props.instantMotion !== undefined ? { instant: props.instantMotion } : {}),
  });
  if (!motion.rendered) return null;
  return (
    <StyleStoreModalInner
      visible={props.visible}
      onClose={props.onClose}
      initialCharacter={props.initialCharacter}
      unlockedFighters={props.unlockedFighters}
      closing={motion.closing}
      motionBackdropStyle={motion.backdropStyle}
      motionPanelStyle={motion.panelStyle}
    />
  );
};

const StyleStoreModalInner: React.FC<StyleStoreModalInnerProps> = ({
  visible, onClose, initialCharacter, unlockedFighters,
  closing, motionBackdropStyle, motionPanelStyle,
}) => {
  const insets = usePWASafeAreaInsets();
  const { width: viewportW, height: viewportH } = useWindowDimensions();
  const isWide = viewportW >= 820 && viewportH >= 540;
  const isCompactLandscape = !isWide && viewportW > viewportH && viewportW >= 560 && viewportH < 540;
  const isSideBySide = isWide || isCompactLandscape;
  const isUltraNarrow = viewportW < 360;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();

  const {
    loadouts, unlockedAssets, unseenAssets, unseenCount, isAssetNew, markAssetSeen,
    isCosmeticUnlocked, isEyeStyleUnlocked, isEmoteUnlocked, storeCharacter, setStoreCharacter,
    equipCosmetic, setSwatch, setEyeStyle, setLook, setFavoriteEmote, randomizeCharacter, resetCharacter,
  } = useWardrobe();

  const [activeCharId, setActiveCharId] = useState<RigCharacterId>(
    () => resolveRigCharacterId(initialCharacter) ?? storeCharacter ?? 'orange_tabby'
  );
  const [activeTab, setActiveTab] = useState<StoreTabId>('hat');
  const [selectedEmotion, setSelectedEmotion] = useState<RigEmotionId | null>(null);
  const [emotionFilter, setEmotionFilter] = useState<RigEmotionCategory | 'all'>('all');
  const { activeEmote, setActiveEmote, emotePlayId, playEmoteOnStage, reaction, setReaction, triggerReaction } = useRigStageFeedback();
  const [preferNeutralEyes, setPreferNeutralEyes] = useState(false);
  const [previewBare, setPreviewBare] = useState(false);
  const [tryOnCosmetic, setTryOnCosmetic] = useState<{ slot: CosmeticSlot; item: CosmeticItemDef } | null>(null);
  const [tryOnEyeStyle, setTryOnEyeStyle] = useState<EyeStyleDef | null>(null);
  const [stageCaption, setStageCaption] = useState('');
  const [lastEquippedPeelKey, setLastEquippedPeelKey] = useState<string | null>(null);
  const [persistedRescuedIds, setPersistedRescuedIds] = useState<ReadonlySet<RigCharacterId>>(loadRescuedFighterSet);
  useEffect(() => { if (visible) setPersistedRescuedIds(loadRescuedFighterSet()); }, [visible]);
  const rescuedFighterIds = useMemo<ReadonlySet<RigCharacterId>>(() => {
    if (!unlockedFighters?.length) return persistedRescuedIds;
    const merged = new Set<RigCharacterId>(persistedRescuedIds);
    for (const f of unlockedFighters) {
      const id = resolveRigCharacterId(f);
      if (id) merged.add(id);
    }
    return merged;
  }, [persistedRescuedIds, unlockedFighters]);

  const initialGridBatch = isWide ? 12 : 8;
  const [gridHydrated, setGridHydrated] = useState<boolean>(IS_JEST_ENV);
  useEffect(() => {
    if (IS_JEST_ENV) return;
    setGridHydrated(false);
    let cancelled = false;
    const flush = () => { if (!cancelled) setGridHydrated(true); };
    const rafId = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(flush) : (flush(), 0);
    return () => { cancelled = true; if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId); };
  }, [activeTab]);

  const tapCountRef = useRef(0);
  const captionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wideCharScrollRef = useRef<ScrollView | null>(null);
  const mobileCharScrollRef = useRef<ScrollView | null>(null);
  const charScrollRef = useRef({ x: 0, contentW: 0, viewW: 0 });
  const pendingAutoScrollCharRef = useRef<RigCharacterId | null>(null);

  const padTop = Math.max(insets.top, 6);
  const padBottom = Math.max(insets.bottom, 6);
  const padLeft = Math.max(insets.left, 8);
  const padRight = Math.max(insets.right, 8);
  const availSheetH = Math.max(240, viewportH - padTop - padBottom - (isWide ? 16 : 0));
  const isMobilePortrait = !isWide && !isCompactLandscape;
  const mobileContentW = Math.max(272, Math.min(560, viewportW - padLeft - padRight) - 24);
  const mobileTabW = Math.floor((mobileContentW - 15) / 4);
  const compactHeroW = Math.min(316, Math.max(244, Math.round((viewportW - insets.left - insets.right - 28) * 0.42)));
  const charPillStride = isWide ? 112 : isMobilePortrait ? mobileTabW + 5 : 96;
  const defaultCharStripViewW = isWide
    ? Math.max(320, Math.min(1020, viewportW - padLeft - padRight) - 84)
    : isCompactLandscape ? Math.max(220, compactHeroW - 16) : mobileContentW;
  const stripViewWRef = useRef(defaultCharStripViewW);
  const [visibleCharRange, setVisibleCharRange] = useState(() =>
    computeVisibleCharRange(0, defaultCharStripViewW, charPillStride, CHARACTERS.length, isWide)
  );

  const updateVisibleCharRange = useCallback((scrollX: number, viewW: number) => {
    const next = computeVisibleCharRange(scrollX, viewW, charPillStride, CHARACTERS.length, isWide);
    setVisibleCharRange((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, [charPillStride, isWide]);

  const handleCharStripLayout = useCallback((e: { nativeEvent: { layout: { width: number } } }) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      charScrollRef.current.viewW = w;
      if (Math.abs(w - stripViewWRef.current) >= 4) {
        stripViewWRef.current = w;
        updateVisibleCharRange(charScrollRef.current.x, w);
      }
    }
  }, [updateVisibleCharRange]);

  const handleCharStripScroll = useCallback((e: { nativeEvent: { contentOffset: { x: number } } }) => {
    const x = e.nativeEvent.contentOffset.x;
    charScrollRef.current.x = x;
    updateVisibleCharRange(x, stripViewWRef.current);
  }, [updateVisibleCharRange]);

  const scrollActiveCharIntoView = useCallback((charId: RigCharacterId) => {
    const idx = CHARACTERS.findIndex((c) => c.id === charId);
    if (idx < 0) return;
    const viewW = Math.max(charScrollRef.current.viewW, stripViewWRef.current);
    const targetCenter = idx * charPillStride + charPillStride / 2;
    const maxScroll = charScrollRef.current.contentW > viewW ? charScrollRef.current.contentW - viewW : CHARACTERS.length * charPillStride;
    const targetX = Math.max(0, Math.min(maxScroll, Math.round(targetCenter - viewW / 2)));
    if (targetX === charScrollRef.current.x) return;
    charScrollRef.current.x = targetX;
    updateVisibleCharRange(targetX, viewW);
    const scrollTarget = isWide ? wideCharScrollRef.current : mobileCharScrollRef.current;
    scrollTarget?.scrollTo?.({ x: targetX, animated: false });
  }, [charPillStride, isWide, updateVisibleCharRange]);

  const handleCharStripContentSize = useCallback((w: number) => {
    charScrollRef.current.contentW = w;
    if (pendingAutoScrollCharRef.current && w > 0) {
      const target = pendingAutoScrollCharRef.current;
      pendingAutoScrollCharRef.current = null;
      scrollActiveCharIntoView(target);
    }
  }, [scrollActiveCharIntoView]);

  useEffect(() => () => { if (captionTimerRef.current) { clearTimeout(captionTimerRef.current); captionTimerRef.current = null; } }, []);

  // Auto-scroll the fighter strip so deep-linked or selected fighters (e.g. `/?style=Monkey`) start in view.
  useEffect(() => {
    if (!visible) return;
    pendingAutoScrollCharRef.current = charScrollRef.current.contentW > 0 ? null : activeCharId;
    scrollActiveCharIntoView(activeCharId);
  }, [visible, activeCharId, scrollActiveCharIntoView]);

  const isInteractive = visible && !closing;
  const stagePopScaleY = useSharedValue(1);
  const shadowboxScale = useSharedValue(1);
  const shadowboxOpacity = useSharedValue(1);
  const standeeRevealY = useSharedValue(0);
  const standeeRevealScale = useSharedValue(1);
  const catalogFade = useSharedValue(1);
  const didMountTabRef = useRef(false);
  const lastCaptionRef = useRef('');

  useEffect(() => {
    if (!visible) return;
    cancelShared(shadowboxScale, shadowboxOpacity, standeeRevealY, standeeRevealScale);
    if (reducedMotion) {
      shadowboxScale.value = 1;
      standeeRevealY.value = 0;
      standeeRevealScale.value = 1;
      shadowboxOpacity.value = 0.7;
      shadowboxOpacity.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
      return;
    }
    shadowboxScale.value = 0.95;
    shadowboxOpacity.value = 0.72;
    standeeRevealY.value = 8;
    standeeRevealScale.value = 0.93;
    shadowboxScale.value = withTiming(1, { duration: MS.move, easing: EASE.enterSoft });
    shadowboxOpacity.value = stayTiming(1, { duration: MS.quick, easing: EASE.ui });
    standeeRevealY.value = withDelay(OVERLAP.primaryMs, withSpring(0, SPRING.settle));
    standeeRevealScale.value = withDelay(OVERLAP.primaryMs, withSpring(1, SPRING.settle));
  }, [visible, activeCharId, reducedMotion, shadowboxScale, shadowboxOpacity, standeeRevealY, standeeRevealScale]);

  useEffect(() => {
    if (!didMountTabRef.current) {
      didMountTabRef.current = true;
      return;
    }
    if (IS_JEST_ENV) return;
    cancelAnimation(catalogFade);
    catalogFade.value = 0.78;
    catalogFade.value = stayTiming(1, {
      duration: reducedMotion ? reducedFadeMs(MS.feedback) : MS.feedback,
      easing: EASE.ui,
    });
  }, [activeTab, reducedMotion, catalogFade]);

  useEffect(
    () => () => cancelShared(stagePopScaleY, shadowboxScale, shadowboxOpacity, standeeRevealY, standeeRevealScale, catalogFade),
    [stagePopScaleY, shadowboxScale, shadowboxOpacity, standeeRevealY, standeeRevealScale, catalogFade]
  );

  const pulseStagePop = useCallback(() => {
    if (reducedMotion) return;
    cancelAnimation(stagePopScaleY);
    stagePopScaleY.value = withSequence(
      withTiming(SCALE.pop, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }),
      withTiming(SQUASH_TIER.ui.squashY, { duration: PHASE.uiGatherMs, easing: EASE.ui }),
      withSpring(1, SPRING.lively)
    );
  }, [reducedMotion, stagePopScaleY]);

  const shadowboxRevealStyle = useAnimatedStyle(() => ({ opacity: shadowboxOpacity.value, transform: [{ scale: shadowboxScale.value }] }));
  const catalogFadeStyle = useAnimatedStyle(() => ({ opacity: catalogFade.value }));
  const stagePopStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] };
    const vol = volumeScale(stagePopScaleY.value, SQUASH_TIER.ui.conserve);
    return {
      transform: [
        { translateY: standeeRevealY.value },
        { scaleX: vol.scaleX * standeeRevealScale.value },
        { scaleY: vol.scaleY * standeeRevealScale.value },
      ],
    };
  });

  useKeyboardNav({ enabled: isInteractive, priority: KEY_PRIORITY.MODAL, onCancel: onClose });

  const flashCaption = useCallback((msg: string) => {
    setStageCaption(msg);
    if (captionTimerRef.current) clearTimeout(captionTimerRef.current);
    captionTimerRef.current = setTimeout(() => { captionTimerRef.current = null; setStageCaption(''); }, 4000);
  }, []);

  const flashLocked = useCallback((key: WardrobeAssetKey, prefix?: string) => {
    sfx('click');
    const hint = unlockFullHintFor(key);
    flashCaption(prefix ? `${prefix} · ${hint}` : hint);
  }, [flashCaption]);

  const activeCharacter = CHARACTERS_BY_ID[activeCharId] ?? CHARACTERS[0];
  const activeLoadout = loadouts[activeCharId];
  const equippedCount = countEquippedCosmetics(activeLoadout);
  const hasCustomStyle = hasCustomWardrobeStyle(activeLoadout);
  const activeEyeStyle: EyeStyleSelection = cleanEyeStyle(activeLoadout?.eyeStyle);
  const { equipped: savedEquipped, colorOverrides: savedColorOverrides } = useMemo(() => resolveLoadoutForRenderer(activeLoadout), [activeLoadout]);
  const equipped = useMemo(
    () => (tryOnCosmetic ? { ...savedEquipped, [tryOnCosmetic.slot]: tryOnCosmetic.item } : savedEquipped),
    [savedEquipped, tryOnCosmetic]
  );
  const colorOverrides = useMemo(
    () => (tryOnCosmetic ? { ...savedColorOverrides, [tryOnCosmetic.slot]: tryOnCosmetic.item.defaultColors } : savedColorOverrides),
    [savedColorOverrides, tryOnCosmetic]
  );
  const activeSlot = (COSMETIC_SLOTS as readonly string[]).includes(activeTab) ? (activeTab as CosmeticSlot) : null;

  const newCountByTab = useMemo<Record<StoreTabId, number>>(() => {
    const counts: Record<StoreTabId, number> = {
      hat: 0, eyewear: 0, neck: 0, outfit: 0, cape: 0, prop: 0, coats: 0, eyes: 0, emotes: 0, emotions: 0,
    };
    for (const slot of COSMETIC_SLOTS) for (const item of COSMETICS_BY_SLOT[slot]) if (unseenAssets.has(cosmeticAssetKey(item.id))) counts[slot] += 1;
    for (const eye of EYE_STYLES) if (unseenAssets.has(eyeAssetKey(eye.id))) counts.eyes += 1;
    for (const emote of EMOTES) if (unseenAssets.has(emoteAssetKey(emote.id))) counts.emotes += 1;
    return counts;
  }, [unseenAssets]);

  const currentSlotItems = useMemo(() => (activeSlot ? sortCatalog(COSMETICS_BY_SLOT[activeSlot] ?? [], isCosmeticUnlocked, cosmeticAssetKey, unseenAssets) : []), [activeSlot, isCosmeticUnlocked, unseenAssets]);
  const sortedEyeStyles = useMemo(() => (activeTab === 'eyes' ? sortCatalog(EYE_STYLES, isEyeStyleUnlocked, eyeAssetKey, unseenAssets) : EMPTY_EYE_STYLES), [activeTab, isEyeStyleUnlocked, unseenAssets]);
  const sortedEmotes = useMemo(() => (activeTab === 'emotes' ? sortCatalog(EMOTES, isEmoteUnlocked, emoteAssetKey, unseenAssets) : EMPTY_EMOTES), [activeTab, isEmoteUnlocked, unseenAssets]);
  const filteredEmotions = useMemo(() => (activeTab !== 'emotions' ? EMPTY_EMOTIONS : emotionFilter === 'all' ? EMOTION_LIST : EMOTION_LIST.filter((e) => e.category === emotionFilter)), [activeTab, emotionFilter]);
  const activeSlotEquippedItem = activeSlot && activeLoadout?.[activeSlot] ? COSMETICS_BY_ID[activeLoadout[activeSlot]!] ?? null : null;
  const activeSlotSwatchOptions = useMemo(() => (activeSlotEquippedItem ? getCosmeticSwatchOptions(activeSlotEquippedItem) : []), [activeSlotEquippedItem]);
  const activeSlotSwatchId = activeSlot ? activeLoadout?.swatches?.[activeSlot] ?? null : null;

  const enterEyeInspect = useCallback(() => {
    setSelectedEmotion(null);
    setActiveEmote(null);
    setReaction(null);
    setPreferNeutralEyes(true);
  }, [setActiveEmote, setReaction]);

  const stateRef = useRef({ tab: activeTab, rescued: rescuedFighterIds });
  stateRef.current = { tab: activeTab, rescued: rescuedFighterIds };

  const handleSelectCharacter = useCallback((charId: RigCharacterId) => {
    sfx('click');
    triggerHaptic('light');
    if (!stateRef.current.rescued.has(charId)) {
      flashCaption(lockedHeroHint(CHARACTERS.find(c => c.id === charId)?.name ?? ''));
      return;
    }
    setActiveCharId(charId);
    setStoreCharacter(charId);
    setPreviewBare(false);
    setTryOnCosmetic(null);
    setTryOnEyeStyle(null);
    if (stateRef.current.tab === 'eyes') enterEyeInspect();
    else { setActiveEmote(null); setSelectedEmotion(null); setPreferNeutralEyes(false); triggerReaction('entrance'); }
    setStageCaption('');
  }, [setStoreCharacter, enterEyeInspect, setActiveEmote, triggerReaction, flashCaption]);

  const handleEquipItem = (slot: CosmeticSlot, item: CosmeticItemDef | null) => {
    triggerHaptic('light');
    setPreferNeutralEyes(false);
    setPreviewBare(false);
    if (!item || activeLoadout?.[slot] === item.id) {
      if (item && !isCosmeticUnlocked(item.id)) {
        const toggledOff = tryOnCosmetic?.item.id === item.id;
        setTryOnCosmetic(toggledOff ? null : { slot, item });
        if (toggledOff) { sfx('deselect'); flashCaption('Ended try-on preview'); return; }
        pulseStagePop();
        return flashLocked(cosmeticAssetKey(item.id), `Try-on: ${item.name}`);
      }
      setTryOnCosmetic(null);
      sfx('deselect');
      setLastEquippedPeelKey(`${slot}:none`);
      equipCosmetic(activeCharId, slot, null);
      flashCaption(item ? `Took off ${item.name}` : `Cleared ${slot}`);
      return;
    }
    if (!isCosmeticUnlocked(item.id)) {
      const toggledOff = tryOnCosmetic?.item.id === item.id;
      setTryOnCosmetic(toggledOff ? null : { slot, item });
      if (toggledOff) { sfx('deselect'); flashCaption('Ended try-on preview'); return; }
      pulseStagePop();
      setSelectedEmotion(item.previewEmotion ?? null);
      return flashLocked(cosmeticAssetKey(item.id), `Try-on: ${item.name}`);
    }
    setTryOnCosmetic(null);
    sfx('confirm');
    setLastEquippedPeelKey(`${slot}:${item.id}`);
    equipCosmetic(activeCharId, slot, item.id);
    pulseStagePop();
    setSelectedEmotion(item.previewEmotion ?? null);
    triggerReaction(slot === 'eyewear' ? 'cool' : 'powerup');
    flashCaption(`Equipped ${item.name}`);
  };

  const handleSelectEyeStyle = (selection: EyeStyleSelection, eyeDef?: EyeStyleDef) => {
    triggerHaptic('light');
    enterEyeInspect();
    if (selection === 'default' || activeEyeStyle === selection) {
      setTryOnEyeStyle(null);
      sfx(selection === 'default' ? 'click' : 'deselect');
      setLastEquippedPeelKey('eyes:default');
      setEyeStyle(activeCharId, 'default');
      pulseStagePop();
      flashCaption(`Signature eyes for ${activeCharacter.name}`);
      return;
    }
    if (!isEyeStyleUnlocked(selection)) {
      const toggledOff = tryOnEyeStyle?.id === selection;
      setTryOnEyeStyle(toggledOff ? null : (eyeDef ?? EYE_STYLES_BY_ID[selection] ?? null));
      if (toggledOff) { sfx('deselect'); flashCaption('Ended eye try-on'); return; }
      pulseStagePop();
      return flashLocked(eyeAssetKey(selection), `Try-on: ${eyeDef?.name ?? selection}`);
    }
    setTryOnEyeStyle(null);
    sfx('confirm');
    setLastEquippedPeelKey(`eyes:${selection}`);
    setEyeStyle(activeCharId, selection);
    pulseStagePop();
    flashCaption(`Eyes: ${eyeDef?.name ?? selection}`);
  };

  const handleSelectCoat = (id: string | null, name: string) => {
    triggerHaptic('light');
    sfx(id ? 'confirm' : 'deselect');
    setPreferNeutralEyes(false);
    setActiveEmote(null);
    setSelectedEmotion(null);
    setLastEquippedPeelKey(`coats:${id ?? 'natural'}`);
    setLook(activeCharId, { coat: id });
    pulseStagePop();
    triggerReaction(id ? 'joy' : 'relief');
    flashCaption(id ? `Coat: ${name}` : `Natural coat for ${activeCharacter.name}`);
  };

  const handleSelectIris = (id: string | null, name: string) => {
    triggerHaptic('light');
    sfx('click');
    enterEyeInspect();
    setLook(activeCharId, { iris: id });
    pulseStagePop();
    flashCaption(`Eye color: ${name}`);
  };

  const handleSelectTab = (tabId: StoreTabId) => {
    sfx('click');
    setActiveTab(tabId);
    setTryOnCosmetic(null);
    setTryOnEyeStyle(null);
    if (tabId === 'eyes') enterEyeInspect();
    else setPreferNeutralEyes(false);
  };

  const handleSurpriseMe = () => {
    sfx('unlock');
    triggerHaptic('medium');
    setPreferNeutralEyes(false);
    setPreviewBare(false);
    setTryOnCosmetic(null);
    setTryOnEyeStyle(null);
    const bySlot = Object.fromEntries(
      COSMETIC_SLOTS.map((slot) => [slot, COSMETICS_BY_SLOT[slot].filter((c) => isCosmeticUnlocked(c.id))])
    ) as Record<CosmeticSlot, CosmeticItemDef[]>;
    const rolled = randomizeCharacter(activeCharId, {
      bySlot,
      emotes: EMOTES.filter((e) => isEmoteUnlocked(e.id)),
      eyeStyles: EYE_STYLES.filter((e) => isEyeStyleUnlocked(e.id)),
    });
    const coats = coatsFor(activeCharId), dice = (n: number) => Math.floor(Math.random() * n);
    setLook(activeCharId, { coat: coats[dice(coats.length + 1)]?.id ?? null, iris: IRISES[dice(IRISES.length + 2)]?.id ?? null });
    setSelectedEmotion(null);
    playEmoteOnStage(getEmoteById(rolled.favoriteEmoteId) ?? null);
    triggerReaction('ecstatic');
    pulseStagePop();
    flashCaption(`Surprise look for ${activeCharacter.name}!`);
  };

  const handleReset = () => {
    sfx('back');
    triggerHaptic('light');
    setPreferNeutralEyes(false);
    setPreviewBare(false);
    setTryOnCosmetic(null);
    setTryOnEyeStyle(null);
    resetCharacter(activeCharId);
    setActiveEmote(null);
    setSelectedEmotion(null);
    triggerReaction('relief');
    flashCaption(`Reset ${activeCharacter.name} to natural look`);
  };

  const scrollWideChars = (delta: number) => {
    sfx('click');
    const sc = charScrollRef.current;
    const raw = sc.x + delta;
    const nextX = delta < 0 ? Math.max(0, raw) : sc.contentW > 0 && sc.viewW > 0 ? Math.min(Math.max(0, sc.contentW - sc.viewW), raw) : raw;
    sc.x = nextX;
    updateVisibleCharRange(nextX, stripViewWRef.current);
    wideCharScrollRef.current?.scrollTo({ x: nextX, animated: !reducedMotion });
  };

  const stageMetrics = computeStyleStoreStageMetrics({
    availSheetH,
    contentW: isCompactLandscape ? compactHeroW : mobileContentW,
    isWide,
    isCompactLandscape,
    isUltraNarrow,
  });
  // A fishbowl or a stack of pancakes needs headroom inside the window.
  const heroSize = Math.round(stageMetrics.heroSize * (equipped.hat?.living && !previewBare ? 0.82 : 1));
  const thumbSize = activeTab === 'prop' ? (isWide ? 68 : isUltraNarrow ? 50 : 58) : (isWide ? 82 : isUltraNarrow ? 64 : 76);
  const noneThumbSize = isWide ? 56 : isUltraNarrow ? 42 : 48;
  const eyeThumbSize = isWide ? 72 : 52;
  const gridCardWidth: DimensionValue = isWide ? '31.5%' : isUltraNarrow ? '47.5%' : '31.1%';
  const charPortraitSize = isWide ? 34 : isUltraNarrow ? 18 : 22;
  const resetDisabled = !hasCustomStyle && !activeEmote && !selectedEmotion;
  const signatureEyeName = EYE_STYLES_BY_ID[activeCharacter.defaultEyeStyle]?.name ?? 'Signature';
  const stageBiome: BiomeId = FIGHTER_STAGE_BIOME[activeCharId] ?? 'meadow';
  const isArcticStage = stageBiome === 'peaks';
  const heroEmotion: RigEmotionId | null = selectedEmotion ?? (preferNeutralEyes && !activeEmote ? 'neutral' : null);
  const stageEyeStyle: EyeStyleSelection =
    tryOnEyeStyle
      ? tryOnEyeStyle.id
      : activeEyeStyle === 'default' && !preferNeutralEyes && activeTab !== 'eyes' && activeCharacter.defaultEyeStyle === 'chill_lines'
        ? 'cozy_dots'
        : activeEyeStyle;
  const showQuickEmotionBar = activeTab === 'emotions' || (viewportW >= 600 && !isCompactLandscape);
  const stageHeight = stageMetrics.stageHeight;

  const captionText =
    stageCaption.length > 0
      ? stageCaption
      : selectedEmotion
        ? `Face: ${EMOTION_META[selectedEmotion].label}`
        : '';
  if (captionText.length > 0) lastCaptionRef.current = captionText;
  const displayedCaption = captionText.length > 0 ? captionText : lastCaptionRef.current;

  const stopEmoteBtn = (
    <AnimatedDisclosure visible={Boolean(activeEmote)} travelY={6}>
      <TactilePressable
        testID="style-store-stop-emote"
        translateY={BTN_PRESS.smallTranslateY}
        onPress={() => { sfx('deselect'); setActiveEmote(null); flashCaption('Emote stopped'); }}
        style={st.stopEmoteChip}
      >
        <Text style={st.stopEmoteText}>Stop Emote</Text>
      </TactilePressable>
    </AnimatedDisclosure>
  );

  const quickEmotionChips = showQuickEmotionBar ? (
    <>
      <TactilePressable testID="style-store-emotion-auto" translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setSelectedEmotion(null); }} style={[st.quickEmoChip, selectedEmotion === null && { backgroundColor: INK }]}>
        <Text style={[st.autoEmotionText, selectedEmotion === null && { color: COLORS.actionYellow }]}>Auto</Text>
      </TactilePressable>
      {equippedCount > 0 && (
        <TactilePressable
          testID="style-store-bare-toggle"
          translateY={BTN_PRESS.smallTranslateY}
          onPress={() => { sfx('click'); const next = !previewBare; setPreviewBare(next); flashCaption(next ? 'Bare-face preview (outfit saved)' : 'Showing full outfit'); }}
          accessibilityRole="button" accessibilityLabel={previewBare ? 'Show equipped outfit' : 'Preview bare face'}
          style={[st.quickEmoChip, previewBare && st.quickEmoChipActive]}
        >
          <Text style={[st.quickEmoText, previewBare && st.quickEmoTextActive]}>{previewBare ? 'Show Outfit' : 'Bare Face'}</Text>
        </TactilePressable>
      )}
      {QUICK_EMOTION_IDS.map((emoId) => {
        const isOn = selectedEmotion === emoId;
        return (
          <TactilePressable key={emoId} testID={`style-store-quick-emotion-${emoId}`} translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setPreferNeutralEyes(false); setActiveEmote(null); setStageCaption(''); setSelectedEmotion(isOn ? null : emoId); }} style={[st.quickEmoChip, isOn && st.quickEmoChipActive]}>
            <Text style={[st.quickEmoText, isOn && st.quickEmoTextActive]}>{EMOTION_META[emoId].shortLabel}</Text>
          </TactilePressable>
        );
      })}
    </>
  ) : null;

  const characterPills = CHARACTERS.map((char, idx) => {
    const isSelected = char.id === activeCharId;
    return (
      <StyleStoreCharPill
        key={char.id} char={char} loadout={loadouts[char.id]} isSelected={isSelected}
        isRescued={rescuedFighterIds.has(char.id)} isWide={isWide} isMobilePortrait={isMobilePortrait}
        mobileTabW={mobileTabW} isUltraNarrow={isUltraNarrow} charPortraitSize={charPortraitSize}
        renderPortrait={(idx >= visibleCharRange.start && idx <= visibleCharRange.end) || isSelected}
        onSelect={handleSelectCharacter}
      />
    );
  });

  const renderCategoryTab = (t: StoreTabMeta) => {
    const isOn = activeTab === t.id;
    const hasEquipped = t.id === 'coats' ? Boolean(activeLoadout?.coat) : t.id === 'eyes' ? activeEyeStyle !== 'default' || Boolean(activeLoadout?.iris) : t.id !== 'emotes' && t.id !== 'emotions' && Boolean(activeLoadout?.[t.id]);
    const tabNewCount = newCountByTab[t.id] ?? 0;
    return (
      <TactilePressable
        key={t.id} testID={`style-store-tab-${t.id}`} onPress={() => handleSelectTab(t.id)}
        translateY={BTN_PRESS.smallTranslateY}
        accessibilityRole="tab" accessibilityState={{ selected: isOn }}
        style={[st.tabBtn, !isWide && st.tabBtnCompact, isMobilePortrait && { width: mobileTabW, justifyContent: 'center' }, isUltraNarrow && st.tabBtnUltraNarrow, isOn && st.tabActiveRaise]}
      >
        <HubPlate kind={isOn ? 'tabGold' : 'tabDark'} />
        <CraftIcon name={t.craftIcon ?? 'hat'} size={isWide ? 16 : isUltraNarrow ? 15 : 18} />
        <Text style={[st.tabBtnText, !isWide && { fontSize: 10.5 }, isUltraNarrow && { fontSize: 9.5 }, isOn && st.tabTextActive]} numberOfLines={1}>{t.label}</Text>
        {tabNewCount > 0 && <View style={st.tabNewPill} testID={`style-store-tab-new-${t.id}`}><Text style={st.tabNewPillText}>{tabNewCount}</Text></View>}
        {hasEquipped && <View style={st.tabEquippedDot} />}
      </TactilePressable>
    );
  };

  const heroPanel = (
    <ScrollView
      scrollEnabled={isSideBySide} showsVerticalScrollIndicator={false}
      style={[st.heroCol, isWide && st.heroColWide, isCompactLandscape && { height: '100%', width: compactHeroW }]}
      contentContainerStyle={[{ gap: 6 }, isWide && { flexGrow: 1, gap: 8 }, isCompactLandscape && { gap: 5, paddingBottom: 4 }]}
    >
      {!isWide && (
        <View style={st.folderStripWrap}>
          <ScrollView ref={mobileCharScrollRef} horizontal showsHorizontalScrollIndicator={false} onLayout={handleCharStripLayout} onContentSizeChange={handleCharStripContentSize} onScroll={handleCharStripScroll} scrollEventThrottle={32} style={st.rowScroll} contentContainerStyle={st.charRow} testID="style-store-char-switcher">
            {characterPills}
          </ScrollView>
          <View pointerEvents="none" style={st.folderGoldRule} />
        </View>
      )}

      <View style={[st.stageCard, isWide ? st.stageCardWide : st.stageCardCompact, isCompactLandscape && { padding: 8, gap: 4 }]} testID="style-store-hero-stage">
        <HubPlate kind="cardCream" />

        <View testID="style-store-showcase-body" style={isWide ? st.stageShowcaseBodyWide : st.stageShowcaseBody}>
          <Animated.View
            testID="style-store-hero-shadowbox"
            style={[
              st.shadowboxOuter,
              { backgroundColor: BIOME_BACKDROP_SKY[stageBiome], width: '100%', height: stageHeight },
              isWide && st.shadowboxWide,
              shadowboxRevealStyle,
            ]}
          >
            <View pointerEvents="none" style={isArcticStage ? StyleSheet.absoluteFillObject : st.boutiqueWindowLayer}>
              <Image source={isArcticStage ? NB3_HUB_ASSETS.wardrobeStageArctic : NB3_HUB_ASSETS.wardrobeStageBoutique} resizeMode="cover" accessibilityIgnoresInvertColors style={st.fullImg} />
            </View>
            <Pressable
              testID="style-store-hero-tap" accessibilityRole="button" accessibilityLabel={`Tap ${activeCharacter.name} to react`} style={[st.stageInnerFill, WEB_POINTER]}
              onPress={() => {
                sfx('click'); triggerHaptic('light'); setPreferNeutralEyes(false); setActiveEmote(null); setSelectedEmotion(null);
                const [rType, rLabel] = TAP_REACTIONS[tapCountRef.current++ % TAP_REACTIONS.length];
                triggerReaction(rType); pulseStagePop(); flashCaption(rLabel);
              }}
            >
              <Animated.View style={stagePopStyle}>
                <PaperStandee size={heroSize} borderPx={2.6} showStandeeBase animated={isInteractive && appActive} baseOffsetY={isWide ? -6 : -4}>
                  <SkeletalRigRenderer
                    character={activeCharacter} equipped={previewBare ? undefined : equipped}
                    colorOverrides={previewBare ? undefined : colorOverrides} eyeStyle={stageEyeStyle} coat={activeLoadout?.coat} iris={activeLoadout?.iris}
                    size={heroSize} emotion={heroEmotion} mood="idle" reaction={reaction}
                    emote={activeEmote} emotePlayId={emotePlayId} animate={isInteractive && appActive}
                    showShadow={false} testID="style-store-hero-rig"
                  />
                </PaperStandee>
              </Animated.View>
            </Pressable>
            <View pointerEvents="none" style={st.shadowboxFrameOverlay}>
              <Image source={NB3_HUB_ASSETS.wardrobeShadowboxFrame} resizeMode="stretch" accessibilityIgnoresInvertColors style={st.fullImg} />
            </View>

            <View pointerEvents="box-none" style={st.stageOverlayTop}>
              <View pointerEvents="none" style={st.stageNameBadge}>
                <Text style={[st.stageBadgeName, isUltraNarrow && { fontSize: 12 }]} numberOfLines={1}>{activeCharacter.name}</Text>
                <Text style={st.stageBadgeWorn} numberOfLines={1}>{`${equippedCount}/${COSMETIC_SLOTS.length} WORN`}</Text>
              </View>
              <View pointerEvents="none" style={st.cosmeticOnlyPill} testID="style-store-cosmetic-only-pill">
                <Text style={st.cosmeticOnlyPillText} numberOfLines={1}>Just for fun · No combat stats</Text>
              </View>
            </View>

            <View pointerEvents="box-none" style={[st.stageOverlayBottom, isWide && st.stageOverlayBottomWide]}>
              <View pointerEvents="box-none" style={st.stageOverlayBottomLeft}>
                <AnimatedDisclosure visible={captionText.length > 0} travelY={6}>
                  <View
                    pointerEvents="none"
                    testID={tryOnCosmetic || tryOnEyeStyle ? 'style-store-preview-banner' : undefined}
                    style={st.stageCaptionPill}
                  >
                    <Text style={st.stageCaptionPillText} numberOfLines={2}>
                      {displayedCaption}
                    </Text>
                  </View>
                </AnimatedDisclosure>
                {stopEmoteBtn}
              </View>
              <View style={[st.stageFloatingControls, isWide && st.stageFloatingControlsWide]}>
                <TactilePressable testID="style-store-surprise" onPress={handleSurpriseMe} accessibilityRole="button" accessibilityLabel={`Surprise outfit for ${activeCharacter.name}`} style={[st.floatingSurpriseBtn, isWide && st.floatingSurpriseBtnWide]}>
                  <HubPlate kind="pillGold" />
                  <CraftIcon name="dice" size={isWide ? 16 : 15} />
                  <Text style={[st.floatingSurpriseText, isUltraNarrow && { fontSize: 11 }]} numberOfLines={1}>{isWide ? 'Surprise Me!' : 'Surprise'}</Text>
                </TactilePressable>
                <TactilePressable testID="style-store-reset" onPress={handleReset} disabled={resetDisabled} hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }} accessibilityRole="button" accessibilityLabel={`Reset ${activeCharacter.name} cosmetics`} style={[st.floatingResetBtn, isWide && st.floatingResetBtnWide, resetDisabled && { opacity: 0.65 }]}>
                  <HubPlate kind="cardCream" />
                  <CraftIcon name="recycle" size={16} />
                  {isWide && <Text style={st.resetBtnText}>Reset</Text>}
                </TactilePressable>
              </View>
            </View>
          </Animated.View>
        </View>

        {showQuickEmotionBar && (
          <View style={isWide ? st.quickEmotionWrap : st.quickEmotionWrapCompact}>
            {isWide && <Text style={st.quickEmotionLabel}>LIVE EMOTIONS</Text>}
            {isWide ? (
              <View style={st.quickEmotionWrapGrid} testID="style-store-quick-emotions">{quickEmotionChips}</View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.rowScroll} contentContainerStyle={st.quickEmotionRow} testID="style-store-quick-emotions">
                {quickEmotionChips}
              </ScrollView>
            )}
          </View>
        )}
      </View>
    </ScrollView>
  );

  const visibleSlotItems = gridHydrated ? currentSlotItems : currentSlotItems.slice(0, initialGridBatch);
  const visibleEyeStyles = gridHydrated ? sortedEyeStyles : sortedEyeStyles.slice(0, initialGridBatch);
  const noneSelected = Boolean(activeSlot && !activeLoadout?.[activeSlot]);

  const catalogPanel = (
    <View style={[st.catalogCol, isWide && { gap: 8 }]}>
      <View style={st.folderStripWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.rowScroll} contentContainerStyle={st.tabBarRow} testID="style-store-tabs">
          <View style={st.tabGroupInline} testID="style-store-group-outfit">{OUTFIT_TABS.map(renderCategoryTab)}</View>
          <View style={st.tabGroupSep} />
          <View style={st.tabGroupInline} testID="style-store-group-style">{STYLE_TABS.map(renderCategoryTab)}</View>
        </ScrollView>
        <View pointerEvents="none" style={st.folderGoldRule} />
      </View>

      {activeSlot && activeSlotEquippedItem && activeSlotSwatchOptions.length > 1 && (
        <View style={[st.swatchBar, !isWide && st.swatchBarCompact]} testID="style-store-swatch-bar">
          <HubPlate kind="wardrobeSwatchTray" />
          <Text style={st.swatchBarLabel}>COLOR</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1, minWidth: 0 }} contentContainerStyle={st.swatchRow}>
            {activeSlotSwatchOptions.map((opt) => {
              const isSwOn = isSwatchSelected(opt, activeSlotSwatchId);
              return (
                <TactilePressable
                  key={opt.key} testID={`style-store-swatch-${opt.key}`}
                  translateY={BTN_PRESS.smallTranslateY}
                  onPress={() => { sfx('click'); triggerHaptic('light'); setSwatch(activeCharId, activeSlot, opt.value); pulseStagePop(); flashCaption(`Colorway: ${opt.name}`); }}
                  hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }} accessibilityRole="button"
                  accessibilityState={{ selected: isSwOn }} accessibilityLabel={`${opt.name} color`}
                  style={[st.swatchDotBtn, isSwOn && st.swatchDotBtnActive]}
                >
                  <View style={[st.swatchCircle, { backgroundColor: opt.colors.primary }]} />
                </TactilePressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      {activeTab === 'eyes' && (
        <View style={[st.swatchBar, !isWide && st.swatchBarCompact]} testID="style-store-iris-bar">
          <HubPlate kind="wardrobeSwatchTray" />
          <Text style={st.swatchBarLabel}>COLOR</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1, minWidth: 0 }} contentContainerStyle={st.swatchRow}>
            {IRIS_OPTIONS.map((o) => {
              const on = (activeLoadout?.iris ?? null) === o.id;
              return (
                <TactilePressable
                  key={o.id ?? 'natural'} testID={`style-store-iris-${o.id ?? 'natural'}`} translateY={BTN_PRESS.smallTranslateY}
                  onPress={() => handleSelectIris(o.id, o.name)} hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                  accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${o.name} eyes`}
                  style={[st.swatchDotBtn, on && st.swatchDotBtnActive]}
                >
                  <View style={[st.swatchCircle, { backgroundColor: o.color }]} />
                </TactilePressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      <Animated.View style={[st.gridScroll, catalogFadeStyle]}>
      <ScrollView style={st.gridScroll} contentContainerStyle={{ paddingTop: activeSlot ? 9 : 0, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        {activeSlot && (
          <View style={st.itemGrid} testID={`style-store-grid-${activeSlot}`}>
            <StoreGridTile
              testID="style-store-item-none" selected={noneSelected}
              animatePeel={lastEquippedPeelKey === `${activeSlot}:none`} peelSign={-1}
              onPress={() => handleEquipItem(activeSlot, null)} accessibilityLabel={`Remove ${activeSlot}`}
              isWide={isWide} width={gridCardWidth} name="None" tagline="Natural look" wrapLabel badgeIcon="shield"
              media={
                <View style={!isWide ? st.thumbStageCompact : undefined}>
                  <View style={[st.noneThumbBadge, { width: noneThumbSize, height: noneThumbSize, borderRadius: noneThumbSize / 2 }, noneSelected && st.noneThumbBadgeActive]}>
                    {Svg && Circle && Path ? (
                      <Svg width={Math.round(noneThumbSize * 0.62)} height={Math.round(noneThumbSize * 0.62)} viewBox="0 0 24 24">
                        <Circle cx={12} cy={12} r={9} fill="none" stroke={noneSelected ? PAPER.teal : '#6E6256'} strokeWidth={2.4} />
                        <Path d="M6.2 17.8L17.8 6.2" stroke={noneSelected ? PAPER.teal : '#6E6256'} strokeWidth={2.4} strokeLinecap="round" />
                      </Svg>
                    ) : <Text style={st.noneFallbackGlyph}>/</Text>}
                  </View>
                </View>
              }
            />
            {visibleSlotItems.map((item, idx) => {
              const assetKey = cosmeticAssetKey(item.id);
              const unlocked = isCosmeticUnlocked(item.id);
              const isNew = unlocked && isAssetNew(assetKey);
              const isEquipped = unlocked && activeLoadout?.[activeSlot] === item.id;
              const isTryingOn = !unlocked && tryOnCosmetic?.item.id === item.id;
              const shortHint = unlocked ? undefined : unlockShortHintFor(assetKey);
              const fullHint = unlocked ? item.tagline : unlockFullHintFor(assetKey);
              return (
                <StoreGridTile
                  key={item.id} testID={`style-store-item-${item.id}`} selected={isEquipped || isTryingOn} unlocked={unlocked} isNew={isNew}
                  newTestID={`style-store-new-${item.id}`} lockedTestID={`style-store-locked-${item.id}`}
                  shortHint={shortHint} animatePeel={lastEquippedPeelKey === `${activeSlot}:${item.id}`}
                  peelSign={idx % 2 === 0 ? 1 : -1} onPress={() => handleEquipItem(activeSlot, item)}
                  isWide={isWide} width={gridCardWidth} name={item.name} nameLines={isWide ? 1 : 2} fitNameCompact wrapLabel
                  tagline={fullHint}
                  accessibilityLabel={unlocked ? `${item.name}${isNew ? ', newly unlocked' : ''}, free${isEquipped ? ', equipped' : ''}` : `${item.name}, locked, tap to try on, ${fullHint}`}
                  media={
                    <View style={[!isWide && st.thumbStageCompact, !unlocked && st.lockedThumbWrap]}>
                      <CosmeticThumb item={item} colors={isEquipped ? resolveCosmeticColors(item, activeSlotSwatchId) : item.defaultColors} size={item.living ? Math.round(thumbSize * 0.84) : thumbSize} />
                    </View>
                  }
                />
              );
            })}
          </View>
        )}

        {activeTab === 'coats' && (
          <View testID="style-store-grid-coats">
            <Text style={st.creed} testID="style-store-creed">{HERO_FEEL[activeCharId].creed}</Text>
            <View style={st.itemGrid}>
              {[{ id: null, name: 'Natural' }, ...coatsFor(activeCharId)].map((c, idx) => (
                <StoreGridTile
                  key={c.id ?? 'natural'} testID={`style-store-coat-${c.id ?? 'natural'}`} selected={(activeLoadout?.coat ?? null) === c.id}
                  animatePeel={lastEquippedPeelKey === `coats:${c.id ?? 'natural'}`} peelSign={idx % 2 === 0 ? 1 : -1}
                  onPress={() => handleSelectCoat(c.id, c.name)} accessibilityLabel={`${c.name} coat`}
                  isWide={isWide} width={isWide ? '47.5%' : '47%'} name={c.name}
                  media={<SkeletalRigRenderer character={activeCharacter} coat={c.id} iris={activeLoadout?.iris} emotion="neutral" size={isWide ? 104 : 72} animate={false} paperRim />}
                />
              ))}
            </View>
          </View>
        )}

        {activeTab === 'eyes' && (
          <View style={st.itemGrid} testID="style-store-grid-eyes">
            <StoreGridTile
              testID="style-store-eye-default" selected={activeEyeStyle === 'default' && !tryOnEyeStyle}
              animatePeel={lastEquippedPeelKey === 'eyes:default'} peelSign={-1}
              onPress={() => handleSelectEyeStyle('default')} accessibilityLabel={`Default signature eyes (${signatureEyeName}), free`}
              isWide={isWide} width={gridCardWidth} name="Default" tagline={`Signature: ${signatureEyeName}`}
              media={
                <View style={[st.eyeThumbFrame, { width: eyeThumbSize, height: eyeThumbSize }]}>
                  <View style={st.eyeThumbZoom}><EyeFaceThumb character={activeCharacter} eyeStyle={activeCharacter.defaultEyeStyle} size={eyeThumbSize} coat={activeLoadout?.coat} iris={activeLoadout?.iris} /></View>
                </View>
              }
            />
            {visibleEyeStyles.map((eye, idx) => {
              const assetKey = eyeAssetKey(eye.id);
              const unlocked = isEyeStyleUnlocked(eye.id);
              const isNew = unlocked && isAssetNew(assetKey);
              const isSelected = unlocked && activeEyeStyle === eye.id;
              const isTryingOn = !unlocked && tryOnEyeStyle?.id === eye.id;
              const shortHint = unlocked ? undefined : unlockShortHintFor(assetKey);
              const fullHint = unlocked ? eye.tagline : unlockFullHintFor(assetKey);
              return (
                <StoreGridTile
                  key={eye.id} testID={`style-store-eye-${eye.id}`} selected={isSelected || isTryingOn} unlocked={unlocked} isNew={isNew}
                  newTestID={`style-store-new-eye-${eye.id}`} lockedTestID={`style-store-locked-eye-${eye.id}`}
                  shortHint={shortHint} animatePeel={lastEquippedPeelKey === `eyes:${eye.id}`}
                  peelSign={idx % 2 === 0 ? 1 : -1} onPress={() => handleSelectEyeStyle(eye.id, eye)}
                  isWide={isWide} width={gridCardWidth} name={eye.name} nameLines={isWide ? 1 : 2}
                  tagline={fullHint}
                  accessibilityLabel={unlocked ? `${eye.name} eyes${isNew ? ', newly unlocked' : ''}, free${isSelected ? ', equipped' : ''}` : `${eye.name} eyes, locked, tap to try on, ${fullHint}`}
                  media={
                    <View style={[st.eyeThumbFrame, { width: eyeThumbSize, height: eyeThumbSize }, !unlocked && st.lockedThumbWrap]}>
                      <View style={st.eyeThumbZoom}><EyeFaceThumb character={activeCharacter} eyeStyle={eye.id} size={eyeThumbSize} coat={activeLoadout?.coat} iris={activeLoadout?.iris} /></View>
                    </View>
                  }
                />
              );
            })}
          </View>
        )}

        {activeTab === 'emotes' && (
          <View style={{ gap: 8 }} testID="style-store-grid-emotes">
            {sortedEmotes.map((emote) => {
              const assetKey = emoteAssetKey(emote.id);
              const unlocked = isEmoteUnlocked(emote.id);
              const isNew = unlocked && isAssetNew(assetKey);
              const isPlaying = activeEmote?.id === emote.id;
              const isFav = unlocked && activeLoadout?.favoriteEmoteId === emote.id;
              const shortHint = unlocked ? '' : unlockShortHintFor(assetKey);
              const fullHint = unlocked ? emote.tagline : unlockFullHintFor(assetKey);
              return (
                <View key={emote.id} style={[st.emoteCard, isPlaying && st.emoteCardPlaying]}>
                  <TactilePressable
                    testID={`style-store-emote-${emote.id}`} translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" style={st.emoteCardMain}
                    accessibilityLabel={unlocked ? `Play ${emote.name} emote` : `${emote.name} emote, locked, ${fullHint}`}
                    onPress={() => {
                      if (!unlocked) return flashLocked(assetKey, `Locked: ${emote.name}`);
                      sfx('rainbow'); triggerHaptic('light'); markAssetSeen(assetKey);
                      setPreferNeutralEyes(false); setSelectedEmotion(null); playEmoteOnStage(emote); flashCaption(`Emote: ${emote.name}`);
                    }}
                  >
                    <View style={[st.emoteIconBox, isPlaying && { backgroundColor: COLORS.actionYellow }, !unlocked && st.lockedThumbWrap]}>
                      {unlocked ? <Icon name={emote.icon} size={20} color={INK} noShadow /> : <CraftIcon name="lock" size={18} />}
                    </View>
                    <View style={st.emoteTextCol}>
                      <View style={st.emoteTitleRow}>
                        <Text style={[st.emoteName, !unlocked && wardrobeSt.itemNameLocked]} numberOfLines={1}>{emote.name}</Text>
                        {isNew && <View style={st.inlineNewPill} testID={`style-store-new-emote-${emote.id}`}><Text style={st.inlineNewPillText}>NEW</Text></View>}
                        {unlocked && isPlaying && <View style={st.playingTag}><Text style={st.playingTagText}>PLAYING</Text></View>}
                        {!unlocked && <View style={wardrobeSt.lockedCaptionRow} testID={`style-store-locked-emote-${emote.id}`}><LockedHintLabel hint={shortHint} /></View>}
                      </View>
                      <Text style={st.emoteTagline} numberOfLines={2}>{fullHint}</Text>
                    </View>
                  </TactilePressable>
                  <TactilePressable
                    testID={`style-store-emote-fav-${emote.id}`} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                    translateY={BTN_PRESS.smallTranslateY}
                    accessibilityRole="button" accessibilityLabel={isFav ? `Unpin ${emote.name}` : `Pin ${emote.name}`}
                    style={[st.favBtn, isFav && { backgroundColor: INK }, !unlocked && st.lockedThumbWrap]}
                    onPress={() => {
                      if (!unlocked) return flashLocked(assetKey, `Locked: ${emote.name}`);
                      sfx('click'); setFavoriteEmote(activeCharId, isFav ? null : emote.id);
                      flashCaption(isFav ? `Unpinned ${emote.name}` : `Pinned ${emote.name} as favorite!`);
                    }}
                  >
                    <CraftIcon name={unlocked ? (isFav ? 'star' : 'star-empty') : 'lock'} size={unlocked ? 17 : 15} />
                  </TactilePressable>
                </View>
              );
            })}
          </View>
        )}

        {activeTab === 'emotions' && (
          <View style={{ gap: 8 }} testID="style-store-grid-emotions">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.emotionFilterRow}>
              {EMOTION_CATS.map((cat) => {
                const isOn = emotionFilter === cat;
                return (
                  <TactilePressable key={cat} translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setEmotionFilter(cat); }} style={[st.filterPill, isOn && { backgroundColor: COLORS.actionYellow }]}>
                    <Text style={[st.filterPillText, isOn && { color: INK, fontWeight: '900' }]}>{EMOTION_CATEGORY_LABELS[cat]}</Text>
                  </TactilePressable>
                );
              })}
            </ScrollView>
            <View style={st.emotionGrid}>
              {filteredEmotions.map((meta) => {
                const isOn = selectedEmotion === meta.id;
                return (
                  <TactilePressable
                    key={meta.id} testID={`style-store-emotion-${meta.id}`} translateY={BTN_PRESS.smallTranslateY}
                    onPress={() => { sfx('click'); setPreferNeutralEyes(false); setActiveEmote(null); setSelectedEmotion(isOn ? null : meta.id); }}
                    style={[st.emotionCard, { width: isWide ? '48.5%' : '48%' }, isOn && st.emoteCardPlaying]}
                  >
                    {isOn && <View style={wardrobeSt.wornCornerCheck}><CraftIcon name="check-badge" size={18} /></View>}
                    <View style={st.emotionCardTop}>
                      <View style={[st.emotionDot, { backgroundColor: meta.accentColor }]} />
                      <Text style={st.emotionCardName} numberOfLines={1}>{meta.label}</Text>
                    </View>
                    <Text style={st.emotionCardTrigger} numberOfLines={2}>{meta.gameplayTrigger}</Text>
                  </TactilePressable>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>
      </Animated.View>
    </View>
  );

  return (
    <MotionModal visible interactive={!closing} transparent statusBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[st.backdrop, { paddingTop: padTop, paddingBottom: padBottom, paddingLeft: padLeft, paddingRight: padRight }, motionBackdropStyle]}>
        <Animated.View
          testID="style-store-modal"
          style={[
            st.sheet, PAPER_SHADOW.lg,
            isWide ? { maxWidth: 1020, height: stageMetrics.sheetHeight }
              : isCompactLandscape ? { maxWidth: 960, height: stageMetrics.sheetHeight }
                : { maxWidth: 560, height: stageMetrics.sheetHeight },
            motionPanelStyle,
          ]}
        >
          <PaperTextureLayer tone="walnut" opacity={0.92} borderRadius={RADIUS.sheet} />

          <View style={[st.header, !isWide && st.headerCompact, isCompactLandscape && { paddingVertical: 7, paddingHorizontal: 12 }]}>
            <HubPlate kind="wardrobeHeaderGold" />
            <CraftIcon name="jester" size={isWide ? 28 : 25} />
            <View style={st.headerTitleRow}>
              <Text style={[st.headerTitle, !isWide && { fontSize: 15.5, letterSpacing: 0.9 }]}>STYLE</Text>
              {!isUltraNarrow && <Text style={st.freeHeaderMeta} testID="style-store-free-banner" numberOfLines={1}>EARN BY PLAYING</Text>}
              <Text style={st.unlockCountText} testID="style-store-unlock-count" numberOfLines={1}>{`${unlockedAssets.size}/${ALL_WARDROBE_ASSET_KEYS.length}`}</Text>
              {unseenCount > 0 && (
                <TactilePressable
                  testID="style-store-new-banner" translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button"
                  accessibilityLabel={`Jump to ${unseenCount} newly unlocked items`} style={{ flexShrink: 0 }}
                  onPress={() => { const t = STORE_TABS.find((x) => (newCountByTab[x.id] ?? 0) > 0); if (t) handleSelectTab(t.id); else sfx('click'); }}
                >
                  <View style={st.headerNewRibbonPlate}>
                    <HubPlate kind="ribbonNewRed" />
                    <Text style={st.headerNewPillText} numberOfLines={1}>{`${unseenCount} NEW`}</Text>
                  </View>
                </TactilePressable>
              )}
            </View>
            <TactilePressable
              testID="style-store-close" onPress={() => { sfx('back'); onClose(); }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button" accessibilityLabel="Close Style Store"
              style={[st.closeBtn, PAPER_SHADOW.sm, !isWide && { width: 30, height: 30, borderRadius: 15 }]}
            >
              <View pointerEvents="none" style={st.closeBtnStitch} />
              {Svg && Path ? (
                <Svg width={isWide ? 14 : 12} height={isWide ? 14 : 12} viewBox="0 0 16 16">
                  <Path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
                </Svg>
              ) : <Text style={st.closeFallbackGlyph}>X</Text>}
            </TactilePressable>
          </View>

          {isWide && (
            <View style={st.wideCharBarWrap} testID="style-store-char-switcher">
              {CHARACTERS.length > 6 && (
                <TactilePressable testID="style-store-char-scroll-left" translateY={BTN_PRESS.smallTranslateY} onPress={() => scrollWideChars(-280)} accessibilityRole="button" accessibilityLabel="Scroll fighters left" style={st.wideCharNavBtn}>
                  <Text style={st.wideCharNavText}>‹</Text>
                </TactilePressable>
              )}
              <ScrollView
                ref={wideCharScrollRef} horizontal showsHorizontalScrollIndicator={Platform.OS === 'web'}
                onLayout={handleCharStripLayout} onContentSizeChange={handleCharStripContentSize}
                onScroll={handleCharStripScroll} scrollEventThrottle={32} style={st.wideCharScroll}
                contentContainerStyle={[st.wideCharBar, CHARACTERS.length <= 6 && { flexGrow: 1, justifyContent: 'center' }]}
              >
                {characterPills}
              </ScrollView>
              {CHARACTERS.length > 6 && (
                <TactilePressable testID="style-store-char-scroll-right" translateY={BTN_PRESS.smallTranslateY} onPress={() => scrollWideChars(280)} accessibilityRole="button" accessibilityLabel="Scroll fighters right" style={st.wideCharNavBtn}>
                  <Text style={st.wideCharNavText}>›</Text>
                </TactilePressable>
              )}
            </View>
          )}

          <View style={isWide ? st.wideBody : isCompactLandscape ? st.compactLandscapeBody : st.mobileBody}>
            {heroPanel}
            {catalogPanel}
          </View>
        </Animated.View>
      </Animated.View>
    </MotionModal>
  );
};

/** Global root host mounted inside `app/_layout.tsx` alongside `<WardrobeProvider hasGlobalHost>`. */
export const StyleStoreHost: React.FC = () => {
  const { isStoreOpen, storeCharacter, storeUnlockedFighters, closeStyleStore } = useWardrobe();
  return <StyleStoreModal visible={isStoreOpen} onClose={closeStyleStore} initialCharacter={storeCharacter} unlockedFighters={storeUnlockedFighters} />;
};

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(24, 18, 14, 0.76)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  sheet: { position: 'relative', width: '100%', backgroundColor: '#3E3228', borderRadius: RADIUS.sheet, borderWidth: 2, borderColor: '#665341', overflow: 'hidden' },
  fullImg: { width: '100%', height: '100%' },
  rowScroll: { flexGrow: 0, flexShrink: 0 },
  header: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11 },
  headerCompact: { gap: 6, paddingHorizontal: 11, paddingVertical: 8 },
  headerTitleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'nowrap' },
  headerTitle: { fontFamily: DISPLAY_FONT, fontSize: 17, fontWeight: '900', letterSpacing: 1.1, color: INK },
  freeHeaderMeta: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.4, color: INK, opacity: 0.72 },
  unlockCountText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '800', color: INK, opacity: 0.72, fontVariant: ['tabular-nums'] },
  headerNewRibbonPlate: { position: 'relative', minWidth: 52, height: 22, paddingLeft: 13, paddingRight: 9, alignItems: 'center', justifyContent: 'center' },
  headerNewPillText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 0.5, color: '#FFFFFF' },
  closeBtn: { position: 'relative', width: 36, height: 36, borderRadius: 18, backgroundColor: PAPER.cream, borderWidth: 2, borderColor: PAPER.goldEdge, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  closeBtnStitch: { position: 'absolute', top: 2.5, right: 2.5, bottom: 2.5, left: 2.5, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.stitchDark },
  closeFallbackGlyph: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: INK },
  noneThumbBadge: { backgroundColor: 'rgba(54, 41, 32, 0.06)', borderWidth: 1.5, borderColor: PAPER.stickerWhite, alignItems: 'center', justifyContent: 'center' },
  noneThumbBadgeActive: { backgroundColor: 'rgba(43, 122, 114, 0.12)', borderColor: 'rgba(255, 255, 255, 0.65)' },
  noneFallbackGlyph: { fontFamily: DISPLAY_FONT, fontSize: 18, fontWeight: '900', color: '#6E6256' },
  wideCharBarWrap: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingHorizontal: 10, paddingTop: 8, borderBottomWidth: 2, borderBottomColor: PAPER.goldDark, flexShrink: 0 },
  wideCharScroll: { flex: 1, flexGrow: 1, minWidth: 0, overflow: 'hidden' },
  wideCharBar: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'flex-end', gap: 6, paddingHorizontal: 2, paddingTop: 8, paddingRight: 24 },
  wideCharNavBtn: { width: 28, height: 32, borderRadius: 14, marginBottom: 4, backgroundColor: PAPER.walnutSurface, borderWidth: 1.25, borderColor: PAPER.walnutBorder, alignItems: 'center', justifyContent: 'center', flexShrink: 0, zIndex: 4 },
  wideCharNavText: { fontSize: 18, lineHeight: 20, fontWeight: '900', color: PAPER.cream },
  wideBody: { flex: 1, flexDirection: 'row', gap: 12, paddingHorizontal: 12, paddingBottom: 12, paddingTop: 10, minHeight: 0 },
  compactLandscapeBody: { flex: 1, flexDirection: 'row', gap: 8, padding: 8, minHeight: 0 },
  mobileBody: { flex: 1, flexDirection: 'column', gap: 6, padding: 10, paddingTop: 6, minHeight: 0 },
  heroCol: { flexGrow: 0, flexShrink: 0 },
  heroColWide: { width: 374, height: '100%' },
  folderStripWrap: { position: 'relative', flexShrink: 0 },
  folderGoldRule: { height: 2, backgroundColor: PAPER.goldDark, marginTop: -1, borderRadius: 1 },
  charRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, paddingTop: 6, paddingRight: 4 },
  charPill: { position: 'relative', flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 4, paddingLeft: 7, paddingRight: 9, paddingVertical: 5, overflow: 'visible' },
  charPillCompact: { paddingLeft: 6, paddingRight: 7, paddingVertical: 5, gap: 4 },
  charPillWide: { paddingLeft: 8, paddingRight: 10, paddingVertical: 6, gap: 5, flexShrink: 0 },
  tabActiveRaise: { paddingVertical: 6.5, zIndex: 2 },
  tabTextActive: { color: INK, fontWeight: '900' },
  charPillOffscreenFallback: { backgroundColor: '#554434', borderTopLeftRadius: 9, borderTopRightRadius: 9 },
  charPortraitWrap: { position: 'relative', flexShrink: 0 },
  charPortraitRing: { backgroundColor: PAPER.stickerWhite, borderWidth: 1.5, borderColor: PAPER.stickerWhite, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  charPortraitRingUnrescued: { backgroundColor: '#9C8F7F', borderColor: '#6E6050' },
  charLockIcon: { position: 'absolute', right: -4, bottom: -3, alignItems: 'center', justifyContent: 'center' },
  charPillName: { fontFamily: DISPLAY_FONT, flexShrink: 1, fontSize: 10.5, fontWeight: '800', color: PAPER.cream },
  charPillNameCompact: { maxWidth: 68 },
  charPillNameWide: { fontSize: 12 },
  charWornDot: { position: 'absolute', top: -7, right: -5, zIndex: 8, backgroundColor: PAPER.teal, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.stickerWhite, minWidth: 18, height: 18, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  charWornDotText: { fontSize: 9.5, fontWeight: '900', fontFamily: MONO_FONT, fontVariant: ['tabular-nums'], color: COLORS.canvasWhite },
  stageCard: { position: 'relative', padding: 10, gap: 6 },
  stageCardWide: { flex: 1, justifyContent: 'space-between', padding: 12 },
  stageCardCompact: { padding: 8, gap: 5 },
  stageShowcaseBody: { width: '100%' },
  stageShowcaseBodyWide: { flex: 1, minHeight: 0, width: '100%' },
  shadowboxOuter: { flexShrink: 0, position: 'relative', borderRadius: 12, overflow: 'hidden' },
  boutiqueWindowLayer: { position: 'absolute', top: '9%', right: '8%', bottom: '9%', left: '8%' },
  shadowboxFrameOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 5 },
  shadowboxWide: { flex: 1, minHeight: 300 },
  stageInnerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', zIndex: 3, paddingTop: 18, paddingBottom: 14 },
  stageOverlayTop: { position: 'absolute', top: 8, left: 10, right: 10, zIndex: 7, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' },
  stageNameBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(251, 246, 236, 0.90)', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(138, 108, 72, 0.45)', paddingHorizontal: 9, paddingVertical: 3, maxWidth: '64%' },
  stageBadgeName: { fontFamily: DISPLAY_FONT, flexShrink: 1, fontSize: 13, fontWeight: '900', color: INK },
  stageBadgeWorn: { fontFamily: MONO_FONT, fontVariant: ['tabular-nums'], fontSize: 9.5, fontWeight: '800', color: PAPER.inkMuted, flexShrink: 1 },
  cosmeticOnlyPill: { backgroundColor: 'rgba(251, 246, 236, 0.88)', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(138, 108, 72, 0.42)', paddingHorizontal: 8, paddingVertical: 3, flexShrink: 1 },
  cosmeticOnlyPillText: { fontFamily: BODY_FONT, fontSize: 9.5, fontWeight: '800', color: PAPER.inkMuted },
  stageOverlayBottom: { position: 'absolute', bottom: 8, left: 10, right: 10, zIndex: 7, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 6 },
  stageOverlayBottomWide: { flexDirection: 'column', alignItems: 'stretch', left: 30, right: 30, bottom: 26, gap: 5 },
  stageOverlayBottomLeft: { flexShrink: 1, minWidth: 0, alignItems: 'flex-start', gap: 4 },
  stageCaptionPill: { backgroundColor: 'rgba(251, 246, 236, 0.92)', borderRadius: 10, borderWidth: 1, borderColor: 'rgba(43, 122, 114, 0.35)', paddingHorizontal: 8, paddingVertical: 3, maxWidth: '100%' },
  stageCaptionPillText: { fontFamily: BODY_FONT, fontSize: 10.5, lineHeight: 13.5, fontWeight: '800', color: COLORS.tealSurface },
  stageFloatingControls: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  stageFloatingControlsWide: { alignSelf: 'flex-end' },
  creed: { fontFamily: DISPLAY_FONT, fontSize: 15, color: PAPER.cream, textAlign: 'center', paddingHorizontal: 12, paddingTop: 6, paddingBottom: 10 },
  floatingSurpriseBtn: { position: 'relative', minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6 },
  floatingSurpriseBtnWide: { minHeight: 36, paddingHorizontal: 12 },
  floatingSurpriseText: { fontFamily: DISPLAY_FONT, flexShrink: 1, fontSize: 12, fontWeight: '900', letterSpacing: 0.25, color: INK },
  floatingResetBtn: { position: 'relative', width: 34, height: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  floatingResetBtnWide: { width: 'auto', height: 'auto', minHeight: 36, paddingHorizontal: 14, gap: 5 },
  stopEmoteChip: { alignSelf: 'flex-start', backgroundColor: '#FEE2E2', borderRadius: 999, borderWidth: 1.5, borderColor: COLORS.redSurface, paddingHorizontal: 8, paddingVertical: 2 },
  stopEmoteText: { fontSize: 10.5, fontWeight: '900', color: COLORS.redSurface },
  resetBtnText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: INK },
  quickEmotionWrap: { marginTop: 6, gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(56, 56, 56, 0.14)', paddingTop: 6 },
  quickEmotionWrapCompact: { marginTop: 5, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(92, 68, 44, 0.2)', paddingTop: 5 },
  quickEmotionLabel: { fontFamily: DISPLAY_FONT, flexShrink: 1, fontSize: 10, fontWeight: '900', letterSpacing: 1, color: INK, opacity: 0.6 },
  quickEmotionRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 1, paddingRight: 8 },
  quickEmotionWrapGrid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5, paddingVertical: 1 },
  quickEmoChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: COLORS.paperBeige },
  quickEmoChipActive: { backgroundColor: COLORS.tealSurface },
  autoEmotionText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  quickEmoText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: INK },
  quickEmoTextActive: { color: COLORS.canvasWhite },
  catalogCol: { flex: 1, minHeight: 0, gap: 6 },
  tabBarRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, paddingTop: 8, paddingRight: 12 },
  tabGroupInline: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, flexShrink: 0 },
  tabGroupSep: { width: 1, height: 18, marginBottom: 6, backgroundColor: 'rgba(255, 250, 238, 0.22)', marginHorizontal: 1, flexShrink: 0 },
  tabBtn: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 34, paddingHorizontal: 6.5, paddingVertical: 6, overflow: 'visible', flexShrink: 0 },
  tabBtnCompact: { minHeight: 32, paddingHorizontal: 6, paddingVertical: 5, gap: 3 },
  tabBtnUltraNarrow: { paddingHorizontal: 4, gap: 2 },
  tabBtnText: { fontFamily: DISPLAY_FONT, flexShrink: 1, fontSize: 10.5, fontWeight: '800', color: PAPER.cream },
  tabNewPill: { position: 'absolute', top: -6, right: -2, zIndex: 8, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: PAPER.crimson, borderWidth: 1.5, borderColor: PAPER.stickerWhite, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, ...PAPER_SHADOW.sm },
  tabNewPillText: { fontFamily: MONO_FONT, fontSize: 9, fontWeight: '900', color: '#FFFFFF' },
  tabEquippedDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: COLORS.logicTeal },
  swatchBar: { position: 'relative', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 6, gap: 8, flexShrink: 0 },
  swatchBarCompact: { paddingHorizontal: 16, paddingVertical: 5, gap: 7 },
  swatchBarLabel: { fontFamily: DISPLAY_FONT, flexShrink: 0, fontSize: 10, fontWeight: '900', letterSpacing: 0.8, color: '#4B331C' },
  swatchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  swatchDotBtn: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', padding: 2 },
  swatchDotBtnActive: { backgroundColor: 'rgba(255, 222, 0, 0.25)', borderWidth: 2, borderColor: COLORS.actionYellow },
  swatchCircle: { width: 18, height: 18, borderRadius: 9 },
  gridScroll: { flex: 1, minHeight: 0 },
  itemGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2, paddingRight: 4 },
  thumbStageCompact: { height: 52, width: '100%', paddingTop: 2, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  lockedThumbWrap: { opacity: 0.84 },
  eyeThumbFrame: { borderRadius: 10, backgroundColor: '#F3E9D8', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  eyeThumbZoom: { transform: [{ scale: 1.22 }, { translateY: 2 }] },
  inlineNewPill: { backgroundColor: PAPER.crimson, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  inlineNewPillText: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5, color: '#FFFFFF' },
  playingTag: { backgroundColor: PAPER.teal, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  playingTagText: { fontFamily: MONO_FONT, fontSize: 9, fontWeight: '900', letterSpacing: 0.5, color: COLORS.canvasWhite },
  emoteCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.ivoryCard, borderRadius: 12, padding: 10, gap: 10 },
  emoteCardPlaying: { backgroundColor: '#FFFDF0', borderWidth: 2, borderColor: COLORS.logicTeal },
  emoteCardMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  emoteIconBox: { width: 38, height: 38, borderRadius: 10, backgroundColor: COLORS.paperBeige, alignItems: 'center', justifyContent: 'center' },
  emoteTextCol: { flex: 1, minWidth: 0, gap: 2 },
  emoteTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  emoteName: { fontFamily: BODY_FONT, flexShrink: 1, fontSize: 13, fontWeight: '800', color: INK },
  emoteTagline: { fontFamily: BODY_FONT, fontSize: 11, color: INK, opacity: 0.72 },
  favBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.paperBeige, alignItems: 'center', justifyContent: 'center' },
  emotionFilterRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  filterPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: COLORS.walnutSurface },
  filterPillText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: COLORS.ivoryCard },
  emotionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  emotionCard: { position: 'relative', backgroundColor: COLORS.ivoryCard, borderRadius: 12, padding: 10, gap: 4, alignItems: 'flex-start' },
  emotionCardTop: { flexDirection: 'row', alignItems: 'center', gap: 6, width: '100%' },
  emotionDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  emotionCardName: { fontFamily: BODY_FONT, flex: 1, flexShrink: 1, fontSize: 12, fontWeight: '800', color: INK },
  emotionCardTrigger: { fontFamily: BODY_FONT, fontSize: 10.5, lineHeight: 14, color: INK, opacity: 0.72 },
});

export default StyleStoreModal;
