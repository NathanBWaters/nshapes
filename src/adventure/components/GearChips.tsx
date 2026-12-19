/**
 * Live trackers for trick weapons (`engine/gear.ts`) in the fight HUD plus
 * `TactileStickerChip`, the GPU-composited die-cut sticker peel/pop wrapper.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import {
  Pressable, StyleSheet, Text, View,
  type AccessibilityRole, type AccessibilityState, type Insets, type StyleProp, type ViewStyle,
} from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { cardBgPatternMeta, cardColorCode, cardColorHex, cardColorLabel, useColorblind } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import { BTN_PRESS, EASE, MS, PHASE, SCALE, SPRING, SQUASH_TIER, reducedFadeMs, staySequence, stayTiming, volumeScale } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName, Shape } from '@/types';
import type { RunState } from '../types';
import type { Modifiers } from '../rules/types';
import { growthModifiers } from '../data/weaponGrowth';
import { albumTraits } from '../engine/gear';
import { modifiersOf } from '../engine/sources';
import type { BeltLiveBadge } from '../fx/GearBelt';
import { ROW, TABULAR, useRisingScalePop } from './armoryHudShared';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const INK = COLORS.slateCharcoal;
const NOOP_CHIP_PRESS = () => {};

export interface TactileStickerChipProps {
  testID?: string; style?: StyleProp<ViewStyle>; procKey?: string | number;
  elevated?: boolean; goldSheen?: boolean; dangerPulse?: boolean; peelSign?: 1 | -1; baseOpacity?: number;
  onPress?: () => void; onLongPress?: () => void; delayLongPress?: number;
  hitSlop?: Insets; disabled?: boolean; guardPress?: boolean;
  accessibilityRole?: AccessibilityRole; accessibilityLabel?: string;
  accessibilityState?: AccessibilityState; children: React.ReactNode;
}

export const TactileStickerChip: React.FC<TactileStickerChipProps> = ({
  testID, style, procKey, elevated = false, goldSheen = false, dangerPulse = false, peelSign = 1, baseOpacity = 1,
  onPress, onLongPress, delayLongPress = 250, hitSlop, disabled = false, guardPress = false,
  accessibilityRole, accessibilityLabel, accessibilityState, children,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const prevProcKeyRef = useRef(procKey);
  const pressed = useSharedValue(0);
  const procY = useSharedValue(0);
  const procScaleY = useSharedValue(1);
  const procRot = useSharedValue(0);
  const procFade = useSharedValue(1);
  const dangerBeat = useSharedValue(0);
  const shimmerX = useSharedValue(-64);
  const shimmerO = useSharedValue(0);

  useEffect(() => {
    if (!dangerPulse || !appActive || reducedMotion) {
      cancelAnimation(dangerBeat);
      dangerBeat.value = 0;
      return;
    }
    dangerBeat.value = 0;
    dangerBeat.value = withRepeat(
      withSequence(
        withTiming(1, { duration: MS.panel, easing: EASE.drift }),
        withTiming(0, { duration: MS.panel, easing: EASE.drift })
      ),
      3,
      false
    );
    return () => cancelAnimation(dangerBeat);
  }, [dangerPulse, appActive, reducedMotion, dangerBeat]);

  useEffect(() => {
    if (procKey === undefined || procKey === prevProcKeyRef.current) { prevProcKeyRef.current = procKey; return; }
    prevProcKeyRef.current = procKey;
    cancelAnimation(procY); cancelAnimation(procScaleY); cancelAnimation(procRot);
    cancelAnimation(procFade); cancelAnimation(shimmerX); cancelAnimation(shimmerO);

    if (reducedMotion) {
      procY.value = 0; procScaleY.value = 1; procRot.value = 0; shimmerO.value = 0;
      const dur = reducedFadeMs(MS.feedback);
      procFade.value = staySequence(
        stayTiming(0.72, { duration: dur, easing: EASE.ui }),
        stayTiming(1, { duration: dur, easing: EASE.ui })
      );
      return;
    }

    const inCfg = { duration: BTN_PRESS.pressInMs, easing: EASE.enter };
    procY.value = withSequence(withTiming(elevated ? -3.5 : -2.5, inCfg), withSpring(0, SPRING.lively));
    procScaleY.value = withSequence(withTiming(elevated ? SCALE.pop : 1.06, inCfg), withTiming(SQUASH_TIER.ui.squashY, { duration: PHASE.uiGatherMs, easing: EASE.ui }), withSpring(1, SPRING.lively));
    procRot.value = withSequence(withTiming(peelSign * (elevated ? 2.4 : 1.7), inCfg), withSpring(0, SPRING.lively));

    if (goldSheen || elevated) {
      shimmerX.value = -56;
      shimmerX.value = withTiming(148, { duration: MS.move, easing: EASE.enterSoft });
      shimmerO.value = withSequence(
        withTiming(goldSheen ? 0.62 : 0.42, { duration: BTN_PRESS.pressInMs, easing: EASE.ui }),
        withTiming(0, { duration: MS.move - BTN_PRESS.pressInMs, easing: EASE.exitSoft })
      );
    }
  }, [procKey, elevated, goldSheen, peelSign, reducedMotion, procY, procScaleY, procRot, procFade, shimmerX, shimmerO]);

  useEffect(() => () => {
    cancelAnimation(pressed); cancelAnimation(procY); cancelAnimation(procScaleY);
    cancelAnimation(procRot); cancelAnimation(procFade); cancelAnimation(dangerBeat);
    cancelAnimation(shimmerX); cancelAnimation(shimmerO);
  }, [pressed, procY, procScaleY, procRot, procFade, dangerBeat, shimmerX, shimmerO]);

  const interactive = Boolean(onPress || onLongPress) && !disabled;
  const handlePressIn = useCallback(() => {
    if (!interactive || guardPress) return;
    cancelAnimation(pressed);
    pressed.value = stayTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui });
  }, [interactive, guardPress, pressed]);

  const handlePressOut = useCallback(() => {
    if (!interactive || guardPress) return;
    cancelAnimation(pressed);
    pressed.value = reducedMotion ? stayTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui }) : withSpring(0, SPRING.snappy);
  }, [interactive, guardPress, pressed, reducedMotion]);

  const chipAnimStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: baseOpacity * procFade.value * (1 - pressed.value * (1 - BTN_PRESS.reducedOpacity)),
        transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }, { rotate: '0deg' }],
      };
    }
    const vol = volumeScale(procScaleY.value, SQUASH_TIER.ui.conserve);
    const beatScale = 1 + dangerBeat.value * 0.04;
    return {
      opacity: baseOpacity,
      transform: [
        { translateY: (elevated ? -1 : 0) + procY.value + pressed.value * BTN_PRESS.smallTranslateY },
        { scaleX: vol.scaleX * beatScale * (1 + pressed.value * (SQUASH_TIER.ui.stretchY - 1)) },
        { scaleY: vol.scaleY * beatScale * (1 - pressed.value * (1 - SQUASH_TIER.ui.squashY)) },
        { rotate: `${procRot.value}deg` },
      ],
    };
  });

  const shimmerStyle = useAnimatedStyle(() => ({ opacity: shimmerO.value, transform: [{ translateX: shimmerX.value }, { rotate: '22deg' }] }));
  const inner = (
    <>
      {children}
      {!reducedMotion && <Animated.View pointerEvents="none" style={[st.foilShimmer, goldSheen && st.foilShimmerGold, shimmerStyle]} />}
    </>
  );

  return interactive ? (
    <AnimatedPressable
      testID={testID}
      onPress={guardPress ? NOOP_CHIP_PRESS : onPress}
      onLongPress={guardPress ? onLongPress : undefined}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      delayLongPress={delayLongPress}
      hitSlop={hitSlop}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      style={[style, chipAnimStyle]}
    >
      {inner}
    </AnimatedPressable>
  ) : (
    <Animated.View testID={testID} accessibilityLabel={accessibilityLabel} accessibilityState={accessibilityState} style={[style, chipAnimStyle]}>
      {inner}
    </Animated.View>
  );
};

const AlbumPageStamp: React.FC<{ trait: AttributeName; done: boolean; icon: IconName; label: string }> = ({ trait, done, icon, label }) => {
  const reducedMotion = useReducedMotion();
  const animStyle = useRisingScalePop(done ? 1 : 0, !reducedMotion, { peak: SCALE.reward, duration: BTN_PRESS.pressInMs, easing: EASE.enter, spring: SPRING.playful });
  return (
    <Animated.View testID={`album-page-${trait}`} accessibilityLabel={`${label}${done ? ' collected' : ''}`} style={[st.page, done && st.pageDone, animStyle]}>
      <Icon name={icon} size={11} color={done ? INK : '#6B7280'} noShadow />
      {done && <Text style={st.pageCheck}>✓</Text>}
    </Animated.View>
  );
};

export const wantedLabel = (attribute: AttributeName, value: string | number, colorblind = false): string => {
  switch (attribute) {
    case 'number': return `${value}s`;
    case 'shape': return formatShapeName(value as Shape, true).toLowerCase();
    case 'color': {
      const name = cardColorLabel(String(value), colorblind);
      return colorblind ? `${name} (${cardColorCode(String(value), true)})` : name;
    }
    case 'background': {
      const meta = cardBgPatternMeta(String(value), colorblind);
      return colorblind ? `${meta.word} (${meta.code}) backs` : `${meta.word} backs`;
    }
    default: return String(value);
  }
};

export const gearModifiers = (run: RunState): Modifiers =>
  modifiersOf({
    weapons: run.weapons, weaponEvolutions: run.weaponEvolutions ?? [],
    growth: growthModifiers(run.growth ?? {}), boardLength: run.board.length,
    blankEvolutionRules: run.blankEvolutionRules,
  });

const ALBUM_TRAIT_META: Record<AttributeName, { icon: IconName; label: string }> = {
  shape: { icon: 'lorc/diamond-hard', label: 'Shape' },
  color: { icon: 'lorc/crystal-shine', label: 'Color' },
  number: { icon: 'lorc/cycle', label: 'Number' },
  shading: { icon: 'lorc/stone-block', label: 'Shading' },
  background: { icon: 'lorc/field', label: 'Background' },
};

export const hasTrickGearChips = (m: Modifiers): boolean =>
  (m.bountyDamage ?? 0) > 0 ||
  (m.albumDamage ?? 0) > 0 ||
  (m.glassDamage ?? 0) > 0 ||
  (m.pendulumDamage ?? 0) > 0 ||
  (m.polarMultPct ?? 0) > 0 ||
  (m.bingoDamage ?? 0) > 0;

export const hasGearChips = (m: Modifiers): boolean => hasTrickGearChips(m);

/** Live per-weapon corner badges rendered directly on Weapon Belt tiles (e.g. Snowball +N, Pendulum ×N, Compactor floor). */
export const buildBeltLiveBadges = (
  run: RunState,
  mods: Modifiers,
): Readonly<Record<string, BeltLiveBadge>> | undefined => {
  const out: Record<string, BeltLiveBadge> = {};
  const effSnowStep = (mods.snowballStep ?? 0) + (run.fightScaling?.snowballStepBonus ?? 0);
  if ((mods.snowballStep ?? 0) > 0 && run.gear.snowball > 0 && effSnowStep > 0) {
    const snowDmg = Math.round(run.gear.snowball * effSnowStep * 100) / 100;
    const snowText = Number.isInteger(snowDmg) ? `${snowDmg}` : snowDmg.toFixed(1).replace(/\.0$/, '');
    out.snowball = {
      text: `+${snowText}`,
      tone: 'cold',
      a11y: `Snowball bonus +${snowText} (${run.gear.snowball} clean ${run.gear.snowball === 1 ? 'match' : 'matches'})`,
    };
  }
  if ((mods.pendulumDamage ?? 0) > 0 && (run.gear.pendulumSwings ?? 0) > 0) {
    out['board-pendulum'] = {
      text: `×${run.gear.pendulumSwings}`,
      tone: 'hot',
      a11y: `Board Pendulum swing ${run.gear.pendulumSwings}`,
    };
  }
  if ((mods.bingoDamage ?? 0) > 0 && (run.gear.bingoCount ?? 0) > 0) {
    out['bingo-card'] = {
      text: `${run.gear.bingoCount}★`,
      tone: 'hot',
      a11y: `Bingo Card ${run.gear.bingoCount} Bingos scored`,
    };
  }
  if ((mods.compactorCrushDamage ?? 0) > 0) {
    const left = Math.max(0, run.board.length - 6);
    out['trash-compactor'] = {
      text: left <= 1 ? 'SLAM' : `${left}`,
      tone: left <= 2 ? 'warn' : 'cold',
      a11y: `Trash Compactor ${left} crushes until Slam Wipe`,
    };
  }
  return Object.keys(out).length > 0 ? out : undefined;
};

const isWeaponEvoActive = (run: RunState, weaponId: string): boolean =>
  Boolean(run.weaponEvolutions?.some(e => e.weaponId === weaponId && e.phase === 'active'));

export const GearChips: React.FC<{
  run: RunState; mods: Modifiers; guardPress?: boolean; noBottomBleed?: boolean; onInspectWeapon?: (weaponId: string) => void;
}> = ({ run, mods: m, guardPress = false, noBottomBleed = false, onInspectWeapon }) => {
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const g = run.gear;
  const glassWindowMs = (m.glassWindowMs ?? 0) > 0 ? (m.glassWindowMs ?? 0) + 1500 * Math.max(0, run.attributes.length - 3) : 0;
  const glassLeft = Math.max(0, Math.ceil((glassWindowMs - (run.elapsedMs - g.glassSinceMs)) / 1000));
  const pages = g.albumPages ?? albumTraits(run.attributes);
  const chipHitSlop = noBottomBleed ? { top: 20, bottom: 0, left: 6, right: 6 } : { top: 10, bottom: 10, left: 6, right: 6 };
  const scaledText = { fontSize: scaleText(11, textScale) };

  const wrap = (
    weaponId: string, testID: string, style: StyleProp<ViewStyle>, children: React.ReactNode,
    opts: { accessibilityLabel?: string; procKey: string; elevated: boolean; dangerPulse?: boolean; peelSign: 1 | -1 }
  ) => {
    const evolved = isWeaponEvoActive(run, weaponId);
    const activeLift = opts.elevated || evolved;
    return (
      <TactileStickerChip
        testID={testID}
        procKey={`${opts.procKey}:${evolved ? 1 : 0}`}
        elevated={activeLift}
        goldSheen={activeLift}
        dangerPulse={opts.dangerPulse}
        peelSign={opts.peelSign}
        onPress={onInspectWeapon ? () => onInspectWeapon(weaponId) : undefined}
        onLongPress={onInspectWeapon ? () => onInspectWeapon(weaponId) : undefined}
        guardPress={guardPress}
        hitSlop={chipHitSlop}
        accessibilityRole={onInspectWeapon ? 'button' : undefined}
        accessibilityLabel={opts.accessibilityLabel}
        style={[style, evolved && st.evolvedChip]}
      >
        <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={999} />
        {children}
      </TactileStickerChip>
    );
  };

  const bountyText = g.bounty ? wantedLabel(g.bounty.attribute, g.bounty.value, colorblind) : '';
  const bountyColorHex = g.bounty?.attribute === 'color' ? cardColorHex(String(g.bounty.value), 'white', colorblind) : INK;
  const collectedNames = pages.filter(a => g.album.includes(a)).map(a => ALBUM_TRAIT_META[a]?.label ?? a);

  return (
    <>
      {(m.bountyDamage ?? 0) > 0 && g.bounty && wrap(
        'bounty-poster', 'run-bounty-chip', [st.chip, st.wanted],
        <>
          <WeaponArtIcon weaponId="bounty-poster" fallbackIcon="delapouite/wanted-reward" size={16} color="#991B1B" />
          {g.bounty.attribute === 'color' && <View testID="run-bounty-color-dot" style={[st.dot, { backgroundColor: bountyColorHex }]} />}
          <Text style={[st.text, st.wantedText, scaledText]} numberOfLines={1}>
            {g.bounty.attribute === 'number' ? `Marked: #${g.bounty.value} · ${g.bounty.left}` : `Marked: ${bountyText} · ${g.bounty.left}`}
          </Text>
        </>,
        { accessibilityLabel: `Wanted Marks: ${bountyText}, ${g.bounty.left} left`, procKey: `${g.bounty.attribute}:${g.bounty.value}:${g.bounty.left}`, elevated: g.bounty.left <= 1, peelSign: -1 }
      )}
      {(m.albumDamage ?? 0) > 0 && wrap(
        'collectors-album', 'run-album-chip', st.chip,
        <>
          <WeaponArtIcon weaponId="collectors-album" fallbackIcon="delapouite/post-stamp" size={16} color={INK} />
          {pages.map(a => (
            <AlbumPageStamp key={a} trait={a} done={g.album.includes(a)} icon={ALBUM_TRAIT_META[a]?.icon ?? 'lorc/diamond-hard'} label={ALBUM_TRAIT_META[a]?.label ?? a} />
          ))}
        </>,
        { accessibilityLabel: `Collector's Album: ${g.album.length} of ${pages.length} traits filled${collectedNames.length > 0 ? ` (${collectedNames.join(', ')})` : ''}`, procKey: `alb:${g.album.length}:${g.album.join(',')}`, elevated: g.album.length > 0, peelSign: -1 }
      )}
      {(m.glassDamage ?? 0) > 0 && wrap(
        'glass-sword', 'run-glass-chip', [st.chip, g.glassBroken ? st.broken : glassLeft <= 2 ? st.danger : st.glass],
        <>
          <WeaponArtIcon weaponId="glass-sword" fallbackIcon="lorc/shard-sword" size={16} color={g.glassBroken ? '#6B7280' : INK} style={g.glassBroken ? st.brokenIcon : undefined} />
          <Text style={[st.text, scaledText, g.glassBroken && st.brokenText]} numberOfLines={1}>
            {g.glassBroken ? ((g.glassReforgeStreak ?? 0) > 0 ? `Broken ${g.glassReforgeStreak}/3` : 'Broken') : `+${Math.round(m.glassDamage ?? 0)} · ${glassLeft}s`}
          </Text>
        </>,
        {
          accessibilityLabel: g.glassBroken
            ? `Glass Sword shattered${(g.glassReforgeStreak ?? 0) > 0 ? `, reforge ${g.glassReforgeStreak} of 3` : ''}`
            : `Glass Sword +${Math.round(m.glassDamage ?? 0)} damage, ${glassLeft} seconds left`,
          procKey: `gl:${g.glassBroken ? 1 : 0}:${g.glassReforgeStreak ?? 0}:${g.glassSinceMs}`,
          elevated: !g.glassBroken,
          dangerPulse: !g.glassBroken && glassLeft <= 2,
          peelSign: 1,
        }
      )}
      {(m.pendulumDamage ?? 0) > 0 && wrap(
        'board-pendulum', 'run-pendulum-chip', [st.chip, st.glass],
        <>
          <WeaponArtIcon weaponId="board-pendulum" fallbackIcon="delapouite/pendulum-swing" size={16} color={INK} />
          <Text style={[st.text, scaledText]} numberOfLines={1}>
            {g.pendulumSide ? `Next: ${g.pendulumSide === 'top' ? 'Top' : 'Bottom'} · ×${g.pendulumSwings ?? 0}` : 'Top or Bottom'}
          </Text>
        </>,
        {
          accessibilityLabel: g.pendulumSide ? `Board Pendulum target ${g.pendulumSide} half, swing ${g.pendulumSwings ?? 0}` : 'Board Pendulum ready on either half',
          procKey: `pend:${g.pendulumSide ?? 'any'}:${g.pendulumSwings ?? 0}`,
          elevated: (g.pendulumSwings ?? 0) >= 2,
          peelSign: -1,
        }
      )}
      {(m.bingoDamage ?? 0) > 0 && ((g.bingoStamps?.length ?? 0) > 0 || (g.bingoCount ?? 0) > 0) && wrap(
        'bingo-card', 'run-bingo-chip', [st.chip, st.wanted],
        <>
          <WeaponArtIcon weaponId="bingo-card" fallbackIcon="delapouite/bingo" size={16} color="#991B1B" />
          <Text style={[st.text, st.wantedText, scaledText]} numberOfLines={1}>
            {`Stamps: ${g.bingoStamps?.length ?? 0}${(g.bingoCount ?? 0) > 0 ? ` · ${g.bingoCount} BINGO` : ''}`}
          </Text>
        </>,
        {
          accessibilityLabel: `Bingo Card: ${g.bingoStamps?.length ?? 0} stamped spots, ${g.bingoCount ?? 0} Bingos scored`,
          procKey: `bingo:${g.bingoStamps?.length ?? 0}:${g.bingoCount ?? 0}`,
          elevated: (g.bingoStamps?.length ?? 0) >= 2,
          peelSign: 1,
        }
      )}
      {(m.polarMultPct ?? 0) > 0 && ((g.lastMatchColors?.length ?? 0) === 1 || (g.lastMatchShapes?.length ?? 0) === 1) && wrap(
        'polar-opposites', 'run-polar-chip', [st.chip, st.glass],
        <>
          <WeaponArtIcon weaponId="polar-opposites" fallbackIcon="delapouite/polar-star" size={16} color={INK} />
          <Text style={[st.text, scaledText]} numberOfLines={1}>
            {`Dodge: ${[
              g.lastMatchColors?.length === 1 ? wantedLabel('color', g.lastMatchColors[0], colorblind) : null,
              g.lastMatchShapes?.length === 1 ? wantedLabel('shape', g.lastMatchShapes[0], colorblind) : null,
            ].filter(Boolean).join(' / ')}`}
          </Text>
        </>,
        {
          accessibilityLabel: 'Polar Opposites: avoid your last color or shape for double damage',
          procKey: `polar:${(g.lastMatchColors ?? []).join(',')}:${(g.lastMatchShapes ?? []).join(',')}`,
          elevated: true,
          peelSign: -1,
        }
      )}
    </>
  );
};

const st = StyleSheet.create({
  chip: { ...ROW, position: 'relative', gap: 3.5, minHeight: 23, maxWidth: '100%', backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.4, borderBottomWidth: 2.2, borderColor: PAPER.borderWarm, borderBottomColor: PAPER.kraftRim, paddingHorizontal: 7, paddingVertical: 1.5, overflow: 'hidden', ...PAPER_SHADOW.sm },
  evolvedChip: { borderColor: PAPER.goldEdge, borderBottomColor: PAPER.goldDark, ...PAPER_SHADOW.md },
  foilShimmer: { position: 'absolute', top: -10, bottom: -10, left: 0, width: 24, backgroundColor: 'rgba(255, 250, 224, 0.55)' },
  foilShimmerGold: { backgroundColor: 'rgba(255, 228, 128, 0.72)' },
  text: { ...TABULAR, flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  wanted: { backgroundColor: '#FCE6E4', borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  wantedText: { color: '#7F1D1D' },
  glass: { backgroundColor: '#E4F3FA', borderColor: '#76ACC9', borderBottomColor: '#528AA8' },
  danger: { backgroundColor: '#FADAD7', borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  broken: { backgroundColor: PAPER.creamMuted, borderColor: '#B5A894', borderBottomColor: '#91836F' },
  brokenIcon: { opacity: 0.45 },
  brokenText: { color: '#6B6258', textDecorationLine: 'line-through' },
  dot: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 1, borderColor: INK },
  page: { ...ROW, gap: 1, borderRadius: 4, borderWidth: 1, borderColor: '#A8967B', borderStyle: 'dashed', paddingHorizontal: 3, paddingVertical: 1 },
  pageDone: { backgroundColor: '#D2EFE3', borderColor: PAPER.teal, borderStyle: 'solid' },
  pageCheck: { fontSize: 11, lineHeight: 12, fontWeight: '900', color: PAPER.tealDark },
});
