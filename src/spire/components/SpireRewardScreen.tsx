/**
 * Starfall Summit — Staged Post-Battle Victory & Brotato-Style Draft Screens.
 *
 * Step flow per victory:
 *   1. `results`   — Fight outcome, remaining timer, Challenge results, Co-Op damage comparison & Replay
 *   2. `weapon`    — Dedicated 3-card Weapon Draft (multi-reroll + Swap + WeaponExplainer)
 *   3. `skill`     — Dedicated 3-card Fighter Skill Draft (when offered)
 *   4. `evolution` — Dedicated 3-card Elite/Boss Weapon Evolution Draft (choose 1 of 3)
 *   5. `passive`   — Act 2 Boss Victory Reward: choose 1 of your fighter's 3 mutually-exclusive Passives
 *
 * Act 3 Final Boss (non-Endless) skips all upgrade stages and finishes immediately!
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type ScrollView } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { COLORS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { useColorblind } from '@/utils/cardColors';
import { SCALE, SPRING } from '@/utils/motion';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';
import { armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import { getBiome } from '@/adventure/data/biomes';
import {
  evolutionConditionText,
  getWeaponEvolution,
} from '@/adventure/data/evolutions';
import { foeDisplay } from '@/adventure/data/foes';
import { getScalingPassive } from '@/adventure/data/passives';
import { getSkillNode } from '@/adventure/data/skillTrees';
import { weaponSynergyAttrs } from '@/adventure/data/synergy';
import type { ScalingPassiveId } from '@/adventure/types';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { buildDamageStory, buildSpireRunDamageStory } from '@/adventure/engine/damageStory';
import { beltSynergyAttrSet, getSynergyAttrMeta } from '@/adventure/ui/synergyMeta';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import {
  WeaponUpgradeCelebration,
  WeaponUpgradePreviewStrip,
} from '@/adventure/components/WeaponUpgradeDelta';
import FightReplay from '@/adventure/components/FightReplay';
import {
  BATTLE_RESULTS_BODY_STYLE,
  BattleOutcomeChecklist,
  BattleResultsHeroBand,
  BattleResultsScoreStrip,
  BattleResultsShell,
  OutcomeStatusDot,
  type OutcomeChecklistRow,
  type ResultsScoreTile,
} from '@/adventure/components/BattleResultsChrome';
import {
  SkillNodeRow,
  WeaponOfferRow,
  type OfferBadge,
} from '@/adventure/components/SharedCards';
import { Btn, INK, TONE } from '@/adventure/components/ui';
import { band, sfx } from '@/audio';
import type { Weapon } from '@/types';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { FINAL_SUMMIT_ACT } from '../data/encounters';
import {
  buildSpireWeaponBuilds,
  clashesWithBelt,
  spireWeaponSynergyOverlap,
} from '../engine/bridge';
import {
  canRerollRewardEvolutions,
  EVOLUTION_REROLL_COST,
  MAX_SUMMIT_WEAPONS,
  SKIP_WEAPON_COINS,
  rewardRerollCost,
} from '../engine/runState';
import type { CoopPlayerDamageBreakdown } from '@/coop/protocol';
import type {
  CoopDamageComparison,
  SpireCoopReadyBarrier,
  SpireLastFightSnapshot,
  SpireRewardBundle,
  SpireRun,
} from '../types';
import {
  CoopDamageComparisonCard,
  coopBreakdownToDamageStory,
} from './CoopDamageComparisonCard';
import SpireBeltBar from './SpireBeltBar';
import SpireSwapPicker from './SpireSwapPicker';
import {
  SPIRE_MOTION_INSTANT,
  SpireCountUp,
  SpireCrossfadeSwap,
  SpireStatPop,
  SpireTactilePressable,
} from './SpireMotion';

export type SpireRewardStage = 'results' | 'weapon' | 'skill' | 'evolution' | 'passive';

interface Props {
  run: SpireRun;
  reward: SpireRewardBundle;
  lastFight: SpireLastFightSnapshot | null;
  funRating?: FunRating | null;
  funTags?: readonly FunTag[];
  onRateFun?: (rating: FunRating | null, tags: FunTag[]) => void;
  onReplayOpened?: () => void;
  onClaimWeapon: (index: number, replaceWeaponId?: string) => void;
  onRerollWeapons: () => void;
  onSkipWeapon: () => void;
  onClaimSkill: (nodeId: string) => void;
  onSkipSkill: () => void;
  onClaimEvolution?: (evoId: string) => void;
  onRerollEvolutions?: () => void;
  onSkipEvolution?: () => void;
  onClaimPassive?: (passiveId: ScalingPassiveId) => void;
  onSkipPassive?: () => void;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  coopReady?: SpireCoopReadyBarrier;
  coopComparison?: CoopDamageComparison | null;
  coopBreakdowns?: Readonly<Record<string, CoopPlayerDamageBreakdown>>;
  coopLocalPlayerId?: string;
  onContinue: () => void;
}

const STAGE_LABELS: Record<SpireRewardStage, string> = {
  results: 'Results',
  weapon: 'Weapon',
  skill: 'Skill',
  evolution: 'Evolution',
  passive: 'Boss Passive',
};

const SpireRewardScreen: React.FC<Props> = ({
  run,
  reward,
  lastFight,
  funRating = null,
  funTags = [],
  onRateFun,
  onReplayOpened,
  onClaimWeapon,
  onRerollWeapons,
  onSkipWeapon,
  onClaimSkill,
  onSkipSkill,
  onClaimEvolution,
  onRerollEvolutions,
  onSkipEvolution,
  onClaimPassive,
  onSkipPassive,
  onReorderWeapon,
  onSelectEvolution,
  coopReady,
  coopComparison,
  coopBreakdowns,
  coopLocalPlayerId,
  onContinue,
}) => {
  const reduced = useReducedMotion();
  const colorblind = useColorblind();

  const isFinalAct3Win = Boolean(reward.isActBoss && run.act === FINAL_SUMMIT_ACT && !run.endless);

  const stages = useMemo<SpireRewardStage[]>(() => {
    const out: SpireRewardStage[] = ['results'];
    if (isFinalAct3Win) return out;
    if (reward.weaponOptions.length > 0) out.push('weapon');
    if (reward.skillOptions.length > 0) out.push('skill');
    if ((reward.evolutionOptions?.length ?? 0) > 0) out.push('evolution');
    if ((reward.passiveOptions?.length ?? 0) > 0) out.push('passive');
    return out;
  }, [
    isFinalAct3Win,
    reward.weaponOptions.length,
    reward.skillOptions.length,
    reward.evolutionOptions,
    reward.passiveOptions,
  ]);

  const rewardKey = `${run.act}-${run.floor}-${reward.nodeKind}-${reward.foeName}`;
  const [stage, setStage] = useState<SpireRewardStage>('results');
  const [inspectWeaponId, setInspectWeaponId] = useState<string | null>(null);
  const [swapIdx, setSwapIdx] = useState<number | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [selectedBreakdownPlayerId, setSelectedBreakdownPlayerId] = useState<string | null>(null);

  const claimSeqRef = useRef(0);
  const claimedWeaponNameRef = useRef<string | null>(null);
  const claimedSkillNameRef = useRef<string | null>(null);
  const [claimedUpgrade, setClaimedUpgrade] = useState<{
    weaponId: string;
    fromLevel: number;
    toLevel: number;
  } | null>(null);

  useEffect(() => {
    setStage('results');
    setInspectWeaponId(null);
    setSwapIdx(null);
    setConfirmSkip(false);
    claimedWeaponNameRef.current = null;
    claimedSkillNameRef.current = null;
    setClaimedUpgrade(null);
    setSelectedBreakdownPlayerId(null);
  }, [rewardKey]);

  useEffect(() => {
    setInspectWeaponId(null);
    setSwapIdx(null);
  }, [reward.weaponRerolls]);

  useEffect(() => {
    if (!stages.includes(stage)) {
      setStage('results');
    }
  }, [stages, stage]);

  const prevWeaponClaimedRef = useRef(reward.weaponClaimed);
  useEffect(() => {
    const justClaimed = reward.weaponClaimed && !prevWeaponClaimedRef.current;
    prevWeaponClaimedRef.current = reward.weaponClaimed;
    if (!justClaimed) return;
    if (stage === 'weapon') {
      if (!reward.skillClaimed && stages.includes('skill')) {
        setStage('skill');
      } else if (!reward.evolutionClaimed && stages.includes('evolution')) {
        setStage('evolution');
      } else if (!reward.passiveClaimed && stages.includes('passive')) {
        setStage('passive');
      }
    }
  }, [reward.weaponClaimed, reward.skillClaimed, reward.evolutionClaimed, reward.passiveClaimed, stage, stages]);

  const prevSkillClaimedRef = useRef(reward.skillClaimed);
  useEffect(() => {
    const justClaimed = reward.skillClaimed && !prevSkillClaimedRef.current;
    prevSkillClaimedRef.current = reward.skillClaimed;
    if (!justClaimed) return;
    if (stage === 'skill') {
      if (!reward.evolutionClaimed && stages.includes('evolution')) {
        setStage('evolution');
      } else if (!reward.passiveClaimed && stages.includes('passive')) {
        setStage('passive');
      }
    }
  }, [reward.skillClaimed, reward.evolutionClaimed, reward.passiveClaimed, stage, stages]);

  const prevEvolutionClaimedRef = useRef(reward.evolutionClaimed);
  useEffect(() => {
    const justClaimed = Boolean(reward.evolutionClaimed) && !prevEvolutionClaimedRef.current;
    prevEvolutionClaimedRef.current = reward.evolutionClaimed;
    if (!justClaimed) return;
    if (stage === 'evolution' && !reward.passiveClaimed && stages.includes('passive')) {
      setStage('passive');
    }
  }, [reward.evolutionClaimed, reward.passiveClaimed, stage, stages]);

  const scrollRef = useRef<ScrollView | null>(null);
  useAutoSpotlight({
    tourId: 'spire_reward_draft',
    speaker: run.fighter,
    enabled: !isFinalAct3Win && stages.length > 1,
    delayMs: 360,
    dismissOnUnmount: true,
  });

  const beltFull = run.weapons.length >= MAX_SUMMIT_WEAPONS;
  const unclaimedStages = useMemo<SpireRewardStage[]>(() => {
    if (isFinalAct3Win) return [];
    const list: SpireRewardStage[] = [];
    if (stages.includes('weapon') && !reward.weaponClaimed) list.push('weapon');
    if (stages.includes('skill') && !reward.skillClaimed) list.push('skill');
    if (stages.includes('evolution') && !reward.evolutionClaimed) list.push('evolution');
    if (stages.includes('passive') && !reward.passiveClaimed) list.push('passive');
    return list;
  }, [
    isFinalAct3Win,
    stages,
    reward.weaponClaimed,
    reward.skillClaimed,
    reward.evolutionClaimed,
    reward.passiveClaimed,
  ]);

  const nextUnclaimedStage = unclaimedStages.find(s => s !== stage) ?? unclaimedStages[0] ?? null;

  const isStageDone = (s: SpireRewardStage): boolean => {
    if (s === 'results') return true;
    if (s === 'weapon') return reward.weaponClaimed;
    if (s === 'skill') return reward.skillClaimed;
    if (s === 'evolution') return Boolean(reward.evolutionClaimed);
    return Boolean(reward.passiveClaimed);
  };

  const nextStageLabel = (target: SpireRewardStage): string => {
    switch (target) {
      case 'weapon':
        return 'Next: Choose Weapon →';
      case 'skill':
        return 'Next: Choose Skill →';
      case 'evolution':
        return 'Next: Awaken Evolution →';
      case 'passive':
        return 'Next: Pick Boss Passive →';
      default:
        return 'Back to Results';
    }
  };

  const offerWeapons = useMemo<Record<string, Weapon>>(() => {
    const out: Record<string, Weapon> = {};
    for (const o of reward.weaponOptions) {
      const w = getArmoryWeapon(o.weaponId, { [o.weaponId]: { level: o.level, tuning: {} } });
      if (w) out[o.weaponId] = w;
    }
    return out;
  }, [reward.weaponOptions]);

  const timeLeftSec =
    reward.timeLeftSec ??
    lastFight?.run.timeLeft ??
    run.stats.lastFightTimeLeftSec;

  const localComparisonPlayer = useMemo(
    () =>
      coopComparison?.players.find(p =>
        coopLocalPlayerId ? p.playerId === coopLocalPlayerId : p.isLocal
      ) ?? null,
    [coopComparison, coopLocalPlayerId]
  );

  const damageStory = useMemo(() => {
    if (lastFight) {
      return buildDamageStory(lastFight.run);
    }
    const localRunStory = buildSpireRunDamageStory(run.stats.sourceDamage, run.stats.floorLedger);
    if (localRunStory) return localRunStory;
    const syncedLocal =
      localComparisonPlayer && coopBreakdowns?.[localComparisonPlayer.playerId];
    return syncedLocal ? coopBreakdownToDamageStory(syncedLocal) : null;
  }, [lastFight, run.stats.sourceDamage, run.stats.floorLedger, localComparisonPlayer, coopBreakdowns]);
  const activeBreakdownPlayerId =
    selectedBreakdownPlayerId ?? localComparisonPlayer?.playerId ?? null;
  const selectedComparisonPlayer = useMemo(
    () =>
      activeBreakdownPlayerId
        ? coopComparison?.players.find(p => p.playerId === activeBreakdownPlayerId) ?? null
        : null,
    [coopComparison, activeBreakdownPlayerId]
  );
  const viewingTeammate = Boolean(
    selectedComparisonPlayer && !selectedComparisonPlayer.isLocal
  );
  const selectedTeammateRawBreakdown =
    viewingTeammate && selectedComparisonPlayer
      ? coopBreakdowns?.[selectedComparisonPlayer.playerId] ?? null
      : null;
  const selectedTeammateStory = useMemo(
    () =>
      selectedTeammateRawBreakdown
        ? coopBreakdownToDamageStory(selectedTeammateRawBreakdown)
        : null,
    [selectedTeammateRawBreakdown]
  );
  const selectedTeammateBuilds = useMemo(() => {
    if (!selectedTeammateRawBreakdown?.weaponLevels) return undefined;
    return buildSpireWeaponBuilds({ weaponLevels: selectedTeammateRawBreakdown.weaponLevels });
  }, [selectedTeammateRawBreakdown]);

  const rerollCost = rewardRerollCost(reward);
  const canReroll = !reward.weaponClaimed && run.coins >= rerollCost;
  const canRerollEvos = Boolean(
    onRerollEvolutions &&
      canRerollRewardEvolutions(run) &&
      run.coins >= EVOLUTION_REROLL_COST
  );
  const inspectedOffer = reward.weaponOptions.find(o => o.weaponId === inspectWeaponId);
  const inspectedHeldLv =
    inspectedOffer && run.weapons.includes(inspectedOffer.weaponId)
      ? (run.weaponLevels[inspectedOffer.weaponId] ?? 1)
      : undefined;
  const inspectedIsUpgrade = Boolean(
    inspectedOffer && inspectedHeldLv !== undefined && inspectedHeldLv < MAX_WEAPON_LEVEL
  );
  const inspectedUpgradeToLevel =
    inspectedIsUpgrade && inspectedOffer && inspectedHeldLv !== undefined
      ? Math.min(MAX_WEAPON_LEVEL, Math.max(inspectedOffer.level, inspectedHeldLv + 1))
      : undefined;
  const inspectedWeapon = inspectedOffer ? offerWeapons[inspectedOffer.weaponId] : undefined;

  const continueLabel = isFinalAct3Win
    ? 'Claim Summit Victory!'
    : coopReady
      ? coopReady.localReady && !coopReady.allyReady
        ? `Waiting for ${coopReady.allyName}…`
        : coopReady.allyReady
          ? 'Ready — Continue Together!'
          : 'Ready'
      : reward.isActBoss
        ? `Advance to Act ${run.act + 1}`
        : 'Continue to Map';

  const continueIcon = isFinalAct3Win
    ? 'lorc/trophy'
    : coopReady
      ? coopReady.localReady && !coopReady.allyReady
        ? 'lorc/hourglass'
        : 'lorc/checked-shield'
      : 'lorc/mountaintop';

  const continueDisabled = Boolean(coopReady && coopReady.localReady && !coopReady.allyReady);

  const handlePressContinue = () => {
    if (!isFinalAct3Win && unclaimedStages.length > 0 && !confirmSkip) {
      sfx('click');
      setConfirmSkip(true);
      return;
    }
    sfx('confirm');
    onContinue();
  };

  const motionReduced = SPIRE_MOTION_INSTANT || reduced;
  const biome = getBiome(lastFight?.level?.biome ?? run.activeEncounter?.biome ?? 'meadow');
  const heroFoe = useMemo(() => {
    if (lastFight) {
      return {
        name: lastFight.run.foeName,
        icon: lastFight.run.foeIcon,
        tier: lastFight.run.foe.tier,
      };
    }
    if (run.activeEncounter?.foes[0]) {
      const f = foeDisplay(run.activeEncounter.foes[0]);
      return { name: f.name, icon: f.icon, tier: f.tier };
    }
    return { name: reward.foeName };
  }, [lastFight, run.activeEncounter, reward.foeName]);

  const scoreTiles = useMemo<ResultsScoreTile[]>(() => {
    const tiles: ResultsScoreTile[] = [
      {
        key: 'coins',
        testID: 'spire-reward-coins-earned',
        label: 'COINS',
        value: `+${reward.coinsEarned}¢`,
        hot: reward.coinsEarned >= 25,
      },
    ];
    if (timeLeftSec !== undefined) {
      tiles.push({
        key: 'timer',
        testID: 'spire-reward-time-left',
        label: 'TIMER',
        value: formatRemainingTimeLeft(timeLeftSec),
      });
    }
    tiles.push({
      key: 'dpm',
      label: 'DPM',
      value: String(reward.dpm),
    });
    tiles.push({
      key: 'bighit',
      label: 'BIG HIT',
      value: String(reward.biggestHit),
      hot: reward.biggestHit >= 25,
      subLabel:
        reward.parries > 0
          ? `${reward.parries} ${reward.parries === 1 ? 'parry' : 'parries'}${reward.parryBonusCoins > 0 ? ` (+${reward.parryBonusCoins}¢)` : ''}`
          : undefined,
    });
    return tiles;
  }, [reward.coinsEarned, reward.dpm, reward.biggestHit, reward.parries, reward.parryBonusCoins, timeLeftSec]);

  const challengeRows = useMemo<OutcomeChecklistRow[]>(
    () =>
      (reward.challengeResults ?? []).map((ch, i) => ({
        key: ch.id,
        testID: `spire-reward-challenge-${i}`,
        completed: ch.completed,
        leading: <OutcomeStatusDot completed={ch.completed} />,
        text: ch.text,
        subtext: ch.completed
          ? ch.inspiredBy
            ? `Completed · ${ch.inspiredBy}`
            : 'Completed'
          : ch.detail
            ? `${ch.detail} · Missed ${ch.rewardLabel}`
            : `Missed ${ch.rewardLabel}`,
        badgeText: ch.completed ? ch.rewardLabel : 'MISSED',
      })),
    [reward.challengeResults]
  );

  const evolutionChoices = useMemo(() => {
    return (reward.evolutionOptions ?? [])
      .map(id => {
        const def = getWeaponEvolution(id);
        if (!def) return null;
        const parentWeapon = getArmoryWeapon(def.weaponId, {
          [def.weaponId]: { level: run.weaponLevels[def.weaponId] ?? 1, tuning: {} },
        }) ?? armoryBaseWeapon(def.weaponId);
        return { def, parentWeapon };
      })
      .filter((x): x is { def: NonNullable<ReturnType<typeof getWeaponEvolution>>; parentWeapon: Weapon | undefined } => Boolean(x));
  }, [reward.evolutionOptions, run.weaponLevels]);

  const beltAttrSet = useMemo(
    () => new Set(run.weapons.flatMap(w => weaponSynergyAttrs(w))),
    [run.weapons]
  );

  const passiveChoices = useMemo(
    () =>
      (reward.passiveOptions ?? [])
        .map(id => getScalingPassive(id))
        .filter((d): d is NonNullable<ReturnType<typeof getScalingPassive>> => Boolean(d)),
    [reward.passiveOptions]
  );

  const labTier = run.upgrades?.evolution_lab ?? 0;

  const footerNode = (
    <>
      {coopReady && (coopReady.localReady || coopReady.allyReady) && (
        <View style={st.coopReadyStrip} testID="spire-reward-coop-status">
          <Icon
            name={coopReady.localReady && !coopReady.allyReady ? 'lorc/hourglass' : 'lorc/checked-shield'}
            size={14}
            color="#0F766E"
            noShadow
          />
          <Text style={st.coopReadyText}>
            {coopReady.localReady && !coopReady.allyReady
              ? (coopReady.totalPlayers ?? 2) > 2
                ? `Waiting for ${coopReady.allyName} (${coopReady.readyCount ?? 1}/${coopReady.totalPlayers} ready)…`
                : `Waiting for ${coopReady.allyName}…`
              : (coopReady.totalPlayers ?? 2) > 2
                ? 'All allies ready ✓'
                : `${coopReady.allyName} is ready ✓`}
          </Text>
        </View>
      )}

      {confirmSkip && unclaimedStages.length > 0 && (
        <View style={st.confirmSkipBox} testID="spire-reward-confirm-skip">
          <Text style={st.confirmSkipText}>
            You still have unclaimed rewards ({unclaimedStages.map(s => STAGE_LABELS[s]).join(', ')}). Leave without claiming?
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn
              testID="spire-reward-cancel-skip"
              small
              variant="secondary"
              label="Review Rewards"
              onPress={() => {
                sfx('click');
                setConfirmSkip(false);
                if (nextUnclaimedStage) setStage(nextUnclaimedStage);
              }}
              style={{ flex: 1 }}
            />
            <Btn
              testID="spire-reward-continue"
              small
              label={continueLabel}
              icon={continueIcon}
              disabled={continueDisabled}
              onPress={() => {
                sfx('confirm');
                onContinue();
              }}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      )}

      {!confirmSkip && (
        <View style={st.footerRow}>
          {stage !== 'results' && (
            <Btn
              testID="spire-reward-back-results"
              small
              variant="secondary"
              label="← Results"
              onPress={() => {
                sfx('click');
                setStage('results');
              }}
            />
          )}
          {nextUnclaimedStage && stage !== nextUnclaimedStage ? (
            <Btn
              testID="spire-reward-next-stage"
              label={nextStageLabel(nextUnclaimedStage)}
              icon="lorc/crystal-shine"
              onPress={() => {
                sfx('confirm');
                setStage(nextUnclaimedStage);
              }}
              style={{ flex: 1 }}
            />
          ) : (
            <Btn
              testID="spire-reward-continue"
              label={continueLabel}
              icon={continueIcon}
              disabled={continueDisabled}
              onPress={handlePressContinue}
              style={{ flex: 1 }}
            />
          )}
        </View>
      )}
    </>
  );

  return (
    <BattleResultsShell
      backgroundColor={biome.colors.sky}
      cardMaxWidth={480}
      applyTopInset={false}
      reduced={motionReduced}
      stampStars={stage === 'results' ? (reward.isActBoss ? 3 : 2) : 0}
      scrollRef={scrollRef}
      testID="spire-reward-screen"
      footer={footerNode}
      afterCard={
        lastFight ? (
          <FightReplay
            visible={replayOpen}
            run={lastFight.run}
            unlockedEvolutionIds={run.unlockedEvolutions}
            allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
            evolutionUnlockContext="summit"
            onClose={() => setReplayOpen(false)}
          />
        ) : undefined
      }
    >
      <BattleResultsHeroBand
        won
        sunburstStars={reward.isActBoss || reward.nodeKind === 'elite' ? 3 : 2}
        reduced={motionReduced}
        bannerText={
          reward.isActBoss
            ? isFinalAct3Win
              ? 'SUMMIT CONQUERED!'
              : `ACT ${run.act} BOSS CLEARED`
            : reward.nodeKind === 'elite'
              ? 'ELITE VICTORY'
              : 'BATTLE VICTORY'
        }
        bannerRight={
          <>
            <SpotlightHelpButton tourId="spire_reward_draft" compact dark testID="spire-reward-help-btn" />
            <SpireStatPop value={run.coins}>
              <View style={st.coinCountPill} testID="spire-reward-coins">
                <Icon name="lorc/crown-coin" size={16} color={TONE.coinBright} />
                <SpireCountUp target={run.coins} animateChanges ticks={6} style={st.coinCountText} />
              </View>
            </SpireStatPop>
          </>
        }
        matchup={
          stage === 'results'
            ? {
                fighter: run.fighter,
                health: run.hearts,
                maxHealth: run.maxHearts,
                won: true,
                cheer: true,
                stars: reward.isActBoss ? 3 : 2,
                foe: heroFoe,
                foeHp: lastFight?.run.foeHp,
                foeMaxHp: lastFight?.run.foeMaxHp,
                foeKnockedOut: true,
                foeMood: 'cornered',
              }
            : null
        }
        title={`${reward.foeName} Defeated`}
        titleCompact={reward.foeName.length > 10}
      >
        <BattleResultsScoreStrip tiles={scoreTiles} reduced={motionReduced} />

        {/* Brotato-style Page Stepper when > 1 stage exists */}
        {stages.length > 1 && (
          <View style={st.stageTabsRow} testID="spire-reward-stage-tabs">
            {stages.map((s, idx) => {
              const active = stage === s;
              const done = s !== 'results' && isStageDone(s);
              return (
                <SpireTactilePressable
                  key={s}
                  testID={`spire-reward-stage-pill-${s}`}
                  small
                  onPress={() => {
                    sfx('click');
                    setConfirmSkip(false);
                    setStage(s);
                  }}
                  style={[
                    st.stagePill,
                    active && st.stagePillActive,
                    done && !active && st.stagePillDone,
                  ]}
                >
                  <Text
                    style={[
                      st.stagePillText,
                      active && st.stagePillTextActive,
                      done && !active && st.stagePillTextDone,
                    ]}
                  >
                    {`${idx + 1}. ${STAGE_LABELS[s]}${done ? ' ✓' : ''}`}
                  </Text>
                </SpireTactilePressable>
              );
            })}
          </View>
        )}
      </BattleResultsHeroBand>

      <View style={BATTLE_RESULTS_BODY_STYLE}>
        {/* PAGE 1: RESULTS + CHALLENGES + CO-OP COMPARISON + DAMAGE BREAKDOWN */}
        {stage === 'results' && (
          <View style={{ gap: 10 }}>
            {challengeRows.length > 0 && (
              <BattleOutcomeChecklist
                title="BATTLE CHALLENGES"
                showTally
                tallyTestID="spire-reward-challenges-tally"
                rows={challengeRows}
                reduced={motionReduced}
                testID="spire-reward-challenges"
              />
            )}

            {coopComparison && (
              <CoopDamageComparisonCard
                comparison={coopComparison}
                selectedPlayerId={activeBreakdownPlayerId}
                onSelectPlayer={setSelectedBreakdownPlayerId}
              />
            )}

            {viewingTeammate && selectedComparisonPlayer ? (
              selectedTeammateStory ? (
                <BattleDamageStory
                  key={`ally-bd-${selectedComparisonPlayer.playerId}`}
                  story={selectedTeammateStory}
                  title={`${selectedComparisonPlayer.name.toUpperCase()}'S DAMAGE BREAKDOWN`}
                  testID="spire-reward-damage-story"
                  weaponBuilds={selectedTeammateBuilds}
                  equippedEvolutions={selectedTeammateRawBreakdown?.equippedEvolutions}
                  unlockedEvolutionIds={selectedTeammateRawBreakdown?.unlockedEvolutions}
                  allEvolutionsUnlocked={selectedTeammateRawBreakdown?.unlockedEvolutions === undefined}
                  evolutionUnlockContext="summit"
                  defaultExpanded
                />
              ) : (
                <View style={st.claimedStrip} testID="spire-reward-ally-breakdown-pending">
                  <Icon name="lorc/hourglass" size={16} color="#0F766E" noShadow />
                  <Text style={st.claimedStripText}>
                    Waiting for {selectedComparisonPlayer.name}&apos;s Damage Breakdown…
                  </Text>
                </View>
              )
            ) : damageStory ? (
              <BattleDamageStory
                story={damageStory}
                testID="spire-reward-damage-story"
                weaponBuilds={lastFight?.builds ?? buildSpireWeaponBuilds(run)}
                equippedEvolutions={run.equippedEvolutions}
                unlockedEvolutionIds={run.unlockedEvolutions}
                allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
                evolutionUnlockContext="summit"
              />
            ) : null}

            {lastFight && (
              <Btn
                testID="spire-reward-replay-btn"
                small
                variant="secondary"
                icon="lorc/scroll-unfurled"
                label="Watch Fight Replay"
                onPress={() => {
                  sfx('click');
                  onReplayOpened?.();
                  setReplayOpen(true);
                }}
              />
            )}

            {onRateFun && (
              <RoundFunPrompt
                rating={funRating}
                tags={funTags}
                onChange={onRateFun}
                compact
                title="How did that fight feel?"
                testIDPrefix="spire-reward-fun"
              />
            )}
          </View>
        )}

        {/* PAGE 2: WEAPON DRAFT */}
        {stage === 'weapon' && (
          <View style={st.sectionCard} testID="spire-weapon-draft">
            <View style={st.secHead}>
              <View style={st.secTitleRow}>
                <Text style={st.secTitle}>CHOOSE 1 WEAPON</Text>
                {beltFull && (
                  <View style={st.fullPill} testID="spire-draft-belt-full">
                    <Text style={st.fullPillText}>
                      {`BELT ${run.weapons.length}/${MAX_SUMMIT_WEAPONS}`}
                    </Text>
                  </View>
                )}
              </View>
              {!reward.weaponClaimed && (
                <SpireTactilePressable
                  testID="spire-draft-reroll"
                  small
                  disabled={!canReroll}
                  onPress={() => {
                    band.cue('reelSpin');
                    setSwapIdx(null);
                    setInspectWeaponId(null);
                    setConfirmSkip(false);
                    onRerollWeapons();
                  }}
                  style={[
                    st.rerollBtn,
                    rerollCost === 0 && st.freeRerollBtn,
                    !canReroll && { opacity: 0.4 },
                  ]}
                >
                  <Icon name="lorc/cycle" size={13} color={INK} />
                  <Text style={st.rerollText}>
                    {rerollCost === 0 ? 'Free Reroll!' : `Reroll (${rerollCost}¢)`}
                  </Text>
                </SpireTactilePressable>
              )}
            </View>

            {reward.weaponClaimed ? (
              claimedUpgrade ? (
                <View testID="spire-weapon-claimed-banner">
                  <WeaponUpgradeCelebration
                    weapon={armoryBaseWeapon(claimedUpgrade.weaponId) ?? getArmoryWeapon(claimedUpgrade.weaponId)!}
                    fromLevel={claimedUpgrade.fromLevel}
                    toLevel={claimedUpgrade.toLevel}
                    sourceLabel="WEAPON UPGRADED!"
                    testID="spire-reward-upgrade-celebration"
                  />
                </View>
              ) : (
                <ClaimedWeaponBanner name={claimedWeaponNameRef.current} />
              )
            ) : (
              <SpotlightTarget id="spire:reward-weapons" scrollRef={scrollRef}>
                <SpireCrossfadeSwap swapKey={`draft-${reward.weaponRerolls ?? 0}`}>
                  <View style={{ gap: 8 }}>
                    {reward.weaponOptions.map((opt, i) => {
                      const w = offerWeapons[opt.weaponId];
                      if (!w) return null;
                      const heldLv = run.weapons.includes(opt.weaponId)
                        ? run.weaponLevels[opt.weaponId]
                        : undefined;
                      const isUpgrade = heldLv !== undefined && heldLv < MAX_WEAPON_LEVEL;
                      const nextLv =
                        heldLv !== undefined
                          ? Math.min(MAX_WEAPON_LEVEL, Math.max(heldLv + 1, opt.level))
                          : opt.level;
                      const needsSwap = beltFull && heldLv === undefined;
                      const synergyAttrs = isUpgrade ? [] : spireWeaponSynergyOverlap(run, opt.weaponId);
                      const clashes = isUpgrade ? [] : clashesWithBelt(run.weapons, opt.weaponId);
                      const badges: OfferBadge[] = [];
                      if (isUpgrade && heldLv !== undefined) {
                        badges.push({
                          icon: 'delapouite/upgrade',
                          text: `Level ${heldLv} → ${nextLv}`,
                          bg: '#D97706',
                        });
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
                        badges.push({
                          icon: 'lorc/laser-warning',
                          text:
                            clashes.length > 1
                              ? `CLASHES WITH ${clashes[0].partnerName.toUpperCase()} +${clashes.length - 1}`
                              : `CLASHES WITH ${clashes[0].partnerName.toUpperCase()}`,
                          bg: '#B45309',
                        });
                      }

                      return (
                        <View key={`${opt.weaponId}-${i}`} style={{ gap: 5 }}>
                          <WeaponOfferRow
                            weapon={w}
                            level={opt.level}
                            badges={badges}
                            focused={inspectWeaponId === opt.weaponId}
                            onPress={() => {
                              sfx('click');
                              setInspectWeaponId(prev => (prev === opt.weaponId ? null : opt.weaponId));
                            }}
                            right={
                              <SpireTactilePressable
                                testID={`spire-draft-pick-${i}`}
                                small
                                onPress={() => {
                                  if (needsSwap) {
                                    sfx('click');
                                    setInspectWeaponId(opt.weaponId);
                                    setSwapIdx(prev => (prev === i ? null : i));
                                    return;
                                  }
                                  claimSeqRef.current += 1;
                                  claimedWeaponNameRef.current = w.name;
                                  setClaimedUpgrade(
                                    isUpgrade && heldLv !== undefined
                                      ? { weaponId: opt.weaponId, fromLevel: heldLv, toLevel: nextLv }
                                      : null
                                  );
                                  band.cue(isUpgrade ? 'levelUp' : 'register');
                                  band.fire(w.id, 4);
                                  setSwapIdx(null);
                                  setConfirmSkip(false);
                                  onClaimWeapon(i);
                                }}
                                style={st.pickBtn}
                              >
                                <Text style={st.pickBtnText}>
                                  {needsSwap ? 'Swap' : isUpgrade ? 'Upgrade' : 'Select'}
                                </Text>
                              </SpireTactilePressable>
                            }
                          />

                          {isUpgrade && heldLv !== undefined && (
                            <WeaponUpgradePreviewStrip
                              weapon={armoryBaseWeapon(opt.weaponId) ?? w}
                              fromLevel={heldLv}
                              toLevel={nextLv}
                              compact
                              testID={`spire-draft-upgrade-preview-${i}`}
                            />
                          )}

                          {synergyAttrs.length > 0 && (
                            <View style={st.synergyStrip} testID={`spire-draft-synergy-${i}`}>
                              <Text style={st.synergyPrefix}>BELT LINK:</Text>
                              {synergyAttrs.map(attr => {
                                const meta = getSynergyAttrMeta(attr);
                                return (
                                  <View
                                    key={attr}
                                    style={[
                                      st.synergyPill,
                                      { backgroundColor: meta.paleBg, borderColor: meta.color },
                                    ]}
                                  >
                                    <Icon name={meta.icon} size={11} color={meta.color} noShadow />
                                    <Text style={st.synergyPillText}>{meta.label}</Text>
                                  </View>
                                );
                              })}
                            </View>
                          )}

                          {clashes.length > 0 && (
                            <View style={st.clashBox} testID={`spire-draft-clash-${i}`}>
                              {clashes.map(c => (
                                <Text key={c.partnerId} style={st.clashText}>
                                  Caution vs {c.partnerName}: {c.reason}
                                </Text>
                              ))}
                            </View>
                          )}

                          {needsSwap && (
                            <SpireSwapPicker
                              visible={swapIdx === i}
                              run={run}
                              incomingWeaponId={opt.weaponId}
                              incomingLevel={opt.level}
                              testIDPrefix="spire-draft-swap"
                              onConfirmSwap={dropId => {
                                claimSeqRef.current += 1;
                                claimedWeaponNameRef.current = w.name;
                                band.cue('register');
                                band.fire(w.id, 4);
                                setSwapIdx(null);
                                setConfirmSkip(false);
                                onClaimWeapon(i, dropId);
                              }}
                              onCancel={() => {
                                sfx('click');
                                setSwapIdx(null);
                              }}
                            />
                          )}
                        </View>
                      );
                    })}

                    <Btn
                      testID="spire-draft-skip"
                      small
                      variant="ghost"
                      label={`Skip Weapon (+${SKIP_WEAPON_COINS}¢)`}
                      onPress={() => {
                        sfx('click');
                        setSwapIdx(null);
                        setConfirmSkip(false);
                        onSkipWeapon();
                      }}
                    />
                  </View>
                </SpireCrossfadeSwap>
              </SpotlightTarget>
            )}

            {inspectedWeapon && (
              <WeaponExplainer
                weapon={inspectedWeapon}
                build={{
                  level: inspectedIsUpgrade && inspectedHeldLv !== undefined ? inspectedHeldLv : (inspectedOffer?.level ?? 1),
                  tuning: {},
                }}
                upgradeToLevel={inspectedUpgradeToLevel}
                badge={inspectedIsUpgrade ? 'Upgrade Preview' : 'Preview'}
                defaultOpen
                evolutionMode="preview"
                unlockedEvolutionIds={run.unlockedEvolutions}
                allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
                evolutionUnlockContext="summit"
                beltSynergyIds={beltSynergyAttrSet(run.weapons, inspectedWeapon.id)}
              />
            )}
          </View>
        )}

        {/* PAGE 3: PASSIVE SKILL DRAFT */}
        {stage === 'skill' && (
          <View style={st.sectionCard} testID="spire-skill-draft">
            <Text style={st.secTitle}>CHOOSE 1 PASSIVE SKILL</Text>
            {reward.skillClaimed ? (
              <View style={st.claimedStrip} testID="spire-skill-claimed-banner">
                <Icon name="lorc/checked-shield" size={16} color="#0F766E" noShadow />
                <Text style={st.claimedStripText}>
                  {claimedSkillNameRef.current
                    ? `Mastered ${claimedSkillNameRef.current}!`
                    : 'Skill choice resolved.'}
                </Text>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {reward.skillOptions.map((nodeId, i) => (
                  <SkillNodeRow
                    key={nodeId}
                    testID={`spire-skill-pick-${i}`}
                    nodeId={nodeId}
                    onPress={() => {
                      const def = getSkillNode(nodeId);
                      claimedSkillNameRef.current = def?.name ?? nodeId;
                      band.cue('levelUp');
                      setConfirmSkip(false);
                      onClaimSkill(nodeId);
                    }}
                  />
                ))}
                <Btn
                  testID="spire-skill-skip"
                  small
                  variant="ghost"
                  label="Skip Passive"
                  onPress={() => {
                    sfx('click');
                    setConfirmSkip(false);
                    onSkipSkill();
                  }}
                />
              </View>
            )}
          </View>
        )}

        {/* PAGE 4: ELITE WEAPON EVOLUTION DRAFT (1 OF 3) */}
        {stage === 'evolution' && (
          <View style={st.sectionCard} testID="spire-evo-draft">
            <View style={st.secHead}>
              <Text style={st.secTitle}>AWAKEN A WEAPON EVOLUTION (PICK 1 OF 3)</Text>
              {!reward.evolutionClaimed && onRerollEvolutions && (
                <SpireTactilePressable
                  testID="spire-evo-reroll"
                  small
                  disabled={!canRerollEvos}
                  onPress={() => {
                    band.cue('reelSpin');
                    setConfirmSkip(false);
                    onRerollEvolutions();
                  }}
                  style={[st.rerollBtn, !canRerollEvos && { opacity: 0.4 }]}
                >
                  <Icon name="lorc/cycle" size={13} color={INK} />
                  <Text style={st.rerollText}>{`Reroll (${EVOLUTION_REROLL_COST}¢)`}</Text>
                </SpireTactilePressable>
              )}
            </View>
            <Text style={st.evoSub}>
              Elite spoils! Awaken one Evolution on your belt — or pay {EVOLUTION_REROLL_COST}¢ to reroll for new options.
            </Text>
            {reward.evolutionClaimed ? (
              <View style={st.claimedStrip} testID="spire-evo-claimed-banner">
                <Icon name="lorc/crystal-shine" size={16} color="#0F766E" noShadow />
                <Text style={st.claimedStripText}>Evolution awakened on your belt!</Text>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {evolutionChoices.map(({ def, parentWeapon }, i) => {
                  const secs = Math.round((def.durationMs + Math.max(0, labTier) * 2000) / 1000);
                  return (
                    <SpireTactilePressable
                      key={def.id}
                      testID={`spire-evo-pick-${i}`}
                      small
                      onPress={() => {
                        band.cue('levelUp');
                        setConfirmSkip(false);
                        onClaimEvolution?.(def.id);
                      }}
                      style={st.evoCard}
                    >
                      <View style={st.evoCardHead}>
                        {parentWeapon ? (
                          <WeaponAvatar weapon={parentWeapon} size={28} />
                        ) : (
                          <Icon name={def.icon} size={22} color="#6D28D9" noShadow />
                        )}
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={st.evoCardTitle} numberOfLines={1}>
                            {def.name}
                          </Text>
                          <Text style={st.evoCardParent} numberOfLines={1}>
                            {parentWeapon?.name ?? def.weaponId} · {def.oneShot ? 'Burst' : `${secs}s Overdrive`}
                          </Text>
                        </View>
                        <View style={st.awakenPill}>
                          <Text style={st.awakenPillText}>Awaken</Text>
                        </View>
                      </View>
                      <Text style={st.evoCardCond}>
                        Trigger: {evolutionConditionText(def, colorblind)}
                      </Text>
                      <Text style={st.evoCardTagline}>{def.tagline}</Text>
                    </SpireTactilePressable>
                  );
                })}
                {onSkipEvolution && (
                  <Btn
                    testID="spire-evo-skip"
                    small
                    variant="ghost"
                    label="Skip Evolution"
                    onPress={() => {
                      sfx('click');
                      setConfirmSkip(false);
                      onSkipEvolution();
                    }}
                  />
                )}
              </View>
            )}
          </View>
        )}

        {/* PAGE 5: ACT 2 BOSS PASSIVE REWARD (PICK 1 OF 3) */}
        {stage === 'passive' && (
          <View style={st.sectionCard} testID="spire-boss-passive-draft">
            <Text style={st.secTitle}>ACT 2 BOSS REWARD · PICK 1 PASSIVE</Text>
            <Text style={st.evoSub}>
              Choose one powerful passive tailored to your {run.fighter} build for Act 3 &amp; Endless. You can only hold one!
            </Text>
            {reward.passiveClaimed ? (
              <View style={st.claimedStrip} testID="spire-boss-passive-claimed-banner">
                <Icon name="lorc/checked-shield" size={16} color="#0F766E" noShadow />
                <Text style={st.claimedStripText}>
                  {run.scalingPassive
                    ? `${getScalingPassive(run.scalingPassive)?.name ?? 'Passive'} equipped for the rest of your climb!`
                    : 'Boss passive skipped.'}
                </Text>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {passiveChoices.map((def, i) => {
                  const accent = def.accent ?? '#0F766E';
                  const matchingCount = def.synergyTags.filter(t => beltAttrSet.has(t)).length;
                  return (
                    <SpireTactilePressable
                      key={def.id}
                      testID={`spire-boss-passive-pick-${i}`}
                      small
                      onPress={() => {
                        band.cue('levelUp');
                        setConfirmSkip(false);
                        onClaimPassive?.(def.id);
                      }}
                      style={[st.passiveChoiceCard, { borderColor: accent }]}
                    >
                      <View style={st.evoCardHead}>
                        <View style={[st.passiveChoiceIcon, { backgroundColor: accent }]}>
                          <Icon name={def.icon} size={18} color={COLORS.canvasWhite} noShadow />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                          <Text style={st.evoCardTitle} numberOfLines={1}>
                            {def.name}
                          </Text>
                          <View style={st.passiveChoiceTags}>
                            {def.synergyTags.map(tag => {
                              const meta = getSynergyAttrMeta(tag);
                              const matched = beltAttrSet.has(tag);
                              return (
                                <View
                                  key={tag}
                                  style={[
                                    st.synergyPill,
                                    {
                                      backgroundColor: matched ? meta.paleBg : '#F3F4F6',
                                      borderColor: matched ? meta.color : '#CBD5E1',
                                    },
                                  ]}
                                >
                                  <Icon name={meta.icon} size={10} color={matched ? meta.color : TONE.spent} noShadow />
                                  <Text style={st.synergyPillText}>
                                    {matched ? `${meta.label} ✓` : meta.label}
                                  </Text>
                                </View>
                              );
                            })}
                            {matchingCount > 0 && (
                              <Text style={st.passiveMatchNote}>Matches your belt</Text>
                            )}
                          </View>
                        </View>
                        <View style={[st.awakenPill, { backgroundColor: accent }]}>
                          <Text style={st.awakenPillText}>Pick</Text>
                        </View>
                      </View>
                      <Text style={st.evoCardTagline}>{def.tagline}</Text>
                    </SpireTactilePressable>
                  );
                })}
                {onSkipPassive && (
                  <Btn
                    testID="spire-boss-passive-skip"
                    small
                    variant="ghost"
                    label="Skip Passive"
                    onPress={() => {
                      sfx('click');
                      setConfirmSkip(false);
                      onSkipPassive();
                    }}
                  />
                )}
              </View>
            )}
          </View>
        )}

        {/* Belt bar (visible on weapon / skill / evolution / passive pages so player sees live belt changes) */}
        {stage !== 'results' && !isFinalAct3Win && (onReorderWeapon || onSelectEvolution) && (
          <SpireBeltBar
            run={run}
            unlockedEvolutionIds={run.unlockedEvolutions}
            onReorder={onReorderWeapon}
            onSelectEvolution={onSelectEvolution}
            title="MY BELT"
            testIDPrefix="spire-reward-belt"
            compact
          />
        )}
      </View>
    </BattleResultsShell>
  );
};

const ClaimedWeaponBanner: React.FC<{ name: string | null }> = ({ name }) => {
  const reduced = useReducedMotion();
  const s = useSharedValue(SPIRE_MOTION_INSTANT || reduced ? 1 : SCALE.pop);
  useEffect(() => {
    if (SPIRE_MOTION_INSTANT || reduced) {
      s.value = 1;
      return;
    }
    s.value = withSpring(1, SPRING.playful);
    return () => cancelAnimation(s);
  }, [reduced, s]);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Animated.View style={[st.claimedWeaponCard, anim]} testID="spire-weapon-claimed-banner">
      <Icon name="lorc/checked-shield" size={18} color="#0F766E" noShadow />
      <Text style={st.claimedStripText}>
        {name ? `${name} added to your belt!` : 'Weapon choice resolved.'}
      </Text>
    </Animated.View>
  );
};

const st = StyleSheet.create({
  coinCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 253, 245, 0.14)',
    borderColor: 'rgba(245, 184, 0, 0.65)',
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  coinCountText: {
    fontFamily: MONO_FONT,
    fontWeight: '900',
    fontSize: 13,
    color: '#FFE033',
    fontVariant: ['tabular-nums'],
  },
  stageTabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 4,
    alignSelf: 'stretch',
  },
  stagePill: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 253, 245, 0.3)',
    backgroundColor: 'rgba(255, 253, 245, 0.1)',
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  stagePillActive: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  stagePillDone: { backgroundColor: '#CCFBF1', borderColor: '#0F766E' },
  stagePillText: { fontSize: 10.5, fontWeight: '900', color: '#E9DFD2' },
  stagePillTextActive: { color: INK },
  stagePillTextDone: { color: '#0F766E' },
  sectionCard: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: INK,
    padding: 12,
    gap: 10,
  },
  secHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  secTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  secTitle: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: TONE.spent,
  },
  fullPill: {
    backgroundColor: '#FEF3C7',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#D97706',
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  fullPillText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5, color: '#92400E' },
  rerollBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  freeRerollBtn: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  rerollText: { fontSize: 11, fontWeight: '900', color: INK },
  pickBtn: {
    backgroundColor: COLORS.actionYellow,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    paddingHorizontal: 11,
    paddingVertical: 7,
    minWidth: 64,
    alignItems: 'center',
  },
  pickBtnText: { fontSize: 12, fontWeight: '900', color: INK },
  synergyStrip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5, paddingLeft: 4 },
  synergyPrefix: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7, color: TONE.upside },
  synergyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  synergyPillText: { fontSize: 10, fontWeight: '900', color: INK },
  clashBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#D97706',
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 2,
  },
  clashText: { fontSize: 11.5, fontWeight: '800', color: '#92400E', lineHeight: 16 },
  claimedStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#CCFBF1',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  claimedWeaponCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#CCFBF1',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#0F766E',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  claimedStripText: { flex: 1, fontSize: 12.5, fontWeight: '900', color: '#115E59' },
  evoSub: { fontSize: 12, color: TONE.spent, lineHeight: 16 },
  evoCard: {
    backgroundColor: '#F5F3FF',
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: '#6D28D9',
    padding: 10,
    gap: 5,
  },
  evoCardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  evoCardTitle: { fontSize: 14, fontWeight: '900', color: INK },
  evoCardParent: { fontSize: 11, fontWeight: '800', color: '#5B21B6' },
  awakenPill: {
    backgroundColor: '#6D28D9',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  awakenPillText: { fontSize: 11.5, fontWeight: '900', color: COLORS.canvasWhite },
  evoCardCond: { fontSize: 11, fontWeight: '800', color: '#4C1D95' },
  evoCardTagline: { fontSize: 11.5, color: INK, opacity: 0.88, lineHeight: 16 },
  passiveChoiceCard: {
    backgroundColor: '#FFFDF8',
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 4,
    padding: 10,
    gap: 6,
  },
  passiveChoiceIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passiveChoiceTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  passiveMatchNote: {
    fontSize: 10,
    fontWeight: '900',
    color: TONE.upside,
  },
  coopReadyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#CCFBF1',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  coopReadyText: { fontSize: 11.5, fontWeight: '900', color: '#115E59' },
  confirmSkipBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#D97706',
    padding: 10,
    gap: 8,
  },
  confirmSkipText: { fontSize: 12, fontWeight: '800', color: '#92400E', lineHeight: 17 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});

export default SpireRewardScreen;
