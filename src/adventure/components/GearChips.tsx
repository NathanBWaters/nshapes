/**
 * Live trackers for the trick weapons (engine/gear.ts) in the fight HUD:
 * what is wanted, how big the Snowball is, which Album pages are filled, and
 * whether the Glass Sword is still in one piece. Weapons whose state is on the
 * cards themselves (Magnet's mark, twins, the wild card, fog) need no chip.
 *
 * Also provides `TactileStickerChip`, a zero-layout-thrash GPU-composited
 * die-cut sticker peel/pop squash-and-stretch + 1-shot gold foil sheen wrapper
 * shared across weapon (`GearChips`) and passive (`PassiveChips`) HUD chips.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityRole,
  type AccessibilityState,
  type Insets,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { cardBgPatternMeta, cardColorCode, cardColorHex, cardColorLabel, useColorblind } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import {
  BTN_PRESS,
  EASE,
  MS,
  PHASE,
  SCALE,
  SPRING,
  SQUASH_TIER,
  STAYS,
  reducedMs,
  volumeScale,
} from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName, Shape } from '@/types';
import type { RunState } from '../types';
import type { Modifiers } from '../rules/types';
import { growthModifiers } from '../data/weaponGrowth';
import { modifiersOf } from '../engine/sources';
import { albumTraits } from '../engine/gear';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const INK = COLORS.slateCharcoal;

export interface TactileStickerChipProps {
  testID?: string;
  style?: StyleProp<ViewStyle>;
  /** Key whose change (post-mount) fires a 1-shot die-cut sticker peel-pop + foil shimmer sweep. */
  procKey?: string | number;
  /** Subtle tactile lift + gold foil border/shimmer emphasis when active/evolved/hot. */
  elevated?: boolean;
  /** Render the 1-shot diagonal gold foil shimmer gleam across the sticker when `procKey` updates. */
  goldSheen?: boolean;
  /** Alternates tiny peel angle (`±2.2°`) so adjacent stickers never twin. */
  peelSign?: 1 | -1;
  /** Base resting opacity (e.g. dimmed idle passive chip). Defaults to `1`. */
  baseOpacity?: number;
  /** Optional tap / long-press handlers (matches legacy HUD chip press/guardPress semantics). */
  onPress?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  hitSlop?: Insets;
  disabled?: boolean;
  guardPress?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  children: React.ReactNode;
}

/**
 * Die-cut papercraft sticker wrapper for live NB3 weapon & passive HUD chips:
 * - Instant tactile cardstock press squash (`BTN_PRESS.pressInMs` + `SQUASH_TIER.ui`) & `SPRING.snappy` rebound
 * - Event-driven 1-shot sticker peel/pop squash-and-stretch (`volumeScale` + `SPRING.lively`) on proc/trigger
 * - Subtle 1-shot diagonal gold foil shimmer sweep on active/evolved/hot procs (zero infinite loops!)
 * - Strict reduced-motion fallback: zero travel/tilt/squash, crisp opacity pulse (`STAYS`)
 */
export const TactileStickerChip: React.FC<TactileStickerChipProps> = ({
  testID,
  style,
  procKey,
  elevated = false,
  goldSheen = false,
  peelSign = 1,
  baseOpacity = 1,
  onPress,
  onLongPress,
  delayLongPress = 250,
  hitSlop,
  disabled = false,
  guardPress = false,
  accessibilityRole,
  accessibilityLabel,
  accessibilityState,
  children,
}) => {
  const reducedMotion = useReducedMotion();
  const prevProcKeyRef = useRef(procKey);

  const pressed = useSharedValue(0);
  const procY = useSharedValue(0);
  const procScaleY = useSharedValue(1);
  const procRot = useSharedValue(0);
  const procFade = useSharedValue(1);
  const shimmerX = useSharedValue(-64);
  const shimmerO = useSharedValue(0);

  // Trigger crisp 1-shot sticker peel-pop + optional gold foil gleam whenever `procKey` changes post-mount
  useEffect(() => {
    if (procKey === undefined || procKey === prevProcKeyRef.current) {
      prevProcKeyRef.current = procKey;
      return;
    }
    prevProcKeyRef.current = procKey;

    cancelAnimation(procY);
    cancelAnimation(procScaleY);
    cancelAnimation(procRot);
    cancelAnimation(procFade);
    cancelAnimation(shimmerX);
    cancelAnimation(shimmerO);

    if (reducedMotion) {
      procY.value = 0;
      procScaleY.value = 1;
      procRot.value = 0;
      shimmerO.value = 0;
      const dur = reducedMs(MS.feedback);
      procFade.value = withSequence(
        withTiming(0.72, { duration: dur, easing: EASE.ui, ...STAYS }),
        withTiming(1, { duration: dur, easing: EASE.ui, ...STAYS })
      );
      return;
    }

    const peakY = elevated ? -3.5 : -2.5;
    const peakStretch = elevated ? SCALE.pop : 1.06;
    const tiltDeg = peelSign * (elevated ? 2.4 : 1.7);

    procY.value = withSequence(
      withTiming(peakY, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }),
      withSpring(0, SPRING.lively)
    );
    procScaleY.value = withSequence(
      withTiming(peakStretch, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }),
      withTiming(SQUASH_TIER.ui.squashY, { duration: PHASE.uiGatherMs, easing: EASE.ui }),
      withSpring(1, SPRING.lively)
    );
    procRot.value = withSequence(
      withTiming(tiltDeg, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }),
      withSpring(0, SPRING.lively)
    );

    if (goldSheen || elevated) {
      shimmerX.value = -56;
      shimmerX.value = withTiming(148, { duration: MS.move, easing: EASE.enterSoft });
      shimmerO.value = withSequence(
        withTiming(goldSheen ? 0.62 : 0.42, { duration: BTN_PRESS.pressInMs, easing: EASE.ui }),
        withTiming(0, { duration: MS.move - BTN_PRESS.pressInMs, easing: EASE.enterSoft })
      );
    }
  }, [procKey, elevated, goldSheen, peelSign, reducedMotion, procY, procScaleY, procRot, procFade, shimmerX, shimmerO]);

  useEffect(() => {
    return () => {
      cancelAnimation(pressed);
      cancelAnimation(procY);
      cancelAnimation(procScaleY);
      cancelAnimation(procRot);
      cancelAnimation(procFade);
      cancelAnimation(shimmerX);
      cancelAnimation(shimmerO);
    };
  }, [pressed, procY, procScaleY, procRot, procFade, shimmerX, shimmerO]);

  const interactive = Boolean(onPress || onLongPress) && !disabled;

  const handlePressIn = useCallback(() => {
    if (!interactive || guardPress) return;
    cancelAnimation(pressed);
    pressed.value = withTiming(1, {
      duration: BTN_PRESS.pressInMs,
      easing: EASE.ui,
      ...(reducedMotion ? STAYS : {}),
    });
  }, [interactive, guardPress, pressed, reducedMotion]);

  const handlePressOut = useCallback(() => {
    if (!interactive || guardPress) return;
    cancelAnimation(pressed);
    if (reducedMotion) {
      pressed.value = withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS });
    } else {
      pressed.value = withSpring(0, SPRING.snappy);
    }
  }, [interactive, guardPress, pressed, reducedMotion]);

  const chipAnimStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      const pressAlpha = 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity);
      return {
        opacity: baseOpacity * procFade.value * pressAlpha,
        transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }, { rotate: '0deg' }],
      };
    }
    const vol = volumeScale(procScaleY.value, SQUASH_TIER.ui.conserve);
    const pressScaleY = 1 - pressed.value * (1 - SQUASH_TIER.ui.squashY);
    const pressScaleX = 1 + pressed.value * (SQUASH_TIER.ui.stretchY - 1);
    const liftY = elevated ? -1 : 0;
    return {
      opacity: baseOpacity,
      transform: [
        { translateY: liftY + procY.value + pressed.value * BTN_PRESS.smallTranslateY },
        { scaleX: vol.scaleX * pressScaleX },
        { scaleY: vol.scaleY * pressScaleY },
        { rotate: `${procRot.value}deg` },
      ],
    };
  });

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: shimmerO.value,
    transform: [{ translateX: shimmerX.value }, { rotate: '22deg' }],
  }));

  const inner = (
    <>
      {children}
      {!reducedMotion && (
        <Animated.View
          pointerEvents="none"
          style={[st.foilShimmer, goldSheen && st.foilShimmerGold, shimmerStyle]}
        />
      )}
    </>
  );

  if (interactive) {
    return (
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
    );
  }

  return (
    <Animated.View
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      style={[style, chipAnimStyle]}
    >
      {inner}
    </Animated.View>
  );
};

/** Small die-cut stamp badge inside Collector's Album that pops joyfully when newly stamped. */
const AlbumPageStamp: React.FC<{
  trait: AttributeName;
  done: boolean;
  icon: IconName;
  label: string;
}> = ({ trait, done, icon, label }) => {
  const reducedMotion = useReducedMotion();
  const prevDoneRef = useRef(done);
  const scale = useSharedValue(1);

  useEffect(() => {
    if (done && !prevDoneRef.current && !reducedMotion) {
      cancelAnimation(scale);
      scale.value = withSequence(
        withTiming(SCALE.reward, { duration: BTN_PRESS.pressInMs, easing: EASE.pop }),
        withSpring(1, SPRING.playful)
      );
    }
    prevDoneRef.current = done;
    return () => cancelAnimation(scale);
  }, [done, reducedMotion, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      testID={`album-page-${trait}`}
      accessibilityLabel={`${label}${done ? ' collected' : ''}`}
      style={[st.page, done && st.pageDone, animStyle]}
    >
      <Icon name={icon} size={11} color={done ? INK : '#6B7280'} noShadow />
      {done && <Text style={st.pageCheck}>✓</Text>}
    </Animated.View>
  );
};

/** "pink", "circles", "2s", "striped" (or Colorblind "orange (O)", "blue (B)", "pink (P)", "mist (M) backs"): the wanted value in player words. */
export const wantedLabel = (
  attribute: AttributeName,
  value: string | number,
  colorblind = false
): string => {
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
    weapons: run.weapons,
    weaponEvolutions: run.weaponEvolutions ?? [],
    growth: growthModifiers(run.growth ?? {}),
    boardLength: run.board.length,
    blankEvolutionRules: run.blankEvolutionRules,
  });

/** Readable trait icons & names for Collector's Album replacing opaque [Shp][Col][Num][Shd]. */
const ALBUM_TRAIT_META: Record<AttributeName, { icon: IconName; label: string }> = {
  shape: { icon: 'lorc/diamond-hard', label: 'Shape' },
  color: { icon: 'lorc/crystal-shine', label: 'Color' },
  number: { icon: 'lorc/cycle', label: 'Number' },
  shading: { icon: 'lorc/stone-block', label: 'Shading' },
  background: { icon: 'lorc/field', label: 'Background' },
};

/** Whether any trick weapon has a chip to show right now. */
export const hasTrickGearChips = (m: Modifiers): boolean =>
  (m.bountyDamage ?? 0) > 0 ||
  (m.snowballStep ?? 0) > 0 ||
  (m.albumDamage ?? 0) > 0 ||
  (m.glassDamage ?? 0) > 0;

/** Whether any live gear tracker chip is active right now. */
export const hasGearChips = (m: Modifiers): boolean => hasTrickGearChips(m);

const isWeaponEvoActive = (run: RunState, weaponId: string): boolean =>
  Boolean(run.weaponEvolutions?.some(e => e.weaponId === weaponId && e.phase === 'active'));

export const GearChips: React.FC<{
  run: RunState;
  mods: Modifiers;
  /** Require long-press during active Parry wind-up or card selection on mobile portrait */
  guardPress?: boolean;
  /** Keep hitSlop.bottom = 0 on portrait so chips never bleed into row-0 cards */
  noBottomBleed?: boolean;
  onInspectWeapon?: (weaponId: string) => void;
}> = ({ run, mods: m, guardPress = false, noBottomBleed = false, onInspectWeapon }) => {
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const g = run.gear;
  const glassWindowMs = (m.glassWindowMs ?? 0) > 0
    ? (m.glassWindowMs ?? 0) + 1500 * Math.max(0, run.attributes.length - 3)
    : 0;
  const glassLeft = Math.max(0, Math.ceil((glassWindowMs - (run.elapsedMs - g.glassSinceMs)) / 1000));
  const pages = g.albumPages ?? albumTraits(run.attributes);
  const chipHitSlop = noBottomBleed
    ? { top: 20, bottom: 0, left: 6, right: 6 }
    : { top: 10, bottom: 10, left: 6, right: 6 };
  const scaledText = { fontSize: scaleText(11, textScale) };

  const wrap = (
    weaponId: string,
    testID: string,
    style: StyleProp<ViewStyle>,
    children: React.ReactNode,
    opts: {
      accessibilityLabel?: string;
      procKey: string;
      elevated: boolean;
      peelSign: 1 | -1;
    }
  ) => {
    const evolved = isWeaponEvoActive(run, weaponId);
    const activeLift = opts.elevated || evolved;
    return (
      <TactileStickerChip
        testID={testID}
        procKey={`${opts.procKey}:${evolved ? 1 : 0}`}
        elevated={activeLift}
        goldSheen={evolved || opts.elevated}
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
        'bounty-poster',
        'run-bounty-chip',
        [st.chip, st.wanted],
        <>
          <WeaponArtIcon weaponId="bounty-poster" fallbackIcon="delapouite/wanted-reward" size={16} color="#991B1B" />
          {g.bounty.attribute === 'color' && (
            <View testID="run-bounty-color-dot" style={[st.dot, { backgroundColor: bountyColorHex }]} />
          )}
          <Text style={[st.text, st.wantedText, scaledText]} numberOfLines={1}>
            {g.bounty.attribute === 'number'
              ? `Marked: #${g.bounty.value} · ${g.bounty.left}`
              : `Marked: ${bountyText} · ${g.bounty.left}`}
          </Text>
        </>,
        {
          accessibilityLabel: `Wanted Marks: ${bountyText}, ${g.bounty.left} left`,
          procKey: `${g.bounty.attribute}:${g.bounty.value}:${g.bounty.left}`,
          elevated: g.bounty.left <= 1,
          peelSign: -1,
        }
      )}
      {(m.snowballStep ?? 0) > 0 && (() => {
        const effSnowStep = (m.snowballStep ?? 0) + (run.fightScaling?.snowballStepBonus ?? 0);
        const snowDmg = Math.round(g.snowball * effSnowStep * 100) / 100;
        const snowText = Number.isInteger(snowDmg) ? `${snowDmg}` : snowDmg.toFixed(1).replace(/\.0$/, '');
        return wrap(
          'snowball',
          'run-snowball-chip',
          [st.chip, g.snowball > 0 && st.cold],
          <>
            <WeaponArtIcon weaponId="snowball" fallbackIcon="lorc/snowman" size={16} color={INK} />
            <Text style={[st.text, scaledText]} numberOfLines={1}>+{snowText}</Text>
          </>,
          {
            accessibilityLabel: `Snowball bonus +${snowText} (${g.snowball} clean ${g.snowball === 1 ? 'match' : 'matches'})`,
            procKey: `sb:${g.snowball}`,
            elevated: g.snowball > 0,
            peelSign: 1,
          }
        );
      })()}
      {(m.albumDamage ?? 0) > 0 && wrap(
        'collectors-album',
        'run-album-chip',
        st.chip,
        <>
          <WeaponArtIcon weaponId="collectors-album" fallbackIcon="delapouite/post-stamp" size={16} color={INK} />
          {pages.map(a => {
            const meta = ALBUM_TRAIT_META[a];
            const done = g.album.includes(a);
            return (
              <AlbumPageStamp
                key={a}
                trait={a}
                done={done}
                icon={meta?.icon ?? 'lorc/diamond-hard'}
                label={meta?.label ?? a}
              />
            );
          })}
        </>,
        {
          accessibilityLabel: `Collector's Album: ${g.album.length} of ${pages.length} traits filled${collectedNames.length > 0 ? ` (${collectedNames.join(', ')})` : ''}`,
          procKey: `alb:${g.album.length}:${g.album.join(',')}`,
          elevated: g.album.length > 0,
          peelSign: -1,
        }
      )}
      {(m.glassDamage ?? 0) > 0 && wrap(
        'glass-sword',
        'run-glass-chip',
        [st.chip, g.glassBroken ? st.broken : glassLeft <= 2 ? st.danger : st.glass],
        <>
          <WeaponArtIcon
            weaponId="glass-sword"
            fallbackIcon="lorc/shard-sword"
            size={16}
            color={g.glassBroken ? '#6B7280' : INK}
            style={g.glassBroken ? st.brokenIcon : undefined}
          />
          <Text style={[st.text, scaledText, g.glassBroken && st.brokenText]} numberOfLines={1}>
            {g.glassBroken
              ? ((g.glassReforgeStreak ?? 0) > 0 ? `Broken ${g.glassReforgeStreak}/3` : 'Broken')
              : `+${Math.round(m.glassDamage ?? 0)} · ${glassLeft}s`}
          </Text>
        </>,
        {
          accessibilityLabel: g.glassBroken
            ? `Glass Sword shattered${(g.glassReforgeStreak ?? 0) > 0 ? `, reforge ${g.glassReforgeStreak} of 3` : ''}`
            : `Glass Sword +${Math.round(m.glassDamage ?? 0)} damage, ${glassLeft} seconds left`,
          procKey: `gl:${g.glassBroken ? 1 : 0}:${g.glassReforgeStreak ?? 0}:${g.glassSinceMs}`,
          elevated: !g.glassBroken,
          peelSign: 1,
        }
      )}
    </>
  );
};

const NOOP_CHIP_PRESS = () => {};

const st = StyleSheet.create({
  chip: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    minHeight: 23,
    maxWidth: '100%',
    backgroundColor: PAPER.cream,
    borderRadius: 999,
    borderWidth: 1.4,
    borderBottomWidth: 2.2,
    borderColor: PAPER.borderWarm,
    borderBottomColor: PAPER.kraftRim,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  evolvedChip: {
    borderColor: PAPER.goldEdge,
    borderBottomColor: PAPER.goldDark,
    ...PAPER_SHADOW.md,
  },
  foilShimmer: {
    position: 'absolute',
    top: -10,
    bottom: -10,
    left: 0,
    width: 24,
    backgroundColor: 'rgba(255, 250, 224, 0.55)',
  },
  foilShimmerGold: {
    backgroundColor: 'rgba(255, 228, 128, 0.72)',
  },
  text: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
  wanted: { backgroundColor: '#FCE6E4', borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  wantedText: { color: '#7F1D1D' },
  cold: { backgroundColor: '#E1EFFA', borderColor: '#7AA7CC', borderBottomColor: '#5685AD' },
  glass: { backgroundColor: '#E4F3FA', borderColor: '#76ACC9', borderBottomColor: '#528AA8' },
  danger: { backgroundColor: '#FADAD7', borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  broken: { backgroundColor: PAPER.creamMuted, borderColor: '#B5A894', borderBottomColor: '#91836F' },
  brokenIcon: { opacity: 0.45 },
  brokenText: { color: '#6B6258', textDecorationLine: 'line-through' },
  dot: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 1, borderColor: INK },
  page: { flexDirection: 'row', alignItems: 'center', gap: 1, borderRadius: 4, borderWidth: 1, borderColor: '#A8967B', borderStyle: 'dashed', paddingHorizontal: 3, paddingVertical: 1 },
  pageDone: { backgroundColor: '#D2EFE3', borderColor: PAPER.teal, borderStyle: 'solid' },
  pageCheck: { fontSize: 11, lineHeight: 12, fontWeight: '900', color: PAPER.tealDark },
});
