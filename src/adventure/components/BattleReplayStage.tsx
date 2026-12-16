/**
 * Single Unified Real-Game Battle Replay Stage (`BattleReplayStage`).
 * Shared by `HighlightStageModal`, `SpectatorReplayModal`, and `HighlightReelModal`.
 * Mirrors the exact 4-band live gameplay HUD (`AdventureRun` + `BattleHudShared`) + `FxStage`.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { BoardLinkTethers, CHAIN_GANG_TETHER_COLOR, LINK_CIRCUIT_PALETTE } from '@/components/BoardLinkTethers';
import { groupConnectionComponents } from '@/utils/connectionUtils';
import type { BoardConnection, Card as CardType, CharacterName, Weapon } from '@/types';
import Card, { CardBoardProvider, type CardBoardOverlay } from '@/components/Card';
import Icon, { type IconName } from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import { RollingNumber } from '@/components/RollingNumber';
import { EnemyAvatar } from '@/components/enemies';
import type { EnemyAvatarReactionEvent } from '@/components/enemies/EnemyAvatar';
import { FighterAvatar } from '@/components/fighters';
import type { FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import { FighterBuildAura, deriveBuildTheme } from '@/components/fighters/FighterBuildAura';
import { createEmptyLoadout } from '@/rig/wardrobeStore';
import type { WardrobeLoadout } from '@/rig/types';
import { useAppActive } from '@/hooks/useAppActive';
import { COLORS, PAPER } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { formatCardTraitValue, formatChallengeText, useColorblind } from '@/utils/cardColors';
import { MS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getAdjacentIndices } from '@/utils/weaponEffects';
import { getBiome } from '../data/biomes';
import { isCardSticky } from '../engine/cardPredicates';
import { challengeProgress, evaluateChallenge } from '../engine/challenges';
import { dimensionStepMultiplier, effectiveDimensions } from '../engine/dimensions';
import { pendulumHalfSlots } from '../engine/gear';
import { boardHasCounterSet } from '../engine/parry';
import { canMatchLockedCurse } from '../engine/sets';
import { activeEnemyCounters } from '../engine/run';
import type { BiomeId, PassiveId, RunState, SetIgnition } from '../types';
import { Anchor, FxStage, GearBelt, MultiplierIgnition, fxMs, type useAnchors, type useFightFx } from '../fx';
import { buildAllLiveEvolutions } from '../ui/evolutionViewModel';
import { battleHudStyles, CompactChallengePill, Hearts, HpBar, MovesLeftBadge } from './BattleHudShared';
import { BoardSlotOverlay, EvolutionGlow, SurgeBar, SurgeGlow } from './BoardOverlays';
import { buildBeltLiveBadges, GearChips, gearModifiers, hasTrickGearChips } from './GearChips';
import ParryIntentBar from './ParryIntentBar';
import { PassiveChip, comboWindowMs } from './PassiveChips';
import StageBackdrop from './StageBackdrop';
import { INK, TONE } from './ui';
import { bs } from './battleShared';

const EMPTY_WARDROBE_LOADOUT: WardrobeLoadout = createEmptyLoadout();
const EMPTY_CONNECTIONS: readonly BoardConnection[] = [];
const WIDE_STAGE_PASSIVES = new Set<PassiveId>(['four_four_pocket']);
const noop = () => {};

export interface ReplayStageHighlightBadge { badge: string; damage: number; clipLabel?: string; isClincher?: boolean }

export interface BattleReplayStageProps {
  anchors: ReturnType<typeof useAnchors>;
  fx: ReturnType<typeof useFightFx>;
  stageRef?: React.RefObject<View | null>;
  fighter: CharacterName;
  loadoutOverride?: WardrobeLoadout | null;
  fighterReaction?: FighterAvatarReactionEvent | null;
  foeName: string;
  foeIcon: IconName;
  foeTier?: 1 | 2 | 3 | 4;
  enemyReaction?: EnemyAvatarReactionEvent | null;
  biomeId?: BiomeId;
  foeHpBefore: number;
  foeHpAfter: number;
  foeMaxHp: number;
  weapons: Weapon[];
  weaponEvolutions?: RunState['weaponEvolutions'];
  boardCards: readonly CardType[];
  emptiedCardIds?: ReadonlySet<string> | null;
  connections?: readonly BoardConnection[];
  slotBonus?: readonly number[];
  surgeActive?: boolean;
  selectedSlots?: readonly number[];
  ignition?: SetIgnition | null;
  previewRun?: RunState;
  clockText?: string | null;
  highlightBadge?: ReplayStageHighlightBadge | null;
  animateAvatars?: boolean;
  cardsPaused?: boolean;
  reducedMotion?: boolean;
  effects?: boolean;
  shakeStyle?: StyleProp<ViewStyle>;
  compact?: boolean;
  playNonce?: number;
  leadLandSeq?: number;
  onInspectWeapon?: (weapon: Weapon) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const BattleReplayStage: React.FC<BattleReplayStageProps> = ({
  anchors, fx, stageRef, fighter, loadoutOverride, fighterReaction = null, foeName, foeIcon, foeTier = 1,
  enemyReaction = null, biomeId, foeHpBefore, foeHpAfter, foeMaxHp, weapons, weaponEvolutions, boardCards,
  emptiedCardIds = null, connections, slotBonus, surgeActive, selectedSlots, ignition, previewRun, clockText,
  highlightBadge, animateAvatars = false, cardsPaused = false, reducedMotion = false, effects = true,
  shakeStyle, compact = false, playNonce = 0, leadLandSeq = 0, onInspectWeapon, style, testID = 'battle-replay-stage',
}) => {
  const appActive = useAppActive();
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const [stageSize, setStageSize] = useState({ w: compact ? 360 : 356, h: compact ? 600 : 540 });
  const [boardSize, setBoardSize] = useState({ w: 0, h: 0 });

  const safeMaxHp = Math.max(1, foeMaxHp);
  const resolvedBiomeId: BiomeId = biomeId ?? previewRun?.level?.biome ?? 'meadow';
  const biome = getBiome(resolvedBiomeId);
  const cards = boardCards.slice(0, 18);
  const rowCount = Math.max(2, Math.min(6, Math.ceil(cards.length / 3)));
  const isCompactGrid = cards.length <= 9;
  const compactBoardRows = rowCount >= 5;

  const selectedSlotSet = useMemo(() => (selectedSlots?.length ? new Set(selectedSlots) : null), [selectedSlots]);
  const liveEvos = useMemo(() => (weaponEvolutions ? buildAllLiveEvolutions(weaponEvolutions, { colorblind }) : []), [weaponEvolutions, colorblind]);
  const activeEvoCount = useMemo(() => (weaponEvolutions ? weaponEvolutions.filter(e => e.phase === 'active').length : 0), [weaponEvolutions]);
  const buildTheme = useMemo(() => deriveBuildTheme(weapons.map(w => w.id), activeEvoCount), [weapons, activeEvoCount]);

  const effectiveConnections = connections ?? previewRun?.connections ?? EMPTY_CONNECTIONS;
  const replayLinkVisuals = useMemo(() => {
    const colorBySlot = new Map<number, string>();
    const previewedSlots = new Set<number>();
    if (effectiveConnections.length === 0) return { colorBySlot, previewedSlots };
    const { componentBySlot } = groupConnectionComponents(effectiveConnections);
    const activeComps = new Set<number>();
    if (selectedSlotSet) {
      for (const s of selectedSlotSet) {
        const comp = componentBySlot.get(s);
        if (comp !== undefined) activeComps.add(comp);
      }
    }
    const chainSlots = new Set<number>();
    for (const c of effectiveConnections) {
      const a = cards[c.positionA];
      const b = cards[c.positionB];
      if (a?.shackle && b?.shackle && a.shackle === b.id && b.shackle === a.id) {
        chainSlots.add(c.positionA);
        chainSlots.add(c.positionB);
      }
    }
    for (const [slot, comp] of componentBySlot.entries()) {
      colorBySlot.set(slot, chainSlots.has(slot) ? CHAIN_GANG_TETHER_COLOR : LINK_CIRCUIT_PALETTE[comp % LINK_CIRCUIT_PALETTE.length]);
      if (activeComps.has(comp) && !(selectedSlotSet?.has(slot))) {
        previewedSlots.add(slot);
      }
    }
    return { colorBySlot, previewedSlots };
  }, [effectiveConnections, cards, selectedSlotSet]);
  const effectiveSlotBonus = slotBonus ?? previewRun?.slotBonus;
  const effectiveSurgeActive = Boolean(surgeActive ?? previewRun?.surge?.active);
  const selfShadingActive = Boolean(previewRun?.shadingOverrideUntilMs && previewRun.shadingOverrideUntilMs > (previewRun.elapsedMs ?? 0));
  const selfShadingSecs = selfShadingActive && previewRun?.shadingOverrideUntilMs ? Math.max(1, Math.ceil((previewRun.shadingOverrideUntilMs - previewRun.elapsedMs) / 1000)) : 0;

  const turtleSpotOverlay = useMemo(() => {
    const slot = previewRun?.passive.turtleSlot ?? null;
    if (!previewRun || slot === null || slot < 0 || slot >= cards.length) return null;
    return {
      slot,
      damage: previewRun.passive.turtleSpotDamage,
      misses: previewRun.passive.turtleSpotMisses,
      maxMisses: 3,
    };
  }, [previewRun, cards.length]);

  const hasSlotOverlay = useMemo(
    () => Boolean(turtleSpotOverlay) || Boolean(effectiveSlotBonus?.some(b => b > 0)) || cards.some(c => !c.isDud && !c.isFaceDown && isCardSticky(c)),
    [turtleSpotOverlay, effectiveSlotBonus, cards],
  );
  const totalSlotBonus = useMemo(() => (effectiveSlotBonus ?? []).reduce((sum, v) => sum + (v > 0 ? v : 0), 0), [effectiveSlotBonus]);
  const gearMods = useMemo(() => (previewRun ? gearModifiers(previewRun) : null), [previewRun]);
  const beltLiveBadges = useMemo(() => (previewRun && gearMods ? buildBeltLiveBadges(previewRun, gearMods) : undefined), [previewRun, gearMods]);
  const enemyCounters = useMemo(
    () => (previewRun ? activeEnemyCounters({ foe: previewRun.foe, stats: previewRun.stats, baseChances: previewRun.baseChances }) : undefined),
    [previewRun],
  );

  const cardBoardOverlay = useMemo<CardBoardOverlay>(() => {
    if (!previewRun || !gearMods) return {};
    let mirrorCardIds: Set<string> | undefined;
    if ((gearMods.mirrorDamage ?? 0) > 0 && previewRun.gear.lastSetSlots.length > 0) {
      const slots = [previewRun.gear.lastSetSlots, ...previewRun.gear.mirrorMemory.slice(0, Math.round(gearMods.mirrorDepth ?? 0))].flat();
      const ids = new Set<string>();
      for (const idx of slots) {
        if (cards[idx]?.id) ids.add(cards[idx].id);
        if (gearMods.mirrorSymmetricAxis) {
          const symId = cards[Math.floor(idx / 3) * 3 + (2 - (idx % 3))]?.id;
          if (symId) ids.add(symId);
        }
      }
      if (ids.size > 0) mirrorCardIds = ids;
    }
    let tightropeCardIds: Set<string> | undefined;
    if ((gearMods.tightropeDamage ?? 0) > 0 && previewRun.gear.lastSetSlots.length > 0) {
      const ids = new Set<string>();
      for (const idx of previewRun.gear.lastSetSlots) {
        if (cards[idx]?.id) ids.add(cards[idx].id);
        for (const adj of getAdjacentIndices(idx, cards.length)) if (cards[adj]?.id) ids.add(cards[adj].id);
      }
      if (ids.size > 0) tightropeCardIds = ids;
    }
    let bingoStampedCardIds: Set<string> | undefined;
    if ((gearMods.bingoDamage ?? 0) > 0 && previewRun.gear.bingoStamps?.length) {
      const ids = new Set<string>();
      for (const idx of previewRun.gear.bingoStamps) if (cards[idx]?.id) ids.add(cards[idx].id);
      if (ids.size > 0) bingoStampedCardIds = ids;
    }
    let pendulumTargetCardIds: Set<string> | undefined;
    if ((gearMods.pendulumDamage ?? 0) > 0 && previewRun.gear.pendulumSide) {
      const ids = new Set<string>();
      for (const idx of pendulumHalfSlots(previewRun.gear.pendulumSide, cards.length)) if (cards[idx]?.id) ids.add(cards[idx].id);
      if (ids.size > 0) pendulumTargetCardIds = ids;
    }
    const potatoAtMs = cards.some(c => !!c.hot) && previewRun.gear.potatoAtMs > 0 ? previewRun.gear.potatoAtMs : undefined;
    return { mirrorCardIds, tightropeCardIds, bingoStampedCardIds, pendulumTargetCardIds, potatoAtMs, backgroundAttributeActive: previewRun.attributes.includes('background'), bounty: previewRun.gear.bounty };
  }, [previewRun, gearMods, cards]);

  const gambleClockMs = previewRun ? Math.floor(previewRun.elapsedMs / 500) * 500 : null;
  const isBoss = Boolean(previewRun?.level?.isBoss || foeTier >= 4);
  const isElite = Boolean(!isBoss && (previewRun?.level?.branchOf || foeTier === 3));
  const hasHearts = previewRun?.hearts != null && previewRun?.maxHearts != null && previewRun.maxHearts > 0;
  const fighterHealth = hasHearts ? previewRun!.hearts! : 3;
  const fighterMaxHealth = hasHearts ? previewRun!.maxHearts! : 3;
  const totalOvershields = (previewRun?.shields ?? 0) + (previewRun?.waveShields ?? 0);

  const stageH = compactBoardRows ? 48 : rowCount === 4 ? 58 : 74;
  const compactStage = stageH < 94;
  const fighterSize = Math.round(Math.max(40, Math.min(isBoss ? 44 : 50, stageH - 6)));
  const baseFoeSize = Math.round(Math.max(40, Math.min(50, stageH - 6)));
  const foeSize = isBoss ? Math.max(Math.ceil(fighterSize * 1.4), Math.round(Math.min(62, stageH + 8))) : isElite ? Math.max(Math.ceil(fighterSize * 1.2), baseFoeSize) : baseFoeSize;
  const resolvedLoadoutOverride = loadoutOverride === null ? EMPTY_WARDROBE_LOADOUT : loadoutOverride;
  const isKo = foeHpAfter <= 0;
  const isAnimating = animateAvatars && appActive && !reducedMotion;

  const stageHeroPassives = useMemo(() => (previewRun?.passives ?? []).filter(id => !WIDE_STAGE_PASSIVES.has(id)), [previewRun?.passives]);
  const overflowPassives = useMemo(() => (previewRun?.passives ?? []).filter(id => WIDE_STAGE_PASSIVES.has(id)), [previewRun?.passives]);
  const showCoins = Boolean(previewRun && previewRun.coins > 0);
  const secondsLeft = previewRun?.timeLeft != null ? Math.ceil(previewRun.timeLeft) : null;
  const movesLeft = previewRun?.movesLeft ?? null;
  const waveCount = previewRun?.level?.foes?.length ?? 1;

  const challengeInfo = useMemo(() => {
    if (!previewRun || previewRun.level.id === 'preview' || previewRun.level.id === '1-1' || previewRun.level.rules.sandbox) return null;
    const sr = previewRun.level.starRule;
    return sr?.kind === 'goals' ? evaluateChallenge(previewRun, sr.star3) : challengeProgress(previewRun);
  }, [previewRun]);

  const comboLive = Boolean(previewRun && previewRun.combo > 1 && previewRun.elapsedMs - previewRun.lastMatchAtMs <= comboWindowMs(previewRun));
  const purityLive = Boolean(previewRun && previewRun.features.has('purity') && previewRun.purityChain > 0 && previewRun.lastDiffCount < previewRun.attributes.length);
  const hasAnySynergyItems = Boolean(previewRun && (purityLive || previewRun.simplified || previewRun.doubleNext > 0 || previewRun.nextSetMultiplier > 1 || selfShadingActive || totalSlotBonus > 0 || (gearMods && hasTrickGearChips(gearMods))));
  const parryCounterAvailable = useMemo(
    () =>
      !previewRun?.parry || previewRun.parry.phase !== 'windup' || previewRun.parry.spec.counter.kind === 'any'
        ? true
        : boardHasCounterSet(
            cards,
            previewRun.attributes,
            previewRun.parry.spec.counter,
            undefined,
            canMatchLockedCurse(previewRun)
          ),
    [previewRun, cards],
  );

  const hasSurge = Boolean(previewRun?.surge);
  const showScoreBar = Boolean(ignition || previewRun);
  const hpDrainFrom = Math.round(foeHpBefore) !== Math.round(foeHpAfter) ? Math.max(0, foeHpBefore) : undefined;

  const ignitionEl = showScoreBar ? (
    <MultiplierIgnition ignition={ignition ?? previewRun?.lastSetIgnition ?? null} run={previewRun} enabled={effects && !reducedMotion} wide={false} compact landSeq={leadLandSeq} />
  ) : null;
  const parryEl = previewRun?.parry ? (
    <View style={st.counterTrayWrap}>
      <Anchor name="counterBar" style={st.counterTrayAnchor}>
        <ParryIntentBar parry={previewRun.parry} active={isAnimating} counterAvailable={parryCounterAvailable} compact={compact} effects={effects} onTraySettled={anchors.measure} />
      </Anchor>
    </View>
  ) : null;
  const surgeStepMult = previewRun?.surge
    ? previewRun.surge.active
      ? dimensionStepMultiplier(
          previewRun.surge.surgeTrait
            ? effectiveDimensions({ attributes: previewRun.attributes.filter(a => a !== previewRun.surge!.surgeTrait), simplified: previewRun.simplified })
            : Math.max(1, effectiveDimensions(previewRun) - 1),
          effectiveDimensions(previewRun)
        )
      : dimensionStepMultiplier(effectiveDimensions(previewRun), effectiveDimensions(previewRun) + 1)
    : 4;
  const surgeEl = previewRun?.surge ? (
    <SurgeBar surge={previewRun.surge} active={isAnimating} stepMultiplier={surgeStepMult} compact effects={effects} />
  ) : null;

  const content = (
    <>
      <View ref={anchors.rootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />

      <View style={st.hudShell}>
        <View style={[st.hudBandTop, compactBoardRows && st.hudBandTopCompact]}>
          <PaperTextureLayer tone="cream" opacity={0.34} />
          <View style={battleHudStyles.hudTop}>
            <View style={[bs.flex1, { gap: 2 }]}>
              <View style={battleHudStyles.foeNameRow}>
                <View style={battleHudStyles.foeNameGroup}>
                  <Text style={[battleHudStyles.foeName, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>{foeName}</Text>
                  {isBoss && <Text style={battleHudStyles.bossTag}>BOSS</Text>}
                  {waveCount > 1 && <Text style={battleHudStyles.wave}>W{(previewRun?.wave ?? 0) + 1}/{waveCount}</Text>}
                </View>
                <View style={battleHudStyles.hudTopRight}>
                  {highlightBadge ? (
                    <View style={st.highlightTopGroup} testID="replay-stage-highlight-badge">
                      <View style={[st.badgePill, highlightBadge.isClincher && st.badgePillClincher]}>
                        <Icon name={highlightBadge.isClincher ? 'lorc/crown' : 'lorc/bright-explosion'} size={11} color={highlightBadge.isClincher ? COLORS.actionYellow : INK} noShadow />
                        <Text style={[st.badgePillText, highlightBadge.isClincher && st.badgePillTextClincher]} numberOfLines={1}>{highlightBadge.badge}</Text>
                      </View>
                      <View style={st.dmgBadge}><Text style={st.dmgBadgeText} numberOfLines={1}>{Math.round(highlightBadge.damage)} DMG</Text></View>
                    </View>
                  ) : challengeInfo ? (
                    <CompactChallengePill text={formatChallengeText(challengeInfo.text, colorblind)} met={challengeInfo.met} failed={challengeInfo.failed} isPreservation={challengeInfo.isPreservation} noBottomBleed={false} />
                  ) : null}
                  {movesLeft !== null && <Anchor name="clock"><MovesLeftBadge movesLeft={movesLeft} effects={effects} compact active={isAnimating} /></Anchor>}
                  {secondsLeft !== null ? (
                    <Anchor name="clock">
                      <View testID="run-clock" style={[battleHudStyles.topClockPill, secondsLeft <= 10 && battleHudStyles.statWarn]}>
                        <Icon name="lorc/stopwatch" size={12} color={secondsLeft <= 10 ? '#B91C1C' : INK} />
                        <Text style={[battleHudStyles.topClockText, secondsLeft <= 10 && battleHudStyles.topClockTextWarn]}>{secondsLeft}s</Text>
                      </View>
                    </Anchor>
                  ) : clockText ? (
                    <Anchor name="clock">
                      <View testID="run-clock" style={battleHudStyles.topClockPill}>
                        <Icon name="lorc/stopwatch" size={11} color={INK} />
                        <Text style={battleHudStyles.topClockText}>{clockText}</Text>
                      </View>
                    </Anchor>
                  ) : null}
                </View>
              </View>
              <HpBar hp={Math.max(0, foeHpAfter)} max={safeMaxHp} isBoss={isBoss} fromHp={hpDrainFrom} playNonce={playNonce} reduced={reducedMotion} />
            </View>
          </View>
        </View>

        <View style={st.hudStageRow}>
          <View style={st.hudStageGutter} />
          <View testID="run-stage" style={[battleHudStyles.stage, compactStage && battleHudStyles.stageCompact, bs.flex1, { height: stageH, backgroundColor: biome.colors.sky }]}>
            <View pointerEvents="none" style={battleHudStyles.stageClip}>
              <StageBackdrop biomeId={resolvedBiomeId} skyColor={biome.colors.sky} groundColor={biome.colors.ground} inkColor={biome.colors.ink} compact={compactStage} />
            </View>
            <View style={battleHudStyles.stageFloor}>
              <View style={[battleHudStyles.stageSide, battleHudStyles.stageSideCompact]}>
                <Anchor name="fighter">
                  <View style={{ position: 'relative', width: fighterSize, height: fighterSize }}>
                    <FighterBuildAura theme={buildTheme} size={fighterSize} quiet={!effects || reducedMotion || !animateAvatars} testID="replay-stage-fighter-aura" />
                    <FighterAvatar
                      character={fighter} size={fighterSize} health={fighterHealth} maxHealth={fighterMaxHealth}
                      mood={isKo ? 'victory' : 'anticipation'} reaction={fighterReaction}
                      isParryWindow={previewRun?.parry?.phase === 'windup'} hasShield={totalOvershields > 0}
                      loadoutOverride={resolvedLoadoutOverride} animate={isAnimating} quiet={!effects || reducedMotion}
                    />
                  </View>
                </Anchor>
                {(hasHearts || stageHeroPassives.length > 0 || totalOvershields > 0) && (
                  <View style={battleHudStyles.heroStageMeta}>
                    {hasHearts && <Anchor name="hearts"><Hearts hearts={previewRun!.hearts!} max={previewRun!.maxHearts!} compact={compactStage} showYouLabel={false} inlineCompact={false} /></Anchor>}
                    {(stageHeroPassives.length > 0 || totalOvershields > 0) && (
                      <View style={battleHudStyles.heroStageChips}>
                        {stageHeroPassives.map(id => (
                          <Anchor key={id} name={`passive:${id}`}>
                            <PassiveChip id={id} run={previewRun!} active={isAnimating} effects={effects} collapseIdle noBottomBleed />
                          </Anchor>
                        ))}
                        {totalOvershields > 0 && (
                          <View style={[battleHudStyles.stageMicroChip, battleHudStyles.shieldChip]}>
                            <Icon name="lorc/checked-shield" size={12} color="#1D4ED8" />
                            <Text style={[battleHudStyles.statText, battleHudStyles.shieldChipText]}>{totalOvershields}</Text>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                )}
              </View>

              <View style={[battleHudStyles.stageMiddle, compactStage && battleHudStyles.stageMiddleCompact]}>
                {comboLive && previewRun && (
                  <View style={battleHudStyles.counters}>
                    <Anchor name="combo"><View style={battleHudStyles.comboPill}><Text style={battleHudStyles.comboText}>×{previewRun.combo}</Text></View></Anchor>
                  </View>
                )}
              </View>

              <Anchor name="foe" skipFoeJump>
                <View style={battleHudStyles.foeStageWrap}>
                  {isBoss && <View pointerEvents="none" style={[battleHudStyles.bossShadowHalo, { width: Math.round(foeSize * 0.88), height: Math.max(9, Math.round(foeSize * 0.16)), borderRadius: Math.round(foeSize * 0.44) }]} />}
                  <EnemyAvatar
                    enemy={{ name: foeName, icon: foeIcon, tier: foeTier }} size={foeSize} hp={Math.max(0, foeHpAfter)} maxHp={safeMaxHp}
                    mood={isKo ? 'cornered' : 'idle'} variant="full" reaction={enemyReaction} lastHitDamage={enemyReaction?.damage ?? null}
                    hitReactionNonce={enemyReaction && (enemyReaction.type === 'pain' || enemyReaction.type === 'crit_pain') ? enemyReaction.id : 0}
                    hitTier={enemyReaction?.hitTier} hitKind={enemyReaction?.hitKind} facing="left" hideImpactStars
                    animate={isAnimating} quiet={!effects || reducedMotion} lightweight={!animateAvatars && !enemyReaction}
                  />
                </View>
              </Anchor>
            </View>
          </View>
          <View style={st.hudStageGutter} />
        </View>

        <View style={[st.hudBandBottom, compactBoardRows && st.hudBandBottomCompact]}>
          <PaperTextureLayer tone="cream" opacity={0.34} />
          {(weapons.length > 0 || showCoins) && (
            <View style={battleHudStyles.actionDockRow}>
              {weapons.length > 0 ? (
                <View style={{ flexShrink: 1 }}>
                  <GearBelt
                    weapons={weapons} evolutions={liveEvos} growth={previewRun?.growth} liveBadges={beltLiveBadges} ignition={ignition ?? previewRun?.lastSetIgnition}
                    counters={enemyCounters} active={isAnimating} effects={effects} reduced={reducedMotion || !effects}
                    width={Math.max(240, stageSize.w)} reservedRightPx={showCoins ? 48 : 0} noBottomBleed onInspect={onInspectWeapon ?? noop}
                  />
                </View>
              ) : <View style={{ flex: 1 }} />}
              {showCoins && previewRun && (
                <View style={battleHudStyles.actionDockRight}>
                  <Anchor name="coins">
                    <View style={battleHudStyles.coinChipQuiet}>
                      <Icon name="lorc/crown-coin" size={13} color="#D97706" />
                      <RollingNumber value={previewRun.coins} durationMs={fxMs(MS.quick)} popOnChange={effects && !reducedMotion} style={battleHudStyles.coinChipText} />
                    </View>
                  </Anchor>
                </View>
              )}
            </View>
          )}

          {(overflowPassives.length > 0 || hasAnySynergyItems) && previewRun && (
            <View style={battleHudStyles.synergyRow}>
              {overflowPassives.map(id => (
                <Anchor key={id} name={`passive:${id}`}><PassiveChip id={id} run={previewRun} active={isAnimating} effects={effects} collapseIdle noBottomBleed /></Anchor>
              ))}
              {gearMods && (
                <GearChips run={previewRun} mods={gearMods} noBottomBleed onInspectWeapon={onInspectWeapon ? id => { const w = weapons.find(x => x.id === id); if (w) onInspectWeapon(w); } : undefined} />
              )}
              {purityLive && (
                <View style={[battleHudStyles.purityChip, previewRun.purityChain >= 2 && battleHudStyles.purityChipHot]}>
                  <Icon name="lorc/lightning-branches" size={12} color={previewRun.purityChain >= 2 ? TONE.upside : INK} />
                  <Text style={battleHudStyles.purityChipText} numberOfLines={1}>Purity ×{Math.max(1, previewRun.purityChain)}</Text>
                </View>
              )}
              {previewRun.doubleNext > 0 && (
                <View style={[battleHudStyles.purityChip, battleHudStyles.purityChipHot]}>
                  <Text style={battleHudStyles.purityChipText}>NEXT ×2{previewRun.doubleNext > 1 ? ` (${previewRun.doubleNext})` : ''}</Text>
                </View>
              )}
              {previewRun.nextSetMultiplier > 1 && (
                <View style={[battleHudStyles.purityChip, { backgroundColor: '#FFE8CC', borderColor: COLORS.impactOrange }]}>
                  <Text style={battleHudStyles.purityChipText}>MATCH ×{previewRun.nextSetMultiplier}</Text>
                </View>
              )}
              {selfShadingActive && (
                <View style={battleHudStyles.shadingOverrideChip}>
                  <Icon name="lorc/layered-armor" size={11} color="#5B21B6" noShadow />
                  <Text style={battleHudStyles.shadingOverrideText} numberOfLines={1}>Shading ON · {selfShadingSecs}s</Text>
                </View>
              )}
              {totalSlotBonus > 0 && (
                <View style={battleHudStyles.slotPowerHudChip}>
                  <Icon name="lorc/anvil-impact" size={11} color="#92400E" noShadow />
                  <Text style={battleHudStyles.slotPowerHudText} numberOfLines={1}>Slots +{Math.round(totalSlotBonus)}</Text>
                </View>
              )}
              {previewRun.simplified && (
                <View style={[battleHudStyles.purityChip, battleHudStyles.purityChipHot]}>
                  <Icon name="lorc/third-eye" size={12} color={TONE.upside} />
                  <Text style={battleHudStyles.purityChipText} numberOfLines={1}>
                    All {previewRun.simplified.attribute} {formatCardTraitValue(previewRun.simplified.attribute, previewRun.simplified.value, colorblind)}
                  </Text>
                </View>
              )}
            </View>
          )}

          {ignitionEl && hasSurge ? (
            <View style={battleHudStyles.statusParryRow}>
              <View style={{ flex: 1.38, minWidth: 0 }}>{ignitionEl}</View>
              <View style={{ flex: 0.92, minWidth: 0 }}>{surgeEl}</View>
            </View>
          ) : (
            <>
              {ignitionEl}
              {hasSurge && surgeEl}
            </>
          )}
        </View>
      </View>

      <View testID="run-board-wrap" style={[battleHudStyles.boardWrap, st.boardWrapReplay, isCompactGrid && battleHudStyles.boardWrapCompact]}>
        <View
          ref={anchors.ref('board')}
          collapsable={false}
          onLayout={e => { const { width: w, height: h } = e.nativeEvent.layout; if (w > 0 && h > 0) setBoardSize({ w, h }); anchors.measure(); }}
          style={[battleHudStyles.boardInner, battleHudStyles.boardInnerPortraitClip, !compact && { minHeight: rowCount * (rowCount >= 5 ? 64 : 82) }]}
        >
          {activeEvoCount > 0 && <EvolutionGlow active={isAnimating} effects={effects} />}
          {(effectiveSurgeActive || selfShadingActive) && <SurgeGlow active={isAnimating} effects={effects} />}
          {(previewRun?.frozenMs ?? 0) > 0 && (
            <View style={battleHudStyles.frozen} pointerEvents="none">
              <Icon name="lorc/snowflake-1" size={18} color="#1D4ED8" />
              <Text style={battleHudStyles.frozenText}>FROZEN {Math.ceil((previewRun?.frozenMs ?? 0) / 1000)}s</Text>
            </View>
          )}
          <CardBoardProvider overlay={cardBoardOverlay} clockMs={gambleClockMs}>
            <View pointerEvents="none" style={battleHudStyles.boardGrid}>
              {Array.from({ length: rowCount }, (_, row) => (
                <View key={row} style={battleHudStyles.boardRow}>
                  {[0, 1, 2].map(col => {
                    const idx = row * 3 + col;
                    const rawCard = cards[idx];
                    const isEmptied = Boolean(rawCard && emptiedCardIds?.has(rawCard.id));
                    const linkColor = replayLinkVisuals.colorBySlot.get(idx);
                    const isConnected = linkColor !== undefined;
                    const card = rawCard && selectedSlotSet?.has(idx) && !rawCard.selected ? { ...rawCard, selected: true } : rawCard;
                    return (
                      <View key={idx} ref={anchors.ref(`slot:${idx}`)} collapsable={false} onLayout={anchors.measure} style={battleHudStyles.cardSlot}>
                        {isEmptied ? <View style={battleHudStyles.emptiedSlot} /> : card ? (
                          <Card
                            card={card}
                            onClick={noop}
                            isPaused={cardsPaused}
                            isConnected={isConnected}
                            linkColor={linkColor}
                            linkPreviewed={replayLinkVisuals.previewedSlots.has(idx)}
                            bounty={previewRun?.gear?.bounty ?? null}
                            effects={effects}
                          />
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          </CardBoardProvider>

          {effectiveConnections.length > 0 && boardSize.w > 0 && boardSize.h > 0 && (
            <BoardLinkTethers
              testID="replay-board-links"
              connections={effectiveConnections}
              cards={cards}
              selectedSlots={selectedSlotSet ?? undefined}
              gridW={boardSize.w}
              gridH={boardSize.h}
              rowCount={rowCount}
              padX={5}
              padTop={5}
              padBottom={5}
              gap={5}
            />
          )}
          {hasSlotOverlay && <BoardSlotOverlay board={cards} slotBonus={effectiveSlotBonus} rows={rowCount} effects={effects} reduced={reducedMotion} turtleSpot={turtleSpotOverlay} />}
        </View>
        {parryEl}
      </View>

      <FxStage fx={fx} anchors={anchors} size={stageSize} effects={effects} hideWeaponNameTags />
    </>
  );

  return (
    <View
      ref={stageRef}
      collapsable={false}
      style={[st.stageRoot, { backgroundColor: biome.colors.sky }, style]}
      testID={testID}
      onLayout={e => { const { width: w, height: h } = e.nativeEvent.layout; if (w > 0 && h > 0) setStageSize({ w, h }); }}
    >
      {shakeStyle ? <Animated.View style={[st.shakeLayer, shakeStyle]}>{content}</Animated.View> : content}
    </View>
  );
};

const st = StyleSheet.create({
  stageRoot: { position: 'relative', overflow: 'hidden', flex: 1, minHeight: 0 },
  shakeLayer: { flex: 1, minHeight: 0, position: 'relative' },
  hudShell: { zIndex: 20 },
  hudBandTop: { position: 'relative', backgroundColor: PAPER.cream, paddingHorizontal: 8, paddingTop: 3, paddingBottom: 3, overflow: 'hidden' },
  hudBandTopCompact: { paddingTop: 2.5, paddingBottom: 2 },
  hudStageRow: { flexDirection: 'row', alignItems: 'stretch' },
  hudStageGutter: { width: 8, backgroundColor: PAPER.cream },
  hudBandBottom: { position: 'relative', backgroundColor: PAPER.cream, borderBottomWidth: 1.5, borderBottomColor: PAPER.kraftRim, paddingHorizontal: 8, paddingTop: 3, paddingBottom: 3, gap: 3, overflow: 'hidden' },
  hudBandBottomCompact: { paddingTop: 2, paddingBottom: 2, gap: 2 },
  boardWrapReplay: { paddingTop: 5 },
  counterTrayWrap: { width: '100%', paddingHorizontal: 2, zIndex: 45 },
  counterTrayAnchor: { width: '100%' },
  highlightTopGroup: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  badgePill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, backgroundColor: PAPER.gold, borderWidth: 1.25, borderColor: PAPER.goldEdge, flexShrink: 1 },
  badgePillClincher: { backgroundColor: PAPER.walnut, borderColor: PAPER.kraftRim },
  badgePillText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5, color: INK },
  badgePillTextClincher: { color: PAPER.goldLight },
  dmgBadge: { paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, backgroundColor: '#15803D', borderWidth: 1.25, borderColor: '#0F5132' },
  dmgBadgeText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: COLORS.canvasWhite, fontVariant: ['tabular-nums'] },
});

export default BattleReplayStage;
