/**
 * Everything above the board in a Summit fight, as one scene instead of a stack of strips:
 *
 *   back · where you are on the climb · coins · clock · 3 hints (locked if Lethal Dare armed)
 *   optional Floor-1 calm Peak Boss Medallion
 *   your fighter (+ live 15-hero status tell) — foe's name, health, 1-line Enemy Ability/Boss Phase Badge,
 *   active traits + honest Active Trait Multiplier Pill (×1 / ×2 / ×8!) — the foe
 *   the shelf: your gear (3/6/9-slot weapons with Branch A/B & Unions + relics), hopping when each fires
 *   one line: your numbers, calm Big-Brain Streak Pips, and Skip while a chain plays
 *
 * Its height never changes during a fight, so the board never moves: details open over the board, not above it.
 */
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, ItemArtIcon, PaperTextureLayer, PassiveArtIcon, WeaponArtIcon, type CraftIconName } from '@/components/papercraft';
import { HpBar } from '@/components/battle/HpBar';
import { StageAtmosphereOverlay } from '@/components/battle/StageAtmosphereOverlay';
import StageBackdrop from '@/components/battle/StageBackdrop';
import { INK, TactilePressable } from '@/components/ui';
import { getBiome } from '@/utils/biomes';
import { Anchor, type useAnchors } from '@/fx/anchors';
import type { BiomeId } from '@/utils/biomes';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SPRING, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { canUseHintWithDare, getBigBrainHudPips, type BigBrainHudPip } from './bigBrainEngine';
import { LAB_ENEMY_ABILITY_MAP, LAB_RELIC_MAP, LAB_WEAPON_MAP, getLabEnemySquad, getLabFighterPassive } from './catalog';
import { activeTraitMultiplier } from './difficulty';
import {
  BOARD_SHRINKER_MIN_SIZE,
  BRAIN_EVERY_SETS,
  DRACONIS_EVERY_SETS,
  FROST_EVERY_MS,
  HYDRA_RAINBOW_MULT,
  getBoardShrinkIntervalSeconds,
  getChronoArchitectPhase,
  getClockThiefSeconds,
  getStallStrikeSeconds,
  getThickShellSize,
} from './enemyEngine';
import { GLEAM_WARMUP_COINS } from './gleam';
import { labAbilityShortName, labFoeAlso, labFoeSays } from './foeSays';
import {
  computeLabLiveStats,
  findValidLabSets,
  formatLabStatValue,
  getLabWeaponEvoBranch,
  isLabStatOverflow,
  type LabFightRuntimeState,
  type LabRunRuntimeState,
} from './engine';
import { resolveLabItemArt, type LabArtRef } from './itemArt';
import { LAB_WORD_MEANINGS, labBulletsText, labHeroBullets, LAB_RELIC_BULLETS, labWeaponBullets } from './itemBullets';
import { LabBullets } from './LabBullets';
import { LabChestCarried } from './LabChestFlight';
import { LabEnemySquadStage } from './LabEnemySquadStage';
import { HERO_CAIRN_SLOT, heroTell } from './heroRules';
import { LabHeroTell } from './LabHeroTell';
import type { AttributeName } from '@/types';
import { cardTabs, LabCardTab } from './LabCardTab';
import { LabSentence, LabTraitChips, labUnionItemInfo } from './LabItemCard';
import { explainRelic, explainSlot, type ExplainedItem } from './LabItemExplain';
import { LabLearnLine, LabMissNote } from './LabLearnLine';
import { LabSign, LabTag, LabTopRow } from './LabPlace';
import { LabRuleTable } from './LabSetCheck';
import { livePick } from './livePick';
import { SET_RULE } from './setCheck';
import { composeAnyWeaponUnion, normalizeWeaponSlots } from './unions';
import type { ChainStep, LabAttrId, LabAttrMeta, LabBullets as Bullets, LabEnemyAbilityId, LabFightState, LabRunState } from './types';

type LabLiveStats = ReturnType<typeof computeLabLiveStats>;

/** What the little card over the board explains. */
export interface LabInspect {
  key: string;
  title: string;
  kind: string;
  body: string | Bullets;
  accent: string;
  icon: IconName;
  art?: LabArtRef;
  artId?: string;
  passiveArtId?: string;
  /** A weapon or item: the "?" beside its words opens its page. */
  about?: ExplainedItem;
  rule?: true;
  /** Full enemy roster breakdown for multi-foe Endless waves. */
  squadRows?: readonly {
    name: string;
    abilityName: string;
    detail: string;
    icon: IconName;
    accent: string;
    isBoss: boolean;
    status?: 'ko' | 'now' | 'waiting';
  }[];
}

export interface LabFightHudProps {
  run: LabRunState;
  fight: LabFightState;
  stats: LabLiveStats;
  attrs: readonly LabAttrMeta[];
  anchors: ReturnType<typeof useAnchors>;
  biomeId: BiomeId;
  displayHp: number;
  hitNonce: number;
  lastHitDmg: number | null;
  /** Which enemy in a multi-foe Endless squad is currently displayed in front (lags until chain KO lands). */
  displaySquadIdx?: number;
  /** Index of an enemy currently playing its mid-wave KO tumble-off beat. */
  koVisualIdx?: number | null;
  /** Which ability in a multi-foe Endless squad just acted. */
  activeFoeAbility?: LabEnemyAbilityId | null;
  /** The step playing right now, or null while the board is quiet. */
  step: ChainStep | null;
  chainIdx: number;
  runningDamage: number;
  fast: boolean;
  onToggleFast: () => void;
  onSkip: () => void;
  onOpenBuild: () => void;
  onOpenDamage: () => void;
  onExit: () => void;
  onHint: () => void;
  shieldNotice: boolean;
  traitNotice: string | null;
  /** A Treasure Chest stands by your hero, to be opened after the fight. */
  chest?: boolean;
  /** It has just arrived. */
  chestNotice?: boolean;
  live: boolean;
  reduced: boolean;
  topInset: number;
  short: boolean;
  wide: boolean;
  /** The column beside the board is as narrow as the smallest phone. */
  slim?: boolean;
  coop?: boolean;
  /** Your friends, next to your hero. They are told how wide their place is. */
  team?: (room: number) => React.ReactNode;
  /** One line for a moment: what a friend did, or what just saved you. */
  news?: string | null;
  /** The line to your friends is broken: said calmly, for as long as it is. */
  offline?: string | null;
  /** The demo's coach. While it is here, everything a first fight does not need stays away. */
  demo?: React.ReactNode;
  /** The demo's quiz asks about these, whatever counts in the fight. */
  demoTraits?: readonly AttributeName[];
  /** Still learning the traits: the Set check takes the numbers' place while you pick. */
  learning?: boolean;
  /** The first floors of somebody new: only the board, the foe, the hearts and the clock. */
  calm?: boolean;
  /** From this many seconds the clock is red. */
  hotSecs?: number;
  /** What to do now, for somebody who is new. It stands where the numbers are. */
  tip?: string | null;
  onSkipDemo?: () => void;
  /** Optional controlled inspect popover state (preserves open card across portrait <-> landscape / Split-View switches). */
  inspect?: LabInspect | null;
  onInspectChange?: (next: LabInspect | null) => void;
  /** The page that explains one weapon or item. */
  onExplain?: (item: ExplainedItem) => void;
}

const TEMP_BONUS: Partial<Record<LabAttrId, (s: LabLiveStats) => number>> = {
  blast: s => s.tempBlastBonusPct, fire: s => s.tempFireBonusPct, laser: s => s.tempLaserBonusPct,
  ricochet: s => s.tempRicochetBonusPct, echo: s => s.tempEchoBonusPct, crit: s => s.tempCritBonusPct,
};

/** Already on screen in the scene, so never again in the numbers line. */
const SHOWN_IN_SCENE: ReadonlySet<LabAttrId> = new Set<LabAttrId>(['coins', 'shields', 'board'] as LabAttrId[]);

interface EnemyBadgeInfo {
  abilityId: LabEnemyAbilityId;
  label: string;
  compactLabel: string;
  title: string;
  detail: string;
  icon: IconName;
  accent: string;
  tone: 'calm' | 'warn' | 'boss';
  memberName: string;
  isBoss: boolean;
}

const compactShellNumber = (n: number): string => {
  if (n >= 1_000_000_000) return `${Math.round(n / 100_000_000) / 10}B`.replace(/\.0B$/, 'B');
  if (n >= 1_000_000) return `${Math.round(n / 100_000) / 10}M`.replace(/\.0M$/, 'M');
  if (n >= 1_000) return `${Math.round(n / 100) / 10}k`.replace(/\.0k$/, 'k');
  return `${n}`;
};

/** Ultra-crisp live readout so 2–3 active challenge pills fit cleanly side-by-side on 375px mobile with zero truncation. */
const enemyCompactBadgeLabel = (id: LabEnemyAbilityId, fight: LabFightState, run: LabRunState, coop: boolean, tight = false): string => {
  const rt = (fight as LabFightRuntimeState).enemyRuntime;
  if (!rt) return labAbilityShortName(id);
  const traits = fight.activeAttributes.length;
  const secondsLeft = (fromMs: number, everySec: number) => Math.max(1, Math.ceil(everySec - Math.max(0, fight.elapsedMs - fromMs) / 1000));
  const strikesIn = () => secondsLeft(Math.max(fight.lastMatchAtMs, rt.lastStallStrikeAtMs), getStallStrikeSeconds(traits, run.difficulty, run.fighter));
  switch (id) {
    case 'gleam_warmup': return `+${GLEAM_WARMUP_COINS}¢`;
    case 'stall_striker': return tight ? `${strikesIn()}s` : `−1♥ ${strikesIn()}s`;
    case 'clock_thief': return `−${getClockThiefSeconds(run.difficulty)}s`;
    case 'board_shrinker': return fight.board.length <= BOARD_SHRINKER_MIN_SIZE
      ? `${fight.board.length}`
      : tight
        ? `${secondsLeft(rt.lastShrinkAtMs, getBoardShrinkIntervalSeconds(traits, run.difficulty))}s`
        : `−1 ${secondsLeft(rt.lastShrinkAtMs, getBoardShrinkIntervalSeconds(traits, run.difficulty))}s`;
    case 'thick_shell': return tight ? `<${compactShellNumber(getThickShellSize(fight.enemy))}` : `<${compactShellNumber(getThickShellSize(fight.enemy))} ½`;
    case 'crystal_locks':
    case 'boss_quill_star': {
      const left = fight.board.filter(c => c.isCrystalLocked).length;
      return left > 0 ? `${left}/${id === 'boss_quill_star' ? 3 : 2}` : '0';
    }
    case 'frost_locker': {
      const iced = fight.board.filter(c => (c.frozen ?? 0) > 0).length;
      return iced > 0 ? (tight ? `${iced}` : `Ice ${iced}`) : `${secondsLeft(rt.lastFrostAtMs, FROST_EVERY_MS / 1000)}s`;
    }
    case 'coin_pickpocket': return fight.stolenCoinsPot ? `+${fight.stolenCoinsPot * 2}¢` : (tight ? '2×¢' : 'Coins');
    case 'bomb_trapper': {
      const bomb = rt.activeBombs[0];
      return bomb ? `${secondsLeft(bomb.armedAtMs, bomb.fuseMs / 1000)}s` : 'Bomb';
    }
    case 'spike_trapper': return `×${fight.board.filter(c => c.isTrapSpike).length}`;
    case 'boss_tri_hydra': return `+${Math.round((HYDRA_RAINBOW_MULT - 1) * 100)}%`;
    case 'boss_all_brains': {
      const left = BRAIN_EVERY_SETS - rt.setsSinceBrainMatch;
      return left <= 1 ? (tight ? '!' : 'Brain!') : (tight ? `${left}` : `Brain ${left}`);
    }
    case 'boss_chrono_zero': {
      const { phase, phaseRemainingMs } = getChronoArchitectPhase(coop ? Date.now() : fight.elapsedMs);
      const sec = Math.max(1, Math.ceil(phaseRemainingMs / 1000));
      return phase === 'fast' ? (tight ? `+40%` : `+40% ${sec}s`) : (tight ? `${sec}s` : `${coop ? '0%' : 'Stop'} ${sec}s`);
    }
    case 'boss_void_maw': return tight ? `${strikesIn()}s` : `−2♥ ${strikesIn()}s`;
    case 'boss_draconis': return tight ? `${DRACONIS_EVERY_SETS - rt.draconisSetsSinceShift}` : `Shift ${DRACONIS_EVERY_SETS - rt.draconisSetsSinceShift}`;
  }
};

/** What the foe is up to right now, in two or three words under its health: the number to watch. */
const enemyBadgeLabel = (id: LabEnemyAbilityId, fight: LabFightState, run: LabRunState, coop: boolean): string | null => {
  const rt = (fight as LabFightRuntimeState).enemyRuntime;
  if (!rt) return null;
  const traits = fight.activeAttributes.length;
  const secondsLeft = (fromMs: number, everySec: number) => Math.max(1, Math.ceil(everySec - Math.max(0, fight.elapsedMs - fromMs) / 1000));
  const strikesIn = () => secondsLeft(Math.max(fight.lastMatchAtMs, rt.lastStallStrikeAtMs), getStallStrikeSeconds(traits, run.difficulty, run.fighter));
  const inSets = (n: number) => `${n} Set${n === 1 ? '' : 's'}`;
  switch (id) {
    case 'gleam_warmup': return `Shiny card +${GLEAM_WARMUP_COINS}¢`;
    case 'stall_striker': return `−1♥ in ${strikesIn()}s`;
    case 'clock_thief': return `Mistake −${getClockThiefSeconds(run.difficulty)}s`;
    case 'board_shrinker': return fight.board.length <= BOARD_SHRINKER_MIN_SIZE
      ? `${fight.board.length} cards left`
      : `−1 card in ${secondsLeft(rt.lastShrinkAtMs, getBoardShrinkIntervalSeconds(traits, run.difficulty))}s`;
    case 'thick_shell': return `Under ${getThickShellSize(fight.enemy)}: half`;
    case 'crystal_locks':
    case 'boss_quill_star': {
      const left = fight.board.filter(c => c.isCrystalLocked).length;
      return left > 0 ? `Crystals ${left}/${id === 'boss_quill_star' ? 3 : 2}` : 'Crystals broken!';
    }
    case 'frost_locker': {
      const iced = fight.board.filter(c => (c.frozen ?? 0) > 0).length;
      return iced > 0 ? `Frozen: ${iced}` : `Ice in ${secondsLeft(rt.lastFrostAtMs, FROST_EVERY_MS / 1000)}s`;
    }
    case 'coin_pickpocket': return fight.stolenCoinsPot ? `Win back ${fight.stolenCoinsPot * 2}¢` : 'Steals coins';
    case 'bomb_trapper': {
      const bomb = rt.activeBombs[0];
      return bomb ? `Bomb ${secondsLeft(bomb.armedAtMs, bomb.fuseMs / 1000)}s` : 'No bomb';
    }
    case 'spike_trapper': return `Spikes: ${fight.board.filter(c => c.isTrapSpike).length}`;
    case 'boss_tri_hydra': return `Rainbow +${Math.round((HYDRA_RAINBOW_MULT - 1) * 100)}%`;
    case 'boss_all_brains': {
      const left = BRAIN_EVERY_SETS - rt.setsSinceBrainMatch;
      return left <= 1 ? 'Brain now!' : `Brain in ${inSets(left)}`;
    }
    case 'boss_chrono_zero': {
      const { phase, phaseRemainingMs } = getChronoArchitectPhase(coop ? Date.now() : fight.elapsedMs);
      const sec = Math.max(1, Math.ceil(phaseRemainingMs / 1000));
      return phase === 'fast' ? `+40% · ${sec}s` : `${coop ? 'No bonus' : 'Clock stopped'} · ${sec}s`;
    }
    case 'boss_void_maw': {
      const shrinkPart = fight.board.length <= BOARD_SHRINKER_MIN_SIZE
        ? `${fight.board.length} cards`
        : `−1 card ${secondsLeft(rt.lastShrinkAtMs, getBoardShrinkIntervalSeconds(traits, run.difficulty))}s`;
      return `${shrinkPart} · −2♥ ${strikesIn()}s`;
    }
    case 'boss_draconis': return `New traits in ${inSets(DRACONIS_EVERY_SETS - rt.draconisSetsSinceShift)}`;
  }
};

const describeEnemyBadges = (
  fight: LabFightState,
  run: LabRunState,
  coop = false,
  shownSquadIdx = 0,
  koVisualIdx: number | null = null
): EnemyBadgeInfo[] => {
  const squad = getLabEnemySquad(fight.enemy);
  const rt = (fight as LabFightRuntimeState).enemyRuntime;
  if (squad.length > 1) {
    const clampedIdx = Math.max(0, Math.min(squad.length - 1, shownSquadIdx));
    const isKoBeat = koVisualIdx !== null && koVisualIdx === clampedIdx;
    const effectiveStart = isKoBeat ? Math.min(squad.length - 1, clampedIdx + 1) : clampedIdx;
    const surviving = squad.slice(effectiveStart);
    const isVisualLagging = clampedIdx < (fight.squadIndex ?? 0) || isKoBeat;
    const activeSet = !isVisualLagging && rt?.activeAbilities ? new Set(rt.activeAbilities) : null;
    const filtered = activeSet ? surviving.filter(m => activeSet.has(m.abilityId)) : surviving;
    const list = filtered.length > 0 ? filtered : surviving;
    const tight = list.length >= 3;
    return list.map(m => {
      const ab = m.ability ?? LAB_ENEMY_ABILITY_MAP[m.abilityId];
      const says = labFoeSays(ab.id, { traits: fight.activeAttributes, difficulty: run.difficulty, fighter: run.fighter, foe: fight.enemy, coop });
      return {
        abilityId: ab.id,
        label: enemyBadgeLabel(ab.id, fight, run, coop) ?? ab.name,
        compactLabel: enemyCompactBadgeLabel(ab.id, fight, run, coop, tight),
        title: ab.name,
        detail: says,
        icon: ab.icon,
        accent: ab.accent,
        tone: m.isBoss ? 'boss' : ab.isTrap ? 'warn' : 'calm',
        memberName: m.name,
        isBoss: m.isBoss,
      };
    });
  }
  const abilityId = fight.enemyAbilityId ?? fight.enemy.abilityId ?? rt?.activeAbilities[0];
  const ability = fight.enemy.ability ?? (abilityId ? LAB_ENEMY_ABILITY_MAP[abilityId] : undefined);
  if (!ability) return [];
  const says = labFoeSays(ability.id, { traits: fight.activeAttributes, difficulty: run.difficulty, fighter: run.fighter, foe: fight.enemy, coop });
  return [{
    abilityId: ability.id,
    label: enemyBadgeLabel(ability.id, fight, run, coop) ?? ability.name,
    compactLabel: enemyCompactBadgeLabel(ability.id, fight, run, coop),
    title: ability.name,
    detail: [says, labFoeAlso(fight.enemy, run.difficulty)].filter(Boolean).join(' '),
    icon: ability.icon,
    accent: ability.accent,
    tone: fight.enemy.isBoss ? 'boss' : ability.isTrap ? 'warn' : 'calm',
    memberName: fight.enemy.name,
    isBoss: fight.enemy.isBoss,
  }];
};

// ─── Pieces ──────────────────────────────────────────────────────────────────

const Notice: React.FC<{ text: string; color: string; icon: CraftIconName; reduced: boolean; testID?: string }> = ({ text, color, icon, reduced, testID }) => {
  const textScale = useTextScale();
  const px = scaleText(12, textScale);
  const shown = useSharedValue(0);
  const scale = useSharedValue<number>(reduced ? 1 : SCALE.starStart);
  useEffect(() => {
    shown.value = stayTiming(1, { duration: Math.round(MS.feedback / 2), easing: EASE.ui });
    if (!reduced) scale.value = withSpring(1, SPRING.lively);
    return () => { cancelAnimation(shown); cancelAnimation(scale); };
  }, [reduced, scale, shown]);
  const pop = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[s.notice, { backgroundColor: color }, pop]} testID={testID}>
      <CraftIcon name={icon} size={15} />
      <Text style={[s.noticeText, { fontSize: px, lineHeight: Math.round(px * 1.24) }]}>{text}</Text>
    </Animated.View>
  );
};

/** Calm static Big-Brain streak pip chip in the compact HUD line. */
const BigBrainPipChip: React.FC<{ pip: BigBrainHudPip; onPress: () => void }> = memo(function BigBrainPipChip({ pip, onPress }) {
  return (
    <TactilePressable
      testID={`lab-bb-pip-${pip.id}`}
      onPress={onPress}
      translateY={BTN_PRESS.smallTranslateY}
      hitSlop={{ top: 8, bottom: 8 }}
      style={[s.bbChip, pip.status === 'missed_floor' && s.bbChipDim, { borderColor: `${pip.accent}88` }]}
      accessibilityRole="button"
      accessibilityLabel={`${pip.name}: ${pip.progress} of ${pip.target}. Next: ${pip.nextLabel}`}
    >
      <Icon name={pip.icon} size={14} color={pip.accent} noShadow />
      <View style={s.bbDots}>
        {pip.pips.map((state, idx) => (
          <View
            key={idx}
            style={[
              s.bbDot,
              state === 'filled'
                ? { backgroundColor: pip.accent, borderColor: pip.accent }
                : state === 'next'
                  ? { backgroundColor: '#FFFDF7', borderColor: pip.accent }
                  : s.bbDotEmpty,
            ]}
          />
        ))}
      </View>
      {pip.earnsHint && <CraftIcon name="lightbulb" size={13} />}
    </TactilePressable>
  );
});

/** One piece of gear on the shelf. It hops on its beat of the chain; what it did is told around the big number. */
const GearChip: React.FC<{
  testID: string; icon: IconName; art?: LabArtRef; accent: string; label: string; count?: number; evolved?: boolean; isUnion?: boolean;
  /** Its turn in the chain, and which step that is: twice in a row is two hops. */
  now: boolean; nth: number; selected: boolean; reduced: boolean; onPress: () => void;
}> = memo(function GearChip({ testID, icon, art, accent, label, count = 1, evolved = false, isUnion = false, now, nth, selected, reduced, onPress }) {
  const textScale = useTextScale();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!now || reduced) { cancelAnimation(scale); scale.value = 1; return; }
    scale.value = SCALE.windup;
    scale.value = withSequence(withTiming(SCALE.reward, { duration: Math.round(MS.feedback * 0.6), easing: EASE.enter }), withSpring(1, SPRING.snappy));
    return () => cancelAnimation(scale);
  }, [now, nth, reduced, scale]);
  const hop = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - scale.value) * 26 }, { scale: scale.value }] }));
  return (
    <Animated.View style={[s.gearOuter, now ? s.gearOuterLive : null, hop]}>
      <TactilePressable testID={testID} onPress={onPress} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 3, bottom: 3, left: 1, right: 1 }}
        style={[s.gear, evolved && s.gearEvolved, isUnion && s.gearUnion, now ? { borderColor: accent, borderBottomColor: accent } : null, selected && s.gearSelected]}
        accessibilityRole="button" accessibilityState={{ selected }}
        accessibilityLabel={`${label}${isUnion ? ', fused union' : evolved ? ', evolved' : ''}${count > 1 ? `, ${count} of them` : ''}. What it does`}>
        {art?.kind === 'weapon'
          ? <WeaponArtIcon weaponId={art.id} fallbackIcon={icon} size={30} color={accent} />
          : art?.kind === 'item'
            ? <ItemArtIcon itemId={art.id} fallbackIcon={icon} size={30} color={accent} />
            : art?.kind === 'passive'
              ? <PassiveArtIcon passiveId={art.id} fallbackIcon={icon} size={30} color={accent} />
              : <Icon name={art?.kind === 'icon' ? art.name : icon} size={24} color={accent} noShadow />}
      </TactilePressable>
      {count > 1 && <View pointerEvents="none" style={s.gearCount}><Text style={[s.gearCountText, { fontSize: scaleText(11, textScale) }]}>{count}</Text></View>}
      {isUnion ? (
        <View pointerEvents="none" style={[s.gearCount, s.gearUnionBadge]}><Text style={[s.gearCountText, { fontSize: scaleText(11, textScale) }]}>⇄</Text></View>
      ) : evolved ? (
        <View pointerEvents="none" style={s.gearStar}><CraftIcon name="sparkles" size={15} /></View>
      ) : null}
    </Animated.View>
  );
});

// ─── The HUD ─────────────────────────────────────────────────────────────────

export const LabFightHud: React.FC<LabFightHudProps> = memo(function LabFightHud({
  run, fight, stats, attrs, anchors, biomeId, displayHp, hitNonce, lastHitDmg, displaySquadIdx, koVisualIdx = null, activeFoeAbility: _activeFoeAbility = null, step, chainIdx, runningDamage,
  fast, onToggleFast, onSkip, onOpenBuild, onOpenDamage, onExit, onHint, shieldNotice, traitNotice, chest = false, chestNotice = false,
  live, reduced, topInset, short, wide, slim = false, coop = false, team, news = null, offline = null, demo, demoTraits, onSkipDemo, learning = false, calm = false, hotSecs = 15, tip = null,
  inspect: controlledInspect, onInspectChange, onExplain,
}) {
  const textScale = useTextScale();
  const { width: winW } = useWindowDimensions();
  const [uncontrolledInspect, setUncontrolledInspect] = useState<LabInspect | null>(null);
  const isControlledInspect = onInspectChange !== undefined;
  const inspect = isControlledInspect ? (controlledInspect ?? null) : uncontrolledInspect;
  const setInspect = useCallback((next: LabInspect | null | ((prev: LabInspect | null) => LabInspect | null)) => {
    if (isControlledInspect) {
      const resolved = typeof next === 'function' ? next(controlledInspect ?? null) : next;
      onInspectChange?.(resolved);
    } else {
      setUncontrolledInspect(next);
    }
  }, [isControlledInspect, controlledInspect, onInspectChange]);
  const show = useCallback((next: LabInspect) => setInspect(prev => (prev?.key === next.key ? null : next)), [setInspect]);
  // A new Set (or a new fight) puts the card away (uncontrolled mode; controlled parent handles its own reset so rotation never drops it).
  useEffect(() => {
    if (!isControlledInspect) setUncontrolledInspect(null);
  }, [isControlledInspect, fight.matchHistory.length, run.floor]);

  const biome = getBiome(biomeId);
  const passive = getLabFighterPassive(run.fighter);
  const fighterFiring = step?.sourceRef === `fighter:${run.fighter}`;
  const secs = Math.ceil(fight.timeLeftMs / 1000);
  const playing = step !== null;
  const relics = [...new Set(run.relics)];
  const weaponSlots = useMemo(() => normalizeWeaponSlots(run), [run]);
  const numbers = calm ? [] : attrs.filter(a => !SHOWN_IN_SCENE.has(a.id));
  /** The place between your hero and the foe, where your friends stand. */
  const [friendsW, setFriendsW] = useState(0);
  const heroSize = short ? 62 : wide ? 84 : 76;
  const foeSize = short ? 68 : wide ? 96 : 88;
  const narrowLine = slim || winW < 360;
  // Beside the board the panel is never wider than a small phone.
  const compactTop = slim || wide || winW < 410;
  const tell = demo ? null : heroTell(run.fighter, fight), hearts = fight.caged ? 0 : run.hearts;

  // Honest manual Active Trait Multiplier (×1 / ×2 / ×8, crediting baseAttributes so Clarity Lens never nerfs!)
  const traitTierCount = Math.max(fight.activeAttributes.length, fight.baseAttributes?.length ?? 0);
  const traitMult = activeTraitMultiplier(traitTierCount);
  const enemySquad = useMemo(() => getLabEnemySquad(fight.enemy), [fight.enemy]);
  const isMultiSquad = !demo && enemySquad.length > 1;
  const shownSquadIdx = isMultiSquad
    ? Math.max(0, Math.min(enemySquad.length - 1, displaySquadIdx ?? fight.squadIndex ?? 0))
    : 0;
  const activeMember = enemySquad[shownSquadIdx] ?? enemySquad[0];
  const hasPerMemberHp = Boolean(isMultiSquad && fight.squadMaxHps && fight.squadMaxHps.length === enemySquad.length);
  const behindTargetHp = useMemo(() => {
    if (!hasPerMemberHp || !fight.squadMaxHps) return 0;
    let sum = 0;
    for (let i = shownSquadIdx + 1; i < fight.squadMaxHps.length; i++) sum += fight.squadMaxHps[i];
    return sum;
  }, [hasPerMemberHp, fight.squadMaxHps, shownSquadIdx]);
  const targetMaxHp = hasPerMemberHp && fight.squadMaxHps ? fight.squadMaxHps[shownSquadIdx] : fight.foeMaxHp;
  const targetDisplayHp = hasPerMemberHp
    ? koVisualIdx === shownSquadIdx
      ? 0
      : Math.max(0, Math.min(targetMaxHp, Math.round(displayHp - behindTargetHp)))
    : displayHp;
  const survivingCount = isMultiSquad ? Math.max(1, enemySquad.length - shownSquadIdx) : 1;

  const enemyBadges = useMemo(
    () => (demo ? [] : describeEnemyBadges(fight, run, coop, shownSquadIdx, koVisualIdx)),
    [demo, fight, run, coop, shownSquadIdx, koVisualIdx]
  );
  const enemyBadge = enemyBadges[0] ?? null;
  const squadInspect = useMemo<LabInspect | null>(() => {
    if (enemyBadges.length === 0) return null;
    if (!isMultiSquad) {
      const only = enemyBadges[0];
      return {
        key: `foe-ability:${fight.floor}`,
        title: only.title,
        kind: fight.enemy.name,
        body: only.detail,
        accent: only.accent,
        icon: only.icon,
      };
    }
    const allRows = enemySquad.map((m, idx) => {
      const ab = m.ability ?? LAB_ENEMY_ABILITY_MAP[m.abilityId];
      const detail = labFoeSays(ab.id, { traits: fight.activeAttributes, difficulty: run.difficulty, fighter: run.fighter, foe: fight.enemy, coop });
      const status: 'ko' | 'now' | 'waiting' = idx < shownSquadIdx || idx === koVisualIdx ? 'ko' : idx === shownSquadIdx ? 'now' : 'waiting';
      return {
        name: m.name,
        abilityName: ab.name,
        detail,
        icon: ab.icon,
        accent: ab.accent,
        isBoss: m.isBoss,
        status,
      };
    });
    const inspectAliveCount = allRows.filter(r => r.status !== 'ko').length;
    return {
      key: `foe-ability:${fight.floor}`,
      title: `${Math.max(1, inspectAliveCount)} of ${enemySquad.length} Foes Left`,
      kind: `Endless Floor ${fight.floor}`,
      body: allRows.filter(r => r.status !== 'ko').map(r => `${r.name}: ${r.detail}`).join(' '),
      accent: activeMember?.isBoss ? '#5B21B6' : enemyBadges[0].accent,
      icon: enemyBadges[0].icon,
      squadRows: allRows,
    };
  }, [enemyBadges, isMultiSquad, enemySquad, fight.floor, fight.activeAttributes, fight.enemy, run.difficulty, run.fighter, coop, shownSquadIdx, koVisualIdx, activeMember?.isBoss]);
  const bigBrainPips = useMemo(() => (demo ? [] : getBigBrainHudPips(run, fight)), [demo, run, fight]);
  const cairnNoMiddleSet = useMemo(() => {
    if (demo || run.fighter !== 'Cairn Turtle') return false;
    const slot = fight.cairnSlot ?? run.cairnSlot ?? HERO_CAIRN_SLOT;
    const middleCard = slot >= 0 && slot < fight.board.length ? fight.board[slot] : undefined;
    if (!middleCard) return false;
    return !findValidLabSets(fight.board, fight.activeAttributes).some(trio =>
      trio.some(c => c.id === middleCard.id)
    );
  }, [demo, run.fighter, run.cairnSlot, fight.cairnSlot, fight.board, fight.activeAttributes]);

  // Strict 3-Hint scarcity + Lethal Dare Trap lock (`canUseHintWithDare`) + calm >=12s / <25s gold highlight
  const dareRt = (fight as LabFightRuntimeState).dareRuntime ?? (run as LabRunRuntimeState).dareRuntime;
  const hintAllowedByDare = canUseHintWithDare(dareRt);
  const hintDisabled = run.hints <= 0 || Boolean(fight.caged) || !hintAllowedByDare;
  const waitedMs = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);
  const hintNudge = !hintDisabled && (waitedMs >= 12000 || secs <= hotSecs + 10);

  const passiveInfo: LabInspect = { key: 'fighter', title: passive.title, kind: run.fighter, body: labHeroBullets(run.fighter), accent: passive.accent, icon: passive.icon };
  const seenGearWeaponIds = new Set<string>();
  /** With friends the line between the foe and the team says the news; alone it lies over the scene. */
  const line: { text: string; color: string; icon: CraftIconName; testID?: string } | null = offline ? { text: offline, color: '#6B4A1E', icon: 'chain-link', testID: 'coop-offline' }
    : shieldNotice ? { text: 'Shield blocked it!', color: '#166534', icon: 'shield' }
    : traitNotice ? { text: traitNotice, color: '#5B21B6', icon: 'warning-tri', testID: 'lab-trait-shift-banner' }
    : chestNotice ? { text: 'Open it when you win!', color: '#92400E', icon: 'chest', testID: 'lab-chest-notice' }
    : news ? { text: news, color: '#1D5455', icon: team ? 'people' : 'sparkles', testID: 'lab-news' }
    : null;
  const sign = isMultiSquad && activeMember ? (
    <View style={s.squadSignRow}>
      <View style={s.squadSignNameWrap}>
        <Text
          style={[
            s.squadSign,
            {
              fontSize: scaleText(
                activeMember.name.length > 14
                  ? (short ? 11.5 : 12.5)
                  : activeMember.name.length > 11
                    ? (short ? 12 : 13)
                    : (short ? 13.5 : 14.5),
                textScale
              ),
            },
          ]}
          numberOfLines={1}
        >
          {activeMember.name}
        </Text>
      </View>
      <View
        style={s.squadPips}
        testID="lab-squad-progress"
        accessible
        accessibilityLabel={`Enemy ${shownSquadIdx + 1} of ${enemySquad.length}, ${survivingCount} left`}
      >
        {enemySquad.length <= 4 ? (
          enemySquad.map((m, idx) => {
            const dead = idx < shownSquadIdx || idx === koVisualIdx;
            const current = idx === shownSquadIdx && idx !== koVisualIdx;
            return (
              <View
                key={m.alienSlug}
                testID={`lab-squad-pip-${idx}`}
                style={[
                  s.squadPip,
                  dead
                    ? s.squadPipDead
                    : current
                      ? (m.isBoss ? s.squadPipBoss : s.squadPipNow)
                      : s.squadPipWaiting,
                ]}
              />
            );
          })
        ) : (
          <Text style={[s.squadPipCount, { fontSize: scaleText(10, textScale) }]}>
            {`${survivingCount}/${enemySquad.length}`}
          </Text>
        )}
      </View>
    </View>
  ) : (
    <LabSign text={fight.enemy.name} size={short ? 15 : 17} />
  );
  const health = (
    <View testID="lab-enemy-hp" style={team ? s.hpWide : s.hp}>
      <HpBar
        hp={targetDisplayHp}
        max={targetMaxHp}
        isBoss={isMultiSquad ? Boolean(activeMember?.isBoss) : fight.enemy.isBoss}
        reduced={reduced}
      />
    </View>
  );
  const abilities = (
    <>
      {enemyBadges.length === 1 && enemyBadge && squadInspect && (
        <TactilePressable
          testID="lab-enemy-ability-badge"
          onPress={() => show(squadInspect)}
          translateY={0}
          hitSlop={{ top: 4, bottom: 4, left: 6, right: 6 }}
          style={[
            s.abilityPill,
            enemyBadge.tone === 'boss' && s.abilityBoss,
            enemyBadge.tone === 'warn' && s.abilityWarn,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${enemyBadge.title}: ${enemyBadge.detail}`}
        >
          <Icon name={enemyBadge.icon} size={12} color={enemyBadge.tone === 'calm' ? enemyBadge.accent : '#FFFDF7'} noShadow />
          <Text
            style={[
              s.abilityText,
              enemyBadge.tone !== 'calm' && s.abilityTextLight,
              { fontSize: scaleText(11, textScale) },
            ]}
            numberOfLines={1}
          >
            {enemyBadge.label}
          </Text>
        </TactilePressable>
      )}
      {enemyBadges.length > 1 && squadInspect && (
        <View style={s.abilityRow} testID="lab-enemy-ability-badge">
          {enemyBadges.slice(0, enemyBadges.length >= 4 ? 2 : 3).map((b, idx) => (
            <TactilePressable
              key={b.abilityId}
              testID={`lab-enemy-ability-pill-${idx}`}
              onPress={() => show(squadInspect)}
              translateY={0}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
              style={[
                s.abilityPill,
                s.abilityPillCompact,
                b.tone === 'boss' && s.abilityBoss,
                b.tone === 'warn' && s.abilityWarn,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${b.memberName} (${b.title}): ${b.detail}`}
            >
              <Icon name={b.icon} size={11} color={b.tone === 'calm' ? b.accent : '#FFFDF7'} noShadow />
              <Text
                style={[
                  s.abilityText,
                  b.tone !== 'calm' && s.abilityTextLight,
                  { fontSize: scaleText(10.5, textScale) },
                ]}
                numberOfLines={1}
              >
                {b.compactLabel}
              </Text>
            </TactilePressable>
          ))}
          {enemyBadges.length >= 4 && (
            <TactilePressable
              testID="lab-enemy-ability-pill-more"
              onPress={() => show(squadInspect)}
              translateY={0}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
              style={[s.abilityPill, s.abilityPillCompact, s.abilityMore]}
              accessibilityRole="button"
              accessibilityLabel={`Show all ${enemyBadges.length} enemy challenges`}
            >
              <Text style={[s.abilityText, s.abilityTextLight, { fontSize: scaleText(10.5, textScale) }]}>
                {`+${enemyBadges.length - 2}`}
              </Text>
            </TactilePressable>
          )}
        </View>
      )}
    </>
  );
  const traits = (
    <View style={s.word} testID="lab-active-traits">
      {line && !team ? null
        : demo ? <LabTraitChips traits={demoTraits ?? fight.activeAttributes} />
        : (
          <TactilePressable testID="lab-rule-btn" translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }} style={s.ruleBtn}
            onPress={() => { livePick.forget(); show({ key: 'rule', title: SET_RULE, kind: '', body: '', accent: '#A16207', icon: 'lorc/light-bulb', rule: true }); }}
            accessibilityRole="button" accessibilityState={{ selected: inspect?.rule === true }} accessibilityLabel={`What is a Set? Manual sets deal ×${traitMult} damage`}>
            <LabTraitChips traits={fight.activeAttributes} />
            {!calm && <View
              testID="lab-trait-mult-pill"
              style={[
                s.multPill,
                traitMult >= 8 ? s.multPill4t : traitMult >= 2 ? s.multPill3t : s.multPill2t,
              ]}
            >
              <Text
                style={[
                  s.multText,
                  traitMult >= 8 ? s.multText4t : traitMult >= 2 ? s.multText3t : s.multText2t,
                  { fontSize: scaleText(11.5, textScale) },
                ]}
              >
                ×{traitMult}
              </Text>
            </View>}
            <View style={s.ruleMark}><Text style={[s.ruleMarkText, { fontSize: scaleText(11.5, textScale) }]}>?</Text></View>
          </TactilePressable>
        )}
    </View>
  );

  return (
    <View style={[s.root, wide && s.rootWide]}>
      <View style={[s.scene, wide && s.sceneWide, { paddingTop: topInset + 6 }]}>
        <View style={s.sceneArt}>
          <StageBackdrop biomeId={biome.id} skyColor={biome.colors.sky} groundColor={biome.colors.ground} inkColor={biome.colors.ink} compact hideBottomLip isLive={live} />
          <View pointerEvents="none" style={s.sceneShade} />
        </View>

        <LabTopRow onBack={onExit} backLabel={demo ? 'Main menu' : 'Leave the climb'} backTestID="lab-fight-exit" floor={demo ? undefined : run.floor} slim={compactTop}>
          {demo ? (
            <TactilePressable testID="lab-demo-skip" onPress={onSkipDemo} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }} style={s.skipDemo} accessibilityRole="button" accessibilityLabel="Skip the demo">
              <Text style={[s.skipDemoText, { fontSize: scaleText(14, textScale) }]}>Skip</Text>
            </TactilePressable>
          ) : (
            <>
            <View ref={anchors.ref('coins')} collapsable={false}><LabTag icon="coin" value={run.coins} label={`${run.coins} coins`} size={compactTop ? 'slim' : 'normal'} testID="lab-hud-coins" /></View>
            <View ref={anchors.ref('clock')} collapsable={false}><LabTag icon="stopwatch" value={secs} label={`${secs} seconds left`} size={compactTop ? 'slim' : 'normal'} hot={secs <= hotSecs} /></View>
            <TactilePressable
              testID="lab-hint-btn"
              onPress={onHint}
              disabled={hintDisabled}
              translateY={BTN_PRESS.smallTranslateY}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 4 }}
              accessibilityRole="button"
              accessibilityState={{ disabled: hintDisabled }}
              accessibilityLabel={!hintAllowedByDare ? 'Hints locked while lethal trap is armed' : `Hint, ${run.hints} left`}
              style={[s.hint, compactTop && s.hintSlim, hintNudge && s.hintNudge, hintDisabled && s.off, !hintAllowedByDare && s.hintLocked]}
            >
              <CraftIcon name={hintAllowedByDare ? 'lightbulb' : 'lock'} size={compactTop ? 15 : 18} />
              <Text style={[s.hintText, { fontSize: scaleText(compactTop ? 12.5 : 14, textScale) }]}>{run.hints}</Text>
            </TactilePressable>
            </>
          )}
        </LabTopRow>

        {team && (
          <View style={s.together}>
            <View style={s.togetherFoe}>{sign}{health}</View>
            <View style={s.togetherLine}>{line ? <Notice key={line.text} {...line} reduced={reduced} /> : <>{abilities}{traits}</>}</View>
          </View>
        )}

        <View style={[s.stage, { minHeight: foeSize + 8 }]}>
          <View style={s.heroSide}>
            <View ref={anchors.ref('fighter')} collapsable={false} style={s.heroWrap}>
              <TactilePressable testID="lab-fighter-stage-btn" onPress={() => show(passiveInfo)} accessibilityRole="button" accessibilityLabel={`${run.fighter}. What they do`}>
                <FighterAvatar character={run.fighter} size={heroSize} mood={fighterFiring || playing ? 'victory' : 'idle'} lightweight paperCutout showStandeeBase />
              </TactilePressable>
              {team && calm && <View pointerEvents="none" style={s.tell}><View style={s.you}><Text style={[s.youText, { fontSize: scaleText(11.5, textScale) }]}>You</Text></View></View>}
              {!demo && !calm && (
                <View pointerEvents="none" style={s.tell}>
                  <LabHeroTell run={run} fight={fight} stats={stats} tell={tell} reduced={reduced} />
                </View>
              )}
              <View pointerEvents="none" ref={anchors.ref('chest')} collapsable={false} style={[s.chest, { width: heroSize * 0.5, height: heroSize * 0.5, left: heroSize * 0.62 }]}>
                {chest && <LabChestCarried size={heroSize * 0.5} reduced={reduced} />}
              </View>
            </View>
          </View>

          {team ? (
            <View style={s.friends} onLayout={e => setFriendsW(Math.floor(e.nativeEvent.layout.width))}>{friendsW > 0 && team(friendsW)}</View>
          ) : (
            <View style={s.middle}>{sign}{health}{abilities}{traits}</View>
          )}

          <View ref={anchors.ref('foe')} collapsable={false} style={s.foe}>
            {isMultiSquad && squadInspect ? (
              <TactilePressable
                testID="lab-enemy-stage-btn"
                onPress={() => show(squadInspect)}
                translateY={0}
                accessibilityRole="button"
                accessibilityLabel={`${survivingCount} of ${enemySquad.length} foes left: ${enemySquad.slice(shownSquadIdx).map(m => m.name).join(', ')}. Tap for all challenges`}
              >
                <LabEnemySquadStage
                  squad={enemySquad}
                  activeIndex={shownSquadIdx}
                  defeatedCount={shownSquadIdx}
                  koMemberIndex={koVisualIdx}
                  size={foeSize}
                  mode="fight"
                  hp={targetDisplayHp}
                  maxHp={targetMaxHp}
                  hitReactionNonce={hitNonce}
                  lastHitDamage={lastHitDmg}
                  reduced={reduced}
                  testID="lab-enemy-squad"
                />
              </TactilePressable>
            ) : (
              <EnemyAvatar enemy={fight.enemy.enemy} size={foeSize} hp={displayHp} maxHp={fight.foeMaxHp} hitReactionNonce={hitNonce} lastHitDamage={lastHitDmg ?? undefined} lightweight paperCutout showStandeeBase />
            )}
          </View>
        </View>
        {line && !team && <View pointerEvents="none" style={s.noticeOverlay}><Notice key={line.text} {...line} reduced={reduced} /></View>}
        <StageAtmosphereOverlay biomeId={biome.id} compact isLive={live} />
      </View>

      <View style={s.under}>
      {(!demo || run.weapons.length > 0) && <View style={[s.shelf, wide && s.shelfWide]} testID="lab-gear-rail">
        <View pointerEvents="none" style={s.shelfTexture}><PaperTextureLayer tone="kraft" opacity={0.3} /></View>
        {!demo && <View style={s.life}>
          <View ref={anchors.ref('hearts')} collapsable={false}><LabTag icon="heart" value={hearts} label={`${hearts} hearts`} size={fight.shields > 0 ? 'slim' : 'big'} hot={hearts <= 1} /></View>
          {fight.shields > 0 && <LabTag icon="shield" value={fight.shields} label={`${fight.shields} shields`} testID="lab-hud-shields" size="slim" />}
        </View>}
        <View style={s.gearScrollWrap}>
        <ScrollView horizontal={!wide} showsHorizontalScrollIndicator={false} contentContainerStyle={[s.gearRow, wide && s.lineWrap]} style={s.gearScroll} onScrollEndDrag={() => anchors.measure()} onMomentumScrollEnd={() => anchors.measure()}>
          {weaponSlots.map((slot, idx) => {
            const w = LAB_WEAPON_MAP.get(slot.id);
            if (!w) return null;
            const isUnion = Boolean(slot.unionId || slot.unionPartnerId);
            const branch = slot.evolvedBranch ?? getLabWeaponEvoBranch(run, slot.id) ?? undefined;
            const evolved = Boolean(isUnion || branch || run.evolvedWeapons.includes(slot.id));
            const union = isUnion ? composeAnyWeaponUnion(slot.id, slot.unionPartnerId ?? slot.id) : null;
            const unionInfo = union ? labUnionItemInfo(union) : null;
            const title = isUnion
              ? (slot.unionName ?? unionInfo?.name ?? w.name)
              : evolved
                ? (branch === 'B' ? w.evolutionB.name : w.evolutionA.name)
                : w.name;
            const icon = isUnion ? (unionInfo?.icon ?? w.icon) : (evolved && branch === 'B' && w.evolutionB.icon ? w.evolutionB.icon : w.icon);
            const art = isUnion
              ? resolveLabItemArt('union', union?.id ?? slot.unionId ?? slot.id, icon)
              : resolveLabItemArt('weapon', slot.id, icon);
            const accent = isUnion ? (unionInfo?.accent ?? w.accent) : w.accent;
            const body: string | Bullets = isUnion
              ? (unionInfo?.bullets ?? union?.desc ?? w.summary)
              : (labWeaponBullets(slot.id, evolved, branch ?? 'A') ?? w.summary);
            const firstOfId = !seenGearWeaponIds.has(slot.id);
            seenGearWeaponIds.add(slot.id);
            const tid = firstOfId ? `lab-belt-weapon-${slot.id}` : `lab-belt-weapon-${slot.id}-${idx}`;
            return (
              <View key={slot.uid} ref={firstOfId ? anchors.ref(`weapon:${slot.id}`) : undefined} collapsable={false}>
                <GearChip
                  testID={tid}
                  icon={icon}
                  art={art}
                  accent={accent}
                  label={title}
                  evolved={evolved}
                  isUnion={isUnion}
                  now={step?.sourceRef === `weapon:${slot.id}`}
                  nth={chainIdx}
                  selected={inspect?.key === slot.uid}
                  reduced={reduced}
                  onPress={() => show({
                    key: slot.uid,
                    title,
                    kind: isUnion ? 'Fused Union' : evolved ? `Evolved (Branch ${branch ?? 'A'})` : 'Weapon',
                    body,
                    accent,
                    icon,
                    art,
                    about: explainSlot(run, slot),
                  })}
                />
              </View>
            );
          })}
          {relics.map(id => {
            const r = LAB_RELIC_MAP.get(id);
            if (!r) return null;
            const art = resolveLabItemArt('relic', id, r.icon, r.artId);
            return (
              <View key={id} ref={anchors.ref(`passive:${id}`)} collapsable={false}>
                <GearChip testID={`lab-belt-relic-${id}`} icon={r.icon} art={art} accent={r.accent} label={r.name} count={run.relics.filter(x => x === id).length}
                  now={step?.sourceRef === `relic:${id}`} nth={chainIdx} selected={inspect?.key === id} reduced={reduced}
                  onPress={() => show({ key: id, title: r.name, kind: 'Item', body: LAB_RELIC_BULLETS[id] ?? r.summary, accent: r.accent, icon: r.icon, art, about: explainRelic(id) })} />
              </View>
            );
          })}
        </ScrollView>
        {!wide && <View pointerEvents="none" style={s.gearFadeRight} />}
        </View>
        {!demo && <TactilePressable testID="lab-open-build" onPress={onOpenBuild} style={s.build} accessibilityRole="button" accessibilityLabel={`My build: ${run.weapons.length} weapons, ${run.relics.length} items`}>
          <CraftIcon name="briefcase" size={21} />
          <Text style={[s.buildText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>Build</Text>
        </TactilePressable>}
      </View>}

      {demo ?? <View style={[s.line, wide && s.lineWide]} testID="lab-chain-ticker">
        <LabLearnLine traits={fight.activeAttributes} on={learning} reduced={reduced} narrow={narrowLine}>
        {!calm && !playing && !tip && runningDamage > 0 && (
          <Anchor name="lastSet">
          <TactilePressable testID="lab-open-breakdown" onPress={onOpenDamage} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }} style={s.last}
            accessibilityRole="button" accessibilityLabel={`Last Set: ${runningDamage} damage. See where it came from`}>
            <CraftIcon name="fist" size={16} />
            <Text style={[s.lastText, { fontSize: scaleText(13, textScale) }]}>{runningDamage.toLocaleString('en-US')}</Text>
            <Text style={[s.lastArrow, { fontSize: scaleText(13, textScale) }]}>›</Text>
          </TactilePressable>
          </Anchor>
        )}
        <View style={s.lineScrollWrap}>
        <ScrollView horizontal={!wide} showsHorizontalScrollIndicator={false} style={s.lineScroll} contentContainerStyle={[s.lineRow, wide && s.lineWrap]} testID="lab-live-stats">
          {!playing && tip && <Text testID="lab-tip" style={[s.tip, { fontSize: scaleText(14.5, textScale) }]} numberOfLines={1}>{tip}</Text>}
          {(playing || !tip) && bigBrainPips.map(pip => (
            <BigBrainPipChip
              key={pip.id}
              pip={pip}
              onPress={() => show({
                key: `bb:${pip.id}`,
                title: `${pip.name} (${pip.progress}/${pip.target})`,
                kind: pip.earnsHint ? 'Big-Brain Challenge · +1 Hint' : 'Big-Brain Challenge',
                body: `Next: ${pip.nextLabel}.${pip.breatherLabel ? ` ${pip.breatherLabel}.` : ''}`,
                accent: pip.accent,
                icon: pip.icon,
              })}
            />
          ))}
          {(playing || !tip) && numbers.map(a => {
              const value = formatLabStatValue(a.id, stats, fight, true);
              const extra = TEMP_BONUS[a.id]?.(stats) ?? 0;
              return (
                <TactilePressable key={a.id} testID={`lab-stat-${a.id}`} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }}
                  onPress={() => show({ key: a.id, title: `${a.label.replace(/ %$/, '')} ${value}`, kind: extra > 0 ? `${extra}% of it is for this floor only` : a.persistence === 'wave' ? 'This floor only' : 'Kept all climb', body: LAB_WORD_MEANINGS[a.id], accent: a.color, icon: a.icon })}
                  accessibilityRole="button" accessibilityLabel={`${a.label} ${value}`} style={[s.stat, isLabStatOverflow(a.id, stats) && s.statOver]}>
                  <Icon name={a.icon} size={15} color={a.color} noShadow />
                  <Text style={[s.statValue, { fontSize: scaleText(12.5, textScale) }]}>{value}</Text>
                </TactilePressable>
              );
            })}
          {!playing && cairnNoMiddleSet && (
            <View testID="lab-cairn-no-middle-cue" style={[s.stat, s.statCairnCalm]}>
              <Text style={[s.statValue, { fontSize: scaleText(12, textScale) }]}>No middle Set — clear any Set</Text>
            </View>
          )}
          {!playing && fight.simplifiedTrait && (
            <View style={[s.stat, s.statClear]}><Text style={[s.statValue, { fontSize: scaleText(12.5, textScale) }]}>No {fight.simplifiedTrait}: {fight.clarityMatchesLeft} left</Text></View>
          )}
          {!playing && !tip && numbers.length === 0 && bigBrainPips.length === 0 && (calm || !runningDamage) && (
            <Text style={[s.quiet, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>Find a Set. Your weapons do the rest!</Text>
          )}
        </ScrollView>
        {!wide && <View pointerEvents="none" style={s.lineFadeRight} />}
        </View>
        </LabLearnLine>
        {playing && (
          <TactilePressable testID="lab-chain-skip" onPress={onSkip} hitSlop={{ top: 8, bottom: 8 }} style={s.speed} accessibilityRole="button" accessibilityLabel="Skip to the end of the chain">
            <Text style={[s.speedText, { fontSize: scaleText(12.5, textScale) }]}>Skip</Text>
          </TactilePressable>
        )}
        {!calm && <TactilePressable testID="lab-speed-toggle" onPress={onToggleFast} hitSlop={{ top: 8, bottom: 8, right: 6 }} style={[s.speed, fast && s.speedOn]} accessibilityRole="button" accessibilityState={{ selected: fast }}
          accessibilityLabel={fast ? 'Chains play at double speed. Tap for normal' : 'Chains play at normal speed. Tap for double'}>
          <Text style={[s.speedText, { fontSize: scaleText(12.5, textScale) }, fast && s.onColor]}>{fast ? '2×' : '1×'}</Text>
        </TactilePressable>}
      </View>}
      {!demo && <LabMissNote traits={fight.activeAttributes} reduced={reduced} narrow={narrowLine} />}
      </View>

      {(() => {
        const liveInspect = inspect?.key === squadInspect?.key && squadInspect ? squadInspect : inspect;
        if (!liveInspect) return null;
        return (
        <View style={[s.inspectWrap, wide && s.inspectWrapWide]} pointerEvents="box-none">
          <TactilePressable onPress={() => setInspect(null)} testID="lab-inspect-banner" style={[s.inspect, PAPER_SHADOW.lg, { borderColor: liveInspect.accent }, liveInspect.about && onExplain ? cardTabs.card : null]} accessibilityRole="button" accessibilityLabel={`${liveInspect.title}. ${typeof liveInspect.body === 'string' ? `${liveInspect.body}.` : labBulletsText(liveInspect.body)} Tap to close`}>
            {liveInspect.rule ? (
              <View style={s.inspectCol} testID="lab-rule-card">
                <Text style={[s.inspectTitle, s.ruleTitle, { fontSize: scaleText(17, textScale) }]}>{liveInspect.title}</Text>
                <LabRuleTable traits={fight.activeAttributes} narrow={narrowLine} />
              </View>
            ) : liveInspect.squadRows ? (
              <View style={s.inspectCol} testID="lab-squad-inspect-card">
                <View style={s.squadInspectHead}>
                  <Text style={[s.inspectTitle, { fontSize: scaleText(16, textScale) }]}>{liveInspect.title}</Text>
                  <Text style={[s.inspectKind, { fontSize: scaleText(11.5, textScale) }]}>{liveInspect.kind}</Text>
                </View>
                <View style={s.squadInspectList}>
                  {liveInspect.squadRows.map((row, idx) => (
                    <View
                      key={`${row.name}-${idx}`}
                      style={[s.squadInspectRow, row.status === 'ko' && s.squadInspectRowKo]}
                      testID={`lab-squad-inspect-row-${idx}`}
                    >
                      <View style={[s.squadInspectIcon, { borderColor: `${row.accent}88`, backgroundColor: row.isBoss ? '#F3E8FF' : '#FFFFFF' }]}>
                        <Icon name={row.icon} size={18} color={row.status === 'ko' ? '#9C8B76' : row.accent} noShadow />
                      </View>
                      <View style={s.squadInspectTextCol}>
                        <View style={s.squadInspectNameRow}>
                          <Text
                            style={[s.squadInspectName, row.status === 'ko' && s.squadInspectNameKo, { fontSize: scaleText(13.5, textScale) }]}
                            numberOfLines={1}
                          >
                            {row.name}
                          </Text>
                          {row.status === 'ko' ? (
                            <View style={s.squadKoTag}>
                              <Text style={[s.squadBossTagText, { fontSize: scaleText(9.5, textScale) }]}>KO</Text>
                            </View>
                          ) : row.status === 'now' ? (
                            <View style={s.squadNowTag}>
                              <Text style={[s.squadBossTagText, { fontSize: scaleText(9.5, textScale) }]}>NOW</Text>
                            </View>
                          ) : null}
                          {row.isBoss && row.status !== 'ko' && (
                            <View style={s.squadBossTag}>
                              <Text style={[s.squadBossTagText, { fontSize: scaleText(9.5, textScale) }]}>BOSS</Text>
                            </View>
                          )}
                        </View>
                        <LabSentence text={row.status === 'ko' ? 'Knocked out! Effect stopped.' : row.detail} size={13} />
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : <>
            <View style={[s.inspectArt, { borderColor: `${liveInspect.accent}66` }]}>
              {liveInspect.art?.kind === 'weapon'
                ? <WeaponArtIcon weaponId={liveInspect.art.id} fallbackIcon={liveInspect.icon} size={44} color={liveInspect.accent} />
                : liveInspect.art?.kind === 'item'
                  ? <ItemArtIcon itemId={liveInspect.art.id} fallbackIcon={liveInspect.icon} size={40} color={liveInspect.accent} />
                  : liveInspect.art?.kind === 'passive'
                    ? <PassiveArtIcon passiveId={liveInspect.art.id} fallbackIcon={liveInspect.icon} size={38} color={liveInspect.accent} />
                    : liveInspect.art?.kind === 'icon'
                      ? <Icon name={liveInspect.art.name} size={34} color={liveInspect.accent} noShadow />
                      : liveInspect.artId
                        ? <WeaponArtIcon weaponId={liveInspect.artId} fallbackIcon={liveInspect.icon} size={44} color={liveInspect.accent} />
                        : liveInspect.passiveArtId
                          ? <PassiveArtIcon passiveId={liveInspect.passiveArtId} fallbackIcon={liveInspect.icon} size={38} color={liveInspect.accent} />
                          : <Icon name={liveInspect.icon} size={34} color={liveInspect.accent} noShadow />}
            </View>
            <View style={s.inspectCol}>
              <Text style={[s.inspectTitle, { fontSize: scaleText(17, textScale) }]}>{liveInspect.title}</Text>
              {typeof liveInspect.body === 'string' ? <LabSentence text={liveInspect.body} size={14.5} /> : <LabBullets bullets={liveInspect.body} size={15} testID="lab-inspect-bullets" />}
              <Text style={[s.inspectKind, { fontSize: scaleText(12, textScale) }]}>{liveInspect.kind}{coop && liveInspect.key === 'fighter' ? ' (you)' : ''}</Text>
            </View>
            </>}
          </TactilePressable>
          {liveInspect.about && onExplain && (
            <View style={[cardTabs.column, s.inspectTab]}>
              <LabCardTab testID="lab-inspect-why" icon="why" word="Info" tone="why" onPress={() => { const about = liveInspect.about!; setInspect(null); onExplain(about); }} accessibilityLabel={`How ${liveInspect.title} works`} />
            </View>
          )}
        </View>
        );
      })()}
    </View>
  );
});

const s = StyleSheet.create({
  root: { position: 'relative', zIndex: 20, width: '100%' },
  rootWide: { gap: 10 },
  scene: { position: 'relative', paddingHorizontal: 8, gap: 2 },
  sceneWide: { borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: PAPER.kraftDark, paddingBottom: 6 },
  sceneArt: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  sceneShade: { position: 'absolute', left: 0, right: 0, top: 0, height: 64, backgroundColor: 'rgba(255, 246, 224, 0.2)' },
  hint: { height: 42, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 8, borderRadius: 13, backgroundColor: PAPER.goldLight, borderWidth: 2, borderBottomWidth: 4, borderColor: '#8A5A0B' },
  hintSlim: { height: 32, minWidth: 38, paddingHorizontal: 5, borderRadius: 10, borderBottomWidth: 3 },
  hintNudge: { backgroundColor: '#FDE047', borderColor: '#B45309' },
  hintLocked: { backgroundColor: '#E7DDD0', borderColor: '#8C7355' },
  skipDemo: { height: 38, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 13, backgroundColor: 'rgba(255, 250, 238, 0.86)', borderWidth: 1.75, borderColor: '#B98B58' },
  skipDemoText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  hintText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  off: { opacity: 0.45 },
  stage: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, zIndex: 2 },
  heroWrap: { alignItems: 'center' },
  chest: { position: 'absolute', bottom: 0, zIndex: 3 },
  tell: { marginTop: -6, zIndex: 4 },
  you: { alignSelf: 'center', height: 17, justifyContent: 'center', paddingHorizontal: 7, borderRadius: 9, backgroundColor: 'rgba(255, 250, 238, 0.96)' },
  youText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  heroSide: { flexDirection: 'row', alignItems: 'flex-end' },
  middle: { flex: 1, minWidth: 0, alignSelf: 'center', alignItems: 'center', gap: 3 },
  squadSignRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, maxWidth: '100%' },
  squadSignNameWrap: { flexShrink: 1, minWidth: 0 },
  squadSign: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: PAPER.ink,
    textAlign: 'center',
    backgroundColor: 'rgba(255, 250, 238, 0.96)',
    borderRadius: 9,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 2,
    maxWidth: '100%',
  },
  squadPips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    paddingHorizontal: 4,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 250, 238, 0.94)',
    borderWidth: 1.25,
    borderColor: '#CBB89A',
  },
  squadPip: { width: 6, height: 6, borderRadius: 3, borderWidth: 1.25 },
  squadPipNow: { backgroundColor: '#DC2626', borderColor: INK, transform: [{ scale: 1.15 }] },
  squadPipBoss: { backgroundColor: '#7C3AED', borderColor: INK, transform: [{ scale: 1.15 }] },
  squadPipWaiting: { backgroundColor: '#8C7355', borderColor: '#5B4632' },
  squadPipDead: { backgroundColor: 'transparent', borderColor: '#C4B5A0', opacity: 0.45 },
  squadPipCount: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  hp: { alignSelf: 'stretch' },
  hpWide: { flex: 1, minWidth: 0 },
  // With friends: one foe over the whole width, and under it the team on its left and the foe on its right.
  together: { gap: 3, zIndex: 3, paddingTop: 2 },
  togetherFoe: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  togetherLine: { height: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  friends: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-end' },
  abilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 20,
    maxWidth: '100%',
  },
  abilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 20,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 250, 238, 0.94)',
    borderWidth: 1.25,
    borderColor: '#CBB89A',
    maxWidth: '100%',
  },
  abilityPillCompact: {
    gap: 3,
    paddingHorizontal: 6,
    flexShrink: 1,
  },
  abilityMore: { backgroundColor: INK, borderColor: INK },
  abilityBoss: { backgroundColor: '#5B21B6', borderColor: '#3B0764' },
  abilityWarn: { backgroundColor: '#991B1B', borderColor: '#7F1D1D' },
  abilityText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1, fontVariant: ['tabular-nums'] },
  abilityTextLight: { color: '#FFFDF7' },
  word: { height: 32, flexShrink: 0, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  foe: { marginRight: -2 },
  ruleBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  multPill: { height: 22, paddingHorizontal: 7, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  multPill2t: { backgroundColor: '#FFF8E7', borderColor: '#CBB89A' },
  multPill3t: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  multPill4t: { backgroundColor: '#5B21B6', borderColor: '#3B0764' },
  multText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },
  multText2t: { color: '#5B4632' },
  multText3t: { color: '#92400E' },
  multText4t: { color: '#FEF08A' },
  ruleMark: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.goldLight, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#8A5A0B' },
  ruleMarkText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  ruleTitle: { textAlign: 'center' },
  under: { position: 'relative', zIndex: 4 },
  tip: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#6B4A1E' },
  // Centered full-width status toast overlay so banners wrap cleanly and never clip at 320/375px.
  noticeOverlay: { position: 'absolute', left: 0, right: 0, bottom: 4, alignItems: 'center', justifyContent: 'center', zIndex: 14 },
  notice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 28, paddingLeft: 9, paddingRight: 11, paddingVertical: 4, borderRadius: 14, maxWidth: '92%', alignSelf: 'center', borderWidth: 1.25, borderColor: 'rgba(255, 253, 247, 0.35)' },
  noticeText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', flexShrink: 1, textAlign: 'center' },
  shelf: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 56, paddingHorizontal: 8, backgroundColor: '#8A6239', borderTopWidth: 3, borderTopColor: '#B98B58', borderBottomWidth: 4, borderBottomColor: '#5B3E20', zIndex: 4 },
  shelfWide: { borderRadius: 14, height: 'auto', minHeight: 56, paddingVertical: 6 },
  shelfTexture: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  life: { gap: 2, minWidth: 46 },
  gearScrollWrap: { flex: 1, minWidth: 0, position: 'relative' },
  gearScroll: { flex: 1 },
  gearRow: { alignItems: 'center', gap: 5, paddingLeft: 2, paddingRight: 14, paddingVertical: 5 },
  gearFadeRight: { position: 'absolute', top: 2, bottom: 2, right: 0, width: 10, backgroundColor: 'rgba(138, 98, 57, 0.55)', borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  gearOuter: { position: 'relative' },
  gearOuterLive: { zIndex: 10 },
  gear: { width: 42, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: '#CBB28B' },
  gearEvolved: { backgroundColor: '#F1E8FF', borderColor: '#7C3AED' },
  gearUnion: { backgroundColor: '#FEF3C7', borderColor: '#B45309' },
  gearSelected: { backgroundColor: PAPER.goldLight, borderColor: INK },
  gearCount: { position: 'absolute', right: -4, bottom: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: INK },
  gearUnionBadge: { backgroundColor: '#92400E', top: -4, bottom: undefined },
  gearCountText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  gearStar: { position: 'absolute', right: -4, top: -4 },
  build: { width: 50, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.goldLight, borderWidth: 2, borderBottomWidth: 4, borderColor: '#5B3E20' },
  buildText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 9 },
  lineWide: { height: 'auto', minHeight: 38, paddingHorizontal: 0 },
  lineScrollWrap: { flex: 1, minWidth: 0, position: 'relative' },
  lineScroll: { flex: 1 },
  lineRow: { alignItems: 'center', gap: 5, paddingLeft: 2, paddingRight: 14 },
  lineFadeRight: { position: 'absolute', top: 2, bottom: 2, right: 0, width: 10, backgroundColor: 'rgba(247, 239, 216, 0.72)' },
  lineWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  bbChip: {
    height: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    borderRadius: 14,
    backgroundColor: '#F5F0FF',
    borderWidth: 1.5,
  },
  bbChipDim: { opacity: 0.5 },
  bbDots: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  bbDot: { width: 7, height: 7, borderRadius: 3.5, borderWidth: 1.5 },
  bbDotEmpty: { backgroundColor: 'transparent', borderColor: '#C4B5A0' },
  stat: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 14, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderColor: '#D9C7A6' },
  statOver: { backgroundColor: '#FFEDD5', borderColor: '#C2410C' },
  statClear: { backgroundColor: '#E0F2FE', borderColor: '#0369A1' },
  statCairnCalm: { backgroundColor: '#FFF8E7', borderColor: '#B45309' },
  statValue: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  onColor: { color: '#FFFDF7' },
  quiet: { flexShrink: 1, fontFamily: BODY_FONT, fontWeight: '700', color: '#5C4A3A' },
  last: { height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 6, paddingRight: 8, borderRadius: 10, backgroundColor: '#7F1D1D', borderBottomWidth: 3, borderBottomColor: '#450A0A' },
  lastText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', fontVariant: ['tabular-nums'] },
  lastArrow: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FECACA' },
  speed: { height: 30, minWidth: 36, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#B79A6E' },
  speedOn: { backgroundColor: '#0F766E', borderColor: '#134E4A' },
  speedText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  inspectWrap: { position: 'absolute', left: 8, right: 8, top: '100%', zIndex: 40, flexDirection: 'row', maxWidth: 560, alignSelf: 'center' },
  inspectTab: { paddingVertical: 10 },
  inspectWrapWide: { position: 'relative', left: 0, right: 0, top: 0 },
  inspect: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#FFFAEE', borderWidth: 2.5, borderBottomWidth: 5 },
  inspectArt: { width: 62, height: 62, borderRadius: 14, borderWidth: 1.5, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  inspectCol: { flex: 1, minWidth: 0, gap: 5 },
  inspectTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  inspectKind: { fontFamily: BODY_FONT, fontWeight: '800', color: '#6B5744' },
  squadInspectHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  squadInspectList: { gap: 8 },
  squadInspectRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  squadInspectRowKo: { opacity: 0.52 },
  squadInspectIcon: { width: 34, height: 34, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  squadInspectTextCol: { flex: 1, minWidth: 0, gap: 1 },
  squadInspectNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  squadInspectName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1 },
  squadInspectNameKo: { textDecorationLine: 'line-through', color: '#786652' },
  squadKoTag: { backgroundColor: '#786652', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  squadNowTag: { backgroundColor: '#DC2626', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  squadBossTag: { backgroundColor: '#5B21B6', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  squadBossTagText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
});
