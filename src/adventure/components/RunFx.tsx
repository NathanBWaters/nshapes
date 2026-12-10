/**
 * HUD pieces of a fight: the chiaroscuro flash for MEGA hits, the
 * evolution countdown rings, and the non-blocking evolution banner.
 * The numbers and everything that moves are the effects stage's (src/adventure/fx).
 */
import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  withDelay,
} from 'react-native-reanimated';
import { Svg, Circle } from 'react-native-svg';
import Icon, { IconName } from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import { WeaponAvatar } from '@/components/weapons';
import { EvoRichText } from './EvoRichText';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Weapon } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { band } from '@/audio';
import { ACCESSIBLE, EASE, MS, STAYS, exitMs } from '@/utils/motion';
import {
  ChiaroscuroFlash,
  CHIAROSCURO_FLASH_MS,
  chiaroscuroDistanceScale,
  type ChiaroscuroFlashProps,
} from '../fx/ChiaroscuroFlash';
import { fxMs } from '../fx/clock';
import { getWeaponEvolution } from '../data/evolutions';
import type { WeaponEvolutionLifecycle } from '../types';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import { INK, TONE } from './ui';

export { HIT_TIERS, hitTier } from '../fx/script';
export type { HitTier } from '../fx/types';
export {
  ChiaroscuroFlash,
  CHIAROSCURO_FLASH_MS,
  chiaroscuroDistanceScale,
  type ChiaroscuroFlashProps,
};

/**
 * MEGA-hit contrast flash backed by `ScreenFlashStorage`-gated `ChiaroscuroFlash`.
 */
export const MegaFlash: React.FC<{ trigger: number; enabled?: boolean; stageW?: number }> = ({
  trigger,
  enabled = true,
  stageW,
}) => <ChiaroscuroFlash trigger={trigger} enabled={enabled} stageW={stageW} testID="mega-flash" />;

/** Non-blocking EvolutionBanner timings (: exit strictly faster than enter). */
export const EVOLUTION_BANNER_TIMING = {
  enterMs: MS.quick,
  holdMs: 2000,
  exitMs: exitMs(MS.quick),
} as const;

export interface EvolutionBannerEntry {
  /** Per-weapon evolution ID (drives `band.playCutInEvolve`) */
  id: string;
  name: string;
  icon: IconName;
  text: string;
  /** Optional active duration (only displayed for legacy `'timed'` evolutions) */
  seconds?: number;
  lifecycle?: WeaponEvolutionLifecycle;
  ascensionTier?: number;
  oneShot?: boolean;
  weapon?: Weapon;
}

export interface EvolutionBannerProps {
  /** Coalesced list of 1+ evolutions activated on the same Set (preferred) */
  entries?: readonly EvolutionBannerEntry[];
  /** Single-entry shorthand props (back-compat / dev showcase) */
  evolutionId?: string;
  recipeId?: string;
  name?: string;
  icon?: IconName;
  text?: string;
  seconds?: number;
  lifecycle?: WeaponEvolutionLifecycle;
  ascensionTier?: number;
  oneShot?: boolean;
  weapon?: Weapon;
  seq: number;
}

const resolveBannerLifecycle = (entry: EvolutionBannerEntry): WeaponEvolutionLifecycle => {
  if (entry.lifecycle) return entry.lifecycle;
  if (entry.oneShot) return 'one_shot';
  if (entry.id) {
    const def = getWeaponEvolution(entry.id);
    if (def) return resolveEvolutionLifecycle(def);
  }
  return 'permanent';
};

const bannerLifecycleTag = (entry: EvolutionBannerEntry): string => {
  const lc = resolveBannerLifecycle(entry);
  if (lc === 'one_shot') return 'ONE-SHOT';
  if (lc === 'permanent') {
    const tier = entry.ascensionTier ?? 1;
    return tier > 1 ? `TIER ${tier}` : 'PERMANENT';
  }
  return entry.seconds ? `${entry.seconds}s` : 'ACTIVE';
};

/**
 * Full-width non-blocking banner (`pointerEvents="none"`, zero fight-clock freeze)
 * for single-weapon repeat awakenings, Tier boosts, and multi-trigger coalescing (`<Evo 1> + <Evo 2> ACTIVE!`).
 */
export const EvolutionBanner: React.FC<EvolutionBannerProps> = ({
  entries,
  evolutionId,
  recipeId,
  name,
  icon = 'lorc/crystal-shine',
  text = '',
  seconds,
  lifecycle,
  ascensionTier,
  oneShot,
  weapon,
  seq,
}) => {
  const resolved: readonly EvolutionBannerEntry[] =
    entries && entries.length > 0
      ? entries
      : name
        ? [{ id: evolutionId ?? recipeId ?? '', name, icon, text, seconds, lifecycle, ascensionTier, oneShot, weapon }]
        : [];
  const first = resolved[0];
  const soundId = first?.id || evolutionId || recipeId;

  const reducedMotion = useReducedMotion();
  const o = useSharedValue(0);
  const y = useSharedValue(reducedMotion ? 0 : -10);
  const s = useSharedValue(reducedMotion ? 1 : 0.96);

  useEffect(() => {
    cancelAnimation(o);
    cancelAnimation(y);
    cancelAnimation(s);
    const enterDuration = fxMs(EVOLUTION_BANNER_TIMING.enterMs);
    const holdDuration = fxMs(EVOLUTION_BANNER_TIMING.holdMs);
    const exitDuration = fxMs(EVOLUTION_BANNER_TIMING.exitMs);

    o.value = 0;
    // Zero horizontal slide; exit (120 ms) is faster than enter (180 ms) and STAYS preserves hold under Reduced Motion
    o.value = withSequence(
      STAYS.reduceMotion,
      withTiming<number>(1, { duration: enterDuration, easing: EASE.enter, ...STAYS }),
      withDelay(
        holdDuration,
        withTiming<number>(0, { duration: exitDuration, easing: EASE.exitSoft, ...STAYS }),
        STAYS.reduceMotion
      )
    );

    if (reducedMotion) {
      y.value = 0;
      s.value = 1;
    } else {
      y.value = -10;
      y.value = withSequence(
        withTiming(0, { duration: enterDuration, easing: EASE.enter }),
        withDelay(holdDuration, withTiming(-6, { duration: exitDuration, easing: EASE.exitSoft }))
      );
      s.value = 0.96;
      s.value = withSequence(
        withTiming(1, { duration: enterDuration, easing: EASE.enter }),
        withDelay(holdDuration, withTiming(0.98, { duration: exitDuration, easing: EASE.exitSoft }))
      );
    }

    if (soundId) {
      const b = band as typeof band & {
        playCutInEvolve?: (id: string, opts?: { immediate?: boolean; leadMs?: number }) => void;
      };
      if (typeof b?.playCutInEvolve === 'function') {
        b.playCutInEvolve(soundId, { immediate: true, leadMs: 0 });
      } else if (typeof band?.evolve === 'function' && !band.inFight) {
        band.evolve(soundId);
      }
    }
    return () => {
      cancelAnimation(o);
      cancelAnimation(y);
      cancelAnimation(s);
    };
  }, [seq, soundId, reducedMotion, o, y, s]);

  const style = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: y.value }, { scale: s.value }],
  }));
  if (!first) return null;

  const isMulti = resolved.length > 1;
  const anyAscended = resolved.some(e => (e.ascensionTier ?? 1) > 1);
  const headline =
    resolved.length === 1
      ? `${first.name}!`
      : resolved.length === 2
        ? `${resolved[0].name} + ${resolved[1].name} ACTIVE!`
        : `${resolved.length} EVOLUTIONS ACTIVE!`;
  const subline =
    resolved.length === 1
      ? first.text
      : resolved.length === 2
        ? `${resolved[0].text} · ${resolved[1].text}`
        : resolved.map(e => e.name).join(' · ');

  return (
    <Animated.View pointerEvents="none" style={[st.banner, style]} testID="evolution-banner">
      <PaperTextureLayer tone="navy" />
      <View style={st.bannerVisual}>
        {!isMulti && first.weapon && (
          <View style={st.bannerWeapon}>
            <WeaponAvatar weapon={first.weapon} size={26} interactive={false} />
          </View>
        )}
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
};

/** Matches AdventureRun's 250 ms simulation tick for silky 60fps GPU ring sweep */
const EVO_TICK_MS = 250;

/**
 * One active evolution: its icon inside a 60fps GPU-composited countdown ring
 * that sweeps smoothly via twin clipped semicircle masks (`transform: [{ rotate }]`)
 * instead of 4 Hz React SVG `strokeDasharray` stepping.
 */
export const EvolutionRing: React.FC<{
  icon: IconName;
  name: string;
  remainingMs: number;
  durationMs: number;
  /** When true, renders permanent Tier + Overcharge progress instead of a draining countdown ring */
  permanent?: boolean;
  ascensionTier?: number;
  overchargeProgress?: number;
  overchargeTarget?: number;
  compact?: boolean;
  /** Whether the fight clock is actively ticking (pauses smooth interpolation when halted) */
  active?: boolean;
  /** Adventure's Effects switch: off snaps to discrete ticks and disables urgency rim pulse */
  effects?: boolean;
}> = ({
  icon,
  name,
  remainingMs,
  durationMs,
  permanent = false,
  ascensionTier = 1,
  overchargeProgress = 0,
  overchargeTarget = 1,
  compact = false,
  active = true,
  effects = true,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const size = compact ? 26 : 34;
  const half = size / 2;
  const strokeW = compact ? 3 : 4;
  const r = compact ? 10.5 : 14;
  const c = 2 * Math.PI * r;
  const halfC = c / 2;
  const tier = Math.max(1, ascensionTier);
  const ocTarget = Math.max(1, overchargeTarget);
  const frac = permanent
    ? Math.max(0, Math.min(1, overchargeProgress / ocTarget))
    : durationMs > 0
      ? Math.max(0, Math.min(1, remainingMs / durationMs))
      : 0;
  const secs = Math.ceil(remainingMs / 1000);
  const urgent = !permanent && secs <= 5 && remainingMs > 0;
  const ringColor = urgent ? COLORS.impactRed : TONE.evoReady;

  // Smooth 60fps GPU drain interpolation over EVO_TICK_MS (disabled on permanent evos)
  const fracSv = useSharedValue(frac);
  const prevDurationRef = useRef(durationMs);
  const glideActive = !permanent && active && appActive && effects && !reducedMotion && durationMs > 0 && remainingMs > 0;

  useEffect(() => {
    const reset = prevDurationRef.current !== durationMs;
    prevDurationRef.current = durationMs;

    if (!glideActive) {
      cancelAnimation(fracSv);
      fracSv.value = frac;
      return;
    }

    if (reset || Math.abs(fracSv.value - frac) > 0.14) {
      cancelAnimation(fracSv);
      fracSv.value = frac;
    }

    const delta = EVO_TICK_MS / durationMs;
    const nextFrac = Math.max(0, frac - delta);
    fracSv.value = withTiming(nextFrac, { duration: EVO_TICK_MS, easing: EASE.linear });

    return () => cancelAnimation(fracSv);
  }, [frac, durationMs, glideActive, fracSv]);

  // Crisp mount entrance (EASE.popSoft scale + EASE.ui opacity; STAYS fade under reducedMotion)
  const enterOp = useSharedValue(0);
  const enterScale = useSharedValue(reducedMotion || !effects ? 1 : 0.84);
  useEffect(() => {
    if (reducedMotion || !effects) {
      enterScale.value = 1;
      enterOp.value = withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
    } else {
      enterOp.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });
      enterScale.value = withTiming(1, { duration: MS.quick, easing: EASE.popSoft });
    }
    return () => {
      cancelAnimation(enterOp);
      cancelAnimation(enterScale);
    };
    // mount entrance once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Low-time urgency rim glow (GPU opacity only — never scales countdown digits)
  const urgentPulse = useSharedValue(0);
  const shouldUrgentPulse = urgent && active && appActive && effects && !reducedMotion;
  useEffect(() => {
    if (!shouldUrgentPulse) {
      cancelAnimation(urgentPulse);
      urgentPulse.value = urgent ? 0.5 : 0;
      return;
    }
    urgentPulse.value = 0.2;
    urgentPulse.value = withRepeat(
      withTiming(0.95, { duration: MS.move, easing: EASE.drift }),
      -1,
      true
    );
    return () => cancelAnimation(urgentPulse);
  }, [shouldUrgentPulse, urgent, urgentPulse]);

  const enterStyle = useAnimatedStyle(() => ({
    opacity: enterOp.value,
    transform: [{ scale: enterScale.value }],
  }));

  // Right semicircle covers 12→6 o'clock (0..180°); drains during frac ∈ [0.5, 0]
  const rightMaskStyle = useAnimatedStyle(() => {
    const f = fracSv.value;
    const rightShare = Math.max(0, Math.min(1, f * 2));
    const deg = -(1 - rightShare) * 180;
    return {
      opacity: f <= 0.002 ? 0 : 1,
      transform: [{ rotate: `${deg}deg` }],
    };
  });

  // Left semicircle covers 6→12 o'clock (180..360°); drains during frac ∈ [1, 0.5]
  const leftMaskStyle = useAnimatedStyle(() => {
    const f = fracSv.value;
    const leftShare = Math.max(0, Math.min(1, (f - 0.5) * 2));
    const deg = -(1 - leftShare) * 180;
    return {
      opacity: f <= 0.502 ? 0 : 1,
      transform: [{ rotate: `${deg}deg` }],
    };
  });

  // Rotating rounded tip dot tracks exact leading edge at 60fps
  const tipStyle = useAnimatedStyle(() => ({
    opacity: fracSv.value <= 0.005 ? 0 : 1,
    transform: [{ rotate: `${fracSv.value * 360}deg` }],
  }));

  const urgentRimStyle = useAnimatedStyle(() => ({
    opacity: urgentPulse.value,
  }));

  const dial = (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} testID="evolution-ring-dial">
      {/* Static base track */}
      <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Circle cx={half} cy={half} r={r} stroke="#E4D2B4" strokeWidth={strokeW} fill={PAPER.cream} />
      </Svg>
      {/* Right-half GPU rotating semicircle */}
      <View
        pointerEvents="none"
        style={[st.ringHalfClip, { left: half, width: half, height: size }]}
      >
        <Animated.View
          style={[{ position: 'absolute', left: -half, top: 0, width: size, height: size }, rightMaskStyle]}
        >
          <Svg width={size} height={size}>
            <Circle
              cx={half}
              cy={half}
              r={r}
              stroke={ringColor}
              strokeWidth={strokeW}
              fill="none"
              strokeDasharray={`${halfC} ${c}`}
              strokeLinecap="butt"
              transform={`rotate(-90 ${half} ${half})`}
            />
          </Svg>
        </Animated.View>
      </View>
      {/* Left-half GPU rotating semicircle */}
      <View
        pointerEvents="none"
        style={[st.ringHalfClip, { left: 0, width: half, height: size }]}
      >
        <Animated.View
          style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, leftMaskStyle]}
        >
          <Svg width={size} height={size}>
            <Circle
              cx={half}
              cy={half}
              r={r}
              stroke={ringColor}
              strokeWidth={strokeW}
              fill="none"
              strokeDasharray={`${halfC} ${c}`}
              strokeLinecap="butt"
              transform={`rotate(90 ${half} ${half})`}
            />
          </Svg>
        </Animated.View>
      </View>
      {/* Crisp 12-o'clock start cap + 60fps rotating leading tip cap */}
      {frac > 0.005 && (
        <View
          pointerEvents="none"
          style={[
            st.ringCapDot,
            {
              width: strokeW,
              height: strokeW,
              borderRadius: strokeW / 2,
              backgroundColor: ringColor,
              left: half - strokeW / 2,
              top: half - r - strokeW / 2,
            },
          ]}
        />
      )}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, tipStyle]}>
        <View
          style={[
            st.ringCapDot,
            {
              width: strokeW,
              height: strokeW,
              borderRadius: strokeW / 2,
              backgroundColor: ringColor,
              left: half - strokeW / 2,
              top: half - r - strokeW / 2,
            },
          ]}
        />
      </Animated.View>
      <Icon name={icon} size={compact ? 12 : 14} color={INK} />
    </View>
  );

  const a11yLabel = permanent
    ? `${name} permanent evolution, Tier ${tier}, next boost ${overchargeProgress} of ${ocTarget}`
    : `${name} evolution, ${secs} seconds left`;

  if (compact) {
    return (
      <Animated.View
        style={[st.ringPill, urgent && st.ringPillUrgent, enterStyle]}
        accessibilityLabel={a11yLabel}
        testID="evolution-ring"
      >
        {urgent && (
          <Animated.View pointerEvents="none" style={[st.ringPillUrgentRim, urgentRimStyle]} />
        )}
        {dial}
        <Text style={[st.ringPillSecs, urgent && st.ringSecsUrgent]}>
          {permanent ? `Tier ${tier}` : `${secs}s`}
        </Text>
      </Animated.View>
    );
  }
  return (
    <Animated.View
      style={[st.ring, enterStyle]}
      accessibilityLabel={a11yLabel}
      testID="evolution-ring"
    >
      {dial}
      <Text style={[st.ringSecs, urgent && st.ringSecsUrgent]}>
        {permanent ? `★${tier}` : `${secs}`}
      </Text>
    </Animated.View>
  );
};

const st = StyleSheet.create({
  flashRoot: { zIndex: 400 },
  flashDarkFrame: {
    borderWidth: 6,
    borderColor: '#161412',
    backgroundColor: 'rgba(22, 20, 18, 0.22)',
  },
  flashBrightFrame: {
    borderWidth: 4,
    borderColor: '#FFE84D',
    backgroundColor: 'transparent',
  },
  flashInnerRim: {
    flex: 1,
    borderWidth: 2,
    borderColor: '#FFFDF5',
    backgroundColor: 'transparent',
  },
  banner: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 250,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: PAPER.navy,
    borderTopWidth: 3.5,
    borderBottomWidth: 3.5,
    borderColor: PAPER.gold,
    overflow: 'hidden',
    ...PAPER_SHADOW.lg,
  },
  bannerVisual: { flexDirection: 'row', alignItems: 'center' },
  bannerWeapon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: PAPER.cream,
    borderWidth: 2,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  bannerIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: PAPER.gold,
    borderWidth: 2.2,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  bannerIconOverlap: { marginLeft: -10 },
  bannerEyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bannerEyebrow: { flexShrink: 1, color: PAPER.gold, fontWeight: '900', letterSpacing: 1.8, fontSize: 10 },
  bannerName: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.stickerWhite,
    fontWeight: '900',
    fontSize: 20,
    textShadowColor: '#1B120C',
    textShadowRadius: 0,
    textShadowOffset: { width: 1, height: 2 },
  },
  bannerText: { color: PAPER.cream, fontSize: 12 },
  ring: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  ringHalfClip: { position: 'absolute', top: 0, overflow: 'hidden' },
  ringCapDot: { position: 'absolute' },
  ringSecs: {
    position: 'absolute',
    bottom: -6,
    fontSize: 9,
    fontWeight: '900',
    color: INK,
    backgroundColor: PAPER.cream,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: PAPER.kraft,
    paddingHorizontal: 2.5,
    overflow: 'hidden',
    fontVariant: ['tabular-nums'],
  },
  ringSecsUrgent: { color: PAPER.crimson },
  ringPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PAPER.cream,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.gold,
    paddingLeft: 1,
    paddingRight: 6,
    paddingVertical: 0.5,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  ringPillUrgent: { backgroundColor: '#FCE0DC', borderColor: PAPER.crimson },
  ringPillUrgentRim: { ...StyleSheet.absoluteFillObject, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.stickerWhite },
  ringPillSecs: { fontSize: 9.5, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
});
