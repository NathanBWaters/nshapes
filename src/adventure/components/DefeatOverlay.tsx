/**
 * In-Place Defeat Overlay for `<250ms` Instant Retry over the paused board.
 * Pure GPU transform/opacity one-shot entrance (`MS.quick = 180ms`), zero infinite loops.
 */
import React, { useCallback, useEffect } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { CorrugatedFrame, PaperRibbon, PaperTextureLayer, StitchedButton } from '@/components/papercraft';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useColorblind } from '@/utils/cardColors';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { formatCoins } from '@/utils/currency';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MODAL_MOTION, MS, STAYS, reducedMs } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';
import { sfx } from '@/audio';
import type { LevelDef, RunState } from '../types';
import { isMapAndCampUnlocked, type ResultApplication } from '../progress';
import { FRIENDLY_TAILWIND, isTailwindOffered, TAILWIND_STAR_CAP } from '../data/relief';
import { resolveParrySpec } from '../data/parry';
import { diagnoseResultTip } from '../coach';
import CompanionBubble, { LivingBreath } from './CompanionBubble';
import { DARK, INK, TONE } from './ui';
import { bs, cancelAll } from './battleShared';

export interface DefeatOverlayProps {
  level: LevelDef;
  run: RunState;
  result: ResultApplication;
  onRetry: () => void;
  retryLabel?: string;
  retryDisabled?: boolean;
  onFullBreakdown: () => void;
  onCamp: (tab?: 'fighters' | 'workshop' | 'armory' | 'bounties') => void;
  onMap: () => void;
  onToggleTailwind?: (active: boolean) => void;
}

const causeOfDefeat = (run: RunState): string => {
  if (run.endReason === 'hearts' || (run.hearts !== null && run.hearts <= 0)) return 'Out of Hearts';
  if (run.timeLeft !== null && run.timeLeft <= 0) return 'Out of Time';
  if (run.movesLeft !== null && run.movesLeft <= 0) return 'Out of Matches';
  return 'Defeated';
};

const DefeatOverlay: React.FC<DefeatOverlayProps> = ({
  level, run, result, onRetry, retryLabel = 'RETRY', retryDisabled = false, onFullBreakdown, onCamp, onMap, onToggleTailwind,
}) => {
  const reduced = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const backdropO = useSharedValue(0);
  const op = useSharedValue(0);
  const y = useSharedValue(reduced ? 0 : 18);
  const s = useSharedValue(reduced ? 1 : MODAL_MOTION.popInFromScale);
  const barFill = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      y.value = 0; s.value = 1; barFill.value = 1;
      backdropO.value = withTiming(1, { duration: reducedMs(MS.feedback), easing: EASE.ui, ...STAYS });
      op.value = withTiming(1, { duration: reducedMs(MS.quick), easing: EASE.ui, ...STAYS });
    } else {
      backdropO.value = withTiming(1, { duration: MODAL_MOTION.backdropEnterMs, easing: EASE.ui, ...STAYS });
      op.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      y.value = withTiming(0, { duration: MS.quick, easing: EASE.enterSoft });
      s.value = withTiming(1, { duration: MS.quick, easing: EASE.enter });
      barFill.value = withDelay(MODAL_MOTION.contentLagMs, withTiming(1, { duration: MS.move, easing: EASE.enterSoft }));
    }
    return () => cancelAll(backdropO, op, y, s, barFill);
  }, [reduced, backdropO, op, y, s, barFill]);

  const handleKeyboardRetry = useCallback(() => {
    if (retryDisabled) return;
    sfx('confirm');
    onRetry();
  }, [onRetry, retryDisabled]);

  const mapAndCampOpen = isMapAndCampUnlocked(result.save);
  useKeyboardNav({ enabled: true, priority: KEY_PRIORITY.OVERLAY, onConfirm: handleKeyboardRetry, onRetry: handleKeyboardRetry, onCancel: mapAndCampOpen ? onMap : undefined });

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropO.value }));
  const panelStyle = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ translateY: y.value }, { scale: s.value }] }));

  const hpPctRemaining = run.foeMaxHp > 0 ? Math.max(0, Math.min(1, run.foeHp / run.foeMaxHp)) : 1;
  const dealtPct = Math.round((1 - hpPctRemaining) * 100);
  const dealtScale = Math.max(0.04, Math.min(1, dealtPct / 100));
  const bestHpPct = result.save.bestFoeHpPct?.[level.id] ?? hpPctRemaining;
  const bestDealtPct = Math.round((1 - Math.max(0, Math.min(1, bestHpPct))) * 100);
  const bestScale = Math.max(0, Math.min(1, bestDealtPct / 100));
  const fillBarStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.001, dealtScale * barFill.value) }] }));
  const bestBarStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.001, bestScale * barFill.value) }] }));

  const hpLeft = Math.max(1, Math.ceil(run.foeHp));
  const nearMiss = run.foeHp > 0 && hpPctRemaining <= 0.25;
  const diagnostic = diagnoseResultTip(level, run, 0, result.save, colorblind);
  const offerTailwind = isTailwindOffered(level, result.save);
  const tailwindOn = Boolean(result.save.tailwindActive);
  const hasParry = Boolean(resolveParrySpec(level, level.foes[level.foes.length - 1]));
  const tailwindParts = [
    `+${FRIENDLY_TAILWIND.extraHearts} Hearts`,
    ...(level.rules.timer ? ['+20% extra time'] : level.rules.moves ? ['+20% extra matches'] : []),
    ...(hasParry ? ['slower enemy attacks'] : []),
  ];
  const tailwindModifierText = tailwindParts.length <= 1
    ? tailwindParts[0]
    : `${tailwindParts.slice(0, -1).join(', ')} & ${tailwindParts[tailwindParts.length - 1]}`;

  const handleQuickAction = () => {
    const qa = diagnostic?.quickAction;
    if (!qa) return;
    sfx('confirm');
    if (qa.kind === 'open_armory') onCamp('armory');
    else if (qa.kind === 'open_workshop') onCamp('workshop');
  };

  const secActions = [
    { testID: 'defeat-breakdown', label: 'Full Breakdown', onPress: onFullBreakdown },
    ...(mapAndCampOpen ? [
      { testID: 'defeat-camp', label: 'Camp', onPress: () => onCamp() },
      { testID: 'defeat-map', label: 'Map', onPress: onMap },
    ] : []),
  ];

  return (
    <Animated.View testID="defeat-overlay" style={[st.backdrop, backdropStyle]}>
      <Animated.View style={[st.panelWrap, panelStyle]}>
        <CorrugatedFrame innerTone="cream" showStackedPages={false} framePadding={7} corrugatedDepth={6} style={st.frameOuter} innerStyle={st.panel}>
          <PaperTextureLayer tone="cream" opacity={0.42} />
          <ScrollView contentContainerStyle={st.scroll} bounces={false}>
            <View style={st.header}>
              <PaperTextureLayer tone="walnut" opacity={0.62} />
              <PaperRibbon tone="crimson" size="xs" stitched style={st.causeRibbon}>
                <Text testID="defeat-cause" style={[st.causeText, { fontSize: scaleText(11, textScale) }]}>{causeOfDefeat(run).toUpperCase()}</Text>
              </PaperRibbon>
              <View style={st.matchup}>
                <LivingBreath seedKey={`defeat-fighter-${run.fighter}`} size={46}>
                  <FighterAvatar character={run.fighter} size={46} mood="defeat" animate={false} framed />
                </LivingBreath>
                <Text style={[st.vsText, { fontSize: scaleText(11, textScale) }]}>VS</Text>
                <LivingBreath seedKey={`defeat-foe-${run.foeName}`} size={46}>
                  <EnemyAvatar enemy={{ name: run.foeName, icon: run.foeIcon, tier: run.foe.tier }} size={46} hp={run.foeHp} maxHp={run.foeMaxHp} mood="victory" variant="closeup" animate={false} lightweight framed />
                </LivingBreath>
              </View>
              <Text style={[st.title, { fontSize: scaleText(18, textScale) }]}>{level.id} · {level.name}</Text>
              {nearMiss ? (
                <Text testID="defeat-near-miss" style={[st.nearMiss, { fontSize: scaleText(13.5, textScale) }]}>So close! {run.foeName} had just {hpLeft} HP left!</Text>
              ) : (
                <Text style={[st.sub, { fontSize: scaleText(12.5, textScale) }]}>{run.foeName} survived with {hpLeft} / {run.foeMaxHp} HP ({dealtPct}% dealt)</Text>
              )}
              {run.timeLeft !== null && (
                <Text testID="defeat-time-left" style={[st.timeLeftPill, { fontSize: scaleText(11, textScale) }]}>
                  {run.timeLeft <= 0 ? '0:00 left (Time Up)' : formatRemainingTimeLeft(run.timeLeft)}
                </Text>
              )}
            </View>

            {!result.save.coinsUnlocked && (
              <View testID="defeat-closest-bar" style={st.progressBox}>
                <View style={st.progressHead}>
                  <Text style={[st.progressLabel, { fontSize: scaleText(11, textScale) }]}>{result.isClosestYet ? 'CLOSEST YET!' : 'ENEMY HEALTH DEALT'}</Text>
                  <Text style={[st.progressPct, { fontSize: scaleText(11.5, textScale) }]}>{dealtPct}% dealt{bestDealtPct > dealtPct ? ` · best ${bestDealtPct}%` : ''}</Text>
                </View>
                <View style={st.progressTrack}>
                  {bestDealtPct > dealtPct && <Animated.View style={[st.progressBarBase, st.progressBestFill, bestBarStyle]} />}
                  <Animated.View style={[st.progressBarBase, st.progressFill, fillBarStyle]} />
                </View>
              </View>
            )}
            {(result.hiddenPurseDeposited ?? 0) > 0 && (
              <Text testID="defeat-hidden-purse" style={[st.purseNote, { fontSize: scaleText(11.5, textScale) }]}>+{formatCoins(result.hiddenPurseDeposited ?? 0)} coins quietly saved toward your Loot Purse!</Text>
            )}

            {diagnostic && (
              <View style={st.tipBlock}>
                <CompanionBubble testID="defeat-tip" character={run.fighter} mood="anticipation" tone="warn" avatarSize={32} text={diagnostic.text} style={{ alignSelf: 'stretch' }} />
                {mapAndCampOpen && diagnostic.quickAction && (
                  <StitchedButton
                    testID="defeat-quick-action"
                    variant="cream"
                    size="sm"
                    fullWidth
                    icon={diagnostic.quickAction.kind === 'open_armory' ? 'lorc/crystal-shine' : 'lorc/gear-hammer'}
                    label={diagnostic.quickAction.label}
                    onPress={handleQuickAction}
                  />
                )}
              </View>
            )}

            {offerTailwind && onToggleTailwind && (
              <TouchableOpacity
                testID="defeat-tailwind-toggle"
                onPress={() => { sfx('click'); onToggleTailwind(!tailwindOn); }}
                style={[st.tailwindRow, tailwindOn && st.tailwindRowOn]}
                activeOpacity={0.82}
                accessibilityRole="switch"
                accessibilityState={{ checked: tailwindOn }}
              >
                <Icon name="lorc/feather" size={16} color={tailwindOn ? COLORS.tealSurface : INK} />
                <View style={bs.flex1}>
                  <Text style={[st.tailwindTitle, { fontSize: scaleText(12.5, textScale) }]}>Friendly Tailwind: {tailwindOn ? 'ON' : 'OFF'}</Text>
                  <Text style={[st.tailwindSub, { fontSize: scaleText(11, textScale) }]}>
                    Easier mode: {tailwindModifierText} {TAILWIND_STAR_CAP > 0 ? `(earns up to ${TAILWIND_STAR_CAP}★)` : '(clears stage; Challenge ★ stay off)'}
                  </Text>
                </View>
                <View style={[st.tailwindPill, tailwindOn && st.tailwindPillOn]}>
                  <Text style={[st.tailwindPillText, tailwindOn && st.tailwindPillTextOn, { fontSize: scaleText(11, textScale) }]}>{tailwindOn ? 'ON' : 'TRY'}</Text>
                </View>
              </TouchableOpacity>
            )}
          </ScrollView>

          <View style={st.actions}>
            <StitchedButton
              testID="defeat-retry"
              variant="gold"
              size="lg"
              fullWidth
              staples
              disabled={retryDisabled}
              icon="lorc/return-arrow"
              label={retryLabel}
              textStyle={{ fontSize: scaleText(16, textScale) }}
              onPress={handleKeyboardRetry}
              accessibilityLabel={retryDisabled ? retryLabel : 'Retry level immediately'}
            />
            <View style={st.secondaryRow}>
              {secActions.map(a => (
                <TouchableOpacity key={a.testID} testID={a.testID} onPress={() => { sfx('click'); a.onPress(); }} style={st.secBtn} activeOpacity={0.8} accessibilityRole="button">
                  <Text style={[st.secText, { fontSize: scaleText(12, textScale) }]}>{a.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </CorrugatedFrame>
      </Animated.View>
    </Animated.View>
  );
};

const st = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, zIndex: 480, backgroundColor: 'rgba(34, 24, 16, 0.72)', alignItems: 'center', justifyContent: 'center', padding: 14 },
  panelWrap: { width: '100%', maxWidth: 432, maxHeight: '92%' },
  frameOuter: { width: '100%', maxHeight: '100%' },
  panel: { width: '100%', maxHeight: '100%', overflow: 'hidden' },
  scroll: { padding: 14, gap: 10, zIndex: 2 },
  header: { position: 'relative', alignItems: 'center', gap: 5, backgroundColor: '#3D2923', margin: -14, marginBottom: 0, paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 3, borderBottomColor: PAPER.crimson, overflow: 'hidden' },
  causeRibbon: { alignSelf: 'center' },
  causeText: { color: '#FFFDF7', fontWeight: '900', fontSize: 11, letterSpacing: 1.4 },
  matchup: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  vsText: { color: DARK.muted, fontWeight: '900', fontSize: 11, letterSpacing: 1.4 },
  title: { fontFamily: DISPLAY_FONT, color: '#FFFDF7', fontWeight: '900', fontSize: 18, textAlign: 'center' },
  nearMiss: { color: PAPER.gold, fontWeight: '900', fontSize: 13.5, textAlign: 'center' },
  sub: { color: '#E8DDD0', fontWeight: '700', fontSize: 12.5, textAlign: 'center' },
  timeLeftPill: { color: '#FDE68A', fontWeight: '900', fontSize: 11, backgroundColor: 'rgba(255, 255, 255, 0.1)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, marginTop: 2, fontVariant: ['tabular-nums'] },
  progressBox: { backgroundColor: '#FFFBEB', borderRadius: 10, borderWidth: 1.5, borderColor: '#D97706', padding: 10, gap: 6 },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  progressLabel: { fontSize: 11, fontWeight: '900', color: '#92400E', letterSpacing: 0.8 },
  progressPct: { fontSize: 11.5, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
  progressTrack: { height: 12, borderRadius: 6, backgroundColor: '#F3E8D0', borderWidth: 1.5, borderColor: INK, overflow: 'hidden', position: 'relative' },
  progressBarBase: { ...StyleSheet.absoluteFillObject, transformOrigin: 'left center' },
  progressBestFill: { backgroundColor: '#FDE68A' },
  progressFill: { backgroundColor: COLORS.tealSurface },
  purseNote: { fontSize: 11.5, fontWeight: '800', color: TONE.coin, textAlign: 'center' },
  tipBlock: { gap: 8 },
  tailwindRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.paperBeige, borderRadius: 10, borderWidth: 1.5, borderColor: INK, padding: 9 },
  tailwindRowOn: { backgroundColor: '#CCFBF1', borderColor: COLORS.tealSurface },
  tailwindTitle: { fontSize: 12.5, fontWeight: '900', color: INK },
  tailwindSub: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.78 },
  tailwindPill: { backgroundColor: COLORS.canvasWhite, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 9, paddingVertical: 3 },
  tailwindPillOn: { backgroundColor: COLORS.tealSurface, borderColor: COLORS.tealSurface },
  tailwindPillText: { fontSize: 11, fontWeight: '900', color: INK },
  tailwindPillTextOn: { color: COLORS.canvasWhite },
  actions: { borderTopWidth: 1.5, borderTopColor: PAPER.kraftDark, borderStyle: 'dashed', backgroundColor: PAPER.creamDeep, padding: 12, gap: 8, zIndex: 2 },
  secondaryRow: { flexDirection: 'row', gap: 6 },
  secBtn: { flex: 1, minHeight: 44, backgroundColor: PAPER.cream, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, ...PAPER_SHADOW.sm },
  secText: { color: INK, fontWeight: '800', fontSize: 12, textAlign: 'center' },
});

export default DefeatOverlay;
