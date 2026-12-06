/**
 * Shared Post-Battle UI Chrome reused across Adventure Mode (`LevelResults`)
 * AND Starfall Summit (`SpireRewardScreen`, `SpireEndScreen`).
 *
 * Centralizes the screen shell, dark-onyx ceremonial hero stage, sunburst,
 * fighter-vs-foe matchup strip, translucent score strip, social action pills,
 * outcome checklist, stat tiles, and sticky bottom footer so styling changes
 * apply identically across both modes.
 */
import React, { useContext } from 'react';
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
import Icon, { type IconName } from '@/components/Icon';
import { AnimatedInkCheck } from '@/components/InkStrokeDraw';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { sfx } from '@/audio';
import type { CharacterName } from '@/types';
import { COLORS } from '@/utils/colors';
import { MS } from '@/utils/motion';
import {
  ResultsCard,
  ScoreTilePop,
  TickAt,
  VictorySeal,
  VictorySunburst,
} from './ResultsMotion';
import { INK } from './ui';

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
  foe: Parameters<typeof EnemyAvatar>[0]['enemy'];
  foeHp?: number;
  foeMaxHp?: number;
  foeKnockedOut?: boolean;
  foeMood?: 'idle' | 'cornered' | 'victory';
  koTagText?: string;
  foeTestID?: string;
  seal?: { label: string; accent?: 'gold' | 'teal' | 'coral'; at: number } | null;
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
                framed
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
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 11,
    alignItems: 'center',
    gap: 4,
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
