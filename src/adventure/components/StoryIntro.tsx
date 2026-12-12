/**
 * The Alien Invasion Cold-Open (3 joyous papercraft beats):
 *   Beat 1 (abduction): Playful UFO saucers descend over Sunny Meadow, zapping the
 *     valley for fun while your hero watches in shock, beaming your 5 friends into
 *     glowing Claw-Machine Abduction Pods, and scattering Golden Pod Keys!
 *   Beat 2 (keys): The Tri-Pattern Brain-Melt Discovery — a glowing 3-card NShapes
 *     match short-circuits an alien's glass-dome brain, popping a Golden Key free
 *     and opening a Claw Pod!
 *   Beat 3 (hero): Orange Tabby rallies opposite Scout Bloop (waving its stolen
 *     wooden spoon) and jumps straight onto Battle 1-1 ("Let's go!").
 *
 * Two-stage tap (early body tap snaps current beat to settled; second tap advances;
 * explicit Next / Let's go! CTA advances immediately), top-left Pause (`II` / `Esc`),
 * and always-visible `Skip`. Strictly GPU transform/opacity only, single shared
 * `withRepeat` phase clock gated on `useAppActive()` + `!reduced && !paused` with
 * `cancelAnimation` cleanup, and reduced motion starts settled.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Line, Path, Polygon, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PaperRibbon, StitchedButton, TheaterCurtain } from '@/components/papercraft';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { NB3_ENV_ASSETS } from '@/components/papercraft/nb3EnvAssets';
import { NB3_SUMMIT_ASSETS } from '@/components/papercraft/nb3SummitAssets';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import {
  CREATURE_FX,
  EASE,
  HIT,
  MS,
  OVERLAP,
  SPRING,
  STAGGER,
  STAYS,
  reducedMs,
} from '@/utils/motion';
import { band, sfx } from '@/audio';
import type { CharacterName } from '@/types';
import {
  STORY,
  STORY_CAPTIVE_FRIENDS,
  STORY_RAIDER_LEVELS,
  getStoryIntroBackdrop,
  type StoryBeat,
} from '../data/story';
import { getLevel } from '../data/levels';
import { levelFoe } from '../data/foes';
import { LivingBreath } from './CompanionBubble';
import { GoldenKeyArt } from './RescueArt';
import { INK } from './ui';

const NIGHT = PAPER.navy;
const GOLD = PAPER.gold;
const BEAM_CYAN = '#5CE1E6';
const BEAM_MINT = '#7FFFD4';
const NSHAPES_ORANGE = '#DF5A00';
const NSHAPES_BLUE = '#007ED9';
const NSHAPES_PINK = '#940E65';

/** The scene is as tall as the screen can spare (short landscape still has room for words). */
const sceneHeightFor = (windowHeight: number): number => {
  if (windowHeight > 0 && windowHeight < 520) {
    return Math.round(Math.max(118, Math.min(160, windowHeight * 0.35)));
  }
  return Math.round(Math.max(230, Math.min(380, windowHeight * 0.43)));
};

/** Fixed stars in the twilight invasion sky */
const SKY: [number, number, number][] = [
  [0.08, 0.1, 3], [0.22, 0.24, 2], [0.34, 0.08, 2], [0.5, 0.14, 3], [0.64, 0.07, 2], [0.76, 0.22, 2],
  [0.88, 0.1, 3], [0.93, 0.3, 2], [0.14, 0.42, 2], [0.87, 0.44, 2],
];

/** Abduction choreography timings (ms) — derived from `src/utils/motion.ts` tokens */
const UFO_START_MS = 60;                      // UFO saucers swoop down immediately
const POD_FIRST_MS = 230;                     // Tractor Claw Pods lock onto friends
const POD_GAP_MS = 32;                        // tight 2-frame ripple across the pods
const POD_DROP_MS = MS.quick;                 // 180 ms beam-capture snap
const POD_ALL_LANDED_MS = POD_FIRST_MS + POD_GAP_MS * 2 + POD_DROP_MS;
const KEY_SCATTER_FIRST_MS = POD_ALL_LANDED_MS + 32;
const ABDUCTION_WORDS_MS = POD_ALL_LANDED_MS + 96;

interface Props {
  fighter: CharacterName;
  onDone: () => void;
}

const StoryIntro: React.FC<Props> = ({ fighter, onDone }) => {
  const insets = useSafeAreaInsets();
  const appActive = useAppActive();
  const reduced = useReducedMotion();
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winH > 0 && winH < 520;
  const usableW = Math.max(240, winW - insets.left - insets.right);
  const width = Math.min(usableW, 480);
  const sceneH = sceneHeightFor(winH);
  const beats = STORY.welcome;
  const [i, setI] = useState(0);
  const [beatSettled, setBeatSettled] = useState(reduced);
  const [paused, setPaused] = useState(false);
  const doneFiredRef = useRef(false);
  const finishOnce = useCallback(() => {
    if (doneFiredRef.current) return;
    doneFiredRef.current = true;
    onDone();
  }, [onDone]);
  const beat = beats[i];
  const last = i === beats.length - 1;

  // Single shared GPU phase clock [0, 2π) driving saucer hover, tractor shimmer & dizzy wobble
  const clockSec = useSharedValue(0);
  useEffect(() => {
    if (!appActive || reduced || paused) {
      cancelAnimation(clockSec);
      return;
    }
    clockSec.value = 0;
    clockSec.value = withRepeat(
      withTiming(Math.PI * 2, { duration: 4000, easing: Easing.linear }),
      -1,
      false
    );
    return () => cancelAnimation(clockSec);
  }, [appActive, reduced, paused, clockSec]);

  // Dusk story music on mount, brightening to Ionian on Hero reveal
  useEffect(() => {
    if (typeof band?.playScreenMusic === 'function') {
      band.playScreenMusic('story');
    }
    return () => {
      if (typeof band?.releaseScreenMusic === 'function') {
        band.releaseScreenMusic('story');
      } else if (typeof band?.stop === 'function' && band.current === 'story') {
        band.stop();
      }
    };
  }, []);

  useEffect(() => {
    if (typeof band?.setStoryHeroMode === 'function') {
      band.setStoryHeroMode(beat.scene === 'hero');
    }
  }, [beat.scene]);

  // Reset settlement per beat and mark settled once the beat's words have arrived
  useEffect(() => {
    setBeatSettled(reduced);
  }, [i, reduced]);

  useEffect(() => {
    if (reduced || beatSettled || paused) return;
    const ms = beat.scene === 'abduction' ? ABDUCTION_WORDS_MS : MS.quick + MS.move;
    const t = setTimeout(() => setBeatSettled(true), ms);
    return () => clearTimeout(t);
  }, [beat.scene, reduced, beatSettled, paused]);

  const next = useCallback(() => {
    setPaused(false);
    if (last) {
      if (doneFiredRef.current) return;
      sfx('confirm');
      finishOnce();
    } else {
      sfx('click');
      setI(cur => cur + 1);
    }
  }, [last, finishOnce]);

  const handleBodyPress = useCallback(() => {
    if (paused) {
      sfx('click');
      setPaused(false);
      return;
    }
    if (!beatSettled) {
      sfx('click');
      setBeatSettled(true);
      return;
    }
    next();
  }, [paused, beatSettled, next]);

  const handleSkip = useCallback(() => {
    if (doneFiredRef.current) return;
    sfx('click');
    finishOnce();
  }, [finishOnce]);

  const togglePause = useCallback(() => {
    sfx('click');
    setPaused(p => !p);
  }, []);

  // Web keyboard support: Esc pauses/resumes; Enter/Space advances
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        togglePause();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (paused) {
          sfx('click');
          setPaused(false);
        } else {
          next();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paused, togglePause, next]);

  // Smooth directional entrance on each beat swap
  const beatO = useSharedValue(1);
  const beatX = useSharedValue(0);
  useEffect(() => {
    if (i === 0) return;
    beatO.value = 0;
    if (reduced) {
      beatX.value = 0;
      beatO.value = withTiming(1, { duration: reducedMs(MS.screen), easing: EASE.ui, ...STAYS });
    } else {
      beatX.value = 26;
      beatO.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      beatX.value = withTiming(0, { duration: MS.screen, easing: EASE.enterSoft });
    }
    return () => {
      cancelAnimation(beatO);
      cancelAnimation(beatX);
    };
  }, [i, reduced, beatO, beatX]);
  const beatStageStyle = useAnimatedStyle(() => ({
    opacity: beatO.value,
    transform: [{ translateX: beatX.value }],
  }));

  return (
    <View
      testID="story-intro"
      style={[
        st.root,
        {
          paddingTop: insets.top + (isShortLandscape ? 4 : 8),
          paddingBottom: Math.max(insets.bottom, isShortLandscape ? 8 : 16),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {/* Full-bleed deep-navy Paper Theater stage curtains & subtle spotlight */}
      <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
        <TheaterCurtain
          curtainIntensity="compact"
          showPedestal={false}
          showSpotlight
          showStars={!isShortLandscape}
          style={StyleSheet.absoluteFillObject}
        />
      </View>

      <View style={[st.topRow, isShortLandscape && st.topRowCompact]}>
        <TouchableOpacity
          testID="story-pause"
          onPress={togglePause}
          style={st.pauseBtn}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={paused ? 'Resume story' : 'Pause story'}
        >
          <View pointerEvents="none" style={st.pauseBtnStitch} />
          <Text style={st.pauseText}>{paused ? '▶' : 'II'}</Text>
        </TouchableOpacity>
        <View style={st.dots}>
          {beats.map((_, k) => <View key={k} style={[st.dot, k === i && st.dotOn, k < i && st.dotDone]} />)}
        </View>
        <TouchableOpacity
          testID="story-skip"
          onPress={handleSkip}
          style={st.skip}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Skip the story"
        >
          <View pointerEvents="none" style={st.skipStitch} />
          <Text style={st.skipText}>Skip</Text>
        </TouchableOpacity>
      </View>

      {paused && (
        <TouchableOpacity
          testID="story-paused-pill"
          onPress={togglePause}
          style={st.pausedPill}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Paused. Tap to resume"
        >
          <Text style={st.pausedPillText}>PAUSED — Tap to resume</Text>
        </TouchableOpacity>
      )}

      {/* Stage clip + ScrollView guarantees words/scenes never overflow over topRow or CTA */}
      <Animated.View style={[st.stageClip, beatStageStyle]}>
        <ScrollView
          style={st.bodyScroll}
          contentContainerStyle={[st.bodyScrollContent, isShortLandscape && st.bodyScrollContentCompact]}
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity
            testID="story-body"
            activeOpacity={1}
            onPress={handleBodyPress}
            style={[st.body, isShortLandscape && st.bodyCompact]}
            accessibilityRole="button"
            accessibilityLabel={`${beat.title} ${beat.body} Tap to continue`}
          >
            <View style={[st.scene, { width, height: sceneH }]}>
              <Scene
                key={i}
                beat={beat}
                width={width}
                height={sceneH}
                fighter={fighter}
                settled={beatSettled}
                paused={paused}
                clockSec={clockSec}
              />
            </View>
            <Words
              key={`w${i}`}
              beat={beat}
              fighter={fighter}
              settled={beatSettled}
              compact={isShortLandscape}
              tight={isShortLandscape}
            />
          </TouchableOpacity>
        </ScrollView>
      </Animated.View>

      <View style={[st.footer, isShortLandscape && st.footerCompact]}>
        <View style={st.ctaHost}>
          <StitchedButton
            testID="story-next"
            onPress={next}
            variant="gold"
            size={isShortLandscape ? 'sm' : 'lg'}
            fullWidth
            label={last ? 'Let’s go!' : 'Next'}
            textStyle={[st.ctaText, isShortLandscape && st.ctaTextCompact]}
          />
        </View>
      </View>
    </View>
  );
};

/** The words of a beat rise in smoothly right on the hero moment. */
const Words: React.FC<{
  beat: StoryBeat;
  fighter: CharacterName;
  settled: boolean;
  compact?: boolean;
  tight?: boolean;
}> = ({ beat, fighter, settled, compact = false, tight = false }) => {
  const reduced = useReducedMotion();
  const p = useSharedValue(reduced || settled ? 1 : 0);
  useEffect(() => {
    if (reduced || settled) {
      cancelAnimation(p);
      p.value = 1;
      return;
    }
    const delay = beat.scene === 'abduction' ? ABDUCTION_WORDS_MS : MS.quick;
    p.value = withDelay(delay, withTiming(1, { duration: MS.move, easing: EASE.enterSoft }));
    return () => cancelAnimation(p);
  }, [beat.scene, reduced, settled, p]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * 10 }],
  }));
  return (
    <Animated.View style={[st.words, compact && st.wordsCompact, tight && st.wordsTight, style]}>
      {beat.spoken && (
        <PaperRibbon
          tone="gold"
          size="xs"
          stitched
          label={`YOUR HERO · ${fighter.toUpperCase()}`}
          style={st.speakerRibbon}
          textStyle={st.speakerRibbonText}
        />
      )}
      <Text style={[st.title, compact && st.titleCompact, tight && st.titleTight]}>
        {beat.spoken ? `“${beat.title}”` : beat.title}
      </Text>
      <Text style={[st.text, compact && st.textCompact, tight && st.textTight]}>{beat.body}</Text>
    </Animated.View>
  );
};

interface SceneSize {
  width: number;
  height: number;
  settled: boolean;
  paused: boolean;
  clockSec: SharedValue<number>;
}

const Scene: React.FC<SceneSize & { beat: StoryBeat; fighter: CharacterName }> = ({
  beat,
  width,
  height,
  fighter,
  settled,
  paused,
  clockSec,
}) => {
  const nb3Backdrop = getStoryIntroBackdrop(beat.nb3SceneKey);
  // A bespoke NB3 diorama plate already paints this beat's whole cast (saucers, pods, keys, hero &
  // aliens), so it plays on its own with a slow GPU drift instead of stacking duplicate actors on top.
  if (nb3Backdrop) {
    return (
      <IntroPlateStage
        source={nb3Backdrop}
        scene={beat.scene}
        settled={settled}
        paused={paused}
        clockSec={clockSec}
      />
    );
  }
  switch (beat.scene) {
    case 'abduction':
      return (
        <AlienAbductionScene
          width={width}
          height={height}
          fighter={fighter}
          settled={settled}
          paused={paused}
          clockSec={clockSec}
          nb3Backdrop={nb3Backdrop}
        />
      );
    case 'keys':
      return (
        <BrainMeltScene
          width={width}
          height={height}
          settled={settled}
          paused={paused}
          clockSec={clockSec}
          nb3Backdrop={nb3Backdrop}
        />
      );
    case 'hero':
      return (
        <HeroRallyScene
          width={width}
          height={height}
          fighter={fighter}
          settled={settled}
          paused={paused}
          clockSec={clockSec}
          nb3Backdrop={nb3Backdrop}
        />
      );
  }
};

/** Sound beats each plate keeps from its hand-built fallback scene (ms after the beat starts). */
const PLATE_CUES: Record<StoryBeat['scene'], readonly { cue: 'foeDud' | 'keyFound'; atMs: number }[]> = {
  abduction: [
    { cue: 'foeDud', atMs: POD_FIRST_MS + POD_GAP_MS + POD_DROP_MS },
    { cue: 'keyFound', atMs: KEY_SCATTER_FIRST_MS + 120 },
  ],
  keys: [{ cue: 'keyFound', atMs: MS.move }],
  hero: [],
};

/**
 * Full-bleed NB3 intro diorama plate with a slow transform-only Ken Burns drift on the shared
 * story clock (0 extra frame loops; still under reduced motion or once the beat is settled).
 */
const IntroPlateStage: React.FC<{
  source: NonNullable<ReturnType<typeof getStoryIntroBackdrop>>;
  scene: StoryBeat['scene'];
  settled: boolean;
  paused: boolean;
  clockSec: SceneSize['clockSec'];
}> = ({ source, scene, settled, paused, clockSec }) => {
  const reduced = useReducedMotion();
  const still = reduced ? 1 : 0;

  useEffect(() => {
    if (settled || paused) return;
    const timers = PLATE_CUES[scene].map(({ cue, atMs }) => setTimeout(() => band.cue(cue), atMs));
    return () => timers.forEach(clearTimeout);
  }, [scene, settled, paused]);

  const driftStyle = useAnimatedStyle(() => {
    if (still === 1) return { transform: [{ scale: 1.02 }] };
    const t = clockSec.value;
    return {
      transform: [
        { translateX: Math.sin(t * 0.35) * 6 },
        { translateY: Math.sin(t * 0.27 + 1.1) * 3 },
        { scale: 1.045 + Math.sin(t * 0.22) * 0.012 },
      ],
    };
  });

  return (
    <View testID={`story-plate-${scene}`} pointerEvents="none" style={st.plateStage}>
      <Animated.View style={[StyleSheet.absoluteFillObject, driftStyle]}>
        <Image
          source={source}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          style={{ width: '100%', height: '100%' }}
        />
      </Animated.View>
    </View>
  );
};

const Sky: React.FC<{ width: number; height: number }> = ({ width, height }) => (
  <>
    {SKY.map(([x, y, s], k) => (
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
  </>
);

/** Layered NB3 papercraft diorama backdrop (uses bespoke intro NB3 plate when registered, else biome diorama). */
const ValleyBackdrop: React.FC<{
  variant?: 'twilight' | 'meadow';
  nb3Backdrop?: ReturnType<typeof getStoryIntroBackdrop>;
}> = ({ variant = 'twilight', nb3Backdrop }) => (
  <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
    <Image
      source={nb3Backdrop ?? (variant === 'meadow' ? NB3_ENV_ASSETS.stageMeadow : NB3_ENV_ASSETS.stageSummit)}
      resizeMode="cover"
      accessibilityIgnoresInvertColors
      style={{ width: '100%', height: '100%' }}
    />
    {variant === 'twilight' && !nb3Backdrop && (
      <View pointerEvents="none" style={st.twilightTint}>
        <Image
          source={NB3_SUMMIT_ASSETS.hubStars}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          style={{ width: '100%', height: 68, opacity: 0.72 }}
        />
      </View>
    )}
  </View>
);

/** Handcrafted papercraft flying saucer with disco dome lights & translucent tractor beam cone. */
const UfoSaucerSvg: React.FC<{ size: number; accent: string; showBeam?: boolean }> = ({
  size,
  accent,
  showBeam = true,
}) => {
  const h = showBeam ? Math.round(size * 1.15) : Math.round(size * 0.62);
  return (
    <Svg width={size} height={h} viewBox={showBeam ? '0 0 100 115' : '0 0 100 62'}>
      {showBeam && (
        <Polygon
          points="36,46 64,46 92,114 8,114"
          fill={BEAM_CYAN}
          fillOpacity={0.22}
        />
      )}
      {showBeam && (
        <Polygon
          points="42,46 58,46 76,114 24,114"
          fill={BEAM_MINT}
          fillOpacity={0.18}
        />
      )}
      {/* Glass brain-disco dome */}
      <Path
        d="M 28 32 C 28 10, 72 10, 72 32 Z"
        fill="#E0F7FA"
        fillOpacity={0.88}
        stroke={INK}
        strokeWidth={2.6}
      />
      {/* Saucer rim & body */}
      <Ellipse cx={50} cy={36} rx={42} ry={13} fill={accent} stroke={INK} strokeWidth={2.8} />
      <Ellipse cx={50} cy={34} rx={30} ry={7} fill="#FBF6EA" fillOpacity={0.45} />
      {/* Party dome lights */}
      <Circle cx={24} cy={37} r={3.6} fill={PAPER.goldLight} stroke={INK} strokeWidth={1.3} />
      <Circle cx={40} cy={41} r={3.6} fill="#F472B6" stroke={INK} strokeWidth={1.3} />
      <Circle cx={60} cy={41} r={3.6} fill="#38BDF8" stroke={INK} strokeWidth={1.3} />
      <Circle cx={76} cy={37} r={3.6} fill={PAPER.goldLight} stroke={INK} strokeWidth={1.3} />
      {/* Glowing tractor emitter ring */}
      <Ellipse cx={50} cy={47} rx={15} ry={4.2} fill={BEAM_MINT} stroke={INK} strokeWidth={1.8} />
    </Svg>
  );
};

/** Translucent glowing Claw-Machine Abduction Pod enveloping a captive friend. */
const ClawPodSvg: React.FC<{ size: number; popped?: boolean }> = ({ size, popped = false }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100">
    {/* Claw arm latch on top */}
    <Rect x={42} y={2} width={16} height={10} rx={3} fill={PAPER.gold} stroke={INK} strokeWidth={2.4} />
    <Path d="M 32 14 L 44 10 M 68 14 L 56 10" stroke={INK} strokeWidth={3} strokeLinecap="round" />
    {/* Translucent glowing bubble capsule */}
    <Circle
      cx={50}
      cy={54}
      r={40}
      fill={BEAM_CYAN}
      fillOpacity={popped ? 0.08 : 0.22}
      stroke={popped ? GOLD : BEAM_MINT}
      strokeWidth={3.2}
      strokeDasharray={popped ? '8,6' : undefined}
    />
    {/* Crisp highlight glint & energy band */}
    <Path
      d="M 24 38 C 28 24, 42 20, 50 20"
      fill="none"
      stroke="#FFFFFF"
      strokeOpacity={0.78}
      strokeWidth={3.2}
      strokeLinecap="round"
    />
    <Ellipse cx={50} cy={90} rx={24} ry={5} fill="#3B82F6" fillOpacity={0.55} stroke={INK} strokeWidth={2} />
  </Svg>
);

// ---------------------------------------------------------------------------
// Beat 1: Playful UFO saucers crash-land, zap the valley & beam friends into Claw Pods!
// ---------------------------------------------------------------------------

const FRONT_CAPTIVE_COUNT = Math.ceil(STORY_CAPTIVE_FRIENDS.length / 2);
const FRONT_CAPTIVES = STORY_CAPTIVE_FRIENDS.slice(0, FRONT_CAPTIVE_COUNT);
const BACK_CAPTIVES = STORY_CAPTIVE_FRIENDS.slice(FRONT_CAPTIVE_COUNT);

const AlienAbductionScene: React.FC<
  SceneSize & { fighter: CharacterName; nb3Backdrop?: ReturnType<typeof getStoryIntroBackdrop> }
> = ({ width, height: h, fighter, settled, paused, clockSec, nb3Backdrop }) => {
  const reduced = useReducedMotion();
  const snap = reduced || settled;
  const [cagedCount, setCagedCount] = useState(snap ? STORY_CAPTIVE_FRIENDS.length : 0);

  const isCompactScene = h < 185;
  const frontSlots = Math.max(3, FRONT_CAPTIVES.length);
  const friendSize = Math.round(Math.min(62, (width - 78) / (frontSlots + 0.7), h * 0.23));
  const podSize = Math.round(friendSize * 1.24);
  const backSlots = Math.max(2, BACK_CAPTIVES.length);
  const backFriendSize = Math.round(Math.min(friendSize * 0.74, (width - 80) / (backSlots + 0.9)));
  const backPodSize = Math.round(backFriendSize * 1.24);
  const backRowGap = Math.max(10, Math.min(44, Math.round((width - backSlots * backPodSize) / (backSlots + 1))));
  const frontRowGap = Math.max(6, Math.min(12, Math.round((width - frontSlots * podSize) / (frontSlots + 1))));
  const raiderSize = Math.round(Math.min(54, width * 0.14, h * 0.2));
  const ufoWidth = Math.round(Math.min(104, width * 0.28));

  useEffect(() => {
    if (snap) {
      setCagedCount(STORY_CAPTIVE_FRIENDS.length);
      return;
    }
    if (paused) return;
    const timers: ReturnType<typeof setTimeout>[] = STORY_CAPTIVE_FRIENDS.map((_, idx) =>
      setTimeout(() => {
        setCagedCount(c => Math.max(c, idx + 1));
        if (idx === 1) band.cue('foeDud');
      }, POD_FIRST_MS + Math.min(idx, 3) * POD_GAP_MS + POD_DROP_MS)
    );
    timers.push(setTimeout(() => band.cue('keyFound'), KEY_SCATTER_FIRST_MS + 120));
    return () => timers.forEach(clearTimeout);
  }, [snap, paused]);

  // Shocked hero gentle hop driven purely on GPU transform
  const heroShockStyle = useAnimatedStyle(() => {
    const hop = Math.abs(Math.sin(clockSec.value * 3)) * -4.5;
    return {
      transform: [{ translateY: hop }],
    };
  });

  return (
    <>
      <Sky width={width} height={h} />
      <ValleyBackdrop nb3Backdrop={nb3Backdrop} />
      <View style={[st.ground, { backgroundColor: PAPER.tealDark }]} />

      {/* Joyful UFO zap bolts & comic stars scattering over the meadow */}
      <View pointerEvents="none" style={st.zapLayer}>
        <Svg width={width} height={h} style={StyleSheet.absoluteFill}>
          <Path
            d={`M ${width * 0.28} ${h * 0.3} L ${width * 0.23} ${h * 0.44} L ${width * 0.3} ${h * 0.44} L ${width * 0.25} ${h * 0.56}`}
            fill="none"
            stroke={PAPER.goldLight}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d={`M ${width * 0.72} ${h * 0.28} L ${width * 0.77} ${h * 0.42} L ${width * 0.7} ${h * 0.42} L ${width * 0.75} ${h * 0.54}`}
            fill="none"
            stroke="#F472B6"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>

      {/* Playful descending UFO Saucers piloted by Cerebrum Armada raiders */}
      <View style={st.raiderRow} pointerEvents="none">
        {STORY_RAIDER_LEVELS.map((levelId, idx) => (
          <UfoSwoop
            key={levelId}
            testID={`story-ufo-${idx}`}
            fromX={idx === 0 ? -104 : 104}
            fromY={-80}
            delay={UFO_START_MS + idx * 56}
            settled={snap}
            clockSec={clockSec}
            phaseOffset={idx * 1.9}
          >
            <View style={st.ufoStack}>
              <View style={st.ufoPilotHead}>
                <EnemyAvatar
                  enemy={levelFoe(getLevel(levelId))}
                  size={raiderSize}
                  mood="menacing"
                  variant="closeup"
                  animate={false}
                  lightweight
                />
              </View>
              <UfoSaucerSvg
                size={ufoWidth}
                accent={idx === 0 ? '#A855F7' : '#38BDF8'}
                showBeam={!isCompactScene}
              />
            </View>
          </UfoSwoop>
        ))}
      </View>

      {/* Playable Hero watching in comic shock on the meadow edge */}
      {!isCompactScene && (
        <Animated.View
          testID="story-hero-shock"
          pointerEvents="none"
          style={[st.heroShockWrap, heroShockStyle]}
        >
          <View style={st.shockBadge}>
            <Text style={st.shockBadgeText}>?!</Text>
          </View>
          <FighterAvatar character={fighter} size={46} mood="urgent" animate={false} />
        </Animated.View>
      )}

      {/* Back row: glowing Claw-Machine Abduction Pods */}
      {BACK_CAPTIVES.length > 0 && (
        <View
          style={[
            st.captiveBackRow,
            { bottom: Math.round((isCompactScene ? 34 : 56) + podSize * 0.5), gap: backRowGap },
          ]}
          pointerEvents="none"
        >
          {BACK_CAPTIVES.map((name, idx) => (
            <View
              key={name}
              testID={`story-captive-${name}`}
              style={[st.captiveSlot, { width: backPodSize, height: backPodSize, opacity: 0.92 }]}
            >
              <FighterAvatar
                character={name}
                size={backFriendSize}
                mood={cagedCount > idx + FRONT_CAPTIVES.length ? 'urgent' : 'victory'}
                animate={false}
              />
              <DroppingClawPod
                size={backPodSize}
                delay={POD_FIRST_MS + (idx + 1) * POD_GAP_MS}
                settled={snap}
              />
            </View>
          ))}
        </View>
      )}

      {/* Front row: core friends beamed into glowing Claw Pods */}
      <View
        style={[st.captiveRow, { gap: frontRowGap }, isCompactScene && { bottom: 32 }]}
        pointerEvents="none"
      >
        {FRONT_CAPTIVES.map((name, idx) => (
          <View
            key={name}
            testID={`story-captive-${name}`}
            style={[st.captiveSlot, { width: podSize, height: podSize }]}
          >
            <FighterAvatar
              character={name}
              size={friendSize}
              mood={cagedCount > idx ? 'urgent' : 'victory'}
              animate={false}
            />
            <DroppingClawPod
              size={podSize}
              delay={POD_FIRST_MS + idx * POD_GAP_MS}
              settled={snap}
            />
          </View>
        ))}
      </View>

      {/* Three gleaming Golden Pod Keys scattered across the valley foreground */}
      <View style={[st.droppedKeysRow, isCompactScene && { bottom: 2 }]} pointerEvents="none">
        {([-1, 0, 1] as const).map((slot, idx) => (
          <ScatteredKey
            key={slot}
            fromX={-slot * 34}
            fromY={-56}
            tilt={slot * 16}
            delay={KEY_SCATTER_FIRST_MS + idx * 64}
            settled={snap}
          />
        ))}
      </View>
    </>
  );
};

/** Playful UFO saucer swooping in from an upper corner with gentle zero-allocation GPU hover wobble. */
const UfoSwoop: React.FC<{
  testID?: string;
  fromX: number;
  fromY: number;
  delay: number;
  settled: boolean;
  clockSec: SharedValue<number>;
  phaseOffset: number;
  children: React.ReactNode;
}> = ({ testID, fromX, fromY, delay, settled, clockSec, phaseOffset, children }) => {
  const x = useSharedValue(settled ? 0 : fromX);
  const y = useSharedValue(settled ? 0 : fromY);
  const o = useSharedValue(settled ? 1 : 0);

  useEffect(() => {
    if (settled) {
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(o);
      x.value = 0;
      y.value = 0;
      o.value = 1;
      return;
    }
    o.value = withDelay(delay, withTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    x.value = withDelay(delay, withSpring(0, SPRING.playful));
    y.value = withDelay(delay, withSpring(0, SPRING.playful));
    return () => {
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(o);
    };
  }, [settled, delay, x, y, o]);

  const style = useAnimatedStyle(() => {
    const hoverY = Math.sin(clockSec.value * 2 + phaseOffset) * 4.5;
    const tiltDeg = Math.sin(clockSec.value + phaseOffset) * 4;
    return {
      opacity: o.value,
      transform: [
        { translateX: x.value },
        { translateY: y.value + hoverY },
        { rotate: `${tiltDeg}deg` },
      ],
    };
  });

  return (
    <Animated.View testID={testID} style={style}>
      {children}
    </Animated.View>
  );
};

/** Glowing translucent Claw-Machine Abduction Pod beaming down over a friend. */
const DroppingClawPod: React.FC<{ size: number; delay: number; settled: boolean }> = ({
  size,
  delay,
  settled,
}) => {
  const y = useSharedValue(settled ? 0 : -112);
  const o = useSharedValue(settled ? 1 : 0);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);

  useEffect(() => {
    if (settled) {
      cancelAnimation(y);
      cancelAnimation(o);
      cancelAnimation(sx);
      cancelAnimation(sy);
      y.value = 0;
      o.value = 1;
      sx.value = 1;
      sy.value = 1;
      return;
    }
    o.value = withDelay(delay, withTiming(1, { duration: OVERLAP.uiContentMs, easing: EASE.ui }));
    y.value = withDelay(delay, withTiming(0, { duration: POD_DROP_MS, easing: EASE.impact }));
    sx.value = withDelay(
      delay + POD_DROP_MS,
      withSequence(
        withTiming(1.08, { duration: STAGGER.card, easing: EASE.ui }),
        withSpring(1, SPRING.snappy)
      )
    );
    sy.value = withDelay(
      delay + POD_DROP_MS,
      withSequence(
        withTiming(0.92, { duration: STAGGER.card, easing: EASE.ui }),
        withSpring(1, SPRING.snappy)
      )
    );
    return () => {
      cancelAnimation(y);
      cancelAnimation(o);
      cancelAnimation(sx);
      cancelAnimation(sy);
    };
  }, [settled, delay, y, o, sx, sy]);

  const style = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: y.value }, { scaleX: sx.value }, { scaleY: sy.value }],
  }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, st.cageDropWrap, style]}>
      <ClawPodSvg size={size} />
    </Animated.View>
  );
};

/** Golden Pod Key tumbling from the saucers onto the valley road. */
const ScatteredKey: React.FC<{
  fromX: number;
  fromY: number;
  tilt: number;
  delay: number;
  settled: boolean;
}> = ({ fromX, fromY, tilt, delay, settled }) => {
  const x = useSharedValue(settled ? 0 : fromX);
  const y = useSharedValue(settled ? 0 : fromY);
  const s = useSharedValue(settled ? 1 : 0.45);
  const rot = useSharedValue(settled ? tilt : tilt - 48);
  const o = useSharedValue(settled ? 1 : 0);

  useEffect(() => {
    if (settled) {
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(s);
      cancelAnimation(rot);
      cancelAnimation(o);
      x.value = 0;
      y.value = 0;
      s.value = 1;
      rot.value = tilt;
      o.value = 1;
      return;
    }
    o.value = withDelay(delay, withTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    x.value = withDelay(delay, withTiming(0, { duration: MS.move, easing: EASE.enterSoft }));
    y.value = withDelay(
      delay,
      withSequence(
        withTiming(fromY - 14, { duration: CREATURE_FX.fidgetFastMs, easing: EASE.enter }),
        withSpring(0, SPRING.snappy)
      )
    );
    s.value = withDelay(delay, withSpring(1, SPRING.snappy));
    rot.value = withDelay(delay, withTiming(tilt, { duration: MS.move, easing: EASE.enterSoft }));
    return () => {
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(s);
      cancelAnimation(rot);
      cancelAnimation(o);
    };
  }, [settled, delay, fromY, tilt, x, y, s, rot, o]);

  const style = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { rotate: `${rot.value}deg` },
      { scale: s.value },
    ],
  }));

  return (
    <Animated.View style={[st.keyBadge, style]}>
      <GoldenKeyArt size={30} />
    </Animated.View>
  );
};

// ---------------------------------------------------------------------------
// Beat 2: The Tri-Pattern Brain-Melt Discovery — 3 NShapes cards overload an alien brain!
// ---------------------------------------------------------------------------

const MiniShapeCard: React.FC<{ kind: 'circle' | 'triangle' | 'bolt' }> = ({ kind }) => {
  const color =
    kind === 'circle' ? NSHAPES_ORANGE : kind === 'triangle' ? NSHAPES_BLUE : NSHAPES_PINK;
  return (
    <View style={[st.miniCard, { borderColor: color }]}>
      <Svg width={28} height={28} viewBox="0 0 28 28">
        {kind === 'circle' && (
          <Circle cx={14} cy={14} r={9} fill={color} stroke={INK} strokeWidth={2} />
        )}
        {kind === 'triangle' && (
          <Polygon points="14,4 24,23 4,23" fill={color} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        )}
        {kind === 'bolt' && (
          <Path
            d="M 16 3 L 7 15 L 14 15 L 12 25 L 21 13 L 14 13 Z"
            fill={color}
            stroke={INK}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
        )}
      </Svg>
    </View>
  );
};

const BrainMeltScene: React.FC<
  SceneSize & { nb3Backdrop?: ReturnType<typeof getStoryIntroBackdrop> }
> = ({ width, height: h, settled, paused, clockSec, nb3Backdrop }) => {
  const reduced = useReducedMotion();
  const snap = reduced || settled;
  const zapProgress = useSharedValue(snap ? 1 : 0);
  const friendPop = useSharedValue(snap ? 1 : 0.78);

  useEffect(() => {
    if (snap) {
      cancelAnimation(zapProgress);
      cancelAnimation(friendPop);
      zapProgress.value = 1;
      friendPop.value = 1;
      return;
    }
    if (paused) return;
    zapProgress.value = withDelay(
      CREATURE_FX.fidgetFastMs,
      withTiming(1, { duration: MS.move, easing: EASE.enter })
    );
    friendPop.value = withDelay(MS.move + HIT.snapMs, withSpring(1, SPRING.playful));
    const t = setTimeout(() => band.cue('keyFound'), MS.move);
    return () => {
      clearTimeout(t);
      cancelAnimation(zapProgress);
      cancelAnimation(friendPop);
    };
  }, [snap, paused, zapProgress, friendPop]);

  const alienShakeStyle = useAnimatedStyle(() => {
    const wob = Math.sin(clockSec.value * 6) * (zapProgress.value * 5);
    return {
      transform: [{ rotate: `${wob}deg` }],
    };
  });
  const beamStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + zapProgress.value * 0.65,
    transform: [{ scaleX: 0.4 + zapProgress.value * 0.6 }],
  }));
  const friendStyle = useAnimatedStyle(() => ({
    transform: [{ scale: friendPop.value }],
  }));

  const isCompactScene = h < 185;
  const alienSize = isCompactScene ? 56 : 82;
  const friendSize = isCompactScene ? 44 : 62;
  const brainBotFoe = levelFoe(getLevel('2-4'));

  return (
    <>
      <Sky width={width} height={h} />
      <ValleyBackdrop nb3Backdrop={nb3Backdrop} />
      <View style={[st.ground, { backgroundColor: PAPER.tealDark }]} />

      <View style={st.brainMeltStage} pointerEvents="none">
        {/* Left: 3-card NShapes Harmonic Match */}
        <View testID="story-brain-melt-cards" style={st.cardsColumn}>
          <View style={st.cardsTrioRow}>
            <MiniShapeCard kind="circle" />
            <MiniShapeCard kind="triangle" />
            <MiniShapeCard kind="bolt" />
          </View>
          <PaperRibbon
            tone="gold"
            size="xs"
            stitched
            label="3-CARD MATCH!"
            style={st.choiceRibbon}
            textStyle={st.choiceRibbonText}
          />
        </View>

        {/* Center: Harmonic Logic Pulse */}
        <Animated.View style={[st.harmonicBeamWrap, beamStyle]}>
          <Svg width={56} height={34} viewBox="0 0 56 34">
            <Line x1={2} y1={17} x2={48} y2={17} stroke={PAPER.goldLight} strokeWidth={6} strokeLinecap="round" />
            <Path d="M 4 17 L 18 7 L 26 23 L 40 10 L 52 17" fill="none" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Animated.View>

        {/* Right: Glass-Dome Alien Brain Overload -> pops free Golden Key & Friend! */}
        <View style={st.overloadTargetCol}>
          <Animated.View style={alienShakeStyle}>
            <EnemyAvatar
              enemy={brainBotFoe}
              size={alienSize}
              mood="cornered"
              animate={false}
              lightweight
            />
          </Animated.View>
          <Animated.View style={[st.poppedLootRow, friendStyle]}>
            <View style={st.miniKeyPop}>
              <GoldenKeyArt size={22} />
            </View>
            <LivingBreath seedKey="story-keys-corgi" size={friendSize} active={!paused && !reduced}>
              <FighterAvatar character="Corgi" size={friendSize} mood="victory" animate={false} />
            </LivingBreath>
          </Animated.View>
        </View>
      </View>
    </>
  );
};

// ---------------------------------------------------------------------------
// Beat 3: Orange Tabby rallies opposite Scout Bloop to crash THEIR party!
// ---------------------------------------------------------------------------

const HeroRallyScene: React.FC<
  SceneSize & { fighter: CharacterName; nb3Backdrop?: ReturnType<typeof getStoryIntroBackdrop> }
> = ({ width, height, fighter, settled, clockSec, nb3Backdrop }) => {
  const isCompact = height < 185;
  const fighterSize = Math.round(Math.min(138, width * 0.34, height * 0.64));
  const scoutSize = Math.round(Math.min(106, width * 0.27, height * 0.52));
  const scoutFoe = levelFoe(getLevel('1-1'));

  const scoutBobStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.sin(clockSec.value * 2) * 4 }],
  }));

  return (
    <>
      <Sky width={width} height={height} />
      <ValleyBackdrop variant="meadow" nb3Backdrop={nb3Backdrop} />
      <View style={[st.ground, { backgroundColor: PAPER.tealDark }]} />
      <View style={[st.heroWrap, isCompact && { bottom: 4 }]}>
        <Rise delay={0} settled={settled}>
          <View style={st.heroShowdownRow}>
            <FighterAvatar
              character={fighter}
              size={fighterSize}
              mood="anticipation"
              reaction={{ type: 'entrance', id: 1 }}
            />
            <View style={st.heroKeyMedallion}>
              <View pointerEvents="none" style={st.keyMedallionStitch} />
              <Image
                source={NB3_ASSETS.mapIconKey}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={{ width: isCompact ? 24 : 30, height: isCompact ? 24 : 30 }}
              />
            </View>
            <Animated.View testID="story-scout-bloop" style={scoutBobStyle}>
              <EnemyAvatar
                enemy={scoutFoe}
                size={scoutSize}
                mood="menacing"
                animate={false}
                lightweight
              />
            </Animated.View>
          </View>
        </Rise>
      </View>
    </>
  );
};

/** Its children rise smoothly into place once (reduced motion / settled: immediate). */
const Rise: React.FC<{ delay: number; settled: boolean; children: React.ReactNode }> = ({
  delay,
  settled,
  children,
}) => {
  const reduced = useReducedMotion();
  const snap = reduced || settled;
  const o = useSharedValue(snap ? 1 : 0);
  const y = useSharedValue(snap ? 0 : 18);
  const s = useSharedValue(snap ? 1 : 0.9);
  useEffect(() => {
    if (snap) {
      cancelAnimation(o);
      cancelAnimation(y);
      cancelAnimation(s);
      o.value = 1;
      y.value = 0;
      s.value = 1;
      return;
    }
    o.value = withDelay(
      delay,
      withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS }),
      STAYS.reduceMotion
    );
    y.value = withDelay(delay, withTiming(0, { duration: MS.move, easing: EASE.enterSoft }));
    s.value = withDelay(delay, withSpring(1, SPRING.lively));
    return () => {
      cancelAnimation(o);
      cancelAnimation(y);
      cancelAnimation(s);
    };
  }, [snap, delay, o, y, s]);
  const style = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: y.value }, { scale: s.value }],
  }));
  return <Animated.View style={[{ alignItems: 'center' }, style]}>{children}</Animated.View>;
};

const st = StyleSheet.create({
  plateStage: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  root: { flex: 1, backgroundColor: NIGHT, alignItems: 'center', position: 'relative' },
  topRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    zIndex: 3,
  },
  topRowCompact: { minHeight: 40 },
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
  pauseText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.cream,
    fontWeight: '900',
    fontSize: 13,
    letterSpacing: -0.5,
  },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(251, 246, 234, 0.26)',
    borderWidth: 1,
    borderColor: 'rgba(251, 246, 234, 0.14)',
  },
  dotOn: { width: 22, backgroundColor: GOLD, borderColor: PAPER.goldEdge },
  dotDone: { backgroundColor: PAPER.goldDark, borderColor: PAPER.goldEdge },
  skip: {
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
  skipStitch: {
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
  skipText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.cream,
    fontWeight: '800',
    fontSize: 13.5,
    letterSpacing: 0.4,
  },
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
  pausedPillText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.goldLight,
    fontWeight: '900',
    fontSize: 12,
    letterSpacing: 1,
  },
  stageClip: { flex: 1, width: '100%', overflow: 'hidden', zIndex: 2 },
  bodyScroll: { flex: 1, width: '100%' },
  bodyScrollContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 4 },
  bodyScrollContentCompact: { paddingVertical: 2 },
  body: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: 14 },
  bodyCompact: { flex: 0, gap: 6 },
  scene: {
    overflow: 'hidden',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'rgba(242, 199, 68, 0.42)',
    backgroundColor: NIGHT,
    ...PAPER_SHADOW.md,
  },
  twilightTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 28, 42, 0.24)',
    alignItems: 'center',
  },
  skyStar: { position: 'absolute', backgroundColor: PAPER.goldLight, opacity: 0.85 },
  ground: {
    position: 'absolute',
    left: -40,
    right: -40,
    bottom: -70,
    height: 150,
    borderRadius: 300,
    borderTopWidth: 2,
    borderTopColor: '#66A89B',
  },
  zapLayer: { ...StyleSheet.absoluteFillObject, opacity: 0.88 },
  // Beat 1: UFO Abduction
  raiderRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 4,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 14,
  },
  ufoStack: { alignItems: 'center' },
  ufoPilotHead: { marginBottom: -14, zIndex: 2 },
  heroShockWrap: {
    position: 'absolute',
    left: 10,
    bottom: 44,
    alignItems: 'center',
    zIndex: 4,
  },
  shockBadge: {
    backgroundColor: PAPER.goldLight,
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
    marginBottom: 2,
  },
  shockBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', color: INK },
  captiveBackRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 44,
  },
  captiveRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 48,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 10,
  },
  captiveSlot: { alignItems: 'center', justifyContent: 'center' },
  cageDropWrap: { alignItems: 'center', justifyContent: 'center' },
  droppedKeysRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 6,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 32,
  },
  keyBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: GOLD,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: PAPER.goldEdge,
    borderBottomColor: '#9B7012',
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  // Beat 2: Brain-Melt Discovery
  brainMeltStage: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 14,
  },
  cardsColumn: { alignItems: 'center', gap: 8 },
  cardsTrioRow: { flexDirection: 'row', gap: 5 },
  miniCard: {
    width: 38,
    height: 48,
    borderRadius: 8,
    backgroundColor: PAPER.cream,
    borderWidth: 2,
    borderBottomWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  harmonicBeamWrap: { alignItems: 'center', justifyContent: 'center' },
  overloadTargetCol: { alignItems: 'center', gap: 4 },
  poppedLootRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniKeyPop: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: GOLD,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceRibbon: { alignSelf: 'center', maxWidth: '100%' },
  choiceRibbonText: { fontSize: 10, letterSpacing: 0.6 },
  // Beat 3: Hero Rally vs Scout Bloop
  heroWrap: { position: 'absolute', left: 0, right: 0, bottom: 10, alignItems: 'center' },
  heroShowdownRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  heroKeyMedallion: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: GOLD,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: PAPER.goldEdge,
    borderBottomColor: '#9B7012',
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  keyMedallionStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 19,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.48)',
  },
  words: { alignSelf: 'stretch', alignItems: 'center', gap: 8, paddingHorizontal: 24, minHeight: 112 },
  wordsCompact: { gap: 5, paddingHorizontal: 20, minHeight: 0 },
  wordsTight: { gap: 2, paddingHorizontal: 16, minHeight: 0 },
  speakerRibbon: { alignSelf: 'center', maxWidth: '100%' },
  speakerRibbonText: { fontSize: 10.5, letterSpacing: 1 },
  title: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    color: PAPER.cream,
    fontWeight: '900',
    fontSize: 24,
    lineHeight: 29,
    textAlign: 'center',
    textShadowColor: 'rgba(14, 20, 28, 0.65)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 3,
  },
  titleCompact: { fontSize: 21, lineHeight: 25 },
  titleTight: { fontSize: 18, lineHeight: 22 },
  text: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    color: PAPER.creamMuted,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 380,
  },
  textCompact: { fontSize: 14, lineHeight: 19 },
  textTight: { fontSize: 13, lineHeight: 17, maxWidth: 460 },
  footer: {
    alignSelf: 'stretch',
    paddingHorizontal: 20,
    alignItems: 'center',
    paddingTop: 8,
    backgroundColor: 'rgba(30, 44, 58, 0.92)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(242, 199, 68, 0.16)',
    zIndex: 3,
  },
  footerCompact: { paddingTop: 4 },
  ctaHost: { width: '100%', maxWidth: 440 },
  ctaText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
    fontWeight: '900',
    fontSize: 17,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  ctaTextCompact: { fontSize: 14.5 },
});

export default StoryIntro;
