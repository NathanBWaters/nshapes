import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { PaperRibbon, PaperTextureLayer } from '@/components/papercraft';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { SPRING } from '@/utils/motion';
import { BOSS_BLIND_BY_ID } from '../data/blinds';
import { PATTERN_HAND_BY_ID } from '../data/cards';
import type { PrismRun, ScoreStep, SelectionPreview } from '../types';
import {
  PRISM_THEME,
  formatMult,
  formatScore,
} from './prismTheme';

export interface PrismScoreBannerProps {
  run: PrismRun;
  preview: SelectionPreview;
  blueprintAssist: boolean;
  compact?: boolean;
  /** True on desktop left rail where stats stack cleanly vertically. */
  vertical?: boolean;
}

const TRAIT_DISPLAY: Record<'color' | 'shape' | 'number', string> = {
  color: 'Color',
  shape: 'Shape',
  number: 'Number',
};

const formatStepDelta = (step: ScoreStep): string => {
  const parts: string[] = [];
  if (step.chipsDelta > 0) parts.push(`+${formatScore(step.chipsDelta)}C`);
  if (step.multDelta > 0) parts.push(`+${formatMult(step.multDelta)}M`);
  if (step.multDelta < 0) parts.push(`${formatMult(step.multDelta)}M`);
  if (step.xMult !== undefined && step.xMult !== 1) parts.push(`×${formatMult(step.xMult)}`);
  if (step.goldDelta && step.goldDelta > 0) parts.push(`+$${step.goldDelta}`);
  if (step.goldDelta && step.goldDelta < 0) parts.push(`-$${Math.abs(step.goldDelta)}`);
  if (step.debuffed && parts.length === 0) return 'Debuffed';
  return parts.join(' ');
};

const getStepAccent = (step: ScoreStep): string => {
  if (step.debuffed) return PRISM_THEME.danger;
  if (step.kind === 'synergy') return PRISM_THEME.gold;
  if (step.xMult && step.xMult > 1) return PRISM_THEME.xMultPurple;
  if (step.multDelta > 0) return PRISM_THEME.multRed;
  if (step.goldDelta && step.goldDelta > 0) return PRISM_THEME.econGreen;
  return PRISM_THEME.chipsBlue;
};

const PrismScoreBanner: React.FC<PrismScoreBannerProps> = ({
  run,
  preview,
  blueprintAssist,
  compact = false,
  vertical = false,
}) => {
  const currentOffer = run.anteBlinds[run.blindIndex];
  const bossDef = run.activeBossId ? BOSS_BLIND_BY_ID[run.activeBossId] : null;
  const lastResult = run.lastScoreBreakdown;

  // Non-blocking animated step-by-step score ignition pop when a new Set lands
  const [revealCount, setRevealCount] = useState<number>(0);
  const [showIgnition, setShowIgnition] = useState<boolean>(false);
  const lastSetsPlayedRef = useRef<number>(run.stats.setsPlayed);

  const igniteScale = useSharedValue(1);
  const handsPopScale = useSharedValue(1);
  const hitBadgeScale = useSharedValue(1);

  useEffect(() => {
    if (run.stats.setsPlayed > lastSetsPlayedRef.current && lastResult) {
      lastSetsPlayedRef.current = run.stats.setsPlayed;
      setShowIgnition(true);

      igniteScale.value = withSequence(
        withSpring(1.04, SPRING.playful),
        withSpring(1, SPRING.snappy)
      );
      handsPopScale.value = withSequence(
        withSpring(1.18, SPRING.playful),
        withSpring(1, SPRING.snappy)
      );
      hitBadgeScale.value = withSequence(
        withSpring(1.2, SPRING.playful),
        withSpring(1, SPRING.snappy)
      );

      const totalSteps = lastResult.steps.length;
      const timers: ReturnType<typeof setTimeout>[] = [];
      setRevealCount(1);

      const stepGapMs = totalSteps > 6 ? 95 : 130;
      for (let i = 2; i <= totalSteps + 1; i++) {
        timers.push(
          setTimeout(() => {
            setRevealCount(i);
          }, (i - 1) * stepGapMs)
        );
      }

      return () => {
        timers.forEach(clearTimeout);
      };
    }

    lastSetsPlayedRef.current = run.stats.setsPlayed;
    if (!lastResult) {
      setShowIgnition(false);
      setRevealCount(0);
    }
    return undefined;
  }, [run.stats.setsPlayed, lastResult, igniteScale, handsPopScale, hitBadgeScale]);

  useEffect(() => {
    return () => {
      cancelAnimation(igniteScale);
      cancelAnimation(handsPopScale);
      cancelAnimation(hitBadgeScale);
    };
  }, [igniteScale, handsPopScale, hitBadgeScale]);

  const igniteStyle = useAnimatedStyle(() => ({
    transform: [{ scale: igniteScale.value }],
  }));

  const handsPopStyle = useAnimatedStyle(() => ({
    transform: [{ scale: handsPopScale.value }],
  }));

  const hitBadgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: hitBadgeScale.value }],
  }));

  const target = Math.max(1, run.blindTarget);
  const currentRatio = Math.min(1, Math.max(0, run.blindScore / target));
  const previewRatio = preview.isValidSet
    ? Math.min(1, Math.max(currentRatio, (run.blindScore + preview.estimatedTotal) / target))
    : currentRatio;

  const blindLabel = bossDef ? bossDef.name : (currentOffer?.name ?? 'Small Blind');
  const patternDef = preview.patternHand ? PATTERN_HAND_BY_ID[preview.patternHand] : null;

  // Decide which score equation mode to display inside the Balatro Chips × Mult tray
  const showingValidPreview = preview.isValidSet;
  const showingInvalidDiag = preview.selectedCount === 3 && !preview.isValidSet;
  const showingBlueprint = preview.selectedCount === 2 && blueprintAssist && Boolean(preview.blueprintNeed);
  const showingReceipt =
    !showingValidPreview &&
    !showingInvalidDiag &&
    !showingBlueprint &&
    showIgnition &&
    Boolean(lastResult);

  const displayedChips = showingValidPreview
    ? preview.estimatedChips
    : showingReceipt && lastResult
      ? lastResult.finalChips
      : 0;
  const displayedMult = showingValidPreview
    ? preview.estimatedMult
    : showingReceipt && lastResult
      ? lastResult.finalMult
      : 0;
  const displayedTotal = showingValidPreview
    ? preview.estimatedTotal
    : showingReceipt && lastResult
      ? lastResult.finalScore
      : 0;

  const lastHitBadge = showIgnition && lastResult && run.handsPlayedThisBlind > 0 ? (
    <Animated.View
      testID="prism-last-hit-badge"
      style={[compact ? styles.lastHitBadgeCompact : styles.lastHitBadge, hitBadgeStyle]}
    >
      <Text style={styles.lastHitBadgeText}>+{formatScore(lastResult.finalScore)}</Text>
    </Animated.View>
  ) : null;

  const progressBar = (
    <View testID="prism-score-bar" style={compact ? styles.progressTrackCompact : styles.progressTrack}>
      {previewRatio > currentRatio && (
        <View style={[styles.progressPreviewFill, { width: `${Math.round(previewRatio * 100)}%` }]} />
      )}
      <View
        style={[
          styles.progressFill,
          {
            width: `${Math.round(currentRatio * 100)}%`,
            backgroundColor: currentRatio >= 1 ? PRISM_THEME.econGreen : PRISM_THEME.gold,
          },
        ]}
      />
    </View>
  );

  const bossRuleBanner = bossDef ? (
    <View testID="prism-boss-rule" style={compact ? styles.bossRuleBannerCompact : styles.bossRuleBanner}>
      <Icon name={bossDef.icon} size={compact ? 12 : 14} color="#FDA4AF" noShadow />
      <Text style={styles.bossRuleText} numberOfLines={compact ? 1 : vertical ? 3 : 1}>
        <Text style={styles.bossRuleLead}>{compact ? 'BOSS: ' : 'BOSS RULE: '}</Text>
        {!compact && vertical ? bossDef.description : bossDef.shortRule}
      </Text>
    </View>
  ) : null;

  const traitDiagPills = (
    <View style={styles.diagPillRow}>
      {preview.traitChecks.map(tc => {
        const ok = tc.status !== 'mismatch';
        return (
          <View
            key={tc.trait}
            style={[compact ? styles.diagPillCompact : styles.diagPill, ok ? styles.diagPillOk : styles.diagPillBad]}
          >
            <Text style={[styles.diagPillText, ok ? styles.diagTextOk : styles.diagTextBad]}>
              {TRAIT_DISPLAY[tc.trait]} {ok ? '✓' : '✗'}
            </Text>
          </View>
        );
      })}
    </View>
  );

  const receiptStepsScroll = lastResult ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.receiptStepsRow}
    >
      {lastResult.steps.slice(0, Math.max(1, revealCount)).map((step, idx) => {
        const delta = formatStepDelta(step);
        const accent = getStepAccent(step);
        return (
          <View
            key={`${step.kind}-${idx}`}
            style={[compact ? styles.stepChipCompact : styles.stepChip]}
          >
            <Text style={compact ? styles.stepLabelCompact : styles.stepLabel} numberOfLines={1}>
              {step.label}
            </Text>
            {delta.length > 0 && (
              <Text style={[compact ? styles.stepDeltaCompact : styles.stepDelta, { color: accent }]}>{delta}</Text>
            )}
          </View>
        );
      })}
      {!compact && revealCount > lastResult.steps.length && (
        <View style={styles.stepTotalChip}>
          <Text style={styles.stepTotalText}>TOTAL {formatScore(lastResult.finalScore)}</Text>
        </View>
      )}
    </ScrollView>
  ) : null;

  // Flat borderless stats row separated by subtle vertical hairlines (zero nested boxes)
  const statsStrip = (
    <View style={compact ? styles.compactStatsBar : styles.statsRow}>
      <Animated.View
        style={[
          compact ? styles.compactStatItem : styles.statWell,
          run.handsLeft <= 1 && styles.statUrgentBg,
          handsPopStyle,
        ]}
      >
        <Text style={compact ? styles.compactStatLabel : styles.statLabel}>HANDS</Text>
        <Text
          testID="prism-hands-left"
          style={[
            compact ? styles.compactStatValue : styles.statValue,
            { color: run.handsLeft <= 1 ? PRISM_THEME.danger : PRISM_THEME.chipsBlue },
          ]}
        >
          {run.handsLeft}
        </Text>
      </Animated.View>

      <View style={styles.statDivider} />

      <View style={compact ? styles.compactStatItem : styles.statWell}>
        <Text style={compact ? styles.compactStatLabel : styles.statLabel}>DISCARDS</Text>
        <Text
          testID="prism-discards-left"
          style={[
            compact ? styles.compactStatValue : styles.statValue,
            { color: run.discardsLeft > 0 ? PRISM_THEME.multRed : PRISM_THEME.textMuted },
          ]}
        >
          {run.discardsLeft}
        </Text>
      </View>

      <View style={styles.statDivider} />

      <View style={compact ? styles.compactStatItem : styles.statWell}>
        <Text style={compact ? styles.compactStatLabel : styles.statLabel}>GOLD</Text>
        <Text
          testID="prism-gold-value"
          style={[compact ? styles.compactStatValue : styles.statValue, { color: PRISM_THEME.gold }]}
        >
          ${run.gold}
        </Text>
      </View>
    </View>
  );

  if (compact) {
    return (
      <View style={[styles.container, styles.containerCompact]}>
        <PaperTextureLayer tone="felt" opacity={0.45} />
        <View style={styles.plaqueTopRim} pointerEvents="none" />
        <View style={[styles.plaqueStitch, styles.plaqueStitchCompact]} pointerEvents="none" />

        <View style={styles.compactTopRow}>
          <View style={styles.anteBadgeCompact}>
            <Text style={styles.anteBadgeText}>
              A{run.ante}
              {run.isEndless ? '∞' : ''}
            </Text>
          </View>
          <View style={styles.blindTitleWrap}>
            {bossDef && <Icon name={bossDef.icon} size={13} color={PRISM_THEME.gold} noShadow />}
            <Text style={styles.blindTitleCompact} numberOfLines={1} ellipsizeMode="tail">
              {blindLabel}
            </Text>
          </View>
          {preview.isValidSet && preview.wouldClearBlind ? (
            <View testID="prism-clears-blind-badge" style={styles.clearsBadgeCompact}>
              <Icon name="lorc/trophy" size={11} color={PAPER.ink} noShadow />
              <Text style={styles.clearsBadgeText}>CLEARS!</Text>
            </View>
          ) : (
            <View style={styles.compactScoreRight}>
              {lastHitBadge}
              <Text style={styles.compactScoreInline}>
                {formatScore(run.blindScore)}
                <Text style={styles.compactScoreTarget}> / {formatScore(run.blindTarget)}</Text>
              </Text>
            </View>
          )}
        </View>

        {progressBar}
        {bossRuleBanner}

        <Animated.View
          style={[
            styles.equationBoxCompact,
            showingValidPreview && styles.equationBoxArmed,
            showingValidPreview && preview.wouldClearBlind && styles.equationBoxClear,
            showingInvalidDiag && styles.equationBoxInvalid,
            igniteStyle,
          ]}
        >
          {showingInvalidDiag ? (
            <View testID="prism-invalid-diagnostic" style={styles.diagBlockCompact}>
              {traitDiagPills}
              {preview.mismatchReason && (
                <Text style={styles.diagReason} numberOfLines={1}>
                  {preview.mismatchReason}
                </Text>
              )}
            </View>
          ) : showingBlueprint && preview.blueprintNeed ? (
            <View testID="prism-blueprint-pill" style={styles.blueprintRowCompact}>
              <Icon name="lorc/light-bulb" size={14} color={PRISM_THEME.gold} noShadow />
              <Text style={styles.blueprintTitleCompact} numberOfLines={1}>
                Helper: {preview.blueprintNeed.summary} (
                {preview.blueprintNeed.matchingBoardIndices.length > 0
                  ? `${preview.blueprintNeed.matchingBoardIndices.length} on board`
                  : 'none on board'}
                )
              </Text>
            </View>
          ) : (
            <View style={styles.compactEqWrap}>
              {showingValidPreview && (
                <View style={styles.compactHandRow}>
                  <View
                    style={[
                      styles.handNamePillCompact,
                      { backgroundColor: patternDef?.accentColor ?? PRISM_THEME.xMultPurple },
                    ]}
                  >
                    <Text style={styles.handNameTextCompact} numberOfLines={1}>
                      {preview.patternHandName}
                    </Text>
                  </View>
                  <Text style={styles.levelInlineText}>Lv.{preview.patternHandLevel}</Text>
                  {preview.estimatedGold !== 0 && (
                    <Text style={styles.goldDeltaInline}>
                      {preview.estimatedGold > 0
                        ? `+$${preview.estimatedGold}`
                        : `-$${Math.abs(preview.estimatedGold)}`}
                    </Text>
                  )}
                  {preview.shatterRiskCardIds.length > 0 && (
                    <Text style={styles.shatterRiskInline}>Glass!</Text>
                  )}
                </View>
              )}

              {showingReceipt && lastResult && (
                <View testID="prism-score-receipt" style={styles.compactReceiptRow}>
                  <View style={[styles.handNamePillCompact, { backgroundColor: PRISM_THEME.goldDark }]}>
                    <Text style={styles.handNameTextCompact} numberOfLines={1}>
                      LAST: {lastResult.patternHandName}
                    </Text>
                  </View>
                  {receiptStepsScroll}
                </View>
              )}

              <View style={styles.compactMathRow}>
                <View style={styles.chipsWashCompact}>
                  <Text style={styles.chipsValueCompact} numberOfLines={1}>
                    {formatScore(displayedChips)}
                  </Text>
                </View>
                <Text style={styles.timesGlyphCompact}>×</Text>
                <View style={styles.multWashCompact}>
                  <Text style={styles.multValueCompact} numberOfLines={1}>
                    {formatMult(displayedMult)}
                  </Text>
                </View>
                <Text style={styles.equalsGlyphCompact}>=</Text>
                <View style={styles.totalWashCompact}>
                  <Text
                    style={[
                      styles.totalValueCompact,
                      showingValidPreview && preview.wouldClearBlind && styles.totalValueClear,
                    ]}
                    numberOfLines={1}
                  >
                    {formatScore(displayedTotal)}
                  </Text>
                </View>
              </View>
            </View>
          )}
        </Animated.View>

        {statsStrip}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <PaperTextureLayer tone="felt" opacity={0.5} />
      <View style={styles.plaqueTopRim} pointerEvents="none" />
      <View style={styles.plaqueStitch} pointerEvents="none" />

      <View style={styles.blindHeader}>
        <PaperRibbon
          tone="gold"
          size="xs"
          notches="right"
          stitched
          label={`ANTE ${run.ante}${run.isEndless ? ' ∞' : ''}`}
          textStyle={styles.anteRibbonText}
        />

        <View style={styles.blindTitleWrap}>
          {bossDef && <Icon name={bossDef.icon} size={16} color={PRISM_THEME.gold} noShadow />}
          <Text style={styles.blindTitle} numberOfLines={1} ellipsizeMode="tail">
            {blindLabel}
          </Text>
        </View>
      </View>

      {bossRuleBanner}

      <View style={styles.progressSection}>
        <View style={styles.scoreNumbersRow}>
          <View style={styles.scoreLabelGroup}>
            <Text style={styles.scoreCaption}>BLIND SCORE</Text>
            <Text style={styles.scoreValue}>
              {formatScore(run.blindScore)}
              <Text style={styles.scoreTarget}> / {formatScore(run.blindTarget)}</Text>
            </Text>
          </View>

          {preview.isValidSet && preview.wouldClearBlind ? (
            <View testID="prism-clears-blind-badge" style={styles.clearsBadge}>
              <Icon name="lorc/trophy" size={12} color="#121212" noShadow />
              <Text style={styles.clearsBadgeText}>CLEARS BLIND!</Text>
            </View>
          ) : (
            <View style={styles.desktopScoreRight}>
              {lastHitBadge}
              <Text style={styles.remainingText}>
                {run.blindScore >= run.blindTarget
                  ? 'Cleared!'
                  : `${formatScore(Math.max(0, run.blindTarget - run.blindScore))} left`}
              </Text>
            </View>
          )}
        </View>

        {progressBar}
      </View>

      <Animated.View
        style={[
          styles.equationBox,
          showingValidPreview && styles.equationBoxArmed,
          showingValidPreview && preview.wouldClearBlind && styles.equationBoxClear,
          showingInvalidDiag && styles.equationBoxInvalid,
          igniteStyle,
        ]}
      >
        {showingValidPreview && (
          <View style={styles.handBannerRow}>
            <View
              style={[
                styles.handNamePill,
                { backgroundColor: patternDef?.accentColor ?? PRISM_THEME.xMultPurple },
              ]}
            >
              <Text style={styles.handNameText} numberOfLines={1}>
                {preview.patternHandName}
              </Text>
            </View>
            <Text style={styles.levelInlineText}>Lv.{preview.patternHandLevel}</Text>
            {preview.estimatedGold !== 0 && (
              <Text style={styles.goldDeltaInline}>
                {preview.estimatedGold > 0
                  ? `+$${preview.estimatedGold}`
                  : `-$${Math.abs(preview.estimatedGold)}`}
              </Text>
            )}
            {preview.shatterRiskCardIds.length > 0 && (
              <View style={styles.shatterRiskPill}>
                <Icon name="lorc/shattered-glass" size={11} color="#67E8F9" noShadow />
                <Text style={styles.shatterRiskText}>Glass Risk</Text>
              </View>
            )}
          </View>
        )}

        {showingInvalidDiag && (
          <View testID="prism-invalid-diagnostic" style={styles.diagBlock}>
            {traitDiagPills}
            {preview.mismatchReason && (
              <Text style={styles.diagReason} numberOfLines={2}>
                {preview.mismatchReason}
              </Text>
            )}
          </View>
        )}

        {showingBlueprint && preview.blueprintNeed && (
          <View testID="prism-blueprint-pill" style={styles.blueprintBanner}>
            <Icon name="lorc/light-bulb" size={15} color={PRISM_THEME.gold} noShadow />
            <View style={styles.blueprintCopy}>
              <Text style={styles.blueprintTitle} numberOfLines={2}>
                Match Helper: {preview.blueprintNeed.summary}
              </Text>
              <Text style={styles.blueprintSub}>
                {preview.blueprintNeed.matchingBoardIndices.length > 0
                  ? `${preview.blueprintNeed.matchingBoardIndices.length} match${preview.blueprintNeed.matchingBoardIndices.length === 1 ? '' : 'es'} glowing on board`
                  : 'Not on board — Discard or cast a Spell'}
              </Text>
            </View>
          </View>
        )}

        {showingReceipt && lastResult && (
          <View testID="prism-score-receipt" style={styles.receiptBlock}>
            <View style={styles.handBannerRow}>
              <View style={[styles.handNamePill, { backgroundColor: PRISM_THEME.goldDark }]}>
                <Text style={styles.handNameText} numberOfLines={1}>
                  LAST: {lastResult.patternHandName}
                </Text>
              </View>
              <Text style={styles.levelInlineText}>Lv.{lastResult.patternHandLevel}</Text>
              <Text style={styles.receiptTotalTag}>+{formatScore(lastResult.finalScore)}!</Text>
            </View>

            {receiptStepsScroll}
          </View>
        )}

        {!showingInvalidDiag && !showingBlueprint && (
          <View style={styles.mathRow}>
            <View style={styles.chipsBox}>
              <Text style={styles.mathMicroLabel}>CHIPS</Text>
              <Text
                style={styles.chipsValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatScore(displayedChips)}
              </Text>
            </View>

            <Text style={styles.timesGlyph}>×</Text>

            <View style={styles.multBox}>
              <Text style={styles.mathMicroLabel}>MULT</Text>
              <Text
                style={styles.multValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatMult(displayedMult)}
              </Text>
            </View>

            <Text style={styles.equalsGlyph}>=</Text>

            <View style={styles.totalBox}>
              <Text style={styles.mathMicroLabel}>
                {showingValidPreview ? 'EST.' : showingReceipt ? 'SCORED' : 'READY'}
              </Text>
              <Text
                style={[
                  styles.totalValue,
                  showingValidPreview && preview.wouldClearBlind && styles.totalValueClear,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatScore(displayedTotal)}
              </Text>
            </View>
          </View>
        )}

        {!showingValidPreview && !showingInvalidDiag && !showingBlueprint && !showingReceipt && (
          <Text style={styles.idlePrompt}>
            {preview.selectedCount === 0
              ? 'Pick 3 cards: each trait all-same or all-different'
              : preview.selectedCount === 1
                ? '1/3 selected — pick 2 more cards'
                : '2/3 selected — pick 1 more card'}
          </Text>
        )}
      </Animated.View>

      {statsStrip}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    padding: 12,
    gap: 10,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  containerCompact: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 5,
    borderRadius: 12,
    borderBottomWidth: 3,
  },
  plaqueTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.dark,
    zIndex: 5,
  },
  plaqueStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 10,
    borderWidth: 1.1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    zIndex: 1,
  },
  plaqueStitchCompact: {
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 9,
  },
  anteRibbonText: {
    fontFamily: MONO_FONT,
    fontWeight: '900',
    fontSize: 11,
    letterSpacing: 0.6,
    fontVariant: ['tabular-nums'],
  },
  compactTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    zIndex: 2,
  },
  anteBadgeCompact: {
    backgroundColor: PRISM_THEME.gold,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: PRISM_THEME.goldEdge,
    borderBottomWidth: 2,
    borderBottomColor: PRISM_THEME.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  blindTitleCompact: {
    flex: 1,
    fontSize: 13,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  compactScoreInline: {
    fontSize: 13,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  compactScoreTarget: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  clearsBadgeCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  progressTrackCompact: {
    height: 6,
    borderRadius: 999,
    backgroundColor: PRISM_THEME.feltDeep,
    borderWidth: 1,
    borderColor: 'rgba(215, 190, 150, 0.2)',
    overflow: 'hidden',
    position: 'relative',
    zIndex: 2,
  },
  bossRuleBannerCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PRISM_THEME.bossBg,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.45)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    zIndex: 2,
  },
  equationBoxCompact: {
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(215, 190, 150, 0.24)',
    paddingHorizontal: 6,
    paddingVertical: 4,
    zIndex: 2,
  },
  compactEqWrap: {
    gap: 4,
  },
  compactHandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  handNamePillCompact: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 253, 245, 0.45)',
    maxWidth: '62%',
  },
  handNameTextCompact: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: '#FFFFFF',
    flexShrink: 1,
  },
  levelInlineText: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.gold,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  goldDeltaInline: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.econGreen,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  shatterRiskInline: {
    fontSize: 11,
    fontWeight: '800',
    color: '#67E8F9',
  },
  compactReceiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stepChipCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    maxWidth: 150,
  },
  stepLabelCompact: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
    flexShrink: 1,
  },
  stepDeltaCompact: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  compactMathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  chipsWashCompact: {
    flex: 1,
    backgroundColor: 'rgba(76, 195, 247, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(76, 195, 247, 0.42)',
    borderBottomWidth: 2,
    borderBottomColor: '#0E364D',
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  multWashCompact: {
    flex: 1,
    backgroundColor: 'rgba(244, 80, 107, 0.17)',
    borderWidth: 1,
    borderColor: 'rgba(244, 80, 107, 0.45)',
    borderBottomWidth: 2,
    borderBottomColor: '#4C1425',
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  totalWashCompact: {
    flex: 1.15,
    backgroundColor: 'rgba(242, 199, 68, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(242, 199, 68, 0.48)',
    borderBottomWidth: 2,
    borderBottomColor: PRISM_THEME.goldEdge,
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  chipsValueCompact: {
    fontSize: 14,
    fontWeight: '900',
    color: PRISM_THEME.chipsBlue,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  multValueCompact: {
    fontSize: 14,
    fontWeight: '900',
    color: PRISM_THEME.multRed,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  totalValueCompact: {
    fontSize: 14,
    fontWeight: '900',
    color: PRISM_THEME.gold,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  timesGlyphCompact: {
    fontSize: 13,
    fontWeight: '900',
    color: PRISM_THEME.multRed,
  },
  equalsGlyphCompact: {
    fontSize: 13,
    fontWeight: '900',
    color: PRISM_THEME.textMuted,
  },
  diagBlockCompact: {
    gap: 3,
  },
  diagPillCompact: {
    flex: 1,
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  blueprintRowCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  blueprintTitleCompact: {
    flex: 1,
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.brassLight,
  },
  compactStatsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 2,
  },
  compactStatItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 6,
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  statDivider: {
    width: 1,
    height: 16,
    backgroundColor: 'rgba(56, 94, 86, 0.5)',
  },
  statUrgentBg: {
    backgroundColor: 'rgba(220, 38, 38, 0.22)',
  },
  compactStatLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    letterSpacing: 0.3,
  },
  compactStatValue: {
    fontSize: 13,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  blindHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 2,
  },
  anteBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.6,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  blindTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  blindTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  bossRuleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PRISM_THEME.bossBg,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.5)',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    zIndex: 2,
  },
  bossRuleText: {
    flex: 1,
    fontSize: 11,
    color: '#FFE4E6',
    lineHeight: 15,
  },
  bossRuleLead: {
    fontWeight: '900',
    color: '#FDA4AF',
  },
  progressSection: {
    gap: 5,
    zIndex: 2,
  },
  scoreNumbersRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 8,
  },
  scoreLabelGroup: {
    flex: 1,
  },
  scoreCaption: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textMuted,
    letterSpacing: 0.8,
  },
  scoreValue: {
    fontSize: 17,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  scoreTarget: {
    fontSize: 13,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  remainingText: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  clearsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  clearsBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
    letterSpacing: 0.4,
  },
  progressTrack: {
    height: 9,
    borderRadius: 999,
    backgroundColor: PRISM_THEME.feltDeep,
    borderWidth: 1,
    borderColor: 'rgba(215, 190, 150, 0.25)',
    overflow: 'hidden',
    position: 'relative',
  },
  progressPreviewFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(242, 199, 68, 0.36)',
    borderRadius: 999,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  equationBox: {
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(215, 190, 150, 0.25)',
    padding: 9,
    gap: 7,
    zIndex: 2,
  },
  equationBoxArmed: {
    backgroundColor: '#0A252E',
    borderColor: 'rgba(76, 195, 247, 0.4)',
  },
  equationBoxClear: {
    backgroundColor: '#1B2F1B',
    borderColor: PRISM_THEME.stitchGold,
  },
  equationBoxInvalid: {
    backgroundColor: '#2B1319',
    borderColor: 'rgba(201, 59, 54, 0.55)',
  },
  handBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  handNamePill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 253, 245, 0.45)',
    maxWidth: '68%',
  },
  handNameText: {
    fontSize: 12,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: '#FFFFFF',
    flexShrink: 1,
  },
  shatterRiskPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(6, 182, 212, 0.2)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  shatterRiskText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#67E8F9',
  },
  mathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
  },
  chipsBox: {
    flex: 1,
    backgroundColor: 'rgba(76, 195, 247, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(76, 195, 247, 0.48)',
    borderBottomWidth: 3,
    borderBottomColor: '#0E364D',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  multBox: {
    flex: 1,
    backgroundColor: 'rgba(244, 80, 107, 0.17)',
    borderWidth: 1.5,
    borderColor: 'rgba(244, 80, 107, 0.5)',
    borderBottomWidth: 3,
    borderBottomColor: '#4C1425',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  totalBox: {
    flex: 1.15,
    backgroundColor: 'rgba(242, 199, 68, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(242, 199, 68, 0.52)',
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.goldEdge,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  mathMicroLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: PRISM_THEME.textMuted,
    letterSpacing: 0.7,
  },
  chipsValue: {
    fontSize: 17,
    fontWeight: '900',
    color: PRISM_THEME.chipsBlue,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  multValue: {
    fontSize: 17,
    fontWeight: '900',
    color: PRISM_THEME.multRed,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  totalValue: {
    fontSize: 17,
    fontWeight: '900',
    color: PRISM_THEME.gold,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  totalValueClear: {
    color: PRISM_THEME.brassLight,
  },
  timesGlyph: {
    fontSize: 17,
    fontWeight: '900',
    color: PRISM_THEME.multRed,
  },
  equalsGlyph: {
    fontSize: 16,
    fontWeight: '900',
    color: PRISM_THEME.textMuted,
  },
  diagBlock: {
    gap: 6,
  },
  diagPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  diagPill: {
    flex: 1,
    borderRadius: 7,
    paddingVertical: 5,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  diagPillOk: {
    backgroundColor: 'rgba(52, 211, 153, 0.16)',
  },
  diagPillBad: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
  },
  diagPillText: {
    fontSize: 11,
    fontWeight: '900',
  },
  diagTextOk: {
    color: PRISM_THEME.econGreen,
  },
  diagTextBad: {
    color: '#FCA5A5',
  },
  diagReason: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FECDD3',
    textAlign: 'center',
  },
  blueprintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 3,
  },
  blueprintCopy: {
    flex: 1,
    gap: 2,
  },
  blueprintTitle: {
    fontSize: 12,
    fontWeight: '900',
    color: PRISM_THEME.brassLight,
  },
  blueprintSub: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
  },
  receiptBlock: {
    gap: 6,
  },
  receiptTotalTag: {
    fontSize: 13,
    fontWeight: '900',
    color: PRISM_THEME.gold,
    marginLeft: 'auto',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  receiptStepsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 1,
  },
  stepChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: 190,
  },
  stepLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
    flexShrink: 1,
  },
  stepDelta: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  stepTotalChip: {
    backgroundColor: PRISM_THEME.gold,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  stepTotalText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#121212',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  idlePrompt: {
    fontSize: 11,
    fontWeight: '600',
    color: PRISM_THEME.textMuted,
    textAlign: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(215, 190, 150, 0.22)',
    paddingVertical: 6,
    paddingHorizontal: 4,
    zIndex: 2,
  },
  statWell: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 2,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textMuted,
    letterSpacing: 0.7,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  compactScoreRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  desktopScoreRight: {
    alignItems: 'flex-end',
    gap: 3,
  },
  lastHitBadge: {
    backgroundColor: 'rgba(52, 211, 153, 0.2)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  lastHitBadgeCompact: {
    backgroundColor: 'rgba(52, 211, 153, 0.22)',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  lastHitBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.econGreen,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
});

export default PrismScoreBanner;
