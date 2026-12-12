/**
 * Single Unified Real-Game Battle Replay Stage (`BattleReplayStage`).
 *
 * Shared by:
 *   1. `HighlightStageModal` (single-move 0.5× slow-motion inspector in `FightReplay`)
 *   2. `SpectatorReplayModal` (live full-fight spectator player from Leaderboards & Links)
 *   3. `HighlightReelModal` / `ReplayTheaterModal` (9:16 Save Clip & Highlight Reel video exporter)
 *
 * Uses the EXACT SAME shared components and 4-band layout as live gameplay
 * (`AdventureRun.tsx` + `BattleHudShared.tsx`):
 *   - Band 1: Foe Name / Boss / Wave / Clock / Goal + real `HpBar`
 *   - Band 2: Painted diorama `run-stage` (`StageBackdrop`) + unframed `FighterAvatar`
 *     with `FighterBuildAura`, `Hearts`, `PassiveChip`s, Graces/Shields + center
 *     `Combo` pill + unboxed `EnemyAvatar` with Boss shadow halo & scale differential
 *   - Band 3: Crisp white-backed `GearBelt` (growth stacks, evolutions, ignition
 *     trigger badges, counters) + Coins + `GearChips` / Synergy row
 *   - Band 4: Compact `MultiplierIgnition` score bar + `ParryIntentBar` / `SurgeBar`
 *   - Board: Sky-framed vivid non-disabled `Card` grid inside `CardBoardProvider`
 *     with `EvolutionGlow`, `SurgeGlow`, `BoardSlotOverlay`, card links, and live
 *     emptied-slot → replacement card transitions
 *   - FX: `FxStage` (with `hideWeaponNameTags` matching live gameplay)
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { Circle, Line, Svg } from 'react-native-svg';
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
import { boardHasCounterSet } from '../engine/parry';
import { activeEnemyCounters } from '../engine/run';
import type { BiomeId, PassiveId, RunState, SetIgnition } from '../types';
import {
  Anchor,
  FxStage,
  GearBelt,
  MultiplierIgnition,
  fxMs,
  type useAnchors,
  type useFightFx,
} from '../fx';
import { buildAllLiveEvolutions } from '../ui/evolutionViewModel';
import {
  battleHudStyles,
  CompactChallengePill,
  Hearts,
  HpBar,
  MovesLeftBadge,
} from './BattleHudShared';
import { BoardSlotOverlay, EvolutionGlow, SurgeBar, SurgeGlow } from './BoardOverlays';
import { GearChips, gearModifiers, hasTrickGearChips } from './GearChips';
import ParryIntentBar from './ParryIntentBar';
import { PassiveChip, comboWindowMs } from './PassiveChips';
import StageBackdrop from './StageBackdrop';
import { INK, TONE } from './ui';

/**
 * Explicit empty wardrobe passed whenever a caller specifies `loadoutOverride={null}`
 * so `FighterAvatar`'s `loadoutOverride ?? savedLoadout` fallback NEVER leaks the
 * viewer's local wardrobe onto another player's replay.
 */
const EMPTY_WARDROBE_LOADOUT: WardrobeLoadout = createEmptyLoadout();

/** Wide interactive passive meters that stay in the overflow strip on portrait rather than crowding the stage */
const WIDE_STAGE_PASSIVES = new Set<PassiveId>(['four_four_pocket']);

export interface ReplayStageHighlightBadge {
  badge: string;
  damage: number;
  clipLabel?: string;
  isClincher?: boolean;
}

export interface BattleReplayStageProps {
  anchors: ReturnType<typeof useAnchors>;
  fx: ReturnType<typeof useFightFx>;
  stageRef?: React.RefObject<View | null>;
  fighter: CharacterName;
  /**
   * Frozen wardrobe override for `FighterAvatar`:
   * - `WardrobeLoadout`: render that exact frozen cosmetic loadout
   * - `null`: explicitly render a bare fighter (prevents local wardrobe leaking onto social replays)
   * - `undefined`: inherit the player's local wardrobe (own local FightReplay)
   */
  loadoutOverride?: WardrobeLoadout | null;
  /** Live fighter skeletal reaction driven by `useReplayStageController.onLand`. */
  fighterReaction?: FighterAvatarReactionEvent | null;
  foeName: string;
  foeIcon: IconName;
  foeTier?: 1 | 2 | 3 | 4;
  /** Live enemy reaction (hit/crit/taunt/attack) driven by `useReplayStageController.onLand`. */
  enemyReaction?: EnemyAvatarReactionEvent | null;
  biomeId?: BiomeId;
  foeHpBefore: number;
  foeHpAfter: number;
  foeMaxHp: number;
  weapons: Weapon[];
  weaponEvolutions?: RunState['weaponEvolutions'];
  boardCards: readonly CardType[];
  /** Card IDs currently launched off the board (renders live `emptiedSlot` while Ghost cards fly). */
  emptiedCardIds?: ReadonlySet<string> | null;
  /** Active card link connections (falls back to `previewRun?.connections`). */
  connections?: readonly BoardConnection[];
  /** Permanent Board-Slot Power bonuses (falls back to `previewRun?.slotBonus`). */
  slotBonus?: readonly number[];
  /** Active Shading Surge glow override (falls back to `previewRun?.surge?.active`). */
  surgeActive?: boolean;
  /** Board slot indices belonging to the highlighted match so they visually glow/select on the real board. */
  selectedSlots?: readonly number[];
  ignition?: SetIgnition | null;
  previewRun?: RunState;
  clockText?: string | null;
  highlightBadge?: ReplayStageHighlightBadge | null;
  animateAvatars?: boolean;
  cardsPaused?: boolean;
  reducedMotion?: boolean;
  /** Enable visual effects & Dopamine Max layer (default `true`). */
  effects?: boolean;
  /** Optional viewport-scaled combat shake animated style from `useReplayStageController`. */
  shakeStyle?: StyleProp<ViewStyle>;
  /** Full-bleed 9:16 vertical Highlight Reel stage filling parent flex container. */
  compact?: boolean;
  /** Monotonic replay trigger so tapping Replay re-animates the foe HP bar drain */
  playNonce?: number;
  /** Optional lead impact sync counter forwarded to `MultiplierIgnition` */
  leadLandSeq?: number;
  onInspectWeapon?: (weapon: Weapon) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const noop = () => {};

const BattleReplayStage: React.FC<BattleReplayStageProps> = ({
  anchors,
  fx,
  stageRef,
  fighter,
  loadoutOverride,
  fighterReaction = null,
  foeName,
  foeIcon,
  foeTier = 1,
  enemyReaction = null,
  biomeId,
  foeHpBefore,
  foeHpAfter,
  foeMaxHp,
  weapons,
  weaponEvolutions,
  boardCards,
  emptiedCardIds = null,
  connections,
  slotBonus,
  surgeActive,
  selectedSlots,
  ignition,
  previewRun,
  clockText,
  highlightBadge,
  animateAvatars = false,
  cardsPaused = false,
  reducedMotion = false,
  effects = true,
  shakeStyle,
  compact = false,
  playNonce = 0,
  leadLandSeq = 0,
  onInspectWeapon,
  style,
  testID = 'battle-replay-stage',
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

  const selectedSlotSet = useMemo(
    () => (selectedSlots && selectedSlots.length > 0 ? new Set(selectedSlots) : null),
    [selectedSlots],
  );
  const liveEvos = useMemo(
    () => (weaponEvolutions ? buildAllLiveEvolutions(weaponEvolutions, { colorblind }) : []),
    [weaponEvolutions, colorblind],
  );
  const activeEvoCount = useMemo(
    () => (weaponEvolutions ? weaponEvolutions.filter(e => e.phase === 'active').length : 0),
    [weaponEvolutions],
  );
  const buildTheme = useMemo(
    () => deriveBuildTheme(weapons.map(w => w.id), activeEvoCount),
    [weapons, activeEvoCount],
  );

  // Derive authentic live-game HUD metadata from `previewRun` when available
  const effectiveConnections = connections ?? previewRun?.connections ?? [];
  const effectiveSlotBonus = slotBonus ?? previewRun?.slotBonus;
  const effectiveSurgeActive = Boolean(surgeActive ?? previewRun?.surge?.active);
  const selfShadingActive = Boolean(
    previewRun?.shadingOverrideUntilMs && previewRun.shadingOverrideUntilMs > (previewRun.elapsedMs ?? 0),
  );
  const selfShadingSecs = selfShadingActive && previewRun?.shadingOverrideUntilMs
    ? Math.max(1, Math.ceil((previewRun.shadingOverrideUntilMs - previewRun.elapsedMs) / 1000))
    : 0;

  const hasSlotOverlay = useMemo(() => {
    const hasBonus = Boolean(effectiveSlotBonus?.some(b => b > 0));
    if (hasBonus) return true;
    return cards.some(c => !c.isDud && !c.isFaceDown && isCardSticky(c));
  }, [effectiveSlotBonus, cards]);

  const totalSlotBonus = useMemo(
    () => (effectiveSlotBonus ?? []).reduce((sum, v) => sum + (v > 0 ? v : 0), 0),
    [effectiveSlotBonus],
  );

  const gearMods = useMemo(() => (previewRun ? gearModifiers(previewRun) : null), [previewRun]);
  const enemyCounters = useMemo(
    () =>
      previewRun
        ? activeEnemyCounters({
            foe: previewRun.foe,
            stats: previewRun.stats,
            baseChances: previewRun.baseChances,
          })
        : undefined,
    [previewRun],
  );

  // Authentic CardBoardProvider overlay (bounty, mirror, tightrope, hot potato, 5th attribute)
  const cardBoardOverlay = useMemo<CardBoardOverlay>(() => {
    if (!previewRun || !gearMods) return {};
    const mirrorActive = (gearMods.mirrorDamage ?? 0) > 0;
    const mirrorDepth = Math.round(gearMods.mirrorDepth ?? 0);
    const mirrorSymmetricAxis = Boolean(gearMods.mirrorSymmetricAxis);
    let mirrorCardIds: Set<string> | undefined;
    if (mirrorActive && previewRun.gear.lastSetSlots.length > 0) {
      const slots = [previewRun.gear.lastSetSlots, ...previewRun.gear.mirrorMemory.slice(0, mirrorDepth)].flat();
      const ids = new Set<string>();
      for (const idx of slots) {
        const id = cards[idx]?.id;
        if (id) ids.add(id);
        if (mirrorSymmetricAxis) {
          const symIdx = Math.floor(idx / 3) * 3 + (2 - (idx % 3));
          const symId = cards[symIdx]?.id;
          if (symId) ids.add(symId);
        }
      }
      if (ids.size > 0) mirrorCardIds = ids;
    }

    let tightropeCardIds: Set<string> | undefined;
    if ((gearMods.tightropeDamage ?? 0) > 0 && previewRun.gear.lastSetSlots.length > 0) {
      const ids = new Set<string>();
      for (const idx of previewRun.gear.lastSetSlots) {
        const selfId = cards[idx]?.id;
        if (selfId) ids.add(selfId);
        for (const adj of getAdjacentIndices(idx, cards.length)) {
          const adjId = cards[adj]?.id;
          if (adjId) ids.add(adjId);
        }
      }
      if (ids.size > 0) tightropeCardIds = ids;
    }

    const hasHotPotato = cards.some(c => !!c.hot);
    const potatoAtMs = hasHotPotato && previewRun.gear.potatoAtMs > 0 ? previewRun.gear.potatoAtMs : undefined;
    return {
      mirrorCardIds,
      tightropeCardIds,
      potatoAtMs,
      backgroundAttributeActive: previewRun.attributes.includes('background'),
      bounty: previewRun.gear.bounty,
    };
  }, [previewRun, gearMods, cards]);

  const gambleClockMs = previewRun ? Math.floor(previewRun.elapsedMs / 500) * 500 : null;

  // Authentic fighter/foe stage sizing matching `AdventureRun.tsx` portrait proportions
  const isBoss = Boolean(previewRun?.level?.isBoss || foeTier >= 4);
  const isElite = Boolean(!isBoss && (previewRun?.level?.branchOf || foeTier === 3));
  const hasHearts =
    previewRun?.hearts !== null &&
    previewRun?.hearts !== undefined &&
    previewRun?.maxHearts !== null &&
    previewRun?.maxHearts !== undefined &&
    previewRun.maxHearts > 0;
  const fighterHealth = hasHearts ? previewRun!.hearts! : 3;
  const fighterMaxHealth = hasHearts ? previewRun!.maxHearts! : 3;
  const totalOvershields = (previewRun?.shields ?? 0) + (previewRun?.waveShields ?? 0);
  const hasShieldBuffer = (previewRun?.stats.graces ?? 0) > 0 || totalOvershields > 0;
  const isParryWindup = previewRun?.parry?.phase === 'windup';

  const stageH = compactBoardRows ? 48 : rowCount === 4 ? 58 : 74;
  const compactStage = stageH < 94;
  const fighterSize = Math.round(Math.max(40, Math.min(isBoss ? 44 : 50, stageH - 6)));
  const baseFoeSize = Math.round(Math.max(40, Math.min(50, stageH - 6)));
  const foeSize = isBoss
    ? Math.max(Math.ceil(fighterSize * 1.4), Math.round(Math.min(62, stageH + 8)))
    : isElite
      ? Math.max(Math.ceil(fighterSize * 1.2), baseFoeSize)
      : baseFoeSize;

  // Explicit `null` maps to an empty WardrobeLoadout so viewer's local cosmetics never leak onto replays
  const resolvedLoadoutOverride = loadoutOverride === null ? EMPTY_WARDROBE_LOADOUT : loadoutOverride;

  const isKo = foeHpAfter <= 0;
  const isAnimating = animateAvatars && appActive && !reducedMotion;
  const foeLightweight = !animateAvatars && !enemyReaction;

  // Authentic passive, goal, clock, combo, parry & synergy visibility
  const stageHeroPassives = useMemo(
    () => (previewRun?.passives ?? []).filter(id => !WIDE_STAGE_PASSIVES.has(id)),
    [previewRun?.passives],
  );
  const overflowPassives = useMemo(
    () => (previewRun?.passives ?? []).filter(id => WIDE_STAGE_PASSIVES.has(id)),
    [previewRun?.passives],
  );
  const showCoins = Boolean(previewRun && previewRun.coins > 0);
  const secondsLeft =
    previewRun && previewRun.timeLeft !== null && previewRun.timeLeft !== undefined
      ? Math.ceil(previewRun.timeLeft)
      : null;
  const movesLeft = previewRun?.movesLeft ?? null;
  const waveCount = previewRun?.level?.foes?.length ?? 1;
  const waveIdx = previewRun?.wave ?? 0;

  const challengeInfo = useMemo(() => {
    if (!previewRun || previewRun.level.id === 'preview' || previewRun.level.id === '1-1' || previewRun.level.rules.sandbox) {
      return null;
    }
    const sr = previewRun.level.starRule;
    if (sr?.kind === 'goals') {
      return evaluateChallenge(previewRun, sr.star3);
    }
    return challengeProgress(previewRun);
  }, [previewRun]);

  const comboLive = Boolean(
    previewRun &&
      previewRun.combo > 1 &&
      previewRun.elapsedMs - previewRun.lastMatchAtMs <= comboWindowMs(previewRun),
  );
  const purityLive = Boolean(
    previewRun &&
      previewRun.features.has('purity') &&
      previewRun.purityChain > 0 &&
      previewRun.lastDiffCount < previewRun.attributes.length,
  );
  const hasAnySynergyItems = Boolean(
    previewRun &&
      (purityLive ||
        Boolean(previewRun.simplified) ||
        previewRun.doubleNext > 0 ||
        previewRun.nextSetMultiplier > 1 ||
        selfShadingActive ||
        totalSlotBonus > 0 ||
        (gearMods && hasTrickGearChips(gearMods))),
  );
  const showOverflowRow = overflowPassives.length > 0 || hasAnySynergyItems;

  const parryCounterAvailable = useMemo(() => {
    if (!previewRun?.parry || previewRun.parry.phase !== 'windup' || previewRun.parry.spec.counter.kind === 'any') {
      return true;
    }
    return boardHasCounterSet(cards, previewRun.attributes, previewRun.parry.spec.counter);
  }, [previewRun, cards]);

  const hasParry = Boolean(previewRun?.parry);
  const hasSurge = Boolean(previewRun?.surge);
  const dualThreat = hasParry && hasSurge;
  const hasUnifiedDamageParry = Boolean(ignition || previewRun) && hasParry && !hasSurge;
  const hasUnifiedDamageSurge = Boolean(ignition || previewRun) && hasSurge && !hasParry;
  const showScoreBar = Boolean(ignition || previewRun);
  const hpDrainFrom =
    Math.round(foeHpBefore) !== Math.round(foeHpAfter) ? Math.max(0, foeHpBefore) : undefined;

  const content = (
    <>
      {/* What every FxStage anchor is measured against: exact stage top-left corner */}
      <View ref={anchors.rootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />

      {/* ── REAL 4-BAND ADVENTURE HUD ───────────────────────────────────── */}
      <View style={st.hudShell}>
        {/* Band 1: Top Perimeter Bar — Foe Name, Boss/Wave, Highlight/Goal/Clock + Real HpBar */}
        <View style={[st.hudBandTop, compactBoardRows && st.hudBandTopCompact]}>
        <PaperTextureLayer tone="cream" opacity={0.34} />
        <View style={battleHudStyles.hudTop}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={battleHudStyles.foeNameRow}>
              <View style={battleHudStyles.foeNameGroup}>
                <Text style={[battleHudStyles.foeName, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>
                  {foeName}
                </Text>
                {isBoss && <Text style={battleHudStyles.bossTag}>BOSS</Text>}
                {waveCount > 1 && (
                  <Text style={battleHudStyles.wave}>
                    W{waveIdx + 1}/{waveCount}
                  </Text>
                )}
              </View>
              <View style={battleHudStyles.hudTopRight}>
                {highlightBadge ? (
                  <View style={st.highlightTopGroup} testID="replay-stage-highlight-badge">
                    <View style={[st.badgePill, highlightBadge.isClincher && st.badgePillClincher]}>
                      <Icon
                        name={highlightBadge.isClincher ? 'lorc/crown' : 'lorc/bright-explosion'}
                        size={11}
                        color={highlightBadge.isClincher ? COLORS.actionYellow : INK}
                        noShadow
                      />
                      <Text
                        style={[st.badgePillText, highlightBadge.isClincher && st.badgePillTextClincher]}
                        numberOfLines={1}
                      >
                        {highlightBadge.badge}
                      </Text>
                    </View>
                    <View style={st.dmgBadge}>
                      <Text style={st.dmgBadgeText} numberOfLines={1}>
                        {Math.round(highlightBadge.damage)} DMG
                      </Text>
                    </View>
                  </View>
                ) : challengeInfo ? (
                  <CompactChallengePill
                    text={formatChallengeText(challengeInfo.text, colorblind)}
                    met={challengeInfo.met}
                    failed={challengeInfo.failed}
                    noBottomBleed={false}
                  />
                ) : null}
                {/* Always keep real countdown timer & move counter 1:1 visible (never hidden by highlightBadge!) */}
                {movesLeft !== null && (
                  <Anchor name="clock">
                    <MovesLeftBadge movesLeft={movesLeft} effects={effects} compact />
                  </Anchor>
                )}
                {secondsLeft !== null ? (
                  <Anchor name="clock">
                    <View
                      testID="run-clock"
                      style={[
                        battleHudStyles.topClockPill,
                        secondsLeft <= 10 && battleHudStyles.statWarn,
                      ]}
                    >
                      <Icon
                        name="lorc/stopwatch"
                        size={12}
                        color={secondsLeft <= 10 ? '#B91C1C' : INK}
                      />
                      <Text
                        style={[
                          battleHudStyles.topClockText,
                          secondsLeft <= 10 && battleHudStyles.topClockTextWarn,
                        ]}
                      >
                        {secondsLeft}s
                      </Text>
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

            {/* Canonical real-game HpBar (GPU scaleX fill + yellow trail + centered pill) */}
            <HpBar
              hp={Math.max(0, foeHpAfter)}
              max={safeMaxHp}
              fromHp={hpDrainFrom}
              playNonce={playNonce}
              reduced={reducedMotion}
            />
          </View>
        </View>
        </View>

        {/* Band 2: Real Painted Paper-Cut Diorama Battle Stage (white side gutters keep backdrop cutout unobstructed for 60fps GPU blit) */}
        <View style={st.hudStageRow}>
        <View style={st.hudStageGutter} />
        <View
          testID="run-stage"
          style={[
            battleHudStyles.stage,
            compactStage && battleHudStyles.stageCompact,
            st.hudStageFlex,
            { height: stageH, backgroundColor: biome.colors.sky },
          ]}
        >
          <View pointerEvents="none" style={battleHudStyles.stageClip}>
            <StageBackdrop
              biomeId={resolvedBiomeId}
              skyColor={biome.colors.sky}
              groundColor={biome.colors.ground}
              inkColor={biome.colors.ink}
              compact={compactStage}
            />
          </View>
          <View style={battleHudStyles.stageFloor}>
            {/* Hero side: unframed FighterAvatar + FighterBuildAura + Hearts + Passives/Graces/Shields */}
            <View style={[battleHudStyles.stageSide, battleHudStyles.stageSideCompact]}>
              <Anchor name="fighter">
                <View style={{ position: 'relative', width: fighterSize, height: fighterSize }}>
                  <FighterBuildAura
                    theme={buildTheme}
                    size={fighterSize}
                    quiet={!effects || reducedMotion || !animateAvatars}
                    testID="replay-stage-fighter-aura"
                  />
                  <FighterAvatar
                    character={fighter}
                    size={fighterSize}
                    health={fighterHealth}
                    maxHealth={fighterMaxHealth}
                    mood={isKo ? 'victory' : 'anticipation'}
                    reaction={fighterReaction}
                    isParryWindow={isParryWindup}
                    hasShield={hasShieldBuffer}
                    loadoutOverride={resolvedLoadoutOverride}
                    animate={isAnimating}
                    quiet={!effects || reducedMotion}
                  />
                </View>
              </Anchor>

              {(hasHearts ||
                stageHeroPassives.length > 0 ||
                Boolean(previewRun?.features.has('graces')) ||
                totalOvershields > 0) && (
                <View style={battleHudStyles.heroStageMeta}>
                  {hasHearts && (
                    <Anchor name="hearts">
                      <Hearts
                        hearts={previewRun!.hearts!}
                        max={previewRun!.maxHearts!}
                        compact={compactStage}
                        showYouLabel={false}
                        inlineCompact={false}
                      />
                    </Anchor>
                  )}
                  {(stageHeroPassives.length > 0 ||
                    Boolean(previewRun?.features.has('graces')) ||
                    totalOvershields > 0) && (
                    <View style={battleHudStyles.heroStageChips}>
                      {stageHeroPassives.map(id => (
                        <Anchor key={id} name={`passive:${id}`}>
                          <PassiveChip
                            id={id}
                            run={previewRun!}
                            active={isAnimating}
                            effects={effects}
                            collapseIdle
                            noBottomBleed
                          />
                        </Anchor>
                      ))}
                      {previewRun?.features.has('graces') && (
                        <Anchor name="graces">
                          <View style={battleHudStyles.stageMicroChip}>
                            <Icon name="lorc/clover" size={12} color={COLORS.tealSurface} />
                            <Text style={battleHudStyles.statText}>{previewRun.stats.graces}</Text>
                          </View>
                        </Anchor>
                      )}
                      {totalOvershields > 0 && (
                        <View style={[battleHudStyles.stageMicroChip, battleHudStyles.shieldChip]}>
                          <Icon name="lorc/checked-shield" size={12} color="#1D4ED8" />
                          <Text style={[battleHudStyles.statText, battleHudStyles.shieldChipText]}>
                            {totalOvershields}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* Center: Live Combo Pill */}
            <View style={[battleHudStyles.stageMiddle, compactStage && battleHudStyles.stageMiddleCompact]}>
              {comboLive && previewRun && (
                <View style={battleHudStyles.counters}>
                  <Anchor name="combo">
                    <View style={battleHudStyles.comboPill}>
                      <Text style={battleHudStyles.comboText}>×{previewRun.combo}</Text>
                    </View>
                  </Anchor>
                </View>
              )}
            </View>

            {/* Foe side: unboxed EnemyAvatar + Boss shadow halo */}
            <Anchor name="foe" skipFoeJump>
              <View style={battleHudStyles.foeStageWrap}>
                {isBoss && (
                  <View
                    pointerEvents="none"
                    style={[
                      battleHudStyles.bossShadowHalo,
                      {
                        width: Math.round(foeSize * 0.88),
                        height: Math.max(9, Math.round(foeSize * 0.16)),
                        borderRadius: Math.round(foeSize * 0.44),
                      },
                    ]}
                  />
                )}
                <EnemyAvatar
                  enemy={{ name: foeName, icon: foeIcon, tier: foeTier }}
                  size={foeSize}
                  hp={Math.max(0, foeHpAfter)}
                  maxHp={safeMaxHp}
                  mood={isKo ? 'cornered' : 'idle'}
                  variant="full"
                  reaction={enemyReaction}
                  lastHitDamage={enemyReaction?.damage ?? null}
                  hitReactionNonce={
                    enemyReaction && (enemyReaction.type === 'pain' || enemyReaction.type === 'crit_pain')
                      ? enemyReaction.id
                      : 0
                  }
                  hitTier={enemyReaction?.hitTier}
                  hitKind={enemyReaction?.hitKind}
                  facing="left"
                  hideImpactStars
                  animate={isAnimating}
                  quiet={!effects || reducedMotion}
                  lightweight={foeLightweight}
                />
              </View>
            </Anchor>
          </View>
        </View>
        <View style={st.hudStageGutter} />
        </View>

        {/* Bands 3 & 4: Clean Warm-Cream Action Dock + Synergy + Score/Parry */}
        <View style={[st.hudBandBottom, compactBoardRows && st.hudBandBottomCompact]}>
        <PaperTextureLayer tone="cream" opacity={0.34} />
        {/* Band 3: Action Dock — Warm Cream-Backed GearBelt + Coins */}
        {(weapons.length > 0 || showCoins) && (
          <View style={battleHudStyles.actionDockRow}>
            {weapons.length > 0 ? (
              <View style={{ flexShrink: 1 }}>
                <GearBelt
                  weapons={weapons}
                  evolutions={liveEvos}
                  growth={previewRun?.growth}
                  ignition={ignition ?? previewRun?.lastSetIgnition}
                  counters={enemyCounters}
                  active={isAnimating}
                  effects={effects}
                  reduced={reducedMotion || !effects}
                  width={Math.max(240, stageSize.w)}
                  reservedRightPx={showCoins ? 48 : 0}
                  noBottomBleed
                  onInspect={onInspectWeapon ?? noop}
                />
              </View>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            {showCoins && previewRun && (
              <View style={battleHudStyles.actionDockRight}>
                <Anchor name="coins">
                  <View style={battleHudStyles.coinChipQuiet}>
                    <Icon name="lorc/crown-coin" size={13} color="#D97706" />
                    <RollingNumber
                      value={previewRun.coins}
                      durationMs={fxMs(MS.quick)}
                      popOnChange={effects && !reducedMotion}
                      style={battleHudStyles.coinChipText}
                    />
                  </View>
                </Anchor>
              </View>
            )}
          </View>
        )}

        {/* Situational Synergy & Wide-Passive Row (only when active, identical to live portrait HUD) */}
        {showOverflowRow && previewRun && (
          <View style={battleHudStyles.synergyRow}>
            {overflowPassives.map(id => (
              <Anchor key={id} name={`passive:${id}`}>
                <PassiveChip
                  id={id}
                  run={previewRun}
                  active={isAnimating}
                  effects={effects}
                  collapseIdle
                  noBottomBleed
                />
              </Anchor>
            ))}
            {gearMods && (
              <GearChips
                run={previewRun}
                mods={gearMods}
                noBottomBleed
                onInspectWeapon={
                  onInspectWeapon
                    ? id => {
                        const w = weapons.find(x => x.id === id);
                        if (w) onInspectWeapon(w);
                      }
                    : undefined
                }
              />
            )}
            {purityLive && (
              <View
                style={[
                  battleHudStyles.purityChip,
                  previewRun.purityChain >= 2 && battleHudStyles.purityChipHot,
                ]}
              >
                <Icon
                  name="lorc/lightning-branches"
                  size={12}
                  color={previewRun.purityChain >= 2 ? TONE.upside : INK}
                />
                <Text style={battleHudStyles.purityChipText} numberOfLines={1}>
                  Purity ×{Math.max(1, previewRun.purityChain)}
                </Text>
              </View>
            )}
            {previewRun.doubleNext > 0 && (
              <View style={[battleHudStyles.purityChip, battleHudStyles.purityChipHot]}>
                <Text style={battleHudStyles.purityChipText}>
                  NEXT ×2{previewRun.doubleNext > 1 ? ` (${previewRun.doubleNext})` : ''}
                </Text>
              </View>
            )}
            {previewRun.nextSetMultiplier > 1 && (
              <View
                style={[
                  battleHudStyles.purityChip,
                  { backgroundColor: '#FFE8CC', borderColor: COLORS.impactOrange },
                ]}
              >
                <Text style={battleHudStyles.purityChipText}>MATCH ×{previewRun.nextSetMultiplier}</Text>
              </View>
            )}
            {selfShadingActive && (
              <View style={battleHudStyles.shadingOverrideChip}>
                <Icon name="lorc/layered-armor" size={11} color="#5B21B6" noShadow />
                <Text style={battleHudStyles.shadingOverrideText} numberOfLines={1}>
                  Shading ON · {selfShadingSecs}s
                </Text>
              </View>
            )}
            {totalSlotBonus > 0 && (
              <View style={battleHudStyles.slotPowerHudChip}>
                <Icon name="lorc/anvil-impact" size={11} color="#92400E" noShadow />
                <Text style={battleHudStyles.slotPowerHudText} numberOfLines={1}>
                  Slots +{Math.round(totalSlotBonus)}
                </Text>
              </View>
            )}
            {previewRun.simplified && (
              <View style={[battleHudStyles.purityChip, battleHudStyles.purityChipHot]}>
                <Icon name="lorc/third-eye" size={12} color={TONE.upside} />
                <Text style={battleHudStyles.purityChipText} numberOfLines={1}>
                  All {previewRun.simplified.attribute}{' '}
                  {formatCardTraitValue(previewRun.simplified.attribute, previewRun.simplified.value, colorblind)}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Band 4: Unified Slim Balatro Score Bar + Parry / Surge */}
        {hasUnifiedDamageParry && previewRun?.parry ? (
          <View style={battleHudStyles.statusParryRow}>
            <View style={{ flex: 1.38, minWidth: 0 }}>
              <MultiplierIgnition
                ignition={ignition ?? previewRun.lastSetIgnition ?? null}
                run={previewRun}
                enabled={effects && !reducedMotion}
                wide={false}
                compact
                landSeq={leadLandSeq}
              />
            </View>
            <View style={{ flex: 0.92, minWidth: 0 }}>
              <ParryIntentBar
                parry={previewRun.parry}
                active={isAnimating}
                counterAvailable={parryCounterAvailable}
                compact
                effects={effects}
              />
            </View>
          </View>
        ) : hasUnifiedDamageSurge && previewRun?.surge ? (
          <View style={battleHudStyles.statusParryRow}>
            <View style={{ flex: 1.38, minWidth: 0 }}>
              <MultiplierIgnition
                ignition={ignition ?? previewRun.lastSetIgnition ?? null}
                run={previewRun}
                enabled={effects && !reducedMotion}
                wide={false}
                compact
                landSeq={leadLandSeq}
              />
            </View>
            <View style={{ flex: 0.92, minWidth: 0 }}>
              <SurgeBar surge={previewRun.surge} active={isAnimating} compact effects={effects} />
            </View>
          </View>
        ) : (
          <>
            {showScoreBar && (
              <MultiplierIgnition
                ignition={ignition ?? previewRun?.lastSetIgnition ?? null}
                run={previewRun}
                enabled={effects && !reducedMotion}
                wide={false}
                compact
                landSeq={leadLandSeq}
              />
            )}
            {dualThreat && previewRun?.parry && previewRun?.surge && (
              <View style={battleHudStyles.statusParryRow}>
                <View style={{ flex: 1.45, minWidth: 0 }}>
                  <ParryIntentBar
                    parry={previewRun.parry}
                    active={isAnimating}
                    counterAvailable={parryCounterAvailable}
                    compact
                    effects={effects}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <SurgeBar surge={previewRun.surge} active={isAnimating} compact effects={effects} />
                </View>
              </View>
            )}
          </>
        )}
        </View>
      </View>

      {/* ── REAL SKY-FRAMED BOARD (EXACT SAME VISUALS AS LIVE GAMEPLAY) ─── */}
      <View
        testID="run-board-wrap"
        style={[
          battleHudStyles.boardWrap,
          st.boardWrapReplay,
          isCompactGrid && battleHudStyles.boardWrapCompact,
        ]}
      >
        <View
          ref={anchors.ref('board')}
          collapsable={false}
          onLayout={e => {
            const { width: w, height: h } = e.nativeEvent.layout;
            if (w > 0 && h > 0) setBoardSize({ w, h });
            anchors.measure();
          }}
          style={[
            battleHudStyles.boardInner,
            battleHudStyles.boardInnerPortraitClip,
            !compact && { minHeight: rowCount * (rowCount >= 5 ? 64 : 82) },
          ]}
        >
          {activeEvoCount > 0 && <EvolutionGlow active={isAnimating} effects={effects} />}
          {(effectiveSurgeActive || selfShadingActive) && (
            <SurgeGlow active={isAnimating} effects={effects} />
          )}
          {(previewRun?.frozenMs ?? 0) > 0 && (
            <View style={battleHudStyles.frozen} pointerEvents="none">
              <Icon name="lorc/snowflake-1" size={18} color="#1D4ED8" />
              <Text style={battleHudStyles.frozenText}>
                FROZEN {Math.ceil((previewRun?.frozenMs ?? 0) / 1000)}s
              </Text>
            </View>
          )}

          {/* Non-interactive wrapper so real Cards render at full vivid 100% opacity (NEVER greyed-out `disabled`) */}
          <CardBoardProvider overlay={cardBoardOverlay} clockMs={gambleClockMs}>
            <View pointerEvents="none" style={battleHudStyles.boardGrid}>
              {Array.from({ length: rowCount }, (_, row) => (
                <View key={row} style={battleHudStyles.boardRow}>
                  {[0, 1, 2].map(col => {
                    const idx = row * 3 + col;
                    const rawCard = cards[idx];
                    const isEmptied = Boolean(rawCard && emptiedCardIds?.has(rawCard.id));
                    const isConnected = effectiveConnections.some(
                      conn => conn.positionA === idx || conn.positionB === idx,
                    );
                    const card =
                      rawCard && selectedSlotSet?.has(idx) && !rawCard.selected
                        ? { ...rawCard, selected: true }
                        : rawCard;
                    return (
                      <View
                        key={idx}
                        ref={anchors.ref(`slot:${idx}`)}
                        collapsable={false}
                        onLayout={anchors.measure}
                        style={battleHudStyles.cardSlot}
                      >
                        {isEmptied ? (
                          <View style={battleHudStyles.emptiedSlot} />
                        ) : card ? (
                          <Card
                            card={card}
                            onClick={noop}
                            isPaused={cardsPaused}
                            isConnected={isConnected}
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

          {/* Card-Link SVG overlay matching linked positions */}
          {effectiveConnections.length > 0 && boardSize.w > 0 && boardSize.h > 0 && (
            <Svg
              testID="replay-board-links"
              pointerEvents="none"
              width={boardSize.w}
              height={boardSize.h}
              style={st.linksOverlay}
            >
              {effectiveConnections.map((conn, idx) => {
                const colA = conn.positionA % 3;
                const rowA = Math.floor(conn.positionA / 3);
                const colB = conn.positionB % 3;
                const rowB = Math.floor(conn.positionB / 3);
                if (rowA >= rowCount || rowB >= rowCount) return null;
                const cellW = boardSize.w / 3;
                const cellH = boardSize.h / rowCount;
                const x1 = (colA + 0.5) * cellW;
                const y1 = (rowA + 0.5) * cellH;
                const x2 = (colB + 0.5) * cellW;
                const y2 = (rowB + 0.5) * cellH;
                return (
                  <React.Fragment key={`link-${idx}-${conn.positionA}-${conn.positionB}`}>
                    <Line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={INK}
                      strokeWidth={5}
                      strokeLinecap="round"
                      strokeOpacity={0.75}
                    />
                    <Line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#7B68EE"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeDasharray="6 4"
                    />
                    <Circle cx={x1} cy={y1} r={3.5} fill="#7B68EE" stroke={INK} strokeWidth={1.5} />
                    <Circle cx={x2} cy={y2} r={3.5} fill="#7B68EE" stroke={INK} strokeWidth={1.5} />
                  </React.Fragment>
                );
              })}
            </Svg>
          )}

          {/* Pixel-aligned Permanent Board-Slot Power & Sticky Card rims */}
          {hasSlotOverlay && (
            <BoardSlotOverlay
              board={cards}
              slotBonus={effectiveSlotBonus}
              rows={rowCount}
              effects={effects}
              reduced={reducedMotion}
            />
          )}
        </View>
      </View>

      {/* Authentic Combat FX Layer (matching AdventureRun: `hideWeaponNameTags` keeps GearBelt clean) */}
      <FxStage fx={fx} anchors={anchors} size={stageSize} effects={effects} hideWeaponNameTags />
    </>
  );

  return (
    <View
      ref={stageRef}
      collapsable={false}
      style={[
        st.stageRoot,
        compact && st.stageRootCompact,
        { backgroundColor: biome.colors.sky },
        style,
      ]}
      testID={testID}
      onLayout={e => {
        const { width: w, height: h } = e.nativeEvent.layout;
        if (w > 0 && h > 0) setStageSize({ w, h });
      }}
    >
      {shakeStyle ? (
        <Animated.View style={[st.shakeLayer, shakeStyle]}>
          {content}
        </Animated.View>
      ) : (
        content
      )}
    </View>
  );
};

const st = StyleSheet.create({
  stageRoot: {
    position: 'relative',
    overflow: 'hidden',
    flex: 1,
    minHeight: 0,
  },
  stageRootCompact: {
    flex: 1,
    minHeight: 0,
  },
  shakeLayer: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
  },
  hudShell: {
    zIndex: 20,
  },
  hudBandTop: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    paddingHorizontal: 8,
    paddingTop: 3,
    paddingBottom: 3,
    overflow: 'hidden',
  },
  hudBandTopCompact: {
    paddingTop: 2.5,
    paddingBottom: 2,
  },
  hudStageRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  hudStageGutter: {
    width: 8,
    backgroundColor: PAPER.cream,
  },
  hudStageFlex: {
    flex: 1,
    minWidth: 0,
  },
  hudBandBottom: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderBottomWidth: 1.5,
    borderBottomColor: PAPER.kraftRim,
    paddingHorizontal: 8,
    paddingTop: 3,
    paddingBottom: 3,
    gap: 3,
    overflow: 'hidden',
  },
  hudBandBottomCompact: {
    paddingTop: 2,
    paddingBottom: 2,
    gap: 2,
  },
  boardWrapReplay: {
    paddingTop: 5,
  },
  highlightTopGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: PAPER.gold,
    borderWidth: 1.25,
    borderColor: PAPER.goldEdge,
    flexShrink: 1,
  },
  badgePillClincher: {
    backgroundColor: PAPER.walnut,
    borderColor: PAPER.kraftRim,
  },
  badgePillText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: INK,
  },
  badgePillTextClincher: {
    color: PAPER.goldLight,
  },
  dmgBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: '#15803D',
    borderWidth: 1.25,
    borderColor: '#0F5132',
  },
  dmgBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    fontVariant: ['tabular-nums'],
  },
  linksOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 15,
  },
});

export default BattleReplayStage;
