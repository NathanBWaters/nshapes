/**
 * Pure stat-diff preview & celebratory upgrade visualization shared across
 * Shop Armory Wares, Shop Forge, Reward Drafts, Campfire Forge, and WeaponExplainer.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { WeaponArtIcon } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Weapon } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, OVERLAP, SCALE, SPRING, STAGGER, exitMs, reducedFadeMs, reducedStaggerDelay, stayTiming } from '@/utils/motion';
import { armoryBaseWeapon, getArmoryWeapon } from '../data/armory';
import { MAX_WEAPON_LEVEL } from '../data/weaponStats';
import { weaponLevelDiff, type WeaponStatDelta } from '../ui/weaponUpgradeDiff';
import { CENTER, FILL_LEFT, FLEX_MIN, HIT_SLOP_6, ROW, TABULAR, paperBox, paperPill } from './armoryHudShared';
import { TactilePressable } from './ui';

const MOTION_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const formatBreakpointSummary = (bp: ReturnType<typeof weaponLevelDiff>['nextBreakpoint']): string | null =>
  bp ? bp.changes.map(c => `${c.label} ${c.fromText} → ${c.toText} (${c.deltaText})`).join(' · ') : null;

export interface WeaponUpgradePreviewStripProps {
  weapon: Weapon; fromLevel: number; toLevel: number; tuning?: Record<string, number>; compact?: boolean; testID?: string;
}

export const WeaponUpgradePreviewStrip: React.FC<WeaponUpgradePreviewStripProps> = ({
  weapon, fromLevel, toLevel, tuning, compact = false, testID,
}) => {
  const base = useMemo(() => armoryBaseWeapon(weapon.id) ?? weapon, [weapon]);
  const diff = useMemo(() => weaponLevelDiff(base, fromLevel, toLevel, tuning), [base, fromLevel, toLevel, tuning]);
  if (diff.toLevel <= diff.fromLevel) return null;

  const isStep = diff.changes.length === 0;
  const nextSummary = formatBreakpointSummary(diff.nextBreakpoint);
  return (
    <View testID={testID} style={[st.previewBox, isStep && st.previewBoxStep, compact && st.previewBoxCompact]}>
      <View style={st.previewHead}>
        <Icon name="delapouite/upgrade" size={12} color={isStep ? '#B45309' : '#0F766E'} noShadow />
        <Text style={[st.previewEyebrow, isStep && st.previewEyebrowStep]}>{isStep ? `LEVEL ${diff.fromLevel} → ${diff.toLevel} STEPPING STONE` : 'UPGRADE REWARDS'}</Text>
        <View style={[st.previewLvPill, isStep && st.previewLvPillStep]}>
          <Text style={[st.previewLvText, isStep && st.previewLvTextStep]}>{`Lv ${diff.fromLevel} → Lv ${diff.toLevel}`}</Text>
        </View>
      </View>
      {!isStep ? (
        <View style={st.previewChips}>
          {diff.changes.map(c => (
            <View key={c.key} style={st.previewChip}>
              <Text style={st.previewChipLabel}>
                {`${c.label}: `}<Text style={st.previewChipOld}>{c.fromText}</Text>{' → '}<Text style={st.previewChipNew}>{c.toText}</Text>
              </Text>
              <View style={st.previewDeltaBadge}><Text style={st.previewDeltaText}>{c.deltaText}</Text></View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={st.stepNote}>
          {diff.nextBreakpoint && nextSummary ? `No stat jump on this level — next boost at Lv ${diff.nextBreakpoint.level}: ${nextSummary}.` : 'Advances weapon toward Mastered Level 5.'}
        </Text>
      )}
    </View>
  );
};

export interface WeaponUpgradeCelebrationProps {
  weapon: Weapon; fromLevel: number; toLevel: number; tuning?: Record<string, number>;
  sourceLabel?: string; onDismiss?: () => void; testID?: string;
}

export const WeaponUpgradeCelebration: React.FC<WeaponUpgradeCelebrationProps> = ({
  weapon, fromLevel, toLevel, tuning, sourceLabel = 'WEAPON UPGRADED!', onDismiss, testID,
}) => {
  const reduced = useReducedMotion();
  const base = useMemo(() => armoryBaseWeapon(weapon.id) ?? weapon, [weapon]);
  const upgradedWeapon = useMemo(() => getArmoryWeapon(weapon.id, { [weapon.id]: { level: toLevel, tuning: tuning ?? {} } }) ?? weapon, [weapon, toLevel, tuning]);
  const diff = useMemo(() => weaponLevelDiff(base, fromLevel, toLevel, tuning), [base, fromLevel, toLevel, tuning]);

  const cardScale = useSharedValue(MOTION_INSTANT || reduced ? 1 : 0.94);
  const cardOp = useSharedValue(MOTION_INSTANT ? 1 : 0);
  const avatarScale = useSharedValue(MOTION_INSTANT || reduced ? 1 : 0.86);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissingRef = useRef(false);

  useEffect(() => () => {
    if (dismissTimerRef.current) { clearTimeout(dismissTimerRef.current); dismissTimerRef.current = null; }
  }, []);

  useEffect(() => {
    dismissingRef.current = false;
    if (dismissTimerRef.current) { clearTimeout(dismissTimerRef.current); dismissTimerRef.current = null; }
    if (MOTION_INSTANT) { cardScale.value = 1; cardOp.value = 1; avatarScale.value = 1; return; }
    cardOp.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.quick) : MS.quick, easing: EASE.ui });
    if (reduced) { cardScale.value = 1; avatarScale.value = 1; }
    else {
      cardScale.value = withSpring(1, SPRING.playful);
      avatarScale.value = 0.86;
      avatarScale.value = withSequence(
        withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(1, SPRING.snappy),
      );
    }
    return () => { cancelAnimation(cardScale); cancelAnimation(cardOp); cancelAnimation(avatarScale); };
  }, [reduced, fromLevel, toLevel, weapon.id, cardScale, cardOp, avatarScale]);

  const handleDismiss = () => {
    if (!onDismiss || dismissingRef.current) return;
    if (MOTION_INSTANT) { onDismiss(); return; }
    dismissingRef.current = true;
    const outDur = exitMs(reduced ? reducedFadeMs(MS.quick) : MS.quick);
    cardOp.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft });
    if (!reduced) cardScale.value = withTiming(0.95, { duration: outDur, easing: EASE.exitSoft });
    dismissTimerRef.current = setTimeout(() => {
      dismissTimerRef.current = null;
      onDismiss();
    }, outDur);
  };

  const cardAnim = useAnimatedStyle(() => ({ opacity: cardOp.value, transform: [{ scale: cardScale.value }] }));
  const avatarAnim = useAnimatedStyle(() => ({ transform: [{ scale: avatarScale.value }] }));
  const nextSummary = formatBreakpointSummary(diff.nextBreakpoint);

  return (
    <Animated.View style={[st.celebCard, cardAnim]} testID={testID}>
      <View style={st.celebHeader}>
        <Animated.View style={avatarAnim}><WeaponArtIcon weaponId={upgradedWeapon.id} fallbackIcon={upgradedWeapon.icon} size={44} /></Animated.View>
        <View style={[FLEX_MIN, { gap: 3 }]}>
          <View style={st.celebEyebrowRow}><Icon name="delapouite/sparkles" size={13} color="#0F766E" noShadow /><Text style={st.celebEyebrow}>{sourceLabel}</Text></View>
          <View style={st.celebTitleRow}>
            <Text style={st.celebName} numberOfLines={1}>{upgradedWeapon.name}</Text>
            <View style={st.celebLevelPill}><Text style={st.celebLevelText}>{`Level ${diff.fromLevel} → Level ${diff.toLevel}`}</Text></View>
            {diff.toLevel >= MAX_WEAPON_LEVEL && <View style={st.celebMaxPill}><Text style={st.celebMaxText}>MAX</Text></View>}
          </View>
        </View>
        {onDismiss && (
          <TactilePressable testID={testID ? `${testID}-dismiss` : undefined} accessibilityRole="button" accessibilityLabel="Dismiss upgrade summary" onPress={handleDismiss} hitSlop={HIT_SLOP_6} translateY={BTN_PRESS.smallTranslateY} style={st.dismissBtn}>
            <Text style={st.dismissText}>✕</Text>
          </TactilePressable>
        )}
      </View>
      {diff.changes.length > 0 ? (
        <View style={st.celebRows}>
          {diff.changes.map((c, idx) => (
            <AnimatedDeltaStatRow
              key={`${weapon.id}-${c.key}-${diff.fromLevel}-${diff.toLevel}`}
              stat={c}
              reduced={reduced}
              delayMs={OVERLAP.uiContentMs + reducedStaggerDelay(idx, diff.changes.length, STAGGER.item, reduced)}
            />
          ))}
        </View>
      ) : (
        <View style={st.celebStepBox}>
          <Text style={st.stepNote}>
            {diff.nextBreakpoint && nextSummary ? `Foundation level locked in! Next stat jump at Lv ${diff.nextBreakpoint.level}: ${nextSummary}.` : `${upgradedWeapon.name} reached Level ${diff.toLevel}!`}
          </Text>
        </View>
      )}
    </Animated.View>
  );
};

const AnimatedDeltaStatRow: React.FC<{ stat: WeaponStatDelta; reduced: boolean; delayMs?: number }> = ({ stat, reduced, delayMs = 0 }) => {
  const maxVal = stat.maxValue > 0 ? stat.maxValue : Math.max(stat.to, 1);
  const fromFrac = Math.max(0.04, Math.min(1, stat.from / maxVal));
  const toFrac = Math.max(fromFrac, Math.min(1, stat.to / maxVal));
  const fillScale = useSharedValue(MOTION_INSTANT || reduced ? toFrac : fromFrac);
  useEffect(() => {
    if (MOTION_INSTANT || reduced) { fillScale.value = toFrac; return; }
    fillScale.value = fromFrac;
    const timing = withTiming(toFrac, { duration: MS.move, easing: EASE.enter });
    fillScale.value = delayMs > 0 ? withDelay(delayMs, timing) : timing;
    return () => cancelAnimation(fillScale);
  }, [reduced, fromFrac, toFrac, delayMs, fillScale]);
  const fillAnim = useAnimatedStyle(() => ({ transform: [{ scaleX: fillScale.value }] }));
  return (
    <View style={st.deltaRow}>
      <View style={st.deltaTop}>
        <Text style={st.deltaLabel} numberOfLines={1}>{stat.label}</Text>
        <View style={st.deltaValues}>
          <Text style={st.deltaOld}>{stat.fromText}</Text><Text style={st.deltaArrow}>→</Text><Text style={st.deltaNew}>{stat.toText}</Text>
          <View style={st.deltaPill}><Text style={st.deltaPillText}>{stat.deltaText}</Text></View>
        </View>
      </View>
      <View style={st.barTrack}>
        <Animated.View style={[st.barGainFill, fillAnim]} />
        <View style={[st.barOldFill, { transform: [{ scaleX: fromFrac }] }]} />
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  previewBox: paperBox('#EAF6F2', PAPER.teal, 10, { borderStyle: 'dashed', paddingHorizontal: 10, paddingVertical: 8, gap: 5 }),
  previewBoxCompact: { paddingHorizontal: 8, paddingVertical: 6, gap: 4 },
  previewBoxStep: { backgroundColor: '#FCF3D6', borderColor: PAPER.goldDark },
  previewHead: { ...ROW, gap: 5, flexWrap: 'wrap' },
  previewEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7, color: PAPER.teal },
  previewEyebrowStep: { color: '#7C4B08' },
  previewLvPill: { marginLeft: 'auto', backgroundColor: '#D2EFE6', borderRadius: 999, borderWidth: 1, borderColor: PAPER.teal, paddingHorizontal: 6.5, paddingVertical: 1.5 },
  previewLvPillStep: { backgroundColor: '#FDE8B0', borderColor: PAPER.goldDark },
  previewLvText: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: PAPER.teal },
  previewLvTextStep: { color: '#7C4B08' },
  previewChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  previewChip: { ...ROW, flexWrap: 'wrap', gap: 5, backgroundColor: PAPER.cream, borderRadius: 7, borderWidth: 1, borderColor: '#A9D6C9', paddingHorizontal: 7, paddingVertical: 3 },
  previewChipLabel: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.ink },
  previewChipOld: { ...TABULAR, color: PAPER.inkSoft, fontWeight: '700' },
  previewChipNew: { ...TABULAR, color: PAPER.teal, fontWeight: '900' },
  previewDeltaBadge: { backgroundColor: PAPER.teal, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  previewDeltaText: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', color: COLORS.canvasWhite },
  stepNote: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: '#7C4B08', lineHeight: 15.5 },
  celebCard: { backgroundColor: '#EAF6F2', borderRadius: 13, borderWidth: 2, borderBottomWidth: 4, borderColor: PAPER.teal, padding: 12, gap: 10, ...PAPER_SHADOW.md },
  celebHeader: { ...ROW, gap: 10 },
  celebEyebrowRow: { ...ROW, gap: 4 },
  celebEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 1, color: PAPER.teal },
  celebTitleRow: { ...ROW, flexWrap: 'wrap', gap: 6 },
  celebName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: PAPER.ink },
  celebLevelPill: paperPill(PAPER.gold, PAPER.goldEdge, { paddingHorizontal: 8, paddingVertical: 2 }),
  celebLevelText: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  celebMaxPill: paperPill('#7C3AED', '#5B21B6', { paddingHorizontal: 7, paddingVertical: 2 }),
  celebMaxText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.6 },
  dismissBtn: { ...CENTER, width: 30, height: 30, borderRadius: 15, backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: PAPER.teal },
  dismissText: { fontSize: 13, fontWeight: '900', color: PAPER.teal, lineHeight: 15 },
  celebRows: paperBox(PAPER.cream, '#A9D6C9', 10, { borderStyle: 'dashed', gap: 8, padding: 10 }),
  celebStepBox: paperBox('#FCF3D6', PAPER.goldDark, 9, { borderStyle: 'dashed', padding: 8 }),
  deltaRow: { gap: 4 },
  deltaTop: { ...ROW, justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  deltaLabel: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '800', color: PAPER.ink },
  deltaValues: { ...ROW, gap: 5 },
  deltaOld: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 12.5, fontWeight: '700', color: PAPER.inkSoft },
  deltaArrow: { fontSize: 12, fontWeight: '900', color: PAPER.teal },
  deltaNew: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 13.5, fontWeight: '900', color: PAPER.teal },
  deltaPill: { backgroundColor: PAPER.teal, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1.5 },
  deltaPillText: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  barTrack: { height: 7, borderRadius: 4, backgroundColor: '#E5D9C3', overflow: 'hidden' },
  barGainFill: { ...FILL_LEFT, backgroundColor: PAPER.teal, borderRadius: 4 },
  barOldFill: { ...FILL_LEFT, backgroundColor: '#BCA88A', borderRadius: 4 },
});
