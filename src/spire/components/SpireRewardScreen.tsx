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
import {
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  StitchedButton,
  TornBanner,
  WashiTape,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { WeaponAvatar } from '@/components/weapons';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { useColorblind } from '@/utils/cardColors';
import { SCALE, SPRING } from '@/utils/motion';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';
import { armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import { getBiome } from '@/adventure/data/biomes';
import {
  evolutionConditionText,
  getWeaponEvolution,
} from '@/adventure/data/evolutions';
import { evolutionLifecycle } from '@/adventure/engine/evolutions';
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
import { INK, TONE } from '@/adventure/components/ui';
import { band, sfx } from '@/audio';
import type { WardrobeLoadout } from '@/rig/types';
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
  SpireCrossfadeSwap,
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
  /** Optional dev/preview wardrobe override for the victorious hero medallion. */
  heroLoadoutOverride?: WardrobeLoadout | null;
  onContinue: () => void;
}

const STAGE_LABELS: Record<SpireRewardStage, string> = {
  results: 'Results',
  weapon: 'Weapon',
  skill: 'Skill',
  evolution: 'Evolution',
  passive: 'Passive',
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
  heroLoadoutOverride,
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
    enabled: !isFinalAct3Win && !coopReady && stage === 'weapon' && !reward.weaponClaimed,
    delayMs: 360,
    dismissWhenDisabled: true,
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
    });
    return tiles;
  }, [reward.coinsEarned, reward.dpm, reward.biggestHit, timeLeftSec]);

  const challengeRows = useMemo<OutcomeChecklistRow[]>(
    () =>
      (reward.challengeResults ?? []).map((ch, i) => ({
        key: ch.id,
        testID: `spire-reward-challenge-${i}`,
        completed: ch.completed,
        leading: <OutcomeStatusDot completed={ch.completed} />,
        text: ch.text,
        subtext: ch.completed
          ? (ch.inspiredBy || undefined)
          : (ch.detail || undefined),
        badgeText: ch.completed
          ? (ch.rewardLabel === 'Upgraded Weapon Draft' ? 'Upgraded Draft' : ch.rewardLabel)
          : 'MISSED',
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
        <TornBanner
          tone="sage"
          icon={coopReady.localReady && !coopReady.allyReady ? 'lorc/hourglass' : 'lorc/checked-shield'}
          testID="spire-reward-coop-status"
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

      {confirmSkip && unclaimedStages.length > 0 && (
        <PaperSurface
          testID="spire-reward-confirm-skip"
          tone="creamDeep"
          stitched
          borderColor={PAPER.goldDark}
          radius={11}
          elevation="sm"
          contentStyle={st.confirmSkipInner}
        >
          <Text style={st.confirmSkipText}>
            You still have unclaimed rewards ({unclaimedStages.map(s => STAGE_LABELS[s]).join(', ')}). Leave without claiming?
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <StitchedButton
              testID="spire-reward-cancel-skip"
              variant="cream"
              size="sm"
              fullWidth
              label="Review Rewards"
              onPress={() => {
                sfx('click');
                setConfirmSkip(false);
                if (nextUnclaimedStage) setStage(nextUnclaimedStage);
              }}
              style={{ flex: 1 }}
            />
            <StitchedButton
              testID="spire-reward-continue"
              variant="gold"
              size="sm"
              fullWidth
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
        </PaperSurface>
      )}

      {!confirmSkip && (
        <View style={st.footerRow}>
          {stage !== 'results' && (
            <StitchedButton
              testID="spire-reward-back-results"
              variant="cream"
              size="sm"
              label="← Results"
              onPress={() => {
                sfx('click');
                setStage('results');
              }}
            />
          )}
          {nextUnclaimedStage && stage !== nextUnclaimedStage ? (
            <SpireTactilePressable
              testID="spire-reward-next-stage"
              accessibilityRole="button"
              accessibilityLabel={nextStageLabel(nextUnclaimedStage)}
              onPress={() => {
                sfx('confirm');
                setStage(nextUnclaimedStage);
              }}
              style={st.nb3RewardCta}
            >
              <NineSlicePlate
                source={NB3_SUMMIT_ASSETS.hubCtaGold}
                slice={NB3_SUMMIT_SLICES.hubCtaGold.slice}
                edgeWidth={NB3_SUMMIT_SLICES.hubCtaGold.edgeWidth}
              />
              <View style={st.nb3RewardCtaRow}>
                <Icon name="lorc/crystal-shine" size={17} color={PAPER.ink} noShadow />
                <Text style={st.nb3RewardCtaText} numberOfLines={1}>
                  {nextStageLabel(nextUnclaimedStage)}
                </Text>
              </View>
            </SpireTactilePressable>
          ) : (
            <SpireTactilePressable
              testID="spire-reward-continue"
              accessibilityRole="button"
              accessibilityLabel={continueLabel}
              disabled={continueDisabled}
              onPress={handlePressContinue}
              style={[st.nb3RewardCta, continueDisabled && { opacity: 0.48 }]}
            >
              <NineSlicePlate
                source={NB3_SUMMIT_ASSETS.hubCtaGold}
                slice={NB3_SUMMIT_SLICES.hubCtaGold.slice}
                edgeWidth={NB3_SUMMIT_SLICES.hubCtaGold.edgeWidth}
              />
              <View style={st.nb3RewardCtaRow}>
                <Icon name={continueIcon} size={17} color={PAPER.ink} noShadow />
                <Text style={st.nb3RewardCtaText} numberOfLines={1}>
                  {continueLabel}
                </Text>
              </View>
            </SpireTactilePressable>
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
            fightId={lastFight.fightId}
            recording={lastFight.recording ?? undefined}
            save={lastFight.saveSnapshot}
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
        matchup={
          stage === 'results'
            ? {
                fighter: run.fighter,
                health: run.hearts,
                maxHealth: run.maxHearts,
                won: true,
                cheer: true,
                stars: reward.isActBoss ? 3 : 2,
                loadoutOverride: heroLoadoutOverride,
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
        <BattleResultsScoreStrip
          testID="spire-reward-coins"
          tiles={scoreTiles}
          reduced={motionReduced}
        />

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
                <TornBanner tone="sage" icon="lorc/hourglass" testID="spire-reward-ally-breakdown-pending">
                  <Text style={st.claimedStripText}>
                    Waiting for {selectedComparisonPlayer.name}&apos;s Damage Breakdown…
                  </Text>
                </TornBanner>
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
              <StitchedButton
                testID="spire-reward-replay-btn"
                variant="cream"
                size="sm"
                fullWidth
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
          <View style={st.draftTapeHost}>
            <WashiTape variant="gold" angle={-2} width={52} height={13} style={st.draftTape} />
            <PaperSurface
              testID="spire-weapon-draft"
              tone="creamDeep"
              stitched
              elevation="sm"
              radius={13}
              borderColor={PAPER.kraftDark}
              contentStyle={st.sectionCardInner}
            >
              <View style={st.secHead}>
                <View style={st.secTitleRow}>
                  <PaperRibbon tone="gold" size="xs" notches="right" label="CHOOSE 1 WEAPON" />
                  {beltFull && (
                    <View style={st.fullPill} testID="spire-draft-belt-full">
                      <Text style={st.fullPillText}>
                        {`BELT ${run.weapons.length}/${MAX_SUMMIT_WEAPONS}`}
                      </Text>
                    </View>
                  )}
                </View>
                {!reward.weaponClaimed && (
                  <View style={st.secHeadActions}>
                    {!coopReady && (
                      <SpotlightHelpButton tourId="spire_reward_draft" compact testID="spire-reward-help-btn" />
                    )}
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
                      <Icon name="lorc/cycle" size={13} color={PAPER.ink} />
                      <Text style={st.rerollText}>
                        {rerollCost === 0 ? 'Free Reroll!' : `Reroll (${rerollCost}¢)`}
                      </Text>
                    </SpireTactilePressable>
                  </View>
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

                            {synergyAttrs.length > 0 && (() => {
                              const primary = getSynergyAttrMeta(synergyAttrs[0]);
                              const labelList = synergyAttrs
                                .slice(0, 3)
                                .map(attr => getSynergyAttrMeta(attr).label)
                                .join(' · ');
                              return (
                                <View style={st.synergyStrip} testID={`spire-draft-synergy-${i}`}>
                                  <Icon name={primary.icon} size={11} color={primary.color} noShadow />
                                  <Text style={[st.synergyText, { color: primary.color }]} numberOfLines={1}>
                                    {`Synergy: ${labelList}`}
                                  </Text>
                                </View>
                              );
                            })()}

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

                      <StitchedButton
                        testID="spire-draft-skip"
                        variant="cream"
                        size="sm"
                        fullWidth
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
            </PaperSurface>
          </View>
        )}

        {/* PAGE 3: PASSIVE SKILL DRAFT */}
        {stage === 'skill' && (
          <PaperSurface
            testID="spire-skill-draft"
            tone="creamDeep"
            stitched
            elevation="sm"
            radius={13}
            borderColor={PAPER.teal}
            contentStyle={st.sectionCardInner}
          >
            <PaperRibbon tone="teal" size="xs" notches="right" label="CHOOSE 1 PASSIVE SKILL" />
            {reward.skillClaimed ? (
              <TornBanner tone="sage" icon="lorc/checked-shield" testID="spire-skill-claimed-banner">
                <Text style={st.claimedStripText}>
                  {claimedSkillNameRef.current
                    ? `Mastered ${claimedSkillNameRef.current}!`
                    : 'Skill choice resolved.'}
                </Text>
              </TornBanner>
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
                <StitchedButton
                  testID="spire-skill-skip"
                  variant="cream"
                  size="sm"
                  fullWidth
                  label="Skip Passive"
                  onPress={() => {
                    sfx('click');
                    setConfirmSkip(false);
                    onSkipSkill();
                  }}
                />
              </View>
            )}
          </PaperSurface>
        )}

        {/* PAGE 4: ELITE WEAPON EVOLUTION DRAFT (1 OF 3) */}
        {stage === 'evolution' && (
          <PaperSurface
            testID="spire-evo-draft"
            tone="creamDeep"
            stitched
            elevation="sm"
            radius={13}
            borderColor="#8E62B8"
            contentStyle={st.sectionCardInner}
          >
            <View style={st.secHead}>
              <PaperRibbon tone="purple" size="xs" notches="right" label="AWAKEN A WEAPON EVOLUTION" />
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
                  <Icon name="lorc/cycle" size={13} color={PAPER.ink} />
                  <Text style={st.rerollText}>{`Reroll (${EVOLUTION_REROLL_COST}¢)`}</Text>
                </SpireTactilePressable>
              )}
            </View>
            <Text style={st.evoSub}>
              Awaken 1 Evolution on your belt — or reroll for {EVOLUTION_REROLL_COST}¢.
            </Text>
            {reward.evolutionClaimed ? (
              <TornBanner tone="sage" icon="lorc/crystal-shine" testID="spire-evo-claimed-banner">
                <Text style={st.claimedStripText}>Evolution awakened on your belt!</Text>
              </TornBanner>
            ) : (
              <View style={{ gap: 8 }}>
                {evolutionChoices.map(({ def, parentWeapon }, i) => {
                  const lifecycle = evolutionLifecycle(def);
                  const secs = Math.round(
                    (def.durationMs + Math.max(0, labTier) * 2000 + Math.max(0, run.extraEvolutionDurationMs ?? 0)) / 1000
                  );
                  const lifecycleLabel =
                    lifecycle === 'one_shot'
                      ? 'Burst'
                      : lifecycle === 'permanent'
                        ? 'Permanent'
                        : `${secs}s Overdrive`;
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
                      <View pointerEvents="none" style={st.evoCardStitch} />
                      <View style={st.evoCardHead}>
                        {parentWeapon ? (
                          <PaperSticker borderPx={1.5}>
                            <WeaponAvatar weapon={parentWeapon} size={28} />
                          </PaperSticker>
                        ) : (
                          <Icon name={def.icon} size={22} color="#6D28D9" noShadow />
                        )}
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={st.evoCardTitle} numberOfLines={1}>
                            {def.name}
                          </Text>
                          <Text style={st.evoCardParent} numberOfLines={1}>
                            {parentWeapon?.name ?? def.weaponId} · {lifecycleLabel}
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
                  <StitchedButton
                    testID="spire-evo-skip"
                    variant="cream"
                    size="sm"
                    fullWidth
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
          </PaperSurface>
        )}

        {/* PAGE 5: SCALING PASSIVE REWARD (PICK 1 OF 3) */}
        {stage === 'passive' && (
          <PaperSurface
            testID="spire-boss-passive-draft"
            tone="creamDeep"
            stitched
            elevation="sm"
            radius={13}
            borderColor={PAPER.goldDark}
            contentStyle={st.sectionCardInner}
          >
            <PaperRibbon
              tone="gold"
              size="xs"
              notches="right"
              label={
                reward.isActBoss
                  ? `ACT ${run.act} BOSS REWARD · PICK 1 PASSIVE`
                  : 'ELITE PASSIVE REWARD · PICK 1 PASSIVE'
              }
            />
            <Text style={st.evoSub}>
              Pick 1 scaling passive for your {run.fighter} build for the rest of your climb. You can only hold one!
            </Text>
            {reward.passiveClaimed ? (
              <TornBanner tone="sage" icon="lorc/checked-shield" testID="spire-boss-passive-claimed-banner">
                <Text style={st.claimedStripText}>
                  {run.scalingPassive
                    ? `${getScalingPassive(run.scalingPassive)?.name ?? 'Passive'} equipped for the rest of your climb!`
                    : 'Scaling passive skipped.'}
                </Text>
              </TornBanner>
            ) : (
              <View style={{ gap: 8 }}>
                {passiveChoices.map((def, i) => {
                  const accent = def.accent ?? PAPER.teal;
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
                      <View pointerEvents="none" style={st.passiveCardStitch} />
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
                                      backgroundColor: matched ? meta.paleBg : PAPER.creamMuted,
                                      borderColor: matched ? meta.color : PAPER.kraftDark,
                                    },
                                  ]}
                                >
                                  <Icon name={meta.icon} size={10} color={matched ? meta.color : PAPER.inkMuted} noShadow />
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
                  <StitchedButton
                    testID="spire-boss-passive-skip"
                    variant="cream"
                    size="sm"
                    fullWidth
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
          </PaperSurface>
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
    <Animated.View style={anim} testID="spire-weapon-claimed-banner">
      <TornBanner tone="sage" icon="lorc/checked-shield">
        <Text style={st.claimedStripText}>
          {name ? `${name} added to your belt!` : 'Weapon choice resolved.'}
        </Text>
      </TornBanner>
    </Animated.View>
  );
};

const st = StyleSheet.create({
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
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.3)',
    backgroundColor: 'rgba(86, 69, 55, 0.55)',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
  },
  stagePillActive: {
    borderStyle: 'solid',
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
  },
  stagePillDone: { backgroundColor: PAPER.sageHeader, borderColor: PAPER.teal, borderStyle: 'solid' },
  stagePillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.creamDeep },
  stagePillTextActive: { color: PAPER.ink },
  stagePillTextDone: { color: PAPER.tealDark },
  draftTapeHost: { position: 'relative', paddingTop: 5 },
  draftTape: { position: 'absolute', top: -1, alignSelf: 'center', zIndex: 8 },
  sectionCardInner: {
    padding: 13,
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
  secHeadActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fullPill: {
    backgroundColor: PAPER.goldBanner,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  fullPillText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 0.5, color: '#6D460A' },
  rerollBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.cream,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.kraftDark,
    paddingHorizontal: 9,
    paddingVertical: 5,
    ...PAPER_SHADOW.sm,
  },
  freeRerollBtn: {
    backgroundColor: PAPER.goldBanner,
    borderColor: PAPER.goldDark,
    borderBottomColor: PAPER.goldEdge,
  },
  rerollText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  pickBtn: {
    backgroundColor: PAPER.gold,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: PAPER.goldEdge,
    borderBottomColor: '#9B7012',
    paddingHorizontal: 11,
    paddingVertical: 7,
    minWidth: 64,
    alignItems: 'center',
    ...PAPER_SHADOW.sm,
  },
  pickBtnText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink },
  synergyStrip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 6, paddingVertical: 1 },
  synergyText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800' },
  synergyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  synergyPillText: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '800', color: INK },
  clashBox: {
    backgroundColor: '#FBF2D6',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 2,
  },
  clashText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#7C4B0C', lineHeight: 16 },
  claimedStripText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.tealDark },
  evoSub: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16 },
  evoCard: {
    position: 'relative',
    backgroundColor: '#F4EEFB',
    borderRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: '#7C4DB3',
    borderBottomColor: '#5B328A',
    padding: 11,
    gap: 5,
    ...PAPER_SHADOW.sm,
  },
  evoCardStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 8,
    borderWidth: 1.1,
    borderStyle: 'dashed',
    borderColor: 'rgba(109, 40, 217, 0.28)',
  },
  evoCardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  evoCardTitle: { fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: PAPER.ink },
  evoCardParent: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#5B21B6' },
  awakenPill: {
    backgroundColor: '#6D28D9',
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  awakenPillText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: COLORS.canvasWhite },
  evoCardCond: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#4C1D95' },
  evoCardTagline: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16 },
  passiveChoiceCard: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    padding: 11,
    gap: 6,
    ...PAPER_SHADOW.sm,
  },
  passiveCardStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 8,
    borderWidth: 1.1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  passiveChoiceIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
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
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: TONE.upside,
  },
  coopBannerInner: { justifyContent: 'center', paddingVertical: 4 },
  coopReadyText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.tealDark },
  confirmSkipInner: {
    padding: 11,
    gap: 8,
  },
  confirmSkipText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: '#7C4B0C', lineHeight: 17 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nb3RewardCta: {
    flex: 1,
    position: 'relative',
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  nb3RewardCtaRow: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  nb3RewardCtaText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: PAPER.ink,
  },
});

export default SpireRewardScreen;
