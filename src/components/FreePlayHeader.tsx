import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { Character, PlayerStats } from '@/types';
import { COLORS, RADIUS } from '@/utils/colors';
import { FighterAmbientMood } from '@/utils/fighterAnimations';
import { FighterAvatar } from './fighters';
import type { FighterAvatarReactionEvent } from './fighters/FighterAvatar';
import Icon from './Icon';
import type { FunRating } from '@/analytics/fightEvent';

interface FreePlayHeaderProps {
  character: Character;
  playerStats: PlayerStats;
  fighterMood: FighterAmbientMood;
  fighterReaction: FighterAvatarReactionEvent | null;
  fighterStreak: number;
  hasActiveHint: boolean;
  onHintPress: () => void;
  onClearHint: () => void;
  matchCount: number;
  /** Live zen session streak shown inline beside Matches on the single 48px row. */
  streak?: number;
  /** Optional testID for the inline zen stats group (e.g. `freeplay-zen-strip`). */
  statsTestID?: string;
  onExit: () => void;
  funRating?: FunRating | null;
  onRateFun?: (rating: FunRating | null) => void;
}

/** Single-row 48px perimeter Free Play HUD: [←] [Avatar] Matches 0 · Streak 0  [💡 0]. */
const FreePlayHeader: React.FC<FreePlayHeaderProps> = ({
  character,
  playerStats,
  fighterMood,
  fighterReaction,
  fighterStreak,
  hasActiveHint,
  onHintPress,
  onClearHint,
  matchCount,
  streak,
  statsTestID,
  onExit,
  funRating = null,
  onRateFun,
}) => (
  <View style={styles.header}>
    <View style={styles.statsRow}>
      <TouchableOpacity
        testID="freeplay-menu-btn"
        style={styles.exitButton}
        onPress={onExit}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityLabel="Back to Main Menu"
      >
        <Icon name="ui/back-arrow" size={16} color={COLORS.deepOnyx} noShadow />
      </TouchableOpacity>

      <FighterAvatar
        character={character}
        size={32}
        health={3}
        maxHealth={3}
        mood={fighterMood}
        reaction={fighterReaction}
        streak={fighterStreak}
        framed
        interactive
        testID="freeplay-fighter-avatar"
      />

      <View style={styles.inlineMetrics} testID={statsTestID}>
        <Text style={styles.metricLine} numberOfLines={1}>
          <Text style={styles.metricLabel}>Matches </Text>
          <Text style={styles.metricNum}>{matchCount}</Text>
          {streak !== undefined && (
            <>
              <Text style={styles.metricSep}> · </Text>
              <Text style={styles.metricLabel}>Streak </Text>
              <Text style={styles.metricNum}>{streak}</Text>
            </>
          )}
        </Text>
      </View>

      {matchCount > 0 && onRateFun && (
        <View style={styles.funGroup}>
          <TouchableOpacity
            testID="freeplay-fun-up"
            accessibilityRole="button"
            accessibilityLabel="Rate Free Play round as fun"
            accessibilityState={{ selected: funRating === 'up' }}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            onPress={() => onRateFun(funRating === 'up' ? null : 'up')}
            style={[styles.funBtn, funRating === 'up' && styles.funBtnUp]}
          >
            <Icon
              name="delapouite/thumb-up"
              size={13}
              color={funRating === 'up' ? COLORS.canvasWhite : COLORS.slateCharcoal}
              noShadow
            />
          </TouchableOpacity>
          <TouchableOpacity
            testID="freeplay-fun-down"
            accessibilityRole="button"
            accessibilityLabel="Rate Free Play round as not fun"
            accessibilityState={{ selected: funRating === 'down' }}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            onPress={() => onRateFun(funRating === 'down' ? null : 'down')}
            style={[styles.funBtn, funRating === 'down' && styles.funBtnDown]}
          >
            <Icon
              name="delapouite/thumb-down"
              size={13}
              color={funRating === 'down' ? COLORS.canvasWhite : COLORS.slateCharcoal}
              noShadow
            />
          </TouchableOpacity>
        </View>
      )}

      <TouchableOpacity
        testID="freeplay-hint-btn"
        style={[
          styles.hintButton,
          playerStats.hints > 0 ? styles.hintButtonEnabled : styles.hintButtonDisabled,
          hasActiveHint && styles.hintButtonActive,
        ]}
        hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
        onPress={hasActiveHint ? onClearHint : onHintPress}
        disabled={playerStats.hints <= 0 && !hasActiveHint}
        accessibilityRole="button"
        accessibilityLabel={hasActiveHint ? 'Hide hint' : `Hint, ${playerStats.hints} left`}
      >
        <Icon name="lorc/light-bulb" size={14} color={COLORS.slateCharcoal} noShadow />
        <Text style={styles.hintCount}>
          {hasActiveHint ? 'Hide' : `${playerStats.hints}`}
        </Text>
      </TouchableOpacity>
    </View>
  </View>
);

const styles = StyleSheet.create({
  header: {
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(56, 56, 56, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 48,
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 8,
  },
  exitButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.paperBeige,
    borderRadius: 9,
    flexShrink: 0,
  },
  inlineMetrics: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  metricLine: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    color: COLORS.slateCharcoal,
  },
  metricLabel: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.slateCharcoal,
    opacity: 0.72,
  },
  metricNum: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.deepOnyx,
  },
  metricSep: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
    opacity: 0.35,
  },
  hintButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    height: 34,
    minWidth: 44,
    borderRadius: RADIUS.button,
    gap: 4,
    flexShrink: 0,
  },
  hintButtonEnabled: {
    backgroundColor: COLORS.actionYellow,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: COLORS.slateCharcoal,
  },
  hintButtonDisabled: {
    backgroundColor: COLORS.paperBeige,
    opacity: 0.55,
  },
  hintButtonActive: {
    backgroundColor: COLORS.impactOrange,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: COLORS.slateCharcoal,
  },
  hintCount: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 12.5,
    fontWeight: '900',
    color: COLORS.slateCharcoal,
  },
  funGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  funBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  funBtnUp: {
    backgroundColor: COLORS.tealSurface,
  },
  funBtnDown: {
    backgroundColor: COLORS.orangeSurface,
  },
});

export default FreePlayHeader;
