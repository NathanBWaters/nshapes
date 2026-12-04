/**
 * End-of-level screen: the card arrives whole, the stars fall in one by one and tick their goals,
 * then the coins count out; unlocks wait for their reveal.
 * The choreography lives in ResultsMotion.tsx (review: docs/motion/reviews/results-payout.md).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useColorblind } from '@/utils/cardColors';
import Icon from '@/components/Icon';
import { AnimatedInkCheck } from '@/components/InkStrokeDraw';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import { COLORS } from '@/utils/colors';
import { triggerRankSealHaptic, triggerStarStampHaptic } from '@/utils/haptics';
import { MS } from '@/utils/motion';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';
import { band, sfx } from '@/audio';
import type { LevelDef, RunState } from '../types';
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
import { COIN_TICK_MS, coinRollAmount, coinRollTicks, coinStartMs, FadeAt, FIGHTER_CHEER_LAG_MS, HeroCoinVault, missesShownMs, ResultsCard, ResultStars, revealPayoutMs, rowTurnMs, ScoreTilePop, sealLandMs, TickAt, TurnOver, VictorySeal, VictorySunburst } from './ResultsMotion';
import { buildAdventureShareUrl } from '../dailySeed';
import { SocialProfileStorage } from '@/social/profile';
import { buildAdventureSubmitRequest, extractPaceTrace } from '@/social/pace';
import { formatClearTime, type SubmitRunResponse } from '@/social/protocol';
import { shareRunResult } from '@/social/share';
import { captureHighlightVideo, isOnDeviceVideoCaptureSupported } from '@/social/videoCapture';
import RivalComparisonCard from '@/social/components/RivalComparisonCard';
import { Silhouette, UnlockableAvatar, describeRewardUnlocks, describeUnlock } from './rewards';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { buildDamageStory } from '../engine/damageStory';
import BattleDamageStory from './BattleDamageStory';
import FightReplay from './FightReplay';
import { resolveVictoryCallout } from '../victoryCallout';
import { formatBattleShort, formatVsFoe } from '../battleLabels';

interface Props {
  level: LevelDef;
  run: RunState;
  stars: number;
  result: ResultApplication;
  /** The best damage per minute on this level before this battle (null: it had not been fought) */
  bestDpm?: number | null;
  /** False until the unlock reveal has played, so rewards stay secret */
  unlocksRevealed: boolean;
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
}

const LevelResults: React.FC<Props> = ({
  level,
  run,
  stars,
  result,
  bestDpm = null,
  unlocksRevealed,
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
}) => {
  const insets = useSafeAreaInsets();
  const colorblind = useColorblind();
  const [replayOpen, setReplayOpen] = useState(false);
  const [skipAnim, setSkipAnim] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [savingVideo, setSavingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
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
  const revealedFirst = React.useRef(unlocksRevealed);
  useEffect(() => {
    if (reduced) {
      if (stars > 0) {
        band.cue('star', { amount: stars });
        void triggerStarStampHaptic(stars - 1);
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
  }, [stars]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalCoins = result.starCoins + result.coinsBanked + result.bountyCoins;
  const showBank = (result.save.coinsUnlocked || result.starCoins > 0) && totalCoins > 0;
  const coinsCount = showBank && !practice && !reduced;
  const rollAmount = coinRollAmount(totalCoins);
  const coinBreakdownText = useMemo(() => {
    const parts: string[] = [];
    if (result.granted.length > 0) {
      parts.push(result.granted.map(g => `${'★'.repeat(g.star)} +${g.reward.coins}`).join(' · '));
    }
    if (result.coinsBanked > 0) parts.push(`Drops +${result.coinsBanked}`);
    if (result.bountyCoins > 0) parts.push(`Bounties +${result.bountyCoins}`);
    return parts.join(' · ');
  }, [result.granted, result.coinsBanked, result.bountyCoins]);

  const clearMs = Math.max(100, Math.round(run.elapsedMs));
  const selfTrace = useMemo(() => extractPaceTrace(run), [run]);
  const selfProfile = useMemo(() => SocialProfileStorage.load(), []);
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
    const out = await shareRunResult({
      displayName: selfProfile?.displayName ?? 'Player',
      mode: 'adventure',
      replayId: socialResult?.replayId ?? null,
      fallbackUrl: buildAdventureShareUrl({ levelId: level.id, seed: run.rng }),
      stats: submitReq.stats,
      build: submitReq.build,
      serverBaseUrl: socialServerBaseUrl,
    });
    setShareNote(out.message);
  }, [level, run, result.save, stars, selfProfile?.displayName, socialResult?.replayId, socialServerBaseUrl]);

  const handleSaveVideo = useCallback(async () => {
    if (savingVideo) return;
    sfx('click');
    setSavingVideo(true);
    setVideoProgress(0);
    const submitReq = buildAdventureSubmitRequest({
      level,
      run,
      save: result.save,
      stars,
    });
    const out = await captureHighlightVideo({
      displayName: selfProfile?.displayName ?? 'Player',
      mode: 'adventure',
      replayId: socialResult?.replayId ?? null,
      stats: submitReq.stats,
      build: submitReq.build,
      paceTrace: selfTrace,
      onProgress: p => setVideoProgress(p),
    });
    setSavingVideo(false);
    setShareNote(out.message);
  }, [savingVideo, level, run, result.save, stars, selfProfile?.displayName, socialResult?.replayId, selfTrace]);

  const [cheer, setCheer] = useState(reduced || stars === 0);
  const firstRevealed = React.useRef(unlocksRevealed);
  useEffect(() => {
    if (cheer || coinsCount || !unlocksRevealed) return;
    const t = setTimeout(() => setCheer(true), firstRevealed.current ? starLandMs(stars - 1) + FIGHTER_CHEER_LAG_MS : revealPayoutMs(handoffRows));
    return () => clearTimeout(t);
  }, [unlocksRevealed]); // eslint-disable-line react-hooks/exhaustive-deps

  const rollTicks = coinRollTicks(rollAmount);
  const [paying, setPaying] = useState(false);
  const revealedAtStart = React.useRef(unlocksRevealed);
  useEffect(() => {
    if (!showBank || !unlocksRevealed || practice || reduced) return;
    const t = setTimeout(() => {
      band.cue('coinRoll', { amount: rollAmount });
      setPaying(true);
    }, revealedAtStart.current ? coinStartMs(stars) : revealPayoutMs(handoffRows));
    return () => clearTimeout(t);
  }, [unlocksRevealed]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const peakBase = Math.round(run.fightMetrics?.maxBaseDamage ?? 0);
  const damageStory = useMemo(() => buildDamageStory(run), [run]);
  const showDamageStory =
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

  return (
    <View style={[st.root, { backgroundColor: biome.colors.sky, paddingTop: insets.top + 6 }]}>
      <ScrollView contentContainerStyle={st.scroll}>
        <ResultsCard reduced={reduced} stampStars={won && !practice ? stars : 0} style={st.card}>
          {/* Ceremonial Dark-Onyx Victory Stage Header (tap anywhere to skip animation) */}
          <Pressable style={st.heroBand} onPress={() => { if (!skipAnim) setSkipAnim(true); }}>
            <View style={[st.heroBgClip, !won && st.heroBgDefeat]} pointerEvents="none">
              {won && !practice && <VictorySunburst stars={stars} reduced={reduced} />}
              <View style={[st.heroAccentBar, !won && st.heroAccentDefeat]} />
            </View>

            <View style={st.heroTopRow}>
              <View style={st.levelPill} testID="results-header-banner">
                <Text style={st.levelId} numberOfLines={1}>
                  {practice
                    ? 'PRACTICE RESULTS'
                    : `${formatBattleShort(level.id).toUpperCase()} RESULTS · ${formatVsFoe(run.foeName).toUpperCase()}`}
                </Text>
              </View>
            </View>

            <View style={st.matchupRow}>
              <View style={st.playerCol}>
                <View style={[st.championRing, won && !practice && st.championRingGold]}>
                  <FighterAvatar
                    testID="results-fighter-avatar"
                    character={run.fighter}
                    size={78}
                    health={resultFighterHealth}
                    maxHealth={resultFighterMaxHealth}
                    mood={won ? 'victory' : 'defeat'}
                    reaction={won && cheer ? { type: stars >= 3 ? 'ecstatic' : 'joy', id: 1 } : null}
                    framed
                    interactive
                  />
                </View>
                {rankSeal && (
                  <View style={st.playerSealWrap} testID="results-player-seal">
                    <VictorySeal
                      label={rankSeal.label}
                      accent={rankSeal.accent}
                      at={sealLandMs(stars)}
                      reduced={reduced}
                    />
                  </View>
                )}
              </View>
              <Text style={st.vsBadge}>VS</Text>
              <View style={st.foeWrap}>
                <View style={won && knockedOut && !practice ? st.foeBeaten : undefined}>
                  <EnemyAvatar
                    testID="results-enemy-avatar"
                    enemy={{ name: run.foeName, icon: run.foeIcon, tier: run.foe.tier }}
                    size={60}
                    hp={run.foeHp}
                    maxHp={run.foeMaxHp}
                    mood={practice ? 'idle' : won && knockedOut ? 'cornered' : won ? 'idle' : 'victory'}
                    reaction={!won ? { type: 'taunt', id: 1 } : null}
                    framed
                    interactive
                  />
                </View>
                {won && knockedOut && !practice && (
                  <View testID="results-ko-tag" style={st.koTag}>
                    <Text style={st.koTagText}>Knocked Out!</Text>
                  </View>
                )}
              </View>
            </View>

            <Text
              testID="results-title"
              style={[
                st.title,
                (practice || title.length > 13) && st.titleCompact,
                !won && st.titleDefeat,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {title}
            </Text>

            {!practice && <ResultStars stars={stars} size={65} reduced={reduced} darkSocket />}

            {!practice && (
              <FadeAt at={missesShownMs(stars)} reduced={reduced}>
                <Text style={st.shards} testID="results-shards">
                  {stars >= 3 ? 'All 3 Stars won!' : stars > 0 ? `${stars} of 3 Stars won` : 'No Stars this time'}
                </Text>
              </FadeAt>
            )}

            {/* Beat 2: Prominent Hero Coin Fountain & Vault directly in the victory showcase */}
            {showBank && (
              <View style={st.heroBankWrap} testID="results-bank">
                <HeroCoinVault
                  total={totalCoins}
                  stars={stars}
                  running={paying}
                  ticks={rollTicks}
                  reduced={reduced || practice}
                  breakdownText={coinBreakdownText}
                  onBell={() => setCheer(true)}
                />
              </View>
            )}

            {/* Beat 3: Competitive Score Strip (Damage / min · Time · Big Hit) + Share / Video / Leaderboard */}
            <View style={st.heroScoreBlock} testID="results-hero-score">
              <View style={st.heroScoreRow}>
                <ScoreTilePop delayMs={scoreRevealDelayMs} reduced={reduced} style={[st.heroScoreTile, newBest && st.heroScoreTileHot]}>
                  <View testID="results-dpm" style={{ alignItems: 'center' }}>
                    <Text style={st.heroScoreLbl}>Damage / min</Text>
                    <Text style={[st.heroScoreVal, newBest && st.heroScoreValHot]}>{dpm.toLocaleString('en-US')}</Text>
                    {newBest ? (
                      <Text style={st.heroScoreTag}>NEW BEST</Text>
                    ) : bestDpm !== null ? (
                      <Text style={st.heroScoreBest}>best {bestDpm}</Text>
                    ) : null}
                  </View>
                </ScoreTilePop>
                <ScoreTilePop delayMs={scoreRevealDelayMs + 56} reduced={reduced} style={st.heroScoreTile}>
                  <View testID="results-clear-time" style={{ alignItems: 'center' }}>
                    <Text style={st.heroScoreLbl}>TIME</Text>
                    <Text style={st.heroScoreVal}>{formatClearTime(clearMs)}</Text>
                    {run.timeLeft !== null && (
                      <Text testID="results-time-left" style={st.heroScoreBest}>
                        {formatRemainingTimeLeft(run.timeLeft)}
                      </Text>
                    )}
                  </View>
                </ScoreTilePop>
                <ScoreTilePop delayMs={scoreRevealDelayMs + 112} reduced={reduced} style={[st.heroScoreTile, run.biggestHit >= 25 && st.heroScoreTileHot]}>
                  <View testID="results-biggest-hit" style={{ alignItems: 'center' }}>
                    <Text style={st.heroScoreLbl}>BIG HIT</Text>
                    <Text style={[st.heroScoreVal, run.biggestHit >= 25 && st.heroScoreValHot]}>{run.biggestHit.toLocaleString('en-US')}</Text>
                  </View>
                </ScoreTilePop>
              </View>

              {!practice && (
                <>
                  <View style={st.heroSocialRow}>
                    <TouchableOpacity
                      testID="results-share-btn"
                      onPress={handleShareRun}
                      style={[st.heroActionPill, st.heroActionPillGold]}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                    >
                      <Icon name="lorc/star-swirl" size={13} color={INK} />
                      <Text style={st.heroActionText}>Share</Text>
                    </TouchableOpacity>
                    {canCaptureVideo && (
                      <TouchableOpacity
                        testID="results-save-video-btn"
                        onPress={handleSaveVideo}
                        disabled={savingVideo}
                        style={st.heroActionPill}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                      >
                        <Icon name="delapouite/sparkles" size={13} color="#FFFDF5" />
                        <Text style={st.heroActionTextLight}>
                          {savingVideo ? `Saving ${Math.round(videoProgress * 100)}%` : 'Save Clip'}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {onOpenLeaderboard && (
                      <TouchableOpacity
                        testID="results-leaderboard-btn"
                        onPress={() => { sfx('click'); onOpenLeaderboard(); }}
                        style={st.heroActionPill}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                      >
                        <Icon name="lorc/trophy" size={13} color="#FFE033" />
                        <Text style={st.heroActionTextLight}>
                          {socialResult?.ranks.friends.dpm ? `Friends #${socialResult.ranks.friends.dpm}` : 'Leaderboard'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {shareNote && (
                    <Text style={st.shareNote} testID="results-share-note">
                      {shareNote}
                    </Text>
                  )}
                </>
              )}
            </View>
          </Pressable>

          <View style={st.body}>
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

          {!practice && (
            <View style={st.breakdownBox} testID="results-star-breakdown">
              {explainStarBreakdown(level, run, stars).map(row => {
                const starLandAt = starLandMs(row.star - 1);
                const lands = row.earned && row.star <= stars ? starLandAt : missesShownMs(stars);
                return (
                  <View key={row.star} style={[st.breakdownRow, row.earned ? st.breakdownRowEarned : st.breakdownRowMissed]} testID={`results-star-row-${row.star}`}>
                    <View style={st.breakdownStarsWrap}>
                      <Text
                        style={[st.breakdownStars, row.earned ? st.breakdownStarsOn : st.breakdownStarsOff]}
                        numberOfLines={1}
                      >
                        {'★'.repeat(row.star)}
                      </Text>
                    </View>
                    <Text style={st.breakdownGoal} numberOfLines={2}>{row.goal}</Text>
                    <TickAt at={lands} reduced={reduced} style={st.breakdownBadgeWrap}>
                      <View style={[st.breakdownBadge, row.earned ? st.breakdownBadgeOk : st.breakdownBadgeMiss]}>
                        {row.earned ? (
                          <View style={st.breakdownBadgeCheckRow}>
                            <AnimatedInkCheck
                              testID={`results-star-check-${row.star}`}
                              size={13}
                              color="#0F766E"
                              strokeWidth={3}
                              delayMs={row.star <= stars ? starLandAt : missesShownMs(stars)}
                              durationMs={MS.quick}
                              reduced={reduced}
                            />
                            <Text style={[st.breakdownBadgeText, st.breakdownBadgeTextOk]}>
                              {row.reason}
                            </Text>
                          </View>
                        ) : (
                          <Text style={[st.breakdownBadgeText, st.breakdownBadgeTextMiss]}>
                            {`✗ ${row.reason}`}
                          </Text>
                        )}
                      </View>
                    </TickAt>
                  </View>
                );
              })}
            </View>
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
          {(showNumbers || practice || run.evolutionsTriggered > 0 || run.weaponEvolutions.length > 0) && (
            <View style={st.statsRow}>
              {showNumbers && <Stat testID="results-total-damage" icon="lorc/crossed-swords" label="Total dmg" value={`${run.totalDamage}`} />}
              {(showNumbers || practice) && <Stat testID="results-sets" icon="lorc/checked-shield" label="Matches" value={`${run.matches}`} />}
              {(showNumbers || practice) && <Stat testID="results-mistakes" icon="lorc/cross-mark" label="Mistakes" value={`${run.mistakes}`} />}
              {peakBase > 0 && (showNumbers || practice) && (
                <Stat testID="results-peak-base" icon="lorc/fist" label="Base hit" value={`${peakBase}`} hot={peakBase >= 20} />
              )}
              {practice && run.matches > 0 && (
                <Stat testID="results-per-set" icon="lorc/target-dummy" label="Per Set" value={`${Math.round(run.totalDamage / run.matches)}`} />
              )}
              {(run.evolutionsTriggered > 0 || run.weaponEvolutions.length > 0) && (
                <Stat
                  testID="results-evolutions"
                  icon="lorc/crystal-shine"
                  label="Evos"
                  value={`${run.evolutionsTriggered}`}
                  hot={run.evolutionsTriggered >= 2}
                />
              )}
            </View>
          )}

          {showDamageStory && (
            <BattleDamageStory
              story={damageStory}
              weaponBuilds={run.weaponBuilds}
              equippedEvolutions={run.equippedEvolutions}
              unlockedEvolutionIds={result.save.unlockedWeaponEvolutions}
              startDelayMs={storyStartDelayMs}
              active={unlocksRevealed}
              reduced={reduced}
            />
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
              label="What happened? See the fight"
              variant="secondary"
              icon="lorc/magnifying-glass"
              small
              onPress={() => { onReplayOpened?.(); setReplayOpen(true); }}
              style={{ alignSelf: 'stretch' }}
            />
          )}

          {onRateFun && (practice || mainIndexOf(level) >= mainIndexOf(getLevel('1-4'))) && (
            <RoundFunPrompt rating={funRating} tags={funTags} onChange={onRateFun} testIDPrefix="results-fun" />
          )}

          </View>
        </ResultsCard>
      </ScrollView>

      <View style={[st.footer, { paddingBottom: Math.max(insets.bottom, 12) }]} testID="results-actions">
        {canGoOn && nextLevel && nextFoe ? (
          <TouchableOpacity testID="results-next" onPress={onNext} activeOpacity={0.85} style={st.nextBtn} accessibilityRole="button" accessibilityLabel={`Next: ${formatBattleShort(nextLevel.id)}, ${formatVsFoe(nextFoe.name)}`}>
            <View style={st.nextFoe}>
              <EnemyAvatar enemy={nextFoe} size={40} mood="menacing" lightweight />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.nextLabel} numberOfLines={2}>
                NEXT: {formatBattleShort(nextLevel.id)} · {formatVsFoe(nextFoe.name)}
              </Text>
              <Text style={st.nextSub} numberOfLines={1}>
                {nextIsNew ? `New: ${getMechanic(nextLevel.introduces).title}` : `Tap to start ${formatBattleShort(nextLevel.id)}`}
              </Text>
            </View>
            <Icon name="lorc/crossed-swords" size={20} color={INK} />
          </TouchableOpacity>
        ) : (
          <Btn testID="results-retry" label={practice ? 'Practice again' : won ? 'Play again' : 'Try again'} onPress={onRetry} />
        )}
        <View style={st.footerRow}>
          {canGoOn && (
            <Btn testID="results-retry" small label={stars >= 3 ? 'Replay' : 'Retry'} variant="secondary" onPress={onRetry} style={{ flex: 1 }} />
          )}
          <Btn testID="results-map" small label="Map" variant="secondary" icon="lorc/field" onPress={onMap} style={{ flex: 1 }} />
          <Btn testID="results-camp" small label="Camp" variant="secondary" icon="lorc/campfire" onPress={() => onCamp()} style={{ flex: 1 }} />
        </View>
      </View>
      {replayOpen && <FightReplay run={run} save={result.save} visible onClose={() => setReplayOpen(false)} />}
    </View>
  );
};

const Stat: React.FC<{ icon: React.ComponentProps<typeof Icon>['name']; label: string; value: string; testID?: string; hot?: boolean; note?: string; onPress?: () => void }> = ({ icon, label, value, testID, hot, note, onPress }) => {
  const inner = (
    <>
      <Icon name={icon} size={18} color={INK} />
      <Text style={st.statValue}>{value}</Text>
      <Text style={st.statLabel}>{label}</Text>
      {note && <Text style={st.statNote}>{note}</Text>}
    </>
  );
  if (onPress) {
    return (
      <TouchableOpacity style={[st.stat, hot && { backgroundColor: COLORS.actionYellow }]} testID={testID} onPress={onPress} activeOpacity={0.75} accessibilityRole="button">
        {inner}
      </TouchableOpacity>
    );
  }
  return (
    <View style={[st.stat, hot && { backgroundColor: COLORS.actionYellow }]} testID={testID}>
      {inner}
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 6 },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 18,
    borderWidth: 3,
    borderBottomWidth: 7,
    borderColor: INK,
    alignItems: 'stretch',
    overflow: 'visible',
  },
  heroBand: {
    position: 'relative',
    paddingTop: 9,
    paddingBottom: 9,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 4,
    overflow: 'visible',
  },
  heroBgClip: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#1C1917',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    overflow: 'hidden',
  },
  heroBgDefeat: { backgroundColor: '#25191A' },
  heroAccentBar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: '#F5B800' },
  heroAccentDefeat: { backgroundColor: COLORS.impactRed },
  heroTopRow: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minWidth: 0 },
  levelPill: {
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: 'rgba(255, 253, 245, 0.14)',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 184, 0, 0.6)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 3.5,
  },
  levelId: { fontWeight: '900', letterSpacing: 1.2, fontSize: 11.5, color: '#FFF7E0', flexShrink: 1, fontVariant: ['tabular-nums'] },
  matchupRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 4 },
  playerCol: { alignItems: 'center', gap: 5 },
  playerSealWrap: { marginTop: -2 },
  championRing: { borderRadius: 18, padding: 3, borderWidth: 2, borderColor: 'rgba(255, 253, 245, 0.25)' },
  championRingGold: { borderColor: '#F5B800', backgroundColor: 'rgba(255, 222, 0, 0.12)' },
  vsBadge: { fontWeight: '900', fontSize: 12, letterSpacing: 1.5, color: '#D6CFC5', opacity: 0.8 },
  foeWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  foeBeaten: { opacity: 0.72, transform: [{ rotate: '6deg' }] },
  koTag: {
    position: 'absolute',
    bottom: -7,
    alignSelf: 'center',
    backgroundColor: COLORS.impactRed,
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    transform: [{ rotate: '-4deg' }],
  },
  koTagText: { color: COLORS.canvasWhite, fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  title: {
    fontWeight: '900',
    fontSize: 28,
    letterSpacing: 2.2,
    color: COLORS.actionYellow,
    textShadowColor: '#0B0908',
    textShadowRadius: 3,
    textAlign: 'center',
    marginTop: 0,
  },
  titleCompact: { fontSize: 22, letterSpacing: 1.5 },
  titleDefeat: { color: '#FF7B73' },
  body: { paddingHorizontal: 12, paddingVertical: 9, alignItems: 'center', gap: 7 },
  sub: { textAlign: 'center', color: INK, fontSize: 14 },
  breakdownBox: { alignSelf: 'stretch', gap: 4, backgroundColor: '#FAF7F0', borderRadius: 10, borderWidth: 1.5, borderColor: INK, padding: 7 },
  breakdownRow: { flexDirection: 'row', alignItems: 'center', minWidth: 0, gap: 6, paddingVertical: 2.5, paddingHorizontal: 6, borderRadius: 6 },
  breakdownRowEarned: { backgroundColor: '#FFFFFF' },
  breakdownRowMissed: { backgroundColor: '#F5F0E6', opacity: 0.92 },
  breakdownStarsWrap: { minWidth: 56, flexShrink: 0 },
  breakdownStars: { fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  breakdownStarsOn: { color: '#E0A800' },
  breakdownStarsOff: { color: '#B8B0A4' },
  breakdownGoal: { flex: 1, fontSize: 12, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
  breakdownBadgeWrap: { flexShrink: 1, maxWidth: '52%' },
  breakdownBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  breakdownBadgeCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  breakdownBadgeOk: { backgroundColor: '#D4F4EE' },
  breakdownBadgeMiss: { backgroundColor: '#FFE8E5' },
  breakdownBadgeText: { fontSize: 11, fontWeight: '900', flexShrink: 1, fontVariant: ['tabular-nums'] },
  breakdownBadgeTextOk: { color: '#0F766E' },
  breakdownBadgeTextMiss: { color: '#B91C1C' },
  statsRow: { flexDirection: 'row', gap: 6, alignSelf: 'stretch' },
  stat: { flex: 1, alignItems: 'center', backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 1.5, borderColor: INK, paddingVertical: 5 },
  statValue: { fontWeight: '900', fontSize: 17, color: INK, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 10.5, fontWeight: '700', color: INK, opacity: 0.72 },
  statNote: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5, color: INK, opacity: 0.75 },
  bank: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: TONE.coinPale, borderRadius: 8, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 10, paddingVertical: 6 },
  bankLabel: { fontWeight: '900', color: INK },
  bankLine: { fontSize: 12, color: INK, opacity: 0.8, fontVariant: ['tabular-nums'] },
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
  heroBankWrap: { alignSelf: 'stretch', marginTop: 2 },
  heroScoreBlock: { alignSelf: 'stretch', gap: 6, marginTop: 4 },
  heroScoreRow: { flexDirection: 'row', gap: 6, alignSelf: 'stretch' },
  heroScoreTile: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 253, 245, 0.1)',
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 253, 245, 0.22)',
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  heroScoreTileHot: {
    backgroundColor: 'rgba(245, 184, 0, 0.18)',
    borderColor: '#F5B800',
  },
  heroScoreLbl: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.9, color: '#D6CFC5' },
  heroScoreVal: { fontSize: 15, fontWeight: '900', color: '#FFFDF5', fontVariant: ['tabular-nums'] },
  heroScoreValHot: { color: '#FFE033' },
  heroScoreTag: { fontSize: 8, fontWeight: '900', color: '#FFE033', letterSpacing: 0.6 },
  heroScoreBest: { fontSize: 8, fontWeight: '800', color: '#D6CFC5', opacity: 0.85, fontVariant: ['tabular-nums'] },
  heroSocialRow: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
  heroActionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6.5,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 253, 245, 0.35)',
    backgroundColor: 'rgba(255, 253, 245, 0.12)',
  },
  heroActionPillGold: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  heroActionText: { fontSize: 11.5, fontWeight: '900', color: INK },
  heroActionTextLight: { fontSize: 11, fontWeight: '900', color: '#FFFDF5', fontVariant: ['tabular-nums'] },
  shareNote: { fontSize: 11, fontWeight: '800', color: '#A7F3D0', textAlign: 'center' },
  footer: { backgroundColor: COLORS.canvasWhite, borderTopWidth: 2, borderTopColor: INK, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12, gap: 8, alignItems: 'center' },
  footerRow: { flexDirection: 'row', gap: 8, alignSelf: 'stretch', maxWidth: 440, width: '100%' },
  nextBtn: { alignSelf: 'stretch', maxWidth: 440, width: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.actionYellow, borderWidth: 2, borderBottomWidth: 5, borderColor: INK, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 10 },
  nextFoe: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  nextLabel: { flexShrink: 1, fontWeight: '900', fontSize: 16, letterSpacing: 0.5, color: INK, textTransform: 'uppercase' },
  nextSub: { flexShrink: 1, fontSize: 12, fontWeight: '700', color: INK },
});

export default LevelResults;
