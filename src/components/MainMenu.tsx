import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Platform,
  Linking,
  useWindowDimensions,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { WEB_POINTER, WEB_TEXT_BALANCE, WEB_TEXT_PRETTY } from '@/utils/webStyle';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { DISCORD_URL } from '@/utils/storeUrls';
import { triggerHaptic } from '@/utils/haptics';
import { playSound } from '@/utils/sounds';
import { band, isAudioAwaitingGesture, subscribeAudioUnlock, unlockAudio } from '@/audio';
import { useKeyboardActive } from '@/utils/keybindings';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  ACCESSIBLE,
  BTN_PRESS,
  EASE,
  MS,
  OVERLAP,
  SCALE,
  SPRING,
  SPRITE_TX,
  STAYS,
  reducedMs,
} from '@/utils/motion';
import { LivingBreath } from '@/adventure/components/CompanionBubble';
import { useEvoCounterExplainer } from '@/adventure/components/EvoCounterExplainer';
import {
  CraftIcon,
  NB3_ASSETS,
  NB3_METRICS,
  NB3_SLICES,
  NineSlicePlate,
  PaperSticker,
  PaperTextureLayer,
  WashiTape,
} from '@/components/papercraft';
import Icon, { IconName } from './Icon';
import { FighterAvatar } from './fighters';
import type { FighterReactionEvent } from '@/utils/fighterAnimations';
import { EnemyAvatar } from './enemies';
import { prefetchEnemyAtlas, prefetchEnemyThumbSheet } from './enemies/enemySpriteRegistry';
import { prefetchBiomeBackdrop } from '@/adventure/components/StageBackdrop';
import { scheduleIdlePrefetch } from '@/utils/imagePreload';
import { CHARACTERS } from '@/utils/gameDefinitions';
import { FreePlayDifficultyStorage, FreePlayRecordsStorage, LabsStorage } from '@/utils/freePlayStorage';
import { loadAdventureSave } from '@/adventure/save';
import { MAIN_LEVELS } from '@/adventure/data/levels';
import { getFrontierLevel, totalStars } from '@/adventure/progress';
import { levelFoe } from '@/adventure/data/foes';
import { formatBattleShort, formatVsFoe } from '@/adventure/battleLabels';
import { STORY_TAGLINE } from '@/adventure/data/story';
import { useSpotlightOptional } from '@/spotlight';
import { useWardrobe } from '@/context/WardrobeContext';
import { countEquippedCosmetics } from '@/rig/wardrobeStore';
import { loadSpireMeta, loadSpireRun } from '@/spire/save';
import { loadPrismMeta, loadPrismRun } from '@/prism/save';
import { version } from '../../package.json';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const UNIFIED_ELEVATOR_PITCH =
  'A card-matching game of shapes and colors!';

const START_HERE_QUIPS: readonly string[] = [
  'Psst—new here? My friends are literally in cages!',
  'Warm up here first—the scary mountain can wait!',
  'Zero homework, 100% shiny combos. Trust tiny paws!',
  'First time? Learn the ropes before the big climb!',
];

const GUIDE_WEB_PATH = '/guide';
const GUIDE_PUBLIC_URL = 'https://trioevo.com/guide';
const ABOUT_WEB_PATH = '/about';
const ABOUT_PUBLIC_URL = 'https://trioevo.com/about';
const SUPPORT_WEB_PATH = '/support';
const SUPPORT_PUBLIC_URL = 'https://trioevo.com/support';
const PRIVACY_WEB_PATH = '/privacy';
const PRIVACY_PUBLIC_URL = 'https://trioevo.com/privacy';

/** Warm matte cream cardstock matching the exact bottom paper tone of `home-bg-layer0.webp`. */
const HOME_CANVAS_CREAM = '#F7EFD8';

/** Resolve a static site page URL for Web and native builds. */
const resolveStaticSiteUrl = (
  webPath: string,
  publicUrl: string,
  pathname?: string
): string => {
  if (Platform.OS !== 'web') return publicUrl;
  const path =
    pathname ??
    (typeof window !== 'undefined' && window.location ? window.location.pathname : '');
  if (path === '/nshapes' || path.startsWith('/nshapes/')) {
    return `/nshapes${webPath}/`;
  }
  return webPath;
};

/** Resolve Guide URL for Web and native builds (no `/dojo` in URLs). */
export const resolveDojoUrl = (pathname?: string): string =>
  resolveStaticSiteUrl(GUIDE_WEB_PATH, GUIDE_PUBLIC_URL, pathname);
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

interface MainMenuProps {
  onSelectAdventure: () => void;
  onSelectSpire?: () => void;
  onSelectPrism?: () => void;
  /** When true (e.g. `?labs=1` or Labs opt-in), shows experimental Prism Deck entry */
  showPrismLabs?: boolean;
  onSelectFreeplay: () => void;
  onSelectOptions: () => void;
  onSelectLeaderboard?: () => void;
  /** True when a modal (Settings, Leaderboard, Replay) covers the Home screen so idle loops pause cleanly. */
  paused?: boolean;
}

/**
 * 3-layer registered Nano Banana 3 papercraft backdrop (`home-bg-layer0`,
 * `home-bg-layer1-clouds`, `home-bg-layer2-pines`). Clouds drift gently on a
 * GPU-only transform loop gated by `useAppActive()` & `!useReducedMotion()`.
 */
const HomePaperScenery: React.FC<{
  winW: number;
  insetsTop: number;
  isShort: boolean;
  paused?: boolean;
}> = React.memo(function HomePaperScenery({ winW, insetsTop, isShort, paused = false }) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const cloudDrift = useSharedValue(0);
  const running = appActive && !reducedMotion && !paused;

  useEffect(() => {
    if (!running) {
      cancelAnimation(cloudDrift);
      cloudDrift.value = 0;
      return;
    }
    cloudDrift.value = -1;
    cloudDrift.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 4600, easing: EASE.drift }),
        withTiming(-1, { duration: 4600, easing: EASE.drift })
      ),
      -1
    );
    return () => cancelAnimation(cloudDrift);
  }, [running, cloudDrift]);

  const cloudStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: cloudDrift.value * 5.5 }],
  }));

  const stageW = Math.min(Math.max(winW, 320), 520);
  const stageH = Math.round(stageW / NB3_METRICS.homeBgAspect);
  const isWideDesktop = winW > 540;
  // Align pine trees cleanly behind the arched subtitle ribbon & hills right behind the shadowbox top rim
  const topOffset = isShort
    ? -26
    : isWideDesktop
      ? -34
      : winW < 365
        ? -10
        : Math.max(14, insetsTop + 16);
  const webFeatherMask =
    Platform.OS === 'web'
      ? ({
          maskImage: isWideDesktop
            ? 'linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%)'
            : 'linear-gradient(to bottom, black 0%, black 86%, transparent 100%)',
          WebkitMaskImage: isWideDesktop
            ? 'linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%)'
            : 'linear-gradient(to bottom, black 0%, black 86%, transparent 100%)',
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View pointerEvents="none" style={styles.sceneryBackdrop}>
      <View
        style={[
          styles.sceneryPoster,
          { width: stageW, height: stageH, top: topOffset },
          webFeatherMask,
        ]}
      >
        <Image
          source={NB3_ASSETS.homeBgLayer0}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={styles.sceneryLayerImg}
        />
        <Animated.View style={[StyleSheet.absoluteFillObject, cloudStyle]}>
          <Image
            source={NB3_ASSETS.homeBgLayer1Clouds}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={styles.sceneryLayerImg}
          />
        </Animated.View>
        <Image
          source={NB3_ASSETS.homeBgLayer2Pines}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={styles.sceneryLayerImg}
        />
      </View>
    </View>
  );
});

function ModeCard({
  onPress,
  variant,
  title,
  subtitle,
  badge,
  disabled = false,
  accessibilityLabel,
}: {
  onPress?: () => void;
  variant: 'spire' | 'prism' | 'freeplay';
  icon?: IconName;
  title: string;
  subtitle: string;
  badge?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const reducedMotion = useReducedMotion();
  const pressedSV = useSharedValue(0);
  const pointerTilt = usePointerTilt({ maxDeg: 2.5, liftPx: 2, disabled });

  useEffect(() => () => cancelAnimation(pressedSV), [pressedSV]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    pressedSV.value = withTiming(1, {
      duration: BTN_PRESS.pressInMs,
      easing: EASE.ui,
      ...(reducedMotion ? STAYS : {}),
    });
  }, [disabled, pressedSV, reducedMotion]);

  const handlePressOut = useCallback(() => {
    if (reducedMotion) {
      pressedSV.value = withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS });
    } else {
      pressedSV.value = withSpring(0, SPRING.snappy);
    }
  }, [pressedSV, reducedMotion]);

  const pressStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: 1 - pressedSV.value * (1 - BTN_PRESS.reducedOpacity),
        transform: [{ translateY: 0 }, { scale: 1 }],
      };
    }
    return {
      transform: [
        { translateY: pressedSV.value * BTN_PRESS.translateY },
        { scale: 1 - pressedSV.value * (1 - BTN_PRESS.scale) },
      ],
    };
  });

  const handlePress = () => {
    if (disabled || !onPress) return;
    triggerHaptic('light');
    playSound('click');
    onPress();
  };

  const isDarkCard = variant === 'spire' || variant === 'prism';
  const plateSource = isDarkCard ? NB3_ASSETS.homeCardSummit : NB3_ASSETS.homeCardFreeplay;
  const plateSlice = isDarkCard ? NB3_SLICES.homeCardSummit : NB3_SLICES.homeCardFreeplay;

  return (
    <Animated.View
      {...(pointerTilt.pointerHandlers as Record<string, unknown>)}
      style={pointerTilt.enabled ? pointerTilt.tiltStyle : undefined}
    >
      <AnimatedPressable
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        accessibilityLabel={accessibilityLabel ?? title}
        testID={`menu-${variant}`}
        style={[
          styles.modeCardOuter,
          !disabled && WEB_POINTER,
          pressStyle,
        ]}
      >
        {/* Preserved rim testID for backward compatibility */}
        <View
          pointerEvents="none"
          testID={`menu-${variant}-rim`}
          style={[
            styles.modeCardTopRim,
            { backgroundColor: PAPER_RIM.light },
          ]}
        />

        {/* Genuine Nano Banana 3 9-slice papercraft card plate */}
        <NineSlicePlate
          source={plateSource}
          slice={plateSlice.slice}
          edgeWidth={plateSlice.edgeWidth}
          style={styles.modeCardPlateFill}
        />

        <View
          style={[
            styles.modeCardInner,
            isDarkCard ? styles.spireInnerPad : styles.freeplayInnerPad,
          ]}
        >
          {/* Left NB3 die-cut sticker medallion */}
          <View style={styles.modeMedallionSlot}>
            {variant === 'spire' ? (
              <Image
                source={NB3_ASSETS.homeIconSummit}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={styles.modeMedallionImg}
              />
            ) : variant === 'freeplay' ? (
              <Image
                source={NB3_ASSETS.homeIconTarget}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={styles.modeMedallionImgSm}
              />
            ) : (
              <PaperSticker borderPx={2.6} showShadow>
                <View style={styles.prismMedallion}>
                  <CraftIcon name="sparkles" size={24} />
                </View>
              </PaperSticker>
            )}
          </View>

          {/* Title + NB3 stitched terracotta badge + subtitle */}
          <View style={styles.buttonTextContainer}>
            <View style={styles.buttonTitleRow}>
              <Text
                style={[
                  styles.menuButtonText,
                  isDarkCard ? styles.menuButtonTextLight : styles.menuButtonTextDark,
                ]}
              >
                {title}
              </Text>
              {badge && (
                <View
                  style={[
                    styles.menuBadge,
                    variant === 'spire'
                      ? styles.spireBadgeWrap
                      : variant === 'prism'
                        ? styles.prismBadgePatch
                        : styles.freeplayBadgePatch,
                  ]}
                >
                  {variant === 'spire' && (
                    <NineSlicePlate
                      source={NB3_ASSETS.homePillRoguelike}
                      slice={NB3_SLICES.homePillRoguelike.slice}
                      edgeWidth={NB3_SLICES.homePillRoguelike.edgeWidth}
                    />
                  )}
                  <Text
                    style={[
                      styles.menuBadgeText,
                      variant === 'spire'
                        ? styles.spireBadgeText
                        : variant === 'prism'
                          ? styles.prismBadgeText
                          : styles.freeplayBadgeText,
                    ]}
                  >
                    {badge}
                  </Text>
                </View>
              )}
            </View>
            <Text
              style={[
                styles.menuButtonSubtext,
                WEB_TEXT_PRETTY,
                isDarkCard ? styles.menuButtonSubtextLight : styles.menuButtonSubtextDark,
              ]}
            >
              {subtitle}
            </Text>
          </View>
        </View>
      </AnimatedPressable>
    </Animated.View>
  );
}

const MainMenu: React.FC<MainMenuProps> = ({
  onSelectAdventure,
  onSelectSpire,
  onSelectPrism,
  showPrismLabs = false,
  onSelectFreeplay,
  onSelectOptions,
  onSelectLeaderboard,
  paused = false,
}) => {
  const { width: winW, height: winH } = useWindowDimensions();
  const isNarrow = winW < 365;
  const isShort = winH <= 600;
  const reducedMotion = useReducedMotion();
  const { openStyleStore, getLoadout, isStoreOpen } = useWardrobe();
  const isMenuPaused = paused || isStoreOpen;
  const heroTilt = usePointerTilt({ maxDeg: 2.5, liftPx: 2 });

  const adventureSave = useMemo(() => {
    try {
      return loadAdventureSave();
    } catch {
      return null;
    }
  }, []);

  const initialMascotIdx = useMemo(() => {
    const idx = adventureSave
      ? CHARACTERS.findIndex(c => c.name === adventureSave.selectedFighter)
      : -1;
    return idx >= 0 ? idx : 0;
  }, [adventureSave]);

  const [mascotIndex, setMascotIndex] = useState(initialMascotIdx);
  const [outgoingMascotIndex, setOutgoingMascotIndex] = useState<number | null>(null);
  const outgoingSwapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [heroPressed, setHeroPressed] = useState(false);
  const [awaitingAudioGesture, setAwaitingAudioGesture] = useState<boolean>(() =>
    typeof isAudioAwaitingGesture === 'function' ? isAudioAwaitingGesture() : false
  );
  const [mascotReaction, setMascotReaction] = useState<FighterReactionEvent | null>(() =>
    reducedMotion ? null : { type: 'entrance', id: 1 }
  );
  const reactionSeq = useRef(1);
  const keyboardActive = useKeyboardActive();

  // Choreographed mount entrance: title → hero card (primary hero) → subordinate shelf
  const titleO = useSharedValue(0);
  const titleY = useSharedValue(reducedMotion ? 0 : 10);
  const heroO = useSharedValue(0);
  const heroY = useSharedValue(reducedMotion ? 0 : 16);
  const heroEnterS = useSharedValue(reducedMotion ? 1 : 0.96);
  const shelfO = useSharedValue(0);
  const shelfY = useSharedValue(reducedMotion ? 0 : 10);

  // Tactile Hero CTA press & dual-layer mascot swap crossfade
  const heroPressSV = useSharedValue(0);
  const mascotSwapProgress = useSharedValue(1);
  const mascotLeanX = useSharedValue(0);
  const mascotRingS = useSharedValue(0.8);
  const mascotRingO = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      const dur = reducedMs(MS.quick);
      titleY.value = 0;
      heroY.value = 0;
      heroEnterS.value = 1;
      shelfY.value = 0;
      titleO.value = withTiming(1, { duration: dur, easing: EASE.ui, ...STAYS });
      heroO.value = withDelay(OVERLAP.primaryMs, withTiming(1, { duration: dur, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
      shelfO.value = withDelay(OVERLAP.secondaryMs, withTiming(1, { duration: dur, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    } else {
      titleO.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      titleY.value = withTiming(0, { duration: MS.quick, easing: EASE.enter });

      heroO.value = withDelay(OVERLAP.uiContentMs, withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
      heroY.value = withDelay(OVERLAP.uiContentMs, withTiming(0, { duration: MS.move, easing: EASE.enterSoft }));
      heroEnterS.value = withDelay(OVERLAP.uiContentMs, withTiming(1, { duration: MS.move, easing: EASE.enter }));

      shelfO.value = withDelay(MS.feedback, withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
      shelfY.value = withDelay(MS.feedback, withTiming(0, { duration: MS.quick, easing: EASE.enter }));
    }

    return () => {
      cancelAnimation(titleO);
      cancelAnimation(titleY);
      cancelAnimation(heroO);
      cancelAnimation(heroY);
      cancelAnimation(heroEnterS);
      cancelAnimation(shelfO);
      cancelAnimation(shelfY);
      cancelAnimation(heroPressSV);
      cancelAnimation(mascotSwapProgress);
      cancelAnimation(mascotLeanX);
      cancelAnimation(mascotRingS);
      cancelAnimation(mascotRingO);
      if (outgoingSwapTimerRef.current) {
        clearTimeout(outgoingSwapTimerRef.current);
        outgoingSwapTimerRef.current = null;
      }
    };
  }, [
    reducedMotion,
    titleO,
    titleY,
    heroO,
    heroY,
    heroEnterS,
    shelfO,
    shelfY,
    heroPressSV,
    mascotSwapProgress,
    mascotLeanX,
    mascotRingS,
    mascotRingO,
  ]);

  // Warm drumless title theme on Main Menu; hand off seamlessly to incoming screens without stopping mid-bar
  React.useEffect(() => {
    if (typeof band?.playScreenMusic === 'function') {
      band.playScreenMusic('title');
    }
    const syncAwaiting = () => {
      if (typeof isAudioAwaitingGesture === 'function') {
        setAwaitingAudioGesture(isAudioAwaitingGesture());
      }
    };
    syncAwaiting();
    const unsub =
      typeof subscribeAudioUnlock === 'function' ? subscribeAudioUnlock(syncAwaiting) : undefined;
    return () => {
      unsub?.();
      if (typeof band?.releaseScreenMusic === 'function') {
        band.releaseScreenMusic('title');
      } else if (typeof band?.stop === 'function' && band.current === 'title') {
        band.stop();
      }
    };
  }, []);

  const spotlight = useSpotlightOptional();
  const dismissSpotlight = spotlight?.dismissTransient;
  useEffect(() => {
    dismissSpotlight?.();
  }, [dismissSpotlight]);

  const handleAdventurePress = useCallback(() => {
    triggerHaptic('light');
    playSound('click');
    onSelectAdventure();
  }, [onSelectAdventure]);

  const handleHeroPressIn = useCallback(() => {
    setHeroPressed(true);
    heroPressSV.value = withTiming(1, {
      duration: BTN_PRESS.pressInMs,
      easing: EASE.ui,
      ...(reducedMotion ? STAYS : {}),
    });
    if (!reducedMotion) {
      mascotLeanX.value = withTiming(5, { duration: MS.feedback, easing: EASE.enter });
    }
  }, [heroPressSV, mascotLeanX, reducedMotion]);

  const handleHeroPressOut = useCallback(() => {
    setHeroPressed(false);
    if (reducedMotion) {
      heroPressSV.value = withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS });
    } else {
      heroPressSV.value = withSpring(0, SPRING.snappy);
      mascotLeanX.value = withSpring(0, SPRING.snappy);
    }
  }, [heroPressSV, mascotLeanX, reducedMotion]);

  const handleMascotTap = useCallback(() => {
    triggerHaptic('light');
    playSound('click');
    const prevIdx = mascotIndex;
    const nextIdx = (prevIdx + 1) % CHARACTERS.length;
    setOutgoingMascotIndex(prevIdx);
    setMascotIndex(nextIdx);
    reactionSeq.current += 1;
    setMascotReaction({ type: 'pet', id: reactionSeq.current });

    if (outgoingSwapTimerRef.current) {
      clearTimeout(outgoingSwapTimerRef.current);
      outgoingSwapTimerRef.current = null;
    }

    const swapDur = reducedMotion ? ACCESSIBLE.fadeMs : SPRITE_TX.swapBlendMs;
    cancelAnimation(mascotSwapProgress);
    mascotSwapProgress.value = 0;
    mascotSwapProgress.value = withTiming(1, {
      duration: swapDur,
      easing: reducedMotion ? EASE.ui : EASE.state,
      ...STAYS,
    });

    outgoingSwapTimerRef.current = setTimeout(() => {
      outgoingSwapTimerRef.current = null;
      setOutgoingMascotIndex(null);
    }, swapDur + 16);

    if (!reducedMotion) {
      mascotRingS.value = 0.8;
      mascotRingS.value = withTiming(1.52, { duration: MS.move, easing: EASE.enterSoft });
      mascotRingO.value = withSequence(
        withTiming(0.92, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
        withTiming(0, { duration: MS.move, easing: EASE.enterSoft })
      );
    }
  }, [mascotIndex, mascotSwapProgress, mascotRingS, mascotRingO, reducedMotion]);

  // Web mash-to-play (`Enter` / `Space` launches Hero Adventure CTA when no modal is open)
  useKeyboardNav({
    enabled: true,
    priority: KEY_PRIORITY.SCREEN,
    onConfirm: handleAdventurePress,
  });

  // Hero Adventure summary: first invitation on 0-star save, or next frontier foe & star tally
  const adventure = useMemo(() => {
    const fallbackLevel = MAIN_LEVELS[0];
    const fallbackFoe = levelFoe(fallbackLevel);
    if (!adventureSave) {
      return {
        title: 'Adventure',
        subtitle: 'Free your caged friends · Map, foes & stars',
        isFresh: false,
        stars: 0,
        frontierLevel: fallbackLevel,
        frontierFoe: fallbackFoe,
      };
    }
    try {
      const stars = totalStars(adventureSave);
      const next = getFrontierLevel(adventureSave);
      const foe = levelFoe(next);
      if (stars === 0 && Object.keys(adventureSave.plays).length === 0) {
        return {
          title: 'Play',
          subtitle: STORY_TAGLINE,
          isFresh: true,
          stars: 0,
          frontierLevel: next,
          frontierFoe: foe,
        };
      }
      const battleShort = formatBattleShort(next.id);
      const vsFoe = formatVsFoe(foe.name, Boolean(next.rules.sandbox));
      return {
        title: 'Continue',
        subtitle: `${battleShort} · ${vsFoe}   ★ ${stars}`,
        subtitlePrefix: `${battleShort} · ${vsFoe}`,
        isFresh: false,
        stars,
        frontierLevel: next,
        frontierFoe: foe,
      };
    } catch {
      return {
        title: 'Adventure',
        subtitle: 'Free your caged friends · Map, foes & stars',
        isFresh: false,
        stars: 0,
        frontierLevel: fallbackLevel,
        frontierFoe: fallbackFoe,
      };
    }
  }, [adventureSave]);

  // Eagerly decode the tiny 80.6 KB shared Pose0 enemy thumb sheet on mount so the frontier
  // foe renders immediately with zero pop-in, then defer heavier offscreen backdrop + full
  // fight atlas pre-warming until well after Home's visible media settles (never starve 4G boot!).
  const frontierBiome = adventure.frontierLevel.biome;
  const frontierFoeName = adventure.frontierFoe.name;
  useEffect(() => {
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let cancelIdle: (() => void) | null = null;

    void prefetchEnemyThumbSheet().finally(() => {
      if (cancelled) return;
      timerId = setTimeout(() => {
        if (cancelled) return;
        cancelIdle = scheduleIdlePrefetch(() => {
          void prefetchBiomeBackdrop(frontierBiome);
          void prefetchEnemyAtlas(frontierFoeName);
        }, 600);
      }, 2200);
    });

    return () => {
      cancelled = true;
      if (timerId !== null) clearTimeout(timerId);
      cancelIdle?.();
    };
  }, [frontierBiome, frontierFoeName]);

  const spire = useMemo(() => {
    try {
      const active = loadSpireRun();
      const hasActiveRun = Boolean(active && active.phase !== 'defeat' && active.phase !== 'victory');
      const meta = loadSpireMeta();
      if (hasActiveRun && active) {
        const actLabel = active.endless ? `Endless A${active.act}` : `Act ${active.act}`;
        return {
          hasPlayed: true,
          title: 'Starfall Summit',
          subtitle: `Resume ${actLabel} · Floor ${active.floor} · ${active.hearts}/${active.maxHearts} HP`,
          badge: 'LIVE RUN',
        };
      }
      if (meta.totalRuns > 0) {
        return {
          hasPlayed: true,
          title: 'Starfall Summit',
          subtitle: `Best Floor ${meta.bestFloor} · ${meta.victories} Win${meta.victories === 1 ? '' : 's'}`,
          badge: meta.highestAscensionUnlocked > 0 ? `A${meta.highestAscensionUnlocked}` : 'ROGUELIKE',
        };
      }
      return {
        hasPlayed: false,
        title: 'Starfall Summit',
        subtitle: 'Climb where the star fell · Summit Roguelike & Endless',
        badge: 'ROGUELIKE',
      };
    } catch {
      return {
        hasPlayed: false,
        title: 'Starfall Summit',
        subtitle: 'Climb where the star fell · Summit Roguelike & Endless',
        badge: 'ROGUELIKE',
      };
    }
  }, []);

  const hasPlayedFreePlay = useMemo(() => {
    try {
      if (FreePlayDifficultyStorage.get() !== null) return true;
      const rec = FreePlayRecordsStorage.load();
      return rec.zen.totalSets > 0 || Object.keys(rec.dailyHistory).length > 0;
    } catch {
      return false;
    }
  }, []);

  const hasPlayedPrism = useMemo(() => {
    try {
      const active = loadPrismRun();
      if (active && active.phase !== 'defeat' && active.phase !== 'victory') return true;
      return loadPrismMeta().totalRuns > 0;
    } catch {
      return false;
    }
  }, []);

  const hasPlayedAdventure = useMemo(() => {
    if (!adventureSave) return false;
    try {
      return (
        totalStars(adventureSave) > 0 ||
        Object.keys(adventureSave.plays).length > 0 ||
        (adventureSave.seenMechanics?.length ?? 0) > 0
      );
    } catch {
      return false;
    }
  }, [adventureSave]);

  const isBrandNewPlayer =
    !hasPlayedAdventure && !spire.hasPlayed && !hasPlayedFreePlay && !hasPlayedPrism;
  const { openEvoExplainer, setActiveFighter } = useEvoCounterExplainer();

  useEffect(() => {
    if (adventureSave?.selectedFighter) {
      setActiveFighter(adventureSave.selectedFighter);
    }
  }, [adventureSave?.selectedFighter, setActiveFighter]);

  const prismVisible = Boolean(onSelectPrism && LabsStorage.isEnabled(showPrismLabs));

  const prism = useMemo(() => {
    if (!prismVisible) return null;
    try {
      const active = loadPrismRun();
      if (active && active.phase !== 'defeat' && active.phase !== 'victory') {
        const anteLabel = active.isEndless ? `Endless Ante ${active.ante}` : `Ante ${active.ante}`;
        return {
          title: 'Prism Deck',
          subtitle: `Resume ${anteLabel} · $${active.gold} · ${active.charms.length} Charm${active.charms.length === 1 ? '' : 's'}`,
          badge: 'LIVE RUN',
        };
      }
      const meta = loadPrismMeta();
      if (meta.totalRuns > 0) {
        return {
          title: 'Prism Deck',
          subtitle: `Turn-Based Combo Roguelike · Best A${meta.bestAnte} · ${meta.victories} Win${meta.victories === 1 ? '' : 's'}`,
          badge: 'LABS',
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      title: 'Prism Deck',
      subtitle: 'Turn-Based Combo Roguelike · Daily & Endless',
      badge: 'LABS',
    };
  }, [prismVisible]);

  const mascotCharacter = CHARACTERS[mascotIndex % CHARACTERS.length];
  const mascotEquippedCount = countEquippedCosmetics(getLoadout(mascotCharacter.name));
  const outgoingMascotCharacter =
    outgoingMascotIndex !== null ? CHARACTERS[outgoingMascotIndex % CHARACTERS.length] : null;
  const startHereQuip = START_HERE_QUIPS[mascotIndex % START_HERE_QUIPS.length];

  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleO.value,
    transform: [{ translateY: titleY.value }],
  }));

  const heroCardStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: heroO.value * (1 - heroPressSV.value * (1 - BTN_PRESS.reducedOpacity)),
        transform: [{ translateY: 0 }, { scale: 1 }],
      };
    }
    const pressScale = 1 - heroPressSV.value * (1 - SCALE.press);
    const pressY = heroPressSV.value * 3;
    return {
      opacity: heroO.value,
      transform: [
        { translateY: heroY.value + pressY },
        { scale: heroEnterS.value * pressScale },
      ],
    };
  });

  const mascotOutWrapStyle = useAnimatedStyle(() => {
    const p = mascotSwapProgress.value;
    const outOpacity = p >= 0.999 ? 0 : (1 - p) * (1 + 0.55 * p);
    const outScale = reducedMotion ? 1 : 1 - 0.05 * p;
    return {
      opacity: outOpacity,
      transform: [{ translateX: mascotLeanX.value }, { scale: outScale }],
    };
  });

  const mascotWrapStyle = useAnimatedStyle(() => {
    const p = mascotSwapProgress.value;
    const inScale = reducedMotion ? 1 : 0.95 + 0.05 * p;
    return {
      opacity: p,
      transform: [{ translateX: mascotLeanX.value }, { scale: inScale }],
    };
  });

  const mascotRingStyle = useAnimatedStyle(() => ({
    opacity: mascotRingO.value,
    transform: [{ scale: mascotRingS.value }],
  }));

  const shelfStyle = useAnimatedStyle(() => ({
    opacity: shelfO.value,
    transform: [{ translateY: shelfY.value }],
  }));

  const handleOpenDojo = () => {
    triggerHaptic('light');
    playSound('click');
    const url = resolveDojoUrl();
    void Linking.openURL(url).catch(() => {
      /* ignore if browser handler unavailable */
    });
  };

  const handleOpenStaticPage = (webPath: string, publicUrl: string) => {
    triggerHaptic('light');
    playSound('click');
    const url = resolveStaticSiteUrl(webPath, publicUrl);
    void Linking.openURL(url).catch(() => {
      /* ignore if browser handler unavailable */
    });
  };

  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const tileSize = isShort ? 42 : isNarrow ? 44 : 49;
  const fighterSize = isShort ? 76 : isNarrow ? 84 : 98;
  const foeSize = isShort ? 76 : isNarrow ? 86 : 100;
  const swordsSize = isShort ? 38 : isNarrow ? 44 : 52;

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {/* Subtle seamless paper grain matching `home-bg-layer0.webp` on wide viewports & below fold */}
      <PaperTextureLayer tone="cream" opacity={0.42} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, isShort && styles.contentShort]}
        showsVerticalScrollIndicator={false}
      >
        {/* Genuine Nano Banana 3 layered clouds, origami pines, hills & daisies */}
        <HomePaperScenery winW={winW} insetsTop={insets.top} isShort={isShort} paused={isMenuPaused} />

        {/* Single-Row Top Perimeter Bar: genuine NB3 beveled paper tiles */}
        <View style={styles.topUtilityBar}>
          <View style={styles.utilityLeftGroup}>
            {onSelectLeaderboard && (
              <Pressable
                testID="menu-leaderboard-top"
                onPress={() => {
                  triggerHaptic('light');
                  playSound('click');
                  onSelectLeaderboard();
                }}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Open Leaderboards and Friends"
                style={({ pressed }) => [
                  styles.utilityTileBtn,
                  { width: tileSize, height: tileSize },
                  pressed && styles.menuButtonPressed,
                  WEB_POINTER,
                ]}
              >
                <Image
                  source={NB3_ASSETS.homeTileTrophy}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                  style={styles.utilityTileImg}
                />
              </Pressable>
            )}
            {!adventure.isFresh && (
              <Pressable
                testID="menu-dojo-link"
                onPress={handleOpenDojo}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="link"
                accessibilityLabel="Open TrioEvo Guide"
                style={({ pressed }) => [
                  styles.utilityTileBtn,
                  { width: tileSize, height: tileSize },
                  pressed && styles.menuButtonPressed,
                  WEB_POINTER,
                ]}
              >
                <Image
                  source={NB3_ASSETS.homeTileBook}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                  style={styles.utilityTileImg}
                />
              </Pressable>
            )}
          </View>

          {Platform.OS === 'web' && awaitingAudioGesture && (
            <Pressable
              testID="menu-tap-for-music"
              onPress={() => {
                triggerHaptic('light');
                if (typeof unlockAudio === 'function') {
                  unlockAudio();
                }
                if (typeof isAudioAwaitingGesture === 'function') {
                  setAwaitingAudioGesture(isAudioAwaitingGesture());
                }
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Play music"
              style={({ pressed }) => [
                styles.musicUnlockPill,
                PAPER_SHADOW.sm,
                pressed && styles.menuButtonPressed,
                WEB_POINTER,
              ]}
            >
              <CraftIcon name="music-note" size={14} />
              <Text style={styles.musicUnlockPillText} numberOfLines={1}>
                Play music
              </Text>
            </Pressable>
          )}

          <View style={styles.utilityRightGroup}>
            <Pressable
              testID="menu-style-store"
              onPress={() => {
                triggerHaptic('light');
                playSound('click');
                openStyleStore(mascotCharacter.name);
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Open Free Style Store for ${mascotCharacter.name}`}
              style={({ pressed }) => [
                styles.utilityTileBtn,
                { width: tileSize, height: tileSize },
                pressed && styles.menuButtonPressed,
                WEB_POINTER,
              ]}
            >
              <Image
                source={NB3_ASSETS.homeTileJester}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={styles.utilityTileImg}
              />
              {mascotEquippedCount > 0 && (
                <View style={[styles.styleCountDot, PAPER_SHADOW.sm]}>
                  <Text style={styles.styleCountDotText}>{mascotEquippedCount}</Text>
                </View>
              )}
            </Pressable>

            <Pressable
              onPress={() => {
                triggerHaptic('light');
                playSound('click');
                onSelectOptions();
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Options"
              testID="menu-options"
              style={({ pressed }) => [
                styles.utilityTileBtn,
                { width: tileSize, height: tileSize },
                pressed && styles.menuButtonPressed,
                WEB_POINTER,
              ]}
            >
              <Image
                source={NB3_ASSETS.homeTileGear}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={styles.utilityTileImg}
              />
            </Pressable>
          </View>
        </View>

        {/* Center Sculpted Cut-Paper TRIOEVO Wordmark + Arched Folded-Tail Ribbon */}
        <Animated.View style={[styles.titleSection, isShort && styles.titleSectionShort, titleStyle]}>
          <View
            style={[
              styles.logoFrame,
              {
                maxWidth: isShort ? 236 : isNarrow ? 286 : 344,
              },
            ]}
            accessibilityLabel="TrioEvo"
          >
            <Image
              source={NB3_ASSETS.homeTitleLogo}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              style={styles.logoImg}
            />
            <Pressable
              testID="title-evo-tapzone"
              onPress={() => openEvoExplainer({ fighter: adventureSave?.selectedFighter ?? 'Orange Tabby' })}
              accessibilityRole="button"
              accessibilityLabel="EVO — tap to learn about the Evolution Counter"
              style={styles.titleEvoTapZone}
            />
          </View>

          <View
            style={[
              styles.subtitleRibbonWrap,
              {
                maxWidth: isShort ? 304 : isNarrow ? 314 : 362,
              },
            ]}
          >
            <Image
              source={NB3_ASSETS.homeSubtitleRibbon}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              style={styles.subtitleRibbonImg}
            />
            <Text
              style={[
                styles.pitch,
                isNarrow && styles.pitchNarrow,
                isShort && styles.pitchShort,
                Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as unknown as TextStyle) : null,
              ]}
              testID="menu-pitch"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {UNIFIED_ELEVATOR_PITCH}
            </Text>
          </View>
        </Animated.View>

        {/* Dominant 3D Recessed Corrugated Cardboard Shadowbox Hero Card */}
        <View style={[styles.menuSection, isShort && styles.menuSectionShort]}>
          <Animated.View
            {...(heroTilt.pointerHandlers as Record<string, unknown>)}
            style={[
              styles.heroStack,
              heroTilt.enabled ? heroTilt.tiltStyle : undefined,
              heroCardStyle,
            ]}
          >
            {isBrandNewPlayer && (
              <Pressable
                testID="menu-start-here"
                onPress={handleAdventurePress}
                onPressIn={handleHeroPressIn}
                onPressOut={handleHeroPressOut}
                accessibilityRole="button"
                accessibilityLabel={`Start here: ${startHereQuip}`}
                style={[
                  styles.startHereWrap,
                  !reducedMotion && styles.startHereTilted,
                  WEB_POINTER,
                ]}
              >
                <View style={[styles.startHereBubble, PAPER_SHADOW.sm]}>
                  <PaperTextureLayer tone="cream" opacity={0.5} borderRadius={10} />
                  <WashiTape
                    variant="gold"
                    angle={14}
                    width={36}
                    height={11}
                    opacity={0.76}
                    style={styles.startHereTape}
                  />
                  <View style={styles.startHerePill}>
                    <CraftIcon name="sparkles" size={13} />
                    <Text style={styles.startHerePillText}>START HERE!</Text>
                  </View>
                  <Text style={styles.startHereQuip}>{startHereQuip}</Text>
                </View>
                <View pointerEvents="none" style={styles.startHereTail} />
              </Pressable>
            )}

            {/* 5-Layer Registered NB3 Shadowbox + CONTINUE Diorama Assembly */}
            <View
              testID="menu-hero-surface"
              style={[
                styles.nb3Shadowbox,
                isShort && styles.nb3ShadowboxShort,
              ]}
            >
              {/* Z=1: Recessed miniature meadow diorama (masked strictly to window interior) */}
              <Image
                source={NB3_ASSETS.homeShadowboxDiorama}
                resizeMode="stretch"
                accessibilityIgnoresInvertColors
                style={styles.nb3ShadowboxLayer}
              />

              {/* Z=2: Live interactive Fighter + NB3 Crossed Swords + Frontier Foe stage */}
              <View style={styles.heroWindowStage} testID="menu-hero-stage">
                <Pressable
                  testID="main-menu-mascot-tap"
                  onPress={handleMascotTap}
                  accessibilityRole="button"
                  accessibilityLabel={`Cheer ${mascotCharacter.name} and preview next companion`}
                  style={[styles.heroAvatarBadge, { width: fighterSize }, WEB_POINTER]}
                >
                  <View pointerEvents="none" style={styles.heroStandeeShadow} />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: 'absolute',
                        width: fighterSize,
                        height: fighterSize,
                        borderRadius: fighterSize / 2,
                        borderWidth: 3.5,
                        borderColor: PAPER.gold,
                      },
                      mascotRingStyle,
                    ]}
                  />
                  {outgoingMascotCharacter && (
                    <Animated.View
                      pointerEvents="none"
                      testID="main-menu-mascot-outgoing"
                      style={[styles.mascotOutLayer, mascotOutWrapStyle]}
                    >
                      <FighterAvatar
                        key={`out-${outgoingMascotCharacter.name}`}
                        character={outgoingMascotCharacter}
                        size={fighterSize}
                        mood="idle"
                        animate={false}
                        lightweight
                        paperCutout
                        showStandeeBase
                        testID="main-menu-mascot-prev"
                      />
                    </Animated.View>
                  )}
                  <Animated.View style={mascotWrapStyle}>
                    <FighterAvatar
                      key={mascotCharacter.name}
                      character={mascotCharacter}
                      size={fighterSize}
                      mood={heroPressed ? 'anticipation' : 'idle'}
                      reaction={mascotReaction}
                      paused={isMenuPaused}
                      paperCutout
                      showStandeeBase
                      testID="main-menu-mascot"
                    />
                  </Animated.View>
                </Pressable>

                <Pressable
                  onPress={handleAdventurePress}
                  onPressIn={handleHeroPressIn}
                  onPressOut={handleHeroPressOut}
                  accessibilityRole="button"
                  accessibilityLabel={`Next: ${formatBattleShort(adventure.frontierLevel.id)} ${formatVsFoe(adventure.frontierFoe.name, Boolean(adventure.frontierLevel.rules.sandbox))}`}
                  style={[styles.heroStageRight, WEB_POINTER]}
                >
                  <View style={styles.heroVsCenter}>
                    <Image
                      source={NB3_ASSETS.homeIconSwords}
                      resizeMode="contain"
                      accessibilityIgnoresInvertColors
                      style={{ width: swordsSize, height: swordsSize }}
                    />
                  </View>

                  <View style={[styles.heroFoeBadge, { width: foeSize }]} testID="menu-frontier-foe">
                    <View pointerEvents="none" style={styles.heroFoeShadow} />
                    <LivingBreath
                      seedKey={`menu-foe-${adventure.frontierFoe.name}`}
                      size={foeSize}
                      amplitude={0.036}
                      active={!isMenuPaused}
                    >
                      <EnemyAvatar
                        enemy={adventure.frontierFoe}
                        size={foeSize}
                        mood="idle"
                        animate={false}
                        lightweight
                        paperCutout
                        showStandeeBase
                      />
                    </LivingBreath>
                  </View>
                </Pressable>
              </View>

              {/* Z=3: Foreground corner cut-paper grass tufts overlapping standee feet */}
              <View pointerEvents="none" style={[styles.nb3ShadowboxLayer, styles.nb3ShadowboxGrassLayer]}>
                <Image
                  source={NB3_ASSETS.homeShadowboxGrass}
                  resizeMode="stretch"
                  accessibilityIgnoresInvertColors
                  style={styles.nb3ShadowboxImgFill}
                />
              </View>

              {/* Z=4: Stepped 3D kraft cardboard shadowbox frame + stitched gold CONTINUE plaque */}
              <View pointerEvents="none" style={[styles.nb3ShadowboxLayer, styles.nb3ShadowboxFrameLayer]}>
                <Image
                  source={NB3_ASSETS.homeShadowboxFrame}
                  resizeMode="stretch"
                  accessibilityIgnoresInvertColors
                  style={styles.nb3ShadowboxImgFill}
                />
              </View>

              {/* Z=5: Interactive CONTINUE text & star tally registered over the gold plaque */}
              <Pressable
                onPress={handleAdventurePress}
                onPressIn={handleHeroPressIn}
                onPressOut={handleHeroPressOut}
                accessibilityRole="button"
                accessibilityLabel={`Adventure: ${adventure.title}`}
                testID="menu-adventure"
                style={[styles.heroPlaqueOverlay, WEB_POINTER]}
              >
                <View style={styles.heroTitleRow}>
                  <Text
                    style={[
                      styles.heroTitle,
                      adventure.isFresh && styles.heroTitleFresh,
                      isNarrow && styles.heroTitleNarrow,
                      isShort && styles.heroTitleShort,
                      WEB_TEXT_BALANCE,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {adventure.title}
                  </Text>
                  {(adventure.isFresh || (keyboardActive && Platform.OS === 'web')) && (
                    <View style={styles.heroTitlePills}>
                      {adventure.isFresh && (
                        <View style={styles.heroBadge}>
                          <Text style={styles.heroBadgeText}>ADVENTURE</Text>
                        </View>
                      )}
                      {keyboardActive && Platform.OS === 'web' && (
                        <View style={styles.keycapBadge} testID="menu-enter-keycap">
                          <Text style={styles.keycapBadgeText}>ENTER</Text>
                        </View>
                      )}
                    </View>
                  )}
                </View>

                {'subtitlePrefix' in adventure && adventure.subtitlePrefix ? (
                  <View style={styles.heroSubtitleRow}>
                    <Text style={styles.srOnlyText}>
                      {`${adventure.subtitlePrefix}   ★ ${adventure.stars}`}
                    </Text>
                    <Text
                      accessible={false}
                      importantForAccessibility="no"
                      style={[
                        styles.heroSubtitle,
                        isNarrow && styles.heroSubtitleNarrow,
                        WEB_TEXT_PRETTY,
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {adventure.subtitlePrefix}
                    </Text>
                    <View
                      style={styles.heroStarGroup}
                      accessible={false}
                      importantForAccessibility="no-hide-descendants"
                    >
                      <Image
                        source={NB3_ASSETS.mapIconStar}
                        resizeMode="contain"
                        accessibilityIgnoresInvertColors
                        style={styles.heroStarImg}
                      />
                      <Text style={[styles.heroSubtitleCount, isNarrow && styles.heroSubtitleNarrow]}>
                        {adventure.stars}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <Text
                    style={[
                      styles.heroSubtitle,
                      adventure.isFresh && styles.heroSubtitleFresh,
                      isNarrow && styles.heroSubtitleNarrow,
                      WEB_TEXT_PRETTY,
                    ]}
                    numberOfLines={2}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    {adventure.subtitle}
                  </Text>
                )}
              </Pressable>
            </View>
          </Animated.View>

          {/* Secondary Mode Shelf (Starfall Summit, Labs Prism Deck, Free Play) */}
          <Animated.View style={[styles.secondaryShelf, shelfStyle]}>
            <View style={styles.expandedModesStack}>
              {onSelectSpire && (
                <ModeCard
                  onPress={onSelectSpire}
                  variant="spire"
                  icon="lorc/mountaintop"
                  title={spire.title}
                  subtitle={spire.subtitle}
                  badge={spire.badge}
                  accessibilityLabel={`Starfall Summit: ${spire.subtitle}`}
                />
              )}

              {prismVisible && prism && onSelectPrism && (
                <ModeCard
                  onPress={onSelectPrism}
                  variant="prism"
                  icon="lorc/crystal-shine"
                  title={prism.title}
                  subtitle={prism.subtitle}
                  badge={prism.badge}
                  accessibilityLabel={`Prism Deck: ${prism.subtitle}`}
                />
              )}

              <ModeCard
                onPress={onSelectFreeplay}
                variant="freeplay"
                icon="lorc/archery-target"
                title="Free Play"
                subtitle="Relaxed matching · Daily 3-min"
              />
            </View>
          </Animated.View>
        </View>

        {/* Quiet Footer: Discord · Guide · Version on warm cream paper */}
        <View style={styles.bottomSection}>
          <View style={styles.footerActionRow}>
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                playSound('click');
                void Linking.openURL(DISCORD_URL).catch(() => {
                  /* ignore */
                });
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              style={({ pressed }) => [
                styles.quietFooterLink,
                pressed && { opacity: 0.65 },
                WEB_POINTER,
              ]}
              accessibilityLabel="Join Discord"
              accessibilityRole="link"
            >
              <View style={styles.discordDot}>
                <Icon name="discord-symbol" size={11} color={COLORS.canvasWhite} noShadow />
              </View>
              <Text style={styles.quietDiscordText}>Discord</Text>
            </Pressable>

            {adventure.isFresh && (
              <>
                <Text style={styles.footerDot}>·</Text>
                <Pressable
                  testID="menu-dojo-link"
                  onPress={handleOpenDojo}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="link"
                  accessibilityLabel="Open TrioEvo Guide"
                  style={({ pressed }) => [
                    styles.quietFooterLink,
                    pressed && { opacity: 0.65 },
                    WEB_POINTER,
                  ]}
                >
                  <CraftIcon name="book" size={15} />
                  <Text style={styles.quietGuideText}>Guide</Text>
                </Pressable>
              </>
            )}

            <Text style={styles.footerDot}>·</Text>
            <Text style={styles.footerText}>v{version}</Text>
          </View>

          {Platform.OS === 'web' && (
            <View style={styles.footerLegalRow} testID="menu-web-legal-footer">
              <Text style={styles.footerLegalText}>© 2026 PlayAid LLC</Text>
              <Text style={styles.footerDot}>·</Text>
              <Pressable
                testID="menu-about-link"
                onPress={() => handleOpenStaticPage(ABOUT_WEB_PATH, ABOUT_PUBLIC_URL)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="link"
                accessibilityLabel="About PlayAid LLC"
                style={({ pressed }) => [
                  styles.quietLegalLink,
                  pressed && { opacity: 0.65 },
                  WEB_POINTER,
                ]}
              >
                <Text style={styles.quietLegalLinkText}>About</Text>
              </Pressable>
              <Text style={styles.footerDot}>·</Text>
              <Pressable
                testID="menu-support-link"
                onPress={() => handleOpenStaticPage(SUPPORT_WEB_PATH, SUPPORT_PUBLIC_URL)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="link"
                accessibilityLabel="Player Support and FAQ"
                style={({ pressed }) => [
                  styles.quietLegalLink,
                  pressed && { opacity: 0.65 },
                  WEB_POINTER,
                ]}
              >
                <Text style={styles.quietLegalLinkText}>Support</Text>
              </Pressable>
              <Text style={styles.footerDot}>·</Text>
              <Pressable
                testID="menu-privacy-link"
                onPress={() => handleOpenStaticPage(PRIVACY_WEB_PATH, PRIVACY_PUBLIC_URL)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="link"
                accessibilityLabel="Privacy Policy"
                style={({ pressed }) => [
                  styles.quietLegalLink,
                  pressed && { opacity: 0.65 },
                  WEB_POINTER,
                ]}
              >
                <Text style={styles.quietLegalLinkText}>Privacy</Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: HOME_CANVAS_CREAM,
    position: 'relative',
  },
  scroll: {
    flex: 1,
    zIndex: 1,
  },
  content: {
    position: 'relative',
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingTop: 18,
    paddingBottom: 14,
    paddingHorizontal: 14,
    gap: 14,
  },
  contentShort: {
    paddingTop: 6,
    paddingBottom: 6,
    gap: 5,
  },
  sceneryBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    overflow: 'hidden',
    zIndex: 0,
  },
  sceneryPoster: {
    position: 'relative',
    overflow: 'hidden',
  },
  sceneryLayerImg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  topUtilityBar: {
    position: 'relative',
    zIndex: 4,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: 8,
  },
  utilityLeftGroup: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 8,
  },
  utilityRightGroup: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 8,
  },
  utilityTileBtn: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  utilityTileImg: {
    width: '100%',
    height: '100%',
  },
  musicUnlockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
    gap: 4,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#FFF6D8',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
  },
  musicUnlockPillText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.ink,
    flexShrink: 1,
  },
  styleCountDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    backgroundColor: '#D9413B',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  styleCountDotText: {
    fontSize: 10,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    color: '#FFFFFF',
  },
  titleSection: {
    position: 'relative',
    zIndex: 3,
    alignItems: 'center',
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    marginTop: 22,
    marginBottom: 4,
  },
  titleSectionShort: {
    marginTop: 0,
    marginBottom: 0,
  },
  logoFrame: {
    width: '92%',
    aspectRatio: NB3_METRICS.homeTitleAspect,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImg: {
    width: '100%',
    height: '100%',
  },
  titleEvoTapZone: {
    position: 'absolute',
    right: '4%',
    top: '10%',
    width: '44%',
    height: '80%',
    borderRadius: 14,
  },
  subtitleRibbonWrap: {
    position: 'relative',
    width: '100%',
    aspectRatio: NB3_METRICS.homeRibbonAspect,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -6,
    paddingHorizontal: '7.5%',
    paddingBottom: '4.5%',
  },
  subtitleRibbonImg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  pitch: {
    fontFamily: BODY_FONT,
    fontSize: 11.4,
    lineHeight: 15,
    fontWeight: '800',
    color: '#2F261D',
    textAlign: 'center',
    letterSpacing: -0.1,
    flexShrink: 1,
    zIndex: 2,
  },
  pitchNarrow: {
    fontSize: 9.7,
    letterSpacing: -0.25,
  },
  pitchShort: {
    fontSize: 9.8,
  },
  menuSection: {
    position: 'relative',
    zIndex: 3,
    gap: 11,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  menuSectionShort: {
    gap: 6,
  },
  heroStack: {
    width: '100%',
    alignItems: 'center',
  },
  startHereWrap: {
    position: 'relative',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    marginHorizontal: 6,
    marginBottom: -4,
    zIndex: 12,
  },
  startHereTilted: {
    transform: [{ rotate: '-1deg' }],
  },
  startHereBubble: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    maxWidth: '100%',
    backgroundColor: PAPER.cream,
    borderRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  startHereTape: {
    position: 'absolute',
    top: -6,
    right: 12,
    zIndex: 6,
  },
  startHerePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.terracotta,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#9E4315',
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  startHerePillText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#FFFFFF',
  },
  startHereQuip: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 15.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  startHereTail: {
    position: 'absolute',
    left: 44,
    bottom: -5,
    width: 11,
    height: 11,
    backgroundColor: PAPER.cream,
    borderRightWidth: 1.5,
    borderBottomWidth: 1.5,
    borderColor: PAPER.kraftRim,
    transform: [{ rotate: '45deg' }],
  },
  nb3Shadowbox: {
    position: 'relative',
    width: '100%',
    aspectRatio: NB3_METRICS.homeShadowboxAspect,
    overflow: 'visible',
  },
  nb3ShadowboxShort: {
    maxWidth: 332,
  },
  nb3ShadowboxLayer: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    zIndex: 1,
  },
  nb3ShadowboxImgFill: {
    width: '100%',
    height: '100%',
  },
  nb3ShadowboxGrassLayer: {
    zIndex: 3,
  },
  nb3ShadowboxFrameLayer: {
    zIndex: 4,
  },
  heroWindowStage: {
    position: 'absolute',
    left: '7.5%',
    right: '7.5%',
    top: '8%',
    bottom: '36.2%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 3,
    zIndex: 2,
  },
  heroStageRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: '100%',
    gap: 4,
  },
  heroAvatarBadge: {
    position: 'relative',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  heroStandeeShadow: {
    position: 'absolute',
    bottom: 2,
    width: '72%',
    height: 10,
    borderRadius: 36,
    backgroundColor: 'rgba(42, 30, 18, 0.2)',
    zIndex: 0,
  },
  mascotOutLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  heroVsCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 8,
  },
  heroFoeBadge: {
    position: 'relative',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  heroFoeShadow: {
    position: 'absolute',
    bottom: 2,
    width: '72%',
    height: 10,
    borderRadius: 36,
    backgroundColor: 'rgba(42, 30, 18, 0.2)',
    zIndex: 0,
  },
  heroPlaqueOverlay: {
    position: 'absolute',
    left: '6.2%',
    right: '6.2%',
    top: '62.6%',
    bottom: '4.5%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 1,
    zIndex: 6,
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 7,
  },
  heroTitlePills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  heroTitle: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 25,
    lineHeight: 28,
    fontWeight: '900',
    color: '#462C14',
    textTransform: 'uppercase',
    letterSpacing: 1.3,
    textAlign: 'center',
  },
  heroTitleFresh: {
    fontSize: 21,
    lineHeight: 24,
  },
  heroTitleNarrow: {
    fontSize: 20,
    lineHeight: 23,
  },
  heroTitleShort: {
    fontSize: 19,
    lineHeight: 22,
  },
  heroBadge: {
    backgroundColor: PAPER.ink,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  heroBadgeText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.85,
    color: PAPER.goldLight,
  },
  keycapBadge: {
    backgroundColor: PAPER.cream,
    borderRadius: 5,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.ink,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  keycapBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    color: PAPER.ink,
  },
  heroSubtitleRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'nowrap',
    gap: 7,
    maxWidth: '100%',
  },
  heroStarGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 0,
  },
  heroStarImg: {
    width: 17,
    height: 17,
  },
  srOnlyText: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
    flexShrink: 1,
  },
  heroSubtitle: {
    fontFamily: BODY_FONT,
    fontSize: 13.2,
    lineHeight: 17,
    fontWeight: '800',
    color: '#4E341B',
    textAlign: 'center',
    flexShrink: 1,
  },
  heroSubtitleFresh: {
    fontSize: 11.8,
    lineHeight: 14.5,
  },
  heroSubtitleNarrow: {
    fontSize: 11.2,
    lineHeight: 14.5,
  },
  heroSubtitleCount: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 13.5,
    lineHeight: 17,
    fontWeight: '900',
    color: '#4E341B',
    flexShrink: 1,
  },
  secondaryShelf: {
    gap: 10,
  },
  expandedModesStack: {
    gap: 12,
  },
  modeCardOuter: {
    position: 'relative',
    borderRadius: 16,
  },
  modeCardTopRim: {
    position: 'absolute',
    top: 2,
    left: 16,
    right: 16,
    height: 1,
    opacity: 0,
    zIndex: 1,
  },
  modeCardPlateFill: {
    zIndex: 1,
  },
  modeCardInner: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    zIndex: 3,
  },
  spireInnerPad: {
    minHeight: 84,
    paddingLeft: 16,
    paddingRight: 32,
    paddingTop: 12,
    paddingBottom: 15,
  },
  freeplayInnerPad: {
    minHeight: 70,
    paddingLeft: 16,
    paddingRight: 18,
    paddingTop: 10,
    paddingBottom: 14,
  },
  modeMedallionSlot: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  modeMedallionImg: {
    width: 50,
    height: 50,
  },
  modeMedallionImgSm: {
    width: 46,
    height: 46,
  },
  prismMedallion: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#254C49',
    borderWidth: 2,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuButtonPressed: {
    transform: [{ scale: SCALE.press }, { translateY: 1.5 }],
    opacity: 0.94,
  },
  buttonTextContainer: {
    flex: 1,
    minWidth: 0,
  },
  buttonTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 2,
  },
  menuButtonText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15.5,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.45,
    flexShrink: 1,
  },
  menuButtonTextLight: {
    color: '#FFFDF7',
  },
  menuButtonTextDark: {
    color: '#263544',
  },
  menuBadge: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  spireBadgeWrap: {
    paddingHorizontal: 10,
    paddingVertical: 3.5,
  },
  prismBadgePatch: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
    borderRadius: 6.5,
    borderWidth: 1.2,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  freeplayBadgePatch: {
    backgroundColor: PAPER.walnut,
    borderColor: PAPER.ink,
    borderRadius: 6.5,
    borderWidth: 1.2,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  menuBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.45,
    zIndex: 2,
  },
  spireBadgeText: {
    color: '#341D0C',
  },
  prismBadgeText: {
    color: PAPER.ink,
  },
  freeplayBadgeText: {
    color: PAPER.goldLight,
  },
  menuButtonSubtext: {
    fontFamily: BODY_FONT,
    fontSize: 12.2,
    lineHeight: 16,
    fontWeight: '600',
    flexShrink: 1,
  },
  menuButtonSubtextLight: {
    color: '#E9F2EE',
  },
  menuButtonSubtextDark: {
    color: '#5A4A3C',
  },
  bottomSection: {
    position: 'relative',
    zIndex: 3,
    alignItems: 'center',
    marginTop: 'auto',
    paddingTop: 8,
  },
  footerActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
    gap: 10,
  },
  quietFooterLink: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  discordDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#5865F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietDiscordText: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#46526A',
  },
  quietGuideText: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
  footerDot: {
    fontSize: 12,
    fontWeight: '700',
    color: PAPER.inkMuted,
    opacity: 0.45,
  },
  footerText: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 11.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
    opacity: 0.8,
    letterSpacing: 0.5,
  },
  footerLegalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
    gap: 8,
    marginTop: 1,
  },
  footerLegalText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '600',
    color: PAPER.inkMuted,
    opacity: 0.78,
  },
  quietLegalLink: {
    minHeight: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 3,
  },
  quietLegalLinkText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
    opacity: 0.85,
    textDecorationLine: 'underline',
  },
});

export default MainMenu;
