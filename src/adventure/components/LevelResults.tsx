/**
 * End-of-level results screen: card arrival, star stamps + goal ticks, score strip,
 * damage story, unlocks, bounties, and sticky footer CTAs (choreography in ResultsMotion.tsx).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View, Text, StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { BTN_PRESS, EASE } from '@/utils/motion';
import { useColorblind } from '@/utils/cardColors';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { CraftIcon, PaperRibbon, PaperSticker, PaperSurface, StitchedButton, WashiTape, WeaponArtIcon } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from '@/components/papercraft/nb3BattleUiAssets';
import { COLORS, PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { triggerRankSealHaptic, triggerStarStampHaptic } from '@/utils/haptics';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';
import { formatCoins } from '@/utils/currency';
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { band, sfx } from '@/audio';
import type { WardrobeLoadout } from '@/rig/types';
import type { AdventureSave, LevelDef, RunState } from '../types';
import type { FightRecording } from '../engine/replay';
import { isLevelCleared, isLevelMastered, isLevelUnlocked, levelStarsEarned, type ResultApplication } from '../progress';
import { levelMaxStars } from '../data/levelChallenges';
import { damagePerMinute } from '../history';
import { getArmoryWeapon } from '../data/armory';
import { getBiome } from '../data/biomes';
import { getWeaponEvolution } from '../data/evolutions';
import { levelFoe } from '../data/foes';
import { getMechanic } from '../data/mechanics';
import { BOUNTIES, getWeaponBounties, isBountyUnlocked } from '../data/bounties';
import { MAIN_LEVELS, isFinaleLevel, mainIndexOf, getLevel } from '../data/levels';
import { STORY_BOSS_CALLBACKS } from '../data/story';
import { shouldShowDamageNumbers, companionResultsLine, diagnoseResultTip } from '../coach';
import CoinBankAnimation from './CoinBankAnimation';
import CompanionBubble from './CompanionBubble';
import { explainRunOutcome } from '../engine/challenges';
import { INK, starLandMs, starPopDelayMs, TONE, TactilePressable } from './ui';
import {
  BATTLE_RESULTS_BODY_STYLE, BattleOutcomeChecklist, BattleResultsHeroBand, BattleResultsScoreStrip,
  BattleResultsShell, BattleResultsSocialBar, BattleStatTile, BattleStatsRow,
} from './BattleResultsChrome';
import { COIN_TICK_MS, coinRollAmount, coinRollTicks, coinStartMs, FadeAt, FIGHTER_CHEER_LAG_MS, missesShownMs, ResultStars, rowTurnMs, sealLandMs, TurnOver } from './ResultsMotion';
import { buildAdventureShareUrl } from '../dailySeed';
import { useSocialProfile } from '@/social/profile';
import { buildAdventureSubmitRequest, extractPaceTrace } from '@/social/pace';
import { formatClearTime, type SubmitRunResponse } from '@/social/protocol';
import { shareRunResult } from '@/social/share';
import type { CoopPlayerDamageBreakdown } from '@/coop/protocol';
import type { CoopDamageComparison } from '@/spire/types';
import { CoopDamageComparisonCard, coopBreakdownToDamageStory } from '@/spire/components/CoopDamageComparisonCard';
import { isOnDeviceVideoCaptureSupported } from '@/social/videoCapture';
import { buildHighlightReelFromFight, type HighlightReelPlan } from '@/social/highlightReel';
import HighlightReelModal from '@/social/components/HighlightReelModal';
import RivalComparisonCard from '@/social/components/RivalComparisonCard';
import UsernameModal from '@/social/components/UsernameModal';
import { Silhouette, UnlockableAvatar, describeRewardUnlocks, describeUnlock } from './rewards';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { buildDamageStory } from '../engine/damageStory';
import BattleDamageStory from './BattleDamageStory';
import FightReplay from './FightReplay';
import { resolveVictoryCallout } from '../victoryCallout';
import { formatBattleShort, formatVsFoe } from '../battleLabels';
import { bs } from './battleShared';

const RETRY_NUDGE_STORAGE_KEY = 'trioevo:first_sub3_retry_nudge_seen';
let retryNudgeSeenMem = false;

export const isRetryNudgeSeen = (): boolean => {
  if (retryNudgeSeenMem) return true;
  try { if (storage.getString(RETRY_NUDGE_STORAGE_KEY) === '1') { retryNudgeSeenMem = true; return true; } } catch {}
  try { if (typeof localStorage !== 'undefined' && localStorage.getItem(RETRY_NUDGE_STORAGE_KEY) === '1') { retryNudgeSeenMem = true; return true; } } catch {}
  return false;
};

export const markRetryNudgeSeen = (): void => {
  retryNudgeSeenMem = true;
  try { storage.set(RETRY_NUDGE_STORAGE_KEY, '1'); } catch {}
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(RETRY_NUDGE_STORAGE_KEY, '1'); } catch {}
};

export const resetRetryNudgeForTest = (): void => {
  retryNudgeSeenMem = false;
  safeStorageRemove(storage, RETRY_NUDGE_STORAGE_KEY);
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(RETRY_NUDGE_STORAGE_KEY); } catch {}
};

export interface GrowingStrongerBadge {
  id: 'trap_reverse' | 'clean' | 'best_hit' | 'fastest' | 'closest' | 'stronger';
  label: string;
  detail: string;
  icon: IconName;
}

export const resolveGrowingStrongerBadge = (opts: {
  won: boolean;
  practice: boolean;
  run: RunState;
  isClosestYet?: boolean;
  newBest?: boolean;
  prevBestHit?: number;
}): GrowingStrongerBadge | null => {
  const { won, practice, run, isClosestYet = false, newBest = false, prevBestHit = 0 } = opts;
  if (practice) return null;
  if (!won && !isClosestYet && !newBest) return null;

  if ((run.trapsDefused ?? 0) > 0) {
    const n = run.trapsDefused;
    return {
      id: 'trap_reverse',
      label: 'TRAP REVERSE!',
      detail: `${n} ${n === 1 ? 'trap' : 'traps'} blasted right back!`,
      icon: 'lorc/time-bomb',
    };
  }
  if (won && run.mistakes === 0 && run.matches >= 3) {
    return {
      id: 'clean',
      label: '100% CLEAN!',
      detail: 'Zero mistakes all fight!',
      icon: 'lorc/checked-shield',
    };
  }
  if (run.biggestHit > 0 && ((prevBestHit > 0 && run.biggestHit > prevBestHit) || (prevBestHit === 0 && run.biggestHit >= 30))) {
    return {
      id: 'best_hit',
      label: 'NEW BEST HIT!',
      detail: `${Math.round(run.biggestHit).toLocaleString('en-US')} dmg strike!`,
      icon: 'lorc/crossed-swords',
    };
  }
  if (won && newBest) {
    return {
      id: 'fastest',
      label: 'FASTEST CLEAR!',
      detail: 'New personal-best clear speed!',
      icon: 'lorc/stopwatch',
    };
  }
  if (!won && isClosestYet) {
    const pct = run.foeMaxHp > 0 ? Math.round((1 - Math.max(0, Math.min(1, run.foeHp / run.foeMaxHp))) * 100) : 0;
    return {
      id: 'closest',
      label: 'NEW PERSONAL BEST!',
      detail: `Closest run yet — ${pct}% dealt!`,
      icon: 'delapouite/sparkles',
    };
  }
  if (won) {
    if (run.mistakes === 0) {
      return { id: 'clean', label: '100% CLEAN!', detail: 'Flawless matching!', icon: 'lorc/checked-shield' };
    }
    return {
      id: 'stronger',
      label: 'GROWING STRONGER!',
      detail: `${run.matches} matches landed!`,
      icon: 'delapouite/sparkles',
    };
  }
  return null;
};

interface Props {
  level: LevelDef;
  run: RunState;
  stars: number;
  result: ResultApplication;
  recording?: FightRecording | null;
  fightId?: string | null;
  startSave?: AdventureSave | null;
  bestDpm?: number | null;
  unlocksRevealed: boolean;
  onUserInspecting?: () => void;
  pendingUnlocksCount?: number;
  pendingHasMapKey?: boolean;
  pendingEnding?: boolean;
  onOpenUnlocks?: () => void;
  mapUnlocked?: boolean;
  campUnlocked?: boolean;
  /** When non-null, guides player onto the Map for the forced Camp -> Workshop tour (hiding optional Camp shortcut). */
  forceCampTourReason?: 'initial' | 'reforce' | null;
  nextLevel: LevelDef | null;
  nextUnlocked: boolean;
  funRating?: FunRating | null;
  funTags?: FunTag[];
  onRateFun?: (rating: FunRating | null, tags: FunTag[]) => void;
  onReplayOpened?: () => void;
  onRetry: () => void;
  onNext: () => void;
  onMap: () => void;
  onCamp: (tab?: 'fighters' | 'workshop' | 'armory' | 'bounties') => void;
  onWatchEnding?: () => void;
  socialResult?: SubmitRunResponse | null;
  socialServerBaseUrl?: string | null;
  onOpenLeaderboard?: () => void;
  onWatchRival?: (replayId: string) => void;
  onCopyRivalBuild?: () => void;
  onRematchRival?: () => void;
  heroLoadoutOverride?: WardrobeLoadout | null;
  coopComparison?: CoopDamageComparison | null;
  coopBreakdowns?: Readonly<Record<string, CoopPlayerDamageBreakdown>>;
  coopRoomCode?: string | null;
  coopIsHost?: boolean;
  coopPartySize?: number;
}

const StapledFooterCta: React.FC<{
  testID: string; onPress: () => void; a11y: string; leading: React.ReactNode; body: React.ReactNode; trailing: React.ReactNode;
}> = ({ testID, onPress, a11y, leading, body, trailing }) => (
  <TactilePressable testID={testID} onPress={onPress} style={st.nextBtn} accessibilityRole="button" accessibilityLabel={a11y}>
    <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.briefingFightStapled} slice={NB3_BATTLE_UI_SLICES.briefingFightStapled.slice} edgeWidth={NB3_BATTLE_UI_SLICES.briefingFightStapled.edgeWidth} style={st.nextBtnPlate} />
    {leading}
    <View style={[bs.flex1, { zIndex: 2 }]}>{body}</View>
    <View style={{ zIndex: 2 }}>{trailing}</View>
  </TactilePressable>
);

const RewardsClaimCta: React.FC<{
  title: string;
  subtitle: string;
  hasMapKey: boolean;
  reduced: boolean;
  onPress: () => void;
}> = ({ title, subtitle, hasMapKey, reduced, onPress }) => {
  const appActive = useAppActive();
  const osReduced = useReducedMotion();
  const textScale = useTextScale();
  const shouldAnimate = appActive && !reduced && !osReduced;
  const pulse = useSharedValue(0);
  const arrowX = useSharedValue(0);
  const shimmer = useSharedValue(-1);

  useEffect(() => {
    if (!shouldAnimate) {
      cancelAnimation(pulse);
      cancelAnimation(arrowX);
      cancelAnimation(shimmer);
      pulse.value = 0;
      arrowX.value = 0;
      shimmer.value = -1;
      return;
    }
    pulse.value = withSequence(
      withRepeat(withTiming(1, { duration: 920, easing: EASE.drift }), 5, true),
      withTiming(0.75, { duration: 400, easing: EASE.drift }),
    );
    arrowX.value = withRepeat(withTiming(5, { duration: 540, easing: EASE.drift }), 6, true);
    shimmer.value = withRepeat(
      withSequence(
        withTiming(1.3, { duration: 1100, easing: EASE.ui }),
        withDelay(1500, withTiming(-1, { duration: 0 })),
      ),
      3,
    );
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(arrowX);
      cancelAnimation(shimmer);
    };
  }, [shouldAnimate, pulse, arrowX, shimmer]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.30 + pulse.value * 0.48,
    transform: [{ scale: 1 + pulse.value * 0.032 }],
  }));
  const arrowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: arrowX.value }],
  }));
  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: shimmer.value > -0.95 && shimmer.value < 1.25 ? 0.36 : 0,
    transform: [{ translateX: shimmer.value * 240 }, { skewX: '-18deg' }],
  }));

  return (
    <View style={st.rewardsCtaShell}>
      <View testID="results-claim-rewards-pill" style={st.rewardsTapPill} pointerEvents="none">
        <CraftIcon name="sparkles" size={12} />
        <Text style={[st.rewardsTapPillText, { fontSize: scaleText(11, textScale) }]}>TAP TO OPEN!</Text>
      </View>
      <View style={st.rewardsCtaPulseWrap}>
        <Animated.View pointerEvents="none" style={[st.rewardsHalo, haloStyle]} />
        <TactilePressable
          testID="results-claim-rewards"
          onPress={onPress}
          style={[st.nextBtn, st.rewardsBtnElevated]}
          accessibilityRole="button"
          accessibilityLabel={`${title}. ${subtitle}`}
        >
          <NineSlicePlate
            source={NB3_BATTLE_UI_ASSETS.briefingFightStapled}
            slice={NB3_BATTLE_UI_SLICES.briefingFightStapled.slice}
            edgeWidth={NB3_BATTLE_UI_SLICES.briefingFightStapled.edgeWidth}
            style={st.nextBtnPlate}
          />
          <View pointerEvents="none" style={st.rewardsShimmerClip}>
            <Animated.View style={[st.rewardsShimmerBeam, shimmerStyle]} />
          </View>
          <View style={[st.ctaBadge, st.rewardsIconBadge]}>
            <CraftIcon name={hasMapKey ? 'key' : 'chest'} size={25} sticker />
          </View>
          <View style={[bs.flex1, { zIndex: 2 }]}>
            <Text style={[st.rewardsLabel, { fontSize: scaleText(15, textScale) }]}>{title}</Text>
            <Text style={[st.rewardsCtaSub, { fontSize: scaleText(11.5, textScale), lineHeight: Math.round(scaleText(11.5, textScale) * 1.32) }]}>{subtitle}</Text>
          </View>
          <Animated.View testID="results-claim-rewards-arrow" style={[st.rewardsArrowPill, arrowStyle]}>
            <Text style={st.rewardsArrowGlyph}>→</Text>
          </Animated.View>
        </TactilePressable>
      </View>
    </View>
  );
};

const LevelResults: React.FC<Props> = ({
  level, run, stars, result, recording = null, fightId = null, startSave = null, bestDpm = null,
  unlocksRevealed, onUserInspecting, pendingUnlocksCount = 0, pendingHasMapKey = false, pendingEnding = false,
  onOpenUnlocks, mapUnlocked = true, campUnlocked = true, forceCampTourReason = null, nextLevel, nextUnlocked, funRating = null, funTags = [],
  onRateFun, onReplayOpened, onRetry, onNext, onMap, onCamp, onWatchEnding, socialResult = null, socialServerBaseUrl,
  onOpenLeaderboard, onWatchRival, onCopyRivalBuild, onRematchRival, heroLoadoutOverride,
  coopComparison = null, coopBreakdowns, coopRoomCode = null, coopIsHost = false, coopPartySize = 1,
}) => {
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const resultsScrollRef = useRef<ScrollView | null>(null);
  const damageStoryYRef = useRef(0);
  const [replayOpen, setReplayOpen] = useState(false);
  const [skipAnim, setSkipAnim] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [selectedCoopPlayerId, setSelectedCoopPlayerId] = useState<string | null>(null);
  const [highlightReelPlan, setHighlightReelPlan] = useState<HighlightReelPlan | null>(null);
  const lastHighlightPlanRef = useRef<HighlightReelPlan | null>(null);
  if (highlightReelPlan) lastHighlightPlanRef.current = highlightReelPlan;
  const effectiveHighlightPlan = highlightReelPlan ?? lastHighlightPlanRef.current;
  const [highlightReelAutoRecord, setHighlightReelAutoRecord] = useState(false);
  const canCaptureVideo = useMemo(() => isOnDeviceVideoCaptureSupported(), []);
  const biome = getBiome(level.biome);
  const practice = !!level.rules.sandbox;
  const won = Boolean(result.cleared) || run.status === 'won' || stars > 0 || practice;
  const stageMaxStars = levelMaxStars(level);
  const stageEarnedStars = levelStarsEarned(result.save, level);
  const stageMastered = isLevelMastered(result.save, level);
  const displayedStageStars = won ? (stageMaxStars > 0 ? Math.min(stageMaxStars, Math.max(stageEarnedStars, stars)) : Math.max(0, stars)) : 0;
  const newStarsEarned = won ? Math.max(0, Math.min(displayedStageStars, result.newStarsEarned ?? stars)) : 0;
  const savedStageStars = won ? Math.max(0, displayedStageStars - newStarsEarned) : 0;
  const runMasteredAll = won && stageMaxStars > 0 && stars >= stageMaxStars;
  const animStars = Math.max(0, Math.min(5, newStarsEarned > 0 ? newStarsEarned : stars));
  const knockedOut = run.endReason === 'defeated';
  const hasHearts = run.hearts !== null && run.maxHearts !== null && run.maxHearts > 0;
  const newlyReachableBiome =
    result.newlyOpenedBiomes.find(b => { const first = MAIN_LEVELS.find(l => l.biome === b); return first ? isLevelUnlocked(result.save, first) : false; }) ??
    (won && nextLevel && nextUnlocked && nextLevel.biome !== level.biome ? nextLevel.biome : undefined);

  const dpm = damagePerMinute(run);
  const newBest = bestDpm !== null && dpm > bestDpm;
  const growingStrongerBadge = useMemo(
    () =>
      resolveGrowingStrongerBadge({
        won,
        practice,
        run,
        isClosestYet: Boolean(result.isClosestYet),
        newBest,
        prevBestHit: startSave?.bountyStats?.biggestHit ?? 0,
      }),
    [won, practice, run, result.isClosestYet, newBest, startSave?.bountyStats?.biggestHit]
  );
  const forceCampOnMap = Boolean(forceCampTourReason && !practice);
  const { headline: title, rankSeal } = resolveVictoryCallout({
    won, stars: practice ? null : stars, allChallengesMastered: runMasteredAll, endReason: run.endReason,
    damageReceived: run.roundStats.damageReceived, mistakes: run.mistakes, hasHearts, heartsLeft: run.hearts,
    isBoss: Boolean(level.isBoss), isPerfectParryKo: run.lastSetIgnition?.parryKind === 'perfect' && knockedOut,
    finalBlowDmg: run.lastSetIgnition ? Math.round(run.lastSetIgnition.turnDamage ?? run.lastSetIgnition.math.hit) : 0,
    practice, newBest,
  });

  const reduced = useReducedMotion() || skipAnim;
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);
  const starAudioSettledRef = useRef(false);
  const revealedFirst = useRef(unlocksRevealed);

  useEffect(() => {
    if (typeof band?.unmuffleMusic === 'function') band.unmuffleMusic(0.18, 0.96);
    const resumeTimer = setTimeout(() => {
      if (!band?.isPlaying && typeof band?.playScreenMusic === 'function') band.playScreenMusic('freeplay');
    }, 350);
    return () => {
      clearTimeout(resumeTimer);
      band?.cushion?.(2.2);
      band?.releaseScreenMusic?.(undefined, 350);
    };
  }, []);

  useEffect(() => {
    if (reduced) {
      if (!skipAnim && !starAudioSettledRef.current && animStars > 0) {
        starAudioSettledRef.current = true;
        band.cue('star', { amount: Math.min(3, animStars) });
        void triggerStarStampHaptic(Math.min(2, animStars - 1));
      } else {
        starAudioSettledRef.current = true;
      }
      return;
    }
    const ts: ReturnType<typeof setTimeout>[] = [];
    for (let i = 1; i <= animStars; i++) {
      ts.push(
        setTimeout(() => band.cue('starSwoosh', { amount: Math.min(3, i) }), starPopDelayMs(i - 1)),
        setTimeout(() => {
          band.cue('star', { amount: Math.min(3, i) });
          void triggerStarStampHaptic(Math.min(2, i - 1));
          if (i === animStars) starAudioSettledRef.current = true;
        }, starLandMs(i - 1)),
      );
    }
    if (rankSeal) ts.push(setTimeout(() => { band.cue('rankSeal'); void triggerRankSealHaptic(); }, sealLandMs(animStars)));
    return () => ts.forEach(clearTimeout);
  }, [animStars, reduced, skipAnim]); // eslint-disable-line react-hooks/exhaustive-deps

  const isFirstTimeNoGear = Boolean(level.rules.noGear) && (!startSave || !isLevelCleared(startSave, level.id));
  const totalCoins = result.coinsEarned ?? (
    result.starCoins + result.coinsBanked + result.bountyCoins + (result.hiddenPurseBurst ?? 0)
  );
  const isHiddenPurseDeposit = !won && !result.save.coinsUnlocked && (result.hiddenPurseDeposited ?? 0) > 0;
  const showBank = Boolean(result.save.coinsUnlocked) && totalCoins > 0 && !isFirstTimeNoGear;
  const coinBankEarned = showBank ? totalCoins : isHiddenPurseDeposit ? (result.hiddenPurseDeposited ?? 0) : 0;
  const showCoinBankAnim = !practice && !isFirstTimeNoGear && coinBankEarned > 0;
  const coinBankAfter = result.coinsAfter ?? (isHiddenPurseDeposit ? (result.save.hiddenPurse ?? coinBankEarned) : result.save.coins);
  const coinBankBefore = result.coinsBefore ?? Math.max(0, coinBankAfter - coinBankEarned);
  const [showFirstSub3RetryNudge, setShowFirstSub3RetryNudge] = useState(
    () => won && !practice && level.id !== '1-1' && stageMaxStars > 0 && !stageMastered && !isRetryNudgeSeen(),
  );
  const dismissRetryNudge = useCallback(() => {
    if (showFirstSub3RetryNudge) { markRetryNudgeSeen(); setShowFirstSub3RetryNudge(false); }
  }, [showFirstSub3RetryNudge]);
  const handleRetryPress = useCallback(() => { dismissRetryNudge(); onRetry(); }, [dismissRetryNudge, onRetry]);
  const handleNextPress = useCallback(() => { dismissRetryNudge(); onNext(); }, [dismissRetryNudge, onNext]);
  const handleMapPress = useCallback(() => { dismissRetryNudge(); onMap(); }, [dismissRetryNudge, onMap]);
  const handleCampPress = useCallback((tab?: 'fighters' | 'workshop' | 'armory' | 'bounties') => { dismissRetryNudge(); onCamp(tab); }, [dismissRetryNudge, onCamp]);

  const rollAmount = coinRollAmount(totalCoins);
  const rollTicks = coinRollTicks(rollAmount);
  const clearMs = Math.max(100, Math.round(run.elapsedMs));
  const selfTrace = useMemo(() => extractPaceTrace(run), [run]);
  const selfProfile = useSocialProfile();
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [usernameNudgeDismissed, setUsernameNudgeDismissed] = useState(false);
  const showClaimUsernamePill = !practice && Boolean(socialResult) && !selfProfile?.hasCustomName && !usernameNudgeDismissed;

  const scoreRevealDelayMs = useMemo(() => {
    if (reduced || practice) return 0;
    const base = showBank
      ? coinStartMs(animStars) + rollTicks * COIN_TICK_MS + 90
      : (animStars > 0 ? starLandMs(animStars - 1) : 0) + 180;
    return Math.min(1800, base);
  }, [reduced, practice, showBank, animStars, rollTicks]);

  const handleShareRun = useCallback(async () => {
    sfx('click');
    const submitReq = buildAdventureSubmitRequest({ level, run, save: result.save, stars });
    try {
      const out = await shareRunResult({
        displayName: selfProfile?.displayName ?? 'Player', mode: 'adventure', replayId: socialResult?.replayId ?? null,
        fallbackUrl: buildAdventureShareUrl({ levelId: level.id, seed: run.rng }), stats: submitReq.stats, build: submitReq.build, serverBaseUrl: socialServerBaseUrl,
      });
      if (mountedRef.current) setShareNote(out.message);
    } catch {
      if (mountedRef.current) setShareNote('Could not share right now.');
    }
  }, [level, run, result.save, stars, selfProfile?.displayName, socialResult?.replayId, socialServerBaseUrl]);

  const handleSaveVideo = useCallback(() => {
    sfx('click');
    const submitReq = buildAdventureSubmitRequest({ level, run, save: startSave ?? result.save, stars });
    const plan = buildHighlightReelFromFight({
      displayName: selfProfile?.displayName ?? 'Player', mode: 'adventure', level, run, startSave: startSave ?? result.save,
      recording, replayId: socialResult?.replayId ?? null, stars, won, stats: submitReq.stats, build: submitReq.build, unlockedEvolutionIds: result.save.unlockedWeaponEvolutions,
    });
    setHighlightReelAutoRecord(canCaptureVideo);
    setHighlightReelPlan(plan);
  }, [level, run, startSave, result.save, recording, stars, won, selfProfile?.displayName, socialResult?.replayId, canCaptureVideo]);

  const [cheer, setCheer] = useState(reduced || animStars === 0);
  useEffect(() => {
    if (cheer) return;
    if (reduced) { setCheer(true); return; }
    const t = setTimeout(() => {
      setCheer(true);
      if (won && typeof band?.fighterCall === 'function') band.fighterCall(run.fighter, 'cheer', { bypassCooldown: true });
    }, starLandMs(animStars - 1) + FIGHTER_CHEER_LAG_MS);
    return () => clearTimeout(t);
  }, [reduced, cheer]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!showBank || showCoinBankAnim || practice || reduced) return;
    const t = setTimeout(() => band.cue('coinRoll', { amount: rollAmount }), coinStartMs(animStars));
    return () => clearTimeout(t);
  }, [reduced, showBank, showCoinBankAnim, practice]); // eslint-disable-line react-hooks/exhaustive-deps

  const diagnostic = useMemo(() => (practice ? null : diagnoseResultTip(level, run, stars, result.save, colorblind)), [practice, level, run, stars, result.save, colorblind]);
  const companionText = [companionResultsLine(level, run, stars, result.save.coinsUnlocked, displayedStageStars), diagnostic?.text].filter(Boolean).join(' ');

  const starUnlocks = result.granted.flatMap(g =>
    describeRewardUnlocks(g.reward).map(unlock => {
      const u = unlock.kind === 'weapon' ? result.unlocks.find(x => x.kind === 'weapon' && x.star === g.star && x.level !== undefined && describeUnlock(x).name === unlock.name) : undefined;
      const levelled = u ? describeUnlock(u).revealed : null;
      return { star: g.star, unlock: levelled ? { ...unlock, revealed: levelled, secret: levelled } : unlock };
    }),
  );
  const newPaths = result.unlocks.filter(u => u.kind === 'path').map(describeUnlock);
  const mapKeyUnlocks = result.unlocks.filter(u => u.kind === 'map_key').map(describeUnlock);
  const slotUnlocks = result.unlocks.filter(u => u.kind === 'weapon_slot');
  const hasPendingRewards = Boolean(onOpenUnlocks && (pendingUnlocksCount > 0 || pendingEnding));
  const effectivePendingHasMapKey = pendingHasMapKey || mapKeyUnlocks.length > 0;
  const newlyUnlockedWeapons = useMemo(
    () => result.unlocks.filter((u): u is Extract<typeof u, { kind: 'weapon' }> => u.kind === 'weapon' && u.level === undefined).map(u => getArmoryWeapon(u.id)).filter((w): w is NonNullable<typeof w> => Boolean(w)),
    [result.unlocks],
  );
  const newlyOpenedBountyTotal = useMemo(() => newlyUnlockedWeapons.reduce((sum, w) => sum + getWeaponBounties(w.id).length, 0), [newlyUnlockedWeapons]);
  const handoffRows = unlocksRevealed && revealedFirst.current ? 0 : starUnlocks.length + newPaths.length;

  const activeBountyHooks = useMemo(() => {
    if (!result.save.bountiesUnlocked || practice) return [];
    const heldIds = new Set(run.weapons.map(w => w.id));
    return BOUNTIES
      .filter(b => isBountyUnlocked(result.save, b) && !result.save.completedBounties.includes(b.id) && (b.progress(result.save) > 0 || (b.requiresWeapon !== undefined && heldIds.has(b.requiresWeapon))))
      .sort((a, b) => {
        const heldDiff = (b.requiresWeapon !== undefined && heldIds.has(b.requiresWeapon) ? 1 : 0) - (a.requiresWeapon !== undefined && heldIds.has(a.requiresWeapon) ? 1 : 0);
        return heldDiff || b.progress(result.save) / b.target - a.progress(result.save) / a.target || a.tier - b.tier;
      })
      .slice(0, 3);
  }, [result.save, practice, run.weapons]);

  const showNumbers = shouldShowDamageNumbers(level, result.save);
  const hasAnyEvoUnlocked = (result.save.unlockedWeaponEvolutions?.length ?? 0) > 0 || run.evolutionsTriggered > 0 || run.weaponEvolutions.length > 0;
  const peakBase = Math.round(run.fightMetrics?.maxBaseDamage ?? 0);
  const damageStory = useMemo(() => buildDamageStory(run), [run]);
  const showDamageStory = (!isFirstTimeNoGear || Boolean(run.openingTutorial?.damageBarUnlocked)) && damageStory.totalDamage > 0 && (showNumbers || practice || run.weapons.length > 0 || damageStory.sources.length >= 2);
  const storyStartDelayMs = showBank && !practice ? coinStartMs(animStars) + rollTicks * COIN_TICK_MS + 260 : (animStars > 0 ? starLandMs(animStars - 1) : 0) + 380;
  const canGoOn = won && !!nextLevel && nextUnlocked;
  const nextFoe = canGoOn && nextLevel ? levelFoe(nextLevel) : null;
  const nextIsNew = !!nextLevel && !result.save.seenMechanics.includes(nextLevel.introduces);
  const resultFighterHealth = won ? (hasHearts ? Math.max(1, run.hearts!) : 3) : 0;
  const resultFighterMaxHealth = hasHearts ? run.maxHearts! : 3;

  const scoreTiles = useMemo(() => [
    ...(showBank ? [{ key: 'coins', testID: 'results-bank', label: 'COINS', craftIcon: 'coin' as const, value: formatCoins(totalCoins, { signed: true }), hot: true }] : []),
    { key: 'dpm', testID: 'results-dpm', label: 'Damage / min', value: dpm.toLocaleString('en-US'), hot: newBest, hotTag: newBest ? 'NEW BEST' : undefined, subLabel: !newBest && bestDpm !== null ? `best ${bestDpm}` : undefined },
    { key: 'time', testID: 'results-clear-time', label: 'TIME', value: formatClearTime(clearMs), subLabel: run.timeLeft !== null ? formatRemainingTimeLeft(run.timeLeft) : undefined, subTestID: 'results-time-left' },
    { key: 'bighit', testID: 'results-biggest-hit', label: 'BIG HIT', craftIcon: 'swords' as const, value: run.biggestHit.toLocaleString('en-US'), hot: run.biggestHit >= 25 },
  ], [showBank, totalCoins, dpm, newBest, bestDpm, clearMs, run.timeLeft, run.biggestHit]);

  const starBreakdownRows = useMemo(() => {
    if (practice) return [];
    let starSlotIdx = 0;
    return explainRunOutcome(level, run, result.previousCompletedChallengeIds).map((row, idx) => {
      const rowNum = idx + 1;
      if (row.kind === 'main') {
        const lands = row.earned ? (animStars > 0 ? starLandMs(0) : 160) : missesShownMs(animStars);
        return {
          key: row.key, testID: `results-star-row-${rowNum}`, completed: row.earned,
          leading: <View style={st.breakdownObjectiveBadge} accessibilityLabel="Main Objective"><CraftIcon name={row.earned ? 'check-badge' : 'target'} size={16} /><Text style={st.breakdownObjectiveTag}>GOAL</Text></View>,
          text: row.description, badgeText: row.earned ? 'CLEARED' : '', badgeAnimateAtMs: lands, checkTestID: `results-star-check-${rowNum}`, checkDelayMs: lands,
        };
      }
      const isComplete = row.earned || row.alreadyEarned;
      const landIdx = Math.min(Math.max(0, animStars - 1), starSlotIdx);
      if (row.newlyEarned || (row.earned && !row.alreadyEarned)) starSlotIdx += 1;
      const lands = row.earned && animStars > 0 ? starLandMs(landIdx) : missesShownMs(animStars);
      const missedFrac = !isComplete ? (row.reason.match(/\b(\d+\/\d+)\b/)?.[1] ?? '') : '';
      const badgeText = row.newlyEarned ? `NEW +${row.stars}★` : row.earned ? (row.alreadyEarned ? 'SAVED' : 'WON') : row.turnedOff ? 'OFF' : missedFrac;
      return {
        key: row.key, testID: `results-star-row-${rowNum}`, completed: isComplete,
        leading: (
          <View style={[st.breakdownStarPill, isComplete && st.breakdownStarPillDone]} accessibilityLabel={`${row.stars} ${row.stars === 1 ? 'star' : 'stars'}`}>
            <CraftIcon name={isComplete ? 'star' : 'star-empty'} size={13} />
            <Text style={[st.breakdownStarPillText, !isComplete && st.breakdownStarPillTextDim]}>+{row.stars}</Text>
          </View>
        ),
        text: row.title ? `${row.title} — ${row.description}` : row.description,
        subtext: row.turnedOff && !isComplete ? 'Turn ON in Briefing to earn these Stars' : undefined,
        badgeText, badgeAnimateAtMs: lands, checkTestID: `results-star-check-${rowNum}`, checkDelayMs: lands,
      };
    });
  }, [practice, level, run, result.previousCompletedChallengeIds, animStars]);

  const inCoopParty = Boolean(coopRoomCode);
  const inspectedCoopPlayer = useMemo(() => (selectedCoopPlayerId && coopComparison ? coopComparison.players.find(p => p.playerId === selectedCoopPlayerId) ?? null : null), [selectedCoopPlayerId, coopComparison]);
  const inspectedCoopStory = useMemo(() => {
    if (!inspectedCoopPlayer || inspectedCoopPlayer.isLocal) return null;
    const bd = coopBreakdowns?.[inspectedCoopPlayer.playerId];
    return bd ? coopBreakdownToDamageStory(bd) : null;
  }, [inspectedCoopPlayer, coopBreakdowns]);

  const rewardsCtaTitle = pendingUnlocksCount === 0 && pendingEnding
    ? 'WATCH ENDING'
    : pendingUnlocksCount === 1
      ? (effectivePendingHasMapKey ? 'OPEN GOLDEN KEY!' : 'TAP TO OPEN REWARD')
      : `TAP TO OPEN REWARDS (${pendingUnlocksCount})`;
  const rewardsCtaSub = pendingUnlocksCount === 0 && pendingEnding ? 'Celebrate the end of the campaign!' : effectivePendingHasMapKey ? (pendingUnlocksCount === 1 ? 'Free a caged friend right now!' : 'Includes a Golden Rescue Key!') : pendingUnlocksCount === 1 ? '1 new reward waiting' : `${pendingUnlocksCount} new rewards waiting`;

  const coopSyncNode = inCoopParty ? (
    <View style={st.coopSyncBar} testID="results-coop-sync-bar">
      {coopIsHost ? <Icon name="lorc/crown" size={12} color="#6D460A" noShadow /> : <CraftIcon name="people" size={12} />}
      <Text style={st.coopSyncText} numberOfLines={2}>
        {hasPendingRewards
          ? `Party ${coopRoomCode} (${Math.max(1, coopPartySize)}P) · Open your rewards first, then head to the map!`
          : coopIsHost
            ? `Party ${coopRoomCode} (${Math.max(1, coopPartySize)}P) · Next, Retry, or Map moves the whole party!`
            : `Party ${coopRoomCode} · Host picks Next/Retry — or visit Map & Camp while you stay connected!`}
      </Text>
    </View>
  ) : null;

  const pastLevel14 = practice || mainIndexOf(level) >= mainIndexOf(getLevel('1-4'));
  const canOpenReplay = run.log.length > 1 && pastLevel14;
  const canQuickShare = !practice && !isFirstTimeNoGear;
  const showPendingReviewBar = hasPendingRewards && (showDamageStory || canOpenReplay || canQuickShare);
  const handleJumpToDamageStory = useCallback(() => {
    sfx('click');
    onUserInspecting?.();
    resultsScrollRef.current?.scrollTo({ y: Math.max(0, damageStoryYRef.current - 12), animated: !reduced });
  }, [onUserInspecting, reduced]);
  const handleOpenReplay = useCallback(() => {
    sfx('click');
    onUserInspecting?.();
    onReplayOpened?.();
    setReplayOpen(true);
  }, [onUserInspecting, onReplayOpened]);

  const footerNode = hasPendingRewards ? (
    <>
      {coopSyncNode}
      {showPendingReviewBar && (
        <View style={st.pendingReviewRow} testID="results-pending-review-bar">
          {showDamageStory && (
            <TactilePressable testID="results-pending-damage" onPress={handleJumpToDamageStory} translateY={BTN_PRESS.smallTranslateY} style={st.pendingReviewBtn} accessibilityRole="button" accessibilityLabel="Inspect Damage Story">
              <CraftIcon name="swords" size={14} />
              <Text style={[st.pendingReviewText, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>Damage</Text>
            </TactilePressable>
          )}
          {canOpenReplay && (
            <TactilePressable testID="results-pending-replay" onPress={handleOpenReplay} translateY={BTN_PRESS.smallTranslateY} style={st.pendingReviewBtn} accessibilityRole="button" accessibilityLabel="Inspect Detailed Game Replay">
              <Icon name="lorc/magnifying-glass" size={13} color={INK} noShadow />
              <Text style={[st.pendingReviewText, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>Replay</Text>
            </TactilePressable>
          )}
          {canQuickShare && (
            <TactilePressable testID="results-pending-share" onPress={() => { onUserInspecting?.(); void handleShareRun(); }} translateY={BTN_PRESS.smallTranslateY} style={st.pendingReviewBtn} accessibilityRole="button" accessibilityLabel="Share fight results">
              <Icon name="lorc/trophy" size={13} color={INK} noShadow />
              <Text style={[st.pendingReviewText, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>Share</Text>
            </TactilePressable>
          )}
        </View>
      )}
      <RewardsClaimCta
        title={rewardsCtaTitle}
        subtitle={rewardsCtaSub}
        hasMapKey={effectivePendingHasMapKey}
        reduced={reduced || Boolean(highlightReelPlan || replayOpen)}
        onPress={() => { sfx('confirm'); onOpenUnlocks?.(); }}
      />
    </>
  ) : (
    <>
      {coopSyncNode}
      {(!inCoopParty || coopIsHost) && canGoOn && nextLevel && nextFoe ? (
        <StapledFooterCta
          testID="results-next"
          onPress={handleNextPress}
          a11y={
            forceCampOnMap
              ? forceCampTourReason === 'reforce'
                ? 'Go to Map to spend coins at Camp'
                : 'Go to Map to visit Camp'
              : `Next: ${formatBattleShort(nextLevel.id)}, ${formatVsFoe(nextFoe.name)}`
          }
          leading={
            forceCampOnMap ? (
              <View style={[st.ctaBadge, st.rewardsIconBadge]}><CraftIcon name="campfire" size={24} sticker /></View>
            ) : (
              <View style={[st.ctaBadge, st.nextFoe]}><PaperSticker borderPx={1.5} showShadow={false}><EnemyAvatar enemy={nextFoe} size={32} mood="menacing" variant="closeup" animate={false} lightweight /></PaperSticker></View>
            )
          }
          body={
            forceCampOnMap ? (
              <>
                <Text style={[st.nextLabel, { fontSize: scaleText(14, textScale) }]} numberOfLines={2}>
                  {forceCampTourReason === 'reforce' ? 'MAP → SPEND COINS AT CAMP!' : 'GO TO MAP → VISIT CAMP!'}
                </Text>
                <Text style={[st.nextSub, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>
                  {forceCampTourReason === 'reforce'
                    ? `${formatCoins(result.save.coins)} coins waiting at Camp Workshop!`
                    : 'Find Camp on the Map to power up!'}
                </Text>
              </>
            ) : (
              <>
                <Text style={[st.nextLabel, { fontSize: scaleText(14, textScale) }]} numberOfLines={2}>NEXT: {formatBattleShort(nextLevel.id)} · {formatVsFoe(nextFoe.name)}</Text>
                {level.id === '1-1' && nextLevel.id === '1-2' ? (
                  <Text style={[st.nextSub, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>Bring Blast Powder &amp; Snowball!</Text>
                ) : nextIsNew ? (
                  <Text style={[st.nextSub, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>New: {getMechanic(nextLevel.introduces).title}</Text>
                ) : null}
              </>
            )
          }
          trailing={<CraftIcon name={forceCampOnMap ? 'sparkles' : 'swords'} size={22} sticker />}
        />
      ) : !inCoopParty || coopIsHost ? (
        <StitchedButton testID="results-retry" variant="gold" size="md" fullWidth label={practice ? 'Practice again' : won ? 'Play again' : 'Try again'} textStyle={{ fontSize: scaleText(15, textScale) }} onPress={handleRetryPress} />
      ) : null}
      <View style={st.footerRow}>
        {(!inCoopParty || coopIsHost) && canGoOn && level.id !== '1-1' && (
          <StitchedButton testID="results-retry" variant="cream" size="sm" fullWidth label={stageMastered ? 'Replay' : 'Try Again'} icon="lorc/cycle" textStyle={{ fontSize: scaleText(12.5, textScale) }} onPress={handleRetryPress} style={{ flex: 1 }} />
        )}
        {mapUnlocked && <StitchedButton testID="results-map" variant="cream" size="sm" fullWidth label="Map" icon="lorc/field" textStyle={{ fontSize: scaleText(12.5, textScale) }} onPress={handleMapPress} style={{ flex: 1 }} />}
        {campUnlocked && !forceCampOnMap && (
          <StitchedButton testID="results-camp" variant="cream" size="sm" fullWidth accessibilityLabel="Camp" onPress={() => handleCampPress()} style={{ flex: 1 }}>
            <CraftIcon name="campfire" size={15} />
            <Text numberOfLines={1} style={[st.footerCampText, { fontSize: scaleText(12.5, textScale) }]}>Camp</Text>
          </StitchedButton>
        )}
      </View>
    </>
  );

  const modalOverlayOpen = Boolean(highlightReelPlan || replayOpen);

  return (
    <BattleResultsShell
      backgroundColor={biome.colors.sky}
      cardMaxWidth={440}
      reduced={reduced || modalOverlayOpen}
      stampStars={won && !practice ? animStars : 0}
      scrollRef={resultsScrollRef}
      onScrollBeginDrag={onUserInspecting}
      footer={footerNode}
      footerTestID="results-actions"
      afterCard={
        <>
          <FightReplay run={run} fightId={fightId} replayId={socialResult?.replayId ?? null} recording={recording ?? undefined} save={startSave ?? result.save} visible={replayOpen} onClose={() => setReplayOpen(false)} />
          {effectiveHighlightPlan && (
            <HighlightReelModal
              visible={Boolean(highlightReelPlan)}
              plan={effectiveHighlightPlan}
              autoRecord={highlightReelAutoRecord}
              onVideoExported={res => setShareNote(res.message)}
              onClose={() => setHighlightReelPlan(null)}
            />
          )}
          <UsernameModal visible={usernameModalOpen} fighter={run.fighter} title="Claim Your Username" serverBaseUrl={socialServerBaseUrl} onClose={() => setUsernameModalOpen(false)} testID="results-username-modal" />
        </>
      }
    >
      <BattleResultsHeroBand
        won={won}
        sunburstStars={won && !practice ? Math.max(1, displayedStageStars) : 0}
        reduced={reduced || modalOverlayOpen}
        bannerText={practice ? 'PRACTICE RESULTS' : `${formatBattleShort(level.id).toUpperCase()} RESULTS · ${formatVsFoe(run.foeName).toUpperCase()}`}
        bannerTestID="results-header-banner"
        matchup={{
          fighter: run.fighter, health: resultFighterHealth, maxHealth: resultFighterMaxHealth, won, cheer: won && cheer,
          stars: Math.max(won ? 1 : 0, displayedStageStars), loadoutOverride: heroLoadoutOverride,
          foe: { name: run.foeName, icon: run.foeIcon, tier: run.foe.tier }, foeHp: run.foeHp, foeMaxHp: run.foeMaxHp,
          foeKnockedOut: knockedOut && !practice, foeMood: practice ? 'idle' : won && knockedOut ? 'cornered' : won ? 'idle' : 'victory',
          seal: rankSeal ? { label: rankSeal.label, accent: rankSeal.accent, at: sealLandMs(animStars) } : null, introSettled: cheer || reduced,
        }}
        title={title}
        titleTestID="results-title"
        titleCompact={practice || title.length > 13}
        onPress={() => { if (!skipAnim) setSkipAnim(true); }}
      >
        {!practice && <ResultStars stars={displayedStageStars} savedStars={savedStageStars} max={Math.max(1, stageMaxStars)} won={won} size={48} reduced={reduced} darkSocket />}
        {!practice && won && stageMaxStars > 0 && (
          <FadeAt at={missesShownMs(animStars)} reduced={reduced}>
            <Text style={[st.shards, { fontSize: scaleText(12, textScale) }]} testID="results-shards">
              {stageMastered
                ? savedStageStars > 0 && newStarsEarned > 0 ? `+${newStarsEarned} new ★ banked · All ${stageMaxStars} ★ mastered!` : `All ${stageMaxStars} ★ mastered!`
                : newStarsEarned > 0 ? `+${newStarsEarned} new ★ banked · Stage ${stageEarnedStars}/${stageMaxStars} ★` : `Stage Stars: ${stageEarnedStars}/${stageMaxStars} ★`}
            </Text>
          </FadeAt>
        )}
        {!isFirstTimeNoGear && (
          <View style={st.heroScoreBlock} testID="results-hero-score">
            <BattleResultsScoreStrip tiles={scoreTiles} delayStartMs={scoreRevealDelayMs} reduced={reduced} />
            {!practice && (
              <BattleResultsSocialBar
                onShare={handleShareRun}
                onSaveVideo={handleSaveVideo}
                videoLabel={canCaptureVideo ? 'Save Clip' : 'Highlight Reel'}
                onOpenLeaderboard={onOpenLeaderboard}
                leaderboardLabel={socialResult?.ranks.friends.dpm ? `Friends #${socialResult.ranks.friends.dpm}` : 'Leaderboard'}
                shareNote={shareNote}
                testIDs={{ share: 'results-share-btn', video: 'results-save-video-btn', leaderboard: 'results-leaderboard-btn', shareNote: 'results-share-note' }}
              />
            )}
          </View>
        )}
      </BattleResultsHeroBand>

      <View style={BATTLE_RESULTS_BODY_STYLE}>
        {showCoinBankAnim && (
          <CoinBankAnimation
            testID="results-coin-bank"
            coinsEarned={coinBankEarned}
            coinsBefore={coinBankBefore}
            coinsAfter={coinBankAfter}
            purseLabel={isHiddenPurseDeposit ? 'LOOT PURSE' : 'YOUR PURSE'}
            startDelayMs={coinStartMs(animStars)}
            reduced={reduced || modalOverlayOpen}
            tone="paper"
          />
        )}

        {growingStrongerBadge && (
          <View testID="results-growing-stronger-badge" style={st.strongerBadgeCard}>
            <View style={st.strongerBadgeIcon}>
              <Icon name={growingStrongerBadge.icon} size={18} color="#065F46" noShadow />
            </View>
            <View style={bs.flex1}>
              <Text style={[st.strongerBadgeLabel, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{growingStrongerBadge.label}</Text>
              <Text style={[st.strongerBadgeDetail, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{growingStrongerBadge.detail}</Text>
            </View>
            <CraftIcon name="sparkles" size={16} />
          </View>
        )}

        {showClaimUsernamePill && (
          <View style={st.claimUsernameWrap} testID="results-claim-username-pill">
            <WashiTape variant="gold" angle={-3} width={38} height={11} style={st.claimTape} />
            <PaperSurface tone="cream" stitched stitchInset={3} radius={RADIUS.module} borderColor={PAPER.goldDark} elevation="sm" contentStyle={st.claimUsernameCard}>
              <Icon name="delapouite/scroll-quill" size={16} color="#92400E" noShadow />
              <View style={bs.flex1}>
                <Text style={[st.claimUsernameTitle, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={2}>Put your name on the leaderboard</Text>
                <Text style={[st.claimUsernameSub, { fontSize: scaleText(11, textScale) }]} numberOfLines={2}>Currently posted as {selfProfile?.displayName ?? 'Trail Critter'}</Text>
              </View>
              <TactilePressable testID="results-set-username-btn" onPress={() => { sfx('click'); setUsernameModalOpen(true); }} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }} translateY={BTN_PRESS.smallTranslateY} style={st.claimUsernameBtn} accessibilityRole="button" accessibilityLabel="Set your leaderboard username">
                <Text style={[st.claimUsernameBtnText, { fontSize: scaleText(11.5, textScale) }]}>Set Name</Text>
              </TactilePressable>
              <TactilePressable testID="results-dismiss-username-btn" onPress={() => { sfx('click'); setUsernameNudgeDismissed(true); }} hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }} translateY={BTN_PRESS.smallTranslateY} style={st.claimUsernameDismiss} accessibilityRole="button" accessibilityLabel="Dismiss username suggestion">
                <Icon name="lorc/cross-mark" size={13} color={PAPER.inkMuted} noShadow />
              </TactilePressable>
            </PaperSurface>
          </View>
        )}

        {socialResult?.rival && !practice && (
          <RivalComparisonCard
            selfName={selfProfile?.displayName ?? 'You'}
            selfFighter={run.fighter}
            selfStats={{ dpm, clearMs, biggestHit: Math.round(run.biggestHit), totalDamage: Math.round(run.totalDamage), matches: run.matches, mistakes: run.mistakes, stars, victory: won }}
            selfTrace={selfTrace}
            rival={socialResult.rival}
            onWatchRival={onWatchRival}
            onCopyRivalBuild={onCopyRivalBuild}
            onRematchRival={onRematchRival}
          />
        )}

        <CompanionBubble testID="results-companion-bubble" character={run.fighter} mood={won ? 'victory' : 'anticipation'} tone={stageMastered || stars >= 3 ? 'cheer' : !won ? 'warn' : 'warm'} avatarSize={34} text={companionText} style={st.stretch} />

        {diagnostic?.quickAction && !hasPendingRewards && (
          <StitchedButton
            testID="results-quick-action"
            size="sm"
            variant="gold"
            fullWidth
            icon={diagnostic.quickAction.kind === 'open_armory' ? 'lorc/crystal-shine' : 'lorc/gear-hammer'}
            label={diagnostic.quickAction.label}
            onPress={() => {
              const qa = diagnostic.quickAction!;
              if (qa.kind === 'open_armory') onCamp('armory');
              else if (qa.kind === 'open_workshop') onCamp('workshop');
            }}
          />
        )}

        {!practice && <BattleOutcomeChecklist rows={starBreakdownRows} reduced={reduced} testID="results-star-breakdown" />}

        {showFirstSub3RetryNudge && !hasPendingRewards && (
          <PaperSurface tone="creamDeep" stitched stitchInset={3} radius={RADIUS.module} borderColor={PAPER.goldDark} elevation="sm" style={st.stretch} contentStyle={st.retryNudgeCard} testID="results-retry-nudge">
            <View style={st.retryNudgeTop}>
              <CraftIcon name="star" size={22} sticker />
              <View style={bs.flex1}>
                <Text style={[st.retryNudgeTitle, { fontSize: scaleText(12.5, textScale) }]}>Want more Stars? You can retry anytime!</Text>
                <Text style={[st.retryNudgeBody, { fontSize: scaleText(11.5, textScale), lineHeight: Math.round(scaleText(11.5, textScale) * 1.4) }]}>Retries are free and every Challenge Star you earn is kept forever!</Text>
              </View>
            </View>
            <StitchedButton testID="results-retry-nudge-btn" variant="cream" size="sm" fullWidth icon="lorc/cycle" label="Try Again for Extra ★" accessibilityLabel="Try again for extra stars" onPress={() => { sfx('confirm'); handleRetryPress(); }} />
          </PaperSurface>
        )}

        {!practice && coopComparison && coopComparison.players.length >= 2 && (
          <View style={st.stretch}>
            <CoopDamageComparisonCard
              comparison={coopComparison}
              title="PARTY DAMAGE OUTPUT"
              selectedPlayerId={selectedCoopPlayerId}
              onSelectPlayer={pid => { onUserInspecting?.(); setSelectedCoopPlayerId(cur => (cur === pid ? null : pid)); }}
              testID="adv-coop-results-damage-card"
            />
          </View>
        )}

        {showDamageStory && (
          <View
            style={st.stretch}
            onLayout={e => { damageStoryYRef.current = e.nativeEvent.layout.y; }}
          >
            <BattleDamageStory
              story={inspectedCoopStory ?? damageStory}
              weaponBuilds={inspectedCoopStory ? undefined : run.weaponBuilds}
              equippedEvolutions={inspectedCoopStory ? undefined : run.equippedEvolutions}
              unlockedEvolutionIds={inspectedCoopStory ? undefined : result.save.unlockedWeaponEvolutions}
              defaultExpanded
              startDelayMs={storyStartDelayMs}
              active={!modalOverlayOpen}
              reduced={reduced}
              onInteract={onUserInspecting}
            />
          </View>
        )}

        {canOpenReplay && (
          <StitchedButton testID="results-replay" label="Detailed Game View" variant="cream" icon="lorc/magnifying-glass" size="sm" fullWidth textStyle={{ fontSize: scaleText(12.5, textScale) }} onPress={handleOpenReplay} />
        )}

        {onRateFun && pastLevel14 && <RoundFunPrompt rating={funRating} tags={funTags} onChange={onRateFun} testIDPrefix="results-fun" />}

        {unlocksRevealed && slotUnlocks.map(su => (
          <View key={su.slotNumber} style={[st.bannerCard, st.goldCard, { gap: 8 }]} testID={`results-slot-unlock-${su.slotNumber}`}>
            <View pointerEvents="none" style={st.ctaTopRim} />
            <View pointerEvents="none" style={st.ctaStitchGold} />
            <Icon name="lorc/belt-buckles" size={20} color={INK} />
            <View style={bs.flex1}>
              <Text style={[st.slotBannerTitle, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{su.slotNumber === 4 ? '4TH' : '5TH'} WEAPON SLOT UNLOCKED!</Text>
              <Text style={[st.slotBannerSub, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={2}>Carry {su.slotNumber} weapons into every fight for deeper Synergies.</Text>
            </View>
            <TactilePressable onPress={() => { sfx('click'); onCamp('armory'); }} translateY={BTN_PRESS.smallTranslateY} style={st.slotBannerBtn} accessibilityRole="button">
              <Text style={st.slotBannerBtnText}>Armory</Text>
            </TactilePressable>
          </View>
        ))}

        {(starUnlocks.length > 0 || mapKeyUnlocks.length > 0) && (
          <View style={{ gap: 6, alignSelf: 'stretch' }}>
            <PaperRibbon label="UNLOCKED" tone="gold" size="xs" notches="right" stitched />
            {starUnlocks.map(({ star, unlock }, k) => (
              <TurnOver
                key={k}
                shown={unlocksRevealed}
                delay={rowTurnMs(k, handoffRows)}
                reduced={reduced}
                style={[st.bannerCard, st.walnutCard]}
                testID={`results-unlocked-${k}`}
                face={shown => (
                  <>
                    <View pointerEvents="none" style={st.darkCardStitch} />
                    <View style={st.unlockSourceTag} accessibilityLabel={star <= 1 ? 'Clear reward' : 'Challenge bonus'}>
                      <CraftIcon name={star <= 1 ? 'check-badge' : 'star'} size={13} />
                      <Text style={st.unlockSourceTagText}>{star <= 1 ? 'CLEAR' : 'BONUS'}</Text>
                    </View>
                    {shown ? <UnlockableAvatar display={unlock} size={24} fighterMood="victory" iconSize={22} iconColor={PAPER.goldLight} interactive /> : <Silhouette icon={unlock.icon} size={16} />}
                    <Text style={st.rewardText} numberOfLines={1}>{shown ? unlock.revealed : unlock.secret}</Text>
                  </>
                )}
              />
            ))}
            {mapKeyUnlocks.map((keyDisplay, k) => (
              <View key={`key-${k}`} style={[st.bannerCard, st.walnutCard]} testID={`results-unlocked-key-${k}`}>
                <View pointerEvents="none" style={st.darkCardStitch} />
                <CraftIcon name="key" size={22} />
                <Text style={st.rewardText} numberOfLines={1}>{keyDisplay.secret} · Free a friend!</Text>
              </View>
            ))}
          </View>
        )}

        {newPaths.map((path, k) => (
          <TurnOver
            key={k}
            shown={unlocksRevealed}
            delay={rowTurnMs(starUnlocks.length + k, handoffRows)}
            reduced={reduced}
            style={[st.bannerCard, st.navyCard]}
            testID="results-secret-path"
            face={shown => (
              <>
                <View pointerEvents="none" style={st.darkCardStitch} />
                <Icon name="lorc/treasure-map" size={20} color={PAPER.goldLight} />
                <View style={{ flex: 1 }}>
                  <Text style={st.pathFoundTitle}>SECRET PATH FOUND</Text>
                  <Text style={st.pathFoundText}>{shown ? `${path.revealed}. It is on the map now.` : 'Something new is on the map…'}</Text>
                </View>
              </>
            )}
          />
        ))}

        {(showNumbers || practice || (hasAnyEvoUnlocked && run.evolutionsTriggered > 0)) && (
          <BattleStatsRow>
            {showNumbers && <BattleStatTile testID="results-total-damage" icon="lorc/crossed-swords" craftIcon="swords" label="Total damage" value={`${run.totalDamage}`} />}
            {(showNumbers || practice) && <BattleStatTile testID="results-sets" icon="lorc/checked-shield" craftIcon="shield" label="Matches" value={`${run.matches}`} />}
            {(showNumbers || practice) && <BattleStatTile testID="results-mistakes" icon="lorc/cross-mark" label="Mistakes" value={`${run.mistakes}`} />}
            {peakBase > 0 && (showNumbers || practice) && <BattleStatTile testID="results-peak-base" icon="lorc/fist" label="Top Match" value={`${peakBase}`} hot={peakBase >= 20} />}
            {practice && run.matches > 0 && <BattleStatTile testID="results-per-set" icon="lorc/target-dummy" craftIcon="target" label="Per Match" value={`${Math.round(run.totalDamage / run.matches)}`} />}
            {hasAnyEvoUnlocked && (run.evolutionsTriggered > 0 || run.weaponEvolutions.length > 0) && <BattleStatTile testID="results-evolutions" icon="lorc/crystal-shine" label="Evolutions" value={`${run.evolutionsTriggered}`} hot={run.evolutionsTriggered >= 2} />}
          </BattleStatsRow>
        )}

        {result.completedBounties.length > 0 && (
          <View style={st.bountyDoneBox} testID="results-bounties-completed">
            <PaperRibbon label="BOUNTIES COMPLETED" tone="terracotta" size="xs" notches="right" stitched />
            {result.completedBounties.map(b => {
              const reqW = b.requiresWeapon ? getArmoryWeapon(b.requiresWeapon) : undefined;
              const rewardW = b.rewardWeaponId ? getArmoryWeapon(b.rewardWeaponId) : undefined;
              const rewardEvo = b.rewardEvolutionId ? getWeaponEvolution(b.rewardEvolutionId) : undefined;
              const evoParentW = rewardEvo ? getArmoryWeapon(rewardEvo.weaponId) : undefined;
              return (
                <View key={b.id} style={st.bountyDoneCard}>
                  <View pointerEvents="none" style={st.darkCardStitch} />
                  <View style={st.bountyDoneRow}>
                    {reqW ? <WeaponArtIcon weaponId={reqW.id} fallbackIcon={reqW.icon} size={22} /> : <Icon name={b.icon} size={18} color={PAPER.goldLight} />}
                    <Text style={st.rewardText} numberOfLines={1}>{b.name}</Text>
                    <View style={st.bountyCoinRow}>
                      <CraftIcon name="coin" size={14} />
                      <Text style={st.bountyCoinTag}>{formatCoins(b.reward.coins, { signed: true })}</Text>
                    </View>
                  </View>
                  {(rewardW || rewardEvo) && (
                    <View style={st.bountyRewardPills}>
                      {rewardW && (
                        <View style={st.bountyWeaponPill}>
                          <Icon name="lorc/gems" size={11} color={INK} />
                          <Text style={st.bountyWeaponPillText} numberOfLines={1}>NEW WEAPON: {rewardW.name}</Text>
                        </View>
                      )}
                      {rewardEvo && (
                        <View style={st.bountyEvoPill}>
                          <Icon name="lorc/crystal-shine" size={11} color="#F3E8FF" />
                          <Text style={st.bountyEvoPillText} numberOfLines={1}>NEW EVOLUTION: {rewardEvo.name}{evoParentW ? ` (${evoParentW.name})` : ''}</Text>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {unlocksRevealed && result.save.bountiesUnlocked && newlyOpenedBountyTotal > 0 && !practice && (
          <TactilePressable testID="results-new-bounties-banner" onPress={() => { sfx('click'); onCamp('bounties'); }} translateY={BTN_PRESS.smallTranslateY} style={[st.bannerCard, st.newBountiesBanner]} accessibilityRole="button">
            <View pointerEvents="none" style={st.darkCardStitch} />
            <CraftIcon name="trophy" size={22} sticker />
            <View style={bs.flex1}>
              <Text style={st.newBountiesTitle} numberOfLines={1}>+{newlyOpenedBountyTotal} new Bounties opened for {newlyUnlockedWeapons.map(w => w.name).join(', ')}!</Text>
              <Text style={st.newBountiesSub} numberOfLines={1}>Tap to view in Camp Bounties</Text>
            </View>
          </TactilePressable>
        )}

        {activeBountyHooks.length > 0 && (
          <PaperSurface tone="creamDeep" stitched stitchInset={3} radius={RADIUS.module} elevation="sm" style={st.stretch} contentStyle={st.bountyHookBox} testID="results-bounty-progress">
            <PaperRibbon label="CROSS-RUN BOUNTY PROGRESS" tone="cream" size="xs" notches="right" stitched textStyle={st.bountyHookHeader} />
            {activeBountyHooks.map((b, idx) => {
              const cur = Math.min(b.target, b.progress(result.save));
              const reqW = b.requiresWeapon ? getArmoryWeapon(b.requiresWeapon) : undefined;
              return (
                <View key={b.id} style={[st.bountyHookRow, idx > 0 && st.bountyHookRowDivider]}>
                  {reqW ? <WeaponArtIcon weaponId={reqW.id} fallbackIcon={reqW.icon} size={18} /> : <Icon name={b.icon} size={14} color={INK} />}
                  <Text style={st.bountyHookName} numberOfLines={1}>{b.name}</Text>
                  <Text style={st.bountyHookFrac}>{cur}/{b.target}</Text>
                </View>
              );
            })}
          </PaperSurface>
        )}

        {won && level.isBoss && !practice && (
          <View testID="results-boss-clear" style={[st.bannerCard, st.goldCard, st.bossClear]}>
            <View pointerEvents="none" style={st.ctaTopRim} />
            <View pointerEvents="none" style={st.ctaStitchGold} />
            <CraftIcon name="trophy" size={24} sticker />
            <View style={[bs.flex1, { gap: 3 }]}>
              <Text style={[st.bossClearTitle, { fontSize: scaleText(13, textScale) }]}>{biome.name.toUpperCase()} BOSS DEFEATED!</Text>
              <Text style={[st.bossClearSub, { fontSize: scaleText(12, textScale) }]}>
                {STORY_BOSS_CALLBACKS[level.id] ?? (nextLevel && nextUnlocked ? `The road to ${getBiome(nextLevel.biome).name} is open!` : 'Region complete!')}
              </Text>
              {isFinaleLevel(level) && onWatchEnding && !hasPendingRewards && (
                <TactilePressable testID="results-watch-ending" onPress={() => { sfx('confirm'); onWatchEnding(); }} translateY={BTN_PRESS.smallTranslateY} style={st.endingBtn} accessibilityRole="button">
                  <Text style={st.endingBtnText}>Watch Ending Ceremony</Text>
                </TactilePressable>
              )}
            </View>
          </View>
        )}

        {newlyReachableBiome && (
          <View style={[st.bannerCard, st.navyCard, { gap: 8 }]}>
            <View pointerEvents="none" style={st.darkCardStitch} />
            <Icon name="lorc/padlock" size={18} color={PAPER.goldLight} />
            <Text style={[st.biomeOpenText, { fontSize: scaleText(13, textScale) }]}>New region unlocked: {getBiome(newlyReachableBiome as LevelDef['biome']).name}!</Text>
          </View>
        )}
      </View>
    </BattleResultsShell>
  );
};

const st = StyleSheet.create({
  stretch: { alignSelf: 'stretch' },
  breakdownObjectiveBadge: { minWidth: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: '#E8F3EE', borderRadius: 7, borderWidth: 1, borderColor: '#8FBFAF', paddingHorizontal: 6, paddingVertical: 3, flexShrink: 0 },
  breakdownObjectiveTag: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.tealDark, letterSpacing: 0.3 },
  breakdownStarPill: { minWidth: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2.5, backgroundColor: '#EFE6D5', borderRadius: 7, borderWidth: 1, borderColor: '#CBB89A', paddingHorizontal: 6, paddingVertical: 3, flexShrink: 0 },
  breakdownStarPillDone: { backgroundColor: '#FCE8A6', borderColor: PAPER.goldEdge },
  breakdownStarPillText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  breakdownStarPillTextDim: { color: PAPER.inkMuted },
  unlockSourceTag: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(255, 240, 178, 0.16)', borderRadius: 6, borderWidth: 1, borderColor: 'rgba(255, 224, 102, 0.4)', paddingHorizontal: 6, paddingVertical: 2, flexShrink: 0 },
  unlockSourceTagText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.4, color: PAPER.goldLight },
  bountyCoinRow: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 },
  footerCampText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', letterSpacing: 0.7, color: PAPER.ink },
  ctaTopRim: { position: 'absolute', top: 0, left: 0, right: 0, height: 1.5, backgroundColor: PAPER_RIM.light },
  ctaStitchGold: { position: 'absolute', top: 3, right: 3, bottom: 3, left: 3, borderRadius: 7, borderWidth: 1.2, borderStyle: 'dashed', borderColor: 'rgba(116, 79, 14, 0.45)' },
  darkCardStitch: { position: 'absolute', top: 3, right: 3, bottom: 3, left: 3, borderRadius: 7, borderWidth: 1.1, borderStyle: 'dashed', borderColor: PAPER.stitchLight },
  retryNudgeCard: { paddingHorizontal: 11, paddingVertical: 9, gap: 7 },
  retryNudgeTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  retryNudgeTitle: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: INK },
  retryNudgeBody: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.inkMuted, lineHeight: 16, marginTop: 1 },
  bannerCard: { position: 'relative', alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, padding: 10, overflow: 'hidden', ...PAPER_SHADOW.sm },
  goldCard: { backgroundColor: PAPER.gold, borderRadius: 11, borderBottomWidth: 3.5, borderColor: PAPER.goldEdge, borderBottomColor: '#9B7012', paddingHorizontal: 11, paddingVertical: 9 },
  walnutCard: { backgroundColor: PAPER.walnut, borderColor: PAPER.kraftRim, borderBottomColor: PAPER.ink, padding: 9 },
  navyCard: { backgroundColor: PAPER.navy, borderColor: PAPER.navyBorder },
  slotBannerTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 12.5, letterSpacing: 0.7, color: INK, flexShrink: 1 },
  slotBannerSub: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: INK, opacity: 0.85, flexShrink: 1 },
  slotBannerBtn: { backgroundColor: PAPER.walnut, borderRadius: 7, borderWidth: 1, borderColor: PAPER.ink, paddingHorizontal: 10, paddingVertical: 6, flexShrink: 0 },
  slotBannerBtnText: { fontFamily: DISPLAY_FONT, color: PAPER.goldLight, fontWeight: '900', fontSize: 11, letterSpacing: 0.5 },
  rewardText: { flex: 1, flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.goldLight, fontSize: 14 },
  bountyDoneBox: { alignSelf: 'stretch', gap: 6 },
  bountyDoneCard: { position: 'relative', backgroundColor: PAPER.walnut, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim, borderBottomColor: PAPER.ink, padding: 9, gap: 6, overflow: 'hidden', ...PAPER_SHADOW.sm },
  bountyDoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  bountyCoinTag: { fontFamily: MONO_FONT, fontWeight: '900', color: PAPER.goldLight, fontSize: 12, flexShrink: 0, fontVariant: ['tabular-nums'] },
  bountyRewardPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  bountyWeaponPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.gold, borderWidth: 1, borderColor: PAPER.goldEdge, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, maxWidth: '100%' },
  bountyWeaponPillText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: INK },
  bountyEvoPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#6D28D9', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, maxWidth: '100%' },
  bountyEvoPillText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#F3E8FF' },
  newBountiesBanner: { gap: 8, backgroundColor: PAPER.teal, borderBottomWidth: 3.5, borderColor: PAPER.tealDark, borderBottomColor: '#113A34', paddingHorizontal: 11, paddingVertical: 9 },
  newBountiesTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: COLORS.canvasWhite },
  newBountiesSub: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: '#DDF2EE' },
  bountyHookBox: { paddingHorizontal: 10, paddingVertical: 9, gap: 6 },
  bountyHookHeader: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: INK },
  bountyHookRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0, paddingTop: 2 },
  bountyHookRowDivider: { borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A6', paddingTop: 6 },
  bountyHookName: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: INK },
  bountyHookFrac: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: TONE.upside, fontVariant: ['tabular-nums'], flexShrink: 0 },
  biomeOpenText: { flex: 1, flexShrink: 1, fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '800' },
  bossClear: { borderBottomWidth: 4, padding: 11 },
  bossClearTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 13, letterSpacing: 0.9, color: INK, flexShrink: 1 },
  bossClearSub: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: INK, flexShrink: 1 },
  endingBtn: { alignSelf: 'flex-start', marginTop: 4, backgroundColor: PAPER.walnut, borderRadius: 7, borderWidth: 1, borderColor: PAPER.ink, paddingHorizontal: 10, paddingVertical: 5 },
  endingBtnText: { fontFamily: DISPLAY_FONT, color: PAPER.goldLight, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  pathFoundTitle: { fontFamily: DISPLAY_FONT, color: PAPER.goldLight, fontWeight: '900', letterSpacing: 1.6, fontSize: 11 },
  pathFoundText: { fontFamily: BODY_FONT, color: PAPER.cream, fontWeight: '700', fontSize: 13 },
  shards: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.goldLight, opacity: 0.94, marginTop: -2, fontVariant: ['tabular-nums'] },
  heroScoreBlock: { alignSelf: 'stretch', gap: 5, marginTop: 3 },
  claimUsernameWrap: { position: 'relative', alignSelf: 'stretch', marginTop: 4 },
  claimTape: { position: 'absolute', top: -6, alignSelf: 'center', zIndex: 8 },
  claimUsernameCard: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 9 },
  claimUsernameTitle: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: INK },
  claimUsernameSub: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  claimUsernameBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.goldEdge, borderBottomColor: '#9B7012', backgroundColor: PAPER.gold },
  claimUsernameBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  claimUsernameDismiss: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  footerRow: { flexDirection: 'row', gap: 7, alignSelf: 'stretch', maxWidth: 440, width: '100%' },
  nextBtn: { position: 'relative', alignSelf: 'stretch', maxWidth: 440, width: '100%', flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: 'transparent', paddingVertical: 10, paddingHorizontal: 22, overflow: 'visible' },
  nextBtnPlate: { top: -3, left: -4, right: -4, bottom: -5, zIndex: 0 },
  ctaBadge: { position: 'relative', zIndex: 2, width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  nextFoe: { borderColor: PAPER.kraftRim, backgroundColor: PAPER.stickerWhite, overflow: 'hidden' },
  rewardsIconBadge: { borderColor: PAPER.goldEdge, backgroundColor: PAPER.cream, flexShrink: 0 },
  rewardsCtaShell: { alignSelf: 'stretch', maxWidth: 440, width: '100%', alignItems: 'center', gap: 5 },
  rewardsTapPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1F2E42',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.gold,
    paddingHorizontal: 10,
    paddingVertical: 2.5,
    ...PAPER_SHADOW.sm,
  },
  rewardsTapPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: PAPER.goldLight },
  pendingReviewRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'stretch', maxWidth: 440, width: '100%' },
  pendingReviewBtn: { flex: 1, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: PAPER.cream, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, paddingHorizontal: 8, paddingVertical: 5, ...PAPER_SHADOW.sm },
  pendingReviewText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK, flexShrink: 1 },
  rewardsCtaPulseWrap: { position: 'relative', alignSelf: 'stretch', width: '100%' },
  rewardsHalo: {
    position: 'absolute',
    top: -4,
    left: -5,
    right: -5,
    bottom: -4,
    borderRadius: 16,
    borderWidth: 2.5,
    borderColor: PAPER.gold,
    backgroundColor: 'rgba(245, 200, 76, 0.24)',
  },
  rewardsBtnElevated: { paddingVertical: 12, paddingHorizontal: 18 },
  rewardsShimmerClip: { ...StyleSheet.absoluteFillObject, borderRadius: 12, overflow: 'hidden', zIndex: 1 },
  rewardsShimmerBeam: { position: 'absolute', top: -12, bottom: -12, width: 64, left: '50%', marginLeft: -32, backgroundColor: '#FFFDF5' },
  rewardsLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 15, letterSpacing: 0.5, color: INK, textTransform: 'uppercase' },
  rewardsArrowPill: {
    zIndex: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1F2E42',
    borderWidth: 1.5,
    borderColor: PAPER.gold,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  rewardsArrowGlyph: { fontFamily: DISPLAY_FONT, fontSize: 17, lineHeight: 19, fontWeight: '900', color: PAPER.goldLight },
  nextLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14, letterSpacing: 0.4, color: INK, textTransform: 'uppercase' },
  nextSub: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: INK, opacity: 0.85 },
  rewardsCtaSub: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, lineHeight: 15, fontWeight: '700', color: INK, opacity: 0.88 },
  coopSyncBar: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'stretch', maxWidth: 440, width: '100%', backgroundColor: PAPER.creamDeep, borderColor: PAPER.goldDark, borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  coopSyncText: { flex: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: INK, lineHeight: 15 },
  strongerBadgeCard: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: '#D1FAE5', borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#059669', paddingHorizontal: 11, paddingVertical: 8, ...PAPER_SHADOW.sm },
  strongerBadgeIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FEF3C7', borderWidth: 1.5, borderColor: '#D97706', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  strongerBadgeLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 12.5, letterSpacing: 0.6, color: '#065F46' },
  strongerBadgeDetail: { fontFamily: BODY_FONT, fontWeight: '800', fontSize: 11.5, color: '#064E3B' },
});

export default LevelResults;
