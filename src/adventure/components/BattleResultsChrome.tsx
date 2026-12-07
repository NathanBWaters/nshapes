/**
 * Shared Post-Battle UI Chrome reused across Adventure Mode (`LevelResults`)
 * AND Starfall Summit (`SpireRewardScreen`, `SpireEndScreen`).
 *
 * Centralizes the screen shell, dark-onyx ceremonial hero stage, sunburst,
 * fighter-vs-foe matchup strip, translucent score strip, social action pills,
 * outcome checklist, stat tiles, and sticky bottom footer so styling changes
 * apply identically across both modes.
 */
import React, { useContext, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { Svg, Circle, Path, G } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { AnimatedInkCheck } from '@/components/InkStrokeDraw';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { band, sfx } from '@/audio';
import { useCharacterLoadout } from '@/context/WardrobeContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getEmoteById } from '@/rig/emotes';
import type { WardrobeLoadout } from '@/rig/types';
import type { CharacterName } from '@/types';
import { COLORS } from '@/utils/colors';
import { MS } from '@/utils/motion';
import {
  HeroSpotlightHop,
  ResultsCard,
  ScoreTilePop,
  TickAt,
  VictorySeal,
  VictorySunburst,
} from './ResultsMotion';
import { INK } from './ui';

/** Built-in Mashimaro emotes suitable for a victorious Hero Spotlight celebration. */
export const CELEBRATORY_EMOTE_IDS: ReadonlySet<string> = new Set([
  'victory_boogie',
  'happy_zoomies_spin',
  'hero_bow',
  'muscle_flex',
  'cool_shades_flex',
  'bouncy_vibe',
]);

/**
 * Picks the victorious fighter's celebration emote:
 * honors `favoriteEmoteId` when celebratory, else scales by star rank
 * (`victory_boogie` on 3★, `bouncy_vibe` on 2★, `hero_bow` on 1★).
 */
export function resolveVictoryEmoteId(
  favoriteEmoteId: string | null | undefined,
  stars: number
): string {
  if (favoriteEmoteId && CELEBRATORY_EMOTE_IDS.has(favoriteEmoteId)) {
    return favoriteEmoteId;
  }
  if (stars >= 3) return 'victory_boogie';
  if (stars === 2) return 'bouncy_vibe';
  return 'hero_bow';
}

/** Tactile comic-inked golden laurel wreath + spotlight halo ring behind the Hero Medallion. */
const GoldenLaurelHalo: React.FC<{ perfect: boolean }> = ({ perfect }) => (
  <Svg
    width={148}
    height={132}
    viewBox="0 0 148 132"
    style={st.laurelSvg}
    pointerEvents="none"
  >
    {/* Subtle luminous outer halo ring */}
    <Circle
      cx={74}
      cy={66}
      r={64}
      fill="none"
      stroke={perfect ? '#FFE033' : '#F5B800'}
      strokeWidth={perfect ? 2.5 : 1.8}
      strokeDasharray="6 5"
      opacity={perfect ? 0.72 : 0.45}
    />
    {/* Left golden laurel sprig */}
    <G fill="#F5B800" stroke="#1A1715" strokeWidth={1.7} strokeLinejoin="round">
      <Path d="M16 92 C7 82, 8 68, 17 72 C22 75, 22 86, 16 92 Z" />
      <Path d="M10 74 C3 62, 7 48, 16 54 C21 58, 18 69, 10 74 Z" fill="#FFE033" />
      <Path d="M12 54 C8 40, 15 28, 23 36 C26 40, 21 51, 12 54 Z" />
      <Path d="M22 36 C21 23, 30 15, 36 24 C38 29, 31 37, 22 36 Z" fill="#FFE033" />
    </G>
    {/* Right golden laurel sprig (mirrored) */}
    <G fill="#F5B800" stroke="#1A1715" strokeWidth={1.7} strokeLinejoin="round">
      <Path d="M132 92 C141 82, 140 68, 131 72 C126 75, 126 86, 132 92 Z" />
      <Path d="M138 74 C145 62, 141 48, 132 54 C127 58, 130 69, 138 74 Z" fill="#FFE033" />
      <Path d="M136 54 C140 40, 133 28, 125 36 C122 40, 127 51, 136 54 Z" />
      <Path d="M126 36 C127 23, 118 15, 112 24 C110 29, 117 37, 126 36 Z" fill="#FFE033" />
    </G>
  </Svg>
);

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

export const BATTLE_RESULTS_BODY_STYLE: ViewStyle = {
  paddingHorizontal: 12,
  paddingVertical: 8,
  gap: 7,
  alignItems: 'stretch',
};

export interface BattleResultsShellProps {
  backgroundColor: string;
  cardMaxWidth?: number;
  applyTopInset?: boolean;
  reduced?: boolean;
  stampStars?: number;
  useResultsCard?: boolean;
  scrollRef?: React.RefObject<ScrollView | null>;
  onScrollBeginDrag?: () => void;
  testID?: string;
  footer?: React.ReactNode;
  footerTestID?: string;
  afterCard?: React.ReactNode;
  children: React.ReactNode;
}

export const BattleResultsShell: React.FC<BattleResultsShellProps> = ({
  backgroundColor,
  cardMaxWidth = 460,
  applyTopInset = true,
  reduced = false,
  stampStars = 0,
  useResultsCard = true,
  scrollRef,
  onScrollBeginDrag,
  testID,
  footer,
  footerTestID,
  afterCard,
  children,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const card = useResultsCard ? (
    <ResultsCard reduced={reduced} stampStars={stampStars} style={[st.card, { maxWidth: cardMaxWidth }]}>
      {children}
    </ResultsCard>
  ) : (
    <View style={[st.card, { maxWidth: cardMaxWidth }]}>{children}</View>
  );

  return (
    <View
      testID={testID}
      style={[
        st.root,
        {
          backgroundColor,
          paddingTop: applyTopInset ? insets.top + 6 : 6,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <ScrollView ref={scrollRef} contentContainerStyle={st.scroll} onScrollBeginDrag={onScrollBeginDrag}>
        {card}
      </ScrollView>
      {footer ? (
        <View
          testID={footerTestID}
          style={[st.footer, { paddingBottom: Math.max(insets.bottom, 10) }]}
        >
          <View style={[st.footerInner, { maxWidth: cardMaxWidth }]}>{footer}</View>
        </View>
      ) : null}
      {afterCard}
    </View>
  );
};

export interface HeroMatchupProps {
  fighter: CharacterName;
  health: number;
  maxHealth: number;
  won: boolean;
  cheer?: boolean;
  stars?: number;
  fighterTestID?: string;
  /** Optional frozen/dev wardrobe override (falls back to active WardrobeContext loadout when omitted). */
  loadoutOverride?: WardrobeLoadout | null;
  foe: Parameters<typeof EnemyAvatar>[0]['enemy'];
  foeHp?: number;
  foeMaxHp?: number;
  foeKnockedOut?: boolean;
  foeMood?: 'idle' | 'cornered' | 'victory';
  koTagText?: string;
  foeTestID?: string;
  seal?: { label: string; accent?: 'gold' | 'teal' | 'coral'; at: number } | null;
  /** True once the intro choreography has settled (switches hero tap from skip to extra joy hop). */
  introSettled?: boolean;
  /** Optional callback fired when the player taps the victorious hero post-settle for extra cheer. */
  onHeroCelebrateTap?: () => void;
}

export interface BattleResultsHeroBandProps {
  won: boolean;
  sunburstStars?: number;
  reduced: boolean;
  bannerText: string;
  bannerTestID?: string;
  bannerRight?: React.ReactNode;
  matchup?: HeroMatchupProps | null;
  crestSlot?: React.ReactNode;
  title: string;
  titleTestID?: string;
  titleCompact?: boolean;
  /** Tighter vertical spacing & avatar sizes for 9:16 Highlight Reel cards */
  reelCompact?: boolean;
  subtitle?: string | null;
  subtitleTestID?: string;
  onPress?: () => void;
  children?: React.ReactNode;
}

export const BattleResultsHeroBand: React.FC<BattleResultsHeroBandProps> = ({
  won,
  sunburstStars = 0,
  reduced,
  bannerText,
  bannerTestID,
  bannerRight,
  matchup,
  crestSlot,
  title,
  titleTestID,
  titleCompact = false,
  reelCompact = false,
  subtitle,
  subtitleTestID,
  onPress,
  children,
}) => {
  const osReducedMotion = useReducedMotion();
  const savedHeroLoadout = useCharacterLoadout(matchup?.fighter ?? null);
  const heroLoadout = matchup?.loadoutOverride ?? savedHeroLoadout;
  const [tapBounceCount, setTapBounceCount] = useState(0);

  const heroStars = matchup?.stars ?? sunburstStars;
  const isVictorySpotlight = Boolean(matchup && won && !reelCompact);
  const isIntroSettled = matchup?.introSettled ?? (Boolean(matchup?.cheer) || reduced);

  const celebrationEmote = useMemo(() => {
    if (!isVictorySpotlight) return null;
    // Every 3rd post-settle tap surprises the player with a joyful 360° zoomie spin!
    if (tapBounceCount > 0 && tapBounceCount % 3 === 0) {
      return getEmoteById('happy_zoomies_spin');
    }
    const emoteId = resolveVictoryEmoteId(heroLoadout.favoriteEmoteId, heroStars);
    return getEmoteById(emoteId);
  }, [isVictorySpotlight, heroLoadout.favoriteEmoteId, heroStars, tapBounceCount]);

  const handleHeroSpotlightPress = () => {
    if (!matchup) return;
    if (!isIntroSettled && onPress) {
      onPress();
      return;
    }
    setTapBounceCount(c => c + 1);
    if (typeof band?.fighterCall === 'function') {
      band.fighterCall(matchup.fighter, 'cheer', { bypassCooldown: true });
    }
    matchup.onHeroCelebrateTap?.();
  };

  const inner = (
    <>
      <View style={[st.heroBgClip, !won && st.heroBgDefeat]} pointerEvents="none">
        {won && sunburstStars > 0 && <VictorySunburst stars={sunburstStars} reduced={reduced} />}
        <View style={[st.heroAccentBar, !won && st.heroAccentDefeat]} />
      </View>

      <View style={st.heroTopRow}>
        <View style={st.levelPill} testID={bannerTestID}>
          <Text style={st.levelId} numberOfLines={1}>
            {bannerText}
          </Text>
        </View>
        {bannerRight ? <View style={st.heroTopRight}>{bannerRight}</View> : null}
      </View>

      {crestSlot}

      {matchup ? (
        isVictorySpotlight ? (
          <View style={st.spotlightStage} testID="results-victory-spotlight">
            {/* Background depth layer: dwarfed, receded defeated enemy (~1/3 hero size) for Sakurai contrast */}
            <View style={st.spotlightFoeAnchor}>
              <View style={st.spotlightFoeBadge}>
                <EnemyAvatar
                  testID={matchup.foeTestID ?? 'results-enemy-avatar'}
                  enemy={matchup.foe}
                  size={36}
                  hp={matchup.foeHp}
                  maxHp={matchup.foeMaxHp}
                  mood={matchup.foeMood ?? (matchup.foeKnockedOut ? 'cornered' : 'idle')}
                  reaction={null}
                  framed={false}
                  animate={!reduced}
                  interactive
                />
              </View>
              {matchup.foeKnockedOut && (
                <View testID="results-ko-tag" style={st.spotlightKoTag}>
                  <Text style={st.spotlightKoTagText} numberOfLines={1}>
                    {matchup.koTagText ?? 'K.O.!'}
                  </Text>
                </View>
              )}
            </View>

            {/* Foreground depth layer: oversized 122px circular Champion Medallion with uncropped Mashimaro rig + outfit */}
            <View style={st.spotlightHeroCol}>
              <HeroSpotlightHop
                active={Boolean(matchup.cheer)}
                reduced={reduced}
                tapTrigger={tapBounceCount}
                stars={heroStars}
              >
                <Pressable
                  testID="results-hero-spotlight-btn"
                  onPress={handleHeroSpotlightPress}
                  accessibilityRole="button"
                  accessibilityLabel={`${matchup.fighter} victory celebration`}
                  style={st.medallionPressable}
                >
                  <GoldenLaurelHalo perfect={heroStars >= 3} />
                  <View
                    style={[
                      st.medallionDisc,
                      heroStars >= 3 && st.medallionDiscPerfect,
                    ]}
                    pointerEvents="none"
                  />
                  <View style={st.medallionRigWrap}>
                    <FighterAvatar
                      testID={matchup.fighterTestID ?? 'results-fighter-avatar'}
                      character={matchup.fighter}
                      size={118}
                      health={matchup.health}
                      maxHealth={matchup.maxHealth}
                      mood="victory"
                      emotion={heroStars >= 3 ? 'ecstatic_joy' : 'victory_proud'}
                      emote={matchup.cheer && !osReducedMotion ? celebrationEmote : null}
                      emotePlayId={1 + tapBounceCount}
                      reaction={
                        matchup.cheer && !osReducedMotion
                          ? {
                              type: heroStars >= 3 || tapBounceCount > 0 ? 'ecstatic' : 'joy',
                              id: 1 + tapBounceCount,
                            }
                          : null
                      }
                      loadoutOverride={matchup.loadoutOverride ?? undefined}
                      closeup="full"
                      framed={false}
                      animate={!reduced}
                      interactive={false}
                    />
                  </View>
                </Pressable>
              </HeroSpotlightHop>

              {matchup.seal ? (
                <View style={st.spotlightSealWrap} testID="results-player-seal">
                  <VictorySeal
                    label={matchup.seal.label}
                    accent={matchup.seal.accent}
                    at={matchup.seal.at}
                    reduced={reduced}
                  />
                </View>
              ) : null}
            </View>
          </View>
        ) : (
          <View style={[st.matchupRow, reelCompact && st.matchupRowCompact]}>
            <View style={st.playerCol}>
              <View style={[st.championRing, won && sunburstStars > 0 && st.championRingGold]}>
                <FighterAvatar
                  testID={matchup.fighterTestID ?? 'results-fighter-avatar'}
                  character={matchup.fighter}
                  size={reelCompact ? 50 : 66}
                  health={matchup.health}
                  maxHealth={matchup.maxHealth}
                  mood={won ? 'victory' : 'defeat'}
                  reaction={
                    won && matchup.cheer
                      ? { type: (matchup.stars ?? 0) >= 3 ? 'ecstatic' : 'joy', id: 1 }
                      : null
                  }
                  loadoutOverride={matchup.loadoutOverride ?? undefined}
                  framed
                  animate={!reduced}
                  interactive
                />
              </View>
              {matchup.seal ? (
                <View style={st.playerSealWrap} testID="results-player-seal">
                  <VictorySeal
                    label={matchup.seal.label}
                    accent={matchup.seal.accent}
                    at={matchup.seal.at}
                    reduced={reduced}
                  />
                </View>
              ) : null}
            </View>
            <Text style={st.vsBadge}>VS</Text>
            <View style={st.foeWrap}>
              <View style={won && matchup.foeKnockedOut ? st.foeBeaten : undefined}>
                <EnemyAvatar
                  testID={matchup.foeTestID ?? 'results-enemy-avatar'}
                  enemy={matchup.foe}
                  size={reelCompact ? 42 : 52}
                  hp={matchup.foeHp}
                  maxHp={matchup.foeMaxHp}
                  mood={matchup.foeMood ?? (won && matchup.foeKnockedOut ? 'cornered' : won ? 'idle' : 'victory')}
                  reaction={!won ? { type: 'taunt', id: 1 } : null}
                  framed
                  animate={!reduced}
                  interactive
                />
              </View>
              {won && matchup.foeKnockedOut && (
                <View testID="results-ko-tag" style={st.koTag}>
                  <Text style={st.koTagText}>{matchup.koTagText ?? 'Knocked Out!'}</Text>
                </View>
              )}
            </View>
          </View>
        )
      ) : null}

      <Text
        testID={titleTestID}
        style={[
          st.title,
          (titleCompact || reelCompact) && st.titleCompact,
          !won && st.titleDefeat,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {title}
      </Text>

      {subtitle ? (
        <Text testID={subtitleTestID} style={st.heroSubtitle}>
          {subtitle}
        </Text>
      ) : null}

      {children}
    </>
  );

  if (onPress) {
    return (
      <Pressable style={[st.heroBand, reelCompact && st.heroBandCompact]} onPress={onPress}>
        {inner}
      </Pressable>
    );
  }
  return <View style={[st.heroBand, reelCompact && st.heroBandCompact]}>{inner}</View>;
};

export interface ResultsScoreTile {
  key: string;
  label: string;
  value: string;
  subLabel?: string;
  subTestID?: string;
  hotTag?: string;
  hot?: boolean;
  testID?: string;
}

export const BattleResultsScoreStrip: React.FC<{
  tiles: readonly ResultsScoreTile[];
  delayStartMs?: number;
  reduced: boolean;
  testID?: string;
}> = ({ tiles, delayStartMs = 0, reduced, testID }) => (
  <View style={st.heroScoreRow} testID={testID}>
    {tiles.map((tile, i) => (
      <ScoreTilePop
        key={tile.key}
        delayMs={delayStartMs + i * 56}
        reduced={reduced}
        style={[st.heroScoreTile, tile.hot && st.heroScoreTileHot]}
      >
        <View testID={tile.testID} style={{ alignItems: 'center' }}>
          <Text style={st.heroScoreLbl} numberOfLines={1}>
            {tile.label}
          </Text>
          <Text style={[st.heroScoreVal, tile.hot && st.heroScoreValHot]} numberOfLines={1}>
            {tile.value}
          </Text>
          {tile.hotTag ? (
            <Text style={st.heroScoreTag}>{tile.hotTag}</Text>
          ) : tile.subLabel ? (
            <Text testID={tile.subTestID} style={st.heroScoreBest} numberOfLines={1}>
              {tile.subLabel}
            </Text>
          ) : null}
        </View>
      </ScoreTilePop>
    ))}
  </View>
);

export const BattleResultsSocialBar: React.FC<{
  onShare?: () => void;
  shareLabel?: string;
  onSaveVideo?: () => void;
  videoLabel?: string;
  savingVideo?: boolean;
  videoProgress?: number;
  onOpenLeaderboard?: () => void;
  leaderboardLabel?: string;
  shareNote?: string | null;
  testIDs?: {
    share?: string;
    video?: string;
    leaderboard?: string;
    shareNote?: string;
  };
}> = ({
  onShare,
  shareLabel = 'Share',
  onSaveVideo,
  videoLabel = 'Save Clip',
  savingVideo = false,
  videoProgress = 0,
  onOpenLeaderboard,
  leaderboardLabel = 'Leaderboard',
  shareNote,
  testIDs,
}) => (
  <>
    <View style={st.heroSocialRow}>
      {onShare && (
        <TouchableOpacity
          testID={testIDs?.share}
          onPress={onShare}
          style={st.heroActionPill}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Icon name="lorc/star-swirl" size={13} color="#FFFDF5" />
          <Text style={st.heroActionTextLight}>{shareLabel}</Text>
        </TouchableOpacity>
      )}
      {onSaveVideo && (
        <TouchableOpacity
          testID={testIDs?.video}
          onPress={onSaveVideo}
          disabled={savingVideo}
          style={st.heroActionPill}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Icon name="delapouite/sparkles" size={13} color="#FFFDF5" />
          <Text style={st.heroActionTextLight}>
            {savingVideo ? `Saving ${Math.round(videoProgress * 100)}%` : videoLabel}
          </Text>
        </TouchableOpacity>
      )}
      {onOpenLeaderboard && (
        <TouchableOpacity
          testID={testIDs?.leaderboard}
          onPress={() => {
            sfx('click');
            onOpenLeaderboard();
          }}
          style={st.heroActionPill}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Icon name="lorc/trophy" size={13} color="#FFE033" />
          <Text style={st.heroActionTextLight}>{leaderboardLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
    {shareNote ? (
      <Text style={st.shareNote} testID={testIDs?.shareNote}>
        {shareNote}
      </Text>
    ) : null}
  </>
);

export interface OutcomeChecklistRow {
  key: string;
  testID?: string;
  completed: boolean;
  leading: React.ReactNode;
  text: string;
  subtext?: string | null;
  badgeText: string;
  badgeAnimateAtMs?: number;
  checkTestID?: string;
  checkDelayMs?: number;
}

export const OutcomeStatusDot: React.FC<{ completed: boolean; testID?: string }> = ({
  completed,
  testID,
}) => (
  <View
    testID={testID}
    style={[st.statusDot, completed ? st.statusDotDone : st.statusDotMiss]}
  >
    <Text style={[st.statusDotText, completed ? st.statusDotTextDone : st.statusDotTextMiss]}>
      {completed ? '✓' : '✗'}
    </Text>
  </View>
);

export const BattleOutcomeChecklist: React.FC<{
  title?: string;
  showTally?: boolean;
  tallyTestID?: string;
  rows: readonly OutcomeChecklistRow[];
  reduced?: boolean;
  testID?: string;
}> = ({ title, showTally = false, tallyTestID, rows, reduced = false, testID }) => {
  if (rows.length === 0) return null;
  const doneCount = rows.filter(r => r.completed).length;
  const allDone = doneCount === rows.length;
  const noneDone = doneCount === 0;
  return (
    <View style={st.breakdownBox} testID={testID}>
      {(title || showTally) && (
        <View style={st.checklistHeader}>
          {title ? <Text style={st.checklistTitle}>{title}</Text> : <View />}
          {showTally && (
            <View
              testID={tallyTestID}
              style={[
                st.tallyPill,
                allDone ? st.tallyPillAll : noneDone ? st.tallyPillNone : st.tallyPillPartial,
              ]}
            >
              <Text
                style={[
                  st.tallyPillText,
                  allDone ? st.tallyPillTextAll : noneDone ? st.tallyPillTextNone : st.tallyPillTextPartial,
                ]}
              >
                {`${doneCount}/${rows.length} COMPLETE`}
              </Text>
            </View>
          )}
        </View>
      )}
      {rows.map(row => {
        const hasBadgeText = row.badgeText.trim().length > 0;
        const badgeContent = hasBadgeText ? (
          <View style={[st.breakdownBadge, row.completed ? st.breakdownBadgeOk : st.breakdownBadgeMiss]}>
            {row.completed ? (
              <View style={st.breakdownBadgeCheckRow}>
                <AnimatedInkCheck
                  testID={row.checkTestID}
                  size={13}
                  color="#FFFFFF"
                  strokeWidth={3}
                  delayMs={row.badgeAnimateAtMs !== undefined ? 0 : (row.checkDelayMs ?? 0)}
                  durationMs={MS.quick}
                  reduced={reduced}
                />
                <Text style={[st.breakdownBadgeText, st.breakdownBadgeTextOk]}>
                  {row.badgeText}
                </Text>
              </View>
            ) : (
              <Text style={[st.breakdownBadgeText, st.breakdownBadgeTextMiss]}>
                {`✗ ${row.badgeText}`}
              </Text>
            )}
          </View>
        ) : row.completed ? (
          <View style={st.breakdownIconOk}>
            <Text testID={row.checkTestID} style={st.breakdownIconOkText}>
              ✓
            </Text>
          </View>
        ) : (
          <View style={st.breakdownIconMiss}>
            <Text style={st.breakdownIconMissText}>✕</Text>
          </View>
        );
        return (
          <View
            key={row.key}
            style={[
              st.breakdownRow,
              row.completed ? st.breakdownRowEarned : st.breakdownRowMissed,
            ]}
            testID={row.testID}
          >
            {row.leading}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={[st.breakdownGoal, !row.completed && st.breakdownGoalMissed]}
                numberOfLines={2}
              >
                {row.text}
              </Text>
              {row.subtext ? <Text style={st.breakdownSubtext}>{row.subtext}</Text> : null}
            </View>
            {row.badgeAnimateAtMs !== undefined ? (
              <TickAt at={row.badgeAnimateAtMs} reduced={reduced} style={st.breakdownBadgeWrap}>
                {badgeContent}
              </TickAt>
            ) : (
              <View style={st.breakdownBadgeWrap}>{badgeContent}</View>
            )}
          </View>
        );
      })}
    </View>
  );
};

export const BattleStatsRow: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => <View style={[st.statsRow, style]}>{children}</View>;

export const BattleStatTile: React.FC<{
  icon: IconName;
  label: string;
  value: string;
  testID?: string;
  hot?: boolean;
  note?: string;
  onPress?: () => void;
}> = ({ icon, label, value, testID, hot, note, onPress }) => {
  const inner = (
    <>
      <Icon name={icon} size={18} color={INK} />
      <Text style={st.statValue}>{value}</Text>
      <Text style={st.statLabel}>{label}</Text>
      {note ? <Text style={st.statNote}>{note}</Text> : null}
    </>
  );
  if (onPress) {
    return (
      <TouchableOpacity
        style={[st.stat, hot && { backgroundColor: COLORS.actionYellow }]}
        testID={testID}
        onPress={onPress}
        activeOpacity={0.75}
        accessibilityRole="button"
      >
        {inner}
      </TouchableOpacity>
    );
  }
  return (
    <View style={[st.stat, hot && { backgroundColor: COLORS.actionYellow }]} testID={testID}>
      {inner}
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  card: {
    width: '100%',
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 16,
    borderWidth: 2,
    borderBottomWidth: 5,
    borderColor: INK,
    alignItems: 'stretch',
    overflow: 'visible',
  },
  heroBand: {
    position: 'relative',
    paddingTop: 7,
    paddingBottom: 7,
    paddingHorizontal: 11,
    alignItems: 'center',
    gap: 3,
    overflow: 'visible',
  },
  heroBandCompact: {
    paddingTop: 6,
    paddingBottom: 7,
    paddingHorizontal: 10,
    gap: 3,
  },
  heroBgClip: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#1C1917',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    overflow: 'hidden',
  },
  heroBgDefeat: { backgroundColor: '#25191A' },
  heroAccentBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: '#F5B800',
  },
  heroAccentDefeat: { backgroundColor: COLORS.impactRed },
  heroTopRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 0,
  },
  heroTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  levelPill: {
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: 'rgba(255, 253, 245, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 253, 245, 0.2)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2.5,
  },
  levelId: {
    fontWeight: '900',
    letterSpacing: 1,
    fontSize: 11,
    color: '#FFF7E0',
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  spotlightStage: {
    position: 'relative',
    width: 248,
    minHeight: 130,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 1,
    overflow: 'visible',
  },
  spotlightHeroCol: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
    overflow: 'visible',
  },
  medallionPressable: {
    position: 'relative',
    width: 122,
    height: 122,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  laurelSvg: {
    position: 'absolute',
    top: -5,
    left: -13,
  },
  medallionDisc: {
    position: 'absolute',
    width: 122,
    height: 122,
    borderRadius: 61,
    backgroundColor: '#FFF8E3',
    borderWidth: 3.5,
    borderColor: INK,
    shadowColor: '#F5B800',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 5,
  },
  medallionDiscPerfect: {
    backgroundColor: '#FFFDF0',
    borderColor: '#F5B800',
    shadowColor: '#FFE033',
    shadowOpacity: 0.65,
    shadowRadius: 14,
  },
  medallionRigWrap: {
    width: 118,
    height: 118,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -6,
    overflow: 'visible',
  },
  spotlightSealWrap: {
    marginTop: -12,
    zIndex: 5,
  },
  spotlightFoeAnchor: {
    position: 'absolute',
    right: 2,
    top: 14,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotlightFoeBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#D6CEC4',
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.66,
    transform: [{ rotate: '8deg' }],
    overflow: 'visible',
  },
  spotlightKoTag: {
    position: 'absolute',
    bottom: -7,
    alignSelf: 'center',
    backgroundColor: COLORS.impactRed,
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    transform: [{ rotate: '-6deg' }],
  },
  spotlightKoTagText: {
    color: COLORS.canvasWhite,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  matchupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginTop: 2,
  },
  matchupRowCompact: {
    gap: 10,
    marginTop: 1,
  },
  playerCol: { alignItems: 'center', gap: 5 },
  playerSealWrap: { marginTop: -2 },
  championRing: {
    borderRadius: 18,
    padding: 3,
    borderWidth: 2,
    borderColor: 'rgba(255, 253, 245, 0.25)',
  },
  championRingGold: {
    borderColor: '#F5B800',
    backgroundColor: 'rgba(255, 222, 0, 0.12)',
  },
  vsBadge: {
    fontWeight: '900',
    fontSize: 12,
    letterSpacing: 1.5,
    color: '#D6CFC5',
    opacity: 0.8,
  },
  foeWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  foeBeaten: { opacity: 0.72, transform: [{ rotate: '6deg' }] },
  koTag: {
    position: 'absolute',
    bottom: -7,
    alignSelf: 'center',
    backgroundColor: COLORS.impactRed,
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    transform: [{ rotate: '-4deg' }],
  },
  koTagText: {
    color: COLORS.canvasWhite,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  title: {
    fontWeight: '900',
    fontSize: 25,
    letterSpacing: 2,
    color: COLORS.actionYellow,
    textShadowColor: '#0B0908',
    textShadowRadius: 3,
    textAlign: 'center',
    marginTop: 0,
  },
  titleCompact: { fontSize: 20, letterSpacing: 1.3 },
  titleDefeat: { color: '#FF7B73' },
  heroSubtitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#E9DFD2',
    textAlign: 'center',
    lineHeight: 17,
  },

  heroScoreRow: { flexDirection: 'row', gap: 5, alignSelf: 'stretch' },
  heroScoreTile: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 253, 245, 0.08)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 253, 245, 0.16)',
    paddingVertical: 4.5,
    paddingHorizontal: 3,
  },
  heroScoreTileHot: {
    backgroundColor: 'rgba(245, 184, 0, 0.14)',
    borderColor: 'rgba(245, 184, 0, 0.55)',
  },
  heroScoreLbl: { fontSize: 8.5, fontWeight: '800', letterSpacing: 0.5, color: '#D6CFC5' },
  heroScoreVal: {
    fontSize: 14,
    fontWeight: '900',
    color: '#FFFDF5',
    fontVariant: ['tabular-nums'],
  },
  heroScoreValHot: { color: '#FFE033' },
  heroScoreTag: { fontSize: 8, fontWeight: '900', color: '#FFE033', letterSpacing: 0.5 },
  heroScoreBest: {
    fontSize: 8,
    fontWeight: '800',
    color: '#D6CFC5',
    opacity: 0.85,
    fontVariant: ['tabular-nums'],
  },
  heroSocialRow: {
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  heroActionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 5.5,
    paddingHorizontal: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 253, 245, 0.22)',
    backgroundColor: 'rgba(255, 253, 245, 0.09)',
  },
  heroActionTextLight: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F5EFE6',
    fontVariant: ['tabular-nums'],
  },
  shareNote: { fontSize: 11, fontWeight: '800', color: '#A7F3D0', textAlign: 'center' },

  breakdownBox: {
    alignSelf: 'stretch',
    gap: 5,
  },
  checklistHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 2,
    paddingBottom: 2,
  },
  checklistTitle: {
    fontWeight: '900',
    letterSpacing: 1.4,
    fontSize: 10.5,
    color: INK,
    opacity: 0.72,
  },
  tallyPill: {
    borderRadius: 999,
    borderWidth: 1.5,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  tallyPillAll: { backgroundColor: '#0F766E', borderColor: '#0F766E' },
  tallyPillPartial: { backgroundColor: '#CCFBF1', borderColor: '#0F766E' },
  tallyPillNone: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  tallyPillText: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
  tallyPillTextAll: { color: '#FFFFFF' },
  tallyPillTextPartial: { color: '#0F766E' },
  tallyPillTextNone: { color: '#991B1B' },
  statusDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  statusDotDone: { backgroundColor: '#0F766E' },
  statusDotMiss: { backgroundColor: '#FEE2E2', borderWidth: 1.5, borderColor: '#DC2626' },
  statusDotText: { fontSize: 13, fontWeight: '900', lineHeight: 15 },
  statusDotTextDone: { color: '#FFFFFF' },
  statusDotTextMiss: { color: '#991B1B' },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: 9,
    borderWidth: 1,
  },
  breakdownRowEarned: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  breakdownRowMissed: {
    backgroundColor: '#F7F4EE',
    borderColor: '#E5DFD5',
  },
  breakdownGoal: {
    fontSize: 12.5,
    fontWeight: '800',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  breakdownGoalMissed: {
    color: '#57534E',
    fontWeight: '700',
  },
  breakdownSubtext: {
    fontSize: 11,
    fontWeight: '700',
    color: '#57534E',
    marginTop: 1,
  },
  breakdownBadgeWrap: { flexShrink: 1, maxWidth: '46%' },
  breakdownBadge: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  breakdownBadgeCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  breakdownBadgeOk: {
    backgroundColor: '#0F766E',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  breakdownBadgeMiss: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#DC2626',
  },
  breakdownBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  breakdownBadgeTextOk: { color: '#FFFFFF' },
  breakdownBadgeTextMiss: { color: '#991B1B' },
  breakdownIconOk: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownIconOkText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFFFFF',
    lineHeight: 15,
  },
  breakdownIconMiss: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownIconMissText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#991B1B',
    lineHeight: 13,
  },

  statsRow: { flexDirection: 'row', gap: 6, alignSelf: 'stretch' },
  stat: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingVertical: 5,
  },
  statValue: {
    fontWeight: '900',
    fontSize: 17,
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  statLabel: { fontSize: 10.5, fontWeight: '700', color: INK, opacity: 0.72 },
  statNote: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5, color: INK, opacity: 0.75 },

  footer: {
    backgroundColor: COLORS.canvasWhite,
    borderTopWidth: 1.5,
    borderTopColor: '#D6CFC4',
    paddingHorizontal: 14,
    paddingTop: 8,
    alignItems: 'center',
  },
  footerInner: {
    width: '100%',
    gap: 7,
    alignItems: 'stretch',
  },
});
