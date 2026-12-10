import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { CraftIcon, PaperTextureLayer } from '@/components/papercraft';
import { PassiveArtIcon } from '@/components/papercraft/nb3IconAssets';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { EASE, MS, SCALE } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { formatMultiplier } from '@/utils/bigNumber';
import { comboWindowFor, DEFAULT_COMBO_WINDOW_MS, getPassive, getScalingPassive } from '../data/passives';
import { passiveTuningOf } from '../engine/run';
import { beatPocketForValues, hareMaxHarmonyOf, patientWindowMsForMods } from '../engine/passives';
import type { PassiveId, RunState } from '../types';
import { TactileStickerChip, gearModifiers } from './GearChips';
import { INK } from './ui';

export const NOOP = () => {};

/** Compute >= 44x44px touch target hitSlop; portrait lower-rail uses bottom: 0 to protect row-0 cards. */
export const hitSlopFor = (w: number, h: number, noBottomBleed = false) => {
  const dx = Math.max(0, Math.ceil((44 - w) / 2));
  const needY = Math.max(0, 44 - h);
  if (noBottomBleed) return { top: needY, bottom: 0, left: dx, right: dx };
  const dy = Math.ceil(needY / 2);
  return { top: dy, bottom: dy, left: dx, right: dx };
};

/** Live tuned Combo window matching engine `comboWindowMs`. */
export const comboWindowMs = (run: RunState): number =>
  Math.max(
    2500,
    comboWindowFor(
      run.passives.includes('combo') ? passiveTuningOf(run, 'combo.windowMs') : DEFAULT_COMBO_WINDOW_MS,
      run.attributes.length
    )
  );

/** Unified live Patience window matching engine `patientWindowMs` (5000ms base, floor 2500ms). */
export const patientWindowMsOf = (run: RunState): number =>
  patientWindowMsForMods(gearModifiers(run).passiveTuning, run.attributes.length);

/** March Hare trait-scaled `[minMs, maxMs]` Beat Pocket window matching engine `beatPocketFor`. */
export const beatPocketWindowOf = (run: RunState): { minMs: number; maxMs: number } =>
  beatPocketForValues(
    passiveTuningOf(run, 'beat.minMs') || 2200,
    passiveTuningOf(run, 'beat.maxMs') || 4400,
    run.attributes.length,
    run.scalingPassive === 'hare_fermata_overture' ? 0.25 : 0
  );

/** Monkey (`third_card_crown`) live effective tap weights matching engine `evaluateNewPassivesOnSet`. */
export const monkeyTapWeightsOf = (run: RunState): { earlyW: number; thirdW: number } => {
  const earlyW = Math.max(0, Math.min(1.5, passiveTuningOf(run, 'monkey.earlyMult') || 0.5));
  const hasGlassMonkey =
    passiveTuningOf(run, 'glass.lockOneHp') > 0 && passiveTuningOf(run, 'glass.monkey') > 0;
  const thirdW = Math.max(
    1,
    (passiveTuningOf(run, 'monkey.thirdMult') || 3.0) + (hasGlassMonkey ? 1.5 : 0)
  );
  return {
    earlyW: Math.round(earlyW * 100) / 100,
    thirdW: Math.round(thirdW * 100) / 100,
  };
};

/** Compact fraction/number formatter without trailing `×` (e.g. `0.25 -> '¼'`, `0.5 -> '½'`, `0.75 -> '¾'`, `3.5 -> '3.5'`). */
export const formatMonkeyWeightFraction = (weight: number): string => {
  if (Math.abs(weight - 0.25) < 0.005) return '¼';
  if (Math.abs(weight - 0.5) < 0.005) return '½';
  if (Math.abs(weight - 0.75) < 0.005) return '¾';
  const rounded = Math.round(weight * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`;
};

/** Card-pill tap-order multiplier label (e.g. `'½×'`, `'¼×'`, `'¾×'`, `'3×'`, `'4.5×'`). */
export const formatMonkeyTapMult = (weight: number): string =>
  `${formatMonkeyWeightFraction(weight)}×`;

const fmtPlainMult = (mult: number): string => {
  const rounded = Math.round(mult * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`;
};

const plainMonkeyWord = (weight: number): string => {
  if (Math.abs(weight - 0.25) < 0.005) return 'a quarter (0.25×)';
  if (Math.abs(weight - 0.5) < 0.005) return 'half (0.5×)';
  if (Math.abs(weight - 0.75) < 0.005) return 'three-quarters (0.75×)';
  if (Math.abs(weight - 3) < 0.005) return 'triple (3×)';
  return `${fmtPlainMult(weight)}×`;
};

type PassiveChipTone = 'default' | 'lit' | 'hot' | 'safe' | 'warn' | 'danger';

/**
 * Crafty Platypus live `Shell Game` HUD chip:
 * Shows active face-down `SHELLS: N` count plus a live `CHAIN ×1.3` / `×1.6` badge
 * that transitions from plum to gold as consecutive face-down matches climb.
 */
export const ShellChip: React.FC<{
  run: RunState;
  guardPress?: boolean;
  noBottomBleed?: boolean;
  onPress?: () => void;
}> = ({ run, guardPress = false, noBottomBleed = false, onPress }) => {
  const textScale = useTextScale();
  const def = getPassive('three_shell_finale');
  const veiledCount = run.board.filter(c => !c.isDud && c.veiled).length;
  const previewCount = run.board.filter(
    c => !c.isDud && !c.veiled && c.veiledFlashUntilMs !== undefined
  ).length;
  const chain = run.passive.platypusBlindChain ?? 0;
  const hasGlassPlatypus =
    passiveTuningOf(run, 'glass.lockOneHp') > 0 && passiveTuningOf(run, 'glass.octopus') > 0;
  const step = Math.max(
    0.05,
    (passiveTuningOf(run, 'mimic.blindChainStep') || 0.3) + (hasGlassPlatypus ? 0.3 : 0)
  );
  const firstMult = Math.round((1 + step) * 100) / 100;
  const liveChainMult = chain > 0 ? Math.round((1 + step * chain) * 100) / 100 : 0;
  const nextMult = Math.round((1 + step * (chain + 1)) * 100) / 100;
  const stepPct = Math.round(step * 100);

  const shellLabel =
    veiledCount === 0 && previewCount > 0
      ? `SHELLS: 0 · ${previewCount} FLASH`
      : `SHELLS: ${veiledCount}`;
  const chainLabel = chain > 0 ? `CHAIN ×${fmtPlainMult(liveChainMult)}` : null;

  const chipToneStyle =
    chain >= 3
      ? st.shellChainGold
      : chain === 2
        ? st.shellChainPlumGold
        : chain === 1
          ? st.shellChainPlum
          : veiledCount > 0
            ? st.shellVeiledTone
            : previewCount > 0
              ? st.passiveToneLit
              : null;
  const iconColor = chain >= 3 ? '#78350F' : chain >= 1 || veiledCount > 0 ? '#581C87' : INK;
  const lit = chain > 0 || veiledCount > 0 || previewCount > 0;

  return (
    <TactileStickerChip
      testID="run-passive-three_shell_finale"
      procKey={`shell:${veiledCount}:${chain}:${previewCount}`}
      elevated={chain > 0}
      goldSheen={chain >= 2}
      peelSign={-1}
      baseOpacity={lit ? 1 : 0.88}
      onPress={onPress}
      onLongPress={onPress}
      guardPress={guardPress}
      hitSlop={hitSlopFor(92, 22, noBottomBleed)}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ expanded: true }}
      accessibilityLabel={`Shell Game: ${veiledCount} face-down shell${veiledCount === 1 ? '' : 's'}${
        chain > 0
          ? `, blind chain ×${fmtPlainMult(liveChainMult)} (next ×${fmtPlainMult(nextMult)})`
          : `, next face-down match ×${fmtPlainMult(firstMult)}`
      }. Matching a face-down card gives ×${fmtPlainMult(firstMult)} damage and +${stepPct}% per consecutive face-down match.`}
      style={[st.stat, chipToneStyle]}
    >
      <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={999} />
      <PassiveArtIcon passiveId="three_shell_finale" fallbackIcon={def.icon} size={17} color={iconColor} />
      <Text
        style={[st.statText, { fontSize: scaleText(11, textScale), color: iconColor }]}
        numberOfLines={1}
      >
        {shellLabel}
      </Text>
      {chainLabel && (
        <View
          testID="run-shell-chain-badge"
          style={[
            st.shellChainBadge,
            chain >= 3
              ? st.shellChainBadgeGold
              : chain === 2
                ? st.shellChainBadgeWarm
                : st.shellChainBadgePlum,
          ]}
        >
          <Text
            style={[
              st.shellChainBadgeText,
              { fontSize: scaleText(10, textScale) },
              chain >= 3 && st.shellChainBadgeTextGold,
            ]}
            numberOfLines={1}
          >
            {chainLabel}
          </Text>
        </View>
      )}
    </TactileStickerChip>
  );
};

/**
 * Monkey live `Third-Card Crown` HUD chip:
 * Compact pill displaying dynamic `½ · ½ · 3×` tap-order weights (reflecting skill-tree
 * and Glass Crown tuning) with Mom-readable tooltip copy.
 */
export const MonkeyCrownChip: React.FC<{
  run: RunState;
  guardPress?: boolean;
  noBottomBleed?: boolean;
  onPress?: () => void;
}> = ({ run, guardPress = false, noBottomBleed = false, onPress }) => {
  const textScale = useTextScale();
  const { earlyW, thirdW } = monkeyTapWeightsOf(run);
  const earlyStr = formatMonkeyWeightFraction(earlyW);
  const thirdStr = formatMonkeyTapMult(thirdW);

  return (
    <TactileStickerChip
      testID="run-passive-third_card_crown"
      procKey={`crown:${earlyW}:${thirdW}:${run.setsThisWave}`}
      elevated
      goldSheen
      peelSign={1}
      onPress={onPress}
      onLongPress={onPress}
      guardPress={guardPress}
      hitSlop={hitSlopFor(84, 22, noBottomBleed)}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ expanded: true }}
      accessibilityLabel={`Third-Card Crown: ${earlyStr} · ${earlyStr} · ${thirdStr}. Your 1st and 2nd selected cards are worth ${plainMonkeyWord(earlyW)}, and your 3rd selected card is worth ${plainMonkeyWord(thirdW)}.`}
      style={[st.stat, st.monkeyCrownTone]}
    >
      <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={999} />
      <PassiveArtIcon passiveId="third_card_crown" fallbackIcon="lorc/crown" size={17} color="#78350F" />
      <Text
        style={[st.statText, { fontSize: scaleText(11, textScale), color: '#78350F' }]}
        numberOfLines={1}
      >
        {`${earlyStr} · ${earlyStr} · `}
        <Text style={st.monkeyCrownThirdText}>{thirdStr}</Text>
      </Text>
    </TactileStickerChip>
  );
};

/**
 * March Hare live pulsing Beat Pocket meter (`RUSH / ON BEAT / DRAG` + Harmony 0–5).
 * Driven strictly off `run.passive.hareBeatElapsedMs` with GPU-composited pulse gated on `useAppActive()`.
 */
export const HareBeatChip: React.FC<{
  run: RunState;
  active: boolean;
  effects: boolean;
  guardPress?: boolean;
  noBottomBleed?: boolean;
  onPress?: () => void;
}> = ({ run, active, effects, guardPress = false, noBottomBleed = false, onPress }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const def = getPassive('four_four_pocket');
  const p = run.passive;
  const { minMs, maxMs } = beatPocketWindowOf(run);
  const elapsed = p.hareBeatElapsedMs;
  const maxStacks = hareMaxHarmonyOf(run);
  const isWaveOpener = run.setsThisWave === 0;
  const isHalfBeat =
    !isWaveOpener &&
    passiveTuningOf(run, 'beat.halfBeatEnabled') > 0 &&
    elapsed >= 900 &&
    elapsed <= 1300;
  const zone: 'RUSH' | 'ON BEAT' | 'DRAG' =
    isWaveOpener || isHalfBeat || (elapsed >= minMs && elapsed <= maxMs)
      ? 'ON BEAT'
      : elapsed < minMs
        ? 'RUSH'
        : 'DRAG';

  const spanMs = Math.max(maxMs + 900, 1000);
  const progress = isWaveOpener
    ? (minMs + maxMs) / (2 * spanMs)
    : Math.max(0.03, Math.min(1, elapsed / spanMs));
  const pocketStartPct = Math.round((minMs / spanMs) * 100);
  const pocketWidthPct = Math.max(12, Math.round(((maxMs - minMs) / spanMs) * 100));

  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(1);
  const shouldPulse = active && appActive && effects && !reducedMotion && zone === 'ON BEAT';

  useEffect(() => {
    cancelAnimation(pulseScale);
    cancelAnimation(pulseOpacity);
    if (!shouldPulse) {
      pulseScale.value = 1;
      pulseOpacity.value = 1;
      return () => {
        cancelAnimation(pulseScale);
        cancelAnimation(pulseOpacity);
      };
    }
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(SCALE.reward, { duration: MS.screen, easing: EASE.pop }),
        withTiming(0.94, { duration: MS.screen, easing: EASE.drift })
      ),
      -1,
      false
    );
    pulseOpacity.value = withRepeat(
      withTiming(0.62, { duration: MS.screen, easing: EASE.drift }),
      -1,
      true
    );
    return () => {
      cancelAnimation(pulseScale);
      cancelAnimation(pulseOpacity);
    };
  }, [shouldPulse, pulseScale, pulseOpacity]);

  const beatPipStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
    transform: [{ scale: pulseScale.value }],
  }));

  const chipStyle =
    zone === 'ON BEAT'
      ? st.passiveToneSafe
      : zone === 'DRAG'
        ? st.passiveToneWarn
        : st.passiveToneLit;
  const pipColor =
    zone === 'ON BEAT' ? '#047857' : zone === 'DRAG' ? '#DC2626' : '#D97706';
  const textColor =
    zone === 'ON BEAT' ? '#064E3B' : zone === 'DRAG' ? '#991B1B' : '#78350F';
  const zoneLabel = zone === 'ON BEAT' ? 'ON BEAT!' : zone === 'RUSH' ? 'RUSHING' : 'DRAGGING';
  const label = `${zoneLabel} · H${p.hareHarmony}/${maxStacks}`;
  const needleLeftPct = Math.max(2, Math.min(98, Math.round(progress * 100)));

  return (
    <TactileStickerChip
      testID="run-passive-four_four_pocket"
      procKey={`hare:${zone === 'ON BEAT' ? 1 : 0}:${p.hareHarmony}:${p.hareFermataShield ? 1 : 0}`}
      elevated={zone === 'ON BEAT' || p.hareHarmony > 0}
      goldSheen={zone === 'ON BEAT' && p.hareHarmony >= 2}
      peelSign={-1}
      onPress={onPress}
      onLongPress={onPress}
      guardPress={guardPress}
      hitSlop={hitSlopFor(160, 34, noBottomBleed)}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ expanded: true }}
      style={[st.stat, st.hareBeatChip, chipStyle]}
      accessibilityLabel={`${def.name}: ${zoneLabel}, Harmony ${p.hareHarmony} of ${maxStacks}${p.hareFermataShield ? ', Fermata shield ready' : ''}`}
    >
      <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={11} />
      <Animated.View
        testID="run-hare-beat-pip"
        style={[st.hareBeatPip, { backgroundColor: pipColor }, beatPipStyle]}
      />
      <PassiveArtIcon passiveId="four_four_pocket" fallbackIcon={def.icon} size={20} color={textColor} />
      <View style={st.hareBeatCol}>
        <View style={st.hareBeatHeaderRow}>
          <Text style={[st.hareBeatLabel, { fontSize: scaleText(11.5, textScale), color: textColor }]} numberOfLines={1}>
            {label}
          </Text>
          {p.hareFermataShield && (
            <CraftIcon name="check-badge" size={13} />
          )}
        </View>
        <View testID="run-hare-beat-track" style={st.harePocketTrack} pointerEvents="none">
          {/* Left amber RUSH zone + Center vivid green ON BEAT sweet spot + Right crimson DRAG zone */}
          <View style={[st.hareRushZone, { width: `${pocketStartPct}%` }]} />
          <View
            testID="run-hare-beat-pocket"
            style={[
              st.harePocketZone,
              { left: `${pocketStartPct}%`, width: `${pocketWidthPct}%` },
            ]}
          />
          <View
            style={[
              st.hareDragZone,
              { left: `${Math.min(100, pocketStartPct + pocketWidthPct)}%` },
            ]}
          />
          <View
            style={[
              st.harePocketFill,
              { backgroundColor: pipColor, transform: [{ scaleX: progress }] },
            ]}
          />
          {/* High-contrast playhead marker bar */}
          <View style={[st.hareNeedle, { left: `${needleLeftPct}%` }]} />
        </View>
      </View>
    </TactileStickerChip>
  );
};

/** One passive's live state; collapses idle state into a compact dim pip on portrait. */
export const PassiveChip: React.FC<{
  id: PassiveId;
  run: RunState;
  active?: boolean;
  effects?: boolean;
  collapseIdle?: boolean;
  guardPress?: boolean;
  noBottomBleed?: boolean;
  onPress?: () => void;
}> = ({ id, run, active = true, effects = true, collapseIdle = false, guardPress = false, noBottomBleed = false, onPress }) => {
  const textScale = useTextScale();
  if (id === 'four_four_pocket') {
    return (
      <HareBeatChip
        run={run}
        active={active}
        effects={effects}
        guardPress={guardPress}
        noBottomBleed={noBottomBleed}
        onPress={onPress}
      />
    );
  }
  if (id === 'three_shell_finale') {
    return (
      <ShellChip
        run={run}
        guardPress={guardPress}
        noBottomBleed={noBottomBleed}
        onPress={onPress}
      />
    );
  }
  if (id === 'third_card_crown') {
    return (
      <MonkeyCrownChip
        run={run}
        guardPress={guardPress}
        noBottomBleed={noBottomBleed}
        onPress={onPress}
      />
    );
  }
  const def = getPassive(id);
  const p = run.passive;
  const sinceSet = run.elapsedMs - run.lastMatchAtMs;
  const sinceRealSet = (run.realElapsedMs ?? run.elapsedMs) - (run.lastMatchRealMs ?? run.lastMatchAtMs);
  let label = '';
  let lit = false;
  let alwaysExpanded = false;
  let tone: PassiveChipTone = 'default';
  switch (id) {
    case 'nine_lives': {
      const waveShield = run.waveShields ?? 0;
      if (waveShield > 0) {
        label = p.nineLivesLeft > 0 ? `shield · ${p.nineLivesLeft}` : 'shield';
        lit = true;
      } else {
        label = p.nineLivesLeft > 0 ? `${p.nineLivesLeft} life` : 'used';
        lit = p.nineLivesLeft > 0;
      }
      break;
    }
    case 'scrappy': {
      const scrappyOff =
        run.scalingPassive === 'tabby_cataclysm_purr' &&
        run.hearts !== null &&
        run.maxHearts !== null &&
        run.hearts > run.maxHearts / 2;
      if (scrappyOff) {
        label = 'off';
        lit = false;
      } else {
        const missing = run.hearts !== null && run.maxHearts !== null ? Math.max(0, run.maxHearts - run.hearts) : 0;
        const total = passiveTuningOf(run, 'scrappy.base') + missing * passiveTuningOf(run, 'scrappy.perHeart');
        label = `+${total}`;
        lit = missing > 0;
      }
      break;
    }
    case 'combo': {
      const live = run.combo > 0 && sinceSet <= comboWindowMs(run);
      label = live ? `×${run.combo}` : 'combo';
      lit = live;
      break;
    }
    case 'hot_streak': {
      const mult = Math.round(Math.max(1, passiveTuningOf(run, 'hotStreak.multiplier') || 1.35) * 100) / 100;
      label = p.hotStreak ? `×${mult} ready` : 'streak';
      lit = p.hotStreak;
      break;
    }
    case 'grudge': {
      const dmg = p.grudge * passiveTuningOf(run, 'grudge.damage');
      label = p.grudge > 0 ? `+${dmg}` : 'calm';
      lit = p.grudge > 0;
      break;
    }
    case 'thick_hide': {
      const sh = (run.waveShields ?? 0) + (run.shields ?? 0);
      label = sh > 0 ? `${sh} shield` : 'spent';
      lit = sh > 0;
      break;
    }
    case 'patience': {
      if (run.scalingPassive === 'penguin_aurora_refraction') {
        label = 'off';
        lit = false;
      } else {
        const wait = patientWindowMsOf(run) - sinceRealSet;
        label = wait <= 0 ? 'ready' : `${Math.ceil(wait / 1000)}s`;
        lit = wait <= 2000;
      }
      break;
    }
    case 'deep_freeze': label = run.frozenMs > 0 ? `${Math.ceil(run.frozenMs / 1000)}s` : 'rainbow'; lit = run.frozenMs > 0; break;
    case 'zoomies': label = `in ${p.zoomiesIn}`; lit = p.zoomiesIn <= 2; break;
    case 'fetch': label = 'fetch'; lit = false; break;
    case 'big_scoop': label = `in ${p.scoopIn}`; lit = p.scoopIn <= 2; break;
    case 'tidal_counter':
      if (run.parry?.phase === 'staggered') {
        label = 'stagger!';
        lit = true;
      } else if (run.parry?.phase === 'windup') {
        label = 'counter!';
        lit = true;
      } else {
        label = p.tidalCounters > 0 ? `${p.tidalCounters}× wave` : 'ready';
        lit = false;
      }
      break;
    case 'living_monument': {
      alwaysExpanded = true;
      const cairns = run.board.filter(c => !c.isDud && (c.cairnTier ?? 0) > 0);
      const count = cairns.length;
      const topTier = cairns.reduce((mx, c) => Math.max(mx, c.cairnTier ?? 0), 0);
      const minErosion = cairns.reduce((mn, c) => Math.min(mn, c.cairnErosion ?? 99), 99);
      const maxTier = Math.min(4, Math.max(2, Math.round(passiveTuningOf(run, 'cairn.maxTier') || 3)));
      if (count > 0) {
        const readyShatter = topTier >= maxTier || count >= 2;
        label = `${count} Cairn${count === 1 ? '' : 's'} · T${topTier}${readyShatter ? '★' : ''}`;
        lit = true;
        tone = readyShatter ? 'hot' : minErosion <= 1 ? 'warn' : 'lit';
      } else {
        label = '0 Cairns';
        lit = false;
      }
      break;
    }
    case 'crucible_blaze': {
      alwaysExpanded = true;
      const whMs = Math.max(1000, passiveTuningOf(run, 'ember.whiteHotMs') || 2500);
      const embers = run.board.filter(
        c => !c.isDud && (c.emberUntil !== undefined || (c.emberSetsLeft ?? 0) > 0)
      );
      const whiteHot = embers.filter(c =>
        c.emberUntil !== undefined ? c.emberUntil - run.elapsedMs <= whMs : c.emberSetsLeft === 1
      ).length;
      const ashDuds = run.board.filter(
        c => c.isDud && (c.ashSetsLeft !== undefined || c.ashUntil !== undefined)
      ).length;
      if (whiteHot > 0) {
        label = ashDuds > 0 ? `${embers.length} HOT! · ${ashDuds} Ash` : `${embers.length} HOT!`;
        lit = true;
        tone = 'hot';
      } else if (embers.length > 0) {
        label =
          ashDuds > 0
            ? `${embers.length} Ember · ${ashDuds} Ash`
            : `${embers.length} Ember${embers.length === 1 ? '' : 's'}`;
        lit = true;
        tone = 'lit';
      } else if (ashDuds > 0) {
        label = `${ashDuds} Ash Dud`;
        lit = true;
        tone = 'warn';
      } else {
        label = '0 Embers';
        lit = false;
      }
      break;
    }
    case 'chromatic_ladder': {
      alwaysExpanded = true;
      const rung = p.prismRung;
      const prevDiff = p.prismPrevDiff;
      const rungBadge = rung >= 3 ? `R${rung}★` : rung > 0 ? `R${rung}` : '1→2→3★';
      if (p.prismFreeNote) {
        label = `${rungBadge} · FREE`;
        lit = true;
        tone = 'safe';
      } else if (prevDiff > 0) {
        label = `${rungBadge} · ≠${prevDiff}`;
        lit = true;
        tone = rung >= 3 ? 'hot' : 'lit';
      } else {
        label = '1→2→3★';
        lit = false;
      }
      break;
    }
    case 'counterfeit_stamp': {
      alwaysExpanded = true;
      const every = Math.max(1, Math.round(passiveTuningOf(run, 'contraband.stampEvery') || 3));
      const graces = run.stats.graces;
      if (p.stampReady) {
        label = `STAMP READY · ${graces}G`;
        lit = true;
        tone = 'safe';
      } else {
        label = `Stamp ${p.stampProgress}/${every} · ${graces}G`;
        lit = graces > 0 || p.stampProgress > 0;
        tone = lit ? 'lit' : 'default';
      }
      break;
    }
    case 'voltaic_storm': {
      alwaysExpanded = true;
      if (p.stormTier === 0) {
        label = 'CALM · Bolt';
        lit = false;
      } else {
        const tierLabel = p.stormTier === 2 ? 'SUPERCELL +2' : 'STORM +1';
        const countdown =
          run.timeLeft !== null || p.stormMsLeft > 0
            ? `${Math.max(0, Math.ceil(p.stormMsLeft / 1000))}s`
            : `${p.stormSetsLeft}S`;
        label = p.stormSatisfied ? `${tierLabel} · ${countdown} ✓` : `${tierLabel} · ${countdown}!`;
        lit = true;
        tone = p.stormSatisfied ? 'safe' : 'warn';
      }
      break;
    }
    case 'coiled_ambush': {
      alwaysExpanded = true;
      const step = p.viperFlurryStep;
      if (step === 0) {
        const maxCoil = Math.max(1.1, passiveTuningOf(run, 'viper.coilMaxMult') || 1.5);
        const full = p.viperCoilMult >= maxCoil - 0.01;
        label = full
          ? `Nap Charge ${p.viperCoilMult.toFixed(2)}×!`
          : `Nap Charge ${p.viperCoilMult.toFixed(2)}×`;
        lit = p.viperCoilMult > 1.05;
        tone = full ? 'hot' : lit ? 'lit' : 'default';
      } else {
        const secs = (Math.max(0, p.viperChainMsLeft) / 1000).toFixed(1);
        if (step === 1) {
          label = `MATCH 2 NOW! ${secs}s`;
          lit = true;
          tone = 'danger';
        } else if (step === 2) {
          const m3 = Math.round((passiveTuningOf(run, 'viper.thirdStrikeMult') || 2.0) * 10) / 10;
          label = `MATCH 3: ${m3}× · ${secs}s`;
          lit = true;
          tone = 'hot';
        } else {
          const m4 = Math.round((passiveTuningOf(run, 'viper.fourthStrikeMult') || 2.5) * 10) / 10;
          label = `MATCH 4: ${m4}× · ${secs}s`;
          lit = true;
          tone = 'hot';
        }
      }
      break;
    }
  }
  const compactIdle = collapseIdle && !lit && !alwaysExpanded;
  const toneStyle =
    tone === 'danger'
      ? st.passiveToneDanger
      : tone === 'warn'
        ? st.passiveToneWarn
        : tone === 'hot'
          ? st.passiveToneHot
          : tone === 'safe'
            ? st.passiveToneSafe
            : lit
              ? st.passiveToneLit
              : null;
  const iconAndTextColor =
    tone === 'danger'
      ? '#FFFFFF'
      : tone === 'warn'
        ? '#991B1B'
        : tone === 'safe'
          ? '#065F46'
          : INK;
  // Discrete proc signature (excludes per-second timer strings so countdowns never trigger noisy pops)
  const procKey =
    id === 'patience'
      ? `pat:${lit ? 1 : 0}:${label === 'ready' ? 1 : 0}`
      : id === 'deep_freeze'
        ? `df:${run.frozenMs > 0 ? 1 : 0}`
        : id === 'voltaic_storm'
          ? `vs:${p.stormTier}:${p.stormSatisfied ? 1 : 0}`
          : id === 'coiled_ambush'
            ? `ca:${p.viperFlurryStep}:${tone}`
            : `${id}:${lit ? 1 : 0}:${tone}:${label}`;
  const restingOpacity = !lit && !compactIdle ? (alwaysExpanded ? 0.88 : 0.65) : 1;

  return (
    <TactileStickerChip
      testID={`run-passive-${id}`}
      procKey={procKey}
      elevated={lit}
      goldSheen={tone === 'hot' || tone === 'safe' || lit}
      peelSign={id.length % 2 === 0 ? 1 : -1}
      baseOpacity={restingOpacity}
      onPress={onPress}
      onLongPress={onPress}
      guardPress={guardPress}
      hitSlop={hitSlopFor(compactIdle ? 22 : 44, 22, noBottomBleed)}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ expanded: !compactIdle }}
      style={[
        st.stat,
        toneStyle,
        compactIdle && st.passiveIdlePip,
      ]}
      accessibilityLabel={`${def.name}: ${label}`}
    >
      {tone !== 'danger' && <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={999} />}
      <PassiveArtIcon
        passiveId={id}
        fallbackIcon={def.icon}
        size={compactIdle ? 15 : 16}
        color={iconAndTextColor}
      />
      {!compactIdle && (
        <Text
          style={[st.statText, { fontSize: scaleText(11, textScale), color: iconAndTextColor }]}
          numberOfLines={1}
        >
          {label}
        </Text>
      )}
    </TactileStickerChip>
  );
};

/** Compact live HUD chip for the fighter's single active late-term Scaling Passive (shows live compounding ×Mult). */
export const ScalingPassiveChip: React.FC<{
  run: RunState;
  collapseIdle?: boolean;
  guardPress?: boolean;
  noBottomBleed?: boolean;
  onPress?: () => void;
}> = ({ run, collapseIdle = false, guardPress = false, noBottomBleed = false, onPress }) => {
  const textScale = useTextScale();
  const def = getScalingPassive(run.scalingPassive);
  if (!def) return null;
  const bucket = run.fightScaling?.fightMults?.[`scaling_passive:${def.id}`];
  const liveMult = bucket?.value ?? run.passive.scalingMult ?? 1;
  const stacks = run.passive.scalingStacks ?? bucket?.stacks ?? 0;
  const lit = liveMult > 1.005 || stacks > 0;
  const compactIdle = collapseIdle && !lit;
  const label = liveMult > 1.005 ? `${def.shortHudLabel ?? def.name} ${formatMultiplier(liveMult)}` : def.shortHudLabel ?? def.name;
  const accent = def.accent ?? '#7C3AED';

  return (
    <TactileStickerChip
      testID={`run-scaling-passive-${def.id}`}
      procKey={`sp:${def.id}:${stacks}:${Math.round(liveMult * 100)}`}
      elevated={lit}
      goldSheen={lit}
      peelSign={1}
      baseOpacity={!lit && !compactIdle ? 0.72 : 1}
      onPress={onPress}
      onLongPress={onPress}
      guardPress={guardPress}
      hitSlop={hitSlopFor(compactIdle ? 24 : 56, 24, noBottomBleed)}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ expanded: !compactIdle }}
      accessibilityLabel={`Passive ${def.name}: ${liveMult > 1.005 ? formatMultiplier(liveMult) : 'ready'}, ${stacks} stacks`}
      style={[
        st.stat,
        lit ? [st.scalingToneLit, { borderColor: accent }] : null,
        compactIdle && st.passiveIdlePip,
      ]}
    >
      <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={999} />
      <PassiveArtIcon
        passiveId={def.id}
        fallbackIcon={def.icon}
        size={compactIdle ? 15 : 17}
        color={lit ? accent : INK}
      />
      {!compactIdle && (
        <Text
          style={[st.statText, { fontSize: scaleText(11, textScale), color: lit ? accent : INK }]}
          numberOfLines={1}
        >
          {label}
        </Text>
      )}
    </TactileStickerChip>
  );
};

const st = StyleSheet.create({
  stat: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 22,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1.4,
    borderBottomWidth: 2.2,
    borderColor: PAPER.borderWarm,
    borderBottomColor: PAPER.kraftRim,
    backgroundColor: PAPER.stickerWhite,
    flexShrink: 1,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  passiveIdlePip: {
    width: 22,
    height: 22,
    paddingHorizontal: 0,
    justifyContent: 'center',
    opacity: 0.75,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#C8B494',
    borderBottomColor: '#A68E6B',
    backgroundColor: PAPER.cream,
    flexShrink: 0,
  },
  passiveToneLit: { backgroundColor: '#FFF2C6', borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge },
  passiveToneHot: { backgroundColor: PAPER.goldLight, borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge },
  passiveToneSafe: { backgroundColor: '#D6F0E6', borderColor: PAPER.teal, borderBottomColor: PAPER.tealDark },
  passiveToneWarn: { backgroundColor: '#FCE2DF', borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  passiveToneDanger: { backgroundColor: COLORS.redSurface, borderColor: '#7F1D1D', borderBottomColor: '#5C1111' },
  scalingToneLit: { backgroundColor: '#FFF8E2' },
  shellVeiledTone: { backgroundColor: '#F5ECFD', borderColor: '#8B4BC9', borderBottomColor: '#6B2FA6' },
  shellChainPlum: { backgroundColor: '#F3E8FF', borderColor: '#7C3AED' },
  shellChainPlumGold: { backgroundColor: '#FEF3C7', borderColor: '#9333EA' },
  shellChainGold: { backgroundColor: '#FEF08A', borderColor: '#B45309' },
  shellChainBadge: {
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 0.5,
    borderWidth: 1,
  },
  shellChainBadgePlum: { backgroundColor: '#7C3AED', borderColor: '#581C87' },
  shellChainBadgeWarm: { backgroundColor: '#9333EA', borderColor: '#D97706' },
  shellChainBadgeGold: { backgroundColor: '#F59E0B', borderColor: '#78350F' },
  shellChainBadgeText: {
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.2,
  },
  shellChainBadgeTextGold: { color: '#1F1205' },
  monkeyCrownTone: { backgroundColor: '#FFFBEB', borderColor: '#D97706' },
  monkeyCrownThirdText: { color: '#B45309', fontWeight: '900' },
  hareBeatChip: {
    gap: 6,
    minHeight: 34,
    minWidth: 162,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 3,
  },
  hareBeatPip: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 1, borderColor: INK, flexShrink: 0 },
  hareBeatCol: { flex: 1, flexShrink: 1, minWidth: 112, gap: 3 },
  hareBeatHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  hareBeatLabel: { flexShrink: 1, fontWeight: '900', letterSpacing: 0.35, fontVariant: ['tabular-nums'] },
  harePocketTrack: {
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: '#F3F4F6',
    overflow: 'hidden',
    position: 'relative',
  },
  hareRushZone: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(245, 158, 11, 0.28)',
  },
  harePocketZone: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(16, 185, 129, 0.48)',
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: '#065F46',
  },
  hareDragZone: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(220, 38, 38, 0.24)',
  },
  harePocketFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    opacity: 0.42,
    transformOrigin: 'left center',
  },
  hareNeedle: {
    position: 'absolute',
    top: -1,
    bottom: -1,
    width: 4,
    marginLeft: -2,
    borderRadius: 2,
    backgroundColor: INK,
    borderWidth: 1,
    borderColor: COLORS.canvasWhite,
  },
  statText: { flexShrink: 1, fontWeight: '900', color: INK, fontSize: 11, fontVariant: ['tabular-nums'] },
});
