/** Held weapons HUD row (`GearBelt`) with trigger badges and 5-state per-weapon Evolution indicators. */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import { WeaponAvatar } from '@/components/weapons';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Weapon } from '@/types';
import { COLORS, PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { ACCESSIBLE, BTN_PRESS, EASE, exitMs, MS, SCALE, SPRING, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { TactilePressable } from '../components/ui';
import { growthStacks, type GrowthState } from '../data/weaponGrowth';
import type { ActiveWeaponCounter } from '../engine/fight';
import { EVOLUTION_CHASSIS } from '../engine/sources';
import type { BeltBadge, SetIgnition } from '../types';
import { isLiveEvoPermanent, type EvolutionLiveStateVM } from '../ui/evolutionViewModel';
import { Anchor, useBump } from './anchors';
import { fxMs } from './clock';
import { cancelAll, clamp, useScaleStyle } from './fxShared';

export type { EvolutionLiveStateVM };

const GAP = 6, BADGE_HOLD_MS = 1350, URGENT_SEC = 5, FEEDBACK_RING_DELAY_MS = 320;
export const FEEDBACK_HOLD_MS = 2000;
const isDevFeedbackEnabled = (): boolean => typeof __DEV__ !== 'undefined' && Boolean(__DEV__);
const BADGE_BG: Record<BeltBadge['kind'], string> = { flat: '#1E6F9A', mult: PAPER.crimson, fx: PAPER.terracotta };
const SPECIAL_EFFECT_COUNTER: Partial<Record<NonNullable<Weapon['specialEffect']>, ActiveWeaponCounter['type']>> = {
  fire: 'fire', explosive: 'explosion', laser: 'laser', hintGain: 'hint', timeGain: 'time', healing: 'healing',
};
const targetSlotBoxForCount = (count: number): number => (count <= 3 ? 54 : count === 4 ? 46 : count === 5 ? 40 : 36);

export const counterForWeapon = (weapon: Weapon, counters?: readonly ActiveWeaponCounter[]): ActiveWeaponCounter | undefined => {
  if (!counters?.length) return undefined;
  const byStat = counters.find(c => { const v = weapon.effects?.[c.stat]; return typeof v === 'number' && v > 0; });
  if (byStat) return byStat;
  const specialType = weapon.specialEffect ? SPECIAL_EFFECT_COUNTER[weapon.specialEffect] : undefined;
  return specialType ? counters.find(c => c.type === specialType) : undefined;
};

export interface BeltLiveBadge {
  text: string;
  tone?: 'cold' | 'hot' | 'warn';
  a11y?: string;
}

export interface BeltSwapBadge {
  source: 'lens' | 'blueprint' | 'summit_forge';
  primed?: boolean;
}

const LIVE_BADGE_TONE: Record<NonNullable<BeltLiveBadge['tone']>, { bg: string; border: string; text: string }> = {
  cold: { bg: '#DBEAFE', border: '#1D4ED8', text: '#0F3A60' },
  hot: { bg: '#FEF3C7', border: '#B45309', text: '#78350F' },
  warn: { bg: '#FEE2E2', border: '#B91C1C', text: '#7F1D1D' },
};

interface BeltItemProps {
  weapon: Weapon; evo?: EvolutionLiveStateVM; swapBadge?: BeltSwapBadge; boxSize: number; iconSize: number; stacks: number;
  liveBadge?: BeltLiveBadge; counter?: ActiveWeaponCounter; badge?: BeltBadge; ignitionId?: number;
  active: boolean; effects: boolean; reduced: boolean; guardPress: boolean; noBottomBleed: boolean;
  onInspect: (w: Weapon) => void; onFeedback?: (w: Weapon) => void;
}

const BeltItem: React.FC<BeltItemProps> = memo(function BeltItem({
  weapon, evo, swapBadge, boxSize, iconSize, stacks, liveBadge, counter, badge, ignitionId, active, effects, reduced, guardPress, noBottomBleed, onInspect, onFeedback,
}) {
  const appActive = useAppActive(), sysReduced = useReducedMotion(), textScale = useTextScale();
  const motionOn = effects && !reduced && !sysReduced, liveLoopsOn = active && appActive && motionOn;
  const badgeFont = { fontSize: scaleText(11, textScale), lineHeight: scaleText(13, textScale) };
  const pillFont = { fontSize: scaleText(10, textScale), lineHeight: scaleText(12, textScale) };

  const [fired, setFired] = useState(0);
  const [shownBadge, setShownBadge] = useState<BeltBadge | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const badgeOp = useSharedValue(0), badgeScale = useSharedValue(1), badgeY = useSharedValue(0);
  const slotScale = useSharedValue(1), railScaleX = useSharedValue(0), holdBarScaleX = useSharedValue(0), holdBarOp = useSharedValue(0);

  const devFeedback = isDevFeedbackEnabled() ? onFeedback : undefined;

  useEffect(() => () => { if (holdDelayRef.current) clearTimeout(holdDelayRef.current); cancelAll(holdBarScaleX, holdBarOp); }, [holdBarScaleX, holdBarOp]);
  const startHoldVisual = () => {
    if (guardPress || !devFeedback) return;
    if (holdDelayRef.current) clearTimeout(holdDelayRef.current);
    holdDelayRef.current = setTimeout(() => {
      holdDelayRef.current = null; holdBarOp.value = 1; holdBarScaleX.value = 0;
      holdBarScaleX.value = stayTiming(1, { duration: Math.max(200, FEEDBACK_HOLD_MS - FEEDBACK_RING_DELAY_MS), easing: EASE.linear });
    }, FEEDBACK_RING_DELAY_MS);
  };
  const resetHoldVisual = () => {
    if (holdDelayRef.current) { clearTimeout(holdDelayRef.current); holdDelayRef.current = null; }
    cancelAll(holdBarScaleX, holdBarOp); holdBarScaleX.value = 0; holdBarOp.value = 0;
  };

  useBump(`weapon:${weapon.id}`, () => setFired(n => n + 1));

  const phase = evo?.phase, isPermanent = isLiveEvoPermanent(evo), isOneShot = Boolean(evo?.oneShot) && !isPermanent;
  const isActive = phase === 'active', isCooldown = phase === 'cooldown', isCharging = phase === 'charging';
  const isAlmostReady = Boolean(isCharging && evo?.almostReady);
  const isProgressing = Boolean(isCharging && !isAlmostReady && (evo?.progress ?? 0) > 0);
  const isIdleEvo = Boolean(isCharging && !isAlmostReady && (evo?.progress ?? 0) === 0);
  const ascensionTier = isActive && isPermanent ? Math.max(1, evo?.ascensionTier ?? (evo && evo.triggersThisFight > 0 ? evo.triggersThisFight : 1)) : 0;
  const overchargeProgress = isActive && isPermanent ? Math.max(0, evo?.overchargeProgress ?? 0) : 0;
  const overchargeTarget = isActive && isPermanent ? Math.max(1, evo?.overchargeTarget ?? evo?.target ?? 1) : 1;
  const isOverchargeAlmost = Boolean(isActive && isPermanent && evo?.almostReady);
  const activeSecs = isActive && !isPermanent && !isOneShot ? Math.max(0, Math.ceil((evo?.activeRemainingMs ?? 0) / 1000)) : 0;
  const isUrgent = Boolean(isActive && !isPermanent && !isOneShot && activeSecs > 0 && activeSecs <= URGENT_SEC);
  const cooldownSecs = isCooldown ? Math.max(1, Math.ceil((evo?.cooldownRemainingMs ?? 0) / 1000)) : 0;
  const useSegmentedPips = Boolean(evo && ((isCharging && evo.target <= 5) || (isActive && isPermanent && overchargeTarget <= 5)));

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current); timerRef.current = null;
    if (!badge || !ignitionId) { cancelAll(badgeOp, badgeScale, badgeY); badgeOp.value = 0; badgeY.value = 0; badgeScale.value = 1; setShownBadge(null); return; }
    setShownBadge(badge);
    if (motionOn) {
      setFired(n => n + 1);
      badgeOp.value = stayTiming(1, { duration: fxMs(MS.feedback), easing: EASE.ui });
      badgeY.value = 5; badgeY.value = withTiming(0, { duration: fxMs(MS.quick), easing: EASE.enter });
      badgeScale.value = 0.72;
      badgeScale.value = withSequence(
        withTiming(SCALE.pop, { duration: fxMs(Math.round(MS.quick * 0.55)), easing: EASE.enter }),
        withTiming(1, { duration: fxMs(Math.round(MS.quick * 0.55)), easing: EASE.ui }),
      );
    } else {
      badgeY.value = 0; badgeScale.value = 1;
      badgeOp.value = 0;
      badgeOp.value = stayTiming(1, { duration: fxMs(ACCESSIBLE.fadeMs), easing: EASE.ui });
    }
    const fadeOut = fxMs(motionOn ? exitMs(MS.quick) : exitMs(ACCESSIBLE.fadeMs));
    timerRef.current = setTimeout(() => {
      badgeOp.value = stayTiming(0, { duration: fadeOut, easing: EASE.exitSoft });
      timerRef.current = setTimeout(() => setShownBadge(null), fadeOut + 20);
    }, fxMs(BADGE_HOLD_MS));
    return () => { if (timerRef.current) clearTimeout(timerRef.current); cancelAll(badgeOp, badgeScale, badgeY); };
  }, [badge, ignitionId, motionOn, badgeOp, badgeScale, badgeY]);

  const prevRef = useRef({ phase, progress: evo?.progress ?? 0, tier: ascensionTier, overcharge: overchargeProgress });
  useEffect(() => {
    const prev = prevRef.current, curProgress = evo?.progress ?? 0;
    prevRef.current = { phase, progress: curProgress, tier: ascensionTier, overcharge: overchargeProgress };
    if (!motionOn) { cancelAnimation(slotScale); slotScale.value = 1; return; }
    if ((phase === 'active' && prev.phase !== 'active') || (isActive && isPermanent && ascensionTier > prev.tier)) {
      cancelAnimation(slotScale); slotScale.value = SCALE.reward; slotScale.value = withSpring(1, SPRING.lively);
      return () => cancelAnimation(slotScale);
    }
    if ((phase === 'charging' && curProgress > prev.progress) || (isActive && isPermanent && overchargeProgress > prev.overcharge)) {
      cancelAnimation(slotScale);
      slotScale.value = withSequence(
        withTiming(SCALE.pop, { duration: fxMs(Math.round(MS.feedback * 0.55)), easing: EASE.enter }),
        withTiming(1, { duration: fxMs(Math.round(MS.feedback * 0.55)), easing: EASE.ui }),
      );
      return () => cancelAnimation(slotScale);
    }
    return undefined;
  }, [phase, evo?.progress, isActive, isPermanent, ascensionTier, overchargeProgress, motionOn, slotScale]);

  // 1-shot SCALE.pop when a Swapped trigger becomes primed (1 step away)
  const swapPrimed = Boolean(swapBadge?.primed);
  const prevSwapPrimedRef = useRef(swapPrimed);
  useEffect(() => {
    const wasPrimed = prevSwapPrimedRef.current;
    prevSwapPrimedRef.current = swapPrimed;
    if (!motionOn || !swapPrimed || wasPrimed) return undefined;
    cancelAnimation(slotScale);
    slotScale.value = withSequence(
      withTiming(SCALE.pop, { duration: fxMs(Math.round(MS.feedback * 0.6)), easing: EASE.enter }),
      withTiming(1, { duration: fxMs(Math.round(MS.feedback * 0.6)), easing: EASE.ui })
    );
    return () => cancelAnimation(slotScale);
  }, [swapPrimed, motionOn, slotScale]);

  const hasEvo = Boolean(evo);
  const evoProgress = evo?.progress ?? 0, evoTarget = evo?.target ?? 1, activeRem = evo?.activeRemainingMs ?? 0, activeDur = evo?.activeDurationMs ?? 1, cdRem = evo?.cooldownRemainingMs ?? 0;
  const activeRemRef = useRef(activeRem);
  activeRemRef.current = activeRem;
  const cdRemRef = useRef(cdRem);
  cdRemRef.current = cdRem;

  // Finite opacity rim pulses (settle bright with 0 idle RAFs instead of pinning ProMotion)
  const anticipationOp = useSharedValue(0);
  useEffect(() => {
    if (!isAlmostReady || !liveLoopsOn) {
      cancelAnimation(anticipationOp);
      anticipationOp.value = isAlmostReady ? 0.72 : 0;
      return;
    }
    anticipationOp.value = 0.24;
    anticipationOp.value = withSequence(
      withRepeat(withTiming(0.95, { duration: fxMs(MS.hero), easing: EASE.drift }), 5, true),
      withTiming(0.78, { duration: fxMs(MS.quick), easing: EASE.drift }),
    );
    return () => cancelAnimation(anticipationOp);
  }, [isAlmostReady, evoProgress, liveLoopsOn, anticipationOp]);
  const anticipationRimStyle = useAnimatedStyle(() => ({ opacity: anticipationOp.value }));

  const urgentOp = useSharedValue(0);
  useEffect(() => {
    if (!isUrgent || !liveLoopsOn) {
      cancelAnimation(urgentOp);
      urgentOp.value = isUrgent ? 0.65 : 0;
      return;
    }
    urgentOp.value = 0.22;
    urgentOp.value = withSequence(
      withRepeat(withTiming(0.95, { duration: fxMs(MS.move), easing: EASE.drift }), 5, true),
      withTiming(0.82, { duration: fxMs(MS.quick), easing: EASE.drift }),
    );
    return () => cancelAnimation(urgentOp);
  }, [isUrgent, liveLoopsOn, urgentOp]);
  const urgentRimStyle = useAnimatedStyle(() => ({ opacity: urgentOp.value }));

  // Primary rail animation: starts a single smooth finite withTiming on phase/progress/pause transitions
  // (does NOT tear down and restart on every 250ms simulation tick).
  useEffect(() => {
    if (!hasEvo) { cancelAnimation(railScaleX); railScaleX.value = 0; return; }
    if (isActive && isOneShot) { cancelAnimation(railScaleX); railScaleX.value = 1; return; }
    if ((isActive && !isPermanent) || isCooldown) {
      const rem = isCooldown ? cdRemRef.current : activeRemRef.current;
      const tot = isCooldown ? EVOLUTION_CHASSIS.defaultCooldownMs : activeDur;
      cancelAnimation(railScaleX);
      railScaleX.value = clamp(rem / Math.max(1, tot), 0, 1);
      if (liveLoopsOn && rem > 0) railScaleX.value = withTiming(0, { duration: fxMs(rem), easing: EASE.linear });
      return () => cancelAnimation(railScaleX);
    }
    const frac = clamp(isActive && isPermanent ? overchargeProgress / Math.max(1, overchargeTarget) : evoProgress / Math.max(1, evoTarget), 0, 1);
    if (motionOn) railScaleX.value = withTiming(frac, { duration: fxMs(MS.quick), easing: EASE.state });
    else { cancelAnimation(railScaleX); railScaleX.value = frac; }
    return () => cancelAnimation(railScaleX);
  }, [hasEvo, isActive, isPermanent, isOneShot, isCooldown, overchargeProgress, overchargeTarget, evoProgress, evoTarget, activeDur, liveLoopsOn, motionOn, railScaleX]);

  // Drift-only sync for timed drain & cooldown (handles pause snaps or duration extensions)
  useEffect(() => {
    if (!hasEvo) return;
    if ((isActive && !isPermanent && !isOneShot) || isCooldown) {
      const rem = isCooldown ? cdRem : activeRem;
      const tot = isCooldown ? EVOLUTION_CHASSIS.defaultCooldownMs : activeDur;
      const frac = clamp(rem / Math.max(1, tot), 0, 1);
      if (!liveLoopsOn) {
        railScaleX.value = frac;
      } else if (Math.abs(railScaleX.value - frac) > 0.12) {
        cancelAnimation(railScaleX);
        railScaleX.value = frac;
        if (rem > 0) railScaleX.value = withTiming(0, { duration: fxMs(rem), easing: EASE.linear });
      }
    }
  }, [hasEvo, isActive, isPermanent, isOneShot, isCooldown, activeRem, activeDur, cdRem, liveLoopsOn, railScaleX]);

  const badgeStyle = useAnimatedStyle(() => ({ opacity: badgeOp.value, transform: [{ translateY: badgeY.value }, { scale: badgeScale.value }] }));
  const slotAnimStyle = useScaleStyle(slotScale);
  const railFillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: railScaleX.value }] }));
  const holdBarStyle = useAnimatedStyle(() => ({ opacity: holdBarOp.value, transform: [{ scaleX: holdBarScaleX.value }] }));

  const a11yParts = [weapon.name];
  if (swapBadge) {
    a11yParts.push(swapBadge.source === 'blueprint' ? 'Summit Blueprint active' : 'Swap Lens active');
    if (swapBadge.primed) a11yParts.push('primed');
  }
  if (liveBadge) a11yParts.push(liveBadge.a11y ?? liveBadge.text);
  if (stacks > 0) a11yParts.push(`grown ${Math.round(stacks)} times`);
  if (counter) a11yParts.push(`countered by foe −${counter.reduction}% (${counter.label})`);
  if (evo) {
    a11yParts.push(
      isActive
        ? isPermanent ? `${evo.evolutionName} active, permanent Tier ${ascensionTier}, next boost ${overchargeProgress} of ${overchargeTarget}`
          : isOneShot ? `${evo.evolutionName} armed, one-shot finisher` : `${evo.evolutionName} active, ${activeSecs} seconds remaining`
        : isCooldown ? `${evo.evolutionName} cooling down, ${cooldownSecs} seconds`
          : `${evo.evolutionName}${isAlmostReady ? ' almost ready,' : ''} ${evo.progress} of ${evo.target}, ${evo.conditionShort}`
    );
  }

  const dx = Math.max(0, Math.ceil((44 - boxSize) / 2)), needY = Math.max(0, 44 - boxSize);
  const slotHitSlop = noBottomBleed ? { top: needY, bottom: 0, left: dx, right: dx } : { top: Math.ceil(needY / 2), bottom: Math.ceil(needY / 2), left: dx, right: dx };
  const railFillColor = isCooldown ? '#6B7280' : isUrgent ? COLORS.impactRed : (isAlmostReady || isOverchargeAlmost || isOneShot) ? '#D97706' : '#7C3AED';
  const pipCount = isActive && isPermanent ? overchargeTarget : (evo?.target ?? 0);
  const pipFilled = isActive && isPermanent ? overchargeProgress : (evo?.progress ?? 0);
  const pipAlmost = isActive && isPermanent ? isOverchargeAlmost : isAlmostReady;
  const pipArray = useMemo(() => (useSegmentedPips && pipCount > 0 ? Array.from({ length: pipCount }, (_, i) => i) : null), [useSegmentedPips, pipCount]);

  // Compact unified pill descriptor: [testID, bg, border, textColor, label, icon?]
  const pill: [string, string, string, string, string, IconName?] | null =
    isProgressing && evo ? [`belt-evo-progress-${weapon.id}`, '#EDE9FE', '#7C3AED', '#4C1D95', `${evo.progress}/${evo.target}`]
    : isAlmostReady ? [`belt-evo-almost-${weapon.id}`, '#D97706', COLORS.slateCharcoal, '#FFFFFF', `${Math.max(1, (evo?.target ?? 1) - (evo?.progress ?? 0))}!`]
    : isActive && isPermanent ? [`belt-evo-tier-${weapon.id}`, isOverchargeAlmost ? '#D97706' : COLORS.actionYellow, COLORS.slateCharcoal, isOverchargeAlmost ? '#FFFFFF' : COLORS.slateCharcoal, `Tier ${ascensionTier}`]
    : isActive && isOneShot ? [`belt-evo-oneshot-${weapon.id}`, '#FEE2E2', '#DC2626', '#991B1B', '1-Shot']
    : isActive ? [`belt-evo-timer-${weapon.id}`, isUrgent ? COLORS.impactRed : COLORS.actionYellow, COLORS.slateCharcoal, isUrgent ? '#FFFFFF' : COLORS.slateCharcoal, `${activeSecs}s`]
    : isCooldown ? [`belt-evo-cooldown-${weapon.id}`, '#F3F4F6', '#9CA3AF', '#4B5563', `${cooldownSecs}s`, 'lorc/hourglass']
    : null;

  const handleInspectPress = useCallback(() => onInspect(weapon), [onInspect, weapon]);

  return (
    <Anchor name={`weapon:${weapon.id}`}>
      <Animated.View style={slotAnimStyle}>
        <TactilePressable
          onPress={guardPress ? NOOP_BELT_PRESS : handleInspectPress}
          onLongPress={guardPress ? handleInspectPress : devFeedback ? () => { resetHoldVisual(); devFeedback(weapon); } : undefined}
          onPressIn={startHoldVisual} onPressOut={resetHoldVisual} delayLongPress={guardPress ? 250 : FEEDBACK_HOLD_MS}
          hitSlop={slotHitSlop} pressScale={guardPress ? 1 : BTN_PRESS.scale} translateY={guardPress ? 0 : BTN_PRESS.smallTranslateY}
          style={[st.item, { width: boxSize, height: boxSize }, isAlmostReady && st.itemAlmostReady, isActive && st.itemEvolved, isCooldown && st.itemCooldown, counter && !isActive && st.itemCountered]}
          accessibilityRole="button" accessibilityLabel={`${a11yParts.join(', ')}: ${guardPress ? 'hold to inspect' : 'what it does'}`} testID={`belt-${weapon.id}`}
        >
          <PaperTextureLayer tone="cream" opacity={0.34} borderRadius={8} />
          <View pointerEvents="none" style={st.tileTopRim} />
          <View pointerEvents="none" style={[st.stitchFrame, isActive && { borderColor: 'rgba(130, 88, 12, 0.55)' }, isAlmostReady && { borderColor: 'rgba(180, 83, 9, 0.55)' }]} />
          {devFeedback && !guardPress && <Animated.View pointerEvents="none" testID={`belt-feedback-hold-${weapon.id}`} style={[st.feedbackHoldBar, holdBarStyle]} />}
          {isAlmostReady && <Animated.View pointerEvents="none" testID={`belt-evo-anticipation-${weapon.id}`} style={[st.pulseRim, { borderColor: '#F59E0B' }, anticipationRimStyle]} />}
          {isUrgent && <Animated.View pointerEvents="none" testID={`belt-evo-urgent-${weapon.id}`} style={[st.pulseRim, { borderColor: COLORS.impactRed }, urgentRimStyle]} />}

          <View style={[st.avatarWrap, isCooldown && { opacity: 0.62 }]}><WeaponAvatar weapon={weapon} size={iconSize} triggerKey={fired} /></View>
          {isIdleEvo && <View pointerEvents="none" style={st.idleEvoDot} testID={`belt-evo-idle-${weapon.id}`}><Icon name="lorc/crystal-shine" size={8} color="#7C3AED" noShadow /></View>}
          {isActive && evo && !counter && <View pointerEvents="none" style={st.evoMedallion} testID={`belt-evo-active-${weapon.id}`}><Icon name={evo.icon} size={10} color={COLORS.slateCharcoal} noShadow /></View>}
          {/* Subtle teal Swap Lens / gold Summit Blueprint pip on swapped belt weapons */}
          {swapBadge && (
            <View
              pointerEvents="none"
              testID={`belt-swap-pip-${weapon.id}`}
              style={[
                st.swapPip,
                swapBadge.source === 'blueprint' ? st.swapPipGold : st.swapPipTeal,
                swapBadge.primed && st.swapPipPrimed,
              ]}
            >
              <Icon
                name={swapBadge.source === 'blueprint' ? 'lorc/trophy' : 'delapouite/card-exchange'}
                size={8}
                color="#FFFFFF"
                noShadow
              />
            </View>
          )}
          {evo && (
            <View pointerEvents="none" style={[st.evoRail, isIdleEvo && st.evoRailIdle]} testID={`belt-evo-rail-${weapon.id}`}>
              {pipArray ? (
                <View style={st.pipRow}>
                  {pipArray.map(idx => <View key={idx} style={[st.pip, idx < pipFilled && { backgroundColor: pipAlmost ? '#D97706' : '#7C3AED' }, pipAlmost && idx === pipCount - 1 && { backgroundColor: '#FBBF24' }]} />)}
                </View>
              ) : (
                <Animated.View style={[st.railFill, { backgroundColor: railFillColor }, railFillStyle]} />
              )}
            </View>
          )}
          {counter && <View style={[st.cornerBadge, st.counterBadge]} testID={`belt-counter-${weapon.id}`} pointerEvents="none"><Text style={[st.cornerText, { color: '#FFFFFF' }, badgeFont]} numberOfLines={1}>−{counter.reduction}%</Text></View>}
          {liveBadge ? (
            <View
              style={[
                st.cornerBadge,
                st.liveBadge,
                {
                  backgroundColor: LIVE_BADGE_TONE[liveBadge.tone ?? 'cold'].bg,
                  borderColor: LIVE_BADGE_TONE[liveBadge.tone ?? 'cold'].border,
                },
              ]}
              testID={`belt-live-${weapon.id}`}
              pointerEvents="none"
            >
              <Text style={[st.cornerText, { color: LIVE_BADGE_TONE[liveBadge.tone ?? 'cold'].text }, badgeFont]} numberOfLines={1}>
                {liveBadge.text}
              </Text>
            </View>
          ) : stacks > 0 ? (
            <View style={[st.cornerBadge, st.stacks]} testID={`belt-stacks-${weapon.id}`} pointerEvents="none"><Text style={[st.cornerText, { color: COLORS.slateCharcoal }, badgeFont]}>+{Math.round(stacks)}</Text></View>
          ) : null}
          {pill && (
            <View pointerEvents="none" style={[st.evoPill, { backgroundColor: pill[1], borderColor: pill[2] }]} testID={pill[0]}>
              {pill[5] && <Icon name={pill[5]} size={8} color="#4B5563" noShadow />}
              <Text style={[st.evoPillText, { color: pill[3] }, pillFont]} numberOfLines={1}>{pill[4]}</Text>
            </View>
          )}
          {shownBadge && (
            <Animated.View pointerEvents="none" testID={`belt-badge-${weapon.id}`} style={[st.triggerBadge, { backgroundColor: BADGE_BG[shownBadge.kind] }, badgeStyle]}>
              <Text style={[st.triggerBadgeText, badgeFont]} numberOfLines={1}>{shownBadge.text}</Text>
            </Animated.View>
          )}
        </TactilePressable>
      </Animated.View>
    </Anchor>
  );
});

export interface GearBeltProps {
  weapons: readonly Weapon[]; evolutions?: readonly EvolutionLiveStateVM[];
  /** Optional map of swapped weapons -> `{ source, primed }` for subtle teal/gold pips & primed pop */
  swapBadges?: ReadonlyMap<string, BeltSwapBadge>;
  growth?: GrowthState;
  liveBadges?: Readonly<Record<string, BeltLiveBadge | undefined>>;
  ignition?: SetIgnition | null; counters?: readonly ActiveWeaponCounter[]; active?: boolean; effects?: boolean;
  reduced?: boolean; width: number; reservedRightPx?: number; guardPress?: boolean; noBottomBleed?: boolean;
  onInspect: (w: Weapon) => void; onFeedback?: (w: Weapon) => void;
}

export const GearBelt: React.FC<GearBeltProps> = memo(function GearBelt({
  weapons, evolutions, swapBadges, growth, liveBadges, ignition, counters, active = true, effects, reduced = false,
  width, reservedRightPx = 0, guardPress = false, noBottomBleed = false, onInspect, onFeedback,
}) {
  const evoByWeapon = useMemo(() => {
    const map = new Map<string, EvolutionLiveStateVM>();
    evolutions?.forEach(item => map.set(item.weaponId, item));
    return map;
  }, [evolutions]);
  if (weapons.length === 0) return null;

  const avail = Math.max(120, (width > 0 ? width : 360) - 20 - reservedRightPx);
  const gap = weapons.length >= 6 && avail < 185 ? 3 : weapons.length >= 6 && avail < 225 ? 4 : GAP;
  const boxSize = Math.max(22, Math.min(targetSlotBoxForCount(weapons.length), Math.floor((avail - gap * (weapons.length - 1)) / weapons.length)));
  const iconSize = Math.max(14, Math.min(35, boxSize - 10));
  const fxEnabled = effects ?? !reduced;

  return (
    <View style={[st.belt, gap !== GAP && { gap }]} testID="gear-belt">
      {weapons.map(w => (
        <BeltItem
          key={w.id} weapon={w} evo={evoByWeapon.get(w.id)} swapBadge={swapBadges?.get(w.id)} boxSize={boxSize} iconSize={iconSize}
          stacks={growth ? growthStacks(growth, w.id) : 0} liveBadge={liveBadges?.[w.id]} counter={counterForWeapon(w, counters)}
          badge={ignition?.beltBadges?.[w.id]} ignitionId={ignition?.id} active={active} effects={fxEnabled}
          reduced={reduced} guardPress={guardPress} noBottomBleed={noBottomBleed} onInspect={onInspect} onFeedback={onFeedback}
        />
      ))}
    </View>
  );
});

const NOOP_BELT_PRESS = () => {};

const st = StyleSheet.create({
  belt: { flexDirection: 'row', alignItems: 'center', gap: GAP, flexWrap: 'wrap', overflow: 'visible', paddingTop: 1, paddingBottom: 2 },
  item: { alignItems: 'center', justifyContent: 'center', paddingBottom: 5, borderRadius: 10, borderWidth: 2, borderBottomWidth: 4, borderColor: '#D6BF99', borderBottomColor: '#8B6A42', backgroundColor: '#FAF3E3', overflow: 'visible', ...PAPER_SHADOW.md },
  tileTopRim: { position: 'absolute', top: 0, left: 2, right: 2, height: 1.5, backgroundColor: PAPER_RIM.light, borderRadius: 8, zIndex: 1 },
  stitchFrame: { position: 'absolute', top: 3, right: 3, bottom: 3, left: 3, borderRadius: 6, borderWidth: 1.2, borderStyle: 'dashed', borderColor: 'rgba(136, 102, 64, 0.62)', zIndex: 1 },
  itemAlmostReady: { backgroundColor: '#FEF3C7', borderColor: '#C98A1A', borderBottomColor: '#9E680E' },
  itemEvolved: { backgroundColor: PAPER.gold, borderWidth: 2, borderBottomWidth: 3.5, borderColor: PAPER.goldEdge, borderBottomColor: PAPER.ink },
  itemCooldown: { backgroundColor: '#E5E7EB', borderColor: '#B5A690', borderBottomColor: '#8E7F6B' },
  itemCountered: { borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark, backgroundColor: '#FAE2E0' },
  pulseRim: { ...StyleSheet.absoluteFillObject, borderRadius: 7, borderWidth: 2 },
  feedbackHoldBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 3, backgroundColor: COLORS.logicTeal, borderTopLeftRadius: 7, borderTopRightRadius: 7, transformOrigin: 'left', zIndex: 6 },
  avatarWrap: { alignItems: 'center', justifyContent: 'center' },
  idleEvoDot: { position: 'absolute', top: 2, right: 2, opacity: 0.72, zIndex: 3 },
  evoMedallion: { position: 'absolute', top: -6, left: -5, width: 16, height: 16, borderRadius: 8, backgroundColor: COLORS.canvasWhite, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, alignItems: 'center', justifyContent: 'center', zIndex: 6 },
  swapPip: {
    position: 'absolute',
    bottom: -4,
    left: -4,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  swapPipTeal: {
    backgroundColor: '#0F766E',
  },
  swapPipGold: {
    backgroundColor: '#D97706',
  },
  swapPipPrimed: {
    borderColor: '#FDE68A',
  },
  evoRail: { position: 'absolute', left: 3, right: 3, bottom: 2.5, height: 4, borderRadius: 2, backgroundColor: 'rgba(18, 18, 18, 0.14)', overflow: 'hidden' },
  evoRailIdle: { height: 3, backgroundColor: 'rgba(18, 18, 18, 0.10)' },
  pipRow: { flex: 1, flexDirection: 'row', alignItems: 'stretch', gap: 1.5 },
  pip: { flex: 1, borderRadius: 1.5, backgroundColor: 'rgba(18, 18, 18, 0.12)' },
  railFill: { width: '100%', height: '100%', borderRadius: 2, transformOrigin: 'left center' },
  evoPill: { position: 'absolute', bottom: -7, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 1.5, borderRadius: 6, borderWidth: 1, paddingHorizontal: 3.5, paddingVertical: 0.5, zIndex: 9 },
  evoPillText: { flexShrink: 1, fontWeight: '900', fontVariant: ['tabular-nums'], letterSpacing: -0.1 },
  cornerBadge: { position: 'absolute', top: -6, paddingHorizontal: 3, borderColor: COLORS.slateCharcoal, alignItems: 'center' },
  stacks: { right: -5, minWidth: 18, borderRadius: 7, backgroundColor: COLORS.actionYellow, borderWidth: 1.5, zIndex: 5 },
  liveBadge: { right: -5, minWidth: 20, paddingHorizontal: 4, borderRadius: 7, borderWidth: 1.5, zIndex: 8, ...PAPER_SHADOW.sm },
  counterBadge: { left: -5, paddingVertical: 0.5, borderRadius: 6, backgroundColor: '#B91C1C', borderWidth: 1, zIndex: 7 },
  cornerText: { fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'], lineHeight: 13 },
  triggerBadge: { position: 'absolute', top: -18, alignSelf: 'center', borderRadius: 7, borderWidth: 1.5, borderBottomWidth: 2, borderColor: PAPER.stickerWhite, paddingHorizontal: 5.5, paddingVertical: 1, zIndex: 30, ...PAPER_SHADOW.sm },
  triggerBadgeText: { fontSize: 11, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'], letterSpacing: 0.1, lineHeight: 13 },
});
