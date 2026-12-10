/**
 * Starfall Summit — Campfire Node (Rest / Forge Weapon / Meditate for a real Fighter Skill Tree Node).
 *
 * Reuses `WeaponExplainer.tsx` and shared `WeaponOfferRow` / `SkillNodeRow`.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Svg, Circle } from 'react-native-svg';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import type { FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import {
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  StitchedButton,
  TornBanner,
  WashiTape,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, OVERLAP, SCALE, SPRING, STAGGER } from '@/utils/motion';
import { armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { beltSynergyAttrSet } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import {
  WeaponUpgradeCelebration,
  WeaponUpgradePreviewStrip,
} from '@/adventure/components/WeaponUpgradeDelta';
import { SkillNodeRow, WeaponOfferRow } from '@/adventure/components/SharedCards';
import { TONE } from '@/adventure/components/ui';
import { band, sfx } from '@/audio';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { buildSpireWeaponBuilds, spireEquippedEvolutions, spireHeldWeapons } from '../engine/bridge';
import { hasSpireOneHpLock } from '../engine/runState';
import type { SpireCampfireState, SpireCoopCampfireConfig, SpireRun } from '../types';
import SpireBeltBar from './SpireBeltBar';
import {
  SPIRE_MOTION_INSTANT,
  SpireCrossfadeSwap,
  SpireStaggerItem,
  SpireTactilePressable,
} from './SpireMotion';

interface Props {
  run: SpireRun;
  campfire: SpireCampfireState;
  onRest: () => void;
  onForge: (weaponId: string) => void;
  onMeditate: (nodeId: string) => void;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  onLeave: () => void;
  coopCampfire?: SpireCoopCampfireConfig;
}

const SpireCampfire: React.FC<Props> = ({
  run,
  campfire,
  onRest,
  onForge,
  onMeditate,
  onReorderWeapon,
  onSelectEvolution,
  onLeave,
  coopCampfire,
}) => {
  const reduced = useReducedMotion();
  const [subMode, setSubMode] = useState<'main' | 'forge' | 'duo_forge' | 'meditate'>('main');
  const [focusedForgeId, setFocusedForgeId] = useState<string | null>(null);
  const [selectedAllyId, setSelectedAllyId] = useState<string | null>(null);
  const [forgedUpgrade, setForgedUpgrade] = useState<{
    weaponId: string;
    fromLevel: number;
    toLevel: number;
    isDuo: boolean;
  } | null>(null);
  const [reaction, setReaction] = useState<FighterAvatarReactionEvent | null>(null);
  const [actedMood, setActedMood] = useState<'idle' | 'victory'>('idle');
  const reactionSeqRef = useRef(0);

  // Warm hearth flare + ember shockwave ring when the player rests/forges/meditates
  const fireScale = useSharedValue(1);
  const ringScale = useSharedValue(0.5);
  const ringOp = useSharedValue(0);
  useEffect(
    () => () => {
      cancelAnimation(fireScale);
      cancelAnimation(ringScale);
      cancelAnimation(ringOp);
    },
    [fireScale, ringScale, ringOp]
  );

  const pulseFire = () => {
    if (reduced || SPIRE_MOTION_INSTANT) return;
    fireScale.value = withSequence(
      withTiming(SCALE.reward, { duration: MS.feedback, easing: EASE.popSoft }),
      withSpring(1, SPRING.playful)
    );
    ringScale.value = 0.5;
    ringScale.value = withTiming(1.75, { duration: MS.panel, easing: EASE.enter });
    ringOp.value = withSequence(
      withTiming(0.85, { duration: MS.feedback, easing: EASE.ui }),
      withTiming(0, { duration: MS.move, easing: EASE.exitSoft })
    );
  };

  const fireAnim = useAnimatedStyle(() => ({
    transform: [{ scale: fireScale.value }],
  }));
  const ringAnim = useAnimatedStyle(() => ({
    opacity: ringOp.value,
    transform: [{ scale: ringScale.value }],
  }));

  const held = spireHeldWeapons(run);
  const oneHpLocked = hasSpireOneHpLock(run);
  const builds = buildSpireWeaponBuilds(run);
  const equippedEvos = spireEquippedEvolutions(run);
  const labTier = run.upgrades?.evolution_lab ?? 0;
  // Lv 1..4 upgrade +1 Level; maxed Lv 5 weapons Starforge (+1 uncapped Mastery ★ stack)
  const forgeable = held;
  const allMaxedForStarforge =
    held.length > 0 && held.every(w => (run.weaponLevels[w.id] ?? 1) >= MAX_WEAPON_LEVEL);
  const availSkills = campfire.skillOptions.filter(id => !run.skillNodes.includes(id));
  const focusedWeapon = forgeable.find(w => w.id === focusedForgeId) ?? forgeable[0] ?? null;

  const coopAllies = coopCampfire?.allies ?? [];
  const selectedAlly =
    coopAllies.find(a => a.playerId === selectedAllyId) ??
    coopAllies.find(a => a.connected) ??
    coopAllies[0] ??
    null;
  const targetAllyId = selectedAlly?.playerId;
  const targetAllyName = selectedAlly?.name ?? coopCampfire?.allyName ?? 'Ally';
  const targetAllyFighter = selectedAlly?.fighter ?? coopCampfire?.allyFighter;
  const targetAllyHearts = selectedAlly?.hearts ?? coopCampfire?.allyHearts ?? 5;
  const targetAllyMaxHearts = selectedAlly?.maxHearts ?? coopCampfire?.allyMaxHearts ?? 5;
  const targetAllyConnected = selectedAlly?.connected ?? coopCampfire?.allyConnected ?? false;

  const swapKey = campfire.resolved ? 'resolved' : subMode;
  const campfireScrollRef = useRef<ScrollView | null>(null);

  return (
    <View style={st.root} testID="spire-campfire">
      <NineSlicePlate
        source={NB3_SUMMIT_ASSETS.hubBg}
        slice={NB3_SUMMIT_SLICES.hubBg.slice}
        edgeWidth={NB3_SUMMIT_SLICES.hubBg.edgeWidth}
      />
      <ScrollView ref={campfireScrollRef} contentContainerStyle={st.body}>
        <SpireStaggerItem index={0} count={1} distance={14} hero>
          <View style={st.heroTapeHost}>
            <WashiTape variant="kraft" angle={-16} width={44} height={14} style={st.heroTapeTL} />
            <PaperSurface
              tone="walnut"
              stitched
              stitchColor="rgba(249, 179, 114, 0.35)"
              borderColor="#D96B2B"
              borderWidth={2}
              radius={14}
              elevation="md"
              contentStyle={st.heroCardInner}
            >
              <View style={st.heroRow}>
                <PaperSticker borderPx={2}>
                  <FighterAvatar
                    character={run.fighter}
                    size={56}
                    health={run.hearts}
                    maxHealth={run.maxHearts}
                    mood={campfire.resolved ? 'victory' : actedMood}
                    reaction={reaction}
                  />
                </PaperSticker>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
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
                    <View style={{ width: 44, height: 44 }}>
                      <Image
                        source={NB3_SUMMIT_ASSETS.iconCampfire}
                        resizeMode="contain"
                        accessibilityIgnoresInvertColors
                        style={{ width: '100%', height: '100%' }}
                      />
                    </View>
                  </Animated.View>
                </View>
                {coopCampfire && (
                  <View style={st.allyFireWrap} testID="spire-campfire-ally-avatar">
                    <PaperSticker borderPx={1.5}>
                      <FighterAvatar
                        character={targetAllyFighter!}
                        size={48}
                        health={targetAllyHearts}
                        maxHealth={targetAllyMaxHearts}
                        mood={coopCampfire.allyReady ? 'victory' : 'idle'}
                      />
                    </PaperSticker>
                    <Text style={st.allyFireHearts}>
                      ♥ {targetAllyHearts}/{targetAllyMaxHearts}
                    </Text>
                  </View>
                )}
              </View>
            </PaperSurface>
          </View>
        </SpireStaggerItem>

        <SpireCrossfadeSwap swapKey={swapKey} style={st.actionStage}>
          {campfire.resolved ? (
            <View style={st.outcomeTapeHost}>
              <WashiTape variant="gold" angle={-2} width={58} height={14} style={st.outcomeTape} />
              <PaperSurface
                testID="spire-campfire-outcome"
                tone="cream"
                stitched
                foldedCorner="tr"
                elevation="lg"
                radius={14}
                borderWidth={2}
                borderColor={PAPER.kraftRim}
                contentStyle={st.outcomeCardInner}
              >
                <View style={st.outcomeBadge}>
                  <Image
                    source={NB3_SUMMIT_ASSETS.iconCampfire}
                    resizeMode="contain"
                    accessibilityIgnoresInvertColors
                    style={{ width: 34, height: 34 }}
                  />
                </View>
                <Text style={st.outcomeTitle}>Ready to Climb!</Text>
                <Text style={st.outcomeText}>{campfire.outcomeText}</Text>
                {forgedUpgrade && (() => {
                  const forgedWeapon =
                    armoryBaseWeapon(forgedUpgrade.weaponId) ??
                    getArmoryWeapon(forgedUpgrade.weaponId);
                  if (!forgedWeapon) return null;
                  return (
                    <WeaponUpgradeCelebration
                      weapon={forgedWeapon}
                      fromLevel={forgedUpgrade.fromLevel}
                      toLevel={forgedUpgrade.toLevel}
                      sourceLabel={forgedUpgrade.isDuo ? 'DUO FORGE!' : 'CAMPFIRE FORGE!'}
                      testID="spire-campfire-upgrade-celebration"
                    />
                  );
                })()}
                {coopCampfire && (coopCampfire.localReady || coopCampfire.allyReady) && (
                  <TornBanner tone="sage" testID="spire-campfire-coop-status" contentStyle={st.coopBannerInner}>
                    <Text style={st.coopWaitNote}>
                      {coopCampfire.localReady && !coopCampfire.allyReady
                        ? (coopCampfire.totalPlayers ?? 2) > 2
                          ? `Waiting for ${coopCampfire.allyName} (${coopCampfire.readyCount ?? 1}/${coopCampfire.totalPlayers} ready)…`
                          : `Waiting for ${coopCampfire.allyName} by the fire…`
                        : (coopCampfire.totalPlayers ?? 2) > 2
                          ? 'All allies ready ✓'
                          : `${coopCampfire.allyName} is ready ✓`}
                    </Text>
                  </TornBanner>
                )}
                <StitchedButton
                  testID="spire-campfire-leave"
                  variant="gold"
                  size="md"
                  fullWidth
                  staples
                  label={
                    coopCampfire
                      ? coopCampfire.localReady && !coopCampfire.allyReady
                        ? `Waiting for ${coopCampfire.allyName}…`
                        : coopCampfire.allyReady
                          ? 'Ready — Climb Together!'
                          : 'Ready to Climb'
                      : 'Return to Map'
                  }
                  icon={
                    coopCampfire
                      ? coopCampfire.localReady && !coopCampfire.allyReady
                        ? 'lorc/hourglass'
                        : 'lorc/checked-shield'
                      : 'lorc/mountaintop'
                  }
                  disabled={Boolean(coopCampfire && coopCampfire.localReady && !coopCampfire.allyReady)}
                  onPress={() => { sfx('confirm'); onLeave(); }}
                />
              </PaperSurface>
            </View>
          ) : subMode === 'main' ? (
            <View style={st.options}>
              <SpireStaggerItem index={0} count={3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                <SpotlightTarget id="spire:campfire-rest" scrollRef={campfireScrollRef}>
                <SpireTactilePressable
                  testID="spire-campfire-rest"
                  onPress={() => {
                    band.cue('heal');
                    setActedMood('victory');
                    setReaction({ type: 'heal', id: ++reactionSeqRef.current });
                    pulseFire();
                    onRest();
                  }}
                  style={[st.optCard, st.optCardRest]}
                >
                  <NineSlicePlate
                    source={NB3_HUB_ASSETS.cardCream}
                    slice={NB3_HUB_SLICES.cardCream.slice}
                    edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
                  />
                  <View style={[st.optIcon, { backgroundColor: PAPER.roseBanner, borderColor: PAPER.crimson }]}>
                    <Icon name="lorc/shining-heart" size={26} color={PAPER.crimson} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.optTitle}>{oneHpLocked ? 'Kindle Focus' : 'Rest'}</Text>
                    <Text style={st.optDesc}>
                      {oneHpLocked
                        ? 'Glass Cannon (1 ♥ lock): channel the embers for +40¢ instead of healing.'
                        : `Heal +${campfire.healAmount} ♥ (${Math.min(run.maxHearts, run.hearts + campfire.healAmount)}/${run.maxHearts} Hearts).`}
                    </Text>
                  </View>
                </SpireTactilePressable>
                </SpotlightTarget>
              </SpireStaggerItem>

              <SpireStaggerItem index={1} count={3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                <SpotlightTarget id="spire:campfire-forge" scrollRef={campfireScrollRef}>
                <SpireTactilePressable
                  testID="spire-campfire-forge-open"
                  disabled={forgeable.length === 0}
                  onPress={() => { sfx('click'); setSubMode('forge'); }}
                  style={[st.optCard, st.optCardForge, forgeable.length === 0 && { opacity: 0.45 }]}
                >
                  <NineSlicePlate
                    source={NB3_HUB_ASSETS.cardCream}
                    slice={NB3_HUB_SLICES.cardCream.slice}
                    edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
                  />
                  <View style={[st.optIcon, { backgroundColor: PAPER.goldBanner, borderColor: PAPER.goldDark }]}>
                    <Icon name="lorc/anvil" size={26} color="#8A5A10" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.optTitle}>{allMaxedForStarforge ? 'Starforge' : 'Forge'}</Text>
                    <Text style={st.optDesc}>
                      {allMaxedForStarforge
                        ? 'Starforge any Lv 5 weapon (+1 Mastery ★: ×1.25 scaling rate).'
                        : 'Upgrade any held weapon (+1 Level, or Starforge ★ past Lv 5).'}
                    </Text>
                  </View>
                </SpireTactilePressable>
                </SpotlightTarget>
              </SpireStaggerItem>

              <SpireStaggerItem index={2} count={coopCampfire ? 5 : 3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                <SpotlightTarget id="spire:campfire-meditate" scrollRef={campfireScrollRef}>
                <SpireTactilePressable
                  testID="spire-campfire-meditate-open"
                  disabled={availSkills.length === 0}
                  onPress={() => { sfx('click'); setSubMode('meditate'); }}
                  style={[st.optCard, st.optCardMeditate, availSkills.length === 0 && { opacity: 0.45 }]}
                >
                  <NineSlicePlate
                    source={NB3_HUB_ASSETS.cardCream}
                    slice={NB3_HUB_SLICES.cardCream.slice}
                    edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
                  />
                  <View style={[st.optIcon, { backgroundColor: PAPER.sageHeader, borderColor: PAPER.teal }]}>
                    <Icon name="lorc/meditation" size={26} color={TONE.upside} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.optTitle}>Meditate</Text>
                    <Text style={st.optDesc}>Unlock 1 of 3 real {run.fighter} Skill Tree nodes for this climb!</Text>
                  </View>
                </SpireTactilePressable>
                </SpotlightTarget>
              </SpireStaggerItem>

              {coopCampfire && (
                <>
                  {coopAllies.length > 1 && (
                    <PaperSurface
                      testID="spire-campfire-targets"
                      tone="cream"
                      stitched
                      radius={11}
                      borderColor={PAPER.teal}
                      contentStyle={st.targetPickerCard}
                    >
                      <Text style={st.targetPickerLabel}>ALLY TARGET FOR HEAL / DUO FORGE:</Text>
                      <View style={st.targetPickerRow}>
                        {coopAllies.map(ally => {
                          const active = ally.playerId === targetAllyId;
                          return (
                            <SpireTactilePressable
                              key={ally.playerId}
                              testID={`spire-campfire-target-${ally.playerId}`}
                              small
                              onPress={() => {
                                sfx('click');
                                setSelectedAllyId(ally.playerId);
                              }}
                              style={[st.targetPill, active && st.targetPillActive]}
                            >
                              <FighterAvatar character={ally.fighter} size={18} animate={false} />
                              <Text
                                style={[st.targetPillText, active && st.targetPillTextActive]}
                                numberOfLines={1}
                              >
                                {`${ally.name.split(' ')[0]} · ${ally.hearts}/${ally.maxHearts}♥`}
                              </Text>
                            </SpireTactilePressable>
                          );
                        })}
                      </View>
                    </PaperSurface>
                  )}

                  <SpireStaggerItem index={3} count={5} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                    <SpireTactilePressable
                      testID="spire-campfire-heal-ally"
                      disabled={!targetAllyConnected || targetAllyMaxHearts <= 1}
                      onPress={() => {
                        band.cue('heal');
                        setActedMood('victory');
                        setReaction({ type: 'heal', id: ++reactionSeqRef.current });
                        pulseFire();
                        if (targetAllyId !== undefined) {
                          coopCampfire.onHealAlly(targetAllyId);
                        } else {
                          coopCampfire.onHealAlly();
                        }
                      }}
                      style={[
                        st.optCard,
                        st.duoOptCard,
                        (!targetAllyConnected || targetAllyMaxHearts <= 1) && { opacity: 0.45 },
                      ]}
                    >
                      <NineSlicePlate
                        source={NB3_HUB_ASSETS.cardCream}
                        slice={NB3_HUB_SLICES.cardCream.slice}
                        edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
                      />
                      <View style={[st.optIcon, { backgroundColor: PAPER.sageHeader, borderColor: PAPER.teal }]}>
                        <Icon name="delapouite/present" size={26} color={PAPER.teal} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={st.optTitle}>Heal Ally ({targetAllyName})</Text>
                        <Text style={st.optDesc}>
                          {targetAllyMaxHearts <= 1
                            ? `${targetAllyName} is locked at 1/1 ♥ (Glass Cannon).`
                            : oneHpLocked
                              ? `Send +${coopCampfire.allyHealAmount} ♥ to ${targetAllyName} (${targetAllyHearts}/${targetAllyMaxHearts} ♥).`
                              : `Send +${coopCampfire.allyHealAmount} ♥ to ${targetAllyName} (${targetAllyHearts}/${targetAllyMaxHearts} ♥) and warm yourself +1 ♥.`}
                        </Text>
                      </View>
                    </SpireTactilePressable>
                  </SpireStaggerItem>

                  <SpireStaggerItem index={4} count={5} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                    <SpireTactilePressable
                      testID="spire-campfire-duo-forge-open"
                      disabled={forgeable.length === 0 || !targetAllyConnected}
                      onPress={() => { sfx('click'); setSubMode('duo_forge'); }}
                      style={[
                        st.optCard,
                        st.optCardDuoForge,
                        (forgeable.length === 0 || !targetAllyConnected) && { opacity: 0.45 },
                      ]}
                    >
                      <NineSlicePlate
                        source={NB3_HUB_ASSETS.cardCream}
                        slice={NB3_HUB_SLICES.cardCream.slice}
                        edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
                      />
                      <View style={[st.optIcon, { backgroundColor: PAPER.lavenderBanner, borderColor: '#7C3AED' }]}>
                        <Icon name="lorc/anvil" size={26} color="#6D28D9" />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={st.optTitle}>
                          {allMaxedForStarforge ? `Duo Starforge (${targetAllyName})` : `Duo Forge (${targetAllyName})`}
                        </Text>
                        <Text style={st.optDesc}>
                          {allMaxedForStarforge
                            ? `Starforge 1 Lv 5 weapon (+1 ★ Mastery) AND send a forge spark to empower ${targetAllyName}'s belt!`
                            : `Upgrade 1 weapon (+1 Level, or Starforge ★ past Lv 5) AND send a forge spark to empower ${targetAllyName}'s belt!`}
                        </Text>
                      </View>
                    </SpireTactilePressable>
                  </SpireStaggerItem>
                </>
              )}
            </View>
          ) : subMode === 'forge' || subMode === 'duo_forge' ? (
            <PaperSurface
              tone="cream"
              stitched
              elevation="md"
              radius={14}
              borderWidth={2}
              borderColor={PAPER.kraftRim}
              contentStyle={st.subCardInner}
            >
              <PaperRibbon
                tone={subMode === 'duo_forge' ? 'purple' : 'gold'}
                size="xs"
                notches="right"
                label={
                  subMode === 'duo_forge'
                    ? `DUO FORGE (+1 LEVEL / ★ + SPARK)`
                    : allMaxedForStarforge
                      ? 'STARFORGE (+1 ★ MASTERY)'
                      : 'FORGE (+1 LEVEL / ★)'
                }
              />
              <Text style={st.secTitle}>
                {subMode === 'duo_forge'
                  ? `DUO FORGE (+1 LEVEL / ★ + SPARK TO ${targetAllyName.toUpperCase()})`
                  : allMaxedForStarforge
                    ? 'CHOOSE A WEAPON TO STARFORGE (+1 ★ MASTERY)'
                    : 'CHOOSE A WEAPON TO FORGE (+1 LEVEL / ★)'}
              </Text>
              <View style={{ gap: 8 }}>
                {forgeable.map((w, i) => {
                  const lv = builds[w.id]?.level ?? 1;
                  const isStarforge = lv >= MAX_WEAPON_LEVEL;
                  const curStacks = run.weaponStarforge?.[w.id] ?? 0;
                  const nextStacks = curStacks + 1;
                  const nextRate = Math.round(Math.pow(1.25, nextStacks) * 100) / 100;
                  const nextLv = Math.min(MAX_WEAPON_LEVEL, lv + 1);
                  const isDuo = subMode === 'duo_forge';
                  const baseW = armoryBaseWeapon(w.id) ?? w;
                  return (
                    <SpireStaggerItem key={w.id} index={i} count={forgeable.length} gapMs={STAGGER.card} distance={8}>
                      <View style={{ gap: 5 }}>
                        <WeaponOfferRow
                          weapon={w}
                          level={lv}
                          subtitle={
                            isStarforge
                              ? `Lv ${MAX_WEAPON_LEVEL} · Starforge ★${curStacks} → ★${nextStacks} (×${nextRate} scaling)`
                              : `Level ${lv} → Level ${nextLv}`
                          }
                          focused={focusedWeapon?.id === w.id}
                          onPress={() => setFocusedForgeId(w.id)}
                          right={
                            <StitchedButton
                              testID={isDuo ? `spire-campfire-duo-forge-${w.id}` : `spire-campfire-forge-${w.id}`}
                              variant="gold"
                              size="sm"
                              label={isDuo ? 'Duo Forge' : isStarforge ? 'Starforge' : 'Forge'}
                              onPress={() => {
                                band.cue('levelUp');
                                setActedMood('victory');
                                setReaction({ type: 'powerup', id: ++reactionSeqRef.current });
                                pulseFire();
                                if (!isStarforge) {
                                  setForgedUpgrade({
                                    weaponId: w.id,
                                    fromLevel: lv,
                                    toLevel: nextLv,
                                    isDuo,
                                  });
                                } else {
                                  setForgedUpgrade(null);
                                }
                                if (isDuo && coopCampfire) {
                                  if (targetAllyId !== undefined) {
                                    coopCampfire.onDuoForge(w.id, targetAllyId);
                                  } else {
                                    coopCampfire.onDuoForge(w.id);
                                  }
                                } else {
                                  onForge(w.id);
                                }
                              }}
                            />
                          }
                        />
                        {!isStarforge && (
                          <WeaponUpgradePreviewStrip
                            weapon={baseW}
                            fromLevel={lv}
                            toLevel={nextLv}
                            compact
                            testID={`spire-campfire-forge-preview-${w.id}`}
                          />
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
                  upgradeToLevel={
                    (builds[focusedWeapon.id]?.level ?? 1) < MAX_WEAPON_LEVEL
                      ? Math.min(MAX_WEAPON_LEVEL, (builds[focusedWeapon.id]?.level ?? 1) + 1)
                      : undefined
                  }
                  evolutionMode="preview"
                  unlockedEvolutionIds={run.unlockedEvolutions}
                  allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
                  evolutionUnlockContext="summit"
                  equippedEvolutionId={equippedEvos[focusedWeapon.id]}
                  beltSynergyIds={beltSynergyAttrSet(run.weapons, focusedWeapon.id)}
                  evolutionLabTier={labTier}
                />
              )}
              <StitchedButton variant="cream" size="sm" label="Back" onPress={() => setSubMode('main')} />
            </PaperSurface>
          ) : (
            <PaperSurface
              tone="cream"
              stitched
              elevation="md"
              radius={14}
              borderWidth={2}
              borderColor={PAPER.kraftRim}
              contentStyle={st.subCardInner}
            >
              <PaperRibbon
                tone="teal"
                size="xs"
                notches="right"
                label={`CHOOSE A ${run.fighter.toUpperCase()} SKILL NODE`}
              />
              <View style={{ gap: 8 }}>
                {availSkills.map((id, i) => (
                  <SpireStaggerItem key={id} index={i} count={availSkills.length} gapMs={STAGGER.card} distance={8}>
                    <SkillNodeRow
                      testID={`spire-campfire-skill-${i}`}
                      nodeId={id}
                      onPress={() => {
                        band.cue('levelUp');
                        setActedMood('victory');
                        setReaction({ type: 'relief', id: ++reactionSeqRef.current });
                        pulseFire();
                        onMeditate(id);
                      }}
                    />
                  </SpireStaggerItem>
                ))}
              </View>
              <StitchedButton variant="cream" size="sm" label="Back" onPress={() => setSubMode('main')} />
            </PaperSurface>
          )}
        </SpireCrossfadeSwap>

        {/* Quick belt inspection & reordering while resting by the campfire */}
        {subMode === 'main' && (
          <SpireBeltBar
            run={run}
            unlockedEvolutionIds={run.unlockedEvolutions}
            onReorder={onReorderWeapon}
            onSelectEvolution={onSelectEvolution}
            title={run.weapons.includes('understudy') ? 'INSPECT & REORDER BELT' : 'INSPECT BELT'}
            compact
            testIDPrefix="spire-campfire-belt"
          />
        )}
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER.walnut, position: 'relative' },
  tableStitch: {
    position: 'absolute',
    top: 6,
    right: 6,
    bottom: 6,
    left: 6,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.14)',
    zIndex: 0,
  },
  body: { padding: 14, gap: 12, maxWidth: 500, width: '100%', alignSelf: 'center', paddingBottom: 32 },
  heroTapeHost: { position: 'relative', paddingTop: 4 },
  heroTapeTL: { position: 'absolute', top: -2, left: 10, zIndex: 10 },
  heroCardInner: { padding: 14 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fireStage: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  fireRing: { position: 'absolute', width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  actionStage: { minHeight: 260 },
  title: { fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: PAPER.cream },
  sub: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.kraftLight },
  options: { gap: 10 },
  optCard: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: PAPER.cream,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    padding: 13,
    ...PAPER_SHADOW.sm,
  },
  optCardRest: { borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  optCardForge: { borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge },
  optCardMeditate: { borderColor: PAPER.teal, borderBottomColor: PAPER.tealDark },
  optCardDuoForge: { borderColor: '#7C3AED', borderBottomColor: '#5B21B6' },
  optCardStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 9,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  optIcon: {
    width: 46,
    height: 46,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optTitle: { fontFamily: DISPLAY_FONT, fontSize: 16.5, fontWeight: '900', color: PAPER.ink },
  optDesc: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 17 },
  outcomeTapeHost: { position: 'relative', paddingTop: 6 },
  outcomeTape: { position: 'absolute', top: 0, alignSelf: 'center', zIndex: 10 },
  outcomeCardInner: { minHeight: 260, justifyContent: 'center', padding: 18, gap: 12 },
  outcomeBadge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: PAPER.goldBanner,
    borderWidth: 2,
    borderColor: PAPER.goldDark,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  outcomeTitle: { fontFamily: DISPLAY_FONT, fontSize: 20, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  outcomeText: { fontFamily: BODY_FONT, fontSize: 14, color: PAPER.ink, textAlign: 'center', lineHeight: 20 },
  subCardInner: { padding: 13, gap: 10 },
  secTitle: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: PAPER.inkMuted },
  allyFireWrap: { alignItems: 'center', gap: 2 },
  allyFireHearts: { fontSize: 11, fontWeight: '900', color: PAPER.goldLight, fontVariant: ['tabular-nums'] },
  duoOptCard: { borderColor: PAPER.teal, borderBottomColor: PAPER.tealDark, backgroundColor: '#F2FAF7' },
  targetPickerCard: { padding: 10, gap: 6 },
  targetPickerLabel: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.7, color: PAPER.teal },
  targetPickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  targetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.cream,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.teal,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  targetPillActive: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  targetPillText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.teal, fontVariant: ['tabular-nums'] },
  targetPillTextActive: { color: '#FFFFFF' },
  coopBannerInner: { justifyContent: 'center', paddingVertical: 5 },
  coopWaitNote: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.tealDark, textAlign: 'center' },
});

export default SpireCampfire;
