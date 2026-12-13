/**
 * Starfall Summit — Golden Treasure Vault Node.
 * Reuses `WeaponExplainer.tsx`, `WeaponOfferRow`, and shared `spireUi` helpers.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Svg, Circle } from 'react-native-svg';
import Icon from '@/components/Icon';
import { CorrugatedFrame, PaperRibbon, PaperTitle, StitchedButton, TheaterCurtain, TheaterPedestal } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, OVERLAP, PHASE, SPRING, SQUASH_TIER, STAGGER, STAYS, reducedMs } from '@/utils/motion';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { beltSynergyAttrSet } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { WeaponOfferRow } from '@/adventure/components/SharedCards';
import { INK, TONE } from '@/adventure/components/ui';
import { band, sfx } from '@/audio';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { vaultBonusCoins } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireRun, SpireTreasureState } from '../types';
import SpireSwapPicker from './SpireSwapPicker';
import { SPIRE_MOTION_INSTANT, SpireCountUp, SpireCrossfadeSwap, SpireStaggerItem, SpireTactilePressable } from './SpireMotion';
import { SpireCoopReadyBanner, computeWeaponOfferMeta, getCoopReadyCta, spireUiStyles } from './spireUi';

interface Props {
  run: SpireRun;
  treasure: SpireTreasureState;
  coopReady?: SpireCoopReadyBarrier;
  onClaim: (choice: 'weapon' | 'coins', replaceWeaponId?: string) => void;
  onLeave: () => void;
}

const SpireTreasure: React.FC<Props> = ({ run, treasure, coopReady, onClaim, onLeave }) => {
  const reduced = useReducedMotion();
  const [swapping, setSwapping] = useState(false);
  const [doubledCoins, setDoubledCoins] = useState(false);
  const treasureScrollRef = useRef<ScrollView | null>(null);

  const chestScaleX = useSharedValue(1);
  const chestScaleY = useSharedValue(1);
  const chestY = useSharedValue(0);
  const ringScale = useSharedValue(0.45);
  const ringOp = useSharedValue(0);

  const playChestPop = useCallback(() => {
    if (SPIRE_MOTION_INSTANT) return;
    if (reduced) {
      ringOp.value = withSequence(
        STAYS.reduceMotion,
        withTiming(0.6, { duration: reducedMs(MS.quick), easing: EASE.ui, ...STAYS }),
        withTiming(0, { duration: reducedMs(MS.quick), easing: EASE.exitSoft, ...STAYS }),
      );
      return;
    }
    const sq = SQUASH_TIER.playful;
    chestScaleY.value = withSequence(
      withTiming(sq.squashY, { duration: PHASE.uiGatherMs, easing: EASE.anticipate }),
      withTiming(sq.stretchY, { duration: MS.feedback, easing: EASE.enter }),
      withSpring(1, SPRING.playful),
    );
    chestScaleX.value = withSequence(
      withTiming(1 / sq.squashY, { duration: PHASE.uiGatherMs, easing: EASE.anticipate }),
      withTiming(1 / sq.stretchY, { duration: MS.feedback, easing: EASE.enter }),
      withSpring(1, SPRING.playful),
    );
    chestY.value = withSequence(
      withTiming(4, { duration: PHASE.uiGatherMs, easing: EASE.anticipate }),
      withTiming(-10, { duration: MS.feedback, easing: EASE.enter }),
      withSpring(0, SPRING.playful),
    );
    ringScale.value = 0.45;
    ringScale.value = withDelay(PHASE.uiGatherMs, withTiming(1.85, { duration: MS.panel, easing: EASE.enter }));
    ringOp.value = withDelay(
      PHASE.uiGatherMs,
      withSequence(withTiming(0.9, { duration: MS.feedback, easing: EASE.ui }), withTiming(0, { duration: MS.move, easing: EASE.exitSoft })),
    );
  }, [reduced, chestScaleX, chestScaleY, chestY, ringScale, ringOp]);

  useEffect(() => {
    playChestPop();
    return () => {
      cancelAnimation(chestScaleX);
      cancelAnimation(chestScaleY);
      cancelAnimation(chestY);
      cancelAnimation(ringScale);
      cancelAnimation(ringOp);
    };
  }, [playChestPop, chestScaleX, chestScaleY, chestY, ringScale, ringOp]);

  const chestAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: chestY.value }, { scaleX: chestScaleX.value }, { scaleY: chestScaleY.value }],
  }));
  const ringAnim = useAnimatedStyle(() => ({ opacity: ringOp.value, transform: [{ scale: ringScale.value }] }));

  const w = getArmoryWeapon(treasure.weaponOffer.weaponId, {
    [treasure.weaponOffer.weaponId]: { level: treasure.weaponOffer.level, tuning: {} },
  });
  const offerMeta = computeWeaponOfferMeta(run, treasure.weaponOffer.weaponId, treasure.weaponOffer.level, { mode: 'compact' });
  const extraCoins = vaultBonusCoins(run.act);
  const leaveCta = getCoopReadyCta(coopReady, {
    soloLabel: 'Return to Map',
    soloIcon: 'lorc/mountaintop',
    readyLabel: 'Ready to Return',
    togetherLabel: 'Ready — Return Together!',
  });

  const handleWeaponAction = () => {
    if (offerMeta.needsSwap) { sfx('click'); setSwapping(prev => !prev); return; }
    band.cue(offerMeta.isUpgrade ? 'levelUp' : 'weaponGet');
    onClaim('weapon');
  };

  return (
    <View style={spireUiStyles.rootWalnut} testID="spire-treasure">
      <NineSlicePlate source={NB3_SUMMIT_ASSETS.hubBg} slice={NB3_SUMMIT_SLICES.hubBg.slice} edgeWidth={NB3_SUMMIT_SLICES.hubBg.edgeWidth} />
      <ScrollView ref={treasureScrollRef} contentContainerStyle={st.body}>
        <SpireStaggerItem index={0} count={1} distance={16} hero style={st.theaterWrap}>
          <TheaterCurtain curtainIntensity="compact" showPedestal={false} showSpotlight showStars style={st.theaterCurtain}>
            <View style={st.theaterInner}>
              <PaperRibbon tone="gold" size="sm" foldedTails stitched label="STARFALL VAULT" style={st.vaultRibbon} />
              <TheaterPedestal width={212} style={st.pedestal}>
                <View style={st.chestStage}>
                  <Animated.View pointerEvents="none" style={[st.chestRing, ringAnim]}>
                    <Svg width={72} height={72} viewBox="0 0 72 72">
                      <Circle cx="36" cy="36" r="28" fill="none" stroke={PAPER.goldEdge} strokeWidth="5" />
                      <Circle cx="36" cy="36" r="28" fill="none" stroke={COLORS.actionYellow} strokeWidth="2.5" />
                    </Svg>
                  </Animated.View>
                  <Animated.View style={chestAnim} testID="spire-treasure-chest-icon">
                    <View style={st.chestImgBox}>
                      <Image source={NB3_SUMMIT_ASSETS.iconVault} resizeMode="contain" accessibilityIgnoresInvertColors style={spireUiStyles.fullImg} />
                    </View>
                  </Animated.View>
                </View>
              </TheaterPedestal>

              <SpireStaggerItem index={0} count={2} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.card} distance={8} style={st.heroTextWrap}>
                <PaperTitle text="Golden Treasure Chest!" color={PAPER.goldLight} outlineColor={PAPER.ink} extrudeColor="#0D151D" size={21} wrap />
              </SpireStaggerItem>
              <SpireStaggerItem index={1} count={2} baseDelayMs={MS.feedback} gapMs={STAGGER.card} distance={8}>
                <View style={st.coinRow}>
                  <Text style={st.sub}>{doubledCoins ? 'Total haul:' : 'Base haul:'}</Text>
                  <View style={st.coinCountPill}>
                    <Icon name="lorc/crown-coin" size={16} color={TONE.coinBright} />
                    <SpireCountUp target={doubledCoins ? treasure.coins + extraCoins : treasure.coins} delayMs={MS.feedback} ticks={8} animateChanges={doubledCoins} style={st.coinCountText} />
                  </View>
                </View>
              </SpireStaggerItem>
            </View>
          </TheaterCurtain>
        </SpireStaggerItem>

        <SpireStaggerItem index={0} count={1} baseDelayMs={MS.feedback} distance={14}>
          <SpireCrossfadeSwap swapKey={treasure.claimed ? 'claimed' : 'choices'}>
            {treasure.claimed ? (
              <CorrugatedFrame innerTone="cream" stitched radius={16} framePadding={7} corrugatedDepth={6}>
                <View style={st.cardInner} testID="spire-treasure-claimed">
                  <Text style={st.claimedTitle}>Vault Claimed!</Text>
                  <Text style={st.claimedText}>{treasure.outcomeText}</Text>
                  <SpireCoopReadyBanner coopReady={coopReady} testID="spire-treasure-coop-status" />
                  <StitchedButton
                    testID="spire-treasure-leave"
                    variant="gold"
                    size="md"
                    fullWidth
                    staples
                    disabled={leaveCta.disabled}
                    label={leaveCta.label}
                    icon={leaveCta.icon}
                    onPress={() => { sfx('confirm'); onLeave(); }}
                  />
                </View>
              </CorrugatedFrame>
            ) : (
              <CorrugatedFrame innerTone="cream" stitched radius={16} framePadding={7} corrugatedDepth={6}>
                <View style={st.cardInner}>
                  <View style={st.secRow}>
                    <PaperRibbon tone="gold" size="xs" notches="right" label="CHOOSE YOUR BONUS TREASURE" />
                    {!coopReady && <SpotlightHelpButton tourId="spire_treasure_vault" compact testID="spire-treasure-help-btn" />}
                  </View>

                  <SpotlightTarget id="spire:treasure-choices" scrollRef={treasureScrollRef}>
                    <View style={st.gap10}>
                      {w && (
                        <SpireStaggerItem index={0} count={2} baseDelayMs={MS.feedback + OVERLAP.uiContentMs} gapMs={STAGGER.card} distance={10}>
                          <WeaponOfferRow
                            testID="spire-treasure-weapon"
                            weapon={w}
                            level={treasure.weaponOffer.level}
                            badges={offerMeta.badges.length > 0 ? offerMeta.badges : undefined}
                            focused
                            onPress={handleWeaponAction}
                            right={
                              <StitchedButton
                                testID="spire-treasure-weapon-btn"
                                variant="gold"
                                size="sm"
                                label={offerMeta.isUpgrade ? 'Upgrade' : offerMeta.needsSwap ? 'Swap' : 'Claim'}
                                onPress={handleWeaponAction}
                              />
                            }
                          />
                        </SpireStaggerItem>
                      )}

                      <SpireStaggerItem index={1} count={2} baseDelayMs={MS.feedback + OVERLAP.uiContentMs} gapMs={STAGGER.card} distance={10}>
                        <SpireTactilePressable
                          testID="spire-treasure-coins"
                          onPress={() => { band.cue('coinRoll', { amount: 14 }); setDoubledCoins(true); playChestPop(); onClaim('coins'); }}
                          style={st.choice}
                        >
                          <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }} />
                          <View style={st.choiceIconBadge}>
                            <Image source={NB3_SUMMIT_ASSETS.iconCoin} resizeMode="contain" accessibilityIgnoresInvertColors style={st.coinChoiceImg} />
                          </View>
                          <View style={spireUiStyles.flexMinZero}>
                            <Text style={st.choiceTitle}>Double Coin Hoard (+{extraCoins}¢ extra)</Text>
                            <Text style={st.choiceSub}>Walk out with {treasure.coins + extraCoins}¢ total for the next Shop.</Text>
                          </View>
                        </SpireTactilePressable>
                      </SpireStaggerItem>
                    </View>
                  </SpotlightTarget>

                  {w && offerMeta.needsSwap && (
                    <SpireSwapPicker
                      visible={swapping}
                      run={run}
                      incomingWeaponId={treasure.weaponOffer.weaponId}
                      incomingLevel={treasure.weaponOffer.level}
                      testIDPrefix="spire-treasure-swap"
                      onConfirmSwap={dropId => { band.cue('weaponGet'); setSwapping(false); onClaim('weapon', dropId); }}
                      onCancel={() => { sfx('click'); setSwapping(false); }}
                    />
                  )}

                  {w && (
                    <WeaponExplainer
                      weapon={w}
                      build={{ level: treasure.weaponOffer.level, tuning: {} }}
                      evolutionMode="preview"
                      unlockedEvolutionIds={run.unlockedEvolutions}
                      allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
                      evolutionUnlockContext="summit"
                      beltSynergyIds={beltSynergyAttrSet(run.weapons, treasure.weaponOffer.weaponId)}
                      evolutionLabTier={run.upgrades?.evolution_lab ?? 0}
                    />
                  )}
                </View>
              </CorrugatedFrame>
            )}
          </SpireCrossfadeSwap>
        </SpireStaggerItem>
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  gap10: { gap: 10 },
  body: { padding: 14, gap: 12, maxWidth: 500, width: '100%', alignSelf: 'center', paddingBottom: 32 },
  theaterWrap: { borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: PAPER.goldDark, ...PAPER_SHADOW.lg },
  theaterCurtain: { borderRadius: 14 },
  theaterInner: { alignItems: 'center', paddingTop: 18, paddingBottom: 16, paddingHorizontal: 14, gap: 6 },
  vaultRibbon: { alignSelf: 'center', marginBottom: 4 },
  pedestal: { marginTop: 8 },
  chestStage: { width: 72, height: 60, alignItems: 'center', justifyContent: 'center' },
  chestImgBox: { width: 58, height: 58 },
  chestRing: { position: 'absolute', width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  heroTextWrap: { alignItems: 'center', gap: 2, marginTop: 2 },
  sub: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '800', color: PAPER.creamDeep },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  coinCountPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: PAPER.cream, borderColor: PAPER.goldEdge, borderWidth: 2, borderBottomWidth: 3, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4, minWidth: 64, ...PAPER_SHADOW.sm },
  coinCountText: { fontFamily: MONO_FONT, fontWeight: '900', color: PAPER.ink, fontSize: 14, fontVariant: ['tabular-nums'] },
  cardInner: { padding: 13, gap: 10 },
  secRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  choice: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FBF2D6', borderRadius: 11, borderWidth: 2, borderBottomWidth: 4, borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge, padding: 11, ...PAPER_SHADOW.sm },
  choiceIconBadge: { width: 40, height: 40, borderRadius: 9, backgroundColor: PAPER.goldBanner, borderWidth: 1.5, borderColor: PAPER.goldDark, alignItems: 'center', justifyContent: 'center' },
  coinChoiceImg: { width: 32, height: 32 },
  choiceTitle: { fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: INK },
  choiceSub: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16 },
  claimedTitle: { fontFamily: DISPLAY_FONT, fontSize: 20, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  claimedText: { fontFamily: BODY_FONT, fontSize: 13.5, color: PAPER.ink, textAlign: 'center', lineHeight: 19 },
});

export default SpireTreasure;
