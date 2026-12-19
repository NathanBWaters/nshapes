import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { CraftIcon, PaperTextureLayer } from '@/components/papercraft';
import { PassiveArtIcon } from '@/components/papercraft/nb3IconAssets';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { EASE, IDLE_LOOP, MS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { comboWindowFor, DEFAULT_COMBO_WINDOW_MS, getPassive } from '../data/passives';
import { beatPocketForValues, hareMaxHarmonyOf, patientWindowMsForMods } from '../engine/passives';
import { passiveTuningOf } from '../engine/run';
import type { PassiveId, RunState } from '../types';
import { FILL_LEFT, ROW, ROW_BETWEEN, TABULAR } from './armoryHudShared';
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

export const comboWindowMs = (run: RunState): number =>
  Math.max(2500, comboWindowFor(run.passives.includes('combo') ? passiveTuningOf(run, 'combo.windowMs') : DEFAULT_COMBO_WINDOW_MS, run.attributes.length));

export const patientWindowMsOf = (run: RunState): number =>
  patientWindowMsForMods(gearModifiers(run).passiveTuning, run.attributes.length);

export const beatPocketWindowOf = (run: RunState): { minMs: number; maxMs: number } =>
  beatPocketForValues(passiveTuningOf(run, 'beat.minMs') || 2200, passiveTuningOf(run, 'beat.maxMs') || 4400, run.attributes.length);

export const monkeyTapWeightsOf = (run: RunState): { earlyW: number; thirdW: number } => ({
  earlyW: Math.round(Math.max(0, Math.min(1.5, passiveTuningOf(run, 'monkey.earlyMult') || 0.5)) * 100) / 100,
  thirdW: Math.round(Math.max(1, passiveTuningOf(run, 'monkey.thirdMult') || 3.0) * 100) / 100,
});

export const formatMonkeyWeightFraction = (weight: number): string =>
  Math.abs(weight - 0.25) < 0.005 ? '¼'
    : Math.abs(weight - 0.5) < 0.005 ? '½'
    : Math.abs(weight - 0.75) < 0.005 ? '¾'
    : `${Math.round(weight * 100) / 100}`;

export const formatMonkeyTapMult = (weight: number): string => `${formatMonkeyWeightFraction(weight)}×`;

const fmtPlainMult = (mult: number): string => `${Math.round(mult * 100) / 100}`;

const plainMonkeyWord = (weight: number): string =>
  Math.abs(weight - 0.25) < 0.005 ? 'a quarter (0.25×)'
    : Math.abs(weight - 0.5) < 0.005 ? 'half (0.5×)'
    : Math.abs(weight - 0.75) < 0.005 ? 'three-quarters (0.75×)'
    : Math.abs(weight - 3) < 0.005 ? 'triple (3×)'
    : `${fmtPlainMult(weight)}×`;

type PassiveChipTone = 'default' | 'lit' | 'hot' | 'safe' | 'warn' | 'danger';

export const ShellChip: React.FC<{
  run: RunState; guardPress?: boolean; noBottomBleed?: boolean; onPress?: () => void;
}> = ({ run, guardPress = false, noBottomBleed = false, onPress }) => {
  const textScale = useTextScale();
  const def = getPassive('three_shell_finale');
  const veiledCount = run.board.filter(c => !c.isDud && c.veiled).length;
  const previewCount = run.board.filter(c => !c.isDud && !c.veiled && c.veiledFlashUntilMs !== undefined).length;
  const chain = run.passive.platypusBlindChain ?? 0;
  const hasGlassPlatypus = passiveTuningOf(run, 'glass.lockOneHp') > 0 && passiveTuningOf(run, 'glass.octopus') > 0;
  const step = Math.max(0.05, (passiveTuningOf(run, 'mimic.blindChainStep') || 0.3) + (hasGlassPlatypus ? 0.3 : 0));
  const firstMult = Math.round((1 + step) * 100) / 100;
  const liveChainMult = chain > 0 ? Math.round((1 + step * chain) * 100) / 100 : 0;
  const nextMult = Math.round((1 + step * (chain + 1)) * 100) / 100;
  const shellLabel = veiledCount === 0 && previewCount > 0 ? `SHELLS: 0 · ${previewCount} FLASH` : `SHELLS: ${veiledCount}`;
  const chainLabel = chain > 0 ? `CHAIN ×${fmtPlainMult(liveChainMult)}` : null;
  const chipToneStyle = chain >= 3 ? st.shellChainGold : chain === 2 ? st.shellChainPlumGold : chain === 1 ? st.shellChainPlum : veiledCount > 0 ? st.shellVeiledTone : previewCount > 0 ? st.passiveToneLit : null;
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
      accessibilityLabel={`Shell Game: ${veiledCount} face-down shell${veiledCount === 1 ? '' : 's'}${chain > 0 ? `, blind chain ×${fmtPlainMult(liveChainMult)} (next ×${fmtPlainMult(nextMult)})` : `, next face-down match ×${fmtPlainMult(firstMult)}`}. Matching a face-down card gives ×${fmtPlainMult(firstMult)} damage and +${Math.round(step * 100)}% per consecutive face-down match.`}
      style={[st.stat, chipToneStyle]}
    >
      <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={999} />
      <PassiveArtIcon passiveId="three_shell_finale" fallbackIcon={def.icon} size={17} color={iconColor} />
      <Text style={[st.statText, { fontSize: scaleText(11, textScale), color: iconColor }]} numberOfLines={1}>{shellLabel}</Text>
      {chainLabel && (
        <View testID="run-shell-chain-badge" style={[st.shellChainBadge, chain >= 3 ? st.shellChainBadgeGold : chain === 2 ? st.shellChainBadgeWarm : st.shellChainBadgePlum]}>
          <Text style={[st.shellChainBadgeText, { fontSize: scaleText(10, textScale) }, chain >= 3 && st.shellChainBadgeTextGold]} numberOfLines={1}>{chainLabel}</Text>
        </View>
      )}
    </TactileStickerChip>
  );
};

export const MonkeyCrownChip: React.FC<{
  run: RunState; guardPress?: boolean; noBottomBleed?: boolean; onPress?: () => void;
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
      <Text style={[st.statText, { fontSize: scaleText(11, textScale), color: '#78350F' }]} numberOfLines={1}>
        {`${earlyStr} · ${earlyStr} · `}
        <Text style={st.monkeyCrownThirdText}>{thirdStr}</Text>
      </Text>
    </TactileStickerChip>
  );
};

const HARE_ZONE_META = {
  'ON BEAT': { pip: '#047857', text: '#064E3B', label: 'ON BEAT!' },
  RUSH: { pip: '#D97706', text: '#78350F', label: 'RUSHING' },
  DRAG: { pip: '#DC2626', text: '#991B1B', label: 'DRAGGING' },
} as const;

/** March Hare live pulsing Beat Pocket meter (GPU-composited pulse gated on `useAppActive()`). */
export const HareBeatChip = React.memo(function HareBeatChip({
  run, active, effects, guardPress = false, noBottomBleed = false, onPress,
}: {
  run: RunState; active: boolean; effects: boolean; guardPress?: boolean; noBottomBleed?: boolean; onPress?: () => void;
}) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const def = getPassive('four_four_pocket');
  const p = run.passive;
  const { minMs, maxMs } = beatPocketWindowOf(run);
  const elapsed = p.hareBeatElapsedMs;
  const maxStacks = hareMaxHarmonyOf(run);
  const isWaveOpener = run.setsThisWave === 0;
  const isHalfBeat = !isWaveOpener && passiveTuningOf(run, 'beat.halfBeatEnabled') > 0 && elapsed >= 900 && elapsed <= 1300;
  const zone: keyof typeof HARE_ZONE_META = isWaveOpener || isHalfBeat || (elapsed >= minMs && elapsed <= maxMs) ? 'ON BEAT' : elapsed < minMs ? 'RUSH' : 'DRAG';

  const spanMs = Math.max(maxMs + 900, 1000);
  const progress = isWaveOpener ? (minMs + maxMs) / (2 * spanMs) : Math.max(0.03, Math.min(1, elapsed / spanMs));
  const pocketStartPct = Math.round((minMs / spanMs) * 100);
  const pocketWidthPct = Math.max(12, Math.round(((maxMs - minMs) / spanMs) * 100));

  const [trackW, setTrackW] = useState(112);
  const progressSv = useSharedValue(progress);
  const trackWSv = useSharedValue(112);
  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(1);
  const shouldPulse = active && appActive && effects && !reducedMotion && zone === 'ON BEAT';

  useEffect(() => {
    trackWSv.value = trackW;
  }, [trackW, trackWSv]);

  useEffect(() => {
    if (!effects || reducedMotion || !appActive) {
      cancelAnimation(progressSv);
      progressSv.value = progress;
      return;
    }
    progressSv.value = withTiming(progress, { duration: MS.quick, easing: EASE.ui });
    return () => cancelAnimation(progressSv);
  }, [progress, effects, reducedMotion, appActive, progressSv]);

  useEffect(() => {
    cancelAnimation(pulseScale);
    cancelAnimation(pulseOpacity);
    if (!shouldPulse) {
      pulseScale.value = 1;
      pulseOpacity.value = 1;
      return () => { cancelAnimation(pulseScale); cancelAnimation(pulseOpacity); };
    }
    pulseScale.value = withSequence(
      withRepeat(
        withSequence(
          withTiming(1 + IDLE_LOOP.uiAmbientScaleMax, { duration: MS.screen, easing: EASE.drift }),
          withTiming(1 - IDLE_LOOP.uiAmbientScaleMax * 0.5, { duration: MS.screen, easing: EASE.drift }),
        ),
        3,
        false,
      ),
      withTiming(1, { duration: MS.quick, easing: EASE.drift }),
    );
    pulseOpacity.value = withSequence(
      withRepeat(withTiming(0.72, { duration: MS.screen, easing: EASE.drift }), 5, true),
      withTiming(1, { duration: MS.quick, easing: EASE.drift }),
    );
    return () => { cancelAnimation(pulseScale); cancelAnimation(pulseOpacity); };
  }, [shouldPulse, pulseScale, pulseOpacity]);

  const beatPipStyle = useAnimatedStyle(() => ({ opacity: pulseOpacity.value, transform: [{ scale: pulseScale.value }] }));
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.01, progressSv.value) }] }));
  const needleStyle = useAnimatedStyle(() => {
    const clamped = progressSv.value < 0.02 ? 0.02 : progressSv.value > 0.98 ? 0.98 : progressSv.value;
    return { transform: [{ translateX: clamped * trackWSv.value }] };
  });
  const zm = HARE_ZONE_META[zone];
  const chipStyle = zone === 'ON BEAT' ? st.passiveToneSafe : zone === 'DRAG' ? st.passiveToneWarn : st.passiveToneLit;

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
      accessibilityLabel={`${def.name}: ${zm.label}, Harmony ${p.hareHarmony} of ${maxStacks}${p.hareFermataShield ? ', Fermata shield ready' : ''}`}
    >
      <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={11} />
      <Animated.View testID="run-hare-beat-pip" style={[st.hareBeatPip, { backgroundColor: zm.pip }, beatPipStyle]} />
      <PassiveArtIcon passiveId="four_four_pocket" fallbackIcon={def.icon} size={20} color={zm.text} />
      <View style={st.hareBeatCol}>
        <View style={st.hareBeatHeaderRow}>
          <Text style={[st.hareBeatLabel, { fontSize: scaleText(11.5, textScale), color: zm.text }]} numberOfLines={1}>
            {`${zm.label} · H${p.hareHarmony}/${maxStacks}`}
          </Text>
          {p.hareFermataShield && <CraftIcon name="check-badge" size={13} />}
        </View>
        <View
          testID="run-hare-beat-track"
          style={st.harePocketTrack}
          pointerEvents="none"
          onLayout={e => {
            const w = e.nativeEvent.layout.width;
            if (w > 8) setTrackW(prev => (Math.abs(prev - w) < 0.5 ? prev : w));
          }}
        >
          <View style={[st.hareRushZone, { width: `${pocketStartPct}%` }]} />
          <View testID="run-hare-beat-pocket" style={[st.harePocketZone, { left: `${pocketStartPct}%`, width: `${pocketWidthPct}%` }]} />
          <View style={[st.hareDragZone, { left: `${Math.min(100, pocketStartPct + pocketWidthPct)}%` }]} />
          <Animated.View style={[st.harePocketFill, { backgroundColor: zm.pip }, fillStyle]} />
          <Animated.View style={[st.hareNeedle, needleStyle]} />
        </View>
      </View>
    </TactileStickerChip>
  );
});

const TONE_COLOR: Record<PassiveChipTone, string> = {
  danger: '#FFFFFF', warn: '#991B1B', safe: '#065F46', hot: INK, lit: INK, default: INK,
};

export const PassiveChip = React.memo(function PassiveChip({
  id, run, active = true, effects = true, collapseIdle = false, guardPress = false, noBottomBleed = false, onPress,
}: {
  id: PassiveId; run: RunState; active?: boolean; effects?: boolean;
  collapseIdle?: boolean; guardPress?: boolean; noBottomBleed?: boolean; onPress?: () => void;
}) {
  const textScale = useTextScale();
  if (id === 'four_four_pocket') return <HareBeatChip run={run} active={active} effects={effects} guardPress={guardPress} noBottomBleed={noBottomBleed} onPress={onPress} />;
  if (id === 'three_shell_finale') return <ShellChip run={run} guardPress={guardPress} noBottomBleed={noBottomBleed} onPress={onPress} />;
  if (id === 'third_card_crown') return <MonkeyCrownChip run={run} guardPress={guardPress} noBottomBleed={noBottomBleed} onPress={onPress} />;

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
      const ws = run.waveShields ?? 0;
      label = ws > 0 ? (p.nineLivesLeft > 0 ? `shield · ${p.nineLivesLeft}` : 'shield') : p.nineLivesLeft > 0 ? `${p.nineLivesLeft} life` : 'used';
      lit = ws > 0 || p.nineLivesLeft > 0;
      break;
    }
    case 'scrappy': {
      alwaysExpanded = true;
      const missing = run.hearts !== null && run.maxHearts !== null ? Math.max(0, run.maxHearts - run.hearts) : 0;
      label = `+${passiveTuningOf(run, 'scrappy.base') + missing * passiveTuningOf(run, 'scrappy.perHeart')}`;
      lit = missing > 0;
      break;
    }
    case 'combo': {
      lit = run.combo > 0 && sinceSet <= comboWindowMs(run);
      label = lit ? `×${run.combo}` : 'combo';
      break;
    }
    case 'hot_streak': {
      const mult = Math.round(Math.max(1, passiveTuningOf(run, 'hotStreak.multiplier') || 1.35) * 100) / 100;
      label = p.hotStreak ? `×${mult} ready` : 'streak';
      lit = p.hotStreak;
      break;
    }
    case 'last_stand': {
      alwaysExpanded = true;
      const multVal = Math.round(Math.max(1, passiveTuningOf(run, 'lastStand.multiplier') || 2) * 100) / 100;
      if (run.hearts === 1) {
        label = `${multVal}× ACTIVE!`;
        lit = true;
        tone = 'hot';
      } else {
        label = `at 1♥: ${multVal}×`;
        lit = false;
        tone = 'default';
      }
      break;
    }
    case 'patience': { const wait = patientWindowMsOf(run) - sinceRealSet; label = wait <= 0 ? 'ready' : `${Math.ceil(wait / 1000)}s`; lit = wait <= 2000; break; }
    case 'deep_freeze': label = run.frozenMs > 0 ? `${Math.ceil(run.frozenMs / 1000)}s` : 'rainbow'; lit = run.frozenMs > 0; break;
    case 'zoomies': label = `in ${p.zoomiesIn}`; lit = p.zoomiesIn <= 2; break;
    case 'fetch': label = 'fetch'; break;
    case 'big_scoop': label = `in ${p.scoopIn}`; lit = p.scoopIn <= 2; break;
    case 'tidal_counter':
      if (run.parry?.phase === 'windup') { label = 'counter!'; lit = true; }
      else { label = p.tidalCounters > 0 ? `${p.tidalCounters}× wave` : 'ready'; }
      break;
    case 'living_monument': {
      alwaysExpanded = true;
      if (p.turtleSlot !== null) {
        const dmg = Math.round(p.turtleSpotDamage);
        const maxMisses = Math.max(1, Math.round(passiveTuningOf(run, 'cairn.shatterMisses') || 3));
        const left = Math.max(0, maxMisses - p.turtleSpotMisses);
        label = p.turtleSpotMisses > 0 ? `+${dmg} · ${left} left` : `Turtle +${dmg}`;
        lit = true;
        tone = left <= 1 ? 'warn' : dmg >= 30 ? 'hot' : 'lit';
      } else {
        label = 'Shattered · −20%';
        lit = true;
        tone = 'warn';
      }
      break;
    }
    case 'crucible_blaze': {
      alwaysExpanded = true;
      const startDmg = Math.max(0, Math.round(passiveTuningOf(run, 'ember.startDamage') || 15));
      const stepDmg = Math.max(0, Math.round(passiveTuningOf(run, 'ember.stepDamage') || 15));
      const streak = Math.max(0, p.emberStreak ?? 0);
      const nextBonus = startDmg + streak * stepDmg;
      const embers = run.board.filter(c => !c.isDud && (c.emberUntil !== undefined || (c.emberSetsLeft ?? 0) > 0));
      const ashDuds = run.board.filter(c => c.isDud && (c.ashSetsLeft !== undefined || c.ashUntil !== undefined)).length;
      if (embers.length > 0) {
        const base = embers.length === 1 ? `Ember +${nextBonus}` : `${embers.length} Embers · +${nextBonus}`;
        label = ashDuds > 0 ? `${base} · ${ashDuds} Ash` : base;
        lit = true;
        tone = streak >= 2 ? 'hot' : 'lit';
      } else if (ashDuds > 0) {
        label = streak > 0 ? `Next +${nextBonus} · ${ashDuds} Ash` : `${ashDuds} Ash Dud`;
        lit = true;
        tone = 'warn';
      } else {
        label = `Next +${nextBonus}`;
        lit = streak > 0;
        tone = streak >= 2 ? 'hot' : lit ? 'lit' : 'default';
      }
      break;
    }
    case 'chromatic_ladder': {
      alwaysExpanded = true;
      const rungBadge = p.prismRung >= 3 ? `R${p.prismRung}★` : p.prismRung > 0 ? `R${p.prismRung}` : '1→2→3★';
      if (p.prismFreeNote) { label = `${rungBadge} · FREE`; lit = true; tone = 'safe'; }
      else if (p.prismPrevDiff > 0) { label = `${rungBadge} · ≠${p.prismPrevDiff}`; lit = true; tone = p.prismRung >= 3 ? 'hot' : 'lit'; }
      else label = '1→2→3★';
      break;
    }
    case 'counterfeit_stamp': {
      alwaysExpanded = true;
      const every = Math.max(1, Math.round(passiveTuningOf(run, 'contraband.stampEvery') || 3));
      if (p.stampReady) { label = 'STAMP READY'; lit = true; tone = 'safe'; }
      else { label = `Stamp ${p.stampProgress}/${every}`; lit = p.stampProgress > 0; tone = lit ? 'lit' : 'default'; }
      break;
    }
    case 'voltaic_storm': {
      alwaysExpanded = true;
      if (p.stormTier === 0) label = 'CALM · Bolt';
      else {
        const tierLabel = p.stormTier === 2 ? 'SUPERCELL +2' : 'STORM +1';
        const cd = run.timeLeft !== null || p.stormMsLeft > 0 ? `${Math.max(0, Math.ceil(p.stormMsLeft / 1000))}s` : `${p.stormSetsLeft}S`;
        label = `${tierLabel} · ${cd}${p.stormSatisfied ? ' ✓' : '!'}`;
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
        label = `Nap Charge ${p.viperCoilMult.toFixed(2)}×${full ? '!' : ''}`;
        lit = p.viperCoilMult > 1.05;
        tone = full ? 'hot' : lit ? 'lit' : 'default';
      } else {
        const secs = (Math.max(0, p.viperChainMsLeft) / 1000).toFixed(1);
        lit = true;
        if (step === 1) { label = `MATCH 2 NOW! ${secs}s`; tone = 'danger'; }
        else {
          const m = Math.round((passiveTuningOf(run, step === 2 ? 'viper.thirdStrikeMult' : 'viper.fourthStrikeMult') || (step === 2 ? 2.0 : 2.5)) * 10) / 10;
          label = `MATCH ${step === 2 ? 3 : 4}: ${m}× · ${secs}s`;
          tone = 'hot';
        }
      }
      break;
    }
  }

  const compactIdle = collapseIdle && !lit && !alwaysExpanded;
  const toneStyle = tone === 'danger' ? st.passiveToneDanger : tone === 'warn' ? st.passiveToneWarn : tone === 'hot' ? st.passiveToneHot : tone === 'safe' ? st.passiveToneSafe : lit ? st.passiveToneLit : null;
  const iconAndTextColor = TONE_COLOR[tone];
  const procKey = id === 'patience' ? `pat:${lit ? 1 : 0}:${label === 'ready' ? 1 : 0}`
    : id === 'deep_freeze' ? `df:${run.frozenMs > 0 ? 1 : 0}`
    : id === 'voltaic_storm' ? `vs:${p.stormTier}:${p.stormSatisfied ? 1 : 0}`
    : id === 'coiled_ambush' ? `ca:${p.viperFlurryStep}:${tone}`
    : `${id}:${lit ? 1 : 0}:${tone}:${label}`;

  return (
    <TactileStickerChip
      testID={`run-passive-${id}`}
      procKey={procKey}
      elevated={lit}
      goldSheen={tone === 'hot' || tone === 'safe' || lit}
      peelSign={id.length % 2 === 0 ? 1 : -1}
      baseOpacity={!lit && !compactIdle ? (alwaysExpanded ? 0.88 : 0.65) : 1}
      onPress={onPress}
      onLongPress={onPress}
      guardPress={guardPress}
      hitSlop={hitSlopFor(compactIdle ? 22 : 44, 22, noBottomBleed)}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ expanded: !compactIdle }}
      style={[st.stat, toneStyle, compactIdle && st.passiveIdlePip]}
      accessibilityLabel={`${def.name}: ${label}`}
    >
      {tone !== 'danger' && <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={999} />}
      <PassiveArtIcon passiveId={id} fallbackIcon={def.icon} size={compactIdle ? 15 : 16} color={iconAndTextColor} />
      {!compactIdle && (
        <Text style={[st.statText, { fontSize: scaleText(11, textScale), color: iconAndTextColor }]} numberOfLines={1}>{label}</Text>
      )}
    </TactileStickerChip>
  );
});

const st = StyleSheet.create({
  stat: { ...ROW, position: 'relative', gap: 3, minHeight: 22, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, borderWidth: 1.4, borderBottomWidth: 2.2, borderColor: PAPER.borderWarm, borderBottomColor: PAPER.kraftRim, backgroundColor: PAPER.stickerWhite, flexShrink: 1, overflow: 'hidden', ...PAPER_SHADOW.sm },
  passiveIdlePip: { width: 22, height: 22, paddingHorizontal: 0, justifyContent: 'center', opacity: 0.75, borderWidth: 1.25, borderBottomWidth: 2, borderColor: '#C8B494', borderBottomColor: '#A68E6B', backgroundColor: PAPER.cream, flexShrink: 0 },
  passiveToneLit: { backgroundColor: '#FFF2C6', borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge },
  passiveToneHot: { backgroundColor: PAPER.goldLight, borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge },
  passiveToneSafe: { backgroundColor: '#D6F0E6', borderColor: PAPER.teal, borderBottomColor: PAPER.tealDark },
  passiveToneWarn: { backgroundColor: '#FCE2DF', borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  passiveToneDanger: { backgroundColor: COLORS.redSurface, borderColor: '#7F1D1D', borderBottomColor: '#5C1111' },
  shellVeiledTone: { backgroundColor: '#F5ECFD', borderColor: '#8B4BC9', borderBottomColor: '#6B2FA6' },
  shellChainPlum: { backgroundColor: '#F3E8FF', borderColor: '#7C3AED' },
  shellChainPlumGold: { backgroundColor: '#FEF3C7', borderColor: '#9333EA' },
  shellChainGold: { backgroundColor: '#FEF08A', borderColor: '#B45309' },
  shellChainBadge: { borderRadius: 999, paddingHorizontal: 5, paddingVertical: 0.5, borderWidth: 1 },
  shellChainBadgePlum: { backgroundColor: '#7C3AED', borderColor: '#581C87' },
  shellChainBadgeWarm: { backgroundColor: '#9333EA', borderColor: '#D97706' },
  shellChainBadgeGold: { backgroundColor: '#F59E0B', borderColor: '#78350F' },
  shellChainBadgeText: { ...TABULAR, flexShrink: 1, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.2 },
  shellChainBadgeTextGold: { color: '#1F1205' },
  monkeyCrownTone: { backgroundColor: '#FFFBEB', borderColor: '#D97706' },
  monkeyCrownThirdText: { color: '#B45309', fontWeight: '900' },
  hareBeatChip: { gap: 6, minHeight: 34, minWidth: 162, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 2, borderBottomWidth: 3 },
  hareBeatPip: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 1, borderColor: INK, flexShrink: 0 },
  hareBeatCol: { flex: 1, flexShrink: 1, minWidth: 112, gap: 3 },
  hareBeatHeaderRow: { ...ROW_BETWEEN, gap: 4 },
  hareBeatLabel: { ...TABULAR, flexShrink: 1, fontWeight: '900', letterSpacing: 0.35 },
  harePocketTrack: { height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: INK, backgroundColor: '#F3F4F6', overflow: 'hidden', position: 'relative' },
  hareRushZone: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(245, 158, 11, 0.28)' },
  harePocketZone: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(16, 185, 129, 0.48)', borderLeftWidth: 2, borderRightWidth: 2, borderColor: '#065F46' },
  hareDragZone: { position: 'absolute', right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(220, 38, 38, 0.24)' },
  harePocketFill: { ...FILL_LEFT, opacity: 0.42 },
  hareNeedle: { position: 'absolute', left: 0, top: -1, bottom: -1, width: 4, marginLeft: -2, borderRadius: 2, backgroundColor: INK, borderWidth: 1, borderColor: COLORS.canvasWhite },
  statText: { ...TABULAR, flexShrink: 1, fontWeight: '900', color: INK, fontSize: 11 },
});
