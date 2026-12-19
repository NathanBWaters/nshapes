/**
 * Starfall Summit — Campfire Node (Rest / Forge / Co-Op Heal Ally / Duo Forge).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Svg, Circle } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import type { FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import { PaperRibbon, PaperSticker, PaperSurface, StitchedButton, WashiTape } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, OVERLAP, PHASE, SCALE, SPRING, STAGGER, reducedFadeMs, staySequence, stayTiming } from '@/utils/motion';
import { armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { beltSynergyAttrSet } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { WeaponUpgradeCelebration, WeaponUpgradePreviewStrip } from '@/adventure/components/WeaponUpgradeDelta';
import { WeaponOfferRow } from '@/adventure/components/SharedCards';
import { band, sfx } from '@/audio';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { buildSpireWeaponBuilds, spireEquippedEvolutions, spireHeldWeapons } from '../engine/bridge';
import type { SpireCampfireState, SpireCoopCampfireConfig, SpireRun } from '../types';
import SpireBeltBar from './SpireBeltBar';
import { SPIRE_MOTION_INSTANT, SpireCrossfadeSwap, SpireInlineDrawer, SpireStaggerItem, SpireTactilePressable } from './SpireMotion';
import { SpireAllyTargetPicker, SpireCoopReadyBanner, getCoopReadyCta, resolveTargetCoopAlly, spireUiStyles } from './spireUi';

interface Props {
  run: SpireRun;
  campfire: SpireCampfireState;
  onRest: () => void;
  onForge: (weaponId: string) => void;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  onLeave: () => void;
  coopCampfire?: SpireCoopCampfireConfig;
}

const CampfireActionCard: React.FC<{
  testID: string;
  icon: IconName;
  iconColor: string;
  iconBg: string;
  iconBorder: string;
  title: string;
  desc: string;
  disabled?: boolean;
  cardStyle?: StyleProp<ViewStyle>;
  onPress: () => void;
}> = ({ testID, icon, iconColor, iconBg, iconBorder, title, desc, disabled, cardStyle, onPress }) => (
  <SpireTactilePressable testID={testID} disabled={disabled} onPress={onPress} style={[st.optCard, cardStyle, disabled && { opacity: 0.45 }]}>
    <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }} />
    <View style={[st.optIcon, { backgroundColor: iconBg, borderColor: iconBorder }]}>
      <Icon name={icon} size={26} color={iconColor} />
    </View>
    <View style={spireUiStyles.flexMinZero}>
      <Text style={st.optTitle}>{title}</Text>
      <Text style={st.optDesc}>{desc}</Text>
    </View>
  </SpireTactilePressable>
);

const SpireCampfire: React.FC<Props> = ({
  run,
  campfire,
  onRest,
  onForge,
  onReorderWeapon,
  onSelectEvolution,
  onLeave,
  coopCampfire,
}) => {
  const reduced = useReducedMotion();
  const [subMode, setSubMode] = useState<'main' | 'forge' | 'duo_forge'>('main');
  const [focusedForgeId, setFocusedForgeId] = useState<string | null>(null);
  const [selectedAllyId, setSelectedAllyId] = useState<string | null>(null);
  const [forgedUpgrade, setForgedUpgrade] = useState<{ weaponId: string; fromLevel: number; toLevel: number; isDuo: boolean } | null>(null);
  const [reaction, setReaction] = useState<FighterAvatarReactionEvent | null>(null);
  const [actedMood, setActedMood] = useState<'idle' | 'victory'>('idle');
  const reactionSeqRef = useRef(0);
  const campfireScrollRef = useRef<ScrollView | null>(null);

  const fireScale = useSharedValue(1);
  const ringScale = useSharedValue(0.5);
  const ringOp = useSharedValue(0);
  useEffect(() => () => { cancelAnimation(fireScale); cancelAnimation(ringScale); cancelAnimation(ringOp); }, [fireScale, ringScale, ringOp]);

  const pulseFire = () => {
    if (SPIRE_MOTION_INSTANT) return;
    if (reduced) {
      // Calm meaning-preserving ring opacity pulse under OS reduced motion.
      ringScale.value = 1.15;
      ringOp.value = staySequence(
        stayTiming(0.65, { duration: reducedFadeMs(MS.feedback), easing: EASE.ui }),
        stayTiming(0, { duration: reducedFadeMs(MS.quick), easing: EASE.exitSoft }),
      );
      return;
    }
    fireScale.value = withSequence(
      withTiming(PHASE.uiGatherScale, { duration: PHASE.uiGatherMs, easing: EASE.anticipate }),
      withTiming(SCALE.reward, { duration: MS.feedback, easing: EASE.popSoft }),
      withSpring(1, SPRING.playful),
    );
    ringScale.value = 0.5;
    ringScale.value = withTiming(1.75, { duration: MS.panel, easing: EASE.enter });
    ringOp.value = staySequence(
      stayTiming(0.85, { duration: MS.feedback, easing: EASE.ui }),
      stayTiming(0, { duration: MS.move, easing: EASE.exitSoft }),
    );
  };

  const fireAnim = useAnimatedStyle(() => ({ transform: [{ scale: fireScale.value }] }));
  const ringAnim = useAnimatedStyle(() => ({ opacity: ringOp.value, transform: [{ scale: ringScale.value }] }));

  const held = spireHeldWeapons(run);
  const builds = buildSpireWeaponBuilds(run);
  const equippedEvos = spireEquippedEvolutions(run);
  const labTier = run.upgrades?.evolution_lab ?? 0;
  const allMaxedForStarforge = held.length > 0 && held.every(w => (run.weaponLevels[w.id] ?? 1) >= MAX_WEAPON_LEVEL);
  const focusedWeapon = held.find(w => w.id === focusedForgeId) ?? held[0] ?? null;
  const target = resolveTargetCoopAlly(coopCampfire?.allies, selectedAllyId, coopCampfire);
  const leaveCta = getCoopReadyCta(coopCampfire, {
    soloLabel: 'Return to Map',
    soloIcon: 'lorc/mountaintop',
    readyLabel: 'Ready to Climb',
    togetherLabel: 'Ready — Climb Together!',
  });

  return (
    <View style={spireUiStyles.rootWalnut} testID="spire-campfire">
      <NineSlicePlate source={NB3_SUMMIT_ASSETS.hubBg} slice={NB3_SUMMIT_SLICES.hubBg.slice} edgeWidth={NB3_SUMMIT_SLICES.hubBg.edgeWidth} />
      <ScrollView ref={campfireScrollRef} contentContainerStyle={st.body}>
        <SpireStaggerItem index={0} count={1} distance={14} hero>
          <View style={st.heroTapeHost}>
            <WashiTape variant="kraft" angle={-16} width={44} height={14} style={st.heroTapeTL} />
            <PaperSurface tone="walnut" stitched stitchColor="rgba(249, 179, 114, 0.35)" borderColor="#D96B2B" borderWidth={2} radius={14} elevation="md" contentStyle={st.heroCardInner}>
              <View style={st.heroRow}>
                <PaperSticker borderPx={2}>
                  <FighterAvatar character={run.fighter} size={56} health={run.hearts} maxHealth={run.maxHearts} mood={campfire.resolved ? 'victory' : actedMood} reaction={reaction} />
                </PaperSticker>
                <View style={st.heroMeta}>
                  <PaperRibbon tone="terracotta" size="xs" notches="right" label="CAMPFIRE" />
                  <Text style={st.title}>Crackling Embers</Text>
                  <Text style={st.sub}>Take one action before ascending the Summit.</Text>
                </View>
                {!campfire.resolved && subMode === 'main' && !coopCampfire && (
                  <SpotlightHelpButton tourId="spire_campfire_intro" compact dark testID="spire-campfire-help-btn" />
                )}
                <View style={st.fireStage}>
                  <Animated.View pointerEvents="none" style={[st.fireRing, ringAnim]}>
                    <Svg width={56} height={56} viewBox="0 0 56 56">
                      <Circle cx="28" cy="28" r="22" fill="none" stroke="#F97316" strokeWidth="3.5" />
                      <Circle cx="28" cy="28" r="18" fill="none" stroke={COLORS.actionYellow} strokeWidth="2" />
                    </Svg>
                  </Animated.View>
                  <Animated.View style={fireAnim}>
                    <View style={st.fireImgWrap}>
                      <Image source={NB3_SUMMIT_ASSETS.iconCampfire} resizeMode="contain" accessibilityIgnoresInvertColors style={spireUiStyles.fullImg} />
                    </View>
                  </Animated.View>
                </View>
                {coopCampfire && target.fighter && (
                  <View style={st.allyFireWrap} testID="spire-campfire-ally-avatar">
                    <PaperSticker borderPx={1.5}>
                      <FighterAvatar character={target.fighter} size={48} health={target.hearts} maxHealth={target.maxHearts} mood={coopCampfire.allyReady ? 'victory' : 'idle'} />
                    </PaperSticker>
                    <Text style={st.allyFireHearts}>♥ {target.hearts}/{target.maxHearts}</Text>
                  </View>
                )}
              </View>
            </PaperSurface>
          </View>
        </SpireStaggerItem>

        <SpireCrossfadeSwap swapKey={campfire.resolved ? 'resolved' : subMode} style={st.actionStage}>
          {campfire.resolved ? (
            <View style={st.outcomeTapeHost}>
              <WashiTape variant="gold" angle={-2} width={58} height={14} style={st.outcomeTape} />
              <PaperSurface testID="spire-campfire-outcome" tone="cream" stitched foldedCorner="tr" elevation="lg" radius={14} borderWidth={2} borderColor={PAPER.kraftRim} contentStyle={st.outcomeCardInner}>
                <View style={st.outcomeBadge}>
                  <Image source={NB3_SUMMIT_ASSETS.iconCampfire} resizeMode="contain" accessibilityIgnoresInvertColors style={st.outcomeImg} />
                </View>
                <Text style={st.outcomeTitle}>Ready to Climb!</Text>
                <Text style={st.outcomeText}>{campfire.outcomeText}</Text>
                {forgedUpgrade && (() => {
                  const forgedWeapon = armoryBaseWeapon(forgedUpgrade.weaponId) ?? getArmoryWeapon(forgedUpgrade.weaponId);
                  return forgedWeapon ? (
                    <WeaponUpgradeCelebration
                      weapon={forgedWeapon}
                      fromLevel={forgedUpgrade.fromLevel}
                      toLevel={forgedUpgrade.toLevel}
                      sourceLabel={forgedUpgrade.isDuo ? 'DUO FORGE!' : 'CAMPFIRE FORGE!'}
                      testID="spire-campfire-upgrade-celebration"
                    />
                  ) : null;
                })()}
                <SpireCoopReadyBanner coopReady={coopCampfire} testID="spire-campfire-coop-status" showIcon={false} duoWaitSuffix=" by the fire" />
                <StitchedButton
                  testID="spire-campfire-leave"
                  variant="gold"
                  size="md"
                  fullWidth
                  staples
                  label={leaveCta.label}
                  icon={leaveCta.icon}
                  disabled={leaveCta.disabled}
                  onPress={() => { sfx('confirm'); onLeave(); }}
                />
              </PaperSurface>
            </View>
          ) : subMode === 'main' ? (
            <View style={st.options}>
              <SpireStaggerItem index={0} count={3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                <SpotlightTarget id="spire:campfire-rest" scrollRef={campfireScrollRef}>
                  <CampfireActionCard
                    testID="spire-campfire-rest"
                    icon="lorc/shining-heart"
                    iconColor={PAPER.crimson}
                    iconBg={PAPER.roseBanner}
                    iconBorder={PAPER.crimson}
                    title="Rest"
                    desc={`Heal +${campfire.healAmount} ♥ (${Math.min(run.maxHearts, run.hearts + campfire.healAmount)}/${run.maxHearts} Hearts).`}
                    cardStyle={st.optCardRest}
                    onPress={() => {
                      band.cue('heal');
                      setActedMood('victory');
                      setReaction({ type: 'heal', id: ++reactionSeqRef.current });
                      pulseFire();
                      onRest();
                    }}
                  />
                </SpotlightTarget>
              </SpireStaggerItem>

              <SpireStaggerItem index={1} count={3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                <SpotlightTarget id="spire:campfire-forge" scrollRef={campfireScrollRef}>
                  <CampfireActionCard
                    testID="spire-campfire-forge-open"
                    icon="lorc/anvil"
                    iconColor="#8A5A10"
                    iconBg={PAPER.goldBanner}
                    iconBorder={PAPER.goldDark}
                    title={allMaxedForStarforge ? 'Starforge' : 'Forge'}
                    desc={
                      allMaxedForStarforge
                        ? 'Starforge any Lv 5 weapon (+1 Mastery ★: ×1.25 scaling rate).'
                        : 'Upgrade any held weapon (+1 Level, or Starforge ★ past Lv 5).'
                    }
                    disabled={held.length === 0}
                    cardStyle={st.optCardForge}
                    onPress={() => { sfx('click'); setSubMode('forge'); }}
                  />
                </SpotlightTarget>
              </SpireStaggerItem>

              {coopCampfire && (
                <>
                  <SpireAllyTargetPicker
                    allies={target.allies}
                    selectedAllyId={target.id}
                    onSelect={setSelectedAllyId}
                    label="ALLY TARGET FOR HEAL / DUO FORGE:"
                    containerTestID="spire-campfire-targets"
                    itemTestIDPrefix="spire-campfire-target"
                    card
                  />
                  <SpireStaggerItem index={3} count={5} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                    <CampfireActionCard
                      testID="spire-campfire-heal-ally"
                      icon="delapouite/present"
                      iconColor={PAPER.teal}
                      iconBg={PAPER.sageHeader}
                      iconBorder={PAPER.teal}
                      title={`Heal Ally (${target.name})`}
                      desc={`Send +${coopCampfire.allyHealAmount} ♥ to ${target.name} (${target.hearts}/${target.maxHearts} ♥) and warm yourself +1 ♥.`}
                      disabled={!target.connected || target.maxHearts <= 1}
                      cardStyle={st.duoOptCard}
                      onPress={() => {
                        const sent = target.id !== undefined
                          ? coopCampfire.onHealAlly(target.id)
                          : coopCampfire.onHealAlly();
                        if (sent === false) return;
                        band.cue('heal');
                        setActedMood('victory');
                        setReaction({ type: 'heal', id: ++reactionSeqRef.current });
                        pulseFire();
                      }}
                    />
                  </SpireStaggerItem>
                  <SpireStaggerItem index={4} count={5} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                    <CampfireActionCard
                      testID="spire-campfire-duo-forge-open"
                      icon="lorc/anvil"
                      iconColor="#6D28D9"
                      iconBg={PAPER.lavenderBanner}
                      iconBorder="#7C3AED"
                      title={allMaxedForStarforge ? `Duo Starforge (${target.name})` : `Duo Forge (${target.name})`}
                      desc={
                        allMaxedForStarforge
                          ? `Starforge 1 Lv 5 weapon (+1 ★ Mastery) AND send a forge spark to empower ${target.name}'s belt!`
                          : `Upgrade 1 weapon (+1 Level, or Starforge ★ past Lv 5) AND send a forge spark to empower ${target.name}'s belt!`
                      }
                      disabled={held.length === 0 || !target.connected}
                      cardStyle={st.optCardDuoForge}
                      onPress={() => { sfx('click'); setSubMode('duo_forge'); }}
                    />
                  </SpireStaggerItem>
                </>
              )}
            </View>
          ) : (
            <PaperSurface tone="cream" stitched elevation="md" radius={14} borderWidth={2} borderColor={PAPER.kraftRim} contentStyle={st.subCardInner}>
              <PaperRibbon
                tone={subMode === 'duo_forge' ? 'purple' : 'gold'}
                size="xs"
                notches="right"
                label={subMode === 'duo_forge' ? 'DUO FORGE (+1 LEVEL / ★ + SPARK)' : allMaxedForStarforge ? 'STARFORGE (+1 ★ MASTERY)' : 'FORGE (+1 LEVEL / ★)'}
              />
              <Text style={st.secTitle}>
                {subMode === 'duo_forge'
                  ? `DUO FORGE (+1 LEVEL / ★ + SPARK TO ${target.name.toUpperCase()})`
                  : allMaxedForStarforge
                    ? 'CHOOSE A WEAPON TO STARFORGE (+1 ★ MASTERY)'
                    : 'CHOOSE A WEAPON TO FORGE (+1 LEVEL / ★)'}
              </Text>
              <View style={st.gap8}>
                {held.map((w, i) => {
                  const lv = builds[w.id]?.level ?? 1;
                  const isStarforge = lv >= MAX_WEAPON_LEVEL;
                  const curStacks = run.weaponStarforge?.[w.id] ?? 0;
                  const nextStacks = curStacks + 1;
                  const nextRate = Math.round(Math.pow(1.25, nextStacks) * 100) / 100;
                  const nextLv = Math.min(MAX_WEAPON_LEVEL, lv + 1);
                  const isDuo = subMode === 'duo_forge';
                  return (
                    <SpireStaggerItem key={w.id} index={i} count={held.length} gapMs={STAGGER.card} distance={8}>
                      <View style={st.gap5}>
                        <WeaponOfferRow
                          weapon={w}
                          level={lv}
                          subtitle={isStarforge ? `Lv ${MAX_WEAPON_LEVEL} · Starforge ★${curStacks} → ★${nextStacks} (×${nextRate} scaling)` : `Level ${lv} → Level ${nextLv}`}
                          focused={focusedWeapon?.id === w.id}
                          onPress={() => setFocusedForgeId(w.id)}
                          right={
                            <StitchedButton
                              testID={isDuo ? `spire-campfire-duo-forge-${w.id}` : `spire-campfire-forge-${w.id}`}
                              variant="gold"
                              size="sm"
                              label={isDuo ? 'Duo Forge' : isStarforge ? 'Starforge' : 'Forge'}
                              disabled={isDuo && !target.connected}
                              onPress={() => {
                                if (isDuo && coopCampfire) {
                                  const sent = target.id !== undefined
                                    ? coopCampfire.onDuoForge(w.id, target.id)
                                    : coopCampfire.onDuoForge(w.id);
                                  if (sent === false) return;
                                } else {
                                  onForge(w.id);
                                }
                                band.cue('levelUp');
                                setActedMood('victory');
                                setReaction({ type: 'powerup', id: ++reactionSeqRef.current });
                                pulseFire();
                                setForgedUpgrade(isStarforge ? null : { weaponId: w.id, fromLevel: lv, toLevel: nextLv, isDuo });
                              }}
                            />
                          }
                        />
                        {!isStarforge && (
                          <WeaponUpgradePreviewStrip weapon={armoryBaseWeapon(w.id) ?? w} fromLevel={lv} toLevel={nextLv} compact testID={`spire-campfire-forge-preview-${w.id}`} />
                        )}
                      </View>
                    </SpireStaggerItem>
                  );
                })}
              </View>
              {focusedWeapon && (
                <WeaponExplainer
                  weapon={focusedWeapon}
                  build={builds[focusedWeapon.id]}
                  evolutionMode="preview"
                  showEvolutionsWhenClosed
                  unlockedEvolutionIds={run.unlockedEvolutions}
                  allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
                  evolutionUnlockContext="summit"
                  equippedEvolutionId={equippedEvos[focusedWeapon.id]}
                  beltSynergyIds={beltSynergyAttrSet(run.weapons, focusedWeapon.id)}
                  evolutionLabTier={labTier}
                  activeSwap={run.weaponSwaps?.[focusedWeapon.id]}
                />
              )}
              <StitchedButton variant="cream" size="sm" label="Back" onPress={() => setSubMode('main')} />
            </PaperSurface>
          )}
        </SpireCrossfadeSwap>

        <SpireInlineDrawer visible={subMode === 'main'}>
          <SpireBeltBar
            run={run}
            unlockedEvolutionIds={run.unlockedEvolutions}
            onReorder={onReorderWeapon}
            onSelectEvolution={onSelectEvolution}
            title="INSPECT & REORDER BELT"
            compact
            testIDPrefix="spire-campfire-belt"
          />
        </SpireInlineDrawer>
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  gap5: { gap: 5 },
  gap8: { gap: 8 },
  body: { padding: 14, gap: 12, maxWidth: 500, width: '100%', alignSelf: 'center', paddingBottom: 32 },
  heroTapeHost: { position: 'relative', paddingTop: 4 },
  heroTapeTL: { position: 'absolute', top: -2, left: 10, zIndex: 10 },
  heroCardInner: { padding: 14 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroMeta: { flex: 1, minWidth: 0, gap: 3 },
  fireStage: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  fireImgWrap: { width: 44, height: 44 },
  fireRing: { position: 'absolute', width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  actionStage: { minHeight: 260 },
  title: { fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: PAPER.cream },
  sub: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.kraftLight },
  options: { gap: 10 },
  optCard: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: PAPER.cream, borderRadius: 14, borderWidth: 2, borderBottomWidth: 4, padding: 13, ...PAPER_SHADOW.sm },
  optCardRest: { borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  optCardForge: { borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge },
  optCardDuoForge: { borderColor: '#7C3AED', borderBottomColor: '#5B21B6' },
  optIcon: { width: 46, height: 46, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  optTitle: { fontFamily: DISPLAY_FONT, fontSize: 16.5, fontWeight: '900', color: PAPER.ink },
  optDesc: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 17 },
  outcomeTapeHost: { position: 'relative', paddingTop: 6 },
  outcomeTape: { position: 'absolute', top: 0, alignSelf: 'center', zIndex: 10 },
  outcomeCardInner: { minHeight: 260, justifyContent: 'center', padding: 18, gap: 12 },
  outcomeBadge: { width: 54, height: 54, borderRadius: 27, backgroundColor: PAPER.goldBanner, borderWidth: 2, borderColor: PAPER.goldDark, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  outcomeImg: { width: 34, height: 34 },
  outcomeTitle: { fontFamily: DISPLAY_FONT, fontSize: 20, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  outcomeText: { fontFamily: BODY_FONT, fontSize: 14, color: PAPER.ink, textAlign: 'center', lineHeight: 20 },
  subCardInner: { padding: 13, gap: 10 },
  secTitle: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: PAPER.inkMuted },
  allyFireWrap: { alignItems: 'center', gap: 2 },
  allyFireHearts: { fontSize: 11, fontWeight: '900', color: PAPER.goldLight, fontVariant: ['tabular-nums'] },
  duoOptCard: { borderColor: PAPER.teal, borderBottomColor: PAPER.tealDark, backgroundColor: '#F2FAF7' },
});

export default SpireCampfire;
