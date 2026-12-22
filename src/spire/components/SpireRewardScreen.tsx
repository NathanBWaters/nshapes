/**
 * Starfall Summit — Staged Post-Battle Victory & Synergy-Weighted Draft Screens.
 * Step flow per victory: `results` → `weapon` → `evolution` → `swap` (Act 1 Final Boss non-Endless skips upgrades).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type ScrollView } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import Icon, { type IconName } from '@/components/Icon';
import { PaperRibbon, PaperSurface, StitchedButton, TornBanner, WashiTape, WeaponArtIcon } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { formatBigNumber } from '@/utils/bigNumber';
import { CoinIcon, formatCoins } from '@/utils/currency';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { useColorblind } from '@/utils/cardColors';
import { EASE, MS, SCALE, SPRING, STAGGER, reducedFadeMs, stayTiming } from '@/utils/motion';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';
import { armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import { getBiome } from '@/adventure/data/biomes';
import { evolutionConditionText, getWeaponEvolution } from '@/adventure/data/evolutions';
import { evolutionLifecycle } from '@/adventure/engine/evolutions';
import { foeDisplay } from '@/adventure/data/foes';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { buildDamageStory, buildSpireRunDamageStory } from '@/adventure/engine/damageStory';
import { beltSynergyAttrSet } from '@/adventure/ui/synergyMeta';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import { EvoRichText } from '@/adventure/components/EvoRichText';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { WeaponUpgradeCelebration, WeaponUpgradePreviewStrip } from '@/adventure/components/WeaponUpgradeDelta';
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
import { WeaponOfferRow } from '@/adventure/components/SharedCards';
import { AnimatedDisclosure } from '@/adventure/components/ui';
import { band, sfx } from '@/audio';
import type { WardrobeLoadout } from '@/rig/types';
import type { Weapon } from '@/types';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { FINAL_SUMMIT_ACT } from '../data/encounters';
import { buildSpireWeaponBuilds } from '../engine/bridge';
import { canRerollRewardEvolutions, EVOLUTION_REROLL_COST, MAX_SUMMIT_WEAPONS, SKIP_WEAPON_COINS, rewardRerollCost } from '../engine/runState';
import type { CoopPlayerDamageBreakdown } from '@/coop/protocol';
import type { CoopDamageComparison, SpireCoopReadyBarrier, SpireLastFightSnapshot, SpireRewardBundle, SpireRun } from '../types';
import { CoopDamageComparisonCard, coopBreakdownToDamageStory } from './CoopDamageComparisonCard';
import SpireBeltBar from './SpireBeltBar';
import SpireSwapForgePanel from './SpireSwapForgePanel';
import SpireSwapPicker from './SpireSwapPicker';
import { SPIRE_MOTION_INSTANT, SpireCrossfadeSwap, SpireStaggerItem, SpireTactilePressable } from './SpireMotion';
import { SpireCoopReadyBanner, SpireOfferSynergyNotes, computeWeaponOfferMeta, getCoopReadyCta, spireUiStyles } from './spireUi';

export type SpireRewardStage = 'results' | 'weapon' | 'evolution' | 'swap';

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
  onClaimEvolution?: (evoId: string) => void;
  onRerollEvolutions?: () => void;
  onSkipEvolution?: () => void;
  onClaimSwap?: (index: number) => void;
  onRerollSwaps?: () => void;
  onSkipSwap?: () => void;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  /** Optional initial stage override (used by `/dev/summit?room=swap_forge`). */
  initialStage?: SpireRewardStage;
  coopReady?: SpireCoopReadyBarrier;
  coopComparison?: CoopDamageComparison | null;
  coopBreakdowns?: Readonly<Record<string, CoopPlayerDamageBreakdown>>;
  coopLocalPlayerId?: string;
  heroLoadoutOverride?: WardrobeLoadout | null;
  onContinue: () => void;
}

const STAGE_LABELS: Record<SpireRewardStage, string> = {
  results: 'Results',
  weapon: 'Weapon',
  evolution: 'Evolution',
  swap: 'Swap Forge',
};
const NEXT_STAGE_LABELS: Record<SpireRewardStage, string> = {
  results: 'Back to Results',
  weapon: 'Next: Choose Weapon →',
  evolution: 'Next: Awaken Evolution →',
  swap: 'Next: Swap Forge →',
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
  onClaimEvolution,
  onRerollEvolutions,
  onSkipEvolution,
  onClaimSwap,
  onRerollSwaps,
  onSkipSwap,
  onReorderWeapon,
  onSelectEvolution,
  initialStage,
  coopReady,
  coopComparison,
  coopBreakdowns,
  coopLocalPlayerId,
  heroLoadoutOverride,
  onContinue,
}) => {
  const reduced = useReducedMotion();
  const colorblind = useColorblind();
  const isFinalSummitWin = Boolean(reward.isActBoss && run.act === FINAL_SUMMIT_ACT && !run.endless);

  const stages = useMemo<SpireRewardStage[]>(() => {
    const out: SpireRewardStage[] = ['results'];
    if (isFinalSummitWin) return out;
    if (reward.weaponOptions.length > 0) out.push('weapon');
    if ((reward.evolutionOptions?.length ?? 0) > 0) out.push('evolution');
    if ((reward.swapOffers?.length ?? 0) > 0) out.push('swap');
    return out;
  }, [isFinalSummitWin, reward.weaponOptions.length, reward.evolutionOptions, reward.swapOffers]);

  const rewardKey = `${run.act}-${run.floor}-${reward.nodeKind}-${reward.foeName}`;
  const [stage, setStage] = useState<SpireRewardStage>(() =>
    initialStage && stages.includes(initialStage) ? initialStage : 'results'
  );
  const [inspectWeaponId, setInspectWeaponId] = useState<string | null>(null);
  const [swapIdx, setSwapIdx] = useState<number | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [expandedEvoIds, setExpandedEvoIds] = useState<Partial<Record<string, boolean>>>({});
  const [selectedBreakdownPlayerId, setSelectedBreakdownPlayerId] = useState<string | null>(null);

  const claimSeqRef = useRef(0);
  const claimedWeaponNameRef = useRef<string | null>(null);
  const [claimedUpgrade, setClaimedUpgrade] = useState<{ weaponId: string; fromLevel: number; toLevel: number } | null>(null);

  useEffect(() => {
    setStage(initialStage && stages.includes(initialStage) ? initialStage : 'results');
    setInspectWeaponId(null);
    setSwapIdx(null);
    setConfirmSkip(false);
    setExpandedEvoIds({});
    claimedWeaponNameRef.current = null;
    setClaimedUpgrade(null);
    setSelectedBreakdownPlayerId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rewardKey]);

  useEffect(() => { setInspectWeaponId(null); setSwapIdx(null); }, [reward.weaponRerolls]);
  useEffect(() => { if (!stages.includes(stage)) setStage('results'); }, [stages, stage]);

  const prevWeaponClaimedRef = useRef(reward.weaponClaimed);
  useEffect(() => {
    const justClaimed = reward.weaponClaimed && !prevWeaponClaimedRef.current;
    prevWeaponClaimedRef.current = reward.weaponClaimed;
    if (!justClaimed) return;
    if (stage === 'weapon') {
      if (!reward.evolutionClaimed && stages.includes('evolution')) {
        setStage('evolution');
      } else if (!reward.swapClaimed && stages.includes('swap')) {
        setStage('swap');
      }
    }
  }, [reward.weaponClaimed, reward.evolutionClaimed, reward.swapClaimed, stage, stages]);

  const prevEvolutionClaimedRef = useRef(reward.evolutionClaimed);
  useEffect(() => {
    const justClaimed = Boolean(reward.evolutionClaimed) && !prevEvolutionClaimedRef.current;
    prevEvolutionClaimedRef.current = reward.evolutionClaimed;
    if (justClaimed && stage === 'evolution' && !reward.swapClaimed && stages.includes('swap')) {
      setStage('swap');
    }
  }, [reward.evolutionClaimed, reward.swapClaimed, stage, stages]);

  const scrollRef = useRef<ScrollView | null>(null);
  useAutoSpotlight({
    tourId: 'spire_reward_draft',
    speaker: run.fighter,
    enabled: !isFinalSummitWin && !coopReady && stage === 'weapon' && !reward.weaponClaimed,
    delayMs: 360,
    dismissWhenDisabled: true,
    dismissOnUnmount: true,
  });

  const beltFull = run.weapons.length >= MAX_SUMMIT_WEAPONS;
  const unclaimedStages = useMemo<SpireRewardStage[]>(() => {
    if (isFinalSummitWin) return [];
    const list: SpireRewardStage[] = [];
    if (stages.includes('weapon') && !reward.weaponClaimed) list.push('weapon');
    if (stages.includes('evolution') && !reward.evolutionClaimed) list.push('evolution');
    if (stages.includes('swap') && !reward.swapClaimed) list.push('swap');
    return list;
  }, [isFinalSummitWin, stages, reward.weaponClaimed, reward.evolutionClaimed, reward.swapClaimed]);
  const nextUnclaimedStage = unclaimedStages.find(s => s !== stage) ?? unclaimedStages[0] ?? null;
  const offerWeapons = useMemo<Record<string, Weapon>>(() => {
    const out: Record<string, Weapon> = {};
    for (const o of reward.weaponOptions) {
      const w = getArmoryWeapon(o.weaponId, { [o.weaponId]: { level: o.level, tuning: {} } });
      if (w) out[o.weaponId] = w;
    }
    return out;
  }, [reward.weaponOptions]);

  const timeLeftSec = reward.timeLeftSec ?? lastFight?.run.timeLeft ?? run.stats.lastFightTimeLeftSec;
  const localComparisonPlayer = useMemo(
    () => coopComparison?.players.find(p => (coopLocalPlayerId ? p.playerId === coopLocalPlayerId : p.isLocal)) ?? null,
    [coopComparison, coopLocalPlayerId],
  );
  const damageStory = useMemo(() => {
    if (lastFight) return buildDamageStory(lastFight.run);
    const localRunStory = buildSpireRunDamageStory(run.stats.sourceDamage, run.stats.floorLedger);
    if (localRunStory) return localRunStory;
    const syncedLocal = localComparisonPlayer && coopBreakdowns?.[localComparisonPlayer.playerId];
    return syncedLocal ? coopBreakdownToDamageStory(syncedLocal) : null;
  }, [lastFight, run.stats.sourceDamage, run.stats.floorLedger, localComparisonPlayer, coopBreakdowns]);

  const activeBreakdownPlayerId = selectedBreakdownPlayerId ?? localComparisonPlayer?.playerId ?? null;
  const selectedComparisonPlayer = useMemo(
    () => (activeBreakdownPlayerId ? coopComparison?.players.find(p => p.playerId === activeBreakdownPlayerId) ?? null : null),
    [coopComparison, activeBreakdownPlayerId],
  );
  const viewingTeammate = Boolean(selectedComparisonPlayer && !selectedComparisonPlayer.isLocal);
  const selectedTeammateRawBreakdown = viewingTeammate && selectedComparisonPlayer ? coopBreakdowns?.[selectedComparisonPlayer.playerId] ?? null : null;
  const selectedTeammateStory = useMemo(
    () => (selectedTeammateRawBreakdown ? coopBreakdownToDamageStory(selectedTeammateRawBreakdown) : null),
    [selectedTeammateRawBreakdown],
  );
  const selectedTeammateBuilds = useMemo(
    () => (selectedTeammateRawBreakdown?.weaponLevels ? buildSpireWeaponBuilds({ weaponLevels: selectedTeammateRawBreakdown.weaponLevels }) : undefined),
    [selectedTeammateRawBreakdown],
  );

  const rerollCost = rewardRerollCost(reward);
  const canReroll = !reward.weaponClaimed && run.coins >= rerollCost;
  const canRerollEvos = Boolean(onRerollEvolutions && canRerollRewardEvolutions(run) && run.coins >= EVOLUTION_REROLL_COST);
  const inspectedOffer = reward.weaponOptions.find(o => o.weaponId === inspectWeaponId);
  const inspectedHeldLv = inspectedOffer && run.weapons.includes(inspectedOffer.weaponId) ? (run.weaponLevels[inspectedOffer.weaponId] ?? 1) : undefined;
  const inspectedIsUpgrade = Boolean(inspectedOffer && inspectedHeldLv !== undefined && inspectedHeldLv < MAX_WEAPON_LEVEL);
  const inspectedWeapon = inspectedOffer ? offerWeapons[inspectedOffer.weaponId] : undefined;

  const baseCta = getCoopReadyCta(coopReady, {
    soloLabel: isFinalSummitWin ? 'Claim Summit Victory!' : reward.isActBoss ? `Advance to Act ${run.act + 1}` : 'Continue to Map',
    soloIcon: isFinalSummitWin ? 'lorc/trophy' : 'lorc/mountaintop',
    readyLabel: isFinalSummitWin ? 'Ready for Victory!' : 'Ready',
    togetherLabel: isFinalSummitWin ? 'Ready — Claim Victory Together!' : 'Ready — Continue Together!',
  });

  const handlePressContinue = () => {
    if (!isFinalSummitWin && unclaimedStages.length > 0 && !confirmSkip) {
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
    if (lastFight) return { name: lastFight.run.foeName, icon: lastFight.run.foeIcon, tier: lastFight.run.foe.tier };
    if (run.activeEncounter?.foes[0]) {
      const f = foeDisplay(run.activeEncounter.foes[0]);
      return { name: f.name, icon: f.icon, tier: f.tier };
    }
    return { name: reward.foeName };
  }, [lastFight, run.activeEncounter, reward.foeName]);

  const scoreTiles = useMemo<ResultsScoreTile[]>(() => {
    const tiles: ResultsScoreTile[] = [
      { key: 'coins', testID: 'spire-reward-coins-earned', label: 'COINS', craftIcon: 'coin' as const, value: formatCoins(reward.coinsEarned, { signed: true }), hot: reward.coinsEarned >= 25 },
    ];
    if (timeLeftSec !== undefined) {
      tiles.push({ key: 'timer', testID: 'spire-reward-time-left', label: 'TIMER', value: formatRemainingTimeLeft(timeLeftSec) });
    }
    tiles.push({ key: 'dpm', label: 'DPM', value: formatBigNumber(reward.dpm, { compactFrom: 10_000 }) });
    tiles.push({ key: 'bighit', label: 'BIG HIT', value: formatBigNumber(reward.biggestHit, { compactFrom: 10_000 }), hot: reward.biggestHit >= 25 });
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
        subtext: ch.completed ? (ch.inspiredBy || undefined) : (ch.detail || undefined),
        badgeText: ch.completed ? (ch.rewardLabel === 'Upgraded Weapon Draft' ? 'Upgraded Draft' : ch.rewardLabel) : 'MISSED',
      })),
    [reward.challengeResults],
  );

  const evolutionChoices = useMemo(
    () =>
      (reward.evolutionOptions ?? [])
        .map(id => {
          const def = getWeaponEvolution(id);
          if (!def) return null;
          const parentWeapon =
            getArmoryWeapon(def.weaponId, { [def.weaponId]: { level: run.weaponLevels[def.weaponId] ?? 1, tuning: {} } }) ??
            armoryBaseWeapon(def.weaponId);
          return { def, parentWeapon };
        })
        .filter((x): x is { def: NonNullable<ReturnType<typeof getWeaponEvolution>>; parentWeapon: Weapon | undefined } => Boolean(x)),
    [reward.evolutionOptions, run.weaponLevels],
  );

  const advanceNext = Boolean(nextUnclaimedStage && stage !== nextUnclaimedStage);
  const primaryCta: { testID: string; label: string; icon: IconName; disabled: boolean; onPress: () => void } = advanceNext && nextUnclaimedStage
    ? { testID: 'spire-reward-next-stage', label: NEXT_STAGE_LABELS[nextUnclaimedStage], icon: 'lorc/crystal-shine', disabled: false, onPress: () => { sfx('confirm'); setStage(nextUnclaimedStage); } }
    : { testID: 'spire-reward-continue', label: baseCta.label, icon: baseCta.icon, disabled: baseCta.disabled, onPress: handlePressContinue };

  const footerNode = (
    <>
      <SpireCoopReadyBanner coopReady={coopReady} testID="spire-reward-coop-status" compact />

      <SpireCrossfadeSwap swapKey={confirmSkip && unclaimedStages.length > 0 ? 'confirm-skip' : 'actions'} fast>
        {confirmSkip && unclaimedStages.length > 0 ? (
          <PaperSurface testID="spire-reward-confirm-skip" tone="creamDeep" stitched borderColor={PAPER.goldDark} radius={11} elevation="sm" contentStyle={st.confirmSkipInner}>
            <Text style={st.confirmSkipText}>
              You still have unclaimed rewards ({unclaimedStages.map(s => STAGE_LABELS[s]).join(', ')}). Leave without claiming?
            </Text>
            <View style={st.footerRow}>
              <StitchedButton
                testID="spire-reward-cancel-skip"
                variant="cream"
                size="sm"
                fullWidth
                label="Review Rewards"
                onPress={() => { sfx('click'); setConfirmSkip(false); if (nextUnclaimedStage) setStage(nextUnclaimedStage); }}
                style={spireUiStyles.flexOne}
              />
              <StitchedButton
                testID="spire-reward-continue"
                variant="gold"
                size="sm"
                fullWidth
                label={baseCta.label}
                icon={baseCta.icon}
                disabled={baseCta.disabled}
                onPress={() => { sfx('confirm'); onContinue(); }}
                style={spireUiStyles.flexOne}
              />
            </View>
          </PaperSurface>
        ) : (
          <View style={st.footerRow}>
            {stage !== 'results' && (
              <StitchedButton testID="spire-reward-back-results" variant="cream" size="sm" label="← Results" onPress={() => { sfx('click'); setStage('results'); }} />
            )}
            <SpireTactilePressable
              testID={primaryCta.testID}
              accessibilityRole="button"
              accessibilityLabel={primaryCta.label}
              disabled={primaryCta.disabled}
              onPress={primaryCta.onPress}
              style={[st.nb3RewardCta, primaryCta.disabled && { opacity: 0.48 }]}
            >
              <NineSlicePlate source={NB3_SUMMIT_ASSETS.hubCtaGold} slice={NB3_SUMMIT_SLICES.hubCtaGold.slice} edgeWidth={NB3_SUMMIT_SLICES.hubCtaGold.edgeWidth} />
              <View style={st.nb3RewardCtaRow}>
                <Icon name={primaryCta.icon} size={17} color={PAPER.ink} noShadow />
                <Text style={st.nb3RewardCtaText} numberOfLines={1}>{primaryCta.label}</Text>
              </View>
            </SpireTactilePressable>
          </View>
        )}
      </SpireCrossfadeSwap>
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
            ? isFinalSummitWin ? 'SUMMIT CONQUERED!' : `ACT ${run.act} BOSS CLEARED`
            : reward.nodeKind === 'elite' ? 'ELITE VICTORY' : 'BATTLE VICTORY'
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
        <BattleResultsScoreStrip testID="spire-reward-coins" tiles={scoreTiles} reduced={motionReduced} />
        {stages.length > 1 && (
          <View style={st.stageTabsRow} testID="spire-reward-stage-tabs">
            {stages.map((s, idx) => {
              const active = stage === s;
              const done =
                s === 'weapon'
                  ? reward.weaponClaimed
                  : s === 'evolution'
                    ? Boolean(reward.evolutionClaimed)
                    : s === 'swap'
                      ? Boolean(reward.swapClaimed)
                      : false;
              return (
                <SpireTactilePressable
                  key={s}
                  testID={`spire-reward-stage-pill-${s}`}
                  small
                  onPress={() => { sfx('click'); setConfirmSkip(false); setStage(s); }}
                  style={[st.stagePill, active && st.stagePillActive, done && !active && st.stagePillDone]}
                >
                  <Text style={[st.stagePillText, active && st.stagePillTextActive, done && !active && st.stagePillTextDone]}>
                    {`${idx + 1}. ${STAGE_LABELS[s]}${done ? ' ✓' : ''}`}
                  </Text>
                </SpireTactilePressable>
              );
            })}
          </View>
        )}
      </BattleResultsHeroBand>

      <View style={BATTLE_RESULTS_BODY_STYLE}>
        <SpireCrossfadeSwap swapKey={stage} fast>
          {stage === 'results' && (
          <View style={st.gap10}>
            {challengeRows.length > 0 && (
              <BattleOutcomeChecklist title="BATTLE CHALLENGES" showTally tallyTestID="spire-reward-challenges-tally" rows={challengeRows} reduced={motionReduced} testID="spire-reward-challenges" />
            )}
            {coopComparison && (
              <CoopDamageComparisonCard comparison={coopComparison} selectedPlayerId={activeBreakdownPlayerId} onSelectPlayer={setSelectedBreakdownPlayerId} />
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
                  <Text style={st.claimedStripText}>Waiting for {selectedComparisonPlayer.name}&apos;s Damage Breakdown…</Text>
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
                onPress={() => { sfx('click'); onReplayOpened?.(); setReplayOpen(true); }}
              />
            )}

            {onRateFun && (
              <RoundFunPrompt rating={funRating} tags={funTags} onChange={onRateFun} compact title="How did that fight feel?" testIDPrefix="spire-reward-fun" />
            )}
          </View>
        )}

        {stage === 'weapon' && (
          <View style={st.draftTapeHost}>
            <WashiTape variant="gold" angle={-2} width={52} height={13} style={st.draftTape} />
            <PaperSurface testID="spire-weapon-draft" tone="creamDeep" stitched elevation="sm" radius={13} borderColor={PAPER.kraftDark} contentStyle={st.sectionCardInner}>
              <View style={st.secHead}>
                <View style={st.secTitleRow}>
                  <PaperRibbon tone="gold" size="xs" notches="right" label="CHOOSE 1 WEAPON" />
                  {beltFull && (
                    <View style={spireUiStyles.fullPill} testID="spire-draft-belt-full">
                      <Text style={spireUiStyles.fullPillText}>{`BELT ${run.weapons.length}/${MAX_SUMMIT_WEAPONS}`}</Text>
                    </View>
                  )}
                </View>
                <AnimatedDisclosure visible={!reward.weaponClaimed} travelY={-4}>
                  <View style={st.secHeadActions}>
                    {!coopReady && <SpotlightHelpButton tourId="spire_reward_draft" compact testID="spire-reward-help-btn" />}
                    <SpireTactilePressable
                      testID="spire-draft-reroll"
                      small
                      disabled={!canReroll}
                      onPress={() => { band.cue('reelSpin'); setSwapIdx(null); setInspectWeaponId(null); setConfirmSkip(false); onRerollWeapons(); }}
                      style={[st.rerollBtn, rerollCost === 0 && st.freeRerollBtn, !canReroll && { opacity: 0.4 }]}
                    >
                      <Icon name="lorc/cycle" size={13} color={PAPER.ink} />
                      {rerollCost > 0 && <CoinIcon size={13} />}
                      <Text style={st.rerollText}>{rerollCost === 0 ? 'Free Reroll!' : `Reroll (${formatCoins(rerollCost)})`}</Text>
                    </SpireTactilePressable>
                  </View>
                </AnimatedDisclosure>
              </View>

              <SpireCrossfadeSwap swapKey={reward.weaponClaimed ? 'claimed' : `draft-${reward.weaponRerolls ?? 0}`} fast>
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
                    <View style={st.gap8}>
                      {reward.weaponOptions.map((opt, i) => {
                        const w = offerWeapons[opt.weaponId];
                        if (!w) return null;
                        const meta = computeWeaponOfferMeta(run, opt.weaponId, opt.level, {
                          mode: 'detailed',
                          requireInBelt: true,
                          maxUpgradeOnly: true,
                        });
                        return (
                          <SpireStaggerItem key={`${reward.weaponRerolls ?? 0}-${opt.weaponId}-${i}`} index={i} count={reward.weaponOptions.length} gapMs={STAGGER.card} distance={10} style={st.gap5}>
                            <WeaponOfferRow
                              weapon={w}
                              level={opt.level}
                              badges={meta.badges}
                              focused={inspectWeaponId === opt.weaponId}
                              onPress={() => { sfx('click'); setInspectWeaponId(prev => (prev === opt.weaponId ? null : opt.weaponId)); }}
                              right={
                                <SpireTactilePressable
                                  testID={`spire-draft-pick-${i}`}
                                  small
                                  onPress={() => {
                                    if (meta.needsSwap) {
                                      sfx('click');
                                      setInspectWeaponId(opt.weaponId);
                                      setSwapIdx(prev => (prev === i ? null : i));
                                      return;
                                    }
                                    claimSeqRef.current += 1;
                                    claimedWeaponNameRef.current = w.name;
                                    setClaimedUpgrade(
                                      meta.isUpgrade && meta.heldLv !== undefined
                                        ? { weaponId: opt.weaponId, fromLevel: meta.heldLv, toLevel: meta.nextLv }
                                        : null,
                                    );
                                    band.cue(meta.isUpgrade ? 'levelUp' : 'register');
                                    band.fire(w.id, 4);
                                    setSwapIdx(null);
                                    setConfirmSkip(false);
                                    onClaimWeapon(i);
                                  }}
                                  style={st.pickBtn}
                                >
                                  <Text style={st.pickBtnText}>{meta.needsSwap ? 'Swap' : meta.isUpgrade ? 'Upgrade' : 'Select'}</Text>
                                </SpireTactilePressable>
                              }
                            />

                            {meta.isUpgrade && meta.heldLv !== undefined && (
                              <WeaponUpgradePreviewStrip
                                weapon={armoryBaseWeapon(opt.weaponId) ?? w}
                                fromLevel={meta.heldLv}
                                toLevel={meta.nextLv}
                                compact
                                testID={`spire-draft-upgrade-preview-${i}`}
                              />
                            )}

                            <SpireOfferSynergyNotes
                              synergyAttrs={meta.synergyAttrs}
                              clashes={meta.clashes}
                              synergyTestID={`spire-draft-synergy-${i}`}
                              clashTestID={`spire-draft-clash-${i}`}
                            />

                            {meta.needsSwap && (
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
                                onCancel={() => { sfx('click'); setSwapIdx(null); }}
                              />
                            )}
                          </SpireStaggerItem>
                        );
                      })}

                      <StitchedButton
                        testID="spire-draft-skip"
                        variant="cream"
                        size="sm"
                        fullWidth
                        label={`Skip Weapon (+${formatCoins(SKIP_WEAPON_COINS)} coins)`}
                        onPress={() => { sfx('click'); setSwapIdx(null); setConfirmSkip(false); onSkipWeapon(); }}
                      />
                    </View>
                  </SpotlightTarget>
                )}
              </SpireCrossfadeSwap>

              {inspectedWeapon && (
                <WeaponExplainer
                  weapon={inspectedWeapon}
                  build={{ level: inspectedIsUpgrade && inspectedHeldLv !== undefined ? inspectedHeldLv : (inspectedOffer?.level ?? 1), tuning: {} }}
                  badge={inspectedIsUpgrade ? 'Upgrade Preview' : 'Preview'}
                  defaultOpen
                  evolutionMode="preview"
                  unlockedEvolutionIds={run.unlockedEvolutions}
                  allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
                  evolutionUnlockContext="summit"
                  activeSwap={run.weaponSwaps?.[inspectedWeapon.id]}
                  beltSynergyIds={beltSynergyAttrSet(run.weapons, inspectedWeapon.id)}
                />
              )}
            </PaperSurface>
          </View>
        )}

        {stage === 'evolution' && (
          <PaperSurface testID="spire-evo-draft" tone="creamDeep" stitched elevation="sm" radius={13} borderColor="#8E62B8" contentStyle={st.sectionCardInner}>
            <View style={st.secHead}>
              <PaperRibbon tone="purple" size="xs" notches="right" label="AWAKEN A WEAPON EVOLUTION" />
              <AnimatedDisclosure visible={Boolean(!reward.evolutionClaimed && onRerollEvolutions)} travelY={-4}>
                {onRerollEvolutions && (
                  <SpireTactilePressable
                    testID="spire-evo-reroll"
                    small
                    disabled={!canRerollEvos}
                    onPress={() => { band.cue('reelSpin'); setConfirmSkip(false); onRerollEvolutions(); }}
                    style={[st.rerollBtn, !canRerollEvos && { opacity: 0.4 }]}
                  >
                    <Icon name="lorc/cycle" size={13} color={PAPER.ink} />
                    <CoinIcon size={13} />
                    <Text style={st.rerollText}>{`Reroll (${formatCoins(EVOLUTION_REROLL_COST)})`}</Text>
                  </SpireTactilePressable>
                )}
              </AnimatedDisclosure>
            </View>
            <Text style={st.evoSub}>Awaken 1 Evolution on your belt — or reroll for {formatCoins(EVOLUTION_REROLL_COST)} coins.</Text>
            <SpireCrossfadeSwap swapKey={reward.evolutionClaimed ? 'evo-claimed' : `evo-${reward.evolutionRerolls ?? 0}`} fast>
              {reward.evolutionClaimed ? (
                <ClaimedWeaponBanner testID="spire-evo-claimed-banner" icon="lorc/crystal-shine" text="Evolution awakened on your belt!" />
              ) : (
                <View style={st.gap8}>
                  {evolutionChoices.map(({ def, parentWeapon }, i) => {
                    const lifecycle = evolutionLifecycle(def);
                    const lifecycleLabel = lifecycle === 'one_shot' ? 'Burst' : 'Permanent';
                    const isDetailsOpen = Boolean(expandedEvoIds[def.id]);
                    return (
                      <SpireStaggerItem key={`${reward.evolutionRerolls ?? 0}-${def.id}`} index={i} count={evolutionChoices.length} gapMs={STAGGER.card} distance={10}>
                        <View style={st.evoCard}>
                          <View pointerEvents="none" style={st.evoCardStitch} />
                          <SpireTactilePressable
                            testID={`spire-evo-pick-${i}`}
                            small
                            onPress={() => { band.cue('levelUp'); setConfirmSkip(false); onClaimEvolution?.(def.id); }}
                            style={st.evoCardBodyPress}
                          >
                            <View style={st.evoCardHead}>
                              {parentWeapon ? (
                                <WeaponArtIcon weaponId={parentWeapon.id} fallbackIcon={parentWeapon.icon} size={28} />
                              ) : (
                                <Icon name={def.icon} size={22} color="#6D28D9" noShadow />
                              )}
                              <View style={spireUiStyles.flexMinZero}>
                                <Text style={st.evoCardTitle} numberOfLines={1}>{def.name}</Text>
                                <Text style={st.evoCardParent} numberOfLines={1}>{parentWeapon?.name ?? def.weaponId} · {lifecycleLabel}</Text>
                              </View>
                              <View style={st.awakenPill}><Text style={st.awakenPillText}>Awaken</Text></View>
                            </View>
                            <Text style={st.evoCardCond}>Trigger: {evolutionConditionText(def, colorblind)}</Text>
                            <Text style={st.evoCardTagline}>{def.summary}</Text>
                          </SpireTactilePressable>
                          <View style={st.evoDetailsFooter}>
                            <SpireTactilePressable
                              testID={`spire-evo-details-toggle-${i}`}
                              small
                              onPress={() => { sfx('click'); setExpandedEvoIds(prev => ({ ...prev, [def.id]: !prev[def.id] })); }}
                              accessibilityRole="button"
                              accessibilityState={{ expanded: isDetailsOpen }}
                              accessibilityLabel={`${isDetailsOpen ? 'Hide' : 'Show'} details for ${def.name}`}
                              style={st.evoDetailsBtn}
                            >
                              <Text style={st.evoDetailsBtnText}>{isDetailsOpen ? 'Hide details ▴' : 'Details ▾'}</Text>
                            </SpireTactilePressable>
                          </View>
                          <AnimatedDisclosure visible={isDetailsOpen}>
                            <View style={st.evoDetailsBox} testID={`spire-evo-details-${i}`}>
                              <Text style={st.evoDetailsLabel}>EXACT DETAILS</Text>
                              <EvoRichText text={def.tagline} evoScaling={def.evoScaling} style={st.evoDetailsText} />
                            </View>
                          </AnimatedDisclosure>
                        </View>
                      </SpireStaggerItem>
                    );
                  })}
                  {onSkipEvolution && (
                    <StitchedButton testID="spire-evo-skip" variant="cream" size="sm" fullWidth label="Skip Evolution" onPress={() => { sfx('click'); setConfirmSkip(false); onSkipEvolution(); }} />
                  )}
                </View>
              )}
            </SpireCrossfadeSwap>
          </PaperSurface>
        )}

        {stage === 'swap' && (
          <SpireSwapForgePanel
            run={run}
            reward={reward}
            onClaimSwap={idx => {
              setConfirmSkip(false);
              onClaimSwap?.(idx);
            }}
            onRerollSwaps={
              onRerollSwaps
                ? () => {
                    setConfirmSkip(false);
                    onRerollSwaps();
                  }
                : undefined
            }
            onSkipSwap={
              onSkipSwap
                ? () => {
                    setConfirmSkip(false);
                    onSkipSwap();
                  }
                : undefined
            }
            testID="spire-swap-forge"
          />
        )}
        </SpireCrossfadeSwap>

        {stage !== 'results' && !isFinalSummitWin && (onReorderWeapon || onSelectEvolution) && (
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

const ClaimedWeaponBanner: React.FC<{
  name?: string | null;
  text?: string;
  icon?: IconName;
  testID?: string;
}> = ({ name = null, text, icon = 'lorc/checked-shield', testID = 'spire-weapon-claimed-banner' }) => {
  const reduced = useReducedMotion();
  const s = useSharedValue(SPIRE_MOTION_INSTANT || reduced ? 1 : SCALE.pop);
  const op = useSharedValue(SPIRE_MOTION_INSTANT ? 1 : 0);
  useEffect(() => {
    if (SPIRE_MOTION_INSTANT) { s.value = 1; op.value = 1; return; }
    if (reduced) {
      s.value = 1;
      op.value = 0;
      op.value = stayTiming(1, { duration: reducedFadeMs(MS.feedback), easing: EASE.ui });
      return () => cancelAnimation(op);
    }
    op.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
    s.value = withSpring(1, SPRING.playful);
    return () => { cancelAnimation(s); cancelAnimation(op); };
  }, [reduced, s, op]);
  const anim = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ scale: s.value }] }));
  return (
    <Animated.View style={anim} testID={testID}>
      <TornBanner tone="sage" icon={icon}>
        <Text style={st.claimedStripText}>{text ?? (name ? `${name} added to your belt!` : 'Weapon choice resolved.')}</Text>
      </TornBanner>
    </Animated.View>
  );
};

const st = StyleSheet.create({
  gap5: { gap: 5 },
  gap8: { gap: 8 },
  gap10: { gap: 10 },
  stageTabsRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, paddingTop: 4, alignSelf: 'stretch' },
  stagePill: { borderRadius: 999, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255, 250, 238, 0.3)', backgroundColor: 'rgba(86, 69, 55, 0.55)', paddingHorizontal: 10, paddingVertical: 4.5 },
  stagePillActive: { borderStyle: 'solid', backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  stagePillDone: { backgroundColor: PAPER.sageHeader, borderColor: PAPER.teal, borderStyle: 'solid' },
  stagePillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.creamDeep },
  stagePillTextActive: { color: PAPER.ink },
  stagePillTextDone: { color: PAPER.tealDark },
  draftTapeHost: { position: 'relative', paddingTop: 5 },
  draftTape: { position: 'absolute', top: -1, alignSelf: 'center', zIndex: 8 },
  sectionCardInner: { padding: 13, gap: 10 },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  secTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, flexShrink: 1, minWidth: 0 },
  secHeadActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rerollBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.cream, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, borderBottomColor: PAPER.kraftDark, paddingHorizontal: 9, paddingVertical: 5, ...PAPER_SHADOW.sm },
  freeRerollBtn: { backgroundColor: PAPER.goldBanner, borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge },
  rerollText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  pickBtn: { backgroundColor: PAPER.gold, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: PAPER.goldEdge, borderBottomColor: '#9B7012', paddingHorizontal: 11, paddingVertical: 7, minWidth: 64, alignItems: 'center', ...PAPER_SHADOW.sm },
  pickBtnText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink },
  claimedStripText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.tealDark },
  evoSub: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16 },
  evoCard: { position: 'relative', backgroundColor: '#F4EEFB', borderRadius: 12, borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: '#7C4DB3', borderBottomColor: '#5B328A', padding: 11, gap: 6, ...PAPER_SHADOW.sm },
  evoCardBodyPress: { gap: 5 },
  evoDetailsFooter: { flexDirection: 'row', justifyContent: 'flex-end' },
  evoDetailsBtn: { paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 999, backgroundColor: PAPER.cream, borderWidth: 1, borderColor: '#CBB89A' },
  evoDetailsBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.teal },
  evoDetailsBox: { backgroundColor: PAPER.cream, borderRadius: 9, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#CBB89A', paddingHorizontal: 9, paddingVertical: 7, gap: 3 },
  evoDetailsLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: PAPER.inkMuted },
  evoDetailsText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '600', color: PAPER.ink, lineHeight: 17 },
  evoCardStitch: { position: 'absolute', top: 3.5, right: 3.5, bottom: 3.5, left: 3.5, borderRadius: 8, borderWidth: 1.1, borderStyle: 'dashed', borderColor: 'rgba(109, 40, 217, 0.28)' },
  evoCardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  evoCardTitle: { fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: PAPER.ink },
  evoCardParent: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#5B21B6' },
  awakenPill: { backgroundColor: '#6D28D9', borderRadius: 7, paddingHorizontal: 10, paddingVertical: 5 },
  awakenPillText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: COLORS.canvasWhite },
  evoCardCond: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#4C1D95' },
  evoCardTagline: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16 },
  confirmSkipInner: { padding: 11, gap: 8 },
  confirmSkipText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: '#7C4B0C', lineHeight: 17 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nb3RewardCta: { flex: 1, position: 'relative', minHeight: 46, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 9 },
  nb3RewardCtaRow: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, maxWidth: '100%' },
  nb3RewardCtaText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', letterSpacing: 0.4, color: PAPER.ink },
});

export default SpireRewardScreen;
