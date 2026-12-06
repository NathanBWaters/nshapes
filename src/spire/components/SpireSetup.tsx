/**
 * Starfall Summit — Run Launch, Ascension & Daily Climb Hub.
 *
 * Lets the player resume an active climb, choose between Standard Climb (pick any
 * Fighter, tune Ascension 0..20, inspect Career Stats, or share/roll a
 * deterministic seed) and Daily Climb (today's UTC deterministic seed, featured
 * climber, rotating Daily Mutator spotlight, and streak tracking).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { copyToClipboard } from '@/utils/clipboard';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import { COLORS } from '@/utils/colors';
import type { CharacterName } from '@/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import {
  buildSummitShareUrl,
  getDailySummitConfig,
  normalizeDateKey,
  type SummitDailyMutatorId,
} from '@/adventure/dailySeed';
import { randomSeed } from '@/adventure/engine/rng';
import { sfx } from '@/audio';
import { FighterPassivesList } from '@/adventure/components/SharedCards';
import { Btn, Eyebrow, Heart, INK, PopIn, TONE } from '@/adventure/components/ui';
import { MAX_ASCENSION } from '../data/ascensions';
import { dailyMutatorModifiers } from '../data/dailyModifiers';
import { formatAscensionDescription } from '../data/displayCopy';
import { STARTER_KITS } from '../data/encounters';
import { SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { MAX_SUMMIT_WEAPONS, type CreateSpireRunOptions } from '../engine/runState';
import type { SpireMeta, SpireRun } from '../types';
import {
  SpireCrossfadeSwap,
  SpireLightweightBreath,
  SpireStatPop,
  SpireTactilePressable,
} from './SpireMotion';
import { SpireFighterPicker } from './SpireFighterPicker';
import SpireCoopLobby, { type SpireCoopLobbyProps } from './SpireCoopLobby';
import LevelLeaderboardPreview from '@/social/components/LevelLeaderboardPreview';
import {
  summitDailyLeaderboardScope,
  summitStandardLeaderboardScope,
  type SocialAudience,
  type SocialLeaderboardEntry,
  type SocialMetric,
} from '@/social/protocol';

export interface SpireSetupProps {
  activeRun: SpireRun | null;
  meta: SpireMeta;
  initialTab?: 'standard' | 'daily';
  initialSeed?: number;
  initialFighter?: CharacterName;
  initialAscension?: number;
  initialDailyDate?: string;
  initialCoopCode?: string;
  coopLobbyProps?: SpireCoopLobbyProps;
  socialServerBaseUrl?: string | null;
  onOpenLeaderboard?: (
    scope: string,
    view?: SocialAudience,
    metric?: SocialMetric,
    options?: { lockScope?: boolean },
  ) => void;
  onWatchReplayId?: (replayId: string) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
  onStartNew: (
    fighter: CharacterName,
    ascension: number,
    seed: number,
    options?: CreateSpireRunOptions
  ) => void;
  onResume: () => void;
  onAbandonActive: () => void;
  onExit: () => void;
}

const SpireSetup: React.FC<SpireSetupProps> = ({
  activeRun,
  meta,
  initialTab = 'standard',
  initialSeed,
  initialFighter,
  initialAscension,
  initialDailyDate,
  initialCoopCode,
  coopLobbyProps,
  socialServerBaseUrl,
  onOpenLeaderboard,
  onWatchReplayId,
  onChallengeEntry,
  onStartNew,
  onResume,
  onAbandonActive,
  onExit,
}) => {
  const insets = useSafeAreaInsets();
  const [climbMode, setClimbMode] = useState<'solo' | 'coop'>(() =>
    initialCoopCode ? 'coop' : 'solo'
  );
  const [tab, setTab] = useState<'standard' | 'daily'>(initialTab);
  const [fighter, setFighter] = useState<CharacterName>(
    initialFighter ?? activeRun?.fighter ?? 'Orange Tabby'
  );
  const [ascension, setAscension] = useState<number>(() => {
    if (typeof initialAscension === 'number' && Number.isFinite(initialAscension)) {
      return Math.max(0, Math.min(MAX_ASCENSION, Math.floor(initialAscension)));
    }
    return Math.min(meta.highestAscensionUnlocked, MAX_ASCENSION);
  });
  const [seed, setSeed] = useState<number>(() =>
    typeof initialSeed === 'number' && initialSeed > 0 ? initialSeed : randomSeed()
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);

  const hasSharedLaunch = Boolean(
    initialSeed || initialFighter || initialAscension !== undefined || initialDailyDate
  );
  const [showSeedTools, setShowSeedTools] = useState(hasSharedLaunch);

  useEffect(() => {
    if (initialCoopCode) setClimbMode('coop');
  }, [initialCoopCode]);

  useEffect(() => {
    setConfirmAbandon(false);
  }, [activeRun?.id]);

  useEffect(() => {
    if (!confirmAbandon) return;
    const timer = setTimeout(() => setConfirmAbandon(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmAbandon]);

  useEffect(() => {
    setCopiedLink(false);
  }, [seed, fighter, ascension]);

  const dailyDate = useMemo(() => normalizeDateKey(initialDailyDate), [initialDailyDate]);
  const dailyConfig = useMemo(() => getDailySummitConfig(dailyDate), [dailyDate]);
  const dailyMod = useMemo(() => dailyMutatorModifiers(dailyConfig.mutator.id), [dailyConfig.mutator.id]);
  const dailyClearedToday = Boolean(meta.completedDailyDates?.includes(dailyConfig.dateKey));
  const dailyBestToday = meta.dailyBestRatings?.[dailyConfig.dateKey] ?? 0;

  const displayedFighter = tab === 'daily' ? dailyConfig.fighter : fighter;
  const kit = STARTER_KITS[displayedFighter];
  const dailyStartHearts = Math.max(3, kit.maxHearts + dailyMod.maxHeartsDelta);
  const dailyStartCoins = Math.max(20, kit.startingCoins + dailyMod.startingCoinsDelta);
  const w1 = getArmoryWeapon(kit.starterWeapon, { [kit.starterWeapon]: { level: 2, tuning: {} } });

  const maxSelectableAsc = Math.max(
    1,
    meta.highestAscensionUnlocked,
    typeof initialAscension === 'number' ? Math.min(MAX_ASCENSION, initialAscension) : 0
  );

  const handleCopySeedLink = async () => {
    const url = buildSummitShareUrl({ seed, fighter, ascension });
    await copyToClipboard(url);
    sfx('click');
    setCopiedLink(true);
  };

  const startDailyClimb = () => {
    sfx('confirm');
    const dailyOpts: { dateKey: string; mutatorId: SummitDailyMutatorId } = {
      dateKey: dailyConfig.dateKey,
      mutatorId: dailyConfig.mutator.id,
    };
    onStartNew(dailyConfig.fighter, dailyConfig.ascension, dailyConfig.seed, {
      daily: dailyOpts,
    });
  };

  const setupScrollRef = useRef<ScrollView | null>(null);
  const showSetupHelp = climbMode === 'solo' && tab === 'standard';
  const spotlight = useAutoSpotlight({
    tourId: 'spire_setup_intro',
    speaker: fighter,
    enabled: showSetupHelp && !activeRun,
    delayMs: 340,
    dismissWhenDisabled: !showSetupHelp,
  });

  const selectSoloStandard = () => {
    if (climbMode === 'solo' && tab === 'standard') return;
    sfx('click');
    setClimbMode('solo');
    setTab('standard');
  };

  const selectDaily = () => {
    if (climbMode === 'solo' && tab === 'daily') return;
    sfx('click');
    setClimbMode('solo');
    setTab('daily');
  };

  const selectCoop = () => {
    if (climbMode === 'coop') return;
    sfx('click');
    setClimbMode('coop');
    if (!coopLobbyProps?.roomCode) {
      coopLobbyProps?.onSelectFighter(fighter);
    }
  };

  const isSoloStandard = climbMode === 'solo' && tab === 'standard';
  const isDaily = climbMode === 'solo' && tab === 'daily';
  const isCoop = climbMode === 'coop';

  return (
    <View style={[st.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]} testID="spire-setup">
      <View style={st.topBar}>
        <SpireTactilePressable
          testID="spire-setup-back"
          small
          onPress={() => { sfx('click'); spotlight?.dismissTransient(); onExit(); }}
          style={st.backBtn}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityLabel="Back to main menu"
        >
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </SpireTactilePressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.headerTitle} numberOfLines={1}>STARFALL SUMMIT</Text>
        </View>
        {onOpenLeaderboard ? (
          <SpireTactilePressable
            testID="spire-setup-leaderboard-btn"
            small
            onPress={() => {
              sfx('click');
              onOpenLeaderboard(
                tab === 'daily'
                  ? summitDailyLeaderboardScope(dailyConfig.dateKey)
                  : summitStandardLeaderboardScope(),
                undefined,
                undefined,
                { lockScope: true },
              );
            }}
            style={st.trophyPillBtn}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel="Open Starfall Summit Leaderboard"
          >
            <Icon name="lorc/trophy" size={14} color={TONE.coin} noShadow />
            <Text style={st.trophyText}>Ranks</Text>
          </SpireTactilePressable>
        ) : (
          <View style={st.trophyPill}>
            <Icon name="lorc/trophy" size={14} color={TONE.coin} noShadow />
            <Text style={st.trophyText}>{meta.victories}</Text>
          </View>
        )}
      </View>

      <ScrollView ref={setupScrollRef} contentContainerStyle={st.body}>
        {/* Unified 3-Way Segmented Mode Toggle: Solo | Daily | Co-Op */}
        <View style={st.partyToggleRow} testID="spire-party-toggle">
          <Pressable
            testID="spire-tab-standard"
            onPress={selectSoloStandard}
            style={st.segmentWrap}
          >
            <SpireTactilePressable
              testID="spire-mode-solo"
              small
              accessibilityRole="button"
              accessibilityState={{ selected: isSoloStandard }}
              onPress={selectSoloStandard}
              style={[st.partyBtn, isSoloStandard && st.partyBtnActive]}
            >
              <Icon name="lorc/mountaintop" size={14} color={isSoloStandard ? INK : TONE.onDusk} noShadow />
              <Text style={[st.partyText, isSoloStandard && st.partyTextActive]} numberOfLines={1}>Solo</Text>
            </SpireTactilePressable>
          </Pressable>
          <SpireTactilePressable
            testID="spire-tab-daily"
            small
            accessibilityRole="button"
            accessibilityState={{ selected: isDaily }}
            onPress={selectDaily}
            style={[st.partyBtn, isDaily && st.partyBtnActive]}
          >
            <Icon name="lorc/rainbow-star" size={14} color={isDaily ? INK : COLORS.actionYellow} noShadow />
            <Text style={[st.partyText, isDaily && st.partyTextActive]} numberOfLines={1}>Daily</Text>
            {dailyClearedToday && (
              <View style={st.clearedDot}>
                <Text style={st.clearedDotText}>✓</Text>
              </View>
            )}
          </SpireTactilePressable>
          <SpireTactilePressable
            testID="spire-mode-coop"
            small
            accessibilityRole="button"
            accessibilityState={{ selected: isCoop }}
            onPress={selectCoop}
            style={[st.partyBtn, isCoop && st.partyBtnCoopActive]}
          >
            <Icon name="lorc/two-shadows" size={14} color={isCoop ? COLORS.canvasWhite : COLORS.actionYellow} noShadow />
            <Text style={[st.partyText, isCoop && st.partyTextCoopActive]} numberOfLines={1}>Co-Op</Text>
          </SpireTactilePressable>
        </View>

        {climbMode === 'coop' ? (
          <SpireCoopLobby
            roomCode={coopLobbyProps?.roomCode ?? null}
            connectionState={coopLobbyProps?.connectionState ?? 'idle'}
            errorMessage={coopLobbyProps?.errorMessage}
            isHost={coopLobbyProps?.isHost ?? false}
            localPlayer={coopLobbyProps?.localPlayer ?? null}
            allyPlayer={coopLobbyProps?.allyPlayer ?? null}
            allyPlayers={coopLobbyProps?.allyPlayers}
            selectedFighter={coopLobbyProps?.selectedFighter ?? fighter}
            fighterWins={coopLobbyProps?.fighterWins ?? meta.fighterWins}
            ascension={coopLobbyProps?.ascension ?? ascension}
            maxSelectableAsc={coopLobbyProps?.maxSelectableAsc ?? maxSelectableAsc}
            initialCoopCode={coopLobbyProps?.initialCoopCode ?? initialCoopCode}
            coopServer={coopLobbyProps?.coopServer}
            canStartClimb={coopLobbyProps?.canStartClimb ?? false}
            onSelectFighter={next => {
              setFighter(next);
              coopLobbyProps?.onSelectFighter(next);
            }}
            onChangeAscension={next => {
              setAscension(next);
              coopLobbyProps?.onChangeAscension?.(next);
            }}
            onCreateRoom={coopLobbyProps?.onCreateRoom ?? (() => {})}
            onJoinRoom={coopLobbyProps?.onJoinRoom ?? (() => {})}
            onLeaveRoom={coopLobbyProps?.onLeaveRoom ?? (() => {})}
            onToggleReady={coopLobbyProps?.onToggleReady ?? (() => {})}
            onStartClimb={coopLobbyProps?.onStartClimb ?? (() => {})}
          />
        ) : (
        <>
        {/* Shared Seed Deep-Link Banner */}
        {hasSharedLaunch && (
          <View style={st.sharedBanner} testID="spire-shared-banner">
            <Icon name="delapouite/sparkles" size={15} color={COLORS.deepOnyx} noShadow />
            <Text style={st.sharedBannerText}>
              {tab === 'daily'
                ? `Loaded Daily Summit · ${dailyConfig.dateKey}`
                : `Shared Seed #${seed}${initialFighter ? ` · ${initialFighter}` : ''}${initialAscension ? ` · Ascension ${initialAscension}` : ''}`}
            </Text>
          </View>
        )}

        {/* Resume Active Climb Banner */}
        {activeRun && activeRun.phase !== 'defeat' && activeRun.phase !== 'victory' && (
          <PopIn style={st.resumeCard}>
            <View style={st.resumeHead}>
              <SpireLightweightBreath keySeed={`resume-${activeRun.fighter}`} size={44}>
                <FighterAvatar character={activeRun.fighter} size={44} health={activeRun.hearts} maxHealth={activeRun.maxHearts} animate={false} framed />
              </SpireLightweightBreath>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Eyebrow
                  text={activeRun.isDaily ? `DAILY CLIMB · ${activeRun.dailyDate}` : 'CLIMB IN PROGRESS'}
                  color={COLORS.actionYellow}
                />
                <Text style={st.resumeTitle} numberOfLines={1}>
                  {activeRun.fighter} · {activeRun.endless ? `Endless Act ${activeRun.act}` : `Act ${activeRun.act}`} · Floor {activeRun.floor}
                </Text>
                <Text style={st.resumeSub}>
                  ♥ {activeRun.hearts}/{activeRun.maxHearts} · {activeRun.coins}¢ · {activeRun.weapons.length}/{MAX_SUMMIT_WEAPONS} weapons · Asc {activeRun.ascension}
                </Text>
              </View>
            </View>
            {confirmAbandon ? (
              <View style={st.resumeBtns} testID="spire-abandon-confirm-row">
                <Btn
                  testID="spire-abandon-cancel"
                  small
                  variant="secondary"
                  label="Cancel"
                  onPress={() => { sfx('click'); setConfirmAbandon(false); }}
                />
                <Btn
                  testID="spire-abandon-run"
                  small
                  variant="dark"
                  label="Confirm Abandon?"
                  onPress={() => {
                    sfx('back');
                    setConfirmAbandon(false);
                    onAbandonActive();
                  }}
                  style={st.confirmDangerBtn}
                />
              </View>
            ) : (
              <View style={st.resumeBtns}>
                <Btn testID="spire-resume-run" label="Resume Climb" icon="lorc/mountaintop" onPress={onResume} style={{ flex: 1 }} />
                <Btn
                  testID="spire-abandon-run"
                  small
                  variant="secondary"
                  label="Abandon"
                  onPress={() => { sfx('click'); setConfirmAbandon(true); }}
                />
              </View>
            )}
          </PopIn>
        )}

        <SpireCrossfadeSwap swapKey={tab}>
          {tab === 'standard' ? (
            <View style={{ gap: 12 }}>
              {/* Unified Fighter Selection & Live Starter Kit Stats */}
              <SpireFighterPicker
                selectedFighter={fighter}
                onSelectFighter={next => {
                  sfx('click');
                  setFighter(next);
                }}
                fighterWins={meta.fighterWins}
                testIdPrefix="spire-fighter"
                kitTestID="spire-starter-kit"
                title="CHOOSE YOUR CLIMBER"
                showSummitBonus
                gridWrapper={grid => (
                  <SpotlightTarget id="spire:setup-fighters" scrollRef={setupScrollRef}>
                    {grid}
                  </SpotlightTarget>
                )}
              />

              {/* Compact Ascension Selector */}
              <View style={st.ascCard}>
                <View style={st.ascRow}>
                  <SpireTactilePressable
                    testID="spire-asc-down"
                    small
                    disabled={ascension <= 0}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    onPress={() => { sfx('click'); setAscension(a => Math.max(0, a - 1)); }}
                    style={[st.stepBtn, ascension <= 0 && { opacity: 0.35 }]}
                    accessibilityLabel="Decrease ascension level"
                  >
                    <Text style={st.stepText}>−</Text>
                  </SpireTactilePressable>
                  <View style={{ flex: 1, alignItems: 'center', minWidth: 0 }}>
                    <SpireStatPop value={ascension}>
                      <Text testID="spire-asc-value" style={st.ascTitle}>
                        ASCENSION {ascension}
                      </Text>
                    </SpireStatPop>
                    <Text style={st.ascUnlockHint} numberOfLines={1}>
                      Unlocked up to A{maxSelectableAsc} · Tiers stack
                    </Text>
                  </View>
                  <SpireTactilePressable
                    testID="spire-asc-up"
                    small
                    disabled={ascension >= maxSelectableAsc}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    onPress={() => { sfx('click'); setAscension(a => Math.min(maxSelectableAsc, a + 1)); }}
                    style={[st.stepBtn, ascension >= maxSelectableAsc && { opacity: 0.35 }]}
                    accessibilityLabel="Increase ascension level"
                  >
                    <Text style={st.stepText}>+</Text>
                  </SpireTactilePressable>
                </View>
                <SpireCrossfadeSwap swapKey={ascension}>
                  <View style={st.ascDescWrap}>
                    <Text style={st.ascDesc}>
                      {ascension > 0 ? `A${ascension}: ${formatAscensionDescription(ascension)}` : formatAscensionDescription(0)}
                    </Text>
                    {ascension > 1 && (
                      <Text style={st.ascStackNote} testID="spire-asc-stack-note">
                        Ascensions 1–{ascension} all stack together.
                      </Text>
                    )}
                  </View>
                </SpireCrossfadeSwap>
              </View>

              {/* Career Stats & Seed */}
              <View style={st.statsStrip}>
                <StatBox label="RUNS" value={String(meta.totalRuns)} />
                <StatBox label="WINS" value={String(meta.victories)} />
                <StatBox label="BEST FLOOR" value={String(meta.bestFloor)} />
                <StatBox
                  label="TOP RATING"
                  value={(meta.bestSummitRating ?? 0) > 0 ? (meta.bestSummitRating ?? 0).toLocaleString() : '—'}
                />
              </View>

              <View style={st.seedWrap}>
                <SpireTactilePressable
                  testID="spire-seed-toggle"
                  small
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showSeedTools }}
                  onPress={() => { sfx('click'); setShowSeedTools(v => !v); }}
                  style={st.seedToggle}
                >
                  <Text style={st.seedToggleText}>
                    Seed &amp; Share {showSeedTools ? '▴' : '▾'}
                  </Text>
                </SpireTactilePressable>
                {showSeedTools && (
                  <View style={st.seedRow}>
                    <SpireStatPop value={seed}>
                      <Text style={st.seedText}>Run Seed: #{seed}</Text>
                    </SpireStatPop>
                    <View style={st.seedActions}>
                      <SpireTactilePressable
                        testID="spire-copy-seed-link"
                        small
                        onPress={handleCopySeedLink}
                        style={st.rerollSeedBtn}
                      >
                        <Icon name="lorc/scroll-unfurled" size={13} color={INK} noShadow />
                        <Text style={st.rerollSeedText}>{copiedLink ? 'Link Copied ✓' : 'Share Seed'}</Text>
                      </SpireTactilePressable>
                      <SpireTactilePressable
                        testID="spire-reroll-seed"
                        small
                        onPress={() => { sfx('click'); setSeed(randomSeed()); }}
                        style={st.rerollSeedBtn}
                      >
                        <Icon name="lorc/cycle" size={13} color={INK} noShadow />
                        <Text style={st.rerollSeedText}>New Seed</Text>
                      </SpireTactilePressable>
                    </View>
                  </View>
                )}
              </View>
            </View>
          ) : (
            /* DAILY CLIMB TAB */
            <View style={st.dailyStack} testID="spire-daily-panel">
              <View style={st.dailyHeroCard}>
                <View style={st.dailyTopRow}>
                  <View style={st.dailyDateBadge}>
                    <Text style={st.dailyDateText}>{dailyConfig.dateKey}</Text>
                  </View>
                  <Text style={[st.dailyStatusText, dailyClearedToday && st.dailyStatusTextCleared]}>
                    {dailyClearedToday ? 'CLEARED TODAY ✓' : `Seed #${dailyConfig.seed} · A0`}
                  </Text>
                </View>

                <Text style={st.dailyHeadline}>Same Cards for Everyone Today</Text>

                {/* Daily Mutator Spotlight */}
                <View
                  style={st.mutatorBox}
                  testID="spire-daily-mutator"
                >
                  <View style={[st.mutatorIcon, { backgroundColor: `${dailyConfig.mutator.accentColor}1A` }]}>
                    <Icon name={dailyConfig.mutator.icon} size={22} color={dailyConfig.mutator.accentColor} noShadow />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={st.mutatorEyebrow}>TODAY&apos;S MUTATOR</Text>
                    <Text style={st.mutatorName}>{dailyConfig.mutator.name}</Text>
                    <Text style={st.mutatorDesc}>{dailyConfig.mutator.description}</Text>
                  </View>
                </View>

                {/* Daily Fighter Showcase */}
                <View style={st.dailyFighterBox}>
                  <FighterAvatar character={dailyConfig.fighter} size={44} mood="anticipation" framed />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={st.kitTop}>
                      <Text style={st.kitTitle} numberOfLines={1}>{dailyConfig.fighter}</Text>
                      <View style={st.kitStats} testID="spire-daily-fighter-stats">
                        <Heart size={12} />
                        <Text style={st.kitStatText}>{dailyStartHearts}</Text>
                        <Icon name="lorc/crown-coin" size={12} color={TONE.coinBright} noShadow />
                        <Text style={st.kitStatText}>{dailyStartCoins}¢</Text>
                      </View>
                    </View>
                    <Text style={st.kitBlurb} numberOfLines={2}>{kit.tagline}</Text>
                  </View>
                </View>

                <FighterPassivesList fighter={dailyConfig.fighter} compact style={st.dailyFlatSection} />

                {w1 ? (
                  <View style={st.starterChip}>
                    <WeaponAvatar weapon={w1} size={26} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={st.starterName} numberOfLines={1}>{w1.name}</Text>
                      <Text style={st.starterDesc} numberOfLines={2}>{w1.shortDescription}</Text>
                    </View>
                  </View>
                ) : null}

                {/* Daily Streak & Records */}
                <View style={st.statsStrip}>
                  <StatBox label="STREAK" value={String(meta.dailyStreak ?? 0)} />
                  <StatBox label="BEST" value={String(meta.bestDailyStreak ?? 0)} />
                  <StatBox label="CLEARS" value={String(meta.completedDailyDates?.length ?? 0)} />
                  <StatBox
                    label="TODAY"
                    value={dailyBestToday > 0 ? dailyBestToday.toLocaleString() : '—'}
                  />
                </View>
              </View>
            </View>
          )}
        </SpireCrossfadeSwap>

        {/* Inline Starfall Summit High Scores right before launching a climb */}
        {onOpenLeaderboard && (
          <LevelLeaderboardPreview
            dark
            scope={
              tab === 'daily'
                ? summitDailyLeaderboardScope(dailyConfig.dateKey)
                : summitStandardLeaderboardScope()
            }
            title={tab === 'daily' ? `DAILY HIGH SCORES · ${dailyConfig.dateKey}` : 'SUMMIT HIGH SCORES'}
            serverBaseUrl={socialServerBaseUrl}
            onOpenFullLeaderboard={(scope, view, metric) =>
              onOpenLeaderboard(scope, view, metric, { lockScope: true })
            }
            onWatchReplayId={onWatchReplayId}
            onChallengeEntry={onChallengeEntry}
            testID="spire-setup-leaderboard-card"
          />
        )}
        </>
        )}
      </ScrollView>

      {climbMode === 'solo' && (
        <View style={[st.footer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          {tab === 'daily' ? (
            <Btn
              testID="spire-start-daily"
              label={dailyClearedToday ? "Replay Today's Daily Climb" : 'Begin Daily Climb'}
              icon="lorc/rainbow-star"
              onPress={startDailyClimb}
            />
          ) : (
            <SpotlightTarget id="spire:setup-start">
              <Btn
                testID="spire-start-climb"
                label={activeRun && activeRun.phase !== 'defeat' && activeRun.phase !== 'victory' ? 'Start Fresh Climb' : 'Begin Summit Climb'}
                icon="lorc/mountaintop"
                onPress={() => {
                  sfx('confirm');
                  spotlight?.notifyTargetActivated('spire:setup-start');
                  onStartNew(fighter, ascension, seed);
                }}
              />
            </SpotlightTarget>
          )}
        </View>
      )}
    </View>
  );
};

const StatBox: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={st.statBox}>
    <Text style={st.statVal}>{value}</Text>
    <Text style={st.statLabel}>{label}</Text>
  </View>
);

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#2B2118' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: COLORS.canvasWhite,
    borderBottomWidth: 2,
    borderBottomColor: INK,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#C9C2B8',
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16, fontWeight: '900', color: INK, letterSpacing: 0.9 },
  trophyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  trophyPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.paperBeige,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#B8AEA2',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  trophyText: { fontSize: 12, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  body: { padding: 14, gap: 12, maxWidth: 540, width: '100%', alignSelf: 'center', paddingBottom: 24 },
  sharedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.actionYellow,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  sharedBannerText: { flex: 1, fontSize: 12, fontWeight: '900', color: INK },
  resumeCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 12,
    gap: 10,
  },
  resumeHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  resumeTitle: { fontSize: 15, fontWeight: '900', color: INK, marginTop: 2 },
  resumeSub: { fontSize: 12, fontWeight: '700', color: TONE.spent, fontVariant: ['tabular-nums'] },
  resumeBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  confirmDangerBtn: { flex: 1, backgroundColor: '#B91C1C', borderColor: '#7F1D1D' },
  partyToggleRow: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: '#201710',
    padding: 4,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#564739',
  },
  segmentWrap: { flex: 1 },
  partyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 6,
    minHeight: 36,
  },
  partyBtnActive: {
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
  },
  partyBtnCoopActive: {
    backgroundColor: '#0F766E',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
  },
  partyText: { flexShrink: 1, fontSize: 12, fontWeight: '900', color: TONE.onDusk, letterSpacing: 0.4 },
  partyTextActive: { color: INK },
  partyTextCoopActive: { color: COLORS.canvasWhite },
  clearedDot: {
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearedDotText: { fontSize: 9.5, fontWeight: '900', color: COLORS.canvasWhite },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: '#362A20',
    borderTopWidth: 2,
    borderTopColor: INK,
  },
  kitTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  kitTitle: { flexShrink: 1, fontSize: 16, fontWeight: '900', color: INK },
  kitStats: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  kitStatText: { fontSize: 12.5, fontWeight: '900', color: INK, marginRight: 4, fontVariant: ['tabular-nums'] },
  kitBlurb: { fontSize: 12, lineHeight: 16, color: INK, opacity: 0.82 },
  dailyFlatSection: { backgroundColor: COLORS.paperBeige, borderWidth: 0, borderRadius: 8 },
  starterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  starterName: { fontSize: 12.5, fontWeight: '900', color: INK },
  starterDesc: { fontSize: 11.5, color: INK, opacity: 0.8, lineHeight: 15 },
  ascCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 12,
    gap: 8,
  },
  ascRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 20, fontWeight: '900', color: INK, lineHeight: 22 },
  ascTitle: { fontSize: 15, fontWeight: '900', color: INK, letterSpacing: 0.8, fontVariant: ['tabular-nums'] },
  ascUnlockHint: { fontSize: 11, fontWeight: '700', color: TONE.spent, textAlign: 'center', fontVariant: ['tabular-nums'] },
  ascDescWrap: { backgroundColor: COLORS.paperBeige, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, gap: 2 },
  ascDesc: { fontSize: 12, fontWeight: '700', color: INK, textAlign: 'center' },
  ascStackNote: { fontSize: 11, fontWeight: '800', color: '#92400E', textAlign: 'center' },
  statsStrip: { flexDirection: 'row', gap: 6 },
  statBox: { flex: 1, backgroundColor: '#382C21', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', gap: 2 },
  statVal: { fontSize: 15, fontWeight: '900', color: COLORS.actionYellow, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 10.5, fontWeight: '800', color: TONE.onDusk, opacity: 0.82, letterSpacing: 0.5 },
  seedWrap: { gap: 6 },
  seedToggle: { alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#382C21' },
  seedToggleText: { fontSize: 11.5, fontWeight: '800', color: TONE.onDusk, opacity: 0.9 },
  seedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingHorizontal: 4 },
  seedText: { fontSize: 11.5, fontWeight: '700', color: TONE.onDusk, opacity: 0.88, fontVariant: ['tabular-nums'] },
  seedActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rerollSeedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  rerollSeedText: { fontSize: 11.5, fontWeight: '800', color: INK },
  dailyStack: { gap: 12 },
  dailyHeroCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 14,
    gap: 10,
  },
  dailyTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  dailyDateBadge: { backgroundColor: INK, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  dailyDateText: { fontSize: 11, fontWeight: '900', color: COLORS.actionYellow, fontVariant: ['tabular-nums'] },
  dailyStatusText: { fontSize: 11, fontWeight: '800', color: TONE.spent, fontVariant: ['tabular-nums'] },
  dailyStatusTextCleared: { color: '#0F766E', fontWeight: '900' },
  dailyHeadline: { fontSize: 17, fontWeight: '900', color: INK },
  mutatorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    padding: 10,
  },
  mutatorIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutatorEyebrow: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1, color: TONE.spent },
  mutatorName: { fontSize: 15, fontWeight: '900', color: INK },
  mutatorDesc: { fontSize: 12, fontWeight: '700', color: INK, opacity: 0.85, lineHeight: 16 },
  dailyFighterBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 10,
    padding: 10,
  },
});

export default SpireSetup;
