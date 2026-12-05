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
import { useWardrobe } from '@/context/WardrobeContext';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { triggerHaptic } from '@/utils/haptics';
import { COLORS } from '@/utils/colors';
import { EASE, MS, SPRING } from '@/utils/motion';
import type { CharacterName } from '@/types';
import {
  CHARACTERS,
  CHARACTERS_BY_ID,
  SkeletalRigRenderer,
  describeWardrobeAsset,
  resolveCosmeticColors,
  resolveRigCharacterId,
  type CosmeticSlot,
  type EmoteDef,
  type EyeStyleId,
  type RigCharacterId,
  type RigReactionEvent,
  type WardrobeAssetDisplay,
  type WardrobeAssetKey,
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

  const [activeEmote, setActiveEmote] = useState<EmoteDef | null>(null);
  const [emotePlayId, setEmotePlayId] = useState(0);
  const [reaction, setReaction] = useState<RigReactionEvent | null>(null);
  const [caption, setCaption] = useState<string>(
    items.length > 1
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

  // When two unlocked items share the same slot (rare), "All Equipped" counts unique slots/kinds
  const allEquipped = useMemo(() => {
    if (items.length === 0) return false;
    const bySlot = new Map<string, WardrobeAssetDisplay[]>();
    for (const item of items) {
      const bucket = item.kind === 'cosmetic' ? `slot:${item.slot}` : item.kind;
      const list = bySlot.get(bucket);
      if (list) list.push(item);
      else bySlot.set(bucket, [item]);
    }
    for (const group of bySlot.values()) {
      if (!group.some(isItemEquipped)) return false;
    }
    return true;
  }, [items, isItemEquipped]);

  const handleToggleItem = useCallback(
    (item: WardrobeAssetDisplay) => {
      triggerHaptic('light');
      const worn = isItemEquipped(item);

      if (item.kind === 'cosmetic' && item.slot) {
        if (worn) {
          sfx('deselect');
          equipCosmetic(rigId, item.slot, null);
          setCaption(`Took off ${item.name}`);
          return;
        }
        sfx('confirm');
        setActiveEmote(null);
        equipCosmetic(rigId, item.slot, item.id);
        pulseStage();
        triggerReaction(item.slot === 'eyewear' ? 'cool' : 'powerup');
        setCaption(`Wearing ${item.name} on ${charDef.name}!`);
        return;
      }

      if (item.kind === 'eye') {
        if (worn) {
          sfx('deselect');
          setEyeStyle(rigId, 'default');
          setCaption(`Restored ${charDef.name}'s default eyes`);
          return;
        }
        sfx('confirm');
        setActiveEmote(null);
        setEyeStyle(rigId, item.id as EyeStyleId);
        pulseStage();
        triggerReaction('joy');
        setCaption(`${item.name} eyes equipped on ${charDef.name}!`);
        return;
      }

      if (item.kind === 'emote' && item.emote) {
        sfx('confirm');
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
      equipCosmetic,
      setEyeStyle,
      setFavoriteEmote,
      pulseStage,
      triggerReaction,
      charDef.name,
    ]
  );

  const handleEquipAll = useCallback(() => {
    if (items.length === 0) return;
    triggerHaptic('medium');
    sfx('confirm');
    let latestEmote: EmoteDef | null = null;
    for (const item of items) {
      if (item.kind === 'cosmetic' && item.slot) {
        equipCosmetic(rigId, item.slot, item.id);
      } else if (item.kind === 'eye') {
        setEyeStyle(rigId, item.id as EyeStyleId);
      } else if (item.kind === 'emote' && item.emote) {
        setFavoriteEmote(rigId, item.emote.id);
        latestEmote = item.emote;
      }
    }
    if (latestEmote) {
      setActiveEmote(latestEmote);
      setEmotePlayId(n => n + 1);
    } else {
      triggerReaction('ecstatic');
    }
    pulseStage();
    setCaption(
      items.length > 1
        ? `Equipped all ${items.length} new looks on ${charDef.name}!`
        : `Equipped ${items[0].name} on ${charDef.name}!`
    );
  }, [
    items,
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

  const heroSize = compact ? 104 : 138;

  return (
    <View style={st.root} testID={testID}>
      {/* Live Interactive Character Showcase Stage */}
      <View style={[st.stageCard, compact && st.stageCardCompact]} testID="wardrobe-unlock-stage">
        <View style={st.stageTopRow}>
          <View style={st.charBadge}>
            <Icon name="delapouite/sparkles" size={12} color={GOLD} noShadow />
            <Text style={st.charBadgeText} numberOfLines={1}>
              {`Wearing on ${charDef.name}`}
            </Text>
          </View>
          {items.length > 1 && (
            <TouchableOpacity
              testID="wardrobe-unlock-equip-all"
              onPress={handleEquipAll}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Equip all ${items.length} new wardrobe items on ${charDef.name}`}
              style={[st.equipAllBtn, allEquipped && st.equipAllBtnDone]}
            >
              <Icon
                name={allEquipped ? 'lorc/checked-shield' : 'delapouite/jester-hat'}
                size={13}
                color={allEquipped ? '#ECFDF5' : INK}
                noShadow
              />
              <Text style={[st.equipAllText, allEquipped && st.equipAllTextDone]}>
                {allEquipped ? 'All Equipped ✓' : 'Equip All'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <Pressable
          testID="wardrobe-unlock-hero-tap"
          onPress={() => {
            sfx('click');
            pulseStage();
            triggerReaction('joy');
          }}
          accessibilityRole="button"
          accessibilityLabel={`Preview ${charDef.name} wearing unlocked items`}
          style={st.stageCenter}
        >
          <Animated.View style={[st.pedestal, compact && st.pedestalCompact, stagePopStyle]}>
            <SkeletalRigRenderer
              character={charDef}
              equipped={resolved.equipped}
              colorOverrides={resolved.colorOverrides}
              eyeStyle={resolved.eyeStyle}
              emote={activeEmote}
              emotePlayId={emotePlayId}
              reaction={reaction}
              mood="victory"
              size={heroSize}
              animate={!IS_TEST_ENV && appActive && !reduced}
            />
          </Animated.View>
        </Pressable>

        <Text style={st.caption} testID="wardrobe-unlock-caption" numberOfLines={2}>
          {caption}
        </Text>
      </View>

      {/* Batched Unlock Cards — tap any item to equip immediately & see live on stage */}
      <View
        style={[st.grid, items.length === 1 && st.gridSingle]}
        testID="wardrobe-unlock-grid"
      >
        {items.map((item) => {
          const worn = isItemEquipped(item);
          const activeSwatchId =
            item.kind === 'cosmetic' && item.slot ? loadout.swatches?.[item.slot] ?? null : null;
          const thumbColors =
            item.cosmetic && worn
              ? resolveCosmeticColors(item.cosmetic, activeSwatchId)
              : item.cosmetic?.defaultColors;
          const hasSwatches = Boolean(item.cosmetic?.swatches && item.cosmetic.swatches.length > 0);

          return (
            <View
              key={item.key}
              style={[
                st.itemCard,
                items.length === 1 && st.itemCardSingle,
                worn && st.itemCardWorn,
              ]}
            >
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
                  <Text style={st.catTag} numberOfLines={1}>
                    {item.categoryLabel.toUpperCase()}
                  </Text>
                  <View style={[st.statusPill, worn && st.statusPillWorn]}>
                    <Text style={[st.statusPillText, worn && st.statusPillTextWorn]}>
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

                <View style={st.thumbWrap}>
                  {item.cosmetic ? (
                    <CosmeticThumb
                      item={item.cosmetic}
                      colors={thumbColors}
                      characterId={rigId}
                      size={compact ? 44 : 54}
                    />
                  ) : item.eyeStyle ? (
                    <View style={st.eyeThumbCircle}>
                      <SkeletalRigRenderer
                        character={charDef}
                        eyeStyle={item.eyeStyle.id}
                        emotion="neutral"
                        size={compact ? 42 : 50}
                        animate={false}
                        lightweight
                        closeup="face"
                        blinkStageOverride={0}
                      />
                    </View>
                  ) : (
                    <View style={st.emoteThumbBadge}>
                      <Icon name={item.icon} size={26} color={INK} noShadow />
                    </View>
                  )}
                </View>

                <Text style={st.itemName} numberOfLines={2}>
                  {item.name}
                </Text>
                <Text style={st.itemTagline} numberOfLines={2}>
                  {item.tagline}
                </Text>
              </TouchableOpacity>

              {/* Inline colorway swatches when a multi-color wearable is equipped */}
              {worn && item.cosmetic && item.slot && hasSwatches && (
                <View style={st.swatchRow} testID={`wardrobe-unlock-swatches-${item.id}`}>
                  <TouchableOpacity
                    onPress={() => handlePickSwatch(item.slot!, null, 'Classic')}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name} Classic colorway`}
                    style={[
                      st.swatchDot,
                      { backgroundColor: item.cosmetic.defaultColors.primary },
                      !activeSwatchId && st.swatchDotActive,
                    ]}
                  />
                  {item.cosmetic.swatches!.map((sw) => (
                    <TouchableOpacity
                      key={sw.id}
                      onPress={() => handlePickSwatch(item.slot!, sw.id, sw.name)}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.name} ${sw.name} colorway`}
                      style={[
                        st.swatchDot,
                        { backgroundColor: sw.colors.primary },
                        activeSwatchId === sw.id && st.swatchDotActive,
                      ]}
                    />
                  ))}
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
    gap: 12,
  },
  stageCard: {
    alignSelf: 'stretch',
    backgroundColor: DARK.panel,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: DARK.goldEdge(0.5),
    padding: 12,
    gap: 8,
    alignItems: 'center',
  },
  stageCardCompact: {
    padding: 8,
    gap: 4,
  },
  stageTopRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  charBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  charBadgeText: {
    flexShrink: 1,
    color: COLORS.canvasWhite,
    fontSize: 12,
    fontWeight: '800',
  },
  equipAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: GOLD,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  equipAllBtnDone: {
    backgroundColor: '#0F766E',
    borderColor: '#5EEAD4',
  },
  equipAllText: {
    color: INK,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  equipAllTextDone: {
    color: '#ECFDF5',
  },
  stageCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pedestal: {
    width: 158,
    height: 150,
    borderRadius: 79,
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 3.5,
    borderColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pedestalCompact: {
    width: 118,
    height: 112,
    borderRadius: 59,
  },
  caption: {
    color: '#FDE68A',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
  },
  gridSingle: {
    justifyContent: 'center',
  },
  itemCard: {
    width: '48%',
    backgroundColor: DARK.panel,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.18)',
    padding: 10,
    gap: 6,
  },
  itemCardSingle: {
    width: '100%',
    maxWidth: 320,
  },
  itemCardWorn: {
    borderColor: '#5EEAD4',
    backgroundColor: 'rgba(15, 118, 110, 0.24)',
  },
  itemCardBody: {
    alignItems: 'center',
    gap: 5,
  },
  cardTopMeta: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  catTag: {
    flexShrink: 1,
    color: DARK.muted,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  statusPill: {
    backgroundColor: GOLD,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  statusPillWorn: {
    backgroundColor: '#10B981',
  },
  statusPillText: {
    color: INK,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  statusPillTextWorn: {
    color: COLORS.canvasWhite,
  },
  thumbWrap: {
    marginVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyeThumbCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  emoteThumbBadge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: {
    color: COLORS.canvasWhite,
    fontSize: 13.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  itemTagline: {
    color: DARK.muted,
    fontSize: 11.5,
    lineHeight: 15,
    textAlign: 'center',
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  swatchDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  swatchDotActive: {
    borderColor: GOLD,
    borderWidth: 2.5,
  },
});

export default WardrobeUnlockView;
