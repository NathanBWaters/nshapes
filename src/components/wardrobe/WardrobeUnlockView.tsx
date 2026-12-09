/**
 * Live-Equip Batched Wardrobe Unlock View — shared between Adventure Mode's
 * `UnlockReveal.tsx` and standalone `WardrobeUnlockModal.tsx` (Starfall Summit
 * & Free Play).
 *
 * Shows ALL newly earned wardrobe assets (hats, shades, neckwear, outfits,
 * capes, props, eye styles, and emotes) together on ONE celebratory screen
 * alongside a live animated `SkeletalRigRenderer` preview of the player's
 * active fighter so they can immediately equip 1 or all items and see them
 * live on their character.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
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
import Icon from '@/components/Icon';
import {
  CraftIcon,
  PaperRibbon,
  PaperSticker,
  PaperTextureLayer,
  TheaterPedestal,
} from '@/components/papercraft';
import { useWardrobe } from '@/context/WardrobeContext';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { triggerHaptic } from '@/utils/haptics';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SPRING } from '@/utils/motion';
import type { CharacterName } from '@/types';
import {
  CHARACTERS,
  CHARACTERS_BY_ID,
  SkeletalRigRenderer,
  describeWardrobeAsset,
  getCosmeticById,
  getCosmeticSwatchOptions,
  resolveCosmeticColors,
  resolveRigCharacterId,
  type CosmeticSlot,
  type EmoteDef,
  type EyeStyleId,
  type RigCharacterId,
  type RigReactionEvent,
  type WardrobeAssetDisplay,
  type WardrobeAssetKey,
  type WardrobeLoadout,
} from '@/rig';
import { resolveLoadoutForRenderer } from '@/rig/wardrobeStore';
import { DARK, INK } from '@/adventure/components/ui';
import { CosmeticThumb } from './CosmeticThumb';

const GOLD = DARK.gold;
const IS_TEST_ENV =
  typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

export interface WardrobeUnlockViewProps {
  /** One or more newly unlocked wardrobe asset keys to celebrate together */
  assetKeys: readonly WardrobeAssetKey[];
  /** Active fighter dressed up live on the stage */
  character: CharacterName | RigCharacterId | string;
  /** Compact landscape spacing */
  compact?: boolean;
  /** Reduced-motion override */
  reduced?: boolean;
  testID?: string;
}

export const WardrobeUnlockView: React.FC<WardrobeUnlockViewProps> = ({
  assetKeys,
  character,
  compact = false,
  reduced: reducedProp,
  testID = 'wardrobe-unlock-view',
}) => {
  const systemReduced = useReducedMotion();
  const reduced = reducedProp ?? systemReduced;
  const appActive = useAppActive();
  const {
    getLoadout,
    equipCosmetic,
    setSwatch,
    setEyeStyle,
    setFavoriteEmote,
  } = useWardrobe();

  const rigId: RigCharacterId = useMemo(
    () => resolveRigCharacterId(character) ?? 'orange_tabby',
    [character]
  );
  const charDef = CHARACTERS_BY_ID[rigId] ?? CHARACTERS[0];
  const loadout = getLoadout(rigId);
  const resolved = useMemo(() => resolveLoadoutForRenderer(loadout), [loadout]);

  const items = useMemo<WardrobeAssetDisplay[]>(() => {
    const seen = new Set<string>();
    const out: WardrobeAssetDisplay[] = [];
    for (const k of assetKeys) {
      if (seen.has(k)) continue;
      seen.add(k);
      const desc = describeWardrobeAsset(k);
      if (desc) out.push(desc);
    }
    return out;
  }, [assetKeys]);

  // Detect per-slot duplicate buckets (e.g. Levels 1-1..1-5 giving 2 Hats / 2 Neckwear / 2 Capes / 2 Shades / 2 Outfits,
  // including 3-item first-clear ★★★ reveals with 2 same-slot items + 1 bonus item!)
  const {
    bucketMap,
    duplicateBuckets,
    hasSameSlotPair,
    isPureSameSlotChoice,
    pairCategoryLabel,
  } = useMemo(() => {
    const map = new Map<string, WardrobeAssetDisplay[]>();
    for (const item of items) {
      const bucket = item.kind === 'cosmetic' ? `slot:${item.slot}` : item.kind;
      const list = map.get(bucket);
      if (list) list.push(item);
      else map.set(bucket, [item]);
    }
    const dups = new Set<string>();
    let pairLabel = 'Style';
    for (const [bucket, group] of map.entries()) {
      if (group.length > 1) {
        if (dups.size === 0) pairLabel = group[0]?.categoryLabel ?? 'Style';
        dups.add(bucket);
      }
    }
    return {
      bucketMap: map,
      duplicateBuckets: dups,
      hasSameSlotPair: dups.size > 0,
      isPureSameSlotChoice: items.length >= 2 && map.size === 1,
      pairCategoryLabel: pairLabel,
    };
  }, [items]);

  const hasEyeUnlock = useMemo(() => items.some((it) => it.kind === 'eye'), [items]);

  // Snapshot the character's pre-reveal loadout so trying on a new item (e.g. Perched Tangerine)
  // and unequipping it restores what the player was already wearing (e.g. Sprout Leaf + its swatch)!
  const [initialSnapshot, setInitialSnapshot] = useState<{
    rigId: RigCharacterId;
    loadout: WardrobeLoadout;
  }>(() => ({
    rigId,
    loadout: {
      ...loadout,
      swatches: { ...(loadout.swatches ?? {}) },
    },
  }));
  useEffect(() => {
    if (initialSnapshot.rigId !== rigId) {
      setInitialSnapshot({
        rigId,
        loadout: {
          ...loadout,
          swatches: { ...(loadout.swatches ?? {}) },
        },
      });
    }
  }, [initialSnapshot.rigId, rigId, loadout]);

  const [activeEmote, setActiveEmote] = useState<EmoteDef | null>(null);
  const [emotePlayId, setEmotePlayId] = useState(0);
  const [reaction, setReaction] = useState<RigReactionEvent | null>(null);
  // Keep open neutral eyes whenever an eye style (like Cozy Dots!) is being unlocked or equipped
  // so closed smiling victory arcs never hide the selected eye style.
  const [inspectingEyes, setInspectingEyes] = useState<boolean>(() =>
    items.some((it) => it.kind === 'eye')
  );
  useEffect(() => {
    if (hasEyeUnlock) {
      setInspectingEyes(true);
    }
  }, [hasEyeUnlock]);

  const [caption, setCaption] = useState<string>(
    isPureSameSlotChoice
      ? `Two ${pairCategoryLabel.toLowerCase()} choices unlocked — tap to try on ${charDef.name}!`
      : hasSameSlotPair
        ? `Pick 1 ${pairCategoryLabel.toLowerCase()} + try your bonus look on ${charDef.name}!`
        : items.length > 1
          ? `Tap any item to try it on ${charDef.name}!`
          : `Tap below to equip on ${charDef.name}!`
  );
  const reactionSeqRef = useRef(0);

  const stagePop = useSharedValue(1);
  useEffect(() => () => cancelAnimation(stagePop), [stagePop]);

  const pulseStage = useCallback(() => {
    if (reduced) return;
    cancelAnimation(stagePop);
    stagePop.value = withSequence(
      withTiming(1.07, { duration: MS.feedback, easing: EASE.popSoft }),
      withSpring(1, SPRING.playful)
    );
  }, [reduced, stagePop]);

  const stagePopStyle = useAnimatedStyle(() => ({
    transform: [{ scale: stagePop.value }],
  }));

  const triggerReaction = useCallback((type: RigReactionEvent['type']) => {
    reactionSeqRef.current += 1;
    setReaction({ type, id: reactionSeqRef.current });
  }, []);

  const isItemEquipped = useCallback(
    (item: WardrobeAssetDisplay): boolean => {
      if (item.kind === 'cosmetic' && item.slot) {
        return loadout[item.slot] === item.id;
      }
      if (item.kind === 'eye') {
        return loadout.eyeStyle === item.id;
      }
      if (item.kind === 'emote') {
        return loadout.favoriteEmoteId === item.id;
      }
      return false;
    },
    [loadout]
  );

  // When two unlocked items share the same slot, "All Equipped" counts unique slots/kinds
  const allEquipped = useMemo(() => {
    if (items.length === 0) return false;
    for (const group of bucketMap.values()) {
      if (!group.some(isItemEquipped)) return false;
    }
    return true;
  }, [items.length, bucketMap, isItemEquipped]);

  const pairPicked = useMemo(() => {
    if (!hasSameSlotPair) return false;
    for (const bucket of duplicateBuckets) {
      const group = bucketMap.get(bucket);
      if (!group || !group.some(isItemEquipped)) return false;
    }
    return true;
  }, [hasSameSlotPair, duplicateBuckets, bucketMap, isItemEquipped]);

  const revealedIdsBySlot = useMemo(() => {
    const map = new Map<CosmeticSlot, Set<string>>();
    for (const it of items) {
      if (it.kind === 'cosmetic' && it.slot) {
        const set = map.get(it.slot) ?? new Set<string>();
        set.add(it.id);
        map.set(it.slot, set);
      }
    }
    return map;
  }, [items]);

  const revealedEyeIds = useMemo(
    () => new Set(items.filter((it) => it.kind === 'eye').map((it) => it.id)),
    [items]
  );

  const handleToggleItem = useCallback(
    (item: WardrobeAssetDisplay) => {
      triggerHaptic('light');
      const worn = isItemEquipped(item);

      if (item.kind === 'cosmetic' && item.slot) {
        if (worn) {
          sfx('deselect');
          const preLoadout = initialSnapshot.rigId === rigId ? initialSnapshot.loadout : null;
          const prevItemId = preLoadout?.[item.slot] ?? null;
          const prevSwatchId = preLoadout?.swatches?.[item.slot] ?? null;
          const slotRevealed = revealedIdsBySlot.get(item.slot);
          if (prevItemId && prevItemId !== item.id && !slotRevealed?.has(prevItemId)) {
            equipCosmetic(rigId, item.slot, prevItemId, prevSwatchId);
            const prevDef = getCosmeticById(prevItemId);
            setCaption(`Restored ${prevDef?.name ?? 'previous look'} on ${charDef.name}`);
          } else {
            equipCosmetic(rigId, item.slot, null);
            setCaption(`Took off ${item.name}`);
          }
          return;
        }
        sfx('confirm');
        setActiveEmote(null);
        equipCosmetic(rigId, item.slot, item.id);
        pulseStage();
        if (!inspectingEyes) {
          triggerReaction(item.slot === 'eyewear' ? 'cool' : 'powerup');
        }
        setCaption(`Wearing ${item.name} on ${charDef.name}!`);
        return;
      }

      if (item.kind === 'eye') {
        setInspectingEyes(true);
        setActiveEmote(null);
        setReaction(null);
        if (worn) {
          sfx('deselect');
          const preLoadout = initialSnapshot.rigId === rigId ? initialSnapshot.loadout : null;
          const prevEye = preLoadout?.eyeStyle ?? 'default';
          if (prevEye && prevEye !== item.id && !revealedEyeIds.has(prevEye)) {
            setEyeStyle(rigId, prevEye);
            setCaption(`Restored ${charDef.name}'s previous eyes`);
          } else {
            setEyeStyle(rigId, 'default');
            setCaption(`Restored ${charDef.name}'s default eyes`);
          }
          return;
        }
        sfx('confirm');
        setEyeStyle(rigId, item.id as EyeStyleId);
        pulseStage();
        // Do NOT trigger closed-eye `'joy'` reaction here so the newly selected eye style
        // (e.g. Cozy Dots) is immediately visible on the character preview above!
        setCaption(`${item.name} eyes equipped on ${charDef.name}!`);
        return;
      }

      if (item.kind === 'emote' && item.emote) {
        sfx('confirm');
        setInspectingEyes(false);
        setActiveEmote(item.emote);
        setEmotePlayId(n => n + 1);
        setFavoriteEmote(rigId, item.emote.id);
        pulseStage();
        setCaption(`Performing ${item.name} & pinned as favorite!`);
      }
    },
    [
      isItemEquipped,
      rigId,
      initialSnapshot,
      revealedIdsBySlot,
      revealedEyeIds,
      equipCosmetic,
      setEyeStyle,
      setFavoriteEmote,
      pulseStage,
      inspectingEyes,
      triggerReaction,
      charDef.name,
    ]
  );

  const handleEquipAll = useCallback(() => {
    if (items.length === 0) return;
    triggerHaptic('medium');
    sfx('confirm');
    let latestEmote: EmoteDef | null = null;
    let equippedEye = false;
    for (const group of bucketMap.values()) {
      // Never clobber a same-slot choice pair: keep the player's current pick if one is worn,
      // otherwise equip only the first item of the pair (leaving the alternate untouched).
      if (group.length > 1 && group.some(isItemEquipped)) {
        const picked = group.find(isItemEquipped)!;
        if (picked.kind === 'eye') equippedEye = true;
        else if (picked.kind === 'emote' && picked.emote) latestEmote = picked.emote;
        continue;
      }
      const item = group[0];
      if (!item) continue;
      if (item.kind === 'cosmetic' && item.slot) {
        equipCosmetic(rigId, item.slot, item.id);
      } else if (item.kind === 'eye') {
        setEyeStyle(rigId, item.id as EyeStyleId);
        equippedEye = true;
      } else if (item.kind === 'emote' && item.emote) {
        setFavoriteEmote(rigId, item.emote.id);
        latestEmote = item.emote;
      }
    }
    if (latestEmote) {
      setInspectingEyes(false);
      setActiveEmote(latestEmote);
      setEmotePlayId(n => n + 1);
    } else if (equippedEye) {
      // Keep neutral open eyes so newly equipped eye styles stay clearly visible!
      setInspectingEyes(true);
      setReaction(null);
    } else {
      triggerReaction('ecstatic');
    }
    pulseStage();
    setCaption(
      hasSameSlotPair
        ? `Equipped ${bucketMap.size} new looks on ${charDef.name} — tap the other ${pairCategoryLabel.toLowerCase()} to swap!`
        : items.length > 1
          ? `Equipped all ${items.length} new looks on ${charDef.name}!`
          : `Equipped ${items[0].name} on ${charDef.name}!`
    );
  }, [
    items,
    bucketMap,
    hasSameSlotPair,
    pairCategoryLabel,
    isItemEquipped,
    rigId,
    equipCosmetic,
    setEyeStyle,
    setFavoriteEmote,
    triggerReaction,
    pulseStage,
    charDef.name,
  ]);

  const handlePickSwatch = useCallback(
    (slot: CosmeticSlot, swatchId: string | null, label: string) => {
      sfx('click');
      triggerHaptic('light');
      setSwatch(rigId, slot, swatchId);
      pulseStage();
      setCaption(`Colorway: ${label}`);
    },
    [rigId, setSwatch, pulseStage]
  );

  const { width: winW } = useWindowDimensions();
  const useThreeCol = items.length === 3 && winW >= 360;
  const heroSize = compact ? 104 : 174;
  const pedestalW = compact ? 176 : 244;
  const heroHeadroom = Math.max(16, heroSize - Math.round(pedestalW * 0.44 * 0.52) + 2);
  const cosmeticSize = compact ? 58 : useThreeCol ? 84 : 86;
  const captionSingleLine = caption.length <= 58;

  return (
    <View style={st.root} testID={testID}>
      {/* Live Interactive Character Paper Theater Showcase Stage */}
      <View style={[st.stageCard, compact && st.stageCardCompact]} testID="wardrobe-unlock-stage">
        <View style={st.stageTopStack}>
          <View style={st.stageTopRow}>
            <View style={[st.charBadge, PAPER_SHADOW.sm]}>
              <View pointerEvents="none" style={st.charBadgeStitch} />
              <CraftIcon name="sparkles" size={14} />
              <Text style={st.charBadgeText} numberOfLines={1}>
                {`Wearing on ${charDef.name}`}
              </Text>
            </View>
            {hasSameSlotPair && (
              <View
                style={[st.choiceBadge, PAPER_SHADOW.sm, pairPicked && st.choiceBadgePicked]}
                testID="wardrobe-unlock-same-slot-badge"
              >
                <View pointerEvents="none" style={st.choiceBadgeStitch} />
                <Text style={[st.choiceBadgeText, pairPicked && st.choiceBadgeTextPicked]}>
                  {pairPicked ? 'Picked ✓' : `Pick 1 ${pairCategoryLabel}`}
                </Text>
              </View>
            )}
          </View>
          {items.length > 1 && !isPureSameSlotChoice && (
            <View style={st.equipAllRow}>
              <TouchableOpacity
                testID="wardrobe-unlock-equip-all"
                onPress={handleEquipAll}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Equip ${hasSameSlotPair ? bucketMap.size : items.length} new wardrobe items on ${charDef.name}`}
                style={st.equipAllTouch}
              >
                <PaperRibbon
                  tone={allEquipped ? 'teal' : 'gold'}
                  notches="right"
                  size="sm"
                >
                  <View style={st.equipAllInner}>
                    <CraftIcon name={allEquipped ? 'check-badge' : 'jester'} size={15} />
                    <Text style={[st.equipAllLabel, allEquipped && st.equipAllLabelOn]}>
                      {allEquipped ? 'All Equipped ✓' : 'Equip All'}
                    </Text>
                  </View>
                </PaperRibbon>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <Pressable
          testID="wardrobe-unlock-hero-tap"
          onPress={() => {
            sfx('click');
            pulseStage();
            triggerReaction(inspectingEyes ? 'confident' : 'joy');
          }}
          accessibilityRole="button"
          accessibilityLabel={`Preview ${charDef.name} wearing unlocked items`}
          style={[st.stageCenter, { paddingTop: heroHeadroom }]}
        >
          <TheaterPedestal width={pedestalW}>
            <Animated.View style={[st.standeeWrap, stagePopStyle]}>
              <PaperSticker borderPx={3.4} showShadow>
                <SkeletalRigRenderer
                  character={charDef}
                  equipped={resolved.equipped}
                  colorOverrides={resolved.colorOverrides}
                  eyeStyle={resolved.eyeStyle}
                  emote={activeEmote}
                  emotePlayId={emotePlayId}
                  reaction={reaction}
                  emotion={inspectingEyes ? 'neutral' : undefined}
                  blinkStageOverride={inspectingEyes ? 0 : undefined}
                  mood="idle"
                  size={heroSize}
                  animate={!IS_TEST_ENV && appActive && !reduced}
                />
              </PaperSticker>
            </Animated.View>
          </TheaterPedestal>
        </Pressable>

        <PaperRibbon
          tone="cream"
          curved="down"
          size="sm"
          style={st.captionRibbon}
        >
          <Text
            style={st.caption}
            testID="wardrobe-unlock-caption"
            numberOfLines={captionSingleLine ? 1 : 2}
            adjustsFontSizeToFit={captionSingleLine}
            minimumFontScale={0.82}
          >
            {caption}
          </Text>
        </PaperRibbon>
      </View>

      {/* Batched Unlock Cards — tap any item to equip immediately & see live on stage */}
      <View
        style={[st.grid, useThreeCol && st.gridThreeCol, items.length === 1 && st.gridSingle]}
        testID="wardrobe-unlock-grid"
      >
        {items.map((item) => {
          const worn = isItemEquipped(item);
          const itemBucket = item.kind === 'cosmetic' ? `slot:${item.slot}` : item.kind;
          const isPairItem = duplicateBuckets.has(itemBucket);
          const activeSwatchId =
            item.kind === 'cosmetic' && item.slot ? loadout.swatches?.[item.slot] ?? null : null;
          const thumbColors =
            item.cosmetic && worn
              ? resolveCosmeticColors(item.cosmetic, activeSwatchId)
              : item.cosmetic?.defaultColors;
          const swatchOptions = item.cosmetic ? getCosmeticSwatchOptions(item.cosmetic) : [];
          const hasSwatches = swatchOptions.length > 1;

          const rawCat = item.categoryLabel.toUpperCase();
          const compactCat = useThreeCol && rawCat.length > 7 ? rawCat.slice(0, 4) : rawCat;
          const cardCatLabel =
            isPairItem && !isPureSameSlotChoice ? `${compactCat} · PICK 1` : rawCat;

          return (
            <View
              key={item.key}
              style={[
                st.itemCard,
                PAPER_SHADOW.lg,
                useThreeCol && st.itemCardThreeCol,
                items.length === 1 && st.itemCardSingle,
                worn && st.itemCardWorn,
              ]}
            >
              <PaperTextureLayer tone="navy" opacity={0.46} borderRadius={13} />
              <TouchableOpacity
                testID={`wardrobe-unlock-card-${item.id}`}
                onPress={() => handleToggleItem(item)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityState={{ selected: worn }}
                accessibilityLabel={`${item.name}, ${item.categoryLabel}${worn ? ', equipped' : ', tap to equip'}`}
                style={st.itemCardBody}
              >
                <View style={st.cardTopMeta}>
                  <Text
                    style={[st.catTag, useThreeCol && st.catTagThreeCol]}
                    numberOfLines={1}
                    adjustsFontSizeToFit={useThreeCol}
                    minimumFontScale={0.8}
                  >
                    {cardCatLabel}
                  </Text>
                  <View style={[st.statusPill, useThreeCol && st.statusPillThreeCol, worn && st.statusPillWorn]}>
                    <Text style={[st.statusPillText, useThreeCol && st.statusPillTextThreeCol, worn && st.statusPillTextWorn]}>
                      {item.kind === 'emote'
                        ? worn
                          ? '★ PINNED'
                          : 'PLAY'
                        : worn
                          ? '✓ WORN'
                          : 'EQUIP'}
                    </Text>
                  </View>
                </View>

                <View style={[st.thumbWrap, compact && st.thumbWrapCompact]}>
                  {item.cosmetic ? (
                    <CosmeticThumb
                      item={item.cosmetic}
                      colors={thumbColors}
                      characterId={rigId}
                      size={cosmeticSize}
                    />
                  ) : item.eyeStyle ? (
                    <View style={st.eyeThumbCircle}>
                      <SkeletalRigRenderer
                        character={charDef}
                        eyeStyle={item.eyeStyle.id}
                        emotion="neutral"
                        size={compact ? 46 : 56}
                        animate={false}
                        lightweight
                        closeup="face"
                        blinkStageOverride={0}
                      />
                    </View>
                  ) : (
                    <View style={st.emoteThumbBadge}>
                      <Icon name={item.icon} size={28} color={INK} noShadow />
                    </View>
                  )}
                </View>

                <Text style={[st.itemName, useThreeCol && st.itemNameThreeCol]} numberOfLines={2}>
                  {item.name}
                </Text>
                <Text style={[st.itemTagline, useThreeCol && st.itemTaglineThreeCol]} numberOfLines={useThreeCol ? 3 : 2}>
                  {item.tagline}
                </Text>
              </TouchableOpacity>

              {/* Inline deduplicated colorway swatches when a multi-color wearable is equipped */}
              {worn && item.cosmetic && item.slot && hasSwatches && (
                <View style={st.swatchRow} testID={`wardrobe-unlock-swatches-${item.id}`}>
                  {swatchOptions.map((opt) => {
                    const isSelected = opt.isDefault
                      ? !activeSwatchId || activeSwatchId === opt.aliasSwatchId
                      : activeSwatchId === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.key}
                        testID={`wardrobe-unlock-swatch-${item.id}-${opt.key}`}
                        onPress={() => handlePickSwatch(item.slot!, opt.value, opt.name)}
                        accessibilityRole="button"
                        accessibilityLabel={`${item.name} ${opt.name} colorway`}
                        style={[
                          st.swatchDot,
                          { backgroundColor: opt.colors.primary },
                          isSelected && st.swatchDotActive,
                        ]}
                      />
                    );
                  })}
                </View>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  root: {
    alignSelf: 'stretch',
    gap: 10,
  },
  stageCard: {
    alignSelf: 'stretch',
    paddingHorizontal: 2,
    paddingVertical: 0,
    gap: 4,
    alignItems: 'center',
  },
  stageCardCompact: {
    gap: 3,
  },
  stageTopStack: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 5,
  },
  stageTopRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  equipAllRow: {
    alignSelf: 'stretch',
    maxWidth: 300,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingLeft: 8,
  },
  charBadge: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#293747',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(246, 202, 50, 0.45)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  charBadgeStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.34)',
  },
  charBadgeText: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    color: PAPER.cream,
    fontSize: 12,
    fontWeight: '800',
  },
  choiceBadge: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#C99A3B',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#F8DA78',
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  choiceBadgePicked: {
    backgroundColor: PAPER.teal,
    borderColor: '#5EEAD4',
  },
  choiceBadgeStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.45)',
  },
  choiceBadgeText: {
    fontFamily: BODY_FONT,
    color: '#FFFDF7',
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 0.25,
  },
  choiceBadgeTextPicked: {
    color: '#ECFDF5',
  },
  equipAllTouch: {
    alignSelf: 'flex-start',
  },
  equipAllInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  equipAllLabel: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.35,
  },
  equipAllLabelOn: {
    color: '#FFFFFF',
  },
  stageCenter: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: -8,
  },
  standeeWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  captionRibbon: {
    alignSelf: 'stretch',
    width: '100%',
    maxWidth: 430,
    marginTop: -12,
  },
  caption: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    color: PAPER.ink,
    fontSize: 10.8,
    fontWeight: '800',
    letterSpacing: -0.15,
    textAlign: 'center',
    lineHeight: 14,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  gridThreeCol: {
    flexWrap: 'nowrap',
    gap: 7,
    alignItems: 'stretch',
  },
  gridSingle: {
    justifyContent: 'center',
  },
  itemCard: {
    position: 'relative',
    width: '48%',
    backgroundColor: '#253445',
    borderRadius: 15,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: '#F0EAE0',
    borderBottomColor: '#C9BFA8',
    padding: 10,
    gap: 6,
    overflow: 'hidden',
  },
  itemCardThreeCol: {
    flex: 1,
    width: undefined,
    minHeight: 174,
    paddingHorizontal: 5.5,
    paddingTop: 7,
    paddingBottom: 9,
  },
  itemCardSingle: {
    width: '100%',
    maxWidth: 320,
  },
  itemCardWorn: {
    borderColor: '#5EEAD4',
    borderBottomColor: '#2B8E82',
    backgroundColor: '#1E4148',
  },
  itemCardBody: {
    position: 'relative',
    zIndex: 2,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  cardTopMeta: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
  },
  catTag: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    color: '#D8E2EC',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.45,
  },
  catTagThreeCol: {
    fontSize: 7.5,
    letterSpacing: 0.05,
  },
  statusPill: {
    flexShrink: 0,
    backgroundColor: PAPER.gold,
    borderRadius: 999,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 7.5,
    paddingVertical: 2,
  },
  statusPillThreeCol: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  statusPillWorn: {
    backgroundColor: PAPER.teal,
    borderColor: '#5EEAD4',
  },
  statusPillText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.35,
  },
  statusPillTextThreeCol: {
    fontSize: 7.5,
    letterSpacing: 0.15,
  },
  statusPillTextWorn: {
    color: COLORS.canvasWhite,
  },
  thumbWrap: {
    minHeight: 74,
    marginVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbWrapCompact: {
    minHeight: 50,
    marginVertical: 2,
  },
  eyeThumbCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: PAPER.cream,
    borderWidth: 2.5,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  emoteThumbBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: PAPER.gold,
    borderWidth: 2.5,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: {
    fontFamily: DISPLAY_FONT,
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  itemNameThreeCol: {
    fontSize: 12.2,
  },
  itemTagline: {
    fontFamily: BODY_FONT,
    color: '#C2CFDE',
    fontSize: 11,
    lineHeight: 14.5,
    textAlign: 'center',
  },
  itemTaglineThreeCol: {
    fontSize: 9.4,
    lineHeight: 12.2,
    letterSpacing: -0.15,
  },
  swatchRow: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 5,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 250, 238, 0.16)',
  },
  swatchDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: 'rgba(255, 250, 238, 0.55)',
  },
  swatchDotActive: {
    borderColor: GOLD,
    borderWidth: 2.5,
  },
});

export default WardrobeUnlockView;
