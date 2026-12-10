import React, { useCallback, useMemo } from 'react';
import {
  Image,
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { PopIn } from '@/adventure/components/ui';
import {
  PaperRibbon,
  PaperTextureLayer,
  PaperTitle,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from '@/components/papercraft/nb3BattleUiAssets';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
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

  useKeyboardNav({
    priority: KEY_PRIORITY.SCREEN,
    onConfirm: () => launchDifficulty(highlightedDifficulty),
    onCancel: onExitGame,
  });

  return (
    <View style={styles.container} testID="difficulty-selection">
      <PaperTextureLayer tone="cream" opacity={0.78} />

      <View style={styles.eyebrow}>
        <NineSlicePlate
          source={NB3_HUB_ASSETS.workbenchHeader}
          slice={NB3_HUB_SLICES.workbenchHeader.slice}
          edgeWidth={{ top: 12, right: 16, bottom: 12, left: 16 }}
        />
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
            <View pointerEvents="none" accessibilityLabel="icon-ui/back-arrow" style={{ width: 34, height: 34 }}>
              <Image
                source={NB3_ASSETS.mapIconBack}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={{ width: '100%', height: '100%' }}
              />
            </View>
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}
        <View style={styles.eyebrowCenter}>
          <Image
            source={NB3_ASSETS.homeIconTarget}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={{ width: 22, height: 22 }}
          />
          <Text style={styles.eyebrowText} numberOfLines={1}>
            Free Play
          </Text>
        </View>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: 18 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerSection}>
          <PaperTitle
            text="Tap to Play"
            size={26}
            color={PAPER.navy}
            outlineColor={PAPER.stickerWhite}
            extrudeColor={PAPER.kraftRim}
            outlineWidth={2.5}
            extrudeDepth={2.5}
          />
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
                        styles.difficultyPressable,
                        pressed && styles.cardPressed,
                        WEB_POINTER,
                      ]}
                    >
                      <View
                        style={[
                          styles.difficultySurface,
                          isHighlighted && styles.difficultySurfaceHighlighted,
                        ]}
                      >
                        <NineSlicePlate
                          source={isHighlighted ? NB3_HUB_ASSETS.cardEquipped : NB3_HUB_ASSETS.cardCream}
                          slice={isHighlighted ? NB3_HUB_SLICES.cardEquipped.slice : NB3_HUB_SLICES.cardCream.slice}
                          edgeWidth={{ top: 12, right: 12, bottom: 13, left: 12 }}
                        />
                        <View style={styles.difficultyCardContent}>
                          {badgeLabel && (
                            <PaperRibbon
                              testID={`freeplay-badge-${difficulty}`}
                              tone={isHighlighted ? 'navy' : 'cream'}
                              size="xs"
                              notches="left"
                              label={badgeLabel}
                              style={styles.cornerRibbon}
                              textStyle={styles.cornerRibbonText}
                            />
                          )}

                          <View
                            style={[
                              styles.difficultyIconContainer,
                              isHighlighted && styles.difficultyIconHighlighted,
                            ]}
                          >
                            <Icon name={info.icon} size={28} color={PAPER.ink} noShadow />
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
                        </View>
                      </View>
                    </Pressable>
                  </PopIn>
                );
              })}
            </View>
          ))}
        </View>

        <View testID="freeplay-rule-reminder" style={styles.infoSurface}>
          <NineSlicePlate
            source={NB3_BATTLE_UI_ASSETS.briefingGoalCard}
            slice={NB3_BATTLE_UI_SLICES.briefingGoalCard.slice}
            edgeWidth={{ top: 12, right: 12, bottom: 13, left: 12 }}
          />
          <View style={styles.infoSection}>
            <Text style={styles.infoText}>
              Match 3 cards: each trait must be ALL THE SAME or ALL DIFFERENT — never 2 alike and 1 odd! Relaxed boards have no clock and no hearts.
            </Text>
            {showKeyboardHint && (
              <Text style={styles.keyboardHint}>
                Press Enter or Space to jump straight into {DIFFICULTY_INFO[highlightedDifficulty].label}.
              </Text>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
    backgroundColor: PAPER.creamDeep,
  },
  eyebrow: {
    position: 'relative',
    minHeight: 52,
    backgroundColor: PAPER.walnut,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    overflow: 'hidden',
    zIndex: 2,
  },
  eyebrowStitch: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 3,
    height: 0,
    borderBottomWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchLight,
  },
  backButton: {
    position: 'relative',
    width: 44,
    height: 44,
    marginVertical: -4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  backButtonStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 7,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  headerSpacer: {
    width: 36,
  },
  eyebrowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexShrink: 1,
  },
  eyebrowText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.cream,
    fontWeight: '900',
    fontSize: 14.5,
    textTransform: 'uppercase',
    letterSpacing: 1.8,
    flexShrink: 1,
    textAlign: 'center',
  },
  scroll: {
    flex: 1,
    zIndex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 14,
    justifyContent: 'center',
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
  },
  headerSection: {
    alignItems: 'center',
    gap: 2,
  },
  subtitle: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '600',
    color: PAPER.inkMuted,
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
  difficultyPressable: {
    flex: 1,
    width: '100%',
  },
  difficultySurface: {
    position: 'relative',
    flex: 1,
    width: '100%',
    borderRadius: 14,
    ...PAPER_SHADOW.sm,
  },
  difficultySurfaceHighlighted: {
    ...PAPER_SHADOW.md,
  },
  difficultyCardContent: {
    position: 'relative',
    flex: 1,
    paddingTop: 30,
    paddingBottom: 15,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  cardPressed: {
    transform: [{ scale: SCALE.press }],
    opacity: 0.92,
  },
  cornerRibbon: {
    position: 'absolute',
    top: 6,
    right: 0,
    zIndex: 8,
  },
  cornerRibbonText: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  difficultyIconContainer: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: PAPER.stickerWhite,
    borderWidth: 2,
    borderColor: PAPER.kraftDark,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 2,
    ...PAPER_SHADOW.sm,
  },
  difficultyIconHighlighted: {
    backgroundColor: PAPER.stickerWhite,
    borderColor: PAPER.goldEdge,
  },
  difficultyLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15.5,
    fontWeight: '900',
    color: PAPER.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    textAlign: 'center',
    flexShrink: 1,
  },
  difficultyFeatures: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '700',
    color: PAPER.ink,
    textAlign: 'center',
    flexShrink: 1,
  },
  difficultyLabelHighlighted: {
    color: PAPER.ink,
  },
  difficultyTraits: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkSoft,
    textAlign: 'center',
    flexShrink: 1,
  },
  difficultyTraitsHighlighted: {
    color: PAPER.inkMuted,
  },
  infoSurface: {
    position: 'relative',
    width: '100%',
    borderRadius: 12,
    ...PAPER_SHADOW.sm,
  },
  infoSection: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
  },
  infoText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
    textAlign: 'center',
    lineHeight: 16.5,
    flexShrink: 1,
  },
  keyboardHint: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkSoft,
    textAlign: 'center',
    flexShrink: 1,
  },
});

export default DifficultySelection;
