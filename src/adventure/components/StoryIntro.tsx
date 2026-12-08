/**
 * The cold open: three short beats showing wild critters hoarding fallen Stars &
 * caging all 5 animal friends, Golden Keys scattered along the road so you can
 * free whoever you pick first, and your fighter with a live interactive 3-card
 * micro-Set (Orange Triangle, Orange Circle, Orange Bolt) visibly below the
 * words that launches 1-1!
 *
 * Two-stage tap (early body tap snaps current beat to settled; second
 * tap advances; explicit Next / Let's go! CTA advances immediately), live
 * tappable Beat-3 micro-Set, top-left Pause (`II` / `Esc`), and always-visible
 * `Skip`. Every animation runs once (nothing loops), uses `src/utils/motion.ts`
 * tokens on GPU transform/opacity only, and reduced motion starts settled.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Card from '@/components/Card';
import Icon from '@/components/Icon';
import { PaperRibbon, StitchedButton, TheaterCurtain } from '@/components/papercraft';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import {
  ARC,
  CREATURE_FX,
  EASE,
  HIT,
  MS,
  OVERLAP,
  SPRING,
  STAGGER,
  STAYS,
  reducedMs,
  sampleJumpArcY,
} from '@/utils/motion';
import { band, sfx } from '@/audio';
import type { Card as CardType, CharacterName } from '@/types';
import { STORY, STORY_CAPTIVE_FRIENDS, STORY_RAIDER_LEVELS, type StoryBeat } from '../data/story';
import { getLevel } from '../data/levels';
import { levelFoe } from '../data/foes';
import { LivingBreath } from './CompanionBubble';
import { CageBarsSvg, CagePadlockSvg, GoldenKeyArt } from './RescueArt';
import { INK } from './ui';

const NIGHT = PAPER.navy;
const DUSK = '#2A4056';
const GOLD = PAPER.gold;
/** The scene is as tall as the screen can spare (a short phone or landscape viewport still has room for the words) */
const sceneHeightFor = (windowHeight: number): number => {
  if (windowHeight > 0 && windowHeight < 520) {
    return Math.round(Math.max(118, Math.min(160, windowHeight * 0.35)));
  }
  return Math.round(Math.max(230, Math.min(380, windowHeight * 0.43)));
};

/** Fixed stars in the valley night sky */
const SKY: [number, number, number][] = [
  [0.08, 0.1, 3], [0.22, 0.24, 2], [0.34, 0.08, 2], [0.5, 0.14, 3], [0.64, 0.07, 2], [0.76, 0.22, 2],
  [0.88, 0.1, 3], [0.93, 0.3, 2], [0.14, 0.42, 2], [0.87, 0.44, 2],
];

/** Abduction choreography timings (ms) — derived from `src/utils/motion.ts` tokens */
const RAIDER_START_MS = 80;                  // f5: raiders swoop in
const CAGE_FIRST_MS = 240;                   // f15: first cage starts dropping
const CAGE_GAP_MS = 32;                      // tight 2-frame ripple across the cages
const CAGE_DROP_MS = MS.quick;               // 180 ms impact fall
const CAGE_ALL_LANDED_MS = CAGE_FIRST_MS + CAGE_GAP_MS * 2 + CAGE_DROP_MS; // 484 ms (~f30)
const KEY_SCATTER_FIRST_MS = CAGE_ALL_LANDED_MS + 32;  // 516 ms: keys pop out right after cages slam
const ABDUCTION_WORDS_MS = CAGE_ALL_LANDED_MS + 96;    // 580 ms: title rises cleanly once cages settle
const BEAT_HERO_COMPLETE_MS = 260;                     // crisp transition after tapping all 3 Beat-3 cards

interface Props {
  fighter: CharacterName;
  onDone: () => void;
}

const StoryIntro: React.FC<Props> = ({ fighter, onDone }) => {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winH > 0 && winH < 520;
  const usableW = Math.max(240, winW - insets.left - insets.right);
  const width = Math.min(usableW, 480);
  const sceneH = sceneHeightFor(winH);
  const heroSceneH = isShortLandscape
    ? Math.round(Math.max(76, Math.min(104, winH * 0.22)))
    : Math.round(Math.max(150, Math.min(220, winH * 0.28)));
  const beats = STORY.welcome;
  const [i, setI] = useState(0);
  const [beatSettled, setBeatSettled] = useState(reduced);
  const [paused, setPaused] = useState(false);
  const [heroSelectedIds, setHeroSelectedIds] = useState<string[]>([]);
  const [heroSetCompleted, setHeroSetCompleted] = useState(false);
  const doneFiredRef = useRef(false);
  const finishOnce = useCallback(() => {
    if (doneFiredRef.current) return;
    doneFiredRef.current = true;
    onDone();
  }, [onDone]);
  const beat = beats[i];
  const last = i === beats.length - 1;

  useEffect(() => {
    setHeroSelectedIds([]);
    setHeroSetCompleted(false);
  }, [i]);

  useEffect(() => {
    if (!heroSetCompleted || paused) return;
    const t = setTimeout(() => finishOnce(), BEAT_HERO_COMPLETE_MS);
    return () => clearTimeout(t);
  }, [heroSetCompleted, paused, finishOnce]);

  const toggleHeroCard = useCallback((id: string) => {
    if (heroSetCompleted || paused) return;
    if (heroSelectedIds.includes(id)) {
      sfx('click');
      setHeroSelectedIds(prev => prev.filter(x => x !== id));
      return;
    }
    const nextIds = [...heroSelectedIds, id];
    setHeroSelectedIds(nextIds);
    if (nextIds.length >= HERO_PREVIEW_CARDS.length) {
      sfx('match');
      setHeroSetCompleted(true);
    } else {
      sfx('click');
    }
  }, [heroSelectedIds, heroSetCompleted, paused]);

  // Dusk story music on mount, brightening to Ionian on Beat 3 Hero reveal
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

  // Reset settlement per beat and mark settled once the beat's words have arrived (pauses cleanly when paused)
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

  // Web keyboard support: Esc pauses/resumes; Enter/Space advances (or resumes when paused)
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

  // Smooth directional entrance on each beat swap (`MS.screen`, `EASE.enterSoft`, `STAYS` reduced-motion safe)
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

      {/* Beat 3 places the interactive 3 cards BELOW Words so "Tap the 3 cards below" is literally true.
          The stage clip + ScrollView guarantees words/scenes never overflow over topRow or story-next in short landscape. */}
      <Animated.View style={[st.stageClip, beatStageStyle]}>
        <ScrollView
          style={st.bodyScroll}
          contentContainerStyle={[st.bodyScrollContent, isShortLandscape && st.bodyScrollContentCompact]}
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          {beat.scene === 'hero' ? (
            <View style={[st.heroBody, isShortLandscape && st.heroBodyCompact]}>
              <View style={[st.scene, { width, height: heroSceneH }]}>
                <Hero
                  key={i}
                  width={width}
                  height={heroSceneH}
                  fighter={fighter}
                  settled={beatSettled}
                  paused={paused}
                  completed={heroSetCompleted}
                />
              </View>
              <TouchableOpacity
                testID="story-body"
                activeOpacity={1}
                onPress={handleBodyPress}
                style={st.wordsTap}
                accessibilityRole="button"
                accessibilityLabel={`${beat.title} ${beat.body}`}
              >
                <Words key={`w${i}`} beat={beat} fighter={fighter} settled={beatSettled} compact tight={isShortLandscape} />
              </TouchableOpacity>
              <HeroCardPracticeTray
                selectedIds={heroSelectedIds}
                completed={heroSetCompleted}
                settled={beatSettled}
                winH={winH}
                onToggle={toggleHeroCard}
              />
            </View>
          ) : (
            <TouchableOpacity
              testID="story-body"
              activeOpacity={1}
              onPress={handleBodyPress}
              style={[st.body, isShortLandscape && st.bodyCompact]}
              accessibilityRole="button"
              accessibilityLabel={`${beat.title} ${beat.body} Tap to continue`}
            >
              <View style={[st.scene, { width, height: sceneH }]}>
                <Scene key={i} beat={beat} width={width} height={sceneH} fighter={fighter} settled={beatSettled} paused={paused} />
              </View>
              <Words key={`w${i}`} beat={beat} fighter={fighter} settled={beatSettled} compact={isShortLandscape} tight={isShortLandscape} />
            </TouchableOpacity>
          )}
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

/** The words of a beat rise in smoothly right on the hero moment (or snap immediately when settled/reduced). */
const Words: React.FC<{ beat: StoryBeat; fighter: CharacterName; settled: boolean; compact?: boolean; tight?: boolean }> = ({
  beat,
  fighter,
  settled,
  compact = false,
  tight = false,
}) => {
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
      <Text style={[st.title, compact && st.titleCompact, tight && st.titleTight]}>{beat.spoken ? `“${beat.title}”` : beat.title}</Text>
      <Text style={[st.text, compact && st.textCompact, tight && st.textTight]}>{beat.body}</Text>
    </Animated.View>
  );
};

interface SceneSize {
  width: number;
  height: number;
  settled: boolean;
  paused: boolean;
}

const Scene: React.FC<SceneSize & { beat: StoryBeat; fighter: CharacterName }> = ({
  beat,
  width,
  height,
  fighter,
  settled,
  paused,
}) => {
  switch (beat.scene) {
    case 'abduction': return <Abduction width={width} height={height} settled={settled} paused={paused} />;
    case 'keys': return <KeysRoad width={width} height={height} settled={settled} paused={paused} />;
    case 'hero': return <Hero width={width} height={height} fighter={fighter} settled={settled} paused={paused} completed={false} />;
  }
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

/** Distant layered cut-paper valley silhouettes behind the meadow stage. */
const ValleyBackdrop: React.FC<{ width: number; height: number }> = ({ width, height: h }) => {
  const base = h;
  return (
    <Svg width={width} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Far twilight cut-paper peaks with subtle parchment edge highlights */}
      <Polygon
        points={`0,${base} ${width * 0.24},${h * 0.43} ${width * 0.52},${base}`}
        fill="#223549"
        stroke="#46637B"
        strokeWidth={1.5}
      />
      <Polygon
        points={`${width * 0.46},${base} ${width * 0.78},${h * 0.37} ${width},${base}`}
        fill="#223549"
        stroke="#46637B"
        strokeWidth={1.5}
      />
      <Polygon
        points={`${width * 0.26},${base} ${width * 0.52},${h * 0.48} ${width * 0.8},${base}`}
        fill={DUSK}
        stroke="#57758C"
        strokeWidth={1.4}
      />
      {/* Closer layered forest-teal paper hills */}
      <Path
        d={`M -10 ${base} Q ${width * 0.26} ${h * 0.64} ${width * 0.66} ${base} Z`}
        fill="#1D4B46"
        stroke="#4A867C"
        strokeWidth={1.5}
      />
      <Path
        d={`M ${width * 0.32} ${base} Q ${width * 0.72} ${h * 0.66} ${width + 10} ${base} Z`}
        fill={PAPER.teal}
        stroke="#62A397"
        strokeWidth={1.5}
      />
    </Svg>
  );
};

// ---------------------------------------------------------------------------
// Beat 1: Wild critters hoard fallen Stars, cage core Meadow friends, & scatter keys
// ---------------------------------------------------------------------------

const FRONT_CAPTIVE_COUNT = Math.ceil(STORY_CAPTIVE_FRIENDS.length / 2);
const FRONT_CAPTIVES = STORY_CAPTIVE_FRIENDS.slice(0, FRONT_CAPTIVE_COUNT);
const BACK_CAPTIVES = STORY_CAPTIVE_FRIENDS.slice(FRONT_CAPTIVE_COUNT);

const Abduction: React.FC<SceneSize> = ({ width, height: h, settled, paused }) => {
  const reduced = useReducedMotion();
  const snap = reduced || settled;
  const [cagedCount, setCagedCount] = useState(snap ? STORY_CAPTIVE_FRIENDS.length : 0);

  const isCompactScene = h < 185;
  const frontSlots = Math.max(3, FRONT_CAPTIVES.length);
  const friendSize = Math.round(Math.min(68, (width - 56) / (frontSlots + 0.5), h * 0.25));
  const cageSize = Math.round(friendSize * 1.24);
  const backSlots = Math.max(2, BACK_CAPTIVES.length);
  const backFriendSize = Math.round(
    Math.min(friendSize * 0.74, (width - 64) / (backSlots + 0.8))
  );
  const backCageSize = Math.round(backFriendSize * 1.24);
  const backRowGap = Math.max(10, Math.min(48, Math.round((width - backSlots * backCageSize) / (backSlots + 1))));
  const frontRowGap = Math.max(6, Math.min(12, Math.round((width - frontSlots * cageSize) / (frontSlots + 1))));
  const raiderSize = Math.round(Math.min(68, width * 0.17, h * 0.24));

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
      }, CAGE_FIRST_MS + Math.min(idx, 3) * CAGE_GAP_MS + CAGE_DROP_MS)
    );
    timers.push(setTimeout(() => band.cue('keyFound'), KEY_SCATTER_FIRST_MS + 120));
    return () => timers.forEach(clearTimeout);
  }, [snap, paused]);

  return (
    <>
      <Sky width={width} height={h} />
      <ValleyBackdrop width={width} height={h} />
      <View style={[st.ground, { backgroundColor: PAPER.tealDark }]} />

      {/* Gleaming fallen Star crest high above the valley */}
      <View style={st.shardCrest} pointerEvents="none">
        <Icon name="delapouite/falling-star" size={26} color={GOLD} />
      </View>

      {/* Mischievous enemy critters swooping down from upper corners */}
      <View style={st.raiderRow} pointerEvents="none">
        {STORY_RAIDER_LEVELS.map((levelId, idx) => (
          <RaiderSwoop
            key={levelId}
            fromX={idx === 0 ? -96 : 96}
            fromY={-74}
            delay={RAIDER_START_MS + idx * 56}
            settled={snap}
          >
            <EnemyAvatar
              enemy={levelFoe(getLevel(levelId))}
              size={raiderSize}
              mood="menacing"
              animate={false}
              lightweight
            />
          </RaiderSwoop>
        ))}
      </View>

      {/* Back row: smaller cages tucked slightly behind for the core Meadow captives */}
      {BACK_CAPTIVES.length > 0 && (
        <View
          style={[
            st.captiveBackRow,
            { bottom: Math.round((isCompactScene ? 34 : 58) + cageSize * 0.5), gap: backRowGap },
          ]}
          pointerEvents="none"
        >
          {BACK_CAPTIVES.map((name, idx) => (
            <View key={name} testID={`story-captive-${name}`} style={[st.captiveSlot, { width: backCageSize, height: backCageSize, opacity: 0.92 }]}>
              <FighterAvatar
                character={name}
                size={backFriendSize}
                mood={cagedCount > idx + FRONT_CAPTIVES.length ? 'urgent' : 'victory'}
                animate={false}
              />
              <DroppingCage
                size={backCageSize}
                delay={CAGE_FIRST_MS + (idx + 1) * CAGE_GAP_MS}
                settled={snap}
              />
            </View>
          ))}
        </View>
      )}

      {/* Front row: core friends standing in the valley — iron cages slam down right over them */}
      <View style={[st.captiveRow, { gap: frontRowGap }, isCompactScene && { bottom: 32 }]} pointerEvents="none">
        {FRONT_CAPTIVES.map((name, idx) => (
          <View key={name} testID={`story-captive-${name}`} style={[st.captiveSlot, { width: cageSize, height: cageSize }]}>
            <FighterAvatar
              character={name}
              size={friendSize}
              mood={cagedCount > idx ? 'urgent' : 'victory'}
              animate={false}
            />
            <DroppingCage
              size={cageSize}
              delay={CAGE_FIRST_MS + idx * CAGE_GAP_MS}
              settled={snap}
            />
          </View>
        ))}
      </View>

      {/* Three gleaming Golden Keys scattered across the valley foreground */}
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

/** Raider enemy swooping into its hovering perch from an upper corner. */
const RaiderSwoop: React.FC<{
  fromX: number;
  fromY: number;
  delay: number;
  settled: boolean;
  children: React.ReactNode;
}> = ({ fromX, fromY, delay, settled, children }) => {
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
    x.value = withDelay(delay, withTiming(0, { duration: MS.move, easing: EASE.enter }));
    y.value = withDelay(delay, withTiming(0, { duration: MS.move, easing: EASE.enter }));
    return () => {
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(o);
    };
  }, [settled, delay, x, y, o]);

  const style = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateX: x.value }, { translateY: y.value }],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
};

/** Iron cage + brass padlock slamming down over a friend with a 2-frame impact squash. */
const DroppingCage: React.FC<{ size: number; delay: number; settled: boolean }> = ({ size, delay, settled }) => {
  const y = useSharedValue(settled ? 0 : -118);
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
    y.value = withDelay(delay, withTiming(0, { duration: CAGE_DROP_MS, easing: EASE.impact }));
    sx.value = withDelay(
      delay + CAGE_DROP_MS,
      withSequence(
        withTiming(1.09, { duration: STAGGER.card, easing: EASE.ui }),
        withSpring(1, SPRING.snappy)
      )
    );
    sy.value = withDelay(
      delay + CAGE_DROP_MS,
      withSequence(
        withTiming(0.91, { duration: STAGGER.card, easing: EASE.ui }),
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
      <CageBarsSvg width={size} height={size} side="full" />
      <View style={st.cageMiniLock}>
        <CagePadlockSvg size={Math.round(size * 0.26)} />
      </View>
    </Animated.View>
  );
};

/** Golden Key tumbling from the raiders onto the valley road. */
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
    transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${rot.value}deg` }, { scale: s.value }],
  }));

  return (
    <Animated.View style={[st.keyBadge, style]}>
      <GoldenKeyArt size={30} />
    </Animated.View>
  );
};

// ---------------------------------------------------------------------------
// Beat 2: Winding map road with a Golden Key between two nodes → opens ANY friend!
// ---------------------------------------------------------------------------

const KeysRoad: React.FC<SceneSize> = ({ width, height: h, settled, paused }) => {
  const reduced = useReducedMotion();
  const snap = reduced || settled;
  const keyScale = useSharedValue(snap ? 1 : 0.72);
  const keyO = useSharedValue(snap ? 1 : 0);
  const barsSplit = useSharedValue(snap ? 1 : 0);
  const friendPop = useSharedValue(snap ? 1 : 0.88);

  useEffect(() => {
    if (snap) {
      cancelAnimation(keyO);
      cancelAnimation(keyScale);
      cancelAnimation(barsSplit);
      cancelAnimation(friendPop);
      keyO.value = 1;
      keyScale.value = 1;
      barsSplit.value = 1;
      friendPop.value = 1;
      return;
    }
    if (paused) return;
    const barsSplitAtMs = MS.move + STAGGER.item;
    keyO.value = withDelay(CREATURE_FX.fidgetFastMs, withTiming(1, { duration: MS.quick, easing: EASE.ui }));
    keyScale.value = withDelay(CREATURE_FX.fidgetFastMs, withSpring(1, SPRING.playful));
    barsSplit.value = withDelay(barsSplitAtMs, withTiming(1, { duration: MS.move, easing: EASE.enterSoft }));
    friendPop.value = withDelay(barsSplitAtMs + HIT.snapMs, withSpring(1, SPRING.playful));
    const t = setTimeout(() => band.cue('keyFound'), barsSplitAtMs);
    return () => {
      clearTimeout(t);
      cancelAnimation(keyO);
      cancelAnimation(keyScale);
      cancelAnimation(barsSplit);
      cancelAnimation(friendPop);
    };
  }, [snap, paused, keyO, keyScale, barsSplit, friendPop]);

  const keyStyle = useAnimatedStyle(() => ({
    opacity: keyO.value,
    transform: [{ scale: keyScale.value }],
  }));
  const leftBarStyle = useAnimatedStyle(() => {
    const t = barsSplit.value;
    const arcY = sampleJumpArcY(t, 12, ARC.jumpApexT) + 20 * t * t;
    return {
      opacity: 1 - t * 0.85,
      transform: [{ translateX: -t * 28 }, { translateY: arcY }, { rotate: `${-t * 16}deg` }],
    };
  });
  const rightBarStyle = useAnimatedStyle(() => {
    const t = barsSplit.value;
    const arcY = sampleJumpArcY(t, 12, ARC.jumpApexT) + 20 * t * t;
    return {
      opacity: 1 - t * 0.85,
      transform: [{ translateX: t * 28 }, { translateY: arcY }, { rotate: `${t * 16}deg` }],
    };
  });
  const friendStyle = useAnimatedStyle(() => ({
    transform: [{ scale: friendPop.value }],
  }));

  const isCompactScene = h < 185;
  const medallionSize = isCompactScene ? 64 : 96;
  const friendAvatarSize = isCompactScene ? 48 : 76;
  const barsSize = isCompactScene ? 62 : 94;
  const roadKeySize = isCompactScene ? 38 : 52;
  const roadY = Math.round(h * (isCompactScene ? 0.74 : 0.68));
  const leftX = Math.round(width * 0.19);
  const midX = Math.round(width * 0.5);
  const rightX = Math.round(width * 0.81);

  return (
    <>
      <Sky width={width} height={h} />
      <ValleyBackdrop width={width} height={h} />
      <View style={[st.ground, { backgroundColor: PAPER.tealDark }]} />

      {/* Winding cut-paper road between two level stones with the Golden Key right in between */}
      <Svg width={width} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Path
          d={`M ${leftX - 24} ${roadY + 12} Q ${midX} ${roadY - 22} ${rightX + 24} ${roadY + 12}`}
          stroke={PAPER.ink}
          strokeWidth={18}
          fill="none"
          strokeLinecap="round"
          opacity={0.45}
        />
        <Path
          d={`M ${leftX - 24} ${roadY + 12} Q ${midX} ${roadY - 22} ${rightX + 24} ${roadY + 12}`}
          stroke={PAPER.cream}
          strokeWidth={13}
          fill="none"
          strokeLinecap="round"
          opacity={0.95}
        />
        <Path
          d={`M ${leftX - 24} ${roadY + 12} Q ${midX} ${roadY - 22} ${midX} ${roadY - 5}`}
          stroke={GOLD}
          strokeWidth={6}
          fill="none"
          strokeLinecap="round"
        />
        <Circle cx={leftX} cy={roadY + 5} r={isCompactScene ? 12 : 16} fill={GOLD} stroke={INK} strokeWidth={2.5} />
        <Circle cx={rightX} cy={roadY + 5} r={isCompactScene ? 12 : 16} fill={PAPER.cream} stroke={INK} strokeWidth={2.5} />
      </Svg>

      {/* Freed friend preview glowing above the road key */}
      <View style={[st.keysPreviewStage, { top: isCompactScene ? 4 : Math.max(12, Math.round(h * 0.1)) }]} pointerEvents="none">
        <View style={[st.keysMedallion, { width: medallionSize, height: medallionSize, borderRadius: medallionSize / 2 }]}>
          <View pointerEvents="none" style={[st.medallionStitch, { borderRadius: medallionSize / 2 }]} />
          <Animated.View style={friendStyle}>
            <LivingBreath seedKey="story-keys-corgi" size={friendAvatarSize} active={!paused && !reduced}>
              <FighterAvatar character="Corgi" size={friendAvatarSize} mood="victory" animate={false} />
            </LivingBreath>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, st.centerAbs, leftBarStyle]}>
            <CageBarsSvg width={barsSize} height={barsSize} side="left" />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, st.centerAbs, rightBarStyle]}>
            <CageBarsSvg width={barsSize} height={barsSize} side="right" />
          </Animated.View>
        </View>
        <PaperRibbon
          tone="teal"
          size="xs"
          stitched
          label="YOUR CHOICE · FREE ANY FRIEND!"
          style={st.choiceRibbon}
          textStyle={st.choiceRibbonText}
        />
      </View>

      {/* Gleaming Golden Key sitting directly on the map path */}
      <Animated.View
        pointerEvents="none"
        style={[
          st.roadKeyMedallion,
          {
            width: roadKeySize,
            height: roadKeySize,
            borderRadius: roadKeySize / 2,
            left: midX - roadKeySize / 2,
            top: roadY - roadKeySize * 0.58,
          },
          keyStyle,
        ]}
      >
        <GoldenKeyArt size={isCompactScene ? 24 : 34} />
      </Animated.View>
    </>
  );
};

// ---------------------------------------------------------------------------
// Beat 3: Your starting fighter + Golden Key + LIVE interactive 3-card micro-Set!
// Cards render as Orange Triangle, Orange Circle, Orange Bolt (v0.1.173 identity).
// ---------------------------------------------------------------------------

const HERO_PREVIEW_CARDS: CardType[] = [
  { id: 'story-c1', shape: 'diamond', color: 'red', number: 1, shading: 'solid', selected: false },
  { id: 'story-c2', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false },
  { id: 'story-c3', shape: 'squiggle', color: 'red', number: 1, shading: 'solid', selected: false },
];

const HERO_CARD_LABELS = ['Orange Triangle', 'Orange Circle', 'Orange Bolt'] as const;

const Hero: React.FC<SceneSize & { fighter: CharacterName; completed: boolean }> = ({
  width,
  height,
  fighter,
  settled,
  completed,
}) => {
  const fighterSize = Math.round(Math.min(168, width * 0.42, height * 0.78));
  return (
    <>
      <Sky width={width} height={height} />
      <ValleyBackdrop width={width} height={height} />
      <View style={[st.ground, { backgroundColor: PAPER.tealDark }]} />
      <View style={st.heroWrap}>
        <Rise delay={0} settled={settled}>
          <View style={st.heroPortraitCol}>
            <View style={st.heroRow}>
              <FighterAvatar
                character={fighter}
                size={fighterSize}
                mood={completed ? 'victory' : 'anticipation'}
                reaction={completed ? { type: 'ecstatic', id: 2 } : { type: 'entrance', id: 1 }}
              />
              <View style={st.heroKeyMedallion}>
                <View pointerEvents="none" style={st.keyMedallionStitch} />
                <GoldenKeyArt size={34} />
              </View>
            </View>
          </View>
        </Rise>
      </View>
    </>
  );
};

/** Interactive Beat-3 practice Set tray rendered BELOW Words (outside overflow:hidden). */
const HeroCardPracticeTray: React.FC<{
  selectedIds: readonly string[];
  completed: boolean;
  settled: boolean;
  winH: number;
  onToggle: (id: string) => void;
}> = ({ selectedIds, completed, settled, winH, onToggle }) => {
  const cardW = winH < 520 ? 44 : winH < 660 ? 54 : 62;
  const cardH = Math.round(cardW * 1.32);
  return (
    <Rise delay={MS.quick} settled={settled}>
      <View style={st.miniSetCol} testID="story-hero-cards-tray">
        <View style={st.miniCardsRow}>
          {HERO_PREVIEW_CARDS.map((card, idx) => {
            const isSelected = selectedIds.includes(card.id);
            return (
              <TouchableOpacity
                key={card.id}
                testID={`story-hero-card-${idx}`}
                onPress={() => onToggle(card.id)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`${HERO_CARD_LABELS[idx]}${isSelected ? ', selected' : ''}`}
                style={[
                  st.heroCardBtn,
                  { width: cardW, height: cardH },
                  isSelected && st.heroCardSelected,
                ]}
              >
                <View pointerEvents="none" style={{ flex: 1 }}>
                  <Card card={{ ...card, selected: isSelected }} onClick={() => {}} isPaused />
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        <View
          testID={completed ? 'story-hero-set-complete' : 'story-hero-set-prompt'}
          style={[st.miniSetBadge, completed && st.miniSetBadgeDone]}
        >
          <Text style={st.miniSetBadgeText}>
            {completed
              ? '✓ MATCH! ALL ORANGE · 3 DIFFERENT SHAPES!'
              : selectedIds.length === 0
                ? 'TAP ALL 3 CARDS TO MAKE YOUR FIRST MATCH!'
                : `${HERO_PREVIEW_CARDS.length - selectedIds.length} MORE TO COMPLETE MATCH!`}
          </Text>
        </View>
      </View>
    </Rise>
  );
};

/** Its children rise smoothly into place once (reduced motion / settled: immediate). */
const Rise: React.FC<{ delay: number; settled: boolean; children: React.ReactNode }> = ({ delay, settled, children }) => {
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
    o.value = withDelay(delay, withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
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
  root: { flex: 1, backgroundColor: NIGHT, alignItems: 'center', position: 'relative' },
  topRow: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 12, zIndex: 3 },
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
  pauseText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '900', fontSize: 13, letterSpacing: -0.5 },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(251, 246, 234, 0.26)', borderWidth: 1, borderColor: 'rgba(251, 246, 234, 0.14)' },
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
  skipText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '800', fontSize: 13.5, letterSpacing: 0.4 },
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
  stageClip: { flex: 1, width: '100%', overflow: 'hidden', zIndex: 2 },
  bodyScroll: { flex: 1, width: '100%' },
  bodyScrollContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 4 },
  bodyScrollContentCompact: { paddingVertical: 2 },
  body: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: 14 },
  bodyCompact: { flex: 0, gap: 6 },
  heroBody: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: 10 },
  heroBodyCompact: { flex: 0, gap: 5 },
  wordsTap: { alignSelf: 'stretch', alignItems: 'center' },
  scene: { overflow: 'hidden' },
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
  shardCrest: { position: 'absolute', top: 6, alignSelf: 'center', opacity: 0.94 },
  // Beat 1: Abduction
  raiderRow: { position: 'absolute', left: 0, right: 0, top: 14, flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 32 },
  captiveBackRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 48 },
  captiveRow: { position: 'absolute', left: 0, right: 0, bottom: 52, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 12 },
  captiveSlot: { alignItems: 'center', justifyContent: 'center' },
  cageDropWrap: { alignItems: 'center', justifyContent: 'center' },
  cageMiniLock: { position: 'absolute', bottom: -2 },
  droppedKeysRow: { position: 'absolute', left: 0, right: 0, bottom: 8, flexDirection: 'row', justifyContent: 'center', gap: 34 },
  keyBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: GOLD,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: PAPER.goldEdge,
    borderBottomColor: '#9B7012',
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  // Beat 2: Keys road
  keysPreviewStage: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 6, paddingHorizontal: 10 },
  keysMedallion: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: PAPER.navySurface,
    borderWidth: 3,
    borderColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.md,
  },
  medallionStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(249, 223, 123, 0.55)',
  },
  choiceRibbon: { alignSelf: 'center', maxWidth: '100%' },
  choiceRibbonText: { fontSize: 10.5, letterSpacing: 0.6 },
  centerAbs: { alignItems: 'center', justifyContent: 'center' },
  roadKeyMedallion: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: GOLD,
    borderWidth: 2,
    borderBottomWidth: 5,
    borderColor: PAPER.goldEdge,
    borderBottomColor: '#9B7012',
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.md,
  },
  // Beat 3: Hero portrait + interactive micro-Set below words
  heroWrap: { position: 'absolute', left: 0, right: 0, bottom: 8, alignItems: 'center', gap: 6 },
  heroPortraitCol: { alignItems: 'center', gap: 4 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroKeyMedallion: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: GOLD,
    borderWidth: 2,
    borderBottomWidth: 5,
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
    borderRadius: 21,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.48)',
  },
  miniSetCol: {
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(24, 38, 52, 0.72)',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.navyBorder,
  },
  miniCardsRow: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  heroCardBtn: { transform: [{ translateY: 0 }] },
  heroCardSelected: { transform: [{ translateY: -6 }] },
  miniSetBadge: {
    backgroundColor: PAPER.teal,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.goldLight,
    paddingHorizontal: 12,
    paddingVertical: 4,
    ...PAPER_SHADOW.sm,
  },
  miniSetBadgeDone: { backgroundColor: '#1E7A55', borderColor: GOLD },
  miniSetBadgeText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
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
  text: { flexShrink: 1, fontFamily: BODY_FONT, color: PAPER.creamMuted, fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 380 },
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
  ctaText: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 17, letterSpacing: 1.5, textTransform: 'uppercase' },
  ctaTextCompact: { fontSize: 14.5 },
});

export default StoryIntro;
