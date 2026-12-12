/**
 * Campaign Ending Ceremony (`5-5` The Hydra clear):
 *   Beat 1 (Star Restored): The Hydra breathes heavily and recedes as golden Star Shards reunite.
 *   Beat 2 (Full Crew Reunion): Painted sunrise meadow plate (`story-ending-plate.png`) with all
 *           rescued friends hopping in on a celebratory stagger and breathing alive out-of-phase.
 *   Beat 3 (Credits & Endless Torch-Pass): Living Champion portrait + credits card + Starfall Summit CTA.
 *
 * Skippable & pausable on every beat (`II` / `Esc`, `Skip`, Web `Enter`/`Space`),
 * pure GPU `transform`/`opacity` + lightweight GPU breathing (zero extra frame loops),
 * reduced-motion safe with `STAYS`.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Polygon } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import {
  CorrugatedFrame,
  PaperRibbon,
  PaperSurface,
  PaperTitle,
  StitchedButton,
  TheaterCurtain,
  WashiTape,
} from '@/components/papercraft';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  EASE,
  MS,
  OVERLAP,
  SPRING,
  STAGGER,
  STAYS,
  reducedMs,
  staggerDelay,
} from '@/utils/motion';
import { band, sfx } from '@/audio';
import { prefetchImageSource } from '@/utils/imagePreload';
import type { CharacterName } from '@/types';
import type { AdventureSave } from '../types';
import { LEVELS } from '../data/levels';
import { STORY_ENDING_BEATS } from '../data/story';
import { defeatedFinaleBossesOf, maxStars, totalStarsEarned } from '../progress';
import { LivingBreath } from './CompanionBubble';
import { DARK } from './ui';

const STORY_ENDING_PLATE = require('../../../assets/backdrops/story-ending-plate.webp');

const NIGHT = PAPER.navy;
const SUMMIT_DUSK = '#2A4056';
const GOLD = PAPER.gold;

const SKY_STARS: [number, number, number][] = [
  [0.1, 0.12, 3], [0.24, 0.22, 2], [0.38, 0.09, 2], [0.5, 0.16, 3],
  [0.64, 0.1, 2], [0.78, 0.24, 2], [0.89, 0.12, 3], [0.16, 0.36, 2],
];

const favoriteFighterOf = (save: AdventureSave): CharacterName => {
  const entries = Object.entries(save.bountyStats.fighterWins ?? {}) as [CharacterName, number][];
  if (entries.length === 0) return save.selectedFighter;
  entries.sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  return entries[0][0] ?? save.selectedFighter;
};

interface Props {
  visible: boolean;
  save: AdventureSave;
  onDone: () => void;
  onOpenSummit?: () => void;
}

const StoryEndingModal: React.FC<Props> = ({ visible, save, onDone, onOpenSummit }) => {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { width: winW, height: winH } = useWindowDimensions();
  const stageFrameW = Math.max(260, Math.min(winW - 32, 460));
  const stageInnerW = Math.max(240, stageFrameW - 18);
  const stageH = Math.round(Math.max(216, Math.min(310, winH * 0.35)));

  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const modal = useModalMotion(visible, { travelY: 18 });

  const beat = STORY_ENDING_BEATS[i] ?? STORY_ENDING_BEATS[0];
  const last = i === STORY_ENDING_BEATS.length - 1;

  // Beat copy & stats smooth directional settle on beat transitions
  const beatO = useSharedValue(1);
  const beatY = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    void prefetchImageSource(STORY_ENDING_PLATE);
    setI(0);
    setPaused(false);
    band.finale(true);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    if (reduced) {
      beatY.value = 0;
      beatO.value = 0;
      beatO.value = withTiming(1, { duration: reducedMs(MS.quick), easing: EASE.ui, ...STAYS });
    } else {
      beatO.value = 0;
      beatY.value = 12;
      beatO.value = withDelay(
        OVERLAP.uiContentMs,
        withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS }),
        STAYS.reduceMotion
      );
      beatY.value = withDelay(
        OVERLAP.uiContentMs,
        withTiming(0, { duration: MS.move, easing: EASE.enterSoft })
      );
    }
    return () => {
      cancelAnimation(beatO);
      cancelAnimation(beatY);
    };
  }, [i, visible, reduced, beatO, beatY]);

  const beatCopyStyle = useAnimatedStyle(() => ({
    opacity: beatO.value,
    transform: [{ translateY: beatY.value }],
  }));

  const earnedStars = useMemo(() => totalStarsEarned(save), [save]);
  const totalPossibleStars = useMemo(() => maxStars(), []);
  const defeatedOverlords = useMemo(() => defeatedFinaleBossesOf(save).length, [save]);
  const favoriteFighter = useMemo(() => favoriteFighterOf(save), [save]);
  const rescuedCrew = save.unlockedFighters.length > 0 ? save.unlockedFighters : [save.selectedFighter];
  const rescuedCount = rescuedCrew.length;
  const activeStageH =
    beat.scene === 'reunion' && rescuedCount > 8
      ? Math.round(Math.max(256, Math.min(352, winH * 0.42)))
      : stageH;

  const doneFiredRef = React.useRef(false);
  useEffect(() => {
    if (visible) doneFiredRef.current = false;
  }, [visible]);

  const finishOnce = useCallback(
    (after?: () => void) => {
      if (doneFiredRef.current || modal.closing) return;
      doneFiredRef.current = true;
      onDone();
      after?.();
    },
    [modal.closing, onDone]
  );

  const advance = useCallback(() => {
    setPaused(false);
    if (last) {
      if (doneFiredRef.current || modal.closing) return;
      sfx('confirm');
      finishOnce();
    } else {
      sfx('click');
      setI(cur => Math.min(STORY_ENDING_BEATS.length - 1, cur + 1));
    }
  }, [last, modal.closing, finishOnce]);

  const handleSkip = useCallback(() => {
    if (doneFiredRef.current || modal.closing) return;
    sfx('click');
    finishOnce();
  }, [modal.closing, finishOnce]);

  const togglePause = useCallback(() => {
    sfx('click');
    setPaused(p => !p);
  }, []);

  // Unified web keyboard shortcuts (`Enter`/`Space` advance or resume, `Esc` pause/resume)
  useKeyboardNav({
    enabled: visible,
    priority: KEY_PRIORITY.OVERLAY,
    onCancel: togglePause,
    onConfirm: () => {
      if (paused) {
        sfx('click');
        setPaused(false);
      } else {
        advance();
      }
    },
  });

  if (!modal.rendered) return null;

  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent onRequestClose={handleSkip}>
      <Animated.View
        testID="story-ending-modal"
        pointerEvents={modal.closing ? 'none' : 'auto'}
        style={[
          st.root,
          modal.backdropStyle,
          {
            backgroundColor: NIGHT,
            paddingTop: insets.top + 8,
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        {/* Deep-navy Paper Theater curtain stage backdrop */}
        <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
          <TheaterCurtain
            curtainIntensity="compact"
            showPedestal={false}
            showSpotlight
            showStars
            style={StyleSheet.absoluteFillObject}
          />
        </View>

        <View style={st.topRow}>
          <TouchableOpacity
            testID="ending-pause"
            onPress={togglePause}
            style={st.pauseBtn}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={paused ? 'Resume ending' : 'Pause ending'}
          >
            <View pointerEvents="none" style={st.pauseBtnStitch} />
            <Text style={st.pauseText}>{paused ? '▶' : 'II'}</Text>
          </TouchableOpacity>
          <View style={st.dots}>
            {STORY_ENDING_BEATS.map((_, k) => (
              <View key={k} style={[st.dot, k === i && st.dotOn, k < i && st.dotDone]} />
            ))}
          </View>
          <TouchableOpacity
            testID="ending-skip"
            onPress={handleSkip}
            style={st.skipBtn}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Skip ending ceremony"
          >
            <View pointerEvents="none" style={st.skipBtnStitch} />
            <Text style={st.skipText}>Skip</Text>
          </TouchableOpacity>
        </View>

        {paused && (
          <TouchableOpacity
            testID="ending-paused-pill"
            onPress={togglePause}
            style={st.pausedPill}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Text style={st.pausedPillText}>PAUSED — Tap to resume</Text>
          </TouchableOpacity>
        )}

        <ScrollView style={st.scrollView} contentContainerStyle={st.scroll} bounces={false}>
          <CorrugatedFrame
            innerTone="navy"
            framePadding={7}
            corrugatedDepth={6}
            radius={18}
            showStackedPages={false}
            style={{ width: stageFrameW, alignSelf: 'center' }}
            innerStyle={[st.stageInner, { height: activeStageH }]}
          >
            {beat.scene === 'star_restored' && (
              <StarRestoredScene width={stageInnerW} height={activeStageH} reduced={reduced} paused={paused} />
            )}
            {beat.scene === 'reunion' && (
              <ReunionScene
                crew={rescuedCrew}
                width={stageInnerW}
                height={activeStageH}
                reduced={reduced}
                paused={paused}
              />
            )}
            {beat.scene === 'credits' && (
              <CreditsScene fighter={favoriteFighter} reduced={reduced} paused={paused} />
            )}
          </CorrugatedFrame>

          <Animated.View style={[st.words, beatCopyStyle]}>
            <PaperRibbon
              tone="gold"
              size="xs"
              stitched
              label={beat.eyebrow.toUpperCase()}
              style={st.eyebrowRibbon}
              textStyle={st.eyebrowRibbonText}
            />
            <PaperTitle
              testID="ending-title"
              text={beat.title}
              size={24}
              color={PAPER.goldLight}
              outlineColor={PAPER.ink}
              extrudeColor={PAPER.corrugatedDark}
              outlineWidth={2.4}
              extrudeDepth={2.4}
              wrap
            />
            <Text style={st.body}>{beat.body}</Text>
          </Animated.View>

          {beat.scene === 'reunion' && (
            <Animated.View testID="ending-stats" style={[st.statsGrid, beatCopyStyle]}>
              <PaperSurface
                testID="ending-stat-stars"
                tone="cream"
                stitched
                elevation="sm"
                radius={12}
                style={st.statCard}
                contentStyle={st.statCardContent}
              >
                <View style={st.statIconChip}>
                  <Icon name="lorc/flat-star" size={16} color={PAPER.goldDark} />
                </View>
                <Text style={st.statValue}>{earnedStars} / {totalPossibleStars}</Text>
                <Text style={st.statLabel}>Stars</Text>
              </PaperSurface>
              <PaperSurface
                testID="ending-stat-favorite"
                tone="cream"
                stitched
                elevation="sm"
                radius={12}
                style={st.statCard}
                contentStyle={st.statCardContent}
              >
                <View style={st.statIconChip}>
                  <Icon name="lorc/crown" size={16} color={PAPER.goldDark} />
                </View>
                <Text style={st.statValue} numberOfLines={1}>{favoriteFighter}</Text>
                <Text style={st.statLabel}>Favorite Fighter</Text>
              </PaperSurface>
              <PaperSurface
                testID="ending-stat-sets"
                tone="cream"
                stitched
                elevation="sm"
                radius={12}
                style={st.statCard}
                contentStyle={st.statCardContent}
              >
                <View style={st.statIconChip}>
                  <Icon name="lorc/checked-shield" size={16} color={PAPER.teal} />
                </View>
                <Text style={st.statValue}>{save.bountyStats.totalSets.toLocaleString()}</Text>
                <Text style={st.statLabel}>Matches Made</Text>
              </PaperSurface>
            </Animated.View>
          )}

          {beat.scene === 'credits' && (
            <Animated.View testID="ending-credits-card" style={[st.creditsWrap, beatCopyStyle]}>
              <WashiTape variant="gold" angle={-3} width={64} height={15} style={st.creditsTape} />
              <PaperSurface
                tone="cream"
                stitched
                foldedCorner="br"
                elevation="md"
                radius={14}
                style={st.creditsPaper}
                contentStyle={st.creditsContent}
              >
                <Text style={st.creditsTitle}>NSHAPES · THE ALIEN INVASION</Text>
                <Text style={st.creditsLine}>
                  {LEVELS.length} Campaign Battles · {defeatedOverlords}/3 Supreme Overlords · {rescuedCount} Rescued {rescuedCount === 1 ? 'Friend' : 'Friends'}
                </Text>
                <Text style={st.creditsNote}>S.S. Galaxy Noggin unplugged! Built with joy for fast eyes, bold builds, and clever Matches.</Text>
              </PaperSurface>
            </Animated.View>
          )}
        </ScrollView>

        <View style={st.footer}>
          <View style={st.footerInner}>
            {last && onOpenSummit && (
              <StitchedButton
                testID="ending-summit"
                onPress={() => {
                  if (doneFiredRef.current || modal.closing) return;
                  sfx('confirm');
                  finishOnce(onOpenSummit);
                }}
                variant="gold"
                size="lg"
                fullWidth
                icon="delapouite/falling-star"
                label="Climb Starfall Summit"
                textStyle={st.ctaText}
              />
            )}
            <StitchedButton
              testID={last ? 'ending-done' : 'ending-next'}
              onPress={advance}
              variant={last && onOpenSummit ? 'cream' : 'gold'}
              size={last && onOpenSummit ? 'md' : 'lg'}
              fullWidth
              label={last ? 'Back to Map' : 'Continue'}
              textStyle={[st.ctaText, last && onOpenSummit && st.ctaSecondaryText]}
            />
          </View>
        </View>
      </Animated.View>
    </MotionModal>
  );
};

const StarRestoredScene: React.FC<{ width: number; height: number; reduced: boolean; paused: boolean }> = ({
  width,
  height,
  reduced,
  paused,
}) => {
  const hydraOpacity = useSharedValue(reduced ? 0.28 : 0.92);
  const starScale = useSharedValue(reduced ? 1 : 0.45);
  const starOpacity = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      hydraOpacity.value = 0.28;
      starOpacity.value = withTiming(1, { duration: reducedMs(MS.move), easing: EASE.ui, ...STAYS });
      starScale.value = 1;
      return () => {
        cancelAnimation(hydraOpacity);
        cancelAnimation(starOpacity);
        cancelAnimation(starScale);
      };
    }
    hydraOpacity.value = withTiming(0.28, { duration: MS.hero, easing: EASE.exitSoft });
    starOpacity.value = withDelay(MS.quick, withTiming(1, { duration: MS.move, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    starScale.value = withDelay(MS.quick, withSpring(1, SPRING.playful));
    return () => {
      cancelAnimation(hydraOpacity);
      cancelAnimation(starOpacity);
      cancelAnimation(starScale);
    };
  }, [reduced, hydraOpacity, starOpacity, starScale]);

  const hydraStyle = useAnimatedStyle(() => ({ opacity: hydraOpacity.value }));
  const starStyle = useAnimatedStyle(() => ({
    opacity: starOpacity.value,
    transform: [{ scale: starScale.value }],
  }));

  return (
    <View style={st.sceneFill}>
      {SKY_STARS.map(([x, y, s], k) => (
        <View
          key={k}
          style={[
            st.skyStar,
            {
              left: x * width,
              top: y * height,
              width: s + 1,
              height: s + 1,
              borderRadius: (s + 1) / 2,
              backgroundColor: k % 2 === 0 ? PAPER.goldLight : PAPER.cream,
            },
          ]}
        />
      ))}
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Polygon
          points={`0,${height} ${width * 0.28},${height * 0.42} ${width * 0.6},${height}`}
          fill={SUMMIT_DUSK}
          stroke="#55748D"
          strokeWidth={1.6}
        />
        <Polygon
          points={`${width * 0.42},${height} ${width * 0.78},${height * 0.36} ${width},${height}`}
          fill="#223549"
          stroke="#49657D"
          strokeWidth={1.6}
        />
      </Svg>
      <Animated.View style={[st.starMedallion, starStyle]}>
        <View pointerEvents="none" style={st.starMedallionStitch} />
        <Icon name="delapouite/star-formation" size={64} color={GOLD} />
      </Animated.View>
      <Animated.View style={[st.hydraFadeWrap, hydraStyle]}>
        <LivingBreath seedKey="ending-overlord" size={76} active={!paused}>
          <EnemyAvatar
            enemy={{
              name: 'All the Brains',
              icon: 'lorc/brain',
              tier: 4,
              alienSlug: 'all-the-brains',
            } as { name: string; icon: 'lorc/brain'; tier: number }}
            size={76}
            mood="cornered"
            animate={false}
            lightweight
          />
        </LivingBreath>
      </Animated.View>
    </View>
  );
};

const ReunionFriendChip: React.FC<{
  name: CharacterName;
  index: number;
  total: number;
  avatarSize: number;
  chipWidth: number;
  nameFontSize: number;
  reduced: boolean;
  paused: boolean;
}> = ({ name, index, total, avatarSize, chipWidth, nameFontSize, reduced, paused }) => {
  const delay = staggerDelay(index, total, STAGGER.item);
  const o = useSharedValue(reduced ? 0 : 0);
  const y = useSharedValue(reduced ? 0 : 18);
  const sx = useSharedValue(1);
  const sy = useSharedValue(reduced ? 1 : 0.84);

  useEffect(() => {
    if (reduced) {
      y.value = 0;
      sx.value = 1;
      sy.value = 1;
      o.value = withTiming(1, { duration: reducedMs(MS.move), easing: EASE.ui, ...STAYS });
    } else {
      o.value = withDelay(delay, withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
      y.value = withDelay(
        delay,
        withSequence(
          withTiming(-6, { duration: MS.quick, easing: EASE.enter }),
          withSpring(0, SPRING.playful)
        )
      );
      // Celebratory volume-preserving landing squash & spring recovery
      sy.value = withDelay(
        delay,
        withSequence(
          withTiming(1.12, { duration: MS.feedback, easing: EASE.enter }),
          withTiming(0.88, { duration: OVERLAP.secondaryMs, easing: EASE.ui }),
          withSpring(1, SPRING.lively)
        )
      );
      sx.value = withDelay(
        delay,
        withSequence(
          withTiming(1 / 1.12, { duration: MS.feedback, easing: EASE.enter }),
          withTiming(1 / 0.88, { duration: OVERLAP.secondaryMs, easing: EASE.ui }),
          withSpring(1, SPRING.lively)
        )
      );
    }
    return () => {
      cancelAnimation(o);
      cancelAnimation(y);
      cancelAnimation(sx);
      cancelAnimation(sy);
    };
  }, [delay, reduced, o, y, sx, sy]);

  const chipStyle = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: y.value }, { scaleX: sx.value }, { scaleY: sy.value }],
  }));

  return (
    <Animated.View testID={`ending-crew-${name}`} style={[st.crewChip, { width: chipWidth }, chipStyle]}>
      <LivingBreath seedKey={`ending-reunion-${name}`} size={avatarSize} active={!paused} amplitude={0.036}>
        <FighterAvatar character={name} size={avatarSize} mood="victory" animate={false} />
      </LivingBreath>
      <View style={[st.crewNamePill, { maxWidth: chipWidth }]}>
        <Text style={[st.crewName, { fontSize: nameFontSize }]} numberOfLines={1}>{name}</Text>
      </View>
    </Animated.View>
  );
};

const ReunionScene: React.FC<{
  crew: readonly CharacterName[];
  width: number;
  height: number;
  reduced: boolean;
  paused: boolean;
}> = ({
  crew,
  width,
  height,
  reduced,
  paused,
}) => {
  const plateO = useSharedValue(reduced ? 1 : 0);
  const plateS = useSharedValue(reduced ? 1 : 1.09);

  useEffect(() => {
    if (reduced) {
      plateO.value = withTiming(1, { duration: reducedMs(MS.move), easing: EASE.ui, ...STAYS });
      plateS.value = 1;
      return () => {
        cancelAnimation(plateO);
        cancelAnimation(plateS);
      };
    }
    plateO.value = withTiming(1, { duration: MS.move, easing: EASE.ui, ...STAYS });
    plateS.value = withTiming(1, { duration: MS.panel, easing: EASE.enterSoft });
    return () => {
      cancelAnimation(plateO);
      cancelAnimation(plateS);
    };
  }, [reduced, plateO, plateS]);

  const plateStyle = useAnimatedStyle(() => ({
    opacity: plateO.value,
    transform: [{ scale: plateS.value }],
  }));

  // Scale the multi-row wrapping reunion grid cleanly for 6, 10, or 14+ rescued friends with zero clipping
  const count = crew.length;
  const cols = count <= 6 ? 3 : count <= 10 ? 4 : width >= 350 ? 5 : 4;
  const rows = Math.max(1, Math.ceil(count / cols));
  const rowGap = count > 10 ? 4 : count > 6 ? 5 : 6;
  const columnGap = count > 10 ? 5 : count > 6 ? 6 : 8;
  const padTop = count > 10 ? 10 : count > 6 ? 20 : 44;
  const padBottom = count > 10 ? 6 : 8;
  const padH = count > 10 ? 8 : 12;
  const chipWidth =
    count <= 6
      ? 92
      : Math.max(58, Math.min(82, Math.floor((width - padH * 2 - (cols - 1) * columnGap) / cols)));
  const maxAvatarForHeight = Math.floor((height - padTop - padBottom - (rows - 1) * rowGap) / rows) - 20;
  const avatarSize =
    count <= 6
      ? Math.max(46, Math.min(62, maxAvatarForHeight))
      : count <= 10
        ? Math.max(38, Math.min(50, maxAvatarForHeight))
        : Math.max(32, Math.min(46, maxAvatarForHeight));
  const nameFontSize = count > 10 ? 9.5 : 10.5;

  return (
    <View style={[st.sceneFill, st.reunionWrap, { paddingHorizontal: padH, paddingTop: padTop, paddingBottom: padBottom }]}>
      <Animated.View style={[StyleSheet.absoluteFill, plateStyle]} pointerEvents="none">
        <Image
          testID="story-ending-backdrop"
          source={STORY_ENDING_PLATE}
          resizeMode="cover"
          style={st.backdropImage}
        />
        <View style={st.reunionScrim} />
      </Animated.View>
      <View testID="ending-crew-grid" style={[st.crewRow, { rowGap, columnGap }]}>
        {crew.map((name, idx) => (
          <ReunionFriendChip
            key={name}
            name={name}
            index={idx}
            total={crew.length}
            avatarSize={avatarSize}
            chipWidth={chipWidth}
            nameFontSize={nameFontSize}
            reduced={reduced}
            paused={paused}
          />
        ))}
      </View>
    </View>
  );
};

const CreditsScene: React.FC<{ fighter: CharacterName; reduced: boolean; paused: boolean }> = ({
  fighter,
  reduced,
  paused,
}) => {
  const ringO = useSharedValue(0);
  const ringS = useSharedValue(reduced ? 1 : 0.86);
  const pillO = useSharedValue(0);
  const pillY = useSharedValue(reduced ? 0 : 10);

  useEffect(() => {
    if (reduced) {
      ringS.value = 1;
      pillY.value = 0;
      ringO.value = withTiming(1, { duration: reducedMs(MS.move), easing: EASE.ui, ...STAYS });
      pillO.value = withTiming(1, { duration: reducedMs(MS.move), easing: EASE.ui, ...STAYS });
    } else {
      ringO.value = withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS });
      ringS.value = withSpring(1, SPRING.lively);
      pillO.value = withDelay(
        OVERLAP.secondaryMs,
        withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }),
        STAYS.reduceMotion
      );
      pillY.value = withDelay(
        OVERLAP.secondaryMs,
        withTiming(0, { duration: MS.quick, easing: EASE.enter })
      );
    }
    return () => {
      cancelAnimation(ringO);
      cancelAnimation(ringS);
      cancelAnimation(pillO);
      cancelAnimation(pillY);
    };
  }, [reduced, ringO, ringS, pillO, pillY]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringO.value,
    transform: [{ scale: ringS.value }],
  }));
  const pillStyle = useAnimatedStyle(() => ({
    opacity: pillO.value,
    transform: [{ translateY: pillY.value }],
  }));

  return (
    <View style={[st.sceneFill, st.creditsStage]}>
      <Image
        source={STORY_ENDING_PLATE}
        resizeMode="cover"
        style={[st.backdropImage, { opacity: 0.34 }]}
      />
      <Animated.View style={[st.trophyRing, ringStyle]}>
        <View pointerEvents="none" style={st.trophyRingStitch} />
        <LivingBreath seedKey={`ending-champion-${fighter}`} size={92} active={!paused} amplitude={0.036}>
          <FighterAvatar character={fighter} size={92} mood="victory" animate={false} />
        </LivingBreath>
      </Animated.View>
      <Animated.View style={pillStyle}>
        <PaperRibbon
          tone="gold"
          size="sm"
          stitched
          icon="lorc/trophy"
          label="CHAMPION OF EARTH · ARMADA OUTSMARTED"
          style={st.crownRibbon}
          textStyle={st.crownPillText}
        />
      </Animated.View>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', position: 'relative' },
  topRow: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 12, zIndex: 3 },
  pauseBtn: {
    position: 'absolute',
    left: 10,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraft,
    borderBottomColor: PAPER.corrugated,
    backgroundColor: PAPER.navySurface,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  pauseBtnStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 19,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchLight,
  },
  pauseText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '900', fontSize: 13 },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(251, 246, 234, 0.25)', borderWidth: 1, borderColor: 'rgba(251, 246, 234, 0.14)' },
  dotOn: { width: 22, backgroundColor: GOLD, borderColor: PAPER.goldEdge },
  dotDone: { backgroundColor: PAPER.goldDark, borderColor: PAPER.goldEdge },
  skipBtn: {
    position: 'absolute',
    right: 10,
    minWidth: 52,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.navyBorder,
    borderBottomColor: '#121B24',
    backgroundColor: PAPER.navySurface,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  skipBtnStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchLight,
  },
  skipText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '800', fontSize: 13.5 },
  pausedPill: {
    marginTop: 4,
    backgroundColor: PAPER.navySurface,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: GOLD,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    zIndex: 3,
    ...PAPER_SHADOW.sm,
  },
  pausedPillText: { fontFamily: DISPLAY_FONT, color: PAPER.goldLight, fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  scrollView: { flex: 1, width: '100%', zIndex: 2 },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 8 },
  stageInner: { overflow: 'hidden', borderColor: DARK.goldEdge(0.45) },
  sceneFill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backdropImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  reunionScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(28, 24, 18, 0.14)' },
  skyStar: { position: 'absolute', backgroundColor: PAPER.goldLight, opacity: 0.88 },
  starMedallion: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: 'rgba(242, 199, 68, 0.16)',
    borderWidth: 3,
    borderColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.md,
  },
  starMedallionStitch: {
    position: 'absolute',
    top: 5,
    right: 5,
    bottom: 5,
    left: 5,
    borderRadius: 51,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(249, 223, 123, 0.65)',
  },
  hydraFadeWrap: { position: 'absolute', bottom: 10, right: 16 },
  reunionWrap: { paddingHorizontal: 12, paddingTop: 44, justifyContent: 'flex-end', paddingBottom: 8 },
  crewRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 6, columnGap: 8 },
  crewChip: { alignItems: 'center', width: 92, gap: 3 },
  crewNamePill: {
    backgroundColor: 'rgba(70, 56, 44, 0.9)',
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: PAPER.goldLight,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    maxWidth: 92,
  },
  crewName: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '800', fontSize: 10.5 },
  creditsStage: { gap: 12, paddingHorizontal: 8 },
  trophyRing: {
    width: 122,
    height: 122,
    borderRadius: 61,
    backgroundColor: PAPER.navySurface,
    borderWidth: 3,
    borderColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.md,
  },
  trophyRingStitch: {
    position: 'absolute',
    top: 5,
    right: 5,
    bottom: 5,
    left: 5,
    borderRadius: 56,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(249, 223, 123, 0.6)',
  },
  crownRibbon: { alignSelf: 'center', maxWidth: '100%' },
  crownPillText: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 11, letterSpacing: 0.8 },
  words: { alignItems: 'center', gap: 6, maxWidth: 420 },
  eyebrowRibbon: { alignSelf: 'center' },
  eyebrowRibbonText: { fontSize: 10.5, letterSpacing: 1.4 },
  body: { fontFamily: BODY_FONT, color: PAPER.creamMuted, fontSize: 15, lineHeight: 21, textAlign: 'center', flexShrink: 1 },
  statsGrid: { flexDirection: 'row', gap: 8, width: '100%', maxWidth: 440 },
  statCard: { flex: 1, minWidth: 0 },
  statCardContent: {
    alignItems: 'center',
    gap: 4,
    paddingVertical: 11,
    paddingHorizontal: 6,
  },
  statIconChip: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.2,
    borderColor: PAPER.kraftDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    fontFamily: MONO_FONT,
    color: PAPER.ink,
    fontWeight: '900',
    fontSize: 14,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  statLabel: { fontFamily: BODY_FONT, color: PAPER.inkMuted, fontWeight: '700', fontSize: 10.5, textAlign: 'center', flexShrink: 1 },
  creditsWrap: {
    position: 'relative',
    width: '100%',
    maxWidth: 440,
    paddingTop: 8,
  },
  creditsTape: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    zIndex: 12,
  },
  creditsPaper: {
    width: '100%',
  },
  creditsContent: {
    padding: 16,
    paddingTop: 18,
    alignItems: 'center',
    gap: 6,
  },
  creditsTitle: { fontFamily: DISPLAY_FONT, color: PAPER.teal, fontWeight: '900', letterSpacing: 1.6, fontSize: 13.5, textAlign: 'center' },
  creditsLine: { fontFamily: BODY_FONT, color: PAPER.ink, fontWeight: '800', fontSize: 13, textAlign: 'center', flexShrink: 1 },
  creditsNote: { fontFamily: BODY_FONT, color: PAPER.inkMuted, fontSize: 12, textAlign: 'center', fontStyle: 'italic', flexShrink: 1 },
  footer: {
    alignSelf: 'stretch',
    paddingHorizontal: 20,
    paddingTop: 8,
    alignItems: 'center',
    backgroundColor: 'rgba(30, 44, 58, 0.9)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(242, 199, 68, 0.16)',
    zIndex: 3,
  },
  footerInner: { width: '100%', maxWidth: 440, gap: 8 },
  ctaText: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 16, letterSpacing: 1.2, textTransform: 'uppercase' },
  ctaSecondaryText: { fontSize: 14.5 },
});

export default StoryEndingModal;
