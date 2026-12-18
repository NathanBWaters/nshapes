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
import {
  canAffordAnyWorkshopPurchase,
  diagnoseResultTip,
  diedWithUnusedHints,
  getHeartLossBreakdown,
  isOutOfMatchesWithHeartsLeft,
  isOutOfTimeWithHeartsLeft,
  shouldSuggestWorkshopRespec,
} from '../coach';
import CoinBankAnimation from './CoinBankAnimation';
import CompanionBubble, { LivingBreath } from './CompanionBubble';
import { DARK, INK, TONE } from './ui';
import { bs, cancelAll } from './battleShared';

export interface DefeatOverlayProps {
  level: LevelDef;
  run: RunState;
  result: ResultApplication;
  onRetry: () => void;
  onRetryWithTailwind?: () => void;
  retryLabel?: string;
  retryDisabled?: boolean;
  onFullBreakdown: () => void;
  onCamp: (tab?: 'fighters' | 'workshop' | 'armory' | 'bounties') => void;
  onMap: () => void;
  onToggleTailwind?: (active: boolean) => void;
}

const causeOfDefeat = (level: LevelDef, run: RunState): string => {
  if (run.endReason === 'hearts' || (run.hearts !== null && run.hearts <= 0)) return 'Out of Hearts';
  if (Boolean(level.rules.timer) && run.timeLeft !== null && run.timeLeft <= 0) return 'Out of Time';
  if (run.movesLeft !== null && run.movesLeft <= 0) return 'Out of Matches';
  return 'Defeated';
};

const DefeatOverlay: React.FC<DefeatOverlayProps> = ({
  level, run, result, onRetry, onRetryWithTailwind, retryLabel = 'RETRY', retryDisabled = false, onFullBreakdown, onCamp, onMap, onToggleTailwind,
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
  const hasTimer = Boolean(level.rules.timer);
  const diagnostic = diagnoseResultTip(level, run, 0, result.save, colorblind);
  const heartLossBreakdown = run.endReason === 'hearts' ? getHeartLossBreakdown(run) : { entries: [], topKiller: null };
  const showHeartLossStrip = run.endReason === 'hearts' && heartLossBreakdown.entries.length > 0;
  const showHintDiagram = diedWithUnusedHints(run);
  const showOutOfTimeStrip = hasTimer && isOutOfTimeWithHeartsLeft(run) && !showHeartLossStrip;
  const showOutOfMatchesStrip = !hasTimer && isOutOfMatchesWithHeartsLeft(run) && !showHeartLossStrip;
  const suggestWorkshopRespec = shouldSuggestWorkshopRespec(run, result.save);
  const showWorkshopLevelUpCta = mapAndCampOpen && canAffordAnyWorkshopPurchase(result.save);

  const isHiddenPurseDeposit = !result.save.coinsUnlocked && (result.hiddenPurseDeposited ?? 0) > 0;
  const earnedCoins = result.coinsEarned ?? (
    isHiddenPurseDeposit
      ? (result.hiddenPurseDeposited ?? 0)
      : result.save.coinsUnlocked
        ? result.coinsBanked + result.starCoins + result.bountyCoins
        : 0
  );
  const coinsAfter = result.coinsAfter ?? (isHiddenPurseDeposit ? (result.save.hiddenPurse ?? earnedCoins) : result.save.coins);
  const coinsBefore = result.coinsBefore ?? Math.max(0, coinsAfter - earnedCoins);

  const offerTailwind = isTailwindOffered(level, result.save);
  const tailwindOn = Boolean(result.save.tailwindActive);
  const hasParry = Boolean(resolveParrySpec(level, level.foes[level.foes.length - 1]));
  const tailwindPct = Math.round((FRIENDLY_TAILWIND.timerScale - 1) * 100);
  const tailwindHpCutPct = Math.round((1 - FRIENDLY_TAILWIND.foeHpScale) * 100);
  const tailwindParts = [
    `+${FRIENDLY_TAILWIND.extraHearts} Hearts`,
    ...(level.rules.timer ? [`+${tailwindPct}% extra time`] : level.rules.moves ? [`+${tailwindPct}% extra matches`] : []),
    `−${tailwindHpCutPct}% foe HP`,
    ...(hasParry ? ['slower enemy attacks'] : []),
  ];
  const tailwindModifierText = tailwindParts.length <= 1
    ? tailwindParts[0]
    : `${tailwindParts.slice(0, -1).join(', ')} & ${tailwindParts[tailwindParts.length - 1]}`;
  const tailwindShortTag = [
    level.rules.timer ? `+${tailwindPct}% time` : level.rules.moves ? `+${tailwindPct}% matches` : null,
    `+${FRIENDLY_TAILWIND.extraHearts} ♥`,
    'softer foe',
  ].filter(Boolean).join(', ');

  const handleRetryWithTailwindPress = () => {
    if (retryDisabled) return;
    sfx('confirm');
    if (onRetryWithTailwind) {
      onRetryWithTailwind();
    } else {
      onToggleTailwind?.(true);
      onRetry();
    }
  };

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
                <Text testID="defeat-cause" style={[st.causeText, { fontSize: scaleText(11, textScale) }]}>{causeOfDefeat(level, run).toUpperCase()}</Text>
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
              {hasTimer && run.timeLeft !== null && (
                <Text testID="defeat-time-left" style={[st.timeLeftPill, { fontSize: scaleText(11, textScale) }]}>
                  {run.timeLeft <= 0 ? '0:00 left (Time Up)' : formatRemainingTimeLeft(run.timeLeft)}
                </Text>
              )}
            </View>

            {earnedCoins > 0 && (
              <CoinBankAnimation
                testID="defeat-coin-bank"
                coinsEarned={earnedCoins}
                coinsBefore={coinsBefore}
                coinsAfter={coinsAfter}
                purseLabel={isHiddenPurseDeposit ? 'LOOT PURSE' : 'YOUR PURSE'}
                startDelayMs={180}
                reduced={reduced}
                tone="paper"
              />
            )}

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

            {showHeartLossStrip && (
              <View testID="defeat-heart-loss-strip" style={st.breakdownBox}>
                <Text style={[st.breakdownEyebrow, { fontSize: scaleText(11, textScale) }]}>WHAT COST YOUR HEARTS</Text>
                <View style={st.breakdownChipRow}>
                  {heartLossBreakdown.entries.map(item => (
                    <View key={item.source} testID={`defeat-loss-chip-${item.source}`} style={[st.lossChip, item.source === heartLossBreakdown.topKiller?.source && st.lossChipTop]}>
                      <Icon name={item.icon} size={15} color={item.source === heartLossBreakdown.topKiller?.source ? '#991B1B' : INK} noShadow />
                      <Text style={[st.lossChipCount, { fontSize: scaleText(12, textScale) }]}>×{item.count}</Text>
                      <Text style={[st.lossChipLabel, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{item.label}</Text>
                    </View>
                  ))}
                </View>
                {heartLossBreakdown.topKiller && (
                  <Text testID="defeat-loss-counter-tip" style={[st.breakdownTip, { fontSize: scaleText(11.5, textScale) }]}>
                    {heartLossBreakdown.topKiller.tip}
                  </Text>
                )}
              </View>
            )}

            {showOutOfTimeStrip && (
              <View testID="defeat-timeout-strip" style={st.timeoutBox}>
                <View style={st.timeoutVisualRow}>
                  <View style={st.timeoutClockChip}>
                    <Icon name="lorc/stopwatch" size={16} color="#9A3412" noShadow />
                    <Text style={[st.timeoutClockText, { fontSize: scaleText(12.5, textScale) }]}>0:00</Text>
                  </View>
                  {run.hearts !== null && run.hearts > 0 && (
                    <View testID="defeat-unused-hearts" style={st.unusedHeartsChip}>
                      <View style={st.unusedHeartsIcons}>
                        {Array.from({ length: Math.min(5, run.hearts) }).map((_, i) => (
                          <Icon key={i} name="lorc/heart-inside" size={14} color="#DC2626" noShadow />
                        ))}
                      </View>
                      <Text style={[st.unusedHeartsText, { fontSize: scaleText(11.5, textScale) }]}>
                        {run.hearts} {run.hearts === 1 ? 'Heart' : 'Hearts'} unused
                      </Text>
                    </View>
                  )}
                </View>
                {suggestWorkshopRespec && mapAndCampOpen && (
                  <View style={st.respecBlock}>
                    <Text style={[st.respecText, { fontSize: scaleText(11.5, textScale) }]}>
                      Swap Tough Hide → Heavy Hitter or Hourglass for more punch &amp; time (100% free refund!).
                    </Text>
                    <StitchedButton
                      testID="defeat-respec-workshop"
                      variant="gold"
                      size="sm"
                      fullWidth
                      icon="lorc/gear-hammer"
                      label="Swap in Workshop"
                      onPress={() => { sfx('confirm'); onCamp('workshop'); }}
                    />
                  </View>
                )}
              </View>
            )}

            {showOutOfMatchesStrip && (
              <View testID="defeat-moves-out-strip" style={st.timeoutBox}>
                <View style={st.timeoutVisualRow}>
                  <View style={st.timeoutClockChip}>
                    <Icon name="lorc/fist" size={16} color="#9A3412" noShadow />
                    <Text style={[st.timeoutClockText, { fontSize: scaleText(12, textScale) }]}>OUT OF MATCHES (0 left)</Text>
                  </View>
                  {run.hearts !== null && run.hearts > 0 && (
                    <View testID="defeat-unused-hearts" style={st.unusedHeartsChip}>
                      <View style={st.unusedHeartsIcons}>
                        {Array.from({ length: Math.min(5, run.hearts) }).map((_, i) => (
                          <Icon key={i} name="lorc/heart-inside" size={14} color="#DC2626" noShadow />
                        ))}
                      </View>
                      <Text style={[st.unusedHeartsText, { fontSize: scaleText(11.5, textScale) }]}>
                        {run.hearts} {run.hearts === 1 ? 'Heart' : 'Hearts'} unused
                      </Text>
                    </View>
                  )}
                </View>
                {suggestWorkshopRespec && mapAndCampOpen && (
                  <View style={st.respecBlock}>
                    <Text style={[st.respecText, { fontSize: scaleText(11.5, textScale) }]}>
                      Swap Tough Hide for Heavy Hitter (+2 damage per match) in Workshop (100% free refund!).
                    </Text>
                    <StitchedButton
                      testID="defeat-respec-workshop"
                      variant="gold"
                      size="sm"
                      fullWidth
                      icon="lorc/gear-hammer"
                      label="Swap in Workshop"
                      onPress={() => { sfx('confirm'); onCamp('workshop'); }}
                    />
                  </View>
                )}
              </View>
            )}

            {showHintDiagram && (
              <View testID="defeat-hint-diagram" style={st.hintDiagramBox}>
                <View style={st.hintDiagramHud}>
                  <View style={st.hintDiagramCornerLabel}>
                    <Text style={[st.hintDiagramCornerText, { fontSize: scaleText(11, textScale) }]}>TOP RIGHT OF SCREEN</Text>
                  </View>
                  <View style={st.hintDiagramMiniBtn}>
                    <Icon name="lorc/light-bulb" size={14} color={INK} noShadow />
                    <Text style={st.hintDiagramMiniCount}>{run.stats.hints}</Text>
                  </View>
                </View>
                <Text style={[st.hintDiagramLine, { fontSize: scaleText(11.5, textScale) }]}>
                  You had {run.stats.hints} free {run.stats.hints === 1 ? 'Hint' : 'Hints'} in the top right — tap 💡 when stuck!
                </Text>
              </View>
            )}

            {diagnostic && !showHeartLossStrip && (
              <View style={st.tipBlock}>
                <CompanionBubble testID="defeat-tip" character={run.fighter} mood="anticipation" tone="warn" avatarSize={32} text={diagnostic.text} style={{ alignSelf: 'stretch' }} />
                {mapAndCampOpen && diagnostic.quickAction && !((suggestWorkshopRespec || showWorkshopLevelUpCta) && diagnostic.quickAction.kind === 'open_workshop') && (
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
                    {tailwindModifierText} {TAILWIND_STAR_CAP > 0 ? `(earns up to ${TAILWIND_STAR_CAP}★)` : '(clears stage; Challenge ★ stay off)'}
                  </Text>
                </View>
                <View style={[st.tailwindPill, tailwindOn && st.tailwindPillOn]}>
                  <Text style={[st.tailwindPillText, tailwindOn && st.tailwindPillTextOn, { fontSize: scaleText(11, textScale) }]}>{tailwindOn ? 'ON' : 'BOOST'}</Text>
                </View>
              </TouchableOpacity>
            )}
          </ScrollView>

          <View style={st.actions}>
            {showWorkshopLevelUpCta && (
              <StitchedButton
                testID="defeat-power-up-camp"
                variant="gold"
                size="lg"
                fullWidth
                staples
                icon="lorc/gear-hammer"
                label={`Level Up at Workshop · ${formatCoins(result.save.coins)} coins`}
                textStyle={{ fontSize: scaleText(15, textScale) }}
                onPress={() => { sfx('confirm'); onCamp('workshop'); }}
                accessibilityLabel={`Level Up at Workshop with ${formatCoins(result.save.coins)} coins`}
              />
            )}
            <View style={offerTailwind && onToggleTailwind && !retryDisabled ? st.primaryCtaRow : undefined}>
              <StitchedButton
                testID="defeat-retry"
                variant="gold"
                size="lg"
                fullWidth={!(offerTailwind && onToggleTailwind && !retryDisabled)}
                staples
                disabled={retryDisabled}
                icon="lorc/return-arrow"
                label={retryLabel}
                textStyle={{ fontSize: scaleText(offerTailwind && onToggleTailwind ? 14.5 : 16, textScale) }}
                style={offerTailwind && onToggleTailwind && !retryDisabled ? st.primaryCtaHalf : undefined}
                onPress={handleKeyboardRetry}
                accessibilityLabel={retryDisabled ? retryLabel : 'Retry level immediately'}
              />
              {offerTailwind && onToggleTailwind && !retryDisabled && (
                <TouchableOpacity
                  testID="defeat-retry-tailwind"
                  onPress={handleRetryWithTailwindPress}
                  activeOpacity={0.85}
                  style={st.tailwindRetryBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Retry with Friendly Tailwind: ${tailwindShortTag}`}
                >
                  <View style={st.tailwindRetryHead}>
                    <Icon name="lorc/feather" size={14} color="#FFFDF7" noShadow />
                    <Text style={[st.tailwindRetryLabel, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>Retry with Tailwind</Text>
                  </View>
                  <Text style={[st.tailwindRetrySub, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{tailwindShortTag}</Text>
                </TouchableOpacity>
              )}
            </View>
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
  breakdownBox: { backgroundColor: '#FEF2F2', borderRadius: 10, borderWidth: 1.5, borderColor: '#DC2626', padding: 10, gap: 7 },
  breakdownEyebrow: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 11, letterSpacing: 1, color: '#991B1B' },
  breakdownChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  lossChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FFFDF7', borderRadius: 8, borderWidth: 1.5, borderColor: '#E5CFCB', paddingHorizontal: 8, paddingVertical: 4 },
  lossChipTop: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  lossChipCount: { fontWeight: '900', fontSize: 12, color: '#991B1B', fontVariant: ['tabular-nums'] },
  lossChipLabel: { flexShrink: 1, fontWeight: '800', fontSize: 11, color: INK },
  breakdownTip: { fontWeight: '700', fontSize: 11.5, color: '#7F1D1D', lineHeight: 16 },
  timeoutBox: { backgroundColor: '#FFF7ED', borderRadius: 10, borderWidth: 1.5, borderColor: '#EA580C', padding: 10, gap: 8 },
  timeoutVisualRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  timeoutClockChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FFEDD5', borderRadius: 8, borderWidth: 1.5, borderColor: '#EA580C', paddingHorizontal: 8, paddingVertical: 4 },
  timeoutClockText: { fontWeight: '900', fontSize: 12.5, color: '#9A3412', fontVariant: ['tabular-nums'] },
  unusedHeartsChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FFFDF7', borderRadius: 8, borderWidth: 1.5, borderColor: '#FCA5A5', paddingHorizontal: 8, paddingVertical: 4 },
  unusedHeartsIcons: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  unusedHeartsText: { fontWeight: '800', fontSize: 11.5, color: '#991B1B' },
  respecBlock: { gap: 7 },
  respecText: { fontWeight: '700', fontSize: 11.5, color: '#7C2D12', lineHeight: 16 },
  hintDiagramBox: { backgroundColor: '#FFFBEB', borderRadius: 10, borderWidth: 1.5, borderColor: '#D97706', padding: 9, gap: 6 },
  hintDiagramHud: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#2B2118', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, borderWidth: 1, borderColor: '#5C442E' },
  hintDiagramCornerLabel: { backgroundColor: 'rgba(245, 200, 76, 0.16)', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  hintDiagramCornerText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 11, letterSpacing: 0.7, color: '#FDE68A' },
  hintDiagramMiniBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: PAPER.gold, borderRadius: 7, borderWidth: 1.5, borderColor: '#FEF3C7', paddingHorizontal: 8, paddingVertical: 2.5 },
  hintDiagramMiniCount: { fontWeight: '900', fontSize: 11.5, color: INK, fontVariant: ['tabular-nums'] },
  hintDiagramLine: { fontWeight: '800', fontSize: 11.5, color: '#78350F', lineHeight: 16 },
  tailwindRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.paperBeige, borderRadius: 10, borderWidth: 1.5, borderColor: INK, padding: 9 },
  tailwindRowOn: { backgroundColor: '#CCFBF1', borderColor: COLORS.tealSurface },
  tailwindTitle: { fontSize: 12.5, fontWeight: '900', color: INK },
  tailwindSub: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.78 },
  tailwindPill: { backgroundColor: COLORS.canvasWhite, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 9, paddingVertical: 3 },
  tailwindPillOn: { backgroundColor: COLORS.tealSurface, borderColor: COLORS.tealSurface },
  tailwindPillText: { fontSize: 11, fontWeight: '900', color: INK },
  tailwindPillTextOn: { color: COLORS.canvasWhite },
  actions: { borderTopWidth: 1.5, borderTopColor: PAPER.kraftDark, borderStyle: 'dashed', backgroundColor: PAPER.creamDeep, padding: 12, gap: 8, zIndex: 2 },
  primaryCtaRow: { flexDirection: 'row', gap: 7, alignItems: 'stretch' },
  primaryCtaHalf: { flex: 1 },
  tailwindRetryBtn: { flex: 1.15, minHeight: 46, backgroundColor: PAPER.teal, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: PAPER.tealDark, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 5, gap: 1, ...PAPER_SHADOW.sm },
  tailwindRetryHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tailwindRetryLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 12.5, color: '#FFFDF7', letterSpacing: 0.2 },
  tailwindRetrySub: { fontWeight: '800', fontSize: 11, color: '#CCFBF1' },
  secondaryRow: { flexDirection: 'row', gap: 6 },
  secBtn: { flex: 1, minHeight: 44, backgroundColor: PAPER.cream, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, ...PAPER_SHADOW.sm },
  secText: { color: INK, fontWeight: '800', fontSize: 12, textAlign: 'center' },
});

export default DefeatOverlay;
