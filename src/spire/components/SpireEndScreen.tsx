/**
 * Starfall Summit — Victory (with Enter Endless Starfall!) & Defeat Summary Screen.
 *
 * Reuses `FighterAvatar`, `WeaponAvatar`, `FightReplay`, and shared `ui.tsx`.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import Icon from '@/components/Icon';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { FighterAvatar } from '@/components/fighters';
import { COLORS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { EASE, MS, OVERLAP, SCALE, SPRING, STAGGER } from '@/utils/motion';
import { buildDamageStory, buildSpireRunDamageStory } from '@/adventure/engine/damageStory';
import {
  BATTLE_RESULTS_BODY_STYLE,
  BattleResultsHeroBand,
  BattleResultsShell,
  BattleResultsSocialBar,
} from '@/adventure/components/BattleResultsChrome';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import FightReplay from '@/adventure/components/FightReplay';
import { WeaponChip } from '@/adventure/components/SharedCards';
import { Btn, INK, TONE } from '@/adventure/components/ui';
import { sfx } from '@/audio';
import { MAX_ASCENSION } from '../data/ascensions';
import { buildSpireWeaponBuilds, spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS } from '../engine/runState';
import { computeSpireRating, formatSpireShareCard } from '../engine/share';
import type { CoopPlayerDamageBreakdown } from '@/coop/protocol';
import type { CoopDamageComparison, SpireLastFightSnapshot, SpireRun } from '../types';
import { SPIRE_MOTION_INSTANT, SpireCountUp, SpireStaggerItem } from './SpireMotion';
import {
  CoopDamageComparisonCard,
  coopBreakdownToDamageStory,
} from './CoopDamageComparisonCard';
import { formatRemainingTime } from '@/utils/timeFormat';
import { buildSummitShareUrl } from '@/adventure/dailySeed';
import { useSocialProfile } from '@/social/profile';
import { buildSummitSubmitRequest, extractPaceTrace } from '@/social/pace';
import type { SubmitRunResponse } from '@/social/protocol';
import { shareRunResult } from '@/social/share';
import { isOnDeviceVideoCaptureSupported } from '@/social/videoCapture';
import { buildHighlightReelFromFight, type HighlightReelPlan } from '@/social/highlightReel';
import HighlightReelModal from '@/social/components/HighlightReelModal';
import RivalComparisonCard from '@/social/components/RivalComparisonCard';
import UsernameModal from '@/social/components/UsernameModal';
import { copyToClipboard } from '@/utils/clipboard';

interface Props {
  run: SpireRun;
  victory: boolean;
  /** Newly unlocked Ascension tier from this victory (`null` on replays, Daily Climbs, or A20 cap). */
  newlyUnlockedAscension?: number | null;
  lastFight: SpireLastFightSnapshot | null;
  funRating?: FunRating | null;
  funTags?: readonly FunTag[];
  onRateFun?: (rating: FunRating | null, tags: FunTag[]) => void;
  onReplayOpened?: () => void;
  onEnterEndless?: () => void;
  onNewRun: () => void;
  onExitToMenu: () => void;
  socialResult?: SubmitRunResponse | null;
  socialServerBaseUrl?: string | null;
  onOpenLeaderboard?: () => void;
  onWatchRival?: (replayId: string) => void;
  onRematchRival?: () => void;
  coopClimbComparison?: CoopDamageComparison | null;
  coopLastFightComparison?: CoopDamageComparison | null;
  coopBreakdowns?: Readonly<Record<string, CoopPlayerDamageBreakdown>>;
  coopLocalPlayerId?: string;
}

const SpireEndScreen: React.FC<Props> = ({
  run,
  victory,
  newlyUnlockedAscension,
  lastFight,
  funRating = null,
  funTags = [],
  onRateFun,
  onReplayOpened,
  onEnterEndless,
  onNewRun,
  onExitToMenu,
  socialResult = null,
  socialServerBaseUrl,
  onOpenLeaderboard,
  onWatchRival,
  onRematchRival,
  coopClimbComparison = null,
  coopLastFightComparison = null,
  coopBreakdowns,
  coopLocalPlayerId,
}) => {
  const reduced = useReducedMotion();
  const motionReduced = SPIRE_MOTION_INSTANT || reduced;
  const [replayOpen, setReplayOpen] = useState(false);
  const [storyScope, setStoryScope] = useState<'climb' | 'final'>('climb');
  const [selectedCoopPlayerId, setSelectedCoopPlayerId] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [highlightReelPlan, setHighlightReelPlan] = useState<HighlightReelPlan | null>(null);
  const [highlightReelAutoRecord, setHighlightReelAutoRecord] = useState(false);
  const [heroReactionId, setHeroReactionId] = useState(0);
  const canCaptureVideo = useMemo(() => isOnDeviceVideoCaptureSupported(), []);
  const selfProfile = useSocialProfile();
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [usernameNudgeDismissed, setUsernameNudgeDismissed] = useState(false);
  const showClaimUsernamePill =
    Boolean(socialResult) && !selfProfile?.hasCustomName && !usernameNudgeDismissed;
  const selfTrace = useMemo(() => (lastFight ? extractPaceTrace(lastFight.run) : []), [lastFight]);
  const held = spireHeldWeapons(run);
  const builds = useMemo(() => buildSpireWeaponBuilds(run), [run]);
  const rating = useMemo(() => computeSpireRating(run, victory), [run, victory]);
  const shareCard = useMemo(() => formatSpireShareCard(run, victory), [run, victory]);

  const unlockedAscension =
    newlyUnlockedAscension !== undefined
      ? newlyUnlockedAscension
      : !run.isDaily && run.ascension < MAX_ASCENSION
        ? run.ascension + 1
        : null;
  const validUnlockedAscension =
    !run.isDaily &&
    unlockedAscension !== null &&
    unlockedAscension > run.ascension &&
    unlockedAscension <= MAX_ASCENSION
      ? unlockedAscension
      : null;
  const victorySubtitle = run.isDaily
    ? `${run.fighter} conquered today's Daily Climb${run.dailyDate ? ` (${run.dailyDate})` : ''}!`
    : validUnlockedAscension !== null
      ? `${run.fighter} shattered the Starfall Summit! Ascension ${validUnlockedAscension} is now unlocked.`
      : run.ascension >= MAX_ASCENSION
        ? `${run.fighter} conquered Starfall Apex (Ascension ${MAX_ASCENSION})!`
        : `${run.fighter} shattered the Starfall Summit!`;

  // Staged Run Climax Arc (tight, punchy, zero empty hero box frames!):
  // Beat 1 (0ms): Hero card rises + crest stamps in immediately + ceremonial golden sunburst blooms
  // Beat 2 (+96ms): Champion enters & triggers ecstatic celebration (or solemn slump)
  // Beat 3 (+160ms): Summit Rating counts up + GPU scaleX percentile bar sweeps cleanly
  // Beat 4 (+240ms): Run stats grid staggers & counts up
  // Beat 5 (+340ms): Share card & actions settle calmly last
  const crestScale = useSharedValue(motionReduced ? 1 : victory ? SCALE.slam : 0.78);
  const crestY = useSharedValue(motionReduced ? 0 : victory ? -12 : -6);
  const crestOp = useSharedValue(motionReduced ? 1 : 0.35);
  const barFill = useSharedValue(motionReduced ? rating.percentile / 100 : 0);
  const [barW, setBarW] = useState(0);

  useEffect(() => {
    if (SPIRE_MOTION_INSTANT) return;
    if (reduced) {
      crestScale.value = 1;
      crestY.value = 0;
      crestOp.value = 1;
      barFill.value = rating.percentile / 100;
      return;
    }
    crestOp.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });
    crestY.value = withTiming(0, { duration: MS.quick, easing: victory ? EASE.impact : EASE.enterSoft });
    crestScale.value = withSequence(
      withTiming(victory ? 0.92 : 1.04, { duration: MS.quick, easing: victory ? EASE.impact : EASE.enter }),
      withSpring(1, victory ? SPRING.playful : SPRING.heavy)
    );
    barFill.value = withDelay(
      MS.quick,
      withTiming(rating.percentile / 100, { duration: MS.panel + MS.feedback, easing: EASE.enterSoft })
    );
    const cheerTimer = setTimeout(() => {
      if (victory) setHeroReactionId(1);
    }, MS.feedback);
    return () => {
      clearTimeout(cheerTimer);
      cancelAnimation(crestScale);
      cancelAnimation(crestY);
      cancelAnimation(crestOp);
      cancelAnimation(barFill);
    };
  }, [victory, reduced, rating.percentile, crestScale, crestY, crestOp, barFill]);

  const crestAnim = useAnimatedStyle(() => ({
    opacity: crestOp.value,
    transform: [{ translateY: crestY.value }, { scale: crestScale.value }],
  }));
  // GPU-only scaleX anchored at the left edge via translateX(-w/2) → scaleX → translateX(w/2)
  const barAnim = useAnimatedStyle(() => {
    const frac = Math.max(0.02, Math.min(1, barFill.value));
    const half = barW / 2;
    return {
      transform: [{ translateX: -half }, { scaleX: frac }, { translateX: half }],
    };
  });

  const handleCopyShare = async () => {
    sfx('click');
    const submitReq = buildSummitSubmitRequest({
      spireRun: run,
      victory,
      lastFight,
    });
    const out = await shareRunResult({
      displayName: selfProfile?.displayName ?? 'Player',
      mode: 'summit',
      replayId: socialResult?.replayId ?? null,
      fallbackUrl: buildSummitShareUrl({
        seed: run.seed,
        dailyDate: run.isDaily ? run.dailyDate : undefined,
        fighter: run.fighter,
        ascension: run.ascension,
      }),
      stats: submitReq.stats,
      build: submitReq.build,
      serverBaseUrl: socialServerBaseUrl,
    });
    if (!out.ok) {
      await copyToClipboard(shareCard);
    }
    setCopiedShare(true);
    setShareNote(out.message);
  };

  const climbStory = useMemo(
    () => buildSpireRunDamageStory(run.stats.sourceDamage, run.stats.floorLedger),
    [run.stats.sourceDamage, run.stats.floorLedger]
  );
  const finalFightStory = useMemo(() => (lastFight ? buildDamageStory(lastFight.run) : null), [lastFight]);
  const activeComparison =
    storyScope === 'final' && coopLastFightComparison
      ? coopLastFightComparison
      : (coopClimbComparison ?? coopLastFightComparison);
  const localComparisonPlayer = useMemo(
    () =>
      activeComparison?.players.find(p =>
        coopLocalPlayerId ? p.playerId === coopLocalPlayerId : p.isLocal
      ) ?? null,
    [activeComparison, coopLocalPlayerId]
  );
  const activeSelectedPlayerId =
    selectedCoopPlayerId ?? localComparisonPlayer?.playerId ?? null;
  const selectedCoopPlayer = useMemo(
    () =>
      activeSelectedPlayerId
        ? activeComparison?.players.find(p => p.playerId === activeSelectedPlayerId) ?? null
        : null,
    [activeComparison, activeSelectedPlayerId]
  );
  const viewingAllyBreakdown = Boolean(selectedCoopPlayer && !selectedCoopPlayer.isLocal);
  const selectedAllyRawBreakdown =
    viewingAllyBreakdown && selectedCoopPlayer
      ? coopBreakdowns?.[selectedCoopPlayer.playerId] ?? null
      : null;
  const selectedAllyStory = useMemo(
    () =>
      selectedAllyRawBreakdown ? coopBreakdownToDamageStory(selectedAllyRawBreakdown) : null,
    [selectedAllyRawBreakdown]
  );
  const selectedAllyBuilds = useMemo(() => {
    if (!selectedAllyRawBreakdown?.weaponLevels) return undefined;
    return buildSpireWeaponBuilds({ weaponLevels: selectedAllyRawBreakdown.weaponLevels });
  }, [selectedAllyRawBreakdown]);
  const syncedLocalStory = useMemo(() => {
    const raw = localComparisonPlayer && coopBreakdowns?.[localComparisonPlayer.playerId];
    return raw ? coopBreakdownToDamageStory(raw) : null;
  }, [localComparisonPlayer, coopBreakdowns]);
  const activeStory =
    storyScope === 'final' && finalFightStory && finalFightStory.totalDamage > 0
      ? finalFightStory
      : climbStory ?? finalFightStory ?? syncedLocalStory;
  const canToggleScope = !!(climbStory && finalFightStory && finalFightStory.totalDamage > 0 && (run.stats.floorLedger?.length ?? 0) > 1);

  const handleSaveVideo = () => {
    sfx('click');
    const submitReq = buildSummitSubmitRequest({
      spireRun: run,
      victory,
      lastFight,
    });
    const plan = buildHighlightReelFromFight({
      displayName: selfProfile?.displayName ?? 'Player',
      mode: 'summit',
      level: lastFight?.level ?? null,
      run: lastFight?.run ?? null,
      startSave: lastFight?.saveSnapshot ?? null,
      recording: lastFight?.recording ?? null,
      replayId: socialResult?.replayId ?? null,
      stars: victory ? 3 : 0,
      won: victory,
      stats: submitReq.stats,
      build: submitReq.build,
      damageStoryOverride: activeStory,
      unlockedEvolutionIds: run.unlockedEvolutions,
      allEvolutionsUnlocked: run.unlockedEvolutions === undefined,
    });
    setHighlightReelAutoRecord(canCaptureVideo);
    setHighlightReelPlan(plan);
  };

  return (
    <BattleResultsShell
      backgroundColor="#2B2118"
      cardMaxWidth={480}
      reduced={motionReduced}
      stampStars={victory ? 3 : 0}
      testID={victory ? 'spire-victory' : 'spire-defeat'}
      afterCard={
        <>
          {lastFight && (
            <FightReplay
              visible={replayOpen}
              run={lastFight.run}
              recording={lastFight.recording ?? undefined}
              save={lastFight.saveSnapshot}
              unlockedEvolutionIds={run.unlockedEvolutions}
              allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
              evolutionUnlockContext="summit"
              onClose={() => setReplayOpen(false)}
            />
          )}
          {highlightReelPlan && (
            <HighlightReelModal
              visible
              plan={highlightReelPlan}
              autoRecord={highlightReelAutoRecord}
              onVideoExported={res => setShareNote(res.message)}
              onClose={() => setHighlightReelPlan(null)}
            />
          )}
          <UsernameModal
            visible={usernameModalOpen}
            fighter={run.fighter}
            title="Claim Your Username"
            serverBaseUrl={socialServerBaseUrl}
            onClose={() => setUsernameModalOpen(false)}
            testID="spire-username-modal"
          />
        </>
      }
    >
      <BattleResultsHeroBand
        won={victory}
        sunburstStars={victory ? 3 : 0}
        reduced={motionReduced}
        bannerText={
          victory
            ? run.isDaily
              ? 'DAILY CLIMB CLEARED!'
              : `ASCENSION ${run.ascension} CLEARED!`
            : run.endless
              ? `ENDLESS ACT ${run.act} · FLOOR ${run.floor}`
              : `ACT ${run.act} · FLOOR ${run.floor}`
        }
        crestSlot={
          <View style={st.endCrestRow}>
            <Animated.View style={crestAnim} testID="spire-end-crest">
              <Icon
                name={victory ? 'lorc/crown' : 'lorc/daemon-skull'}
                size={40}
                color={victory ? COLORS.actionYellow : '#FCA5A5'}
              />
            </Animated.View>
            <FighterAvatar
              character={run.fighter}
              size={68}
              health={victory ? run.hearts : 0}
              maxHealth={run.maxHearts}
              mood={victory ? 'victory' : 'defeat'}
              reaction={victory && heroReactionId > 0 ? { type: 'ecstatic', id: heroReactionId } : null}
              framed
              interactive
            />
          </View>
        }
        title={victory ? 'SUMMIT CONQUERED!' : 'CLIMB ENDED'}
        titleCompact
        subtitle={
          victory
            ? victorySubtitle
            : `${run.fighter} fell to ${run.defeatedBy ?? 'the Summit'} on Floor ${run.floor}.`
        }
      >
        <BattleResultsSocialBar
          onShare={handleCopyShare}
          onSaveVideo={handleSaveVideo}
          videoLabel={canCaptureVideo ? 'Save Clip' : 'Highlight Reel'}
          onOpenLeaderboard={onOpenLeaderboard}
          leaderboardLabel={
            socialResult?.ranks.friends.dpm ? `Friends #${socialResult.ranks.friends.dpm}` : 'Leaderboard'
          }
          shareNote={shareNote}
          testIDs={{
            share: 'spire-hero-share-btn',
            video: 'spire-hero-video-btn',
            leaderboard: 'spire-hero-leaderboard-btn',
          }}
        />
      </BattleResultsHeroBand>

      <View style={BATTLE_RESULTS_BODY_STYLE}>
        {/* Gentle, dismissible Username onboarding pill when score posts under a default name */}
        {showClaimUsernamePill && (
          <View style={st.claimUsernameCard} testID="spire-claim-username-pill">
            <Icon name="delapouite/scroll-quill" size={16} color="#92400E" noShadow />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.claimUsernameTitle} numberOfLines={1}>
                Put your name on the leaderboard
              </Text>
              <Text style={st.claimUsernameSub} numberOfLines={1}>
                Currently posted as {selfProfile?.displayName ?? 'Trail Critter'}
              </Text>
            </View>
            <TouchableOpacity
              testID="spire-set-username-btn"
              onPress={() => {
                sfx('click');
                setUsernameModalOpen(true);
              }}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              style={st.claimUsernameBtn}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Set your leaderboard username"
            >
              <Text style={st.claimUsernameBtnText}>Set Name</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="spire-dismiss-username-btn"
              onPress={() => {
                sfx('click');
                setUsernameNudgeDismissed(true);
              }}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
              style={st.claimUsernameDismiss}
              accessibilityRole="button"
              accessibilityLabel="Dismiss username suggestion"
            >
              <Icon name="lorc/cross-mark" size={13} color="#78716C" noShadow />
            </TouchableOpacity>
          </View>
        )}

        {/* Post-Climb "You vs. Friend" Head-to-Head Card */}
        {socialResult?.rival && (
          <RivalComparisonCard
            selfName={selfProfile?.displayName ?? 'You'}
            selfFighter={run.fighter}
            selfStats={{
              dpm: Math.round(run.stats.peakDpm),
              clearMs: Math.max(100, Math.round(lastFight?.run.elapsedMs ?? run.stats.floorsCleared * 35_000)),
              biggestHit: Math.round(run.stats.biggestHit),
              totalDamage: Math.round(run.stats.totalDamage),
              matches: run.stats.totalSets,
              mistakes: lastFight?.run.mistakes ?? 0,
              stars: victory ? 3 : 0,
              victory,
              floorsCleared: run.stats.floorsCleared,
              act: run.act,
              ascension: run.ascension,
            }}
            selfTrace={selfTrace}
            rival={socialResult.rival}
            onWatchRival={onWatchRival}
            onRematchRival={onRematchRival}
          />
        )}

        {/* Beat 3: Summit Rating & GPU Percentile Bar */}
        <SpireStaggerItem index={0} count={4} baseDelayMs={MS.quick} gapMs={STAGGER.item}>
          <View style={st.ratingCard} testID="spire-end-rating">
            <View style={st.ratingTop}>
              <View style={[st.tierPill, { backgroundColor: rating.tierColor }]}>
                <Text style={st.tierPillText}>{rating.tierName.toUpperCase()} TIER</Text>
              </View>
              {run.isDaily && run.dailyDate && (
                <Text style={st.dailyTag}>DAILY · {run.dailyDate}</Text>
              )}
            </View>
            <SpireCountUp
              target={rating.rating}
              delayMs={MS.quick + OVERLAP.primaryMs}
              ticks={10}
              prefix="Summit Rating "
              style={st.ratingValue}
            />
            <Text style={st.ratingPercentile}>
              Outscored ~{rating.percentile}% of climbers
            </Text>
            <View
              style={st.ratingTrack}
              onLayout={e => setBarW(Math.floor(e.nativeEvent.layout.width))}
            >
              <Animated.View style={[st.ratingFill, barAnim]} />
            </View>
            <View style={st.breakdownRow}>
              <Text style={st.breakdownChip}>Floors +{rating.floorPoints}</Text>
              <Text style={st.breakdownChip}>Damage/Min +{rating.dpmPoints}</Text>
              <Text style={st.breakdownChip}>Parries +{rating.parryPoints}</Text>
              {rating.evolutionPoints > 0 && (
                <Text style={st.breakdownChip}>Evolutions +{rating.evolutionPoints}</Text>
              )}
              {rating.ascensionMultiplier > 1 && (
                <Text style={st.breakdownChip}>×{rating.ascensionMultiplier} Ascension</Text>
              )}
            </View>
          </View>
        </SpireStaggerItem>

        {/* Side-by-side Co-Op Duo Damage Comparison */}
        {activeComparison && (
          <CoopDamageComparisonCard
            comparison={activeComparison}
            selectedPlayerId={activeSelectedPlayerId}
            onSelectPlayer={
              coopBreakdowns && Object.keys(coopBreakdowns).length > 0
                ? setSelectedCoopPlayerId
                : undefined
            }
          />
        )}

        {/* Cumulative Damage Story (Full Climb + optional Final Fight toggle, or selected teammate's breakdown) */}
        {viewingAllyBreakdown && selectedCoopPlayer ? (
          selectedAllyStory ? (
            <BattleDamageStory
              key={`ally-end-bd-${selectedCoopPlayer.playerId}`}
              story={selectedAllyStory}
              title={
                activeComparison?.mode === 'climb'
                  ? `${selectedCoopPlayer.name.toUpperCase()}'S FINAL FIGHT DAMAGE`
                  : `${selectedCoopPlayer.name.toUpperCase()}'S FINAL FIGHT DAMAGE`
              }
              weaponBuilds={selectedAllyBuilds}
              equippedEvolutions={selectedAllyRawBreakdown?.equippedEvolutions}
              unlockedEvolutionIds={selectedAllyRawBreakdown?.unlockedEvolutions}
              allEvolutionsUnlocked={selectedAllyRawBreakdown?.unlockedEvolutions === undefined}
              evolutionUnlockContext="summit"
              startDelayMs={0}
              reduced={reduced}
              defaultExpanded
              testID="spire-end-damage-story"
              headerRight={
                <View style={st.allyScopeRow}>
                  <View style={st.allyScopePill} testID="spire-end-ally-scope-pill">
                    <Text style={st.allyScopePillText}>Final Fight Only</Text>
                  </View>
                  {localComparisonPlayer && (
                    <TouchableOpacity
                      testID="spire-end-back-to-local-breakdown"
                      onPress={() => {
                        sfx('click');
                        setSelectedCoopPlayerId(localComparisonPlayer.playerId);
                      }}
                      style={st.allyBackBtn}
                      activeOpacity={0.8}
                    >
                      <Text style={st.allyBackBtnText}>Mine</Text>
                    </TouchableOpacity>
                  )}
                </View>
              }
            />
          ) : (
            <View style={st.allyFallbackCard} testID="spire-end-ally-breakdown-unavailable">
              <View style={st.allyFallbackHead}>
                <Icon name="lorc/scroll-unfurled" size={16} color={TONE.spent} noShadow />
                <Text style={st.allyFallbackTitle}>
                  {`${selectedCoopPlayer.name}'s Final Fight Breakdown Unavailable`}
                </Text>
              </View>
              <Text style={st.allyFallbackSub}>
                {selectedCoopPlayer.name}&apos;s detailed breakdown wasn&apos;t synced (disconnected or still uploading).
              </Text>
              {localComparisonPlayer && (
                <Btn
                  testID="spire-end-ally-fallback-mine"
                  small
                  variant="secondary"
                  label="View Your Breakdown"
                  onPress={() => {
                    sfx('click');
                    setSelectedCoopPlayerId(localComparisonPlayer.playerId);
                  }}
                />
              )}
            </View>
          )
        ) : activeStory && activeStory.totalDamage > 0 ? (
          <BattleDamageStory
            story={activeStory}
            title={activeStory === climbStory ? 'FULL CLIMB DAMAGE' : 'FINAL FIGHT DAMAGE'}
            weaponBuilds={activeStory === finalFightStory && lastFight ? lastFight.builds : builds}
            equippedEvolutions={run.equippedEvolutions}
            unlockedEvolutionIds={run.unlockedEvolutions}
            allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
            evolutionUnlockContext="summit"
            startDelayMs={380}
            reduced={reduced}
            testID="spire-end-damage-story"
            headerRight={
              canToggleScope ? (
                <View style={st.scopeToggle}>
                  <TouchableOpacity
                    testID="spire-story-scope-climb"
                    onPress={() => { sfx('click'); setStoryScope('climb'); }}
                    style={[st.scopeBtn, storyScope === 'climb' && st.scopeBtnActive]}
                    activeOpacity={0.8}
                  >
                    <Text style={[st.scopeBtnText, storyScope === 'climb' && st.scopeBtnTextActive]}>Climb</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="spire-story-scope-final"
                    onPress={() => { sfx('click'); setStoryScope('final'); }}
                    style={[st.scopeBtn, storyScope === 'final' && st.scopeBtnActive]}
                    activeOpacity={0.8}
                  >
                    <Text style={[st.scopeBtnText, storyScope === 'final' && st.scopeBtnTextActive]}>Last</Text>
                  </TouchableOpacity>
                </View>
              ) : undefined
            }
          />
        ) : null}

        {/* Beat 4: Staggered Run Stats Grid with Count-Up */}
        <SpireStaggerItem index={1} count={4} baseDelayMs={MS.move} gapMs={STAGGER.item}>
          <View style={st.statsCard}>
            <Text style={st.sec}>RUN SUMMARY · SEED #{run.seed}</Text>
            <View style={st.statGrid}>
              <Metric index={0} label="Floors" numericValue={run.stats.floorsCleared} />
              <Metric index={1} label="Peak Damage/Min" numericValue={Math.round(run.stats.peakDpm)} />
              <Metric index={2} label="Biggest Hit" numericValue={Math.round(run.stats.biggestHit)} />
              <Metric index={3} label="Total Damage" numericValue={Math.round(run.stats.totalDamage)} />
              <Metric index={4} label="Parries" value={`${run.stats.parries} (★${run.stats.perfectParries})`} />
              <Metric index={5} label="Evolutions" numericValue={run.stats.evolutionsForged} />
              {(run.stats.lastFightTimeLeftSec ?? lastFight?.run.timeLeft) !== undefined && (
                <Metric
                  index={6}
                  label="Time Left"
                  value={formatRemainingTime(run.stats.lastFightTimeLeftSec ?? lastFight?.run.timeLeft ?? 0)}
                  testID="spire-end-time-left"
                />
              )}
            </View>

            <Text style={st.sec}>FINAL ARSENAL ({held.length}/{MAX_SUMMIT_WEAPONS} WEAPONS · {run.skillNodes.length} SKILLS)</Text>
            <View style={st.gearWrap}>
              {held.map((w, i) => (
                <WeaponChip key={`${w.id}-${i}`} weapon={w} level={builds[w.id]?.level ?? 1} />
              ))}
            </View>

            {lastFight && (
              <Btn
                small
                variant="secondary"
                label="See Final Fight Replay"
                icon="delapouite/scroll-quill"
                onPress={() => { sfx('click'); onReplayOpened?.(); setReplayOpen(true); }}
              />
            )}
          </View>
        </SpireStaggerItem>

        {/* Spoiler-Free Share Card + Seed URL */}
        <SpireStaggerItem index={2} count={4} baseDelayMs={MS.move} gapMs={STAGGER.item}>
          <View style={st.statsCard} testID="spire-end-share-card">
            <Text style={st.sec}>SPOILER-FREE SHARE CARD</Text>
            <Text style={st.sharePreview}>{shareCard}</Text>
            <Btn
              testID="spire-end-copy-share"
              small
              variant="secondary"
              label={copiedShare ? 'Copied Share Card ✓' : 'Copy Share Card & Seed Link'}
              icon="lorc/scroll-unfurled"
              onPress={handleCopyShare}
            />
          </View>
        </SpireStaggerItem>

        {onRateFun && (
          <RoundFunPrompt
            rating={funRating}
            tags={funTags}
            onChange={onRateFun}
            compact
            title={victory ? 'Was that climb fun?' : 'Was that fight fun?'}
            testIDPrefix="spire-end-fun"
          />
        )}

        {/* Beat 5: Action Buttons Settle Last */}
        <SpireStaggerItem index={3} count={4} baseDelayMs={MS.move + STAGGER.item} gapMs={STAGGER.item}>
          <View style={st.actions}>
            {victory && onEnterEndless && (
              <Btn
                testID="spire-enter-endless"
                label="Enter Endless Starfall (Act 2+)"
                icon="various-artists/infinity"
                onPress={() => { sfx('confirm'); onEnterEndless(); }}
              />
            )}
            <Btn
              testID="spire-play-again"
              variant={victory ? 'secondary' : 'primary'}
              label={victory ? 'Claim Victory & New Setup' : 'Climb Again'}
              icon="lorc/mountaintop"
              onPress={() => { sfx('confirm'); onNewRun(); }}
            />
            <Btn
              testID="spire-end-menu"
              variant="secondary"
              label="Return to Main Menu"
              onPress={() => { sfx('click'); onExitToMenu(); }}
            />
          </View>
        </SpireStaggerItem>
      </View>
    </BattleResultsShell>
  );
};

const Metric: React.FC<{
  index: number;
  label: string;
  value?: string;
  numericValue?: number;
  testID?: string;
}> = ({ index, label, value, numericValue, testID }) => (
  <SpireStaggerItem
    index={index}
    count={7}
    baseDelayMs={MS.move + OVERLAP.primaryMs}
    gapMs={STAGGER.card}
    distance={8}
    style={st.metric}
  >
    <View testID={testID} style={{ alignItems: 'center' }}>
      {numericValue !== undefined && numericValue > 0 ? (
        <SpireCountUp
          target={numericValue}
          delayMs={MS.move + OVERLAP.secondaryMs + index * STAGGER.card}
          ticks={7}
          style={st.metricVal}
        />
      ) : (
        <Text style={st.metricVal}>{value ?? String(numericValue ?? 0)}</Text>
      )}
      <Text style={st.metricLabel}>{label}</Text>
    </View>
  </SpireStaggerItem>
);

const st = StyleSheet.create({
  endCrestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginTop: 2,
  },
  ratingCard: { backgroundColor: '#1E293B', borderRadius: 14, padding: 14, gap: 6, alignItems: 'center' },
  ratingTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tierPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  tierPillText: { fontSize: 10.5, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.9 },
  dailyTag: { fontSize: 10.5, fontWeight: '900', color: COLORS.actionYellow, letterSpacing: 0.7 },
  ratingValue: { fontSize: 22, fontWeight: '900', color: COLORS.canvasWhite, fontVariant: ['tabular-nums'] },
  ratingPercentile: { fontSize: 13, fontWeight: '800', color: '#99F6E4' },
  ratingTrack: { width: '100%', height: 7, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.16)', overflow: 'hidden', marginTop: 2 },
  ratingFill: { width: '100%', height: '100%', backgroundColor: COLORS.actionYellow, borderRadius: 999 },
  breakdownRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 5, marginTop: 3 },
  breakdownChip: { fontSize: 11, fontWeight: '800', color: '#E2E8F0', backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, fontVariant: ['tabular-nums'] },
  sharePreview: { backgroundColor: COLORS.canvasWhite, borderRadius: 8, padding: 10, fontSize: 11, lineHeight: 16, color: INK, fontFamily: MONO_FONT },
  statsCard: { backgroundColor: COLORS.paperBeige, borderRadius: 12, padding: 12, gap: 10 },
  sec: { fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: TONE.spent },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: { width: '30%', flexGrow: 1, minWidth: 92, backgroundColor: COLORS.canvasWhite, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 6, alignItems: 'center' },
  metricVal: { fontSize: 15, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  metricLabel: { fontSize: 11, fontWeight: '800', color: TONE.spent },
  gearWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  scopeToggle: {
    flexDirection: 'row',
    backgroundColor: COLORS.paperBeige,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#C9C2B8',
    padding: 1.5,
    gap: 2,
  },
  scopeBtn: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  scopeBtnActive: {
    backgroundColor: INK,
  },
  scopeBtnText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: INK,
  },
  scopeBtnTextActive: {
    color: COLORS.actionYellow,
  },
  allyScopeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  allyScopePill: {
    backgroundColor: '#CCFBF1',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  allyScopePillText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#115E59',
  },
  allyBackBtn: {
    backgroundColor: INK,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  allyBackBtnText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: COLORS.actionYellow,
  },
  allyFallbackCard: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: INK,
    padding: 12,
    gap: 8,
  },
  allyFallbackHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  allyFallbackTitle: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  allyFallbackSub: {
    fontSize: 11.5,
    lineHeight: 16,
    color: TONE.spent,
  },
  claimUsernameCard: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#D97706',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  claimUsernameTitle: { fontSize: 12.5, fontWeight: '900', color: INK },
  claimUsernameSub: { fontSize: 11, fontWeight: '700', color: '#78350F' },
  claimUsernameBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  claimUsernameBtnText: { fontSize: 11.5, fontWeight: '900', color: INK },
  claimUsernameDismiss: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { gap: 8 },
});

export default SpireEndScreen;
