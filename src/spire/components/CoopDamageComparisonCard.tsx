/**
 * Side-by-side Co-Op Player Damage Output Over Time Card.
 *
 * Displayed on post-fight `SpireRewardScreen` and climb-end `SpireEndScreen`
 * when playing 2P–8P Co-Op Starfall Summit so climbers can compare impact,
 * total damage, Set counts, and cumulative pacing curves head-to-head.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Line, Path, Polyline, Text as SvgText } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { PaperRibbon, PaperSticker, PaperSurface } from '@/components/papercraft';
import type { DamageStory } from '@/adventure/engine/damageStory';
import { COOP_MAX_PLAYERS, type CoopPlayerDamageBreakdown } from '@/coop/protocol';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { sfx } from '@/audio';
import type { CoopDamageComparison } from '../types';

/** Convert a wire-synced `CoopPlayerDamageBreakdown` into a `DamageStory` for `<BattleDamageStory />`. */
export const coopBreakdownToDamageStory = (bd: CoopPlayerDamageBreakdown): DamageStory => {
  const sources = bd.sources.map(s => ({
    id: s.id,
    name: s.name,
    kind: s.kind,
    ...(s.weaponId ? { weaponId: s.weaponId } : {}),
    icon: (s.icon || 'lorc/sparkles') as IconName,
    color: s.color,
    totalDamage: s.totalDamage,
    share: s.share,
    hits: s.hits,
    biggestHit: s.biggestHit,
    cumulative: s.cumulative,
  }));
  return {
    totalDamage: bd.totalDamage,
    durationMs: bd.durationMs,
    xAxisMode: bd.xAxisMode,
    sources,
    chartSources: sources.slice(0, 5),
    points: bd.points.map(pt => ({
      tMs: pt.tMs,
      label: pt.label,
      totalCumulative: pt.totalCumulative,
      stepDamage: pt.stepDamage,
      peakSourceId: pt.peakSourceId,
      ...(pt.callout ? { callout: pt.callout } : {}),
    })),
    headline: bd.headline,
    crescendoBeats: bd.crescendoBeats.map(b => ({
      progress: b.progress,
      pointIndex: b.pointIndex,
      sourceId: b.sourceId,
      ...(b.weaponId ? { weaponId: b.weaponId } : {}),
      color: b.color,
      damage: b.damage,
      label: b.label,
    })),
  };
};

export interface CoopDamageComparisonCardProps {
  comparison: CoopDamageComparison;
  title?: string;
  selectedPlayerId?: string | null;
  onSelectPlayer?: (playerId: string) => void;
  testID?: string;
}

const CHART_W = 320;
const CHART_H = 120;
const PAD_L = 34;
const PAD_R = 12;
const PAD_T = 14;
const PAD_B = 22;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;

const fmtCompact = (n: number): string => {
  const v = Math.max(0, Math.round(n));
  if (v >= 1000) {
    return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  }
  return String(v);
};

export const CoopDamageComparisonCard: React.FC<CoopDamageComparisonCardProps> = ({
  comparison,
  title,
  selectedPlayerId = null,
  onSelectPlayer,
  testID = 'coop-damage-comparison',
}) => {
  const players = comparison.players;

  const totalCombined = useMemo(
    () => players.reduce((sum, p) => sum + Math.max(0, p.totalDamage), 0),
    [players]
  );

  const leaderText = useMemo(() => {
    if (players.length < 2 || totalCombined <= 0) return 'Opening Bell';
    const sortedByDmg = [...players].sort((a, b) => b.totalDamage - a.totalDamage);
    const top = sortedByDmg[0];
    const second = sortedByDmg[1];
    if (top && second && top.totalDamage === second.totalDamage) return 'Dead Heat!';
    return `${top.name} Leads`;
  }, [players, totalCombined]);

  const chart = useMemo(() => {
    const pts = comparison.points.length >= 2
      ? comparison.points
      : [
          { tMs: 0, label: '0:00', byPlayer: {} as Record<string, number> },
          ...(comparison.points.length === 1
            ? comparison.points
            : [{ tMs: Math.max(1000, comparison.durationMs), label: 'End', byPlayer: {} as Record<string, number> }]),
        ];

    const firstT = pts[0]?.tMs ?? 0;
    const lastT = Math.max(firstT + 1, pts[pts.length - 1]?.tMs ?? 1);
    let maxVal = 0;
    for (const pt of pts) {
      for (const p of players) {
        const val = pt.byPlayer[p.playerId] ?? 0;
        if (val > maxVal) maxVal = val;
      }
    }
    const yCeiling = Math.max(10, Math.ceil(maxVal * 1.12));

    const xOf = (tMs: number, idx: number): number => {
      if (lastT <= firstT) {
        return PAD_L + (pts.length > 1 ? (idx / (pts.length - 1)) * PLOT_W : PLOT_W);
      }
      const frac = Math.max(0, Math.min(1, (tMs - firstT) / (lastT - firstT)));
      return PAD_L + frac * PLOT_W;
    };

    const yOf = (val: number): number => {
      const frac = Math.max(0, Math.min(1, val / yCeiling));
      return PAD_T + PLOT_H * (1 - frac);
    };

    const tracks = players.map(p => {
      const coords = pts.map((pt, idx) => ({
        x: xOf(pt.tMs, idx),
        y: yOf(pt.byPlayer[p.playerId] ?? 0),
      }));
      const polylinePoints = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
      const baselineY = (PAD_T + PLOT_H).toFixed(1);
      const areaPath =
        coords.length > 0
          ? `M ${coords[0].x.toFixed(1)} ${baselineY} ` +
            coords.map(c => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ') +
            ` L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} Z`
          : '';
      const lastCoord = coords[coords.length - 1] ?? { x: PAD_L, y: PAD_T + PLOT_H };
      return {
        playerId: p.playerId,
        color: p.color,
        polylinePoints,
        areaPath,
        lastCoord,
      };
    });

    const startLabel = pts[0]?.label ?? '0:00';
    const midIdx = Math.floor((pts.length - 1) / 2);
    const midLabel = pts.length >= 3 ? (pts[midIdx]?.label ?? '') : '';
    const endLabel = pts[pts.length - 1]?.label ?? 'End';

    return {
      yCeiling,
      midCeiling: Math.round(yCeiling / 2),
      tracks,
      startLabel,
      midLabel,
      endLabel,
    };
  }, [comparison, players]);

  const shares = useMemo(() => {
    if (players.length === 0) return [] as number[];
    if (totalCombined <= 0) {
      const even = Math.floor(100 / players.length);
      return players.map((_, i) => (i === 0 ? 100 - even * (players.length - 1) : even));
    }
    const raw = players.map(p => {
      const dmg = Math.max(0, p.totalDamage);
      return dmg <= 0 ? 0 : Math.round((dmg / totalCombined) * 100);
    });
    const sum = raw.reduce((a, b) => a + b, 0);
    if (raw.length > 0 && sum !== 100) {
      let bestIdx = -1;
      let bestDmg = 0;
      for (let i = 0; i < players.length; i++) {
        const dmg = Math.max(0, players[i].totalDamage);
        if (dmg > bestDmg) {
          bestDmg = dmg;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        raw[bestIdx] = Math.max(0, raw[bestIdx] + (100 - sum));
      }
    }
    return raw;
  }, [players, totalCombined]);

  const allyIdxMap = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    for (const p of players) {
      if (!p.isLocal) {
        map.set(p.playerId, n++);
      }
    }
    return map;
  }, [players]);

  if (players.length === 0) return null;

  const visiblePlayers = players.slice(0, COOP_MAX_PLAYERS);
  const isLargeParty = visiblePlayers.length > 4;

  const heading =
    title ??
    (players.length > 2
      ? comparison.mode === 'climb'
        ? 'PARTY DAMAGE OVER THE CLIMB'
        : 'PARTY DAMAGE OUTPUT OVER TIME'
      : comparison.mode === 'climb'
        ? 'DUO DAMAGE OVER THE CLIMB'
        : 'DUO DAMAGE OUTPUT OVER TIME');

  return (
    <PaperSurface
      testID={testID}
      tone="cream"
      stitched
      elevation="md"
      radius={14}
      borderWidth={2}
      borderColor={PAPER.kraftRim}
      contentStyle={st.cardInner}
    >
      <View style={st.headerRow}>
        <View style={st.titleRow}>
          <Icon name="lorc/crossed-swords" size={16} color={PAPER.goldDark} noShadow />
          <Text style={st.title}>{heading}</Text>
        </View>
        <PaperRibbon
          tone="gold"
          size="xs"
          notches="both"
          icon="lorc/crown"
          label={leaderText}
        />
      </View>

      {/* Side-by-side player summary cards (2–8 players; tap any player to inspect their breakdown) */}
      {onSelectPlayer && (
        <Text style={st.inspectHint}>Tap any climber to view their Damage Breakdown</Text>
      )}
      <View style={[st.playersRow, isLargeParty && st.playersRowCompact]}>
        {visiblePlayers.map((p, idx) => {
          const share = shares[idx] ?? 0;
          const allySlot = allyIdxMap.get(p.playerId) ?? 0;
          const isSelected = Boolean(onSelectPlayer && selectedPlayerId === p.playerId);
          const isLeader =
            totalCombined > 0 &&
            players.every(other => p.totalDamage >= other.totalDamage) &&
            players.some(other => other.playerId !== p.playerId && p.totalDamage > other.totalDamage);
          const cardTestId = p.isLocal
            ? 'coop-damage-player-local'
            : allySlot === 0
              ? 'coop-damage-player-ally'
              : `coop-damage-player-ally-${allySlot}`;
          const cardStyle = [
            st.playerBox,
            players.length > 2 && st.playerBoxGrid,
            isLargeParty && st.playerBoxCompact,
            { borderColor: isSelected ? PAPER.goldEdge : p.color },
            isLeader && st.playerBoxLeader,
            isSelected && st.playerBoxSelected,
          ];
          const inner = (
            <>
              <View style={[st.playerTop, isLargeParty && st.playerTopCompact]}>
                <PaperSticker borderPx={1.5}>
                  <FighterAvatar character={p.fighter} size={isLargeParty ? 28 : 34} animate={false} />
                </PaperSticker>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={st.nameRow}>
                    <Text style={[st.playerName, isLargeParty && st.playerNameCompact]} numberOfLines={1}>
                      {p.name}
                    </Text>
                    {p.isLocal && <Text style={st.youTag}>YOU</Text>}
                  </View>
                  <Text style={[st.fighterSub, isLargeParty && st.fighterSubCompact]} numberOfLines={1}>
                    {p.fighter}
                  </Text>
                </View>
              </View>
              <View style={st.playerMetrics}>
                <Text style={[st.dmgValue, isLargeParty && st.dmgValueCompact, { color: p.color }]}>
                  {Math.round(p.totalDamage).toLocaleString()} DMG
                </Text>
                <Text style={[st.metaLine, isLargeParty && st.metaLineCompact]} numberOfLines={1}>
                  {share}% share · {p.sets} {p.sets === 1 ? 'match' : 'matches'}
                </Text>
                {onSelectPlayer && (
                  <Text style={[st.selectBadge, isSelected && st.selectBadgeActive]}>
                    {isSelected ? 'Viewing Breakdown ✓' : 'View Breakdown →'}
                  </Text>
                )}
              </View>
            </>
          );

          if (onSelectPlayer) {
            return (
              <TouchableOpacity
                key={p.playerId}
                testID={cardTestId}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Inspect ${p.name}'s Damage Breakdown`}
                onPress={() => {
                  sfx('click');
                  onSelectPlayer(p.playerId);
                }}
                style={cardStyle}
              >
                {inner}
              </TouchableOpacity>
            );
          }

          return (
            <View key={p.playerId} testID={cardTestId} style={cardStyle}>
              {inner}
            </View>
          );
        })}
      </View>

      {/* Share bar */}
      {visiblePlayers.length >= 2 && (
        <View style={st.shareWrap}>
          <View style={st.shareTrack}>
            {visiblePlayers.map((p, idx) => {
              const pct = shares[idx] ?? 0;
              if (totalCombined > 0 && pct <= 0) return null;
              return (
                <View
                  key={`share-${p.playerId}`}
                  style={[
                    st.shareSegment,
                    { flex: Math.max(isLargeParty ? 3 : 6, pct), backgroundColor: p.color },
                  ]}
                />
              );
            })}
          </View>
        </View>
      )}

      {/* Over-time cumulative dual-line SVG chart */}
      <View style={st.chartBox}>
        <Svg width="100%" height={CHART_H} viewBox={`0 0 ${CHART_W} ${CHART_H}`}>
          {/* Horizontal grid lines */}
          <Line
            x1={PAD_L}
            y1={PAD_T}
            x2={CHART_W - PAD_R}
            y2={PAD_T}
            stroke="rgba(251,246,234,0.14)"
            strokeWidth={1}
          />
          <Line
            x1={PAD_L}
            y1={PAD_T + PLOT_H / 2}
            x2={CHART_W - PAD_R}
            y2={PAD_T + PLOT_H / 2}
            stroke="rgba(251,246,234,0.12)"
            strokeDasharray="3 3"
            strokeWidth={1}
          />
          <Line
            x1={PAD_L}
            y1={PAD_T + PLOT_H}
            x2={CHART_W - PAD_R}
            y2={PAD_T + PLOT_H}
            stroke="rgba(251,246,234,0.24)"
            strokeWidth={1}
          />

          {/* Y-axis labels */}
          <SvgText x={PAD_L - 4} y={PAD_T + 4} fontSize={8.5} fill="#C8BDAE" textAnchor="end">
            {fmtCompact(chart.yCeiling)}
          </SvgText>
          <SvgText x={PAD_L - 4} y={PAD_T + PLOT_H / 2 + 3} fontSize={8.5} fill="#C8BDAE" textAnchor="end">
            {fmtCompact(chart.midCeiling)}
          </SvgText>
          <SvgText x={PAD_L - 4} y={PAD_T + PLOT_H + 3} fontSize={8.5} fill="#C8BDAE" textAnchor="end">
            0
          </SvgText>

          {/* Translucent area fills */}
          {chart.tracks.map(track =>
            track.areaPath ? (
              <Path
                key={`area-${track.playerId}`}
                d={track.areaPath}
                fill={track.color}
                fillOpacity={isLargeParty ? 0.1 : 0.16}
              />
            ) : null
          )}

          {/* Cumulative lines + endpoint dots */}
          {chart.tracks.map(track => (
            <React.Fragment key={`line-${track.playerId}`}>
              {track.polylinePoints ? (
                <Polyline
                  points={track.polylinePoints}
                  fill="none"
                  stroke={track.color}
                  strokeWidth={isLargeParty ? 2 : 2.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null}
              <Circle
                cx={track.lastCoord.x}
                cy={track.lastCoord.y}
                r={isLargeParty ? 2.8 : 3.5}
                fill={track.color}
                stroke={PAPER.navy}
                strokeWidth={1.3}
              />
            </React.Fragment>
          ))}

          {/* X-axis labels */}
          <SvgText x={PAD_L} y={CHART_H - 5} fontSize={8.5} fill={PAPER.creamDeep} textAnchor="start">
            {chart.startLabel}
          </SvgText>
          {chart.midLabel ? (
            <SvgText
              x={PAD_L + PLOT_W / 2}
              y={CHART_H - 5}
              fontSize={8.5}
              fill={PAPER.creamDeep}
              textAnchor="middle"
            >
              {chart.midLabel}
            </SvgText>
          ) : null}
          <SvgText x={CHART_W - PAD_R} y={CHART_H - 5} fontSize={8.5} fill={PAPER.creamDeep} textAnchor="end">
            {chart.endLabel}
          </SvgText>
        </Svg>
      </View>
    </PaperSurface>
  );
};

const st = StyleSheet.create({
  cardInner: {
    padding: 13,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  title: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 1,
    color: PAPER.ink,
  },
  playersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  playersRowCompact: {
    gap: 6,
  },
  playerBox: {
    flex: 1,
    minWidth: 0,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 11,
    borderWidth: 2,
    borderBottomWidth: 3,
    padding: 8,
    gap: 6,
    ...PAPER_SHADOW.sm,
  },
  playerBoxGrid: {
    flexBasis: '47%',
    minWidth: 132,
  },
  playerBoxCompact: {
    flexBasis: '47%',
    minWidth: 120,
    padding: 6,
    gap: 4,
  },
  playerBoxLeader: {
    backgroundColor: '#FBF3DA',
  },
  playerBoxSelected: {
    borderWidth: 2.5,
    borderBottomWidth: 4,
    backgroundColor: '#FBF0C9',
  },
  inspectHint: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: PAPER.inkMuted,
    marginTop: -4,
  },
  selectBadge: {
    fontFamily: BODY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    color: PAPER.teal,
    marginTop: 2,
  },
  selectBadgeActive: {
    color: PAPER.ink,
  },
  playerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  playerTopCompact: {
    gap: 5,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  playerName: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  playerNameCompact: {
    fontSize: 11.5,
  },
  youTag: {
    fontFamily: BODY_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    color: '#6D460A',
    backgroundColor: PAPER.goldBanner,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  fighterSub: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
  fighterSubCompact: {
    fontSize: 9.5,
  },
  playerMetrics: {
    gap: 1,
  },
  dmgValue: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  dmgValueCompact: {
    fontSize: 13.5,
  },
  metaLine: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: PAPER.ink,
    opacity: 0.78,
    fontVariant: ['tabular-nums'],
  },
  metaLineCompact: {
    fontSize: 9.5,
  },
  shareWrap: {
    gap: 4,
  },
  shareTrack: {
    flexDirection: 'row',
    height: 9,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.creamMuted,
  },
  shareSegment: {
    height: '100%',
  },
  chartBox: {
    backgroundColor: PAPER.navy,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: PAPER.navyBorder,
    paddingHorizontal: 6,
    paddingVertical: 5,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
});

export default CoopDamageComparisonCard;
