/**
 * Starfall Summit — Victory (with Enter Endless Starfall!) & Defeat Summary Screen.
 *
 * Reuses `FighterAvatar`, `WeaponAvatar`, `FightReplay`, and shared `ui.tsx`.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
import {
  CraftIcon,
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  PaperTitle,
  StitchedButton,
  TheaterCurtain,
  TheaterPedestal,
  WashiTape,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { NB3_SUMMIT_ASSETS } from '@/components/papercraft/nb3SummitAssets';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, OVERLAP, SCALE, SPRING, STAGGER } from '@/utils/motion';
import { useCharacterLoadout } from '@/context/WardrobeContext';
import { getEmoteById } from '@/rig/emotes';
import type { WardrobeLoadout } from '@/rig/types';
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
import { TONE } from '@/adventure/components/ui';
import { sfx } from '@/audio';
import { MAX_ASCENSION } from '../data/ascensions';
import { buildSpireWeaponBuilds, spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS } from '../engine/runState';
import { computeSpireRating, formatSpireShareCard } from '../engine/share';
import { buildSummitRecap } from '../engine/summitRecap';
import { COOP_MAX_PLAYERS, type CoopPlayerDamageBreakdown, type CoopPlayerInfo } from '@/coop/protocol';
import type {
  CoopDamageComparison,
  SpireClimbHighlights,
  SpireLastFightSnapshot,
  SpireRun,
} from '../types';
import { SPIRE_MOTION_INSTANT, SpireCountUp, SpireStaggerItem } from './SpireMotion';
import {
  CoopDamageComparisonCard,
  coopBreakdownToDamageStory,
} from './CoopDamageComparisonCard';
import { SummitHighlightReelModal } from './SummitHighlightReelModal';
import { SummitGroupPhotoModal } from './SummitGroupPhotoModal';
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
  coopPlayers?: readonly CoopPlayerInfo[] | null;
  climbHighlights?: SpireClimbHighlights;
  localPlayerName?: string;
  localWardrobe?: WardrobeLoadout;
  /** Optional dev/preview shortcut to open straight into the Highlight Reel or Group Photo Studio. */
  initialModal?: 'reel' | 'photo' | null;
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
  coopPlayers = null,
  climbHighlights,
  localPlayerName,
  localWardrobe,
  initialModal = null,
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
  const [showSummitReel, setShowSummitReel] = useState(initialModal === 'reel');
  const [showGroupPhoto, setShowGroupPhoto] = useState(initialModal === 'photo');
  const [heroReactionId, setHeroReactionId] = useState(0);
  const canCaptureVideo = useMemo(() => isOnDeviceVideoCaptureSupported(), []);
  const selfProfile = useSocialProfile();
  const defaultLocalWardrobe = useCharacterLoadout(run.fighter);
  const resolvedLocalWardrobe = localWardrobe ?? defaultLocalWardrobe;
  const resolvedLocalName = localPlayerName ?? selfProfile?.displayName;
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [usernameNudgeDismissed, setUsernameNudgeDismissed] = useState(false);

  useEffect(() => {
    if (initialModal === 'reel') {
      setShowGroupPhoto(false);
      setShowSummitReel(true);
    } else if (initialModal === 'photo') {
      setShowSummitReel(false);
      setShowGroupPhoto(true);
    }
  }, [initialModal]);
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

  const recapRun = useMemo(
    () =>
      run.phase === (victory ? 'victory' : 'defeat')
        ? run
        : { ...run, phase: (victory ? 'victory' : 'defeat') as SpireRun['phase'] },
    [run, victory],
  );
  const recap = useMemo(
    () =>
      buildSummitRecap({
        run: recapRun,
        localPlayerName: resolvedLocalName,
        localWardrobe: resolvedLocalWardrobe,
        climbHighlights: climbHighlights ?? run.climbHighlights,
        coopComparison: coopClimbComparison ?? coopLastFightComparison,
        coopBreakdowns: coopBreakdowns ? { ...coopBreakdowns } : null,
        coopPlayers: coopPlayers ? [...coopPlayers] : null,
      }),
    [
      recapRun,
      resolvedLocalName,
      resolvedLocalWardrobe,
      climbHighlights,
      run.climbHighlights,
      coopClimbComparison,
      coopLastFightComparison,
      coopBreakdowns,
      coopPlayers,
    ],
  );
  const leadMember = recap.crew[0];
  const crestCrew = useMemo(() => recap.crew.slice(0, COOP_MAX_PLAYERS), [recap.crew]);
  const crestRows = useMemo(() => {
    if (crestCrew.length <= 4) return [crestCrew];
    const topCount = Math.ceil(crestCrew.length / 2);
    return [crestCrew.slice(0, topCount), crestCrew.slice(topCount)];
  }, [crestCrew]);
  const modalOverlayOpen = showSummitReel || showGroupPhoto || Boolean(highlightReelPlan) || replayOpen;
  const animateEndAvatars = !motionReduced && !modalOverlayOpen;
  const victorSubject = recap.isCoop ? `Your ${recap.crew.length}-hero crew` : run.fighter;
  const victorySubtitle = run.isDaily
    ? `${victorSubject} conquered today's Daily Climb${run.dailyDate ? ` (${run.dailyDate})` : ''}!`
    : validUnlockedAscension !== null
      ? `${victorSubject} shattered the Starfall Summit! Ascension ${validUnlockedAscension} is now unlocked.`
      : run.ascension >= MAX_ASCENSION
        ? `${victorSubject} conquered Starfall Apex (Ascension ${MAX_ASCENSION})!`
        : `${victorSubject} shattered the Starfall Summit!`;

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
      backgroundColor={victory ? PAPER.navy : PAPER.walnut}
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
              fightId={lastFight.fightId}
              replayId={socialResult?.replayId ?? null}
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
          <SummitHighlightReelModal
            visible={showSummitReel}
            recap={recap}
            onClose={() => setShowSummitReel(false)}
            onOpenGroupPhoto={() => {
              setShowSummitReel(false);
              setShowGroupPhoto(true);
            }}
          />
          <SummitGroupPhotoModal
            visible={showGroupPhoto}
            recap={recap}
            onClose={() => setShowGroupPhoto(false)}
            onBackToReel={() => {
              setShowGroupPhoto(false);
              setShowSummitReel(true);
            }}
          />
        </>
      }
    >
      <BattleResultsHeroBand
        won={victory}
        sunburstStars={victory ? 3 : 0}
        reduced={motionReduced || modalOverlayOpen}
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
          recap.isCoop && crestCrew.length >= 2 ? (
            victory ? (
              <View style={st.victoryTheaterWrap} testID="spire-end-crew-crest">
                <TheaterCurtain
                  curtainIntensity="compact"
                  showPedestal={false}
                  showSpotlight
                  showStars
                  style={st.victoryTheaterCurtain}
                >
                  <View style={st.victoryTheaterInner}>
                    <Animated.View style={[st.crewBannerRibbonWrap, crestAnim]} testID="spire-end-crest">
                      <PaperRibbon
                        tone="gold"
                        size="xs"
                        foldedTails
                        stitched
                      >
                        <View style={st.ribbonIconRow}>
                          <CraftIcon name="trophy" size={14} />
                          <Text style={st.ribbonDarkText} numberOfLines={1}>ALL-STAR CREW</Text>
                        </View>
                      </PaperRibbon>
                    </Animated.View>
                    <View style={crestRows.length > 1 ? st.crewCrestGrid : undefined}>
                      {crestRows.map((row, rowIdx) => (
                        <View
                          key={`crest-row-${rowIdx}`}
                          style={[st.crewCrestRow, crestCrew.length >= 5 && st.crewCrestRowCompact]}
                        >
                          {row.map(member => {
                            const isLargeCrew = crestCrew.length >= 5;
                            const isMegaCrew = crestCrew.length >= 7;
                            const isQuad = crestCrew.length >= 4;
                            const rigSize = isMegaCrew
                              ? 46
                              : isLargeCrew
                                ? 52
                                : isQuad
                                  ? 66
                                  : 78;
                            return (
                              <View
                                key={member.id}
                                style={[st.crewCrestSlot, isLargeCrew && st.crewCrestSlotCompact]}
                              >
                                <View
                                  style={[
                                    st.crewAvatarHalo,
                                    isLargeCrew && st.crewAvatarHaloCompact,
                                    {
                                      borderColor: member.color,
                                      backgroundColor: 'rgba(251, 246, 234, 0.1)',
                                    },
                                  ]}
                                >
                                  <PaperSticker borderPx={1.5}>
                                    <FighterAvatar
                                      character={member.fighter}
                                      size={rigSize}
                                      closeup="full"
                                      loadoutOverride={member.wardrobe}
                                      health={run.hearts}
                                      maxHealth={run.maxHearts}
                                      mood="victory"
                                      emote={getEmoteById(member.suggestedEmoteId)}
                                      emotePlayId={Math.max(1, heroReactionId)}
                                      emotion={member.suggestedEmotion}
                                      animate={animateEndAvatars}
                                      interactive
                                    />
                                  </PaperSticker>
                                </View>
                                <View
                                  style={[
                                    st.crewNamePlate,
                                    isLargeCrew && st.crewNamePlateCompact,
                                    { borderColor: member.color },
                                  ]}
                                >
                                  <View style={[st.crewNameDot, { backgroundColor: member.color }]} />
                                  <Text
                                    style={[st.crewNameText, isLargeCrew && st.crewNameTextCompact]}
                                    numberOfLines={1}
                                  >
                                    {member.playerName}
                                  </Text>
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      ))}
                    </View>
                  </View>
                </TheaterCurtain>
              </View>
            ) : (
              <View style={st.crewCrestWrap} testID="spire-end-crew-crest">
                <Animated.View
                  style={[st.crewBannerPill, st.crewDefeatBannerPill, crestAnim]}
                  testID="spire-end-crest"
                >
                  <CraftIcon name="skull" size={15} />
                  <Text
                    style={[st.crewBannerText, st.crewDefeatBannerText]}
                    numberOfLines={1}
                  >
                    CREW CLIMB
                  </Text>
                </Animated.View>
                <View style={crestRows.length > 1 ? st.crewCrestGrid : undefined}>
                  {crestRows.map((row, rowIdx) => (
                    <View
                      key={`crest-row-${rowIdx}`}
                      style={[st.crewCrestRow, crestCrew.length >= 5 && st.crewCrestRowCompact]}
                    >
                      {row.map(member => {
                        const isLargeCrew = crestCrew.length >= 5;
                        const isMegaCrew = crestCrew.length >= 7;
                        const isQuad = crestCrew.length >= 4;
                        const rigSize = isMegaCrew
                          ? 42
                          : isLargeCrew
                            ? 48
                            : isQuad
                              ? 58
                              : 68;
                        return (
                          <View
                            key={member.id}
                            style={[st.crewCrestSlot, isLargeCrew && st.crewCrestSlotCompact]}
                          >
                            <View
                              style={[
                                st.crewAvatarHalo,
                                isLargeCrew && st.crewAvatarHaloCompact,
                              ]}
                            >
                              <PaperSticker borderPx={1.5}>
                                <FighterAvatar
                                  character={member.fighter}
                                  size={rigSize}
                                  closeup="full"
                                  loadoutOverride={member.wardrobe}
                                  health={0}
                                  maxHealth={run.maxHearts}
                                  mood="defeat"
                                  animate={animateEndAvatars}
                                  interactive
                                />
                              </PaperSticker>
                            </View>
                            <View
                              style={[
                                st.crewNamePlate,
                                isLargeCrew && st.crewNamePlateCompact,
                                { borderColor: member.color },
                              ]}
                            >
                              <View style={[st.crewNameDot, { backgroundColor: member.color }]} />
                              <Text
                                style={[st.crewNameText, isLargeCrew && st.crewNameTextCompact]}
                                numberOfLines={1}
                              >
                                {member.playerName}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </View>
            )
          ) : victory ? (
            <View style={st.victoryTheaterWrap} testID="spire-end-solo-crest">
              <TheaterCurtain
                curtainIntensity="compact"
                showPedestal={false}
                showSpotlight
                showStars
                style={st.victoryTheaterCurtain}
              >
                <View style={st.victoryTheaterInner}>
                  <Animated.View style={[st.soloCrestEmblem, st.soloCrestEmblemRow, crestAnim]} testID="spire-end-crest">
                    <CraftIcon name="star" size={18} />
                    <Image
                      source={NB3_HUB_ASSETS.lbTrophy}
                      resizeMode="contain"
                      accessibilityIgnoresInvertColors
                      style={{ width: 42, height: 42 }}
                    />
                    <CraftIcon name="star" size={18} />
                  </Animated.View>
                  <TheaterPedestal width={196} style={st.soloPedestal}>
                    <PaperSticker borderPx={2}>
                      <FighterAvatar
                        character={run.fighter}
                        size={106}
                        closeup="full"
                        loadoutOverride={leadMember?.wardrobe ?? resolvedLocalWardrobe}
                        health={run.hearts}
                        maxHealth={run.maxHearts}
                        mood="victory"
                        emote={getEmoteById('victory_boogie')}
                        emotePlayId={Math.max(1, heroReactionId)}
                        emotion="victory_proud"
                        reaction={heroReactionId > 0 ? { type: 'ecstatic', id: heroReactionId } : null}
                        animate={animateEndAvatars}
                        interactive
                      />
                    </PaperSticker>
                  </TheaterPedestal>
                  <PaperTitle
                    text={run.fighter.toUpperCase()}
                    color={PAPER.goldLight}
                    outlineColor={PAPER.ink}
                    extrudeColor="#0D151D"
                    size={17}
                  />
                </View>
              </TheaterCurtain>
            </View>
          ) : (
            <View style={st.soloCrestWrap} testID="spire-end-solo-crest">
              <Animated.View style={[st.soloCrestEmblem, crestAnim]} testID="spire-end-crest">
                <Image
                  source={NB3_SUMMIT_ASSETS.iconSkull}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                  style={{ width: 42, height: 42 }}
                />
              </Animated.View>
              <View style={st.soloHeroStage}>
                <PaperSticker borderPx={2}>
                  <FighterAvatar
                    character={run.fighter}
                    size={88}
                    closeup="full"
                    loadoutOverride={leadMember?.wardrobe ?? resolvedLocalWardrobe}
                    health={0}
                    maxHealth={run.maxHearts}
                    mood="defeat"
                    animate={animateEndAvatars}
                    interactive
                  />
                </PaperSticker>
              </View>
            </View>
          )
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
            <NineSlicePlate
              source={NB3_HUB_ASSETS.cardCream}
              slice={NB3_HUB_SLICES.cardCream.slice}
              edgeWidth={{ top: 10, right: 10, bottom: 11, left: 10 }}
            />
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

        {/* Crew Honors Card (Equal Badass Titles + Personalized Compliments) + Highlight Reel & Crew Photo CTAs */}
        <SpireStaggerItem index={0} count={5} baseDelayMs={MS.feedback} gapMs={STAGGER.item}>
          <PaperSurface
            testID="spire-end-awards-card"
            tone={victory ? 'navy' : 'walnut'}
            stitched
            elevation="md"
            radius={14}
            borderWidth={2}
            borderColor={victory ? PAPER.goldDark : PAPER.walnutBorder}
            contentStyle={st.awardsCardInner}
          >
            <View style={st.awardsHeaderRow}>
              <PaperRibbon
                tone="gold"
                size="xs"
                notches="right"
              >
                <View style={st.ribbonIconRow}>
                  <CraftIcon name="trophy" size={13} />
                  <Text style={st.ribbonDarkText} numberOfLines={1}>
                    {recap.isCoop ? 'CREW HONORS' : 'CLIMB HONORS'}
                  </Text>
                </View>
              </PaperRibbon>
              <View style={st.awardsSummaryChip}>
                <CraftIcon name="star" size={14} />
                <Text style={st.awardsSummaryChipText} numberOfLines={1}>
                  {recap.isCoop ? `${recap.crew.length} HEROES` : (leadMember?.title ?? 'STARFALL ACE')}
                </Text>
              </View>
            </View>

            <Text style={st.crewTaglineText} testID="spire-end-crew-tagline" numberOfLines={2}>
              {recap.crewTagline}
            </Text>

            <View style={st.awardList}>
              {recap.crew.map(member => (
                <View
                  key={member.id}
                  testID={`spire-end-award-${member.id}`}
                  style={st.awardRow}
                >
                  <View style={[st.awardAccentRail, { backgroundColor: member.color }]} />
                  <View style={st.awardIdentityCol}>
                    <View style={st.awardNameLine}>
                      <Text style={st.awardPlayerName} numberOfLines={1}>
                        {member.playerName}
                      </Text>
                      {member.playerName !== member.fighter && (
                        <Text style={st.awardFighterTag} numberOfLines={1}>
                          · {member.fighter}
                        </Text>
                      )}
                    </View>
                    <View style={st.awardTitleLine}>
                      <Icon
                        name={member.titleBadgeIcon}
                        size={11}
                        color={member.color}
                        noShadow
                      />
                      <Text style={[st.awardTitleText, { color: PAPER.goldLight }]} numberOfLines={1}>
                        {member.title}
                      </Text>
                    </View>
                    <Text style={st.awardComplimentText} numberOfLines={2}>
                      {member.compliment}
                    </Text>
                  </View>
                  <View style={st.awardHitCol}>
                    <Text style={st.awardHitLabel} numberOfLines={1}>
                      {member.greatestHitLabel}
                    </Text>
                    <Text style={st.awardHitValue} numberOfLines={1}>
                      {member.greatestHitValue}
                    </Text>
                  </View>
                </View>
              ))}
            </View>

            <View style={st.recapCtaRow}>
              <StitchedButton
                testID="spire-open-highlight-reel"
                variant="gold"
                size="sm"
                fullWidth
                icon="delapouite/theater"
                label="Highlight Reel"
                accessibilityLabel="Watch Summit Highlight Reel"
                onPress={() => {
                  sfx('confirm');
                  setShowGroupPhoto(false);
                  setShowSummitReel(true);
                }}
                style={{ flex: 1.15 }}
              />

              <StitchedButton
                testID="spire-open-group-photo"
                variant="teal"
                size="sm"
                fullWidth
                icon="delapouite/sparkles"
                label="Crew Photo"
                accessibilityLabel="Open Summit Crew Photo Studio"
                onPress={() => {
                  sfx('confirm');
                  setShowSummitReel(false);
                  setShowGroupPhoto(true);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </PaperSurface>
        </SpireStaggerItem>

        {/* Beat 3: Summit Rating & GPU Percentile Bar */}
        <SpireStaggerItem index={1} count={5} baseDelayMs={MS.quick} gapMs={STAGGER.item}>
          <PaperSurface
            testID="spire-end-rating"
            tone={victory ? 'navy' : 'walnut'}
            stitched
            elevation="sm"
            radius={14}
            borderColor={victory ? PAPER.navyBorder : PAPER.walnutBorder}
            contentStyle={st.ratingCardInner}
          >
            <View style={st.ratingTop}>
              <View style={[st.tierPill, { backgroundColor: rating.tierColor }]}>
                <CraftIcon name="star" size={13} />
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
          </PaperSurface>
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
                <StitchedButton
                  testID="spire-end-ally-fallback-mine"
                  variant="cream"
                  size="sm"
                  fullWidth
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
        <SpireStaggerItem index={2} count={5} baseDelayMs={MS.move} gapMs={STAGGER.item}>
          <PaperSurface
            tone="cream"
            stitched
            elevation="sm"
            radius={13}
            borderColor={PAPER.kraftRim}
            contentStyle={st.statsCardInner}
          >
            <View style={st.summaryHeadRow}>
              <PaperRibbon
                tone={victory ? 'gold' : 'crimson'}
                size="xs"
                notches="right"
              >
                <View style={st.ribbonIconRow}>
                  <CraftIcon name={victory ? 'trophy' : 'swords'} size={13} />
                  <Text style={victory ? st.ribbonDarkText : st.ribbonLightText} numberOfLines={1}>
                    {`RUN SUMMARY · SEED #${run.seed}`}
                  </Text>
                </View>
              </PaperRibbon>
              <View style={st.summaryCoinsPill}>
                <CraftIcon name="coin" size={14} />
                <Text style={st.summaryCoinsText}>{run.coins}¢</Text>
              </View>
            </View>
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
              <StitchedButton
                variant="cream"
                size="sm"
                fullWidth
                label="See Final Fight Replay"
                icon="delapouite/scroll-quill"
                onPress={() => { sfx('click'); onReplayOpened?.(); setReplayOpen(true); }}
              />
            )}
          </PaperSurface>
        </SpireStaggerItem>

        {/* Spoiler-Free Share Card + Seed URL */}
        <SpireStaggerItem index={3} count={5} baseDelayMs={MS.move} gapMs={STAGGER.item}>
          <View style={st.shareTapeHost}>
            <WashiTape variant="cream" angle={-2} width={54} height={13} style={st.shareTape} />
            <PaperSurface
              testID="spire-end-share-card"
              tone="cream"
              stitched
              elevation="sm"
              radius={13}
              borderColor={PAPER.kraftRim}
              contentStyle={st.statsCardInner}
            >
              <PaperRibbon tone="cream" size="xs" notches="right" label="SPOILER-FREE SHARE CARD" />
              <Text style={st.sharePreview}>{shareCard}</Text>
              <StitchedButton
                testID="spire-end-copy-share"
                variant="cream"
                size="sm"
                fullWidth
                label={copiedShare ? 'Copied Share Card ✓' : 'Copy Share Card & Seed Link'}
                icon="lorc/scroll-unfurled"
                onPress={() => void handleCopyShare()}
              />
            </PaperSurface>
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
        <SpireStaggerItem index={4} count={5} baseDelayMs={MS.move + STAGGER.item} gapMs={STAGGER.item}>
          <View style={st.actions}>
            {victory && onEnterEndless && (
              <StitchedButton
                testID="spire-enter-endless"
                variant="gold"
                size="md"
                fullWidth
                staples
                accessibilityLabel="Enter Endless Starfall (Act 2+)"
                onPress={() => { sfx('confirm'); onEnterEndless(); }}
              >
                <View style={st.ctaIconRow}>
                  <CraftIcon name="star" size={17} />
                  <Text style={st.ctaLabelDark} numberOfLines={1}>Enter Endless Starfall (Act 2+)</Text>
                </View>
              </StitchedButton>
            )}
            <StitchedButton
              testID="spire-play-again"
              variant={victory ? 'teal' : 'gold'}
              size="md"
              fullWidth
              staples={!victory}
              accessibilityLabel={victory ? 'Claim Victory & New Setup' : 'Climb Again'}
              onPress={() => { sfx('confirm'); onNewRun(); }}
            >
              <View style={st.ctaIconRow}>
                <CraftIcon name={victory ? 'trophy' : 'swords'} size={18} />
                <Text style={victory ? st.ctaLabelLight : st.ctaLabelDark} numberOfLines={1}>
                  {victory ? 'Claim Victory & New Setup' : 'Climb Again'}
                </Text>
              </View>
            </StitchedButton>
            <StitchedButton
              testID="spire-end-menu"
              variant="cream"
              size="md"
              fullWidth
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
  victoryTheaterWrap: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: PAPER.goldDark,
    marginTop: 2,
    ...PAPER_SHADOW.md,
  },
  victoryTheaterCurtain: {
    borderRadius: 12,
  },
  victoryTheaterInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 10,
    gap: 5,
  },
  soloPedestal: {
    marginTop: 20,
  },
  crewBannerRibbonWrap: {
    alignItems: 'center',
    marginBottom: 4,
  },
  soloCrestWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
    gap: 2,
  },
  soloCrestEmblem: {
    marginBottom: -8,
    zIndex: 2,
  },
  soloCrestEmblemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ribbonIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  ribbonDarkText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: PAPER.ink,
  },
  ribbonLightText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: '#FFFFFF',
  },
  summaryHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  summaryCoinsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.2,
    borderColor: '#CEB995',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  summaryCoinsText: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  ctaIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    maxWidth: '100%',
  },
  ctaLabelDark: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: PAPER.ink,
  },
  ctaLabelLight: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#FFFFFF',
  },
  soloHeroStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(251, 246, 234, 0.08)',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(251, 246, 234, 0.22)',
  },
  crewCrestWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 2,
    width: '100%',
  },
  crewBannerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.gold,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 10,
    paddingVertical: 2.5,
  },
  crewDefeatBannerPill: {
    backgroundColor: '#3B2320',
    borderColor: PAPER.crimson,
  },
  crewBannerText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.9,
    flexShrink: 1,
  },
  crewDefeatBannerText: {
    color: PAPER.roseBanner,
  },
  crewCrestGrid: {
    width: '100%',
    alignItems: 'center',
    gap: 6,
  },
  crewCrestRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  crewCrestRowCompact: {
    gap: 5,
    paddingHorizontal: 2,
    width: '100%',
  },
  crewCrestSlot: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 1,
    minWidth: 66,
    maxWidth: 108,
    gap: 3,
  },
  crewCrestSlotCompact: {
    minWidth: 52,
    maxWidth: 84,
    gap: 2,
  },
  crewAvatarHalo: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(251, 246, 234, 0.25)',
    padding: 3,
  },
  crewAvatarHaloCompact: {
    padding: 2,
  },
  crewNamePlate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(30, 44, 58, 0.88)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(251, 246, 234, 0.24)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    maxWidth: '100%',
  },
  crewNamePlateCompact: {
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  crewNameDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  crewNameText: {
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: PAPER.cream,
    flexShrink: 1,
  },
  crewNameTextCompact: {
    fontSize: 9,
  },
  awardsCardInner: {
    padding: 13,
    gap: 9,
  },
  awardsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  awardsSummaryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(242, 199, 68, 0.16)',
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(249, 223, 123, 0.5)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    maxWidth: '64%',
  },
  awardsSummaryChipText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.goldLight,
    letterSpacing: 0.6,
    flexShrink: 1,
  },
  crewTaglineText: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '800',
    color: PAPER.creamDeep,
    lineHeight: 17,
  },
  awardList: {
    gap: 6,
  },
  awardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(251, 246, 234, 0.08)',
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(251, 246, 234, 0.18)',
    overflow: 'hidden',
    paddingVertical: 7,
    paddingRight: 10,
    paddingLeft: 0,
    gap: 9,
  },
  awardAccentRail: {
    width: 4,
    alignSelf: 'stretch',
  },
  awardIdentityCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  awardNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  awardPlayerName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: PAPER.cream,
    flexShrink: 1,
  },
  awardFighterTag: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: '#C8BDAE',
    flexShrink: 1,
  },
  awardTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  awardTitleText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.goldLight,
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  awardComplimentText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: '#DED4C4',
    lineHeight: 14.5,
  },
  awardHitCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
    maxWidth: '42%',
  },
  awardHitLabel: {
    fontFamily: BODY_FONT,
    fontSize: 9,
    fontWeight: '800',
    color: '#C8BDAE',
    letterSpacing: 0.5,
  },
  awardHitValue: {
    fontFamily: MONO_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: PAPER.cream,
    fontVariant: ['tabular-nums'],
  },
  recapCtaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  ratingCardInner: { padding: 14, gap: 6, alignItems: 'center' },
  ratingTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tierPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  tierPillText: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.9 },
  dailyTag: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.goldLight, letterSpacing: 0.7 },
  ratingValue: { fontFamily: DISPLAY_FONT, fontSize: 22, fontWeight: '900', color: PAPER.cream, fontVariant: ['tabular-nums'] },
  ratingPercentile: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '800', color: PAPER.sageHeader },
  ratingTrack: { width: '100%', height: 7, borderRadius: 999, backgroundColor: 'rgba(251,246,234,0.16)', overflow: 'hidden', marginTop: 2 },
  ratingFill: { width: '100%', height: '100%', backgroundColor: PAPER.gold, borderRadius: 999 },
  breakdownRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 5, marginTop: 3 },
  breakdownChip: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.creamDeep,
    backgroundColor: 'rgba(251,246,234,0.12)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontVariant: ['tabular-nums'],
  },
  shareTapeHost: { position: 'relative', paddingTop: 5 },
  shareTape: { position: 'absolute', top: -1, alignSelf: 'center', zIndex: 8 },
  sharePreview: {
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    borderRadius: 8,
    padding: 10,
    fontSize: 11,
    lineHeight: 16,
    color: PAPER.ink,
    fontFamily: MONO_FONT,
  },
  statsCardInner: { padding: 13, gap: 10 },
  sec: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: PAPER.inkMuted },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: {
    width: '30%',
    flexGrow: 1,
    minWidth: 92,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    borderRadius: 9,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  metricVal: { fontFamily: MONO_FONT, fontSize: 15, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  metricLabel: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.inkMuted },
  gearWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  scopeToggle: {
    flexDirection: 'row',
    backgroundColor: PAPER.creamDeep,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.kraftDark,
    padding: 1.5,
    gap: 2,
  },
  scopeBtn: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  scopeBtnActive: {
    backgroundColor: PAPER.ink,
  },
  scopeBtnText: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  scopeBtnTextActive: {
    color: PAPER.goldLight,
  },
  allyScopeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  allyScopePill: {
    backgroundColor: PAPER.sageHeader,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.teal,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  allyScopePillText: {
    fontFamily: BODY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    color: PAPER.tealDark,
  },
  allyBackBtn: {
    backgroundColor: PAPER.ink,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  allyBackBtnText: {
    fontFamily: BODY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    color: PAPER.goldLight,
  },
  allyFallbackCard: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 12,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftRim,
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
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  allyFallbackSub: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    lineHeight: 16,
    color: PAPER.inkMuted,
  },
  claimUsernameCard: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FBF2D6',
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.goldDark,
    borderBottomColor: PAPER.goldEdge,
    paddingHorizontal: 10,
    paddingVertical: 8,
    ...PAPER_SHADOW.sm,
  },
  claimUsernameTitle: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink },
  claimUsernameSub: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: '#7C4B0C' },
  claimUsernameBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldEdge,
    backgroundColor: PAPER.gold,
  },
  claimUsernameBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink },
  claimUsernameDismiss: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { gap: 8 },
});

export default SpireEndScreen;
