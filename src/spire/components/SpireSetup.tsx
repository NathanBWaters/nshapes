/**
 * Starfall Summit — Run Launch, Ascension & Daily Climb Hub.
 *
 * Lets the player resume an active climb, choose between Standard Climb (pick any
 * Fighter, tune Ascension 0..20, inspect Career Stats, or share/roll a
 * deterministic seed) and Daily Climb (today's UTC deterministic seed, featured
 * climber, rotating Daily Mutator spotlight, and streak tracking).
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Defs, G, LinearGradient, Path, Polygon, Rect, Stop, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import { copyToClipboard } from '@/utils/clipboard';
import { FighterAvatar } from '@/components/fighters';
import {
  CraftIcon,
  ManilaTabs,
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  PaperTextureLayer,
  PaperTitle,
  StitchedButton,
  TornBanner,
  WashiTape,
} from '@/components/papercraft';
import { WeaponAvatar } from '@/components/weapons';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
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
import { Eyebrow, PopIn } from '@/adventure/components/ui';
import { MAX_ASCENSION } from '../data/ascensions';
import { dailyMutatorModifiers } from '../data/dailyModifiers';
import { formatAscensionDescription } from '../data/displayCopy';
import { STARTER_KITS } from '../data/encounters';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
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
import {
  summitDailyLeaderboardScope,
  summitStandardLeaderboardScope,
  type SocialAudience,
  type SocialLeaderboardEntry,
  type SocialMetric,
} from '@/social/protocol';

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG_MOUNTAIN = isSvgEl(Svg) && isSvgEl(Polygon) && isSvgEl(Path) && isSvgEl(G);
const HAS_SVG_FADE =
  isSvgEl(Svg) && isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop) && isSvgEl(Rect);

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
  onOpenLeaderboard,
  onStartNew,
  onResume,
  onAbandonActive,
  onExit,
}) => {
  const insets = useSafeAreaInsets();
  const rawFadeId = useId();
  const scrollFadeGradId = `spire-setup-fade-${rawFadeId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { width: viewportWidth } = useWindowDimensions();
  const isNarrow = viewportWidth < 360;
  const titleFontSize = isNarrow ? 16.5 : viewportWidth < 410 ? 20 : 23;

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
    enabled: showSetupHelp && !activeRun && !initialCoopCode && !hasSharedLaunch,
    delayMs: 450,
    dismissWhenDisabled: true,
    dismissOnUnmount: true,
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

  const activeModeKey = climbMode === 'coop' ? 'coop' : tab;

  const handleSelectMode = (nextKey: string) => {
    if (nextKey === 'standard') {
      selectSoloStandard();
    } else if (nextKey === 'daily') {
      selectDaily();
    } else if (nextKey === 'coop') {
      selectCoop();
    }
  };

  const modeTabs = useMemo(
    () => [
      {
        key: 'standard',
        label: 'Solo',
        craftIcon: 'mountain-comet' as const,
        craftIconSize: isNarrow ? 16 : 18,
        testID: 'spire-mode-solo',
      },
      {
        key: 'daily',
        label: 'Daily',
        craftIcon: 'sparkles' as const,
        craftIconSize: isNarrow ? 16 : 18,
        badge: dailyClearedToday ? '✓' : undefined,
        testID: 'spire-tab-daily',
      },
      {
        key: 'coop',
        label: 'Co-Op',
        craftIcon: 'people' as const,
        craftIconSize: isNarrow ? 16 : 18,
        testID: 'spire-mode-coop',
      },
    ],
    [dailyClearedToday, isNarrow]
  );

  const ascStepperBlock = (
    <PaperSurface
      tone="cream"
      stitched
      stitchColor="#BEA889"
      stitchInset={3}
      radius={12}
      elevation="sm"
      borderColor="#C9B28E"
      style={[st.ascBarCard, !isNarrow && st.ascBarCardFlex]}
      contentStyle={st.ascBarInner}
    >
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
          <Text testID="spire-asc-value" style={st.ascTitle} numberOfLines={1}>
            ASCENSION {ascension}
          </Text>
        </SpireStatPop>
        <Text style={st.ascUnlockHint} numberOfLines={1}>
          {maxSelectableAsc <= 1
            ? 'A0 Standard · A1 Unlocked'
            : `Unlocked A${maxSelectableAsc} · Stacks`}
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
    </PaperSurface>
  );

  return (
    <View
      style={[
        st.root,
        { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right },
      ]}
      testID="spire-setup"
    >
      {/* Textured warm espresso-walnut craft journal backdrop */}
      <PaperTextureLayer tone="walnut" opacity={0.86} />

      {/* Delicate cream-tan outer dashed craft stitching framing the journal */}
      <View pointerEvents="none" style={st.outerStitchBorder} />

      {/* Subtle layered cut-paper mountain silhouettes & warm golden sparkles behind top header */}
      {HAS_SVG_MOUNTAIN && (
        <View pointerEvents="none" style={st.mountainArtWrap}>
          <Svg width="100%" height="100%" viewBox="0 0 380 120" preserveAspectRatio="xMidYMax slice">
            {/* Soft cast shadows behind distant cut-paper peaks */}
            <Polygon points="146,120 226,22 308,120" fill="#1C140E" fillOpacity="0.42" transform="translate(-3, 2)" />
            <Polygon points="222,120 308,6 396,120" fill="#18100B" fillOpacity="0.48" transform="translate(-3, 2)" />

            {/* Far espresso-charcoal cut-paper mountain peaks */}
            <Polygon points="152,120 226,22 304,120" fill="#3B2E26" fillOpacity="0.96" />
            <Polygon points="228,120 308,6 392,120" fill="#2F241D" fillOpacity="0.98" />

            {/* Folded sunlit taupe-brown mountain ridge facets */}
            <Polygon points="226,22 246,52 230,44 212,54" fill="#6D5A4B" fillOpacity="0.72" />
            <Polygon points="226,22 212,54 202,48" fill="#514034" fillOpacity="0.78" />
            <Polygon points="308,6 334,42 314,34 290,46" fill="#776353" fillOpacity="0.76" />
            <Polygon points="308,6 290,46 278,39" fill="#524135" fillOpacity="0.82" />

            {/* Mid & foreground layered cut-paper foothills with fine rim highlight */}
            <Path d="M 186 120 L 260 52 L 336 120 Z" fill="#1A120D" fillOpacity="0.32" transform="translate(0, -3)" />
            <Path d="M 186 120 L 260 52 L 336 120 Z" fill="#47382D" stroke="#6E5B4C" strokeOpacity={0.6} strokeWidth="1" />
            <Polygon points="260,52 276,72 262,66 248,74" fill="#715E4F" fillOpacity="0.68" />

            <Path d="M 270 120 L 344 46 L 402 120 Z" fill="#160F0B" fillOpacity="0.36" transform="translate(0, -3)" />
            <Path d="M 270 120 L 344 46 L 402 120 Z" fill="#31261F" stroke="#5E4D40" strokeOpacity={0.55} strokeWidth="1" />

            {/* Crisp subtle golden & cream cut-paper stars */}
            <G fill={PAPER.goldLight} fillOpacity="0.86">
              <Polygon points="54,26 55.6,30 59.6,31.6 55.6,33.2 54,37.2 52.4,33.2 48.4,31.6 52.4,30" fillOpacity="0.45" />
              <Polygon points="218,16 220.4,22.4 226.8,24.8 220.4,27.2 218,33.6 215.6,27.2 209.2,24.8 215.6,22.4" />
              <Polygon points="231,32 232.4,35.2 235.6,36.6 232.4,38 231,41.2 229.6,38 226.4,36.6 229.6,35.2" />
              <Polygon points="332,20 333.8,24.6 338.4,26.4 333.8,28.2 332,32.8 330.2,28.2 325.6,26.4 330.2,24.6" fillOpacity="0.52" />
              <Polygon points="66,68 67.6,71.8 71.4,73.4 67.6,75 66,78.8 64.4,75 60.6,73.4 64.4,71.8" />
            </G>
          </Svg>
        </View>
      )}

      {/* Top Header on warm espresso-walnut journal */}
      <View style={st.topBar}>
        <SpireTactilePressable
          testID="spire-setup-back"
          small
          onPress={() => { sfx('click'); spotlight?.dismissTransient(); onExit(); }}
          style={st.roundPaperBtn}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityLabel="Back to main menu"
        >
          <PaperTextureLayer tone="cream" opacity={0.48} borderRadius={18} />
          <View pointerEvents="none" style={st.roundPaperStitch} />
          <View accessibilityLabel="icon-ui/back-arrow">
            <CraftIcon name="back-arrow" size={18} />
          </View>
        </SpireTactilePressable>

        <View style={st.titleCluster}>
          <PaperTitle
            text="STARFALL SUMMIT"
            size={titleFontSize}
            color="#FFF7E2"
            outlineColor="#B67C29"
            extrudeColor="#482C12"
            outlineWidth={3}
            extrudeDepth={3.2}
            align="left"
            style={st.paperTitleWrap}
          />
          {HAS_SVG_MOUNTAIN && (
            <>
              <View pointerEvents="none" style={st.titleSparkTR}>
                <Svg width={18} height={18} viewBox="0 0 18 18">
                  <Polygon points="11,1 12.6,5.4 17,7 12.6,8.6 11,13 9.4,8.6 5,7 9.4,5.4" fill={PAPER.goldLight} />
                  <Polygon points="3.5,11 4.4,13.4 6.8,14.3 4.4,15.2 3.5,17.6 2.6,15.2 0.2,14.3 2.6,13.4" fill={PAPER.gold} />
                </Svg>
              </View>
              <View pointerEvents="none" style={st.titleSparkBL}>
                <Svg width={14} height={14} viewBox="0 0 14 14">
                  <Polygon points="7,1 8.3,4.7 12,6 8.3,7.3 7,11 5.7,7.3 2,6 5.7,4.7" fill={PAPER.goldLight} />
                </Svg>
              </View>
            </>
          )}
        </View>

        <View style={st.topRightRow}>
          {showSetupHelp && (
            <SpotlightHelpButton tourId="spire_setup_intro" compact testID="spire-setup-help-btn" />
          )}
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
              style={st.ranksBtn}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={
                tab === 'daily'
                  ? 'Open Daily Starfall Summit Leaderboard'
                  : 'Open Starfall Summit Leaderboard'
              }
            >
              <PaperTextureLayer tone="cream" opacity={0.32} blendMode="multiply" borderRadius={8} />
              <View pointerEvents="none" style={st.ranksStitch} />
              <CraftIcon name="trophy" size={17} />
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

      {/* Physical Manila Folder Mode Switcher: Solo | Daily | Co-Op */}
      <View style={st.tabsShelfWrap} testID="spire-party-toggle">
        <View style={st.tabsInnerConstrain}>
          <ManilaTabs
            tabs={modeTabs}
            activeKey={activeModeKey}
            onSelect={handleSelectMode}
            variant="cream"
            compact={isNarrow}
          />
        </View>
        <View style={st.tabShelfRule} />
      </View>

      <View style={st.scrollHost}>
      <ScrollView ref={setupScrollRef} style={st.bodyScroll} contentContainerStyle={st.body}>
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

        {/* Resume Active Climb Banner */}
        {activeRun && activeRun.phase !== 'defeat' && activeRun.phase !== 'victory' && (
          <PopIn>
            <PaperSurface
              tone="cream"
              stitched
              elevation="md"
              radius={14}
              borderColor={PAPER.goldDark}
              contentStyle={st.resumeCardContent}
            >
              <View style={st.resumeHead}>
                <SpireLightweightBreath keySeed={`resume-${activeRun.fighter}`} size={44}>
                  <PaperSticker borderPx={2}>
                    <FighterAvatar
                      character={activeRun.fighter}
                      size={44}
                      health={activeRun.hearts}
                      maxHealth={activeRun.maxHearts}
                      animate={false}
                      framed
                    />
                  </PaperSticker>
                </SpireLightweightBreath>
                <View style={st.flexMinZero}>
                  <Eyebrow
                    text={activeRun.isDaily ? `DAILY CLIMB · ${activeRun.dailyDate}` : 'CLIMB IN PROGRESS'}
                    color={PAPER.goldEdge}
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
                  <StitchedButton
                    testID="spire-abandon-cancel"
                    size="sm"
                    variant="cream"
                    label="Cancel"
                    onPress={() => { sfx('click'); setConfirmAbandon(false); }}
                  />
                  <StitchedButton
                    testID="spire-abandon-run"
                    size="sm"
                    variant="crimson"
                    label="Confirm Abandon?"
                    onPress={() => {
                      sfx('back');
                      setConfirmAbandon(false);
                      onAbandonActive();
                    }}
                    style={st.flexOne}
                    fullWidth
                  />
                </View>
              ) : (
                <View style={st.resumeBtns}>
                  <StitchedButton
                    testID="spire-resume-run"
                    size="md"
                    variant="gold"
                    label="Resume Climb"
                    craftIcon="mountain-comet"
                    onPress={onResume}
                    style={st.flexOne}
                    fullWidth
                  />
                  <StitchedButton
                    testID="spire-abandon-run"
                    size="sm"
                    variant="cream"
                    label="Abandon"
                    onPress={() => { sfx('click'); setConfirmAbandon(true); }}
                  />
                </View>
              )}
            </PaperSurface>
          </PopIn>
        )}

        <SpireCrossfadeSwap swapKey={tab}>
          {tab === 'standard' ? (
            <View style={st.standardStack}>
              {/* Unified Fighter Selection & Live Starter Kit Stats */}
              <SpotlightTarget id="spire:setup-fighters" scrollRef={setupScrollRef}>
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
                />
              </SpotlightTarget>

              {/* Active Ascension Rule Note (shown cleanly under dossier while stepper lives in bottom bar) */}
              <SpireCrossfadeSwap swapKey={ascension}>
                <PaperSurface
                  tone="walnut"
                  stitched
                  stitchColor="rgba(215, 190, 150, 0.34)"
                  elevation="none"
                  radius={11}
                  borderColor={PAPER.walnutBorder}
                  contentStyle={st.ascDescWrap}
                >
                  <Text style={st.ascDesc}>
                    {ascension > 0
                      ? `A${ascension}: ${formatAscensionDescription(ascension)}`
                      : formatAscensionDescription(0)}
                  </Text>
                  {ascension > 1 && (
                    <Text style={st.ascStackNote} testID="spire-asc-stack-note">
                      Ascensions 1–{ascension} all stack together.
                    </Text>
                  )}
                </PaperSurface>
              </SpireCrossfadeSwap>

              {/* Career Stats */}
              <View style={st.statsStrip}>
                <StatBox label="RUNS" value={String(meta.totalRuns)} />
                <StatBox label="WINS" value={String(meta.victories)} />
                <StatBox label="BEST FLOOR" value={String(meta.bestFloor)} />
                <StatBox
                  label="TOP RATING"
                  value={(meta.bestSummitRating ?? 0) > 0 ? (meta.bestSummitRating ?? 0).toLocaleString() : '—'}
                />
              </View>

              {/* Seed & Share */}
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
                      <StitchedButton
                        testID="spire-copy-seed-link"
                        size="sm"
                        variant="cream"
                        craftIcon="copy"
                        label={copiedLink ? 'Link Copied ✓' : 'Share Seed'}
                        onPress={handleCopySeedLink}
                      />
                      <StitchedButton
                        testID="spire-reroll-seed"
                        size="sm"
                        variant="kraft"
                        craftIcon="recycle"
                        label="New Seed"
                        onPress={() => { sfx('click'); setSeed(randomSeed()); }}
                      />
                    </View>
                  </View>
                )}
              </View>
            </View>
          ) : (
            /* DAILY CLIMB TAB */
            <View style={st.dailyStack} testID="spire-daily-panel">
              <View style={st.dailySheetHost}>
                <WashiTape variant="gold" angle={-32} width={46} height={15} style={st.dailyTapeL} />
                <WashiTape variant="gold" angle={32} width={46} height={15} style={st.dailyTapeR} />
                <PaperSurface
                  tone="cream"
                  stitched
                  elevation="md"
                  radius={14}
                  borderColor="#D6C4A4"
                  contentStyle={st.dailyHeroCard}
                >
                  <View style={st.dailyTopRow}>
                    <PaperRibbon
                      label={dailyConfig.dateKey}
                      tone="navy"
                      notches="right"
                      size="xs"
                    />
                    <Text style={[st.dailyStatusText, dailyClearedToday && st.dailyStatusTextCleared]}>
                      {dailyClearedToday ? 'CLEARED TODAY ✓' : `Seed #${dailyConfig.seed} · A0`}
                    </Text>
                  </View>

                  <Text style={st.dailyHeadline}>Same Cards for Everyone Today</Text>

                  {/* Daily Mutator Spotlight */}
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

                  {/* Daily Fighter Showcase */}
                  <View style={st.dailyFighterBox}>
                    <PaperSticker borderPx={2}>
                      <FighterAvatar character={dailyConfig.fighter} size={44} mood="anticipation" framed />
                    </PaperSticker>
                    <View style={st.mutatorCopy}>
                      <View style={st.kitTop}>
                        <Text style={st.kitTitle} numberOfLines={1}>{dailyConfig.fighter}</Text>
                        <View style={st.kitStats} testID="spire-daily-fighter-stats">
                          <CraftIcon name="heart" size={14} />
                          <Text style={st.kitStatText}>{dailyStartHearts}</Text>
                          <CraftIcon name="coin" size={14} />
                          <Text style={st.kitStatText}>{dailyStartCoins}¢</Text>
                        </View>
                      </View>
                      <Text style={st.kitBlurb} numberOfLines={2}>{kit.tagline}</Text>
                    </View>
                  </View>

                  <FighterPassivesList fighter={dailyConfig.fighter} compact style={st.dailyFlatSection} />

                  {w1 ? (
                    <View style={st.starterChip}>
                      <PaperSticker borderPx={1.8}>
                        <WeaponAvatar weapon={w1} size={28} />
                      </PaperSticker>
                      <View style={st.flexMinZero}>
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
                </PaperSurface>
              </View>
            </View>
          )}
        </SpireCrossfadeSwap>
        </>
        )}
      </ScrollView>
      {/* Subtle 18px warm espresso-walnut bottom scroll-fade scrim above sticky footer */}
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
          <View style={st.footerConstrain}>
            {tab === 'daily' ? (
              <StitchedButton
                testID="spire-start-daily"
                variant="gold"
                size="lg"
                notched
                fullWidth
                label={dailyClearedToday ? "Replay Today's Daily Climb" : 'Begin Daily Climb'}
                craftIcon="sparkles"
                onPress={startDailyClimb}
              />
            ) : (
              <View style={[st.footerStandardRow, isNarrow && st.footerStandardCol]}>
                {ascStepperBlock}
                <View style={[st.beginClimbBevelWrap, !isNarrow && st.beginClimbBtnFlex]}>
                  <StitchedButton
                    testID="spire-start-climb"
                    variant="gold"
                    size="sm"
                    fullWidth
                    accessibilityLabel={
                      activeRun && activeRun.phase !== 'defeat' && activeRun.phase !== 'victory'
                        ? 'Start Fresh Climb'
                        : 'Begin Summit Climb'
                    }
                    onPress={() => {
                      sfx('confirm');
                      onStartNew(fighter, ascension, seed);
                    }}
                    style={st.beginClimbBtn}
                  >
                    <View style={st.beginClimbContent}>
                      <CraftIcon name="flame" size={16} />
                      <Text style={st.beginClimbText} numberOfLines={1}>
                        {activeRun && activeRun.phase !== 'defeat' && activeRun.phase !== 'victory'
                          ? 'Start Fresh Climb'
                          : 'Begin Summit Climb'}
                      </Text>
                    </View>
                  </StitchedButton>
                </View>
              </View>
            )}
          </View>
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
  root: {
    flex: 1,
    backgroundColor: PAPER.walnut,
    position: 'relative',
  },
  outerStitchBorder: {
    position: 'absolute',
    top: 6,
    right: 6,
    bottom: 6,
    left: 6,
    borderRadius: 14,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: 'rgba(235, 214, 180, 0.4)',
    zIndex: 1,
  },
  mountainArtWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 120,
    overflow: 'hidden',
    zIndex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    zIndex: 4,
  },
  roundPaperBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#C5AF8E',
    borderBottomColor: '#987E5C',
    backgroundColor: '#EFE4CE',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  roundPaperStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 15,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 86, 52, 0.42)',
  },
  titleCluster: {
    flex: 1,
    minWidth: 0,
    position: 'relative',
    justifyContent: 'center',
  },
  paperTitleWrap: {
    paddingHorizontal: 2,
    paddingVertical: 1,
  },
  titleSparkTR: {
    position: 'absolute',
    top: -6,
    right: -1,
    zIndex: 5,
  },
  titleSparkBL: {
    position: 'absolute',
    bottom: -5,
    left: 0,
    zIndex: 5,
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  ranksBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    backgroundColor: PAPER.gold,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: PAPER.goldDark,
    borderBottomColor: PAPER.goldEdge,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 5,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  ranksStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.5)',
  },
  ranksText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.3,
  },
  trophyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.walnutSurface,
    borderWidth: 1,
    borderColor: PAPER.walnutBorder,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  trophyText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.cream,
    fontVariant: ['tabular-nums'],
  },
  tabsShelfWrap: {
    width: '100%',
    paddingHorizontal: 0,
    zIndex: 5,
    overflow: 'visible',
  },
  tabsInnerConstrain: {
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 6,
    zIndex: 6,
    overflow: 'visible',
  },
  tabShelfRule: {
    height: 3.5,
    width: '100%',
    alignSelf: 'center',
    backgroundColor: PAPER.cream,
    borderBottomWidth: 1.5,
    borderBottomColor: 'rgba(38, 26, 17, 0.56)',
    marginTop: -2,
    zIndex: 4,
  },
  scrollHost: {
    flex: 1,
    position: 'relative',
    zIndex: 3,
  },
  bodyScroll: {
    flex: 1,
  },
  scrollBottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 18,
    zIndex: 6,
  },
  body: {
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 10,
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 24,
  },
  standardStack: { gap: 9 },
  flexOne: { flex: 1 },
  flexMinZero: { flex: 1, minWidth: 0 },
  sharedBannerText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
  },
  resumeCardContent: {
    padding: 12,
    gap: 10,
  },
  resumeHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  resumeTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: PAPER.ink,
    marginTop: 2,
  },
  resumeSub: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  resumeBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  footer: {
    position: 'relative',
    paddingHorizontal: 9,
    paddingTop: 9,
    backgroundColor: '#3E3026',
    borderTopWidth: 1.5,
    borderTopColor: 'rgba(225, 202, 165, 0.32)',
    overflow: 'hidden',
    zIndex: 5,
  },
  footerConstrain: {
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
    zIndex: 2,
  },
  footerStandardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerStandardCol: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 8,
  },
  ascBarCard: {
    minHeight: 48,
  },
  ascBarCardFlex: {
    flex: 1.0,
    minWidth: 0,
  },
  ascBarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  ascBarMid: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  stepBtn: {
    width: 23,
    height: 28,
    borderRadius: 7,
    borderWidth: 1.25,
    borderBottomWidth: 2.2,
    borderColor: '#C5AF8E',
    borderBottomColor: '#987E5C',
    backgroundColor: PAPER.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepBtnDisabled: { opacity: 0.35 },
  stepText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 16,
    fontWeight: '900',
    color: PAPER.ink,
    lineHeight: 18,
  },
  ascTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.3,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.25,
    fontVariant: ['tabular-nums'],
  },
  ascUnlockHint: {
    fontFamily: BODY_FONT,
    fontSize: 8.65,
    fontWeight: '700',
    letterSpacing: -0.32,
    color: PAPER.inkMuted,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  beginClimbBevelWrap: {
    borderRadius: 10,
    borderBottomWidth: 3.5,
    borderBottomColor: '#7A5110',
    backgroundColor: '#8E6114',
    ...PAPER_SHADOW.md,
  },
  beginClimbBtn: {
    justifyContent: 'center',
    minHeight: 44,
  },
  beginClimbBtnFlex: {
    flex: 1.09,
    alignSelf: 'stretch',
  },
  beginClimbContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  beginClimbText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11.2,
    fontWeight: '900',
    letterSpacing: 0.12,
    textTransform: 'uppercase',
    color: PAPER.ink,
  },
  ascDescWrap: {
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    gap: 2,
  },
  ascDesc: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: PAPER.cream,
    textAlign: 'center',
  },
  ascStackNote: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.goldLight,
    textAlign: 'center',
  },
  statsStrip: { flexDirection: 'row', gap: 6 },
  statBox: {
    flex: 1,
    backgroundColor: PAPER.walnutSurface,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.walnutBorder,
    paddingVertical: 6.5,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 1.5,
  },
  statVal: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: PAPER.goldLight,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '800',
    color: PAPER.cream,
    opacity: 0.82,
    letterSpacing: 0.5,
  },
  seedWrap: { gap: 8, marginTop: 20 },
  seedToggle: {
    alignSelf: 'center',
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.walnutBorder,
    backgroundColor: PAPER.walnutSurface,
  },
  seedToggleText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.cream,
  },
  seedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 4,
  },
  seedText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: PAPER.cream,
    opacity: 0.9,
    fontVariant: ['tabular-nums'],
  },
  seedActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dailyStack: { gap: 12 },
  dailySheetHost: { position: 'relative', marginTop: 6 },
  dailyTapeL: { position: 'absolute', top: -6, left: -6, zIndex: 14 },
  dailyTapeR: { position: 'absolute', top: -6, right: -6, zIndex: 14 },
  dailyHeroCard: { padding: 14, gap: 10 },
  dailyTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  dailyStatusText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  dailyStatusTextCleared: { color: PAPER.teal, fontWeight: '900' },
  dailyHeadline: {
    fontFamily: DISPLAY_FONT,
    fontSize: 17,
    fontWeight: '900',
    color: PAPER.ink,
  },
  mutatorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F6EFE0',
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#C9B391',
    borderRadius: 10,
    padding: 10,
  },
  mutatorCopy: { flex: 1, minWidth: 0, gap: 2 },
  mutatorIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutatorEyebrow: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1,
    color: PAPER.inkMuted,
  },
  mutatorName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: PAPER.ink,
  },
  mutatorDesc: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: PAPER.inkMuted,
    lineHeight: 16,
  },
  dailyFighterBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EFE3CE',
    borderWidth: 1.25,
    borderColor: '#D6C2A1',
    borderRadius: 10,
    padding: 10,
  },
  kitTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  kitTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: PAPER.ink },
  kitStats: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  kitStatText: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: PAPER.ink,
    marginRight: 4,
    fontVariant: ['tabular-nums'],
  },
  kitBlurb: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16, color: PAPER.inkMuted },
  dailyFlatSection: {
    backgroundColor: '#F5ECDC',
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#C5B091',
    borderRadius: 10,
  },
  starterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EFE3CE',
    borderWidth: 1.25,
    borderColor: '#D5C09F',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  starterName: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.ink },
  starterDesc: { fontFamily: BODY_FONT, fontSize: 11.5, color: PAPER.inkMuted, lineHeight: 15 },
});

export default SpireSetup;
