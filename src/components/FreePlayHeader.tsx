import React from 'react';
import { Image, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { Character, PlayerStats } from '@/types';
import { PAPER } from '@/utils/colors';
import { PaperTextureLayer } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from '@/components/papercraft/nb3BattleUiAssets';
import { FighterAmbientMood } from '@/utils/fighterAnimations';
import { FighterAvatar } from './fighters';
import type { FighterAvatarReactionEvent } from './fighters/FighterAvatar';
import HintButton, { DEFAULT_HINT_COOLDOWN_MS } from './HintButton';
import Icon from './Icon';
import type { FunRating } from '@/analytics/fightEvent';

interface FreePlayHeaderProps {
  character: Character;
  playerStats: PlayerStats;
  fighterMood: FighterAmbientMood;
  fighterReaction: FighterAvatarReactionEvent | null;
  fighterStreak: number;
  hasActiveHint: boolean;
  /** Remaining cooldown (ms) before another Hint can be triggered */
  hintCooldownMs?: number;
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
  hintCooldownMs = 0,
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
    <PaperTextureLayer tone="cream" opacity={0.55} />
    <View pointerEvents="none" style={styles.bottomStitch} />
    <View style={styles.statsRow}>
      <TouchableOpacity
        testID="freeplay-menu-btn"
        style={styles.exitButton}
        onPress={onExit}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityLabel="Back to Main Menu"
      >
        <View pointerEvents="none" accessibilityLabel="icon-ui/back-arrow" style={{ width: 32, height: 32 }}>
          <Image
            source={NB3_ASSETS.mapIconBack}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={{ width: '100%', height: '100%' }}
          />
        </View>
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
        <View style={styles.metricPill}>
          <NineSlicePlate
            source={NB3_BATTLE_UI_ASSETS.battleHudPill}
            slice={NB3_BATTLE_UI_SLICES.battleHudPill.slice}
            edgeWidth={{ top: 6, right: 12, bottom: 7, left: 12 }}
          />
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
              color={funRating === 'up' ? PAPER.cream : PAPER.ink}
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
              color={funRating === 'down' ? PAPER.cream : PAPER.ink}
              noShadow
            />
          </TouchableOpacity>
        </View>
      )}

      <HintButton
        testID="freeplay-hint-btn"
        cooldownTestID="freeplay-hint-cooldown"
        hints={playerStats.hints}
        disabled={!hasActiveHint && (playerStats.hints <= 0 || hintCooldownMs > 0)}
        cooldownMs={hintCooldownMs}
        cooldownTotalMs={DEFAULT_HINT_COOLDOWN_MS}
        activeHideLabel={hasActiveHint}
        variant="freeplay"
        hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
        onPress={hasActiveHint ? onClearHint : onHintPress}
      />
    </View>
  </View>
);

const styles = StyleSheet.create({
  header: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderBottomWidth: 1.5,
    borderBottomColor: PAPER.kraftDark,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 48,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  bottomStitch: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 2.5,
    height: 0,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 8,
    zIndex: 2,
  },
  exitButton: {
    position: 'relative',
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    flexShrink: 0,
  },
  exitButtonStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  inlineMetrics: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  metricPill: {
    position: 'relative',
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  metricLine: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    color: PAPER.ink,
  },
  metricLabel: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
  metricNum: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.ink,
  },
  metricSep: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: PAPER.kraftDark,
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
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: PAPER.kraftDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  funBtnUp: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
  },
  funBtnDown: {
    backgroundColor: PAPER.terracotta,
    borderColor: '#8E350E',
  },
});

export default FreePlayHeader;
