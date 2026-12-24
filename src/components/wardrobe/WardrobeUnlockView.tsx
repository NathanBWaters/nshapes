/**
 * Live-Equip Batched Wardrobe Unlock View — shared between Adventure Mode's
 * `UnlockReveal.tsx` and standalone `WardrobeUnlockModal.tsx` (Starfall Summit & Free Play).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { CraftIcon, PaperRibbon, PaperSticker, PaperTextureLayer, TheaterPedestal } from '@/components/papercraft';
import { useWardrobe } from '@/context/WardrobeContext';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { triggerHaptic } from '@/utils/haptics';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import {
  BTN_PRESS, EASE, MODAL_MOTION, MS, OVERLAP, PHASE, SCALE, SPRING, SQUASH_TIER,
  reducedFadeMs, reducedStaggerDelay, stayDelay, stayTiming, volumeScale,
} from '@/utils/motion';
import type { CharacterName } from '@/types';
import {
  CHARACTERS, CHARACTERS_BY_ID, SkeletalRigRenderer, describeWardrobeAsset,
  getCosmeticById, getCosmeticSwatchOptions, resolveCosmeticColors, resolveRigCharacterId,
  type CosmeticSlot, type EmoteDef, type EyeStyleId, type RigCharacterId,
  type WardrobeAssetDisplay, type WardrobeAssetKey, type WardrobeLoadout,
} from '@/rig';
import { resolveLoadoutForRenderer } from '@/rig/wardrobeStore';
import { DARK, INK, TactilePressable } from '@/adventure/components/ui';
import { CosmeticThumb } from './CosmeticThumb';
import { EyeFaceThumb, isSwatchSelected, useRigStageFeedback } from './wardrobeShared';

const GOLD = DARK.gold;
const IS_TEST_ENV = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const cloneLoadout = (lo: WardrobeLoadout): WardrobeLoadout => ({ ...lo, swatches: { ...(lo.swatches ?? {}) } });
const itemBucketKey = (item: WardrobeAssetDisplay): string => (item.kind === 'cosmetic' ? `slot:${item.slot}` : item.kind);

/** Staggered GPU card reveal for unlocked wardrobe drops (follows hero pedestal & unlock chime). */
const UnlockCardReveal: React.FC<{
  index: number;
  count: number;
  reduced: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = React.memo(function UnlockCardReveal({ index, count, reduced, style, children }) {
  const startFinal = IS_TEST_ENV;
  const opacity = useSharedValue(startFinal ? 1 : 0);
  const translateY = useSharedValue(startFinal || reduced ? 0 : 14);
  const scaleY = useSharedValue(startFinal || reduced ? 1 : 0.94);

  useEffect(() => {
    if (IS_TEST_ENV) {
      opacity.value = 1;
      translateY.value = 0;
      scaleY.value = 1;
      return;
    }
    cancelAnimation(opacity);
    cancelAnimation(translateY);
    cancelAnimation(scaleY);
    const delay = (reduced ? 0 : MODAL_MOTION.contentLagMs) + reducedStaggerDelay(index, count, OVERLAP.primaryMs, reduced);
    if (reduced) {
      opacity.value = 0;
      translateY.value = 0;
      scaleY.value = 1;
      opacity.value = stayDelay(delay, stayTiming(1, { duration: reducedFadeMs(MS.move), easing: EASE.ui }));
    } else {
      opacity.value = 0;
      translateY.value = 14;
      scaleY.value = 0.94;
      opacity.value = stayDelay(delay, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
      translateY.value = withDelay(delay, withSpring(0, SPRING.settle));
      scaleY.value = withDelay(delay, withSpring(1, SPRING.playful));
    }
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(translateY);
      cancelAnimation(scaleY);
    };
  }, [index, count, reduced, opacity, translateY, scaleY]);

  const animStyle = useAnimatedStyle(() => {
    if (reduced) return { opacity: opacity.value };
    const vol = volumeScale(scaleY.value, SQUASH_TIER.ui.conserve);
    return {
      opacity: opacity.value,
      transform: [{ translateY: translateY.value }, { scaleX: vol.scaleX }, { scaleY: vol.scaleY }],
    };
  });

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
});

export interface WardrobeUnlockViewProps {
  assetKeys: readonly WardrobeAssetKey[];
  character: CharacterName | RigCharacterId | string;
  compact?: boolean;
  reduced?: boolean;
  showFirstCosmeticGuide?: boolean;
  testID?: string;
}

export const WardrobeUnlockView: React.FC<WardrobeUnlockViewProps> = ({
  assetKeys, character, compact = false, reduced: reducedProp, showFirstCosmeticGuide = false, testID = 'wardrobe-unlock-view',
}) => {
  const systemReduced = useReducedMotion();
  const reduced = reducedProp ?? systemReduced;
  const appActive = useAppActive();
  const { getLoadout, equipCosmetic, setSwatch, setEyeStyle, setFavoriteEmote } = useWardrobe();

  const rigId: RigCharacterId = useMemo(() => resolveRigCharacterId(character) ?? 'orange_tabby', [character]);
  const charDef = CHARACTERS_BY_ID[rigId] ?? CHARACTERS[0];
  const loadout = getLoadout(rigId);
  const resolved = useMemo(() => resolveLoadoutForRenderer(loadout), [loadout]);

  const {
    items, bucketMap, duplicateBuckets, hasSameSlotPair, isPureSameSlotChoice,
    pairCategoryLabel, hasEyeUnlock, revealedIdsBySlot, revealedEyeIds,
  } = useMemo(() => {
    const seen = new Set<string>();
    const list: WardrobeAssetDisplay[] = [];
    const map = new Map<string, WardrobeAssetDisplay[]>();
    const bySlot = new Map<CosmeticSlot, Set<string>>();
    const eyes = new Set<string>();
    for (const k of assetKeys) {
      if (seen.has(k)) continue;
      seen.add(k);
      const item = describeWardrobeAsset(k);
      if (!item) continue;
      list.push(item);
      const bucket = itemBucketKey(item);
      const group = map.get(bucket);
      if (group) group.push(item);
      else map.set(bucket, [item]);
      if (item.kind === 'cosmetic' && item.slot) {
        const s = bySlot.get(item.slot) ?? new Set<string>();
        s.add(item.id);
        bySlot.set(item.slot, s);
      } else if (item.kind === 'eye') eyes.add(item.id);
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
      items: list, bucketMap: map, duplicateBuckets: dups, hasSameSlotPair: dups.size > 0,
      isPureSameSlotChoice: list.length >= 2 && map.size === 1, pairCategoryLabel: pairLabel,
      hasEyeUnlock: eyes.size > 0, revealedIdsBySlot: bySlot, revealedEyeIds: eyes,
    };
  }, [assetKeys]);

  const [initialSnapshot, setInitialSnapshot] = useState(() => ({ rigId, loadout: cloneLoadout(loadout) }));
  useEffect(() => {
    if (initialSnapshot.rigId !== rigId) setInitialSnapshot({ rigId, loadout: cloneLoadout(loadout) });
  }, [initialSnapshot.rigId, rigId, loadout]);

  const { activeEmote, setActiveEmote, emotePlayId, playEmoteOnStage, reaction, setReaction, triggerReaction } = useRigStageFeedback();
  const [inspectingEyes, setInspectingEyes] = useState<boolean>(() => hasEyeUnlock);
  useEffect(() => { if (hasEyeUnlock) setInspectingEyes(true); }, [hasEyeUnlock]);

  const [caption, setCaption] = useState<string>(
    isPureSameSlotChoice ? `Tap a ${pairCategoryLabel.toLowerCase()} to try on ${charDef.name}!`
      : hasSameSlotPair ? `Pick a ${pairCategoryLabel.toLowerCase()} to try on ${charDef.name}!`
        : items.length > 1 ? `Tap any item to try it on ${charDef.name}!`
          : `Tap below to equip on ${charDef.name}!`
  );
  const stagePopScaleY = useSharedValue(1);
  useEffect(() => () => cancelAnimation(stagePopScaleY), [stagePopScaleY]);

  const pulseStage = useCallback(() => {
    if (reduced) return;
    cancelAnimation(stagePopScaleY);
    stagePopScaleY.value = withSequence(
      withTiming(SCALE.pop, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }),
      withTiming(SQUASH_TIER.ui.squashY, { duration: PHASE.uiGatherMs, easing: EASE.ui }),
      withSpring(1, SPRING.playful)
    );
  }, [reduced, stagePopScaleY]);
  const stagePopStyle = useAnimatedStyle(() => {
    if (reduced) return { transform: [{ scaleX: 1 }, { scaleY: 1 }] };
    const vol = volumeScale(stagePopScaleY.value, SQUASH_TIER.ui.conserve);
    return { transform: [{ scaleX: vol.scaleX }, { scaleY: vol.scaleY }] };
  });

  const isItemEquipped = useCallback((item: WardrobeAssetDisplay): boolean => {
    if (item.kind === 'cosmetic' && item.slot) return loadout[item.slot] === item.id;
    if (item.kind === 'eye') return loadout.eyeStyle === item.id;
    return item.kind === 'emote' && loadout.favoriteEmoteId === item.id;
  }, [loadout]);

  const allEquipped = useMemo(
    () => items.length > 0 && Array.from(bucketMap.values()).every((g) => g.some(isItemEquipped)),
    [items.length, bucketMap, isItemEquipped]
  );
  const pairPicked = useMemo(
    () => hasSameSlotPair && Array.from(duplicateBuckets).every((b) => Boolean(bucketMap.get(b)?.some(isItemEquipped))),
    [hasSameSlotPair, duplicateBuckets, bucketMap, isItemEquipped]
  );

  const handleToggleItem = useCallback((item: WardrobeAssetDisplay) => {
    triggerHaptic('light');
    const worn = isItemEquipped(item);
    const pre = initialSnapshot.rigId === rigId ? initialSnapshot.loadout : null;

    if (item.kind === 'cosmetic' && item.slot) {
      if (worn) {
        sfx('deselect');
        const prevId = pre?.[item.slot] ?? null;
        if (prevId && prevId !== item.id && !revealedIdsBySlot.get(item.slot)?.has(prevId)) {
          equipCosmetic(rigId, item.slot, prevId, pre?.swatches?.[item.slot] ?? null);
          setCaption(`Restored ${getCosmeticById(prevId)?.name ?? 'previous look'} on ${charDef.name}`);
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
      if (!inspectingEyes) triggerReaction(item.slot === 'eyewear' ? 'cool' : 'powerup');
      setCaption(`Wearing ${item.name} on ${charDef.name}!`);
      return;
    }

    if (item.kind === 'eye') {
      setInspectingEyes(true);
      setActiveEmote(null);
      setReaction(null);
      if (worn) {
        sfx('deselect');
        const prevEye = pre?.eyeStyle ?? 'default';
        const restore = prevEye && prevEye !== item.id && !revealedEyeIds.has(prevEye);
        setEyeStyle(rigId, restore ? prevEye : 'default');
        setCaption(`Restored ${charDef.name}'s ${restore ? 'previous' : 'default'} eyes`);
        return;
      }
      sfx('confirm');
      setEyeStyle(rigId, item.id as EyeStyleId);
      pulseStage();
      setCaption(`${item.name} eyes equipped on ${charDef.name}!`);
      return;
    }

    if (item.kind === 'emote' && item.emote) {
      sfx('confirm');
      setInspectingEyes(false);
      playEmoteOnStage(item.emote);
      setFavoriteEmote(rigId, item.emote.id);
      pulseStage();
      setCaption(`Performing ${item.name} & pinned as favorite!`);
    }
  }, [
    isItemEquipped, rigId, initialSnapshot, revealedIdsBySlot, revealedEyeIds, equipCosmetic,
    setEyeStyle, setFavoriteEmote, setActiveEmote, setReaction, playEmoteOnStage, pulseStage,
    inspectingEyes, triggerReaction, charDef.name,
  ]);

  const handleEquipAll = useCallback(() => {
    if (items.length === 0) return;
    triggerHaptic('medium');
    sfx('confirm');
    let latestEmote: EmoteDef | null = null;
    let equippedEye = false;
    for (const group of bucketMap.values()) {
      const picked = group.length > 1 ? group.find(isItemEquipped) : undefined;
      if (picked) {
        if (picked.kind === 'eye') equippedEye = true;
        else if (picked.kind === 'emote' && picked.emote) latestEmote = picked.emote;
        continue;
      }
      const item = group[0];
      if (!item) continue;
      if (item.kind === 'cosmetic' && item.slot) equipCosmetic(rigId, item.slot, item.id);
      else if (item.kind === 'eye') { setEyeStyle(rigId, item.id as EyeStyleId); equippedEye = true; }
      else if (item.kind === 'emote' && item.emote) { setFavoriteEmote(rigId, item.emote.id); latestEmote = item.emote; }
    }
    if (latestEmote) { setInspectingEyes(false); playEmoteOnStage(latestEmote); }
    else if (equippedEye) { setInspectingEyes(true); setReaction(null); }
    else triggerReaction('ecstatic');
    pulseStage();
    setCaption(
      hasSameSlotPair ? `Equipped ${bucketMap.size} new looks on ${charDef.name} — tap the other ${pairCategoryLabel.toLowerCase()} to swap!`
        : items.length > 1 ? `Equipped all ${items.length} new looks on ${charDef.name}!`
          : `Equipped ${items[0].name} on ${charDef.name}!`
    );
  }, [
    items, bucketMap, hasSameSlotPair, pairCategoryLabel, isItemEquipped, rigId, equipCosmetic,
    setEyeStyle, setFavoriteEmote, playEmoteOnStage, setReaction, triggerReaction, pulseStage, charDef.name,
  ]);

  const handlePickSwatch = useCallback((slot: CosmeticSlot, swatchId: string | null, label: string) => {
    sfx('click');
    triggerHaptic('light');
    setSwatch(rigId, slot, swatchId);
    pulseStage();
    setCaption(`Colorway: ${label}`);
  }, [rigId, setSwatch, pulseStage]);

  const { width: winW } = useWindowDimensions();
  const useThreeCol = items.length === 3 && winW >= 360;
  const heroSize = compact ? 104 : 174;
  const pedestalW = compact ? 176 : 244;
  const heroHeadroom = Math.max(16, heroSize - Math.round(pedestalW * 0.44 * 0.52) + 2);
  const cosmeticSize = compact ? 58 : useThreeCol ? 84 : 86;
  const captionSingleLine = caption.length <= 58;

  return (
    <View style={st.root} testID={testID}>
      <View style={[st.stageCard, compact && { gap: 3 }]} testID="wardrobe-unlock-stage">
        <View style={st.stageTopStack}>
          <View style={st.stageTopRow}>
            <View style={[st.pillBadge, st.charBadge, PAPER_SHADOW.sm]}>
              <View pointerEvents="none" style={[st.badgeStitch, { borderColor: 'rgba(255, 250, 238, 0.34)' }]} />
              <CraftIcon name="sparkles" size={14} />
              <Text style={st.charBadgeText} numberOfLines={1}>{`Wearing on ${charDef.name}`}</Text>
            </View>
            {hasSameSlotPair && (
              <View style={[st.pillBadge, st.choiceBadge, PAPER_SHADOW.sm, pairPicked && st.choiceBadgePicked]} testID="wardrobe-unlock-same-slot-badge">
                <View pointerEvents="none" style={[st.badgeStitch, { borderColor: 'rgba(255, 250, 238, 0.45)' }]} />
                <Text style={[st.choiceBadgeText, pairPicked && { color: '#ECFDF5' }]}>
                  {pairPicked ? 'Picked ✓' : `Pick 1 ${pairCategoryLabel}`}
                </Text>
              </View>
            )}
          </View>
          <View style={st.cosmeticFunBadge} testID="wardrobe-cosmetic-only-badge" accessibilityLabel="Cosmetic only, just for fun">
            <Text style={st.cosmeticFunBadgeText}>Cosmetic only · Just for fun</Text>
          </View>
          {items.length > 1 && !isPureSameSlotChoice && (
            <View style={st.equipAllRow}>
              <TactilePressable testID="wardrobe-unlock-equip-all" onPress={handleEquipAll} accessibilityRole="button" accessibilityLabel={`Equip ${hasSameSlotPair ? bucketMap.size : items.length} new wardrobe items on ${charDef.name}`} style={{ alignSelf: 'flex-start' }}>
                <PaperRibbon tone={allEquipped ? 'teal' : 'gold'} notches="right" size="sm">
                  <View style={st.equipAllInner}>
                    <CraftIcon name={allEquipped ? 'check-badge' : 'jester'} size={15} />
                    <Text style={[st.equipAllLabel, allEquipped && { color: '#FFFFFF' }]}>{allEquipped ? 'All Equipped ✓' : 'Equip All'}</Text>
                  </View>
                </PaperRibbon>
              </TactilePressable>
            </View>
          )}
        </View>

        <Pressable testID="wardrobe-unlock-hero-tap" onPress={() => { sfx('click'); pulseStage(); triggerReaction(inspectingEyes ? 'confident' : 'joy'); }} accessibilityRole="button" accessibilityLabel={`Preview ${charDef.name} wearing unlocked items`} style={[st.stageCenter, { paddingTop: heroHeadroom }]}>
          <TheaterPedestal width={pedestalW}>
            <Animated.View style={[st.center, stagePopStyle]}>
              <PaperSticker borderPx={3.4} showShadow animated={!IS_TEST_ENV && appActive && !reduced}>
                <SkeletalRigRenderer
                  character={charDef} equipped={resolved.equipped} colorOverrides={resolved.colorOverrides}
                  eyeStyle={resolved.eyeStyle} coat={resolved.coat} iris={resolved.iris} emote={activeEmote} emotePlayId={emotePlayId} reaction={reaction}
                  emotion={inspectingEyes ? 'neutral' : undefined} blinkStageOverride={inspectingEyes ? 0 : undefined}
                  mood="idle" size={heroSize} animate={!IS_TEST_ENV && appActive && !reduced}
                />
              </PaperSticker>
            </Animated.View>
          </TheaterPedestal>
        </Pressable>

        <PaperRibbon tone="cream" curved="down" size="sm" style={st.captionRibbon}>
          <Text style={st.caption} testID="wardrobe-unlock-caption" numberOfLines={captionSingleLine ? 1 : 2} adjustsFontSizeToFit={captionSingleLine} minimumFontScale={0.82}>
            {caption}
          </Text>
        </PaperRibbon>
      </View>

      {showFirstCosmeticGuide && (
        <View style={st.firstCosmeticCard} testID="wardrobe-first-cosmetic-callout" accessibilityRole="text">
          <View style={st.firstCosmeticHeader}>
            <CraftIcon name="sparkles" size={15} />
            <Text style={st.firstCosmeticTitle} testID="wardrobe-first-cosmetic-title">Just for fun!</Text>
          </View>
          <Text style={st.firstCosmeticBody}>
            Outfits &amp; hats are purely cosmetic (no combat stats) — dress up your fighter however you like!
          </Text>
        </View>
      )}

      <View style={[st.grid, useThreeCol && st.gridThreeCol]} testID="wardrobe-unlock-grid">
        {items.map((item, idx) => {
          const worn = isItemEquipped(item);
          const isPairItem = duplicateBuckets.has(itemBucketKey(item));
          const activeSwatchId = item.kind === 'cosmetic' && item.slot ? loadout.swatches?.[item.slot] ?? null : null;
          const thumbColors = item.cosmetic && worn ? resolveCosmeticColors(item.cosmetic, activeSwatchId) : item.cosmetic?.defaultColors;
          const swatchOptions = item.cosmetic ? getCosmeticSwatchOptions(item.cosmetic) : [];
          const rawCat = item.categoryLabel.toUpperCase();
          const compactCat = useThreeCol && rawCat.length > 7 ? rawCat.slice(0, 4) : rawCat;
          const cardCatLabel = isPairItem && !isPureSameSlotChoice ? `${compactCat} · PICK 1` : rawCat;

          return (
            <UnlockCardReveal key={item.key} index={idx} count={items.length} reduced={reduced} style={[st.itemCard, PAPER_SHADOW.lg, useThreeCol && st.itemCardThreeCol, items.length === 1 && st.itemCardSingle, worn && st.itemCardWorn]}>
              <PaperTextureLayer tone="navy" opacity={0.46} borderRadius={13} />
              <TactilePressable
                testID={`wardrobe-unlock-card-${item.id}`} onPress={() => handleToggleItem(item)}
                translateY={BTN_PRESS.smallTranslateY}
                accessibilityRole="button" accessibilityState={{ selected: worn }}
                accessibilityLabel={`${item.name}, ${item.categoryLabel}${worn ? ', equipped' : ', tap to equip'}`} style={st.itemCardBody}
              >
                <View style={st.cardTopMeta}>
                  <Text style={[st.catTag, useThreeCol && st.catTagThreeCol]} numberOfLines={1} adjustsFontSizeToFit={useThreeCol} minimumFontScale={0.8}>{cardCatLabel}</Text>
                  <View style={[st.statusPill, useThreeCol && st.statusPillThreeCol, worn && st.statusPillWorn]}>
                    <Text style={[st.statusPillText, useThreeCol && st.statusPillTextThreeCol, worn && { color: COLORS.canvasWhite }]}>
                      {item.kind === 'emote' ? (worn ? '★ PINNED' : 'PLAY') : worn ? '✓ WORN' : 'EQUIP'}
                    </Text>
                  </View>
                </View>

                <View style={[st.thumbWrap, compact && { minHeight: 50 }]}>
                  {item.cosmetic ? (
                    <CosmeticThumb item={item.cosmetic} colors={thumbColors} characterId={rigId} size={cosmeticSize} />
                  ) : item.eyeStyle ? (
                    <View style={[st.circleThumb, { backgroundColor: PAPER.cream, overflow: 'hidden' }]}>
                      <EyeFaceThumb character={charDef} eyeStyle={item.eyeStyle.id} size={compact ? 46 : 56} />
                    </View>
                  ) : (
                    <View style={[st.circleThumb, { backgroundColor: PAPER.gold }]}>
                      <Icon name={item.icon} size={28} color={INK} noShadow />
                    </View>
                  )}
                </View>

                <Text style={[st.itemName, useThreeCol && { fontSize: 12.2 }]} numberOfLines={2}>{item.name}</Text>
                <Text style={[st.itemTagline, useThreeCol && st.itemTaglineThreeCol]} numberOfLines={useThreeCol ? 3 : 2}>{item.tagline}</Text>
              </TactilePressable>

              {worn && item.cosmetic && item.slot && swatchOptions.length > 1 && (
                <View style={st.swatchRow} testID={`wardrobe-unlock-swatches-${item.id}`}>
                  {swatchOptions.map((opt) => (
                    <TactilePressable
                      key={opt.key} testID={`wardrobe-unlock-swatch-${item.id}-${opt.key}`}
                      translateY={BTN_PRESS.smallTranslateY}
                      onPress={() => handlePickSwatch(item.slot!, opt.value, opt.name)} accessibilityRole="button"
                      accessibilityLabel={`${item.name} ${opt.name} colorway`}
                      style={[st.swatchDot, { backgroundColor: opt.colors.primary }, isSwatchSelected(opt, activeSwatchId) && st.swatchDotActive]}
                    >
                      <View />
                    </TactilePressable>
                  ))}
                </View>
              )}
            </UnlockCardReveal>
          );
        })}
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  root: { alignSelf: 'stretch', gap: 10 },
  center: { alignItems: 'center', justifyContent: 'center' },
  stageCard: { alignSelf: 'stretch', paddingHorizontal: 2, gap: 4, alignItems: 'center' },
  stageTopStack: { alignSelf: 'stretch', alignItems: 'center', gap: 5 },
  stageTopRow: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' },
  equipAllRow: { alignSelf: 'stretch', maxWidth: 300, flexDirection: 'row', alignItems: 'center', paddingLeft: 8 },
  pillBadge: { position: 'relative', flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: 5 },
  charBadge: { gap: 6, backgroundColor: '#293747', borderColor: 'rgba(246, 202, 50, 0.45)', maxWidth: '100%' },
  choiceBadge: { backgroundColor: '#C99A3B', borderColor: '#F8DA78' },
  choiceBadgePicked: { backgroundColor: PAPER.teal, borderColor: '#5EEAD4' },
  badgeStitch: { position: 'absolute', top: 2, right: 2, bottom: 2, left: 2, borderRadius: 999, borderWidth: 1, borderStyle: 'dashed' },
  charBadgeText: { flexShrink: 1, fontFamily: BODY_FONT, color: PAPER.cream, fontSize: 12, fontWeight: '800' },
  cosmeticFunBadge: {
    alignSelf: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 244, 214, 0.28)',
    backgroundColor: 'rgba(25, 38, 54, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 2.5,
  },
  cosmeticFunBadgeText: { fontFamily: BODY_FONT, color: '#FDEFC2', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.2 },
  firstCosmeticCard: {
    alignSelf: 'stretch',
    backgroundColor: '#FFFDF7',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D6C3A0',
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  firstCosmeticHeader: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  firstCosmeticTitle: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: INK },
  firstCosmeticBody: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: '#4A3A28', lineHeight: 17 },
  choiceBadgeText: { fontFamily: BODY_FONT, color: '#FFFDF7', fontSize: 11.5, fontWeight: '900', letterSpacing: 0.25 },
  equipAllInner: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  equipAllLabel: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontSize: 12, fontWeight: '900', letterSpacing: 0.35 },
  stageCenter: { alignItems: 'center', justifyContent: 'flex-end', marginTop: -8 },
  captionRibbon: { alignSelf: 'stretch', width: '100%', maxWidth: 430, marginTop: -12 },
  caption: { flexShrink: 1, fontFamily: BODY_FONT, color: PAPER.ink, fontSize: 10.8, fontWeight: '800', letterSpacing: -0.15, textAlign: 'center', lineHeight: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  gridThreeCol: { flexWrap: 'nowrap', gap: 7, alignItems: 'stretch' },
  itemCard: { position: 'relative', width: '48%', backgroundColor: '#253445', borderRadius: 15, borderWidth: 2, borderBottomWidth: 3.5, borderColor: '#F0EAE0', borderBottomColor: '#C9BFA8', padding: 10, gap: 6, overflow: 'hidden' },
  itemCardThreeCol: { flex: 1, width: undefined, minHeight: 174, paddingHorizontal: 5.5, paddingTop: 7, paddingBottom: 9 },
  itemCardSingle: { width: '100%', maxWidth: 320 },
  itemCardWorn: { borderColor: '#5EEAD4', borderBottomColor: '#2B8E82', backgroundColor: '#1E4148' },
  itemCardBody: { position: 'relative', zIndex: 2, flex: 1, alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  cardTopMeta: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 2 },
  catTag: { flexShrink: 1, fontFamily: BODY_FONT, color: '#D8E2EC', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.45 },
  catTagThreeCol: { fontSize: 7.5, letterSpacing: 0.05 },
  statusPill: { flexShrink: 0, backgroundColor: PAPER.gold, borderRadius: 999, borderWidth: 1, borderBottomWidth: 2, borderColor: PAPER.goldEdge, paddingHorizontal: 7.5, paddingVertical: 2 },
  statusPillThreeCol: { paddingHorizontal: 5, paddingVertical: 1.5 },
  statusPillWorn: { backgroundColor: PAPER.teal, borderColor: '#5EEAD4' },
  statusPillText: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.35 },
  statusPillTextThreeCol: { fontSize: 7.5, letterSpacing: 0.15 },
  thumbWrap: { minHeight: 74, marginVertical: 2, alignItems: 'center', justifyContent: 'center' },
  circleThumb: { width: 60, height: 60, borderRadius: 30, borderWidth: 2.5, borderColor: PAPER.stickerWhite, alignItems: 'center', justifyContent: 'center' },
  itemName: { fontFamily: DISPLAY_FONT, color: '#FFFFFF', fontSize: 13.5, fontWeight: '900', textAlign: 'center' },
  itemTagline: { fontFamily: BODY_FONT, color: '#C2CFDE', fontSize: 11, lineHeight: 14.5, textAlign: 'center' },
  itemTaglineThreeCol: { fontSize: 9.4, lineHeight: 12.2, letterSpacing: -0.15 },
  swatchRow: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 6, paddingTop: 5, borderTopWidth: 1, borderTopColor: 'rgba(255, 250, 238, 0.16)' },
  swatchDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: 'rgba(255, 250, 238, 0.55)' },
  swatchDotActive: { borderColor: GOLD, borderWidth: 2.5 },
});

export default WardrobeUnlockView;
