/**
 * Starfall Summit — Challenge-Unlocked Swap Forge (Pick 1 of 3 + Coin/Free Reroll + Skip).
 *
 * Strictly reuses `WeaponSwapDiff` and `WeaponSwapCelebration` (never builds a
 * second WeaponExplainer card). Follows NShapes motion & audio guardrails:
 * `SpireCrossfadeSwap`, `SpireStaggerItem`, `band.cue('reelSpin')`,
 * `band.cue('levelUp')` + `band.fire(weaponId, 4)`.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import { band, sfx } from '@/audio';
import { COLORS } from '@/utils/colors';
import { useColorblind } from '@/utils/cardColors';
import { STAGGER } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { describeWeaponSwapDiff, type WeaponSwapDiffVM } from '@/adventure/swaps';
import { getSynergyAttrMeta } from '@/adventure/ui/synergyMeta';
import {
  WeaponSwapCelebration,
  WeaponSwapDiff,
} from '@/adventure/components/WeaponSwapDiff';
import { Btn, INK, TONE } from '@/adventure/components/ui';
import type { Weapon } from '@/types';
import {
  buildSpireWeaponBuilds,
  spireEquippedEvolutions,
} from '../engine/bridge';
import { SKIP_SWAP_COINS, swapRerollCost } from '../engine/runState';
import { SWAP_OFFER_BUCKET_META } from '../engine/swapForge';
import type { SpireRewardBundle, SpireRun, SpireSwapOffer } from '../types';
import {
  SpireCrossfadeSwap,
  SpireStaggerItem,
  SpireTactilePressable,
} from './SpireMotion';

export interface SpireSwapForgePanelProps {
  run: SpireRun;
  reward: SpireRewardBundle;
  onClaimSwap?: (index: number) => void;
  onRerollSwaps?: () => void;
  onSkipSwap?: () => void;
  testID?: string;
}

interface ForgedSwapSnapshot {
  offer: SpireSwapOffer;
  weaponA: Weapon;
  diffA: WeaponSwapDiffVM;
  weaponB?: Weapon | null;
  diffB?: WeaponSwapDiffVM | null;
}

const SpireSwapForgePanel: React.FC<SpireSwapForgePanelProps> = ({
  run,
  reward,
  onClaimSwap,
  onRerollSwaps,
  onSkipSwap,
  testID = 'spire-swap-forge',
}) => {
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const [forgedSnapshot, setForgedSnapshot] = useState<ForgedSwapSnapshot | null>(null);
  const [skippedLocally, setSkippedLocally] = useState(false);

  const builds = useMemo(() => buildSpireWeaponBuilds(run), [run]);
  const equippedEvos = useMemo(() => spireEquippedEvolutions(run), [run]);
  const offers = useMemo(() => reward.swapOffers ?? [], [reward.swapOffers]);

  const rerollCost = swapRerollCost(reward);
  const isFreeReroll = rerollCost === 0;
  const canReroll = Boolean(
    onRerollSwaps && !reward.swapClaimed && offers.length > 0 && run.coins >= rerollCost
  );

  const offerViews = useMemo(() => {
    return offers
      .map((offer, index) => {
        const weaponA = getArmoryWeapon(offer.weaponId, builds);
        if (!weaponA) return null;
        const diffA = describeWeaponSwapDiff(offer.weaponId, offer.swap, {
          evoId: offer.swap.evoId ?? equippedEvos[offer.weaponId],
          builds,
          colorblind,
        });
        if (!diffA) return null;

        let weaponB: Weapon | null = null;
        let diffB: WeaponSwapDiffVM | null = null;
        if (offer.partnerWeaponId && offer.partnerSwap) {
          weaponB = getArmoryWeapon(offer.partnerWeaponId, builds) ?? null;
          if (weaponB) {
            diffB = describeWeaponSwapDiff(offer.partnerWeaponId, offer.partnerSwap, {
              evoId: offer.partnerSwap.evoId ?? equippedEvos[offer.partnerWeaponId],
              builds,
              colorblind,
            });
          }
        }
        return {
          index,
          offer,
          weaponA,
          diffA,
          weaponB,
          diffB,
          isCross: Boolean(offer.bucket === 'cross_weapon' && weaponB && diffB),
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [offers, builds, equippedEvos, colorblind]);

  const rerollKey = `swap-${reward.swapRerolls ?? 0}`;

  return (
    <View style={st.card} testID={testID}>
      <View style={st.headerRow}>
        <View style={st.titleGroup}>
          <View style={st.anvilBadge}>
            <Icon name="lorc/anvil-impact" size={14} color="#92400E" noShadow />
          </View>
          <Text
            style={[st.title, { fontSize: scaleText(11, textScale) }]}
            numberOfLines={1}
          >
            {`SWAP FORGE (PICK 1 OF ${Math.max(1, offerViews.length)})`}
          </Text>
        </View>

        {!reward.swapClaimed && onRerollSwaps && offers.length > 0 && (
          <SpireTactilePressable
            testID="spire-swap-reroll"
            small
            disabled={!canReroll}
            onPress={() => {
              band.cue('reelSpin');
              onRerollSwaps();
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isFreeReroll
                ? 'Reroll Swap Forge offers for free'
                : `Reroll Swap Forge offers for ${rerollCost} coins`
            }
            style={[
              st.rerollBtn,
              isFreeReroll && st.rerollBtnFree,
              !canReroll && st.disabledBtn,
            ]}
          >
            <Icon
              name="lorc/cycle"
              size={13}
              color={isFreeReroll ? '#065F46' : INK}
              noShadow
            />
            <Text
              style={[
                st.rerollText,
                isFreeReroll && st.rerollTextFree,
                { fontSize: scaleText(11, textScale) },
              ]}
              numberOfLines={1}
            >
              {isFreeReroll ? 'Free Reroll!' : `Reroll (${rerollCost}¢)`}
            </Text>
          </SpireTactilePressable>
        )}
      </View>

      <Text style={[st.subtitle, { fontSize: scaleText(12, textScale) }]}>
        Rewire 1 weapon&apos;s trigger, trait, or evolution goal for the rest of this climb.
      </Text>

      {!reward.swapClaimed && isFreeReroll && (
        <View style={st.freeBonusBanner} testID="spire-swap-free-reroll-banner">
          <Icon name="delapouite/sparkles" size={13} color="#065F46" noShadow />
          <Text style={[st.freeBonusText, { fontSize: scaleText(11, textScale) }]}>
            2/2 Challenge Mastery: your first Swap Forge reroll is FREE!
          </Text>
        </View>
      )}

      <SpireCrossfadeSwap swapKey={reward.swapClaimed ? 'claimed' : rerollKey} fast>
        {reward.swapClaimed ? (
          forgedSnapshot ? (
            <WeaponSwapCelebration
              weapon={forgedSnapshot.weaponA}
              diff={forgedSnapshot.diffA}
              partnerWeapon={forgedSnapshot.weaponB}
              partnerDiff={forgedSnapshot.diffB}
              testID="spire-swap-celebration"
            />
          ) : (
            <View style={st.claimedBanner} testID="spire-swap-claimed-banner">
              <Icon name="lorc/anvil-impact" size={16} color="#0F766E" noShadow />
              <Text style={[st.claimedText, { fontSize: scaleText(12.5, textScale) }]}>
                {skippedLocally
                  ? `Swap Forge skipped (+${SKIP_SWAP_COINS}¢).`
                  : 'Weapon Swap forged onto your belt!'}
              </Text>
            </View>
          )
        ) : (
          <View style={st.offerList}>
            {offerViews.map(
              ({ index, offer, weaponA, diffA, weaponB, diffB, isCross }, renderIdx) => {
                const bucketMeta = SWAP_OFFER_BUCKET_META[offer.bucket];
                const lvA = run.weaponLevels[weaponA.id] ?? 1;
                const lvB = weaponB ? (run.weaponLevels[weaponB.id] ?? 1) : 1;
                const overlapLabels = (offer.synergyOverlap ?? [])
                  .slice(0, 2)
                  .map(attr => getSynergyAttrMeta(attr).label)
                  .join(' · ');

                return (
                  <SpireStaggerItem
                    key={`${rerollKey}-${offer.id}`}
                    index={renderIdx}
                    count={offerViews.length}
                    gapMs={STAGGER.item}
                    distance={10}
                  >
                    <View
                      style={[
                        st.offerCard,
                        { borderColor: bucketMeta.accent },
                      ]}
                      testID={`spire-swap-offer-${index}`}
                    >
                      {/* Bucket badge + belt synergy overlap */}
                      <View style={st.bucketRow}>
                        <View
                          style={[
                            st.bucketPill,
                            {
                              backgroundColor: bucketMeta.paleBg,
                              borderColor: bucketMeta.accent,
                            },
                          ]}
                          testID={`spire-swap-bucket-${index}`}
                        >
                          <Icon
                            name={bucketMeta.icon}
                            size={11}
                            color={bucketMeta.accent}
                            noShadow
                          />
                          <Text
                            style={[
                              st.bucketText,
                              {
                                color: bucketMeta.accent,
                                fontSize: scaleText(11, textScale),
                              },
                            ]}
                          >
                            {bucketMeta.label}
                          </Text>
                        </View>

                        {overlapLabels.length > 0 && (
                          <View style={st.overlapPill}>
                            <Icon name="lorc/linked-rings" size={10} color="#065F46" noShadow />
                            <Text
                              style={[st.overlapText, { fontSize: scaleText(11, textScale) }]}
                            >
                              {`Links: ${overlapLabels}`}
                            </Text>
                          </View>
                        )}
                      </View>

                      {/* Target weapon(s) + Forge CTA */}
                      <View style={st.targetRow}>
                        <View style={st.targetLeft}>
                          <View style={st.avatarGroup}>
                            <WeaponAvatar weapon={weaponA} size={isCross ? 28 : 34} />
                            {isCross && weaponB && (
                              <>
                                <View style={st.crossArrowBadge}>
                                  <Icon
                                    name="lorc/body-swapping"
                                    size={12}
                                    color="#B45309"
                                    noShadow
                                  />
                                </View>
                                <WeaponAvatar weapon={weaponB} size={28} />
                              </>
                            )}
                          </View>

                          <View style={st.targetTextCol}>
                            <Text
                              style={[st.weaponName, { fontSize: scaleText(13.5, textScale) }]}
                              numberOfLines={2}
                            >
                              {isCross && weaponB
                                ? `${weaponA.name} ⇄ ${weaponB.name}`
                                : weaponA.name}
                            </Text>
                            <Text
                              style={[st.weaponMeta, { fontSize: scaleText(11, textScale) }]}
                            >
                              {isCross && weaponB
                                ? `Lv ${lvA} & Lv ${lvB} · Both weapons rewired`
                                : `Lv ${lvA} · ${offer.swap.label}`}
                            </Text>
                          </View>
                        </View>

                        <SpireTactilePressable
                          testID={`spire-swap-pick-${index}`}
                          small
                          onPress={() => {
                            band.cue('levelUp');
                            band.fire(offer.weaponId, 4);
                            setSkippedLocally(false);
                            setForgedSnapshot({
                              offer,
                              weaponA,
                              diffA,
                              weaponB,
                              diffB,
                            });
                            onClaimSwap?.(index);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={
                            isCross && weaponB
                              ? `Forge Cross-Weapon Swap between ${weaponA.name} and ${weaponB.name}`
                              : `Forge ${offer.swap.label} onto ${weaponA.name}`
                          }
                          style={[st.forgeBtn, { backgroundColor: bucketMeta.accent }]}
                        >
                          <Icon
                            name="lorc/anvil-impact"
                            size={12}
                            color={COLORS.canvasWhite}
                            noShadow
                          />
                          <Text
                            style={[st.forgeBtnText, { fontSize: scaleText(11.5, textScale) }]}
                            numberOfLines={1}
                          >
                            {isCross ? 'Forge Pair' : 'Forge'}
                          </Text>
                        </SpireTactilePressable>
                      </View>

                      {/* Live Before -> After diff (paired rows for Cross-Weapon Swaps) */}
                      {isCross && weaponB && diffB ? (
                        <View style={st.crossDiffStack}>
                          <View style={st.crossDiffItem}>
                            <Text
                              style={[st.crossDiffLabel, { fontSize: scaleText(11.5, textScale) }]}
                              numberOfLines={1}
                            >
                              {weaponA.name}
                            </Text>
                            <WeaponSwapDiff
                              diff={diffA}
                              variant="compact"
                              showEyebrow
                              showPowerBadge
                              showSynergyChips
                              testID={`spire-swap-diff-${index}-a`}
                            />
                          </View>
                          <View style={st.crossDiffItem}>
                            <Text
                              style={[st.crossDiffLabel, { fontSize: scaleText(11.5, textScale) }]}
                              numberOfLines={1}
                            >
                              {weaponB.name}
                            </Text>
                            <WeaponSwapDiff
                              diff={diffB}
                              variant="compact"
                              showEyebrow={false}
                              showPowerBadge
                              showSynergyChips
                              testID={`spire-swap-diff-${index}-b`}
                            />
                          </View>
                        </View>
                      ) : (
                        <WeaponSwapDiff
                          diff={diffA}
                          variant="sentence"
                          showEyebrow
                          showPowerBadge
                          showSynergyChips
                          testID={`spire-swap-diff-${index}`}
                        />
                      )}
                    </View>
                  </SpireStaggerItem>
                );
              }
            )}

            {onSkipSwap && (
              <Btn
                testID="spire-swap-skip"
                small
                variant="ghost"
                label={`Skip Swap (+${SKIP_SWAP_COINS}¢)`}
                onPress={() => {
                  sfx('click');
                  setForgedSnapshot(null);
                  setSkippedLocally(true);
                  onSkipSwap();
                }}
              />
            )}
          </View>
        )}
      </SpireCrossfadeSwap>
    </View>
  );
};

const st = StyleSheet.create({
  card: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 14,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    padding: 12,
    gap: 8,
    minWidth: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    minWidth: 0,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  anvilBadge: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  title: {
    fontWeight: '900',
    letterSpacing: 1,
    color: '#92400E',
    flexShrink: 1,
    minWidth: 0,
  },
  subtitle: {
    color: TONE.spent,
    fontWeight: '700',
    lineHeight: 17,
  },
  rerollBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
    flexShrink: 0,
  },
  rerollBtnFree: {
    backgroundColor: '#CCFBF1',
    borderColor: '#0F766E',
  },
  rerollText: {
    flexShrink: 1,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  rerollTextFree: {
    color: '#065F46',
  },
  disabledBtn: {
    opacity: 0.4,
  },
  freeBonusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#CCFBF1',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#0F766E',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  freeBonusText: {
    flex: 1,
    minWidth: 0,
    fontWeight: '800',
    color: '#065F46',
  },
  claimedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDFA',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  claimedText: {
    flex: 1,
    minWidth: 0,
    fontWeight: '800',
    color: '#065F46',
  },
  offerList: {
    gap: 10,
    minWidth: 0,
  },
  offerCard: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    padding: 10,
    gap: 8,
    minWidth: 0,
  },
  bucketRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    minWidth: 0,
  },
  bucketPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexShrink: 1,
    maxWidth: '100%',
  },
  bucketText: {
    fontWeight: '900',
    letterSpacing: 0.6,
    flexShrink: 1,
  },
  overlapPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    backgroundColor: '#CCFBF1',
    borderWidth: 1,
    borderColor: '#0F766E',
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexShrink: 1,
    maxWidth: '100%',
  },
  overlapText: {
    fontWeight: '800',
    color: '#065F46',
    flexShrink: 1,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    minWidth: 0,
  },
  targetLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 140,
  },
  avatarGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  crossArrowBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  weaponName: {
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  weaponMeta: {
    fontWeight: '700',
    color: TONE.spent,
    flexShrink: 1,
  },
  forgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: INK,
    paddingHorizontal: 11,
    paddingVertical: 6,
    flexShrink: 0,
  },
  forgeBtnText: {
    flexShrink: 1,
    fontWeight: '900',
    color: COLORS.canvasWhite,
  },
  crossDiffStack: {
    gap: 6,
    minWidth: 0,
  },
  crossDiffItem: {
    gap: 3,
    minWidth: 0,
  },
  crossDiffLabel: {
    fontWeight: '900',
    color: INK,
  },
});

export default SpireSwapForgePanel;
