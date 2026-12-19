/**
 * Tactile inline Adventure Swap Lens Tray shared between Camp Armory and
 * LevelPreview Weapon Belt.
 *
 * Shows Belt Lens Slots (`used/max`, e.g. `1/1` in World 3, `2/2` after 3-10),
 * every owned singleton Swap Lens chip (`testID="lens-card:<slug>"`), live
 * inline Before -> After diff previews against compatible belt weapons, and
 * 1-tap free socket / move / unequip actions.
 */
import React, { useMemo, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type ScrollView,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import { band, sfx } from '@/audio';
import { SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import { useColorblind } from '@/utils/cardColors';
import { COLORS } from '@/utils/colors';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AdventureSave, SwapLensDef } from '../types';
import { armoryBaseWeapon, getArmoryWeapon } from '../data/armory';
import { equippedEvolutionOf, swapLensSlotsOf } from '../progress';
import { weaponBuilds } from '../weaponLevels';
import {
  SWAP_LENSES,
  appliedSwapFromLens,
  buildWeaponSwapDiff,
  explainSwapIneligibility,
  getSwapLens,
  isSwapSpecEligibleForWeapon,
} from '../swaps';
import { WeaponSwapDiff } from './WeaponSwapDiff';
import { AnimatedDisclosure, INK, TactilePressable } from './ui';

/** Convert a canonical Lens ID (`lens:cadence-3rd`) into its clean test/spotlight slug (`cadence-3rd`). */
export const swapLensSlug = (lensId: string): string =>
  lensId.startsWith('lens:') ? lensId.slice('lens:'.length) : lensId;

/** Pure compatibility check for highlighting belt weapons when a Swap Lens is selected. */
export const isWeaponEligibleForLens = (
  save: AdventureSave,
  weaponId: string,
  lensId: string | null | undefined
): boolean => {
  if (!lensId) return false;
  const lens = getSwapLens(lensId);
  if (!lens) return false;
  const evoId = equippedEvolutionOf(save, weaponId) ?? undefined;
  return isSwapSpecEligibleForWeapon(weaponId, lens.payload, {
    evoId,
    builds: weaponBuilds(save),
  });
};

/** Count currently active owned Lens bindings on `save` (matches `equipSwapLens` slot accounting). */
export const countUsedSwapLensSlots = (save: AdventureSave): number => {
  const owned = new Set(save.unlockedSwapLenses ?? []);
  let count = 0;
  for (const [lensId, binding] of Object.entries(save.equippedSwapLenses ?? {})) {
    if (owned.has(lensId) && binding?.weaponId) count += 1;
  }
  return count;
};

/** Build a clean `lensId -> weaponId` map of currently socketed Swap Lenses. */
export const swapLensOwnersMap = (save: AdventureSave): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [lensId, binding] of Object.entries(save.equippedSwapLenses ?? {})) {
    if (binding?.weaponId) out[lensId] = binding.weaponId;
  }
  return out;
};

export interface SwapLensTrayProps {
  save: AdventureSave;
  /** Currently equipped belt weapon IDs */
  beltWeaponIds: readonly string[];
  /** Currently selected Lens ID (controlled by parent so belt slots highlight & tap-to-socket) */
  selectedLensId: string | null;
  onSelectLens: (lensId: string | null) => void;
  onEquipLens: (lensId: string, weaponId: string) => void;
  onUnequipLens: (lensId: string) => void;
  /** Focuses the weapon in WeaponExplainer right after socketing so its Before -> After diff appears */
  onFocusWeapon?: (weaponId: string) => void;
  /** Optional ineligible belt weapon ID tapped while a Lens is selected (renders inline 1-sentence reason) */
  ineligibleWeaponId?: string | null;
  onDismissIneligibleNote?: () => void;
  /** Determines spotlight target anchor (`armory:lens-tray` vs `preview:lens-tray`) */
  context: 'armory' | 'preview';
  scrollRef?: React.RefObject<ScrollView | null>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const SwapLensTray: React.FC<SwapLensTrayProps> = ({
  save,
  beltWeaponIds,
  selectedLensId,
  onSelectLens,
  onEquipLens,
  onUnequipLens,
  onFocusWeapon,
  ineligibleWeaponId,
  onDismissIneligibleNote,
  context,
  scrollRef,
  style,
  testID,
}) => {
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const spotlight = useSpotlightOptional();

  const builds = useMemo(() => weaponBuilds(save), [save]);
  const maxSlots = swapLensSlotsOf(save);
  const ownedSet = useMemo(() => new Set(save.unlockedSwapLenses ?? []), [save.unlockedSwapLenses]);
  const ownedLenses = useMemo<SwapLensDef[]>(
    () => SWAP_LENSES.filter(l => ownedSet.has(l.id)),
    [ownedSet]
  );
  const lensOwners = useMemo(() => swapLensOwnersMap(save), [save]);
  const usedSlots = useMemo(() => countUsedSwapLensSlots(save), [save]);

  const selectedLens = useMemo(
    () => (selectedLensId && ownedSet.has(selectedLensId) ? getSwapLens(selectedLensId) ?? null : null),
    [selectedLensId, ownedSet]
  );

  const compatibleBeltWeapons = useMemo(() => {
    if (!selectedLens) return [];
    return beltWeaponIds
      .map(id => {
        const w = getArmoryWeapon(id, builds);
        if (!w) return null;
        const evoId = equippedEvolutionOf(save, id) ?? undefined;
        if (!isSwapSpecEligibleForWeapon(id, selectedLens.payload, { evoId, builds })) return null;
        const previewSwap = appliedSwapFromLens(selectedLens, id, evoId);
        const previewDiff = buildWeaponSwapDiff(id, previewSwap, {
          evoId,
          builds,
          colorblind,
        });
        return { weapon: w, evoId, previewDiff };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [selectedLens, beltWeaponIds, builds, save, colorblind]);

  const equippedBeltCount = useMemo(
    () => beltWeaponIds.filter(Boolean).length,
    [beltWeaponIds]
  );

  const ineligibleReason = useMemo(() => {
    if (!selectedLens || !ineligibleWeaponId) return null;
    const evoId = equippedEvolutionOf(save, ineligibleWeaponId) ?? undefined;
    if (isSwapSpecEligibleForWeapon(ineligibleWeaponId, selectedLens.payload, { evoId, builds })) {
      return null;
    }
    return explainSwapIneligibility(ineligibleWeaponId, selectedLens.payload, {
      evoId,
      builds,
      colorblind,
    });
  }, [selectedLens, ineligibleWeaponId, save, builds, colorblind]);

  const lastPreviewRef = useRef<{
    lens: SwapLensDef;
    slug: string;
    ownerWeaponId?: string;
    ownerName: string | null;
    fitSummary: string;
    compatible: typeof compatibleBeltWeapons;
  } | null>(null);
  const lastIneligibleRef = useRef<string | null>(ineligibleReason);

  if (!save.swapsUnlocked && ownedLenses.length === 0) return null;

  const traySpotlightId = context === 'armory' ? 'armory:lens-tray' : 'preview:lens-tray';
  const selectedSlug = selectedLens ? swapLensSlug(selectedLens.id) : null;
  const selectedOwnerWeaponId = selectedLens ? lensOwners[selectedLens.id] : undefined;
  const selectedOwnerName = selectedOwnerWeaponId
    ? (armoryBaseWeapon(selectedOwnerWeaponId)?.name ?? selectedOwnerWeaponId)
    : null;
  const selectedSummaryClean = selectedLens ? selectedLens.summary.replace(/\.$/, '') : '';
  const selectedFitSummary = selectedLens
    ? equippedBeltCount > 0
      ? `${selectedSummaryClean} · Fits ${compatibleBeltWeapons.length} of ${equippedBeltCount} belt weapon${equippedBeltCount === 1 ? '' : 's'}`
      : selectedSummaryClean
    : '';

  if (selectedLens && selectedSlug) {
    lastPreviewRef.current = {
      lens: selectedLens,
      slug: selectedSlug,
      ownerWeaponId: selectedOwnerWeaponId,
      ownerName: selectedOwnerName,
      fitSummary: selectedFitSummary,
      compatible: compatibleBeltWeapons,
    };
  }
  const activePreview = selectedLens && selectedSlug
    ? {
        lens: selectedLens,
        slug: selectedSlug,
        ownerWeaponId: selectedOwnerWeaponId,
        ownerName: selectedOwnerName,
        fitSummary: selectedFitSummary,
        compatible: compatibleBeltWeapons,
      }
    : lastPreviewRef.current;

  if (ineligibleReason) lastIneligibleRef.current = ineligibleReason;
  const shownIneligible = ineligibleReason ?? lastIneligibleRef.current;

  return (
    <SpotlightTarget id={traySpotlightId} scrollRef={scrollRef}>
      <View style={[st.tray, style]} testID={testID ?? `${context}-swap-lens-tray`}>
        <View style={st.headerRow}>
          <View style={st.headerLeft}>
            <Icon name="lorc/spectacle-lenses" size={14} color="#0F766E" noShadow />
            <Text style={[st.title, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
              SWAP LENSES
            </Text>
            <View style={st.slotPill} testID={`${context}-lens-slot-counter`}>
              <Text style={[st.slotPillText, { fontSize: scaleText(11, textScale) }]}>
                {`${usedSlots}/${maxSlots}`}
              </Text>
            </View>
          </View>
          <Text style={[st.freeHint, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
            {maxSlots === 1 ? 'Free to move · 2nd slot at 3-10' : '100% free to move'}
          </Text>
        </View>

        {ownedLenses.length === 0 ? (
          <Text style={[st.emptyHint, { fontSize: scaleText(12, textScale) }]}>
            Win World 3–5 bosses and ★★★ challenges to collect Swap Lenses.
          </Text>
        ) : (
          <View style={st.chipGrid}>
            {ownedLenses.map(lens => {
              const slug = swapLensSlug(lens.id);
              const isSelected = selectedLens?.id === lens.id;
              const ownerId = lensOwners[lens.id];
              const ownerName = ownerId ? (armoryBaseWeapon(ownerId)?.name ?? ownerId) : null;
              return (
                <SpotlightTarget
                  key={lens.id}
                  id={`lens-card:${slug}`}
                  scrollRef={scrollRef}
                >
                  <TactilePressable
                    testID={`lens-card:${slug}`}
                    pressScale={0.96}
                    translateY={1}
                    hitSlop={0}
                    onPress={() => {
                      sfx('click');
                      spotlight?.notifyTargetActivated(`lens-card:${slug}`);
                      onSelectLens(isSelected ? null : lens.id);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${lens.name}${ownerName ? `, socketed on ${ownerName}` : ', ready to socket'}. ${lens.summary}`}
                    style={[
                      st.lensChip,
                      Boolean(ownerName) && st.lensChipEquipped,
                      isSelected && st.lensChipSelected,
                    ]}
                  >
                    <Icon name={lens.icon} size={13} color={lens.accent} noShadow />
                    <View style={st.lensChipTextCol}>
                      <Text
                        style={[
                          st.lensChipName,
                          isSelected && st.lensChipNameSelected,
                          { fontSize: scaleText(12, textScale) },
                        ]}
                        numberOfLines={1}
                      >
                        {lens.name}
                      </Text>
                      {ownerName ? (
                        <View style={st.ownerRow}>
                          <Icon name="delapouite/card-exchange" size={9} color="#0F766E" noShadow />
                          <Text
                            style={[st.lensChipOwner, { fontSize: scaleText(11, textScale) }]}
                            numberOfLines={1}
                          >
                            {ownerName}
                          </Text>
                        </View>
                      ) : (
                        <Text
                          style={[st.lensChipReady, { fontSize: scaleText(11, textScale) }]}
                          numberOfLines={1}
                        >
                          Tap to socket
                        </Text>
                      )}
                    </View>
                  </TactilePressable>
                </SpotlightTarget>
              );
            })}
          </View>
        )}

        <AnimatedDisclosure
          visible={Boolean(selectedLens && selectedSlug)}
          travelY={6}
          testID={activePreview ? `lens-preview:${activePreview.slug}` : undefined}
        >
          {activePreview && (
            <View style={st.previewPanel}>
              <View style={st.previewTop}>
                <View style={st.previewTitleCol}>
                  <Text
                    style={[st.previewTitle, { fontSize: scaleText(12.5, textScale) }]}
                    numberOfLines={1}
                  >
                    {activePreview.lens.name}
                  </Text>
                  <Text
                    testID="lens-fit-summary"
                    style={[st.previewScopeHint, { fontSize: scaleText(11.5, textScale) }]}
                  >
                    {activePreview.fitSummary}
                  </Text>
                  <Text
                    style={[st.previewSummary, { fontSize: scaleText(11, textScale) }]}
                  >
                    {activePreview.ownerName
                      ? `Currently on ${activePreview.ownerName} — tap a highlighted weapon to move, or remove anytime.`
                      : activePreview.compatible.length > 0
                        ? 'Tap a glowing belt weapon or choose below:'
                        : activePreview.lens.compatibleHint}
                  </Text>
                </View>
                {activePreview.ownerWeaponId && (
                  <TactilePressable
                    testID={`lens-tray-unequip-${activePreview.slug}`}
                    pressScale={0.95}
                    translateY={1}
                    hitSlop={0}
                    onPress={() => {
                      sfx('back');
                      onUnequipLens(activePreview.lens.id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${activePreview.lens.name}`}
                    style={st.removeBtn}
                  >
                    <Text style={st.removeBtnText}>Remove</Text>
                  </TactilePressable>
                )}
              </View>

              <AnimatedDisclosure visible={Boolean(ineligibleReason)} travelY={4}>
                {shownIneligible ? (
                  <View
                    style={st.ineligibleCallout}
                    testID="lens-ineligible-note"
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                  >
                    <Icon name="lorc/light-bulb" size={14} color="#B45309" noShadow />
                    <Text style={[st.ineligibleText, { fontSize: scaleText(11.5, textScale) }]}>
                      {shownIneligible}
                    </Text>
                    {onDismissIneligibleNote && (
                      <TactilePressable
                        testID="lens-ineligible-dismiss"
                        pressScale={0.92}
                        translateY={0}
                        onPress={() => {
                          sfx('click');
                          onDismissIneligibleNote();
                        }}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        accessibilityRole="button"
                        accessibilityLabel="Dismiss compatibility note"
                        style={st.ineligibleDismiss}
                      >
                        <Text style={st.ineligibleDismissText}>✕</Text>
                      </TactilePressable>
                    )}
                  </View>
                ) : null}
              </AnimatedDisclosure>

              {activePreview.compatible.length === 0 ? (
                <Text style={[st.noFitNote, { fontSize: scaleText(11.5, textScale) }]}>
                  No equipped belt weapon fits {activePreview.lens.name} right now ({activePreview.lens.compatibleHint.replace(/\.$/, '')}).
                </Text>
              ) : (
                <View style={st.targetList}>
                  {activePreview.compatible.map(({ weapon: w, previewDiff }) => {
                    const isSocketedHere = activePreview.ownerWeaponId === w.id;
                    const isMovingFromOther = Boolean(activePreview.ownerWeaponId && activePreview.ownerWeaponId !== w.id);
                    const existingLensOnWeapon = Object.entries(lensOwners).find(
                      ([lId, wId]) => lId !== activePreview.lens.id && wId === w.id
                    )?.[0];
                    const isReplacingOnWeapon = Boolean(existingLensOnWeapon);
                    const slotsFull =
                      !isSocketedHere &&
                      !isMovingFromOther &&
                      !isReplacingOnWeapon &&
                      (maxSlots <= 0 || usedSlots >= maxSlots);

                    const ctaLabel = isSocketedHere
                      ? 'Remove'
                      : isMovingFromOther
                        ? 'Move Here'
                        : isReplacingOnWeapon
                          ? 'Replace'
                          : slotsFull
                            ? 'Slots Full'
                            : 'Socket';

                    return (
                      <View
                        key={w.id}
                        style={[st.targetCard, isSocketedHere && st.targetCardActive]}
                        testID={`lens-target-${activePreview.slug}-${w.id}`}
                      >
                        <View style={st.targetHead}>
                          <WeaponAvatar weapon={w} size={24} />
                          <Text
                            style={[st.targetName, { fontSize: scaleText(12.5, textScale) }]}
                            numberOfLines={1}
                          >
                            {w.name}
                          </Text>
                          <TactilePressable
                            testID={`lens-tray-apply-${activePreview.slug}-${w.id}`}
                            pressScale={0.95}
                            translateY={1}
                            hitSlop={0}
                            disabled={slotsFull}
                            onPress={() => {
                              if (isSocketedHere) {
                                sfx('back');
                                onUnequipLens(activePreview.lens.id);
                              } else {
                                sfx('confirm');
                                if (typeof band?.cue === 'function') band.cue('charged');
                                onEquipLens(activePreview.lens.id, w.id);
                                onFocusWeapon?.(w.id);
                                onSelectLens(null);
                              }
                            }}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: slotsFull }}
                            accessibilityLabel={`${ctaLabel} ${activePreview.lens.name} on ${w.name}`}
                            style={[
                              st.socketBtn,
                              isSocketedHere && st.socketBtnRemove,
                              slotsFull && st.socketBtnDisabled,
                            ]}
                          >
                            <Text
                              style={[
                                st.socketBtnText,
                                isSocketedHere && st.socketBtnTextRemove,
                                slotsFull && st.socketBtnTextDisabled,
                              ]}
                            >
                              {ctaLabel}
                            </Text>
                          </TactilePressable>
                        </View>
                        <WeaponSwapDiff
                          diff={previewDiff}
                          variant="compact"
                          showEyebrow={false}
                          showPowerBadge
                        />
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}
        </AnimatedDisclosure>
      </View>
    </SpotlightTarget>
  );
};

const st = StyleSheet.create({
  tray: {
    backgroundColor: '#F0FDFA',
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 7,
    minWidth: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    minWidth: 0,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: '#0F766E',
    flexShrink: 1,
  },
  slotPill: {
    backgroundColor: '#CCFBF1',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#0F766E',
    paddingHorizontal: 6,
    paddingVertical: 1,
    flexShrink: 0,
  },
  slotPillText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#065F46',
    fontVariant: ['tabular-nums'],
  },
  freeHint: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
    flexShrink: 1,
  },
  emptyHint: {
    fontSize: 12,
    fontWeight: '600',
    color: '#57534E',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    minWidth: 0,
  },
  lensChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#99F6E4',
    paddingHorizontal: 8,
    paddingVertical: 5,
    minHeight: 38,
    maxWidth: '100%',
    flexShrink: 1,
  },
  lensChipEquipped: {
    borderColor: '#0F766E',
    backgroundColor: '#ECFDF5',
  },
  lensChipSelected: {
    borderColor: INK,
    borderWidth: 2,
    borderBottomWidth: 3,
    backgroundColor: '#CCFBF1',
  },
  lensChipTextCol: {
    minWidth: 0,
    flexShrink: 1,
    gap: 1,
  },
  lensChipName: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  lensChipNameSelected: {
    color: '#065F46',
  },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minWidth: 0,
  },
  lensChipOwner: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0F766E',
    flexShrink: 1,
  },
  lensChipReady: {
    fontSize: 11,
    fontWeight: '700',
    color: '#57534E',
  },

  // Live preview drawer inside the tray
  previewPanel: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#5EEAD4',
    padding: 8,
    gap: 7,
    minWidth: 0,
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    minWidth: 0,
  },
  previewTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  previewTitle: {
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  previewScopeHint: {
    fontSize: 11.5,
    lineHeight: 15.5,
    fontWeight: '800',
    color: '#0F766E',
    flexShrink: 1,
    minWidth: 0,
  },
  previewSummary: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
    color: '#57534E',
    flexShrink: 1,
    minWidth: 0,
  },
  ineligibleCallout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 6,
    minWidth: 0,
  },
  ineligibleText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '700',
    color: '#92400E',
  },
  ineligibleDismiss: {
    paddingHorizontal: 3,
    paddingVertical: 1,
    flexShrink: 0,
  },
  ineligibleDismissText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#92400E',
  },
  removeBtn: {
    backgroundColor: '#FEE2E2',
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#DC2626',
    paddingHorizontal: 8,
    paddingVertical: 5,
    minHeight: 30,
    justifyContent: 'center',
    flexShrink: 0,
  },
  removeBtnText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#991B1B',
  },
  noFitNote: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#78716C',
  },
  targetList: {
    gap: 6,
    minWidth: 0,
  },
  targetCard: {
    backgroundColor: '#FAF7F2',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6CFC4',
    padding: 7,
    gap: 5,
    minWidth: 0,
  },
  targetCardActive: {
    borderColor: '#0F766E',
    backgroundColor: '#F0FDFA',
  },
  targetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  targetName: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  socketBtn: {
    backgroundColor: '#0F766E',
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 4,
    minHeight: 28,
    justifyContent: 'center',
    flexShrink: 0,
  },
  socketBtnRemove: {
    backgroundColor: '#FEE2E2',
    borderColor: '#DC2626',
  },
  socketBtnDisabled: {
    backgroundColor: '#E7E5E4',
    borderColor: '#A8A29E',
  },
  socketBtnText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.canvasWhite,
  },
  socketBtnTextRemove: {
    color: '#991B1B',
  },
  socketBtnTextDisabled: {
    color: '#78716C',
  },
});

export default SwapLensTray;
