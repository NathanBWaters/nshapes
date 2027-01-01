import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image, View, Text, Pressable, ScrollView, StyleSheet, Platform, Linking, useWindowDimensions,
  type ImageSourcePropType, type TextStyle, type ViewStyle,
} from 'react-native';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import Animated, {
  cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { COLORS, PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { WEB_POINTER, WEB_TEXT_BALANCE, WEB_TEXT_PRETTY } from '@/utils/webStyle';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { DISCORD_URL } from '@/utils/storeUrls';
import { triggerHaptic } from '@/utils/haptics';
import { playSound } from '@/utils/sounds';
import { band, isAudioAwaitingGesture, subscribeAudioUnlock, unlockAudio } from '@/audio';
import { KeybindingsStorage, useKeyboardActive } from '@/utils/keybindings';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { scaleText, TextSizeStorage, useTextScale } from '@/utils/textSizeStorage';
import { ACCESSIBLE, BTN_PRESS, EASE, MS, OVERLAP, SCALE, SPRING, SPRITE_TX, STAYS, reducedFadeMs, stayDelay, stayTiming } from '@/utils/motion';
import { LivingBreath } from './LivingBreath';
import { TactilePressable } from './ui';
import { CraftIcon, NB3_ASSETS, NB3_METRICS, NB3_SLICES, NineSlicePlate, PaperTextureLayer, WashiTape } from '@/components/papercraft';
import Icon from './Icon';
import { QuickMuteButton } from './QuickMuteButton';
import { isCrazyGamesOfflineMode } from '@/platform/crazygames';
import type { BiomeId } from '@/utils/biomes';
import { FighterAvatar } from './fighters';
import type { FighterReactionEvent } from '@/utils/fighterAnimations';
import { EnemyAvatar } from './enemies';
import { prefetchBiomeBackdrop } from '@/components/battle/StageBackdrop';
import { scheduleIdlePrefetch } from '@/utils/imagePreload';
import { CHARACTERS } from '@/utils/gameDefinitions';
import { labEnemyFor } from '@/lab/difficulty';
import { findCoopComeback } from '@/coop/seats';
import { isNewPlayer, loadSummitProgress, subscribeSummitProgressChange } from '@/lab/progress';
import { loadLabRun, subscribeLabRunChange } from '@/lab/runSave';
import { SpotlightStorage, useSpotlightOptional } from '@/spotlight';
import { useWardrobe } from '@/context/WardrobeContext';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { countEquippedCosmetics, WardrobeStorage } from '@/rig/wardrobeStore';
import { version } from '../../package.json';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const UNIFIED_ELEVATOR_PITCH = 'A card-matching game of shapes and colors!';

const START_HERE_QUIPS: readonly string[] = [
  'New here? Your first match is one tap away!',
  'No reading needed. Just match 3 cards!',
  'Match cards, make things go BOOM!',
  'First time? I’ll show you how!',
];

const HOME_CANVAS_CREAM = '#F7EFD8';
const HIT_SLOP_6 = { top: 6, bottom: 6, left: 6, right: 6 } as const;

// Compile-time literal checks (`process.env.EXPO_PUBLIC_DISTRIBUTION !== 'crazygames'`)
// allow Expo/Metro + Terser to dead-code-eliminate external trioevo.com route strings in CrazyGames builds.
const getLegalPages = () =>
  process.env.EXPO_PUBLIC_DISTRIBUTION === 'crazygames'
    ? ([] as const)
    : ([
        { id: 'menu-about-link', label: 'About', a11y: 'About PlayAid LLC', webPath: '/about', publicUrl: 'https://trioevo.com/about' },
        { id: 'menu-support-link', label: 'Support', a11y: 'Player Support and FAQ', webPath: '/support', publicUrl: 'https://trioevo.com/support' },
        { id: 'menu-privacy-link', label: 'Privacy', a11y: 'Privacy Policy', webPath: '/privacy', publicUrl: 'https://trioevo.com/privacy' },
      ] as const);

const resolveStaticSiteUrl = (webPath: string, publicUrl: string, pathname?: string): string => {
  if (Platform.OS !== 'web') return publicUrl;
  const path = pathname ?? (typeof window !== 'undefined' && window.location ? window.location.pathname : '');
  return path === '/trioevo' || path.startsWith('/trioevo/') ? `/trioevo${webPath}/` : webPath;
};

export const resolveDojoUrl = (pathname?: string): string =>
  process.env.EXPO_PUBLIC_DISTRIBUTION === 'crazygames'
    ? ''
    : resolveStaticSiteUrl('/guide', 'https://trioevo.com/guide', pathname);

const tapFeedback = (fn?: () => void) => {
  triggerHaptic('light');
  playSound('click');
  fn?.();
};

const openUrlSafe = (url: string) => { void Linking.openURL(url).catch(() => {}); };

interface MainMenuProps {
  /** A new player's Start: straight into the demo. */
  onDemo: () => void;
  /** Pick a hero and climb. */
  onStart: () => void;
  /** Go on with the climb saved on this device. */
  onResume: () => void;
  onParty: () => void;
  onSelectOptions: () => void;
  paused?: boolean;
}

const HomePaperScenery: React.FC<{
  winW: number; insetsTop: number; isShort: boolean; paused?: boolean;
}> = React.memo(function HomePaperScenery({ winW, insetsTop, isShort, paused = false }) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const cloudDrift = useSharedValue(0);
  const running = appActive && !reducedMotion && !paused;

  useEffect(() => {
    if (!running) { cancelAnimation(cloudDrift); cloudDrift.value = 0; return; }
    // Gentle arrival cloud glide then rests cleanly at 0 (zero idle ProMotion pinning)
    cloudDrift.value = -0.4;
    cloudDrift.value = withTiming(0, { duration: MS.hero + MS.panel, easing: EASE.enterSoft });
    return () => cancelAnimation(cloudDrift);
  }, [running, cloudDrift]);

  const cloudStyle = useAnimatedStyle(() => ({ transform: [{ translateX: cloudDrift.value * 5.5 }] }));

  const isNativeTablet = Platform.OS !== 'web' && winW > 520;
  const stageW = isNativeTablet ? winW : Math.min(Math.max(winW, 320), 520);
  const stageH = Math.round(stageW / NB3_METRICS.homeBgAspect);
  const isWideDesktop = Platform.OS === 'web' && winW > 540;
  const topOffset = isShort ? -26 : isWideDesktop ? -34 : isNativeTablet ? 0 : winW < 365 ? -10 : Math.max(14, insetsTop + 16);
  const maskGrad = isWideDesktop
    ? 'linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%)'
    : 'linear-gradient(to bottom, black 0%, black 86%, transparent 100%)';
  const webFeatherMask = Platform.OS === 'web'
    ? ({ maskImage: maskGrad, WebkitMaskImage: maskGrad } as unknown as ViewStyle)
    : undefined;

  return (
    <View pointerEvents="none" style={styles.sceneryBackdrop}>
      <View style={[styles.sceneryPoster, { width: stageW, height: stageH, top: topOffset }, webFeatherMask]}>
        <Image source={NB3_ASSETS.homeBgLayer0} resizeMode={isNativeTablet ? 'cover' : 'stretch'} accessibilityIgnoresInvertColors style={styles.sceneryLayerImg} />
        <Animated.View style={[StyleSheet.absoluteFillObject, cloudStyle]}>
          <Image source={NB3_ASSETS.homeBgLayer1Clouds} resizeMode={isNativeTablet ? 'cover' : 'stretch'} accessibilityIgnoresInvertColors style={styles.sceneryLayerImg} />
        </Animated.View>
        <Image source={NB3_ASSETS.homeBgLayer2Pines} resizeMode={isNativeTablet ? 'cover' : 'stretch'} accessibilityIgnoresInvertColors style={styles.sceneryLayerImg} />
      </View>
    </View>
  );
});

const UtilityTile: React.FC<{
  testID: string; source: ImageSourcePropType; size: number; label: string;
  role?: 'button' | 'link'; onPress: () => void; countDot?: number;
}> = ({ testID, source, size, label, role = 'button', onPress, countDot }) => (
  <TactilePressable testID={testID} onPress={onPress} hitSlop={HIT_SLOP_6}
    pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
    accessibilityRole={role} accessibilityLabel={label}
    style={[styles.utilityTileBtn, { width: size, height: size }]}>
    <Image source={source} resizeMode="contain" accessibilityIgnoresInvertColors style={styles.fullImg} />
    {!!countDot && countDot > 0 && (
      <View style={[styles.styleCountDot, PAPER_SHADOW.sm]}>
        <Text style={styles.styleCountDotText}>{countDot}</Text>
      </View>
    )}
  </TactilePressable>
);

function ModeCard({
  onPress, testID, title, subtitle, textScale = 1,
}: {
  onPress: () => void; testID: string; title: string; subtitle: string; textScale?: number;
}) {
  const reducedMotion = useReducedMotion();
  const pressedSV = useSharedValue(0);
  const pointerTilt = usePointerTilt({ maxDeg: 2.5, liftPx: 2 });
  useEffect(() => () => cancelAnimation(pressedSV), [pressedSV]);

  const handlePressIn = useCallback(() => {
    pressedSV.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reducedMotion ? STAYS : {}) });
  }, [pressedSV, reducedMotion]);

  const handlePressOut = useCallback(() => {
    pressedSV.value = reducedMotion
      ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS })
      : withSpring(0, SPRING.snappy);
  }, [pressedSV, reducedMotion]);

  const pressStyle = useAnimatedStyle(() => reducedMotion
    ? { opacity: 1 - pressedSV.value * (1 - BTN_PRESS.reducedOpacity), transform: [{ translateY: 0 }, { scale: 1 }] }
    : { transform: [{ translateY: pressedSV.value * BTN_PRESS.translateY }, { scale: 1 - pressedSV.value * (1 - BTN_PRESS.scale) }] }
  );

  const plateSlice = NB3_SLICES.homeCardSummit;
  return (
    <Animated.View {...(pointerTilt.pointerHandlers as Record<string, unknown>)} style={pointerTilt.enabled ? pointerTilt.tiltStyle : undefined}>
      <AnimatedPressable onPress={() => tapFeedback(onPress)}
        onPressIn={handlePressIn} onPressOut={handlePressOut}
        accessibilityRole="button" accessibilityLabel={`${title}. ${subtitle}`}
        testID={testID} style={[styles.modeCardOuter, WEB_POINTER, pressStyle]}>
        <View pointerEvents="none" style={[styles.modeCardTopRim, { backgroundColor: PAPER_RIM.light }]} />
        <NineSlicePlate source={NB3_ASSETS.homeCardSummit} slice={plateSlice.slice} edgeWidth={plateSlice.edgeWidth} style={styles.modeCardPlateFill} />
        <View style={[styles.modeCardInner, styles.spireInnerPad]}>
          <View style={styles.modeMedallionSlot}>
            <Image source={NB3_ASSETS.homeIconSummit} resizeMode="contain" accessibilityIgnoresInvertColors style={styles.modeMedallionImg} />
          </View>
          <View style={styles.buttonTextContainer}>
            <View style={styles.buttonTitleRow}>
              <Text style={[styles.menuButtonText, styles.menuButtonTextLight, { fontSize: scaleText(15.5, textScale) }]}>{title}</Text>
            </View>
            <Text style={[styles.menuButtonSubtext, WEB_TEXT_PRETTY, styles.menuButtonSubtextLight, { fontSize: scaleText(12.2, textScale) }]}>{subtitle}</Text>
          </View>
        </View>
      </AnimatedPressable>
    </Animated.View>
  );
}

const MainMenu: React.FC<MainMenuProps> = ({
  onDemo, onStart, onResume, onParty, onSelectOptions, paused = false,
}) => {
  const { width: winW, height: winH } = useWindowDimensions();
  const isNarrow = winW < 365;
  const isShort = winH <= 600;
  const isVeryShort = winH <= 480;
  const offlineMode = isCrazyGamesOfflineMode();
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const { openStyleStore, getLoadout, isStoreOpen } = useWardrobe();
  const { isFeedbackOpen } = useItemFeedback();
  const isMenuPaused = paused || isStoreOpen || isFeedbackOpen;
  const heroTilt = usePointerTilt({ maxDeg: 2.5, liftPx: 2 });
  const appActive = useAppActive();
  const [storageRev, setStorageRev] = useState(0);

  // Keep MainMenu Resume/Start card live across multi-tab updates, iPad Split-View switches,
  // background returns, backup restores, and CrazyGames cloud sync.
  useEffect(() => {
    const bump = () => setStorageRev(n => n + 1);
    const unsubRun = subscribeLabRunChange(bump);
    const unsubProg = subscribeSummitProgressChange(bump);
    let removeStorageListener: (() => void) | undefined;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onStorage = (ev: StorageEvent) => {
        const k = ev.key ?? '';
        if (!ev.key || k.includes('trioevo_wardrobe_v1')) {
          try { WardrobeStorage.reload(); } catch { /* ignore */ }
        }
        if (!ev.key || k.includes('spotlight_guides_v1')) {
          try { SpotlightStorage.reload(); } catch { /* ignore */ }
        }
        if (!ev.key || k.includes('text_size_mode')) {
          try { TextSizeStorage.reload(); } catch { /* ignore */ }
        }
        if (!ev.key || k.includes('trioevo_keybindings_v1')) {
          try { KeybindingsStorage.reload(); } catch { /* ignore */ }
        }
        if (!ev.key || k.includes('lab_run') || k.includes('summit_progress') || k.includes('lab_souvenirs')) {
          bump();
        }
      };
      window.addEventListener('storage', onStorage);
      removeStorageListener = () => window.removeEventListener('storage', onStorage);
    }
    return () => {
      unsubRun();
      unsubProg();
      removeStorageListener?.();
    };
  }, []);

  const prevAppActiveRef = useRef(appActive);
  useEffect(() => {
    if (appActive && !prevAppActiveRef.current) {
      setStorageRev(n => n + 1);
    }
    prevAppActiveRef.current = appActive;
  }, [appActive]);

  /** What the one big button does, refreshed whenever saved climb or progress updates. */
  const home = useMemo(() => {
    void storageRev;
    const saved = loadLabRun(), progress = loadSummitProgress(), comeback = findCoopComeback() !== null;
    if (saved) {
      const { run, fight } = saved;
      const slug = run.floor === 6 ? run.selectedBossSlug : run.floorEnemySlugs?.[run.floor];
      const foe = fight?.enemy ?? labEnemyFor(run.floor, run.difficulty, { seed: run.seed, slug, traitPlan: run.floorTraitPlan });
      return { kind: 'resume' as const, title: 'Resume', line: `Floor ${run.floor} · ${run.fighter}`, hero: run.fighter, foe, comeback };
    }
    const foe = labEnemyFor(1);
    if (isNewPlayer()) return { kind: 'new' as const, title: 'Start', line: 'Learn it in 2 minutes', hero: 'Orange Tabby', foe, comeback };
    return { kind: 'start' as const, title: 'Start', line: 'Pick a hero and climb Summit Peak', hero: progress.lastHero ?? 'Orange Tabby', foe, comeback };
  }, [storageRev]);
  const initialMascotIdx = Math.max(0, CHARACTERS.findIndex(c => c.name === home.hero));

  const [mascotIndex, setMascotIndex] = useState(initialMascotIdx);
  const mascotManuallyCycledRef = useRef(false);
  useEffect(() => {
    if (!mascotManuallyCycledRef.current) {
      setMascotIndex(initialMascotIdx);
    }
  }, [initialMascotIdx]);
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

  const titleO = useSharedValue(0);
  const titleY = useSharedValue(reducedMotion ? 0 : 10);
  const heroO = useSharedValue(0);
  const heroY = useSharedValue(reducedMotion ? 0 : 16);
  const heroEnterS = useSharedValue(reducedMotion ? 1 : 0.96);
  const shelfO = useSharedValue(0);
  const shelfY = useSharedValue(reducedMotion ? 0 : 10);
  const heroPressSV = useSharedValue(0);
  const mascotSwapProgress = useSharedValue(1);
  const mascotLeanX = useSharedValue(0);
  const mascotRingS = useSharedValue(0.8);
  const mascotRingO = useSharedValue(0);
  const quipO = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      const dur = reducedFadeMs(MS.quick);
      titleY.value = 0; heroY.value = 0; heroEnterS.value = 1; shelfY.value = 0;
      titleO.value = stayTiming(1, { duration: dur, easing: EASE.ui });
      heroO.value = stayTiming(1, { duration: dur, easing: EASE.ui });
      shelfO.value = stayTiming(1, { duration: dur, easing: EASE.ui });
    } else {
      titleO.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
      titleY.value = withTiming(0, { duration: MS.quick, easing: EASE.enter });
      heroO.value = stayDelay(OVERLAP.uiContentMs, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
      heroY.value = withDelay(OVERLAP.uiContentMs, withTiming(0, { duration: MS.move, easing: EASE.enterSoft }));
      heroEnterS.value = withDelay(OVERLAP.uiContentMs, withTiming(1, { duration: MS.move, easing: EASE.enter }));
      shelfO.value = stayDelay(MS.feedback, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
      shelfY.value = withDelay(MS.feedback, withTiming(0, { duration: MS.quick, easing: EASE.enter }));
    }
    return () => {
      [titleO, titleY, heroO, heroY, heroEnterS, shelfO, shelfY, heroPressSV, mascotSwapProgress, mascotLeanX, mascotRingS, mascotRingO, quipO].forEach(cancelAnimation);
      if (outgoingSwapTimerRef.current) { clearTimeout(outgoingSwapTimerRef.current); outgoingSwapTimerRef.current = null; }
    };
  }, [reducedMotion, titleO, titleY, heroO, heroY, heroEnterS, shelfO, shelfY, heroPressSV, mascotSwapProgress, mascotLeanX, mascotRingS, mascotRingO, quipO]);

  useEffect(() => {
    if (typeof band?.playScreenMusic === 'function') band.playScreenMusic('title');
    const syncAwaiting = () => { if (typeof isAudioAwaitingGesture === 'function') setAwaitingAudioGesture(isAudioAwaitingGesture()); };
    syncAwaiting();
    const unsub = typeof subscribeAudioUnlock === 'function' ? subscribeAudioUnlock(syncAwaiting) : undefined;
    return () => {
      unsub?.();
      if (typeof band?.releaseScreenMusic === 'function') band.releaseScreenMusic('title', 350);
      else if (typeof band?.stop === 'function' && band.current === 'title') band.stop();
    };
  }, []);

  const dismissSpotlight = useSpotlightOptional()?.dismissTransient;
  useEffect(() => { dismissSpotlight?.(); }, [dismissSpotlight]);

  const go = home.kind === 'new' ? onDemo : home.kind === 'resume' ? onResume : onStart;
  const handleStartPress = useCallback(() => tapFeedback(go), [go]);

  const handleHeroPressIn = useCallback(() => {
    setHeroPressed(true);
    heroPressSV.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reducedMotion ? STAYS : {}) });
    if (!reducedMotion) mascotLeanX.value = withTiming(5, { duration: MS.feedback, easing: EASE.enter });
  }, [heroPressSV, mascotLeanX, reducedMotion]);

  const handleHeroPressOut = useCallback(() => {
    setHeroPressed(false);
    if (reducedMotion) heroPressSV.value = withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS });
    else { heroPressSV.value = withSpring(0, SPRING.snappy); mascotLeanX.value = withSpring(0, SPRING.snappy); }
  }, [heroPressSV, mascotLeanX, reducedMotion]);

  const clearOutgoingMascot = useCallback(() => {
    if (outgoingSwapTimerRef.current) { clearTimeout(outgoingSwapTimerRef.current); outgoingSwapTimerRef.current = null; }
    setOutgoingMascotIndex(null);
  }, []);

  const handleMascotTap = useCallback(() => {
    mascotManuallyCycledRef.current = true;
    tapFeedback();
    setOutgoingMascotIndex(mascotIndex);
    setMascotIndex((mascotIndex + 1) % CHARACTERS.length);
    reactionSeq.current += 1;
    setMascotReaction({ type: 'pet', id: reactionSeq.current });
    if (outgoingSwapTimerRef.current) { clearTimeout(outgoingSwapTimerRef.current); outgoingSwapTimerRef.current = null; }
    const swapDur = reducedMotion ? ACCESSIBLE.fadeMs : SPRITE_TX.swapBlendMs;
    cancelAnimation(mascotSwapProgress);
    mascotSwapProgress.value = 0;
    let swapSettled = false;
    const finishSwap = () => {
      if (swapSettled) return;
      swapSettled = true;
      clearOutgoingMascot();
    };
    mascotSwapProgress.value = stayTiming(1, { duration: swapDur, easing: reducedMotion ? EASE.ui : EASE.state }, finished => {
      'worklet';
      if (finished) runOnJS(finishSwap)();
    });
    if (!swapSettled) {
      outgoingSwapTimerRef.current = setTimeout(finishSwap, swapDur + OVERLAP.uiContentMs);
    }
    cancelAnimation(quipO);
    quipO.value = 0;
    quipO.value = stayTiming(1, { duration: reducedMotion ? ACCESSIBLE.fadeMs : MS.feedback, easing: EASE.ui });
    if (!reducedMotion) {
      mascotRingS.value = 0.8;
      mascotRingS.value = withTiming(1.52, { duration: OVERLAP.uiContentMs + MS.move, easing: EASE.enterSoft });
      mascotRingO.value = withSequence(
        withTiming(0.92, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
        withTiming(0, { duration: MS.move, easing: EASE.enterSoft })
      );
    }
  }, [mascotIndex, mascotSwapProgress, mascotRingS, mascotRingO, quipO, reducedMotion, clearOutgoingMascot]);

  useKeyboardNav({ enabled: !isMenuPaused, priority: KEY_PRIORITY.SCREEN, onConfirm: handleStartPress });

  const foeBiome = home.foe.biome;
  useEffect(() => {
    if (foeBiome === 'camp' || foeBiome === 'title') return;
    let cancelled = false;
    let cancelIdle: (() => void) | null = null;
    const timerId = setTimeout(() => {
      if (!cancelled) cancelIdle = scheduleIdlePrefetch(() => { void prefetchBiomeBackdrop(foeBiome as BiomeId); }, 600);
    }, 2200);
    return () => { cancelled = true; clearTimeout(timerId); cancelIdle?.(); };
  }, [foeBiome]);

  const mascotCharacter = CHARACTERS[mascotIndex % CHARACTERS.length];
  const mascotEquippedCount = countEquippedCosmetics(getLoadout(mascotCharacter.name));
  const outgoingMascotCharacter = outgoingMascotIndex !== null ? CHARACTERS[outgoingMascotIndex % CHARACTERS.length] : null;
  const startHereQuip = START_HERE_QUIPS[mascotIndex % START_HERE_QUIPS.length];

  const titleStyle = useAnimatedStyle(() => ({ opacity: titleO.value, transform: [{ translateY: titleY.value }] }));
  const heroCardStyle = useAnimatedStyle(() => reducedMotion
    ? { opacity: heroO.value * (1 - heroPressSV.value * (1 - BTN_PRESS.reducedOpacity)), transform: [{ translateY: 0 }, { scale: 1 }] }
    : { opacity: heroO.value, transform: [{ translateY: heroY.value + heroPressSV.value * BTN_PRESS.translateY }, { scale: heroEnterS.value * (1 - heroPressSV.value * (1 - SCALE.press)) }] }
  );
  const mascotOutWrapStyle = useAnimatedStyle(() => {
    const p = mascotSwapProgress.value;
    return { opacity: p >= 0.999 ? 0 : (1 - p) * (1 + 0.55 * p), transform: [{ translateX: mascotLeanX.value }, { scale: reducedMotion ? 1 : 1 - 0.05 * p }] };
  });
  const mascotWrapStyle = useAnimatedStyle(() => {
    const p = mascotSwapProgress.value;
    return { opacity: p, transform: [{ translateX: mascotLeanX.value }, { scale: reducedMotion ? 1 : 0.95 + 0.05 * p }] };
  });
  const mascotRingStyle = useAnimatedStyle(() => ({ opacity: mascotRingO.value, transform: [{ scale: mascotRingS.value }] }));
  const quipAnimStyle = useAnimatedStyle(() => ({ opacity: quipO.value }));
  const shelfStyle = useAnimatedStyle(() => ({ opacity: shelfO.value, transform: [{ translateY: shelfY.value }] }));

  const handleOpenDojo = () => tapFeedback(() => openUrlSafe(resolveDojoUrl()));
  const insets = usePWASafeAreaInsets();
  const tileSize = isVeryShort ? 38 : isShort ? 42 : isNarrow ? 44 : 49;
  const fighterSize = isVeryShort ? 68 : isShort ? 76 : isNarrow ? 84 : 98;
  const foeSize = isVeryShort ? 68 : isShort ? 76 : isNarrow ? 86 : 100;
  const swordsSize = isVeryShort ? 34 : isShort ? 38 : isNarrow ? 44 : 52;

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <PaperTextureLayer tone="cream" opacity={0.42} />
      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, isShort && styles.contentShort]} showsVerticalScrollIndicator={false}>
        <HomePaperScenery winW={winW} insetsTop={insets.top} isShort={isShort} paused={isMenuPaused} />

        <View style={styles.topUtilityBar}>
          <View style={styles.utilityGroup}>
            {process.env.EXPO_PUBLIC_DISTRIBUTION !== 'crazygames' && home.kind !== 'new' && (
              <UtilityTile testID="menu-dojo-link" source={NB3_ASSETS.homeTileBook} size={tileSize}
                label="Open TrioEvo Guide" role="link" onPress={handleOpenDojo} />
            )}
            <QuickMuteButton testID="menu-quick-mute" size={tileSize} compact={isVeryShort} />
          </View>

          {Platform.OS === 'web' && awaitingAudioGesture && (
            <TactilePressable testID="menu-tap-for-music" hitSlop={HIT_SLOP_6} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
              accessibilityRole="button" accessibilityLabel="Play music"
              onPress={() => {
                triggerHaptic('light');
                if (typeof unlockAudio === 'function') unlockAudio();
                if (typeof isAudioAwaitingGesture === 'function') setAwaitingAudioGesture(isAudioAwaitingGesture());
              }}
              style={[styles.musicUnlockPill, PAPER_SHADOW.sm]}>
              <CraftIcon name="music-note" size={14} />
              <Text style={styles.musicUnlockPillText} numberOfLines={1}>Play music</Text>
            </TactilePressable>
          )}

          <View style={styles.utilityGroup}>
            <UtilityTile testID="menu-style-store" source={NB3_ASSETS.homeTileJester} size={tileSize}
              label={`Open Free Style Store for ${mascotCharacter.name}`} countDot={mascotEquippedCount}
              onPress={() => tapFeedback(() => openStyleStore(mascotCharacter.name))} />
            <UtilityTile testID="menu-options" source={NB3_ASSETS.homeTileGear} size={tileSize}
              label="Options" onPress={() => tapFeedback(onSelectOptions)} />
          </View>
        </View>

        <Animated.View style={[styles.titleSection, isShort && styles.titleSectionShort, titleStyle]}>
          <View style={[styles.logoFrame, { maxWidth: isVeryShort ? 204 : isShort ? 236 : isNarrow ? 286 : 344 }]} accessibilityLabel="TrioEvo">
            <Image source={NB3_ASSETS.homeTitleLogo} resizeMode="contain" accessibilityIgnoresInvertColors style={styles.fullImg} />
          </View>
          <View style={[
            styles.subtitleRibbonWrap,
            isShort && styles.subtitleRibbonWrapShort,
            { maxWidth: isShort ? Math.min(358, winW - 24) : isNarrow ? 314 : 362 },
          ]}>
            <Image source={NB3_ASSETS.homeSubtitleRibbon} resizeMode="contain" accessibilityIgnoresInvertColors style={styles.sceneryLayerImg} />
            <Text style={[styles.pitch, isNarrow && styles.pitchNarrow, isShort && styles.pitchShort,
              { fontSize: scaleText(isShort || isNarrow ? 11 : 11.5, textScale) },
              Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as unknown as TextStyle) : null]}
              testID="menu-pitch" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
              {UNIFIED_ELEVATOR_PITCH}
            </Text>
          </View>
        </Animated.View>

        <View style={[styles.menuSection, isShort && styles.menuSectionShort]}>
          <Animated.View {...(heroTilt.pointerHandlers as Record<string, unknown>)}
            style={[styles.heroStack, heroTilt.enabled ? heroTilt.tiltStyle : undefined, heroCardStyle]}>
            {home.kind === 'new' && (
              <Pressable testID="menu-start-here" onPress={handleStartPress} onPressIn={handleHeroPressIn} onPressOut={handleHeroPressOut}
                accessibilityRole="button" accessibilityLabel={`Start here: ${startHereQuip}`}
                style={[styles.startHereWrap, !reducedMotion && styles.startHereTilted, WEB_POINTER]}>
                <View style={[styles.startHereBubble, PAPER_SHADOW.sm]}>
                  <PaperTextureLayer tone="cream" opacity={0.5} borderRadius={10} />
                  <WashiTape variant="gold" angle={14} width={36} height={11} opacity={0.76} style={styles.startHereTape} />
                  <View style={styles.startHerePill}>
                    <CraftIcon name="sparkles" size={13} />
                    <Text style={[styles.startHerePillText, { fontSize: scaleText(11, textScale) }]}>START HERE!</Text>
                  </View>
                  <Animated.Text style={[styles.startHereQuip, { fontSize: scaleText(12, textScale) }, quipAnimStyle]}>{startHereQuip}</Animated.Text>
                </View>
                <View pointerEvents="none" style={styles.startHereTail} />
              </Pressable>
            )}

            <View testID="menu-hero-surface" style={[styles.nb3Shadowbox, isShort && styles.nb3ShadowboxShort, isVeryShort && styles.nb3ShadowboxVeryShort]}>
              <Image source={NB3_ASSETS.homeShadowboxDiorama} resizeMode="stretch" accessibilityIgnoresInvertColors style={styles.nb3ShadowboxLayer} />

              <View style={styles.heroWindowStage} testID="menu-hero-stage">
                <Pressable testID="main-menu-mascot-tap" onPress={handleMascotTap} accessibilityRole="button"
                  accessibilityLabel={`Cheer ${mascotCharacter.name} and preview next companion`}
                  style={[styles.heroStandeeSlot, { width: fighterSize }, WEB_POINTER]}>
                  <View pointerEvents="none" style={styles.heroStandeeShadow} />
                  <Animated.View pointerEvents="none" style={[{
                    position: 'absolute', width: fighterSize, height: fighterSize, borderRadius: fighterSize / 2,
                    borderWidth: 3.5, borderColor: PAPER.gold,
                  }, mascotRingStyle]} />
                  {outgoingMascotCharacter && (
                    <Animated.View pointerEvents="none" testID="main-menu-mascot-outgoing" style={[styles.mascotOutLayer, mascotOutWrapStyle]}>
                      <FighterAvatar key={`out-${outgoingMascotCharacter.name}`} character={outgoingMascotCharacter} size={fighterSize}
                        mood="idle" animate={false} lightweight paperCutout showStandeeBase testID="main-menu-mascot-prev" />
                    </Animated.View>
                  )}
                  <Animated.View style={mascotWrapStyle}>
                    <FighterAvatar key={mascotCharacter.name} character={mascotCharacter} size={fighterSize}
                      mood={heroPressed ? 'anticipation' : 'idle'} reaction={mascotReaction} paused={isMenuPaused}
                      paperCutout showStandeeBase testID="main-menu-mascot" />
                  </Animated.View>
                </Pressable>

                <Pressable onPress={handleStartPress} onPressIn={handleHeroPressIn} onPressOut={handleHeroPressOut}
                  accessibilityRole="button"
                  accessibilityLabel={`${home.title}: next foe ${home.foe.name}`}
                  style={[styles.heroStageRight, WEB_POINTER]}>
                  <View style={styles.heroVsCenter}>
                    <Image source={NB3_ASSETS.homeIconSwords} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: swordsSize, height: swordsSize }} />
                  </View>
                  <View style={[styles.heroStandeeSlot, { width: foeSize }]} testID="menu-frontier-foe">
                    <View pointerEvents="none" style={styles.heroStandeeShadow} />
                    <LivingBreath seedKey={`menu-foe-${home.foe.name}`} size={foeSize} amplitude={0.036} active={!isMenuPaused}>
                      <EnemyAvatar enemy={home.foe.enemy} size={foeSize} mood="idle" animate={false} lightweight paperCutout showStandeeBase />
                    </LivingBreath>
                  </View>
                </Pressable>
              </View>

              <View pointerEvents="none" style={[styles.nb3ShadowboxLayer, styles.nb3ShadowboxGrassLayer]}>
                <Image source={NB3_ASSETS.homeShadowboxGrass} resizeMode="stretch" accessibilityIgnoresInvertColors style={styles.fullImg} />
              </View>
              <View pointerEvents="none" style={[styles.nb3ShadowboxLayer, styles.nb3ShadowboxFrameLayer]}>
                <Image source={NB3_ASSETS.homeShadowboxFrame} resizeMode="stretch" accessibilityIgnoresInvertColors style={styles.fullImg} />
              </View>

              <Pressable onPress={handleStartPress} onPressIn={handleHeroPressIn} onPressOut={handleHeroPressOut}
                accessibilityRole="button" accessibilityLabel={`${home.title}. ${home.line}`} testID="menu-start"
                style={[styles.heroPlaqueOverlay, WEB_POINTER]}>
                <View style={styles.heroTitleRow}>
                  <Text style={[styles.heroTitle, isNarrow && styles.heroTitleNarrow, isShort && styles.heroTitleShort,
                    { fontSize: scaleText(isShort ? 20 : isNarrow ? 24 : 30, textScale), lineHeight: Math.round(scaleText(isShort ? 20 : isNarrow ? 24 : 30, textScale) * 1.12) }, WEB_TEXT_BALANCE]}
                    numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>{home.title}</Text>
                  {keyboardActive && Platform.OS === 'web' && <View style={styles.keycapBadge} testID="menu-enter-keycap"><Text style={[styles.keycapBadgeText, { fontSize: scaleText(11, textScale) }]}>ENTER</Text></View>}
                </View>
                <Text testID="menu-start-line" style={[styles.heroSubtitle, isNarrow && styles.heroSubtitleNarrow, { fontSize: scaleText(isNarrow ? 12 : 14, textScale) }, WEB_TEXT_PRETTY]}
                  numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{home.line}</Text>
              </Pressable>
            </View>
          </Animated.View>

          {home.comeback && !offlineMode ? (
            <Animated.View style={shelfStyle}>
              <ModeCard testID="menu-party" title="Back to your friends" subtitle="Climb on with them" onPress={onParty} textScale={textScale} />
            </Animated.View>
          ) : home.kind !== 'new' && (home.kind === 'resume' || !offlineMode) && (
            <Animated.View style={shelfStyle}>
              {home.kind === 'resume'
                ? <ModeCard testID="menu-new-climb" title="New climb" subtitle={offlineMode ? 'Pick a hero and climb Summit Peak' : 'Pick a hero, alone or with friends'} onPress={onStart} textScale={textScale} />
                : <ModeCard testID="menu-party" title="Climb with friends" subtitle="You all fight the same foe" onPress={onParty} textScale={textScale} />}
            </Animated.View>
          )}
        </View>

        <View style={styles.bottomSection}>
          <View style={styles.footerActionRow}>
            {process.env.EXPO_PUBLIC_DISTRIBUTION !== 'crazygames' && (
              <>
                <Pressable onPress={() => tapFeedback(() => openUrlSafe(DISCORD_URL))} hitSlop={HIT_SLOP_6}
                  style={({ pressed }) => [styles.quietFooterLink, pressed && { opacity: 0.65 }, WEB_POINTER]}
                  accessibilityLabel="Join Discord" accessibilityRole="link">
                  <View style={styles.discordDot}><Icon name="discord-symbol" size={11} color={COLORS.canvasWhite} noShadow /></View>
                  <Text style={styles.quietDiscordText}>Discord</Text>
                </Pressable>
                {home.kind === 'new' && (
                  <>
                    <Text style={styles.footerDot}>·</Text>
                    <Pressable testID="menu-dojo-link" onPress={handleOpenDojo} hitSlop={HIT_SLOP_6}
                      accessibilityRole="link" accessibilityLabel="Open TrioEvo Guide"
                      style={({ pressed }) => [styles.quietFooterLink, pressed && { opacity: 0.65 }, WEB_POINTER]}>
                      <CraftIcon name="book" size={15} />
                      <Text style={styles.quietGuideText}>Guide</Text>
                    </Pressable>
                  </>
                )}
                <Text style={styles.footerDot}>·</Text>
              </>
            )}
            <Text style={styles.footerText}>v{version}</Text>
          </View>

          {Platform.OS === 'web' && process.env.EXPO_PUBLIC_DISTRIBUTION !== 'crazygames' && (
            <View style={styles.footerLegalRow} testID="menu-web-legal-footer">
              <Text style={styles.footerLegalText}>© 2026–2027 PlayAid LLC</Text>
              {getLegalPages().map(pg => (
                <React.Fragment key={pg.id}>
                  <Text style={styles.footerDot}>·</Text>
                  <Pressable testID={pg.id} onPress={() => tapFeedback(() => openUrlSafe(resolveStaticSiteUrl(pg.webPath, pg.publicUrl)))}
                    hitSlop={HIT_SLOP_6} accessibilityRole="link" accessibilityLabel={pg.a11y}
                    style={({ pressed }) => [styles.quietLegalLink, pressed && { opacity: 0.65 }, WEB_POINTER]}>
                    <Text style={styles.quietLegalLinkText}>{pg.label}</Text>
                  </Pressable>
                </React.Fragment>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const CENTER = { alignItems: 'center' as const, justifyContent: 'center' as const };

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: HOME_CANVAS_CREAM, position: 'relative' },
  scroll: { flex: 1, zIndex: 1 },
  content: { position: 'relative', flexGrow: 1, justifyContent: 'flex-start', paddingTop: 18, paddingBottom: 14, paddingHorizontal: 14, gap: 14 },
  contentShort: { paddingTop: 6, paddingBottom: 6, gap: 5 },
  sceneryBackdrop: { ...StyleSheet.absoluteFillObject, alignItems: 'center', overflow: 'hidden', zIndex: 0 },
  sceneryPoster: { position: 'relative', overflow: 'hidden' },
  sceneryLayerImg: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  fullImg: { width: '100%', height: '100%' },
  topUtilityBar: { position: 'relative', zIndex: 4, flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'space-between', alignItems: 'center', width: '100%', maxWidth: 440, alignSelf: 'center', gap: 8 },
  utilityGroup: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', gap: 8 },
  utilityTileBtn: { position: 'relative', ...CENTER },
  musicUnlockPill: { flexDirection: 'row', ...CENTER, flexShrink: 1, gap: 4, height: 36, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#FFF6D8', borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim },
  musicUnlockPillText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink, flexShrink: 1 },
  styleCountDot: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: COLORS.redSurface, borderWidth: 2, borderColor: '#FFFFFF', ...CENTER, zIndex: 6 },
  styleCountDotText: { fontSize: 11, fontWeight: '900', fontFamily: MONO_FONT, fontVariant: ['tabular-nums'], color: '#FFFFFF' },
  titleSection: { position: 'relative', zIndex: 3, alignItems: 'center', width: '100%', maxWidth: 440, alignSelf: 'center', marginTop: 22, marginBottom: 4 },
  titleSectionShort: { marginTop: 0, marginBottom: 0 },
  logoFrame: { width: '92%', aspectRatio: NB3_METRICS.homeTitleAspect, ...CENTER },
  subtitleRibbonWrap: { position: 'relative', width: '100%', aspectRatio: NB3_METRICS.homeRibbonAspect, ...CENTER, marginTop: -6, paddingHorizontal: '7.5%', paddingBottom: '4.5%' },
  subtitleRibbonWrapShort: { paddingHorizontal: '4.5%', paddingBottom: '3.5%' },
  pitch: { fontFamily: BODY_FONT, fontSize: 11.5, lineHeight: 15, fontWeight: '800', color: '#2F261D', textAlign: 'center', letterSpacing: -0.1, flexShrink: 1, zIndex: 2 },
  pitchNarrow: { fontSize: 11, letterSpacing: -0.25 },
  pitchShort: { fontSize: 11, letterSpacing: -0.2 },
  menuSection: { position: 'relative', zIndex: 3, gap: 11, width: '100%', maxWidth: 440, alignSelf: 'center' },
  menuSectionShort: { gap: 6 },
  heroStack: { width: '100%', alignItems: 'center' },
  startHereWrap: { position: 'relative', alignSelf: 'flex-start', maxWidth: '100%', marginHorizontal: 6, marginBottom: -4, zIndex: 12 },
  startHereTilted: { transform: [{ rotate: '-1deg' }] },
  startHereBubble: { position: 'relative', flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, maxWidth: '100%', backgroundColor: PAPER.cream, borderRadius: 12, borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: PAPER.kraftRim, paddingHorizontal: 10, paddingVertical: 6 },
  startHereTape: { position: 'absolute', top: -6, right: 12, zIndex: 6 },
  startHerePill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#B84300', borderRadius: 999, borderWidth: 1, borderColor: '#7C2A00', paddingHorizontal: 7, paddingVertical: 2 },
  startHerePillText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: '#FFFFFF' },
  startHereQuip: { flexShrink: 1, fontSize: 12, lineHeight: 15.5, fontWeight: '800', color: PAPER.ink },
  startHereTail: { position: 'absolute', left: 44, bottom: -5, width: 11, height: 11, backgroundColor: PAPER.cream, borderRightWidth: 1.5, borderBottomWidth: 1.5, borderColor: PAPER.kraftRim, transform: [{ rotate: '45deg' }] },
  nb3Shadowbox: { position: 'relative', width: '100%', aspectRatio: NB3_METRICS.homeShadowboxAspect, overflow: 'visible' },
  nb3ShadowboxShort: { maxWidth: 332 },
  nb3ShadowboxVeryShort: { maxWidth: 296 },
  nb3ShadowboxLayer: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%', zIndex: 1 },
  nb3ShadowboxGrassLayer: { zIndex: 3 },
  nb3ShadowboxFrameLayer: { zIndex: 4 },
  heroWindowStage: { position: 'absolute', left: '7.5%', right: '7.5%', top: '8%', bottom: '36.2%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 3, zIndex: 2 },
  heroStageRight: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: '100%', gap: 4 },
  heroStandeeSlot: { position: 'relative', height: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  heroStandeeShadow: { position: 'absolute', bottom: 2, width: '72%', height: 10, borderRadius: 36, backgroundColor: 'rgba(42, 30, 18, 0.2)', zIndex: 0 },
  mascotOutLayer: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'flex-end' },
  heroVsCenter: { flex: 1, ...CENTER, alignSelf: 'center', marginBottom: 8 },
  heroPlaqueOverlay: { position: 'absolute', left: '6.2%', right: '6.2%', top: '62.6%', bottom: '4.5%', ...CENTER, paddingHorizontal: 12, gap: 1, zIndex: 6 },
  heroTitleRow: { flexDirection: 'row', ...CENTER, flexWrap: 'wrap', gap: 7 },
  heroTitle: { fontFamily: DISPLAY_FONT, flexShrink: 1, fontSize: 25, lineHeight: 28, fontWeight: '900', color: '#462C14', textTransform: 'uppercase', letterSpacing: 1.3, textAlign: 'center' },
  heroTitleNarrow: { fontSize: 20, lineHeight: 23 },
  heroTitleShort: { fontSize: 19, lineHeight: 22 },
  keycapBadge: { backgroundColor: PAPER.cream, borderRadius: 5, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.ink, paddingHorizontal: 7, paddingVertical: 2 },
  keycapBadgeText: { fontSize: 11, fontWeight: '900', fontFamily: MONO_FONT, color: PAPER.ink },
  heroSubtitle: { fontFamily: BODY_FONT, fontSize: 13.2, lineHeight: 17, fontWeight: '800', color: '#4E341B', textAlign: 'center', flexShrink: 1 },
  heroSubtitleNarrow: { fontSize: 11.2, lineHeight: 14.5 },
  modeCardOuter: { position: 'relative', borderRadius: 16 },
  modeCardTopRim: { position: 'absolute', top: 2, left: 16, right: 16, height: 1, opacity: 0, zIndex: 1 },
  modeCardPlateFill: { zIndex: 1 },
  modeCardInner: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 12, zIndex: 3 },
  spireInnerPad: { minHeight: 84, paddingLeft: 16, paddingRight: 32, paddingTop: 12, paddingBottom: 15 },
  modeMedallionSlot: { width: 50, height: 50, ...CENTER, flexShrink: 0 },
  modeMedallionImg: { width: 50, height: 50 },
  buttonTextContainer: { flex: 1, minWidth: 0 },
  buttonTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 2 },
  menuButtonText: { fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.45, flexShrink: 1 },
  menuButtonTextLight: { color: '#FFFDF7' },
  menuButtonSubtext: { fontFamily: BODY_FONT, fontSize: 12.2, lineHeight: 16, fontWeight: '600', flexShrink: 1 },
  menuButtonSubtextLight: { color: '#E9F2EE' },
  bottomSection: { position: 'relative', zIndex: 3, alignItems: 'center', marginTop: 'auto', paddingTop: 8 },
  footerActionRow: { flexDirection: 'row', flexWrap: 'wrap', ...CENTER, maxWidth: '100%', gap: 10 },
  quietFooterLink: { minHeight: 34, flexDirection: 'row', ...CENTER, gap: 5, paddingHorizontal: 6, paddingVertical: 4 },
  discordDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#5865F2', ...CENTER },
  quietDiscordText: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '700', color: '#46526A' },
  quietGuideText: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '700', color: PAPER.inkMuted },
  footerDot: { fontSize: 12, fontWeight: '700', color: PAPER.inkMuted, opacity: 0.45 },
  footerText: { fontFamily: MONO_FONT, fontVariant: ['tabular-nums'], fontSize: 11.5, fontWeight: '600', color: PAPER.inkMuted, letterSpacing: 0.5 },
  footerLegalRow: { flexDirection: 'row', flexWrap: 'wrap', ...CENTER, maxWidth: '100%', gap: 8, marginTop: 1 },
  footerLegalText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '600', color: PAPER.inkMuted, opacity: 0.78 },
  quietLegalLink: { minHeight: 26, ...CENTER, paddingHorizontal: 4, paddingVertical: 3 },
  quietLegalLinkText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, opacity: 0.85, textDecorationLine: 'underline' },
});

export default MainMenu;
