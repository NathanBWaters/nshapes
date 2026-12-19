/**
 * Fight HUD FX pieces: chiaroscuro MEGA flash, GPU evolution countdown rings,
 * and non-blocking evolution banner.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import { Circle, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { PaperTextureLayer, WeaponArtIcon } from '@/components/papercraft';
import { band } from '@/audio';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Weapon } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { ACCESSIBLE, EASE, MS, exitMs, stayDelay, staySequence, stayTiming } from '@/utils/motion';
import { getWeaponEvolution } from '../data/evolutions';
import {
  ChiaroscuroFlash, CHIAROSCURO_FLASH_MS, chiaroscuroDistanceScale, type ChiaroscuroFlashProps,
} from '../fx/ChiaroscuroFlash';
import { fxMs } from '../fx/clock';
import type { WeaponEvolutionLifecycle } from '../types';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import { CENTER, ROW, TABULAR } from './armoryHudShared';
import { EvoRichText } from './EvoRichText';
import { INK, TONE } from './ui';

export { HIT_TIERS, hitTier } from '../fx/script';
export type { HitTier } from '../fx/types';
export { ChiaroscuroFlash, CHIAROSCURO_FLASH_MS, chiaroscuroDistanceScale, type ChiaroscuroFlashProps };

export const MegaFlash: React.FC<{ trigger: number; enabled?: boolean; stageW?: number }> = ({
  trigger, enabled = true, stageW,
}) => <ChiaroscuroFlash trigger={trigger} enabled={enabled} stageW={stageW} testID="mega-flash" />;

export const EVOLUTION_BANNER_TIMING = {
  enterMs: MS.quick, holdMs: 2000, exitMs: exitMs(MS.quick),
} as const;

export interface EvolutionBannerEntry {
  id: string; name: string; icon: IconName; text: string; seconds?: number;
  lifecycle?: WeaponEvolutionLifecycle; ascensionTier?: number; oneShot?: boolean; weapon?: Weapon;
}

export interface EvolutionBannerProps {
  entries?: readonly EvolutionBannerEntry[];
  evolutionId?: string; recipeId?: string; name?: string; icon?: IconName; text?: string;
  seconds?: number; lifecycle?: WeaponEvolutionLifecycle; ascensionTier?: number;
  oneShot?: boolean; weapon?: Weapon; seq: number;
}

const bannerLifecycleTag = (entry: EvolutionBannerEntry): string => {
  const lc: WeaponEvolutionLifecycle = entry.lifecycle ?? (entry.oneShot ? 'one_shot' : entry.id && getWeaponEvolution(entry.id) ? resolveEvolutionLifecycle(getWeaponEvolution(entry.id)!) : 'permanent');
  if (lc === 'one_shot') return 'ONE-SHOT';
  if (lc === 'permanent') return (entry.ascensionTier ?? 1) > 1 ? `TIER ${entry.ascensionTier}` : 'PERMANENT';
  return entry.seconds ? `${entry.seconds}s` : 'ACTIVE';
};

export const EvolutionBanner = React.memo(function EvolutionBanner({
  entries, evolutionId, recipeId, name, icon = 'lorc/crystal-shine', text = '',
  seconds, lifecycle, ascensionTier, oneShot, weapon, seq,
}: EvolutionBannerProps) {
  const resolved: readonly EvolutionBannerEntry[] = entries && entries.length > 0
    ? entries
    : name ? [{ id: evolutionId ?? recipeId ?? '', name, icon, text, seconds, lifecycle, ascensionTier, oneShot, weapon }] : [];
  const first = resolved[0];
  const soundId = first?.id || evolutionId || recipeId;

  const reducedMotion = useReducedMotion();
  const o = useSharedValue(0);
  const y = useSharedValue(reducedMotion ? 0 : -10);
  const s = useSharedValue(reducedMotion ? 1 : 0.96);

  useEffect(() => {
    cancelAnimation(o); cancelAnimation(y); cancelAnimation(s);
    const enterDuration = fxMs(EVOLUTION_BANNER_TIMING.enterMs);
    const holdDuration = fxMs(EVOLUTION_BANNER_TIMING.holdMs);
    const exitDuration = fxMs(EVOLUTION_BANNER_TIMING.exitMs);

    o.value = 0;
    o.value = staySequence(
      stayTiming(1, { duration: enterDuration, easing: EASE.ui }),
      stayDelay(holdDuration, stayTiming(0, { duration: exitDuration, easing: EASE.exitSoft })),
    );
    if (reducedMotion) { y.value = 0; s.value = 1; }
    else {
      y.value = -10;
      y.value = withSequence(withTiming(0, { duration: enterDuration, easing: EASE.enter }), withDelay(holdDuration, withTiming(-6, { duration: exitDuration, easing: EASE.exitSoft })));
      s.value = 0.96;
      s.value = withSequence(withTiming(1, { duration: enterDuration, easing: EASE.enter }), withDelay(holdDuration, withTiming(0.98, { duration: exitDuration, easing: EASE.exitSoft })));
    }

    if (soundId) {
      const b = band as typeof band & { playCutInEvolve?: (id: string, opts?: { immediate?: boolean; leadMs?: number }) => void };
      if (typeof b?.playCutInEvolve === 'function') b.playCutInEvolve(soundId, { immediate: true, leadMs: 0 });
      else if (typeof band?.evolve === 'function' && !band.inFight) band.evolve(soundId);
    }
    return () => { cancelAnimation(o); cancelAnimation(y); cancelAnimation(s); };
  }, [seq, soundId, reducedMotion, o, y, s]);

  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }, { scale: s.value }] }));
  if (!first) return null;

  const isMulti = resolved.length > 1;
  const anyAscended = resolved.some(e => (e.ascensionTier ?? 1) > 1);
  const headline = resolved.length === 1 ? `${first.name}!` : resolved.length === 2 ? `${resolved[0].name} + ${resolved[1].name} ACTIVE!` : `${resolved.length} EVOLUTIONS ACTIVE!`;
  const subline = resolved.length === 1 ? first.text : resolved.length === 2 ? `${resolved[0].text} · ${resolved[1].text}` : resolved.map(e => e.name).join(' · ');

  return (
    <Animated.View pointerEvents="none" style={[st.banner, style]} testID="evolution-banner">
      <PaperTextureLayer tone="navy" />
      <View style={st.bannerVisual}>
        {!isMulti && first.weapon && <View style={st.bannerWeapon}><WeaponArtIcon weaponId={first.weapon.id} fallbackIcon={first.weapon.icon} size={26} /></View>}
        <View style={[st.bannerIcon, !isMulti && first.weapon && st.bannerIconOverlap]}>
          <Icon name={isMulti ? 'lorc/crystal-shine' : first.icon} size={26} color={INK} />
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <View style={st.bannerEyebrowRow}>
          <Icon name="lorc/crystal-shine" size={10} color={COLORS.actionYellow} noShadow />
          <Text style={st.bannerEyebrow} numberOfLines={1}>
            {isMulti
              ? `${resolved.length}× ${anyAscended ? 'EVOLUTIONS POWERED UP' : 'EVOLUTIONS ACTIVE'}`
              : `${first.weapon ? `${first.weapon.name.toUpperCase()} · ` : 'EVOLUTION · '}${bannerLifecycleTag(first)}`}
          </Text>
        </View>
        <Text style={st.bannerName} numberOfLines={1} adjustsFontSizeToFit>{headline}</Text>
        {!!subline && <EvoRichText text={subline} compact style={st.bannerText} numberOfLines={2} />}
      </View>
    </Animated.View>
  );
});

const RING_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

export const EvolutionRing = React.memo(function EvolutionRing({
  icon, name, remainingMs, durationMs, permanent = false, ascensionTier = 1,
  overchargeProgress = 0, overchargeTarget = 1, compact = false, active = true, effects = true, visible = true,
}: {
  icon: IconName; name: string; remainingMs: number; durationMs: number;
  permanent?: boolean; ascensionTier?: number; overchargeProgress?: number; overchargeTarget?: number;
  compact?: boolean; active?: boolean; effects?: boolean; visible?: boolean;
}) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const [rendered, setRendered] = useState(visible);
  const renderedRef = useRef(visible);
  const exitSeqRef = useRef(0);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const size = compact ? 26 : 34;
  const half = size / 2;
  const strokeW = compact ? 3 : 4;
  const r = compact ? 10.5 : 14;
  const c = 2 * Math.PI * r;
  const tier = Math.max(1, ascensionTier);
  const ocTarget = Math.max(1, overchargeTarget);
  const frac = permanent ? Math.max(0, Math.min(1, overchargeProgress / ocTarget)) : durationMs > 0 ? Math.max(0, Math.min(1, remainingMs / durationMs)) : 0;
  const secs = Math.ceil(remainingMs / 1000);
  const urgent = !permanent && secs <= 5 && remainingMs > 0;
  const ringColor = urgent ? COLORS.impactRed : TONE.evoReady;

  const fracSv = useSharedValue(frac);
  const remainingMsRef = useRef(remainingMs);
  remainingMsRef.current = remainingMs;
  const fracRef = useRef(frac);
  fracRef.current = frac;
  const glideActive = visible && !permanent && active && appActive && effects && !reducedMotion && durationMs > 0 && remainingMs > 0;
  // Single-flight GPU drain over fxMs(remainingMs) (zero 250ms restart churn)
  useEffect(() => {
    cancelAnimation(fracSv);
    fracSv.value = fracRef.current;
    if (!glideActive || remainingMsRef.current <= 0) return;
    fracSv.value = withTiming(0, { duration: fxMs(remainingMsRef.current), easing: EASE.linear });
    return () => cancelAnimation(fracSv);
  }, [permanent, durationMs, glideActive, fracSv]);
  // Drift-only sync (handles pause snaps or time extensions)
  useEffect(() => {
    if (!glideActive) { fracSv.value = frac; return; }
    if (Math.abs(fracSv.value - frac) > 0.14) {
      cancelAnimation(fracSv);
      fracSv.value = frac;
      if (remainingMs > 0) fracSv.value = withTiming(0, { duration: fxMs(remainingMs), easing: EASE.linear });
    }
  }, [frac, remainingMs, glideActive, fracSv]);

  const enterOp = useSharedValue(RING_INSTANT && visible ? 1 : 0);
  const enterScale = useSharedValue(RING_INSTANT || reducedMotion || !effects ? 1 : 0.84);
  useEffect(() => {
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    cancelAnimation(enterOp); cancelAnimation(enterScale);
    if (visible) {
      exitSeqRef.current += 1;
      renderedRef.current = true;
      setRendered(true);
      if (RING_INSTANT) {
        enterOp.value = 1; enterScale.value = 1; return;
      }
      if (reducedMotion || !effects) {
        enterScale.value = 1;
        enterOp.value = stayTiming(1, { duration: fxMs(ACCESSIBLE.fadeMs), easing: EASE.ui });
      } else {
        enterOp.value = stayTiming(1, { duration: fxMs(MS.feedback), easing: EASE.ui });
        enterScale.value = withTiming(1, { duration: fxMs(MS.quick), easing: EASE.popSoft });
      }
      return;
    }

    if (!renderedRef.current) return;
    if (RING_INSTANT) {
      renderedRef.current = false;
      enterOp.value = 0; enterScale.value = 1; setRendered(false); return;
    }
    const seq = ++exitSeqRef.current;
    const outMs = fxMs(exitMs(MS.feedback));
    let settled = false;
    const finish = (targetSeq: number) => {
      if (settled || targetSeq !== exitSeqRef.current) return;
      settled = true;
      if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
      renderedRef.current = false;
      setRendered(false);
    };
    if (!reducedMotion && effects) {
      enterScale.value = withTiming(0.88, { duration: outMs, easing: EASE.exitSoft });
    }
    enterOp.value = stayTiming(
      0,
      { duration: outMs, easing: EASE.exitSoft },
      (finished) => { 'worklet'; if (finished) runOnJS(finish)(seq); },
    );
    if (!settled) {
      exitTimerRef.current = setTimeout(() => finish(seq), outMs + 60);
    }
    return () => {
      if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
      cancelAnimation(enterOp); cancelAnimation(enterScale);
    };
  }, [visible, reducedMotion, effects, enterOp, enterScale]);

  useEffect(() => () => {
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    cancelAnimation(enterOp); cancelAnimation(enterScale);
  }, [enterOp, enterScale]);

  const urgentPulse = useSharedValue(0);
  const shouldUrgentPulse = urgent && active && appActive && effects && !reducedMotion;
  useEffect(() => {
    if (!shouldUrgentPulse) { cancelAnimation(urgentPulse); urgentPulse.value = urgent ? 0.5 : 0; return; }
    urgentPulse.value = 0.22;
    urgentPulse.value = withSequence(
      withRepeat(withTiming(0.95, { duration: MS.move, easing: EASE.drift }), 5, true),
      withTiming(0.8, { duration: MS.quick, easing: EASE.drift }),
    );
    return () => cancelAnimation(urgentPulse);
  }, [shouldUrgentPulse, urgent, urgentPulse]);

  const enterStyle = useAnimatedStyle(() => ({ opacity: enterOp.value, transform: [{ scale: enterScale.value }] }));
  const rightMaskStyle = useAnimatedStyle(() => {
    const f = fracSv.value;
    return { opacity: f <= 0.002 ? 0 : 1, transform: [{ rotate: `${-(1 - Math.max(0, Math.min(1, f * 2))) * 180}deg` }] };
  });
  const leftMaskStyle = useAnimatedStyle(() => {
    const f = fracSv.value;
    return { opacity: f <= 0.502 ? 0 : 1, transform: [{ rotate: `${-(1 - Math.max(0, Math.min(1, (f - 0.5) * 2))) * 180}deg` }] };
  });
  const tipStyle = useAnimatedStyle(() => ({ opacity: fracSv.value <= 0.005 ? 0 : 1, transform: [{ rotate: `${fracSv.value * 360}deg` }] }));
  const urgentRimStyle = useAnimatedStyle(() => ({ opacity: urgentPulse.value }));

  const capDotStyle = [st.ringCapDot, { width: strokeW, height: strokeW, borderRadius: strokeW / 2, backgroundColor: ringColor, left: half - strokeW / 2, top: half - r - strokeW / 2 }];
  const renderHalf = (isRight: boolean, maskStyle: typeof rightMaskStyle) => (
    <View pointerEvents="none" style={[st.ringHalfClip, { left: isRight ? half : 0, width: half, height: size }]}>
      <Animated.View style={[{ position: 'absolute', left: isRight ? -half : 0, top: 0, width: size, height: size }, maskStyle]}>
        <Svg width={size} height={size}>
          <Circle cx={half} cy={half} r={r} stroke={ringColor} strokeWidth={strokeW} fill="none" strokeDasharray={`${c / 2} ${c}`} strokeLinecap="butt" transform={`rotate(${isRight ? -90 : 90} ${half} ${half})`} />
        </Svg>
      </Animated.View>
    </View>
  );

  const dial = (
    <View style={[CENTER, { width: size, height: size }]} testID="evolution-ring-dial">
      <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Circle cx={half} cy={half} r={r} stroke="#E4D2B4" strokeWidth={strokeW} fill={PAPER.cream} />
      </Svg>
      {renderHalf(true, rightMaskStyle)}
      {renderHalf(false, leftMaskStyle)}
      {frac > 0.005 && <View pointerEvents="none" style={capDotStyle} />}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, tipStyle]}><View style={capDotStyle} /></Animated.View>
      <Icon name={icon} size={compact ? 12 : 14} color={INK} />
    </View>
  );

  const a11yLabel = permanent
    ? `${name} permanent evolution, Tier ${tier}, next boost ${overchargeProgress} of ${ocTarget}`
    : `${name} evolution, ${secs} seconds left`;

  if (!rendered) return null;

  return (
    <Animated.View style={[compact ? [st.ringPill, urgent && st.ringPillUrgent] : st.ring, enterStyle]} accessibilityLabel={a11yLabel} testID="evolution-ring">
      {compact && urgent && <Animated.View pointerEvents="none" style={[st.ringPillUrgentRim, urgentRimStyle]} />}
      {dial}
      <Text style={[compact ? st.ringPillSecs : st.ringSecs, urgent && st.ringSecsUrgent]}>
        {permanent ? (compact ? `Tier ${tier}` : `★${tier}`) : compact ? `${secs}s` : `${secs}`}
      </Text>
    </Animated.View>
  );
});

const st = StyleSheet.create({
  banner: { ...ROW, position: 'absolute', left: 0, right: 0, zIndex: 250, gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: PAPER.navy, borderTopWidth: 3.5, borderBottomWidth: 3.5, borderColor: PAPER.gold, overflow: 'hidden', ...PAPER_SHADOW.lg },
  bannerVisual: ROW,
  bannerWeapon: { ...CENTER, width: 34, height: 34, borderRadius: 9, backgroundColor: PAPER.cream, borderWidth: 2, borderColor: PAPER.stickerWhite, ...PAPER_SHADOW.sm },
  bannerIcon: { ...CENTER, width: 42, height: 42, borderRadius: 21, backgroundColor: PAPER.gold, borderWidth: 2.2, borderColor: PAPER.stickerWhite, ...PAPER_SHADOW.sm },
  bannerIconOverlap: { marginLeft: -10 },
  bannerEyebrowRow: { ...ROW, gap: 4 },
  bannerEyebrow: { flexShrink: 1, color: PAPER.gold, fontWeight: '900', letterSpacing: 1.8, fontSize: 10 },
  bannerName: { fontFamily: DISPLAY_FONT, color: PAPER.stickerWhite, fontWeight: '900', fontSize: 20, textShadowColor: '#1B120C', textShadowRadius: 0, textShadowOffset: { width: 1, height: 2 } },
  bannerText: { color: PAPER.cream, fontSize: 12 },
  ring: { ...CENTER, width: 34, height: 34 },
  ringHalfClip: { position: 'absolute', top: 0, overflow: 'hidden' },
  ringCapDot: { position: 'absolute' },
  ringSecs: { ...TABULAR, position: 'absolute', bottom: -6, fontSize: 9, fontWeight: '900', color: INK, backgroundColor: PAPER.cream, borderRadius: 4, borderWidth: 1, borderColor: PAPER.kraft, paddingHorizontal: 2.5, overflow: 'hidden' },
  ringSecsUrgent: { color: PAPER.crimson },
  ringPill: { ...ROW, gap: 3, backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.gold, paddingLeft: 1, paddingRight: 6, paddingVertical: 0.5, overflow: 'hidden', ...PAPER_SHADOW.sm },
  ringPillUrgent: { backgroundColor: '#FCE0DC', borderColor: PAPER.crimson },
  ringPillUrgentRim: { ...StyleSheet.absoluteFillObject, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.stickerWhite },
  ringPillSecs: { ...TABULAR, fontSize: 9.5, fontWeight: '900', color: INK },
});
