/** Single-Weapon Evolution Awakening Cut-In (`EvolutionCutIn`). */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Svg, Polygon } from 'react-native-svg';
import { band } from '@/audio';
import Icon, { type IconName } from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import { WeaponAvatar } from '@/components/weapons';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Weapon } from '@/types';
import { useColorblind } from '@/utils/cardColors';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { triggerEvolutionHaptic } from '@/utils/haptics';
import { ACCESSIBLE, EASE, IDLE_LOOP, MS, OVERLAP, SCALE, SPRING, STAGGER, exitMs, stayDelay, stayTiming } from '@/utils/motion';
import { registerInfiniteAnimation } from '@/utils/perfWatchdog';
import { evolutionConditionShort } from '../data/evolutions';
import type { WeaponEvolutionDef } from '../types';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import { INK } from '../ui/theme';
import { ChiaroscuroFlash } from './ChiaroscuroFlash';
import { fxMs } from './clock';
import { cancelAll, useProgress } from './fxShared';

const SLANT_DEG = -9;
export const EVOLUTION_CUTIN_GUARD_MS = 220;
const CLOSE_MS = 110;
const SWAP_OUT_MS = 96;
const BAND_OPEN_DELAY_MS = 96;
const BAND_CLOSE_LAG_MS = 32;
const PROMPT_REVEAL_MS = 320;

const SPEED_LINES = [
  ['12%', 230, 5, 'cream', 580, 0], ['34%', 160, 3, 'gold', 710, 140],
  ['58%', 280, 5, 'cream', 830, 290], ['80%', 190, 3.5, 'gold', 970, 440],
] as const;

const SpeedLine: React.FC<{ span: number; top: `${number}%`; width: number; height: number; tone: 'cream' | 'gold'; ms: number; delay: number }> = ({
  span, top, width, height, tone, ms, delay,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const x = useSharedValue(0);
  useEffect(() => {
    if (!appActive || reducedMotion) { cancelAnimation(x); return; }
    const unreg = registerInfiniteAnimation('EvolutionCutIn.speedLine');
    x.value = 0;
    x.value = withDelay(fxMs(delay), withRepeat(withTiming(1, { duration: fxMs(ms), easing: EASE.enter }), -1));
    return () => { unreg(); cancelAnimation(x); };
  }, [appActive, reducedMotion, x, ms, delay]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: span - (span + width) * x.value }] }));
  return reducedMotion ? null : (
    <Animated.View style={[st.speed, { top, width, height, backgroundColor: tone === 'gold' ? 'rgba(246, 200, 68, 0.24)' : 'rgba(251, 248, 241, 0.16)' }, style]} />
  );
};

const CutInBurstBackdrop: React.FC<{ animStyle?: object }> = ({ animStyle }) => (
  <Animated.View pointerEvents="none" style={[st.emblemBurst, animStyle]}>
    <Svg width={104} height={104} viewBox="0 0 104 104">
      <Polygon points="52,3 61,27 85,14 75,38 101,44 79,57 96,79 70,74 73,99 52,82 31,99 34,74 8,79 25,57 3,44 29,38 19,14 43,27" fill={PAPER.stickerWhite} opacity={0.92} />
      <Polygon points="52,9 60,30 81,20 71,41 94,46 74,57 88,75 66,70 68,91 52,77 36,91 38,70 16,75 30,57 10,46 33,41 23,20 44,30" fill="#E86B24" />
      <Polygon points="52,20 58,36 74,31 66,46 82,52 66,59 73,74 58,68 52,84 46,68 31,74 38,59 22,52 38,46 30,31 46,36" fill="#F6C844" />
    </Svg>
  </Animated.View>
);

export interface EvolutionCutInEntry { evolution: WeaponEvolutionDef; weapon?: Weapon; durationSec?: number; ascensionTier?: number }

const lifecycleBadgeFor = (evolution: WeaponEvolutionDef, durationSec: number, ascensionTier?: number): { icon: IconName; label: string; isOneShot: boolean } => {
  const lifecycle = resolveEvolutionLifecycle(evolution);
  if (lifecycle === 'one_shot') return { icon: 'lorc/power-lightning', label: 'ONE-SHOT', isOneShot: true };
  if (lifecycle === 'permanent') return { icon: 'various-artists/infinity', label: `PERMANENT${ascensionTier && ascensionTier > 1 ? ` · TIER ${ascensionTier}` : ''}`, isOneShot: false };
  return { icon: 'lorc/stopwatch', label: `${durationSec}s ACTIVE`, isOneShot: false };
};

export interface EvolutionCutInProps {
  evolutions: readonly EvolutionCutInEntry[]; weapons?: readonly Weapon[]; seconds?: number;
  size: { w: number; h: number }; onDone: () => void; autoDismissMs?: number; hint?: string;
}

const AwakeningCardView: React.FC<{
  entry: EvolutionCutInEntry; weapon?: Weapon; durationSec: number; colorblind: boolean;
  queuePos?: number; queueTotal?: number; hint?: string; exiting?: boolean;
  cardStyle?: object; weaponStyle?: object; medalStyle?: object; headStyle?: object; bodyStyle?: object;
}> = ({ entry, weapon, durationSec, colorblind, queuePos = 0, queueTotal = 1, hint, exiting = false, cardStyle, weaponStyle, medalStyle, headStyle, bodyStyle }) => {
  const { evolution } = entry;
  const badge = lifecycleBadgeFor(evolution, durationSec, entry.ascensionTier);
  return (
    <Animated.View pointerEvents={exiting ? 'none' : undefined} testID={exiting ? 'evolution-cutin-exiting' : 'evolution-banner'} style={[st.row, exiting && st.exitingRow, cardStyle]}>
      <View style={st.head}>
        <View style={st.emblemCluster}>
          {!exiting && <CutInBurstBackdrop animStyle={medalStyle} />}
          {weapon && (
            <Animated.View style={[st.emblemBadge, st.weaponSlamBadge, weaponStyle]} testID={exiting ? undefined : 'evolution-cutin-weapon'}>
              <WeaponAvatar weapon={weapon} size={46} interactive={false} />
            </Animated.View>
          )}
          <Animated.View style={[st.emblemBadge, st.medal, weapon && st.medalOverlap, medalStyle]} testID={exiting ? undefined : 'evolution-cutin-medallion'}>
            <Icon name={evolution.icon} size={32} color={INK} />
          </Animated.View>
        </View>
        <Animated.View style={[{ flex: 1 }, headStyle]}>
          <View style={st.eyebrowRow}>
            <Icon name="lorc/crystal-shine" size={12} color={COLORS.actionYellow} noShadow />
            <Text style={st.eyebrow} numberOfLines={1}>EVOLUTION AWAKENED!</Text>
            {!exiting && queueTotal > 1 && <View style={st.queuePill} testID="evolution-cutin-queue"><Text style={st.queuePillText}>{queuePos + 1}/{queueTotal}</Text></View>}
          </View>
          <Text style={st.name} numberOfLines={2} adjustsFontSizeToFit>{evolution.name}</Text>
          {weapon && <Text style={st.weaponLabel} numberOfLines={1}>{weapon.name}</Text>}
        </Animated.View>
      </View>
      <Animated.View style={[st.bodyGroup, bodyStyle]}>
        <View style={st.chips}>
          <View style={[st.chip, { backgroundColor: '#D8F1EC' }]}>
            <Icon name="lorc/archery-target" size={11} color="#0F766E" noShadow />
            <Text style={[st.chipText, { color: PAPER.teal }]} numberOfLines={1}>{evolutionConditionShort(evolution, colorblind)}</Text>
          </View>
          <View style={[st.chip, { backgroundColor: badge.isOneShot ? '#FCE0DC' : PAPER.gold }]}>
            <Icon name={badge.icon} size={11} color={badge.isOneShot ? '#991B1B' : INK} noShadow />
            <Text style={[st.chipText, badge.isOneShot && { color: PAPER.crimson }]} numberOfLines={1}>{badge.label}</Text>
          </View>
        </View>
        <Text style={st.what}>{evolution.summary}</Text>
        {!exiting && hint && <Text style={st.hint}>{hint}</Text>}
      </Animated.View>
    </Animated.View>
  );
};

const AwakeningCard: React.FC<{
  entry: EvolutionCutInEntry; weapon?: Weapon; durationSec: number; queuePos: number; queueTotal: number;
  appActive: boolean; reducedMotion: boolean; colorblind: boolean; contentOut: SharedValue<number>; hint?: string;
}> = ({ entry, weapon, durationSec, queuePos, queueTotal, appActive, reducedMotion, colorblind, contentOut, hint }) => {
  const cardP = useSharedValue(queuePos > 0 && !reducedMotion ? 0 : 1);
  const weaponScale = useSharedValue(reducedMotion ? 1 : SCALE.slam);
  const weaponOp = useSharedValue(reducedMotion ? 1 : 0);
  const medalScale = useSharedValue(reducedMotion ? 1 : 0.45);
  const medalOp = useSharedValue(reducedMotion ? 1 : 0);
  const medalGlow = useSharedValue(1);
  const headP = useSharedValue(reducedMotion ? 1 : 0);
  const bodyP = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      weaponScale.value = 1; weaponOp.value = 1; medalScale.value = 1; medalOp.value = 1; headP.value = 1; bodyP.value = 1;
      if (queuePos > 0) {
        cardP.value = 0;
        cardP.value = stayTiming(1, { duration: fxMs(ACCESSIBLE.fadeMs), easing: EASE.ui });
        return () => cancelAnimation(cardP);
      }
      cardP.value = 1;
      return;
    }
    cardP.value = queuePos > 0 ? (cardP.value = 0, withDelay(fxMs(24), withTiming(1, { duration: fxMs(MS.quick), easing: EASE.enter }))) : 1;
    const baseDelay = queuePos === 0 ? BAND_OPEN_DELAY_MS + OVERLAP.uiContentMs : 28;
    const medalDelay = baseDelay + 70;
    weaponOp.value = 0; weaponScale.value = SCALE.slam;
    weaponOp.value = withDelay(fxMs(baseDelay), withTiming(1, { duration: fxMs(MS.feedback), easing: EASE.enter }));
    weaponScale.value = withDelay(fxMs(baseDelay), withTiming(1, { duration: fxMs(MS.quick), easing: EASE.impact }));
    medalOp.value = 0; medalScale.value = 0.45;
    medalOp.value = withDelay(fxMs(medalDelay), withTiming(1, { duration: fxMs(MS.feedback), easing: EASE.ui }));
    medalScale.value = withDelay(fxMs(medalDelay), withSpring(1, SPRING.lively));
    headP.value = 0; bodyP.value = 0;
    headP.value = withDelay(fxMs(medalDelay + STAGGER.card), withTiming(1, { duration: fxMs(MS.move - 40), easing: EASE.enterSoft }));
    bodyP.value = withDelay(fxMs(medalDelay + STAGGER.card * 2), withTiming(1, { duration: fxMs(MS.move - 40), easing: EASE.enterSoft }));
    return () => cancelAll(cardP, weaponScale, weaponOp, medalScale, medalOp, headP, bodyP);
  }, [entry.evolution.id, queuePos, reducedMotion, cardP, weaponScale, weaponOp, medalScale, medalOp, headP, bodyP]);

  useEffect(() => {
    if (!appActive || reducedMotion) { cancelAnimation(medalGlow); medalGlow.value = 1; return; }
    const unreg = registerInfiniteAnimation('EvolutionCutIn.medalGlow');
    const settleDelay = (queuePos === 0 ? BAND_OPEN_DELAY_MS + OVERLAP.uiContentMs : 24) + MS.quick + 120;
    medalGlow.value = 1;
    medalGlow.value = withDelay(
      fxMs(settleDelay),
      withRepeat(withTiming(1 + IDLE_LOOP.uiAmbientScaleMax, { duration: fxMs(MS.hero), easing: EASE.drift }), -1, true),
    );
    return () => { unreg(); cancelAnimation(medalGlow); };
  }, [appActive, reducedMotion, entry.evolution.id, queuePos, medalGlow]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: cardP.value,
    transform: reducedMotion ? [] : [{ translateY: (1 - cardP.value) * 14 }, { scale: 0.96 + 0.04 * cardP.value }],
  }));
  const weaponStyle = useAnimatedStyle(() => ({ opacity: weaponOp.value * (1 - contentOut.value), transform: [{ scale: weaponScale.value }] }));
  const medalStyle = useAnimatedStyle(() => ({ opacity: medalOp.value * (1 - contentOut.value), transform: [{ scale: medalScale.value * medalGlow.value }] }));
  const headStyle = useAnimatedStyle(() => ({ opacity: headP.value * (1 - contentOut.value), transform: [{ translateX: reducedMotion ? 0 : (1 - headP.value) * -26 }] }));
  const bodyStyle = useAnimatedStyle(() => ({ opacity: bodyP.value * (1 - contentOut.value), transform: [{ translateY: reducedMotion ? 0 : (1 - bodyP.value) * 8 }] }));

  return (
    <AwakeningCardView
      entry={entry} weapon={weapon} durationSec={durationSec} colorblind={colorblind} queuePos={queuePos} queueTotal={queueTotal}
      hint={hint} cardStyle={cardStyle} weaponStyle={weaponStyle} medalStyle={medalStyle} headStyle={headStyle} bodyStyle={bodyStyle}
    />
  );
};

const ExitingAwakeningCard: React.FC<{ entry: EvolutionCutInEntry; weapon?: Weapon; durationSec: number; colorblind: boolean; reducedMotion?: boolean }> = ({
  entry, weapon, durationSec, colorblind, reducedMotion = false,
}) => {
  const p = useProgress(reducedMotion ? exitMs(ACCESSIBLE.fadeMs) : SWAP_OUT_MS, 0, EASE.exitSoft, reducedMotion);
  const animStyle = useAnimatedStyle(() => ({
    opacity: 1 - p.value,
    transform: reducedMotion ? [] : [{ translateY: -16 * p.value }, { scale: 1 - 0.06 * p.value }],
  }));
  return <AwakeningCardView entry={entry} weapon={weapon} durationSec={durationSec} colorblind={colorblind} exiting cardStyle={animStyle} />;
};

export const EvolutionCutIn: React.FC<EvolutionCutInProps> = ({ evolutions, weapons = [], seconds, size, onDone, autoDismissMs, hint }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const colorblind = useColorblind();

  const [activeIdx, setActiveIdx] = useState(0);
  const [exitingSwap, setExitingSwap] = useState<{ key: number; entry: EvolutionCutInEntry; weapon?: Weapon; durationSec: number } | null>(null);
  const swapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clampedIdx = Math.min(activeIdx, Math.max(0, evolutions.length - 1));
  const current = evolutions[clampedIdx];
  const currentWeapon = current ? (current.weapon ?? weapons.find(w => w.id === current.evolution.weaponId)) : undefined;
  const currentDurationSec = current ? (current.durationSec ?? seconds ?? Math.max(1, Math.round(current.evolution.durationMs / 1000))) : (seconds ?? 18);

  const slash = useSharedValue(reducedMotion ? 1 : 0);
  const open = useSharedValue(reducedMotion ? 1 : 0);
  const reducedIn = useSharedValue(reducedMotion ? 0 : 1);
  const contentOut = useSharedValue(0);
  const prompt = useSharedValue(0);
  const out = useSharedValue(0);
  const born = useRef(Date.now()), closing = useRef(false), finishedRef = useRef(false);
  const done = useRef(onDone); done.current = onDone;
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finishClose = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (fallbackTimer.current) { clearTimeout(fallbackTimer.current); fallbackTimer.current = null; }
    done.current();
  }, []);

  useEffect(() => {
    if (evolutions.length === 0) { finishClose(); return; }
    if (reducedMotion) {
      slash.value = 1; open.value = 1;
      reducedIn.value = stayTiming(1, { duration: fxMs(ACCESSIBLE.fadeMs), easing: EASE.ui });
      return () => cancelAnimation(reducedIn);
    }
    reducedIn.value = 1;
    slash.value = withTiming(1, { duration: fxMs(110), easing: EASE.enter });
    open.value = withDelay(fxMs(BAND_OPEN_DELAY_MS), withTiming(1, { duration: fxMs(220), easing: EASE.pop }));
    return () => cancelAll(slash, open, reducedIn, contentOut, out);
  }, [evolutions.length, reducedMotion, slash, open, reducedIn, contentOut, out, finishClose]);

  const currentEvoId = current?.evolution.id;
  useEffect(() => {
    if (!currentEvoId) return;
    const b = band as typeof band & { playCutInEvolve?: (id: string, opts?: { immediate?: boolean; leadMs?: number }) => void };
    if (typeof b?.playCutInEvolve === 'function') b.playCutInEvolve(currentEvoId, { immediate: true, leadMs: reducedMotion ? 0 : 90 });
    else if (typeof band?.evolve === 'function' && !band.inFight) band.evolve(currentEvoId);
    if (reducedMotion) {
      void triggerEvolutionHaptic?.();
      return;
    }
    const hapticTimer = setTimeout(() => { void triggerEvolutionHaptic?.(); }, fxMs(90));
    return () => clearTimeout(hapticTimer);
  }, [currentEvoId, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) { cancelAnimation(prompt); prompt.value = stayTiming(1, { duration: fxMs(ACCESSIBLE.fadeMs), easing: EASE.ui }); return () => cancelAnimation(prompt); }
    if (!appActive) { cancelAnimation(prompt); prompt.value = 0.75; return; }
    const unreg = registerInfiniteAnimation('EvolutionCutIn.prompt');
    prompt.value = 0;
    prompt.value = withDelay(fxMs(PROMPT_REVEAL_MS), withSequence(withTiming(1, { duration: fxMs(MS.quick), easing: EASE.ui }), withRepeat(withTiming(0.42, { duration: fxMs(MS.hero), easing: EASE.drift }), -1, true)));
    return () => { unreg(); cancelAnimation(prompt); };
  }, [appActive, reducedMotion, prompt]);

  const handleTap = useCallback(() => {
    if (closing.current || Date.now() - born.current < fxMs(EVOLUTION_CUTIN_GUARD_MS)) return;
    if (clampedIdx < evolutions.length - 1) {
      born.current = Date.now();
      if (current) {
        if (swapTimer.current) clearTimeout(swapTimer.current);
        setExitingSwap({ key: clampedIdx, entry: current, weapon: currentWeapon, durationSec: currentDurationSec });
        swapTimer.current = setTimeout(
          () => { swapTimer.current = null; setExitingSwap(null); },
          fxMs(reducedMotion ? exitMs(ACCESSIBLE.fadeMs) : SWAP_OUT_MS) + 20,
        );
      }
      setActiveIdx(i => Math.min(evolutions.length - 1, i + 1));
      return;
    }
    closing.current = true;
    if (open.value < 1) open.value = 1;
    const closeDuration = fxMs(CLOSE_MS);
    const onDoneAnim = (finished?: boolean) => { 'worklet'; if (finished) runOnJS(finishClose)(); };
    if (reducedMotion) {
      contentOut.value = stayTiming(1, { duration: closeDuration, easing: EASE.exitSoft });
      out.value = stayTiming(1, { duration: closeDuration, easing: EASE.exitSoft }, onDoneAnim);
    } else {
      const bandDelayMs = fxMs(BAND_CLOSE_LAG_MS);
      contentOut.value = stayTiming(1, { duration: fxMs(OVERLAP.exitContentLeadMs + 16), easing: EASE.exitSoft });
      out.value = stayDelay(bandDelayMs, stayTiming(1, { duration: Math.max(16, closeDuration - bandDelayMs), easing: EASE.exitSoft }, onDoneAnim));
    }
    if (!finishedRef.current) {
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
      fallbackTimer.current = setTimeout(finishClose, closeDuration + 4);
    }
  }, [clampedIdx, evolutions.length, current, currentWeapon, currentDurationSec, open, contentOut, out, reducedMotion, finishClose]);

  useEffect(() => () => { if (fallbackTimer.current) clearTimeout(fallbackTimer.current); if (swapTimer.current) clearTimeout(swapTimer.current); }, []);
  useEffect(() => { if (!autoDismissMs) return; const t = setTimeout(handleTap, autoDismissMs); return () => clearTimeout(t); }, [autoDismissMs, clampedIdx, handleTap]);
  useKeyboardNav({ enabled: Boolean(current), priority: KEY_PRIORITY.OVERLAY, onConfirm: handleTap, onCancel: handleTap });

  const span = Math.ceil(Math.hypot(size.w, size.h) * 1.1), contentWidth = Math.max(0, Math.min(size.w - 28, 480));
  const dimStyle = useAnimatedStyle(() => ({ opacity: 0.66 * Math.min(1, slash.value * 2) * reducedIn.value * (1 - out.value) }));
  const slashStyle = useAnimatedStyle(() => ({ opacity: reducedMotion ? 0 : 1 - open.value, transform: [{ scaleX: slash.value }] }));
  const bandBgStyle = useAnimatedStyle(() => ({
    opacity: (open.value > 0 ? 1 : 0) * reducedIn.value * (1 - out.value),
    transform: [{ scaleY: reducedMotion ? 1 : Math.max(0.001, open.value * (1 - out.value)) }],
  }));
  const bandContentStyle = useAnimatedStyle(() => ({
    opacity: (reducedMotion ? 1 : Math.max(0, Math.min(1, (open.value - 0.2) * 2.5))) * reducedIn.value * (1 - out.value),
  }));
  const promptStyle = useAnimatedStyle(() => ({ opacity: prompt.value * (1 - contentOut.value) }));

  if (!current) return null;
  const hasMore = clampedIdx < evolutions.length - 1;
  return (
    <Pressable style={st.root} onPress={handleTap} accessibilityRole="button" accessibilityLabel={`Evolution awakened: ${current.evolution.name}. ${hasMore ? 'Tap for next evolution.' : 'Tap to continue.'}`} testID="evolution-cutin">
      <Animated.View style={[StyleSheet.absoluteFill, st.dim, dimStyle]} />
      <View style={[st.slanted, { width: span, height: span, left: (size.w - span) / 2, top: (size.h - span) / 2 }]} pointerEvents="none">
        <View style={st.bandShell}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.bandBg, bandBgStyle]}>
            <PaperTextureLayer tone="navy" />
            <View pointerEvents="none" style={[st.bandInnerTrim, { top: 3 }]} />
            <View pointerEvents="none" style={[st.bandInnerTrim, { bottom: 3 }]} />
            {SPEED_LINES.map(([top, width, height, tone, ms, delay], i) => <SpeedLine key={i} span={span} top={top} width={width} height={height} tone={tone} ms={ms} delay={delay} />)}
          </Animated.View>
          <Animated.View style={[{ width: contentWidth, position: 'relative' }, bandContentStyle]}>
            {exitingSwap && <ExitingAwakeningCard key={`exit-${exitingSwap.key}`} entry={exitingSwap.entry} weapon={exitingSwap.weapon} durationSec={exitingSwap.durationSec} colorblind={colorblind} reducedMotion={reducedMotion} />}
            <AwakeningCard key={current.evolution.id} entry={current} weapon={currentWeapon} durationSec={currentDurationSec} queuePos={clampedIdx} queueTotal={evolutions.length} appActive={appActive} reducedMotion={reducedMotion} colorblind={colorblind} contentOut={contentOut} hint={clampedIdx === 0 ? hint : undefined} />
          </Animated.View>
        </View>
        <Animated.View style={[st.slash, slashStyle]} />
      </View>
      <ChiaroscuroFlash trigger={clampedIdx + 1} delayMs={90} stageW={size.w} testID="evolution-cutin-flash" />
      <Animated.View style={[st.prompt, promptStyle]} pointerEvents="none">
        <Text style={st.promptText}>{hasMore ? `TAP FOR NEXT (${clampedIdx + 2}/${evolutions.length})` : 'TAP TO CONTINUE'}</Text>
      </Animated.View>
    </Pressable>
  );
};

const st = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 500, overflow: 'hidden' },
  dim: { backgroundColor: '#1E1510' },
  slanted: { position: 'absolute', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: `${SLANT_DEG}deg` }] },
  slash: { position: 'absolute', left: 0, right: 0, height: 7, backgroundColor: PAPER.stickerWhite, borderTopWidth: 2, borderBottomWidth: 2, borderColor: PAPER.gold, transformOrigin: 'left center' },
  bandShell: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 18, position: 'relative' },
  bandBg: { backgroundColor: PAPER.navy, borderTopWidth: 5, borderBottomWidth: 5, borderColor: PAPER.gold, overflow: 'hidden', ...PAPER_SHADOW.lg },
  bandInnerTrim: { position: 'absolute', left: 0, right: 0, height: 1.5, backgroundColor: 'rgba(251, 248, 241, 0.35)' },
  speed: { position: 'absolute', left: 0, borderRadius: 2 },
  row: { gap: 12 },
  exitingRow: { position: 'absolute', left: 0, right: 0, top: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emblemCluster: { flexDirection: 'row', alignItems: 'center', position: 'relative' },
  emblemBurst: { position: 'absolute', left: -14, top: -24, width: 104, height: 104, alignItems: 'center', justifyContent: 'center' },
  emblemBadge: { width: 56, height: 56, borderColor: PAPER.stickerWhite, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.md },
  weaponSlamBadge: { borderRadius: 13, backgroundColor: PAPER.cream, borderWidth: 2.5, borderBottomWidth: 4 },
  medal: { borderRadius: 28, backgroundColor: PAPER.gold, borderWidth: 3 },
  medalOverlap: { marginLeft: -14 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 },
  eyebrow: { flexShrink: 1, color: PAPER.gold, fontWeight: '900', fontSize: 11, letterSpacing: 2.6 },
  queuePill: { backgroundColor: PAPER.crimson, borderWidth: 1.5, borderColor: PAPER.stickerWhite, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  queuePillText: { color: PAPER.stickerWhite, fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums'] },
  name: { fontFamily: DISPLAY_FONT, color: PAPER.stickerWhite, fontWeight: '900', fontSize: 26, lineHeight: 30, textTransform: 'uppercase', letterSpacing: 0.5, textShadowColor: '#1B120C', textShadowRadius: 0, textShadowOffset: { width: 1.5, height: 2.5 } },
  weaponLabel: { color: '#DFD2BC', fontSize: 12, fontWeight: '700', marginTop: 2 },
  bodyGroup: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 7, borderWidth: 1.5, borderColor: PAPER.stickerWhite, paddingHorizontal: 8, paddingVertical: 3.5, ...PAPER_SHADOW.sm },
  chipText: { flexShrink: 1, color: INK, fontSize: 12, fontWeight: '900', letterSpacing: 0.3, fontVariant: ['tabular-nums'] },
  what: { color: PAPER.cream, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  hint: { color: '#D7C8AE', fontSize: 13, lineHeight: 18 },
  prompt: { position: 'absolute', left: 0, right: 0, bottom: 28, alignItems: 'center' },
  promptText: { color: PAPER.ink, backgroundColor: PAPER.cream, borderWidth: 2, borderBottomWidth: 3.5, borderColor: PAPER.kraftDark, fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 2.2, fontSize: 13, paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999, overflow: 'hidden', ...PAPER_SHADOW.md },
});
