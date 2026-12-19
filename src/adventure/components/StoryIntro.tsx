/**
 * The Alien Invasion Cold-Open (3 papercraft beats: abduction -> keys -> hero).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Line, Path, Polygon, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PaperRibbon, StitchedButton } from '@/components/papercraft';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { NB3_ENV_ASSETS } from '@/components/papercraft/nb3EnvAssets';
import { NB3_SUMMIT_ASSETS } from '@/components/papercraft/nb3SummitAssets';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import {
  ARC, CREATURE_FX, EASE, HIT, IDLE_LOOP, MS, OVERLAP, PHASE, SCREEN_SHIFT, SPRING, SQUASH_TIER, STAGGER,
  reducedFadeMs, sampleArcPoint, sampleJumpArcY, stayTiming, volumeScale,
} from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { band, sfx } from '@/audio';
import type { CharacterName } from '@/types';
import { STORY, STORY_CAPTIVE_FRIENDS, STORY_RAIDER_LEVELS, getStoryIntroBackdrop, type StoryBeat } from '../data/story';
import { getLevel } from '../data/levels';
import { levelFoe } from '../data/foes';
import { LivingBreath } from './CompanionBubble';
import { GoldenKeyArt } from './RescueArt';
import { SkyStars, StoryFooterBar, StoryTopBar, TheaterBackdrop, cancelAll, insetStitchStyle, sb } from './storybookChrome';
import { INK } from './ui';

const NIGHT = PAPER.navy;
const GOLD = PAPER.gold;
const BEAM_CYAN = '#5CE1E6';
const BEAM_MINT = '#7FFFD4';
const CARD_COLORS = { circle: '#DF5A00', triangle: '#007ED9', bolt: '#940E65' } as const;

const sceneHeightFor = (h: number) =>
  h > 0 && h < 520 ? Math.round(Math.max(118, Math.min(160, h * 0.35))) : Math.round(Math.max(230, Math.min(380, h * 0.43)));

const SKY: readonly [number, number, number][] = [
  [0.08, 0.1, 3], [0.22, 0.24, 2], [0.34, 0.08, 2], [0.5, 0.14, 3], [0.64, 0.07, 2],
  [0.76, 0.22, 2], [0.88, 0.1, 3], [0.93, 0.3, 2], [0.14, 0.42, 2], [0.87, 0.44, 2],
];

const UFO_START_MS = 60;
const POD_FIRST_MS = 230;
const POD_GAP_MS = 32;
const POD_DROP_MS = MS.quick;
const POD_ALL_LANDED_MS = POD_FIRST_MS + POD_GAP_MS * 2 + POD_DROP_MS;
const KEY_SCATTER_FIRST_MS = POD_ALL_LANDED_MS + 32;
const ABDUCTION_WORDS_MS = POD_ALL_LANDED_MS + 96;

const PLATE_CUES: Record<StoryBeat['scene'], readonly { cue: 'foeDud' | 'keyFound'; atMs: number }[]> = {
  abduction: [{ cue: 'foeDud', atMs: POD_FIRST_MS + POD_GAP_MS + POD_DROP_MS }, { cue: 'keyFound', atMs: KEY_SCATTER_FIRST_MS + 120 }],
  keys: [{ cue: 'keyFound', atMs: MS.move }],
  hero: [],
};

const FRONT_CAPTIVE_COUNT = Math.ceil(STORY_CAPTIVE_FRIENDS.length / 2);
const FRONT_CAPTIVES = STORY_CAPTIVE_FRIENDS.slice(0, FRONT_CAPTIVE_COUNT);
const BACK_CAPTIVES = STORY_CAPTIVE_FRIENDS.slice(FRONT_CAPTIVE_COUNT);

const StoryIntro: React.FC<{ fighter: CharacterName; onDone: () => void }> = ({ fighter, onDone }) => {
  const insets = useSafeAreaInsets();
  const appActive = useAppActive();
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winH > 0 && winH < 520;
  const width = Math.min(Math.max(240, winW - insets.left - insets.right), 480);
  const sceneH = sceneHeightFor(winH);
  const beats = STORY.welcome;
  const [i, setI] = useState(0);
  const [beatSettled, setBeatSettled] = useState(reduced);
  const [paused, setPaused] = useState(false);
  const doneFiredRef = useRef(false);
  const finishOnce = useCallback(() => { if (!doneFiredRef.current) { doneFiredRef.current = true; onDone(); } }, [onDone]);
  const beat = beats[i];
  const last = i === beats.length - 1;

  const clockSec = useSharedValue(0);
  useEffect(() => {
    if (!appActive || reduced || paused) { cancelAnimation(clockSec); return; }
    clockSec.value = 0;
    clockSec.value = withRepeat(withTiming(Math.PI * 2, { duration: IDLE_LOOP.primePeriodsMs[4], easing: EASE.linear }), -1, false);
    return () => cancelAnimation(clockSec);
  }, [appActive, reduced, paused, clockSec]);

  useEffect(() => {
    if (typeof band?.playScreenMusic === 'function') band.playScreenMusic('story');
    return () => {
      if (typeof band?.releaseScreenMusic === 'function') band.releaseScreenMusic('story');
      else if (typeof band?.stop === 'function' && band.current === 'story') band.stop();
    };
  }, []);

  useEffect(() => { if (typeof band?.setStoryHeroMode === 'function') band.setStoryHeroMode(beat.scene === 'hero'); }, [beat.scene]);
  useEffect(() => { setBeatSettled(reduced); }, [i, reduced]);
  useEffect(() => {
    if (reduced || beatSettled || paused) return;
    const t = setTimeout(() => setBeatSettled(true), beat.scene === 'abduction' ? ABDUCTION_WORDS_MS : MS.quick + MS.move);
    return () => clearTimeout(t);
  }, [beat.scene, reduced, beatSettled, paused]);

  const next = useCallback(() => {
    setPaused(false);
    if (last) { if (!doneFiredRef.current) { sfx('confirm'); finishOnce(); } }
    else { sfx('click'); setI(cur => cur + 1); }
  }, [last, finishOnce]);

  const handleBodyPress = useCallback(() => {
    if (paused) { sfx('click'); setPaused(false); return; }
    if (!beatSettled) { sfx('click'); setBeatSettled(true); return; }
    next();
  }, [paused, beatSettled, next]);

  const handleSkip = useCallback(() => { if (!doneFiredRef.current) { sfx('click'); finishOnce(); } }, [finishOnce]);
  const togglePause = useCallback(() => { sfx('click'); setPaused(p => !p); }, []);

  useKeyboardNav({
    enabled: true,
    priority: KEY_PRIORITY.OVERLAY,
    onCancel: togglePause,
    onConfirm: () => { if (paused) { sfx('click'); setPaused(false); } else next(); },
  });

  const beatO = useSharedValue(1);
  const beatX = useSharedValue(0);
  useEffect(() => {
    if (i === 0) return;
    beatO.value = 0; beatX.value = reduced ? 0 : SCREEN_SHIFT.minorPx;
    beatO.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.screen) : MS.feedback, easing: EASE.ui });
    if (!reduced) beatX.value = withTiming(0, { duration: MS.screen, easing: EASE.enterSoft });
    return () => cancelAll(beatO, beatX);
  }, [i, reduced, beatO, beatX]);
  const beatStageStyle = useAnimatedStyle(() => ({ opacity: beatO.value, transform: [{ translateX: beatX.value }] }));

  return (
    <View testID="story-intro" style={[st.root, { paddingTop: insets.top + (isShortLandscape ? 4 : 8), paddingBottom: Math.max(insets.bottom, isShortLandscape ? 8 : 16), paddingLeft: insets.left, paddingRight: insets.right }]}>
      <TheaterBackdrop showStars={!isShortLandscape} />
      <StoryTopBar prefix="story" count={beats.length} index={i} paused={paused} compact={isShortLandscape} pauseLabel={paused ? 'Resume story' : 'Pause story'} skipLabel="Skip the story" onTogglePause={togglePause} onSkip={handleSkip} />

      <Animated.View style={[st.stageClip, beatStageStyle]}>
        <ScrollView style={st.bodyScroll} contentContainerStyle={[st.bodyScrollContent, isShortLandscape && st.bodyScrollContentCompact]} bounces={false} showsVerticalScrollIndicator={false}>
          <TouchableOpacity testID="story-body" activeOpacity={1} onPress={handleBodyPress} style={[st.body, isShortLandscape && st.bodyCompact]} accessibilityRole="button" accessibilityLabel={`${beat.title} ${beat.body} Tap to continue`}>
            <View style={[st.scene, { width, height: sceneH }]}>
              <Scene key={i} beat={beat} width={width} height={sceneH} fighter={fighter} settled={beatSettled} paused={paused} clockSec={clockSec} />
            </View>
            <Words key={`w${i}`} beat={beat} fighter={fighter} settled={beatSettled} paused={paused} compact={isShortLandscape} />
          </TouchableOpacity>
        </ScrollView>
      </Animated.View>

      <StoryFooterBar compact={isShortLandscape}>
        <StitchedButton testID="story-next" onPress={next} variant="gold" size={isShortLandscape ? 'sm' : 'lg'} fullWidth label={last ? 'Let’s go!' : 'Next'} textStyle={[sb.ctaText, st.ctaText, isShortLandscape && st.ctaTextCompact, { fontSize: scaleText(isShortLandscape ? 14.5 : 17, textScale) }]} />
      </StoryFooterBar>
    </View>
  );
};

const Words: React.FC<{ beat: StoryBeat; fighter: CharacterName; settled: boolean; paused: boolean; compact?: boolean }> = ({ beat, fighter, settled, paused, compact = false }) => {
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const p = useSharedValue(reduced || settled ? 1 : 0);
  useEffect(() => {
    if (reduced || settled) { cancelAnimation(p); p.value = 1; return; }
    if (paused) { cancelAnimation(p); return; }
    p.value = withDelay(beat.scene === 'abduction' ? ABDUCTION_WORDS_MS : MS.quick, withTiming(1, { duration: MS.move, easing: EASE.enterSoft }));
    return () => cancelAnimation(p);
  }, [beat.scene, reduced, settled, paused, p]);
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 10 }] }));
  const titleSize = scaleText(compact ? 18 : 24, textScale);
  const bodySize = scaleText(compact ? 13 : 15, textScale);
  return (
    <Animated.View style={[st.words, compact && st.wordsCompact, style]}>
      {beat.spoken && <PaperRibbon tone="gold" size="xs" stitched label={`YOUR HERO · ${fighter.toUpperCase()}`} style={st.centerRibbon} textStyle={[st.speakerRibbonText, { fontSize: scaleText(11, textScale) }]} />}
      <Text style={[st.title, compact && st.titleCompact, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.22) }]}>{beat.spoken ? `“${beat.title}”` : beat.title}</Text>
      <Text style={[st.text, compact && st.textCompact, { fontSize: bodySize, lineHeight: Math.round(bodySize * 1.38) }]}>{beat.body}</Text>
    </Animated.View>
  );
};

interface SceneSize { width: number; height: number; settled: boolean; paused: boolean; clockSec: SharedValue<number> }

const Scene: React.FC<SceneSize & { beat: StoryBeat; fighter: CharacterName }> = ({ beat, fighter, ...rest }) => {
  const nb3Backdrop = getStoryIntroBackdrop(beat.nb3SceneKey);
  if (nb3Backdrop) return <IntroPlateStage source={nb3Backdrop} scene={beat.scene} settled={rest.settled} paused={rest.paused} clockSec={rest.clockSec} />;
  if (beat.scene === 'abduction') return <AlienAbductionScene {...rest} fighter={fighter} />;
  if (beat.scene === 'keys') return <BrainMeltScene {...rest} />;
  return <HeroRallyScene {...rest} fighter={fighter} />;
};

const IntroPlateStage: React.FC<{
  source: NonNullable<ReturnType<typeof getStoryIntroBackdrop>>; scene: StoryBeat['scene']; settled: boolean; paused: boolean; clockSec: SharedValue<number>;
}> = ({ source, scene, settled, paused, clockSec }) => {
  const still = useReducedMotion() ? 1 : 0;
  useEffect(() => {
    if (settled || paused) return;
    const timers = PLATE_CUES[scene].map(({ cue, atMs }) => setTimeout(() => band.cue(cue), atMs));
    return () => timers.forEach(clearTimeout);
  }, [scene, settled, paused]);
  const driftStyle = useAnimatedStyle(() => still === 1
    ? { transform: [{ scale: 1.02 }] }
    : { transform: [{ translateX: Math.sin(clockSec.value) * 6 }, { translateY: Math.sin(clockSec.value * 2 + 1.1) * 3 }, { scale: 1.045 + Math.sin(clockSec.value + 0.5) * 0.012 }] });
  return (
    <View testID={`story-plate-${scene}`} pointerEvents="none" style={st.plateStage}>
      <Animated.View style={[StyleSheet.absoluteFillObject, driftStyle]}>
        <Image source={source} resizeMode="cover" accessibilityIgnoresInvertColors style={st.fullImg} />
      </Animated.View>
    </View>
  );
};

const SceneCanvas: React.FC<{ width: number; height: number; variant?: 'twilight' | 'meadow' }> = ({ width, height, variant = 'twilight' }) => (
  <>
    <SkyStars stars={SKY} width={width} height={height} />
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      <Image source={variant === 'meadow' ? NB3_ENV_ASSETS.stageMeadow : NB3_ENV_ASSETS.stageSummit} resizeMode="cover" accessibilityIgnoresInvertColors style={st.fullImg} />
      {variant === 'twilight' && (
        <View pointerEvents="none" style={st.twilightTint}>
          <Image source={NB3_SUMMIT_ASSETS.hubStars} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: '100%', height: 68, opacity: 0.72 }} />
        </View>
      )}
    </View>
    <View style={st.ground} />
  </>
);

const UfoSaucerSvg: React.FC<{ size: number; accent: string; showBeam?: boolean }> = ({ size, accent, showBeam = true }) => (
  <Svg width={size} height={Math.round(size * (showBeam ? 1.15 : 0.62))} viewBox={showBeam ? '0 0 100 115' : '0 0 100 62'}>
    {showBeam && <Polygon points="36,46 64,46 92,114 8,114" fill={BEAM_CYAN} fillOpacity={0.22} />}
    {showBeam && <Polygon points="42,46 58,46 76,114 24,114" fill={BEAM_MINT} fillOpacity={0.18} />}
    <Path d="M 28 32 C 28 10, 72 10, 72 32 Z" fill="#E0F7FA" fillOpacity={0.88} stroke={INK} strokeWidth={2.6} />
    <Ellipse cx={50} cy={36} rx={42} ry={13} fill={accent} stroke={INK} strokeWidth={2.8} />
    <Ellipse cx={50} cy={34} rx={30} ry={7} fill="#FBF6EA" fillOpacity={0.45} />
    {([[24, 37, PAPER.goldLight], [40, 41, '#F472B6'], [60, 41, '#38BDF8'], [76, 37, PAPER.goldLight]] as const).map(([cx, cy, fill]) => (
      <Circle key={cx} cx={cx} cy={cy} r={3.6} fill={fill} stroke={INK} strokeWidth={1.3} />
    ))}
    <Ellipse cx={50} cy={47} rx={15} ry={4.2} fill={BEAM_MINT} stroke={INK} strokeWidth={1.8} />
  </Svg>
);

const ClawPodSvg: React.FC<{ size: number }> = ({ size }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100">
    <Rect x={42} y={2} width={16} height={10} rx={3} fill={PAPER.gold} stroke={INK} strokeWidth={2.4} />
    <Path d="M 32 14 L 44 10 M 68 14 L 56 10" stroke={INK} strokeWidth={3} strokeLinecap="round" />
    <Circle cx={50} cy={54} r={40} fill={BEAM_CYAN} fillOpacity={0.22} stroke={BEAM_MINT} strokeWidth={3.2} />
    <Path d="M 24 38 C 28 24, 42 20, 50 20" fill="none" stroke="#FFFFFF" strokeOpacity={0.78} strokeWidth={3.2} strokeLinecap="round" />
    <Ellipse cx={50} cy={90} rx={24} ry={5} fill="#3B82F6" fillOpacity={0.55} stroke={INK} strokeWidth={2} />
  </Svg>
);

const AlienAbductionScene: React.FC<SceneSize & { fighter: CharacterName }> = ({ width, height: h, fighter, settled, paused, clockSec }) => {
  const snap = useReducedMotion() || settled;
  const [cagedCount, setCagedCount] = useState(snap ? STORY_CAPTIVE_FRIENDS.length : 0);
  const isCompact = h < 185;
  const frontSlots = Math.max(3, FRONT_CAPTIVES.length);
  const friendSize = Math.round(Math.min(62, (width - 78) / (frontSlots + 0.7), h * 0.23));
  const podSize = Math.round(friendSize * 1.24);
  const backSlots = Math.max(2, BACK_CAPTIVES.length);
  const backFriendSize = Math.round(Math.min(friendSize * 0.74, (width - 80) / (backSlots + 0.9)));
  const backPodSize = Math.round(backFriendSize * 1.24);
  const raiderSize = Math.round(Math.min(54, width * 0.14, h * 0.2));
  const ufoWidth = Math.round(Math.min(104, width * 0.28));

  useEffect(() => {
    if (snap) { setCagedCount(STORY_CAPTIVE_FRIENDS.length); return; }
    if (paused) return;
    const timers: ReturnType<typeof setTimeout>[] = STORY_CAPTIVE_FRIENDS.map((_, idx) =>
      setTimeout(() => { setCagedCount(c => Math.max(c, idx + 1)); if (idx === 1) band.cue('foeDud'); }, POD_FIRST_MS + Math.min(idx, 3) * POD_GAP_MS + POD_DROP_MS)
    );
    timers.push(setTimeout(() => band.cue('keyFound'), KEY_SCATTER_FIRST_MS + 120));
    return () => timers.forEach(clearTimeout);
  }, [snap, paused]);

  const heroShockStyle = useAnimatedStyle(() => ({ transform: [{ translateY: Math.abs(Math.sin(clockSec.value * 6)) * -4.5 }] }));
  const captiveRows = [
    { list: BACK_CAPTIVES, size: backFriendSize, pod: backPodSize, bottom: Math.round((isCompact ? 34 : 56) + podSize * 0.5), gap: Math.max(10, Math.min(44, Math.round((width - backSlots * backPodSize) / (backSlots + 1)))), offset: FRONT_CAPTIVES.length, delayShift: 1, opacity: 0.92 },
    { list: FRONT_CAPTIVES, size: friendSize, pod: podSize, bottom: isCompact ? 32 : 48, gap: Math.max(6, Math.min(12, Math.round((width - frontSlots * podSize) / (frontSlots + 1)))), offset: 0, delayShift: 0, opacity: 1 },
  ];

  return (
    <>
      <SceneCanvas width={width} height={h} />
      <View pointerEvents="none" style={st.zapLayer}>
        <Svg width={width} height={h} style={StyleSheet.absoluteFill}>
          <Path d={`M ${width * 0.28} ${h * 0.3} L ${width * 0.23} ${h * 0.44} L ${width * 0.3} ${h * 0.44} L ${width * 0.25} ${h * 0.56}`} fill="none" stroke={PAPER.goldLight} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          <Path d={`M ${width * 0.72} ${h * 0.28} L ${width * 0.77} ${h * 0.42} L ${width * 0.7} ${h * 0.42} L ${width * 0.75} ${h * 0.54}`} fill="none" stroke="#F472B6" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </View>
      <View style={st.raiderRow} pointerEvents="none">
        {STORY_RAIDER_LEVELS.map((levelId, idx) => (
          <UfoSwoop key={levelId} testID={`story-ufo-${idx}`} fromX={idx === 0 ? -104 : 104} fromY={-80} delay={UFO_START_MS + idx * 56} settled={snap} paused={paused} clockSec={clockSec} phaseOffset={idx * 1.9}>
            <View style={st.center}>
              <View style={st.ufoPilotHead}><EnemyAvatar enemy={levelFoe(getLevel(levelId))} size={raiderSize} mood="menacing" variant="closeup" animate={false} lightweight /></View>
              <UfoSaucerSvg size={ufoWidth} accent={idx === 0 ? '#A855F7' : '#38BDF8'} showBeam={!isCompact} />
            </View>
          </UfoSwoop>
        ))}
      </View>
      {!isCompact && (
        <Animated.View testID="story-hero-shock" pointerEvents="none" style={[st.heroShockWrap, heroShockStyle]}>
          <View style={st.shockBadge}><Text style={st.shockBadgeText}>?!</Text></View>
          <FighterAvatar character={fighter} size={46} mood="urgent" animate={false} />
        </Animated.View>
      )}
      {captiveRows.map((row, rIdx) => row.list.length > 0 ? (
        <View key={rIdx} style={[st.captiveRow, { bottom: row.bottom, gap: row.gap }]} pointerEvents="none">
          {row.list.map((name, idx) => (
            <View key={name} testID={`story-captive-${name}`} style={[st.centerBoth, { width: row.pod, height: row.pod, opacity: row.opacity }]}>
              <FighterAvatar character={name} size={row.size} mood={cagedCount > idx + row.offset ? 'urgent' : 'victory'} animate={false} />
              <DroppingClawPod size={row.pod} delay={POD_FIRST_MS + (idx + row.delayShift) * POD_GAP_MS} settled={snap} paused={paused} />
            </View>
          ))}
        </View>
      ) : null)}
      <View style={[st.droppedKeysRow, isCompact && { bottom: 2 }]} pointerEvents="none">
        {([-1, 0, 1] as const).map((slot, idx) => (
          <ScatteredKey key={slot} fromX={-slot * 34} fromY={-56} tilt={slot * 16} delay={KEY_SCATTER_FIRST_MS + idx * 64} settled={snap} paused={paused} />
        ))}
      </View>
    </>
  );
};

const UfoSwoop: React.FC<{
  testID?: string; fromX: number; fromY: number; delay: number; settled: boolean; paused: boolean; clockSec: SharedValue<number>; phaseOffset: number; children: React.ReactNode;
}> = ({ testID, fromX, fromY, delay, settled, paused, clockSec, phaseOffset, children }) => {
  const p = useSharedValue(settled ? 1 : 0);
  const o = useSharedValue(settled ? 1 : 0);
  useEffect(() => {
    if (settled) { cancelAll(p, o); p.value = 1; o.value = 1; return; }
    if (paused) { cancelAll(p, o); return; }
    o.value = withDelay(delay, withTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    p.value = withDelay(delay, withSpring(1, SPRING.playful));
    return () => cancelAll(p, o);
  }, [settled, paused, delay, p, o]);
  const bow = fromX < 0 ? 0.22 : -0.22;
  const style = useAnimatedStyle(() => {
    const pt = sampleArcPoint(fromX, fromY, 0, 0, p.value, bow);
    return {
      opacity: o.value,
      transform: [
        { translateX: pt.x },
        { translateY: pt.y + Math.sin(clockSec.value * 4 + phaseOffset) * 4.5 * Math.min(1, Math.max(0, p.value)) },
        { rotate: `${Math.sin(clockSec.value * 2 + phaseOffset) * 4}deg` },
      ],
    };
  });
  return <Animated.View testID={testID} style={style}>{children}</Animated.View>;
};

const DroppingClawPod: React.FC<{ size: number; delay: number; settled: boolean; paused: boolean }> = ({ size, delay, settled, paused }) => {
  const y = useSharedValue(settled ? 0 : -112), o = useSharedValue(settled ? 1 : 0), sy = useSharedValue(1);
  useEffect(() => {
    if (settled) { cancelAll(y, o, sy); y.value = 0; o.value = 1; sy.value = 1; return; }
    if (paused) { cancelAll(y, o, sy); return; }
    o.value = withDelay(delay, withTiming(1, { duration: OVERLAP.uiContentMs, easing: EASE.ui }));
    y.value = withDelay(delay, withTiming(0, { duration: POD_DROP_MS, easing: EASE.impact }));
    sy.value = withDelay(delay + POD_DROP_MS, withSequence(
      withTiming(SQUASH_TIER.heavy.squashY, { duration: PHASE.uiGatherMs, easing: EASE.ui }),
      withSpring(1, SPRING.snappy)
    ));
    return () => cancelAll(y, o, sy);
  }, [settled, paused, delay, y, o, sy]);
  const style = useAnimatedStyle(() => {
    const vol = volumeScale(sy.value, SQUASH_TIER.heavy.conserve);
    return { opacity: o.value, transform: [{ translateY: y.value }, { scaleX: vol.scaleX }, { scaleY: vol.scaleY }] };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, st.centerBoth, style]}><ClawPodSvg size={size} /></Animated.View>;
};

const ScatteredKey: React.FC<{ fromX: number; fromY: number; tilt: number; delay: number; settled: boolean; paused: boolean }> = ({ fromX, fromY, tilt, delay, settled, paused }) => {
  const p = useSharedValue(settled ? 1 : 0);
  const s = useSharedValue(settled ? 1 : 0.45);
  const o = useSharedValue(settled ? 1 : 0);
  useEffect(() => {
    if (settled) { cancelAll(p, s, o); p.value = 1; s.value = 1; o.value = 1; return; }
    if (paused) { cancelAll(p, s, o); return; }
    o.value = withDelay(delay, withTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    p.value = withDelay(delay, withTiming(1, { duration: MS.move, easing: EASE.enterSoft }));
    s.value = withDelay(delay, withSpring(1, SPRING.snappy));
    return () => cancelAll(p, s, o);
  }, [settled, paused, delay, p, s, o]);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    return {
      opacity: o.value,
      transform: [
        { translateX: fromX * (1 - t) },
        { translateY: fromY * (1 - t) + sampleJumpArcY(t, 20, ARC.jumpApexT) },
        { rotate: `${tilt - 48 * (1 - t)}deg` },
        { scale: s.value },
      ],
    };
  });
  return <Animated.View style={[st.keyBadge, style]}><GoldenKeyArt size={30} /></Animated.View>;
};

const MatchCardLift: React.FC<{ index: number; snap: boolean; paused: boolean; borderColor: string; children: React.ReactNode }> = ({ index, snap, paused, borderColor, children }) => {
  const y = useSharedValue(snap ? 0 : 12);
  const s = useSharedValue(snap ? 1 : 0.88);
  useEffect(() => {
    if (snap) { cancelAll(y, s); y.value = 0; s.value = 1; return; }
    if (paused) { cancelAll(y, s); return; }
    const d = index * STAGGER.item;
    y.value = withDelay(d, withSpring(0, SPRING.playful));
    s.value = withDelay(d, withSpring(1, SPRING.snappy));
    return () => cancelAll(y, s);
  }, [index, snap, paused, y, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }, { scale: s.value }] }));
  return <Animated.View style={[st.miniCard, { borderColor }, style]}>{children}</Animated.View>;
};

const BrainMeltScene: React.FC<SceneSize> = ({ width, height: h, settled, paused, clockSec }) => {
  const reduced = useReducedMotion();
  const snap = reduced || settled;
  const zapProgress = useSharedValue(snap ? 1 : 0), friendPop = useSharedValue(snap ? 1 : 0.78);
  useEffect(() => {
    if (snap) { cancelAll(zapProgress, friendPop); zapProgress.value = 1; friendPop.value = 1; return; }
    if (paused) { cancelAll(zapProgress, friendPop); return; }
    zapProgress.value = withDelay(CREATURE_FX.fidgetFastMs, withTiming(1, { duration: MS.move, easing: EASE.enter }));
    friendPop.value = withDelay(MS.move + HIT.snapMs, withSpring(1, SPRING.playful));
    const t = setTimeout(() => band.cue('keyFound'), MS.move);
    return () => { clearTimeout(t); cancelAll(zapProgress, friendPop); };
  }, [snap, paused, zapProgress, friendPop]);

  const alienShakeStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${Math.sin(clockSec.value * 14) * (zapProgress.value * 5)}deg` }] }));
  const beamStyle = useAnimatedStyle(() => ({ opacity: 0.35 + zapProgress.value * 0.65, transform: [{ scaleX: 0.4 + zapProgress.value * 0.6 }] }));
  const friendStyle = useAnimatedStyle(() => ({ transform: [{ scale: friendPop.value }] }));
  const isCompact = h < 185, friendSize = isCompact ? 44 : 62;

  return (
    <>
      <SceneCanvas width={width} height={h} />
      <View style={st.brainMeltStage} pointerEvents="none">
        <View testID="story-brain-melt-cards" style={st.cardsColumn}>
          <View style={st.cardsTrioRow}>
            {(['circle', 'triangle', 'bolt'] as const).map((k, idx) => (
              <MatchCardLift key={k} index={idx} snap={snap} paused={paused} borderColor={CARD_COLORS[k]}>
                <Svg width={28} height={28} viewBox="0 0 28 28">
                  {k === 'circle' && <Circle cx={14} cy={14} r={9} fill={CARD_COLORS[k]} stroke={INK} strokeWidth={2} />}
                  {k === 'triangle' && <Polygon points="14,4 24,23 4,23" fill={CARD_COLORS[k]} stroke={INK} strokeWidth={2} strokeLinejoin="round" />}
                  {k === 'bolt' && <Path d="M 16 3 L 7 15 L 14 15 L 12 25 L 21 13 L 14 13 Z" fill={CARD_COLORS[k]} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />}
                </Svg>
              </MatchCardLift>
            ))}
          </View>
          <PaperRibbon tone="gold" size="xs" stitched label="3-CARD MATCH!" style={st.centerRibbon} textStyle={st.choiceRibbonText} />
        </View>
        <Animated.View style={[st.centerBoth, beamStyle]}>
          <Svg width={56} height={34} viewBox="0 0 56 34">
            <Line x1={2} y1={17} x2={48} y2={17} stroke={PAPER.goldLight} strokeWidth={6} strokeLinecap="round" />
            <Path d="M 4 17 L 18 7 L 26 23 L 40 10 L 52 17" fill="none" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Animated.View>
        <View style={st.overloadTargetCol}>
          <Animated.View style={alienShakeStyle}><EnemyAvatar enemy={levelFoe(getLevel('2-3'))} size={isCompact ? 56 : 82} mood="cornered" animate={false} lightweight /></Animated.View>
          <Animated.View style={[st.poppedLootRow, friendStyle]}>
            <View style={st.miniKeyPop}><GoldenKeyArt size={22} /></View>
            <LivingBreath seedKey="story-keys-corgi" size={friendSize} active={!paused && !reduced}><FighterAvatar character="Corgi" size={friendSize} mood="victory" animate={false} /></LivingBreath>
          </Animated.View>
        </View>
      </View>
    </>
  );
};

const HeroRallyScene: React.FC<SceneSize & { fighter: CharacterName }> = ({ width, height, fighter, settled, paused, clockSec }) => {
  const snap = useReducedMotion() || settled;
  const o = useSharedValue(snap ? 1 : 0), y = useSharedValue(snap ? 0 : 18), s = useSharedValue(snap ? 1 : 0.9);
  useEffect(() => {
    if (snap) { cancelAll(o, y, s); o.value = 1; y.value = 0; s.value = 1; return; }
    if (paused) { cancelAll(o, y, s); return; }
    o.value = stayTiming(1, { duration: MS.quick, easing: EASE.ui });
    y.value = withTiming(0, { duration: MS.move, easing: EASE.enterSoft });
    s.value = withSpring(1, SPRING.lively);
    return () => cancelAll(o, y, s);
  }, [snap, paused, o, y, s]);
  const riseStyle = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }, { scale: s.value }] }));
  const scoutBobStyle = useAnimatedStyle(() => ({ transform: [{ translateY: Math.sin(clockSec.value * 4) * 4 }] }));
  const isCompact = height < 185, keyPx = isCompact ? 24 : 30;

  return (
    <>
      <SceneCanvas width={width} height={height} variant="meadow" />
      <View style={[st.heroWrap, isCompact && { bottom: 4 }]}>
        <Animated.View style={[st.center, riseStyle]}>
          <View style={st.heroShowdownRow}>
            <FighterAvatar character={fighter} size={Math.round(Math.min(138, width * 0.34, height * 0.64))} mood="anticipation" reaction={{ type: 'entrance', id: 1 }} />
            <View style={st.heroKeyMedallion}>
              <View pointerEvents="none" style={st.keyMedallionStitch} />
              <Image source={NB3_ASSETS.mapIconKey} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: keyPx, height: keyPx }} />
            </View>
            <Animated.View testID="story-scout-bloop" style={scoutBobStyle}>
              <EnemyAvatar enemy={levelFoe(getLevel('1-1'))} size={Math.round(Math.min(106, width * 0.27, height * 0.52))} mood="menacing" animate={false} lightweight />
            </Animated.View>
          </View>
        </Animated.View>
      </View>
    </>
  );
};

const st = StyleSheet.create({
  plateStage: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  fullImg: { width: '100%', height: '100%' },
  center: { alignItems: 'center' },
  centerBoth: { alignItems: 'center', justifyContent: 'center' },
  root: { flex: 1, backgroundColor: NIGHT, alignItems: 'center', position: 'relative' },
  stageClip: { flex: 1, width: '100%', overflow: 'hidden', zIndex: 2 },
  bodyScroll: { flex: 1, width: '100%' },
  bodyScrollContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 4 },
  bodyScrollContentCompact: { paddingVertical: 2 },
  body: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: 14 },
  bodyCompact: { flex: 0, gap: 6 },
  scene: { overflow: 'hidden', borderRadius: 16, borderWidth: 2, borderColor: 'rgba(242, 199, 68, 0.42)', backgroundColor: NIGHT, ...PAPER_SHADOW.md },
  twilightTint: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(18, 28, 42, 0.24)', alignItems: 'center' },
  ground: { position: 'absolute', left: -40, right: -40, bottom: -70, height: 150, borderRadius: 300, borderTopWidth: 2, borderTopColor: '#66A89B', backgroundColor: PAPER.tealDark },
  zapLayer: { ...StyleSheet.absoluteFillObject, opacity: 0.88 },
  raiderRow: { position: 'absolute', left: 0, right: 0, top: 4, flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 14 },
  ufoPilotHead: { marginBottom: -14, zIndex: 2 },
  heroShockWrap: { position: 'absolute', left: 10, bottom: 44, alignItems: 'center', zIndex: 4 },
  shockBadge: { backgroundColor: PAPER.goldLight, borderWidth: 1.5, borderColor: INK, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, marginBottom: 2 },
  shockBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: INK },
  captiveRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' },
  droppedKeysRow: { position: 'absolute', left: 0, right: 0, bottom: 6, flexDirection: 'row', justifyContent: 'center', gap: 32 },
  keyBadge: { width: 38, height: 38, borderRadius: 19, backgroundColor: GOLD, borderWidth: 2, borderBottomWidth: 4, borderColor: PAPER.goldEdge, borderBottomColor: '#9B7012', alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  brainMeltStage: { ...StyleSheet.absoluteFillObject, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 14 },
  cardsColumn: { alignItems: 'center', gap: 8 },
  cardsTrioRow: { flexDirection: 'row', gap: 5 },
  miniCard: { width: 38, height: 48, borderRadius: 8, backgroundColor: PAPER.cream, borderWidth: 2, borderBottomWidth: 4, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  overloadTargetCol: { alignItems: 'center', gap: 4 },
  poppedLootRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniKeyPop: { width: 32, height: 32, borderRadius: 16, backgroundColor: GOLD, borderWidth: 1.5, borderColor: PAPER.goldEdge, alignItems: 'center', justifyContent: 'center' },
  centerRibbon: { alignSelf: 'center', maxWidth: '100%' },
  choiceRibbonText: { fontSize: 11, letterSpacing: 0.6 },
  heroWrap: { position: 'absolute', left: 0, right: 0, bottom: 10, alignItems: 'center' },
  heroShowdownRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  heroKeyMedallion: { width: 44, height: 44, borderRadius: 22, backgroundColor: GOLD, borderWidth: 2, borderBottomWidth: 4, borderColor: PAPER.goldEdge, borderBottomColor: '#9B7012', alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  keyMedallionStitch: insetStitchStyle(3, 19, 'rgba(116, 79, 14, 0.48)'),
  words: { alignSelf: 'stretch', alignItems: 'center', gap: 8, paddingHorizontal: 24, minHeight: 112 },
  wordsCompact: { gap: 2, paddingHorizontal: 16, minHeight: 0 },
  speakerRibbonText: { fontSize: 11, letterSpacing: 1 },
  title: { flexShrink: 1, fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '900', fontSize: 24, lineHeight: 29, textAlign: 'center', textShadowColor: 'rgba(14, 20, 28, 0.65)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 3 },
  titleCompact: { fontSize: 18, lineHeight: 22 },
  text: { flexShrink: 1, fontFamily: BODY_FONT, color: PAPER.creamMuted, fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 380 },
  textCompact: { fontSize: 13, lineHeight: 17, maxWidth: 460 },
  ctaText: { fontSize: 17, letterSpacing: 1.5 },
  ctaTextCompact: { fontSize: 14.5 },
});

export default StoryIntro;
