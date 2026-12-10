/**
 * Starfall Summit — Golden Treasure Vault Node.
 *
 * Reuses `WeaponExplainer.tsx` and shared `WeaponOfferRow`.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Svg, Circle } from 'react-native-svg';
import Icon from '@/components/Icon';
import {
  CorrugatedFrame,
  PaperRibbon,
  PaperTitle,
  StitchedButton,
  TheaterCurtain,
  TheaterPedestal,
  TornBanner,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, OVERLAP, PHASE, SPRING, SQUASH_TIER, STAGGER, STAYS, reducedMs } from '@/utils/motion';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { beltSynergyAttrSet, getSynergyAttrMeta } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { WeaponOfferRow, type OfferBadge } from '@/adventure/components/SharedCards';
import { INK, TONE } from '@/adventure/components/ui';
import { band, sfx } from '@/audio';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { clashesWithBelt, spireWeaponSynergyOverlap } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS, vaultBonusCoins } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireRun, SpireTreasureState } from '../types';
import SpireSwapPicker from './SpireSwapPicker';
import {
  SPIRE_MOTION_INSTANT,
  SpireCountUp,
  SpireCrossfadeSwap,
  SpireStaggerItem,
  SpireTactilePressable,
} from './SpireMotion';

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

  // Chest reveal choreography: anticipation crouch → pop-open leap → playful spring settle + open-center gold ring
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
        withTiming(0, { duration: reducedMs(MS.quick), easing: EASE.exitSoft, ...STAYS })
      );
      return;
    }
    const sq = SQUASH_TIER.playful;
    chestScaleY.value = withSequence(
      withTiming(sq.squashY, { duration: PHASE.uiGatherMs, easing: EASE.anticipate }),
      withTiming(sq.stretchY, { duration: MS.feedback, easing: EASE.enter }),
      withSpring(1, SPRING.playful)
    );
    chestScaleX.value = withSequence(
      withTiming(1 / sq.squashY, { duration: PHASE.uiGatherMs, easing: EASE.anticipate }),
      withTiming(1 / sq.stretchY, { duration: MS.feedback, easing: EASE.enter }),
      withSpring(1, SPRING.playful)
    );
    chestY.value = withSequence(
      withTiming(4, { duration: PHASE.uiGatherMs, easing: EASE.anticipate }),
      withTiming(-10, { duration: MS.feedback, easing: EASE.enter }),
      withSpring(0, SPRING.playful)
    );
    ringScale.value = 0.45;
    ringScale.value = withDelay(
      PHASE.uiGatherMs,
      withTiming(1.85, { duration: MS.panel, easing: EASE.enter })
    );
    ringOp.value = withDelay(
      PHASE.uiGatherMs,
      withSequence(
        withTiming(0.9, { duration: MS.feedback, easing: EASE.ui }),
        withTiming(0, { duration: MS.move, easing: EASE.exitSoft })
      )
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
    transform: [
      { translateY: chestY.value },
      { scaleX: chestScaleX.value },
      { scaleY: chestScaleY.value },
    ],
  }));
  const ringAnim = useAnimatedStyle(() => ({
    opacity: ringOp.value,
    transform: [{ scale: ringScale.value }],
  }));

  const w = getArmoryWeapon(treasure.weaponOffer.weaponId, {
    [treasure.weaponOffer.weaponId]: { level: treasure.weaponOffer.level, tuning: {} },
  });
  const heldLv = run.weaponLevels[treasure.weaponOffer.weaponId];
  const isUpgrade = heldLv !== undefined;
  const beltFull = run.weapons.length >= MAX_SUMMIT_WEAPONS;
  const needsSwap = beltFull && !isUpgrade;
  const synergyAttrs = isUpgrade ? [] : spireWeaponSynergyOverlap(run, treasure.weaponOffer.weaponId);
  const clashes = isUpgrade ? [] : clashesWithBelt(run.weapons, treasure.weaponOffer.weaponId);
  const badges: OfferBadge[] = [];
  if (isUpgrade && heldLv !== undefined) {
    const nextLv = Math.min(MAX_WEAPON_LEVEL, Math.max(heldLv + 1, treasure.weaponOffer.level));
    badges.push(
      heldLv >= MAX_WEAPON_LEVEL
        ? { text: `MAXED (Lv ${MAX_WEAPON_LEVEL})`, bg: '#6B7280' }
        : { icon: 'delapouite/upgrade', text: `LV ${heldLv} → ${nextLv}`, bg: '#D97706' }
    );
  }
  if (synergyAttrs.length > 0) {
    const top = getSynergyAttrMeta(synergyAttrs[0]);
    badges.push({
      icon: top.icon,
      text:
        synergyAttrs.length > 1
          ? `SYNERGY: ${top.label.toUpperCase()} +${synergyAttrs.length - 1}`
          : `SYNERGY: ${top.label.toUpperCase()}`,
      bg: top.color,
    });
  }
  if (clashes.length > 0) {
    badges.push({ icon: 'lorc/laser-warning', text: 'CLASH', bg: '#B91C1C' });
  }
  const extraCoins = vaultBonusCoins(run.act);

  const handleWeaponAction = () => {
    if (needsSwap) {
      sfx('click');
      setSwapping(prev => !prev);
      return;
    }
    band.cue(isUpgrade ? 'levelUp' : 'weaponGet');
    onClaim('weapon');
  };

  return (
    <View style={st.root} testID="spire-treasure">
      <NineSlicePlate
        source={NB3_SUMMIT_ASSETS.hubBg}
        slice={NB3_SUMMIT_SLICES.hubBg.slice}
        edgeWidth={NB3_SUMMIT_SLICES.hubBg.edgeWidth}
      />
      <ScrollView ref={treasureScrollRef} contentContainerStyle={st.body}>
        {/* Deep Navy & Gold Paper Theater Vault Showcase */}
        <SpireStaggerItem index={0} count={1} distance={16} hero style={st.theaterWrap}>
          <TheaterCurtain
            curtainIntensity="compact"
            showPedestal={false}
            showSpotlight
            showStars
            style={st.theaterCurtain}
          >
            <View style={st.theaterInner}>
              <PaperRibbon
                tone="gold"
                size="sm"
                foldedTails
                stitched
                label="STARFALL VAULT"
                style={st.vaultRibbon}
              />

              <TheaterPedestal width={212} style={st.pedestal}>
                <View style={st.chestStage}>
                  <Animated.View pointerEvents="none" style={[st.chestRing, ringAnim]}>
                    <Svg width={72} height={72} viewBox="0 0 72 72">
                      <Circle cx="36" cy="36" r="28" fill="none" stroke={PAPER.goldEdge} strokeWidth="5" />
                      <Circle cx="36" cy="36" r="28" fill="none" stroke={COLORS.actionYellow} strokeWidth="2.5" />
                    </Svg>
                  </Animated.View>
                  <Animated.View style={chestAnim} testID="spire-treasure-chest-icon">
                    <View style={{ width: 58, height: 58 }}>
                      <Image
                        source={NB3_SUMMIT_ASSETS.iconVault}
                        resizeMode="contain"
                        accessibilityIgnoresInvertColors
                        style={{ width: '100%', height: '100%' }}
                      />
                    </View>
                  </Animated.View>
                </View>
              </TheaterPedestal>

              <SpireStaggerItem
                index={0}
                count={2}
                baseDelayMs={OVERLAP.secondaryMs}
                gapMs={STAGGER.card}
                distance={8}
                style={st.heroTextWrap}
              >
                <PaperTitle
                  text="Golden Treasure Chest!"
                  color={PAPER.goldLight}
                  outlineColor={PAPER.ink}
                  extrudeColor="#0D151D"
                  size={21}
                  wrap
                />
              </SpireStaggerItem>

              <SpireStaggerItem index={1} count={2} baseDelayMs={MS.feedback} gapMs={STAGGER.card} distance={8}>
                <View style={st.coinRow}>
                  <Text style={st.sub}>{doubledCoins ? 'Total haul:' : 'Base haul:'}</Text>
                  <View style={st.coinCountPill}>
                    <Icon name="lorc/crown-coin" size={16} color={TONE.coinBright} />
                    <SpireCountUp
                      target={doubledCoins ? treasure.coins + extraCoins : treasure.coins}
                      delayMs={MS.feedback}
                      ticks={8}
                      animateChanges={doubledCoins}
                      style={st.coinCountText}
                    />
                  </View>
                </View>
              </SpireStaggerItem>
            </View>
          </TheaterCurtain>
        </SpireStaggerItem>

        {/* Stage choices container inside a corrugated cardboard clipboard frame */}
        <SpireStaggerItem index={0} count={1} baseDelayMs={MS.feedback} distance={14}>
          <SpireCrossfadeSwap swapKey={treasure.claimed ? 'claimed' : 'choices'}>
            {treasure.claimed ? (
              <CorrugatedFrame innerTone="cream" stitched radius={16} framePadding={7} corrugatedDepth={6}>
                <View style={st.cardInner} testID="spire-treasure-claimed">
                  <Text style={st.claimedTitle}>Vault Claimed!</Text>
                  <Text style={st.claimedText}>{treasure.outcomeText}</Text>
                  {coopReady && (coopReady.localReady || coopReady.allyReady) && (
                    <TornBanner
                      tone="sage"
                      icon={coopReady.localReady && !coopReady.allyReady ? 'lorc/hourglass' : 'lorc/checked-shield'}
                      testID="spire-treasure-coop-status"
                      contentStyle={st.coopBannerInner}
                    >
                      <Text style={st.coopReadyText}>
                        {coopReady.localReady && !coopReady.allyReady
                          ? (coopReady.totalPlayers ?? 2) > 2
                            ? `Waiting for ${coopReady.allyName} (${coopReady.readyCount ?? 1}/${coopReady.totalPlayers} ready)…`
                            : `Waiting for ${coopReady.allyName}…`
                          : (coopReady.totalPlayers ?? 2) > 2
                            ? 'All allies ready ✓'
                            : `${coopReady.allyName} is ready ✓`}
                      </Text>
                    </TornBanner>
                  )}
                  <StitchedButton
                    testID="spire-treasure-leave"
                    variant="gold"
                    size="md"
                    fullWidth
                    staples
                    disabled={Boolean(coopReady && coopReady.localReady && !coopReady.allyReady)}
                    label={
                      coopReady
                        ? coopReady.localReady && !coopReady.allyReady
                          ? `Waiting for ${coopReady.allyName}…`
                          : coopReady.allyReady
                            ? 'Ready — Return Together!'
                            : 'Ready to Return'
                        : 'Return to Map'
                    }
                    icon={
                      coopReady
                        ? coopReady.localReady && !coopReady.allyReady
                          ? 'lorc/hourglass'
                          : 'lorc/checked-shield'
                        : 'lorc/mountaintop'
                    }
                    onPress={() => { sfx('confirm'); onLeave(); }}
                  />
                </View>
              </CorrugatedFrame>
            ) : (
              <CorrugatedFrame innerTone="cream" stitched radius={16} framePadding={7} corrugatedDepth={6}>
                <View style={st.cardInner}>
                  <View style={st.secRow}>
                    <PaperRibbon tone="gold" size="xs" notches="right" label="CHOOSE YOUR BONUS TREASURE" />
                    {!coopReady && (
                      <SpotlightHelpButton tourId="spire_treasure_vault" compact testID="spire-treasure-help-btn" />
                    )}
                  </View>

                  <SpotlightTarget id="spire:treasure-choices" scrollRef={treasureScrollRef}>
                    <View style={{ gap: 10 }}>
                      {w && (
                        <SpireStaggerItem index={0} count={2} baseDelayMs={MS.feedback + OVERLAP.uiContentMs} gapMs={STAGGER.card} distance={10}>
                          <WeaponOfferRow
                            testID="spire-treasure-weapon"
                            weapon={w}
                            level={treasure.weaponOffer.level}
                            badges={badges.length > 0 ? badges : undefined}
                            focused
                            onPress={handleWeaponAction}
                            right={
                              <StitchedButton
                                testID="spire-treasure-weapon-btn"
                                variant="gold"
                                size="sm"
                                label={isUpgrade ? 'Upgrade' : needsSwap ? 'Swap' : 'Claim'}
                                onPress={handleWeaponAction}
                              />
                            }
                          />
                        </SpireStaggerItem>
                      )}

                      <SpireStaggerItem index={1} count={2} baseDelayMs={MS.feedback + OVERLAP.uiContentMs} gapMs={STAGGER.card} distance={10}>
                        <SpireTactilePressable
                          testID="spire-treasure-coins"
                          onPress={() => {
                            band.cue('coinRoll', { amount: 14 });
                            setDoubledCoins(true);
                            playChestPop();
                            onClaim('coins');
                          }}
                          style={st.choice}
                        >
                          <NineSlicePlate
                            source={NB3_HUB_ASSETS.cardCream}
                            slice={NB3_HUB_SLICES.cardCream.slice}
                            edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
                          />
                          <View style={st.choiceIconBadge}>
                            <Image
                              source={NB3_SUMMIT_ASSETS.iconCoin}
                              resizeMode="contain"
                              accessibilityIgnoresInvertColors
                              style={{ width: 32, height: 32 }}
                            />
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={st.choiceTitle}>Double Coin Hoard (+{extraCoins}¢ extra)</Text>
                            <Text style={st.choiceSub}>Walk out with {treasure.coins + extraCoins}¢ total for the next Shop.</Text>
                          </View>
                        </SpireTactilePressable>
                      </SpireStaggerItem>
                    </View>
                  </SpotlightTarget>

                  {w && needsSwap && (
                    <SpireSwapPicker
                      visible={swapping}
                      run={run}
                      incomingWeaponId={treasure.weaponOffer.weaponId}
                      incomingLevel={treasure.weaponOffer.level}
                      testIDPrefix="spire-treasure-swap"
                      onConfirmSwap={dropId => {
                        band.cue('weaponGet');
                        setSwapping(false);
                        onClaim('weapon', dropId);
                      }}
                      onCancel={() => {
                        sfx('click');
                        setSwapping(false);
                      }}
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
  root: { flex: 1, backgroundColor: PAPER.walnut, position: 'relative' },
  body: { padding: 14, gap: 12, maxWidth: 500, width: '100%', alignSelf: 'center', paddingBottom: 32 },
  theaterWrap: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: PAPER.goldDark,
    ...PAPER_SHADOW.lg,
  },
  theaterCurtain: {
    borderRadius: 14,
  },
  theaterInner: {
    alignItems: 'center',
    paddingTop: 18,
    paddingBottom: 16,
    paddingHorizontal: 14,
    gap: 6,
  },
  vaultRibbon: {
    alignSelf: 'center',
    marginBottom: 4,
  },
  pedestal: {
    marginTop: 8,
  },
  chestStage: { width: 72, height: 60, alignItems: 'center', justifyContent: 'center' },
  chestRing: { position: 'absolute', width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  heroTextWrap: { alignItems: 'center', gap: 2, marginTop: 2 },
  sub: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '800', color: PAPER.creamDeep },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  coinCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.cream,
    borderColor: PAPER.goldEdge,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4,
    minWidth: 64,
    ...PAPER_SHADOW.sm,
  },
  coinCountText: { fontFamily: MONO_FONT, fontWeight: '900', color: PAPER.ink, fontSize: 14, fontVariant: ['tabular-nums'] },
  cardInner: { padding: 13, gap: 10 },
  secRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  choice: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FBF2D6',
    borderRadius: 11,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: PAPER.goldDark,
    borderBottomColor: PAPER.goldEdge,
    padding: 11,
    ...PAPER_SHADOW.sm,
  },
  choiceStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 7,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(169, 125, 22, 0.4)',
  },
  choiceIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 9,
    backgroundColor: PAPER.goldBanner,
    borderWidth: 1.5,
    borderColor: PAPER.goldDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceTitle: { fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: INK },
  choiceSub: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16 },
  claimedTitle: { fontFamily: DISPLAY_FONT, fontSize: 20, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  claimedText: { fontFamily: BODY_FONT, fontSize: 13.5, color: PAPER.ink, textAlign: 'center', lineHeight: 19 },
  coopBannerInner: { justifyContent: 'center', paddingVertical: 5 },
  coopReadyText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.tealDark },
});

export default SpireTreasure;
