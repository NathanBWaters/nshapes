/**
 * Starfall Summit — Campfire Node (Rest / Forge Weapon / Meditate for a real Fighter Skill Tree Node).
 *
 * Reuses `WeaponExplainer.tsx` and shared `WeaponOfferRow` / `SkillNodeRow`.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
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
import { Btn, DARK, Eyebrow, INK, TONE } from '@/adventure/components/ui';
import { band, sfx } from '@/audio';
import { SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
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
  useAutoSpotlight({
    tourId: 'spire_campfire_intro',
    speaker: run.fighter,
    enabled: !campfire.resolved && subMode === 'main' && !coopCampfire,
    delayMs: 420,
    dismissOnUnmount: true,
  });

  return (
    <View style={st.root} testID="spire-campfire">
      <ScrollView ref={campfireScrollRef} contentContainerStyle={st.body}>
        <SpireStaggerItem index={0} count={1} distance={14} hero style={st.heroCard}>
          <View style={st.heroRow}>
            <FighterAvatar
              character={run.fighter}
              size={56}
              health={run.hearts}
              maxHealth={run.maxHearts}
              mood={campfire.resolved ? 'victory' : actedMood}
              reaction={reaction}
            />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Eyebrow text="CAMPFIRE" color="#FED7AA" />
              <Text style={st.title}>Crackling Embers</Text>
              <Text style={st.sub}>Take one action before ascending the Summit.</Text>
            </View>
            <View style={st.fireStage}>
              <Animated.View pointerEvents="none" style={[st.fireRing, ringAnim]}>
                <Svg width={56} height={56} viewBox="0 0 56 56">
                  <Circle cx="28" cy="28" r="22" fill="none" stroke="#F97316" strokeWidth="3.5" />
                  <Circle cx="28" cy="28" r="18" fill="none" stroke={COLORS.actionYellow} strokeWidth="2" />
                </Svg>
              </Animated.View>
              <Animated.View style={fireAnim}>
                <Icon name="lorc/campfire" size={38} color="#F97316" />
              </Animated.View>
            </View>
            {coopCampfire && (
              <View style={st.allyFireWrap} testID="spire-campfire-ally-avatar">
                <FighterAvatar
                  character={targetAllyFighter!}
                  size={48}
                  health={targetAllyHearts}
                  maxHealth={targetAllyMaxHearts}
                  mood={coopCampfire.allyReady ? 'victory' : 'idle'}
                />
                <Text style={st.allyFireHearts}>
                  ♥ {targetAllyHearts}/{targetAllyMaxHearts}
                </Text>
              </View>
            )}
          </View>
        </SpireStaggerItem>

        <SpireCrossfadeSwap swapKey={swapKey} style={st.actionStage}>
          {campfire.resolved ? (
            <View style={st.outcomeCard} testID="spire-campfire-outcome">
              <View style={st.outcomeBadge}>
                <Icon name="lorc/campfire" size={26} color="#EA580C" />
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
                <Text style={st.coopWaitNote} testID="spire-campfire-coop-status">
                  {coopCampfire.localReady && !coopCampfire.allyReady
                    ? (coopCampfire.totalPlayers ?? 2) > 2
                      ? `Waiting for ${coopCampfire.allyName} (${coopCampfire.readyCount ?? 1}/${coopCampfire.totalPlayers} ready)…`
                      : `Waiting for ${coopCampfire.allyName} by the fire…`
                    : (coopCampfire.totalPlayers ?? 2) > 2
                      ? 'All allies ready ✓'
                      : `${coopCampfire.allyName} is ready ✓`}
                </Text>
              )}
              <Btn
                testID="spire-campfire-leave"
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
                  style={[st.optCard, { borderColor: '#DC2626' }]}
                >
                  <View style={[st.optIcon, { backgroundColor: '#FEE2E2' }]}>
                    <Icon name="lorc/shining-heart" size={26} color="#DC2626" />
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
                  style={[st.optCard, { borderColor: '#D97706' }, forgeable.length === 0 && { opacity: 0.45 }]}
                >
                  <View style={[st.optIcon, { backgroundColor: '#FEF3C7' }]}>
                    <Icon name="lorc/anvil" size={26} color="#B45309" />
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
                  style={[st.optCard, { borderColor: TONE.upside }, availSkills.length === 0 && { opacity: 0.45 }]}
                >
                  <View style={[st.optIcon, { backgroundColor: '#CCFBF1' }]}>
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
                    <View style={st.targetPickerCard} testID="spire-campfire-targets">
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
                    </View>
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
                      <View style={[st.optIcon, { backgroundColor: '#CCFBF1', borderColor: '#0F766E' }]}>
                        <Icon name="delapouite/present" size={26} color="#0F766E" />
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
                        { borderColor: '#7C3AED' },
                        (forgeable.length === 0 || !targetAllyConnected) && { opacity: 0.45 },
                      ]}
                    >
                      <View style={[st.optIcon, { backgroundColor: '#F5F3FF', borderColor: '#7C3AED' }]}>
                        <Icon name="lorc/anvil" size={26} color="#7C3AED" />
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
            <View style={st.subCard}>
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
                            <Btn
                              testID={isDuo ? `spire-campfire-duo-forge-${w.id}` : `spire-campfire-forge-${w.id}`}
                              small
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
              <Btn small variant="secondary" label="Back" onPress={() => setSubMode('main')} />
            </View>
          ) : (
            <View style={st.subCard}>
              <Text style={st.secTitle}>CHOOSE A {run.fighter.toUpperCase()} SKILL NODE</Text>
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
              <Btn small variant="secondary" label="Back" onPress={() => setSubMode('main')} />
            </View>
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
  root: { flex: 1, backgroundColor: '#2B2118' },
  body: { padding: 14, gap: 12, maxWidth: 500, width: '100%', alignSelf: 'center', paddingBottom: 32 },
  heroCard: { backgroundColor: DARK.panel, borderRadius: 14, borderWidth: 1.5, borderColor: 'rgba(249, 115, 22, 0.55)', padding: 14 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fireStage: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  fireRing: { position: 'absolute', width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  actionStage: { minHeight: 260 },
  title: { fontSize: 19, fontWeight: '900', color: DARK.text },
  sub: { fontSize: 12, color: DARK.muted },
  options: { gap: 10 },
  optCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.canvasWhite, borderRadius: 14, borderWidth: 2, borderBottomWidth: 4, padding: 12 },
  optIcon: { width: 46, height: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  optTitle: { fontSize: 16.5, fontWeight: '900', color: INK },
  optDesc: { fontSize: 12, color: INK, opacity: 0.85, lineHeight: 17 },
  outcomeCard: { minHeight: 260, justifyContent: 'center', backgroundColor: COLORS.canvasWhite, borderRadius: 14, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, padding: 18, gap: 12 },
  outcomeBadge: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#FFEDD5', alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  outcomeTitle: { fontSize: 20, fontWeight: '900', color: INK, textAlign: 'center' },
  outcomeText: { fontSize: 14, color: INK, textAlign: 'center', lineHeight: 20 },
  subCard: { backgroundColor: COLORS.canvasWhite, borderRadius: 14, borderWidth: 1.5, borderBottomWidth: 3, borderColor: INK, padding: 12, gap: 10 },
  secTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 1.2, color: TONE.spent },
  allyFireWrap: { alignItems: 'center', gap: 2 },
  allyFireHearts: { fontSize: 11, fontWeight: '900', color: '#FED7AA', fontVariant: ['tabular-nums'] },
  duoOptCard: { borderColor: '#0F766E', backgroundColor: '#F0FDFA' },
  targetPickerCard: { backgroundColor: '#F0FDFA', borderRadius: 10, padding: 10, gap: 6 },
  targetPickerLabel: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.7, color: '#0F766E' },
  targetPickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  targetPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.canvasWhite, borderRadius: 999, borderWidth: 1.5, borderColor: '#0F766E', paddingHorizontal: 8, paddingVertical: 4 },
  targetPillActive: { backgroundColor: '#0F766E', borderColor: INK },
  targetPillText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#0F766E', fontVariant: ['tabular-nums'] },
  targetPillTextActive: { color: COLORS.canvasWhite },
  coopWaitNote: { fontSize: 12, fontWeight: '900', color: '#0F766E', textAlign: 'center' },
});

export default SpireCampfire;
