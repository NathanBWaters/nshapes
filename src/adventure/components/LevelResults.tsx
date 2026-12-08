/**
 * End-of-level screen: the card arrives whole, the stars fall in one by one and tick their goals,
 * then the coins count out; unlocks wait for their reveal.
 * The choreography lives in ResultsMotion.tsx (review: docs/motion/reviews/results-payout.md).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useColorblind } from '@/utils/cardColors';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { WeaponAvatar } from '@/components/weapons';
import { COLORS } from '@/utils/colors';
import { triggerRankSealHaptic, triggerStarStampHaptic } from '@/utils/haptics';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { band, sfx } from '@/audio';
import type { WardrobeLoadout } from '@/rig/types';
import type { AdventureSave, LevelDef, RunState } from '../types';
import type { FightRecording } from '../engine/replay';
import { isLevelUnlocked, type ResultApplication } from '../progress';
import { damagePerMinute } from '../history';
import { getArmoryWeapon } from '../data/armory';
import { getBiome } from '../data/biomes';
import { getWeaponEvolution } from '../data/evolutions';
import { levelFoe } from '../data/foes';
import { getMechanic } from '../data/mechanics';
import { BOUNTIES, getWeaponBounties, isBountyUnlocked } from '../data/bounties';
import { MAIN_LEVELS, mainIndexOf, getLevel } from '../data/levels';
import { STORY_BOSS_CALLBACKS } from '../data/story';
import { shouldShowDamageNumbers, companionResultsLine, diagnoseResultTip } from '../coach';
import CompanionBubble from './CompanionBubble';
import { explainStarBreakdown } from '../engine/challenges';
import { Btn, INK, starLandMs, starPopDelayMs, StarRow, TONE } from './ui';
import {
  BATTLE_RESULTS_BODY_STYLE,
  BattleOutcomeChecklist,
  BattleResultsHeroBand,
  BattleResultsScoreStrip,
  BattleResultsShell,
  BattleResultsSocialBar,
  BattleStatTile,
  BattleStatsRow,
} from './BattleResultsChrome';
import { COIN_TICK_MS, coinRollAmount, coinRollTicks, coinStartMs, FadeAt, FIGHTER_CHEER_LAG_MS, missesShownMs, ResultStars, revealPayoutMs, rowTurnMs, sealLandMs, TurnOver } from './ResultsMotion';
import { buildAdventureShareUrl } from '../dailySeed';
import { useSocialProfile } from '@/social/profile';
import { buildAdventureSubmitRequest, extractPaceTrace } from '@/social/pace';
import { formatClearTime, type SubmitRunResponse } from '@/social/protocol';
import { shareRunResult } from '@/social/share';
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

const RETRY_NUDGE_STORAGE_KEY = 'nshapes:first_sub3_retry_nudge_seen';
let retryNudgeSeenMem = false;

export const isRetryNudgeSeen = (): boolean => {
  if (retryNudgeSeenMem) return true;
  try {
    if (storage.getString(RETRY_NUDGE_STORAGE_KEY) === '1') {
      retryNudgeSeenMem = true;
      return true;
    }
  } catch {
    // Ignore storage read failures
  }
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(RETRY_NUDGE_STORAGE_KEY) === '1') {
      retryNudgeSeenMem = true;
      return true;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return false;
};

export const markRetryNudgeSeen = (): void => {
  retryNudgeSeenMem = true;
  try {
    storage.set(RETRY_NUDGE_STORAGE_KEY, '1');
  } catch {
    // Ignore storage write failures
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RETRY_NUDGE_STORAGE_KEY, '1');
    }
  } catch {
    // Ignore restricted storage environments
  }
};

export const resetRetryNudgeForTest = (): void => {
  retryNudgeSeenMem = false;
  safeStorageRemove(storage, RETRY_NUDGE_STORAGE_KEY);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(RETRY_NUDGE_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
};

interface Props {
  level: LevelDef;
  run: RunState;
  stars: number;
  result: ResultApplication;
  /** Deterministic action tape + pre-fight save for exact Highlight Reel & FightReplay reconstruction */
  recording?: FightRecording | null;
  /** Stable fight ID matching PostHog `fight_ended.fight_id` for 1-tap Copy Game ID. */
  fightId?: string | null;
  startSave?: AdventureSave | null;
  /** The best damage per minute on this level before this battle (null: it had not been fought) */
  bestDpm?: number | null;
  /** False until the unlock reveal has played, so rewards stay secret */
  unlocksRevealed: boolean;
  /** Called when the player interacts with Damage Breakdown / Detailed View / scrolling so tutorials/unlocks never yank them away */
  onUserInspecting?: () => void;
  /** Number of newly earned unlocks waiting to be opened on the player's own schedule */
  pendingUnlocksCount?: number;
  /** Open the pending unlocks modal when the player taps the non-intrusive Claim Rewards pill */
  onOpenUnlocks?: () => void;
  /** Optional campaign onboarding gates for Map & Camp footer buttons (default true) */
  mapUnlocked?: boolean;
  campUnlocked?: boolean;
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
  /** Optional replay trigger for the 5-5 Hydra ending ceremony */
  onWatchEnding?: () => void;
  /** Optional SocialHub submission response (replayId, ranks, Rival Head-to-Head). */
  socialResult?: SubmitRunResponse | null;
  socialServerBaseUrl?: string | null;
  onOpenLeaderboard?: () => void;
  onWatchRival?: (replayId: string) => void;
  onCopyRivalBuild?: () => void;
  onRematchRival?: () => void;
  /** Optional dev/preview wardrobe override for the victorious hero medallion. */
  heroLoadoutOverride?: WardrobeLoadout | null;
}

const LevelResults: React.FC<Props> = ({
  level,
  run,
  stars,
  result,
  recording = null,
  fightId = null,
  startSave = null,
  bestDpm = null,
  unlocksRevealed,
  onUserInspecting,
  pendingUnlocksCount = 0,
  onOpenUnlocks,
  mapUnlocked = true,
  campUnlocked = true,
  nextLevel,
  nextUnlocked,
  funRating = null,
  funTags = [],
  onRateFun,
  onReplayOpened,
  onRetry,
  onNext,
  onMap,
  onCamp,
  onWatchEnding,
  socialResult = null,
  socialServerBaseUrl,
  onOpenLeaderboard,
  onWatchRival,
  onCopyRivalBuild,
  onRematchRival,
  heroLoadoutOverride,
}) => {
  const colorblind = useColorblind();
  const [replayOpen, setReplayOpen] = useState(false);
  const [skipAnim, setSkipAnim] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [highlightReelPlan, setHighlightReelPlan] = useState<HighlightReelPlan | null>(null);
  const [highlightReelAutoRecord, setHighlightReelAutoRecord] = useState(false);
  const canCaptureVideo = useMemo(() => isOnDeviceVideoCaptureSupported(), []);
  const biome = getBiome(level.biome);
  /** A practice fight has no result: the player simply left */
  const practice = !!level.rules.sandbox;
  const won = stars > 0 || practice;
  const knockedOut = run.endReason === 'defeated';
  const hasHearts = run.hearts !== null && run.maxHearts !== null && run.maxHearts > 0;
  const newlyReachableBiome =
    result.newlyOpenedBiomes.find(b => {
      const first = MAIN_LEVELS.find(l => l.biome === b);
      return first ? isLevelUnlocked(result.save, first) : false;
    }) ?? (won && nextLevel && nextUnlocked && nextLevel.biome !== level.biome ? nextLevel.biome : undefined);

  const dpm = damagePerMinute(run);
  const newBest = bestDpm !== null && dpm > bestDpm;
  const callout = resolveVictoryCallout({
    stars: practice ? null : stars,
    endReason: run.endReason,
    damageReceived: run.roundStats.damageReceived,
    mistakes: run.mistakes,
    hasHearts,
    heartsLeft: run.hearts,
    isBoss: Boolean(level.isBoss),
    isPerfectParryKo: run.lastSetIgnition?.parryKind === 'perfect' && knockedOut,
    finalBlowDmg: run.lastSetIgnition ? Math.round(run.lastSetIgnition.turnDamage ?? run.lastSetIgnition.math.hit) : 0,
    practice,
    newBest,
  });
  const title = callout.headline;
  const rankSeal = callout.rankSeal;

  const reduced = useReducedMotion() || skipAnim;
  const mountedRef = React.useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);
  const starAudioSettledRef = React.useRef(false);
  const revealedFirst = React.useRef(unlocksRevealed);

  // Unmuffle immediately so full-clarity music blooms right onto the reward screen (zero dead air!)
  useEffect(() => {
    if (typeof band?.unmuffleMusic === 'function') {
      band.unmuffleMusic(0.18, 0.96);
    }
    const resumeTimer = setTimeout(() => {
      if (!band?.isPlaying && typeof band?.playScreenMusic === 'function') {
        band.playScreenMusic('freeplay');
      }
    }, 350);
    return () => {
      clearTimeout(resumeTimer);
      band?.cushion?.(2.2);
      band?.releaseScreenMusic?.(undefined, 350);
    };
  }, []);
  useEffect(() => {
    if (reduced) {
      // On initial OS reduced-motion mount, play one crisp star cue; on tap-to-skip, simply cancel lingering timers.
      if (!skipAnim && !starAudioSettledRef.current && stars > 0) {
        starAudioSettledRef.current = true;
        band.cue('star', { amount: stars });
        void triggerStarStampHaptic(stars - 1);
      } else {
        starAudioSettledRef.current = true;
      }
      return;
    }
    const ts: ReturnType<typeof setTimeout>[] = [];
    for (let i = 1; i <= stars; i++) {
      ts.push(setTimeout(() => band.cue('starSwoosh', { amount: i }), starPopDelayMs(i - 1)));
      ts.push(
        setTimeout(() => {
          band.cue('star', { amount: i });
          void triggerStarStampHaptic(i - 1);
          if (i === stars) starAudioSettledRef.current = true;
        }, starLandMs(i - 1))
      );
    }
    if (rankSeal) {
      ts.push(
        setTimeout(() => {
          band.cue('rankSeal');
          void triggerRankSealHaptic();
        }, sealLandMs(stars))
      );
    }
    return () => ts.forEach(clearTimeout);
  }, [stars, reduced, skipAnim]); // eslint-disable-line react-hooks/exhaustive-deps

  const isFirstTimeNoGear = Boolean(level.rules.noGear) && (startSave?.stars[level.id] ?? 0) === 0;
  const totalCoins = result.starCoins + result.coinsBanked + result.bountyCoins;
  // Strictly gate Coins vault on coinsUnlocked so Coins never appear before unlocked!
  const showBank = Boolean(result.save.coinsUnlocked) && totalCoins > 0 && !isFirstTimeNoGear;
  const showHeroScoreStrip = !isFirstTimeNoGear;
  const [showFirstSub3RetryNudge, setShowFirstSub3RetryNudge] = useState(
    () => won && !practice && level.id !== '1-1' && stars > 0 && stars < 3 && !isRetryNudgeSeen()
  );
  const dismissRetryNudge = useCallback(() => {
    if (showFirstSub3RetryNudge) {
      markRetryNudgeSeen();
      setShowFirstSub3RetryNudge(false);
    }
  }, [showFirstSub3RetryNudge]);
  const handleRetryPress = useCallback(() => {
    dismissRetryNudge();
    onRetry();
  }, [dismissRetryNudge, onRetry]);
  const handleNextPress = useCallback(() => {
    dismissRetryNudge();
    onNext();
  }, [dismissRetryNudge, onNext]);
  const handleMapPress = useCallback(() => {
    dismissRetryNudge();
    onMap();
  }, [dismissRetryNudge, onMap]);
  const handleCampPress = useCallback(
    (tab?: 'fighters' | 'workshop' | 'armory' | 'bounties') => {
      dismissRetryNudge();
      onCamp(tab);
    },
    [dismissRetryNudge, onCamp]
  );
  const rollAmount = coinRollAmount(totalCoins);

  const clearMs = Math.max(100, Math.round(run.elapsedMs));
  const selfTrace = useMemo(() => extractPaceTrace(run), [run]);
  const selfProfile = useSocialProfile();
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [usernameNudgeDismissed, setUsernameNudgeDismissed] = useState(false);
  const showClaimUsernamePill =
    !practice &&
    Boolean(socialResult) &&
    !selfProfile?.hasCustomName &&
    !usernameNudgeDismissed;
  const scoreRevealDelayMs = useMemo(() => {
    if (reduced || practice) return 0;
    const base = showBank
      ? coinStartMs(stars) + coinRollTicks(rollAmount) * COIN_TICK_MS + 90
      : (stars > 0 ? starLandMs(stars - 1) : 0) + 180;
    return Math.min(1800, base);
  }, [reduced, practice, showBank, stars, rollAmount]);

  const handleShareRun = useCallback(async () => {
    sfx('click');
    const submitReq = buildAdventureSubmitRequest({
      level,
      run,
      save: result.save,
      stars,
    });
    try {
      const out = await shareRunResult({
        displayName: selfProfile?.displayName ?? 'Player',
        mode: 'adventure',
        replayId: socialResult?.replayId ?? null,
        fallbackUrl: buildAdventureShareUrl({ levelId: level.id, seed: run.rng }),
        stats: submitReq.stats,
        build: submitReq.build,
        serverBaseUrl: socialServerBaseUrl,
      });
      if (mountedRef.current) setShareNote(out.message);
    } catch {
      if (mountedRef.current) setShareNote('Could not share right now.');
    }
  }, [level, run, result.save, stars, selfProfile?.displayName, socialResult?.replayId, socialServerBaseUrl]);

  const handleSaveVideo = useCallback(() => {
    sfx('click');
    const submitReq = buildAdventureSubmitRequest({
      level,
      run,
      save: startSave ?? result.save,
      stars,
    });
    const plan = buildHighlightReelFromFight({
      displayName: selfProfile?.displayName ?? 'Player',
      mode: 'adventure',
      level,
      run,
      startSave: startSave ?? result.save,
      recording,
      replayId: socialResult?.replayId ?? null,
      stars,
      won: run.status === 'won' && stars > 0,
      stats: submitReq.stats,
      build: submitReq.build,
      unlockedEvolutionIds: result.save.unlockedWeaponEvolutions,
    });
    setHighlightReelAutoRecord(canCaptureVideo);
    setHighlightReelPlan(plan);
  }, [level, run, startSave, result.save, recording, stars, selfProfile?.displayName, socialResult?.replayId, canCaptureVideo]);

  const [cheer, setCheer] = useState(reduced || stars === 0);
  const firstRevealed = React.useRef(unlocksRevealed);
  useEffect(() => {
    if (cheer) return;
    if (reduced) {
      setCheer(true);
      return;
    }
    if (!unlocksRevealed) return;
    const t = setTimeout(() => {
      setCheer(true);
      if (won && typeof band?.fighterCall === 'function') {
        band.fighterCall(run.fighter, 'cheer', { bypassCooldown: true });
      }
    }, firstRevealed.current ? starLandMs(stars - 1) + FIGHTER_CHEER_LAG_MS : revealPayoutMs(handoffRows));
    return () => clearTimeout(t);
  }, [unlocksRevealed, reduced, cheer]); // eslint-disable-line react-hooks/exhaustive-deps

  const rollTicks = coinRollTicks(rollAmount);
  const revealedAtStart = React.useRef(unlocksRevealed);
  useEffect(() => {
    if (!showBank || !unlocksRevealed || practice || reduced) return;
    const t = setTimeout(() => {
      band.cue('coinRoll', { amount: rollAmount });
    }, revealedAtStart.current ? coinStartMs(stars) : revealPayoutMs(handoffRows));
    return () => clearTimeout(t);
  }, [unlocksRevealed, reduced, showBank, practice]); // eslint-disable-line react-hooks/exhaustive-deps

  const diagnostic = useMemo(
    () => (practice ? null : diagnoseResultTip(level, run, stars, result.save, colorblind)),
    [practice, level, run, stars, result.save, colorblind]
  );
  const companionText = [companionResultsLine(level, run, stars, result.save.coinsUnlocked), diagnostic?.text].filter(Boolean).join(' ');

  const levelOf = (star: number, name: string) => {
    const u = result.unlocks.find(x => x.kind === 'weapon' && x.star === star && x.level !== undefined && describeUnlock(x).name === name);
    return u ? describeUnlock(u).revealed : null;
  };
  const starUnlocks = result.granted.flatMap(g =>
    describeRewardUnlocks(g.reward).map(unlock => {
      const levelled = unlock.kind === 'weapon' ? levelOf(g.star, unlock.name) : null;
      return { star: g.star, unlock: levelled ? { ...unlock, revealed: levelled, secret: levelled } : unlock };
    })
  );
  const newPaths = result.unlocks.filter(u => u.kind === 'path').map(describeUnlock);
  const slotUnlocks = result.unlocks.filter(u => u.kind === 'weapon_slot');
  const newlyUnlockedWeapons = useMemo(
    () =>
      result.unlocks
        .filter((u): u is Extract<typeof u, { kind: 'weapon' }> => u.kind === 'weapon' && u.level === undefined)
        .map(u => getArmoryWeapon(u.id))
        .filter((w): w is NonNullable<typeof w> => Boolean(w)),
    [result.unlocks]
  );
  const newlyOpenedBountyTotal = useMemo(
    () => newlyUnlockedWeapons.reduce((sum, w) => sum + getWeaponBounties(w.id).length, 0),
    [newlyUnlockedWeapons]
  );
  const handoffRows = unlocksRevealed && revealedFirst.current ? 0 : starUnlocks.length + newPaths.length;

  // Equipped-weapon prioritized cross-run bounty progress (up to 3 rows)
  const activeBountyHooks = useMemo(() => {
    if (!result.save.bountiesUnlocked || practice) return [];
    const heldIds = new Set(run.weapons.map(w => w.id));
    return BOUNTIES
      .filter(
        b =>
          isBountyUnlocked(result.save, b) &&
          !result.save.completedBounties.includes(b.id) &&
          (b.progress(result.save) > 0 || (b.requiresWeapon !== undefined && heldIds.has(b.requiresWeapon)))
      )
      .sort((a, b) => {
        const aHeld = a.requiresWeapon !== undefined && heldIds.has(a.requiresWeapon) ? 1 : 0;
        const bHeld = b.requiresWeapon !== undefined && heldIds.has(b.requiresWeapon) ? 1 : 0;
        if (bHeld !== aHeld) return bHeld - aHeld;
        const aPct = a.progress(result.save) / a.target;
        const bPct = b.progress(result.save) / b.target;
        return bPct - aPct || a.tier - b.tier;
      })
      .slice(0, 3);
  }, [result.save, practice, run.weapons]);

  const showNumbers = shouldShowDamageNumbers(level, result.save);
  const hasAnyEvoUnlocked =
    (result.save.unlockedWeaponEvolutions?.length ?? 0) > 0 ||
    run.evolutionsTriggered > 0 ||
    run.weaponEvolutions.length > 0;
  const peakBase = Math.round(run.fightMetrics?.maxBaseDamage ?? 0);
  const damageStory = useMemo(() => buildDamageStory(run), [run]);
  const showDamageStory =
    !isFirstTimeNoGear &&
    damageStory.totalDamage > 0 &&
    (showNumbers || practice || run.weapons.length > 0 || damageStory.sources.length >= 2);
  const storyStartDelayMs = revealedAtStart.current
    ? showBank && !practice
      ? coinStartMs(stars) + rollTicks * COIN_TICK_MS + 260
      : (stars > 0 ? starLandMs(stars - 1) : 0) + 380
    : revealPayoutMs(handoffRows) + (showBank && !practice ? rollTicks * COIN_TICK_MS + 260 : 320);
  const canGoOn = won && !!nextLevel && nextUnlocked;
  const nextFoe = canGoOn && nextLevel ? levelFoe(nextLevel) : null;
  const nextIsNew = !!nextLevel && !result.save.seenMechanics.includes(nextLevel.introduces);
  const resultFighterHealth = won
    ? (hasHearts ? Math.max(1, run.hearts!) : 3)
    : 0;
  const resultFighterMaxHealth = hasHearts ? run.maxHearts! : 3;

  const scoreTiles = useMemo(
    () => [
      ...(showBank
        ? [
            {
              key: 'coins',
              testID: 'results-bank',
              label: 'COINS',
              value: `+${totalCoins.toLocaleString('en-US')}¢`,
              hot: true,
            },
          ]
        : []),
      {
        key: 'dpm',
        testID: 'results-dpm',
        label: 'Damage / min',
        value: dpm.toLocaleString('en-US'),
        hot: newBest,
        hotTag: newBest ? 'NEW BEST' : undefined,
        subLabel: !newBest && bestDpm !== null ? `best ${bestDpm}` : undefined,
      },
      {
        key: 'time',
        testID: 'results-clear-time',
        label: 'TIME',
        value: formatClearTime(clearMs),
        subLabel: run.timeLeft !== null ? formatRemainingTimeLeft(run.timeLeft) : undefined,
        subTestID: 'results-time-left',
      },
      {
        key: 'bighit',
        testID: 'results-biggest-hit',
        label: 'BIG HIT',
        value: run.biggestHit.toLocaleString('en-US'),
        hot: run.biggestHit >= 25,
      },
    ],
    [showBank, totalCoins, dpm, newBest, bestDpm, clearMs, run.timeLeft, run.biggestHit]
  );

  const starBreakdownRows = useMemo(
    () =>
      practice
        ? []
        : explainStarBreakdown(level, run, stars).map(row => {
            const starLandAt = starLandMs(row.star - 1);
            const lands = row.earned && row.star <= stars ? starLandAt : missesShownMs(stars);
            // Earned rows use crisp checkmark circles (zero "✓ Cleared!" / "✓ Knocked out!" noise);
            // missed rows show only a concise progress fraction (e.g. "0/1") or crisp ✕ icon so goal text never truncates.
            const missedFrac = !row.earned ? (row.reason.match(/\b(\d+\/\d+)\b/)?.[1] ?? '') : '';
            return {
              key: String(row.star),
              testID: `results-star-row-${row.star}`,
              completed: row.earned,
              leading: (
                <View style={st.breakdownStarsWrap}>
                  <Text
                    style={[st.breakdownStars, row.earned ? st.breakdownStarsOn : st.breakdownStarsOff]}
                    numberOfLines={1}
                  >
                    {'★'.repeat(row.star)}
                  </Text>
                </View>
              ),
              text: row.goal,
              badgeText: missedFrac,
              badgeAnimateAtMs: lands,
              checkTestID: `results-star-check-${row.star}`,
              checkDelayMs: row.star <= stars ? starLandAt : missesShownMs(stars),
            };
          }),
    [practice, level, run, stars]
  );

  const footerNode = (
    <>
      {canGoOn && nextLevel && nextFoe ? (
        <TouchableOpacity
          testID="results-next"
          onPress={handleNextPress}
          activeOpacity={0.85}
          style={st.nextBtn}
          accessibilityRole="button"
          accessibilityLabel={`Next: ${formatBattleShort(nextLevel.id)}, ${formatVsFoe(nextFoe.name)}`}
        >
          <View style={st.nextFoe}>
            <EnemyAvatar enemy={nextFoe} size={34} mood="menacing" lightweight />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.nextLabel} numberOfLines={2}>
              NEXT: {formatBattleShort(nextLevel.id)} · {formatVsFoe(nextFoe.name)}
            </Text>
            {nextIsNew && (
              <Text style={st.nextSub} numberOfLines={1}>
                New: {getMechanic(nextLevel.introduces).title}
              </Text>
            )}
          </View>
          <Icon name="lorc/crossed-swords" size={19} color={INK} />
        </TouchableOpacity>
      ) : (
        <Btn testID="results-retry" label={practice ? 'Practice again' : won ? 'Play again' : 'Try again'} onPress={handleRetryPress} />
      )}
      <View style={st.footerRow}>
        {canGoOn && (
          <Btn
            testID="results-retry"
            small
            label={stars >= 3 ? 'Replay' : 'Try Again'}
            variant="secondary"
            icon="lorc/cycle"
            onPress={handleRetryPress}
            style={{ flex: 1 }}
          />
        )}
        {mapUnlocked && (
          <Btn testID="results-map" small label="Map" variant="secondary" icon="lorc/field" onPress={handleMapPress} style={{ flex: 1 }} />
        )}
        {campUnlocked && (
          <Btn testID="results-camp" small label="Camp" variant="secondary" icon="lorc/campfire" onPress={() => handleCampPress()} style={{ flex: 1 }} />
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
      stampStars={won && !practice ? stars : 0}
      onScrollBeginDrag={onUserInspecting}
      footer={footerNode}
      footerTestID="results-actions"
      afterCard={
        <>
          {replayOpen && (
            <FightReplay
              run={run}
              fightId={fightId}
              replayId={socialResult?.replayId ?? null}
              recording={recording ?? undefined}
              save={startSave ?? result.save}
              visible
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
            testID="results-username-modal"
          />
        </>
      }
    >
      {/* Ceremonial Dark-Onyx Victory Stage Header (tap anywhere to skip animation) */}
      <BattleResultsHeroBand
        won={won}
        sunburstStars={won && !practice ? stars : 0}
        reduced={reduced || modalOverlayOpen}
        bannerText={
          practice
            ? 'PRACTICE RESULTS'
            : `${formatBattleShort(level.id).toUpperCase()} RESULTS · ${formatVsFoe(run.foeName).toUpperCase()}`
        }
        bannerTestID="results-header-banner"
        matchup={{
          fighter: run.fighter,
          health: resultFighterHealth,
          maxHealth: resultFighterMaxHealth,
          won,
          cheer: won && cheer,
          stars,
          loadoutOverride: heroLoadoutOverride,
          foe: { name: run.foeName, icon: run.foeIcon, tier: run.foe.tier },
          foeHp: run.foeHp,
          foeMaxHp: run.foeMaxHp,
          foeKnockedOut: knockedOut && !practice,
          foeMood: practice ? 'idle' : won && knockedOut ? 'cornered' : won ? 'idle' : 'victory',
          seal: rankSeal ? { label: rankSeal.label, accent: rankSeal.accent, at: sealLandMs(stars) } : null,
          introSettled: cheer || reduced,
        }}
        title={title}
        titleTestID="results-title"
        titleCompact={practice || title.length > 13}
        onPress={() => {
          if (!skipAnim) setSkipAnim(true);
        }}
      >
        {!practice && <ResultStars stars={stars} size={48} reduced={reduced} darkSocket />}

        {!practice && stars >= 3 && (
          <FadeAt at={missesShownMs(stars)} reduced={reduced}>
            <Text style={st.shards} testID="results-shards">
              All 3 Stars won!
            </Text>
          </FadeAt>
        )}

        {/* Unified 4-metric Score Strip (+Coins · Damage / min · Time · Big Hit) + quiet Share / Video / Leaderboard */}
        {showHeroScoreStrip && (
          <View style={st.heroScoreBlock} testID="results-hero-score">
            <BattleResultsScoreStrip
              tiles={scoreTiles}
              delayStartMs={scoreRevealDelayMs}
              reduced={reduced}
            />

            {!practice && (
              <BattleResultsSocialBar
                onShare={handleShareRun}
                onSaveVideo={handleSaveVideo}
                videoLabel={canCaptureVideo ? 'Save Clip' : 'Highlight Reel'}
                onOpenLeaderboard={onOpenLeaderboard}
                leaderboardLabel={socialResult?.ranks.friends.dpm ? `Friends #${socialResult.ranks.friends.dpm}` : 'Leaderboard'}
                shareNote={shareNote}
                testIDs={{
                  share: 'results-share-btn',
                  video: 'results-save-video-btn',
                  leaderboard: 'results-leaderboard-btn',
                  shareNote: 'results-share-note',
                }}
              />
            )}
          </View>
        )}
      </BattleResultsHeroBand>

      <View style={BATTLE_RESULTS_BODY_STYLE}>
          {/* Gentle, dismissible Username onboarding pill when score posts under a default name */}
          {showClaimUsernamePill && (
            <View style={st.claimUsernameCard} testID="results-claim-username-pill">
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
                testID="results-set-username-btn"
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
                testID="results-dismiss-username-btn"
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

          {/* Post-Fight "You vs. Friend" Head-to-Head Card */}
          {socialResult?.rival && !practice && (
            <RivalComparisonCard
              selfName={selfProfile?.displayName ?? 'You'}
              selfFighter={run.fighter}
              selfStats={{
                dpm,
                clearMs,
                biggestHit: Math.round(run.biggestHit),
                totalDamage: Math.round(run.totalDamage),
                matches: run.matches,
                mistakes: run.mistakes,
                stars,
                victory: won,
              }}
              selfTrace={selfTrace}
              rival={socialResult.rival}
              onWatchRival={onWatchRival}
              onCopyRivalBuild={onCopyRivalBuild}
              onRematchRival={onRematchRival}
            />
          )}
          <CompanionBubble
            testID="results-companion-bubble"
            character={run.fighter}
            mood={won ? 'victory' : 'anticipation'}
            tone={stars >= 3 ? 'cheer' : !won ? 'warn' : 'warm'}
            avatarSize={34}
            text={companionText}
            style={{ alignSelf: 'stretch' }}
          />
          {diagnostic?.quickAction && (
            <Btn
              testID="results-quick-action"
              small
              variant="primary"
              icon={
                diagnostic.quickAction.kind === 'open_armory'
                  ? 'lorc/crystal-shine'
                  : diagnostic.quickAction.kind === 'open_tree'
                    ? 'lorc/flat-star'
                    : 'lorc/gear-hammer'
              }
              label={diagnostic.quickAction.label}
              onPress={() => {
                const qa = diagnostic.quickAction!;
                if (qa.kind === 'open_armory') {
                  onCamp('armory');
                } else if (qa.kind === 'open_tree') {
                  onCamp('fighters');
                } else if (qa.kind === 'open_workshop') {
                  onCamp('workshop');
                }
              }}
              style={{ alignSelf: 'stretch' }}
            />
          )}

          {/* Non-intrusive Claim Rewards pill when unlock auto-open was paused so the player can inspect recap in peace */}
          {pendingUnlocksCount > 0 && onOpenUnlocks && (
            <TouchableOpacity
              testID="results-claim-rewards"
              onPress={() => {
                sfx('confirm');
                onOpenUnlocks();
              }}
              style={st.claimRewardsBanner}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Open ${pendingUnlocksCount} new ${pendingUnlocksCount === 1 ? 'reward' : 'rewards'}`}
            >
              <Icon name="delapouite/party-popper" size={18} color={INK} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.claimRewardsTitle}>
                  {pendingUnlocksCount} NEW {pendingUnlocksCount === 1 ? 'REWARD' : 'REWARDS'} READY!
                </Text>
                <Text style={st.claimRewardsSub}>
                  Tap whenever you’re ready to open — take your time reading your recap!
                </Text>
              </View>
              <View style={st.claimRewardsBtn}>
                <Text style={st.claimRewardsBtnText}>Open</Text>
              </View>
            </TouchableOpacity>
          )}

          {!practice && (
            <BattleOutcomeChecklist
              rows={starBreakdownRows}
              reduced={reduced}
              testID="results-star-breakdown"
            />
          )}

          {/* First-time <3-star friendly Retry nudge so new players immediately know retries are free */}
          {showFirstSub3RetryNudge && (
            <View style={st.retryNudgeCard} testID="results-retry-nudge">
              <View style={st.retryNudgeTop}>
                <Icon name="lorc/flat-star" size={18} color="#D97706" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.retryNudgeTitle}>Want all 3 Stars? You can retry anytime!</Text>
                  <Text style={st.retryNudgeBody}>
                    Retries are free and your best stars are always kept. Try again to grab the missing goal!
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                testID="results-retry-nudge-btn"
                onPress={() => {
                  sfx('confirm');
                  handleRetryPress();
                }}
                style={st.retryNudgeCta}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Try again for 3 stars"
              >
                <Icon name="lorc/cycle" size={14} color={INK} noShadow />
                <Text style={st.retryNudgeCtaText}>Try Again for 3 ★</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Prominent Damage Breakdown graph — expanded by default right below Star Breakdown */}
          {showDamageStory && (
            <BattleDamageStory
              story={damageStory}
              weaponBuilds={run.weaponBuilds}
              equippedEvolutions={run.equippedEvolutions}
              unlockedEvolutionIds={result.save.unlockedWeaponEvolutions}
              defaultExpanded
              startDelayMs={storyStartDelayMs}
              active
              reduced={reduced}
              onInteract={onUserInspecting}
            />
          )}

          {/* Hero Coin Vault is now prominently showcased above the fold inside the Hero Band */}

          {slotUnlocks.map(su => (
            <View key={su.slotNumber} style={st.slotBanner} testID={`results-slot-unlock-${su.slotNumber}`}>
              <Icon name="lorc/belt-buckles" size={20} color={INK} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.slotBannerTitle} numberOfLines={1}>
                  {su.slotNumber === 4 ? '4TH' : '5TH'} WEAPON SLOT UNLOCKED!
                </Text>
                <Text style={st.slotBannerSub} numberOfLines={2}>
                  Carry {su.slotNumber} weapons into every fight for deeper Synergies.
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => { sfx('click'); onCamp('armory'); }}
                style={st.slotBannerBtn}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                <Text style={st.slotBannerBtnText}>Armory</Text>
              </TouchableOpacity>
            </View>
          ))}

          {starUnlocks.length > 0 && (
            <View style={{ gap: 6, alignSelf: 'stretch' }}>
              <Text style={st.section}>UNLOCKED</Text>
              {starUnlocks.map(({ star, unlock }, k) => (
                <TurnOver
                  key={k}
                  shown={unlocksRevealed}
                  delay={rowTurnMs(k, handoffRows)}
                  reduced={reduced}
                  style={st.reward}
                  testID={`results-unlocked-${k}`}
                  face={shown => (
                    <>
                      <StarRow stars={star} max={star} size={14} />
                      {shown ? (
                        <UnlockableAvatar display={unlock} size={24} fighterMood="victory" iconSize={22} iconColor={COLORS.actionYellow} interactive />
                      ) : (
                        <Silhouette icon={unlock.icon} size={16} />
                      )}
                      <Text style={st.rewardText} numberOfLines={1}>{shown ? unlock.revealed : unlock.secret}</Text>
                    </>
                  )}
                />
              ))}
            </View>
          )}

          {newPaths.map((path, k) => (
            <TurnOver
              key={k}
              shown={unlocksRevealed}
              delay={rowTurnMs(starUnlocks.length + k, handoffRows)}
              reduced={reduced}
              style={st.pathFound}
              testID="results-secret-path"
              face={shown => (
                <>
                  <Icon name="lorc/treasure-map" size={20} color={COLORS.actionYellow} />
                  <View style={{ flex: 1 }}>
                    <Text style={st.pathFoundTitle}>SECRET PATH FOUND</Text>
                    <Text style={st.pathFoundText}>{shown ? `${path.revealed}. It is on the map now.` : 'Something new is on the map…'}</Text>
                  </View>
                </>
              )}
            />
          ))}

          {/* Compact Secondary Combat Stats Row (non-duplicated with Hero Score Strip) */}
          {(showNumbers || practice || (hasAnyEvoUnlocked && run.evolutionsTriggered > 0)) && (
            <BattleStatsRow>
              {showNumbers && <BattleStatTile testID="results-total-damage" icon="lorc/crossed-swords" label="Total dmg" value={`${run.totalDamage}`} />}
              {(showNumbers || practice) && <BattleStatTile testID="results-sets" icon="lorc/checked-shield" label="Matches" value={`${run.matches}`} />}
              {(showNumbers || practice) && <BattleStatTile testID="results-mistakes" icon="lorc/cross-mark" label="Mistakes" value={`${run.mistakes}`} />}
              {peakBase > 0 && (showNumbers || practice) && (
                <BattleStatTile testID="results-peak-base" icon="lorc/fist" label="Base hit" value={`${peakBase}`} hot={peakBase >= 20} />
              )}
              {practice && run.matches > 0 && (
                <BattleStatTile testID="results-per-set" icon="lorc/target-dummy" label="Per Match" value={`${Math.round(run.totalDamage / run.matches)}`} />
              )}
              {hasAnyEvoUnlocked && (run.evolutionsTriggered > 0 || run.weaponEvolutions.length > 0) && (
                <BattleStatTile
                  testID="results-evolutions"
                  icon="lorc/crystal-shine"
                  label="Evos"
                  value={`${run.evolutionsTriggered}`}
                  hot={run.evolutionsTriggered >= 2}
                />
              )}
            </BattleStatsRow>
          )}

          {result.completedBounties.length > 0 && (
            <View style={st.bountyDoneBox} testID="results-bounties-completed">
              <Text style={st.section}>BOUNTIES COMPLETED</Text>
              {result.completedBounties.map(b => {
                const reqW = b.requiresWeapon ? getArmoryWeapon(b.requiresWeapon) : undefined;
                const rewardW = b.rewardWeaponId ? getArmoryWeapon(b.rewardWeaponId) : undefined;
                const rewardEvo = b.rewardEvolutionId ? getWeaponEvolution(b.rewardEvolutionId) : undefined;
                const evoParentW = rewardEvo ? getArmoryWeapon(rewardEvo.weaponId) : undefined;
                return (
                  <View key={b.id} style={st.bountyDoneCard}>
                    <View style={st.bountyDoneRow}>
                      {reqW ? (
                        <WeaponAvatar weapon={reqW} size={22} />
                      ) : (
                        <Icon name={b.icon} size={18} color={COLORS.actionYellow} />
                      )}
                      <Text style={st.rewardText} numberOfLines={1}>{b.name}</Text>
                      <Text style={st.bountyCoinTag}>+{b.reward.coins}¢</Text>
                    </View>
                    {(rewardW || rewardEvo) && (
                      <View style={st.bountyRewardPills}>
                        {rewardW && (
                          <View style={st.bountyWeaponPill}>
                            <Icon name="lorc/gems" size={11} color={INK} />
                            <Text style={st.bountyWeaponPillText} numberOfLines={1}>
                              NEW WEAPON: {rewardW.name}
                            </Text>
                          </View>
                        )}
                        {rewardEvo && (
                          <View style={st.bountyEvoPill}>
                            <Icon name="lorc/crystal-shine" size={11} color="#F3E8FF" />
                            <Text style={st.bountyEvoPillText} numberOfLines={1}>
                              NEW EVOLUTION: {rewardEvo.name}{evoParentW ? ` (${evoParentW.name})` : ''}
                            </Text>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {result.save.bountiesUnlocked && newlyOpenedBountyTotal > 0 && !practice && (
            <TouchableOpacity
              testID="results-new-bounties-banner"
              onPress={() => { sfx('click'); onCamp('bounties'); }}
              style={st.newBountiesBanner}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Icon name="lorc/trophy" size={18} color={COLORS.canvasWhite} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.newBountiesTitle} numberOfLines={1}>
                  +{newlyOpenedBountyTotal} new Bounties opened for {newlyUnlockedWeapons.map(w => w.name).join(', ')}!
                </Text>
                <Text style={st.newBountiesSub} numberOfLines={1}>
                  Tap to view in Camp Bounties
                </Text>
              </View>
            </TouchableOpacity>
          )}

          {activeBountyHooks.length > 0 && (
            <View style={st.bountyHookBox} testID="results-bounty-progress">
              <Text style={st.bountyHookHeader}>CROSS-RUN BOUNTY PROGRESS</Text>
              {activeBountyHooks.map(b => {
                const cur = Math.min(b.target, b.progress(result.save));
                const reqW = b.requiresWeapon ? getArmoryWeapon(b.requiresWeapon) : undefined;
                return (
                  <View key={b.id} style={st.bountyHookRow}>
                    {reqW ? (
                      <WeaponAvatar weapon={reqW} size={18} />
                    ) : (
                      <Icon name={b.icon} size={14} color={INK} />
                    )}
                    <Text style={st.bountyHookName} numberOfLines={1}>{b.name}</Text>
                    <Text style={st.bountyHookFrac}>{cur}/{b.target}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {won && level.isBoss && !practice && (
            <View testID="results-boss-clear" style={st.bossClear}>
              <Icon name="lorc/crown" size={20} color={INK} />
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text style={st.bossClearTitle}>{biome.name.toUpperCase()} GUARDIAN DEFEATED!</Text>
                <Text style={st.bossClearSub}>
                  {STORY_BOSS_CALLBACKS[level.id] ?? (nextLevel && nextUnlocked ? `The road to ${getBiome(nextLevel.biome).name} is open!` : 'Region complete!')}
                </Text>
                {level.id === '5-5' && onWatchEnding && (
                  <TouchableOpacity
                    testID="results-watch-ending"
                    onPress={() => { sfx('confirm'); onWatchEnding(); }}
                    style={st.endingBtn}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                  >
                    <Text style={st.endingBtnText}>Watch Ending Ceremony</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}

          {newlyReachableBiome && (
            <View style={st.biomeOpen}>
              <Icon name="lorc/padlock" size={18} color={COLORS.canvasWhite} />
              <Text style={st.biomeOpenText}>New region unlocked: {getBiome(newlyReachableBiome as LevelDef['biome']).name}!</Text>
            </View>
          )}

          {run.log.length > 1 && (practice || mainIndexOf(level) >= mainIndexOf(getLevel('1-4'))) && (
            <Btn
              testID="results-replay"
              label="Detailed Game View"
              variant="secondary"
              icon="lorc/magnifying-glass"
              small
              onPress={() => {
                onUserInspecting?.();
                onReplayOpened?.();
                setReplayOpen(true);
              }}
              style={{ alignSelf: 'stretch' }}
            />
          )}

          {onRateFun && (practice || mainIndexOf(level) >= mainIndexOf(getLevel('1-4'))) && (
            <RoundFunPrompt rating={funRating} tags={funTags} onChange={onRateFun} testIDPrefix="results-fun" />
          )}

      </View>
    </BattleResultsShell>
  );
};

const st = StyleSheet.create({
  breakdownStarsWrap: { minWidth: 42, flexShrink: 0 },
  breakdownStars: { fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  breakdownStarsOn: { color: '#E0A800' },
  breakdownStarsOff: { color: '#B8B0A4' },
  retryNudgeCard: {
    alignSelf: 'stretch',
    backgroundColor: '#FAF6EE',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5D5B5',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  retryNudgeTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  retryNudgeTitle: {
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  retryNudgeBody: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#57534E',
    lineHeight: 16,
    marginTop: 1,
  },
  retryNudgeCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#C5BCB0',
    paddingVertical: 6.5,
    paddingHorizontal: 12,
  },
  retryNudgeCtaText: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.3,
  },
  claimRewardsBanner: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.actionYellow,
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  claimRewardsTitle: {
    fontWeight: '900',
    fontSize: 12,
    letterSpacing: 0.6,
    color: INK,
  },
  claimRewardsSub: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    color: INK,
    opacity: 0.84,
  },
  claimRewardsBtn: {
    backgroundColor: COLORS.deepOnyx,
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  claimRewardsBtnText: {
    color: COLORS.actionYellow,
    fontSize: 11.5,
    fontWeight: '900',
  },
  slotBanner: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.actionYellow,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  slotBannerTitle: { fontWeight: '900', fontSize: 12.5, letterSpacing: 0.8, color: INK, flexShrink: 1 },
  slotBannerSub: { fontSize: 11.5, fontWeight: '700', color: INK, opacity: 0.85, flexShrink: 1 },
  slotBannerBtn: {
    backgroundColor: COLORS.deepOnyx,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexShrink: 0,
  },
  slotBannerBtnText: { color: COLORS.actionYellow, fontWeight: '900', fontSize: 11, letterSpacing: 0.5 },
  section: { fontWeight: '900', letterSpacing: 2, fontSize: 12, color: INK },
  reward: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.deepOnyx, borderRadius: 8, padding: 8 },
  rewardText: { flex: 1, flexShrink: 1, fontWeight: '900', color: COLORS.actionYellow, fontSize: 14 },
  bountyDoneBox: { alignSelf: 'stretch', gap: 6 },
  bountyDoneCard: { backgroundColor: COLORS.deepOnyx, borderRadius: 8, padding: 8, gap: 6 },
  bountyDoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  bountyCoinTag: { fontWeight: '900', color: '#FDE68A', fontSize: 12, flexShrink: 0, fontVariant: ['tabular-nums'] },
  bountyRewardPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  bountyWeaponPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.actionYellow,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    maxWidth: '100%',
  },
  bountyWeaponPillText: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', color: INK },
  bountyEvoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#6D28D9',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    maxWidth: '100%',
  },
  bountyEvoPillText: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', color: '#F3E8FF' },
  newBountiesBanner: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.tealSurface,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  newBountiesTitle: { flexShrink: 1, fontSize: 12, fontWeight: '900', color: COLORS.canvasWhite },
  newBountiesSub: { flexShrink: 1, fontSize: 10.5, fontWeight: '700', color: '#CCFBF1' },
  bountyHookBox: { alignSelf: 'stretch', backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 10, paddingVertical: 8, gap: 5 },
  bountyHookHeader: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5, color: INK, opacity: 0.7 },
  bountyHookRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  bountyHookName: { flex: 1, flexShrink: 1, fontSize: 12, fontWeight: '800', color: INK },
  bountyHookFrac: { fontSize: 12, fontWeight: '900', color: TONE.upside, fontVariant: ['tabular-nums'], flexShrink: 0 },
  biomeOpen: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: INK, borderRadius: 8, padding: 10 },
  biomeOpenText: { flex: 1, flexShrink: 1, color: COLORS.canvasWhite, fontWeight: '800' },
  bossClear: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', backgroundColor: COLORS.actionYellow, borderRadius: 10, borderWidth: 2, borderColor: INK, padding: 10 },
  bossClearTitle: { fontWeight: '900', fontSize: 13, letterSpacing: 1, color: INK, flexShrink: 1 },
  bossClearSub: { fontSize: 12, fontWeight: '700', color: INK, flexShrink: 1 },
  endingBtn: { alignSelf: 'flex-start', marginTop: 4, backgroundColor: COLORS.deepOnyx, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 5 },
  endingBtnText: { color: COLORS.actionYellow, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  pathFound: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.deepOnyx, borderRadius: 8, padding: 10 },
  pathFoundTitle: { color: COLORS.actionYellow, fontWeight: '900', letterSpacing: 2, fontSize: 11 },
  pathFoundText: { color: COLORS.canvasWhite, fontWeight: '700', fontSize: 13 },
  shards: { fontSize: 12, fontWeight: '800', color: '#E9DFD2', opacity: 0.9, marginTop: -2, fontVariant: ['tabular-nums'] },
  heroScoreBlock: { alignSelf: 'stretch', gap: 5, marginTop: 3 },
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
  footerRow: { flexDirection: 'row', gap: 7, alignSelf: 'stretch', maxWidth: 440, width: '100%' },
  nextBtn: { alignSelf: 'stretch', maxWidth: 440, width: '100%', flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: COLORS.actionYellow, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, borderRadius: 11, paddingVertical: 6.5, paddingHorizontal: 10 },
  nextFoe: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  nextLabel: { flexShrink: 1, fontWeight: '900', fontSize: 14.5, letterSpacing: 0.4, color: INK, textTransform: 'uppercase' },
  nextSub: { flexShrink: 1, fontSize: 11.5, fontWeight: '700', color: INK, opacity: 0.85 },
});

export default LevelResults;
