/**
 * Canonical Shared Battle HUD Primitives & Layout Styles (`BattleHudShared.tsx`).
 * Single source of truth imported by `AdventureRun.tsx` and `BattleReplayStage.tsx`.
 */
import React, { useEffect, useRef } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { CraftIcon, NB3_ASSETS, PaperTextureLayer } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from '@/components/papercraft/nb3BattleUiAssets';
import { band } from '@/audio';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { ChallengeProgress } from '../engine/challenges';
import { fxClock, fxMs } from '../fx/clock';
import { CENTER, FILL_LEFT, FLEX_MIN, ROW, ROW_BETWEEN, TABULAR, paperPill, plateOffsets } from './armoryHudShared';
import { hitSlopFor, NOOP } from './PassiveChips';
import { INK } from './ui';

const PILL_EDGE_SM = { top: 6, right: 12, bottom: 7, left: 12 };
const PILL_EDGE_MD = { top: 7, right: 14, bottom: 8, left: 14 };
const NB3_TRANSPARENT = {
  backgroundColor: 'transparent', borderWidth: 0, borderBottomWidth: 0,
  overflow: 'visible' as const, shadowOpacity: 0, elevation: 0,
};

/** Foe HP bar: GPU-composited `scaleX` fill + delayed pale damage trail. */
export const HpBar: React.FC<{
  hp: number; max: number; endless?: boolean; rivalPacePct?: number | null; rivalName?: string;
  fromHp?: number; playNonce?: number; reduced?: boolean; hpSuffix?: string;
}> = ({ hp, max, endless, rivalPacePct = null, rivalName, fromHp, playNonce = 0, reduced = false, hpSuffix = '' }) => {
  const appActive = useAppActive();
  const osReducedMotion = useReducedMotion();
  const reducedMotion = reduced || osReducedMotion;
  const safeMax = Math.max(1, max);
  const pct = max > 0 ? Math.max(0, Math.min(1, hp / safeMax)) : 0;
  const fromPct = fromHp !== undefined ? Math.max(0, Math.min(1, fromHp / safeMax)) : pct;
  const isHighlightDrain = fromHp !== undefined;

  const fill = useSharedValue(isHighlightDrain ? fromPct : pct);
  const trail = useSharedValue(isHighlightDrain ? fromPct : pct);
  const trailTargetRef = useRef(pct);
  const trailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTrailTimer = () => {
    if (trailTimerRef.current) { clearTimeout(trailTimerRef.current); trailTimerRef.current = null; }
  };

  useEffect(() => {
    if (isHighlightDrain) {
      clearTrailTimer();
      cancelAnimation(fill); cancelAnimation(trail);
      if (!appActive || reducedMotion || Math.abs(fromPct - pct) < 0.001) {
        fill.value = pct; trail.value = pct; return;
      }
      fill.value = fromPct; trail.value = fromPct;
      fill.value = withDelay(180, withTiming(pct, { duration: fxMs(MS.move), easing: EASE.impact }));
      trail.value = withDelay(420, withTiming(pct, { duration: fxMs(MS.hero), easing: EASE.ui }));
      return;
    }

    const prevTarget = trailTargetRef.current;
    trailTargetRef.current = pct;
    if (!appActive || reducedMotion) {
      clearTrailTimer(); cancelAnimation(fill); cancelAnimation(trail);
      fill.value = pct; trail.value = pct; return;
    }

    fill.value = withTiming(pct, { duration: fxMs(60), easing: EASE.enter });
    if (pct > prevTarget) {
      clearTrailTimer(); cancelAnimation(trail); trail.value = pct;
    } else if (!trailTimerRef.current) {
      trailTimerRef.current = setTimeout(() => {
        trailTimerRef.current = null;
        trail.value = withTiming(trailTargetRef.current, { duration: fxMs(MS.move), easing: EASE.ui });
      }, fxMs(220));
    }
  }, [isHighlightDrain, fromPct, pct, playNonce, appActive, reducedMotion, fill, trail]);

  useEffect(() => () => { clearTrailTimer(); cancelAnimation(fill); cancelAnimation(trail); }, [fill, trail]);

  const fillStyle = useAnimatedStyle(() => ({ opacity: fill.value <= 0.001 ? 0 : 1, transform: [{ scaleX: Math.max(0.0001, fill.value) }] }));
  const trailStyle = useAnimatedStyle(() => ({ opacity: trail.value <= 0.001 ? 0 : 1, transform: [{ scaleX: Math.max(0.0001, trail.value) }] }));
  const shownHp = Math.max(0, Math.round(hp));
  const shownMax = Math.round(max);
  const fillBg = endless ? PAPER.crimson : pct > 0.5 ? '#C74941' : pct > 0.25 ? PAPER.terracotta : PAPER.crimsonDark;

  return (
    <View testID="run-foe-hp" style={battleHudStyles.hpTrack} accessibilityLabel={endless ? 'Foe health: endless' : `Foe health ${shownHp} of ${shownMax}`}>
      <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.battleHpFrame} slice={NB3_BATTLE_UI_SLICES.battleHpFrame.slice} edgeWidth={NB3_BATTLE_UI_SLICES.battleHpFrame.edgeWidth} style={battleHudStyles.hpFramePlate} />
      <View pointerEvents="none" style={battleHudStyles.hpFillClip}>
        <Animated.View testID="run-foe-hp-trail" style={[battleHudStyles.hpFill, battleHudStyles.hpTrail, trailStyle]} />
        <Animated.View testID="run-foe-hp-fill" style={[battleHudStyles.hpFill, { backgroundColor: fillBg }, fillStyle]}>
          <PaperTextureLayer tone="cream" opacity={0.22} />
          <View pointerEvents="none" style={battleHudStyles.hpFillGloss} />
          <View pointerEvents="none" style={battleHudStyles.hpFillShade} />
        </Animated.View>
        <View pointerEvents="none" style={battleHudStyles.hpTopCatchlight} />
      </View>
      {!endless && rivalPacePct !== null && (
        <View
          testID="run-rival-pace-pip"
          pointerEvents="none"
          accessibilityLabel={rivalName ? `${rivalName}'s pace marker` : 'Rival pace marker'}
          style={[battleHudStyles.rivalPacePip, { left: `${Math.max(2, Math.min(98, Math.round(rivalPacePct * 100)))}%` }]}
        />
      )}
      {endless ? (
        <Text style={[battleHudStyles.hpText, battleHudStyles.hpEndless]}>∞</Text>
      ) : (
        <View style={battleHudStyles.hpTextPill} pointerEvents="none">
          <Text style={battleHudStyles.hpText} numberOfLines={1}>{`${shownHp} / ${shownMax}${hpSuffix}`}</Text>
        </View>
      )}
    </View>
  );
};

/** The ★★★ goal strip under the fight; pops on progress and turns teal when met. */
export const ChallengeStrip: React.FC<{
  text: string; met: boolean; failed: boolean; starLabel?: string;
  secondaryGoal?: ChallengeProgress; secondaryStarLabel?: string;
  guardPress?: boolean; noBottomBleed?: boolean; onPress?: () => void;
}> = ({ text, met, failed, starLabel, secondaryGoal, secondaryStarLabel, guardPress = false, noBottomBleed = false, onPress }) => {
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const pop = useSharedValue(1);
  const first = useRef(true);
  const prevMetRef = useRef({ star2: Boolean(secondaryGoal?.met), star3: met });
  const secText = secondaryGoal?.text ?? '';
  const secMet = secondaryGoal?.met ?? false;
  const secFailed = secondaryGoal?.failed ?? false;

  useEffect(() => {
    if (first.current) { first.current = false; prevMetRef.current = { star2: secMet, star3: met }; return; }
    const prev = prevMetRef.current;
    prevMetRef.current = { star2: secMet, star3: met };
    const newlyStar2 = Boolean(secondaryGoal) && secMet && !prev.star2;
    const newlyStar3 = met && !prev.star3;
    const allMetNow = secondaryGoal ? secMet && met : met;
    if (failed && (!secondaryGoal || secFailed)) return;
    if (!reducedMotion) {
      cancelAnimation(pop);
      const settle = fxClock.slow > 1 ? withTiming(1, { duration: fxMs(MS.quick), easing: EASE.enterSoft }) : withSpring(1, SPRING.snappy);
      pop.value = withSequence(withTiming(allMetNow || newlyStar2 || newlyStar3 ? 1.08 : 1.04, { duration: fxMs(80), easing: EASE.enter }), settle);
    }
    if (secondaryGoal) {
      if (allMetNow && (newlyStar2 || newlyStar3)) band.cue('star', { amount: 3 });
      else if (newlyStar2 || newlyStar3) band.cue('star', { amount: 2 });
    } else if (newlyStar3) {
      band.cue('star', { amount: 3 });
    }
    return () => cancelAnimation(pop);
  }, [text, met, failed, secText, secMet, secFailed, secondaryGoal, reducedMotion, pop]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const secTag = secondaryStarLabel ? `${secondaryStarLabel}★` : '★★';
  const priTag = starLabel ? `${starLabel}★` : '★★★';
  const scaledFs = { fontSize: scaleText(11, textScale) };
  const a11yLabel = secondaryGoal
    ? `Optional challenge (${secTag}): ${secText}${secMet ? ', done' : ''}. Optional challenge (${priTag}): ${text}${met ? ', done' : ''}`
    : starLabel
      ? `Optional challenge (${priTag}): ${text}${met ? ', done' : ''}`
      : `Optional challenge: ${text}${met ? ', done' : ''}`;

  const renderDualRow = (testID: string, tag: string, rowText: string, rowMet: boolean, rowFailed: boolean) => (
    <View testID={testID} style={[battleHudStyles.challenge, rowMet && battleHudStyles.challengeMet, rowFailed && { opacity: 0.55 }]}>
      <PaperTextureLayer tone="cream" opacity={0.34} borderRadius={6} />
      <Text style={battleHudStyles.challengeStar}>{tag}</Text>
      <Text style={[battleHudStyles.challengeText, scaledFs, rowFailed && { textDecorationLine: 'line-through' }]} numberOfLines={1}>{rowText}</Text>
      {rowMet && <CraftIcon name="check-badge" size={14} />}
    </View>
  );

  return (
    <TouchableOpacity
      testID="run-challenge"
      onPress={guardPress ? NOOP : onPress}
      onLongPress={guardPress ? onPress : undefined}
      delayLongPress={250}
      hitSlop={hitSlopFor(180, secondaryGoal ? 44 : 24, noBottomBleed)}
      disabled={!onPress}
      activeOpacity={guardPress ? 1 : 0.75}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={a11yLabel}
    >
      {secondaryGoal ? (
        <Animated.View style={[battleHudStyles.dualChallengeWrap, style]}>
          {renderDualRow('run-challenge-star2', secTag, secText, secMet, secFailed)}
          {renderDualRow('run-challenge-star3', priTag, text, met, failed)}
        </Animated.View>
      ) : (
        <Animated.View style={[battleHudStyles.challenge, met && battleHudStyles.challengeMet, failed && { opacity: 0.55 }, style]}>
          <PaperTextureLayer tone="cream" opacity={0.34} borderRadius={6} />
          <CraftIcon name={failed ? 'star-empty' : 'star'} size={13} />
          {starLabel ? <Text style={battleHudStyles.challengeStar}>{starLabel}</Text> : null}
          <Text style={[battleHudStyles.challengeText, scaledFs, failed && { textDecorationLine: 'line-through' }]} numberOfLines={1}>{text}</Text>
          {met && <CraftIcon name="check-badge" size={14} />}
        </Animated.View>
      )}
    </TouchableOpacity>
  );
};

/** Your hearts pill, under or beside your fighter on stage. */
export const Hearts: React.FC<{
  hearts: number; max: number; compact?: boolean; showYouLabel?: boolean; inlineCompact?: boolean;
}> = ({ hearts, max, compact = false, showYouLabel = false, inlineCompact = compact }) => {
  const iconSize = compact ? 13 : 16;
  const compactCount = max > 5 || (compact && max > 3);
  return (
    <View
      style={[battleHudStyles.heartsPill, compact && battleHudStyles.heartsPillCompact, inlineCompact && battleHudStyles.heartsPillInline]}
      accessibilityLabel={`Your hearts: ${hearts} of ${max}`}
    >
      <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.battleHudPill} slice={NB3_BATTLE_UI_SLICES.battleHudPill.slice} edgeWidth={PILL_EDGE_SM} style={battleHudStyles.hudPillPlate} />
      {showYouLabel && <Text style={battleHudStyles.heartsYouTag}>YOU</Text>}
      {compactCount ? (
        <>
          <CraftIcon name="heart" size={iconSize} />
          <Text style={[battleHudStyles.heartsText, compact && battleHudStyles.heartsTextCompact]}>{hearts}/{max}</Text>
        </>
      ) : (
        Array.from({ length: max }).map((_, i) => (
          <View key={i} style={i < hearts ? undefined : battleHudStyles.heartEmpty}>
            <CraftIcon name="heart" size={iconSize} />
          </View>
        ))
      )}
    </View>
  );
};

/** Concise 1-token summary for the compact portrait ★★★ pill. */
export const shortChallengeBadge = (text: string, met: boolean, failed: boolean): string => {
  if (met) return '✓';
  if (failed) return '✕';
  const frac = text.match(/\b(\d+\s*\/\s*\d+)\b/);
  if (frac) return frac[1].replace(/\s+/g, '');
  const secs = text.match(/\b(\d+s)\b/i);
  return secs ? secs[1] : 'Goal';
};

/** Compact ★★★ progress pill used in Band 1 or Band 4. */
export const CompactChallengePill: React.FC<{
  text: string; met: boolean; failed: boolean; starLabel?: string;
  guardPress?: boolean; noBottomBleed?: boolean; tall?: boolean; onPress?: () => void;
}> = ({ text, met, failed, starLabel, guardPress = false, noBottomBleed = false, tall = false, onPress }) => {
  const reducedMotion = useReducedMotion();
  const pop = useSharedValue(1);
  const first = useRef(true);
  const prevMet = useRef(met);

  useEffect(() => {
    if (first.current) { first.current = false; prevMet.current = met; return; }
    const newlyMet = !prevMet.current && met;
    prevMet.current = met;
    if (failed) return;
    if (!reducedMotion) {
      cancelAnimation(pop);
      const settle = fxClock.slow > 1 ? withTiming(1, { duration: fxMs(MS.quick), easing: EASE.enterSoft }) : withSpring(1, SPRING.snappy);
      pop.value = withSequence(withTiming(met ? 1.12 : 1.06, { duration: fxMs(80), easing: EASE.enter }), settle);
    }
    if (newlyMet) band.cue('star', { amount: 3 });
    return () => cancelAnimation(pop);
  }, [text, met, failed, reducedMotion, pop]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <TouchableOpacity
      testID="run-challenge"
      onPress={guardPress ? NOOP : onPress}
      onLongPress={guardPress ? onPress : undefined}
      delayLongPress={250}
      hitSlop={hitSlopFor(56, tall ? 29 : 22, noBottomBleed)}
      disabled={!onPress}
      activeOpacity={guardPress ? 1 : 0.75}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`Three star goal: ${text}${met ? ', done' : ''}`}
    >
      <Animated.View style={[battleHudStyles.compactChallengePill, tall && battleHudStyles.compactChallengePillTall, !met && battleHudStyles.compactChallengePillNb3, met && battleHudStyles.challengeMet, failed && { opacity: 0.55 }, style]}>
        {!met ? (
          <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.battleHudPill} slice={NB3_BATTLE_UI_SLICES.battleHudPill.slice} edgeWidth={PILL_EDGE_MD} style={battleHudStyles.hudPillPlate} />
        ) : (
          <PaperTextureLayer tone="cream" opacity={0.34} borderRadius={tall ? 8 : 999} />
        )}
        <View style={battleHudStyles.compactChallengeStars}>
          <View style={tall ? battleHudStyles.nb3StarTall : battleHudStyles.nb3StarSmall}>
            <Image source={failed ? NB3_ASSETS.mapIconStarEmpty : NB3_ASSETS.mapIconStar} resizeMode="contain" accessibilityIgnoresInvertColors style={battleHudStyles.nb3FullImg} />
          </View>
          {starLabel ? <Text style={battleHudStyles.challengeStar}>{starLabel}</Text> : null}
        </View>
        <Text style={[battleHudStyles.compactChallengeVal, met && battleHudStyles.compactChallengeValMet, failed && { textDecorationLine: 'line-through' }]} numberOfLines={1}>
          {shortChallengeBadge(text, met, failed)}
        </Text>
      </Animated.View>
    </TouchableOpacity>
  );
};

/** 3-tier remaining-moves badge escalating visually at <= 4 (orange) and <= 2 (crimson). */
export const MovesLeftBadge: React.FC<{ movesLeft: number; effects: boolean; compact?: boolean }> = ({
  movesLeft, effects, compact = false,
}) => {
  const reducedMotion = useReducedMotion();
  const pop = useSharedValue(1);
  const prevMovesRef = useRef(movesLeft);

  useEffect(() => {
    const prev = prevMovesRef.current;
    prevMovesRef.current = movesLeft;
    if (movesLeft >= prev || !effects || reducedMotion) return;
    cancelAnimation(pop);
    pop.value = withSequence(withTiming(movesLeft <= 2 ? 1.16 : 1.09, { duration: 75, easing: EASE.enter }), withSpring(1, SPRING.snappy));
    return () => cancelAnimation(pop);
  }, [movesLeft, effects, reducedMotion, pop]);
  useEffect(() => () => cancelAnimation(pop), [pop]);

  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const isCritical = movesLeft <= 2;
  const isLow = !isCritical && movesLeft <= 4;
  const label = compact ? (movesLeft === 1 ? 'LAST!' : 'MOVES') : movesLeft === 1 ? 'LAST MATCH!' : isCritical ? 'MATCHES LEFT!' : 'MATCHES LEFT';
  const useNb3CalmPill = !isLow && !isCritical;

  return (
    <Animated.View
      testID="run-moves-left"
      style={[battleHudStyles.movesBadge, compact && battleHudStyles.movesBadgeCompact, useNb3CalmPill && battleHudStyles.movesBadgeNb3, isLow && battleHudStyles.movesBadgeLow, isCritical && battleHudStyles.movesBadgeCritical, animStyle]}
      accessibilityLabel={`${movesLeft} ${movesLeft === 1 ? 'Match' : 'Matches'} left`}
    >
      {useNb3CalmPill ? (
        <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.battleHudPill} slice={NB3_BATTLE_UI_SLICES.battleHudPill.slice} edgeWidth={PILL_EDGE_MD} style={battleHudStyles.hudPillPlate} />
      ) : !isCritical ? (
        <PaperTextureLayer tone="cream" opacity={0.38} borderRadius={999} />
      ) : null}
      <View style={[battleHudStyles.movesCountPill, compact && battleHudStyles.movesCountPillCompact, isLow && battleHudStyles.movesCountPillLow, isCritical && battleHudStyles.movesCountPillCritical]}>
        <Text style={[battleHudStyles.movesCountText, isLow && battleHudStyles.movesCountTextLow, isCritical && battleHudStyles.movesCountTextCritical]}>{movesLeft}</Text>
      </View>
      <Text style={[battleHudStyles.movesLabelText, isLow && battleHudStyles.movesLabelTextLow, isCritical && battleHudStyles.movesLabelTextCritical]} numberOfLines={1}>{label}</Text>
    </Animated.View>
  );
};

const statusPill = (bg: string, borderColor: string) =>
  paperPill(bg, borderColor, { gap: 3, minHeight: 22, maxWidth: '100%', paddingHorizontal: 6.5, paddingVertical: 1.5 });
const statusPillText = (color: string, fontWeight: '800' | '900' = '900') =>
  ({ ...TABULAR, flexShrink: 1, fontSize: 11, fontWeight, color });

/** Exact canonical portrait/battle HUD styles shared between `AdventureRun` and `BattleReplayStage`. */
export const battleHudStyles = StyleSheet.create({
  root: { flex: 1 },
  hud: { backgroundColor: PAPER.cream, borderBottomWidth: 1.5, borderBottomColor: PAPER.kraftDark, paddingHorizontal: 8, paddingTop: 3, paddingBottom: 3, gap: 3, zIndex: 20 },
  hudCompact: { paddingTop: 2.5, paddingBottom: 2, gap: 2 },
  hudTop: { ...ROW, gap: 6 },
  foeNameRow: { ...ROW_BETWEEN, gap: 5 },
  foeNameGroup: { ...ROW, ...FLEX_MIN, gap: 4 },
  foeName: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14, color: INK, flexShrink: 1 },
  bossTag: { fontWeight: '900', fontSize: 11, letterSpacing: 0.8, color: INK, backgroundColor: PAPER.gold, borderWidth: 1.2, borderColor: PAPER.goldEdge, borderRadius: 4, paddingHorizontal: 4.5, overflow: 'hidden' },
  wave: { ...TABULAR, fontWeight: '900', fontSize: 11, color: PAPER.inkMuted, letterSpacing: 0.3 },
  hudTopRight: { ...ROW, gap: 4, flexShrink: 0 },
  topClockPill: paperPill(PAPER.cream, PAPER.kraftDark, { justifyContent: 'center', gap: 2.5, minWidth: 42, height: 21, paddingHorizontal: 6, borderWidth: 1.25, borderBottomWidth: 2, flexShrink: 0, ...PAPER_SHADOW.sm }),
  topClockText: { ...TABULAR, fontSize: 11, fontWeight: '900', color: INK },
  topClockTextWarn: { color: PAPER.crimsonDark },
  hpTrack: { ...CENTER, position: 'relative', height: 22, borderRadius: 9, backgroundColor: 'transparent', overflow: 'visible' },
  hpFramePlate: plateOffsets(-2, -3, -3, -3),
  hpFillClip: { position: 'absolute', top: 3, bottom: 3.5, left: 4, right: 4, borderRadius: 6, overflow: 'hidden', zIndex: 1 },
  hudPillPlate: plateOffsets(-2, -3, -3, -3),
  nb3FullImg: { width: '100%', height: '100%' },
  nb3StarTall: { width: 13.5, height: 13.5 },
  nb3StarSmall: { width: 11.5, height: 11.5 },
  hpTopCatchlight: { position: 'absolute', top: 0, left: 0, right: 0, height: 2, backgroundColor: 'rgba(42, 24, 12, 0.22)' },
  hpFillGloss: { position: 'absolute', top: 1.5, left: 2, right: 2, height: 4, borderRadius: 3, backgroundColor: 'rgba(255, 245, 236, 0.22)' },
  hpFillShade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 3.5, backgroundColor: 'rgba(64, 20, 14, 0.24)' },
  hpFill: { ...FILL_LEFT, overflow: 'hidden' },
  rivalPacePip: { position: 'absolute', top: 1, bottom: 1, width: 4, marginLeft: -2, borderRadius: 2, backgroundColor: PAPER.gold, borderWidth: 1, borderColor: INK, zIndex: 4 },
  hpTrail: { backgroundColor: PAPER.goldLight },
  hpTextPill: { paddingHorizontal: 7, paddingVertical: 0.5, zIndex: 5 },
  hpText: { ...TABULAR, flexShrink: 1, textAlign: 'center', fontWeight: '900', fontSize: 12, color: '#FFFDF7', textShadowColor: 'rgba(44, 22, 12, 0.58)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1.5 },
  hpEndless: { fontSize: 15, lineHeight: 16, color: COLORS.canvasWhite },
  stage: { borderRadius: 11, borderWidth: 2, borderBottomWidth: 3, borderColor: PAPER.kraftRim, borderBottomColor: PAPER.corrugated, paddingHorizontal: 8, paddingTop: 3, paddingBottom: 5, overflow: 'visible', ...PAPER_SHADOW.sm },
  stageCompact: { borderRadius: 9, paddingHorizontal: 7, paddingTop: 2, paddingBottom: 4 },
  stageClip: { ...StyleSheet.absoluteFillObject, borderRadius: 10, overflow: 'hidden' },
  stageFloor: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  stageSide: { alignItems: 'center', gap: 2 },
  stageSideCompact: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  heroStageMeta: { flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-end', gap: 2.5, paddingBottom: 2, flexShrink: 1 },
  heroStageChips: { ...ROW, gap: 3, flexWrap: 'nowrap' },
  stageMicroChip: paperPill(PAPER.stickerWhite, '#D2C0A4', { gap: 2.5, height: 22, paddingHorizontal: 6, borderBottomWidth: 2, ...PAPER_SHADOW.sm }),
  stageMiddle: { ...CENTER, ...FLEX_MIN, alignSelf: 'stretch', paddingBottom: 3 },
  stageMiddleCompact: { justifyContent: 'flex-start', paddingTop: 2, paddingBottom: 10 },
  counters: { ...ROW, justifyContent: 'center', flexWrap: 'wrap', columnGap: 5, rowGap: 1, paddingHorizontal: 4 },
  comboPill: { backgroundColor: COLORS.orangeSurface, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6, paddingVertical: 0.5 },
  comboText: { ...TABULAR, fontSize: 11.5, fontWeight: '900', color: COLORS.canvasWhite },
  foeStageWrap: { position: 'relative', alignItems: 'center', justifyContent: 'flex-end' },
  bossShadowHalo: { position: 'absolute', bottom: -1, backgroundColor: 'rgba(18, 18, 18, 0.32)' },
  heartsPill: { ...ROW, position: 'relative', gap: 3, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: 'transparent', overflow: 'visible' },
  heartEmpty: { opacity: 0.24 },
  heartsPillCompact: { paddingHorizontal: 5, paddingVertical: 1 },
  heartsPillInline: { marginBottom: 3, marginLeft: 2 },
  heartsYouTag: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5, color: COLORS.tealSurface, marginRight: 2 },
  heartsText: { ...TABULAR, fontWeight: '900', color: INK, fontSize: 11 },
  heartsTextCompact: { fontSize: 11 },
  actionDockRow: { ...ROW_BETWEEN, gap: 6 },
  actionDockRight: { ...ROW, gap: 4, flexShrink: 0 },
  coinChipQuiet: { ...ROW, gap: 2.5, paddingHorizontal: 3 },
  coinChipText: { ...TABULAR, flexShrink: 1, fontFamily: MONO_FONT, fontWeight: '900', color: INK, fontSize: 11 },
  statusParryRow: { ...ROW, gap: 5 },
  statText: statusPillText(INK),
  statWarn: { backgroundColor: '#FFE1DE', borderColor: COLORS.impactRed },
  shieldChip: { backgroundColor: PAPER.stickerWhite, borderColor: '#D2C0A4', borderBottomColor: '#AE9676' },
  shieldChipText: { color: INK },
  synergyRow: { ...ROW, gap: 3.5, flexWrap: 'wrap' },
  purityChip: statusPill(COLORS.paperBeige, INK),
  purityChipHot: { backgroundColor: '#CCFBF1', borderColor: '#0F766E' },
  purityChipText: statusPillText(INK, '800'),
  shadingOverrideChip: statusPill('#EDE9FE', '#6D28D9'),
  shadingOverrideText: statusPillText('#4C1D95'),
  slotPowerHudChip: statusPill('#FEF3C7', '#B45309'),
  slotPowerHudText: statusPillText('#78350F'),
  dualChallengeWrap: { gap: 2.5 },
  challenge: { ...ROW, position: 'relative', gap: 5, minHeight: 23, backgroundColor: PAPER.cream, borderRadius: 7, borderWidth: 1.25, borderBottomWidth: 2, borderColor: PAPER.kraftDark, borderStyle: 'dashed', paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden', ...PAPER_SHADOW.sm },
  challengeMet: { backgroundColor: '#D8EFE8', borderColor: PAPER.teal, borderStyle: 'solid' },
  challengeStar: { color: '#E5A910', fontSize: 11, fontWeight: '900' },
  challengeText: { ...TABULAR, flex: 1, fontSize: 11, fontWeight: '800', color: INK },
  compactChallengePill: paperPill(PAPER.stickerWhite, '#CBB38E', { position: 'relative', justifyContent: 'center', gap: 3.5, height: 22, paddingHorizontal: 7, borderBottomWidth: 2.5, borderBottomColor: '#A38660', flexShrink: 0, overflow: 'hidden', ...PAPER_SHADOW.sm }),
  compactChallengePillNb3: NB3_TRANSPARENT,
  compactChallengeStars: { ...ROW, position: 'relative', zIndex: 2, gap: 0.5 },
  compactChallengePillTall: { height: 31, borderRadius: 9, paddingHorizontal: 9.5, borderWidth: 1.5, borderBottomWidth: 2.8, borderColor: '#CBB38E', borderBottomColor: '#A38660', backgroundColor: PAPER.stickerWhite },
  compactChallengeVal: { ...TABULAR, position: 'relative', zIndex: 2, flexShrink: 1, fontSize: 11.5, fontWeight: '900', color: INK },
  compactChallengeValMet: { color: PAPER.teal },
  movesBadge: paperPill('#FAF3E4', '#C5AA84', { position: 'relative', gap: 5, minHeight: 28, paddingLeft: 4, paddingRight: 9, paddingVertical: 2, borderTopWidth: 1.5, borderBottomWidth: 2.5, borderTopColor: '#D4BE9B', borderBottomColor: '#9E805A', flexShrink: 0, overflow: 'hidden', ...PAPER_SHADOW.sm }),
  movesBadgeNb3: { ...NB3_TRANSPARENT, borderTopWidth: 0 },
  movesBadgeCompact: { gap: 4.5, minHeight: 23, paddingLeft: 2.5, paddingRight: 8, paddingVertical: 1.5, borderWidth: 1.4, borderTopWidth: 1.4, borderBottomWidth: 2.2 },
  movesBadgeLow: { backgroundColor: '#FCE6CE', borderColor: PAPER.terracotta, borderTopColor: '#E38B55', borderBottomColor: '#9E4A19' },
  movesBadgeCritical: { backgroundColor: PAPER.crimson, borderColor: PAPER.crimsonDark, borderTopColor: '#9E2D28', borderBottomColor: '#6E1A18' },
  movesCountPill: { ...CENTER, minWidth: 23, height: 22, borderRadius: 11, paddingHorizontal: 5.5, backgroundColor: '#B59870', borderWidth: 1, borderColor: '#91744F' },
  movesCountPillCompact: { minWidth: 20, height: 18, borderRadius: 9, paddingHorizontal: 4.5 },
  movesCountPillLow: { backgroundColor: PAPER.terracotta, borderColor: '#9E4A19' },
  movesCountPillCritical: { backgroundColor: PAPER.cream, borderColor: PAPER.crimsonDark },
  movesCountText: { ...TABULAR, fontSize: 12, fontWeight: '900', color: '#FFFDF7' },
  movesCountTextLow: { color: '#FFFDF7' },
  movesCountTextCritical: { color: PAPER.crimsonDark },
  movesLabelText: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.45, color: INK },
  movesLabelTextLow: { color: '#8A340E' },
  movesLabelTextCritical: { color: '#FFFDF7' },
  boardWrap: { ...FLEX_MIN, minHeight: 0, paddingHorizontal: 4, paddingTop: 8, paddingBottom: 4 },
  boardWrapCompact: CENTER,
  boardInner: { flex: 1, width: '100%', minHeight: 0, position: 'relative' },
  boardInnerPortraitClip: { overflow: 'hidden' },
  boardGrid: { flex: 1, flexDirection: 'column', padding: 5, gap: 5, backgroundColor: '#EFE6D5', minHeight: 0 },
  boardRow: { flex: 1, flexDirection: 'row', gap: 5, minHeight: 0 },
  cardSlot: { ...FLEX_MIN, minHeight: 0, height: '100%', maxHeight: '100%', position: 'relative' },
  emptiedSlot: { flex: 1, borderRadius: 12, backgroundColor: 'rgba(56, 56, 56, 0.05)' },
  frozen: paperPill('#DBEAFE', '#1D4ED8', { position: 'absolute', top: 10, alignSelf: 'center', zIndex: 60, gap: 6, borderWidth: 2, paddingHorizontal: 12, paddingVertical: 4 }),
  frozenText: { ...TABULAR, fontWeight: '900', fontSize: 12, color: '#1D4ED8', letterSpacing: 1 },
});
