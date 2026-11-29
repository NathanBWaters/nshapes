import { MONO_FONT } from '@/utils/fonts';
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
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
  onExit: () => void;
  funRating?: FunRating | null;
  onRateFun?: (rating: FunRating | null) => void;
}

/** The minimal Free Play HUD: no round, timer or score target. */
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
          accessibilityRole="button"
          accessibilityLabel="Back to Main Menu"
        >
          <Icon name="ui/back-arrow" size={16} color={COLORS.deepOnyx} noShadow />
          <Text style={styles.exitButtonText}>Menu</Text>
        </TouchableOpacity>

        {/* Free Play fighter portrait */}
        <FighterAvatar
          character={character}
          size={34}
          health={3}
          maxHealth={3}
          mood={fighterMood}
          reaction={fighterReaction}
          streak={fighterStreak}
          framed
          interactive
          testID="freeplay-fighter-avatar"
        />

        <View style={styles.modeBadge}>
          <Text style={styles.modeBadgeText}>Free Play</Text>
        </View>

        <TouchableOpacity
          testID="freeplay-hint-btn"
          style={[
            styles.hintButton,
            playerStats.hints > 0 ? styles.hintButtonEnabled : styles.hintButtonDisabled,
            hasActiveHint && styles.hintButtonActive,
          ]}
          onPress={hasActiveHint ? onClearHint : onHintPress}
          disabled={playerStats.hints <= 0 && !hasActiveHint}
          accessibilityRole="button"
          accessibilityLabel={hasActiveHint ? 'Hide hint' : `Hint, ${playerStats.hints} left`}
        >
          <Icon name="lorc/light-bulb" size={14} color={COLORS.slateCharcoal} noShadow />
          <Text style={styles.hintCount}>
            {hasActiveHint ? 'Hide' : `Hint (${playerStats.hints})`}
          </Text>
        </TouchableOpacity>

        <View style={styles.statItem}>
          <Text style={styles.matchLabel}>Matches</Text>
          <Text style={styles.statValue}>{matchCount}</Text>
        </View>

        {matchCount > 0 && onRateFun && (
          <View style={styles.funGroup}>
            <TouchableOpacity
              testID="freeplay-fun-up"
              accessibilityRole="button"
              accessibilityLabel="Rate Free Play round as fun"
              accessibilityState={{ selected: funRating === 'up' }}
              onPress={() => onRateFun(funRating === 'up' ? null : 'up')}
              style={[styles.funBtn, funRating === 'up' && styles.funBtnUp]}
            >
              <Icon
                name="delapouite/thumb-up"
                size={14}
                color={funRating === 'up' ? COLORS.canvasWhite : COLORS.slateCharcoal}
                noShadow
              />
            </TouchableOpacity>
            <TouchableOpacity
              testID="freeplay-fun-down"
              accessibilityRole="button"
              accessibilityLabel="Rate Free Play round as not fun"
              accessibilityState={{ selected: funRating === 'down' }}
              onPress={() => onRateFun(funRating === 'down' ? null : 'down')}
              style={[styles.funBtn, funRating === 'down' && styles.funBtnDown]}
            >
              <Icon
                name="delapouite/thumb-down"
                size={14}
                color={funRating === 'down' ? COLORS.canvasWhite : COLORS.slateCharcoal}
                noShadow
              />
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
);

const styles = StyleSheet.create({
  header: {
    backgroundColor: COLORS.canvasWhite,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.slateCharcoal,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  exitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.canvasWhite,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 38,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: COLORS.slateCharcoal,
  },
  exitButtonText: {
    color: COLORS.deepOnyx,
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 0.4,
  },
  modeBadge: {
    backgroundColor: COLORS.logicTeal,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.button,
    borderWidth: 1,
    borderColor: COLORS.slateCharcoal,
  },
  modeBadgeText: {
    color: COLORS.canvasWhite,
    fontWeight: '700',
    fontSize: 12,
    textTransform: 'uppercase',
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.paperBeige,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADIUS.button,
    gap: 4,
    borderWidth: 1,
    borderColor: COLORS.slateCharcoal,
  },
  statValue: {
    color: COLORS.slateCharcoal,
    fontSize: 12,
    fontWeight: '600',
    fontFamily: MONO_FONT,
  },
  matchLabel: {
    color: COLORS.slateCharcoal,
    fontSize: 10,
    fontWeight: '600',
    marginRight: 2,
  },
  hintButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 36,
    borderRadius: RADIUS.button,
    gap: 4,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: COLORS.slateCharcoal,
  },
  hintButtonEnabled: {
    backgroundColor: COLORS.actionYellow,
  },
  hintButtonDisabled: {
    backgroundColor: COLORS.paperBeige,
    opacity: 0.55,
  },
  hintButtonActive: {
    backgroundColor: COLORS.impactOrange,
  },
  hintCount: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
  },
  funGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  funBtn: {
    width: 30,
    height: 28,
    borderRadius: RADIUS.button,
    borderWidth: 1,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  funBtnUp: {
    backgroundColor: COLORS.logicTeal,
  },
  funBtnDown: {
    backgroundColor: COLORS.impactOrange,
  },
});

export default FreePlayHeader;
