/**
 * Campaign Ending Ceremony (`5-5` clear): Star Restored -> Crew Reunion -> Credits & Summit CTA.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Polygon } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { CorrugatedFrame, PaperRibbon, PaperSurface, PaperTitle, StitchedButton, WashiTape } from '@/components/papercraft';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  EASE, MS, OVERLAP, SPRING, STAGGER, reducedFadeMs, reducedStaggerDelay,
  stayDelay, stayTiming, volumeScale,
} from '@/utils/motion';
import { band, sfx } from '@/audio';
import { prefetchImageSource } from '@/utils/imagePreload';
import type { CharacterName } from '@/types';
import type { AdventureSave } from '../types';
import { LEVELS } from '../data/levels';
import { STORY_ENDING_BEATS } from '../data/story';
import { defeatedFinaleBossesOf, maxStars, totalStarsEarned } from '../progress';
import { LivingBreath } from './CompanionBubble';
import { Rise, SkyStars, StoryFooterBar, StoryTopBar, TheaterBackdrop, cancelAll, insetStitchStyle, sb } from './storybookChrome';
import { DARK } from './ui';

const STORY_ENDING_PLATE = require('../../../assets/backdrops/story-ending-plate.webp');
const SKY_STARS: readonly [number, number, number][] = [
  [0.1, 0.12, 3], [0.24, 0.22, 2], [0.38, 0.09, 2], [0.5, 0.16, 3],
  [0.64, 0.1, 2], [0.78, 0.24, 2], [0.89, 0.12, 3], [0.16, 0.36, 2],
];

const favoriteFighterOf = (save: AdventureSave): CharacterName => {
  const entries = Object.entries(save.bountyStats.fighterWins ?? {}) as [CharacterName, number][];
  entries.sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  return entries[0]?.[0] ?? save.selectedFighter;
};

const StoryEndingModal: React.FC<{ visible: boolean; save: AdventureSave; onDone: () => void; onOpenSummit?: () => void }> = ({
  visible, save, onDone, onOpenSummit,
}) => {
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

  const beatO = useSharedValue(1), beatY = useSharedValue(0), stageO = useSharedValue(1);
  useEffect(() => {
    if (!visible) return;
    void prefetchImageSource(STORY_ENDING_PLATE);
    setI(0); setPaused(false); band.finale(true);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    stageO.value = 0;
    stageO.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.quick) : MS.quick, easing: EASE.ui });
    beatO.value = 0; beatY.value = reduced ? 0 : 12;
    if (reduced) {
      beatO.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
    } else {
      beatO.value = stayDelay(OVERLAP.uiContentMs, stayTiming(1, { duration: MS.quick, easing: EASE.ui }));
      beatY.value = withDelay(OVERLAP.uiContentMs, withTiming(0, { duration: MS.move, easing: EASE.enterSoft }));
    }
    return () => cancelAll(beatO, beatY, stageO);
  }, [i, visible, reduced, beatO, beatY, stageO]);

  const beatCopyStyle = useAnimatedStyle(() => ({ opacity: beatO.value, transform: [{ translateY: beatY.value }] }));
  const stageCrossfadeStyle = useAnimatedStyle(() => ({ opacity: stageO.value }));
  const earnedStars = useMemo(() => totalStarsEarned(save), [save]);
  const totalPossibleStars = useMemo(() => maxStars(), []);
  const defeatedOverlords = useMemo(() => defeatedFinaleBossesOf(save).length, [save]);
  const favoriteFighter = useMemo(() => favoriteFighterOf(save), [save]);
  const rescuedCrew = save.unlockedFighters.length > 0 ? save.unlockedFighters : [save.selectedFighter];
  const rescuedCount = rescuedCrew.length;
  const activeStageH = beat.scene === 'reunion' && rescuedCount > 8 ? Math.round(Math.max(256, Math.min(352, winH * 0.42))) : stageH;

  const doneFiredRef = useRef(false);
  useEffect(() => { if (visible) doneFiredRef.current = false; }, [visible]);
  const finishOnce = useCallback((after?: () => void) => {
    if (doneFiredRef.current || modal.closing) return;
    doneFiredRef.current = true; onDone(); after?.();
  }, [modal.closing, onDone]);
  const advance = useCallback(() => {
    setPaused(false);
    if (last) { if (!doneFiredRef.current && !modal.closing) { sfx('confirm'); finishOnce(); } }
    else { sfx('click'); setI(cur => Math.min(STORY_ENDING_BEATS.length - 1, cur + 1)); }
  }, [last, modal.closing, finishOnce]);
  const handleSkip = useCallback(() => { if (!doneFiredRef.current && !modal.closing) { sfx('click'); finishOnce(); } }, [modal.closing, finishOnce]);
  const togglePause = useCallback(() => { sfx('click'); setPaused(p => !p); }, []);

  useKeyboardNav({ enabled: visible, priority: KEY_PRIORITY.OVERLAY, onCancel: togglePause, onConfirm: () => { if (paused) { sfx('click'); setPaused(false); } else advance(); } });
  if (!modal.rendered) return null;

  const statItems: readonly { testID: string; icon: IconName; color: string; value: string; label: string; clamp?: boolean }[] = [
    { testID: 'ending-stat-stars', icon: 'lorc/flat-star', color: PAPER.goldDark, value: `${earnedStars} / ${totalPossibleStars}`, label: 'Stars' },
    { testID: 'ending-stat-favorite', icon: 'lorc/crown', color: PAPER.goldDark, value: favoriteFighter, label: 'Favorite Fighter', clamp: true },
    { testID: 'ending-stat-sets', icon: 'lorc/checked-shield', color: PAPER.teal, value: save.bountyStats.totalSets.toLocaleString(), label: 'Matches Made' },
  ];

  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent onRequestClose={handleSkip}>
      <Animated.View testID="story-ending-modal" pointerEvents={modal.closing ? 'none' : 'auto'} style={[st.root, modal.backdropStyle, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) }]}>
        <TheaterBackdrop showStars />
        <Animated.View style={[st.panelWrap, modal.panelStyle]}>
          <StoryTopBar prefix="ending" count={STORY_ENDING_BEATS.length} index={i} paused={paused} pauseLabel={paused ? 'Resume ending' : 'Pause ending'} skipLabel="Skip ending ceremony" onTogglePause={togglePause} onSkip={handleSkip} />

          <Animated.View style={[st.contentHost, modal.contentStyle]}>
            <ScrollView style={st.scrollView} contentContainerStyle={st.scroll} bounces={false}>
              <CorrugatedFrame innerTone="navy" framePadding={7} corrugatedDepth={6} radius={18} showStackedPages={false} style={{ width: stageFrameW, alignSelf: 'center' }} innerStyle={[st.stageInner, { height: activeStageH }]}>
                <Animated.View style={[st.sceneFill, stageCrossfadeStyle]}>
                  {beat.scene === 'star_restored' && <StarRestoredScene width={stageInnerW} height={activeStageH} reduced={reduced} paused={paused} />}
                  {beat.scene === 'reunion' && <ReunionScene crew={rescuedCrew} width={stageInnerW} height={activeStageH} reduced={reduced} paused={paused} />}
                  {beat.scene === 'credits' && <CreditsScene fighter={favoriteFighter} reduced={reduced} paused={paused} />}
                </Animated.View>
              </CorrugatedFrame>

              <Animated.View style={[st.words, beatCopyStyle]}>
                <PaperRibbon tone="gold" size="xs" stitched label={beat.eyebrow.toUpperCase()} style={st.eyebrowRibbon} textStyle={st.eyebrowRibbonText} />
                <PaperTitle testID="ending-title" text={beat.title} size={24} color={PAPER.goldLight} outlineColor={PAPER.ink} extrudeColor={PAPER.corrugatedDark} outlineWidth={2.4} extrudeDepth={2.4} wrap />
                <Text style={st.body}>{beat.body}</Text>
              </Animated.View>

              {beat.scene === 'reunion' && (
                <Animated.View testID="ending-stats" style={[st.statsGrid, beatCopyStyle]}>
                  {statItems.map(item => (
                    <PaperSurface key={item.testID} testID={item.testID} tone="cream" stitched elevation="sm" radius={12} style={st.statCard} contentStyle={st.statCardContent}>
                      <View style={st.statIconChip}><Icon name={item.icon} size={16} color={item.color} /></View>
                      <Text style={st.statValue} numberOfLines={item.clamp ? 1 : undefined}>{item.value}</Text>
                      <Text style={st.statLabel}>{item.label}</Text>
                    </PaperSurface>
                  ))}
                </Animated.View>
              )}

              {beat.scene === 'credits' && (
                <Animated.View testID="ending-credits-card" style={[st.creditsWrap, beatCopyStyle]}>
                  <WashiTape variant="gold" angle={-3} width={64} height={15} style={st.creditsTape} />
                  <PaperSurface tone="cream" stitched foldedCorner="br" elevation="md" radius={14} style={st.creditsPaper} contentStyle={st.creditsContent}>
                    <Text style={st.creditsTitle}>TRIOEVO · THE ALIEN INVASION</Text>
                    <Text style={st.creditsLine}>{LEVELS.length} Campaign Battles · {defeatedOverlords}/3 Supreme Overlords · {rescuedCount} Rescued {rescuedCount === 1 ? 'Friend' : 'Friends'}</Text>
                    <Text style={st.creditsNote}>S.S. Galaxy Noggin unplugged! Built with joy for fast eyes, bold builds, and clever Matches.</Text>
                  </PaperSurface>
                </Animated.View>
              )}
            </ScrollView>

            <StoryFooterBar>
              {last && onOpenSummit && (
                <StitchedButton testID="ending-summit" onPress={() => { if (!doneFiredRef.current && !modal.closing) { sfx('confirm'); finishOnce(onOpenSummit); } }} variant="gold" size="lg" fullWidth icon="delapouite/falling-star" label="Climb Starfall Summit" textStyle={sb.ctaText} />
              )}
              <StitchedButton testID={last ? 'ending-done' : 'ending-next'} onPress={advance} variant={last && onOpenSummit ? 'cream' : 'gold'} size={last && onOpenSummit ? 'md' : 'lg'} fullWidth label={last ? 'Back to Map' : 'Continue'} textStyle={[sb.ctaText, last && onOpenSummit && st.ctaSecondaryText]} />
            </StoryFooterBar>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </MotionModal>
  );
};

const StarRestoredScene: React.FC<{ width: number; height: number; reduced: boolean; paused: boolean }> = ({ width, height, reduced, paused }) => {
  const hydraO = useSharedValue(reduced ? 0.28 : 0.92), starS = useSharedValue(reduced ? 1 : 0.45), starO = useSharedValue(0);
  useEffect(() => {
    if (paused) { cancelAll(hydraO, starO, starS); return; }
    if (reduced) { hydraO.value = 0.28; starS.value = 1; starO.value = stayTiming(1, { duration: reducedFadeMs(MS.move), easing: EASE.ui }); }
    else {
      hydraO.value = withTiming(0.28, { duration: MS.hero, easing: EASE.exitSoft });
      starO.value = stayDelay(MS.quick, stayTiming(1, { duration: MS.move, easing: EASE.ui }));
      starS.value = withDelay(MS.quick, withSpring(1, SPRING.playful));
    }
    return () => cancelAll(hydraO, starO, starS);
  }, [reduced, paused, hydraO, starO, starS]);

  const hydraStyle = useAnimatedStyle(() => ({ opacity: hydraO.value }));
  const starStyle = useAnimatedStyle(() => ({ opacity: starO.value, transform: [{ scale: starS.value }] }));
  return (
    <View style={st.sceneFill}>
      <SkyStars stars={SKY_STARS} width={width} height={height} opacity={0.88} />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Polygon points={`0,${height} ${width * 0.28},${height * 0.42} ${width * 0.6},${height}`} fill="#2A4056" stroke="#55748D" strokeWidth={1.6} />
        <Polygon points={`${width * 0.42},${height} ${width * 0.78},${height * 0.36} ${width},${height}`} fill="#223549" stroke="#49657D" strokeWidth={1.6} />
      </Svg>
      <Animated.View style={[st.starMedallion, starStyle]}>
        <View pointerEvents="none" style={st.starMedallionStitch} />
        <Icon name="delapouite/star-formation" size={64} color={PAPER.gold} />
      </Animated.View>
      <Animated.View style={[st.hydraFadeWrap, hydraStyle]}>
        <LivingBreath seedKey="ending-overlord" size={76} active={!paused}>
          <EnemyAvatar enemy={{ name: 'All the Brains', icon: 'lorc/brain', tier: 4, alienSlug: 'all-the-brains' } as { name: string; icon: 'lorc/brain'; tier: number }} size={76} mood="cornered" animate={false} lightweight />
        </LivingBreath>
      </Animated.View>
    </View>
  );
};

const ReunionFriendChip: React.FC<{
  name: CharacterName; index: number; total: number; avatarSize: number; chipWidth: number; nameFontSize: number; reduced: boolean; paused: boolean;
}> = ({ name, index, total, avatarSize, chipWidth, nameFontSize, reduced, paused }) => {
  const delay = reducedStaggerDelay(index, total, STAGGER.item, reduced);
  const o = useSharedValue(0), y = useSharedValue(reduced ? 0 : 18), sy = useSharedValue(reduced ? 1 : 0.84);
  useEffect(() => {
    if (paused) { cancelAll(o, y, sy); return; }
    if (reduced) { y.value = 0; sy.value = 1; o.value = stayTiming(1, { duration: reducedFadeMs(MS.move), easing: EASE.ui }); }
    else {
      o.value = stayDelay(delay, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
      y.value = withDelay(delay, withSequence(withTiming(-6, { duration: MS.quick, easing: EASE.enter }), withSpring(0, SPRING.playful)));
      sy.value = withDelay(delay, withSequence(withTiming(1.12, { duration: MS.feedback, easing: EASE.enter }), withTiming(0.88, { duration: OVERLAP.secondaryMs, easing: EASE.ui }), withSpring(1, SPRING.lively)));
    }
    return () => cancelAll(o, y, sy);
  }, [delay, reduced, paused, o, y, sy]);

  const chipStyle = useAnimatedStyle(() => {
    const vol = volumeScale(sy.value, 1.0);
    return { opacity: o.value, transform: [{ translateY: y.value }, { scaleX: vol.scaleX }, { scaleY: vol.scaleY }] };
  });
  return (
    <Animated.View testID={`ending-crew-${name}`} style={[st.crewChip, { width: chipWidth }, chipStyle]}>
      <LivingBreath seedKey={`ending-reunion-${name}`} size={avatarSize} active={!paused} amplitude={0.036}><FighterAvatar character={name} size={avatarSize} mood="victory" animate={false} /></LivingBreath>
      <View style={[st.crewNamePill, { maxWidth: chipWidth }]}><Text style={[st.crewName, { fontSize: nameFontSize }]} numberOfLines={1}>{name}</Text></View>
    </Animated.View>
  );
};

const ReunionScene: React.FC<{ crew: readonly CharacterName[]; width: number; height: number; reduced: boolean; paused: boolean }> = ({ crew, width, height, reduced, paused }) => {
  const plateO = useSharedValue(0), plateS = useSharedValue(reduced ? 1 : 1.09);
  useEffect(() => {
    if (paused) { cancelAll(plateO, plateS); return; }
    plateO.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.move) : MS.move, easing: EASE.ui });
    plateS.value = reduced ? 1 : withTiming(1, { duration: MS.panel, easing: EASE.enterSoft });
    return () => cancelAll(plateO, plateS);
  }, [reduced, paused, plateO, plateS]);

  const plateStyle = useAnimatedStyle(() => ({ opacity: plateO.value, transform: [{ scale: plateS.value }] }));
  const count = crew.length;
  const cols = count <= 6 ? 3 : count <= 10 ? 4 : width >= 350 ? 5 : 4;
  const rows = Math.max(1, Math.ceil(count / cols));
  const rowGap = count > 10 ? 4 : count > 6 ? 5 : 6;
  const columnGap = count > 10 ? 5 : count > 6 ? 6 : 8;
  const padTop = count > 10 ? 10 : count > 6 ? 20 : 44;
  const padBottom = count > 10 ? 6 : 8;
  const padH = count > 10 ? 8 : 12;
  const chipWidth = count <= 6 ? 92 : Math.max(58, Math.min(82, Math.floor((width - padH * 2 - (cols - 1) * columnGap) / cols)));
  const [minAv, maxAv] = count <= 6 ? [46, 62] : count <= 10 ? [38, 50] : [32, 46];
  const avatarSize = Math.max(minAv, Math.min(maxAv, Math.floor((height - padTop - padBottom - (rows - 1) * rowGap) / rows) - 20));

  return (
    <View style={[st.sceneFill, st.reunionWrap, { paddingHorizontal: padH, paddingTop: padTop, paddingBottom: padBottom }]}>
      <Animated.View style={[StyleSheet.absoluteFill, plateStyle]} pointerEvents="none">
        <Image testID="story-ending-backdrop" source={STORY_ENDING_PLATE} resizeMode="cover" style={st.backdropImage} />
        <View style={st.reunionScrim} />
      </Animated.View>
      <View testID="ending-crew-grid" style={[st.crewRow, { rowGap, columnGap }]}>
        {crew.map((name, idx) => (
          <ReunionFriendChip key={name} name={name} index={idx} total={crew.length} avatarSize={avatarSize} chipWidth={chipWidth} nameFontSize={count > 10 ? 9.5 : 10.5} reduced={reduced} paused={paused} />
        ))}
      </View>
    </View>
  );
};

const CreditsScene: React.FC<{ fighter: CharacterName; reduced: boolean; paused: boolean }> = ({ fighter, reduced, paused }) => {
  const ringO = useSharedValue(0), ringS = useSharedValue(reduced ? 1 : 0.86);
  useEffect(() => {
    if (paused) { cancelAll(ringO, ringS); return; }
    ringS.value = reduced ? 1 : withSpring(1, SPRING.lively);
    ringO.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.move) : MS.quick, easing: EASE.ui });
    return () => cancelAll(ringO, ringS);
  }, [reduced, paused, ringO, ringS]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: ringO.value, transform: [{ scale: ringS.value }] }));
  return (
    <View style={[st.sceneFill, st.creditsStage]}>
      <Image source={STORY_ENDING_PLATE} resizeMode="cover" style={[st.backdropImage, { opacity: 0.34 }]} />
      <Animated.View style={[st.trophyRing, ringStyle]}>
        <View pointerEvents="none" style={st.trophyRingStitch} />
        <LivingBreath seedKey={`ending-champion-${fighter}`} size={92} active={!paused} amplitude={0.036}><FighterAvatar character={fighter} size={92} mood="victory" animate={false} /></LivingBreath>
      </Animated.View>
      <Rise delay={OVERLAP.secondaryMs} reduced={reduced} dy={10}>
        <PaperRibbon tone="gold" size="sm" stitched icon="lorc/trophy" label="CHAMPION OF EARTH · ARMADA OUTSMARTED" style={st.crownRibbon} textStyle={st.crownPillText} />
      </Rise>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER.navy, alignItems: 'center', position: 'relative' },
  panelWrap: { flex: 1, width: '100%', alignItems: 'center', zIndex: 2 },
  contentHost: { flex: 1, width: '100%', alignItems: 'center' },
  scrollView: { flex: 1, width: '100%', zIndex: 2 },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 8 },
  stageInner: { overflow: 'hidden', borderColor: DARK.goldEdge(0.45) },
  sceneFill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backdropImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  reunionScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(28, 24, 18, 0.14)' },
  starMedallion: { width: 112, height: 112, borderRadius: 56, backgroundColor: 'rgba(242, 199, 68, 0.16)', borderWidth: 3, borderColor: PAPER.gold, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.md },
  starMedallionStitch: insetStitchStyle(5, 51, 'rgba(249, 223, 123, 0.65)', 1.2),
  hydraFadeWrap: { position: 'absolute', bottom: 10, right: 16 },
  reunionWrap: { paddingHorizontal: 12, paddingTop: 44, justifyContent: 'flex-end', paddingBottom: 8 },
  crewRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 6, columnGap: 8 },
  crewChip: { alignItems: 'center', width: 92, gap: 3 },
  crewNamePill: { backgroundColor: 'rgba(70, 56, 44, 0.9)', borderRadius: 999, borderWidth: 1.2, borderColor: PAPER.goldLight, paddingHorizontal: 7, paddingVertical: 1.5, maxWidth: 92 },
  crewName: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '800', fontSize: 10.5 },
  creditsStage: { gap: 12, paddingHorizontal: 8 },
  trophyRing: { width: 122, height: 122, borderRadius: 61, backgroundColor: PAPER.navySurface, borderWidth: 3, borderColor: PAPER.gold, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.md },
  trophyRingStitch: insetStitchStyle(5, 56, 'rgba(249, 223, 123, 0.6)', 1.2),
  crownRibbon: { alignSelf: 'center', maxWidth: '100%' },
  crownPillText: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 11, letterSpacing: 0.8 },
  words: { alignItems: 'center', gap: 6, maxWidth: 420 },
  eyebrowRibbon: { alignSelf: 'center' },
  eyebrowRibbonText: { fontSize: 10.5, letterSpacing: 1.4 },
  body: { fontFamily: BODY_FONT, color: PAPER.creamMuted, fontSize: 15, lineHeight: 21, textAlign: 'center', flexShrink: 1 },
  statsGrid: { flexDirection: 'row', gap: 8, width: '100%', maxWidth: 440 },
  statCard: { flex: 1, minWidth: 0 },
  statCardContent: { alignItems: 'center', gap: 4, paddingVertical: 11, paddingHorizontal: 6 },
  statIconChip: { width: 30, height: 30, borderRadius: 15, backgroundColor: PAPER.creamDeep, borderWidth: 1.2, borderColor: PAPER.kraftDark, alignItems: 'center', justifyContent: 'center' },
  statValue: { fontFamily: MONO_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 14, textAlign: 'center', fontVariant: ['tabular-nums'], flexShrink: 1 },
  statLabel: { fontFamily: BODY_FONT, color: PAPER.inkMuted, fontWeight: '700', fontSize: 10.5, textAlign: 'center', flexShrink: 1 },
  creditsWrap: { position: 'relative', width: '100%', maxWidth: 440, paddingTop: 8 },
  creditsTape: { position: 'absolute', top: 0, alignSelf: 'center', zIndex: 12 },
  creditsPaper: { width: '100%' },
  creditsContent: { padding: 16, paddingTop: 18, alignItems: 'center', gap: 6 },
  creditsTitle: { fontFamily: DISPLAY_FONT, color: PAPER.teal, fontWeight: '900', letterSpacing: 1.6, fontSize: 13.5, textAlign: 'center' },
  creditsLine: { fontFamily: BODY_FONT, color: PAPER.ink, fontWeight: '800', fontSize: 13, textAlign: 'center', flexShrink: 1 },
  creditsNote: { fontFamily: BODY_FONT, color: PAPER.inkMuted, fontSize: 12, textAlign: 'center', fontStyle: 'italic', flexShrink: 1 },
  ctaSecondaryText: { fontSize: 14.5 },
});

export default StoryEndingModal;
