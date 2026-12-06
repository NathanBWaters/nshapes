/**
 * Compact inline High Scores card (`LevelLeaderboardPreview`) for pre-battle
 * intro screens (`LevelPreview` for Adventure levels, `SpireSetup` for Daily &
 * Standard Starfall Summit).
 *
 * Lets players inspect Friends & Global top scores, toggle between Damage/Min,
 * Fastest Win, and Biggest Hit, watch a top replay in 1 tap, or jump straight
 * into the full `LeaderboardModal` pre-scoped to that level/mode before fighting.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { CharacterName } from '@/types';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import { COLORS } from '@/utils/colors';
import { sfx } from '@/audio';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { INK } from '@/adventure/components/ui';
import { fetchSocialLeaderboard } from '../client';
import { BlockedSocialPlayersStorage, safeDisplayNameForViewer } from '../moderation';
import { SocialProfileStorage } from '../profile';
import {
  SOCIAL_METRICS,
  SOCIAL_METRIC_LABELS,
  formatClearTime,
  type SocialAudience,
  type SocialLeaderboardEntry,
  type SocialMetric,
} from '../protocol';

export interface LevelLeaderboardPreviewProps {
  scope: string;
  title?: string;
  /** Dark twilight palette for Starfall Summit Setup; light storybook parchment by default. */
  dark?: boolean;
  /** Keep High Scores collapsed into a compact clickable header until tapped (default: false). */
  defaultExpanded?: boolean;
  /** Optional local best DPM shown when online leaderboard has no runs yet or offline. */
  localBestDpm?: number | null;
  serverBaseUrl?: string | null;
  onOpenFullLeaderboard?: (scope: string, view: SocialAudience, metric: SocialMetric) => void;
  onWatchReplayId?: (replayId: string) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
  testID?: string;
}

const RANK_COLORS = ['#F5B800', '#CBD5E1', '#D97706'] as const;

const LevelLeaderboardPreview: React.FC<LevelLeaderboardPreviewProps> = ({
  scope,
  title = 'HIGH SCORES',
  dark = false,
  defaultExpanded = false,
  localBestDpm = null,
  serverBaseUrl,
  onOpenFullLeaderboard,
  onWatchReplayId,
  onChallengeEntry,
  testID = 'level-leaderboard-preview',
}) => {
  // Default to Friends when the player already has friends; Global otherwise so scores show immediately
  const initialAudience = useMemo<SocialAudience>(() => {
    try {
      return SocialProfileStorage.loadFriends().length > 0 ? 'friends' : 'global';
    } catch {
      return 'global';
    }
  }, []);

  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const [view, setView] = useState<SocialAudience>(initialAudience);
  const [metric, setMetric] = useState<SocialMetric>('dpm');
  const [entries, setEntries] = useState<SocialLeaderboardEntry[]>([]);
  const [friendCount, setFriendCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [offline, setOffline] = useState<boolean>(false);
  const [blockedIds, setBlockedIds] = useState<Set<string>>(() => BlockedSocialPlayersStorage.getIds());

  useEffect(
    () => BlockedSocialPlayersStorage.subscribe(list => setBlockedIds(new Set(list.map(p => p.playerId)))),
    [],
  );

  const visibleEntries = useMemo(
    () => entries.filter(e => e.isSelf || !blockedIds.has(e.playerId)),
    [entries, blockedIds],
  );

  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    setEntries([]);
    setLoading(true);
    setOffline(false);

    (async () => {
      const res = await fetchSocialLeaderboard(
        { scope, metric, view, limit: 3 },
        { serverBaseUrl },
      );
      if (cancelled) return;
      setLoading(false);
      if (res.ok) {
        setEntries(res.data.entries.slice(0, 3));
        setFriendCount(res.data.friendCount);
      } else {
        setEntries([]);
        setOffline(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [expanded, scope, metric, view, serverBaseUrl]);

  const formatMetricVal = (entry: SocialLeaderboardEntry): string => {
    if (metric === 'fastest') return formatClearTime(entry.stats.clearMs);
    if (metric === 'biggest_hit') return `${entry.stats.biggestHit.toLocaleString('en-US')} hit`;
    return `${entry.stats.dpm.toLocaleString('en-US')} DPM`;
  };

  return (
    <View style={[st.card, !expanded && st.cardCollapsed, dark && st.cardDark]} testID={testID}>
      {/* Header: Clickable Trophy + Title + Expand/Collapse toggle (plus Full Board when expanded) */}
      <View style={st.headRow}>
        <TouchableOpacity
          testID={`${testID}-toggle`}
          onPress={() => {
            sfx('click');
            setExpanded(cur => !cur);
          }}
          style={st.headToggle}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={expanded ? `Hide ${title}` : `Show ${title}`}
        >
          <Icon name="lorc/trophy" size={15} color={dark ? COLORS.actionYellow : '#B45309'} noShadow />
          <Text style={[st.title, dark && st.titleDark]} numberOfLines={1}>
            {title}
          </Text>
          {!expanded && typeof localBestDpm === 'number' && localBestDpm > 0 && (
            <Text style={[st.collapsedBest, dark && st.collapsedBestDark]} numberOfLines={1}>
              · Best {localBestDpm.toLocaleString('en-US')}
            </Text>
          )}
          <View style={[st.togglePill, dark && st.togglePillDark]}>
            <Text style={[st.togglePillText, dark && st.togglePillTextDark]}>
              {expanded ? 'Hide ▴' : 'Show ▾'}
            </Text>
          </View>
        </TouchableOpacity>
        {expanded && onOpenFullLeaderboard && (
          <TouchableOpacity
            testID={`${testID}-open-full`}
            onPress={() => {
              sfx('click');
              onOpenFullLeaderboard(scope, view, metric);
            }}
            style={[st.seeAllBtn, dark && st.seeAllBtnDark]}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Open full leaderboard and friends"
          >
            <Text style={[st.seeAllText, dark && st.seeAllTextDark]}>Full Board ›</Text>
          </TouchableOpacity>
        )}
      </View>

      {expanded && (
        <>
          {/* Audience (Friends | Global) + 3 Metrics (DPM | Fastest | Big Hit) */}
      <View style={st.controlsRow}>
        <View style={[st.segmented, dark && st.segmentedDark]}>
          {(['friends', 'global'] as const).map(tab => {
            const active = view === tab;
            return (
              <TouchableOpacity
                key={tab}
                testID={`${testID}-view-${tab}`}
                onPress={() => {
                  sfx('click');
                  setView(tab);
                }}
                style={[st.segBtn, active && (dark ? st.segBtnOnDark : st.segBtnOn)]}
                activeOpacity={0.85}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[st.segText, dark && st.segTextDark, active && (dark ? st.segTextOnDark : st.segTextOn)]}>
                  {tab === 'friends' ? `Friends${friendCount > 0 ? ` (${friendCount})` : ''}` : 'Global'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={st.metricRow}>
          {SOCIAL_METRICS.map(m => {
            const active = metric === m;
            return (
              <TouchableOpacity
                key={m}
                testID={`${testID}-metric-${m}`}
                onPress={() => {
                  sfx('click');
                  setMetric(m);
                }}
                style={[
                  st.metricPill,
                  dark && st.metricPillDark,
                  active && (dark ? st.metricPillOnDark : st.metricPillOn),
                ]}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    st.metricText,
                    dark && st.metricTextDark,
                    active && (dark ? st.metricTextOnDark : st.metricTextOn),
                  ]}
                >
                  {SOCIAL_METRIC_LABELS[m].short}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Top 3 Leaderboard Entries or Empty/Loading States */}
      {loading && visibleEntries.length === 0 ? (
        <View style={st.stateBox}>
          <ActivityIndicator size="small" color={dark ? COLORS.actionYellow : INK} />
          <Text style={[st.stateText, dark && st.stateTextDark]}>Loading high scores…</Text>
        </View>
      ) : visibleEntries.length > 0 ? (
        <View style={st.list}>
          {visibleEntries.map((entry, idx) => {
            const badgeBg = RANK_COLORS[idx] ?? '#E7E0D4';
            const safeName = safeDisplayNameForViewer(entry.displayName);
            return (
              <View
                key={`${entry.replayId}-${entry.rank}`}
                testID={`${testID}-row-${entry.rank}`}
                style={[
                  st.row,
                  dark && st.rowDark,
                  entry.isSelf && (dark ? st.rowSelfDark : st.rowSelf),
                ]}
              >
                <View style={[st.rankPill, { backgroundColor: badgeBg }]}>
                  <Text style={st.rankText}>#{entry.rank}</Text>
                </View>

                <FighterAvatar
                  character={entry.fighter as CharacterName}
                  size={26}
                  framed
                  animate={false}
                />

                <View style={st.nameCol}>
                  <View style={st.nameLine}>
                    <Text style={[st.playerName, dark && st.playerNameDark]} numberOfLines={1}>
                      {safeName}
                      {entry.isSelf ? ' (You)' : ''}
                    </Text>
                    {entry.mode === 'adventure' && entry.stats.stars > 0 && (
                      <Text style={st.stars}>{'★'.repeat(Math.min(3, entry.stats.stars))}</Text>
                    )}
                  </View>
                  {entry.build.weapons.length > 0 && (
                    <View style={st.weaponIcons}>
                      {entry.build.weapons.slice(0, 3).map((bw, wIdx) => {
                        const weapon = getArmoryWeapon(bw.id);
                        return weapon ? (
                          <WeaponAvatar key={`${bw.id}-${wIdx}`} weapon={weapon} size={14} />
                        ) : null;
                      })}
                    </View>
                  )}
                </View>

                <Text style={[st.scoreVal, dark && st.scoreValDark]} numberOfLines={1}>
                  {formatMetricVal(entry)}
                </Text>

                {onWatchReplayId && entry.hasRecording && (
                  <TouchableOpacity
                    testID={`${testID}-watch-${entry.rank}`}
                    onPress={() => {
                      sfx('click');
                      onWatchReplayId(entry.replayId);
                    }}
                    style={[st.miniBtn, dark && st.miniBtnDark]}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`Watch ${safeName}'s replay`}
                  >
                    <Icon name="delapouite/eye-target" size={13} color={dark ? COLORS.actionYellow : INK} noShadow />
                  </TouchableOpacity>
                )}

                {onChallengeEntry && !entry.isSelf && (
                  <TouchableOpacity
                    testID={`${testID}-challenge-${entry.rank}`}
                    onPress={() => {
                      sfx('confirm');
                      onChallengeEntry(entry);
                    }}
                    style={[st.miniBtn, st.miniBtnGold]}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`Challenge ${safeName}`}
                  >
                    <Icon name="lorc/crossed-swords" size={12} color={INK} noShadow />
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      ) : (
        <View style={[st.emptyBox, dark && st.emptyBoxDark]} testID={`${testID}-empty`}>
          <Text style={[st.emptyText, dark && st.emptyTextDark]}>
            {offline
              ? 'Offline — connect to compare Global & Friends scores.'
              : view === 'friends'
                ? 'No friend scores here yet — invite a friend to race this level!'
                : 'No high scores posted here yet — finish this battle to claim #1!'}
          </Text>
          {typeof localBestDpm === 'number' && localBestDpm > 0 && (
            <Text style={[st.localBest, dark && st.localBestDark]}>
              Your local best: {localBestDpm.toLocaleString('en-US')} DPM
            </Text>
          )}
          <View style={st.emptyActions}>
            {view === 'friends' && (
              <TouchableOpacity
                testID={`${testID}-switch-global`}
                onPress={() => {
                  sfx('click');
                  setView('global');
                }}
                style={[st.emptyBtn, dark && st.emptyBtnDark]}
                activeOpacity={0.85}
              >
                <Text style={[st.emptyBtnText, dark && st.emptyBtnTextDark]}>View Global</Text>
              </TouchableOpacity>
            )}
            {onOpenFullLeaderboard && (
              <TouchableOpacity
                testID={`${testID}-invite-friends`}
                onPress={() => {
                  sfx('click');
                  onOpenFullLeaderboard(scope, 'friends', metric);
                }}
                style={[st.emptyBtn, st.emptyBtnGold]}
                activeOpacity={0.85}
              >
                <Icon name="lorc/two-shadows" size={12} color={INK} noShadow />
                <Text style={st.emptyBtnGoldText}>
                  {view === 'friends' ? 'Invite Friends' : 'Friends & Full Board'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}
        </>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  card: {
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    backgroundColor: '#FFFBF0',
    padding: 10,
    gap: 8,
  },
  cardCollapsed: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderBottomWidth: 2,
    gap: 0,
  },
  cardDark: {
    backgroundColor: 'rgba(22, 18, 32, 0.85)',
    borderColor: 'rgba(255, 224, 51, 0.45)',
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headToggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
    paddingVertical: 1,
  },
  collapsedBest: {
    fontSize: 11,
    fontWeight: '800',
    color: '#645E55',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  collapsedBestDark: {
    color: 'rgba(255,255,255,0.72)',
  },
  togglePill: {
    marginLeft: 'auto',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(24,24,24,0.28)',
    backgroundColor: '#F3ECE0',
  },
  togglePillDark: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderColor: 'rgba(255,255,255,0.22)',
  },
  togglePillText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: INK,
  },
  togglePillTextDark: {
    color: COLORS.actionYellow,
  },
  title: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    color: INK,
    flexShrink: 1,
  },
  titleDark: {
    color: COLORS.actionYellow,
  },
  seeAllBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  seeAllBtnDark: {
    backgroundColor: COLORS.actionYellow,
    borderColor: '#161412',
  },
  seeAllText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  seeAllTextDark: {
    color: INK,
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    overflow: 'hidden',
  },
  segmentedDark: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: 'rgba(255,255,255,0.22)',
  },
  segBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  segBtnOn: {
    backgroundColor: INK,
  },
  segBtnOnDark: {
    backgroundColor: COLORS.actionYellow,
  },
  segText: {
    fontSize: 11,
    fontWeight: '800',
    color: INK,
  },
  segTextDark: {
    color: '#E7E5E4',
  },
  segTextOn: {
    color: COLORS.canvasWhite,
  },
  segTextOnDark: {
    color: INK,
  },
  metricRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  metricPill: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#D6CFC2',
    backgroundColor: COLORS.canvasWhite,
  },
  metricPillDark: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: 'rgba(255,255,255,0.2)',
  },
  metricPillOn: {
    backgroundColor: '#FEF3C7',
    borderColor: INK,
  },
  metricPillOnDark: {
    backgroundColor: 'rgba(255, 224, 51, 0.22)',
    borderColor: COLORS.actionYellow,
  },
  metricText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#57534E',
  },
  metricTextDark: {
    color: '#D6D3D1',
  },
  metricTextOn: {
    color: INK,
    fontWeight: '900',
  },
  metricTextOnDark: {
    color: COLORS.actionYellow,
    fontWeight: '900',
  },
  stateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  stateText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#57534E',
  },
  stateTextDark: {
    color: '#D6D3D1',
  },
  list: {
    gap: 5,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 7,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#E2D9C8',
    backgroundColor: COLORS.canvasWhite,
  },
  rowDark: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderColor: 'rgba(255,255,255,0.14)',
  },
  rowSelf: {
    backgroundColor: '#FEF9C3',
    borderColor: '#D97706',
  },
  rowSelfDark: {
    backgroundColor: 'rgba(245, 184, 0, 0.16)',
    borderColor: COLORS.actionYellow,
  },
  rankPill: {
    minWidth: 24,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  rankText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: INK,
  },
  nameCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
  },
  playerName: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  playerNameDark: {
    color: '#FFFDF5',
  },
  stars: {
    fontSize: 10,
    color: '#D97706',
    fontWeight: '900',
  },
  weaponIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  scoreVal: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  scoreValDark: {
    color: COLORS.actionYellow,
  },
  miniBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBtnDark: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderColor: 'rgba(255,255,255,0.28)',
  },
  miniBtnGold: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  emptyBox: {
    borderRadius: 9,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#D6CFC2',
    backgroundColor: COLORS.canvasWhite,
    padding: 9,
    gap: 6,
    alignItems: 'center',
  },
  emptyBoxDark: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderColor: 'rgba(255,255,255,0.2)',
  },
  emptyText: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '700',
    color: '#57534E',
    textAlign: 'center',
  },
  emptyTextDark: {
    color: '#E7E5E4',
  },
  localBest: {
    fontSize: 11,
    fontWeight: '900',
    color: '#B45309',
  },
  localBestDark: {
    color: COLORS.actionYellow,
  },
  emptyActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
  },
  emptyBtnDark: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderColor: 'rgba(255,255,255,0.3)',
  },
  emptyBtnGold: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  emptyBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: INK,
  },
  emptyBtnTextDark: {
    color: '#FFFDF5',
  },
  emptyBtnGoldText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
});

export default LevelLeaderboardPreview;
