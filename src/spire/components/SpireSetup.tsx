/**
 * Starfall Summit — Run Launch, Ascension, Daily Climb & Co-Op Lobby Hub.
 */
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import { copyToClipboard } from '@/utils/clipboard';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperRibbon, PaperSticker, PaperSurface, PaperTextureLayer, StitchedButton, TornBanner, WashiTape } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_METRICS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { EASE, IDLE_LOOP, MS } from '@/utils/motion';
import type { CharacterName } from '@/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { buildSummitShareUrl, getDailySummitConfig, normalizeDateKey, type SummitDailyMutatorId } from '@/adventure/dailySeed';
import { randomSeed } from '@/adventure/engine/rng';
import { sfx } from '@/audio';
import { FighterPassivesList } from '@/adventure/components/SharedCards';
import { Eyebrow } from '@/adventure/components/ui';
import { MAX_ASCENSION } from '../data/ascensions';
import { dailyMutatorModifiers } from '../data/dailyModifiers';
import { formatAscensionDescription } from '../data/displayCopy';
import { STARTER_KITS } from '../data/encounters';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { MAX_SUMMIT_WEAPONS, type CreateSpireRunOptions } from '../engine/runState';
import type { SpireMeta, SpireRun } from '../types';
import { SPIRE_MOTION_INSTANT, SpireCrossfadeSwap, SpireInlineDrawer, SpireLightweightBreath, SpireStatPop, SpireTactilePressable } from './SpireMotion';
import { SpireFighterPicker } from './SpireFighterPicker';
import SpireCoopLobby, { type SpireCoopLobbyProps } from './SpireCoopLobby';
import { SpireFolderTabs, isSvgEl, spireUiStyles, type SpireFolderTabItem } from './spireUi';
import {
  summitDailyLeaderboardScope,
  summitStandardLeaderboardScope,
  type SocialAudience,
  type SocialLeaderboardEntry,
  type SocialMetric,
} from '@/social/protocol';

const HAS_SVG_FADE = isSvgEl(Svg) && isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop) && isSvgEl(Rect);

type ModeTabKey = 'standard' | 'daily' | 'coop';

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
  onStartNew: (fighter: CharacterName, ascension: number, seed: number, options?: CreateSpireRunOptions) => void;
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
  onOpenLeaderboard,
  onStartNew,
  onResume,
  onAbandonActive,
  onExit,
}) => {
  const insets = useSafeAreaInsets();
  const rawFadeId = useId();
  const scrollFadeGradId = `spire-setup-fade-${rawFadeId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const isNarrow = viewportWidth < 360;
  const isShortLandscape = viewportHeight > 0 && viewportHeight < 500;
  const isWideDesktop = viewportWidth >= 768 && !isShortLandscape;
  const useCompactTiles = isShortLandscape || (isWideDesktop && viewportHeight > 0 && viewportHeight <= 820);
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();

  const starOpacity = useSharedValue(0.92);
  const starScale = useSharedValue(1);
  useEffect(() => {
    if (!appActive || reducedMotion || SPIRE_MOTION_INSTANT) {
      cancelAnimation(starOpacity);
      cancelAnimation(starScale);
      starOpacity.value = 0.92;
      starScale.value = 1;
      return;
    }
    // Crisp starlight shimmer on Setup arrival within `IDLE_LOOP.uiAmbientScaleMax`, then rests at 0 idle RAFs.
    starOpacity.value = withSequence(
      withTiming(0.62, { duration: MS.panel + MS.quick, easing: EASE.drift }),
      withTiming(1, { duration: MS.hero, easing: EASE.drift }),
    );
    starScale.value = withSequence(
      withTiming(1 + IDLE_LOOP.uiAmbientScaleMax, { duration: MS.hero, easing: EASE.drift }),
      withTiming(1, { duration: MS.hero, easing: EASE.drift }),
    );
    return () => {
      cancelAnimation(starOpacity);
      cancelAnimation(starScale);
    };
  }, [appActive, reducedMotion, starOpacity, starScale]);

  const starTwinkleStyle = useAnimatedStyle(() => ({
    opacity: starOpacity.value,
    transform: [{ scale: starScale.value }],
  }));

  const [climbMode, setClimbMode] = useState<'solo' | 'coop'>(() =>
    initialCoopCode || coopLobbyProps?.roomCode || coopLobbyProps?.errorMessage ? 'coop' : 'solo',
  );
  const [tab, setTab] = useState<'standard' | 'daily'>(initialTab);
  const [fighter, setFighter] = useState<CharacterName>(initialFighter ?? activeRun?.fighter ?? 'Orange Tabby');
  const [ascension, setAscension] = useState<number>(() =>
    typeof initialAscension === 'number' && Number.isFinite(initialAscension)
      ? Math.max(0, Math.min(MAX_ASCENSION, Math.floor(initialAscension)))
      : Math.min(meta.highestAscensionUnlocked, MAX_ASCENSION),
  );
  const [seed, setSeed] = useState<number>(() =>
    typeof initialSeed === 'number' && initialSeed > 0 ? initialSeed : randomSeed(),
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [confirmStartKind, setConfirmStartKind] = useState<'standard' | 'daily' | null>(null);
  const hasSharedLaunch = Boolean(initialSeed || initialFighter || initialAscension !== undefined || initialDailyDate);
  const [showSeedTools, setShowSeedTools] = useState(hasSharedLaunch);

  useEffect(() => {
    if (initialCoopCode || coopLobbyProps?.roomCode || coopLobbyProps?.errorMessage) {
      setClimbMode('coop');
    }
  }, [initialCoopCode, coopLobbyProps?.roomCode, coopLobbyProps?.errorMessage]);
  useEffect(() => { setConfirmAbandon(false); setConfirmStartKind(null); }, [activeRun?.id, tab, climbMode]);
  useEffect(() => {
    if (!confirmAbandon) return;
    const timer = setTimeout(() => setConfirmAbandon(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmAbandon]);
  useEffect(() => {
    if (!confirmStartKind) return;
    const timer = setTimeout(() => setConfirmStartKind(null), 4000);
    return () => clearTimeout(timer);
  }, [confirmStartKind]);
  useEffect(() => { setCopiedLink(false); }, [seed, fighter, ascension]);

  const dailyDate = useMemo(() => normalizeDateKey(initialDailyDate), [initialDailyDate]);
  const dailyConfig = useMemo(() => getDailySummitConfig(dailyDate), [dailyDate]);
  const dailyMod = useMemo(() => dailyMutatorModifiers(dailyConfig.mutator.id), [dailyConfig.mutator.id]);
  const dailyClearedToday = Boolean(meta.completedDailyDates?.includes(dailyConfig.dateKey));
  const dailyBestToday = meta.dailyBestRatings?.[dailyConfig.dateKey] ?? 0;

  const displayedFighter = tab === 'daily' ? dailyConfig.fighter : fighter;
  const kit = STARTER_KITS[displayedFighter];
  const dailyStartHearts = Math.max(3, kit.maxHearts + dailyMod.maxHeartsDelta);
  const dailyStartCoins = Math.max(20, kit.startingCoins + dailyMod.startingCoinsDelta);
  const w1 = useMemo(
    () => getArmoryWeapon(kit.starterWeapon, { [kit.starterWeapon]: { level: 2, tuning: {} } }),
    [kit.starterWeapon],
  );
  const handleSelectSoloFighter = useCallback((next: CharacterName) => { sfx('click'); setFighter(next); }, []);
  const maxSelectableAsc = Math.max(
    0,
    meta.highestAscensionUnlocked,
    typeof initialAscension === 'number' ? Math.min(MAX_ASCENSION, initialAscension) : 0,
  );

  const handleCopySeedLink = async () => {
    await copyToClipboard(buildSummitShareUrl({ seed, fighter, ascension }));
    sfx('click');
    setCopiedLink(true);
  };

  const startDailyClimb = () => {
    sfx('confirm');
    const dailyOpts: { dateKey: string; mutatorId: SummitDailyMutatorId } = {
      dateKey: dailyConfig.dateKey,
      mutatorId: dailyConfig.mutator.id,
    };
    onStartNew(dailyConfig.fighter, dailyConfig.ascension, dailyConfig.seed, { daily: dailyOpts });
  };

  const setupScrollRef = useRef<ScrollView | null>(null);
  const showSetupHelp = climbMode === 'solo' && tab === 'standard';
  const spotlight = useAutoSpotlight({
    tourId: 'spire_setup_intro',
    speaker: fighter,
    enabled: showSetupHelp && !activeRun && !initialCoopCode && !hasSharedLaunch,
    delayMs: 450,
    dismissWhenDisabled: true,
    dismissOnUnmount: true,
  });

  const activeModeKey: ModeTabKey = climbMode === 'coop' ? 'coop' : tab;
  const hasLiveActiveRun = Boolean(activeRun && activeRun.phase !== 'defeat' && activeRun.phase !== 'victory');
  const lastLiveRunRef = useRef<SpireRun | null>(hasLiveActiveRun ? activeRun : null);
  if (hasLiveActiveRun && activeRun) lastLiveRunRef.current = activeRun;
  const displayActiveRun = hasLiveActiveRun && activeRun ? activeRun : lastLiveRunRef.current;

  const handleSelectMode = (nextKey: ModeTabKey) => {
    if (nextKey === activeModeKey) return;
    sfx('click');
    if (nextKey === 'coop') {
      setClimbMode('coop');
      if (!coopLobbyProps?.roomCode) coopLobbyProps?.onSelectFighter(fighter);
    } else {
      if (climbMode === 'coop' && coopLobbyProps?.roomCode) {
        coopLobbyProps.onLeaveRoom();
      }
      if (climbMode === 'coop' && coopLobbyProps?.errorMessage) {
        coopLobbyProps.onClearError?.();
      }
      setClimbMode('solo');
      setTab(nextKey);
    }
  };

  const modeTabs = useMemo<readonly SpireFolderTabItem<ModeTabKey>[]>(
    () => [
      { id: 'standard', label: 'Solo', icon: 'mountain-comet', accessibilityLabel: 'Solo Climb', testID: 'spire-mode-solo' },
      { id: 'daily', label: 'Daily', icon: 'sparkles', badge: dailyClearedToday ? '✓' : undefined, accessibilityLabel: dailyClearedToday ? 'Daily Climb, completed today' : 'Daily Climb', testID: 'spire-tab-daily' },
      { id: 'coop', label: 'Co-Op', icon: 'people', accessibilityLabel: 'Co-Op Climb', testID: 'spire-mode-coop' },
    ],
    [dailyClearedToday],
  );

  const ascStepperBlock = (
    <View style={[st.ascBarCard, !isNarrow && st.ascBarCardFlex]}>
      <NineSlicePlate source={NB3_SUMMIT_ASSETS.ascCard} slice={NB3_SUMMIT_SLICES.ascCard.slice} edgeWidth={NB3_SUMMIT_SLICES.ascCard.edgeWidth} style={spireUiStyles.plateFill} />
      <View style={st.ascBarInner}>
        <SpireTactilePressable
          testID="spire-asc-down"
          small
          disabled={ascension <= 0}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          onPress={() => { sfx('click'); setAscension(a => Math.max(0, a - 1)); }}
          style={[st.stepBtn, ascension <= 0 && st.stepBtnDisabled]}
          accessibilityLabel="Decrease ascension level"
        >
          <Text style={st.stepText}>−</Text>
        </SpireTactilePressable>
        <View style={st.ascBarMid}>
          <SpireStatPop value={ascension}>
            <Text testID="spire-asc-value" style={st.ascTitle} numberOfLines={1}>ASCENSION {ascension}</Text>
          </SpireStatPop>
          <Text style={st.ascUnlockHint} numberOfLines={1}>
            {maxSelectableAsc <= 0 ? 'A0 Standard · Win to unlock A1' : maxSelectableAsc === 1 ? 'A0 Standard · A1 Unlocked' : `Unlocked A${maxSelectableAsc} · Stacks`}
          </Text>
        </View>
        <SpireTactilePressable
          testID="spire-asc-up"
          small
          disabled={ascension >= maxSelectableAsc}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          onPress={() => { sfx('click'); setAscension(a => Math.min(maxSelectableAsc, a + 1)); }}
          style={[st.stepBtn, ascension >= maxSelectableAsc && st.stepBtnDisabled]}
          accessibilityLabel="Increase ascension level"
        >
          <Text style={st.stepText}>+</Text>
        </SpireTactilePressable>
      </View>
    </View>
  );

  return (
    <View
      style={[spireUiStyles.rootWalnut, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}
      testID="spire-setup"
    >
      <NineSlicePlate source={NB3_SUMMIT_ASSETS.hubBg} slice={NB3_SUMMIT_SLICES.hubBg.slice} edgeWidth={NB3_SUMMIT_SLICES.hubBg.edgeWidth} style={spireUiStyles.plateFill} />

      <View pointerEvents="none" style={st.mountainArtWrap}>
        <View style={st.mountainInnerConstrain}>
          <Animated.View style={[st.starsLayerWrap, starTwinkleStyle]}>
            <Image source={NB3_SUMMIT_ASSETS.hubStars} resizeMode="contain" accessibilityIgnoresInvertColors style={spireUiStyles.fullImg} />
          </Animated.View>
          <View style={st.mountainsLayerWrap}>
            <Image source={NB3_SUMMIT_ASSETS.hubMountains} resizeMode="contain" accessibilityIgnoresInvertColors style={spireUiStyles.fullImg} />
          </View>
        </View>
      </View>

      <View style={[st.topBar, isShortLandscape && st.topBarLandscape]}>
        <SpireTactilePressable
          testID="spire-setup-back"
          small
          onPress={() => { sfx('click'); spotlight?.dismissTransient(); onExit(); }}
          style={spireUiStyles.roundPaperBtn}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityLabel="Back to main menu"
        >
          <PaperTextureLayer tone="cream" opacity={0.48} borderRadius={18} />
          <View pointerEvents="none" style={spireUiStyles.roundPaperStitch} />
          <View accessibilityLabel="icon-ui/back-arrow"><CraftIcon name="back-arrow" size={18} /></View>
        </SpireTactilePressable>

        <View style={st.titleCluster} accessible accessibilityRole="header" accessibilityLabel="STARFALL SUMMIT">
          <Text style={st.srOnlyTitle} pointerEvents="none">STARFALL SUMMIT</Text>
          <View style={[st.hubTitleWrap, (isNarrow || isShortLandscape) && st.hubTitleWrapNarrow]}>
            <Image source={NB3_SUMMIT_ASSETS.hubTitle} resizeMode="contain" accessibilityIgnoresInvertColors style={spireUiStyles.fullImg} />
          </View>
        </View>

        <View style={st.topRightRow}>
          {showSetupHelp && <SpotlightHelpButton tourId="spire_setup_intro" compact testID="spire-setup-help-btn" />}
          {onOpenLeaderboard ? (
            <SpireTactilePressable
              testID="spire-setup-leaderboard-btn"
              small
              onPress={() => {
                sfx('click');
                onOpenLeaderboard(
                  tab === 'daily' ? summitDailyLeaderboardScope(dailyConfig.dateKey) : summitStandardLeaderboardScope(),
                  undefined,
                  undefined,
                  { lockScope: true },
                );
              }}
              style={st.ranksBtn}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={tab === 'daily' ? 'Open Daily Starfall Summit Leaderboard' : 'Open Starfall Summit Leaderboard'}
            >
              <NineSlicePlate source={NB3_SUMMIT_ASSETS.ranksGold} slice={NB3_SUMMIT_SLICES.ranksGold.slice} edgeWidth={NB3_SUMMIT_SLICES.ranksGold.edgeWidth} style={spireUiStyles.plateFill} />
              <CraftIcon name="trophy" size={16} />
              <Text style={st.ranksText} numberOfLines={1}>Ranks</Text>
            </SpireTactilePressable>
          ) : (
            <View style={st.trophyPill}>
              <CraftIcon name="trophy" size={15} />
              <Text style={st.trophyText}>{meta.victories}</Text>
            </View>
          )}
        </View>
      </View>

      <SpireFolderTabs
        tabs={modeTabs}
        activeId={activeModeKey}
        compact={isShortLandscape}
        layout={isShortLandscape || isWideDesktop ? 'inline' : 'stacked'}
        testID="spire-party-toggle"
        showShelfRule
        containerStyle={st.tabsShelfWrap}
        innerStyle={st.tabsInnerConstrain}
        onSelect={handleSelectMode}
      />

      <View style={st.scrollHost}>
        <ScrollView ref={setupScrollRef} style={spireUiStyles.flexOne} contentContainerStyle={[st.body, isShortLandscape && st.bodyLandscape]}>
          <SpireCrossfadeSwap swapKey={activeModeKey} fast>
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
                onSelectFighter={next => { setFighter(next); coopLobbyProps?.onSelectFighter(next); }}
                onChangeAscension={next => { setAscension(next); coopLobbyProps?.onChangeAscension?.(next); }}
                onCreateRoom={coopLobbyProps?.onCreateRoom ?? (() => {})}
                onJoinRoom={coopLobbyProps?.onJoinRoom ?? (() => {})}
                onLeaveRoom={coopLobbyProps?.onLeaveRoom ?? (() => {})}
                onKickPlayer={coopLobbyProps?.onKickPlayer}
                onToggleReady={coopLobbyProps?.onToggleReady ?? (() => {})}
                onStartClimb={coopLobbyProps?.onStartClimb ?? (() => {})}
              />
            ) : (
              <>
                {hasSharedLaunch && (
                  <TornBanner
                    testID="spire-shared-banner"
                    tone="gold"
                    tape="cream"
                    tapePosition="sides"
                    craftIcon="sparkles"
                    craftIconSize={18}
                    text={
                      tab === 'daily'
                        ? `Loaded Daily Summit · ${dailyConfig.dateKey}`
                        : `Shared Seed #${seed}${initialFighter ? ` · ${initialFighter}` : ''}${initialAscension ? ` · Ascension ${initialAscension}` : ''}`
                    }
                    textStyle={st.sharedBannerText}
                  />
                )}

                <SpireInlineDrawer visible={hasLiveActiveRun && Boolean(displayActiveRun)}>
                  {displayActiveRun && (
                    <PaperSurface tone="cream" stitched elevation="md" radius={14} borderColor={PAPER.goldDark} contentStyle={st.resumeCardContent}>
                      <View style={st.resumeHead}>
                        <SpireLightweightBreath keySeed={`resume-${displayActiveRun.fighter}`} size={44}>
                          <PaperSticker borderPx={2}>
                            <FighterAvatar character={displayActiveRun.fighter} size={44} health={displayActiveRun.hearts} maxHealth={displayActiveRun.maxHearts} animate={false} lightweight framed />
                          </PaperSticker>
                        </SpireLightweightBreath>
                        <View style={spireUiStyles.flexMinZero}>
                          <Eyebrow text={displayActiveRun.isDaily ? `DAILY CLIMB · ${displayActiveRun.dailyDate}` : 'CLIMB IN PROGRESS'} color={PAPER.goldEdge} />
                          <Text style={st.resumeTitle} numberOfLines={1}>
                            {displayActiveRun.fighter} · {displayActiveRun.endless ? `Endless Act ${displayActiveRun.act}` : `Act ${displayActiveRun.act}`} · {displayActiveRun.floor <= 0 ? 'Start' : `Floor ${displayActiveRun.floor}`}
                          </Text>
                          <Text style={st.resumeSub}>
                            ♥ {displayActiveRun.hearts}/{displayActiveRun.maxHearts} · {displayActiveRun.coins.toLocaleString('en-US')} coins · {displayActiveRun.weapons.length}/{MAX_SUMMIT_WEAPONS} weapons · Asc {displayActiveRun.ascension}
                          </Text>
                        </View>
                      </View>
                      <SpireCrossfadeSwap swapKey={confirmAbandon ? 'confirm' : 'idle'} fast>
                        {confirmAbandon ? (
                          <View style={st.resumeBtns} testID="spire-abandon-confirm-row">
                            <StitchedButton testID="spire-abandon-cancel" size="sm" variant="cream" label="Cancel" onPress={() => { sfx('click'); setConfirmAbandon(false); }} />
                            <StitchedButton
                              testID="spire-abandon-run"
                              size="sm"
                              variant="crimson"
                              label="Confirm Abandon?"
                              onPress={() => { sfx('back'); setConfirmAbandon(false); onAbandonActive(); }}
                              style={spireUiStyles.flexOne}
                              fullWidth
                            />
                          </View>
                        ) : (
                          <View style={st.resumeBtns}>
                            <StitchedButton testID="spire-resume-run" size="md" variant="gold" label="Resume Climb" craftIcon="mountain-comet" onPress={onResume} style={spireUiStyles.flexOne} fullWidth />
                            <StitchedButton testID="spire-abandon-run" size="sm" variant="cream" label="Abandon" onPress={() => { sfx('click'); setConfirmAbandon(true); }} />
                          </View>
                        )}
                      </SpireCrossfadeSwap>
                    </PaperSurface>
                  )}
                </SpireInlineDrawer>

                {tab === 'standard' ? (
                  <View style={st.standardStack}>
                    <SpireFighterPicker
                      selectedFighter={fighter}
                      onSelectFighter={handleSelectSoloFighter}
                      fighterWins={meta.fighterWins}
                      testIdPrefix="spire-fighter"
                      kitTestID="spire-starter-kit"
                      title="CHOOSE YOUR CLIMBER"
                      compactTiles={useCompactTiles}
                      gridWrapper={grid => (
                        <SpotlightTarget id="spire:setup-fighters" scrollRef={setupScrollRef}>
                          {grid}
                        </SpotlightTarget>
                      )}
                      showSummitBonus
                    />

                    <SpireCrossfadeSwap swapKey={ascension}>
                      <PaperSurface tone="walnut" stitched stitchColor="rgba(215, 190, 150, 0.34)" elevation="none" radius={11} borderColor={PAPER.walnutBorder} contentStyle={st.ascDescWrap}>
                        <Text style={st.ascDesc}>
                          {ascension > 0 ? `A${ascension}: ${formatAscensionDescription(ascension)}` : formatAscensionDescription(0)}
                        </Text>
                        {ascension > 1 && (
                          <Text style={st.ascStackNote} testID="spire-asc-stack-note">Ascensions 1–{ascension} all stack together.</Text>
                        )}
                      </PaperSurface>
                    </SpireCrossfadeSwap>

                    <View style={st.statsStrip}>
                      <StatBox label="RUNS" value={String(meta.totalRuns)} />
                      <StatBox label="WINS" value={String(meta.victories)} />
                      <StatBox label="BEST FLOOR" value={String(meta.bestFloor)} />
                      <StatBox label="TOP RATING" value={(meta.bestSummitRating ?? 0) > 0 ? (meta.bestSummitRating ?? 0).toLocaleString() : '—'} />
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
                        <Text style={st.seedToggleText}>Seed &amp; Share {showSeedTools ? '▴' : '▾'}</Text>
                      </SpireTactilePressable>
                      <SpireInlineDrawer visible={showSeedTools}>
                        <View style={st.seedRow}>
                          <SpireStatPop value={seed}><Text style={st.seedText}>Run Seed: #{seed}</Text></SpireStatPop>
                          <View style={st.seedActions}>
                            <StitchedButton testID="spire-copy-seed-link" size="sm" variant="cream" craftIcon="copy" label={copiedLink ? 'Link Copied ✓' : 'Share Seed'} onPress={handleCopySeedLink} />
                            <StitchedButton testID="spire-reroll-seed" size="sm" variant="kraft" craftIcon="recycle" label="New Seed" onPress={() => { sfx('click'); setSeed(randomSeed()); }} />
                          </View>
                        </View>
                      </SpireInlineDrawer>
                    </View>
                  </View>
                ) : (
                  <View style={st.dailyStack} testID="spire-daily-panel">
                    <View style={st.dailySheetHost}>
                      <WashiTape variant="gold" angle={-32} width={46} height={15} style={st.dailyTapeL} />
                      <WashiTape variant="gold" angle={32} width={46} height={15} style={st.dailyTapeR} />
                      <PaperSurface tone="cream" stitched elevation="md" radius={14} borderColor="#D6C4A4" contentStyle={st.dailyHeroCard}>
                        <View style={st.dailyTopRow}>
                          <PaperRibbon label={dailyConfig.dateKey} tone="navy" notches="right" size="xs" />
                          <Text style={[st.dailyStatusText, dailyClearedToday && st.dailyStatusTextCleared]}>
                            {dailyClearedToday ? 'CLEARED TODAY ✓' : `Seed #${dailyConfig.seed} · A0`}
                          </Text>
                        </View>
                        <Text style={st.dailyHeadline}>Same Cards for Everyone Today</Text>

                        <View style={st.mutatorBox} testID="spire-daily-mutator">
                          <View style={[st.mutatorIcon, { backgroundColor: `${dailyConfig.mutator.accentColor}1E` }]}>
                            <Icon name={dailyConfig.mutator.icon} size={22} color={dailyConfig.mutator.accentColor} noShadow />
                          </View>
                          <View style={st.mutatorCopy}>
                            <Text style={st.mutatorEyebrow}>TODAY&apos;S MUTATOR</Text>
                            <Text style={st.mutatorName}>{dailyConfig.mutator.name}</Text>
                            <Text style={st.mutatorDesc}>{dailyConfig.mutator.description}</Text>
                          </View>
                        </View>

                        <View style={st.dailyFighterBox}>
                          <PaperSticker borderPx={2}>
                            <FighterAvatar character={dailyConfig.fighter} size={44} mood="anticipation" animate={false} lightweight framed />
                          </PaperSticker>
                          <View style={st.mutatorCopy}>
                            <View style={st.kitTop}>
                              <Text style={st.kitTitle} numberOfLines={1}>{dailyConfig.fighter}</Text>
                              <View style={st.kitStats} testID="spire-daily-fighter-stats">
                                <CraftIcon name="heart" size={14} />
                                <Text style={st.kitStatText}>{dailyStartHearts}</Text>
                                <CraftIcon name="coin" size={14} />
                                <Text style={st.kitStatText}>{dailyStartCoins.toLocaleString('en-US')}</Text>
                              </View>
                            </View>
                            <Text style={st.kitBlurb}>{kit.tagline}</Text>
                          </View>
                        </View>

                        <FighterPassivesList fighter={dailyConfig.fighter} compact style={st.dailyFlatSection} />

                        {w1 && (
                          <View style={st.starterChip}>
                            <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={{ top: 10, right: 10, bottom: 11, left: 10 }} />
                            <WeaponArtIcon weaponId={w1.id} fallbackIcon={w1.icon} size={34} testID={`spire-daily-starter-art-${w1.id}`} />
                            <View style={spireUiStyles.flexMinZero}>
                              <Text style={st.starterName} numberOfLines={1}>{w1.name}</Text>
                              <Text style={st.starterDesc} numberOfLines={2}>{w1.shortDescription}</Text>
                            </View>
                          </View>
                        )}

                        <View style={st.statsStrip}>
                          <StatBox label="STREAK" value={String(meta.dailyStreak ?? 0)} />
                          <StatBox label="BEST" value={String(meta.bestDailyStreak ?? 0)} />
                          <StatBox label="CLEARS" value={String(meta.completedDailyDates?.length ?? 0)} />
                          <StatBox label="TODAY" value={dailyBestToday > 0 ? dailyBestToday.toLocaleString() : '—'} />
                        </View>
                      </PaperSurface>
                    </View>
                  </View>
                )}
              </>
            )}
          </SpireCrossfadeSwap>
        </ScrollView>
        {climbMode === 'solo' && HAS_SVG_FADE && (
          <View pointerEvents="none" style={st.scrollBottomFade}>
            <Svg width="100%" height="100%" viewBox="0 0 100 18" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id={scrollFadeGradId} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={PAPER.walnut} stopOpacity="0" />
                  <Stop offset="1" stopColor={PAPER.walnut} stopOpacity="0.92" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100" height="18" fill={`url(#${scrollFadeGradId})`} />
            </Svg>
          </View>
        )}
      </View>

      {climbMode === 'solo' && (
        <View style={[st.footer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <PaperTextureLayer tone="walnut" opacity={0.72} />
          <SpireCrossfadeSwap
            swapKey={confirmStartKind && hasLiveActiveRun && activeRun ? `confirm-${confirmStartKind}` : tab}
            fast
            style={st.footerConstrain}
          >
            {confirmStartKind && hasLiveActiveRun && activeRun ? (
              <View style={st.overwriteConfirmBox} testID="spire-overwrite-confirm-row">
                <Text style={st.overwriteConfirmText} numberOfLines={2}>
                  Replace your in-progress {activeRun.fighter} climb ({activeRun.floor <= 0 ? 'Start' : `Floor ${activeRun.floor}`})?
                </Text>
                <View style={st.overwriteConfirmBtns}>
                  <StitchedButton
                    testID="spire-overwrite-cancel"
                    size="sm"
                    variant="cream"
                    label="Cancel"
                    onPress={() => { sfx('click'); setConfirmStartKind(null); }}
                  />
                  <StitchedButton
                    testID="spire-overwrite-confirm"
                    size="sm"
                    variant="crimson"
                    label={confirmStartKind === 'daily' ? 'Replace & Start Daily' : 'Replace & Start Fresh'}
                    onPress={() => {
                      const kind = confirmStartKind;
                      setConfirmStartKind(null);
                      if (kind === 'daily') startDailyClimb();
                      else { sfx('confirm'); onStartNew(fighter, ascension, seed); }
                    }}
                    style={spireUiStyles.flexOne}
                    fullWidth
                  />
                </View>
              </View>
            ) : tab === 'daily' ? (
              <SpireTactilePressable
                testID="spire-start-daily"
                onPress={() => {
                  if (hasLiveActiveRun) { sfx('click'); setConfirmStartKind('daily'); return; }
                  startDailyClimb();
                }}
                accessibilityRole="button"
                accessibilityLabel={dailyClearedToday ? "Replay Today's Daily Climb" : 'Begin Daily Climb'}
                style={st.dailyHeroCtaBtn}
              >
                <NineSlicePlate source={NB3_SUMMIT_ASSETS.hubCtaGold} slice={NB3_SUMMIT_SLICES.hubCtaGold.slice} edgeWidth={NB3_SUMMIT_SLICES.hubCtaGold.edgeWidth} style={spireUiStyles.plateFill} />
                <View style={st.beginClimbContent}>
                  <CraftIcon name="sparkles" size={18} />
                  <Text style={st.dailyCtaText} numberOfLines={1}>{dailyClearedToday ? "Replay Today's Daily Climb" : 'Begin Daily Climb'}</Text>
                </View>
              </SpireTactilePressable>
            ) : (
              <View style={[st.footerStandardRow, isNarrow && st.footerStandardCol]}>
                {ascStepperBlock}
                <SpireTactilePressable
                  testID="spire-start-climb"
                  accessibilityRole="button"
                  accessibilityLabel={hasLiveActiveRun ? 'Start Fresh Climb' : 'Begin Summit Climb'}
                  onPress={() => {
                    if (hasLiveActiveRun) { sfx('click'); setConfirmStartKind('standard'); return; }
                    sfx('confirm');
                    onStartNew(fighter, ascension, seed);
                  }}
                  style={[st.beginClimbBtn, !isNarrow && st.beginClimbBtnFlex]}
                >
                  <NineSlicePlate source={NB3_SUMMIT_ASSETS.hubCtaGold} slice={NB3_SUMMIT_SLICES.hubCtaGold.slice} edgeWidth={NB3_SUMMIT_SLICES.hubCtaGold.edgeWidth} style={spireUiStyles.plateFill} />
                  <View style={st.beginClimbContent}>
                    <CraftIcon name="flame" size={16} />
                    <Text style={st.beginClimbText} numberOfLines={1}>{hasLiveActiveRun ? 'Start Fresh Climb' : 'Begin Summit Climb'}</Text>
                  </View>
                </SpireTactilePressable>
              </View>
            )}
          </SpireCrossfadeSwap>
        </View>
      )}
    </View>
  );
};

const StatBox: React.FC<{ label: string; value: string }> = React.memo(function StatBox({ label, value }) {
  return (
    <View style={st.statBox}>
      <Text style={st.statVal}>{value}</Text>
      <Text style={st.statLabel}>{label}</Text>
    </View>
  );
});

const st = StyleSheet.create({
  mountainArtWrap: { position: 'absolute', top: 0, left: 0, right: 0, height: 118, overflow: 'hidden', zIndex: 1 },
  mountainInnerConstrain: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', position: 'relative' },
  mountainsLayerWrap: { position: 'absolute', right: 6, bottom: 11, width: 192, aspectRatio: NB3_SUMMIT_METRICS.hubMountainsAspect, zIndex: 1 },
  starsLayerWrap: { position: 'absolute', top: 10, left: 28, width: 210, aspectRatio: NB3_SUMMIT_METRICS.hubStarsAspect, zIndex: 2 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6, maxWidth: 560, width: '100%', alignSelf: 'center', zIndex: 4 },
  topBarLandscape: { paddingTop: 4, paddingBottom: 2 },
  titleCluster: { flex: 1, minWidth: 0, position: 'relative', justifyContent: 'center', alignItems: 'flex-start' },
  srOnlyTitle: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' },
  hubTitleWrap: { width: '100%', maxWidth: 216, aspectRatio: NB3_SUMMIT_METRICS.hubTitleAspect, maxHeight: 44 },
  hubTitleWrapNarrow: { maxWidth: 158, maxHeight: 34 },
  topRightRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  ranksBtn: { position: 'relative', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 36, paddingHorizontal: 13, paddingVertical: 6 },
  ranksText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.25, zIndex: 2 },
  trophyPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.walnutSurface, borderWidth: 1, borderColor: PAPER.walnutBorder, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  trophyText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.cream, fontVariant: ['tabular-nums'] },
  tabsShelfWrap: { width: '100%', zIndex: 5, overflow: 'visible' },
  tabsInnerConstrain: { maxWidth: 560, width: '100%', alignSelf: 'center', paddingHorizontal: 10, zIndex: 6, overflow: 'visible' },
  scrollHost: { flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden', zIndex: 3 },
  scrollBottomFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 18, zIndex: 6 },
  body: { paddingHorizontal: 14, paddingTop: 8, gap: 8, maxWidth: 540, width: '100%', alignSelf: 'center', paddingBottom: 18 },
  bodyLandscape: { paddingTop: 6, gap: 7, paddingBottom: 16 },
  standardStack: { gap: 7 },
  sharedBannerText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink },
  resumeCardContent: { padding: 12, gap: 10 },
  resumeHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  resumeTitle: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', color: PAPER.ink, marginTop: 2 },
  resumeSub: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  resumeBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  footer: { position: 'relative', paddingHorizontal: 9, paddingTop: 9, backgroundColor: '#3E3026', borderTopWidth: 1.5, borderTopColor: 'rgba(225, 202, 165, 0.32)', overflow: 'hidden', zIndex: 5 },
  footerConstrain: { maxWidth: 540, width: '100%', alignSelf: 'center', zIndex: 2 },
  footerStandardRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footerStandardCol: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  ascBarCard: { position: 'relative', minHeight: 50, justifyContent: 'center' },
  ascBarCardFlex: { flex: 1.12, minWidth: 0 },
  ascBarInner: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4, paddingVertical: 7 },
  ascBarMid: { flex: 1, minWidth: 0, alignItems: 'center' },
  stepBtn: { width: 22, height: 28, borderRadius: 7, borderWidth: 1.25, borderBottomWidth: 2.2, borderColor: '#C5AF8E', borderBottomColor: '#987E5C', backgroundColor: PAPER.creamDeep, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  stepBtnDisabled: { opacity: 0.35 },
  stepText: { fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: PAPER.ink, lineHeight: 18 },
  ascTitle: { fontFamily: DISPLAY_FONT, fontSize: 11.3, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.25, fontVariant: ['tabular-nums'] },
  ascUnlockHint: { fontFamily: BODY_FONT, fontSize: 8.65, fontWeight: '700', letterSpacing: -0.32, color: PAPER.inkMuted, textAlign: 'center', fontVariant: ['tabular-nums'] },
  dailyHeroCtaBtn: { position: 'relative', width: '100%', minHeight: 52, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 10 },
  dailyCtaText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', letterSpacing: 0.4, textTransform: 'uppercase', color: PAPER.ink },
  beginClimbBtn: { position: 'relative', justifyContent: 'center', alignItems: 'center', minHeight: 50, paddingHorizontal: 14, paddingVertical: 8 },
  beginClimbBtnFlex: { flex: 1.0, alignSelf: 'stretch' },
  beginClimbContent: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' },
  beginClimbText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', letterSpacing: 0.16, textTransform: 'uppercase', color: PAPER.ink },
  ascDescWrap: { paddingHorizontal: 12, paddingVertical: 6.5, gap: 2 },
  ascDesc: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.cream, textAlign: 'center' },
  ascStackNote: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.goldLight, textAlign: 'center' },
  statsStrip: { flexDirection: 'row', gap: 6 },
  statBox: { flex: 1, backgroundColor: PAPER.walnutSurface, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.walnutBorder, paddingVertical: 6.5, paddingHorizontal: 4, alignItems: 'center', gap: 1.5 },
  statVal: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', color: PAPER.goldLight, fontVariant: ['tabular-nums'] },
  statLabel: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '800', color: PAPER.cream, opacity: 0.82, letterSpacing: 0.5 },
  seedWrap: { gap: 8, marginTop: 4 },
  seedToggle: { alignSelf: 'center', paddingHorizontal: 13, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.walnutBorder, backgroundColor: PAPER.walnutSurface },
  seedToggleText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.cream },
  seedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingHorizontal: 4 },
  seedText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.cream, opacity: 0.9, fontVariant: ['tabular-nums'] },
  seedActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dailyStack: { gap: 12 },
  dailySheetHost: { position: 'relative', marginTop: 6 },
  dailyTapeL: { position: 'absolute', top: -6, left: -6, zIndex: 14 },
  dailyTapeR: { position: 'absolute', top: -6, right: -6, zIndex: 14 },
  dailyHeroCard: { padding: 14, gap: 10 },
  dailyTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  dailyStatusText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  dailyStatusTextCleared: { color: PAPER.teal, fontWeight: '900' },
  dailyHeadline: { fontFamily: DISPLAY_FONT, fontSize: 17, fontWeight: '900', color: PAPER.ink },
  mutatorBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F6EFE0', borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#C9B391', borderRadius: 10, padding: 10 },
  mutatorCopy: { flex: 1, minWidth: 0, gap: 2 },
  mutatorIcon: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  mutatorEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 1, color: PAPER.inkMuted },
  mutatorName: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', color: PAPER.ink },
  mutatorDesc: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.inkMuted, lineHeight: 16 },
  dailyFighterBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EFE3CE', borderWidth: 1.25, borderColor: '#D6C2A1', borderRadius: 10, padding: 10 },
  kitTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  kitTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: PAPER.ink },
  kitStats: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  kitStatText: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink, marginRight: 4, fontVariant: ['tabular-nums'] },
  kitBlurb: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16, color: PAPER.inkMuted },
  dailyFlatSection: { backgroundColor: '#F5ECDC', borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#C5B091', borderRadius: 10 },
  starterChip: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EFE3CE', borderWidth: 1.25, borderColor: '#D5C09F', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  starterName: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.ink },
  starterDesc: { fontFamily: BODY_FONT, fontSize: 11.5, color: PAPER.inkMuted, lineHeight: 15 },
  overwriteConfirmBox: { backgroundColor: PAPER.roseBanner, borderColor: PAPER.crimson, borderWidth: 1.5, borderRadius: 12, padding: 10, gap: 8 },
  overwriteConfirmText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.crimsonDark, textAlign: 'center' },
  overwriteConfirmBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});

export default SpireSetup;
