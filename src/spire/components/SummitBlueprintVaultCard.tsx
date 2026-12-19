/**
 * Starfall Summit — Victory Trophy Blueprint Vault Card.
 *
 * Shown on `SpireEndScreen` whenever `victory || (run.endless && run.stats.bossesWon >= 1)`.
 * Lets victorious climbers bring 1 forged Swapped weapon home to Adventure Armory as a
 * self-contained `SummitBlueprint` (via `snapshotBlueprintSwaps` + transactional
 * `syncSpireBlueprintToAdventure`), with gold seal animation (`SCALE.slam -> 1`)
 * and canonical audio (`band.cue('rankSeal')` + `band.cue('weaponGet')`).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import { band } from '@/audio';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useColorblind } from '@/utils/cardColors';
import { COLORS } from '@/utils/colors';
import { EASE, MS, SCALE, SPRING, STAGGER, reducedFadeMs, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AdventureSave, SummitBlueprint } from '@/adventure/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { loadAdventureSave } from '@/adventure/save';
import { describeWeaponSwapDiff } from '@/adventure/swaps';
import { WeaponSwapDiff } from '@/adventure/components/WeaponSwapDiff';
import { INK, TONE } from '@/adventure/components/ui';
import { buildSpireWeaponBuilds, spireEquippedEvolutions } from '../engine/bridge';
import { buildSummitBlueprintFromRun } from '../engine/swapForge';
import { syncSpireBlueprintToAdventure } from '../save';
import type { SpireRun } from '../types';
import { SPIRE_MOTION_INSTANT, SpireCrossfadeSwap, SpireStaggerItem, SpireTactilePressable } from './SpireMotion';

export interface SummitBlueprintVaultCardProps {
  run: SpireRun;
  victory: boolean;
  onBlueprintSaved?: (blueprint: SummitBlueprint) => void;
  testID?: string;
}

const safeLoadAdventureSave = (): AdventureSave | null => {
  try {
    return loadAdventureSave();
  } catch {
    return null;
  }
};

const SummitBlueprintVaultCard: React.FC<SummitBlueprintVaultCardProps> = ({
  run,
  victory,
  onBlueprintSaved,
  testID = 'spire-blueprint-vault',
}) => {
  const reduced = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const [savedLocally, setSavedLocally] = useState<SummitBlueprint | null>(null);
  const [saveTick, setSaveTick] = useState(0);

  const eligible = victory || (Boolean(run.endless) && run.stats.bossesWon >= 1);
  const builds = useMemo(() => buildSpireWeaponBuilds(run), [run]);
  const equippedEvos = useMemo(() => spireEquippedEvolutions(run), [run]);

  const advSave = useMemo(() => {
    void saveTick;
    void run.savedBlueprintId;
    return safeLoadAdventureSave();
  }, [saveTick, run.savedBlueprintId]);

  const swappedWeapons = useMemo(() => {
    if (!run.weaponSwaps) return [];
    return run.weapons
      .map(weaponId => {
        const swap = run.weaponSwaps?.[weaponId];
        if (!swap || swap.weaponId !== weaponId) return null;
        const weapon = getArmoryWeapon(weaponId, builds);
        if (!weapon) return null;
        const diff = describeWeaponSwapDiff(weaponId, swap, {
          evoId: swap.evoId ?? equippedEvos[weaponId],
          builds,
          colorblind,
        });
        if (!diff) return null;
        const existingBp =
          advSave?.summitBlueprints?.find(b => b.weaponId === weaponId) ?? null;
        const unlockedInAdventure = advSave ? advSave.armory.includes(weaponId) : true;
        return {
          weaponId,
          weapon,
          swap,
          diff,
          existingBp,
          unlockedInAdventure,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [run.weapons, run.weaponSwaps, builds, equippedEvos, colorblind, advSave]);

  const activeSavedId = savedLocally?.id ?? run.savedBlueprintId ?? null;
  const savedBlueprint = useMemo(() => {
    if (savedLocally) return savedLocally;
    if (!activeSavedId) return null;
    return advSave?.summitBlueprints?.find(b => b.id === activeSavedId) ?? null;
  }, [savedLocally, activeSavedId, advSave]);

  // Gold seal slam animation (`SCALE.slam -> 0.94 -> 1` via `EASE.impact` + `SPRING.playful` + `STAYS` fade)
  const sealScale = useSharedValue(SPIRE_MOTION_INSTANT || reduced ? 1 : SCALE.slam);
  const sealOp = useSharedValue(SPIRE_MOTION_INSTANT ? 1 : 0);

  useEffect(() => {
    if (!activeSavedId) return;
    if (SPIRE_MOTION_INSTANT) {
      sealScale.value = 1;
      sealOp.value = 1;
      return;
    }
    if (reduced) {
      sealScale.value = 1;
      sealOp.value = 0;
      sealOp.value = stayTiming(1, {
        duration: reducedFadeMs(MS.quick),
        easing: EASE.ui,
      });
      return () => cancelAnimation(sealOp);
    }
    sealScale.value = SCALE.slam;
    sealOp.value = 0;
    sealOp.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
    sealScale.value = withSequence(
      withTiming(0.94, { duration: MS.feedback, easing: EASE.impact }),
      withSpring(1, SPRING.playful),
    );
    return () => {
      cancelAnimation(sealScale);
      cancelAnimation(sealOp);
    };
  }, [activeSavedId, reduced, sealScale, sealOp]);

  const sealAnim = useAnimatedStyle(() => ({
    opacity: sealOp.value,
    transform: [{ scale: sealScale.value }],
  }));

  if (!eligible) return null;

  // Victory with 0 swapped weapons -> crisp 1-line discovery callout
  if (swappedWeapons.length === 0 && !activeSavedId) {
    return (
      <View style={st.tipCard} testID="spire-blueprint-tip">
        <Icon name="lorc/anvil-impact" size={16} color="#B45309" noShadow />
        <Text style={[st.tipText, { fontSize: scaleText(12, textScale) }]}>
          Tip: Complete Battle Challenges on your next climb to forge Swapped weapons and bring 1 home to Adventure Mode!
        </Text>
      </View>
    );
  }

  const handleSave = (weaponId: string) => {
    const bp = buildSummitBlueprintFromRun(run, weaponId);
    if (!bp) return;
    const updatedAdv = syncSpireBlueprintToAdventure(bp);
    if (!updatedAdv) return;
    band.cue('rankSeal');
    band.cue('weaponGet');
    setSavedLocally(bp);
    setSaveTick(t => t + 1);
    onBlueprintSaved?.(bp);
  };

  return (
    <View style={st.vaultCard} testID={testID}>
      <View style={st.headerRow}>
        <View style={st.trophyBadge}>
          <Icon name="lorc/trophy" size={16} color="#92400E" noShadow />
        </View>
        <View style={st.headerTextCol}>
          <Text
            style={[st.eyebrow, { fontSize: scaleText(11, textScale) }]}
            numberOfLines={1}
          >
            TROPHY BLUEPRINT VAULT
          </Text>
          <Text style={[st.sub, { fontSize: scaleText(12, textScale) }]}>
            Bring 1 forged Swapped weapon home to Adventure Armory.
          </Text>
        </View>
      </View>

      <SpireCrossfadeSwap swapKey={activeSavedId ? 'saved' : 'pick'} fast>
        {activeSavedId ? (
          <Animated.View
            style={[st.sealedBox, sealAnim]}
            testID="spire-blueprint-saved-seal"
          >
            <View style={st.sealedHead}>
              <View style={st.sealStamp}>
                <Icon name="delapouite/stamper" size={15} color="#92400E" noShadow />
              </View>
              <View style={st.sealedTitleCol}>
                <Text style={[st.sealedHeadline, { fontSize: scaleText(13.5, textScale) }]}>
                  Saved to Adventure Armory ✓
                </Text>
                {savedBlueprint && (
                  <Text
                    style={[st.sealedName, { fontSize: scaleText(11.5, textScale) }]}
                    numberOfLines={2}
                  >
                    {savedBlueprint.name}
                  </Text>
                )}
              </View>
            </View>

            {savedBlueprint && (() => {
              const swapEntry = savedBlueprint.swaps[0];
              const diff = swapEntry
                ? describeWeaponSwapDiff(savedBlueprint.weaponId, swapEntry, {
                    evoId: savedBlueprint.evoId,
                    builds,
                    colorblind,
                  })
                : null;
              const unlockedInAdventure = advSave
                ? advSave.armory.includes(savedBlueprint.weaponId)
                : true;
              const wName = getArmoryWeapon(savedBlueprint.weaponId)?.name ?? savedBlueprint.weaponId;
              return (
                <>
                  {diff && (
                    <WeaponSwapDiff
                      diff={diff}
                      variant="compact"
                      showEyebrow
                      showPowerBadge
                      testID="spire-blueprint-saved-diff"
                    />
                  )}
                  {!unlockedInAdventure && (
                    <Text
                      style={[st.unlockNote, { fontSize: scaleText(11, textScale) }]}
                      testID="spire-blueprint-saved-unlock-note"
                    >
                      {`Activates as soon as you unlock ${wName} in Adventure!`}
                    </Text>
                  )}
                </>
              );
            })()}
          </Animated.View>
        ) : (
          <View style={st.optionList}>
            {swappedWeapons.map(
              ({ weaponId, weapon, swap, diff, existingBp, unlockedInAdventure }, i) => (
                <SpireStaggerItem
                  key={weaponId}
                  index={i}
                  count={swappedWeapons.length}
                  gapMs={STAGGER.card}
                  distance={10}
                >
                  <View
                    style={st.optionCard}
                    testID={`spire-blueprint-option-${weaponId}`}
                  >
                    <View style={st.optionHead}>
                      <View style={st.optionLeft}>
                        <WeaponAvatar weapon={weapon} size={34} />
                        <View style={st.optionTextCol}>
                          <Text
                            style={[st.optionName, { fontSize: scaleText(13.5, textScale) }]}
                            numberOfLines={1}
                          >
                            {weapon.name}
                          </Text>
                          <Text
                            style={[st.optionSwapLabel, { fontSize: scaleText(11, textScale) }]}
                            numberOfLines={1}
                          >
                            {swap.label}
                          </Text>
                        </View>
                      </View>

                      <SpireTactilePressable
                        testID={`spire-blueprint-save-${weaponId}`}
                        small
                        onPress={() => handleSave(weaponId)}
                        accessibilityRole="button"
                        accessibilityLabel={`Save ${weapon.name} Blueprint to Adventure Armory`}
                        style={st.saveBtn}
                      >
                        <Icon name="lorc/scroll-unfurled" size={12} color={INK} noShadow />
                        <Text
                          style={[st.saveBtnText, { fontSize: scaleText(11.5, textScale) }]}
                          numberOfLines={1}
                        >
                          Save Blueprint
                        </Text>
                      </SpireTactilePressable>
                    </View>

                    <WeaponSwapDiff
                      diff={diff}
                      variant="compact"
                      showEyebrow
                      showPowerBadge
                      showSynergyChips
                      testID={`spire-blueprint-diff-${weaponId}`}
                    />

                    {existingBp && (
                      <View
                        style={st.replaceNote}
                        testID={`spire-blueprint-replace-note-${weaponId}`}
                      >
                        <Icon name="lorc/cycle" size={11} color="#92400E" noShadow />
                        <Text style={[st.replaceNoteText, { fontSize: scaleText(11, textScale) }]}>
                          {`Replaces previous ${weapon.name} Blueprint (${existingBp.name})`}
                        </Text>
                      </View>
                    )}

                    {!unlockedInAdventure && (
                      <Text
                        style={[st.unlockNote, { fontSize: scaleText(11, textScale) }]}
                        testID={`spire-blueprint-locked-note-${weaponId}`}
                      >
                        {`Activates as soon as you unlock ${weapon.name} in Adventure!`}
                      </Text>
                    )}
                  </View>
                </SpireStaggerItem>
              )
            )}
          </View>
        )}
      </SpireCrossfadeSwap>
    </View>
  );
};

const st = StyleSheet.create({
  tipCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D97706',
    paddingHorizontal: 11,
    paddingVertical: 9,
    minWidth: 0,
  },
  tipText: {
    flex: 1,
    minWidth: 0,
    fontWeight: '800',
    color: '#92400E',
    lineHeight: 17,
  },
  vaultCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: '#D97706',
    padding: 12,
    gap: 10,
    minWidth: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minWidth: 0,
  },
  trophyBadge: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  eyebrow: {
    fontWeight: '900',
    letterSpacing: 1,
    color: '#92400E',
  },
  sub: {
    fontWeight: '700',
    color: TONE.spent,
    lineHeight: 16,
  },
  optionList: {
    gap: 9,
    minWidth: 0,
  },
  optionCard: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#D6CFC4',
    padding: 9,
    gap: 7,
    minWidth: 0,
  },
  optionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    minWidth: 0,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 130,
  },
  optionTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  optionName: {
    fontWeight: '900',
    color: INK,
  },
  optionSwapLabel: {
    fontWeight: '700',
    color: '#0F766E',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.actionYellow,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexShrink: 0,
  },
  saveBtnText: {
    flexShrink: 1,
    fontWeight: '900',
    color: INK,
  },
  replaceNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF3C7',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  replaceNoteText: {
    flex: 1,
    minWidth: 0,
    fontWeight: '800',
    color: '#92400E',
  },
  unlockNote: {
    fontWeight: '700',
    color: '#0F766E',
    lineHeight: 15,
  },
  sealedBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#D97706',
    padding: 10,
    gap: 8,
    minWidth: 0,
  },
  sealedHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  sealStamp: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 1.5,
    borderColor: '#92400E',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  sealedTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  sealedHeadline: {
    fontWeight: '900',
    color: '#92400E',
  },
  sealedName: {
    fontWeight: '800',
    color: INK,
  },
});

export default SummitBlueprintVaultCard;
