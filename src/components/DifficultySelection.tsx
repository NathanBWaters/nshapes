import React, { useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { PopIn } from '@/adventure/components/ui';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { COLORS, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { WEB_POINTER } from '@/utils/webStyle';
import { FreePlayDifficultyStorage } from '@/utils/freePlayStorage';
import { triggerHaptic } from '@/utils/haptics';
import { SCALE, STAGGER, staggerDelay } from '@/utils/motion';
import { playSound } from '@/utils/sounds';
import { FreePlayDifficulty } from '@/types';
import Icon, { IconName } from './Icon';

interface DifficultySelectionProps {
  onStart: (difficulty: FreePlayDifficulty) => void;
  onExitGame?: () => void;
}

const DIFFICULTY_ROWS: readonly (readonly FreePlayDifficulty[])[] = [
  ['easy', 'medium'],
  ['hard', 'omega'],
];

const DIFFICULTY_INFO: Record<
  FreePlayDifficulty,
  { label: string; description: string; traits: string; icon: IconName }
> = {
  easy: { label: 'Easy', description: 'Shapes & Colors', traits: '2 traits', icon: 'lorc/feather' },
  medium: { label: 'Medium', description: '+ Numbers', traits: '3 traits', icon: 'lorc/archery-target' },
  hard: { label: 'Hard', description: '+ Shading', traits: '4 traits', icon: 'lorc/diamond-hard' },
  omega: { label: 'Omega', description: '+ Card Colors', traits: '5 traits', icon: 'lorc/brain' },
};

const DifficultySelection: React.FC<DifficultySelectionProps> = ({ onStart, onExitGame }) => {
  const insets = usePWASafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const showKeyboardHint = Platform.OS === 'web' && windowWidth >= 640;
  const lastPlayed = useMemo(() => FreePlayDifficultyStorage.get(), []);
  const highlightedDifficulty = useMemo(
    () => lastPlayed ?? FreePlayDifficultyStorage.getDefault(),
    [lastPlayed]
  );

  const launchDifficulty = useCallback(
    (difficulty: FreePlayDifficulty) => {
      triggerHaptic('light');
      playSound('click');
      FreePlayDifficultyStorage.set(difficulty);
      onStart(difficulty);
    },
    [onStart]
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        launchDifficulty(highlightedDifficulty);
      } else if (e.key === 'Escape' && onExitGame) {
        e.preventDefault();
        onExitGame();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [highlightedDifficulty, launchDifficulty, onExitGame]);

  return (
    <View style={styles.container} testID="difficulty-selection">
      <View style={styles.eyebrow}>
        {onExitGame ? (
          <Pressable
            onPress={() => {
              triggerHaptic('light');
              playSound('click');
              onExitGame();
            }}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Back to Main Menu"
            testID="difficulty-back"
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.cardPressed,
              WEB_POINTER,
            ]}
          >
            <Icon name="ui/back-arrow" size={18} color={COLORS.deepOnyx} noShadow />
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}
        <Text style={styles.eyebrowText} numberOfLines={1}>
          Free Play
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: 18 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerSection}>
          <Text style={styles.title}>Tap to Play</Text>
          <Text style={styles.subtitle}>Pick a board — starts right away</Text>
        </View>

        <View style={styles.difficultyGrid}>
          {DIFFICULTY_ROWS.map((row, rowIdx) => (
            <View key={row.join('-')} style={styles.difficultyRow}>
              {row.map((difficulty, colIdx) => {
                const idx = rowIdx * 2 + colIdx;
                const info = DIFFICULTY_INFO[difficulty];
                const isHighlighted = highlightedDifficulty === difficulty;
                const badgeLabel =
                  lastPlayed === difficulty
                    ? 'LAST PLAYED'
                    : !lastPlayed && isHighlighted
                      ? 'RECOMMENDED'
                      : null;

                return (
                  <PopIn
                    key={difficulty}
                    delay={staggerDelay(idx, 4, STAGGER.card)}
                    style={styles.difficultyCell}
                  >
                    <Pressable
                      testID={`freeplay-difficulty-${difficulty}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Start Free Play on ${info.label}: ${info.description}`}
                      onPress={() => launchDifficulty(difficulty)}
                      style={({ pressed }) => [
                        styles.difficultyCard,
                        isHighlighted && styles.difficultyCardHighlighted,
                        pressed && styles.cardPressed,
                        WEB_POINTER,
                      ]}
                    >
                      {badgeLabel && (
                        <View
                          testID={`freeplay-badge-${difficulty}`}
                          style={[
                            styles.cornerBadge,
                            isHighlighted ? styles.cornerBadgeHighlighted : styles.cornerBadgeDefault,
                          ]}
                        >
                          <Text
                            style={[
                              styles.cornerBadgeText,
                              isHighlighted && styles.cornerBadgeTextHighlighted,
                            ]}
                          >
                            {badgeLabel}
                          </Text>
                        </View>
                      )}

                      <View
                        style={[
                          styles.difficultyIconContainer,
                          isHighlighted && styles.difficultyIconHighlighted,
                        ]}
                      >
                        <Icon name={info.icon} size={30} color={COLORS.slateCharcoal} noShadow />
                      </View>

                      <Text
                        style={[
                          styles.difficultyLabel,
                          isHighlighted && styles.difficultyLabelHighlighted,
                        ]}
                      >
                        {info.label}
                      </Text>

                      <Text
                        style={[
                          styles.difficultyFeatures,
                          isHighlighted && styles.difficultyLabelHighlighted,
                        ]}
                        numberOfLines={1}
                      >
                        {info.description}
                      </Text>

                      <Text
                        style={[
                          styles.difficultyTraits,
                          isHighlighted && styles.difficultyTraitsHighlighted,
                        ]}
                        numberOfLines={1}
                      >
                        {info.traits}
                      </Text>
                    </Pressable>
                  </PopIn>
                );
              })}
            </View>
          ))}
        </View>

        <View style={styles.infoSection} testID="freeplay-rule-reminder">
          <Text style={styles.infoText}>
            Match 3 cards: each feature must be ALL THE SAME or ALL DIFFERENT — never 2 alike and 1 odd! No clock, no hearts.
          </Text>
          {showKeyboardHint && (
            <Text style={styles.keyboardHint}>
              Press Enter or Space to jump straight into {DIFFICULTY_INFO[highlightedDifficulty].label}.
            </Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.paperBeige,
  },
  eyebrow: {
    minHeight: 48,
    backgroundColor: COLORS.tealSurface,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: COLORS.slateCharcoal,
  },
  headerSpacer: {
    width: 36,
  },
  eyebrowText: {
    fontFamily: DISPLAY_FONT,
    color: COLORS.canvasWhite,
    fontWeight: '900',
    fontSize: 14.5,
    textTransform: 'uppercase',
    letterSpacing: 1.8,
    flexShrink: 1,
    textAlign: 'center',
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 16,
    justifyContent: 'center',
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
  },
  headerSection: {
    alignItems: 'center',
    gap: 3,
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontSize: 26,
    fontWeight: '900',
    color: COLORS.slateCharcoal,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.slateCharcoal,
    opacity: 0.72,
    textAlign: 'center',
    flexShrink: 1,
  },
  difficultyGrid: {
    gap: 12,
  },
  difficultyRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
  },
  difficultyCell: {
    flex: 1,
    minWidth: 0,
  },
  difficultyCard: {
    position: 'relative',
    flex: 1,
    width: '100%',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADIUS.module,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: 'rgba(56, 56, 56, 0.24)',
    paddingTop: 26,
    paddingBottom: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  difficultyCardHighlighted: {
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2.5,
    borderBottomWidth: 5,
    borderColor: COLORS.slateCharcoal,
  },
  cardPressed: {
    transform: [{ scale: SCALE.press }],
    opacity: 0.92,
  },
  cornerBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  cornerBadgeDefault: {
    backgroundColor: COLORS.paperBeige,
  },
  cornerBadgeHighlighted: {
    backgroundColor: COLORS.deepOnyx,
  },
  cornerBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: COLORS.slateCharcoal,
  },
  cornerBadgeTextHighlighted: {
    color: COLORS.actionYellow,
  },
  difficultyIconContainer: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.paperBeige,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 2,
  },
  difficultyIconHighlighted: {
    backgroundColor: 'rgba(255, 253, 247, 0.85)',
  },
  difficultyLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.slateCharcoal,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    textAlign: 'center',
    flexShrink: 1,
  },
  difficultyFeatures: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
    textAlign: 'center',
    flexShrink: 1,
  },
  difficultyLabelHighlighted: {
    color: COLORS.deepOnyx,
  },
  difficultyTraits: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
    opacity: 0.58,
    textAlign: 'center',
    flexShrink: 1,
  },
  difficultyTraitsHighlighted: {
    color: COLORS.deepOnyx,
    opacity: 0.72,
  },
  infoSection: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    gap: 4,
  },
  infoText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '500',
    color: COLORS.slateCharcoal,
    opacity: 0.72,
    textAlign: 'center',
    lineHeight: 16.5,
    flexShrink: 1,
  },
  keyboardHint: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.slateCharcoal,
    opacity: 0.56,
    textAlign: 'center',
    flexShrink: 1,
  },
});

export default DifficultySelection;
